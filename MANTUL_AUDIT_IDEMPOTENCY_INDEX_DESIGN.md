# Mantul Audit EVENT_ID Index Design — Review Draft

**Status:** SOURCE-ONLY DESIGN DRAFT — NOT IMPLEMENTED — NOT APPROVED FOR RUNTIME
**Date:** 7 December 2026
**Branch:** restore-runtime-stage1-isolated
**Context:** Candidate A2a Phase 4 runtime benchmark returned FAIL_STOP at ledger baseline 5,000.

## 1. Objective

Reduce EVENT_ID duplicate lookup from a full-ledger scan inside ScriptLock to a bounded, deterministic index lookup while preserving fail-closed duplicate and ambiguous-outcome behavior.

This document is a design proposal only. It does not authorize source runtime edits, provisioning, sink changes, Script Properties changes, runtime execution, benchmark, or deployment.

## 2. Evidence and current bottleneck

Current A2a calls mantulAuditRT4Find_() after acquiring the project ScriptLock. The helper reads every EVENT_ID from column A (row 2 through lastRow) and loops through the values. The scan is O(N) and runs inside the lock.

| Ledger baseline | rowsScanned p95 | lookup p95 | lockHold p95 |
|---:|---:|---:|---:|
| 0 | 0 | 203 ms | 469 ms |
| 100 | 118 | 258 ms | 492 ms |
| 500 | 518 | 377 ms | 587 ms |
| 1,000 | 1,018 | 652 ms | 879 ms |
| 5,000 | 5,018 | 1,022 ms | 1,255 ms |

At baseline 5,000 the lock-hold p95 exceeded the 1,000 ms gate. The 2,000 ms per-trial maximum was not exceeded. The overall result remains FAIL_STOP.

## 3. Proposed architecture: same-spreadsheet fixed-slot hash index

Use the audit ledger as the canonical event record and add a dedicated EVENT_ID_INDEX tab in the same spreadsheet. The index is a fixed-capacity open-addressed hash table. Slot count, maximum probe length, and load-factor ceiling are configuration decisions to settle during detailed design; no capacity is approved by this draft.

Each occupied index slot stores at least: full EVENT_ID; payload/canonical-envelope digest; canonical ledger row number; and index schema/version plus occupied marker.

The slot is selected from a stable hash of the full EVENT_ID. Collision resolution uses deterministic linear probing with a strict maximum probe bound. Lookup reads only a bounded window of index slots, not the full audit ledger. If the probe bound is exhausted, index capacity is exceeded, schema is invalid, or a slot/ledger relationship is inconsistent, return a fail-closed error and do not append.

The full EVENT_ID is compared after hashing; a hash-prefix match alone is never identity. Same EVENT_ID with different payload is a conflict. Exact canonical envelope is an exact replay. Multiple matches or inconsistent pointers are an integrity failure.

## 4. Atomic write protocol

The ledger row and index slot must be written in one Google Sheets API spreadsheets.batchUpdate request, targeting two non-overlapping ranges in the same spreadsheet. The request contains (1) one canonical ledger row at the next ledger row and (2) one index slot containing EVENT_ID, digest, and that ledger row pointer.

The spreadsheet batch update is the intended atomic boundary: both updates apply together or neither applies. This behavior and response semantics must be verified against the official API contract before implementation. Do not split the ledger append and index update into separate API calls.

Cooperative same-project ScriptLock remains held from index lookup through row allocation, batchUpdate dispatch, and exact readback. It serializes cooperating invocations only; it is not a global mutex and does not protect against manual edits, other Apps Script projects, API clients, or external writers.

After batchUpdate returns, read back only the exact index slot and exact ledger row and verify all fields and the row pointer. A successful API response alone is insufficient. A thrown transport error, malformed response, failed readback, or lock-release failure must not be reported as acknowledged success.

## 5. State classification and ambiguity

