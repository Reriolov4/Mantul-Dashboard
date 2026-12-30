# Audit & Update — Mantul Dashboard

Tanggal audit: 20 November 2026
Sumber: `Mantul Updates.zip` (9 file source; tidak termasuk isi spreadsheet).

## Ringkasan perubahan yang sudah diterapkan

1. **CTR Matrix Halaman 1**
   - Ditemukan ketidaksamaan periode: total pembagi (`grandTotal`) memakai bulan yang dipilih, sementara sebagian nilai baris dihitung sebagai YTD dari Januari sampai bulan terakhir.
   - `renderMatrix()` kini memakai `periodMonths` yang sama dengan total terpilih.
   - `monthlyMetrics()` kini menghitung actual, target, LY, dan average dari bulan yang benar-benar dipilih.
   - Ini menghindari CTR/kontribusi yang membandingkan numerator dan denominator dari rentang bulan berbeda.

2. **Optimasi aset CSS**
   - `Styles.html` memuat gambar dekoratif header PNG base64 yang sangat besar.
   - Gambar dikompres menjadi JPEG progressive kualitas 82, dengan tampilan visual yang dipertahankan.
   - Ukuran `Styles.html`: 624,800 byte menjadi 157,465 byte (turun sekitar 74.8%).
   - Total 9 file source: 773,666 byte menjadi 308,266 byte (turun sekitar 60.1%).

3. **Halaman 2**
   - Normalisasi nama bulan bahasa Inggris untuk `APRIL` diperbaiki menjadi `APR`, agar konsisten dengan kode bulan grafik.
   - Pembacaan RAW_DATA_SALES dikurangi dari 34 kolom menjadi 31 kolom (A:AE), sesuai kolom terjauh yang dipakai fungsi Page 2.
   - Ditambahkan cache untuk metadata filter (300 detik) dan hasil dashboard dengan filter yang sama (180 detik). Cache memakai versi `PAGE2_RAW_UPDATED`, sehingga import baru otomatis menggunakan namespace cache baru.
   - Ditambahkan request sequence guard agar hasil permintaan filter lama tidak menimpa hasil filter terbaru saat pengguna mengubah filter dengan cepat.

## Audit struktur file

Semua 9 file di ZIP digunakan oleh aplikasi saat ini:
- `Code.gs`: entry point Web App (`doGet`) dan fungsi include HTML.
- `Config.gs`: ID spreadsheet, nama sheet, header dan izin upload.
- `DataService.gs`: pembacaan DATA_SALES, import/staging, validasi, backup, cache.
- `Page2Service.gs`: metadata dan kalkulasi Halaman 2 dari RAW_DATA_SALES.
- `Index.html`: kerangka Halaman 1, navigasi dan include halaman.
- `Page2.html`: markup dan style lokal Halaman 2.
- `Scripts.html`: kalkulasi, render KPI/chart/matrix, upload dan export Halaman 1.
- `Page2Scripts.html`: filter, chart dan navigasi Halaman 2.
- `Styles.html`: style utama Halaman 1 dan header.

Tidak ada file source yang dihapus karena semua file tersebut dipanggil atau dibutuhkan oleh struktur aplikasi. Library Chart.js, XLSX dan html2canvas juga tidak dihapus: masing-masing dipakai untuk grafik, upload Excel, dan screenshot/export.

## Temuan penting yang belum selesai

### A. Pembacaan data belum benar-benar selektif
- `getDashboardData()` di `DataService.gs` masih membaca seluruh baris `DATA_SALES`, membentuk array `rows`, lalu mengirim seluruh array ke browser.
- `page2Read_()` masih membaca seluruh baris `RAW_DATA_SALES` pada cache miss atau ketika kombinasi filter berubah.
- Cache mempercepat pemanggilan berulang dengan filter yang sama, tetapi **bukan** pengganti server-side query.

