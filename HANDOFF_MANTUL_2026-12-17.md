# Mantul Dashboard — Handoff Addendum 2026-12-17

> Addendum to `HANDOFF_MANTUL.md`. This dated note records the agreed next steps; it does not replace the historical handoff.

## Current working baseline
- Repository: `Reriolov4/Mantul-Dashboard`
- Branch: `perf/page2-single-pass`
- Baseline HEAD at note creation: `903d5c636844160fad266b6ed9593c6d1f6cfcdd`
- Page 1 and approved filter drawer behavior are locked. Do not modify them.
- Preserve the current Page 2/3/4 matrix behavior and filter semantics while optimizing.
- Sales source of truth remains `RAW_DATA_SALES`; Stock remains sourced from the latest active Drive-imported snapshot. Do not reintroduce Drive-based Sales ingestion.
- Current active Stock snapshot (last verified): `STOCK_SNAP_STK_20261216_130055_b2dc926f`, 477 data rows. Do not refresh/import/clean up again without a concrete reason.

## Page 4 — Stock Monitoring decisions
The user confirms that `QTY / UOM` yields a valid carton quantity. Apply the conversion **per source row before aggregating**:
- Good Stock In Karton = Good Stock Qty / UOM
- BDP In Karton = BDP Qty / UOM
- Closing Stock In Karton = Closing Stock Qty / UOM (or Good Stock In Karton + BDP In Karton only if the source definition confirms Closing Stock is exactly their sum; otherwise use source Closing Stock / UOM).

Aggregate converted carton balances by Subdist/entity + ITEM_CODE/SKU. Do not add raw quantities across different UOMs. Keep the source snapshot as the source of truth and preserve source-level traceability.

### Proposed visible Stock Monitoring columns
Keep the two existing Page 4 sales matrices intact. Put the additional inventory information in the existing horizontally scrollable Stock Monitoring table, not inside the two sales matrices:
1. Subdist / Entity
2. Kode Item
3. Nama SKU
4. Good Stock (Karton) — the requested Stock In Karton
5. BDP (Karton)
6. Closing Stock (Karton)
7. HARGA SKU (lookup by ITEM_CODE from Sheet SKU)
8. DOI
9. DOI Akhir
10. Saran PO (Karton)

The current raw Qty/UOM fields may remain available in a row detail/diagnostic view or be retained in the payload for audit, but should not crowd the main table. Keep the table's horizontal scroll, sticky header/first column, current source/entity filters, SKU mapping filter, and search behavior.

### SKU master and inactive SKU rule
- Lookup the Sheet SKU master by exact `ITEM_CODE`, not by item description.
- Retrieve `HARGA` and `UOM` from the SKU master as authoritative master fields; the stock source UOM may be retained for audit but conversion policy must be explicit.
- HARGA = 0 means inactive SKU per user. Do not estimate a replacement price and do not recommend PO for that SKU.
- Do not calculate stock value from HARGA until its price unit basis (per smallest unit vs per carton) is explicitly confirmed. Carton quantity conversion itself is confirmed by the user.

### DOI and PO calculation design
Preferred consistent unit is cartons:
- Avg Daily Sales (Karton) = sales cartons during the rolling six-month comparison window / number of calendar days in that window (or the agreed active selling days, if the user specifies that basis).
- DOI = Good Stock (Karton) / Avg Daily Sales (Karton per day).
- DOI Akhir = (Good Stock (Karton) + BDP (Karton)) / Avg Daily Sales (Karton per day).
- Saran PO (Karton) = MAX(0, CEILING((Avg Daily Sales × Target DOI) − Good Stock (Karton) − BDP (Karton), 1)).
- If Avg Daily Sales is 0, show DOI as —/N/A and do not generate an automatic PO quantity.
- Target DOI is not yet specified; do not hardcode a value.
- Confirm that the Sales read model exposes SKU-level CARTON by Subdist/entity for the rolling six-month period before implementing DOI. The current Page 4 read path primarily reads sales VALUE; add only the minimum required CARTON field/aggregation.
- PO rounding must always be upward to a whole carton. Never round to nearest or down.

