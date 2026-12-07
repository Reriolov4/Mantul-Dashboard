# Mantul Audit EVENT_ID Index Orchestration — V18 Handoff

**Date:** 7 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**V17 branch head reviewed:** `39c6f9a1257bc49ac05901b3cc98516b48662b78`

## V18 objective

Audit the actual caller/orchestrator integration boundary for
`appendMantulRestoreAuditEventIndexedV1()` and
`reconcileMantulRestoreAuditEventIndexedV1()`. The required questions are
whether a caller respects `acknowledged`, distinguishes ambiguous outcomes,
and prevents a second append after dispatch may have started.

## Finding — no operational caller exists in this branch

The source audit did not find an application/production caller for either
EVENT_ID index public entrypoint.

Evidence:
- The adapter source
  `MantulAuditEventIdIndexRuntimeAdapterV1.gs` explicitly describes itself
  as source implementation only and says it is not invoked by existing
  workflows.
- The exact public entrypoint names and `MANTUL_AUDIT_IDX_RT1` identifier
  were checked across all 36 `.gs` source files in the branch. The only
  references are the adapter's own definitions and the fake test harnesses.
- The restore/orchestration source files reviewed include
  `FactCompactionProductionRestore.gs`,
  `FactCompactionProductionRestoreCore.gs`,
  `FactCompactionProductionRestoreSessionCore.gs`,
  `FactCompactionProductionRestoreRuntimeAdapterStage1.gs`,
  `FactCompactionProductionRestoreCrossLayerCoordinatorContract.gs`,
  `FactCompactionProductionRestoreIndependentVerifierRecoveryContract.gs`,
  `FactCompactionProductionRestorePersistenceAuditContract.gs`,
  `FactCompactionProductionRestoreFakeRuntimeAdapter.gs`,
  `FactCompactionRestoreRehearsal.gs`, and the Maintenance Gate sources.
  None references either EVENT_ID index entrypoint.
- Candidate A2a, Stage 2, and Stage 3 audit adapters are separate code paths;
  they do not call the EVENT_ID index adapter.
- The direct calls found in the test scripts exercise the adapter in fake
  environments. They are not evidence of an operational caller.

## Decision

**V18 result: INTEGRATION_NOT_PRESENT — caller audit blocked by absence of a
caller.**

It is not valid to report caller contract compliance as PASS. There is no
real caller whose ACK handling, ambiguous-result handling, or retry decision
can be inspected or fake-tested. In particular, the adapter's internal
`automaticRetry:false` contract does not prove that a future caller will
avoid retrying.

No adapter, orchestrator, or test code was changed. No synthetic caller was
invented merely to make an integration test pass. No fake caller test was
added because there is no existing caller behavior to regress against.

## Next bounded step

Before integration work, identify and explicitly approve the intended
orchestration boundary and the event lifecycle that should call this adapter.
Then design a caller contract that:
- accepts append success only for the adapter's explicitly acknowledged
  terminal outcomes;
- treats `OUTCOME_UNKNOWN`, `COMMITTED_UNACKNOWLEDGED`, and any
  `appendAttempted:true` result as non-retryable until a separate
  read-only reconciliation decision is made;
- never interprets `automaticRetry:false` as permission for an external
  scheduler/operator to retry;
- does not turn read-only reconciliation into an append or repair path.

Only after that boundary is identified should a fake caller/orchestrator
harness be added. Keep the work source/documentation-only until separately
authorized.

## Hard boundaries

- No adapter invocation in Apps Script runtime.
- No sink creation and no spreadsheet read/write.
- No production, backup, FACT, Maintenance Gate, restore-writer, trigger,
  cache, or deployment access/mutation.
- No runtime permission request.
- Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized.
- Production restore remains **NOT READY**.
- No exactly-once or production-readiness claim is made.
