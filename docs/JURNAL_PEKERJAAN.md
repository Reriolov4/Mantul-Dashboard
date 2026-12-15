# JURNAL PEKERJAAN — MANTUL DASHBOARD

> **Lanjutan jurnal:** seluruh kegiatan setelah bootstrap selesai, perbaikan publisher Desember, hasil CI, dan clasp push dicatat pada [JURNAL LANJUTAN](JURNAL_LANJUTAN_2026-12-15.md). Dokumen ini dipertahankan sebagai riwayat tahap rebuild.

Tanggal mulai jurnal baru: 15 Desember 2026
Repository: https://github.com/Reriolov4/Mantul-Dashboard
Branch: `perf/page2-single-pass`

## 15 Desember 2026 — Restart rebuild sheet turunan
**Target:** membangun ulang sheet turunan sepenuhnya dari `RAW DATA SALES` terbaru yang sudah dikoreksi pengguna.

**Konteks dan keputusan**
- Pengguna telah memperbaiki duplikasi `CUSTOMER_CODE` secara manual di RAW terbaru.
- Baris data pada `P2_EVENT_INDEX`, `P2_OUTLET_FACT`, dan `P34_EVENT_FACT` telah dikosongkan; header/struktur dipertahankan.
- Tidak perlu menghapus sheet. Jangan mengubah RAW, P1_FACT, stock, maupun UI/kalkulasi Page 1 dan Page 2.
- Pipeline yang dijalankan: `RAW DATA SALES → P2_EVENT_INDEX → P2_OUTLET_FACT → P34_EVENT_FACT`.

**Maintenance Gate**
- Kendala awal: `MAINTENANCE_GATE_CLOSED:MAINTENANCE_READY`.
- Patch bootstrap admission sebelumnya belum mengakomodasi continuation MANUAL.
- Kendala berikutnya: `MAINTENANCE_GATE_BUILD_CONTINUATION_CLOSED:MAINTENANCE_READY`.
- Patch lanjutan dibuat pada `MaintenanceGateAdapter.gs`, commit `6499dcbf896c7069f834589a926ff972d62d2b84`: continuation MANUAL/TRIGGER dibolehkan hanya untuk sesi BOOTSTRAP BUILD yang sudah terdaftar dan aktif pada `MAINTENANCE_READY`.
- GitHub Actions run #1562 / `49495647254` selesai dengan conclusion `success`; workflow menjalankan `clasp push --force`.

**Progress runtime yang dilaporkan pengguna**
| Waktu | Tahap | Offset / progres | Catatan |
|---|---|---:|---|
| 15:28:18 | INDEX_COPY | 102.500 / 134.969 (75,9%) | IN_PROGRESS, trigger 1, tanpa lastError |
| 15:28:45 | — | — | Continuation manual gagal memperoleh lock; proses lain memegang lock |
| 15:31:46 | INDEX_COPY | 127.500 / 134.969 (94,5%) | IN_PROGRESS, trigger 1, tanpa lastError |
| 15:34:11 | INDEX_VERIFY | 5.000 (3,7%) | INDEX_COPY selesai; masuk verifikasi, trigger 1, tanpa lastError |

**Keputusan operasional terakhir**
- Jangan jalankan continuation manual berulang kali ketika trigger otomatis masih terdaftar/berjalan.
- Jangan menghapus sheet, header, checkpoint, atau trigger.
- Pantau menggunakan `getMantulDashboardBuildStatus()`.
- Jalankan `mantulContinueDashboardBuild()` hanya jika status berikutnya membuktikan trigger tidak melanjutkan dan sesi build masih valid.
- Jangan memulai rebuild kedua selama sesi aktif.

**Pekerjaan berikutnya**
1. Pantau sampai `INDEX_VERIFY` selesai.
2. Ikuti fase P2 dan P34 sesuai status aktual.
3. Setelah FINALIZE, verifikasi row count, struktur, dan integritas ketiga sheet turunan.
4. Pastikan P2_EVENT_INDEX kolom Q=SKU (cakupan p34) dan R=SUB_DIST (RAW_DATA_SALES kolom P) tetap terisi benar.
5. Laporkan hasil akhir sebelum melakukan perubahan lain.

## Aturan pencatatan
Catat waktu, fungsi yang dijalankan, log/status aktual, perubahan kode/commit, hasil workflow, dan tindakan berikutnya. Pisahkan fakta terverifikasi dari dugaan. Jangan menyatakan build sukses sebelum status akhir dan verifikasi data tersedia.
