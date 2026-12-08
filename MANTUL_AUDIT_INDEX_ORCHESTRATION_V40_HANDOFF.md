# Mantul Audit EVENT_ID Orchestration — V40 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Native-shape single-owner aggregate refinement, pure design-only contract. No operational coordinator changes.

## Inputs from V39

V39 static audit confirmed that the current native session has a separate
`auditAmbiguous` field, writer readback receipt is nested at
`writerSession.lastBatchReceipt`, Stage2 consumes root-level descriptor
projections, and persistence ambiguity is a distinct concern. V40 refines
the aggregate design to represent these shapes without conflating records.

## Refined ownership model

| Data | Owner / treatment |
|---|---|
| EVENT_ID descriptor, sequence, append state, sink ambiguity, last ACK, terminal verifier receipt | Canonical `session.coordinatorAuditState` |
| `pendingAuditDescriptor`, `nextAuditSequence` | Transient root-level Stage2 projections |
| `auditAmbiguous` | Transient root-level projection from canonical audit state; validate then strip before persistence |
| Writer range readback receipt | Independent `session.writerSession.lastBatchReceipt`; preserve as writer state |
| Terminal verifier receipt | `session.coordinatorAuditState.pendingTerminalReceipt`; never map to writer receipt |
| `persistenceAmbiguous` | Transient execution stop guard for storage outcome uncertainty; not sink-audit state |
| Writer progress / active batch | `session.writerSession` |
| Verifier progress / active batch | `session.verifierSession` |
| Worker lease | Envelope `workerLease` |
| CAS revision | Envelope `revision` |

A root-level legacy `lastBatchReceipt` is rejected as ambiguous. The actual
writer receipt remains nested and independent. Persistence ambiguity is not
serialized as another EVENT_ID audit owner; a restart must reload and validate
the envelope before proceeding.

## V40 assertions

12 pure assertions cover canonical owner, projection hydration/stripping,
divergence rejection for audit ambiguity/descriptor/sequence, preservation of
writer readback receipt, terminal receipt separation, rejection of root-level
receipt ambiguity, transient persistence ambiguity, preservation of writer
and verifier progress, missing-owner rejection, and authorization boundaries.

## Artifacts

- `FactCompactionProductionRestoreV40NativeShapeSingleOwnerRefinementContract.gs`
- `scripts/test-mantul-restore-v40-native-shape-single-owner-refinement.js`
- V40 hook in `scripts/test-mantul-audit-event-id-index-contract.js`
- This handoff and journal entry.

## Verification

Workflow #802 / run `47951757740` concluded **SUCCESS**. V40 passed
12/12 pure assertions, the complete Node contract suite passed, and 92 files
synchronized to the isolated Apps Script test project. No Apps Script function
was executed and no deployment occurred. A passing pure design contract does
not prove operational integration, Apps Script persistence semantics, or
runtime interlocks.

## Boundaries

Design-only. No operational coordinator or adapter changes/execution, no Apps
Script function/service execution, spreadsheet/range I/O, Script Properties,
real ScriptLock, real sink, production/backup/FACT/Gate/restore writer,
trigger, deployment, or permission changes. Candidate A2a Phase 4 remains
`FAIL_STOP`; Phase 5/6 unauthorized; production restore `NOT READY`. No
exactly-once claim.
