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
- Workflow run #1565 gagal di step test karena assertion lama mengharapkan pesan khusus November.
- Attempt pertama run #1568 juga gagal: assertion regression baru keliru mengharapkan EPM Monthly untuk Desember ditolak meskipun mode MONTHLY dipilih eksplisit. Assertion diperbaiki agar menguji larangan menggabungkan EPM Daily dan EPM Monthly dalam satu batch.
- Commit test correction terakhir: `a13b80015853b4ede1b6a708bba52119f32e1b6a`.
- Dokumentasi panduan Desember: commit `e0f57b62eb72f457ada0038f663af737323fc3dd`.
- Workflow run #1568 (`49513387918`), attempt 2, checkout branch head `e0f57b62eb72f457ada0038f663af737323fc3dd`: **SUCCESS**.
- Test Drive Source Importer Contracts: SUCCESS; Configure clasp credentials: SUCCESS; Push source to Apps Script: SUCCESS; log menyatakan `Pushed 23 files`.
- **Patch publisher Desember sudah clasp-push ke Apps Script.** Ini source sync, bukan Web App deployment atau import live.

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


## 15 Desember 2026 — Compact sync audit hasil owner (17:08:51)

Fungsi read-only: `auditMantulDashboardSyncCompact()`.
- `ok=true`; `allMonthsMatch=true`; 24 bulan 2025-01 s.d. 2026-12 semuanya MATCH.
- RAW dan P2_EVENT_INDEX: 134,969 physical/source rows, total value 84,998,937,912.98.
- P2_OUTLET_FACT: 94,222 physical fact rows, mewakili 134,969 source rows.
- P34_EVENT_FACT: 129,297 physical fact rows, mewakili 134,969 source rows.
- 2026-12: 2,887 source rows; value 1,185,205,824.80; latestDate 2026-12-14; semua delta per bulan nol.

Keputusan: Desember 1–14 sudah termasuk. Jangan import ulang sebelum memeriksa revision/coverage file Drive dan memastikan ada data tambahan setelah 14 Desember. Compact audit bukan exact cell parity dan bukan duplicate-grain audit.

Belum dilakukan setelah compact audit: `auditMantulRawIndexParity()`, `auditMantulFactGrainReadOnly()`, `auditPage4SourceIntegrity()`, serta preview read-only enam source stock dengan `previewMantulDriveSourceImport(['STOCK_EPM','STOCK_GMP_BAC','STOCK_GMP_LGS','STOCK_GMP_LSE','STOCK_DB_MBO','STOCK_DB_BAC'], false)`.

Catatan: preview stock tidak mem-publish data. Stock snapshot pipeline dan DOI/BDP/Saran PO Page 4 belum diimplementasikan.


## 15 Desember 2026 — Audit identitas SKU Page 4 dan tindak lanjut grain

### Inspeksi source code
- RAW_SALES_HEADERS di Config.gs menyatakan kolom D = KODE ITEM, E = NAMA ITEM, dan Y = SKU.
- page34ReadRawIndex_() di Page3Service.gs mengadaptasi kolom Y ke field SKU pada P34_EVENT_FACT; KODE ITEM tidak masuk ke fact row maupun key.
- PAGE34_FACT_HEADERS_: kolom Q = SKU, R = SUB_DIST, S = SOURCE ROWS.
- Bootstrap P34 mengelompokkan per batch dengan key kolom 1–14 + 17 + 18, lalu menempelkan output batch tanpa global merge. Hal ini dapat menyebabkan key sama terulang lintas batch.
- Page4Service.gs membaca field SKU dari P34 kolom Q dan menampilkan agregasi berdasarkan SBU + SKU. Jadi keputusan user untuk tidak memakai KODE ITEM sudah sesuai desain saat ini; tetapi perlu diverifikasi apakah nilai kolom Y (SKU) identik/lebih konsisten daripada NAMA ITEM kolom E.

### Keputusan dan batas aman
- Identitas Page 4 harus menggunakan satu nama produk yang stabil: NAMA ITEM atau SKU; jangan gunakan KODE ITEM sebagai key.
- Screenshot P2_EVENT_INDEX menunjukkan satu customer/tanggal memiliki banyak item berbeda. Itu variasi transaksi yang valid, bukan duplicate hanya karena customer/tanggal sama.
- Jangan menghapus 49 duplicate groups P2 atau 24 duplicate groups P34. Nilai negatif juga tidak boleh dibuang otomatis.
- Belum ada patch konsolidasi FACT dan belum ada perubahan spreadsheet live.

