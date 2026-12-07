# Mantul Audit EVENT_ID Index Orchestration — V22 Handoff

**Date:** 7 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**V22 verification:** Workflow #645 / run `47841865734` — SUCCESS  
**Journal update commit:** `0244059968f34b42d235c1ed47c0ae310850920c`

## Objective

Adversarially test the persisted Stage 2 audit descriptor against coordinator-shaped writer/verifier batch, lease, persistence, append-ambiguity and recovery state. This remains fake-only contract work.

## Files added / changed

- `FactCompactionProductionRestoreV22AdversarialCoordinatorContract.gs`
- `scripts/test-mantul-restore-v22-adversarial-coordinator.js`
- `scripts/test-mantul-audit-event-id-index-contract.js` — V22 runner wired into CI.
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md` — V22 result and explicit limitations.

## Final test result

**15/15 V22 fake-only tests passed.**

Coverage:
1. Writer STARTED descriptor binds to exact active batch.
2. A terminal writer event cannot be prepared against a different active batch.
3. Multiple writer batch events use monotonic sequence numbers only after ACK.
4. Batch identity tampering is detected during descriptor rebuild.
5. Persistence failure before apply leaves no saved envelope and preserves the pending in-memory descriptor.
6. Persistence failure after apply can be recovered after simulated restart with the exact descriptor and lease.
7. Append ambiguity followed by simulated restart is reconciled read-only using the same EVENT_ID.
8. An absent event remains unknown and reconciliation performs no second append.
9. Pending descriptor preserves active batch and worker lease; release remains blocked.
10. Verifier STARTED descriptor binds to its active verify batch.
11. Verifier success uses the next sequence after ACK.
12. Acknowledged mismatch does not clear RECOVERY_REQUIRED.
13. Audit ambiguity blocks sequence advancement and preserves lease.
14. Operator AUTHORIZED / OPERATION_STARTED / RESTORE_AUTHORIZED events remain outside this stream.
15. Wrong operation binding is rejected by persistence parsing.

## CI

Workflow #645 / run `47841865734`: **SUCCESS**  
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47841865734

The workflow ran the existing test chain plus V22 (15/15), then synchronized source to the isolated Apps Script test project. It did not execute any Apps Script function or adapter.

Final V22 test commit: `2ea3da0530674267bd1a14a7ced01eaa5dc8fdf7`  
Journal commit: `0244059968f34b42d235c1ed47c0ae310850920c`

## Important limitation

V22 is a coordinator-boundary contract using coordinator-shaped in-memory state. It does **not yet invoke the existing full cross-layer writer/verifier coordinator functions** as one composed lifecycle. It does not close the V20 runtime-caller gap and does not prove end-to-end coordinator integration. The existing cross-layer coordinator still uses its fake `appendAudit()` path, not the Stage 2 descriptor contract or EVENT_ID runtime adapter.

## Next stage — V23

Compose the actual pure cross-layer writer/verifier coordinator functions with the V21/V22 persisted descriptor contract in a dedicated Node VM runner. Keep all workbook ranges, persistence and audit sink in memory. Exercise multiple real coordinator-prepared writer batches, verifier batches, mismatch and recovery, and failure/restart boundaries. If the current coordinator's state model cannot safely carry a pending descriptor, document the mismatch before altering either contract.

Do not create an operational caller or wire the EVENT_ID runtime adapter.

## Hard boundaries

- No EVENT_ID adapter runtime invocation.
- No Apps Script service execution; no sink creation; no spreadsheet or range I/O.
- No production, backup, FACT, Maintenance Gate, restore writer, trigger, cache, deployment, or runtime permission changes.
- Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized.
- Production restore remains **NOT READY**.
- No exactly-once or production-readiness claim.
