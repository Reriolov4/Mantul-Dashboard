# Mantul Production Restore — Combined Contract Review and Runtime Readiness Gate

Date: 4 December 2026  
Branch: `perf/page2-single-pass`  
Status: REVIEW ONLY — REAL RUNTIME ADAPTER NOT IMPLEMENTED

## 1. Operator validation baseline

The operator ran `testMantulProductionRestoreIndependentVerifierRecoveryContract()` at 22:07:41:
- `ok:true`, 26 assertions, `failures:[]`.
- `testOnly:true`.
- `runtimeIntegrated:false`, `productionResourcesAccessed:false`, `spreadsheetAccessed:false`, `scriptPropertiesAccessed:false`, `lockServiceAccessed:false`, `auditLedgerAccessed:false`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`.

The three named pure/fake contract layers now pass:
- Restore session / resumable writer orchestration: 38/38.
- Persistence / audit contract: 25/25.
- Independent verifier / recovery contract: 26/26.
- **Subtotal for these three layers: 89/89.**

Other separately passing fake suites recorded in the handoff include the isolated fake runtime adapter (25/25), in-place planner (13/13), and backup-only evidence reader (13/13). Do not collapse these separate suites into a claim of runtime integration. The subtotal 89/89 is not a complete production readiness score.

## 2. What has actually been proven

- Pure state transitions and fake in-memory contracts accept the modeled sequencing, replay, mismatch, incomplete-verification, and fail-closed recovery cases covered by their assertions.
- The fake writer harness models persist-before-I/O, exact-range read-back, and replay after ambiguous outcomes.
- The fake persistence/audit contract models envelope serialization, revision/digest consistency, lock ordering, and event reconciliation.
- The fake verifier models an independent cursor, bounded cell comparison, header/tail checks, and no PASS before both sheets complete.
- None of these suites executes Apps Script services or accesses production resources.

## 3. Static review findings that block a real runtime adapter

### 3.1 Canonical FACT schema binding — implemented in fake contract; operator retest pending

This gap was addressed in source commit `4d52ed315b26663915a429b2b486a08a012f086c`: the pure verifier now reads sheet names, exact headers, and widths from the existing server-owned `MANTUL_PROD_RESTORE_SHEETS_` constant via `mantulProdRestoreVerifyCanonicalSchema_()`. Binding and persisted session validation enforce the canonical schema version, exact ordered names, exact headers, exact widths, positive sheet IDs, and per-workbook ID uniqueness. The fake fixture now uses the full canonical widths (P2 16 columns; P34 19 columns), with five new negative assertions. The Apps Script operator retest is pending; target is 31/31.

This does not complete runtime binding. A future adapter must still prove spreadsheet IDs, actual sheet IDs, backup manifest identity/fingerprint, currentness binding, source revision, and gate generation from server-side evidence. It must not accept client-provided schema or arbitrary headers copied from backup.

### 3.2 Recovery inspection needs strict persisted-session validation at its boundary

The current pure recovery inspector is intentionally small and receives an already-materialized session plus evidence flags. Before runtime use, the adapter must parse/validate the full versioned verifier envelope, validate every cursor/status/active-batch invariant, and bind operation ID, source/target/backup IDs, manifest/currentness fingerprints, gate generation, and audit state. A shallow presence check must never be treated as proof that a persisted session is valid.

### 3.3 Persistence fake assertions need another quality pass

The current persistence/audit suite passes 25/25, but some safety assertions are weaker than their names imply. In particular, `NO_AUTOMATIC_LEASE_RELEASE` checks a local object and lock depth rather than exercising a state transition after an ambiguous batch. Before runtime work, strengthen the fake contract so unresolved batch + ambiguous persistence/audit demonstrably preserve the exact lease/session envelope and block release/reassignment. Keep the 25 existing assertions and add explicit cases; do not lower assertion standards.

### 3.4 Existing operational audit writer is not yet restore-idempotent

The existing operational audit append/read-back path is not event-ID deduplicating. The fake audit contract proves only the modeled idempotency behavior. A runtime restore-specific audit reconciliation layer must be designed and reviewed independently; do not claim the existing audit writer already satisfies this requirement.

### 3.5 Real service semantics remain untested

Still unproven:
- Real ScriptLock contention, timeout, and lock release behavior.
- Script Properties serialization, property size limits, durability, and ambiguous set/read-back outcomes.
- SpreadsheetApp getValues/setValues/clearContent behavior for large ranges, dates, blanks, and exact dimensions.
- Flush/read-back semantics and quotas/timeouts for the expected FACT row counts.
- Concurrent executions, execution termination, trigger overlap, and manual/external edits during I/O.
- Audit spreadsheet append/read-back ambiguity and duplicate reconciliation.
- End-to-end resume after an actual Apps Script execution timeout.

## 4. Required next implementation stage — still fake-only

Before any production service adapter, harden the pure/fake contracts in this order:

1. Add a server-owned canonical schema descriptor for P2_OUTLET_FACT and P34_EVENT_FACT, or point all future adapters to one existing authoritative schema source. Include exact headers and widths; do not copy headers from an untrusted backup.
2. Add verifier constructor tests for wrong headers, wrong widths, wrong schema version, wrong source/target/backup IDs, duplicate IDs, and mismatched manifest/currentness/gate bindings.
3. Make recovery inspection validate the complete verifier session and its evidence binding; add corrupt session, forged VERIFIED status, incomplete cursor, stale active batch, and operation mismatch tests.
4. Strengthen persistence/audit lease-preservation tests for ambiguous save, ambiguous read-back, unresolved active batch, STARTED audit uncertainty, and terminal audit uncertainty. Prove no release, takeover, or fresh batch is possible until explicit reconciliation.
5. Add cross-layer contract tests that feed writer-complete state into independent verification, then mismatch/incomplete/recovery states back into a single operation coordinator. Keep all dependencies in memory.
6. Review the complete design and update a runtime implementation checklist. Only after the fake gaps close should a separate runtime-adapter implementation proposal be prepared.

## 5. Runtime implementation gates (not yet authorized)

A future runtime implementation must be a separate, explicitly reviewed stage. It must include:
- One bounded versioned Script Properties envelope for session + lease + active batch + verifier checkpoint, with strict canonical serialization and read-back.
- Short ScriptLock critical sections only; no nested lock; no lock held during audit or Spreadsheet I/O.
- Restore-specific idempotent audit reconciliation with deterministic event IDs.
- Backup-only identity/schema validation against pinned source constants and the bound Operation Evidence.
- In-place writer with zero grid growth and strict sheet ID/header/dimension checks.
- Independent persistent full-cell verifier with its own cursor, exact read-back, timeout-safe resumability, and complete tail checking.
- Manual recovery workflow that preserves blockers; no auto-clear, auto-release, or gate opening.
- Non-production integration test plan, quotas/size measurement, and operator runbook.
- Explicit operator approval before any production writer or restore entrypoint is added or invoked.

## 6. Safety status

- Latest documented gate state remains `MAINTENANCE_READY`; verify live state before any future operation.
- External/manual write freeze remains mandatory; Maintenance Gate does not block direct edits or non-cooperating writers.
- Operation Evidence and backup fingerprints are consistency evidence, not authenticated signatures.
- No restore, production writer, runtime verifier, recovery endpoint, import, refresh/build, publish, cache mutation, trigger mutation, gate transition, or deployment was performed for this review.
- `P1_FACT` remains untouched and out of scope.
- Do not use Manage deployments.


## 7. Canonical schema hardening update (4 Dec 2026)

The fake verifier schema-trust gap is now addressed by source commit `4d52ed315b26663915a429b2b486a08a012f086c`. The canonical schema is reused from `MANTUL_PROD_RESTORE_SHEETS_`; no second header definition was introduced. Five assertions were added, bringing the verifier/recovery contract target to 31 tests. Handoff and journal record the change. Source and documentation workflow runs must each be checked for the exact `Push source to Apps Script` step before claiming sync complete. Operator Apps Script retest remains pending. Runtime identity/evidence binding and strict recovery-session validation remain open blockers.


## 8. Strict recovery validation update (4 Dec 2026)

The fake recovery boundary was hardened in commits `afdf615da60221ffeeaebbb479a8740796f2c43c` and `c867e19cb17752b47c9659a10f4e60c8fd7af131`. The verifier session validator now checks canonical schema, session metadata, phase/status/completion consistency, per-sheet cursor/status, and deterministic active-batch key + operation/session + sheet IDs + range + width + binding fingerprint. The recovery inspector invokes this validator and requires exact operation/source/target/backup/manifest/currentness/source-revision/gate-generation/schema binding. It rejects forged VERIFIED with incomplete cursors, INCOMPLETE sessions, stale/tampered active batches, and operation evidence mismatch.

Five additional assertions were added. An isolated V8 run passed 36/36 with all resource/gate/mutation flags false. This is not an Apps Script operator test. Workflow #1376 / run `47363267920` completed SUCCESS, including the exact `Push source to Apps Script` step. Operator retest of the 36-assertion entrypoint remains pending.

Remaining fake-only work: strengthen persistence/audit lease preservation after ambiguous save/readback/audit outcomes while an active batch is unresolved; prove no release, takeover, or fresh batch; then add cross-layer writer → verifier → recovery coordinator tests. Runtime service adapter remains blocked until those contracts pass and a separate implementation review is completed.


## 9. Persistence lease-preservation hardening update (4 Dec 2026)

The weak `NO_AUTOMATIC_LEASE_RELEASE` assertion has been replaced with an in-memory persisted-envelope scenario containing an unresolved active batch and worker lease. Under ambiguous property write-after-apply, the test proves the same batch key and lease token remain persisted, release is blocked, acquisition/takeover is blocked, and prepare replays the existing batch instead of creating a new one. Two additional tests cover ambiguous read-back and ambiguous STARTED audit append with equivalent state-preservation checks. The persistence/audit suite now targets 27 assertions and passed 27/27 in isolated V8. Apps Script operator retest is pending; no real persistence/lock/audit service is exercised.

Source commit: `fc73b86ac525fc3d50dd906a495b3e47a795d178`. Next after operator retests of persistence/audit (27) and verifier/recovery (36): add cross-layer writer → verifier → recovery coordinator fake tests. Runtime adapter remains blocked.


## 10. Missing operator log resolved in source (4 Dec 2026)

The persistence/audit test had no explicit `Logger.log` call; it only returned its report. This explains the user's missing Execution log and is not evidence of a test failure. Commit `bd1c906d277762481abb436766d428bdc2b6a910` now emits a labeled JSON report and preserves the return value. Isolated V8 fake test remains 27/27 PASS. Workflow #1386 / run `47365373059` and exact `Push source to Apps Script` step are SUCCESS. Operator retest after source sync is pending; do not interpret the earlier blank log as a PASS.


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


## 12. 5 December 2026 — Combined source review and runtime adapter contract

### Repository checkpoint
- Reviewed branch head `06408f2075b23b7b5b3f878581a5b7d61768ff2f`; the 81/81 operator contract baseline remains the latest recorded checkpoint.
- Workflow #1413 / run `47370232963`: completed SUCCESS; exact `Push source to Apps Script` step completed SUCCESS.
- Added the dedicated design-only contract `MANTUL_PRODUCTION_RESTORE_RUNTIME_ADAPTER_CONTRACT.md` in commit `4e7f97ce7ba21f1f6226e07190b4b45f22aef540`. Its source-push workflow must be checked independently before claiming sync.

### Important architecture clarification
- `MaintenanceGateAdapter.gs` already contains real Apps Script runtime code for gate state, Script Properties, ScriptLock, leases/import/build sessions, operator authorization, and operational audit. Do not rebuild this subsystem.
- The missing component is specifically the **restore runtime adapter**: real restore session persistence/worker lease, backup/target range I/O, restore-idempotent audit reconciliation, persistent independent verifier, recovery endpoint, and restore-specific audited gate transition lifecycle.
- The existing restore planner, backup-only reader, writer session core, fake runtime adapter, persistence/audit contract, independent verifier/recovery contract, and cross-layer coordinator remain pure/fake layers.

### Static source findings
1. Gate and restore metadata both use the script-wide `LockService.getScriptLock()`. A restore adapter must use one lock acquisition per metadata transaction and must never call a gate wrapper that reacquires the same lock. Spreadsheet range I/O must be outside the metadata lock.
2. Gate and restore session are separate Script Properties records; there is no multi-key atomic transaction. Persist phase intent, apply one server-derived gate transition, read it back, then confirm the restore envelope. Interruption requires read-only reconciliation.
3. Existing `mantulGateAppendOperationalAuditWithDeps_()` acquires the same ScriptLock while it opens the audit spreadsheet, appends, flushes, and reads back. It does not deduplicate by event ID. Repeating an ambiguous append can create duplicate rows. The fake deterministic audit contract is not yet wired to this sink.
4. The fake persistence contract enforces an 8,000-character envelope cap and tests an injected non-authenticating checksum. Real Script Properties serialization, size behavior, read-back, durability, and contention remain untested.
5. The restore batch ceiling is 1,000 rows. This is not a measured safe runtime batch size; a 1,000-row batch covers up to 16,000 P2 cells or 19,000 P34 cells before read-back.
6. The pure planner checks in-place target sheet IDs and grid capacity through injected dependencies. This review did not read production metadata and establishes no current in-place capacity proof. The prior replacement-copy cell estimate is not evidence that in-place capacity is sufficient.
7. The gate core defines restore phases, but the runtime adapter does not yet provide the complete restore-specific audited transition and reconciliation lifecycle.
8. The Operation Evidence slot is immutable binding evidence, not a progress store. Its fingerprints are consistency checksums, not authenticated signatures; source revision/Drive timestamps are non-atomic drift sentinels.

### Required interface and failure controls
The dedicated runtime adapter contract defines:
- one bounded versioned restore envelope with revision/CAS, strict parse, digest/binding validation, and exact property read-back;
- one short shared ScriptLock critical section for gate/blocker check + restore metadata/lease update, without nested lock acquisition;
- deterministic active batches persisted before range I/O, exact target read-back before cursor advancement, and same-batch replay only after binding validation;
- restore-specific deterministic audit event IDs and event-ID/payload reconciliation before retry; STARTED ambiguity blocks range I/O, terminal ambiguity preserves the unresolved batch/lease;
- independent full-cell verifier with its own persistent cursor and fresh backup/evidence validation;
- read-only recovery inspection and no automatic TTL expiry, lease takeover, session clear, cursor reset, or gate open;
- explicit handling for property ambiguity, audit ambiguity, lock timeout, range failure, read-back mismatch, process termination, source drift, and gate/envelope disagreement.

### Required test strategy
After separate approval, implement only in a separate non-production Apps Script project first:
1. persistence + lock adapter and real property-size/read-back/concurrency tests;
2. restore audit adapter including duplicate/concurrent/ambiguous append reconciliation;
3. Spreadsheet range adapter with 250/500/1,000-row measurements, date/blank/type cases and replay;
4. integrated writer, independent verifier, forced interruption, restart and recovery tests;
5. only then prepare a separate production proposal and seek fresh approval.

### Decision
- Continue the current architecture; no evidence justifies a rebuild.
- Production restore remains **NOT READY**.
- Current work is design-only. The next approval request is limited to Stage 1 isolated runtime adapter implementation, after confirming the separate test Apps Script project and resolving the shared ScriptLock/audit strategy.
- No production resource, gate, Script Properties, audit ledger, spreadsheet, trigger, cache, import, build, refresh, restore, publish, or deployment was accessed or changed by this review. `P1_FACT` remains untouched.

### Stage 2 audit concurrency clarification — 5 December 2026
- The audit writer's serialization lock is a distinct critical section from restore metadata/gate locks. Do not nest them: finish/release the metadata lock, then invoke the audit writer, which acquires the project ScriptLock for event lookup → append → flush → exact read-back.
- This deliberate audit exception does not change the rule that restore FACT range I/O occurs outside metadata locks. The project-wide audit ScriptLock may still block other project executions using ScriptLock; this must be measured in isolation and reviewed separately before production adoption.
- The candidate Google Sheets protocol only serializes cooperating writers in the same Apps Script project. It does not constrain manual edits, external clients, or other script projects. If exclusive single-project routing cannot be enforced, use a datastore with an enforced unique key or keep exactly-once unclaimed and fail closed.
- Design detail and test matrix are in MANTUL_RESTORE_AUDIT_RECONCILIATION_STAGE2_DESIGN.md §7D. No runtime adapter, test-sink append, trigger, deployment, or production operation is authorized by this review.

## 7. Stage 2 audit runtime evidence and remaining production blockers (5 December 2026)

The isolated Stage 2 audit adapter now has operator evidence: 5/5 runtime cases PASS, same-project concurrency PASS (one ACKNOWLEDGED append and one ALREADY_RECORDED_EXACT replay; verifier matchCount=1), and lock-timeout PASS (LOCK_UNAVAILABLE with no Spreadsheet I/O or append). This is additional isolated audit-adapter evidence only; it does not complete the restore runtime adapter.

A follow-up source review identifies production blockers:
- Stage 2 scans the full EVENT_ID column while holding the project ScriptLock; lookup cost grows with ledger row count.
- Observed ScriptLock holds were 2.864–3.877 seconds on the small test sink. No growing-ledger or production contention benchmark exists.
- MaintenanceGateAdapter.gs uses the same project ScriptLock for gate state/lease/admission and also holds it during operational audit Spreadsheet I/O. Its existing audit writer does not deduplicate event IDs.
- The cooperative lock does not exclude manual edits, external clients, or writers in other Apps Script projects. It is not a datastore-enforced unique key.

Readiness decision:
- Do not integrate the Stage 2 adapter unchanged into production or treat the existing Gate audit writer as restore-idempotent.
- Preserve the atomic cooperative writer critical section if Sheets remains the sink; do not split precheck and append across lock boundaries.
- Before any production consideration, complete a separately approved isolated performance stage using a disposable sink, predeclared thresholds, growing-ledger measurements, and concurrent short-lock probes. Alternatively, select a datastore with enforced unique event keys if the writer boundary cannot be guaranteed.
- No production writer, Gate integration, audit migration, FACT access, backup access, trigger, deployment, or restore operation is authorized. **Production restore remains NOT READY.**
