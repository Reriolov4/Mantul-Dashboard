# MANTUL STOCK / PAGE 4 DELIVERY JOURNAL

Updated: 2026-12-16
Branch: `perf/page2-single-pass`

## Verified source state
- Sales refresh Nov-Dec 2026 passed `POST_REFRESH_VERIFIED`; do not rerun the sales rebuild for this task.
- Stock read-only audit passed with six configured sources and zero source read/parse errors.
- Latest Stock Drive source rows parsed: EPM 241, GMP BAC 30, GMP LGS 20, GMP LSE 164, DB MBO 21, DB BAC 1 (total 477).
- EPM report date parsed as 2026-12-15. GMP/DB report dates are not parsed; report date is informational only and must not block import.
- Existing `DRIVE_IMPORT_STOCK_STAGING` contains 490 rows in one older batch, metadata around 2026-12-01. It does not represent the latest source snapshot.
- EPM parsed units: goodStock 383700, BDP 95605. GMP/DB expose closingStock with source-specific UOM.
- Unknown SKU diagnostics: EPM 5, GMP BAC 1, GMP LGS 0, GMP LSE 87, DB MBO 0, DB BAC 0. Unknown rows require classification; do not automatically add them to KCH SKU metrics.
- EPM UOM is blank by parser design; DB UOM is blank in current parser output. Do not calculate cross-source DOI/PO until UOM conversions are established.
- No blank item codes, duplicate entity+SKU rows, or negative quantities were found in the audit.

## Code facts confirmed
- `DriveSourceImporterStock.gs` parses stock and exposes read-only audit only.
- `DriveSourceImporterLedger.gs` has sales staging/publish functions; no stock publisher or writer for `DRIVE_IMPORT_STOCK_STAGING` was found.
- `Page4Service.gs` currently aggregates sales VALUE by SKU; it does not read Stock staging or calculate Stock/BDP/DOI/DOI Akhir/Saran PO.
- `.github/workflows/deploy-apps-script.yml` validates .gs syntax, runs the Drive importer contract tests, then runs `clasp push --force`. It does not create/update a Web App deployment version.

## Non-negotiable safety boundaries
- Do not modify Page 1 or Page 2 business logic/layout.
- Do not rerun the already-verified Nov-Dec sales rebuild.
- Do not write to RAW_DATA_SALES, P1_FACT, P2_EVENT_INDEX, P2_OUTLET_FACT, or P34_EVENT_FACT for stock work.
- Do not delete the existing Stock staging until a replacement batch has been parsed, reconciled, and validated.
- Treat source report dates as informational. Capture importer timestamp and Drive modifiedTime automatically.
- Keep Good Stock, BDP, and Closing Stock as separate typed measures until the business UOM and BDP definitions are verified.
- Do not sum quantities across different UOMs.
- Unknown/non-KCH SKU rows must be reported and excluded from KCH SKU calculations unless explicitly mapped.

## Next implementation sequence
1. Add a dedicated, locked Stock snapshot staging publisher. It must read all six configured sources, validate source file revisions before/after read, create a unique batch ID, persist row signatures/source file metadata, and replace only the Stock staging dataset atomically/with rollback protection. First provide a dry-run preview and reconciliation; no sheet writes until preview passes.
2. Audit staging headers, row counts by source, source hashes, and duplicate entity+SKU keys after publication.
3. Inspect actual UOM definitions and product-level conversion factors for EPM, GMP, and DB. Determine whether EPM Good Stock and BDP are in sales unit, base unit, or carton; do not infer from labels alone.
4. Add Page 4 stock read model scoped to existing SO/SOO rules and distributor mappings, without touching Page 1/2.
5. Validate 6-month average sales quantity, available stock, BDP, DOI, ending DOI, and suggested PO (threshold <30 days, target 50 days) with hand-calculated SKU samples.
6. Run Page 3/Page 4 regression tests.
7. Verify the existing Web App deployment ID and add a separate controlled deployment step; `clasp push` alone is source sync, not Web App deployment.
8. Deploy only after all gates pass and verify the live Web App URL.

## Latest audit evidence
- Read-only audit result timestamp: 2026-12-16T04:35:26.746Z.
- Audit status: ok=true, sourceCount=6, elapsedMs=55781.
- Staging status: 490 rows, 1 batch, bySource STOCK_EPM 250 / STOCK_GMP_BAC 35 / STOCK_GMP_LGS 19 / STOCK_GMP_LSE 164 / STOCK_DB_MBO 21 / STOCK_DB_BAC 1.


