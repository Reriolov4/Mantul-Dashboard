# Jurnal Pekerjaan Mantul Dashboard — Page 4
Tanggal: 21 Desember 2026
Repository: Reriolov4/Mantul-Dashboard
Branch: perf/page2-single-pass

## Tujuan
Melanjutkan penyempurnaan Page 4 agar Value Stock dan Saran PO menggunakan harga satuan EPM valid terbaru, tanpa mengubah rumus DOI yang sudah disepakati.

## Kondisi kode terakhir yang diperiksa
- `Page4StockService.gs` masih mengambil `HARGA` dari SKU Master dan menghitung Value Stock = Stock QTY × HARGA.
- `Page4Service.gs` mengambil nilai stock dari hasil `getPage4StockMonitoringUngated_()`; DOI = Good Stock Value / AVG 6M × 30.
- Saran PO saat ini mengubah nilai AVG 6M menjadi karton dengan harga karton = SKU UOM × SKU Master HARGA.
- Workflow `.github/workflows/deploy-apps-script.yml` menjalankan syntax validation, test importer, test Page 4 stock value/PO, kemudian `clasp push --force` menggunakan secrets `CLASP_CREDENTIALS` dan `SCRIPT_ID`.

## Kesepakatan bisnis (jangan diubah)
1. Stock QTY bersatuan pcs/unit.
2. Value Stock = Stock QTY (pcs) × harga satuan EPM valid terbaru.
3. Harga karton = UOM × harga satuan EPM valid terbaru.
4. DOI yang sudah ada tetap: Good Stock Value / AVG 6M × 30.
5. Harga terbaru dipilih berdasarkan periode EPM paling akhir yang valid, bukan harga tertinggi secara numerik.
6. Jika harga EPM BAC dan LSE pada periode terbaru bertentangan, tandai SKU REVIEW; jangan dirata-ratakan.
7. SKU tanpa harga EPM valid ditandai REVIEW sendiri; SKU lain tetap diproses.
8. Jangan gunakan SKU Master HARGA sebagai sumber utama Value Stock.

## Temuan penting
- File audit `PAGE4_VALID_EPM_2026.csv` berhasil dibaca: 1.058 baris, dengan kolom `KODE_SKU`, `PRODUK`, `BULAN`, `HARGA_EPM_BAC_LEVEL`, `HARGA_EPM_LSE_LEVEL`, `HARGA_SATUAN_EPM_VALID`, `UOM_KARTON_VALID`, `STATUS_HARGA`, dan kolom audit lainnya.
- File tersebut merupakan hasil audit terpisah; belum terbukti tersedia sebagai sheet aktif atau file Drive yang bisa dibaca Apps Script saat runtime.
- Karena itu belum aman menghubungkan file lokal audit langsung ke perhitungan web app. Diperlukan sumber runtime yang stabil untuk lookup harga EPM per KODE_SKU dan periode.

## Status pekerjaan sesi ini
- Pemeriksaan kode dan workflow deploy selesai.
- Belum ada perubahan pada file runtime Page 4.
- Belum ada commit kode fitur, push, atau deploy fitur ke Apps Script.
- Jurnal ini merekam kondisi dan keputusan agar sesi berikutnya bisa melanjutkan tanpa mengulang audit.

## Langkah berikutnya (prioritas)
1. Pastikan lokasi sumber EPM runtime yang tersedia di database/Google Sheets (nama sheet, header, serta key SKU dan periode). Jangan mengasumsikan file audit lokal sudah ada di spreadsheet.
2. Bangun lookup harga terbaru per KODE_SKU dengan validasi konflik BAC/LSE dan status REVIEW per SKU.
3. Terapkan lookup ke stock valuation; pertahankan seluruh quantity/carton conversion dan rumus DOI.
4. Samakan harga karton Saran PO dengan UOM × latest valid EPM unit price.
5. Perbarui test `scripts/test-page4-stock-value.js` dan jalankan seluruh validasi workflow.
6. Setelah test lolos, push perubahan source ke branch `perf/page2-single-pass`; workflow akan melakukan `clasp push --force`. Verifikasi status GitHub Actions sebelum meminta user mengecek web app.

## Catatan untuk sesi berikutnya
Jangan membuat dashboard baru atau mengubah rumus DOI. Lanjutkan dari kode branch di atas. Jangan mengklaim web app sudah diperbarui sebelum workflow deploy berhasil.


## Update 21 Desember 2026 — Estimasi AVG Karton Page 4

- Menambahkan `avg3Carton` dan `avg6Carton` pada hasil agregasi SKU.
- Rumus estimasi: `AVG Karton = AVG Value / (Harga Satuan × UOM)`.
- Harga karton untuk konversi saat ini diambil dari `SKU Master HARGA × UOM`, mengikuti sumber harga yang sudah dipakai modul Stock Page 4. Angka ini adalah estimasi analisis; bukan klaim carton historis yang presisi ketika harga berubah antarbulan.
- Menampilkan kolom AVG 3M (KARTON) dan AVG 6M (KARTON) pada level SKU, Brand, SBU, dan Grand Total.
- Rumus Saran PO yang ada dipertahankan: target kebutuhan 45 hari berdasarkan AVG 6M Value dibagi harga karton, lalu dikurangi Stock in Carton. Secara matematis ekuivalen dengan AVG 6M Karton × 45/30 − Stock Karton.
- DOI dan DOI Akhir tidak diubah.
- Commits: `898b662` (service calculation), `1590f42` (matrix display).
- Workflow Apps Script untuk commit terakhir #1743 masih queued saat jurnal ini diperbarui; deployment belum dikonfirmasi.
