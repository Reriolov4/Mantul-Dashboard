## Current verified status — 14 December 2026
**This section supersedes the 9 December status below.**

- Active source branch: `perf/page2-single-pass`.
- Source code commit tested and synchronized: `ad35db6da8977f98757a0dd5aebe1bd7c0f95f76`.
- GitHub Actions run #49225286251, job #151437199037: **SUCCESS**.
- Drive importer contract suite: **240 tests, 0 failures**.
- `clasp push --force`: **SUCCESS**, 23 Apps Script files pushed at 06:16 UTC.
- This is source synchronization only. It is not a Web App deployment and does not prove live Drive parsing or production import.

### Current November sales path
- November source policy is exactly `EPM_MONTHLY + DB_DAILY + GMP_DAILY`; EPM Daily must not be combined with EPM Monthly.
- `runMantulDriveNovember2026Import()` stages source rows as JSON shards in the configured Drive folder and returns a preview. It does not write RAW/P1/INDEX/FACT and does not auto-approve or auto-publish.
- The stage manifest now records target-period row counts, values, quantities, latest transaction day, and entity coverage per sales source.
- A hard gate blocks the batch if any required sales source has zero rows for November 2026. Publisher also checks the manifest period and verifies that manifest target-row counts equal the JSON-shard target-row count.
- This prevents an October-only EPM Monthly file from being used to replace the November RAW snapshot.
- The old zero-argument `publishExistingNovember2026Batch()` helper is disabled. Do not use old batch IDs; create a fresh preview.
- After reviewing the preview and warnings, the owner must explicitly call `approveMantulDriveImportBatch(batchId, note)`, then separately call `publishMantulDriveImportBatch(batchId)`. Publisher rechecks source-file revisions before writing.
- Publish replaces the complete November snapshot in `RAW_DATA_SALES` and `P1_FACT`, preserves P1 TARGET/BE only on exact aggregate-key matches, then runs `refreshMantulDashboard()`. Stock is not published by this sales path.

### Verified versus not yet verified
**Verified in source/CI:** parser contracts, period source policy, JSON shard staging, approval state, source revision checks, target-period coverage gate, monthly publisher contract, P1 target/BE preservation contract, and refresh invocation contract.

**Not yet verified live:** Script Properties configuration, Google Drive authorization/read access, actual source file contents, live preview, owner approval, RAW/P1 write, rollback under live failure, INDEX/FACT completion, and dashboard reconciliation.

### Remaining product gap
Source-line identities and row signatures are stored in staged JSON shards, and preview exposes reconciliation diagnostics. A durable cross-batch `IMPORT_LINE_LEDGER` with persistent NEW/CHANGED/UNCHANGED/MISSING statuses is **not yet implemented**. Do not describe the importer as a completed general-purpose incremental reconciler. The November publisher is currently a controlled full-month snapshot replacement.

### Immediate owner run sequence
1. Run `configureMantulDriveSourceRegistry_(config)` once with the private folder/file IDs already supplied by the owner; this writes Script Properties only.
2. Confirm Advanced Drive Service v3 is enabled and authorized.
3. Run `runMantulDriveNovember2026Import()`.
4. If status is `STAGED_BLOCKED`, stop and inspect blockers. Do not approve or publish.
5. If status is `PREVIEW_READY_AWAITING_EXPLICIT_APPROVAL`, review `sourceCoverage`, partitions, warnings, excluded rows, and source revisions. Only then approve and publish.
6. Wait for refresh completion and verify RAW/INDEX/FACT parity and Page 1–4 totals.

### Repository/PR status
PR #1 remains open and GitHub reports `mergeable=false`. The comparison against its `main` base is diverged (1,604 commits ahead, 12 behind). Do not merge PR #1 as-is. Its description also contains obsolete schema claims (27 columns A:Z and old fact-sheet names); reconcile branch history and update the PR description before any merge decision.

---


# MANTUL DRIVE SOURCE IMPORTER — HANDOFF

## Goal
Read the existing fixed Daily, Monthly, and Stock source files from Google Drive; parse native formats; normalize sales to RAW_DATA_SALES A:Y; reconcile; then publish only approved entity-period partitions and refresh Page 1–4.

## Current verified execution status (9 Dec 2026)
- PR #10 was merged into `perf/page2-single-pass`.
- Merge commit: `7867d391de4681d3f2a14a6883adfd97f15cb17d`.
- The repository source-sync workflow ran after merge. Actions run #1419 completed SUCCESS; its `Push source to Apps Script` step completed SUCCESS.
- This confirms the merged source was pushed to the linked Apps Script project via clasp. It is a source sync only, not an Apps Script deployment.
- No Apps Script function has yet been executed in the user's Google authorization context. No Drive registry setup, source preview, or spreadsheet data write has been verified live.
- No production/backup spreadsheet write, trigger creation, or deployment has occurred.
- V-Series stays parked.

## Branch and safety
- Repository: Reriolov4/Mantul-Dashboard
- Active app branch: perf/page2-single-pass
- Importer source was merged from feature/drive-source-importer-safe via PR #10.
- The repository is public. Do not commit Drive folder/file IDs, customer codes/names, or transaction values.
- Do not deploy. The owner deploys manually.
- Never publish unresolved reconciliation candidates by guessing. Keep RAW, P1_FACT, INDEX, FACT, Stock, and source files unchanged until the relevant validation gates pass.

## Private source configuration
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

The function `configureMantulDriveSourceRegistry_(config)` writes these values to Script Properties only. It must be run once by the project owner in Apps Script with the private IDs already supplied in the private conversation. Do not paste IDs into source files or public documentation. After configuration, replace contents in the same existing Drive file IDs; do not create new source files.

