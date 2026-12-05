# Mantul Restore Audit — Stage 4 Optimization Design (Offline)

Date: 5 December 2026  
Branch: `restore-runtime-stage1-isolated`  
Status: Candidate A implemented and fake contracts PASS; Stage 4 disposable-sink performance experiment explicitly approved, source harness prepared; real sink/runtime benchmark pending.

## 1. Why Stage 3 stopped

Stage 3's predeclared performance gate failed at every tested ledger size. Lock-hold p95 was 1,616 / 1,301 / 1,034 / 1,133 / 1,831 ms for starting ledgers of 0 / 100 / 500 / 1,000 / 5,000 rows. The 1,000-row case also exceeded the 2,000 ms maximum (2,064 ms). The benchmark must remain FAIL; no threshold is changed retroactively.

Source review confirms the dominant avoidable work:
- `mantulAuditBM3Append_()` performs a full event-ID scan before append and another full scan after flush.
- `mantulAuditBM3Find_()` reads every ID in the tab; on a match it then reads the matching full row separately.
- Stage 3 already opens the spreadsheet and validates the selected tab/header before each append enters ScriptLock. Therefore Stage 3 isolated the critical section from open/layout setup, but the two full scans remain.
- Stage 2 is less efficient: `mantulAuditRT2Sheet_()` opens the spreadsheet, validates tab layout and reads the header after acquiring ScriptLock.

## 2. Invariants that must not change

For cooperating writers in one Apps Script project, keep the entire duplicate decision and append serialized under the same project ScriptLock:

1. Acquire ScriptLock.
2. Check the authoritative event-ID location for the deterministic event ID.
3. If one exact row exists, return `ALREADY_RECORDED_EXACT`; if the ID exists with another payload, return conflict; if multiple rows exist, fail closed.
4. If absent, append exactly once.
5. Call `SpreadsheetApp.flush()` before releasing the lock.
6. Read back the exact newly written row and compare the complete immutable envelope.
7. Return `ACKNOWLEDGED` only after exact read-back. If the append may have happened but cannot be confirmed, return `OUTCOME_UNKNOWN`; never blindly retry.
8. Release the lock in `finally`.

Do not release the lock between precheck and append. Do not treat Script Properties, a cache, or a secondary index as a uniqueness constraint. Do not claim global exactly-once: this protocol can serialize only cooperating writers in the same script project.

## 3. Candidate optimization A — remove redundant work first

This is the smallest change and should be measured independently before adding partitioning.

### Immutable setup outside ScriptLock
- Resolve the configured, pinned spreadsheet ID.
- Open the spreadsheet and resolve the expected tab.
- Validate spreadsheet identity, tab identity, and static header/schema before acquiring ScriptLock.
- Pass the already-resolved sheet handle into the append transaction.

This follows the Stage 3 arrangement and removes Stage 2's open/layout/header calls from the critical section. It does not protect against manual/external schema edits; those actors are outside the cooperative lock boundary and must remain an explicit operational limitation.

### One authoritative precheck + direct-row read-back
- Under ScriptLock, read the selected tab's current last row and perform the authoritative event-ID precheck.
- If absent, calculate `appendRow = lastRow + 1` while still holding the lock.
- Write the complete seven-column row to that exact row, flush, then read back only `appendRow` across all seven columns.
- Compare every field and the canonical payload/envelope. Do not run a second full event-ID scan after the write.
- Because the lock excludes other cooperating writers, direct read-back of the exact row is sufficient to acknowledge this writer's append. It does not detect a simultaneous manual or out-of-project duplicate; no Sheets/ScriptLock design can claim that protection.

Expected benefit: remove one O(N) scan and its range calls from every successful append. The remaining precheck is still O(N), so this alone is not a long-term bounded lookup strategy.

## 4. Candidate optimization B — deterministic ledger partitioning

If candidate A still misses the latency gate, evaluate a clean, sharded restore-audit sink in a separately approved disposable project/sink.

- Use a fixed, versioned shard count (candidate: 64 tabs) and a deterministic bucket derived from the event ID, e.g. the first fixed-width hexadecimal segment of the SHA-256 event ID modulo the shard count.
- Every writer and read-only reconciler must use the same versioned routing function. The same event ID must always map to exactly one shard.
- Under the same project ScriptLock, scan only the selected shard for the event ID; append to that shard; flush; read back the exact appended row.
- Detect duplicate IDs within the selected shard and fail closed. Preserve full-envelope comparison for exact replay versus payload conflict.
- Keep a read-only logical view/export that can combine shards for audit review; it is not used as the write-path uniqueness mechanism.
- Do not add a Script Properties event-ID-to-row map as an authoritative index. A stale/missing property after an ambiguous write could cause a duplicate append. Any optional index is only a hint and cannot bypass the shard's authoritative precheck.

A clean new sink is required for this experiment. Do not migrate or reuse the failed Stage 3 workbook, Stage 2 sink, or the existing Maintenance Gate operational audit ledger. Existing unsharded ledger migration would require a separate verified migration plan and is out of scope.

## 5. Alternatives and decision

| Option | Assessment |
|---|---|
| Keep full-column scan before and after append | Rejected: Stage 3 measured p95 failure at every size. |
| Release ScriptLock between precheck and append | Rejected: reintroduces the duplicate race. |
| Script Properties/cache index as the sole precheck | Rejected: not atomic with Sheets append; ambiguous failure can leave a missing/stale index. |
| TextFinder over the entire ledger | Possible experiment, not assumed bounded or fast; must be benchmarked and cannot be described as O(1) without evidence. |
| Candidate A: direct exact-row read-back | Recommended first; minimal protocol change, removes redundant post-write scan. |
| Candidate B: deterministic shards + direct exact-row read-back | Recommended if A does not meet latency target; bounds ordinary lookup to one partition, subject to skew and shard growth. |
| Transactional datastore with enforced unique key / create-if-absent | Required alternative if manual, external, or cross-project writers cannot be excluded and duplicate rejection is a hard requirement. |

