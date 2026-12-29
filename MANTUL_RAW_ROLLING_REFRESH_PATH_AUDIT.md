# RAW Daily / Rolling Two-Month Refresh — Execution Path Audit

Date: 2026-12-29
Branch: `perf/page2-single-pass`
Scope: Diagnose and simplify the daily refresh path for replacement of the latest two months in `RAW_DATA_SALES`. Source audit plus focused refresh-path simplification; no production spreadsheet data was changed.

## 1. User-facing upload route currently in source

`Scripts.html` monthly workbook import flow:

1. Browser reads workbook sheets into `p1Matrix` and `rawMatrix`.
2. Operator selects exactly one period (`YYYY-MM`).
3. Browser filters both P1 and RAW rows for that month.
4. It requires non-empty period rows in both `P1_FACT` and `RAW_DATA_SALES`, and requires P1 actual value.
5. It calls `beginMonthlyDataImport({year, month, p1Total, rawTotal, filename})`.
6. It sends P1 + RAW chunks of 500 rows via `appendMonthlyDataImportChunk`.
7. It calls `finishMonthlyDataImport`.
8. After import commit, it calls `refreshMantulDashboard()`.
9. It reloads Page 1 only after refresh reports COMPLETE.

Implication: this browser route is a one-month P1+RAW importer, not a RAW-only rolling two-month publisher. If the intended daily workflow is now “replace latest two months in RAW only; P1 stays untouched”, this UI/import contract needs to be separated from the new workflow.

## 2. Normal refresh dispatch

`refreshMantulDashboard()`
→ `mantulGateRunWithLease_('REFRESH_DASHBOARD', ...)`
→ `refreshMantulDashboardCore_()`
→ `mantulHasMonthlyRefreshBase_()`
  - base missing: `mantulStartOrResumeBootstrap_()` → `mantulRefreshContinueBootstrap_()` → `mantulContinueDashboardBuildCore_()`
  - base ready: `mantulRollingRefreshCore_()`

**Applied:** commit `31b80a1aec1dcd7784c2b8b8f04708f394acc8d7` removed the automatic full RAW/P1 database validation call from the daily refresh dispatcher and stopped treating any leftover Bootstrap checkpoint as an unconditional reason to start/resume a full rebuild. A ready published base now goes to rolling refresh. `mantulV2ValidateLiveDatabase_()` remains available as a manual diagnostic through `validateMantulDashboardSources()`; it is no longer on the routine refresh path.

### High-priority routing defect

The previous dispatch treated *any* bootstrap checkpoint as a reason to enter the resumable full bootstrap path, even if the published read index and both facts were already COMPLETE. That routing defect has been addressed by preferring the rolling path whenever the published base is ready. Bootstrap remains the initial/recovery path when the required base is missing.

This is consistent with the prior recorded production timeout:
`mantulBootstrapNewSheet_ → mantulBootstrapFactInit_ → mantulBootstrapP34Step_ → mantulContinueDashboardBuildCore_`
with Spreadsheet service timeout while opening the production spreadsheet during P34 initialization, while the recorded read-index/P2/P34 statuses were COMPLETE. That historical evidence strongly suggests a stale/orphan bootstrap checkpoint can divert a normal refresh into unnecessary bootstrap work. The exact log from the latest morning failure has not been supplied in this audit, so the same cause is not yet proven for that specific attempt.

## 3. Intended rolling path

`mantulRollingRefreshCore_()`:

1. Acquires script lock.
2. Opens database and locates RAW, P2 index, P2 fact, P34 fact.
3. Validates RAW header.
4. `mantulRollingSourceTail_()` determines latest and previous month and reads the two-month A:Y tail; calculates row/value/carton totals and SHA-256.
5. `mantulRollingFindTail_()` scans each derived sheet's A:B period columns and finds the replaceable tail.
6. Builds P2 groups from RAW via `page2Read_()`.
7. Builds P34 rows and groups from RAW via `mantulRollingP34Rows_()` / `mantulRollingGroupP34_()`.
8. Reconciles source-to-grouped counts/value/carton.
9. Saves old tail rows and Script Properties for rollback.
10. Replaces latest two months in P2_EVENT_INDEX, P2_OUTLET_FACT, P34_EVENT_FACT.
11. Flushes and reads all three new tails back; checks hash and metrics.
12. Writes readiness/tail metadata.
13. Calls `cacheDashboardData_()`.
14. Returns COMPLETE; caller updates refresh timestamps.

P1_FACT is not written by this rolling function.

## 4. Confirmed performance hotspots in rolling code