### B. Pagination belum tersedia
- Halaman 1 merender seluruh baris matrix ke DOM.
- Halaman 2 saat ini berupa KPI dan grafik, belum memiliki tabel detail dengan pagination.
- Pagination yang benar perlu memindahkan filter, agregasi dan pemotongan halaman ke server. Menambahkan tombol Next/Previous di browser saja tidak akan mengurangi pembacaan seluruh spreadsheet.

### C. Target waktu di bawah 3 detik
- Perubahan di paket ini mengurangi aset dan pekerjaan berulang, tetapi waktu di bawah 3 detik belum dapat dijamin tanpa pengujian terhadap jumlah baris aktual, ukuran payload, dan latensi Google Sheets.
- Untuk memenuhi target secara konsisten, tahap berikutnya perlu membuat API ringkasan per filter dan API matrix per halaman, dengan agregasi server-side serta indeks/cache hasil agregasi.

## Rekomendasi arsitektur tahap berikutnya

1. Saat halaman dibuka, muat hanya metadata filter dan KPI ringkas.
2. Saat filter berubah, kirim parameter filter ke server; server mengembalikan ringkasan yang diperlukan saja.
3. Matrix mengambil 25–50 baris per halaman melalui `getMatrixPage(filters, page, pageSize)`, bukan seluruh baris.
4. Chart meminta agregat per dimensi (category/brand/subdist) tanpa mengirim seluruh transaksi ke browser.
5. Bangun cache agregat yang dibersihkan/di-version setiap import selesai.
6. Halaman 2 menggunakan agregat AO/EC per bulan/tanggal/dimensi agar tidak mengulang scan mentah untuk setiap grafik.
7. Uji cold load dan warm load dengan data aktual. Target: p95 di bawah 3 detik, bukan hanya sekali berhasil.

## Pemasangan

1. Buka project Apps Script dengan ID yang diberikan.
2. Backup project aktif terlebih dahulu.
3. Ganti isi file source dengan file bernama sama dari ZIP ini.
4. Simpan seluruh file, lalu deploy versi Web App baru.
5. Uji minimal: filter 1 bulan, 3 bulan non-berurutan, seluruh bulan, SO/SOO, dan kombinasi filter Halaman 2.
6. Periksa khusus CTR matrix Category, Brand, Subbrand, Subdist, dan baris B7/SAKA.

Catatan: ZIP ini berisi source yang diperbarui, bukan hasil deploy ke project Apps Script. Saya tidak melakukan perubahan langsung ke project Google Apps Script atau spreadsheet.

## Optimasi baca Page 2/3 — 30 Desember 2026

### Perubahan tahap 1: compressed ScriptCache L1

- MantulFastRead.gs kini memakai dua lapis cache untuk read model FACT:
  1. L1 ScriptCache: JSON dikompresi dengan gzip, dipecah menjadi chunk, dan dibaca sekaligus dengan getAll().
  2. L2 Drive JSON: tetap dipertahankan sebagai fallback tahan-eviction.
  3. Spreadsheet FACT: tetap menjadi sumber rebuild ketika signature berubah atau cache Drive tidak tersedia.
- Cache L1 memakai key yang mencakup cacheKey dan expectedSignature; data versi lama tidak dianggap valid untuk signature baru.
- Cache L1 bersifat best-effort. Jika payload terlalu besar, kuota penuh, atau chunk ter-evict, sistem otomatis lanjut ke Drive/FACT. Cache tidak menjadi sumber kebenaran.
- Tidak mengubah kalkulasi, filter, bentuk output, isi spreadsheet, P1_FACT, maupun proses rolling refresh.

### Verifikasi dan batasan

- Commit source: ce6890137ff5ddad3112d9a3655412a9bbd32090 pada branch perf/page2-single-pass.
- Belum dinyatakan lebih cepat sampai pengujian Apps Script aktual selesai.
- Setelah source tersinkron dan Web App diperbarui, jalankan warm-up cache, lalu bandingkan log MANTUL FAST READ dan diagnostics Page 2/3 pada cold run dan warm run.
- Tolok ukur utama: readMs, totalMs, sourceResolveMs, cacheHit, dan waktu interaksi filter. Pastikan hasil angka dashboard tetap sama.


