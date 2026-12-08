# Mantul Audit EVENT_ID Orchestration — V43 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Adversarial restart and commit cut-points over V42 canonical-only envelope persistence, with in-memory fake store only.

## Why V43

V42 shows the canonical-only state shape fits within the V1 envelope cap across prepared, acknowledged, writer-complete, verifier-complete and terminal-receipt stages. V43 tests whether the compact canonical owner remains safe across reload and uncertain persistence outcomes.

## Fake store model

- Stores only the actual V1 serialized envelope.
- Rehydrates canonical `coordinatorAuditState` and derives Stage2/root active-batch projections on read.
- Uses actual envelope builder/parser and V30 state transition functions.
- Injects fail-before-write and write-then-throw at the fake store commit boundary.
- Has no sink append method, Apps Script service, spreadsheet, Script Properties or ScriptLock.

## 9 adversarial assertions

1. Restart rehydrates the exact pending Stage2 descriptor from canonical owner.
2. Fail-before-write leaves PREPARED state unchanged.
3. Write-then-throw reloads DISPATCH_MAY_HAVE_STARTED and remains ambiguous.
4. Ambiguous restart blocks range I/O, compare I/O, next batch and lease release.
5. Explicit sink-ACK observation followed by explicit ACK persistence advances sequence and clears pending state.
6. Stale worker cannot overwrite the winner after revision advances.
7. Terminal verifier receipt survives canonical-only reload after writer completion; writer readback receipt remains separate.
8. Tampered Stage2 projection fails before serialization.
9. No sink append or runtime service exists in this harness.

## Artifacts

- `FactCompactionProductionRestoreV43CanonicalOnlyRestartCutpointsContract.gs`
- `scripts/test-mantul-restore-v43-canonical-only-restart-cutpoints.js`
- V43 hook in `scripts/test-mantul-audit-event-id-index-contract.js`
- This handoff and journal entry.

## Verification

Workflow #838 / run `47953418329` concluded **SUCCESS**. V43 passed 9/9 fake-only adversarial assertions, the full Node contract suite passed, and source synchronization to the isolated Apps Script test project succeeded. The first V43 attempt exposed a stale root `auditAmbiguous` projection after V30 dispatch transition; the corrected fake store now regenerates Stage2 and ambiguity projections from canonical state before serialization, while direct serialization still rejects tampered projections. A fake store cut-point pass is not proof of Apps Script Properties atomicity, ScriptLock concurrency or real cross-execution CAS.

## Boundaries

Fake-only and pure serialization. No operational coordinator/adapter modification or execution; no Apps Script function/service execution; no spreadsheet/range I/O; no Script Properties, real ScriptLock, or real sink; no production/backup/FACT/Gate/restore writer; no triggers, deployment, or permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore `NOT READY`. No exactly-once claim.