## 2026-12-16 — Read-only Stock snapshot preflight added
- Added `previewMantulStockSnapshotReadOnly()` to `DriveSourceImporterStock.gs`.
- The function reads the six configured Stock sources, parses using the existing source parsers, and re-reads Drive metadata immediately after each source read.
- It fails the preview if a source revision changes during the read or any source cannot be parsed.
- It reports parsed rows, separate Good Stock / BDP / Closing Stock totals, UOM distribution, blank codes, duplicate entity+SKU rows, negative quantities, and unknown SKU rows.
- It captures `importedAt` and source `modifiedTime`; report dates are not required.
- It is explicitly read-only: no staging write, no replacement, no deletion, and no sales/FACT mutation.
- Commits: `56a4793` (initial preflight), `097ad4b` (avoid rebuilding SKU master for every row).
- Next operator action: run `previewMantulStockSnapshotReadOnly()` in Apps Script and share the compact log. Only after that evidence is reviewed should a controlled staging publisher be implemented/enabled.
- Important limitation: the preflight is not yet a staging publisher, and Page 4 is not yet consuming the latest Stock snapshot. No Web App deployment has been performed.


## 2026-12-16 — Stock snapshot replacement policy confirmed by owner
- Owner clarified that Stock is a moving balance, not transaction history: whenever the current six-source Stock update is accepted, only the newest complete snapshot is active.
- Stock snapshots must never be appended/aggregated with older balances. Old snapshots must not feed Page 4, DOI, or Suggested PO after activation of a newer snapshot.
- Publication design: immutable batch sheet per snapshot plus one active-snapshot pointer. Write and read-back verify the complete new batch first; only then switch the active pointer. This prevents Page 4 from seeing a half-written snapshot. Prior batch may remain archived for audit/recovery, but is inactive and never included in calculations.
- If any required source is unreadable, unstable, empty unexpectedly, or fails structural validation, do not switch the pointer; keep the last active snapshot intact.
- Unknown SKU and missing UOM are data-quality warnings, not a reason to blend old and new balances. Unknown/non-KCH rows remain excluded from KCH calculations until explicitly mapped. Quantities with unknown/incompatible UOM remain visible as source values but are not converted or combined.
- Exception report run at 2026-12-16T05:42:47Z: 6/6 sources parsed, 477 rows, stable revisions, no source errors; 93 unknown SKU rows; 263 blank UOM rows (EPM 241, DB MBO 21, DB BAC 1). GMP LSE contributes 87 unknown SKU rows. Execution log truncated because full detail payload is large; report remains read-only.
- GitHub Actions #1629 / run 49728433786 completed SUCCESS: Apps Script syntax validation, Drive importer contract tests, and exact source push step all SUCCESS. Source push is not Web App deployment.
- Latest exception-report source/test commits: e2d4292 and 5005239.
- Next implementation: create locked Stock snapshot publisher using immutable per-batch sheet + verified active pointer, with a dry-run/validation summary first. Do not append balances to the older 490-row DRIVE_IMPORT_STOCK_STAGING; do not let that legacy staging sheet drive Page 4.


## 2026-12-16 — Latest-only Stock snapshot publisher implemented
- Added pure validation contract mantulStockSnapshotValidate_(): requires the complete six-source set, stable revisions, non-empty source rows, nonblank item codes, unique entity+SKU keys, and nonnegative quantities. Unknown SKU and missing UOM are warnings and remain explicitly reported.
- Added publishMantulLatestStockSnapshot(): takes ScriptLock, rereads all six Drive sources, checks each source revision before/after read and again before publication, writes a new immutable STOCK_SNAP_<batch> sheet, verifies the complete written range by exact signature read-back, then switches Script Property MANTUL_STOCK_ACTIVE_SNAPSHOT as the sole active pointer.
- Previous snapshot sheets are retained as inactive archives; they are never appended to the new snapshot and must not be read by Page 4. A failed write/read-back does not switch the pointer. No old sheet is deleted.
- Source row provenance is local to each source workbook. Stock values remain typed separately (Good Stock, BDP, Closing Stock); UOM fields are preserved without invented conversions.
- Added contract tests for complete source set, unstable source, missing UOM warning, duplicate entity+SKU blocking, and unknown SKU warning.
- GitHub Actions #1633 / run 49728967631 completed SUCCESS: syntax validation, Drive importer contract tests, and exact source push step SUCCESS. Latest source commit 6387a17; test commit e7295a8. Source push is not Web App deployment.
- Publisher has not been executed against the production spreadsheet. Operator must refresh Apps Script Editor and run publishMantulLatestStockSnapshot() once after confirming the latest six-source preview. Then verify the returned PUBLISHED_ACTIVE_SNAPSHOT, 477 expected rows, and active pointer before Page 4 is connected.