### Tahap 2: instrumentasi akar masalah ScriptCache — 30 Desember 2026

- `MantulFastRead.gs` mencatat alasan L1 miss secara eksplisit: manifest tidak ada, jumlah chunk tidak valid, chunk hilang, atau kegagalan decode.
- Log write memuat ukuran JSON, ukuran gzip, panjang Base64, jumlah chunk, durasi, dan alasan penolakan/exception.
- Log Drive memisahkan durasi baca file dan JSON parse serta mencatat hasil percobaan menulis ulang L1.
- `Page3Service.gs` memberi label caller `PAGE3_EVENT_INDEX` dan mencatat cache hit/miss, lookup, build, write, serta jumlah opsi customer tanpa mencetak nama customer.
- Perubahan ini hanya diagnostik; belum membuktikan penyebab sampai log Apps Script setelah sinkronisasi/deploy dikirim dan dianalisis.


### Tahap 3: batch cache I/O dan pembuktian cache filter — 30 Desember 2026

- Cache payload ber-chunk pada Page 2/Page 3 kini ditulis melalui satu operasi `putAll()` dan dibaca melalui satu operasi `getAll()`, bukan panggilan cache berulang per chunk.
- Page 3 mencatat cache hit/miss, durasi pembentukan versi sumber, durasi lookup, ukuran payload, dan durasi total. Ini membedakan biaya pemeriksaan versi sumber dari biaya membaca payload.
- Tujuan tahap ini adalah mengurangi overhead cache multi-chunk serta membuktikan apakah perubahan SUB_DIST memakai payload cache yang tepat.
- Tidak mengubah rumus, filter, bentuk data bisnis, isi spreadsheet, P1_FACT, atau proses refresh.
- Validasi runtime Apps Script/Web App masih diperlukan setelah sinkronisasi dan deployment; belum ada klaim target waktu tercapai.


### Keputusan optimasi tanpa index/partisi baru — 30 Desember 2026

- Keputusan: tidak membuat index, partisi, sheet, atau struktur read-model baru untuk mempercepat Page 2/3. Tetap gunakan `P2_EVENT_INDEX`, `P2_OUTLET_FACT`, dan `P34_EVENT_FACT` yang sudah ada.
- Batas keselamatan: optimasi hanya pada cara kode membaca, memproses, dan menyajikan data yang ada. Tidak mengubah `RAW_DATA_SALES`, `P1_FACT`, definisi metrik, atau proses refresh/rebuild.
- Page 2: `page2ReadFiltered_()` saat ini meneruskan ke `page2Read_()` dan membaca seluruh `P2_OUTLET_FACT` pada cache miss. Filter kemudian diterapkan di `page2BuildDashboardData_()`. Ini adalah pemindaian penuh yang harus dioptimalkan tanpa mengubah hasil filter.
- Page 3: `page34ReadEventIndex_()` membaca dataset `P34_EVENT_FACT` penuh melalui cache JSON/Drive atau pembacaan sheet ketika payload filter belum tersedia. Cache payload per kombinasi filter tetap dipakai; tidak boleh dibuat struktur data permanen baru sebagai jalan pintas.
- Pengukuran terakhir menunjukkan Page 2 filter SUB_DIST: read 2.813 ms, agregasi 672 ms, total server 4.935 ms; Page 3 filter SUB_DIST: read 7.156 ms, metadata 1.734 ms, agregasi 553 ms, total server 9.444 ms. Waktu UI masing-masing 7,9 detik dan 14,0 detik. Perbedaan waktu server/UI perlu tetap dipisahkan dalam audit berikutnya.
- Belum ada perubahan kode optimasi lanjutan atau klaim peningkatan performa dari keputusan ini. Perubahan berikutnya wajib mempertahankan angka dan filter, disertai perbandingan hasil sebelum/sesudah serta pengujian runtime Web App. Tidak menjalankan refresh data untuk pekerjaan optimasi.


## Optimasi Page 3 — reuse source version pada filter (30 Desember 2026)

