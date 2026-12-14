## 14 December 2026 — Period coverage gate and source synchronization

### Audit findings
- The 9 December workbook snapshot contained 3,604 EPM Monthly staged rows: 1,611 parsed as October and 1,993 EPM BAC rows with YEAR/DD missing in that older staging result. DB Daily had 1,368 November rows; GMP Daily had 1,717 November rows.
- The EPM Monthly snapshot total was Rp2,993,783,211, matching the previously recorded October audit total. This is evidence that the old staged batch cannot be assumed to be a November snapshot; the live Drive file must be previewed again.
- The current parser supports English long dates such as `October 01, 2026` and `November 30, 2026`, but parser support alone does not prove the file contains the target month.

### Source changes
- Added `mantulImportTargetPeriodForSources_` and `mantulImportSummarizePeriodRows_`.
- The staging manifest now records target-period row count, VAL, QTY, latest day, and entity counts for each sales source.
- November staging is hard-blocked if any sales source has zero 2026-November rows.
- November publisher requires manifest target period 2026-NOV, positive target rows for every required sales source, and equality between manifest target rows and rows read from JSON shards.
- Publish plan now exposes per-source target-period coverage.
- Disabled the old hardcoded `publishExistingNovember2026Batch()` entrypoint; owners must create a fresh batch through `runMantulDriveNovember2026Import()`.
- Corrected the staging code comment: manifests/shards are stored as Drive JSON files, not `DRIVE_IMPORT_*` control sheets.

### Regression validation and source sync
- GitHub Actions run #49225286251 / job #151437199037: SUCCESS.
- Contract suite: 240 tests, 0 failures.
- Exact step `Push source to Apps Script`: SUCCESS.
- 23 Apps Script files pushed from source commit `ad35db6da8977f98757a0dd5aebe1bd7c0f95f76`.
- Source sync only; no Web App deployment and no production spreadsheet write.

### Not done
- No live Apps Script execution under the owner's Google authorization.
- No live Drive source preview or Script Properties verification.
- No owner approval or November publish.
- No RAW/P1/INDEX/FACT write.
- Durable cross-batch `IMPORT_LINE_LEDGER` and persistent NEW/CHANGED/UNCHANGED/MISSING statuses remain unimplemented.
- Stock sources remain registered/parser-supported but are not part of the November sales publisher.

### Next
Run the owner-side configuration/authorization once, then `runMantulDriveNovember2026Import()`. Stop if the result is `STAGED_BLOCKED`; otherwise inspect source coverage and warnings before explicit approval and publish. Keep restore/governance V-Series parked.

---



# MANTUL DRIVE SOURCE IMPORTER — WORK JOURNAL

## Work performed
1. Retrieved and reviewed the complete handoff and work journal from the isolated restore branch, plus the 8 Dec refocus/reconciliation notes and source import audit.
2. Inspected the uploaded November ZIP and the relevant RAW A:Y, SKU, and MAPPING TEAM structures in the database workbook.
3. Created isolated branch feature/drive-source-importer-safe from perf/page2-single-pass.
4. Implemented four Apps Script source modules for property-based Drive ID configuration, native parsing, SKU/customer/PIC/team enrichment, stable source-line identity, Stock parsing, and read-only reconciliation preview.
5. Added Advanced Drive Service v3 to appsscript.json.
6. Added a Node contract suite and isolated GitHub Actions workflow. Local suite: 86 assertions PASS.
7. Parsed actual DB/GMP/EPM Monthly and six Stock files locally. Source-line identities were unique for the parsed DB/GMP/EPM Monthly sales rows, with no row-number identity fallback.
8. Corrected source-specific rules:
   - EPM Monthly special subdistributor rows are SO; other TENDER rows are SOO.
   - SUB_DIST comes from the KODE_BUATAN suffix and is included in reconciliation partition keys.
   - CARTON rounds to three decimals.
   - DB date variants are parsed.
   - Advanced Drive v3 temporary-file cleanup uses Drive.Files.remove.
   - Exact duplicate sales lines are flagged and retained, never silently deduplicated.
   - Preview returns grouped customer-code mismatch diagnostics, per-SKU CARTON mismatch counts, and issue samples.
9. Confirmed the GitHub repository is public. Closed the earlier draft PR and reset its branch; rebuilt the work on this sanitized branch so private Drive IDs and source-derived customer/transaction details are not stored in the new branch.

## Safety and evidence
- No Apps Script function executed.
- No production, backup, RAW, P1_FACT, INDEX, FACT, Stock, Script Properties, or trigger was modified.
- No Apps Script source sync or deployment occurred.
- Actual source details remain private; the public handoff contains only high-level counts and blockers.
- EPM Daily is registered but was not in the uploaded ZIP; it still needs a live Drive preview.

## Not yet implemented
- Durable IMPORT_LINE_LEDGER persistence.
- Staging and explicit approval workflow.
- Entity-period publisher.
- Safe P1_FACT actuals update preserving TARGET/BE.
- Post-publish INDEX/FACT rebuild and verification.
- Drive revision polling and automatic refresh trigger.

## Next
After approval and source sync to the existing Apps Script project: configure the private IDs in Script Properties once, enable/authorize Drive v3, run metadata inspection and read-only preview, resolve the documented business blockers, then implement the ledger and publisher. Keep V-Series parked.