## 2026-12-16 — First latest-only Stock snapshot published
- Operator ran `publishMantulLatestStockSnapshot()` successfully.
- Created active snapshot sheet: `STOCK_SNAP_STK_20261216_130055_b2dc926f`.
- Published data rows: 477 (478 rows including header), matching the six-source preflight and exception report.
- Execution completed without error. The sheet retained the `STOCK_SNAP_` name (not renamed to `STOCK_FAILED_`); publisher control flow only returns after exact read-back signature verification and active-pointer confirmation. Therefore this batch is the active snapshot referenced by `MANTUL_STOCK_ACTIVE_SNAPSHOT`.
- The Apps Script execution log is blank because the publisher returns its result object but does not call `Logger.log()`; this is not an indication of a failed publish.
- Legacy `DRIVE_IMPORT_STOCK_STAGING` and prior snapshot sheets remain inactive and must not be read by Page 4.
- Page 4 is not yet connected to Stock. Current `Page4Service.gs` still aggregates Sales VALUE only.
- Remaining safety gate: resolve valid unit definitions/conversion factors before computing cross-source quantity averages, DOI, DOI Akhir, or Saran PO. Preserve Good Stock, BDP, and Closing Stock as distinct measures; unknown SKU and blank/incompatible UOM remain excluded from normalized KCH metrics.
- No Web App deployment has been performed; source push is not deployment.

## 2026-12-16 — Page 4 Stock Monitoring integration, dashboard read admission, and cleanup

### Verified production data state
- Sales Nov-Dec 2026 refresh was already recorded as `POST_REFRESH_VERIFIED`. Do not rerun the sales rebuild for the dashboard read issue.
- Active Stock snapshot remains `STOCK_SNAP_STK_20261216_130055_b2dc926f`, with 477 data rows (478 including header), six sources, 384 mapped rows, and 93 unknown SKU rows.
- Source counts reconcile to 477: EPM 241, GMP BAC 30, GMP LGS 20, GMP LSE 164, DB MBO 21, DB BAC 1.
- The earlier readback mismatch on a failed Stock attempt was caused by blank-cell normalization. The fix is in `416a436` with regression test `07edeb7`; failed writes are renamed to `STOCK_FAILED_*` and do not switch the active pointer.
- The active snapshot diagnostic completed read-only and confirmed the active pointer, row count, source distribution, mapping, unknown rows, zero values, and blanks. No import or rebuild is required.

### Page 4 Stock integration
- `Page4StockService.gs` reads only the active snapshot pointer `MANTUL_STOCK_ACTIVE_SNAPSHOT`; it does not scan old snapshots or join Stock quantities to Sales.
- Page 4 Stock UI and service were added/wired in commits `4566d97`, `e0809af`, and `5cf6712`.
- Stock panel independent loading and the read-only diagnostic were added in `67eb8bf` and `0eaf1f7`.
- Source-push workflows for these commits completed successfully. This does not create a new Web App deployment version.

### Root cause of Sales panels not loading
- The production gate remained `MAINTENANCE_READY`, with zero active leases/import sessions and no begin failure.
- Before the read-admission patch, the gate admitted only `READ_PAGE4_STOCK_MONITORING` in that phase. Page 2, Page 3, and Page 4 Sales RPCs were rejected before their read services ran. This was an admission problem, not evidence that the verified Sales read models needed rebuilding.
- Commit `aa8d5bd` adds an explicit allowlist for read-only Page 2/3/4 RPCs while the gate is `MAINTENANCE_READY`. Concurrent read leases are allowed; any non-read lease, import session, build session, or unresolved begin failure still blocks the read path. The patch does not transition the gate to `OPEN` and does not admit imports or writes.
- GitHub Actions run `49833591926` completed SUCCESS: Apps Script syntax validation, Drive importer contract tests, and `clasp push --force` all succeeded. The workflow checked out commit `aa8d5bd9d10638bc957cf8685011ae9b65fb216c`.

