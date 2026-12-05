# Mantul Production FACT Restore — Design Gate

Status: DESIGN ONLY / NO PRODUCTION WRITER

Last reviewed: 4 December 2026  
Branch: `perf/page2-single-pass`

## 1. Purpose and hard boundary

This design defines the next safe step after a verified production backup was bound to one maintenance Operation Evidence record. It does not authorize or implement a production restore.

Current operator state:
- Maintenance Gate remains `MAINTENANCE_READY`.
- External/manual write freeze must remain active.
- Operation Evidence status is `BACKUP_EVIDENCE_BOUND`.
- The binding covered 216,907 P2/P34 rows and wrote only Script Properties plus operational audit rows.
- No production FACT cell, gate phase, cache, trigger, import, refresh/build, publish, or deployment was changed by the binding.

The Operation Evidence fingerprint is a consistency checksum, not an authenticated signature. The audit ledger is operational evidence, not immutable storage. Drive modified timestamps and source revision sentinels are best-effort drift detectors, not an atomic transaction or lock.

## 2. Existing implementation reviewed

`FactCompactionProductionRestore.gs` currently contains:
- Read-only production restore preflight.
- Production-backup-based isolated rehearsal.
- In-place rehearsal on a separate test workbook.
- A separate pre-restore snapshot workbook for rehearsal.
- Resumable 1,000-row writes and full-cell verification in the isolated rehearsal.
- Snapshot recovery rehearsal.

The in-place rehearsal writer updates existing FACT tabs with `setValues`, preserves target sheet IDs, and does not delete/copy/rename FACT tabs during the restore phase. It is test-only and must not be called against production.

The earlier replacement-copy preflight reported:
- Existing production workbook grid estimate: 12,668,450 cells.
- Two copied replacements would add 5,639,634 cells.
- Projected copied-staging estimate: 18,308,084 cells versus the then-used 10,000,000-cell limit.
- Therefore, copying replacement tabs into production is rejected. This estimate is not proof that an in-place write is safe; the target row/column allocation must be re-read immediately before any future operation.

## 3. Selected production strategy: in-place value replacement

A future writer may be considered only if all checks pass:

1. Open the pinned production spreadsheet and pinned verified backup from server-side constants. Never accept source, target, backup, sheet names, or evidence objects from a client.
2. Read and validate the single Operation Evidence record. Require its operation ID, source/target ID, backup ID, source revision, manifest fingerprint, and currentness binding to match the pinned runtime configuration.
3. Read the backup manifest independently of the current live FACT dimensions. The existing `mantulProdBackupReadVerifiedEvidenceWithDeps_` reader also requires live source dimensions to match the backup, so it cannot be reused after a future compaction/partial restore changes those dimensions. A separate backup-only reader must validate the backup manifest and backup tabs without requiring current source row counts to match.
4. Recompute the backup manifest consistency fingerprint and compare it with the Operation Evidence record. Validate backup tab IDs, dimensions, exact headers, row counts, and the verified backup phase.
5. Before entering RESTORING, check the source revision and currentness sentinel against the bound record. This is a pre-operation drift check only. Once writes begin, the source spreadsheet Drive timestamp may legitimately change; do not compare the post-write source sentinel to the original pre-write sentinel.
6. Validate the existing production FACT tabs still have the exact sheet IDs captured in the backup manifest. If a tab was deleted/recreated, stop; do not silently create a replacement tab.
7. Require `maxRows >= backup.lastRow` and `maxColumns >= backup.lastColumn` for each existing target tab. Do not insert rows/columns, resize the grid, copy tabs, delete tabs, or create staging tabs in production. If allocated capacity is insufficient, stop and design a separately reviewed replacement/promotion strategy.
8. Require no unexpected populated columns beyond the schema width. A blank or partially damaged existing FACT tab may be overwritten, including its header row, only if its original sheet ID and allocated grid capacity still match.
9. Write backup values to the existing FACT tabs in deterministic row batches. Include row 1/header. If target data extends below backup.lastRow, clear only the FACT schema columns in that tail, in bounded deterministic batches. Do not clear unrelated sheets or columns.
10. Preserve target sheet IDs. No formulas, selectors, caches, or P1_FACT are to be rewritten by the restore writer.

The in-place approach adds zero grid cells and avoids a second copy of the ~5.64M-cell FACT footprint. It does not bypass the requirement to validate existing row/column allocation before writing.