### Layout / scope guardrails
- Preserve the two existing Page 4 matrices (SO and SOO) and their current filters, month/value matrix, GRW columns, subtotal/Grand Total styling.
- Stock Monitoring is a separate section with its own table; do not add all stock columns to both matrices.
- Use concise headers and the existing horizontal scroll to accommodate width. On narrow screens, allow horizontal scrolling rather than shrinking numbers to unreadable widths.
- Keep Page 1 locked; avoid broad CSS changes that affect other pages.

## Performance — unresolved critical work
Latest observed timings from user-provided diagnostics:
- Page 2 initial about 2.2 s; filtered reads about 19.7–21.8 s.
- Page 3 initial about 33.4 s; filtered about 18–24 s.
- Page 4 initial about 51.6 s; filtered about 68.8–110.8 s.
The dominant cost is full-sheet read volume, not aggregation. Page 2 filtered requests still scan the full `P2_OUTLET_FACT`; Page 3/4 read the full `P34_EVENT_FACT`. Next optimization must introduce period/dimension-partitioned prepared read models or equivalent selective reads, then prove parity. Caching alone is not sufficient. Do not claim the 3–5 second goal has been achieved until measured.

## Immediate work order
1. Implement Stock master lookup by ITEM_CODE and carton conversions, preserving null vs zero.
2. Confirm Closing Stock semantics and ensure source-row UOM conversion is correct before aggregation.
3. Confirm target DOI and six-month day basis with the user before activating PO suggestions.
4. Add SKU/entity sales CARTON aggregation for six-month average daily sales; validate against RAW_DATA_SALES.
5. Add the 10-column Stock Monitoring presentation while leaving both matrices unchanged.
6. Validate representative SKU × Subdist rows against source snapshot + Sheet SKU + RAW_DATA_SALES; include inactive HARGA=0 and blank/zero stock cases.
7. Separately optimize Page 2/3/4 full scans using partitioned read models; preserve numeric parity.
8. Run only focused verification. Do not rerun stock import, destructive cleanup, or unrelated Page 1 checks.

## Status and release estimate
Functional scope is substantially built, but the remaining work is release-critical: Stock carton/DOI/PO integration, numeric validation, and Page 2–4 read performance. A reasonable working estimate is **about 80–85% functional completion**, not 80–85% release readiness. The remaining 15–20% contains high-risk integration and performance items; do not present the dashboard as fully finished until those pass.


## 2026-12-17 implementation update
- Page 4 Stock Monitoring now joins the active Stock snapshot to Sheet SKU by exact `ITEM_CODE`; row quantities are converted to cartons by dividing by SKU master UOM. Null quantities and invalid UOMs remain distinct and are not coerced to zero.
- Stock table now shows Subdist, Kode Item, Nama SKU, Good Stock (Karton), BDP (Karton), Closing Stock (Karton), and Value Stock. Value Stock is calculated as Closing Stock (Karton) × SKU HARGA; HARGA=0 is marked inactive.
- Page 4 sales master lookup now uses `ITEM_CODE`, not `SKU` / `PRODUCT_DESC` aliases.
- Syntax checks passed for the four changed runtime files. Live Apps Script execution and production row-level numeric parity remain pending.
- Owner's latest agreed DOI formula: `Value Stock / average six-month sales VALUE × 30`; PO target: 45 days. DOI/DOI Akhir/Saran PO are not yet wired into the table and must be completed/validated before claiming Page 4 stock integration is finished.
- Page 2/3/4 filtered-read performance remains unresolved; target is below 5 seconds per page and must be measured, not assumed. No sales rebuild, stock re-import, or Web App deployment was performed.

- Isolated Page 4 Stock service test: 7/7 assertions passed for carton conversion, Value Stock, blank-vs-zero preservation, and exclusion of unmapped SKU quantities. This does not replace live Apps Script or production data verification.


