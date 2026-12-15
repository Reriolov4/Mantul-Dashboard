# MANTUL DASHBOARD — HANDOFF LANJUTAN
Tanggal: 15 Desember 2026
Branch aktif: `perf/page2-single-pass`
Repository: https://github.com/Reriolov4/Mantul-Dashboard

> Dokumen ini melanjutkan `docs/MANTUL_HANDOFF_TERBARU.md` setelah rebuild penuh 15 Desember. Baca dokumen ini terlebih dahulu untuk pekerjaan berikutnya.

## 1. Status rebuild terakhir — fakta terverifikasi

Pengguna menjalankan bootstrap penuh dari `RAW_DATA_SALES` yang sudah dikoreksi. Audit read-only 16:48:42 menunjukkan:

| Sheet | Last row | Data rows (tanpa header) | Status |
|---|---:|---:|---|
| RAW_DATA_SALES | 134.970 | 134.969 | Source |
| P2_EVENT_INDEX | 134.970 | 134.969 | COMPLETE |
| P2_OUTLET_FACT | 94.223 | 94.222 | COMPLETE |
| P34_EVENT_FACT | 129.298 | 129.297 | COMPLETE |

Script Properties:
- `readIndexStatus=COMPLETE`
- `page2FactStatus=COMPLETE`
- `page34FactStatus=COMPLETE`
- `checkpoint=null`
- Tidak ada trigger.
- Semua staging/pack sheets tidak ada.
- Maintenance gate `MAINTENANCE_READY`, active leases/import sessions = 0.
- Recovery snapshot sebelumnya menyatakan `stagingConsistent=true`.

`lastError` masih menyimpan timeout lama ketika inisialisasi P34, tetapi status COMPLETE, checkpoint kosong, dan staging sudah dibersihkan. Jangan mengulang bootstrap hanya karena properti lastError historis itu.

**Belum dilakukan:** rekonsiliasi pasca-build penuh atas isi dan total. Sebelum publish Desember, jalankan read-only:
1. `auditMantulRawIndexParity()` — exact row-by-row RAW A:Y vs INDEX.
2. `auditMantulDashboardSyncCompact()` — jumlah SOURCE ROWS dan VAL per bulan untuk RAW/INDEX/P2/P34.
3. `auditMantulFactGrainReadOnly()` — header, grain, dan duplicate keys pada P2/P34.
4. `auditPage4SourceIntegrity()` — SO/SOO, SKU master, total bulanan Page 4.

Jangan rebuild lagi kecuali audit membuktikan mismatch yang tidak dapat diperbaiki melalui refresh terkontrol.

## 2. GitHub, clasp, dan batas deployment

- Repo: `Reriolov4/Mantul-Dashboard`
- Branch aktif: `perf/page2-single-pass`; jangan merge ke `main`.
- `.github/workflows/deploy-apps-script.yml` berjalan pada push branch ini.
- Workflow melakukan Node contract tests, konfigurasi clasp dari GitHub Secrets, lalu `clasp push --force`.
- Workflow run #1563 (commit handoff docs) dan #1564 (commit jurnal docs) berhasil; step `Push source to Apps Script` SUCCESS. Ini bukti bahwa koneksi clasp pada workflow dapat bekerja.
- Perbaikan publisher dinamis ada pada commit `b0d0d66dab75c49b15d9a9a52fe11e6ab6d2dcf7`; regression tests diperbarui pada commit `f5a136785346fd79f19395cadc820a6f0559cd3c`, `2befd82007b84ebcb54b9c20d1979b6d92b7837f`, dan `a13b80015853b4ede1b6a708bba52119f32e1b6a`.
- Branch source terakhir yang diambil workflow: `e0f57b62eb72f457ada0038f663af737323fc3dd`.
- GitHub Actions run #1568 (`49513387918`), attempt 2: **SUCCESS**. Test Drive Source Importer Contracts: **SUCCESS**; Configure clasp credentials: **SUCCESS**; Push source to Apps Script: **SUCCESS**, `Pushed 23 files`.
- Dengan demikian patch publisher Desember sudah tersinkron ke Apps Script melalui clasp. Ini tetap source sync, bukan Web App deployment atau bukti import live.
- `clasp push` hanya menyinkronkan source ke Apps Script. Itu **bukan** versi/deployment Web App. Pemilik tetap mengelola deployment bila perubahan UI/versi Web App memang diperlukan.
- Asisten dapat mengubah GitHub dan memeriksa workflow; tidak dapat menjalankan fungsi Apps Script sebagai akun Google pemilik. Jangan pernah mengklaim fungsi live sudah dijalankan oleh asisten.

