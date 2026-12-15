# MANTUL DASHBOARD — HANDOFF TERBARU

> **Pembaruan:** catatan status rebuild dan pekerjaan lanjutan setelah 16:48 tanggal 15 Desember 2026 telah dipindahkan ke [HANDOFF LANJUTAN](MANTUL_HANDOFF_LANJUTAN_2026-12-15.md). Gunakan dokumen lanjutan tersebut sebagai sumber instruksi operasional terbaru; bagian di bawah ini dipertahankan sebagai riwayat proses rebuild.

Tanggal: 15 Desember 2026
Branch aktif: `perf/page2-single-pass`
Repository: https://github.com/Reriolov4/Mantul-Dashboard

## Tujuan aktif
Menyelesaikan rebuild penuh sheet turunan dari `RAW DATA SALES` terbaru yang sudah dikoreksi manual, terutama duplikasi `CUSTOMER_CODE`. Jangan memperpanjang pekerjaan dengan perubahan yang tidak diperlukan.

## Sumber dan cakupan
- Sumber utama: `RAW DATA SALES` (data historis 2025–2026; pengguna menyatakan sumber terbaru sudah benar).
- Pipeline: `RAW DATA SALES → P2_EVENT_INDEX → P2_OUTLET_FACT → P34_EVENT_FACT`.
- Ketiga sheet turunan telah dikosongkan baris datanya secara manual; header/struktur tetap dipertahankan.
- Jangan mengubah `RAW DATA SALES`, `P1_FACT`, sheet stock, UI Page 1/Page 2, atau kalkulasi lain yang tidak terkait.

## Kondisi proses terakhir yang terkonfirmasi
Log 15:34:11:
```json
{"ok":true,"status":"IN_PROGRESS","phase":"INDEX_VERIFY","offset":5000,"sourceRows":134969,"completedSourcePercent":3.7,"chunkCount":0,"packedRows":0,"triggerCount":1,"lastError":""}
```
Makna: tahap `INDEX_COPY` selesai; proses berlanjut ke `INDEX_VERIFY`. Persentase 3,7% adalah progres verifikasi, bukan kemunduran copy. Satu trigger lanjutan terdaftar dan belum ada lastError.

Sebelumnya:
- 15:28:18 — `INDEX_COPY`, offset 102.500/134.969 (75,9%).
- 15:28:45 — continuation manual gagal memperoleh lock karena proses lain menahan lock.
- 15:31:46 — `INDEX_COPY`, offset 127.500/134.969 (94,5%).
- 15:34:11 — masuk `INDEX_VERIFY`, offset 5.000.

## Fungsi pemantauan dan kendali
- Status: `getMantulDashboardBuildStatus()`
- Lanjut manual hanya jika status dan kondisi trigger menunjukkan memang diperlukan: `mantulContinueDashboardBuild()`
- Mulai ulang penuh hanya bila tidak ada build aktif/checkpoint yang valid: `rebuildMantulAllIndexesVerified()`

PENTING: Saat ini jangan menjalankan continuation manual berulang kali. Biarkan trigger otomatis bekerja, lalu cek status. Jangan hapus sheet, header, checkpoint, atau trigger saat build berjalan. Jangan menjalankan rebuild kedua secara paralel.

## Maintenance Gate
Patch aktif di `MaintenanceGateAdapter.gs` pada branch aktif:
- Commit `6499dcbf896c7069f834589a926ff972d62d2b84`
- Mengizinkan continuation MANUAL/TRIGGER hanya untuk sesi BUILD BOOTSTRAP yang sudah terdaftar dan aktif ketika fase `MAINTENANCE_READY`.
- Tidak membuka akses dashboard, import, atau build session jenis lain.
- GitHub Actions run #1562 (`49495647254`) selesai sukses dan melakukan `clasp push --force`.

## Tahap pipeline yang harus dipantau
`INDEX_INIT → INDEX_COPY → INDEX_VERIFY → P2_INIT → P2_BUILD → P2_PACK_INIT → P2_PACK → P2_VERIFY → P34_INIT → P34_BUILD → P34_PACK_INIT → P34_PACK → P34_VERIFY → FINALIZE`.

## Kriteria selesai
1. Build mencapai status selesai/idle normal tanpa error.
2. Ketiga sheet turunan terisi dari sumber terbaru.
3. Verifikasi jumlah baris dan integritas data berhasil.
4. Pastikan Q (SKU, cakupan p34) dan R (SUB_DIST dari RAW_DATA_SALES kolom P) pada P2_EVENT_INDEX tetap sesuai kebutuhan P3/P4.
5. P1_FACT dan data sumber tidak berubah.

## Prinsip kerja mulai sekarang
Baca log aktual → tentukan satu tindakan → lakukan hanya yang diperlukan → verifikasi. Jangan mengulang audit/patch tanpa bukti error baru. Pengguna menjalankan fungsi Apps Script di editor; asisten menangani inspeksi/perubahan GitHub dan sinkronisasi melalui workflow bila diperlukan. Jangan pernah mengklaim fungsi Apps Script sudah dijalankan oleh asisten.
