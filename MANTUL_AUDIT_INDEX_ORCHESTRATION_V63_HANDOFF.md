# Mantul Audit EVENT_ID Orchestration — V63 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Decision:** Permanent fail-closed governance; no emergency override.

## Decision adopted for the isolated design
When normal governance cannot meet its quorum, the system stops. There is no independent recovery root, break-glass quorum, emergency transition, or automatic bypass. Recovery must be handled through a separately governed manual process outside this system; this contract does not implement or authorize that external process.

V62 remains a comparison experiment only. Its independent recovery-root path is explicitly not adopted for production and is not authorized by V63.

## Canonical artifacts
- `FactCompactionProductionRestoreV63PermanentFailClosedContract.gs`
- `scripts/test-mantul-restore-v63-permanent-fail-closed.js`
- Integrated into `scripts/test-mantul-audit-event-id-index-contract.js`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`

## Enforced invariants
- Normal policy transition is accepted only through the V60 normal-governance approval validator.
- Missing, insufficient, malformed, duplicate, outsider, stale, or mismatched normal approvals fail closed.
- Any non-null emergency/recovery request is rejected, including empty objects and disabled-looking flags.
- Recovery-root identities and recovery approvals cannot substitute for members of the active normal governance set.
- No fallback is attempted when normal quorum is unavailable.
- Inputs are not mutated by accepted or rejected transitions.
- V63 does not invoke the V62 emergency transition path.

## Assertions
21 deterministic fake assertions cover normal quorum success/failure, emergency request rejection, recovery-root bypass rejection, approval integrity, stale/tampered proposals, immutability, and absence of a V62 fallback.

## Verification
Workflow #1016 / run `47971108120` on commit `fa951f066033d86e9f48ac05d9fd1453adef79e9`: **SUCCESS**. V63 passed 21/21; the integrated audit passed; clasp setup and source synchronization to the isolated Apps Script test project succeeded. No Apps Script function was executed.

## Limitations and safety boundary
This is a pure fake governance policy contract. It does not implement a real external manual recovery process, identify human custodians, establish real identity, signatures, cryptographic integrity, durable policy storage, governance availability, Apps Script atomicity/durability, real lock/CAS, sink truth, or exactly-once behavior.

No Apps Script adapter execution/change, Apps Script service execution, spreadsheet/range I/O, Script Properties, real ScriptLock, real sink, production/backup/FACT/Gate/restore writer, trigger, deployment, or permission change. Source push to the isolated Apps Script test project, if performed by CI, is source synchronization only; no Apps Script function is run.

Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; operational integration unauthorized; production restore **NOT READY**; no exactly-once claim.