## 2026-12-17 follow-up — Page 4 matrix now includes stock/DOI/PO
This section supersedes the earlier immediate-work-order statements that DOI/PO were not wired and Stock Monitoring still used the old 10-column layout.
- Page 4 SO and SOO matrices now join the active Stock snapshot by SKU `ITEM_CODE`. Stock balance is identical across SO and SOO for a given SKU; DOI and PO use each matrix's own sales average.
- Matrix fields: Good Stock (Karton), BDP (Karton), Closing Stock (Karton), Value Stock, DOI, DOI Akhir, Saran PO (Karton). Value Stock = Closing Stock carton × SKU HARGA. DOI = Value Stock / AVG 6M VALUE × 30. DOI Akhir = (Good Stock + BDP) value / AVG 6M VALUE × 30. PO target is 45 days and is converted to cartons using SKU HARGA.
- DOI thresholds: <=15 dark green; >15 to <30 light green; 30–50 orange; >50 dark red. Boundary comparisons round to two decimals to avoid floating-point misclassification.
- Stock rows with invalid UOM, incomplete quantities, or HARGA <=0 are not used to calculate DOI/PO. Blank remains different from zero. No stock import or Sales refresh was run.
- Page 3 P34 fact read now fetches 15 of 19 columns required by its aggregators. Page 2/3/4 reuse the already-open database handle for read-index resolution. Page 2 filtered cold path still scans full P2 FACT; <5-second target remains unproven.
- Contract checks passed: stock 7/7; DOI/DOI Akhir/PO fixture; SO/SOO stock parity; DOI threshold boundaries; Page 3 selected-column adapter; syntax for seven runtime files.
- GitHub Actions #1696 succeeded on head `8dd8a25`: syntax, Drive importer contract tests, and `clasp push --force`. This is source push only, not live Web App deployment or production numeric parity.
- Next: live production validation on representative SKU × entity rows, then timed cold/warm reads and parity checks for Pages 2–4. Preserve RAW/P1/INDEX/FACT and do not repeat Sales/Stock imports.

- Final display correction: Stock Monitoring `Nama SKU` takes the authoritative `PRODUCT_DESC` from Sheet SKU, falling back to snapshot `ITEM_NAME` only if master description is blank. GitHub Actions #1699 succeeded on `f5230f4`: syntax checks passed, 296 Drive importer contract tests passed, and 26 Apps Script files were pushed via `clasp push --force`. This still does not deploy a new Web App version or replace live production validation.


