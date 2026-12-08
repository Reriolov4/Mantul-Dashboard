# Mantul Audit EVENT_ID Orchestration — V41 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Fake-only composition of existing pure native writer/verifier cores, Stage2 descriptor lifecycle, V30 audit transitions, V34 envelope bridge, V40 owner normalization, and actual persistence envelope builder/parser.

## V41 objective

V40 clarified the state owner shapes. V41 tests whether the existing pure components can be composed around the actual nested writer/verifier session fields without conflating receipts. It does not modify or invoke the operational coordinator or runtime adapter.

## Existing pure components composed

- Native writer: `mantulProdRestorePrepareWriteBatch_`, `mantulProdRestoreConfirmWriteBatch_`, and writer-session validation through the core.
- Native verifier: `mantulProdRestoreVerifyCreateSession_`, `mantulProdRestoreVerifyPrepareBatch_`, `mantulProdRestoreVerifyCompareBatch_`.
- Stage2: `mantulRestoreEventDescriptorPrepare_`, `mantulRestoreEventDescriptorRebuild_`, `mantulRestoreEventDescriptorAcknowledge_`.
- V30: persisted coordinator audit state transitions, including prepare, dispatch intent, sink ACK observation, ACK persistence, and action interlock.
- V34: coordinator-audit envelope bridge build/load.
- V40: native-shape single-owner normalizer.
- Persistence: actual pure V1 envelope builder, parser, and next-envelope revision helper.

## 11 fake-only composition assertions

1. Native writer prepare creates a bound batch.
2. Stage2 descriptor preparation and V30 transition persist the pending event.
3. V34 bridge round-trips nested writer/verifier session shape and pending audit descriptor.
4. Pending audit blocks range I/O, compare I/O, next batch, and lease release.
5. Stage2 ACK persistence clears pending state and advances sequence; protected range action is no longer blocked by the audit descriptor.
6. Native writer confirm preserves its nested readback receipt independently of the audit ACK.
7. Native writer core reaches COMPLETE using fake receipts only.
8. Native verifier core reaches VERIFIED using in-memory mirrored matrices only.
9. Terminal verifier receipt remains distinct from the writer readback receipt.
10. V40 normalization and actual envelope reload preserve both receipt owners and strip compatibility projections.
11. Stale worker revision is rejected by a fake envelope CAS; tampered Stage2 sequence projection is rejected.

## Important limitation

The terminal verifier receipt in this composition is created by the test wrapper after the actual verifier core reports VERIFIED. The current native verifier core does not itself create or durably link that receipt. V41 demonstrates how the two receipt owners can coexist in the proposed envelope; it does not close the native operational receipt integration gap.

The fake CAS is an in-memory compare-and-set simulation. It does not prove Apps Script Properties atomicity, real ScriptLock behavior, or cross-execution concurrency. Fake mirrored matrices and fake writer receipts do not exercise range I/O.

## Artifacts

- `FactCompactionProductionRestoreV41NativeCoreFakeCompositionContract.gs`
- `scripts/test-mantul-restore-v41-native-core-fake-composition.js`
- V41 hook in `scripts/test-mantul-audit-event-id-index-contract.js`
- This handoff and journal entry.

## Verification

V41 is awaiting CI. Do not call the composition passed until the Node contract suite and isolated source synchronization complete successfully.

## Boundaries

No operational coordinator or adapter modifications/execution; no Apps Script function/service execution; no spreadsheet/range I/O; no Script Properties, real ScriptLock, or real sink; no production/backup/FACT/Gate/restore writer; no triggers, deployment, or permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore `NOT READY`. No exactly-once claim.
