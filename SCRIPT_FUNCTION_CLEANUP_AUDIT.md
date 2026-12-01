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
