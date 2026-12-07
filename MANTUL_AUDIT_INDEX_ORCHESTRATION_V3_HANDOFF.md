# Mantul Audit EVENT_ID Index — Fake Orchestration V3 Handoff

Date: 7 December 2026
Branch: `restore-runtime-stage1-isolated`
Scope: source and documentation only

## Latest verified work

V3 adds `scripts/test-mantul-audit-event-id-index-lifecycle.js`, an integrated
fake lifecycle test. It loads the actual public
`appendMantulRestoreAuditEventIndexedV1()` entry point and actual
`mantulAuditIdxRT1RunLocked_()` body in Node VM. Spreadsheet ranges, the
Advanced Sheets batch API, and ScriptLock are deterministic in-memory doubles.

- Workflow #504 / run `47828083020`: SUCCESS.
- Design contract: 79/79.
- Outer orchestration V1: 13/13.
- Locked-body V2: 15/15.
- Integrated lifecycle V3: 16/16.
- Adapter static checks: 8/8.
- Source push to isolated Apps Script project: SUCCESS.

## V3 lifecycle coverage

1. ACK only after batch dispatch, exact two-sided readback, and successful lock release.
2. Probe read exception releases acquired lock and does not ACK.
3. Corrupt index early return releases lock.
4. Ledger capacity exhaustion releases lock.
5. Occupied target early return releases lock.
6. Pre-dispatch plan rejection releases lock without dispatch.
7. Ambiguous dispatch releases lock, remains non-retryable, and does not ACK.
8. Malformed dispatch response releases lock and does not ACK.
9. Ledger readback exception releases lock and does not ACK.
10. Readback mismatch releases lock and does not ACK.
11. Release exception after exact readback withholds ACK.
12. Lock unavailable does not release a lock that was not acquired.
13. getScriptLock exception fails closed.
14. tryLock exception fails closed.
15. Exact replay ACKs only after successful release.
16. Exact replay release failure withholds ACK.

## V3 review correction

Review found that an exception thrown by the locked body before dispatch was
being labelled `LOCK_ACQUIRE_UNKNOWN` even after `tryLock` had succeeded.
The outer catch now classifies this as `RUNTIME_OPERATION_FAILED` when
`acquired === true`, while preserving `OUTCOME_UNKNOWN` after a possibly
started dispatch and `LOCK_ACQUIRE_UNKNOWN` when acquisition itself is
uncertain. The lifecycle assertion now checks the corrected status and
confirmed release.

The correction is in commit `fc49279d22da757fdfb924b38b5fbeab1101c437`;
its CI run #505 is the verification gate. Do not call the corrected commit
fully verified until run #505 completes successfully.

## Remaining source-only review

- Inspect all branches of append and read-only reconciliation for exception
  classification, release behavior, and accidental ACK paths.
- Consider adding integrated tests for preflight failure and reconciliation
  read failures/release failures if current outer suite does not cover them
  against actual service-double paths.
- Review the semantics of ScriptLock acquisition exceptions: if acquisition
  cannot be established, do not pretend release was confirmed.
- Preserve ambiguous dispatch as non-retryable; do not infer definitive
  post-dispatch rejection from generic exceptions.
- Keep reconciliation read-only: zero batchUpdate calls.

## Hard boundaries

- No adapter invocation in Apps Script runtime.
- No new sink, ledger, index sheet, or spreadsheet.
- No production, backup, FACT, Gate, restore-writer, trigger, or deployment
  access or mutation.
- No new runtime permission request until source-only review is complete.
- Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 remain unauthorized.
- Production restore remains **NOT READY**.

## Next action

Complete CI #505. Then continue source-only review of all remaining failure
paths and reconcile any discovered issues with fake tests before changing
operational authorization.
