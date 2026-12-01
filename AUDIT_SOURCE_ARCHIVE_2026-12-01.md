# Audit Arsip Sumber Mantul — 1 Desember 2026

Status: **read-only**. Audit dilakukan terhadap file unggahan `SALES PERFORMANCE DATABASE 2026(1).zip`. Tidak ada perubahan pada Google Sheets aktif, file sumber, Apps Script, atau deployment.

Folder Google Drive yang dibagikan tidak berhasil dibuka melalui koneksi yang tersedia pada sesi ini. Karena itu, hasil di bawah hanya menyatakan apa yang benar-benar diperiksa dari ZIP yang terunggah.

## 1. Isi arsip

| File | Isi yang terdeteksi |
|---|---|
| `SALES PERFORMANCE DATABASE 2026.xlsx` | Database snapshot: RAW 131.066 baris, P1_FACT 14.736 baris, P2/P34 read models, SKU, MAPPING TEAM |
| `DAILY SALES EPM.xlsx` | 3.369 baris detail, BAC dan LSE, tanggal November 2026 |
| `EPM MONTHLY.xls` | 3.768 baris detail, periode Oktober 2026 |
| `!SALES DB.xls` | 1.368 baris detail, distributor MBO dan BAC |
| `!SALES GMP.xls` | 1.717 baris detail, entitas BAC, LGS, LSE |
| `!STOCK EPM.xlsx` | 250 baris produk, snapshot 30 Nov 2026; tersedia UNITBAIK_GOOD dan UNITBDP |
| `!STOCK DB MBO.xlsx` | 21 baris produk, snapshot 30 Nov 2026 |
| `!STOCK DB BAC.xls` | 1 baris produk terisi, snapshot 30 Nov 2026 |
| `!STOCK GMP BAC.xls` | 35 baris produk, periode 1–30 Nov 2026 |
| `!STOCK GMP LGS.xls` | 19 baris produk, periode 1–30 Nov 2026 |
| `!STOCK GMP LSE.xls` | 164 baris produk, periode 1–30 Nov 2026 |

Tidak ditemukan file Stock DB LSE dalam arsip ini.

## 2. Rekonsiliasi sumber penjualan terhadap RAW snapshot

RAW pada workbook snapshot masih memiliki 131.066 baris dan transaksi November sampai 28 Nov 2026. Karena itu, data sumber tanggal 29–30 Nov adalah tambahan terhadap snapshot, bukan bukti kesalahan.

### EPM Daily — hasil paling kuat

- File sumber: 3.369 baris; 1.449 nomor invoice unik.
- Sampai 28 Nov: sumber cocok dengan RAW per cabang pada jumlah baris dan total nilai:
  - EPM BAC: 1.670 baris; Rp1.316.761.919.
  - EPM LSE: 1.430 baris; Rp703.219.764.
- Tambahan tanggal 29–30 Nov: 269 baris, nilai Rp551.490.713:
  - BAC: 118 baris; Rp411.541.974.
  - LSE: 151 baris; Rp139.948.739.

Kesimpulan: EPM Daily merupakan kandidat kuat untuk melengkapi partisi November setelah pemeriksaan key dan mapping terakhir. Jangan menambahkan file EPM Monthly Oktober ke partisi November.

### DB Daily

Kolom nilai pada sumber DB memuat beberapa field diskon dan dua field nilai (`Jumlah` dan `Total`). Pada MBO, field `Total` cocok persis dengan RAW sampai 28 Nov:

- DB MBO: 1.106 baris; `Total` Rp315.856.608, sama dengan RAW.
- Sumber DB MBO memiliki 65 baris tambahan setelah 28 Nov.

DB BAC belum cocok:

- Sumber DB BAC sampai 28 Nov: 177 baris; `Total` Rp23.970.682,24.
- RAW DB BAC: 103 baris; Rp4.128.540.

Kesimpulan: DB MBO dapat diteruskan ke validasi key dan tambahan 29–30 Nov. DB BAC **jangan diimpor** sebelum penyebab perbedaan 74 baris dan nilai diselesaikan. Jangan memilih `Jumlah` sebagai VAL tanpa rekonsiliasi; untuk MBO yang cocok adalah `Total`.

### GMP Daily

Nilai yang diuji adalah `Total(MU)`.

