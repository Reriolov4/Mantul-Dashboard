# Mantul Audit EVENT_ID Index Orchestration — V12 Handoff

**Date:** 7 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Checkpoint:** `b839306fd997ba3430fe2e25c97807d630a81334`  
**Workflow:** #580 / run `47832853554` — **SUCCESS**

## V12 result

The runtime adapter now fails closed on malformed-but-nonthrowing public API
validator, preflight validator, batch-plan validator, and Advanced Sheets
batch response results.

- Authoritative event validator output is shape-checked before config or
  spreadsheet access. The envelope must have valid EVENT_ID/digest/canonical
  identity, nonblank actor/event type, and finite numeric occurredAt.
- Preflight verdict must have boolean `valid` and nonempty string `status`.
  Explicit `valid:false` still returns its specific preflight failure code.
- Batch plan is accepted only when `valid === true` and status is nonempty.
- BatchUpdate must return exactly two non-null object replies. Malformed reply
  means ambiguous dispatch; no ACK, readback not trusted, lock release verified.

## Verified suites

| Suite | Result |
|---|---:|
| Design contract | 79/79 |
| Outer orchestration V1 | 13/13 |
| Locked-body V2 | 16/16 |
| Append lifecycle V3 | 35/35 |
| Read-only reconciliation lifecycle V4 | 18/18 |
| Fake SpreadsheetApp preflight | 16/16 |
| Config validation | 9/9 |
| Adapter static checks | 8/8 |

Workflow #580 also pushed source to the isolated Apps Script test project.
This is source synchronization only; the adapter was not invoked in Apps
Script runtime.

## Files changed in V12

- `MantulAuditEventIdIndexRuntimeAdapterV1.gs`
- `scripts/test-mantul-audit-event-id-index-preflight.js`
- `scripts/test-mantul-audit-event-id-index-locked.js`
- `scripts/test-mantul-audit-event-id-index-lifecycle.js`
- `scripts/test-mantul-audit-event-id-index-reconcile-lifecycle.js`
- `scripts/test-mantul-audit-event-id-index-contract.js`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_V12_HANDOFF.md`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`
- `MANTUL_AUDIT_IDEMPOTENCY_INDEX_DESIGN.md`

## Next bounded step

Continue fake-only public API result-contract review for readback and lock
services: malformed range objects, missing getValues methods, malformed
hasLock/release behavior, and exceptions that occur after partial readback.
Verify append never acknowledges unless both ledger/index raw rows match
exactly and lock release is confirmed; reconciliation must remain read-only.
Do not execute adapter runtime in Apps Script.

## Hard boundaries

- No adapter runtime invocation; no sink creation.
- No production, backup, FACT, Maintenance Gate, restore-writer, trigger,
  cache, or deployment access/mutation.
- No runtime permission request.
- Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized.
- Production restore remains **NOT READY**.
