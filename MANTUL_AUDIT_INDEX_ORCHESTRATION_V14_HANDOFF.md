# Mantul Audit EVENT_ID Index Orchestration — V14 Handoff

**Date:** 7 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Code checkpoint:** `8bc4f5d22aac2566679ce241a057e47f01e6f6fa`  
**Workflow:** #594 / run `47834032895` — **SUCCESS**

## V14 finding and correction

End-to-end review found that both append and read-only reconciliation treated
truthy `tryLock()` results as successful lock acquisition. This violated the
boolean service contract and could allow a malformed result such as the string
`'true'` to proceed. Both entry points now require `tryLock() === true`.

- Exact `false`: LOCK_UNAVAILABLE, no work.
- Any non-boolean/malformed result: LOCK_ACQUIRE_UNKNOWN, no work.
- For malformed results, ownership is re-checked only to release a lock
  positively confirmed as held; inability to confirm ownership does not
  authorize append or reconciliation.
- Append ACK remains gated by exact two-sided raw readback and verified lock
  release. Reconciliation remains read-only and never ACKs a commit.

## Verified suites

| Suite | Result |
|---|---:|
| Design contract | 79/79 |
| Outer orchestration V1 | 13/13 |
| Locked-body V2 | 19/19 |
| Append lifecycle V3 | 45/45 |
| Read-only reconciliation lifecycle V4 | 21/21 |
| Fake SpreadsheetApp preflight | 16/16 |
| Config validation | 9/9 |
| Adapter static checks | 8/8 |

Workflow #594 passed and pushed source to the isolated Apps Script test
project. This was source synchronization only; no adapter runtime execution.

## Changed files

- `MantulAuditEventIdIndexRuntimeAdapterV1.gs`
- `scripts/test-mantul-audit-event-id-index-lifecycle.js`
- `scripts/test-mantul-audit-event-id-index-reconcile-lifecycle.js`
- `scripts/test-mantul-audit-event-id-index-contract.js`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_V14_HANDOFF.md`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`
- `MANTUL_AUDIT_IDEMPOTENCY_INDEX_DESIGN.md`

## Next bounded step

Perform a final source-only review of result contracts and exception paths,
including the public append/reconciliation return objects, ensuring no
ambiguous status is accidentally surfaced as acknowledged and no dependency
response is trusted without strict shape validation. Keep all testing fake-only.

## Hard boundaries

- No adapter runtime invocation; no sink creation.
- No production, backup, FACT, Maintenance Gate, restore-writer, trigger,
  cache, or deployment access/mutation.
- No runtime permission request.
- Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized.
- Production restore remains **NOT READY**.