Sampai 27 Nov, ketiga entitas cocok dengan RAW pada jumlah baris dan total nilai:

| Entitas | Baris sumber = RAW | Total sumber = RAW |
|---|---:|---:|
| GMP BAC | 326 | Rp214.825.486 |
| GMP LGS | 574 | Rp111.636.624,96 |
| GMP LSE | 655 | Rp287.670.796,80 |

Pada 28 Nov:
- GMP BAC cocok: 35 baris; Rp53.204.681.
- GMP LGS berbeda: sumber 14 baris/Rp1.861.974; RAW 13 baris/Rp1.782.965.
- GMP LSE berbeda: sumber 23 baris/Rp7.025.828; RAW 16 baris/Rp5.377.673.

Kesimpulan: GMP BAC lolos sampai 28 Nov. LGS dan LSE perlu pemeriksaan transaksi 28 Nov sebelum replace partisi. Jangan menyimpulkan selisih sebagai duplikasi atau missing tanpa membandingkan key detail.

### EPM Monthly Oktober

- 3.768 baris: 3.604 TENDER dan 164 OTHERSB.
- `GROSS_SALES_AMOUNT`: Rp2.993.783.211; QTY 237.680; DPP Rp2.599.586.916.
- Audit sebelumnya menunjukkan 3.604 baris TENDER cocok dengan RAW Oktober pada nilai Rp2.993.783.211.

Aturan sumber tetap: EPM Daily bersifat provisional; EPM Monthly menjadi sumber final untuk periode Oktober yang sama dan menggantikan, bukan ditambahkan di atas, EPM Daily. Perlakuan OTHERSB dan nilai kosong harus tetap mengikuti keputusan eksplisit; jangan mengubah blank menjadi nol secara otomatis.

## 3. Stock — struktur dan batasan

- EPM memiliki tanggal snapshot 30 Nov serta dua ukuran unit: GOOD dan BDP.
- DB MBO dan DB BAC memiliki laporan snapshot 30 Nov dengan layout berbeda.
- GMP BAC, LGS, LSE menggunakan laporan saldo akhir periode 1–30 Nov; layout BAC lebih ringkas daripada LGS/LSE.
- Kode produk tidak seragam: EPM memakai kode pendek, GMP memakai kode berawalan KBO, DB memakai kode distributor seperti 1001 atau kode internal lain.
- Join stock ke SKU harus menggunakan aturan normalisasi kode yang tervalidasi dan UOM; jangan join berdasarkan nama produk saja.
- BDP hanya tersedia secara eksplisit pada file EPM. Jangan mengisi BDP distributor lain dengan nol.
- Stock DB LSE tidak tersedia dalam arsip ini.

Stock belum diintegrasikan ke P34_EVENT_FACT. DOI, BDP, DOI Akhir, dan Saran PO belum boleh dihitung sebelum definisi UOM, tanggal snapshot, dan rumus kebutuhan disepakati.

## 4. Implikasi terhadap proses import

1. Import harus mengganti partisi per subdist-periode, bukan seluruh bulan global.
2. Pertahankan transaksi retur/adjustment bernilai negatif.
3. Deduplikasi harus memakai key detail yang disepakati per sumber; nomor invoice saja tidak unik karena satu invoice dapat berisi beberapa SKU.
4. Simpan file asli, registry import, preview, validasi, log, backup dan rollback.
5. RAW hanya boleh dipublikasikan pada A:Y; helper/formula Z dan seterusnya harus dipertahankan.
6. Jangan memakai importer bulanan lama untuk file sumber mentah ini. Importer tersebut hanya menerima workbook standar P1_FACT + RAW_DATA_SALES dan bukan parser untuk file DB/GMP/EPM.

## 5. Keputusan operasional

- File 30 Nov belum diimpor ke RAW; tetap menjadi sumber untuk proses impor terkontrol.
- Tidak ada perubahan pada spreadsheet aktif atau read models selama audit ini.
- Prioritas klarifikasi: DB BAC; GMP LGS/LSE tanggal 28 Nov; pemetaan field customer/SKU/kode salur dan aturan nilai untuk tiap distributor.
- Setelah partisi lolos rekonsiliasi, baru buat importer source-aware dan preview sebelum publish.
