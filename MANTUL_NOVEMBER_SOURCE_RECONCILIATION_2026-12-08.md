# Mantul November 2026 — Source Reconciliation Snapshot

**Audit date:** 8 December 2026  
**Input package:** `DATA SALES DAN STOCK CLOSING NOVEMBER.zip`  
**Comparison workbook:** `SALES PERFORMANCE DATABASE 2026 8 DEC.xlsx`  
**Status:** Offline/read-only comparison only. No spreadsheet or Apps Script writes.

## 1. Standardized database snapshot

| Sheet | Data rows | Finding |
|---|---:|---|
| RAW_DATA_SALES | 131,066 | Latest transaction date 28-Nov-2026 |
| P2_EVENT_INDEX | 131,066 | Exact A:Y row parity with RAW (0 mismatches across 131,067 rows including header) |
| P2_OUTLET_FACT | 91,380 | Snapshot present |
| P34_EVENT_FACT | 125,527 | Snapshot present |

November RAW contains 5,928 rows and VAL Rp3,014,465,057.76. No November RAW transaction row has DD 29 or 30. The index is internally consistent with this RAW snapshot, but the snapshot is not complete through the November 30 closing date.

## 2. Sales source files in the new package

| Source | Rows | Date coverage | Source amount |
|---|---:|---|---:|
| DB `!SALES DB.xls` | 1,368 | 2–30 Nov | Total Rp452,221,836.37 |
| GMP `!SALES GMP.xls` | 1,717 | 2–30 Nov | Total(MU) Rp772,593,224.76 |
| EPM `EPM MONTHLY.xls.txt` | 6,255 | 2–30 Nov | TENDER GROSS_SALES_AMOUNT Rp4,238,333,354 |

EPM Monthly is UTF-16LE tab-separated text, not a normal XLS workbook. It contains 6,004 TENDER rows and 251 OTHERSB rows. OTHERSB has zero GROSS_SALES_AMOUNT and zero SALES_QTY in this file. TENDER SALES_QTY totals 322,254. The package does not include EPM Daily.

These amounts are source-file totals, not approved import totals. EPM Monthly must replace EPM Daily for the matching period/subdist; it must not be added to EPM Daily.

## 3. DB row-level comparison

Comparison key used: distributor, date, item code, customer/outlet code, quantity, and rounded VAL. This is a composite comparison key, not a durable transaction ID.

- Source DB: 1,368 rows.
- RAW November DB: 1,209 rows.
- Exact composite matches: 1,105.
- Source-only: 263 rows, VAL Rp139,338,108.37.
- RAW-only: 104 rows, VAL Rp7,101,420.00.
- Source-only rows are not limited to the final two days; 85 source-only rows are dated 30-Nov, with other unmatched rows spread across earlier November dates.

The P1_FACT November SOO aggregates match the DB source totals by entity to rounding:
- DB MBO: P1 Rp401,876,938; source Rp401,876,938.
- DB BAC: P1 Rp50,344,898; source Rp50,344,898.37.

This is evidence that P1 contains the closing aggregate for DB, while RAW is not synchronized to the same source snapshot. It is not proof that every row-level mapping is correct.

## 4. GMP row-level comparison

Comparison key used: branch/entity, date, item code after removing the source prefix KBO, customer code, quantity, and rounded Total(MU). This is a composite comparison key, not a durable transaction ID.

- Source GMP: 1,717 rows.
- RAW November GMP: 1,619 rows.
- Exact composite matches: 1,584.
- Source-only: 133 rows, VAL Rp113,976,208.
- RAW-only: 35 rows, VAL Rp15,881,210.
- 90 source-only rows are dated 30-Nov; other unmatched rows are distributed across earlier dates.

The P1_FACT November SOO aggregates match the GMP source totals by entity to rounding:
- GMP BAC: P1 Rp337,776,155; source Rp337,776,155.
- GMP LGS: P1 Rp123,108,335; source Rp123,108,334.96.
- GMP LSE: P1 Rp311,708,735; source Rp311,708,734.80.

This again indicates that P1 closing aggregates and RAW transaction detail are at different synchronization states.

## 5. EPM comparison — identity mapping remains unresolved

The EPM Monthly TENDER source has 6,004 rows. RAW November EPM has 3,100 rows. A limited composite comparison using date, item code, quantity, and rounded VAL (omitting customer identity because the EPM Monthly customer key mapping is unresolved) finds:
- 3,099 matching rows;
- 2,905 source-only rows;
- 1 RAW-only row.

This is only a diagnostic overlap. It is not an approval to import the 2,905 rows. EPM Monthly has multiple order channel groups and sales channels; customer identity and the mapping to the RAW customer code must be resolved before any source precedence or publish decision. Do not sum EPM Daily and EPM Monthly.

## 6. What this proves and what it does not

Proven:
1. The supplied RAW database stops at 28-Nov.
2. The supplied DB and GMP source files contain data through 30-Nov.
3. P1_FACT November SOO entity aggregates match the supplied DB and GMP source totals to rounding.
4. RAW and P2_EVENT_INDEX are exactly in parity with each other, but both represent the incomplete RAW snapshot.
5. Source and RAW have material row-level differences, including both source-only and RAW-only records.

Not proven:
- That every source-only record is new rather than a correction/replacement.
- That every RAW-only record should be deleted.
- That EPM Monthly customer keys can be mapped safely to the RAW customer code.
- That the source package is complete for all expected Drive files.
- That Stock can be used for DOI/Saran PO without further UOM and BDP validation.

The current RAW schema does not retain DB invoice number or GMP reference number as a durable transaction identifier. The composite matches above cannot reliably distinguish all corrections, duplicates, and separate invoice lines. A source transaction registry/fingerprint strategy is required.

## 7. Required next work

1. Reconcile DB/GMP unmatched rows with document references and confirm whether source rows replace or supplement RAW rows.
2. Resolve EPM Monthly customer identity and source precedence against EPM Daily.
3. Define durable source transaction identity without collapsing separate product lines or duplicate invoices.
4. Build Drive File ID/revision registry, preview, entity-period replacement, and controlled publish.
5. Keep Stock separate and validate each distributor's unit and stock semantics before importing.

No data from this report has been written to Google Sheets or production.