## 3. Update sales Desember 2026

### Sumber yang benar
Kebijakan sumber Desember adalah:
- `EPM_DAILY`
- `DB_DAILY`
- `GMP_DAILY`

Jangan masukkan `EPM_MONTHLY` bersama `EPM_DAILY`. November memakai EPM Monthly; Desember kembali ke EPM Daily. Sumber stock adalah jalur terpisah dan tidak boleh dicampur ke batch sales.

### Bug publisher yang ditemukan dan diperbaiki di branch
`runMantulDrivePeriodImport(year, month, mode)` sudah menerima periode dinamis, tetapi `publishMantulDriveImportBatch(batchId)` masih meng-hardcode `2026-NOV`. Patch mengubah publisher agar memakai `batch.targetPeriod.year/month`, termasuk validasi target rows, pemilihan bulan, P1 aggregation, dan pesan status. Regression test ditambah untuk source policy Desember dan mencegah konstanta November kembali masuk.

Patch ini belum boleh dipakai live sampai workflow test + clasp push untuk commit terbaru berstatus SUCCESS.

### Urutan operasional setelah source sync terkonfirmasi
1. Pastikan `mantulDriveImporterSetupStatus()` menunjukkan seluruh source terkonfigurasi dan folder tersedia.
2. Jalankan `inspectMantulDriveSourceRegistryReadOnly()`; pastikan file ID unik, accessible, dan file revision sesuai sumber Desember terbaru.
3. Jalankan `runMantulDrivePeriodImport(2026,'DEC','DAILY')`. Fungsi ini hanya staging/preview, tidak langsung publish.
4. Baca `sourceCoverage`, tanggal transaksi terakhir, entity, warnings, blockers, serta reconciliation per source. Stop jika ada blocker, source 0 baris Desember, customer-key mismatch, CARTON mismatch, unmapped SKU/customer, duplicate, atau identitas baris tidak memadai yang belum ditinjau.
5. Jalankan `previewMantulDriveImportPublishPlan(batchId)` dan pastikan seluruh partisi/row replacement hanya untuk 2026-DEC; bulan lain dipertahankan.
6. Hanya setelah owner menyetujui preview: `approveMantulDriveImportBatch(batchId, note)`, lalu terpisah `publishMantulDriveImportBatch(batchId)`.
7. Publisher mengganti snapshot penuh bulan Desember pada RAW/P1; mempertahankan TARGET/BE P1 hanya pada exact aggregate-key match. Kemudian `refreshMantulDashboard()` menyinkronkan tail bulan aktif ke INDEX/P2/P34.
8. Verifikasi status batch `PUBLISHED` (atau `PUBLISHED_REFRESH_PENDING` jika refresh belum selesai), lalu ulangi audit RAW/INDEX/FACT dan Page 4.

### Estimasi proses
Desember **tidak seharusnya menjalankan bootstrap penuh 134.969 baris** bila INDEX/P2/P34 pasca-build valid dan Desember ditambahkan sebagai partisi terakhir yang kontigu. Kode refresh memiliki jalur monthly-tail yang hanya membaca/memperbarui partisi terakhir dan materialisasi fact bulan tersebut. Durasi nyata bergantung pada jumlah transaksi Desember, ukuran file, Drive parsing, dan jumlah grup SKU/outlet. Jangan menjanjikan angka durasi sebelum preview/refresh live; jika metadata base tidak valid atau bulan historis diubah, sistem dapat meminta bootstrap penuh/repair.

