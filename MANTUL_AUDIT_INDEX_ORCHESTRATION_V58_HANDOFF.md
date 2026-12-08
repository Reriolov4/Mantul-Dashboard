# Mantul Audit EVENT_ID Orchestration — V58 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Fake-only checkpoint compaction, trusted witness rotation, and post-checkpoint recovery continuity.

## Objective
Test whether a long validated history can be compacted to a checkpoint without losing a verifiable continuation boundary, and whether a separately pinned witness can rotate monotonically so stale pre-compaction snapshots cannot be accepted after rotation.

## Canonical artifacts
- `FactCompactionProductionRestoreV58CheckpointCompactionRotationContract.gs`
- `scripts/test-mantul-restore-v58-checkpoint-compaction-rotation.js`
- Wired into `scripts/test-mantul-audit-event-id-index-contract.js`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`

## Model and invariants
A checkpoint records the last committed generation identity/digest, the covered-through generation, a deterministic fingerprint of the full pre-compaction history, an epoch, and the prior checkpoint ID/digest. Compaction retains the checkpoint record as the first entry of the compacted suffix and returns a new witness. Post-checkpoint entries continue from that generation with parent identity, digest, and revision linkage.

Validation accepts an independently pinned witness and requires the checkpoint descriptor and envelope witness to match it. Witness rotation requires exactly the next epoch and a direct previous-checkpoint ID/digest link. Recovery rejects snapshots that do not match the currently pinned checkpoint witness, and branch comparison rejects divergent heads at the same generation.

The model can compact repeatedly and validates a post-checkpoint descendant. It checks that a prior witness is valid before compaction.

## Assertions
26 fake assertions cover:
- Initial checkpoint/witness and full pre-compaction chain.
- Compaction, one-record retained suffix, coverage boundary, and prefix fingerprint.
- Post-compaction append continuity.
- Rejection of stale pre-compaction snapshots using the rotated witness.
- Rejection of self-asserted checkpoint, digest, root, and coverage tampering.
- Prior checkpoint linkage and monotonic witness epoch.
- Valid and invalid witness rotations.
- Rollback and descendant recovery.
- Same-checkpoint fork rejection and identical-copy reconciliation.
- Replay, checkpoint-start mismatch, post-checkpoint parent tampering, read-only restart, repeated compaction, and invalid prior witness.

## CI
V58 contract passed **26/26** in workflow **#965** on source commit `0c17b579b5766adb2beac57b93c1da9d032ec34e`. Integrated runner includes V58. A final CI run for the handoff/journal commit is required before calling the final branch state verified.

## Critical limitations
The history root and record digests are deterministic JSON fingerprints, not cryptographic hashes or signatures. After compaction, the compacted envelope cannot independently reconstruct or prove the removed prefix; it relies on a separately trusted witness that binds the checkpoint ID, digest, root, coverage and epoch. The fake witness is supplied as test input; it is not a secure external monotonic store, key management, signed checkpoint, or production trust service. Witness rotation continuity is modeled, not proven durable across real Apps Script executions.

No claim of Apps Script atomicity, durability, secure anchor storage, cross-execution CAS, real lock behavior, external sink truth, or exactly-once is made.

No adapter or operational coordinator execution/change; no Apps Script service execution; no spreadsheet/range I/O; no Script Properties, real ScriptLock, or real sink; no production/backup/FACT/Gate/restore writer; no triggers, deployment, or permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; operational integration unauthorized; production restore **NOT READY**.
