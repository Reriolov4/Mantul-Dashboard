# Mantul Candidate A2a — Real Runtime Preparation Runbook

**Status:** PREPARATION ONLY — NOT AUTHORIZED TO EXECUTE RUNTIME  
**Branch:** `restore-runtime-stage1-isolated`  
**Isolated Apps Script project:** `1LUz0g6rrtRZYE5ILCuaJU1urwSTZ8w8GMNNpU-S7kmxa0Bs15VLIdAFC`  
**Production spreadsheet (DENYLIST ONLY):** `1I8gESqZUkgpn-9yvQpWOmTFGWkW-3E06SG94a7UiZjI`  
**Production backup (DENYLIST ONLY):** `1BApcfvhtXTbnkzi_FYvx-bO5GUz4c_EDoHBrx4DQiKc`

## 1. Approval boundary

The operator approved preparing a real-runtime plan limited to the isolated Apps Script project and a disposable Candidate A2a sink. This approval does **not** authorize any of the following:
- modifying `appsscript.json` to enable Advanced Sheets;
- enabling the Google Sheets API in the linked Google Cloud project;
- executing any function that reads/writes runtime Script Properties or real Apps Script services;
- creating a spreadsheet/sink;
- seeding rows, appending audit events, running lock holder/probe, summary, or benchmark;
- production, backup, FACT/RAW/INDEX, Maintenance Gate, restore writer, trigger, cache, or deployment access.

Each real-runtime phase below requires a separate explicit approval immediately before that phase. No implicit approval carries forward.

## 2. Verified source/project facts

- The current branch head before this runbook is `6437e61ed8b82863cd4ec56378ccd7e82e5ce452`.
- `appsscript.json` currently has `dependencies: {}`; Advanced Sheets is not enabled in the manifest.
- The isolated push workflow `.github/workflows/deploy-restore-stage1-test.yml` is branch-pinned to `restore-runtime-stage1-isolated`, writes a fixed `.clasp.json` target containing the isolated Script ID above, then runs `clasp push --force`.
- Do not invoke `deploy-apps-script.yml`, Manage deployments, or any deployment action. The isolated push is a source push only, not a web-app deployment.
- Benchmark and adapter agree on the isolated Script ID, dedicated sink property `MANTUL_RESTORE_STAGE4_CANDIDATE_A2A_SINK_ID`, sheet `AUDIT_EVENTS`, seven A:G headers, and six denylisted spreadsheet IDs.
- Benchmark bootstrap entrypoint `createMantulRestoreAuditCandidateA2aSinkStage4()` creates a **new Google spreadsheet** using `SpreadsheetApp.create()`. It is not a dry run. It claims bootstrap state/attempt properties before creation, writes and verifies the header, pins the new ID, then marks bootstrap READY.
- If execution is interrupted after workbook creation but before the ID/READY properties are persisted, an orphan workbook may remain. Recovery classifier returns manual-review statuses and never auto-pins. Do not rerun bootstrap after an ambiguous outcome.
- Benchmark runner `runMantulRestoreAuditCandidateA2aPerformanceStage4()` is irreversible for the sink/run: it claims RUNNING, seeds baselines 0/100/500/1000/5000, performs 20 trials per baseline, and persists per-trial dispatch/raw markers. Any anomaly stops the run. Source explicitly says no retry, clear, reseed, or rerun.
- Adapter `appendMantulRestoreAuditCandidateA2aStage4(event)` requires the pinned A2a sink property and Advanced Sheets `Sheets.Spreadsheets.Values.append`. An exception or malformed response after dispatch is `OUTCOME_UNKNOWN`; no blind retry.
- Fake-only operator contracts: 123/123 PASS at 14:54:07 WIB on 7 Dec 2026. This is not real service/runtime/performance evidence.

## 3. Staged execution plan — all phases currently BLOCKED

### Phase 0 — Source and target identity (read-only preparation)
- Confirm active branch remains `restore-runtime-stage1-isolated`.
- Confirm isolated Apps Script project ID is exactly `1LUz0g6rrtRZYE5ILCuaJU1urwSTZ8w8GMNNpU-S7kmxa0Bs15VLIdAFC`.
- Confirm current isolated push workflow is successful for the latest source commit.
- Confirm production/backup IDs remain in both benchmark and adapter deny lists.
- No Apps Script service call, property mutation, or spreadsheet operation is allowed in this phase.

### Phase 1 — Advanced Sheets service configuration (separate approval required)
- Add the Google Sheets Advanced Service dependency to `appsscript.json` using Apps Script service identifier `sheets`, version `v4`, user symbol `Sheets`.
- Enable the Google Sheets API in the Google Cloud project associated with the isolated Apps Script project if it is not already enabled.
- Validate manifest JSON and run the isolated source-push workflow. This is not a deployment.
- Stop if the project identity, Cloud project, service availability, or push target is uncertain.
- Do not enable unrelated APIs/services.

### Phase 2 — Read-only runtime preflight (separate approval required)
- Run only an explicitly reviewed read-only preflight in the isolated project.
- Verify `ScriptApp.getScriptId()` equals the isolated Script ID.
- Read the Script Properties state for the A2a sink ID, bootstrap state, bootstrap attempt token, benchmark state, and probe markers. Do not print unrelated property values or secrets.
- Require the A2a sink ID, bootstrap state, and bootstrap attempt token to be absent before any sink creation.
- Evaluate the existing property-store budget (350 KiB operational ceiling; individual value <= 9 KiB; 16 KiB reserve) without changing properties.
- Verify Advanced Sheets `Sheets.Spreadsheets.Values.append` is available.
- Verify every existing A2a property marker is absent; if any is present, stop for manual review. Never clear/reset properties.
- No spreadsheet creation, row write, append, lock holder, or benchmark in this phase.

### Phase 3 — Create one disposable sink (separate approval required)
- Execute only `createMantulRestoreAuditCandidateA2aSinkStage4()` after Phase 1 and Phase 2 pass and after explicit approval.
- It creates a new workbook and one `AUDIT_EVENTS` tab with seven headers A:G. This is a real external side effect.
- Capture returned spreadsheet ID and URL; verify the ID is not any denylisted ID, tab count is one, last row is one, last column is seven, and header values match exactly.
- Verify sink ID property readback and bootstrap state `READY`.
- If the function throws, times out, or returns ambiguous/incomplete output, stop. Do not rerun, clear properties, or search-and-pin automatically. Preserve logs and request manual reconciliation.

### Phase 4 — Ledger performance run (separate approval required)
- Execute only `runMantulRestoreAuditCandidateA2aPerformanceStage4()` after explicit approval of the exact disposable sink ID.
- This is a one-shot, irreversible run. It seeds baselines 0/100/500/1000/5000 and executes up to 20 append trials per baseline.
- Required ledger gate: lock-hold p95 <= 1,000 ms and per-trial maximum <= 2,000 ms; all response, row-boundary, lock-release, raw marker, and property readbacks must pass.
- On any failure, ambiguous dispatch, timeout, release failure, invalid metric, row mismatch, or hard termination, STOP. Never rerun, clear, reseed, reuse, or attempt append retry on that sink.
- Preserve all raw properties and the sink as evidence.

### Phase 5 — Short-lock probes (separate approval required)
- Only after a verified ledger PASS and state `LEDGER_PASS_PENDING_SHORT_LOCK_PROBES`, obtain approval for preparation/ARM/holder/probe as distinct steps.
- Probe plan requires 20 measured attempts. For each attempt, arm, start holder, then launch probe about 500 ms after starting holder execution from a separate Apps Script execution; do not wait for holder completion log.
- Holder duration is 1,000 ms; probe timeout is 1,500 ms. The gate requires valid overlap for every sample and lock-wait p95 <= 500 ms.
- Any failed/incomplete/ambiguous attempt is terminal fail-stop. No retry or attempt reset.

### Phase 6 — Summary and final decision (separate approval required)
- Run summary only after all 20 probe attempts are terminal and evidence is read back.
- Summary PASS additionally requires marker/aggregate consistency, no incomplete/mismatch/timeout/release failure/non-overlap, and p95 <= 500 ms.
- Summary state readback followed by PERFORMANCE_PASS write is not atomic compare-and-set; do not claim race-proof or exactly-once.
- A passing isolated benchmark is not production authorization. Production restore remains a separate future decision and remains NOT READY.

## 4. Global stop conditions

Stop immediately and preserve evidence if:
- project ID differs from the pinned isolated ID;
- any sink/bootstrap/attempt/run/probe property already exists unexpectedly;
- property budget fails or contains oversized values;
- Advanced Sheets is unavailable or manifest/API configuration is unclear;
- sink ID matches a denylisted ID or sink layout/header differs;
- append dispatch outcome is unknown, response malformed, lock release fails, or raw readback differs;
- any state transition/readback is ambiguous;
- execution is hard-terminated or times out.

