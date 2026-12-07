# Mantul Audit EVENT_ID Index Design — Static Review v2

**Status:** SOURCE-ONLY RUNTIME ADAPTER IMPLEMENTED — NOT EXECUTED — NOT APPROVED FOR RUNTIME  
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


## 12. Implementation acceptance review — canonical Stage 2 mapping

The existing Stage 2 event builder and validator were inspected directly. The canonical event object is:
- `event.envelope`: schemaVersion, eventId, operationId, sequence, eventType, actor, occurredAt, payload, payloadDigest;
- `event.payloadCanonical`: canonical payload bytes;
- `event.envelopeCanonical`: canonical full envelope bytes.

The future adapter must call the existing authoritative Stage 2 validator (`mantulAuditRT2Validate_` in the current isolated adapter lineage, or the matching shared reconciliation validator where appropriate) before any sink write. The index design must not create a second, subtly different event identity or payload canonicalization implementation.

Canonical ledger mapping remains exactly seven columns:
| Ledger column | Required value |
|---|---|
| A — EVENT_ID | `event.envelope.eventId` |
| B — EVENT | `MANTUL_RESTORE_AUDIT` |
| C — ACTOR_EMAIL | `event.envelope.actor` |
| D — ACTION | `event.envelope.eventType` |
| E — REASON_JSON | `event.envelopeCanonical` |
| F — AT_EPOCH_MS | `event.envelope.occurredAt` |
| G — OUTCOME | `RECORDED` |

Index slot fields:
| Index column | Required value |
|---|---|
| A | `OCCUPIED` |
| B | full `event.envelope.eventId` |
| C | `event.envelope.payloadDigest` |
| D | exact canonical ledger row number |
| E | index schema version |

For an existing event, index digest and pointer are only a locator/check. The authoritative comparison must include the complete seven-column ledger row (or parse and validate the canonical envelope plus its envelope fields) using the same Stage 2 semantics. Preserve the distinction between `ALREADY_RECORDED_EXACT`, `EVENT_ID_PAYLOAD_CONFLICT`, duplicate-ID corruption, and index/ledger integrity failure.

## 13. Capacity, grid and migration acceptance gates

Do not pick a capacity by guessing. Let:
- `N` = approved maximum number of audit events expected over the lifetime of this ledger before a planned maintenance migration;
- `C` = index slot capacity, a power of two;
- `L` = preallocated canonical ledger data-row capacity;
- `R` = workbook's remaining cell budget after all existing sheets and safety reserve.

A conservative initial sizing candidate is `C >= nextPowerOfTwo(2 * N)` (target load factor no greater than 0.5) and `L >= N`, with a fixed maximum probe bound of 64. This is a sizing rule to evaluate, not a selected production value or a guarantee that every lookup will succeed. If the probe bound is exhausted, fail closed and require separately approved maintenance.

Minimum additional allocated cells are approximately `5*C + 7*L`, excluding headers and any reserved rows. This must fit within the workbook-wide Google Sheets cell limit with an explicit reserve for other tabs and future growth. No grid may be silently expanded in append.

Before implementation, the owner must approve:
1. expected event volume `N` and the planning horizon;
2. selected `C`, `L`, maximum probe count, and workbook cell-budget calculation;
3. whether the target sink is empty or requires a verified migration/backfill;
4. migration freeze, backup, reconciliation, and rollback plan.

If `N` or remaining workbook cell budget is unknown, implementation is not ready to size and no index tab should be provisioned.

## 14. Source-only acceptance checklist

| Area | Acceptance condition | Current state |
|---|---|---|
| Event identity | Reuse Stage 2 validator and canonical envelope; no duplicate identity logic | Implemented in source; runtime pending |
| Ledger mapping | Preserve exact seven-column Stage 2 row semantics | Reviewed |
| Index lookup | Fixed-size bounded probe; full EVENT_ID comparison; exact pointer verification | Fake contract 79/79; adapter source implemented; runtime pending |
| Concurrency | Same-project ScriptLock covers check/allocate/write/readback; external write freeze documented | Design only |
| Write boundary | One same-spreadsheet batchUpdate with two UpdateCells requests | Adapter source implemented; API/runtime behavior pending |
| Readback | Exact two-range verification before acknowledgement | Adapter source implemented; runtime pending |
| Ambiguity | No blind retry; explicit OUTCOME_UNKNOWN/reconciliation states | Fake contract 24/24 |
| Capacity | N, C, L, probe bound, workbook cell budget approved | **Open — do not provision** |
| Migration | Existing ledger state known; verified backfill or explicit empty sink | **Open — do not provision** |
| Recovery | Terminal fail-closed states and operator runbook | Design only |
| Runtime proof | New disposable sink + separate approval + test plan | Not authorized |

**Historical decision (superseded 7 Dec 2026):** The design was coherent enough to enter source implementation planning, but not ready for runtime execution or sink provisioning. The unresolved sizing/migration inputs remain blockers, not details to guess.


## 15. Provisional planning envelope — 5,000 audit events (7 December 2026)

This addendum records a planning assumption derived from the user's instruction to continue using the prior journal evidence. It does **not** grant runtime implementation, sink provisioning, production access, or migration approval.

### Evidence and interpretation

- Phase 4 benchmark explicitly exercised ledger baselines 0, 100, 500, 1,000, and 5,000.
- At baseline 5,000, lock-hold p95 was 1,255 ms and the performance gate failed.
- The 5,020 rows in the Candidate A2a sink are synthetic benchmark data, not a measured production audit-event count.
- Therefore 5,000 is adopted as a conservative **initial planning envelope**, not a claim about current or lifetime production volume. Revisit the envelope if the expected operating horizon exceeds it.

### Provisional dimensions for planning only

Using the existing sizing rule and N = 5,000:

| Parameter | Provisional value | Basis |
|---|---:|---|
| N — planning event envelope | 5,000 events | Phase 4 tested baseline; planning assumption only |
| L — ledger data-row capacity | 5,000 rows | L >= N |
| C — index slot capacity | 16,384 slots | next power of two >= 2*N |
| Maximum linear probes | 64 slots | Existing conservative design bound; fail closed on exhaustion |
| Ledger grid estimate | 7 * (5,000 + 1) = 35,007 cells | Seven columns including header row |
| Index grid estimate | 5 * (16,384 + 1) = 81,925 cells | Five columns including header row |
| **Combined minimum grid estimate** | **116,932 cells** | Excludes other tabs, formatting does not change grid cell count, and any extra reserved rows/columns |

The previous shorthand 116,920 cells excluded the two header rows. For planning the allocated grids, use 116,932 cells before any extra reserve. This is not a workbook-wide capacity check. Google Sheets' workbook cell limit applies across all tabs and their allocated grid dimensions; the actual workbook's remaining budget must be established from verified grid properties before any provisioning.

At 5,000 events, the planned index occupancy would be about 30.5% (5,000 / 16,384), below the 50% sizing target. This is a load-factor calculation, not a guarantee that the 64-probe bound cannot be exhausted.

### Ledger state and migration decision

- The Candidate A2a Phase 4 sink is known to contain 5,020 synthetic data rows and is immutable evidence. It is not an empty target and must never be reused for implementation or a new runtime test.
- A future **new disposable runtime-test sink** must be newly created and verified empty under a separately approved test plan. Its empty state does not establish the state of any future production audit ledger.
- The actual long-lived audit-ledger target state remains **UNKNOWN / NOT VERIFIED**. Do not infer that it is empty from the disposable sink.
- If a future target ledger is non-empty, the index must not be activated until a separately approved maintenance migration/backfill, duplicate/conflict scan, one-to-one verification, backup, external write freeze, and rollback plan are completed.

### Remaining source-only acceptance checks