- Commit: `5fffb576d3d53e5e2d40b9b078edec184fde4d92`.
- Pada cache miss Page 3, `page34CachedPayload_` sudah menghitung versi sumber untuk membentuk cache key. Sebelumnya `page3CachedMeta_` memanggil `page34ReadModelCacheVersion_` lagi, sehingga resolusi database/index/fact dan digest versi dilakukan dua kali dalam satu request.
- Builder sekarang menerima source version yang sama dan meneruskannya ke `page3CachedMeta_` / `page3CachedStatic_`. Ini menghindari resolusi versi kedua tanpa mengubah filter, sumber data, isi agregasi, atau schema cache.
- Tidak menambah index, partisi, sheet, atau read model. Tidak menjalankan refresh dan tidak menyentuh P1_FACT.
- Verifikasi performa runtime belum tersedia; bandingkan log Page 3 berikutnya terutama `metaMs` dan `totalMs`. Targetnya menghilangkan overhead resolusi versi berulang, bukan menganggap angka turun sebelum diuji.


## Koreksi status sumber Page 2 dan hasil audit loading (30 Desember 2026)

- `Page2Scripts.html`: status saat Apply sebelumnya menyebut `RAW_DATA_SALES`, padahal endpoint filter membaca `P2_OUTLET_FACT`. Label diperbaiki menjadi `P2_OUTLET_FACT` agar indikator UI tidak menyesatkan.
- Temuan pembacaan: Page 2 initial memakai `page2Read_(P2_OUTLET_FACT)`; filter cache miss memakai `page2ReadFiltered_`, yang saat ini membaca seluruh `P2_OUTLET_FACT` lalu agregator menerapkan filter. Tidak ada pembacaan RAW langsung pada Apply Page 2.
- Page 3 initial dan filter memakai `page34ReadEventIndex_`; cache miss mengambil seluruh payload `P34_EVENT_FACT` melalui `mantulFastReadJson_`. Cache ScriptCache L1 tidak dapat menampung payload penuh yang sebelumnya terukur membutuhkan sekitar 2.28 MB Base64, sehingga cold read memakai fallback Drive JSON.
- Optimasi source-version reuse di Page 3 menghilangkan resolusi versi berulang pada request cache miss, tetapi tidak menghilangkan full read payload. Karena itu belum boleh diklaim sebagai penyelesaian jeda cold Page 3.
- Tidak ada index/partisi/sheet baru, tidak ada refresh, dan P1_FACT tidak disentuh. Kecepatan runtime perlu diukur setelah deploy; GitHub commit saja bukan bukti percepatan Apps Script.


## Optimasi Page 3 — reuse resolved source pada satu request (30 Desember 2026)

- Bukti runtime 11:17–11:18 WIB: pembacaan `P34_EVENT_FACT_V2` selalu L1 miss karena payload 25.563.615 karakter membutuhkan 29 chunk; L1 menolak payload di atas 12 chunk.
- Fallback Drive membutuhkan 6.516–6.570 ms, JSON.parse 285–629 ms, dan keseluruhan fast read 8.345–9.330 ms. Penulisan ulang L1 juga ditolak karena ukuran.
- Cache-version resolution Page 3 sendiri membutuhkan 1.748–2.362 ms. Sebelumnya Page 3 melakukan resolusi database/index/fact untuk membentuk versi cache, lalu mengulang resolusi yang sama ketika builder membaca data pada cache miss.
- Perubahan ini menyiapkan satu konteks source tervalidasi (spreadsheet, index, fact) per request, lalu menggunakan kembali konteks tersebut untuk menghitung versi cache dan membaca data. Tujuannya menghapus resolusi source ganda dan menjaga versi cache serta data yang dibaca berasal dari resolusi yang sama.
- Tidak mengubah sumber, filter, metrik, output, sheet, index, P1_FACT, atau proses refresh. Tidak ada refresh/rebuild yang dijalankan.
- Ini optimasi resolusi source; tidak menghilangkan bottleneck transfer Drive 6,5 detik. Percepatan keseluruhan harus dibuktikan dengan log runtime setelah sinkronisasi dan deployment.

