# Mantul Restore Audit — Stage 3 Benchmark Design

Date: 5 December 2026  
Branch: `restore-runtime-stage1-isolated`  
Status: harness committed; isolated source push pending final workflow confirmation; operator runtime benchmark pending.



## 8. Stage 3 — isolated growing-ledger benchmark (approved design, runtime pending)

Approval: on 5 December 2026 the operator approved a **new disposable isolated benchmark sink** and the following predeclared acceptance targets. This approval is limited to the benchmark harness and synthetic writes in that new sink. It does not authorize production integration or any access to production, backup, Stage 2 sink, Maintenance Gate, FACT, restore writer, triggers, or deployment.

### Approved thresholds (must not be relaxed after observing results)
- Measured append-path ScriptLock hold: p95 <= 1,000 ms; maximum <= 2,000 ms.
- Gate-like short-lock probe: p95 wait <= 500 ms; zero timeout results.
- Same-event concurrent same-project race: exactly one ledger row; expected caller outcomes are ACKNOWLEDGED and ALREADY_RECORDED_EXACT.
- Same event ID with different payload: EVENT_ID_PAYLOAD_CONFLICT, with no second append.
- Ambiguous post-flush result: OUTCOME_UNKNOWN; no blind retry; later read-only reconciliation must find the exact row.
- Any failed threshold means **benchmark FAIL / no production consideration**. No post-hoc threshold changes.

### Harness and data boundaries
- New source: `MantulRestoreAuditBenchmarkStage3.gs` (initial commit `7ac161f3e30b6e02e8b0c0b24bf022f4a442d639`; short-lock probe refinement commit `26396580352aab5cb4f2fd30d481faef774c16d5`).
- Hard-pinned Apps Script project ID: `1LUz0g6rrtRZYE5ILCuaJU1urwSTZ8w8GMNNpU-S7kmxa0Bs15VLIdAFC`. Every operator entrypoint checks this project ID.
- The sink is created fresh by `createMantulRestoreAuditBenchmarkSinkStage3()`; its ID is stored in a dedicated Script Property. If the property already exists, the function refuses to create or reuse another workbook.
- The disposable workbook has five independent tabs with synthetic starting ledgers of 0, 100, 500, 1,000, and 5,000 rows. The harness never references the Stage 2 sink ID or any production/backup ID.
- The measured append path retains the full cooperative critical section: event-ID precheck -> append -> flush -> exact read-back. It records lock wait/hold, initial lookup, append/flush/read-back, rows scanned, and outcome.
- Twenty measured appends run per size tab. This is an observational baseline of the existing full-column scan design, not a proposed production implementation.
- Semantic test covers exact replay, same-ID/different-payload conflict, injected exception after flush/before read-back, and later read-only reconciliation.
- Race test prepares one stable event, then requires two independent executions in the same isolated project. Verify exactly one row. This proves only cooperative same-project serialization.
- Short-lock holder/probe functions perform no spreadsheet I/O. Repeat paired probes enough times to assess the agreed p95; one sample alone is not a p95.
- All data is synthetic. No user/customer sales data is copied.

### Operator sequence (isolated Apps Script project only)
1. Run `createMantulRestoreAuditBenchmarkSinkStage3()` once. Confirm `ok:true`, `BENCHMARK_SINK_READY`, and the new spreadsheet ID/URL. Do not substitute any existing spreadsheet.
2. Run `runMantulRestoreAuditLedgerBenchmarkStage3()`. Capture the full JSON report and compare each size's lock-hold p95/max with the approved thresholds.
3. Run `testMantulRestoreAuditBenchmarkSemanticsStage3()`; expect exact replay, conflict, ambiguous outcome, and read-only reconciliation to pass.
4. Run `prepareMantulRestoreAuditBenchmarkRaceStage3()`; launch `runMantulRestoreAuditBenchmarkRaceStage3()` twice from independent executions within the instructed overlap window; then run `verifyMantulRestoreAuditBenchmarkRaceStage3()`.
5. Repeat `holdMantulRestoreAuditBenchmarkLockStage3()` and `probeMantulRestoreAuditBenchmarkShortLockStage3()` as paired concurrent executions, collecting enough probe samples to calculate p95 and timeout count. Expected probe status is LOCK_ACQUIRED and wait <= 500 ms.
6. Stop on any unexpected result. Do not clear rows, retry ambiguous appends, repurpose the workbook, or connect the harness to another sink.