### One-time sheet cleanup
- Commit `d10b99b` adds `cleanupMantulObsoleteStockSheets()`.
- It validates that the active snapshot pointer resolves to a `STOCK_SNAP_*` sheet, that its data row count matches the pointer, and that the required schema is present before deleting anything.
- It deletes only `STOCK_FAILED_*` remnants and the obsolete `DRIVE_IMPORT_STOCK_STAGING` sheet. It preserves the active snapshot and all successful historical `STOCK_SNAP_*` archives.
- The cleanup function has not yet been run against the production spreadsheet. It must be run once from Apps Script after the source push containing commit `d10b99b` succeeds. No other sheets are in its deletion allowlist.

### Maintenance boundaries / next operational state
- Do not rerun the Nov-Dec Sales refresh, Stock source import, or Stock snapshot publisher.
- Do not delete successful `STOCK_SNAP_*` archives, RAW_DATA_SALES, P1, INDEX, or FACT sheets.
- Do not manually change gate Script Properties or force the phase to OPEN.
- The existing GitHub workflow performs source push only. A new versioned Web App deployment remains a separate step if the live `/exec` URL is still on an older deployment.
- Diagnostic and contract-test functions are retained; they are operational evidence and regression protection, not duplicate production read paths.


## 2026-12-17 — Page 4 Stock master join and carton display
- Updated `Page4StockService.gs` to join the active snapshot to Sheet SKU by exact `ITEM_CODE`, using SKU master `UOM` and `HARGA`; the last duplicate master key wins.
- Good Stock, BDP, and Closing Stock are converted row-by-row to cartons using source quantity / SKU master UOM. Null/blank source quantities remain null; invalid/zero UOM is not converted; no raw quantities are summed across UOMs.
- The payload now exposes carton measures, HARGA, Value Stock (Closing Stock Karton × HARGA), inactive SKU marker for HARGA=0, and invalid-UOM counts. Unknown/unmapped rows remain visible but are not converted.
- Updated Stock Monitoring UI to the agreed seven visible columns: Subdist, Kode Item, Nama SKU, Good Stock (Karton), BDP (Karton), Closing Stock (Karton), Value Stock. Source and mapping filters remain available.
- Corrected Page 4 sales master lookup key from description aliases to exact `ITEM_CODE`.
- Commits: `6828075` (stock/master carton integration), `6731be3` (stock UI), `bab304c` (table headers), `91495a6` (Page 4 ITEM_CODE master key), `4ca3a7a` (numeric guards).
- Syntax checks passed for `Page4StockService.gs`, `Page4Service.gs`, `Page4Scripts.html`, and `Page4.html` using V8 compilation.
- Not yet verified against live Apps Script execution or representative production SKU rows. DOI/DOI Akhir/Saran PO and the Page 2/3/4 <5-second read target remain outstanding; do not describe those as complete. The owner’s latest DOI basis is Value Stock / average six-month sales VALUE × 30, and the PO target is 45 days; use these in the next integration step. Sales rebuild and Stock snapshot import were not rerun.

- Additional isolated service test executed against mocked Apps Script sheets: 7/7 assertions passed (carton conversion for Good Stock/BDP/Closing Stock, Value Stock, blank remains null, zero remains zero even with invalid UOM, unmapped SKU excluded from conversion). This is a code-level contract test, not a production spreadsheet validation.

- Follow-up commit `d69bb98` preserves a true zero source quantity as zero even when the SKU UOM is missing/invalid; the isolated 7/7 contract test was rerun after this guard and passed.


