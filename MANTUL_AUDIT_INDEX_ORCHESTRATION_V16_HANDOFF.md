# Mantul Audit EVENT_ID Index Orchestration — V16 Handoff

**Date:** 7 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Code/test checkpoint:** `62e13b40e9e814e8fa506a05744c2d72000e4d7b`  
**Consolidated workflow:** #610 / run `47835266813` — **SUCCESS**

## V16 finding

The existing-pair ledger read path converted several Spreadsheet values to
strings before verification. The design pair verifier also used `String()`
and `Number()` coercion. This could blur distinct stored cell types: a
malformed numeric cell could be treated as equal to an expected text value.

## Changes

- `mantulAuditIdxRT1ReadLedger_` now preserves the original raw cell types.
- Canonical-envelope JSON parsing occurs only when the stored cell is a string.
- `mantulAuditIdxDesignVerifyPair_` now checks exact types and exact values:
  string EVENT_ID/digest/canonical envelope; safe integer numeric row pointer;
  exact numeric pointer equality; and exact event metadata strings/numeric
  timestamp.
- The index slot validator continues to enforce its typed schema.

## Fake regression coverage

- Append exact replay rejects a numeric ledger EVENT_ID and withholds ACK.
- Read-only reconciliation rejects a numeric ledger EVENT_ID.
- Read-only reconciliation rejects a numeric envelope cell.
- Reconciliation remains read-only; no batchUpdate is dispatched and the
  in-memory ledger/index state remains unchanged.

## Verified suites

Workflow #610 passed Node fake-only tests and isolated Apps Script source sync:

| Suite | Result |
|---|---:|
| Design contract | 79/79 |
| Outer orchestration V1 | 13/13 |
| Locked-body V2 | 19/19 |
| Append lifecycle V3 | 47/47 |
| Read-only reconciliation lifecycle V4 | 24/24 |
| Fake SpreadsheetApp preflight | 16/16 |
| Config validation | 9/9 |
| Adapter static checks | 8/8 |

Workflow #608 was an intermediate red run because the reconciliation runner
still expected 22 cases after the suite had expanded to 24. The assertions
themselves reported zero failures. Consolidated #610 used the updated count
and passed all suites and source synchronization.

## Changed files

- `MantulAuditEventIdIndexRuntimeAdapterV1.gs`
- `MantulAuditEventIdIndexDesignContract.gs`
- `scripts/test-mantul-audit-event-id-index-lifecycle.js`
- `scripts/test-mantul-audit-event-id-index-reconcile-lifecycle.js`
- `scripts/test-mantul-audit-event-id-index-contract.js`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`
- `MANTUL_AUDIT_IDEMPOTENCY_INDEX_DESIGN.md`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_V16_HANDOFF.md`

## Next bounded step

V17 should inventory every externally returned status and document its
acknowledgment, retry, and dispatch semantics from the actual source. Confirm
that status fields cannot contradict one another (for example, ACK true on a
non-success status, automaticRetry true after possible dispatch, or
appendAttempted false after dispatch). Add fake-only tests for any concrete
contradiction found. Do not introduce automatic retries or claim exactly-once
semantics.

## Hard boundaries

- No adapter runtime invocation; no sink creation.
- No production, backup, FACT, Maintenance Gate, restore-writer, trigger,
  cache, or deployment access/mutation.
- No runtime permission request.
- Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized.
- Production restore remains **NOT READY**.
- CI source synchronization is not adapter runtime execution.
