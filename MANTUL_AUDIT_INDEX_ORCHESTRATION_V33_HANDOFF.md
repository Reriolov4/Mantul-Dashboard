# Mantul Audit EVENT_ID Orchestration — V33 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Fake-only lifecycle refinement allowing a new Stage 2 descriptor after the previous event reaches durable `ACK_PERSISTED`.

## Artifacts
- Refined `mantulRestoreV30Prepare_` in `FactCompactionProductionRestoreV30PersistedCoordinatorAuditStateContract.gs`: it accepts `appendState === 'NONE'` or `'ACK_PERSISTED'`, but still rejects pending descriptor, ambiguity, and every intermediate append state.
- Added `FactCompactionProductionRestoreV33AckPersistedNextEventContract.gs`.
- Added `scripts/test-mantul-restore-v33-ack-persisted-next-event.js`.
- Wired V33 into `scripts/test-mantul-audit-event-id-index-contract.js`.

## V33 lifecycle assertions
12/12 fake-only tests pass:
1. First event prepares from empty/NONE state.
2. Stage 2 itself refuses to build a second descriptor while the first remains pending.
3. Durable ACK clears both coordinator and Stage 2 pending descriptor owners.
4. `lastAcknowledged` is retained.
5. Second event can prepare only after durable ACK persistence.
6. Preparing the second event does not overwrite the previous acknowledgement.
7. Stage 2 rebuild reproduces the second event identity after prepare.
8. Prepare does not prematurely advance either sequence.
9. Previous event identity cannot ACK the second pending descriptor.
10. Persistence envelope reload preserves both sequence and descriptor identity.
11. Stale revision commit is rejected without losing the prior ACK.
12. Ambiguous ACK state cannot reopen event preparation.

The transition remains fail-closed: `ACK_PERSISTED` is reusable only when
`pendingDescriptor === null` and `auditAmbiguous === false`. Prepare moves
the state back to `PREPARED` and retains `lastAcknowledged`.

## Verification
V33 runner output in workflow #739 / run `47947848897`: **12/12 PASS**.
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47947848897

The complete workflow #739 / run `47947848897` concluded **SUCCESS**,
including the Node test suite and isolated Apps Script source synchronization.
The synchronization step only pushed source to the isolated test project; it
did not execute any Apps Script function and was not a deployment.

## Limitations
- V30/V33 remain proposed pure transition models and fake-only composition,
  not operational coordinator integration.
- The fake digest is not cryptographic authentication.
- Fake store CAS does not prove Apps Script Properties atomicity, ScriptLock
  behavior, or cross-execution CAS.
- No real sink, adapter, production spreadsheet, or restore writer was used.

## Hard boundaries
No operational coordinator integration, EVENT_ID adapter invocation, Apps
Script function/service execution, real sink, spreadsheet/range I/O, Script
Properties, real locks, production/backup/FACT/Gate/restore writer, triggers,
deployment, or permission changes.

Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized;
production restore **NOT READY**. No exactly-once claim.