Before implementation planning can be called complete, document and statically verify:
1. exact grid dimensions and headers including reserved rows, and a workbook-wide cell-budget method that reads grid properties without mutating them;
2. whether 5,000 is a suitable planning horizon for the actual audit-event generation rate (no historical production count is presently evidenced in this design review);
3. deterministic hash-to-slot calculation and wraparound bounds at C = 16,384, including integer precision and index range validation;
4. row-pointer bounds and ledger capacity exhaustion behavior at L = 5,000;
5. migration vs empty-sink setup paths as separate, explicitly approved procedures.

No runtime service calls, spreadsheet reads/writes, sink creation, benchmark, trigger, Gate, restore writer, production/backup/FACT access, or deployment is authorized by this addendum.

**Status:** provisional sizing recorded for planning; actual target ledger state and workbook cell budget remain unverified; runtime implementation and sink provisioning remain NOT AUTHORIZED.


## 16. Additional static contract review — bounded-read completeness (7 December 2026)

A further source inspection compared the fake lookup helper with the intended runtime I/O contract.

- The design requires the adapter to fetch only the at-most-64-slot probe window (one contiguous range, or two ranges when the window wraps).
- The current fake lookup helper accepts an array whose length must equal the entire configured capacity, then indexes the probe positions. It does not itself prove that each probed position was actually read from Sheets; an omitted/unread position represented as undefined is interpreted as empty by the fake slot validator.
- The current 24 assertions validate collision/probing semantics against in-memory full-capacity arrays. They do not enforce bounded Sheets reads or completeness/ordering of a runtime probe snapshot.

This is not evidence of a production defect because no runtime adapter exists yet. It is an implementation-contract gap that must be closed before the adapter is written.

Required source-only follow-up:
1. Define an explicit bounded probe snapshot shape containing the exact expected probe indices and exactly one verified slot value per index.
2. Reject missing, duplicate, reordered, out-of-window, or malformed snapshot entries; never interpret a missing read as an empty slot.
3. Keep wraparound represented as two exact ranges while preserving logical probe order.
4. Extend the fake contract to test snapshot completeness, ordering, wraparound, and rejection of incomplete reads without adding any real service access.
5. Only after those source-only changes and local fake-contract verification may an implementation plan be reconsidered. Any Apps Script runtime test still requires a new disposable sink and separate explicit approval.

**Acceptance status:** bounded-read semantics are conceptually specified, but fake contract does not yet enforce read completeness. Runtime adapter remains NOT AUTHORIZED / NOT IMPLEMENTED.


## 7 Desember 2026 — Bounded probe snapshot contract hardened (source-only)

- Implemented an explicit snapshot shape: `{capacity, homeIndex, maxProbe, probes:[{index, slot}]}`, with probes in logical order from the event's home index.
- Snapshot construction rejects a missing source index or undefined value. Only explicit `null` represents a successfully read empty cell.
- Inspection verifies capacity, home index, probe bound, exact probe count, ordered expected indices, and presence of each slot property. Duplicate, reordered, out-of-window, missing, or undefined entries fail closed; wraparound remains in logical probe order.
- Fake contract now passes 32 assertions, including incomplete source reads, missing/undefined values, duplicate/reordered/out-of-window indices, wraparound, and explicit-null empty semantics.
- Isolated JavaScript validation result: `ok:true`, `tests:32`, `failures:[]`. This is a pure in-memory source test only; it does not prove real Sheets range reads, API atomicity, Apps Script ScriptLock concurrency, or performance.
- No Apps Script fake test was run. No spreadsheet/sink, Script Properties, real lock, trigger, Gate, restore writer, production/backup/FACT, or deployment was accessed or changed.
- The bounded-read fake-contract gap is CLOSED for the current design contract. Runtime adapter remains NOT IMPLEMENTED / NOT AUTHORIZED; new sink provisioning remains NOT AUTHORIZED; production restore remains NOT READY.


## 7 Desember 2026 — Static adapter contract review (source-only; no runtime implementation)

### Canonical event and ledger mapping

- The future adapter must call the existing `mantulAuditRT2Validate_(event)` before any spreadsheet I/O. Its returned rebuilt event is authoritative. Do not introduce a second event-ID, payload digest, or canonical-envelope implementation.
- Construct the ledger row using the Stage 2 seven-column contract: EVENT_ID, MANTUL_RESTORE_AUDIT, actor, eventType, envelopeCanonical, occurredAt, RECORDED. Preserve typed numeric value for AT_EPOCH_MS.
- Construct the index row using exactly five typed cells: OCCUPIED, full EVENT_ID, payloadDigest, one-based ledger row number, schema version.

### Exact runtime call boundary

- The pure batch builder's current output is a local plan object containing both `spreadsheetId` and `requests`. Do not pass that whole object as the Advanced Sheets request body. The runtime adapter must call `Sheets.Spreadsheets.batchUpdate({requests: plan.requests}, plan.spreadsheetId)` (or the equivalent documented signature) and keep spreadsheet identity outside the request resource.
- Validate before dispatch that the two UpdateCells ranges target distinct validated sheet IDs, exactly one ledger row of seven columns, exactly one index row of five columns, and remain within the already allocated grid. No append/insert/row expansion request is allowed.
- Validate target ledger row and selected index slot are blank while holding the cooperative ScriptLock. A target row outside the configured ledger capacity, a nonblank target, or a full/probe-exhausted index fails closed.

### Bounded read implementation requirements

- Compute the deterministic home index from the validated full EVENT_ID and pinned index/hash schema. Validate capacity is the approved power of two and the probe limit is within the configured bound.
- Read exactly the bounded probe window, never the whole index grid. Use one contiguous range when it does not wrap; otherwise use exactly two contiguous ranges and concatenate values in logical probe order. Validate returned row counts and column counts before constructing the explicit snapshot. Every returned blank cell must be represented explicitly as null; missing/short responses must fail closed, never be padded as empty.
- Snapshot validation remains mandatory after range-shape validation. Full EVENT_ID comparison is required; hash prefix alone is never identity. Inspect the entire bounded window to detect duplicate IDs or a matching ID after an earlier empty slot.
- For a matching slot, read the pointed ledger row and verify all seven canonical columns plus the slot's full EVENT_ID, digest, row pointer and schema. A matching digest alone is insufficient.

### Lock, dispatch, readback and acknowledgement state

1. Validate/canonicalize the event and validate immutable configuration before I/O.
2. Resolve the pinned spreadsheet and both tabs; verify spreadsheet ID, sheet IDs, names, headers and allocated grid dimensions. Do not perform writes.
3. Acquire the same-project ScriptLock. If acquisition is false, stop without any lookup or write. If acquisition throws, treat acquisition as ambiguous, make only a best-effort release if appropriate, and never proceed.
4. Under the lock, read the bounded index probe window. If an exact existing pair is found, return ALREADY_RECORDED_EXACT only after complete ledger verification. Conflict, duplicate, malformed, gap, pointer mismatch or incomplete read fails closed.
5. For a new event, choose the next sequential ledger row within the approved preallocated ledger capacity, verify that exact seven-cell target is blank, and verify the selected five-cell index slot is blank. No insert rows, sheet resize, rehash or automatic repair.
6. Mark dispatch as potentially started immediately before calling Advanced Sheets batchUpdate. A thrown transport error, timeout, malformed response or uncertain dispatch is OUTCOME_UNKNOWN; do not retry.
7. After a successful response, read back both exact ranges and verify every cell, including full canonical envelope and row pointer. Response payload alone is not acknowledgement.
8. Release the lock in an explicit controlled path and record release outcome. ACKNOWLEDGED is allowed only if batch response, exact two-sided readback, and lock release all succeed. If writes are verified but release fails/throws, withhold ACK and report a committed-but-unacknowledged/lock-release-unknown state for reconciliation. Never return ACK from a finally block or allow a release exception to masquerade as a clean success.

