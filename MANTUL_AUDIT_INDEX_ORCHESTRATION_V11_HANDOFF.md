# Mantul Audit EVENT_ID Index Orchestration — V11 Handoff

**Date:** 7 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Test checkpoint:** `56431ae9f340127899653c83aa6a64df109ff9e8`  
**Workflow:** #569 / run `47831992252` — **SUCCESS**

## Current result

Public API failure matrix V11 is complete at the source/fake-test level.
The append adapter now validates the raw `getLastRow()` result before row
arithmetic. It accepts only a safe integer >= 1, consistent with the required
ledger header. NaN, negative, fractional, and infinite values throw
`LEDGER_LAST_ROW_INVALID`; the public append wrapper returns a failed result,
releases the acquired lock, verifies the unlocked postcondition, and dispatches
no batch.

The read-only reconciliation public API has new coverage for invalid config,
preflight failure, and tryLock throwing before acquisition. These cases do not
write, do not claim acknowledgement, and do not falsely release an unowned
lock.

## Verified suites

| Suite | Result |
|---|---:|
| Design contract | 79/79 |
| Outer orchestration V1 | 13/13 |
| Locked-body V2 | 15/15 |
| Append lifecycle V3 | 33/33 |
| Read-only reconciliation lifecycle V4 | 17/17 |
| Fake SpreadsheetApp preflight | 14/14 |
| Config validation | 9/9 |
| Adapter static checks | 8/8 |

Workflow #569 also successfully pushed 54 source files to the isolated Apps
Script test project. This is a source push only, not adapter runtime execution.

## Files changed in V11

- `MantulAuditEventIdIndexRuntimeAdapterV1.gs`
- `scripts/test-mantul-audit-event-id-index-lifecycle.js`
- `scripts/test-mantul-audit-event-id-index-reconcile-lifecycle.js`
- `scripts/test-mantul-audit-event-id-index-contract.js`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_V11_HANDOFF.md`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`
- `MANTUL_AUDIT_IDEMPOTENCY_INDEX_DESIGN.md`

## Next bounded step

Continue source-only review of public API result contracts and exceptional
service-return shapes. Specifically inspect whether append/reconciliation
entry points preserve stable fail-closed status when validators return
malformed-but-nonthrowing values, and ensure no malformed result can bypass
lock release or two-sided readback. Add fake-only tests before changing
semantics. Do not invoke the adapter in Apps Script runtime.

## Hard boundaries

- No adapter runtime invocation; no new sink.
- No production, backup, FACT, Maintenance Gate, restore-writer, trigger,
  cache, or deployment access/mutation.
- No runtime permission request.
- Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized.
- Production restore remains **NOT READY**.