## Optimasi L2 Drive cache — kompresi gzip (30 Desember 2026)

- Log runtime 11:37–11:38 WIB: P2_OUTLET_FACT fallback Drive membutuhkan 957 ms untuk membaca 15.219.147 karakter; P34_EVENT_FACT_V2 membutuhkan 15.495 ms untuk membaca 25.563.615 karakter. JSON parse masing-masing 213 ms dan 553 ms.
- L1 ScriptCache tetap tidak dapat menampung payload penuh (23 dan 29 chunks; batas 12). Batas L1 tidak dinaikkan karena ukuran payload berisiko melampaui kapasitas praktis ScriptCache.
- L2 Drive kini ditulis sebagai blob gzip, bukan file JSON teks 15–25 MB. Pembacaan mengenali format GZIP dan melakukan ungzip sebelum JSON.parse. File lama tanpa penanda format tetap dibaca sebagai PLAIN untuk kompatibilitas migrasi.
- Saat menyimpan versi baru, file gzip dibuat terlebih dahulu, pointer Script Properties diperbarui setelah file berhasil dibuat, lalu file cache lama dicoba dipindahkan ke trash. Ini menghindari menghapus cache lama sebelum cache baru tersedia.
- Perubahan hanya menyentuh mekanisme cache teknis. Tidak mengubah data, filter, kalkulasi, schema, sheet, index, P1_FACT, atau proses refresh.
- Belum ada klaim peningkatan runtime sampai workflow sinkronisasi berhasil dan log cold read berikutnya membuktikan storageFormat GZIP, ukuran driveBytes, serta driveReadMs/decodeMs.

## Migrasi cache Drive lama saat dibaca (30 Desember 2026)

- Pengujian setelah deploy gzip masih melaporkan storageFormat PLAIN karena pointer cache Drive yang ada menunjuk ke file JSON lama. Mengubah jalur penulisan saja tidak otomatis mengonversi file cache yang sudah tersimpan.
- Jalur fallback kini memigrasikan file PLAIN ke blob gzip setelah JSON berhasil dibaca dan diparse. File gzip dibuat terlebih dahulu, pointer Script Properties dan format diperbarui, lalu file lama dipindahkan ke trash. Jika migrasi gagal, data yang sudah berhasil dibaca tetap dikembalikan dan file lama dipertahankan.
- Pada log berikutnya, bukti migrasi adalah migration:MIGRATED_TO_GZIP; pembacaan berikutnya seharusnya menunjukkan storageFormat:GZIP. Tidak perlu refresh/rebuild data.


## 2026-12-30 — Reuse spreadsheet handle during cache revision lookup
- `getDatabaseRevision_(spreadsheet)` now accepts an already-resolved Spreadsheet object and reuses its ID for the legacy Drive modified-time fallback; it no longer calls `getDatabase_()` when the caller already has the spreadsheet open.
- Page 2 passes `sh.getParent()` from its existing source sheet; Page 3 passes `context.ss`; the Page 1 dashboard path also passes its already-open `ss` (without changing Page 1 data logic or `P1_FACT`).
- This removes avoidable duplicate `SpreadsheetApp.openById()` calls on the legacy revision fallback. When `MANTUL_RAW_REVISION` is present, the controlled revision path is unchanged.
- No sheets, indexes, data, filters, or refresh routines were changed. Runtime improvement is not yet claimed; combined deployment/runtime validation remains pending.

## 2026-12-30 — Skip impossible oversized ScriptCache L1 writes

Runtime diagnostics showed P2_OUTLET_FACT (15.2M JSON chars) and P34_EVENT_FACT_V2 (25.56M JSON chars) exceed the configured ScriptCache L1 capacity (12 chunks / 900k encoded chars). The previous path still gzipped and Base64-encoded these payloads before rejecting them, costing roughly 1.6–2.3 seconds on observed reads. `MantulFastRead.gs` now skips L1 compression immediately for these two known oversized payloads when JSON exceeds 10M chars. Durable GZIP Drive fallback and all read-model data remain unchanged. Runtime impact is pending validation; no sheet, index, RAW data, or P1_FACT changes.

