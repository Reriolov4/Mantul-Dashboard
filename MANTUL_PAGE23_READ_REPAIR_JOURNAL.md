# Page 2–3 Read Projection Repair Journal

Date: 2026-12-29
Branch: `perf/page2-single-pass`

## Defects found

1. `Page2Service.gs` — `page2Read_` built source column blocks for A:C, F:G, I:K, M:M, and O:V. The field resolver also requested `CUSTOMER CODE` from zero-based column 13 (sheet column N), but N was not included in any read block. As a result, raw/index fallback reads could produce blank customer codes, breaking valid AO/EC identity aggregation.
2. `Page3Service.gs` — both the cached and non-cached `P34_EVENT_FACT` readers omitted column D (CUSTOMER CODE) and column M (SALESMAN) from their projections. The Page 2 carton trend adapter reads customer code at row index 3, so omitting D could discard all customer rows from that trend. The missing M also left the shared row adapter incomplete.

## Changes

- Page 2 raw/index read projection now reads M:N together.
- Both Page 3 shared-fact reader paths now include A:D and E:M, preserving CUSTOMER CODE and SALESMAN at their expected row indexes.
- Added `testPage3ReadProjectionDiagnostics()` to report non-sensitive counts for populated customer code, salesman, team, and carton fields without writing any data.
- `scripts/test-three-page-contract.js` now asserts these projection ranges and both Page 3 reader paths, preventing regression.

## Safety

- No spreadsheet rows, formulas, script properties, caches, triggers, sales facts, RAW data, or deployments were changed by these source edits.
- No sales rebuild was run.
- Production data integrity and live Web App rendering still require the runtime diagnostics and browser verification after the source push.

## Commits

- Page 2 projection fix: `60e13acc67cfbfba1004cd1a8824ca8cabf55fbc`
- Page 3 fact projection fix: `68f7a6638b4b59890fbb21a1efcdb3eb46ab8ef6`
- Regression checks: `551a2199f8d7f2e1d2dfd3c087afbdd55d05a05f`
- Regression matcher correction: `f23043d87f716ec3afb2f58c4242f1676431c1c3`
- Page 3 read diagnostics: `64064a8cb9e25fc4c892ef88cc8a56b139be8038`
- Regression contract requirement for Page 3 diagnostics: `553cd63131c061318f5c3ea1fd93ae79693e3038`

## Verification status

GitHub Actions was observed queued for the regression-test commit. The final matcher-correction commit was made afterward; check the latest run for that commit before treating validation and `clasp push` as complete. A successful source push is not the same as a new Web App deployment.


## Follow-up performance optimization — 2026-12-29

- Page 3 filter metadata is now cached independently by the validated P34 read-model version. New filter combinations no longer rebuild identical years/month/date/PIC/brand/subbrand/category options from all FACT rows.
- Customer names are removed from the initial Page 3 metadata payload and fetched only when the Customer filter is opened. The complete customer filter remains available.
- Page 3 filtered-response cache TTL increased from 90 to 900 seconds. Cache keys remain tied to the source version, so a new FACT build produces a new namespace.
- Added `warmMantulPage23Caches()` to prebuild Page 2 and Page 3 source JSON caches and initial dashboard payloads under Maintenance Gate read leases. It writes cache files/properties only; no spreadsheet rows, formulas, triggers, P1_FACT, RAW_DATA_SALES, or rolling-refresh logic are changed.
- Page 1, sales calculations, and FACT projections remain unchanged.
- After source sync and Web App deployment, run the warm-up once to remove the cold-cache penalty, then compare server and browser response times.