## 4. Durable restore session and timeout semantics

Do not store writer progress in the Operation Evidence record. That record is a single-slot immutable binding and must remain unchanged.

A separate versioned restore-session record should be stored in Script Properties and bound to:
- Operation ID.
- Source/target spreadsheet ID.
- Backup spreadsheet ID.
- Backup manifest fingerprint.
- Source revision.
- Both target sheet IDs and backup sheet IDs.
- Expected last rows, widths, and headers.
- Current phase, sheet index, next row, and completed row counts.
- Created/updated timestamps and the last completed batch receipt.

Use short ScriptLock critical sections only to read/write/confirm session and lease metadata. Never hold the gate lock while reading/writing spreadsheet ranges.

Concurrency design:
- A dedicated persistent restore-worker lease is acquired/released atomically under the short ScriptLock.
- Only one restore slice may run at a time.
- Do not use automatic TTL cleanup. A stale or ambiguous worker lease is a blocker and requires explicit read-only inspection and audited reconciliation.
- Keep lock ordering one-way: worker admission/session lock first, then brief gate-state read; no code may hold gate lock while waiting for worker lock. Spreadsheet work runs outside both locks.
- If a process writes a batch but fails before checkpoint persistence, the batch is deterministic and may be replayed only after re-reading the session and confirming the same operation/backup/target binding. Do not blindly restart at row 1 or reset a checkpoint after an ambiguous result.
- Every slice must be operator-audited, or an equally strict audited lifecycle must cover start, each continuation, and completion. Audit STARTED must precede the corresponding write; terminal audit must report success/failure and whether the operation may already have mutated data.

## 5. Gate lifecycle contract

No gate transition is part of the current planner.

Future sequence, each derived server-side and audited:
1. `MAINTENANCE_READY` — already reached; retain external write freeze.
2. Fresh backup-only validation + bound-currentness drift check.
3. `SNAPSHOT_VERIFIED` — only after the server proves the bound backup/currentness evidence still matches the source at the pre-operation boundary. A client boolean is never accepted.
4. `RESTORE_START` — only after exact target/backup/operation binding and in-place capacity preflight pass.
5. `RESTORING` — writer session active, no public reads/writes/import/build admitted.
6. `VERIFY_START` — only after both FACT write cursors are complete and write receipts are read back.
7. `VERIFY_PASS` — only after an independent full-cell verifier confirms every cell, header, dimensions, and original sheet IDs against the pinned backup.
8. `READY_TO_OPEN` — only after the required recovery metadata and audit receipts are verified.
9. `OPEN` remains a separate explicitly approved audited action.

Any ambiguous write, failed checkpoint confirmation, missing tab, backup drift, dimension mismatch, full-cell mismatch, or audit failure must fail closed and retain the maintenance block. Never auto-open the gate.

## 6. Independent post-write verifier

The verifier must not trust the writer's checkpoint as proof of correctness. It must freshly:
- Read the pinned Operation Evidence record and restore session.
- Re-read and validate the backup-only manifest and its fingerprint.
- Validate source/target/backup IDs and exact original target sheet IDs.
- Check exact headers and expected dimensions.
- Compare every cell, including headers, in bounded batches.
- Maintain its own verification cursor, separate from the writer cursor.
- Persist each verification checkpoint only after a complete batch comparison.
- Mark pass only after all rows of both sheets are compared and totals equal the bound backup row totals.

A partial comparison, timeout, or incomplete cursor is not a pass. Any mismatch must stop and preserve the gate block.

## 7. Pure planner introduced

`FactCompactionProductionRestoreCore.gs` currently adds only:
- `mantulProdRestoreBuildInPlacePlanWithDeps_(deps)`: dependency-injected read-only planner.
- `testMantulProductionRestoreInPlacePlanner()`: fake-only contract suite.

The planner validates the gate, Operation Evidence, fresh backup-only evidence shape, source revision/sentinel, manifest fingerprint, sheet identities, exact schemas, and existing grid allocation. It returns a plan with zero additional grid cells and no resize/delete/create operations. It does not write any spreadsheet, Script Property, audit row, or gate state.

The runtime adapter, backup-only reader, session store, writer, independent verifier, and audited gate transitions do not exist yet.

## 8. Required validation sequence