Never delete, clear, reset, re-seed, re-run, or automatically recover an ambiguous sink/run. Manual review is required.

## 5. Current status

- Phase 0: source identity/configuration review complete; no runtime service called.
- Phase 1: MANIFEST + ISOLATED PUSH PASS; Cloud project API enablement NOT VERIFIED. Manifest commit `0d1dc9f8066e1ff812927dcb4419830217f26adb`; isolated push #342 / run `47776792154` SUCCESS. Documentation push #343 / `47776847550` and #344 / `47776878785` also SUCCESS. The associated Cloud project's Google Sheets API status has not been verified or changed here.
- Phase 2: BLOCKED — no approval to inspect runtime Script Properties/services.
- Phase 3: BLOCKED — no sink created; no approval to execute bootstrap.
- Phase 4–6: BLOCKED — no runtime benchmark/probe/summary approval.
- Production restore: NOT READY.
- Stage 3 and Candidate A performance: FAIL / STOP.
- Candidate A2a: fake contracts PASS; real runtime/API/performance NOT TESTED.

## 6. Current Phase 1 execution record — 7 December 2026

- Operator explicitly approved Phase 1 only.
- Updated `appsscript.json` to declare `dependencies.enabledAdvancedServices` with `{ userSymbol: "Sheets", serviceId: "sheets", version: "v4" }`; preserved `timeZone: Asia/Jakarta`, `exceptionLogging: STACKDRIVER`, and `runtimeVersion: V8`.
- Manifest JSON was parsed and the exact service identifier/version/symbol checked before commit.
- Manifest commit: `0d1dc9f8066e1ff812927dcb4419830217f26adb`.
- Isolated push workflow #342 / run ID `47776792154`: SUCCESS; step `Push source to isolated test Apps Script project` completed successfully. Documentation pushes #343 / `47776847550` and #344 / `47776878785`: SUCCESS.
- The available integrations do not expose Google Cloud project service administration. Therefore the matching Google Sheets API enablement in the isolated Cloud project is NOT VERIFIED and was NOT performed here. Do not infer it is enabled merely because the manifest declares the Advanced Service.
- No runtime Apps Script function was executed; no Script Properties were read; no sink was created; no API request was sent; no benchmark/probe/summary was run.

## 7. Current boundary and next decision

- Phase 1 manifest configuration and isolated source push are PASS.
- Google Sheets API enablement in the associated Cloud project remains NOT VERIFIED. The available integrations do not provide Cloud project service administration; an authorized operator must confirm this in the Apps Script project settings / associated Google Cloud Console. If disabled, enable only the Google Sheets API.
- Do not run Phase 2 until the Cloud API status is confirmed and the operator separately approves Phase 2 read-only runtime preflight.
- No sink creation, benchmark, probes, summary, or production/backup access is authorized.



## 8. Phase 2 operator approval and preflight gap — 7 December 2026

- Operator confirmed the isolated Apps Script project UI: the Script ID matches the pinned isolated project, Project Settings shows GCP `Default`, and Editor > Services lists `Sheets`.
- This confirms the Advanced Sheets service is listed in the project UI. It does not prove that `Sheets.Spreadsheets.Values.append` is callable at runtime; Phase 2 must test method availability without invoking append.
- Operator explicitly approved Phase 2 read-only runtime preflight only (“oke bro lanjutkan”). No approval was granted for Phase 3 sink creation, Phase 4 benchmark, Phase 5 probes, Phase 6 summary, or production/backup access.
- Static source review found no dedicated, separately callable Phase 2 preflight entrypoint in `MantulRestoreAuditStage4CandidateA2aBenchmark.gs`. The existing bootstrap is not safe for Phase 2: `createMantulRestoreAuditCandidateA2aSinkStage4()` claims bootstrap state and creates a new spreadsheet. Do not run it as a substitute.
- The assistant has no direct Apps Script execution integration in this session. Therefore no runtime function or Script Properties were read, no Sheets API call was made, and Phase 2 has **NOT EXECUTED** (approval received, but blocked pending a safe entrypoint).
- Next: implement and statically review one read-only preflight entrypoint on the same branch; it must verify Script ID, inspect only the named A2a properties/markers without printing sensitive values, calculate property-store usage/budget, and check that the Advanced Sheets append method exists without calling it. No property writes/deletes, spreadsheet access/creation, append, locks for benchmark, triggers, Gate, cache, production, or backup.
- After source review and isolated source-push workflow SUCCESS, ask the operator to run only that preflight entrypoint and return its log. Stop/manual review on wrong project, unexpected markers, budget failure, or missing method. Phase 3–6 remain separately approval-gated.


## 9. Phase 2 preflight entrypoint — 7 December 2026

After the isolated source-push workflow for the latest source commit completes SUCCESS, the operator may run exactly one function in the isolated Apps Script editor:

`preflightMantulRestoreAuditCandidateA2aStage4()`

The entrypoint is read-only. It checks the pinned Script ID, reads Script Properties and computes the existing A2a property-budget projection, checks presence of A2a marker families, and verifies that `Sheets.Spreadsheets.Values.append` is exposed as a function. It does **not** invoke append, open/create spreadsheets, write/delete properties, acquire locks, create triggers, or access production/backup.

Expected safe result: `ok: true`, `status: PREFLIGHT_READ_ONLY_PASS`, `readOnly: true`, `appendInvoked: false`. If any known marker already exists, the budget fails, the service method is absent, or the project ID differs, the function returns a STOP/manual-review result. Do not clear markers or rerun after ambiguous execution; send the complete execution log for review.

This result verifies method availability only, not API authorization/append success, concurrency, or performance. Phase 2 is not PASS until the operator runs the function and the returned log is reviewed. Phase 3–6 require separate approval.


## 10. Phase 2 preflight log visibility correction — 7 December 2026

The first operator invocation of `preflightMantulRestoreAuditCandidateA2aStage4()` displayed only “Execution completed” and no result object. Apps Script does not automatically print a function's returned object; this is **not** evidence of a passing or failing preflight.

A read-only logging wrapper is now available:

`runMantulRestoreAuditCandidateA2aReadOnlyPreflightAndLogStage4()`

It calls the existing preflight and prints the returned summary with `console.log(JSON.stringify(result))`. It does not add any property mutation, spreadsheet operation, API append, lock, trigger, or production/backup access. Source commit: `8f0f949bcf8b42cc601470140414d6c187fa74ef`; isolated source push workflow #357 / run `47780777978` SUCCESS.

**Operator action:** run only the wrapper above in the pinned isolated Apps Script project, then provide the execution log line beginning `MANTUL RESTORE AUDIT CANDIDATE A2a PHASE 2 PREFLIGHT:`. Review the complete JSON before declaring Phase 2 PASS or STOP. Do not run bootstrap, benchmark runner, ARM/holder/probe, or summary. Phase 3–6 remain separately approval-gated; production restore remains NOT READY.


## 11. Phase 2 operator result — PASS (7 December 2026)

The operator executed `runMantulRestoreAuditCandidateA2aReadOnlyPreflightAndLogStage4()` in the pinned isolated Apps Script project and provided the execution log at 15:44:34.

Observed result:
- `ok: true`, `testOnly: true`, `phase: PHASE2_READ_ONLY_PREFLIGHT`, `status: PREFLIGHT_READ_ONLY_PASS`.
- `projectMatches: true`; Script Properties readable.
- Property budget: current 1,423 bytes; planned additional 276,575; projected 277,998; store limit 512,000; operational budget 358,400; reserve 16,384; invalid values 0; reason `WITHIN_BUDGET`.
- All enumerated A2a markers absent; raw tuple property count 0; probe attempt property count 0; no benchmark/bootstrap/sink state.
- `advancedSheetsAppendMethodAvailable: true`; `appendInvoked: false`.
- Read-only safety flags all false for spreadsheet access/create, property write/delete, lock access, production access, and backup access; `readOnly: true`; elapsed 112 ms.

**Decision: Phase 2 READ-ONLY RUNTIME PREFLIGHT = PASS.** This proves only project identity, property readability/budget, absence of existing A2a markers, and that the Advanced Sheets append method is exposed. It does not prove API authorization or successful append, real spreadsheet I/O, concurrency, or performance. No sink has been created. Candidate A2a runtime benchmark remains untested; production restore remains NOT READY.

**Next gate:** Phase 3 requires separate explicit operator approval. If approved, restrict it to creating the isolated test sink and verifying its identity/header/denylist controls as specified in the Phase 3 section. Do not run benchmark runner, ARM/holder/probe, or summary under a Phase 3-only approval. Do not access production or backup. No deployment.


