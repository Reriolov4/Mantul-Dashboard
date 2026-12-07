# Mantul Audit EVENT_ID Orchestration — V30 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Proposed persisted coordinator audit-state schema and fake-only transitions.

## Purpose

V30 converts the V29 source mapping into a proposed persisted schema and
transition API. It does not integrate the schema into the operational
cross-layer coordinator.

## Added files

- `FactCompactionProductionRestoreV30PersistedCoordinatorAuditStateContract.gs`
- `scripts/test-mantul-restore-v30-persisted-coordinator-audit-state.js`
- CI hook in `scripts/test-mantul-audit-event-id-index-contract.js`

## Proposed persisted envelope schema

The existing envelope's coordinator-owned data would gain:

```text
coordinatorAudit:
  schemaVersion: 1
  nextSequence: positive integer
  pendingDescriptor: immutable Stage 2 descriptor | null
  appendState:
    NONE
    PREPARED
    DISPATCH_MAY_HAVE_STARTED
    SINK_ACK_OBSERVED
    RECONCILIATION_EXACT
    ACK_PERSISTED
  auditAmbiguous: boolean
  lastAcknowledged:
    eventId, sequence, envelopeCanonical | null
  pendingTerminalReceipt: immutable verifier receipt | null
```

The descriptor itself remains produced and validated by the existing Stage 2
canonical descriptor contract; V30 treats it as an opaque immutable object
bound to operation, sequence, event type, and batch identity.

## Proposed transition protocol

1. Load the envelope and retain an ephemeral load token containing
   `operationId` and the exact `observedRevision`.
2. Prepare the immutable descriptor and persist it using that load token.
   No append or protected range/compare I/O before this commit succeeds.
3. Persist `DISPATCH_MAY_HAVE_STARTED` before crossing the append dispatch
   boundary. Any uncertain outcome remains pending and ambiguous.
4. After a verified sink ACK, persist `SINK_ACK_OBSERVED`; then persist a
   separate exact ACK metadata transition that clears pending state and
   advances sequence.
5. If either metadata commit fails, reload and reconcile read-only. Do not
   append again. Exact reconciliation is evidence only; a separate persisted
   ACK transition is still required.
6. Every commit compares the caller's originally observed revision. A
   conflict rejects the stale transition; do not fetch a newer revision and
   silently rebase the stale in-memory state.
7. Pending descriptor or ambiguity blocks range I/O, compare I/O, next batch,
   and lease release. After STARTED ACK is durably persisted, the corresponding
   protected I/O may proceed.
8. Before verifier terminal audit, persist the immutable completed-batch
   receipt in the coordinator envelope and retain it across activeBatch clear.

## Verification

V30 contains 15 fake-only tests covering schema shape, load revision token,
persist-before-dispatch, dispatch precondition, stale writer conflict,
reload-after-conflict, sink/metadata ACK ambiguity, read-only reconciliation,
separate ACK persistence, sequence advancement, terminal receipt binding,
and interlock release only after ACK metadata commit.

All 15/15 fake-only tests passed in workflow #711 / run `47946234842`:
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47946234842
The Node suite and isolated Apps Script source synchronization succeeded.
This was source synchronization only: no Apps Script function execution and
no deployment. A passing model validates this proposed transition contract only.

## Known limitations / unresolved design gates

- The CAS store is a single-process fake. It does not prove Apps Script
  Script Properties atomicity, ScriptLock behavior, or cross-execution CAS.
- The schema is not yet wired into the real coordinator envelope.
- The Stage 2 descriptor builder/adapter is not called by this model.
- V30 does not define trusted actor sourcing or production authorization.
- Terminal receipt persistence is modeled; the full terminal descriptor /
  ACK linkage still needs a dedicated contract test before operational change.
- Maintenance Gate authorization remains separate.
- No automatic append retry, auto-rebase, or exactly-once claim is permitted.

## Next gate

V31 should adversarially test serialization, reload, tampering, event identity
binding, and every persistence-failure cut point against this schema model.
If the schema cannot be bounded within the existing persistence size limit,
stop and redesign rather than raising the production cap to make tests pass.

## Hard boundaries

No operational coordinator changes, EVENT_ID adapter invocation, Apps Script
function/service execution, real sink, spreadsheet/range I/O, Script Properties,
real locks, production/backup/FACT/Gate/restore writer, trigger, deployment,
or permission changes.

Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized;
production restore remains **NOT READY**. No exactly-once claim.