1. Confirm source-to-Apps-Script workflow SUCCESS and exact `Push source to Apps Script` step SUCCESS.
2. Run only `testMantulProductionRestoreInPlacePlanner()`; expected 13/13 PASS.
3. Review any failures and rerun the fake suite after fixes.
4. Static review the pure planner and test contract.
5. Implement a backup-only evidence reader with fake tests.
6. Implement a pure resumable writer/session orchestrator with deterministic replay and worker lease tests.
7. Implement an independent pure full-cell verifier with mismatch/incomplete/cursor tests.
8. Only after all fake layers pass, design the runtime adapter and audited editor entrypoints. Do not run them without a separate explicit operator approval.

## 9. Explicit exclusions

- No production restore, production sheet write, gate transition, or operation-session creation is authorized by this design.
- No rebuild of the dashboard.
- No modification to RAW_DATA_SALES, P2_EVENT_INDEX, P1_FACT, Page 1, cache, selector, trigger, or web-app deployment.
- No deletion/renaming/recreation of production FACT tabs.
- No auto-retry, TTL lease expiry, auto-cleanup, or automatic gate opening.


## 10 Progress update — 4 December 2026

- `testMantulProductionRestoreInPlacePlanner()` passed 13/13 in the operator's Apps Script editor. The suite was fake-only and accessed no production resources.
- Added pure `mantulProdRestoreReadBackupOnlyEvidenceWithDeps_(deps, backupSpreadsheetId)` in `FactCompactionProductionBackupOnlyReader.gs`.
- The backup-only reader validates manifest and backup workbook tabs, but deliberately does not read live source dimensions or current source revision. It returns evidence status `BACKUP_CELL_VERIFY_PASS_BACKUP_ONLY` and explicitly reports those source checks as false.
- The planner now requires this backup-only status and separately performs its own source revision and bound-sentinel drift checks.
- Added `testMantulProductionRestoreBackupOnlyEvidenceReader()` (13 fake-only assertions). Awaiting operator execution.
- After source sync, run the backup-only reader suite and rerun the planner suite. No runtime adapter or production mutation is authorized.


## 4 Desember 2026 — Fake-first restore session and resumable writer orchestration core

### Operator test confirmation
- 16:40:44 `testMantulProductionRestoreBackupOnlyEvidenceReader()`: `ok:true`, 13/13, no failures; `runtimeIntegrated:false`, `productionResourcesAccessed:false`, `sourceSpreadsheetAccessed:false`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`.
- 16:41:54 `testMantulProductionRestoreInPlacePlanner()`: `ok:true`, 13/13, no failures; `runtimeIntegrated:false`, `productionResourcesAccessed:false`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`.
- Both results confirm pure-reader/planner contracts only; they do not authorize production restore.

### New pure core
- Added `FactCompactionProductionRestoreSessionCore.gs` with `testMantulProductionRestoreSessionOrchestrator()`.
- Session creation validates the immutable read-only plan, exact P2/P34 sheet set, existing target/backup sheet identities, headers, row counts, grid capacity, manifest fingerprint, currentness binding fingerprint, source revision, and gate generation.
- Session state is versioned and bound to source/target/backup IDs, operation ID, manifest fingerprint, currentness binding fingerprint, source revision, and gate generation.
- Worker lease is separate, persistent-by-contract, and has no TTL. Any existing lease blocks a second worker; unresolved batch blocks lease release.
- Batch preparation is deterministic and bounded to at most 1,000 rows. The session records an active batch before any future runtime writer should touch a spreadsheet. Repeated preparation returns the exact same active batch for ambiguity recovery.
- Actions are ordered per sheet: write backup values including header, then clear only the obsolete tail within the FACT schema columns, then move to the next FACT sheet. No resize/create/delete/copy operation is represented.
- Cursor advancement requires a receipt bound to session, operation, source/target/backup, manifest/currentness fingerprints, revision, generation, exact sheet/range/action, and explicit successful read-back. Failure or ambiguous receipt cannot advance the cursor.
- Active-batch integrity checks reject tampered sheet IDs, ranges, schema width, headers, binding, or batch key. Confirmation time cannot move backwards.
- Session completion only means all planned write and tail-clear batches have confirmed read-back. It is not independent restore verification, does not authorize gate transitions, and does not set production mutation permission.