## 2026-12-17 — Page 4 matrix integration and read-path tuning
- Supersedes the earlier note that DOI/DOI Akhir/Saran PO were still unwired: the Page 4 SO and SOO matrices now receive active snapshot stock joined by SKU `ITEM_CODE`. The same SKU stock balance is used in both matrices; sales averages and derived DOI/PO remain mode-specific.
- Matrix columns added: Good Stock (Karton), BDP (Karton), Closing Stock (Karton), Value Stock, DOI, DOI Akhir, and Saran PO (Karton). Value Stock = Closing Stock (Karton) × SKU HARGA. DOI = Value Stock / AVG 6M (VAL) × 30. DOI Akhir = (Good Stock + BDP) × SKU HARGA / AVG 6M (VAL) × 30. Saran PO = max(0, ceil(((AVG 6M (VAL) / 30) × 45 − (Good Stock + BDP) × SKU HARGA) / SKU HARGA)).
- DOI color bands are applied at rounded two-decimal boundaries: <=15 dark green; >15 and <30 light green; 30–50 inclusive orange; >50 dark red.
- Stock data is aggregated by ITEM_CODE only after each source row is converted to Karton. If any mapped source row has invalid UOM, missing quantity, or non-positive HARGA, the matrix suppresses derived stock/DOI/PO for that SKU rather than showing an incomplete total. Unknown SKU remains visible in Stock Monitoring but is excluded from sales matrix stock calculations.
- Page 3 P34 fact reader now transfers only 15 required columns instead of all 19, and reuses the same database handle for read-index resolution. Page 2, Page 3, and Page 4 read-index resolution also reuses an already-open database handle to avoid repeated spreadsheet opens. Page 2 still has a full FACT scan on cold filtered requests; the <5-second goal is not yet proven.
- Isolated checks passed: Page 4 stock contract 7/7; DOI=60, DOI Akhir=15, Saran PO=10 for a controlled fixture; same stock in SO/SOO; DOI thresholds 15/20/30/50/51; Page 3 selected-column adapter preserved all fields it consumes. Syntax compilation passed for Code.gs, Page2Service.gs, Page3Service.gs, Page4Service.gs, Page4StockService.gs, Page4Scripts.html, and Page4.html.
- GitHub Actions run #1696 (head `8dd8a25`) completed SUCCESS, including Apps Script syntax validation, importer contract tests, and `clasp push --force`. This confirms source push, not Web App deployment or live production spreadsheet parity. Do not rerun Sales refresh or Stock import.
- Remaining release-critical work: run the live Page 4 stock/DOI read against representative production SKU rows; measure cold and warm Page 2/3/4 timings and numeric parity. Web App deployment remains a separate manual deployment step.

- Final stock display correction: `Nama SKU` now prioritizes `PRODUCT_DESC` from Sheet SKU; source snapshot `ITEM_NAME` is only a fallback. Isolated test confirms master description wins. GitHub Actions #1699 succeeded on `f5230f4`; all 26 Apps Script files were pushed with `clasp push --force` after syntax and 296 importer contract tests passed.


