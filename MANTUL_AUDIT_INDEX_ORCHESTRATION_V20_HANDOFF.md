# Mantul Audit EVENT_ID Index Orchestration — V20 Handoff

**Date:** 7 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**V19 journal checkpoint:** `689f9f5a050dace207a3b3fd6ffd61d5e983dc4f`

## V20 objective

Compare the EVENT_ID index adapter's canonical event contract with the
existing restore writer, persistence, verifier, and recovery lifecycle.
Identify compatibility gaps before any caller integration.

## Finding

**Result: COMPATIBLE_CAPABILITY / CALLER_IDENTITY_CONTRACT_GAP.**

The EVENT_ID adapter is a suitable future audit transport/index for restore
execution events. It reuses the Stage 2 canonical event validator and
supports exact duplicate verification, payload conflict detection,
acknowledged append, and read-only reconciliation.

However, the current fake coordinator's event identity model does not match
the Stage 2 identity contract:
- Stage 2 EVENT_ID is derived from domain + operationId + sequence +
  eventType. Payload digest separately binds the canonical payload.
- The fake cross-layer coordinator derives its fake ID from operationId +
  phase + batchKey. It increments auditSequence, but that counter is not
  included in the identity and is not passed to the Stage 2 builder.

Therefore the current fake coordinator's replay tests do not prove
compatibility with the real Stage 2 EVENT_ID contract. Directly replacing
fake appendAudit() with the adapter would be unsafe.

## Required bridge

Before calling the EVENT_ID adapter, a future restore caller must persist
an immutable pending Stage 2 event descriptor containing:
- operationId and a monotonically allocated sequence;
- canonical eventType;
- server-authorized actor identity;
- occurredAt;
- canonical payload, including the associated writer/verify batch key;
- a stable association to the active batch or verifier batch.

The exact descriptor must survive worker restart and be reused byte-for-byte
for reconciliation. Sequence allocation must not advance or be reassigned
while a prior descriptor is unresolved. A new timestamp or payload on replay
would change the envelope/digest and is not acceptable.

The existing persistence fake envelope has session + workerLease + digest,
but no pending Stage 2 event descriptor. The cross-layer fake has an
auditSequence counter, but it is not persisted or used by the Stage 2
identity scheme. This is the explicit contract gap.

## Lifecycle boundaries

1. Operation-level AUTHORIZED/STARTED remains in the existing Maintenance
   Gate / audited operator authorization path. The EVENT_ID index must not
   bypass or replace operator authorization.
2. Writer batch STARTED descriptor is persisted first. Its append must be
   explicitly acknowledged before target range I/O.
3. Writer terminal event follows exact range read-back and persisted session
   confirmation. Ambiguity blocks the next batch, lease release, and
   verifier start.
4. Verifier batch STARTED descriptor is persisted first. Its append must be
   acknowledged before compare I/O.
5. Verifier success/mismatch result is persisted before its terminal audit.
   An acknowledged mismatch remains RECOVERY_REQUIRED; audit success does
   not make data verification pass.
6. OUTCOME_UNKNOWN, COMMITTED_UNACKNOWLEDGED, or appendAttempted=true stops
   the worker. Only read-only reconciliation of the same exact descriptor
   is allowed; it is not an ACK, retry, repair, or new event permission.

## V21 fake-only proposal

Add an in-memory contract (no Apps Script caller) to prove:
1. Pending event descriptor is persisted before dispatch and range I/O.
2. Worker restart reloads the exact same descriptor.
3. Replay preserves operationId, sequence, eventType, actor, occurredAt,
   payload, Stage 2 EVENT_ID, and payload digest.
4. Same identity with changed payload is a conflict.
5. Sequence allocation is monotonic and blocked by unresolved events.
6. STARTED ACK gates writer/verifier I/O.
7. Ambiguous append preserves active batch + lease, allocates no new
   sequence, and only permits read-only reconciliation of the same event.
8. Terminal ambiguity blocks further batches, lease release, verifier start,
   and READY/VERIFIED disposition.
9. A mismatch remains RECOVERY_REQUIRED even when its audit append ACKs.
10. Operator AUTHORIZED/STARTED remains outside the EVENT_ID adapter path.

Keep all work fake-only and source-only. Do not create an operational or
synthetic Apps Script caller. Preserve all existing suites.

## Hard boundaries

- No EVENT_ID adapter runtime invocation.
- No sink creation; no spreadsheet read/write.
- No production, backup, FACT, Maintenance Gate, restore writer, trigger,
  cache, deployment, or runtime permission changes.
- Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized.
- Production restore remains **NOT READY**.
- No exactly-once or production-readiness claim.