### Fake-only scope and explicit exclusions
- No Apps Script services, spreadsheet access, Script Properties, ScriptLock, audit ledger, runtime adapter, or Maintenance Gate transition exists in this core.
- No production restore writer, session persistence adapter, worker lease store, independent full-cell verifier, recovery orchestration, or production restore entrypoint has been implemented.
- No production resource was accessed or mutated while implementing this layer.
- A future runtime adapter still requires separate design/review: short locked session/lease persistence; write/read-back outside lock; restart/replay handling; independent full-cell verification from a separate cursor; audit lifecycle; and explicit operator-controlled gate transitions.

### Source changes
- `FactCompactionProductionRestoreSessionCore.gs` added; latest hardening commit `5ca9ace2673a2c1414936b83a6067ea63b9b3b1b`.
- `FactCompactionProductionRestoreCore.gs` already exposes the required exact headers and per-sheet `additionalGridCells:0` in the planner output; no additional planner edit was needed in this phase.
- Regression tests include plan marker/flag/identity/row-total/currentness-binding rejection; lease exclusivity/no-TTL; deterministic bounded batches; replay; receipt/read-back/binding checks; active-batch tamper rejection; cursor monotonicity; tail-clear ordering/schema-only width; second-sheet sequencing; completion only after all batches; and no gate/mutation authorization.

### Next operator validation
1. After workflow source push SUCCESS is confirmed, refresh Apps Script editor.
2. Run `testMantulProductionRestoreSessionOrchestrator()`; send the full log. The test is fake-only and should report `ok:true` with its complete test count and no failures.
3. Re-run `testMantulProductionRestoreBackupOnlyEvidenceReader()` and `testMantulProductionRestoreInPlacePlanner()` only if the session test indicates an integration mismatch or source refresh ambiguity; they previously passed 13/13 each.
4. Do not run production restore, writer, import, refresh/build, publish, cache, trigger, or deployment functions. Do not transition the gate. Gate remains `MAINTENANCE_READY`; external/manual write freeze remains required.
5. After fake tests pass, review the pure state machine and only then design the isolated fake runtime adapter. Do not proceed directly to production adapter or restore.


### Additional hardening before operator test — 4 Dec 2026
- Session test suite now contains 38 fake-only assertions.
- Session validation accepts the explicit initial `READY_TO_WRITE/READY` state (not incorrectly only ACTIVE), then enforces ACTIVE while writing and COMPLETE only when every write and schema-tail clear cursor is complete.
- Batch key now binds session ID, operation ID, target/backup IDs, manifest fingerprint, currentness binding fingerprint, source revision, gate generation, sheet, action, and exact range.
- Persisted active batch is revalidated against the canonical sheet record, cursor, sheet IDs, backup sheet ID, width, headers, max batch size, prepared time, and recomputed batch key. Tampered sheet IDs/ranges fail closed.
- Session cursor totals, tail-clear counts, target/backup sheet-ID uniqueness, phase/cursor consistency, and monotonic confirmation timestamps are checked.
- Latest core hardening commit: `7c6de2b59514739d19b529d13a950314c51dd4a4` (workflow verification pending at time of this documentation update).
- Operator test command remains `testMantulProductionRestoreSessionOrchestrator()`; expected report: 38 tests, no failures, and all runtime/resource/mutation flags false.


## 4 Desember 2026 — Cross-layer writer → verifier → recovery coordinator (fake-only)

### Operator checkpoint sebelum tahap ini
- Pengguna menjalankan testMantulProductionRestoreIndependentVerifierRecoveryContract() pukul 22:27:51: **36/36 PASS**, failures kosong.
- Pengguna menjalankan testMantulProductionRestorePersistenceAuditContract() pukul 22:31:57: **27/27 PASS**, failures kosong.
- Kedua log mengonfirmasi testOnly true, runtimeIntegrated false, seluruh resource/spreadsheet/Script Properties/LockService/audit/gate/mutation flags false.
- Ini adalah validasi Apps Script atas dua contract suite in-memory; bukan bukti service adapter atau restore produksi.