The existing `MaintenanceGateAdapter.gs` operational audit writer is not a substitute: it has no event-ID deduplication and holds the same project-wide ScriptLock during spreadsheet open, schema check, append, flush, and read-back. Do not integrate the Stage 2 restore adapter unchanged or silently repurpose the Gate ledger.

## 6. Stage 4 experiment plan — approval received for Candidate A performance benchmark

The user explicitly approved one new disposable Stage 4 sink and a real Spreadsheet performance benchmark in the pinned isolated project. Approval does not extend to production, backup, Gate, FACT, restore-writer integration, deployment, or semantic/race testing after a performance pass.

If approved later:
1. Implement candidate A only in a separately pinned isolated Apps Script project; add fake contract tests for row-number capture, exact direct-row read-back, replay, payload conflict, duplicate precheck, and ambiguous post-flush outcome.
2. Static review the full critical section and confirm no nested ScriptLock calls.
3. Create a brand-new disposable synthetic sink. Do not reuse prior sinks.
4. Run performance-first trials across predeclared ledger sizes, with both balanced and deliberately skewed shard distributions if candidate B is tested. Include concurrent same-project short-lock probes to measure impact on other ScriptLock users.
5. Preserve the existing experimental target of lock-hold p95 <= 1,000 ms and max <= 2,000 ms unless a new target is explicitly agreed **before** collecting measurements. Any failure stops that experiment; no post-hoc threshold relaxation.
6. Only after performance acceptance, run isolated semantic, same-project race, conflict, ambiguity/reconciliation, and lock-timeout tests.
7. Publish evidence and a new readiness review. Production integration remains a separate decision and requires separate explicit approval.

## 7. Current decision and safety boundary

- Stage 3 remains **FAIL / STOP** and its workbook is immutable evidence.
- Stage 2 isolated correctness/concurrency tests remain PASS, but its O(N) lookup and observed 2.9–3.9 second lock holds make it unsuitable for direct production integration.
- This document is an offline design proposal only. No Apps Script source, spreadsheet, Script Property, ScriptLock, trigger, Gate, backup, FACT, restore writer, production data, deployment, or audit ledger was accessed or changed for this review.
- Production restore remains **NOT READY**.
- Continue the existing architecture; the evidence does not justify a rebuild.


## 8. Candidate A implementation checkpoint — 5 December 2026

User approved implementation of Candidate A in the pinned isolated Apps Script project only. This approval does not authorize a sink creation, spreadsheet runtime write, production integration, Gate integration, or deployment.

- Added `MantulRestoreAuditStage4CandidateA.gs`, commit `c20de2f581b2bba5cc8c4bb283b18b2be1eae480`.
- Adapter entrypoint is pinned to isolated script ID `1LUz0g6rrtRZYE5ILCuaJU1urwSTZ8w8GMNNpU-S7kmxa0Bs15VLIdAFC`.
- Runtime entrypoint fails closed with `SINK_NOT_CONFIGURED` until a dedicated Stage 4 sink ID is explicitly provisioned in the isolated project's Script Properties. This source file does not create a spreadsheet or set the property.
- Candidate A resolves the sheet handle and validates workbook identity, one-tab layout, and exact seven-column header before acquiring ScriptLock.
- Under the same project ScriptLock, it performs one authoritative EVENT_ID precheck, captures `appendRow`, writes the seven-column envelope, flushes, then reads back exactly that row. It does not run a second full-ledger scan after the write.
- The existing Stage 2 canonical event validation/row-serialization helpers are reused as pure envelope functions; no Stage 2 sink ID/property is referenced by Candidate A.
- Duplicate ID rows fail closed; exact replay returns `ALREADY_RECORDED_EXACT`; same ID/different envelope returns `EVENT_ID_PAYLOAD_CONFLICT`; append uncertainty/readback failure returns `OUTCOME_UNKNOWN` and never triggers a blind retry.
- Added fake-only contract entrypoint `testMantulRestoreAuditCandidateAContractsStage4()`. It covers setup-before-lock, append-row capture, one precheck scan, direct-row readback while locked, flush under lock, exact replay, payload conflict, duplicate precheck, ambiguous post-flush, later read-only reconciliation, and direct-readback failure. The fake suite performs no real SpreadsheetApp, PropertiesService, or LockService access.
- Static source review is still required before runtime experiments. The fake suite, even if it passes, cannot establish real Apps Script lock timing or Spreadsheet latency.
- No Stage 4 sink has been created; no Stage 4 runtime test has been run. The failed Stage 3 sink remains untouched evidence.
- Next approved boundary: static review and fake-only contract test in the isolated project. Creating a new disposable Stage 4 sink and running performance-first real Spreadsheet trials still requires separate explicit approval. Performance acceptance must retain the predeclared p95 <= 1,000 ms and max <= 2,000 ms thresholds; any failure stops the experiment.
- Production restore remains **NOT READY**. No production/backup/Gate/FACT/restore writer/trigger/deployment/production mutation is authorized.


## 9. Stage 4 Candidate A performance harness — 5 December 2026

User approval received to create exactly one new disposable Stage 4 sink and run a performance-first real Spreadsheet experiment in the pinned isolated Apps Script project.