### Known measurement limitation
The harness measures the baseline O(N) full-column event-ID scan while preserving lock serialization. It is intentionally not an optimization. A pass would establish only that this particular isolated workload met the approved limits at the tested row counts and under tested same-project concurrency; it would not prove global uniqueness, production safety, or acceptable behavior beyond 5,000 rows. A failure is useful evidence to redesign lookup/storage before production.

### Production boundary
Stage 3 is not production readiness. No production restore writer, Gate integration, ledger migration, datastore connection, trigger, deployment, FACT access, backup access, refresh/build/import, or production operation is authorized. Production restore remains **NOT READY**.


## Decision record

The Stage 2 adapter passed isolated correctness and same-project cooperative concurrency tests, but its measured ScriptLock hold was approximately 2.9–3.9 seconds on a small sink. Static review found an O(N) full EVENT_ID-column scan inside the project-wide ScriptLock. The Stage 3 benchmark measures that baseline at increasing ledger sizes before any production design decision.

The approved acceptance thresholds are fixed before execution:
- lock hold p95 <= 1,000 ms;
- lock hold maximum <= 2,000 ms;
- short-lock probe p95 wait <= 500 ms;
- zero short-lock probe timeouts;
- no duplicate row in the tested same-project race;
- conflict and ambiguous-write semantics remain fail-closed.

These thresholds are not production SLOs. They are the user's approved experimental gates for this isolated test only.


## Runtime result — 5 December 2026: FAIL / STOP

The operator ran the ledger benchmark on disposable sink `1DWTnK9_PI5DRewWdYOHNJpLEGDAsrW61yq1O7FubH5w`. All 100 synthetic appends completed as ACKNOWLEDGED, but this is harness completion, not acceptance.

| Initial ledger | Lock hold p50 | p95 | Max | Result |
|---:|---:|---:|---:|---|
| 0 | 579 ms | 1,616 ms | 1,810 ms | FAIL p95 |
| 100 | 603 ms | 1,301 ms | 1,428 ms | FAIL p95 |
| 500 | 591 ms | 1,034 ms | 1,114 ms | FAIL p95 |
| 1,000 | 766 ms | 1,133 ms | 2,064 ms | FAIL p95 and max |
| 5,000 | 1,224 ms | 1,831 ms | 1,916 ms | FAIL p95 |

The predeclared thresholds remain lock-hold p95 <= 1,000 ms and maximum <= 2,000 ms. All five sizes fail p95; L1000 also fails max. Therefore Stage 3 performance gate is **FAIL** and the stop rule applies. Do not run the remaining semantic, race, or short-lock runtime tests at this checkpoint. Do not append more data, clear/reseed, or reuse the disposable sink.

Lookup p50/p95 rises from 72/96 ms at L0 to 298/471 ms at L5000. Rows scanned p50 reaches 10,019 at L5000 because both precheck and post-write exact readback scan the ledger. L5000 lock-hold p50 is already 1,224 ms. Low lock wait does not compensate for excessive lock hold. `ok:true` / `LEDGER_BENCHMARK_COMPLETE` indicates harness execution completed, not that performance thresholds passed.

Next engineering work is offline source/design review to reduce Spreadsheet I/O under ScriptLock and bound lookup while preserving cooperative atomic precheck -> append -> flush -> exact readback. An index remains an acceleration hint, never a uniqueness constraint. If out-of-project/manual writers cannot be excluded, evaluate a transactional datastore with an enforced unique key. Any new optimization benchmark requires a separate plan/approval and a new disposable sink. No production/backup/Stage 2/Gate/FACT/restore writer/trigger/deployment/production mutation was accessed. Production restore remains **NOT READY**.