## 12. Phase 3 approval — 7 December 2026

The operator explicitly approved **Phase 3 only**: create one disposable sink in the pinned isolated Apps Script project. Phase 2 read-only runtime preflight is PASS. The latest branch head before this approval is `3339b96e8502e485b6839adb7fa5b4cd8d4818cc`; isolated source-push workflow #363 / run `47783321282` completed SUCCESS.

### Scope authorized
Run exactly one function in the isolated Apps Script editor:

`createMantulRestoreAuditCandidateA2aSinkStage4()`

This function is a real side-effect operation. It:
- verifies the pinned isolated Script ID;
- checks Script Properties budget and atomically claims the one-time bootstrap with ScriptLock;
- refuses to proceed if sink/bootstrap/attempt markers already exist;
- creates one new disposable spreadsheet;
- creates/renames its only tab to `AUDIT_EVENTS`, writes the seven exact headers A:G, flushes and verifies header-only layout;
- rejects IDs in the explicit denylist, pins the sink ID in Script Properties, and writes/readbacks bootstrap state `READY`.

The explicit denylist contains production, production backup, and the previously designated test sinks. No production or backup spreadsheet is opened or modified.

### Operator procedure
1. Confirm the Apps Script editor is still the pinned isolated project ID `1LUz0g6rrtRZYE5ILCuaJU1urwSTZ8w8GMNNpU-S7kmxa0Bs15VLIdAFC`.
2. Select and run **only** `createMantulRestoreAuditCandidateA2aSinkStage4()`.
3. Send the complete execution log, especially the line beginning `MANTUL RESTORE AUDIT STAGE 4 CANDIDATE A2a SINK:`, including status, spreadsheet ID, URL, tab names, headers, and safety flags.
4. Do not run any other function after it.

### Acceptance / stop rule
PASS requires `ok:true`, `status:A2A_SINK_READY`, exactly one `AUDIT_EVENTS` tab, exactly seven columns A:G, last row 1, last column 7, exact headers `EVENT_ID, EVENT, ACTOR_EMAIL, ACTION, REASON_JSON, AT_EPOCH_MS, OUTCOME`, a non-denylisted new spreadsheet ID, Script Property sink-ID readback, and bootstrap state `READY`.

If the function throws, times out, returns incomplete/ambiguous output, or does not report all acceptance facts, STOP and preserve the complete log. **Do not rerun, clear/reset properties, delete the workbook, search for an orphan, or pin an ID manually.** Manual reconciliation is required.

### Still prohibited
This approval does not authorize Phase 4 benchmark/seed/append, Phase 5 ARM/holder/probes, Phase 6 summary, production/backup/FACT/RAW/INDEX, Maintenance Gate, restore writer, triggers, cache, or deployment. Candidate A2a performance remains NOT TESTED until a separately approved later phase. Production restore remains NOT READY.


## 13. Phase 3 runtime result — PASS (7 December 2026)

Operator executed only `createMantulRestoreAuditCandidateA2aSinkStage4()` and supplied the complete log at 15:55:21 WIB.

Observed result:
- `ok:true`, `testOnly:true`, `status:A2A_SINK_READY`
- New disposable sink ID: `1B9BV_t0zkY5jjbxCURE_E2el0OMvDVdfcUjv1wJbgZc`
- URL: https://docs.google.com/spreadsheets/d/1B9BV_t0zkY5jjbxCURE_E2el0OMvDVdfcUjv1wJbgZc/edit
- Exactly one reported tab: `AUDIT_EVENTS`
- Seven reported headers, in order: `EVENT_ID, EVENT, ACTOR_EMAIL, ACTION, REASON_JSON, AT_EPOCH_MS, OUTCOME`
- `initialDataRows:0`; `onlyColumns:"A:G"`
- All reported restricted-access/mutation flags are false, including production, backup, Gate, FACT, restore writer, triggers, deployment, and production mutation.

The function source confirms that it returns `A2A_SINK_READY` only after checking one-tab layout, row 1 / column 7, denylist exclusion, Script Property sink-ID readback, and bootstrap-state `READY` readback. Thus the success result plus source-verified postconditions satisfies Phase 3 acceptance. The returned JSON does not separately print the two property readback values or lastRow/lastColumn; those checks are enforced internally before the success log.

**Phase 3 = PASS.** Sink is created and remains header-only. Do not rerun bootstrap, delete/clear the sink, or modify its properties.

Phase 4 benchmark remains NOT AUTHORIZED and NOT RUN. No seed rows or append trials have been executed. Phase 5/6 and all production/backup/FACT/RAW/INDEX/Gate/restore-writer/trigger/cache/deployment actions remain prohibited. Production restore remains NOT READY. A separate explicit approval is required before Phase 4.


## 14. Phase 4 approval and one-shot execution authorization — 7 December 2026

The operator explicitly approved **Phase 4 only** for the exact disposable Candidate A2a sink:

- Sink ID: `1B9BV_t0zkY5jjbxCURE_E2el0OMvDVdfcUjv1wJbgZc`
- URL: https://docs.google.com/spreadsheets/d/1B9BV_t0zkY5jjbxCURE_E2el0OMvDVdfcUjv1wJbgZc/edit
- Isolated Apps Script project: `1LUz0g6rrtRZYE5ILCuaJU1urwSTZ8w8GMNNpU-S7kmxa0Bs15VLIdAFC`
- Approved runtime entrypoint: `runMantulRestoreAuditCandidateA2aPerformanceStage4()` only.

### Static review before operator execution

- The runner checks the pinned Script ID, configured sink ID/denylist, bootstrap state `READY`, and Advanced Sheets append method before claiming the one-shot run.
- It claims the run state under ScriptLock before opening the sink, requires the sink to remain header-only at entry, and refuses a non-empty or structurally unexpected sink.
- It seeds cumulative ledger baselines 0, 100, 500, 1,000, and 5,000, then performs up to 20 append trials at each baseline (up to 100 append trials total). The complete run can therefore add up to 5,100 synthetic rows to the disposable sink (5,000 baseline rows plus 100 measured events).
- Each trial writes and reads back a dispatch marker before calling the append adapter, then writes and reads back its raw result tuple. It validates the API response, row boundary, side columns, metric types, lock release, and timing identity.
- The ledger gate is lock-hold p95 <= 1,000 ms and per-trial maximum <= 2,000 ms. A failure/ambiguous dispatch, timeout, invalid metric, row mismatch, lock-release issue, or raw-property mismatch stops the run. No retry, clear, reseed, reuse, or rerun is permitted.
- The runner may write benchmark state/raw tuples to Script Properties and synthetic rows to the named disposable sink. These are the only authorized runtime write targets in this phase.

### Operator instruction

After the documentation/source-push workflows for this checkpoint are confirmed SUCCESS, the operator must verify the Apps Script editor is still the pinned isolated project and run **only** `runMantulRestoreAuditCandidateA2aPerformanceStage4()` once. Send the complete execution log beginning `MANTUL RESTORE AUDIT STAGE 4 CANDIDATE A2a PERFORMANCE:`.

If the function throws, times out, returns incomplete/ambiguous output, or the execution is hard-terminated, preserve all evidence and STOP. Do not rerun or attempt manual repair. Do not run prepare/ARM/holder/probes or summary under this Phase 4 approval.

### Approval exclusions and status

Phase 5 short-lock probes and Phase 6 summary remain **NOT AUTHORIZED**. Production, backup, FACT/RAW/INDEX, Maintenance Gate, restore writer, triggers, cache, deployment, and any other spreadsheet remain outside scope. No deployment is performed. This approval does not establish production readiness or an exactly-once guarantee.

At the time of this record, Phase 4 is **APPROVED, NOT YET EXECUTED**. The sink remains the Phase 3 header-only sink until the operator runs the one approved function.


## 7 Desember 2026 — Phase 4 Candidate A2a runtime benchmark: FAIL_STOP

### Bukti runtime operator
- Operator menjalankan satu kali fungsi yang disetujui, `runMantulRestoreAuditCandidateA2aPerformanceStage4()`, pada project isolated yang dipin. Log diterima pukul **16:10 WIB**.
- Output utama: `ok:false`, `testOnly:true`, phase `STAGE4_CANDIDATE_A2A_LEDGER_PERFORMANCE`, `performanceGate:FAIL_STOP`.
- Kelima baseline selesai: 0, 100, 500, 1.000, dan 5.000; masing-masing 20 trial; total **100 trial**.
- Sink yang diuji: `1B9BV_t0zkY5jjbxCURE_E2el0OMvDVdfcUjv1wJbgZc`; `finalDataRows:5020`; `rawTupleCount:100`.
- Seed rows yang dilaporkan per baseline: 0, 80, 380, 480, dan 3.980 (total 4.920), ditambah 100 event append terukur; jumlah akhir sink 5.020 baris data.

