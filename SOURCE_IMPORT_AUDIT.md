# Mantul Dashboard — Audit Sumber Import Daily / Monthly / Stock

Tanggal audit: 30 November 2026  
Branch: `perf/page2-single-pass`  
Status: **read-only audit; belum ada importer baru atau perubahan data/dashboard**

## 1. File yang diperiksa

### Daily sales
- `EPM.xlsx` — EPM Daily, sheet `Sheet1`, 3.100 baris × 17 kolom.
- `GMP.xls` — GMP Daily, sheet `Sheet1`, header pada baris 4, 1.607 baris × 20 kolom.
- `DB.xls` — DB Daily, sheet `Sales_20261101_20261128`, 1.283 baris × 22 kolom.

### EPM Monthly
- `EPM MONTHLY.xls` — sheet `Daily Sales(64)`, 3.768 baris × 45 kolom.

### Stock
- `STOCK EPM BAC.xlsx`: 119 baris data, snapshot 24-Nov-2026.
- `STOCK EPM LSE.xlsx`: 135 baris data, snapshot 24-Nov-2026.
- `STOCK GMP BAC.xls`: 41 baris data, periode 25-Oct s/d 24-Nov-2026.
- `STOCK GMP LGS.xls`: 19 baris data, periode 01-Nov s/d 23-Nov-2026.
- `STOCK GMP LSE.xls`: 164 baris data, periode 01-Nov s/d 24-Nov-2026.
- `STOCK DB BAC.xls`: laporan snapshot 24-Nov-2026; hanya satu baris produk teridentifikasi setelah baris kategori/header.
- `STOK DB MBO.xlsx`: 22 baris SKU setelah satu baris kategori OTC, snapshot 24-Nov-2026.

File XLS lama dikonversi secara lokal hanya untuk inspeksi. File sumber asli tidak ditimpa.

## 2. Crosswalk transaksi ke RAW_DATA_SALES A:Y

Schema tujuan tetap 25 kolom A:Y sesuai `Config.gs`. Pemetaan berikut adalah hasil observasi dan rekonsiliasi pada sampel, bukan izin untuk langsung publish.

| RAW A:Y | EPM Daily | EPM Monthly | GMP Daily | DB Daily |
|---|---|---|---|---|
| YEAR / MONTH / DD | TRX_DATE | Day/Month/Year of TRX_DATE | Tgl Ref | Tgl_Faktur |
| KODE ITEM | token sebelum ` - ` pada ITEM | ITEM_CODE | Kode tanpa prefix `KBO` | Kode_Barang |
| QTY | BANYAK | SALES_QTY | Qty | Qty |
| CARTON | QTY ÷ SKU.UOM | QTY ÷ SKU.UOM | QTY ÷ SKU.UOM | QTY ÷ SKU.UOM |
| VAL | TOTAL_HARGA | GROSS_SALES_AMOUNT | Total(MU) | Total |
| SUBDIST | `EPM ` + KODE_CABANG | `EPM ` + BRANCH_CODE | `GMP ` + No. Urut | `DB ` + Nama_Distributor |
| CUSTOMER_CODE | prefix numerik SHIP_TO_ADDRESS | **belum cocok row-level**: CUSTOMER_NUMBER/SHIP_TO_ID harus ditetapkan | Kode Cust | Kode_Outlet |
| CUSTOMER_NAME | nama dari LANGGANAN | CUSTOMER_NAME perlu normalisasi/validasi | Nama Cust | Nama_Outlet |
| KODE SALUR | KODE_SALUR numerik | Kode Salur (kode tertanam pada label) | tidak tersedia langsung | tidak tersedia langsung |
| SKU enrichment | master SKU | master SKU | master SKU | master SKU |
| PIC / TEAM / SALESMAN | perlu resolver MAPPING TEAM | perlu resolver MAPPING TEAM | perlu resolver MAPPING TEAM | perlu resolver MAPPING TEAM |
| SUB_DIST | perlu aturan mapping terverifikasi | perlu aturan mapping terverifikasi | perlu aturan mapping terverifikasi | perlu aturan mapping terverifikasi |
| SALES_TYPE | sampel RAW = SOO | TENDER dipetakan ke SOO pada RAW pembanding; OTHERSB bukan baris metrik penjualan | sampel RAW = SOO | sampel RAW = SOO |
| Nama Item, Subbrand, Brand, Category, DOT, SBU, PF, SKU | lookup master SKU | lookup master SKU | lookup master SKU | lookup master SKU |

