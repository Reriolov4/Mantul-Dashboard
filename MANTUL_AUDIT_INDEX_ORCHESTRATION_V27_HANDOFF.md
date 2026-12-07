# Mantul Audit EVENT_ID Orchestration — V27 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Fake/source-contract lifecycle interlock audit only.

## Objective

Audit whether the actual cross-layer coordinator natively enforces pending
Stage 2 descriptor interlocks across lease release, next-batch progression,
restart recovery, ACK persistence ambiguity, and stale revision conflicts.

## Files added / changed

- `FactCompactionProductionRestoreV27LifecycleInterlockAuditContract.gs`
- `scripts/test-mantul-restore-v27-lifecycle-interlock-audit.js`
- `scripts/test-mantul-audit-event-id-index-contract.js` — CI hook
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`

## Findings

1. Core writer lease release validates that `activeBatch` is clear, but it
   does not directly receive or validate coordinator-level pending descriptor
   and audit ambiguity state.
2. The actual cross-layer verifier still invokes the legacy audit callback.
   V25 Stage 2 descriptor lifecycle is installed by a fake test bridge, not
   natively owned by the coordinator.
3. No native read-only resume/reconciliation entry point for pending Stage 2
   descriptors was found.
4. The legacy audit callback uses an in-memory counter and fake audit record,
   not the persisted Stage 2 descriptor/sequence contract.
5. The fake property store serializes writes under one in-memory lock. The
   envelope helper rejects stale expected revisions, but the fake store does
   not prove a concurrent stale-writer/CAS race.

## ACK persistence and revision

Native coordinator ACK persistence ambiguity remains unproven because native
coordinator ownership of Stage 2 append/ACK is absent. V25 bridge behavior is
test harness behavior only. Stale expected-revision rejection is a pure
helper assertion, not proof of real Script Properties concurrency.

## Verification status

The V27 runner passed **6/6 source-contract checks** and detected all five
expected findings. CI #683 (contract), #684 (runner), and #685 (CI hook) all
completed **SUCCESS**. The workflow Node test step passed; source was also
synchronized to the isolated Apps Script test project without executing an
Apps Script function or deploying it.

## Next gate

Do not proceed to runtime integration. A later design stage must first specify
a native immutable pending descriptor owner, safe read-only resume/reconcile
entry point, coordinator-level lease/next-batch interlocks, and explicit
persistence conflict semantics. Any missing safe transition must remain
fail-closed.

## Hard boundaries

- No EVENT_ID adapter runtime invocation or Apps Script function execution.
- No Apps Script services, real sink, spreadsheet/range I/O, Script Properties,
  or real locks.
- No production/backup/FACT/Gate/restore writer, trigger, deployment, or
  permission changes.
- Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized.
- Production restore remains **NOT READY**.
- No exactly-once or production-readiness claim.
