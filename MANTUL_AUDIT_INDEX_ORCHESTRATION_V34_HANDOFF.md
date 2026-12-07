# Mantul Audit EVENT_ID Orchestration — V34 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Fake-only composition bridge for V30 coordinator audit state and the actual persistence envelope builder/parser. No operational caller integration.

## Finding that motivated V34
V33 exercised the actual persistence envelope builder/parser but passed `coordinatorAudit` as an extra top-level input property. The builder serializes the defined envelope fields (`operationId`, `revision`, `session`, `workerLease`, `updatedAt`) and therefore does not persist arbitrary top-level `coordinatorAudit`. V33's reload assertion covered the Stage 2 session descriptor/sequence, not the complete V30 coordinator ACK state.

## V34 changes
- Added `FactCompactionProductionRestoreV34CoordinatorAuditEnvelopeBridgeContract.gs`.
- Added `scripts/test-mantul-restore-v34-coordinator-audit-envelope-bridge.js`.
- Wired V34 into `scripts/test-mantul-audit-event-id-index-contract.js`.
- The fake-only bridge explicitly embeds a clone of V30 `coordinatorAudit` under the serialized session payload as `coordinatorAuditState`, then extracts and validates it on reload.
- The bridge validates agreement between Stage 2's `pendingAuditDescriptor` / `nextAuditSequence` and V30's `pendingDescriptor` / `nextSequence`. Missing legacy state, sequence mismatch, or pending identity mismatch fails closed.
- This is a proposed envelope mapping contract only; no production persistence caller or operational coordinator was modified.

## V34 assertions
**8/8 fake-only assertions passed**:
1. V30 pending descriptor is included in the actual envelope session.
2. Reload reconstructs V30 and Stage 2 pending descriptor owners consistently.
3. Durable ACK round-trip retains `lastAcknowledged` and advances both sequence owners.
4. Second-event round-trip preserves both matching pending identities and prior ACK.
5. Mismatched pending owners are rejected before serialization.
6. Mismatched sequence owners are rejected.
7. Legacy envelope without coordinator audit state is rejected.
8. Actual envelope size cap remains enforced.

## Verification
Workflow #747 / run `47948382186`: **SUCCESS**.
- Full Node fake-only contract runner passed, including V34 8/8.
- Source synchronization to the isolated Apps Script test project succeeded.
- This was source synchronization only; no Apps Script function was executed and no deployment occurred.

https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47948382186

The first V34 runner attempt exposed a test harness input-shape mismatch (V30 load token vs raw snapshot). The bridge was corrected to accept either shape; final #747 passed.

## Limitations / next gate
- V34 does not integrate the bridge into the operational restore coordinator or adapter.
- Fake digest is not cryptographic authentication.
- Fake persistence does not prove Apps Script Properties atomicity, real ScriptLock behavior, cross-execution CAS, or process crash durability.
- Sink ACK, metadata commit failure, unknown commit outcome, restart/reconciliation, and two-worker concurrency still need explicit adversarial cut-point coverage against this bridged envelope model.
- Do not infer exactly-once semantics or production readiness.

## Hard boundaries
No EVENT_ID adapter invocation, Apps Script function/service execution, real sink, spreadsheet/range I/O, Script Properties, real locks, production/backup/FACT/Gate/restore writer, triggers, deployment, or permission changes.

Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized; production restore **NOT READY**. No exactly-once claim.