### Catatan crosswalk
- Kode produk sumber:
  - EPM Daily: 76/76 kode unik cocok ke SKU master setelah mengambil token awal ITEM.
  - EPM Monthly: 126/127 cocok langsung; `EPM_NA_0111204_161` belum ditemukan di master.
  - GMP Daily: 47/47 cocok setelah prefix `KBO` dihilangkan.
  - DB Daily: 22/22 cocok langsung.
- Contoh rekonsiliasi CARTON: EPM Daily LBMAV Qty 5 dengan SKU.UOM 15 menghasilkan CARTON 0,333333; nilai cocok dengan RAW. GMP Daily PEBJF Qty 180 dengan UOM 60 menghasilkan CARTON 3; DB Daily 1001 Qty 6 dengan UOM 24 menghasilkan CARTON 0,25.
- Contoh EPM Daily dengan EDPF=5 dan BANYAK=10 tetap cocok dengan RAW QTY=10; jangan menambahkan EDPF ke QTY sebelum aturan bonus dikonfirmasi.
- Contoh GMP menunjukkan VAL cocok dengan `Total(MU)`, bukan `Subtot Net Pjk(Mu)`.
- Contoh DB menunjukkan VAL cocok dengan `Total`, bukan otomatis `Jumlah`.
- EPM Monthly `GROSS_SALES_AMOUNT` adalah kandidat VAL yang benar: total dan QTY cocok tepat dengan RAW Oktober 2026. `DPP` berbeda dan tidak boleh dipakai sebagai VAL untuk kontrak saat ini.
- `TRX_NUMBER` EPM Monthly tidak unik per baris produk; terdapat 3.768 baris tetapi hanya 1.648 TRX_NUMBER unik. Dedupe tidak boleh memakai TRX_NUMBER saja.
- GMP Daily memiliki 1 duplikasi baris identik secara penuh. EPM Daily, EPM Monthly, dan DB Daily tidak memiliki duplikasi baris identik penuh pada sampel.

## 3. Rekonsiliasi dengan database 2026 yang dikirim

RAW snapshot pada workbook yang diterima memuat data November sampai tanggal 26.

### EPM Daily — cocok untuk bagian tanggal yang overlap
- EPM Daily: 3.100 baris total; 2.862 baris bertanggal 2–26 Nov dan 238 baris bertanggal 27–28 Nov.
- RAW EPM November berisi 2.862 baris.
- Untuk 2–26 Nov, jumlah baris dan total VAL cocok: **Rp1.731.905.455**.
- 238 baris 27–28 Nov belum ada pada RAW workbook yang dikirim.

### DB Daily — cocok untuk bagian tanggal yang overlap
- DB Daily: 1.283 baris total; 1.140 baris bertanggal 2–26 Nov dan 143 baris bertanggal 27–28 Nov.
- RAW DB November berisi 1.140 baris.
- Untuk 2–26 Nov, jumlah baris dan total VAL cocok: **Rp318.898.945,24**.
- Tanggal DB menggunakan format campuran `dd/mm/yyyy` dan `dd-mm-yyyy`; parser harus mendukung keduanya secara eksplisit.
- 143 baris 27–28 Nov belum ada pada RAW workbook yang dikirim.

### GMP Daily — ada selisih yang wajib ditelusuri
- GMP Daily: 1.607 baris total; 1.471 baris bertanggal 2–26 Nov dan 136 baris bertanggal 27–28 Nov.
- RAW GMP November berisi 1.483 baris.
- Pada periode overlap 2–26 Nov, seluruh 1.471 baris sumber mempunyai pasangan di RAW, tetapi RAW memiliki **12 baris tambahan** pada 12 key transaksi yang tidak ada di file GMP Daily yang dikirim.
- Nilai 12 baris tambahan RAW tersebut berjumlah **Rp57.268.764**.
- Contoh key tambahan terdapat pada GMP LGS dan GMP LSE, antara lain C1102SJT/TPRGR dan C5002GBR/KMKJA*.
- Jangan mengganti partisi GMP dengan file ini sebelum sumber 12 baris tersebut diklarifikasi. Bisa jadi file Daily tidak lengkap, revisi sumber berbeda, atau RAW berisi transaksi tambahan yang memang harus dipertahankan.

