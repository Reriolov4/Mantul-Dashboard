# Mantul Audit EVENT_ID Index Orchestration — V17 Handoff

**Date:** 7 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Code correction:** `4f6b3d0884066d9733c783ed18b225ca628e6e56`  
**Fake lifecycle assertion update:** `124099b91482e5b4995428caf4f152aa2c4d9340`  
**Journal update:** `4ebbab13b4f37f3273a2016ed89e88114662ca94`  
**Design note update:** `3eff696bd48da0f73f55c7cd12bb6f4ca2988bf4`

## V17 finding

The public append and read-only reconciliation return paths were audited for
status, ACK, retry, dispatch, and append-attempt consistency.

One concrete inconsistency was found in reconciliation: the early
`INPUT_OR_CONFIG_INVALID` and `PREFLIGHT_FAILED` returns omitted
`automaticRetry`, while later outcomes explicitly returned
`automaticRetry:false`. This did not mean a retry was being attempted, but
made the public response contract incomplete.

## Changes

- Both reconciliation early exits now explicitly return
  `automaticRetry:false`.
- Existing fake lifecycle assertions for invalid validator/input, invalid
  config, and preflight failure now verify the explicit false value.
- Test count remains unchanged: reconciliation lifecycle remains 24 cases.
- Updated orchestration journal and design contract note.

## Source audit conclusions

- Append ACK is limited to `ACKNOWLEDGED` after exact two-sided raw readback
  and verified lock release, or `ALREADY_RECORDED_EXACT` after exact replay
  verification and verified lock release.
- All other public append outcomes are normalized to
  `acknowledged:false` and `automaticRetry:false`.
- Locked-body outcomes before dispatch identify `appendAttempted:false`;
  uncertain/unverified outcomes after the dispatch boundary identify
  `appendAttempted:true`. The outer catch treats `MAY_HAVE_STARTED`
  conservatively.
- Reconciliation is read-only and its public boundary forces
  `acknowledged:false` and `automaticRetry:false`; no write dispatch occurs.

## Verification state

V17 consolidated workflows #614 / run `47836007293` and #615 /
run `47836028079` both completed **SUCCESS**. Both runs passed:

| Suite | Result |
|---|---:|
| Design contract | 79/79 |
| Outer orchestration | 13/13 |
| Locked-body | 19/19 |
| Append lifecycle | 47/47 |
| Read-only reconciliation lifecycle | 24/24 |
| Fake SpreadsheetApp preflight | 16/16 |
| Config validation | 9/9 |
| Adapter static checks | 8/8 |

Both workflows also completed the isolated Apps Script source push step.
This is source synchronization only; the adapter was not invoked in Apps
Script runtime. No production, backup, FACT, Gate, restore-writer, trigger,
cache, or deployment access/mutation occurred. This verification does not
establish exactly-once delivery or production restore readiness.

## Next bounded step

Run the consolidated fake-only test suite against the V17 branch state and
record exact suite counts/results. If it passes, verify isolated Apps Script
source synchronization. Continue with an external result-contract audit only
after inspecting the actual caller/orchestrator integration source; do not
infer caller semantics from adapter return objects alone.

## Hard boundaries

- No adapter runtime invocation; no sink creation.
- No production, backup, FACT, Maintenance Gate, restore-writer, trigger,
  cache, or deployment access/mutation.
- No runtime permission request.
- Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized.
- Production restore remains **NOT READY**.
- CI source synchronization is not adapter runtime execution.