| Observed state | Decision |
|---|---|
| Index slot and pointed ledger row both match exact EVENT_ID + digest + canonical payload | ALREADY_RECORDED_EXACT / acknowledged replay |
| Same EVENT_ID exists with different digest or payload | EVENT_ID_PAYLOAD_CONFLICT; no append |
| More than one exact EVENT_ID match or conflicting pointers | INDEX_INTEGRITY_FAILURE; stop |
| Index slot empty and ledger append target empty before dispatch | Eligible for one atomic batch update |
| Batch update throws after dispatch may have started | OUTCOME_UNKNOWN; never blind retry |
| Index/ledger pair mismatched after dispatch or during reconciliation | OUTCOME_UNKNOWN or INDEX_INTEGRITY_FAILURE; stop and preserve evidence |
| Probe bound/capacity exhausted | INDEX_CAPACITY_OR_PROBE_LIMIT; no append |

Recovery must inspect both the deterministic index probe chain and ledger row. Never infer success from only one side. Automatic retry is excluded. A later explicit retry could only be considered after separately reviewed reconciliation proves the original atomic batch did not commit, and would require a separately approved procedure.

## 6. Why not a Script Properties index

Script Properties are not transactionally atomic with Sheets writes. Updating a property index and a sheet ledger row creates a dual-write crash window. A property-based index therefore needs a more complex journal/outbox/reconciliation protocol and is not the preferred first design.

Keeping both canonical ledger row and index slot in the same spreadsheet allows one spreadsheet batch update to be the proposed atomic boundary. Script Properties may hold immutable configuration/identity only; they must not be the authoritative mutable EVENT_ID index.

## 7. Capacity, collision, and maintenance controls

- Choose slot count based on forecast event volume and the spreadsheet total-cell budget.
- Define a conservative maximum load factor and maximum probe count before implementation.
- When either threshold is reached, fail closed; do not resize, rehash, or rebuild automatically during append.
- Index rebuild/migration requires a separate maintenance window, verified source ledger, external write freeze, backup/restore plan, and explicit approval.
- Validate slot range, hash algorithm version, full EVENT_ID, payload digest, ledger row pointer, headers, sheet IDs, and expected grid dimensions.
- Treat manual edits to either ledger or index as integrity incidents; do not silently repair or overwrite.

## 8. Alternatives considered

**Script Properties map — rejected as primary index.** PropertiesService and Sheets do not share an atomic transaction; this introduces dual-write consistency risk and storage limits.

**Move lookup outside ScriptLock — rejected as standalone optimization.** Two concurrent invocations could both observe absence and append the same EVENT_ID.

**Optimize full-scan batching — insufficient.** It may reduce call overhead but remains O(N), while observed scan time grows with ledger size.

**Separate database with unique document key — future option only.** It introduces a second system of record and cross-system reconciliation, outside this minimal design.

## 9. Required static/fake contract coverage

1. Exact replay is detected through index and does not append.
2. Same EVENT_ID with changed payload is rejected.
3. Hash collision with different EVENT_ID probes to another slot and preserves identity.
4. Probe-chain wraparound works at index boundary.
5. Probe bound exhausted => fail closed, no append.
6. Duplicate/corrupt slot and wrong row pointer => fail closed.
7. Atomic batchUpdate request contains both ledger and index writes in one request.
8. Response loss/exception after dispatch => OUTCOME_UNKNOWN, no automatic retry.
9. Reconciliation verifies both sides and distinguishes committed, not committed, and inconsistent states.
10. Lock acquisition/release failures remain terminal and never produce acknowledged success.
11. External-writer limitations are explicit; no exactly-once or global serialization claim.
12. Index capacity/load-factor guard and schema/version mismatch fail closed.

## 10. Approval gates and safety boundaries

- This is a design-only draft. No source runtime implementation is authorized.
- Phase 4 one-shot approval has been consumed; Candidate A2a sink and raw benchmark evidence must be retained and not reused, cleared, deleted, reseeded, or manually appended.
- Phase 5 and Phase 6 remain NOT AUTHORIZED. Phase 5 cannot proceed because Phase 4 failed its ledger performance gate.
- Any future runtime proof requires a newly created disposable sink, a new one-shot test plan, and explicit user approval. Do not use production, backup, FACT, RAW, INDEX, Maintenance Gate, restore writer, triggers, or deployment.
- No exactly-once guarantee is claimed. ScriptLock is cooperative same-project serialization only.

## 11. Recommendation

Proceed to detailed static design review of this same-spreadsheet fixed-slot index and atomic spreadsheets.batchUpdate protocol. Do not implement until batch request schema, index capacity, collision strategy, recovery classification, and test matrix are reviewed and accepted. Runtime testing is a separate approval decision.