### Hasil ledger gate
| Ledger baseline | Lock-hold p50 | Lock-hold p95 | Lock-hold max | Trial | Keputusan |
|---:|---:|---:|---:|---:|---|
| 0 | 318 ms | 469 ms | 493 ms | 20/20 | Lulus |
| 100 | 370 ms | 492 ms | 929 ms | 20/20 | Lulus |
| 500 | 363 ms | 587 ms | 958 ms | 20/20 | Lulus |
| 1.000 | 386 ms | 879 ms | 973 ms | 20/20 | Lulus |
| 5.000 | 716 ms | **1.255 ms** | 1.478 ms | 20/20 | **Gagal** |

Gate yang ditetapkan: lock-hold p95 <= 1.000 ms dan maksimum per trial <= 2.000 ms. Pada baseline 5.000, maksimum individual masih di bawah 2.000 ms, tetapi p95 1.255 ms melampaui ambang. Karena itu keseluruhan benchmark wajib dinyatakan **FAIL_STOP**, dengan `stopReason:LOCK_HOLD_THRESHOLD_FAIL_L5000`.

Pada baseline 5.000, protected-body p95 1.199 ms dan lookup p95 1.022 ms juga menunjukkan biaya operasi meningkat pada ledger besar. Ini membantu diagnosis, tetapi bukan gate tambahan yang menggantikan lock-hold threshold.

### Batas bukti dan keselamatan
- Ini adalah bukti real isolated Sheets API + same-project ScriptLock performance untuk konfigurasi yang diuji; bukan bukti global concurrency dan bukan exactly-once guarantee.
- Semua safety flags dalam log untuk production, backup, sink Stage 2/3/Candidate A, Gate, FACT, restore writer, trigger, deployment, dan production mutation bernilai `false`.
- Tidak ada akses atau mutasi production/backup/FACT/RAW/INDEX, Maintenance Gate, restore writer, trigger, cache, atau deployment yang diizinkan/dilaporkan.
- Sink disposable dan raw properties benchmark harus dipertahankan sebagai bukti. **Jangan clear, delete, reset, seed ulang, append manual, rerun, atau gunakan ulang sink ini.** Jangan jalankan Phase 5/6.

### Keputusan dan next gate
- **Phase 4 = FAIL_STOP.** Persetujuan one-shot Phase 4 telah digunakan; tidak ada otorisasi untuk percobaan ulang atau perubahan state.
- **Phase 5 short-lock probes dan Phase 6 summary tetap NOT AUTHORIZED.** Phase 5 tidak boleh dilanjutkan karena prasyarat ledger PASS tidak terpenuhi.
- Candidate A2a ledger performance: FAIL pada baseline 5.000. Production restore tetap **NOT READY**.
- Next action: source-only review/diagnosis terhadap komponen lookup dan critical section untuk ledger besar; setiap eksperimen runtime baru memerlukan rancangan serta persetujuan eksplisit yang terpisah. Tidak ada deployment.



## 7 Desember 2026 — Source-only diagnosis Phase 4 FAIL_STOP

### Ruang lingkup audit
- Audit dilakukan hanya dengan membaca source pada branch `restore-runtime-stage1-isolated`; tidak ada Apps Script function yang dijalankan.
- File yang diperiksa: `MantulRestoreAuditStage4CandidateA2a.gs`, `MantulRestoreAuditStage4CandidateA2aBenchmark.gs`, `MantulRestoreAuditStage4CandidateA.gs`, dan `MantulRestoreAuditRuntimeAdapterStage2.gs` untuk memahami helper/kontrak terkait.
- Tidak ada perubahan source runtime, sink, Script Properties, spreadsheet, trigger, Gate, production, backup, atau deployment.

### Temuan utama — lookup EVENT_ID O(N) berada di dalam ScriptLock
- A2a adapter `mantulAuditRT4A2aAppendWithDeps_()` memperoleh ScriptLock, lalu menjalankan `mantulAuditRT4Find_(context.sheet, eventId)` sebelum append.
- Helper `mantulAuditRT4Find_()` didefinisikan pada `MantulRestoreAuditStage4CandidateA.gs`. Helper membaca `getLastRow()`, mengambil seluruh rentang kolom A dari row 2 sampai lastRow dengan satu `getRange(...).getValues()`, kemudian melakukan loop JavaScript membandingkan setiap EVENT_ID. Jika ditemukan, helper membaca tujuh kolom untuk row yang cocok.
- Dengan demikian biaya lookup bertumbuh linear terhadap jumlah baris ledger (O(N)); yang lebih penting, seluruh pembacaan dan loop tersebut berada di dalam critical section ScriptLock. Pada ledger 5.000 baris, tiap trial memeriksa sekitar 5.000 ID sebelum append.
- Context/open spreadsheet dan validasi header pada `getContext()` berlangsung sebelum lock; itu bukan sumber utama durasi `lockHoldMs` yang dilaporkan.
- Setelah lookup, A2a masih melakukan Sheets API append dan validasi penuh response `updatedData` sebelum melepas lock. Ini menjaga urutan precheck→append→acknowledgement dalam satu critical section, tetapi menambah durasi yang tetap harus diperhitungkan.

### Korelasi dengan bukti benchmark
| Baseline | rowsScanned p95 | lookup p95 | protectedBody p95 | lockHold p95 |
|---:|---:|---:|---:|---:|
| 0 | 0 | 203 ms | 412 ms | 469 ms |
| 100 | 118 | 258 ms | 415 ms | 492 ms |
| 500 | 518 | 377 ms | 536 ms | 587 ms |
| 1.000 | 1.018 | 652 ms | 828 ms | 879 ms |
| 5.000 | 5.018 | 1.022 ms | 1.199 ms | 1.255 ms |

- `rowsScanned` naik hampir satu banding satu dengan jumlah data ledger ditambah 18 row pada p95; ini konsisten dengan full-column scan pada setiap append.
- Dari baseline 1.000 ke 5.000, lookup p95 meningkat 370 ms dan protected-body p95 meningkat 371 ms; lock-hold p95 meningkat 376 ms. Kedekatan tren ini memperkuat diagnosis bahwa full scan adalah kontributor dominan.
- Persentil dari metrik berbeda tidak boleh dikurangkan untuk mengklaim kontribusi waktu yang presisi. Data ini menunjukkan korelasi kuat, bukan pemisahan biaya kausal yang eksak.
- Di baseline 5.000, lock-hold p95 1.255 ms melewati gate 1.000 ms; max 1.478 ms masih di bawah batas 2.000 ms. Status tetap FAIL_STOP.

### Rekomendasi desain — belum diimplementasikan
1. Pertahankan semantik fail-closed: jangan menghilangkan pemeriksaan idempotensi/duplikasi hanya demi kecepatan.
2. Evaluasi strategi lookup yang tidak memindai seluruh ledger di dalam lock, misalnya partisi/shard berdasarkan hash EVENT_ID atau indeks durable dengan mekanisme konsistensi dan rekonsiliasi yang eksplisit.
3. Jangan menganggap Script Properties sebagai indeks transaksional otomatis: penulisan indeks dan append Sheets adalah dua resource berbeda dan tidak memiliki satu transaksi atomik bersama. Desain harus menjelaskan crash window, recovery, duplicate prevention, serta kondisi OUTCOME_UNKNOWN.
4. Evaluasi pemendekan critical section hanya jika urutan correctness tetap terjaga. Memindahkan precheck ke luar lock tanpa protokol pengganti dapat membuka race duplicate append.
5. Setelah desain dipilih, lakukan static/fake contract review dahulu. Pengujian runtime baru harus menggunakan sink disposable baru dan persetujuan eksplisit baru; sink Phase 4 yang gagal wajib dipertahankan sebagai bukti dan tidak boleh digunakan ulang.

### Keputusan
- Diagnosis source-only: **ROOT CAUSE CANDIDATE KUAT — full EVENT_ID column scan O(N) di dalam ScriptLock**.
- Ini bukan bukti bahwa seluruh penyebab sudah terisolasi; biaya Sheets API append/response validation dan perilaku runtime juga berkontribusi pada critical section.
- Tidak ada source runtime yang diubah pada audit ini. Tidak ada benchmark ulang.
- Phase 5/6 tetap NOT AUTHORIZED; Phase 5 tidak boleh dilanjutkan dari hasil Phase 4 FAIL_STOP. Production restore tetap **NOT READY**.
- Next action tunggal: susun desain pengganti lookup/idempotency yang mempertahankan fail-closed semantics, lalu review desain sebelum implementasi atau approval runtime baru.