### Source and safeguards
- Added `MantulRestoreAuditStage4CandidateABenchmark.gs`; the source is pinned to isolated script ID `1LUz0g6rrtRZYE5ILCuaJU1urwSTZ8w8GMNNpU-S7kmxa0Bs15VLIdAFC`.
- Sink bootstrap `createMantulRestoreAuditStage4CandidateASink()` creates one new spreadsheet with exactly one `AUDIT_EVENTS` tab and the seven expected headers. It refuses to create another sink when the Stage 4 sink property is already set.
- The benchmark uses one monotonically growing ledger, preserving all synthetic seed and measured rows. It targets baselines 0, 100, 500, 1,000, and 5,000; adds 20 measured Candidate A appends at each baseline; never clears, truncates, or reuses a prior Stage 2/3 sink.
- Each measured append calls the actual Candidate A runtime wrapper. The wrapper resolves/validates the sheet before the project ScriptLock; inside one lock it performs one authoritative EVENT_ID precheck, append, flush, and exact direct-row readback.
- The harness stops on the first non-ACKNOWLEDGED append or lock-hold threshold failure. It never retries an ambiguous append and marks the run state to prevent rerun/reseed.
- Lock-hold thresholds remain fixed: p95 <= 1,000 ms and max <= 2,000 ms. The percentile uses nearest-rank calculation. No threshold will be relaxed after seeing results.
- Only if all five ledger-size trials pass does the harness permit 20 same-project short-lock contention probes. Each probe requires an overlapping one-second lock holder; non-overlapping samples are rejected, not counted. Threshold remains p95 wait <= 500 ms and zero timeouts.
- A timeout during a short-lock probe stops the probe sequence. The final summary passes only with exactly 20 overlapping samples, zero timeouts, and p95 <= 500 ms.
- No semantic, race, fault-injection, migration, or production integration tests are included in this approval. Any such next phase requires a separate decision after performance results.
- The one Stage 4 sink and its synthetic contents are immutable benchmark evidence after execution. Do not clear or reuse it.

### Operator sequence
1. Verify the source-sync workflow for the latest benchmark source commit has completed SUCCESS, including the isolated Apps Script push step.
2. Run `createMantulRestoreAuditStage4CandidateASink()` exactly once in the isolated Apps Script editor; capture the complete log and new spreadsheet ID.
3. Only after `STAGE4_CANDIDATE_A_SINK_READY`, run `runMantulRestoreAuditStage4CandidateAPerformance()` exactly once; capture the full JSON log. Do not rerun if it returns an error, STOP, or ambiguous outcome.
4. If and only if it returns `LEDGER_PASS_PENDING_SHORT_LOCK_PROBES`, run `prepareMantulRestoreAuditStage4CandidateAShortLockProbes()` once.
5. Collect 20 paired holder/probe samples. Run `holdMantulRestoreAuditStage4CandidateAShortLock()`; about 500 ms after its `LOCK_HELD_1000MS` log, run `probeMantulRestoreAuditStage4CandidateAShortLock()` in a separate independent execution. Repeat until 20 valid overlapping samples are recorded. A `PROBE_NOT_OVERLAPPED_WITH_HOLDER` is not a sample; repeat the pair. Any timeout stops.
6. Run `summarizeMantulRestoreAuditStage4CandidateAShortLockProbes()` once and capture the full log.
7. Stop after the performance gate. Do not run semantic/race/fault-injection tests or integrate into production without separate approval.

### Current checkpoint
- Candidate A fake contract suite: PASS, 21/21, no failures.
- New benchmark harness source is committed and being synchronized to the isolated Apps Script project; no sink has yet been created and no real Spreadsheet benchmark has run.
- Stage 3 remains FAIL/STOP and its sink remains immutable evidence. Stage 2 sink is not reused.
- Production restore remains NOT READY. No production, backup, Gate, FACT, restore writer, trigger, deployment, or production mutation is authorized.


## 5 Desember 2026 — Stage 4 Candidate A ledger benchmark FAIL / offline diagnosis

### Runtime evidence
- Operator menjalankan `runMantulRestoreAuditStage4CandidateAPerformance()` sekali pada sink Stage 4 `1ywlljeW8knLnAK0bd-SAJZ0WZjDdBDufun6VeMKyB2k`.
- Hanya baseline L0 yang dimulai; 20/20 append berstatus `ACKNOWLEDGED`. Final data rows 20.
- Lock hold L0: p50 633 ms, p95 1.476 ms, maksimum 1.631 ms. Threshold pra-tetap p95 <= 1.000 ms gagal; maksimum <= 2.000 ms lulus. Harness berhenti dengan `LOCK_HOLD_THRESHOLD_FAIL_L0`; L100/L500/L1000/L5000 tidak dijalankan.
- Lookup p95 315 ms; append+flush+direct-readback p95 1.157 ms; wrapper wall p95 2.040 ms. Percentile antar-metrik tidak boleh dikurangkan satu sama lain untuk mengklaim waktu komponen tertentu karena sampel p95 dapat berasal dari trial berbeda.
- Short-lock probes tidak dijalankan. Sink berisi 20 row sintetis dan harus dipertahankan immutable; jangan clear, reuse, append manual, atau rerun benchmark. Script Property run state menghentikan rerun.
- Seluruh safety flags false untuk production, backup, Stage 2/3 sink, Gate, FACT, restore writer, trigger, deployment, dan production mutation. Tidak ada exactly-once global yang diklaim.

### Keputusan
- Stage 4 Candidate A performance gate: **FAIL / STOP di L0**. Production restore tetap **NOT READY**.
- Jangan menjalankan short-lock, semantic, race, fault-injection, atau benchmark ulang pada sink ini. Tidak ada integrasi Gate/restore writer atau deployment.
- Source review menunjukkan satu panggilan `getLastRow()` tambahan setelah precheck yang dapat dihindari. Candidate A direvisi untuk memakai snapshot `pre.lastRow` sebagai append row; ini menghapus satu Spreadsheet service call dari critical section, tetapi belum diasumsikan cukup untuk melewati threshold.
- Candidate A dan benchmark harness kini merekam komponen terpisah: precheck getLastRow, EVENT_ID read, matching-row read, setValues, flush, dan direct-row readback. Hasil komponen ini belum diukur pada runtime; source instrumentation baru disiapkan.
- Prioritas diagnosis adalah memisahkan biaya write/flush/readback. Sharding bukan langkah pertama: L0 yang kosong tetap gagal dan p95 append/flush/readback lebih besar daripada p95 lookup, meskipun percentile tersebut tidak bisa dibandingkan secara aritmetika untuk menentukan komponen dominan secara pasti.

