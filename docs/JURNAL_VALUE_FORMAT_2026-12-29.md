# Mantul Dashboard — Jurnal Perubahan Format VALUE

Tanggal: 29 Desember 2026
Branch: `perf/page2-single-pass`

## Perubahan
- Format angka VALUE pada Page 2 untuk nilai bersatuan juta-juta rupiah (`M`, nilai >= 1 miliar) kini menampilkan tepat 3 angka desimal.
- Contoh: Rp6.835.447.189,81 ditampilkan sebagai `6,835 M` sesuai locale Indonesia.
- Format `Jt`, `Rb`, dan angka di bawahnya tetap menggunakan 2 angka desimal.
- Perubahan hanya pada formatter presentasi `p2FmtValue` di `Page2Scripts.html`; tidak mengubah nilai sumber, agregasi, perhitungan, RAW_DATA_SALES, P1, atau P1_FACT.
- Page 1 tidak disentuh. Branch aktif saat ini memuat Page 2 dan Page 3; tidak ada file/runtime Page 4 pada tree branch ini, sehingga tidak dibuat perubahan Page 4 yang tidak tersedia.

## Verifikasi
- Perubahan dibatasi pada formatter VALUE Page 2 dan mempertahankan formatter metrik AO/EC.
- GitHub Actions workflow deploy-apps-script.yml akan menjalankan validasi sintaks JavaScript, kontrak tiga halaman, lalu `clasp push --force` setelah commit.
