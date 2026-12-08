# Mantul Dashboard — Project Refocus Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Base application source branch:** `perf/page2-single-pass`  
**Decision:** Stop restore/governance expansion. Re-center all engineering on the original daily/monthly Drive ingestion workflow.

## 1. Product objective (source of truth)

The dashboard must update from fixed Google Drive source files. The user replaces the contents of each existing Drive file while preserving its name, format, and File ID. The system reads those files, identifies source/entity/period, detects new, changed, duplicate, and missing transactions, previews reconciliation, then publishes controlled changes to RAW/P1 and refreshes derived read models. It must not require manual edits to RAW_DATA_SALES or manual full rebuilds as the normal update procedure.

Source precedence:
- EPM Daily is the provisional transaction source.
- EPM Monthly replaces EPM Daily for the same period/subdist; never add both together.
- DB MBO/BAC and GMP BAC/LGS/LSE are separate source entities.
- SKU and MAPPING TEAM enrich product, customer, team, salesman, and entity dimensions.
- Stock is a separate snapshot domain for Page 4, not sales transactions.

## 2. Verified repository state

- Isolated branch head at audit start: `b411e434b7eda92a91757ee916152aadb9d22e68`.
- Main head: `a06ac4bdf4416db4871299cc07363569f23dd179`.
- `DataService.gs`, `Scripts.html`, `Config.gs`, and `Code.gs` have identical file blobs on `restore-runtime-stage1-isolated` and `perf/page2-single-pass`.
- Those application files differ from `main`; do not assume main contains the latest application source.
- The isolated branch contains the V-series restore/orchestration audit artifacts. Those are parked. Do not start V64 or further restore/governance iterations as the next project task.
- No production spreadsheet, backup spreadsheet, Apps Script runtime, trigger, or deployment was accessed during this audit.

## 3. Current upload capability — actual code, not intended behavior

The current browser upload handler in `Scripts.html` uses SheetJS to read a locally selected workbook and requires:
- `P1_FACT` with 14 columns;
- `RAW_DATA_SALES` with 25 columns A:Y.

It does not read the original EPM/GMP/DB/Stock source formats and does not read a Google Drive folder or fixed Drive File IDs. It calls the existing monthly RPC sequence:
`beginMonthlyDataImport` → `appendMonthlyDataImportChunk` → `finishMonthlyDataImport` → `refreshMantulDashboard`.

The current monthly publisher replaces the entire selected month in P1_FACT and RAW_DATA_SALES. It is not an entity-level merge. Therefore, it is unsafe as the normal path when only one source/entity file has changed. The server checks schema, period, registered row counts, and SOO/SO value summaries; it does not perform source-specific transaction identity reconciliation, source precedence, file revision registry, or stock ingestion.

There is no completed Drive reader, fixed-File-ID registry, source-specific parser, daily correction/delta engine, import preview/reconciliation UI, or Stock snapshot importer.

## 4. Evidence from the newly uploaded 8 December package

Package: `DATA SALES DAN STOCK CLOSING NOVEMBER.zip`.

### Current standardized database workbook

File: `SALES PERFORMANCE DATABASE 2026 8 DEC.xlsx`.

- RAW_DATA_SALES: 131,066 transaction rows.
- Latest transaction date in RAW_DATA_SALES: 28 November 2026.
- November RAW: 5,928 rows; VAL = Rp3,014,465,057.76.
- P2_EVENT_INDEX: 131,066 data rows; exact row-by-row A:Y parity with RAW_DATA_SALES (0 mismatches in 131,067 compared rows including header).
- P2_OUTLET_FACT: 91,380 data rows.
- P34_EVENT_FACT: 125,527 data rows.

This proves the supplied workbook's index matches its RAW snapshot. It does not prove the snapshot is current through 30 November.

### November sales source files

