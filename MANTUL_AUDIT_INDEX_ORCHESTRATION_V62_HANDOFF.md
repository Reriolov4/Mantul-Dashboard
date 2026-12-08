# Mantul Audit EVENT_ID Orchestration — V62 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Fake-only governance deadlock and comparison of an independent recovery-root path.

## Objective
V60/V61 assume that the active governance quorum and policy high-water anchor remain available. V62 tests the deadlock case where normal governance cannot reach quorum. It compares fail-closed behavior with a separately pinned, independent recovery-root authorization path. This is a design exploration only, not an adopted production policy.

## Canonical artifacts
- `FactCompactionProductionRestoreV62GovernanceDeadlockRecoveryContract.gs`
- `scripts/test-mantul-restore-v62-governance-deadlock-recovery.js`
- Uses V60 policy governance and V61 policy-anchor helpers in the same fake context
- Wired into `scripts/test-mantul-audit-event-id-index-contract.js`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`

## Model and invariants
- The emergency recovery root is a separately supplied trust input with its own fixed authority set, threshold, identity, and pinned current-anchor digest.
- Recovery-root authorities must be disjoint from both the current active policy and the proposed target policy.
- Emergency transition is rejected if valid normal-governance approvals already meet the active policy's governance quorum.
- Malformed, duplicate, or non-member normal approvals cannot be used to claim governance deadlock.
- Recovery approvals must meet the separate recovery-root quorum and bind the exact current policy digest, current anchor digest, target policy digest/epoch, root identity/digest, and incident ID.
- Target policy must be exactly the next epoch and link to the current policy digest.
- A supplied consumed-incident ledger rejects replay. The returned incident ID is a consumption token; durable one-use behavior is not proven.
- Missing root, wrong anchor pin, insufficient recovery quorum, invalid incident, replay, or mismatched approvals fails closed.
- This is an alternative path to compare against the simpler policy of permanent fail-closed behavior. No emergency root is adopted for production.

## Assertions
32 deterministic fake assertions cover normal-governance precedence, independent recovery quorum, authority-set separation, current-anchor pinning, target binding, replay guard, invalid/duplicate approvals, quorum loss, read-only behavior, and fail-closed cases.

## CI
Workflow **#1009** / run `47970094515` on contract commit
`e8c37d5c91b5edbeedcc52a7029b4709f88e71c5`: **SUCCESS**. V62 passed
**32/32** with zero failures; the integrated Node audit passed, clasp setup
succeeded, and source synchronization to the isolated Apps Script test
project succeeded. This was source push only; no Apps Script function ran.
The final handoff/journal commit must also pass CI before V62 is closed.

## Critical limitations and decision boundary
The recovery root, its authority identities, independence, quorum, and initial anchor pin are assumed fake inputs. Approval records are not signatures. Root and policy digests are deterministic JSON strings, not cryptographic hashes. The incident ledger is a caller-supplied fake list, not durable storage. No real break-glass service, external key custody, governance availability proof, durable replay prevention, Apps Script atomicity/durability, real lock/CAS, sink truth, exactly-once behavior, or production readiness is established.

**A product/security decision remains open:** should the eventual design have no emergency override and remain fail-closed, or should it support a separate independently administered recovery root with explicit quorum and key-custody governance? V62 does not decide this.

No Apps Script adapter execution/change, Apps Script service execution, spreadsheet/range I/O, Script Properties, real ScriptLock, real sink, production/backup/FACT/Gate/restore writer, trigger, deployment, or permission change. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; operational integration unauthorized; production restore **NOT READY**; no exactly-once claim.
