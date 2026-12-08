# MANTUL DRIVE SOURCE IMPORTER — HANDOFF 8 DECEMBER 2026

## Goal
Restore the original objective: read the fixed Daily, Monthly, and Stock files from Google Drive; parse native formats; normalize sales into RAW_DATA_SALES A:Y; reconcile; then publish only approved entity-period partitions and refresh Page 1–4.

## Branch and safety
- Repository: Reriolov4/Mantul-Dashboard
- Base: perf/page2-single-pass
- Isolated work: feature/drive-source-importer
- No Apps Script execution, production/backup writes, RAW/P1/INDEX/FACT writes, trigger creation, source-file changes, or deployment has occurred.
- Do not merge to perf/page2-single-pass without operator approval; its source-sync workflow is separate.
- V-Series remains parked. No V64.

## Fixed Drive IDs
The source folder ID recovered from the older handoff is 1QGkja3fEuTvFVn5C1Yw09JlfmqsuCCjU.

| Key | Fixed file ID |
|---|---|
| EPM_DAILY | 1VnpauoLLtjUR7CfL9yuggTYvII1aqU6C |
| EPM_MONTHLY | 1zL46TR_jlahn_KyBCNxbShV0U9aU6wZA |
| DB_DAILY | 1H0q9o9fU6q8euOnJGc-jvmA9eE5kViLH |
| GMP_DAILY | 1m_QeLK5JWgJBXGNBZ2r19eOV2SsnE-XQ |
| STOCK_EPM | 1V7PMIKUvmRYhNzmJIOUIsByB6TZTnGQc |
| STOCK_GMP_BAC | 11NqPia-K2cdmNW1zJwZ6q7RgxrBuuNoU |
| STOCK_GMP_LGS | 10zXtQQNg62RSvCH7BGKWbUVOEaW5tWEp |
| STOCK_GMP_LSE | 175A_QMSSvZ1IBiTCLhnaoNCr3x31d2lj |
| STOCK_DB_MBO | 1IzTzEVoBAnzCG5JyG_pz8djTX7vWlPgH |
| STOCK_DB_BAC | 1u82ESakbNt0kzGVtM6nlTmSE7QPU6LMr |

Replace contents in these existing Drive IDs; do not create new source files/IDs. EPM Monthly replaces EPM Daily for the same period/subdist; never add both together.

## Implemented source-only code
- DriveSourceImporter.gs: fixed registry, Drive reader, UTF-16LE TSV and Excel conversion.
- DriveSourceImporterSales.gs: EPM Daily/Monthly, DB, GMP parsers; SKU/customer/PIC/team mapping; stable source-line identity candidates; exact duplicate detection without deduplication.
- DriveSourceImporterStock.gs: six Stock parsers.
- DriveSourceImporterRuntime.gs: metadata inspection and read-only reconciliation preview.
- appsscript.json enables Advanced Drive Service v3.
- scripts/test-drive-source-importer.js: 64/64 local contract assertions PASS.
- .github/workflows/test-drive-source-importer.yml: isolated Node test workflow.

Excel files are converted into temporary Google Sheets in the operator's Drive, read, then removed. The original source file is unchanged. The source folder itself only needs read permission; the operator must authorize Drive scope and enable the Drive API/Advanced Drive service.

Functions available after source review/sync:
- inspectMantulDriveSourceRegistryReadOnly()
- previewMantulDriveSourceImport()

Preview does not write RAW, P1_FACT, INDEX, FACT, Stock, or source files. It creates/deletes temporary conversion files for Excel inputs and reads existing RAW A:O for reconciliation. There is no publisher or automatic trigger yet.

## Actual files inspected from DATA SALES DAN STOCK CLOSING NOVEMBER.zip

| Source | Parsed rows | VAL | QTY |
|---|---:|---:|---:|
| DB Daily | 1,368 | Rp452,221,836.37 | 52,555 |
| GMP Daily | 1,717 | Rp772,593,224.76 | 47,939 |
| EPM Monthly TENDER | 6,004 | Rp4,238,333,354.00 | 322,254 |

EPM Monthly has 251 non-TENDER rows excluded, 803 negative VAL rows retained, and 287 special SO rows (232 EPM BAC, 55 EPM LSE); remaining 5,717 TENDER rows are SOO. Six Stock reports all represent 30 Nov 2026.

### Reconciliation against the 8 Dec RAW snapshot

Core matching ignores customer code only as a diagnostic; it does not authorize merging customer identities.

| Source | Exact matches | Customer-key mismatch candidates | New core candidates | Existing core rows absent from source | CARTON mismatch |
|---|---:|---:|---:|---:|---:|
| DB Daily | 1,204 | 5 | 159 | 0 | 0 |
| GMP Daily | 1,584 | 35 | 98 | 0 | 0 |
| EPM Monthly | 2,866 | 226 | 2,912 | 8 | 292 |

EPM Monthly has 16 unmapped customer rows (7 distinct SHIP_TO_ID values; Rp1,338,002 and QTY 110). Its 292 CARTON mismatch candidates span 11 SKU codes. The older UOM audit has candidate implied UOM values for some codes, but approval columns are blank. Do not activate inferred overrides.

GMP Daily contains one exact duplicate negative return row. Both copies are retained with distinct occurrence-based source-line identities. Do not deduplicate without a business decision.

### Stock coverage

| Stock source | Rows | Codes missing from current SKU master |
|---|---:|---:|
| EPM combined (BAC 150, LSE 100) | 250 | 2 (TXONH, TPRCN; both BAC) |
| GMP BAC | 35 | 0 |
| GMP LGS | 19 | 0 |
| GMP LSE | 164 | 87 |
| DB MBO | 21 | 0 |
| DB BAC | 1 | 0 |

No exact duplicate Stock lines found. DOI/Saran PO are not calculated; EPM GOOD and BDP remain separate.

## Blockers before publishing
1. Resolve 16 unmapped EPM customers and 226 customer-key mismatch candidates; confirm SHIP_TO_ID identity/crosswalk.
2. Approve SKU_UOM_BY_ENTITY with effective periods for the 292 EPM CARTON mismatches.
3. Confirm the historical KODE SALUR 666 default for DB/GMP.
4. Add or explicitly exclude 89 Stock SKU codes absent from SKU master.
5. Persist source-line identities in IMPORT_LINE_LEDGER before replay/correction/publish.
6. Update P1_FACT actuals without overwriting TARGET or BE.
7. Fix/verify cross-batch duplicate aggregation before rebuilding P2/P34 FACT (previous audit: 47 P2 and 21 P34 duplicate visible keys).
8. EPM Daily is registered by fixed ID but is not in the uploaded ZIP; its actual file still needs a live preview.
9. Implement source revision polling, staging/approval, entity-period publisher, P1 preservation, and post-publish FACT refresh.

## Next steps
1. Review this branch and its CI; do not merge until ready for the separate Apps Script source-sync workflow.
2. Enable/authorize Drive Advanced Service v3.
3. Run metadata inspection, then the source preview in the isolated Apps Script project.
4. Resolve the blockers above.
5. Implement ledger + approval + publisher + P1 update + derived fact refresh, then request separate production approval.

No user re-upload is required for the ten registered Drive sources. Replace their contents in place.
