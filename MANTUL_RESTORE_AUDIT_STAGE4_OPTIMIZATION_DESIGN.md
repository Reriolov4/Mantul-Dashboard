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