### Perubahan kode
- Commit 0fdb7acd19c0095fede3a264f285f15c0ca64ee8: menambahkan auditMantulPage4SkuIdentityReadOnly() ke Code.gs.
- Fungsi membandingkan NAMA ITEM kolom E dan SKU kolom Y pada P2_EVENT_INDEX, serta memberi ringkasan duplicate key P34. Read-only; tidak menulis database.
- Workflow run untuk commit ini belum terverifikasi pada saat jurnal ditulis. Jangan menyatakan clasp push berhasil sebelum run menunjukkan job/step sukses.

### Langkah operasional berikutnya
1. Verifikasi GitHub Actions run dan step Push source to Apps Script.
2. Owner menjalankan auditMantulPage4SkuIdentityReadOnly() satu kali.
3. Kirim hasil log ringkas untuk menetapkan apakah Page 4 harus memakai kolom E atau Y.
4. Implementasikan konsolidasi P34 lintas batch hanya setelah grain dan field SKU disepakati. Wajib mempertahankan total VAL, CARTON, SOURCE ROWS; lakukan publish dengan staging dan rollback.
5. Uji Page 4 SO/SOO dan pastikan Page 3 tidak berubah.

### Status
- Kode audit ditambahkan ke GitHub branch.
- Tidak ada fungsi Apps Script live yang dijalankan oleh asisten.
- Tidak ada sheet live yang diubah, tidak ada bootstrap, import sales, atau stock publish.


## 15 Desember 2026 — Hasil audit identitas SKU dan pemeriksaan master

- Hasil audit SKU: 134.969 rows; E (NAMA ITEM) blank 0; Y (SKU) blank 0; exact match 131.182; different 3.787.
- Sampel menunjukkan SKU Y merupakan nama produk terstandardisasi, tidak identik literal dengan nama transaksi E. Contoh: ENTROSTOP 10'S -> NEO ENTROSTOP 10; KALPANAX KRIM 5 GR -> KALPANAX K CREAM 5 GR. Jangan mengganti Y dengan E secara massal; KODE ITEM D bukan identitas SKU.
- Page4Service membaca P34 kolom Q (SKU) dan master SKU kolom SKU/PRODUCT_DESC; audit sebelumnya menunjukkan missingFactSkuKeys=0. Ini mendukung Y sebagai field kanonis sementara, dengan syarat konflik master diperiksa.
- P34 duplikasi: 24 full-key groups, 24 extra rows, physicalRows 129.297. Sampel key lengkap sama; belum dilakukan perubahan data.
- Commit 29287d03415073f11863ac340d250feb5b9fedd6 menambahkan auditMantulPage4SkuMasterCompactReadOnly() (read-only), yang merangkum pasangan E/Y terbanyak dan duplikasi master yang memiliki konflik atribut. Workflow #1582 masih berjalan saat catatan dibuat; jangan klaim clasp push selesai sebelum status SUCCESS.
- Langkah: setelah workflow sukses, owner menjalankan auditMantulPage4SkuMasterCompactReadOnly(); hasilnya menjadi dasar keputusan SKU master. Setelah itu rancang konsolidasi P34 dengan staging dan rollback serta rekonsiliasi VAL/CARTON/SOURCE ROWS; Page 3 harus tetap identik. Tidak ada bootstrap ulang atau perubahan live saat ini.


## 15 Desember 2026 — Hasil compact audit master SKU (20:59)