### EPM Monthly — rekonsiliasi agregat tepat, key customer belum
- EPM Monthly berisi 3.768 baris: 3.604 TENDER dengan metrik penjualan dan 164 OTHERSB yang beberapa metrik Qty/amount-nya kosong, sementara BUDGET_AMOUNT terisi.
- RAW EPM Oktober 2026 berisi 3.604 baris SOO.
- Total `GROSS_SALES_AMOUNT` EPM Monthly = total VAL RAW EPM Oktober: **Rp2.993.783.211**.
- Total `SALES_QTY` EPM Monthly = total QTY RAW Oktober: **237.680**.
- Total per branch juga sama persis: BAC Rp2.076.421.488 dan LSE Rp917.361.723.
- `DPP` berjumlah Rp2.599.586.916, berbeda dari VAL RAW; karena itu DPP bukan kolom VAL untuk kontrak sekarang.
- Row-level customer key belum selesai dipetakan. CUSTOMER_NUMBER dan SHIP_TO_ID dalam file menggunakan ID berprefix EPM_, sedangkan CUSTOMER_CODE pada RAW pembanding berupa kode numerik lain. Total agregat yang sama belum membuktikan bahwa key customer dapat disalin langsung.
- Ada 310 nilai negatif pada GROSS_SALES_AMOUNT dan SALES_QTY, serta 311 nilai negatif pada DPP. Retur/adjustment harus dipertahankan.

## 4. Audit Stock

| Entitas | Format | Kolom stok yang tampak | Temuan |
|---|---|---|---|
| EPM BAC/LSE | 7 kolom | UNITBAIK_GOOD, UNITBDP | snapshot 24-Nov; tidak ada UOM di file |
| GMP BAC | 5 kolom | Sat Trans, Saldo Akhir | periode 25-Oct–24-Nov |
| GMP LGS/LSE | 29 kolom | Sat Std, Sat Trans, Saldo Awal, pembelian, penjualan, koreksi, Saldo Akhir | periode berbeda per entitas |
| DB BAC | header tersebar | S.Awal, Masuk, Keluar, S.Akhir dan kolom unit/angka di antaranya | satu produk teridentifikasi; parser khusus diperlukan |
| DB MBO | 3 kolom | Kode Barang, Nama Barang, S. Akhir | 22 SKU setelah baris kategori OTC |

### Cakupan kode Stock terhadap master SKU
- EPM BAC: 117/119 baris kode cocok; `LPRGA` dan `LCROM` belum cocok.
- EPM LSE: semua 135 baris cocok ke kode SKU, tetapi ada **40 baris duplikat identik penuh** (40 kode masing-masing muncul dua kali). File juga mencakup tiga supplier; jangan menjumlahkan baris ganda.
- GMP BAC: 40/41 kode cocok; `MIE` belum cocok.
- GMP LGS: 19/19 kode cocok.
- GMP LSE: 75/164 kode cocok setelah normalisasi prefix; 89 kode tidak ditemukan di master SKU saat ini. Perlu dipastikan apakah master SKU hanya subset produk KCH atau perlu dilengkapi.
- DB MBO: 22/23 baris cocok; `OTC` adalah baris kategori, bukan SKU.
- DB BAC: baris kategori/footer harus dibuang oleh parser; satu kode produk `1001` teridentifikasi pada laporan.

### Batasan metrik inventori
- Hanya EPM Stock yang menyediakan kolom eksplisit UNITBDP.
- GMP Stock memiliki data mutasi pembelian/penjualan/koreksi dan Saldo Akhir, tetapi tidak ada kolom BDP eksplisit pada format yang diperiksa. Jangan menganggap PB/LPB sebagai BDP.
- DB Stock yang diperiksa tidak menunjukkan kolom BDP.
- Snapshot/periode Stock berbeda antar entitas (23, 24 Nov, dan rentang 25-Oct–24-Nov). Tanggal snapshot harus disimpan dan disamakan sebelum membandingkan antar-distributor.
- UOM stock tidak seragam: beberapa file memiliki Sat Std/Sat Trans, EPM tidak menampilkan UOM, dan DB MBO tidak menampilkan UOM. DOI dan Saran PO belum aman dihitung.

## 5. Audit arsitektur importer pada branch