## 4. Stock Page 4 — status dan gap implementasi

### Yang sudah ada
- Registry Drive memiliki enam source stock: `STOCK_EPM`, `STOCK_GMP_BAC`, `STOCK_GMP_LGS`, `STOCK_GMP_LSE`, `STOCK_DB_MBO`, `STOCK_DB_BAC`.
- `DriveSourceImporterStock.gs` dapat parse snapshot EPM (good stock + BDP) dan snapshot GMP/DB (closing stock + UOM labels).
- `previewMantulDriveSourceImport(stockKeys, true)` dapat melakukan preview read-only, menampilkan jumlah baris, entity, sample, asumsi, dan SKU yang tidak ditemukan di master.

### Yang belum ada (jangan diklaim selesai)
- `stageMantulDriveSourceImport` hanya menyimpan sales rows; `stagedStockRows` selalu 0.
- `publishMantulDriveImportBatch` tidak mem-publish stock; hasilnya secara eksplisit `STAGED_ONLY_NOT_PUBLISHED`.
- `Page4Service.gs` hanya membaca `P34_EVENT_FACT` dan master SKU. Kolom STOCK, DOI, BDP, DOI AKHIR, SARAN PO di `Page4Scripts.html` masih placeholder kosong.
- Belum ada stock snapshot table, approval/publisher khusus stock, pemetaan satuan stock ke CARTON, atau kalkulasi DOI/PO live.

### Rencana aman implementasi stock
1. Preview metadata dan parsing keenam file stock secara read-only.
2. Validasi tanggal snapshot per source, entity, SKU mapping, unit standard/transaksi, dan arti good stock/BDP/closing stock.
3. Rancang sheet snapshot terpisah (jangan menulis ke RAW/P1/INDEX/FACT) dengan sumber, tanggal snapshot, entity, SKU/item code, stok baik, BDP, satuan, dan waktu import.
4. Implementasikan staging + approval + publisher idempotent khusus stock. Jangan memasukkan stock ke sales batch.
5. Integrasikan Page 4 dengan master SKU dan P34 sales history. Perhitungan DOI harus berbasis volume/carton harian dari 6 bulan yang tersedia; validasi faktor UOM dahulu. Target cover 50 hari; usulan PO hanya untuk SKU yang DOI stok baik <30 hari, dengan BDP ikut dihitung pada DOI akhir/Saran PO sesuai definisi bisnis yang disetujui.
6. Uji hasil per entity: SO (EPM BAC/EPM LSE), SOO (GMP BAC/LSE/LGS dan DB MBO/BAC); jangan memasukkan SUB_DIST 0 pada filter stock/SO scope bila itu aturan aktif.
7. Baru push, clasp sync, audit, dan owner deploy Web App bila diperlukan.

## 5. Aturan keselamatan dan handoff
- Jangan menyentuh Page 1, P1_FACT, RAW historis, atau stock live tanpa preview/approval yang jelas.
- Jangan jalankan bootstrap kedua untuk update bulanan biasa.
- Jangan menjalankan sales import dan stock import dalam batch yang sama.
- Jangan approve/publish dari preview yang memiliki blocker atau sumber/periode salah.
- Setiap pekerjaan berikutnya harus mencatat: commit SHA, workflow run, hasil tests, clasp push step, fungsi owner yang dijalankan, log hasil, serta status spreadsheet.
- Fakta live hanya berasal dari log owner; status GitHub tidak membuktikan spreadsheet live sudah berubah.


## 15 Desember 2026 — Compact sync audit owner 17:08:51

