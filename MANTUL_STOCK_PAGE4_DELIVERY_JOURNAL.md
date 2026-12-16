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
