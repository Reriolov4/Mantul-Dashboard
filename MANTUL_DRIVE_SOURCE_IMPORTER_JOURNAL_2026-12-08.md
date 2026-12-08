# MANTUL DRIVE SOURCE IMPORTER — WORK JOURNAL 8 DECEMBER 2026

## Work performed
1. Retrieved and reviewed the complete HANDOFF_MANTUL.md and JURNAL_PEKERJAAN_MANTUL.md from the isolated restore branch, plus the 8 Dec refocus/reconciliation notes and SOURCE_IMPORT_AUDIT.md.
2. Recovered the source folder ID from the older handoff and registered all ten fixed Drive file IDs supplied by the operator.
3. Inspected DATA SALES DAN STOCK CLOSING NOVEMBER.zip: DB Daily, GMP Daily, EPM Monthly UTF-16LE TSV, six Stock reports, and the 8 Dec sales database workbook's RAW A:Y, SKU, and MAPPING TEAM sheets.
4. Created isolated branch feature/drive-source-importer from perf/page2-single-pass.
5. Implemented four source-only Apps Script modules for fixed-ID reading, native parsing, SKU/customer/PIC/team enrichment, stable source-line identities, Stock parsing, and read-only reconciliation preview.
6. Added Advanced Drive Service v3 to appsscript.json.
7. Added a local Node contract suite and isolated GitHub Actions workflow: 72/72 assertions PASS.
8. Parsed actual DB/GMP/EPM Monthly and six Stock files locally. Source-line IDs were unique for all 1,368 DB, 1,717 GMP, and 6,004 EPM Monthly rows; no row-number identity fallbacks.
9. Corrected source-specific issues:
   - EPM Monthly special subdistributor customers are SO; remaining TENDER rows are SOO.
   - SUB_DIST is derived from the KODE_BUATAN suffix, not inconsistent display cells; SUB_DIST is part of reconciliation partition keys.
   - CARTON rounds to three decimals.
   - DB MBO US-style and DB BAC textual month dates parse correctly.
   - Advanced Drive v3 temporary-file cleanup uses Drive.Files.remove.
   - Exact duplicate sales lines are flagged and retained, never silently deduplicated.
10. Added importer handoff and journal. Opened draft PR #9; no merge or deployment.

## Evidence and status
- Synthetic contract tests: 72/72 PASS.
- Actual local parsing: DB 1,368 rows; GMP 1,717; EPM Monthly 6,004 TENDER; six Stock files.
- Actual row-level reconciliation and blockers are in MANTUL_DRIVE_SOURCE_IMPORTER_HANDOFF_2026-12-08.md.
- No Apps Script function executed.
- No production, backup, RAW, P1_FACT, INDEX, FACT, Stock, Script Properties, or trigger was modified.
- No Apps Script source sync or deployment occurred.
- EPM Daily is not in the uploaded ZIP; its fixed ID is registered but actual-file parsing awaits isolated Drive preview.

## Not yet implemented
- Drive revision polling/automatic change detection.
- Durable IMPORT_LINE_LEDGER persistence.
- Staging and explicit approval workflow.
- Entity-period publisher.
- Safe P1_FACT actuals update preserving TARGET/BE.
- Post-publish INDEX/FACT rebuild and verification.
- Automatic refresh trigger.

## Next
Run metadata inspection and preview only in the isolated Apps Script project after enabling/authorizing Drive v3. Resolve customer crosswalk, UOM, KODE SALUR, and Stock SKU blockers before implementing or approving any production publish. Keep V-Series parked.
