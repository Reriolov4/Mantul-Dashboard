# MANTUL FACT GLOBAL COMPACTION — TECHNICAL DESIGN
Tanggal: 2 Desember 2026
Status: DESIGN ONLY — belum ada source code/runtime/data yang diubah.

## 1. Tujuan dan batasan

Menghasilkan P2_OUTLET_FACT dan P34_EVENT_FACT dengan key grain global unik, tanpa mengubah definisi agregasi, tanpa menyentuh FACT live selama build/validasi, dan dapat dilanjutkan setelah Apps Script execution berhenti.

Sumber kebenaran tetap P2_EVENT_INDEX yang sudah lulus parity terhadap RAW_DATA_SALES A:Y. Kompaksi ini tidak mengubah RAW_DATA_SALES, P2_EVENT_INDEX, P1_FACT, TARGET/BE, master SKU, atau mapping.

Snapshot audit saat desain:
- Source rows: 131.066
- Source VAL: 82.291.669.885,81
- P2_OUTLET_FACT: 91.380 physical rows, 91.333 unique keys (47 duplicate groups / 47 extra rows)
- P34_EVENT_FACT: 125.527 physical rows, 125.506 unique keys (21 duplicate groups / 21 extra rows)
- P34 CARTON: 144.832,14
Angka di atas adalah baseline audit 2 Desember, bukan konstanta; implementasi wajib membaca ulang baseline aktual.

## 2. Grain dan aturan agregasi — tidak boleh berubah

### P2_OUTLET_FACT
- Key: A:N, sama persis dengan builder yang ada (JSON.stringify(r.slice(0,14))).
- Dimensi output: A:N dipertahankan.
- Agregasi: O = SUM(VAL), P = SUM(SOURCE ROWS).
- Kolom header dan urutannya harus identik dengan PAGE2_FACT_HEADERS_.

### P34_EVENT_FACT
- Key: A:N + Q:R, sama persis dengan builder (JSON.stringify(r.slice(0,14).concat(r.slice(16,18)))).
- Dimensi output: A:N dan Q:R dipertahankan.
- Agregasi: O = SUM(VAL), P = SUM(CARTON), S = SUM(SOURCE ROWS).
- Kolom header dan urutannya harus identik dengan PAGE34_FACT_HEADERS_.

Jangan mengganti definisi key dengan trim, uppercase, normalisasi tanggal, atau konversi tipe. Perbaikan harus menggabungkan hanya key yang sama menurut definisi builder saat ini.

## 3. Arsitektur kompaksi yang diusulkan

Gunakan sheet staging khusus dengan prefix baru, tidak memakai ulang nama sheet temporary bootstrap:
- P2: staging rows + helper key, output staging.
- P34: staging rows + helper key, output staging.
- Status/checkpoint disimpan di Script Properties dengan namespace terpisah, misalnya MANTUL_COMPACT_*.
Nama final dan skema property ditetapkan saat implementasi setelah pemeriksaan benturan nama sheet/property.

Tahapan state machine:
1. PREFLIGHT: ambil ScriptLock; pastikan tidak ada bootstrap/import/refresh yang sedang BUILDING; snapshot source ID, INDEX row count, source revision, headers, source rows, VAL, dan CARTON (P34). Verifikasi index COMPLETE dan revision cocok.
2. COPY: salin FACT aktif ke staging khusus per batch tetap, tambahkan helper key persis dari definisi grain. FACT live hanya dibaca.
3. SORT: sort seluruh data staging berdasarkan helper key dalam satu operasi server-side; jangan menganggap durasinya aman sebelum benchmark salinan.
4. MERGE: baca staging dalam batch; gabungkan key identik, simpan carry key + agregat saat batas batch memotong satu grup. Tulis grup yang sudah tertutup ke output staging.
5. VERIFY: scan output staging bertahap; pastikan unique key count = output rows, headers sama, tidak ada key kosong yang tak valid, SOURCE ROWS sama, VAL sama, CARTON P34 sama. Lakukan rekonsiliasi bulanan dan validasi total sumber.
6. READY: tandai candidate siap publish; tidak otomatis mengganti FACT live.
7. PUBLISH: hanya setelah persetujuan pengguna eksplisit. Simpan backup FACT lama; publish staging dengan rollback jika rename/property update gagal. Pertahankan backup sampai smoke test dashboard lulus.

## 4. Checkpoint dan idempotensi

Checkpoint minimal:
- operation ID / schema version
- phase
- source spreadsheet ID, source revision, source last row dan source row count
- source FACT name + snapshot row count + header fingerprint
- input cursor (baris berikutnya)
- output cursor (baris output berikutnya)
- carry key dan agregat lengkap
- running SOURCE ROWS, VAL, CARTON
- jumlah unique/output rows
- status dan timestamp

Aturan kritis:
- COPY menulis ke rentang deterministik berdasarkan offset sumber; retry meng-overwrite rentang yang sama.
- SORT bersifat idempotent; bila eksekusi berhenti sebelum checkpoint SORT tersimpan, sort boleh diulang.
- MERGE selalu menghitung ulang satu batch dari input cursor terakhir yang sudah committed. Output batch ditulis mulai output cursor yang tersimpan; jika checkpoint gagal setelah setValues berhasil, retry meng-overwrite rentang output yang sama, bukan append. Cursor dan carry baru hanya dianggap committed setelah write + flush + penyimpanan state.
- Sebelum melanjutkan, validasi bahwa sheet staging dan snapshot sumber masih sesuai checkpoint. Jika tidak cocok, hentikan dengan status ERROR; jangan menebak offset.
- Jangan menghapus staging/backup otomatis saat error. Sediakan fungsi inspect/resume/abort yang hanya menghapus artefak operasi setelah identitas operasi diverifikasi.

