# Mantul Audit EVENT_ID Orchestration — V61 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Fake-only trusted policy high-water anchor, policy rollback detection, and policy recovery.

## Objective
V60 governed who may approve a policy transition. V61 adds an independently supplied policy high-water anchor so an older but otherwise valid policy cannot be restored after a newer governance transition has been committed.

## Canonical artifacts
- `FactCompactionProductionRestoreV61PolicyHighWaterAnchorContract.gs`
- `scripts/test-mantul-restore-v61-policy-high-water-anchor.js`
- Uses V60 policy helper contract in the same fake test context
- Wired into `scripts/test-mantul-audit-event-id-index-contract.js`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`

## Model and invariants
- A policy anchor binds anchor version, policy epoch, policy digest, and prior anchor ID/digest.
- Advancing the anchor first validates the current policy against the currently pinned anchor, then requires a V60-approved transition under the current governance quorum.
- Each anchor advance increments the anchor version exactly once and links directly to the prior anchor.
- Recovery resolves the highest anchor version under an explicit replica quorum, rejects same-version split brain, duplicate authorities, invalid anchors, insufficient latest-version quorum, and gaps in observed anchor history.
- A recovered policy candidate must match the independently resolved high-water policy epoch and digest exactly.
- An older valid policy cannot override a newer anchor. Missing anchor quorum or missing matching policy candidate fails closed.
- Anchor advancement and recovery are read-only with respect to supplied inputs.

## Assertions
29 deterministic fake assertions cover initial pinning, approved anchor advance, previous-anchor continuity, stale policy rollback, high-water policy recovery, missing/insufficient quorum, duplicate authorities, split brain, latest-version quorum, anchor/policy tampering, stale transition input, old-governance quorum enforcement, skipped anchor versions, candidate ambiguity, order independence, and read-only behavior.

## CI
Workflow **#999** / run `47969383828` on contract commit
`9ddb724d18771d05be5c74c9f78e0283fdabb859`: **SUCCESS**. V61 passed
**29/29** with zero failures; the integrated Node audit passed, clasp setup
succeeded, and source synchronization to the isolated Apps Script test
project succeeded. This was source push only; no Apps Script function ran.
Final handoff/journal commit validation is required to close V61.

## Critical limitations
Anchor replicas and quorum membership are fake input records; their independence, authentication, durable monotonicity, and protection from rollback are not established. Anchor and policy digests are deterministic JSON strings, not cryptographic hashes or signatures. The trusted initial anchor is an assumed external input. This does not create a real external policy authority, durable anchor store, key management, Apps Script atomicity/durability, real lock/CAS, sink truth, exactly-once behavior, or production readiness. If the external high-water anchor is unavailable, recovery must fail closed.

No Apps Script adapter execution/change, Apps Script service execution, spreadsheet/range I/O, Script Properties, real ScriptLock, real sink, production/backup/FACT/Gate/restore writer, trigger, deployment, or permission change. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; operational integration unauthorized; production restore **NOT READY**; no exactly-once claim.
