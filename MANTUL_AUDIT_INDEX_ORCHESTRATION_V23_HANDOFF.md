# Mantul Audit EVENT_ID Orchestration — V23 Handoff

**Date:** 7 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Final verification:** Workflow #655 / run `47845067534` — SUCCESS  
**Journal update:** `516be938088633207f7e27a6c420db52a3d33ce5`

## V23 objective

Compose the actual pure cross-layer writer/verifier coordinator functions with
the V21 persisted Stage 2 descriptor builder and fake reconciliation sink.
This is not an operational caller and does not invoke the runtime adapter.

## Files

- `FactCompactionProductionRestoreV23ActualCoordinatorDescriptorContract.gs`
- `scripts/test-mantul-restore-v23-actual-coordinator-descriptor.js`
- `scripts/test-mantul-audit-event-id-index-contract.js` (CI wiring)
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md` (V23 findings)

## Final result

**6/6 V23 fake-only composition assertions passed.**

The assertions prove:
1. Actual writer coordinator STARTED and terminal events use persisted descriptors. The terminal event binds to the durable writer `lastBatchReceipt`.
2. Writer STARTED append ambiguity persists the exact descriptor before range I/O; simulated restart and read-only reconciliation use the same event with no second append.
3. Definite no-write leaves the pending descriptor, active batch and lease intact; no range I/O occurs.
4. Verifier mismatch remains `RECOVERY_REQUIRED`; its missing terminal identity is detected and blocked.
5. Verifier STARTED append ambiguity blocks compare I/O and can be reconciled read-only after simulated restart.
6. Verifier terminal success identity gap is explicitly detected and blocked.

CI #655 / run `47845067534`: **SUCCESS**  
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47845067534

The workflow pushed source to the isolated Apps Script test project only. No Apps Script function or adapter was executed.

## Critical finding — verifier terminal batch identity is not durable

The writer path is supportable because its session retains `lastBatchReceipt`
after clearing `activeBatch`.

The verifier path is not yet supportable for terminal events:
- `mantulProdRestoreVerifyCompareBatch_()` clears `verifierSession.activeBatch`.
- The verifier session does not persist a `lastBatchReceipt` or equivalent immutable completed-batch descriptor.
- The coordinator then calls the terminal audit callback with only phase and batchKey.
- A restart-safe terminal descriptor cannot be reconstructed from the persisted verifier session.

V23 therefore fails closed at `VERIFY_TERMINAL_AUDIT` and `MISMATCH_AUDIT`.
Mismatch remains `RECOVERY_REQUIRED`. The coordinator sets
`auditAmbiguous=true` conservatively when the bridge cannot build a terminal
descriptor, even though no terminal append is dispatched.

Do not work around this with an in-memory-only cache; it would not survive a
worker restart and would not prove durable identity binding.

## Next stage — V24

First design and test a durable immutable verifier batch receipt:
- persist the exact batch descriptor before compare I/O;
- retain it after compare clears `activeBatch`;
- bind success and mismatch terminal events to the exact receipt;
- include canonical mismatch evidence;
- test persistence failure before/after apply, worker restart, append ambiguity,
  read-only reconciliation, and no sequence reuse.

Review the state-contract design before modifying verifier/coordinator source.
Keep V24 fake-only. Do not wire the EVENT_ID runtime adapter.

## Hard boundaries

- No EVENT_ID adapter runtime invocation.
- No Apps Script services, real spreadsheet/range I/O, Script Properties, or real locks.
- No production/backup/FACT/Gate/restore writer, trigger, deployment, or permission changes.
- Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized.
- Production restore remains **NOT READY**.
- No exactly-once or production-readiness claim.
