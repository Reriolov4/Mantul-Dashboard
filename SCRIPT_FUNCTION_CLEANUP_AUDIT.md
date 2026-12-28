# Update 28 December 2026 — scope reset and Page 4 retirement

This update supersedes the earlier cleanup status below.

- The production dashboard scope is now **Page 1, Page 2, and Page 3 only**. Page 4 UI, browser scripts, services, stock/EPM pricing services, gate read actions, API payload, Page 4-only audits/tests, and CSS selectors have been removed.
- The Drive source importer family and importer-only tests/docs have been retired. The standard monthly upload endpoints used by the existing Page 1 workflow remain active.
- `RAW_DATA_SALES` remains the canonical source. Preserve `P1_FACT`, `P2_EVENT_INDEX`, `P2_OUTLET_FACT`, and `P34_EVENT_FACT`.
- `P34_EVENT_FACT` is shared by Page 2 (customer CARTON trend) and Page 3 (outlet analysis); it is not a Page 4-only sheet.
- `SKU_SHEET_NAME`, `SKU_HEADERS`, and the unused `IMPORT_LOG_SHEET_NAME` constant were removed from active configuration.
- `auditMantulRetiredArtifactsReadOnly()` inventories Page 4/Drive-import sheets and review-only legacy sheets. `cleanupMantulRetiredArtifacts()` is guarded by `MAINTENANCE_READY`, zero leases/sessions, no begin failure, and no legacy import token. It preserves RAW/P1/P2/P34 facts.
- Review-only sheets: `DATA_SALES` remains a fallback in the Page 1 data service; `SKU`, `MAPPING TEAM`, and `IMPORT_LOG` are not automatically deleted.
- Actions run #1795 succeeded for commit `cf138e13f94c259e979d70ed42e0ca0f7f2c7bdc`: Apps Script syntax, embedded browser-JavaScript syntax for Pages 1–3, three-page architecture contract, and `clasp push --force` all passed.
- This source push is not a new Web App deployment. PR #1 remains open and must not be merged until its divergent history with legacy `main` is reconciled.

---

# Update 14 December 2026 — cleanup execution status

This update supersedes the 1 December status below.

- Commit `5a4b3a604f745fd069095eee5ef0945122115b72` removed the unused Fact Compaction/restore test modules, SortBenchmark, and selected legacy functions.
- Static reference scan after cleanup found no remaining references to the removed full-index builders `buildMantulReadIndex` / `refreshMantulReadIndexIncremental_`, obsolete bootstrap helper `mantulBootstrapRequired_`, old full-workbook import endpoints `beginSalesImport` / `appendSalesImportChunk` / `finishSalesImport`, or one-shot/incremental P34 builders `buildPage34EventFact` / `refreshPage34EventFactIncremental_`.
- Active monthly paths remain: `refreshMantulReadIndexMonthly_`, `refreshPage2OutletFactMonthly_`, `refreshPage34EventFactMonthly_`, and `refreshMantulDashboard()`.
- Active controlled monthly import endpoints remain: `beginMonthlyDataImport`, `appendMonthlyDataImportChunk`, `finishMonthlyDataImport`, `abortMonthlyDataImport`. These are the rollback-capable RAW/P1 publish pipeline used by the Drive importer.
- `MaintenanceGateAdapter.gs` and `MaintenanceGateCore.gs` remain deployed dependencies: read, import-begin, continuation, and refresh wrappers call their gate helpers. They are not dead files merely because restore/compaction V-Series work is parked.
- Historical status on 14 December: Page 2/3/4 services and their browser endpoints were active. This statement is superseded by the 28 December scope reset above; Page 4 is now retired.
- Historical status on 14 December: the Drive importer source contract suite passed 240 tests and the source was synchronized to Apps Script. The importer has since been removed from the active branch; this historical test result is not a current validation.

**Decision:** keep V-Series restore/compaction work parked. Do not resume deleting gate dependencies as part of the November import task. Any further cleanup must be based on a fresh reference scan and must not remove the monthly import/refresh pipeline.

---

# Audit Fungsi Apps Script Mantul — 1 Desember 2026

Status: **static review only** terhadap branch `perf/page2-single-pass`. Tidak ada fungsi production yang dihapus atau diubah dalam audit ini. Tujuannya menghindari penghapusan fungsi yang masih dipakai oleh trigger, UI, atau pemilik Apps Script.

## 1. Jalur aktif yang harus dipertahankan