### Source implementation
- File baru: FactCompactionProductionRestoreCrossLayerCoordinatorContract.gs.
- Entrypoint operator: testMantulProductionRestoreCrossLayerCoordinator().
- Suite menghubungkan pure writer session core, fake persistence envelope/store, deterministic fake audit ledger, independent verifier session/cursor, dan recovery inspector melalui satu coordinator state.
- Happy path memodelkan write batch P2/P34, persist-active-batch sebelum range I/O, exact fake read-back, tail clear dalam batas schema, konfirmasi cursor writer, pelepasan lease setelah writer complete, lalu independent full-cell verification dari cursor baru.
- Audit event ID diturunkan secara deterministik dari operation + phase + batch key agar retry setelah ambiguous append memakai ID/payload yang sama. Replay duplicate tidak otomatis menghapus flag ambiguity atau melanjutkan pekerjaan.
- Negative paths mencakup cell mismatch, incomplete verifier, ambiguous persistence write, ambiguous STARTED audit sebelum I/O, ambiguous terminal audit setelah I/O, ambiguous verifier STARTED/terminal audit, active verifier batch, evidence binding mismatch, serta larangan memulai verifier saat writer batch belum selesai.
- Recovery coordinator tidak auto-release lease, tidak auto-clear session, tidak membuka gate, dan tidak mengizinkan production mutation.
- Target suite: **16 assertions**. Belum ada hasil Apps Script operator untuk suite baru.

### Static checks dan source sync
- Static source review: braces seimbang; entrypoint dan Logger output ada; tidak ada referensi langsung ke SpreadsheetApp, PropertiesService, LockService, DriveApp, atau ScriptApp; tidak ada production spreadsheet IDs.
- Source commit terakhir: 1c63ac8fc0df78047540b2515770bdb807edb1f2.
- Workflow #1395 / run 47367716562: exact step Push source to Apps Script completed SUCCESS. Workflow/job masih finalizing pada pemeriksaan terakhir; source push step sudah sukses.
- Source sync bukan web-app deployment.

### Operator validation berikutnya
1. Refresh Apps Script Editor agar source terbaru termuat.
2. Jalankan hanya testMantulProductionRestoreCrossLayerCoordinator().
3. Kirim log JSON lengkap. Target: ok true, tests 16, failures kosong; semua runtime/resource/spreadsheet/Script Properties/LockService/audit/gate/mutation flags harus false.
4. Jika ada failure, jangan turunkan assertion atau menjalankan fungsi produksi; telusuri failure satu per satu.

### Batas dan safety
- Seluruh cross-layer harness memakai in-memory arrays/store/ledger. Ia tidak menguji SpreadsheetApp range semantics, Script Properties, ScriptLock, real audit spreadsheet, quotas/timeouts, concurrency, atau external/manual edit races.
- Belum ada real runtime writer, persistence adapter, worker lease store, persistent independent verifier, recovery endpoint, atau production restore entrypoint.
- Tidak ada restore/import/refresh/build/publish/cache/trigger mutation/gate transition/deployment. P1_FACT dan data produksi tidak disentuh.
- Maintenance Gate tetap terakhir tercatat MAINTENANCE_READY; external/manual write freeze tetap wajib. Jangan gunakan Manage deployments.


### Correction — cross-layer binding hardening (4 Des 2026)
- Coordinator ditambah pemeriksaan konsistensi writer ↔ verifier untuk operation/source/target/backup/manifest/currentness/sourceRevision/gateGeneration dan pemetaan tiap sheet (IDs, row counts, width, exact headers).
- Sesi verifier yang secara internal valid tetapi sheet binding-nya tidak sama dengan writer kini ditolak oleh coordinator sebelum status evidence-ready.
- Ditambahkan assertion WRITER_VERIFIER_SHEET_BINDING_MISMATCH_BLOCKS_READY. Target suite terbaru menjadi **17 assertions**.
- Source commit terbaru: 8f244a851ba33472af9f012d3e92eaa2b0f0e6ae. Workflow #1400 / run 47368019383 sedang berjalan; tunggu exact step Push source to Apps Script SUCCESS sebelum operator test.


### Correction — strict writer-session validation (4 Des 2026)
- Recovery coordinator kini menjalankan mantulProdRestoreValidateSession_() terhadap writer session sebelum menerima status writer COMPLETE.
- Sesi writer palsu yang mengklaim COMPLETE tetapi cursor belum menyelesaikan seluruh write/tail-clear ditolak sebagai WRITER_SESSION_INVALID.
- Assertion baru: FORGED_WRITER_COMPLETE_WITH_INCOMPLETE_CURSOR_BLOCKS_READY. Target test terbaru menjadi **18 assertions**.
- Source commit: a4f5b7663b533b80b76e45186353b4f74f6cc6ca. Workflow #1405 / run 47368254030: exact step Push source to Apps Script completed SUCCESS.
- Source push berhasil; workflow masih menyelesaikan post-job step saat diperiksa. Ini source sync, bukan web-app deployment.


