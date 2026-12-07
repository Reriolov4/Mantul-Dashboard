# Mantul Audit EVENT_ID Index Orchestration — V21 Handoff

**Date:** 7 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**V21 journal commit:** `d6789055f9e877f69e690d2c197a0c7c9eba0bae`

## Objective

Close the V20 caller-identity gap at the contract level by proving that a
restore caller can persist and replay the exact Stage 2 canonical audit
descriptor before any future adapter dispatch.

## Files added / changed

- `FactCompactionProductionRestoreEventDescriptorContract.gs` — pure
  fake-only descriptor, sequence, persistence and lifecycle contract.
- `scripts/test-mantul-restore-persisted-stage2-audit-descriptor.js` —
  isolated Node VM runner for the V21 contract.
- `scripts/test-mantul-audit-event-id-index-contract.js` — invokes the
  V21 runner as part of the existing CI test chain.
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md` — V21 result and boundaries.

## Test result

**19/19 V21 fake-only tests passed.**

The tests cover Stage 2 EVENT_ID identity, persisted pending descriptor,
worker-restart replay, stable timestamp/sequence/payload, changed-payload
conflict, unresolved sequence reservation, monotonic sequence after ACK,
ACK descriptor binding, writer/verifier STARTED ACK gates, ambiguous append
stop behavior, read-only reconciliation, absent-event unknown outcome,
terminal ambiguity blocking, mismatch remaining RECOVERY_REQUIRED,
operator authorization exclusion, descriptor tamper rejection, and the
explicit bounded restore event vocabulary.

### Test architecture

The suite composes only pure/in-memory code:
- `MantulRestoreAuditReconciliationContractStage2.gs` pure builder and
  fake audit sink;
- `FactCompactionProductionRestorePersistenceAuditContract.gs` fake
  persistence envelope/store;
- `FactCompactionProductionRestoreEventDescriptorContract.gs` V21 tests.

It does not load or invoke the EVENT_ID runtime adapter. It does not
instantiate Apps Script services, create a sink, access spreadsheets, or
perform range I/O. `runtimeIntegrated:false` and
`adapterInvoked:false` are asserted by the test runner.

## CI

Workflow #636 completed successfully:
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47839373920

The workflow ran the pure contract tests and pushed source to the isolated
Apps Script test project. This was source synchronization only; no Apps
Script function or adapter was executed.

## Important limitation

The five event types in the fake contract are a proposed bounded vocabulary,
not an approved production event schema. The future runtime caller must
obtain actor identity from a server-owned authorization context. This
contract does not prove real persistence atomicity, Apps Script lock
concurrency, real Sheets behavior, or adapter integration.

The actual cross-layer coordinator remains test-only and still uses its
fake `appendAudit()` helper. No operational restore caller exists.

## Next recommended stage — V22

Perform a fake-only adversarial integration of the V21 descriptor contract
with the existing cross-layer writer/verifier coordinator model. The goal
is to prove the pending descriptor stays bound to the exact active batch and
coordinator state across all transitions, including:
1. Writer STARTED and terminal events across multiple batches.
2. Verifier STARTED, success and mismatch events.
3. Persistence write-before/after-apply ambiguity while a descriptor is
   pending.
4. Append ambiguity followed by worker restart and read-only reconciliation.
5. Lease, active-batch, sequence and recovery blockers under every failure.
6. No event sequence reuse across successful transitions.
7. No operator AUTHORIZED/STARTED bypass.

Do not wire the real EVENT_ID adapter or create a synthetic operational
caller. If V22 finds a state-machine mismatch, document it before changing
the contract.

## Hard boundaries

- No EVENT_ID adapter runtime invocation.
- No sink creation; no spreadsheet read/write or range I/O.
- No production, backup, FACT, Maintenance Gate, restore writer, trigger,
  cache, deployment, or runtime permission changes.
- Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized.
- Production restore remains **NOT READY**.
- No exactly-once or production-readiness claim.