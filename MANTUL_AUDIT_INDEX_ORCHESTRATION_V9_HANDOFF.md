# Mantul Audit EVENT_ID Index — Ambiguous Lock Acquisition and Release V9 Handoff

Date: 7 December 2026
Branch: `restore-runtime-stage1-isolated`
Scope: source and documentation only

## Verified checkpoint

Source/test commit: `dad1df884924617316d1202a2fa32237b5802bb9`.
Workflow #554 / run `47830838639`: **SUCCESS**.

CI suites:
- Design contract: 79/79.
- Outer orchestration V1: 13/13.
- Locked-body V2: 15/15.
- Integrated append lifecycle V3: 28/28.
- Integrated read-only reconciliation V4: 13/13.
- Actual fake SpreadsheetApp preflight V7: 9/9.
- Config validation V8: 9/9.
- Adapter static checks: 8/8.
- Source push to isolated Apps Script test project: SUCCESS.

## V9 lock edge cases

The adapter now re-checks `hasLock()` when `tryLock()` throws. If the
current execution demonstrably owns the lock, it enters the release path and
verifies `hasLock() === false`. It never proceeds into the locked operation
after a throwing `tryLock()`; result remains `LOCK_ACQUIRE_UNKNOWN` and
cannot ACK.

Append and read-only reconciliation both have fake cases where `tryLock()`
sets ownership and then throws. Both prove the owned lock is released, no
write dispatch occurs, and ACK is withheld.

Release handling now checks the postcondition even when `releaseLock()`
throws. If `hasLock() === false` is then observed, release is verified. If
ownership remains true or the verification throws, release remains unknown.
Append may ACK after an otherwise exact two-sided readback only when that
post-release check confirms false. Reconciliation remains read-only and
never ACKs.

Append lifecycle V3: 28/28. Reconciliation lifecycle V4: 13/13.

## Known CI sequencing note

Earlier intermediate runs #548 and #551 were red because their commits
preceded the corresponding runner count updates; their logs show the newly
expanded suite itself had zero failing assertions, but the runner rejected
the old expected count. The consolidated workflow #554 ran the final runner
and all suites successfully, including the isolated source push.

## Hard boundaries

No adapter invocation in Apps Script runtime. No sink creation. No production,
backup, FACT, Gate, restore-writer, trigger, or deployment access/mutation.
No runtime permission request. Candidate A2a Phase 4 remains `FAIL_STOP`;
Phase 5/6 unauthorized. Production restore remains **NOT READY**.