- `doGet`, `include`: entry point Web App dan template.
- `getDatabase_`, `getDashboardData`, cache/revision helpers: pembacaan dashboard dan Page 1.
- `refreshMantulDashboard`, `refreshMantulReadIndexMonthly_`, `refreshPage2OutletFactMonthly_`, `refreshPage34EventFactMonthly_`, `mantulPublishMonthlyFact_`: refresh partisi bulanan aktif.
- Seluruh helper bootstrap `mantulBootstrap*`, `mantulStartOrResumeBootstrap_`, `mantulContinueDashboardBuild_`, `mantulContinueDashboardBuild`, `rebuildMantulAllIndexesVerified`, `getMantulDashboardBuildStatus`: pipeline rebuild terverifikasi dan resumable. Jangan dibersihkan.
- `beginMonthlyDataImport`, `appendMonthlyDataImportChunk`, `finishMonthlyDataImport`, `abortMonthlyDataImport` beserta helper `monthlyImport*`: importer workbook standar bulanan yang masih ada di runtime. Ini bukan parser untuk file mentah 30 Nov.
- `page2*`, `getPage2*`, `page34*`, `getPage3*`, `page4*`, `getPage4*`: layanan data yang dipanggil UI; pertahankan sampai call graph browser diverifikasi.

## 2. Kandidat legacy yang tidak ditemukan pemanggil di file repo

| Kandidat | Temuan statis | Rekomendasi |
|---|---|---|
| `beginSalesImport`, `appendSalesImportChunk`, `finishSalesImport` | Tidak ditemukan pemanggil dalam file repo; jalur import lama full replacement | Kandidat hapus setelah memastikan tidak ada klien eksternal yang memanggil endpoint ini |
| `normalizeImportRow_`, `normalizeRawImportRow_`, `nullableNumber_` | Hanya terkait importer lama | Hapus bersama importer lama jika sudah disetujui |
| `assertImportSession_`, `clearImportSession_`, `cleanupOldBackups_` | Hanya terkait importer lama | Hapus bersama importer lama; jangan hapus helper yang juga dipakai importer bulanan |
| `refreshMantulReadIndexIncremental_` | Tidak ditemukan pemanggil repo; jalur append-only lama | Kandidat hapus setelah memastikan tidak ada pemanggil eksternal |
| `buildMantulReadIndex` | Hanya dipanggil oleh fungsi incremental lama; full one-shot build | Kandidat hapus/nonaktifkan agar tidak dijalankan manual dan timeout |
| `refreshPage2OutletFactIncremental_` | Tidak ditemukan pemanggil repo | Kandidat hapus setelah validasi bahwa jalur monthly/bootstrap sudah final |
| `refreshPage34EventFactIncremental_` | Tidak ditemukan pemanggil repo | Kandidat hapus setelah validasi bahwa jalur monthly/bootstrap sudah final |
| `page2GetMeta` | Tidak ditemukan pemanggil pada UI/repo | Kandidat hapus jika tidak ada integrasi eksternal |
| `testPage2CustomerNameCounts` | Diagnostik menghitung AO berdasarkan CUSTOMER_NAME, bertentangan dengan definisi AO terkini berbasis CUSTOMER_CODE | Hapus atau ganti agar tidak menyesatkan |

## 3. Fungsi diagnostik manual — bukan dead code

Fungsi berikut tidak dipanggil otomatis oleh UI, tetapi sengaja dapat dijalankan manual untuk audit. Jangan hapus hanya karena jumlah referensinya satu:

- `auditMantulDashboardSync`
- `auditMantulRawIndexParity` (ingat: membandingkan posisi baris, bukan key transaksi)
- `validateMantulDashboardSources`
- `testPage2SourceSchema`
- `testPage2FullDiagnostics`
- `testMantulDatabaseConnection`
- `auditPage4SourceIntegrity`

## 4. Fungsi rebuild manual yang perlu diputuskan

- `buildPage2OutletFact` dan `buildPage34EventFact` adalah full one-shot builder lama.
- Bootstrap terverifikasi sekarang menjadi jalur full rebuild yang direkomendasikan.
- Jangan menghapus builder lama sebelum bootstrap berhasil end-to-end dan fallback/rollback telah diuji. Setelah itu, pilih: hapus, atau pertahankan sebagai recovery tool yang diberi nama/komentar legacy dan tidak dipakai dalam runbook rutin.

## 5. Urutan pembersihan aman

1. Selesaikan diagnosis checkpoint bootstrap yang timeout; jangan mengubah kode bootstrap saat checkpoint masih perlu dipulihkan.
2. Pastikan importer baru yang source-aware sudah tersedia dan diuji; setelah itu baru hapus importer lama yang tidak dipanggil UI.
3. Hapus kelompok fungsi legacy dalam satu commit terpisah; jalankan static reference scan dan uji Apps Script compile/push.
4. Pertahankan diagnostik manual yang berguna; hapus hanya diagnostik yang definisinya sudah kedaluwarsa.
5. Jalankan Actions push, lalu verifikasi source pada Apps Script project. Deployment Web App tetap dikelola terpisah melalui Manage deployments.

**Catatan penting:** hitungan referensi statis tidak membuktikan fungsi tidak pernah dipanggil dari luar repo atau secara manual. Karena itu rekomendasi di tabel adalah kandidat, bukan izin penghapusan otomatis.
