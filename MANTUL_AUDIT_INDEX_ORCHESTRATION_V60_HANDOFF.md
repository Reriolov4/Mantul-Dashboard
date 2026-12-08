# Mantul Audit EVENT_ID Orchestration — V60 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Fake-only witness authority governance, authority revocation/admission, and quorum-policy transitions.

## Objective
Audit how the set of authorities and quorum thresholds may change without allowing a new policy to authorize itself. Every policy transition is approved using the governance threshold of the currently trusted policy. The resulting policy binds the next witness set and its witness quorum.

## Canonical artifacts
- `FactCompactionProductionRestoreV60AuthorityGovernanceContract.gs`
- `scripts/test-mantul-restore-v60-authority-governance.js`
- Wired into `scripts/test-mantul-audit-event-id-index-contract.js`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`

## Model and invariants
- Policy identity binds epoch, sorted authority membership, witness quorum, governance quorum, and prior policy digest.
- A transition must be exactly one policy epoch forward and bind the digest of the current policy.
- Approval threshold is taken from the current policy, not the proposed policy. A proposal cannot lower its own approval requirement.
- Approvals must be unique, from current members, and bind the exact proposal digest.
- New policy membership and both thresholds are validated before acceptance.
- A revoked authority cannot issue witnesses under the newly effective policy. A new authority cannot issue witnesses under the old policy.
- Witnesses must bind the active policy epoch and digest, come from active members, and satisfy the active witness quorum.
- Same-epoch conflicting witness heads, duplicate authorities, stale policy witnesses, and revoked authority witnesses fail closed.
- The model allows threshold changes only after approval under the old governance threshold.

## Assertions
30 deterministic fake assertions cover successful rotation, authority removal/admission, post-rotation revocation, stale-policy rejection, unauthorized/duplicate/mismatched approvals, below-threshold approval, stale/skipped epochs, proposal tampering, invalid membership/thresholds, threshold change authorization, witness quorum, split-brain, duplicate witness, policy digest binding, and read-only behavior.

## CI
Workflow **#988** / run `47968644834` on contract commit
`18d1511900f409baa0be08d95d5be35676615f45`: **SUCCESS**. The integrated
Node audit passed, V60 passed **30/30** with zero failures, clasp setup
succeeded, and source synchronization to the isolated Apps Script test
project succeeded. This was source push only; no Apps Script function ran.
The final documentation commit must also pass CI before V60 is closed.

## Critical limitations
The current policy supplied to the fake is assumed to be independently trusted. Authority IDs are labels, not authenticated identities; approvals are fake records, not signatures. Policy fingerprints are deterministic JSON strings, not cryptographic hashes. No real key management, revocation registry, external governance authority, durable policy store, anti-rollback mechanism, Apps Script atomicity/durability, real lock/CAS, sink truth, exactly-once behavior, or production readiness is established. A compromised majority of the currently trusted governance authorities cannot be made safe by this model alone.

No Apps Script adapter execution/change, Apps Script service execution, spreadsheet/range I/O, Script Properties, real ScriptLock, real sink, production/backup/FACT/Gate/restore writer, trigger, deployment, or permission change. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; operational integration unauthorized; production restore **NOT READY**; no exactly-once claim.
