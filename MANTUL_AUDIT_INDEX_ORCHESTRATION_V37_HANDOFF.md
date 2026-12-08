# Mantul Audit EVENT_ID Orchestration — V37 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Single-owner persisted coordinator aggregate design and pure/fake-only contract. No operational caller integration.

## Decision: one canonical persisted owner per state domain

V37 keeps the existing V1 persistence envelope shape because its builder explicitly serializes only `operationId`, `revision`, `session`, `workerLease`, and `updatedAt`. Adding an unrecognized top-level field would silently omit it.

The canonical aggregate mapping is:

| State | Canonical persisted owner |
|---|---|
| Operation identity | envelope `operationId` (session must match) |
| Concurrency revision | envelope `revision` |
| Writer/verifier progress and active batch | envelope `session` |
| Worker lease | envelope `workerLease` |
| EVENT_ID descriptor, sequence, append state, ambiguity, last ACK, terminal receipt | `session.coordinatorAuditState` |

The aggregate is serialized and committed as one envelope. A worker load token retains the exact `observedRevision`; commit must compare against that value. No read-latest/rebase/retry is allowed after a conflict or unknown commit result.

## Duplicate-state rule

Stage2 compatibility fields are transient projections only:
- `pendingAuditDescriptor` derives from `coordinatorAuditState.pendingDescriptor`.
- `nextAuditSequence` derives from `coordinatorAuditState.nextSequence`.
- `lastBatchReceipt` derives from `coordinatorAuditState.pendingTerminalReceipt`.

They may be materialized in memory for calls to existing pure Stage2 functions, but must be checked for equality and stripped before persistence. On reload they are reconstructed from the canonical owner. A divergent projection fails closed. The serialized session must not contain a second copy of these values or another `coordinatorAuditState` owner.

This resolves the V34 duplication: V34 embedded coordinator audit state in the session but also serialized Stage2 pending descriptor and sequence fields. V37 designates only the embedded coordinator audit state as durable authority.

## Lifecycle and transaction boundary

1. Load and validate one envelope; retain `observedRevision`.
2. Build the next aggregate in memory, deriving any Stage2 projections from the canonical audit owner.
3. Persist the immutable pending descriptor and active batch/lease state in one envelope revision before protected dispatch or range/compare I/O.
4. Mark dispatch as potentially started in a new revision before calling the sink.
5. Observe sink ACK separately; persist ACK state and clear the pending descriptor in a later revision.
6. Only after the durable ACK revision is confirmed may the coordinator proceed to the next protected action/event.
7. Any revision conflict, failed readback, or unknown commit result stops work. Reload is a separate recovery action; never rebase the stale worker's proposed state.
8. Read-only reconciliation may inspect and report; it does not append, ACK, clear pending state, or release a lease.
9. Writer prepare, verifier prepare/compare, next-batch admission, range I/O, and lease release all consult the same canonical audit state. Pending descriptor or ambiguity blocks them.
10. Terminal verifier receipt is stored once under the canonical audit owner before active-batch cleanup; any legacy session receipt field is only an in-memory projection.

## Source evidence and remaining work

- The current persistence envelope builder is fixed-shape V1; it includes session and workerLease but not arbitrary top-level properties.
- V30 already models caller-observed revision and fail-closed stale commit.
- Stage1 isolated adapter accepts `expectedRevision`, but its smoke test is not the native coordinator persistence path.
- The cross-layer test harness persistence helper currently reads the latest envelope and uses `current.revision` as its expected revision; this is the rebase gap V36 identified.
- V23 Stage2 composition is achieved by replacing the legacy audit callback in a fake fixture, not by native integration.
- V34's envelope bridge proves round-trip but keeps duplicate Stage2 projection fields.
- Existing Stage2 pure APIs consume a session-shaped descriptor state. A later integration must adapt them through transient projections without serializing those projections.
- Existing V1 digest in fake contracts is not cryptographic authentication. Real Properties/Lock semantics and cross-execution CAS are not proven by these tests.

## V37 artifacts

- `FactCompactionProductionRestoreV37SingleOwnerAggregateDesignContract.gs`
- `scripts/test-mantul-restore-v37-single-owner-aggregate-design.js`
- `FactCompactionProductionRestoreV37NativeCoordinatorIntegrationDesignContract.gs` (companion lifecycle-order/interlock invariant model)
- `scripts/test-mantul-restore-v37-native-coordinator-integration-design.js`
- V37 hook in `scripts/test-mantul-audit-event-id-index-contract.js`
- This handoff and the work-journal entry.

The single-owner aggregate contract contains 12 pure assertions plus 7 static source assertions. The companion lifecycle-order/interlock design contract contains 20 invariant assertions plus 10 static source assertions. The companion's canonical owner is explicitly `session.coordinatorAuditState`, matching the fixed V1 envelope builder; no unsupported top-level envelope property is introduced. CI results must be inspected before calling the checkpoint complete.

## Boundaries

Design and fake-only checks only. No operational coordinator/adapter changes, no Apps Script function/service execution, no Script Properties, real ScriptLock, spreadsheet/range I/O, real sink, production/backup/FACT/Gate/restore writer, trigger, deployment, or permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore `NOT READY`. No exactly-once claim.