Owner menjalankan `auditMantulDashboardSyncCompact()` (read-only). Hasil:
- `ok=true`, `allMonthsMatch=true`; semua 24 bulan 2025-01 s.d. 2026-12 berstatus MATCH.
- RAW_DATA_SALES dan P2_EVENT_INDEX: 134,969 physical/source rows; total value Rp84,998,937,912.98.
- P2_OUTLET_FACT: 94,222 physical fact rows mewakili 134,969 source rows; total value sama.
- P34_EVENT_FACT: 129,297 physical fact rows mewakili 134,969 source rows; total value sama.
- Desember 2026: 2,887 source rows; value Rp1,185,205,824.80; latest date 2026-12-14; semua monthly source row/value deltas 0.

Interpretasi: Desember 1–14 sudah ada di RAW dan ketiga turunan. Jangan menjalankan import/publish Desember tanpa memastikan file Drive memiliki transaksi tambahan setelah 14 Desember atau merupakan snapshot final yang memang harus menggantikan partisi. Compact audit membandingkan source-row representation dan total nilai; itu belum membuktikan RAW vs INDEX exact cell parity maupun keunikan grain FACT.

### Validasi tersisa sebelum update/import
1. Owner jalankan `auditMantulRawIndexParity()` (exact RAW A:Y vs INDEX).
2. Owner jalankan `auditMantulFactGrainReadOnly()` (header, unique grain, duplicate keys, represented source rows/value/carton).
3. Owner jalankan `auditPage4SourceIntegrity()` (SO/SOO, SKU master, sales history).
4. Owner jalankan read-only stock preview: `previewMantulDriveSourceImport(['STOCK_EPM','STOCK_GMP_BAC','STOCK_GMP_LGS','STOCK_GMP_LSE','STOCK_DB_MBO','STOCK_DB_BAC'], false)`. Preview ini tidak menulis database; periksa source revision, reportDate, entity, row count, unknown SKU, good stock/BDP atau closing stock/UOM.

Stock masih belum mempunyai staging/publisher atau integrasi live Page 4. Jangan hitung DOI/PO sebelum UOM dan definisi BDP disepakati.


## 15 Desember 2026 — Handoff lanjutan: identitas SKU Page 4 dan audit grain

### Keputusan grain SKU
- Keputusan owner: Page 4 mengidentifikasi produk menggunakan NAMA ITEM atau SKU, bukan KODE ITEM, karena kode item dapat berbeda-beda.
- Hasil inspeksi source code: P2_EVENT_INDEX memiliki NAMA ITEM pada kolom E dan SKU pada kolom Y. Adapter page34ReadRawIndex_() saat ini memasukkan kolom Y ke posisi 17 (0-based) P34_EVENT_FACT; kolom D (KODE ITEM) tidak digunakan dalam kunci agregasi.
- PAGE34_FACT_HEADERS_ menyimpan SKU pada kolom Q. Kunci agregasi bootstrap P34 adalah kolom 1–14 ditambah kolom 17 (SKU) dan 18 (SUB_DIST). Page4Service membaca r[16] sebagai SKU dan mengelompokkan tampilan berdasarkan SBU + nama SKU.
- Belum diasumsikan bahwa kolom Y selalu identik dengan NAMA ITEM. Audit baru harus membandingkan nilai E dan Y di seluruh P2_EVENT_INDEX sebelum memutuskan apakah sumber identitas Page 4 tetap Y atau harus dialihkan ke E. Jangan mengubah mapping hanya berdasarkan nama header.

### Temuan grain FACT
- Audit auditMantulFactGrainReadOnly() menemukan 49 grup duplicate key pada P2_OUTLET_FACT dan 24 grup pada P34_EVENT_FACT; nilai/source-row total keseluruhan tetap cocok dengan RAW.
- Screenshot owner menunjukkan bahwa pada tanggal/customer yang sama terdapat banyak NAMA ITEM berbeda. Ini menegaskan bahwa perbedaan SKU/item memang sah dan tidak boleh disatukan hanya berdasarkan customer/tanggal atau KODE ITEM.
- Implementasi bootstrap P34 membuat Map baru untuk setiap batch, lalu packing menempelkan hasil tiap batch. Dengan demikian key yang sama dapat muncul lebih dari sekali lintas batch. Ini dugaan kuat penyebab duplicate FACT rows, tetapi nilai item harus dikonfirmasi dengan audit identitas SKU dan rekonsiliasi.
- Jangan hapus duplicate rows. Jika dilakukan konsolidasi, VAL, CARTON, dan SOURCE ROWS harus dijumlahkan, sementara seluruh dimensi key dipertahankan.
- Jangan jalankan bootstrap ulang dan jangan mengubah RAW, INDEX, P1, Page 1, atau Page 2.

