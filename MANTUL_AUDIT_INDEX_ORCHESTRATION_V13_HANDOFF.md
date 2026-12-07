# Mantul Audit EVENT_ID Index Orchestration — V13 Handoff

**Date:** 7 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Test checkpoint:** `bf424a46c230e88ebab6b77c4310bd5157f52646`  
**Workflow:** #588 / run `47833410970` — **SUCCESS**

## V13 result

Added a strict Range read boundary, `mantulAuditIdxRT1ReadValues_`, for all
adapter range reads. It checks the sheet's `getRange` method, returned Range
object, `getValues` method, exact row count, and exact column width. This is
used for index probe reads, ledger verification, single index slot reads,
pre-dispatch target blank checks, and both post-dispatch raw readbacks.

Malformed Range/getValues responses fail closed. Pre-dispatch failures do not
dispatch a batch and release any acquired lock. Post-dispatch readback failures
return COMMITTED_UNVERIFIED and never ACK. Lock service malformed return
values and missing release methods also withhold ACK unless lock release is
explicitly verified. Reconciliation remains read-only.

## Verified suites

| Suite | Result |
|---|---:|
| Design contract | 79/79 |
| Outer orchestration V1 | 13/13 |
| Locked-body V2 | 19/19 |
| Append lifecycle V3 | 44/44 |
| Read-only reconciliation lifecycle V4 | 20/20 |
| Fake SpreadsheetApp preflight | 16/16 |
| Config validation | 9/9 |
| Adapter static checks | 8/8 |

Workflow #588 completed successfully and pushed source to the isolated Apps
Script test project. The workflow executed the pure fake suites; it did not
invoke the adapter in Apps Script runtime.

## Files changed in V13

- `MantulAuditEventIdIndexRuntimeAdapterV1.gs`
- `scripts/test-mantul-audit-event-id-index-locked.js`
- `scripts/test-mantul-audit-event-id-index-lifecycle.js`
- `scripts/test-mantul-audit-event-id-index-reconcile-lifecycle.js`
- `scripts/test-mantul-audit-event-id-index-contract.js`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_V13_HANDOFF.md`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`
- `MANTUL_AUDIT_IDEMPOTENCY_INDEX_DESIGN.md`

## Next bounded step

Continue source-only review of the append/reconciliation lock lifecycle and
readback invariants, with particular attention to exact type preservation,
readback sequencing, and ensuring every post-dispatch exceptional exit remains
non-acknowledging. Inspect any untested status/result shape that can be
returned by a dependency. Do not invoke the adapter in Apps Script runtime.

## Hard boundaries

- No adapter runtime invocation; no sink creation.
- No production, backup, FACT, Maintenance Gate, restore-writer, trigger,
  cache, or deployment access/mutation.
- No runtime permission request.
- Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized.
- Production restore remains **NOT READY**.