- `!SALES DB.xls`: 1,368 detail rows, date range 2–30 November, source Total = Rp452,221,836.37.
- `!SALES GMP.xls`: 1,717 detail rows, date range 2–30 November, source Total(MU) = Rp772,593,224.76.
- `EPM MONTHLY.xls.txt`: UTF-16LE tab-separated text, 6,255 rows; 6,004 TENDER rows and 251 OTHERSB rows. TENDER GROSS_SALES_AMOUNT = Rp4,238,333,354 and SALES_QTY = 322,254; dates 2–30 November.
- This package does not contain an EPM Daily file. The previously known Drive source set includes EPM Daily, but it must be read from the fixed Drive source when configured.
- These source totals are raw file totals, not yet normalized or reconciled to RAW. Do not sum them into the database or treat them as approved import totals without row-level mapping and source-precedence checks.

### Stock files

The package includes EPM, DB BAC/MBO, and GMP BAC/LGS/LSE stock reports. The inspected report headings indicate 30 November snapshots or periods ending 30 November. These remain separate stock data, and are not yet reconciled to SKU/UOM or safely importable for DOI/Saran PO.

## 5. Immediate data status

The supplied standardized RAW snapshot stops on 28 November, while the new DB and GMP sales files and EPM Monthly report contain transactions through 30 November. Therefore, the November 29–30 gap is real in the supplied RAW snapshot. Do not claim November is complete and do not overwrite November from any one source file.

The new source package must be reconciled entity by entity. EPM Monthly is a replacement for the matching EPM Daily period/subdist, not an additive source. Existing P1_FACT must also be reconciled separately because TARGET/BE are not present in RAW and must not be lost or blindly regenerated.

## 6. Correct engineering sequence

1. Freeze all V64+ restore/governance work. Keep existing audit artifacts isolated and unchanged.
2. Build a source inventory and row-level reconciliation for November using the actual files, SKU, and MAPPING TEAM. Classify every source row as new, unchanged, corrected, duplicate, rejected, or unresolved. Resolve EPM customer identity and any unmatched keys before publication.
3. Implement a Drive source registry keyed by the fixed source File IDs. Detect content revision even when the File ID/name stays constant. The user must be able to replace file contents in place.
4. Implement source-specific readers/parsers for EPM Daily, EPM Monthly, DB, GMP, and Stock. The EPM Monthly text encoding/delimiter must be handled explicitly.
5. Add a preview/approval stage with source, entity, period, row counts, unknown SKU/customer mappings, duplicate/change/missing counts, negative transactions, and value/quantity reconciliation.
6. Publish only the affected entity-period partition. Preserve other entities and historical periods. Preserve RAW helper columns beyond Y. Do not use a whole-month replace when only one entity changed.
7. Refresh P2_EVENT_INDEX, P2_OUTLET_FACT, and P34_EVENT_FACT from the verified RAW change. Confirm parity and totals before marking the dashboard current.
8. Update P1_FACT actuals using a defined source/aggregation key while preserving TARGET/BE and other manually maintained values.
9. Import Stock into a separate snapshot table with report date, entity, supplier, SKU, unit, good stock, BDP (only where explicitly provided), and closing balance. Do not calculate DOI/Saran PO until UOM and stock semantics are validated.
10. Add fake-only parser/reconciliation/publish tests and CI. Then perform isolated Apps Script source synchronization. Production import, spreadsheet writes, runtime execution, and deployment remain separate authorization gates.

## 7. Missing configuration input

The earlier conversation confirms the fixed Drive source set and the requirement to preserve File IDs, but the exact Drive folder URL/ID and individual source File IDs are not present in the retrievable project context. Do not invent them. Obtain the existing source folder URL/ID when wiring the Drive reader; do not ask the user to rename or re-upload the files.

The ChatGPT Google Drive connector is currently unavailable in this environment because it is disabled by the administrator. This does not prevent a future Apps Script implementation from reading Drive directly under the script owner's authorized Drive permissions.

## 8. Non-negotiable safety boundaries

- No production/backup spreadsheet writes or imports by the assistant.
- No production Apps Script execution, trigger creation, deployment, or permission changes.
- No manual RAW edits as the intended workflow.
- No full rebuild as the routine daily update mechanism.
- No exactly-once claims.
- All source changes and tests remain isolated until separately reviewed and authorized.
- The user performs deployment manually.

## 9. Next concrete task

Start with the November source reconciliation using this package and the current SKU/MAPPING TEAM masters. Do not create another restore version. The next deliverable is a deterministic source-to-RAW reconciliation report and the exact unresolved mappings, followed by the source importer implementation.