## 7 Desember 2026 — EVENT_ID index redesign: design-only draft

- Added MANTUL_AUDIT_IDEMPOTENCY_INDEX_DESIGN.md (commit ee1b0e3455edfb8dea24f9f5f77559e0e5bc46fd) as a source-only design draft.
- Preferred direction: fixed-slot open-addressed EVENT_ID index in a dedicated tab within the same spreadsheet as the canonical audit ledger.
- Intended atomic boundary: one Google Sheets spreadsheets.batchUpdate request writes both the canonical ledger row and its index slot. The request/response contract still requires official API contract verification and static review before implementation.
- Keep cooperative same-project ScriptLock across bounded index lookup, row allocation, atomic batch dispatch, and exact readback. No global lock/exactly-once claim.
- Index lookup compares the full EVENT_ID and payload digest, uses bounded collision probing, and fails closed on probe exhaustion, corruption, schema mismatch, or ambiguous outcome.
- Script Properties map rejected as primary index because PropertiesService and Sheets do not share an atomic transaction. Moving precheck outside lock also rejected because of duplicate race risk.
- No runtime source files changed. No Apps Script execution, sink/property/spreadsheet access, benchmark, seed, trigger, deployment, or production access occurred.
- Candidate A2a sink and benchmark evidence remain immutable evidence: do not reuse, clear, delete, reset, reseed, or manually append.
- Phase 5/6 remain NOT AUTHORIZED; Phase 5 blocked by Phase 4 FAIL_STOP. Production restore NOT READY.
- Next step: detailed static review of batchUpdate request schema, capacity/load-factor/probe bounds, and crash/reconciliation state machine. Implementation and any new runtime test require separate explicit approval.

## 7 Desember 2026 — EVENT_ID index static review v2 (source-only)

### Design decision
The only design carried forward is a fixed-slot EVENT_ID index in the same spreadsheet as the canonical audit ledger:
- deterministic home slot from the first 32 bits of the MRA1 SHA-256 identity digest;
- full EVENT_ID comparison and bounded linear probing with wraparound;
- index slot stores OCCUPIED, full EVENT_ID, payload digest, canonical ledger row, schema version;
- ledger remains canonical; exact replay requires exact pointed-row canonical envelope verification;
- no automatic resize/rebuild; preallocate both grids and fail closed if the ledger append row or index slot is outside capacity or nonempty.

### Write protocol
Under the same-project ScriptLock: bounded probe lookup → exact pointed-row verification (for replay) or next ledger row allocation and blank-target checks → one `Sheets.Spreadsheets.batchUpdate` containing two `UpdateCells` requests (ledger + index) → exact readback of both ranges.

Google's official Sheets API documentation confirms batch updates are applied atomically as a batch. This does not provide compare-and-swap, unique EVENT_ID constraint, global serialization, or protection from collaborator/external writes. External write freeze remains mandatory. Do not call this exactly-once.

### Ambiguous outcomes
- Successful response + exact pair readback: ACKNOWLEDGED.
- Dispatch may have started, then error/timeout/readback failure: OUTCOME_UNKNOWN; no automatic retry.
- Later exact pair reconciliation: COMMITTED_UNACKNOWLEDGED.
- Neither side visible after ambiguous dispatch: remain OUTCOME_UNKNOWN.
- One side only or any mismatch: integrity failure and STOP.

### Migration
Do not enable an empty index against a non-empty ledger. Existing ledger backfill must be a separate maintenance window with external write freeze, verified backup, full duplicate/conflict scan, deterministic index build, one-to-one pointer verification, and explicit approval.

### Fake contract
Source file `MantulAuditEventIdIndexDesignContract.gs` exposes only:
`testMantulAuditEventIdIndexDesignContractStage1()`

It contains 24 in-memory assertions and accesses no Apps Script services or spreadsheets. It returned 24/24 PASS when the exact committed source was executed in an isolated JavaScript harness. This is not an Apps Script runtime test. It is not a runtime adapter and cannot prove real API atomicity, lock concurrency, or performance.

**Operator instruction for this checkpoint:** wait until source/docs workflows and the isolated Apps Script source-push step are SUCCESS. Then run only the fake-only function above and send the complete log prefix `MANTUL AUDIT EVENT_ID INDEX DESIGN CONTRACT:`. Do not run bootstrap, append, benchmark, probe, restore, or any other runtime entrypoint.

No new sink is authorized. Candidate A2a Phase 4 sink/evidence must remain unchanged. Phase 5/6 remain NOT AUTHORIZED. Production restore remains NOT READY.


## Apps Script V8 fake-contract result — 7 December 2026, 16:33 WIB

Operator ran only `testMantulAuditEventIdIndexDesignContractStage1()` in the isolated Apps Script project.

Result:
- `ok: true`
- `testOnly: true`
- `phase: EVENT_ID_INDEX_DESIGN_FAKE_CONTRACT`
- `tests: 24`
- `failures: []`
- All safety flags false: spreadsheetAccess, advancedSheetsAccess, scriptPropertiesAccess, realLockAccess, sinkCreated, productionAccess, backupAccess, gateAccess, factAccess, restoreWriterAccess, triggerAccess, deployment, productionMutation, exactlyOnceClaimed.

**Conclusion:** pure fake contract passes 24/24 in both the isolated JavaScript harness and Apps Script V8. This is not a real Sheets API atomicity test, ScriptLock concurrency test, or performance benchmark.

### Next source-only checkpoint
Complete an implementation acceptance review before proposing any runtime implementation. Resolve canonical Stage2 envelope mapping, capacity/probe sizing, fixed grid provisioning, existing-ledger migration/backfill, exact batch/readback behavior, ambiguous-outcome recovery, and external-writer controls. No new sink or runtime test is authorized by this result.


## Implementation acceptance review — source-only

Stage 2 source inspection confirms the event contract is `event.envelope` + `payloadCanonical` + `envelopeCanonical`. Any future index adapter must reuse the existing Stage 2 event validator and preserve the exact seven-column audit ledger mapping. The index stores only a locator/check; canonical ledger envelope remains authoritative.

Capacity is not guessed. Initial sizing candidate for review: `C >= nextPowerOfTwo(2*N)`, `L >= N`, fixed maximum probe 64; minimum allocated cells approximately `5*C + 7*L`, subject to the workbook-wide remaining cell budget and reserve.

Two blockers remain before implementation:
1. Owner-approved maximum expected event count `N` and planning horizon, then approved `C`, `L`, probe bound, and cell budget.
2. Confirm target ledger is empty or define a separately verified backfill/migration and rollback plan.

Until both are resolved, do not provision an index tab, create a sink, or implement runtime writes. Design is ready for implementation-planning review only; runtime implementation remains unauthorized.


## 7 Desember 2026 — Provisional index sizing and target-state boundary

Phase 4 journal evidence supports a 5,000-row benchmark baseline, not a measured production event count. For planning only, use N=5,000, L=5,000 ledger data rows, C=16,384 index slots (next power of two >= 2*N), and maximum probe=64. Estimated minimum allocated grid including one header row per tab is 116,932 cells: 35,007 ledger + 81,925 index. This corrects the earlier 116,920 shorthand that excluded headers. The resulting 30.5% planned index load factor is not a guarantee against probe exhaustion.

Candidate A2a Phase 4 sink contains 5,020 synthetic rows and is immutable evidence; never reuse it. The actual long-lived audit-ledger target state is UNKNOWN / NOT VERIFIED. A future new disposable runtime sink must be newly created, verified empty, and separately approved. A non-empty long-lived target requires a separately approved migration/backfill.

Before provisioning, verify workbook-wide remaining grid-cell budget from read-only grid metadata, validate exact grid dimensions/header rows, and review whether 5,000 matches the actual expected operating horizon. No spreadsheet access or runtime test is authorized by this documentation entry.

Status: provisional planning dimensions only; runtime implementation, new sink provisioning, Phase 5/6, and production restore remain NOT READY / NOT AUTHORIZED.


## 7 Desember 2026 — Static gate: probe snapshot completeness

The current pure fake lookup helper accepts a capacity-sized array and interprets undefined positions as empty. It does not enforce that a future runtime adapter actually fetched every slot in the bounded probe window. This is an implementation-contract gap, not a runtime defect (no adapter exists yet).

Before adapter implementation, define and validate an explicit probe snapshot with exact ordered indices and one verified slot value per index. Reject missing, duplicate, reordered, out-of-window, or malformed entries; preserve logical probe order across wraparound's two ranges. Extend fake-only assertions and verify locally. Do not run an Apps Script runtime test or create a sink under this documentation-only checkpoint.