### Validasi berikutnya
1. Verifikasi source-sync workflow untuk Candidate A instrumentation dan benchmark reporting.
2. Jalankan hanya `testMantulRestoreAuditCandidateAContractsStage4()` (fake-only) setelah source sync; target test count bertambah karena assertion penghematan getLastRow dan granular timing fields.
3. Jangan jalankan runtime append atau benchmark. Sink Stage 4 yang gagal tetap immutable.
4. Siapkan desain kandidat berikutnya berdasarkan pengukuran komponen. Untuk mengukur ulang secara nyata dibutuhkan satu sink disposable baru dan persetujuan terpisah; jangan membuat sink sekarang.


### Verifikasi source sync dan instruksi operator — 5 Desember 2026
- Candidate A instrumentation commit `29ebd5f69fbcf6a5da9f39423e41ee4d0798ff74`: workflow `47497926192` SUCCESS; isolated Apps Script push step SUCCESS.
- Benchmark component reporting commit `363a9e27fa7794a071ad42c16c4c41e1968523e5`: workflow `47497932123` SUCCESS; isolated Apps Script push step SUCCESS.
- Stage 4 design commit `3a8f74afaac7da27b31db5f5daa42ba00b0565be`: workflow `47497958732` SUCCESS; isolated Apps Script push step SUCCESS.
- Handoff commit `71fa0d22d858c5a87c2c4976224fd79914f8ea38`: workflow `47497966755` SUCCESS; isolated Apps Script push step SUCCESS.
- Journal commit `0bf962a9bc744c9e5c0a07430f4030f504979202`: workflow `47497973701` SUCCESS; isolated Apps Script push step SUCCESS.
- Runtime source now emits granular timing for precheck getLastRow, EVENT_ID read, matching-row read, setValues, flush, and direct-row readback. Benchmark harness aggregates these fields in future approved benchmark runs.
- Fake contract suite now has 24 assertions. Operator next action: run only `testMantulRestoreAuditCandidateAContractsStage4()` and send the complete log. This test is fake-only; it does not access real SpreadsheetApp, LockService, Script Properties, or any sink. Do not run append or benchmark functions.
- Stage 4 benchmark sink `1ywlljeW8knLnAK0bd-SAJZ0WZjDdBDufun6VeMKyB2k` remains immutable evidence with 20 synthetic rows. No new sink is authorized or created. Production restore remains NOT READY.


## 10. Candidate A2 — correctness-preserving diagnostic design (5 December 2026)

### Decision
Candidate A2 begins as an offline design and measurement plan, not a runtime implementation. The Candidate A performance failure at L0 proves that the current lock-hold target is not met even with an empty ledger. Therefore, ledger sharding or lookup optimization alone cannot be assumed to solve the observed failure.

**Do not move direct-row readback outside ScriptLock in Candidate A2.** After flush, a second cooperating writer could acquire the project lock and perform its authoritative precheck before the first writer has completed readback. Unless Apps Script/Sheets visibility semantics are independently established for this exact sequence, a stale or incomplete precheck could permit a duplicate append. The current correctness boundary therefore remains:
1. acquire the same-project ScriptLock;
2. perform authoritative EVENT_ID precheck;
3. append the seven-column envelope;
4. flush;
5. direct-read the exact appended row;
6. acknowledge only an exact envelope match;
7. release lock in finally.

No step may be moved outside this lock merely to improve the benchmark. No blind retry is permitted after an ambiguous append.

### Evidence and limits
- Candidate A L0: 20/20 append operations returned ACKNOWLEDGED, but the performance gate failed: lock-hold p95 1,476 ms against <= 1,000 ms; max 1,631 ms against <= 2,000 ms.
- Lookup p95 was 315 ms and append/flush/direct-readback combined p95 was 1,157 ms. These are independently calculated percentiles and must not be subtracted to infer a component duration.
- Granular instrumentation now exists in source for getLastRow, EVENT_ID range read, matching-row read, setValues, flush, and direct-row readback. Those granular runtime values have not yet been collected.
- Candidate A sink `1ywlljeW8knLnAK0bd-SAJZ0WZjDdBDufun6VeMKyB2k` contains 20 synthetic rows and remains immutable. Do not clear, append, reuse, or rerun it.
- Stage 3 and Stage 2 sinks remain immutable and are not candidates for reuse.

### Candidate A2 investigation sequence
1. **Offline source audit:** map each measured timer to the exact Spreadsheet service call and confirm timing boundaries do not overlap or omit lock-release time.
2. **Measurement plan review:** define per-trial records so component timings are retained for every individual append, not only separate percentile summaries. Preserve raw samples and calculate nearest-rank percentiles from those samples.
3. **Fresh disposable measurement approval:** before any new real Spreadsheet measurement, obtain separate explicit approval for exactly one new sink and one isolated performance-only run. Do not create it as part of this offline design step.
4. **Performance-first measurement:** use the existing predeclared thresholds (lock-hold p95 <= 1,000 ms; max <= 2,000 ms). Stop on first threshold failure or ambiguous append. No semantic/race/fault tests follow a failed performance gate.
5. **Select optimization only from evidence:**
   - If precheck dominates at larger ledgers, evaluate deterministic partitioning as a separate candidate; it cannot solve L0 write-path latency.
   - If setValues/flush dominates, evaluate a different write primitive or request shape in an isolated prototype while retaining the same lock and exact acknowledgement semantics.
   - If direct readback dominates, retain it inside the lock unless a separately reviewed protocol proves that moving it cannot expose a duplicate window.
   - Do not use Script Properties/cache as an authoritative uniqueness index.
6. **Review and approval:** publish a protocol diff, threat/race analysis, and fake contracts before any runtime implementation. Any real sink, benchmark, semantic/race test, integration, or production action remains separately gated.

### Candidate A2 acceptance invariants
- Same-project cooperating writers remain serialized across precheck, append, flush, and exact readback.
- Exact replay returns `ALREADY_RECORDED_EXACT`; same ID/different envelope returns `EVENT_ID_PAYLOAD_CONFLICT`; duplicate IDs fail closed.
- `ACKNOWLEDGED` requires complete seven-field exact readback.
- Any post-append uncertainty returns `OUTCOME_UNKNOWN`; no blind retry.
- Lock release is guaranteed in finally.
- No global or cross-project exactly-once claim.
- No production, backup, Maintenance Gate, FACT, restore-writer, trigger, deployment, or production mutation access.