- Resolved: `refreshMantulDashboardCore_()` no longer calls `mantulV2ValidateLiveDatabase_()` on every daily refresh. The manual diagnostic remains callable when explicitly needed.
- `mantulRollingSourceTail_()` calls `mantulRawLastDataRow_()` again and reads the full RAW A:B range to discover the final periods.
- After writing, the Script Properties object calls `mantulRawLastDataRow_(raw)` repeatedly for source row count and last row, causing repeated full YEAR-column reads.
- `mantulRollingFindTail_()` reads A:B from every row of each of the three derived sheets to locate the two target periods. This repeats a full scan for P2_EVENT_INDEX, P2_OUTLET_FACT, and P34_EVENT_FACT.
- `cacheDashboardData_()` is called synchronously after writes and readback verification. Its implementation must be traced before deciding whether it causes a large full-data read or additional expensive cache warming. Because it is inside the transaction try/catch, a cache-warm timeout can trigger rollback even after the facts themselves have been written and verified.
- Lock acquisition and initial database/sheet lookup occur before the rolling function's main try/finally. Move all post-lock operations under the protected try/finally in the eventual repair.

**Applied in `RollingTwoMonthRefresh.gs` commits `1db1418374fe8d4c9878d428b78cb57331542d78` and `5c8ceb0205acc0be43a2e6c392db4caaff01d5d2`:** the three derived-sheet period lookups now walk backward from the last row in 4,000-row blocks and read only the latest target tail instead of reading every historical A:B row. The RAW last-row boundary is computed once by `mantulRollingSourceTail_()` and reused for all metadata writes; five repeated full YEAR-column scans were removed. The synchronous cache call only invalidates Page 1 cache keys (it does not rebuild dashboard data), so it remains a small cache invalidation step.

## 5. Page 2 / Page 3 are separate read paths

- Page 2 reads `P2_OUTLET_FACT` when its readiness metadata is valid; otherwise its source adapter can read `P2_EVENT_INDEX` / RAW depending on route. Page 2 UI calls `getPage2InitialPayload()`, `getPage2DashboardData()`, and the separate customer carton trend call.
- Page 3's `page34ReadEventIndex_()` reads `P34_EVENT_FACT` when `page34FactReady_()` passes, otherwise falls back to `page34ReadRawIndex_()` over `P2_EVENT_INDEX`. Page 3 UI calls `getPage3InitialPayload()` and `getPage3OutletData()`.
- The recently repaired projection omissions in Page 2/3 affect customer identity and row dimensions. They do not explain a timeout during the RAW import/refresh pipeline.

## 6. Repair order recommended

P0 — Confirm which branch ran in the latest failed execution:
- Obtain exact execution function, full error, stack trace, timestamp, and elapsed time.
- Inspect bootstrap checkpoint phase + source identity + active build session + trigger state read-only.
- Do not clear a checkpoint or start a rebuild until it is reconciled with published facts.

P1 — Fix refresh dispatch:
- Route to rolling refresh when current INDEX/P2/P34 published facts and metadata are complete/current, even if an obsolete checkpoint exists.
- Only resume bootstrap when a checkpoint is demonstrably active and consistent with its source revision and staging artifacts.
- Fail closed with a diagnostic state for inconsistent checkpoint rather than silently launching full bootstrap.

P2 — Reduce rolling path I/O:
- Pass a single validated RAW boundary/lastRow through the refresh.
- Avoid reading full A:B columns of all three fact sheets when tail metadata is trustworthy.
- Remove repeated `mantulRawLastDataRow_()` calls.
- Inspect and decouple `cacheDashboardData_()` from the critical publish transaction.
- Instrument stage-level timings and rows/cells read/written.

P3 — Separate the intended daily RAW-only flow from the legacy monthly P1+RAW import UI:
- Keep P1_FACT untouched in the daily RAW-only workflow.
- Support replacing the latest two months as one operation, with source validation, snapshot/rollback, and source-to-output reconciliation.
- Never automatically fall back to a 130k-row bootstrap from a foreground daily refresh.

P4 — Regression and production verification:
- Test source period replacement, month boundary, changed prior-month totals, row count shrink/growth, rollback, duplicate execution, and timeout recovery.
- Verify Page 2 and Page 3 after the refresh without rebuilding P1.

## 7. Safety / evidence boundaries

- Source code was inspected in GitHub. Changes are committed to `Code.gs` (`31b80a1aec1dcd7784c2b8b8f04708f394acc8d7`) and `RollingTwoMonthRefresh.gs` (`1db1418374fe8d4c9878d428b78cb57331542d78`, followed by boundary correction `5c8ceb0205acc0be43a2e6c392db4caaff01d5d2`).
- No spreadsheet rows, formulas, Script Properties, caches, triggers, or deployments were changed by these source edits.
- The Actions run for the latest code commit is queued at the time of this journal update. Do not use production refresh until the run passes and clasp push is confirmed. Web App deployment remains a separate step.
- The current morning timeout's exact stack trace is still needed to prove which route failed; the historical P34 bootstrap timeout is strong corroborating evidence, not a substitute for the latest log.


