# Mantul Audit EVENT_ID Index — Work Journal

## 7 December 2026 — Fake Orchestration V2

### Scope
Source and documentation only on `restore-runtime-stage1-isolated`. The actual
locked operation body was tested in Node VM with in-memory fake dependencies.
No Apps Script adapter execution was performed.

### Changes
- Added `scripts/test-mantul-audit-event-id-index-locked.js`.
- Wired the suite into `scripts/test-mantul-audit-event-id-index-contract.js`.
- Fake API decodes the nested `UpdateCells.userEnteredValue` payload and
  simulates the two range writes/readbacks.
- The first CI attempts exposed a test-harness mapping defect: the fake API
  initially read cell values from the wrong object level, writing blanks. The
  harness was corrected to unwrap `userEnteredValue`; no adapter source change
  was required for that correction.

### Final verification
- Commit: `22f82105ac1e1a8857d727b0b2c6da01a6bcc0b6`.
- Workflow #499 / run `47826732934`: **SUCCESS**.
- Design contract: 79/79.
- Outer orchestration V1: 13/13.
- Internal locked-body V2: 15/15.
- Static checks: 8/8.
- Isolated Apps Script source push: SUCCESS.

### V2 assertions
1. Actual locked body writes both sides and returns pending release only.
2. Truncated index probe fails closed.
3. Corrupt slot blocks dispatch.
4. Duplicate EVENT_ID blocks dispatch.
5. Empty slot before a matching ID is chain corruption.
6. Full probe window is not insertable.
7. Ledger capacity exhaustion blocks dispatch.
8. Occupied target discovered during recheck blocks dispatch.
9. Invalid batch plan is rejected before dispatch.
10. Dispatch exception remains ambiguous and non-retryable.
11. Malformed batch response remains ambiguous.
12. Ledger readback exception withholds confirmation.
13. Two-sided readback mismatch withholds confirmation.
14. Exact replay verifies the full ledger/index pair without dispatch.
15. Ledger-envelope tampering blocks exact replay.

### Remaining review gates
- Integrate actual public append entry point + actual locked body + fake lock,
  proving release on every internal branch and ACK ordering end-to-end.
- The current definite rejection case is pre-dispatch plan rejection only.
  Generic dispatch exceptions remain `OUTCOME_UNKNOWN`; no speculative
  post-dispatch error classifier has been added.
- No real ScriptLock, Sheets API, spreadsheet, sink, production, backup, FACT,
  Gate, restore writer, trigger, or deployment behavior has been tested.

### Status
Fake V2 passes. This is not runtime readiness. Candidate A2a Phase 4 remains
`FAIL_STOP`; Phase 5/6 unauthorized; production restore **NOT READY**.


## 7 December 2026 — Fake Orchestration V3 integrated lifecycle

### Integrated suite
Added `scripts/test-mantul-audit-event-id-index-lifecycle.js`. It executes
both the actual public append entry point and actual locked operation body in
one Node VM run, with fake spreadsheet ranges, fake Advanced Sheets API, and
fake ScriptLock. No Google service is contacted.

Workflow #504 / run `47828083020`: **SUCCESS**.
- Design contract: 79/79.
- Outer orchestration V1: 13/13.
- Locked-body V2: 15/15.
- Integrated lifecycle V3: 16/16.
- Static checks: 8/8.
- Source push to isolated Apps Script project: SUCCESS.

### Lifecycle assertions
The 16 cases cover ACK ordering, lock release after internal early returns and
exceptions, corrupt index, capacity exhaustion, occupied target, pre-dispatch
rejection, ambiguous dispatch, malformed response, readback exception and
mismatch, release failure, lock unavailable/acquisition exceptions, and exact
replay with successful/failed release.

### Review correction discovered during V3
A locked-body exception before dispatch was incorrectly classified as
`LOCK_ACQUIRE_UNKNOWN` despite a successful lock acquisition. Updated the
outer catch to return `RUNTIME_OPERATION_FAILED` when the lock is known to
have been acquired, while retaining `OUTCOME_UNKNOWN` for possibly started
dispatch and `LOCK_ACQUIRE_UNKNOWN` for uncertain acquisition. Added an
assertion checking the corrected status and confirmed release.

Correction commit: `fc49279d22da757fdfb924b38b5fbeab1101c437`.
CI #505 is the verification gate; do not mark this correction complete until
that workflow succeeds.

### Boundaries and remaining gates
All work remains source/documentation-only. No adapter runtime execution,
sink creation, production/backup/FACT/Gate/restore-writer/trigger/deployment
access or mutation. Next: complete #505, then review all remaining append and
read-only reconciliation failure paths with fake dependencies. Candidate A2a
Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore
**NOT READY**.


## 7 December 2026 — Fake Orchestration V4 read-only reconciliation lifecycle

Added `scripts/test-mantul-audit-event-id-index-reconcile-lifecycle.js` and
wired it into the existing CI runner. It executes the actual
`reconcileMantulRestoreAuditEventIndexedV1()` public function and actual
probe/pair-verification helpers in a Node VM using in-memory fake ranges,
ScriptLock, and Advanced Sheets API.

Workflow #511 / run `47828446362`: **SUCCESS**.
- Design contract: 79/79.
- Outer orchestration V1: 13/13.
- Locked-body V2: 15/15.
- Integrated append lifecycle V3: 16/16.
- Integrated read-only reconciliation lifecycle V4: 8/8.
- Static checks: 8/8.
- Source push to isolated Apps Script test project: SUCCESS.

The eight reconciliation cases cover absent index, exact ledger/index pair,
lock-release failure, index-read exception, ledger-read exception, corrupt
index, lock unavailable, and lock-service acquisition exception. Each
asserts zero batchUpdate calls and unchanged in-memory ledger/index state.
An exact pair is intentionally returned as committed-but-unacknowledged:
reconciliation is not an append ACK path.

The V3 correction classifying pre-dispatch locked-body exceptions after
successful lock acquisition as `RUNTIME_OPERATION_FAILED` was verified by
CI #505 and its assertion by #506.

Remaining source-only review: exceptional range shapes, target recheck errors,
typed-value failures, and exact one-time release on all acquired-lock paths.
Do not infer a definitive post-dispatch rejection from generic exceptions.

No Apps Script adapter runtime invocation, sink creation, production/backup/
FACT/Gate/restore-writer/trigger/deployment access or mutation. Candidate A2a
Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore
**NOT READY**.