Provisional planning remains N=5,000, L=5,000, C=16,384, max probe=64, estimated minimum 116,932 grid cells including header rows. Actual long-lived target ledger state and workbook-wide remaining grid budget remain unverified. Runtime implementation and new sink provisioning remain NOT AUTHORIZED.


## 7 Desember 2026 — Bounded probe snapshot contract hardened (source-only)

- Implemented an explicit snapshot shape: `{capacity, homeIndex, maxProbe, probes:[{index, slot}]}`, with probes in logical order from the event's home index.
- Snapshot construction rejects a missing source index or undefined value. Only explicit `null` represents a successfully read empty cell.
- Inspection verifies capacity, home index, probe bound, exact probe count, ordered expected indices, and presence of each slot property. Duplicate, reordered, out-of-window, missing, or undefined entries fail closed; wraparound remains in logical probe order.
- Fake contract now passes 32 assertions, including incomplete source reads, missing/undefined values, duplicate/reordered/out-of-window indices, wraparound, and explicit-null empty semantics.
- Isolated JavaScript validation result: `ok:true`, `tests:32`, `failures:[]`. This is a pure in-memory source test only; it does not prove real Sheets range reads, API atomicity, Apps Script ScriptLock concurrency, or performance.
- No Apps Script fake test was run. No spreadsheet/sink, Script Properties, real lock, trigger, Gate, restore writer, production/backup/FACT, or deployment was accessed or changed.
- The bounded-read fake-contract gap is CLOSED for the current design contract. Runtime adapter remains NOT IMPLEMENTED / NOT AUTHORIZED; new sink provisioning remains NOT AUTHORIZED; production restore remains NOT READY.


## 7 Desember 2026 — Static adapter contract review (source-only; no runtime implementation)

### Canonical event and ledger mapping

- The future adapter must call the existing `mantulAuditRT2Validate_(event)` before any spreadsheet I/O. Its returned rebuilt event is authoritative. Do not introduce a second event-ID, payload digest, or canonical-envelope implementation.
- Construct the ledger row using the Stage 2 seven-column contract: EVENT_ID, MANTUL_RESTORE_AUDIT, actor, eventType, envelopeCanonical, occurredAt, RECORDED. Preserve typed numeric value for AT_EPOCH_MS.
- Construct the index row using exactly five typed cells: OCCUPIED, full EVENT_ID, payloadDigest, one-based ledger row number, schema version.

### Exact runtime call boundary

- The pure batch builder's current output is a local plan object containing both `spreadsheetId` and `requests`. Do not pass that whole object as the Advanced Sheets request body. The runtime adapter must call `Sheets.Spreadsheets.batchUpdate({requests: plan.requests}, plan.spreadsheetId)` (or the equivalent documented signature) and keep spreadsheet identity outside the request resource.
- Validate before dispatch that the two UpdateCells ranges target distinct validated sheet IDs, exactly one ledger row of seven columns, exactly one index row of five columns, and remain within the already allocated grid. No append/insert/row expansion request is allowed.
- Validate target ledger row and selected index slot are blank while holding the cooperative ScriptLock. A target row outside the configured ledger capacity, a nonblank target, or a full/probe-exhausted index fails closed.

### Bounded read implementation requirements

- Compute the deterministic home index from the validated full EVENT_ID and pinned index/hash schema. Validate capacity is the approved power of two and the probe limit is within the configured bound.
- Read exactly the bounded probe window, never the whole index grid. Use one contiguous range when it does not wrap; otherwise use exactly two contiguous ranges and concatenate values in logical probe order. Validate returned row counts and column counts before constructing the explicit snapshot. Every returned blank cell must be represented explicitly as null; missing/short responses must fail closed, never be padded as empty.
- Snapshot validation remains mandatory after range-shape validation. Full EVENT_ID comparison is required; hash prefix alone is never identity. Inspect the entire bounded window to detect duplicate IDs or a matching ID after an earlier empty slot.
- For a matching slot, read the pointed ledger row and verify all seven canonical columns plus the slot's full EVENT_ID, digest, row pointer and schema. A matching digest alone is insufficient.

### Lock, dispatch, readback and acknowledgement state

1. Validate/canonicalize the event and validate immutable configuration before I/O.
2. Resolve the pinned spreadsheet and both tabs; verify spreadsheet ID, sheet IDs, names, headers and allocated grid dimensions. Do not perform writes.
3. Acquire the same-project ScriptLock. If acquisition is false, stop without any lookup or write. If acquisition throws, treat acquisition as ambiguous, make only a best-effort release if appropriate, and never proceed.
4. Under the lock, read the bounded index probe window. If an exact existing pair is found, return ALREADY_RECORDED_EXACT only after complete ledger verification. Conflict, duplicate, malformed, gap, pointer mismatch or incomplete read fails closed.
5. For a new event, choose the next sequential ledger row within the approved preallocated ledger capacity, verify that exact seven-cell target is blank, and verify the selected five-cell index slot is blank. No insert rows, sheet resize, rehash or automatic repair.
6. Mark dispatch as potentially started immediately before calling Advanced Sheets batchUpdate. A thrown transport error, timeout, malformed response or uncertain dispatch is OUTCOME_UNKNOWN; do not retry.
7. After a successful response, read back both exact ranges and verify every cell, including full canonical envelope and row pointer. Response payload alone is not acknowledgement.
8. Release the lock in an explicit controlled path and record release outcome. ACKNOWLEDGED is allowed only if batch response, exact two-sided readback, and lock release all succeed. If writes are verified but release fails/throws, withhold ACK and report a committed-but-unacknowledged/lock-release-unknown state for reconciliation. Never return ACK from a finally block or allow a release exception to masquerade as a clean success.

### API request shape and current fake coverage gap

- The fake batch builder verifies typed UpdateCells shapes, but it does not prove the Apps Script Advanced Sheets invocation signature, OAuth availability, actual range reads, actual cell typing, or readback behavior.
- The existing fake pair verifier uses a normalized ledger-row representation; the runtime acceptance suite must additionally test the raw seven-cell ledger row mapping and five-cell index row mapping, including numeric AT_EPOCH_MS and row pointer.
- The runtime fake contract must explicitly model lock release failure after a successful two-sided write and assert that the result is not ACKNOWLEDGED. It must also cover incomplete/short range responses, both wraparound ranges, out-of-grid row allocation, occupied ledger target, occupied selected index slot, and API dispatch ambiguity.
- Stage 2's existing adapter is a reference for canonical event validation only; do not copy its full-column scan, append/insert behavior, or release semantics into the new adapter.

### Review decision

The architecture is sufficiently specified for a later source-implementation proposal, subject to the remaining fake-contract additions above. This review does not authorize writing the runtime adapter, invoking Apps Script services, provisioning an index tab/sink, running a new runtime test, or accessing production/backup/FACT/Gate/restore writer. Capacity remains provisional (N=5,000, L=5,000, C=16,384, max probe=64); actual workbook grid budget and target-ledger state remain unverified. Production restore remains NOT READY.


## 7 Desember 2026 — Fake adapter acceptance expanded (source-only)

- Extended `MantulAuditEventIdIndexDesignContract.gs` with pure in-memory helpers for exact raw readback of all seven ledger cells and five index cells, including numeric AT_EPOCH_MS and numeric row pointer.
- Added bounded range response modeling: a non-wrapping probe uses one exact range; wraparound uses exactly two ranges; short, missing, or malformed responses fail closed and are never padded as blank slots.
- Added fixed-grid target checks for ledger capacity exhaustion, occupied ledger target, occupied index slot, and valid blank destinations. No row insertion or grid growth is modeled.
- Added an explicit finalization state contract: ACKNOWLEDGED requires confirmed dispatch + exact two-sided readback + confirmed lock release. A lock-release failure after both writes is `COMMITTED_UNACKNOWLEDGED_LOCK_RELEASE_UNKNOWN`; ambiguous dispatch never acknowledges and never auto-retries.
- Exact isolated JavaScript harness result: `ok:true`, `tests:47`, `failures:[]`. The 47 assertions include the previous 32 plus 15 new checks.
- Scope remains pure in-memory. This does not test actual Advanced Sheets method invocation, OAuth, actual range reads/writes, Google Sheets batch atomicity, ScriptLock acquire/release, concurrency, or performance.
- No Apps Script test function was run; no spreadsheet/sink, Script Properties, real lock, trigger, Gate, restore writer, production/backup/FACT, or deployment was accessed or changed.
- Source fake contract is stronger, but runtime adapter remains NOT IMPLEMENTED / NOT AUTHORIZED. No new sink or runtime test is authorized. Provisional sizing and unknown target-ledger/workbook-grid state remain open. Production restore remains NOT READY.


## 7 Desember 2026 — Workbook identity and grid metadata contract (source-only)

