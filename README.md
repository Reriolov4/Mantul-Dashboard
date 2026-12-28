# Mantul Dashboard

Production source for the three-page Mantul Sales Dashboard.

## Pages
- **Page 1** — sales performance, target, and BE.
- **Page 2** — sales dashboard, outlet coverage, and customer trends.
- **Page 3** — outlet analysis.

## Data architecture
- `RAW_DATA_SALES` is the canonical transaction source (A:Y).
- `P1_FACT` remains the protected Page 1 fact.
- `P2_EVENT_INDEX` is the validated event-level index derived from RAW.
- `P2_OUTLET_FACT` is the Page 2 read model.
- `P34_EVENT_FACT` is shared by Page 2 carton trend and Page 3 outlet analysis. **Do not delete it when retiring the former Page 4.**

## Refresh
The operational rolling refresh is `refreshMantulRollingTwoMonth()`, which updates the latest two contiguous month partitions and their derived read models. Do not run overlapping refreshes. If an Apps Script execution times out, inspect the maintenance gate before retrying.

## Deployment
Pushes to `perf/page2-single-pass` run Apps Script and embedded browser-JavaScript syntax checks plus the three-page architecture contract, then `clasp push --force`. This synchronizes Apps Script source; it does not create a new Web App deployment version.