### Kode audit terbaru
- Ditambahkan auditMantulPage4SkuIdentityReadOnly() pada Code.gs (commit 0fdb7acd19c0095fede3a264f285f15c0ca64ee8).
- Fungsi read-only ini membandingkan kolom E NAMA ITEM dengan kolom Y SKU di seluruh P2_EVENT_INDEX, serta merangkum duplicate full-key di P34_EVENT_FACT. Fungsi tidak menulis sheet/properties/cache/trigger.
- Setelah workflow source-sync terverifikasi, owner jalankan fungsi tersebut sekali dan kirim log MANTUL PAGE4 SKU IDENTITY AUDIT READ-ONLY. Hasilnya menentukan apakah SKU Page 4 memakai kolom Y atau NAMA ITEM kolom E.
- Output audit duplicate sebelumnya terpotong oleh Logger. Gunakan fungsi baru yang output-nya ringkas; jangan ulangi fungsi audit lama.

### Langkah selanjutnya
1. Pastikan workflow untuk commit audit identitas selesai SUCCESS dan step Push source to Apps Script sukses.
2. Owner jalankan auditMantulPage4SkuIdentityReadOnly() satu kali.
3. Tinjau exactMatch, different, blank counts, dan sample pasangan NAMA ITEM/SKU. Tetapkan satu field identitas produk yang stabil.
4. Setelah itu rancang konsolidasi P34 lintas batch dengan checkpoint, validasi total VAL/CARTON/SOURCE ROWS, serta rollback-safe publish. Tidak ada perubahan FACT live sebelum rancangan diuji.
5. Verifikasi Page 4 SO/SOO dan jumlah SKU setelah repair. Page 3 harus tetap mempertahankan hasilnya.

### Status saat handoff
- Fungsi audit identitas SKU telah ditambahkan ke branch; status workflow/clasp untuk commit 0fdb7acd19c0095fede3a264f285f15c0ca64ee8 masih harus diverifikasi.
- Belum ada perubahan data spreadsheet, belum ada rebuild, belum ada publish atau Web App deployment.


## 15 Desember 2026 — Hasil audit SKU Page 4 (20:56)

