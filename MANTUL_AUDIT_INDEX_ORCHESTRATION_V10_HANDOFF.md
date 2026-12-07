# Mantul Audit EVENT_ID Index — Full Lock and Workbook Metadata Review V10 Handoff

Date: 7 December 2026
Branch: `restore-runtime-stage1-isolated`
Scope: source and documentation only

## Verified checkpoint

Consolidated test commit: `e93941e42d2f15f6228d16f68b6f019f7177d04c`.
Workflow #562 / run `47831333176`: **SUCCESS**, including source push to
the isolated Apps Script test project.

Verified suites:
- Design contract: 79/79.
- Outer orchestration V1: 13/13.
- Locked-body V2: 15/15.
- Integrated append lifecycle V3: 29/29.
- Integrated read-only reconciliation V4: 14/14.
- Actual fake SpreadsheetApp preflight V10: 14/14.
- Config validation V8: 9/9.
- Adapter static checks: 8/8.

## V9 lock lifecycle review

Append and reconciliation both re-check `hasLock()` if `tryLock()` throws.
If ownership is confirmed, they attempt release and verify the final unlocked
state; they never enter the protected operation after a throwing acquisition.
Release handling verifies `hasLock() === false` even when `releaseLock()`
throws. If ownership remains true or verification throws, release is unknown
and append ACK is withheld.

New lifecycle tests include:
- `tryLock()` throws after acquiring: both entry points confirm ownership,
  release, and withhold ACK; no append dispatch or reconciliation write.
- `releaseLock()` throws after actual release: postcondition false confirms
  release; append ACK remains gated by exact two-sided readback.
- `hasLock()` acquisition verification throws during reconciliation: the
  already-acquired lock is released; result remains unacknowledged.
- Ledger `getLastRow()` throws after lock acquisition: append releases the
  lock and does not dispatch.

## V10 workbook metadata review

The actual preflight now has 14 fake SpreadsheetApp cases. Five added
metadata edge cases verify duplicate sheet IDs, duplicate tab titles,
nonpositive auxiliary grid dimensions, unsafe workbook grid cell totals, and
exceptions from `getSheets()`. Each fails closed before lock acquisition or
write dispatch.

Append V3: 29/29. Reconciliation V4: 14/14. Preflight V10: 14/14.

## Known intermediate CI sequencing note

Workflow #560 was an intermediate red run caused by the new ledger
`getLastRow()` exception case landing before the runner's expected count was
updated. The assertions were not the cause. Consolidated workflow #562 ran
the final runner counts and all suites passed. Workflows #555–#559 also
completed successfully, including V9 documentation and preflight V10.

## Hard boundaries

No adapter invocation in Apps Script runtime. No sink creation. No production,
backup, FACT, Gate, restore-writer, trigger, or deployment access/mutation.
No runtime permission request. Candidate A2a Phase 4 remains `FAIL_STOP`;
Phase 5/6 unauthorized. Production restore remains **NOT READY**.
