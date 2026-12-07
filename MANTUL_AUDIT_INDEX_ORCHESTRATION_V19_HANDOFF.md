# Mantul Audit EVENT_ID Index Orchestration — V19 Handoff

**Date:** 7 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**V18 journal checkpoint:** `0712c40423b2d27cd0bb225709e7fb84c70cf123`

## V19 objective

Map the existing restore writer/verifier event lifecycle after V18 found no
operational caller for the EVENT_ID index adapter. Identify the closest
existing orchestration boundary without inventing or wiring a caller.

## Finding — closest boundary is test-only

`FactCompactionProductionRestoreCrossLayerCoordinatorContract.gs` is the
closest existing writer/verifier orchestration model. It emits STARTED,
SUCCEEDED, VERIFY_STARTED, VERIFY_SUCCEEDED, and VERIFY_MISMATCH audit
events. Its fake tests already enforce conservative behavior for ambiguous
STARTED and terminal audit outcomes.

However, the file header explicitly calls it a test-only coordinator
harness. It uses in-memory arrays and `mantulRestoreFakeStore_()`; the
helper `mantulProdRestoreCrossLayerAudit_()` calls `f.store.appendAudit()`.
It does not call either
`appendMantulRestoreAuditEventIndexedV1()` or
`reconcileMantulRestoreAuditEventIndexedV1()`.

Additional architecture evidence:
- `FactCompactionProductionRestoreSessionCore.gs` is pure state-transition
  logic and assigns persistence/range I/O to a future separately reviewed
  runtime adapter.
- `FactCompactionProductionRestoreRuntimeAdapterStage1.gs` is a
  Script Properties/ScriptLock smoke-test adapter, not an audit or restore
  session caller.
- `FactCompactionProductionRestore.gs` says production restore/promotion
  is intentionally not implemented; its scope is preflight and isolated
  rehearsal.
- `FactCompactionProductionRestorePersistenceAuditContract.gs` provides a
  fake persistence/audit store for contract tests, not a production caller.

## Decision

**V19 result: CANDIDATE_BOUNDARY_IDENTIFIED — RUNTIME_INTEGRATION_STILL_ABSENT.**

The cross-layer coordinator is the best existing place to specify and later
fake-test caller semantics, but it is not an operational caller and must not
be represented as one. The EVENT_ID adapter remains independent and
uninvoked. No source or test code was changed; no synthetic caller or
integration harness was added.

## One decision required before V20

Confirm whether the EVENT_ID index is intended to replace the fake
`appendAudit()` abstraction at the cross-layer writer/verifier coordinator
boundary, or whether it belongs to a different event lifecycle.

If that boundary is approved, V20 can define a source-only caller contract
and a fake-only orchestration test plan. It must not connect the adapter to
Apps Script runtime or touch any spreadsheet, sink, production, backup,
Maintenance Gate, restore writer, trigger, cache, or deployment.

## Required safety invariants for any future caller

1. Persist the active batch/session before range I/O.
2. Proceed past an audit boundary only on an explicitly acknowledged
   terminal append result.
3. Treat OUTCOME_UNKNOWN, COMMITTED_UNACKNOWLEDGED, and any
   appendAttempted=true result as unresolved; do not issue another append or
   proceed with range I/O.
4. Use read-only reconciliation only to inspect uncertainty; it is never an
   append ACK or repair path.
5. Preserve active-batch and worker-lease state until a separate, reviewed
   recovery decision proves the next transition safe.
6. automaticRetry=false does not authorize external scheduler/operator retry.

## Hard boundaries

- No adapter runtime invocation in Apps Script.
- No sink creation and no spreadsheet read/write.
- No production, backup, FACT, Maintenance Gate, restore-writer, trigger,
  cache, or deployment access/mutation.
- No runtime permission request.
- Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized.
- Production restore remains **NOT READY**.
- No exactly-once or production-readiness claim.