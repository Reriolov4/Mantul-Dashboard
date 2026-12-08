# Mantul Audit EVENT_ID Orchestration — V39 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Static mapping of actual native coordinator/session fields against the V37 single-owner design. No operational source modification or execution.

## Why V39 follows V38

V38 proves a fake serialized store can preserve one canonical audit owner through projection, CAS and failure cut-points. Before any native integration, the design must also match the actual shapes of the writer, verifier and coordinator sessions. V39 is a static source mapping audit to catch shape/semantic collisions that the V38 generic aggregate fixture does not model.

## Findings to preserve

1. The V1 persistence envelope has a fixed shape: `operationId`, `revision`, `session`, `workerLease`, `updatedAt` (plus schema/kind/digest). The single EVENT_ID owner must remain nested in `session.coordinatorAuditState`.
2. The current coordinator session already has top-level `auditAmbiguous` and `persistenceAmbiguous`. V37's proposed nested `coordinatorAuditState.auditAmbiguous` must not become a second persisted owner. The top-level audit flag must be explicitly derived as a transient projection or removed from serialization. Persistence ambiguity is a separate commit-outcome concern and must not be conflated with sink-audit ambiguity.
3. `writerSession.lastBatchReceipt` is a writer range readback receipt (batch key, action, sheet, range, readback confirmation time). It is not the terminal verifier receipt. The terminal verifier receipt belongs under `coordinatorAuditState.pendingTerminalReceipt`. These are distinct records with different semantics and lifecycles.
4. Stage2 descriptor functions consume `pendingAuditDescriptor` and `nextAuditSequence` at the coordinator-session root. These can be transient root-level projections from the canonical audit owner.
5. Writer prepare/confirm functions accept only writer session and lease; verifier prepare/compare functions accept only verifier session and batch/matrices; lease release accepts writer session and lease. None currently consumes canonical coordinator audit state.
6. The current cross-layer persistence helper reads the latest envelope and uses `current.revision` as expected revision, so it does not preserve the original worker-observed revision.

## V39 artifacts

- `FactCompactionProductionRestoreV39NativeStateShapeMappingContract.gs`
- `scripts/test-mantul-restore-v39-native-state-shape-mapping.js`
- V39 hook in `scripts/test-mantul-audit-event-id-index-contract.js`
- This handoff and journal entry.

The runner performs 11 static source assertions and reports the above mismatches as findings. Workflow #796 / run `47951462755` concluded **SUCCESS**: all 11 source assertions passed, the complete Node contract suite passed, and 92 files synchronized to the isolated Apps Script test project. No Apps Script function was executed; no deployment occurred. A passing result means the expected source shapes/gaps were reproduced, not that the integration is safe.

## Required design correction before integration

A follow-up design must distinguish:
- canonical EVENT_ID audit owner: descriptor, sequence, append state, sink-audit ambiguity, last ACK and terminal verifier receipt;
- derived Stage2 compatibility projections: root `pendingAuditDescriptor` and `nextAuditSequence`;
- derived top-level `auditAmbiguous` projection (never independently committed);
- independent writer receipt: `writerSession.lastBatchReceipt`, retained as writer-session state;
- independent persistence commit ambiguity: `persistenceAmbiguous`, with explicit outcome classification;
- worker lease: envelope `workerLease`;
- revision: envelope `revision`.

Do not repurpose `writerSession.lastBatchReceipt` as the terminal verifier receipt. Do not let two audit-ambiguity fields diverge. The next design should model the actual nested writer/verifier session shapes and exact transition call sites before proposing source changes.

## Boundaries

Static source inspection only. No Apps Script function/service execution, adapter invocation, spreadsheet/range I/O, Script Properties, real ScriptLock, real sink, production/backup/FACT/Gate/restore writer, trigger, deployment, or permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore `NOT READY`. No exactly-once claim.