## 8. Simplified daily refresh dispatch — 2026-12-29

**Applied in commit `4d09c21c488a8cd86df8ada27fdcc9b3cacb4878` (`Code.gs`):**

- The normal Refresh button now calls `mantulRollingRefreshCore_()` directly.
- It no longer checks `mantulHasMonthlyRefreshBase_()` and no longer launches a full Bootstrap automatically when metadata/base checks fail.
- It does not run the broad `mantulV2ValidateLiveDatabase_()` scan on the daily path.
- It still updates the normal refresh timestamps after a successful rolling refresh and preserves the existing error/timestamp handling.
- The explicit Bootstrap entry points remain in the code for deliberate initial build/recovery; they are not deleted because they may still be needed for manual recovery.

**Important limitation:** this source change assumes the existing three published derived sheets are already built and usable. If one is missing or its tail layout is inconsistent, the rolling function will stop with an error rather than silently launching a full historical rebuild. This is intentional: a daily Refresh click must not unexpectedly start a 130k-row rebuild.

**Verification:** GitHub accepted the `Code.gs` update and returned commit `4d09c21c488a8cd86df8ada27fdcc9b3cacb4878`. The commit workflow lookup returned no workflow runs, so Actions/clasp synchronization and Web App deployment are NOT yet verified. No production spreadsheet data or Apps Script runtime was changed by this source commit.


## 9. Sync + Page 2 / Page 3 source-read verification — 2026-12-29

**GitHub Actions / clasp synchronization evidence:**
- Commit `4d09c21c488a8cd86df8ada27fdcc9b3cacb4878`: workflow run #1817 completed with conclusion `success`. The `Validate Apps Script syntax`, `Validate embedded browser JavaScript`, `Test three-page architecture contract`, and `Push source to Apps Script` steps all completed successfully.
- Journal commit `9970c4faf9b36aed9e3d9f638fc7f1c50438b59f`: workflow run #1818 completed with conclusion `success`; the same validation and clasp-push steps completed successfully.

**Read-path source inspection:**
- Page 2 resolves `P2_OUTLET_FACT` only when its COMPLETE/source-row metadata and expected headers match the current `P2_EVENT_INDEX`; otherwise it reads the ready `P2_EVENT_INDEX`. The row projection includes customer code (RAW/index column N), and the P2 fact adapter preserves customer code and salesman/team fields.
- Page 3 resolves `P34_EVENT_FACT` only when its COMPLETE/source-row metadata and expected headers match the current index; otherwise it falls back to the ready `P2_EVENT_INDEX`. The fact projection includes customer code (D), salesman (M), team (N), value/carton, and source-row count. The Page 3 read diagnostic remains available as `testPage3ReadProjectionDiagnostics()`.
- The three-page architecture contract passed in both Actions runs. The two Pages are therefore source-wired and the latest code is synchronized to the Apps Script project.

**Boundary of evidence:** these runs validate source syntax/contracts and complete `clasp push`; they do not execute the read functions against the live production spreadsheet and do not create a new Web App deployment. Live Page 2/Page 3 payload diagnostics and the deployed Web App version remain to be confirmed in Apps Script / the deployed URL. No production sheet data was modified by this verification.


## 10. Exact orphan Bootstrap / timed-out rolling lease recovery — 2026-12-29

**Source correction:**
- The live Apps Script execution log referenced `jalankanRecoveryBootstrapMantul`, but that wrapper is absent from the controlled GitHub branch. The controlled source retains one explicit recovery entry point, `recoverMantulOrphanBootstrapCheckpoint(confirmation)`; the untracked wrapper is not reintroduced.
- The former recovery function could not handle the audited production state: it required zero leases and COMPLETE published statuses, while the read-only snapshot showed one timed-out rolling-refresh lease, an INDEX_VERIFY checkpoint at offset 35000 / sourceRows 137383, and all three published statuses BUILDING.
- The recovery guard is now pinned to the exact lease ID and timestamp in the 29 Dec 2026 12:29 WIB read-only snapshot. It requires that sole lease, its exact kind and timestamp, age over 30 minutes, no import sessions, gate phase OPEN, no Bootstrap trigger, no staging sheets, the exact checkpoint/session, BUILDING statuses, and matching 137383 source-row metadata. Any deviation fails closed.
- On success it deletes only that exact stale lease plus the orphan Bootstrap checkpoint/session/error properties. It does not edit RAW_DATA_SALES, P1_FACT, any published sheet rows, sheet structure, gate phase, or mark the three published statuses COMPLETE. The operator then uses the existing **Refresh 2 Month** workflow to republish from RAW.
- No production spreadsheet state is changed by this source commit. The GitHub Actions workflow performs syntax/architecture checks and `clasp push --force`; it synchronizes source only and does not execute recovery or deploy a new Web App version.
