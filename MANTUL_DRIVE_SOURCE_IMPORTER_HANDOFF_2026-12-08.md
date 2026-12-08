# MANTUL DRIVE SOURCE IMPORTER — HANDOFF 8 DECEMBER 2026

## Goal
Restore the original Mantul objective: read fixed Daily/Monthly/Stock source files from Google Drive, parse native formats, normalize sales to RAW_DATA_SALES A:Y, reconcile against current RAW, then publish only approved entity-period partitions and refresh Page 1–4.

## Branch and safety
- Repository: Reriolov4/Mantul-Dashboard
- Base: perf/page2-single-pass
- Isolated branch: feature/drive-source-importer
- No Apps Script execution, source sync, production/backup write, RAW/P1/INDEX/FACT/Stock write, trigger creation, or deployment.
- Do not merge without operator approval; base branch has a separate Apps Script source-sync workflow.
- V-Series stays parked. No V64.

## Fixed Drive IDs
Source folder ID recovered from older handoff: 1QGkja3fEuTvFVn5C1Yw09JlfmqsuCCjU.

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

Replace contents in these existing IDs; do not create new source IDs. EPM Monthly replaces EPM Daily for the same period/subdist; never sum both.

## Implemented source-only modules
- DriveSourceImporter.gs: fixed registry, Drive metadata, UTF-16LE TSV parsing, temporary Excel-to-Sheets conversion.
- DriveSourceImporterSales.gs: EPM Daily/Monthly, DB and GMP parsers; SKU/customer/PIC/team mapping; stable source-line identity candidates; exact duplicate detection without deduplication.
- DriveSourceImporterStock.gs: six Stock parsers.
- DriveSourceImporterRuntime.gs: read-only metadata inspection and RAW reconciliation preview.
- appsscript.json enables Advanced Drive Service v3.
- scripts/test-drive-source-importer.js: **77/77 local contract assertions PASS**.
- .github/workflows/test-drive-source-importer.yml: isolated Node test workflow.

Excel files are converted into temporary Google Sheets in the operator's Drive, read, then removed. Original source files are unchanged. The operator must enable/authorize Drive API v3. The source folder itself only needs read permission.

Functions after source review/sync:
- inspectMantulDriveSourceRegistryReadOnly()
- previewMantulDriveSourceImport()

Preview does not write RAW, P1_FACT, INDEX, FACT, Stock, or source files. It does create/delete temporary conversion files for Excel inputs and reads existing RAW A:O. No publisher or automatic trigger exists yet.

## Actual source facts from uploaded DATA SALES DAN STOCK CLOSING NOVEMBER.zip

| Source | Parsed rows | VAL | QTY |
|---|---:|---:|---:|
| DB Daily | 1,368 | Rp452,221,836.37 | 52,555 |
| GMP Daily | 1,717 | Rp772,593,224.76 | 47,939 |
| EPM Monthly TENDER | 6,004 | Rp4,238,333,354.00 | 322,254 |

EPM Monthly has 251 non-TENDER rows excluded, 803 negative VAL rows retained, 287 special SO rows (232 EPM BAC, 55 EPM LSE), and 5,717 SOO rows. It has 16 unmapped TENDER customer rows (7 distinct SHIP_TO_IDs; Rp1,338,002 and QTY 110). GMP has one exact duplicate return row; both copies are retained with distinct line identities.

Customer identity field check: the SHIP_TO_ID suffix maps to MAPPING TEAM for 5,988/6,004 TENDER rows; CUSTOMER_NUMBER suffix maps to only 48 rows. The parser therefore uses SHIP_TO_ID as CUSTOMER_CODE and also uses it for the special SO crosswalk. The remaining 226 candidate transaction matches are 75 source-code-to-RAW-code pairs. Some names look like aliases (e.g. 3579273 → 2812048, PT. SURIATAMA MAHKOTA KENCANA, 21 rows; 5337621 → 3045176, AP. BINTANG, 13 rows), but other pairs map to different names. Do not auto-merge by name; review the returned customerKeyMismatchByCode table.

The 16 unmapped EPM BAC TENDER rows are concentrated in seven SHIP_TO_IDs:

| SHIP_TO_ID | Customer name | Rows | VAL | QTY |
|---|---|---:|---:|---:|
| 2557773 | CV SUMBER SEHAT | 4 | Rp0 | 0 |
| 2559397 | PT CUT MEUTIA FARMA | 1 | Rp82,560 | 2 |
| 2559427 | PT CUT MEUTIA FARMA | 2 | Rp197,562 | 5 |
| 2559446 | PT CUT MEUTIA FARMA | 3 | Rp225,960 | 6 |
| 2559448 | PT CUT MEUTIA FARMA | 3 | Rp225,960 | 6 |
| 2559462 | PT CUT MEUTIA FARMA | 2 | Rp225,960 | 6 |
| 2576596 | PT CUT MEUTIA FARMA | 1 | Rp380,000 | 10 |

