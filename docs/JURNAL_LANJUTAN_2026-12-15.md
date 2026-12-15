# JURNAL LANJUTAN — MANTUL DASHBOARD
Tanggal: 15 Desember 2026
Branch: `perf/page2-single-pass`
Repository: https://github.com/Reriolov4/Mantul-Dashboard

## 15 Desember 2026 — Rebuild turunan selesai, post-audit belum selesai

### Fakta dari log Apps Script owner
Audit recovery read-only pukul 16:47:58:
- Classification IDLE; checkpoint tidak ada; build session MISSING.
- Maintenance gate MAINTENANCE_READY; 0 active leases; 0 active import sessions.
- 0 visible bootstrap triggers.
- Semua staging/pack sheets tidak ada; stagingConsistent=true; diagnosticErrors=[].

Audit metadata bootstrap pukul 16:48:42:
- RAW_DATA_SALES lastRow 134,970 (134,969 data).
- P2_EVENT_INDEX lastRow 134,970 (134,969 data).
- P2_OUTLET_FACT lastRow 94,223 (94,222 data).
- P34_EVENT_FACT lastRow 129,298 (129,297 data).
- Script Properties readIndexStatus/page2FactStatus/page34FactStatus semuanya COMPLETE.
- Checkpoint null; trigger kosong; staging/pack sheets tidak ada.
- lastError menyimpan timeout Spreadsheet service dari inisialisasi P34 sebelumnya. Ini pesan historis; status COMPLETE dan cleanup bersih menunjukkan bootstrap berakhir. Namun rekonsiliasi konten pasca-build tetap wajib.

### Audit yang masih harus diminta dari owner
- `auditMantulRawIndexParity()`
- `auditMantulDashboardSyncCompact()`
- `auditMantulFactGrainReadOnly()`
- `auditPage4SourceIntegrity()`

Tidak ada fungsi live yang dijalankan oleh asisten. Pengguna yang menjalankan fungsi di Apps Script.

## 15 Desember 2026 — Audit repo dan workflow clasp

### Dokumen/kode yang dibaca
- `docs/MANTUL_HANDOFF_TERBARU.md`
- `docs/JURNAL_PEKERJAAN.md`
- `MONTHLY_IMPORT_GUIDE.md`
- `MANTUL_DRIVE_SOURCE_IMPORTER_HANDOFF.md`
- `MANTUL_DRIVE_SOURCE_IMPORTER_JOURNAL.md`
- `AUDIT_DATABASE_RECONCILIATION_2026-12-01.md`
- `AUDIT_PAGE3_PAGE4_FOUNDATION.md`
- `DriveSourceImporter.gs`, `DriveSourceImporterSales.gs`, `DriveSourceImporterStock.gs`, `DriveSourceImporterRuntime.gs`, `DriveSourceImporterLedger.gs`
- `Code.gs`, `Page4Service.gs`, `Page4Scripts.html`, `Page4.html`, `Config.gs`
- `.github/workflows/deploy-apps-script.yml` dan test contract script.

### Bukti clasp sebelumnya
- Workflow run #1562 untuk Maintenance Gate commit: SUCCESS.
- Workflow run #1563 untuk handoff docs: SUCCESS.
- Workflow run #1564 untuk jurnal docs: SUCCESS.
- Pada run #1564, job `push` dan step `Push source to Apps Script` berstatus SUCCESS.
- Ini membuktikan jalur GitHub Actions + clasp tersedia dan dapat push source. Bukan Web App deployment.

## 15 Desember 2026 — Perbaikan jalur import Desember

### Temuan
- `runMantulDrivePeriodImport(year,month,mode)` sudah mendukung staging/preview periode dinamis.
- Source policy untuk 2026-DEC-DAILY adalah `EPM_DAILY + DB_DAILY + GMP_DAILY`.
- Tetapi `publishMantulDriveImportBatch(batchId)` masih menimpa parameter periode dari manifest dengan konstanta `2026-NOV`. Ini akan membuat publish Desember salah.
- Sales publisher memang mengganti snapshot penuh satu bulan pada RAW/P1 dan memanggil `refreshMantulDashboard()`; bukan general-purpose line-by-line incremental reconciliation.
- Monthly refresh di `Code.gs` punya jalur tail-partition untuk INDEX/P2/P34. Jika Desember ditambahkan sebagai bulan terbaru dan metadata pasca-build valid, ini seharusnya menghindari full rebuild seluruh 134k baris.

### Perubahan di branch
- Commit `b0d0d66dab75c49b15d9a9a52fe11e6ab6d2dcf7`: publisher memakai `batch.targetPeriod.year/month` dan pesan error/status dibuat generik.
- Commit `f5a136785346fd79f19395cadc820a6f0559cd3c`: regression test untuk kebijakan source Desember, target period dinamis, dan larangan hardcode November.
- Commit `2befd82007b84ebcb54b9c20d1979b6d92b7837f`: perbaikan regex assertion lama yang masih mengharapkan pesan error khusus November.

### Hasil workflow
- Workflow run #1565 pada commit publisher gagal di step `Test Drive source importer contracts`, karena test lama mengharapkan string error `tidak memiliki baris target 2026-NOV`, sementara pesan sudah digeneralisasi.
- Test diperbarui. Belum ada workflow hijau untuk commit test terbaru pada saat jurnal ini ditulis.
- **Jangan mengklaim patch sudah clasp-push** sampai workflow yang mengambil commit terbaru berstatus SUCCESS dan step `Push source to Apps Script` SUCCESS.

## Status Stock Page 4

- Parser keenam source stock tersedia.
- Belum ada stock staging/publisher: batch stage mengisi `stagedStockRows:0`, stock hanya muncul sebagai preview.
- Page4Service hanya membaca P34_EVENT_FACT + SKU master.
- Kolom STOCK, DOI, BDP, DOI AKHIR, SARAN PO masih placeholder kosong.
- Butuh read-only preview keenam source, validasi snapshot date/UOM/stock unit, lalu implementasi stock snapshot terpisah dan integrasi Page 4. Jangan hitung DOI/PO sebelum konversi satuan terverifikasi.

## Langkah berikutnya
1. Pastikan workflow test terbaru hijau dan clasp push sukses.
2. Jalankan empat audit read-only pasca-bootstrap yang tercantum di atas.
3. Jalankan preview sales Desember dengan `runMantulDrivePeriodImport(2026,'DEC','DAILY')`; jangan approve/publish sebelum review seluruh coverage, mismatch, blockers, dan replacement plan.
4. Jalankan preview read-only stock keenam source; catat tanggal snapshot, entity, SKU mapping, unit, good stock, BDP, closing stock.
5. Rancang/pasang stock snapshot pipeline terpisah setelah hasil preview dan satuan jelas.

## Prinsip jurnal
Pisahkan fakta, hasil test, hasil workflow, dan dugaan. Catat semua fungsi owner yang dijalankan dan hasil lognya. Jangan menyebut source sync sebagai Web App deployment atau source preview sebagai data publish.