- `Scripts.html` saat ini membaca hanya sheet `P1_FACT` (14 kolom) dan `RAW_DATA_SALES` (25 kolom) dari workbook yang sudah distandardisasi.
- UI memanggil `beginMonthlyDataImport()`, `appendMonthlyDataImportChunk()`, dan `finishMonthlyDataImport()`. Tidak ada parser khusus EPM Daily/Monthly, GMP Daily, DB Daily, atau Stock.
- `finishMonthlyDataImport()` mengganti satu partisi YYYY-MM pada P1_FACT dan RAW_DATA_SALES. Ini bukan mekanisme replace per subdist-periode dan belum memiliki source precedence EPM Daily provisional → EPM Monthly final.
- Proses RAW mengosongkan A:Y pada baris periode lama, lalu menambahkan baris baru di bawah batas YEAR terakhir. Baris kosong dapat tertinggal di tengah; jangan memakai deleteRows/compaction pada RAW tanpa audit formula helper Z+.
- Setelah RAW berubah, refresh INDEX/P2/P34 dilakukan oleh `refreshMantulDashboard()`. Page 1 tetap membaca P1_FACT.
- `RAW_DATA_SALES` tidak memiliki TARGET dan BE. Source-aware importer tidak boleh membangun ulang P1_FACT dari RAW secara buta; nilai TARGET/BE harus dipertahankan atau disediakan dari sumber target terpisah. Di source yang diperiksa, P1_FACT masih di-upload sebagai tabel terstandardisasi bersama RAW.
- Tidak ditemukan alur import Stock, file registry anti-duplikasi, archive file asli, preview terstruktur sebelum publish, atau mapping header per sumber.
- Pesan error `validateRawDatabaseHeaders_()` menyebut A:Z, padahal kontrak aktual 25 kolom A:Y; ini hanya ketidaktepatan pesan, bukan perubahan schema.

## 6. Kontrak implementasi yang direkomendasikan (belum diterapkan)

1. Parser terpisah per tipe sumber; deteksi file tidak boleh hanya mengandalkan nama file.
2. Tahap preview wajib menampilkan jenis sumber, periode/tanggal, entitas, jumlah baris valid/ditolak, jumlah SKU tak dikenal, total Qty/Carton/VAL, transaksi negatif, duplikasi, dan perbedaan terhadap partisi RAW aktif.
3. File registry memakai fingerprint file + sumber + entitas + periode. Upload file identik tidak boleh diimpor dua kali.
4. EPM Daily provisional. EPM Monthly final mengganti hanya entitas EPM + periode yang sama, mempertahankan retur/adjustment. GMP dan DB memakai Daily source.
5. Penggantian per entitas-periode; jangan mengganti seluruh bulan saat hanya satu subdist diimpor.
6. Dedupe harus memakai document/reference number + product/line identity dan atribut pembeda lain; jangan gunakan tanggal+customer+SKU saja, dan jangan gunakan TRX_NUMBER saja.
7. RAW A:Y dipublikasikan melalui staging/backup/rollback; helper Z+ harus tetap utuh. Read model harus mengabaikan baris tanpa YEAR/valid transaction, atau publish dilakukan dengan metode yang tidak meninggalkan blank rows.
8. P1_FACT harus disegarkan dari actuals hasil normalisasi sambil mempertahankan TARGET/BE yang tidak ada pada RAW; definisikan join key dan sumber target sebelum coding.
9. Stock diimpor ke tabel snapshot terpisah, tidak dicampur ke RAW transaksi. Simpan tanggal snapshot, entitas, supplier, SKU code, unit, good stock, BDP (jika tersedia), dan saldo akhir/mutasi sesuai sumber.
10. Hitung DOI/Saran PO hanya setelah konversi unit dan definisi average sales 6 bulan disepakati serta diuji terhadap contoh SKU nyata.

## 7. Keputusan yang masih dibutuhkan sebelum publish

- Klarifikasi 12 transaksi GMP (Rp57.268.764) yang ada di RAW tetapi tidak ada di file GMP Daily pada periode overlap.
- Tetapkan customer code EPM Monthly yang benar untuk RAW; agregat VAL/QTY cocok, tetapi key row-level belum.
- Konfirmasi perlakuan EDPF EPM Daily (bonus/free goods) dan OTHERSB EPM Monthly (budget rows tanpa metrik transaksi).
- Konfirmasi mapping KODE SALUR, PIC, TEAM, SALESMAN, dan SUB_DIST untuk sumber yang tidak menyediakan kolom langsung; gunakan MAPPING TEAM/master, bukan tebakan.
- Tentukan penanganan kode SKU Stock yang tidak ada pada master (khusus GMP LSE).
- Tentukan apakah 40 duplikasi identik Stock EPM LSE harus dibuang sebagai duplikasi file atau punya makna lain (saat ini terlihat persis sama).
- Tentukan sumber/konversi UOM untuk Stock dan apakah DOI/Saran PO hanya dihitung dari entitas yang menyediakan BDP.
- Tentukan cara mempertahankan TARGET/BE saat P1_FACT disegarkan.

## 8. Batas audit

Semua pemeriksaan di atas dilakukan pada file contoh yang diunggah dan source code branch. Tidak ada perubahan pada Google Sheets, RAW_DATA_SALES, INDEX/FACT, Page 1–4, atau deployment. Temuan row-level yang belum cocok harus diklarifikasi sebelum source importer boleh mempublikasikan partisi.
