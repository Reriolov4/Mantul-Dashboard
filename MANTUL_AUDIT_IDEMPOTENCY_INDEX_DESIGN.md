# Mantul Audit EVENT_ID Index Design — Static Review v2

**Status:** SOURCE-ONLY DESIGN REVIEW — NOT RUNTIME IMPLEMENTATION — NOT APPROVED FOR RUNTIME  
**Date:** 7 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Trigger:** Candidate A2a Phase 4 benchmark returned `FAIL_STOP` at ledger baseline 5,000.

## 1. Decision in brief

Continue with one bounded, same-spreadsheet EVENT_ID index. Do not replace the ledger or remove duplicate checks.

The proposed append protocol is:

1. Validate and canonicalize the event before I/O.
2. Open and validate the pinned spreadsheet/sheet identities before acquiring the lock.
3. Acquire the cooperative project ScriptLock.
4. Read only the fixed-size probe window from `EVENT_ID_INDEX`; compare the full EVENT_ID.
5. For a match, read the pointed canonical ledger row and compare the full canonical envelope.
6. For a new event, verify the chosen index slot and next ledger row are empty and already inside preallocated grid bounds.
7. Send one `spreadsheets.batchUpdate` containing both `UpdateCells` writes: canonical ledger row + index slot.
8. Read back both exact ranges and verify the full pair before acknowledging.
9. On any ambiguous dispatch/readback/release outcome, fail closed; never blind-retry.

This remains a cooperative same-project protocol, not a global mutex, database uniqueness constraint, or exactly-once guarantee.

## 2. Evidence and bottleneck

A2a calls `mantulAuditRT4Find_(context.sheet, eventId)` after acquiring ScriptLock. The helper reads every EVENT_ID from column A through `getLastRow()` and loops through the values. The O(N) scan therefore occupies the critical section.

| Ledger baseline | rowsScanned p95 | lookup p95 | lockHold p95 |
|---:|---:|---:|---:|
| 0 | 0 | 203 ms | 469 ms |
| 100 | 118 | 258 ms | 492 ms |
| 500 | 518 | 377 ms | 587 ms |
| 1,000 | 1,018 | 652 ms | 879 ms |
| 5,000 | 5,018 | 1,022 ms | 1,255 ms |

At baseline 5,000, lock-hold p95 exceeded the 1,000 ms gate. The 2,000 ms per-trial maximum was not exceeded. Overall Phase 4 remains **FAIL_STOP**.

This is a strong root-cause candidate, not proof that full scan is the only contributor. Sheets API append/response validation and runtime variability remain in the protected path.

## 3. Index layout and bounded lookup

Use a dedicated `EVENT_ID_INDEX` tab in the same spreadsheet as the canonical `AUDIT_EVENTS` ledger.

Each preallocated slot row stores five values:

| Column | Value |
|---|---|
| A | Occupied marker (`OCCUPIED`) |
| B | Full EVENT_ID |
| C | Payload digest |
| D | Canonical ledger row number |
| E | Index schema version |

An empty slot is completely blank. Partial/malformed slot values are corruption, not an empty slot.

The existing `MRA1_<SHA-256>` EVENT_ID already contains a deterministic SHA-256 identity digest. A pinned hash-algorithm version derives the home slot from the first 32 digest bits modulo the fixed capacity. Collision resolution is deterministic linear probing with wraparound. The full EVENT_ID—not the hash prefix—is always compared.

The configured maximum probe count is a hard bound. Lookup reads at most that many slot rows (at most two contiguous reads when the probe window wraps). Probe exhaustion, invalid schema, malformed slot, duplicate EVENT_ID, or a match found after an earlier empty slot is an integrity/limit failure and must stop the append. No automatic resize, rehash, or rebuild is allowed in the append path.

The index is a locator, not the authoritative event record. For an existing EVENT_ID, read the exact pointed ledger row and compare:
- full EVENT_ID,
- stored payload digest,
- canonical envelope bytes,
- row pointer consistency.

A digest match alone is insufficient. A same-ID/different-payload result is a conflict. A mismatched pointer or ledger/index pair is an integrity failure.

Capacity and maximum probe count are **not selected yet**. They must be chosen from expected lifetime audit-event volume and spreadsheet cell budget before implementation. The fake contract uses a small synthetic capacity only to exercise collisions and wraparound; it is not a production sizing decision.

## 4. Row allocation and grid bounds

The cooperative ScriptLock must cover all dynamic decisions: probe lookup, `getLastRow()`/next-row selection, checking that the ledger target row is blank, checking that the selected index slot is empty, batch dispatch, and readback.

Do not insert rows or resize the index during append. Preallocate the required ledger row capacity and all index slot rows during a separately approved setup/migration. If the next ledger row is beyond the existing grid, or the target is not blank, fail closed. Never silently overwrite, insert, or expand a grid inside the append path.

The index and ledger tabs must be validated by spreadsheet ID, sheet ID, tab name, headers, and expected grid dimensions. Sorting, deleting, manually editing, or inserting rows into either tab is an integrity incident.

ScriptLock serializes only cooperating invocations in the same Apps Script project. It does not protect against manual edits, another Apps Script project, API clients, or external writers. A documented external write freeze is required during the active protocol and migration.

## 5. Atomic batch write — API contract verified, limitations retained

Use one Google Sheets API `spreadsheets.batchUpdate` call with two non-overlapping `UpdateCells` requests in the same spreadsheet:
1. write the canonical seven-column ledger row at the prevalidated next row;
2. write the five-column index slot with EVENT_ID, payload digest, and ledger row pointer.

Both requests use the `userEnteredValue` field mask. The call is made against one spreadsheet ID; the two requests target distinct sheet IDs in that workbook.

