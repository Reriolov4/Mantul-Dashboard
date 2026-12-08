# Mantul Audit EVENT_ID Orchestration — V59 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Fake-only checkpoint witness loss, corruption, quorum disagreement, chain continuity, and backup disaster recovery.

## Objective
Determine when a backup can be accepted if the primary checkpoint or its witness is missing or damaged. Recovery must not infer freshness from a self-asserted backup. A separately supplied trusted witness set and explicit quorum policy determine the accepted high-water checkpoint.

## Canonical artifacts
- `FactCompactionProductionRestoreV59WitnessDisasterRecoveryContract.gs`
- `scripts/test-mantul-restore-v59-witness-disaster-recovery.js`
- Wired into `scripts/test-mantul-audit-event-id-index-contract.js`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`

## Model and invariants
- Witness records are supplied independently of the backup envelope.
- Invalid/corrupt witness records do not count toward quorum. Duplicate authority identities fail closed.
- The resolver rejects conflicting checkpoint claims at the same epoch, regardless of input order.
- When adjacent epochs are both present, the newer witness must link to the previous checkpoint ID and digest.
- The highest observed epoch must itself satisfy the configured quorum. A single newer witness cannot be ignored in favor of a stale majority.
- A backup must match the resolved checkpoint identity, epoch, generation, digest, history root, previous-checkpoint link, and head identity.
- Missing primary storage can use a backup only when the backup matches the independently resolved high-water witness.
- A stale backup, missing quorum, unresolved split-brain, or broken witness chain fails closed. No timestamp or array ordering is used to choose a winner.
- Recovery and fallback checks are read-only.

## Assertions
31 deterministic fake assertions cover valid and unavailable quorum, corrupted witnesses, duplicate authorities, same-epoch split brain, stale witness rejection, backup descriptor/head tampering, missing anchor, primary preference, backup fallback, rollback rejection, high-water quorum, ordering independence, chain-link continuity, and read-only recovery.

## CI
Workflow **#980** / run `47967015476` on final V59 contract commit
`e74194b5095f80bbb7757eade1409c6c73525ce7`: **SUCCESS**. The integrated
Node audit passed, V59 passed **31/31** with zero failures, clasp setup
succeeded, and source synchronization to the isolated Apps Script test
project succeeded. This is source push only; no Apps Script function was
executed. Final documentation commit validation is tracked by the subsequent
workflow run.

## Critical limitations
The quorum members and trust policy are inputs to the fake test. The model does not establish that real authorities are independent, authenticated, uncompromised, or durably monotonic. Witness and payload fingerprints are deterministic JSON strings, not cryptographic hashes or signatures. It does not prove that an external witness service exists or that it cannot roll back. If the newest witness is missing and no independently trusted high-water mechanism can establish the latest epoch, recovery must fail closed rather than silently restore an older backup.

No Apps Script adapter execution/change, Apps Script service execution, spreadsheet/range I/O, Script Properties, real ScriptLock, real sink, production/backup/FACT/Gate/restore writer, trigger, deployment, or permission change. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; operational integration unauthorized; production restore **NOT READY**; no exactly-once claim.