### Current disposition
Candidate A remains **PERFORMANCE FAIL / STOP**. Candidate A2 is **DESIGN / OFFLINE REVIEW ONLY**. Production restore remains **NOT READY**. No source runtime, sink, Script Property, lock, spreadsheet, trigger, or deployment was changed by this design update.


### 10.1 Static audit of timing/reporting implementation — 5 December 2026

Review of the current Candidate A and benchmark source identified two reporting limitations:

1. **Raw per-trial component timings are discarded.** The benchmark collects each append result in outcomes, then emits independent percentile summaries for getLastRow, ID read, matching-row read, setValues, flush, and direct readback. The final report does not retain the per-trial timing tuples. Therefore, it is not possible to correlate component durations within the same append or calculate paired per-trial totals from the final JSON.
2. **Reported lockHoldMs stops before releaseLock().** Candidate A calculates Date.now() - acquired while constructing each return object; JavaScript then executes finally { lock.releaseLock(); }. The metric therefore excludes the release call itself. The current threshold metric is a useful approximation of the protected body duration, but must not be labelled as full acquire-to-release hold duration.

Additional timer boundary notes:
- getLastRow, EVENT_ID range read, matching-row range read, setValues, flush, and direct-row readback are individually timed around their respective calls.
- writeVerifyMs starts before setValues and ends after direct readback, so it is a combined write/flush/readback duration, not an independent service metric.
- lookupMs wraps the complete precheck helper and overlaps the individual precheck component metrics; do not sum lookupMs with its subcomponents.
- Percentiles are computed independently from each component's sample array. Never subtract one component p95 from another component p95.

### 10.2 Required reporting corrections for a future approved experiment
- Retain a compact raw per-trial record for each append: trial index, status, lock wait, protected-body duration, measured release duration if available, getLastRow, ID read, matching-row read, setValues, flush, direct readback, and wrapper wall time.
- Keep raw sample values in the final evidence output or a deterministic chunked export; do not retain only percentile summaries. Include explicit units (milliseconds) and timer boundary definitions.
- Measure lock acquisition-to-release as two distinct values where practical: protected-body duration and release call duration. If a single total is published, calculate it only after release returns, using a timestamp captured immediately before tryLock and immediately after releaseLock. Ensure every return path is structured so the measured total is finalized after release.
- Keep combined writeVerifyMs and lookupMs labelled as inclusive aggregates; do not add them to their component timings.
- The failed Candidate A sink remains immutable. These reporting corrections must not be tested by rerunning or appending to that sink. A future real measurement requires a newly approved disposable sink and a separately reviewed harness revision.


### 10.3 Candidate A2a — single-request append with response values (proposal only)

A promising write-path hypothesis is the Google Sheets API `spreadsheets.values.append` with `includeValuesInResponse=true`, accessed through the Apps Script Advanced Sheets service. The API documentation says the append response can include the values of cells appended (`updates.updatedData`); the Advanced Sheets service exposes the Sheets API methods and must be enabled in the Apps Script project. References: https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/append and https://developers.google.com/apps-script/advanced/sheets.

Potential transaction shape, still under the same project ScriptLock:
1. Perform the existing authoritative EVENT_ID precheck.
2. If absent, call the Sheets API append endpoint for the seven-column row using RAW input, INSERT_ROWS, includeValuesInResponse=true, and an unformatted response representation.
3. Validate the response metadata (spreadsheet identity, updated range, one updated row, expected column count) and compare the returned seven values against the complete canonical envelope.
4. Return ACKNOWLEDGED only on exact response match. Missing/malformed/mismatched response or any ambiguous exception after request dispatch returns OUTCOME_UNKNOWN; never blind retry.
5. Release ScriptLock in finally.

Potential benefit: replace separate setValues, SpreadsheetApp.flush, and direct getValues calls with one synchronous API request whose response contains the appended values. This may reduce round trips and lock duration, but no latency improvement is claimed until measured.

Mandatory caveats and prototype gates:
- `values.append` locates a logical table within the supplied A1 range and appends after that table; it does not write to a caller-selected fixed row. The prototype must verify table detection, returned tableRange/updatedRange, exactly one appended row, and seven returned values for both header-only and seeded ledgers.
- The Advanced Sheets service must be enabled. No manifest or project setting is changed in this offline design stage.
- Use RAW input and UNFORMATTED_VALUE response to minimize unwanted parsing/rendering transformations; exact comparison must still handle the epoch field's numeric representation deliberately.
- Keep the authoritative precheck and append in the same ScriptLock. Do not release the lock before the API call/response validation. ScriptLock still coordinates only cooperating executions in the same Apps Script project.
- A transport/API error after dispatch may be ambiguous: return OUTCOME_UNKNOWN, do not retry, and reconcile read-only by event ID before any later attempt. Do not interpret an exception as proof that no row was written.
- API response values are a candidate acknowledgement source, but the prototype must verify that the response represents the appended cell values as required for the seven-field envelope. Do not weaken the exact-acknowledgement rule.
- This remains an isolated prototype only. It needs fake contracts, static review, then a separately approved fresh disposable sink and performance-only experiment. No current sink may be reused.

Decision: prioritize static API-shape review and a fake-only prototype contract design for Candidate A2a. Do not implement or enable Advanced Sheets service, create a sink, or run runtime tests until a separate implementation/measurement approval is given.

 
## 10.4 Candidate A2a implementation — fake-only prototype (5 December 2026)

### Source added
- New isolated file: `MantulRestoreAuditStage4CandidateA2a.gs`.
- New transaction core: `mantulAuditRT4A2aAppendWithDeps_(deps,event)`.
- New runtime wrapper: `appendMantulRestoreAuditCandidateA2aStage4(event)`.
- New fake-only suite: `testMantulRestoreAuditCandidateA2aContractsStage4()`.

