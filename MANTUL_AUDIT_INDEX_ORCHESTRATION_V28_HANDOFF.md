# Mantul Audit EVENT_ID Orchestration — V28 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Proposed pure boundary model only; no operational integration.

## Why V28 exists

V27 detected five gaps: native lease-release interlock does not bind the
coordinator pending descriptor; Stage 2 lifecycle is injected by a fake bridge;
there is no native read-only resume/reconcile entry point; legacy audit does
not persist Stage 2 sequence/descriptor; and fake revision storage does not
model stale concurrent writers.

V28 translates those gaps into an executable proposed boundary contract.

## Files

- `FactCompactionProductionRestoreV28NativeCoordinatorBoundaryDesignContract.gs`
- `scripts/test-mantul-restore-v28-native-coordinator-boundary-design.js`
- `scripts/test-mantul-audit-event-id-index-contract.js` — CI hook
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`

## Proposed boundary invariants

- Pending descriptor blocks range I/O, compare I/O, next-batch progression,
  and lease release.
- Audit ambiguity independently blocks those transitions.
- Immutable descriptor persistence precedes protected I/O.
- ACK matches the exact pending descriptor.
- Sequence advances only after exact ACK transition.
- Read-only reconciliation never appends or acknowledges.
- Exact reconciliation leaves pending descriptor in place until a separate
  metadata ACK transition is persisted.
- Sink ACK followed by metadata persistence ambiguity leaves the prior
  pending state and all interlocks intact.
- Stale revision writers are rejected by an abstract CAS model.
- Lease release requires no active batch; next batch requires prior batch
  terminal.

## Important limitation

V28 is a proposed pure model only. It does not modify or call the actual
cross-layer coordinator. The CAS fake is not evidence of Apps Script
Script Properties atomicity, ScriptLock behavior, or distributed concurrency.
Illustrative descriptor fields do not replace the Stage 2 canonical event
builder. A green V28 run will validate the model only.

## Verification

Runner passed **11/11 tests** in CI #697:
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47945512861
The full Node test step and source synchronization to the isolated Apps Script
test project succeeded. This was source synchronization only: no Apps Script
function was executed and no deployment occurred. CI #691–#696 were initial
red runs caused by the V28 test harness state-factory symbol typo; the typo
was corrected and #697 passed. If further changes are made, test the isolated
model/runner only; do not change operational coordinator code to force green.

## Next gate

After V28, conduct a source-level design review mapping every proposed
invariant to concrete native coordinator ownership points and persisted
envelope fields. If that mapping cannot be proven without broad runtime
changes, keep integration blocked and produce an implementation plan for
review. No runtime integration is authorized by this handoff.

## Hard boundaries

- No EVENT_ID adapter runtime invocation or Apps Script function execution.
- No Apps Script services, real sink, spreadsheet/range I/O, Script Properties,
  or real locks.
- No production/backup/FACT/Gate/restore writer, trigger, deployment, or
  permission changes.
- Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized.
- Production restore remains **NOT READY**.
- No exactly-once or production-readiness claim.