## Implemented modules
- DriveSourceImporter.gs: property-based registry, private ID configuration, Drive metadata, UTF-16LE TSV parsing, temporary Excel-to-Sheets conversion.
- DriveSourceImporterSales.gs: EPM Daily/Monthly, DB and GMP parsers; SKU/customer/PIC/team mapping; stable source-line identity candidates; exact duplicate detection without deduplication.
- DriveSourceImporterStock.gs: six Stock parsers.
- DriveSourceImporterRuntime.gs: read-only metadata inspection and RAW reconciliation preview, including grouped customer-key mismatch diagnostics and per-SKU CARTON mismatch counts.
- appsscript.json enables Advanced Drive Service v3.
- scripts/test-drive-source-importer.js: 86 local contract assertions.
- .github/workflows/test-drive-source-importer.yml: isolated Node test workflow.

Functions:
- `configureMantulDriveSourceRegistry_(config)` — one-time Script Properties setup only.
- `inspectMantulDriveSourceRegistryReadOnly()` — Drive metadata only.
- `previewMantulDriveSourceImport()` — source parsing and read-only RAW A:O reconciliation.

Preview does not write RAW, P1_FACT, INDEX, FACT, Stock, or source files. Excel inputs are converted to temporary Google Sheets in the operator's Drive and removed after reading. A failed/malformed source is reported in sourceErrors without stopping the other source previews. The operator must authorize Drive and enable Advanced Drive Service v3.

## Exact owner-side bootstrap (required to cross Google authorization boundary)
The source is now synced, but Apps Script execution requires the Google project owner's authorization; the connected GitHub tools cannot execute Apps Script as that owner.
1. Open the existing Mantul Apps Script project (the one linked to this repository).
2. Run `configureMantulDriveSourceRegistry_({folderId:"...", EPM_DAILY:"...", EPM_MONTHLY:"...", DB_DAILY:"...", GMP_DAILY:"...", STOCK_EPM:"...", STOCK_GMP_BAC:"...", STOCK_GMP_LGS:"...", STOCK_GMP_LSE:"...", STOCK_DB_MBO:"...", STOCK_DB_BAC:"..."})` using the private Drive IDs previously supplied in the conversation. The values are already known; do not ask the owner to resend them.
3. Approve the Google authorization prompt and ensure Advanced Drive Service v3 is enabled in the Apps Script project.
4. Run `inspectMantulDriveSourceRegistryReadOnly()`, then `previewMantulDriveSourceImport()`.
5. Preserve the complete execution output privately. It contains live metadata and reconciliation facts needed for the next implementation gate.

This is not a request for another design decision. It is the one unavoidable owner-authorized execution step; no connected tool in this session can impersonate the owner's Google Apps Script authorization.

## Actual uploaded November source inspection (offline source evidence; not a live Drive preview)
- DB Daily: 1,368 rows.
- GMP Daily: 1,717 rows.
- EPM Monthly TENDER: 6,004 rows; non-TENDER rows excluded; negative returns retained.
- Six Stock reports were parsed for EPM, GMP BAC/LGS/LSE, and DB MBO/BAC.
- EPM Monthly special subdistributor rows are classified SO; other TENDER rows are SOO.
- EPM Monthly replaces EPM Daily for the same period/subdist; never add both.
- Source-line identity candidates were unique for all parsed DB/GMP/EPM Monthly sales rows; no row-number identity fallback in those files.
- One exact duplicate GMP sales line was retained with separate occurrence identities.
- EPM Daily was not included in the uploaded ZIP; its actual file must be included in the live Drive preview.

## Reconciliation blockers (must be resolved before publishing)
- DB: 5 customer-key mismatch candidates and 159 new core candidates.
- GMP: 35 customer-key mismatch candidates and 98 new core candidates.
- EPM Monthly: 226 customer-key mismatch candidates, 2,952 new core candidates, 48 existing RAW core rows absent from source, and 292 CARTON mismatch candidates.
- EPM Monthly: 16 customer rows unmapped across 7 SHIP_TO_ID values.
- Stock: 89 item codes absent from current SKU master.
- Customer-code pairs must be reviewed, not auto-merged by name.
- KODE SALUR 666 for DB/GMP requires owner confirmation.
- UOM override candidates require SKU_UOM_BY_ENTITY approval with effective periods.
- P1_FACT actuals must be updated without overwriting TARGET or BE.
- Previous audit identified cross-batch duplicate visible keys in P2/P34; verify/fix before FACT rebuild.

## Remaining implementation after live preview
1. Persist durable IMPORT_LINE_LEDGER with source file fingerprint, stable source-line identity, normalized row hash, partition, and last-seen status; enforce idempotency and retain history.
2. Build staged import snapshot and approval state, with per-source/per-entity/per-period diffs and explicit replacement semantics (EPM Monthly replaces EPM Daily for the same period/subdist).
3. Build entity-period publisher with preflight, locking, rollback snapshot, append/update/remove reconciliation, and immutable audit receipt.
4. Update P1_FACT actuals while preserving TARGET/BE columns and formulas.
5. Resolve duplicate aggregation keys and safely refresh P2_EVENT_INDEX, P2_OUTLET_FACT, and P34_EVENT_FACT.
6. Verify RAW/index/fact parity, dashboard totals, EC/AO, SO/SOO, and Stock/DOI results.
7. Add scheduled polling/refresh only after the manual path is proven; do not deploy automatically.

## Completion definition
The work is not complete until a live Drive preview is clean, all material exceptions are resolved or explicitly quarantined, November is published idempotently, P1/INDEX/FACT are verified, and dashboard Page 1–4 totals reconcile. Source sync success alone is not completion.