### Implemented protocol
1. Resolve and validate the sink context/schema before acquiring the project ScriptLock.
2. Under the same project ScriptLock, run the Candidate A authoritative EVENT_ID precheck.
3. If no event exists, call the injected append dependency with:
   - range `AUDIT_EVENTS!A:G`
   - `valueInputOption=RAW`
   - `insertDataOption=INSERT_ROWS`
   - `includeValuesInResponse=true`
   - `responseValueRenderOption=UNFORMATTED_VALUE`
   - `responseDateTimeRenderOption=SERIAL_NUMBER`
4. Validate `tableRange`, `updates.updatedRange`, exactly one updated row, seven updated columns/cells, `updatedData` shape, and exact seven-field envelope.
5. ACK only when the response passes every check. Any exception after dispatch or malformed response returns `OUTCOME_UNKNOWN`; no blind retry.
6. Release the project lock in `finally`.

### Important API response correction
The Sheets API AppendValuesResponse provides a spreadsheetId field; Candidate A2a requires it to be a string and validates exact equality against the sink ID pinned by the wrapper. The wrapper also validates the returned table/update ranges and seven-field payload.

### Isolation controls
- A2a uses a distinct Script Property: `MANTUL_RESTORE_STAGE4_CANDIDATE_A2A_SINK_ID`.
- Runtime wrapper deny-lists production, backup, old test workbook, Stage 2 sink, Stage 3 sink, and Candidate A sink IDs.
- Advanced Sheets service is not enabled by this change. `appsscript.json` remains unchanged.
- No A2a sink was created or configured. No SpreadsheetApp, Script Properties, real LockService, Sheets API, production, backup, Gate, FACT, restore writer, trigger, or deployment was accessed by the fake suite.

### Validation performed
- Combined source compilation and fake contract execution were run in a local JavaScript harness using deterministic mocked SHA-256 output for the Stage 2 pure event builder.
- Result: `ok:true`, `tests:46`, `failures:[]`.
- This is offline simulated fake validation only. It is **not** an Apps Script execution, not real Advanced Sheets Service validation, not real Spreadsheet latency, and not real ScriptLock concurrency.
- Next operator validation after source sync: run only `testMantulRestoreAuditCandidateA2aContractsStage4()` in the isolated Apps Script editor and send the complete log. Do not run `appendMantulRestoreAuditCandidateA2aStage4()`, create a sink, enable the service, or run a benchmark.

### Current disposition
Candidate A remains PERFORMANCE FAIL / STOP. Candidate A2a is IMPLEMENTED / FAKE-ONLY VALIDATION; runtime service and sink remain disabled/unconfigured. Production restore remains NOT READY. A fresh disposable sink and performance-only real runtime experiment require separate explicit approval.


## 10.5 Static API response identity review — 5 Desember 2026

- Pemeriksaan ulang dokumentasi resmi `spreadsheets.values.append` menemukan koreksi: `AppendValuesResponse` **memang memiliki field `spreadsheetId`** selain `tableRange` dan `updates`. Catatan sebelumnya yang menyatakan field tersebut tidak tersedia adalah keliru.
- Candidate A2a diperkuat: `mantulAuditRT4A2aValidateResponse_` kini menerima expected spreadsheet ID dari context yang dipin oleh wrapper dan menolak respons jika `response.spreadsheetId` hilang atau tidak cocok. Kegagalan identitas menghasilkan `OUTCOME_UNKNOWN` setelah dispatch; tidak ada blind retry.
- Fake contract suite menambahkan dua kasus: spreadsheet ID salah dan spreadsheet ID hilang. Respons fake normal kini menyertakan ID sink sintetis yang sama dengan context. Eksekusi Apps Script berikutnya melaporkan 52 assertions aktual, termasuk pemeriksaan context-before-lock yang dihitung dinamis.
- Dokumentasi API juga menegaskan bahwa `tableRange` adalah rentang tabel sebelum append (dapat kosong jika tabel tidak ditemukan), sedangkan `updates.updatedRange` menunjukkan rentang yang diubah. Validasi existing tetap mensyaratkan tabel header A1:G1 atau tabel kontinu sampai `pre.lastRow`, serta tepat satu row x tujuh nilai.
- Catatan risiko struktur: `values.append` mencari logical table pada range A:G, sedangkan `SpreadsheetApp.getLastRow()` dapat dipengaruhi konten di kolom lain. Ketidaksesuaian akan ditolak sebagai `OUTCOME_UNKNOWN`, tetapi write mungkin sudah terjadi. Sink uji harus baru, terisolasi, hanya berisi header A:G dan append yang dilakukan wrapper; jangan gunakan workbook dengan data samping, gap, atau penulis eksternal.
- Tidak ada Advanced Sheets Service yang diaktifkan, Script Property yang dikonfigurasi, sink yang dibuat, append runtime, atau benchmark. Patch hanya source dan fake contracts.
- Next: tunggu source-sync workflow SUCCESS, lalu jalankan hanya `testMantulRestoreAuditCandidateA2aContractsStage4()` kembali untuk memverifikasi tambahan dua kasus. Jangan jalankan runtime wrapper atau benchmark.


## 10.6 Final static review and isolated Apps Script fake-contract result — 5 Desember 2026

### Validation result
- Source sync commit aff4bb320f191e7ea2a3c67ea54d76e13c7675e3; GitHub Actions workflow #120 / run 47500805401 completed SUCCESS, including the isolated Apps Script push step.
- User ran only testMantulRestoreAuditCandidateA2aContractsStage4() at 15:48:15.
- Result: ok:true, testOnly:true, tests:52, failures:[] .
- The 52 count is the runtime assertion count, including dynamically executed context-before-lock checks; it supersedes the earlier estimate of 50.
- All reported safety flags remained false: no real Sheets API, SpreadsheetApp, ScriptLock, Script Properties, sink creation, production/backup, Stage 2/3/Candidate A sink, Gate, FACT, restore writer, trigger, Advanced Sheets enablement, deployment, production mutation, or exactly-once claim.