Catatan: penyimpanan checkpoint di Script Properties dan write sheet bukan transaksi atomik. Pola deterministic overwrite + checkpoint-after-write mengurangi risiko duplikasi, tetapi perlu fault-injection test pada salinan untuk membuktikan perilaku saat terputus di setiap batas operasi.

## 5. Risiko dan gerbang benchmark

Sort global adalah kandidat pertama, bukan keputusan performa final:
- Ukur durasi Range.sort() pada salinan workbook dengan volume mendekati 91k dan 125k rows.
- Ukur ukuran helper key maksimum dan pastikan tidak melampaui batas teks sel Google Sheets.
- Ukur copy, sort, merge, verify, jumlah eksekusi trigger, dan total runtime.
- Pastikan sorting pada helper key membuat seluruh key identik bersebelahan. Urutan internal baris dengan key sama tidak penting; penjumlahan numerik harus dibandingkan memakai toleransi yang sudah digunakan sistem.
- Jika sort tidak stabil dari sisi waktu/kuota, evaluasi hash-bucket: partisi deterministik berdasarkan hash key, tetap bandingkan full key untuk mengatasi collision, proses bucket satu per satu dengan Map terbatas. Jangan menggunakan hash sebagai identitas final tanpa pembandingan full key.
- Jangan mengimplementasikan sort + merge ke produksi sebelum benchmark lulus.

## 6. Validasi hasil dan publish gate

Untuk kedua FACT:
- Header dan urutan kolom persis.
- outputRows = uniqueKeyCount; duplicateGroups = 0; duplicateExtraRows = 0.
- SOURCE ROWS sama dengan source index count.
- VAL sama dengan baseline sumber dalam toleransi numerik.
- P2 tidak mengubah semantik/urutan dimensi A:N.
- P34 CARTON sama; dimensi Q:R tetap identik.
- Rekonsiliasi per bulan: source rows dan VAL (serta CARTON P34) cocok.
- auditMantulFactGrainReadOnly() lulus pada candidate.
- Smoke test read-only agregat Page 2, Page 3, Page 4 dibandingkan hasil sebelum kompaksi untuk filter/tahun/periode yang sama. Perbedaan hanya boleh pada jumlah baris fisik FACT; angka dashboard wajib sama dalam toleransi.
- Status source revision tidak berubah selama kompaksi. Jika berubah, candidate dibatalkan dan harus dibangun ulang dari source revision baru.

Publish tidak dilakukan otomatis pada akhir VERIFY. READY dan PUBLISH adalah aksi terpisah.

## 7. Perbaikan permanen semua jalur pembentuk FACT

Setelah compaction engine terbukti:
- Bootstrap: setiap batch boleh membentuk partial aggregate, tetapi harus masuk global merge sebelum VERIFY/PUBLISH. Tidak boleh pack partial maps secara langsung menjadi FACT final.
- Incremental append: jangan append partial Map ke live FACT tanpa global key reconciliation. Untuk sementara, jalur incremental harus mengembalikan NEEDS_COMPACTION/NEEDS_FULL_BUILD atau menjalankan merge staging yang sama.
- Monthly refresh: prefix historis + tail bulan baru harus menjalani global uniqueness check sebelum publish. Jika duplikat historis masih ada, monthly refresh tidak boleh menyatakan FACT unik hanya karena tail bulan itu terkompaksi.
- Tambahkan global uniqueness guard sebagai syarat sebelum status COMPLETE/publish.
- Hindari perubahan kontrak Page 2–4 dan definisi bisnis saat patch ini.

## 8. Rencana pengujian wajib pada salinan

1. Fixture kecil dengan key sama di batch berbeda, termasuk grup yang melintasi batas batch.
2. Fixture dengan null, string kosong, angka, teks angka, Date, delimiter di dalam nilai, dan karakter Unicode; pastikan helper key tidak menimbulkan collision.
3. Fault injection setelah write output sebelum checkpoint, setelah checkpoint, dan saat pergantian phase; resume harus menghasilkan output identik tanpa duplicate.
4. Sort benchmark pada salinan volume penuh.
5. Candidate P2/P34 full parity + uniqueness.
6. Dashboard output parity Page 2–4.
7. Uji publish gagal dan rollback; pastikan FACT lama kembali dengan status STALE/ERROR yang jelas dan backup tetap ada.

## 9. Larangan sampai semua gerbang lulus

- Jangan menjalankan bootstrap, rebuild, import, refresh, atau compaction terhadap spreadsheet produksi untuk tujuan membersihkan duplicate.
- Jangan menghapus/merge baris FACT live secara manual.
- Jangan mengubah RAW, INDEX, P1_FACT, TARGET/BE, master SKU atau mapping.
- Jangan publish candidate hanya karena row count/VAL cocok; uniqueness dan dashboard parity wajib lulus.
- Pengguna tetap melakukan deployment Web App secara manual bila nanti diperlukan.