Owner menjalankan `auditMantulPage4SkuMasterCompactReadOnly()`:
- SKU mapping: 69 pasangan NAMA ITEM E dan SKU Y berbeda. Contoh frekuensi tertinggi: EXTRA JOSS ACTIVE 12SCH → EXTRA JOSS ACTIVE ISI 12 SACHET (819); KOMIX HERBAL ORI PACK → KOMIX HERBAL ORIGINAL PACK (704); ENTROSTOP 10'S → NEO ENTROSTOP 10 (159).
- Master: 245 baris, 138 key unik, 53 key duplikat, 107 baris ekstra.
- Hanya 2 key konflik atribut; keduanya konflik SUB_BRAND saja, sedangkan BRAND dan CATEGORY konsisten:
  1. BEJO ANAK JAHE MERAH 12S, master rows 6–9: BEJO ANAK / BEJO JAHE MERAH.
  2. BEJO JAHE MERAH HERBAL 12 SC, master rows 11–16: BEJO JAHE MERAH / BEJO ANAK.
- Keputusan sementara: SKU Y adalah nama kanonis Page 4. Jangan pakai KODE ITEM D atau mengganti SKU Y dengan NAMA ITEM E.
- Page4Service mengutamakan atribut yang ditemukan pada transaksi P34; master menjadi fallback. Perlu audit source attributes untuk dua key sebelum menentukan klasifikasi final.
- Kode read-only `auditMantulPage4SkuAttributeResolutionReadOnly()` ditambahkan pada Code.gs, commit `da04fead156ebfc2294892346fe61ff8b4b0316c`. Menampilkan atribut transaksi, ringkasan source rows/value/carton, dan baris master lengkap untuk dua key konflik.
- Belum ada perubahan spreadsheet live atau repair FACT. Tidak ada rebuild/bootstrap.

### Next action
Verifikasi workflow + clasp push untuk commit tersebut; kemudian owner jalankan fungsi audit baru dan kirim log. Setelah resolusi dua SUB_BRAND, rancang staging/rollback-safe consolidation untuk 24 duplicate keys P34, menjaga total VAL, CARTON, SOURCE ROWS. Jangan sentuh P2_OUTLET_FACT/Page 3 atau RAW/INDEX/P1/Page 1/Page 2.


## 15 Desember 2026 — Trace SUB_BRAND Page 4 berdasarkan ITEM_CODE

Owner menjalankan `auditMantulPage4SkuAttributeResolutionReadOnly()`. Hasil:
- `BEJO ANAK JAHE MERAH 12S`: 337 physical FACT rows / 373 sourceRows; source SUB_BRAND = BEJO ANAK dan BEJO JAHE MERAH.
- `BEJO JAHE MERAH HERBAL 12 SC`: 10.001 physical FACT rows / 10.795 sourceRows; source SUB_BRAND = BEJO JAHE MERAH dan BEJO ANAK.
- BRAND = BEJO dan CATEGORY = NATURAL WELLNESS konsisten.
- Nilai CARTON ekstrem/tidak wajar; perlu audit terpisah untuk konversi/unit. Tidak ada perubahan data live.

Ditambahkan `auditMantulPage4SkuItemCodeSubbrandReadOnly()` untuk membandingkan SKU Y + KODE ITEM D + SUB BRAND transaksi F dengan SKU master ITEM_CODE → SUB_BRAND. Fungsi read-only, tidak menulis sheet/properties/cache/trigger. Commit `7024225a7a74b89576c740cbeb1a4cbc435f0abd`. Workflow clasp # berikutnya: https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/49558288978 (saat dicatat masih IN_PROGRESS).

Tindakan berikutnya: tunggu workflow SUCCESS, minta owner menjalankan fungsi trace baru, lalu tetapkan mapping subbrand hanya jika hasil per ITEM_CODE konsisten. Jangan edit master atau FACT dan jangan gunakan angka CARTON sebelum audit unit selesai.


## Keputusan owner: variasi SUB_BRAND BEJO dapat diterima

Owner menegaskan kode item CNJAB dan CNXTA sudah discontinue. Perbedaan atribusi BEJO ANAK vs BEJO JAHE MERAH tidak menjadi masalah selama semuanya tetap masuk BRAND BEJO. Tidak perlu edit SKU master, canonical SKU Y, atau transaksi untuk memaksa satu SUB_BRAND. BRAND BEJO dan CATEGORY NATURAL WELLNESS konsisten.

Isu yang tetap terbuka: agregat CARTON pada audit menunjukkan angka ekstrem/tidak wajar (positif sangat besar dan negatif). Jangan gunakan angka CARTON tersebut untuk DOI/stock cover/saran PO sebelum audit sumber CARTON, QTY, dan UOM selesai.