### Static review disposition
- Request uses the Advanced Sheets spreadsheets.values.append signature through the Apps Script Advanced Sheets service wrapper, with RAW, INSERT_ROWS, includeValuesInResponse, UNFORMATTED_VALUE, and SERIAL_NUMBER.
- Runtime wrapper pins the isolated Apps Script project ID, requires a separately configured A2a Script Property, rejects deny-listed spreadsheet IDs, checks a one-tab AUDIT_EVENTS layout and exact seven-column header, and does not provision a sink or enable the service.
- Response validator requires a string spreadsheetId equal to the pinned context ID; validates tableRange, exact next-row updatedRange, one row/seven columns/seven cells, one-row/seven-value updatedData, and exact canonical envelope.
- After dispatch, exceptions or response mismatch remain OUTCOME_UNKNOWN; there is no blind retry. A later invocation can reconcile through the authoritative event-ID precheck.
- Context/schema resolution occurs before ScriptLock; authoritative precheck, API append, and response validation remain inside the same project ScriptLock. This is cooperative same-project serialization only, not a Sheets uniqueness constraint or global exactly-once guarantee.
- Table-boundary caveat remains material: API logical-table detection over A:G can differ from SpreadsheetApp.getLastRow() if data exists outside A:G or there are gaps. A response mismatch may be detected only after the append has already happened. A runtime sink must therefore be newly created, contain only the exact header row in A:G, have no side data/gaps, and have no external/manual writers.

### Decision / next gate
- Candidate A remains PERFORMANCE FAIL / STOP. Candidate A2a fake contracts are PASS 52/52 only.
- No A2a sink exists/configured; Advanced Sheets service remains disabled; appsscript.json remains unchanged. No real append, runtime benchmark, semantic/race test, or production integration has been performed.
- Next action is a separate approval request for a narrowly scoped disposable-sink setup and performance-only experiment. It must specify creation of one brand-new synthetic spreadsheet, configuration of the A2a property in the isolated project, enabling Advanced Sheets service only in that isolated project, and one predeclared performance-first run. It does not authorize semantic/race tests, reuse of any prior sink, or any production/backup/Gate/FACT/restore-writer/trigger/deployment access.
- Until that separate approval is explicit, do not create/configure a sink, set Script Properties, enable Advanced Sheets service, or invoke appendMantulRestoreAuditCandidateA2aStage4(event).


## 10.7 Candidate A2a lock timing instrumentation correction — 5 Desember 2026

- Final static review noticed Candidate A2a inherited the Candidate A timing boundary: lockHoldMs was computed before finally invoked releaseLock(), so the metric excluded the release call.
- Updated the transaction core to finalize timing only after releaseLock() returns (or throws). It now reports protectedBodyMs, lockReleaseMs, and lockHoldMs = total from successful acquisition timestamp through release-call completion. It also reports lockReleaseSucceeded and lockReleaseError when applicable.
- A successful exact append response remains ACKNOWLEDGED even if releaseLock throws, because the write acknowledgement is already exact; the release failure is separately exposed and must be treated as an operational fault, not retried as a write.
- Fake tests add assertions for the full timing identity, explicit release success, and release-error reporting without a second append. Existing protocol, lock placement, response validation, and OUTCOME_UNKNOWN behavior are unchanged.
- Source commit d5c65cdcde777636bb4b006b5e76f894d4765993 initially failed isolated push due an escaped-newline formatting defect in inserted fake test lines. The defect was corrected in commit 51286360d534d031fb30ad0566d4e90239ea321e; workflow #125 / run 47501482274 completed SUCCESS and pushed the corrected source.
- The prior 52/52 operator run validates the preceding source revision only. Re-run only testMantulRestoreAuditCandidateA2aContractsStage4() against the corrected source; expected count is 56 assertions, failures must be empty, and all safety flags must remain false.
- Do not run the runtime append wrapper, create/configure a sink, enable Advanced Sheets service, or start a benchmark. A2a runtime experiment still requires separate explicit approval.


## 10.8 Candidate A2a benchmark harness review — 5 Desember 2026

### Current operator result
- Candidate A2a corrected source was retested at 16:01:28: fake contracts PASS 56/56, failures empty. All safety flags false. This validates only fake dependency contracts and the lock timing instrumentation.

### Existing benchmark is not reusable
- Repository file MantulRestoreAuditStage4CandidateABenchmark.gs is explicitly Candidate A-only: it reads Candidate A Script Properties, calls appendMantulRestoreAuditCandidateAStage4(), and uses Candidate A sink naming/guard. It must not be run for A2a.
- It also retains aggregate percentile summaries but discards the per-trial raw timing tuples. This prevents same-trial correlation and makes forensic review weaker.
- Do not rename or repoint the Candidate A benchmark to the A2a sink. A dedicated A2a harness is required.