## 2026-12-17 — Corrected Page 4 stock quantity contract (owner clarification)
- Active source remains the single latest snapshot `STOCK_SNAP_STK_20261216_130055_b2dc926f`; no snapshot refresh/import was run.
- Good Stock QTY is now defined as source `GOOD_STOCK + CLOSING_STOCK` (the source's Goodstock + Stock Closing fields). The two source quantities are added before presentation.
- BDP remains source BDP QTY. For GMP and DB source/entity rows, BDP is explicitly zero.
- Stock QTY = Good Stock QTY + BDP QTY.
- Stock in Carton = Stock QTY / SKU Master UOM, using exact ITEM_CODE lookup.
- Value Stock = Stock QTY × SKU Master HARGA (not carton quantity × HARGA).
- Stock Monitoring table now displays Good Stock (QTY), BDP (QTY), Stock (QTY), Stock in Carton, and Value Stock.
- Both SO and SOO matrices now display the same five stock measures joined by SKU ITEM_CODE. DOI uses Good Stock value; DOI Akhir and 45-day PO coverage use total Stock value (Good Stock + BDP). SO/SOO sales averages remain mode-specific.
- Null source quantities remain null where required; GMP/DB BDP is an explicit numeric zero. No Sales/Stock import, RAW/P1/INDEX/FACT mutation, or Web App deployment was performed.
- Source commits: `07b86fe` (stock calculation), `d44992a` (matrix join), `ea5edd2` (table labels), `692b69b` (render), `7dfdb85` (diagnostic preservation), `7bac4fa` and `827bd3e` (final rendering and DOI display alignment). Workflow run 1703 passed; final source-sync run 1708 is queued/pending at note time. Do not call the final source push successful until run 1708 completes.
- Live Apps Script row-level parity and runtime timing are still pending. The correction addresses stock measure semantics; it does not by itself prove the slow Page 4 fact-read path is optimized or below the 5-second target.

## 2026-12-17 follow-up — Value Stock unit correction and table polish
- Corrected the earlier incorrect Stock QTY × HARGA calculation. Value Stock is now (Stock QTY / SKU Master UOM) × SKU Master HARGA; Good Stock value uses the same carton conversion on Good Stock QTY. This assumes SKU Master HARGA is price per carton, consistent with the owner's confirmed formula.
- Good Stock remains GOOD_STOCK + CLOSING_STOCK in QTY. Both source components must be present; an incomplete pair remains null rather than treating a missing component as zero.
- DOI remains Good Stock Value / AVG 6M VALUE × 30. DOI Akhir uses total Stock Value (Good Stock + BDP). The 45-day Saran PO is calculated in cartons: MAX(0, CEILING((AVG6 VALUE / 30 × 45 / HARGA) − Stock Carton)); no PO is emitted for invalid/inactive SKU or zero average sales.
- Improved Page 4 table legibility with softer row striping/hover, clearer headers, numeric alignment, and more readable Stock Monitoring layout. Existing SO/SOO grouping, filters, sticky panes, and horizontally scrollable behavior are retained.
- Added focused Node contract tests for carton-based Value Stock, blank/zero handling, invalid UOM, 45-day PO conversion, zero PO coverage, and upward carton rounding. Workflow now runs these tests before clasp push.
- No stock/sales import, RAW/P1/INDEX/FACT write, or Web App deployment was performed. Production row-level parity and runtime timing remain pending after manual Web App deployment.
## 2026-12-17 — Stock order and SO/SOO accordion layout correction
- Stock Monitoring display order is now explicitly fixed to EPM BAC, EPM LSE, GMP BAC, GMP LSE, GMP LGS, DB MBO, DB BAC. Within each entity, rows sort by ITEM_CODE. Entity group starts receive a subtle separator.
- Both SO and SOO matrices continue to use the same shared eight stock columns and the same stock-cell renderer, so stock quantities/value/DOI/DOI Akhir/PO are presented consistently in both modes while their sales averages remain mode-specific.
- Fixed the Brand accordion defect: SKU rows are already generated immediately after their Brand header; the previous click handler incorrectly moved them before the SBU subtotal. The DOM-reordering step is removed, so expanded SKU rows remain directly beneath their own Brand.
- Removed the fixed-height expansion behavior that constrained matrix height. Both matrices now expand naturally when Brand details are opened; no fixed inner height is applied to the expanded matrix area.
- Added regression contracts for entity order, both matrix render paths/shared stock columns, accordion DOM position, and natural-height expansion. No import or RAW/P1/INDEX/FACT mutation.
## 2026-12-17 — Restore Page 4 Good Stock sum and Matrix partial stock rendering
- Corrected the stock balance interpretation: the visible label remains `Good Stock`, while the balance is the sum of snapshot lookups `GOOD_STOCK + CLOSING_STOCK`. Blank component cells contribute zero, matching spreadsheet `SUM` behavior; the two source fields remain independently retained in the returned row payload for auditability.
- Corrected Matrix stock rendering so one SKU with an unavailable conversion/price no longer blanks all eight stock measures for its entire Brand subtotal. QTY, carton, value/DOI, and PO cells now render independently according to the completeness of their own required fields. Unavailable measures remain `—`; they are not coerced to zero.
- Added three regression checks for the blank-safe Good Stock sum and independent Matrix readiness gates (19 assertions total).
- GitHub Actions #1728 completed SUCCESS, including syntax validation, importer contracts, Page 4 stock/PO tests, and `clasp push --force` to Apps Script. This is source push only; user must manually deploy the Web App and verify the live page. No import, refresh, or RAW/P1/INDEX/FACT mutation was performed.

## 2026-12-17 — Correct SKU unit-price valuation and Saran PO carton-price conversion
- Confirmed working business interpretation for this correction: SKU Master HARGA is price per unit; UOM is units per carton. Therefore Stock Value = Stock QTY × unit HARGA (equivalent to Stock Carton × (UOM × unit HARGA)). Good Stock Value uses Good Stock QTY × unit HARGA. Stock in Carton remains Stock QTY ÷ UOM.
- Saran PO now converts unit price to carton price (`UOM × HARGA`) before converting the 45-day sales-value target to cartons and subtracting available Stock Carton. The PO calculation no longer depends on the value-stock readiness flag; it depends on valid AVG 6M, carton price, and available stock cartons.
- Regression tests updated to validate unit-price valuation and carton-price PO. GitHub Actions #1734 completed SUCCESS: 19/19 Page 4 assertions, syntax checks, importer contracts, and `clasp push --force` succeeded.
- No data import, refresh, or RAW/P1/INDEX/FACT mutation. Web App deployment and live Saran PO verification remain the user's manual step.
