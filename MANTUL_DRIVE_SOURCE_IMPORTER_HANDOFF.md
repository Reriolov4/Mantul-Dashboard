# MANTUL DRIVE SOURCE IMPORTER — HANDOFF

## Goal
Read the existing fixed Daily, Monthly, and Stock source files from Google Drive; parse native formats; normalize sales to RAW_DATA_SALES A:Y; reconcile; then publish only approved entity-period partitions and refresh Page 1–4.

## Branch and safety
- Repository: Reriolov4/Mantul-Dashboard
- Base: perf/page2-single-pass
- Sanitized working branch: feature/drive-source-importer-safe
- No Apps Script execution, source sync, production/backup write, RAW/P1/INDEX/FACT/Stock write, trigger creation, or deployment has occurred.
- Do not merge without operator approval; the base branch has a separate Apps Script source-sync workflow.
- V-Series stays parked.

## Private source configuration
The repository is public. Therefore no Drive folder IDs, Drive file IDs, customer codes/names, or transaction values are stored in this branch.

The importer registry contains only Script Property keys:
- MANTUL_SOURCE_FOLDER_ID
- MANTUL_SOURCE_FILE_ID_EPM_DAILY
- MANTUL_SOURCE_FILE_ID_EPM_MONTHLY
- MANTUL_SOURCE_FILE_ID_DB_DAILY
- MANTUL_SOURCE_FILE_ID_GMP_DAILY
- MANTUL_SOURCE_FILE_ID_STOCK_EPM
- MANTUL_SOURCE_FILE_ID_STOCK_GMP_BAC
- MANTUL_SOURCE_FILE_ID_STOCK_GMP_LGS
- MANTUL_SOURCE_FILE_ID_STOCK_GMP_LSE
- MANTUL_SOURCE_FILE_ID_STOCK_DB_MBO
- MANTUL_SOURCE_FILE_ID_STOCK_DB_BAC

The owner runs configureMantulDriveSourceRegistry_(config) once, supplying the private folder/file IDs at runtime. It writes Script Properties only. Do not paste private IDs into source files or public documentation. After configuration, replace contents in the same existing Drive file IDs; do not create new source files.

## Implemented modules
- DriveSourceImporter.gs: property-based registry, private ID configuration, Drive metadata, UTF-16LE TSV parsing, temporary Excel-to-Sheets conversion.
- DriveSourceImporterSales.gs: EPM Daily/Monthly, DB and GMP parsers; SKU/customer/PIC/team mapping; stable source-line identity candidates; exact duplicate detection without deduplication.
- DriveSourceImporterStock.gs: six Stock parsers.
- DriveSourceImporterRuntime.gs: read-only metadata inspection and RAW reconciliation preview, including grouped customer-key mismatch diagnostics and per-SKU CARTON mismatch counts.
- appsscript.json enables Advanced Drive Service v3.
- scripts/test-drive-source-importer.js: 86 local contract assertions.
- .github/workflows/test-drive-source-importer.yml: isolated Node test workflow.

Functions after source review/sync:
- configureMantulDriveSourceRegistry_(config) — one-time Script Properties setup only.
- inspectMantulDriveSourceRegistryReadOnly() — Drive metadata only.
- previewMantulDriveSourceImport() — source parsing and read-only RAW A:O reconciliation.

Preview does not write RAW, P1_FACT, INDEX, FACT, Stock, or source files. Excel inputs are converted to temporary Google Sheets in the operator's Drive and removed after reading. A failed/malformed source is reported in sourceErrors without stopping the other source previews. The operator must enable/authorize Drive Advanced Service v3. No publisher or automatic trigger exists yet.

## Actual source inspection
The uploaded November ZIP was parsed locally:
- DB Daily: 1,368 rows.
- GMP Daily: 1,717 rows.
- EPM Monthly TENDER: 6,004 rows; non-TENDER rows excluded; negative returns retained.
- Six Stock reports were parsed for EPM, GMP BAC/LGS/LSE, and DB MBO/BAC.
- EPM Monthly special subdistributor rows are classified SO; other TENDER rows are SOO.
- EPM Monthly replaces EPM Daily for the same period/subdist; never add both.
- Source-line identity candidates were unique for all parsed DB/GMP/EPM Monthly sales rows; no row-number identity fallback in those files.
- One exact duplicate GMP sales line was retained with separate occurrence identities.

Detailed source amounts, customer identifiers, customer names, and file IDs are intentionally not stored in this public repository. They remain in the private local reconciliation evidence and the owner's Drive.

## Reconciliation blockers
The actual preview/reconciliation identified:
- DB: 5 customer-key mismatch candidates and 159 new core candidates.
- GMP: 35 customer-key mismatch candidates and 98 new core candidates.
- EPM Monthly: 226 customer-key mismatch candidates, 2,952 new core candidates, 48 existing RAW core rows absent from source, and 292 CARTON mismatch candidates.
- EPM Monthly: 16 customer rows unmapped across 7 SHIP_TO_ID values.
- Stock: 89 item codes absent from current SKU master.
- The EPM Monthly customer identity check found SHIP_TO_ID maps to MAPPING TEAM far more consistently than CUSTOMER_NUMBER; parser uses SHIP_TO_ID. Customer-code pairs must still be reviewed, not auto-merged by name.
- KODE SALUR 666 for DB/GMP requires owner confirmation.
- UOM override candidates require SKU_UOM_BY_ENTITY approval with effective periods.
- P1_FACT actuals must be updated without overwriting TARGET or BE.
- Previous audit identified cross-batch duplicate visible keys in P2/P34; verify/fix before FACT rebuild.

EPM Daily is registered by property key but was not included in the uploaded ZIP; its actual file still needs a live preview from Drive.

## Next
1. Review this sanitized branch and its CI; do not merge until ready for the separate Apps Script source-sync workflow.
2. Run the one-time private Script Properties configuration using the IDs supplied by the owner in the private conversation.
3. Enable/authorize Drive Advanced Service v3.
4. Run metadata inspection and preview in the existing Apps Script project.
5. Resolve customer, UOM, KODE SALUR, and Stock SKU blockers.
6. Implement durable IMPORT_LINE_LEDGER, staged approval, entity-period publisher, safe P1_FACT update, and post-publish INDEX/FACT verification.
7. Only after separate approval, publish November and verify Page 1–4.