### API request shape and current fake coverage gap

- The fake batch builder verifies typed UpdateCells shapes, but it does not prove the Apps Script Advanced Sheets invocation signature, OAuth availability, actual range reads, actual cell typing, or readback behavior.
- The existing fake pair verifier uses a normalized ledger-row representation; the runtime acceptance suite must additionally test the raw seven-cell ledger row mapping and five-cell index row mapping, including numeric AT_EPOCH_MS and row pointer.
- The runtime fake contract must explicitly model lock release failure after a successful two-sided write and assert that the result is not ACKNOWLEDGED. It must also cover incomplete/short range responses, both wraparound ranges, out-of-grid row allocation, occupied ledger target, occupied selected index slot, and API dispatch ambiguity.
- Stage 2's existing adapter is a reference for canonical event validation only; do not copy its full-column scan, append/insert behavior, or release semantics into the new adapter.

### Review decision

The architecture is sufficiently specified for a later source-implementation proposal, subject to the remaining fake-contract additions above. This review does not authorize writing the runtime adapter, invoking Apps Script services, provisioning an index tab/sink, running a new runtime test, or accessing production/backup/FACT/Gate/restore writer. Capacity remains provisional (N=5,000, L=5,000, C=16,384, max probe=64); actual workbook grid budget and target-ledger state remain unverified. Production restore remains NOT READY.


## 7 Desember 2026 — Fake adapter acceptance expanded (source-only)

- Extended `MantulAuditEventIdIndexDesignContract.gs` with pure in-memory helpers for exact raw readback of all seven ledger cells and five index cells, including numeric AT_EPOCH_MS and numeric row pointer.
- Added bounded range response modeling: a non-wrapping probe uses one exact range; wraparound uses exactly two ranges; short, missing, or malformed responses fail closed and are never padded as blank slots.
- Added fixed-grid target checks for ledger capacity exhaustion, occupied ledger target, occupied index slot, and valid blank destinations. No row insertion or grid growth is modeled.
- Added an explicit finalization state contract: ACKNOWLEDGED requires confirmed dispatch + exact two-sided readback + confirmed lock release. A lock-release failure after both writes is `COMMITTED_UNACKNOWLEDGED_LOCK_RELEASE_UNKNOWN`; ambiguous dispatch never acknowledges and never auto-retries.
- Exact isolated JavaScript harness result: `ok:true`, `tests:47`, `failures:[]`. The 47 assertions include the previous 32 plus 15 new checks.
- Scope remains pure in-memory. This does not test actual Advanced Sheets method invocation, OAuth, actual range reads/writes, Google Sheets batch atomicity, ScriptLock acquire/release, concurrency, or performance.
- No Apps Script test function was run; no spreadsheet/sink, Script Properties, real lock, trigger, Gate, restore writer, production/backup/FACT, or deployment was accessed or changed.
- Source fake contract is stronger, but runtime adapter remains NOT IMPLEMENTED / NOT AUTHORIZED. No new sink or runtime test is authorized. Provisional sizing and unknown target-ledger/workbook-grid state remain open. Production restore remains NOT READY.


## 7 Desember 2026 — Workbook identity and grid metadata contract (source-only)

- Added a pure metadata validator to the fake design contract. It requires the exact pinned spreadsheet ID; distinct, valid sheet IDs and tab names; exact expected ledger/index sheet IDs; exact header order; and exact preallocated grid dimensions before any adapter write path can proceed.
- Explicit proposed v1 header labels are now recorded for review:
  - Ledger: `EVENT_ID, EVENT, ACTOR_EMAIL, ACTION, REASON_JSON, AT_EPOCH_MS, OUTCOME`.
  - Index: `STATE, EVENT_ID, PAYLOAD_DIGEST, LEDGER_ROW, SCHEMA_VERSION`.
  These are design-contract labels; the index tab does not yet exist and no sheet was provisioned.
- The workbook budget check sums allocated rows × columns for every tab in the supplied metadata snapshot, adds an explicit reserve, and compares the result with a supplied workbook cell limit. The limit and metadata must be established from a future approved read-only preflight; this fake test does not inspect any real workbook.
- Added eight assertions covering pinned spreadsheet identity, sheet-ID mismatch, header mismatch, grid mismatch, duplicate sheet IDs, all-tab cell accounting, and budget overrun. Exact local harness result: `ok:true`, `tests:55`, `failures:[]`.
- The expected ledger/index grid sizes in the fake test are synthetic planning inputs (5,001×7 and 16,385×5), not approved production dimensions. N=5,000, L=5,000, C=16,384 remain provisional only. Actual workbook metadata, total allocated cells, reserve and target ledger state remain UNKNOWN / NOT VERIFIED.
- This remains pure in-memory source validation. No Apps Script runtime, spreadsheet metadata, Advanced Sheets, Properties, lock, sink, production/backup/FACT/Gate/restore writer, trigger or deployment was accessed. Runtime adapter remains NOT IMPLEMENTED / NOT AUTHORIZED; production restore remains NOT READY.


## 7 Desember 2026 — Exact batch-plan and grid-bound contract (source-only)

- Added a pure validator for the exact batch plan before a future runtime dispatch. It accepts exactly two `UpdateCells` requests, requires the pinned spreadsheet identity and distinct expected sheet IDs, one ledger row of seven cells, one index slot row of five cells, the `userEnteredValue` field mask, and ranges within the already allocated grid.
- Explicitly rejects extra request types (including append/insert-style operations), wrong spreadsheet/sheet IDs, malformed cell widths/field masks, and ledger/index row ranges beyond the fixed grid.
- Added eight assertions. Exact isolated JavaScript harness result: `ok:true`, `tests:63`, `failures:[]` (47 earlier acceptance cases + 8 metadata cases + 8 batch-plan cases).
- This validator checks a local in-memory plan only. It does not call Advanced Sheets, validate OAuth/service availability, inspect live sheet metadata, or prove Google API atomicity. Runtime adapter remains unimplemented and unauthorized.
- Source-only scope remains unchanged: no Apps Script runtime test, no new sink, no spreadsheet/Properties/lock/trigger/Gate/restore writer/production/backup/FACT access, and no deployment. Production restore remains NOT READY.


## 7 Desember 2026 — Runtime adapter implementation plan (static proposal only; not authorization)

### A. Canonical event compatibility decision

