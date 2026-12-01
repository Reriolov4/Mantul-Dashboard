# Audit Rekonsiliasi Database Mantul — 1 Desember 2026

Status: audit snapshot read-only terhadap `SALES PERFORMANCE DATABASE 2026.xlsx` di dalam ZIP yang diberikan user. Tidak ada perubahan pada Google Sheets aktif atau deployment Apps Script dari sesi ini.

## 1. Keputusan cakupan

- Page 1 / `P1_FACT`: manual, di luar proses rebuild dan refresh Page 2–4.
- Sumber Page 2–4: `RAW_DATA_SALES` A:Y.
- Master yang diperiksa: `SKU` dan `MAPPING TEAM`.
- Rebuild harus memakai proses staging terverifikasi yang sudah ada: `rebuildMantulAllIndexesVerified()`.

## 2. Rekonsiliasi RAW vs INDEX vs FACT

| Sheet | Baris data fisik |
|---|---:|
| RAW_DATA_SALES | 131.066 |
| P2_EVENT_INDEX | 130.623 |
| P2_OUTLET_FACT | 91.099 |
| P34_EVENT_FACT | 125.097 |
| P1_FACT | 14.736 |

Jumlah SOURCE ROWS pada kedua fact masih 130.623 dan total VAL-nya sama dengan INDEX lama. Dengan demikian kedua fact merupakan turunan dari INDEX lama, bukan dari seluruh RAW terbaru.

### Selisih November 2026

| Metrik | RAW terbaru | INDEX lama | Selisih |
|---|---:|---:|---:|
| Baris | 5.928 | 5.485 | +443 |
| VAL | Rp3.014.465.057,76 | Rp2.632.503.807,00 | +Rp381.961.250,76 |
| Tanggal maksimum | 28 Nov 2026 | 26 Nov 2026 | +2 hari |

Total seluruh periode:
- RAW: 131.066 baris; VAL Rp82.291.669.885,81; CARTON 144.831,0331.
- INDEX lama: 130.623 baris; VAL Rp81.909.708.635,05; CARTON 144.173,4165.
- Selisih: 443 baris; VAL Rp381.961.250,76; CARTON 657,6166.

Perbedaan mapping/master tidak hanya terjadi pada November: distribusi CUSTOMER_CODE, PIC, dan SKU pada RAW berbeda dari INDEX pada beberapa bulan historis. Karena itu mengganti hanya partisi bulan terakhir tidak cukup untuk menjamin konsistensi histori.

### Dampak langsung ke AO / EC Page 2 (November 2026)

