# Mantul Audit EVENT_ID Index Orchestration — V15 Handoff

**Date:** 7 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Code checkpoint:** `9fa696a6a106d1f00f0f267db615911bea0a685b`  
**Consolidated test/source-push workflow:** #601 / run `47834625416` — **SUCCESS**

## V15 finding and correction

The public append and read-only reconciliation functions previously trusted
the `acknowledged` field on generic internal result objects. Current normal
helpers returned false for ambiguous states, but an inconsistent helper result
could have leaked `acknowledged:true` with a non-success status.

The public boundaries now enforce the contract:

- Append's generic result path forcibly sets `acknowledged:false` and
  `automaticRetry:false`.
- Only two append paths can ACK:
  1. New append: exact two-sided raw readback, followed by verified ScriptLock
     release, then `ACKNOWLEDGED`.
  2. Exact replay: complete index/ledger pair verification, followed by
     verified ScriptLock release, then `ALREADY_RECORDED_EXACT`.
- Read-only reconciliation forcibly returns `acknowledged:false` and
  `automaticRetry:false` on its final result. It never emits append ACK.

## V15 regression coverage

Two fake-only tests inject deliberately inconsistent internal result objects
with `status:'OUTCOME_UNKNOWN'`, `acknowledged:true`, and
`automaticRetry:true`.

- Append public boundary normalizes ACK/retry to false and confirms lock
  release; no write is dispatched in this injected path.
- Reconciliation public boundary normalizes ACK/retry to false, performs no
  write, and leaves the fake ledger/index unchanged.

## Verified suites

Workflow #601 passed all steps, including isolated Apps Script source
synchronization:

| Suite | Result |
|---|---:|
| Design contract | 79/79 |
| Outer orchestration V1 | 13/13 |
| Locked-body V2 | 19/19 |
| Append lifecycle V3 | 46/46 |
| Read-only reconciliation lifecycle V4 | 22/22 |
| Fake SpreadsheetApp preflight | 16/16 |
| Config validation | 9/9 |
| Adapter static checks | 8/8 |

Workflow #600 was an intermediate red run because it executed before the
append test runner's expected count was updated. Consolidated workflow #601
ran against the matching final source and test counts and passed.

## Changed files

- `MantulAuditEventIdIndexRuntimeAdapterV1.gs`
- `scripts/test-mantul-audit-event-id-index-lifecycle.js`
- `scripts/test-mantul-audit-event-id-index-reconcile-lifecycle.js`
- `scripts/test-mantul-audit-event-id-index-contract.js`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`
- `MANTUL_AUDIT_IDEMPOTENCY_INDEX_DESIGN.md`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_V15_HANDOFF.md`

## Next bounded step

V16 should review the exact public result schema and typed-value preservation
at the ledger/index boundary. Focus on whether coercion during existing-pair
readback can blur distinct stored cell types, and whether every returned
status has a documented ACK/retry policy. Add fake-only cases only where a
specific source invariant is demonstrated. Do not infer a guarantee from
tests that do not exercise it.

## Hard boundaries

- No adapter runtime invocation; no sink creation.
- No production, backup, FACT, Maintenance Gate, restore-writer, trigger,
  cache, or deployment access/mutation.
- No runtime permission request.
- Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized.
- Production restore remains **NOT READY**.
- CI source synchronization is not adapter runtime execution.