Google's official API documentation states that each request is validated before application and that the updates in a `spreadsheets.batchUpdate` are applied together atomically: if a request is invalid, the entire batch fails and none of its updates are applied. This validates the intended atomic *batch-application boundary*:
- https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/batchUpdate
- https://developers.google.com/workspace/sheets/api/guides/batch

Important limitations:
- This is not a compare-and-swap operation and does not create a unique constraint on EVENT_ID.
- It does not serialize external writers or protect against collaborators changing cells.
- Google's documentation explicitly warns that collaborator changes can affect the final spreadsheet state even after the atomic batch completes.
- Therefore the API's atomic batch behavior does not replace ScriptLock, external write freeze, exact readback, or reconciliation.
- Do not describe this as a database transaction or as an exactly-once guarantee.

The exact Apps Script Advanced Sheets request shape, OAuth/service availability, and response/readback behavior still require a later isolated runtime test. Documentation verification is not runtime proof.

## 6. Readback and state machine

After a successful batch response, read back the exact index slot and exact ledger row (prefer one bounded multi-range read) and verify every field and pointer. API response alone is not enough.

| Observed state | Result |
|---|---|
| Normal precheck finds one valid slot and exact pointed ledger envelope | `ALREADY_RECORDED_EXACT`; no append |
| Same EVENT_ID but different payload digest | `EVENT_ID_PAYLOAD_CONFLICT`; no append |
| Successful batch response and exact pair readback | `ACKNOWLEDGED` |
| Dispatch may have started, then transport error/timeout/malformed response/readback failure | `OUTCOME_UNKNOWN`; no automatic retry |
| Later reconciliation finds both exact writes after an ambiguous dispatch | `COMMITTED_UNACKNOWLEDGED`; do not claim the original caller received acknowledgement |
| Later reconciliation finds neither write after ambiguous dispatch | Remains `OUTCOME_UNKNOWN`; absence at one read does not authorize a retry |
| Only one side exists, pointer differs, duplicate ID, malformed slot, or payload mismatch | `INDEX_LEDGER_INTEGRITY_FAILURE`; stop and preserve evidence |
| Lock acquisition or release is ambiguous/failed | No acknowledged success; terminal fail-closed result |

A later ordinary invocation with the same EVENT_ID may return `ALREADY_RECORDED_EXACT` only after it independently verifies the complete index/ledger pair. It must not be an automatic retry initiated by the failed invocation.

## 7. Existing-ledger migration and integrity maintenance

A production ledger may already contain events before an index exists. The index must never be enabled against a non-empty ledger without a separate, verified backfill.

A future migration must be a separate maintenance procedure with:
- external write freeze and Gate/maintenance coordination;
- verified backup and source identity;
- one full scan of the existing ledger outside the append hot path;
- detection of duplicate IDs, malformed rows, and conflicting payloads;
- deterministic slot construction with the same pinned hash/probe algorithm;
- verification that every valid ledger event maps to exactly one index slot and every occupied slot points to exactly one matching ledger row;
- verified counts, schema, sheet IDs, and grid dimensions;
- rollback plan and explicit approval.

A periodic/full integrity audit may scan the ledger and index during maintenance. That is intentionally separate from per-append lookup. Manual changes to the index are never silently repaired by the append path.

## 8. Why simpler alternatives were rejected

- **Script Properties map:** Sheets and PropertiesService do not share an atomic transaction; a dual-write crash window remains.
- **Move precheck outside ScriptLock:** concurrent cooperating invocations could both observe absence and append.
- **Optimize the full scan:** batching may reduce call overhead but leaves O(N) work inside the lock.
- **Remove duplicate lookup:** sacrifices the fail-closed idempotency behavior.
- **Automatic resize/rebuild:** adds structural writes and recovery complexity to the append critical section; excluded.

## 9. Fake contract coverage added

Added `MantulAuditEventIdIndexDesignContract.gs`, a pure in-memory design contract. It covers:
- full EVENT_ID identity vs shared hash prefix;
- deterministic home slot, collision probing, and wraparound;
- exact replay, payload conflict, corrupt/duplicate/gapped slots, and probe exhaustion;
- exact ledger pair verification;
- typed two-range `UpdateCells` batch construction;
- fake all-or-none apply/rejection behavior;
- ambiguous dispatch reconciliation and no automatic retry.

The suite contains **24 fake assertions**. The exact committed source was executed in an isolated JavaScript harness and returned **24/24 PASS**. It has not yet been executed inside Apps Script V8. Even when it passes there, it proves only the pure contract model—not real Sheets API atomicity, Apps Script ScriptLock concurrency, or performance.

## 10. Approval and safety boundaries

- This document and the fake contract file are source-only design artifacts.
- No runtime adapter implementation is authorized by this review.
- Candidate A2a Phase 4 sink and raw benchmark evidence must be retained unchanged; do not reuse, clear, delete, reset, reseed, or manually append to it.
- Phase 5 and Phase 6 remain NOT AUTHORIZED; Phase 5 is blocked by Phase 4 FAIL_STOP.
- Any future runtime proof requires a new disposable sink, a new one-shot test plan, and explicit user approval.
- Do not access or mutate production, backup, RAW/INDEX/FACT, Maintenance Gate, restore writer, triggers, cache, or deployment.
- No global exactly-once guarantee is claimed.

## 11. Recommendation and next step

The fixed-slot index + one atomic `spreadsheets.batchUpdate` is the single design to carry forward, subject to the limitations above. First complete the fake contract review and run its fake-only suite after the source/docs push succeeds. Then present the final design and acceptance criteria for user approval. Only after that may a separate implementation/runtime phase be proposed.

**Current status: design-only; no runtime implementation; production restore NOT READY.**
