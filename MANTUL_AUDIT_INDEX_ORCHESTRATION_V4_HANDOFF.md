# Mantul Audit EVENT_ID Index — Fake Orchestration V4 Handoff

Date: 7 December 2026
Branch: `restore-runtime-stage1-isolated`
Scope: source and documentation only

## Verified source checkpoint

Latest test source commit: `6018422061ee56c81461e8fdd907f933536c68cf`.
Workflow #511 / run `47828446362`: **SUCCESS**.

CI test suites:
- Design contract: 79/79.
- Outer orchestration V1: 13/13.
- Locked-body V2: 15/15.
- Integrated append lifecycle V3: 16/16.
- Integrated read-only reconciliation lifecycle: 8/8.
- Adapter static checks: 8/8.
- Source push to isolated Apps Script test project: SUCCESS.

## What V4 adds

`scripts/test-mantul-audit-event-id-index-reconcile-lifecycle.js` executes the
actual `reconcileMantulRestoreAuditEventIndexedV1()` public function and its
actual probe/verification helpers in Node VM. All Sheets ranges, lock, and
batch API dependencies are fake in-memory doubles.

The eight cases verify:
1. No index entry is reported as unknown, with release and no write.
2. Exact pair is reported as committed-but-unacknowledged, never ACK, read-only.
3. Release failure after exact pair remains unknown.
4. Index read exception releases lock and remains unknown.
5. Ledger read exception during pair verification releases lock and remains unknown.
6. Corrupt index is reported without mutation.
7. Lock unavailable does not release an unacquired lock or write.
8. Lock service acquisition exception fails closed without false release.

Every case asserts zero batchUpdate calls and unchanged in-memory ledger/index
contents. This tests the read-only behavior of the code against fakes; it does
not establish real Google Sheets runtime behavior.

## Prior V3 correction

The append lifecycle suite also verifies the corrected exception classification:
if the locked body throws before dispatch after successful lock acquisition,
the result is `RUNTIME_OPERATION_FAILED`, and the acquired lock is released.
Possibly-started dispatch remains `OUTCOME_UNKNOWN`. This correction passed
workflow #505; its added assertion passed #506.

## Remaining source-only review

- Continue branch-by-branch review of append and reconciliation.
- Review the boundary where `tryLock` itself throws: acquisition is uncertain,
  so no release is claimed and no ACK is possible.
- Confirm all public paths keep read-only reconciliation write-free.
- Do not infer a definitive post-dispatch rejection from generic exceptions.
- Consider remaining exceptional shapes in fake ranges (malformed rows, throws
  during target recheck, malformed typed values) where useful.

## Hard boundaries

No adapter execution in Apps Script runtime. No sink creation. No production,
backup, FACT, Gate, restore-writer, trigger, or deployment access/mutation.
No runtime permission request until source-only review is complete.
Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized.
Production restore remains **NOT READY**.

## Next action

Continue source-only review of exceptional range shapes and ensure every
acquired-lock path releases exactly once, with no premature ACK.
