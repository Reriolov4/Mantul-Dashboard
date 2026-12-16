# Jurnal Pekerjaan Mantul Dashboard — 2026-12-17

## Catatan keputusan dan progres

### 1. Page 4 — Stock Monitoring
- Meninjau implementasi saat ini pada `Page4.html`, `Page4Scripts.html`, dan `Page4StockService.gs`.
- Stock Monitoring saat ini merupakan section terpisah dari dua matrix Sales Page 4. Tabel sudah memiliki horizontal scrolling dan filter sumber, mapping SKU, serta pencarian.
- Service saat ini membaca hanya snapshot aktif melalui `MANTUL_STOCK_ACTIVE_SNAPSHOT`; tidak menggabungkan snapshot historis.
- User mengonfirmasi bahwa pembagian `QTY / UOM` menghasilkan satuan karton yang valid.
- Disepakati bahwa Stock In Karton harus ditampilkan untuk membaca saldo fisik per Subdist; BDP dan Closing Stock juga dikonversi ke karton.
- Disepakati bahwa Saran PO harus dibulatkan ke atas (whole carton).

### 2. Aturan master SKU
- Harga harus diambil dari Sheet SKU dengan lookup exact berdasarkan `ITEM_CODE`.
- HARGA = 0 merupakan penanda SKU tidak aktif menurut user; SKU tersebut tidak boleh diberi rekomendasi PO.
- Harga nol bukan nilai kosong dan tidak boleh diganti dengan estimasi.
- Dasar satuan HARGA belum dikunci untuk perhitungan Stock Value. Jangan menghitung Stock Value sebelum basis harga dipastikan.

### 3. Desain tabel yang disepakati
Stock Monitoring menggunakan tabel tersendiri; dua matrix Sales Page 4 tetap dipertahankan tanpa penambahan kolom yang membuatnya melebar.
Kolom yang direncanakan:
Subdist/Entity | Kode Item | Nama SKU | Good Stock (Karton) | BDP (Karton) | Closing Stock (Karton) | HARGA SKU | DOI | DOI Akhir | Saran PO (Karton).

Konversi dilakukan pada setiap baris sumber terlebih dahulu sebelum penjumlahan lintas baris/UOM. Simpan data Qty dan UOM sumber untuk audit meskipun tidak semuanya ditampilkan di tabel utama.

### 4. Rumus rancangan — menunggu parameter final
- Good Stock Karton = Good Stock Qty / UOM.
- BDP Karton = BDP Qty / UOM.
- Closing Stock Karton = Closing Stock Qty / UOM, sepanjang kolom Closing Stock memang saldo independen dari sumber; jangan otomatis menjumlahkan Good Stock + BDP tanpa memastikan definisi sumber.
- Avg Daily Sales Karton = total CARTON penjualan enam bulan / basis jumlah hari yang disepakati.
- DOI = Good Stock Karton / Avg Daily Sales Karton.
- DOI Akhir = (Good Stock Karton + BDP Karton) / Avg Daily Sales Karton.
- Saran PO Karton = MAX(0, CEILING((Avg Daily Sales Karton × Target DOI) − Good Stock Karton − BDP Karton, 1)).
- Bila Avg Daily Sales = 0, DOI ditampilkan sebagai —/N/A dan tidak dibuat rekomendasi PO otomatis.
- Target DOI dan basis hari (kalender/aktif jual) belum diberikan; jangan hardcode.

### 5. Kinerja Page 2–4
Catatan pengukuran terakhir menunjukkan pembacaan data masih menjadi bottleneck:
- Page 2 initial ±2,154 ms; filter ±19.7–21.8 detik.
- Page 3 initial ±33.4 detik; filter ±18–24 detik.
- Page 4 initial ±51.6 detik; filter ±68.8–110.8 detik.
Akar masalah utama adalah full-sheet reads. P2 masih membaca full `P2_OUTLET_FACT` saat cache miss; P3/P4 membaca full `P34_EVENT_FACT`. Pekerjaan optimasi berikutnya harus mengurangi volume baca dengan partition/pre-aggregation dan tetap menjaga parity angka.

### 6. Guardrails
- Page 1 dan filter yang sudah disetujui tetap dikunci.
- Jangan mengubah dua matrix Page 4 yang sudah ada selain kebutuhan perbaikan yang benar-benar terbukti.
- Sales tetap bersumber dari RAW_DATA_SALES; Stock tetap dari snapshot Drive aktif.
- Jangan mengulang import/refresh Stock atau cleanup tanpa alasan yang spesifik.
- Belum ada perubahan kode Stock/DOI/PO pada catatan ini; ini adalah keputusan desain dan work order, bukan klaim implementasi selesai.

### 7. Estimasi progres
Estimasi kerja fungsional: sekitar 80–85%. Ini bukan persentase kesiapan rilis. Sisa pekerjaan mencakup integrasi Stock yang kritis, validasi angka, serta optimasi performa Page 2–4 yang belum memenuhi target. Dashboard belum boleh dinyatakan final sebelum seluruh pemeriksaan tersebut lolos.
