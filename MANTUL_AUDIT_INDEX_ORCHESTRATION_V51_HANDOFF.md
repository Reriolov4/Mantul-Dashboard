# Mantul Audit EVENT_ID Orchestration — V51 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Read-only adversarial classification of contradictory durable evidence. Pure in-memory snapshots only.

## Objective

Test whether coordinator phase, effect ledger evidence, write receipt, ACK observation, terminal receipt, active-batch marker, and revision linkage agree. Any contradiction must stop recovery rather than repair, append, or ACK.

## Artifacts

- `FactCompactionProductionRestoreV51ContradictoryEvidenceAuditContract.gs`
- `scripts/test-mantul-restore-v51-contradictory-evidence-audit.js`
- Wired into `scripts/test-mantul-audit-event-id-index-contract.js`
- Journal: `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`

## Classification rules

- `CONSISTENT_COMPLETE`: supplied ACK_PERSISTED snapshot has one matching effect, matching write/ACK/terminal evidence, linked revisions, and cleared active batch.
- `CONSISTENT_PENDING_ACK`: WRITE_APPLIED has one matching effect and receipt but no ACK observation yet.
- `CONSISTENT_NO_EFFECT_AMBIGUOUS`: COMMIT_INTENT has no effect or receipt evidence; it remains ambiguous and does not authorize retry.
- `AMBIGUOUS_STOP`: any identity, count, phase, receipt, ACK, terminal, active-batch, or revision contradiction.

The classifier clones its inputs and returns zero writes/zero ACKs. It does not mutate, repair, or resolve contradictory state.

## Adversarial coverage

17 assertions:
1. Matching terminal receipt, ACK and single effect.
2. Missing effect with ACK_PERSISTED.
3. Duplicate effect evidence.
4. Foreign operation/batch/event effect.
5. Receipt identity conflict.
6. Terminal receipt identity conflict.
7. ACK event identity conflict.
8. ACK revision-chain conflict.
9. Active batch remains after terminal ACK.
10. ACK_PERSISTED missing terminal receipt.
11. Valid WRITE_APPLIED awaiting ACK.
12. WRITE_APPLIED without effect.
13. COMMIT_INTENT contradicts write evidence.
14. COMMIT_INTENT with no effect remains ambiguous; no retry permission.
15. Invalid receipt revision.
16. Input immutability under audit.
17. Unknown phase fails closed.

## Interpretation

These outcomes describe only the supplied fake snapshots. Even
`CONSISTENT_COMPLETE` is not proof of external sink truth. V51 is a
read-only consistency classifier, not a reconciliation writer and not a
permission to retry. It does not prove exactly-once delivery, native
coordinator correctness, Apps Script concurrency, or production readiness.

## Validation

CI status: pending. Do not mark complete until the wired Node audit and
isolated source-sync workflow pass, then independently verify branch and main
heads.

## Boundaries

No operational coordinator/adapter changes or execution; no Apps Script
service execution; no spreadsheet/range I/O; no Script Properties, real
ScriptLock or real sink; no production/backup/FACT/Gate/restore writer;
no triggers, deployment or permission changes. Candidate A2a Phase 4 remains
`FAIL_STOP`; Phase 5/6 unauthorized; operational integration unauthorized;
production restore `NOT READY`; no exactly-once claim.


## Initial CI finding and correction

Run #899 reached V51 after all prior suites, including V49 and V50, passed.
One V51 assertion failed because its unknown-phase fixture retained ACK and
terminal receipt fields, so the classifier correctly returned the earlier
terminal-evidence contradiction instead of the expected unknown-phase reason.
The fixture now isolates the unknown-phase case by clearing those fields.
This changes only the test fixture; classifier and operational source remain
unchanged. Corrected CI is pending.