## 2026-12-30 — Avoid repeated sheet-dimension RPCs on trusted revision path

Page 2/3 runtime logs showed `mantulGetReadyReadIndex_` spending up to 6.7 seconds in `getLastRow()`/`getLastColumn()` despite a matching controlled source revision. The trusted matching-revision path now returns before those dimension RPCs. Page 2 source validation/cache version and Page 3 fact readiness/cache version use published row/column metadata from Script Properties on the controlled path. Legacy/uncontrolled revision checks retain the slower structural validation path. This preserves the existing sheets and data model; runtime validation is pending.


## 2026-12-30 — Page 2 month dropdown scroll behavior

- Scoped the change to the Page 2 month filter (#p2MonthFilter) in both the page and shared filter-drawer contexts.
- The month checklist no longer owns a nested scroll area. The dropdown container is the single scroll container, so the Semua / Reset / YTD / Terapkan action row scrolls together with the month rows instead of remaining visually detached.
- No month-selection logic, filter payload, aggregation, source data, sheet/index, or Page 1/P1_FACT behavior changed.
- Runtime/browser verification pending after Apps Script source sync.

## 2026-12-30 — Penyelarasan scroll seluruh dropdown filter Page 2 dengan Page 3

- Pemeriksaan seluruh kontrol menemukan override khusus Bulan yang mematikan scroll mandiri checklist dan membuat seluruh menu menjadi satu area scroll.
- Override khusus Bulan tersebut dihapus. Semua filter kustom Page 2 kembali memakai pola seperti Page 3: action row dan kolom pencarian berada di luar area scroll checklist; daftar opsi memiliki scroll mandiri.
- Berlaku untuk Bulan, Tanggal, PIC, Brand, Subbrand, Category, serta Customer (Pareto), termasuk saat kontrol berada di shared filter drawer. Dropdown Tahun Analisis native tidak diubah.
- Tidak ada perubahan JavaScript, logika filter, data, sheet, read model, atau P1_FACT. Verifikasi visual Web App masih menunggu sinkronisasi dan pengujian.


## 2026-12-30 — Koreksi scroll filter Page 2 saat berada di shared drawer

- Akar masalah terkonfirmasi: ketika tombol Filter dibuka, `activeFilter()` memindahkan panel filter ke `#mantulFilterDrawer`. Selector Page 2 yang sebelumnya hanya diawali `#page2View` tidak lagi cocok setelah pemindahan. Akibatnya aturan drawer umum membiarkan menu Page 2 menjadi scroll container tambahan.
- Ditambahkan aturan khusus konteks drawer: `.p2-menu` dan `.p2-customer-menu` menjadi wadah non-scroll (`overflow:hidden`), sedangkan `.p2-checklist`, `.p2-customer-list`, dan daftar Subdist menjadi satu-satunya area scroll opsi. Baris aksi dan pencarian tetap di luar daftar yang bergulir.
- Ukuran maksimum mengikuti pola Page 2 yang sudah dipakai pada tampilan halaman (menu reguler 390px, Customer 430px, Subdist 400px; daftar opsi masing-masing 230px, 250px, dan 300px).
- Hanya CSS Page 2 pada konteks drawer yang berubah. Tidak mengubah Page 1, Page 3, JavaScript, logika filter, data, sheet/index, refresh/rebuild, atau P1_FACT.
- Menunggu workflow test/source push dan uji visual Web App; belum mengklaim hasil browser.


## 2026-12-30 — Penyelarasan one-scroll filter Page 1 dan Page 3

- Menyamakan perilaku filter drawer Page 1 dan Page 3 dengan kontrak scroll Page 2 yang sudah diperbaiki: menu induk tidak menjadi scroll container; hanya daftar opsi yang memiliki scroll vertikal.
- Page 1: `.month-menu` dikunci overflow hidden dan `.month-checks` menjadi area scroll. Tombol aksi dan pencarian tetap berada di luar daftar opsi.
- Page 3: `.p3-menu` dikunci overflow hidden dan `.p3-checklist` menjadi area scroll. Customer mendapat batas tinggi daftar tersendiri agar menu tetap terkendali.
- Perubahan hanya CSS pada shared drawer. Tidak mengubah Page 1 layout/formula, Page 2, Page 3 filter values, JavaScript, sumber data, agregasi, sheet/index, refresh/rebuild, maupun P1_FACT.
- Source commit: af5db4767a8196c32872bfb98e55037003aab8a0. Verifikasi CSS statis selesai; uji visual Web App/browser tetap diperlukan setelah workflow sinkronisasi sukses.


## 2026-12-30 — Fix nested scrolling pada filter Page 3 di shared drawer

- Uji screenshot menunjukkan filter Subbrand dan filter opsi biasa di Page 3 menampilkan dua scrollbar: .p3-menu dan .p3-checklist sama-sama scrollable.
- Akar masalah: aturan drawer .p3-menu dan .p3-checklist berada di Page3.html, yang dimuat setelah Styles.html; karena selector memiliki spesifisitas setara, aturan Page3 menimpa override yang sebelumnya ditambahkan di Styles.
- Perbaikan dilakukan langsung pada aturan Page3 yang dimuat belakangan: .p3-menu sekarang overflow:hidden, sedangkan .p3-checklist menjadi satu-satunya area scroll vertikal (230px). Pencarian dan tombol aksi tetap di luar daftar opsi.
- Customer tetap mempertahankan daftar scroll khususnya; menu induk tetap non-scroll. Tidak mengubah logika filter, JavaScript, data, sheet/index, refresh/rebuild, desain/formula Page 1, atau P1_FACT.
- Source commit: c35bbafe0c2e415232e2405fb7e9a34fb2c34d1a. Menunggu workflow validasi/sinkronisasi dan uji visual Web App; belum mengklaim hasil browser.


## 2026-12-30 — Ringkas label grafik tren Page 1 tanpa sufiks M

- Label nilai di atas batang dan label sumbu Y pada grafik Omset 2025 vs 2026 vs Target 2026 kini ditampilkan sebagai angka dalam skala juta rupiah tanpa sufiks M/jt (contoh 2.098, 2.464, 500). Ini mengurangi panjang teks agar label tidak saling bertabrakan.
- Format ringkas ini hanya dipakai pada grafik tren Page 1; formatter KPI, tabel, tooltip, nilai sumber, agregasi, target, dan perhitungan tidak diubah.
- Perubahan hanya JavaScript presentasi chart di Scripts.html. Tidak mengubah sheet/data, refresh/rebuild, Page 1 formulas, atau P1_FACT.
- Source commit: ece822686b78d908c88d57e0c4dc20f30b52d9ad. Menunggu workflow validasi/sinkronisasi dan uji visual.


## 2026-12-30 — RAC ON/OFF untuk grafik bulanan Page 2

- Menambahkan kontrol RAC ON/OFF di header grafik TREND BULANAN Page 2 dengan pola segmented toggle.
- RAC ON (default): nilai bulanan tetap normal seperti perilaku sebelumnya.
- RAC OFF: pada seri VALUE grafik bulanan saja, kurangi nilai Subbrand DOT dari GMP LSE, GMP LGS, dan DB MBO. Daftar Subbrand DOT: KALPANAX CREAM; KOMIX ADULT; KOMIX KID; MEXTRIL; MIXAGRIP FLU; MIXAGRIP FLU BATUK; NEO ENTROSTOP; PROCOLD FLU BATUK; PROCOLD FLU; PROMAG FORTE; PROMAG SUSPENSION SACHET; PROMAG SUSPENSION BOTOL; PROMAG TABLET; PUYER 16; WAISAN; WOODS SYRUP.
- Nilai DOT CY dan LY diakumulasikan dalam lintasan agregasi bulanan yang sama dengan nilai bulanan normal. Toggle hanya mengganti seri chart di browser; tidak ada pembacaan server ulang, sheet/index/read model baru, atau refresh data.
- Filter yang sudah ada tetap menjadi filter awal; pengurangan hanya pada tiga Subdist yang disebutkan dan hanya seri VALUE. AO/EC serta grafik/insight lain tidak diubah.
- File: Page2Service.gs, Page2Scripts.html, Page2.html. Tidak menyentuh Page 1, Page 3, atau P1_FACT. Source commits: a4cbf744, 634f32d8, f29c5ada, 71ade67c. Menunggu workflow validasi/sinkronisasi dan uji visual.


## 2026-12-30 — Penyelarasan perhitungan insight VALUE dengan RAC Page 2
- `Page2Scripts.html` memperbarui `page2RenderChartInsights()` agar ACT MTD, AVG YTD, AVG L3M, Growth LM, Growth L3M, dan Growth YTD memakai nilai yang sama dengan grafik bulanan saat RAC OFF.
- RAC OFF mengurangi `dotValue` untuk bulan berjalan dan pembanding LM, serta `dotValueLy` untuk basis LY pada perhitungan Growth YTD. RAC ON mempertahankan nilai normal.
- `dotValue` dan `dotValueLy` sudah disediakan oleh agregasi bulanan satu-pass di `Page2Service.gs`; karena agregasi menghormati filter Subdist, perilaku berlaku konsisten pada ALL maupun pilihan GMP LSE/GMP LGS/DB MBO. Tidak ada pembacaan tambahan, sheet, index, atau read model baru.
- AO/EC dan insight harian tidak diubah. Tidak mengubah Page 1, Page 3, maupun `P1_FACT`.
- Validasi statis: pemeriksaan jalur RAC ON/OFF, pengurangan CY/LY, serta rumus LM/L3M/YTD; validasi browser dan sinkronisasi tetap mengikuti hasil GitHub Actions.
- Verifikasi angka runtime dan tampilan produksi tetap perlu dilakukan setelah workflow berhasil.


## 2026-12-30 — Perluasan RAC ke AO/EC dan TREND CUSTOMER BULANAN

- Agregasi bulanan satu-pass kini menyimpan himpunan AO dan EC non-DOT per bulan untuk CY dan LY. Saat RAC OFF, grafik bulanan dan insight AO/EC memakai himpunan outlet/transaksi yang masih memiliki setidaknya satu baris non-DOT; outlet yang juga membeli produk non-DOT tetap dihitung.
- VALUE tetap dikurangi nilai baris DOT sesuai daftar Subbrand dan tiga Subdist yang disepakati. AO/EC tidak dikurangi berdasarkan jumlah baris DOT; keduanya dihitung ulang dari identitas outlet dan event non-DOT.
- TREND CUSTOMER BULANAN VALUE kini memiliki agregat DOT per customer/bulan, total RAC, basis LY, dan daftar Top 400 RAC yang disortir berdasarkan nilai setelah pengurangan. RAC OFF mengubah tabel, peringkat, CTR, total, insight, dan grafik customer. CARTON tidak berubah.
- RAC ON tetap menggunakan agregat normal. Toggle RAC tidak meminta data ulang ke server. Tidak ada sheet/index/read model baru atau refresh data.
- Scope tidak mengubah daily insight, KPI global, donut, Page 1, Page 3, atau P1_FACT. Sinkronisasi GitHub Actions dan verifikasi runtime/browser masih menunggu hasil workflow.


## 2026-12-30 — Page 2 initial matrix metric
- Page 2 `MATRIX GRAFIK DAN TABEL` now defaults to VALUE on initial load; AO and EC remain available as selectable metrics.
- The Customer Trend graph/table continues to default to VALUE.
- UI-only default selection change; no backend, RAW_DATA_SALES, sheet, index, or rebuild changes.
- Deployment workflow and runtime verification must pass before declaring active in Web App.
