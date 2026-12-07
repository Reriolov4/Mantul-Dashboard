# Mantul Audit EVENT_ID Index — Actual Fake Preflight V7 Handoff

Date: 7 December 2026
Branch: `restore-runtime-stage1-isolated`
Scope: source and documentation only

## Verified checkpoint

Test source commit: `96744c384dc806aa98cd13ceadbe4e6e7bb25179`.
Workflow #538 / run `47829765203`: **SUCCESS**.

CI suites:
- Design contract: 79/79.
- Outer orchestration V1: 13/13.
- Locked-body V2: 15/15.
- Integrated append lifecycle V3: 26/26.
- Integrated read-only reconciliation V4: 11/11.
- Actual fake SpreadsheetApp preflight: 9/9.
- Adapter static checks: 8/8.
- Source push to isolated Apps Script test project: SUCCESS.

## V7 preflight coverage

`scripts/test-mantul-audit-event-id-index-preflight.js` executes the actual
`mantulAuditIdxRT1Preflight_()` and actual workbook metadata validator with
fake SpreadsheetApp/spreadsheet/sheet/range objects. It also exercises the
actual public append entry point with a real preflight failure and asserts
that lock acquisition and batch dispatch are never reached.

Nine cases cover valid metadata, spreadsheet identity mismatch, missing
required tab, header mismatch, grid dimension mismatch, workbook cell budget
exceeded, header read exception, public append preflight failure before lock
or dispatch, and openById exception.

## Lock invariant

Append and reconciliation require `hasLock() === true` after successful
`tryLock()` and `hasLock() === false` after `releaseLock()`. Any uncertain
ownership/release withholds ACK. Reconciliation remains read-only.

## Remaining source-only review

Continue reviewing config/input validation, unusual workbook metadata shapes,
typed-cell values, and all public API error branches. Keep ambiguous dispatch
non-retryable. No runtime permission request or adapter invocation until
source-only review is complete.

## Hard boundaries

No adapter invocation in Apps Script runtime. No sink creation. No production,
backup, FACT, Gate, restore-writer, trigger, or deployment access/mutation.
Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized.
Production restore remains **NOT READY**.