- Added a pure metadata validator to the fake design contract. It requires the exact pinned spreadsheet ID; distinct, valid sheet IDs and tab names; exact expected ledger/index sheet IDs; exact header order; and exact preallocated grid dimensions before any adapter write path can proceed.
- Explicit proposed v1 header labels are now recorded for review:
  - Ledger: `EVENT_ID, EVENT, ACTOR_EMAIL, ACTION, REASON_JSON, AT_EPOCH_MS, OUTCOME`.
  - Index: `STATE, EVENT_ID, PAYLOAD_DIGEST, LEDGER_ROW, SCHEMA_VERSION`.
  These are design-contract labels; the index tab does not yet exist and no sheet was provisioned.
- The workbook budget check sums allocated rows × columns for every tab in the supplied metadata snapshot, adds an explicit reserve, and compares the result with a supplied workbook cell limit. The limit and metadata must be established from a future approved read-only preflight; this fake test does not inspect any real workbook.
- Added eight assertions covering pinned spreadsheet identity, sheet-ID mismatch, header mismatch, grid mismatch, duplicate sheet IDs, all-tab cell accounting, and budget overrun. Exact local harness result: `ok:true`, `tests:55`, `failures:[]`.
- The expected ledger/index grid sizes in the fake test are synthetic planning inputs (5,001×7 and 16,385×5), not approved production dimensions. N=5,000, L=5,000, C=16,384 remain provisional only. Actual workbook metadata, total allocated cells, reserve and target ledger state remain UNKNOWN / NOT VERIFIED.
- This remains pure in-memory source validation. No Apps Script runtime, spreadsheet metadata, Advanced Sheets, Properties, lock, sink, production/backup/FACT/Gate/restore writer, trigger or deployment was accessed. Runtime adapter remains NOT IMPLEMENTED / NOT AUTHORIZED; production restore remains NOT READY.


## 7 Desember 2026 — Exact batch-plan and grid-bound contract (source-only)

- Added a pure validator for the exact batch plan before a future runtime dispatch. It accepts exactly two `UpdateCells` requests, requires the pinned spreadsheet identity and distinct expected sheet IDs, one ledger row of seven cells, one index slot row of five cells, the `userEnteredValue` field mask, and ranges within the already allocated grid.
- Explicitly rejects extra request types (including append/insert-style operations), wrong spreadsheet/sheet IDs, malformed cell widths/field masks, and ledger/index row ranges beyond the fixed grid.
- Added eight assertions. Exact isolated JavaScript harness result: `ok:true`, `tests:63`, `failures:[]` (47 earlier acceptance cases + 8 metadata cases + 8 batch-plan cases).
- This validator checks a local in-memory plan only. It does not call Advanced Sheets, validate OAuth/service availability, inspect live sheet metadata, or prove Google API atomicity. Runtime adapter remains unimplemented and unauthorized.
- Source-only scope remains unchanged: no Apps Script runtime test, no new sink, no spreadsheet/Properties/lock/trigger/Gate/restore writer/production/backup/FACT access, and no deployment. Production restore remains NOT READY.


## 7 Desember 2026 — Runtime adapter implementation plan (static proposal only; not authorization)

### A. Canonical event compatibility decision

