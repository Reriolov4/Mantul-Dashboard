## Update 14 December 2026 — Drive importer is the primary raw-source path

For final November 2026 sales from the fixed Google Drive source files, use the controlled Drive Source Importer documented in `MANTUL_DRIVE_SOURCE_IMPORTER_HANDOFF.md`. Do not use the manual workbook upload flow below for the same November period while a Drive batch is being staged or published.

- November sales source set: `EPM_MONTHLY + DB_DAILY + GMP_DAILY`.
- December 2026 onward uses `EPM_DAILY + DB_DAILY + GMP_DAILY` under the explicit source policy.
- For a controlled December preview, use `runMantulDrivePeriodImport(2026,'DEC','DAILY')`. It stages and returns a read-only replacement plan; it does not publish automatically.
- After reviewing all source coverage, blockers, warnings, and the December-only replacement plan, the owner must separately call `approveMantulDriveImportBatch(batchId,note)` and `publishMantulDriveImportBatch(batchId)`.
- The generic publisher must use the batch manifest's target year/month; never use the retired November-only entrypoint for December. Confirm the latest branch workflow's test and `Push source to Apps Script` steps are SUCCESS before running the December entrypoint.
- Stock is a separate, unfinished Page 4 pipeline. The current sales batch does not publish stock (`stagedStockRows=0`); do not add stock source keys to a sales batch.
- Stock source files are separate; they are not published by the November sales path.
- The Drive importer stages a JSON snapshot and requires a read-only preview followed by explicit owner approval and a separate publish call.
- The importer now blocks a November publish if any required source has no November rows. Never bypass this by approving an incomplete source set.
- The standard workbook importer described below remains a separate fallback path. Do not run it concurrently with a Drive batch or use it to publish the same month twice.

---

# Mantul Dashboard — Panduan Upload Bulanan

Terakhir diperbarui: 30 November 2026  
Branch sumber: `perf/page2-single-pass`

## Kontrak workbook aktif

Workbook upload harus memiliki:

- `P1_FACT`: 14 kolom A:N. Ini tetap menjadi sumber Page 1.
- `RAW_DATA_SALES`: tepat 25 kolom transaksi A:Y sesuai `RAW_SALES_HEADERS` di `Config.gs`.
- Sheet `SKU` dan `MAPPING TEAM` adalah master referensi terpisah; proses upload bulanan tidak menggantinya.

Header `RAW_DATA_SALES` A:Y:

`YEAR, MONTH, DD, KODE ITEM, NAMA ITEM, SUB BRAND, BRAND, CARTON, SUBDIST, CUSTOMER_CODE, CUSTOMER_NAME, KODE SALUR, VAL, QTY, SALES_TYPE, SUB_DIST, PIC, TEAM, SALESMAN, CATEGORY, DOT, SBU, PF Bulanan, PF Triwulan, SKU`

Kolom helper setelah Y (misalnya Z:AC) tidak termasuk schema transaksi dan harus dipertahankan. Batas baris transaksi ditentukan dari kolom A (`YEAR`), bukan `getLastRow()` global yang dapat ikut menghitung formula helper.

## Prosedur upload

1. Pastikan Apps Script sudah menerima source terbaru dari branch ini dan Web App memakai versi yang sesuai.
2. Dari dashboard, pilih **Upload Data Terbaru** lalu pilih workbook dengan sheet dan header sesuai kontrak.
3. Masukkan periode `YYYY-MM`, misalnya `2026-11`. Proses mengganti periode tersebut, bukan menambahkan duplikat transaksi.
4. Sistem memvalidasi jumlah kolom, header, periode, jumlah baris, dan membandingkan ringkasan nilai SOO/SO antara P1 dan RAW.
5. Upload baru ditolak bila bootstrap INDEX/FACT sedang berjalan. Setelah `P1_FACT` dan `RAW_DATA_SALES` berhasil dipublikasikan, sistem otomatis memanggil `refreshMantulDashboard()`.
6. Refresh membangun ulang `P2_EVENT_INDEX`, `P2_OUTLET_FACT`, dan `P34_EVENT_FACT` secara bertahap dan tervalidasi dari RAW. Tunggu sampai `getMantulDashboardBuildStatus()` menunjukkan `IDLE` (tidak ada bootstrap aktif), lalu refresh browser sebelum memeriksa Page 2–4.