- Owner menjalankan auditMantulPage4SkuIdentityReadOnly(): 134.969 baris; NAMA ITEM kolom E kosong 0; SKU kolom Y kosong 0; sama persis 131.182; berbeda 3.787.
- Contoh perbedaan menunjukkan Y merupakan label SKU terstandar/kanonis (mis. ENTROSTOP 10'S -> NEO ENTROSTOP 10; KALPANAX KRIM 5 GR -> KALPANAX K CREAM 5 GR). Keputusan sementara: jangan menimpa Y dengan E secara massal dan jangan gunakan KODE ITEM D sebagai key. Y tetap kandidat field identitas Page 4 karena dipakai Page4Service dan SKU master; validasi konflik master perlu dilanjutkan.
- P34_EVENT_FACT: 129.297 physical rows, 24 duplicate full-key groups dan 24 extra rows. Sampel memiliki seluruh dimensi termasuk SKU/Sub_Dist yang sama. Tidak ada penghapusan/repair dilakukan.
- Ditambahkan auditMantulPage4SkuMasterCompactReadOnly() pada Code.gs, commit 29287d03415073f11863ac340d250feb5b9fedd6. Fungsi read-only merangkum frekuensi pasangan E/Y yang berbeda dan memeriksa duplicate SKU master serta konflik BRAND/SUB_BRAND/CATEGORY. Tunggu workflow #1582 (clasp push) SUCCESS sebelum owner menjalankan fungsi ini.
- Langkah berikut: jalankan audit compact tersebut; tinjau apakah 53 duplicate master keys mempunyai atribut konflik. Setelah itu rancang repair P34 lintas batch secara staging/rollback-safe, dengan validasi total VAL, CARTON, SOURCE ROWS dan memastikan Page 3 tidak berubah. Jangan rebuild seluruh bootstrap, jangan ubah RAW/INDEX/P1/Page 1/Page 2.


## Update 15 Desember 2026 — hasil audit master SKU dan langkah resolusi

- Owner menjalankan `auditMantulPage4SkuMasterCompactReadOnly()` pada 20:59. Hasil: 245 baris master, 138 key SKU unik, 53 key duplikat, 107 baris ekstra, dan hanya 2 key dengan konflik atribut.
- Dua konflik hanya pada SUB_BRAND:
  - `BEJO ANAK JAHE MERAH 12S`: `BEJO ANAK` vs `BEJO JAHE MERAH` (master rows 6–9).
  - `BEJO JAHE MERAH HERBAL 12 SC`: `BEJO JAHE MERAH` vs `BEJO ANAK` (master rows 11–16).
  Brand dan Category konsisten pada kedua key.
- Source mapping audit menunjukkan 69 pasangan NAMA ITEM (E) → SKU (Y) yang berbeda; perbedaan paling sering antara lain EXTRA JOSS ACTIVE 12SCH → EXTRA JOSS ACTIVE ISI 12 SACHET (819 baris), KOMIX HERBAL ORI PACK → KOMIX HERBAL ORIGINAL PACK (704), dan ENTROSTOP 10'S → NEO ENTROSTOP 10 (159).
- Keputusan: kolom Y (SKU kanonis) tetap menjadi identitas Page 4; jangan ganti dengan NAMA ITEM E atau KODE ITEM D. Kode item bukan key SKU.
- Page4Service membangun atribut dari transaksi FACT terlebih dahulu; master dipakai sebagai fallback. Untuk key dengan atribut transaksi konsisten, duplikasi master tidak otomatis mengubah hasil. Dua konflik SUB_BRAND tetap harus ditinjau dari atribut transaksi sebelum memilih klasifikasi final.
- Ditambahkan fungsi read-only `auditMantulPage4SkuAttributeResolutionReadOnly()` pada Code.gs. Fungsi membandingkan brand/subbrand/category dan ringkasan nilai/source rows dari P34 untuk dua SKU konflik, serta menampilkan seluruh baris master yang cocok. Fungsi tidak mengubah sheet/properties/cache/triggers.
- Commit fungsi audit: `da04fead156ebfc2294892346fe61ff8b4b0316c`. Tunggu workflow test dan step `Push source to Apps Script` sukses sebelum owner menjalankan fungsi.
- Belum ada perbaikan atau konsolidasi FACT live, belum ada perubahan master SKU, dan belum ada bootstrap ulang.

### Langkah berikutnya
1. Verifikasi workflow untuk commit `da04fead156ebfc2294892346fe61ff8b4b0316c` dan clasp push.
2. Owner jalankan `auditMantulPage4SkuAttributeResolutionReadOnly()` satu kali dan kirim log `MANTUL PAGE4 SKU ATTRIBUTE RESOLUTION AUDIT READ-ONLY`.
3. Putuskan mapping SUB_BRAND dua SKU hanya berdasarkan atribut transaksi dan konfirmasi bisnis; jangan edit master otomatis.
4. Rancang perbaikan duplikasi 24 key P34 dengan staging terpisah dan rekonsiliasi VAL/CARTON/SOURCE ROWS sebelum publish. P2_OUTLET_FACT, Page 3, RAW, INDEX, P1, Page 1 dan Page 2 tetap di luar scope.


## 15 Desember 2026 — Trace SUB_BRAND berdasarkan ITEM_CODE (lanjutan)

### Hasil audit owner: `auditMantulPage4SkuAttributeResolutionReadOnly()`
- `BEJO ANAK JAHE MERAH 12S`: 337 physical FACT rows, 373 sourceRows; source FACT berisi dua SUB_BRAND: `BEJO ANAK` dan `BEJO JAHE MERAH`.
- `BEJO JAHE MERAH HERBAL 12 SC`: 10.001 physical FACT rows, 10.795 sourceRows; source FACT berisi dua SUB_BRAND yang sama.
- BRAND konsisten `BEJO`; CATEGORY konsisten `NATURAL WELLNESS`.
- CARTON agregat menunjukkan angka ekstrem/tidak wajar (termasuk negatif). Jangan gunakan CARTON untuk rekonsiliasi sebelum rumus/unit dan sumber kuantitas diaudit.
- Kesimpulan: konflik SUB_BRAND ada di transaksi FACT, bukan hanya master SKU. Belum boleh menetapkan satu SUB_BRAND atau menghapus master row.

### Kode audit lanjutan
Ditambahkan fungsi read-only:
`auditMantulPage4SkuItemCodeSubbrandReadOnly()`
- Menelusuri SKU kanonis kolom Y di `P2_EVENT_INDEX` ke `KODE ITEM` kolom D.
- Membandingkan SUB BRAND transaksi kolom F dengan `SKU.ITEM_CODE → SUB_BRAND`.
- Menyajikan ringkasan per pasangan SKU + ITEM_CODE, termasuk nilai, CARTON, QTY, nama item, dan hasil mapping master.
- Tidak menulis sheet, Script Properties, cache, atau trigger.
- Canonical SKU tetap kolom Y; ITEM_CODE hanya dipakai untuk menelusuri atribut dan tidak mengganti grain Page 4.
- Commit: `7024225a7a74b89576c740cbeb1a4cbc435f0abd`.
- Workflow clasp: https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/49558288978 (status saat handoff diperbarui: masih berjalan; jangan klaim push selesai sebelum status SUCCESS).

### Langkah berikutnya
1. Pastikan workflow di atas SUCCESS.
2. Owner jalankan `auditMantulPage4SkuItemCodeSubbrandReadOnly()` di Apps Script dan kirim log lengkap.
3. Cocokkan source SUB BRAND vs mapping master per ITEM_CODE. Baru setelah itu tentukan apakah SUB_BRAND dapat diturunkan secara konsisten dari ITEM_CODE.
4. Audit CARTON/QTY secara terpisah; jangan mengubah FACT atau SKU master sebelum kedua hasil audit jelas.


## Keputusan bisnis owner — SUB_BRAND BEJO (15 Desember 2026)

Owner mengonfirmasi bahwa perbedaan SUB_BRAND pada dua SKU BEJO tidak perlu dipertahankan sebagai pemisahan analitik. Kode item `CNJAB` dan `CNXTA` sudah discontinue; variasi atribusi `BEJO ANAK` vs `BEJO JAHE MERAH` dapat diterima selama seluruh transaksi tetap masuk BRAND `BEJO`.

Implikasi:
- Tidak perlu mengubah SKU master untuk menyamakan SUB_BRAND.
- Tidak perlu mengubah canonical SKU kolom Y atau grain Page 4.
- Untuk dua SKU yang diaudit, atribut BRAND `BEJO` dan CATEGORY `NATURAL WELLNESS` sudah konsisten.
- Jangan membuat koreksi data hanya untuk memaksakan SUB_BRAND tunggal.
- Tetap pisahkan isu CARTON: audit menemukan nilai agregat yang tidak masuk akal (termasuk nilai negatif dan sangat besar). Ini harus ditelusuri sebagai masalah kuantitas/UOM/konversi sebelum dipakai untuk DOI, stock cover, atau saran PO.

Status: konflik SUB_BRAND dianggap selesai berdasarkan keputusan bisnis owner; audit CARTON masih terbuka.