## 2026-12-17 — Corrected Page 4 stock quantity contract (owner clarification)
- Active source remains the single latest snapshot `STOCK_SNAP_STK_20261216_130055_b2dc926f`; no snapshot refresh/import was run.
- Good Stock QTY is now defined as source `GOOD_STOCK + CLOSING_STOCK` (the source's Goodstock + Stock Closing fields). The two source quantities are added before presentation.
- BDP remains source BDP QTY. For GMP and DB source/entity rows, BDP is explicitly zero.
- Stock QTY = Good Stock QTY + BDP QTY.
- Stock in Carton = Stock QTY / SKU Master UOM, using exact ITEM_CODE lookup.
- Value Stock = Stock QTY × SKU Master HARGA (not carton quantity × HARGA).
- Stock Monitoring table now displays Good Stock (QTY), BDP (QTY), Stock (QTY), Stock in Carton, and Value Stock.
- Both SO and SOO matrices now display the same five stock measures joined by SKU ITEM_CODE. DOI uses Good Stock value; DOI Akhir and 45-day PO coverage use total Stock value (Good Stock + BDP). SO/SOO sales averages remain mode-specific.
- Null source quantities remain null where required; GMP/DB BDP is an explicit numeric zero. No Sales/Stock import, RAW/P1/INDEX/FACT mutation, or Web App deployment was performed.
- Source commits: `07b86fe` (stock calculation), `d44992a` (matrix join), `ea5edd2` (table labels), `692b69b` (render), `7dfdb85` (diagnostic preservation), `7bac4fa` and `827bd3e` (final rendering and DOI display alignment). Workflow run 1703 passed; final source-sync run 1708 is queued/pending at note time. Do not call the final source push successful until run 1708 completes.
- Live Apps Script row-level parity and runtime timing are still pending. The correction addresses stock measure semantics; it does not by itself prove the slow Page 4 fact-read path is optimized or below the 5-second target.

## 2026-12-17 — Value Stock formula and Page 4 table presentation correction
- Source correction committed on perf/page2-single-pass: Page4StockService.gs now calculates Value Stock and Good Stock Value from carton quantities (QTY / UOM × HARGA). The prior QTY × HARGA expression was incorrect when HARGA is per carton.
- Good Stock QTY still equals GOOD_STOCK + CLOSING_STOCK, but both parts must be nonblank; partial/missing source pairs remain null. GMP/DB BDP remains an explicit 0.
- Page4Service.gs now calculates PO against available Stock Carton (Good Stock + BDP) and converts the 45-day value target to cartons before rounding up. DOI uses Good Stock Value; DOI Akhir uses total Stock Value.
- Page4.html received a focused style pass for cleaner table headers, spacing, zebra rows, hover states, and numeric readability. SO/SOO logic and filters were not intentionally changed.
- Added scripts/test-page4-stock-value.js and a workflow step ahead of clasp push --force. Expected fixture: QTY 360 / UOM 12 × HARGA 1,000 = Rp30,000; 45-day target fixture returns 20 cartons PO.
- Safety: no import, refresh, RAW/P1/INDEX/FACT mutation, cleanup, or Web App deployment. Source push and live production validation must be confirmed from the resulting Actions run and user-side deployment.
## 2026-12-17 — Page 4 Stock Monitoring order + Matrix accordion fix
- Front-end Stock Monitoring sort now uses the owner's exact sequence: EPM BAC → EPM LSE → GMP BAC → GMP LSE → GMP LGS → DB MBO → DB BAC. Item code is the secondary sort key. Visual separator marks the start of each subdist group.
- Confirmed the two matrix tables share `p4RenderOne` / `p4StockCells`, so the eight stock fields are rendered consistently for SO and SOO: Good Stock QTY, BDP QTY, Stock QTY, Stock in Carton, Value Stock, DOI, DOI Akhir, and Saran PO (Karton). Sales averages remain matrix-specific.
- Corrected accordion placement by removing `insertBefore` relocation. Expanded SKU detail rows remain in their original generated position immediately after the Brand row, rather than being moved to the bottom before SBU total.
- Removed fixed-height and max-height constraints for expanded matrices. Matrix height grows naturally with expanded SKU detail rows; both SO and SOO tables remain independently scrollable horizontally.
- Added UI regression assertions to `scripts/test-page4-stock-value.js`. Validation workflow is triggered by the commits; check the run before treating the source push as complete. No import, refresh, or RAW/P1/INDEX/FACT writes.
## 2026-12-17 — Restore Page 4 Good Stock sum and Matrix partial stock rendering
- Corrected the stock balance interpretation: the visible label remains `Good Stock`, while the balance is the sum of snapshot lookups `GOOD_STOCK + CLOSING_STOCK`. Blank component cells contribute zero, matching spreadsheet `SUM` behavior; the two source fields remain independently retained in the returned row payload for auditability.
- Corrected Matrix stock rendering so one SKU with an unavailable conversion/price no longer blanks all eight stock measures for its entire Brand subtotal. QTY, carton, value/DOI, and PO cells now render independently according to the completeness of their own required fields. Unavailable measures remain `—`; they are not coerced to zero.
- Added three regression checks for the blank-safe Good Stock sum and independent Matrix readiness gates (19 assertions total).
- GitHub Actions #1728 completed SUCCESS, including syntax validation, importer contracts, Page 4 stock/PO tests, and `clasp push --force` to Apps Script. This is source push only; user must manually deploy the Web App and verify the live page. No import, refresh, or RAW/P1/INDEX/FACT mutation was performed.

## 2026-12-17 — Correct SKU unit-price valuation and Saran PO carton-price conversion
- Confirmed working business interpretation for this correction: SKU Master HARGA is price per unit; UOM is units per carton. Therefore Stock Value = Stock QTY × unit HARGA (equivalent to Stock Carton × (UOM × unit HARGA)). Good Stock Value uses Good Stock QTY × unit HARGA. Stock in Carton remains Stock QTY ÷ UOM.
- Saran PO now converts unit price to carton price (`UOM × HARGA`) before converting the 45-day sales-value target to cartons and subtracting available Stock Carton. The PO calculation no longer depends on the value-stock readiness flag; it depends on valid AVG 6M, carton price, and available stock cartons.
- Regression tests updated to validate unit-price valuation and carton-price PO. GitHub Actions #1734 completed SUCCESS: 19/19 Page 4 assertions, syntax checks, importer contracts, and `clasp push --force` succeeded.
- No data import, refresh, or RAW/P1/INDEX/FACT mutation. Web App deployment and live Saran PO verification remain the user's manual step.