Jika sinkronisasi tidak selesai otomatis, jalankan `refreshMantulDashboard()` dari Apps Script. Jika build masih berjalan, periksa `getMantulDashboardBuildStatus()`; fungsi `mantulContinueDashboardBuild()` dapat digunakan untuk melanjutkan checkpoint yang tersimpan.

## Dampak dan perlindungan data

- `P1_FACT` diperbarui untuk Page 1; rumus dan tampilan Page 1 tidak diganti oleh proses rebuild Page 2–4.
- Partisi lama pada `RAW_DATA_SALES` dikosongkan hanya pada A:Y, lalu baris periode baru ditambahkan. Kolom helper Z+ tidak dihapus.
- Baris periode lama disimpan di `P1_MONTH_BACKUP` dan `RAW_MONTH_BACKUP` sebelum publikasi.
- Setelah RAW berubah, status `P2_EVENT_INDEX`, `P2_OUTLET_FACT`, dan `P34_EVENT_FACT` ditandai `STALE`. Page 4 menolak menampilkan snapshot INDEX yang belum tersinkron.
- Jika publikasi import gagal, proses mencoba mengembalikan partisi P1/RAW dan status read model sebelumnya.
- Penggantian periode historis juga memicu rebuild read model, bukan hanya append bulan aktif. Ini mencegah data lama yang sudah diganti tetap tertinggal di snapshot.
- Jangan mulai upload periode lain saat bootstrap masih berjalan.

## Alur sumber Page 4

Page 4 tidak membaca `RAW_DATA_SALES` secara langsung saat render. Jalurnya:

`RAW_DATA_SALES A:Y → P2_EVENT_INDEX → P34_EVENT_FACT → Page4Service.gs → master SKU`

- Tabel SO: semua `SALES_TYPE`, dikelompokkan dengan `SUBDIST`, hanya entitas EPM BAC dan EPM LSE; `SUB_DIST` tidak dipakai sebagai filter pada pivot ini.
- Tabel SOO: hanya `SALES_TYPE=SOO`, entitas berdasarkan `SUBDIST`, mengikuti daftar entitas resmi.
- Master SKU dipasangkan menggunakan header key `SKU`; `PRODUCT_DESC` diterima sebagai fallback jika itu header yang tersedia.
- Filter yang saat ini tampil: Tahun, Tanggal (hari dalam bulan), PIC, Category, serta tab SUBDIST terpisah untuk tabel SO dan SOO.
- Kolom AVG 3M/AVG 6M adalah rata-rata VAL; CTR adalah kontribusi terhadap total tabel. GRW vs LY/LM/L3M dan kolom inventory masih placeholder kosong, bukan angka nol.

**Catatan terbuka:** judul tabel SO memuat “Non111”. Schema `P34_EVENT_FACT` saat ini belum membawa `KODE SALUR`, sehingga Page 4 belum dapat mengecualikan kode salur 111. Pastikan apakah “Non111” memang merupakan filter `KODE SALUR <> 111` sebelum menambah dimensi itu ke read model.

## Pemeriksaan read-only setelah upload

Jalankan fungsi berikut dari Apps Script editor dan periksa log hasilnya:

1. `auditMantulDashboardSync()` — ringkasan baris dan total VAL RAW/INDEX/FACT per bulan.
2. `auditMantulRawIndexParity()` — rekonsiliasi baris A:Y RAW dengan P2_EVENT_INDEX.
3. `auditPage4SourceIntegrity()` — ringkasan agregasi SO/SOO, periode, dan integritas key master SKU.

Ketiga fungsi audit tersebut bersifat read-only. Jangan rebuild atau menghapus sheet FACT/INDEX secara manual sebelum hasil audit menunjukkan sumber mana yang tidak cocok.

## Catatan deployment

GitHub Actions menjalankan `clasp push --force` untuk sinkronisasi source ke project Apps Script. Workflow tidak menerbitkan versi Web App. Pemilik project tetap mengelola **Manage deployments → New version → Deploy** setelah source push berhasil.
