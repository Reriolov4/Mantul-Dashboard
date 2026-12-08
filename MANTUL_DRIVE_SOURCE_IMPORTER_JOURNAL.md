# MANTUL DRIVE SOURCE IMPORTER — WORK JOURNAL

## Work performed
1. Retrieved and reviewed the complete handoff and work journal from the isolated restore branch, plus the 8 Dec refocus/reconciliation notes and source import audit.
2. Inspected the uploaded November ZIP and the relevant RAW A:Y, SKU, and MAPPING TEAM structures in the database workbook.
3. Created isolated branch feature/drive-source-importer-safe from perf/page2-single-pass.
4. Implemented four Apps Script source modules for property-based Drive ID configuration, native parsing, SKU/customer/PIC/team enrichment, stable source-line identity, Stock parsing, and read-only reconciliation preview.
5. Added Advanced Drive Service v3 to appsscript.json.
6. Added a Node contract suite and isolated GitHub Actions workflow. Local suite: 84 assertions PASS.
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
