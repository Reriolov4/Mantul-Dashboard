## 5 Desember 2026 — Candidate A2a short-lock probe contention correction (source-only)

### Checkpoint yang dikunci
- Branch: `restore-runtime-stage1-isolated`.
- Source: `MantulRestoreAuditStage4CandidateA2aBenchmark.gs`.
- Source commit terakhir: `e519e9e2315a8073bc71a4b6300391923a5702e6`.
- Source blob SHA: `5c7f3d9c9e1e8b53132cf98260c4ea3e4dc31804`.
- Source push workflows: run `47530423722` (#175) dan `47530474383` (#176), keduanya completed SUCCESS; job `push-test-project` dan step `Push source to isolated test Apps Script project` SUCCESS.
- Hasil operator `53/53` PASS berlaku untuk revisi sebelumnya, bukan untuk source baru ini. Revisi sekarang memiliki **55 fake assertions** dan menunggu retest.

### Temuan source review dan koreksi
- Review statis menemukan deadlock urutan logis pada short-lock probe lama: fungsi probe mengklaim attempt menggunakan ScriptLock yang sama dengan holder. Ketika holder aktif, probe baru dapat mengklaim setelah holder melepaskan lock; pemeriksaan ACTIVE kemudian melihat DONE. Dengan demikian, probe lama berisiko tidak mengukur contention yang dimaksud.
- Koreksi source-only:
  1. Tambahkan entrypoint `armMantulRestoreAuditCandidateA2aShortLockProbeStage4()` untuk mengklaim dan menyimpan marker `ARMED` sebelum holder berjalan.
  2. Holder hanya berjalan jika attempt terakhir benar-benar ARMED.
  3. Probe mengubah marker satu arah dari ARMED menjadi MEASURING menggunakan UserLock terpisah.
  4. UserLock dilepas sebelum probe meminta ScriptLock terukur; tidak ada nested lock.
  5. Probe kemudian meminta ScriptLock yang sama dengan holder, sehingga wait dapat benar-benar mengukur overlap. Completion hanya menerima marker MEASURING dan menyimpan COMPLETE.
  6. Jika holder tidak overlap, attempt tetap dicatat dan state fail-stop; tidak ada retry atau penggantian attempt.
- Urutan operator setelah ledger pass dan prepare: **arm attempt → jalankan holder → sekitar 500 ms setelah log LOCK_HELD_1000MS jalankan probe → ulangi arm/holder/probe untuk setiap sampel**.
- Penambahan dua kontrak fake memverifikasi marker ARMED/MEASURING, klaim terpisah dari ScriptLock terukur, dan penolakan start kedua. Suite sekarang 55 assertion.
- Ini perbaikan urutan desain yang belum membuktikan concurrency Apps Script nyata. Fake lock tetap bukan real concurrency.

### Pemeriksaan statis setelah koreksi
- 35 function declarations; tidak ada nama fungsi duplikat.
- 55 assertion terdeteksi.
- Pemeriksaan leksikal delimiter/string/comment seimbang; ini bukan parser Apps Script penuh.
- Tidak ada pemanggilan runtime oleh assistant.

### Batas keselamatan dan status
- Source sync ke isolated Apps Script project terkonfirmasi oleh dua workflow di atas; bukan web-app deployment.
- Tidak ada sink A2a dibuat, Script Properties runtime ditulis, Advanced Sheets Service diaktifkan, append/benchmark/probe dijalankan, atau production/backup/Gate/FACT/restore writer/trigger diakses.
- Candidate A2a runtime/API/performance: NOT TESTED.
- Stage 3 dan Candidate A: PERFORMANCE FAIL / STOP.
- Production restore: NOT READY.
- Jangan menjalankan bootstrap, ledger benchmark, prepare/arm/holder/probe/summary runtime, atau mengaktifkan Advanced Sheets sebelum ada approval eksplisit terpisah.

### Next action tunggal
Tunggu source push SUCCESS (sudah terkonfirmasi), lalu operator jalankan hanya `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`. Target source revision ini: `ok:true`, `tests:55`, `failures:[]`, seluruh safety flags false. Setelah hasil diterima, lanjutkan source-only review; jangan lompat ke runtime.

### Estimasi progres keseluruhan
- Estimasi engineering keseluruhan sampai restore production-safe: sekitar **40–45%**.
- Desain/prosedur, isolasi, backup/restore rehearsal evidence, adapter contracts dan fake harness: mayoritas telah dibangun, tetapi beberapa komponen masih perlu integrasi/verifikasi.
- Real runtime/performance Candidate A2a, end-to-end restore integration, rehearsal final, operational runbook sign-off, dan production authorization masih belum selesai.
- Angka ini estimasi milestone berbobot, bukan persentase file atau jumlah test. Production readiness tetap **0% / NOT READY** sampai seluruh gate runtime, performance, recovery, dan rehearsal lulus.

---

## 5 Desember 2026 — Koreksi dua assertion bootstrap Candidate A2a

- Retest pengguna: 53 assertions, 2 failures; semua safety flags false dan fake-only.
- `orphan_bootstrap_token_mismatch_is_rejected`: kandidat yang diberikan tetap ada tetapi namanya mengandung token lama. Klasifikasi yang benar adalah `CANDIDATE_SHAPE_INVALID_MANUAL_REVIEW`, bukan `NO_CANDIDATE_FOUND_MANUAL_REVIEW`. Test expectation dikoreksi; classifier tetap fail-closed dan tidak melakukan pinning.
- `bootstrap_claim_persists_unique_attempt_token_before_creating`: assertion sebelumnya dievaluasi setelah test sengaja mengubah bootstrap state menjadi `READY`, sehingga bukan lagi memeriksa state saat claim dibuat. Assertion dipindah tepat setelah bootstrap claim pertama dan kini memeriksa hasil claim sukses, token tersimpan sama dengan token hasil, serta state masih `CREATING`.
- Jumlah assertion tetap 53. Perubahan hanya pada fake test source; tidak mengubah runtime integration atau akses layanan.
- Menunggu push workflow SUCCESS dan retest pengguna atas satu fungsi fake-only. Jangan jalankan bootstrap/benchmark/probe runtime atau mengaktifkan Advanced Sheets.

## 5 Desember 2026 — Koreksi fake Properties contract Candidate A2a

- Error runtime dari pengguna: `TypeError: props.getProperties is not a function` pada `mantulAuditRT4A2aBMPropertyBudget_`, dipanggil dari fake contract suite.
- Akar masalah: factory `fakeProps()` hanya menyediakan `getProperty()` dan `setProperty()`, sedangkan helper budget membutuhkan `getProperties()`.
- Koreksi source: fake adapter kini menyediakan `getProperties()` yang mengembalikan shallow copy dari map internal, sesuai perilaku snapshot PropertiesService dan mencegah mutasi snapshot mengubah store fake.
- Ditambahkan assertion `fake_properties_snapshot_is_detached`. Target suite berubah dari 52 menjadi **53 assertions**.
- Perubahan hanya pada source test harness di branch `restore-runtime-stage1-isolated`; tidak menyentuh production, backup, sink, Script Properties, Spreadsheet, lock, trigger, Advanced Sheets, benchmark, atau deployment.
- Validasi runtime 53/53 masih menunggu pengguna menjalankan hanya `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` setelah source push SUCCESS.
- Jangan jalankan bootstrap, budget runtime preflight, benchmark, prepare, holder, probe, summary, atau mengaktifkan Advanced Sheets. Production restore tetap NOT READY.

## 5 Desember 2026 — Candidate A2a property-budget guard dan orphan-bootstrap evidence (source-only)

### Source checkpoint
- Branch: `restore-runtime-stage1-isolated`.
- Source file: `MantulRestoreAuditStage4CandidateA2aBenchmark.gs`.
- Latest source change: commit `6825e50c8e98441d6f5e5d3af0a109b0fccfeddc` (property-budget preflight); preceding implementation commit `28963a7d88344de95f8896fb391264ea7d9e7005`.
- Source blob SHA after latest change: `e3551166baca89abb7d2619fe2ce334a95728f4e`.
- Expected fake contract suite: **52 assertions**. This revision has NOT yet been run in Apps Script; prior 39/39 result applies only to the previous source revision.

### Property storage safety
- Current Google Apps Script quotas document a 9 KB maximum per property value and 500 KB total per property store: https://developers.google.com/apps-script/guides/services/quotas
- New preflight uses UTF-8 byte accounting for existing key/value pairs and planned A2a evidence. It reserves space for 100 raw trial records, 20 durable probe-attempt markers, aggregate probe evidence, and metadata.
- Individual raw records and probe markers are capped at 2,048 bytes; aggregate probe JSON is capped at 8,192 bytes.
- The harness imposes an operational ceiling of 350 KiB, leaving at least 150 KiB below the documented 500 KB store limit, including a 16 KiB explicit reserve inside the estimate.
- Existing Script Properties are included in the estimate. A value above the documented 9 KB cap, or projected use above 350 KiB, fails closed.
- Preflight occurs before sink creation and before the benchmark RUNNING claim. Probe preparation repeats the budget check and returns a distinct budget-failure status.
- The estimate is conservative planning, not a guarantee against undocumented accounting overhead or quota changes. Runtime remains untested.

### Orphan bootstrap evidence
- Bootstrap claim now persists a timestamp attempt token before setting state `CREATING`.
- The disposable workbook name includes the same token: `DISPOSABLE — Mantul Restore Audit Stage 4 Candidate A2a [BOOTSTRAP <token>]`.
- If execution stops after workbook creation but before sink ID / READY persistence, the token provides a deterministic manual search key. Existing CREATING/attempt markers continue to block a second bootstrap.
- A pure classifier accepts operator-supplied candidate evidence and checks exact tokenized name, accessibility, non-denied ID, exactly one `AUDIT_EVENTS` tab, exact A:G headers, and header-only dimensions.
- Even exactly one matching candidate is classified `ORPHAN_CANDIDATE_REQUIRES_MANUAL_CONFIRMATION`; `safeToPin:false`, `automaticAction:false`. No code pins an ID, searches Drive, deletes candidates, clears markers, or creates a replacement.
- Zero candidates, multiple candidates, malformed shape, token mismatch, or diagnostic error remain manual-review/STOP conditions.

### Static validation
- Source contains 37 function declarations with no duplicate declarations.
- Lightweight lexical delimiter scan passed: balanced braces, parentheses, and brackets; no unterminated strings/comments detected. This is not a full Apps Script parser.
- Fake contract assertions detected: **52** (39 previous + 13 new quota/bootstrap assertions).
- No Apps Script runtime, Script Properties, spreadsheet, sink creation, Advanced Sheets enablement, benchmark, probe, trigger, Gate, FACT, production, backup, restore writer, or deployment was accessed or modified by the assistant.

### Next operator validation
1. Wait for source-push workflow and isolated Apps Script push step to report SUCCESS.
2. Run only `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` in the isolated Apps Script project.
3. Expected: `ok:true`, `tests:52`, `failures:[]`, and all service/sink/production safety flags false.
4. Do NOT run bootstrap, budget runtime preflight entrypoints, benchmark, prepare, holder, probe, summary, or enable Advanced Sheets Service. A runtime experiment still requires separate explicit approval.
5. If 52/52 passes, continue source-only review and refine the operator manual orphan-search checklist. Production restore remains NOT READY.

## 3 Desember 2026 — Implementasi BUILD recovery diagnostic (read-only)

### Perubahan source
- `MaintenanceGateAdapter.gs` menambahkan pure helper `mantulClassifyBuildRecovery_(facts)`. Lima klasifikasi: `IDLE`, `RESUMABLE_CANDIDATE`, `ORPHAN_CHECKPOINT`, `ORPHAN_BUILD_SESSION`, `NEEDS_MANUAL_REVIEW`.
- Klasifikasi fail-closed menjadi `NEEDS_MANUAL_REVIEW` jika diagnostic error, lease aktif, trigger bootstrap duplikat, checkpoint corrupt/invalid, sourceId mismatch, phase tidak dikenal, staging yang diwajibkan hilang, atau BUILD session corrupt/invalid. Tidak ada klasifikasi yang mengizinkan auto-reconciliation; `safeToReconcile` selalu false.
- Fake adapter test menambahkan delapan assertion untuk lima klasifikasi dan empat kondisi fail-closed (corrupt session, source mismatch, active lease, duplicate trigger). Target adapter test berubah dari 47 menjadi 55.
- Status gate menambahkan field aman `kind` untuk session; token BUILD tidak pernah disertakan dalam ringkasan diagnostik.
- `Code.gs` menambahkan `auditMantulBuildRecoverySnapshotReadOnly()`. Fungsi ini menyatukan best-effort/non-atomic checkpoint summary, source/phase validation, inventory staging/pack, gate phase + active lease/session summary, dan trigger bootstrap yang terlihat. Hanya membaca; tidak membuat/menghapus trigger, tidak menulis Script Properties, tidak memodifikasi sheet, dan tidak menjalankan worker.
- Snapshot menandai scope trigger sebagai akun eksekutor saat ini. Snapshot tidak atomik: checkpoint, gate, spreadsheet dan trigger dibaca melalui service berbeda. Hasilnya diagnosis saja, bukan izin resume/cleanup.
- Jika ada pembacaan gagal, checkpoint/session corrupt, lease aktif, source mismatch, phase/staging tidak valid, atau trigger duplikat, klasifikasi harus fail-closed ke `NEEDS_MANUAL_REVIEW`.
- Tidak ada explicit reconciliation function pada tahap ini. Tidak ada penghapusan session/trigger, gate transition, refresh, build, import, restore, publish, atau perubahan data produksi yang dilakukan assistant.

### Static checks
- Helper classifier, snapshot function, session safe-field, dan penambahan fake tests terdeteksi pada source.
- Kurung kurawal `{}` seimbang pada `MaintenanceGateAdapter.gs` dan `Code.gs` (pemeriksaan tekstual sederhana, bukan parser JavaScript).
- Audit teks pada body snapshot tidak menemukan operasi tulis yang dikenal (`setProperty`, `deleteProperty`, `newTrigger`, `deleteTrigger`, `clearContents`, `setValues`).
- Belum ada eksekusi Apps Script untuk 55 fake assertions atau snapshot runtime. Belum ada pengujian real ScriptLock concurrency.

### Validasi berikutnya
1. Jalankan `testMantulMaintenanceGateLeaseAdapter()`; target 55 tests, seluruhnya PASS.
2. Jika fake test lulus, jalankan `auditMantulBuildRecoverySnapshotReadOnly()` untuk memperoleh snapshot diagnostik read-only. Periksa bahwa tidak ada token session yang tampil dan hasil klasifikasi sesuai kondisi aktual.
3. Jangan jalankan continuation/rebuild atau mengubah session/trigger berdasarkan snapshot ini tanpa review terpisah.
4. Sesudah hasil runtime ditinjau, baru rancang explicit reconciliation dengan lock ordering yang bebas deadlock dan preconditions fail-closed.

## 3 Desember 2026 — Audit BUILD recovery / reconciliation (statis, tanpa mutasi)

### Ringkasan
- Audit dilakukan pada `MaintenanceGateCore.gs`, `MaintenanceGateAdapter.gs`, dan `Code.gs` di branch `perf/page2-single-pass`, setelah retest 50/50 PASS.
- Tidak ada source runtime yang diubah pada tahap audit ini. Tidak ada Apps Script execution, Script Properties, spreadsheet, cache, trigger, refresh, build, import, restore, atau publish yang dijalankan/dimodifikasi oleh assistant.
- Kesimpulan: mekanisme normal resume aman untuk checkpoint + BUILD session yang masih utuh; belum ada prosedur rekonsiliasi khusus untuk orphan BUILD session setelah checkpoint hilang. Jangan menghapus session secara manual atau memanggil helper completion sebagai jalan pintas.

### Jalur recovery yang tersedia sekarang
1. `getMantulDashboardBuildStatus()`: read-only untuk checkpoint ringkas dan jumlah trigger bootstrap yang terlihat.
2. `auditMantulBootstrapCheckpointReadOnly()`: read-only untuk checkpoint, kesesuaian source spreadsheet, phase/offset, status metadata, staging/pack sheet, last error, dan trigger yang terlihat.
3. `mantulGateStatus_()`: read-only untuk phase gate, active lease count/list, active session count/list, dan begin-failure diagnostic. Session summary sengaja tidak mengeluarkan token; record BUILD internal juga memuat kind, startedAt, beginLeaseId.
4. `auditMantulProjectTriggersReadOnly()`: read-only untuk trigger milik akun yang menjalankan fungsi saja; bukan inventaris global seluruh owner.

### Temuan utama / klasifikasi
- **Checkpoint ada + BUILD session ACTIVE:** kandidat resume, bukan otomatis aman. Verifikasi sourceId cocok, phase dikenal, staging/pack sesuai phase, lastError dipahami, active leases tidak menunjukkan worker/refresh yang sedang berjalan, lalu continuation normal dapat dilanjutkan lewat jalur admitted yang tersedia. Jika trigger tidak ada, manual continuation yang admitted membuat ulang trigger. Jangan menjalankan rebuild paksa.
- **Checkpoint ada + BUILD session tidak ada / corrupt:** orphan checkpoint. Existing code menolak continuation sebelum worker dan tidak membuat trigger. Jangan membuat BUILD session pengganti secara manual; bukti apakah checkpoint berasal dari build yang valid belum cukup.
- **Checkpoint tidak ada + BUILD session ACTIVE:** orphan BUILD session / kandidat finalisasi terputus. Bisa terjadi bila worker telah menghapus checkpoint lalu adapter gagal menghapus session. Continuation normal tidak dapat membersihkannya: trigger path dapat memperoleh admission karena session ada tetapi worker akan mengembalikan IDLE; manual path ditolak oleh checkpoint-required guard. Session tetap menjadi blocker QUIESCE.
- **Checkpoint dan BUILD session sama-sama tidak ada:** BUILD lifecycle idle dari sisi kedua marker; tetap cek gate phase, active leases/sessions lain, dan trigger sebelum tindakan maintenance.
- **Checkpoint/session corrupt, sourceId mismatch, staging tidak konsisten, active lease nonzero, atau status ambigu:** STOP dan eskalasi audit; tidak ada auto-clear.

### Risiko / batas desain yang ditemukan
- `mantulGateCompleteBuildSessionWithDeps_()` hanya memeriksa callback checkpoint bernilai false dan record session ACTIVE sebelum delete. Ia tidak menyimpan bukti worker COMPLETE, tidak memeriksa token completion dari worker, dan tidak mengunci worker ScriptLock. Dalam jalur normal pemanggilnya hanya wrapper continuation yang memanggilnya setelah hasil COMPLETE; jangan memanggil low-level/runtime completion helper untuk recovery manual.
- Bila adapter gagal menghapus session setelah checkpoint hilang, `finally` tetap melepaskan continuation lease. Ini benar untuk mencegah lease request bocor, tetapi menyisakan BUILD blocker yang tidak dapat dibersihkan oleh resume normal.
- `mantulGateStatus_()` menampilkan session type/status/start time dan metadata, tetapi tidak menampilkan BUILD kind atau beginLeaseId; untuk investigasi penuh diperlukan snapshot diagnostik yang aman tanpa membocorkan token.
- `auditMantulBootstrapCheckpointReadOnly()` dan `mantulGateStatus_()` adalah dua pembacaan terpisah, bukan satu snapshot atomik. Worker dapat mengubah checkpoint di antara dua pembacaan. Hasilnya hanya diagnostik, bukan otorisasi untuk menghapus session.
- `mantulBootstrapEnsureTrigger_()` hanya memastikan minimal satu trigger ada; tidak merapikan trigger duplikat. Audit trigger perlu memastikan jumlahnya tidak lebih dari satu. Trigger audit hanya melihat trigger milik akun eksekutor.
- State machine `RECOVERY_VERIFIED` saat ini terkait verifikasi snapshot/cells/metadata gate, bukan mekanisme untuk menghapus BUILD session orphan. Jangan menyamakan kedua recovery tersebut.

### Prosedur operasional aman saat ini
1. Jangan jalankan refresh, rebuild, manual continuation, atau menghapus trigger/session jika ada anomali.
2. Jalankan hanya fungsi read-only: `getMantulDashboardBuildStatus()`, `auditMantulBootstrapCheckpointReadOnly()`, `mantulGateStatus_()`, dan `auditMantulProjectTriggersReadOnly()`.
3. Cocokkan checkpoint/sourceId, phase, staging/pack sheet, lastError, trigger count, gate phase, active lease list, dan BUILD session status. Ingat hasil lintas fungsi bukan snapshot atomik.
4. Jika checkpoint + session valid dan gate mengizinkan continuation, lanjutkan hanya melalui entrypoint gated normal setelah investigasi. Jika checkpoint hilang + session ada, jangan lanjutkan; tandai sebagai orphan dan tahan QUIESCE.
5. Jangan hapus session/trigger atau mengubah phase gate untuk memaksa lanjut. Jangan mengubah RAW, INDEX, P2/P34 facts, staging, atau P1_FACT sebagai bagian rekonsiliasi ini.

### Rancangan rekonsiliasi yang direkomendasikan (belum diimplementasikan)
- Tambahkan diagnostic snapshot read-only yang menyatukan checkpoint summary + BUILD session safe fields + gate phase/leases + visible trigger count + staging inventory; beri label `bestEffort/nonAtomic` kecuali semua data bisa dikunci secara konsisten.
- Tambahkan prosedur explicit reconciliation terpisah, bukan auto-clear. Prasyarat minimal: gate ditutup (tidak ada admission baru), tidak ada active lease, worker ScriptLock berhasil diperoleh, checkpoint benar-benar tidak ada, BUILD session record valid, trigger bootstrap yang terlihat dihitung/dikelola, dan hasil verifikasi INDEX/P2/P34 serta metadata publish dibuktikan. Semua syarat harus diperiksa ulang dalam critical section yang tepat sebelum menghapus hanya BUILD session yang tokennya cocok.
- Jika checkpoint masih ada, session corrupt, source mismatch, ada active lease, atau bukti output belum lengkap, reconciliation harus menolak dan mempertahankan blocker.
- Reconciliation harus idempotent, audit-log setiap keputusan, tidak menyentuh data sheet, dan tidak boleh membuka gate otomatis. Membuka gate tetap prosedur maintenance terpisah dengan verifikasi snapshot/restore dan explicit approval.
- Sebelum implementasi, desain lock ordering agar tidak deadlock antara worker ScriptLock dan gate ScriptLock. Jangan pernah menahan gate lock selama inspeksi spreadsheet atau pekerjaan sheet.

### Next
- Tahap berikutnya: implementasikan hanya read-only diagnostic snapshot dan pure fake tests untuk klasifikasi kondisi (IDLE, RESUMABLE_CANDIDATE, ORPHAN_CHECKPOINT, ORPHAN_BUILD_SESSION, NEEDS_MANUAL_REVIEW). Setelah hasil test lulus, baru desain/implementasi explicit reconciliation function dengan fail-closed preconditions. Tidak ada production recovery/cleanup pada tahap ini.
- Retest sebelumnya tetap tercatat: adapter 47/47 dan bootstrap integration 3/3 PASS setelah Code.gs correction. Audit recovery ini statis dan belum punya runtime test.

---

## 3 Desember 2026 — Retest setelah koreksi BUILD finalize/admission

- Pengguna menjalankan `testMantulMaintenanceGateLeaseAdapter()` pukul 19:04:27: `ok:true`, `testOnly:true`, `tests:47`, `failures:[]`.
- Pengguna menjalankan `testMantulBootstrapGateIntegration()` pukul 19:05:30: `ok:true`, `testOnly:true`, `tests:3`, `failures:[]`.
- Total regression fake tests setelah Code.gs correction commit `3895f1f47b3013800b737ab54f5ed770eb32303e`: 50/50 PASS.
- Ini mengonfirmasi fake regression suite tetap lulus setelah perubahan urutan FINALIZE (cache/trigger cleanup sebelum checkpoint deletion) dan pengetatan trigger creation di admitted continuation.
- Batas validasi tetap berlaku: bukan real Apps Script ScriptLock concurrency, trigger runtime, atau endpoint integration. Bootstrap fake test tidak mengakses Script Properties, trigger, spreadsheet, maupun worker. Belum ada refresh/rebuild/continuation produksi, import, restore, atau maintenance gate production yang dijalankan.
- Next: lanjutkan audit desain recovery/reconciliation untuk BUILD session yang tertinggal setelah checkpoint hilang atau kegagalan adapter completion. Fokus pada prosedur diagnostik dan pemulihan eksplisit yang aman; jangan membuat auto-clear dan jangan mengubah data produksi. Page 1/P1_FACT tetap di luar scope.

---

## 3 Desember 2026 — Konfirmasi source sync audit BUILD

- Code.gs correction commit `3895f1f47b3013800b737ab54f5ed770eb32303e`: workflow `47099091973` completed SUCCESS; job `push` and step `Push source to Apps Script` SUCCESS.
- Handoff update commit `c905fe2a9c8b2bef8cf0735c0499c74d86a42553`: workflow `47099236322` completed SUCCESS; step `Push source to Apps Script` SUCCESS.
- Journal update commit `8b7fb2b86a706911aec82f99cf02228c22b4b9e4`: workflow `47099246644` completed SUCCESS; step `Push source to Apps Script` SUCCESS.
- Source sync selesai; ini bukan web-app deployment. Tidak ada deployment web app yang dilakukan.
- Next action: pengguna menjalankan ulang dua fungsi test-only setelah sync: `testMantulMaintenanceGateLeaseAdapter()` (47 tests) dan `testMantulBootstrapGateIntegration()` (3 tests). Tidak perlu menjalankan refresh, rebuild, continuation manual/trigger, atau gate production.

---

## 3 Desember 2026 — Audit statis refresh → bootstrap → continuation → finalize

### Hasil audit
- Jalur utama refresh: `refreshMantulDashboard()` memperoleh `REFRESH_DASHBOARD` lease sebelum masuk ke `refreshMantulDashboardCore_()`. Semua monthly INDEX/P2/P34 work pada orchestrator berjalan di bawah lease luar tersebut; tidak mengambil nested gate lease.
- Jalur bootstrap dari refresh: BUILD session didaftarkan atomik memakai admitted refresh lease sebelum checkpoint dan trigger dibuat. Bootstrap mandiri memakai `mantulGateBeginBuildSession_('BOOTSTRAP', ...)`, yang mendaftarkan session sebelum callback membuat checkpoint/trigger.
- Checkpoint lama: wajib memiliki BUILD session valid dan source spreadsheet cocok. Checkpoint tanpa session ditolak fail-closed.
- Continuation refresh memakai outer refresh lease; trigger handler memakai `mantulGateRunBuildContinuation_('TRIGGER', ...)`; manual resume memakai `mantulGateRunBuildContinuation_('MANUAL', ...)`. Worker core berjalan di luar gate lock dan tetap memakai ScriptLock worker untuk mencegah dua batch berjalan bersamaan.
- QUIESCE menghitung seluruh session key pada prefix bersama, termasuk BUILD, sehingga BUILD session aktif menjadi blocker sampai diselesaikan.
- Worker COMPLETE baru menghapus BUILD session jika checkpoint sudah tidak ada. Worker BUSY/IN_PROGRESS tidak menyelesaikan session. Worker error mempertahankan checkpoint/session dan menghapus trigger untuk mencegah retry otomatis; manual continuation yang admitted dapat membuat ulang trigger dan resume. Ini fail-closed yang disengaja, bukan auto-expiry.
- Standalone `rebuildMantulAllIndexesVerified()` memulai BUILD session terdaftar sebelum checkpoint/trigger, lalu memakai manual continuation gate.

### Temuan dan koreksi
- Ditemukan celah finalisasi: checkpoint semula dihapus sebelum `cacheDashboardData_()` dan `mantulBootstrapRemoveTrigger_()`. Jika salah satu operasi gagal, BUILD session tertinggal tanpa checkpoint dan continuation normal tidak dapat melanjutkan.
- Ditemukan juga trigger dapat dibuat ulang pada cabang existing-checkpoint sebelum continuation admission jika helper resume dipanggil langsung.
- Code.gs commit `3895f1f47b3013800b737ab54f5ed770eb32303e` memperbaiki keduanya:
  1. Cache update dan trigger removal dijalankan ketika checkpoint masih ada; checkpoint dihapus sebagai operasi terakhir sebelum worker mengembalikan COMPLETE.
  2. Existing-checkpoint branch tidak lagi membuat trigger. Trigger dibuat oleh refresh continuation di bawah outer REFRESH_DASHBOARD lease, atau manual continuation setelah BUILD continuation admission.
- Dengan urutan ini, kegagalan cache/trigger cleanup mempertahankan checkpoint + BUILD session sehingga proses masih dapat di-resume. Jika penghapusan BUILD session oleh adapter sendiri gagal setelah checkpoint hilang, blocker tetap fail-closed dan memerlukan rekonsiliasi eksplisit; tidak ada auto-clear yang berisiko mengabaikan build yang belum tervalidasi.

### Validasi dan batas
- User menjalankan `testMantulMaintenanceGateLeaseAdapter()` pukul 18:38:15: 47/47 PASS.
- User menjalankan `testMantulBootstrapGateIntegration()` pukul 18:40:23: 3/3 PASS.
- Kedua hasil tersebut mendahului commit koreksi Code.gs di atas. Keduanya adalah fake tests; belum membuktikan real ScriptLock concurrency, trigger execution, atau endpoint runtime. Ulangi kedua test-only functions setelah source sync commit koreksi selesai.
- Audit bersifat statis terhadap source branch `perf/page2-single-pass`. Tidak ada Apps Script runtime, spreadsheet produksi, Script Properties, cache, trigger, refresh, build, import, restore, atau publish yang dijalankan/dimodifikasi oleh assistant. Page 1/P1_FACT tidak disentuh. Source sync bukan web-app deployment.

### Preferensi workflow pengguna
- Pengguna meminta agar instruksi kerja yang sudah jelas langsung dieksekusi sampai tahap yang aman, tanpa meminta persetujuan berulang seperti “oke lanjut/gas”. Jangan menunda langkah rutin yang sudah termasuk dalam instruksi. Tetap minta otorisasi hanya untuk tindakan produksi atau tindakan berisiko yang memang membutuhkan persetujuan eksplisit.

### Next
- Pastikan source sync workflow untuk commit Code.gs dan workflow dokumentasi selesai SUCCESS.
- Setelah source sync, jalankan ulang hanya `testMantulMaintenanceGateLeaseAdapter()` (47 assertions) dan `testMantulBootstrapGateIntegration()` (3 assertions). Jangan menjalankan refresh/rebuild/trigger atau mengaktifkan gate produksi pada tahap ini.
- Berikutnya audit recovery/reconciliation untuk kasus BUILD session tertinggal setelah checkpoint hilang atau adapter completion gagal, tanpa melakukan perubahan pada data produksi.

---

## 3 Desember 2026 — Integrasi BUILD lifecycle ke Code.gs (source sync PASS; runtime validation pending)

- User menjalankan `testMantulMaintenanceGateLeaseAdapter()` dua kali pada versi adapter 44 assertion: kedua hasil `ok:true`, `tests:44`, `failures:[]`. Fake tests tidak membuktikan ScriptLock concurrency nyata atau Code.gs endpoint integration.
- Source adapter completion helper: commit `e4b55f630b6989e853536da8ba57e924405c86f8` menambahkan runtime wrapper `mantulGateCompleteBuildSession_()` agar refresh yang sudah memiliki outer lease dapat menyelesaikan BUILD session setelah checkpoint hilang tanpa mengambil nested continuation lease.
- Integrasi Code.gs: commit `73a2698abb2b1c50543aa12bb62b95081a557d32`.
  - `refreshMantulDashboard()` menjadi wrapper dengan satu `REFRESH_DASHBOARD` lease; core menerima lease tersebut. Semua monthly INDEX/P2/P34 work tetap berjalan di bawah lease luar, tanpa lease nested pada helper.
  - Jika refresh perlu bootstrap, session BUILD didaftarkan atomik menggunakan admitted refresh lease sebelum status BUILDING, checkpoint, atau trigger dibuat.
  - Bootstrap mandiri memakai `mantulGateBeginBuildSession_('BOOTSTRAP', ...)`, sehingga session terdaftar sebelum checkpoint/trigger.
  - Checkpoint lama tanpa BUILD session terdaftar diperlakukan sebagai orphan: tidak dibuatkan trigger dan tidak dilanjutkan otomatis. Proses berhenti fail-closed untuk rekonsiliasi manual.
  - `mantulContinueDashboardBuild_()` (trigger) dan `mantulContinueDashboardBuild()` (manual) menjadi gated continuation entrypoints; worker lama dipisah ke `mantulContinueDashboardBuildCore_()`.
  - Refresh yang sudah admitted menjalankan worker core di bawah outer refresh lease, lalu menyelesaikan BUILD session hanya setelah worker COMPLETE dan checkpoint terverifikasi hilang. Ini menghindari nested lease.
  - `rebuildMantulAllIndexesVerified()` memulai BUILD session mandiri lalu memakai manual continuation gate.
  - `buildMantulReadIndex()` dilindungi `BUILD_READ_INDEX` lease; fallback internal incremental memanggil core langsung untuk menghindari nested lease.
- Failure worker tetap mempertahankan checkpoint/session; gate denial tidak menjalankan worker sehingga tidak menghapus checkpoint/trigger. Gate lock hanya dipakai untuk admission/session state; operasi sheet tetap di luar gate lock dan tetap memakai ScriptLock worker yang sudah ada.
- Source sync workflows: adapter `47093332422` SUCCESS (termasuk `Push source to Apps Script`); Code.gs `47093402412` SUCCESS (termasuk `Push source to Apps Script`). Ini source sync, bukan web-app deployment.
- Static syntax parse untuk Code.gs dan MaintenanceGateAdapter.gs: PASS. Ini bukan Apps Script runtime test dan belum menguji concurrency nyata atau endpoint integration.
- Belum ada fungsi refresh/build/restore/import/publish/trigger yang dijalankan oleh assistant; tidak ada production spreadsheet, Script Properties, cache, atau trigger yang disentuh oleh assistant. Page 1/P1_FACT tidak diubah.
- Next: user boleh menjalankan ulang hanya `testMantulMaintenanceGateLeaseAdapter()` (target 44/44) sebagai adapter regression check. Setelah itu lakukan audit integrasi read-only dan rancang tes runtime aman; jangan jalankan refresh/build/trigger atau mengaktifkan production gate sebagai bagian dari validasi ini.

---


## 3 Desember 2026 — BUILD session registration atomicity correction (runtime retest required)

- Review setelah user menjalankan fake adapter 40/40 menemukan BUILD session check-and-set sebelumnya berjalan di luar gate lock. Dua begin request berbarengan berpotensi menimpa session record.
- Source commit `c8246cbcd2b2e259a096f2f5bc68d6c798ff467c`, file `MaintenanceGateAdapter.gs`: pendaftaran dipisah ke `mantulGateRegisterBuildSessionWithDeps_`, yang memvalidasi begin lease dan memeriksa/menulis BUILD session di dalam satu gate-lock critical section.
- `mantulGateBeginBuildSessionWithDeps_` sekarang mengambil begin lease, mendaftarkan session secara atomik, baru memanggil callback checkpoint/trigger; lease dilepas di `finally`.
- Ditambahkan 2 fake assertions: registrasi wajib punya begin lease dan session telah terdaftar sebelum callback start berjalan. Target test kini 42 assertions. Hasil runtime untuk commit ini belum ada.
- Ini memperbaiki race check-and-set pada session registration, tetapi fake lock tetap tidak mensimulasikan konkurensi ScriptLock nyata.
- Belum ada integrasi Code.gs refresh/build/bootstrap/trigger. Belum ada Apps Script runtime/data/Script Properties/cache/trigger/refresh/build/import/restore/publish yang dijalankan assistant.
- Next: source sync, user jalankan hanya `testMantulMaintenanceGateLeaseAdapter()` target 42/42; setelah PASS baru lanjut integrasi Code.gs. Page 1/P1_FACT tetap di luar scope.

---

## 3 Desember 2026 — Persistent BUILD/BOOTSTRAP session adapter (fake test menunggu)

### Perubahan source
- Commit: `9101845c5f6a9760a3eb9c5597cacdd5ffafff3c`; file `MaintenanceGateAdapter.gs`.
- Ditambahkan persistent session type `BUILD` pada prefix session yang sama dengan blocker import.
- `mantulGateBeginBuildSessionWithDeps_`: memperoleh lease saat gate OPEN, mendaftarkan BUILD session terlebih dahulu, baru menjalankan callback yang akan membuat checkpoint/trigger.
- `mantulGateAdmitBuildContinuationWithDeps_`: hanya sesi BUILD terdaftar yang boleh memperoleh continuation lease; sesi aktif dapat drain di OPEN/CLOSING/QUIESCING.
- `mantulGateRunBuildContinuationWithDeps_`: menjalankan worker di luar gate lock, dan hanya menyelesaikan session bila worker mengembalikan status COMPLETE serta callback checkpoint check memastikan checkpoint sudah tidak ada.
- Worker gagal mempertahankan session/checkpoint; session stale tidak auto-expire atau ditimpa. Gate denial tidak menjalankan callback sehingga checkpoint/trigger tidak disentuh.
- Runtime convenience wrappers tersedia, tetapi belum dipanggil oleh Code.gs.

### Fake tests ditambahkan
- Skenario baru: register-before-checkpoint/trigger, BUILD session menahan QUIESCE, continuation drain saat CLOSING, finalization setelah checkpoint hilang, denied worker tidak cleanup, failed worker mempertahankan blocker, premature completion ditolak, stale session tidak auto-expire.
- Total target fake adapter test sekarang 40 assertion (32 sebelumnya + 8 baru). Hasil runtime belum ada; minta user menjalankan hanya `testMantulMaintenanceGateLeaseAdapter()` setelah source sync.
- Workflow source-to-Apps-Script run `47091311711` SUCCESS. Ini source sync, bukan web-app deployment.

### Batas / next
- Belum ada integrasi `refreshMantulDashboard`, `buildMantulReadIndex`, monthly/incremental refresh, bootstrap start/resume, manual worker, atau trigger handler.
- Belum ada runtime Apps Script yang dijalankan assistant; tidak ada spreadsheet, Script Properties, cache, trigger, import, refresh/build, restore, atau publish yang disentuh.
- Setelah fake test 40/40 PASS dari user, review kembali lifecycle dan integrasikan entrypoints dengan pemisahan core worker. Hindari nested lease dan jangan hapus checkpoint/trigger saat admission ditolak.
- Page 1/P1_FACT tetap di luar scope.

---

## 3 Desember 2026 — Maintenance Gate: import contract review PASS; build-worker design next

### Bukti pengujian terbaru
- User menjalankan ulang `testMantulMaintenanceGateLeaseAdapter()` setelah import wrappers tersinkron: `ok:true`, `tests:32`, `failures:[]`.
- Fake adapter test tidak menguji Apps Script ScriptLock concurrency nyata atau integrasi endpoint runtime.

### Review statis kontrak import
- FULL begin menerima metadata asli dan mengembalikan `token`; append/finish menerima `payload.token`.
- MONTHLY begin menerima `year/month/p1Total/rawTotal/filename` dan mengembalikan `token`; append/finish/abort menerima `payload.token`.
- UI MONTHLY calls yang ditemukan di `Scripts.html` cocok dengan wrapper publik.
- Adapter token key cocok: FULL `SALES_IMPORT_TOKEN`; MONTHLY `MANTUL_MONTHLY_IMPORT_TOKEN`.
- Semua tujuh public RPC names dipertahankan. Review statis tidak menemukan mismatch bentuk argumen pada endpoint yang diaudit.
- Tidak ada perubahan source dari review ini; tidak ada import sungguhan dijalankan.

### Desain tahap berikutnya — refresh/build/bootstrap/trigger
- `refreshMantulDashboard()` adalah synchronous orchestrator yang memanggil beberapa helper dan dapat masuk ke bootstrap worker. Jangan menambahkan nested leases pada helper yang dipanggil dari orchestrator.
- `buildMantulReadIndex()`, `refreshMantulReadIndexMonthly_()`, dan `refreshMantulReadIndexIncremental_()` memiliki ScriptLock internal. Gate lease harus berada di luar callback kerja dan tidak boleh memegang gate lock selama operasi sheet yang panjang.
- Bootstrap menyimpan checkpoint lintas eksekusi dan time trigger `mantulContinueDashboardBuild_` melanjutkan batch. Per-batch lease saja tidak cukup: gate harus membedakan bootstrap yang sudah aktif dari bootstrap baru, mengizinkan worker yang sudah terdaftar untuk drain saat CLOSING/QUIESCING, dan menahan QUIESCE sampai checkpoint selesai atau dibatalkan secara terkontrol.
- `refreshMantulDashboard()` dapat memanggil `mantulContinueDashboardBuild_()` langsung; manual resume dan trigger memakai worker yang sama. Rencana implementasi perlu memisahkan core worker dari entrypoint gated agar tidak ada nested lease.
- Jangan menghapus checkpoint, trigger, atau staging saat gate menolak worker. Tidak boleh ada retry loop saat gate tertutup.
- Tahap berikut: rancang generic persistent BUILD/BOOTSTRAP session dan fake interleaving tests; baru setelah itu implementasikan guard refresh/build/trigger. Page 1 tetap terpisah.

### Safety
- Tidak ada Apps Script runtime, spreadsheet produksi, Script Properties, cache, trigger, import, refresh/build, restore, atau publish yang dijalankan/dimodifikasi oleh assistant.
- Source sync sebelumnya dan docs sync adalah workflow GitHub → Apps Script source, bukan web-app deployment. User tetap mengelola deployment web app manual.

---

## 3 Desember 2026 — Maintenance Gate: integrasi lifecycle import FULL dan MONTHLY (source-only)

### Perubahan source
- Commit: `407ef50f45e8cf6fc750a4e7f61d7f00c505c21e`.
- File: `DataService.gs`; workflow source-to-Apps-Script run `47089357745` SUCCESS.
- Public RPC names dipertahankan. Implementasi lama dipindahkan ke internal `Ungated_` functions; wrapper publik sekarang meminta admission dari adapter:
  - FULL: `beginSalesImport`, `appendSalesImportChunk`, `finishSalesImport`.
  - MONTHLY: `beginMonthlyDataImport`, `appendMonthlyDataImportChunk`, `finishMonthlyDataImport`, `abortMonthlyDataImport`.
- Begin menggunakan `mantulGateRunImportBegin_`: lease begin singkat, callback import lama berjalan tanpa gate lock, token legacy diverifikasi dan mirror session didaftarkan sebelum lease dilepas.
- Append menggunakan `mantulGateRunImportContinuation_`: hanya token sesi yang cocok boleh melanjutkan; sesi yang telah terdaftar dapat drain selama CLOSING/QUIESCING.
- Finish dan MONTHLY abort meminta completion mirror setelah callback sukses. Adapter memeriksa token legacy sudah tidak aktif sebelum menghapus mirror session.
- Tidak ada `abortSalesImport` pada source saat ini; tidak dibuat endpoint baru atau asumsi abort untuk FULL. FULL session yang gagal/expired tetap fail-closed dan memerlukan rekonsiliasi eksplisit.
- Source importer, validasi, backup, publish, rollback, partisi, dan business rules tidak diubah; hanya fungsi publik dialihkan melalui wrapper.
- Tidak ada Page 1/P1_FACT read integration atau refresh/build/trigger integration dalam tahap ini.

### Batas dan bukti
- Workflow sync source sukses, bukan web-app deployment. User tetap melakukan deployment manual bila diperlukan.
- Tidak ada Apps Script runtime yang dijalankan oleh assistant. Tidak ada production spreadsheet, Script Properties, cache, trigger, import, refresh, build, restore, atau publish yang disentuh.
- Hasil fake adapter test terakhir dari user sebelum integrasi import: 32/32 PASS. Hasil itu menguji adapter generik, bukan endpoint import Apps Script atau ScriptLock nyata.
- Prefix token yang dipakai adapter cocok dengan source: FULL `SALES_IMPORT_TOKEN`, MONTHLY `MANTUL_MONTHLY_IMPORT_TOKEN`.
- Risiko fail-closed disengaja: jika source finish menghapus token tetapi callback kemudian gagal sebelum wrapper menyelesaikan mirror, session gate tetap menjadi blocker sampai rekonsiliasi.

### Next
1. Jalankan ulang hanya `testMantulMaintenanceGateLeaseAdapter()` pada Apps Script project yang sudah menerima source sync; target 32/32.
2. Jangan jalankan import sungguhan atau close/quiesce/open gate.
3. Setelah adapter test PASS, lakukan review statis endpoint lifecycle dan lanjutkan integrasi refresh/build/bootstrap/trigger secara terpisah.
4. Jangan menganggap sync Apps Script sebagai deployment Web App.

---

## 2 Desember 2026 — Inventaris jalur admission, read/cache, write, refresh, dan trigger

### Hasil audit source statis (branch `perf/page2-single-pass`)
Audit dilakukan dengan membaca source GitHub saja; tidak menjalankan Apps Script dan tidak mengakses/mengubah data produksi.

#### A. Web entry dan pembacaan Page 1–4
- `doGet()` langsung merender `Index`; belum ada maintenance admission check.
- Page 1 RPC: `getDashboardData()`. Fungsi membaca cache setelah menentukan sumber P1_FACT/DATA_SALES; gate harus dicek sebelum cache lookup/return.
- Page 2 RPC: `getPage2InitialPayload()`, `getPage2DashboardData(filters)`, `page2GetMeta()`, `getPage2CustomerTrendCarton(filters)`. `page2Cached_()`, cache chunked, dan cache hit di initial/filter endpoint harus berada setelah admission.
- Page 2 source resolver `page2Source_()` memilih P2_OUTLET_FACT jika siap, jika tidak fallback ke P2_EVENT_INDEX. Fallback tidak boleh melewati maintenance gate.
- Page 3 RPC: `getPage3InitialPayload(mode)`, `getPage3OutletData(filters)`; keduanya melalui `page34ReadEventIndex_()`.
- Page 4 RPC: `getPage4InitialPayload(mode)`, `getPage4BothSkuData(filtersByMode)`, `getPage4SkuData(filters)`; source melalui `page4ReadSource_()` → `page34ReadEventIndex_()`.
- Page 3/4 resolver `page34ReadEventIndex_()` memilih P34_EVENT_FACT jika siap, fallback ke P2_EVENT_INDEX jika FACT belum siap. Gate harus lebih luar dari resolver dan semua cache/response.

#### B. Import lintas-RPC (critical writes)
- Full import: `beginSalesImport`, `appendSalesImportChunk`, `finishSalesImport`; token disimpan pada `SALES_IMPORT_TOKEN` dan metadata `SALES_IMPORT_EXPECTED/WRITTEN/STARTED/FILENAME`. `abortSalesImport` tidak tampak pada daftar fungsi di source saat ini; jangan mengasumsikan tersedia.
- Monthly import: `beginMonthlyDataImport`, `appendMonthlyDataImportChunk`, `finishMonthlyDataImport`, `abortMonthlyDataImport`; sesi menggunakan prefix `MANTUL_MONTHLY_IMPORT_`.
- Lock saat ini bersifat per-RPC, bukan sepanjang sesi upload. Gate harus menolak begin baru setelah CLOSING, tetapi mengizinkan continuation/finish/abort hanya untuk token sesi yang sudah terdaftar dan masih sah, sesuai kebijakan drain yang akan dirancang.
- `finishSalesImport` melakukan publish staging ke live; `finishMonthlyDataImport` melakukan penggantian partisi live P1/RAW dengan backup dan rollback. Finish/publish harus dianggap critical section.
- `cacheDashboardData_()` memperbarui cache Page 1; tidak boleh dipakai untuk mengembalikan akses selama gate tertutup.

#### C. Refresh, build, dan maintenance writes
- `refreshMantulDashboard()` adalah orchestrator refresh bulanan; dapat memperbarui INDEX/FACT, memulai/resume bootstrap, memperbarui timestamp, menghapus stale marker, dan menulis cache.
- INDEX writers: `buildMantulReadIndex()`, `refreshMantulReadIndexMonthly_()`, `refreshMantulReadIndexIncremental_()`.
- P2 FACT writers: `buildPage2OutletFact()`, `refreshPage2OutletFactIncremental_()`, `refreshPage2OutletFactMonthly_()`.
- P34 FACT writers: `buildPage34EventFact()`, `refreshPage34EventFactIncremental_()`, `refreshPage34EventFactMonthly_()`.
- Bootstrap/build: `rebuildMantulAllIndexesVerified()`, `mantulStartOrResumeBootstrap_()`, `mantulContinueDashboardBuild()`, private worker `mantulContinueDashboardBuild_()`, serta langkah INDEX/P2/P34 dan finalize.
- Wrapper publik dan worker privat sama-sama perlu guard yang tepat. Jangan hanya mengunci menu/manual entrypoint karena refresh bisa memanggil worker internal dan trigger memanggil continuation langsung.
- `buildMantulReadIndex()` dan bootstrap melakukan staging, sheet create/delete/rename, dan update Script Properties; semuanya maintenance/write class, bukan sekadar read.

#### D. Trigger
- Handler yang dipasang: `mantulContinueDashboardBuild_` melalui `MANTUL_BOOTSTRAP_TRIGGER_`; time-based setiap 1 menit.
- Handler tersebut saat ini adalah worker `mantulContinueDashboardBuild_()` yang mengambil ScriptLock, membaca checkpoint, memproses batch, publish final state, dan menghapus trigger saat selesai/gagal.
- Trigger yang terlihat melalui `auditMantulProjectTriggersReadOnly()` hanya trigger milik akun pelaksana. Audit statis tidak membuktikan trigger milik akun lain tidak ada.
- Gate harus dicek oleh trigger worker sendiri sebelum mulai batch; jika tertutup, trigger tidak boleh meneruskan write. Perlu desain aman agar trigger tidak terus-menerus membuat retry loop atau menghapus checkpoint.

#### E. Cache and response admission
- Page 1 `getDashboardData()`: cache hit dapat return sebelum data rows dibaca.
- Page 2 meta/filter/initial: cache hit dan chunked-cache return paths.
- Page 3/4 saat ini tidak memakai response cache eksplisit pada endpoint utama, tetapi source resolver dapat fallback.
- Admission check harus menjadi lapisan pertama pada setiap RPC publik, sebelum cache read, fallback, source resolution, atau response. `doGet()` juga perlu mengarahkan pengguna ke halaman maintenance ketika gate ditutup, tetapi doGet check tidak menggantikan guard RPC.
- Untuk race antara gate close dan request baru, admission harus atomik dengan lease registration memakai ScriptLock singkat; jangan menahan ScriptLock sepanjang proses baca.

### Temuan desain yang belum diputuskan
1. Import session: token sesi harus didaftarkan sebagai long-lived session record saat begin; continuation lama saat CLOSING hanya boleh memakai token terdaftar. Definisikan apakah maintenance menunggu finish atau meminta abort terkontrol. Jangan auto-expire lease/session tanpa rekonsiliasi.
2. Request lease: tiap RPC read/ordinary write mendapat lease per-RPC; gate CLOSING mencegah lease baru. Lease dilepas dalam `finally`.
3. Critical writes: finish/publish, refresh, build, bootstrap, dan trigger harus mendapat admission class khusus; tidak boleh dimulai saat CLOSING.
4. Gate close: transisi `OPEN → CLOSING` atomik; setelah itu wait/poll quiescence sampai active RPC leases dan import sessions nol. Lock hanya untuk state/lease mutations.
5. Recovery failure: gate tetap tertutup dalam `RECOVERY_REQUIRED`; tidak ada auto-open.

### Status
- State machine pure: runtime PASS 14/14 dari pengguna.
- Audit import/read/cache/refresh/build/trigger: selesai tahap inventaris statis awal.
- Belum ada adapter ScriptLock/persistent lease; belum ada endpoint integration; belum ada production change.
- Source commit terbaru sebelum catatan ini tetap core correction; catatan ini dokumentasi audit saja.

### Next
1. Rancang data model lease/session dan kebijakan import drain secara eksplisit.
2. Buat adapter terpisah dari dashboard routes, dengan injected lock/store/clock untuk fake tests.
3. Tambahkan skenario interleaving: begin vs close, append continuation vs close, finish vs close, read vs close, lease release vs quiesce, trigger tick vs close, stale lease recovery.
4. Review adapter + fake tests sebelum menyentuh endpoint. Jangan menjalankan ScriptLock dari project production-bound untuk rehearsal.
5. Integrasi setelah semua jalur publik dan internal terpetakan; produksi tetap tidak disentuh tanpa otorisasi eksplisit.

---

## 2 Desember 2026 — Maintenance gate: state machine 14/14 PASS dan audit import-session

### Bukti runtime terbaru dari pengguna
- `testMantulMaintenanceGateStateMachine()` pada 23:14:16: `ok:true`, `testOnly:true`, `tests:14`, `failures:[]`, `finalPhase:"OPEN"`.
- Ini mengonfirmasi koreksi `CLOSE → QUIESCING` pada pure state machine.
- Tidak membuktikan ScriptLock, persistent lease, concurrency, endpoint integration, atau production.

### Audit source import-session
- `DataService.gs` mempunyai dua alur upload lintas-RPC:
  - Full import: `beginSalesImport`, `appendSalesImportChunk`, `finishSalesImport`, `abortSalesImport`.
  - Monthly import: `beginMonthlyDataImport`, `appendMonthlyDataImportChunk`, `finishMonthlyDataImport`, `abortMonthlyDataImport`.
- Keduanya menyimpan token/sesi persisten di Script Properties antar-pemanggilan. Setiap RPC menggunakan `ScriptLock` hanya selama pemanggilan; lock tidak dipegang sepanjang keseluruhan sesi upload.
- Full import menandai `SALES_IMPORT_TOKEN` dan `SALES_IMPORT_STARTED`; monthly import memiliki prefix sesi `MONTHLY_IMPORT_PREFIX_` dan token/started sendiri.
- Akibatnya, gate tidak boleh hanya menghitung request lease yang sedang aktif. Ketika gate masuk CLOSING, ia harus menolak sesi import baru, sementara sesi yang telah dimulai harus punya aturan drain eksplisit: lanjutkan chunk/finish/abort hanya untuk token sesi yang sudah ada, atau lakukan abort terkontrol. Gate tidak boleh menghapus token atau staging secara otomatis.
- Fungsi `finishSalesImport` mempublikasikan dengan mengganti nama sheet dan berpotensi mengubah sheetId; `finishMonthlyDataImport` menulis langsung ke partisi P1/RAW dan memiliki rollback. Keduanya merupakan critical write paths yang wajib terjaga oleh gate sebelum integrasi.
- Adapter belum dibuat. Tidak ada perubahan pada source import maupun runtime.

### Next
1. Lengkapi inventaris seluruh endpoint baca, cache, refresh/build/bootstrap, dan trigger.
2. Rancang admission adapter yang membedakan request baru, continuation token import yang sudah terdaftar, dan critical publish/finish operation.
3. Uji adapter menggunakan fake lock/store dan skenario interleaving; jangan memanggil ScriptLock produksi atau layanan Apps Script.
4. Baru setelah hasil review dan tes adapter PASS, rencanakan integrasi per jalur. Jangan restore production atau deploy.

---

## 2 Desember 2026 — Maintenance gate: koreksi urutan CLOSE lalu QUIESCE

### Checkpoint runtime dari pengguna
- `testMantulMaintenanceGateStateMachine()` sebelumnya PASS: `ok:true`, 13 tests, 0 failures, finalPhase `OPEN`.
- Bukti ini hanya mencakup pure state machine; tidak menguji ScriptLock, lease persisten, concurrency, endpoint, atau production.

### Review dan koreksi desain
- Review menemukan versi core sebelumnya menolak `CLOSE` ketika masih ada active import session. Ini keliru untuk admission gate: sistem harus bisa menutup admission baru walaupun ada pekerjaan lama yang masih perlu dikuras.
- Core dikoreksi: `CLOSE` selalu berpindah dari `OPEN` ke `CLOSING`; active import session dicatat sebagai blocker, bukan alasan menolak penutupan admission.
- `QUIESCE` tetap menahan transisi ke `MAINTENANCE_READY` selama active lease atau active import session masih ada.
- Test diperluas dari 13 menjadi 14 checks untuk menguji close-with-active-import, blocker lease+import, blocker import saja, dan quiescence setelah semua kosong.
- Source commit: `195c2efdf9c6b0ef1b0130bbfa51d981b7122506`.

### Status dan batas
- Perubahan ini baru koreksi pure state machine; belum ada adapter ScriptLock/lease, belum ada integrasi endpoint, import, refresh, build, atau trigger.
- Semantik drain/continuation untuk sesi import lintas-RPC masih harus dirancang di adapter: admission sesi baru ditolak saat CLOSING; sesi yang sudah dimulai harus selesai/ditutup secara aman sebelum MAINTENANCE_READY.
- Test 14 pemeriksaan BELUM dijalankan setelah koreksi. Tunggu source-push workflow SUCCESS sebelum meminta runtime test.
- Tidak ada fungsi Apps Script yang dijalankan; tidak ada perubahan production spreadsheet, Script Properties, cache, trigger, import/refresh/build, deployment, atau data.

### Next
1. Verifikasi source-push workflow untuk commit koreksi.
2. Setelah SUCCESS, jalankan hanya `testMantulMaintenanceGateStateMachine()`; target `ok:true`, `tests:14`, `failures:[]`.
3. Setelah itu rancang adapter lease/ScriptLock dengan injected dependencies dan uji fake lock/store terlebih dahulu. Jangan menguji ScriptLock dari project production-bound karena berpotensi berbagi lock dengan request produksi.
4. Integrasi endpoint tetap ditunda sampai adapter dan kebijakan import-session drain lulus review.

---

## 2 Desember 2026 — In-place restore dan snapshot recovery rehearsal PASS penuh (22:40:29)

### Bukti runtime terbaru dari pengguna
- `verifyMantulInPlaceRestoreRehearsal()`: `INPLACE_RESTORE_CELL_VERIFY_PASS`; seluruh cell P2_OUTLET_FACT dan P34_EVENT_FACT pada target rehearsal cocok dengan backup produksi terverifikasi.
- `verifyMantulInPlaceSnapshotRecovery()`: `SNAPSHOT_RECOVERY_CELL_VERIFY_PASS` pada 22:40:29; seluruh cell target kembali identik dengan snapshot pra-restore.
- Target rehearsal: `1FaB6ReZm9eaA-m_KkjcEhSITaEj5GaddaTSWxVdKseI`.
- Backup FACT terverifikasi: `1BApcfvhtXTbnkzi_FYvx-bO5GUz4c_EDoHBrx4DQiKc`.
- Snapshot pra-restore: `1Hva8_uqnZEgyum7E8sMEMEMq70jRALiM-cUzyTfeDNc`.
- P2_OUTLET_FACT: 91.380 data rows + header, 16 kolom; 91.381 baris diverifikasi.
- P34_EVENT_FACT: 125.527 data rows + header, 19 kolom; 125.528 baris diverifikasi.
- Total data cells yang dibandingkan per full verification: 3.847.093 (tidak termasuk header).
- Sheet ID dipertahankan: P2 `1008150074`; P34 `1282003089`.
- Verifikasi recovery terakhir membandingkan 19.528 baris pada batch final; elapsed 70.066 ms. Seluruh progress kedua FACT mencapai jumlah baris termasuk header.
- Sebelum recovery snapshot, in-place restore dari backup juga lulus full-cell verification pada 21:47:34 dengan sheetId yang sama. Snapshot pra-restore sebelumnya lulus full-cell verification pada 21:02:07.
- Kesimpulan: dua mekanisme pemulihan in-place telah diuji penuh pada workbook rehearsal terisolasi: restore dari backup dan recovery dari snapshot pra-restore. Tidak ada delete/recreate sheet selama penulisan in-place; sheetId tetap stabil.

### Batas keselamatan dan status production
- Semua runtime di atas hanya menulis ke target rehearsal; backup dan snapshot menjadi sumber baca.
- Tidak ada perubahan pada production FACT/RAW/INDEX, selector, cache, Script Properties production, triggers, import/refresh/bootstrap/rebuild, publish, atau deployment.
- Production restore tetap BLOCKED dan belum diimplementasikan. Preflight production masih menunjukkan 12.668.450 allocated cells; proyeksi staging replacement 18.308.084 melewati limit 10.000.000. Jangan membuat staging/replacement FACT di workbook production.
- PASS rehearsal bukan persetujuan untuk restore production. Langkah berikutnya adalah review desain maintenance gate, quiescence request yang sedang berjalan, read-only preflight, snapshot live pra-restore, checkpoint/recovery, serta mekanisme membuka gate hanya setelah verifikasi dan metadata lengkap. Implementasi production dan eksekusi restore masing-masing memerlukan persetujuan eksplisit baru.
- Jangan jalankan fungsi restore/publish production, refresh/import/bootstrap/rebuild, atau deploy Web App. User tetap melakukan deployment manual jika kelak memang disetujui.

---

## 2 Desember 2026 — In-place restore rehearsal + snapshot recovery tooling (source-only)

### Implementasi test-only
File: `FactCompactionProductionRestore.gs`
- Menambahkan workflow isolated **in-place** pada workbook rehearsal baru; target dibuat dari backup terverifikasi, bukan production.
- Target rehearsal sengaja diberi empat nilai rusak untuk membuktikan pemulihan.
- Penambahan grid-capacity guard sebelum copy awal FACT ke target rehearsal (hitung allocated grid, limit 10.000.000); kolom ekstra FACT dipangkas pada target setelah copy.
- Snapshot pra-restore disimpan di workbook eksternal terpisah. Snapshot wajib full-cell verify terhadap target sebelum restore dimulai.
- Restore menulis nilai backup ke tab FACT yang sudah ada menggunakan batch 500 baris + checkpoint di manifest target. Tidak ada delete/rename/copy sheet pada fase restore; sheetId target harus tetap sama.
- Full-cell verify pasca-restore membandingkan setiap row/column dengan backup produksi.
- Snapshot recovery test sengaja merusak empat cell target setelah backup restore PASS, lalu memulihkan in-place dari snapshot dan membandingkan seluruh cell kembali dengan snapshot.
- Semua fungsi baru memiliki penanda `testOnly:true` dan target ID dipastikan tidak sama dengan production/backup. Tidak ada fungsi live production restore.
- Fungsi baru:
  1. `startMantulInPlaceRestoreRehearsal()`
  2. `inspectMantulInPlaceRestoreRehearsal()`
  3. `createMantulInPlaceRestorePreSnapshot()`
  4. `verifyMantulInPlaceRestorePreSnapshot()`
  5. `restoreMantulInPlaceRehearsalFromBackup()`
  6. `verifyMantulInPlaceRestoreRehearsal()`
  7. `startMantulInPlaceSnapshotRecoveryTest()`
  8. `restoreMantulInPlaceRehearsalFromSnapshot()`
  9. `verifyMantulInPlaceSnapshotRecovery()`

### Urutan operator — jangan melompati gerbang
1. Tunggu GitHub Actions source-push untuk commit terbaru menunjukkan SUCCESS. Workflow hanya push source; jangan deploy Web App.
2. Jalankan `startMantulInPlaceRestoreRehearsal()` satu kali. Simpan target ID dari log.
3. Jalankan `inspectMantulInPlaceRestoreRehearsal()`; pastikan `CORRUPTED_AWAITING_SNAPSHOT`, target ID baru, dua FACT dan sheetId tercatat.
4. Jalankan `createMantulInPlaceRestorePreSnapshot()` satu kali.
5. Jalankan `verifyMantulInPlaceRestorePreSnapshot()` berulang sampai `SNAPSHOT_CELL_VERIFY_PASS`.
6. Jalankan `restoreMantulInPlaceRehearsalFromBackup()` berulang sampai `INPLACE_RESTORE_AWAITING_VERIFY`.
7. Jalankan `verifyMantulInPlaceRestoreRehearsal()` berulang sampai `INPLACE_RESTORE_CELL_VERIFY_PASS`. Pastikan kedua sheetId tetap sama.
8. Jalankan `startMantulInPlaceSnapshotRecoveryTest()` satu kali; ini sengaja merusak empat cell pada target rehearsal saja.
9. Jalankan `restoreMantulInPlaceRehearsalFromSnapshot()` berulang sampai `SNAPSHOT_RECOVERY_AWAITING_VERIFY`.
10. Jalankan `verifyMantulInPlaceSnapshotRecovery()` berulang sampai `SNAPSHOT_RECOVERY_CELL_VERIFY_PASS`.

Jika START/create snapshot gagal setelah workbook eksternal dibuat, jangan ulangi START/create; simpan ID error dan inspect. Jika fungsi resumable menghasilkan phase lain/error, hentikan dan kirim log untuk review sebelum retry.

### Batas keselamatan
- Hanya workbook rehearsal dan snapshot eksternal baru yang boleh ditulis.
- Backup terverifikasi hanya dibaca untuk data FACT (manifest backup menyimpan pointer rehearsal sebagaimana workflow rehearsal sebelumnya).
- Production spreadsheet, FACT/RAW/INDEX, Script Properties production, selector, cache, triggers, import/refresh/bootstrap/rebuild, dan deployment tidak disentuh.
- In-place rehearsal PASS tidak otomatis mengizinkan restore production. Production tetap memerlukan maintenance gate, source revision preflight, snapshot live pra-restore terverifikasi, prosedur pemulihan teruji, serta persetujuan eksplisit baru.
- Jangan jalankan fungsi restore/publish production (belum ada) dan jangan deploy.

---

## 2 Desember 2026 — Desain kandidat production rollback tanpa menambah grid

### Review source yang sudah dilakukan
- `Page2Service.gs`: `page2Source_()` mencari `P2_OUTLET_FACT` berdasarkan nama, lalu memvalidasi `PAGE2_FACT_STATUS`, source ID, source row count, dan written row count. Jika FACT tidak COMPLETE/valid, Page 2 fallback ke `P2_EVENT_INDEX`.
- `Page3Service.gs`: `page34ReadEventIndex_()` memakai `P34_EVENT_FACT` berdasarkan nama dan `page34FactReady_()` memvalidasi status/metadata; jika tidak valid, Page 3/4 fallback ke `P2_EVENT_INDEX`.
- Jalur pembacaan yang ditinjau tidak menggunakan `sheetId` sebagai selector utama. Mengganti sheet dengan delete/copy akan tetap mengubah sheetId, sehingga pendekatan itu tidak dipilih.
- Metadata FACT yang harus dipulihkan: P2 `PAGE2_FACT_STATUS/SOURCE_ID/SOURCE_ROWS/WRITTEN/SOURCE_COUNT/VAL/BUILT_AT`; P34 `PAGE34_FACT_STATUS/SOURCE_ID/SOURCE_ROWS/WRITTEN/SOURCE_COUNT/VAL/CARTON/BUILT_AT`.
- `refreshMantulDashboard()` dapat memulai bootstrap ketika FACT stale, sedangkan import juga memiliki guard BUILDING/bootstrap. Karena itu, status STALE saja tidak cukup untuk melindungi operasi restore; dibutuhkan dedicated restore gate yang memblokir refresh, import, bootstrap, dan rebuild selama proses berlangsung.

### Arsitektur yang dipilih untuk diuji (belum diimplementasikan)
**In-place value restore**: tulis nilai dari backup terverifikasi ke tab FACT yang sudah ada, bukan menghapus/rename/copy tab di workbook production.
- Sheet canonical dan `sheetId` dipertahankan.
- Tidak membuat tab staging/replacement di production; tidak menambah allocated rows/columns/cells.
- Backup terverifikasi tetap berada di workbook eksternal.
- Sebelum restore, buat pre-restore snapshot kedua FACT ke workbook eksternal baru; verifikasi header, dimensi, dan seluruh cell snapshot terhadap FACT live. Snapshot wajib dipertahankan.
- Setelah snapshot PASS, aktifkan dedicated maintenance/restore gate; set kedua FACT non-COMPLETE agar jalur baca baru tidak memilih FACT parsial. Jalur read harus menolak/menampilkan maintenance selama gate aktif; jangan mengandalkan fallback index saja untuk mengatasi request yang sudah berjalan.
- Restore P2 dan P34 ke sheet yang sama dengan `setValues` batch resumable. Manifest/checkpoint disimpan di workbook snapshot eksternal, bukan di production. Validasi exact row/column dimensions dan allocated grid sebelum menulis; tidak boleh menambah grid.
- Setelah kedua FACT selesai ditulis, verifikasi seluruh cell terhadap backup, header/dimensi, serta agregat SOURCE ROWS/VAL/CARTON. Pulihkan metadata Script Properties dari nilai yang dihitung/manifest, set kedua status COMPLETE, lalu buka gate.
- Jika restore terhenti/gagal, gate tetap tertutup dan FACT tetap non-COMPLETE. Operator dapat melanjutkan restore dari checkpoint atau menjalankan recovery in-place dari pre-restore snapshot. Jangan otomatis membuka gate atau menganggap rollback sukses.
- Perlu maintenance window: gate menghentikan request baru, tetapi request yang sudah membaca referensi sheet sebelum gate aktif harus diberi waktu selesai sebelum penulisan dimulai. Waktu quiescence dan cara menutup akses sementara wajib diuji/didokumentasikan.

### Hard gates sebelum production implementation
1. Implementasikan dan uji algoritma in-place hanya pada workbook rehearsal terisolasi; uji snapshot verify, write batch, resume setelah interupsi, full-cell verify, dan recovery dari pre-restore snapshot.
2. Tambahkan restore gate yang mencegah refresh/import/bootstrap/build mengubah RAW/INDEX/FACT saat proses aktif, dan blokir endpoint read baru selama maintenance.
3. Read-only preflight production baru harus memastikan source revision cocok dengan backup, selector/index READY, tidak ada import/bootstrap/trigger aktif, sheetId/header/dimensi sama, serta tidak ada kebutuhan penambahan grid.
4. Snapshot pra-restore production baru harus lulus verifikasi penuh tepat sebelum tindakan.
5. Production restore tetap memerlukan persetujuan eksplisit baru dari pengguna. Belum ada fungsi production restore yang boleh dijalankan; belum ada perubahan data production, selector, cache, Script Properties, trigger, atau deployment.

### Status saat catatan dibuat
- Production backup verification: PASS.
- Production-backup restore rehearsal berbasis replacement sheet: PASS.
- In-place restore architecture: desain kandidat hasil review source; belum diimplementasikan dan belum diuji.
- Next: source-only implementasi **in-place rehearsal test-only**, lalu review dan uji terisolasi. Jangan meminta pengguna menjalankan restore production.
  
---

## 2 Desember 2026 — Production backup restore rehearsal PASS penuh (20:24:55)

### Hasil runtime pengguna
- Fungsi: `verifyMantulProductionBackupRestoreRehearsalOnCopy()`.
- Hasil: `ok:true`, `testOnly:true`, phase `RESTORE_CELL_VERIFY_PASS`.
- Target rehearsal: `1hGwzz2_Mlw5aX_V7x5P9YuOGPfB7jTTv2LJu2pZupgc`.
- Backup produksi terverifikasi: `1BApcfvhtXTbnkzi_FYvx-bO5GUz4c_EDoHBrx4DQiKc`.
- Pre-restore snapshot terpisah: `11EP1ZridlMZZbYwkJj6fIP7FxlohFsPJ5MhEVLmyFVc`; `preRestoreCopiesPreserved:true`.
- P2_OUTLET_FACT: 91.380/91.380 baris terverifikasi, 16 kolom.
- P34_EVENT_FACT: 125.527/125.527 baris terverifikasi, 19 kolom.
- Total 216.907 baris; seluruh header, dimensi, dan cell hasil restore cocok dengan backup.
- Batch terakhir membandingkan 66.527 baris; elapsed 132.990 ms. Verifikasi resumable selesai dengan PASS.
- Ini membuktikan restore pada workbook rehearsal terisolasi, bukan restore production.

### Kesimpulan dan gerbang berikutnya
- Production backup cell verification: PASS.
- Production-backup restore rehearsal: PASS.
- Pre-restore snapshot rehearsal: tersimpan pada workbook terpisah.
- Production FACT/RAW/INDEX, selector, cache, Script Properties, trigger, import/refresh/rebuild, publish, dan deployment: tidak disentuh oleh rehearsal ini.
- **Production restore tetap BLOCKED / belum diimplementasikan.** Preflight sebelumnya menunjukkan production workbook memakai 12.668.450 allocated cells; proyeksi staging dua replacement 18.308.084, melewati limit 10.000.000. Jangan menyalin replacement/staging ke workbook production dengan strategi yang sama.
- Tahap berikutnya adalah review arsitektur pemulihan production yang tidak membutuhkan staging dua FACT di dalam workbook production, termasuk promosi satu per satu, sheetId/selector, checkpoint, dan recovery parsial. Sebelum ada perubahan production wajib ada backup pra-restore FACT live yang baru dan terverifikasi serta persetujuan eksplisit pengguna.
- Tidak ada instruksi untuk menjalankan fungsi Apps Script berikutnya saat ini. Jangan jalankan fungsi restore/publish production dan jangan deploy Web App.

---

## 2 Desember 2026 — Production-backup restore preflight dan rehearsal terisolasi disiapkan (source only)

### Source baru
- File: `FactCompactionProductionRestore.gs`.
- Tujuan tahap ini: memvalidasi backup produksi yang sudah PASS dan menguji mekanisme restore memakai salinan target baru yang terisolasi. Tidak ada fungsi yang menulis ke spreadsheet production.
- Backup produksi yang dipatok:
  - Source: `1I8gESqZUkgpn-9yvQpWOmTFGWkW-3E06SG94a7UiZjI`.
  - Backup: `1BApcfvhtXTbnkzi_FYvx-bO5GUz4c_EDoHBrx4DQiKc`.
  - Nama: `MANTUL PRODUCTION FACT BACKUP - 20261202-192755`.
  - Gate manifest: `PRODUCTION_BACKUP_CELL_VERIFY_PASS`; verifikasi seluruh 216.907 baris FACT sudah dilaporkan pengguna PASS pada 19:47:04.
- Fungsi:
  - `inspectMantulProductionRestoreReadiness()`: read-only; memvalidasi backup manifest/PASS, identitas source, source revision, sheetId, header, dimensi, dan selector P2/P34. Juga melaporkan estimasi grid cells untuk dua replacement jika kelak ditahap di production; `productionStagingCapacityReady` adalah flag terpisah dan tidak menghalangi rehearsal di workbook lain.
  - `startMantulProductionBackupRestoreRehearsalOnCopy()`: membuat workbook target rehearsal terpisah dari backup produksi; sengaja merusak empat cell hanya di target.
  - `inspectMantulProductionBackupRestoreRehearsalOnCopy()`: inspeksi target rehearsal berdasarkan pointer yang disimpan pada hidden manifest backup.
  - `restoreMantulProductionBackupRehearsalOnCopy()`: restore kedua FACT hanya pada target rehearsal, mempertahankan sheet pra-restore dengan prefix `__MANTUL_PROD_PRE_RESTORE_`.
  - `verifyMantulProductionBackupRestoreRehearsalOnCopy()`: verifikasi header, dimensi, dan seluruh cell secara resumable (1.000 baris/batch, slice maks. 150 detik).
- START rehearsal menambahkan metadata pointer target ke hidden manifest backup; tidak mengubah data tab P2/P34 pada backup. Tidak menulis ke production spreadsheet, Script Properties production, cache, selector, trigger, RAW, INDEX, atau deployment.
- Pemeriksaan sintaks JavaScript source terakhir: PASS. Belum ada fungsi Apps Script yang dijalankan.
- Source commits: `588fad7957f32ac6d7acb359bee138c5aeae22b7`, `97cfaa74657ef79db8f82e9f632362e6237d2d58`, `c7a5ae561fccfcd9050da68121ab4d7e362b60d4`, `da74676497d0c8203619e0f4e24b5d62f4540f1c`, `1483396577d0bc4b7faaf32275f5c92414737f10`, `1bc0a61070930af7989e2a84ecdb440d23782b9a`, `1e4ef34399d95fcc106dfc551b52c73b80372db5`.
- Status GitHub Actions source-push: belum terkonfirmasi. Jangan menyatakan source sudah tersinkron ke Apps Script sampai workflow push menunjukkan SUCCESS.

### Urutan runtime berikutnya (setelah source-push SUCCESS)
1. Jalankan hanya `inspectMantulProductionRestoreReadiness()` dan kirim log lengkap. Ini read-only.
2. Jika `ok:true`, jalankan `startMantulProductionBackupRestoreRehearsalOnCopy()` satu kali saja. Catat target ID dan phase. Flag grid capacity tetap dicatat untuk desain promosi production nanti; rehearsal target berada di workbook terpisah.
3. Setelah phase `CORRUPTED_AWAITING_RESTORE`, jalankan `restoreMantulProductionBackupRehearsalOnCopy()`.
4. Setelah `RESTORE_COMPLETE_AWAITING_VERIFY`, jalankan `verifyMantulProductionBackupRestoreRehearsalOnCopy()` berulang sampai `RESTORE_CELL_VERIFY_PASS`.
5. Jangan menjalankan fungsi restore/publish produksi. Production restore belum diimplementasikan pada file ini.

### Gerbang sebelum production restore
- Setelah rehearsal di atas lulus, implementasikan dan verifikasi backup pra-restore baru dari FACT live (jangan mengandalkan backup lama sebagai pengganti snapshot pra-restore).
- Review kapasitas grid, strategi promosi sheet, perubahan sheetId, kesiapan selector/cache, serta jalur recovery jika promosi satu tab berhasil dan tab lain gagal.
- Baru setelah semua gerbang itu lulus, siapkan production restore sebagai fungsi terpisah yang memerlukan persetujuan eksplisit baru. Tidak ada restore/publish/deploy otomatis.

---

## 2 Desember 2026 — Production-backup restore preflight dan rehearsal terisolasi disiapkan (source only)

### Source baru
- File: `FactCompactionProductionRestore.gs`.
- Tujuan tahap ini: memvalidasi backup produksi yang sudah PASS dan menguji mekanisme restore memakai salinan target baru yang terisolasi. Tidak ada fungsi yang menulis ke spreadsheet production.
- Backup produksi yang dipatok:
  - Source: `1I8gESqZUkgpn-9yvQpWOmTFGWkW-3E06SG94a7UiZjI`.
  - Backup: `1BApcfvhtXTbnkzi_FYvx-bO5GUz4c_EDoHBrx4DQiKc`.
  - Nama: `MANTUL PRODUCTION FACT BACKUP - 20261202-192755`.
  - Gate manifest: `PRODUCTION_BACKUP_CELL_VERIFY_PASS`; verifikasi seluruh 216.907 baris FACT sudah dilaporkan pengguna PASS pada 19:47:04.
- Fungsi:
  - `inspectMantulProductionRestoreReadiness()`: read-only; memvalidasi backup manifest/PASS, identitas source, source revision, sheetId, header, dimensi, selector P2/P34, dan estimasi grid cells bila dua replacement ditahap di production. Preflight dinyatakan blocked bila projected grid melebihi 10 juta cells.
  - `startMantulProductionBackupRestoreRehearsalOnCopy()`: membuat workbook target rehearsal terpisah dari backup produksi; sengaja merusak empat cell hanya di target.
  - `inspectMantulProductionBackupRestoreRehearsalOnCopy()`: inspeksi target rehearsal berdasarkan pointer yang disimpan pada manifest backup.
  - `restoreMantulProductionBackupRehearsalOnCopy()`: restore kedua FACT hanya pada target rehearsal, mempertahankan sheet pra-restore dengan prefix `__MANTUL_PROD_PRE_RESTORE_`.
  - `verifyMantulProductionBackupRestoreRehearsalOnCopy()`: verifikasi header, dimensi, dan seluruh cell secara resumable (1.000 baris/batch, slice maks. 150 detik).
- START rehearsal menambahkan metadata pointer target ke hidden manifest backup; tidak mengubah data tab P2/P34 pada backup. Tidak menulis ke production spreadsheet, Script Properties production, cache, selector, trigger, RAW, INDEX, atau deployment.
- Pemeriksaan sintaks JavaScript source: PASS. Belum ada fungsi Apps Script yang dijalankan.
- Source commits: `588fad7957f32ac6d7acb359bee138c5aeae22b7`, `97cfaa74657ef79db8f82e9f632362e6237d2d58`, `c7a5ae561fccfcd9050da68121ab4d7e362b60d4`, `da74676497d0c8203619e0f4e24b5d62f4540f1c`.
- Status GitHub Actions source-push: belum terkonfirmasi. Jangan menyatakan source sudah tersinkron ke Apps Script sampai workflow push menunjukkan SUCCESS.

### Urutan runtime berikutnya (setelah source-push SUCCESS)
1. Jalankan hanya `inspectMantulProductionRestoreReadiness()` dan kirim log lengkap. Ini read-only.
2. Jika `ok:true` dan grid headroom cukup, jalankan `startMantulProductionBackupRestoreRehearsalOnCopy()` satu kali saja. Jika error setelah target dibuat, jangan START ulang; gunakan target ID yang tercantum dan lakukan inspeksi/diagnosis.
3. Setelah phase `CORRUPTED_AWAITING_RESTORE`, jalankan `restoreMantulProductionBackupRehearsalOnCopy()`.
4. Setelah `RESTORE_COMPLETE_AWAITING_VERIFY`, jalankan `verifyMantulProductionBackupRestoreRehearsalOnCopy()` berulang sampai `RESTORE_CELL_VERIFY_PASS`.
5. Jangan menjalankan fungsi restore/publish produksi. Production restore belum diimplementasikan pada file ini.

### Gerbang sebelum production restore
- Setelah rehearsal di atas lulus, implementasikan dan verifikasi backup pra-restore baru dari FACT live (jangan mengandalkan backup lama sebagai pengganti snapshot pra-restore).
- Review kapasitas grid, strategi promosi sheet, perubahan sheetId, kesiapan selector/cache, serta jalur recovery jika promosi satu tab berhasil dan tab lain gagal.
- Baru setelah semua gerbang itu lulus, siapkan production restore sebagai fungsi terpisah yang memerlukan persetujuan eksplisit baru. Tidak ada restore/publish/deploy otomatis.

---

## 2 Desember 2026 — Production FACT backup terverifikasi penuh; gerbang rollback berikutnya

### Hasil runtime pengguna (19:47:04)
- Fungsi: `verifyMantulProductionFactBackupCurrent()`.
- Hasil: `ok:true`, phase `PRODUCTION_BACKUP_CELL_VERIFY_PASS`.
- Source production: `1I8gESqZUkgpn-9yvQpWOmTFGWkW-3E06SG94a7UiZjI`.
- Backup: `1BApcfvhtXTbnkzi_FYvx-bO5GUz4c_EDoHBrx4DQiKc`, nama `MANTUL PRODUCTION FACT BACKUP - 20261202-192755`.
- P2_OUTLET_FACT: 91.380/91.380 baris terverifikasi, 16 kolom.
- P34_EVENT_FACT: 125.527/125.527 baris terverifikasi, 19 kolom.
- Total: 216.907 baris data, 3.847.093 cell data (tidak termasuk header); seluruh header, dimensi, dan cell cocok pada saat verifikasi.
- Batch terakhir: 17.527 baris, 26.972 ms. Verifikasi selesai setelah checkpoint sebelumnya.
- Backup kini valid sebagai salinan FACT produksi terverifikasi. Ini bukan restore, bukan publish, dan bukan bukti snapshot transaksional di luar batas pemeriksaan source revision yang dijelaskan di bawah.

### Status keselamatan
- Pembuatan dan verifikasi backup hanya membaca FACT produksi; manifest/checkpoint berada di workbook backup.
- Tidak ada restore produksi, publish, penggantian selector, perubahan cache/Script Properties/trigger, import, refresh, rebuild, atau deployment.
- Jangan jalankan START backup lagi; backup terverifikasi yang dipakai untuk tahapan berikutnya adalah ID di atas.
- Jangan jalankan fungsi restore/publish produksi sampai desain, review source, dan persetujuan eksplisit terpisah.
- Keterbatasan snapshot: pemeriksaan membandingkan semua cell berdasarkan batch dan memeriksa source revision; perubahan manual yang tidak menaikkan revision setelah batch tertentu lewat tidak dapat dijamin sebagai snapshot transaksional. Operasi perubahan FACT harus dilakukan saat tidak ada update berjalan.

### Pekerjaan berikutnya
1. Rancang tooling restore/rollback produksi terpisah, dengan backup terverifikasi di atas sebagai sumber.
2. Sebelum restore, wajib membuat dan memverifikasi salinan pra-restore dari FACT live; validasi source/backup ID, nama, sheetId, header, dimensi, revision, dan phase.
3. Restore harus memiliki preflight read-only, gerbang konfirmasi eksplisit, checkpoint/resume, staging replacement untuk kedua FACT, promosi terkendali, dan verifikasi penuh hasil restore. Jangan menghapus salinan pra-restore.
4. Implementasi source restore tidak boleh mengeksekusi apa pun saat file dimuat. Uji alur hanya pada workbook terisolasi terlebih dahulu; jangan meminta pengguna menjalankan restore produksi tanpa review dan persetujuan eksplisit.
5. Gated publish candidate tetap langkah terpisah setelah rollback tooling lulus; tidak ada publish otomatis.

---

## 2 Desember 2026 — Production FACT backup tooling ditambahkan (source only; belum dijalankan)
- Review/fix source: manifest backup baru disembunyikan setelah kedua tab FACT berhasil dicopy, agar workbook tidak pernah berada dalam keadaan semua sheet tersembunyi. Fix commit: 24bd1710cbda941e8b0b09ac2fe092e92c1f4972.

- File baru: `FactCompactionProductionBackup.gs`.
- Fungsi:
  - `startMantulProductionFactBackup()`: membaca P2/P34 dari production spreadsheet ID yang dikunci, memvalidasi header/dimensi, membuat spreadsheet backup terpisah, menyalin kedua tab, dan menulis manifest di spreadsheet backup.
  - `inspectMantulProductionFactBackup(backupSpreadsheetId)`: inspeksi read-only manifest dan dimensi/progress backup.
  - `verifyMantulProductionFactBackup(backupSpreadsheetId)`: verifikasi header, identitas sheet, dimensi, dan seluruh cell secara resumable (batch 1.000 baris; slice maks. 150 detik), dengan pemeriksaan source revision sebelum/sesudah copy dan setiap sesi verifikasi.
- Manifest/checkpoint disimpan hanya di spreadsheet backup. Tidak ada penulisan ke production spreadsheet, Script Properties, cache, selector, trigger, RAW, atau INDEX.
- Tidak ada restore atau publish function dalam file ini. File tidak mengeksekusi apa pun saat dimuat.
- Commit source: 43f7af153c44527053b9a6865266ca3ce897e640.
- **Belum dijalankan oleh pengguna.** Belum ada backup produksi yang dibuat atau diverifikasi. Sebelum runtime, lakukan review file dan pastikan Apps Script Actions source-push sukses.
- Setelah push sukses, minta pengguna menjalankan START satu kali saja dan menyimpan backupId; lanjut inspect/verify sesuai phase. Jika START error setelah spreadsheet dibuat, jangan ulangi START; gunakan backupId yang tercantum pada error untuk inspeksi.
- Keterbatasan: validasi revision bergantung pada `getDatabaseRevision_()` yang tersedia pada proyek. Pemeriksaan semua cell membandingkan snapshot hasil copy dengan isi live saat verifikasi; perubahan manual yang tidak menaikkan source revision tetap akan terdeteksi pada batch yang dibandingkan, tetapi perubahan setelah suatu batch lewat tidak dapat dianggap sebagai snapshot transaksional. Karena itu, jalankan saat tidak ada proses update data dan hentikan jika revision/dimensi berubah.
- Batas keamanan tetap berlaku: jangan menjalankan backup produksi sebelum pengguna meninjau dan memberi persetujuan eksplisit; jangan jalankan restore/publish; jangan deploy Web App.

---

## 2 Desember 2026 — Restore rehearsal lulus penuh; gerbang backup produksi berikutnya

### Hasil runtime pengguna (19:19:53)
- Fungsi: `verifyMantulFactRestoreRehearsalOnCopy()`.
- Hasil: `ok:true`, phase `RESTORE_CELL_VERIFY_PASS`, `testOnly:true`.
- Target uji: `1iLs42vbGY4ocT4dZjMrOBiKalVpWOAmk7fmqbu-L5_8`.
- Backup terverifikasi: `1pSqeHulRsnI2OA5S7tXEbSN3VjoclOk5LgsVGD6gSvs`.
- P2_OUTLET_FACT: 91.380/91.380 baris, 16 kolom.
- P34_EVENT_FACT: 125.527/125.527 baris, 19 kolom.
- Total 216.907 baris; seluruh header, dimensi, dan cell hasil restore cocok dengan backup.
- Salinan sebelum restore tetap dipertahankan (`preRestoreCopiesPreserved:true`).
- Ini membuktikan backup dan restore pada workbook uji terisolasi. Bukan bukti backup/restore produksi telah dijalankan.

### Status gerbang
- Backup rehearsal: PASS.
- Restore rehearsal: PASS.
- Candidate P2/P34 dan dashboard parity: tetap lulus menurut preflight sebelumnya.
- Production FACT, selector, cache, Script Properties, trigger, import, refresh, rebuild, publish, dan deployment: tidak disentuh.

### Pekerjaan berikutnya — desain backup produksi (belum dijalankan)
1. Rancang fungsi backup produksi yang hanya membaca P2/P34 dari spreadsheet produksi yang dikunci dan membuat salinan pada spreadsheet backup terpisah.
2. Catat baseline identitas spreadsheet, sheetId, header, dimensi, source revision, timestamp, dan identitas backup dalam manifest di workbook backup; jangan menulis state ke production spreadsheet atau Script Properties.
3. Verifikasi header, dimensi, dan seluruh cell secara resumable terhadap sumber produksi; hentikan bila source revision, sheetId, atau dimensi berubah.
4. Rancang restore produksi sebagai operasi terpisah dengan preflight ketat, konfirmasi eksplisit, dan salinan pra-restore; jangan mengaktifkannya sebelum review.
5. Setelah backup produksi diuji dan disetujui, baru desain gated publish kandidat. Publish tetap langkah terpisah dan memerlukan persetujuan eksplisit.

### Batas keamanan lanjutan
- Jangan jalankan fungsi produksi apa pun sekarang. Belum ada production backup, restore, atau publish.
- Jangan ubah selector, cache, Script Properties, trigger, FACT, RAW, INDEX, atau sheet produksi.
- Jangan deploy Web App. Pengguna tetap melakukan deployment manual.
- Langkah aktif berikutnya adalah implementasi dan review source tooling backup produksi yang belum dieksekusi; setelah source push sukses, tinjau kode sebelum meminta pengguna menjalankan fungsi apa pun.

---

## 2 Desember 2026 — Backup lulus; restore rehearsal test-only disiapkan

### Hasil runtime backup verification pengguna (18:39:10)
- `verifyMantulFactBackupRehearsalOnCopy()` menghasilkan `ok:true`, phase `BACKUP_CELL_VERIFY_PASS`.
- P2_OUTLET_FACT: 91.380/91.380 baris terverifikasi, 16 kolom.
- P34_EVENT_FACT: 125.527/125.527 baris terverifikasi, 19 kolom.
- Total 216.907 baris dibandingkan; seluruh header, dimensi, dan cell cocok.
- Backup test: ID `1pSqeHulRsnI2OA5S7tXEbSN3VjoclOk5LgsVGD6gSvs`, nama `MANTUL FACT BACKUP REHEARSAL - TEST ONLY - 20261202-182826`.
- Ini membuktikan salinan backup identik dengan sumber benchmark pada saat verifikasi; belum membuktikan kemampuan restore.

### Implementasi restore rehearsal terisolasi
- Ditambahkan `FactCompactionRestoreRehearsal.gs`, commit `b28e8ad58ec203d6247799abb7b3b163d7683317`; source push GitHub Actions #941 SUCCESS (run ID 46874020491).
- Workflow hanya menjalankan `clasp push --force` pada langkah “Push source to Apps Script”; tidak menjalankan deployment Web App.
- `startMantulFactRestoreRehearsalOnCopy()`: membuat spreadsheet target baru dari backup terverifikasi, lalu sengaja mengubah empat cell data pada target saja (P2 A2/O2 dan P34 A2/O2). Sumber benchmark dan backup tidak dimodifikasi.
- `restoreMantulFactBackupRehearsalOnCopy()`: menyalin kedua tab backup ke nama sementara, mengganti tab yang rusak di workbook target, dan mempertahankan tab sebelum restore dengan prefix `__MANTUL_PRE_RESTORE_` sampai verifikasi selesai.
- `verifyMantulFactRestoreRehearsalOnCopy()`: membandingkan header, dimensi, dan seluruh cell hasil restore dengan backup secara bertahap/resumable.
- `inspectMantulFactRestoreRehearsalOnCopy()`: membaca status target dan progress.
- State restore dicatat pada manifest di workbook benchmark test yang sudah dipakai rehearsal; tidak memakai Script Properties produksi.
- File lulus pemeriksaan sintaks JavaScript lokal sebelum source push.

### Langkah runtime berikutnya
1. Pengguna jalankan `startMantulFactRestoreRehearsalOnCopy()` satu kali dan kirim log lengkap.
2. Jika fase `CORRUPTED_AWAITING_RESTORE`, jalankan `restoreMantulFactBackupRehearsalOnCopy()`.
3. Jika fase `RESTORE_COMPLETE_AWAITING_VERIFY`, jalankan `verifyMantulFactRestoreRehearsalOnCopy()` berulang sampai `RESTORE_CELL_VERIFY_PASS`.
4. Jangan jalankan START dua kali; bila fungsi terhenti, gunakan inspect dan lanjutkan fungsi sesuai phase.
5. Workbook target harus terpisah dari sumber benchmark dan backup. Semua manipulasi restore hanya terjadi pada target baru.

### Batas keamanan
- Restore rehearsal belum dijalankan; belum ada bukti runtime bahwa restore berhasil.
- Tidak ada perubahan FACT produksi, selector, cache, Script Properties produksi, trigger, import, refresh, rebuild, publish, atau deployment.
- Jangan mulai desain/penerapan backup produksi atau publish sampai restore rehearsal lulus dan pengguna memberi persetujuan eksplisit.
- Bagian handoff/jurnal lama yang menyebut restore belum dirancang adalah catatan historis dan digantikan oleh status terbaru ini.

---

## 2 Desember 2026 — Preflight lulus; backup rehearsal test-only disiapkan

### Hasil runtime preflight pengguna (18:00:51)
- `prepareMantulFactPublishPreflight()` menghasilkan `ok:true`, `readOnly:true`, phase `PUBLISH_PREFLIGHT_READY_FOR_BACKUP_DESIGN`.
- Production selectors tetap tepat: P2 `P2_OUTLET_FACT`, P34 `P34_EVENT_FACT`.
- Baseline production saat preflight: P2 sheetId 410354605, 91.380 data rows (lastRow 91.381), 16 kolom; P34 sheetId 1881504974, 125.527 data rows (lastRow 125.528), 19 kolom.
- Source revision sebelum/sesudah audit sama: `controlled:02 Dec 2026 01:09:raw:1`.
- P2 candidate 91.333 rows / 91.333 unique keys; P34 candidate 125.506 rows / 125.506 unique keys; duplicate groups 0.
- Kedua candidate mewakili 131.066 SOURCE ROWS. P2/P34 VAL cocok; P34 CARTON cocok dalam toleransi; rekonsiliasi bulanan 23 bulan lulus.
- Dashboard parity `CANDIDATE_PARITY_PASS`, 8 dari 8 pemeriksaan lulus. Runtime 247.603 ms.
- Preflight tidak mengubah data produksi, candidate, selector, cache, properties, atau trigger.

### Implementasi tahap backup rehearsal
- Ditambahkan `FactCompactionBackup.gs`, commit `72368278e671b2cd6bdad619e428cb851d231ae6`.
- Fungsi `startMantulFactBackupRehearsalOnCopy()` menyalin P2_OUTLET_FACT dan P34_EVENT_FACT dari workbook benchmark test yang dikunci ke spreadsheet backup baru yang terpisah.
- Fungsi `verifyMantulFactBackupRehearsalOnCopy()` membandingkan dimensi, header, dan setiap cell per batch dengan sumber test copy. Manifest/state hanya disimpan di workbook test copy.
- Fungsi `inspectMantulFactBackupRehearsalOnCopy()` membaca status rehearsal.
- Semua fungsi menolak ID produksi sebagai sumber. Ini rehearsal di test copy, bukan backup produksi. Tidak ada fungsi publish/restore.
- **Belum dijalankan:** backup rehearsal start dan cell verification di Apps Script. Setelah itu baru rancang restore rehearsal pada workbook uji terisolasi.
- **Belum dikerjakan:** desain backup produksi, uji rollback/restore, gated publish tooling, dan persetujuan eksplisit sebelum menyentuh production FACT.
- Jangan jalankan import, refresh, rebuild, atau publish. FACT produksi tetap belum berubah.

---
## 2 Desember 2026 — Publish preflight read-only disiapkan (belum dijalankan)

- Candidate compaction P2/P34 sebelumnya sudah lulus MERGE verification dan audit parity dashboard 8/8. Status itu belum mengizinkan publish.
- Ditambahkan `FactCompactionPublish.gs`, fungsi `prepareMantulFactPublishPreflight()`, sebagai gerbang read-only sebelum desain backup/publish.
- Fungsi memeriksa database produksi yang dikunci, memastikan selector aktif benar-benar memakai `P2_OUTLET_FACT` dan `P34_EVENT_FACT`, membaca checkpoint P2/P34 yang harus berstatus `MERGE_READY_FOR_REVIEW` dengan `mergeVerification.ok=true`, lalu mengulang audit parity Page 2/3/4 (8 checks).
- Fungsi juga membandingkan source revision sebelum/sesudah audit, total SOURCE ROWS live/candidate, dan jumlah output rows dengan unique keys/checkpoint.
- Jika semua syarat lulus, hasil hanya `PUBLISH_PREFLIGHT_READY_FOR_BACKUP_DESIGN`. Ini bukan backup dan bukan publish.
- Batas keamanan: fungsi tidak menulis sheet, Script Properties, cache, trigger, selector, atau candidate; tidak rename/menghapus/mengganti FACT. Tidak ada deploy.
- Source commit preflight: 28086b1fee2145d89cd852332e087cd9386c4ffa.
- **Belum dikerjakan:** jalankan fungsi preflight di Apps Script; tinjau log; rancang dan uji backup/rollback terpisah; implementasi publish hanya setelah mekanisme backup tervalidasi dan persetujuan eksplisit pengguna.
- Jangan jalankan import, refresh, rebuild, atau publish selama tahap ini. Data produksi tetap belum berubah.

---

## 2 Desember 2026 — Page 4 entity label dibuat deterministik (menunggu Actions dan parity runtime)

- Keputusan pengguna: identitas outlet Page 2 tetap 2 kunci, SUBDIST + KODE CUSTOMER; tidak menambah nama toko/kode toko sebagai kunci outlet. Page 4 tetap satu baris per kombinasi SBU + SKU; tidak menambahkan nama toko atau kode toko ke grain SKU.
- Page 4 SO dan SOO tetap diproses terpisah. Tidak ada penggabungan transaksi SO dengan SOO, dan tidak ada perubahan filter/entity eligibility maupun nominal agregasi.
- Patch Page4Service.gs: setiap grup SBU+SKU sekarang mengumpulkan semua entity penyumbang dalam Set. Saat hasil dibentuk, entity menjadi daftar unik yang diurutkan alfabetis dan digabung dengan + ; contoh EPM BAC + EPM LSE. Jika hanya satu entity berkontribusi, label tetap satu nama entity. Set internal dihapus sebelum hasil dikirim ke UI.
- Karena filter entity tetap diterapkan sebelum agregasi, label hanya mencakup entity yang lolos filter aktif. Grain map tetap SBU+SKU; VALUE, monthly, avg3/avg6, dan source-row counting tidak diubah.
- Tujuan patch: menghilangkan ketergantungan label entity pada urutan baris FACT, yang sebelumnya menyebabkan P4 parity mismatch pada rows[0].entity meskipun total penjualan sama.
- Source commit: c2e6b9df596e23b7dcde5382fce832eb997c1683. Tunggu GitHub Actions source push SUCCESS sebelum menjalankan audit Apps Script.
- Setelah Actions sukses, jalankan auditMantulCompactionCandidateParity() (read-only). Target seluruh checks P2/P3/P4 SO/P4 SOO PASS. Jika masih gagal, kirim log lengkap; jangan MERGE ulang.
- Belum ada perubahan FACT produksi/candidate, import, refresh, rebuild, deployment, atau publish. Candidate tetap terisolasi; publish memerlukan persetujuan eksplisit.

---

## 2 Desember 2026 — Diagnosis P4 multi-entity terkonfirmasi dari log pengguna (17:34:55)

- `auditMantulP4CandidateEntityDetails()` read-only berhasil dijalankan. Log yang dibagikan pengguna menunjukkan grup SBU+SKU pada SO memang memiliki transaksi dari lebih dari satu entity.
- Contoh SO live:
  - SAKA / PROMAG HERBAL 15ML: EPM BAC VALUE 56,504,312 (474 source rows), EPM LSE VALUE 55,824,421 (344 source rows).
  - B7 / KOMIX OBH PE: EPM BAC 226,097,990 (197 rows), EPM LSE 466,290,355 (376 rows).
  - B7 / EXTRA JOSS ACTIVE ISI 12 SACHET: EPM BAC 6,878,378,127 (981 rows), EPM LSE 2,594,241,261 (660 rows).
- Code inspection of `page4BuildData_()` confirms map key is `SBU + SKU` and entity is currently assigned only when the group is first created. It is therefore dependent on FACT row order. This directly explains P4 parity mismatch at `rows[0].entity`; it is not a sales-value loss.
- Existing code comment explicitly says SO Page 4 must NOT group by SUB_DIST; the intended output remains aggregated by SBU+SKU. Do not change aggregation grain to include entity.
- Recommended deterministic presentation: track a Set of contributing entities per SBU+SKU group and output a stable sorted entity label. If one entity contributed, show that entity; if multiple contributed, show a combined label such as `EPM BAC + EPM LSE`. Entity filters are applied before aggregation, so the label naturally reflects only the selected entities.
- Need user confirmation on display label convention before changing `Page4Service.gs`. No production or candidate writes; no publish. Once agreed, implement deterministic entity accumulation and rerun candidate parity.
- SOO audit log was truncated in user's message; exact SOO entity combinations still need to be checked from a compact summary. The same multi-entity mechanism is plausible but should be verified separately.
- P2 default and BEJO filtered parity now PASS after Page 2 latest-name rule; P3 metadata/default SOO PASS. Remaining parity failures are P4 SO and P4 SOO entity labels only.

## 2 Desember 2026 — Candidate parity terbaru: P2 dan P3 lulus, P4 masih perlu keputusan grain/entity

### Hasil audit runtime pengguna (17:31:37)
- Fungsi `auditMantulCompactionCandidateParity()` tetap read-only; `ok:false`, phase `CANDIDATE_PARITY_MISMATCH`.
- Candidate tetap P2 91.333 rows dan P34 125.506 rows; source row totals live/candidate tetap 131.066 untuk keduanya.
- PASS: `p2Meta`, `p2Default`, `p2Filtered` (BEJO), `p3Meta`, `p3DefaultSOO`, `p4Meta`.
- FAIL tersisa hanya: `p4SO` dan `p4SOO`, keduanya mismatch pertama pada `$.rows[0].entity`.
- P2 topValue kini konsisten: posisi yang sebelumnya YASRIZAL vs DONI sekarang menampilkan DONI KURNIAWAN di live dan candidate; VALUE, LY VALUE dan CTR sama. Implementasi nama terbaru berbasis tanggal transaksi menyelesaikan mismatch Page 2.
- P3 default SOO tetap cocok. Perbedaan serialisasi/byte length bukan kegagalan jika comparator memberi `ok:true`; numeric tolerance tetap digunakan.

### Analisis Page 4
- `Page4Service.gs` saat ini membentuk key agregasi hanya dari `SBU + SKU` (baris 84), tetapi menyimpan `entity` dari baris pertama yang ditemui (baris 85).
- Untuk SO, entity berasal dari SUBDIST dan hanya EPM BAC/EPM LSE yang disertakan. Untuk SOO, entity berasal dari SUBDIST yang termasuk PAGE34_ENTITIES_.
- Karena FACT candidate tersortir dan urutan baris berbeda dari live, jika satu kombinasi SBU+SKU memang memiliki kontribusi dari lebih dari satu entity, label entity baris hasil dapat berubah meskipun total agregasi SBU+SKU sama. Ini penjelasan teknis yang paling mungkin, tetapi jumlah dan contoh konflik harus dikonfirmasi dari audit khusus.
- Catatan desain penting: comment Page4 menyatakan SO tidak dikelompokkan berdasarkan SUB_DIST. Karena itu jangan langsung menambahkan entity ke aggregation key atau memilih entity arbitrer sebelum memeriksa daftar konflik dan memastikan arti tabel dengan pengguna.
- Fungsi read-only yang tersedia: `auditMantulP4CandidateEntityDetails()`. Output membandingkan grup SBU+SKU multi-entity pada live dan candidate untuk SO dan SOO, dengan VALUE dan SOURCE ROWS per entity. Jalankan fungsi ini saja dari Apps Script editor dan kirim log lengkap; output dibatasi maksimal 20 grup per mode.
- Setelah daftar konflik diperiksa, tentukan aturan presentasi/agregasi Page4 (mis. pisahkan per entity, pertahankan agregat lintas entity dengan label MULTI ENTITY, atau aturan bisnis lain). Jangan mengubah builder sebelum keputusan tersebut jelas.

### Batasan/status
- Tidak perlu MERGE ulang; candidate tetap dipertahankan.
- Tidak ada perubahan FACT produksi, candidate output, import, refresh, rebuild, atau deployment.
- Jangan publish sampai P4 SO dan SOO parity diselesaikan dan audit keseluruhan lulus.

## 2 Desember 2026 — Aturan nama terbaru outlet Page 2 disepakati dan diterapkan di source

### Keputusan bisnis pengguna
- Jika satu identitas outlet yang sama (SUBDIST + CUSTOMER CODE) memiliki beberapa CUSTOMER NAME, seluruh transaksi tetap digabung sebagai satu outlet.
- Nama yang ditampilkan harus mengikuti nama paling baru berdasarkan tanggal transaksi terakhir.
- Jika ada nama yang lebih baru pada periode mendatang, nama tampilan ikut berubah ke nama tersebut.
- RAW_DATA_SALES tetap menyimpan nama pada masing-masing transaksi; tidak ada normalisasi atau penghapusan riwayat nama.
- Contoh konteks: YASRIZAL digantikan DONI KURNIAWAN sebagai canvaser; perubahan nama toko karena variasi penulisan atau administrasi pajak tidak otomatis membentuk outlet baru.
- Kunci outlet tetap SUBDIST + CUSTOMER CODE; alamat tidak dijadikan kunci karena dapat berubah mengikuti identitas administrasi.

### Implementasi source Page 2
- Page2Service.gs diperbarui pada agregasi customerTrend: setiap grup outlet memperbarui name saat menemukan transaksi dengan tanggal lebih baru.
- Nama terbaru ditentukan melalui pemindaian seluruh baris SOO pada FACT, terlepas dari filter brand/tanggal yang sedang dipilih atau periode dashboard. Tanggal pembanding dibentuk dari TAHUN + BULAN + DD, sehingga pemilihan nama tidak bergantung pada urutan baris FACT atau urutan hasil compaction.
- Jika beberapa nama muncul pada tanggal transaksi paling akhir yang sama, tie-breaker alfabetis berdasarkan locale id membuat hasil deterministik.
- Nilai VALUE, LY VALUE, agregasi bulanan, key outlet, AO/EC, dan RAW tidak diubah oleh aturan pemilihan label.
- Commit source: 8b62d39094b978103a6da6201cebf2a8c5136e19.
- Patch belum dianggap tersinkron sampai GitHub Actions push selesai SUCCESS; setelah itu ulangi audit parity kandidat untuk memeriksa P2 default dan filter BEJO.
- Audit P4 entity masih terpisah dan belum diselesaikan. Jangan publish candidate, mengubah FACT produksi, refresh, rebuild, import, atau deploy.
- Catatan implementasi: filter customer Page 2 masih memakai nama customer sesuai rancangan yang sudah ada; perubahan ini khusus label outlet pada customerTrend dan tidak mengubah mekanisme filter.

---
## 2 Desember 2026 — Temuan dari log P2 identity audit (17:04)

- Pengguna menjalankan `auditMantulP2CandidateIdentityDetails()`; log terpotong karena fungsi lama mencetak banyak sample multi-name groups.
- Bagian yang terlihat: live dan candidate masing-masing memiliki 74 key SUBDIST+CUSTOMER CODE dengan lebih dari satu CUSTOMER NAME. Contoh key `DB MBO + BT51` memuat `ADEK ABANG` dan `ADEK ABANG KRUENG SABE`; firstRow live dan candidate berbeda akibat urutan fact berbeda.
- Kode `page2BuildDashboardData_` (customerTrend) membentuk key `SUBDIST + CUSTOMER CODE`; saat key pertama kali ditemukan, nama pertama disimpan sebagai `item.name` dan tidak diganti oleh nama berikutnya. Candidate compaction mengubah urutan baris, sehingga label representatif bisa berbeda meskipun agregat nilai untuk key sama.
- Ini mendukung hipotesis bahwa mismatch YASRIZAL vs DONI KURNIAWAN adalah pemilihan label first-seen akibat row order. Tetap perlu hasil target-only untuk membuktikan kedua nama berada pada key yang sama atau key berbeda.
- Commit `6620be9788bdd704c7e2e0cb63e368cb066a518b` memangkas output `auditMantulP2CandidateIdentityDetails()`: kini hanya mencetak target rows YASRIZAL/DONI KURNIAWAN untuk default dan filter brand BEJO, termasuk SUBDIST, CUSTOMER CODE, firstRow, VALUE, LY VALUE. Menghindari log terpotong.
- Tunggu Actions SUCCESS, lalu jalankan ulang hanya `auditMantulP2CandidateIdentityDetails()`. Jangan jalankan parity besar atau MERGE ulang.
- Audit P4 entity details masih perlu dijalankan dan hasilnya belum diterima.
- Tidak ada perubahan FACT, candidate output, import, refresh, rebuild, atau deployment.

---

### Penajaman P2 diagnostic
- Commit lanjutan `9d966e2c9602419ae2a5cf9c429151b7627537fe` menambahkan target rows khusus untuk nama yang mismatch, YASRIZAL dan DONI KURNIAWAN, baik pada default maupun filter BEJO. Output menampilkan SUBDIST, CUSTOMER CODE, firstRow, VALUE, dan LY VALUE per key/nama sehingga kasus dua nama dengan kode sama dapat dibedakan dari dua outlet berbeda yang kebetulan bernilai sama.
- GitHub Actions run #? untuk commit ini: source push step sudah SUCCESS; tunggu run selesai penuh sebelum meminta pengguna menjalankan fungsi.

## 2 Desember 2026 — Diagnostik terfokus parity P2/P4 ditambahkan

- Commit source `66731dd504d7a7ebfe3ee56b8122ac567460ce4a` menambahkan dua fungsi audit terpisah di `FactCompactionReview.gs` agar bagian diagnostik tidak terpotong oleh log audit besar.
- `auditMantulP2CandidateIdentityDetails()`: read-only, membandingkan P2 live vs candidate pada 2026 dan bulan yang tersedia di metadata. Mengeluarkan grup identitas `SUBDIST + CUSTOMER CODE` yang memiliki lebih dari satu CUSTOMER NAME, termasuk urutan baris pertama dan kontribusi VALUE/LY VALUE per nama; juga versi filter brand pertama (BEJO sesuai audit terakhir). Tujuannya memastikan apakah YASRIZAL dan DONI KURNIAWAN merupakan label berbeda untuk outlet key yang sama atau key berbeda.
- `auditMantulP4CandidateEntityDetails()`: read-only, membandingkan grup `SBU + SKU` multi-entity pada P34 live vs candidate untuk SO (entity EPM BAC/EPM LSE) dan SOO (SALES TYPE=SOO). Melaporkan VALUE dan SOURCE ROWS per entity.
- Fungsi hanya membaca P2_OUTLET_FACT, P34_EVENT_FACT, dan candidate; tidak menulis FACT/candidate, properties, cache, checkpoint, selector, trigger, atau sheet.
- Patch belum dianggap valid sampai GitHub Actions untuk commit source SUCCESS; belum diuji runtime Apps Script.
- Setelah Actions SUCCESS, pengguna jalankan dua fungsi diagnostik secara terpisah dan kirim output masing-masing. Jangan ulangi `auditMantulCompactionCandidateParity()` dahulu, tidak perlu MERGE ulang.
- Candidate tetap tidak boleh dipublish sampai semua parity checks lulus dan aturan label/entity dipastikan.

---

## 2 Desember 2026 — Hasil diagnosis candidate parity (runtime 16:52)

### Status source push
- GitHub Actions #907 untuk commit `d409cdcd69e193f44806fcb4827448396a32df76` berstatus SUCCESS.
- Penyebab #906: syntax error pada `FactCompactionReview.gs` baris 239; teks literal `\n` tersisip di antara properti `checks` dan `diagnostics`.
- Perbaikan hanya memisahkan properti menjadi dua baris JavaScript yang valid. Tidak mengubah algoritma agregasi, FACT, candidate, atau data produksi.

### Hasil audit candidate terbaru dari pengguna
- Fungsi: `auditMantulCompactionCandidateParity()`; runtime 16:52:21; `ok:false`, `readOnly:true`, phase `CANDIDATE_PARITY_MISMATCH`.
- Production source tetap `P2_OUTLET_FACT` dan `P34_EVENT_FACT`.
- Candidate P2: 91.333 rows; candidate P34: 125.506 rows.
- Source row totals live/candidate: P2 131.066 dan P34 131.066.
- Periode: P2/P3 2026 JAN–NOV; P4 2026; brand filter BEJO.
- Lulus: `p2Meta`, `p3Meta`, `p3DefaultSOO`, `p4Meta`.
- Belum lulus: `p2Default`, `p2Filtered`, `p4SO`, `p4SOO`.

### Diagnosis Page 2 — temuan nama, bukan perbedaan nominal
- Pada P2 default, posisi `customerTrend.topValue[5]`:
  - Live: YASRIZAL / DB MBO / VALUE 429.440.553 / LY VALUE 444.609.035 / CTR 1,477115...
  - Candidate: DONI KURNIAWAN / DB MBO / VALUE 429.440.553 / LY VALUE 444.609.035 / CTR 1,477115...
- Pada P2 filter BEJO, mismatch nama terjadi di posisi `customerTrend.topValue[2]`; bagian diagnostics yang terlihat menunjukkan YASRIZAL pada live dengan VALUE 72.451.873. Output log terpotong sebelum pasangan candidate dan sisa detail.
- Bukti default menunjukkan nominal dan CTR identik tetapi nama berbeda. Ini mengarah pada perbedaan label/representative name atau tie/order pada customerTrend; belum membuktikan penyebab persis. Jangan menyimpulkan alias data atau mengubah aturan nama sebelum menelusuri key/customer code dan comparator.
- Nilai floating point lain yang tampak berbeda hanya pada digit desimal terakhir, masih dalam toleransi audit; bukan mismatch yang dilaporkan pertama.

### Diagnosis Page 4 — belum cukup bukti rinci
- P4 SO mismatch pertama: `rows[0].entity`, live EPM LSE vs candidate EPM BAC.
- P4 SOO mismatch pertama: `rows[0].entity`, live GMP LSE vs candidate EPM BAC.
- Log pengguna terpotong sebelum rincian diagnostics P4 (sample rows, entity conflicts, entity mismatches) terlihat. Penyebab belum dapat dipastikan.
- Hipotesis statis yang perlu diuji: Page4 mengelompokkan SBU+SKU dan entity diambil dari baris pertama yang masuk; pengurutan candidate dapat mengubah entity representative bila satu SBU+SKU memiliki beberapa entity. Ini masih hipotesis, bukan kesimpulan.

### Keputusan dan langkah berikutnya
- Candidate tetap `MERGE_READY_FOR_REVIEW` tetapi parity dashboard belum lulus; **jangan publish**.
- Jangan mengubah production FACT, melakukan refresh/rebuild/import, atau deploy Web App.
- Langkah diagnosis berikutnya: keluarkan diagnostics secara terpisah dan ringkas agar tidak terpotong (P2 customer key/name mapping + ranking/tie; P4 konflik entity per SBU+SKU untuk SO dan SOO). Bandingkan customer code/key serta seluruh entity yang berkontribusi pada grup, bukan hanya label output.
- Tidak perlu mengulang MERGE; candidate yang ada dipertahankan.
- Commit syntax fix: `d409cdcd69e193f44806fcb4827448396a32df76`; Actions #907 SUCCESS.

---

## 2 Desember 2026 — Candidate parity mismatch dan diagnosis lanjutan

### Runtime audit pengguna
- `auditMantulCompactionCandidateParity()` selesai read-only, `ok:false`, phase `CANDIDATE_PARITY_MISMATCH`.
- Candidate P2: 91.333 rows; P34: 125.506 rows. Source rows live dan candidate seluruhnya 131.066.
- Lulus: P2 metadata, P3 metadata, P3 default SOO, P4 metadata.
- Belum lulus: P2 default, P2 filter BEJO, P4 SO, P4 SOO.
- P2 mismatch pertama berada di `customerTrend.topValue[5].name` (YASRIZAL vs DONI KURNIAWAN) pada default, dan index 2 pada filter BEJO. Ini mungkin urutan/ranking akibat nilai sangat berdekatan atau perbedaan agregasi; belum dibuktikan sebagai ordering-only.
- P4 mismatch pertama berada di `rows[0].entity`; kandidat dan live menampilkan entity berbeda. Page4 grouping memakai key `SBU + SKU`, sedangkan entity disimpan dari baris pertama yang masuk ke Map. Perubahan urutan input dapat mengubah label entity bila satu SKU memiliki lebih dari satu entity. Perlu diagnosis konflik entity sebelum menetapkan aturan grouping.

### Patch diagnosis read-only
- Commit `ce43805d7eba4f9f78402f53ce164cbccaed2968` menambahkan sampel topValue P2 (live vs candidate), sampel row P4, daftar konflik entity per grup SBU+SKU untuk SO/SOO, serta perbandingan entity row P4 yang key SBU+SKU-nya sama.
- Patch hanya memperluas laporan `auditMantulCompactionCandidateParity()`; tidak mengubah builder Page2/Page4, FACT, candidate, checkpoint, cache, trigger, atau selector.
- Tujuan run berikutnya adalah membedakan: (a) P2 hanya beda urutan vs angka agregasi berbeda; (b) P4 entity berbeda karena grup SKU memang lintas entity vs masalah data/urutan lain.
- Tunggu GitHub Actions untuk commit ini SUCCESS sebelum menjalankan ulang audit.
- Jangan publish, refresh, rebuild, import, atau mengubah candidate/FACT. Candidate tetap dipertahankan.

# HANDOFF UPDATE — 2 DESEMBER 2026, P2 MERGE LULUS / P34 ISOLATED CANDIDATE

## Hasil runtime P2 dari pengguna
- continueMantulP2MergeOnCopy() menyelesaikan MERGE: 91.380 input stage rows menjadi 91.333 output rows.
- VERIFY berhasil pada 16:07:51 dengan phase=MERGE_READY_FOR_REVIEW.
- verification.ok=true: 91.333 output rows dan unique keys; 0 duplicate groups / 0 duplicate extra rows.
- SOURCE ROWS input/output sama-sama 131.066; VAL input/output sama-sama 82.291.669.885,81012.
- Rekonsiliasi bulanan monthly.ok=true untuk 23 bulan; sourceRowsMatch, valueMatch, uniqueKeysMatch true. CARTON tidak berlaku untuk P2.
- Candidate __MANTUL_P2_MERGED hanya berada di workbook benchmark, belum dipublikasikan. Tidak ada FACT produksi yang diubah.

## Perbaikan lanjutan untuk P34
- Kapasitas workbook benchmark terakhir hanya menyisakan 1.613.916 grid cells sebelum candidate P2; setelah candidate P2 dibuat, ruang tersisa jauh di bawah kebutuhan candidate P34 (125.507 baris x 19 kolom).
- FactCompactionMerge.gs diperbarui agar candidate P34 dibuat di spreadsheet uji terpisah bernama SALES PERFORMANCE DATABASE 2026 - P34 MERGE CANDIDATE. Full-row P34 stage dan checkpoint tetap berada di workbook benchmark asli; proses merge membaca stage di sana dan menulis output terisolasi di spreadsheet candidate.
- ID/nama spreadsheet output P34 disimpan di checkpoint mergeOutputSpreadsheetId / mergeOutputSpreadsheetName sebelum persiapan grid sehingga proses bisa melanjutkan pada pemanggilan berikutnya jika kandidat sudah dibuat.
- Inspeksi P34 sekarang melaporkan spreadsheet output terpisah beserta ID-nya. P2 tetap menggunakan candidate pada workbook benchmark yang sama.
- Candidate P34 terpisah bukan production dan tidak memiliki jalur publish. Tidak mengubah/menyalin/menghapus FACT produksi.
- Perubahan source commit 7e7cccf67d76de1b3d600d2fe3528532000848ac. Status workflow push harus diperiksa; jangan menjalankan P34 sebelum Actions untuk commit ini SUCCESS.
- Patch baru ini belum diuji runtime Apps Script. Setelah push sukses, jalankan startMantulP34MergeOnCopy() sekali; kemudian continueMantulP34MergeOnCopy() sesuai phase sampai MERGE_READY_FOR_REVIEW. Periksa log. Jangan START ulang bila phase sudah MERGE; lanjutkan dengan CONTINUE.

## Batasan yang tetap berlaku
- Tidak ada publish, swap sheet, import, rebuild, refresh, atau deployment Web App.
- Jangan menghapus/mengubah __MANTUL_P2_MERGED, staging/state P2/P34, atau FACT sumber.
- Setelah P34 lulus, lakukan audit perbandingan candidate dan desain publish/backup/rollback terpisah. Publish tetap memerlukan persetujuan eksplisit; instruksi lanjutkan untuk pekerjaan teknis tidak dianggap izin untuk mengubah production FACT.
- Apps Script execution harus tetap dijalankan dari akun pengguna karena sesi ini tidak memiliki konektor untuk menjalankan fungsi Apps Script langsung. Semua source changes dilakukan melalui GitHub branch workflow; deployment Web App tetap manual oleh pengguna.

---


## 2 Desember 2026 — Hasil audit keunikan grain FACT

### Hasil audit live oleh pengguna
Fungsi `auditMantulFactGrainReadOnly()` berhasil dijalankan. Output menyatakan `ok:true`, `readOnly:true`, header valid, elapsed 49.304 ms, ukuran bootstrap batch 2.500.
- P2_OUTLET_FACT: 91.380 baris fisik; 91.333 key unik; 47 grup duplikat / 47 extra rows; 131.066 source rows; VAL Rp82.291.669.885,81; 0 baris SOURCE COUNT invalid.
- P34_EVENT_FACT: 125.527 baris fisik; 125.506 key unik; 21 grup duplikat / 21 extra rows; 131.066 source rows; VAL Rp82.291.669.885,81; CARTON 144.832,14; 0 baris SOURCE COUNT invalid.
- Header kedua FACT valid tanpa perbedaan.
- Semua contoh yang terlihat menunjukkan pasangan key sama pada inferred batch yang bersebelahan. Ini konsisten dengan implementasi bootstrap yang melakukan grouping menggunakan Map secara lokal per batch 2.500 baris lalu mengemas output setiap batch secara berurutan. Batch ID dalam audit diinferensikan dari cumulative SOURCE ROWS; bukan kolom metadata eksplisit.
- Log pengguna terpotong oleh batas Apps Script, tetapi agregat hitungan dan sampel yang terlihat sudah cukup memastikan ada duplikasi grain. Belum ada tindakan koreksi data.

### Dampak pada pembacaan dashboard — inspeksi statis source
- Page 2 memakai Set untuk AO/EC dan Set per grup dimensi; duplikasi key agregat tidak menaikkan hitungan outlet unik/active outlet-days. Nilai VALUE ditambahkan, sehingga split row dengan key sama tetap dijumlahkan.
- Page 3 menggabungkan ulang baris FACT ke Map dengan key `SUBDIST + CUSTOMER`; VALUE dan CARTON dijumlahkan ke bucket yang sama, dan AO dihitung dari customer map yang unik.
- Page 4 menggabungkan ulang baris FACT ke Map dengan key `SBU + SKU`; nilai bulanan dan total VALUE dijumlahkan.
- Dengan demikian, dari source yang diperiksa, duplikasi FACT tidak terlihat menyebabkan hitungan AO/EC atau jumlah customer/SKU menjadi ganda; agregasi downstream menggabungkan baris berdasarkan key dashboard. Ini adalah inspeksi statis kode, bukan pengganti smoke test angka live untuk semua filter.
- Duplikasi tetap merupakan cacat kualitas materialized FACT: row count membengkak 47 baris P2 dan 21 baris P34, meningkatkan kerja baca, dan bisa berisiko bagi konsumen baru yang mengasumsikan key FACT unik.

### Akar masalah yang terkonfirmasi pada builder
- Bootstrap P2 dan P34 membangun Map baru untuk setiap batch 2.500 source rows, kemudian menyalin hasil batch ke PACK tanpa global merge.
- Key P2 = A:N. Key P34 = A:N + Q:R. Jika kombinasi yang sama muncul di dua batch, key tersimpan sebagai dua baris FACT.
- Validasi bootstrap yang lama hanya memastikan SOURCE ROWS dan VALUE (serta CARTON untuk P34) sama, sehingga tidak mendeteksi key duplikat.
- Fungsi full builder lain yang memakai satu Map untuk seluruh dataset tidak menunjukkan pola batch-local yang sama; jangan jalankan builder itu sebagai cara perbaikan sebelum desain dan biaya eksekusi dinilai.

### Keputusan / tindakan
- Tidak mengubah atau menghapus baris FACT live.
- Tidak menjalankan rebuild, import, reset, atau deployment.
- Perbaikan yang disarankan adalah mengubah proses bootstrap/packing agar hasil agregat lintas batch di-merge secara global atau menggunakan tahap merge kedua yang bounded dan aman untuk Apps Script. Tambahkan verifikasi uniqueness sebelum publish, selain SOURCE ROWS/VAL/CARTON parity.
- Sebelum implementasi, desain perlu mempertimbangkan batas waktu, memori, kuota Spreadsheet, checkpoint/resume, dan rollback. Jangan mengandalkan satu Map seluruh 131 ribu source rows tanpa pengukuran.
- Incremental/monthly refresh juga harus ditinjau agar tidak mengintroduksi ulang duplicate key saat mengganti partisi bulan; validasi uniqueness perlu dilakukan pada hasil final atau pada partisi yang dibangun.

### Langkah berikutnya
1. Rancang perbaikan builder bootstrap P2/P34 dengan merge lintas batch yang dapat dilanjutkan (checkpointed), tanpa mengubah FACT live.
2. Tambahkan audit/guard uniqueness sebelum publish dan audit pascapublish.
3. Uji pada staging terpisah dengan source rows, VAL, CARTON, key uniqueness, serta parity bulanan.
4. Setelah staging lulus, minta persetujuan sebelum proses publish ke FACT live. P1_FACT, TARGET/BE, RAW_DATA_SALES, dan P2_EVENT_INDEX tetap dilindungi.



## 2 Desember 2026 — Audit keunikan grain FACT (fungsi read-only ditambahkan)

### Alasan
- Audit RAW ↔ P2_EVENT_INDEX lulus cell-for-cell: 131.066 baris, 3.276.650 sel, tanpa perbedaan.
- Audit sinkronisasi bulanan RAW ↔ INDEX ↔ P2_OUTLET_FACT ↔ P34_EVENT_FACT lulus: seluruh 22 bulan cocok; seluruh FACT mewakili 131.066 source rows dan VAL Rp82.291.669.885,81.
- Dua audit tersebut belum menguji keunikan key agregasi di dalam FACT. Builder melakukan grouping per batch 2.500 source rows, lalu mengemas hasil batch secara berurutan. Karena Map hanya berlaku dalam satu batch, key yang sama berpotensi muncul kembali pada batch berikutnya.

### Perubahan source
- Menambahkan fungsi auditMantulFactGrainReadOnly() di Code.gs.
- Key P2 mengikuti builder: kolom A:N.
- Key P34 mengikuti builder: kolom A:N ditambah Q:R.
- Audit membaca FACT bertahap 2.000 baris, menghitung jumlah key unik, grup key duplikat, extra duplicate rows, SOURCE ROWS, VAL, CARTON (P34), validitas header, dan maksimal 20 contoh duplikasi.
- Contoh hanya menampilkan hash key dan nomor baris FACT, bukan nilai customer/item yang membentuk key.
- Batch asal diinferensikan dari akumulasi SOURCE ROWS dan ukuran batch bootstrap 2.500. Ini indikator diagnostik, bukan metadata batch yang tersimpan eksplisit.
- Fungsi tidak menulis sheet, Script Properties, cache, atau trigger. Tidak ada import/rebuild/deployment yang dilakukan.

### Cara verifikasi setelah source tersinkron ke Apps Script
1. Pastikan GitHub Actions untuk commit patch berstatus success (workflow melakukan clasp push --force, bukan deploy).
2. Di Apps Script jalankan manual auditMantulFactGrainReadOnly().
3. Kirim log MANTUL FACT GRAIN AUDIT READ-ONLY secara utuh. Bila log terpotong, kirim bagian facts untuk P2 dan P34.
4. Jangan menghapus atau menggabungkan baris duplikat sebelum hasil diperiksa. Jika duplikat ditemukan, kita tentukan apakah benar duplikasi lintas batch dan rancang perbaikan agregasi dengan validasi ulang source rows, VAL, dan CARTON.

### Status saat catatan ini dibuat
- Patch Code.gs: commit `7a8aacd1d7076fd58b65ef88b1b65efec0f0c4bd`. Pembaruan HANDOFF: commit `2887117743026ab64057505b6a880cdd9f312700`. Run GitHub Actions terbaru untuk HEAD tersebut: run `46818625564`, saat catatan diperbarui masih `in_progress`.
- Belum diuji di Apps Script live. Pengguna tetap melakukan deployment Web App sendiri bila memang diperlukan; audit manual ini hanya membutuhkan source terbaru di Apps Script.
- Data live tetap tidak disentuh.

### Langkah berikutnya
- Verifikasi workflow push dan jalankan audit grain read-only.
- Setelah hasil grain diketahui, audit semantik agregasi dan aturan bisnis FACT sebelum mempertimbangkan perubahan builder.
- Tetap pertahankan P1_FACT, TARGET/BE, RAW A:Y, INDEX, P2 FACT, dan P34 FACT selama tahap audit.

# STATUS IMPLEMENTASI REVISION MARKER — 2 DESEMBER 2026

## Perubahan source yang baru dibuat

- `Code.gs`: menambahkan `MANTUL_RAW_REVISION` (monotonik) dan `MANTUL_READ_INDEX_SOURCE_REVISION`.
- `mantulGetReadyReadIndex_()` memakai fast path ketika revision RAW dan revision sumber index sama, setelah tetap memeriksa status COMPLETE, spreadsheet ID, last row/column index, dan metadata struktural. Pada migrasi pertama atau metadata revision belum ada, fungsi menjalankan pemeriksaan batas RAW lama lalu men-seed revision `1`.
- Bila kedua revision tersedia tetapi berbeda, index langsung dianggap stale (mengembalikan null); tidak boleh diberi stempel baru hanya karena jumlah baris masih sama.
- Full build, incremental append, monthly-tail refresh, dan bootstrap bertahap mencatat `MANTUL_READ_INDEX_SOURCE_REVISION` ketika index dipublikasikan/ditandai COMPLETE.
- `finishSalesImport()` menaikkan RAW revision setelah DATA+RAW berhasil dipublikasikan dan menandai INDEX/P2/P34 stale.
- `finishMonthlyDataImport()` menaikkan revision setelah penggantian P1+RAW dan memulihkan revision lama jika jalur publish masuk rollback.
- `getDatabaseRevision_()` memakai token `SALES_LAST_UPDATED + MANTUL_RAW_REVISION` setelah revision tersedia; Drive last-updated tetap menjadi fallback legacy sebelum revision pertama ter-seed.

## Batasan dan asumsi

- Tidak ada perubahan data Spreadsheet, import, rebuild, deployment, atau penghapusan sheet.
- Revision hanya valid jika semua perubahan RAW dilakukan melalui controlled import. Kebijakan pengguna ke depan adalah tidak mengedit RAW secara manual.
- Revision tidak mendeteksi perubahan manual/eksternal yang melewati importer. Jika hal itu terjadi, lakukan audit/read-index rebuild terkontrol; jangan sekadar menaikkan property secara manual.
- Perubahan source belum diuji di Apps Script live. Keberhasilan runtime, workflow push, dan deployment masih harus diverifikasi terpisah.
- Index lama akan menjalani satu kali jalur validasi legacy saat revision belum ada. Setelah revision ditanam dan cocok, permintaan berikutnya dapat melewati full scan kolom YEAR RAW.

## Rencana verifikasi wajib sebelum mengandalkan fast path

1. Pastikan Actions untuk commit ini sukses melakukan `clasp push --force`; deployment Web App tetap dilakukan pemilik project.
2. Jalankan fungsi read-only yang memanggil `mantulGetReadyReadIndex_()`/diagnostik Page 2; pastikan log menunjukkan `revisionFastPath:false` pada migrasi awal (bila belum ada marker), lalu `true` pada pemanggilan berikutnya.
3. Pastikan `MANTUL_RAW_REVISION` sama dengan `MANTUL_READ_INDEX_SOURCE_REVISION` dan status index tetap COMPLETE.
4. Uji pada salinan/test environment: controlled monthly import berhasil menaikkan revision satu tingkat; simulasi rollback mengembalikan revision sebelumnya; full import berhasil menaikkan revision dan menandai read models STALE.
5. Uji perubahan konten dengan jumlah baris tetap melalui controlled importer: revision harus berubah, `mantulGetReadyReadIndex_()` harus menolak index lama, dan refresh harus membangun/menyegarkan read models.
6. Ulangi Page 2 initial + filter dan bandingkan `sourceResolveMs`, `sourceVersionMs`, totalMs, serta konsistensi payload. Targetnya menghilangkan scan kolom YEAR dan Drive metadata call dari jalur fast path; tidak menjanjikan seluruh total response otomatis di bawah 5 detik.

---
# MANTUL DASHBOARD — HANDOFF TERBARU (2 DESEMBER 2026)


## 2 Desember 2026 — Hasil uji diagnostik Page 2 (Versi 296)

### Data aktual dari execution log pengguna

| Pengujian | totalMs | readMs | metaMs | aggregateMs | serializeMs | cacheWriteMs | serializeBytes |
|---|---:|---:|---:|---:|---:|---:|---:|
| Initial payload | 57.804 | 13.724 | 390 | 942 | 5 | 752 | metaBytes 9.697; dataBytes 341.158 |
| Filter Brand Komix Herbal | 49.758 | 14.744 | — | 263 | 2 | 540 | 221.430 |
| Tambah filter GMP LSE | 58.443 | 16.278 | — | 418 | 2 | 407 | 132.390 |

- Filter response browser: Komix Herbal 52,7 detik; Komix Herbal + GMP LSE 60,4 detik.
- Ketiga filter execution mempunyai `cacheHit:false` dan `sourceRows:91380`. Artinya seluruh P2_OUTLET_FACT dibaca pada setiap filter Apply; penyaringan terjadi setelah read di `page2BuildDashboardData_()`.
- Initial: komponen terukur 15.813 ms, selisih dari total 41.991 ms.
- Komix Herbal: komponen terukur 15.549 ms, selisih 34.209 ms.
- Komix Herbal + GMP LSE: komponen terukur 17.105 ms, selisih 41.338 ms.
- Serialisasi (2–5 ms) dan cache write (407–752 ms) bukan bottleneck utama. Pembacaan sheet 13.724–16.278 ms mahal tetapi tidak menjelaskan total server 49.758–58.443 ms.

### Petunjuk kode untuk selisih waktu
- `getPage2DashboardData()` memulai `totalMs` sebelum `page2Source_()`, `page2SourceVersion_()`, pembuatan cache key, dan cache lookup. `readMs` baru dimulai setelah seluruh langkah itu selesai. Jadi selisih besar kemungkinan berada pada fase pre-read/cache lookup atau aktivitas lain yang belum dipisahkan.
- `page2SourceVersion_()` memanggil `getDatabaseRevision_()`.
- `DataService.gs:getDatabaseRevision_()` menjalankan `DriveApp.getFileById(getDatabase_().getId()).getLastUpdated().getTime()`, sehingga request Page 2 membuka Spreadsheet lagi dan meminta metadata file Drive pada setiap request. Ini kandidat kuat untuk diuji, tetapi belum boleh dinyatakan sebagai penyebab pasti sebelum timing per tahap tersedia.
- `page2Source_()` juga membuka database, memeriksa kesiapan fact/index, memanggil beberapa `getLastRow()`, dan membaca header. Durasi masing-masing belum diukur.

### Kesimpulan dan larangan sementara
- Diagnostik utama berhasil; CSS bukan penyebab hilangnya angka.
- Jangan mengubah definisi filter/KPI, jangan rebuild read model, dan jangan mengubah sumber data.
- Jangan menghapus pemeriksaan versi atau fingerprint sebelum mekanisme invalidasi cache pengganti dibuktikan aman. Fingerprint saat ini dimaksudkan untuk mencegah cache stale saat isi spreadsheet berubah walau jumlah baris tetap.

### Langkah berikutnya
1. Tambahkan timing terpisah di `getPage2DashboardData()` dan `getPage2InitialPayload()` untuk: `sourceResolveMs` (`page2Source_`), `sourceVersionMs` (`page2SourceVersion_` termasuk Drive revision), `cacheKeyMs`, `cacheLookupMs`, `readMs`, `aggregateMs`, `serializeMs`, dan `cacheWriteMs`.
2. Tambahkan timing internal opsional di `page2Source_()` untuk `openDatabaseMs`, `fact/index status checks`, `getLastRow` dan header validation; serta di `getDatabaseRevision_()` untuk Drive metadata lookup. Hindari logging data sensitif.
3. Jalankan ulang tiga skenario yang sama. Pastikan total sub-tahap mendekati `totalMs`; baru simpulkan penyebab.
4. Setelah pre-read overhead diketahui, evaluasi cache revision yang lebih ringan/aman dan partisi filter agar Apply tidak membaca 91.380 baris setiap kali. Setiap perubahan harus menjaga invalidasi cache saat edit/paste dengan jumlah baris sama.
5. Update handoff dengan hasil pengukuran baru sebelum implementasi optimasi besar.

## 2 Desember 2026 — Diagnostik Page 2: akar masalah ditemukan dan pencatatan diperbaiki

### Temuan audit source setelah push diagnostik sebelumnya
- Commit `f8e7982` memang sudah menghitung `serializeMs` dan `cacheWriteMs` di `getPage2DashboardData()` dan `getPage2InitialPayload()`.
- Namun, kedua fungsi hanya mengembalikan angka tersebut dalam objek `diagnostics`; tidak ada `Logger.log()` untuk menuliskannya ke Apps Script execution log.
- `Page2Scripts.html` menerima objek diagnostik, tetapi status browser hanya menampilkan `readMs`, `aggregateMs`, dan jumlah byte serialisasi. `serializeMs` serta `cacheWriteMs` memang tidak dirender.
- Kesimpulan: angka tidak tertutup CSS dan tidak ada bukti benturan data. Jalur pencatatan server dan presentasi status memang belum lengkap. Karena itu pengujian sebelumnya tidak bisa menunjukkan dua angka tersebut.

### Patch diagnostik lanjutan
- `Page2Service.gs` kini menulis `PAGE2 INITIAL DIAGNOSTICS` dan `PAGE2 FILTER DIAGNOSTICS` sebagai JSON ke execution log, termasuk jalur cache hit maupun cache miss.
- `Page2Scripts.html` kini menampilkan waktu serialisasi dan tulis cache pada status initial load dan Apply, selain read, metadata/agregasi, total, dan ukuran payload yang relevan.
- Perubahan hanya observability; tidak mengubah filter, KPI/AO/EC, rumus, sumber data, cache key/TTL, sheet, atau isi data. Tidak perlu rebuild fact/index.

### Pengujian setelah push dan deployment
1. Pastikan GitHub Actions `clasp push --force` untuk commit patch berstatus `success`.
2. Pemilik Apps Script pilih versi Web App terbaru di Manage deployments.
3. Buka Page 2 dan kirim satu baris log `PAGE2 INITIAL DIAGNOSTICS` dari execution log. Jika cache hit, catat `cacheHit:true`; waktu serialize/cache write hanya terukur pada cache miss.
4. Terapkan filter Brand `Komix Herbal`, lalu kirim `PAGE2 FILTER DIAGNOSTICS`. Catat `cacheHit`, `readMs`, `aggregateMs`, `serializeMs`, `cacheWriteMs`, `serializeBytes`, dan `totalMs`.
5. Bandingkan `totalMs` dengan komponen waktunya. Baru setelah itu putuskan apakah bottleneck tersisa ada pada read, agregasi, serialisasi, cache write, atau overhead lain.

### Langkah kerja berikutnya
1. Selesaikan uji diagnostik Page 2 di atas; jangan ubah arsitektur sebelum data timing lengkap tersedia.
2. Sesudah Page 2 terukur, audit kontrak dan performa Page 3/4 secara terpisah. Pembacaan `P34_EVENT_FACT` penuh masih menjadi bottleneck yang teridentifikasi; desain partisi V2 tetap rencana, belum implementasi.
3. Implementasi V2 hanya setelah kontrak SOO/SO/Page 4 diverifikasi, dan validasi source rows, VAL, CARTON serta agregat lama-vs-baru disiapkan.
4. Pertahankan `RAW_DATA_SALES`, `P2_EVENT_INDEX`, `P2_OUTLET_FACT`, `P34_EVENT_FACT`, `P1_FACT`, TARGET/BE. Jangan rebuild/import data untuk pekerjaan diagnostik ini.
5. Setelah uji selesai, update handoff dengan angka aktual dan keputusan langkah berikutnya.

> Bagian ini adalah status operasional terbaru dan **mengungguli catatan lama di bawahnya jika ada perbedaan**. Branch kerja: `perf/page2-single-pass`. Repo: https://github.com/Reriolov4/Mantul-Dashboard

## Status singkat

- Database aktif yang dituju tetap Spreadsheet ID `1I8gESqZUkgpn-9yvQpWOmTFGWkW-3E06SG94a7UiZjI`.
- `RAW_DATA_SALES` tetap sumber transaksi A:Y; kolom helper Z dan seterusnya tidak boleh ditimpa.
- Snapshot workbook terakhir yang diperiksa memiliki RAW 131.066 baris; transaksi November terakhir pada 28 Nov 2026.
- File sumber 30 Nov **belum diimpor**. Pengguna sengaja menahannya sebagai sumber untuk import terkontrol. Tidak boleh menganggap RAW sudah mencakup 29–30 Nov.
- `P1_FACT` dan Page 1 harus dipertahankan. TARGET/BE tidak boleh dibangun ulang dari RAW.
- Master `SKU` dan `MAPPING TEAM` pada workbook snapshot sudah diperiksa. Ini tidak membuktikan bahwa salinan master yang sama sudah tersimpan di Google Sheets live; akses live belum tersedia pada sesi audit.

## Pekerjaan yang sudah selesai / tercatat

1. Kontrak RAW A:Y, mapping, SKU, dan aturan Page 2–4 sudah diaudit pada snapshot workbook.
2. Reconciliation audit 1 Desember tersedia di `AUDIT_DATABASE_RECONCILIATION_2026-12-01.md`.
3. Arsip sumber baru `SALES PERFORMANCE DATABASE 2026(1).zip` sudah diperiksa read-only. Ringkasan sumber dan hasil cocok/tidak cocok ada di `AUDIT_SOURCE_ARCHIVE_2026-12-01.md`.
4. AO/EC Page 2 sudah dikonfirmasi pengguna:
   - transaksi Motoris dan Canvaser tetap dihitung;
   - AO = unique `SUBDIST + CUSTOMER_CODE` valid;
   - EC = unique `SUBDIST + CUSTOMER_CODE + tanggal kalender lengkap`;
   - `CUSTOMER_NAME` hanya label, bukan identitas;
   - kode kosong, `0`, `OTHERSB`, dan `#VALUE!` dikecualikan.
5. Commit klarifikasi AO/EC: `0638448f1352e422a19b7f69ad5a39545094c5d1`.
6. Bug penentuan last data row RAW pada kolom YEAR sudah diperbaiki di commit `5348c10f3b0ef63198261d2ce6689db88849098d`.
7. GitHub Actions workflow saat ini hanya `clasp push --force`; workflow tidak menjalankan `clasp deploy`. Web App live perlu dipublikasikan pemilik project melalui Manage deployments.
8. Audit statis fungsi Apps Script sudah dibuat di `SCRIPT_FUNCTION_CLEANUP_AUDIT.md`. Belum ada fungsi production yang dihapus; penghapusan ditunda sampai checkpoint rebuild dan jalur import aman.

## Temuan data terbaru dari arsip sumber

- EPM Daily: sampai 28 Nov cocok dengan RAW per cabang pada jumlah baris dan nilai. Ada 269 baris tanggal 29–30 Nov senilai Rp551.490.713 yang belum ada di snapshot RAW.
- DB MBO: sampai 28 Nov cocok persis dengan RAW menggunakan kolom `Total`; sumber memiliki 65 baris tambahan setelah 28 Nov.
- DB BAC: sumber sampai 28 Nov 177 baris/Rp23.970.682,24 sedangkan RAW 103 baris/Rp4.128.540. Belum cocok; jangan diimpor.
- GMP BAC: cocok sampai 28 Nov.
- GMP LGS dan GMP LSE: cocok sampai 27 Nov, tetapi berbeda pada 28 Nov. Selisih transaksi 28 Nov harus direkonsiliasi sebelum replace.
- EPM Monthly Oktober: 3.604 baris TENDER cocok dengan RAW Oktober pada Rp2.993.783.211. EPM Monthly adalah sumber final periode yang sama; jangan ditambahkan di atas EPM Daily.
- Stock snapshot tersedia untuk EPM, DB MBO, DB BAC, GMP BAC, GMP LGS, GMP LSE. Tidak ada Stock DB LSE. Stock belum terintegrasi; BDP eksplisit hanya ada di EPM.
- Jangan gunakan source-aware importer sebelum pemetaan field, key dedupe, dan perbedaan di atas selesai. Importer bulanan yang ada hanya menerima workbook standar P1_FACT + RAW_DATA_SALES, bukan file mentah DB/GMP/EPM.

## Kondisi rebuild yang harus ditangani lebih dahulu

Audit sync sebelumnya menunjukkan:
- RAW: 131.066 baris, November 5.928 baris/Rp3.014.465.057,76, tanggal maksimum 28 Nov.
- P2_EVENT_INDEX: 130.623 baris, November 5.485 baris/Rp2.632.503.807, tanggal maksimum 26 Nov.
- Selisih RAW terhadap INDEX: 443 baris/Rp381.961.250,76.
- P2_OUTLET_FACT dan P34_EVENT_FACT masih merupakan turunan INDEX lama.

Pengguna sudah menjalankan `rebuildMantulAllIndexesVerified()`, tetapi eksekusi timeout saat fase `P2_INIT` di dalam `mantulBootstrapNewSheet_()`. Pada source branch yang diperiksa, baris Code.gs 837 adalah `sheet.clearContents()`; jadi titik timeout yang diketahui adalah proses clear/initialisasi staging sheet, bukan bukti bahwa `insertSheet()` yang gagal. Belum diketahui apakah sheet staging sudah ada sebelumnya atau baru dibuat pada percobaan tersebut. Status terakhir yang dilaporkan:

```json
{
  "status": "IN_PROGRESS",
  "phase": "P2_INIT",
  "offset": 0,
  "sourceRows": 131066,
  "chunkCount": 0,
  "packedRows": 0,
  "triggerCount": 0,
  "lastError": "Spreadsheet service timed out in mantulBootstrapNewSheet_"
}
```

Implikasi:
- Belum ada batch P2 yang selesai; jangan menganggap bootstrap berjalan normal.
- Checkpoint dan kemungkinan staging sheet dipertahankan untuk diagnosis.
- Trigger count terakhir 0; tidak ada bukti auto-resume terjadwal.
- **Jangan jalankan rebuild baru, jangan jalankan importer, jangan hapus staging/checkpoint, dan jangan jalankan `mantulContinueDashboardBuild()` dulu.**
- Langkah pertama sesi berikutnya adalah pemeriksaan read-only terhadap checkpoint, nama staging sheets, ukuran grid dan isi staging, serta fungsi `mantulBootstrapNewSheet_`. Fokus awal: mengapa `sheet.clearContents()` timeout (misalnya staging sheet yang sudah besar atau masalah layanan Spreadsheet); jangan menyimpulkan penyebab sebelum metadata sheet diperiksa. Setelah penyebab timeout dipastikan, susun prosedur recovery yang mempertahankan data live.

## Urutan kerja berikutnya

1. **Recovery bootstrap:** inspeksi checkpoint dan sheet staging secara read-only; pastikan penyebab timeout. Jangan mengulang rebuild sebelum ada recovery plan.
2. **Rekonsiliasi sumber 30 Nov:** selesaikan DB BAC; GMP LGS/LSE tanggal 28 Nov; validasi key dan nilai per distributor. EPM Daily, DB MBO, dan GMP BAC dapat dilanjutkan ke validasi key final.
3. **Kontrak import:** tetapkan field VAL, QTY, SKU, customer code, sales type, kode salur, subdist, PIC/team/salesman, aturan retur/negatif, dedupe key, serta perlakuan OTHERSB.
4. **P1_FACT:** tetapkan cara update P1_FACT yang mempertahankan TARGET dan BE manual. Jangan rebuild Page 1 dari RAW.
5. **Source-aware importer:** buat parser terpisah DB/GMP/EPM dan Stock, preview per subdist-periode, validasi, approval, archive, registry, log, backup dan rollback. Import harus mengganti partisi subdist-periode, bukan bulan global.
6. **Publikasi RAW:** tulis A:Y saja dan pertahankan Z:AC/helper. Verifikasi jumlah baris, VAL, CARTON, periode dan sampel transaksi.
7. **Refresh read models:** setelah RAW final, jalankan bootstrap terverifikasi untuk INDEX + P2 FACT + P34 FACT; tunggu COMPLETE, lalu audit sync dan uji Page 2–4. Page 1 tetap tidak disentuh.
8. **Bersih-bersih fungsi:** ikuti `SCRIPT_FUNCTION_CLEANUP_AUDIT.md`. Hapus hanya fungsi legacy yang sudah dipastikan tidak dipanggil dari UI, trigger, atau integrasi luar. Jangan menghapus diagnostic manual yang masih berguna.
9. **Push/deploy:** setelah source diuji, jalankan Actions untuk push. Pemilik Apps Script tetap harus memilih versi baru di Manage deployments dan menguji Web App.

## Batasan sesi audit

Sesi ini memeriksa ZIP unggahan dan repository GitHub. Tidak tersedia konektor untuk membaca/menulis Google Sheets live atau menjalankan Apps Script di spreadsheet. Tidak ada perubahan data live, import, rebuild, atau deployment yang dilakukan.

---

# Mantul Dashboard — Handoff / Status Kerja

Terakhir diperbarui: 30 November 2026
Repository: https://github.com/Reriolov4/Mantul-Dashboard
Branch kerja tunggal: `perf/page2-single-pass`
PR: https://github.com/Reriolov4/Mantul-Dashboard/pull/1

## Sumber data dan kontrak yang sudah dipastikan
- Spreadsheet aktif: `1I8gESqZUkgpn-9yvQpWOmTFGWkW-3E06SG94a7UiZjI`.
- `RAW_DATA_SALES` adalah sumber transaksi, tepat 25 kolom A:Y.
- Workbook yang diperiksa berisi sekitar 130 ribu baris `RAW_DATA_SALES`; `P1_FACT` sekitar 14.7 ribu baris.
- Header A:Y didefinisikan di `Config.gs` / `RAW_SALES_HEADERS`. Jangan memakai schema 26/27 kolom dari cabang lama.
- `P1_FACT` dan seluruh logika Page 1 harus dipertahankan, tidak diubah dalam migrasi Page 2–4.
- `P2_EVENT_INDEX` adalah snapshot A:Y tervalidasi. Refresh kini menggunakan append-only incremental: bila hanya ada baris baru di bawah, hanya baris baru yang disalin dan diverifikasi; bila index tidak valid atau sumber menyusut, fallback ke full rebuild. Asumsi: histori lama tidak diedit. Ini belum menggantikan kebutuhan aggregate fact untuk mempercepat filter/Apply.

## Aturan bisnis yang wajib dipertahankan
### Page 3
- Mode SOO: hanya `SALES_TYPE = SOO`; entitas berasal dari `SUBDIST`.
- Mode SO: `SALES_TYPE = Semua`; entitas berasal dari `SUB_DIST`; kosong dan `0` dikecualikan.
- Mapping khusus SO: `AP. GEUBRINA RIZKI` → EPM LSE; `PT RESTU INDO MEDICA` → EPM BAC.
- Tujuh entitas: EPM BAC, EPM LSE, GMP BAC, GMP LSE, GMP LGS, DB MBO, DB BAC.
### Page 2
- AO/EC mengikuti definisi bisnis terakhir yang disepakati dan wajib diuji terhadap angka pembanding pengguna sebelum mengganti formula.
- Klasifikasi Motoris/Canvaser harus memakai tabel `MAPPING TEAM`; jangan mengganti dengan tebakan dari nama.
### Page 4
- Dataset SOO dan master SKU; filter tahun, bulan, customer, dan entitas/SUBDIST harus benar-benar memengaruhi agregasi.

## Yang sudah dikerjakan
- Page 2: ditambahkan `buildPage2OutletFact()` untuk membangun `P2_OUTLET_FACT` dari `P2_EVENT_INDEX`. Grain menggabungkan baris yang identik pada tanggal/outlet/dimensi filter, menjumlahkan VAL, dan menyimpan SOURCE ROWS; builder memvalidasi source row count dan total VAL sebelum publish. Page 2 otomatis membaca fact jika status/source row count/header cocok, fallback ke event index bila fact belum tersedia.
- Page 2: identitas AO/EC pada agregator diarahkan ke `SUBDIST + CUSTOMER_CODE` yang valid (blank, `OTHERSB`, `#VALUE!`, `0` dikecualikan); EC menambahkan tanggal. Baris tanpa kode valid atau tanpa SUBDIST tetap dapat berkontribusi pada nilai penjualan, tetapi tidak pada AO/EC. Set AO/EC hanya menerima key yang valid (tidak menyisipkan key kosong). Perubahan definisi ini wajib diuji dengan angka kontrol sebelum dianggap final.
- `Code.gs`: `refreshMantulDashboard()` kini memanggil `refreshMantulReadIndexIncremental_()`. Refresh tanpa perubahan melewati penyalinan; penambahan data menyalin batch baru saja dan memvalidasi row count, 25 kolom, serta total VAL; kondisi index tidak valid fallback ke full rebuild.
- Commit sebelumnya: `65437f0b93049212fdf4ab256d9908b4623a8249` — routing Page 2–4 ke read index A:Y yang tervalidasi.
- Commit: `5aeec398a3685474a8bb084ea125b11875d25470` — perbaikan backend Page 4 agar filter year/month diterapkan pada perhitungan.
- Pada sesi ini, Page 4 UI ditambah kontrol tahun dan bulan yang mengirim pilihan tersebut ke backend.
- Workflow GitHub diubah menjadi hanya `clasp push --force`. Ia tidak lagi menjalankan `clasp deploy`; pengelolaan versi/deployment Web App dilakukan pemilik Apps Script.
- Workflow tetap memerlukan GitHub Secrets `CLASP_CREDENTIALS` dan `SCRIPT_ID`. Jika keduanya valid, push ke branch aktif mengunggah source ke Apps Script. Keberhasilan harus diverifikasi pada Actions run terbaru dan project Apps Script yang benar.


- Koreksi pasca-audit Page 2: daily AO/EC kini hanya membuat bucket saat tanggal valid dan hanya menambahkan EC key yang tidak kosong. Ini mencegah tanggal kosong dihitung sebagai satu EC pada agregasi harian.
- Verifikasi GitHub Actions commit `8eeed68b6b5eb2f256196d8733876e87bd432bd5`: run `45848042791` selesai `success`, termasuk step `Push source to Apps Script`. Workflow hanya `clasp push --force`, bukan `clasp deploy`. Pastikan secret `SCRIPT_ID` menunjuk project `MANTUL DASHBOARD V2`; workflow membangkitkan `.clasp.json` dari secret itu.

## Yang belum dikerjakan / langkah berikut
1. Jalankan `buildPage2OutletFact()` sekali dari Apps Script setelah source push dan `P2_EVENT_INDEX` siap; periksa log hasil `sourceRows`, `factRows`, `compressedRows`, `sourceValue`, `factValue`. Builder Page 2 saat ini satu kali jalan dan belum resumable; jika melewati batas runtime, pecah menjadi chunk/resumable sebelum pemakaian rutin.
2. Bandingkan AO/EC Page 2 dengan angka kontrol pengguna, terutama Jan–Mar AO (1121/1065/1050), AO total 3566, dan EC total valid customer code yang sebelumnya dibahas. Jangan lanjutkan optimasi KPI sebelum angka cocok. Jangan port builder dari `rebuild/database-v2` secara mentah: implementasi cabang tersebut mengasumsikan 27 kolom dan pemetaan kolom yang berbeda.
2. Rancang grain agregasi yang mempertahankan dimensi filter dan definisi AO/EC. Validasi total VAL/CARTON, jumlah source rows, serta hasil AO/EC terhadap angka kontrol.
3. Ubah Page 2 agar membaca aggregate/read model yang tepat, bukan memindai seluruh snapshot berulang kali.
4. Ubah Page 3 agar initial load dan Apply memakai fact terbangun; jangan membaca ulang 130 ribu event dan membangun metadata pada setiap klik.
5. Ubah Page 4 agar menggunakan fact SKU teragregasi; hindari pembacaan ulang seluruh event dan master SKU setiap Apply.
6. Implementasikan refresh incremental untuk baris baru yang ditambahkan di bawah data lama; sediakan full rebuild terkontrol untuk koreksi histori.
7. Uji halaman 2, 3 (SOO dan SO), dan 4; pastikan Page 1 tidak berubah.
8. Setelah source berhasil di-push, pemilik Apps Script melakukan Manage deployments / memilih versi baru sendiri.

## Catatan deployment
Push source ke Apps Script bukan berarti Web App live otomatis memakai versi baru. Workflow sekarang hanya mengunggah source. Pemilik project mengatur deployment/version dari Apps Script. Jangan mengklaim dashboard live telah diperbarui sebelum pemilik menyelesaikan langkah itu dan melakukan uji halaman.


## 26 Nov 2026 — RAW_DATA_SALES extra columns compatibility
- `RAW_DATA_SALES` runtime reported `getLastColumn() = 29` although the dashboard schema is A:Y (25 fields).
- `Code.gs` validation now requires at least 25 columns and reads/copies only A:Y; columns Z onward are ignored and never overwritten by the read-index refresh.
- Header validation remains limited to A:Y. This protects helper/formula columns Z:AC while keeping the dashboard's 25-column schema.
- Next: confirm the GitHub Actions `Push source to Apps Script` step succeeds, then run `refreshMantulDashboard()` and verify `P2_EVENT_INDEX` status COMPLETE before running `buildPage2OutletFact()`.


## 26 Nov 2026 — Page 2 fact built; shared Page 3/4 fact implementation
- User executed `buildPage2OutletFact()`: COMPLETE; sourceRows 130,367; factRows 90,872; compressedRows 39,495; sourceValue 81,777,256,858.05042; factValue 81,777,256,858.05019; validated true. Tiny floating-point delta is within validation tolerance.
- Added shared `P34_EVENT_FACT` materialized read model with dimensions needed by Page 3 (SOO/SO, SUBDIST/SUB_DIST mappings, customer, date, PIC, brand, subbrand, category) and Page 4 (SKU, SBU, carton/value). It groups exact same dimension rows and stores SOURCE ROWS.
- Page 3/4 readers prefer P34_EVENT_FACT only when its completion properties, spreadsheet ID, source row count, written count and header all match the current P2_EVENT_INDEX. Otherwise they safely fall back to P2_EVENT_INDEX.
- Added `buildPage34EventFact()` full rebuild. It validates source row count, VAL and CARTON before publishing. It is not incremental/resumable yet.
- Next: run Actions push; after source push succeeds, run `buildPage34EventFact()` once in Apps Script. Then test Page 3 SOO, Page 3 SO (including AP. GEUBRINA RIZKI → EPM LSE and PT RESTU INDO MEDICA → EPM BAC), and Page 4 filters. Compare outputs with existing results. Page 1/P1_FACT untouched.
- Page 2 AO/EC must still be checked against control values: Jan–Mar AO 1121/1065/1050; AO total 3566; EC valid-code control 19,328 (19,339 only if OTHERSB is included). Do not change KPI formulas before this reconciliation.
- After appending new source rows, P34 fact becomes stale by row-count mismatch and readers fall back safely to P2_EVENT_INDEX until the fact is rebuilt. Incremental P34 refresh remains future work.


## 26 Nov 2026 — Correct Page 2 fact column K mapping
- User identified that column K in `P2_OUTLET_FACT` was labeled `ACCOUNT NAME`, but the required field is `SALESMAN`.
- Root cause: Page2 raw reader populated fact position 11 (zero-based index 10) with a duplicate of CUSTOMER NAME instead of reading the actual `SALESMAN` field from `RAW_DATA_SALES` column S.
- Corrected `PAGE2_FACT_HEADERS_` column K to `SALESMAN`; raw reader now locates the `SALESMAN` header and reads that source field. Existing Page2 consumers already interpret index 10 as salesperson for the salesman picker, so the correction aligns stored data with intended semantics.
- Important: Existing `P2_OUTLET_FACT` is stale and still has old K values/header. After source push succeeds, run `buildPage2OutletFact()` again to rebuild and replace it. Do not manually edit the fact sheet. Check that K1 says SALESMAN and sample K values are actual salesperson names. Then verify salesman filter/options and AO/EC totals.


## 27 Nov 2026 — Source audit and Page 3/4 diagnostics
- Confirmed Page 2 runtime source selection: `page2Source_()` prefers validated `P2_OUTLET_FACT`; it falls back to `P2_EVENT_INDEX` if fact status/source ID/source row count/written count/header validation fails. Page 2 does not directly read `RAW_DATA_SALES` during normal dashboard display/filter requests. `RAW_DATA_SALES` is upstream source used by the index refresh/build pipeline. Note: Page 2 still reads the complete selected fact/index into memory on a cache miss; `page2ReadFiltered_()` currently ignores its filters, so selective range/partition reading remains the next major performance task.
- Corrected stale Page 2 and Page 3/4 service comments that incorrectly claimed direct `RAW_DATA_SALES` reads. Page 2 fallback/read-model comments now reflect `P2_OUTLET_FACT` / `P2_EVENT_INDEX`.
- Page 3 and Page 4 now return split server diagnostics: `readMs`, `metaMs`, `aggregateMs`, `totalMs`, source name and source row count. Their browser status lines display server breakdown and client response duration on initial load / Apply.
- Page 3 and Page 4 loading status now names `P34_EVENT_FACT` rather than `RAW_DATA_SALES`. Existing `aria-busy` toggles are retained; visual overlay behavior still needs browser verification against CSS.
- No data model, KPI formula, mapping rule, or Page 1 / `P1_FACT` logic was changed. No fact rebuild is required for these diagnostics-only changes.
- Next: verify Actions push, then user manages Apps Script deployment. Test Page 3 SOO, Page 3 SO, and Page 4 filters; capture the new read/meta/aggregate timings. After timings, implement compact page-specific read models or partitioned reads to stop rescanning the entire `P34_EVENT_FACT` on every Apply. For Page 2, design a filter-aware index/range strategy while preserving outlet/date grain and AO/EC definitions. Do not claim sub-3-second performance until measured.

- Source push verification: commit `7f6791e7d7b8f73e9fe592417912d30eac898139` triggered Actions run `45865170823`; job `deploy` completed `success`, including `Push source to Apps Script`. This confirms source upload only; Web App deployment/version remains owner-managed.


## 27 Nov 2026 — Navigation and Page 3/4 click regression
- User test: Page 2 first load 3.314s; filter GMP LSE 15.0s (server 12.960s, read 10.203s, aggregate 153ms); adding Komix Herbal 23.1s (server 21.407s, read 18.995s, aggregate 234ms). Read time dominates; aggregation is not the bottleneck. Next optimization must target selective/partitioned reads and avoid full fact scans on each filter. Do not change KPI formulas to chase this timing.
- Root cause of Page 3 and Page 4 navigation buttons being inert: the initial-load success-handler status text in both `Page3Scripts.html` and `Page4Scripts.html` was missing the closing quote before the callback close (`...+' ms)}`). This is a JavaScript syntax error, so each entire script block fails to parse and functions `page3Show` / `page4Show` are never registered. Corrected both callback strings to close before `}`).
- Navigation jump root cause: `mantulShowPage_()` called `window.scrollTo(0,0)` on every page switch. Since the global banner/header is above the sticky nav, this jumped back to the top and made the nav appear below the banner. Removed forced scroll reset; current scroll position is preserved, allowing the sticky navigation to remain pinned at the top when the user has already scrolled there.
- Updated Page 2 initial loading status text to identify `P2_OUTLET_FACT` rather than imply a direct `RAW_DATA_SALES` read.
- No Page 1/P1_FACT business logic or Page 2 KPI formulas changed.
- Next: confirm source push succeeds, then user publishes via Apps Script Manage deployments. Test clicking Page 3 and Page 4 from the sticky nav; verify navigation remains pinned when switching from a scrolled position. Re-run Page 2 timing tests. After confirmation, implement filter-aware read model/partition strategy to reduce the 10–19s read stage. Do not rebuild existing facts for this UI/script syntax fix.


## 27 Nov 2026 — Page 2–4 follow-up: loading, filters, navigation
- User timing sample: Page 2 initial 2.885s; Komix Herbal filter server 9.418s (read 7.139s, aggregate 231ms); adding GMP LSE server 13.170s (read 11.071s, aggregate 239ms). Page 3 initial server 12.706s (read 12.418s); Komix Herbal server 17.996s (read 17.408s); month filter server 41.058s (read 39.953s). Page 4 initial server 41.609s (read 41.105s); month filter server 25.164s (read 24.814s). The read stage dominates; aggregate times remain very small.
- Added Page 3 and Page 4 blur/loading overlays matching Page 2's loading treatment. Busy callbacks now update their own loading message.
- Standardized Page 3 and Page 4 multi-select behavior: Select All/Reset/Apply, outside-click dismissal, a single scrollable checklist inside a non-scrolling dropdown, and explicit `display:none!important` for search-hidden items.
- Page 4 now exposes Month, Date, PIC, Brand, Subbrand, Category, Customer and SUBDIST filters in addition to Year. Its metadata and aggregation apply each selected dimension; SKU/value/carton aggregation definitions remain unchanged.
- Navigation reserves enough main-content height when switching to a shorter Page 3/4 so the browser does not clamp scroll position and reveal the banner above the sticky navigation. Page 1 removes this temporary minimum height.
- Page 1/P1_FACT calculations and business logic were not changed. No fact rebuild is required for these UI/filter changes.
- Performance work remains: Page 2/3/4 still read substantial fact ranges on cache misses. Next inspect selective-column reads and then design page-specific materialized/partitioned read models. Preserve outlet/date grain and AO/EC rules; validate totals before changing any data model. Test all Page 3/4 filters, search match/no-match, outside-click dismissal, one-scroll dropdown, loading blur and sticky navigation while scrolled.

## 27 Nov 2026 — Repair CSS leak and refresh after RAW_DATA append- User reported raw Page 3/4 CSS declarations rendered as visible text above the banner. Root cause: the appended Page 3/4 CSS rules were placed after the closing `</style>` of `Styles.html`. Wrapped that entire block in a dedicated `<style id="mantul-page34-filter-loading">` element.
- User appended new sales rows through 26 Nov to `RAW_DATA_SALES`; previous verified read index/facts represented data through 25 Nov. The incremental refresh function `refreshMantulDashboard()` calls `refreshMantulReadIndexIncremental_()`: it appends only rows after the last indexed source row, validates row count and VAL, and falls back to full index build if the index metadata is invalid or source shrank.
- After running `refreshMantulDashboard()`, rebuild dependent facts so all pages reflect the new source row count: `buildPage2OutletFact()` and `buildPage34EventFact()`. Do not run Page 1/P1_FACT builders. Verify the index refresh reports `APPENDED` (or `UNCHANGED` if there truly are no new rows) with `validated:true`; verify both fact builders report `COMPLETE` and `validated:true`.
- Until the index is refreshed, Page 2 intentionally errors when no ready `P2_EVENT_INDEX` exists; after index refresh but before Page 2 fact rebuild, Page 2 can fall back to the raw event index, but will be slower. Page 3/4 likewise need their shared P34 fact rebuilt to reflect the new source.
- Current update procedure for appended source rows: (1) append rows in RAW_DATA_SALES A:Y; (2) run `refreshMantulDashboard()`; (3) run `buildPage2OutletFact()`; (4) run `buildPage34EventFact()`; (5) validate row counts and source/fact totals. Page 1 and P1_FACT are explicitly out of scope.


## 27 Nov 2026 — Incremental materialized fact refresh implementation
- Added range-aware readers: `page2Read_(sheet, startRow, requestedRows)` and `page34ReadRawIndex_(startRow, requestedRows)`. Full rebuild callers retain the default full-range behavior; incremental callers read only appended index rows.
- Added `refreshPage2OutletFactIncremental_()` and `refreshPage34EventFactIncremental_()`. When the existing fact metadata, source spreadsheet ID, headers, and written row count are valid, each function reads only rows appended after its prior source-row watermark, aggregates the new batch at the existing fact grain, appends it, reads it back, and validates source-row count plus VAL (and CARTON for P34) before advancing metadata.
- Fact readers are marked `BUILDING` during the append window, so concurrent dashboard requests safely fall back to `P2_EVENT_INDEX`. Failed appends clear the partial appended range and restore the prior COMPLETE status. If the old fact is missing/invalid or has no valid watermark, the incremental helper returns `NEEDS_FULL_BUILD`; it does not guess or overwrite the existing fact.
- `refreshMantulDashboard()` now runs the index refresh first, then attempts the Page 2 and Page 3/4 fact incremental refreshes. Its log result includes `materializedFacts`. Page 1 and `P1_FACT` remain untouched. A fact refresh error is logged and reported separately; the verified event index remains the safe fallback.
- Fact rows with identical dimensions may exist in separate append batches. This is intentional and safe for current consumers: VAL/CARTON/source-row counts are additive, while AO/EC identity calculations use distinct Sets. This trades some cross-batch compression for avoiding a historical full scan on every append. A controlled full rebuild can compact the fact later.
- Current implementation commits on `perf/page2-single-pass`: Page2Service.gs `73885f95146f34a04573e3257fccad84621599fa`; Page3Service.gs `8f3ad35132868eb947e8ab87b39f98e850a1f553`; Code.gs `b7627da170003124abba40da8d8fe1dfffe6fb80`.
- JavaScript syntax parsing passed for all three changed files. GitHub Actions run `45938132250` completed its `Push source to Apps Script` step successfully (workflow run was still finalizing at the time of this note). This is a source push only; do not run Manage deployments from automation.
- Next validation: in Apps Script run `refreshMantulDashboard()` once after this push. Confirm `readIndex.status` is `UNCHANGED` and inspect `materializedFacts.page2/page34`. Expected for previously built valid facts: `UNCHANGED` if already current or `APPENDED` for the 256 new source rows. If a fact reports `NEEDS_FULL_BUILD`, run its existing full builder exactly once (`buildPage2OutletFact()` or `buildPage34EventFact()`) then rerun refresh to verify `UNCHANGED`. Never run a Page 1/P1_FACT builder.
- After facts validate, capture Page 2–4 readMs and totalMs. Current read-model implementation still reads all fact rows into memory on cache miss; next performance milestone is partitioning/column-selective reads and caching, without changing KPI formulas or business mappings.


## 27 Nov 2026 — Audit sinkronisasi sumber dan koreksi data historis
- User mengonfirmasi nilai November 2026 yang benar di `RAW_DATA_SALES` adalah Rp1.988.904.755, sedangkan Page 2/3/4 masih menunjukkan Rp1.894.400.132 dan data turunan tampak berhenti di tanggal 25.
- Audit kode menemukan akar risiko yang belum ditangani: `refreshMantulReadIndexIncremental_()` hanya membandingkan `getLastRow()`. Jika nilai/baris historis berubah tetapi jumlah baris tidak berubah, fungsi langsung mengembalikan `UNCHANGED`; ia tidak membandingkan isi A:Y atau revisi file. `mantulGetReadyReadIndex_()`, `page2Source_()`, dan `page34FactReady_()` juga memvalidasi row count/header/properties, bukan kesamaan konten sumber. Karena itu fact dapat tetap dinilai COMPLETE meskipun sumber historis telah berubah.
- `validateMantulDashboardSources()` hanya validasi read-only: spreadsheet ID, keberadaan sheet, row count, header. Ia tidak menyinkronkan data.
- `buildMantulReadIndex()` adalah full rebuild snapshot index A:Y secara staging dan mengganti `P2_EVENT_INDEX`; ia bukan fungsi refresh ringan. Menjalankannya saja juga tidak otomatis memperbarui fact, karena refresh fact incremental hanya membandingkan jumlah source rows dan dapat mengembalikan UNCHANGED.
- Tidak ditemukan fungsi instalasi trigger otomatis (`newTrigger`, `onEdit`, `onChange`, `timeBased`) pada source branch. Jadi `refreshMantulDashboard()` tidak dijalankan otomatis oleh kode saat ini; ia harus dipanggil manual atau melalui trigger yang dipasang terpisah.
- Ditambahkan `auditMantulDashboardSync()` di `Code.gs` (commit `8538b14`). Fungsi ini READ-ONLY: membandingkan jumlah baris fisik, jumlah source rows, total VAL, tanggal transaksi terakhir, dan total VAL per bulan untuk RAW_DATA_SALES, P2_EVENT_INDEX, P2_OUTLET_FACT, P34_EVENT_FACT; juga melaporkan Script Properties, revisi file, dan trigger terpasang. Fokus khusus November 2026.
- Belum ada data sheet yang dibangun ulang atau ditulis oleh audit. Jangan jalankan `buildMantulReadIndex()`, `buildPage2OutletFact()`, atau `buildPage34EventFact()` sebelum hasil audit diperiksa.
- Langkah berikut: tunggu GitHub Actions push source sukses; pemilik Apps Script melakukan Manage deployments; jalankan `auditMantulDashboardSync()` dari Apps Script dan kirim seluruh log JSON. Berdasarkan hasilnya tentukan jalur sinkronisasi yang aman: append-only jika memang ada baris baru, atau update/rekonsiliasi historis jika konten lama berubah. Setelah index tersinkron, fact harus diberi mekanisme revision/version yang benar agar tidak dianggap valid hanya karena row count sama.
- Perubahan ini tidak menyentuh Page 1/P1_FACT, rumus KPI, mapping SO/SOO, atau data Google Sheets. Page 4 filter label fix sebelumnya berada di commit yang mendahului audit ini; pastikan Actions run terbaru memuat kedua perubahan.

## 27 Nov 2026 — SO account mapping correction and monthly refresh redesign
- Re-inspected the live branch before editing. RAW_DATA_SALES adapter in Page3Service.gs maps CUSTOMER_NAME to row index 4, SUBDIST to index 5, and SUB_DIST to index 17.
- Found a correctness bug in page34Entity_(): the SO mapping compared AP. GEUBRINA RIZKI / PT RESTU INDO MEDICA against row index 17 (SUB_DIST) instead of row index 4 (CUSTOMER_NAME). Therefore the two special account overrides could never fire as intended.
- Fixed the order of SO entity resolution: normalize CUSTOMER_NAME and apply the two account overrides first; otherwise read SUB_DIST, reject blank/0, and accept only the seven approved entities. SOO continues to use SUBDIST exclusively. The SO mode remains SALES_TYPE = Semua (no SALES_TYPE exclusion); SOO remains SALES_TYPE = SOO.
- Page 4 calls the shared entity helper in SOO mode, so its existing SUBDIST behavior is unchanged.
- Page 1 and P1_FACT were not edited. RAW_DATA_SALES was not edited.
- Commit: 03f1872b80c78ca215d51e8a0522835af88a8bd2 — Fix Page 3 SO account-to-distributor mapping.
- Important remaining architecture gap: current index and fact incremental refreshes are still append-only and can falsely return UNCHANGED when the current-month block is overwritten without changing row count. Monthly-partition replacement is NOT implemented yet. Do not describe the current append functions as compatible with overwrite-in-place updates.
- Next implementation phase must add an active-period fingerprint (YEAR + MONTH + A:Y content) and replace the tail month partition in P2_EVENT_INDEX; then replace the corresponding tail partitions in P2_OUTLET_FACT and P34_EVENT_FACT, validating source-row count, VAL, CARTON, and fact partition boundaries before setting COMPLETE. If the fact partition order/boundaries cannot be proven, invalidate that fact and require a controlled full rebuild rather than marking it ready.
- Before implementing the monthly partition writer, confirm that the RAW_DATA source tail is one contiguous YEAR/MONTH block and that existing materialized fact rows are month-partition ordered. Add a one-time migration/rebuild path for existing facts if their month partitions cannot be verified.

## 27 Nov 2026 — Monthly tail sync implementation (phase 1)
- Code.gs now routes refreshMantulDashboard() through refreshMantulReadIndexMonthly_(). The helper identifies the contiguous final YEAR/MONTH partition in RAW_DATA_SALES A:Y and fingerprints only that tail partition with SHA-256. It does not scan all 130k rows on a normal unchanged-month check.
- On first use or when partition metadata cannot be trusted, it falls back to buildMantulReadIndex() full staged rebuild, then stores tail period/start/hash/VAL metadata. Same-period overwrite replaces the INDEX tail; a new period is appended only when its first row is exactly after the existing INDEX. Unprovable boundaries throw rather than guessing.
- After INDEX returns UPDATED or REBUILT, refreshMantulDashboard() invalidates both fact readiness statuses and rebuilds P2_OUTLET_FACT and P34_EVENT_FACT from the verified index. This is deliberately a correctness-first transitional implementation: the INDEX refresh is monthly, but FACT refresh is currently a full rebuild after a changed month. True per-month FACT partition replacement is still the next performance task and is not claimed complete.
- Refresh orchestration no longer reports COMPLETE if either fact rebuild fails or does not validate. Existing unchanged facts may retain UNCHANGED status when readiness checks pass.
- The monthly helper reads only the final contiguous month for its fingerprint; historical corrections outside that tail are not detected automatically. Run a controlled full rebuild after a historical correction or master-name change. Page 1/P1_FACT remain untouched.
- Commits in this phase: 1102c760 (monthly tail sync + fact validation orchestration), 250da242 (unchanged validation), 590e884 (avoid nested ScriptLock during first-build fallback).
- Operational caution: the new tail metadata is initialized on the first refresh by a full staged index rebuild. Do not expect the first run after this code lands to be a tail-only refresh. Subsequent unchanged checks are tail-only.
- Next tasks: add month-partition replacement to both FACT builders (verify their rows are contiguous by YEAR/MONTH before mutation; otherwise force one full build), then add filter-aware fact reads/cache for Page 2–4. Validate SO/SOO values separately from unfiltered RAW totals.
- Follow-up safety commit: 3eafb0b25b531e8eddcca05a3198e91bedface07 adds serialization around monthly INDEX writes and releases the lock before invoking the full-build fallback (which acquires its own lock).


## 27 Nov 2026 — Resumable first-time bootstrap (execution-limit fix)
- Replaced the unsafe first-time one-shot path in `refreshMantulDashboard()` with a resumable bootstrap coordinator in `Code.gs`. It is activated when the read index or either Page 2–4 fact is missing, stale, or has invalid headers; it also resumes an existing checkpoint.
- Bootstrap phases: `INDEX_INIT/COPY/VERIFY` → `P2_INIT/BUILD/PACK/VERIFY` → `P34_INIT/BUILD/PACK/VERIFY` → `FINALIZE`.
- Every source read is bounded to 2,500 rows (verification batches 5,000). Progress and totals are persisted in Script Properties after each batch. INDEX is copied into `P2_EVENT_INDEX_BUILD`; fact outputs are grouped per source batch into deterministic staging slots, then packed into contiguous publish sheets. Deterministic slots make a retried batch overwrite its own output instead of duplicating rows after an interrupted execution.
- Fact build remains additive-safe at the current consumer grain: rows that match across separate chunks can remain as separate fact rows; Page 2 AO/EC still use distinct identity sets, and Page 3/4 sums VAL/CARTON. Validation checks source-row count and VAL for Page 2, and source-row count, VAL, and CARTON for Page 3/4.
- Published INDEX/FACT sheets are not replaced until their staging output has passed validation. Old published sheets are renamed to a temporary backup during publication and restored if publication fails. Page 1/`P1_FACT`, RAW source data, business mapping rules, and KPI definitions are not edited.
- A one-minute time-driven trigger named `mantulContinueDashboardBuild_` continues batches automatically. `refreshMantulDashboard()` starts/resumes and performs work for up to ~3.5 minutes per invocation; `mantulContinueDashboardBuild()` is a manual resume entry point, and `getMantulDashboardBuildStatus()` reports phase/progress/error. The trigger removes itself when all phases finish.
- If RAW_DATA_SALES row count changes while a build is running, the pipeline stops rather than mixing source versions. It retains staging/checkpoint state for diagnosis; it does not delete published facts on failure.
- Important: code push/workflow success does not execute the spreadsheet bootstrap. After the user publishes the Apps Script version, run `refreshMantulDashboard()` once. It should return `IN_PROGRESS` while the trigger continues, or `COMPLETE` if all batches finish within that invocation. Do not run `buildMantulReadIndex()`, `buildPage2OutletFact()`, or `buildPage34EventFact()` manually during this process; do not edit/insert rows in INDEX/FACT sheets.
- After completion, run `getMantulDashboardBuildStatus()` (expected `IDLE`) and `auditMantulDashboardSync()`. Check INDEX source rows = RAW rows; Page 2/P34 source row counts = INDEX source rows; compare VAL and CARTON totals. Reconcile SO/SOO dashboard values using their separate filter semantics, not against the unfiltered RAW total.
- This is a code-level implementation only. It has not been executed against the live spreadsheet in this commit. Runtime verification remains required before calling the initialization complete.

- Follow-up guard in `Code.gs`: the bootstrap captures a SHA-256 fingerprint of the active RAW month partition at start and checks it on each continuation, in addition to source spreadsheet ID and last row. If the active month changes during the build, the job stops and preserves its checkpoint/staging output rather than mixing source versions.
- Latest bootstrap code commit: `790cda2ffc5136d2d7c43bca4f051baa51d73227`. GitHub Actions run #380 for the preceding code/docs state completed successfully; the latest guard commit has its own push run to verify. Workflow success confirms source push to Apps Script, not execution of the bootstrap.

## 27 Nov 2026 — Fix foreground full-index fallback
- User runtime log showed `refreshMantulDashboard → refreshMantulReadIndexMonthly_ → buildMantulReadIndex` timing out in the Spreadsheet service.
- Root cause: the routing condition checked only whether the read index was available, not whether both Page 2 and Page 3/4 facts were ready. When the index metadata was COMPLETE but fact readiness was missing, refresh fell through into the monthly synchronizer; missing tail metadata then invoked the one-shot `buildMantulReadIndex()`.
- Fix in `Code.gs` commit `486910bf27d526be71bf554c359408e68c835e8c`: route using `mantulBootstrapRequired_()` (which checks both fact tables and their headers) before monthly synchronization. Remove the monthly synchronizer's one-shot full rebuild fallback. If only tail metadata is missing, seed it only after the existing INDEX and RAW final-month fingerprints match. Otherwise fail safely and require the resumable bootstrap.
- This prevents the reported execution path from calling a full INDEX rebuild in one foreground execution. The user should not retry refresh until this commit is pushed and the new Apps Script version is active.
- Runtime execution against the live spreadsheet is still pending. Never manually rebuild INDEX or FACT while this is being initialized.


## 27 Nov 2026 — Read-only RAW vs INDEX parity audit
- Added public Apps Script function `auditMantulRawIndexParity()` in `Code.gs`.
- The function compares `RAW_DATA_SALES` and `P2_EVENT_INDEX` row-by-row across all 25 columns A:Y, in bounded batches of 2,500 rows. It reports differing row/cell counts, first 30 cell-level differences, counts of differing cells by column, header differences, unpaired rows, and per-month row/value totals.
- The audit is strictly READ-ONLY: it does not write to sheets, Script Properties, cache, triggers, or source data. It reads filtered/hidden rows too because Apps Script `getValues()` is not restricted by the visible filter state.
- This closes the diagnostic gap where equal `getLastRow()` values were treated as evidence of equal contents. Equal physical row counts are not sufficient to certify INDEX parity.
- Commit: f78cc1261f3c724f5120244ba15c4bcaa6920fc9 — Add read-only RAW and index row parity audit.
- Next: verify the GitHub Actions source-push workflow completes successfully. After the owner activates the source version in Apps Script, run only `auditMantulRawIndexParity()` and send the full `MANTUL RAW-INDEX PARITY AUDIT READ-ONLY` log. Do not run refresh/bootstrap/rebuild until the discrepancy report has been reviewed.
- Page 1 and `P1_FACT` were not changed. No spreadsheet data was modified. Manage deployments remains the owner's responsibility.


## 27 Nov 2026 — Current-month partition refresh and verified recovery
- Reworked `refreshMantulDashboard()` so a previously COMPLETE INDEX/FACT snapshot remains eligible for monthly synchronization even when RAW_DATA_SALES has appended rows. The previous routing called `mantulGetReadyReadIndex_()` too early and could send ordinary appends into a full bootstrap.
- Added `mantulHasMonthlyRefreshBase_()` to validate the published prior snapshot against its own INDEX row count and FACT source watermarks, independently of the newer RAW row count.
- Monthly refresh fingerprints the contiguous final YEAR/MONTH partition in RAW A:Y. Same-month additions/corrections replace only that INDEX tail; a new month appends only the new INDEX partition. INDEX is marked BUILDING during its write so readers do not accept a partial update.
- Added month-tail replacement for `P2_OUTLET_FACT` and `P34_EVENT_FACT`. Only the active month is re-aggregated; earlier fact rows are copied server-side into staging and retained. Staged facts are validated by SOURCE ROWS and VAL, plus CARTON for P34, before publication. If tail metadata/boundaries cannot be proven, the monthly path refuses and falls back to the resumable full FACT bootstrap.
- Full bootstrap now discovers and stores active-month tail boundaries and totals for both FACT sheets. This is the one-time partition metadata initialization.
- Strengthened bootstrap INDEX verification: every cell in A:Y is compared between RAW and staging before the rebuilt INDEX is published; row count and total VAL alone are no longer sufficient.
- Added public recovery function `rebuildMantulAllIndexesVerified()`. Run it once after activating this source when the historical RAW/INDEX parity audit shows mismatches. It forces resumable INDEX → P2 FACT → P34 FACT rebuild from RAW even if old INDEX metadata says COMPLETE. It refuses to start over an active bootstrap. Page 1/`P1_FACT` are untouched.
- Historical edits outside the final contiguous month are not detected by routine monthly refresh. For those, run `rebuildMantulAllIndexesVerified()`; do not expect the active-month fingerprint to detect them.
- Runtime execution against the live spreadsheet has not been performed by this commit. After source push and owner-managed Apps Script activation, run `rebuildMantulAllIndexesVerified()` once to repair the known RAW/INDEX mismatch. Let the time trigger finish; inspect `getMantulDashboardBuildStatus()`, then `auditMantulRawIndexParity()` (expected differentRows=0 and differentCells=0) and `auditMantulDashboardSync()`. Only after that baseline rebuild should routine `refreshMantulDashboard()` be used for month-only updates.
- Code push only; Manage deployments remains the owner's responsibility. Do not manually delete INDEX/FACT or staging sheets.


## 27 Nov 2026 — Bootstrap staging timeout recovery
- User activated commit `57ae20188b29ebd5581cf6530d322e8331d13607` and started `rebuildMantulAllIndexesVerified()`. At 16:00 the run failed in `mantulBootstrapNewSheet_()` at the staging header write (`Code.gs:808`) with a Spreadsheet service timeout. The stack shows the failure occurred during `INDEX_INIT`, before INDEX copy/verification or fact rebuild.
- The forced rebuild had already persisted bootstrap state before continuing. Therefore, do **not** call `rebuildMantulAllIndexesVerified()` again while that state exists. Resume the saved job using `mantulContinueDashboardBuild()`; check `getMantulDashboardBuildStatus()` first.
- Updated `mantulBootstrapNewSheet_()` to be idempotent for reserved staging tabs: reuse an existing staging sheet instead of deleting/recreating it, clear only that staging sheet's contents, write headers, and flush. This addresses the case where `insertSheet()` succeeded but the header write timed out, and avoids repeated delete/insert operations. Published `P2_EVENT_INDEX`, `P2_OUTLET_FACT`, `P34_EVENT_FACT`, `RAW_DATA_SALES`, Page 1 and `P1_FACT` are not passed to this helper and remain untouched.
- Next after this source push and owner-managed Apps Script activation:
  1. Run `getMantulDashboardBuildStatus()`. Expect the saved phase to be `INDEX_INIT` and source rows around the captured rebuild count. If it reports `IDLE`, stop and report the result before starting a new rebuild.
  2. If it reports `IN_PROGRESS`, run `mantulContinueDashboardBuild()` once. The one-minute trigger should be recreated when the continuation succeeds; if it returns `IN_PROGRESS`, let the trigger continue and monitor status.
  3. When status is `COMPLETE`, run `auditMantulRawIndexParity()` (expected `differentRows=0`, `differentCells=0`) and `auditMantulDashboardSync()`.
- Do not manually delete staging sheets or published sheets. Do not edit RAW during the rebuild. Manage deployments remains the owner's responsibility.

## 27 Nov 2026 — Runtime sync audit after bootstrap resume (16:29 WIB)- User ran `mantulContinueDashboardBuild()`, then `getMantulDashboardBuildStatus()`, and `auditMantulDashboardSync()`. The manual continuation showed only “Eksekusi selesai”; Apps Script Executions detail reported “Tidak ada log yang tersedia untuk eksekusi ini”. Do not interpret this as completion: Apps Script does not automatically print a function's returned object in the execution log.
- Read-only sync audit at 16:29:16 WIB returned `ok:true`, `readOnly:true`, elapsed 143,564 ms, but Script Properties still report all three builds as `BUILDING`:
  - INDEX source last row 130,624 / source rows 130,623; builtAt 2026-11-27T03:58:25.210Z.
  - Page 2 FACT source rows 130,623; written rows 91,090; builtAt 2026-11-27T04:11:59.014Z.
  - Page 3/4 FACT source rows 130,623; written rows 125,084; builtAt 2026-11-27T04:12:08.019Z.
- RAW_DATA_SALES: 130,623 rows, total VAL 81,909,708,635.05042, latest date 2026-11-26. P2_EVENT_INDEX: 130,623 rows but total VAL 81,815,204,012.29042 (delta RAW minus INDEX = 94,504,622.76). November 2026 RAW VAL 2,632,503,807; INDEX/P2/P34 reported 2,537,999,184.24 (same 94,504,622.76 delta). This is consistent with the earlier row-level parity audit (5,456 differing rows / 69,856 differing cells), so INDEX is not certified.
- P2_OUTLET_FACT physical rows 91,090 and P34_EVENT_FACT physical rows 125,084 are incomplete relative to 130,623 source rows; both status flags remain BUILDING. Although their VAL totals currently match the partial INDEX total, that is not a successful validation.
- Current conclusion: bootstrap is NOT COMPLETE; do not run ordinary monthly refresh, do not treat dashboard figures as certified, and do not delete/rename staging or published sheets manually. RAW_DATA_SALES and Page 1/P1_FACT remain protected.
- Next diagnostic: get the full JSON return from `getMantulDashboardBuildStatus()` (status, phase, offset, completedSourcePercent, chunkCount, packedRows, triggerCount, lastError). The Run button's “Eksekusi selesai” is not the function return. Add explicit `Logger.log(JSON.stringify(getMantulDashboardBuildStatus()))` in a temporary diagnostic wrapper or use the Apps Script execution result/details to capture the return. In particular inspect `triggerCount` and `lastError` before deciding how to resume.
- Code inspection note to verify before further manual resumes: `mantulContinueDashboardBuild_()` removes the continuation trigger on caught errors; its manual wrapper currently only returns the internal result. Confirm whether a trigger is present and whether continuation recreates it before relying on automatic progress. If no trigger exists and phase is still IN_PROGRESS, resume in bounded controlled runs and capture returned status explicitly; do not restart the force rebuild while a checkpoint exists.
- Once bootstrap truly completes, run `auditMantulRawIndexParity()` (must be differentRows=0 and differentCells=0), then `auditMantulDashboardSync()` (all build statuses COMPLETE, source watermarks and VAL/CARTON validations consistent). Only then resume normal monthly refresh.
- No Apps Script deployment was performed by assistant. User retains Manage deployments responsibility.


## 27 Nov 2026 — Resume trigger restoration and explicit execution logs
- Code review confirmed `mantulContinueDashboardBuild_()` removes the one-minute continuation trigger when a batch throws. The public manual wrapper `mantulContinueDashboardBuild()` previously only returned the internal result and did not recreate the trigger. Therefore, after the initial staging timeout removed the trigger, a successful manual continuation could process only one foreground window and leave the remaining checkpoint with no automatic continuation.
- Fixed `mantulContinueDashboardBuild()`: when a saved bootstrap checkpoint exists, it calls `mantulBootstrapEnsureTrigger_()` before continuing; it now writes the returned status JSON to Logger as `MANTUL BOOTSTRAP RESUME RESULT`.
- Fixed `getMantulDashboardBuildStatus()` to write its complete status JSON to Logger as `MANTUL BOOTSTRAP STATUS`, including phase, offset, sourceRows, completedSourcePercent, chunkCount, packedRows, triggerCount and lastError. This addresses the confusing “Eksekusi selesai” with no useful log/visible return.
- Code commit: `4d630899e4385c882cbe16925a9fe7412a5056da` — Restore bootstrap trigger on manual resume and log status. This code change must reach the user's Apps Script project through the repository workflow; user remains responsible for Manage deployments.
- After confirming the source push is successful and the updated source is active in the Apps Script editor, run `getMantulDashboardBuildStatus()` once and send the `MANTUL BOOTSTRAP STATUS` log. If it shows IN_PROGRESS and triggerCount=0, run `mantulContinueDashboardBuild()` once; the patched wrapper recreates the one-minute trigger. If triggerCount=1, let it run and monitor status. Do not restart `rebuildMantulAllIndexesVerified()` while the checkpoint exists.
- If `lastError` is non-empty, stop and inspect it before further resumes. The 16:29 sync audit still showed INDEX/P2/P34 BUILDING and the RAW–INDEX VAL gap of 94,504,622.76; no component is certified until build status is COMPLETE and parity audit reports differentRows=0/differentCells=0.



## 27 Nov 2026 — Bootstrap status at 16:35 WIB (INDEX_COPY 70.8%)
- User ran `getMantulDashboardBuildStatus()` at 16:35:11 WIB. Exact status:
  ```json
  {"ok":true,"status":"IN_PROGRESS","phase":"INDEX_COPY","offset":92500,"sourceRows":130623,"completedSourcePercent":70.8,"chunkCount":0,"packedRows":0,"triggerCount":0,"lastError":"Exception: Waktu layanan Spreadsheet habis saat mengakses dokumen dengan ID 1I8gESqZUkgpn-9yvQpWOmTFGWkW-3E06SG94a7UiZjI.\n    at mantulBootstrapNewSheet_ (Code:808:43)\n    at mantulBootstrapIndexStep_ (Code:879:19)\n    at mantulContinueDashboardBuild_ (Code:1099:9)\n    at rebuildMantulAllIndexesVerified (Code:1153:31)\n    at __GS_INTERNAL_top_function_call__.gs:1:8"}
  ```
- Interpretation: the persisted checkpoint is alive and has advanced to `INDEX_COPY`, offset 92,500 / 130,623 (70.8%). This is not a new rebuild and must not be reset.
- `triggerCount:0` means no automatic continuation trigger currently exists. The status-check function is read-only and does not create one.
- `lastError` is the persisted error property from the earlier `INDEX_INIT` Spreadsheet-service timeout. The current status function reads that property without clearing it; because the checkpoint now says `INDEX_COPY` at offset 92,500, the error text alone is stale and does not prove the latest copy batch failed.
- Current deployed source was checked in the active branch: `mantulContinueDashboardBuild()` first recreates the one-minute trigger whenever a saved checkpoint exists, then calls the internal continuation function and logs `MANTUL BOOTSTRAP RESUME RESULT`. `getMantulDashboardBuildStatus()` logs the full status JSON.
- Next owner action: run `mantulContinueDashboardBuild()` exactly once in the Apps Script editor using the latest source already pushed by Actions #394. Then inspect the execution log for `MANTUL BOOTSTRAP RESUME RESULT`. Do not run `rebuildMantulAllIndexesVerified()` again.
- If the resume result is `IN_PROGRESS` and status shows `triggerCount:1`, let the one-minute trigger continue; monitor later with `getMantulDashboardBuildStatus()`. Do not repeatedly click resume while a trigger exists.
- If the resume throws another Spreadsheet-service timeout, stop and send the full `MANTUL BOOTSTRAP FAILED` log plus a fresh status result. The catch handler removes the trigger on error; do not loop retries or clear staging manually.
- When bootstrap reaches `COMPLETE`, run `auditMantulRawIndexParity()` (require `differentRows=0` and `differentCells=0`) and then `auditMantulDashboardSync()`. Keep dashboard refresh and business-data certification on hold until both audits pass.
- No changes to Apps Script source were needed for this checkpoint. This handoff-only update does not change spreadsheet data, RAW_DATA_SALES, Page 1/`P1_FACT`, or business rules. Manage deployments remains the owner's responsibility.

## 27 Nov 2026 — Bootstrap status at 16:39 WIB (INDEX_VERIFY)
- User reported a temporary browser/server connection loss at 16:37:45 WIB while the bootstrap continuation was being resumed. The disconnect alone did not establish whether the Apps Script server execution had stopped.
- Latest read-only `getMantulDashboardBuildStatus()` log at 16:39:33 WIB:
  ```json
  {"ok":true,"status":"IN_PROGRESS","phase":"INDEX_VERIFY","offset":50000,"sourceRows":130623,"completedSourcePercent":38.3,"chunkCount":0,"packedRows":0,"triggerCount":1,"lastError":"Exception: Waktu layanan Spreadsheet habis saat mengakses dokumen dengan ID 1I8gESqZUkgpn-9yvQpWOmTFGWkW-3E06SG94a7UiZjI.\n    at mantulBootstrapNewSheet_ (Code:808:43)\n    at mantulBootstrapIndexStep_ (Code:879:19)\n    at mantulContinueDashboardBuild_ (Code:1099:9)\n    at rebuildMantulAllIndexesVerified (Code:1153:31)\n    at __GS_INTERNAL_top_function_call__.gs:1:8"}
  ```
- The phase has advanced from the earlier `INDEX_COPY` checkpoint (offset 92,500) to `INDEX_VERIFY`. The verification phase has its own offset counter; offset 50,000 is not a regression to 38.3% of the entire bootstrap. The reported percent is phase/progress metadata and must not be used alone to infer overall completion.
- `triggerCount:1` confirms that the one-minute continuation trigger exists. Leave it running; do not manually call `mantulContinueDashboardBuild()` while the trigger is present, and do not restart `rebuildMantulAllIndexesVerified()`.
- `lastError` still contains the earlier Spreadsheet-service timeout stack from `INDEX_INIT`. Since the current checkpoint is already `INDEX_VERIFY`, treat this as persisted historical error text unless a new failed execution log or status transition confirms a fresh failure. Do not clear checkpoint/properties or staging tabs manually.
- Next: allow the trigger to continue, then call `getMantulDashboardBuildStatus()` once after a reasonable interval. When status is `COMPLETE`, run `auditMantulRawIndexParity()` first (must report `differentRows=0` and `differentCells=0`), then `auditMantulDashboardSync()`. If status remains stuck or a new failure appears, send the complete execution log and latest status before taking further action.
- Until both audits pass, do not run ordinary monthly refresh or certify dashboard figures. Page 1/`P1_FACT`, `RAW_DATA_SALES`, and SO/SOO rules remain protected. User retains Apps Script Manage deployments responsibility.

## 27 Nov 2026 — Bootstrap status at 16:42 WIB (P2_INIT)
- Latest user-provided `getMantulDashboardBuildStatus()` log at 16:42:38 WIB:
  ```json
  {"ok":true,"status":"IN_PROGRESS","phase":"P2_INIT","offset":0,"sourceRows":130623,"completedSourcePercent":0,"chunkCount":0,"packedRows":0,"triggerCount":1,"lastError":"Exception: Waktu layanan Spreadsheet habis saat mengakses dokumen dengan ID 1I8gESqZUkgpn-9yvQpWOmTFGWkW-3E06SG94a7UiZjI.\n    at mantulBootstrapNewSheet_ (Code:808:43)\n    at mantulBootstrapIndexStep_ (Code:879:19)\n    at mantulContinueDashboardBuild_ (Code:1099:9)\n    at rebuildMantulAllIndexesVerified (Code:1153:31)\n    at __GS_INTERNAL_top_function_call__.gs:1:8"}
  ```
- Phase progression: previous checkpoint was `INDEX_VERIFY` at offset 50,000; current checkpoint is `P2_INIT` at offset 0. This confirms the INDEX verification phase has been passed and the resumable bootstrap has moved on to initialize Page 2 FACT staging. Offset resets at each phase; 0 is expected at the start of `P2_INIT`.
- `triggerCount:1`: the one-minute continuation trigger is still installed. Leave it running; do not manually call `mantulContinueDashboardBuild()` or restart `rebuildMantulAllIndexesVerified()` while it is active.
- `lastError` remains the persisted earlier Spreadsheet-service timeout stack from `INDEX_INIT`. The current phase progression to `P2_INIT` does not indicate a new error. Treat it as stale historical error text unless a fresh failed execution log/status confirms otherwise.
- Next: let the trigger proceed through `P2_INIT/P2_BUILD/P2_PACK/P2_VERIFY`, then P34 phases. Check status again after a reasonable interval. Do not run ordinary monthly refresh or dashboard certification during bootstrap.
- When overall status reaches `COMPLETE`, run `auditMantulRawIndexParity()` and require `differentRows=0` and `differentCells=0`; then run `auditMantulDashboardSync()` and confirm INDEX/P2/P34 all COMPLETE with matching source watermarks and VAL/CARTON validations. Do not infer audit success merely from entering P2_INIT.
- No application source or spreadsheet data was changed in this checkpoint. RAW_DATA_SALES, Page 1/`P1_FACT`, and SO/SOO business rules remain protected; Manage deployments remains the user's responsibility.


## 27 Nov 2026 — Page 4 tahap 1: pemisahan SO/SOO dan omzet per Brand/SKU
- Implementasi tahap awal Page 4 dimulai berdasarkan keputusan bahwa harga master SKU dinamis dan tidak dapat dipakai untuk mengonversi seluruh histori transaksi.
- Sumber transaksi tetap `P34_EVENT_FACT` (fallback tervalidasi `P2_EVENT_INDEX` melalui reader yang sudah ada). `CARTON` tidak digunakan untuk kalkulasi Page 4.
- Sheet `SKU` dicocokkan melalui header `SKU` (kolom E); atribut master yang dipakai: `BRAND` (H), `SUB_BRAND` (G), dan `CATEGORY` (J). Kolom `ENTITAS`/O sengaja tidak dipakai. Kolom `UOM`/M dan `HARGA`/N belum dipakai untuk konversi histori karena HARGA berubah per bulan dan harga transaksi historis belum tersedia sebagai referensi yang dapat dipercaya.
- Backend Page 4 kini membangun dataset omzet per SKU untuk dua mode:
  - SO: semua tipe selain SOO; entitas memakai `SUB_DIST`, dengan mapping khusus AP. GEUBRINA RIZKI → EPM LSE dan PT RESTU INDO MEDICA → EPM BAC melalui `page34Entity_(..., 'SO')`; nilai SUB_DIST 0/kosong dan entitas di luar tujuh entitas resmi dikecualikan.
  - SOO: hanya SALES_TYPE=SOO; entitas memakai `SUBDIST` melalui `page34Entity_(..., 'SOO')`.
- UI Page 4 dipisah menjadi tabel SO dan SOO. Brand menjadi baris induk yang dapat expand/collapse untuk menampilkan SKU. Kolom omzet bulanan Jan–Dec, Avg 3M (VAL), Avg 6M (VAL), dan CTR kontribusi ditampilkan. Avg 3M/6M saat ini adalah rata-rata nilai omzet (VAL), bukan kuantitas karton.
- Stock, DOI, BDP, DOI Akhir, Saran PO, dan growth vs LY/LM/L3M sengaja ditampilkan sebagai tanda kosong (—) pada tahap ini. Jangan menganggap nilai kosong sebagai nol atau sebagai hasil kalkulasi.
- Filter tahun, bulan, tanggal, customer, entitas, PIC, Brand, Subbrand, dan Category tetap dikirim ke backend; filter tanggal juga diterapkan pada kedua mode.
- Page 1 dan `P1_FACT` tidak diubah. Tidak ada perubahan pada RAW_DATA_SALES atau isi spreadsheet.
- Commit terkait perubahan Page 4 (berurutan):
  - `2991fdfad7dd46668821e560016f95094e735946` — sesuaikan kunci SKU master ke kolom SKU.
  - `d52160ad3848e8a6a22d8e300882fc2405e92c09` — agregasi nilai penjualan SO dan SOO terpisah.
  - `67c846aabe1bfdc59fbd4e666f79d167edac088a` — abaikan kolom ENTITAS pada master SKU.
  - `94bd99cb75a32a6998ee46b6856455890d96deed` — dua tabel SO/SOO di UI.
  - `0aaedaa70d027a7ce3e8e619529a96997b6571dc` — Brand accordion dan omzet bulanan.
  - `0ff6cd22977a33588db7218113ece0fb65bd0a67` — perbaiki jumlah kolom placeholder.
  - `68bd484d0cd330a8cc31d7f46da75d894b0765eb` — styling baris Brand dan metrik inventory kosong.
  - `9f38890931a4da0ae10486ceb4224de001685b9d` — terapkan filter tanggal.
- **Belum dilakukan:** validasi sintaks/runtime end-to-end di Apps Script, uji nilai SO/SOO terhadap angka kontrol pengguna, dan verifikasi hasil browser. Karena itu jangan menganggap fitur sudah tervalidasi hanya berdasarkan commit.
- Langkah berikut: jalankan pemeriksaan kode/Apps Script untuk memastikan tidak ada error; setelah source push berhasil, pemilik melakukan Manage deployments sendiri; lalu uji SO dan SOO untuk tahun/bulan yang sama, cek mapping dua customer khusus SO, cek eksklusi entitas 0, dan cocokkan total omzet terhadap `P34_EVENT_FACT`. Jangan rebuild FACT kecuali statusnya stale.
- Workflow `.github/workflows/deploy-apps-script.yml` pada branch ini harus tetap hanya menjalankan `clasp push --force`; jangan menjalankan `clasp deploy` dan jangan mengelola deployment Web App. Push source tidak sama dengan deployment live.


### Catatan koreksi implementasi akhir sesi
- Placeholder untuk kolom yang belum tersedia disesuaikan menjadi 8 sel setelah CTR: GRW vs LY, GRW vs LM, GRW vs L3M, Stock, DOI, BDP, DOI Akhir, dan Saran PO.
- Commit koreksi terakhir UI: `d41bd0da64802accf297d4d7950df81de4c1be7b`.
- Semua perubahan dibuat pada branch `perf/page2-single-pass`. Push otomatis workflow dipicu oleh commit ke branch ini; status run terakhir belum dapat diverifikasi melalui konektor pada sesi ini. Periksa Actions untuk run yang commit-nya paling baru sebelum menganggap source sudah masuk ke Apps Script.


## 27 Nov 2026 — Page 4 filter SUBDIST per tabel dan kolom bulan berjalan
- Mengganti judul tabel menjadi **SO SUBDIST** dan **SOO SUBDIST**.
- Menghapus filter global bagian atas untuk SUBDIST, BRAND, SUBBRAND, CUSTOMER NAME, dan BULAN. Filter Tahun, Tanggal, PIC, dan Category tetap tersedia sebagai filter bersama.
- Menambahkan tombol filter SUBDIST terpisah di masing-masing tabel: SO SUBDIST (SEMUA, EPM LSE, EPM BAC) hanya memfilter tabel SO; SOO SUBDIST (SEMUA, GMP BAC, GMP LSE, GMP LGS, DB MBO, DB BAC) hanya memfilter tabel SOO.
- Tahun berjalan menampilkan Januari sampai bulan kalender saat ini; tahun lampau menampilkan Januari–Desember. Kolom bulan mendatang disembunyikan. Agregasi tetap mencakup seluruh bulan kalender dalam rentang tersebut, termasuk bulan tanpa transaksi sebagai nol untuk perhitungan Avg 3M/6M.
- Aturan SO dikoreksi agar mengambil ALL jenis sales; SOO tetap hanya SALES_TYPE=SOO.
- Tidak mengubah RAW_DATA_SALES, FACT/INDEX, Page 1, atau P1_FACT. Belum diuji runtime/browser terhadap spreadsheet live. Workflow branch tetap push source saja; tidak melakukan Manage deployments.

- Source commits untuk perubahan ini: `1056ddfa42fd4e30efbdaff39fd8fdf461fa5111` (markup filter), `46e535fdc5408fa610fe5a9d2f167acc31f55e59` (script filter independen), `d1c32959d34685a71b5956a3173f15b71f81ab69` (aturan SO dan bulan berjalan), `7c62f2561461c0a98806a5e8ed62c3fb634ceeac` (deskripsi), `205d7c48985a60eabe3254754086ef4714a5ca84` (cleanup service).


## 27 Nov 2026 — Page 4 grouping SBU → Brand → SKU
- Baris transaksi Page 4 kini diagregasi terpisah berdasarkan kombinasi SBU + SKU agar SKU yang sama tidak tercampur lintas SBU.
- Tampilan tiap tabel: baris header SBU (B7/SAKA, non-clickable), Brand accordion, SKU child rows; setelah seluruh Brand dalam SBU tampil TOTAL SBU; bagian akhir tetap GRAND TOTAL.
- Brand diurutkan berdasarkan omzet/value tertinggi, CTR tertinggi sebagai tie-break, lalu nama Brand alfabetis. SKU diurutkan berdasarkan value tertinggi lalu nama SKU.
- Filter SO SUBDIST dan SOO SUBDIST tetap bekerja independen; total SBU dan Grand Total mengikuti filter masing-masing tabel.
- Belum dilakukan uji runtime/browser pada spreadsheet live. Tidak menyentuh Page 1/P1_FACT dan tidak melakukan Manage deployments.


## 28 Nov 2026 — Page 4 table layout refinement (SO + SOO)
- Menghilangkan baris header SBU B7/SAKA dari kedua tabel agar tidak mengambil ruang; subtotal TOTAL SBU B7 dan TOTAL SBU SAKA tetap ditampilkan.
- GRAND TOTAL tidak lagi sticky di bagian bawah scroll container. Seluruh sel Grand Total memakai satu warna abu-abu terang yang konsisten, dengan garis batas atas; ini mencegah baris total menumpuk/bertabrakan saat scroll.
- Merapikan lebar kolom: kolom Brand/SKU ditetapkan 230px, kolom angka/bulan konsisten 104px dan rata kanan dengan tabular numerals. Menghapus perlakuan rata kiri yang keliru pada kolom bulan ke-1 dan ke-2.
- Mengubah empat filter utama (Tahun Analisis, Tanggal, PIC, Category) menjadi empat kolom sama lebar (25% masing-masing) di desktop; turun menjadi dua kolom pada layar sedang dan satu kolom pada ponsel.
- Menambahkan urutan khusus Komix Herbal tepat setelah Komix Adult di masing-masing grup SBU pada kedua tabel; urutan Brand lainnya tetap berdasarkan value terbesar, lalu CTR, kemudian nama Brand. SKU tetap value terbesar lebih dahulu.
- SO dan SOO memakai fungsi render bersama sehingga perbaikan desain diterapkan konsisten ke kedua tabel. Tidak mengubah aturan bisnis SO/SOO, FACT/INDEX, RAW_DATA_SALES, Page 1/P1_FACT, atau Page 3. Tidak mengubah rumus total/omzet.
- Belum dilakukan pengujian runtime/browser di Apps Script live; cek hasil setelah workflow push source berhasil. Manage deployments tetap tanggung jawab pemilik.


## 28 Nov 2026 — Page 4 SO pivot scope + visual refinement
- User clarified that the SO table must follow ONLY the top pivot in the supplied screenshot: YEAR 2026, SALES_TYPE ALL, SUB_DIST ALL, grouped to EPM BAC and EPM LSE. This is the dedicated SO analysis for PESTA ke RDC.
- Backend Page 4 SO aggregation now explicitly keeps only entities EPM BAC and EPM LSE after applying the existing SO entity mapping. It still includes ALL SALES_TYPE values. This restriction is isolated to Page 4 SO table; Page 2, Page 3, SOO table, and their business rules are not changed.
- Removed the three summary/info cards above the tables (SKU MASTER, OMZET SO, OMZET SOO).
- SO table title changed to “SO ENSEVAL BY ENI (Non111 + SO ke SUBDIST)”; supporting label identifies the EPM BAC + EPM LSE scope and PESTA ke RDC purpose.
- Improved both SO and SOO table styling with cleaner header bars, spacing, row backgrounds, hover state, borders, and compact SKU child rows.
- Initial table now expands naturally without a fixed vertical scroll container. When a Brand accordion is opened and SKU rows appear, that table's scroll area activates (440px max height); when all Brand accordions are closed, vertical scrolling is removed. Horizontal scrolling remains available for the monthly columns.
- Screenshot pivot control reference (Nov 2026): top pivot grand total 29,068,281,363 YTD and Nov 1,731,905,455; top pivot has EPM BAC/EPM LSE only. Use exact matching filter/date conditions when validating.
- No RAW_DATA_SALES, INDEX/FACT, Page 1/P1_FACT, Page 2, Page 3, or Manage deployments changes. Browser/live Apps Script validation remains pending.


## 28 Nov 2026 — Page 4 follow-up correction
- Final markup removes the complete three-card summary row (SKU MASTER, OMZET SO, OMZET SOO) above the tables. Client script references to those removed DOM elements were also removed to prevent null-element runtime errors.
- SO table uses the screenshot's top pivot scope only: all sales types, SUB_DIST resolving to EPM BAC or EPM LSE. This is a Page 4 SO-only restriction.
- The initial table has natural height with horizontal overflow only. Vertical scrolling is enabled only after one or more Brand accordion groups are expanded; it is removed again when all SKU groups are collapsed.
- Latest follow-up commits: `eb88d48936d3df9b39fd629a84ea941854058c1b` (remove summary cards) and `a847a97910ead63653e41271ecf32b84d04bf7b5` (remove deleted-card JS references). The earlier scope/style commits are listed in GitHub history.
- Source-only workflow uses `clasp push --force`; no `clasp deploy`. No live browser test or Apps Script runtime test has yet been run.


## 28 Nov 2026 — Page 4 SBU band and fixed-height accordion/footer refinement
- Applied shared SO/SOO styling: TOTAL SBU B7 and TOTAL SBU SAKA subtotal rows use a dark navy band with white bold text.
- On each table render, record the natural initial table viewport height. Expanding Brand accordions preserves that same height and enables internal vertical scrolling rather than increasing the whole page/table height. Collapsing all expanded Brand rows restores natural height.
- GRAND TOTAL footer is sticky at the bottom of the table scroll viewport, with a consistent light-grey background. Its first column remains sticky on the left with higher stacking order so the label and numbers remain legible while scrolling both directions.
- No aggregation/business rules, RAW_DATA_SALES, INDEX/FACT, Page 1/P1_FACT, Page 2/3, or deployment settings changed. Live Apps Script/browser verification remains pending.


## 28 Nov 2026 — Correct Page 4 SO grouping field to match top pivot
- User reported the SO table still did not match the top pivot. Source inspection found the prior implementation incorrectly grouped the SO table using `SUB_DIST` (P34_EVENT_FACT column R / RAW column P), because it reused `page34Entity_(..., 'SO')`.
- Correct pivot interpretation: the top pivot filters `SALES_TYPE = ALL` and `SUB_DIST = ALL`, but its row/group field is `SUBDIST` (P34_EVENT_FACT column F / RAW column I). Therefore Page 4 SO must group by `c.subdist`, and retain only `EPM BAC` and `EPM LSE` rows. The separate `SUB_DIST` field remains unfiltered (ALL), exactly as in the screenshot.
- Page 4 SO aggregation now reads the grouping entity directly from `c.subdist`; it no longer uses the SO branch of `page34Entity_` for this table. This does not alter Page 2, Page 3, SOO, or other SO rules.
- This correction is specifically intended to make the SO table totals reconcile to the screenshot's top pivot: YTD Rp29,068,281,363 and November Rp1,731,905,455 under the same year/date/filter context. Live numeric validation is still pending.


## 28 Nov 2026 — Page 4 SBU colors and accordion subtotal boundaries
- Removed the Page 4 heading block above the filters, including `SKU KCH` and the explanatory sentence, to give the four main filters a cleaner top position.
- Shared SO/SOO subtotal palette: `TOTAL SBU B7` uses a soft sky-blue/tosca fill with deep teal text; `TOTAL SBU SAKA` uses a soft pink fill with muted plum text. Each subtotal row is tagged with its SBU key for independent styling.
- Accordion expansion now explicitly keeps each Brand's SKU child rows inside that Brand's own SBU group and immediately before that group's subtotal row. Expanding Brands in B7 therefore cannot move or overlap `TOTAL SBU B7` with `TOTAL SBU SAKA`; SAKA children similarly remain above `TOTAL SBU SAKA`.
- Expanded table height remains fixed to the captured initial table viewport height, with internal scrolling. Grand Total keeps the same light-grey footer treatment/typography and sticky behavior.
- Applied to both SO and SOO through their shared renderer. No business aggregation rules or other pages/data sources changed. Live Apps Script/browser verification is pending.


## 28 Nov 2026 — ChatGPT-inspired light theme (UI-only)
- Added a final CSS theme layer in `Styles.html` inspired by ChatGPT's light interface: neutral white/light-grey surfaces, dark readable typography, subtle borders, compact controls, and restrained green accent for active states.
- Updated the page switch buttons to a softer segmented/pill treatment; filter triggers, dropdown menus, KPI cards, panels, tables, and loading overlays use the same visual language.
- Mobile rules compact typography and spacing while preserving horizontal page navigation and the existing responsive content layout.
- Explicit scope: visual CSS only. Existing page order, section order, labels, KPI and table contents, filter IDs/behavior, JavaScript, backend services, SO/SOO business rules, INDEX/FACT, and RAW_DATA_SALES remain unchanged.
- Source commit: `2d8a76421056d8eeb543591d1ed668c6821ec714`.
- Workflow/source push and live Apps Script/browser appearance still require verification. Do not perform Manage deployments; deployment remains the owner's responsibility.

## 28 Nov 2026 — ChatGPT-inspired responsive navigation and SBU period switch
- User approved preserving all dashboard content/order while changing only presentation and interaction.
- Added a responsive ChatGPT-inspired layout in Index.html: compact white header/banner remains; desktop navigation becomes a slim left rail; mobile navigation becomes a fixed bottom dock for thumb reach.
- Added a filter button in the header and a slide-in filter drawer. The active page's existing filter DOM is moved into the drawer and restored to its original position on close; original filter controls/IDs and handlers are retained.
- Added compact panel typography, neutral surfaces, subtle borders, green active state, and responsive two-column filter layout on mobile.
- Page 1 SBU KPI cards now have one shared MTD/YTD segmented control. MTD uses the current MTD month (mtdMonth()); YTD uses cumulative January through the latest month selected on Page 1 (via ytdMonths()). The switch changes the SBU card calculations when the existing render runs; Page 1 global filters, other KPIs, charts, matrices, and backend/data logic are unchanged.
- Changed files: Styles.html, Index.html, Scripts.html. No service/backend, Page 2–4 business rules, P1_FACT, INDEX/FACT, or RAW_DATA_SALES changes.
- Commits: facf09016c787454152e7f104e6107849b2eeb4f (style prep); 3bddd03d2f088adc2627660e9783f4af970137f7 (SBU mode); 473eecf6db4b59e8fcc9246592a9b929880b9010 (drawer and responsive navigation).
- GitHub Actions run #442 (run ID 46154009807) triggered by the final commit; status was IN_PROGRESS at handoff creation. Confirm Push source to Apps Script succeeds before user-side deployment.
- Browser QA still required: test filter drawer on Page 1–4; verify moving/restoring each filter card does not break dropdown menus or page switching; test mobile bottom dock and desktop left rail; verify SBU MTD/YTD values against monthly/YTD control totals. The switch currently calls the existing render() function, so other Page 1 visual components may re-render with unchanged filters/data.
- Source push is not Web App deployment. User retains control of Apps Script Manage deployments; do not deploy or claim live update until user publishes and verifies.
## 28 Nov 2026 — Major app-shell redesign (follow-up)
- User requested a larger change: remove the branded banner/header; use current page label in a compact app bar; icon-first navigation at left on desktop and fixed bottom dock on mobile; move Page 1 filters completely out of content into a side drawer; replace the Page 1 JENIS SALES dropdown with a global SO/SOO segmented switch beside the Sales Performance page title; default Page 1 mode to SOO; default SBU period switch to MTD; and make all filter drawer layouts a single vertical column.
- Index.html now removes the old branded banner, adds compact page-title app bar, SO/SOO segmented control and icon navigation. Navigation labels are visually reduced to small icon captions; page functions still remain the same.
- Page 1 JENIS SALES field was removed from the filter section; SO/SOO appbar control updates the existing #sales select and invokes existing render(). Initial selection remains SOO. SO/SOO control is hidden outside Page 1.
- Page 1 and Page 2–4 filter cards are hidden in the page content flow and are moved into the side drawer when opened. Drawer uses a single vertical column on desktop and mobile. Existing filter elements/IDs/handlers are retained.
- SBU MTD/YTD switch now defaults to MTD both in UI and script state. MTD/YTD changes only SBU cards.
- Files changed: Index.html and Scripts.html. No calculation services, Page 2–4 business logic, INDEX/FACT, P1_FACT or RAW_DATA_SALES changed.
- Commits: bb755523c78caac9940ebcd94a680e82f897af94 (app shell/nav/SO-SOO); 05f3246d33cb4f2958b83ffa5ab7b0d1df0fe3ac (MTD default); d36998ddeeafc15d60018a076426fd7a85be04bc (hide inline filters).
- Must browser QA: verify filter drawer on all 4 pages; ensure drawer filter menus and dropdowns work; ensure page title updates and SO/SOO appbar toggle updates Page 1 only; confirm Page 1 filter no longer appears in content; confirm desktop rail and mobile bottom dock; confirm initial SOO and MTD states and SBU figures.
- Source push only. Do not deploy Web App or touch Manage deployments. User performs Apps Script deployment after successful Actions run and browser review.
- Final icon-only adjustment: removed visible text captions from all four navigation buttons (accessible aria-label/title retained); corrected SBU segmented-control active styling so MTD/YTD both highlight according to the selected state.
- Additional commit: 76684d50e4100e50640694a84e287e1e2fe3f7b8.


## 28 Nov 2026 — Page 1 load blocker + app-shell interaction repair
- Root cause Page 1 appeared blank after the app-shell redesign: Scripts.html still depends on the hidden #sales select as the single source of the SO/SOO mode, but the redesign removed that select from Index.html. init() therefore stopped at $('sales').value='SOO' before the first render(); the server-side Page 1 reader was still configured to read P1_FACT.
- Restored a hidden #sales select with SOO as the default option and SO as the alternate. This preserves all existing Page 1 filters, KPI, charts, and matrix calculations without changing P1_FACT or its business rules.
- Reordered the visible mode control to SOO (left) | SO (right). Added horizontal pointer-swipe support in addition to tap/click; the active button continues to drive the same #sales value consumed by all Page 1 calculations and matrices.
- Replaced Page 4's cube navigation glyph with a delivery box-truck icon.
- Reduced the top content gap under the app bar; refined drawer shade/slide easing, page-switch icon feedback, and page-entry transition. Respects prefers-reduced-motion.
- Files changed: Index.html, Styles.html. Page 1 data service, P1_FACT, RAW_DATA_SALES, formulas, and all Page 2–4 data logic were not changed.
- Static repository checks confirm exactly one #sales select exists, SOO precedes SO, swipe handler and page transition are present, and the Page 4 truck icon is present.
- Source push workflow is running for commit 33edf0524063b51447235ba8f662a05e6098f933. Browser/live Apps Script verification remains required after the owner publishes the existing deployment; no Manage deployments action was performed.


## 29 Nov 2026 — Mobile header, SBU switch and filter action polish
- Pinned Sales Performance app bar to the top edge of the web-app viewport (desktop offset respects the left navigation rail; mobile spans full width) and reserved matching content offset so the first KPI section is not covered.
- Removed the explanatory hint under Pencapaian per SBU and aligned MTD | YTD directly to the right of the section title.
- Generalized the pointer-swipe handler and bound it to both SOO | SO and MTD | YTD segmented controls. Swipes are horizontal-only and taps remain supported.
- Added clear pressed, hover, and keyboard-focus feedback to Page 1 and Page 2–4 filter action buttons (select all, clear/reset, apply); transitions respect reduced-motion preference.
- No FACT/data service or business calculation changes in this patch.
- Live phone verification is still required after the latest source workflow succeeds and the existing Apps Script deployment is updated.


## 29 Nov 2026 — Corrective touch UX pass
- Removed the fixed-position header override and the artificial 76px top padding. Header now participates in normal document flow; KPI content begins below it instead of sliding underneath.
- Moved the filter toggle out of the appbar beside SOO/SO and into the persistent page sidebar/navigation. The same button remains visible and toggles between filter and X glyphs while the drawer is open/closed.
- SOO | SO remains in the appbar, aligned to the far right.
- Replaced the touch interaction implementation: native touchstart/touchmove/touchend listeners, horizontal gesture detection, and preventDefault for horizontal drags (passive:false). Vertical page scrolling remains native. Desktop mouse drag remains supported. Bound to SOO | SO and MTD | YTD.
- Existing tap handlers remain available. Hidden #sales remains the source of truth for SO/SOO.
- Live browser verification on a physical phone is still required; repository checks only confirm markup and listener wiring.


## 29 Nov 2026 — Clarified header placement
- Filter toggle belongs immediately beside the Sales Performance page label in the app header, not in the page navigation rail/dock.
- SOO | SO remains at the far-right end of the same header row.
- The inherited legacy banner CSS applied a large min-height to every header (195px desktop / 112px mobile). Explicitly reset min-height, height, padding, and margin on .mantul-appbar so the old banner reservation no longer creates blank space. No banner image is rendered in the current app header markup.
- Existing filter drawer controller continues to target the same #mantulFilterButton ID after moving the button.


## 29 Nov 2026 — Header order, SBU side-by-side and pointer swipe
- Filter toggle is first in the header row, immediately left of the Sales Performance label. It is not in the page navigation.
- SOO | SO switch is aligned at the far right of the same header row via a full-width flexible actions region and auto left margin.
- SBU cards explicitly retain a two-column grid on mobile, overriding the legacy <=520px one-column rule. Both SBU cards now render side-by-side; compact typography/padding preserve readability.
- Replaced touch-only plus mouse-only handlers with unified Pointer Events for touch, pen and mouse. Horizontal drag is recognized by pointerdown/move/up, pointer capture keeps tracking, vertical page scroll remains available via touch-action:pan-y, and a real click is dispatched to the adjacent segment.
- Bound the pointer swipe handler to both SOO | SO and MTD | YTD. Tap remains supported.
- FACT, KPI formulas and SBU calculations are unchanged.
- Physical Android testing is still required to verify the browser/device gesture behavior.


## 29 Nov 2026 — Sticky header, drawer toggle relocation and explicit swipe directions
- Header is sticky at top of viewport during scroll, retaining its normal document-flow height so it does not cover KPI content.
- Filter button is the same DOM button: on open it moves from immediately left of Sales Performance into the drawer header and changes to X; on close it returns to the header as the filter icon. No extra close button remains.
- Swipe uses native touchstart/touchmove/touchend listeners with horizontal-only preventDefault (passive:false). Direction is explicitly mapped per request: swipe left selects the left/first option (SOO or MTD); swipe right selects the right/second option (SO or YTD). Tap is retained. Mouse drag is supported for desktop.
- SBU card container #sbuCards is explicitly forced to a two-column grid, including mobile widths.
- FACT retrieval and KPI calculation logic are unchanged. Android browser verification remains necessary.
## 29 Nov 2026 — Video review and responsive drawer finishing pass
- Reviewed the user's 51-second Android Chrome recording (landscape and portrait) against the current Index.html and the preceding 0dd8057 layout fix.
- Confirmed the filter control belongs beside the active page title in the app bar; it must not become a fifth navigation item or move into the page dock. Navigation changes pages; the filter control configures the active page. Keep SOO | SO at the far right on Page 1 only.
- Video findings: (1) the filter drawer's month/action controls show browser-default/focus-heavy button treatment instead of the restrained ChatGPT-like control style; (2) the drawer header/close control should remain available while scrolling long filter lists; (3) the underlying page should not scroll while the drawer is open; (4) the portrait bottom dock can visually sit over content while the user scrolls, so reserve extra safe-area-aware bottom clearance for the final content; (5) wide data tables still require horizontal scrolling on narrow screens and this behavior must be preserved.
- UI-only finishing pass added to Index.html: sticky drawer heading/close control, contained drawer/menu scrolling, body scroll lock while filters are open, neutral action buttons with green apply actions, visible keyboard focus, and safe-area-aware portrait bottom-dock spacing.
- Commits: 206f47295d3c81a1d799a97df21b2f558ad2c7a0 (responsive drawer polish) and dafb2d51556e2aed8ec39eab9e3eeb06e9f51591 (correct action-button typography declaration).
- No page calculations, filter IDs, data services, Page 2–4 logic, FACT/INDEX sheets, RAW_DATA_SALES, or deployment settings were changed.
- GitHub Actions status for these final commits must be checked before syncing. Source push is not the same as publishing the existing Apps Script Web App; do not use Manage deployments or claim the live deployment changed.
- Physical Android validation remains required for portrait/landscape rotation, drawer open/close, month/PIC/brand/category menus, and page switching. In particular, verify the drawer remains scrollable with body scroll locked and that the final table/footer can scroll above the mobile dock.
- Next workstream: audit Page 4's raw-data lineage before changing any data. Current Page 4 service reads P34_EVENT_FACT via page34ReadEventIndex_() (with its documented fallback), maps source fields by fixed event-index positions, and joins SKU attributes to the SKU master. Reconcile RAW_DATA_SALES → event/index source → Page 4 rows against the supplied pivot/control totals; inspect header/column mapping, SO versus SOO scope, duplicate/blank SKU keys, and source-row counts. Do not rebuild, overwrite raw data, or change Page 2/Page 3 while diagnosing. Preserve the 28 Nov SO pivot rule: group by SUBDIST (P34 column F / RAW column I), leave SUB_DIST unfiltered, and include EPM BAC + EPM LSE only.
### Follow-up verification — 29 Nov 2026
- GitHub Actions run #471 for handoff commit 3457ac45416e4ac6252b9f7fef71d223c4960f58 completed SUCCESS. The job step 'Push source to Apps Script' also completed SUCCESS. This confirms source synchronization only; it does not publish a new Web App deployment.
- Initial Page 4 code audit found a high-priority freshness gap to verify against the live workbook: mantulGetReadyReadIndex_() considers P2_EVENT_INDEX ready when spreadsheet ID, status, RAW_DATA_SALES last row, and INDEX last row match; it does not compare cell content/fingerprint. page34FactReady_() similarly checks P34_EVENT_FACT source-row count and metadata, not the current indexed values. A raw-data replacement with exactly the same number of rows could therefore leave the index and/or P34 fact stale. Treat this as a code-level risk, not a confirmed live-data diagnosis.
- Existing safe diagnostics are available and read-only: auditMantulDashboardSync() compares monthly RAW/INDEX/P2/P34 row counts and value totals; auditMantulRawIndexParity() compares RAW_DATA_SALES A:Y against P2_EVENT_INDEX A:Y row by row and reports differing columns/first differences. Run these before any rebuild or raw-data correction. Neither function writes sheets or properties.
- Next diagnostic order: run auditMantulDashboardSync(); then auditMantulRawIndexParity(); capture Logger output. If RAW and INDEX differ, diagnose/fix index freshness first. If they match but P34 totals/rows differ, inspect/rebuild P34_EVENT_FACT only after a backup and explicit reconciliation. Do not rebuild Page 2 or alter RAW_DATA_SALES as a first response.

## 29 Nov 2026 — Landscape navigation and unified Page 1/Page 2 filter actions
- Reviewed the 48-second Android Chrome recording. Confirmed landscape navigation still occupies the left edge and competes visually with the left-opening filter drawer.
- Decision: keep Filter beside the active page title in the app bar; it is not a page-navigation item. Keep SOO | SO at the far right of Page 1. In phone landscape only, move the four-page navigation rail to the right edge; keep the bottom dock in portrait and the left rail on desktop.
- Added a landscape-only right navigation rail, right-side content reservation, and a drawer opening from the screen's left edge above app bar/content/navigation.
- Consolidated Page 1 month actions into one row: Pilih Semua, Kosongkan, Reset ke YTD, Terapkan.
- Standardized Page 2 multi-select menus into one compact row: Semua / Reset / Terapkan; month menu uses Semua / Reset / YTD / Terapkan. Existing action IDs and handlers remain unchanged; only labels/layout changed.
- No calculations, filter predicates, KPI definitions, backend services, FACT/INDEX sheets, RAW_DATA_SALES, or deployment configuration changed.
- After source push and owner-managed Web App deployment, verify portrait/landscape rail placement, drawer animation, Page 1 month/PIC/SUBDIST/brand filters, and Page 2 year/month/date/PIC/SUBDIST/brand/subbrand/category/customer selection, select-all/reset/YTD/apply behavior.


## 29 Nov 2026 — Desktop accordion navigation refinement
- Based on the annotated landscape/desktop screenshot, selected design: on desktop the active page navigation item expands horizontally to show icon + full page label; the other three remain compact icon-only controls. The rail itself stays 76px wide and the active pill overlays into the content margin rather than pushing/reflowing dashboard charts. This preserves dashboard width and provides clear active-page context.
- Full labels: Sales Performance; Outlets | Sales Force; Outlets; SKU KCH. Existing page navigation buttons, onclick handlers, page functions, body state, and active class behavior are preserved.
- Animation is limited to width/label reveal and respects prefers-reduced-motion. Mobile portrait/landscape layouts are excluded from this desktop-only styling.
- This is CSS/label presentation only; no calculations, filters, data services, RAW_DATA_SALES, or database build logic changed.
- Verification required: confirm active class follows all four page transitions; selected item expands and the other three collapse; long label fits; keyboard focus visible; mobile layouts remain unchanged. Run existing GitHub Actions source push and inspect all workflow steps. A successful source push is not equivalent to browser/Apps Script runtime tests.


## 29 Nov 2026 — Corrected desktop navigation placement per owner clarification
- Owner clarified desktop page icons must remain in a horizontal navigation row at the top of the dashboard, not a vertical left rail. Only the active page expands to show its label; inactive pages remain icon-only.
- Added desktop-only top horizontal accordion navigation beneath the sticky app bar. Restored full-width main content (no 76px left reservation), and aligned filter drawer to the left viewport edge. Mobile portrait/landscape rules remain separately scoped and unchanged.
- Existing four page buttons, SVG icons, onclick handlers, active classes, and page title updates are unchanged. Presentation CSS only.
- Verify desktop: each of the four active states in turn, row remains at top, only active label visible, content spans full width; verify mobile portrait and landscape unaffected.


## 29 Nov 2026 — Unified responsive layout and Page 1/Page 2 filter standardization
- Root-cause audit: Index.html had ten inline style blocks controlling the same page navigation/header/wrap/drawer selectors, including contradictory desktop-left-rail, desktop-top-row, and landscape-right-rail declarations. The app used viewport width/height alone in some rules, so Android Chrome's Request Desktop Site could incorrectly enter the desktop layout. Page 2 filter DOM is moved into the shared drawer by the existing activeFilter() controller; Page 2's .p2-filters and action controls had independent styling, producing a different visual hierarchy from Page 1.
- Replaced the overlapping Index.html inline style stack with one authoritative responsive layout block. Desktop (fine pointer) uses horizontal top navigation with active icon+label; touch portrait uses bottom dock; touch landscape uses right rail. Header/content reserve the same right-rail width in touch landscape. Drawer is anchored to the left edge, with a single overlay layer order and independent scrolling. Device input capability + orientation is used so Android Request Desktop Site remains in touch layouts.
- Unified shared drawer field labels, control dimensions, spacing, action button appearance, focus state, sticky drawer heading, safe-area padding and body scroll lock. Page 2 controls retain their existing IDs, markup, data handlers, filter predicates and Apply behavior; only shared drawer presentation is standardized. Page 1 and Page 2 filter groups are rendered as one-column stacks in the same drawer.
- Preserved SBU two-card layout and SOO/SO switch behavior. No calculation, filter predicate, API, backend service, P1_FACT, P2_OUTLET_FACT, P34_EVENT_FACT, P2_EVENT_INDEX, RAW_DATA_SALES, or deployment setting was changed.
- Static verification required after commit: compare style block count, ensure exactly one unified Index inline style block remains, verify all nav/filter IDs and page onclick handlers remain. Then inspect latest Actions run and Push source to Apps Script step. Actions success confirms source push only; Web App deployment remains owner-managed.
- Runtime verification required on real browser: desktop pointer/keyboard; Android portrait with normal site mode; Android portrait with Request Desktop Site; Android landscape with normal and Request Desktop Site; open/close drawer on Pages 1 and 2; test month/date/PIC/SUBDIST/brand/subbrand/category/customer controls and their All/Reset/YTD/Apply actions. Do not declare all scripts passed until runtime checks complete.


## 29 Nov 2026 — Page 2 drawer dropdown interaction fix
- Inspected owner screenshot: Month and Date dropdown checklists were rendered visibly expanded in the shared filter drawer. Root cause: activeFilter() physically moves .p2-filters outside #page2View, but Page2.html CSS and Page2Scripts.html delegated click/change handlers were scoped only to #page2View. Once moved, menu display:none/open styles and event delegation no longer matched. This caused the menus to appear expanded and their actions/triggers not to respond correctly.
- Added drawer-context CSS in Page2.html: .p2-menu is closed by default and displayed only for its own .p2-filter.open; menu becomes an in-flow, full-width drawer section with bounded checklist scrolling. Updated Page2Scripts.html delegated click/change selectors and p2CloseMenus() to support both #page2View and #mantulFilterDrawer. No filter predicate, default selection, payload, data request, or KPI calculation changed.
- Verify Page 2 in the Web App: drawer opens with all filter menus collapsed; open Month then Date (only one menu open at once); search and select checkboxes; test Semua/Reset/YTD/Terapkan; close drawer and reopen; confirm selections and KPI results persist as before. Static checks alone are not proof of runtime pass.
- Navigation redesign remains pending owner completion of the intended bottom-drawer order for portrait mode. Do not infer the missing order from the truncated message.


## 29 Nov 2026 — Navigation v2: filter control and page accordion
- User confirmed intended order: standalone Filter control first, then Page 1, Page 2, Page 3, Page 4. Desktop navigation remains at the top; only active page expands its icon into a label. Page 2 label is "Sales Force" (the existing browser title may still say "Outlets | Sales Force" and should be updated separately if requested). Page 1 keeps SOO/SO switch in the app header. Mobile portrait uses bottom dock with icons only; landscape uses right-side vertical icon rail. Drawer remains a separate overlay opened by the Filter control.
- Updated Index.html: moved existing #mantulFilterButton into .page-switch-inner before .page-switch-buttons at runtime, preserving its original DOM node and drawer controller. Added responsive CSS for standalone Filter position and touch portrait/landscape dock. Existing page button active classes continue to be managed by mantulShowPage_(). No data, filter predicates, server calls, or calculations changed.
- Validate in Web App after deploying latest source: desktop top row order Filter/P1/P2/P3/P4 and active label only; portrait bottom dock same order with icons only; landscape right rail; open/close filter drawer on each page; Page 2 filter menus all collapsed by default and only selected menu opens. Confirm SOO/SO switch stays in header. This is a source update, not proof of browser runtime success.


## 29 Nov 2026 — Navigation v3: reference design and permanent filter trigger
- User clarified the target with a screenshot: the active page button must expand to show icon + page label; other pages remain icon-only. The Filter button is a separate first item. Page 1 must show the SOO/SO segmented control immediately beside the Sales Performance label. The page heading/status should no longer consume a separate header row. User permits the active label and SOO/SO control on mobile as well.
- Updated Index.html: Filter trigger is now authored permanently inside .page-switch-inner before page buttons (not moved into the drawer). Drawer has its own close button. The active filter panel still moves into the drawer and is restored to its original location on close. This separates trigger lifetime from drawer contents and removes the prior trigger reparenting bug. The SOO/SO switch is moved as the same DOM node into the Page 1 active navigation button, preserving its existing event listeners and underlying sales selector. Appbar is hidden; title is reflected in document.title. Page 2 nav label is now Sales Force.
- Desktop: top horizontal nav, Filter first, active accordion label. Mobile portrait: bottom dock, Filter first, active page label, Page 1 SOO/SO beside label. Mobile landscape: right rail, active accordion protrudes inward with label and compact vertical SOO/SO controls. Page 2/3/4 active labels use same pattern.
- Validation required after deployment: test Filter open/close on each page; confirm drawer has close X and overlay; Page 1 switch toggles SOO/SO and data updates; Page 2 label says Sales Force; rotate phone portrait/landscape; confirm no content collision and all nav buttons work. Source/static checks are not browser runtime proof. GitHub Actions run for commit below must pass before deploy.
- Commit: 227e993 (Index.html base v3); subsequent landscape refinement commit recorded in Git history. Do not modify calculation, raw data, or database builder during this UI pass.


## 29 Nov 2026 — Navigation v4: KPI title + SOO/SO and push drawer
- User approved new layout direction: Page 1 title "Sales Performance" appears directly above KPI cards; SOO/SO selector is aligned at the far right of that heading, matching the existing compact selector treatment used in SBU KPI cards. Remove SOO/SO from page navigation. Page navigation contains Filter + page icons; active page icon expands to label.
- Filter drawer interaction: same Filter button toggles open/closed; no separate X button. Desktop uses a push layout: drawer opens at left and shifts the page navigation/content to the right. Mobile uses a slide-over overlay at narrow widths to protect dashboard readability; the same Filter trigger stays above the overlay for closing. Clicking the backdrop also closes on mobile.
- Updated Index.html only. Inserted KPI heading before KPI cards; moved the existing SOO/SO control node into the heading action area (preserves its event listeners and hidden sales select). Removed drawer close button; retained the same trigger's toggle behavior. Added responsive push/overlay CSS. No sales formulas, data processing, filter predicates, Page 2/3/4 service code or raw data changed.
- Commit: 611f433 (main UI change), 5cd203f (shared drawer width token fix).
- Static source checks performed for KPI heading, SOO/SO relocation, drawer close-button removal, toggle, desktop push and mobile overlay. Browser runtime and device rotation still require user deployment/testing; do not describe as fully tested until verified.
- Test after workflow passes: desktop Page 1 heading + SOO/SO; switch SOO/SO and verify KPI changes; open drawer and ensure whole app shifts right, press Filter again to close; switch Page 2/3/4 and verify active filters still load; HP portrait/landscape ensure nav and trigger remain usable.


## 29 Nov 2026 — Navigation v5: landscape icon-only and drawer push fix
- User reported filter drawer did not open on tap/click and requested icon-only navigation in mobile landscape.
- Root cause found in CSS layering: v4 had globally disabled the drawer shade and the <=900px overlay override applied to landscape too, while landscape navigation is a fixed right rail. This made the layout behavior inconsistent with the requested push interaction.
- Updated Index.html only. Added explicit landscape rules: active and inactive labels are hidden; nav buttons remain fixed 46px icon targets; when drawer opens, dashboard content shifts right and contracts while the right-side icon rail stays in place; drawer width adapts to remaining width. Narrow mobile portrait remains slide-over overlay to protect dashboard readability. Desktop retains push layout with nav and main content shifted right.
- Filter trigger remains the first button in .page-switch-inner and the same click handler toggles open/close. Drawer panel is moved/restored by existing logic; no close X. No KPI calculations, raw data, service functions, or Page 2/3/4 filter logic changed.
- Commit: v5 UI patch recorded in Git history. Must validate on actual deployed Apps Script: tap filter, confirm drawer visible, tap same filter again to close; desktop push; landscape icon-only and content shift; portrait overlay; switch all pages and verify correct filter panel appears.


## 29 Nov 2026 — Navigation v6: fix Filter click conflict and drawer layout
- User tested v5 and reported: landscape icon-only works, but drawer push does not; desktop push and portrait bottom-nav/overlay also not achieved.
- Confirmed JS root cause: Filter trigger was included in two generic '.page-switch button' click-listener loops. Its own handler opened the drawer, then the generic page-nav handler immediately called close(). Both loops now exclude #mantulFilterButton using :not(#mantulFilterButton).
- CSS cause: earlier responsive rules overrode the v4 push styles for all max-width 900px screens, and global shade disable prevented portrait overlay. Added final, last-in-style-block responsive overrides: desktop (>900px) shifts nav and main to right; mobile landscape keeps right icon rail fixed and shifts/contracts main only; mobile portrait preserves bottom nav and slide-over overlay with trigger above shade. Increased drawer/shade stacking levels and preserved same-trigger toggle; no close X.
- Only Index.html and this handoff changed. No KPI calculations, raw data, aggregation, or page filter predicates changed.
- Commit: v6 fix. Static checks required: filter excluded from both generic page-button listener loops; desktop push; landscape content push/right rail fixed; portrait overlay; drawer z-index. Runtime browser/device test still required; do not claim verified until deployed and checked.


## 29 Nov 2026 — Filter selected-state styling and drawer collision correction
- Updated `Index.html` only. Filter checklist items now visibly show checked state with a soft green background, green border/text, and green checkbox accent for Page 1 month/product filters and Page 2/3/4 checkbox filters. Unchecked items remain white/neutral. Focus-visible/focus-within remains clear.
- Drawer dropdown menus now render in-flow inside the drawer (not as floating overlays beyond the drawer), with full available width and independent scrolling. Drawer remains fixed to viewport height and uses contained overscroll.
- Corrected responsive drawer geometry: desktop push layout now uses one shared width token for the drawer and the translated/resized content, with zero side margins; mobile portrait remains a slide-over overlay with a constrained drawer width and backdrop; mobile landscape retains the fixed right navigation rail while the main content shifts by the exact drawer width. This addresses the narrow-desktop width mismatch that could leave content beneath the drawer.
- No filter IDs, checkbox generation, event handlers, selected values, filter predicates, Apply behavior, KPI calculations, data services, FACT/INDEX tables, RAW_DATA_SALES, or deployment settings changed.
- Static verification: confirmed the new rules are appended last in the unified inline style block; checked-state selectors target the existing Page 1 `.month-checks label` and Page 2/3/4 `.pN-checkitem` markup; drawer geometry uses the same `--mantul-drawer-width` token for drawer and page shift. Runtime verification is still required on deployed Apps Script: desktop at wide and ~900px widths, Android portrait, Android landscape, each page's drawer, opening multiple dropdowns, scrolling to bottom, checking/unchecking items, and confirming Apply results remain unchanged.
- Source commit: `146f173` (`Polish selected filter states and prevent drawer overlap`). GitHub Actions source push and owner-managed Web App deployment/browser test are separate steps; do not declare the live dashboard verified until those are completed.


## 29 Nov 2026 — Standard filter action bar + portrait drawer overlay fix
- Unified action labels across filter menus: `Semua`, `Reset`, and `Terapkan`. Month selectors use the four-action sequence `Semua / Reset / YTD / Terapkan`, matching Page 2; Page 1 already had YTD behavior and now uses the same concise labels. Page 3 month selector now has YTD behavior using available months for the selected year and refreshes the dependent date defaults. YTD is intentionally limited to month selectors; date/PIC/brand/category/customer/subdist menus keep the meaningful three-action pattern.
- Action bars now use balanced 3-column sizing for ordinary filters and 4 equal columns for month selectors. Page 4 year selection retains its single full-width Apply action because it is a year selector, not an all/reset checklist.
- Added persistent pressed/selected styling to the clicked action button. Selecting Reset, Semua, or YTD gives that button a soft green active state; Terapkan retains the green primary treatment and a darker selected state after click. This applies to Page 1, Page 2, Page 3, and Page 4.
- Portrait drawer fix: found the bottom navigation was assigned a z-index above the drawer, allowing it to overlap the panel. Portrait drawer now occupies the full viewport width/height, the shade sits below it, and the bottom navigation is lowered beneath the shade while filters are open. Main content and nav are explicitly prevented from shifting in portrait; safe-area padding and independent drawer scrolling are retained.
- Functional correction found during audit: Page 3 and Page 4 delegated filter event handlers previously searched only within `#p3View` / `#p4View`, although the filter cards are moved into `#mantulFilterDrawer`. Updated trigger, action, checklist, and close selectors to include the drawer, so filter controls continue to work after relocation. Page 3 YTD action is handled in Page3Scripts.
- Files changed: `Index.html`, `Page3.html`, `Page3Scripts.html`, `Page4.html`, `Page4Scripts.html`, and this handoff. No KPI calculations, aggregation predicates, source data, FACT/INDEX builders, or deployment settings changed.
- Static verification: confirmed the Page 1/2/3 month action controls, Page 3 YTD handler, Page 3/4 drawer event selectors, selected-action class, and portrait full-viewport/z-index rules are present. Runtime validation is still required on the deployed Web App: Android portrait with drawer open/closed, scroll drawer top-to-bottom, open/close each menu, tap Semua/Reset/YTD/Terapkan, switch pages while drawer is open, and confirm no nav/content overlap. Do not declare live verification complete until the owner-managed deployment and device test are done.


## 29 Nov 2026 — Search field width, stable drawer scroll, and segmented control sizing
- Updated Index.html only. Search inputs for Page 1/2/3/4 are explicitly constrained to the drawer content box (width/max-width:100%, min-width:0, box-sizing:border-box) so Page 3 and Page 4 search fields no longer retain their original page-context sizing after the filter card is moved into the drawer. This applies in portrait and landscape, including Page 2.
- Stabilized drawer scroll behavior: capture the drawer scroll position on pointer interaction with a filter control and restore it on the next animation frame after click/change handlers run. Disabled CSS scroll anchoring inside the drawer so menu expansion, checkbox focus, and filter taps do not unexpectedly shift the user's scroll position. The drawer remains independently scrollable; this does not lock or reset its scroll when the user intentionally swipes.
- Unified SOO/SO and MTD/YTD segmented controls with a slightly larger, consistent 34px minimum hit area, 12px label, and balanced horizontal padding. Existing active state and event handlers remain unchanged.
- No filter IDs, filter values, selection defaults, event business logic, calculation, API calls, backend services, data builders, FACT/INDEX tables, RAW_DATA_SALES, or deployment settings changed.
- Static validation required: check all four search selectors are scoped to #mantulFilterDrawer, pointer/click/change scroll preservation is installed once, scroll anchoring is disabled, and both segmented control groups share the same sizing rules. Runtime test on deployed Web App: Pages 2/3/4 in portrait and landscape; open a bottom-most filter, scroll the drawer upward, tap search/checkbox/action controls and confirm scroll does not jump; confirm search box edges align with the drawer inner padding; compare SOO/SO and MTD/YTD button sizes. Static checks are not a substitute for Android browser validation.


## 29 Nov 2026 — Fixed overlay drawer and accordion auto-position
- Reworked the final responsive drawer rules in Index.html so the drawer behaves as a fixed overlay on desktop, tablet, mobile portrait and mobile landscape. Opening filters no longer translates/resizes main.wrap, page navigation, or app header. The shade sits above the page and the drawer above the shade; portrait retains its full-screen drawer treatment, while desktop/landscape use a bounded side panel.
- Removed the prior pointer/click/change scroll snapshot restoration. That restoration could undo the natural scroll movement needed when an accordion expands.
- Added drawer-local accordion positioning for Page 2, Page 3, Page 4 and Page 1 month controls: after a trigger opens, the corresponding filter heading is smoothly brought just below the sticky drawer header. Scroll is applied directly to the drawer element (not scrollIntoView), so the page behind remains stationary and only the drawer moves.
- Kept search field sizing and SOO/SO, MTD/YTD segmented control dimensions unchanged. No filter values, calculations, data predicates, backend, API, RAW/FACT/INDEX data, or deployment settings changed.
- Static checks: no active desktop/landscape push transforms remain after the final override; shade and drawer z-index layering is correct; accordion handler adjusts only drawer.scrollTop; old scroll snapshot restoration is removed. Runtime test required on desktop, Android portrait and landscape, particularly opening Category from near the drawer bottom.
- Important: GitHub Actions push success confirms source sync only; it does not replace the user's own Web App deployment or real-device browser test.


## 29 Nov 2026 — Search filter matching and automatic selection across all pages
- User reported that filter search did not narrow the actual selected values; example: searching Brand "Komix" should show and select Komix Adult, Komix Herbal, and Komix Kid, then Apply should filter by those three brands.
- Updated Page 1 (Scripts.html), Page 2 (Page2Scripts.html), Page 3 (Page3Scripts.html), and Page 4 (Page4Scripts.html). Search now performs case-insensitive substring matching using Indonesian locale, displays all matching options, hides nonmatches, and automatically checks all matches when the search query is non-empty. Typing a different query replaces the selection with that query's matches. Clearing the search reveals all options but preserves the last selected set, so the user can inspect it and press Terapkan. Filter trigger labels are refreshed immediately after search selection.
- Covered Page 1 PIC, Subdist, Brand, Subbrand, Category; Page 2 date, PIC, Brand, Subbrand, Category; Page 3 PIC, Brand, Subbrand, Category, Customer, Subdist; Page 4 PIC and Category. Fields without a search input remain unchanged.
- No filter predicates, KPI formulas, aggregation, source data, backend services, FACT/INDEX builders, or deployment settings changed.
- Static verification confirms the four search handlers use substring matching and automatically set checkbox state for matches. Runtime validation still required in the deployed Web App: search "Komix" on each page where Brand exists, confirm all matching variants are visible and checked, press Terapkan, and verify the dashboard reflects only those matching brands; also test PIC, Subbrand, Category, Customer, Subdist, and Date search. GitHub Actions success only confirms source push; it does not deploy the Web App.


## 29 Nov 2026 — Fix visual filtering of search results
- Follow-up after user confirmed matching checkboxes were selected but the list still displayed every option.
- Root cause: Page 3 and Page 4 used the HTML `hidden` property, but page CSS explicitly sets `.p3-checkitem` / `.p4-checkitem` to `display:flex`, overriding the browser's default `[hidden]` display behavior. Page 1 and Page 2 used inline display values without `!important`, which could also lose against stronger drawer/page CSS declarations.
- Updated all four search handlers to hide nonmatching options using inline `display:none!important` via `style.setProperty`, and remove that inline property for matching options. This makes visible results follow the typed substring consistently while retaining the matching checkboxes as selected.
- No selection/filter calculation logic, KPI formulas, data aggregation, backend, source data, or deployment settings changed.
- Runtime test required after Web App deployment: type `Komix` in Brand on applicable pages; only Komix Adult, Komix Herbal, and Komix Kid (or the actual matching options available in that page's data) should remain visible and checked. Change/clear the query and verify list visibility updates as expected.


## 29 Nov 2026 — Page 3/4 filter drawer parity with Page 2
- User requested Page 3 and Page 4 filter menus to behave and lay out like Page 2, including stable positions for search and the Semua/Reset/Terapkan action row, plus an X clear affordance in search fields.
- Updated Page3.html and Page4.html only. Searchable controls now use native `type="search"` fields (with autocomplete disabled), so the browser-provided clear X appears when a query is entered. Added searchable date controls to Page 3 and Page 4, matching Page 2's date menu. Existing search handlers already perform matching, auto-selection, and restore the full list when the search is cleared.
- Normalized Page 3/4 action bars to the same fixed three-column layout as Page 2 (four columns for month actions on Page 3), fixed button heights, and the same green Terapkan styling. Added explicit drawer-context rules for moved filters: in-flow menus, consistent width/scrolling, and search fields constrained to the drawer width. This prevents checklist contents from pushing or resizing the search/action controls.
- No Page 3/4 selection semantics, filter predicates, pagination, KPI calculations, data services, aggregation, FACT/INDEX builders, RAW_DATA_SALES, or deployment settings changed.
- Static validation: verify every searchable Page 3/4 input is `type="search"`; Page 3/4 date search IDs match the existing delegated handlers; action bars use stable grid columns; drawer menu and search widths are constrained. Runtime test after source sync and owner-managed Web App deployment: open Page 3 and Page 4 filters, type a query, tap the X to clear, confirm list restores without losing the selected set; verify action row stays above search and checklist without shifting, including drawer scroll and mobile portrait/landscape. GitHub Actions only syncs source; it does not deploy the Web App.


## 29 Nov 2026 — Desktop navigation stickiness and scrollbar stability
- User reported desktop page navigation scrolling away with content and a brief right-side scrollbar appearance causing a slight horizontal layout jolt during page changes.
- Root cause found in shared Index.html responsive layout: `html,body` used `overflow-x:hidden`, which can compute a vertical scrolling mechanism and interfere with viewport sticky positioning. A later navigation rule sets `.page-switch` to sticky, but the ancestor overflow context undermines the expected viewport stickiness.
- Updated shared root overflow to `overflow-x:clip` (does not create a scroll container), set the root vertical scrollbar to persistent with `overflow-y:scroll`, and retained `scrollbar-gutter:stable` to reserve its width. Body vertical overflow remains visible so the document viewport owns vertical scrolling.
- Kept desktop `.page-switch` sticky at the viewport top; added explicit flex alignment. Responsive mobile bottom-dock and landscape right-rail rules are not changed.
- No page content, filter behavior, KPI calculations, backend/data services, RAW/FACT/INDEX data, or deployment settings changed.
- Static validation: confirm the shared CSS root overflow no longer uses `overflow-x:hidden`, root scrollbar is persistent/stable, and desktop navigation retains sticky top positioning. Runtime validation after source sync and owner-managed Web App deployment: on laptop, scroll long Page 1/2/3/4 views and verify navigation stays pinned; switch between pages with different content heights and verify the right scrollbar gutter does not flash or shift content. GitHub Actions syncs source only and does not deploy the Web App.


## 29 November 2026 — UI Page 1–3 follow-up
- Page 1: Trend by Subdist memiliki switch B7/SFL; B7 memfilter SBU `B7`, SFL memfilter SBU `SAKA`. Export Excel Trend Subdist mengikuti switch aktif. Tombol switch, download, dan screenshot berada pada satu baris di header Trend. Screenshot matrix By Subdist sejajar dengan judul. Label matriks diperbarui menjadi `GRW YTD` dan `AVG YTD`; label aksi bulan menjadi `YTD`.
- Page 2: filter Jenis Sales SOO dipindah ke posisi pertama, tampil sebagai pilihan terkunci tanpa affordance dropdown; label tombol bulan diseragamkan menjadi `Pilih Bulan` (detail pilihan tetap tersedia sebagai tooltip).
- Page 3: intro OUTLETS dihilangkan; mode switch `SALESMAN`/`TIM DIRECT` tetap memetakan ke mode data SOO/SO yang telah ada; filter metric VALUE/KARTON dan tombol SUBDIST ditambahkan; KPI memakai AO (unique active customer), bukan EC; satu tabel Top 30 customer menampilkan bulan terpilih, ACT YTD, AVG YTD, GRW YTD, GRW vs LM, GRW vs L3M, dan CTR.
- Page 3 growth membandingkan YTD terhadap tahun sebelumnya pada bulan terpilih; GRW LM membandingkan bulan terakhir terpilih terhadap bulan sebelumnya; GRW L3M membandingkan bulan terakhir terhadap rerata 3 bulan sebelumnya. Nilai bulanan mengikuti pilihan VALUE/KARTON.
- Scope dibatasi pada `Index.html`, `Scripts.html`, `Page2.html`, `Page2Scripts.html`, `Page3.html`, `Page3Scripts.html`, `Page3Service.gs`, dan handoff. Tidak mengubah RAW_DATA_SALES, P2_EVENT_INDEX, P34_EVENT_FACT builder, atau deployment.
- Validasi runtime visual dan angka tetap perlu dilakukan setelah sinkronisasi/deployment; periksa khusus kecocokan mapping SBU B7/SAKA serta perbandingan GRW terhadap data LY.

- Follow-up QA correction: Page 3 uses a hidden mode state for the SALESMAN/TIM DIRECT header switch (the redundant visible Jenis Sales dropdown is removed); the Page 1 Trend header wrapper is balanced so the title, B7/SFL switch, download, and screenshot share one aligned heading row.

- AO validation refinement: AO dihitung dari outlet unik yang memiliki transaksi pada periode bulan terpilih (bukan jumlah baris/EC dan bukan bergantung pada nilai rupiah/karton yang non-zero). Data bulan pembanding di luar pilihan bulan tetap dibaca untuk menghitung GRW LM/L3M, tetapi tidak ikut total YTD atau AO periode terpilih.

- Table QA styling: seluruh matrix Page 1 memakai header abu terang, gridline tipis, hover lembut, angka rata kanan, kolom label sticky, grand total abu netral, dan scroll horizontal terisolasi agar kolom tidak saling menimpa. Page 3 hanya menampilkan outlet aktif pada periode terpilih; AO tidak memasukkan akun yang hanya memiliki transaksi LY.


## 29 November 2026 — Page 1–3 refinement: dashboard screenshot, monthly subdist matrix, customer trend, VALUE KPIs
- Page 1 summary screenshot: added a camera action next to the SOO/SO switch. It captures the Page 1 executive KPIs, SBU achievement, Product Focus Monthly/Quarterly, monthly sales trend chart, and all three donut charts. Matrix tables and other pages are excluded. Canvas copies are matched by element ID so hidden Page 2/3/4 canvases cannot shift the Page 1 chart image mapping.
- Page 1 By Subdist matrix: inserted Jan–Dec monthly actual values before Target MTD; ACT MTD is removed because the current month is represented by its month column. Month columns after the last YTD month are hidden using the same cumulative visibility rule as Trend by Subdist. Grand Total monthly cells use the full selected Page 1 population.
- Page 1 matrix actions: added Excel download controls to By Subdist, By Category, By Subbrand, and By Brand; existing Trend download and screenshot controls remain. Action buttons share the same 34px icon geometry and align to the right edge of their matrix heading.
- Page 1 matrix sticky layers: unified wrapper isolation, horizontal/vertical overflow, sticky header, frozen first column, and sticky Grand Total stacking. Grand Total retains semantic colors for %ACH MTD, %ACH YTD, GRW YTD, GRW vs LM, GRW vs L3M, CTR, and %BE. This is scoped to the Page 1 matrix panels.
- Page 2: added a Trend Customer Bulanan table. Backend aggregation uses every eligible outlet under the active Year/Month/Date/PIC/Subdist/Brand/Subbrand/Category filters; only the visible list is limited to Top 25, sorted separately for VALUE and KARTON. Each outlet's CTR and the Grand Total denominator use all eligible outlets, not just the displayed Top 25. Monthly Grand Total cells are sourced from all-outlet monthly totals. Added the VALUE/KARTON switch, customer search, Excel export, and screenshot controls in the title row.
- Page 2 customer filter drawer: the current filter card already contains no Customer picker, so no customer drawer control remains; customer search is provided in the Trend Customer heading instead. Page 2 cache namespaces were advanced to schema 4 so old cached payloads cannot omit customerTrend.
- Page 3: Total Value, AVG YTD, AVG L3M, and all three growth calculations use VALUE. The VALUE/KARTON switch remains for monthly table display and ACT YTD display; AVG YTD remains formatted as VALUE. SUBDIST pills are positioned directly below the KPI row.
- Page 3 mode logic: SALESMAN keeps the existing SOO grouping/entity path and filters TEAM values containing SALESMAN; TIM DIRECT keeps the existing SO path and filters TEAM values containing MOTORIS or CANVASER. Source column is TEAM in P34_EVENT_FACT (zero-based index 13).
- Page 2/3 freeze-pane CSS is scoped to their own view roots. Page 1 matrix CSS is scoped to Page 1 matrix panels. No broad unscoped table rules were added.
- Files changed in this follow-up: Index.html, Scripts.html, Styles.html, Page2.html, Page2Scripts.html, Page2Service.gs, Page3.html, Page3Scripts.html, Page3Service.gs, Page4.html, and this handoff.
- No changes to RAW_DATA_SALES, P2_EVENT_INDEX, P34_EVENT_FACT builders, incremental refresh, or deployment settings. GitHub Actions clasp push sync is separate from the owner-managed Web App deployment. Static inspection has been performed; real browser validation and numeric reconciliation are still required after deployment.

- CSS leakage audit follow-up: narrowed the ChatGPT-light theme's table, Grand Total, semantic status colors, matrix icon, filter control, and Page 1 card rules to their intended roots. Shared app-shell rules (body, navigation, drawer) remain shared; Page 2/3 table rules are isolated under #page2View/#p3View. This prevents generic table/th/td/Grand Total rules from restyling unrelated page tables.

- Page 2 CARTON accuracy safeguard: P2_OUTLET_FACT contains VALUE and SOURCE ROWS, not CARTON. Therefore the KARTON switch now requests carton totals from the existing validated P34_EVENT_FACT adapter on demand; it never treats SOURCE ROWS as carton quantity. The response is merged into the current customer trend and invalidated whenever filters change. This does not rebuild or modify P34_EVENT_FACT.

- Freeze-pane coverage was extended to the existing Page 2 Trend Pareto table, the new Page 2 Customer Trend, Page 3 outlet matrix, and both Page 4 SKU matrices. Each view now has a scoped sticky header/first-column/Grand Total z-index stack; Page 4 uses a bounded internal scroll area so its Grand Total can remain visible during vertical and horizontal movement.
- Page 1 summary screenshot preserves Product Focus headings and also copies canvases without IDs by matching the remaining Page 1 canvas order after excluding hidden pages and matrix panels.
- Page 1 By Subdist table geometry was reconciled: 25 headers, 25 colgroup columns, 25 cells per data/Grand Total row, and a 25-column empty state after removing ACT MTD and adding Jan–Dec.

- Final CSS base cleanup: legacy Page 1 table/th/td/Grand Total rules are now scoped to Page 1 matrix panels rather than applying globally. Header/banner rules target the app header; Page 1 card/filter layout rules target main.wrap or the filter drawer; Page 2, Page 3, and Page 4 freeze-pane rules remain scoped to their view roots.

- Hotfix for Apps Script HTML parsing error: moved the large `mantulUnifiedResponsiveLayout` inline `<style>` block (48 KB) from `Index.html` into the shared `Styles.html` include. `Index.html` now references the responsive styles only through `include('Styles')`, avoiding a large second inline style block during `HtmlService` template evaluation. No data logic or deployment settings changed.

- Critical HTML hotfix: repaired four malformed Page 1 matrix action groups in `Index.html` (By Subdist, By Category, By Subbrand, By Brand). Each had a duplicated `<button>` opening tag and an orphaned screenshot-button attribute string after the download button. Rebuilt each as two valid sibling button elements. Static checks confirm no nested/duplicated button openings or orphaned screenshot-button attributes in Index.html, Page2.html, Page3.html, or Page4.html.

## 2026-11-30 — Audit follow-up and staged corrections

User approved the audit findings and asked to execute fixes in the agreed order. This pass records the following source changes on `perf/page2-single-pass`:

### Stage 1 — KPI, Grand Total, and matrix interaction
- Page 1 By Subdist Grand Total Actual YTD is now calculated directly from the filtered current-year rows and selected YTD months, rather than relying on the generic metric helper's returned `actual` field. This targets the reported blank Grand Total value.
- Added consistent row-hover highlighting to Page 1 matrix panels and Page 2, Page 3, and Page 4 table rows. Grand Total rows retain their own background.
- Page 1 KPI ACH already uses the established `achClass` thresholds; GRW KPI uses positive/negative/neutral classes. Existing screenshot controls were left intact; browser-level screenshot verification is still pending.

### Stage 2 — Page 3
- KPI strip is now a seven-column desktop grid for AO, Total Value, AVG YTD, AVG L3M, GRW LM, GRW L3M, and GRW YTD. Responsive layouts collapse to four columns and then two columns.
- SUBDIST pills were moved out of the KPI container and placed directly above the customer matrix, balanced as eight columns on desktop and four on smaller screens.
- GRW KPI and table/Grand Total growth cells now receive positive, negative, or neutral classes. CTR cells and Grand Total CTR use the contribution color bands.
- Page 3 service now interprets selected months cumulatively: selecting a later month displays January through that month. Returned table rows and page-size default are now 25.
- Team mode continues to classify from the source `TEAM` field: SALESMAN contains `SALESMAN`; TIM DIRECT contains `MOTORIS` or `CANVASER`. The exact live total (including the user's ~Rp216m expectation) still requires reconciliation against the active P34 event data in the browser/Sheet.

### Stage 3 — Page 2
- Customer selection was removed from the Trend Customer matrix heading and added to the existing Page 2 filter collection/drawer. It uses the same Semua, Reset, Terapkan, and search interaction pattern as other filters.
- Customer search changes only the draft checklist; the table does not update until Terapkan is clicked.
- Customer option list is built from the full customer population and remains available after applying a subset.
- Page 2 Trend Customer now includes ACT YTD, AVG YTD, AVG L3M, GRW LM, GRW L3M, GRW YTD, and CTR, with Grand Total calculations and contribution/growth colors.
- VALUE aggregation now retains prior-year monthly values for YTD comparison and previous-month/three-month comparisons. CARTON aggregation applies the same calculations from P34_EVENT_FACT, including year-boundary comparisons.
- The table still ranks the top 25 from the current filtered outlet population; Grand Total and CTR denominator are calculated from that full population, not just the 25 displayed rows.

### Static validation and limitations
- JavaScript syntax checks passed for `Scripts.html`, `Page2Scripts.html`, and `Page3Scripts.html`; Apps Script syntax checks passed for `Page2Service.gs` and `Page3Service.gs`.
- Static checks confirm Page 3 25-row limit, cumulative month range, SUBDIST placement, Page 2 customer drawer wiring, added metrics, and no duplicated nested button openings in the four page HTML files.
- No RAW_DATA_SALES, P2_EVENT_INDEX, P34_EVENT_FACT builder, or deployment configuration was changed.
- No browser automation or live spreadsheet calculation was available during this pass. Confirm the ~Rp216m TIM DIRECT total, screenshot output, scroll/freeze panes, and live Grand Total figures after Apps Script sync. Do not treat static checks as live-data validation.

## 2026-11-30 — Audit correction after user reported incomplete application
A second source-level audit found Page 3 customer-row CTR had no contribution color class, and the Page 3 Grand Total GRW YTD / GRW LM / GRW L3M cells were plain text with no positive/negative/neutral classes. Corrected `Page3Scripts.html`:
- Customer CTR cells now use the existing contribution thresholds (`cc`).
- Grand Total growth cells now use the existing growth class helper (`gc`).
- Grand Total CTR uses the blue 100% contribution class.
Verified Page 3 KPI summary calculations in `Page3Service.gs` are explicitly VALUE-based (`valueOf`, `totals.value`, `curTotal=totals.value`), independent of the VALUE/KARTON table metric toggle. The row-level ACT YTD and month columns remain metric-switch dependent as intended for the matrix.
Outstanding validation: reconcile TIM DIRECT actual sales and customer population to source TEAM values; validate deployed Page 3 row counts/filters; browser-test screenshot controls and scroll/frozen columns; verify all Page 1 KPI cards render their proper classes, not just that helper functions exist. Page 2 Grand Total CTR is already explicitly styled as 100% blue, while row CTR uses the contribution threshold helper.

## 2026-11-30 — Page 1 focused correction

User clarified the remaining Page 1 requirements. Changes made:

1. Dashboard screenshot: `captureDashboardSummaryPng()` now removes the `.section-title` element from the cloned screenshot. This excludes the "SALES PERFORMANCE" strip and the selected month labels (Jan–Nov 2026) from the screenshot while preserving KPI, SBU performance, Product Focus, trend chart, and three donut charts.
2. KPI percentage colors: Page 1 `% ACHIEVEMENT` and `% ACH MTD` already receive `achClass` in render logic; SBU achievement and CTR already receive `achClass` / `ctrClass`. Added explicit Page 1 KPI/SBU CSS color rules for each existing level:
   - ACH: >=110 blue; >=95 dark green; >=85 light green; >=75 orange; below 75 red.
   - CTR: >=25 blue; >=10 dark green; >=5 light green; >=3 orange; below 3 red.
   - GRW retains positive/negative/neutral green/red/neutral logic.
3. By Subdist Grand Total: changed Actual YTD aggregate to sum the already-filtered current-year dataset (`data`) across selected YTD months, rather than re-filtering the raw `rows` collection separately. Monthly Grand Total values continue to sum the filtered source rows by year/type/month and active filters.
4. Matrix row hover: strengthened Page 1 hover selectors so every data cell, including the sticky first column, receives the same highlight. Grand Total retains its own fixed neutral background.
5. Monthly table sizing: Page 1 matrix wrappers are explicitly constrained to panel width with horizontal and vertical scrolling; tables use fixed layout and the existing column widths, keeping Jan–Dec columns consistent and allowing horizontal scroll.

Files changed in this pass: `Scripts.html`, `Styles.html`, `HANDOFF_MANTUL.md`.
No data processing/index builders, spreadsheet tabs, Page 2–4 business logic, or deployment settings were changed.

Validation note: static source inspection only. Confirm Grand Total values against live filtered totals and test horizontal scrolling, sticky columns, hover, and screenshot in the deployed browser. Screenshot exclusion and CSS are source changes; no live browser screenshot was captured in this pass.


## 2026-11-30 — Perbaikan warna KPI dan SBU Page 1
- Audit screenshot live yang dikirim user menunjukkan angka % ACH KPI utama, % ACH MTD, % ACH pada kartu SBU, dan CTR kartu SBU masih hitam.
- Audit source menemukan JavaScript sudah mengisi class `achClass()` dan `ctrClass()` pada elemen yang benar. Penyebab warna tidak tampil adalah selector CSS memakai `#page1View`, sedangkan markup Page 1 tidak memiliki ID tersebut; root yang benar adalah `main.wrap`.
- `Styles.html`: selector warna KPI dan SBU diarahkan dari `#page1View` ke `main.wrap`. Tidak mengubah rumus, threshold ACH/CTR, GRW, atau logika Page 2–4.
- Ekspektasi tampilan sesuai threshold existing: ACH 89,9% hijau muda; ACH MTD 53,9% merah; ACH SBU 55,5% dan 51,8% merah; CTR SBU 59,1% dan 40,9% biru.
- Validasi statis selector setelah perubahan: dilakukan; browser/live validation tetap menunggu sinkronisasi source dan deployment versi Web App oleh pemilik Apps Script.


## 2026-11-30 — Page 1 KPI/CTR color selector root-cause fix

User-provided screenshot showed the Page 1 main % Achievement KPI, SBU % ACH, and SBU CTR values remained black. Audit identified the cause:
- Previous CSS rules were scoped to `#page1View`, but `Index.html` renders Page 1 directly inside `main.wrap`; no element with ID `page1View` exists.
- A later theme rule sets `main.wrap .kvalue` text color with `!important`, so semantic color rules must use a more specific selector to override it.

Correction:
- Added selectors anchored to the actual DOM: `main.wrap .kpis .kvalue.ach-*`, `main.wrap .sbu-stats .sbu-stat b.ach-*`, and `main.wrap .sbu-stats .sbu-stat b.ctr-*`.
- Also covered Product Focus ACH values (`.pf-ach.ach-*`) and retained positive/negative GRW colors.
- Existing `achClass()` / `ctrClass()` thresholds and all calculation logic are unchanged.

Files changed: `Styles.html`, `HANDOFF_MANTUL.md`. No Page 2–4 logic, data, backend, index builders, spreadsheet tabs, or deployment settings changed.

Validation: confirmed the Page 1 DOM structure from `Index.html` and confirmed the renderer assigns semantic classes to KPI, SBU, and Product Focus values. Browser rendering still needs confirmation from the deployed app; GitHub Actions source push is not the same as publishing a new Web App deployment version.


## 2026-11-30 — Isolasi root Page 1 untuk selector tampilan
- Audit markup memastikan Page 1, Page 2, Page 3, dan Page 4 berada di dalam `main.wrap`, tetapi Page 2–4 baru dimasukkan setelah seluruh markup Page 1.
- `Index.html`: membungkus hanya filter dan seluruh konten Page 1 dengan `#page1View`; include Page 2–4 tetap berada di luar wrapper agar aturan CSS Page 1 tidak bocor ke halaman lain.
- Fallback pencarian filter di drawer diperbarui dari `main.wrap > .filters` menjadi `#page1View > .filters` karena filter Page 1 sekarang berada di dalam wrapper khusus.
- Dengan root yang benar, selector Page 1 untuk warna KPI/SBU, hover seluruh baris termasuk sticky first column, lebar kolom, dan horizontal scroll kini memiliki target DOM yang valid.
- Tidak mengubah data, rumus KPI, backend, atau logika Page 2–4.
- Validasi struktur markup dan browser/live validation menunggu sinkronisasi serta deployment versi Web App oleh pemilik Apps Script.


## 2026-11-30 — Hide Page 1 filter panel from page canvas

- User's live screenshot showed Page 1 filters (year, month, PIC, Subdist, Brand, Subbrand, Category) still visible above the dashboard, even though the shared Filter Drawer exists.
- Root cause confirmed in `Index.html`: the drawer script moves the active filter element only when the user clicks the Filter button. Before the first click, Page 1's `#page1View > .filters` remains in its original position inside the main page.
- `Styles.html`: hide only the direct Page 1 filter panel while it is in `#page1View`; once JavaScript moves the same DOM node into `#mantulFilterDrawer`, the drawer-specific rule displays it as a grid. Closing the drawer restores the node to its original parent, where it remains hidden.
- Filter inputs, event handlers, IDs, selections, calculations, and Page 2–4 behavior are unchanged. No backend, data, index builder, or deployment settings changed.
- Validation: source-level selector/DOM-flow inspection. User should verify the page opens without inline filters and the Filter icon still opens the full Page 1 filter set after GitHub Actions sync and Apps Script Web App redeployment.


## 2026-11-30 — Fix Page 1 BY SUBDIST monthly values and Grand Total

- User screenshot showed the BY SUBDIST GRAND TOTAL row rendering 0 for monthly JAN–NOV even though Subdist parent rows contained non-zero values.
- Root cause addressed: monthly row values and the Grand Total were re-aggregated from global `rows` while separately reapplying filter predicates, duplicating filtering logic and risking divergence from the already-filtered current-page dataset.
- `Scripts.html`: within `renderMatrix('d','matrixSubdist',...)`, monthly values for parent/subordinate rows and the Grand Total now aggregate from the same `data` array produced by `filtered(y,'ALL')`. The data array already reflects year, SO/SOO, selected Subdist, product filters (Brand/Subbrand/Category), and PIC. Row-specific Subdist/SBU conditions are applied on top of that dataset.
- YTD Grand Total continues to sum the same filtered dataset for selected YTD months. Targets, achievement, growth, CTR, BE, and other matrix calculations are unchanged.
- Scope: Page 1 BY SUBDIST monthly display only. No Page 2–4 logic, backend, RAW_DATA_SALES, FACT/INDEX builders, or deployment settings changed.
- Validation: source-level aggregation consistency check; live value reconciliation still requires Apps Script Web App redeployment and user verification.


## 2026-11-30 — Export numeric values without compact suffixes

- User requested every download icon to export actual numeric values, never abbreviated display strings such as M, jt, or Rb.
- Audited all Excel download icons: Page 1 matrix downloads use `downloadMatrixExcel`; Page 1 trend exports build worksheets from underlying numeric sales/target records; Page 2 Customer Trend export also uses numeric source values. Page 3 and Page 4 currently have no Excel download icon.
- `Scripts.html`: changed `downloadMatrixExcel` to build the workbook from table cell values converted into numeric Excel cells. Indonesian decimal/grouping notation is parsed; compact suffixes `M`/`jt`/`juta` are expanded by 1,000,000 and `Rb`/`ribu` by 1,000. Percentages are exported as numeric percentage-point values without the percent sign. Text labels and N/A remain text.
- Existing trend exports on Page 1 and Page 2 already construct sheets from numeric data values and are unchanged.
- Scope: Excel exports only. On-screen display, dashboard calculations, backend, Page 2–4 behavior, RAW_DATA_SALES, FACT/INDEX builders, and deployment settings unchanged.
- Validation: static inspection of all download icon handlers and parser syntax; downloaded workbook should be checked by user after Apps Script Web App redeployment.


## 2026-11-30 — Correct Excel downloads to use full-precision source values

- User clarified that converting abbreviated display strings (e.g. `34,79 M`) into an estimated amount is NOT acceptable. The exported value must preserve the original unrounded numeric value (e.g. `34,789,560`).
- The earlier compact-suffix parser approach was superseded and removed from `downloadMatrixExcel`.
- `Scripts.html` / Page 1 matrix exports:
  - `renderMatrix()` now attaches each numeric value used in the matrix to a hidden-in-display `data-export-value` attribute before applying compact `fmt()` formatting.
  - `downloadMatrixExcel()` reads that raw numeric attribute and writes a numeric Excel cell. It no longer tries to reverse engineer the source amount from `M`, `Jt`, or `Rb` text.
  - Applies to Page 1 matrices using `downloadMatrixExcel`: By Subdist, By Category, By Subbrand, and By Brand. The existing active filters and matrix calculations determine the exported values.
- Other existing Excel download handlers were audited:
  - Page 1 Trend By Subdist and Trend Category & Brand aggregate directly from unformatted numeric `rows` and numeric `targetRows`; retained.
  - Page 2 Trend Customer export reads numeric `p2Data.customerTrend` fields (VALUE/KARTON); retained.
  - No Excel download icon exists on Page 3 or Page 4 at this point.
- Export scope is Excel downloads only. Dashboard display formatting, KPI logic, backend services, Page 2–4 calculations, RAW_DATA_SALES, P2_EVENT_INDEX, P34_EVENT_FACT, and deployment settings are unchanged.
- Validation: Page 1 matrix source now carries raw numeric values to the exporter; JavaScript syntax check passed. A real downloaded workbook still needs verification after source sync and Apps Script Web App redeployment.
- Handoff: Page 1 work remains subject to user download verification. Next development focus after that confirmation is Page 2, then Page 3 and Page 4.


## 2026-11-30 — Page 1 BY SUBDIST: show all Subdist rows; DB BAC last and single

- User requested the BY SUBDIST matrix to show all rows for easier analysis, with DB BAC as the final row only because its values duplicate SBU B7.
- `Scripts.html` / `renderMatrix('d','matrixSubdist',...)`:
  - Keeps all Subdist keys found in the active filtered dataset and applicable target rows.
  - Sorts DB BAC to the bottom after all other Subdist rows.
  - Renders DB BAC as one standalone parent row and suppresses its duplicate B7/SAKA child rows; DB BAC values are retained in that single row.
  - Other Subdist rows continue to show their B7 and SAKA subordinate rows.
- Scope: Page 1 BY SUBDIST presentation only. No sales values, calculations, filters, download logic, Page 2–4 logic, backend, RAW_DATA_SALES, FACT/INDEX builders, or deployment settings changed.
- Validation: static source and JavaScript syntax checks; visual confirmation requires Apps Script Web App redeployment.


## 2026-11-30 — Clarification: increase BY SUBDIST table height, restore row layout

- User clarified the request was about the vertical height of the BY SUBDIST table viewport, not changing the number/order/hierarchy of Subdist rows.
- Reverted the immediately preceding Scripts.html presentation changes:
  - Restored original Subdist sorting (descending by value).
  - Restored B7 and SAKA child rows for DB BAC like other Subdist rows.
  - No special DB BAC-last ordering or single-row treatment remains.
- `Styles.html`: increased `#bySubdistWrap` visible vertical area from a viewport capped at 72vh/760px minus 36px to `min(82vh, 900px)`; mobile override increased from 68vh minus 36px to `min(78vh, 820px)`. This exposes more rows at once while retaining vertical scrolling if content exceeds the viewport.
- Data, formulas, filters, numeric exports, and all other matrices/pages are unchanged.
- Validation: source-level checks and JavaScript syntax check; visual result requires Web App redeployment.


## 2026-11-30 — Perbaikan Page 1 DB BAC dan Page 2 Customer Trend

- Page 1 BY SUBDIST: hanya baris subordinat SAKA untuk Subdist `DB BAC` yang disembunyikan. Baris induk DB BAC dan baris B7 tetap tampil; Subdist lain tetap menampilkan B7 dan SAKA. Tidak mengubah nilai agregat, target, growth, CTR, atau filter.
- Page 2 TREND CUSTOMER BULANAN:
  - Filter Customer dipindahkan dari kumpulan filter Drawer ke baris aksi di samping judul matrix. Trigger tampil sebagai kotak `Pilih Customer` tanpa label CUSTOMER; menu menyediakan judul `Semua Customer`, tombol Semua/Reset/Terapkan, dan pencarian Cari Customer.
  - Kolom GRW LM, GRW L3M, GRW YTD, dan CTR pada baris customer serta Grand Total menggunakan kelas warna teks saja; tidak memberi fill warna pada sel metrik.
  - Backend Customer Trend VALUE dan KARTON sekarang mengirim seluruh customer yang memiliki nilai periode/tahun lalu, bukan hanya Top 25. Tabel menampilkan seluruh baris, dengan Grand Total tetap di bawah dan sticky header/kolom dipertahankan.
  - Export Excel Customer Trend kini menggunakan nama sheet Customer Trend dan penamaan file all-customer.
- Files changed: `Scripts.html`, `Page2.html`, `Page2Scripts.html`, `Page2Service.gs`, `Styles.html`, `HANDOFF_MANTUL.md`.
- Validation scope: static source checks and JavaScript syntax checks only. Because all customer rows are now sent to the browser, payload size/render time should be checked on the deployed dashboard; no live browser or spreadsheet verification was performed. No RAW_DATA_SALES, P2_EVENT_INDEX/P34_EVENT_FACT builder, or deployment settings were changed.


## 2026-11-30 — Page 2 Customer Trend: CSS, Top 25, color standards
- `Styles.html`: corrected the Page 2 Customer Trend CSS leak. The appended CSS block had been placed after the preceding `</style>`, so Chrome rendered the declarations as visible text. The full block is now wrapped in `<style id="p2-customer-trend-final">`.
- Customer Trend header controls are now forced into one desktop horizontal row: title on the left; `[Pilih Customer] [VALUE] [KARTON] [Download] [Screenshot]` on the right. The picker is immediately before VALUE. On narrow/mobile layouts the controls stack responsively.
- Page 2 VALUE Customer Trend now sends and renders only the 25 highest-value outlets. The customer picker options match those 25 displayed outlets. Grand Total and CTR denominator still use the full filtered customer population, so Top 25 CTR remains each outlet's contribution to all active outlets, not just the displayed 25.
- Page 2 KARTON Customer Trend likewise returns/displays the 25 highest-carton outlets; carton Grand Total and CTR denominator remain based on the full filtered population.
- GRW LM/L3M/YTD text colors follow Page 1 semantic colors: positive green, negative red, zero/missing neutral. CTR uses the same Page 1 thresholds: >=25 blue, >=10 dark green, >=5 light green, >=3 orange, below 3 red. These metric cells use text color only, not conditional fill. Grand Total CTR now uses the same blue CTR class for 100%.
- Files changed in this correction: `Styles.html`, `Page2Service.gs`, `Page2Scripts.html`, `HANDOFF_MANTUL.md`. No Page 1 source, sales formulas, RAW_DATA_SALES, facts/indexes, or deployment settings changed in this correction. The existing Page 1 DB BAC/SAKA child-row exclusion remains in `Scripts.html`.
- Validation to perform: static JavaScript syntax checks, verify all `<style>` tags close correctly, then wait for Actions source push and visually verify after the owner deploys the new Apps Script Web App version. Check payload/render timing with Top 25 and confirm full-population Grand Total/CTR.

## 2026-11-30 — Page 2 Trend Customer follow-up (Top 25, controls, colors)

- Screenshot audit: visible CSS text above the dashboard is a style-parsing/deployment symptom, not intended page content. The Page 2 Customer Trend CSS rules are kept inside a dedicated <style id="p2-customer-trend-final"> block in Styles.html; verify the newly pushed source is included in the Apps Script deployment before judging the live page. Do not paste CSS declarations into page body markup.
- Page 2 Trend Customer controls are ordered horizontally: VALUE / KARTON switch, Pilih Customer, Excel, Screenshot. The customer picker has no extra label; its menu retains Semua Customer, Semua, Reset, Terapkan, and Cari Customer. Mobile uses a compact responsive row.
- Customer Trend table is limited to the 25 largest contributors, separately ranked for VALUE and KARTON. The picker options still include the full customer list so the user can select customers beyond the default Top 25. CTR for each displayed customer is calculated against the full eligible customer population (or the selected customer population when the customer filter is applied), not merely the displayed 25 rows. Grand Total remains the total of the full eligible/selected population.
- Page 2 GRW LM / GRW L3M / GRW YTD use Page 1 semantic growth colors: positive green, negative red, neutral grey. CTR uses the same thresholds as Page 1: >=25 blue, >=10 dark green, >=5 light green, >=3 orange, below 3 red. These are text colors only; no percentage-cell fill. Page 2 KPI CTR class is separated from the Customer Trend CTR class to prevent duplicate function declarations overriding the KPI color rule. There is no %ACH column in the Customer Trend matrix; if an ACH metric is introduced, use Page 1 bands: >=110 blue, >=95 dark green, >=85 light green, >=75 orange, below 75 red.
- Page 2 table shows 25 rows, so its viewport remains auto-height without a 520px cap; sticky header/first column/Grand Total behavior is retained.
- Page 1 DB BAC: retain DB BAC parent and B7 child; hide only SAKA child under DB BAC.
- Files changed in this follow-up: Page2.html, Page2Scripts.html, Page2Service.gs, Styles.html, HANDOFF_MANTUL.md. No source spreadsheet, event index, fact builder, or deployment configuration changed.
- Validation performed: static source inspection and JavaScript syntax parsing. This does not prove the browser rendering or live deployment is correct; publish a new Apps Script Web App version and verify the CSS no longer appears as text, controls align, Top 25 VALUE/KARTON both work, and colors match Page 1.

## 2026-11-30 — Page 2 Customer Trend controls, Grand Total, monthly chart

- Customer Trend header control order is now [Pilih Customer] [VALUE] [KARTON] [Download] [Screenshot].
- Customer picker reuses the same Page 2 drawer filter trigger/menu patterns: trigger, Semua, Reset, Terapkan, search, checkbox list. Trigger label uses the shared p2UpdateTrigger helper: when 3 customers are checked it displays '3 dipilih'; no selection/all selected displays 'Pilih Customer'. Applying the selection calls the existing page2Apply flow.
- Customer filter values are already supported by Page2Service.gs for both VALUE customerTrend and CARTON trend service. The selected customer set is applied server-side, so table, Grand Total, and chart monthly totals use the same customer filter.
- Grand Total row now uses the Page 1 monthly matrix light blue-gray highlight treatment (#e8eef8) and navy text, with a stronger top border. The Grand Total VALUE cell is explicitly bold/navy; GRW LM/L3M/YTD keep semantic green/red/neutral text classes; CTR 100% uses the Page 1 CTR blue class. No metric cell fill is introduced beyond the row highlight.
- Added GRAFIK TREN BULANAN directly below the Customer Trend table. It is a monthly bar chart built from the exact same filtered monthlyTotals used by the table and follows the VALUE/KARTON switch. Changing customer selection and pressing Terapkan refreshes both table and chart from the filtered server payload; changing VALUE/KARTON updates the chart from the corresponding monthly totals.
- Files changed in this follow-up: Page2.html, Page2Scripts.html, Styles.html, HANDOFF_MANTUL.md. Page2Service.gs, source data, event indexes/facts, and deployment configuration were not changed.
- Validation required: static JavaScript parsing, check style-tag balance and HTML control order. Browser rendering and chart interaction still require Apps Script Web App redeployment and user verification.
## 2026-11-30 — Page 2 Customer Trend chart matches Monthly Trend matrix + Grand Total row

- Customer Trend chart now follows the existing Page 2 MATRIX GRAFIK DAN TABEL > TREND BULANAN pattern: two monthly series, LY (muted grey) and current year (blue), with a bottom legend and compact monthly value labels.
- For VALUE, series are labelled Omset LY and Omset [selected year]. For KARTON, series are Karton LY and Karton [selected year]. The LY series uses customerTrend.lyMonthlyTotals for VALUE and cartonLyMonthlyTotals for KARTON; current-year series use monthlyTotals/cartonMonthlyTotals. Both series use the exact customer-filtered totals underlying the table.
- Chart insight strip now matches the six-card monthly matrix layout: ACT YTD, AVG YTD, AVG L3M, GRW LM, GRW L3M, GRW YTD. VALUE numbers use the shared compact M / Jt / Rb formatter. Growth cards use positive green, negative red, neutral grey text. The insights are refreshed together with table rendering and the VALUE/KARTON switch.
- Customer Trend Grand Total belongs at the bottom, matching Page 1 monthly matrix order (Page 1 appends GRAND TOTAL after detail rows). The prior first-column sticky-cell rule overrode the Grand Total fill, causing its first cell to look different. A higher-specificity rule now forces every Grand Total cell including the sticky first column to the same #e8eef8 fill, with navy text and a top border. The whole row is sticky at the bottom while scrolling; GRW/CTR semantic text colors remain.
- Files changed in this follow-up: Page2.html, Page2Scripts.html, Styles.html, HANDOFF_MANTUL.md. No Page2Service.gs calculations, source data, event indexes/facts, or deployment settings changed.
- Validation: Page2Scripts JavaScript syntax OK; verified VALUE and KARTON LY monthly aggregates exist in service; checked both chart series, six insight labels, compact value formatter, sticky Grand Total first-cell fill, and balanced Styles.html style tags. Browser rendering/live deployment still needs owner deploy and visual verification.
 
## 2026-11-30 — Page 2 Grand Total hover parity with Page 3

- Compared Page 3 `#p3TrendTable tr.p3-total` against Page 2 Customer Trend `tr.p2-customer-grand-total`.
- Page 3 uses a neutral grey Grand Total base (#eceff1) and soft amber hover (#fff1cc) across the complete row.
- Page 2 already had a Grand Total hover selector, but later sticky first-column background rules could override the hover color on the frozen first cell. Added a final, narrowly scoped CSS rule in `Styles.html` so all Customer Trend Grand Total cells, including the sticky first cell, use the same #fff1cc hover background as Page 3.
- Preserves Page 2 normal Grand Total base color (#e8eef8), sticky behavior, semantic GRW/CTR text colors, and all calculations.
- No Page 3 source, backend services, source data, event indexes/facts, or deployment settings changed.
- Static source inspection only; confirm visual hover after the owner deploys the latest Apps Script Web App version.


## 2026-11-30 — Page 2 Customer Trend pagination (25 rows × 16 pages)

- Customer Trend VALUE and KARTON rankings now retain up to 400 ranked customers on the server payload, sorted by metric descending with customer name as a deterministic tie-breaker. This supports 16 pages at 25 rows per page.
- The table renders only the current 25-row slice. Previous/Next and numbered page controls navigate within the available pages (maximum 16); switching VALUE/KARTON resets to page 1. Page state is clamped when the available result count changes.
- Grand Total, monthly totals, GRW, and chart insights continue to use the full filtered customer population, not the current page or 400-row display cap. CTR on each row continues to use the full eligible customer denominator. No calculations or backend filters were changed; only the ranked display payload cap increased from 25 to 400.
- Customer picker options remain the full customer list; page navigation does not change selected filters. Chart continues to represent full filtered monthly totals, not just the visible page.
- Files changed: Page2Service.gs, Page2Scripts.html, Page2.html, Styles.html, HANDOFF_MANTUL.md. No Page 1, Page 3, Page 4, raw data, event index/facts, or deployment settings changed.
- Validation required: JavaScript syntax parsing, HTML/style tag balance, verify VALUE/KARTON pagination and 16-page cap, and visual check after the owner deploys the latest Apps Script Web App version.


## 2026-11-30 — Page 2 Customer Trend insight color cascade fix

- CSS audit confirmed the GRW insight values received their positive/negative/neutral class from Page2Scripts.html, but the color overrides in Styles.html had lower specificity than the navy base selector for `.p2-customer-trend-insights .p2-insight b`. Both used !important, so navy won in the cascade.
- Replaced the weak overrides with explicit selectors targeting the insight value element: `.p2-customer-trend-insights .p2-insight b.p2-growth-text-*`. GRW now has sufficient specificity for positive green (#16866a), negative red (#d04444), and neutral grey (#718096).
- ACT YTD, AVG YTD, and AVG L3M remain navy intentionally because they are numeric amounts/averages, not percentages. CTR thresholds remain confined to table CTR cells; no CTR class is applied to those three indicators. Existing chart bars remain LY grey and CY blue.
- The generic insight styles in Page2.html remain as shared base styles for monthly/daily insight cards; Styles.html supplies the more specific Customer Trend card overrides. This is intentional layering, not a destructive duplicate. Only the previously ineffective GRW color overrides were corrected.
- Files changed: Styles.html and HANDOFF_MANTUL.md. No calculation, Page 1, Page 3, Page 4, source data, or deployment setting changed.
- Validation: check style-tag balance and selector presence; visual confirmation still requires the owner to publish the latest Apps Script Web App version and inspect the bottom Customer Trend insights.


## 2026-11-30 — Page 2 Customer Trend numeric table and compact percentage columns

- VALUE mode in the Customer Trend table now displays full numeric values with Indonesian thousands separators and up to two decimal places; it no longer uses compact suffixes (Rb/Jt/M). This formatter is local to table rendering.
- Chart labels, tooltips, monthly chart insights, donut legends, and other chart formatting continue using the existing compact formatter unchanged.
- Tightened Customer Trend table cell padding and set clearer widths for Customer/Subdist/monthly numeric columns. GRW LM, GRW L3M, GRW YTD, and CTR are targeted as the final four columns with narrower widths; responsive rules tighten them further on mobile.
- Files changed: Page2Scripts.html, Page2.html, HANDOFF_MANTUL.md. No calculation, ranking, filters, Page 1, Page 3, Page 4, backend service, source data, event index/facts, or deployment settings changed.
- Validation: JavaScript syntax parse, HTML/style tag balance, and source inspection confirming table-only VALUE formatter while chart paths retain p2FmtMetric. Browser rendering and visual spacing still require owner deployment and visual verification.


## 2026-11-30 — Page 2 Customer filter: Page 3 visual parity and search behavior

- Reworked the Page 2 Customer Trend picker markup to follow the Page 3 filter component pattern while preserving its position beside VALUE/KARTON, Download, and Screenshot controls.
- Added the CUSTOMER label above the trigger; trigger geometry, border, radius, typography, and height now follow the Page 3 `.p3-filter` / `.p3-trigger` standard.
- Removed the redundant menu title. The menu now presents the three action buttons in one row (Semua, Reset, Terapkan), followed immediately by the search input and checkbox list.
- Terapkan uses the shared ChatGPT teal `#10a37f`; action button sizing, neutral styling, focus treatment, search field, and checkbox row spacing mirror Page 3.
- Customer trigger continues to show the selected count (e.g. “3 dipilih”) through the existing `p2UpdateTrigger` logic. Opening/closing the picker now updates `aria-expanded`.
- Corrected search behavior: typing filters visible customer options only and no longer checks/unchecks customer boxes as a side effect. Clearing search restores hidden options. If the customer list is rebuilt during a render, the current search term is reapplied.
- Color audit (no formula changes): Customer Trend table GRW LM/L3M/YTD detail rows and Grand Total retain Page 1 semantic text colors (positive green, negative red, neutral grey); CTR detail rows use Page 1 thresholds (>=25 blue, >=10 dark green, >=5 light green, >=3 orange, below 3 red), and Grand Total CTR is blue at 100%. No conditional cell fill is added to GRW/CTR cells. Six chart insights: ACT YTD, AVG YTD, AVG L3M remain navy numeric values; GRW LM/L3M/YTD use positive/negative/neutral text colors. Chart LY/CY series colors and chart formatting are unchanged. There is no %ACH indicator in this six-card Customer Trend strip.
- Scope: `Page2.html`, `Page2Scripts.html`, `Styles.html`, and this handoff only. No Page 3 source, calculations, ranking, backend services, Page 1, Page 4, source data, P2_EVENT_INDEX/P34_EVENT_FACT, or deployment settings changed.
- Validation: JavaScript syntax parsing passed; Styles.html has balanced style tags (9 opening / 9 closing). The Page 2 picker retains the three action controls and teal apply style; mobile trigger height and control alignment follow the Page 3 proportions. Actions workflow status is being checked. Browser appearance still requires the owner to publish the latest Apps Script Web App version and visually verify. Browser appearance still requires the owner to publish the latest Apps Script Web App version and visually verify.
## 2026-11-30 — Audit and cleanup Page 1 / Page 2 before Page 3

- Audited current Page 1 (Index.html, Scripts.html) and Page 2 (Page2.html, Page2Scripts.html, Page2Service.gs) together with shared Styles.html, Code.gs, DataService.gs, and Config.gs. Also checked Page 3/4 source references before removing shared-looking Page 2 helpers.
- Static validation: JavaScript syntax parsing passed for the two frontend script files and Apps Script backend source files; no duplicate top-level function names found in the audited source; Styles.html has 9 opening and 9 closing style tags.
- Removed three unreferenced Page 2 frontend helpers: page2Reset(), p2SetIndicator(), and p2ApplyCustomerSearch(). The old customer search helper targeted p2CustomerSearch, which no longer exists after the current Customer picker redesign.
- Removed three unreferenced private Page 2 backend helpers: page2CompositeKey_(), page2ReadSubdistBlocks_(), and page2NormalizeFilteredValues_(). Confirmed no references in Page 2 frontend/service, Page 1, Page 3, or Page 4 source before removal.
- Preserved Page 1 and Page 2 business calculations, data requests, rendering, filters, charts, tables, pagination, exports, and source/index architecture.
- Preserved Page 2 maintenance/build functions and diagnostic functions (including buildPage2OutletFact, refreshPage2OutletFactIncremental_, and testPage2*) because they are operational maintenance/diagnostic entry points even though not called by the dashboard UI. Preserved page2GetMeta() as a public Apps Script endpoint for compatibility.
- Page 1 contains a dormant downloadPptPdf() report-generation function with no current UI caller. It was not removed in this cleanup because it contains a potentially useful PDF/report export path; confirm separately before deleting that feature. The Excel import handler is still attached to fileInput and uses the monthly import API through gasCall, so it is not dead code.
- No Page 1 source, shared CSS, Page 3/4 source, raw data, P2_EVENT_INDEX/P34_EVENT_FACT, rebuild architecture, or deployment settings were changed.
- Validation is static source validation only; no live browser rendering or calculation parity test was performed. Owner still controls Apps Script Web App deployment and visual confirmation.
## 2026-11-30 — Page 2 Customer Trend picker CSS cascade and horizontal label fix

- Root cause: a later `<style id="p2-customer-trend-polish">` block in Styles.html overrode the newer Customer picker layout. It reset `#p2CustomerFilter` to `display:block`, reset the trigger/menu/action styles, and restored the old blue full-width Terapkan button. The picker markup itself already contained the CUSTOMER label and new trigger.
- Replaced the conflicting legacy polish block with one final, scoped layout: CUSTOMER label sits inline to the left of the trigger; the pair aligns vertically with the TREND CUSTOMER BULANAN title row. VALUE/KARTON and export controls remain in the same action row.
- Restored the intended three-column Semua / Reset / Terapkan menu actions, teal Terapkan button, compact search field, and customer checklist. Preserved picker IDs, event handlers, selected-customer logic, table/chart calculations, and filter behavior.
- Responsive layout keeps the CUSTOMER label beside the trigger on mobile, with the action row adapted to available width.
- Corrected the older Page2.html CSS selector typo `#p2CustomerTrigger` to the actual markup ID `#p2CustomersTrigger`.
- Files changed: Styles.html, Page2.html, HANDOFF_MANTUL.md. No Page 1, Page 3/4, Page2Service.gs calculations, source data, P2_EVENT_INDEX/P34_EVENT_FACT, or deployment settings changed.
- Validation: CSS style tags remain balanced (9 opening / 9 closing); exact markup ID and CSS selectors now agree; final cascade block now sets inline label/trigger grid, 3-column menu actions, and teal apply style. Visual confirmation still requires publishing the latest Apps Script Web App version.

## Perbaikan Customer picker Page 2 — 30 November 2026
- Customer picker Page 2 diselaraskan secara visual dengan standar Drawer Filter Page 3: tombol Semua/Reset memakai mint lembut, Terapkan memakai hijau Mantul, item terpilih memakai latar hijau muda dan checkbox hijau, dengan transisi halus.
- Daftar Customer Page 2 kini diurutkan alfabetis A–Z memakai locale Indonesia dan numeric-aware comparison. Urutan ini hanya mengubah penyajian daftar, bukan agregasi atau urutan tabel Trend.
- Pencarian Customer hanya menyembunyikan item yang tidak cocok; pencarian tidak mengubah status checkbox. Pilihan yang sudah dibuat tetap dipertahankan saat daftar dirender ulang.
- Aksi Semua, Reset, dan Terapkan tetap memakai handler Page 2 yang sudah mendukung elemen di `#mantulFilterDrawer`; Reset mengosongkan checklist dan label trigger kembali ke `Semua Customer` karena kondisi tanpa pilihan memang berarti tidak membatasi customer. Payload filter/backend tidak diubah.
- Tidak mengubah Page 1, Page 3/4, kalkulasi, data sumber, event index/fact, atau deployment.


## 2026-11-30 — Page 3/4 live search and trigger consistency repair
- Page 3 and Page 4 multi-select search now filters visible checklist rows and checks matching options while a non-empty query is present; unmatched options are unchecked. Clearing the query restores all checklist rows without wiping the selection created by the search.
- Search normalization removes Unicode diacritics, normalizes whitespace, and applies Indonesian lowercase. Numeric date search uses the correct digit regex.
- Select All and Reset clear the search field and restore visibility of all checklist rows before setting checkbox state, then refresh every affected trigger immediately. Reset clears all checks; under the existing filter contract, an empty or fully checked selection means no restriction/all values, so the trigger reflects “Semua …” rather than incorrectly saying “Tidak ada …”.
- Page 3 and Page 4 trigger labels now reflect actual backend filter semantics: empty/all selections display “Semua …”; partial selections display the selected value or count.
- Page 3 freeze-pane CSS now has one final override for the Grand Total row; the later conflicting grey override was removed. Sticky header/first column and amber Grand Total row are retained consistently.
- Scope: Page3.html, Page3Scripts.html, Page4Scripts.html, and this handoff. Page 1, Page 2, backend services, business calculations, source data, and fact/index sheets are unchanged.
- Validation: static JavaScript parsing and selector checks performed before push; live browser rendering still requires owner-managed Apps Script Web App deployment.


## 2026-11-30 — Page 3 TIM DIRECT entity fallback and page navigation scroll reset
- Page 3 SO/TIM DIRECT still filters transaction rows by TEAM containing MOTORIS or CANVASER; entity mapping now uses SUB_DIST when valid and falls back to SUBDIST for Motoris/Canvaser rows where SUB_DIST is blank or invalid. Existing customer-specific EPM overrides are preserved.
- Page navigation no longer preserves the previous page's window scroll position. Switching between Page 1–4 returns the new page to the top and resets nested matrix/table scroll positions to the start.
- Scope: Page3Service.gs, Page2Scripts.html, and this handoff. No Page 1/2 calculations, Page 2 matrix, source data, or fact/index sheets changed.
- Validation: static source checks only; actual TIM DIRECT record counts and cross-device scroll behavior require live Web App verification after publishing.


## 2026-11-30 — Page 3 source fixed to SOO only
- Page 3 now always filters SALES_TYPE=SOO, matching Page 2. Its SALESMAN mode uses TEAM containing SALESMAN; TIM DIRECT mode combines TEAM containing MOTORIS or CANVASER. Both modes use SOO transaction values and SUBDIST entity mapping.
- Page 3 metadata lists (years, months, PIC, brands, categories, customers, etc.) are now built from SOO rows only. Diagnostic TIM DIRECT count represents SOO source rows classified as MOTORIS/CANVASER.
- Page 4 remains the only page that separates/uses SO and SOO. Page4Service.gs was not changed.


## 2026-11-30 — Page 3 Outlet No TRX switch
- Added an Outlet No TRX toggle immediately to the left of VALUE/KARTON. When enabled, the matrix row list is restricted to customers with SOO history in the selected analysis year and no SOO transaction in the current calendar month (Apps Script project timezone). The month is resolved dynamically at request time, so it advances automatically from NOV to DEC and onward.
- The toggle is an additional matrix display filter; KPI cards, monthly totals, and Grand Total aggregates remain based on the full selected customer population, consistent with the existing top-25 matrix view.
- Other Page 3 filters continue to apply. The current event-fact source can identify outlets with SOO records in the analysis year; it cannot identify never-transacted outlets absent from the event fact/customer master.
- Static source checks only; confirm live no-transaction outlet counts and calendar rollover in the deployed Web App.


## 30 Nov 2026 — Audit menyeluruh Page 4 dan jalur update RAW_DATA_SALES

### Batas perubahan dan halaman terkunci
- Page 1, rumus `P1_FACT`, tampilan dan perhitungan Page 2, Page 3, serta Filter Drawer tidak diubah.
- Perubahan hanya pada jalur pemeliharaan RAW/read model yang diperlukan agar data Page 2–4 tidak tertinggal, dan backend/frontend Page 4.
- CSS Page 4 yang berlapis tidak dibersihkan secara agresif. Beberapa selector berulang merupakan override final untuk freeze pane, scroll accordion, dan footer; menghapusnya tanpa uji browser berisiko mengubah tampilan yang sudah disetujui.

### Temuan utama sebelum perbaikan
1. **Freshness gap setelah upload bulanan:** `finishMonthlyDataImport()` sebelumnya hanya mengganti `P1_FACT` dan `RAW_DATA_SALES`, tetapi tidak menandai `P2_EVENT_INDEX`, `P2_OUTLET_FACT`, dan `P34_EVENT_FACT` stale. Pesan UI keliru menyebut Page 2–4 membaca RAW langsung, padahal Page 3/4 membaca P34 fact atau fallback P2 event index. Akibatnya Page 4 dapat tetap menampilkan snapshot lama sesudah RAW diperbarui.
2. **Batas baris RAW:** kolom helper Z+ dapat memiliki formula di bawah baris transaksi. Sejumlah fungsi Code.gs masih memakai `RAW_DATA_SALES.getLastRow()`, sehingga batas sumber berpotensi menghitung baris helper. Batas transaksi yang benar adalah baris terakhir terisi di kolom A (`YEAR`).
3. **Pembacaan Page 4 berulang:** tombol Terapkan memanggil endpoint SO dan SOO secara terpisah. Masing-masing endpoint membaca ulang P34/index dan membangun ulang metadata SKU, sehingga satu kali Apply menggandakan pekerjaan baca.
4. **Kunci master SKU:** Page4Service sebelumnya hanya menerima header master `SKU`, sedangkan kontrak master pada Config juga mendokumentasikan `PRODUCT_DESC`. Ini berpotensi membuat master gagal dibaca pada workbook yang memakai header alternatif.
5. **Scope SO yang harus dipertahankan:** tabel SO mengikuti pivot 28 Nov: `SALES_TYPE=ALL`, `SUB_DIST=ALL`, dikelompokkan berdasarkan `SUBDIST`, hanya EPM BAC dan EPM LSE. Jangan mengganti grouping menjadi SUB_DIST.
6. **Scope SOO:** hanya `SALES_TYPE=SOO`, entitas menggunakan `SUBDIST`, mengikuti tujuh entitas resmi.
7. **Label “Non111” belum dapat diterapkan sebagai filter:** `P34_EVENT_FACT` saat ini tidak menyimpan `KODE SALUR`. Jika “Non111” berarti `KODE SALUR <> 111`, field itu harus ditambahkan ke read model sebelum Page 4 dapat menghitungnya. Jangan menebak atau menerapkan filter tanpa konfirmasi.
8. **Metrik placeholder:** kolom GRW vs LY/LM/L3M, Stock, DOI, BDP, DOI Akhir, dan Saran PO masih placeholder `—`. AVG 3M/6M menghitung rata-rata VAL; CTR adalah kontribusi VAL terhadap total tabel. Jangan menganggap placeholder sebagai nol.

### Perbaikan yang dibuat
- `Code.gs`:
  - Menambahkan `mantulRawLastDataRow_()` yang menggunakan helper batas YEAR kolom A.
  - Mengalihkan validasi database, build/refresh read index, pemeriksaan kesiapan index, audit parity, dan bootstrap agar menggunakan batas baris transaksi RAW, bukan global `getLastRow()`.
  - Index dan fact tetap dibangun dengan proses validasi/backup yang sudah ada; tidak mengubah formula penjualan Page 1–3.
- `DataService.gs`:
  - Setelah upload periode berhasil, status `MANTUL_READ_INDEX_STATUS`, `PAGE2_FACT_STATUS`, dan `PAGE34_FACT_STATUS` kini ditandai `STALE`.
  - Jika publikasi gagal dan rollback dijalankan, status ketiga read model dikembalikan ke nilai sebelum import.
  - Diagnostik koneksi memakai batas baris YEAR kolom A. Komentar dan log import diperjelas agar tidak menyebut RAW DIRECT.
- `Scripts.html`:
  - Upload membaca tepat 25 kolom RAW A:Y.
  - Sesudah import berhasil, UI otomatis memanggil `refreshMantulDashboard()`. Jika bootstrap masih berjalan, UI memberi instruksi memeriksa `getMantulDashboardBuildStatus()`; jangan menganggap import saja berarti read model sudah siap.
  - Setelah sinkronisasi, cache Page 4 dibatalkan. Refresh browser tetap diperlukan agar cache data halaman lain yang sudah terbuka ikut diperbarui.
- `Page4Service.gs`:
  - Page 4 memeriksa status dan batas baris P2_EVENT_INDEX sebelum membaca data; jika index stale, halaman menampilkan pesan untuk menyelesaikan refresh, bukan menyajikan snapshot lama.
  - Kunci master menerima header `SKU` dan fallback `PRODUCT_DESC`; jika keduanya ada, `SKU` diprioritaskan.
  - Menambahkan endpoint `getPage4BothSkuData()`: satu request membaca sumber dan membangun metadata sekali, lalu mengagregasi SO dan SOO. Request satu tabel saat tab SUBDIST diklik tetap tersedia.
  - Menambahkan fungsi read-only `auditPage4SourceIntegrity()` untuk melaporkan agregasi SO/SOO, bulan, status index/fact, dan integritas key master (duplikat/missing key).
- `Page4Scripts.html`:
  - Apply kedua tabel sekarang memakai endpoint gabungan, mengurangi dua full-read menjadi satu full-read per Apply.
  - Menambahkan `page4InvalidateCache()` untuk menghapus cache Page 4 setelah upload.
- `MONTHLY_IMPORT_GUIDE.md` diperbarui mengikuti schema aktif 25 kolom A:Y dan urutan refresh yang benar.

### Kontrak data dan aturan Page 4 saat ini
- RAW source: `RAW_DATA_SALES` A:Y (25 kolom). Pemetaan penting: CARTON=H, SUBDIST=I, CUSTOMER_CODE=J, CUSTOMER_NAME=K, KODE SALUR=L, VAL=M, SALES_TYPE=O, SUB_DIST=P, PIC=Q, TEAM=R, SALESMAN=S, CATEGORY=T, SBU=V, SKU=Y.
- Jalur Page 4: `RAW_DATA_SALES → P2_EVENT_INDEX → P34_EVENT_FACT → Page4Service.gs → master SKU`. Page 4 tidak membaca RAW langsung pada setiap render.
- Filter UI saat ini: Tahun, Tanggal (hari dalam bulan), PIC, Category, dan tab SUBDIST terpisah untuk tabel SO/SOO. Filter bulan, customer, brand, dan subbrand tidak ditampilkan pada UI akhir sesuai keputusan layout 27 Nov.
- Tahun berjalan menampilkan Januari sampai bulan kalender sekarang; tahun lampau menampilkan Januari–Desember.
- SBU → Brand → SKU, subtotal SBU, Grand Total, warna subtotal, accordion, dan perilaku scroll tetap dipertahankan.

### Cleanup dan keputusan retensi
- Tidak ditemukan duplikasi nama fungsi top-level di enam file backend `Code.gs`, `Config.gs`, `DataService.gs`, `Page2Service.gs`, `Page3Service.gs`, dan `Page4Service.gs`.
- Fungsi import lama `beginSalesImport()`, `appendSalesImportChunk()`, dan `finishSalesImport()` tidak dipanggil oleh upload UI saat ini (UI memakai `beginMonthlyDataImport()` dkk). Fungsi lama beserta helper terkait sengaja dipertahankan untuk kompatibilitas endpoint lama; jangan hapus sebelum dipastikan tidak ada integrasi eksternal yang memanggilnya.
- CSS Page 4 yang tampak berulang dipertahankan karena layer terakhir menentukan perilaku sticky header, kolom pertama, footer, dan accordion. Tidak ada perubahan visual yang tidak diminta.

### Validasi statis dan batas uji
- JavaScript parse check: PASS untuk `Code.gs`, `DataService.gs`, `Page4Service.gs`, `Page4Scripts.html`, dan blok script `Scripts.html`.
- Tag style Page 4: 2 pembuka / 2 penutup.
- Static assertions: tidak ada lagi `raw.getLastRow()` langsung di Code.gs; endpoint gabungan Page 4 terhubung; cache invalidation terhubung; import menandai read model stale; SKU header fallback dan freshness guard tersedia.
- Pemeriksaan nama fungsi: tidak ditemukan duplicate top-level function names pada enam file backend yang diperiksa.
- Belum ada akses runtime/browser langsung ke Web App URL yang diberikan pada sesi audit ini. Karena itu belum diklaim bahwa angka pivot live sudah cocok atau tampilan browser sudah tervalidasi.
- Setelah GitHub Actions berhasil, pemilik tetap harus menerbitkan New version Web App sendiri. Workflow hanya `clasp push --force`, bukan `clasp deploy`.

### Langkah verifikasi live berikutnya
1. Publish versi Web App setelah Actions terbaru SUCCESS.
2. Upload ulang periode yang ingin diuji melalui **Upload Data Terbaru**. Pastikan status menunjukkan sinkronisasi read model berjalan/selesai.
3. Pastikan `getMantulDashboardBuildStatus()` kembali `IDLE`; refresh browser.
4. Jalankan `auditMantulDashboardSync()`, lalu `auditMantulRawIndexParity()`, kemudian `auditPage4SourceIntegrity()`. Simpan log hasilnya.
5. Cocokkan tabel SO dengan pivot kontrol 28 Nov (YTD Rp29.068.281.363; November Rp1.731.905.455) menggunakan periode dan filter yang identik. Ini masih angka referensi screenshot, belum hasil uji live sesi ini.
6. Pastikan arti “Non111”: apakah memang harus mengecualikan `KODE SALUR=111`? Jika ya, tambahkan field tersebut ke read model P34 secara terkontrol, lalu rebuild dan rekonsiliasi.
7. Uji SO/SOO, tiap tab SUBDIST, Tahun, Tanggal, PIC, Category, accordion Brand, Grand Total, desktop dan mobile. Jangan mengubah Page 1–3 atau Filter Drawer selama pengujian Page 4.

- Follow-up safety guard: `beginMonthlyDataImport()` and `finishMonthlyDataImport()` now reject an upload while a bootstrap checkpoint exists or any INDEX/P2/P34 status is `BUILDING`. This prevents the source sheet from changing while a resumable build is reading it.

- Follow-up cleanup Page 4: removed unused `entity` attributes from the SKU metadata map and the unused `SUB_DIST` array from the Page 4 read projection (the SO pivot intentionally groups by `SUBDIST` and leaves `SUB_DIST` unfiltered). Removed mathematically redundant CTR tie-break expressions from Brand/SKU sorting; ordering remains value descending, then name. JavaScript parse checks still pass.


## 30 Nov 2026 — Audit lanjutan Page 4 dan kesiapan update RAW_DATA_SALES

### Scope yang dikunci
- Page 1, Page 2, Page 3, Filter Drawer, navigasi, dan aturan tampilan yang sudah disetujui tetap dikunci. Audit ini tidak mengubah file atau business logic halaman tersebut.
- Fokus audit: Page 4, jalur upload/refresh RAW_DATA_SALES, serta dependensi INDEX/FACT yang menyuplai Page 4.
- Tidak ada deployment/publish Web App yang dilakukan.

### Hasil audit Page 4
- Jalur data terverifikasi secara statis: `RAW_DATA_SALES A:Y → P2_EVENT_INDEX → P34_EVENT_FACT (jika COMPLETE/valid) atau fallback P2_EVENT_INDEX → Page4Service.gs → master SKU`.
- SOO hanya mengambil `SALES_TYPE=SOO`, dikelompokkan memakai `SUBDIST`, dan dibatasi pada tujuh entitas resmi.
- SO mengambil semua `SALES_TYPE`, dikelompokkan memakai `SUBDIST`, dan dibatasi pada EPM BAC serta EPM LSE. Jangan mengubahnya menjadi grouping `SUB_DIST`.
- Filter aktif Page 4: Tahun, Tanggal, PIC, Category, serta tab SUBDIST terpisah untuk tabel SO dan SOO.
- AVG 3M/6M dihitung dari VAL dengan denominator tetap 3/6; CTR adalah kontribusi VAL terhadap total tabel. GRW vs LY/LM/L3M, Stock, DOI, BDP, DOI Akhir, dan Saran PO masih placeholder, bukan angka nol.
- Master SKU mendukung header `SKU` dan fallback `PRODUCT_DESC`; bila keduanya ada, `SKU` diprioritaskan.
- Endpoint Apply gabungan membaca sumber dan membangun metadata sekali untuk kedua tabel. Endpoint satu tabel tetap digunakan saat tab SUBDIST berubah.
- Page 4 menolak indeks yang tidak sinkron dengan RAW; ketika P34 fact belum valid, adapter dapat memakai P2_EVENT_INDEX yang sudah tervalidasi.
- Koreksi kecil: metadata label SO kini konsisten memakai `SUBDIST`; callback error tab memeriksa sequence agar respons request lama tidak menimpa status request terbaru.

### Temuan penting pada jalur RAW_DATA_SALES
1. **Importer baru Daily/Monthly/Stock belum tersedia di source saat ini.** Upload UI yang ada masih mengharuskan workbook terstandardisasi dengan sheet `P1_FACT` dan `RAW_DATA_SALES`, header persis sesuai kontrak, lalu mengganti satu periode YYYY-MM secara keseluruhan. Belum ada Drive folder watcher, source-specific header mapping untuk format EPM/GMP/DB, preview/approval, registry file yang sudah diproses, archive file asli, atau importer Stock.
2. **Aturan sumber provisional/final belum diimplementasikan.** Kontrak bisnis yang perlu dibangun: EPM Daily bersifat provisional; EPM Monthly bersifat final dan menggantikan EPM Daily untuk subdist-periode yang sama (termasuk retur/penyesuaian), bukan dijumlahkan. GMP dan DB menggunakan satu sumber Daily. Penggantian harus dipartisi per subdist-periode, bukan hanya satu bulan global.
3. **Penggantian periode RAW saat ini menyisakan baris kosong.** `monthlyImportClearPeriodValues_()` mengosongkan A:Y untuk mempertahankan helper Z+; data pengganti kemudian ditambahkan setelah baris YEAR terakhir. `buildMantulReadIndex()` saat ini menyalin rentang fisik sampai baris YEAR terakhir tanpa membuang baris kosong di tengah. Adapter P34 juga memetakan baris kosong tersebut; saat agregasi, baris kosong dapat menjadi satu grup fact kosong dan ikut hitungan SOURCE ROWS/diagnostik. Nilai penjualan tetap tersaring dari tabel Page 4 karena tidak memiliki entitas/SKU, tetapi row count dan source diagnostics dapat terpengaruh.
4. **Jangan mengatasi baris kosong dengan deleteRows atau compaction A:Y secara gegabah.** RAW memiliki helper di luar A:Y (termasuk formula Z:AC menurut pemeriksaan sebelumnya). Sebelum mengubah strategi penataan ulang, periksa pola formula/helper aktual agar relasi baris dan hasil helper tidak rusak. Solusi harus mempertahankan helper sekaligus menghasilkan read model yang hanya menghitung transaksi valid.
5. **Label SO masih menyebut “Non111”, tetapi filter belum diterapkan.** `P34_EVENT_FACT` 19 kolom tidak menyimpan `KODE SALUR`; Page 4 saat ini tidak dapat membedakan kode salur 111 dari lainnya. Jangan mengklaim Non111 sudah diterapkan. Bila definisinya `KODE SALUR <> 111`, tambahkan field tersebut ke read model dan builder secara terkontrol setelah kontrak filter dipastikan.
6. **Stock belum menjadi sumber Page 4.** Kolom Stock/DOI/BDP/DOI Akhir/Saran PO belum dihitung dari file Stock. Kebutuhan file Stock, tanggal snapshot, grain SKU/subdist, dan aturan konversi unit harus dipetakan sebelum rumus dibuat.

### Keputusan cleanup
- Tidak ada duplikasi nama fungsi top-level pada enam file backend yang diperiksa.
- Tidak ada ID HTML ganda di Page4.html.
- Fungsi Page 4 yang terlihat masih memiliki pemanggil: initial payload, combined Apply, single-table tab Apply, cache invalidation, renderer, accordion, serta audit read-only.
- Fungsi import lama `beginSalesImport()`, `appendSalesImportChunk()`, dan `finishSalesImport()` tidak dipanggil upload UI sekarang, tetapi tetap dipertahankan untuk kompatibilitas sampai seluruh integrasi eksternal dipastikan tidak menggunakannya.
- CSS Page 4 memiliki dua blok style dan beberapa selector berulang yang saling override. Lapisan terakhir mengatur freeze panes, horizontal scroll, accordion, dan posisi Grand Total. Tidak dibersihkan secara agresif karena belum ada uji browser langsung dan tampilan saat ini sudah disetujui.
- Tidak menghapus helper/filter yang tidak dipakai oleh UI saat ini karena backend masih mendukung parameter filter tambahan; penghapusan berisiko memutus pemanggil lain.

### Validasi statis sesi ini
- JavaScript parse PASS: `Code.gs`, `Config.gs`, `DataService.gs`, `Page2Service.gs`, `Page3Service.gs`, `Page4Service.gs`, `Page4Scripts.html`, dan blok script `Scripts.html`.
- Tidak ada duplicate top-level backend function names.
- Tidak ada duplicate IDs di `Page4.html`.
- Dua tag style Page 4 memiliki pasangan pembuka/penutup yang seimbang.
- Assertion statis PASS: endpoint initial/combined/tab Page 4 terhubung; cache invalidation dipanggil setelah refresh; import menandai read model STALE; batas RAW memakai kolom YEAR; Page 4 membaca fact/index melalui adapter; dan guard request tab terbaru aktif.
- Web App URL yang diberikan tidak dapat dibaca melalui pemeriksaan web pada sesi ini. Tidak ada klaim uji runtime spreadsheet atau browser; angka live belum direkonsiliasi.

### Langkah berikutnya sebelum importer baru dan finalisasi Page 4
1. Periksa contoh file asli EPM Daily, EPM Monthly, GMP/DB Daily, dan Stock; catat header, tipe nilai, periode, subdist, kode SKU, satuan, retur, dan kemungkinan revisi file.
2. Periksa pola formula/helper kolom Z:AC pada RAW sebelum memilih strategi compaction atau penggantian partisi yang tidak meninggalkan blank rows.
3. Bangun importer source-aware: deteksi jenis file/subdist/periode, mapping header per sumber, validasi dan preview, deduplikasi file, aturan provisional/final per subdist-periode, archive file asli, log audit, lalu publish RAW terstandardisasi.
4. Setelah RAW berubah, invalidasi dan bangun ulang INDEX/FACT dengan verifikasi row count, VAL, CARTON, periode, dan subdist. Page 1 tetap memakai P1_FACT; Page 2–4 tetap membaca read model.
5. Putuskan definisi Non111. Jika benar berarti `KODE SALUR <> 111`, tambahkan field tersebut ke P34 schema dan semua builder/readiness/validation secara konsisten.
6. Definisikan sumber Stock dan rumus/units untuk Stock, DOI, BDP, DOI Akhir, dan Saran PO sebelum mengisi kolom yang saat ini placeholder.
7. Jalankan berurutan `auditMantulDashboardSync()`, `auditMantulRawIndexParity()`, dan `auditPage4SourceIntegrity()`; rekonsiliasi SO dengan pivot kontrol 28 Nov (YTD Rp29.068.281.363; November Rp1.731.905.455) menggunakan filter dan periode identik.
8. Uji Page 4 SO/SOO, semua tab SUBDIST, Tahun, Tanggal, PIC, Category, accordion Brand, Grand Total, serta desktop/mobile. Jangan mengubah Page 1–3 atau Filter Drawer selama tahap ini.

### Commits audit follow-up
- Page4Service label correction: `1f64e0edc59e5ab0972a41fd736ce1bc2d6a18c2`.
- Page4 stale tab request guard: `c44323948e0ad1b2c4f9003c8128158a485a23bf`.


## 30 Nov 2026 — Audit file sumber asli DAILY SALES.zip dan MANTUL V2.zip

### File yang diterima dan diperiksa
- `DAILY SALES.zip`: `DB.xls`, `EPM.xlsx`, `GMP.xls`, dan `SALES PERFORMANCE DATABASE 2026.xlsx`.
- `MANTUL V2.zip`: `EPM MONTHLY.xls`, `STOCK DB BAC.xls`, `STOCK EPM BAC.xlsx`, `STOCK EPM LSE.xlsx`, `STOCK GMP BAC.xls`, `STOCK GMP LGS.xls`, `STOCK GMP LSE.xls`, dan `STOK DB MBO.xlsx`.
- File XLS lama dibaca melalui konversi lokal ke XLSX untuk inspeksi. File asli tidak ditimpa atau diubah.
- Audit ini read-only. Tidak ada perubahan source code, RAW_DATA_SALES, sheet INDEX/FACT, deployment, atau Web App.

### Temuan EPM Monthly
- Workbook `EPM MONTHLY.xls` memiliki sheet `Daily Sales(64)`, 3.768 baris data dan 45 kolom.
- Header meliputi `TRX_DATE` turunan (Day/Month/Year), `TRX_NUMBER`, `BRANCH_CODE`, `CUSTOMER_NUMBER`, `CUSTOMER_NAME`, `Kode Salur`, `SHIP_TO_ID`, `ITEM_CODE`, `ITEM_DESC`, `TRANS_TYPE_GROUP`, `SALES_QTY`, `GROSS_SALES_AMOUNT`, `GROSS_TRADE_RETUR`, `DPP`, serta beberapa kolom diskon.
- Periode pada contoh adalah Oktober 2026; `BRANCH_CODE` memuat BAC (2.076 baris) dan LSE (1.692 baris).
- `TRANS_TYPE_GROUP`: TENDER 3.604 baris dan OTHERSB 164 baris. SALES_QTY dan GROSS_SALES_AMOUNT masing-masing memiliki 310 nilai negatif; DPP memiliki 311 nilai negatif. GROSS_TRADE_RETUR berjumlah negatif sekitar 30,1 juta. Ini menegaskan retur/penyesuaian benar-benar ada dan tidak boleh dibuang hanya karena Qty/Value negatif.
- 164 baris OTHERSB memiliki nilai kosong pada beberapa metrik Qty/amount; mapping final harus menentukan perlakuannya berdasarkan aturan bisnis, bukan mengubah kosong menjadi nol secara otomatis.
- TRX_NUMBER hanya memiliki 1.648 nilai unik untuk 3.768 baris; nomor transaksi bukan kunci unik baris produk. Kandidat dedupe harus menggunakan identitas detail transaksi yang lebih lengkap dan diuji, bukan TRX_NUMBER saja.

### Temuan Stock
- EPM BAC dan EPM LSE memakai format seragam 7 kolom: `TANGGAL`, `ORGCODE`, `SUP_NAME`, `KODEPROD`, `PRODNAME`, `UNITBAIK_GOOD`, `UNITBDP`. Snapshot contoh 24-Nov-2026. Masing-masing file berisi 119 dan 135 baris data.
- GMP BAC memakai format ringkas 5 kolom dengan header di baris 5: `No. Urut`, `Kode Brg`, `Nama Brg`, `Sat Trans`, `Saldo Akhir`. Periode 25-Oct-2026 s/d 24-Nov-2026; 40 baris data.
- GMP LGS dan GMP LSE memakai format 29 kolom dengan header di baris 5. Memiliki `Kode Brg`, `Nama Brg`, `Sat Std`, `Sat Trans`, `Saldo Awal`, `PB`, `LPB`, `NRB`, `Total Pembelian`, rincian kanal penjualan, `Total Penjualan`, koreksi, dan `Saldo Akhir`. Contoh periode masing-masing 1–23 Nov 2026 dan 1–24 Nov 2026; jumlah data 18 dan 163 baris.
- DB BAC memakai laporan gudang dengan header tersebar di kolom dan header baris 5: `Kode Barang`, `Nama Barang`, `S.Awal`, `Masuk`, `Keluar`, `S. Akhir`; ada kolom satuan dan nilai stok di antara header. Perlu parser khusus, tidak bisa diasumsikan sama dengan GMP.
- DB MBO memakai sheet `Sheet1` yang terisi; `Sheet2` dan `Sheet3` kosong. Header berada di baris 5: `Kode Barang`, `Nama Barang`, `S. Akhir`; tanggal snapshot 24-Nov-2026. Ini juga memerlukan parser tersendiri.
- Kode barang antarentitas belum boleh diasumsikan satu format: contoh GMP memakai kode berawalan `KBO...`, EPM memakai `KODEPROD` seperti `LKPTA`, dan DB dapat memakai kode seperti `1001`. Pemetaan ke master SKU perlu diuji melalui kode, deskripsi, serta konversi satuan. Jangan join berdasarkan nama produk saja tanpa validasi.

### Konsekuensi desain importer
1. Importer penjualan perlu parser terpisah untuk EPM Daily, EPM Monthly, GMP Daily, dan DB Daily. Header EPM Monthly yang 45 kolom berbeda dari EPM Daily; format DB dan GMP juga berbeda.
2. EPM Monthly harus diproses pada grain detail transaksi/produk, mempertahankan tanda negatif dan informasi retur/adjustment. Jangan menganggap `TRX_NUMBER` unik untuk setiap detail.
3. EPM Monthly mengandung dua branch dalam satu file. Partisi final/provisional harus memakai branch/subdist yang tervalidasi, bukan mengganti seluruh file atau seluruh bulan.
4. Stock harus menjadi jalur impor terpisah dari transaksi. Parser perlu mengenali entitas, tanggal/periode snapshot, SKU code, satuan, stok baik/saldo akhir, dan BDP jika tersedia. Tidak semua distributor menyediakan kolom BDP; jangan mengisi BDP yang tidak tersedia dengan nol.
5. Jangan hitung DOI atau Saran PO sebelum definisi unit penjualan, unit stok, konversi SKU/UOM, cakupan periode penjualan, dan perlakuan retur disepakati serta direkonsiliasi.
6. Arsip sumber asli, import registry, preview/approval, dedupe, audit log, dan replace partisi subdist-periode tetap menjadi persyaratan sebelum publikasi RAW.

### Status audit dan hal yang belum disimpulkan
- Bahan contoh kini mencakup EPM Daily, EPM Monthly, DB Daily, GMP Daily, database utama 2026, dan beberapa snapshot Stock DB/EPM/GMP.
- Contoh Stock yang tersedia belum mencakup Stock DB LSE, dan belum membuktikan apakah semua file stock merupakan snapshot lengkap atau hanya potongan laporan. Konfirmasi cakupan file harus dilakukan sebelum kalkulasi lintas entitas.
- Belum ada keputusan final tentang kolom nilai standar EPM Monthly (misalnya DPP vs GROSS_SALES_AMOUNT) untuk dipetakan ke VAL, kolom kuantitas standar, penanganan OTHERSB, identitas unik detail, atau konversi UOM.
- Belum ada pemetaan final kode SKU antar-EPM/GMP/DB ke master SKU; kode contoh berbeda format.
- Belum ada implementasi importer baru. Seluruh halaman dan data dashboard tetap tidak berubah.

### Langkah berikutnya
1. Susun crosswalk kolom per sumber menuju schema RAW A:Y dan bandingkan total VAL/CARTON/Qty dengan laporan sumber.
2. Validasi grain dan kunci dedupe dengan sampel transaksi yang memiliki beberapa SKU per TRX_NUMBER serta retur.
3. Konfirmasi sumber/entitas stock yang belum ada, terutama DB LSE bila memang diperlukan.
4. Tetapkan tabel konversi kode produk/UOM ke master SKU dan aturan stok baik/BDP.
5. Setelah mapping disetujui, implementasikan importer pada branch ini dalam tahap terpisah: parser → preview → validation → dedupe/replace partition → archive/log → refresh INDEX/FACT. Uji di salinan/staging terlebih dahulu.
6. Jangan mengubah Page 1–3, rumus yang sudah disetujui, atau deploy sampai audit kontrak data dan hasil rekonsiliasi lolos.


## 30 Nov 2026 — Crosswalk transaksi, rekonsiliasi file sumber, dan audit importer

Audit rinci disimpan pada `SOURCE_IMPORT_AUDIT.md` di branch kerja. Dokumen itu menjadi referensi teknis untuk parser, crosswalk RAW A:Y, Stock, dan keputusan sebelum publish.

### Temuan rekonsiliasi penting
- EPM Daily 2–26 Nov: 2.862 baris dan VAL Rp1.731.905.455 cocok dengan RAW EPM November pada workbook contoh. File EPM Daily juga memiliki 238 baris tanggal 27–28 yang belum ada pada snapshot RAW.
- DB Daily 2–26 Nov: 1.140 baris dan VAL Rp318.898.945,24 cocok dengan RAW DB November. File DB Daily memiliki 143 baris tanggal 27–28 yang belum ada pada snapshot RAW. Tanggal DB memakai format campuran dd/mm/yyyy dan dd-mm-yyyy.
- GMP Daily overlap 2–26 Nov: file berisi 1.471 baris, sedangkan RAW memiliki 1.483 baris. Ada 12 transaksi/key tambahan di RAW senilai Rp57.268.764 yang tidak terdapat pada file GMP Daily contoh. Jangan replace partisi GMP sebelum perbedaan ini diklarifikasi.
- EPM Monthly: 3.604 baris TENDER bermetrik cocok tepat dengan RAW Oktober: VAL Rp2.993.783.211 dan QTY 237.680; per branch BAC Rp2.076.421.488 dan LSE Rp917.361.723. 164 baris OTHERSB memiliki beberapa metrik transaksi kosong dan tidak boleh dianggap sebagai transaksi nol.
- EPM Monthly customer identifier belum cocok row-level dengan CUSTOMER_CODE RAW meskipun total agregat per branch cocok. GROSS_SALES_AMOUNT cocok sebagai VAL; DPP tidak cocok.
- Normalisasi kode SKU transaksi: EPM Daily 76/76; EPM Monthly 126/127; GMP Daily 47/47 setelah prefix KBO dihilangkan; DB Daily 22/22.
- Stock EPM LSE memiliki 40 baris duplikat identik penuh; GMP LSE memiliki 89 kode yang belum ada di master SKU. EPM BAC memiliki 2 kode belum dikenal; GMP BAC 1 kode belum dikenal. DB BAC hanya satu baris SKU teridentifikasi; DB MBO memiliki 22 SKU setelah baris kategori.
- BDP eksplisit hanya ditemukan pada Stock EPM. GMP/DB tidak memiliki kolom BDP eksplisit pada contoh yang diaudit. Snapshot Stock antar-entitas berbeda tanggal/periode.

### Audit importer yang ada
- Upload UI saat ini hanya menerima workbook standardisasi berisi P1_FACT + RAW_DATA_SALES.
- `beginMonthlyDataImport/appendMonthlyDataImportChunk/finishMonthlyDataImport` mengganti satu bulan penuh, bukan partisi per sumber-entitas-periode. Belum ada parser source-aware, preview terstruktur, file registry, archive file asli, atau importer Stock.
- Page 1 membaca P1_FACT; Page 2–4 memakai INDEX/FACT dari RAW. RAW tidak berisi TARGET/BE, sehingga P1_FACT tidak boleh dibangun ulang dari RAW tanpa strategi mempertahankan target/BE.
- Penggantian RAW saat ini mengosongkan A:Y pada partisi lama lalu append; blank rows dapat tertinggal. Jangan melakukan compaction/deleteRows tanpa menjaga helper Z+ dan validasi INDEX.
- Tidak ada source code, data sheet, INDEX/FACT, halaman, atau deployment yang diubah pada audit ini.

### Prioritas sebelum implementasi
1. Klarifikasi 12 transaksi GMP (Rp57.268.764).
2. Selesaikan row-level customer code EPM Monthly.
3. Tetapkan mapping KODE SALUR, SUB_DIST, PIC, TEAM, SALESMAN dan aturan EDPF/OTHERSB.
4. Selesaikan master SKU/UOM untuk kode Stock yang belum dikenal dan deduplikasi Stock EPM LSE.
5. Definisikan refresh P1_FACT sambil mempertahankan TARGET/BE.
6. Setelah semua lolos, implementasikan parser dan preview per sumber; publish partisi dengan backup/rollback, lalu refresh INDEX/FACT.

Dokumen audit: `SOURCE_IMPORT_AUDIT.md`. Tidak ada implementasi/deployment dilakukan pada tahap ini.


## 2 Dec 2026 — Bootstrap selesai dan audit sinkronisasi ringkas

### Hasil bootstrap terakhir
- Log `auditMantulBootstrapCheckpointReadOnly()` pukul 06:15:45 menunjukkan `checkpoint: null`, `triggers: []`, serta Script Properties `readIndexStatus=COMPLETE`, `page2FactStatus=COMPLETE`, dan `page34FactStatus=COMPLETE`.
- Sheet staging `P2_EVENT_INDEX_BUILD`, `P2_OUTLET_FACT_BUILD`, `P2_OUTLET_FACT_PACK`, `P34_EVENT_FACT_BUILD`, dan `P34_EVENT_FACT_PACK` tidak ada. Jangan jalankan rebuild/reset hanya karena log `lastError` masih menyimpan timeout lama di `mantulBootstrapNewSheet_`; status akhir menunjukkan proses telah menyelesaikan fase dan membersihkan checkpoint/staging.
- Hasil read-only sync audit pukul 06:21:14: RAW, P2_EVENT_INDEX, P2_OUTLET_FACT, dan P34_EVENT_FACT semuanya mencatat cakupan sumber 131.066 baris, total nilai sekitar Rp82.291.669.885,81, dan tanggal terbaru 2026-11-28. Nilai total antar-sheet hanya berbeda pada presisi floating-point yang sangat kecil.
- Jumlah baris fisik: RAW 131.066; P2_EVENT_INDEX 131.066; P2_OUTLET_FACT 91.380; P34_EVENT_FACT 125.527. P2/P34 fact merupakan materialized facts sehingga jumlah fisik tidak harus sama dengan source rows.
- Output audit lengkap terpotong oleh batas log. Bagian yang terlihat menunjukkan RAW dan P2_EVENT_INDEX bulanan identik; P2_OUTLET_FACT bulanan yang terlihat juga cocok. P34 dan bagian akhir laporan belum dapat diverifikasi dari log terpotong.
- Objek audit lama memiliki `expectedRawValue: 1988904755`, angka pembanding November yang tidak cocok dengan nilai RAW November pada laporan yang sama (Rp3.014.465.057,76). Angka hard-coded ini patut dianggap stale dan tidak digunakan sebagai sumber kebenaran.

### Kode audit ringkas baru
- Commit `d3bee53f424ff62c9aa7b8fc24ce643ccdcc2769` pada branch `perf/page2-single-pass`: menambahkan `auditMantulDashboardSyncCompact()` di `Code.gs`.
- Fungsi ini read-only; tidak menulis sheet, Script Properties, cache, atau trigger. Ia membaca tiap sheet dalam batch kontigu 10.000 baris dan hanya mencatat total ringkas serta selisih jumlah/nilai per bulan antara RAW, P2_EVENT_INDEX, P2_OUTLET_FACT, dan P34_EVENT_FACT.
- Kolom yang dipakai: RAW/INDEX nilai kolom M; P2 nilai O dan source count P; P34 nilai O dan source count S.
- Toleransi status nilai bulanan adalah Rp0,01; jumlah baris harus sama. Hasil akhir memuat `monthly[].status` dan `allMonthsMatch`.
- Fungsi baru belum dijalankan oleh pengguna; jangan mengklaim parity bulanan P34 telah lolos sampai hasilnya diperiksa. Runtime masih perlu diamati karena operasi tetap membaca empat sheet besar.

### Langkah berikutnya
1. Pastikan perubahan Code.gs tersinkron ke Apps Script melalui workflow GitHub Actions `clasp push`. Jangan menganggap commit otomatis berarti source sudah tersinkron sebelum workflow sukses.
2. Setelah source tersinkron, jalankan hanya `auditMantulDashboardSyncCompact()` dari Apps Script dan kirim log satu baris `MANTUL COMPACT SYNC AUDIT`.
3. Periksa `allMonthsMatch`, seluruh `monthly[].status`, terutama November 2026 dan P34. Jika ada mismatch, isolasi bulan/komponen sebelum perubahan apa pun.
4. Jangan jalankan `rebuildMantulAllIndexesVerified()`, `mantulContinueDashboardBuild()`, reset, atau hapus sheet. Bootstrap saat ini sudah COMPLETE dan checkpoint tidak ada.
5. Setelah parity lolos, uji runtime Page 1–4 dan baru lanjut desain importer source-aware. Pertahankan semua batasan audit sumber yang tercatat di atas.


## 2 Dec 2026 — Audit sinkronisasi bulanan LULUS

### Hasil `auditMantulDashboardSyncCompact()` pukul 06:30:36
- `ok: true`, `readOnly: true`, `elapsedMs: 164821`.
- `allMonthsMatch: true`; seluruh 23 bulan dari 2025-01 sampai 2026-11 berstatus `MATCH`.
- Untuk setiap bulan, jumlah baris RAW sama dengan source count pada P2_EVENT_INDEX, P2_OUTLET_FACT, dan P34_EVENT_FACT; semua `rowDelta=0`.
- Untuk setiap bulan, semua `valueDelta=0` (setelah pembulatan dua desimal oleh audit).
- November 2026: 5.928 baris, nilai Rp3.014.465.057,76; ketiga read model cocok.
- Total: 131.066 baris sumber; nilai Rp82.291.669.885,81; tanggal terbaru 2026-11-28.
- Jumlah baris fisik: RAW 131.066; P2_EVENT_INDEX 131.066; P2_OUTLET_FACT 91.380; P34_EVENT_FACT 125.527. Source rows pada keempat komponen = 131.066.
- Kesimpulan: parity agregat bulanan dan total nilai untuk RAW vs seluruh read model telah lolos. Ini belum menggantikan uji semantik metrik dashboard, validasi P1_FACT/TARGET/BE, atau pengujian UI/runtime Page 1–4.

### Posisi proyek dan langkah selanjutnya
1. Jangan rebuild/reset; bootstrap selesai dan seluruh read model cocok dengan RAW secara bulanan.
2. Berikutnya lakukan smoke test dashboard Page 1–4: filter tahun/bulan, SOO/SO, subdist/entity, nilai tabel/KPI, chart, unduh, dan performa. Page 1/P1_FACT serta TARGET/BE tetap tidak disentuh.
3. Setelah smoke test, lanjut desain/implementasi importer source-aware dengan preview, rekonsiliasi, duplicate detection, backup/rollback. Jangan impor data 29–30 Nov atau selisih sumber yang belum terselesaikan hanya berdasarkan audit parity ini.
4. Sumber yang belum selesai direkonsiliasi tetap menjadi blocker importer: DB BAC mismatch; GMP LGS/LSE 28 Nov discrepancies; sumber EPM/DB 29–30 Nov belum masuk snapshot RAW; pertahankan temuan spesifik pada bagian audit sumber di atas.
5. Update handoff ini menjadi titik mulai sesi berikutnya. Tidak perlu mengulang bootstrap maupun audit parity bulanan kecuali RAW berubah.


## 2 Dec 2026 — Audit performa Page 2–4 setelah smoke test

### Hasil smoke test pengguna
- Page 2 initial: 128.187 baris SOO; sumber P2_OUTLET_FACT; RAW 131.066 baris; tahun 2026; server 56.810 ms, rincian baca 14.157 ms, metadata 398 ms, agregasi 1.064 ms.
- Page 3 initial: P34_EVENT_FACT; 128.187 baris SOO; 18.873 baris SOO untuk TIM DIRECT; server 65.367 ms, baca 64.141 ms, metadata 594 ms, agregasi 631 ms.
- Page 4 initial: P34_EVENT_FACT; 131.066 baris sumber; server 77.365 ms, baca 77.045 ms, agregasi 140 ms.
- Page 2 Brand Komix Herbal: 34.113 baris; respons 64,6 detik; server 62.040 ms, baca 13.562 ms, agregasi 340 ms, payload serialisasi 221.430 byte.
- Page 3 GMP LSE: 550 customer / 8.340 baris transaksi SOO; respons 64,3 detik; server 62.743 ms, baca 62.241 ms, metadata 272 ms, agregasi 229 ms.
- Page 4 filter EPM LSE: 101 SKU; respons 130,8 detik.

### Audit kode service
- Page 2 page2ReadFiltered_() masih memanggil page2Read_() untuk seluruh P2_OUTLET_FACT; filter dimensi baru diterapkan oleh agregator setelah semua baris dibaca. Komentar TODO di fungsi itu sendiri menyebut perlunya partition/range index.
- Page 3 page34ReadEventIndex_() membaca seluruh P34_EVENT_FACT melalui satu getRange(...).getValues(); getPage3InitialPayload() dan getPage3OutletData() membangun metadata dari seluruh rows pada setiap request. Belum ada cache hasil metadata/data di service Page 3.
- Page 4 page4ReadSource_() mengambil seluruh P34_EVENT_FACT dan master SKU; getPage4InitialPayload(), getPage4BothSkuData(), serta getPage4SkuData() membangun metadata/skuMaster ulang untuk setiap request. Belum ada cache hasil metadata/data di service Page 4.
- Page 3 dan Page 4 hampir seluruh waktu server berasal dari pembacaan sheet; optimasi agregator saja tidak memadai.
- Page 2 punya gap waktu yang belum dijelaskan: total server 56–62 detik jauh di atas baca + metadata + agregasi. Kode sebelumnya tidak mengukur terpisah serialisasi JSON dan penulisan cache.

### Perubahan diagnostik aman
- Commit f8e7982acdd235c487ddbbb772448874c14a360e pada branch perf/page2-single-pass: menambahkan pengukuran serializeMs dan cacheWriteMs pada getPage2DashboardData() dan getPage2InitialPayload().
- Perubahan ini hanya menambah diagnostik waktu; tidak mengubah filter, hasil bisnis, sheet, cache key, atau data.
- Tunggu GitHub Actions clasp push berhasil, lalu uji ulang Page 2 initial dan satu filter Brand (Komix Herbal). Kirim nilai serializeMs, cacheWriteMs, readMs, aggregateMs, dan totalMs.
- Jika cache hit, catat juga cacheHit:true; jangan menyimpulkan waktu cold-load dari hasil cache.

### Rencana optimasi berikutnya — belum diimplementasikan
1. Page 3/4: rancang read model partisi V2 terpisah dari P34_EVENT_FACT lama. Kandidat kunci partisi: tahun + jenis sales + entitas; untuk SOO gunakan SUBDIST, sedangkan tabel SO khusus Page 4 menggunakan SUBDIST sesuai aturan yang sudah dikodekan. Urutan dan kontrak SO harus tetap mengikuti page4BuildData_().
2. Buat V2 di sheet staging/nama baru, jangan rename/hapus P34_EVENT_FACT lama. Validasi source rows, VAL, CARTON, dan agregat per tahun/jenis sales/entitas sebelum service diarahkan ke V2.
3. Metadata Page 3/4 perlu dipisahkan dari pembacaan transaksi dan disimpan sebagai metadata read model/versioned cache agar tidak dipindai ulang pada setiap Apply.
4. Page 2: setelah hasil timing baru diterima, tentukan apakah gap berada di serialisasi atau cache write. Berikutnya optimalkan pembacaan terpartisi dan hasil cache; jangan mengasumsikan penyebab sebelum timing.
5. Jangan rebuild RAW/INDEX/FACT yang sudah parity, jangan sentuh P1_FACT/TARGET/BE, dan jangan deploy sampai pengujian hasil lama vs V2 lolos.

## 2 Dec 2026 — Review fungsi diagnostik Page 2 dan hasil timing terbaru

### Log terbaru dari pengguna
- Initial load: 128.187 baris SOO; sumber P2_OUTLET_FACT; RAW 131.066 baris; server 57.804 ms; baca 13.724 ms; metadata 390 ms; agregasi 942 ms; serialisasi 5 ms; tulis cache 752 ms.
- Filter Brand Komix Herbal: 34.113 baris; server 49.758 ms; baca 14.744 ms; agregasi 263 ms; serialisasi 2 ms; tulis cache 540 ms; payload 221.430 byte.
- Filter Komix Herbal + GMP LSE: 6.124 baris; server 58.443 ms; baca 16.278 ms; agregasi 418 ms; serialisasi 2 ms; tulis cache 407 ms; payload 132.390 byte.
- Serialisasi dan cache write bukan bottleneck utama berdasarkan angka terukur. Masih ada selisih besar antara totalMs dan komponen yang tercatat; penyebabnya belum terbukti sampai tahapan sebelum readStarted diukur. Jangan langsung menyimpulkan satu fungsi tertentu sebagai penyebab.

### Audit fungsi yang terlihat pada dropdown Apps Script
- `testPage2FullDiagnostics()`: read-only; memanggil page2Source_(), page2Read_() untuk seluruh sumber, membangun metadata dan dashboard data, lalu menulis ringkasan ke Logger. Berguna untuk audit isi/validitas data, bukan untuk mengisolasi gap waktu request.
- `testPage2SourceSchema()`: read-only; membaca seluruh sumber dan membangun metadata/KPI untuk memeriksa schema dan ringkasan.
- `page2GetMeta()`: mengambil metadata; jika cache belum ada, membaca seluruh sumber untuk membangun metadata.
- `getPage2DashboardData(filters)`: endpoint filter aktual. Tahap source resolve/version/cache key/cache lookup terjadi sebelum readStarted, sehingga saat ini belum masuk rincian readMs.
- `getPage2InitialPayload()`: endpoint initial load. Pada cache-hit branch, Logger.log berada setelah return object sehingga tidak terjangkau; logging initial cache hit perlu diperbaiki.
- `testPage2CustomerNameCounts()`: diagnostik alternatif berbasis CUSTOMER_NAME, bukan definisi AO/EC resmi; jangan gunakan sebagai validasi angka resmi.
- `getPage2CustomerTrendCarton()`: menghitung Customer Trend karton dengan membaca P34_EVENT_FACT; bukan prioritas audit performa utama.
- `buildPage2OutletFact()`: menulis sheet staging, memvalidasi, dan mengganti P2_OUTLET_FACT. Jangan jalankan saat ini; tidak diperlukan untuk diagnostik.

### Temuan implementasi
- `page2ReadFiltered_()` saat ini hanya memanggil `page2Read_()` dan belum menerapkan filter di level pembacaan sheet. Pembacaan seluruh fact tetap terjadi pada setiap cache miss.
- `getPage2DashboardData()` mengukur total dari awal, tetapi readMs baru dimulai setelah page2Source_(), page2SourceVersion_(), cache key, dan cache lookup. Instrumentasikan setiap tahap tersebut terpisah.
- `getPage2InitialPayload()` cache-hit branch memiliki Logger.log setelah return yang unreachable. Pindahkan logging sebelum return dengan payload diagnostics yang telah dibuat.
- Jangan menganggap getDatabaseRevision_()/DriveApp sebagai penyebab pasti; ukur page2Source_(), page2SourceVersion_(), cache-key creation, dan cache lookup satu per satu.

### Langkah berikutnya yang disetujui untuk audit
1. Tidak menjalankan `buildPage2OutletFact()`, rebuild, reset, atau perubahan data.
2. Patch diagnostik kecil pada Page2Service.gs untuk mengukur sourceResolveMs, sourceVersionMs, cacheKeyMs, cacheLookupMs, readMs, aggregateMs, serializeMs, cacheWriteMs, dan totalMs pada jalur initial dan filter, termasuk cache hit/miss.
3. Pastikan log initial cache hit benar-benar tercatat; hindari perubahan pada rumus, filter, cache key semantics, atau output bisnis.
4. Sinkronkan melalui GitHub Actions, pengguna menerbitkan New version deployment, lalu ulangi initial, Komix Herbal, dan Komix Herbal + GMP LSE.
5. Baru setelah angka lengkap, tentukan optimasi yang tepat. Pertahankan P2_OUTLET_FACT dan read model lama sebagai sumber rollback.

Belum ada perubahan source atau data yang dilakukan untuk audit fungsi ini. Catatan ini hanya memperbarui handoff.


## 2 Dec 2026 — Hasil timing Page 2 dan instrumentasi tahap pra-pembacaan

### Hasil uji pengguna setelah diagnostik serialisasi/cache
- Initial load: 128.187 baris SOO; server 57.804 ms; read 13.724 ms; metadata 390 ms; agregasi 942 ms; serialisasi 5 ms; cache write 752 ms.
- Filter Brand Komix Herbal: 34.113 baris; server 49.758 ms; read 14.744 ms; agregasi 263 ms; serialisasi 2 ms; cache write 540 ms; payload 221.430 byte.
- Filter Komix Herbal + GMP LSE: 6.124 baris; server 58.443 ms; read 16.278 ms; agregasi 418 ms; serialisasi 2 ms; cache write 407 ms; payload 132.390 byte.
- Sampel filter merupakan cache miss. Komponen terukur sekitar 15,5–17,1 detik, menyisakan gap sekitar 34,2–41,3 detik.
- Serialisasi dan cache write bukan bottleneck utama pada sampel ini. page2ReadFiltered_() masih membaca seluruh P2_OUTLET_FACT sebelum agregasi menerapkan filter; ini menjelaskan biaya read, tetapi belum gap pra-read.

### Audit fungsi pada dropdown Apps Script
- testPage2FullDiagnostics() read-only dan memprofilkan isi P2_OUTLET_FACT, tetapi membaca seluruh source dan tidak mengukur page2Source_(), page2SourceVersion_(), atau cache lookup secara terpisah.
- getPage2DashboardData() adalah jalur request filter; page2GetMeta() dan getPage2InitialPayload() membantu metadata/initial load.
- buildPage2OutletFact() adalah pembangun read model; jangan jalankan untuk uji performa karena tidak diperlukan dan berpotensi membangun ulang fact.

### Perubahan diagnostik berikutnya
- Menambahkan sourceResolveMs (page2Source_), sourceVersionMs (page2SourceVersion_), cacheKeyMs (pembuatan key), dan cacheLookupMs (pemeriksaan cache) pada getPage2DashboardData() serta getPage2InitialPayload().
- Memperbaiki log cache-hit initial agar ditulis sebelum return; sebelumnya Logger.log berada setelah return dan tidak pernah dieksekusi pada cabang cache hit.
- readMs, metaMs, aggregateMs, serializeMs, cacheWriteMs, dan totalMs tetap diukur.
- Patch hanya diagnostik; tidak mengubah filter, AO/EC, schema, data sheet, cache TTL, atau invalidasi.

### Langkah uji berikutnya
1. Tunggu GitHub Actions clasp push berhasil; setelah itu edit deployment Web App menjadi New version.
2. Uji Page 2 initial load dan kirim PAGE2 INITIAL DIAGNOSTICS.
3. Uji Brand Komix Herbal dan kemudian tambah GMP LSE; kirim kedua PAGE2 FILTER DIAGNOSTICS.
4. Catat cacheHit, sourceResolveMs, sourceVersionMs, cacheKeyMs, cacheLookupMs, readMs, aggregateMs, serializeMs, cacheWriteMs, dan totalMs.
5. Jika sourceResolveMs dominan, pecah pengukuran page2Source_() (openById, getSheetByName, getLastRow, header reads, readiness checks). Jika sourceVersionMs dominan, audit DriveApp.getFileById().getLastUpdated() dan fingerprint tanpa melemahkan invalidasi cache. Jika readMs dominan, rancang filter/range partition read dan validasi parity.

Belum ada optimasi performa atau perubahan data/read model pada patch diagnostik ini.

## 2 Dec 2026 — PAGE2 INITIAL timing: source resolution is dominant

### Latest user-provided execution log
`PAGE2 INITIAL DIAGNOSTICS`: cacheHit=false; source=P2_OUTLET_FACT; sourceRows=91,380; sourceResolveMs=25,853; sourceVersionMs=633; cacheKeyMs=11; cacheLookupMs=189; readMs=10,765; metaMs=384; aggregateMs=1,153; serializeMs=5; cacheWriteMs=1,502; totalMs=40,496; metaBytes=9,697; dataBytes=341,158.

### Interpretation grounded in code
- sourceResolveMs is 25.853s (~63.8% of total); readMs is 10.765s (~26.6%). Serialization and cache-key creation are negligible in this sample; cache write is 1.502s.
- `page2Source_()` calls `mantulGetReadyReadIndex_()`; that helper calls `mantulRawLastDataRow_()`.
- `mantulRawLastDataRow_()` currently reads the full YEAR column from row 2 to getLastRow() via `getRange(2,1,lastRow-1,1).getValues()`, then scans backwards. With ~131k source rows, this is a strong candidate for most of sourceResolveMs, but not yet isolated as the exact duration. It must not be removed blindly because it checks the RAW transaction boundary against the read-index source boundary.
- page2Source_() also opens database and sheet metadata; nested timing is needed to distinguish those costs from the full YEAR-column read.

### Next safe action
- Add nested, read-only timing details to Page2 source resolution: database open, property reads, fact lookup, read-index resolve, sheet lookups, RAW boundary validation, YEAR column read/cell count/reverse scan, and index metadata checks.
- Preserve existing readiness conditions and return behavior. Do not change cache invalidation, RAW/index validation, filter logic, or any data sheets in this diagnostic patch.
- After push and user New version deployment, collect initial plus filter diagnostics. If YEAR-column read is proven dominant, design a safer constant-time boundary check backed by refresh-maintained metadata and explicit stale detection. Never accept same-row content changes as valid solely because row count is unchanged; preserve source revision/invalidation semantics.

No data or dashboard business logic changed by this audit step.

### Tambahan log PAGE2 FILTER DIAGNOSTICS — 2 Dec 2026, 07:54:11
- cacheHit=false; source=P2_OUTLET_FACT; sourceRows=91,380.
- sourceResolveMs=32,035; sourceVersionMs=810; cacheKeyMs=2; cacheLookupMs=39; readMs=11,446; aggregateMs=395; serializeMs=1; cacheWriteMs=302; serializeBytes=132,390; totalMs=45,033.
- sourceResolveMs menyumbang sekitar 71.1% dari total server time; readMs sekitar 25.4%. Ini mengonfirmasi bahwa biaya source resolution bukan hanya masalah initial load, melainkan juga terjadi pada request filter.
- Log ini tidak memuat `sourceResolveDetails` bertingkat; kemungkinan diambil sebelum deployment nested-timing patch. Jangan menyimpulkan sub-komponen yang tepat sampai sourceResolveDetails tersedia.
### Koreksi audit nested diagnostics — 2 Dec 2026
- User supplied Version 298 execution screenshot and logs: initial at 08:41:53 had cacheHit=false, sourceResolveMs=28,348, sourceResolveDetails={}, sourceVersionMs=395, readMs=11,320, totalMs=43,138. Filter at 08:44:19 had cacheHit=false, sourceResolveMs=20,218, sourceResolveDetails={}, sourceVersionMs=402, readMs=6,912, aggregateMs=195, cacheWriteMs=450, totalMs=28,268.
- Screenshot also showed an earlier execution at 08:46:03: cacheHit=true, sourceResolveMs=22,929, sourceResolveDetails={}, totalMs=23,863. Cache hit still pays source resolution before cache lookup.
- Important source audit correction: Code.gs already accepts the optional trace in mantulGetReadyReadIndex_(trace) and mantulRawLastDataRow_(sheet, trace), but the branch's page2Source_() was still declared without a parameter and called mantulGetReadyReadIndex_() without passing the trace. Therefore sourceResolveDetails stayed empty. Earlier statement that nested trace was already flowing through was incorrect; do not ask user to retest that broken wiring.
- Corrective commit changes only page2Source_(trace) to time database open and fact lookup, pass an indexTrace into mantulGetReadyReadIndex_, and attach nested details. No business logic, data, cache keys, source validation conditions, or fact read behavior changed.
- After workflow success and a New version deployment, verify logs include non-empty sourceResolveDetails.indexDetails, especially rawBoundaryDetails.yearColumnReadMs, yearCellsRead, reverseScanMs, plus database/property/sheet/index metadata timings. Then compare initial and filter. Do not optimize or remove boundary validation until these measurements identify the dominant sub-step.

## 2 Dec 2026 — Nested Page 2 timings prove RAW YEAR-column scan is the bottleneck

### Latest user-provided logs (09:14:19 initial; 09:15:03 filter)
- Initial: cacheHit=false; source=P2_OUTLET_FACT; sourceRows=91,380; sourceResolveMs=27,108; databaseOpenMs=288; factLookupMs=2; indexResolveMs=26,429; indexDetails.databaseOpenMs=10; propertiesMs=38; sheetLookupMs=3; rawBoundaryMs=26,187; rawBoundaryDetails.yearColumnReadMs=26,102; yearCellsRead=131,066; reverseScanMs=0; indexMetadataMs=190; sourceVersionMs=421; readMs=7,677; metaMs=183; aggregateMs=465; serializeMs=3; cacheWriteMs=442; totalMs=36,393.
- Filter: cacheHit=false; source=P2_OUTLET_FACT; sourceRows=91,380; sourceResolveMs=25,836; databaseOpenMs=598; factLookupMs=5; indexResolveMs=24,764; indexDetails.databaseOpenMs=43; propertiesMs=70; sheetLookupMs=3; rawBoundaryMs=24,441; rawBoundaryDetails.yearColumnReadMs=24,350; yearCellsRead=131,066; reverseScanMs=0; indexMetadataMs=206; sourceVersionMs=461; readMs=8,323; aggregateMs=294; serializeMs=2; cacheWriteMs=448; totalMs=35,466.

### Confirmed diagnosis
- The dominant delay is now isolated: every Page 2 request calls page2Source_() -> mantulGetReadyReadIndex_() -> mantulRawLastDataRow_(), which reads all 131,066 YEAR cells using getRange(2,1,lastRow-1,1).getValues().
- YEAR-column read takes 26,102 ms initial and 24,350 ms filter; reverseScan is 0 ms. Thus almost all sourceResolve/indexResolve time is the Spreadsheet read call, not JavaScript scanning, Drive revision, cache key, cache lookup, metadata, aggregation, serialization, or cache write.
- Initial total 36,393 ms; filter total 35,466 ms. Source resolution accounts for ~74.5% and ~72.9% of total respectively. The YEAR read alone is ~71.7% and ~68.7% of total.
- Page 2 reads P2_OUTLET_FACT for its data payload (source=P2_OUTLET_FACT, readMs 7.7–8.3s); the 24–26s delay is a separate readiness validation read from RAW_DATA_SALES column A. It is not reading P2_EVENT_INDEX transaction rows for the Page 2 payload.

### Important architecture/safety constraint before optimizing
- Do NOT simply remove mantulRawLastDataRow_() or replace it with getLastRow() without proving the boundary contract. The helper intentionally uses YEAR column A because helper columns Z:AC and historical blank/trailing-row behavior can make generic last-row/navigation methods unsafe.
- getDatabaseRevision_() / DriveApp.getLastUpdated() is currently used in Page2 source versioning and took only ~421–461ms in these samples. It may be useful as a conservative invalidation signal, but it is workbook-wide, not RAW-sheet-specific; edits to derived sheets can also change the spreadsheet file timestamp. It is not yet proven to be a safe drop-in replacement for the RAW boundary validation.
- Next work is an audit-only pass of every RAW_DATA_SALES mutation path: monthly importer, refresh functions, bootstrap/build functions, append/replace helpers, and any manual-edit expectations. Determine which paths can update a RAW-specific generation/revision marker atomically and whether manual edits are supported. Then design a constant-time readiness check with safe fallback to the existing full YEAR scan whenever revision/boundary state is unknown or stale.
- Consider an installable onEdit trigger only for manual edits if appropriate, but do not assume it catches script/API writes; controlled script mutation paths must update the marker explicitly. Do not install triggers or change data behavior until all mutation paths are audited.
- No performance optimization or data mutation has been made based on these logs yet. The next patch should first add/validate a RAW-specific revision protocol or another proven freshness mechanism, then benchmark. Keep existing full scan as fallback/rollback until parity and stale-data tests pass.

### Next test plan
1. Audit all RAW write functions and triggers, document each write type (manual edit, monthly replace/import, bootstrap, scripted append/repair).
2. Design a RAW-specific revision token and stored read-index source token; ensure all controlled RAW writes invalidate/update it, and unknown states force the current full validation.
3. Test append, same-row value edit, row deletion/clear, monthly partition replacement, and unrelated derived-sheet update; verify no stale index can be accepted.
4. Only after those tests pass, replace the per-request 131k-cell read with a constant-time validation path; retain an explicit read-only audit function for deep parity checks.
5. Re-run Page 2 initial/filter diagnostics and compare numbers; then evaluate partitioned reads separately. Do not rebuild RAW/INDEX/FACT or touch Page 1/P1_FACT/TARGET/BE.

### Follow-up audit: RAW mutation paths identified (read-only source inspection)
- `DataService.gs` legacy full import: stages RAW into `RAW_STAGING`, then renames current `RAW_DATA_SALES` to a backup and publishes the staged sheet under the canonical name (`nextRaw.setName(RAW_DATA_SHEET_NAME)`, around lines 287–319). Any RAW-specific revision protocol must be committed only after the paired publish/rollback succeeds.
- `DataService.gs` monthly import: stages monthly RAW rows, backs up/replaces the selected month partition (`monthlyImportWriteBackup_`, `monthlyImportReplacePartition_` / `monthlyImportAppendRows_` helpers), and on successful completion explicitly sets `MANTUL_READ_INDEX_STATUS`, `PAGE2_FACT_STATUS`, and `PAGE34_FACT_STATUS` to STALE (around lines 775–778). This is a controlled RAW write path and must update/invalidate a RAW revision marker at the same successful commit boundary.
- `Code.gs` refresh/bootstrap paths inspected here primarily read RAW and write derived INDEX/FACT/staging sheets; monthly read-index refresh writes `P2_EVENT_INDEX` but not RAW. These should not increment a RAW-content revision just because derived sheets changed.
- `Code.gs` includes a monthly tail/index refresh and bootstrap source checks that call `mantulRawLastDataRow_()`; replacing that helper globally would affect rebuild/recovery/audit flows as well as Page 2. Any fast check should initially be isolated to Page 2 source readiness, leaving deep validation helper behavior unchanged.
- Manual edits to RAW_DATA_SALES are a separate mutation channel and were not proven to be covered by the controlled import functions. Script/API writes do not reliably invoke simple onEdit triggers. Before adopting a RAW revision marker, decide whether manual edits are supported and explicitly cover them (e.g. installable edit trigger for human edits plus explicit marker updates in every script write path), with conservative fallback when marker state is unknown.
- No code change has been made to the RAW write paths or readiness validation. The handoff update is documentation only.

## 2 Dec 2026 — Continue RAW revision safety audit

### Source audit conclusions
- `mantulRawLastDataRow_()` reads YEAR column A rows 2:lastRow and is intentionally used for true RAW transaction boundary; do not alter this global helper as it is used by validation, bootstrap, audits, monthly refresh and status reporting.
- Controlled live RAW mutation paths confirmed in current source: (1) legacy full import `finishSalesImport(payload)` publishes `RAW_STAGING` by renaming current RAW to backup and staging to `RAW_DATA_SALES`, with rollback on failure; (2) monthly import `finishMonthlyDataImport(payload)` clears the selected period's A:Y values and appends replacement rows, then marks read INDEX and P2/P34 facts STALE. Its rollback restores prior period rows and prior stale/status properties.
- `beginMonthlyDataImport`, append-chunk functions and stage clearing modify staging sheets only, not live RAW. `monthlyImportWriteBackup_()` writes backup sheets only. `refreshMantulDashboard()` / read-index and fact refresh functions read RAW and write derived sheets; they are not RAW mutation paths. Bootstrap publishes INDEX/P2/P34 staging sheets, not RAW.
- `monthlyImportAppendRows_()` writes only A:Y and deliberately preserves helper formulas/columns beyond Y. The monthly clear helper likewise clears only A:Y. Preserve this contract.
- `appsscript.json` has no trigger declarations and source files contain no `onEdit`/`onChange` handler. Bootstrap installs a time-based trigger for `mantulContinueDashboardBuild`; that is a derived-build trigger, not a RAW-edit invalidation mechanism.
- Installable triggers are not fully represented in Git and may be account-owned; `ScriptApp.getProjectTriggers()` exposes only triggers visible to the account running the function. Added a read-only audit function `auditMantulProjectTriggersReadOnly()` to report visible handlers/event types/source without creating or deleting triggers.
- Next action after workflow success: owner runs `auditMantulProjectTriggersReadOnly()` in Apps Script and shares the log. Also inspect Apps Script left sidebar Triggers manually if there are triggers created under another account. Do not install onEdit yet.

### Safety decision
- Do not implement RAW revision marker yet. Manual RAW edits are possible and the full trigger inventory is not yet known. First establish whether RAW is expected to be edited manually; if yes, ensure a reliable human-edit invalidation path and explicitly update revision in both controlled full/monthly import success paths. For script-based edits, marker updates must be explicit; onEdit does not cover script/API writes.
- Keep the current full YEAR scan as the fallback until trigger inventory, manual-edit policy, import success/rollback semantics, and same-row-value-change tests are all addressed.

### User trigger audit result — 2 Dec 2026, 10:56
- User ran `auditMantulProjectTriggersReadOnly()` successfully. Result: `ok:true`, `readOnly:true`, `visibleTriggerCount:0`, `triggers:[]`, elapsed 72ms.
- Interpretation: no installable project triggers are visible to the account that executed the audit. This does not prove there are no triggers owned by another account; `ScriptApp.getProjectTriggers()` is account-scoped. Source inspection also found no onEdit/onChange handler and appsscript.json declares no trigger configuration.
- Therefore there is currently no visible installable edit trigger that would invalidate a RAW revision marker after manual edits. Do not implement marker-based fast validation until the user's policy on manual RAW edits is confirmed and any other owner/editor trigger inventory is checked if relevant.
- Outstanding user decision: confirm whether RAW_DATA_SALES A:Y will continue to be edited directly by hand, or whether all future changes will be made only through controlled import functions. If manual edits remain, design an explicit, reliable invalidation approach; otherwise document/guard the controlled-write-only contract and update marker in both full and monthly import success paths. Keep full YEAR scan as fallback until implemented and tested.
- No code or data changes made in response to this audit result.

## 2 Dec 2026 — User confirms controlled-import-only RAW policy

### User decision
- User explicitly confirms: going forward, all changes to `RAW_DATA_SALES` will be made through an import process; direct manual edits are not part of the intended operating procedure.
- User reminds that raw source files are already prepared in the shared Google Drive folder and were audited previously. Folder: `https://drive.google.com/drive/folders/1QGkja3fEuTvFVn5C1Yw09JlfmqsuCCjU?usp=sharing`. Do not ask user to upload/re-audit the same files without a specific gap.
- Preserve prior source audit findings and unresolved blockers: DB BAC mismatch through 28 Nov; GMP LGS/LSE differences on 28 Nov; EPM Daily 29–30 Nov rows and DB MBO 65 later rows require reconciliation; EPM Monthly replaces EPM Daily for the same subdist-period; 164 OTHERSB blank metric rows remain blank; transaction detail dedupe must not use TRX_NUMBER alone; keep negative/return/adjustment rows.

### Critical distinction: files prepared vs importer capability
- The user has prepared source files and their formats/content were audited. This does NOT mean a production source-aware importer already exists.
- Existing `finishSalesImport(payload)` full importer and `finishMonthlyDataImport(payload)` monthly importer still expect standardized staging/workbook data (P1_FACT + RAW_DATA_SALES). They are not yet proven to parse the raw EPM/GMP/DB source workbooks directly.
- Therefore do not claim raw-source import is ready. The audited raw-source ingestion workflow (inventory/normalization/mapping/reconciliation/preview/approval/backup/rollback/commit/incremental read-model refresh/validation) remains to be implemented.

### Page 2 optimization decision
- Controlled-import-only policy makes a RAW revision marker feasible, provided every successful live RAW mutation path updates it atomically at the commit boundary and rollback restores the prior marker.
- Full import path: `finishSalesImport(payload)` publishes staged RAW by sheet rename and has backup/rollback. Add marker update only after successful publish of the new RAW and restore prior marker in rollback.
- Monthly import path: `finishMonthlyDataImport(payload)` replaces one year/month A:Y partition and marks INDEX/FACT STALE. Add marker update only after RAW + P1 commit and validations succeed; preserve prior marker on rollback.
- Stage writes, backup writes, INDEX/FACT rebuilds, audits, and status reads must NOT increment the RAW revision.
- Record the RAW revision consumed by a completed `P2_EVENT_INDEX` build. Page 2 fast readiness should compare the lightweight RAW revision with the index source revision and existing COMPLETE/source metadata; it must not perform the 131k-cell YEAR scan on every request.
- Keep deep `mantulRawLastDataRow_()` validation for explicit audits/bootstrap/recovery. Do not globally replace it.
- Before coding, audit exact rollback/catch blocks and the exact INDEX completion point/property semantics. Add a safe legacy fallback if revision properties are absent or inconsistent. Test same-row-count content change, full import success/failure rollback, monthly import success/failure rollback, and no revision change for stage/index-only writes.

### Next implementation sequence
1. Finish source audit of full/monthly importer rollback boundaries and INDEX build completion metadata.
2. Design property names/version contract for `RAW_CONTENT_REVISION` and `MANTUL_READ_INDEX_SOURCE_REVISION` (or align with existing version properties if suitable).
3. Implement revision updates/restoration only in the two successful live RAW import commit paths.
4. Persist source revision on successful INDEX build; retain deep validation for explicit audit/recovery.
5. Switch only Page 2 source readiness to lightweight revision comparison with conservative fallback.
6. Push code and handoff; wait for Actions success; owner deploys Web App manually if runtime code changed.
7. Test controlled-import marker behavior and Page 2 diagnostics; only then consider fact partitioning/cache follow-ups.

### Safety
- No raw source files were imported by this decision. No database data changed.
- No source code change made in this step; this is a policy/handoff update only.

## 2 Dec 2026 — Audit import commit/rollback and INDEX completion boundary

### Full import (`DataService.gs: finishSalesImport`)
- Validates both staging sheets and headers before touching live sheets.
- Publish sequence renames current DATA and RAW to backup names, then renames staging sheets to canonical names. A catch block rolls both sheets back as a pair if publish rename fails.
- The rollback catch currently covers the rename/publish sequence only. After successful rename, code writes `SALES_LAST_UPDATED` and `PAGE2_RAW_UPDATED`, logs success, clears import session, and refreshes dashboard cache. These post-publish operations are outside the publish rollback catch; cache/log failures are mostly caught, but `cacheDashboardData_()` is not caught.
- Revision marker must be committed immediately after both canonical sheet names are successfully published, before post-publish side effects. If marker write itself fails, either rollback both sheets and restore prior marker, or leave derived read models explicitly STALE and force fallback; do not falsely claim import rolled back when the live RAW has already changed.

### Monthly import (`DataService.gs: finishMonthlyDataImport`)
- Captures prior P1 and RAW period rows and writes backups before live mutation.
- Captures old timestamps and stale/read-index/fact status properties. In the try block it replaces the RAW A:Y period and P1 period, validates RAW headers, writes timestamps and marks read INDEX/P2/P34 facts STALE.
- Its catch restores both P1 and RAW period rows and restores captured timestamps/status properties. This is the clearest transaction boundary for a RAW revision update: save old revision before try; set new revision only after both replacements and header validation succeed; restore old revision inside rollback.
- `monthlyImportAppendRows_()` writes only A:Y; preserve Z:AC helper columns.

### INDEX completion metadata
- `mantulGetReadyReadIndex_()` currently checks `MANTUL_READ_INDEX_STATUS=COMPLETE`, source spreadsheet ID, `MANTUL_READ_INDEX_SOURCE_LASTROW`, physical INDEX last row and column width, then performs the expensive full RAW YEAR scan to compare the true RAW boundary.
- Current readiness metadata does not contain a RAW content revision. A row-count/last-row token alone cannot detect same-row-count content replacement.
- Source search confirms the index completion metadata writes `MANTUL_READ_INDEX_STATUS`, `MANTUL_READ_INDEX_SOURCE_ID`, and `MANTUL_READ_INDEX_SOURCE_LASTROW`; need preserve those checks and add an explicit source revision captured from RAW at the moment the index build has fully completed.
- The read-index completion point is the only safe place to stamp INDEX source revision COMPLETE; do not stamp at bootstrap start, staging initialization, or partial chunk writes.

### Implementation decision / next patch
- User has explicitly confirmed all future RAW content changes go through controlled import; direct manual RAW editing is not intended.
- Implement a monotonic RAW revision token using Script Properties. For full import, advance only after paired DATA+RAW publish succeeds. For monthly import, advance only after RAW+P1 partition replacement and header validation succeeds; restore previous revision in monthly rollback.
- When RAW revision advances, mark `MANTUL_READ_INDEX_STATUS`, `PAGE2_FACT_STATUS`, and `PAGE34_FACT_STATUS` STALE (or ensure index source revision mismatch makes all dependent models unready). The import process must never leave old INDEX/FACT marked COMPLETE against new RAW.
- When a read-index build completes successfully, store `MANTUL_READ_INDEX_SOURCE_REVISION` equal to current RAW revision alongside existing source ID/last row metadata. Partial/failed builds must not update it.
- Fast Page 2 readiness: if revision properties exist, are valid and match, preserve existing source ID/status/physical index dimensions and skip only `mantulRawLastDataRow_()`. If properties are absent/malformed/mismatch, use existing deep boundary validation or reject index and trigger normal refresh path. Keep deep audit helper unchanged.
- Before committing code, inspect exact index completion code blocks and all status transitions one more time, then implement a small atomic helper for revision advancement and index revision stamping.

### No data changes
- This was a source/handoff audit only. No import was run, no RAW/P1/INDEX/FACT sheets were changed, and no deployment was made.

## 2 Dec 2026 — Fix deployment blocker in revision-marker readiness code

- GitHub Actions #841 and #842 both failed in `clasp push --force`, not because of credentials or authorization.
- Exact Apps Script compiler error: `SyntaxError: Identifier 't2' has already been declared line: 582 file: Code.gs`.
- Root cause: `mantulGetReadyReadIndex_()` declared `const t2` once for sheet lookup timing and again for index metadata timing in the same function scope.
- Fixed the second timer variable to `tMeta` and updated the corresponding `indexMetadataMs` duration calculation.
- Code-only change committed as `d246757117b0ef7ea9dc6fc04f0ac6bc4a27d3f8`; no spreadsheet data, import session, rebuild, or deployment was touched.
- Next: verify the new GitHub Actions run. If Apps Script reports another syntax/runtime validation issue, inspect that exact error before making any further edits. Do not deploy manually or run import/rebuild until the push succeeds and source is reviewed.


## 2 Dec 2026 — Page 2 full diagnostics helper fix

- User ran `testPage2FullDiagnostics()` after the revision-marker fast-path test; it failed at `Page2Service.gs:963` with `TypeError: Cannot read properties of undefined (reading 'length')`.
- Inspected the exact `page2BuildDashboardData_()` return schema. It exposes `kpi`, `monthly`, `daily`, `donut`, `sbu`, `byTeam`, `customerTrend`, and `updatedAt`; it does **not** expose `pareto`. The diagnostics helper incorrectly attempted `data.pareto.length`, causing the exception. This was a diagnostics-only bug, not evidence of revision-marker failure or data corruption.
- Patched `testPage2FullDiagnostics()` to report existing schema fields (`byTeamRows`, `customerTrendRows`) and safely count optional arrays. Commit: `dd9b9157a2388abeaef6863c3fc7a9a6b424a8c4`.
- No spreadsheet data, cache, import, rebuild, or deployment was changed. Next: wait for GitHub Actions push success, then rerun `testPage2FullDiagnostics()` once and inspect its log. Continue with controlled import invalidation tests only after diagnostics pass.


## 2 Desember 2026 — Hasil MANTUL BOOTSTRAP READ-ONLY AUDIT (12:16)

### Hasil runtime yang dikirim pengguna
- Fungsi audit selesai normal (Eksekusi dimulai 12:16:23; Eksekusi selesai 12:16:36).
- readOnly: true; tidak ada perubahan data atau proses build yang dijalankan.
- Spreadsheet: SALES PERFORMANCE DATABASE 2026.
- checkpoint: null; daftar triggers: [].
- Status properties: MANTUL_READ_INDEX_STATUS = COMPLETE; PAGE2_FACT_STATUS = COMPLETE; PAGE34_FACT_STATUS = COMPLETE.
- Ukuran sheet (lastRow mencakup header): RAW_DATA_SALES lastRow 131,067 (25 kolom); P2_EVENT_INDEX lastRow 131,067 (25 kolom); P2_OUTLET_FACT lastRow 91,381 (16 kolom); P34_EVENT_FACT lastRow 125,528 (19 kolom).
- Tidak ada sheet staging/build yang tertinggal: P2_EVENT_INDEX_BUILD, P2_OUTLET_FACT_BUILD, P2_OUTLET_FACT_PACK, P34_EVENT_FACT_BUILD, dan P34_EVENT_FACT_PACK semuanya tidak ada.
- Sheet live yang dilaporkan semuanya visible.

### Interpretasi dan batas kesimpulan
- Checkpoint null + status COMPLETE + tidak ada trigger menunjukkan bootstrap tidak sedang berjalan dan read model dilaporkan selesai.
- lastError masih menyimpan exception Spreadsheet service timeout lama di mantulBootstrapNewSheet_ → mantulBootstrapFactInit_ → mantulBootstrapP34Step_ → mantulContinueDashboardBuild_. Karena audit selesai dan checkpoint null, ini adalah catatan error tersimpan; bukan bukti bahwa eksekusi audit saat ini timeout atau bootstrap masih aktif.
- Jumlah baris fisik saat ini berbeda dari snapshot audit lama pada P2_OUTLET_FACT (91.380 data rows) dan P34_EVENT_FACT (125.097 data rows). Jangan menyimpulkan ada masalah hanya dari perbedaan snapshot; perlu parity/reconciliation yang sesuai dengan RAW live saat ini.
- Audit bootstrap ini hanya memeriksa checkpoint, status, dimensi sheet, dan keberadaan staging. Ini belum membuktikan parity isi INDEX dengan RAW, keunikan grain FACT, atau akurasi agregat P2/P34.

### Keputusan / larangan
- Jangan jalankan bootstrap/rebuild ulang hanya karena lastError lama masih tersimpan.
- Jangan hapus sheet, ubah checkpoint/property secara manual, atau jalankan import sebagai bagian dari audit ini.
- Langkah berikutnya adalah audit read-only yang terarah: (1) validasi RAW ↔ P2_EVENT_INDEX per baris/kolom dan revision marker, (2) audit duplikasi grain serta total VAL pada P2_OUTLET_FACT, (3) audit grain/total VAL pada P34_EVENT_FACT. Gunakan fungsi audit yang tidak menulis data dan pecah proses jika berisiko timeout.
- File sumber 29–30 Nov tetap belum dianggap terimpor hanya berdasarkan hasil audit ini; status sumber/import harus diverifikasi terpisah.

### Perubahan sesi ini
- Hanya HANDOFF_MANTUL.md yang diperbarui untuk mencatat hasil audit dan langkah berikutnya.
- Tidak ada source code Apps Script, spreadsheet, import, rebuild, cache, atau deployment yang diubah.


## 2 Desember 2026 — Penelusuran jalur bootstrap, incremental append, dan monthly refresh

### Source yang ditelusuri
- `Code.gs` blob SHA: `96f0e290e10128ae5bc3b0b3630676d52ebbad95`.
- `Page2Service.gs` blob SHA: `dcffaa1ba8f264d4f23ea2ee1cb6a92033b16a17`.
- `Page3Service.gs` blob SHA: `342278dd3e19bd22363fab6db585b631396a3d91`.
- `Page4Service.gs` blob SHA: `b78f04823f0eb3b7878bd25c4d291685f670fbb9`.
- Branch: `perf/page2-single-pass`. Penelusuran ini read-only; belum ada perubahan source atau spreadsheet.

### 1. Bootstrap bertahap — sumber langsung duplikasi antarbatch
- `mantulStartOrResumeBootstrap_()` menggunakan `MANTUL_BOOTSTRAP_BATCH_` (2.500 source rows) dan menjalankan fase INDEX lalu P2/P34.
- `mantulBootstrapP2Step_()`: setiap iterasi P2_BUILD membaca satu batch, membuat `new Map()`, mengelompokkan dengan key A:N, lalu menulis hasilnya ke P2 staging. Jumlah row hasil tiap batch disimpan dalam `state.chunkRows`.
- `mantulBootstrapP34Step_()`: pola sama, key A:N + Q:R, dengan akumulasi VALUE, CARTON, dan SOURCE ROWS.
- Fase P2_PACK/P34_PACK hanya menyalin output tiap chunk secara berurutan ke PACK. Tidak ada global merge antara chunk.
- Fase P2_VERIFY/P34_VERIFY memeriksa jumlah SOURCE ROWS dan VALUE; P34 juga CARTON. Tidak ada pemeriksaan key uniqueness sebelum `mantulBootstrapPublish_()`.
- Kesimpulan: bootstrap secara desain dapat menerbitkan key sama lebih dari sekali bila source key berada di batch berbeda. Ini cocok dengan pola sampel audit, walaupun batch ID audit tetap inferensi dan bukan metadata batch eksplisit.

### 2. Incremental append FACT — juga mengizinkan key berulang lintas append
- `refreshPage2OutletFactIncremental_()` di Page2Service.gs dan `refreshPage34EventFactIncremental_()` di Page3Service.gs membaca source rows setelah watermark, mengelompokkan hanya batch tambahan dengan Map baru, lalu append ke FACT yang ada.
- Keduanya tidak mencari/merge key terhadap prefix FACT sebelumnya.
- Validasi incremental hanya memeriksa source count, VALUE, dan CARTON (P34), bukan keunikan global.
- Ini berarti jalur incremental memang dapat menambah key yang sudah ada di FACT lama.
- Penting: pencarian referensi langsung di source yang ditelusuri tidak menemukan pemanggilan kedua fungsi incremental FACT dari `refreshMantulDashboard()` saat ini. Keduanya masih tersedia sebagai maintenance/helper entry points; tidak boleh diasumsikan sebagai jalur refresh utama saat ini.

### 3. Monthly refresh — jalur refresh utama saat ini
- `refreshMantulDashboard()` saat ini memanggil `refreshMantulReadIndexMonthly_()`.
- Jika INDEX UPDATED/REBUILT, fungsi utama memanggil `refreshPage2OutletFactMonthly_()` dan `refreshPage34EventFactMonthly_()`.
- Kedua fungsi monthly membaca seluruh partisi bulan aktif dan mengelompokkannya dengan satu Map untuk partisi tersebut; key P2 A:N, key P34 A:N + Q:R.
- `mantulPublishMonthlyFact_()` membangun staging dari prefix FACT lama ditambah hasil tail bulan aktif. Jika period sama, tail lama diganti; jika period baru, tail baru ditambahkan setelah prefix.
- Validasi partisi memeriksa SOURCE ROWS dan VALUE; P34 juga CARTON. Tidak ada validasi uniqueness terhadap seluruh staging sebelum publish.
- Dampak: key duplikat dalam partisi bulan aktif yang diganti akan dikompakkan pada refresh itu; duplikasi yang sudah ada di prefix historis tetap disalin apa adanya. Bulan baru dikelompokkan internal, tetapi belum ada guard yang memastikan key tidak bertabrakan dengan prefix.

### 4. Full builder non-bootstrap
- `buildPage2OutletFact()` dan `buildPage34EventFact()` membangun satu Map global dari semua rows yang dibaca; secara algoritmik key akan unik dalam satu full build.
- Namun fungsi tersebut membaca/menahan dataset penuh dalam memori dan menulis staging satu eksekusi. Risiko waktu/memori Apps Script belum diukur untuk 131 ribu source rows; jangan jalankan sebagai perbaikan produksi tanpa uji terpisah.

### Kesimpulan arsitektur
- Bootstrap chunk-local + pack tanpa merge adalah penyebab desain yang jelas untuk duplikasi antarbatch.
- Incremental append juga tidak menjamin uniqueness global karena hanya mengelompokkan rows baru.
- Monthly refresh adalah jalur utama yang saat ini dipanggil dashboard; ia mengompakkan tail bulan aktif, tetapi mempertahankan prefix historis apa adanya dan belum menjalankan global uniqueness guard.
- Audit menemukan 47 grup duplikat P2 dan 21 grup P34. Tanpa provenance per-row, tidak dapat dipastikan dari data FACT saat ini apakah setiap key duplikat berasal dari bootstrap, incremental append lama, atau kombinasi keduanya.

### Rekomendasi perbaikan (belum diimplementasikan)
1. Tambahkan tahap merge/compaction staging yang bounded dan resumable, atau desain bucket/partition merge yang tidak membutuhkan satu Map global 131 ribu rows.
2. Jalankan merge pada seluruh FACT staging, bukan hanya tail, agar prefix historis ikut dikompakkan.
3. Tambahkan verifikasi key uniqueness atas staging final sebelum publish, selain SOURCE ROWS, VALUE, CARTON, row count, dan rekonsiliasi bulanan.
4. Pastikan incremental append tidak mengintroduksi key duplikat global: merge hanya ke affected keys melalui indeks/bucket yang terukur, atau tandai FACT perlu compaction; jangan mengklaim uniqueness jika append masih batch-local.
5. Monthly replacement harus mempertahankan uniqueness terhadap prefix, bukan hanya di dalam tail.
6. Uji semua proses di staging terisolasi dengan checkpoint/resume dan rollback. Jangan ubah FACT live, RAW, INDEX, P1_FACT, TARGET/BE, atau jalankan import/rebuild sampai desain dan test harness disetujui.

### Status sesi
- Tidak ada source code diubah, tidak ada commit source dibuat, tidak ada workflow baru dijalankan.
- Tidak ada fungsi Apps Script dijalankan oleh assistant; tidak ada sheet/property/cache/trigger/deployment yang diubah.
- Source trace selesai; langkah berikutnya adalah merancang opsi compaction/merge yang aman dan membandingkan biaya serta risiko sebelum implementasi.


## 2 Desember 2026 — Desain teknis kompaksi global FACT

### Pekerjaan sesi ini
- Membaca ulang HANDOFF dan source branch perf/page2-single-pass sebelum melanjutkan.
- Mengonfirmasi grain yang dipakai builder: P2 key A:N; P34 key A:N + Q:R. Agregat P2: VAL + SOURCE ROWS; P34: VAL + CARTON + SOURCE ROWS.
- Mengonfirmasi monthly refresh saat ini hanya mengelompokkan partisi tail lalu menyalin historical prefix apa adanya; jadi tail compact belum menjamin uniqueness global.
- Mengonfirmasi jalur incremental append mengelompokkan batch baru lalu append ke FACT lama tanpa global key reconciliation.
- Menyusun spesifikasi kompaksi dengan staging terpisah, state machine, deterministic overwrite untuk retry, carry lintas batch, validasi global, READY/PUBLISH terpisah, backup dan rollback.
- Menambahkan benchmark gate untuk Google Sheets Range.sort(); sort + merge masih kandidat, bukan asumsi performa. Hash-bucket menjadi fallback bila benchmark sort gagal.

### Artefak
- Dokumen desain lengkap: FACT_COMPACTION_DESIGN.md.
- Commit dokumentasi: 274726acae21d17b1ba26e313e1798e97a3c42a7.
- Tidak ada source code Apps Script yang diubah.
- Tidak ada fungsi Apps Script yang dijalankan.
- Tidak ada perubahan spreadsheet, FACT, RAW, INDEX, Script Properties, trigger, cache, atau deployment.
- Tidak ada workflow success yang diklaim pada sesi ini.

### Keputusan dan langkah berikutnya
1. Review desain FACT_COMPACTION_DESIGN.md sebelum implementasi.
2. Siapkan fixture test/fault injection dan benchmark pada salinan workbook; jangan benchmark sort pada workbook produksi.
3. Sebelum patch source, fetch ulang HANDOFF dan semua source terkait dari branch terbaru.
4. Implementasi awal harus berupa fungsi staging-only / candidate builder; tidak boleh publish otomatis.
5. Pertahankan guard bahwa bootstrap, incremental, dan monthly refresh tidak boleh menandai FACT COMPLETE jika uniqueness global belum terbukti.
6. Publish ke FACT live hanya setelah persetujuan eksplisit pengguna dan seluruh validasi + dashboard parity lulus.

## 2 Desember 2026 — Tahap A fixture test compaction

### Pengujian lokal
- Menjalankan fixture JavaScript terisolasi untuk key P2 A:N dan P34 A:N + Q:R, mengikuti serialisasi `JSON.stringify` builder yang ada.
- 8 input rows menjadi 6 output rows unik pada kedua pola key.
- Duplicate groups setelah merge: 0 untuk P2 dan P34.
- Total VAL tetap 55; CARTON tetap 14; SOURCE ROWS tetap 8.
- Grup yang terpotong batas batch tetap tergabung karena carry key/agregat dipertahankan antarbatch.
- Retry setelah output write sukses tetapi checkpoint belum tersimpan menulis ulang offset deterministik yang sama; tidak menghasilkan row duplikat.
- Simulasi checkpoint committed dan restart dari cursor tersimpan juga menghasilkan output yang benar dan transisi ke VERIFY.
- Semantik key lulus: number 123 berbeda dari string "123"; null berbeda dari string kosong; delimiter dan Unicode tidak menimbulkan collision.
- Date JavaScript dan string ISO yang sama menghasilkan key JSON identik karena JSON.stringify(Date) menjadi string ISO. Ini adalah semantik builder saat ini dan wajib dipertahankan, bukan dianggap sebagai perbedaan tipe.

### Artefak dan batasan
- Laporan: FACT_COMPACTION_FIXTURE_TEST.md, commit `46faff9ddefefdb7d7dc721c507938249782b1dc`.
- Uji hanya pada JavaScript terisolasi; bukan runtime Apps Script atau Google Sheets.
- Belum ada source code Apps Script yang diubah.
- Tidak ada fungsi Apps Script yang dijalankan dan tidak ada perubahan spreadsheet, Script Properties, cache, trigger, atau deployment.
- Belum ada bukti performa Range.sort() atau stabilitas checkpoint terhadap fault runtime nyata.

### Keputusan / langkah berikutnya
1. Lanjutkan fault-injection test model untuk crash pada write/checkpoint/phase boundary, termasuk validasi staging saat resume.
2. Tetapkan helper-key encoding yang aman untuk sel Google Sheets dan tetap identik terhadap key JSON.stringify saat ini.
3. Benchmark Range.sort() hanya pada salinan workbook; jangan pada spreadsheet produksi.
4. Setelah test model dan benchmark lulus, baru buat candidate builder staging-only. Publish tetap memerlukan persetujuan eksplisit pengguna.

## 2 Desember 2026 — Range.sort benchmark pada salinan workbook

- Pengguna memberikan ID workbook salinan: `1gMcbmBN69U7LgDugVaOU5h8qNtYC1t6gmk54YV3rrAA`.
- Ditambahkan `SortBenchmark.gs` untuk mengukur `Range.sort()` hanya pada salinan tersebut. Fungsi menolak ID produksi dan memeriksa nama workbook harus persis `SALES PERFORMANCE DATABASE 2026 - SORT BENCHMARK` sebelum membuat scratch sheet.
- Benchmark dipisah menjadi dua eksekusi agar durasi masing-masing terukur dan risiko timeout lebih kecil:
  1. `runMantulP2SortBenchmarkOnCopy()`: sort grain P2 A:N (14 kolom), saat ini sekitar 91 ribu baris.
  2. `runMantulP34SortBenchmarkOnCopy()`: sort grain P34 A:N + Q:R (16 kolom), saat ini sekitar 125 ribu baris.
- Setiap fungsi membaca FACT sumber saja, menyalin kolom key ke scratch sheet baru, menjalankan multi-column `Range.sort()`, lalu memeriksa adjacency berdasarkan `JSON.stringify(row)` yang sama dengan definisi key builder.
- Hasil mencakup copyMs, sortMs, verifyMs, row count, unique keys, duplicate groups, duplicate extra rows, dan non-contiguous duplicate groups.
- Scratch sheet dihapus setelah validasi adjacency berhasil untuk membebaskan grid cells; bila validasi gagal atau eksekusi terhenti, scratch dipertahankan untuk diagnosis. Tidak ada perubahan pada sheet FACT sumber.
- Source commit terakhir untuk benchmark: `9f17ff7b05c1ffca0bc4f879e63ea1e548f94264`.
- Status saat handoff diperbarui: kode sudah berada di branch GitHub; belum ada bukti Actions push sukses dan belum ada fungsi benchmark yang dijalankan di Apps Script. Jangan mengklaim sort sudah terukur.
- Setelah source push berhasil, buka Apps Script project yang terhubung ke workflow, pilih dan jalankan `runMantulP2SortBenchmarkOnCopy()`, lalu `runMantulP34SortBenchmarkOnCopy()`. Kirim dua log `MANTUL FACT SORT ...` secara utuh.
- Jangan jalankan kedua fungsi pada workbook produksi. Jangan menjalankan compaction, merge, rebuild, refresh, import, atau publish sebagai bagian dari benchmark.

### Koreksi setelah eksekusi P2 pertama gagal

- Pengguna menjalankan `runMantulP2SortBenchmarkOnCopy()` dan mendapat error `Exception: Argumen tak valid: options. Seharusnya bertipe: Map` pada pemanggilan `ss.insertSheet(scratchName, sourceRows + 1, keyWidth)`.
- Penyebab: overload `insertSheet` Apps Script tidak menerima jumlah baris dan kolom sebagai argumen kedua/ketiga dengan bentuk tersebut.
- Diperbaiki di `SortBenchmark.gs` commit `3d62dce72ef17bffa090acc52b460637e4349113`: buat scratch sheet dengan `ss.insertSheet(scratchName)`, lalu perluas kapasitas baris memakai `insertRowsAfter` dan kolom memakai `insertColumnsAfter` hanya bila diperlukan.
- Error terjadi sebelum penyalinan dan sort; belum ada bukti scratch sheet terbentuk, belum ada pengurutan, dan belum ada perubahan pada FACT sumber atau workbook produksi.
- Push koreksi ke Apps Script masih harus dipastikan melalui GitHub Actions. Setelah workflow sukses, pengguna dapat mengulang `runMantulP2SortBenchmarkOnCopy()`. Jika lolos, kirim log utuh. Jangan jalankan P34 sebelum P2 selesai diperiksa.


## 2 Desember 2026 — Benchmark Range.sort P2_OUTLET_FACT berhasil

### Lingkungan dan batas keselamatan
- Benchmark dijalankan manual oleh pengguna pada workbook salinan: `SALES PERFORMANCE DATABASE 2026 - SORT BENCHMARK`.
- Spreadsheet ID salinan: `1gMcbmBN69U7LgDugVaOU5h8qNtYC1t6gmk54YV3rrAA`.
- ID produksi diblokir oleh fungsi benchmark. Sheet sumber `P2_OUTLET_FACT` hanya dibaca; key disalin ke scratch sheet.
- Fungsi yang dijalankan: `runMantulP2SortBenchmarkOnCopy()`.
- Hasil sukses: `ok:true`, `scratchRetained:false`; scratch sheet berhasil dibersihkan setelah validasi.
- Tidak ada perubahan data produksi, FACT sumber pada workbook salinan, import, rebuild, atau deployment.

### Hasil log aktual
| Metrik | Hasil |
|---|---:|
| sourceRows / sortedRowsChecked | 91.380 / 91.380 |
| keyColumns | 14 (A:N) |
| uniqueKeys | 91.333 |
| duplicateGroups | 47 |
| duplicateExtraRows | 47 |
| adjacentDuplicateExtraRows | 47 |
| nonContiguousDuplicateGroups | 0 |
| copyMs | 102.220 |
| sortMs | 2.147 |
| verifyMs | 16.307 |

### Kesimpulan
- Range.sort() berhasil mengurutkan seluruh key grain P2 secara global; semua 47 grup duplikat menjadi bersebelahan.
- Tidak ditemukan duplikat non-contiguous setelah sort. Ini membuktikan pendekatan sort layak untuk tahap pengelompokan global P2 pada workbook uji.
- Sort hanya memerlukan sekitar 2,15 detik; biaya dominan benchmark adalah menyalin key ke scratch (sekitar 102,22 detik), lalu verifikasi (16,31 detik).
- Benchmark ini belum membuktikan total waktu compaction end-to-end, termasuk copy data lengkap, merge, validasi agregat, checkpoint/resume, dan publish.
- Hasil P2 tidak boleh dianggap sebagai hasil P34. P34 masih harus diuji terpisah.

### Langkah berikutnya
1. Jalankan `runMantulP34SortBenchmarkOnCopy()` pada workbook salinan yang sama, setelah P2 dinilai lulus.
2. Evaluasi hasil P34: semua baris terperiksa, duplicate adjacency, non-contiguous groups = 0, dan waktu copy/sort/verify.
3. Jika P34 juga layak, lanjutkan implementasi compaction bertahap pada staging terisolasi dengan checkpoint/resume, verifikasi SOURCE ROWS/VAL/CARTON, keunikan key, rekonsiliasi bulanan, backup, dan rollback.
4. Jangan mengubah FACT live atau melakukan publish sebelum hasil staging diverifikasi dan pengguna menyetujui.


## 2 Desember 2026 — Benchmark Range.sort P34_EVENT_FACT berhasil

### Lingkungan dan hasil aktual
- Pengguna menjalankan `runMantulP34SortBenchmarkOnCopy()` pada workbook salinan `SALES PERFORMANCE DATABASE 2026 - SORT BENCHMARK`.
- Spreadsheet ID: `1gMcbmBN69U7LgDugVaOU5h8qNtYC1t6gmk54YV3rrAA`; benchmark menolak ID produksi.
- Hasil `ok:true`; `sourceRows:125527`, `sortedRowsChecked:125527`, `keyColumns:16` (A:N + Q:R).
- `uniqueKeys:125506`; `duplicateGroups:21`; `duplicateExtraRows:21`; `adjacentDuplicateExtraRows:21`; `nonContiguousDuplicateGroups:0`.
- Durasi: `copyMs:201601` (201,601 detik), `sortMs:4681` (4,681 detik), `verifyMs:28332` (28,332 detik).
- `scratchRetained:false`; scratch sheet dibersihkan setelah verifikasi sukses.
- FACT sumber hanya dibaca. Tidak ada import, rebuild, compaction, publish, perubahan spreadsheet produksi, atau deployment.

### Kesimpulan gabungan P2 + P34
- Benchmark P2 lulus: 91.380 baris, 14 kolom key, 47 grup duplikat seluruhnya adjacent, 0 non-contiguous; copy 102,220 detik, sort 2,147 detik, verify 16,307 detik.
- Benchmark P34 lulus: 125.527 baris, 16 kolom key, 21 grup duplikat seluruhnya adjacent, 0 non-contiguous; copy 201,601 detik, sort 4,681 detik, verify 28,332 detik.
- Range.sort() terbukti layak sebagai tahap pengelompokan key global pada ukuran FACT saat ini di workbook uji. Waktu sort jauh lebih kecil daripada copy dan verify.
- Ini belum membuktikan compaction end-to-end aman/cepat. Biaya copy seluruh row, merge agregat, verifikasi total, checkpoint/resume, quota, dan pemulihan timeout masih harus diuji.

### Keputusan dan langkah berikutnya
1. Lanjutkan desain/implementasi candidate compaction staging-only yang resumable; jangan menulis ke FACT live.
2. Uji pemindahan row lengkap dan sort/merge pada staging salinan, bukan hanya sort key. Ukur durasi tiap fase dan jumlah sel yang ditulis.
3. Pertahankan key semantics: P2 A:N; P34 A:N + Q:R; agregat VAL, CARTON (P34), dan SOURCE ROWS.
4. Verifikasi zero duplicate groups, total source rows, VALUE, CARTON, rekonsiliasi bulanan, header, serta parity sebelum status READY.
5. Uji crash/retry di batas copy, sort, merge, verify, dan checkpoint. Publish tetap terpisah, dengan backup/rollback dan persetujuan eksplisit.
6. Jangan mengubah RAW_DATA_SALES, P2_EVENT_INDEX, P2_OUTLET_FACT, P34_EVENT_FACT, P1_FACT, TARGET/BE, atau menjalankan import/rebuild/publish dalam tahap berikutnya tanpa izin yang jelas.


## 2 Desember 2026 — Full-row FACT staging gate ditambahkan (test copy only)

### Source patch
- File baru: `FactCompactionStaging.gs`.
- Commit source: `0275c78057aa441b9e424fc7008dea79318efb5d`.
- Tujuan tahap ini: membuktikan seluruh kolom FACT dapat disalin ke staging dan ikut diurutkan berdasarkan grain key, sebelum menambahkan streaming merge.
- Target spreadsheet di-hardcode ke test copy ID `1gMcbmBN69U7LgDugVaOU5h8qNtYC1t6gmk54YV3rrAA`; nama workbook wajib persis `SALES PERFORMANCE DATABASE 2026 - SORT BENCHMARK`; production ID diblokir.
- Tidak memakai Script Properties atau trigger. Checkpoint disimpan di hidden state sheet pada workbook test copy, sehingga tidak mengubah Script Properties Apps Script produksi.
- Fungsi start menolak menimpa staging/state yang sudah ada. Fungsi continue melakukan copy deterministik per 1.000 row, checkpoint setelah setiap batch, sort seluruh row, lalu verifikasi bertahap dengan carry key.
- P2 sort key A:N; P34 sort key A:N + Q:R. Semua kolom output disalin dan disortir bersama.
- Tahap ini TIDAK merge, TIDAK publish, dan tidak menyentuh FACT sumber. Staging yang sudah siap dipertahankan untuk tahap streaming merge berikutnya.

### Fungsi manual di Apps Script
P2:
1. `startMantulP2FullRowStageOnCopy()` — buat staging dan state pada workbook uji.
2. Jalankan berulang `continueMantulP2FullRowStageOnCopy()` sampai log menunjukkan `phase:"STAGE_READY_FOR_MERGE"`.

P34:
1. `startMantulP34FullRowStageOnCopy()`.
2. Jalankan berulang `continueMantulP34FullRowStageOnCopy()` sampai `STAGE_READY_FOR_MERGE`.

Pemeriksaan status: `inspectMantulFullRowStageOnCopy("P2")` atau `inspectMantulFullRowStageOnCopy("P34")`.

Jalankan P2 terlebih dahulu, kirim log lengkap, baru mulai P34. Jangan menghapus staging/state sheet. Jangan menjalankan fungsi pada spreadsheet produksi; kode hanya membuka test copy yang ID dan namanya dikunci.

### Status
- Source patch baru dibuat dan perlu menunggu GitHub Actions `clasp push --force` sukses sebelum fungsi tersedia di Apps Script.
- Belum ada fungsi yang dijalankan oleh pengguna; belum ada staging sheet yang dibuat.
- Tidak ada data produksi, RAW, INDEX, FACT live, P1_FACT, TARGET/BE, import, rebuild, compaction merge, publish, atau deployment yang disentuh.
- Hasil benchmark key-only P2 dan P34 tetap PASS seperti catatan sebelumnya. Tahap full-row ini merupakan gerbang baru dan belum diuji runtime.

### Batasan / perhatian
- Full-row staging masih hanya fase COPY → SORT → VERIFY. Belum menguji merge agregat, source row/value/carton parity pascamerge, dashboard parity, maupun rollback publish.
- State ada di workbook uji agar resume tidak bergantung pada Script Properties. Jika sumber berubah saat proses, fungsi berhenti.
- Jika execution terhenti di tengah batch sebelum checkpoint, pemanggilan ulang menimpa rentang deterministik yang sama.
- Jangan melanjutkan ke merge sebelum hasil P2 dan P34 full-row staging diperiksa.


## 2 Desember 2026 — Full-row staging P2/P34 lulus; implementasi MERGE candidate (test copy)

### Hasil runtime yang dilaporkan pengguna
Kedua proses full-row staging dijalankan pada workbook uji `SALES PERFORMANCE DATABASE 2026 - SORT BENCHMARK` (ID `1gMcbmBN69U7LgDugVaOU5h8qNtYC1t6gmk54YV3rrAA`), bukan workbook produksi.

| Pemeriksaan | P2 | P34 |
|---|---:|---:|
| Baris sumber/staging | 91.380 | 125.527 |
| Kolom lengkap | 16 | 19 |
| Kolom key | 14 | 16 |
| Unique keys | 91.333 | 125.506 |
| Duplicate groups | 47 | 21 |
| Duplicate extra rows | 47 | 21 |
| Sort | 2.671 ms | 2.146 ms |
| Status | STAGE_READY_FOR_MERGE | STAGE_READY_FOR_MERGE |

Tidak ada merge atau publish pada saat hasil tersebut dilaporkan. Seluruh row staging tetap utuh.

### Implementasi MERGE yang ditambahkan
- File baru: `FactCompactionMerge.gs`.
- Commit terakhir: `5311e13ae04a58a3cafb5a844a4c52a6824bef8e`.
- GitHub Actions run #874: https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/46837512354 — SUCCESS.
- Workflow hanya menjalankan sinkronisasi source `clasp push --force`; tidak menjalankan Web App deployment.
- Seluruh fungsi MERGE mengunci target melalui ID dan nama workbook test yang sudah ditetapkan di `FactCompactionStaging.gs`; production ID ditolak oleh pembuka workbook test.
- Candidate output terpisah: `__MANTUL_P2_MERGED` dan `__MANTUL_P34_MERGED`. Tidak ada rename FACT aktif, update Script Properties production, atau publish.
- MERGE memakai streaming batch + carry key lintas batch. Output batch ditulis ke offset deterministik, lalu checkpoint disimpan setelah write/flush agar retry menimpa rentang yang sama.
- P2 menjumlahkan kolom O (VAL) dan P (SOURCE ROWS). P34 menjumlahkan O (VAL), P (CARTON), dan S (SOURCE ROWS). Key tetap P2 A:N dan P34 A:N + Q:R; tidak ada normalisasi key.
- VERIFY memeriksa output row count, header, key uniqueness, total SOURCE ROWS, VAL, CARTON P34, serta rekonsiliasi per bulan.
- Checkpoint meng-encode Date sebagai tagged ISO lalu mengembalikannya sebagai Date object saat resume. Ini mencegah tanggal berubah menjadi teks setelah checkpoint.
- Fungsi inspect read-only: `inspectMantulFactMergeOnCopy("P2")` / `inspectMantulFactMergeOnCopy("P34")`.

### Fungsi manual yang tersedia setelah source push
P2:
1. `startMantulP2MergeOnCopy()` — buat candidate output kosong dan checkpoint MERGE.
2. Ulangi `continueMantulP2MergeOnCopy()` sampai fase `MERGE_READY_FOR_REVIEW`.

P34:
1. `startMantulP34MergeOnCopy()`.
2. Ulangi `continueMantulP34MergeOnCopy()` sampai `MERGE_READY_FOR_REVIEW`.

Jangan jalankan P34 sebelum hasil P2 ditinjau. Jangan jalankan START kedua kali setelah output/state MERGE dibuat; lanjutkan dengan CONTINUE. Bila error, jangan hapus sheet candidate/state; kirim log dan gunakan fungsi inspect.

### Status dan batas pengujian
- Implementasi source sudah tersinkron ke Apps Script melalui Actions #874.
- Belum ada runtime MERGE Apps Script yang dijalankan. Uji fixture sebelumnya adalah simulasi lokal, bukan bukti runtime Google Sheets.
- Belum ada publish, deployment Web App, import, rebuild, atau perubahan FACT produksi.
- Candidate READY hanya berarti candidate lolos verifikasi internal MERGE; belum menjadi izin publish.
- Sebelum mempertimbangkan publish, masih wajib dilakukan pembandingan candidate terhadap P2_EVENT_INDEX/rekonsiliasi baseline dan smoke test angka dashboard Page 2–4, serta pemeriksaan backup/rollback dan guard semua jalur bootstrap/incremental/monthly refresh.

### Langkah berikutnya
1. Pastikan source file terbaru sudah tersedia di Apps Script setelah Actions #874.
2. Jalankan `startMantulP2MergeOnCopy()` satu kali pada project Apps Script yang sama; target sudah hardcoded ke workbook test copy.
3. Kirim log START. Lanjutkan CONTINUE P2 sesuai phase dan kirim semua log sampai `MERGE_READY_FOR_REVIEW`.
4. Tinjau angka candidate P2 sebelum memulai MERGE P34.
5. Jangan jalankan fungsi produksi, import, rebuild, refresh, publish, atau deployment.


## 2 Desember 2026 — Perbaikan preflight MERGE setelah START P2 terhenti

- Pengguna menjalankan `startMantulP2MergeOnCopy()`; fungsi berhenti pada preflight dengan pesan `STOP: hasil verifikasi staging tidak konsisten`. Tidak ada output candidate yang dibuat dan tidak ada data FACT produksi disentuh.
- Root cause terkonfirmasi dari source: `FactCompactionStaging.gs` menyimpan cursor verifikasi ke properti `verifyOffset`; field `verifiedRows` hanya nama properti pada objek log hasil, bukan bagian checkpoint. `FactCompactionMerge.gs` sebelumnya keliru membaca `state.verifiedRows`.
- Perbaikan: preflight kini memeriksa `state.verifyOffset === state.sourceRows`, sambil tetap memeriksa `uniqueKeys + duplicateExtraRows === sourceRows` dan nilai duplicateGroups non-negatif.
- Commit perbaikan: `5a1a15ff82c9039982db47664a0e081efa7d42b3`. Menunggu workflow source push selesai.
- Setelah workflow sukses, pengguna boleh mencoba kembali `startMantulP2MergeOnCopy()` satu kali. Karena kegagalan sebelumnya terjadi sebelum sheet output dibuat, tidak ada candidate output yang harus dibersihkan. Tetap jangan jalankan P34 sebelum P2 selesai ditinjau.

## 2 Desember 2026 — Wrapper inspeksi MERGE dan audit kapasitas workbook

- Pengguna mencoba menjalankan `inspectMantulFactMergeOnCopy(kind)` langsung dari menu Run Apps Script; karena editor tidak mengirim argumen, `kind` menjadi kosong dan helper menolak dengan `Jenis FACT tidak dikenal`. Ini bukan bukti staging rusak.
- Ditambahkan wrapper tanpa argumen yang aman untuk menu Run:
  - `inspectMantulP2MergeOnCopy()`
  - `inspectMantulP34MergeOnCopy()`
- Ditambahkan `auditMantulCompactionWorkbookCapacityOnCopy()`, fungsi read-only yang membuka workbook uji terkunci (ID dan nama yang sama dengan staging), menghitung grid cells teralokasi per sheet, total workbook, sisa terhadap batas 20.000.000, serta menampilkan apakah candidate P2/P34 sudah ada dan dimensinya.
- Source commit: `60704255c31674e71306ec07f8479697eccd6a73`. Commit ini belum boleh dianggap sudah tersinkron sampai GitHub Actions source-push menunjukkan SUCCESS.
- Inspeksi dan audit kapasitas tidak mengubah sheet, tidak menghapus staging/candidate, tidak mengubah FACT, dan tidak menyentuh workbook produksi.
- Penyebab error sebelumnya saat START P2: pembuatan/pelebaran output candidate memicu batas total 20 juta sel. Jangan START ulang. Candidate sheet mungkin sudah tercipta dengan ukuran default sebelum pelebaran gagal; wajib diperiksa.
- Setelah workflow push sukses, jalankan hanya fungsi read-only berikut dari Apps Script editor (tanpa argumen):
  1. `inspectMantulP2MergeOnCopy()`
  2. `auditMantulCompactionWorkbookCapacityOnCopy()`
- Kirim kedua log lengkap. Jangan jalankan CONTINUE, START ulang, P34, dan jangan menghapus sheet apa pun. Keputusan desain berikutnya bergantung pada total grid cells aktual.
- Tidak ada publish, deployment Web App, import, rebuild, refresh, atau perubahan data produksi.


## 2 Desember 2026 — Perbaikan log wrapper inspeksi MERGE

- Screenshot execution pengguna menunjukkan `inspectMantulP34MergeOnCopy` selesai, tetapi panel Log cloud menampilkan “Tidak ada log yang tersedia”. Fungsi sebelumnya hanya mengembalikan objek; wrapper tidak menulis hasil ke Logger.
- Memperbaiki wrapper tanpa argumen `inspectMantulP2MergeOnCopy()` dan `inspectMantulP34MergeOnCopy()` agar menulis JSON hasil inspeksi dengan prefix `MANTUL P2 MERGE INSPECTION` / `MANTUL P34 MERGE INSPECTION` ke execution log, lalu tetap mengembalikan objek hasil.
- Perubahan hanya observability. Inspeksi tetap read-only dan terkunci ke workbook test copy. Tidak membuat/menghapus/mengubah sheet, tidak mengubah checkpoint, staging, candidate, FACT, atau workbook produksi.
- Pengguna belum menjalankan inspeksi P2; status checkpoint MERGE masih belum diketahui. Jangan menjalankan START/CONTINUE P2/P34 sampai hasil inspeksi P2 ditinjau.
- Langkah berikutnya setelah GitHub Actions source push sukses: jalankan `inspectMantulP2MergeOnCopy()` tanpa argumen dan kirim baris log `MANTUL P2 MERGE INSPECTION`.


## 2 Desember 2026 — P2 MERGE candidate recovery dan kapasitas grid

- Pengguna menjalankan `inspectMantulP2MergeOnCopy()`: `phase=STAGE_READY_FOR_MERGE`, `outputExists=true`, candidate `__MANTUL_P2_MERGED` kosong (`outputRows=0`, `outputColumns=0`), `verification=null`.
- Artinya START MERGE sebelumnya gagal saat menambah baris sebelum checkpoint MERGE diinisialisasi. Staging P2 tetap READY dan tidak perlu COPY/SORT ulang. Candidate kosong sudah ada; START lama menolak semua candidate yang sudah ada.
- Perbaikan `FactCompactionMerge.gs`: START sekarang boleh memakai ulang candidate yang sudah ada hanya jika benar-benar kosong. Grid dipreflight terhadap batas 20 juta sel, kolom dipangkas ke lebar output FACT terlebih dahulu, baru baris diperluas. Candidate berisi data tetap ditolak. Tidak ada penghapusan staging atau data FACT.
- Untuk P2: output 16 kolom dan 91.334 baris termasuk header. Dengan workbook capacity audit terakhir, ekspansi seharusnya muat setelah memangkas 10 kolom default; preflight tetap menjadi pengaman otoritatif sebelum perubahan grid.
- Belum menjalankan START/CONTINUE dan belum mengubah workbook test maupun produksi. Setelah source push sukses, jalankan `startMantulP2MergeOnCopy()` satu kali; jika sukses, lanjutkan `continueMantulP2MergeOnCopy()` berulang sesuai phase. Jangan jalankan P34 karena ruang workbook belum cukup.
- Setelah MERGE, wajib meninjau seluruh verifikasi source rows, VAL, monthly parity, key uniqueness; tidak ada publish otomatis. Production FACT tetap tidak disentuh.


## 2 Desember 2026 — P34 MERGE candidate lulus verifikasi runtime Apps Script

Pengguna menyelesaikan MERGE P34 pada workbook uji. Proses dijalankan bertahap dan checkpoint berhasil dilanjutkan:
- START: `inputRows=125527`, `expectedUniqueKeys=125506`, output `__MANTUL_P34_MERGED`.
- MERGE progress pertama: 51.000 dari 125.527 input rows; output 50.988.
- MERGE mencapai VERIFY: seluruh 125.527 input rows diproses; output 125.506; inputSourceRows 131.066.
- VERIFY pertama memeriksa 116.000 rows dan meminta pemanggilan berikutnya; VERIFY kedua lulus dengan `phase=MERGE_READY_FOR_REVIEW`.

Hasil verifikasi final P34:
- outputRows = uniqueKeys = 125.506.
- duplicateGroups = 0; duplicateExtraRows = 0.
- inputSourceRows = outputSourceRows = 131.066.
- inputValue = outputValue = 82.291.669.885,81013.
- inputCarton = 144.832,1370000017; outputCarton = 144.832,13700000168 (selisih floating-point sangat kecil, pemeriksaan `cartonMatch=true`).
- Rekonsiliasi bulanan `ok=true`, 23 bulan.
- sourceRowsMatch, valueMatch, cartonMatch, uniqueKeysMatch semuanya true.

Candidate P34 berada pada spreadsheet terpisah:
- Nama: `SALES PERFORMANCE DATABASE 2026 - P34 MERGE CANDIDATE`.
- ID: `1eNX4t-NNWRzDdTEE2IwBo39H1S86nSqjxriw_7QStII`.
- Sheet: `__MANTUL_P34_MERGED`, 125.506 data rows, 19 kolom.

Status gabungan: P2 dan P34 kini sama-sama `MERGE_READY_FOR_REVIEW` pada workbook/candidate uji masing-masing. Tidak ada publish, perubahan FACT produksi, import, rebuild, refresh, atau deployment. READY hanya menyatakan verifikasi MERGE internal lulus, bukan izin publish.

### Langkah berikutnya — review parity sebelum publish
1. Buat/jalankan audit read-only yang membandingkan struktur/header candidate dengan FACT aktif dan memastikan key/grain serta kolom dimensi P2/P34 tetap kompatibel.
2. Lakukan smoke test agregat dashboard Page 2, Page 3, Page 4 terhadap baseline dengan filter/tahun/periode identik; angka bisnis wajib sama.
3. Audit source revision dan siapkan backup/rollback serta guard untuk bootstrap, incremental, dan monthly refresh agar duplikasi tidak muncul kembali.
4. Tidak ada publish ke spreadsheet produksi sampai semua gerbang tersebut lulus dan pengguna memberi persetujuan eksplisit.


## 2 Desember 2026 — Read-only dashboard parity audit untuk FACT candidate

Ditambahkan `FactCompactionReview.gs` (commit `042b308d6cfeb513829b3731c7e4a0b69b3a0c31`) untuk membandingkan candidate hasil MERGE dengan FACT aktif produksi melalui agregator dashboard yang sama. Fungsi utama: `auditMantulCompactionCandidateParity()`.

Karakteristik keselamatan:
- Hanya membaca P2 candidate di workbook test copy dan P34 candidate di spreadsheet candidate terpisah, serta read model FACT aktif produksi.
- Memastikan sumber aktif benar-benar `P2_OUTLET_FACT` dan `P34_EVENT_FACT`; bila selector fallback ke INDEX, audit berhenti agar hasil tidak menyesatkan.
- Memeriksa header/dimensi candidate sesuai schema FACT.
- Menjalankan perbandingan hasil agregasi Page 2 (metadata, default, filter brand), Page 3 (metadata dan SOO), Page 4 (metadata, SO, SOO) menggunakan master SKU aktif yang sama.
- Tidak menulis sheet, Script Properties, cache, checkpoint, selector, atau data produksi; tidak ada publish.

Setelah GitHub Actions source-push sukses, pengguna menjalankan satu fungsi dari Apps Script editor: `auditMantulCompactionCandidateParity()`. Target semua 8 checks bernilai true. Bila mismatch, jangan publish; kirim log lengkap untuk analisis. Perkiraan runtime beberapa menit karena membaca dan mengagregasi seluruh FACT aktif serta candidate.

Status saat ini: P2/P34 MERGE candidate sudah READY_FOR_REVIEW; parity audit dashboard baru ditambahkan dan belum dijalankan. Candidate tetap terisolasi; produksi tidak berubah.


### Catatan presisi audit parity (2 Desember 2026)

Pembanding di `FactCompactionReview.gs` memakai perbandingan rekursif dengan toleransi numerik `max(1e-7, abs(reference)*1e-14)`, bukan kesamaan string JSON mutlak. Ini menghindari false mismatch akibat urutan penjumlahan floating-point yang berubah setelah compaction. String, null, struktur object, panjang/urutan array tetap harus sama. Commit patch: `352c7d1c8c18bd40f573e7c4800e6dde18155797`.

## 2 Desember 2026 — Perbaikan pengiriman dan backup rehearsal FACT

Temuan:
- FactCompactionBackup.gs memang sudah ditambahkan ke repository pada commit 72368278e671b2cd6bdad619e428cb851d231ae6, setelah workflow run #936 yang hanya mengirim commit dokumentasi sebelumnya. Karena itu keberhasilan #936 tidak membuktikan file backup sudah masuk ke Apps Script.
- Workflow sebelumnya hanya workflow_dispatch dan masih memiliki langkah clasp deploy. Ini tidak sesuai kontrak proyek: workflow harus push source saja; deployment Web App dilakukan manual oleh pemilik.

Perbaikan:
- FactCompactionBackup.gs diperbaiki pada commit 0cc5a98af5b0ffcaf7242323f965df2da00e8879.
- Header P2/P34 sekarang didefinisikan lokal di file backup; tidak bergantung pada konstanta global PAGE2_FACT_HEADERS_ / PAGE34_FACT_HEADERS_ yang tidak didefinisikan sebagai global bersama.
- Verifikasi cell backup dibuat resumable: checkpoint disimpan setiap batch 1.000 baris; setiap pemanggilan dibatasi sekitar 150 detik. Bila belum selesai, jalankan fungsi verifikasi yang sama lagi. Tidak perlu mengulang proses copy.
- Workflow .github/workflows/deploy-apps-script.yml diperbaiki pada commit 7d1de253c6cf6003efdfe0664cfcc63072b4b4c1: trigger push pada branch kerja ditambahkan, workflow_dispatch tetap tersedia, dan langkah clasp deploy dihapus. Workflow hanya menjalankan clasp push --force.

Fungsi Apps Script setelah source-push sukses:
1. startMantulFactBackupRehearsalOnCopy() — jalankan satu kali untuk membuat backup test.
2. inspectMantulFactBackupRehearsalOnCopy() — pemeriksaan status read-only.
3. verifyMantulFactBackupRehearsalOnCopy() — jalankan berulang sampai phase=BACKUP_CELL_VERIFY_PASS; setiap pemanggilan melanjutkan checkpoint.

Peringatan:
- Jangan jalankan fungsi sebelum workflow push untuk commit terbaru berstatus SUCCESS dan file terlihat di Apps Script editor.
- Jangan menjalankan import, refresh, rebuild, publish, atau restore.
- Seluruh rehearsal ini hanya memakai workbook benchmark test; belum merupakan backup produksi dan belum membuktikan restore produksi.
- FACT produksi, RAW_DATA_SALES, Page 1/P1_FACT, deployment Web App tidak diubah oleh patch ini.

## 2 Desember 2026 — Production FACT backup dibuat; menunggu verifikasi cell

- Pengguna menjalankan `startMantulProductionFactBackup()` pada 19:28:15. Hasil: `ok:true`, phase `COPIED_AWAITING_CELL_VERIFY`.
- Backup terpisah: `MANTUL PRODUCTION FACT BACKUP - 20261202-192755`, ID `1BApcfvhtXTbnkzi_FYvx-bO5GUz4c_EDoHBrx4DQiKc`.
- P2_OUTLET_FACT: 91.380 baris data × 16 kolom; P34_EVENT_FACT: 125.527 baris data × 19 kolom.
- Backup sudah dibuat, tetapi BELUM dinyatakan valid karena verifikasi seluruh cell belum berjalan.
- Percobaan menjalankan `inspectMantulProductionFactBackup()` dari menu Run menghasilkan error parameter kosong. Ini hanya karena fungsi lama memerlukan argumen backup ID; tidak ada proses backup/restore/publish yang berjalan akibat error tersebut.
- Ditambahkan wrapper tanpa argumen untuk Apps Script Editor:
  - `inspectMantulProductionFactBackupCurrent()` — inspeksi read-only manifest/dimensi/progress.
  - `verifyMantulProductionFactBackupCurrent()` — verifikasi seluruh cell secara bertahap; checkpoint hanya ditulis pada workbook backup.
- Kedua wrapper dikunci ke backup ID di atas. Jika backup baru dibuat, wrapper harus diperbarui sebelum digunakan. Wrapper tidak menjalankan START dan tidak menulis ke production.
- Langkah berikutnya setelah source-push workflow SUCCESS: jalankan `inspectMantulProductionFactBackupCurrent()` satu kali dan kirim log. Setelah status/manifest ditinjau, jalankan `verifyMantulProductionFactBackupCurrent()` berulang sampai phase `PRODUCTION_BACKUP_CELL_VERIFY_PASS`.
- **JANGAN jalankan `startMantulProductionFactBackup()` lagi.** Backup yang sudah ada harus diverifikasi; jangan membuat salinan kedua.
- Belum ada restore atau publish produksi. FACT, RAW, INDEX, selector, cache, Script Properties, trigger, import, refresh, rebuild, dan deployment tidak disentuh.

## 2 Desember 2026 — Fix ReferenceError pada laporan verifikasi production backup

- Pengguna menjalankan `verifyMantulProductionFactBackupCurrent()` pada 19:40:35. Eksekusi mencapai pembuatan objek laporan lalu gagal dengan `ReferenceError: comparedRowsThisRun is not defined`.
- Root cause terkonfirmasi: counter lokal bernama `comparedThisRun`, tetapi properti laporan menggunakan shorthand `comparedRowsThisRun` yang tidak dideklarasikan.
- Fix source: properti laporan kini eksplisit `comparedRowsThisRun: comparedThisRun`. Tidak mengubah algoritma pembandingan cell atau checkpoint.
- Setiap batch yang berhasil dibandingkan sudah menyimpan `verifyNextRow` dan `verifiedRows` ke manifest workbook backup sebelum laporan akhir dibuat. Karena itu, progress batch dapat dipertahankan meski log akhir gagal. Belum boleh diasumsikan berapa banyak baris yang tersimpan atau apakah phase sudah PASS.
- Setelah source-push SUCCESS, jalankan dahulu `inspectMantulProductionFactBackupCurrent()` untuk membaca phase dan checkpoint. Kirim lognya sebelum menjalankan verify lagi. Jika phase sudah `PRODUCTION_BACKUP_CELL_VERIFY_PASS`, jangan panggil verify lagi; jika masih `COPIED_AWAITING_CELL_VERIFY` atau `VERIFYING_CELLS`, lanjutkan dengan `verifyMantulProductionFactBackupCurrent()`.
- Jangan jalankan START ulang. Error ini bukan bukti mismatch cell dan tidak mengubah FACT produksi. Checkpoint hanya berada di workbook backup.

## 2 Desember 2026 — Production restore preflight lulus; kapasitas produksi diblokir

- Pengguna menjalankan `inspectMantulProductionRestoreReadiness()` pukul 20:03:29. Hasil read-only: `ok:true`, phase `PRODUCTION_RESTORE_PREFLIGHT_READY_FOR_ISOLATED_REHEARSAL`.
- Backup produksi `1BApcfvhtXTbnkzi_FYvx-bO5GUz4c_EDoHBrx4DQiKc` terverifikasi `PRODUCTION_BACKUP_CELL_VERIFY_PASS`; revision stabil; selector P2/P34 COMPLETE; dimensi dan header kedua FACT cocok.
- Kapasitas workbook produksi: 12.668.450 allocated cells; penambahan dua replacement diproyeksikan menjadi 18.308.084, melewati limit 10.000.000. Karena itu production staging capacity FALSE. Jangan copy/stage replacement ke workbook produksi dan jangan implementasikan jalur promotion/restore live sebelum desain kapasitas baru disetujui.
- Tahap aman berikutnya hanya isolated rehearsal pada workbook baru, bukan production. Rehearsal START/restore/verify harus diuji penuh dan tetap tidak mengubah live FACT.
- Review source menemukan salinan tab backup membawa 26 allocated columns meskipun schema FACT hanya 16/19 kolom. Source diperbaiki agar tab FACT pada target rehearsal dipangkas ke lebar schema, dan setiap replacement copy dipreflight terhadap 10M grid limit target sebelum dibuat.
- Source fix commit: `a103df0bd27e2e3902a854f03bb2a4a5dbf18e2b`. Belum dianggap tersinkron sampai GitHub Actions source-push SUCCESS.
- Setelah push sukses, jalankan hanya `startMantulProductionBackupRestoreRehearsalOnCopy()` satu kali. Kirim log. Jika fungsi gagal setelah target dibuat, jangan START ulang; gunakan target ID pada pesan error untuk inspect dan laporkan.
- Jangan jalankan restore rehearsal sampai START log ditinjau. Tidak ada production write, restore, publish, atau deployment.


## 2 Desember 2026 — Production restore preflight PASS; rehearsal grid-safety patch

- Pengguna menjalankan `inspectMantulProductionRestoreReadiness()` pukul 20:03:29. Hasil read-only: `PRODUCTION_RESTORE_PREFLIGHT_READY_FOR_ISOLATED_REHEARSAL`; source/revision stabil, selector P2 dan P34 COMPLETE, identitas backup cocok, header/dimensi kedua FACT cocok.
- Backup produksi terverifikasi tetap: `1BApcfvhtXTbnkzi_FYvx-bO5GUz4c_EDoHBrx4DQiKc`, phase `PRODUCTION_BACKUP_CELL_VERIFY_PASS`.
- Preflight mengukur grid production 12,668,450 cells; dua replacement memerlukan 5,639,634 cells tambahan; proyeksi 18,308,084 > batas 10,000,000. Karena itu production staging capacity FALSE. Ini memblokir desain staging dua replacement di workbook production, bukan rehearsal terisolasi.
- Review source `FactCompactionProductionRestore.gs` menemukan rehearsal restore lama menyalin kedua replacement ke target sebelum mengganti FACT lama. Dengan footprint FACT sekitar 5.64 juta cells, cara ini berisiko melewati batas grid 10 juta pada workbook rehearsal juga.
- Patch source pada commit `73af9e14c05b08ba2ff7fcebb8aec95d58438c18`: snapshot pra-restore FACT target kini disimpan pada workbook terpisah; restore rehearsal mengganti satu FACT pada satu waktu setelah menghapus tab rusak, sehingga tidak menumpuk dua set FACT di workbook target.
- Patch inspeksi pada commit `71fb41cd2bc2e516a3f799627873f7961a5094dd`: fungsi inspect rehearsal juga melaporkan ID/nama workbook snapshot pra-restore.
- **JANGAN jalankan `startMantulProductionBackupRestoreRehearsalOnCopy()` sebelum source-push workflow untuk commit terbaru SUCCESS dan source terbaru terlihat di Apps Script editor.** Setelah push sukses, jalankan START satu kali saja dan kirim log. Jangan menjalankan restore rehearsal sebelum hasil START/inspect diperiksa.
- Tidak ada fungsi Apps Script dijalankan oleh assistant. Belum ada target rehearsal baru dibuat, belum ada pra-restore snapshot, dan tidak ada perubahan production, backup terverifikasi, selector, cache, Script Properties, trigger, RAW/INDEX/FACT, atau deployment.
- Production restore tetap belum diimplementasikan. Grid production FALSE harus ditangani dalam desain terpisah (misalnya replacement workbook terpisah/operasi penggantian terkontrol), bukan dengan menambah tab sementara di production.


## 2 Desember 2026 — Audit awal cakupan maintenance gate (source review)

### Keputusan kerja
- Lanjutkan dashboard dan arsitektur data yang ada; tidak ada rencana rebuild dashboard atau migrasi proyek.
- Backup produksi, in-place restore rehearsal, dan snapshot recovery rehearsal dinyatakan selesai/PASS berdasarkan log runtime pengguna. Jangan mengulang rehearsal identik.
- Tahap aktif berikutnya adalah maintenance gate: audit integrasi, desain lease/quiescence, implementasi bertahap, dan pengujian sebelum ada tindakan produksi.

### Temuan source review pada branch `perf/page2-single-pass`
1. **Read entrypoints yang harus ditutup saat maintenance:** `doGet()`, `getDashboardData()`, `page2GetMeta()`, `getPage2InitialPayload()`, `getPage2DashboardData()`, `getPage2CustomerTrendCarton()`, `getPage3InitialPayload()`, `getPage3OutletData()`, `getPage4InitialPayload()`, `getPage4BothSkuData()`, dan `getPage4SkuData()`. Daftar ini adalah inventaris awal; perlu pencarian call-site lengkap sebelum integrasi.
2. **Cache tidak boleh melewati gate.** Page 1 dapat mengembalikan cache dari `getDashboardData()`; Page 2 memiliki cache initial/filter. Pemeriksaan gate harus terjadi sebelum cache lookup/return, bukan hanya di fungsi pembaca sheet.
3. **Write/build entrypoints yang perlu ditutup:** `refreshMantulDashboard()`, `buildMantulReadIndex()`, `rebuildMantulAllIndexesVerified()`, `mantulContinueDashboardBuild_()` (juga handler time-trigger), `mantulContinueDashboardBuild()`, `buildPage2OutletFact()`, `buildPage34EventFact()`, serta seluruh RPC import legacy dan monthly.
4. **Import multi-RPC:** sesi `SALES_IMPORT_*` dan `MONTHLY_IMPORT_*` tetap aktif di antara pemanggilan begin/chunk/finish. Lease per-RPC saja tidak cukup; gate close wajib mendeteksi sesi import yang masih aktif dan menolak masuk ke fase maintenance sampai sesi selesai/di-abort secara sah.
5. **Lock yang sudah ada:** beberapa operasi build/import menggunakan `ScriptLock` sepanjang operasi. Lease admission harus memakai lock yang sama hanya untuk registrasi atomik, lalu melepasnya sebelum pekerjaan; penutupan gate memakai lock itu untuk mengubah state menjadi CLOSING. Quiescence menunggu lease yang sudah terdaftar sampai selesai.
6. **Trigger bootstrap:** handler `mantulContinueDashboardBuild_()` harus memeriksa gate sebelum melanjutkan batch. Trigger yang terpanggil saat gate tertutup harus berhenti tanpa mengubah checkpoint atau menghapus trigger.
7. **Fallback FACT ke INDEX bukan maintenance gate.** Page 2/3/4 dapat fallback ke INDEX ketika FACT tidak siap; gate harus menolak request baru secara eksplisit agar tidak ada request membaca sumber alternatif saat pemeliharaan.

### Desain minimum yang dipertahankan
- State machine: OPEN → CLOSING → QUIESCING → MAINTENANCE_READY → (SNAPSHOT_VERIFIED → RESTORING → VERIFYING) → READY_TO_OPEN; kegagalan masuk RECOVERY_REQUIRED dan gate tetap tertutup.
- Setiap RPC read/write/trigger mendaftarkan lease atomik sebelum mengakses data; lease dilepas dalam `finally`. Tidak memegang ScriptLock selama operasi.
- Lease tidak boleh auto-expire. Lease sisa hanya boleh direkonsiliasi setelah inspeksi Apps Script Executions dan konfirmasi operator.
- Close gate menolak admission baru, lalu quiescence menunggu lease aktif nol. Sesi import lintas-RPC harus selesai/di-abort sebelum MAINTENANCE_READY.
- Pemeriksaan diagnostik operator yang memang read-only perlu dipisahkan dari dashboard endpoints; izin diagnostik saat gate tertutup harus eksplisit dan tidak boleh mengakses FACT yang sedang ditulis.
- Gate belum diimplementasikan atau diaktifkan. Catatan ini hanya hasil inspeksi source; tidak ada Apps Script runtime yang dijalankan dan tidak ada spreadsheet/Script Properties/cache/trigger production yang diubah.

### Langkah kerja berikutnya
1. Lengkapi pencarian semua server-callable functions dan call-sites, termasuk helper build serta handler trigger.
2. Tulis test state-machine/lease menggunakan dependency mock tanpa mengakses layanan atau ScriptLock production.
3. Review batasan pengujian concurrency Apps Script; jangan membuat user membangun dashboard/proyek baru. Bila perlu runtime lock test, buat harness kecil terisolasi sebagai opsi teknis, bukan rebuild.
4. Integrasikan gate ke endpoint satu kelompok pada satu waktu, lalu jalankan pemeriksaan sintaks/CI dan source-push workflow.
5. Tidak ada gate activation, restore, refresh/import/rebuild production, atau deployment tanpa persetujuan eksplisit pengguna.


## 2 Desember 2026 — Pure maintenance gate state machine core (belum terintegrasi)

### Source
- File baru: `MaintenanceGateCore.gs`.
- Commit awal: `ac7300c32fbda8b5fceb9157c5f01faf4ceef8d9`; koreksi jumlah test: `e62caf34a02b4878a67c38311fffb3b5f19acab9`.
- Isi: pure transition function tanpa akses SpreadsheetApp, PropertiesService, LockService, CacheService, ScriptApp, atau resource production.
- State transition yang dimodelkan: OPEN → CLOSING → QUIESCING → MAINTENANCE_READY → SNAPSHOT_VERIFIED → RESTORING → VERIFYING → READY_TO_OPEN → OPEN; jalur gagal menuju RECOVERY_REQUIRED dan memerlukan recovery verification sebelum READY_TO_OPEN.
- Aturan inti: import session aktif menolak CLOSE; active lease/import session menahan QUIESCE; restore mensyaratkan snapshot terverifikasi + preflight; READY_TO_OPEN tidak dapat dibuka tanpa explicit approval; recovery tidak dapat langsung membuka gate.
- Test function: `testMantulMaintenanceGateStateMachine()`, 13 assertion checks, pure/test-only.

### Batas status
- Ini baru **state-machine core**, bukan maintenance gate operasional. Belum ada persistence, lock/lease adapter, endpoint guard, cache guard, import guard, trigger guard, atau fungsi close/open produksi.
- File belum dijalankan pada Apps Script runtime. Tidak ada runtime test yang diklaim PASS.
- Commit source terbaru belum memiliki GitHub Actions run/status yang terdeteksi saat catatan dibuat. Jangan anggap source sudah tersinkron ke Apps Script sampai workflow source-push menunjukkan SUCCESS.
- Tidak ada Spreadsheet/Script Properties/cache/trigger production yang diubah; tidak ada refresh/import/rebuild/restore/deploy yang dijalankan.

### Next
1. Review core dan jalankan pure test function secara manual setelah source-push SUCCESS; hasil harus `ok:true` dengan 13 checks.
2. Buat adapter persistence + ScriptLock lease sebagai perubahan terpisah, dengan test mock; tidak mengaktifkan gate.
3. Refactor trigger handler agar memiliki wrapper lease tanpa nested lease ketika dipanggil dari refresh/rebuild.
4. Integrasikan read/write endpoint guard dan import-session admission setelah inventory lengkap.


## 2 Desember 2026 — Pure maintenance gate test PASS dan audit lock/entrypoint lanjutan (23:08)

### Bukti runtime dari pengguna
- Pengguna menjalankan `testMantulMaintenanceGateStateMachine()` pada 23:08:02.
- Hasil: `ok:true`, `testOnly:true`, `tests:13`, `failures:[]`, `finalPhase:"OPEN"`.
- Pesan hasil secara eksplisit menyatakan test ini tidak menguji Apps Script locks, leases, endpoint integration, atau production.
- Kesimpulan: pure state machine core dinyatakan PASS; status operasional maintenance gate tetap BELUM TERINTEGRASI dan tidak aktif.

### Audit source lanjutan pada branch `perf/page2-single-pass`
- `Code.gs`: refresh, index build/refresh, bootstrap continuation, rebuild, dan time-trigger handler memiliki jalur lock tersendiri. `mantulContinueDashboardBuild_()` memakai `tryLock(1000)`; beberapa build/refresh memakai `waitLock(30000)`.
- `DataService.gs`: Page 1 read/cache melalui `getDashboardData()`; legacy import memiliki begin/chunk/finish dengan ScriptLock per RPC dan session state `SALES_IMPORT_*`; monthly import memiliki begin/chunk/finish/abort dengan ScriptLock per RPC dan session state `MANTUL_MONTHLY_IMPORT_*`.
- `Page2Service.gs`: source fallback ke INDEX, beberapa endpoint read menggunakan cache, dan build/incremental refresh memakai ScriptLock.
- `Page3Service.gs`: read source dapat fallback ke RAW/INDEX; build/incremental refresh memakai ScriptLock.
- `Page4Service.gs`: read source/freshness check dan endpoint initial/filter masih perlu dipagari pada entrypoint; source audit tidak menemukan lease/gate wrapper.
- Temuan penting: ScriptLock yang saat ini dipakai operasi lama sering dipegang selama pekerjaan. Adapter lease harus mendaftarkan admission secara atomik lalu melepas lock sebelum pekerjaan; wrapper tidak boleh menahan lock selama proses. Hindari nested lease saat fungsi internal memanggil fungsi lain, dan jangan mengganti lock lama secara serampangan.
- Daftar fungsi pada audit ini adalah inventaris dari file yang ditinjau, belum klaim seluruh server-callable RPC sudah terpetakan. Audit HTML/client call-sites dan semua fungsi import/build/trigger harus dilengkapi sebelum integrasi.

### Keputusan implementasi
- Tahap berikutnya adalah merancang adapter persistence + lease dengan dependency yang dapat diuji secara mock; belum menghubungkan ke endpoint.
- Sesi import lintas-RPC harus diperlakukan sebagai blocker maintenance tersendiri, bukan sekadar lease per pemanggilan.
- Trigger continuation harus memeriksa admission sebelum meneruskan batch; saat gate tertutup trigger tidak boleh mengubah checkpoint atau menghapus trigger.
- Cache read harus memeriksa gate sebelum cache lookup/return.
- Tidak boleh auto-expire lease. Reconciliation lease stale memerlukan inspeksi eksekusi Apps Script dan tindakan operator.
- Jangan aktifkan gate, mengubah Script Properties production, menulis data production, mengubah cache/trigger, menjalankan import/refresh/build/restore, atau deploy. User tetap melakukan deployment manual.


## 2 Desember 2026 — Cross-check RPC client Page 1–4
- Client-side review dilakukan pada `Scripts.html`, `Page2Scripts.html`, `Page3Scripts.html`, dan `Page4Scripts.html`.
- RPC eksplisit Page 2: `getPage2InitialPayload`, `getPage2DashboardData`, `getPage2CustomerTrendCarton`.
- RPC eksplisit Page 3: `getPage3InitialPayload`, `getPage3OutletData`.
- RPC eksplisit Page 4: `getPage4InitialPayload`, `getPage4SkuData`, `getPage4BothSkuData`.
- Page 1 memakai helper dinamis `gasCall(fn,arg)`; daftar pemanggilan literal yang terdeteksi: beginMonthlyDataImport, appendMonthlyDataImportChunk, finishMonthlyDataImport, refreshMantulDashboard, abortMonthlyDataImport, getDashboardData. Fungsi upload melalui helper ini berarti audit server-side tetap harus mencakup seluruh begin/chunk/finish/abort import, bukan hanya nama yang terlihat pada satu call-site.
- Ini cross-check parsial client call-site, bukan bukti semua RPC telah ditemukan; event delegation/dynamic function names masih perlu diperiksa dan dicocokkan dengan seluruh deklarasi fungsi server.


## 2 Desember 2026 — Lease adapter mock-first (source-only; belum terintegrasi)

### Source baru
- File `MaintenanceGateAdapter.gs` ditambahkan, lalu satu koreksi dilakukan pada isolasi skenario test.
- Adapter menyediakan dependency-injected helpers untuk acquire/release lease, wrapper `try/finally`, close admission, quiesce, dan status.
- Runtime dependency wrapper menggunakan ScriptProperties + ScriptLock hanya ketika fungsi adapter runtime dipanggil. Tidak ada fungsi dashboard/trigger/import/cache yang memanggil adapter ini; belum ada admission gate operasional.
- Lease dicatat sebagai property individual dengan prefix `MANTUL_MAINTENANCE_LEASE_`; tidak ada TTL/auto-expiry. Close memeriksa token sesi legacy `SALES_IMPORT_TOKEN` dan monthly `MANTUL_MONTHLY_IMPORT_TOKEN`.
- Mock test `testMantulMaintenanceGateLeaseAdapter()` menguji admission OPEN, close, penolakan lease baru saat CLOSING, quiescence saat lease aktif, MAINTENANCE_READY saat lease nol, blokir close saat import session aktif, release dalam finally, no-auto-expiry, dan status counts.

### Batas dan catatan review
- Mock test belum dijalankan pengguna; hasil belum boleh disebut PASS.
- Mock lock bersifat sinkron dan tidak membuktikan contention/concurrency ScriptLock Apps Script sesungguhnya.
- Adapter belum memiliki wrapper untuk seluruh transisi restore/snapshot/recovery; belum ada fungsi operator close/open lengkap.
- Belum ada integrasi endpoint, cache, import, refresh/build, atau trigger. Jangan jalankan fungsi runtime `mantulGateAcquireLease_`, `mantulGateCloseAdmission_`, `mantulGateQuiesce_`, atau `mantulGateStatus_` pada project production sekarang; khususnya jangan close gate.
- Sebelum integrasi, perlu review race boundary, import begin/chunk/finish semantics, dan nested RPC/internal calls. Adapter belum boleh dianggap proteksi production.


## 3 Desember 2026 — Maintenance Gate Adapter: import-session drain dan koreksi audit

### Koreksi hasil pembacaan source
- DataService.gs aktual memiliki abortMonthlyDataImport(payload), tetapi TIDAK memiliki abortSalesImport().
- Full import saat ini hanya memiliki beginSalesImport, appendSalesImportChunk, dan finishSalesImport. Helper assertImportSession_() menghapus token ketika umur sesi mencapai 2 jam; helper itu tidak membuktikan staging sudah dibersihkan.
- Monthly import memiliki begin/append/finish/abort. monthlyImportAssertSession_() juga membersihkan metadata ketika sesi kedaluwarsa; gate mirror tidak boleh ikut terhapus otomatis.
- Catatan sebelumnya yang menyebut full import juga mempunyai abort adalah keliru. Gunakan inventaris source aktual ini sebagai acuan.

### Adapter yang diperluas
File MaintenanceGateAdapter.gs sudah ada di branch sebelum tahap ini, tetapi implementasi awal hanya menghitung token sumber dan lease; belum memiliki pencatatan sesi gate dan jalur continuation token yang sah saat CLOSING. Test awalnya juga masih mengharapkan CLOSE ditolak saat ada import session, bertentangan dengan state machine terbaru yang benar: CLOSE harus menutup admission, lalu QUIESCE menunggu sesi lama.

Perluasan source-only sekarang:
- Menambahkan persistent gate session mirror per tipe import (FULL dan MONTHLY) yang menyimpan token dan waktu mulai.
- Registrasi sesi wajib membawa lease IMPORT_BEGIN yang masih aktif dan memverifikasi token cocok dengan token import sumber. Registrasi boleh selesai setelah CLOSE bila begin lease telah lebih dahulu diterima; lease begin mencegah quiesce selesai terlalu cepat.
- Continuation hanya diterima pada fase OPEN/CLOSING/QUIESCING dan harus membawa token sesi yang cocok. Sesi legacy yang sudah aktif sebelum integrasi dapat drain menggunakan token sumber yang masih ada.
- completeSession untuk sesi terdaftar hanya menghapus mirror setelah token sumber sudah tidak aktif (finish/abort business operation sukses).
- Lease dan sesi tidak memiliki TTL otomatis. Jika helper import lama menghapus token karena kedaluwarsa, mirror gate tetap menjadi blocker sampai rekonsiliasi eksplisit.
- Status kini dapat menampilkan ID/jenis/waktu lease dan metadata sesi tanpa menampilkan token.
- Menambahkan kontrol fail-closed; RECOVERY_REQUIRED tidak bisa dibuka langsung hanya dengan approval. State machine tetap mensyaratkan recovery verification lalu READY_TO_OPEN.

### Batasan dan status
- Adapter masih BELUM dihubungkan ke endpoint read/cache, import, refresh/build/bootstrap, trigger, atau doGet().
- Belum ada ScriptLock nyata yang dijalankan; fake lock/store tests belum dijalankan oleh pengguna. Test ini tidak membuktikan concurrency Apps Script sungguhan.
- Full import tetap belum memiliki abort. Kebijakan drain saat ini: continuation sah dapat menyelesaikan finish; jika sesi tidak dapat diselesaikan, gate tetap terblokir sampai mekanisme rekonsiliasi/abort aman dirancang. Jangan hapus token, staging, lease, atau session mirror manual tanpa pemeriksaan.
- Tidak ada Apps Script runtime, produksi, spreadsheet, Script Properties, cache, trigger, import, refresh/build, restore, atau deployment yang disentuh.
- Production maintenance/restore tetap BLOCKED.

### Source commits
- b3768d63db7d14c7a827fb9af110ee3022e91502 — adapter import-session drain.
- f7da60ebe77505ebbbef99d2d87459e0fa30d998 — fail-closed controls.
- 253af6fa73450c76ea09545cae4927956138fac1 — fake-test isolation.
- c75ada61a7e210a750a2d1b3753f197776b695d6 — recovery-required lockout and lease diagnostics.

### Next
1. Verifikasi source-push Actions untuk commit terakhir.
2. Review adapter + pure fake tests (termasuk skenario close/begin/register/continuation/complete dan sesi/lease stale).
3. Setelah Actions SUCCESS, pengguna menjalankan hanya testMantulMaintenanceGateLeaseAdapter() dan mengirim log. Jangan jalankan wrapper runtime mantulGate..._() yang memakai ScriptLock/Script Properties.
4. Jika fake tests PASS, lakukan review desain integrasi. Full-import abort/reconciliation harus dirancang sebelum maintenance gate dipasang pada jalur import.


### Addendum — 3 Desember 2026
- Fake test adapter kini juga memverifikasi bahwa mirror sesi tidak boleh diselesaikan selama token sesi sumber masih aktif. Jumlah assertion yang diharapkan: 18.
- Source commit tambahan: b33c5d5068c15f6c09adce066f49f3c75cbc277d.
- Pada saat handoff ini ditulis, GitHub Actions untuk commit tersebut masih IN_PROGRESS; jangan minta pengguna menjalankan test sebelum source-push berstatus SUCCESS.


### Addendum integrasi — temuan jalur finish import
- Review DataService.gs menunjukkan finishSalesImport() mengembalikan getDashboardData() setelah publish dan clearImportSession_(). Bila getDashboardData() kelak diberi admission gate biasa, pemanggilan internal ini akan ditolak ketika gate CLOSING meskipun publish sudah sukses. Sebelum integrasi, ubah kontrak finish agar tidak memanggil endpoint publik yang memerlukan lease baru (atau desain mekanisme internal yang terikat pada lease finish); jangan sampai UI menerima error palsu setelah data sudah ter-publish.
- Client monthly import pada Scripts.html memanggil loadDashboardData() dan refreshMantulDashboard() setelah finishMonthlyDataImport(). Saat gate CLOSING, dua request lanjutan tersebut memang akan ditolak; UX perlu menangani kondisi maintenance secara eksplisit agar hasil import yang sudah commit tidak salah ditampilkan sebagai gagal.
- Karena itu, integrasi endpoint harus memperhitungkan batas RPC client setelah finish, bukan hanya fungsi server finish itu sendiri.


## 3 Desember 2026 — Maintenance Gate Lease Adapter fake test PASS (18/18)

### Bukti runtime terbaru dari pengguna
- Pengguna menjalankan hanya `testMantulMaintenanceGateLeaseAdapter()` pada 15:58:18.
- Hasil: `ok:true`, `testOnly:true`, `tests:18`, `failures:[]`.
- Pesan hasil: fake lease/import-session adapter tests passed; test ini TIDAK menguji real Apps Script ScriptLock concurrency atau endpoint integration.
- Dengan demikian, pure state machine sebelumnya PASS 14/14 dan fake lease/import-session adapter sekarang PASS 18/18. Keduanya tetap test-only.

### Verifikasi source-push workflow dan source review
- GitHub Actions source-push untuk adapter commit `b33c5d5068c15f6c09adce066f49f3c75cbc277d`: run `47067493362`, completed SUCCESS.
- Handoff commit `89b2c7edc18c755c4136d51d1539e17630772c98`: run `47067732484`, completed SUCCESS.
- Journal commit `8ae838957d4ab9c91affdcf688a337a071820d92`: run `47067740756`, completed SUCCESS.
- HANDOFF_MANTUL.md, JURNAL_PEKERJAAN_MANTUL.md, MaintenanceGateAdapter.gs, DataService.gs, dan Scripts.html dibaca ulang dari branch `perf/page2-single-pass` sebelum langkah berikutnya.

### Temuan yang tetap menjadi blocker integrasi
1. **Begin lease harus dipertahankan jika registrasi session mirror gagal.** Saat begin import source berhasil membuat token/staging tetapi adapter gagal mendaftarkan mirror, lease IMPORT_BEGIN tidak boleh dilepas begitu saja. Lease harus tetap menjadi blocker dan kondisi ditandai untuk rekonsiliasi/recovery.
2. **Full import tidak memiliki abort.** Source aktual hanya memiliki beginSalesImport, appendSalesImportChunk, finishSalesImport. Helper assertImportSession_() menghapus token ketika sesi berumur 2 jam, tetapi tidak membuktikan staging dibersihkan. Jangan menganggap expiry sebagai abort atau membersihkan mirror/lease otomatis.
3. **finishSalesImport nested read.** Setelah publish dan clear session, finishSalesImport memanggil getDashboardData(). Jika public read endpoint ditutup saat CLOSING, nested call dapat gagal setelah publish sukses. Ubah kontrak finish agar mengembalikan status publish tanpa membuka public read baru, atau gunakan jalur internal yang terikat pada lease finish.
4. **Monthly import client post-finish calls.** Scripts.html memanggil loadDashboardData() dan refreshMantulDashboard() setelah finishMonthlyDataImport(). Saat gate CLOSING, kedua panggilan dapat ditolak. UI harus mempertahankan status bahwa RAW/P1 sudah committed dan menyatakan derived refresh tertunda, bukan menampilkan import gagal.
5. **Monthly finish publish/rollback semantics.** finishMonthlyDataImport melakukan backup partisi, publish ke P1/RAW, invalidasi read models, cache write, log write, stage clear, dan session clear. Integrasi gate harus mempertahankan rollback/RECOVERY_REQUIRED jika ada kegagalan; session mirror baru boleh complete setelah token sumber benar-benar hilang.

### Status dan keputusan
- Fake test 18/18 PASS; ini meningkatkan keyakinan terhadap aturan adapter mock, bukan bukti ScriptLock concurrency.
- Adapter masih BELUM diintegrasikan ke endpoint read/cache, import, refresh/build/bootstrap, trigger, atau doGet(). Gate belum aktif.
- Jangan jalankan wrapper runtime `mantulGate..._` atau fungsi close/quiesce/status yang menyentuh ScriptLock/Script Properties production.
- Tidak ada spreadsheet, Script Properties, cache, trigger, import, refresh/build, restore, atau deployment yang diubah/dijalankan pada tahap ini.
- **Tidak rebuild dashboard.** Lanjutkan arsitektur yang ada.

### Next — desain kontrak import sebelum integrasi
1. Tetapkan lifecycle lease begin → source begin → session mirror registration; bila registration gagal, retain lease + fail closed/reconciliation.
2. Tentukan policy drain full import tanpa abort: finish-only dengan timeout operasional yang tidak menghapus blocker, serta prosedur manual recovery; jangan menambahkan abort yang menghapus staging tanpa audit publish state.
3. Refactor finishSalesImport response agar tidak memanggil getDashboardData() secara nested setelah publish.
4. Refactor client monthly import untuk memisahkan status import committed dari load/refresh yang dapat ditunda oleh maintenance.
5. Tambahkan mock tests untuk semua failure/interleaving di atas, lalu review lagi sebelum mengintegrasikan satu kelompok endpoint.
6. Setelah kontrak import aman, lanjutkan integrasi endpoint baca/cache dan refresh/build/trigger secara bertahap. Semua runtime Apps Script dan production action tetap memerlukan persetujuan eksplisit.


## 3 Desember 2026 — Import lifecycle contract wrappers (mock-first; belum terintegrasi)

### Source adapter changes
MaintenanceGateAdapter.gs now adds dependency-injected orchestration helpers; they are not called by production endpoints yet:
- `mantulGateAcquireImportBeginLeaseWithDeps_()`: atomically admits only one FULL/MONTHLY begin operation at a time and refuses a new begin while any registered or legacy source import session exists.
- `mantulGateRunImportBeginWithDeps_()`: acquires the exclusive begin lease, runs source begin outside the gate lock, verifies the source token, registers the session mirror, then releases the lease.
- If source begin throws before any new source token exists, the begin lease is released. If token state cannot be read, the token changed before a thrown error, source result has no token, or session registration fails, the helper fails closed to RECOVERY_REQUIRED and retains the begin lease for manual reconciliation.
- Retained begin failures are diagnosed through `MANTUL_MAINTENANCE_BEGIN_FAILURE_V1`; gate status exposes type, lease ID, reason, and time without exposing the import token. Verified reopen clears this diagnostic.
- `mantulGateRunImportContinuationWithDeps_()`: admits a matching existing session during OPEN/CLOSING/QUIESCING, runs append/finish/abort outside the gate lock, completes the session mirror only on successful finish/abort after the source token is gone, and releases the RPC lease in finally. On operation failure, the session remains a blocker while the RPC lease is released.
- If successful begin lease release itself fails, the returned source token remains usable and the result carries a warning plus retained lease ID; status can identify the stale lease.

### Mock test additions
- Added assertions for exclusive FULL/MONTHLY begin admission, no new begin while a session is active, successful begin registration, source begin failure before token creation, thrown begin after token write (uncertain outcome), registration failure retaining lease + RECOVERY_REQUIRED, close interleaving after begin admission, successful finish completion, failed continuation retaining session but releasing RPC lease, and verified reopen clearing failure diagnostics.
- Expected adapter fake test count is now 28 (previous 18 + 10 new checks). It remains a fake store/lock test only; it does not prove real ScriptLock concurrency or endpoint behavior.

### Source commits
- `e7debc97b1218e9fd9392d3b92f01655bb47d5b1` — lifecycle wrappers and recovery diagnostics.
- `08583762809b7da61206e5b2381a67eedca4cf56` — initial lifecycle fake tests.
- `8bbadbbe62659b7ad3758bce9697eb5a09341bfe` — retain lease when begin throws after token write.
- `3b9ca4e3f717e9c196524dd71844b73bde33bc79` — fail closed if source-session precheck is unreadable.
- `8aebe9346021228389fbf117d9bdac5e01e0da8c` — serialize FULL/MONTHLY begin admission.
- `a7983eaf7f225d0eee549a2f326954eef1dd2bab` — test active-session begin exclusion.
- `0ea90f574835a75f957612ee85cd2052c6f29980` — clear begin failure diagnostic on verified reopen.
- `9627f7ec442d172b16ecc7adc875180a81a62731` — test diagnostic cleanup after verified reopen.

### Remaining decisions before endpoint integration
1. Full import has no abortSalesImport(). Keep finish-only drain. If its 2-hour helper expiry removes SALES_IMPORT_TOKEN, do not infer staging is clean; keep gate mirror/lease blocked and require operator inspection of DATA/RAW staging, live tables, and backup names before explicit reconciliation.
2. Monthly abort is only safe while its source token is valid and the session has not entered publish. If the token has expired or finish outcome is ambiguous, do not use the current abort helper as an automatic cleanup path.
3. Refactor finishSalesImport() to return a publish receipt instead of calling getDashboardData() after publish. Confirm every client caller before changing its response contract.
4. Refactor monthly client post-finish flow so a committed P1/RAW update remains SUCCESS even if loadDashboardData()/refreshMantulDashboard() are rejected during CLOSING; report derived refresh as pending.
5. Preserve finishMonthlyDataImport backup/rollback semantics and make gate session completion conditional on source token deletion after successful commit/abort.

### Safety/status
- New wrappers are dependency-injected and fake-testable, but no endpoint/import/build/cache/trigger/doGet integration has been made.
- Do not run runtime `mantulGate..._` wrappers or close/quiesce/status functions against production. User has not requested runtime ScriptLock tests.
- No spreadsheet, Script Properties, cache, trigger, import, refresh/build, restore, or deployment was changed/run.
- Dashboard remains in-place; no rebuild.
- Latest source Actions must be SUCCESS before asking user to run the updated fake adapter test. Expected test function: `testMantulMaintenanceGateLeaseAdapter()`, expected count: 28.


### Addendum — 3 Desember 2026: begin lease exclusivity dan type binding
- Begin lease kini eksklusif lintas FULL/MONTHLY: admission baru ditolak jika sudah ada begin lease atau sesi import (registered/legacy) yang aktif. Ini menutup race dua begin request yang dapat saling membaca token source dan salah mengklasifikasikan hasil begin.
- Lease begin sekarang bertipe persis `IMPORT_BEGIN_FULL` atau `IMPORT_BEGIN_MONTHLY`; registrasi session mirror dan penandaan begin failure wajib memakai jenis yang sama. Lease FULL tidak dapat mendaftarkan sesi MONTHLY.
- Verified reopen menghapus diagnostik begin failure lama.
- Fake adapter test kini ditargetkan 29 assertion.
- Commit lanjutan: `8aebe9346021228389fbf117d9bdac5e01e0da8c`, `a7983eaf7f225d0eee549a2f326954eef1dd2bab`, `0ea90f574835a75f957612ee85cd2052c6f29980`, `9627f7ec442d172b16ecc7adc875180a81a62731`, `69d5923c946e3ee4ef0f1a9cd4dc6c53aaeb5ff9`, `6d2d97a4d0dfb5e630bb4f3267f6a1d348925407`.
- Source workflow run `47073567224` untuk commit `6d2d97a4...`: completed SUCCESS. Ini hanya source push; belum ada Apps Script test dari pengguna.
- Sebelum pengguna diminta menjalankan test, dokumentasi handoff/jurnal harus tersinkron. Test yang diminta nanti hanya `testMantulMaintenanceGateLeaseAdapter()`, target `tests:29`; jangan jalankan runtime wrapper `mantulGate..._`.


## 3 Desember 2026 — Maintenance Gate: import finish contract hardening

### Latest user-run fake adapter test
Pengguna menjalankan `testMantulMaintenanceGateLeaseAdapter()` pada 16:46:52 dan memperoleh:
- `ok: true`
- `testOnly: true`
- `tests: 29`
- `failures: []`
- Pesan menyatakan fake adapter tests passed dan tidak menguji real Apps Script ScriptLock concurrency maupun endpoint integration.

Hasil ini memvalidasi 29 assertion fake adapter; tidak mengubah batas klaim: real ScriptLock concurrency dan endpoint integration belum diuji.

### Source contract changes
1. `finishSalesImport()` tidak lagi memanggil `getDashboardData()` sebagai nested public read setelah publish. Setelah kedua live sheet dipublikasikan, revision/read-model invalidation dilakukan, session source dibersihkan, dan cache diperbarui, fungsi mengembalikan publish receipt:
   - `ok: true`, `committed: true`
   - `rowCount`, `rawRowCount`, `updatedAt`
   - `derivedReadModelsRefreshRequired: true`
   - pesan bahwa refresh dashboard dapat dilanjutkan setelah maintenance selesai.
   Repository source search tidak menemukan pemanggil `finishSalesImport()` di file UI yang diperiksa; perubahan ini tetap disiapkan untuk kontrak endpoint ketika integrasi nanti dilakukan.
2. `finishMonthlyDataImport()` sekarang menyertakan `committed: true` pada receipt sukses.
3. Monthly import UI menandai `finishAttempted=true` tepat sebelum RPC finish. Jika RPC finish terputus/gagal merespons, UI tidak lagi otomatis memanggil abort dan tidak menyebut import gagal. UI memberi status **HASIL IMPORT BELUM TERKONFIRMASI**, melarang upload ulang/abort otomatis, serta mengarahkan pemeriksaan P1_FACT, RAW_DATA_SALES, MONTHLY_IMPORT_LOG, P1_MONTH_BACKUP, dan RAW_MONTH_BACKUP.
4. Jika finish sudah mengembalikan sukses tetapi terjadi error pada langkah UI/refresh sesudah commit, UI mempertahankan status bahwa import sudah committed; tidak mencoba abort.
5. Refresh INDEX/FACT dan reload dashboard dipisahkan dari status commit. Bila refresh ditolak/tertunda, status dan pesan menyatakan source P1/RAW berhasil disimpan dan derived refresh perlu dilanjutkan setelah gate OPEN.

### Source commits
- `297ea61bf47a4de042fe4cae22ccef602929fc52` — full import publish receipt tanpa nested read.
- `b8780e71eedd54e4673b943afc89beee0225bf79` — monthly client membedakan finish RPC ambiguity dari pre-publish failure.
- `1ff9ff2c6f917aa6d707e330490b97ea37ddfed8` — pertahankan committed status saat post-commit UI error.
- `280c91b1d0d71ea47edf6f33b18434082b0e2463` — explicit `committed:true` pada monthly publish receipt.
- `661c2a02c89e6ee114157c8dcc3183922bc02b0d` — perjelas pesan bahwa P1_FACT dan RAW_DATA_SALES sudah committed, sementara refresh derived dapat tertunda.

### Safety / current state
- Semua perubahan masih source-only. Tidak ada Apps Script runtime function yang dijalankan, tidak ada spreadsheet/Script Properties/cache/trigger/import/refresh/build/restore/deployment yang disentuh.
- Maintenance gate tetap BELUM terintegrasi ke RPC, import, cache, refresh/build, bootstrap trigger, atau doGet.
- Fake test 29/29 adalah hasil sebelum perubahan kontrak DataService/Scripts; adapter tidak berubah pada rangkaian source ini. Perubahan baru perlu lolos GitHub source validation workflow, bukan meminta pengguna menjalankan fungsi production.
- Jangan jalankan runtime wrapper `mantulGate..._`, close/quiesce/status/open, import, refresh/build, atau deployment tanpa persetujuan eksplisit.
- Dashboard tetap in-place; tidak rebuild.

### Next
1. Verifikasi source workflow untuk commit terakhir dan baca ulang diff DataService/Scripts.
2. Tambahkan mock/static checks untuk kontrak finish receipt dan UI ambiguous outcome bila test harness yang tepat tersedia.
3. Lanjutkan desain rekonsiliasi full import (tidak punya abort; token expiry tidak membuktikan staging bersih) dan monthly import ambiguous finish sebelum integrasi endpoint.
4. Integrasi dilakukan bertahap hanya setelah semua kontrak import, recovery, dan UI selesai direview.


### Post-change verification — 3 Desember 2026
- Compare dari adapter lifecycle base `6d2d97a4...` ke HEAD menunjukkan hanya empat file berubah: `DataService.gs`, `Scripts.html`, `HANDOFF_MANTUL.md`, `JURNAL_PEKERJAAN_MANTUL.md` (9 commits ahead, 0 behind).
- Seluruh lima source commits DataService/Scripts memiliki workflow `Push Mantul Dashboard source to Apps Script` completed SUCCESS: runs `47080120626`, `47080128073`, `47080185774`, `47080270181`, `47080278608`.
- Handoff push workflow run `47080410814` completed SUCCESS. Run melakukan langkah `Push source to Apps Script`; ini bukan deployment web app. User tetap melakukan deployment sendiri.
- HEAD branch saat pencatatan: `d2ff6ffb7d98d5c2762fe941b724b55e84bdc805` (journal docs commit). Tidak ada perubahan production data atau runtime Apps Script yang dilakukan oleh assistant.

## 3 Desember 2026 — Maintenance Gate adapter PASS; integration plan

### Bukti runtime terbaru dari pengguna
- `testMantulMaintenanceGateLeaseAdapter()`: `ok:true`, `testOnly:true`, 29 tests, 0 failures.
- Pesan hasil menegaskan tes memakai fake lease/import-session adapter; **tidak** menguji Apps Script ScriptLock concurrency nyata atau integrasi endpoint.
- Ini cukup untuk melanjutkan ke tahap integrasi source secara bertahap, bukan untuk mengaktifkan gate di production.

### Konfirmasi arsitektur data
- RAW_DATA_SALES tetap sumber transaksi utama; P2_EVENT_INDEX, P2_OUTLET_FACT, dan P34_EVENT_FACT adalah read models turunan.
- P1_FACT tetap proses manual dan tidak akan diubah oleh Maintenance Gate selain kemungkinan admission/read protection yang perlu diputuskan secara eksplisit; tidak ada otomasi P1.
- Pengguna mengonfirmasi file EPM Daily maupun EPM Monthly sama-sama mencakup seluruh data terkait. Rancangan source selection/period replacement bukan bagian dari integrasi gate dan tetap ditunda.

### Hasil review statis adapter dan jalur endpoint
- Adapter memperoleh/mengubah lease di bawah ScriptLock singkat, lalu menjalankan callback di luar gate lock. Ini penting karena endpoint import/read/build dapat memakai ScriptLock mereka sendiri.
- Import begin harus memakai dua fase `mantulGateRunImportBegin_`; continuation memakai `mantulGateRunImportContinuation_`. Sesi yang telah dimulai tetap menjadi blocker sampai token sumber hilang dan mirror session ditutup.
- Bila finish gagal setelah kondisi commit/token menjadi ambigu, gate harus tetap tertutup dan blocker dipertahankan untuk rekonsiliasi manual; jangan auto-clear.
- Page 2 read RPC: `getPage2InitialPayload`, `getPage2DashboardData`, `page2GetMeta`, `getPage2CustomerTrendCarton`. Gate wajib berada sebelum resolver sumber dan cache.
- Page 3 read RPC: `getPage3InitialPayload`, `getPage3OutletData`. Page 4: `getPage4InitialPayload`, `getPage4BothSkuData`, `getPage4SkuData`.
- Import endpoints: full `beginSalesImport/appendSalesImportChunk/finishSalesImport`; monthly `beginMonthlyDataImport/appendMonthlyDataImportChunk/finishMonthlyDataImport/abortMonthlyDataImport`. Source saat ini tidak menyediakan `abortSalesImport`; jangan membuat asumsi endpoint itu ada.
- Refresh/build/trigger: `refreshMantulDashboard`, rebuild/bootstrap entrypoints, dan worker `mantulContinueDashboardBuild_` harus dijaga masing-masing agar jalur internal/trigger tidak melewati gate.
- Page 1 `getDashboardData` tetap perlu keputusan admission terpisah karena P1_FACT adalah alur manual. Jangan mengubah struktur atau proses data Page 1.
- `doGet` maintenance response tidak menggantikan guard RPC; halaman yang sudah terbuka tetap bisa memanggil endpoint.

### Urutan integrasi berikutnya
1. Tambahkan helper/read admission yang fail-closed dan uji dengan fake dependencies; integrasikan Page 2–4 read RPC terlebih dahulu, sebelum source resolver/cache.
2. Integrasikan full dan monthly import begin/continuation/finish/abort sesuai token session mirror. Pertahankan behavior bisnis import dan jangan mengubah skema RAW A:Y.
3. Integrasikan refresh, rebuild/bootstrap, dan worker trigger. Jika trigger menemukan gate tertutup, ia harus berhenti tanpa menghapus checkpoint atau membuat retry loop.
4. Tambahkan status/close/quiesce/recovery/open operator endpoints dengan aturan fail-closed dan explicit approval.
5. Setelah seluruh source integration lulus static review + fake tests, baru rancang uji integrasi pada project test terisolasi. Jangan menguji ScriptLock concurrency pada project yang terikat production.

### Batas keselamatan
- Catatan ini hanya source review dan dokumentasi. Tidak ada Apps Script runtime, spreadsheet, Script Properties, cache, trigger, import, refresh/build, restore, publish, atau deployment yang dijalankan/diubah.
- Maintenance Gate belum terintegrasi dan belum aktif. Jangan minta pengguna menjalankan fungsi gate runtime sampai integrasi endpoint dan operator workflow selesai direview.

## 3 Desember 2026 — Tahap 1 integrasi Maintenance Gate: read RPC Page 2–4

### Implementasi source
- Ditambahkan `mantulGateRunReadWithDeps_(deps, kind, work)` dan runtime wrapper `mantulGateRunRead_(kind, work)`. Keduanya menggunakan lease umum; callback berjalan di luar gate ScriptLock.
- Lease membungkus seluruh proses endpoint: source resolution, source version, cache lookup/return, pembacaan fact/index, agregasi, dan response construction. Dengan demikian CLOSE menolak request baru sebelum callback endpoint berjalan; QUIESCE menunggu request yang sudah admitted selesai.
- Page 2 dijaga: `page2GetMeta`, `getPage2DashboardData`, `getPage2InitialPayload`, `getPage2CustomerTrendCarton`.
- Page 3 dijaga: `getPage3InitialPayload`, `getPage3OutletData`.
- Page 4 dijaga: `getPage4InitialPayload`, `getPage4BothSkuData`, `getPage4SkuData`.
- Implementasi memakai wrapper publik dan memindahkan body lama ke fungsi `Ungated_`; business logic/source resolver/cache key tidak diubah. Argumen RPC `filters` dan `mode` tetap diteruskan.
- Page 1 / `getDashboardData` sengaja tidak disentuh. Audit Page 4 dan helper internal non-RPC juga tidak dibungkus sebagai RPC.

### Test coverage source
- Fake adapter test ditambah 3 assertion khusus read admission; target test count sekarang 32:
  1. callback read berjalan di bawah lease dan lease dilepas;
  2. exception callback tetap melepas lease;
  3. gate CLOSING menolak read sebelum callback dipanggil.
- Test ini belum dijalankan pada Apps Script oleh pengguna setelah source integration. Minta pengguna menjalankan hanya `testMantulMaintenanceGateLeaseAdapter()` setelah workflow source sync SUCCESS.
- Fake test tetap tidak menguji real ScriptLock concurrency, RPC deployment, cache race, atau UI maintenance messaging.

### Workflow / safety
- Workflow source commit adapter dan Page 2/3 telah completed SUCCESS: runs `47088278672`, `47088286715`, `47088293482`.
- Runs Page 4 dan signature fix masih perlu dipastikan completed SUCCESS sebelum menyatakan source sync tahap ini selesai.
- Perubahan source only; tidak ada Apps Script function/runtime, spreadsheet, Script Properties, cache, trigger, import, refresh/build, restore, production publish, atau web app deployment yang dijalankan oleh assistant.
- Gate kini terintegrasi hanya pada read RPC Page 2–4; masih belum terintegrasi ke import lifecycle, refresh/build/trigger, doGet, atau operator controls. Jangan close gate / jalankan runtime gate wrapper pada production sebelum tahap berikutnya selesai direview.

### Next action
1. Pastikan workflow source sync untuk HEAD tahap ini SUCCESS.
2. Pengguna menjalankan `testMantulMaintenanceGateLeaseAdapter()` dan membagikan hasil target 32 tests / 0 failures.
3. Setelah hasil fake test lulus, lanjut integrasi import lifecycle (FULL + MONTHLY), dengan kontrak session/token dan hasil finish ambigu tetap fail-closed.
4. Setelah import, lanjut refresh/build/worker trigger, lalu operator control endpoints. Page 1 tetap di luar scope.


## 3 Desember 2026 — BUILD lifecycle integration fake tests (runtime validation required)

- Adapter commit `50c9058ea5f8e708b00caa3de7e52de653757fce` menambahkan dependency-injected `mantulGateRunRefreshBuildContinuationWithDeps_`; commit `048551fa2fa4476e20c40b9b823246fc0545307b` menambahkan runtime wrapper yang dipakai jalur refresh.
- Code.gs commit `7207742af1b830ceaaa85c38ca003eacfc22df11` mengalihkan `mantulRefreshContinueBootstrap_` ke helper tersebut. Refresh tetap memakai satu outer `REFRESH_DASHBOARD` lease; worker berjalan di luar gate lock; BUILD session baru dihapus setelah worker COMPLETE dan checkpoint tidak ada.
- `testMantulMaintenanceGateLeaseAdapter()` kini bertambah 3 fake assertions (target 47): refresh COMPLETE menghapus session hanya setelah checkpoint hilang; checkpoint aktif menolak completion; worker failure mempertahankan session/checkpoint/trigger.
- `testMantulBootstrapGateIntegration()` ditambahkan di Code.gs (3 fake assertions): orphan checkpoint ditolak, checkpoint terdaftar diterima, dan checkpoint hilang tidak meng-admit session. Fungsi ini hanya memakai helper dependency-injected; tidak mengakses Script Properties, Spreadsheet, trigger, atau worker.
- Ini tetap fake tests, bukan real ScriptLock concurrency atau endpoint integration. Jangan jalankan refresh, rebuild, manual/trigger continuation, atau maintenance gate production sebelum kedua fungsi test-only lulus.
- Source sync workflow untuk commit terbaru dan workflow docs harus diperiksa sampai job `Push source to Apps Script` SUCCESS. Belum ada web app deployment.


## 3 Desember 2026 — Isolasi fixture BUILD orphan test

- Pengguna menjalankan `testMantulMaintenanceGateLeaseAdapter()` pada target 47 assertion; 1 gagal: `UNREGISTERED_CHECKPOINT_CANNOT_RUN_OR_CLEANUP`.
- Audit urutan test menemukan penyebab pada fixture: skenario sebelumnya `REFRESH_WORKER_FAILURE_RETAINS_BUILD_BLOCKER` memang meninggalkan BUILD session aktif untuk membuktikan fail-closed, tetapi skenario orphan sesudahnya hanya menghapus gate state dan tidak menghapus BUILD session fake tersebut.
- Karena BUILD session masih ada, skenario orphan tidak benar-benar menguji checkpoint tanpa session. Ini false failure akibat test isolation, bukan alasan untuk melonggarkan gate admission.
- Commit `468261a7135652a15f2fd7d77f775986be1aebb1` pada `MaintenanceGateAdapter.gs` menghapus hanya fake BUILD session key sebelum skenario orphan dimulai. Checkpoint dan trigger fake tetap disetel aktif; worker harus tetap tidak berjalan dan keduanya tidak boleh berubah.
- Target assertion tetap 47. Belum ada hasil retest pengguna untuk commit koreksi ini.
- Next: tunggu source sync workflow SUCCESS, lalu pengguna jalankan hanya `testMantulMaintenanceGateLeaseAdapter()` target 47/47. Jangan jalankan refresh/build/bootstrap/trigger, import, restore, atau gate production. Page 1/P1_FACT tidak disentuh.


## 3 Desember 2026 — Retest BUILD recovery diagnostic (55/55; snapshot IDLE)

- Pengguna menjalankan `testMantulMaintenanceGateLeaseAdapter()` pukul 19:15:54: `ok:true`, `testOnly:true`, `tests:55`, `failures:[]`. Fake lease/import-session adapter tests lulus; pesan hasil menegaskan bahwa test tidak membuktikan real Apps Script ScriptLock concurrency atau endpoint integration.
- Pengguna menjalankan `auditMantulBuildRecoverySnapshotReadOnly()` pukul 19:17:06. Snapshot: `readOnly:true`, `bestEffort:true`, `nonAtomic:true`; classification `IDLE`; checkpoint tidak ada; BUILD session `MISSING`; gate `OPEN`; active leases 0; active import sessions 0; bootstrap trigger yang terlihat 0 (scope akun eksekutor saat ini); seluruh staging/pack tidak ada; `stagingConsistent:true`; diagnosticErrors kosong.
- Interpretasi terbatas: saat snapshot diambil tidak terlihat BUILD yang berjalan atau residu checkpoint/session/staging/pack/trigger bootstrap pada scope yang dapat dibaca. Hasil lintas layanan bersifat non-atomic dan trigger hanya mencakup akun eksekutor; ini bukan bukti concurrency atau inventaris trigger global.
- Tidak ada resume, reconcile, cleanup, gate transition, refresh, build, import, restore, publish, atau perubahan data produksi yang dilakukan. Snapshot tetap diagnostik dan tidak mengotorisasi tindakan apa pun.
- Tahap BUILD recovery diagnostic dinyatakan selesai untuk validasi fake-test dan snapshot read-only. Langkah berikutnya adalah desain/review explicit reconciliation hanya jika diperlukan; jangan membangun auto-clear. Tetap source-only sampai ada rencana integration/runtime test yang aman. Page 1/P1_FACT tidak disentuh.


## 3 Desember 2026 — Penguatan fail-closed BUILD recovery classifier

- Review lanjutan setelah runtime snapshot IDLE menemukan dua celah diagnostik: `RESUMABLE_CANDIDATE` masih mengembalikan `safeToResume:true` meskipun classifier hanya boleh memberi klasifikasi; dan snapshot tanpa checkpoint selalu menganggap staging konsisten tanpa memeriksa residu sheet staging/pack.
- `mantulClassifyBuildRecovery_()` sekarang tidak pernah memberi otorisasi resume (`safeToResume:false` untuk semua klasifikasi). Kandidat resume tetap hanya label diagnostik.
- Jika checkpoint tidak ada, snapshot sekarang menganggap staging konsisten hanya bila seluruh lima sheet BUILD staging/pack tidak ada. Staging/pack residu tanpa checkpoint diklasifikasikan `NEEDS_MANUAL_REVIEW`.
- Trigger bootstrap tunggal tanpa checkpoint/session juga diklasifikasikan `NEEDS_MANUAL_REVIEW`; trigger duplikat tetap fail-closed. Trigger scope tetap hanya akun eksekutor.
- Ditambahkan tiga fake regression assertions: kandidat tidak mengotorisasi resume, orphan staging tanpa checkpoint memerlukan review, dan orphan trigger tanpa checkpoint memerlukan review. Test IDLE diperbaiki agar fixture benar-benar menyatakan staging bersih dan trigger count nol. Target adapter test menjadi 58 assertions.
- Source commits: adapter classifier `78e96c3865b5e906ded0a0fe4a5acfb0cbf0bc09`; snapshot staging validation `94956805d51499787bd999b46751f96d429ede79`; fixture correction `124a32416af86eace24480ce661347a6a54f60c5`.
- Runtime retest belum dilakukan. Setelah workflow source sync SUCCESS, jalankan hanya `testMantulMaintenanceGateLeaseAdapter()` (target 58, failures kosong), lalu `auditMantulBuildRecoverySnapshotReadOnly()` untuk memastikan hasil aktual tetap IDLE dan `stagingConsistent:true`.
- Tidak ada reconciliation, cleanup, gate transition, refresh/build, import, restore, publish, atau perubahan production spreadsheet/Script Properties/cache/trigger yang dilakukan. Page 1/P1_FACT tidak disentuh. Source sync bukan web-app deployment.
- Next setelah retest: lanjutkan review operator-control contract dan test-only simulation; jangan mengaktifkan gate production atau melakukan close/quiesce/open di spreadsheet production.


## 3 Desember 2026 — Koreksi fixture orphan BUILD session

- Retest adapter menghasilkan 58 tests dengan satu failure: `RECOVERY_CLASSIFIES_ORPHAN_BUILD_SESSION`. Penyebabnya fixture test masih menyetel `stagingConsistent:false` dari skenario lama, sedangkan classifier baru dengan benar mensyaratkan staging bersih ketika checkpoint tidak ada.
- Fixture diperbaiki agar mengisolasi kondisi orphan BUILD session: `checkpointExists:false`, `buildSessionStatus:'ACTIVE'`, `stagingConsistent:true`, dan `triggerCount:0`. Production classifier tidak diubah.
- Commit: `5b6bd0ea6435e47c2ae930dedd8cfc582c7709de` (Fix orphan BUILD recovery test fixture).
- Menunggu workflow source sync SUCCESS dan retest user. Target tetap 58 assertions, failures kosong.
- Tidak ada akses atau perubahan pada production spreadsheet, Script Properties, cache, triggers, gate phase, refresh/build/import/restore. Source sync bukan web-app deployment.


## 3 Desember 2026 — Retest BUILD recovery classifier (58/58; snapshot IDLE)

- Pengguna menjalankan `testMantulMaintenanceGateLeaseAdapter()` pukul 19:29:51: `ok:true`, `testOnly:true`, `tests:58`, `failures:[]`. Fake lease/import-session adapter tests lulus. Pesan hasil tetap menegaskan bahwa tes ini tidak menguji real Apps Script ScriptLock concurrency atau endpoint integration.
- Pengguna menjalankan `auditMantulBuildRecoverySnapshotReadOnly()` pukul 19:30:35. Snapshot: `readOnly:true`, `bestEffort:true`, `nonAtomic:true`; classification `IDLE`; checkpoint tidak ada; BUILD session `MISSING`; gate `OPEN`; active leases 0; active import sessions 0; bootstrap trigger terlihat 0 (hanya akun eksekutor saat ini); kelima staging/pack sheet tidak ada; `stagingConsistent:true`; `diagnosticErrors:[]`.
- Ini mengonfirmasi fixture orphan BUILD telah diperbaiki dan seluruh 58 fake assertions lulus. Snapshot aktual konsisten dengan keadaan idle tanpa residu BUILD yang terlihat pada cakupan audit. Snapshot tetap non-atomic dan tidak membuktikan inventaris trigger global atau concurrency nyata.
- Tidak ada resume, reconciliation, cleanup, gate transition, refresh, build, import, restore, publish, atau perubahan data produksi yang dilakukan. Snapshot tidak memberi otorisasi untuk tindakan tersebut. Page 1/P1_FACT tidak disentuh.
- Tahap BUILD recovery diagnostic selesai pada batas validasi fake-test + read-only snapshot. Berikutnya: review statis kontrak operator-control dan test-only simulation, tetap tanpa mengaktifkan gate atau melakukan close/quiesce/open pada production.


## 3 Desember 2026 — Source sync dan audit statis operator-control contract

### Sinkronisasi dokumentasi
- Handoff retest BUILD recovery commit `73775c201090f213c3f482643a76ab85f0f2953f` dan journal commit `d651863a5873f118d069bfc72ee3e548932c8c48` tersinkron melalui workflow `47106514294`: job `push` SUCCESS dan step `Push source to Apps Script` SUCCESS.
- Ini hanya source sync; bukan web-app deployment dan tidak menjalankan fungsi Apps Script.

### Audit operator-control (statis)
- Belum ada operator-facing public RPC/API untuk status, close, quiesce, snapshot/restore verification, recovery verification, atau open. Runtime helpers yang tersedia masih berakhiran underscore/private: `mantulGateCloseAdmission_`, `mantulGateQuiesce_`, `mantulGateStatus_`, `mantulGateMarkFailure_`, dan `mantulGateOpen_`.
- Adapter runtime belum menyediakan transition wrappers untuk `SNAPSHOT_VERIFIED`, `RESTORE_START`, `VERIFY_START`, `VERIFY_PASS`, atau `RECOVERY_VERIFIED`. Core state machine mengenal transisi tersebut, tetapi belum ada jalur runtime operator lengkap untuk mencapainya. Karena `OPEN` hanya menerima phase `READY_TO_OPEN`, jangan menambahkan shortcut yang menulis state secara langsung.
- `mantulGateOpen_(explicitApproval)` hanya memeriksa boolean `true`; boolean itu bukan bukti identitas/otorisasi operator atau approval audit. Fungsi ini tidak boleh diekspos sebagai endpoint publik tanpa kontrak autentikasi, otorisasi, approval eksplisit, dan audit trail yang terpisah.
- `mantulGateReadState_()` saat property state tidak ditemukan mengembalikan initial state `OPEN`. Ini diperlukan untuk first-use saat ini, tetapi berarti hilangnya property setelah gate pernah diinisialisasi dapat terlihat seperti OPEN. Sebelum aktivasi production, desain initialization sentinel/prosedur bootstrap agar missing-state setelah aktivasi fail-closed dan uji kondisi missing/corrupt.
- `mantulGateImportSessionCount_()` menghitung seluruh session key pada prefix bersama, termasuk BUILD, ditambah legacy import tokens. Ini benar untuk blocker QUIESCE, tetapi nama/output `activeImportSessions` kurang tepat secara semantik; kontrak status operator sebaiknya menyebut `activeSessions` atau memisahkan import sessions dan BUILD sessions tanpa mengubah hitungan blocker.
- `mantulGateStatusWithDeps_()` mengembalikan `metadata` session secara utuh. Endpoint status mendatang harus membatasi output dengan allowlist field yang aman dan tidak mengeluarkan token, payload, atau metadata sensitif.
- Close dan quiesce saat ini melakukan state/lease/session count dalam satu gate lock pendek; callback pekerjaan sheet tidak dijalankan di dalam lock. Prinsip ini harus dipertahankan.

### Keputusan dan langkah aman berikutnya
1. Jangan menambah public operator endpoint dulu. Tentukan dahulu apakah kontrol hanya owner-run dari Apps Script editor atau akan memakai UI/RPC; bila UI/RPC, tetapkan verifikasi actor dan allowlist di server, bukan mengandalkan boolean dari client.
2. Rancang first-initialization marker dan perilaku fail-closed untuk missing/corrupt state setelah aktivasi.
3. Tambahkan dependency-injected test-only simulation untuk seluruh urutan CLOSE → QUIESCE → MAINTENANCE_READY → SNAPSHOT_VERIFIED → RESTORE_START → VERIFY_START → VERIFY_PASS → READY_TO_OPEN → OPEN, plus FAIL → RECOVERY_REQUIRED → RECOVERY_VERIFIED. Simulasi wajib memakai fake properties/lock dan tidak menyentuh Apps Script services atau production.
4. Uji explicit approval ditolak jika false/absent, blocker tetap menahan QUIESCE, dan tidak ada shortcut langsung ke OPEN. Baru setelah desain dan tests lulus, pertimbangkan operator entrypoints private/terbatas.

Audit ini statis terhadap `Code.gs`, `MaintenanceGateAdapter.gs`, dan `MaintenanceGateCore.gs`. Tidak ada source runtime change, Apps Script execution, production spreadsheet/Script Properties/cache/trigger mutation, gate transition, refresh/build/import/restore/publish, atau web-app deployment. Page 1/P1_FACT tetap di luar scope.


## 3 Desember 2026 — Fail-closed gate initialization dan operator state-machine simulation

### Source changes
- `MaintenanceGateAdapter.gs` commit `17a518d5fdaec2147e8bc0869cbc170ebf89f9f6` menambahkan initialization marker `MANTUL_MAINTENANCE_GATE_INITIALIZED_V1`.
- First-use tanpa state dan tanpa marker tetap menghasilkan initial OPEN agar instalasi pertama kompatibel. Setelah state pertama kali ditulis, marker disimpan lebih dahulu. Jika state kemudian hilang sementara marker masih ada, read/admission melempar `MAINTENANCE_GATE_STATE_MISSING`; marker yang ada tetapi nilainya tidak valid melempar `MAINTENANCE_GATE_INITIALIZATION_MARKER_INVALID`. Marker ditulis sebelum state agar kegagalan write state berikutnya berujung fail-closed.
- Fake adapter suite menambah 4 assertion: first-use OPEN, missing state setelah initialized menolak admission, invalid marker fail-closed, dan state write menyimpan marker. Target `testMantulMaintenanceGateLeaseAdapter()` menjadi 62 assertions. Fixture reset menghapus state dan marker secara berpasangan.
- `MaintenanceGateCore.gs` commit `ef2e0696fa8d6bcddc1c711a2df240e88d1ee51a` memperluas `testMantulMaintenanceGateStateMachine()` menjadi 22 assertions dinamis. Tambahan mencakup OPEN hanya dari READY_TO_OPEN, bukti snapshot, preflight restore, writesComplete, seluruh match verification, direct OPEN dari RECOVERY_REQUIRED ditolak, recovery evidence lengkap, dan explicit approval untuk reopen.
- Static sanity check: braces seimbang pada adapter dan core; 22 check calls terdeteksi pada core test. Ini bukan parser/runtime validation.

### Source sync
- Adapter commit `17a518d5fdaec2147e8bc0869cbc170ebf89f9f6`: workflow `47107149475` SUCCESS; step `Push source to Apps Script` SUCCESS.
- Core commit `ef2e0696fa8d6bcddc1c711a2df240e88d1ee51a`: workflow `47107321431` SUCCESS; step `Push source to Apps Script` SUCCESS.
- Source sync bukan web-app deployment.

### Runtime test yang diminta
Setelah sync di atas, jalankan hanya dua fungsi test-only berikut dan kirim log:
1. `testMantulMaintenanceGateLeaseAdapter()` — target 62 tests, 0 failures.
2. `testMantulMaintenanceGateStateMachine()` — target 22 tests, 0 failures.

Jangan menjalankan `mantulGateCloseAdmission_()`, `mantulGateQuiesce_()`, `mantulGateMarkFailure_()`, `mantulGateOpen_()`, refresh/build/import/restore, atau operator transition apa pun pada production. Tidak ada runtime Apps Script, production spreadsheet/Script Properties/cache/trigger mutation, gate transition, atau web-app deployment yang dilakukan oleh assistant. Initialization marker baru akan tersimpan hanya jika gate state benar-benar ditulis melalui jalur runtime; source sync saja tidak menginisialisasi atau mengubah property production.


## 3 Desember 2026 — Runtime test-only fail-closed adapter dan state machine (84/84 PASS)

- Pengguna menjalankan `testMantulMaintenanceGateLeaseAdapter()` pukul 19:41:35: `ok:true`, `testOnly:true`, `tests:62`, `failures:[]`. Fake adapter tests tidak menguji real Apps Script ScriptLock concurrency atau endpoint integration.
- Pengguna menjalankan `testMantulMaintenanceGateStateMachine()` pukul 19:42:05: `ok:true`, `testOnly:true`, `tests:22`, `failures:[]`, `finalPhase:"OPEN"`. Pure state-machine test tidak menguji Apps Script locks, leases, endpoint integration, atau production.
- Total 84/84 assertions lulus. Ini memvalidasi regression fake adapter termasuk initialization marker dan pure state-machine guard conditions pada test harness. `finalPhase:"OPEN"` adalah akhir simulasi, bukan transisi gate production.
- Batas validasi: bukan real ScriptLock concurrency, lease lifecycle integration dengan Apps Script services, endpoint/RPC integration, maupun production rehearsal.
- Tidak ada operator transition production, refresh/build/import/restore, cleanup/reconciliation, spreadsheet/Script Properties/cache/trigger mutation, atau web-app deployment dilakukan oleh assistant. Gate production tetap belum diaktifkan; Page 1/P1_FACT tidak disentuh.
- Berikutnya sebelum aktivasi: mitigasi kasus state dan marker terhapus bersamaan, tetapkan model actor/otorisasi operator, lalu rancang integration test terisolasi. Jangan menguji close/quiesce/open di production.

## 3 Desember 2026 — Audit mitigasi kehilangan gate state + initialization marker

### Temuan source
- Audit ulang MaintenanceGateAdapter.gs mengonfirmasi mantulGateReadState_() membaca MANTUL_MAINTENANCE_GATE_STATE_V1 dan MANTUL_MAINTENANCE_GATE_INITIALIZED_V1 dari PropertiesService.getScriptProperties() yang sama.
- Karena keduanya berada pada store dan boundary administrasi yang sama, marker kedua bukan trust anchor independen. Jika keduanya terhapus bersamaan (misalnya seluruh Script Properties dihapus), fungsi saat ini menganggap instalasi first-use dan mengembalikan initial phase OPEN.
- mantulGateRuntimeDeps_() memang memakai Script Properties + ScriptLock; belum ada storage independen yang dapat dijadikan bukti bahwa gate pernah diinisialisasi.
- Ini bukan kerusakan yang terlihat pada snapshot runtime terakhir. Snapshot 19:30:35 menunjukkan gate OPEN, checkpoint/session/staging/pack kosong, dan tidak ada diagnostic error. Temuan ini adalah risiko desain untuk aktivasi mendatang.

### Keputusan desain
- Jangan menambah sentinel kedua di Script Properties, CacheService, atau storage yang berbagi lifecycle/otoritas yang sama; itu hanya memindahkan nama marker, bukan menghilangkan fail-open.
- Mitigasi paling sederhana dan fail-closed adalah menghapus implicit first-use OPEN: jika state tidak ada, baik marker ada maupun tidak, admission harus menolak dengan status MAINTENANCE_GATE_NOT_INITIALIZED (atau error spesifik yang setara).
- Gate harus dimulai melalui prosedur bootstrap eksplisit yang hanya dapat dijalankan operator tepercaya dari Apps Script editor, memeriksa bahwa state/marker/lease/session dan token import sumber tidak menunjukkan residu, lalu menulis state awal OPEN dan marker secara terkontrol. Bootstrap tidak boleh otomatis dipanggil oleh endpoint dashboard.
- Jangan menambahkan runtime initializer atau menjalankannya pada production sebelum model actor disepakati. Rancangan default yang paling aman adalah operator-only dari Apps Script editor, bukan UI/RPC; endpoint publik tidak diperlukan untuk fase pertama.
- Jika kelak dibutuhkan UI/RPC, autentikasi dan allowlist actor wajib diverifikasi di server. Boolean/phrase dari client saja bukan otorisasi. Audit trail harus mencatat actor, timestamp, tindakan, dan alasan tanpa token/payload sensitif.
- Kehilangan state dan marker setelah inisialisasi harus selalu berhenti fail-closed; pemulihan dilakukan melalui prosedur recovery eksplisit setelah audit, bukan kembali ke initial OPEN.

### Next implementation plan (source-only)
1. Ubah read-state agar ketiadaan state selalu fail-closed; tidak ada default OPEN implisit.
2. Tambahkan dependency-injected explicit initializer dan fake tests untuk first-use bootstrap, penolakan state/marker hilang, penolakan jika lease/session/import token residu ada, dan idempotency/collision.
3. Tahan runtime entrypoint initializer sampai kontrak actor/operator dan audit trail direview. Jangan mengubah Script Properties production atau menjalankan bootstrap.
4. Setelah fake tests lulus, lakukan review source dan workflow sync. Aktivasi/initialization production tetap memerlukan instruksi eksplisit terpisah dari pengguna.

Tidak ada source runtime change pada audit ini. Tidak ada Apps Script execution, Script Properties/cache/trigger/spreadsheet mutation, gate transition, refresh/build/import/restore/publish, atau web-app deployment. Page 1/P1_FACT tidak disentuh.

## 3 Desember 2026 — Implementasi fail-closed first-use (source-only; runtime test pending)

### Perubahan source
- Adapter commit `cf74148a3b03fea1f5f7df6b92e8133cf16c5679` mengubah `mantulGateReadState_()`: state kosong + marker kosong sekarang melempar `MAINTENANCE_GATE_NOT_INITIALIZED`, bukan initial OPEN. State ada tanpa marker melempar `MAINTENANCE_GATE_INITIALIZATION_MARKER_MISSING`; state hilang setelah marker tersimpan tetap `MAINTENANCE_GATE_STATE_MISSING`; marker invalid tetap fail-closed.
- Ditambahkan `mantulGateInitializeWithDeps_()` sebagai explicit first-use bootstrap dependency-injected. Helper mensyaratkan confirmation phrase internal, menolak state/marker yang sudah ada atau parsial, dan menolak residual lease, BUILD/import session, FULL/MONTHLY legacy import token, maupun begin-failure diagnostic sebelum menulis initial OPEN + marker.
- Helper bootstrap belum memiliki runtime wrapper dan tidak dipanggil endpoint dashboard. Ini disengaja: model actor/authorization operator masih harus direview. Tidak ada fungsi yang menginisialisasi gate production.
- Fake adapter test menambah 7 assertion bersih (target dinamis sekarang 69): uninitialized fail-closed, confirmation required, explicit initialization, repeat initialization denied, state tanpa marker denied, residual lease/session/import token ditolak, serta existing missing-state/invalid-marker protections tetap diuji. Fixture reset kini memakai explicit fake initialization, bukan implicit OPEN.
- Koreksi fixture residual blocker commit `27e1553986b7b757718805dbcbf4235430d14b72` memastikan lease/session/import token diuji pada store yang benar-benar belum initialized; bukan store yang sudah punya state.

### Static sanity
- `MaintenanceGateAdapter.gs` brace balance tekstual: depth 0, minimum depth 0.
- Teridentifikasi 69 pemanggilan assertion `check(...)` di fake adapter test. Ini hitungan source statis, bukan hasil runtime Apps Script.
- Belum ada Apps Script runtime test setelah perubahan ini. Jangan menganggap target 69 sudah PASS sampai pengguna menjalankan fungsi test-only.

### Batas dan langkah berikutnya
- Source workflow untuk commit adapter `27e1553986b7b757718805dbcbf4235430d14b72` masih perlu dipastikan selesai SUCCESS termasuk step `Push source to Apps Script`.
- Setelah sync terkonfirmasi, pengguna jalankan hanya `testMantulMaintenanceGateLeaseAdapter()` dengan target `tests:69`, `failures:[]`. Jangan menjalankan initializer, close/quiesce/open, refresh/build/import/restore, atau operator transition.
- Setelah test PASS, lanjutkan review actor/operator wrapper dan integration test terisolasi. Gate production belum diinisialisasi/diaktifkan; jangan deploy web app sampai prosedur bootstrap dan operator authorization selesai direview.
- Tidak ada Apps Script runtime, production Script Properties/cache/trigger/spreadsheet mutation, gate transition, refresh/build/import/restore/publish, atau web-app deployment oleh assistant. Page 1/P1_FACT tidak disentuh.

## 3 Desember 2026 — Koreksi fixture setelah runtime test 69 pertama

- User menjalankan `testMantulMaintenanceGateLeaseAdapter()` pukul 20:37:55 dan mendapat `MAINTENANCE_GATE_NOT_INITIALIZED` dari `mantulGateBeginBuildSessionWithDeps_()` pada bagian BUILD test (baris sekitar 1029). Ini berasal dari fixture test: beberapa skenario lama menghapus fake Script Properties langsung, lalu memanggil BUILD helper tanpa explicit re-initialization setelah first-use berubah fail-closed.
- Adapter commit `50a547be4e75f3cb76ca3da1c0c65195358ea72f` mengganti 9 raw fake-store resets di test scenarios menjadi `resetTestStore()`, yang membersihkan fake store lalu menjalankan dependency-injected explicit initializer. Satu raw clear tetap berada di helper `clearTestStore()` dan sengaja dipakai untuk menguji residual lease/session/import-token sebelum initialization.
- Static recheck setelah koreksi: 69 pemanggilan assertion `check(...)`; 26 pemanggilan reset helper; satu raw fake-store clear hanya di helper `clearTestStore()`; brace depth 0/minimum 0. Ini pemeriksaan tekstual, bukan parser/runtime validation.
- Runtime result sebelumnya adalah FAIL dan tidak dihitung sebagai 69 PASS. Tunggu source workflow commit koreksi selesai SUCCESS termasuk `Push source to Apps Script`, lalu user ulang hanya `testMantulMaintenanceGateLeaseAdapter()`; target tetap `tests:69`, `failures:[]`.
- Jangan menjalankan initializer production atau fungsi maintenance/build/import/restore. Tidak ada production property/cache/trigger/spreadsheet mutation atau web-app deployment. Page 1/P1_FACT tidak disentuh.

## 3 Desember 2026 — Runtime adapter 69/69 PASS dan rancangan kontrak operator

### Validasi sebelumnya
- Pengguna menjalankan `testMantulMaintenanceGateLeaseAdapter()` pukul 20:40:35: `ok:true`, `testOnly:true`, `tests:69`, `failures:[]`. Fake lease/import-session adapter suite lulus setelah koreksi fixture.
- Pesan test menegaskan bahwa suite ini tidak menguji real Apps Script ScriptLock concurrency atau endpoint integration.
- Sinkronisasi dokumen koreksi sebelumnya terkonfirmasi: handoff commit `87af106feec2a3062332f917ecb8957b55e80d18` workflow `47117950415` SUCCESS dan journal commit `c568f32838a6ca32a407fb527b513d7f1b82574c` workflow `47117971003` SUCCESS; keduanya termasuk step `Push source to Apps Script` SUCCESS.

### Audit identitas dan trust boundary
- Runtime adapter saat ini belum membaca identitas actor; `mantulGateRuntimeDeps_()` hanya memasok Script Properties, ScriptLock, clock, dan UUID. Belum ada pemanggilan `Session.getEffectiveUser().getEmail()`, allowlist operator, atau persistent audit writer.
- Model fase pertama dipilih sebagai operator-only dari Apps Script editor; tidak ada dashboard RPC/UI untuk maintenance control.
- Project editor adalah trust boundary utama karena editor dapat mengubah source dan Script Properties. Email allowlist yang diperiksa server-side hanya defense-in-depth, bukan penghalang terhadap project editor jahat/kompromi. Identitas kosong/tidak tersedia wajib ditolak; jangan fallback ke email dari request/client.
- Audit trail harus mencatat actor hasil observasi server, timestamp, action, reason, dan outcome. Jangan simpan token import, payload, backup data, atau secret. Audit write harus fail-closed sebelum state-changing operation. Apps Script Sheet/Properties yang dapat diedit oleh project editor bukan audit store immutable; sink production belum dipilih dan tidak boleh diklaim append-only/immutable sebelum desainnya terbukti.

### Source-only contract helper
- Adapter commit `b7289b355e8f623db8bd80d29f7d39811d35a1ae` menambahkan `mantulGateAuthorizeOperatorWithDeps_()` dan `testMantulMaintenanceGateOperatorAuthorization()`. Helper memvalidasi action allowlist, alasan 1–500 karakter, identitas email dari dependency server-side, allowlist email, dan audit sink. Jika identity/allowlist/audit sink tidak tersedia atau gagal, helper menolak.
- Audit event minimal hanya berisi `event`, `actor`, `action`, `reason`, `at`; helper tidak menerima actor dari request dan tidak menyalin token/payload. Audit ditulis sebelum mengembalikan otorisasi.
- Helper sengaja dependency-injected saja: belum dihubungkan ke `Session`, Script Properties, Sheet, Cloud Logging, editor entrypoint, gate transitions, atau endpoint. Belum ada runtime operator wrapper maupun persistent audit sink.
- Test-only suite baru memiliki 9 assertion fake dependency; hasil runtime masih PENDING. Static check setelah penambahan: 9 check calls, brace depth 0/min 0. Ini bukan parser/runtime validation.
- Commit koreksi separator log `550962040941f21668951008575f34ed7af37209` memperbaiki format newline logger pada test baru.

### Batas dan langkah berikutnya
1. Tunggu source workflow commit adapter dan dokumen selesai SUCCESS, termasuk step `Push source to Apps Script`.
2. Setelah sync, pengguna jalankan hanya `testMantulMaintenanceGateOperatorAuthorization()`; target `ok:true`, `tests:9`, `failures:[]`.
3. Jika lulus, lakukan review threat model untuk pilihan audit sink dan cara memperoleh effective-user identity pada eksekusi manual Apps Script. Identitas kosong harus fail-closed.
4. Jangan membuat runtime initializer/operator entrypoint atau menghubungkan helper ke gate transitions sebelum audit sink, actor allowlist administration, failure handling, dan bukti actor/outcome disepakati.
5. Tidak ada production gate initialization/transition, Script Properties/cache/trigger/spreadsheet mutation, refresh/build/import/restore/publish, atau web-app deployment. Page 1/P1_FACT tidak disentuh.


## 3 Desember 2026 — Retest operator authorization dan identitas runtime (probe read-only)

### Hasil test operator
- Pengguna menjalankan `testMantulMaintenanceGateOperatorAuthorization()` pukul 20:46:06: `ok:true`, `testOnly:true`, `tests:9`, `failures:[]`.
- Ini membuktikan fake dependency contract lulus: action allowlist, reason, actor allowlist, identitas kosong ditolak, audit sink failure ditolak, dan audit event minimal.
- Batas tegas: test ini tidak memanggil Session, tidak membuktikan effective-user identity, dan tidak menulis ke persistent audit sink.

### Temuan dokumentasi resmi Google
- `Session.getActiveUser().getEmail()` mengembalikan identitas pengguna saat ini bila kebijakan eksekusi mengizinkan; email dapat kosong pada konteks tertentu.
- `Session.getEffectiveUser().getEmail()` mengembalikan akun yang menjalankan script atas otoritasnya. Pada installable trigger, ini adalah pembuat trigger; dalam kebanyakan konteks lain biasanya sama dengan active user.
- Karena itu, model editor-only harus menguji kedua identitas pada eksekusi manual. Kebijakan kandidat: keduanya wajib tersedia dan sama; jika kosong/berbeda, tolak. Identitas aktif yang cocok allowlist menjadi actor; effective user dicatat sebagai pemeriksaan konsistensi, bukan fallback.
- Referensi: Google Apps Script Session class dan User class. Lihat https://developers.google.com/apps-script/reference/base/session dan https://developers.google.com/apps-script/reference/base/user.

### Audit sink — rekomendasi desain, belum diimplementasikan
- Rekomendasi utama: Google Cloud Logging API `entries.write` melalui `UrlFetchApp`, bukan Sheet/Script Properties dan bukan hanya `Logger.log` sebagai bukti write sukses.
- Endpoint API memberi respons HTTP yang dapat diperiksa sebelum state-changing operation diteruskan. Syaratnya: standard Google Cloud project, Cloud Logging API aktif, OAuth scope `https://www.googleapis.com/auth/logging.write` (serta `script.external_request` untuk UrlFetch), dan IAM `logging.logEntries.create` / role `roles/logging.logWriter` pada project tujuan.
- Rekomendasi pemisahan: project audit GCP terpisah dari project Apps Script, dikelola admin terpisah. Runtime hanya diberi hak Logs Writer; jangan beri Logging Admin. Batasi pembaca log. Ini mengurangi kemampuan project editor Apps Script mengubah atau menghapus bukti audit.
- Gunakan user-defined log bucket dengan retention yang dipilih setelah uji, dan pertimbangkan lock hanya setelah disetujui karena penguncian retention bucket irreversible. Lock melindungi konfigurasi/retention dan penghapusan bucket, tetapi jangan menyebut seluruh sistem tamper-proof: IAM admin dan konfigurasi routing tetap bagian threat model.
- `console.log`/Cloud Logging bawaan Apps Script bagus untuk observability, tetapi tidak dipilih sebagai satu-satunya audit gate karena desain membutuhkan konfirmasi write yang dapat diperiksa sebelum mutasi.
- Audit event perlu mencatat actor, timestamp, action, reason, outcome, request/correlation ID; jangan menyimpan token, payload import, isi backup, atau secret. Email actor adalah PII dan hanya boleh ada pada log yang aksesnya dibatasi.
- Referensi: Apps Script Logging, Cloud Logging entries.write, IAM Logging roles, dan log bucket retention/lock:
  https://developers.google.com/apps-script/guides/logging
  https://cloud.google.com/logging/docs/reference/v2/rest/v2/entries/write
  https://cloud.google.com/iam/docs/roles-permissions/logging
  https://cloud.google.com/logging/docs/buckets

### Perubahan source
- Adapter commit `1ed8e56dfa9a35099d72b1da2cdb5ec573cd7fcc` menambahkan `testMantulOperatorIdentityContextReadOnly_()`.
- Probe membaca `Session.getActiveUser().getEmail()` dan `Session.getEffectiveUser().getEmail()`, mengembalikan keduanya beserta indikator ketersediaan/kecocokan. Tidak menulis Script Properties, sheet, cache, trigger, gate state, atau audit sink.
- Nama berakhiran underscore agar tidak dapat dipanggil melalui `google.script.run`; jalankan manual dari Apps Script editor setelah source sync.
- Static sanity: probe ditemukan pada source; brace depth adapter 0/minimum 0. Ini bukan Apps Script runtime test.
- Workflow source commit belum muncul pada pemeriksaan awal; status Push source to Apps Script harus diperiksa sebelum pengguna menjalankan probe.

### Next aman
1. Pastikan workflow commit adapter dan dua dokumen selesai SUCCESS, khususnya step `Push source to Apps Script`.
2. Jalankan hanya `testMantulOperatorIdentityContextReadOnly_()` dari Apps Script editor. Kirim hasil JSON; jangan jalankan fungsi gate lainnya.
3. Setelah identitas editor terkonfirmasi, tentukan project GCP audit terpisah, admin pemilik, region/retention bucket, dan IAM minimum.
4. Buat dry-run/write test ke project audit TEST terlebih dahulu. Baru setelah response dan event terlihat di Logs Explorer, implementasikan sink production dan uji kegagalan sink. Jangan sambungkan ke gate transition sebelum itu.
5. Tidak ada production gate initialization/transition, spreadsheet/Script Properties/cache/trigger mutation, refresh/build/import/restore/publish, atau web-app deployment. Page 1/P1_FACT tetap di luar scope.


### Koreksi akses probe identitas operator — 3 Desember 2026
- Probe internal `testMantulOperatorIdentityContextReadOnly_()` memang ada di `MaintenanceGateAdapter.gs`, tetapi akhiran underscore membuatnya private/tidak muncul pada daftar fungsi yang dapat dijalankan editor. Instruksi sebelumnya agar pengguna menjalankannya langsung adalah keliru.
- Ditambahkan entrypoint editor `testMantulOperatorIdentityContextReadOnly()` tanpa underscore. Entry point memanggil probe private; nilai email lengkap hanya dicatat di Execution log, sedangkan return object disanitasi (availability flags, sameIdentity, status) agar pemanggilan tidak sengaja dari client tidak mengembalikan alamat email.
- Fungsi ini read-only: tidak mengubah gate, Script Properties, spreadsheet, cache, trigger, atau audit sink.
- Tunggu workflow source-push untuk commit perbaikan ini SUCCESS, khususnya step Push source to Apps Script, sebelum menjalankan fungsi baru.


### Hasil probe identitas runtime operator — 3 Desember 2026, 21:02:51
- Pengguna menjalankan entrypoint editor `testMantulOperatorIdentityContextReadOnly()`; hasil: `ok:true`, `testOnly:true`, `readOnly:true`, `activeUserEmail=reriolov4@gmail.com`, `effectiveUserEmail=reriolov4@gmail.com`, `sameIdentity:true`.
- Ini membuktikan kedua identitas tersedia dan cocok pada konteks eksekusi manual editor yang diuji. Ini belum membuktikan ketersediaan identitas pada trigger/web-app/eksekusi lain; kebijakan harus fail-closed bila salah satu kosong atau berbeda.
- Verifikasi workflow source commit `599432163554a4d206d57fff9ee9b0c096149ccd`: run `47121083608` SUCCESS dan step `Push source to Apps Script` SUCCESS. Handoff commit `d2b66be1932a731ca7362401e8a1246dbe321c15`: run `47121093313` SUCCESS; push step SUCCESS. Journal commit `b13bf18b06a8ef7c9cc401d7ab0dd395bedaa598`: run `47121102556` SUCCESS; push step SUCCESS.
- Kandidat kebijakan editor-only: server membaca ActiveUser dan EffectiveUser; keduanya wajib nonempty dan sama; actor = ActiveUser yang dinormalisasi dan harus cocok dengan allowlist server-side. Tidak ada actor dari client dan tidak ada fallback.
- Audit source terkini: `mantulGateRuntimeDeps_()` belum memasok Session identity, allowlist, audit writer, atau correlation ID. Helper `mantulGateAuthorizeOperatorWithDeps_()` masih dependency-injected dan belum tersambung ke runtime.
- Langkah berikutnya bukan mengaktifkan gate: tetapkan dan siapkan project Google Cloud audit TEST yang terpisah, API/scope/IAM minimum, log bucket/retention, lalu uji satu event non-sensitif dengan HTTP acknowledgement dan read-back di Logs Explorer. Baru setelah uji tersebut terbukti, rancang adapter runtime sink dan test kegagalannya. Jangan menghubungkan helper ke state transition sebelum itu.
- Tidak ada perubahan gate state, Script Properties, spreadsheet, cache, trigger, import/build/refresh/restore/publish, atau deployment. P1_FACT/Page 1 tetap tidak disentuh.

## 3 Desember 2026 — No-GCP operational audit ledger (source-only; runtime test pending)

### Keputusan setelah pengguna menyatakan tidak memiliki Google Cloud
- Tidak memaksa pembuatan project GCP atau Cloud Logging. Untuk tahap awal dipilih ledger Google Sheets terpisah sebagai **catatan operasional**, bukan audit keamanan yang immutable/tamper-proof.
- Batas trust harus dinyatakan jelas: project editor dapat mengubah source, Script Properties, dan spreadsheet ledger. Karena itu pendekatan ini hanya layak bila project editor adalah operator tepercaya; jangan menyebutnya append-only/immutable atau setara Cloud Logging terpisah.
- Gate production tetap belum diinisialisasi/diaktifkan. Tidak ada gate transition, close/quiesce/open, restore, refresh, build, import, atau publish yang dijalankan.

### Implementasi source pada MaintenanceGateAdapter.gs
- Commit f89748f134c82865d8f86a24b798744b067d0907: helper authorization menambahkan eventId unik dan outcome AUTHORIZED; menambahkan adapter ledger Sheets yang dependency-injected, runtime deps untuk ActiveUser/EffectiveUser + allowlist + ledger, serta fungsi setup/inspect/register operator.
- Commit 16d9177883df0558b6ebd6fb2476400ae9ad1245: menambahkan testMantulGateOperationalAuditLedgerWrite() sebagai satu event uji non-mutating dan memastikan inspector tidak menyatakan siap bila allowlist kosong.
- Nama Script Properties: MANTUL_MAINTENANCE_GATE_AUDIT_SPREADSHEET_ID_V1 dan MANTUL_MAINTENANCE_GATE_OPERATOR_ALLOWLIST_V1.
- initializeMantulGateOperationalAuditLedger() (belum dijalankan) membuat spreadsheet terpisah bernama MANTUL MAINTENANCE GATE OPERATIONAL AUDIT, tab AUDIT_LOG, header 7 kolom, lalu menyimpan ID ke Script Properties. Jika gagal setelah file dibuat, log menyebut ID file untuk inspeksi manual; jangan membuat file kedua sebelum memeriksa.
- registerCurrentMantulGateOperator() (belum dijalankan) mendaftarkan identitas editor saat ini ke allowlist hanya jika ActiveUser dan EffectiveUser tersedia serta sama. Identitas tidak pernah diterima dari payload/client.
- Append helper mengunci penambahan baris, memeriksa spreadsheet ID dan header, menulis event, flush, lalu membaca ulang seluruh row sebelum mengakui keberhasilan. Kegagalan lock/write/flush/read-back menolak otorisasi. Alasan disimpan sebagai JSON text agar teks yang diawali = tidak dieksekusi sebagai formula.
- Runtime authorization helper masih private dan **belum dihubungkan ke gate transition**. Tidak ada operator RPC/UI baru. Event saat ini mencatat OPERATOR_ACTION_AUTHORIZED, bukan bukti bahwa transisi/operasi setelahnya selesai.
- testMantulGateOperationalAuditSink() berisi 12 fake assertions; tidak mengakses spreadsheet sungguhan. testMantulGateOperationalAuditLedgerWrite() adalah uji runtime terpisah yang menulis satu baris TEST_ONLY ke ledger setelah ledger dan allowlist dikonfigurasi.

### Validasi yang masih wajib
1. Source sync telah terverifikasi: source commit f89748f134c82865d8f86a24b798744b067d0907 / Actions run 47125752869 (#1140) dan source commit 16d9177883df0558b6ebd6fb2476400ae9ad1245 / run 47125898871 (#1141) SUCCESS; handoff commit 5527fbfd71b46b1b275f1739575e27187e2eb877 / run 47126039697 (#1142) dan journal commit 516b608da8ff60939e791defceb769fd2776cbf0 / run 47126062756 (#1143) juga SUCCESS. Setiap job memuat step Push source to Apps Script SUCCESS.
2. Jalankan hanya tiga fake suites: testMantulMaintenanceGateLeaseAdapter() (target 69), testMantulMaintenanceGateOperatorAuthorization() (target 9), dan testMantulGateOperationalAuditSink() (target 12). Ketiganya harus ok:true dan failures:[].
3. Jangan jalankan setup ledger, registrasi allowlist, runtime audit write, initializer gate, atau fungsi transisi sebelum hasil fake tests ditinjau dan pengguna menyetujui pembuatan ledger operasional.
4. Setelah persetujuan terpisah, urutan setup adalah: initializeMantulGateOperationalAuditLedger() satu kali; registerCurrentMantulGateOperator(); inspectMantulGateOperationalAuditLedger(); kemudian testMantulGateOperationalAuditLedgerWrite() satu kali. Jangan ulangi initializer bila error setelah spreadsheet dibuat; inspeksi ID dari log dahulu.
5. Baru setelah runtime write/read-back lulus, rancang event outcome setelah operasi dan integrasi per-transition secara terpisah. Gate tetap belum boleh diaktifkan production.

### Batas keselamatan
- Source sync adalah clasp push --force, bukan Web App deployment.
- Tidak ada runtime Apps Script yang dijalankan assistant. Tidak ada Script Properties, spreadsheet, cache, trigger, gate state, production FACT/RAW/INDEX, P1_FACT, atau deployment yang dimodifikasi.
- Ledger Sheets hanya catatan operasional; project editor tetap dapat mengubahnya. Bila kelak dibutuhkan bukti audit tahan manipulasi oleh project editor, diperlukan sink eksternal dengan admin/IAM terpisah (misalnya Cloud Logging), yang belum tersedia saat ini.


## 3 Desember 2026 — Tiga fake test suite Maintenance Gate PASS (21:26–21:27)

### Hasil runtime yang dilaporkan pengguna
- testMantulMaintenanceGateLeaseAdapter() pukul 21:26:28: ok:true, testOnly:true, tests:69, failures:[]. Fake lease/import-session adapter tests lulus; pesan hasil menegaskan ini tidak menguji real Apps Script ScriptLock concurrency atau endpoint integration.
- testMantulMaintenanceGateOperatorAuthorization() pukul 21:26:56: ok:true, testOnly:true, tests:9, failures:[]. Fake authorization/audit contract lulus; runtime identity provider dan persistent sink tidak diuji oleh suite ini.
- testMantulGateOperationalAuditSink() pukul 21:27:48: ok:true, testOnly:true, tests:12, failures:[], trustLevel: OPERATIONAL_ONLY_NOT_IMMUTABLE. Fake ledger adapter lulus; tidak ada spreadsheet nyata, Script Properties, gate state, atau resource production yang disentuh.
- Kesimpulan: seluruh 3 suite, total 90 assertion/check, PASS sesuai target. Ini adalah fake/dependency-injected tests, bukan concurrency test nyata, bukan endpoint integration, dan bukan bukti runtime audit write/read-back ke Google Sheets.

### Status dan keputusan
- Belum ada ledger spreadsheet yang dibuat. Belum ada Script Properties yang diubah oleh setup ledger, belum ada allowlist operator yang didaftarkan, dan belum ada runtime audit event yang ditulis.
- Belum ada operator authorization helper yang dihubungkan ke CLOSE/QUIESCE/SNAPSHOT/RESTORE/VERIFY/OPEN atau gate transition lain.
- Langkah selanjutnya meminta persetujuan eksplisit pengguna untuk membuat satu spreadsheet ledger operasional terpisah dan menulis ID-nya ke Script Properties. Persetujuan tersebut bukan persetujuan untuk menginisialisasi/menjalankan production maintenance gate.
- Jika pengguna setuju, lakukan satu kali initializeMantulGateOperationalAuditLedger(), lalu periksa hasilnya sebelum melanjutkan. Registrasi operator dan runtime write test tetap tahap terpisah setelah setup berhasil. Jangan menjalankan ulang initializer bila hasilnya ambigu/gagal; periksa file yang mungkin sudah dibuat terlebih dahulu.
- Tetap dilarang mengaktifkan gate atau menjalankan fungsi transisi, close/quiesce/open, snapshot/restore, import/build/refresh/publish, deployment, atau operasi produksi tanpa desain integrasi dan otorisasi eksplisit berikutnya.


## 3 Desember 2026 — Operational audit ledger berhasil dibuat (21:38)

### Hasil runtime yang dilaporkan pengguna
- Pengguna menyetujui satu kali eksekusi `initializeMantulGateOperationalAuditLedger()` saja.
- Execution log pukul 21:38:16: `ok:true`, `configured:true`, `operationalOnly:true`, `immutable:false`.
- Spreadsheet: **MANTUL MAINTENANCE GATE OPERATIONAL AUDIT**; ID: `1j4KGoRtkpBZZUhK89sbxPxlcxu7VKK-zp5XhH7IHpJQ`; tab: `AUDIT_LOG`.
- Fungsi melaporkan header terverifikasi dan ID berhasil disimpan serta dibaca kembali dari Script Properties.
- Ini adalah ledger operasional Google Sheets, bukan immutable/tamper-proof audit log. Project editor masih dapat mengubah Script Properties, source, dan spreadsheet.

### Batas perubahan dan status
- Satu spreadsheet audit terpisah telah dibuat; Script Property `MANTUL_MAINTENANCE_GATE_AUDIT_SPREADSHEET_ID_V1` telah diisi oleh fungsi setup.
- Belum ada operator yang didaftarkan ke allowlist.
- Belum ada event audit, termasuk TEST_ONLY, yang ditulis.
- Belum ada gate state/phase/lease/session yang diubah. Tidak ada CLOSE/QUIESCE/SNAPSHOT/RESTORE/VERIFY/OPEN, import/build/refresh/publish, production RAW/FACT/INDEX, P1_FACT, atau deployment yang dijalankan.

### Langkah berikutnya
1. Jalankan `inspectMantulGateOperationalAuditLedger()` terlebih dahulu. Fungsi ini read-only; periksa `ok:true`, `configured:true`, `schemaValid:true`, `allowlistValid:true`, dan `operatorCount>0` setelah tahap registrasi dilakukan. Sebelum registrasi, `operatorCount` memang masih 0 sehingga `ok` dapat false.
2. Registrasi operator melalui `registerCurrentMantulGateOperator()` adalah perubahan Script Properties yang terpisah; minta persetujuan eksplisit pengguna sebelum menjalankannya.
3. Setelah registrasi, jalankan inspeksi read-only lagi. Hanya bila schema valid dan allowlist terisi, minta persetujuan terpisah untuk `testMantulGateOperationalAuditLedgerWrite()`, yang menulis satu event bertanda TEST_ONLY.
4. Jangan menghubungkan helper authorization ke gate transition sebelum rancangan event sukses/gagal setelah operasi, integrasi, dan pengujian dibahas serta disetujui. Gate tetap belum diaktifkan di production.



## 3 Desember 2026 — Operator Maintenance Gate berhasil diregistrasikan (21:49)

### Hasil runtime yang dilaporkan pengguna
- Setelah inspeksi read-only pukul 21:46:06 menunjukkan `schemaValid:true`, `allowlistValid:false`, `operatorCount:0`, dan `auditRows:0`, pengguna secara eksplisit menyetujui registrasi satu operator.
- Pengguna menjalankan `registerCurrentMantulGateOperator()` pada pukul 21:49:03.
- Hasil: `ok:true`, `registered:true`, `operatorCount:1`, `identityMatched:true`.
- Artinya identitas ActiveUser dan EffectiveUser cocok dan satu operator berhasil masuk allowlist. Log yang dilaporkan tidak menunjukkan email; identitas yang diuji sebelumnya pada editor adalah `reriolov4@gmail.com`.

### Batas perubahan dan status
- Registrasi mengubah konfigurasi Script Properties allowlist; tidak menulis baris audit dan tidak mengubah gate state/phase/lease/session.
- Belum ada event TEST_ONLY atau event operasional lain yang ditulis ke ledger.
- Tidak ada operasi production RAW/FACT/INDEX, P1_FACT, import/build/refresh/publish, restore, atau deployment.
- Ledger tetap berstatus operasional saja: `OPERATIONAL_ONLY_NOT_IMMUTABLE`; project editor dapat mengubah source, Script Properties, dan spreadsheet.

### Langkah berikutnya
1. Jalankan `inspectMantulGateOperationalAuditLedger()` sekali lagi (read-only). Harapan: `ok:true`, `configured:true`, `schemaValid:true`, `allowlistValid:true`, `operatorCount:1`, dan `auditRows:0`.
2. Tinjau hasil inspeksi. Hanya setelah itu minta persetujuan terpisah untuk `testMantulGateOperationalAuditLedgerWrite()`, yang menulis tepat satu baris bertanda TEST_ONLY dan tidak menjalankan transisi gate.
3. Setelah uji write/read-back berhasil, evaluasi desain integrasi audit per aksi dan pencatatan outcome sebelum/sesudah operasi. Jangan menghubungkan authorization helper ke transisi atau mengaktifkan production gate pada tahap ini.


## 3 Desember 2026 — Operational audit ledger inspection PASS setelah registrasi operator (21:57)

### Hasil runtime yang dilaporkan pengguna
- Pengguna menjalankan `inspectMantulGateOperationalAuditLedger()` pukul 21:57:36.
- Hasil: `ok:true`, `readOnly:true`, `configured:true`, `schemaValid:true`, `allowlistValid:true`, `operatorCount:1`, `auditRows:0`, `trustLevel:OPERATIONAL_ONLY_NOT_IMMUTABLE`.
- Artinya konfigurasi ledger dan schema valid, satu operator telah terdaftar, dan belum ada event audit yang ditulis. Inspeksi tidak mengubah konfigurasi atau ledger.

### Status saat jeda
- Rangkaian setup ledger selesai: spreadsheet terpisah dibuat, operator terdaftar, dan inspeksi read-only mengonfirmasi kesiapan konfigurasi.
- Belum ada event `TEST_ONLY`; `auditRows:0` adalah kondisi yang diharapkan sebelum uji write.
- Belum ada transisi Maintenance Gate, initialization gate production, CLOSE/QUIESCE/SNAPSHOT/RESTORE/VERIFY/OPEN, atau integrasi authorization helper ke transisi.
- Tidak ada perubahan RAW/FACT/INDEX produksi, P1_FACT, cache, trigger, import/build/refresh/publish, atau web-app deployment.
- Ledger tetap catatan operasional, bukan immutable/tamper-proof; project editor tetap dapat mengubah source, Script Properties, dan spreadsheet.

### Langkah berikutnya (belum dijalankan)
1. Setelah pengguna siap dan memberi persetujuan terpisah, jalankan `testMantulGateOperationalAuditLedgerWrite()` tepat satu kali. Fungsi ini menulis satu baris bertanda `TEST_ONLY` ke ledger dan memverifikasi read-back; tidak menjalankan gate transition atau menyentuh data produksi.
2. Periksa hasil `ok:true`, event/test marker, dan bukti read-back. Jika hasil ambigu/gagal, jangan mengulang write sebelum memeriksa ledger untuk kemungkinan baris sudah tertulis.
3. Setelah runtime write/read-back PASS, lakukan audit desain event lifecycle (authorized/started/succeeded/failed) dan integrasi per transition secara terpisah. Jangan menghubungkan helper authorization atau mengaktifkan Maintenance Gate production tanpa review desain dan persetujuan eksplisit.

### Catatan source sync
- Tidak ada perubahan source runtime pada langkah inspeksi ini. Source commit sebelumnya tetap menjadi baseline; pembaruan bagian ini hanya mendokumentasikan hasil runtime dan handoff berikutnya.


## 3 Desember 2026 — Runtime write/read-back operational audit ledger PASS (22:13)

### Hasil runtime yang dilaporkan pengguna
- Pengguna menjalankan `testMantulGateOperationalAuditLedgerWrite()` pada pukul 22:13:05.
- Hasil: `ok:true`, `testOnly:true`, `writePerformed:true`, `gateStateTouched:false`, `productionSpreadsheetTouched:false`, `auditRow:2`, `eventId:49832420-caee-452d-a80a-0deb99881db0`, `trustLevel:OPERATIONAL_ONLY_NOT_IMMUTABLE`.
- Satu event TEST_ONLY berhasil ditulis ke tab `AUDIT_LOG`, kemudian dibaca kembali/terverifikasi oleh fungsi. Baris 1 adalah header; event uji berada di baris 2.
- Ini merupakan runtime write/read-back terhadap Google Sheets ledger sungguhan, melampaui fake sink tests. Tetap bukan bukti ledger immutable/tamper-proof, bukan uji konkurensi ScriptLock nyata, dan bukan integrasi endpoint/transisi gate.

### Kesimpulan dan batas perubahan
- Ledger setup, operator allowlist, inspeksi schema, dan satu runtime write/read-back test kini berhasil. Fake tests sebelumnya juga lulus: adapter 69/69, operator authorization 9/9, operational audit sink 12/12 (90 total).
- Event TEST_ONLY tidak menyentuh gate state/phase/lease/session maupun spreadsheet produksi. `productionSpreadsheetTouched:false` dan `gateStateTouched:false` dikembalikan oleh fungsi.
- Ledger tetap `OPERATIONAL_ONLY_NOT_IMMUTABLE`; project editor yang sama masih dapat mengubah source, Script Properties, dan spreadsheet ledger. Jangan menyebutnya audit log immutable, tamper-proof, atau append-only secara keamanan.
- Runtime authorization helper masih belum boleh dianggap terintegrasi ke gate transition. Belum ada CLOSE/QUIESCE/SNAPSHOT/RESTORE/VERIFY/OPEN, import/build/refresh/publish, perubahan RAW/FACT/INDEX, P1_FACT, atau web-app deployment yang dilakukan.

### Langkah berikutnya
1. Lakukan review statis terfokus terhadap lifecycle audit: bedakan event `AUTHORIZED` dari hasil operasi (`SUCCEEDED`/`FAILED`), pastikan kegagalan audit menolak tindakan sebelum mutasi, dan rancang correlation/event ID untuk menghubungkan intent, start, completion, serta failure.
2. Audit setiap entrypoint operator dan semua jalur mutasi agar tidak ada bypass langsung; status/read-only harus dipisahkan dari aksi yang mengubah gate. Identitas ActiveUser dan EffectiveUser tetap wajib tersedia dan sama pada konteks editor yang didukung.
3. Tambahkan fake tests untuk urutan audit-before-mutation, penolakan ketika audit gagal, outcome setelah aksi, idempotensi/retry, serta sanitasi data. Setelah itu baru uji integrasi non-production yang terisolasi.
4. Jangan jalankan fungsi transisi atau mengaktifkan Maintenance Gate production sampai desain lifecycle, bypass audit, endpoint exposure, dan prosedur rollback ditinjau serta pengguna memberi otorisasi eksplisit.

### Konfirmasi keselamatan
- Uji pukul 22:13 hanya menulis satu baris TEST_ONLY ke ledger terpisah. Tidak ada perubahan gate state atau spreadsheet produksi. Tidak ada build/refresh/import/restore/publish/deployment.
- Source/documentation sync berikutnya tetap harus diverifikasi melalui GitHub Actions, termasuk step `Push source to Apps Script`; sinkronisasi source bukan web-app deployment.

## 3 Desember 2026 — Static audit map dan fake operator-action lifecycle helper

### Static audit map (source review)
- `mantulGateWriteState_()` dipanggil oleh: `mantulGateInitializeWithDeps_()` (bootstrap), `mantulGateFailImportBeginWithDeps_()` (otomatis saat protokol begin import gagal/uncertain), `mantulGateCloseWithDeps_()`, `mantulGateQuiesceWithDeps_()`, `mantulGateMarkFailureWithDeps_()`, dan `mantulGateOpenWithDeps_()`. Ada juga pemanggilan langsung dalam fake test recovery path.
- Wrapper runtime privat `mantulGateCloseAdmission_()`, `mantulGateQuiesce_()`, `mantulGateMarkFailure_()`, dan `mantulGateOpen_()` hanya meneruskan ke mutator; belum memanggil operator authorization/audit. `mantulGateStatus_()` adalah read-only dan dipakai oleh `auditMantulBuildRecoverySnapshotReadOnly()` di `Code.gs`.
- Tidak ditemukan public operator RPC/UI yang memanggil wrapper transisi tersebut, dan tidak ditemukan caller lain untuk wrapper transisi privat. Karena itu belum ada jalur operator production yang sengaja diaktifkan; jangan menganggap helper privat sudah menjadi kontrol akses.
- Import RPC FULL/MONTHLY di `DataService.gs` memang sudah memakai admission lease/session wrappers (`mantulGateRunImportBegin_()` dan continuation). Jalur itu adalah proteksi lifecycle import, bukan operator authorization. `mantulGateFailImportBeginWithDeps_()` dapat menutup gate dan memindahkannya ke `RECOVERY_REQUIRED` secara otomatis saat begin import gagal/uncertain; ini adalah system fail-closed path dan perlu audit event bertipe SYSTEM terpisah, bukan dipaksa memakai identitas editor manusia.
- `mantulGateInitializeWithDeps_()` masih dependency-injected helper dan dipakai oleh fake tests; belum ada public production initializer. `mantulGateAuthorizeOperator_()` runtime helper juga belum dipanggil oleh wrapper transisi.

### Source change: dependency-injected lifecycle helper
- Commit source: `e5db1b3918cfec5d61a641b62e9412dca89328f1`.
- `mantulGateAuthorizeOperatorWithDeps_()` kini mengembalikan `eventId` lifecycle selain actor/action/audited.
- Ditambahkan `mantulGateExecuteOperatorActionWithDeps_(deps, request, operation)`, dependency-injected dan belum terhubung ke runtime transition wrapper.
- Urutan yang diwajibkan: `OPERATOR_ACTION_AUTHORIZED` ditulis dan diverifikasi; `OPERATOR_ACTION_STARTED` ditulis dan diverifikasi; baru callback operasi dijalankan; kemudian event terminal `OPERATOR_ACTION_SUCCEEDED` atau `OPERATOR_ACTION_FAILED` ditulis dan diverifikasi.
- Satu `EVENT_ID` yang sama dipakai untuk menghubungkan baris AUTHORIZED/STARTED/terminal pada satu action lifecycle. Schema ledger 7 kolom tidak diubah.
- Jika audit AUTHORIZED atau STARTED gagal, callback mutasi tidak dijalankan. Jika callback melempar error dan event FAILED berhasil dicatat, error asli diteruskan dengan metadata bahwa outcome sudah diaudit. Pesan exception mentah tidak disimpan ke ledger.
- Jika hasil callback eksplisit `ok:false`, dicatat sebagai FAILED/OPERATION_REJECTED. Jika penulisan outcome sukses/gagal tidak dapat diverifikasi setelah callback berjalan, helper melempar error khusus dengan flag `operationCompleted` atau `operationMayHaveMutated`; ini penting agar operator tidak mengulang operasi secara buta.
- Ditambahkan `testMantulMaintenanceGateOperatorExecutionLifecycle()` dengan 10 fake assertions untuk urutan audit, korelasi event ID, fail-closed sebelum mutasi, outcome gagal, sanitasi exception, dan kondisi audit outcome gagal.

### Batas dan status verifikasi
- Source commit di atas sudah dibuat. Pemeriksaan statis awal: tidak ada nama fungsi duplikat; brace/paren/bracket balance masing-masing 0; helper lifecycle hanya dipanggil oleh definisinya dan fake test (belum ada runtime integration).
- Fake lifecycle test baru **belum dijalankan oleh pengguna**. Langkah berikutnya setelah workflow source sync SUCCESS adalah pengguna menjalankan `testMantulMaintenanceGateOperatorExecutionLifecycle()` satu kali dan mengirim log.
- Helper ini belum membungkus CLOSE/QUIESCE/MARK_FAILURE/OPEN; belum mengubah state machine, runtime deps, public RPC, UI, atau import wrappers. Tidak ada transisi gate atau operasi produksi dijalankan oleh source edit ini.
- Google Sheets audit ledger tetap `OPERATIONAL_ONLY_NOT_IMMUTABLE`, bukan immutable/tamper-proof. Write/read-back sebelumnya PASS pada event TEST_ONLY di row 2.

### Langkah berikutnya
1. Verifikasi workflow commit source dan step `Push source to Apps Script` harus SUCCESS.
2. Jalankan fake lifecycle test 10 checks; jika gagal, jangan integrasikan.
3. Setelah PASS, rancang adapter terpisah untuk system fail-closed events dan lakukan review apakah lifecycle operator perlu memaksa `OPEN` approval tambahan selain alasan + allowlist.
4. Setelah itu baru rencanakan integrasi wrapper transisi satu per satu, dengan fake tests untuk memastikan tidak ada mutasi sebelum audit. Tidak ada production gate initialization/transition sampai pengguna memberi otorisasi eksplisit.

### Safety boundary
- Tidak ada gate state/phase/lease/session yang disentuh, tidak ada production spreadsheet, RAW/FACT/INDEX, P1_FACT, cache, trigger, import/build/refresh/publish, restore, atau deployment yang dijalankan pada langkah source edit ini.
- `DataService.gs` import wrappers tetap memakai admission leases/sessions seperti sebelumnya; tidak ada perubahan pada kontrak token atau payload import.

## 3 Desember 2026 — Fake operator-action execution lifecycle PASS (22:20:30)

- Pengguna menjalankan `testMantulMaintenanceGateOperatorExecutionLifecycle()` pukul 22:20:30.
- Hasil: `ok:true`, `testOnly:true`, `tests:10`, `failures:[]`, `runtimeIntegrated:false`.
- Seluruh 10 fake checks lulus: audit AUTHORIZED/STARTED sebelum callback, korelasi satu eventId, fail-closed bila audit awal gagal, pencatatan FAILED dan sanitasi exception, penanganan callback `ok:false`, serta penandaan operasi yang sudah/kemungkinan sudah termutasi bila audit terminal gagal.
- Pesan runtime menegaskan tidak ada transisi gate atau resource produksi yang diakses. Helper tetap dependency-injected dan belum dihubungkan ke wrapper runtime CLOSE/QUIESCE/MARK_FAILURE/OPEN atau endpoint operator.
- Workflow dokumentasi sebelumnya telah selesai: Handoff run `47136849229` dan Journal run `47136863871`, keduanya job `push` SUCCESS dan step `Push source to Apps Script` SUCCESS. Source lifecycle helper commit `e5db1b3918cfec5d61a641b62e9412dca89328f1` juga sudah tersinkron melalui run `47136692245`.
- Batas validasi: fake/dependency-injected tests, bukan real ScriptLock concurrency, bukan endpoint integration, dan bukan production gate transition. Ledger tetap `OPERATIONAL_ONLY_NOT_IMMUTABLE`.

### Next
1. Rancang dan uji audit event SYSTEM tersendiri untuk jalur otomatis fail-closed pada import begin yang gagal/uncertain; jangan memakai identitas operator manusia untuk event otomatis.
2. Review kebutuhan approval khusus untuk aksi OPEN, lalu petakan semua transition wrapper dan jalur mutasi/bypass.
3. Integrasi runtime dilakukan satu per satu hanya setelah desain SYSTEM audit, OPEN approval, dan test matrix disepakati. Gate production tetap tidak diinisialisasi/diaktifkan dan tidak ada endpoint operator yang diekspos.


## 3 Desember 2026 — Desain dan fake implementation SYSTEM fail-closed audit

### Keputusan desain
- Jalur otomatis `mantulGateFailImportBeginWithDeps_()` berbeda dari aksi operator manusia. Jalur ini dipicu ketika hasil begin import tidak dapat dipastikan (misalnya token sumber mungkin sudah terbentuk tetapi mirror session gagal didaftarkan).
- Prioritas keselamatan adalah tetap menjalankan transisi fail-closed menuju `RECOVERY_REQUIRED`. Karena itu kegagalan audit STARTED/outcome **tidak boleh membatalkan** callback fail-closed; hal tersebut berbeda dari aksi operator biasa yang wajib berhenti jika audit awal gagal.
- Audit SYSTEM dilakukan secara best-effort sebelum dan sesudah callback transisi. Callback mutasi tetap harus mengambil gate lock-nya sendiri; helper audit tidak menahan gate lock saat membuka/menulis ledger. Urutan sequential ini menghindari nested ScriptLock antara ledger dan gate.
- Event lifecycle: `SYSTEM_FAIL_CLOSED_STARTED`, lalu `SYSTEM_FAIL_CLOSED_SUCCEEDED` atau `SYSTEM_FAIL_CLOSED_FAILED`, memakai satu `EVENT_ID`. Action dibatasi pada `IMPORT_BEGIN_FULL` dan `IMPORT_BEGIN_MONTHLY`.
- Identitas actor adalah literal `SYSTEM`, bukan email ActiveUser/EffectiveUser dan bukan akun owner. Karena schema ledger yang sudah dipakai memiliki kolom `ACTOR_EMAIL`, sentinel literal `SYSTEM` disimpan di kolom tersebut hanya untuk event berawalan `SYSTEM_`; event operator tetap wajib email valid. Ini kompatibilitas schema tanpa migrasi, tetapi label kolom tetap kurang ideal dan harus dipahami saat membaca ledger.
- Reason yang ditulis adalah kode tetap yang di-allowlist, bukan pesan exception atau reason mentah. Tidak ada token import, lease ID, atau data bisnis yang dimasukkan ke event SYSTEM.
- Jika ID event tidak tersedia atau audit gagal, transisi fail-closed tetap dijalankan; hasil helper membawa flag audit untuk diagnosis. Bila transisi gagal, error asli diteruskan dan hasil audit dilampirkan sebagai metadata. Operator tidak boleh mengulang transisi secara buta bila status mutasi tidak pasti.

### Source change
- Source commit terbaru: `1778a1fc4ec8dd345cc72e29f2fd56f98779ad63` (mencakup helper SYSTEM dan koreksi log/test sebelumnya).
- `mantulGateAppendOperationalAuditWithDeps_()` menerima sentinel actor `SYSTEM` hanya untuk event `SYSTEM_*`; sentinel ditolak untuk event operator.
- Ditambahkan dependency-injected `mantulGateExecuteSystemFailClosedWithDeps_()` dan public test-only `testMantulGateSystemFailClosedLifecycle()`.
- Fake lifecycle test memeriksa correlation ID, STARTED/outcome, audit STARTED gagal tetapi callback tetap berjalan, audit terminal gagal tetapi transisi tidak dibatalkan, exception diteruskan tanpa menyimpan pesan mentah, penolakan hasil, ID generation gagal, tipe import tidak dikenal, callback wajib, dan audit tidak dipanggil di dalam callback transisi.
- Fake sink suite `testMantulGateOperationalAuditSink()` bertambah dari 12 menjadi 14 checks untuk menerima sentinel SYSTEM pada event SYSTEM dan menolak spoof SYSTEM pada event operator.
- Pemeriksaan statis: brace/paren/bracket balance 0; tidak ada nama fungsi duplikat; helper SYSTEM hanya direferensikan oleh definisi dan fake tests. Belum ada runtime integration/call site dari import flow.

### Batas dan validasi
- Belum mengganti call site dalam `mantulGateRunImportBeginWithDeps_()`; belum ada audit SYSTEM runtime yang ditulis ke ledger. Source hanya menambah adapter/helper dan fake tests.
- Belum ada perubahan gate state, Script Properties, ledger Sheets, import token/session, production spreadsheet, RAW/FACT/INDEX, P1_FACT, cache, trigger, build, refresh, restore, publish, atau deployment.
- Ledger tetap `OPERATIONAL_ONLY_NOT_IMMUTABLE`; sentinel SYSTEM tidak membuatnya immutable/tamper-proof.
- Fake tests belum dijalankan pengguna. Setelah source sync PASS, jalankan `testMantulGateOperationalAuditSink()` (target 14) dan `testMantulGateSystemFailClosedLifecycle()` (target 11). Jangan jalankan import atau gate transition.

### Next
1. Verifikasi workflow source dan step `Push source to Apps Script` SUCCESS.
2. Jalankan dua fake tests di atas dan kirim log.
3. Jika PASS, audit kembali seluruh call site fail-import dan tentukan cara integrasi yang mempertahankan prioritas fail-closed meski audit gagal. Integrasi runtime harus tetap satu perubahan terisolasi, lalu fake test regression.
4. Setelah itu review approval khusus `OPEN`; belum ada operator transition wrapper atau endpoint yang boleh diekspos.


## 3 Desember 2026 — SYSTEM fail-closed lifecycle PASS dan integrasi call-site import-begin

### Runtime fake tests yang dilaporkan pengguna
- Pukul 23:05:23: `testMantulGateOperationalAuditSink()` — `ok:true`, `testOnly:true`, 14 checks, `failures:[]`, trust `OPERATIONAL_ONLY_NOT_IMMUTABLE`.
- Pukul 23:06:50 dan 23:08:30: `testMantulMaintenanceGateOperatorExecutionLifecycle()` — masing-masing 10 checks, `failures:[]`, `runtimeIntegrated:false`. Ini adalah dua eksekusi atas suite operator lifecycle yang sama, bukan SYSTEM suite.
- Pukul 23:10:39: `testMantulGateSystemFailClosedLifecycle()` — `ok:true`, `testOnly:true`, 11 checks, `failures:[]`, `runtimeIntegrated:false`. Log menyatakan tidak ada gate transition atau resource produksi yang diakses.
- Bersama hasil sink 14/14 dan operator lifecycle 10/10, seluruh tiga suite prasyarat SYSTEM telah lulus (35/35 assertions).

### Integrasi source terisolasi
- Commit source: `15bc983432dfca4b1b8173c6500c94ffeeb0b0b6` — `Integrate SYSTEM fail-closed audit into import begin recovery`.
- Runtime dependency adapter `mantulGateRuntimeDeps_()` kini menyediakan `appendAudit` ke operational ledger.
- Empat cabang recovery di `mantulGateRunImportBeginWithDeps_()` kini membungkus pemanggilan `mantulGateFailImportBeginWithDeps_()` dengan `mantulGateExecuteSystemFailClosedWithDeps_()`: source-session precheck unreadable, source begin throw dengan state/token tidak pasti, source begin tidak mengembalikan token, dan kegagalan registrasi mirror session.
- Callback transisi tetap menjalankan helper fail-closed yang mengambil gate lock-nya sendiri. Penulisan audit ledger berlangsung sebelum/sesudah callback, tidak di dalam critical section gate. Bila audit STARTED/outcome gagal atau event ID tidak tersedia, callback fail-closed tetap berjalan. Bila callback transisi gagal, error asli tetap diteruskan dengan metadata audit.
- Reason audit adalah kode tetap yang di-allowlist; event tidak memuat token, lease ID, pesan exception, atau data bisnis. Kolom ledger `ACTOR_EMAIL` memakai sentinel `SYSTEM` hanya untuk event `SYSTEM_*` sesuai keputusan kompatibilitas schema.
- Fake adapter fixture kini memiliki sink audit in-memory. Satu assertion tambahan memverifikasi bahwa jalur registration-failure menghasilkan dua event SYSTEM berurutan, correlation ID sama, actor `SYSTEM`, dan reason tetap. Target `testMantulMaintenanceGateLeaseAdapter()` menjadi 70 checks.

### Pemeriksaan dan batas
- Audit statis menemukan empat call site fail-closed di import-begin; keempatnya kini diarahkan melalui helper SYSTEM. Definisi low-level `mantulGateFailImportBeginWithDeps_()` tetap tersedia dan tidak dipanggil langsung oleh jalur begin di luar callback pembungkus.
- Source update telah dibuat pada branch `perf/page2-single-pass`. Pada saat catatan ini ditulis, workflow source sync untuk commit `15bc983...` belum terkonfirmasi oleh pemeriksaan workflow; jangan menganggap Apps Script sudah tersinkron sebelum run dan step `Push source to Apps Script` berstatus SUCCESS.
- Belum ada import dijalankan. Belum ada transisi gate produksi, perubahan Script Properties, ledger write dari jalur SYSTEM, spreadsheet produksi, RAW/FACT/INDEX, P1_FACT, cache, trigger, build, refresh, restore, publish, atau web-app deployment.
- Ledger tetap `OPERATIONAL_ONLY_NOT_IMMUTABLE`, bukan immutable/tamper-proof. Fake tests tidak membuktikan konkurensi ScriptLock nyata atau integrasi end-to-end Apps Script.

### Langkah validasi berikutnya
1. Pastikan workflow commit source `15bc983...` selesai SUCCESS dan step `Push source to Apps Script` juga SUCCESS.
2. Setelah sync terkonfirmasi, jalankan `testMantulMaintenanceGateLeaseAdapter()` (target 70), `testMantulGateOperationalAuditSink()` (target 14), dan `testMantulGateSystemFailClosedLifecycle()` (target 11). Ketiganya test-only; jangan jalankan import atau gate transition.
3. Jika seluruh regression tests PASS, lakukan audit desain khusus approval `OPEN` dan pemetaan seluruh wrapper transition. Jangan mengaktifkan gate atau mengekspos endpoint operator pada tahap ini.


## 3 Desember 2026 — Regression 95/95 PASS dan review statis otorisasi OPEN

### Regression setelah integrasi SYSTEM fail-closed
- Pengguna menjalankan `testMantulMaintenanceGateLeaseAdapter()` pukul 23:17:42: `ok:true`, `testOnly:true`, `tests:70`, `failures:[]`.
- Hasil yang sudah dilaporkan untuk integrasi yang sama:
  - `testMantulGateOperationalAuditSink()`: 14/14 PASS.
  - `testMantulGateSystemFailClosedLifecycle()`: 11/11 PASS.
- Total regression pasca-integrasi SYSTEM: **95/95 PASS**. Ketiganya fake/test-only; bukan bukti real ScriptLock concurrency, bukan end-to-end endpoint test, dan tidak menjalankan import atau gate transition. Operator execution lifecycle 10/10 merupakan suite prasyarat sebelumnya dan tidak dihitung ke subtotal 95.

### Source review yang dilakukan (read-only)
Branch: `perf/page2-single-pass`.

File yang ditinjau: `HANDOFF_MANTUL.md`, `JURNAL_PEKERJAAN_MANTUL.md`, `MaintenanceGateAdapter.gs`, `MaintenanceGateCore.gs`, `Code.gs`, `DataService.gs`, `Page2Service.gs`, `Page3Service.gs`, dan `Page4Service.gs`.

Pemetaan transisi:
- Core state machine mengenal `CLOSE`, `QUIESCE`, `SNAPSHOT_VERIFIED`, `RESTORE_START`, `VERIFY_START`, `VERIFY_PASS`, `RECOVERY_VERIFIED`, `OPEN`, dan `FAIL`.
- Adapter runtime saat ini mempunyai mutator dependency-injected `mantulGateInitializeWithDeps_`, `mantulGateCloseWithDeps_`, `mantulGateQuiesceWithDeps_`, `mantulGateMarkFailureWithDeps_`, dan `mantulGateOpenWithDeps_`. Belum ditemukan runtime mutator adapter untuk transisi snapshot/restore/verify/recovery.
- Wrapper privat `mantulGateCloseAdmission_`, `mantulGateQuiesce_`, `mantulGateMarkFailure_`, dan `mantulGateOpen_` langsung meneruskan ke mutator. Wrapper tersebut belum memakai `mantulGateExecuteOperatorActionWithDeps_` dan belum punya runtime operator authorization/audit lifecycle.
- `mantulGateOpen_(explicitApproval)` hanya meneruskan boolean ke core. Boolean true bukan bukti identitas atau persetujuan operator. Core memang membatasi OPEN pada fase `READY_TO_OPEN` dan meminta `explicitApproval:true`, tetapi lapisan adapter belum memverifikasi actor, allowlist, audit intent/start, atau approval yang terikat pada permintaan.
- `mantulGateInitializeWithDeps_` juga menulis state awal `OPEN`; bootstrap harus diperlakukan sebagai aksi yang mengubah gate dan memerlukan kontrol operator/audit sebelum runtime exposure.
- `STATUS` masih tercantum dalam `MANTUL_GATE_OPERATOR_ACTIONS_`; status sebaiknya dipisahkan sebagai read-only, bukan diproses sebagai lifecycle mutasi.
- `mantulGateExecuteOperatorActionWithDeps_` tetap dependency-injected dan belum terhubung ke runtime. Fake lifecycle 10 checks sebelumnya tidak membuktikan wrapper runtime terlindungi.
- SYSTEM fail-closed untuk empat cabang import-begin sudah terintegrasi melalui helper SYSTEM. Ini jalur keselamatan otomatis, bukan otorisasi operator manusia.
- Import FULL/MONTHLY di `DataService.gs` memakai begin/continuation wrappers. READ Page2 memiliki empat guarded RPC, Page3 dua, Page4 tiga. Refresh/build admission dan continuation memakai lease/session wrappers. Tidak ditemukan public operator RPC/UI untuk transition wrapper pada file yang ditinjau; status read-only dipakai oleh diagnostic build snapshot.
- Trust boundary tetap: email allowlist adalah defense-in-depth, bukan perlindungan dari project editor yang dapat mengubah source/Script Properties. Operational audit ledger bukan immutable/tamper-proof.

### Rekomendasi kontrak OPEN sebelum integrasi
1. Identitas ActiveUser dan EffectiveUser harus tersedia serta sama; actor harus cocok dengan allowlist server-side.
2. Reason wajib, dan audit AUTHORIZED serta STARTED harus berhasil diverifikasi sebelum callback mutasi.
3. Ganti approval boolean bebas dengan kontrak konfirmasi khusus OPEN yang divalidasi server-side dan dicatat; jangan menerima actor atau approval dari client sebagai sumber otoritatif.
4. Di dalam callback, ambil gate lock dan baca ulang state; hanya `READY_TO_OPEN` yang boleh berubah ke `OPEN`. Pemeriksaan fase tetap wajib meskipun audit awal berhasil.
5. Catat SUCCEEDED/FAILED dengan event ID lifecycle yang sama. Jika audit awal gagal, jangan mutasi. Jika audit terminal gagal setelah callback, tandai outcome tidak pasti dan larang retry buta.
6. Pisahkan STATUS read-only dari action allowlist mutasi. INITIALIZE harus mendapat perlindungan setara karena ia menciptakan fase OPEN.
7. Petakan dan lindungi seluruh mutator, bukan hanya OPEN: CLOSE, QUIESCE, SNAPSHOT_VERIFIED, RESTORE_START, VERIFY_START, VERIFY_PASS, RECOVERY_VERIFIED, MARK_FAILURE, dan INITIALIZE. Jalur SYSTEM fail-closed tetap memiliki prioritas keselamatan tersendiri.

### Keputusan tahap ini dan batas keselamatan
- Ini adalah review source statis dan pembaruan dokumentasi saja. Tidak ada source runtime yang diubah pada tahap review ini.
- Tidak ada fungsi gate transition dijalankan, tidak ada gate initialization/open/close, import, restore, build, refresh, publish, deployment, Script Properties, ledger, atau spreadsheet produksi yang disentuh.
- Langkah berikutnya adalah menyepakati kontrak approval OPEN dan matriks lifecycle seluruh transition, lalu menambah fake tests untuk wrapper runtime (audit-before-mutation, identity mismatch, phase recheck, duplicate/replay, audit start failure, audit outcome uncertainty). Setelah itu baru integrasi satu per satu.
- Jangan menjalankan `beginSalesImport()`, `beginMonthlyDataImport()`, atau fungsi transisi gate. Gate production tetap belum diinisialisasi/diaktifkan dan tidak ada endpoint operator yang boleh diekspos sampai ada persetujuan eksplisit.


## 3 Desember 2026 — Regression 105/105 PASS dan audit statis otorisasi OPEN / jalur transisi

### Regression runtime yang dilaporkan pengguna
- Pukul 23:15:12: `testMantulGateOperationalAuditSink()` — `ok:true`, `testOnly:true`, 14 checks, `failures:[]`, `trustLevel:OPERATIONAL_ONLY_NOT_IMMUTABLE`.
- Pukul 23:15:53: `testMantulGateSystemFailClosedLifecycle()` — `ok:true`, `testOnly:true`, 11 checks, `failures:[]`, `runtimeIntegrated:false`.
- Pukul 23:17:42: `testMantulMaintenanceGateLeaseAdapter()` — `ok:true`, `testOnly:true`, 70 checks, `failures:[]`. Pesan hasil menegaskan fake test tidak membuktikan real Apps Script ScriptLock concurrency atau endpoint integration.
- Regression tambahan yang telah dilaporkan sebelumnya: `testMantulMaintenanceGateOperatorExecutionLifecycle()` — 10/10 PASS.
- Total empat suite tersebut: **105/105 fake assertions/checks PASS**. Tidak ada import, gate transition, atau resource produksi yang dijalankan oleh test ini.

### Hasil audit statis source branch
Audit dilakukan pada `MaintenanceGateAdapter.gs`, `MaintenanceGateCore.gs`, `Code.gs`, dan `DataService.gs` di branch `perf/page2-single-pass`.

1. **OPEN belum terikat ke operator authorization/audit.** `mantulGateOpenWithDeps_(deps, explicitApproval)` hanya meneruskan boolean ke pure state machine, lalu menulis state dan menghapus begin-failure diagnostic. Runtime-private wrapper `mantulGateOpen_(explicitApproval)` meneruskan nilai itu langsung; wrapper tidak memanggil `mantulGateExecuteOperatorActionWithDeps_()`, tidak memeriksa ActiveUser/EffectiveUser, tidak meminta reason, dan tidak menulis lifecycle operator audit.
2. **Operator lifecycle helper belum runtime-integrated.** `mantulGateAuthorizeOperatorWithDeps_()` dan `mantulGateExecuteOperatorActionWithDeps_()` sudah punya fake tests, tetapi referensi pemanggilannya hanya definisi dan fake tests. Runtime adapter `mantulGateOperatorRuntimeDeps_()` menyediakan identitas/sink, tetapi belum ada transition wrapper yang menggunakannya.
3. **Mutator operator yang ada:** `mantulGateCloseAdmission_()` → `mantulGateCloseWithDeps_()`; `mantulGateQuiesce_()` → `mantulGateQuiesceWithDeps_()`; `mantulGateMarkFailure_()` → `mantulGateMarkFailureWithDeps_()`; `mantulGateOpen_()` → `mantulGateOpenWithDeps_()`. Keempat wrapper privat ini langsung meneruskan ke mutator dan belum diaudit dengan lifecycle operator.
4. **System fail-closed terpisah:** `mantulGateRunImportBeginWithDeps_()` memiliki empat recovery branch yang sudah melewati `mantulGateExecuteSystemFailClosedWithDeps_()`. Ini harus tetap menjadi actor SYSTEM; jangan membungkusnya sebagai operator manusia atau membiarkan kegagalan audit menghalangi transisi fail-closed.
5. **Initialization:** `mantulGateInitializeWithDeps_()` adalah helper dependency-injected yang meminta confirmation literal dan menolak state/marker/residual activity yang sudah ada. Tidak ada runtime initializer/operator wrapper; helper dipakai fake tests. Inisialisasi production tetap belum dilakukan.
6. **Tahap snapshot/restore/verify:** pure core state machine mendefinisikan `SNAPSHOT_VERIFIED`, `RESTORE_START`, `VERIFY_START`, `VERIFY_PASS`, dan `RECOVERY_VERIFIED`, tetapi adapter saat ini belum memiliki mutator/runtime wrapper untuk aksi-aksi tersebut. Jadi lifecycle operator end-to-end belum lengkap; jangan menganggap tahap restore/verify siap dipanggil.
7. **Exposure:** pencarian pada `Code.gs` dan `DataService.gs` tidak menemukan pemanggil wrapper CLOSE/QUIESCE/MARK_FAILURE/OPEN atau endpoint operator. Wrapper berakhiran underscore bersifat privat untuk `google.script.run`; tidak ada public operator RPC/UI yang ditemukan. Ini bukan bukti kontrol keamanan terhadap project editor yang dapat mengubah source atau menjalankan kode editor.
8. **Audit write path:** mutator gate menulis state di bawah gate ScriptLock. Lifecycle operator helper saat ini menulis audit sebelum callback dan outcome sesudah callback; bila diintegrasikan, audit ledger harus tetap berada di luar gate critical section agar tidak membuat nested lock/deadlock. Untuk OPEN, audit AUTHORIZED/STARTED wajib berhasil sebelum mutasi; kegagalan audit terminal sesudah state OPEN berarti operasi mungkin sudah selesai dan tidak boleh diulang secara buta.

### Keputusan / rekomendasi desain
- Jangan langsung menghubungkan OPEN hanya dengan `explicitApproval:true`. OPEN harus menjadi aksi operator khusus: actor diambil dari server (ActiveUser dan EffectiveUser tersedia dan sama), actor ada di allowlist, reason wajib, audit AUTHORIZED dan STARTED berhasil sebelum mutasi, state wajib `READY_TO_OPEN`, dan persetujuan eksplisit harus berupa konfirmasi terpisah yang tidak berasal dari boolean client yang tidak tervalidasi. Event terminal SUCCEEDED/FAILED harus berkorelasi dengan satu eventId.
- Konfirmasi OPEN yang disarankan adalah literal yang spesifik (misalnya `OPEN_MANTUL_MAINTENANCE_GATE`) yang divalidasi di wrapper khusus; jangan menyimpan secret/token dan jangan menganggap literal ini melindungi dari project editor yang menguasai source.
- Terapkan pola lifecycle operator secara terpisah pada CLOSE, QUIESCE, dan MARK_FAILURE. MARK_FAILURE operator perlu dibedakan dari SYSTEM fail-closed. STATUS tetap read-only dan tidak perlu event mutasi.
- Sebelum mengintegrasikan wrapper runtime, tambahkan fake tests untuk exact OPEN confirmation, wrong/missing confirmation, actor mismatch, allowlist denial, audit start failure before mutation, state not READY_TO_OPEN, successful OPEN event sequence, and terminal audit uncertainty. Lanjutkan dengan CLOSE/QUIESCE/MARK_FAILURE matrix.
- Jangan expose endpoint operator, menginisialisasi gate production, menjalankan CLOSE/QUIESCE/OPEN, import, restore, build, refresh, publish, atau deployment sampai desain dan pengujian selesai serta pengguna memberi otorisasi eksplisit untuk tindakan production yang bersangkutan.

### Batas dan status
- Audit ini statis; tidak ada source runtime diubah pada tahap review ini. Tidak ada Apps Script runtime, Script Properties, ledger write, spreadsheet, cache, trigger, gate state, import/build/refresh/restore/publish, production RAW/FACT/INDEX, P1_FACT, atau web-app deployment yang dijalankan/dimodifikasi.
- Source SYSTEM fail-closed commit `15bc983432dfca4b1b8173c6500c94ffeeb0b0b6` sudah tersinkron: workflow `47147954979` SUCCESS dan step `Push source to Apps Script` SUCCESS. Source sync bukan web-app deployment.
- Ledger audit tetap `OPERATIONAL_ONLY_NOT_IMMUTABLE`; bukan immutable/tamper-proof. Fake tests bukan bukti real ScriptLock concurrency atau endpoint integration.

### Next
1. Implementasikan kontrak OPEN khusus dan fake tests dependency-injected terlebih dahulu; belum ada runtime mutator yang dipanggil.
2. Setelah OPEN contract tests PASS, integrasikan operator lifecycle ke mutator runtime privat secara terisolasi, lalu uji fake adapter regression.
3. Audit dan lengkapi wrapper untuk SNAPSHOT/RESTORE/VERIFY sebelum menyebut maintenance lifecycle end-to-end siap.
4. Gate production tetap belum diinisialisasi/diaktifkan; tidak ada public operator endpoint.


## 3 Desember 2026 — Kontrak konfirmasi OPEN khusus (dependency-injected; runtime belum terhubung)

### Source change
- Commit: `f5d7133777c601e2ffa76e449f818cec1dfb789f` — `Require explicit confirmation for operator OPEN action`.
- Ditambahkan konstanta `MANTUL_GATE_OPEN_CONFIRMATION_ = 'OPEN_MANTUL_MAINTENANCE_GATE'`.
- `mantulGateExecuteOperatorActionWithDeps_()` kini memvalidasi exact confirmation phrase bila action adalah `OPEN`, sebelum memanggil authorization helper, menulis event audit, atau menjalankan callback. Nilai boolean `true`, phrase hilang, atau phrase berbeda ditolak.
- Operator lifecycle fake suite bertambah dari 10 menjadi **13 checks**: OPEN missing phrase ditolak sebelum audit/callback; boolean approval ditolak; phrase exact menghasilkan lifecycle AUTHORIZED → STARTED → SUCCEEDED dengan satu eventId.
- Static check: tidak ada nama fungsi duplikat; suite operator lifecycle berisi 13 assertion. Ini kontrak anti-kesalahan operasional, bukan secret, bukan bukti identitas, dan bukan pengganti ActiveUser/EffectiveUser + allowlist + reason + audit sink.

### Batas integrasi
- Helper tetap dependency-injected dan **belum dihubungkan** ke `mantulGateOpenWithDeps_()` atau wrapper runtime `mantulGateOpen_()`. Tidak ada gate transition yang dijalankan.
- Belum ada runtime OPEN operator wrapper, public RPC/UI, gate initialization production, CLOSE/QUIESCE/OPEN, atau perubahan Script Properties/ledger/production spreadsheet.
- Workflow source commit `f5d7133...` saat dokumentasi ini diperbarui masih `in_progress`; jangan anggap Apps Script sudah tersinkron sampai job dan step `Push source to Apps Script` SUCCESS.

### Validasi berikutnya
1. Setelah workflow source SUCCESS, jalankan `testMantulMaintenanceGateOperatorExecutionLifecycle()`; target **13/13**, `failures:[]`.
2. Jalankan ulang `testMantulMaintenanceGateLeaseAdapter()` (70), `testMantulGateOperationalAuditSink()` (14), dan `testMantulGateSystemFailClosedLifecycle()` (11) sebagai regression suite setelah perubahan adapter.
3. Jika PASS, lanjutkan desain/integrasi wrapper operator privat dengan lifecycle audit; pastikan OPEN juga memeriksa state `READY_TO_OPEN` dan mutasi dilakukan hanya di callback yang telah diaudit. Jangan expose endpoint atau menjalankan production gate.


## 3 Desember 2026 — Koreksi isolasi fixture test operator lifecycle

- Pengguna menjalankan `testMantulGateOperatorExecutionLifecycle()` pada versi 13 assertion. Hasil `ok:false`, 13 tests, dua failure: `AUTHORIZATION_AND_STARTED_AUDITED_BEFORE_MUTATION` dan `ONE_EVENT_ID_CORRELATES_COMPLETE_LIFECYCLE`.
- Analisis log dan source menunjukkan kedua failure berasal dari fixture test yang memakai ulang array `sink`: tiga event OPEN dari test confirmation sebelumnya masih ada ketika test CLOSE dimulai. Assertion CLOSE mengharapkan tepat tiga event, tetapi menerima enam event (OPEN + CLOSE). Urutan lifecycle dan eventId pada masing-masing aksi sebenarnya konsisten.
- Koreksi test-only: reset `sink=[]` sebelum menjalankan lifecycle CLOSE dan beri komentar eksplisit tentang isolasi fixture. Tidak mengubah helper produksi `mantulGateExecuteOperatorActionWithDeps_()`, authorization, audit contract, ataupun mutator gate.
- Source commit: `d54774d83884b603d9ce557048657baa52adbea9` (`Fix operator lifecycle test sink isolation`). Menunggu hasil workflow source sync; belum menyatakan sync berhasil.
- Retest wajib setelah workflow Push source sukses: `testMantulGateOperatorExecutionLifecycle()` target 13/13 PASS. Setelah itu ulangi adapter 70/70, operational audit sink 14/14, dan SYSTEM lifecycle 11/11 bila source regression ingin ditutup sebagai satu paket.
- Tidak ada runtime integration, gate transition, import, restore, production spreadsheet operation, atau deployment.
- Batas validasi tetap: fake tests tidak membuktikan real Apps Script ScriptLock concurrency atau endpoint integration.


## 3 Desember 2026 — Integrasi audited operator lifecycle ke private gate mutators (runtime validation pending)

### Regression sebelum integrasi
- Pengguna menjalankan empat suite test-only: operator execution lifecycle 13/13, lease adapter 70/70, operational audit sink 14/14, SYSTEM fail-closed lifecycle 11/11. Total 108/108 assertion PASS, failures kosong.
- Seluruh hasil fake-only; tidak mengakses gate state/production resource dan tidak membuktikan real ScriptLock concurrency atau endpoint integration.

### Perubahan source
- Commit `18ac913234b8cd44bec7979877ca9bbdb7b70a68`: `Integrate audited authorization into private gate mutators`.
- Ditambahkan `mantulGateRunAuthorizedMutationWithDeps_()` untuk mengikat request ke action yang ditentukan wrapper. Mismatch action ditolak sebelum audit/callback.
- Private wrappers `mantulGateCloseAdmission_(request)`, `mantulGateQuiesce_(request)`, `mantulGateMarkFailure_(request)`, dan `mantulGateOpen_(request)` kini menjalankan operator authorization + lifecycle audit sebelum memanggil mutator gate.
- OPEN memerlukan confirmation string persis `OPEN_MANTUL_MAINTENANCE_GATE`; wrapper meneruskan explicitApproval=true hanya setelah helper lifecycle menguji confirmation dan authorization/audit STARTED berhasil.
- Urutan yang dimaksud: AUTHORIZED audit → STARTED audit → gate mutator memperoleh/melepas ScriptLock → SUCCEEDED/FAILED audit. Tidak ada audit sink yang dipanggil ketika gate ScriptLock sedang dipegang. Bila terminal audit gagal setelah mutasi, helper mengembalikan error dengan penanda operationCompleted/operationMayHaveMutated; jangan retry mutasi secara buta.
- `mantulGateStatus_()` tetap read-only dan tidak memerlukan operator mutation lifecycle.
- Static check pada source commit: tidak ada duplicate function name; operator execution lifecycle suite berisi 16 assertion; fixed-action dispatcher dan empat private wrappers masing-masing terdefinisi satu kali.

### Batas dan larangan
- Wrapper tetap private (suffix underscore); tidak ada public google.script.run endpoint, UI, menu operator, atau deployment yang ditambahkan.
- Belum ada pemanggilan wrapper dan belum ada gate transition. Jangan jalankan CLOSE, QUIESCE, MARK_FAILURE, atau OPEN pada production sebelum hasil test runtime fake dan review integrasi dinyatakan memadai serta ada otorisasi operasional eksplisit.
- Integrasi ini hanya mencakup empat mutator yang memang sudah tersedia. INITIALIZE dan state transition SNAPSHOT/RESTORE/VERIFY/RECOVERY belum diintegrasikan.
- Identitas ActiveUser=EffectiveUser + allowlist adalah defense-in-depth untuk editor tepercaya, bukan perlindungan dari project editor yang dapat mengubah source/Script Properties. Ledger tetap `OPERATIONAL_ONLY_NOT_IMMUTABLE`.
- Source workflow untuk commit ini harus selesai SUCCESS dan step `Push source to Apps Script` SUCCESS sebelum user menjalankan test.

### Retest wajib setelah source sync
1. `testMantulGateOperatorExecutionLifecycle()`: target 16/16.
2. `testMantulMaintenanceGateLeaseAdapter()`: target 70/70.
3. `testMantulGateOperationalAuditSink()`: target 14/14.
4. `testMantulGateSystemFailClosedLifecycle()`: target 11/11.

Tidak ada Apps Script runtime execution oleh assistant, gate transition, import, restore, production spreadsheet operation, atau web-app deployment.


## 3 Desember 2026 — Review statis integrasi operator mutator (runtime test pending)

### Review source
- Review dilakukan pada `MaintenanceGateAdapter.gs` di branch `perf/page2-single-pass`, setelah source commit `18ac913234b8cd44bec7979877ca9bbdb7b70a68` tersinkron.
- `mantulGateRunAuthorizedMutationWithDeps_()` memeriksa kecocokan action request dengan action tetap milik wrapper sebelum authorization/audit/callback. Action mismatch ditolak tanpa menulis audit dan tanpa menjalankan callback.
- Wrapper privat `mantulGateCloseAdmission_()`, `mantulGateQuiesce_()`, `mantulGateMarkFailure_()`, dan `mantulGateOpen_()` masing-masing mengikat action CLOSE, QUIESCE, MARK_FAILURE, dan OPEN ke mutator internal yang sesuai.
- OPEN mensyaratkan phrase persis `OPEN_MANTUL_MAINTENANCE_GATE` sebelum authorization/audit/callback. Phrase ini hanya anti-kesalahan operasional, bukan kredensial atau bukti identitas.
- Urutan lifecycle operator: AUTHORIZED → STARTED → mutator → SUCCEEDED/FAILED. Mutator gate mengambil/melepas ScriptLock sendiri; audit terminal dilakukan setelah callback kembali, bukan di dalam critical section mutator.
- Kegagalan audit AUTHORIZED/STARTED mencegah callback. Kegagalan audit terminal setelah callback ditandai dengan `operationCompleted` atau `operationMayHaveMutated`; jangan retry mutasi secara buta.
- Runtime actor identity mensyaratkan ActiveUser dan EffectiveUser tersedia serta sama, kemudian email harus cocok dengan allowlist. Hasil probe editor sebelumnya hanya membuktikan konteks manual editor, bukan trigger/web-app context.

### Kesimpulan dan batas
- Tidak ditemukan mismatch action atau pemanggilan mutator tanpa lifecycle pada empat wrapper privat yang direview.
- Review ini statis; belum membuktikan Apps Script runtime, ScriptLock concurrency, atau eksekusi wrapper nyata.
- Wrapper tetap privat dan belum ada endpoint/UI/menu operator. Tidak ada wrapper dipanggil, gate transition, import, restore, atau operasi spreadsheet produksi yang dijalankan.
- INITIALIZE serta transisi SNAPSHOT/RESTORE/VERIFY/RECOVERY belum memiliki wrapper runtime operator terintegrasi. Jangan menganggap allowlist action saja membuat transisi tersebut tersedia.
- Source workflow untuk commit `18ac913`, handoff, dan jurnal telah diverifikasi SUCCESS termasuk step `Push source to Apps Script`. Ini bukan web-app deployment.

### Validasi berikutnya
- Pengguna perlu menjalankan empat fungsi test-only setelah source sync:
  1. `testMantulGateOperatorExecutionLifecycle()`: target 16/16.
  2. `testMantulMaintenanceGateLeaseAdapter()`: target 70/70.
  3. `testMantulGateOperationalAuditSink()`: target 14/14.
  4. `testMantulGateSystemFailClosedLifecycle()`: target 11/11.
- Target gabungan 111/111, belum dinyatakan lulus sampai log aktual diterima.
- Jangan menjalankan CLOSE/QUIESCE/MARK_FAILURE/OPEN atau fungsi production lainnya. Setelah 111 assertion lulus, lanjutkan review desain wrapper untuk INITIALIZE dan transisi snapshot/restore/verify/recovery; tetap tanpa gate transition produksi.


## Koreksi nama fungsi test — 3 Desember 2026

Koreksi instruksi validasi sebelumnya: nama fungsi yang benar di `MaintenanceGateAdapter.gs` adalah **`testMantulMaintenanceGateOperatorExecutionLifecycle()`**, bukan `testMantulGateOperatorExecutionLifecycle()`. Nama yang salah tersebut tidak ada di source. Target pemeriksaan tetap 16 assertion. Empat fungsi yang benar:
1. `testMantulMaintenanceGateOperatorExecutionLifecycle()` — target 16/16.
2. `testMantulMaintenanceGateLeaseAdapter()` — target 70/70.
3. `testMantulGateOperationalAuditSink()` — target 14/14.
4. `testMantulGateSystemFailClosedLifecycle()` — target 11/11.
Total target 111/111. Fungsi tetap test-only; jangan menjalankan wrapper mutasi gate produksi.


## 3 Desember 2026 — Retest lifecycle operator setelah integrasi private mutator (111/111 PASS)

### Hasil runtime fake-test dari pengguna
- `testMantulMaintenanceGateOperatorExecutionLifecycle()`: `ok:true`, 16/16, `failures:[]`, `runtimeIntegrated:false`.
- `testMantulMaintenanceGateLeaseAdapter()`: `ok:true`, 70/70, `failures:[]`. Output secara eksplisit menyatakan belum menguji real Apps Script ScriptLock concurrency atau endpoint integration.
- `testMantulGateOperationalAuditSink()`: `ok:true`, 14/14, `failures:[]`, trust level `OPERATIONAL_ONLY_NOT_IMMUTABLE`. Fake sink; tidak mengakses spreadsheet nyata, Script Properties, gate state, atau production resource.
- `testMantulGateSystemFailClosedLifecycle()`: `ok:true`, 11/11, `failures:[]`, `runtimeIntegrated:false`.
- Total regression suite: **111/111 PASS**, tanpa failure.

### Kesimpulan dan batas validasi
- Fake tests mengonfirmasi kontrak lifecycle, dispatcher action binding, adapter/lease behavior, audit sink contract, dan SYSTEM fail-closed lifecycle pada dependency fakes.
- Hasil ini bukan bukti real ScriptLock concurrency, endpoint integration, atau validasi mutator terhadap state production.
- Ledger tetap operasional, bukan immutable/tamper-proof.
- Tidak ada gate transition, mutator produksi, import, restore, refresh, build, publish, atau web-app deployment yang dijalankan sebagai bagian dari retest ini.
- Jangan menjalankan CLOSE, QUIESCE, MARK_FAILURE, atau OPEN produksi. Belum ada public endpoint/UI/menu operator. INITIALIZE dan SNAPSHOT/RESTORE/VERIFY/RECOVERY juga belum terintegrasi.

### Source sync dokumentasi
- Handoff correction commit `33490fbf3b134093cde9bd78e432c621ce3d8b61`: workflow `47153576598` completed SUCCESS; job `push` SUCCESS; step `Push source to Apps Script` SUCCESS.
- Journal correction commit `ef5a37c4bbb99f181aeac30924ff7112d7cbb29a`: workflow `47153589022` completed SUCCESS; job `push` SUCCESS; step `Push source to Apps Script` SUCCESS.
- Kedua workflow tersebut menyinkronkan source Apps Script, bukan melakukan web-app deployment.

### Next
- Lanjutkan review desain dan integrasi operator lifecycle untuk tahap INITIALIZE dan snapshot/restore/verification secara bertahap, tetap dependency-injected/fake-first.
- Sebelum perubahan source berikutnya, baca handoff, jurnal, dan file source relevan terbaru.
- Tidak ada tindakan produksi sampai seluruh precondition, endpoint contract, dan otorisasi operator ditinjau secara terpisah.


## 3 Desember 2026 — Integrasi privat audited INITIALIZE (fake-test validation pending)

### Audit desain sebelum perubahan
- `mantulGateInitializeWithDeps_()` sudah tersedia sebagai helper dependency-injected. Helper mensyaratkan confirmation literal, mengambil gate ScriptLock, menolak state/marker yang sudah ada atau parsial, menolak residual lease/session/token FULL/MONTHLY/begin-failure, lalu menulis initial state. `mantulGateWriteState_()` menulis initialization marker sebelum state sehingga kegagalan state write tetap fail-closed.
- Action `INITIALIZE` sudah termasuk allowlist operator. Sebelumnya belum ada operator wrapper yang mengikat action tersebut ke helper initializer.
- `mantulGateTransition_()` mendefinisikan SNAPSHOT_VERIFIED, RESTORE_START, VERIFY_START, VERIFY_PASS, RECOVERY_VERIFIED, tetapi hanya memeriksa boolean facts. Tidak boleh menerima boolean dari browser/client sebagai bukti backup, preflight, cell parity, metadata, selector, atau recovery.
- Source backup/restore yang ada ditinjau:
  - `startMantulProductionFactBackup()` membuat workbook backup terpisah, membaca FACT production, memeriksa source revision sebelum/sesudah copy, dan menulis manifest pada workbook backup.
  - `verifyMantulProductionFactBackup()` melakukan verifikasi header/dimensi dan full-cell compare secara resumable, serta menandai manifest `PRODUCTION_BACKUP_CELL_VERIFY_PASS` hanya setelah semua sheet selesai dan source revision stabil.
  - `inspectMantulProductionRestoreReadiness()` adalah read-only preflight untuk identitas source, revision, selector P2/P34, dan grid capacity.
  - `startMantulInPlaceRestoreRehearsal()`, snapshot pra-restore, restore-from-backup, dan snapshot recovery yang ditinjau beroperasi pada workbook target rehearsal terpisah (`testOnly:true`). Itu bukan production restore/recovery writer.
- Belum ditemukan production in-place restore writer dan production readback verifier yang bisa menjadi callback sah untuk RESTORE/VERIFY/RECOVERY gate transitions. Karena itu tahap tersebut tidak boleh diintegrasikan hanya dengan membungkus fungsi rehearsal.

### Perubahan source
- Commit `0833518d419e86bd8510083e4821e2c4c7a3f925` menambahkan confirmation constant `MANTUL_GATE_INITIALIZE_CONFIRMATION_` dan private helper `mantulGateInitializeOperatorWithDeps_()`.
- Helper memeriksa exact phrase `INITIALIZE_MANTUL_MAINTENANCE_GATE` sebelum authorization atau audit, lalu mengikat request ke fixed action `INITIALIZE` melalui `mantulGateRunAuthorizedMutationWithDeps_()`. Callback hanya memanggil `mantulGateInitializeWithDeps_()` dengan dependency gate yang disediakan server.
- Ditambahkan private runtime wrapper `mantulGateInitialize_(request)` yang menyusun operator runtime deps + gate runtime deps. Wrapper tidak public RPC, tidak dipanggil, dan tidak menginisialisasi production gate.
- Commit koreksi fixture `1e533493098941abafb24533d18a6f865b18fb4d` memperbaiki assertion fake test untuk state yang belum diinisialisasi.
- Ditambahkan `testMantulMaintenanceGateInitializeOperatorLifecycle()` dengan 6 fake assertions: missing confirmation, boolean confirmation, action mismatch, audit STARTED sebelum state write, repeated initialization ditolak dan diaudit, serta terminal audit failure menandai operation sudah completed.
- Static checks setelah koreksi: 78 function declarations; tidak ada nama fungsi duplikat; wrapper initializer tepat satu; 6 assertions terdeteksi; kurung kurawal/string/comment seimbang. Ini pemeriksaan tekstual, bukan parser Apps Script atau runtime test.

### Source sync
- Commit awal `0833518d419e86bd8510083e4821e2c4c7a3f925`: workflow `47155137980` SUCCESS; job `push` SUCCESS; step `Push source to Apps Script` SUCCESS.
- Koreksi test `1e533493098941abafb24533d18a6f865b18fb4d`: workflow `47155181520` SUCCESS; job `push` SUCCESS; step `Push source to Apps Script` SUCCESS.
- Source sync bukan web-app deployment.

### Batas dan keputusan tahap snapshot/restore/verify/recovery
- `SNAPSHOT_VERIFIED` harus membaca manifest backup di server dan memverifikasi backup ID/source ID, source revision stabil, semua sheet/header/dimensi cocok, serta verifiedRows lengkap. Bukti harus ditautkan ke satu maintenance operation ID; tidak menerima flag client.
- `RESTORE_START` wajib memakai preflight server-side dan identitas target/backup yang sama dengan snapshot terverifikasi. Fungsi rehearsal `testOnly` tidak boleh dipakai sebagai production restore.
- `VERIFY_START` hanya setelah production writer yang benar selesai dan write checkpoint lengkap. `VERIFY_PASS` wajib didasarkan pada full-cell readback terhadap backup, metadata/sheet identity, serta selector P2/P34 yang dibaca ulang di server.
- `RECOVERY_VERIFIED` harus membuktikan production recovery terhadap snapshot pra-restore dengan full-cell readback dan metadata/selector parity. Lulusnya snapshot recovery pada target rehearsal tidak membuktikan production recovery.
- Gate state saat ini menyimpan phase/action/count, bukan operation ID, backup ID, snapshot ID, target ID, atau manifest fingerprint. Desain tahap berikutnya perlu operation record yang dikunci dan diikat ke state transition, agar bukti dari backup/restore lain tidak dapat dipakai silang.
- OPEN juga perlu review tambahan untuk memastikan tidak ada lease/session yang tertinggal pada saat gate dibuka; jangan menganggap boolean approval saja cukup.
- INITIALIZE menghasilkan initial phase `OPEN`. Karena itu wrapper tetap privat dan belum dipanggil; menjalankannya pada production akan mengaktifkan admission gate, sehingga memerlukan keputusan/otorisasi production terpisah.

### Validasi berikutnya
1. Pengguna menjalankan `testMantulMaintenanceGateInitializeOperatorLifecycle()`: target 6/6.
2. Jalankan regression: `testMantulMaintenanceGateOperatorExecutionLifecycle()` (16), `testMantulMaintenanceGateLeaseAdapter()` (70), `testMantulGateOperationalAuditSink()` (14), dan `testMantulGateSystemFailClosedLifecycle()` (11). Target gabungan **117/117**.
3. Jangan jalankan `mantulGateInitialize_()`, CLOSE, QUIESCE, MARK_FAILURE, atau OPEN.
4. Tahap berikutnya setelah fake tests PASS: desain operation evidence record dan adapter read-only evidence readers untuk backup/snapshot; belum menambahkan production restore/recovery mutators.

Tidak ada gate transition, production initialization, restore, recovery, spreadsheet production write, refresh/build/import/publish, atau web-app deployment yang dijalankan.


## 3 Desember 2026 — Retest audited INITIALIZE + operator regression (117/117 PASS)

### Hasil runtime fake-test dari pengguna
- `testMantulMaintenanceGateInitializeOperatorLifecycle()`: `ok:true`, 6/6, `failures:[]`, `runtimeIntegrated:false`. Pesan test menegaskan tidak ada runtime gate initialization atau production resource yang diakses.
- `testMantulMaintenanceGateOperatorExecutionLifecycle()`: `ok:true`, 16/16, `failures:[]`, `runtimeIntegrated:false`. Tidak ada runtime gate transition atau production resource yang diakses.
- `testMantulMaintenanceGateLeaseAdapter()`: `ok:true`, 70/70, `failures:[]`. Test tidak mencakup real Apps Script ScriptLock concurrency atau endpoint integration.
- `testMantulGateOperationalAuditSink()`: `ok:true`, 14/14, `failures:[]`, trust level `OPERATIONAL_ONLY_NOT_IMMUTABLE`. Fake adapter; tidak mengakses spreadsheet nyata, Script Properties, gate state, atau production resource.
- `testMantulGateSystemFailClosedLifecycle()`: `ok:true`, 11/11, `failures:[]`, `runtimeIntegrated:false`.
- Total gabungan: **117/117 PASS**, seluruh suite tanpa failure.

### Kesimpulan dan batas validasi
- Kontrak dependency-injected untuk audited INITIALIZE, operator action lifecycle, lease/import-session adapter, operational audit sink, dan SYSTEM fail-closed lifecycle lulus fake-test regression.
- Ini belum membuktikan real ScriptLock concurrency, endpoint integration, atau perilaku mutator terhadap gate state production.
- Audit ledger tetap `OPERATIONAL_ONLY_NOT_IMMUTABLE`; jangan menyebutnya immutable/tamper-proof.
- Tidak ada runtime gate initialization, gate transition, production resource access, restore/recovery, import, refresh, build, publish, atau web-app deployment yang dilakukan dalam pengujian ini.
- Jangan jalankan `mantulGateInitialize_()`, CLOSE, QUIESCE, MARK_FAILURE, atau OPEN. Wrapper tetap privat dan belum dieksekusi.

### Langkah berikutnya
- Lanjutkan desain operation evidence record yang mengikat operation ID, target/source, backup/snapshot identity, dan manifest fingerprint agar bukti tidak dapat dipakai silang.
- Tambahkan hanya adapter evidence readers yang read-only dan fake tests terlebih dahulu.
- SNAPSHOT/RESTORE/VERIFY/RECOVERY tetap belum diintegrasikan ke production mutators. Belum ada production restore writer/readback verifier yang layak dijadikan dasar transisi tersebut; fungsi rehearsal `testOnly` bukan pengganti.
- Sebelum perubahan source, baca ulang handoff, jurnal, dan source relevan. Tidak ada aktivasi gate atau operasi produksi tanpa review dan otorisasi terpisah.


## 3 Desember 2026 — Read-only verified backup evidence reader (fake-test validation pending)

### Tujuan dan batas
- Menambahkan pembaca bukti backup yang sepenuhnya read-only sebagai langkah awal sebelum operation evidence record.
- Reader hanya menilai bukti backup FACT yang sudah berstatus `PRODUCTION_BACKUP_CELL_VERIFY_PASS`; reader tidak membuat backup, tidak menjalankan ulang cell comparison, tidak mengubah manifest, dan tidak menyentuh gate state/audit ledger.
- Reader memeriksa identitas workbook backup/source, source revision saat pembacaan masih sama dengan revision saat backup dibuat, checkpoint verifikasi selesai, jumlah verifiedRows setiap sheet lengkap, identitas sheetId, dimensi, dan header backup serta source.
- Fingerprint SHA-256 dihitung dari identitas dan metadata manifest yang dinormalisasi agar bukti dapat diikat pada record operasi berikutnya.
- Fingerprint hanya consistency checksum, bukan tanda tangan digital atau bukti anti-tamper. Manifest spreadsheet dan ledger operasional tetap dapat diubah oleh pihak yang memiliki hak edit.

### Perubahan source
- Commit `39f6ee5902374dd0c0330a61e9bd1c354dd786d7` menambahkan:
  - `mantulProdBackupReadVerifiedEvidenceWithDeps_()`: pure dependency-injected validator.
  - `inspectMantulProductionFactBackupEvidence(backupSpreadsheetId)`: runtime read-only wrapper yang membaca backup dan metadata source.
  - `testMantulProductionFactBackupEvidenceReader()`: 9 fake assertions untuk valid evidence, backup identity, phase, source revision drift, verifiedRows, missing backup sheet, source sheet ID drift, header drift, dan checkpoint completion.
- Output selalu menyatakan `operationBinding:null` dan `gateTransitionAllowed:false`. Jadi hasil reader belum dapat dipakai untuk SNAPSHOT_VERIFIED dan tidak menjalankan transisi gate.
- Runtime wrapper hanya membaca Spreadsheet, source revision, dan metadata sheet; tidak menulis Spreadsheet, Script Properties, gate state, audit ledger, cache, atau trigger.
- Pemeriksaan statis awal: 16 function declarations dalam file, tidak ada nama fungsi duplikat, tiga fungsi baru terdeteksi, dan kurung kurawal pada blok tambahan seimbang. Ini bukan parser Apps Script atau runtime test.
- `getDatabaseRevision_()` yang dipakai oleh revision reader membaca Script Properties/Drive metadata; tidak melakukan write.

### Source sync dan validasi berikutnya
- Source commit `39f6ee5902374dd0c0330a61e9bd1c354dd786d7`; workflow `47157604168` dibuat dan status push sedang diverifikasi saat catatan ini ditulis.
- Pengguna perlu menjalankan `testMantulProductionFactBackupEvidenceReader()`: target **9/9**, fake-only.
- Jangan menjalankan runtime `inspectMantulProductionFactBackupEvidence()` dulu sebelum fake test lulus dan review lanjutan selesai; terutama jangan menjalankan gate mutator.
- Setelah fake test lulus, tahap berikutnya adalah desain record operasi yang mengikat satu maintenance operation ID dengan fingerprint evidence, source/backup ID, dan target identity. Record harus fail-closed, ditulis atomik di bawah lock singkat, dan tetap memisahkan audit ledger dari state gate.
- SNAPSHOT/RESTORE/VERIFY/RECOVERY production transitions belum diintegrasikan. Tidak ada production restore writer/readback verifier yang sah. Tidak ada gate initialization/transisi, backup creation/verification, restore, recovery, import, refresh, build, publish, atau deployment yang dijalankan oleh perubahan ini.

## 4 Desember 2026 — Verified backup evidence reader fake tests PASS

- Pengguna menjalankan `testMantulProductionFactBackupEvidenceReader()` pada 4 Desember 2026 pukul 12.05.41.
- Hasil: `ok:true`, `testOnly:true`, `tests:9`, `failures:[]`, `runtimeIntegrated:false`.
- Pesan test menegaskan tidak ada spreadsheet, gate state, Script Properties, audit ledger, atau production resource yang diakses.
- Dengan demikian seluruh **9/9 fake assertions PASS**; tahap validasi dependency-injected reader selesai.
- Hasil ini tidak membuktikan runtime read terhadap backup sungguhan, real ScriptLock concurrency, endpoint integration, atau ketahanan anti-tamper. Fingerprint tetap consistency checksum, bukan authenticated signature.
- Runtime `inspectMantulProductionFactBackupEvidence()` belum dijalankan. Jangan menjalankannya otomatis; perlu review statis lanjutan dan otorisasi terpisah karena ia membaca metadata workbook source dan backup production.
- Gate initialization/transitions, production restore/recovery, import, refresh, build, publish, dan deployment tetap tidak dilakukan.
- Langkah desain berikutnya: operation evidence record yang mengikat operation ID + source/backup/target identity + manifest fingerprint, fail-closed dan atomik dengan lock singkat. Belum menghubungkan record ke SNAPSHOT/RESTORE/VERIFY/RECOVERY sampai writer serta readback verifier production tersedia.


## 4 Desember 2026 — Maintenance Operation Evidence Record (fake-first; runtime pending)

### Tujuan dan kontrak
- Setelah testMantulProductionFactBackupEvidenceReader() lulus 9/9, ditambahkan fondasi record operasi maintenance yang mengikat satu backup evidence ke satu identitas operasi.
- Record memakai satu slot aktif di Script Properties (MANTUL_MAINTENANCE_OPERATION_EVIDENCE_V1); slot yang sudah terisi tidak dapat ditimpa oleh operasi baru. Tidak ada auto-expiry atau auto-clear.
- Record memuat operationId, sourceId, targetId, backupId, backupName, sourceRevision, backupVerifiedAt, manifestFingerprint, ringkasan sheet P2/P34, waktu pembuatan, dan status awal BACKUP_EVIDENCE_BOUND.
- Validasi menuntut source sesuai ID production yang dipin, target sama dengan source (in-place target), backup berbeda dari source, evidence berstatus BACKUP_CELL_VERIFY_PASS_CURRENT_SOURCE_REVISION_MATCH, operationBinding:null, gateTransitionAllowed:false, serta fingerprint SHA-256 berbentuk 64 karakter hex.
- Pembuatan record hanya diizinkan saat gate MAINTENANCE_READY, tanpa active lease/session, tanpa legacy import token, dan tanpa begin-failure diagnostic. Pemeriksaan dan write/read-back record berlangsung di bawah gate ScriptLock singkat.
- Read helper bersifat read-only dan fail-closed terhadap JSON corrupt atau bentuk record yang tidak valid.
- Record bukan audit ledger, bukan tanda tangan digital, dan bukan anti-tamper guarantee. Checksum tetap consistency checksum; pihak yang memiliki hak edit Script Properties dapat mengubahnya. Slot tunggal dipilih untuk mencegah bukti lintas operasi, bukan sebagai histori audit.

### Implementasi source
- Commit e3ccc9ed29d498608e128ff15cfd935eff813d00 menambahkan di MaintenanceGateAdapter.gs:
  - mantulGateNormalizeOperationEvidenceInput_(): validasi identitas source/target/backup, fingerprint, evidence status, dan P2/P34 verified rows.
  - mantulGateCreateOperationEvidenceWithDeps_(): create-only single slot, gate quiescence checks, lock singkat, dan write/read-back confirmation.
  - mantulGateReadOperationEvidenceWithDeps_(): pembacaan read-only fail-closed.
  - testMantulMaintenanceOperationEvidenceRecord(): 10 fake assertions.
- Belum ada runtime wrapper, menu, endpoint, audit lifecycle integration, gate transition integration, atau consumer RESTORE/VERIFY/RECOVERY. Belum ada record production yang dibuat.
- Helper create menerima hasil evidence sebagai input dependency boundary. Sebelum runtime integration, caller wajib memperoleh evidence dari server-side reader dalam alur yang sama; jangan menerima payload evidence dari browser/client.
- BACKUP_EVIDENCE_BOUND hanya menyatakan identitas bukti backup terikat ke record operasi. Ini bukan persetujuan SNAPSHOT_VERIFIED dan bukan izin restore.

### Validasi berikutnya
1. Jalankan hanya testMantulMaintenanceOperationEvidenceRecord(), target 10/10, fake-only.
2. Jika lulus, lakukan static review atas record contract, lock ordering, validation completeness, dan source sync workflow.
3. Jangan jalankan runtime evidence reader inspectMantulProductionFactBackupEvidence() atau wrapper record runtime (belum tersedia).
4. Jangan menjalankan gate initialization/transitions, CLOSE/QUIESCE/OPEN, restore/recovery, import, refresh, build, publish, atau deployment.
5. SNAPSHOT/RESTORE/VERIFY/RECOVERY belum boleh diintegrasikan: production restore writer dan production full-cell readback verifier masih belum tersedia. Rehearsal testOnly bukan pengganti.

### Batas
- Fake tests tidak membuktikan real Apps Script ScriptLock concurrency, PropertiesService runtime, endpoint integration, atau ketahanan terhadap editor/admin yang memodifikasi property.
- Tidak ada spreadsheet, Script Properties production, audit ledger, cache, trigger, gate state production, atau data production yang diakses/diubah dalam implementasi ini.
- Source commit tercatat; status workflow sinkronisasi Apps Script masih harus diverifikasi secara terpisah. Source sync bukan web-app deployment.


## 4 Desember 2026 — Operation Evidence Record fake-test PASS (10/10) + static review

### Hasil pengujian pengguna
- Pengguna menjalankan `testMantulMaintenanceOperationEvidenceRecord()` pada 4 Desember 2026 pukul 12.31.32.
- Hasil: `ok:true`, `testOnly:true`, `tests:10`, `failures:[]`, `runtimeIntegrated:false`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`.
- Pesan test menegaskan tidak ada Apps Script service, spreadsheet, gate transition, audit ledger, atau production resource yang diakses.
- Dengan demikian **10/10 fake assertions PASS**. Hasil ini tidak membuktikan real ScriptLock concurrency, PropertiesService runtime, endpoint integration, atau anti-tamper.

### Verifikasi source dan workflow
- Source commit `e3ccc9ed29d498608e128ff15cfd935eff813d00` tetap menjadi implementasi yang diuji.
- Handoff commit `de245fa17ad3a297828f13bee26255b36be2aa32`: workflow `47273917659` completed SUCCESS; job `push` SUCCESS; step `Push source to Apps Script` SUCCESS.
- Journal commit `e4f327b35c2af91ce1ae2fefd503fdfb45d39e09`: workflow `47273927391` completed SUCCESS; job `push` SUCCESS; step `Push source to Apps Script` SUCCESS.
- Workflow tersebut menyinkronkan source ke Apps Script, bukan web-app deployment.

### Static review — temuan untuk hardening sebelum runtime
- Create helper melakukan validasi evidence sebelum lock, lalu di bawah lock mensyaratkan phase `MAINTENANCE_READY`, tidak ada lease/session/begin-failure/legacy import token, slot kosong, dan write/read-back property yang identik. Tidak ditemukan pemanggilan runtime atau transisi gate pada fake test.
- Normalizer memeriksa pinned source ID, target in-place, backup berbeda dari source, backup ID, status evidence, fingerprint 64-hex, serta dua sheet P2/P34 dan verifiedRows lengkap.
- Batas yang masih perlu ditutup sebelum runtime wrapper dibuat: read helper saat ini hanya memvalidasi sebagian schema record (belum memvalidasi seluruh field dan struktur sheets secara mendalam); normalizer belum mewajibkan `backupVerifiedAt` dan `backupName` non-empty; validasi fingerprint hanya format, bukan autentikasi; dan evidence object tidak boleh berasal dari client.
- Runtime create wrapper nantinya harus memanggil server-side verified evidence reader dalam request server yang sama, tidak menerima evidence dari browser/client, dan mengikat source revision serta identitas backup/target secara konsisten. Karena source revision bisa berubah setelah pembacaan, alur final juga harus memastikan bukti masih current tepat sebelum record dikomit; gate quiescence bukan bukti anti-tamper atau pencegah external editor.
- Slot tunggal belum memiliki lifecycle terminal/archive/clear. Jangan menambahkan clear otomatis atau expiry; desain penyelesaian/retensi record perlu diputuskan sebelum operasi kedua dapat dilakukan.

### Keputusan dan batas operasional
- Fake-test 10/10 menutup validasi awal, tetapi belum cukup untuk runtime integration. Tahap berikutnya adalah hardening schema/read validation dan menambah fake tests untuk field hilang, sheet duplikat/invalid, malformed rows, dan record tampering; baru setelah itu desain runtime reader-to-record flow.
- Jangan menjalankan `inspectMantulProductionFactBackupEvidence()`, membuat record production, atau menjalankan INITIALIZE/CLOSE/QUIESCE/OPEN, restore/recovery, import, refresh, build, publish, maupun deployment.
- SNAPSHOT/RESTORE/VERIFY/RECOVERY tetap belum boleh diintegrasikan: production in-place restore writer dan production full-cell readback verifier belum tersedia. Rehearsal `testOnly` bukan pengganti.


## 4 Desember 2026 — Operation Evidence Record hardening (fake-first)

### Perubahan source
- Commit `5b33c8f55e27b5108da4b86036e7bdb7e5492a5a` memperketat kontrak evidence record di `MaintenanceGateAdapter.gs`.
- Normalizer sekarang mewajibkan backup name dan verified timestamp, memvalidasi timestamp, menolak row count pecahan/tidak positif, memastikan dua sheet yang diharapkan masing-masing muncul tepat satu kali, dan memastikan `verifiedRows === rows`.
- Validator baru `mantulGateValidateOperationEvidenceRecord_()` memeriksa exact schema (unknown/missing fields ditolak), version/kind/status, operation ID, createdAt, pinned source ID, in-place target, backup berbeda, backupName, sourceRevision, verifiedAt, fingerprint strength, fingerprint format, serta exact P2/P34 sheet structure dan integer row counts.
- Create path menjalankan validator sebelum persist dan tetap write/read-back di bawah gate lock. Read path kini memakai validator yang sama dengan pinned `deps.expectedSourceId`; malformed atau tampered record ditolak fail-closed.
- Checksum masih `CONSISTENCY_CHECKSUM_NOT_AUTHENTICATED`; ini bukan signature, anti-tamper guarantee, atau bukti immutable.

### Fake test tambahan
- `testMantulMaintenanceOperationEvidenceRecord()` diperluas dari 10 menjadi **21 assertions**.
- Tambahan meliputi backupName/verifiedAt kosong, verifiedAt malformed, duplicate sheet, fractional row count, incomplete verified rows, tampered sheet rows, wrong pinned source, invalid createdAt, unknown record field, dan missing source revision.
- Target pengujian manual berikutnya: **21/21 PASS**, tetap fake-only. Tidak ada Apps Script services, spreadsheet, gate state production, audit ledger, atau production resource yang diakses.

### Batas integrasi
- Belum ada runtime wrapper, menu, endpoint, reader-to-record production flow, lifecycle terminal/archive/clear, atau consumer gate transition.
- Jangan menjalankan runtime reader, membuat operation evidence record production, atau menjalankan INITIALIZE/CLOSE/QUIESCE/OPEN, restore/recovery, import, refresh, build, publish, atau deployment.
- Runtime design berikutnya tetap harus memperoleh evidence langsung dari server-side reader (bukan client payload), memverifikasi source revision/currentness dengan tepat, dan mengikat record ke operasi yang sama. Slot tunggal tidak boleh dihapus otomatis.
- SNAPSHOT/RESTORE/VERIFY/RECOVERY tetap belum boleh diintegrasikan: production in-place restore writer dan production full-cell readback verifier belum tersedia.

### Sinkronisasi
- Source commit: `5b33c8f55e27b5108da4b86036e7bdb7e5492a5a`.
- Workflow source `#1205` sedang berjalan saat catatan ini dibuat; status final dan step `Push source to Apps Script` harus diperiksa sebelum menyatakan source sync sukses.
- Source sync bukan web-app deployment.


## 4 Desember 2026 — Koreksi assertion duplicate sheet (fake-only)
- Pengujian manual pukul 13:42:31 menghasilkan `tests:21`, dengan satu failure `DUPLICATE_SHEET_REJECTED`; seluruh 20 assertion lainnya lolos.
- Analisis menunjukkan validator sudah menolak input duplikat. Namun, assertion test mengharapkan error untuk sheet P34, sedangkan validator memeriksa P2 lebih dahulu dan secara benar melempar `MAINTENANCE_OPERATION_EVIDENCE_SHEET_INVALID:P2_OUTLET_FACT`. Jadi kegagalan ada pada ekspektasi test, bukan pada lolosnya duplikasi.
- Assertion diperbaiki agar menerima kode `MAINTENANCE_OPERATION_EVIDENCE_SHEET_INVALID:` untuk kasus duplikat, tanpa mengunci urutan sheet yang diperiksa.
- Source commit koreksi: `b36393324a606489bb13643a898c1ad12fd48b7a`; workflow #1208, run ID `47283535398`. Step `Push source to Apps Script` telah SUCCESS; workflow sedang menyelesaikan langkah cleanup saat catatan dibuat.
- Minta operator menjalankan ulang hanya `testMantulMaintenanceOperationEvidenceRecord()`; target 21/21, `failures:[]`, `runtimeIntegrated:false`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`.
- Tidak ada runtime production, spreadsheet, gate transition, audit ledger, restore, atau deployment yang dijalankan. Tetap jangan mengaktifkan gate atau membuat operation evidence record production.


## 4 Desember 2026 — Operation Evidence Record fake test final PASS
- Operator menjalankan ulang `testMantulMaintenanceOperationEvidenceRecord()` pukul **13:46:55** setelah koreksi assertion duplicate sheet.
- Hasil: `ok:true`, `testOnly:true`, `tests:21`, `failures:[]`, `runtimeIntegrated:false`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`.
- Pesan test mengonfirmasi tidak ada Apps Script service, spreadsheet, gate transition, audit ledger, atau production resource yang diakses.
- Kesimpulan: seluruh 21 fake assertions untuk normalisasi, validasi, persist/readback melalui dependency fake, fail-closed, dan penolakan duplikasi lulus. Ini bukan bukti runtime integration, ScriptLock concurrency, autentikasi fingerprint, ataupun kesiapan operasi production.
- Source fix commit `b36393324a606489bb13643a898c1ad12fd48b7a`; workflow #1208 SUCCESS dan step `Push source to Apps Script` SUCCESS. Handoff/journal correction commit `97a1bd55901d34dd66b07d6bd6d96f38ca480b96` dan `ebf4bb9a9aa28b2677890d3f240d27f7170e652f` masing-masing mengikuti workflow dokumentasi.
- Tahap selanjutnya: desain dan review integrasi server-side reader → source-currentness recheck → create record dalam satu alur server-side. Tidak boleh menerima evidence dari client. Sebelum coding runtime, tentukan cara menghindari race source revision antara reader dan record write, serta lifecycle record tunggal (terminal/archive/clear) tanpa auto-clear.
- Tetap jangan jalankan runtime evidence reader, production record creation, gate initialization/close/quiesce/open, restore/recovery, import, refresh, build, publish, atau deployment. SNAPSHOT/RESTORE/VERIFY/RECOVERY belum boleh diaktifkan.


## 4 Desember 2026 — Desain integrasi server-side + lifecycle Operation Evidence Record (review statis)

### Scope dan status
- Tahap ini adalah desain/review statis saja. Tidak ada perubahan source runtime, Apps Script execution, pembacaan workbook production, pembuatan record production, gate initialization/transisi, restore/recovery, import, refresh, build, publish, atau deployment.
- Baseline test tetap: `testMantulMaintenanceOperationEvidenceRecord()` 21/21 PASS (fake-only). Hasil tersebut tidak membuktikan runtime integration atau real ScriptLock concurrency.

### Temuan currentness yang mengubah desain
- `mantulProdBackupRevision_()` menggunakan `getDatabaseRevision_()`.
- Pada `DataService.gs`, bila Script Property `MANTUL_RAW_REVISION` tersedia, revision berbentuk `controlled:<SALES_LAST_UPDATED>:raw:<MANTUL_RAW_REVISION>`. Jalur ini tidak memasukkan Drive modified time dan tidak membaca isi sel FACT.
- Akibatnya, perubahan manual langsung pada sheet setelah backup diverifikasi dapat tidak tercermin pada revision token apabila perubahan tersebut tidak memperbarui kedua property tersebut. Evidence reader sekarang hanya membandingkan token revision dan metadata sheet; ia tidak membandingkan ulang semua cell source dengan backup.
- Verifier backup awal memang membandingkan full cell values secara bertahap, tetapi itu membuktikan kecocokan pada saat verifikasi berlangsung, bukan bahwa source tidak berubah setelahnya.
- Kesimpulan: revision token saat ini tidak boleh diperlakukan sebagai jaminan currentness/immutability untuk operasi restore. Ini blocker desain yang harus ditutup sebelum runtime record creation.

### Arsitektur integrasi yang direkomendasikan
1. Runtime entrypoint server-side hanya menerima identifier backup dan konteks operator minimum; jangan pernah menerima `backupEvidence`, fingerprint, source revision, sheet summary, atau status verifikasi dari browser/client.
2. Server membuka backup dan memanggil verified evidence reader sendiri. Evidence hasil reader diteruskan langsung ke normalizer/create helper dalam satu eksekusi server-side.
3. Sebelum record commit, lakukan currentness validation yang lebih kuat daripada token saat ini. Pilihan utama: full-cell recompare source FACT terhadap backup dalam batch/chunk, dengan source revision + Drive modified-time sentinel sebelum/sesudah pembandingan. Bila pembandingan belum selesai, ada mismatch, atau sentinel berubah, batalkan dan jangan buat record.
4. Jangan menahan gate ScriptLock selama pembacaan spreadsheet/full-cell compare. Gate lock hanya untuk pemeriksaan phase/blocker dan commit singkat ke Script Properties.
5. Setelah full compare selesai, periksa ulang gate phase, semua lease/session/import blocker, dan source sentinel sebelum commit. Tulis record hanya jika tetap `MAINTENANCE_READY` dan slot kosong; lakukan read-back exact match di bawah lock.
6. Lakukan pemeriksaan sentinel sekali lagi sesudah persist. Jika berubah, record tidak boleh dianggap valid/siap dipakai; tandai sebagai currentness failure melalui prosedur fail-closed yang dirancang khusus, bukan menghapus record secara diam-diam.
7. Gunakan operationId dan fingerprint untuk mengikat backup, target, source revision/sentinel, hasil full-cell comparison, serta waktu verifikasi. Fingerprint tetap consistency checksum, bukan signature/anti-tamper.

### Batas yang tidak boleh disembunyikan
- Gate menahan writer Apps Script yang sudah diintegrasikan, tetapi tidak otomatis mengunci editor manusia atau aplikasi eksternal yang dapat mengedit workbook.
- Bahkan full-cell compare + sentinel sebelum/sesudah memiliki race window setelah pemeriksaan terakhir jika editor eksternal masih dapat menulis. Untuk klaim source stabil selama maintenance, perlu prosedur operasional membatasi/menghentikan akses edit eksternal selama window tersebut, atau sumber harus diperlakukan immutable selama operasi. Jangan mengklaim jaminan mutlak bila kontrol akses eksternal belum diberlakukan.
- Drive modified time hanya sentinel tambahan, bukan bukti kriptografis. Jika full-cell recompare terlalu mahal untuk satu eksekusi, desain harus memakai verifier resumable dengan checkpoint yang terikat pada operationId dan melarang record creation sampai seluruh compare selesai; tidak boleh mengganti dengan metadata-only shortcut.

### Lifecycle single-slot yang direkomendasikan
- Status saat ini `BACKUP_EVIDENCE_BOUND` adalah status aktif/non-terminal. Tidak boleh dihapus atau diarsipkan hanya untuk membuka slot bagi operasi baru.
- Tambahkan lifecycle hanya setelah tahap operasi berikutnya memiliki bukti server-side yang sah. Status terminal harus eksplisit (mis. VERIFIED_COMPLETE atau ABORTED_WITH_EVIDENCE) dan tidak boleh disimpulkan dari ketiadaan lease.
- Penutupan dilakukan dua fase: (a) di bawah lock, ubah record yang cocok persis (operationId + fingerprint + status) menjadi `ARCHIVE_PENDING`; (b) append event arsip dengan eventId deterministik ke operational audit ledger, lalu read-back verifikasi; (c) di bawah lock, baca ulang dan pastikan record masih identik/ARCHIVE_PENDING, baru kosongkan active slot.
- Bila append/read-back ledger gagal atau status ambigu, active slot tetap terisi dan operasi baru ditolak. Retry harus idempotent dengan eventId deterministik; jangan membuat arsip duplikat atau menghapus slot sebelum arsip terbukti ada.
- Operational audit ledger bersifat operational-only, bukan immutable/tamper-proof. Arsip di ledger meningkatkan traceability tetapi tidak mengubah trust level tersebut.
- Jangan menambah TTL, auto-expiry, auto-clear, overwrite, atau fungsi clear generik. Tidak ada lifecycle clear untuk record BACKUP_EVIDENCE_BOUND.

### Fake-first test plan sebelum runtime wrapper
- Source berubah setelah evidence reader pertama: full-cell currentness recheck wajib menolak.
- Source berubah di tengah batch compare: sentinel/revision mismatch wajib menolak dan checkpoint tetap fail-closed.
- Source berubah setelah compare tetapi sebelum commit: pemeriksaan sentinel final wajib menolak.
- Gate phase berubah / lease atau session muncul sebelum commit: create ditolak.
- Client mengirim evidence palsu/field tambahan: runtime contract tidak menerima payload evidence dari client.
- Persist write/read-back mismatch atau exception: hasil tidak boleh menyatakan record sukses.
- Archive append gagal, read-back gagal, retry event yang sama, dan crash sebelum/selepas clear: active slot tidak boleh hilang sebelum archive terverifikasi; retry harus idempotent.
- Uji race nyata ScriptLock/PropertiesService tetap perlu pengujian terpisah; fake tests bukan penggantinya.

### Keputusan tahap berikutnya
- Jangan membuat runtime wrapper dulu. Langkah coding selanjutnya adalah desain/implementasi dependency-injected full-cell currentness verifier dan fake tests, termasuk sentinel drift serta resumable checkpoint bila perlu.
- Setelah verifier lulus fake tests dan static review, baru rancang server-side reader-to-record orchestration. Lifecycle archive/clear diimplementasikan terpisah setelah status terminal dan bukti terminal didefinisikan.
- SNAPSHOT/RESTORE/VERIFY/RECOVERY tetap tidak boleh diintegrasikan sampai production restore writer dan production full-cell readback verifier tersedia.


## 4 Desember 2026 — Full-cell currentness verifier (fake-only; runtime belum terintegrasi)

- File baru `FactCompactionProductionCurrentness.gs` menambahkan `mantulProdCurrentnessCompareWithDeps_(deps, request)`, pure/dependency-injected verifier untuk membandingkan semua cell P2_OUTLET_FACT dan P34_EVENT_FACT source vs backup per batch.
- Verifier memvalidasi tepat dua sheet wajib, sheet ID source/backup, dimensi, header, jumlah row/column, lebar setiap row, dan kesamaan row via JSON comparison. Mismatch langsung fail-closed.
- Sentinel dibaca sebelum dan sesudah full pass. Runtime wrapper belum dibuat; sentinel runtime kelak wajib menggabungkan source revision dan Drive modified-time. Sentinel hanya drift detector, bukan lock/cryptographic proof.
- Batas batch menghasilkan `complete:false`, `evidenceUsable:false`, dan cursor diagnostik. Cursor **tidak boleh** dipakai untuk melanjutkan compare parsial menjadi evidence; pass berikutnya harus mulai ulang dari row 2. Ini sengaja menghindari klaim currentness lintas eksekusi tanpa checkpoint dan freeze yang dirancang.
- Fake test `testMantulProductionFactCurrentnessVerifier()` mencakup full match, cell mismatch, sentinel drift saat pembacaan, source sheet ID mismatch, header mismatch, batch limit/incomplete, dan source=backup rejection. Target 7 assertions.
- Semua hasil helper read-only; `gateTransitionAllowed:false`, `productionMutationAllowed:false`, `evidenceUsable:false`. Tidak ada runtime wrapper, spreadsheet, Script Properties, gate, audit ledger, trigger, atau production resource yang diakses.
- Static review: fungsi tidak memakai Apps Script service secara langsung; semua pembacaan melalui dependency injection. Tetap perlu operator menjalankan fake test dan mengirim log. Belum ada bukti real ScriptLock, Drive modified-time, endpoint, atau full compare terhadap workbook produksi.
- **Next:** jalankan hanya `testMantulProductionFactCurrentnessVerifier()` (target 7/7). Jika PASS, lakukan static review lanjutan untuk desain runtime sentinel dan strategi durasi. Jangan jalankan inspect/currentness runtime, record creation, gate transition, restore, atau operasi produksi.


## 4 Desember 2026 — Investigasi currentness test 6/7 dan koreksi fixture

- Operator menjalankan `testMantulProductionFactCurrentnessVerifier()`: `ok:false`, `tests:7`, satu failure `CELL_MISMATCH_REJECTED`. Semua flag tetap testOnly/read-only; `runtimeIntegrated:false`, `productionResourcesAccessed:false`, gate transition dan production mutation false.
- Akar masalah berada pada fake fixture: source dan backup sebelumnya membaca array data yang sama. Mutasi yang dimaksudkan untuk mensimulasikan backup cell mismatch justru mengubah data bersama, sehingga kedua sisi tetap identik. Verifier tidak terbukti gagal; assertion mismatch tidak valid.
- Koreksi memisahkan `sourceRows` dan `backupRows`; kasus mismatch kini mengubah hanya backup row ke-3. Pesan report juga kini membedakan test PASS dan FAIL, tidak lagi selalu menyatakan passed.
- Source fix commit `3f80565f72e315423c5a69b6b9c8c87fcd1270cc`. Belum ada hasil workflow final pada saat catatan ini dibuat.
- **Next:** setelah source sync workflow dan langkah `Push source to Apps Script` SUCCESS, operator ulangi hanya `testMantulProductionFactCurrentnessVerifier()`; target 7/7 PASS. Tidak ada runtime verifier atau operasi produksi.


## 4 Desember 2026 — Full-cell currentness verifier fake tests PASS

- Pengguna menjalankan `testMantulProductionFactCurrentnessVerifier()` pukul 14:12:18.
- Hasil: `ok:true`, `testOnly:true`, `tests:7`, `failures:[]`.
- Flags: `runtimeIntegrated:false`, `productionResourcesAccessed:false`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`.
- Test fixture SOURCE dan BACKUP telah dipisahkan menjadi array independen. Mutasi mismatch hanya diterapkan pada BACKUP sehingga assertion `CELL_MISMATCH_REJECTED` benar-benar menguji perbandingan dua sisi yang berbeda.
- Static review terhadap `FactCompactionProductionCurrentness.gs`:
  - Pure dependency-injected helper; belum ada runtime wrapper atau akses Apps Script.
  - Memastikan pasangan source/backup berbeda, tepat dua FACT yang diwajibkan, identitas sheet, dimensi, header, panjang range, lebar row, dan kesamaan setiap row melalui pembacaan batch.
  - Sentinel dibaca sebelum dan sesudah seluruh perbandingan. Perubahan sentinel menyebabkan penolakan.
  - Batas batch menghasilkan `complete:false`, `evidenceUsable:false`; cursor hanya diagnostik dan tidak boleh dipakai melanjutkan pass parsial. Perbandingan baru harus dimulai dari awal.
  - Keterbatasan yang disengaja: sentinel bukan lock, bukan snapshot transaksional, dan bukan bukti kriptografis. Perubahan eksternal yang tidak tercermin pada sentinel atau perubahan setelah pemeriksaan akhir tetap merupakan race. Full-cell equality hanya membuktikan kesamaan pada interval pemeriksaan; maintenance window tetap memerlukan write freeze operasional.
- Tidak ada runtime reader, spreadsheet, Script Properties, audit ledger, gate, cache, trigger, import, refresh/build, restore, atau publish yang dijalankan/dimodifikasi.
- Source commit perbaikan fixture: `3f80565`; handoff `bb8d24f`; journal `02d9777`. Test pass ini adalah validasi fake-only atas source yang telah disinkronkan, bukan deployment web app.
- Next: desain dan implementasikan runtime currentness orchestration yang menerima hanya backup ID (bukan evidence dari client), membaca ulang source/backup dan manifest di server, menjalankan full-cell compare dengan batas waktu yang eksplisit, memeriksa gate/blocker sebelum dan sesudah pembacaan, serta mengikat hasil fresh compare ke record secara atomik dalam critical section singkat. Jika full compare tidak selesai dalam satu invocation, jangan membuat evidence; desain resumable harus membuktikan satu snapshot yang konsisten atau tetap menolak evidence. Tetap tidak menjalankan runtime wrapper atau menyentuh produksi tanpa otorisasi eksplisit.


## 4 Desember 2026 — Fake-first server-side currentness orchestration

- Source baru ditambahkan di `FactCompactionProductionCurrentness.gs`: `mantulProdBindCurrentBackupEvidenceWithDeps_(deps, backupSpreadsheetId)`.
- Kontrak caller hanya menerima backup spreadsheet ID. Tidak ada parameter untuk evidence/fingerprint/status dari client.
- Orchestrator dependency-injected:
  1. membaca gate snapshot awal dan mensyaratkan `MAINTENANCE_READY`, nol active leases/sessions, tanpa begin-failure atau legacy import blocker;
  2. membaca ulang verified backup evidence melalui dependency server-side;
  3. meminta full-cell currentness compare;
  4. menolak hasil incomplete, sentinel drift, identity mismatch, atau compare tanpa seluruh flag read-only;
  5. membaca gate snapshot kedua dan menolak blocker/generation drift;
  6. membuat fingerprint binding baru dari backup manifest fingerprint + sentinel + jumlah row/batch + ringkasan sheet;
  7. menyerahkan input yang dibentuk server ke dependency create-record.
- Dependency `createOperationEvidence` pada integrasi nyata wajib memanggil adapter record creator yang mengambil ScriptLock sendiri dan secara atomik memeriksa ulang phase `MAINTENANCE_READY`, active leases/sessions, begin-failure diagnostic, legacy import token, slot kosong, serta read-back property. Pemeriksaan gate snapshot di orchestrator hanya early rejection; bukan pengganti lock tersebut.
- Helper mengembalikan `gateTransitionAllowed:false` dan `productionMutationAllowed:false`. Tidak ada runtime wrapper, menu, endpoint, Script Properties write, spreadsheet open/read, audit write, gate transition, atau production resource access.
- Fake test baru `testMantulProductionCurrentnessOrchestration()` berisi 9 assertion: happy path server-read/compare/bind, missing ID, gate blocker sebelum compare, client evidence ditolak, incomplete compare, sentinel drift, gate blocker setelah compare, gate generation drift, dan create-record unconfirmed.
- Penting: fake suite belum dijalankan oleh pengguna. Jangan integrasikan runtime wrapper sampai hasil 9/9 PASS dan static review selesai.
- Batas race: perubahan eksternal setelah compare/sentinel dan sebelum commit record tetap tidak dapat dieliminasi oleh revision sentinel saja. Maintenance write freeze tetap prasyarat operasional. Fingerprint adalah consistency checksum, bukan authenticated signature.
- Belum ada lifecycle archive/clear. Slot tunggal tetap tidak dapat ditimpa; jangan menghapus record untuk membuka slot.
- Source commit: `49cae313202528b36589d31eae236462026f39e4`. Belum ada workflow status yang diklaim pada saat catatan ini ditulis.
- Next: jalankan static review source + test helper, sinkronkan handoff/journal, pastikan workflow source push SUCCESS, lalu minta pengguna menjalankan hanya `testMantulProductionCurrentnessOrchestration()`. Tidak ada runtime currentness reader, operation record creation, gate transition, restore, import, refresh/build, atau publish.


## 4 Desember 2026 — Orchestration input contract hardening

- Pengguna menjalankan `testMantulProductionCurrentnessOrchestration()` pukul 14:21:35: `ok:false`, 9 tests, hanya `CLIENT_EVIDENCE_NOT_AN_INPUT` gagal. Flags tetap `runtimeIntegrated:false`, `productionResourcesAccessed:false`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`.
- Akar masalah: orchestrator mengubah argumen dengan `String(backupSpreadsheetId || '')`. Objek client berisi `{backupSpreadsheetId, evidence}` menjadi string `[object Object]`, sehingga tidak ditolak di validasi tipe/ID awal. Ia kemudian gagal di pembacaan evidence, tetapi assertion mensyaratkan penolakan langsung sebagai input tidak valid.
- Perbaikan di `FactCompactionProductionCurrentness.gs`: argumen sekarang wajib primitive string; objek, angka, null, dan tipe lain langsung ditolak dengan `CURRENTNESS_BACKUP_ID_REQUIRED`. String kosong/whitespace juga ditolak. Evidence tetap hanya dibaca ulang oleh dependency server-side.
- Source commit `a2847ee2f91f2363e049a8ead07b0a8004be402f`; workflow #1228 / run `47288644965` completed SUCCESS, job `push` SUCCESS, step `Push source to Apps Script` SUCCESS.
- Belum ada hasil retest setelah hardening ini. **Next:** pengguna jalankan ulang hanya `testMantulProductionCurrentnessOrchestration()`, target 9/9 PASS. Belum ada runtime wrapper, operation evidence record produksi, gate transition, restore, atau production mutation.


## 4 Desember 2026 — Fake currentness orchestration lulus 9/9

- Pengguna menjalankan `testMantulProductionCurrentnessOrchestration()` pukul 14:24:33: `ok:true`, `tests:9`, `failures:[]`.
- Safety flags: `runtimeIntegrated:false`, `productionResourcesAccessed:false`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`. Pesan test memastikan tidak ada Apps Script service, spreadsheet, gate, audit ledger, atau resource produksi yang diakses.
- Hasil ini mengonfirmasi fake-first orchestration menguji server-side evidence read, full-cell compare, gate/blocker checks sebelum dan sesudah compare, client evidence ditolak sebagai input, sentinel/generation drift ditolak, dan create-record yang tidak terkonfirmasi ditolak.
- Source input-hardening commit `a2847ee2f91f2363e049a8ead07b0a8004be402f`; workflow #1228 / run `47288644965` SUCCESS, termasuk step `Push source to Apps Script` SUCCESS. Handoff input-hardening commit `0639553c1dd9de03c49e55a981aa73c743d56d38`; journal commit `c52ece111f87ec65ae129c3970fae61b7f6f27ee`.
- **Next:** static review end-to-end atas kontrak output reader, full-cell comparator, orchestrator, dan adapter record creator; khususnya kesesuaian field evidence/sheet summary, atomic lock recheck, failure semantics, dan race boundaries. Setelah review baru rencanakan runtime adapter dengan fake tests tambahan. Belum ada runtime wrapper, operation evidence record produksi, gate transition, restore writer/verifier, atau mutasi produksi.
- Jangan jalankan fungsi runtime evidence binding atau reader produksi sebelum review dan otorisasi eksplisit. Tidak ada deployment web app.


## 4 Desember 2026 — Currentness binding hardening (fake-first; retest pending)

- Static review end-to-end atas backup evidence reader, full-cell comparator, orchestration helper, dan operation-evidence adapter menemukan dua celah validasi pada orchestration:
  1. Snapshot gate tidak mewajibkan token generation. Jika field tidak tersedia di kedua snapshot, perbandingan string kosong dapat lolos tanpa mendeteksi transisi gate.
  2. Hasil compare belum memvalidasi ringkasan dua sheet, jumlah row per sheet, total row dibanding evidence backup, serta batch count sebelum fingerprint binding dibuat.
- Source FactCompactionProductionCurrentness.gs diperketat pada commit 880defaa4da0a0cd2926949848d2612ccb3edd60 dan 569e0e6ff980de68a8a45d4092d9e7bbe3c3d22e:
  - Gate snapshot sekarang wajib menyediakan generation berupa string non-kosong; generation awal dan akhir harus identik.
  - Evidence harus memuat tepat P2_OUTLET_FACT/P2 dan P34_EVENT_FACT/P34, dengan row count integer positif dan verifiedRows sama dengan rows.
  - Compare harus selesai, sentinel stabil, total rows sama dengan jumlah rows evidence, batch count integer positif, serta kedua ringkasan sheet harus cocok penuh (rows === comparedRows === evidence.rows).
  - Ditambahkan tiga fake assertions: missing gate generation ditolak, sheet summary tidak lengkap ditolak, dan batch count invalid ditolak. Target suite kini 12 assertions.
- Kontrak runtime yang akan datang harus membentuk generation dari state gate yang dibaca atomik di bawah ScriptLock, minimal kombinasi version/phase/transitionCount/lastAction. MaintenanceGateCore menyimpan transitionCount dan lastAction; status publik saat ini belum mengembalikan generation. Jangan gunakan timestamp bebas atau nilai dari client.
- Static review mengonfirmasi adapter record creator mengunci ulang gate dan memeriksa phase MAINTENANCE_READY, semua lease/session, begin-failure, legacy import token, slot tunggal, lalu write/read-back. Namun record saat ini hanya menyimpan satu fingerprint pada field manifestFingerprint; orchestration memasukkan binding fingerprint di sana sehingga fingerprint manifest asli dan detail compare tidak tersimpan terpisah. Sebelum runtime integration, desain schema evidence perlu memisahkan manifest fingerprint asli dari currentness-binding fingerprint dan menyimpan ringkasan compare yang tervalidasi.
- Belum ada runtime wrapper untuk currentness reader/comparator/orchestrator. Sentinel runtime belum dipasang; harus menggabungkan sumber perubahan yang relevan dan tetap dianggap drift detector, bukan lock/snapshot transaksional. Full-cell compare tetap membutuhkan write freeze operasional.
- Hasil test orchestration sebelumnya 9/9 PASS adalah untuk source sebelum hardening ini; operator perlu menjalankan ulang testMantulProductionCurrentnessOrchestration() dengan target 12/12 PASS. Jangan menjalankan inspectMantulProductionFactBackupEvidence(), runtime binding, membuat record production, gate transition, restore/recovery, import, refresh/build, publish, atau deployment.
- Source workflow untuk commit 880defaa4da0a0cd2926949848d2612ccb3edd60 (run 47289820538) dan commit 569e0e6ff980de68a8a45d4092d9e7bbe3c3d22e (run 47289855341) masih berjalan saat catatan ini dibuat; status akhir dan step Push source to Apps Script wajib diverifikasi sebelum menyatakan source sync sukses.


## 4 Desember 2026 — Currentness orchestration 12/12 PASS dan pemisahan fingerprint (fake-first)

- Log operator pukul 14:33:31 untuk `testMantulProductionCurrentnessOrchestration()`: `ok:true`, `testOnly:true`, `tests:12`, `failures:[]`; `runtimeIntegrated:false`, `productionResourcesAccessed:false`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`.
- 12 assertion mencakup happy path, input ID invalid/client evidence, gate generation wajib, blocker sebelum/sesudah compare, incomplete compare, sentinel drift, ketidakcocokan sheet summary, batch count invalid, gate generation drift, dan create record tidak terkonfirmasi.
- Setelah 12/12 PASS, static review menegaskan masalah representasi bukti: orchestration sebelumnya menimpa `manifestFingerprint` dari backup manifest dengan fingerprint binding hasil currentness compare. Ini mencampur dua bukti yang berbeda.
- Source diperbarui untuk record schema version 2:
  - `manifestFingerprint` tetap fingerprint asli dari manifest backup.
  - `currentnessBindingFingerprint` menyimpan fingerprint hasil binding currentness yang terpisah.
  - `currentness` menyimpan sentinel awal/akhir, rowsCompared, batchesCompared, dan ringkasan dua sheet yang sudah divalidasi.
  - Adapter normalizer dan strict record validator memeriksa kedua fingerprint, sentinel stabil, jumlah row total, dan setiap sheet summary. Record tidak menerima field tambahan yang tidak dikenal.
  - Orchestrator mengirim evidence backup tanpa menimpa fingerprint manifest; hasil compare dibawa sebagai currentness terpisah. Konfirmasi create memeriksa `currentnessBindingFingerprint`.
- Fake-only test `testMantulMaintenanceOperationEvidenceRecord()` bertambah dari 21 menjadi target 26 assertions, termasuk pemisahan fingerprint, currentness wajib, tamper fingerprint, tamper row summary, dan sentinel drift. Test orchestration tetap target 12 assertions dengan fixture callback disesuaikan ke schema baru.
- Source commits: adapter `806ed627af3cc1cea6481423c34309db50d0daac`; currentness orchestration `738d9702beecbd72c2273187640a8fea95e2341c`. Workflow adapter #1239 (run `47290406324`) dan currentness #1240 (run `47290412188`) masih berjalan saat catatan dibuat; verifikasi final workflow dan step `Push source to Apps Script` sebelum menginstruksikan test.
- Operator berikutnya, setelah source push SUCCESS, jalankan hanya dua fake suites: `testMantulMaintenanceOperationEvidenceRecord()` (target 26/26) dan `testMantulProductionCurrentnessOrchestration()` (target 12/12). Jangan jalankan runtime reader, runtime binding, create record production, gate transition, restore/recovery, import, refresh/build, publish, atau deployment.
- Fingerprint tetap consistency checksum, bukan tanda tangan/authenticated proof. Tidak ada runtime integration atau production resource access.

## 4 Desember 2026 — Recompute currentness binding fingerprint (fake-first, belum diuji operator)

- Menindaklanjuti hasil operator pukul 14:37:49: `testMantulMaintenanceOperationEvidenceRecord()` gagal pada `TAMPERED_CURRENTNESS_FINGERPRINT_REJECTED` (25/26). Penyebab: validator hanya memeriksa format hex 64 karakter, belum menghitung ulang fingerprint dari payload.
- Source diperbaiki:
  - Menambahkan builder payload kanonis `mantulGateOperationEvidenceBindingPayload_()` untuk sourceId, backupId, manifest fingerprint, sentinel, row/batch count, dan ringkasan dua sheet.
  - `mantulGateValidateOperationEvidenceRecord_()` sekarang menerima digest dependency, menghitung ulang fingerprint dari payload record, dan menolak mismatch.
  - Jalur create dan read sama-sama memakai validasi recompute.
  - Orchestrator membangun fingerprint melalui payload kanonis yang sama, dengan proyeksi sheet yang sama seperti record.
  - Fake fixture memakai digest deterministik khusus test dan menghasilkan fingerprint sesuai payload; tidak menggunakan layanan Apps Script.
- Source commits:
  - Adapter validator: `8588f4f959dced10fb137ad64274bfcc21fc2e48` — workflow run `47291210049`, overall SUCCESS, step `Push source to Apps Script` SUCCESS.
  - Orchestrator payload: `da98071f7f13d98bf5dd47c2ec19d90da1361bd4` — workflow run `47291216548`, overall SUCCESS, step push SUCCESS.
  - Read-path recompute: `036d7a47dae3a8a068d9ee223fd7bc8b7d076e32` — workflow run `47291260758`, overall SUCCESS, step push SUCCESS.
  - Fixture diselaraskan: `f152ab761cba314ee14d0f059db235d8b2ca58f1` — workflow run `47291389961`, overall SUCCESS, step push SUCCESS.
- **Belum ada hasil tes pasca-patch.** Operator harus menjalankan ulang hanya dua fake suites setelah source push ini: `testMantulMaintenanceOperationEvidenceRecord()` target 26/26 dan `testMantulProductionCurrentnessOrchestration()` target 12/12.
- Batas keselamatan: tidak ada runtime wrapper/integrasi baru, pembacaan spreadsheet, perubahan gate, audit ledger, restore, import, refresh/build, publish, atau deployment. `mantulGateSha256Hex_()` adalah helper SHA-256 untuk integrasi runtime berikutnya; jalur fake test menginjeksi digest deterministik.
- Fingerprint adalah checksum konsistensi, bukan signature/authentication. Recompute mendeteksi perubahan payload yang tidak diikuti perhitungan ulang fingerprint; tidak membuktikan autentisitas terhadap pihak yang dapat mengubah keduanya.

## 4 Desember 2026 — Fake evidence/currentness hardening PASS 38/38

- Operator menjalankan ulang dua suite setelah patch fingerprint recompute:
  - 14:44:56 `testMantulMaintenanceOperationEvidenceRecord()`: `ok:true`, `tests:26`, `failures:[]`.
  - 14:45:22 `testMantulProductionCurrentnessOrchestration()`: `ok:true`, `tests:12`, `failures:[]`.
- Total 38/38 assertion PASS. Kedua suite menyatakan `runtimeIntegrated:false`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`; orchestration juga `productionResourcesAccessed:false`. Tidak ada Apps Script service, spreadsheet, gate, audit ledger, atau resource produksi yang diakses.
- Hasil ini mengonfirmasi kontrak dependency-injected/fake saja. **Belum membuktikan runtime adapter, ScriptLock concurrency nyata, spreadsheet readback, atau operasi produksi.**
- Tahap selanjutnya sebelum integrasi runtime: desain dan review kontrak dependency adapter terpercaya. Wajib ada pembacaan gate snapshot atomik/terkunci untuk generation, server-side reader backup evidence, full-cell currentness comparator dengan batas race yang didokumentasikan, dan record creator yang melakukan recheck MAINTENANCE_READY + blocker di dalam ScriptLock. Tidak boleh ada client-supplied evidence/generation.
- Operation Evidence Record masih single-slot tanpa lifecycle/archive/clear. Jangan tambah TTL atau auto-clear; lifecycle archive harus dirancang terpisah dan fail-closed sebelum record bisa dibersihkan.
- Belum ada production restore writer/readback verifier, jadi bukti backup/currentness ini **belum** cukup untuk SNAPSHOT_VERIFIED, RESTORE_START, VERIFY_PASS, RECOVERY_VERIFIED, atau OPEN.
- Larangan tetap: jangan jalankan runtime reader/binding/create, gate transition, restore/recovery, import, refresh/build, publish, atau deployment tanpa izin eksplisit.

## 4 Desember 2026 — Atomic evidence gate snapshot adapter (fake-first)

- Setelah dua suite evidence/currentness lulus 38/38, ditambahkan `mantulGateEvidenceSnapshotWithDeps_(deps)` di `MaintenanceGateAdapter.gs`.
- Helper mengambil satu snapshot di bawah ScriptLock yang sama: phase, jumlah active leases, jumlah session, legacy FULL/MONTHLY token, begin-failure blocker, dan generation kanonis dari version/phase/transitionCount/lastAction.
- Lease/session JSON divalidasi; record corrupt menyebabkan fail-closed. Helper mengembalikan `readOnly:true`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`.
- Ditambahkan `testMantulGateEvidenceSnapshotAdapter()` dengan target 8 assertion fake-only: no blockers, lease count, session count, legacy token, begin-failure, corrupt lease, corrupt session, generation change.
- Source commits: `5cfe2bf8b766c57cf02a573bc97ba63eb7134719` dan logger guard `589008a5b43d96356dd240d51cafe916b0beb8e2`. Workflow runs `47292111158` dan `47292161276` keduanya completed SUCCESS; langkah `Push source to Apps Script` SUCCESS.
- **Operator test belum dijalankan.** Jalankan hanya `testMantulGateEvidenceSnapshotAdapter()` target 8/8. Tidak perlu mengulang dua suite 26/26 dan 12/12 yang sudah PASS.
- Helper masih dependency-injected; tidak ada runtime wrapper atau pemanggilan `mantulGateRuntimeDeps_()`. Tidak ada Script Properties/ScriptLock/Spreadsheet service yang disentuh oleh test selain fake properties/lock.
- Generation adalah consistency token non-cryptographic, bukan bukti autentikasi. Snapshot atomic hanya untuk Script Properties yang dibaca di bawah ScriptLock; tidak membuktikan keadaan spreadsheet atau Drive atomik.
- Setelah snapshot test lulus, tahap desain berikutnya adalah adapter runtime read-only untuk backup evidence + full-cell compare, tetap tanpa endpoint/client exposure. Record creator harus memakai adapter ScriptLock yang sama dan mengulang blocker check secara atomik.

## 4 Desember 2026 — Evidence Gate Snapshot adapter PASS 8/8; total fake suite 46/46

- Operator menjalankan `testMantulGateEvidenceSnapshotAdapter()` pukul 14:56:53: `ok:true`, `tests:8`, `failures:[]`.
- Output mengonfirmasi `testOnly:true`, `runtimeIntegrated:false`, `productionResourcesAccessed:false`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`. Tidak ada Apps Script service, spreadsheet, gate, audit ledger, atau resource produksi diakses.
- Rekap suite fake terbaru: Operation Evidence Record 26/26 + Currentness Orchestration 12/12 + Evidence Gate Snapshot 8/8 = **46/46 PASS**.
- Catatan review kontrak: snapshot gate membaca state, lease/session, blocker, dan generation dalam ScriptLock; create record tetap punya lock/check blocker sendiri. Orchestrator saat ini membandingkan generation sebelum/sesudah full compare, tetapi atomic recheck generation terhadap snapshot awal belum menjadi syarat di dalam create helper. Perlu ditambahkan sebelum runtime composition agar gate transition away-and-back tidak lolos hanya karena phase kembali MAINTENANCE_READY.
- Tahap desain/runtime berikutnya (belum diimplementasikan): satu server-side adapter read-only yang hanya menerima primitive `backupSpreadsheetId`, membangun dependency runtime internal dari `SpreadsheetApp`, `PropertiesService`, `LockService`, `Utilities`, dan konstanta source/spec yang dipin; menjalankan backup manifest reader dan full-cell comparator; mengambil gate snapshot sebelum/sesudah; lalu mengembalikan evidence diagnostic saja. Tidak boleh mengekspos endpoint/client, menerima evidence/generation dari client, membuat Operation Evidence Record, atau mengubah gate.
- Sentinel/currentness perlu dokumentasi batas race: `MANTUL_RAW_REVISION` saja tidak menangkap direct edits; sentinel Drive/metadata tetap bukan transaksi atomik atas seluruh cells. Gate lock hanya melindungi state Script Properties, bukan edit spreadsheet manual. Karena itu, runtime reader harus mensyaratkan `MAINTENANCE_READY`, zero blockers, stable gate generation, full compare complete, dan tetap menyatakan checksum non-authenticated; tidak ada transisi gate.
- Sebelum operasi bind record, hardening tambahan: pass expected gate generation ke record creator dan bandingkan generation di dalam lock yang sama saat menyimpan, selain phase/blocker check. Ini mencegah perubahan gate di antara snapshot akhir dan record write.
- Belum ada runtime adapter baru, endpoint/menu, production read, record creation, gate transition, restore/recovery, import, refresh/build, publish, atau deployment. Tidak ada izin untuk menjalankannya.


## 4 Desember 2026 — Atomic generation recheck pada Operation Evidence creator (fake-first; retest pending)

- Menindaklanjuti review setelah Evidence Gate Snapshot 8/8 PASS: creator sebelumnya mengunci ScriptLock dan memeriksa phase/blocker, tetapi tidak membandingkan generation yang dipakai orchestrator sebelum full-cell compare. Phase yang berubah lalu kembali ke MAINTENANCE_READY berpotensi lolos.
- `MaintenanceGateAdapter.gs`:
  - Menambahkan `mantulGateEvidenceGenerationFromState_(state)` sebagai satu builder generation kanonis dari version, phase, transitionCount, dan lastAction; helper memvalidasi state dan dipakai snapshot atomik serta creator.
  - `mantulGateCreateOperationEvidenceWithDeps_(deps,input,expectedGeneration)` kini mewajibkan expected generation non-empty dan menghitung generation ulang dari gate state di dalam ScriptLock yang sama sebelum phase/blocker/slot check dan write/read-back.
  - Mismatch ditolak dengan `MAINTENANCE_OPERATION_EVIDENCE_GATE_GENERATION_CHANGED`; expected generation kosong ditolak dengan `MAINTENANCE_OPERATION_EVIDENCE_GENERATION_REQUIRED`.
  - Fake tests ditambah tiga assertion: expected generation wajib, generation cocok diterima, dan generation lama ditolak walau phase sudah kembali MAINTENANCE_READY setelah transitionCount/lastAction berubah. Target suite berubah 26 menjadi 29.
- `FactCompactionProductionCurrentness.gs` meneruskan generation snapshot awal ke callback create-record sebagai argumen kedua. Orchestrator fake test memverifikasi generation `G1` benar-benar diteruskan. Snapshot akhir tetap harus cocok dengan snapshot awal sebelum callback dipanggil.
- Source commits: adapter `5241090fbcb506047d1d94ab398afba3416a746c`; orchestrator `45cace671ebfcb10c349759daeeda673ecacd328`; test fixture blocker `908d1c43e145a0698f7d7792ac73e50a97a1a5b7`. Workflow source runs `47293914813` dan `47293948953` masih berjalan saat catatan dibuat; wajib verifikasi status akhir serta step Push source to Apps Script sebelum test operator.
- Static review saat patch: snapshot dan creator memakai builder generation yang sama; creator melakukan recheck di bawah lock; orchestration mengirim generation snapshot awal; tes fase balik tetap READY mencakup transisi away-and-back. Fake test target sekarang 29 assertion untuk record dan 12 untuk orchestration.
- Belum ada runtime wrapper/endpoint/menu, tidak ada operation record produksi, gate transition, restore/recovery, import, refresh/build, publish, atau deployment. Belum ada real ScriptLock concurrency test. Tidak ada production resource diakses.
- **Next:** setelah source push SUCCESS, operator jalankan hanya `testMantulMaintenanceOperationEvidenceRecord()` (target 29/29) dan `testMantulProductionCurrentnessOrchestration()` (target 12/12). Snapshot suite 8/8 dan sebelumnya 38/38 tidak perlu diulang kecuali perubahan berikutnya menyentuh kontraknya. Jangan menjalankan runtime reader/binding/create atau operasi produksi.
- Batas: generation adalah consistency token non-cryptographic dan hanya melindungi gate state Script Properties yang dibaca di bawah ScriptLock; tidak mengunci edit spreadsheet/Drive. Maintenance write freeze dan sentinel drift limits tetap berlaku. Fingerprint tetap bukan signature.


## 4 Desember 2026 — Atomic generation recheck PASS; fake suite 41/41

- Operator menjalankan dua suite setelah source push atomic generation recheck:
  - 15:06:04 `testMantulMaintenanceOperationEvidenceRecord()`: `ok:true`, `tests:29`, `failures:[]`.
  - 15:06:36 `testMantulProductionCurrentnessOrchestration()`: `ok:true`, `tests:12`, `failures:[]`.
- Total tahap ini **41/41 PASS**. Kedua suite tetap `runtimeIntegrated:false`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`; orchestration `productionResourcesAccessed:false`. Tidak ada Apps Script service, spreadsheet, gate, audit ledger, atau production resource diakses.
- Atomic generation check sekarang diwajibkan di creator: expected generation diteruskan dari initial gate snapshot; creator menghitung ulang generation dari gate state di dalam ScriptLock, membandingkannya sebelum menyimpan record, dan menolak drift termasuk phase yang kembali MAINTENANCE_READY setelah transisi. Ini masih fake lock; belum membuktikan concurrency ScriptLock nyata.
- Source changes: `MaintenanceGateAdapter.gs` generation helper + creator check; `FactCompactionProductionCurrentness.gs` orchestrator passes expected generation. Source workflow runs `47293914813` dan `47293948953` completed SUCCESS; masing-masing exact step `Push source to Apps Script` SUCCESS. Handoff/journal sync dari patch sebelumnya: handoff `1677aabce6d90ac0085d7540163f009f3ed7a826`, journal `2469422f262d3732afe8541ce8ee2e4176d2cdf8`; docs workflows perlu status dicek terpisah.
- Static review awal runtime composition: backup evidence reader runtime yang sudah ada (`inspectMantulProductionFactBackupEvidence`) membuka production source dan backup secara read-only; currentness comparator masih DI-only dan belum ada runtime reader orchestration. Gate snapshot DI-only sudah mengambil state/blocker di bawah ScriptLock. Runtime adapter berikutnya harus menjadi satu fungsi server-side read-only dengan input primitive backup ID saja; jangan menerima evidence/spec/generation dari client.
- Kontrak yang wajib sebelum runtime wrapper dibuat: source ID dan P2/P34 specs dipin dari konstanta server; backup evidence dibaca fresh; full-cell compare memakai sheet IDs/dimensions/headers yang berasal dari manifest terverifikasi; sentinel harus mencakup revision token dan Drive modified timestamp/metadata sebagai drift detector (tetap bukan lock/atomic snapshot); gate snapshot awal/akhir harus MAINTENANCE_READY, zero blockers, generation identik; seluruh output `readOnly:true`, `evidenceUsable:false`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`. Runtime wrapper tidak membuat operation record, tidak mengubah gate, tidak menulis audit, tidak expose RPC/menu/client endpoint.
- **Belum dibuat atau dijalankan runtime adapter.** Jangan jalankan `inspectMantulProductionFactBackupEvidence`, currentness runtime wrapper, evidence binding/creator, gate transition, restore/recovery, import, refresh/build, publish, atau deployment tanpa izin eksplisit. Belum ada production resource diakses.
- Next: final review desain runtime dependency adapter, khususnya deriving expected sheet IDs/dimensions from fresh manifest evidence, sentinel semantics, and read-only guarantees; lalu implement wrapper server-side tanpa menjalankannya. Tambahkan fake contract tests untuk input primitive-only, gate blocked/drift, incomplete compare, no record creation, and safety flags. Baru setelah source push sukses minta operator menjalankan fake suite.
- Safety limits: generation is non-cryptographic and protects only gate state read under ScriptLock. Revision/Drive metadata sentinels cannot guarantee detection of every manual edit or atomic full-cell snapshot. Fingerprints are consistency checksums, not signatures. Operation evidence remains single-slot with no archive/clear lifecycle. No production restore writer or readback verifier exists.


## 4 Desember 2026 — Read-only backup/currentness adapter ditambahkan (fake retest pending)

- Menindaklanjuti 41/41 PASS pada Operation Evidence Record 29/29 dan Currentness Orchestration 12/12, ditambahkan diagnostic adapter baru di `FactCompactionProductionCurrentness.gs`.
- `mantulProdInspectCurrentBackupReadinessWithDeps_(deps, backupSpreadsheetId)`:
  - Menerima hanya primitive string backup ID; evidence/spec/source ID/generation tidak diterima dari caller.
  - Mengambil gate snapshot awal dan akhir melalui dependency; wajib `MAINTENANCE_READY`, nol lease/session, tidak ada begin-failure/legacy import blocker, generation non-empty dan sama, serta snapshot menyatakan read-only/no transition/no mutation.
  - Membaca backup evidence fresh; source ID harus cocok dengan konstanta server; backup ID harus sama dengan input; manifest fingerprint harus SHA-256 format dan strength tetap non-authenticated.
  - Sheet locator/dimensi/header dibangun dari evidence manifest yang baru dibaca dan dicocokkan dengan pinned `MANTUL_PROD_BACKUP_SPECS_`; tepat dua sheet P2/P34.
  - Menjalankan full-cell compare; wajib complete, row count/batch count/sheet summaries cocok, sentinel start/end stabil, dan seluruh safety flags false.
  - Hasil hanya diagnostic: `readOnly:true`, `evidenceUsable:false`, `operationEvidenceCreated:false`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`. Tidak ada creator dependency, audit write, gate mutation, cache, trigger, import, refresh, publish, atau deployment.
- `FactCompactionProductionBackup.gs` evidence output kini menyertakan source/backup sheet IDs, lastRow/lastColumn, headers yang berasal dari manifest fresh untuk comparator; fingerprint manifest asal tetap dipertahankan.
- Ditambahkan editor-invoked wrapper `inspectMantulProductionBackupCurrentnessReadOnly(backupSpreadsheetId)`, bukan doGet/RPC/menu/trigger. Wrapper membuka source + backup read-only, menggunakan ScriptProperties/ScriptLock untuk gate snapshot, SpreadsheetApp untuk metadata/cell reads, DriveApp lastUpdated + source revision sebagai sentinel best-effort, dan SHA-256 helper. Wrapper belum dijalankan.
- Batch compare menggunakan `MANTUL_PROD_BACKUP_BATCH_ROWS_` (1000). Full pass tetap berpotensi timeout; tidak ada checkpoint/continuation di wrapper ini. Jika runtime pass tidak selesai, hasil tidak boleh dipakai dan tidak ada evidence/record yang dibuat. Jangan mengulang dari cursor parsial sebagai bukti lengkap.
- Fake contract test baru: `testMantulProductionBackupCurrentnessReadOnlyAdapter()`, target 8/8. Meliputi successful read-only contract/no record, non-primitive input, gate blocker before evidence read, gate generation drift, incomplete compare, sentinel drift, tampered manifest sheet locator, dan tidak adanya creator dependency.
- Source commits: backup metadata `f4089504c3c6ddb50b6b18dbc688d99c531cba05`; read-only adapter/test `5e03bd10832265af941992d3216ce9a570a593cf`; batch size alignment `0a9ad1287d917e8bbb7af60f101fa14968ea02d8`. Workflow source push untuk adapter/batch alignment harus diperiksa sampai exact step `Push source to Apps Script` SUCCESS sebelum operator menjalankan fake test.
- **Operator test berikutnya hanya** `testMantulProductionBackupCurrentnessReadOnlyAdapter()` target 8/8 setelah push source SUCCESS. Test fake tidak membuka spreadsheet/Drive/ScriptProperties/ScriptLock dan tidak mengakses production resources. Jangan menjalankan `inspectMantulProductionBackupCurrentnessReadOnly()` atau `inspectMantulProductionFactBackupEvidence()` dulu.
- Review batas: Drive modified timestamp dan revision token adalah drift detector best-effort, bukan lock, transaction, atau jaminan mendeteksi setiap direct edit. Gate ScriptLock hanya melindungi Script Properties, bukan spreadsheet/Drive. Fingerprint/checksum bukan signature. Wrapper full compare belum dibuktikan runtime performance atau real service behavior. No production restore writer/readback verifier exists; tidak cukup untuk SNAPSHOT_VERIFIED/RESTORE_START/VERIFY_PASS/RECOVERY_VERIFIED/OPEN.

- Review tambahan: wrapper sekarang menunda `SpreadsheetApp.openById` untuk source/backup sampai gate snapshot awal menyatakan inspection diizinkan. Gate tidak siap/korup berarti fungsi berhenti sebelum membuka spreadsheet. Commit hardening lazy-open: `50c0b5b66eab4498499ca4933d8d17c6bae8f82a`.


## 4 Desember 2026 — Perbaikan fake test locator sheet ID

- Operator menjalankan `testMantulProductionBackupCurrentnessReadOnlyAdapter()`: 8 test, 1 gagal yaitu `TAMPERED_MANIFEST_SHEET_LOCATOR_REJECTED`; tujuh lainnya lolos. Report menegaskan `testOnly:true`, `productionResourcesAccessed:false`, `operationEvidenceCreated:false`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`.
- Root cause: validator menggunakan `Number.isSafeInteger(sheetId)` tetapi tidak menolak nilai 0. Angka 0 adalah safe integer, padahal sheet ID valid harus positif. Fixture merusak `backupSheetId=0`, namun lolos pemeriksaan tipe/range.
- Patch `FactCompactionProductionCurrentness.gs`: sekarang `sourceSheetId` dan `backupSheetId` harus safe integer dan `>=1`. Tidak mengubah runtime wrapper, operasi production, gate, atau alur evidence.
- Commit patch: `5f5b108d31b8dc3dd2ec37340d99e38f4e20fdf5`.
- Tes ulang yang diminta: `testMantulProductionBackupCurrentnessReadOnlyAdapter()`, target 8/8 PASS. Jangan jalankan wrapper `inspectMantulProductionBackupCurrentnessReadOnly()` sampai fake test lulus dan static review selesai.


## 4 Desember 2026 — Read-only backup/currentness adapter fake test PASS 8/8

- Operator menjalankan ulang `testMantulProductionBackupCurrentnessReadOnlyAdapter()` pukul 15:18:56: `ok:true`, `tests:8`, `failures:[]`.
- Report menegaskan `testOnly:true`, `runtimeIntegrated:false`, `productionResourcesAccessed:false`, `operationEvidenceCreated:false`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`. Tidak ada Apps Script service, spreadsheet, gate, audit ledger, atau production resource yang diakses.
- Root-cause fix sheet locator ID positif kini terverifikasi oleh fake test; hasil adapter test 8/8 PASS.
- Static review pada source terbaru:
  - Runtime wrapper hanya menerima primitive backup ID; source ID/spec berasal dari konstanta server.
  - Gate snapshot dilakukan sebelum spreadsheet dibuka; gate snapshot memakai ScriptLock dan fail-closed pada corrupt lease/session.
  - Evidence reader hanya membaca manifest/metadata/revision dan menghitung checksum; currentness comparator hanya membaca metadata dan nilai sel.
  - Wrapper tidak memanggil Operation Evidence creator, audit append, gate transition, cache, trigger, import, refresh/build, publish, atau deployment.
  - Gate generation diperiksa sebelum dan sesudah compare; full-cell compare mewajibkan seluruh row/batch/sheet summary cocok dan sentinel stabil.
- Static review bukan runtime verification. Sentinel revision + Drive lastUpdated tetap drift detector best-effort, bukan atomic snapshot/lock; edit manual yang race atau tidak mengubah sentinel secara terdeteksi tetap menjadi batas. Fingerprint bukan signature/authentication.
- Full compare membaca dua FACT pada batch 1000 rows dan belum punya checkpoint/continuation; potensi timeout tetap ada. Bila wrapper gagal/timeout, tidak ada hasil parsial yang boleh dipakai sebagai bukti lengkap; ulangi hanya setelah gate dan write freeze diperiksa ulang.
- **Jangan jalankan wrapper runtime secara otomatis.** `inspectMantulProductionBackupCurrentnessReadOnly(backupSpreadsheetId)` akan membuka spreadsheet produksi + backup dan membaca seluruh sel P2/P34 serta metadata Drive. Minta izin eksplisit operator sebelum menjalankannya.
- Tahap berikutnya: bila operator menyetujui production read-only inspection, verifikasi dulu gate benar-benar `MAINTENANCE_READY`, nol lease/session/import blocker, dan maintenance write freeze aktif; kemudian jalankan hanya wrapper diagnostic tersebut. Hasilnya tetap tidak boleh dipakai untuk transisi gate/restore karena belum ada production restore writer dan full readback verifier.


## 4 Desember 2026 — Operator entrypoint untuk backup currentness inspection

- Menambahkan fungsi editor `runMantulProductionBackupCurrentnessInspection()` pada `FactCompactionProductionCurrentness.gs`. Fungsi ini memanggil `inspectMantulProductionBackupCurrentnessReadOnly()` memakai backup ID yang dipin di server-side source, sehingga operator tidak perlu copy-paste ID atau menambahkan wrapper manual.
- Fungsi hanya menjalankan diagnostic read-only: membaca evidence backup dan membandingkan seluruh cell P2/P34. Tidak membuat Operation Evidence, tidak menulis audit ledger, tidak mengubah maintenance gate, tidak menjalankan restore/recovery, import, refresh/build, publish, atau deployment.
- Source commit: `69546d0516400c6fd712b70a705c53cd8852af19`.
- Workflow source-to-Apps-Script #1277 / run `47297826093` completed SUCCESS; job `push` SUCCESS dan step `Push source to Apps Script` SUCCESS.
- Fake test read-only adapter terakhir tetap 8/8 PASS dari operator pada 15:18:56. Penambahan wrapper tidak mengubah comparator, evidence reader, atau fake test.
- Operator cukup memilih `runMantulProductionBackupCurrentnessInspection` pada dropdown Apps Script dan menjalankan sekali. Sebelum eksekusi, hentikan sementara import, refresh/build, dan manual write selama seluruh pemeriksaan. Jangan mengubah gate secara manual. Jika gate menolak atau pemeriksaan timeout/gagal, kirim log lengkap dan jangan pakai hasil parsial sebagai bukti.
- Hasil yang sukses hanya membuktikan kesamaan pada invocation tersebut; sentinel revision/Drive adalah drift detector best-effort, bukan atomic lock/signature. `evidenceUsable:false`, `operationEvidenceCreated:false`, `gateTransitionAllowed:false`, dan `productionMutationAllowed:false` tetap wajib.
- Production restore writer dan readback verifier belum tersedia. Tidak ada dasar untuk SNAPSHOT_VERIFIED/RESTORE_START/VERIFY_PASS/RECOVERY_VERIFIED/OPEN. Tidak ada web-app deployment.


## 4 Desember 2026 — Audited gate initialization entrypoint siap

- Production read-only currentness inspection berhenti pada `MAINTENANCE_GATE_NOT_INITIALIZED` saat gate snapshot awal. Karena gate-first, wrapper berhenti sebelum membuka source/backup spreadsheet; tidak ada currentness compare atau production mutation.
- Menambahkan editor entrypoint `runMantulInitializeMaintenanceGate()` di `MaintenanceGateAdapter.gs`. Entry point menjalankan hanya audited INITIALIZE via `mantulGateInitialize_()`, dengan actor identity dari ActiveUser/EffectiveUser yang harus cocok dan ada di allowlist, reason tetap, exact confirmation, audit AUTHORIZED/STARTED/SUCCEEDED/FAILED. Tidak menutup admission, tidak quiesce, tidak membuka spreadsheet.
- Gate initializer menolak bila state/marker sudah ada/partial atau residual lease/session/legacy import token/begin-failure diagnostic ditemukan. Jika berhasil, fase awal adalah OPEN. Karena itu jangan mulai import/refresh/build/manual write; lanjutkan close admission segera setelah hasil initialize diverifikasi.
- Source commit `76474d7cb7280ac94179be57951c912c49bfdc4e`; workflow #1280 / run `47298717287` SUCCESS, termasuk step `Push source to Apps Script` SUCCESS.
- Operator next action: setelah source sync, pilih `runMantulInitializeMaintenanceGate` dan jalankan satu kali. Kirim log lengkap. Jangan jalankan initializer ulang bila ada error audit/outcome ambiguity atau bila gate ternyata sudah terbentuk; inspect status dan audit terlebih dahulu.
- Setelah inisialisasi sukses terverifikasi, langkah berikutnya adalah audited CLOSE lalu QUIESCE. QUIESCE dapat berhenti pada QUIESCING jika lease/session masih aktif; jangan menghapus blocker manual. Gate `MAINTENANCE_READY` baru tercapai setelah zero active leases/import sessions.
- Hasil initialization bukan bukti backup currentness dan tidak mengizinkan restore. Production restore writer/readback verifier tetap belum ada. No deployment.


## 4 Desember 2026 — Audited CLOSE / QUIESCE editor entrypoints

- Operator menjalankan `runMantulInitializeMaintenanceGate()` pukul 15:39:12 dan melaporkan `ok:true`, action `INITIALIZE`, gate phase `OPEN`, `initialized:true`, actor tersedia, serta `auditOutcomeRecorded:true`. Ini memverifikasi state awal gate dan lifecycle audit initialization; belum menutup admission.
- Static review branch terbaru mengonfirmasi helper audited mutator sudah tersedia:
  - `mantulGateCloseAdmission_()` mengikat request ke action tetap CLOSE, menjalankan operator identity/allowlist, menulis AUTHORIZED dan STARTED sebelum transisi, lalu SUCCEEDED/FAILED setelah callback.
  - `mantulGateQuiesce_()` melakukan lifecycle audit terpisah untuk QUIESCE.
  - CLOSE berpindah dari OPEN ke CLOSING dan tidak menghapus lease/session. Admission baru ditolak, sedangkan pekerjaan yang sudah admitted dapat drain.
  - QUIESCE menghitung lease dan import session di bawah ScriptLock. Jika masih ada blocker, phase menjadi/bertahan QUIESCING; MAINTENANCE_READY hanya jika nol active leases dan nol active import sessions.
- Ditambahkan editor entrypoint:
  - `runMantulCloseMaintenanceGate()`: hanya audited CLOSE; melaporkan phase, activeLeases, activeImportSessions, audit event, dan instruksi tahap berikutnya.
  - `runMantulQuiesceMaintenanceGate()`: hanya audited QUIESCE; melaporkan apakah `MAINTENANCE_READY` tercapai. Jika blocker ada, tidak menghapus blocker dan meminta operator menunggu drain lalu menjalankan QUIESCE lagi setelah review.
- Kedua wrapper tidak menerima actor/action/reason dari client, tidak mengubah spreadsheet, tidak menjalankan import/refresh/build, tidak membuat trigger, tidak menjalankan backup/currentness, restore, atau deployment.
- Source commit: `c471da9b317bdd475f0d660ac2c2cb8751ae4352`. Workflow source push harus diverifikasi hingga exact step `Push source to Apps Script` SUCCESS sebelum operator menjalankan entrypoint.
- Operator next action: setelah source sync sukses dan refresh Apps Script editor, jalankan hanya `runMantulCloseMaintenanceGate()`. Kirim log lengkap. Jangan jalankan QUIESCE sebelum CLOSE berhasil diverifikasi.
- Jika CLOSE menunjukkan active lease/import session, biarkan proses yang sudah admitted selesai melalui jalur normal. Jangan menghapus lease/session, mengubah Script Properties manual, atau memaksa QUIESCE. Sesudah CLOSE terverifikasi, jalankan `runMantulQuiesceMaintenanceGate()`; jika hasilnya QUIESCING dengan blocker, kirim log dan lakukan review sebelum percobaan berikutnya.
- Tidak ada gate CLOSE/QUIESCE yang dijalankan oleh assistant. Tidak ada production spreadsheet yang diubah. Initialization yang berhasil tetap fase OPEN sampai operator menjalankan CLOSE.
- Batas: operational audit ledger bersifat `OPERATIONAL_ONLY_NOT_IMMUTABLE`; ActiveUser/EffectiveUser equality + allowlist adalah defense-in-depth, bukan trust boundary terhadap project editor lain. No web-app deployment.


## 4 Desember 2026 — Operator CLOSE result verified

- Operator menjalankan `runMantulCloseMaintenanceGate()` pukul 15:44:10.
- Result: `ok:true`, `action:CLOSE`, phase `CLOSING`, `activeLeases:0`, `activeImportSessions:0`, `blockers:[]`, `auditOutcomeRecorded:true`.
- Audit event ID: `a3034f8c-fbff-45ca-9b3c-105622fe76e3`; actor reported `reriolov4@gmail.com`.
- Kesimpulan: admission baru sudah ditutup dan tidak ada lease/import session aktif pada snapshot CLOSE. Ini belum sama dengan `MAINTENANCE_READY`; QUIESCE masih harus dijalankan secara terpisah dan diaudit.
- Next operator action: jalankan `runMantulQuiesceMaintenanceGate()` setelah refresh editor. Kirim log lengkap. Jangan jalankan backup/currentness inspection sebelum hasil QUIESCE membuktikan phase `MAINTENANCE_READY` dan readiness true.
- Tidak ada lease/session yang dihapus manual; tidak ada spreadsheet/data produksi yang diubah oleh tindakan CLOSE.


## 4 Desember 2026 — Operator QUIESCE result verified

- Operator menjalankan `runMantulQuiesceMaintenanceGate()` pukul 15:46:05.
- Result: `ok:true`, `action:QUIESCE`, phase `MAINTENANCE_READY`, `ready:true`, `maintenanceReady:true`, `blockers:[]`, `activeLeases:0`, `activeImportSessions:0`, `auditOutcomeRecorded:true`.
- Audit event ID: `29d040a2-caa5-489f-98f5-710ce379bce7`; actor reported `reriolov4@gmail.com`.
- Bersama initialization OPEN dan CLOSE CLOSING sebelumnya, urutan gate sekarang: INITIALIZED -> CLOSE -> QUIESCE -> MAINTENANCE_READY. Tidak ada blocker yang tersisa pada snapshot QUIESCE.
- Gate MAINTENANCE_READY hanya menyatakan admission/lease/import-session quiescence di bawah gate. Ini bukan bukti tidak ada edit manual langsung ke spreadsheet/Drive; operator wajib mempertahankan write freeze termasuk edit manual selama pemeriksaan.
- Read-only backup/currentness runtime inspection telah mendapat otorisasi eksplisit sebelumnya dari operator. Boleh dilanjutkan dengan fungsi `runMantulProductionBackupCurrentnessInspection()` setelah memastikan tidak ada edit manual, import, refresh/build atau proses penulis lain. Fungsi ini gate-first dan read-only; jika gagal/timeout/incomplete, hasil tidak boleh dipakai sebagai evidence dan jangan retry dengan cursor parsial.
- Inspeksi tersebut tidak membuat Operation Evidence, tidak melakukan gate transition, tidak restore/recovery, dan tidak mengubah data produksi. Hasil lengkap perlu diperiksa sebelum desain langkah selanjutnya.
- Tidak ada restore writer atau production readback verifier yang tersedia/tervalidasi; tidak boleh menyimpulkan restore readiness dari inspeksi currentness.
- No deployment dilakukan.


## 4 Desember 2026 — Audited Operation Evidence binding entrypoint ditambahkan

- Operator melaporkan hasil runtime `runMantulProductionBackupCurrentnessInspection()` pukul 15:50:23: `ok:true`, `ready:true`, `readOnly:true`, seluruh 216.907 baris P2/P34 dibandingkan dalam 218 batch, sentinel start/end identik, gate generation tetap `MAINTENANCE_READY`. Hasil ini hanya diagnostic; `evidenceUsable:false`, `operationEvidenceCreated:false`, `gateTransitionAllowed:false`, dan `productionMutationAllowed:false`.
- Implementasi tahap berikutnya ditambahkan:
  - Operator action allowlist kini memuat action tetap `BIND_BACKUP_EVIDENCE`.
  - `mantulProdRunAuditedOperationEvidenceBindingWithDeps_()` menjalankan lifecycle AUTHORIZED/STARTED/SUCCEEDED/FAILED, preflight slot single-record sebelum full compare, server-side bind, lalu readback record dan verifikasi operationId/backupId.
  - `mantulProdOperationEvidenceRuntimeDeps_()` membangun dependencies runtime server-side. Backup ID dan source ID dipin di source; bukti backup dibaca fresh; currentness compare membaca full-cell P2/P34; creator tetap melakukan pemeriksaan generation dan blocker secara atomik di ScriptLock.
  - Editor entrypoint baru: `runMantulBindProductionBackupEvidence()`. Tidak terhubung ke doGet/RPC/menu/trigger.
  - Fake lifecycle suite baru: `testMantulProductionOperationEvidenceBindingLifecycle()`, target 7 assertions.
- Mutasi yang dapat dilakukan oleh entrypoint hanya membuat satu Operation Evidence Record di Script Properties dan menambah baris audit operasional. Tidak ada perubahan cell/sheet produksi, gate phase, import, cache, trigger, refresh/build, publish, atau deployment.
- Existing operation evidence slot bersifat single-slot dan tidak boleh ditimpa. Wrapper membaca slot lebih dahulu sebelum menjalankan full compare. Jika slot sudah terisi, fungsi berhenti tanpa membandingkan ulang. Jika hasil runtime ambigu, audit terminal gagal, atau timeout, jangan retry; periksa record dan audit ledger terlebih dahulu.
- Source commits:
  - Adapter action allowlist: `82410c2ff1272f52dd81372edd0608c0671b1097`; workflow #1290 / run `47301894911` completed SUCCESS, exact step `Push source to Apps Script` SUCCESS.
  - Runtime entrypoint/lifecycle: `6b519230a7c6346d530ac9465ade88796126517e`; workflow #1291 / run `47301902760` completed SUCCESS, exact step `Push source to Apps Script` SUCCESS.
- Fake test baru belum dijalankan operator. Setelah refresh Apps Script editor, jalankan hanya fake suites berikut sebelum runtime entrypoint:
  1. `testMantulProductionOperationEvidenceBindingLifecycle()` — target 7/7.
  2. `testMantulMaintenanceOperationEvidenceRecord()` — target 29/29.
  3. `testMantulProductionCurrentnessOrchestration()` — target 12/12.
  4. `testMantulProductionBackupCurrentnessReadOnlyAdapter()` — target 8/8.
  Semua suite fake; tidak boleh mengakses spreadsheet, Drive, gate, audit ledger, atau resource produksi.
- **Jangan jalankan `runMantulBindProductionBackupEvidence()` sebelum semua fake suite lulus dan hasilnya direview.** Entry point runtime melakukan full-cell read terhadap 216.907 baris, menulis audit lifecycle, dan membuat record Script Properties. Maintenance write freeze wajib tetap aktif. Gate harus masih `MAINTENANCE_READY`, tanpa blocker.
- Bila runtime binding sukses, hasil yang diharapkan: action `BIND_BACKUP_EVIDENCE`, audit lifecycle tercatat, operation record dapat dibaca ulang, rowsCompared 216.907, gate tetap `MAINTENANCE_READY`, dan kedua flag gate transition/production mutation false. Ini hanya mengikat bukti backup/currentness; tidak menyatakan restore siap.
- Operational audit ledger tetap `OPERATIONAL_ONLY_NOT_IMMUTABLE`; fingerprint adalah consistency checksum, bukan signature/authentication; revision/Drive sentinels bukan atomic snapshot. Production restore writer dan full-cell post-restore verifier tetap belum tersedia.
- No restore, gate transition, import, refresh/build, publish, atau deployment dilakukan pada tahap ini.


## 4 Desember 2026 — Fake test Operation Evidence binding 56/56 PASS

- Operator menjalankan empat suite fake pada 16:00:18–16:02:23 dan seluruhnya lulus tanpa failure:
  - `testMantulProductionOperationEvidenceBindingLifecycle()`: 7/7.
  - `testMantulMaintenanceOperationEvidenceRecord()`: 29/29.
  - `testMantulProductionCurrentnessOrchestration()`: 12/12.
  - `testMantulProductionBackupCurrentnessReadOnlyAdapter()`: 8/8.
- Total 56/56 assertions PASS. Keempat laporan menyatakan testOnly true; tidak mengakses production resources; tidak membuat Operation Evidence; tidak melakukan gate transition atau production mutation.
- Ini melengkapi review fake layer untuk binding lifecycle, record schema/integrity, orchestration currentness, dan read-only backup/currentness adapter. Fake tests bukan bukti runtime Apps Script/ScriptLock concurrency atau production spreadsheet integration.
- Entry point runtime `runMantulBindProductionBackupEvidence()` sudah tersedia dan source push workflow #1291 berhasil. Belum dijalankan pada runtime. Sebelum operator menjalankannya, pastikan maintenance write freeze eksternal tetap aktif dan tidak ada manual/external edits atau writer pada source/backup. Fungsi akan memeriksa gate generation dan blocker di server-side; bila gate tidak lagi `MAINTENANCE_READY`, proses harus gagal tertutup.
- Runtime binding akan menulis satu Operation Evidence Record di Script Properties dan lifecycle audit rows. Tidak mengubah FACT cells/sheets dan tidak mentransisikan gate. Karena ini mutasi persistent state + audit, jalankan hanya sebagai tindakan operator yang disengaja; setelah start/timeout/hasil ambigu jangan retry sebelum memeriksa record dan audit ledger.
- Jika berhasil, verifikasi output: action `BIND_BACKUP_EVIDENCE`, `auditOutcomeRecorded:true`, operationId terisi, backup ID yang dipin, rowsCompared 216.907, gate tetap `MAINTENANCE_READY`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`. Lakukan readback audit/record bila output tidak tegas.
- Batasan belum berubah: audit ledger bukan immutable, fingerprint bukan authenticated, sentinels bukan atomic snapshot. Production restore writer dan full-cell post-restore verifier belum tersedia. Belum ada restore, gate transition, import, refresh/build, publish, atau deployment.


## 4 Desember 2026 — Operation Evidence binding runtime PASS; in-place restore planner (fake-first)

### Runtime result from operator
- Operator menjalankan `runMantulBindProductionBackupEvidence()` pukul 16:08:43.
- Hasil: `ok:true`, action `BIND_BACKUP_EVIDENCE`, audit event `68db94b7-b4c3-4c0b-bbf9-7ed539092e67`, actor tersedia, `auditOutcomeRecorded:true`.
- Operation ID: `dac8c2f5-724a-45b4-8334-543a54f84a52`; backup ID sesuai backup produksi yang dipin; `rowsCompared:216907`.
- `gateTransitionAllowed:false` dan `productionMutationAllowed:false`. Pesan runtime mengonfirmasi hanya Script Properties dan operational audit ledger yang ditulis. Tidak ada production spreadsheet atau gate transition.
- Status tetap `MAINTENANCE_READY`; external/manual write freeze tetap wajib. Binding bukan restore readiness dan bukan izin membuka gate.

### Static review dan keputusan strategi restore
- Meninjau `FactCompactionProductionRestore.gs`, terutama `inspectMantulProductionRestoreReadiness()`, rehearsal replacement-copy, dan in-place rehearsal writer/verifier.
- Replacement-copy preflight sebelumnya menghitung 12,668,450 current grid cells + 5,639,634 copied replacement cells = 18,308,084 proyeksi terhadap batas 10,000,000 yang dipakai preflight. Menambah dua tab FACT sementara di production ditolak.
- In-place rehearsal yang sudah ada menulis backup values ke tab target yang sama dengan `setValues` per batch, mempertahankan sheetId, dan tidak menghapus/membuat tab selama fase restore. Namun seluruh fungsi tersebut tetap test-only; tidak boleh diarahkan ke production.
- Keputusan desain: calon production writer harus in-place, tidak menyalin/menghapus/membuat tab atau menambah grid. Harus memverifikasi sheetId asli, `maxRows`/`maxColumns` cukup untuk backup, menulis header + data ke tab yang sama, membersihkan hanya tail dalam kolom FACT bila lebih panjang, dan menolak bila kapasitas/identitas tidak cocok.
- Checkpoint restore harus menjadi record terpisah dari single-slot Operation Evidence. Gunakan worker lease persisten fail-closed tanpa TTL auto-clear, lock kritis singkat, replay batch deterministik hanya setelah binding/checkpoint dibaca ulang, dan audit per start/continuation/completion.
- Full-cell verifier harus independen dari writer cursor, membandingkan seluruh cell/header/dimensi dan sheetId. Timeout/incomplete bukan PASS. Gate tidak boleh dibuka otomatis.
- Nuansa penting: existing `mantulProdBackupReadVerifiedEvidenceWithDeps_` juga mensyaratkan dimensi live source sama dengan manifest. Reader itu tidak cocok dipakai setelah live FACT berubah; production path memerlukan backup-only reader yang memvalidasi manifest + tab backup tanpa mengharuskan dimensi source saat ini tetap sama.

### Artefak source dan desain
- Dokumen desain baru: `PRODUCTION_RESTORE_DESIGN.md` — strategy, backup-only reader requirement, in-place capacity guards, session/lease/checkpoint, gate lifecycle, verifier, test sequence, dan exclusions.
- Source baru: `FactCompactionProductionRestoreCore.gs` berisi pure dependency-injected `mantulProdRestoreBuildInPlacePlanWithDeps_(deps)` dan fake-only `testMantulProductionRestoreInPlacePlanner()`.
- Planner hanya menghasilkan rencana read-only. Ia memeriksa gate `MAINTENANCE_READY`/zero blockers/generation, Operation Evidence, backup manifest fingerprint/status, source revision + bound sentinel, sheet identities/schema/row counts, serta grid allocation. Rencana menyatakan zero additional grid cells, no resize, no sheet create/delete, dan kedua safety flags false.
- Belum ada backup-only runtime reader, restore session store, worker lease, production writer, independent production verifier, runtime entrypoint, atau gate transition. Planner bukan otorisasi restore.
- Source commit terakhir planner: `3610cddac73c2feec09fffaf67e4cc81e71aee46`; workflow #1301 / run `47305345754` masih berjalan saat handoff ini ditulis. Jangan jalankan test sampai workflow selesai SUCCESS dan exact step `Push source to Apps Script` SUCCESS.
- Design doc commit `ee578ac843c364212ffe898bb9bdf73e05639d69`; workflow #1300 / run `47305245072` completed SUCCESS, exact step `Push source to Apps Script` SUCCESS. Ini source sync, bukan web-app deployment.

### Next operator validation
- Setelah workflow #1301 sukses dan Apps Script editor di-refresh, jalankan hanya `testMantulProductionRestoreInPlacePlanner()`; target 13/13 PASS, seluruhnya fake-only.
- Kirim log lengkap. Jangan jalankan fungsi restore/preflight production, gate transition, restore writer, import, refresh/build, publish, deployment, atau perubahan manual apa pun pada source/backup/FACT.
- Jika test gagal, perbaiki planner/test saja dan ulangi fake test. Setelah planner lulus, tahap berikutnya adalah implementasi backup-only reader (fake-first), bukan writer runtime.


## 4 Desember 2026 — Planner test diagnosis and schema correction

- Operator ran `testMantulProductionRestoreInPlacePlanner()` at 16:22:41. Result: `ok:false`, 13 tests, 9 failures. It was explicitly fake-only: `runtimeIntegrated:false`, `productionResourcesAccessed:false`, no gate transition and no production mutation.
- Root cause found by comparing `FactCompactionProductionRestoreCore.gs` with the actual persisted record contract in `mantulGateNormalizeOperationEvidenceInput_` and `mantulGateValidateOperationEvidenceRecord_` in `MaintenanceGateAdapter.gs`:
  1. The fixture omitted persisted fields `createdAt`, `backupName`, `backupVerifiedAt`, `fingerprintStrength`, and `currentness.batchesCompared`.
  2. It omitted `currentness.sheets`, whose entries are `{name, rows, comparedRows}`.
  3. It omitted `kind` on persisted `record.sheets` entries.
  4. The verified backup reader returns `backup.sheets[].rows`, not `dataRows`.
  These caused the first valid-plan path to fail at Operation Evidence structural validation; downstream tests then observed the wrong earlier error instead of the expected fingerprint/revision/sentinel/target-capacity error.
- Corrected the fake fixture to match the persisted Operation Evidence v2 schema and actual verified backup evidence result schema. Planner now reads backup `rows` and validates required persisted metadata, both currentness sheet summaries, and each record sheet's kind/row summary.
- Added a required `validateOperationEvidence(record)` dependency to the pure planner. The future runtime adapter must wire this to the existing strict server-side Operation Evidence validator with digest recomputation; a structurally plausible record alone is insufficient.
- No production adapter or writer was added. This is still a pure planner and fake-only test suite. The test must be rerun by operator only after the latest source sync workflow succeeds.
- Next: wait for source push success, then rerun only `testMantulProductionRestoreInPlacePlanner()`. Do not start any production restore, preflight mutation, gate transition, or import/refresh/build operation.


## 4 Desember 2026 — In-place planner 13/13 PASS; backup-only reader implemented (fake-first)

### Operator validation
- Operator menjalankan `testMantulProductionRestoreInPlacePlanner()` pukul 16:26:19.
- Hasil `ok:true`, 13/13 PASS, `failures:[]`.
- Test menegaskan `runtimeIntegrated:false`, `productionResourcesAccessed:false`, `gateTransitionAllowed:false`, dan `productionMutationAllowed:false`.
- Tidak ada Apps Script service, spreadsheet, gate, audit ledger, atau production resource yang diakses.
- Ini memvalidasi pure planner pada kontrak fake. Belum membuktikan runtime adapter atau kesiapan restore.

### Implementasi tahap berikut: backup-only evidence reader
- Ditambahkan file `FactCompactionProductionBackupOnlyReader.gs`.
- Fungsi pure DI: `mantulProdRestoreReadBackupOnlyEvidenceWithDeps_(deps, backupSpreadsheetId)`.
- Reader memvalidasi pinned source/backup identity, manifest version/kind/phase, backup ID/name, source revision before/after di manifest, verification checkpoint, exact dua sheet FACT, kind, row/column counts, verifiedRows, headers, backup sheet IDs/dimensions/headers, dan fingerprint.
- Secara sengaja reader **tidak membaca spreadsheet source**, tidak membandingkan dimensi live source, dan tidak menyatakan current source revision masih sama. Itu diperlukan karena in-place restore dapat mengubah dimensi live FACT; backup yang valid harus tetap dapat dibaca secara independen dari kondisi live.
- Evidence status khusus: `BACKUP_CELL_VERIFY_PASS_BACKUP_ONLY`. Fingerprint tetap consistency checksum non-authenticated.
- Planner diperbarui untuk menerima status backup-only, lalu tetap melakukan pemeriksaan source revision dan bound sentinel secara terpisah sebelum menyusun plan. Jadi backup-only reader tidak menggantikan currentness drift check planner.
- Reader mengembalikan `currentSourceRevisionChecked:false`, `sourceDimensionsChecked:false`, `gateTransitionAllowed:false`, dan `productionMutationAllowed:false`.
- Fake-only suite baru: `testMantulProductionRestoreBackupOnlyEvidenceReader()`, target 13 tests. Belum dijalankan operator.
- Tidak ada runtime adapter, Apps Script service wiring, Script Properties, audit, gate transition, writer, atau production spreadsheet access yang ditambahkan.

### Next operator validation
Setelah workflow source push untuk commit terbaru selesai SUCCESS dan exact step `Push source to Apps Script` SUCCESS, refresh Apps Script editor dan jalankan dua fake-only tests:
1. `testMantulProductionRestoreBackupOnlyEvidenceReader()` — target 13/13 PASS.
2. `testMantulProductionRestoreInPlacePlanner()` — target 13/13 PASS terhadap status evidence backup-only terbaru.

Kirim kedua log. Jangan jalankan runtime backup reader, restore preflight terhadap production, restore writer, gate transition, import, refresh/build, publish, deployment, atau perubahan manual pada source/backup/FACT. Gate tetap `MAINTENANCE_READY` dan external/manual write freeze tetap aktif.


## 4 Desember 2026 — Backup-only reader fake-test fixture correction

### Operator result and diagnosis
- Operator menjalankan `testMantulProductionRestoreBackupOnlyEvidenceReader()` pukul 16:35:40: `ok:false`, 13 tests, dengan dua failure: `EMPTY_ID_REJECTED` dan `DUPLICATE_SHEET_REJECTED`.
- Hasil tetap fake-only: `runtimeIntegrated:false`, `productionResourcesAccessed:false`, `sourceSpreadsheetAccessed:false`, `gateTransitionAllowed:false`, dan `productionMutationAllowed:false`.
- Audit terhadap source di branch menemukan kedua failure berasal dari assertion/fixture test, bukan alasan untuk melonggarkan validasi reader:
  1. Assertion empty ID memakai helper `rejects()` yang selalu mengirim literal `BACKUP-1`; jadi test tidak pernah mengirim ID kosong. Test diganti agar memanggil reader dengan whitespace-only ID, memeriksa error `ID_REQUIRED`, dan memastikan digest tidak dijalankan.
  2. Duplicate fixture mengganti nama sheet kedua menjadi `P2_OUTLET_FACT`. Reader memeriksa P2 terlebih dahulu dan dengan benar menemukan dua match untuk P2, sehingga error yang benar adalah `SHEET_SET_INVALID_P2_OUTLET_FACT`, bukan P34. Ekspektasi test diperbaiki; validasi reader tidak dilonggarkan.
- Tidak ada perubahan pada aturan manifest, identity, exact sheet set, header, row counts, verified rows, fingerprint, maupun planner.

### Source change
- Commit: `97e15b5aacd08327eb92b7b659f3dfba90ec8a3d` — `Fix backup-only reader test inputs and duplicate expectation`.
- Perubahan hanya pada fake-test assertions dalam `FactCompactionProductionBackupOnlyReader.gs`; reader production logic tetap sama.
- Source push workflow otomatis berjalan pada push ke branch ini. Status workflow dan exact step `Push source to Apps Script` harus diverifikasi sebelum operator menjalankan tes ulang.

### Next
1. Verifikasi workflow source push commit tersebut: workflow SUCCESS dan step `Push source to Apps Script` SUCCESS.
2. Setelah source sync terkonfirmasi, refresh Apps Script editor lalu jalankan `testMantulProductionRestoreBackupOnlyEvidenceReader()` (target 13/13) dan `testMantulProductionRestoreInPlacePlanner()` (target 13/13).
3. Kirim kedua log. Tetap jangan jalankan runtime restore, restore writer, gate transition, import, refresh/build, publish, atau deployment. Gate tetap `MAINTENANCE_READY`; external/manual write freeze tetap aktif.
4. Belum ada runtime restore adapter, writer, independent verifier, session store, worker lease, atau production restore readiness.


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


## 4 Desember 2026 — Koreksi sequencing fake test restore session (38 assertions)

### Operator result and diagnosis
- Operator menjalankan `testMantulProductionRestoreSessionOrchestrator()` pukul 17:33:17: `ok:false`, 38 tests, dengan dua failure: `TAIL_CLEAR_FOLLOWS_DATA_WRITE` dan `SECOND_SHEET_STARTS_AFTER_FIRST_COMPLETE`.
- Report memastikan pengujian fake-only: `runtimeIntegrated:false`, `productionResourcesAccessed:false`, `spreadsheetAccessed:false`, `scriptPropertiesAccessed:false`, `lockServiceAccessed:false`, `auditLedgerAccessed:false`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`.
- Audit state-machine dan urutan batch menunjukkan kedua failure berasal dari jumlah iterasi test:
  1. Fixture P2 hanya membutuhkan satu batch `WRITE_VALUES` (row 1–3), lalu satu batch `CLEAR_TAIL` (row 4–5). Test sebelumnya mengonfirmasi dua batch sebelum memeriksa batch berikutnya, sehingga yang diperiksa sudah batch P34.
  2. Setelah dua batch P2 tersebut, batch ketiga memang batch `WRITE_VALUES` P34. Test sebelumnya mengonfirmasi tiga batch lalu meminta batch keempat; sesi sudah COMPLETE sehingga `batch:null` adalah hasil yang benar.
- Tidak ditemukan alasan untuk mengubah algoritme pemilihan batch, cursor, urutan sheet, receipt validation, atau fail-closed checks. Validasi inti dipertahankan.

### Source correction
- File: `FactCompactionProductionRestoreSessionCore.gs`.
- Hanya loop fixture/assertion disesuaikan:
  - Dua loop pada pengujian tail-clear: 2 iterasi menjadi 1, agar memeriksa CLEAR_TAIL setelah tepat satu WRITE_VALUES.
  - Loop pengujian perpindahan sheet: 3 iterasi menjadi 2, agar memeriksa P34 setelah P2 selesai dan sebelum P34 dikonfirmasi.
- Jumlah suite tetap 38 assertions. Tidak ada perubahan runtime logic atau permission flags.
- Source commit: `296bee5d7029c58910c9f69748a24114152f12ed` — `Fix restore session orchestration test batch sequencing`.
- Workflow source push otomatis terpicu; status run dan exact step `Push source to Apps Script` harus diperiksa sebelum operator menjalankan tes ulang.

### Kondisi dan batas operasional
- Maintenance Gate tetap `MAINTENANCE_READY`; external/manual write freeze tetap wajib.
- Tidak ada runtime adapter, session persistence, production writer, independent verifier, restore entrypoint, atau production restore readiness yang ditambahkan.
- Tidak ada spreadsheet, Script Properties, lock, audit ledger, gate, trigger, cache, data FACT, P1_FACT, import, refresh/build, publish, atau deployment yang diakses/diubah.
- Tidak melakukan Manage deployments.

### Next
1. Verifikasi workflow untuk source commit di atas berstatus SUCCESS dan job/step `Push source to Apps Script` SUCCESS.
2. Setelah source sync terkonfirmasi, operator refresh Apps Script editor dan jalankan hanya `testMantulProductionRestoreSessionOrchestrator()`; target 38/38, `failures:[]`, semua flags runtime/resource/mutation tetap false.
3. Jika lulus, lanjutkan review pure state machine lalu desain fake runtime adapter terisolasi. Jangan langsung membuat production writer/adapter.
4. Jangan menjalankan restore, import, refresh/build, publish, cache, trigger, atau transisi gate. Gate tetap tertutup pada `MAINTENANCE_READY`.


## 4 Desember 2026 — Isolated fake runtime adapter (25 assertions)

### Operator validation completed
- Operator menjalankan `testMantulProductionRestoreSessionOrchestrator()` pukul 17:37:25: `ok:true`, 38/38, `failures:[]`.
- Runtime/resource flags semuanya false: `runtimeIntegrated:false`, `productionResourcesAccessed:false`, `spreadsheetAccessed:false`, `scriptPropertiesAccessed:false`, `lockServiceAccessed:false`, `auditLedgerAccessed:false`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`.
- Ini meluluskan pure restore-session/resumable orchestration core, bukan production restore readiness.

### New isolated fake adapter
- Added `FactCompactionProductionRestoreFakeRuntimeAdapter.gs`.
- Public test entrypoint: `testMantulProductionRestoreFakeRuntimeAdapter()`, 25 assertions.
- Ini adalah dependency-injected in-memory fake adapter/orchestration harness, bukan Apps Script runtime adapter. Tidak ada referensi operasional untuk SpreadsheetApp, PropertiesService, LockService, Drive, audit spreadsheet, atau production endpoint.
- Contract yang disimulasikan:
  1. Session dan worker-lease metadata hanya dibaca/ditulis di dalam `withMetadataLock`.
  2. Active batch harus dipersist sebelum backup/target range I/O.
  3. Backup read, target read, write, clear, dan read-back terjadi di luar metadata lock.
  4. Cursor hanya dikonfirmasi setelah exact-range read-back sama dengan expected values/blank cells.
  5. Ambiguous write/clear dan gagal menyimpan confirmation mempertahankan active batch; replay memakai batch identik, membaca kondisi target, dan menghindari duplicate write/clear jika target sudah sesuai.
  6. Perubahan lease/session selama I/O memblokir commit; unresolved batch memblokir lease release; tidak ada TTL.
  7. Tail clear dibatasi pada kolom schema FACT dan urutan tetap WRITE_VALUES lalu CLEAR_TAIL lalu sheet berikutnya.
- Suite meliputi dependency contract, lease lifecycle, lock boundaries, persist-before-I/O, exact batch write/read-back, tail ordering, sheet ordering, ambiguous write replay, read-back mismatch, confirmation persistence failure, lease drift, bounded batch, completion no-op, dan no gate/production authorization.
- Batas eksplisit: fake harness belum menguji concurrency ScriptLock sungguhan, Script Properties serialization/size/atomicity, SpreadsheetApp range behavior, audit lifecycle, Apps Script quotas/timeouts, atau external/manual edits. Tidak ada independent full-cell restore verifier, recovery orchestration, production adapter, atau production restore entrypoint.
- Source hardening commit: `f5d27731fb9dcedfd5a3340b5d7bbc3c04ad912c` — `Harden fake restore adapter replay and test fixtures`.
- Workflow #1336 / run `47318013836`: SUCCESS; exact step `Push source to Apps Script`: SUCCESS.
- Initial adapter commit `5fea75051fa192f149af54262765302093cb443c` also pushed successfully in workflow #1335.

### Next operator validation
1. Refresh Apps Script Editor after source push confirmation.
2. Run only `testMantulProductionRestoreFakeRuntimeAdapter()`; expected `ok:true`, `tests:25`, `failures:[]`, and all runtime/resource/gate/mutation flags false. Send full log.
3. Do not run any restore, production writer, import, refresh/build, publish, cache, trigger, or gate-transition function.
4. Keep Maintenance Gate at `MAINTENANCE_READY` and preserve external/manual write freeze.
5. If 25/25 passes, next work is review of persistence/locking/audit failure semantics and a separate design for actual Apps Script adapter. Production integration remains blocked pending that review and explicit approval.

### Source and documentation safety
- No production spreadsheet, FACT data, P1_FACT, Script Properties, ScriptLock, audit ledger, trigger, cache, gate state, import, refresh/build, publish, or deployment was accessed or changed.
- No Manage deployments action was performed.


## 4 Desember 2026 — Koreksi dua assertion fake restore runtime adapter

### Hasil runtime dari pengguna
- Pengguna menjalankan `testMantulProductionRestoreFakeRuntimeAdapter()` pukul 17:44:29.
- Hasil: `ok:false`, 25 assertions, dua failure:
  - `LEASE_ACQUISITION_USES_METADATA_LOCK:MANTUL_PROD_RESTORE_SESSION_WORKER_LEASE_ALREADY_ACTIVE`
  - `RELEASE_BLOCKED_WHILE_BATCH_UNRESOLVED`
- Semua safety flags tetap false: `runtimeIntegrated`, production/spreadsheet/ScriptProperties/LockService/audit access, gate transition, dan production mutation tidak dilakukan. Tidak ada resource produksi yang disentuh.

### Root cause dan koreksi
1. `LEASE_ACQUISITION_USES_METADATA_LOCK`: helper fixture `make()` memang membuat session sekaligus lease aktif untuk mayoritas tes worker. Test acquisition memakai fixture yang sama tanpa mengosongkan lease, sehingga core benar menolak lease kedua. Koreksi: test mengosongkan lease terlebih dahulu, lalu memverifikasi lease baru tersimpan di dalam metadata lock dan lock berakhir dengan depth nol.
2. `RELEASE_BLOCKED_WHILE_BATCH_UNRESOLVED`: test sebelumnya memanggil `run(d)`, yang menyelesaikan batch dan menghapus `activeBatch`, kemudian justru mengharapkan release ditolak. Koreksi: test sekarang mempersiapkan dan menyimpan active batch di dalam metadata lock tanpa melakukan range I/O atau konfirmasi, lalu memastikan release ditolak dan lease tetap tersimpan.

### Source correction
- Commit `bc3f4d1397634becf66b2e34c5ffe2d44fd206c6` memperbaiki dua setup test tersebut pada `FactCompactionProductionRestoreFakeRuntimeAdapter.gs`.
- Ini koreksi harness/test, bukan perubahan production adapter. Belum ada runtime Apps Script adapter, restore entrypoint, independent verifier, recovery orchestration, atau izin mutasi produksi.
- Source push workflow perlu diperiksa sampai step `Push source to Apps Script` SUCCESS sebelum pengguna retest.
- Gate tetap `MAINTENANCE_READY`; external/manual write freeze tetap berlaku.

### Validasi berikutnya
1. Setelah source push terverifikasi SUCCESS, refresh Apps Script Editor.
2. Jalankan hanya `testMantulProductionRestoreFakeRuntimeAdapter()`; target `ok:true`, `tests:25`, `failures:[]`, dan seluruh safety flags tetap false.
3. Jika gagal, kirim full log. Jangan menjalankan restore, import, refresh/build, publish, cache, trigger, gate transition, atau Manage deployments.
4. Jika 25/25 lulus, lanjutkan review desain persistence/locking/audit lifecycle dan recovery semantics secara terpisah. Fake pass tetap bukan bukti real ScriptLock concurrency atau production readiness.


## 4 Desember 2026 — Fake runtime adapter 25/25 PASS dan desain adapter Apps Script

### Operator validation
- Pengguna menjalankan `testMantulProductionRestoreFakeRuntimeAdapter()` pukul 17:53:12.
- Hasil: `ok:true`, `tests:25`, `failures:[]`.
- Seluruh flag tetap false: runtime integration, production/spreadsheet/ScriptProperties/LockService/audit access, gate transition, dan production mutation.
- Ini hanya membuktikan fake in-memory orchestration harness. Bukan bukti real ScriptLock concurrency, PropertiesService semantics, SpreadsheetApp range behavior, audit delivery, atau production readiness.

### Workflow correction terdahulu terverifikasi
- Source fix commit `bc3f4d1397634becf66b2e34c5ffe2d44fd206c6`: run #1339 / `47318934716` SUCCESS; exact `Push source to Apps Script` step SUCCESS.
- Handoff commit `ee213a87267f713e8936697ce04ac37c5898e9dd`: run #1340 / `47318979432` SUCCESS; exact push step SUCCESS.
- Journal commit `e44357ef7f3808f0ac29953c618d74cfe4b0ed40`: run #1341 / `47318993550` SUCCESS; exact push step SUCCESS.

### Desain runtime adapter
- Dokumen baru: `MANTUL_PRODUCTION_RESTORE_RUNTIME_ADAPTER_DESIGN.md`.
- Review mencakup existing fake adapter/core, backup-only reader, in-place planner, serta operator audit lifecycle/operational audit append.
- Keputusan desain utama:
  1. Persist session + worker lease sebagai satu versioned Script Properties envelope, di bawah satu short ScriptLock critical section; ukuran payload harus dibatasi dan diuji sebelum implementasi.
  2. Jangan nested lock. Audit writer juga memakai ScriptLock; metadata lock harus dilepas sebelum audit, spreadsheet I/O, flush, atau verifier.
  3. Persist active batch sebelum range I/O; read-back exact; recheck revision, batch key, lease identity, and cursor sebelum commit.
  4. No TTL/no auto-release. Ambiguous persistence/audit/write keeps blocker and requires read-only reconciliation.
  5. Existing audit append belum idempotently reconcile event ID if write/readback outcome is ambiguous. Restore-specific audit must deduplicate/reconcile deterministic event IDs and reject conflicting payload.
  6. Batch read-back bukan final proof. Full-cell verifier harus terpisah, independent cursor, resumable, dan fail-closed.
- Dokumen merinci fake-only tests yang wajib lulus sebelum real runtime adapter.
- Desain ini bukan implementasi. Tidak ada Apps Script runtime adapter, verifier runtime, recovery entrypoint, production writer, atau restore entrypoint yang ditambahkan.

### Next
1. Implementasikan test-only persistence/audit contract core + fake harness, tanpa Apps Script services. Prioritas: envelope serialization/revision/digest/size, ambiguous property write/read-back, lock contention/order, audit idempotency/ambiguous append, and verifier/recovery invariants.
2. Jalankan seluruh test-only suites. Jangan implementasikan service adapter sungguhan sampai hasil fake suite dan desain ditinjau.
3. Gate tetap `MAINTENANCE_READY`; external/manual write freeze tetap berlaku. Tidak ada restore/import/refresh/build/publish/cache/trigger/gate transition/deployment. P1_FACT tidak disentuh.


## 4 Desember 2026 — Persistence/audit contract core (test-only; 25 assertions)

### Source
- File baru: `FactCompactionProductionRestorePersistenceAuditContract.gs`.
- Entrypoint test-only: `testMantulProductionRestorePersistenceAuditContract()`.
- Pure contract + in-memory fake store. Tidak memakai Apps Script services; tidak ada production adapter/endpoint.
- Contract envelope tunggal: schema version, operation binding, monotonic revision, session, worker lease, updatedAt, injected digest, canonical serialization, dan batas payload 8.000 karakter.
- Fake persistence menguji read-after-write dan kondisi gagal sebelum write, ambiguous setelah write, read-back ambiguous, revision conflict, lock contention, lock release, serta nested lock rejection.
- Fake audit menguji event ID idempotency untuk payload identik, menolak event ID dengan payload berbeda, reconcile append ambigu dengan retry event ID yang sama, dan melarang audit saat metadata lock masih dipegang.
- Test sequencing memastikan kegagalan STARTED audit mencegah range I/O; kegagalan terminal audit tetap unresolved. Tidak ada auto-release, gate transition, atau production mutation.
- Digest hanya injected consistency checksum untuk fake; bukan MAC, signature, atau autentikasi.

### Batas penting
- Ini bukan implementasi PropertiesService/LockService/audit spreadsheet sungguhan.
- Fake store tidak membuktikan atomicity/serialization/size limits layanan Apps Script, ScriptLock contention lintas eksekusi, append ledger concurrency, SpreadsheetApp behavior, quota, atau timeout.
- Belum ada independent full-cell verifier runtime, recovery orchestration, production writer, maupun restore entrypoint.
- Tidak ada resource produksi, spreadsheet, Script Properties, lock, audit ledger, gate, trigger, cache, import, refresh/build, publish, atau deployment yang diakses/diubah.

### Next operator validation
1. Tunggu workflow source push SUCCESS dan verifikasi exact step `Push source to Apps Script` SUCCESS.
2. Refresh Apps Script Editor.
3. Jalankan hanya `testMantulProductionRestorePersistenceAuditContract()`; target `ok:true`, `tests:25`, `failures:[]`, seluruh runtime/resource/gate/mutation flags false.
4. Kirim full log. Jika lulus, lakukan review static test contract dan baru rancang fake independent verifier/recovery invariants.
5. Jangan jalankan production restore/writer/verifier, import, refresh/build, publish, cache, trigger, gate transition, atau Manage deployments. Gate tetap `MAINTENANCE_READY`; external/manual write freeze tetap wajib.


## 4 Desember 2026 — Logging wrapper persistence/audit contract

- Screenshot Apps Script Executions menunjukkan `testMantulProductionRestorePersistenceAuditContract` berstatus Selesai tetapi panel Log cloud menyatakan tidak ada log. Ini konsisten dengan entrypoint yang hanya mengembalikan object melalui `return`; Apps Script tidak otomatis mencetak nilai return ke execution log.
- Ditambahkan file test-only `FactCompactionProductionRestorePersistenceAuditContractLog.gs` dengan entrypoint `logMantulProductionRestorePersistenceAuditContract()`. Wrapper memanggil suite yang sama, menulis hasil lengkap memakai `Logger.log(JSON.stringify(result, null, 2))`, lalu mengembalikan result.
- Wrapper tidak mengubah test assertions dan tidak mengakses SpreadsheetApp, PropertiesService, LockService, Drive, audit ledger, gate, atau data produksi. Ia hanya menambahkan output log untuk hasil suite in-memory.
- Commit wrapper: `41abe55b5b9443113185eec3b2052d45ea411734`. Workflow source push harus diverifikasi sampai exact step `Push source to Apps Script` SUCCESS sebelum operator menjalankan wrapper.
- Status test suite tetap **BELUM TERVERIFIKASI**. Dua eksekusi yang terlihat di screenshot hanya menunjukkan status Selesai; tidak ada hasil assertion yang bisa dibaca.
- Next: setelah source push terkonfirmasi, refresh Apps Script Editor dan jalankan hanya `logMantulProductionRestorePersistenceAuditContract()`. Kirim log JSON lengkap. Target `ok:true`, `tests:25`, `failures:[]`, dan semua flag runtime/resource/gate/mutation false.
- Jika suite lulus, lanjutkan review dan desain fake independent verifier/recovery invariants. Jangan implementasikan real service adapter/restore writer atau menjalankan operasi produksi. Gate tetap `MAINTENANCE_READY`; external/manual write freeze tetap wajib; P1_FACT tidak disentuh.

## 4 Desember 2026 — Persistence/audit contract 25/25 PASS; independent verifier/recovery fake contract

### Operator validation completed
- Pengguna menjalankan `logMantulProductionRestorePersistenceAuditContract()` pukul 18:14:01.
- Result: `ok:true`, `testOnly:true`, `tests:25`, `failures:[]`.
- Semua safety flags false: runtime integration, production resource, spreadsheet, Script Properties, LockService, audit ledger, gate transition, dan production mutation.
- Ini mengesahkan kontrak fake in-memory saja; bukan PropertiesService/ScriptLock/audit runtime, bukan production readiness.

### Next contract layer added
- File baru: `FactCompactionProductionRestoreIndependentVerifierRecoveryContract.gs`.
- Entrypoint: `testMantulProductionRestoreIndependentVerifierRecoveryContract()`; target 26 assertions setelah schema-header pinning.
- Pure verifier state machine + in-memory fake matrix harness. Bukan runtime verifier/adapter.
- Verifier memakai verify session ID dan cursor sendiri, tidak membaca write receipts sebagai bukti.
- Scope membandingkan semua cell FACT dalam dua sheet dari row 1 sampai targetLastRow; baris setelah backupLastRow harus blank pada target.
- Header row backup harus cocok dengan pinned schema headers; target dibandingkan terhadap backup. Mismatch menghasilkan RECOVERY_REQUIRED dengan koordinat, bukan auto-repair.
- Cursor hanya maju setelah seluruh matrix batch cocok; batch replay identik; batch dibatasi maksimum 1.000 row; timeout/incomplete tidak bisa PASS.
- Recovery inspection fail-closed pada mismatch, active batch, persistence/audit ambiguity, lease, source drift, backup identity yang belum valid, atau gate bukan MAINTENANCE_READY. Tidak auto-clear lease/session dan tidak membuka gate.
- Batas: seluruh pengujian masih pure/in-memory. Belum menguji range reads, persistent verifier cursor, real timeout, real service behavior, atau audit lifecycle.

### Safety / next
- Source commits untuk contract dan wrapper harus diverifikasi workflow sampai exact step `Push source to Apps Script` SUCCESS.
- Setelah sync, operator menjalankan hanya `testMantulProductionRestoreIndependentVerifierRecoveryContract()` dan mengirim log JSON penuh. Target 26/26, `failures:[]`, seluruh flags runtime/resource/gate/mutation false.
- Jangan jalankan verifier produksi, restore, import, refresh/build, publish, cache, trigger, gate transition, atau deployment. Gate tetap `MAINTENANCE_READY`; external/manual write freeze tetap wajib; P1_FACT tidak disentuh.


### Source sync verification — independent verifier contract
- Verifier source commit `c88863b8d90621df2f18c2f83890a51cccaffd42`: workflow #1353 / run `47323663374` SUCCESS; exact `Push source to Apps Script` SUCCESS.
- Header pinning hardening commit `7c1a23e6dc8c79e20b20de5a7b4f17de7f907e56`: workflow #1354 / run `47323731547` SUCCESS; exact push step SUCCESS.
- Handoff commit `ac1a5e329ccdd81b170d7b6fa28d203ccb059d0b`: workflow #1355 / run `47323784980`; exact push step SUCCESS.
- Journal commit `8fc624d745d9c238c8e8ef22a5a21bedf0df1b6b`: workflow #1356 / run `47323797927` SUCCESS; exact push step SUCCESS.
- Design commit `6c4794153168e2dfb74e361c8763125be26a2544`: workflow #1357 / run `47323809566`; exact push step SUCCESS (workflow finalization was still in progress at last check).
- After the latest Apps Script source push step succeeds, refresh editor and run only `testMantulProductionRestoreIndependentVerifierRecoveryContract()`. Expected 26/26 and all flags false. No runtime verifier is authorized.


## 4 Desember 2026 — Koreksi independent verifier/recovery fake contract (26 assertions)

### Hasil diagnosis runtime operator
- Pengguna menjalankan `testMantulProductionRestoreIndependentVerifierRecoveryContract()` pukul 22:01:46: `ok:false`, 26 assertions, 9 failures. Seluruh safety flags menyatakan test-only; tidak ada Apps Script service, spreadsheet, Script Properties, LockService, audit ledger, gate transition, atau production mutation.
- Audit source menemukan dua kesalahan fixture/assertion, bukan bukti kegagalan data produksi:
  1. Matrix fake mengisi row 1 dengan nilai data (`R1/V1`), padahal row 1 wajib menggunakan pinned schema headers (`H1/H2`). Akibatnya pemeriksaan header gagal lebih dahulu dan menutupi test exact match, tail, partial completion, kedua-sheet completion, serta recovery review.
  2. Dua assertion binding memeriksa prefix tanpa prefix error helper `MANTUL_PROD_RESTORE_VERIFY_`, sehingga expected rejection yang benar justru dianggap gagal.
- Source dikoreksi pada `FactCompactionProductionRestoreIndependentVerifierRecoveryContract.gs`: fixture kini membuat row 1 sebagai header, row 2 sebagai data, dan row 3 sebagai blank tail; dua assertion kini memeriksa error code lengkap.
- Tidak ada perubahan algoritma verifier/recovery, batas batch, cursor, atau production code. Ini koreksi fake harness dan ekspektasi error saja.

### Validasi berikutnya
- Source correction commit: `24987da9fd2b91badad2de8fed2aa38b52dfd93a`. Tunggu workflow dan verifikasi exact step `Push source to Apps Script` SUCCESS.
- Setelah sinkron, pengguna jalankan ulang hanya `testMantulProductionRestoreIndependentVerifierRecoveryContract()`; target 26/26, `failures:[]`, seluruh runtime/resource/gate/mutation flags false.
- Jika masih gagal, jangan mengubah target assertion atau menganggap hasil PASS; telusuri setiap failure dari log baru.
- Kontrak tetap fake-only. Belum ada independent verifier runtime, persistent cursor, recovery endpoint, production writer, atau restore entrypoint.
- Gate tetap `MAINTENANCE_READY`; external/manual write freeze tetap wajib. Tidak ada restore/import/refresh/build/publish/cache/trigger/gate transition/deployment. P1_FACT dan data produksi tidak disentuh.


## 4 Desember 2026 — Independent verifier/recovery fake contract PASS 26/26; combined readiness review

### Operator result
- Pengguna menjalankan `testMantulProductionRestoreIndependentVerifierRecoveryContract()` pukul 22:07:41: `ok:true`, `tests:26`, `failures:[]`.
- Safety flags: `testOnly:true`; `runtimeIntegrated:false`; seluruh production resource/spreadsheet/Script Properties/LockService/audit/gate/mutation flags false.
- Tiga pure/fake contract layer yang menjadi rangkaian utama sekarang: session/writer orchestration 38/38 + persistence/audit 25/25 + independent verifier/recovery 26/26 = **89/89 assertions**. Koreksi: jangan menyebut subtotal ini 69/69. Isolated fake runtime adapter 25/25, in-place planner 13/13, dan backup-only reader 13/13 adalah suite terpisah; seluruhnya tetap fake-only.

### Combined static review
- Ditambahkan `MANTUL_PRODUCTION_RESTORE_RUNTIME_READINESS_REVIEW.md` untuk mencatat batas bukti dan blocker sebelum runtime adapter.
- Temuan penting: verifier menerima headers dari binding dan hanya memeriksa panjang array; runtime binding kelak wajib mengambil schema/header/width dari konstanta server-side otoritatif dan cross-check manifest + tab backup. Jangan mempercayai schema dari client atau semata-mata dari backup.
- Recovery inspector saat ini adalah pure helper dengan input session/evidence yang diasumsikan sudah dimaterialisasi; runtime boundary wajib melakukan strict validation seluruh envelope/session/cursor/active-batch dan mengikat operation/source/target/backup/manifest/currentness/gate evidence sebelum memanggil inspector.
- Sebagian assertion persistence suite perlu diperkuat; khususnya `NO_AUTOMATIC_LEASE_RELEASE` saat ini belum mensimulasikan release setelah unresolved batch + ambiguity. Perlu tambahan test state-preservation sebelum runtime.
- Existing operational audit writer belum memiliki event-ID idempotent reconciliation; fake audit behavior tidak membuktikan implementasi audit runtime.
- Real ScriptLock, PropertiesService, SpreadsheetApp, quota/timeout, concurrent execution, audit append ambiguity, dan external edit races tetap belum diuji.

### Next implementation — fake-only hardening
1. Tetapkan satu canonical server-owned FACT schema descriptor untuk P2/P34.
2. Tambah verifier binding tests untuk header/width/schema/IDs/fingerprint/generation mismatch.
3. Strict-validate recovery session dan tambah corrupt/forged VERIFIED/incomplete cursor/stale batch/operation mismatch tests.
4. Perkuat persistence/audit lease preservation pada ambiguous outcomes dan unresolved batch; tidak boleh release/takeover/fresh batch.
5. Tambah cross-layer writer -> verifier -> recovery coordinator fake tests.
6. Setelah semua lulus, review runtime checklist secara terpisah. Belum membuat atau menjalankan real service adapter.

### Safety
- Gate terakhir tercatat `MAINTENANCE_READY`; live state harus diverifikasi sebelum operasi berikutnya. External/manual write freeze tetap wajib.
- Tidak ada restore, production writer/verifier/recovery endpoint, import, refresh/build, publish, cache/trigger mutation, gate transition, atau deployment. P1_FACT tidak disentuh.
- Jangan gunakan Manage deployments.


## 4 Desember 2026 — Verifier diikat ke canonical server-owned FACT schema

### Perubahan source
- Commit source: `4d52ed315b26663915a429b2b486a08a012f086c`.
- `FactCompactionProductionRestoreIndependentVerifierRecoveryContract.gs` kini mengambil schema melalui `mantulProdRestoreVerifyCanonicalSchema_()`, yang membaca konstanta server-owned `MANTUL_PROD_RESTORE_SHEETS_` di `FactCompactionProductionRestore.gs`.
- Schema kanonis mengunci urutan P2_OUTLET_FACT dan P34_EVENT_FACT, header lengkap, serta width berdasarkan header. Caller wajib mengirim schema version yang cocok; header/width yang berbeda ditolak walaupun panjang array sama.
- Session menyimpan `factSchemaVersion`; strict validator memeriksa ulang versi schema, exact headers, width, sheet IDs positif, dan uniqueness ID per workbook.
- Fake fixtures sekarang menggunakan header/width produksi yang berasal dari konstanta canonical; tidak ada lagi header sintetis yang diperlakukan sebagai skema otoritatif.
- Ditambahkan lima assertion: schema version caller salah, header palsu dengan width sama, width diperkecil, schema version session ditamper, dan header session berubah.

### Batas dan validasi
- Perubahan ini masih pure/fake contract; belum ada Apps Script service adapter, persistent verifier, runtime recovery endpoint, atau restore writer.
- Konstanta canonical hanya mengunci nama/header/width. Binding runtime kelak tetap wajib memverifikasi source/target/backup spreadsheet identity, sheet IDs aktual, manifest fingerprint, currentness binding, source revision, dan gate generation terhadap bukti server-side.
- Belum ada hasil eksekusi Apps Script untuk versi baru. Setelah workflow source push selesai, jalankan hanya `testMantulProductionRestoreIndependentVerifierRecoveryContract()`; target baru **31 assertions** (26 lama + 5 baru), seluruh safety flags harus tetap false.
- Jangan jalankan restore, import, refresh/build, publish, cache/trigger mutation, gate transition, atau deployment. P1_FACT tetap di luar scope.

### Next
1. Verifikasi workflow source push dan exact step `Push source to Apps Script` SUCCESS.
2. Operator menjalankan test 31 assertions dan mengirim JSON log lengkap.
3. Tahap fake-only berikutnya: strict recovery inspector validation (forged VERIFIED, incomplete cursor, stale/forged active batch, operation/evidence mismatch), lalu perkuat persistence/audit lease preservation.
4. Tetap tidak mengimplementasikan runtime adapter sebelum fake contracts dan runtime design review lengkap.


### Source/document sync verification — 4 Desember 2026
- Verifier source commit `4d52ed315b26663915a429b2b486a08a012f086c`: workflow #1368 / run `47362578056` completed SUCCESS; exact step `Push source to Apps Script` SUCCESS.
- Handoff commit `b78fb66f86889c6e1d0268ae9da136fd7319ab24`: workflow #1369 / run `47362649330` completed SUCCESS; exact source push step SUCCESS.
- Journal commit `798cb15cac5ca36c1483cc4c0e54624ef6ba3a08`: workflow #1370 / run `47362690486` completed SUCCESS; exact source push step SUCCESS.
- Runtime design commit `e64078e34025d05704ae71f605297d61f65ea483`: workflow #1371 / run `47362725686` completed SUCCESS; exact source push step SUCCESS.
- Readiness review commit `27c12dfaefaa1bad4761df4da57e3868d799d631`: workflow #1372 / run `47362764691` completed SUCCESS; exact source push step SUCCESS.
- All five commits are on `perf/page2-single-pass`; source and docs have been pushed through the Apps Script source workflow. This is not a web-app deployment.


## 4 Desember 2026 — Strict recovery inspector fake hardening

### Perubahan source
- Source commits: `afdf615da60221ffeeaebbb479a8740796f2c43c` (strict recovery boundary) dan `c867e19cb17752b47c9659a10f4e60c8fd7af131` (koreksi expected cell count setelah fixture beralih ke schema full-width).
- `mantulProdRestoreVerifyValidateSession_()` kini memeriksa metadata session, phase/status consistency, completion consistency, canonical schema, cursor/status tiap sheet, dan active batch secara ketat: exact batch key, operation/session binding, sheet IDs, row range, width, serta binding fingerprint.
- `mantulProdRestoreRecoveryInspect_()` kini memanggil strict session validator dan menolak session corrupt, status VERIFIED palsu, sesi yang belum complete, active batch unresolved, atau evidence yang tidak cocok dengan operation/source/target/backup/manifest/currentness/sourceRevision/gateGeneration/schema version.
- Lima assertion baru menguji forged VERIFIED + cursor incomplete, INCOMPLETE tidak bisa disetujui, stale active batch key, active batch sheet-ID tampering, dan operation evidence mismatch.
- Test lokal isolated V8 pada source yang diambil dari branch: **36/36 PASS**, seluruh runtime/resource/gate/mutation flags false. Ini validasi fake harness saja, bukan pengganti operator Apps Script retest.
- Source workflow #1376 / run `47363267920` completed SUCCESS; exact step `Push source to Apps Script` SUCCESS.

### Batas dan tindakan operator
- Target test Apps Script terbaru sekarang **36 assertions** pada `testMantulProductionRestoreIndependentVerifierRecoveryContract()`. Operator harus refresh Apps Script Editor lalu jalankan hanya fungsi ini dan kirim JSON log lengkap.
- Jika Apps Script hasilnya berbeda dari isolated V8, investigasi mismatch; jangan menurunkan assertion atau menganggap PASS.
- Tidak ada runtime adapter, persistent verifier, recovery endpoint, writer, atau restore entrypoint. Tidak ada production resource, gate, data, cache, trigger, import, refresh/build, publish, atau deployment yang diakses/dijalankan. P1_FACT tidak disentuh.

### Next
1. Tunggu/cek source and docs workflow satu per satu; exact push step wajib SUCCESS.
2. Retest operator 36/36.
3. Berikutnya perkuat persistence/audit lease preservation pada ambiguous outcomes dan unresolved batch, lalu buat cross-layer writer → verifier → recovery coordinator fake tests.
4. Setelah semua fake contracts pass, lakukan review runtime checklist terpisah. Jangan mulai real service adapter tanpa review/otorisasi eksplisit.


## 4 Desember 2026 — Persistence/audit lease-preservation fake contract diperkuat

- Source commit: `fc73b86ac525fc3d50dd906a495b3e47a795d178`.
- Assertion lama `NO_AUTOMATIC_LEASE_RELEASE` yang sebelumnya hanya memeriksa objek lokal diganti dengan skenario persisted envelope yang memiliki active batch dan worker lease.
- Skenario ambiguous property write membuktikan envelope setelah apply tetap memuat batch key dan lease token yang sama; release ditolak, takeover/acquire ditolak, dan prepare mengembalikan replay batch lama alih-alih membuat batch baru.
- Ditambahkan dua assertion: ambiguous property read-back tetap mempertahankan lease/batch dan memblokir release/takeover; ambiguous STARTED audit append juga mempertahankan persisted session/lease dan memaksa replay batch yang sama.
- Isolated V8 fake suite lokal: **27/27 PASS**, semua runtime/resource/gate/mutation flags false. Apps Script operator retest belum dilakukan.
- Target operator test: `testMantulProductionRestorePersistenceAuditContract()` — **27 assertions**. Source workflow #1381 / run `47363732066` perlu ditunggu sampai exact step `Push source to Apps Script` SUCCESS.
- Tidak ada real persistence adapter, ScriptLock, PropertiesService, audit spreadsheet, writer, verifier runtime, recovery endpoint, gate transition, restore, atau production resource yang diakses.

### Next
1. Verifikasi source workflow #1381 exact push step SUCCESS.
2. Setelah sinkron, operator jalankan dua test-only functions: `testMantulProductionRestoreIndependentVerifierRecoveryContract()` (36) dan `testMantulProductionRestorePersistenceAuditContract()` (27). Kirim kedua JSON log lengkap.
3. Jika keduanya PASS di Apps Script, lanjutkan cross-layer writer → verifier → recovery coordinator fake tests. Runtime adapter tetap belum diimplementasikan.


## 4 Desember 2026 — Perbaikan log untuk persistence/audit contract test

- Operator melaporkan `testMantulProductionRestorePersistenceAuditContract()` tidak menghasilkan Execution log. Pemeriksaan source menemukan fungsi tersebut hanya `return report` dan tidak memanggil `Logger.log`, berbeda dari verifier/recovery test.
- Source commit `bd1c906d277762481abb436766d428bdc2b6a910` memperbaiki fungsi agar membangun report, menulis JSON lengkap melalui `Logger.log`, lalu tetap me-return report. Tidak mengubah assertion atau perilaku test.
- Isolated V8 retest: **27/27 PASS**, failures kosong; seluruh runtime/resource/gate/mutation flags false.
- Source workflow untuk commit ini harus selesai dengan exact step `Push source to Apps Script` SUCCESS sebelum operator mencoba ulang.
- Setelah sync, operator cukup menjalankan ulang `testMantulProductionRestorePersistenceAuditContract()` satu kali. Lihat Execution > Logs; diharapkan muncul prefix `MANTUL PRODUCTION RESTORE PERSISTENCE / AUDIT CONTRACT TEST` dan JSON report. Tidak perlu menjalankan fungsi produksi.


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


## 5 Desember 2026 — Runtime adapter readiness review selesai (design-only)

### Checkpoint repository
- Branch: `perf/page2-single-pass`.
- Head sebelum review: `06408f2075b23b7b5b3f878581a5b7d61768ff2f`.
- Workflow #1413 / run `47370232963`: SUCCESS; exact step `Push source to Apps Script`: SUCCESS.
- Contract baseline operator tetap 81/81 PASS (36 verifier/recovery + 27 persistence/audit + 18 cross-layer). Seluruhnya fake/in-memory; bukan runtime integration.

### Hasil review
- Dokumen kontrak baru: `MANTUL_PRODUCTION_RESTORE_RUNTIME_ADAPTER_CONTRACT.md`.
- `MaintenanceGateAdapter.gs` sudah memiliki runtime Apps Script untuk gate/admission/lease/import/build/operator/audit. Jangan bangun ulang bagian tersebut.
- Yang belum ada adalah restore-specific runtime adapter: restore envelope/worker lease persistence, SpreadsheetApp range adapter, restore-idempotent audit reconciliation, persistent independent verifier, recovery endpoint, dan audited restore-phase transitions.
- Ditemukan risiko lock penting: Gate dan restore akan memakai ScriptLock global yang sama. Jangan nested lock; gate check + restore metadata/lease update harus satu critical section, sedangkan range I/O dilakukan di luar lock.
- Existing audit writer menahan ScriptLock selama Spreadsheet I/O dan tidak deduplicate event ID. Fake audit contract belum terhubung ke audit writer runtime; perlu desain reconciliation deterministik dan pengukuran contention/timeout.
- Envelope fake memiliki batas 8.000 karakter; real PropertiesService behavior belum diuji.
- Batch 1.000 baris adalah ceiling kontrak, bukan ukuran runtime yang terbukti aman. Perlu benchmark 250/500/1.000 baris untuk P2 16 kolom dan P34 19 kolom.
- Kapasitas in-place production belum dibuktikan oleh review ini. Planner test masih fake; tidak ada metadata production dibaca.
- Gate core punya restore phases, tetapi belum ada lifecycle runtime restore-specific yang lengkap dan audited.

### Keputusan dan pekerjaan berikutnya
- Lanjutkan arsitektur yang ada; tidak ada dasar untuk rebuild.
- Status production restore tetap **NOT READY**.
- Tahap berikutnya yang dapat diminta persetujuan: **Stage 1 — implementasi isolated runtime adapter untuk Script Properties + ScriptLock**, memakai Apps Script project non-production terpisah.
- Sebelum implementasi: konfirmasi project Apps Script test terpisah dan putuskan strategi restore audit/shared ScriptLock. Jangan implementasikan runtime adapter sebelum persetujuan eksplisit.
- Setelah Stage 1, uji real property serialization/size/read-back, revision conflict, ambiguous writes, lock contention, nested lock rejection, dan restart. Lanjut ke audit/range adapter hanya setelah hasil Stage 1 lulus.
- Tidak ada production spreadsheet, backup, Script Properties, audit ledger, gate, trigger, cache, import, refresh/build, restore, publish, atau deployment yang disentuh. `P1_FACT` tetap di luar scope. Jangan gunakan Manage deployments.

### File dan source
- Source review: `MaintenanceGateCore.gs`, `MaintenanceGateAdapter.gs`, `FactCompactionProductionRestore.gs`, `FactCompactionProductionRestoreCore.gs`, `FactCompactionProductionRestoreSessionCore.gs`, fake persistence/verifier/coordinator files.
- Dokumen desain: `MANTUL_PRODUCTION_RESTORE_RUNTIME_ADAPTER_CONTRACT.md`.
- Handoff dan jurnal diperbarui untuk melanjutkan langsung ke persetujuan Stage 1; jangan mengulang 81 assertions kecuali ada perubahan/regresi yang relevan.


## 5 Desember 2026 — Stage 1 runtime adapter smoke harness (isolated)

### Perubahan source
- Menambahkan `FactCompactionProductionRestoreRuntimeAdapterStage1.gs` pada branch `restore-runtime-stage1-isolated`.
- Adapter ini menggunakan `PropertiesService.getScriptProperties()`, `LockService.getScriptLock()`, dan digest SHA-256 melalui `Utilities.computeDigest()`.
- Menambahkan `testMantulProductionRestoreRuntimeAdapterStage1()` dengan 10 pemeriksaan runtime: lock acquire/release, nested ScriptLock tidak re-entrant, format/stabilitas digest, envelope round-trip dengan digest nyata, property write/read-back, revision increment, stale revision rejection, round-trip nilai 8.000 karakter, ketersediaan slot probe, dan persiapan probe lintas invocation.
- Menambahkan `verifyMantulRestoreRuntimeStage1PersistenceProbe()` yang harus dijalankan pada invocation terpisah. Fungsi ini memverifikasi probe tetap ada setelah eksekusi pertama berakhir, lalu menghapus hanya key probe tersebut.
- Semua akses Script Properties pada adapter smoke test dilakukan di dalam critical section ScriptLock. Kunci sementara menggunakan prefix `MANTUL_RESTORE_STAGE1_TEST_`.
- Scope sengaja dibatasi pada Script Properties dan ScriptLock. Tidak ada akses SpreadsheetApp/DriveApp, audit sheet, Maintenance Gate state, trigger, restore writer, FACT sheet, deployment, atau produksi.
- Menambahkan workflow `.github/workflows/deploy-restore-stage1-test.yml`. Workflow hanya berjalan pada push branch `restore-runtime-stage1-isolated`, memakai secret terpisah `CLASP_TEST_CREDENTIALS`, dan Script ID test yang diberikan pengguna. Workflow hanya menjalankan `clasp push --force`; tidak ada `clasp deploy` atau Deployment ID.

### Batas validasi
- Pemeriksaan sintaks JavaScript statis pada file adapter: PASS.
- Belum ada hasil Apps Script runtime. Target push tetap belum tervalidasi sampai secret `CLASP_TEST_CREDENTIALS` tersedia dan workflow step push sukses.
- Nested lock check menguji sifat non-reentrant dalam satu invocation; ini belum membuktikan contention antara dua eksekusi Apps Script independen.
- Probe lintas invocation baru terbukti setelah operator menjalankan fungsi verifier pada eksekusi terpisah.
- Pengujian nilai 8.000 karakter membuktikan hanya nilai uji tersebut dapat ditulis/dibaca; bukan pengukuran batas maksimum kuota PropertiesService.
- Restore session store, writer, independent verifier, audit reconciliation, recovery coordinator, dan gate transition belum diintegrasikan. Production restore tetap NOT READY.

### Langkah operator berikutnya
1. Tambahkan GitHub Actions repository secret bernama `CLASP_TEST_CREDENTIALS`, berisi credential clasp dari akun Google yang memiliki akses Editor ke project Apps Script pengujian.
2. Jangan mengubah atau mengganti secret produksi `CLASP_CREDENTIALS`, `SCRIPT_ID`, atau `DEPLOYMENT_ID`.
3. Setelah secret tersedia, lakukan push commit baru pada branch isolasi agar workflow test push berjalan. Verifikasi run dan step `Push source to isolated test Apps Script project` berstatus SUCCESS.
4. Setelah source masuk ke project test, jalankan `testMantulProductionRestoreRuntimeAdapterStage1()`. Jika PASS, jalankan `verifyMantulRestoreRuntimeStage1PersistenceProbe()` pada invocation terpisah dan kirim kedua log.
5. Jangan menjalankan fungsi restore, gate, spreadsheet, import, refresh/build, trigger, atau deployment pada tahap ini.


## 5 Des 2026 — Stage 1 runtime result logging
- Stage 1 Apps Script functions were executed in the isolated test project, but the Apps Script Executions page showed no Cloud logs because both functions returned result objects without writing them to Logger.
- Updated `FactCompactionProductionRestoreRuntimeAdapterStage1.gs` to emit explicit JSON result lines with `Logger.log` for both `testMantulProductionRestoreRuntimeAdapterStage1()` and `verifyMantulRestoreRuntimeStage1PersistenceProbe()`.
- After the isolated push workflow succeeds, rerun the two functions in order, in separate invocations, and inspect Execution log for `MANTUL RESTORE STAGE1 RESULT` then `MANTUL RESTORE STAGE1 PERSISTENCE RESULT`.
- Do not treat prior `Selesai` statuses as proof of assertions passing. Production remains untouched; no deployment is part of Stage 1.


## 5 Des 2026 — Stage 1 assertion correction after real Apps Script run
- First real runtime result: 8/10 assertions passed; persistence probe preparation succeeded. The separate invocation returned `CROSS_INVOCATION_PERSISTENCE_PASS` and removed the probe.
- Two test assertions were invalid: nested ScriptLock acquisition was assumed to be blocked (not a valid assumption for this runtime); stale revision rejection was caught too narrowly because the pure contract helper raised `MANTUL_RESTORE_CONTRACT_REVISION_CONFLICT` before the adapter save call.
- Corrected the lock assertion to verify `Lock.hasLock()` inside the protected callback. Corrected stale-revision assertion to catch the contract-level or adapter-level revision conflict and verify the stored serialized envelope remains byte-for-byte unchanged.
- Isolated test source updated in commit `e612a8e`. Wait for workflow SUCCESS, then rerun the main Stage 1 test. If it reports `ok:true`, `tests:10`, and `failures:[]`, persistence has already passed for the prior run but should be rechecked against the fresh probe in a separate invocation.
- No production branch, spreadsheet, deployment, gate, audit, or restore writer changed.


## 5 Desember 2026 — Stage 1 isolated runtime adapter PASS (operator verified)

### Bukti runtime Apps Script
- `testMantulProductionRestoreRuntimeAdapterStage1()` pada 12:39:12: `ok:true`, `testOnly:true`, `runtimeIntegrated:false`, `tests:10`, `failures:[]`, `persistenceProbePrepared:true`.
- `verifyMantulRestoreRuntimeStage1PersistenceProbe()` pada 12:40:00, invocation terpisah: `ok:true`, `phase:CROSS_INVOCATION_PERSISTENCE_PASS`, `probeAgeMs:48583`, `removedProbe:true`, `spreadsheetAccess:false`, `productionMutation:false`.
- Scope flags primary test: Script Properties + ScriptLock only; Spreadsheet/Drive/audit/Maintenance Gate/restore writer/production mutation semuanya false.
- Source push for assertion correction commit `e612a8e559eea5c2da7a475d6390c3b60d2e1a2d`: workflow run `47484769839`, exact step `Push source to isolated test Apps Script project` SUCCESS.

### Kesimpulan terbatas
- Stage 1 lulus untuk smoke test runtime Script Properties/ScriptLock, digest/envelope helper, revision rejection, read-back, nilai 8.000 karakter, dan persistence lintas invocation.
- Ini bukan bukti atomic multi-key property transaction, batas kuota maksimum, independent concurrent execution contention, audit sink behavior, SpreadsheetApp range semantics, atau restore writer/verifier/recovery integration.
- `runtimeIntegrated:false` tetap benar. Production restore tetap NOT READY.

### Next stage — desain dan persetujuan Stage 2
- Tahap berikutnya: desain/kontrak isolated restore audit reconciliation lebih dulu, terutama deterministic event ID + exact payload reconciliation, duplicate/ambiguous append, lock contention, dan larangan retry blind.
- Existing `MaintenanceGateAdapter` operational audit writer menggunakan shared ScriptLock selama Spreadsheet I/O dan tidak memiliki dedupe event ID; jangan langsung menggunakannya sebagai restore audit sink tanpa adapter/reconciliation terisolasi.
- Sebelum Stage 2 runtime implementation, tetapkan spreadsheet audit test non-production, skema audit minimum, simulasi append sukses tetapi respons ambigu, duplicate event ID, payload mismatch, dan fail-closed behavior. Minta persetujuan terpisah sebelum runtime Apps Script audit adapter.
- Spreadsheet range adapter (250/500/1.000 row benchmark) tetap tahap sesudah audit reconciliation contract; writer/verifier/recovery integration lebih jauh lagi.

### Safety
- Tidak ada production spreadsheet, backup, Script Properties, audit ledger, Maintenance Gate, trigger, cache, import, refresh/build, restore, publish, atau deployment yang diakses/diubah selama Stage 1.
- Jangan menjalankan restore/gate functions. User tetap mengelola deployment sendiri; jangan gunakan Manage deployments.


## 5 Desember 2026 — Stage 2 Restore Audit Reconciliation design drafted
- Added `MANTUL_RESTORE_AUDIT_RECONCILIATION_STAGE2_DESIGN.md` on isolated branch. Design-only; no runtime implementation or spreadsheet operations.
- Source review of `MaintenanceGateAdapter.gs`: operational audit sink validates seven-column schema, holds shared ScriptLock while opening/writing/reading Spreadsheet, appends at lastRow+1, flushes and reads back that row, but does not deduplicate EVENT_ID before append. Ambiguous append/flush outcome can produce duplicate if caller blindly retries.
- Stage 2 design specifies deterministic event identity, canonical payload + SHA-256 digest, precheck by eventId, append-once, read-by-eventId reconciliation, explicit ambiguous/duplicate/mismatch/lock/read failures, and fail-closed progression. Digest alone is not exact payload proof.
- Important constraint: releasing ScriptLock during Spreadsheet I/O avoids global lock contention but does not itself enforce unique eventId under concurrent writers. Sink-level uniqueness/serialization capability must be proven or exactly-once must not be claimed; fail-closed reconciliation required.
- Minimum 20-case pure/fake contract matrix documented. Runtime audit adapter is NOT approved by this design; requires dedicated non-production audit test spreadsheet and separate explicit user approval.
- Next work: review the design contract for gaps and decide test sink/schema/concurrency strategy. Do not touch production audit ledger, Maintenance Gate, restore writer, FACT sheets, or deployment.


## 5 Desember 2026 — Stage 2 test sink bootstrap prepared (isolated only)
- User explicitly approved creating a dedicated, new non-production audit test spreadsheet, separate from production, backup, and the older shared test spreadsheet.
- Added `MantulRestoreAuditTestSinkStage2.gs` on isolated branch. Entry point: `createOrVerifyMantulRestoreAuditTestSinkStage2()`.
- The bootstrap uses a ScriptLock, a namespaced Script Property, exact Drive-title reconciliation after an interrupted create, and a denylist for the known production, backup, and unrelated prior test spreadsheet IDs.
- It creates one spreadsheet with one tab `AUDIT_EVENTS`, exact seven-column headers matching the existing event envelope storage shape, frozen header, and no data rows. If a title match is ambiguous, sheet layout differs, or the sheet is not empty, it fails closed.
- The function does not append events and does not call Maintenance Gate, restore writer, FACT, import, refresh/build, triggers, or deployment. It runs only when the operator explicitly executes it in the isolated test Apps Script project.
- After source push SUCCESS, operator should run the bootstrap once and share the JSON result. Confirm the returned ID is not any denylisted ID and phase is `CREATED_AND_VERIFIED` (or reconciled/verified on a retry). Do not proceed to audit append tests until that result is reviewed.
- This commit prepares the bootstrap code only; it does not itself create the spreadsheet. Production remains untouched and restore remains NOT READY.


## 5 Desember 2026 — Koreksi logging bootstrap audit test sink Stage 2
- Operator menjalankan `createOrVerifyMantulRestoreAuditTestSinkStage2()` tetapi Execution Log tidak menampilkan hasil.
- Review source menunjukkan fungsi mengembalikan object, tetapi helper hasil belum memanggil `Logger.log()`; ini menjelaskan mengapa hasil tidak terlihat di Execution Log dan **tidak membuktikan bootstrap gagal**.
- Helper `mantulRestoreAuditTestSinkResultStage2_()` diperbaiki untuk menulis satu baris JSON berawalan `MANTUL RESTORE AUDIT TEST SINK STAGE 2:` sebelum mengembalikan object. Jalur CREATED, EXISTING_PROPERTY_VERIFIED, dan INTERRUPTED_CREATE_RECONCILED memakai helper yang sama.
- Bootstrap tetap idempotent: retry memverifikasi ID Script Properties atau mencari judul Drive persis sebelum membuat spreadsheet baru. Tidak boleh membuat spreadsheet kedua secara manual.
- Workflow isolated push terbaru perlu berstatus SUCCESS pada step `Push source to isolated test Apps Script project` sebelum operator refresh editor dan menjalankan ulang fungsi yang sama.
- Belum ada bukti ID spreadsheet sink atau hasil schema/dataRows; tunggu JSON operator. Production, backup, audit ledger, Maintenance Gate, FACT, restore writer, trigger, dan deployment tidak disentuh. Restore tetap NOT READY.


## 5 Desember 2026 — Operator verification audit test sink Stage 2 PASS
- Operator menjalankan ulang `createOrVerifyMantulRestoreAuditTestSinkStage2()` pada isolated Apps Script project dan mengirim log pukul 12:55:32.
- Hasil: `ok:true`, `testOnly:true`, `phase:EXISTING_PROPERTY_VERIFIED`; spreadsheet ID `1XJCOcDlpaQIYP8OWldGhRK86wR3PqZ6w09Lm_bD82Mw`; tab `AUDIT_EVENTS`; tujuh header persis sesuai kontrak; `dataRows:0`.
- Flags `productionAccess`, `backupAccess`, `auditAppend`, `maintenanceGateAccess`, dan `restoreWriter` semuanya false.
- Ini membuktikan property ID tersimpan menunjuk ke spreadsheet test yang layout-nya lolos verifikasi dan masih kosong. Tidak ada append event yang dilakukan. Phase EXISTING_PROPERTY_VERIFIED juga menunjukkan spreadsheet yang sama diverifikasi ulang, bukan membuat file baru.
- Test sink ID dicatat sebagai resource non-production Stage 2. Tetap jangan gunakan untuk production audit. Belum ada runtime audit append/reconciliation adapter dan belum ada klaim exactly-once/concurrency.
- Next: lanjutkan pure/fake audit reconciliation contract sesuai 20-case design matrix; perkuat deterministic identity, canonical payload equality, append-once/ambiguous outcomes, duplicates, read failures, and fail-closed ACK. Setelah fake contract lulus, review desain concurrency dan ajukan persetujuan terpisah sebelum runtime adapter menyentuh test sink.
- Production, backup, Maintenance Gate, FACT, restore writer, trigger, refresh/build/import, dan deployment tidak disentuh. Production restore tetap NOT READY.


## 5 Desember 2026 — Pure audit reconciliation contract Stage 2 ditambahkan
- Source baru: `MantulRestoreAuditReconciliationContractStage2.gs`; fungsi operator: `testMantulRestoreAuditReconciliationContractStage2()`.
- Source hanya pure contract dan in-memory fake. Tidak memakai SpreadsheetApp, DriveApp, PropertiesService, LockService, Maintenance Gate, restore writer, atau resource production/test sink.
- 26 test cases mencakup schema/envelope, canonical key ordering, null/absent/type distinction, deterministic event identity, retry-stable timestamp/sequence/payload bytes, unsupported values, exact precheck, same-ID payload conflict, duplicate IDs, append-once, readback by eventId, definite no-write, ambiguous append, later read-only reconciliation, unresolved no-row outcome, read/readback failure, digest tamper, concurrent precheck race, explicit non-exactly-once limitation, dan ACK gating.
- Concurrent race test sengaja menunjukkan dua writer dapat sama-sama melihat nol lalu menambah dua row pada sink tanpa uniqueness primitive. Reconciliation mendeteksi `DUPLICATE_EVENT_ID` dan fail-closed. Tidak ada klaim exactly-once atau concurrency safety dari fake test.
- Workflow awal gagal dua kali karena syntax report object; diperbaiki. Workflow final `47486640587` untuk commit source `27f7aaca568fc155f7cf94640b96624a6665f08a` berstatus SUCCESS, step push isolated Apps Script juga SUCCESS.
- Status saat handoff: source sudah tersinkron ke isolated Apps Script project, tetapi fungsi test 26-case belum dijalankan operator. Tunggu log hasil sebelum menyatakan contract PASS.
- Langkah operator: jalankan `testMantulRestoreAuditReconciliationContractStage2()` di isolated Apps Script project dan kirim JSON log. Jangan jalankan bootstrap sink, append sink, gate, atau restore.
- Test sink ID tetap `1XJCOcDlpaQIYP8OWldGhRK86wR3PqZ6w09Lm_bD82Mw`, kosong dan verified sebelumnya; pure test ini tidak mengaksesnya.
- Production, backup, audit ledger, Maintenance Gate, FACT, restore writer, trigger, refresh/build/import, dan deployment tidak disentuh. Production restore tetap NOT READY.


## 5 Desember 2026 — Perbaikan helper digest fake Stage 2
- Eksekusi operator pertama menghasilkan 20 kegagalan berakar pada `MANTUL_AUDIT_RECON_DIGEST_INVALID`; penyebabnya helper digest test-only hanya menghasilkan 32 karakter hex sementara kontrak memvalidasi 64 karakter.
- Diperbaiki pada `MantulRestoreAuditReconciliationContractStage2.gs`: fake digest kini memakai delapan lane 32-bit untuk menghasilkan 64 karakter hex. Ini hanya deterministic test digest, bukan SHA-256 dan tidak boleh dipakai untuk runtime/production.
- Commit perbaikan: `23f5d7a3509747075d1056b4c808c521fb3a20ee`; workflow `47487240384`, step `Push source to isolated test Apps Script project`: SUCCESS.
- Perlu operator menjalankan ulang `testMantulRestoreAuditReconciliationContractStage2()` dan mengirim log. Belum menyatakan 26-case PASS sampai log ulang diterima.
- Tidak ada spreadsheet/test sink/production access atau mutation. Runtime adapter tetap belum diizinkan; production restore tetap NOT READY.

## 5 Desember 2026 — Stage 2 pure audit reconciliation contract operator PASS
- Operator menjalankan `testMantulRestoreAuditReconciliationContractStage2()` pukul 13:14:37: `ok:true`, `tests:26`, `failures:[]`.
- Seluruh 26 fake/in-memory contract cases PASS setelah koreksi fake digest. Safety flags seluruhnya false: tidak ada runtime integration, Spreadsheet/Drive/Script Properties/LockService/Maintenance Gate/Restore Writer access, production resource access, atau production mutation.
- `exactlyOnceClaimed:false` dan `concurrentUniquenessProven:false`; hasil ini tidak membuktikan real Spreadsheet concurrency atau exactly-once append.
- Status: Stage 2 pure contract PASS. Runtime audit adapter belum diimplementasikan/diotorisasi. Production restore tetap NOT READY.
- Next: lakukan review desain sink concurrency/serialization dan pilihan implementasi yang benar-benar dapat mencegah atau mendeteksi race. Tetap design/review only; jangan append ke test sink, integrasikan gate, atau sentuh restore writer/production sebelum ada persetujuan eksplisit.

## 5 Desember 2026 — Review concurrency sink Stage 2 (design only)
- Revalidated current isolated branch head and reviewed latest handoff/journal, Stage 2 design, production restore design/readiness review, and the existing operational audit writer in MaintenanceGateAdapter.gs.
- Confirmed existing writer already uses the project-wide ScriptLock across schema check, append, flush, and row read-back, but has no EVENT_ID precheck/deduplication. This serializes cooperating invocations in one Apps Script project but creates project-wide lock contention.
- Reviewed official Apps Script LockService semantics: getScriptLock() excludes concurrent users/processes within one script project; getUserLock() is per-user and cannot serialize different operators. Flush before releasing a spreadsheet lock is recommended. This does not cover manual edits, external clients, or another Apps Script project.
- Updated MANTUL_RESTORE_AUDIT_RECONCILIATION_STAGE2_DESIGN.md (commit ce7cd38229ae4166c3f8a7f91949ef48fb321ee3): candidate isolated sink protocol now serializes precheck → append → flush → exact read-back under one ScriptLock. Explicitly rejects Sheets precheck without lock, UserLock, and Script Properties marker as uniqueness mechanisms.
- Design boundary: this is only a cooperative single-project writer protocol, not a Sheets-native unique constraint or unconditional exactly-once guarantee. Any out-of-project/manual writer bypasses the lock. Lock contention blocks all project code using ScriptLock; production use requires separate latency/contention review.
- Alternatives recorded: a separately authenticated single-writer audit service (deferred) or a datastore with enforced unique key/transactional create-if-absent if one-project writer exclusivity cannot be guaranteed.
- Test plan defined for same-ID/same-payload race, same-ID/different-payload conflict, ambiguous append/flush/readback, lock timeout, writer-boundary audit, and growing-ledger performance. No implementation/test sink append/trigger/deployment authorized.
- Current test sink 1XJCOcDlpaQIYP8OWldGhRK86wR3PqZ6w09Lm_bD82Mw remains the dedicated empty test-only sink; no append occurred in this review.
- Next: separate explicit approval is required before implementing the isolated real Apps Script audit adapter and concurrency harness. Until then, remain design-only. Production restore remains NOT READY; production, backup, gate, FACT, restore writer, triggers, refresh/build/import, and deployment remain untouched.

## 5 Desember 2026 — Stage 2 real audit runtime adapter implemented (operator execution pending)
- User explicitly approved moving from design-only to isolated runtime adapter implementation and testing. Scope remains limited to isolated Apps Script project `1LUz0g6rrtRZYE5ILCuaJU1urwSTZ8w8GMNNpU-S7kmxa0Bs15VLIdAFC` and dedicated test sink `1XJCOcDlpaQIYP8OWldGhRK86wR3PqZ6w09Lm_bD82Mw`.
- Added `MantulRestoreAuditRuntimeAdapterStage2.gs`. Commits: initial adapter `cae0fd030eca1942664fc0769c32715b7ba31b6b`; lock timeout probe `22967e402f823f5876d039dd29e13a047866f7cb`. Workflow `47488866952` completed SUCCESS; exact step `Push source to isolated test Apps Script project` SUCCESS.
- Adapter uses real SHA-256 hex via Utilities, deterministic event identity, strict canonical envelope, and is pinned to the exact test sink ID. It verifies Script Property target, one-tab layout, and exact seven headers.
- Critical section uses one project ScriptLock over eventId precheck → append once → SpreadsheetApp.flush() → exact full-envelope read-back. Exact replay is idempotent; payload mismatch and duplicate IDs fail closed; lock timeout has no sheet I/O; exception after append attempt becomes OUTCOME_UNKNOWN. Read-only reconciliation never appends. Lock always released in finally.
- Test entrypoint `testMantulRestoreAuditRuntimeAdapterStage2()` performs real sink append/replay/conflict and injected after-flush-before-readback ambiguity followed by read-only reconciliation. It will append two test rows; this is now within the user-approved isolated test scope.
- Concurrency entrypoints: `prepareMantulRestoreAuditConcurrencyProbeStage2()`; launch `runMantulRestoreAuditConcurrencyProbeStage2()` twice independently within 2.5 seconds; then `verifyMantulRestoreAuditConcurrencyProbeStage2()`. Expected one row for eventId, one ACKNOWLEDGED and one ALREADY_RECORDED_EXACT. This proves only cooperative same-project concurrency.
- Lock timeout probe: run `holdMantulRestoreAuditScriptLockForTestStage2()`, then while it is active run `probeMantulRestoreAuditLockTimeoutStage2()`; expected LOCK_UNAVAILABLE with spreadsheetIo=false. Probe itself performs no sheet I/O.
- Operator has not yet executed any Stage 2 runtime function after this source push. Do not claim runtime PASS or concurrency proof until logs are reviewed. Inspect test sink rows after first runtime test; do not delete/edit ledger rows.
- No production/backup/Maintenance Gate/FACT/restore writer/trigger/deployment/refresh/build/import or production audit ledger access. User continues to own deployment; no Manage deployments. Production restore remains NOT READY.

## 5 Desember 2026 — Stage 2 runtime adapter + concurrency + lock-timeout operator PASS

Operator validation completed in the isolated Apps Script project and dedicated audit test sink.

### Runtime adapter test
- testMantulRestoreAuditRuntimeAdapterStage2() returned ok:true, tests:5, failures:[].
- First append: ACKNOWLEDGED, matchCount:1, appendAttempted:true.
- Exact replay: ALREADY_RECORDED_EXACT, matchCount:1, no append.
- Same event ID with changed payload: EVENT_ID_PAYLOAD_CONFLICT, no append.
- Injected exception after flush/before read-back: OUTCOME_UNKNOWN; no blind retry.
- Later read-only reconciliation: ALREADY_RECORDED_EXACT, matchCount:1, no append.
- Runtime adapter reported productionAccess:false, backupAccess:false, maintenanceGateAccess:false, restoreWriterAccess:false, factAccess:false, triggerAccess:false, deployment:false, productionMutation:false, and exactlyOnceClaimed:false.

### Real same-project concurrency probe
- Prepared stable event ID: MRA1_cdc8a21cd9538d7f8a839cae2e6413de46fe95afbf31cde90b040eb3dc88e431.
- Two independent executions started at 13:47:50 and 13:47:53.
- First returned ACKNOWLEDGED, appendAttempted:true; second returned ALREADY_RECORDED_EXACT, appendAttempted:false.
- Both reported expectedRowsForEventId:1; verifier returned ok:true, matchCount:1, expectedRows:1, concurrencyProven:true, exactlyOnceClaimed:false.
- Observed lock waits: 92 ms and 1,934 ms; lock holds: 3,877 ms and 2,864 ms. This confirms serialization for the tested cooperative executions, and also highlights project-wide lock contention/latency that must be reviewed before any production design.

### Real lock-timeout probe
- Lock holder reported lockHeldMs:10000, spreadsheetIo:false.
- Concurrent probe returned LOCK_UNAVAILABLE, lockWaitMs:628, spreadsheetIo:false, appendAttempted:false.
- This verifies fail-closed behavior when the project ScriptLock cannot be acquired.

### Stage 2 conclusion and limits
- Isolated Stage 2 runtime validation: PASS (5/5 adapter cases, same-project concurrency probe PASS, lock-timeout probe PASS).
- The concurrency result proves only cooperative executions in this one Apps Script project honoring its project-wide ScriptLock. It is not a Sheets-native unique constraint, does not protect manual edits/external clients/other Apps Script projects, and does not justify an unconditional exactly-once claim.
- Lock hold measurements are material: the overlapping calls held the project lock for about 2.9–3.9 seconds. Any future production design must assess impact on gate/refresh/build code sharing ScriptLock and set an explicit contention/latency threshold.
- No production, backup, Maintenance Gate, FACT, restore writer, production audit ledger, trigger, deployment, refresh/build/import, or production mutation was accessed or performed. User remains responsible for deployments. Production restore remains NOT READY.

### Next
1. Update and review the Stage 2 design/readiness documents with these operator results and lock latency caveat.
2. Perform a separate design review of writer-boundary enforcement and project-wide ScriptLock contention. Decide whether a single-project cooperative writer is operationally enforceable or whether a datastore with an enforced unique key is required.
3. Do not integrate this adapter into the production restore writer, Maintenance Gate, production audit ledger, or any production workflow until a separate explicit design review and approval. No more sink writes are needed for the completed Stage 2 validation.

## 5 Desember 2026 — Post-Stage-2 source review: lock contention + O(N) audit lookup

After Stage 2 operator validation passed, source review compared the isolated adapter with MaintenanceGateAdapter.gs.

### Findings
- Stage 2 mantulAuditRT2Find_() reads the full EVENT_ID column up to getLastRow() under the project ScriptLock, then reads matching rows individually. Lookup cost grows O(N) with audit ledger size.
- appendMantulRestoreAuditEventStage2() acquires ScriptLock before sink open/layout/header validation and holds it through lookup → append → flush → exact read-back.
- Operator-observed lock holds were 3,877 ms and 2,864 ms on the small isolated test sink. This is a baseline only; no growing-ledger benchmark or production latency claim is available.
- MaintenanceGateAdapter.gs uses the same project ScriptLock. Its existing operational audit writer holds the lock while opening the sheet, checking schema, appending, flushing, and reading back. It does not deduplicate event IDs. Gate state/lease/admission helpers also use the same project lock for short metadata transactions.
- Authorized gate mutation source separates STARTED audit from the metadata mutation and writes terminal audit after the mutation releases its lock; do not introduce nested lock calls. Even so, audit I/O can delay any same-project function that needs ScriptLock.

### Decision / next stage
- Do not integrate the Stage 2 adapter unchanged into production.
- Preserve precheck → append → flush → exact read-back serialization for cooperating writers; never release the lock between precheck and append.
- Future isolated design should remove safe, immutable setup work (pinned sink open and static schema validation) from the critical section, and specify a bounded operation-scoped lookup/partition. Any index is only an acceleration hint, never a uniqueness constraint.
- If manual/external/other-project writers cannot be excluded and duplicate rejection is required, evaluate a datastore with an enforced unique event key / transactional create-if-absent. The current Sheets + ScriptLock protocol cannot guarantee global uniqueness.
- The existing Maintenance Gate audit writer is not restore-idempotent and must not be reused as though it were.
- A separate performance stage needs a disposable non-production sink, predeclared latency/timeout thresholds, growing-ledger sizes (suggested 0/100/500/1,000/5,000 rows), concurrent short-lock probes, and ambiguity injection. No additional test-sink writes or new sink creation are authorized by this review; seek separate approval first.

### Current status
Stage 2 adapter 5/5, same-project concurrency, and lock-timeout tests remain PASS. The new source review adds a production-suitability blocker: O(N) lookup under a project-wide lock and 2.9–3.9 second observed hold. Production restore remains NOT READY. No code path, production resource, backup, gate, FACT, trigger, deployment, or production audit ledger was changed.


## 5 Desember 2026 — Stage 3 benchmark harness disiapkan (operator runtime pending)

- Pengguna menyetujui disposable benchmark sink baru yang terpisah dari sink Stage 2, dengan ambang tetap sebelum pengukuran:
  - ScriptLock hold p95 <= 1.000 ms; maksimum <= 2.000 ms.
  - Gate-like short-lock probe p95 wait <= 500 ms; zero timeout.
  - Race same-project menghasilkan tepat satu row.
  - Same ID/different payload ditolak sebagai conflict tanpa append kedua.
  - Ambiguitas sesudah flush menjadi OUTCOME_UNKNOWN; tidak ada blind retry; read-only reconciliation memeriksa row.
- Source baru `MantulRestoreAuditBenchmarkStage3.gs`, initial commit `7ac161f3e30b6e02e8b0c0b24bf022f4a442d639`; koreksi short-lock overlap window 1.000 ms / probe timeout 1.500 ms commit `26396580352aab5cb4f2fd30d481faef774c16d5` (source sync workflow pending saat catatan ini dibuat).
- Harness dipin ke Apps Script project isolated `1LUz0g6rrtRZYE5ILCuaJU1urwSTZ8w8GMNNpU-S7kmxa0Bs15VLIdAFC`; setiap entrypoint memeriksa Script ID.
- Fungsi bootstrap membuat satu spreadsheet disposable baru, lima tab synthetic ledger 0/100/500/1.000/5.000 rows, dan menyimpan ID pada Script Property khusus. Jika property sudah terisi, fungsi menolak membuat/reuse sink lain.
- Benchmark mengukur 20 append per ukuran: lock wait/hold p50/p95/max, lookup duration, append+flush+readback, rows scanned, dan outcome. Critical section tetap precheck -> append -> flush -> exact readback.
- Semantic test meliputi exact replay, payload conflict, injected exception after flush/before readback, dan later read-only reconciliation. Race test membutuhkan dua eksekusi independen pada project yang sama. Short-lock holder/probe tidak melakukan Spreadsheet I/O; perlu pengulangan berpasangan untuk menghitung p95, satu sampel bukan p95.
- Semua data sintetis; tidak menyalin data customer/sales. Tidak ada referensi ke production ID, backup ID, atau Stage 2 sink ID.
- Dokumen desain rinci: `MANTUL_RESTORE_AUDIT_STAGE3_BENCHMARK_DESIGN.md`, commit `524d89ca2c62a0d0d114e2207455f2d84b035a7c`.
- Belum ada spreadsheet yang dibuat dan belum ada runtime benchmark dieksekusi oleh assistant. Menunggu operator menjalankan fungsi di project isolated.
- Batas tetap: tidak ada production, backup, Stage 2 sink, Maintenance Gate, FACT, restore writer, trigger, deployment, refresh/build/import, atau production mutation. Production restore tetap NOT READY.

### Urutan operator berikutnya
1. Jalankan `createMantulRestoreAuditBenchmarkSinkStage3()` satu kali; pastikan `BENCHMARK_SINK_READY` dan ID spreadsheet baru.
2. Jalankan `runMantulRestoreAuditLedgerBenchmarkStage3()`; simpan JSON lengkap.
3. Jalankan `testMantulRestoreAuditBenchmarkSemanticsStage3()`.
4. Jalankan `prepareMantulRestoreAuditBenchmarkRaceStage3()`, lalu dua eksekusi independen `runMantulRestoreAuditBenchmarkRaceStage3()`, kemudian `verifyMantulRestoreAuditBenchmarkRaceStage3()`.
5. Ulangi pasangan `holdMantulRestoreAuditBenchmarkLockStage3()` + `probeMantulRestoreAuditBenchmarkShortLockStage3()` untuk sampel p95 yang memadai.
6. Jika hasil menyimpang, STOP. Jangan clear sink, retry ambiguous append, atau sambungkan ke sink lain.


## 5 Desember 2026 — Stage 3 ledger benchmark runtime: FAIL / STOP

Operator menjalankan `runMantulRestoreAuditLedgerBenchmarkStage3()` pada disposable sink `1DWTnK9_PI5DRewWdYOHNJpLEGDAsrW61yq1O7FubH5w`. Harness menyelesaikan 20 append sintetis per tab (100 append total); seluruh outcome ACKNOWLEDGED dan final row counts sesuai (20, 120, 520, 1.020, 5.020). Ini hanya berarti eksekusi benchmark selesai, bukan threshold pass.

### Hasil terhadap ambang tetap

| Ledger awal | Lock hold p50 | p95 | Maksimum | Hasil |
|---:|---:|---:|---:|---|
| 0 | 579 ms | 1.616 ms | 1.810 ms | FAIL p95 |
| 100 | 603 ms | 1.301 ms | 1.428 ms | FAIL p95 |
| 500 | 591 ms | 1.034 ms | 1.114 ms | FAIL p95 |
| 1.000 | 766 ms | 1.133 ms | 2.064 ms | FAIL p95 dan maksimum |
| 5.000 | 1.224 ms | 1.831 ms | 1.916 ms | FAIL p95 |

Ambang yang disetujui sebelum tes tetap: lock hold p95 <= 1.000 ms dan maksimum <= 2.000 ms. Semua lima ukuran gagal p95; L1000 juga gagal maksimum. Karena aturan desain menyatakan setiap threshold gagal berarti benchmark FAIL / no production consideration, Stage 3 dihentikan pada checkpoint ini.

### Observasi tambahan

- Semua 100 measured appends berstatus ACKNOWLEDGED; tidak ada status append gagal pada rangkaian pengukuran.
- Lock wait p95 berada pada 63–90 ms, tetapi wait rendah tidak mengompensasi lock hold yang melewati threshold.
- Lookup p50/p95 meningkat dari L0 72/96 ms menjadi L5000 298/471 ms.
- Rows scanned p50 pada L5000 mencapai 10.019, karena precheck dan post-write exact readback masing-masing melakukan pencarian; max tercatat 10.039. Ini mengonfirmasi biaya scan ledger penuh bertambah bersama ukuran ledger.
- L5000 lock hold p50 sudah 1.224 ms, sedangkan p95 1.831 ms.
- `ok:true` dan `LEDGER_BENCHMARK_COMPLETE` adalah status penyelesaian harness, bukan keputusan penerimaan performa.

### Keputusan dan batas berikutnya

- **Stage 3 performance gate: FAIL.** Jangan jalankan semantic, race, atau short-lock runtime tests pada checkpoint ini; aturan stop setelah threshold failure berlaku. Tidak ada penyesuaian threshold pasca-hoc.
- Jangan melakukan append tambahan, clear/reseed, atau reuse disposable sink. Pertahankan workbook sebagai bukti benchmark.
- Jangan mengintegrasikan Stage 2/3 audit adapter ke production, Maintenance Gate, atau restore writer. Production restore tetap **NOT READY**.
- Langkah engineering berikutnya adalah review desain/source secara offline untuk mengurangi Spreadsheet I/O di dalam ScriptLock dan membatasi lookup, tanpa mengubah urutan atomik cooperative precheck -> append -> flush -> exact readback. Index hanya boleh menjadi acceleration hint, bukan unique constraint. Bila writer boundary lintas project/manual tidak dapat dikunci, evaluasi datastore dengan unique key transaksional.
- Optimisasi atau benchmark lanjutan memerlukan rencana/approval terpisah sebelum membuat sink atau menjalankan write test baru.
- Safety flags dari log tetap false untuk production, backup, Stage 2 sink, Gate, FACT, restore writer, trigger, deployment, dan production mutation. Tidak ada exactly-once global yang diklaim.


## 5 Desember 2026 — Stage 4 audit optimization design (offline review)

### Checkpoint dan workflow
- Branch `restore-runtime-stage1-isolated` diverifikasi pada head `42cb225b3f6f1b45bc48f9ea07778e2d60268d74` sebelum review.
- Handoff source yang dibaca: `HANDOFF_MANTUL.md` (blob `8d53d9559ba8d3a248cb23065ddeb09b43ee2526`); journal `JURNAL_PEKERJAAN_MANTUL.md`; `PRODUCTION_RESTORE_DESIGN.md`; `MANTUL_PRODUCTION_RESTORE_RUNTIME_READINESS_REVIEW.md`; Stage 3 benchmark design; serta source Stage 2 adapter, Stage 3 harness, dan `MaintenanceGateAdapter.gs`.
- Dokumentasi push sebelumnya selesai: workflow `47495212639` dan `47495217154`, job `push-test-project` SUCCESS, termasuk step push source ke isolated Apps Script project. Ini source sync, bukan deployment.

### Temuan source review pasca Stage 3 FAIL
- Stage 3 sudah membuka spreadsheet, memilih tab, dan memvalidasi header sebelum memanggil append helper; jadi setup itu sudah berada di luar ScriptLock pada benchmark.
- Critical section Stage 3 masih menjalankan full-column EVENT_ID scan sebelum append dan full-column scan kedua setelah flush. Pada L5000, rows scanned p50 10.019; lookup p50/p95 298/471 ms. Inilah target optimisasi paling langsung.
- Stage 2 lebih mahal karena `mantulAuditRT2Sheet_()` membuka spreadsheet, mengecek layout, dan membaca header setelah ScriptLock diperoleh.
- Stage 3 dapat membaca kembali tepat baris append yang baru ditulis (tujuh kolom lengkap) setelah flush, tanpa scan kedua. Dengan ScriptLock yang masih dipegang, cooperating writer tidak dapat menyisipkan append di antara precheck dan write. Ini tidak melindungi dari manual/external/other-project writer.
- Precheck full scan yang tersisa masih O(N). Kandidat lanjutan adalah deterministic sharding berdasarkan event ID (misalnya 64 shard) dengan semua writer memakai routing version yang sama dan precheck authoritative hanya pada shard terpilih. Script Properties/cache index tidak boleh menjadi satu-satunya sumber uniqueness.
- Existing Gate audit writer tetap berbeda: tidak memiliki event-ID deduplication dan melakukan open/schema check/append/flush/readback di bawah project ScriptLock. Jangan gunakan sebagai restore-idempotent atau mengubahnya dalam tahap ini.

### Artefak dan keputusan
- Ditambahkan `MANTUL_RESTORE_AUDIT_STAGE4_OPTIMIZATION_DESIGN.md`, commit `f52fe871589ddd7d6aea1b467c9c0bd982ebb2ff`.
- Rekomendasi berurutan: kandidat A (setup immutable di luar lock + satu authoritative precheck + flush + exact direct-row readback) terlebih dahulu; jika masih gagal, kandidat B (deterministic partitioned ledger + direct-row readback) pada sink baru yang disposable.
- Alternatif transactional datastore dengan enforced unique key/create-if-absent tetap pilihan wajib bila manual, external, atau cross-project writer tidak dapat dikecualikan dan duplicate rejection merupakan persyaratan keras.
- Dokumen Stage 4 hanya proposal desain offline. Tidak ada implementasi source, sink baru, runtime test, atau perubahan threshold yang dilakukan/diotorisasi.

### Next / safety
- Tunggu workflow source sync untuk commit dokumen Stage 4 dan verifikasi step push-nya.
- Sesudah itu, langkah berikut yang memerlukan keputusan pengguna adalah approval terpisah untuk implementasi kandidat A di project isolated dan eksperimen baru dengan sink disposable baru. Jangan jalankan semantic/race/short-lock test Stage 3 setelah stop rule; jangan reuse/clear sink Stage 3.
- Production restore tetap **NOT READY**. Tidak ada production/backup/Gate/FACT/restore writer/trigger/refresh/build/import/deployment atau production mutation yang dilakukan. Tidak ada klaim global exactly-once.


## 5 Desember 2026 — Stage 4 Candidate A isolated implementation

- User authorized implementation of Candidate A in the pinned isolated Apps Script project only. This does not authorize new sink creation, spreadsheet runtime writes, production integration, Gate integration, or deployment.
- Added `MantulRestoreAuditStage4CandidateA.gs`, commit `c20de2f581b2bba5cc8c4bb283b18b2be1eae480`.
- Runtime guard pins script ID `1LUz0g6rrtRZYE5ILCuaJU1urwSTZ8w8GMNNpU-S7kmxa0Bs15VLIdAFC`. Runtime wrapper fails closed while `MANTUL_RESTORE_STAGE4_CANDIDATE_A_SINK_ID` is unset. The file does not create a sink or write Script Properties.
- Candidate A validates/open-resolves the dedicated sheet before lock; within one project ScriptLock it performs one EVENT_ID precheck -> captures append row -> writes seven columns -> flush -> exact direct-row readback. No post-write full-ledger scan.
- Reuses Stage 2's pure canonical event validation and row serializer only; no Stage 2 sink/property reference in Candidate A.
- Added fake-only contract test `testMantulRestoreAuditCandidateAContractsStage4()` for setup-before-lock, captured append row, one precheck scan, direct readback under lock, flush under lock, exact replay, payload conflict, duplicate fail-closed, ambiguous post-flush, later reconciliation, and readback failure. Fake test does not use real SpreadsheetApp/PropertiesService/LockService.
- Source commit workflow: `47495931300` was in progress at last poll; verify its final status and push step before claiming sync complete.
- Stage 4 design updated with implementation checkpoint. No real sink, spreadsheet runtime write, or runtime latency benchmark has been performed. Stage 3 failed sink remains untouched.
- Next: finish static review, verify workflow, then run fake-only contract suite in isolated Apps Script project. A new Stage 4 disposable sink and real performance-first spreadsheet tests require separate approval. Keep p95 <= 1,000 ms / max <= 2,000 ms thresholds predeclared; any failure stops.
- Production restore remains **NOT READY**. No production/backup/Gate/FACT/restore writer/trigger/deployment/production mutation occurred. No global exactly-once claim.


### Final source-sync verification — 5 Desember 2026
- Candidate A source commit `c20de2f581b2bba5cc8c4bb283b18b2be1eae480`: workflow `47495931300` SUCCESS; `push-test-project` and `Push source to isolated test Apps Script project` SUCCESS.
- Stage 4 design commit `a7825e23dcca4519f725e282292cfec1ff5a06f5`: workflow `47495967642` SUCCESS; push step SUCCESS.
- Handoff commit `e27370ba8c3feb36ca4277edafc7fe150e0b19d8`: workflow `47495997335` SUCCESS; push step SUCCESS.
- Journal commit `d5db48a90c247ecd1b6931c2b61f282daf250e5a`: workflow `47496002163` SUCCESS; push step SUCCESS.
- All four runs are source synchronization into the pinned isolated Apps Script project only. No deployment occurred.
- Candidate A fake contract suite has **not** been executed yet. Next operator action: run `testMantulRestoreAuditCandidateAContractsStage4()` in the isolated Apps Script editor and return the complete log. Do not run `appendMantulRestoreAuditCandidateAStage4()`; no Stage 4 sink is configured.


## 5 Desember 2026 — Koreksi fake contract Stage 4 Candidate A

- Operator menjalankan `testMantulRestoreAuditCandidateAContractsStage4()`: 19 checks, 1 failure (`one_precheck_scan_only`). Semua safety flags tetap false; tidak ada real SpreadsheetApp/ScriptLock/Script Properties, sink, production, backup, Gate, FACT, restore writer, trigger, deployment, atau mutation.
- Static review menemukan assertion test keliru: ledger kosong membuat `mantulAuditRT4Find_()` return lebih awal tanpa `getRange()`; jumlah scan yang benar pada append pertama adalah 0, bukan 1. Ini bukan scan kedua atau pelanggaran Candidate A.
- Source diperbaiki pada commit `1f3a12402870b8a43d23d9e7df0663597c791cb9`: assertion empty-ledger diubah menjadi zero unnecessary scan; ditambahkan skenario ledger non-empty tanpa matching ID untuk membuktikan tepat satu precheck scan sebelum append.
- Belum ada runtime test setelah koreksi. Next operator action: pastikan workflow source sync commit koreksi selesai SUCCESS, lalu jalankan kembali hanya `testMantulRestoreAuditCandidateAContractsStage4()` di isolated project dan kirim log lengkap.
- Jangan jalankan append runtime Candidate A; Stage 4 sink belum dibuat/dikonfigurasi. Stage 3 tetap FAIL/STOP; production restore tetap NOT READY.


## 5 Desember 2026 — Stage 4 Candidate A fake contracts PASS

- Operator menjalankan ulang `testMantulRestoreAuditCandidateAContractsStage4()` setelah koreksi assertion.
- Hasil: `ok:true`, `tests:21`, `failures:[]`, phase `CANDIDATE_A_FAKE_CONTRACTS`.
- Source correction commit `1f3a12402870b8a43d23d9e7df0663597c791cb9` telah tersinkron ke isolated Apps Script project; workflow `47496305528` completed SUCCESS, job dan push step SUCCESS.
- Seluruh safety flags false: tidak ada real SpreadsheetApp, real ScriptLock, Script Properties, sink creation, production/backup/Gate/FACT/restore-writer access, trigger, deployment, atau production mutation. `exactlyOnceClaimed:false`.
- PASS ini hanya membuktikan fake dependency contracts. Ini bukan pengukuran latency Spreadsheet atau ScriptLock nyata dan tidak membatalkan Stage 3 FAIL/STOP.
- **Next gate:** minta approval eksplisit terpisah sebelum membuat satu Stage 4 disposable sink baru dan menjalankan real Spreadsheet performance benchmark. Pertahankan threshold yang telah ditetapkan (lock hold p95 <= 1.000 ms; max <= 2.000 ms); kegagalan threshold berarti STOP. Jangan reuse Stage 2/3 sink. Jangan jalankan append Candidate A sampai sink baru dibuat dan dikonfigurasi secara eksplisit.
- Production restore tetap **NOT READY**; belum ada integrasi Gate/production atau deployment.


## 5 Desember 2026 — Stage 4 Candidate A performance experiment approved and harness prepared

- User explicitly approved exactly one new disposable Stage 4 sink and a real Spreadsheet performance benchmark in the pinned isolated Apps Script project. Approval does not extend to production, backup, Gate, FACT, restore-writer integration, deployment, or post-performance semantic/race testing.
- Added `MantulRestoreAuditStage4CandidateABenchmark.gs`, pinned to isolated script ID `1LUz0g6rrtRZYE5ILCuaJU1urwSTZ8w8GMNNpU-S7kmxa0Bs15VLIdAFC`.
- Sink bootstrap `createMantulRestoreAuditStage4CandidateASink()` creates one new single-tab workbook, exact `AUDIT_EVENTS` headers, and stores only its ID in the dedicated Stage 4 Candidate A Script Property. It refuses a second creation if the property already exists.
- Performance harness calls the real Candidate A append wrapper on one monotonically growing synthetic ledger at baseline sizes 0/100/500/1,000/5,000, 20 measured appends each. Rows are retained; no clearing/reseeding/reuse. It stops on first append anomaly or failed lock-hold threshold and blocks rerun.
- Thresholds remain fixed: lock hold p95 <= 1,000 ms, max <= 2,000 ms. If all five sizes pass, a separate set of 20 overlapping one-second ScriptLock holder/probe samples measures short-lock wait; p95 <= 500 ms and zero timeouts. Non-overlapping probes are rejected; timeout stops.
- Latest benchmark source changes: initial harness commit `b8f184784c80c9fa656c42b5089b684b20f03e17`; hardening commits `97e1af2b1b831827e2de6f3163305eea8979b04b`, `6aa1724f5cf23355b74b2d5f1de08fc96cb438ca`, and `a5e224c98d8b7b1657d949bc838d694648e20ca0`. Workflow `47497040277` was still in progress at last check; verify final push step before operator execution.
- Design updated in commit `6f55a96fdd2fc9282560bb9eb5efc555f23cba5a`. Handoff/journal sync workflows must also be verified.
- Operator sequence after sync: (1) run `createMantulRestoreAuditStage4CandidateASink()` exactly once; (2) only if sink-ready, run `runMantulRestoreAuditStage4CandidateAPerformance()` exactly once; (3) only if ledger result says `LEDGER_PASS_PENDING_SHORT_LOCK_PROBES`, prepare and collect 20 holder/probe pairs, then summarize. Do not rerun, clear, or reuse a sink after any failure/ambiguity.
- Do not run Stage 4 semantic/race/fault-injection tests after performance pass without separate approval. Stage 3 remains FAIL/STOP and its sink immutable. Stage 2 sink is not reused.
- Candidate A fake contract suite remains PASS 21/21. Production restore remains NOT READY; no production/backup/Gate/FACT/restore writer/trigger/deployment/production mutation.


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


## HANDOFF — 5 Desember 2026 — Candidate A2 offline design

### Project continuity and branch scope
- Ini tetap satu rangkaian project Mantul Dashboard; bukan rebuild dan bukan project baru.
- Dashboard utama tetap di `perf/page2-single-pass`. Restore engineering tetap di `restore-runtime-stage1-isolated`; jangan mencampur atau memindahkan perubahan antar-branch tanpa alasan dan review.
- User manually deploys; assistant tidak menjalankan Manage deployments.

### Current restore checkpoint
- Stage 3 performance: FAIL / STOP.
- Stage 4 Candidate A fake contracts: PASS 24/24.
- Stage 4 Candidate A real performance: FAIL / STOP at L0. 20/20 appends ACKNOWLEDGED; lock-hold p95 1,476 ms (threshold <= 1,000 ms), max 1,631 ms (threshold <= 2,000 ms).
- Candidate A sink `1ywlljeW8knLnAK0bd-SAJZ0WZjDdBDufun6VeMKyB2k`: immutable evidence, 20 synthetic rows. Do not clear, append, reuse, or rerun.
- Stage 2 sink `1XJCOcDlpaQIYP8OWldGhRK86wR3PqZ6w09Lm_bD82Mw`, Stage 3 sink `1DWTnK9_PI5DRewWdYOHNJpLEGDAsrW61yq1O7FubH5w`, and old test workbook `1gMcbmBN69U7LgDugOU5h8qNtYC1t6gmk54YV3rrAA` are not to be reused.
- Production restore remains **NOT READY**. No production, backup, Gate, FACT, restore-writer, trigger, deployment, or production mutation is authorized.

### Candidate A2 decision
- Candidate A2 is DESIGN / OFFLINE REVIEW ONLY; no runtime source has been implemented.
- Do not move exact direct-row readback outside ScriptLock. A second cooperating writer could acquire the lock after flush and precheck before the first transaction completes readback; without proven visibility guarantees this can create a duplicate window.
- Preserve one lock across authoritative EVENT_ID precheck -> seven-column append -> flush -> exact direct-row readback. ACK requires exact seven-field match. Ambiguity after append returns OUTCOME_UNKNOWN; never blind retry.
- Candidate A L0 component instrumentation exists, but granular runtime values have not yet been collected. Existing p95 metrics are independently calculated; do not subtract percentiles to infer component costs.
- Sharding is only a candidate if measurements show precheck dominates at larger ledgers; it cannot explain or solve an L0 write-path failure by itself. Alternative write primitive/request shape may be studied only while preserving lock and acknowledgement invariants. No cache/Script Properties authoritative index.

### Next actions
1. Continue offline source audit of instrumentation boundaries and lock timing.
2. Define a raw per-trial component report so each append's getLastRow, EVENT_ID read, matching-row read, setValues, flush, and direct-readback durations can be compared on the same trial.
3. Do not create a new sink or run a new real Spreadsheet benchmark yet. A fresh disposable sink and performance-only runtime experiment require separate explicit approval.
4. Before implementation, publish protocol/race analysis and fake contract plan. No semantic/race tests after a performance failure.
5. Keep all existing benchmark sinks immutable and keep production restore NOT READY.

### Safety
- No rebuild of Mantul.
- No production integration, Gate integration, audit migration, FACT access, backup access, trigger, deployment, or mutation.
- ScriptLock guarantees only serialization among cooperating executions in the same Apps Script project; never claim global exactly-once.
- Read latest handoff, journal, design, and source on this branch before continuing in a new session.


### Candidate A2 static instrumentation findings
- Current benchmark report drops raw per-trial component timings after calculating p50/p95/max. Future evidence must preserve per-trial tuples so component timings can be correlated on the same append.
- Candidate A's lockHoldMs is calculated before finally calls releaseLock(); it excludes release-call duration. Future harness must define protected-body duration separately and calculate acquire-to-release total only after release returns.
- writeVerifyMs is inclusive of setValues + flush + direct readback; lookupMs is inclusive of precheck submetrics. Do not sum inclusive aggregates with subcomponents or subtract independent p95 values.
- These are offline findings only. Do not change runtime source, create a sink, or rerun the failed Candidate A benchmark as part of this audit.


### Candidate A2a next design option
- Investigate (offline first) Google Sheets API values.append with includeValuesInResponse=true through Apps Script Advanced Sheets Service. The API can return appended cell values in updates.updatedData; Advanced Sheets service must be enabled before use. Official references: https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/append and https://developers.google.com/apps-script/advanced/sheets.
- Hypothesis: replace setValues + flush + direct getValues with one append request and validate the returned seven-field envelope. Keep precheck, append request, and response validation under the same ScriptLock.
- Must validate logical-table detection, tableRange/updatedRange, exactly one row, seven response values, RAW input, UNFORMATTED_VALUE response, and exact canonical match. Ambiguous post-dispatch error => OUTCOME_UNKNOWN; no blind retry.
- This is proposal only: Advanced Sheets service is not enabled, no runtime source changed, and no sink created. Fake contracts/static review precede any implementation. A fresh disposable sink and real performance experiment require separate explicit approval.

 
## HANDOFF — 5 Desember 2026 — Candidate A2a fake-only implementation

### Project and branch
- Satu rangkaian project Mantul Dashboard; bukan rebuild.
- Dashboard utama tetap di `perf/page2-single-pass`.
- Restore engineering tetap di `restore-runtime-stage1-isolated`.
- User melakukan deployment web app sendiri; assistant tidak menjalankan Manage deployments.

### Current checkpoint
- Stage 3 performance: FAIL / STOP.
- Stage 4 Candidate A fake contracts: PASS 24/24.
- Candidate A real performance: FAIL / STOP at L0 (20/20 ACKNOWLEDGED; lock-hold p95 1,476 ms > 1,000 ms).
- Stage 2, Stage 3, and Candidate A sinks remain immutable. Candidate A sink `1ywlljeW8knLnAK0bd-SAJZ0WZjDdBDufun6VeMKyB2k` must never be cleared, appended, reused, or benchmarked again.
- Production restore remains NOT READY.

### Candidate A2a implementation
- New file: `MantulRestoreAuditStage4CandidateA2a.gs`.
- Core: `mantulAuditRT4A2aAppendWithDeps_(deps,event)`.
- Runtime wrapper: `appendMantulRestoreAuditCandidateA2aStage4(event)`.
- Fake suite: `testMantulRestoreAuditCandidateA2aContractsStage4()`.
- Request remains inside same project ScriptLock after authoritative EVENT_ID precheck. Response validation remains inside lock. No separate flush or direct readback; API response values are checked for exact seven-field envelope.
- Request flags: RAW, INSERT_ROWS, includeValuesInResponse=true, UNFORMATTED_VALUE, SERIAL_NUMBER.
- Response validation: tableRange; updatedRange immediately after precheck lastRow; one updated row, seven columns/cells; one-row/seven-value updatedData; exact envelope.
- Any exception after dispatch or malformed response => OUTCOME_UNKNOWN; no blind retry. Later call may only reconcile through the authoritative precheck and return ALREADY_RECORDED_EXACT.
- AppendValuesResponse does contain spreadsheetId. Candidate A2a requires a string response ID exactly matching the pinned sink ID; wrapper also uses a distinct A2a Script Property and deny-lists all known production/backup/legacy sinks.
- A2a sink property: `MANTUL_RESTORE_STAGE4_CANDIDATE_A2A_SINK_ID`. It is currently not configured. Denylist includes production, backup, old test, Stage 2, Stage 3, and Candidate A sink IDs.
- Advanced Sheets Service is NOT enabled. `appsscript.json` unchanged. No new sink created.

### Validation and next operator step
- Offline source compilation + deterministic fake harness: PASS, 46/46, zero failures. This does not test Apps Script runtime, Advanced Sheets service, Spreadsheet latency, or real ScriptLock concurrency.
- After source sync workflow completes SUCCESS, run only `testMantulRestoreAuditCandidateA2aContractsStage4()` in the isolated Apps Script editor and send the complete log.
- Do NOT run `appendMantulRestoreAuditCandidateA2aStage4()`, create/configure a sink, enable Advanced Sheets Service, run a real benchmark, run semantic/race tests, or touch production.
- Any new disposable sink and real performance-only run require separate explicit approval.

### Safety boundary
- No production, backup, Maintenance Gate, FACT, restore writer, trigger, deployment, or production mutation.
- ScriptLock coordinates only cooperating executions in the same Apps Script project; no global exactly-once claim.
- Candidate A remains PERFORMANCE FAIL / STOP. Candidate A2a is IMPLEMENTED / FAKE-ONLY VALIDATION. Production restore remains NOT READY.


## HANDOFF — 5 Desember 2026 — Candidate A2a Apps Script fake contracts PASS

### Runtime operator result
- Pengguna menjalankan hanya `testMantulRestoreAuditCandidateA2aContractsStage4()` pada project Apps Script isolasi.
- Log pukul 15:42:15: `ok:true`, `testOnly:true`, `tests:46`, `failures:[]`.
- Safety flags seluruhnya false: real Sheets API, real Spreadsheet, real Lock, Script Properties, sink creation, production, backup, Stage 2/3/Candidate A sinks, Gate, FACT, restore writer, trigger, Advanced Sheets service enabled, deployment, production mutation, dan exactly-once claim.
- Ini adalah eksekusi Apps Script atas fake dependency contracts. Fungsi test secara eksplisit tidak mengakses Advanced Sheets Service, SpreadsheetApp, Script Properties, atau real ScriptLock. Bukan validasi API nyata, bukan benchmark, dan bukan concurrency test.

### Current disposition
- Candidate A tetap PERFORMANCE FAIL / STOP.
- Candidate A2a fake contracts: **PASS 46/46**.
- Candidate A2a runtime integration/performance: **NOT TESTED**; Advanced Sheets Service belum diaktifkan dan sink A2a belum dibuat/dikonfigurasi.
- Production restore tetap **NOT READY**.

### Next
1. Lakukan static review terakhir atas bentuk request/response Sheets API, table detection, exact envelope, dan penanganan ambiguity.
2. Setelah review, ajukan keputusan terpisah sebelum tindakan runtime apa pun. Pengukuran nyata memerlukan sink disposable baru, konfigurasi property A2a, aktivasi Advanced Sheets Service, dan satu performance-only run yang dibatasi.
3. Sampai ada persetujuan eksplisit, jangan membuat sink, mengatur Script Property, mengaktifkan Advanced Sheets Service, menjalankan `appendMantulRestoreAuditCandidateA2aStage4()`, benchmark, semantic/race test, atau menyentuh production/backup/Gate/FACT/restore writer/trigger/deployment.


## HANDOFF — 5 Desember 2026 — Candidate A2a response identity hardening

- Review dokumentasi resmi Google mengoreksi catatan sebelumnya: `AppendValuesResponse` dari `spreadsheets.values.append` menyediakan field `spreadsheetId`. Candidate A2a sebelumnya belum memvalidasi field ini.
- Source telah diperbarui agar `mantulAuditRT4A2aValidateResponse_` membandingkan `response.spreadsheetId` dengan ID context yang dipin oleh wrapper. ID hilang/salah menghasilkan `OUTCOME_UNKNOWN` setelah dispatch; tidak ada retry otomatis.
- Fake suite menambah dua skenario (wrong/missing spreadsheetId); respons fake normal menyertakan ID sintetis yang sesuai. Target suite menjadi 50 assertions.
- Static caveat: API append mencari logical table dalam A:G, sedangkan `getLastRow()` dapat dipengaruhi isi di kolom lain. Ketidaksesuaian akan fail closed sebagai OUTCOME_UNKNOWN, tetapi append bisa saja sudah terjadi. Karena itu eksperimen nanti wajib memakai sink disposable baru yang hanya berisi header A:G dan append terkontrol wrapper, tanpa gap/data samping/penulis eksternal.
- Belum ada sink, Script Property, aktivasi Advanced Sheets Service, runtime append, benchmark, atau akses production. Candidate A2a masih fake-only; production restore NOT READY.
- Next operator action setelah workflow source sync SUCCESS: jalankan hanya `testMantulRestoreAuditCandidateA2aContractsStage4()` dan kirim log lengkap. Jangan jalankan runtime append wrapper atau benchmark.


## HANDOFF — 5 Desember 2026 — Candidate A2a fake contracts 52/52 + static review complete

### Latest operator result
- User ran only testMantulRestoreAuditCandidateA2aContractsStage4() at 15:48:15.
- Result: ok:true, testOnly:true, tests:52, failures:[] .
- The 52 assertion count includes dynamic context-before-lock checks; this supersedes the previous expected count of 50.
- All safety flags in the log are false: no real Sheets API, SpreadsheetApp, ScriptLock, Script Properties, sink creation, production/backup, Stage 2/3/Candidate A sink, Gate, FACT, restore writer, trigger, Advanced Sheets enablement, deployment, production mutation, or exactly-once claim.

### Source sync
- Source commit: aff4bb320f191e7ea2a3c67ea54d76e13c7675e3.
- GitHub Actions #120 / run 47500805401: SUCCESS. Isolated Apps Script push step completed successfully.
- Branch: restore-runtime-stage1-isolated.
- appsscript.json remains unchanged; Advanced Sheets service is still disabled.

### Final static review
- Candidate A2a request uses RAW + INSERT_ROWS + includeValuesInResponse + UNFORMATTED_VALUE + SERIAL_NUMBER.
- Wrapper is pinned to the isolated Apps Script project and a distinct Script Property; it rejects known production, backup, old test, Stage 2, Stage 3, and Candidate A sink IDs. It checks exactly one AUDIT_EVENTS tab and exact seven-column header.
- Response validation requires string spreadsheetId exact match, expected tableRange and updatedRange, one updated row, seven columns/cells, one-row/seven-value updatedData, and exact canonical envelope.
- Precheck, API append, and response validation stay under the same project ScriptLock. Context/schema setup happens before lock. ScriptLock only serializes cooperating executions in this Apps Script project; no global exactly-once guarantee.
- Any exception after dispatch or malformed/mismatched response remains OUTCOME_UNKNOWN; never blind retry.
- Important table boundary risk: values.append finds a logical table within A:G, while getLastRow() may include content in other columns. A mismatch can be discovered after a write. A future sink must be new, contain only the exact A:G header, have no gaps/side data, and have no external/manual writers.

### Current disposition
- Stage 3: PERFORMANCE FAIL / STOP.
- Candidate A: PERFORMANCE FAIL / STOP.
- Candidate A2a: fake contracts PASS 52/52; real API/runtime/performance NOT TESTED.
- Production restore: NOT READY.
- No A2a sink created/configured, no Script Property set, no Advanced Sheets service enabled, no runtime append, no benchmark, no semantic/race test, and no production/backup/Gate/FACT/restore-writer/trigger/deployment action.

### Next approval gate — not yet authorized
A separate explicit approval is required before:
1. Creating one brand-new disposable synthetic spreadsheet with a single AUDIT_EVENTS tab and exact A:G header only.
2. Configuring MANTUL_RESTORE_STAGE4_CANDIDATE_A2A_SINK_ID in the isolated project only.
3. Enabling Advanced Sheets service in the isolated project only.
4. Running a single predeclared performance-first benchmark with immutable evidence and stop-on-first-threshold-failure behavior.

That approval would not include semantic/race tests, reuse or modification of any existing sink, or any production/backup/Gate/FACT/restore-writer/trigger/deployment access. Until approved, do not run appendMantulRestoreAuditCandidateA2aStage4(event).


## HANDOFF — 5 Desember 2026 — Candidate A2a release-inclusive timing correction

### Why this patch was needed
- Static review found that A2a lockHoldMs, like the earlier Candidate A metric, was calculated before releaseLock() completed. That under-reported the full lock-held interval.
- Transaction core now reports protectedBodyMs (acquired through immediately before release), lockReleaseMs (release call duration), and lockHoldMs (acquired through release-call completion). lockReleaseSucceeded and lockReleaseError expose release failures separately.
- An exact API response remains ACKNOWLEDGED if releaseLock throws; this prevents a caller from blindly retrying an already-acknowledged append. The release failure is separately reported as an operational fault.

### Source sync
- Initial instrumentation commit d5c65cdcde777636bb4b006b5e76f894d4765993 had an escaped-newline formatting defect in the inserted fake-test lines; workflow #124 failed at clasp push with SyntaxError. No successful sync is claimed for that revision.
- Corrected commit 51286360d534d031fb30ad0566d4e90239ea321e; workflow #125 / run 47501482274 completed SUCCESS, including isolated Apps Script push.

### Next operator action
- The earlier 52/52 test log applies to the previous source revision. Run only testMantulRestoreAuditCandidateA2aContractsStage4() again against the newly synced source.
- Expected count: 56 assertions; require ok:true and failures:[]; all safety flags must remain false.
- Do not run appendMantulRestoreAuditCandidateA2aStage4(event), do not create/configure a sink, do not set Script Properties, do not enable Advanced Sheets service, and do not run any benchmark.

### Current disposition
- Candidate A remains PERFORMANCE FAIL / STOP.
- Candidate A2a: previous revision fake contracts PASS 52/52; latest release-inclusive timing revision awaits operator fake-contract retest.
- No A2a runtime append/performance test; no new sink/property/service; production restore NOT READY.


## HANDOFF — 5 Desember 2026, 16:01 — A2a 56/56 and benchmark harness review

### Latest fake-contract run
- 16:01:28: testMantulRestoreAuditCandidateA2aContractsStage4() returned ok:true, testOnly:true, tests:56, failures:[]; all safety flags false.
- This validates fake dependencies and corrected release-inclusive timing only. It is not a real Sheets API/runtime/performance test.

### Benchmark harness finding
- MantulRestoreAuditStage4CandidateABenchmark.gs is Candidate A-specific. It uses Candidate A Script Properties, Candidate A sink name, and appendMantulRestoreAuditCandidateAStage4(). Do not run or repoint it for A2a.
- Existing benchmark report discards raw per-trial tuples. A dedicated Candidate A2a benchmark harness must be created and fake-tested before runtime approval.

### Required next offline work
- Implement a dedicated A2a harness pinned to isolated project and A2a sink property only; one-time creation of a fresh single-tab A:G-only sink; synthetic canonical seed rows; 20 trials at ledger sizes 0/100/500/1000/5000; stop on first anomaly; full lockHold p95 <=1000ms and max <=2000ms; preserve raw per-trial evidence; nearest-rank percentile summaries.
- Every trial must require ACKNOWLEDGED, appendAttempted=true, apiResponseVerified=true, lockReleaseSucceeded=true. Never retry after dispatch or ambiguous outcome.
- After all ledger sizes pass, optional/approved performance-only short-lock probes: 20 overlapping probes, p95 <=500ms, zero timeouts. No semantic/race/fault-injection tests in this gate.
- Any runtime attempt makes the new sink immutable; no rerun, clear, reseed, or reuse.

### Current status / boundaries
- A2a fake contracts PASS 56/56.
- Dedicated A2a benchmark harness NOT YET IMPLEMENTED.
- Candidate A benchmark is not reusable; do not run it.
- No A2a sink, property, Advanced Sheets service enablement, runtime append, benchmark, or production access has occurred.
- Next task is source-only implementation and fake testing of the dedicated A2a benchmark harness. This is not authorization for runtime actions.


## HANDOFF — 5 Desember 2026, Candidate A2a benchmark harness source-only implementation

### Repository verification and starting point
- Branch: `restore-runtime-stage1-isolated`; isolated Apps Script project remains `1LUz0g6rrtRZYE5ILCuaJU1urwSTZ8w8GMNNpU-S7kmxa0Bs15VLIdAFC`.
- Re-read the latest handoff and journal entries. Latest operator result remains Candidate A2a fake contracts 56/56 at 16:01:28; no real sink, Script Property, Advanced Sheets service enablement, runtime append, or production access.
- Re-reviewed `MantulRestoreAuditStage4CandidateA.gs` and `MantulRestoreAuditStage4CandidateABenchmark.gs`. Candidate A benchmark is not reusable: it is bound to Candidate A property and append entrypoint.
- Latest confirmed source-sync baseline before this work: commit `51286360d534d031fb30ad0566d4e90239ea321e`, workflow #125 / run `47501482274`, push job and Apps Script push step SUCCESS.

### Source-only implementation
- Added `MantulRestoreAuditStage4CandidateA2aBenchmark.gs`.
- Dedicated entrypoints:
  - `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` — pure fake contracts only.
  - `createMantulRestoreAuditCandidateA2aSinkStage4()` — one-time new disposable sink bootstrap; not run.
  - `runMantulRestoreAuditCandidateA2aPerformanceStage4()` — one irreversible performance-first run; not run.
  - Separate short-lock probe prepare / holder / probe / summary functions; not run.
- Uses only the A2a sink property and rejects the production, backup, old test, Stage 2, Stage 3, and Candidate A sink IDs. A2a benchmark state, bootstrap state, raw tuple prefix, and probe keys are distinct from Candidate A.
- Bootstrap writes a one-time CREATING marker before creating a workbook, then validates a single AUDIT_EVENTS tab, exact A:G headers, header-only row count, and no content beyond column G before binding the A2a sink property. If bootstrap is interrupted, the marker blocks another automatic create attempt.
- Synthetic seed rows are canonical seven-field event rows and are written in contiguous A:G batches of at most 500.
- One monotonically growing ledger is measured at baselines 0/100/500/1000/5000, with 20 trials per baseline. Every raw tuple is persisted under a deterministic per-trial Script Property key and read back immediately. Tuple includes baseline/trial, status, lock wait, protected body, release duration, full lock hold, lookup, rows scanned, wrapper wall time, row/range/table metadata, API response verification, release success, and append attempted; no event payload is stored.
- Each trial must be ACKNOWLEDGED, appendAttempted, apiResponseVerified, lockReleaseSucceeded, and have finite/nonnegative timing fields with the full lock timing identity. Any anomaly stops immediately; individual lockHold >2,000 ms stops immediately. At each completed baseline, nearest-rank lockHold p95 must be <=1,000 ms and max <=2,000 ms. No retry, clear, reseed, or rerun.
- Raw records are stored one per property, bounded to 2,048 characters each; 100 trial records are expected at most. Script Properties quota and runtime behavior still require real isolated validation; do not treat the bound as proof of quota safety.
- Short-lock probes remain a separate performance-only phase after all five baselines pass: 20 overlapping samples, p95 wait <=500 ms, zero timeouts.
- Fake suite currently defines 19 assertions covering baseline/trial constants, nearest-rank percentiles, strict trial acceptance, timing identity, raw tuple fields/no payload, deterministic raw keys, stats, max threshold, and fixed thresholds. Operator execution is pending.

### Safety and next
- This is source-only preparation. No Apps Script runtime entrypoint was executed, no sink created, no property set, no Advanced Sheets service enabled, no real ScriptLock or Spreadsheet API access, and no production/backup/Gate/FACT/restore writer/trigger/deployment action.
- After the source push workflow succeeds, run only `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`. Expected: `ok:true`, `tests:19`, `failures:[]`, all safety flags false.
- Do not run sink bootstrap, performance harness, A2a append wrapper, or short-lock probes yet. A separate explicit approval is still required for one new disposable sink, A2a property configuration, Advanced Sheets enablement in the isolated project, and the performance-only run.
- Candidate A and Stage 3 remain PERFORMANCE FAIL / STOP. Candidate A2a core fake contracts remain PASS 56/56; production restore remains NOT READY.


### Harness hardening addendum — 5 Desember 2026
- Added a durable `DISPATCH_MAY_HAVE_STARTED` raw marker before each A2a append call. The marker is written and read back before dispatch, then replaced with the completed raw tuple. If execution terminates around dispatch, the marker preserves an unresolved attempt rather than losing the trial record.
- Before setting benchmark state to RUNNING, the harness refuses to start if any deterministic raw-trial key already exists. This prevents accidental overwrite/reuse after partial or orphaned evidence.
- One-time sink bootstrap now writes and verifies a CREATING marker before spreadsheet creation; an interrupted bootstrap blocks another automatic create.
- Added fake assertions for the dispatch-start marker. Current harness target is **20/20**, not 19.
- Latest source patch commit: `5ed77a5feb19a701992310f638709d476c8f12c9`; workflow #138 / run `47503533734` is queued/in progress at handoff update time. Wait for completed SUCCESS, including Apps Script push step, before asking operator to run the fake suite.
- Still source-only. Do not run sink creation, performance runner, append wrapper, or probes.


### A2a benchmark fake-test correction — 5 December 2026
- Operator fake suite at 16:22:58 returned 19/20 with one failure: `raw_key_is_deterministic`. All safety flags were false; no services or sink were accessed.
- Root cause: raw-key formula added one-based trial number to the baseline offset, shifting the first record from `001` to `002`. Corrected to `baselineIndex * trials + (trial - 1)`, then one-based formatting.
- Added explicit boundary assertions: first baseline trial 001, first baseline trial 20 = 020, next baseline starts 021, final baseline trial 20 = 100. Fake suite is now **24 assertions**.
- Invalid baseline/trial inputs fail closed with `RAW_KEY_ARGUMENT_OUT_OF_RANGE`.
- Fix commit: `4cbda4b85238e2d7e3252445651825d10bf03df6`. Wait for workflow SUCCESS including Apps Script push step; then rerun only `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`.
- No sink/bootstrap/runtime benchmark/Advanced Sheets enablement/production action has occurred.


### A2a benchmark contract review follow-up — 5 Desember 2026
- Operator menjalankan `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` pukul 16:31:53: `ok:true`, `tests:24`, `failures:[]`; seluruh safety flags false. Ini fake-only, bukan runtime/performance test.
- Workflow dokumentasi sebelumnya #143, #144, #145 seluruhnya selesai SUCCESS dan masing-masing push source ke isolated Apps Script project.
- Static review menemukan dua assertion raw-key yang menguji kondisi sama; satu diganti dengan assertion eksplisit bahwa baseline di luar daftar dan trial 0 ditolak fail-closed (`RAW_KEY_ARGUMENT_OUT_OF_RANGE`). Jumlah assertion tetap 24, tetapi cakupan uji lebih bermakna.
- Patch test-only commit `08e0f693913a9c2985d4340324a165167dee0d54`; tunggu workflow push source terbaru SUCCESS, lalu operator ulangi hanya `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` untuk mengonfirmasi 24/24 revisi.
- Tidak ada sink dibuat, property diset, Advanced Sheets service diaktifkan, runtime append/benchmark/probe dijalankan, atau akses production/backup/Gate/FACT/restore writer/trigger/deployment.
- Runtime approval tetap terpisah dan belum diminta/diberikan. Production restore NOT READY.


### A2a benchmark fake contracts — retest final 16:34:39, 5 Desember 2026
- Operator mengulang `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` setelah patch test-only commit `08e0f693913a9c2985d4340324a165167dee0d54` tersinkron ke isolated Apps Script project.
- Hasil: `ok:true`, `testOnly:true`, `tests:24`, `failures:[]`, phase `CANDIDATE_A2A_BENCHMARK_FAKE_CONTRACTS`.
- Semua safety flags tetap false: no Sheets API/Spreadsheet/Lock/Script Properties access, no sink creation, no production/backup/Stage2/Stage3/Candidate A/A2a sink access, no Gate/FACT/restore writer/trigger/deployment/production mutation, no exactly-once claim.
- Ini menutup fake contract gate untuk A2a benchmark harness. Ini bukan bukti runtime atau performa. Tidak ada sink bootstrap, Advanced Sheets enablement, append, benchmark ledger, atau short-lock probe yang dijalankan.
- Next decision is a separate, explicit runtime-test authorization discussion. Before approval, explain exact scope, disposable sink creation, Script Properties, Advanced Sheets service enablement, measured append to synthetic-only sink, possible partial/ambiguous outcomes and no rerun policy. Keep production/backup/Gate/FACT/restore writer/trigger/deployment out of scope.
- Candidate A and Stage3 remain PERFORMANCE FAIL/STOP; production restore remains NOT READY.


## HANDOFF — 5 Desember 2026 — Candidate A2a benchmark harness atomic-claim hardening (source-only)

### Source changes
- Candidate A2a benchmark harness source was hardened after the 16:34:39 fake-contract result (24/24 PASS).
- Added a small lock helper that always releases ScriptLock after its callback and fails closed when lock acquisition is unavailable.
- Sink bootstrap now obtains an atomic ScriptLock-protected claim: it checks both the sink property and bootstrap marker, then persists/readbacks `CREATING` before releasing the lock and creating the spreadsheet. Concurrent bootstrap calls cannot both win. If execution stops after the claim, `CREATING` remains a deliberate blocker; do not auto-clear or create another sink.
- Benchmark runner now requires bootstrap state exactly `READY`, verifies the pinned sink ID, and atomically claims `RUNNING` while checking all 100 deterministic raw-trial keys. A second runner sees the prior state and stops. The claim lock is released before spreadsheet seeding and before any A2a append wrapper call; no nested ScriptLock is introduced.
- State transitions use a short ScriptLock-protected read/write/readback section.
- Short-lock probe preparation, sample append (fresh read-modify-write), and summary/state transition are serialized under ScriptLock. Probe measurement occurs before the separate evidence-write critical section, so the second lock does not contaminate the measured wait interval. Sample count is capped at 20; parallel probes cannot overwrite one another's sample array.
- Holder cleanup uses nested try/finally so ScriptLock release is attempted even if writing the `DONE` marker throws.
- Probe lock-release exceptions are retained in the sample and cause fail-stop; summary requires zero timeouts and zero release failures.

### Fake contract coverage
- Added 9 fake assertions for lock callback execution/release, callback-error cleanup, lock-unavailable fail-closed behavior, single-winner bootstrap claim, bootstrap READY prerequisite, single-winner runner claim, and lock release from claim helpers.
- Benchmark fake suite expected count is now **33 assertions** (previous 24 + 9). This is not yet a PASS result; the operator has not rerun it against the new source.
- These tests exercise fake lock/property dependencies sequentially. They do not prove real Apps Script ScriptLock concurrency, nor do they prove global exactly-once behavior.

### Commits and source sync
- Fake-test additions commit: `55aa07641a4f59bd7e3d9bd7577f31a231646618`.
- Atomic claim / probe serialization commit: `8412eac225322473aa8e542de6ad4e3cfbe63cbb`.
- Probe release-failure handling commit: `223efe21dc16553030f4f43dbc019ee728f38532`.
- Latest source workflow run `47526768005` was **in progress** when this handoff entry was prepared; its `push-test-project` job was running the `Push source to isolated test Apps Script project` step. Do not claim source sync success until the run and that step finish SUCCESS.

### Safety / current disposition
- Source-only changes. No Apps Script function was executed by the assistant; no sink was created; no Script Properties were written; Advanced Sheets Service was not enabled; no benchmark or short-lock probe was run.
- No production, backup, Gate, FACT, restore writer, trigger, deployment, or production mutation was accessed.
- Stage 3 and Candidate A remain PERFORMANCE FAIL / STOP. Candidate A2a core fake contracts previously PASS 56/56. Candidate A2a benchmark harness fake contracts previously PASS 24/24; revised 33-assertion suite awaits operator retest. Real API/runtime/performance remains NOT TESTED. Production restore remains NOT READY.

### Next
1. Confirm workflow `47526768005` and its isolated Apps Script push step complete SUCCESS.
2. Then run only `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` in the isolated Apps Script editor and send the complete log. Expected: `ok:true`, `tests:33`, `failures:[]`, and all safety flags false.
3. Do not run sink bootstrap, append wrapper, benchmark runner, prepare/hold/probe/summary runtime functions, enable Advanced Sheets Service, or access production/backup/Gate/FACT/restore writer/trigger/deployment. Any real performance experiment still requires separate explicit approval.


### Post-checkpoint sync verification — 5 Desember 2026
- Source commit `223efe21dc16553030f4f43dbc019ee728f38532`: workflow run `47526768005` completed SUCCESS; job `push-test-project` and step `Push source to isolated test Apps Script project` both SUCCESS.
- Handoff commit `c3a7591759b578f3c00f5a644c1c077870e0bec9`: workflow run `47526823390` completed SUCCESS; isolated Apps Script push step SUCCESS.
- Source is synced to the isolated Apps Script project. This is source sync only, not a web-app deployment and not a runtime test.


## HANDOFF UPDATE — 5 Desember 2026 — Candidate A2a benchmark fake contracts 33/33 PASS

### Operator-provided result
At 20:50:19, operator ran only `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` in the isolated Apps Script project. Exact result:
- `ok:true`, `testOnly:true`, phase `CANDIDATE_A2A_BENCHMARK_FAKE_CONTRACTS`.
- `tests:33`, `failures:[]`.
- All safety flags false: no real Sheets API, Spreadsheet, Lock, Script Properties, sink creation, production/backup/old sink, Gate/FACT/restore writer/trigger, Advanced Sheets enablement, deployment, production mutation, or exactly-once claim.
- Result note explicitly states pure fake harness contracts only; no Apps Script service accessed.

### Documentation/source workflow verification
- Source push run `47526768005`: SUCCESS, including isolated Apps Script push step.
- Handoff update run `47526908036`: SUCCESS.
- Journal update run `47526912687`: SUCCESS.
- These confirm source synchronization only, not real runtime/performance testing or web-app deployment.

### Updated disposition
- Candidate A2a benchmark fake contracts: **PASS 33/33**.
- Candidate A2a core fake contracts: prior **PASS 56/56**.
- Real Apps Script lock/concurrency behavior: NOT TESTED by this fake suite.
- Real Sheets API append/readback behavior: NOT TESTED.
- Candidate A2a performance benchmark and short-lock probes: NOT RUN.
- Stage 3 and Candidate A remain PERFORMANCE FAIL / STOP.
- Production restore remains NOT READY.

### Next action
The fake-contract gate is closed. Next is a separate design/safety review of the exact isolated runtime experiment, including sink creation, dedicated Script Properties, Advanced Sheets Service enablement, append ambiguity/no-retry policy, total Script Properties quota, and evidence retention. Do not execute bootstrap, benchmark, or probes until the operator gives explicit approval for that runtime scope. Production, backup, Gate, FACT, restore writer, triggers, and deployment remain excluded.

## HANDOFF UPDATE — 5 Desember 2026 — Candidate A2a durable short-lock probe attempts (source-only)

### Source changes
- Candidate A2a short-lock probe now claims deterministic per-attempt Script Property markers (PROBE_ATTEMPT_01 through _20) under a short ScriptLock before starting measurement.
- Marker is persisted/read back as STARTED before measured lock acquisition. An interruption leaves a visible incomplete attempt.
- Completion changes the same marker to COMPLETE with the sample, then appends the sample to the serialized probe summary array under the same critical section. Marker/array disagreement blocks a passing summary.
- Probe attempt counter is initialized during prepare and incremented atomically with marker creation. No more than 20 attempts can be claimed.
- Summary audits every claimed marker and requires exactly 20 claimed attempts, 20 complete markers, 20 aggregate samples, zero timeout, zero release failure, zero non-overlapped samples, and p95 within threshold.
- A non-overlapped attempt is durably recorded as invalid and forces PROBE_FAIL_STOPPED; its index cannot be retried or replaced.
- Added six fake assertions for STARTED-before-measurement, interrupted attempt rejection, completion persistence, completed marker acceptance, corrupt marker rejection, and the 20-attempt ceiling.
- New expected benchmark fake contract count: 39. This is a target only; operator has not run the revised source.

### Limits / remaining review
- This is source-level evidence design plus fake contracts; it does not establish real Script Properties atomicity, ScriptLock concurrency, quota capacity, or runtime timing.
- The aggregate probe array remains for summary/report convenience; per-attempt markers are the durable completeness ledger.
- Total Script Properties quota and worst-case aggregate+marker+100 raw tuple budget remain to be assessed before runtime approval.
- Bootstrap interrupted after spreadsheet creation but before sink ID/READY persistence remains a manual-recovery blocker; no automatic sink discovery, cleanup, or replacement is permitted.
- Do not execute bootstrap, append, benchmark, prepare/holder/probe/summary runtime entrypoints, or enable Advanced Sheets Service without separate explicit approval.

### Current safety disposition
- Source-only changes on restore-runtime-stage1-isolated; no sink/property/runtime/production/backup/trigger/deployment operation was performed by the assistant.
- Stage 3 and Candidate A remain PERFORMANCE FAIL / STOP.
- Candidate A2a benchmark fake contracts prior operator result: 33/33 PASS for previous source revision. Revised suite target is 39 assertions and awaits operator execution.
- Candidate A2a real runtime/performance remains NOT TESTED; production restore remains NOT READY.

### Next
1. Run source static checks and sync workflow for this revision.
2. Operator runs only testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4() in isolated Apps Script; expected 39 tests, zero failures, all safety flags false.
3. Review complete Script Properties quota budget and bootstrap orphan recovery policy before separate runtime approval.
## HANDOFF UPDATE — 5 Desember 2026 — A2a probe failure-path hardening (source-only)

### Operator checkpoint
- Operator reran testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4() at 21:51:49.
- Result: ok:true, testOnly:true, tests:55, failures:[].
- All real-service, sink, production, backup, Gate, FACT, restore-writer, trigger, Advanced Sheets enablement, deployment, production-mutation, and exactly-once flags were false. This is fake-only validation, not runtime/performance evidence.

### Source-only findings and correction
- Review found claim-path ambiguity: UserLock acquisition failure returned a transient unavailable status while leaving ARMED; releaseLock failure after a successful callback could leave MEASURING while reporting failure. Such an attempt must not be retried or mistaken for a valid sample.
- Added mantulAuditRT4A2aBMFailProbeAttempt_(): best-effort durable FAILED poison marker with readback. If poison write/readback itself fails, the prior ARMED/MEASURING marker remains incomplete and the audit rejects it.
- mantulAuditRT4A2aBMStartProbeAttempt_() now converts claim acquisition/callback/release ambiguity into a FAILED attempt. Since attempt index was already consumed at arm time, no retry/reset is allowed.
- Holder ScriptLock acquisition failure now poisons the same armed attempt and transitions the benchmark state to PROBE_FAIL_STOPPED.
- Attempt audit now requires COMPLETE plus a well-formed sample with matching index, overlap=true, no timeout, successful lock release, and finite nonnegative lock-wait metric. A malformed or semantically invalid COMPLETE marker is rejected.
- Added fake contracts for UserLock unavailable, UserLock release failure, retry rejection, invalid COMPLETE/non-overlap, invalid COMPLETE/release failure, and holder lock unavailable. Suite count is now 61 assertions.

### Latest source checkpoint
- Branch: restore-runtime-stage1-isolated.
- Latest source commit: 762559815854eb78b18ee041e3f9a32ea32292c5.
- Latest source blob: 94c32317d0bfee676739c384773c5d89ed1ffc50.
- Expected fake-only retest: testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4(), target ok:true, tests:61, failures:[], all safety flags false.
- Static validation still required after this exact revision; do not assume the 55/55 operator result validates these later edits.

### Concurrency boundary
- UserLock coordinates executions for the same user; it is not a cross-user mutex. Any future runtime probe procedure must be restricted to one authorized operator/account unless a separate cross-user coordination design is implemented and reviewed. Do not describe UserLock as global exclusivity.
- This source-only correction does not prove Apps Script lock semantics, property-write durability, or runtime behavior.

### Safety disposition and next
- No sink creation, Script Properties runtime write, Advanced Sheets enablement, append, benchmark, arm/holder/probe/summary runtime execution, production/backup/Gate/FACT/restore-writer/trigger access, or deployment was performed by the assistant.
- Next: static source validation, workflow push-step verification, then operator runs only the fake contract function for 61 assertions.
- Real Candidate A2a runtime/API/performance remains NOT TESTED; Stage 3 and Candidate A remain PERFORMANCE FAIL / STOP; production restore remains NOT READY.

### Follow-up correction — 5 Desember 2026
- Final source commit after the first failure-path patch: 8d80be33836e5190b37ba05c7678fb6ef8e0bbc2; blob 6672f9d50b1952c0eef0b63112741de71192c9b1.
- Failure-poison helper now also writes and reads back PROBE_FAIL_STOPPED directly (without waiting for ScriptLock, which may be the lock that failed). Summary moves to STOPPED whenever any claimed attempt is incomplete, not only when 20 samples are collected.
- Final static validation: 36 function declarations, no duplicates; 61 fake assertions; lexical delimiters/strings/comments balanced. This is not a full Apps Script parser.
- Source workflow run 47533506997: isolated Apps Script push step completed SUCCESS. Workflow post-job cleanup may still be finishing; this is not deployment.
- Operator must run only the fake contract function against this final source revision; target 61/61. Prior 55/55 predates these changes.


## HANDOFF UPDATE — 5 Desember 2026 — A2a probe evidence reconciliation + service-free fake test (source-only)

### Operator checkpoint
- Operator confirmed the prior benchmark fake-contract revision passed **61/61** at 22:09:27. That result applies only to the source revision before this update.

### Source-only review findings and corrections
- Probe audit previously validated each durable COMPLETE marker but did not reconcile its sample against the aggregate probe array used for percentile calculations. A missing or altered aggregate sample could therefore leave the run apparently pending or permit evidence divergence.
- The probe audit now requires:
  - aggregate sample array length to equal the claimed attempt count;
  - every marker to be COMPLETE with matching attempt/sample index;
  - overlap exactly true, timeout exactly false, lock release exactly true;
  - lock-wait to be a finite nonnegative JavaScript number (not a coercible null/string);
  - aggregate sample JSON to match the corresponding durable marker sample.
- Any incomplete marker or aggregate mismatch makes the performance gate fail closed and transitions the run to STOPPED. The summary reports aggregateSampleMismatches.
- Holder ScriptLock acquisition failure already invokes the poison helper, which persists and verifies PROBE_FAIL_STOPPED without ScriptLock. Removed the redundant subsequent ScriptLock state update, which could block/fail on the exact lock contention being handled.
- Added three fake assertions for aggregate tampering, missing aggregate evidence, and nonnumeric lock-wait values. Suite target is now **64 assertions**.
- Source review found the fake-test entrypoint itself called ScriptApp.getScriptId() via the project guard and Logger.log() at completion. Although it did not touch Sheets, Spreadsheet, LockService, or PropertiesService, those were still Apps Script service calls and contradicted the stronger “no Apps Script service is accessed” statement. Removed the guard and Logger call from the fake-only test entrypoint. It now uses in-memory fake properties/locks and pure JavaScript only; runtime entrypoints retain their project guard.
- Static call scan of the fake-test function body found **zero direct references/calls** to ScriptApp, Logger, PropertiesService, LockService, SpreadsheetApp, Sheets, or Utilities.

### Latest source checkpoint
- Branch: restore-runtime-stage1-isolated.
- Source commits:
  - 6c56195bd2042752a06a7ab3acde7949bf6176f1 — aggregate evidence reconciliation and holder fail-stop cleanup.
  - 25f7d01e9bc4c893bca574e1c8e8f6fcc9a37108 — service-free fake test entrypoint.
- Latest source blob: c6b888a55bc79eac55c17808c073850d7d8f8eb1.
- Static checks: 36 function declarations, no duplicate declarations, 64 fake assertions, and zero direct Apps Script service calls in the fake-test entrypoint. This is source inspection, not a full Apps Script parser or runtime proof.
- Source push workflow run 47535125661 is still in progress at the time of this handoff update. Do not ask operator to run the test until the isolated Apps Script push step is SUCCESS.

### Next
1. Verify workflow 47535125661, specifically “Push source to isolated test Apps Script project”, is SUCCESS.
2. Operator then runs only testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4(); expected ok:true, tests:64, failures:[], and all safety flags false.
3. If 64/64 passes, close this source-review correction checkpoint and continue source-only design review. Do not run bootstrap, benchmark, prepare, arm, holder, probe, summary, or enable Advanced Sheets Service without separate explicit approval.
4. No runtime experiment, sink creation, property mutation, production/backup/Gate/FACT/restore-writer/trigger access, or deployment is authorized by this update.

### Status
- Candidate A2a real Apps Script runtime/API/performance: **NOT TESTED**.
- Stage 3 and Candidate A: **PERFORMANCE FAIL / STOP**.
- Production restore: **NOT READY**.


### Small follow-up — preserve visible fake-test result without Apps Script services
- Source commit 7434cdade7092742e646cfb2b015d5a83115dbe4 (blob 4da85f11c96b767cde41cc8ff4d62b358e3383e3) adds console.log(JSON.stringify(result)) to the fake-only test entrypoint so the operator can see the returned 64-assertion report in the execution log.
- console is the V8 runtime logging interface; the fake-test function still makes zero direct calls to Apps Script services (ScriptApp, Logger, PropertiesService, LockService, SpreadsheetApp, Sheets, Utilities).
- This follow-up supersedes the prior latest-source SHA in this handoff. Reverify the source-push workflow before asking for the 64-test rerun.


## HANDOFF UPDATE — 5 Desember 2026 — 64/64 operator pass + malformed aggregate fail-stop (source-only)

### Operator checkpoint
- Operator ran the prior service-free Candidate A2a fake contract suite at 22:20:10.
- Result: ok:true, testOnly:true, tests:64, failures:[]; all real Sheets/Spreadsheet/Lock/Properties, sink, production, backup, Stage2/Stage3/Candidate A/Candidate A2a sink, Gate, FACT, restore-writer, trigger, Advanced Sheets, deployment, production-mutation, and exactly-once flags were false.
- This validates the 64-assertion revision only. It is not runtime/API/performance evidence.

### Further source-only review finding
- Summary previously called JSON.parse on the aggregate probe property without a guarded shape check. Malformed JSON or a non-array could throw before the run state was changed to STOPPED. This could leave a corrupt evidence set labeled pending.
- Added pure helper mantulAuditRT4A2aBMParseProbeAggregate_() to reject invalid JSON, non-array roots, and null/array/non-object sample entries.
- Summary now converts these aggregate parse/shape failures into a durable STOPPED state with readback verification and returns FAIL_STOP plus a diagnostic reason. It also now reports aggregateSampleMismatches in its ordinary summary result.
- Added four fake assertions: valid aggregate acceptance, malformed JSON rejection, non-array rejection, and invalid sample-shape rejection.
- The new fake suite target is **68 assertions**.

### Latest source checkpoint
- Branch: restore-runtime-stage1-isolated.
- Source commit: 392c7edab8a0c3855f55d3e9de23f26288ab0240.
- Source blob: c4efa7f7c2f9f8710ab743582ab5284fbd7ffdf7.
- Static checks: 37 function declarations, no duplicate declarations, 68 fake assertions, zero direct Apps Script service calls in the fake-test entrypoint, and summary output includes aggregate mismatch count.
- This is source inspection, not a full Apps Script parser or runtime proof.
- Source push workflow run 47535765835 was IN_PROGRESS when this handoff was written. Do not ask operator to run the 68-test function until its isolated Apps Script push step is SUCCESS.

### Next
1. Verify workflow 47535765835, specifically the isolated Apps Script source-push step.
2. Operator then runs only testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4(); expected ok:true, tests:68, failures:[], all safety flags false.
3. If 68/68 passes, continue source-only design review. No runtime bootstrap, sink creation, benchmark, prepare, arm, holder, probe, summary, Advanced Sheets enablement, production/backup/Gate/FACT/restore-writer/trigger access, or deployment without separate explicit approval.

### Status
- Candidate A2a real Apps Script runtime/API/performance: NOT TESTED.
- Stage 3 and Candidate A: PERFORMANCE FAIL / STOP.
- Production restore: NOT READY.


## 5 Desember 2026 — Candidate A2a fake 68/68 PASS dan probe contention guard
- Operator mengonfirmasi pukul 22:24:49: fake-only contracts **68/68 PASS**, failures kosong, dan seluruh safety flags false. Ini menguji source sebelum hardening lanjutan di bawah; bukan runtime/API/performance.
- Source-only review menemukan audit marker probe menerima `lockWaitMs: 0` walaupun `overlapped:true`. Marker ACTIVE yang tertinggal akibat jalur holder yang gagal menulis DONE berpotensi membuat probe yang sebenarnya tidak menunggu lock terlihat seperti overlap.
- Source diperketat: sample COMPLETE hanya valid jika `lockWaitMs` bertipe number, finite, dan **lebih besar dari 0**. Fake suite bertambah menjadi **69 assertions**, termasuk penolakan zero-wait sample.
- Latest source commit: 28b1c31b54f727aeb2e75dccd627808dc000cf55; blob: 858d0b0d10e231d55a191dce844ca2cfb4da13f7. Menunggu operator menjalankan ulang hanya `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` setelah source push ke isolated project SUCCESS.
- Tidak ada runtime entrypoint, sink, Script Properties runtime, Advanced Sheets Service, spreadsheet, production/backup/Gate/FACT/restore writer/trigger/deployment yang dijalankan atau diakses. Production restore tetap NOT READY.


### Verifikasi workflow setelah patch zero-wait
- Workflow source commit `28b1c31b54f727aeb2e75dccd627808dc000cf55`: run `47536211319`, job `push-test-project` dan step `Push source to isolated test Apps Script project` = **SUCCESS**.
- Workflow commit handoff `4d05c6399079a26d12c94bd905bd8ba177088ad1`: run `47536221447` = **SUCCESS**.
- Workflow commit jurnal `6424f042dc0d49fc037dec500305ac7e179c9fd6`: run `47536228621` = **SUCCESS**.
- Static source check setelah push: 955 lines, 37 function declarations, 0 duplicate declarations, 69 fake assertions (70 kemunculan `check(` termasuk deklarasi helper), zero-wait guard/test ada. Pemeriksaan ini bukan parser Apps Script penuh.
- Operator berikutnya hanya menjalankan `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`, target `tests:69`, `failures:[]`, seluruh safety flags false.


## 5 Desember 2026 — Audit probe overlap holder timing (source-only; retest pending)
- Operator mengonfirmasi pukul 22:28:53 fake-only contracts **69/69 PASS** untuk source sebelum patch overlap timing ini. Semua safety flags false. Hasil tersebut bukan bukti runtime/performance dan tidak mengesahkan patch yang dibuat setelahnya.
- Audit lanjutan menemukan `lockWaitMs > 0` belum cukup membuktikan probe benar-benar overlap dengan holder: marker `ACTIVE` dapat tertinggal jika penulisan `DONE` gagal dan ScriptLock kemudian dilepas.
- Source ditambah helper murni `mantulAuditRT4A2aBMProbeOverlapValid_()`. Sampel kini harus membawa timestamp holder/probe, holder age konsisten, age maksimal 800 ms, dan wait aktual minimal `1000 - holderAge - 100` ms. Audit marker memanggil helper yang sama; mismatch membuat probe fail-stop.
- Probe menghitung waktu tunggu dari timestamp tepat sebelum `tryLock`; seluruh referensi timer pada jalur probe telah diperiksa agar tidak memakai variabel lama.
- Fake suite kini **72 assertions** (69 sebelumnya + 3 tes helper: valid overlap, stale ACTIVE ditolak, wait terlalu singkat ditolak). Static source check: 979 lines, 38 fungsi, 0 deklarasi duplikat, helper dipakai audit, 0 undefined `started` pada fungsi probe.
- Latest source commit: `69935dbb981aeeffb3965b17df61828ceb00dc1f`; blob: `3a7c27903cb7f5d77d245bcec01f0531d68897b7`. Menunggu workflow push isolated project SUCCESS dan operator menjalankan ulang hanya `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` dengan target 72/72.
- Tidak ada runtime entrypoint, sink, Script Properties runtime, Advanced Sheets Service, spreadsheet, production/backup/Gate/FACT/restore writer/trigger/deployment yang dijalankan atau diakses. Production restore tetap NOT READY.


### Koreksi hasil probe dan source commit terbaru
- Review pasca-patch menemukan hasil fungsi probe masih mengembalikan `ok:true` bila lock probe berhasil diambil tetapi validasi overlap timing gagal; state memang sudah fail-stop, namun flag hasilnya menyesatkan.
- Dikoreksi menjadi `ok: !probeFailure && overlapValid`, sehingga overlap yang tidak terkonfirmasi juga mengembalikan `ok:false`.
- Latest source commit sekarang `61448c0a2298815594e16f72334dde9afcd5115f`, blob `7dc031b0c414018256179fa280fbf02483f8f3de`. Karena ada patch koreksi setelah source commit sebelumnya, tunggu workflow commit terbaru SUCCESS sebelum operator retest.
- Target fake suite tetap 72 assertions; source harus diuji ulang dari commit terbaru. Tidak ada runtime execution.


## HANDOFF TERBARU — 5 Desember 2026, setelah checkpoint 72/72 — Candidate A2a source-only hardening

### Tujuan besar proyek
Kita sedang membangun jalur **backup, rollback, dan restore Mantul Dashboard yang dapat diaudit dan fail-closed**, bukan sekadar membuat fungsi restore yang bisa menyalin sheet. Sasaran akhirnya adalah memulihkan FACT produksi secara terkendali, mempertahankan identitas sheet yang diwajibkan, mencegah operasi bersamaan yang berbahaya, menyimpan bukti sebelum/sesudah I/O, mendeteksi hasil ambigu, dan hanya mengizinkan langkah berikutnya jika semua verifikasi independen lulus. Tidak boleh mengklaim exactly-once secara global.

### Arsitektur dan pekerjaan yang sudah dibangun
1. **Maintenance Gate** — maintenance mode, lease/import/build sessions, audit, serta gating endpoint dashboard/import/refresh/build tertentu. Scope read-quiescence untuk doGet/Page1 dan external edits masih perlu keputusan; external spreadsheet edits dapat melewati Gate dan membutuhkan freeze operasional.
2. **Backup dan operation evidence** — source/backup binding, manifest/fingerprint/revision/currentness/Gate state. Fingerprint adalah checksum konsistensi, bukan autentikasi.
3. **Restore planner/session** — target in-place restore untuk `P2_OUTLET_FACT` dan `P34_EVENT_FACT`, mempertahankan sheet IDs dan menghindari tab/grid baru. `RAW_DATA_SALES`, `P2_EVENT_INDEX`, dan `P1_FACT` dikecualikan.
4. **Persistence/audit/recovery** — deterministic batch IDs, persist-before-I/O, readback, independent verifier, recovery coordinator, fail-closed saat ambigu. Tidak ada auto lease cleanup/expiry atau auto membuka Gate.
5. **Runtime adapter stages** — Stage1 real Script Properties/ScriptLock smoke terbatas; Stage2 audit append/reconciliation dan same-project concurrency pernah lulus semantic cases tetapi lock hold O(N) terlalu lama; Stage3 performa FAIL/STOP; Candidate A performa FAIL/STOP.
6. **Candidate A2a** — kandidat append audit memakai Advanced Sheets `Sheets.Spreadsheets.Values.append()` dengan `includeValuesInResponse`, dirancang untuk menghindari flush/readback terpisah. Fake contract suite murni JavaScript sudah berkembang; real Apps Script runtime/API/performance belum diuji.

### Status terkini yang harus dianggap otoritatif
- Repo: `Reriolov4/Mantul-Dashboard`.
- Branch: `restore-runtime-stage1-isolated`.
- File: `MantulRestoreAuditStage4CandidateA2aBenchmark.gs`.
- Operator mengonfirmasi pada **22:35:17**: source sebelum hardening terbaru lulus **72/72**, `failures:[]`, seluruh safety flags false. Hasil tersebut hanya berlaku untuk commit sebelum patch terbaru.
- Source-only audit menemukan typo `probeStartedAtMsAt` pada jalur probe; variabel tidak didefinisikan dan akan membuat pemeriksaan marker holder melempar ReferenceError. Diganti dengan helper murni `mantulAuditRT4A2aBMHolderFresh_()`, yang menerima hanya timestamp numerik finite, positif, tidak di masa depan, dan umur marker maksimal 800 ms. Ditambahkan tiga fake assertions.
- Review lanjutan menemukan kegagalan `releaseLock()` pada tahap completion dapat terjadi setelah marker COMPLETE dan aggregate tersimpan. Sebelumnya exception dapat keluar tanpa mem-poison attempt. Fungsi completion kini menangkap error callback/lock-release dan memanggil poison helper untuk menulis marker FAILED serta state `PROBE_FAIL_STOPPED`; ditambahkan satu fake assertion.
- Target fake suite terbaru: **76 assertions**. Hasil operator untuk revisi ini masih MENUNGGU.
- Latest source commit: `180d0b23fd77641c69246bd2599076847a12e57b`.
- Latest source blob: `234d29ab2093260ff2bc2e3a562d39f888c2eee3`.
- Static source review: 1007 lines, 39 function declarations, 0 duplicate names, 76 fake assertions, lexical delimiter/string/comment scan bersih, typo lama tidak ada, dan tidak ditemukan token pemanggilan Apps Script service dalam body fake-test. Ini bukan full Apps Script parser atau runtime proof.
- Isolated source push workflow **#210 / run 47537575065**: job `push-test-project` SUCCESS; step **“Push source to isolated test Apps Script project” SUCCESS**. Ini source sync saja, bukan deployment.
- Hasil **72/72** tetap bukti untuk source revision sebelumnya. Jangan menyebut 76/76 lulus sebelum operator menjalankan ulang.

### Langkah berikutnya — hanya satu tindakan operator
Jalankan hanya fungsi fake-only ini pada isolated Apps Script project yang sudah menerima source commit terbaru:
```javascript
testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()
```
Target: `ok:true`, `testOnly:true`, `tests:76`, `failures:[]`, dan seluruh safety flags tetap `false`.

Setelah hasil 76/76 diterima, lanjutkan **source-only audit** terhadap seluruh jalur ARM → holder → probe → completion → summary, termasuk lock-release failure dan state transition. Jangan langsung menjalankan runtime.

### Larangan yang tetap berlaku
Tidak ada approval untuk:
- membuat Candidate A2a sink;
- menjalankan bootstrap, budget runtime preflight, ledger benchmark, prepare, arm, holder, probe, summary, atau runtime service probe;
- menulis Script Properties runtime atau memakai real ScriptLock/Spreadsheet/Sheets API;
- mengaktifkan Advanced Sheets Service;
- mengakses/mengubah production spreadsheet, backup, Maintenance Gate, FACT sheets, restore writer, triggers;
- deployment atau mutasi production.

Fake-only test di atas adalah satu-satunya tindakan yang diminta sekarang. Semua runtime action memerlukan approval eksplisit terpisah. Jangan menganggap approval untuk melanjutkan source review sebagai approval runtime.

### Status readiness
- Candidate A2a real runtime/API/performance: **NOT TESTED**.
- Stage 3 dan Candidate A: **PERFORMANCE FAIL / STOP**.
- End-to-end restore integration/rehearsal final: belum lulus.
- Production restore: **NOT READY**.
- Tidak ada exactly-once guarantee.

### Instruksi pembuka untuk sesi ChatGPT berikutnya
Mulai dengan membaca bagian HANDOFF terbaru ini dan `JURNAL_PEKERJAAN_MANTUL.md`. Pahami bahwa proyek ini adalah engineering jalur backup/rollback/restore yang aman dan dapat diaudit. Jangan membangun ulang proyek dari nol; lanjutkan arsitektur yang ada kecuali audit membuktikan perlu perubahan desain. Pertahankan batas source-only. Langkah pertama adalah meminta hasil operator untuk fungsi fake-only `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` dengan target 76/76. Jangan menjalankan runtime, membuat sink, mengaktifkan Advanced Sheets, menyentuh production/backup/Gate/FACT/trigger, atau deploy. Setelah 76/76, lanjutkan audit source-only dan perbarui handoff serta jurnal lagi.

## 5 Desember 2026 — Candidate A2a 76/76 PASS dan hardening ARM/SUMMARY (source-only)

### Konfirmasi operator
- Pukul 22:46:50 operator menjalankan testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4().
- Hasil: ok:true, testOnly:true, tests:76, failures:[]
- Seluruh flags real Sheets API, Spreadsheet, Lock, Script Properties, sink, production, backup, Stage2/Stage3/Candidate A/Candidate A2a sink, Gate, FACT, restore writer, trigger, Advanced Sheets enablement, deployment, production mutation, dan exactly-once tetap false.
- Ini mengesahkan source commit 180d0b23fd77641c69246bd2599076847a12e57b, bukan perubahan source hardening setelahnya.

### Temuan source-only lanjutan
1. ARM lock-release failure: mantulAuditRT4A2aBMArmProbeAttempt_() sebelumnya tidak menangkap kegagalan releaseLock() setelah marker ARMED/counter berhasil ditulis. Kini attempt yang sudah mulai diklaim dipaksa menjadi marker FAILED dan state PROBE_FAIL_STOPPED jika callback/lock release gagal. Kegagalan sebelum index diklaim tetap dilempar karena belum ada attempt yang dibuat.
2. SUMMARY lock lifecycle: summary sebelumnya menulis PERFORMANCE_PASS di dalam callback yang masih berada di bawah ScriptLock. Jika pelepasan lock gagal setelah callback, state dapat tertinggal sebagai PASS meskipun fungsi summary gagal. Kini callback hanya menghitung hasil; state PERFORMANCE_PASS baru ditulis dan diverifikasi setelah wrapper memastikan lock berhasil dilepas. Jika lock/callback/pass commit gagal, helper berusaha mengubah state menjadi STOPPED dan memverifikasi readback.
3. Ditambahkan tiga fake assertions: ARM release failure mem-poison attempt; summary release failure tidak meninggalkan PERFORMANCE_PASS; summary callback failure mem-poison state STOPPED.

### Source terbaru dan validasi statis
- Source commit: 6e257cc76c2aa92a4d5ffbebc938a805b7bce1a6.
- Source blob: 1e557022f0318be7b9caede115890e52775a4f48.
- File MantulRestoreAuditStage4CandidateA2aBenchmark.gs, branch restore-runtime-stage1-isolated.
- Static scan: 1069 lines, 40 function declarations, 0 duplicate declarations, 79 fake assertions, delimiter/string/comment lexical scan bersih, typo lama tidak ada, fake-test body tidak memiliki token pemanggilan Apps Script service.
- Static scan bukan parser Apps Script penuh dan bukan runtime proof.
- Isolated source push workflow #215 / run 47538462796: job push-test-project SUCCESS; step Push source to isolated test Apps Script project SUCCESS. Bukan deployment.

### Next action
- Operator menjalankan hanya testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4() pada isolated project. Target: ok:true, tests:79, failures:[], seluruh safety flags false.
- Hasil 76/76 adalah valid untuk commit sebelumnya saja; jangan menyebut source 79 assertions sudah lulus sebelum hasil operator diterima.
- Jika 79/79 lulus, lanjutkan source-only audit pada state machine ARM → holder → probe → completion → summary dan periksa recovery/poison behavior. Jangan lompat ke runtime.

### Batas
- Tidak ada runtime function atau Apps Script service yang dijalankan oleh assistant.
- Tidak ada sink dibuat, Script Properties runtime ditulis, Advanced Sheets diaktifkan, atau production/backup/Gate/FACT/restore writer/trigger diakses.
- Tidak ada deployment.
- Candidate A2a real runtime/API/performance: NOT TESTED.
- Stage 3 dan Candidate A: PERFORMANCE FAIL / STOP.
- Production restore: NOT READY. Tidak ada exactly-once guarantee.

### Instruksi sesi berikutnya
Mulai dari hasil 76/76 yang sudah dikonfirmasi operator, tetapi source saat ini sudah berkembang menjadi 79 assertions. Minta operator menjalankan hanya fake-only testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4() untuk target 79/79. Lanjutkan source-only review setelah hasilnya. Tidak ada approval runtime, sink creation, Advanced Sheets enablement, production/backup/Gate/FACT/trigger access, atau deployment.

## 6 Desember 2026 — Candidate A2a 79/79 PASS; probe-state fail-stop hardening (source-only)

### Konfirmasi operator untuk revisi sebelumnya
- Pukul 07:13:24 WIB operator menjalankan hanya `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`.
- Hasil: `ok:true`, `testOnly:true`, `tests:79`, `failures:[]`.
- Seluruh safety flags false: real Sheets API/Spreadsheet/Lock/Script Properties, seluruh sink, production, backup, Gate, FACT, restore writer, trigger, Advanced Sheets, deployment, production mutation, dan exactly-once claim.
- Hasil 79/79 ini mengesahkan source commit `6e257cc76c2aa92a4d5ffbebc938a805b7bce1a6` (bukan perubahan source setelahnya).

### Audit source-only setelah 79/79
1. `mantulAuditRT4A2aBMStartProbeAttempt_()` sebelumnya hanya mengembalikan status jika marker attempt hilang atau statusnya bukan ARMED. Jika marker menunjukkan `MEASURING`, berarti eksekusi sebelumnya mungkin terputus; jika marker hilang sementara counter sudah menunjuk index itu, ledger tidak konsisten. Keduanya sekarang memanggil fail-stop helper, menulis marker FAILED, dan mengubah state menjadi `PROBE_FAIL_STOPPED`.
2. Pemanggilan ulang pada marker `COMPLETE` kini ditolak dengan `PROBE_ATTEMPT_ALREADY_COMPLETE` tanpa menimpa bukti COMPLETE.
3. Audit ARM menemukan collision ordering: `claimedIndex` sebelumnya ditetapkan sebelum memeriksa apakah marker untuk index tersebut sudah ada. Jika marker COMPLETE lama ditemukan saat counter tidak sinkron, catch path dapat menimpa bukti tersebut menjadi FAILED. Kini marker lama dipertahankan, state diubah ke `STOPPED` dan diverifikasi, lalu helper mengembalikan `PROBE_ATTEMPT_MARKER_ALREADY_EXISTS_STOPPED`. `claimedIndex` baru ditetapkan setelah dipastikan belum ada marker.
4. Fake contracts baru mencakup interrupted MEASURING, missing marker, duplicate COMPLETE, dan ARM collision yang wajib mempertahankan bukti COMPLETE serta fail-stop state.

### Source terbaru dan sinkronisasi
- Branch: `restore-runtime-stage1-isolated` (branch dashboard utama `perf/page2-single-pass` tidak disentuh).
- Source commit terbaru: `789eaadee21789307b0afb37e9eee5fa4d84171f`.
- Source blob: `867406abd61d0b4dc0049d9cc83a74ff298d4d8a`.
- File: `MantulRestoreAuditStage4CandidateA2aBenchmark.gs`.
- Source push workflow #220 / run `47586888555`: completed SUCCESS; job `push-test-project` dan step `Push source to isolated test Apps Script project` SUCCESS. Ini source sync ke project Apps Script terisolasi, bukan deployment.
- Workflow perantara #218 dan #219 juga SUCCESS; revisi final yang harus diuji adalah commit #220 di atas.

### Validasi statis source final
- 1.113 baris.
- 40 top-level function declarations (44 termasuk 4 nested helper), tanpa duplikasi.
- 82 fake assertions.
- Pemeriksaan leksikal string/comment/delimiter seimbang.
- Fake-test entrypoint tidak memiliki pemanggilan Apps Script service.
- Pemeriksaan ini bukan parser Apps Script penuh dan bukan bukti runtime/API/concurrency nyata.

### Next action tunggal
Operator menjalankan hanya `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` pada isolated Apps Script project. Target revisi final: `ok:true`, `tests:82`, `failures:[]`, dan semua safety flags tetap false. Setelah hasil diterima, lanjutkan source-only audit; jangan menjalankan runtime benchmark/probe/summary.

### Batas keselamatan
- Tidak ada sink Candidate A2a dibuat; tidak ada Script Properties runtime ditulis; Advanced Sheets tidak diaktifkan.
- Tidak ada production/backup/Maintenance Gate/FACT/restore writer/trigger yang diakses atau diubah.
- Tidak ada deployment atau perubahan pada branch dashboard utama.
- Candidate A2a real runtime/API/performance tetap NOT TESTED.
- Stage 3 dan Candidate A tetap PERFORMANCE FAIL / STOP.
- Production restore tetap NOT READY. Tidak ada exactly-once guarantee.

---


## 6 Desember 2026 — Candidate A2a 82 assertion retry-contract correction

### Operator result
- Operator ran only `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`.
- Result at 07:18:53 WIB: `ok:false`, `testOnly:true`, `tests:82`, one failure: `failed_claim_cannot_be_retried`.
- All safety flags remained false. No real Sheets/Spreadsheet/Lock/Properties access, sink creation, production/backup/Gate/FACT/restore writer/trigger access, Advanced Sheets enablement, deployment, mutation, or exactly-once claim.

### Root cause
- The test expectation still asserted the legacy response `PROBE_ATTEMPT_NOT_ARMED`.
- After hardening, the retry path saw an already-persisted `FAILED` marker and called the generic fail helper again. This rejected measurement retry, but rewrote the failure marker/reason/timestamp, which is unnecessary and weakens evidence stability.
- Therefore the failing assertion exposed a real contract gap: FAILED must be terminal and immutable under retry.

### Source correction
- Source commit: `a7978ddcef317a937e374ba0a68990465bbfcc4a`.
- `mantulAuditRT4A2aBMStartProbeAttempt_()` now returns `PROBE_ATTEMPT_ALREADY_FAILED` immediately when it sees a FAILED marker.
- It does not rewrite the existing FAILED marker, reason, or timestamp.
- The fake assertion now verifies both terminal retry rejection and byte-for-byte preservation of the prior marker.
- Assertion count remains 82; 1,119 lines; 44 function declarations including nested helpers; no duplicate declarations.
- Static scan: fake-test entrypoint has no Apps Script service calls.
- This is source/static validation only. It is not an Apps Script runtime or concurrency proof.

### Next action
Run only `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` in the isolated Apps Script project. Expected `ok:true`, `tests:82`, `failures:[]`, with all safety flags false. Do not run runtime benchmark/probe/summary.

### Safety boundary
No runtime approval, sink creation, Advanced Sheets enablement, production/backup/Gate/FACT/restore-writer/trigger access, deployment, or main dashboard branch change. Production restore remains NOT READY; no exactly-once guarantee.

---

## 6 Desember 2026 — Candidate A2a 82/82 PASS; fake contracts complete for this revision

### Operator confirmation
- At 07:21:00 WIB, operator ran only `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`.
- Result: `ok:true`, `testOnly:true`, `tests:82`, `failures:[]`.
- All safety flags remained false: real Sheets API, Spreadsheet, Lock, Script Properties, sink creation, production, backup, Stage2/Stage3/Candidate A/Candidate A2a sinks, Gate, FACT, restore writer, trigger, Advanced Sheets enablement, deployment, production mutation, and exactly-once claim.
- The test note confirms a pure fake harness; no Apps Script service was accessed.

### Source synchronization
- Source commit: `a7978ddcef317a937e374ba0a68990465bbfcc4a`.
- Source push workflow #223 / run `47587118808`: job `push-test-project` SUCCESS; step `Push source to isolated test Apps Script project` SUCCESS.
- Handoff workflow #224 / run `47587140944`: job `push-test-project` SUCCESS; isolated source push step SUCCESS.
- Both workflows completed; this is synchronization to the isolated Apps Script test project, not a web-app deployment.

### Interpretation and next boundary
- The 82 fake contracts pass for the corrected source revision, including terminal/immutable FAILED retry behavior.
- This validates fake adapter contracts only. It does not validate real Apps Script services, real lock concurrency, Advanced Sheets append semantics, runtime timing, or restore integration.
- Continue source-only review of Candidate A2a state/evidence and adapter integration. Do not start runtime benchmark/probe/summary, create a sink, enable Advanced Sheets, or access production/backup/Gate/FACT/restore writer/triggers without separate explicit approval.
- Stage 3 and Candidate A remain PERFORMANCE FAIL / STOP. Candidate A2a real runtime/API/performance remains NOT TESTED. Production restore remains NOT READY. No exactly-once guarantee.

---

## 6 Desember 2026 — Candidate A2a terminal probe evidence preservation (source-only; 84 fake assertions pending)

### Audit finding
- Source-only review of ARM → holder → probe → completion → summary found that `mantulAuditRT4A2aBMFailProbeAttempt_()` unconditionally replaced the attempt marker with FAILED.
- A secondary failure after a COMPLETE marker had been persisted (for example, a later aggregate reconciliation failure) could overwrite the completed sample evidence. Repeated failure handling could also rewrite the original FAILED reason/timestamp.
- Although the run was fail-stopped, this weakened forensic immutability of terminal attempt evidence.

### Source correction
- The fail helper now treats COMPLETE and FAILED markers as terminal and immutable.
- It preserves the exact marker bytes and still writes/verifies run state `PROBE_FAIL_STOPPED`.
- Non-terminal ARMED/MEASURING/missing/corrupt markers retain the existing fail-marker behavior.
- It returns `PROBE_ATTEMPT_TERMINAL_MARKER_PRESERVED_STOPPED` when preserving terminal evidence.
- Two fake assertions added: secondary failure preserves COMPLETE evidence and stops the run; secondary failure preserves the original FAILED marker and stops the run.
- Assertion suite increased from 82 to **84**.

### Source checkpoint and static checks
- Branch: `restore-runtime-stage1-isolated`.
- File: `MantulRestoreAuditStage4CandidateA2aBenchmark.gs`.
- Source commit: `cc4f33934928077ca0bc6dd54694b5cf0a537ef4`.
- Blob SHA: `c73b81b7c3fedbb13e96cb80adc7174b47932bde`.
- 1,145 lines; 40 function declarations; no duplicate declarations; 84 fake assertions.
- Lightweight lexical delimiter/string/comment scan passed.
- Fake-test entrypoint scan found no Apps Script service-call tokens.
- These are static checks, not a full Apps Script parser or real-service proof.

### Next action and safety boundary
- Wait for source-push workflow SUCCESS, then operator runs only `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`; expected `ok:true`, `tests:84`, `failures:[]`, all safety flags false.
- No runtime benchmark/probe/summary, sink creation, Advanced Sheets enablement, production/backup/Gate/FACT/restore-writer/trigger access, or deployment is authorized by this source patch.
- Candidate A2a real runtime/API/performance remains NOT TESTED. Stage 3 and Candidate A remain PERFORMANCE FAIL / STOP. Production restore remains NOT READY. No exactly-once guarantee.

---



## 7 Desember 2026 — Candidate A2a completion-release contract alignment (source-only; 84 fake assertions pending)

### Operator result and diagnosis
- Operator ran only `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` at 08:48:59 WIB.
- Result: `ok:false`, `testOnly:true`, `tests:84`; one failure: `probe_completion_lock_release_failure_poison_marks_attempt`.
- All safety flags remained false. No real Sheets API, Spreadsheet, Lock, Script Properties, sink, production, backup, Gate, FACT, restore writer, trigger, Advanced Sheets enablement, deployment, production mutation, or exactly-once claim.
- Root cause was a stale fake assertion, not a new runtime-service failure. The completion callback durably writes and verifies the COMPLETE marker and aggregate before the wrapper's `finally` releases the measured ScriptLock. The fake release then throws. The outer catch invokes the fail helper, which now correctly preserves terminal COMPLETE evidence byte-for-byte while setting/verifying run state `PROBE_FAIL_STOPPED`.
- The old assertion expected the marker to be overwritten as FAILED, contradicting the terminal-evidence immutability correction recorded immediately above.

### Source correction
- Source commit: `bbb4b870b9e1fc88b2446b41d262c7b69cd617a0`.
- File: `MantulRestoreAuditStage4CandidateA2aBenchmark.gs`; branch: `restore-runtime-stage1-isolated`.
- Replaced the stale expectation with a contract that checks: returned status `PROBE_ATTEMPT_TERMINAL_MARKER_PRESERVED_STOPPED`; marker remains COMPLETE; the completed sample retains `lockReleaseSucceeded:true`; the aggregate contains the matching sample; run state is `PROBE_FAIL_STOPPED`.
- Assertion count remains 84. No production/runtime implementation was changed; this is a fake-contract correction only.

### Static checks and synchronization
- Source blob: `dcf1f2d7c562fd63a16bdeb050d97678080a4be9`; 1,149 lines; 40 function declarations; no duplicate declarations; 84 assertions.
- Lightweight lexical delimiter/string/comment scan passed; fake test entrypoint has no Apps Script service-call tokens. This is not a full Apps Script parser or runtime proof.
- Isolated source push workflow #231 / run `47731739120` was IN_PROGRESS when this note was written. Do not claim source sync until its job and `Push source to isolated test Apps Script project` step report SUCCESS.

### Next action
- After workflow #231 succeeds, operator runs only `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` in the isolated Apps Script project. Target: `ok:true`, `tests:84`, `failures:[]`, all safety flags false.
- Do not run ARM, holder, probe, summary, benchmark, bootstrap, or any runtime/service entrypoint. No sink creation, Advanced Sheets enablement, production/backup/Gate/FACT/restore-writer/trigger access, or deployment is authorized.
- Candidate A2a real runtime/API/performance remains NOT TESTED. Stage 3 and Candidate A remain PERFORMANCE FAIL / STOP. Production restore remains NOT READY. No exactly-once guarantee.


## 7 Desember 2026 — Candidate A2a 84/84 PASS and holder release fail-stop hardening (source-only; 85 fake assertions pending)

### Operator confirmation
- At 08:54:02 WIB, operator ran only `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`.
- Result: `ok:true`, `testOnly:true`, `tests:84`, `failures:[]`.
- All safety flags remained false: no real Sheets API, Spreadsheet, Lock, Script Properties, sink creation, production, backup, Stage2/Stage3/Candidate A/Candidate A2a sink, Gate, FACT, restore writer, trigger, Advanced Sheets enablement, deployment, production mutation, or exactly-once claim. Note confirms pure fake harness and no Apps Script service access.
- This closes the previous 84-assertion fake-contract checkpoint only; it does not prove runtime/API/performance.

### Further source-only finding
- Review of the holder path found that an exception from `lock.releaseLock()` in `holdMantulRestoreAuditCandidateA2aShortLockStage4()` could escape after the holder marker was changed to DONE, without immediately poisoning the ARMED attempt. The run could remain pending until a later probe/reconciliation. A retry of the holder entrypoint could therefore be attempted before the ambiguity was recorded.
- This is a fail-stop/evidence handling gap in the experimental holder path, not evidence of production impact; no runtime path was executed.

### Source correction
- Source commit: `3ba567ade811de4b55fc07a64ad4d5a1098711d3`.
- File: `MantulRestoreAuditStage4CandidateA2aBenchmark.gs`; branch: `restore-runtime-stage1-isolated`.
- Extracted injectable helper `mantulAuditRT4A2aBMRunHolderAttempt_()` so holder lifecycle can be tested with fake dependencies.
- Holder ACTIVE/DONE write errors, sleep errors, and release errors now all route to the no-ScriptLock fail helper, which writes/verifies FAILED and `PROBE_FAIL_STOPPED`. Lock acquisition exceptions/timeouts are also caught and fail-stop the attempt.
- Added a fake assertion that injects a release exception and verifies FAILED reason, DONE marker, and `PROBE_FAIL_STOPPED`.
- Assertion count is now 85. This source patch has not yet been operator-tested.

### Static checks and workflow
- Source blob: `7a078617fb2bf18cb5bef5318137101274e7c0c5`; 1,185 lines; 41 top-level function declarations; no duplicate declarations; 85 assertions.
- Lightweight lexical delimiter/string/comment scan passed; fake test entrypoint has no Apps Script service-call tokens. Not a full Apps Script parser or runtime proof.
- Source push workflow #234 / run `47732239159` was IN_PROGRESS at documentation time. Do not claim sync until job and `Push source to isolated test Apps Script project` step report SUCCESS.

### Next action and safety boundary
- After workflow #234 succeeds, operator runs only `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` in the isolated Apps Script project. Target: `ok:true`, `tests:85`, `failures:[]`, all safety flags false.
- Do not run ARM, holder, probe, summary, benchmark, bootstrap, or any real-service entrypoint. No sink creation, Advanced Sheets enablement, production/backup/Gate/FACT/restore-writer/trigger access, or deployment is authorized.
- Candidate A2a real runtime/API/performance remains NOT TESTED. Stage 3 and Candidate A remain PERFORMANCE FAIL / STOP. Production restore remains NOT READY. No exactly-once guarantee.


## 7 Desember 2026 — Candidate A2a 85/85 PASS; holder fail-stop contract verified (fake-only)

### Operator confirmation
- Operator ran only `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` at 09:34:22 WIB.
- Result: `ok:true`, `testOnly:true`, `tests:85`, `failures:[]`.
- All safety flags are false: no real Sheets API, Spreadsheet, Lock, Script Properties, sink creation, production, backup, Stage2/Stage3/Candidate A/Candidate A2a sink, Gate, FACT, restore writer, trigger, Advanced Sheets enablement, deployment, production mutation, or exactly-once claim. Harness note confirms no Apps Script service access.
- This verifies the newly added fake holder-release exception contract alongside the existing Candidate A2a fake contracts. It does not establish real Apps Script runtime/API integration, concurrency behavior, or performance.

### Synchronization
- Source commit: `3ba567ade811de4b55fc07a64ad4d5a1098711d3`; isolated source workflow #234 / run `47732239159`: SUCCESS.
- Documentation/source-push workflow #235 / run `47732293825`: SUCCESS. Job `push-test-project` and step `Push source to isolated test Apps Script project` both completed successfully.
- Thus the 85-assertion source checkpoint is synced to the isolated Apps Script project and the operator's 85/85 result validates that synced fake-only test entrypoint.

### Next action and safety boundary
- Continue source-only review of Candidate A2a and its surrounding harness; record findings and add fake contracts only when justified.
- Do not run ARM, holder, probe, summary, benchmark, bootstrap, or any real-service entrypoint. No sink creation, Advanced Sheets enablement, production/backup/Gate/FACT/restore-writer/trigger access, or deployment is authorized.
- Candidate A2a real runtime/API/performance remains NOT TESTED. Stage 3 and Candidate A remain PERFORMANCE FAIL / STOP. Production restore remains NOT READY. No exactly-once guarantee.


## 7 Desember 2026 — A2a probe ScriptLock creation exception fail-stop hardening (fake contract pending)

### Source-only audit finding
- Static review of `probeMantulRestoreAuditCandidateA2aShortLockStage4()` found `LockService.getScriptLock()` was called after the one-way attempt changed to `MEASURING`, but before the `tryLock()` try/catch. If ScriptLock object creation itself threw, the exception escaped and the attempt could remain `MEASURING` without poisoning the run.
- This was a source-path exception-handling gap; no Apps Script runtime/service was invoked to reproduce it.

### Source correction
- Source commit: `e642e66cc580e8d9272c31cc5bcbae634fb47ecd`.
- File: `MantulRestoreAuditStage4CandidateA2aBenchmark.gs`; branch: `restore-runtime-stage1-isolated`.
- Added injectable `mantulAuditRT4A2aBMGetProbeLockOrFail_()` to validate the lock object and convert lock-object creation/setup exceptions into the existing no-ScriptLock fail-stop path: durable FAILED marker and `PROBE_FAIL_STOPPED`.
- Replaced the unguarded ScriptLock object creation in the probe entrypoint with this helper.
- Added one fake-only contract for a thrown ScriptLock factory; expected total is now 86 assertions.

### Static checks
- Source now has 1,213 lines and 42 top-level function declarations; no duplicate declarations.
- Lightweight delimiter/string/comment scan passed with no unclosed delimiters.
- Fake test entrypoint has no actual Apps Script service-call tokens (PropertiesService, LockService, SpreadsheetApp, ScriptApp, Logger, Utilities, Sheets). This is static lexical checking only, not a full Apps Script parser/runtime test.

### Next action and safety boundary
- Wait for source and documentation push workflows to report SUCCESS, then operator runs only `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`; target `ok:true`, `tests:86`, `failures:[]`, all safety flags false.
- Do not run ARM, holder, probe, summary, benchmark, bootstrap, or any real-service entrypoint. No sink creation, Advanced Sheets enablement, production/backup/Gate/FACT/restore-writer/trigger access, or deployment is authorized.
- Candidate A2a real runtime/API/performance remains NOT TESTED. Stage 3 and Candidate A remain PERFORMANCE FAIL / STOP. Production restore remains NOT READY. No exactly-once guarantee.


## 7 Desember 2026 — Candidate A2a 86/86 PASS; probe lock-creation fail-stop contract verified (fake-only)

### Operator confirmation
- Operator ran only `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` at 09:46:49 WIB.
- Result: `ok:true`, `testOnly:true`, phase `CANDIDATE_A2A_BENCHMARK_FAKE_CONTRACTS`, `tests:86`, `failures:[]`.
- Every safety flag is false: no real Sheets API, Spreadsheet, Lock, Script Properties, sink creation, production/backup, Stage2/Stage3/Candidate A/Candidate A2a sink, Gate, FACT, restore writer, trigger, Advanced Sheets enablement, deployment, production mutation, or exactly-once claim. Harness note explicitly confirms no Apps Script service access.
- This validates the added fake contract for ScriptLock object-creation failure and the existing Candidate A2a fake contract suite only. It does NOT validate real Apps Script adapter integration, real lock behavior, concurrency, latency/performance, or restore execution.

### Synchronization
- Source commit `e642e66cc580e8d9272c31cc5bcbae634fb47ecd`; source workflow #239 / run `47737272324`: SUCCESS.
- Documentation/source-push workflow #240 / run `47737358722`: SUCCESS; job `push-test-project` and step `Push source to isolated test Apps Script project` succeeded.
- Documentation/source-push workflow #241 / run `47737366928`: SUCCESS; job `push-test-project` and step `Push source to isolated test Apps Script project` succeeded.
- Operator's 86/86 result therefore confirms the fake-only contract test on the synchronized isolated Apps Script project.

### Next action and safety boundary
- Continue source-only audit of Candidate A2a failure paths and its surrounding harness; add fake contracts only for concrete gaps.
- Do not run ARM, holder, probe, summary, benchmark, bootstrap, or any real-service entrypoint. No sink creation, Advanced Sheets enablement, production/backup/Gate/FACT/restore-writer/trigger access, deployment, or production mutation is authorized.
- Candidate A2a real runtime/API/performance remains NOT TESTED. Stage 3 and Candidate A remain PERFORMANCE FAIL / STOP. Production restore remains NOT READY. No exactly-once guarantee.


## 7 Desember 2026 — Candidate A2a runner-claim release fail-stop hardening (source-only; 87 fake assertions pending)

### Audit finding
- Source-only review found runMantulRestoreAuditCandidateA2aPerformanceStage4() called mantulAuditRT4A2aBMClaimRunner_() before entering its main try block.
- The claim helper can durably write benchmark state RUNNING inside the ScriptLock callback, then throw from releaseLock() in the finally of mantulAuditRT4A2aBMWithLock_().
- Because the call was outside the main try, the release exception escaped without converting the persisted RUNNING marker to terminal STOPPED. The run remained non-retryable due the existing prior-state guard, but the failure state was not explicit/terminal.
- This is a static source-path finding, not a runtime-reproduced incident.

### Source correction
- Source commit: 59df77a2329fd6025133076aefe30ecd09217052.
- File: MantulRestoreAuditStage4CandidateA2aBenchmark.gs; branch: restore-runtime-stage1-isolated.
- Added mantulAuditRT4A2aBMClaimRunnerOrStop_() around the runner claim. If claim/lock setup/callback/release throws, it writes and reads back STOPPED directly without reacquiring the ScriptLock that may have failed.
- If the STOPPED write/readback itself fails, it throws an explicit combined failure; it does not report a verified stop.
- The performance entrypoint now uses this wrapper before entering the benchmark body.
- Added one fake-only contract injecting a runner ScriptLock release exception after the callback persisted RUNNING; it verifies the wrapper changes the state to STOPPED and returns a non-success result.
- Expected fake contract total: 87 assertions.

### Static validation and synchronization
- Source now has 1,245 lines and 43 top-level function declarations; no duplicate declarations.
- Lightweight lexical delimiter/string/comment scan passed; fake-test entrypoint contains no Apps Script service-call patterns. This is not a full Apps Script parser or runtime proof.
- Source push workflow #244 / run 47753373049: SUCCESS. Job push-test-project and step Push source to isolated test Apps Script project both succeeded. This is isolated test-project source synchronization, not web-app deployment.

### Next action
- Operator runs only testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4() in the isolated Apps Script project.
- Target: ok:true, tests:87, failures:[], all service/sink/production safety flags false.
- Do not run ARM, holder, probe, summary, benchmark, bootstrap, or any real-service entrypoint.

### Safety and readiness
- No sink creation, Advanced Sheets enablement, production/backup/Gate/FACT/restore-writer/trigger access, deployment, or production mutation occurred.
- Candidate A2a real runtime/API/performance remains NOT TESTED.
- Stage 3 and Candidate A remain PERFORMANCE FAIL / STOP.
- Production restore remains NOT READY. No exactly-once guarantee.


## 7 Desember 2026 — Candidate A2a probe preparation lock-release fail-stop hardening (88 fake assertions pending)

### Operator confirmation of previous checkpoint
- Operator ran only testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4() at 12:09:43 WIB.
- Result: ok:true, testOnly:true, phase CANDIDATE_A2A_BENCHMARK_FAKE_CONTRACTS, tests:87, failures:[].
- All safety flags false; the harness confirms no Apps Script service access. This verifies fake contracts only, not real runtime/API/performance.

### New source-only audit finding
- prepareMantulRestoreAuditCandidateA2aShortLockProbesStage4() performed probe preparation writes under ScriptLock: PROBES_PROP='[]' and PROBE_NEXT_PROP='0'.
- It used mantulAuditRT4A2aBMWithScriptLock_() directly without catching callback/release exceptions.
- If releaseLock() threw after those preparation writes, the entrypoint could exit with benchmark state still LEDGER_PASS_PENDING_SHORT_LOCK_PROBES and initialized probe markers. A subsequent ARM path could see the ready state and proceed despite the ambiguous preparation lock-release outcome.
- This is a static source-path finding, not a runtime-reproduced incident.

### Source correction
- Source commit: 44d4fd517348976689a9116cac00dc9a295ecdb4.
- File: MantulRestoreAuditStage4CandidateA2aBenchmark.gs; branch: restore-runtime-stage1-isolated.
- Added mantulAuditRT4A2aBMPrepareProbesOrStop_(), wrapping preparation callback and ScriptLock release. On exception it writes and reads back terminal STOPPED directly, without reacquiring the potentially failed lock. If STOPPED persistence/readback fails, it throws a combined error and does not claim fail-stop verification.
- The preparation entrypoint now uses this wrapper.
- Added fake-only contract probe_prepare_release_failure_poison_marks_stopped. It injects a release failure after the fake callback has written both preparation properties and verifies the state becomes STOPPED while partial preparation markers remain visible.
- Expected fake suite: 88 assertions.

### Static validation
- Source now has 1,277 lines and 44 top-level function declarations; no duplicate declarations.
- Lightweight lexical delimiter/string/comment check passed.
- Fake contract entrypoint scan found no Apps Script service-call patterns.
- These are static checks only, not a full Apps Script parser/runtime test.

### Synchronization and next action
- Source commit 44d4fd517348976689a9116cac00dc9a295ecdb4 was committed to the isolated restore branch. Verify its source-push workflow and the isolated Apps Script push step before asking the operator to run the fake contract suite.
- Operator must run only testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4() after synchronization. Target ok:true, tests:88, failures:[], all safety flags false.
- Do not run ARM, holder, probe, summary, benchmark, bootstrap, or any real-service entrypoint.

### Safety and readiness
- No sink creation, Advanced Sheets enablement, production/backup/Gate/FACT/restore-writer/trigger access, deployment, or production mutation occurred.
- Candidate A2a real runtime/API/performance remains NOT TESTED.
- Stage 3 and Candidate A remain PERFORMANCE FAIL / STOP.
- Production restore remains NOT READY. No exactly-once guarantee.


## 7 Desember 2026 — Candidate A2a 88/88 PASS; probe-preparation release fail-stop contract verified (fake-only)

### Operator confirmation
- Pada 12:12:39 WIB, operator menjalankan hanya `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`.
- Hasil: `ok:true`, `testOnly:true`, phase `CANDIDATE_A2A_BENCHMARK_FAKE_CONTRACTS`, `tests:88`, `failures:[]`.
- Seluruh safety flag false: tidak ada real Sheets API, Spreadsheet, Lock, Script Properties, sink creation, production, backup, Stage2/Stage3/Candidate A/Candidate A2a sink, Gate, FACT, restore writer, trigger, Advanced Sheets enablement, deployment, production mutation, atau exactly-once claim. Harness menyatakan pure fake contracts dan tidak mengakses Apps Script service.
- Hasil ini mengonfirmasi fake contract suite termasuk kasus runner-claim release failure dan probe-preparation release failure. Ini bukan bukti real Apps Script runtime, lock concurrency, API integration, benchmark/performance, atau restore execution.

### Synchronization
- Source commit `44d4fd517348976689a9116cac00dc9a295ecdb4`; source workflow #247 / run `47754361555`: SUCCESS, termasuk isolated Apps Script push.
- Documentation workflow #248 / run `47754412318`: SUCCESS; job `push-test-project` dan step `Push source to isolated test Apps Script project` completed successfully.
- Operator 88/88 result mengonfirmasi fake-only test pada source revision yang sudah tersinkron ke isolated Apps Script project.

### Next action and safety boundary
- Lanjutkan **source-only audit** secara berurutan pada Candidate A2a dan harness sekitarnya; tambahkan fake contract hanya bila ditemukan jalur konkret yang belum tertutup.
- Jangan jalankan ARM, holder, probe, summary, benchmark, bootstrap, atau entrypoint real-service apa pun.
- Tidak ada otorisasi untuk membuat sink, mengaktifkan Advanced Sheets, mengakses production/backup/Gate/FACT/restore writer/trigger, deployment, atau mutasi production.
- Candidate A2a real runtime/API/performance tetap NOT TESTED. Stage 3 dan Candidate A tetap PERFORMANCE FAIL / STOP. Production restore tetap NOT READY. Tidak ada exactly-once guarantee.


## 7 Desember 2026 — Candidate A2a ambiguous probe tryLock exception release hardening (source-only; 89 fake assertions pending)

### Operator checkpoint retained
- Operator mengonfirmasi 88/88 fake contract assertions PASS pada 12:12:39 WIB. Seluruh safety flags false; tidak ada Apps Script service yang diakses. Catatan 88/88 di atas tetap berlaku untuk source revision sebelumnya.

### Audit finding
- Source-only review menemukan jalur pada `probeMantulRestoreAuditCandidateA2aShortLockStage4()`: bila `lock.tryLock(1500)` melempar exception setelah lock mungkin sudah berhasil diambil, catch lama hanya menandai timeout dan menyimpan error; ia tidak mencoba `releaseLock()` sebelum completion helper kembali meminta ScriptLock.
- Status akuisisi saat exception ambigu. Ini bukan bukti lock benar-benar tertahan di runtime; temuan adalah tidak adanya best-effort release pada jalur ambigu.

### Source correction
- Commit: `20722ee53beb666008d8e7f004396a39a2841d03`.
- File: `MantulRestoreAuditStage4CandidateA2aBenchmark.gs`.
- Ekstrak helper injectable `mantulAuditRT4A2aBMMeasureProbeLock_()`. Jika `tryLock` melempar, helper mencatat timeout dan mencoba `releaseLock()` secara best-effort; hasil release dan error tetap direkam. Run tetap fail-stop karena timeout/exception, meskipun best-effort release berhasil.
- Tambah fake assertion `probe_trylock_exception_attempts_best_effort_release`; target suite **89 assertions**.

### Static validation
- 1,313 source lines; 49 function declarations; tidak ada nama fungsi duplikat.
- Lightweight lexical delimiter/string/comment scan passed.
- Fake test entrypoint tidak memuat pemanggilan langsung ke service Apps Script berdasarkan pola pemanggilan yang diperiksa.
- Ini pemeriksaan statis, bukan parser penuh atau runtime proof.

### Next action and safety boundary
- Tunggu source push workflow dan isolated Apps Script push step SUCCESS, serta dokumentasi handoff/jurnal tersinkron.
- Setelah sinkronisasi lengkap, operator menjalankan hanya `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`; target `ok:true`, `tests:89`, `failures:[]`, seluruh safety flags false.
- Jangan jalankan ARM, holder, probe, summary, benchmark, bootstrap, atau entrypoint real-service.
- Tidak ada sink creation, Advanced Sheets enablement, production/backup/Gate/FACT/restore-writer/trigger access, deployment, atau production mutation.
- Candidate A2a real runtime/API/performance tetap NOT TESTED. Stage 3 dan Candidate A tetap PERFORMANCE FAIL / STOP. Production restore tetap NOT READY. Tidak ada exactly-once guarantee.


## 7 Desember 2026 — Candidate A2a 89/89 PASS; ambiguous probe tryLock release fake contract verified

### Operator confirmation
- Pada 12:18:45 WIB, operator menjalankan hanya `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`.
- Hasil: `ok:true`, `testOnly:true`, phase `CANDIDATE_A2A_BENCHMARK_FAKE_CONTRACTS`, `tests:89`, `failures:[]`.
- Semua safety flags false: tidak ada real Sheets API, Spreadsheet, Lock, Script Properties, sink creation, production, backup, Stage2/Stage3/Candidate A/Candidate A2a sink, Gate, FACT, restore writer, trigger, Advanced Sheets enablement, deployment, production mutation, atau exactly-once claim.
- Harness menyatakan pure fake contracts only; no Apps Script service is accessed. Ini mengonfirmasi helper best-effort release pada exception `tryLock` secara fake-only, bukan real ScriptLock/runtime behavior.

### Synchronization
- Source commit `20722ee53beb666008d8e7f004396a39a2841d03`; source workflow #252 / run `47754844706`: SUCCESS, termasuk isolated Apps Script push.
- Handoff workflow #253 / run `47754905732`: SUCCESS, termasuk isolated Apps Script push.
- Journal workflow #254 / run `47754946378`: SUCCESS; job `push-test-project` dan step `Push source to isolated test Apps Script project` completed successfully.
- Hasil 89/89 operator mengonfirmasi fake-only suite setelah source commit 20722ee tersinkron ke isolated Apps Script project.

### Next action and safety boundary
- Lanjutkan source-only audit Candidate A2a secara linear; periksa jalur status/error/recovery lain yang berdekatan dengan pengukuran lock dan pencatatan evidence. Tambahkan fake contract hanya untuk gap konkret.
- Jangan jalankan ARM, holder, probe, summary, benchmark, bootstrap, atau entrypoint real-service.
- Tidak ada otorisasi membuat sink, mengaktifkan Advanced Sheets, mengakses production/backup/Gate/FACT/restore writer/trigger, deployment, atau mutasi production.
- Candidate A2a real runtime/API/performance tetap NOT TESTED. Stage 3 dan Candidate A tetap PERFORMANCE FAIL / STOP. Production restore tetap NOT READY. Tidak ada exactly-once guarantee.

## 7 Desember 2026 — Candidate A2a holder ambiguous tryLock release hardening (source-only; 90 fake assertions pending)

### Audit finding
- Setelah operator mengonfirmasi 89/89 fake contracts, audit jalur holder menemukan pola serupa pada `holdMantulRestoreAuditCandidateA2aShortLockStage4()`: jika `lock.tryLock(1000)` melempar setelah status akuisisi mungkin berhasil, catch lama langsung mem-fail-stop attempt tetapi tidak mencoba `releaseLock()`.
- Ini static source finding; bukan runtime reproduction dan bukan bukti lock benar-benar tertahan.

### Source correction
- Commit `4b600404dea9123caad639c47bd4854ebfe5d9f6`; file `MantulRestoreAuditStage4CandidateA2aBenchmark.gs`.
- Tambah `mantulAuditRT4A2aBMAcquireHolderLockOrFail_()`. Pada exception `tryLock`, helper mencoba release best-effort, mencatat hasilnya, dan tetap menandai attempt FAILED / run PROBE_FAIL_STOPPED. Return false dari `tryLock` tetap gagal tanpa menganggap lock telah diambil.
- Tambah fake contract `holder_trylock_exception_attempts_best_effort_release_and_stops`; target suite **90 assertions**.

### Static validation
- 1,348 source lines; 50 function declarations; tidak ada nama fungsi duplikat.
- Lightweight lexical delimiter/string/comment scan passed.
- Fake test entrypoint tidak memuat pemanggilan langsung ke service Apps Script berdasarkan pola pemanggilan yang diperiksa.
- Ini pemeriksaan statis, bukan parser penuh atau runtime proof.

### Next action and safety boundary
- Tunggu source push workflow dan isolated Apps Script push step SUCCESS, serta handoff/jurnal tersinkron.
- Setelah seluruh sync terkonfirmasi, operator menjalankan hanya `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`; target `ok:true`, `tests:90`, `failures:[]`, seluruh safety flags false.
- Jangan jalankan ARM, holder, probe, summary, benchmark, bootstrap, atau entrypoint real-service.
- Tidak membuat sink, mengaktifkan Advanced Sheets, mengakses production/backup/Gate/FACT/restore writer/trigger, deployment, atau mutasi production.
- Candidate A2a real runtime/API/performance tetap NOT TESTED. Stage 3 dan Candidate A tetap PERFORMANCE FAIL / STOP. Production restore tetap NOT READY. Tidak ada exactly-once guarantee.

---

## 7 Desember 2026 — Candidate A2a 90/90 PASS; holder ambiguous tryLock release fake contract verified

### Konfirmasi operator
- Pada 12:21:45 WIB, operator menjalankan hanya `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`.
- Output: `ok:true`, `testOnly:true`, phase `CANDIDATE_A2A_BENCHMARK_FAKE_CONTRACTS`, `tests:90`, `failures:[]`.
- Semua safety flags bernilai `false`: tidak ada real Sheets API, Spreadsheet, Lock, Script Properties, sink creation, production, backup, Stage2/Stage3/Candidate A/Candidate A2a sink, Gate, FACT, restore writer, trigger, Advanced Sheets enablement, deployment, production mutation, atau exactly-once claim.
- Harness note: pure fake harness contracts only; no Apps Script service is accessed.
- Hasil ini memverifikasi fake contract untuk holder `tryLock()` exception dan best-effort `releaseLock()` pada source revision 90 assertion yang telah tersinkron. Ini bukan bukti real ScriptLock behavior, concurrency, Sheets API integration, runtime, atau performance.

### Sinkronisasi source
- Source commit: `4b600404dea9123caad639c47bd4854ebfe5d9f6`.
- Source workflow #257 / run `47755466915`: SUCCESS; isolated Apps Script push step succeeded.
- Handoff workflow #258 / run `47755504682`: SUCCESS; isolated Apps Script push step succeeded.
- Journal workflow #259 / run `47755528334`: SUCCESS; isolated Apps Script push step succeeded.
- Dengan demikian hasil 90/90 operator menguji fake-only suite pada source revision 4b60040 yang telah tersinkron ke isolated Apps Script project.

### Tindak lanjut dan batas keselamatan
- Lanjutkan source-only audit Candidate A2a secara linear, meninjau jalur status, error, dan recovery yang berdekatan. Tambahkan fake contract hanya jika ditemukan gap konkret.
- Jangan jalankan ARM, holder, probe, summary, benchmark, bootstrap, atau entrypoint real-service.
- Tidak membuat sink, mengaktifkan Advanced Sheets, mengakses production/backup/Gate/FACT/restore writer/trigger, melakukan deployment, atau mutasi production.
- Candidate A2a real runtime/API/performance tetap NOT TESTED. Stage 3 dan Candidate A tetap PERFORMANCE FAIL / STOP. Production restore tetap NOT READY. Tidak ada exactly-once guarantee.


---

## 7 Desember 2026 — Candidate A2a generic lock acquisition exception hardening (92 fake assertions pending)

### Temuan source-only
- Audit lanjutan menemukan `mantulAuditRT4A2aBMWithLock_()` melakukan `lock.tryLock(15000)` di luar blok `try/finally`.
- Bila `tryLock()` melempar setelah status akuisisi menjadi ambigu, helper lama tidak mencoba `releaseLock()`. Helper ini dipakai oleh beberapa jalur claim, prepare, arm, dan summary.
- Ini temuan statis; bukan reproduksi runtime dan bukan bukti lock sungguhan tertahan.

### Koreksi source
- Commit `07f7998428e9e1c28d7f94ec498158e6817baf3b`; file `MantulRestoreAuditStage4CandidateA2aBenchmark.gs`.
- Generic lock helper kini menangkap exception dari `tryLock`, mencoba `releaseLock()` best-effort, dan tetap melempar kegagalan akuisisi. Bila best-effort release juga melempar, detail kegagalannya ikut dicantumkan. Return `false` dari `tryLock` tetap fail-closed tanpa memanggil release.
- Ditambahkan dua fake contracts: `generic_lock_trylock_exception_attempts_best_effort_release_and_stops` dan `generic_lock_trylock_exception_reports_best_effort_release_failure`.
- Target suite menjadi **92 assertions**; hasil operator belum dijalankan.

### Static validation
- 1,374 source lines; 46 function declarations dari pola pemeriksaan yang digunakan; tidak ada nama fungsi duplikat.
- Lightweight lexical delimiter/string/comment scan passed.
- Fake test entrypoint tidak memiliki pemanggilan langsung ke service Apps Script berdasarkan pola yang diperiksa.
- Assertion count dari pola `check(` adalah 93 termasuk deklarasi helper `check`, sehingga ada 92 assertion aktual.
- Pemeriksaan ini statis, bukan full parser atau runtime proof.

### Sinkronisasi dan tindak lanjut
- Source workflow #262 / run `47756202370` sedang berjalan saat catatan ini dibuat. Tunggu workflow source dan step isolated Apps Script push SUCCESS sebelum meminta operator menjalankan tes.
- Setelah source dan kedua dokumen tersinkron, operator hanya menjalankan `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`; target `ok:true`, `tests:92`, `failures:[]`, seluruh safety flags false.
- Jangan jalankan ARM, holder, probe, summary, benchmark, bootstrap, atau entrypoint real-service.
- Tidak membuat sink, mengaktifkan Advanced Sheets, mengakses production/backup/Gate/FACT/restore writer/trigger, deployment, atau mutasi production.
- Candidate A2a real runtime/API/performance tetap NOT TESTED. Stage 3 dan Candidate A tetap PERFORMANCE FAIL / STOP. Production restore tetap NOT READY. Tidak ada exactly-once guarantee.


### Final synchronization confirmation
- Source workflow #262 / run `47756202370`: SUCCESS; job `push-test-project` and isolated Apps Script push step completed successfully.
- Handoff workflow #263 / run `47756256830`: SUCCESS; isolated Apps Script push step completed successfully.
- Journal workflow #264 / run `47756265361`: SUCCESS; isolated Apps Script push step completed successfully.
- Source revision `07f7998428e9e1c28d7f94ec498158e6817baf3b` and both documentation updates are synchronized to the isolated Apps Script project. Operator may now run only the fake-only contract entrypoint specified above.


---

## 7 Desember 2026 — Candidate A2a 92/92 PASS; generic lock acquisition exception contracts verified (fake-only)

### Konfirmasi operator
- Pada **12:28:09 WIB**, operator menjalankan hanya `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`.
- Output: `ok:true`, `testOnly:true`, phase `CANDIDATE_A2A_BENCHMARK_FAKE_CONTRACTS`, `tests:92`, `failures:[]`.
- Semua safety flags bernilai `false`: tidak ada akses real Sheets API, Spreadsheet, Lock, Script Properties, pembuatan sink, production, backup, Stage2/Stage3/Candidate A/Candidate A2a sink, Gate, FACT, restore writer, trigger, Advanced Sheets enablement, deployment, production mutation, atau exactly-once claim.
- Harness note: pure fake harness contracts only; no Apps Script service is accessed.
- Hasil ini memverifikasi dua kontrak generic `tryLock()` exception: best-effort `releaseLock()` dicoba; bila release ikut gagal, detail kegagalannya dilaporkan. Ini fake-only dan tidak membuktikan perilaku real ScriptLock, concurrency, Sheets API integration, runtime, atau performance.

### Sinkronisasi
- Source commit `07f7998428e9e1c28d7f94ec498158e6817baf3b`; source workflow #262 / run `47756202370`: SUCCESS, termasuk isolated Apps Script push.
- Handoff workflow #263 / run `47756256830` dan journal workflow #264 / run `47756265361`: SUCCESS, termasuk isolated Apps Script push step.
- Hasil 92/92 menguji fake-only suite pada source revision `07f7998` yang telah tersinkron ke isolated Apps Script project.

### Status dan batas keselamatan
- Checkpoint 92 fake assertions ditutup PASS. Lanjutkan source-only audit Candidate A2a secara linear; tambahkan fake contract hanya jika ditemukan gap konkret.
- Jangan jalankan ARM, holder, probe, summary, benchmark, bootstrap, atau entrypoint real-service.
- Tidak membuat sink, mengaktifkan Advanced Sheets, mengakses production/backup/Gate/FACT/restore writer/trigger, melakukan deployment, atau mutasi production.
- Candidate A2a real runtime/API/performance tetap NOT TESTED. Stage 3 dan Candidate A tetap PERFORMANCE FAIL / STOP. Production restore tetap NOT READY. Tidak ada exactly-once guarantee.


---

## 7 Desember 2026 — Candidate A2a strict metric typing hardening (fake-only contract update)

### Temuan source audit
- Audit source-only lanjutan menemukan `mantulAuditRT4A2aBMTrialDecision_()` sebelumnya memvalidasi metrik dengan `Number.isFinite(Number(value))`.
- Coercion JavaScript memungkinkan `null`, `false`, dan string kosong menjadi angka nol; numeric string juga diterima. Untuk metrik benchmark, nilai yang hilang/tidak bertipe numerik tidak boleh diterima sebagai pengukuran.
- Temuan ini adalah kelemahan validasi statis; bukan bukti bahwa real Apps Script pernah mengembalikan nilai tersebut.

### Perbaikan source
- Commit source: `ea6ba6d19baef6c48a380da37958752c6660f9c4`.
- Semua enam metrik wajib sekarang harus memiliki `typeof value === 'number'`, finite, dan nonnegative. Tidak ada coercion.
- Identitas timing diperiksa langsung pada nilai numerik tervalidasi: `lockHoldMs === protectedBodyMs + lockReleaseMs`.
- Ditambahkan tiga fake-only assertions:
  - `null_metric_is_not_coerced_to_zero`
  - `numeric_string_metric_is_not_accepted`
  - `boolean_metric_is_not_accepted`
- Target suite baru: **95 assertions**.

### Static validation
- File source: 1,380 baris.
- 95 assertion calls terhitung; tidak ada duplicate function declaration dalam file.
- Lightweight lexical delimiter scan: lulus, tidak ada delimiter mismatch/unclosed.
- Fake harness tetap harus diperiksa agar tidak memanggil Apps Script service; static scan lanjutan dilakukan pada executable body, bukan komentar dokumentasi.
- Tidak ada real runtime, sink, Script Properties, LockService, Spreadsheet, Sheets API, production, backup, Gate, FACT, restore writer, trigger, deployment, atau mutasi yang dijalankan.

### Batas dan status
- Source audit tetap berlanjut secara linear pada Candidate A2a.
- UserLock hanya same-user; tidak memberikan mutex lintas pengguna. Tidak ada exactly-once guarantee.
- Candidate A2a real runtime/API/performance tetap NOT TESTED; Stage 3 dan Candidate A tetap PERFORMANCE FAIL / STOP; production restore tetap NOT READY.
- Operator berikutnya hanya boleh menjalankan fake-only contract entrypoint setelah source workflow isolated push SUCCESS. Jangan jalankan ARM, holder, probe, summary, benchmark, bootstrap, atau real-service entrypoints.


## 7 Desember 2026 — Candidate A2a 95/95 PASS; strict metric typing contracts verified (fake-only)

### Konfirmasi operator
- Pada **12:33:41 WIB**, operator menjalankan hanya `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`.
- Output: `ok:true`, `testOnly:true`, phase `CANDIDATE_A2A_BENCHMARK_FAKE_CONTRACTS`, `tests:95`, `failures:[]`.
- Semua safety flags bernilai `false`: tidak ada akses real Sheets API, Spreadsheet, Lock, Script Properties, pembuatan sink, production, backup, Stage2/Stage3/Candidate A/Candidate A2a sink, Gate, FACT, restore writer, trigger, Advanced Sheets enablement, deployment, production mutation, atau exactly-once claim.
- Harness note: pure fake harness contracts only; no Apps Script service is accessed.
- Tiga kontrak baru memverifikasi bahwa metric `null`, numeric string, dan boolean tidak diterima melalui coercion sebagai angka. Hasil ini tetap fake-only; bukan bukti nilai dari real runtime, ScriptLock concurrency, Sheets API integration, atau performance.

### Sinkronisasi source
- Source commit: `ea6ba6d19baef6c48a380da37958752c6660f9c4`.
- Source workflow #269 / run `47756966041`: SUCCESS; isolated Apps Script push step succeeded.
- Handoff commit `7143c4c91f796e19b87f47f37bbfa70c4013f43a` / workflow #270 / run `47757016392`: SUCCESS; isolated Apps Script push step succeeded.
- Journal commit `98d1d4a71b3dd240696506a09f0e4bcc19cfd87e` / workflow #271 / run `47757030754`: SUCCESS; isolated Apps Script push step succeeded.
- Hasil 95/95 menguji fake-only suite pada source revision `ea6ba6d` yang telah tersinkron ke isolated Apps Script project.

### Status dan batas keselamatan
- Checkpoint 95 fake assertions ditutup PASS.
- Lanjutkan source-only audit Candidate A2a secara linear, terutama jalur keputusan trial, ringkasan evidence, dan recovery/status yang berdekatan. Tambahkan fake contract hanya bila ditemukan gap konkret.
- Jangan jalankan ARM, holder, probe, summary, benchmark, bootstrap, atau entrypoint real-service.
- Tidak membuat sink, mengaktifkan Advanced Sheets, mengakses production/backup/Gate/FACT/restore writer/trigger, melakukan deployment, atau mutasi production.
- Candidate A2a real runtime/API/performance tetap NOT TESTED. Stage 3 dan Candidate A tetap PERFORMANCE FAIL / STOP. Production restore tetap NOT READY. Tidak ada exactly-once guarantee.


## 7 Desember 2026 — Candidate A2a audit: raw evidence preservation and terminal fail-stop hardening

### Audit finding 1 — raw metric evidence was being coerced
- In `mantulAuditRT4A2aBMRawTuple_()`, the six adapter metrics were converted with `Number(...)` before the stricter trial decision validator ran.
- Although malformed values were subsequently rejected by `mantulAuditRT4A2aBMTrialDecision_()`, the persisted raw tuple could already have changed `null` to `0`, a numeric string to a number, or a boolean to a number. This weakened evidence fidelity.
- Source fix: raw tuple now stores the exact metric values returned by the adapter. Validation remains separate and rejects malformed values; no normalization occurs before evidence persistence.
- Added three fake-only contracts proving that null, numeric-string, and boolean metric values retain their original value/type in the raw tuple.
- Source commit `3bd3a9c5211a4a369d5fe6634fb112b83689c0f1`; workflow #274 / run `47757547325`: SUCCESS; step `Push source to isolated test Apps Script project`: SUCCESS.

### Audit finding 2 — ambiguous lock-release recovery could reacquire the same lock
- The benchmark runner catch path previously attempted to persist `STOPPED` through `mantulAuditRT4A2aBMSetState_()`, which reacquires ScriptLock. This was not the safest recovery path after a state transition or lock release had already become ambiguous.
- Added `mantulAuditRT4A2aBMFailStopWithoutLock_()`: emergency terminal fail-stop writes `STOPPED` without reacquiring ScriptLock and verifies the read-back.
- Runner error output now reports the observed `ledgerBenchmarkState`, `failStopPersisted`, and `failStopReason`. It does not imply STOPPED if persistence/read-back failed.
- Added two fake-only contracts: successful direct fail-stop with read-back, and explicit reporting when the fail-stop write itself cannot be persisted.
- Source commit `b0df680a36687a61c9d4d403808758a4ec4cb571`; workflow #275 / run `47757695524`: SUCCESS; step `Push source to isolated test Apps Script project`: SUCCESS.

### Static validation after both patches
- Source file: `MantulRestoreAuditStage4CandidateA2aBenchmark.gs`, 1,425 lines.
- Fake contract suite now contains **100 assertions**.
- No duplicate function declarations detected.
- Fake test executable body has no references to Apps Script services after comments and string literals are removed.
- Static checks confirm raw metric coercion is absent, runner catch uses the no-lock fail-stop helper, and the helper verifies the STOPPED read-back.
- These are source/static checks only; they do not constitute Apps Script parser/runtime, real lock, Sheets API, or performance proof.

### Operator checkpoint — pending
- Latest operator-executed suite remains the earlier **95/95 PASS** at 12:33:41 WIB on the prior source revision.
- The updated 100-assertion fake-only suite has **not yet been run by the operator**.
- After both documentation workflows and their isolated push steps succeed, the only requested operator function is:
  `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`
- Expected output: `ok:true`, `testOnly:true`, `tests:100`, `failures:[]`; all safety flags must remain false. Do not run any other entrypoint.

### Scope and status
- Branch remains `restore-runtime-stage1-isolated`; no new branch or candidate was created.
- No runtime entrypoint, real Apps Script service, sink creation, Advanced Sheets enablement, production/backup/Gate/FACT/restore writer/trigger, deployment, or production mutation was performed.
- Candidate A2a real runtime/API/performance remains **NOT TESTED**. Stage 3 and Candidate A remain **PERFORMANCE FAIL / STOP**. Production restore remains **NOT READY**. No exactly-once guarantee.
- Next step only: verify the handoff and journal workflows, then request the one fake-only 100-assertion contract suite above. After its result, continue the same linear source-only audit of Candidate A2a decision/evidence/summary/recovery paths.


---

## 7 Desember 2026 — Candidate A2a 100/100 PASS; raw evidence and emergency fail-stop contracts verified (fake-only)

### Konfirmasi operator
- Pada **12:43:27 WIB**, operator menjalankan hanya `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`.
- Output persis: `ok:true`, `testOnly:true`, phase `CANDIDATE_A2A_BENCHMARK_FAKE_CONTRACTS`, `tests:100`, `failures:[]`.
- Semua safety flags pada log bernilai `false`: tidak ada real Sheets API, Spreadsheet, Lock, Script Properties, sink, production, backup, Stage2/Stage3/Candidate A/Candidate A2a sink, Gate, FACT, restore writer, trigger, Advanced Sheets enablement, deployment, production mutation, atau exactly-once claim.
- Catatan harness: pure fake harness contracts only; no Apps Script service is accessed.
- Checkpoint ini memverifikasi suite 100 assertion yang mencakup preservasi tipe/nilai raw metric tuple serta emergency fail-stop tanpa reacquire lock dan verifikasi read-back. Hasil ini **hanya fake contract proof**, bukan runtime/API/concurrency/performance proof.

### Verifikasi sinkronisasi sebelumnya
- Handoff workflow #272 / run `47757306642` telah selesai dengan job `push-test-project` berstatus `completed`, conclusion `success`.
- Step `Push source to isolated test Apps Script project` (step 6) berstatus `completed`, conclusion `success`.
- Checkpoint 100/100 berasal dari source yang telah melalui source workflows #274 dan #275; keduanya sebelumnya tercatat SUCCESS termasuk isolated push.

### Status dan batas keselamatan
- Fake contract checkpoint **100/100 PASS** pada 12:43:27 WIB.
- Candidate A2a real runtime/API/performance tetap **NOT TESTED**. Stage 3 dan Candidate A tetap **PERFORMANCE FAIL / STOP**. Production restore tetap **NOT READY**.
- Branch tetap `restore-runtime-stage1-isolated`; tidak ada branch/kandidat/strategi baru.
- Tidak ada akses atau mutasi production, backup, spreadsheet/FACT/RAW/INDEX, Maintenance Gate, restore writer, trigger, cache, sink, Advanced Sheets Service, atau deployment. Tidak ada klaim exactly-once. UserLock tetap same-user only; tidak ada automatic lease cleanup/expiry atau automatic Gate opening. Fingerprint hanya consistency checksum; audit ledger bukan immutable/tamper-proof.

### Kelanjutan tunggal
- Lanjutkan **source-only audit Candidate A2a** secara linear dari jalur trial decision → evidence/summary → terminal state/recovery yang berdekatan. Baca source aktual dan cari gap konkret berikutnya; jangan membuat patch atau assertion kosmetik.
- Operator tidak diminta menjalankan fungsi apa pun pada checkpoint ini. Bila audit berikutnya menemukan gap yang memerlukan patch, jelaskan sebab/dampak terlebih dahulu, patch hanya gap itu, tambah fake contract yang relevan, lakukan static validation, update kedua dokumen, dan verifikasi workflow isolated push sebelum meminta satu fake-only suite yang spesifik.
- Jangan jalankan ARM, holder, probe, summary, benchmark, bootstrap, atau entrypoint real-service.


---

## 7 Desember 2026 — Candidate A2a summary PASS commit revalidation (fake contract added; operator verification pending)

### Audit finding
- Source-only audit menemukan urutan pada `mantulAuditRT4A2aBMSummaryWithLock_()`: summary menghitung PASS di dalam ScriptLock, helper menunggu release berhasil, lalu menulis `PERFORMANCE_PASS` setelah lock dilepas.
- Jalur emergency fail-stop `mantulAuditRT4A2aBMFailProbeAttempt_()` memang menulis `PROBE_FAIL_STOPPED` tanpa ScriptLock. Jika state berubah pada saat lock summary dilepas, helper lama dapat menimpa state fail-stop tersebut dengan `PERFORMANCE_PASS`.
- Ini adalah race window yang terlihat dari urutan source; **bukan bukti bahwa race pernah terjadi pada runtime**.

### Patch terarah
- Source commit: `ac2a52eafd3200d3ab1aa20f55788863405fbcc1`.
- Sebelum commit `PERFORMANCE_PASS`, helper kini membaca ulang state setelah ScriptLock release dan hanya melanjutkan bila state masih `LEDGER_PASS_PENDING_SHORT_LOCK_PROBES`.
- Jika state telah berubah, helper mengembalikan `FAIL_STOP` dengan state yang teramati dan tidak menimpa state tersebut.
- Ditambahkan fake-only contract `summary_does_not_overwrite_fail_stop_observed_during_lock_release`, yang mensimulasikan state menjadi `PROBE_FAIL_STOPPED` pada saat release.
- Target suite menjadi **101 assertions**.

### Static validation
- Source file: 1,444 baris.
- 101 pemanggilan assertion `check(...)` terdeteksi.
- 47 deklarasi fungsi; tidak ada duplicate function declaration.
- Guard `SUMMARY_STATE_CHANGED_BEFORE_PASS_COMMIT` dan fake contract baru terverifikasi ada pada source aktual branch.
- Ini static/source validation saja; belum merupakan Apps Script parser/runtime, concurrency, Sheets API, atau performance proof.
- Catatan teknis: pemeriksaan state ini mencegah overwrite pada state fail-stop yang sudah terlihat setelah release; bukan klaim atomic compare-and-set dan bukan jaminan bebas seluruh race lintas proses.

### Status dan kelanjutan tunggal
- Operator result terakhir yang sudah terkonfirmasi tetap **100/100 PASS pada 12:43:27 WIB**, pada source sebelum patch ini.
- Suite **101 assertions belum dijalankan operator**. Tunggu workflow source dan kedua workflow dokumentasi serta isolated Apps Script push SUCCESS sebelum meminta operator menjalankan satu fake-only suite.
- Candidate A2a real runtime/API/performance tetap **NOT TESTED**. Stage 3 dan Candidate A tetap **PERFORMANCE FAIL / STOP**. Production restore tetap **NOT READY**.
- Tetap pada branch `restore-runtime-stage1-isolated`; tidak ada branch/kandidat/strategi baru. Tidak ada akses/mutasi production, backup, FACT/RAW/INDEX, Gate, restore writer, triggers, cache, sink, Advanced Sheets Service, atau deployment. Tidak ada exactly-once guarantee.
- Langkah berikutnya hanya: verifikasi workflow source/docs dan isolated push; setelah semuanya SUCCESS, minta operator menjalankan `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` satu kali pada isolated test project. Jangan jalankan entrypoint lain.


---

## 7 Desember 2026 — Candidate A2a 101/101 PASS; summary fail-stop preservation verified (fake-only)

### Hasil operator
- Pada **12:47:10 WIB**, operator menjalankan `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` pada isolated test project.
- Output persis: `ok:true`, `testOnly:true`, phase `CANDIDATE_A2A_BENCHMARK_FAKE_CONTRACTS`, `tests:101`, `failures:[]`.
- Seluruh safety flags bernilai `false`: real Sheets API, real Spreadsheet, real Lock, Script Properties, sink creation, production, backup, Stage2/Stage3/Candidate A/Candidate A2a sinks, Gate, FACT, restore writer, trigger, Advanced Sheets Service enablement, deployment, production mutation, exactly-once claim.
- Note pada log: `Pure fake harness contracts only; no Apps Script service is accessed.`

### Makna checkpoint
- Fake contract terbaru `summary_does_not_overwrite_fail_stop_observed_during_lock_release` lulus.
- Hasil ini membuktikan perilaku pada fake harness bahwa state `PROBE_FAIL_STOPPED` yang teramati setelah summary lock release tidak ditimpa menjadi `PERFORMANCE_PASS`.
- Ini bukan bukti real Apps Script concurrency, atomic compare-and-set, runtime, API, atau performance.

### Workflow dan isolated push
- Source patch commit `ac2a52eafd3200d3ab1aa20f55788863405fbcc1`, workflow #280 / run `47758665348`: **SUCCESS**; job `push-test-project` dan step `Push source to isolated test Apps Script project` SUCCESS.
- Handoff commit `a237237736aab5379224e1a4696a503ca77b8345`, workflow #281 / run `47758732232`: **SUCCESS**; isolated push step SUCCESS.
- Journal commit `9fe84f65a2f0a006fbebb33b0ef3ca6fd13f2aa8`, workflow #282 / run `47758740678`: **SUCCESS**; isolated push step SUCCESS.
- Dengan demikian source dan kedua dokumen sudah tersinkron ke isolated test Apps Script project melalui workflow masing-masing.

### Status tetap
- Candidate A2a fake contracts: **101/101 PASS** pada 12:47:10 WIB.
- Candidate A2a real runtime/API/performance: **NOT TESTED**.
- Stage 3 performance dan Candidate A performance: **FAIL / STOP**.
- Production restore: **NOT READY**.
- Tidak ada akses/mutasi production, backup, FACT/RAW/INDEX, Gate, restore writer, triggers, cache, sink, Advanced Sheets Service, atau deployment. Tidak ada exactly-once guarantee. UserLock tetap same-user only. Tidak ada automatic lease cleanup/expiry atau automatic Gate opening. Fingerprint hanya consistency checksum; audit ledger bukan immutable/tamper-proof.

### Kelanjutan tunggal
- Lanjutkan source-only audit Candidate A2a secara linear pada jalur finalisasi summary/evidence dan terminal/recovery yang langsung berdekatan. Periksa source aktual untuk gap konkret berikutnya; jangan membuka subsystem lain atau membuat perubahan kosmetik.
- Operator tidak diminta menjalankan fungsi lain pada checkpoint ini. Jika audit berikutnya menghasilkan patch, tambahkan fake contract yang tepat, lakukan static validation, perbarui kedua dokumen, dan verifikasi workflow + isolated push sebelum meminta satu fake-only suite spesifik.
- Tetap pada branch `restore-runtime-stage1-isolated`; jangan membuat branch/kandidat/strategi baru, jangan jalankan ARM/holder/probe/summary/benchmark/bootstrap/real-service entrypoint, dan jangan gunakan Manage deployments.


## 7 Desember 2026 — Candidate A2a audit: probe evidence, summary, terminal state, dan recovery (source-only)

### Checkpoint dan sinkronisasi
- Branch tetap `restore-runtime-stage1-isolated`; source `MantulRestoreAuditStage4CandidateA2aBenchmark.gs`.
- Source checkpoint yang diaudit: commit `ac2a52eafd3200d3ab1aa20f55788863405fbcc1`; blob source yang dibaca pada branch: `da7aaa737797d7f527b9a15ba4e8e4b1f669c0a9`.
- Workflow dokumentasi sebelumnya: #283 / run `47758922963` dan #284 / run `47758930621`; keduanya `completed/success`, job `push-test-project` SUCCESS, dan step `Push source to isolated test Apps Script project` SUCCESS.
- Source sync sebelumnya #280 / run `47758665348` juga SUCCESS. Tidak ada deployment.

### Cakupan audit lanjutan
- Memeriksa alur arm → holder → probe → completion marker → aggregate audit → summary gate.
- Memeriksa jalur fail-stop saat lock setup/acquisition/release gagal, marker attempt terminal COMPLETE/FAILED, serta jalur runner claim dan fail-stop tanpa reacquire ScriptLock.
- Memeriksa source aktual: 1.444 baris; 51 deklarasi fungsi terdeteksi oleh pencarian tekstual (termasuk helper bersarang di fake harness); tidak ada nama deklarasi duplikat. Terdapat 101 assertion `check(...)` pada fake suite (102 kemunculan teks termasuk deklarasi helper `check`). Guard `SUMMARY_STATE_CHANGED_BEFORE_PASS_COMMIT`, audit probe, dan preservasi marker terminal ditemukan.
- Ini pemeriksaan source/tekstual, bukan parser penuh atau runtime proof.

### Kesimpulan
- Tidak ditemukan gap source tambahan yang cukup konkret untuk membenarkan patch baru pada segmen yang diaudit.
- Probe menggunakan marker satu arah ARMED → MEASURING → COMPLETE/FAILED; aggregate dibandingkan dengan sample pada marker per-attempt. Marker COMPLETE/FAILED yang sudah terminal dipertahankan saat kegagalan sekunder, sementara state run dihentikan.
- Summary memeriksa ulang state setelah ScriptLock release dan menolak commit PASS bila state fail-stop lain sudah terlihat. Ini hanya mitigasi race yang teramati pada titik pemeriksaan tersebut; bukan atomic compare-and-set dan bukan jaminan menutup seluruh race lintas eksekusi.
- Tidak ada source patch atau assertion baru pada checkpoint ini; tidak ada perubahan runtime.

### Status dan batas keselamatan
- Operator terakhir: fake-only suite **101/101 PASS** pada 12:47:10 WIB; tidak ada test baru yang diminta pada checkpoint ini.
- Candidate A2a real runtime/API/performance tetap **NOT TESTED**. Stage 3 dan Candidate A tetap **PERFORMANCE FAIL / STOP**. Production restore tetap **NOT READY**.
- Tidak ada akses/mutasi production, backup, FACT/RAW/INDEX, Maintenance Gate, restore writer, trigger, cache, sink, Advanced Sheets Service, atau deployment. Tidak ada exactly-once guarantee. UserLock tetap same-user only.
- Jangan jalankan ARM, holder, probe, summary, benchmark, bootstrap, atau entrypoint real-service tanpa approval eksplisit terpisah.

### Next action tunggal
Lanjutkan source-only audit Candidate A2a pada segmen berikutnya yang langsung berdekatan dalam file yang sama; patch hanya bila ditemukan gap konkret, dan jangan meminta operator menjalankan fungsi lain sebelum source/docs workflow serta isolated push untuk revisi berikutnya SUCCESS.


## 7 Desember 2026 — Candidate A2a adapter ambiguous ScriptLock acquisition fail-safe

### Temuan source audit
- Audit dependensi langsung benchmark menemukan `mantulAuditRT4A2aAppendWithDeps_()` memanggil `lock.tryLock(15000)` sebelum blok `try/finally`.
- Jika `tryLock()` melempar exception setelah lock sempat terambil, jalur lama tidak mencoba `releaseLock()`. Ini adalah celah source-level pada penanganan acquisition outcome yang ambigu; bukan bukti pernah terjadi pada real Apps Script.

### Patch terarah
- File `MantulRestoreAuditStage4CandidateA2a.gs`:
  - `lockFactory()` failure sekarang dikembalikan sebagai `LOCK_UNAVAILABLE` tanpa append.
  - Exception dari `tryLock()` sekarang diklasifikasikan `LOCK_ACQUIRE_UNKNOWN`; jalur melakukan best-effort `releaseLock()`, mencatat waktu wait/release, status release, dan error release bila ada.
  - Tidak ada precheck maupun append setelah exception; tidak ada retry.
  - Bila best-effort release gagal, hasil secara eksplisit menyatakan `lockReleaseSucceeded:false`; ini bukan klaim bahwa lock pasti sudah dilepas.
- Ditambahkan tiga kontrak fake pada suite adapter: exception setelah simulated acquisition memicu release, metrik yang tersedia finite, dan release failure dilaporkan tanpa append.
- File `MantulRestoreAuditStage4CandidateA2aBenchmark.gs` menambahkan dua kontrak fake pada entrypoint service-free yang menjadi satu-satunya suite operator berikutnya. Suite ini memanggil adapter dengan dependency fakes, bukan Apps Script service.
- Target fake-only benchmark suite berubah dari **101 menjadi 103 assertions**.

### Static validation
- Adapter source: 445 baris, 10 deklarasi fungsi, tanpa duplicate declaration, 28 assertion pada suite adapter.
- Benchmark source: 1.480 baris, 51 deklarasi fungsi terdeteksi secara tekstual (termasuk helper bersarang), tanpa duplicate declaration, 103 assertion pada suite benchmark.
- Guard `LOCK_ACQUIRE_UNKNOWN`, best-effort release, dua fake contracts pada benchmark suite, dan tiga fake contracts pada adapter suite ditemukan pada source aktual.
- Ini static/source validation; bukan parser Apps Script penuh, runtime, real ScriptLock, Sheets API, atau performance proof.

### Validasi dan status
- Source commit: `d11efbf5235eb9a86f7d96397123a4c93011e9dd` (adapter) dan `781e302f59c4bf16a3476cff9b42169ec4c1a583` (benchmark fake contracts).
- Source workflow #288 / run `47759421622` sedang berjalan saat catatan ini dibuat; tunggu job dan isolated push step SUCCESS sebelum meminta operator.
- Candidate A2a real runtime/API/performance tetap **NOT TESTED**. Stage 3 dan Candidate A tetap **PERFORMANCE FAIL / STOP**. Production restore tetap **NOT READY**.
- Tidak ada sink dibuat, Advanced Sheets diaktifkan, real Apps Script service dijalankan, production/backup/Gate/FACT/restore writer/trigger/cache diakses, deployment, atau production mutation. Tidak ada exactly-once guarantee.

### Next action tunggal
Setelah source workflow dan kedua workflow dokumentasi SUCCESS termasuk isolated Apps Script push, minta operator menjalankan hanya `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` dengan target `ok:true`, `tests:103`, `failures:[]`, dan seluruh safety flags false. Jangan jalankan adapter contract entrypoint, ARM, holder, probe, summary, benchmark, bootstrap, atau entrypoint real-service.


## 7 Desember 2026 — Operator fake-only verification Candidate A2a: 103/103 PASS

### Hasil operator
- Waktu log: **12:56:19 WIB**.
- Fungsi: `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`.
- `ok:true`, `testOnly:true`, phase `CANDIDATE_A2A_BENCHMARK_FAKE_CONTRACTS`, `tests:103`, `failures:[]`.
- Seluruh safety flags false: real Sheets API, real Spreadsheet, real Lock, Script Properties, sink creation, production, backup, Stage2/Stage3/Candidate A/Candidate A2a sink, Gate, FACT, restore writer, trigger, Advanced Sheets enablement, deployment, production mutation, exactly-once claim.
- Pesan fungsi: `Pure fake harness contracts only; no Apps Script service is accessed.`

### Interpretasi
- Kontrak fake baru untuk exception `tryLock()` setelah simulated acquisition dan best-effort release telah lulus pada harness.
- Kontrak untuk best-effort release failure juga lulus dengan hasil yang eksplisit dan tanpa append.
- Ini hanya fake-harness proof. Tidak membuktikan real Apps Script ScriptLock, Sheets API, concurrency, latency/performance, atau keselamatan restore production.

### Status keselamatan
- Candidate A2a real runtime/API/performance tetap **NOT TESTED**.
- Stage 3 dan Candidate A tetap **PERFORMANCE FAIL / STOP**.
- Production restore tetap **NOT READY**.
- Tidak ada approval untuk menjalankan ARM, holder, probe, summary, benchmark real-service, bootstrap, sink, restore writer, atau perubahan production.

### Next action tunggal
Lanjutkan source-only audit pada dependensi langsung A2a yang berurutan; patch hanya untuk gap konkret dan jangan meminta operator menjalankan fungsi tambahan sampai source/docs workflow dan isolated push terverifikasi SUCCESS.


## 7 Desember 2026 — Candidate A2a append response strict JSON type validation

### Temuan source audit
- Pada `mantulAuditRT4A2aValidateResponse_()`, dimensi API `updatedRows/updatedColumns/updatedCells` sebelumnya dibandingkan melalui `Number(...)`, sehingga string numerik seperti `"1"` dapat diterima.
- Data baris respons juga melewati helper exact-value yang melakukan coercion `String(...)` / `Number(...)`. Untuk respons Sheets API dengan `responseValueRenderOption:'UNFORMATTED_VALUE'`, kolom teks harus berupa string dan `AT_EPOCH_MS` harus berupa angka. Bentuk JSON dengan tipe yang salah tidak semestinya dinormalisasi menjadi valid.

### Patch terarah
- File `MantulRestoreAuditStage4CandidateA2a.gs`:
  - `updatedRows`, `updatedColumns`, dan `updatedCells` wajib bertipe number, safe integer, dan bernilai tepat 1/7/7.
  - Setiap nilai kolom respons wajib string, kecuali indeks timestamp yang wajib finite number, sebelum exact envelope comparison dilakukan.
  - Tipe yang salah menghasilkan `OUTCOME_UNKNOWN` melalui validator respons; append tidak diulang dan lock tetap dilepas oleh finally.
- File benchmark fake-only menambah dua kontrak: numeric-string dimensions ditolak dan numeric-string timestamp ditolak.
- Target fake-only suite berikutnya: **105 assertions** (naik dari 103).

### Static validation dan workflow
- Adapter source: 459 baris, 10 deklarasi fungsi, tanpa duplicate declaration; strict type guards ditemukan.
- Benchmark source: 1.508 baris, 52 deklarasi fungsi terdeteksi tekstual (termasuk helper bersarang), tanpa duplicate declaration, 105 assertion `check(...)`.
- Source commits: `a0b90b659dcced68589ab285ab6a57022f9e94f4` (adapter) dan `532eeda4b3a1ef2f5a26306571044a11b9a4823c` (fake contracts).
- Workflow #293 / run `47760147066` dan #294 / run `47760187152` sedang berjalan saat catatan dibuat. Tunggu keduanya SUCCESS, termasuk isolated Apps Script push, sebelum meminta operator.
- Static/source validation bukan parser Apps Script penuh atau runtime proof.

### Status keselamatan
- Hasil operator sebelumnya **103/103 PASS** tetap valid untuk source checkpoint sebelumnya. Suite 105 belum dijalankan.
- Candidate A2a real runtime/API/performance tetap **NOT TESTED**. Stage 3 dan Candidate A tetap **PERFORMANCE FAIL / STOP**. Production restore tetap **NOT READY**.
- Tidak ada real Apps Script service, sink, Advanced Sheets enablement, production/backup/Gate/FACT/restore writer/trigger/cache access, deployment, atau production mutation.

### Next action tunggal
Setelah source dan kedua docs workflows SUCCESS termasuk isolated push, minta operator menjalankan hanya `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` dan targetkan `ok:true`, `tests:105`, `failures:[]`, seluruh safety flags false.


## 7 Desember 2026 — Candidate A2a 105/105 PASS; strict response type contracts verified (fake-only)

### Hasil operator
- Waktu log: **13:09:33 WIB**.
- Fungsi: `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`.
- Output: `ok:true`, `testOnly:true`, phase `CANDIDATE_A2A_BENCHMARK_FAKE_CONTRACTS`, `tests:105`, `failures:[]`.
- Seluruh safety flags bernilai `false`: real Sheets API, real Spreadsheet, real Lock, Script Properties, sink creation, production, backup, Stage2/Stage3/Candidate A/Candidate A2a sink, Gate, FACT, restore writer, trigger, Advanced Sheets enablement, deployment, production mutation, dan exactly-once claim.
- Note: `Pure fake harness contracts only; no Apps Script service is accessed.`

### Interpretasi
- Dua kontrak tambahan untuk menolak numeric-string dimensions dan numeric-string timestamp lulus bersama 103 kontrak sebelumnya.
- Ini hanya fake-harness proof; bukan Apps Script parser/runtime, real API, concurrency, latency/performance, atau restore proof.

### Source-only audit lanjutan
- Meninjau A2a response validator, parsing table/updated ranges, exact seven-field response envelope, transaction boundary, lock release/failure reporting, serta runtime wrapper guard/context resolution.
- Validator kini menolak tipe JSON yang salah sebelum exact-value comparison. Setiap respons append yang tidak lolos validasi diklasifikasikan `OUTCOME_UNKNOWN`; tidak ada blind retry, dan jalur transaksi tetap mencoba release melalui `finally`.
- Wrapper memeriksa project ID, property sink yang terpisah dan denylist, ketersediaan Advanced Sheets, spreadsheet ID, layout satu tab, serta header sebelum memanggil dependency-injected transaction.
- Tidak ditemukan gap source tambahan yang cukup konkret untuk membenarkan patch baru pada segmen ini. Tidak ada source patch pada checkpoint ini.
- Pemeriksaan ini bersifat source review, bukan parser Apps Script penuh atau validasi real service.

### Status dan batas keselamatan
- Candidate A2a fake contracts: **105/105 PASS** pada 13:09:33 WIB.
- Candidate A2a real runtime/API/performance tetap **NOT TESTED**. Stage 3 dan Candidate A tetap **PERFORMANCE FAIL / STOP**. Production restore tetap **NOT READY**.
- Tidak ada akses/mutasi production, backup, FACT/RAW/INDEX, Maintenance Gate, restore writer, trigger, cache, sink, Advanced Sheets Service, atau deployment. Tidak ada exactly-once guarantee; UserLock tetap same-user only.
- Tetap pada branch `restore-runtime-stage1-isolated`; tidak ada branch/kandidat/strategi baru.

### Next action tunggal
Lanjutkan source-only audit Candidate A2a pada fungsi helper dan dependency langsung berikutnya di file benchmark yang sama; patch hanya jika ditemukan gap konkret, tambah fake contract yang relevan, lalu verifikasi source/docs workflow dan isolated push sebelum meminta satu fake-only test. Jangan jalankan ARM, holder, probe, summary, benchmark real-service, bootstrap, atau entrypoint real-service.


## 7 Desember 2026 — Candidate A2a raw trial diagnostics retained (source-only; 107 fake assertions)

### Temuan audit lanjutan
- Review pada helper mantulAuditRT4A2aBMRawTuple_() dan runner performance menemukan raw trial record menyimpan status, metrik, serta sebagian response fields, tetapi membuang reason dan error dari adapter.
- Untuk OUTCOME_UNKNOWN atau kegagalan sebelum append terkonfirmasi, runner hanya dapat menyimpan stop category generik TRIAL_OUTCOME_NOT_FULLY_ACKNOWLEDGED; sebab spesifik seperti response mismatch atau exception API tidak tersedia pada raw property record. Ini mengurangi kualitas diagnosis setelah run berhenti.

### Patch terarah
- Source commit c63dc99a798b3d18d129bf4f7266093adb2a9bdf menambahkan field reason, error, dan errorTruncated ke raw tuple.
- reason disimpan bila bertipe string. Free-form error dibatasi maksimal 512 karakter untuk mencegah satu exception menghabiskan budget satu property value; flag truncation menyatakan bila teks dipotong.
- Ditambahkan dua fake contracts: raw_tuple_retains_adapter_failure_reason_and_error dan raw_tuple_bounds_long_adapter_error_text.
- Commit koreksi komentar ruang lingkup evidence: 68c68010707679aab4cc19e5240f443cc8f39cff.
- Tidak ada perubahan pada append transaction, response validation, lock ordering, runner state machine, sink access, threshold, atau runtime behavior.

### Static validation dan isolated push
- Benchmark source: 1.524 baris; 47 deklarasi fungsi; tidak ada duplicate function declaration; 107 assertion check(...) terdeteksi.
- Field diagnostik, batas 512 karakter, flag truncation, dua kontrak baru, dan komentar evidence yang akurat terverifikasi pada source aktual.
- Source workflow #299 / run 47761916153 dan #300 / run 47761957529: SUCCESS. Pada keduanya job push-test-project dan step Push source to isolated test Apps Script project berstatus completed/success.
- Ini static/source validation dan isolated source push; bukan Apps Script parser penuh, real runtime/API, atau performance proof.

### Status keselamatan dan next action tunggal
- Fake suite target sekarang 107 assertions; operator belum menjalankan revisi ini.
- Candidate A2a real runtime/API/performance tetap NOT TESTED. Stage 3 dan Candidate A tetap PERFORMANCE FAIL / STOP. Production restore tetap NOT READY.
- Tidak ada sink dibuat, Advanced Sheets diaktifkan, real Apps Script service dijalankan, production/backup/FACT/Gate/restore writer/trigger/cache diakses, deployment, atau production mutation. Tidak ada exactly-once guarantee.
- Setelah kedua workflow dokumentasi dan isolated push untuk update handoff/jurnal SUCCESS, operator hanya diminta menjalankan testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4() dengan target ok:true, tests:107, failures:[], seluruh safety flags false.
- Jangan jalankan ARM, holder, probe, summary, benchmark real-service, bootstrap, atau entrypoint real-service.


## 7 Desember 2026, 13:52 WIB — Operator mengonfirmasi 107/107 fake contracts PASS

- Operator menjalankan hanya testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4().
- Log 13:52:12 WIB: ok=true, testOnly=true, phase=CANDIDATE_A2A_BENCHMARK_FAKE_CONTRACTS, tests=107, failures=[].
- Seluruh safety flags false: realSheetsApiAccess, realSpreadsheetAccess, realLockAccess, scriptPropertiesAccess, sinkCreated, productionAccess, backupAccess, stage2SinkAccess, stage3SinkAccess, candidateASinkAccess, candidateA2aSinkAccess, gateAccess, factAccess, restoreWriterAccess, triggerAccess, advancedSheetsServiceEnabled, deployment, productionMutation, exactlyOnceClaimed.
- Note dari operator: Pure fake harness contracts only; no Apps Script service is accessed.
- Dengan demikian, dua kontrak raw diagnostic tambahan (retensi reason/error dan pembatasan error 512 karakter) lulus bersama 105 kontrak sebelumnya.
- Ini bukan bukti real Apps Script runtime/API, concurrency, performance, atau restore. Candidate A2a real runtime/API/performance tetap NOT TESTED; Stage 3 dan Candidate A tetap PERFORMANCE FAIL/STOP; production restore tetap NOT READY.
- Tidak ada akses/mutasi production, backup, FACT, Gate, restore writer, trigger, sink, Advanced Sheets, atau deployment. Tidak ada exactly-once guarantee.

### Next action tunggal
Lanjutkan source-only audit berurutan pada helper benchmark Candidate A2a yang membentuk dan memvalidasi ringkasan hasil trial/threshold; patch hanya jika ada gap konkret yang dapat diuji dengan fake contract. Jangan jalankan fungsi ARM, holder, probe, summary, real benchmark, bootstrap, atau real-service entrypoint.


## 7 Desember 2026 — A2a max-threshold helper hardened against malformed metric types

### Temuan audit
- Source review menemukan mantulAuditRT4A2aBMMaxThresholdFailed_() masih menggunakan Number(outcome.lockHoldMs). Walaupun runner memanggil helper setelah TrialDecision_, helper tersebut jika dipakai terpisah akan mengubah numeric string/null/boolean menjadi angka dan dapat memberi keputusan threshold yang tidak aman.
- Karena helper ini menentukan stop berdasarkan lockHold maksimum, metrik yang hilang, bukan angka, non-finite, atau negatif harus fail-closed; bukan dianggap lolos.

### Patch dan fake contracts
- Source commit 67de8319412796a7a0b0bbf74cf24ba18d96124b menghapus coercion dan mengembalikan threshold-failed untuk outcome hilang atau lockHoldMs yang bukan finite non-negative number.
- Lima kontrak baru menolak numeric string, null, boolean, NaN, dan missing outcome. Boundary tepat 2000ms tetap lulus sebagai bukan melebihi batas; nilai di atas 2000ms tetap gagal.
- Tidak ada perubahan pada urutan runner, adapter, lock, append, threshold constants, atau runtime side effects.

### Static validation dan workflow
- Benchmark source: 1.533 baris; 47 deklarasi fungsi; tidak ada duplicate function declaration; 112 assertion calls (113 regex matches termasuk deklarasi helper check).
- Strict type/finite guard dan kelima kontrak baru ditemukan pada source aktual.
- Handoff 107/107 operator checkpoint: commit b7b2d26; workflow #303/run 47767277468 SUCCESS, termasuk isolated Apps Script push.
- Jurnal 107/107 operator checkpoint: commit f5efa45; workflow #304/run 47767288167 SUCCESS, termasuk isolated Apps Script push.
- Source patch commit 67de831; isolated source workflow #305/run 47767335549 sedang berjalan saat catatan ini dibuat. Belum boleh meminta operator menjalankan revisi sampai workflow source dan docs terbaru, termasuk isolated push, terverifikasi SUCCESS.

### Status dan next action tunggal
- Fake suite target setelah patch: 112 assertions; belum dijalankan operator.
- Candidate A2a real runtime/API/performance tetap NOT TESTED; Stage 3 dan Candidate A tetap PERFORMANCE FAIL/STOP; production restore tetap NOT READY.
- Tidak ada real Apps Script service, sink, Advanced Sheets, production/backup/FACT/Gate/restore writer/trigger/cache, deployment, atau production mutation yang dijalankan. Tidak ada exactly-once guarantee.
- Setelah workflow source dan docs selesai SUCCESS, operator hanya menjalankan testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4() dan melaporkan output. Jangan menjalankan ARM, holder, probe, summary, real benchmark, bootstrap, atau real-service entrypoint.


## 7 Desember 2026, 13:56 WIB — Operator Candidate A2a 112/112 PASS; threshold helper fail-closed terverifikasi

### Hasil operator
- Operator menjalankan hanya `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`.
- Log 13:56:15 WIB: `ok:true`, `testOnly:true`, phase `CANDIDATE_A2A_BENCHMARK_FAKE_CONTRACTS`, `tests:112`, `failures:[]`.
- Seluruh safety flags bernilai `false`: `realSheetsApiAccess`, `realSpreadsheetAccess`, `realLockAccess`, `scriptPropertiesAccess`, `sinkCreated`, `productionAccess`, `backupAccess`, `stage2SinkAccess`, `stage3SinkAccess`, `candidateASinkAccess`, `candidateA2aSinkAccess`, `gateAccess`, `factAccess`, `restoreWriterAccess`, `triggerAccess`, `advancedSheetsServiceEnabled`, `deployment`, `productionMutation`, dan `exactlyOnceClaimed`.
- Note: `Pure fake harness contracts only; no Apps Script service is accessed.`

### Interpretasi dan status
- Lima kontrak baru untuk helper threshold maksimum lulus: numeric string, null, boolean, non-finite metric, dan missing outcome ditolak fail-closed; boundary 2000 ms tetap sesuai aturan.
- Suite 112/112 adalah fake-harness contract proof saja. Ini tidak membuktikan real Apps Script runtime/API, concurrency, latency/performance, atau restore.
- Candidate A2a real runtime/API/performance tetap **NOT TESTED**; Stage 3 dan Candidate A tetap **PERFORMANCE FAIL / STOP**; production restore tetap **NOT READY**.
- Tidak ada akses/mutasi production, backup, FACT/RAW/INDEX, Gate, restore writer, trigger, cache, sink, Advanced Sheets, deployment, atau production mutation. Tidak ada exactly-once guarantee; UserLock tetap same-user only.
- Source patch threshold helper: `67de8319412796a7a0b0bbf74cf24ba18d96124b`; source workflow #305/run `47767335549` SUCCESS, termasuk isolated Apps Script push. Handoff workflow #306/run `47767407746` dan jurnal workflow #307/run `47767421989` SUCCESS, termasuk isolated push.

### Next action tunggal
Lanjutkan source-only audit berurutan pada helper benchmark Candidate A2a berikutnya dalam file yang sama; patch hanya jika ditemukan gap konkret dan dapat ditutup dengan fake contract. Jangan jalankan ARM, holder, probe, summary, real benchmark, bootstrap, atau entrypoint real-service tanpa approval eksplisit terpisah.


## 7 Desember 2026 — Candidate A2a statistik benchmark fail-closed (source-only; target 119 fake assertions)

### Temuan audit
- Audit berurutan setelah operator 112/112 PASS menemukan `mantulAuditRT4A2aBMPercentile_()` dan `mantulAuditRT4A2aBMStats_()` belum memvalidasi tipe/finite metric secara mandiri.
- Runner utama memang menghentikan trial dengan metrik invalid melalui TrialDecision, tetapi helper statistik dapat dipanggil langsung dengan nilai string/null/boolean/NaN dan berpotensi menghasilkan statistik yang ter-coerce atau menyesatkan pada laporan diagnostik.

### Patch terarah
- Source commit `4e969ea3ce9878ceb0f9964f29bd12a7de3d5bc8`:
  - Percentile mewajibkan array, kuantil finite dalam rentang 0..1, serta setiap sampel berupa finite non-negative number. Input invalid menghasilkan `null`; array kosong tetap menghasilkan 0.
  - Stats memvalidasi array dan setiap metrik sebelum agregasi. Input invalid menghasilkan `valid:false`, alasan eksplisit, dan nilai p50/p95/max null; array kosong dan statistik valid tetap memiliki hasil eksplisit.
  - Tujuh fake contracts baru mencakup numeric string, null, NaN, kuantil invalid, malformed stats, non-array, dan statistik valid.
- Tidak mengubah runner order, adapter append, lock, sink, thresholds, atau runtime side effects.

### Static validation dan isolated push
- Source aktual: blob `086beedacbb4973e9072e8f5961f0b1172d4eebf`, 1.559 baris, 52 deklarasi fungsi, tidak ada duplicate declaration, **119 assertion calls** (112 sebelumnya + 7 baru).
- Guard array/quantile/finite metric dan ketujuh kontrak baru terdeteksi pada source aktual. Ini static/source validation, bukan parser Apps Script penuh atau runtime proof.
- Source workflow #310 / run `47768066902`: SUCCESS; job `push-test-project` dan step `Push source to isolated test Apps Script project` completed SUCCESS.

### Status dan batas keselamatan
- Target fake-only suite revisi ini: **119 assertions**, belum dijalankan operator.
- Candidate A2a real runtime/API/performance tetap **NOT TESTED**; Stage 3 dan Candidate A tetap **PERFORMANCE FAIL / STOP**; production restore tetap **NOT READY**.
- Tidak ada akses/mutasi production, backup, FACT/RAW/INDEX, Gate, restore writer, trigger, cache, sink, Advanced Sheets, deployment, atau production mutation. Tidak ada exactly-once guarantee; UserLock tetap same-user only.

### Next action tunggal
Setelah kedua workflow dokumentasi dan isolated push SUCCESS, operator hanya menjalankan `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` dengan target `ok:true`, `tests:119`, `failures:[]`, dan seluruh safety flags false. Jangan jalankan ARM, holder, probe, summary, real benchmark, bootstrap, atau entrypoint real-service.


## 7 Desember 2026, 14:02 WIB — Operator Candidate A2a 119/119 PASS

### Hasil operator
- Operator menjalankan hanya `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`.
- Log 14:02:40 WIB: `ok:true`, `testOnly:true`, phase `CANDIDATE_A2A_BENCHMARK_FAKE_CONTRACTS`, `tests:119`, `failures:[]`.
- Seluruh safety flags bernilai `false`: `realSheetsApiAccess`, `realSpreadsheetAccess`, `realLockAccess`, `scriptPropertiesAccess`, `sinkCreated`, `productionAccess`, `backupAccess`, `stage2SinkAccess`, `stage3SinkAccess`, `candidateASinkAccess`, `candidateA2aSinkAccess`, `gateAccess`, `factAccess`, `restoreWriterAccess`, `triggerAccess`, `advancedSheetsServiceEnabled`, `deployment`, `productionMutation`, dan `exactlyOnceClaimed`.
- Note: `Pure fake harness contracts only; no Apps Script service is accessed.`

### Interpretasi dan status
- Patch fail-closed pada helper Percentile/Stats terverifikasi oleh fake contract suite 119/119. Input statistik invalid ditolak tanpa coercion; statistik valid tetap menghasilkan nearest-rank values yang diharapkan.
- Ini hanya fake-harness contract proof. Bukan bukti real Apps Script runtime/API, real Sheets API, concurrency, latency/performance, atau restore.
- Candidate A2a real runtime/API/performance tetap **NOT TESTED**; Stage 3 dan Candidate A tetap **PERFORMANCE FAIL / STOP**; production restore tetap **NOT READY**.
- Tidak ada akses/mutasi production, backup, FACT/RAW/INDEX, Gate, restore writer, trigger, cache, sink, Advanced Sheets, deployment, atau production mutation. Tidak ada exactly-once guarantee; UserLock tetap same-user only.
- Source commit `4e969ea3ce9878ceb0f9964f29bd12a7de3d5bc8`; source workflow #310/run `47768066902` SUCCESS. Handoff workflow #311/run `47768186197` dan jurnal workflow #312/run `47768201425` SUCCESS, termasuk isolated Apps Script push.

### Next action tunggal
Lanjutkan source-only audit berurutan pada helper benchmark Candidate A2a berikutnya; patch hanya jika ditemukan gap konkret dan dapat ditutup dengan fake contract. Jangan jalankan ARM, holder, probe, summary, real benchmark, bootstrap, atau entrypoint real-service tanpa approval eksplisit terpisah.


## 7 Desember 2026 — Candidate A2a bootstrap recovery candidate ID validation hardened

### Temuan audit source-only
- Audit berurutan pada `mantulAuditRT4A2aBMClassifyBootstrapRecovery_()` menemukan helper mempercayai `candidate.denied` dari caller dan hanya memeriksa bahwa `candidate.id` tidak kosong.
- Jika flag `denied:false` keliru diberikan, ID yang sebenarnya ada pada denylist internal berpotensi tetap diklasifikasikan sebagai orphan candidate yang memerlukan konfirmasi manual.
- Walaupun helper tidak melakukan auto-pin (`safeToPin:false`), klasifikasi kandidat harus tetap fail-closed dan tidak menampilkan ID terlarang sebagai kandidat yang layak dikonfirmasi.

### Patch dan kontrak fake
- Source commit `cd9fb205a9922a894a93f4ea644d3012c89cddf5` menambahkan validasi tipe/format ID spreadsheet dan pengecekan langsung ke `MANTUL_AUDIT_RT4A2ABM_DENY_IDS_`; keputusan tidak lagi bergantung hanya pada flag `denied` dari caller.
- Fixture synthetic ID diperbarui menjadi string uji dengan format yang lolos validasi bentuk ID.
- Ditambahkan dua fake contracts: denylist tetap ditegakkan walau flag caller false, dan ID malformed ditolak.
- Tidak mengubah alur bootstrap, auto-pin (tetap tidak ada), sink, property, spreadsheet, atau runtime side effects.

### Validasi statis dan workflow
- Source aktual: blob `48e50110a7f6b746db8dab31c341aaf9a37be00a`, 1.572 baris, 47 deklarasi fungsi, tidak ada duplicate declaration, 122 assertion calls.
- Guard denylist/format ID dan dua kontrak baru terdeteksi pada source aktual. Ini validasi statis, bukan parser Apps Script penuh atau runtime proof.
- Source workflow #315 / run `47769298708`: SUCCESS; job `push-test-project` dan step `Push source to isolated test Apps Script project` completed SUCCESS.

### Status dan batas keselamatan
- Target fake-only suite revisi: **122 assertions**, belum dijalankan operator.
- Candidate A2a real runtime/API/performance tetap **NOT TESTED**; Stage 3 dan Candidate A tetap **PERFORMANCE FAIL / STOP**; production restore tetap **NOT READY**.
- Tidak ada akses/mutasi production, backup, FACT/RAW/INDEX, Gate, restore writer, trigger, cache, sink, Advanced Sheets, deployment, atau production mutation. Tidak ada exactly-once guarantee; UserLock tetap same-user only.

### Next action tunggal
Setelah kedua workflow dokumentasi dan isolated push SUCCESS, operator hanya menjalankan `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` dengan target `ok:true`, `tests:122`, `failures:[]`, dan seluruh safety flags false. Jangan jalankan ARM, holder, probe, summary, real benchmark, bootstrap, atau entrypoint real-service.


## 7 Desember 2026 — Operator fake contracts 121/121 dan audit klaim bootstrap/runner

### Rekonsiliasi jumlah assertion
- Operator menjalankan `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` pukul 14:28:17 WIB.
- Hasil aktual: `ok:true`, `testOnly:true`, `tests:121`, `failures:[]`; seluruh safety flags `false`.
- Audit source menunjukkan 121 pemanggilan `check(...)` yang dieksekusi di dalam runner. Hitungan statis 122 sebelumnya memasukkan satu deklarasi helper `function check(name,condition,detail)` sebagai pemanggilan assertion.
- Dengan demikian tidak ada kontrak yang hilang: hasil yang benar adalah **121/121 PASS**. Tidak perlu menambah assertion atau meminta operator mengulang tes.
- Fake harness saja; tidak ada Apps Script service, spreadsheet, sink, production, backup, Gate, FACT, restore writer, trigger, Advanced Sheets, atau deployment yang diakses.

### Audit source-only berurutan
- Setelah helper klasifikasi bootstrap recovery, helper `mantulAuditRT4A2aBMClaimBootstrap_()` ditinjau. Attempt token ditulis dan dibaca kembali sebelum state `CREATING`; kegagalan readback melempar error, lock dilepas melalui wrapper, dan attempt marker yang sudah tertulis membuat pemanggilan ulang berhenti fail-closed.
- Helper `mantulAuditRT4A2aBMClaimRunner_()` ditinjau. Helper mensyaratkan bootstrap `READY`, sink ID cocok dengan pin, tidak ada prior state, tidak ada raw record yang sudah ada, property budget lulus, dan state `RUNNING` dibaca kembali sebelum mengembalikan sukses.
- Tidak ditemukan cacat konkret pada dua helper tersebut dalam source review ini; tidak dilakukan patch source.
- Review ini bukan bukti runtime/service atau concurrency nyata.

### Source dan workflow
- Source tetap commit `cd9fb205a9922a894a93f4ea644d3012c89cddf5`; tidak ada source commit baru.
- Source workflow #315/run `47769298708` SUCCESS.
- Dokumentasi terakhir sebelum entry ini: handoff commit `1e860abe543065b7047836f0de41152c5dd9bb81` dan jurnal commit `958a99b465aca2b50fe41cd1668eb5dfa7910d7a`; workflow #316/run `47769422900` dan #317/run `47769437029` SUCCESS.

### Status dan batas keselamatan
- Candidate A2a real runtime/API/performance tetap **NOT TESTED**; Stage 3 dan Candidate A tetap **PERFORMANCE FAIL / STOP**; production restore tetap **NOT READY**.
- Tidak ada exactly-once guarantee; UserLock tetap same-user only. Fingerprint bukan autentikasi; audit ledger bukan immutable/tamper-proof.
- Tidak ada akses/mutasi production, backup, FACT/RAW/INDEX, Gate, restore writer, trigger, cache, sink, Advanced Sheets, deployment, atau production mutation.

### Next action tunggal
Lanjutkan source-only audit pada helper berikutnya dalam urutan file, yaitu `mantulAuditRT4A2aBMSetState_()`. Jangan menjalankan ARM, holder, probe, summary, real benchmark, bootstrap, atau entrypoint real-service.


## 7 Desember 2026 — Audit state transition dan fail-stop helpers

- Rekonsiliasi 121 vs 122 tetap: runner berisi 121 pemanggilan `check(...)`; hitungan 122 sebelumnya menghitung deklarasi helper `check`. Hasil operator 14:28:17 adalah **121/121 PASS**, tanpa tes ulang.
- Audit source-only dilanjutkan berurutan pada `mantulAuditRT4A2aBMSetState_()`: transisi memakai ScriptLock, menulis state, lalu readback exact equality. Call sites yang ditemukan hanya mengirim state internal yang dikontrol: hasil ledger `LEDGER_PASS_PENDING_SHORT_LOCK_PROBES` atau `STOPPED`, serta `PROBE_FAIL_STOPPED`. Tidak ditemukan input eksternal atau cacat konkret pada call sites saat ini.
- `mantulAuditRT4A2aBMFailStopWithoutLock_()` ditinjau: menulis terminal `STOPPED` tanpa reacquire lock, memverifikasi readback, dan menangkap kegagalan write/readback termasuk upaya pembacaan diagnostik best-effort.
- `mantulAuditRT4A2aBMClaimRunnerOrStop_()` ditinjau: exception dari claim/lock release memicu penulisan langsung `STOPPED` dan verifikasi; jika fail-stop write/readback gagal, helper melempar error yang menyertakan penyebab. Tidak ditemukan cacat konkret pada source path yang ditinjau.
- Tidak ada source patch baru. Source tetap commit `cd9fb205a9922a894a93f4ea644d3012c89cddf5`.
- Dokumentasi rekonsiliasi 121/121: handoff commit `f2ed9ee4dd4ecc4e7f81ed7db6225c60d2f8c1b8`, jurnal commit `e1965d87ac867a1e853c6833db0100aa8c7c5a06`; workflow #318/run `47772302506` dan #319/run `47772315003` SUCCESS, termasuk isolated Apps Script push.
- Tidak ada runtime/service, spreadsheet, sink, production, backup, Gate, FACT, restore writer, trigger, Advanced Sheets, atau deployment yang diakses.

### Status dan batas keselamatan
- Candidate A2a real runtime/API/performance tetap **NOT TESTED**; Stage 3 dan Candidate A tetap **PERFORMANCE FAIL / STOP**; production restore tetap **NOT READY**.
- Tidak ada exactly-once guarantee; UserLock tetap same-user only. Fingerprint bukan autentikasi; audit ledger bukan immutable/tamper-proof.

### Next action tunggal
Lanjutkan source-only audit pada entrypoint berikutnya dalam urutan file, `runMantulRestoreAuditCandidateA2aPerformanceStage4()`. Baca alur dan failure paths saja; **jangan menjalankan fungsi tersebut** atau fungsi runtime/service lain.


## HANDOFF TERBARU — 7 Desember 2026: Audit performance runner Candidate A2a

- Branch tetap `restore-runtime-stage1-isolated`; source tetap commit `cd9fb205a9922a894a93f4ea644d3012c89cddf5`; benchmark source blob `48e50110a7f6b746db8dab31c341aaf9a37be00a`.
- Audit source-only pada `runMantulRestoreAuditCandidateA2aPerformanceStage4()` dan append adapter terkait selesai. Tidak ditemukan cacat konkret yang membenarkan patch. Source tidak berubah.
- Jalur yang ditinjau: guard/project ID, sink ID/denylist, bootstrap readiness, Advanced Sheets availability, claim RUNNING, property budget, header-only check, batched seed, per-trial dispatch marker, append adapter, raw tuple persist/readback, trial decision, threshold, row boundary, state transition, dan emergency fail-stop.
- Catatan batas: hard Apps Script execution termination tidak menjamin catch/fail-stop berjalan. Marker dispatch/state RUNNING yang durable menolak retry, tetapi tidak menjamin state otomatis berubah ke STOPPED. Preflight sink-ID sebelum bootstrap-state check dapat menghasilkan exception diagnostik saat ID belum diset; tidak ada bypass atau I/O.
- Tidak ada runtime function dieksekusi, source patch, sink, Spreadsheet, Script Properties runtime, Advanced Sheets, production/backup/FACT/Gate/restore writer/trigger/cache, atau deployment yang disentuh.
- Fake contracts terakhir tetap 121/121 PASS pada 14:28:17 WIB; hasil tersebut fake-only, bukan runtime/API/performance proof.
- Status tetap: Candidate A2a real runtime/API/performance NOT TESTED; Stage 3 dan Candidate A PERFORMANCE FAIL / STOP; production restore NOT READY.

### Satu langkah berikutnya
Audit source-only `prepareMantulRestoreAuditCandidateA2aShortLockProbesStage4()` dan helper `mantulAuditRT4A2aBMPrepareProbesOrStop_()`. Jangan menjalankan fungsi tersebut atau ARM/holder/probe/summary/benchmark/bootstrap/runtime entrypoint. Tetap pada branch yang sama; tidak membuat kandidat/strategi baru.


## HANDOFF TERBARU — 7 Desember 2026: Audit persiapan short-lock probes Candidate A2a

- Branch tetap `restore-runtime-stage1-isolated`; source tidak berubah. Benchmark blob `48e50110a7f6b746db8dab31c341aaf9a37be00a`; adapter blob `6df0cc394ad2fcc21dfdf8b5b9953dc7daa6b7d0`.
- Audit source-only `prepareMantulRestoreAuditCandidateA2aShortLockProbesStage4()` dan `mantulAuditRT4A2aBMPrepareProbesOrStop_()` selesai; tidak ditemukan cacat konkret/bypass, tidak ada patch.
- Helper memerlukan ScriptLock, budget lulus, state tepat `LEDGER_PASS_PENDING_SHORT_LOCK_PROBES`, probe property belum ada; menulis `[]` dan counter `0` dengan readback. Exception callback/write/readback/release memicu STOPPED write + readback tanpa reacquire lock. ARM memerlukan state pending dan probe property tersedia.
- Budget/state/marker precondition rejection tidak mengubah state; ini penolakan sebelum persiapan dimulai. Fake harness secara eksplisit mencakup release failure saat prepare, tetapi tidak semua kondisi dependency/Apps Script nyata.
- Tidak ada fungsi yang dijalankan, source patch, spreadsheet/sink/Script Properties runtime/Advanced Sheets/production/backup/FACT/Gate/restore writer/trigger/cache/deployment yang disentuh.
- Hard runtime termination tidak menjamin catch/fail-stop berjalan. Tidak ada automatic recovery claim.
- Fake contracts terakhir tetap 121/121 PASS pada 14:28:17 WIB, fake-only. Candidate A2a real runtime/API/performance NOT TESTED; Stage 3 dan Candidate A PERFORMANCE FAIL / STOP; production restore NOT READY.

### Satu langkah berikutnya
Audit source-only `armMantulRestoreAuditCandidateA2aShortLockProbeStage4()` dan helper `mantulAuditRT4A2aBMArmProbeAttempt_()`. Jangan menjalankan ARM, holder, probe, summary, benchmark, bootstrap, atau runtime/service entrypoint. Tetap di branch yang sama.


## 7 Desember 2026 — Audit source-only ARM short-lock probe Candidate A2a

### Scope dan checkpoint
- Branch tetap `restore-runtime-stage1-isolated`.
- Source benchmark: `MantulRestoreAuditStage4CandidateA2aBenchmark.gs`, blob SHA `48e50110a7f6b746db8dab31c341aaf9a37be00a`, 1.572 baris, 47 deklarasi fungsi, 121 pemanggilan assertion `check(...)`.
- Source commit tetap `cd9fb205a9922a894a93f4ea644d3012c89cddf5`; tidak ada source patch.
- Scope: entrypoint `armMantulRestoreAuditCandidateA2aShortLockProbeStage4()` (baris 778), helper `mantulAuditRT4A2aBMArmProbeAttempt_()` (baris 327), dan dependency lock/fail-stop serta fake contracts yang langsung terkait.

### Hasil audit
- Entrypoint memanggil project guard, lalu hanya menerima state tepat `LEDGER_PASS_PENDING_SHORT_LOCK_PROBES` dan keberadaan probe aggregate property. Ia memanggil helper ARM dan mengembalikan metadata `spreadsheetIo:false`, `appendAttempted:false`; tidak mengakses Spreadsheet/Sheets API.
- Helper mengambil ScriptLock melalui `mantulAuditRT4A2aBMWithLock_()`, memeriksa ulang state di dalam lock, memvalidasi counter 0..jumlah sampel-1, dan menolak marker key yang sudah ada sambil mempertahankan bukti lama serta mengubah state ke STOPPED.
- Untuk attempt baru, helper menulis marker `ARMED` lebih dahulu, exact-readback marker, menulis counter index, lalu exact-readback counter. Holder baru dapat berjalan setelah marker/counter tersedia; holder dan ARM terserialisasi oleh ScriptLock yang sama.
- Jika terjadi exception setelah index diklaim, termasuk write/readback atau release ScriptLock setelah callback, catch memanggil fail-attempt helper. Marker nonterminal diubah menjadi `FAILED`, state menjadi `PROBE_FAIL_STOPPED`, dan kedua hasil diverifikasi melalui readback. Marker `COMPLETE`/ `FAILED` yang sudah terminal tidak ditimpa.
- Jika lock acquisition gagal/timeout/throw sebelum callback dan sebelum `claimedIndex` ditetapkan, helper melempar error tanpa membuat marker/counter. Ini kegagalan pra-klaim: tidak ada attempt yang dikonsumsi dan tidak ada operasi callback yang dijalankan. Pada tryLock exception, dependency mencoba best-effort release; hasil real lock tetap belum dibuktikan.
- Precondition state berubah atau seluruh attempt sudah diklaim ditolak tanpa membuat attempt baru. Collision marker menghentikan run dan mempertahankan marker sebelumnya.
- Tidak ditemukan cacat konkret atau bypass yang membenarkan patch. Source tidak diubah.

### Cakupan fake contract dan batas bukti
- Kontrak eksplisit yang terkait ARM: `probe_attempt_is_armed_before_holder_lock`, `arm_collision_preserves_existing_complete_evidence_and_stops_run`, `arm_lock_release_failure_poison_marks_attempt`, `interrupted_armed_probe_fails_audit`, dan `probe_attempt_arm_stops_at_twenty`.
- Suite source saat ini memiliki 121 pemanggilan assertion; hasil operator terakhir tetap 121/121 PASS pada 14:28:17 WIB. Tidak perlu retest karena source tidak berubah.
- Tidak ditemukan kontrak khusus untuk lock acquisition false/throw pada ARM atau fault injection terpisah untuk tiap marker/counter write/readback. Ini batas cakupan fake test, bukan bukti source defect; tidak menambah assertion hanya untuk menaikkan angka.
- Fake lock bukan real Apps Script ScriptLock. Audit ini tidak membuktikan concurrency lintas eksekusi/pengguna, service semantics, hard-timeout recovery, atau performa. Jika eksekusi dihentikan paksa, catch/fail-stop tidak dijamin berjalan.

### Status dan batas keselamatan
- Source-only review; tidak ada fungsi ARM/holder/probe/summary/benchmark/bootstrap dijalankan.
- Tidak ada sink, Script Properties runtime, Spreadsheet, Advanced Sheets, production, backup, FACT/RAW/INDEX, Gate, restore writer, trigger, cache, atau deployment yang diakses atau dimutasi.
- Candidate A2a real runtime/API/performance tetap NOT TESTED; Stage 3 dan Candidate A tetap PERFORMANCE FAIL / STOP; production restore tetap NOT READY.
- Tidak ada exactly-once guarantee. UserLock tetap same-user only; fingerprint bukan autentikasi; audit ledger bukan immutable/tamper-proof.

### Satu langkah berikutnya
Audit source-only entrypoint `holdMantulRestoreAuditCandidateA2aShortLockStage4()` beserta helper `mantulAuditRT4A2aBMAcquireHolderLockOrFail_()` dan `mantulAuditRT4A2aBMRunHolderAttempt_()`. Jangan menjalankan holder atau fungsi runtime/service lain. Tetap di branch yang sama; tidak membuat kandidat/strategi baru.


## 7 Desember 2026 — Audit holder short-lock probe Candidate A2a dan koreksi timing guidance

### Checkpoint source
- Branch tetap `restore-runtime-stage1-isolated`.
- Source commit terbaru: `ee5a57183fb14b5a628d07f3cd9d8f71ffd3cb3c`.
- Benchmark blob SHA: `1a7bd20dfbd4d2f40d6f3771903bcf1aecc1e159`; 1.572 baris, 47 deklarasi fungsi, 121 pemanggilan assertion, tidak ada deklarasi fungsi duplikat.
- Isolated source push workflow #328 / run `47774558679`: completed SUCCESS, termasuk step `Push source to isolated test Apps Script project`.

### Audit holder
- Scope: `holdMantulRestoreAuditCandidateA2aShortLockStage4()` (sekitar baris 832), `mantulAuditRT4A2aBMAcquireHolderLockOrFail_()` (sekitar baris 815), dan `mantulAuditRT4A2aBMRunHolderAttempt_()` (sekitar baris 788), plus failure helper yang dipanggil.
- Entrypoint memeriksa state pending, aggregate marker tersedia, dan attempt marker berstatus ARMED; kemudian mengambil ScriptLock. Tidak ada Spreadsheet/Sheets I/O.
- Acquire helper memvalidasi lock object, mencoba ScriptLock dengan timeout 1.000 ms, dan fail-stop attempt pada lock unavailable, lock setup error, atau tryLock exception. Untuk tryLock exception, ia melakukan best-effort release sebelum menyimpan failure marker.
- Run helper menulis `ACTIVE:<timestamp>`, menahan ScriptLock melalui sleep 1.000 ms, lalu pada finally menulis `DONE:<timestamp>` dan mencoba release lock. Kegagalan execution/DONE write/release menjadi marker FAILED dan state PROBE_FAIL_STOPPED; tidak ada retry.
- Tidak ditemukan bypass ke spreadsheet, sink, atau production. Tidak ada cacat logika holder yang membenarkan perubahan pada mekanisme lock.

### Koreksi operasional yang benar-benar diperlukan
- Audit menemukan bahwa `LOCK_HELD_1000MS` sebelumnya dicatat oleh entrypoint **setelah** RunHolderAttempt selesai, property berubah ke DONE, dan ScriptLock dilepas. Karena itu instruksi lama “jalankan probe 500 ms setelah log LOCK_HELD_1000MS” salah dan tidak dapat menghasilkan overlap.
- Patch source minimal mengubah petunjuk `launchWindow` agar probe diluncurkan sekitar 500 ms setelah holder execution dimulai, dari Apps Script execution/window terpisah, dan tidak menunggu completion log.
- Status/log sukses holder diubah menjadi `HOLDER_COMPLETED_AFTER_LOCK_RELEASE` agar tidak memberi kesan lock masih dipegang setelah fungsi selesai.
- Ini koreksi instruksi/status, bukan perubahan durasi/algoritma penguncian. Operator tetap perlu mengoordinasikan dua execution secara manual; belum ada scheduler/automatic overlap guarantee.

### Validasi dan cakupan fake test
- Static validation: 1.572 baris; 47 function declarations; tidak ada nama fungsi duplikat; 121 pemanggilan assertion; delimiter/string/comment scan seimbang; teks timing lama tidak ada dan teks baru terdeteksi.
- Kontrak holder yang ada: `holder_trylock_exception_attempts_best_effort_release_and_stops` dan `holder_release_failure_poison_marks_attempt_and_stops_run`. Kontrak `holder_lock_unavailable_poison_marks_attempt` menguji fail helper langsung, bukan jalur tryLock(false) di acquire helper.
- Belum ada fake contract success-path khusus untuk RunHolderAttempt, dan belum ada test terpisah untuk acquire helper ketika tryLock mengembalikan false. Dicatat sebagai batas coverage, bukan bukti defect; tidak menambah assertion hanya demi angka.
- Hasil 121/121 PASS yang terakhir berasal dari source sebelum koreksi teks/status ini. Tidak dilakukan retest karena perubahan hanya pada guidance dan label hasil; suite tidak menguji entrypoint runtime/launchWindow. Jangan menyebut source revisi baru telah lulus 121/121.

### Status dan batas keselamatan
- Source push ke isolated Apps Script project berhasil. Tidak ada deployment web app.
- Tidak ada holder/probe/ARM/summary/benchmark/bootstrap function dijalankan. Tidak ada sink, Script Properties runtime, Spreadsheet, Advanced Sheets, production, backup, FACT/RAW/INDEX, Gate, restore writer, trigger, cache, atau deployment yang diakses/dimutasi.
- Candidate A2a real runtime/API/performance tetap NOT TESTED; Stage 3 dan Candidate A PERFORMANCE FAIL / STOP; production restore NOT READY.
- Fake locks bukan bukti concurrency Apps Script nyata. Hard runtime termination tetap dapat melewati finally/catch. Tidak ada exactly-once guarantee.

### Satu langkah berikutnya
Audit source-only `probeMantulRestoreAuditCandidateA2aShortLockStage4()` beserta helper `mantulAuditRT4A2aBMStartProbeAttempt_()`, `mantulAuditRT4A2aBMGetProbeLockOrFail_()`, dan `mantulAuditRT4A2aBMMeasureProbeLock_()`. Jangan menjalankan probe atau fungsi runtime/service lain. Tetap pada branch yang sama.


## 7 Desember 2026 — Audit probe short-lock Candidate A2a dan hardening completion/fail-stop

### Checkpoint source
- Branch tetap `restore-runtime-stage1-isolated`.
- Source commit terbaru: `002f024246899225c39a2b45ac9a37e0a125e7fb`.
- Benchmark blob SHA: `bdec99c90fa7cda8274e953a6c7aaf5223c36360`; 1.605 baris, 48 deklarasi fungsi, 123 pemanggilan assertion, tanpa deklarasi fungsi duplikat.
- Source push workflow #331 / run `47774987683` (commit `e92f6af89fb6e69188eb381ce2b8dba78e0bbc3c`) dan #332 / run `47775152757` (commit `002f024246899225c39a2b45ac9a37e0a125e7fb`): keduanya completed SUCCESS termasuk isolated Apps Script push.

### Scope audit
- Entrypoint: `probeMantulRestoreAuditCandidateA2aShortLockStage4()` (baris 924).
- Helper ditinjau: `mantulAuditRT4A2aBMStartProbeAttempt_()`, `mantulAuditRT4A2aBMGetProbeLockOrFail_()`, `mantulAuditRT4A2aBMMeasureProbeLock_()`, `mantulAuditRT4A2aBMCompleteProbeAttempt_()`, `mantulAuditRT4A2aBMFailProbeAttempt_()`, overlap validator, serta summary/fail-stop boundary yang terkait.

### Defect konkret dan koreksi
1. **Completion failure sempat dapat dilaporkan sebagai sukses.** Probe mengabaikan `saved.ok` dari `CompleteProbeAttempt_`; jika marker/aggregate persist/readback atau lock release gagal, helper mengembalikan failure dan fail-stop, tetapi result probe masih bisa `ok:true`. Ditambahkan pure helper `mantulAuditRT4A2aBMProbeCompletionResult_()` yang mensyaratkan completion sukses, overlap valid, dan tidak ada timeout/release failure sebelum `ok:true`. Result juga membawa `completionStatus` dan tidak mengklaim jumlah sample saat completion gagal.
2. **Non-overlap branch mengklaim sample durably recorded tanpa memeriksa hasil completion.** Sekarang branch memeriksa `saved.ok`; bila gagal, mengembalikan `PROBE_COMPLETION_FAILED`, `samplesRecorded:null`, dan tidak menyebut sample tersimpan.
3. **Fail-stop setelah completion sebelumnya reacquire ScriptLock.** Bila sample sudah COMPLETE tetapi transition lock kedua gagal, state dapat tertinggal pending. Sekarang non-overlap/timeout/release/overlap failure menggunakan `mantulAuditRT4A2aBMFailProbeAttempt_()` untuk mengubah state ke `PROBE_FAIL_STOPPED` tanpa reacquire lock, sambil mempertahankan marker COMPLETE dan aggregate sample sebagai bukti historis. Bila completion sendiri gagal, helper completion sudah melakukan fail-stop; caller tidak mencoba lock lagi.

### Perilaku dan batas desain yang ditinjau
- Start claim mengubah ARMED→MEASURING menggunakan UserLock dan melepas UserLock sebelum meminta ScriptLock terukur; tidak ada nested lock.
- UserLock adalah same-user only, bukan mutex lintas pengguna. Dua pengguna berbeda masih dapat berlomba pada marker yang sama; completion conflict akan fail-stop, tetapi tidak ada exactly-once/global mutual exclusion guarantee.
- Probe ScriptLock factory failure, tryLock timeout/exception, best-effort release, release failure, completion persistence/readback, dan terminal marker preservation diarahkan fail-closed. Timeout tidak mencoba release lock yang tidak berhasil diperoleh; tryLock exception melakukan best-effort release karena acquisition outcome ambigu.
- Completion menyimpan marker COMPLETE dan aggregate sample dengan readback. Jika release/callback gagal setelah marker COMPLETE, fail helper mempertahankan marker terminal dan mengubah state fail-stop.
- Hard Apps Script execution termination tetap dapat melewati catch/fail-stop. Tidak ada automatic STOPPED recovery guarantee.

### Fake contracts dan static validation
- Ditambahkan dua assertion relevan: `probe_completion_failure_is_never_reported_as_success` dan `probe_completion_success_is_required_for_acknowledgement`. Suite menjadi **123 assertions**.
- Static validation pada revisi terbaru: 1.605 baris; 48 fungsi; tidak ada duplikat; 123 pemanggilan assertion; delimiter/string/comment scan seimbang; result gating dan no-reacquire fail-stop terdeteksi. Ini bukan full Apps Script parser atau runtime proof.
- Hasil operator 121/121 PASS sebelumnya hanya berlaku untuk revisi sebelum dua assertion dan patch baru. Revisi 123 assertion belum dites operator. Setelah seluruh docs workflow dan isolated push SUCCESS, minta operator menjalankan **hanya** `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()`; target `ok:true`, `tests:123`, `failures:[]`, seluruh safety flags false. Jangan jalankan probe/runtime/service entrypoint.

### Status dan batas keselamatan
- Assistant tidak menjalankan probe, ARM, holder, summary, benchmark, bootstrap, atau fungsi runtime/service lain.
- Tidak ada sink, runtime Script Properties, Spreadsheet, Advanced Sheets, production, backup, FACT/RAW/INDEX, Gate, restore writer, trigger, cache, atau deployment yang diakses/dimutasi.
- Candidate A2a real runtime/API/performance tetap NOT TESTED; Stage 3 dan Candidate A PERFORMANCE FAIL / STOP; production restore NOT READY.
- Tidak ada exactly-once guarantee. Fingerprint bukan autentikasi; audit ledger bukan immutable/tamper-proof.

### Satu langkah berikutnya
Setelah operator fake-only 123/123 PASS, lanjutkan source-only audit pada `summarizeMantulRestoreAuditCandidateA2aShortLockProbesStage4()` dan `mantulAuditRT4A2aBMSummaryWithLock_()`. Jangan menjalankan summary atau fungsi runtime/service lain.


## 7 Desember 2026 — Operator fake-only 123/123 PASS dan audit summary Candidate A2a

### Hasil operator yang diterima
- Operator menjalankan hanya `testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4()` pada 14:54:07 WIB.
- Hasil: `ok:true`, `testOnly:true`, phase `CANDIDATE_A2A_BENCHMARK_FAKE_CONTRACTS`, `tests:123`, `failures:[]`.
- Seluruh safety flags false: real Sheets API/Spreadsheet/Lock/Script Properties access, sink creation, production/backup/stage2/stage3/Candidate A/Candidate A2a sink, Gate, FACT, restore writer, trigger, Advanced Sheets, deployment, production mutation, exactly-once claim.
- Catatan test sendiri: pure fake harness; tidak ada Apps Script service yang diakses. Ini bukan runtime, API, concurrency, atau performance proof.

### Audit source-only summary
- Source tetap `MantulRestoreAuditStage4CandidateA2aBenchmark.gs`, branch `restore-runtime-stage1-isolated`, blob `bdec99c90fa7cda8274e953a6c7aaf5223c36360` (1.605 baris, 48 fungsi, 123 assertions).
- Ditinjau `summarizeMantulRestoreAuditCandidateA2aShortLockProbesStage4()` (sekitar baris 985), `mantulAuditRT4A2aBMSummaryWithLock_()` (baris 282), `mantulAuditRT4A2aBMWithLock_()`, aggregate parser, per-attempt audit, stats/percentile, dan fail-stop helpers.
- Summary entrypoint mensyaratkan state pending atau PROBE_FAIL_STOPPED dan aggregate property tersedia; mengurai sample; mengaudit setiap marker COMPLETE dan kesesuaian aggregate; menghitung sample/attempt count, timeout, release failure, non-overlap, dan p95.
- PASS hanya mungkin bila state masih pending, tepat 20 sample dan 20 attempt, audit marker/aggregate valid tanpa incomplete/mismatch, tanpa timeout/release failure/non-overlap, dan p95 lock wait <= 500 ms.
- State PROBE_FAIL_STOPPED tidak bisa PASS. Kegagalan final/incomplete/mismatch/20 sample yang tidak memenuhi gate diarahkan ke STOPPED dan readback. Lock/callback/release exception di wrapper diarahkan fail-stop tanpa menyatakan PASS.

### Hasil audit / keputusan patch
- Tidak ditemukan defect source yang cukup kuat untuk patch tambahan pada summary. Tidak ada source edit.
- Helper menilai callback saat ScriptLock dipegang, melepas lock via finally, lalu membaca ulang state sebelum commit PERFORMANCE_PASS. Ini mencegah overwrite terhadap fail-stop yang sudah terlihat saat release.
- **Batas concurrency tetap ada:** pembacaan state pasca-release dan penulisan PERFORMANCE_PASS bukan atomic compare-and-set. Ada jendela teoretis antara re-read dan write. Jangan mengklaim race-proof/atomicity; ini sudah menjadi batas desain yang terdokumentasi. Tidak ada bukti fake contract yang membuktikan interleaving lintas user atau hard runtime termination.
- Jika penulisan/readback fail-stop sendiri gagal atau eksekusi dihentikan keras, state terminal tidak dapat dijamin. Helper tidak dapat menjamin fail-stop persisten ketika PropertiesService tidak tersedia.
- Fake contract summary saat ini mencakup release failure, poison yang sudah terlihat pada release, dan callback failure. Belum ada fake positive-path summary PASS end-to-end khusus; coverage gap ini dicatat, bukan alasan menjalankan summary runtime atau menambah test tanpa perubahan source.
- Tidak ada source patch dan tidak perlu meminta operator mengulang 123/123.

### Safety boundary dan status program
- Summary tidak dijalankan. Tidak ada ARM/holder/probe/benchmark/bootstrap/runtime function dijalankan oleh assistant.
- Tidak ada sink, runtime Script Properties, Spreadsheet, Advanced Sheets, production, backup, FACT/RAW/INDEX, Gate, restore writer, trigger, cache, atau deployment yang diakses/dimutasi.
- Candidate A2a real runtime/API/performance tetap NOT TESTED; Stage 3 dan Candidate A PERFORMANCE FAIL / STOP; production restore NOT READY.
- 123/123 PASS hanya menyatakan fake contracts. Tidak membuktikan real ScriptLock concurrency, UserLock lintas user, Sheets API response behavior, hard-timeout recovery, atau performance.

### Satu langkah berikutnya
Lakukan final source-only consistency review Candidate A2a: cocokkan benchmark runner, append adapter, threshold/summary gate, serta status docs agar semua klaim readiness konsisten. Jangan jalankan runtime entrypoint dan jangan menyentuh production/backup. Setelah review, laporkan gap yang tersisa dan minta approval terpisah sebelum langkah runtime apa pun.


## 7 Desember 2026 — Final source-only consistency review Candidate A2a

### Scope dan source identity
- Branch tetap `restore-runtime-stage1-isolated`; tidak ada branch/candidate baru.
- Benchmark `MantulRestoreAuditStage4CandidateA2aBenchmark.gs`: blob `bdec99c90fa7cda8274e953a6c7aaf5223c36360`, 1.605 baris, 48 fungsi, tidak ada duplicate function declaration.
- Adapter `MantulRestoreAuditStage4CandidateA2a.gs`: blob `6df0cc394ad2fcc21dfdf8b5b9953dc7daa6b7d0`, 459 baris, 7 fungsi, tidak ada duplicate function declaration.
- Final review source-only; tidak ada runtime function dijalankan dan tidak ada source patch.

### Konsistensi konfigurasi
- Benchmark dan adapter memakai Script ID isolated yang sama: `1LUz0g6rrtRZYE5ILCuaJU1urwSTZ8w8GMNNpU-S7kmxa0Bs15VLIdAFC`.
- Sink Script Property sama: `MANTUL_RESTORE_STAGE4_CANDIDATE_A2A_SINK_ID`.
- Sheet sama: `AUDIT_EVENTS`; tujuh header A:G identik; enam ID denylist identik (production, backup, legacy/Stage2/Stage3/Candidate A targets).
- Static comparison mengonfirmasi kelima konfigurasi di atas sama persis.

### Runner dan adapter consistency
- Runner guard memeriksa project, sink property/denylist, bootstrap READY, Advanced Sheets availability, dan single-run claim sebelum membuka sink.
- Runner mensyaratkan sink header-only A:G pada awal, baseline [0,100,500,1000,5000], 20 trials per baseline. Setiap trial menyimpan marker DISPATCH_MAY_HAVE_STARTED dengan readback sebelum append, lalu menyimpan raw tuple dan readback sesudah append.
- Trial berhenti jika outcome tidak fully acknowledged, API response tidak tervalidasi, lock release gagal, metric invalid, timing identity mismatch, max threshold gagal, atau row boundary/side-column mismatch. Tidak ada blind retry/reseed/clear/rerun.
- Adapter resolve context/schema sebelum lock; authoritative precheck, Values.append, dan strict response validation berada di dalam ScriptLock. Validasi memeriksa spreadsheet ID, tableRange, updatedRange, dimensi numerik exact 1/7/7, updatedData shape, tipe field, dan tujuh nilai exact.
- Post-dispatch exception/malformed response menghasilkan OUTCOME_UNKNOWN; tidak ada retry. Lock release diukur dan dilaporkan eksplisit. Adapter dapat mempertahankan `status:ACKNOWLEDGED` untuk append response yang terverifikasi meskipun `lockReleaseSucceeded:false`; benchmark trial gate secara eksplisit menolak kondisi release false sehingga run berhenti.

### Threshold / summary consistency
- Ledger threshold konsisten: lock-hold p95 <= 1.000 ms dan individual max <= 2.000 ms.
- Short-lock probe gate: 20 attempt/sample lengkap, marker dan aggregate cocok, tidak ada timeout/release failure/non-overlap, dan p95 lock wait <= 500 ms.
- Summary final state commit bukan atomic compare-and-set; race window pasca-re-read tetap menjadi limit. Jangan klaim atomic/race-proof atau exactly-once.

### Kesimpulan review
- Tidak ditemukan defect tambahan yang cukup kuat untuk patch. Tidak ada source commit baru.
- Review ini hanya static/source consistency. Bukan Apps Script parser/runtime proof, bukan real API response proof, bukan real ScriptLock concurrency test, bukan performance benchmark.
- Operator 123/123 fake-only contracts PASS pukul 14:54:07 WIB; tidak perlu diulang.

### Status keselamatan dan kesiapan
- Advanced Sheets service tetap disabled; sink belum dibuat; Candidate A2a real runtime/API/performance tetap NOT TESTED.
- Tidak ada production/backup/FACT/RAW/INDEX/Gate/restore writer/sink/Script Properties/Spreadsheet/Lock/trigger/cache/deployment yang diakses atau dimutasi dalam final review.
- Stage 3 dan Candidate A PERFORMANCE FAIL / STOP; production restore NOT READY.
- Candidate A2a belum siap untuk production. Real isolated runtime masih membutuhkan persetujuan eksplisit terpisah dan scope tertulis. Persetujuan umum untuk melanjutkan audit tidak dianggap persetujuan untuk mengaktifkan Advanced Sheets, membuat sink, atau menjalankan runtime entrypoint.

### Satu langkah berikutnya
Minta approval eksplisit terpisah untuk rencana real-runtime Candidate A2a yang dibatasi ke isolated Apps Script project dan disposable sink saja. Sebelum approval, jangan enable Advanced Sheets, create/bootstrap sink, atau jalankan runner/ARM/holder/probe/summary. Production dan backup tetap denylisted dan tidak boleh disentuh.


## 7 Desember 2026 — Persiapan real-runtime Candidate A2a (runbook saja)

- Operator menyetujui persiapan real-runtime pada isolated Apps Script project + disposable sink. Persetujuan ini hanya untuk menyiapkan rencana/dokumen; bukan izin enable Advanced Sheets, mengubah manifest, membaca runtime Script Properties, membuat sink, menjalankan runner/ARM/holder/probe/summary, atau menyentuh production/backup.
- Branch tetap `restore-runtime-stage1-isolated`; source identity saat awal persiapan `6437e61ed8b82863cd4ec56378ccd7e82e5ce452`.
- `appsscript.json` blob `5189008ebd42423cca48bc856e46ab7231d73f1e` saat audit berisi `dependencies: {}`; Advanced Sheets belum tercantum.
- Isolated push workflow `.github/workflows/deploy-restore-stage1-test.yml` dipatok ke branch ini dan Script ID `1LUz0g6rrtRZYE5ILCuaJU1urwSTZ8w8GMNNpU-S7kmxa0Bs15VLIdAFC`; workflow menjalankan `clasp push --force`, bukan deployment. Jangan panggil deployment workflow atau Manage deployments.
- `createMantulRestoreAuditCandidateA2aSinkStage4()` membuat spreadsheet baru via `SpreadsheetApp.create()`; real side effect, bukan dry run. Bootstrap menyimpan attempt token/CREATING sebelum create. Jika eksekusi terputus setelah create tetapi sebelum sink ID/READY tersimpan, orphan dapat tertinggal; recovery classifier hanya memberi status manual-review, tidak auto-pin. Jangan rerun bootstrap pada hasil ambigu.
- `runMantulRestoreAuditCandidateA2aPerformanceStage4()` one-shot: claim RUNNING, seed baseline 0/100/500/1000/5000, 20 trials/baseline, persist dispatch/raw marker; no retry/clear/reseed/rerun. Adapter memerlukan `Sheets.Spreadsheets.Values.append`; exception/malformed response setelah dispatch = OUTCOME_UNKNOWN, no blind retry.
- Runbook baru `MANTUL_CANDIDATE_A2A_REAL_RUNTIME_RUNBOOK.md`, commit `2c3ea0316fd964a466b932703c20f0b2eee99b85`, mengatur Phase 0–6 dengan approval terpisah. Phase 0 source identity/config review selesai; Phase 1–6 BLOCKED.
- Next decision hanya approval Phase 1: tambah Google Sheets Advanced Service v4 ke manifest isolated, enable API Cloud project terkait bila perlu, validate dan isolated source push. Ini tidak memberi izin Phase 2–6, sink creation, benchmark, atau production/backup access.
- Tidak ada Advanced Sheets enablement, manifest change, runtime Script Properties access, Spreadsheet creation, sink, seed, append, lock probe, summary, benchmark, production/backup/FACT/RAW/INDEX/Gate/restore writer/trigger/cache/deployment access. Operator fake-only 123/123 PASS tetap hasil test terbaru; tidak perlu diulang.
- Candidate A2a real runtime/API/performance NOT TESTED; Stage 3 dan Candidate A PERFORMANCE FAIL / STOP; production restore NOT READY. No exactly-once guarantee; summary state commit bukan atomic compare-and-set; hard termination dapat melewati catch/fail-stop.

### Satu langkah berikutnya
Minta persetujuan eksplisit untuk Phase 1 saja: menambahkan Google Sheets Advanced Service v4 ke manifest isolated dan enable API Cloud terkait bila diperlukan, lalu validasi serta isolated source push. Tidak ada runtime execution/sink creation pada Phase 1.


## 7 Desember 2026 — Phase 1 Candidate A2a (manifest service config)

- Operator explicitly approved Phase 1 only: configure Google Sheets Advanced Service v4 in the isolated Apps Script project, validate, and push source. This approval does not authorize Phase 2 runtime Script Properties preflight, sink creation, benchmark, probes, summary, or production/backup access.
- Updated `appsscript.json` to add `dependencies.enabledAdvancedServices`: `{ userSymbol: "Sheets", serviceId: "sheets", version: "v4" }`. Existing timezone (`Asia/Jakarta`), exception logging (`STACKDRIVER`), and runtime (`V8`) preserved.
- Manifest JSON parsed successfully; service identifier/version/userSymbol checked before commit.
- Manifest commit `0d1dc9f8066e1ff812927dcb4419830217f26adb`.
- Isolated source push workflow #342 / run `47776792154` triggered by manifest commit; verify terminal status before treating push as successful.
- Important limitation: available integrations do not provide Google Cloud project service administration. Matching Google Sheets API enablement in the Cloud project associated with isolated Apps Script project is NOT VERIFIED and was NOT performed here. Do not infer API is enabled just because manifest lists Advanced Service.
- Runbook updated with Phase 1 record: commit `357699d60a3d7ef54ec606df783af4596f44a44c`.
- No Apps Script runtime function executed; no Script Properties read; no spreadsheet/sink created; no API append; no benchmark/probe/summary; no production/backup/FACT/RAW/INDEX/Gate/restore writer/trigger/cache/deployment access.

### One next step
After isolated push workflow #342 succeeds, have an authorized operator confirm Google Sheets API is enabled for the isolated project's associated Cloud project (enable only that API if required). Phase 2 remains separately approval-gated.


### Phase 1 final result — 7 Desember 2026
- Manifest commit `0d1dc9f8066e1ff812927dcb4419830217f26adb` pushed successfully to isolated Apps Script project by workflow #342 / run `47776792154`; all steps, including `Push source to isolated test Apps Script project`, SUCCESS.
- Documentation push workflows #343 / run `47776847550` and #344 / run `47776878785` also SUCCESS.
- Runbook final status: manifest + isolated source push PASS; Google Sheets API enablement in associated Cloud project NOT VERIFIED.
- Cloud API could not be inspected/enabled through available integrations. Authorized operator must confirm it in Apps Script project settings / associated Google Cloud Console; if disabled, enable only Google Sheets API.
- Phase 2 remains BLOCKED pending API confirmation and separate explicit approval for read-only runtime preflight. No runtime function or Script Properties accessed, no sink created, no benchmark/probe/summary, no production/backup access.
- Runbook closeout commit: `74b2080ce14802a1fb6ac28a0e9fb68a1f81fc2e`.

## 7 Desember 2026 — Phase 2 disetujui; preflight belum dieksekusi (checkpoint handoff)

### Persetujuan operator
- Operator menyatakan: “oke bro lanjutkan”, yang ditafsirkan sebagai persetujuan **Phase 2 saja — Read-only Runtime Preflight** pada isolated Apps Script project.
- Persetujuan ini tidak meluas ke Phase 3 (pembuatan disposable sink), Phase 4 (ledger benchmark), Phase 5 (short-lock probes), Phase 6 (summary), ataupun akses production/backup.

### Konfirmasi UI Phase 1
- Operator menunjukkan Apps Script Project Settings untuk project isolated yang benar; Script ID pada layar cocok dengan `1LUz0g6rrtRZYE5ILCuaJU1urwSTZ8w8GMNNpU-S7kmxa0Bs15VLIdAFC`.
- GCP project ditampilkan sebagai `Default`.
- Editor Apps Script menampilkan layanan `Sheets` pada bagian Services.
- Ini mengonfirmasi bahwa Advanced Sheets service terdaftar/terlihat di editor project. Ini **belum membuktikan** pemanggilan `Sheets.Spreadsheets.Values.append` berhasil dari runtime; itu harus diperiksa pada Phase 2. Jangan lagi menyatakan layanan “disabled” berdasarkan catatan lama.

### Pemeriksaan source dan gap yang ditemukan
- Runbook sebelumnya menyebut Phase 2 read-only preflight, tetapi source `MantulRestoreAuditStage4CandidateA2aBenchmark.gs` belum memiliki entrypoint khusus yang aman untuk menjalankan seluruh checklist Phase 2.
- Source memiliki helper budget/property dan runtime guard yang digunakan oleh jalur bootstrap/benchmark; helper tersebut tidak boleh dipanggil secara terpisah jika dapat mengklaim state atau membuka sink.
- Fungsi bootstrap `createMantulRestoreAuditCandidateA2aSinkStage4()` bukan preflight: ia mengklaim bootstrap state dan membuat spreadsheet baru. DILARANG digunakan pada Phase 2.
- Fungsi runner, prepare, ARM, holder, probe, dan summary juga bukan preflight dan tidak boleh dijalankan.
- Tidak ada koneksi tool eksekusi Apps Script langsung yang tersedia bagi assistant pada sesi ini. Karena itu assistant belum menjalankan runtime read-only preflight dan tidak boleh mengklaim Phase 2 lulus.

### Status aktual
- Phase 0: PASS (source identity/configuration audit terdahulu).
- Phase 1: PASS untuk manifest Advanced Sheets v4, isolated source push workflow #342 / run `47776792154` SUCCESS, serta UI memperlihatkan GCP `Default` dan layanan `Sheets` terdaftar.
- Phase 2: APPROVED, tetapi **BLOCKED / NOT EXECUTED** sampai ada entrypoint preflight khusus yang direview, dipush ke isolated project, lalu dijalankan oleh operator.
- Phase 3–6: BLOCKED; tidak ada izin baru.
- Candidate A2a fake-only contract: 123/123 PASS pada 7 Desember 2026 pukul 14:54:07 WIB. Tidak perlu diulang tanpa alasan teknis konkret.
- Candidate A2a real runtime/API/performance: NOT TESTED. Stage 3 dan Candidate A: PERFORMANCE FAIL / STOP. Production restore: NOT READY.

### Batas keselamatan yang tetap berlaku
- Preflight Phase 2 harus read-only: hanya memeriksa Script ID, status/keberadaan marker A2a yang ditentukan, ukuran property store dan batas anggaran, serta ketersediaan Advanced Sheets method. Nilai property yang tidak perlu/rahasia tidak boleh dicetak.
- Tidak boleh menulis/menghapus/mengubah Script Properties; membuat/membuka spreadsheet; membuat sink; menulis baris; memanggil append; mengambil lock untuk benchmark; membuat trigger; atau mengubah Gate/cache/FACT/RAW/INDEX.
- Jika project ID salah, marker tak terduga sudah ada, property budget gagal, atau Sheets method tidak tersedia, hasil harus STOP/manual review. Jangan clear/reset marker dan jangan rerun fungsi yang hasilnya ambigu.
- Production spreadsheet dan backup tetap denylist; jangan diakses. Tidak ada deployment; user melakukan deployment sendiri. Jangan gunakan Manage deployments.
- Tidak ada exactly-once guarantee. UserLock hanya same-user coordination, fingerprint bukan autentikasi, audit ledger bukan immutable/tamper-proof, external spreadsheet edits dapat bypass Gate, tidak ada automatic lease cleanup/expiry atau automatic Gate opening.

### Next action tunggal
Siapkan **satu entrypoint read-only preflight khusus Phase 2** pada branch yang sama, lakukan review statis untuk memastikan tidak ada operasi tulis/side effect, update runbook, handoff, dan jurnal, lalu isolated source push. Setelah workflow SUCCESS, minta operator menjalankan hanya entrypoint preflight tersebut dan mengirim log. Jangan menjalankan Phase 3 atau tahap berikutnya tanpa approval terpisah.


## 7 Desember 2026 — Phase 2 read-only preflight entrypoint ditambahkan

- Documentation closeout workflow sebelumnya #349/#350/#351: SUCCESS.
- Source entrypoint baru: `preflightMantulRestoreAuditCandidateA2aStage4()` pada `MantulRestoreAuditStage4CandidateA2aBenchmark.gs`.
- Source commit awal `8b2610d79ad19d9270d2dafe623634951702e244`, kemudian fail-closed hardening commit `1ff18848f5e89054dde52d16538cc3ddd0612d00`.
- Fungsi hanya membaca Script ID, Script Properties snapshot/budget, marker A2a, dan mengecek keberadaan method Advanced Sheets append. Tidak memanggil append, tidak membuka/membuat spreadsheet, tidak menulis/menghapus property, tidak mengambil lock, tidak membuat trigger, dan tidak menyentuh production/backup.
- Fungsi mengembalikan manual review bila budget gagal, method tidak tersedia, atau ada marker A2a sebelumnya (sink/state/bootstrap/attempt/probes/holder/index/raw/probe attempt). Tidak menghapus atau memperbaiki marker.
- Perlu static review akhir dan isolated source-push workflow SUCCESS sebelum operator diminta menjalankan fungsi ini.
- Operator hanya menjalankan `preflightMantulRestoreAuditCandidateA2aStage4()`; jangan menjalankan fungsi lain. Phase 2 runtime tetap NOT EXECUTED sampai log diterima dan dinilai.


## 7 Desember 2026 — Koreksi output log Phase 2 preflight

- Operator menjalankan `preflightMantulRestoreAuditCandidateA2aStage4()`; Apps Script hanya menampilkan “Eksekusi selesai” tanpa objek hasil. Ini bukan PASS maupun FAIL: Apps Script tidak otomatis mencetak nilai `return`.
- Ditambahkan wrapper `runMantulRestoreAuditCandidateA2aReadOnlyPreflightAndLogStage4()` pada source yang sama. Wrapper memanggil preflight read-only yang sama dan mencetak objek hasil via `console.log(JSON.stringify(result))`; tidak melakukan operasi tambahan selain logging.
- Source commit `8f0f949bcf8b42cc601470140414d6c187fa74ef`; isolated source-push workflow #357 / run `47780777978` SUCCESS, termasuk langkah `clasp push --force` ke project isolated.
- Phase 2 tetap **MENUNGGU HASIL PREFLIGHT YANG DAPAT DIBACA**. Hasil “Eksekusi selesai” sebelumnya tidak boleh dianggap lulus.
- Operator berikutnya cukup menjalankan satu fungsi: `runMantulRestoreAuditCandidateA2aReadOnlyPreflightAndLogStage4()`, lalu mengirim baris log yang diawali `MANTUL RESTORE AUDIT CANDIDATE A2a PHASE 2 PREFLIGHT:`. Jangan menjalankan bootstrap, runner, ARM/holder/probe, atau summary.
- Wrapper tetap dalam batas approval Phase 2 read-only. Tidak ada perubahan/akses production, backup, FACT/RAW/INDEX, Gate, cache, restore writer, trigger, atau deployment. Phase 3–6 tetap memerlukan approval terpisah.


## 7 Desember 2026 — Phase 2 READ-ONLY PREFLIGHT PASS (hasil operator)

### Hasil runtime aktual
- Operator menjalankan `runMantulRestoreAuditCandidateA2aReadOnlyPreflightAndLogStage4()` pada isolated Apps Script project dan mengirim log pukul 15.44.34.
- Output: `ok:true`, `testOnly:true`, `phase:PHASE2_READ_ONLY_PREFLIGHT`, `status:PREFLIGHT_READ_ONLY_PASS`, `projectMatches:true`, `scriptPropertiesReadable:true`.
- Property budget PASS: current 1,423 bytes; planned additional 276,575; projected 277,998; operational budget 358,400; store limit 512,000; reserve 16,384; invalidValueCount 0; reason `WITHIN_BUDGET`.
- Seluruh marker A2a yang diperiksa false; raw tuple count 0; probe attempt count 0; tidak ada state/bootstrap/sink terdahulu.
- `advancedSheetsAppendMethodAvailable:true`; method hanya diperiksa keberadaannya. `appendInvoked:false`.
- Safety flags: `spreadsheetAccess:false`, `spreadsheetCreated:false`, `propertiesWritten:false`, `propertiesDeleted:false`, `lockAccess:false`, `productionAccess:false`, `backupAccess:false`, `readOnly:true`; elapsed 112 ms.

### Kesimpulan
- Phase 2 — **PASS** untuk read-only runtime preflight pada project isolated.
- Ini hanya membuktikan project identity, property readability/budget, tidak adanya marker A2a, dan method Advanced Sheets tersedia sebagai fungsi. Ini **BUKAN** bukti append API berhasil, API authorization, real spreadsheet operation, concurrency, atau performance.
- Phase 3–6 tetap belum disetujui. Sink belum dibuat. Candidate A2a real benchmark/performance belum diuji. Production restore tetap NOT READY.

### Next action tunggal
- Minta persetujuan eksplisit terpisah sebelum Phase 3. Jika disetujui, ruang lingkup harus dibatasi ke bootstrap sink uji baru pada project isolated, dengan pemeriksaan target/denylist dan header saja sesuai runbook; tidak ada benchmark/append/probe/summary dan tidak ada production/backup. Jangan menjalankan fungsi bootstrap sebelum approval Phase 3 diterima.
- Tidak ada deployment; user tetap mengelola deployment sendiri.


## 7 Desember 2026 — Persetujuan Phase 3 disposable sink

- Operator memberi persetujuan eksplisit **Phase 3 saja**: membuat satu disposable sink pada Apps Script project isolated yang dipin.
- Phase 2 read-only runtime preflight tetap PASS sesuai log operator pukul 15.44.34: project cocok, Script Properties terbaca, budget lolos (projected 277,998 bytes), seluruh marker A2a belum ada, Advanced Sheets append method tersedia tetapi tidak dipanggil.
- Branch head sebelum checkpoint ini: `3339b96e8502e485b6839adb7fa5b4cd8d4818cc`; isolated source-push workflow #363 / run `47783321282` SUCCESS.
- Static review bootstrap: `createMantulRestoreAuditCandidateA2aSinkStage4()` memeriksa Script ID, property budget, klaim bootstrap one-shot di bawah ScriptLock, menolak marker yang sudah ada, membuat workbook baru, menyiapkan satu tab `AUDIT_EVENTS`, menulis tujuh header A:G, flush/verifikasi row 1 dan column 7, menolak ID denylist, lalu menyimpan dan readback sink ID serta status `READY`.
- Entry point ini **benar-benar membuat spreadsheet dan menulis Script Properties**; bukan dry-run. Pembuatan sink telah disetujui hanya untuk project isolated.
- Operator berikutnya jalankan **hanya** `createMantulRestoreAuditCandidateA2aSinkStage4()` pada project ID `1LUz0g6rrtRZYE5ILCuaJU1urwSTZ8w8GMNNpU-S7kmxa0Bs15VLIdAFC`, lalu kirim log lengkap yang memuat `MANTUL RESTORE AUDIT STAGE 4 CANDIDATE A2a SINK:`.
- Acceptance: `ok:true`, `A2A_SINK_READY`, spreadsheet ID non-denylist, satu tab `AUDIT_EVENTS`, header persis tujuh kolom A:G, lastRow 1, lastColumn 7, sink ID property readback, bootstrap `READY`.
- Jika throw/timeout/hasil ambigu atau tidak lengkap: STOP. Jangan rerun, clear/reset properties, delete workbook, search-and-pin orphan, atau melanjutkan benchmark.
- Phase 4 benchmark, Phase 5 ARM/holder/probes, Phase 6 summary, production/backup/FACT/RAW/INDEX, Gate, restore writer, trigger, cache, dan deployment **tetap tidak disetujui**. Production restore tetap NOT READY.
- Belum ada sink yang dibuat pada checkpoint ini; menunggu operator menjalankan satu fungsi yang disetujui.


## 7 Desember 2026 — Phase 3 disposable sink runtime PASS

- Operator mengirim log pukul **15:55:21 WIB** dari `createMantulRestoreAuditCandidateA2aSinkStage4()`.
- Hasil: `ok:true`, `testOnly:true`, `status:A2A_SINK_READY`.
- Sink ID: `1B9BV_t0zkY5jjbxCURE_E2el0OMvDVdfcUjv1wJbgZc`.
- URL: https://docs.google.com/spreadsheets/d/1B9BV_t0zkY5jjbxCURE_E2el0OMvDVdfcUjv1wJbgZc/edit
- Tab: satu `AUDIT_EVENTS`; tujuh header A:G persis sesuai kontrak; `initialDataRows:0`; `onlyColumns:"A:G"`.
- Flag output untuk production, backup, Gate, FACT, restore writer, trigger, deployment, production mutation semuanya `false`.
- Source entrypoint memverifikasi satu tab, lastRow 1 / lastColumn 7, ID tidak masuk denylist, sink ID Script Property readback, dan bootstrap state `READY` readback sebelum mengembalikan `A2A_SINK_READY`. Nilai readback internal tersebut tidak dicetak terpisah pada JSON, tetapi merupakan guard yang wajib dilewati sebelum status sukses.
- **Phase 3 PASS.** Sink header-only sudah ada; jangan rerun bootstrap, menghapus/clear sink, atau mengubah propertinya.
- Phase 4 benchmark/seed/append belum dijalankan dan belum disetujui. Phase 5/6 dan semua akses production/backup/FACT/RAW/INDEX, Gate, restore writer, trigger, cache, deployment tetap dilarang. Production restore tetap **NOT READY**.
- Langkah berikutnya hanya setelah persetujuan eksplisit terpisah: review dan otorisasi Phase 4 benchmark pada sink ID di atas. Belum ada tindakan Phase 4.


## 7 Desember 2026 — Approval Phase 4 Candidate A2a one-shot ledger benchmark

- Operator menyetujui **Phase 4 saja** untuk sink disposable ID `1B9BV_t0zkY5jjbxCURE_E2el0OMvDVdfcUjv1wJbgZc` pada Apps Script project isolated yang dipin.
- Satu-satunya entrypoint yang disetujui: `runMantulRestoreAuditCandidateA2aPerformanceStage4()`, dijalankan satu kali setelah workflow dokumentasi/source-push pada checkpoint ini SUCCESS.
- Static review: runner mengunci state one-shot, mensyaratkan bootstrap `READY` dan sink header-only A:G, seed baseline kumulatif 0/100/500/1.000/5.000, lalu menjalankan hingga 20 append trial per baseline (maksimum 100 append). Total penambahan maksimum 5.100 synthetic rows: 5.000 baseline + 100 event terukur.
- Setiap trial menyimpan dan readback dispatch marker sebelum append, lalu menyimpan/readback raw tuple setelah respons. Pemeriksaan meliputi respons API, tipe metrik, timing identity, lock release, row boundary, dan side columns.
- Gate: lock-hold p95 <= 1.000 ms dan maksimum per trial <= 2.000 ms. Setiap kegagalan/ambiguitas/timeout/mismatch/lock-release issue bersifat STOP terminal. Tidak boleh retry, clear, reseed, reuse, atau rerun.
- Runtime write yang diizinkan hanya Script Properties benchmark A2a dan sink disposable tersebut. Tidak ada source runtime yang perlu diubah pada checkpoint ini; hanya dokumentasi/handoff/jurnal yang dicatat.
- Setelah semua workflow SUCCESS, operator menjalankan **hanya** fungsi di atas pada project isolated yang benar dan mengirim log lengkap prefix `MANTUL RESTORE AUDIT STAGE 4 CANDIDATE A2a PERFORMANCE:`.
- Jika throw, timeout, output tidak lengkap/ambigu, atau hard termination: STOP dan simpan bukti; jangan rerun atau memperbaiki state manual.
- Phase 5 ARM/holder/probes dan Phase 6 summary tetap **BELUM DISETUJUI**. Production, backup, FACT/RAW/INDEX, Gate, restore writer, trigger, cache, deployment tetap di luar scope. Production restore tetap NOT READY; tidak ada klaim exactly-once.
- Status checkpoint: Phase 4 **DISETUJUI, BELUM DIEKSEKUSI**. Sink belum diubah oleh benchmark.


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

## 7 Desember 2026 — Static review v2 EVENT_ID index + fake contract

### Keputusan desain
- Satu desain yang diteruskan: fixed-slot open-addressed `EVENT_ID_INDEX` di spreadsheet yang sama dengan canonical `AUDIT_EVENTS`.
- EVENT_ID MRA1 sudah mengandung SHA-256 identity digest. Home slot diturunkan dari 32 bit pertama dengan algoritma versi tetap; collision memakai linear probing + wraparound + batas probe. Identitas selalu dibandingkan memakai full EVENT_ID, bukan hash prefix.
- Index menyimpan marker, full EVENT_ID, payload digest, nomor baris ledger, dan schema version. Index hanya locator; canonical envelope pada ledger tetap authoritative.
- Lock mencakup bounded index read, alokasi row ledger, pemeriksaan target kosong, batch dispatch, dan exact pair readback. Ledger/index grid harus dipreallocate; append tidak boleh insert/resize/rebuild.
- Dua `UpdateCells` request (ledger row + index slot) dikirim dalam satu `spreadsheets.batchUpdate`. Dokumentasi resmi Google mengonfirmasi batch diterapkan atomik sebagai satu batch, tetapi bukan compare-and-swap, unique constraint, global lock, atau exactly-once. Perubahan kolaborator/external writer tetap dapat memengaruhi state; external write freeze wajib.
- Existing non-empty ledger memerlukan backfill/migration terpisah dan diverifikasi penuh sebelum index diaktifkan. Tidak boleh mengaktifkan index kosong di atas ledger existing.
- Ambiguous dispatch: no auto retry. Pair exact setelah reconciliation = `COMMITTED_UNACKNOWLEDGED`; kedua sisi tidak terlihat tetap `OUTCOME_UNKNOWN`; hanya satu sisi/mismatch = integrity failure.

### Source-only artifact
- Added `MantulAuditEventIdIndexDesignContract.gs`, pure in-memory fake contract, **24 assertions**.
- Added/updated `MANTUL_AUDIT_IDEMPOTENCY_INDEX_DESIGN.md` static review v2.
- Exact committed fake source telah dijalankan di isolated JavaScript harness: **24/24 PASS**. Ini bukan Apps Script runtime test. Setelah source/docs workflows dan isolated source push SUCCESS, operator hanya boleh menjalankan fungsi fake-only `testMantulAuditEventIdIndexDesignContractStage1()` untuk memastikan kompatibilitas Apps Script V8; tidak ada sink/spreadsheet/runtime adapter yang disentuh oleh fungsi tersebut.
- Final fake source commit: `a1ba5c7f71652e1fcfa58f161802b761bff5b955`.
- Hasil fake suite, jika lulus, bukan bukti real Sheets API atomicity, real ScriptLock concurrency, atau performance.

### Batas yang tetap berlaku
- Tidak ada runtime adapter implementation atau production code change.
- Jangan sentuh atau gunakan ulang Candidate A2a Phase 4 sink/evidence.
- Phase 5/6 tetap NOT AUTHORIZED; Phase 5 blocked oleh Phase 4 FAIL_STOP.
- Tidak ada sink baru, spreadsheet, Script Properties, trigger, Gate, restore writer, production/backup/FACT/RAW/INDEX, cache, atau deployment yang diakses/diubah.
- Production restore tetap **NOT READY**; tidak ada exactly-once claim.

### Next action tunggal
Tunggu source/docs workflows dan step `Push source to isolated test Apps Script project` selesai SUCCESS. Setelah itu jalankan hanya fake-only contract test di atas dan kirim log lengkap. Jangan jalankan entrypoint runtime lainnya.


### Hasil Apps Script V8 — 7 Desember 2026, 16:33 WIB
- Operator menjalankan hanya `testMantulAuditEventIdIndexDesignContractStage1()`.
- Log lengkap: `ok:true`, `testOnly:true`, phase `EVENT_ID_INDEX_DESIGN_FAKE_CONTRACT`, `tests:24`, `failures:[]`.
- Seluruh safety flags false: spreadsheetAccess, advancedSheetsAccess, scriptPropertiesAccess, realLockAccess, sinkCreated, productionAccess, backupAccess, gateAccess, factAccess, restoreWriterAccess, triggerAccess, deployment, productionMutation, exactlyOnceClaimed.
- **Apps Script V8 fake contract PASS 24/24.** Ini memastikan fungsi fake-only berjalan di runtime Apps Script, bukan integrasi Google Sheets API, bukan concurrency ScriptLock, dan bukan benchmark.
- Dua validasi pure-contract sekarang lulus: isolated JavaScript harness 24/24 dan Apps Script V8 24/24.

### Status dan langkah berikutnya
- Static design review + fake contract validation selesai. Belum ada runtime adapter implementation.
- Langkah berikutnya: source-only acceptance review untuk implementasi (canonical Stage2 envelope mapping, index capacity/probe sizing, fixed grid provisioning, migration/backfill, batch request/readback contract, ambiguity/recovery behavior, external-writer controls). Setelah itu presentasikan design gate untuk persetujuan user.
- Tidak ada sink baru atau runtime test yang diotorisasi. Phase 5/6 tetap NOT AUTHORIZED; Phase 5 blocked oleh Phase 4 FAIL_STOP. Production restore tetap NOT READY.


### Acceptance review setelah Apps Script PASS
- Source Stage 2 diperiksa: event authoritative berisi `event.envelope`, `payloadCanonical`, dan `envelopeCanonical`. Implementasi index wajib memakai validator Stage 2 existing, bukan membuat canonicalization/identity baru.
- Mapping ledger 7 kolom dan index 5 kolom dicatat eksplisit di `MANTUL_AUDIT_IDEMPOTENCY_INDEX_DESIGN.md`.
- Capacity tidak ditebak. Candidate sizing awal: C >= nextPowerOfTwo(2*N), L >= N, max probe 64; minimal cell tambahan sekitar 5*C + 7*L, harus dihitung terhadap sisa cell budget seluruh workbook.
- Dua blocker sebelum implementasi: (1) owner menetapkan expected event volume N/planning horizon dan menyetujui C/L/cell budget; (2) status ledger target dipastikan empty atau membutuhkan migration/backfill terverifikasi. Jika belum diketahui, jangan provision index.
- Design gate sekarang: cukup matang untuk implementation-planning review, tetapi **belum siap runtime implementation / sink provisioning**.
- Hasil Apps Script V8 24/24 PASS telah diterima pada 16:33. Workflow dokumentasi pasca-hasil masih harus diverifikasi selesai, termasuk isolated source push.


## 7 Desember 2026 — Provisional EVENT_ID index sizing envelope

- User agreed to continue using the earlier journal/handoff evidence rather than guess a technical capacity independently.
- Phase 4 evidence provides a tested ledger baseline of 5,000; the 5,020 rows in Candidate A2a are synthetic benchmark rows, not production audit volume.
- Recorded N=5,000 as a **provisional planning envelope only**. Applying the existing formula gives L=5,000 ledger data rows, C=16,384 index slots, maximum probe=64.
- Grid estimate including one header row per tab: ledger 7*(5,000+1)=35,007 cells; index 5*(16,384+1)=81,925 cells; combined 116,932 allocated cells before additional reserve and other workbook tabs. Earlier 116,920 shorthand excluded headers.
- At N=5,000, index load factor is approximately 30.5%. This does not guarantee success within 64 probes; exhaustion remains fail-closed.
- Candidate A2a Phase 4 sink (5,020 synthetic rows) remains immutable and cannot be reused. Any future disposable runtime-test sink must be new, empty, and separately approved.
- Actual long-lived audit-ledger target state remains UNKNOWN / NOT VERIFIED; do not infer empty from a disposable sink. Non-empty target requires separately approved verified migration/backfill.
- Workbook-wide remaining grid-cell budget has not been inspected and must be verified read-only before provisioning.
- Source-only documentation update only; no runtime code, spreadsheet, sink, properties, lock, trigger, Gate, restore writer, production/backup/FACT, or deployment accessed or changed.
- Current decision: provisional planning dimensions recorded; implementation and sink provisioning NOT AUTHORIZED; production restore NOT READY.


## 7 Desember 2026 — Additional static review: bounded index-read completeness

- Static comparison found an acceptance gap in the pure fake lookup helper: it accepts a capacity-sized in-memory array and treats an undefined slot as empty. It does not prove that all positions in the runtime's bounded (maximum 64-slot) probe window were actually read.
- This is not a production defect finding; no runtime adapter exists. It means the fake contract does not yet enforce the design's bounded-read completeness.
- Before adapter implementation, define an explicit probe snapshot with exact expected indices and one verified value per index; reject missing, duplicate, reordered, out-of-window, and malformed entries. Preserve logical order across wraparound's two ranges.
- Extend fake-only contract coverage and run local pure-JS validation before reconsidering implementation. No Apps Script runtime test is authorized by this finding.
- Capacity planning remains provisional: N=5,000, L=5,000, C=16,384, max probe 64; 116,932 minimum allocated grid cells including header rows. Actual long-lived target ledger state and workbook-wide remaining cell budget remain unverified.
- No runtime source, spreadsheet, sink, Properties, lock, trigger, Gate, restore writer, production/backup/FACT, or deployment changed.
- Runtime implementation and new sink provisioning NOT AUTHORIZED; production restore NOT READY.


## 7 Desember 2026 — Bounded probe snapshot contract hardened (source-only)

- Implemented an explicit snapshot shape: `{capacity, homeIndex, maxProbe, probes:[{index, slot}]}`, with probes in logical order from the event's home index.
- Snapshot construction rejects a missing source index or undefined value. Only explicit `null` represents a successfully read empty cell.
- Inspection verifies capacity, home index, probe bound, exact probe count, ordered expected indices, and presence of each slot property. Duplicate, reordered, out-of-window, missing, or undefined entries fail closed; wraparound remains in logical probe order.
- Fake contract now passes 32 assertions, including incomplete source reads, missing/undefined values, duplicate/reordered/out-of-window indices, wraparound, and explicit-null empty semantics.
- Isolated JavaScript validation result: `ok:true`, `tests:32`, `failures:[]`. This is a pure in-memory source test only; it does not prove real Sheets range reads, API atomicity, Apps Script ScriptLock concurrency, or performance.
- No Apps Script fake test was run. No spreadsheet/sink, Script Properties, real lock, trigger, Gate, restore writer, production/backup/FACT, or deployment was accessed or changed.
- The bounded-read fake-contract gap is CLOSED for the current design contract. Runtime adapter remains NOT IMPLEMENTED / NOT AUTHORIZED; new sink provisioning remains NOT AUTHORIZED; production restore remains NOT READY.