### Required A2a harness contract before any runtime approval
1. Pin the same isolated Apps Script project ID and use only MANTUL_RESTORE_STAGE4_CANDIDATE_A2A_SINK_ID. Denylist production, backup, old test, Stage 2, Stage 3, and Candidate A sinks. No auto-fallback to any other property or ID.
2. One-time bootstrap must create exactly one new synthetic spreadsheet with one AUDIT_EVENTS tab and exact seven headers in A:G. It must verify getLastRow()===1 and no values/formulas outside A:G in the initial workbook. No existing sink may be opened, cleared, or reused.
3. Seed only contiguous A:G synthetic rows, using valid canonical seven-field event rows and monotonically increasing ledger sizes 0, 100, 500, 1000, 5000. Confirm SpreadsheetApp lastRow and expected A:G logical table boundary before every baseline. No side-column data, gaps, filters, or external writers.
4. Invoke only appendMantulRestoreAuditCandidateA2aStage4(event). Require status ACKNOWLEDGED, appendAttempted=true, apiResponseVerified=true, and lockReleaseSucceeded=true for every trial. Any other outcome, exception, row-count mismatch, or release failure stops immediately; never retry an event after a dispatch attempt.
5. Use 20 measured trials per baseline. Keep the predeclared lock gates unchanged: full acquire-to-release lockHoldMs p95 <= 1000 ms and max <= 2000 ms. Stop on first failed baseline; do not continue to larger baselines.
6. Preserve every raw per-trial tuple, not just percentile summaries: baseline, trial index, status, lockWaitMs, protectedBodyMs, lockReleaseMs, lockHoldMs, lookupMs, rowsScanned, wrapper wall time, row, updatedRange, tableRange, apiResponseVerified, lockReleaseSucceeded. Store raw records in a deterministic bounded/chunked evidence format so Script Properties quota/size is not exceeded. Never store event payloads or personal data.
7. Calculate nearest-rank p50/p95/max from those same raw samples and include explicit units/boundaries. For each trial, protectedBodyMs = lookupMs + remaining protected API/validation path within Date.now() resolution; do not subtract independently calculated percentiles. Keep lockHoldMs as the gate metric and include release duration separately.
8. Short-lock contention probes remain a separate performance-only phase after all ledger baselines pass: 20 overlapping probes, p95 wait <= 500 ms, zero timeouts. No semantic/race/fault-injection tests are included in this approval gate.
9. Mark the sink immutable after any runtime attempt, including ambiguous outcomes or a failed threshold. No rerun, clear, reseed, or reuse.

### Current disposition and next step
- A2a fake contracts PASS 56/56. Runtime A2a benchmark harness does not yet exist.
- Candidate A benchmark is not suitable and must not be invoked.
- Next offline task: implement and fake-test a dedicated A2a benchmark harness with raw per-trial evidence and strict stop semantics; review it statically and sync it to the isolated project. This source-only preparation does not create a sink, set Script Properties, enable Advanced Sheets, or call the real append wrapper.
- After that review, request separate explicit approval for exactly one new disposable sink, A2a property configuration, Advanced Sheets enablement in the isolated project only, and the predeclared performance-only benchmark. No semantic/race tests or production actions.


## 11. Candidate A2a dedicated benchmark harness — source-only preparation, 5 December 2026

- Added `MantulRestoreAuditStage4CandidateA2aBenchmark.gs`; this is separate from and must not reuse `MantulRestoreAuditStage4CandidateABenchmark.gs`.
- The A2a harness is pinned to the isolated Apps Script project and reads only `MANTUL_RESTORE_STAGE4_CANDIDATE_A2A_SINK_ID`. It has independent bootstrap, benchmark-state, raw-record, holder, and probe properties. It deny-lists production, backup, old test, Stage 2, Stage 3, and Candidate A sink IDs.
- The one-time bootstrap uses a CREATING marker before workbook creation, refuses a second bootstrap attempt, creates exactly one AUDIT_EVENTS tab, writes the seven headers in A:G, and checks header-only lastRow plus no populated columns beyond G before binding the sink ID. It has not been executed.
- The performance runner seeds canonical synthetic seven-field rows contiguously in A:G batches up to 500, then measures one monotonically growing ledger at baselines 0/100/500/1000/5000 with 20 appends each.
- Every trial calls only the A2a append wrapper and is accepted only if ACKNOWLEDGED, appendAttempted, apiResponseVerified, lockReleaseSucceeded, all timing values finite/nonnegative, and `lockHoldMs = protectedBodyMs + lockReleaseMs`. Any anomaly stops immediately; any individual lockHold >2,000 ms stops immediately.
- Raw tuples are retained individually under deterministic Script Property keys and read back after each write. They include baseline/trial, outcome, lockWait, protectedBody, release, full lockHold, lookup, rows scanned, wrapper wall time, row/range/table metadata, response verification, release success, and append attempted. No event payload is stored. Each serialized record is bounded to 2,048 characters; total Script Properties quota remains an explicit runtime validation risk.
- Nearest-rank summaries use the same raw samples. The predeclared thresholds remain lockHold p95 <=1,000 ms and max <=2,000 ms. No retroactive threshold change.
- Only after all ledger baselines pass can the separate short-lock phase collect 20 overlapping probes; p95 wait <=500 ms and zero timeouts. No semantic/race/fault-injection tests are part of this performance gate.
- Fake-only harness suite currently contains 19 assertions. It does not access SpreadsheetApp, Sheets, Script Properties, LockService, or create a sink.
- Current status: source implementation added; operator fake-contract run pending. No sink/property/service activation/runtime append/benchmark/probe has occurred. Separate explicit approval remains mandatory before any runtime setup or execution. Production restore remains NOT READY.


### A2a harness durability correction — 5 December 2026
- Each measured trial now persists and reads back a deterministic `DISPATCH_MAY_HAVE_STARTED` marker before calling the A2a append wrapper. The completed raw tuple replaces that marker only after the wrapper returns. An interrupted execution therefore leaves an explicit unresolved-trial marker instead of silently omitting the attempt.
- Before benchmark RUNNING state is created, the runner checks all deterministic raw-trial keys and refuses to overwrite any existing evidence.
- Sink bootstrap persists a CREATING marker before creating the workbook, so an interrupted bootstrap cannot automatically create a second sink.
- The fake harness suite now contains 20 assertions. Source patch `5ed77a5feb19a701992310f638709d476c8f12c9`; workflow #138 / run `47503533734` was queued at the time of this addendum. Runtime remains unauthorized and unexecuted.


### A2a raw trial key indexing correction — 5 December 2026
- The 16:22:58 fake harness run failed only `raw_key_is_deterministic` (19/20); all safety flags remained false.
- Root cause: the one-based trial number was added directly to the baseline offset, making the first deterministic key `002` rather than `001`. Corrected to zero-based trial offset `trial - 1`, then one-based key formatting.
- Added key-boundary contracts for `001`, `020`, `021`, and `100`, and fail-closed range validation. Fake suite target is now 24.
- Fix commit `4cbda4b85238e2d7e3252445651825d10bf03df6`; await successful Apps Script source push before operator retest. Runtime remains unexecuted.
