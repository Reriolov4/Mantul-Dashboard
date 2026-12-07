# Mantul Audit EVENT_ID Index — Config and Preflight V8 Handoff

Date: 7 December 2026
Branch: `restore-runtime-stage1-isolated`
Scope: source and documentation only

## Verified checkpoint

Test source commit: `8636e78b0f14b191d722c080879da790d43125b5`.
Workflow #543 / run `47829959075`: **SUCCESS**.

CI suites:
- Design contract: 79/79.
- Outer orchestration V1: 13/13.
- Locked-body V2: 15/15.
- Integrated append lifecycle V3: 26/26.
- Integrated read-only reconciliation V4: 11/11.
- Actual fake SpreadsheetApp preflight V7: 9/9.
- Config validation V8: 9/9.
- Adapter static checks: 8/8.
- Source push to isolated Apps Script test project: SUCCESS.

## V8 config coverage

`scripts/test-mantul-audit-event-id-index-config.js` executes the actual
`mantulAuditIdxRT1Config_()` and public append entry point. It verifies
defensive copying, required strings, safe numeric values, unique sheet IDs,
power-of-two index capacity, bounded probe size, distinct tab titles,
supported hash version, and invalid-config short-circuit before preflight
or lock acquisition.

## Preflight V7 coverage

`scripts/test-mantul-audit-event-id-index-preflight.js` executes the actual
preflight and workbook metadata validator using fake SpreadsheetApp objects.
It covers valid metadata, identity mismatch, missing tab, wrong headers,
wrong dimensions, workbook cell budget, header read exception, append
preflight stop before lock/dispatch, and openById exception.

## Lock and ACK invariant

Append requires `hasLock() === true` after `tryLock()` and
`hasLock() === false` after `releaseLock()`. Reconciliation uses the same
ownership checks and remains read-only. ACK is withheld for uncertain lock
ownership, release, dispatch, or readback.

## Remaining source-only review

Continue checking unusual workbook metadata shapes, typed-cell and service
response edges, and every public error branch. Keep ambiguous dispatch
non-retryable. No runtime permission request or adapter invocation until
source-only review is complete.

## Hard boundaries

No adapter invocation in Apps Script runtime. No sink creation. No production,
backup, FACT, Gate, restore-writer, trigger, or deployment access/mutation.
Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized.
Production restore remains **NOT READY**.