- The active isolated Stage 2 runtime lineage exposes `mantulAuditRT2Validate_(event)`, which rebuilds and returns the canonical validated event using Apps Script SHA-256. A future adapter in this lineage must call this function before any spreadsheet/lock I/O and use its returned object for every subsequent field.
- `MantulRestoreAuditReconciliationContractStage2.gs` also contains a pure validator `mantulAuditReconValidateEvent_(event, digestFn)`, but it requires an injected digest function and has a different canonical payload size limit (12,000 chars vs the Stage 2 runtime builder's 24,000). Do not mix the two validator/builder families or silently change limits. For the existing runtime adapter lineage, use `mantulAuditRT2Validate_` as the single authority. A future refactor to the pure reconciliation contract requires a separately reviewed compatibility migration.
- The current Stage 2 adapter's `mantulAuditRT2Sheet_()` requires exactly one tab and its `mantulAuditRT2Find_()` scans the full EVENT_ID column. Neither helper is reusable for the two-tab indexed adapter. Do not modify the Stage 2 adapter or its sink as part of this proposal.

### B. Proposed implementation sequence (all steps remain gated)

1. **Pure input/config gate:** validate event with `mantulAuditRT2Validate_`; validate immutable config (pinned spreadsheet ID, expected ledger/index sheet IDs, tab names, exact headers, ledger capacity, index capacity, schema/hash version, max probe). Reject missing or malformed config before Apps Script service access.
2. **Read-only workbook preflight:** open only the explicitly approved disposable target; fetch spreadsheet metadata including all sheet IDs, titles, grid row/column counts and required header values. Validate exact spreadsheet identity, two distinct target tabs, exact header order and exact preallocated dimensions. Sum gridRows × gridColumns across every tab, add an explicit reserve, and compare with a documented cell limit. No writes, tab creation, property writes or grid expansion.
3. **Lock acquisition:** obtain the same-project ScriptLock and require successful `tryLock`. If unavailable, return lock-unavailable with no lookup/write. Treat thrown/ambiguous acquire as fail-closed. No UserLock is used as a cross-user mutex.
4. **Bounded index read:** under ScriptLock, derive the deterministic home slot using the pinned hash version; read exactly maxProbe cells (one range, or two on wraparound). Validate response count/width and build the explicit ordered snapshot. Only explicit null is blank; missing/short response is failure. Inspect the entire bounded window for duplicate IDs and illegal match-after-empty.
5. **Existing-ID decision:** for a matching full EVENT_ID, validate slot state, digest, schema, pointer bounds, and read the pointed seven-cell ledger row. Compare every canonical field and envelope bytes. Return exact replay only after full pair verification; conflict or integrity mismatch stops.
6. **New-ID allocation:** determine the next sequential ledger row within the approved preallocated capacity while holding the lock. Verify exactly seven target cells and five selected slot cells are blank. Reject occupied target, out-of-grid row, exhausted capacity or probe limit. Never insert, append, resize, rehash or repair automatically.
7. **Pre-dispatch plan validation:** build the pure two-request batch plan. Revalidate pinned spreadsheet ID, exactly two UpdateCells requests, distinct expected sheet IDs, exact 7/5 cell widths, userEnteredValue masks and both fixed-grid ranges. Pass only `{requests: plan.requests}` as the Advanced Sheets request body and spreadsheet ID as the separate API argument.
8. **Dispatch state boundary:** mark dispatch as potentially started immediately before invoking batchUpdate. A transport exception, timeout, malformed response or uncertain dispatch returns OUTCOME_UNKNOWN; never retry automatically. A definitive API rejection can return a non-committed failure only when the API contract establishes no application.
9. **Two-sided exact readback:** after successful response, read back the exact selected index slot and ledger row. Validate exact response shape, all five index values, all seven ledger values, numeric timestamp and row pointer. API response alone is not acknowledgement.
10. **Controlled lock release/finalization:** use explicit state tracking, not a success return from a finally block. ACKNOWLEDGED requires confirmed batch response, exact two-sided readback and confirmed lock release. If both writes verify but release fails/throws, return COMMITTED_UNACKNOWLEDGED_LOCK_RELEASE_UNKNOWN and require read-only reconciliation. Never auto-retry.
11. **Read-only recovery:** a separate reconciliation path reacquires the cooperative lock, reads the bounded slot and pointed row, and classifies exact committed pair, neither side, one-side-only, duplicate, conflict or malformed state. It performs no write and cannot reopen a failed attempt. One absent read after ambiguity does not authorize retry.

### C. Static findings that must not be inherited

- Stage 2 runtime adapter currently returns from inside try and releases ScriptLock in finally; release failure can escape after an ACK-shaped result was formed. The new adapter must implement the stricter finalization rule above.
- Stage 2 helper does full-column EVENT_ID scan inside ScriptLock. The indexed adapter must use bounded reads only.
- Stage 2 adapter currently validates a one-tab sink. The indexed target requires two explicitly pinned tabs and must not reuse that layout assertion.
- ScriptLock protects only cooperating executions in the same Apps Script project. External/manual writers remain outside the mutex; an external write freeze and maintenance coordination are prerequisites.

### D. Proposed source-level acceptance gates before any runtime approval

- Unit/fake tests: validator called before service access; no I/O on invalid config; metadata and all-tab grid budget; bounded one/two-range read; exact snapshot ordering; existing replay/conflict/corruption; target blank/capacity; batch shape and grid bounds; no automatic retry; dispatch ambiguity; readback mismatch; lock acquire/release failure; committed-but-unacknowledged reconciliation.
- Static review: no full-column scan, no insert/append/resize, no automatic cleanup/expiry, no automatic Gate opening, no production IDs, no sink ID embedded in generic adapter, no success return in finally.
- A separate reviewer must inspect the exact runtime source and fake results before any new isolated runtime proof is proposed.

### E. Current decision

This is a static implementation plan only. It is not permission to create or edit a runtime adapter, invoke Apps Script services, create a new sink/index tab, write Script Properties, run a runtime test, or access production/backup/FACT/Gate/restore writer/triggers/deployment. The next deliverable, if requested, is a source-only adapter skeleton proposal or a further fake contract—not a runtime action. Candidate A2a Phase 4 sink remains immutable and must not be reused. Phase 5/6 remain unauthorized; Phase 4 remains FAIL_STOP; production restore remains NOT READY.



## 7 Desember 2026 — Recovery state matrix hardening (source-only)

### Finding and correction

The prior ambiguous-recovery helper called the pair verifier directly. A malformed persisted index slot could throw an unclassified exception instead of returning the adapter's required fail-closed integrity state. The helper now catches malformed persisted-pair exceptions and classifies them as `INDEX_LEDGER_INTEGRITY_FAILURE`. Recovery remains read-only and never authorizes automatic retry.

### Expanded fake-only acceptance cases

Added cases for index-only and ledger-only states; wrong ledger pointer; ledger EVENT_ID, digest, and canonical-envelope mismatches; malformed index slot; same-ID/different-payload conflict; exact pair found after ambiguous dispatch; batch rejection; successful dispatch with failed readback; and successful readback with ambiguous lock release.

Expected distinctions:
- neither side visible after an ambiguous dispatch: `OUTCOME_UNKNOWN`;
- only one side visible or malformed/mismatched pair: `INDEX_LEDGER_INTEGRITY_FAILURE`;
- exact pair found later: `COMMITTED_UNACKNOWLEDGED`, never retroactive ACK;
- same EVENT_ID with different payload: `EVENT_ID_PAYLOAD_CONFLICT`;
- batch applied but exact readback unavailable/mismatched: `COMMITTED_UNVERIFIED`;
- exact readback but lock release failed/unknown: `COMMITTED_UNACKNOWLEDGED_LOCK_RELEASE_UNKNOWN`;
- definitive batch rejection: `WRITE_NOT_CONFIRMED`, no automatic retry.

These are in-memory contract outcomes, not proof of actual API behavior. A real API timeout can remain ambiguous; the adapter must not infer definitive rejection from a generic thrown exception. No retry is permitted by any recovery classification.

### Boundaries

This change is pure source logic only. It does not implement a runtime adapter, call Apps Script services, access or mutate any spreadsheet, create/reuse a sink, write Script Properties, acquire a real lock, run runtime tests, access production/backup/FACT/Gate/restore writer/triggers, or deploy. Candidate A2a Phase 4 evidence remains immutable; Phase 5/6 remain unauthorized; production restore remains NOT READY.
## Additional fail-closed review — incomplete reads and unknown dispatch states

A final static edge-case review found two classifications that must remain conservative:

- Only an explicit `null` index slot means a successfully read blank cell. `undefined` is missing/unread data and must be rejected as a corrupt/incomplete slot, never treated as empty.
- Ambiguous recovery must distinguish `undefined` (readback incomplete) from `null` (explicitly read blank). Missing readback remains `OUTCOME_UNKNOWN`; it is not evidence that both writes are absent and never permits retry.
- Finalization recognizes only `APPLIED` as a confirmed dispatch and `REJECTED` as a definitive rejection. Any other dispatch value—including malformed or unrecognized status—is `OUTCOME_UNKNOWN`, not `WRITE_NOT_CONFIRMED`.

Four fake-contract assertions were added for these cases. This is source-only hardening; the expanded suite has not yet been executed. It does not change the runtime-authorization boundary.


## Automated fake-contract execution

A Node.js VM runner now executes the pure in-memory contract in CI: `scripts/test-mantul-audit-event-id-index-contract.js`. The isolated source-push workflow runs it before `clasp push --force`, requires exactly 79 passing assertions, and checks that all external-service/side-effect flags remain false. This is not real Apps Script runtime validation and does not prove Sheets API atomicity, ScriptLock concurrency, or performance. Record PASS only after inspecting the workflow run and test step.


## CI execution result — 7 December 2026

The new Node VM runner executed successfully in workflow run `47821724113`: `ok:true`, `tests:79`, `failures:[]`. All service and side-effect flags were false, including spreadsheet access, Advanced Sheets, Script Properties, real locks, sink creation, production/backup/Gate/FACT/restore-writer access, triggers, deployment, production mutation, and exactly-once claim. The isolated Apps Script source-push step also succeeded. This proves only the pure in-memory contract model; it is not real Apps Script, Sheets API atomicity, ScriptLock concurrency, or performance evidence.

## 16. Runtime adapter V1 — source implementation only (7 December 2026)

Added `MantulAuditEventIdIndexRuntimeAdapterV1.gs`. It contains two explicit entry points:
- `appendMantulRestoreAuditEventIndexedV1(event, config)`: validates the event with the authoritative Stage 2 validator before service access; performs read-only metadata preflight; takes the cooperative project ScriptLock; reads a bounded one/two-range probe window; verifies exact replay/conflict; validates blank preallocated targets and the two-request batch plan; dispatches one `Sheets.Spreadsheets.batchUpdate({requests: plan.requests}, spreadsheetId)`; reads back both exact rows; and withholds ACK until successful lock release.
- `reconcileMantulRestoreAuditEventIndexedV1(event, config)`: read-only bounded reconciliation; never writes, repairs, resizes, or retries.

The adapter embeds no spreadsheet/sink IDs, sheet IDs, or capacities. Caller-supplied config must include the pinned workbook/tab identities, capacities, grid reserve/budget and hash version. No wrapper/config has been created and no function was invoked.

CI run `47823134269` (workflow #473) passed the 79/79 pure contract suite, parsed the adapter source successfully, passed eight static safety checks, and pushed source to the isolated Apps Script project. This is source syntax/static review plus fake-only tests—not runtime validation. The adapter has not been executed in Apps Script and has not been tested against real Sheets API responses, ScriptLock behavior, or performance.

**Remaining before runtime approval:** independent detailed code review; pure adapter-orchestration fake tests for lock acquire/release, exact replay, target occupancy, API response/readback ambiguity and no ACK; a sink-specific immutable config after separately approved sink creation; approved capacity/grid budget and migration state. Do not call either entry point yet. Phase 5/6 remain unauthorized; Candidate A2a Phase 4 remains FAIL_STOP; production restore remains NOT READY.

## 17. Current source-review boundary and known limitations

The V1 source adapter is intentionally generic and has no embedded target ID or capacity. It must not be called until a separately approved disposable sink exists and a sink-specific reviewed config is supplied. The source push alone does not prove that Advanced Sheets is authorized in the executing project or that response/readback behavior matches the adapter's assumptions.

The current CI adds syntax parsing and eight static guard checks around the 79-assertion fake design contract. It does **not** yet simulate the adapter's service orchestration. Before any runtime approval, add pure injected-dependency/fake orchestration tests for:
- lock acquisition false/throw and release throw after exact write;
- exact replay and payload conflict through the adapter's bounded read path;
- incomplete range read, corrupt slot, occupied target, capacity exhaustion;
- definitive batch rejection versus malformed/transport-ambiguous response;
- exact two-sided readback, mismatched readback, readback exception;
- proof that every post-acquisition branch releases the lock and no branch ACKs before release;
- read-only reconciliation never invokes write dependencies.

The reconciliation path cannot discover a ledger-only orphan by scanning the entire ledger; if no index entry is observed it returns OUTCOME_UNKNOWN. A separate maintenance integrity scan is required to discover index/ledger orphan states. This is deliberate: no O(N) scan is reintroduced into the append hot path.

No function has been executed. No sink, index tab, Script Property, lock, production spreadsheet, backup, FACT sheet, Maintenance Gate, restore writer, trigger, cache, or deployment has been touched. Capacity remains provisional; production restore remains NOT READY.


## 7 Desember 2026 — Fake adapter orchestration suite V1 (source-only)

- Added `scripts/test-mantul-audit-event-id-index-orchestration.js` and wired it into the existing CI runner after the 79-case pure design contract.
- The suite executes the actual public append/reconciliation entry points in a Node VM with in-memory stubs replacing Apps Script services and adapter dependencies. It does not connect to Google or invoke Apps Script runtime services.
- Thirteen checks cover: ACK only after applied + exact readback + lock release; lock unavailable; `getScriptLock` and `tryLock` exceptions; release failure after verified write; exact replay with successful/failed release; invalid event before preflight; preflight failure; reconciliation with absent index remains non-retryable `OUTCOME_UNKNOWN`; reconciliation never dispatches `batchUpdate`; reconciliation release failure; and reconciliation lock unavailable.
- Initial CI run #483 / run `47825326370` completed SUCCESS after adding the suite. Integrated runner commit `43c4ec10cd72f4283d100104dbf8f9f0fab0980b` completed workflow #484 / run `47825355608` SUCCESS. Logs explicitly show design contract `79/79`, orchestration `13/13`, adapter syntax/static checks `8/8`, and isolated Apps Script source push SUCCESS.
- The orchestration suite is an outer-entrypoint test using stubs for the locked operation body. It does not yet exercise every internal `mantulAuditIdxRT1RunLocked_` branch with fake sheet/range/API dependencies. In particular, bounded range truncation, duplicate/corrupt index slot, occupied targets, capacity exhaustion, batch rejection vs ambiguous response, readback mismatch/exception, and guaranteed lock release for every internal branch still need deeper injected-dependency coverage.
- Follow-up hardening now asserts reconciliation's `batchUpdate` call count remains zero. Test commit `581898a44ac74dfdf635a3f1cfb631bcaa184510`, workflow #485 / run `47825506592`, completed SUCCESS; logs confirm orchestration `13/13` and isolated Apps Script source push SUCCESS.
- No adapter entry point was invoked in Apps Script; no runtime sink was created; no spreadsheet, Script Properties, real lock, production, backup, FACT, Gate, restore writer, trigger, or deployment was accessed or changed. Candidate A2a Phase 4 evidence remains immutable and FAIL_STOP; Phase 5/6 remain unauthorized; production restore remains NOT READY.


## 10. Fake orchestration V2 — locked operation body (7 Dec 2026)

The separate suite `scripts/test-mantul-audit-event-id-index-locked.js` now
executes the actual `mantulAuditIdxRT1RunLocked_()` implementation in a Node
VM with fake sheet/range objects and a fake Advanced Sheets batch API. The
harness does not connect to Google.

Verified workflow #499 / run `47826732934`: SUCCESS. Results:
- Pure design contract: 79/79.
- Public entry-point orchestration V1: 13/13.
- Internal locked-body orchestration V2: 15/15.
- Adapter syntax/static checks: 8/8.
- Source push to the isolated Apps Script test project: SUCCESS.

V2 cases cover truncated probe reads, corrupt and duplicate index entries,
broken probe chains, full probe windows, ledger capacity exhaustion, occupied
targets discovered during recheck, pre-dispatch plan rejection, ambiguous
dispatch exceptions, malformed batch responses, readback exceptions and
mismatches, exact replay, and ledger-envelope tampering. Successful internal
write returns only a pending-lock-release state; it does not itself ACK.

The first V2 CI attempts found a fake-harness defect: the test double initially
read cell values at the wrong object level and therefore wrote blank values.
The fake API was corrected to decode the nested
`UpdateCells.userEnteredValue` property. This was a harness-only correction;
no adapter behavior was changed to make the test pass.

### Remaining gaps

- V2 invokes the locked body directly. It does not yet exercise the actual
  public append entry point, actual locked body, and fake lock together for
  every internal failure branch. The next source-only gate is an integrated
  fake test proving lock release for each early return/exception and proving
  ACK only after exact two-sided readback and successful release.
- The definitive rejection case currently means pre-dispatch batch-plan
  rejection. A post-dispatch service rejection with a reliable authoritative
  no-write signal is not classified separately. Generic dispatch exceptions
  remain `OUTCOME_UNKNOWN` and non-retryable; do not infer rejection from a
  generic thrown exception.
- No real ScriptLock concurrency, Sheets API atomicity, Apps Script runtime
  readback semantics, quotas, or timing have been tested.

No adapter entry point was invoked in Apps Script runtime. No sink, spreadsheet,
Script Properties, real lock, production, backup, FACT, Gate, restore writer,
trigger, or deployment was accessed or mutated. Candidate A2a Phase 4 remains
`FAIL_STOP`; Phase 5/6 remain unauthorized; production restore remains
**NOT READY**.


## 11. Fake orchestration V3 — integrated public append lifecycle (7 Dec 2026)

Added `scripts/test-mantul-audit-event-id-index-lifecycle.js`. Unlike the
earlier separate outer and locked-body suites, this suite executes the actual
`appendMantulRestoreAuditEventIndexedV1()` entry point and actual
`mantulAuditIdxRT1RunLocked_()` body together in a Node VM. Spreadsheet
ranges, Advanced Sheets batchUpdate, and ScriptLock are in-memory doubles.

Workflow #504 / run `47828083020`: SUCCESS. The combined CI test step verified
design contract 79/79, outer orchestration V1 13/13, locked-body V2 15/15,
integrated lifecycle V3 16/16, and static checks 8/8. Source push to the
isolated Apps Script test project succeeded. This is not an Apps Script
runtime test.

V3 verifies: ACK after exact two-sided readback and confirmed release; release
on locked-body early returns and exceptions; no release when lock was not
acquired; non-ACK on ambiguous dispatch, malformed response, readback failure
or mismatch, and release failure; and replay ACK only after successful release.

Review found and corrected an error classification: a locked-body exception
before dispatch, after successful acquisition, was incorrectly reported as
`LOCK_ACQUIRE_UNKNOWN`. It is now `RUNTIME_OPERATION_FAILED` when
`acquired === true`; possibly-started dispatch remains `OUTCOME_UNKNOWN`.
A V3 assertion verifies the corrected status and release. Correction commit
`fc49279d22da757fdfb924b38b5fbeab1101c437` is awaiting CI #505; treat that
correction as pending until the workflow completes successfully.

Next source-only gate: complete #505, then review remaining append and
read-only reconciliation failure paths. No runtime adapter invocation, sink
creation, production/backup/FACT/Gate/restore-writer/trigger/deployment
access or mutation. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6
unauthorized; production restore remains **NOT READY**.


## 12. Fake orchestration V4 — integrated read-only reconciliation (7 Dec 2026)

Added `scripts/test-mantul-audit-event-id-index-reconcile-lifecycle.js`.
It executes the actual public `reconcileMantulRestoreAuditEventIndexedV1()`
and its actual probe/pair-verification helpers in a Node VM with in-memory
fake sheet ranges, ScriptLock, and Advanced Sheets API.

Workflow #511 / run `47828446362`: SUCCESS. Verified suites:
design contract 79/79; outer orchestration V1 13/13; locked-body V2 15/15;
integrated append lifecycle V3 16/16; integrated read-only reconciliation
V4 8/8; static checks 8/8. Source push to the isolated Apps Script test
project succeeded.

V4 tests absent index, exact pair, release failure, index read exception,
ledger read exception, corrupt index, lock unavailable, and lock-service
acquisition exception. Every case asserts zero batchUpdate calls and
unchanged in-memory ledger/index data. Exact pair reconciliation remains
committed-but-unacknowledged and is never treated as append ACK.

Next source-only review: exceptional range shapes, target recheck exceptions,
typed-value failures, and exactly-once release for all paths after successful
lock acquisition. Generic post-dispatch exceptions remain ambiguous and
non-retryable.

No Apps Script runtime adapter invocation, sink creation, production/backup/
FACT/Gate/restore-writer/trigger/deployment access or mutation. Candidate A2a
Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore
remains **NOT READY**.


## 13. Verified ScriptLock ownership and release (7 Dec 2026)

The runtime adapter now verifies ownership with Apps Script `Lock.hasLock()`.
A successful `tryLock()` alone is not enough: `hasLock()` must return true
before the locked operation starts. After `releaseLock()` returns, a second
`hasLock()` must return false before release is considered confirmed and
before append may return `ACKNOWLEDGED`. If ownership cannot be verified,
the adapter fails closed. Read-only reconciliation uses the same checks.
Google's Lock reference documents that `hasLock()` returns false after
`releaseLock()` is called:
https://developers.google.com/apps-script/reference/lock/lock.html

The fake append lifecycle suite now covers 24 cases, including acquisition
ownership mismatch, hasLock exceptions, silent release with ownership still
reported, release verification exception, target range read exceptions, and
malformed ledger/index readback widths. The fake read-only reconciliation
suite covers 11 cases and asserts no writes and unchanged in-memory state.

Workflow #526 / run `47829118343`: SUCCESS. Verified suites: design 79/79,
outer V1 13/13, locked-body V2 15/15, append V3 24/24, reconciliation V4
11/11, static checks 8/8. Source push to isolated Apps Script test project
succeeded. Commit `6081e4e8a45047ec23322e885ea88cf0a77ee2f3`.

Remaining: continue source-only review for malformed typed-cell values and
other exceptional service response shapes. No Apps Script adapter runtime
invocation, sink creation, production/backup/FACT/Gate/restore-writer/trigger/
deployment access or mutation. Candidate A2a Phase 4 remains `FAIL_STOP`;
Phase 5/6 unauthorized; production restore remains **NOT READY**.


## 14. Typed readback edge cases and V6 checkpoint (7 Dec 2026)

Append lifecycle V3 gained two tests for unsupported typed readback cells:
a Date value must fail with `DATE_CELL_UNSUPPORTED`, and a non-finite number
must fail with `CELL_VALUE_NONFINITE`. Both remain
`COMMITTED_UNVERIFIED`, release the acquired lock, and withhold ACK.
Malformed ledger/index readback widths and target range read exceptions are
also covered.

Verified workflow #531 / run `47829402690`: SUCCESS. Suites: design 79/79,
outer orchestration V1 13/13, locked-body V2 15/15, append lifecycle V3
26/26, read-only reconciliation V4 11/11, static checks 8/8. Source push to
isolated Apps Script test project succeeded. Test commit:
`87a40692715420a1b09a898cc75690b9502da61d`.

The adapter now requires `hasLock() === true` after successful acquisition
and `hasLock() === false` after release before ACK can be returned. This is
implemented for append and read-only reconciliation.

Remaining source-only review covers input/config validation edges, preflight
metadata failure shapes, and any remaining typed-cell/API response cases.
No Apps Script adapter runtime invocation, sink creation, production/backup/
FACT/Gate/restore-writer/trigger/deployment access or mutation. Candidate A2a
Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore
remains **NOT READY**.


## 15. Actual fake SpreadsheetApp preflight V7 (7 Dec 2026)

Added `scripts/test-mantul-audit-event-id-index-preflight.js`. This suite
executes the actual `mantulAuditIdxRT1Preflight_()` and actual workbook
metadata validator against fake SpreadsheetApp/spreadsheet/sheet/range
objects. It also invokes the public append entry point with an actual
preflight failure and verifies no lock acquisition or batch dispatch occurs.

V7 covers nine cases: valid metadata, spreadsheet identity mismatch, missing
required tab, header schema mismatch, target grid dimension mismatch,
workbook cell budget exceeded, header read exception, append stopping before
lock/dispatch on preflight failure, and openById exception.

Workflow #538 / run `47829765203`: SUCCESS. Suites: design 79/79, outer
orchestration V1 13/13, locked-body V2 15/15, append lifecycle V3 26/26,
read-only reconciliation V4 11/11, actual fake preflight 9/9, static checks
8/8. Source push to isolated Apps Script test project succeeded. Test commit
`96744c384dc806aa98cd13ceadbe4e6e7bb25179`.

Remaining source-only review: config/input validation edges, unusual workbook
metadata shapes, typed-cell values, and all public API error branches. No
Apps Script adapter runtime invocation, sink creation, production/backup/
FACT/Gate/restore-writer/trigger/deployment access or mutation. Candidate A2a
Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore
remains **NOT READY**.


## 16. Config validation V8 (7 Dec 2026)

Added `scripts/test-mantul-audit-event-id-index-config.js`. It executes the
actual `mantulAuditIdxRT1Config_()` and public append entry point. Nine cases
cover defensive copying, required string fields, safe numeric fields, unique
sheet IDs, power-of-two index capacity, bounded probe size, distinct tab
titles, supported hash version, and invalid-config short-circuit before
preflight or lock acquisition.

Workflow #543 / run `47829959075`: SUCCESS. Suites: design 79/79, outer
orchestration V1 13/13, locked-body V2 15/15, append lifecycle V3 26/26,
read-only reconciliation V4 11/11, fake preflight V7 9/9, config V8 9/9,
static checks 8/8. Source push to isolated Apps Script test project
succeeded. Test commit
`8636e78b0f14b191d722c080879da790d43125b5`.

The V7 documentation workflows #539–#541 also succeeded. Remaining
source-only review covers unusual metadata shapes, typed-cell and service
response edges, and every public error branch. No Apps Script adapter runtime
invocation, sink creation, production/backup/FACT/Gate/restore-writer/trigger/
deployment access or mutation. Candidate A2a Phase 4 remains `FAIL_STOP`;
Phase 5/6 unauthorized; production restore remains **NOT READY**.


## 17. Ambiguous lock acquisition and release V9 (7 Dec 2026)

V9 addresses two additional failure shapes in the actual runtime adapter.
First, `tryLock()` may throw after the current execution has acquired the
lock. Append and reconciliation now re-check ownership and release if
`hasLock() === true`; neither proceeds into its protected operation after
the exception, and both withhold ACK. Second, `releaseLock()` may throw
after the lock has actually been released. The adapter now checks the
postcondition even after the exception; only an observed
`hasLock() === false` confirms release. Still-held or unverifiable locks
remain unknown.

Fake tests: append lifecycle 28/28; read-only reconciliation lifecycle
13/13. Workflow #554 / run `47830838639`: SUCCESS, including isolated source
push. Other suites: design 79/79, outer orchestration 13/13, locked-body
15/15, preflight 9/9, config 9/9, static checks 8/8. Verified commit:
`dad1df884924617316d1202a2fa32237b5802bb9`.

No Apps Script adapter runtime invocation, sink creation, production/backup/
FACT/Gate/restore-writer/trigger/deployment access or mutation. Candidate A2a
Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore
remains **NOT READY**.


## 18. Full lock and workbook metadata review V10 (7 Dec 2026)

Append lifecycle V3 expanded to 29/29 and read-only reconciliation V4 to
14/14. New tests cover a ledger `getLastRow()` exception after lock
acquisition and a reconciliation `hasLock()` acquisition-verification
exception. Both verify lock release, no write dispatch, and no ACK.

The actual fake SpreadsheetApp preflight suite expanded to 14/14, adding
duplicate sheet IDs, duplicate tab titles, nonpositive auxiliary grid
dimensions, unsafe workbook grid cell totals, and `getSheets()` exceptions.
All metadata faults fail closed.

Workflow #562 / run `47831333176`: SUCCESS, including isolated source push.
Consolidated commit:
`e93941e42d2f15f6228d16f68b6f019f7177d04c`. Suites: design 79/79,
outer orchestration 13/13, locked-body 15/15, append V3 29/29,
reconciliation V4 14/14, preflight V10 14/14, config V8 9/9,
static checks 8/8.

No Apps Script adapter runtime invocation, sink creation, production/backup/
FACT/Gate/restore-writer/trigger/deployment access or mutation. Candidate A2a
Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore
remains **NOT READY**.


## 7 December 2026 — Public API failure matrix V11

Hardened the append locked-body row allocator: `getLastRow()` must now return a
safe integer at least 1 (the header row is required by preflight). NaN,
negative, fractional, and infinite values fail closed with
`LEDGER_LAST_ROW_INVALID`; no batch dispatch occurs, and the acquired lock
is released and verified.

Expanded append lifecycle V3 from 29 to **33/33** with four abnormal
`getLastRow()` cases. Expanded read-only reconciliation lifecycle V4 from 14
to **17/17** with invalid-config, preflight-failure, and tryLock-exception
before-acquisition cases. Reconciliation remains strictly read-only on all
paths.

Workflow #569 / run `47831992252`: **SUCCESS**. The workflow reports design
79/79, outer orchestration 13/13, locked body 15/15, append lifecycle 33/33,
reconciliation lifecycle 17/17, fake SpreadsheetApp preflight 14/14, config
9/9, and adapter static checks 8/8. Source push to the isolated Apps Script
test project also succeeded (54 files). Test checkpoint commit:
`56431ae9f340127899653c83aa6a64df109ff9e8`.

No Apps Script adapter runtime invocation, sink creation, production/backup/
FACT/Gate/restore-writer/trigger/deployment access or mutation. No runtime
permission request. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6
unauthorized; production restore **NOT READY**.


## 7 December 2026 — Strict public API result contracts V12

Hardened the runtime adapter against malformed-but-nonthrowing dependency
results. The output of the authoritative event validator is now independently
shape-checked before config or spreadsheet access: event identity/digest/
canonical envelope must be usable, actor and event type must be nonblank
strings, and occurredAt must be a finite number. Both append and read-only
reconciliation apply this guard.

Preflight metadata verdicts must be objects with a boolean `valid` and a
nonempty string `status`. A legitimate `valid:false` verdict preserves its
specific `PREFLIGHT_<status>` failure code; malformed verdict shapes fail
with `PREFLIGHT_VERDICT_INVALID`. Batch-plan verdicts likewise require
`valid === true` and a nonempty status before dispatch. BatchUpdate responses
must contain exactly two non-null, non-array object replies; malformed reply
entries are treated as ambiguous dispatch, with readback/ACK withheld and
lock release still verified.

Fake-only coverage added: locked-body 16/16 (nonboolean batch-plan verdict),
append lifecycle 35/35 (null validator result and malformed reply with lock
release/no ACK), reconciliation lifecycle 18/18 (null validator result before
I/O), preflight 16/16 (truthy nonboolean and missing-status metadata verdicts).
Other suites remain design 79/79, orchestration 13/13, config 9/9, static
checks 8/8. Workflow #580 / run `47832853554` completed **SUCCESS**, including
source push to the isolated Apps Script test project. Checkpoint commit:
`b839306fd997ba3430fe2e25c97807d630a81334`.

Two intermediate workflows (#578 and #579) were red while the strict preflight
contract was being introduced: first, legacy preflight tests expected specific
validator rejection codes; then the public preflight fixture lacked the
canonical envelope required by the newly enforced event shape. Both test
fixtures/status mapping were corrected; final consolidated #580 passed all
suites.

No Apps Script adapter runtime invocation, sink creation, production/backup/
FACT/Gate/restore-writer/trigger/deployment access or mutation. No runtime
permission request. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6
unauthorized; production restore **NOT READY**.


## 7 December 2026 — Readback and lock service failure matrix V13

Introduced `mantulAuditIdxRT1ReadValues_` as the single strict boundary for
Spreadsheet Range reads used by the adapter. It verifies that the sheet has
`getRange`, the returned range has `getValues`, and the returned data is an
array with exactly the requested row count and column width. Distinct failure
codes identify invalid range services, missing read methods, incomplete rows,
and malformed row widths. Probe reads, ledger reads, index slot reads, target
blank checks, and both post-dispatch raw readbacks now use this boundary.

Fake tests now cover null Range objects, absent getValues methods, non-array
read results, malformed probe/readback results, non-boolean hasLock acquisition
and release verification, and missing releaseLock behavior. Every malformed
pre-dispatch read fails without batch dispatch and releases an acquired lock.
Malformed post-dispatch reads produce COMMITTED_UNVERIFIED, withhold ACK, and
still require verified lock release. Reconciliation remains strictly
read-only and releases its lock for malformed read services.

Workflow #588 / run `47833410970` completed **SUCCESS**, including isolated
Apps Script source push. Verified suites: design 79/79, orchestration 13/13,
locked body 19/19, append lifecycle 44/44, read-only reconciliation 20/20,
fake SpreadsheetApp preflight 16/16, config 9/9, static checks 8/8. Test
checkpoint: `bf424a46c230e88ebab6b77c4310bd5157f52646`.

An earlier workflow #584 was red because several per-file pushes triggered
concurrent CI runs while the branch was advancing; its runner/test-count
snapshot was not aligned. The final consolidated latest-branch workflow #588
ran all suites against the completed V13 source and passed. This was test/CI
sequencing, not a failing assertion in the final V13 test set.

No Apps Script adapter runtime invocation, sink creation, production/backup/
FACT/Gate/restore-writer/trigger/deployment access or mutation. No runtime
permission request. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6
unauthorized; production restore **NOT READY**.


## 7 December 2026 — End-to-end lock acquisition invariant V14

The end-to-end review identified a lock acquisition contract gap: the append
and read-only reconciliation entry points previously treated any truthy
`tryLock()` return as acquisition success. Both paths now require the exact
boolean `true`. Exact `false` remains LOCK_UNAVAILABLE. Any other return shape
is LOCK_ACQUIRE_UNKNOWN; the adapter performs an ownership re-check only to
release a lock positively confirmed as held, and never enters append or
reconciliation reads. No malformed acquisition value can reach batchUpdate.

Added fake lifecycle tests for a truthy string result (`'true'`) in both
append and reconciliation. They prove no dispatch/read occurs, any positively
owned lock is released, the postcondition is checked, and ACK remains false.

Workflow #594 / run `47834032895` completed **SUCCESS** against the consolidated
latest source and completed isolated Apps Script source push. Verified suites:
design 79/79, orchestration 13/13, locked body 19/19, append lifecycle 45/45,
read-only reconciliation 21/21, fake SpreadsheetApp preflight 16/16, config
9/9, static checks 8/8. V14 code checkpoint: `8bc4f5d22aac2566679ce241a057e47f01e6f6fa`.

Workflow #592 was red because it tested an intermediate source commit before
the expected lifecycle count was updated; the test itself reported 45/45 with
zero failures. Consolidated latest-branch workflow #594 includes the matching
runner count and all suites passed. Workflow #593 also passed; #594 is the
final consolidated verification.

No adapter runtime invocation, sink creation, production/backup/FACT/Gate/
restore-writer/trigger/deployment access or mutation. No runtime permission
request. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized;
production restore **NOT READY**.


## V15 — Public result ACK boundary

The runtime adapter's public append boundary is authoritative for ACK
semantics. Generic internal results are normalized to
`acknowledged:false` and `automaticRetry:false`. The only append branches
that may acknowledge are:

1. A new append whose locked body reports the pending-release state only after
   exact two-sided raw readback, and whose outer wrapper then confirms the
   ScriptLock is no longer held before finalizing to `ACKNOWLEDGED`.
2. An exact replay whose index slot and referenced ledger row both verify as
   the same event pair, and whose outer wrapper confirms lock release before
   returning `ALREADY_RECORDED_EXACT` with ACK true.

Read-only reconciliation is not an append acknowledgment path. Its public
return boundary always forces `acknowledged:false` and
`automaticRetry:false`, even if an internal verifier returns an inconsistent
object. Reconciliation performs no writes, repairs, or retries.

Fake lifecycle regression cases inject internal `OUTCOME_UNKNOWN` results
with `acknowledged:true` and verify that the public boundaries suppress the
inconsistent ACK. V15 CI #601 passed append lifecycle 46/46 and reconciliation
lifecycle 22/22 alongside all existing suites. This remains source/fake-test
verification only, not Apps Script runtime validation or production readiness.


## V16 — Typed value preservation for existing ledger/index pairs

Existing-pair verification is type-sensitive. Spreadsheet values must retain
both their value and their stored type through the read boundary. The adapter
must not stringify a number/boolean/date before pair comparison, and the
contract must not use `String()` or `Number()` to normalize ledger values.

The ledger pair contract requires:
- EVENT_ID: string, exactly equal to the index EVENT_ID and computed event ID.
- PAYLOAD_DIGEST: string, exactly equal to the index digest and computed
  payload digest.
- LEDGER_ROW: safe integer number, exactly equal to the index pointer.
- Canonical envelope: string, exactly equal to the event's canonical envelope.
- Event label, actor, action, and outcome: exact expected strings.
- Occurred-at value: finite number and exact expected numeric value.

The index slot itself continues to require the expected occupied-state string,
string EVENT_ID/digest, safe integer numeric ledger pointer, and exact numeric
schema version. A type mismatch is an integrity failure, not an exact replay.

V16 fake-only regression tests prove that a numeric ledger EVENT_ID cannot
become an ACK through coercion, and that a non-string canonical-envelope cell
cannot be treated as the canonical JSON string. These tests do not establish
real Sheets service behavior or production readiness.


## V17 — Public status and retry metadata consistency

The public append and read-only reconciliation entrypoints were reviewed
against their actual return paths. The review confirmed that append ACK is
limited to the verified new-append and exact-replay terminal branches;
uncertain dispatch never receives ACK and never enables automatic retry.
Locked-body outcomes distinguish pre-dispatch (`appendAttempted:false`) from
post-dispatch uncertain/unverified outcomes (`appendAttempted:true`).

The review found that two early reconciliation exits
(`INPUT_OR_CONFIG_INVALID` and `PREFLIGHT_FAILED`) omitted
`automaticRetry`, even though all later reconciliation exits explicitly
returned false. Both now return `automaticRetry:false`. Reconciliation
continues to suppress ACK at its public boundary and remains read-only.

Fake lifecycle assertions now require `automaticRetry:false` for invalid
input, invalid configuration, and preflight failure. This strengthens existing
cases without changing the suite count. These source/fake-test checks do not
establish runtime behavior or production readiness.


V17 verification: workflows #614 and #615 both completed successfully.
Both runs passed the complete fake-only suite (design 79, orchestration 13,
locked-body 19, append lifecycle 47, reconciliation lifecycle 24, preflight
16, config 9, static checks 8) and completed isolated Apps Script source
synchronization. No adapter runtime was invoked; no production readiness or
exactly-once guarantee is implied.
