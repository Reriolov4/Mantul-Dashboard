# FACT Compaction — Fixture Test Report

Tanggal: 2 Desember 2026  
Status: LOCAL ALGORITHM TEST — bukan pengujian Apps Script/Google Sheets.

## Ruang lingkup

Pengujian dilakukan pada JavaScript terisolasi dengan fixture kecil. Tidak ada koneksi ke Spreadsheet produksi dan tidak ada fungsi Apps Script yang dijalankan. Tidak ada RAW, INDEX, FACT, Script Properties, cache, trigger, atau deployment yang disentuh.

## Fixture dan hasil

- Input: 8 baris.
- Key P2: A:N, diserialisasi memakai `JSON.stringify`, mengikuti definisi builder.
- Key P34: A:N + Q:R, diserialisasi memakai `JSON.stringify`, mengikuti definisi builder.
- Input sengaja menempatkan key berulang pada posisi/batch berbeda.
- Ukuran batch merge kecil (P2=3, P34=2) agar grup mudah melintasi batas batch.

| Pemeriksaan | Hasil |
|---|---:|
| Input rows | 8 |
| P2 output rows | 6 |
| P2 duplicate groups after merge | 0 |
| P34 output rows | 6 |
| P34 duplicate groups after merge | 0 |
| Input VAL | 55 |
| Output VAL P2/P34 | 55 |
| Input CARTON | 14 |
| Output CARTON P2/P34 | 14 |
| Input SOURCE ROWS | 8 |
| Output SOURCE ROWS P2/P34 | 8 |

## Semantik key

Lulus:
- number `123` berbeda dari string `"123"`.
- `null` berbeda dari string kosong `""`.
- delimiter di dalam nilai tidak menyebabkan collision karena key memakai JSON array, bukan gabungan string delimiter.
- karakter Unicode stabil.
- Date JavaScript dan string ISO identik setelah `JSON.stringify` (Date diserialisasi menjadi string ISO). Ini adalah perilaku key builder saat ini dan harus dipertahankan; jangan mengubahnya diam-diam.

## Checkpoint dan retry

Lulus pada simulasi:
1. Output ditulis pada offset deterministik.
2. Simulasi crash setelah write tetapi sebelum checkpoint.
3. Retry menulis ulang offset yang sama; output tidak bertambah/terduplikasi.
4. Simulasi checkpoint committed, lalu restart dari input/output cursor tersimpan.
5. Pergantian phase ke VERIFY mempertahankan output yang sama.

## Kesimpulan

Logika fixture mendukung pendekatan sort + streaming merge dengan carry lintas batch dan deterministic overwrite. Hasil agregat VAL, CARTON, SOURCE ROWS tetap terjaga dan output key unik.

## Batas pengujian / gerbang berikutnya

Ini belum menguji:
- Google Sheets `Range.sort()` pada volume 91k/125k baris.
- Batas waktu, memori, kuota, dan ukuran helper key di Apps Script.
- Atomisitas/ketahanan Script Properties + Spreadsheet service pada kegagalan nyata.
- Fault injection runtime Apps Script atau parity dashboard.

Sebelum source patch, tahap berikutnya adalah memperkeras fault-injection model dan memutuskan format helper key yang aman untuk sel Google Sheets. Setelah itu benchmark sort hanya pada salinan workbook, bukan produksi. Candidate builder tetap staging-only dan tidak boleh publish otomatis.
