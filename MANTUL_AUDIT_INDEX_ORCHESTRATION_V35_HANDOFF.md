# Mantul Audit EVENT_ID Orchestration — V35 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Fake-only adversarial ACK failure, restart, read-only recovery and two-worker revision race. No operational caller integration.

## V35 changes
- Added `FactCompactionProductionRestoreV35AckFailureRestartAdversarialContract.gs`.
- Added `scripts/test-mantul-restore-v35-ack-failure-restart-adversarial.js`.
- Wired V35 into `scripts/test-mantul-audit-event-id-index-contract.js`.
- Uses actual pure Stage2 descriptor prepare/rebuild/acknowledge, V30 coordinator transitions, actual persistence envelope builder/parser and V34 coordinator-state envelope bridge.
- Added an in-memory serialized-envelope store with two injected commit cut-points: fail-before-write and write-then-throw (unknown response outcome).
- Added two worker load tokens from the same revision to exercise stale commit rejection.

## V35 assertions
**10/10 fake-only assertions passed**:
1. Sink ACK observed; metadata ACK commit fails before write; reload retains pending descriptor and blocks event 2.
2. Metadata ACK write succeeds but response is lost; reload proves durable ACK, sequence advances, event 2 can be prepared without append retry.
3. Restart before dispatch rebuilds the exact immutable pending descriptor; no append.
4. Restart after dispatch but before ACK remains ambiguous and blocks event 2.
5. Read-only reconciliation candidate does not commit, append, clear pending state, or set lastAcknowledged.
6. RECONCILIATION_EXACT does not itself satisfy ACK persistence; explicit sink-ACK observation then explicit ACK persistence are required.
7. Two workers loaded at the same revision produce the same deterministic next-event identity; only the first commit succeeds, the stale second commit is rejected.
8. Stale worker cannot replace the winner's pending descriptor.
9. Unknown/pending recovery path does not automatically retry or commit.
10. Tampered Stage2/V30 cross-owner sequence is rejected by the V34 bridge.

## Related correction
V34 reload now returns `schemaVersion: 1` in the reconstructed V30 snapshot, required by the V30 validator. This was found when V35 introduced an envelope-backed fake store and is included in the passing V35 source checkpoint.

## Verification
Workflow #756 / run `47948968082`: **SUCCESS**.
- Full Node fake-only contract suite passed.
- V34: 8/8; V35: 10/10.
- Source synchronization to isolated Apps Script test project succeeded.
- No Apps Script function executed; no deployment occurred.

https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47948968082

Intermediate red runs exposed test/model integration issues (V34 reload snapshot schema propagation, the reconciliation ACK precondition, and exact expected owner-mismatch error classification). Each was corrected and the consolidated #756 run passed. The red runs are not treated as passing evidence.

## Limitations / next gate
- Fake serialized storage is not Apps Script Properties and does not prove atomicity, crash durability, or real cross-execution CAS.
- Two-worker test proves the V30 fake store's expected-revision guard, not production concurrency behavior.
- No operational coordinator/adapter caller integration.
- Fake digest is not cryptographic authentication.
- No exactly-once or production-readiness claim.

## Hard boundaries
No EVENT_ID adapter invocation, Apps Script function/service execution, real sink, spreadsheet/range I/O, Script Properties, real locks, production/backup/FACT/Gate/restore writer, triggers, deployment, or permission changes.

Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized; production restore **NOT READY**.