The preview now returns up to 50 issue samples, including unmapped customer code and name, plus grouped customer-code mismatch pairs and per-SKU CARTON mismatch counts.

All six Stock files report 30 Nov 2026:
- EPM 250 rows (BAC 150, LSE 100); 2 unknown SKU codes (TXONH, TPRCN) in BAC.
- GMP BAC 35; GMP LGS 19; GMP LSE 164 (87 unknown SKU codes).
- DB MBO 21; DB BAC 1.
- No exact duplicate Stock rows. DOI/Saran PO are not calculated; EPM GOOD and BDP remain separate.

## Reconciliation against 8 Dec RAW snapshot

Reconciliation includes SUB_DIST in addition to period/day/item/customer/QTY/VAL/SUBDIST/SALES_TYPE. Core matching ignores customer code only as a diagnostic; it never authorizes merging customer identities.

| Source | Exact matches | Customer-key mismatch candidates | New core candidates | Existing core rows absent from source | CARTON mismatches |
|---|---:|---:|---:|---:|---:|
| DB Daily | 1,204 | 5 | 159 | 0 | 0 |
| GMP Daily | 1,584 | 35 | 98 | 0 | 0 |
| EPM Monthly | 2,826 | 226 | 2,952 | 48 | 292 |

Core-only candidate values:
- DB: source-only Rp132,236,688.37; no existing core-only RAW value.
- GMP: source-only Rp98,094,998.00; no existing core-only RAW value.
- EPM Monthly: source-only Rp2,851,065,309.00; existing core-only RAW value absent from source Rp632,713,638.00.

Important mapping rule: KODE_BUATAN prefix identifies source SUBDIST; suffix is canonical SUB_DIST. For SO, target SUB_DIST is part of the partition. For SOO, suffix may be 0 (e.g. GMP LGS) or the EPM entity. Do not infer SUB_DIST from inconsistent displayed cells in MAPPING TEAM.

EPM's 292 CARTON mismatch candidates span these 11 SKU codes. The observed RAW implied UOM is only a candidate, not an approved override:

| SKU | Current master UOM | Observed RAW implied UOM candidate | Mismatch rows |
|---|---:|---:|---:|
| CKPXB | 216 | 48 | 84 |
| CKPXG | 12 | unresolved (RAW CARTON is 0) | 12 |
| LCRSA | 40 | unresolved (RAW CARTON is 0) | 34 |
| LNKOE | 300 | 250 | 8 |
| LPRGU | 72 | unresolved (RAW CARTON is 0) | 2 |
| LSAAF | 24 | unresolved (RAW CARTON is 0) | 31 |
| PEBJE | 120 | 60 | 2 |
| TCRFF | 480 | 48 | 36 |
| TCRFG | 480 | 48 | 19 |
| TCRFH | 480 | 48 | 17 |
| TCRFJ | 480 | 48 | 47 |

The old audit's UOM approval columns are blank, so do not activate these candidates automatically. DB/GMP CARTON matches current RAW after 3-decimal rounding using SKU.UOM.

These are diagnostic results, not approved import totals.

## Blockers before publish
1. Resolve 16 unmapped EPM customer rows and 226 customer-key mismatch candidates; confirm SHIP_TO_ID identity/crosswalk.
2. Approve SKU_UOM_BY_ENTITY with effective periods for 292 EPM CARTON mismatches.
3. Confirm historical KODE SALUR 666 default for DB/GMP.
4. Add or explicitly exclude 89 Stock SKU codes absent from SKU master.
5. Persist generated source-line identities in IMPORT_LINE_LEDGER before replay/correction/publish.
6. Update P1_FACT actuals without overwriting TARGET or BE.
7. Fix/verify cross-batch duplicate aggregation before rebuilding P2/P34 FACT (previous audit: 47 P2 and 21 P34 duplicate visible keys).
8. EPM Daily fixed ID is registered but the file is not in the uploaded ZIP; its actual file still needs a live preview.
9. Implement Drive revision polling, staging/approval, entity-period publisher, P1 preservation, and post-publish FACT refresh.

## Next
1. Review branch and CI; do not merge until ready for separate Apps Script source sync.
2. Enable/authorize Drive Advanced Service v3.
3. Run metadata inspection, then preview in isolated Apps Script project.
4. Resolve blockers, then implement ledger + approval + publisher + P1 update + derived FACT refresh.
5. Only after separate approval, publish November and verify Page 1–4.

No user re-upload is needed for the ten registered Drive sources. Replace their contents in place.
