# MANTUL DRIVE SOURCE IMPORTER — WORK JOURNAL 8 DECEMBER 2026

## Work performed
1. Retrieved and reviewed the complete HANDOFF_MANTUL.md and JURNAL_PEKERJAAN_MANTUL.md from the isolated restore branch, plus the 8 Dec refocus/reconciliation notes and SOURCE_IMPORT_AUDIT.md.
2. Recovered the source folder ID from the older handoff and registered all ten fixed Drive file IDs supplied by the operator.
3. Inspected the uploaded DATA SALES DAN STOCK CLOSING NOVEMBER.zip, including DB Daily, GMP Daily, EPM Monthly TSV, all six Stock reports, and the 8 Dec sales database workbook's RAW A:Y, SKU, and MAPPING TEAM sheets.
4. Created isolated feature/drive-source-importer from perf/page2-single-pass.
5. Implemented four source modules:
   - DriveSourceImporter.gs
   - DriveSourceImporterSales.gs
   - DriveSourceImporterStock.gs
   - DriveSourceImporterRuntime.gs
6. Added Drive Advanced Service v3 to appsscript.json.
7. Added 64 local Node contract assertions; all pass.
8. Parsed the actual DB/GMP/EPM Monthly and six Stock files locally. Source-line identities were unique for all 1,368 DB, 1,717 GMP, and 6,004 EPM Monthly rows, with no row-number identity fallbacks.
9. Corrected several source-specific issues found by real-file tests:
   - GMP LGS route uses the KODE_BUATAN prefix, not the inconsistent displayed SUBDIST cell.
   - EPM Monthly special subdistributor customers map to SO; other TENDER rows map to SOO.
   - CARTON rounds to three decimals.
   - DB MBO US-style dates and DB BAC textual month dates parse correctly.
   - Advanced Drive v3 temporary-file cleanup uses Drive.Files.remove.
10. Added the isolated GitHub Actions workflow and this handoff/journal.

## Evidence and status
- Synthetic contract tests: 64/64 PASS.
- Actual local parsing: DB 1,368 rows; GMP 1,717; EPM Monthly 6,004 TENDER; six Stock files parsed.
- Reconciliation and blockers are documented in MANTUL_DRIVE_SOURCE_IMPORTER_HANDOFF_2026-12-08.md.
- No Apps Script function executed.
- No production, backup, RAW, P1_FACT, INDEX, FACT, Stock, Script Properties, or trigger was modified.
- No Apps Script source sync or deployment occurred.
- EPM Daily is not in the uploaded ZIP; the fixed Drive ID is registered but actual-file parsing still awaits the isolated Drive preview.

## Not yet implemented
- Drive revision polling/automatic change detection.
- Durable IMPORT_LINE_LEDGER persistence.
- Staging and explicit approval workflow.
- Entity-period publisher.
- Safe P1_FACT actuals update preserving TARGET/BE.
- Post-publish INDEX/FACT rebuild and verification.
- Automatic refresh trigger.

## Next
Run metadata inspection and preview only in the isolated Apps Script project after enabling/authorizing Drive v3. Resolve customer, UOM, KODE SALUR, and Stock SKU blockers before implementing or approving any production publish. Keep V-Series parked.
