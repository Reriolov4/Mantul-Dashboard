# Mantul Audit EVENT_ID Orchestration — V50 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Adversarial recovery after ambiguous commit. In-memory fake store and fake effect ledger only; no operational integration.

## Objective

Test recovery when the caller cannot determine whether a commit/effect was applied. V50 distinguishes fail-before-write from write-then-throw, and checks that recovery uses durable evidence rather than blindly repeating an effect.

## Artifacts

- `FactCompactionProductionRestoreV50AmbiguousCommitRecoveryContract.gs`
- `scripts/test-mantul-restore-v50-ambiguous-commit-recovery.js`
- Wired into `scripts/test-mantul-audit-event-id-index-contract.js`
- Journal: `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`

## Contract model

The fake store keeps a revisioned coordinator state and a separate in-memory effect ledger. A one-shot worker token binds operation, batch, event and observed revision. The simulated effect+receipt operation can fail before writing or throw after the fake effect and receipt have become durable. Recovery reads the state/effect evidence; it does not append. ACK observation requires a matching receipt and exactly one matching fake effect, and ACK persistence is a separate revision transition. Terminal receipt is retained when activeBatch is cleared.

## Adversarial coverage

15 assertions:
1. Fail-before-write creates no effect or receipt.
2. Failed token cannot be retried; fresh load required.
3. Write-then-throw is discoverable from durable fake evidence.
4. Recovery does not append a second effect.
5. Lost response after ACK persistence is discoverable.
6. No evidence remains ambiguous and stopped.
7. Two recovery workers at one revision: only one CAS wins.
8. Stale recovery cannot overwrite later state.
9. Reconciliation is read-only and does not ACK.
10. ACK persistence requires explicit ACK observation.
11. ACK observation requires matching effect and receipt.
12. Terminal receipt survives active-batch clear.
13. Replayed one-shot token cannot create another effect.
14. Operation/batch/event mismatch fails closed.
15. Revision changes must be exactly +1.

## Interpretation

This validates only the V50 fake protocol. It does not establish native coordinator correctness, Apps Script ScriptLock behavior, external sink semantics, or exactly-once delivery. In particular, the fake effect ledger is not a production sink and must not be treated as evidence of real-world idempotency.

## Validation

CI status: pending at handoff creation. Do not mark complete until the wired Node audit workflow passes and branch/main heads are checked independently.

## Boundaries

No operational coordinator/adapter modifications or execution; no Apps Script function/service execution; no spreadsheet/range I/O; no Script Properties, real ScriptLock or real sink; no production/backup/FACT/Gate/restore writer; no triggers, deployment or permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; operational integration unauthorized; production restore `NOT READY`; no exactly-once claim.


## Initial CI finding and correction

The first wired test run (#890) failed one assertion because the test fixture
did not catch the expected `FAIL_BEFORE_WRITE` exception before testing token
consumption. The fixture was corrected to assert that cut-point explicitly,
then verify that the consumed token is rejected and a fresh load can proceed.
No operational source was changed. The corrected CI run is pending.