Dengan aturan Page 2 saat ini (SOO; identitas AO = SUBDIST + CUSTOMER_CODE; EC = tanggal + SUBDIST + CUSTOMER_CODE; kode kosong/0/OTHERSB/#VALUE! dikecualikan):

| Metrik | RAW terbaru | INDEX lama |
|---|---:|---:|
| AO November | 1.320 | 1.329 |
| EC November | 2.047 | 1.957 |

Angka tersebut menunjukkan bahwa bukan hanya total sales yang berubah; komposisi identitas outlet dan event transaksi juga berbeda.

**Kesimpulan:** jalankan full rebuild INDEX + P2 FACT + P34 FACT dari RAW terbaru. Jangan gunakan refresh incremental biasa sebagai langkah pertama setelah overwrite penuh.

## 3. Master SKU

- 245 baris SKU terisi; 244 kode unik setelah normalisasi.
- Kode item unik yang dipakai RAW: 232.
- Tidak ditemukan kode item RAW yang hilang dari master SKU.
- Kode `1001` muncul dua kali, satu numerik dan satu teks; atribut kedua baris identik.
- Sheet aktif berisi header A:K: `ITEM_CODE, PRODUCT_DESC, SUB_BRAND, BRAND, DOT, CATEGORY, PF Bulanan, PF Triwulan, UOM, HARGA, SBU`.
- Konstanta `SKU_HEADERS` di `Config.gs` sebelumnya masih menggunakan schema lama 16 kolom dan sudah diselaraskan menjadi 11 kolom pada commit audit ini. Konstanta tersebut tidak dipakai oleh file runtime lain pada branch saat audit.

## 4. Master MAPPING TEAM

### Mapping Motoris / Canvaser (Q:U)

- 18 CUSTOMER_CODE_N unik.
- Tidak ditemukan kode duplikat pada tabel direct-team.
- Seluruh baris RAW yang cocok ke 18 kode tersebut memiliki TEAM dan SALESMAN sesuai hasil mapping.
- Distribusi RAW: SALESMAN 112.193 baris; MOTORIS 12.049; CANVASER 6.824.

### Mapping SO / PIC (G:M)

- 17 KODE_BUATAN unik; seluruh 17 kombinasi SUBDIST + SALES_TYPE + SUB_DIST yang muncul di RAW memiliki key lookup.
- PIC hasil formula pada RAW cocok dengan mapping key untuk seluruh kombinasi yang teramati.
- Namun 12 dari 17 baris memiliki kolom deskriptif H:J yang tidak merekonstruksi nilai KODE_BUATAN di kolom G. Contoh: key `GMP LGSSOO0` sementara kolom SUBDIST pada baris itu tertulis `GMP LSE`. Lookup runtime menggunakan kolom G sebagai key dan saat ini hasil PIC tetap cocok; H:J perlu klarifikasi sebelum dipakai sebagai sumber dimensi lain.

### Daftar customer utama (A:E)

- 4.537 baris terisi; 4.296 key SUBDIST + CUSTOMER_CODE unik.
- Ada 223 key duplikat; 100 key memiliki lebih dari satu variasi CUSTOMER_NAME.
- RAW sendiri memiliki 74 kombinasi SUBDIST + CUSTOMER_CODE dengan lebih dari satu nama tampilan (mencakup 10.435 baris transaksi).
- Jangan gunakan CUSTOMER_NAME sebagai identitas outlet. Identitas AO/EC Page 2 saat ini memakai SUBDIST + CUSTOMER_CODE, sehingga variasi nama tidak menggandakan identitas AO/EC. Namun variasi nama dapat memecah label pada visual yang mengelompokkan berdasarkan nama; perlu tabel alias/canonical name bila ingin label konsisten.

### Mapping khusus SO

Tabel W:AB memuat:
- PT. RESTU INDO MEDICA → EPM BAC.
- AP. GEUBRINA RIZKI → EPM LSE.

Pada RAW terdapat 158 baris SO PT. RESTU INDO MEDICA dengan SUBDIST EPM BAC dan 181 baris SO AP. GEUBRINA RIZKI dengan SUBDIST EPM LSE. Ini sesuai dengan grouping SO Page 4 yang memakai SUBDIST, bukan SUB_DIST.

## 5. Tipe data dan format kode

- Seluruh 5.928 baris November 2026 menyimpan YEAR dan DD sebagai teks; periode sebelumnya menyimpan keduanya sebagai angka. Runtime Page 2–4 mengonversi YEAR dan menormalkan tanggal, tetapi format sumber sebaiknya distandarkan.
- CUSTOMER_CODE campuran angka dan teks; terdapat 21 baris DB BAC dengan kode berawalan nol (11 kode unik, misalnya `00089`, `00090`, `000063`). Jangan melakukan konversi angka massal pada semua CUSTOMER_CODE karena nol di depan akan hilang.
- KODE SALUR pada snapshot ini tersimpan numerik. Untuk key lintas file, format teks yang konsisten lebih aman daripada mencampur angka dan teks.
- ITEM_CODE juga campuran angka/teks, tetapi semua kode RAW berhasil ditemukan di SKU master.
- Kolom turunan RAW Q:Y pada snapshot ini tidak memiliki nilai kosong/0/error pada baris data.

## 6. Catatan bisnis Page 2 yang perlu konfirmasi

18 kode pada mapping direct-team tampak mewakili akun Motoris/Canvaser: CUSTOMER_NAME pada sebagian kode berisi nama tenaga penjual, bukan nama toko. Total ada 18.873 baris RAW untuk TEAM MOTORIS/CANVASER dan hanya 18 kode direct-team. Contoh `BTN00436` memiliki beberapa CUSTOMER_NAME yang semuanya nama tenaga penjual, sementara SALESMAN hasil mapping adalah `MMTW BAC MEULABOH TIMUR`.

AO/EC Page 2 saat ini menghitung seluruh baris SOO memakai identitas SUBDIST + CUSTOMER_CODE. Sebelum mengubah formula, perlu keputusan bisnis apakah kode direct-team tersebut memang dihitung sebagai AO/EC, atau dikeluarkan dari hitungan outlet dan dianalisis terpisah sebagai aktivitas tim langsung. Audit ini tidak mengubah definisi tersebut.

## 7. Prosedur rebuild yang aman

1. Di Apps Script editor, pilih dan jalankan `rebuildMantulAllIndexesVerified()`.
2. Proses membangun staging INDEX, P2 FACT, dan P34 FACT secara bertahap; trigger melanjutkan batch berikutnya. Jangan jalankan refresh lain saat status masih berjalan.
3. Pantau `getMantulDashboardBuildStatus()` sampai bootstrap selesai.
4. Setelah selesai, jalankan audit read-only:
   - `auditMantulRawIndexParity()`
   - `auditMantulDashboardSync()`
   - `auditPage4SourceIntegrity()`
5. Baru uji Page 2–4 di web app. Page 1 / `P1_FACT` tidak disentuh.

Catatan akses: sesi audit ini dapat membaca workbook unggahan dan repository GitHub, tetapi tidak memiliki konektor Google Sheets/Apps Script aktif untuk menjalankan fungsi tersebut langsung pada spreadsheet live. Karena itu rebuild live belum dijalankan dari sesi ini.


## 1 Desember 2026 — Konfirmasi definisi AO/EC
- Pengguna mengonfirmasi bahwa transaksi Motoris/Canvaser tetap dihitung dalam AO/EC.
- Kunci identitas AO: kombinasi `SUBDIST + CUSTOMER_CODE` yang valid; `CUSTOMER_NAME` hanya label/tampilan, bukan identitas.
- Kunci EC: kombinasi `SUBDIST + CUSTOMER_CODE + tanggal kalender lengkap (YYYY-MM-DD)`.
- Dengan demikian satu outlet pada subdist yang sama dihitung AO satu kali per periode; transaksi pada tanggal berbeda menambah EC, sedangkan beberapa transaksi pada tanggal yang sama tetap satu EC.
- Kode kosong, `0`, `OTHERSB`, dan `#VALUE!` tetap dikecualikan dari AO/EC.
- Page 1 / `P1_FACT` tetap manual dan tidak termasuk rebuild.
- `Page2Service.gs` diperbarui hanya untuk menyelaraskan komentar/diagnostik dengan rumus runtime yang sudah menggunakan CUSTOMER_CODE; rumus KPI tidak diubah.
- Commit klarifikasi: `0638448f1352e422a19b7f69ad5a39545094c5d1`.