## 4 Desember 2026 — Operator PASS cross-layer coordinator: 81/81 contract assertions

### Hasil operator Apps Script
- 22:27:51 — \`testMantulProductionRestoreIndependentVerifierRecoveryContract()\`: **36/36 PASS**, failures kosong.
- 22:31:57 — \`testMantulProductionRestorePersistenceAuditContract()\`: **27/27 PASS**, failures kosong.
- 22:54:34 — \`testMantulProductionRestoreCrossLayerCoordinator()\`: **18/18 PASS**, failures kosong.
- Semua tiga report menyatakan \`testOnly:true\`, \`runtimeIntegrated:false\`; seluruh flag productionResourcesAccessed, spreadsheetAccessed, scriptPropertiesAccessed, lockServiceAccessed, auditLedgerAccessed, gateTransitionAllowed, dan productionMutationAllowed bernilai false.
- Total terverifikasi oleh operator: **81 assertion PASS** lintas tiga fake/in-memory contract suites.

### Interpretasi
- Ini membuktikan bahwa pure/fake contract layers konsisten saat dijalankan di Apps Script V8: verifier/recovery, persistence/audit, dan alur writer → verifier → recovery coordinator.
- Ini **bukan** integrasi runtime. Tidak ada bukti real PropertiesService serialization/atomicity, LockService concurrency, SpreadsheetApp range semantics, audit spreadsheet behavior, Apps Script quotas/timeouts, process restart, atau external/manual edit races.
- Status restore produksi tetap **NOT READY**. Tidak boleh menjalankan restore, mengubah gate phase, atau menganggap snapshot/backup siap dipulihkan hanya dari hasil 81/81 ini.

### Next milestone — runtime adapter readiness review (design-only)
- Lakukan review lintas source dan desain sebelum membuat adapter layanan Apps Script.
- Pecah adapter menjadi persistence/session store, lock/lease boundary, backup/target range I/O, audit lifecycle, independent verifier runtime, recovery/restart coordinator, serta operator entrypoints.
- Setiap operasi harus memiliki urutan persist-before-I/O, read-back, deterministic idempotency/reconciliation, ambiguity fail-closed, dan tidak ada automatic lease/session cleanup atau automatic gate open.
- Review harus menghasilkan daftar blocker, kontrak interface, state transitions yang diizinkan, failure matrix, dan urutan implementasi/test. Belum boleh mengakses resource produksi atau membuat production restore entrypoint.
- Persetujuan eksplisit terpisah diperlukan sebelum implementasi runtime adapter yang memakai Apps Script services. Production restore tetap memerlukan review, dry-run/test environment, dan operator approval tersendiri.

### Safety
- Tidak ada production spreadsheet, backup, maintenance gate, Script Properties, audit ledger, trigger, cache, import, refresh/build, restore, publish, atau deployment yang diakses/diubah pada checkpoint ini.
- \`P1_FACT\` tetap di luar cakupan dan tidak disentuh.
- Gate terakhir tercatat \`MAINTENANCE_READY\`; status itu hanya menandakan jalur yang berpartisipasi telah quiesced, bukan mencegah edit manual/external. External/manual write freeze tetap wajib.
- User tetap mengelola deployment sendiri; jangan gunakan Manage deployments.


## 10. 5 December 2026 — Runtime adapter readiness review (design-only)

The combined source review is recorded in `MANTUL_PRODUCTION_RESTORE_RUNTIME_ADAPTER_CONTRACT.md`. This section clarifies the implementation boundary and does not authorize a production writer.

### Architecture clarification
- `MaintenanceGateAdapter.gs` already contains real Apps Script gate, admission/lease, operator authorization, and operational audit runtime paths. Do not recreate or replace it.
- The missing work is the restore-specific runtime adapter: persistent restore envelope/worker lease, backup and target range adapter, restore-idempotent audit reconciliation, persistent independent verifier, recovery inspection/reconciliation, and audited restore-phase transitions.
- Existing restore planner, backup-only evidence reader, writer session core, fake runtime adapter, persistence/audit contract, independent verifier/recovery contract, and cross-layer coordinator remain non-production/pure/fake components.

### Runtime constraints found in source
1. Maintenance Gate and restore metadata use the same script-wide ScriptLock. Never nest a lock-owning gate wrapper inside a restore metadata lock. Gate state/blocker validation and restore envelope/lease update must be composed inside one short lock acquisition using low-level non-locking helpers. All spreadsheet range I/O occurs after releasing the lock.
2. Gate state and restore envelope are separate Script Properties records. They cannot be treated as one atomic transaction. Persist deterministic transition intent, perform the server-derived gate transition, read it back, then confirm the restore envelope. A restart between these steps must be handled by read-only reconciliation.
3. Existing operational audit append holds the shared ScriptLock while opening the audit workbook, appending, flushing, and reading back; it does not deduplicate event IDs. Restore needs a separate deterministic event-ID reconciliation contract. Audit ambiguity must block range I/O or cursor advancement as appropriate. The shared-lock latency/timeout impact must be measured before selecting a sink strategy.
4. Fake persistence uses an 8,000-character envelope cap and an injected non-authenticating digest. Real Script Properties behavior and maximum combined writer/verifier envelope size remain untested.
5. 1,000 rows is only the current pure-core batch ceiling, not a proven safe runtime slice. Benchmark 250/500/1,000 rows for 16-column P2 and 19-column P34 ranges.
6. The pure planner's target capacity checks are fake-tested only in this review. No current live production in-place capacity was inspected or certified.

### Mandatory adapter ordering
Persist active batch → reconcile STARTED audit event → read backup and target ranges → write or clear the exact deterministic range only when needed → read target back and compare every cell → persist receipt/cursor confirmation → reconcile terminal audit event. On any ambiguous result, retain the active batch and worker lease; never advance or start another batch.

The independent verifier must re-read Operation Evidence and backup-only evidence, use a cursor separate from the writer, compare headers/all cells/tail blanks, and mark pass only after both FACT sheets are complete. Writer completion is not verification evidence.

### Failure and recovery rules
- Property write/read-back ambiguity: no range I/O; inspect exact persisted revision/payload.
- STARTED audit ambiguity: no range I/O until the exact event is reconciled.
- Write/clear/read-back ambiguity: retain active batch and lease; re-read the exact target range; only replay the same batch after validating all bindings.
- Terminal audit ambiguity: operation may already have mutated data; reconcile target and audit event before continuing.
- Mismatch, source drift, missing/recreated tab, capacity failure, gate/envelope disagreement, or invalid lease: stop and fail closed.
- No automatic TTL expiry, lease takeover, session deletion, cursor reset, or gate opening.

### Implementation sequence after separate approval
1. Isolated Apps Script project: real Script Properties envelope and ScriptLock adapter tests.
2. Isolated restore audit reconciliation tests, including duplicate/concurrent/ambiguous append.
3. Isolated SpreadsheetApp range adapter tests and batch/quota/timeout measurements.
4. Integrated writer, independent verifier, forced interruption/restart, and recovery tests.
5. Separate production proposal and explicit production approval.

Status remains **DESIGN ONLY / NO PRODUCTION WRITER**. No production resource or Apps Script service was accessed by this review; no gate transition or deployment occurred. Never use Manage deployments.

## 8. Audit runtime dependency gate — isolated Stage 2 evidence (5 December 2026)

The isolated audit adapter has now passed five real Apps Script runtime cases, a two-invocation same-project concurrency probe, and a lock-timeout probe. The concurrency result is limited to cooperative executions in one script project; it is not a Sheets-native unique constraint or a global exactly-once guarantee.

Post-test source review found that the candidate adapter scans the full EVENT_ID column under the shared project ScriptLock. Its observed lock holds were approximately 2.9–3.9 seconds on the small test sink. The existing Maintenance Gate operational audit writer uses the same project lock while performing Spreadsheet I/O and does not deduplicate event IDs. This creates an unresolved contention and idempotency dependency for any future restore audit lifecycle.

Consequently:
- The Stage 2 adapter must not be integrated unchanged into the production restore writer.
- The existing operational audit writer must not be assumed restore-idempotent.
- Any Sheets-based candidate must preserve serialized event precheck → append → flush → exact read-back for cooperating writers; it must also bound lookup work and pass an isolated growing-ledger/short-lock contention benchmark with thresholds declared in advance.
- If out-of-project/manual writers cannot be excluded, use a datastore with an enforced unique event key / transactional create-if-absent or retain the explicit no-global-uniqueness limitation.
- These are design gates only. No production restore writer, audit migration, Gate transition, FACT write, backup access, trigger, or deployment is authorized. Production restore remains **NOT READY**.