- The active isolated Stage 2 runtime lineage exposes `mantulAuditRT2Validate_(event)`, which rebuilds and returns the canonical validated event using Apps Script SHA-256. A future adapter in this lineage must call this function before any spreadsheet/lock I/O and use its returned object for every subsequent field.
- `MantulRestoreAuditReconciliationContractStage2.gs` also contains a pure validator `mantulAuditReconValidateEvent_(event, digestFn)`, but it requires an injected digest function and has a different canonical payload size limit (12,000 chars vs the Stage 2 runtime builder's 24,000). Do not mix the two validator/builder families or silently change limits. For the existing runtime adapter lineage, use `mantulAuditRT2Validate_` as the single authority. A future refactor to the pure reconciliation contract requires a separately reviewed compatibility migration.
- The current Stage 2 adapter's `mantulAuditRT2Sheet_()` requires exactly one tab and its `mantulAuditRT2Find_()` scans the full EVENT_ID column. Neither helper is reusable for the two-tab indexed adapter. Do not modify the Stage 2 adapter or its sink as part of this proposal.

### B. Proposed implementation sequence (all steps remain gated)

1. **Pure input/config gate:** validate event with `mantulAuditRT2Validate_`; validate immutable config (pinned spreadsheet ID, expected ledger/index sheet IDs, tab names, exact headers, ledger capacity, index capacity, schema/hash version, max probe). Reject missing or malformed config before Apps Script service access.
2. **Read-only workbook preflight:** open only the explicitly approved disposable target; fetch spreadsheet metadata including all sheet IDs, titles, grid row/column counts and required header values. Validate exact spreadsheet identity, two distinct target tabs, exact header order and exact preallocated dimensions. Sum gridRows × gridColumns across every tab, add an explicit reserve, and compare with a documented cell limit. No writes, tab creation, property writes or grid expansion.
3. **Lock acquisition:** obtain the same-project ScriptLock and require successful `tryLock`. If unavailable, return lock-unavailable with no lookup/write. Treat thrown/ambiguous acquire as fail-closed. No UserLock is used as a cross-user mutex.
4. **Bounded index read:** under ScriptLock, derive the deterministic home slot using the pinned hash version; read exactly maxProbe cells (one range, or two on wraparound). Validate response count/width and build the explicit ordered snapshot. Only explicit null is blank; missing/short response is failure. Inspect the entire bounded window for duplicate IDs and illegal match-after-empty.
5. **Existing-ID decision:** for a matching full EVENT_ID, validate slot state, digest, schema, pointer bounds, and read the pointed seven-cell ledger row. Compare every canonical field and envelope bytes. Return exact replay only after full pair verification; conflict or integrity mismatch stops.
6. **New-ID allocation:** determine the next sequential ledger row within the approved preallocated capacity while holding the lock. Verify exactly seven target cells and five selected slot cells are blank. Reject occupied target, out-of-grid row, exhausted capacity or probe limit. Never insert, append, resize, rehash or repair automatically.
7. **Pre-dispatch plan validation:** build the pure two-request batch plan. Revalidate pinned spreadsheet ID, exactly two UpdateCells requests, distinct expected sheet IDs, exact 7/5 cell widths, userEnteredValue masks and both fixed-grid ranges. Pass only `{requests: plan.requests}` as the Advanced Sheets request body and spreadsheet ID as the separate API argument.
8. **Dispatch state boundary:** mark dispatch as potentially started immediately before invoking batchUpdate. A transport exception, timeout, malformed response or uncertain dispatch returns OUTCOME_UNKNOWN; never retry automatically. A definitive API rejection can return a non-committed failure only when the API contract establishes no application.
9. **Two-sided exact readback:** after successful response, read back the exact selected index slot and ledger row. Validate exact response shape, all five index values, all seven ledger values, numeric timestamp and row pointer. API response alone is not acknowledgement.
10. **Controlled lock release/finalization:** use explicit state tracking, not a success return from a finally block. ACKNOWLEDGED requires confirmed batch response, exact two-sided readback and confirmed lock release. If both writes verify but release fails/throws, return COMMITTED_UNACKNOWLEDGED_LOCK_RELEASE_UNKNOWN and require read-only reconciliation. Never auto-retry.
11. **Read-only recovery:** a separate reconciliation path reacquires the cooperative lock, reads the bounded slot and pointed row, and classifies exact committed pair, neither side, one-side-only, duplicate, conflict or malformed state. It performs no write and cannot reopen a failed attempt. One absent read after ambiguity does not authorize retry.

### C. Static findings that must not be inherited

- Stage 2 runtime adapter currently returns from inside try and releases ScriptLock in finally; release failure can escape after an ACK-shaped result was formed. The new adapter must implement the stricter finalization rule above.
- Stage 2 helper does full-column EVENT_ID scan inside ScriptLock. The indexed adapter must use bounded reads only.
- Stage 2 adapter currently validates a one-tab sink. The indexed target requires two explicitly pinned tabs and must not reuse that layout assertion.
- ScriptLock protects only cooperating executions in the same Apps Script project. External/manual writers remain outside the mutex; an external write freeze and maintenance coordination are prerequisites.

### D. Proposed source-level acceptance gates before any runtime approval

- Unit/fake tests: validator called before service access; no I/O on invalid config; metadata and all-tab grid budget; bounded one/two-range read; exact snapshot ordering; existing replay/conflict/corruption; target blank/capacity; batch shape and grid bounds; no automatic retry; dispatch ambiguity; readback mismatch; lock acquire/release failure; committed-but-unacknowledged reconciliation.
- Static review: no full-column scan, no insert/append/resize, no automatic cleanup/expiry, no automatic Gate opening, no production IDs, no sink ID embedded in generic adapter, no success return in finally.
- A separate reviewer must inspect the exact runtime source and fake results before any new isolated runtime proof is proposed.

### E. Current decision

This is a static implementation plan only. It is not permission to create or edit a runtime adapter, invoke Apps Script services, create a new sink/index tab, write Script Properties, run a runtime test, or access production/backup/FACT/Gate/restore writer/triggers/deployment. The next deliverable, if requested, is a source-only adapter skeleton proposal or a further fake contract—not a runtime action. Candidate A2a Phase 4 sink remains immutable and must not be reused. Phase 5/6 remain unauthorized; Phase 4 remains FAIL_STOP; production restore remains NOT READY.



## 7 Desember 2026 — Recovery state matrix hardening (source-only)

### Finding and correction

The prior ambiguous-recovery helper called the pair verifier directly. A malformed persisted index slot could throw an unclassified exception instead of returning the adapter's required fail-closed integrity state. The helper now catches malformed persisted-pair exceptions and classifies them as `INDEX_LEDGER_INTEGRITY_FAILURE`. Recovery remains read-only and never authorizes automatic retry.

### Expanded fake-only acceptance cases

Added cases for index-only and ledger-only states; wrong ledger pointer; ledger EVENT_ID, digest, and canonical-envelope mismatches; malformed index slot; same-ID/different-payload conflict; exact pair found after ambiguous dispatch; batch rejection; successful dispatch with failed readback; and successful readback with ambiguous lock release.

Expected distinctions:
- neither side visible after an ambiguous dispatch: `OUTCOME_UNKNOWN`;
- only one side visible or malformed/mismatched pair: `INDEX_LEDGER_INTEGRITY_FAILURE`;
- exact pair found later: `COMMITTED_UNACKNOWLEDGED`, never retroactive ACK;
- same EVENT_ID with different payload: `EVENT_ID_PAYLOAD_CONFLICT`;
- batch applied but exact readback unavailable/mismatched: `COMMITTED_UNVERIFIED`;
- exact readback but lock release failed/unknown: `COMMITTED_UNACKNOWLEDGED_LOCK_RELEASE_UNKNOWN`;
- definitive batch rejection: `WRITE_NOT_CONFIRMED`, no automatic retry.

These are in-memory contract outcomes, not proof of actual API behavior. A real API timeout can remain ambiguous; the adapter must not infer definitive rejection from a generic thrown exception. No retry is permitted by any recovery classification.

### Boundaries

This change is pure source logic only. It does not implement a runtime adapter, call Apps Script services, access or mutate any spreadsheet, create/reuse a sink, write Script Properties, acquire a real lock, run runtime tests, access production/backup/FACT/Gate/restore writer/triggers, or deploy. Candidate A2a Phase 4 evidence remains immutable; Phase 5/6 remain unauthorized; production restore remains NOT READY.


## Source-only design contract hardening — 7 December 2026

- Commit `231260990746379afcfdd95bd73807bf957e50d6` makes the pure design contract fail closed on incomplete reads and unrecognized dispatch outcomes.
- Only explicit `null` means a verified blank index slot. `undefined` means missing read data and is rejected/classified as `OUTCOME_UNKNOWN` (`READBACK_INCOMPLETE` during ambiguous reconciliation).
- Only `REJECTED` means a definitive no-write dispatch result. Any unrecognized/malformed dispatch state is `OUTCOME_UNKNOWN`; no automatic retry.
- Four additional fake assertions were added; intended suite size is 79. Execution is still pending and must not be represented as PASS.
- This does not authorize runtime adapter implementation, sink creation, Apps Script service calls, Phase 5/6, or production access. Candidate A2a Phase 4 evidence remains preserved and FAIL_STOP; production restore remains NOT READY.


## Pure contract CI runner — 7 December 2026

- Added Node VM runner `scripts/test-mantul-audit-event-id-index-contract.js`; the isolated push workflow now executes it before `clasp push --force` and requires exactly 79 assertions with zero failures and all side-effect flags false.
- This is an automated pure fake-contract test only. It does not access Apps Script services or prove real Sheets API/ScriptLock behavior or performance. Inspect the CI test step separately from the source-push step.


## Fake contract CI result — 7 December 2026

- Workflow run `47821724113`: SUCCESS.
- Node VM step `Run pure audit index design contract tests`: SUCCESS, log `ok:true`, `tests:79`, `failures:[]`.
- All external-service and side-effect flags were false; isolated source push step also SUCCESS.
- This validates only the pure in-memory design contract. It does not test real Apps Script services, Sheets batch atomicity, ScriptLock concurrency, or performance. Phase 5/6 remain unauthorized; Phase 4 remains FAIL_STOP; production restore remains NOT READY.

## Indexed audit runtime adapter V1 — source-only status

Source file `MantulAuditEventIdIndexRuntimeAdapterV1.gs` is present on the isolated branch. Its append and read-only reconciliation entry points are documented in `MANTUL_AUDIT_IDEMPOTENCY_INDEX_DESIGN.md`. The implementation requires explicit caller-supplied workbook/tab IDs, capacities, grid budget and schema version; no target-specific config or wrapper has been installed.

Workflow #473 / run `47823134269` completed SUCCESS: pure contract 79/79, adapter syntax parse PASS, eight static checks PASS, isolated source push SUCCESS. It did not invoke the adapter or access a spreadsheet.

Do not run either entry point. A separate authorization is required for a new disposable sink and runtime proof. Phase 5/6 remain unauthorized, Phase 4 remains FAIL_STOP, and production restore remains NOT READY.

## Additional acceptance gates before runtime
The adapter currently has syntax/static checks but no injected-dependency orchestration suite. Before asking for runtime approval, add fake-only cases for lock acquire/release failures, replay/conflict, incomplete/corrupt bounded reads, target occupancy/capacity, definitive versus ambiguous batch outcomes, exact/mismatched/failed readback, and ACK gating on lock release.

Bounded read-only reconciliation cannot detect ledger-only orphan rows without a separate maintenance full scan; it returns OUTCOME_UNKNOWN when no index entry is observed. This preserves the no-O(N)-scan append-path requirement.

Latest source workflow #474 / run 47823315483 passed 79/79 fake design assertions, adapter syntax parsing, eight static checks, and isolated source push. No runtime adapter function was invoked and no sink was created.



## 7 Desember 2026 — Fake adapter orchestration suite V1 (source-only)

- Added `scripts/test-mantul-audit-event-id-index-orchestration.js` and wired it into the existing CI runner after the 79-case pure design contract.
- The suite executes the actual public append/reconciliation entry points in a Node VM with in-memory stubs replacing Apps Script services and adapter dependencies. It does not connect to Google or invoke Apps Script runtime services.
- Thirteen checks cover: ACK only after applied + exact readback + lock release; lock unavailable; `getScriptLock` and `tryLock` exceptions; release failure after verified write; exact replay with successful/failed release; invalid event before preflight; preflight failure; reconciliation with absent index remains non-retryable `OUTCOME_UNKNOWN`; reconciliation never dispatches `batchUpdate`; reconciliation release failure; and reconciliation lock unavailable.
- Initial CI run #483 / run `47825326370` completed SUCCESS after adding the suite. Integrated runner commit `43c4ec10cd72f4283d100104dbf8f9f0fab0980b` completed workflow #484 / run `47825355608` SUCCESS. Logs explicitly show design contract `79/79`, orchestration `13/13`, adapter syntax/static checks `8/8`, and isolated Apps Script source push SUCCESS.
- The orchestration suite is an outer-entrypoint test using stubs for the locked operation body. It does not yet exercise every internal `mantulAuditIdxRT1RunLocked_` branch with fake sheet/range/API dependencies. In particular, bounded range truncation, duplicate/corrupt index slot, occupied targets, capacity exhaustion, batch rejection vs ambiguous response, readback mismatch/exception, and guaranteed lock release for every internal branch still need deeper injected-dependency coverage.
- Follow-up hardening now asserts reconciliation's `batchUpdate` call count remains zero. Test commit `581898a44ac74dfdf635a3f1cfb631bcaa184510`, workflow #485 / run `47825506592`, completed SUCCESS; logs confirm orchestration `13/13` and isolated Apps Script source push SUCCESS.
- No adapter entry point was invoked in Apps Script; no runtime sink was created; no spreadsheet, Script Properties, real lock, production, backup, FACT, Gate, restore writer, trigger, or deployment was accessed or changed. Candidate A2a Phase 4 evidence remains immutable and FAIL_STOP; Phase 5/6 remain unauthorized; production restore remains NOT READY.
