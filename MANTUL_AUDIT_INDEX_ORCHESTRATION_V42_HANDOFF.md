# Mantul Audit EVENT_ID Orchestration — V42 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Canonical-only persistence size reconciliation using actual pure V1 envelope builder/parser, V40 owner normalization, Stage2 rebuild, V30 audit transitions, and V41 native writer/verifier fake sessions.

## Why V42

V41 measured the full native writer-plus-audit envelope at 8,152 characters, 152 above the 8,000-character V1 limit. The V41 aggregate included duplicated root-level Stage2 compatibility projections alongside the canonical coordinator audit owner.

V42 tests the V40 ownership rule: persist `session.coordinatorAuditState` once, strip root-level `pendingAuditDescriptor`, `nextAuditSequence`, `auditAmbiguous`, and derived root `activeBatch`, then rehydrate Stage2 projections in memory after reload. The size guard remains enabled.

## Lifecycle measurements

V42 records actual serialized envelope sizes at:
- pending descriptor prepared;
- audit ACK persisted;
- native writer completed;
- native verifier completed;
- terminal verifier receipt persisted.

For each stage, if size is within 8,000 chars, the actual envelope builder/parser round-trips it. If oversized, the builder must reject it and the stage is reported in `blockingStages`. No state is truncated to force a fit.

## Assertions

11 fake-only assertions cover:
1. canonical-only prepared envelope fit/roundtrip;
2. Stage2 descriptor rehydration and exact rebuild;
3. absence of duplicated root compatibility projections in serialized envelope;
4. acknowledged-stage size and roundtrip/rejection;
5. writer-complete-stage size and roundtrip/rejection;
6. verifier-complete-stage size and roundtrip/rejection;
7. terminal-receipt-stage size and roundtrip/rejection;
8. independent writer and terminal receipt preservation;
9. stale worker CAS rejection on canonical-only envelope;
10. one canonical audit ambiguity owner after reload;
11. divergent Stage2 descriptor projection rejected before serialization.

## Artifacts

- `FactCompactionProductionRestoreV42CanonicalOnlyEnvelopeSizeReconciliationContract.gs`
- `scripts/test-mantul-restore-v42-canonical-only-envelope-size-reconciliation.js`
- V42 hook in `scripts/test-mantul-audit-event-id-index-contract.js`
- This handoff and journal entry.

## Verification

The first V42 run exposed a projection mismatch: the canonical coordinator descriptor includes an extra writer `batchKey`, while the Stage2 descriptor projection does not. V42 now preserves `batchKey` in the canonical owner, removes it only from the derived Stage2 projection, validates the projection before stripping it, and adds a tamper-rejection assertion. The corrected run awaits CI.

## Boundaries

Fake-only composition and pure serialization. No operational coordinator/adapter modification or execution; no Apps Script function/service execution; no spreadsheet/range I/O; no Script Properties, real ScriptLock, or real sink; no production/backup/FACT/Gate/restore writer; no triggers, deployment, or permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore `NOT READY`. No exactly-once claim.
