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
- Phase 1: BLOCKED — no approval to enable Advanced Sheets or modify manifest.
- Phase 2: BLOCKED — no approval to inspect runtime Script Properties/services.
- Phase 3: BLOCKED — no sink created; no approval to execute bootstrap.
- Phase 4–6: BLOCKED — no runtime benchmark/probe/summary approval.
- Production restore: NOT READY.
- Stage 3 and Candidate A performance: FAIL / STOP.
- Candidate A2a: fake contracts PASS; real runtime/API/performance NOT TESTED.

## 6. Next authorized decision

Request explicit approval for **Phase 1 only**: update the isolated project manifest to enable the Google Sheets Advanced Service v4, enable the matching Google Sheets API in the isolated project's Cloud project if required, validate, and push source to the isolated Apps Script project. This does not authorize Phase 2–6, sink creation, benchmark, or any production/backup access.
