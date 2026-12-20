# Catatan revisi artikel

## Berkas utama
- mainTemplate_JIKI.tex: naskah revisi pada nama file semula.
- referensi_revisi.bib dan referensi.bib: pustaka untuk kompilasi.
- audit_data_artikel.py dan audit_data_artikel.json: rekonstruksi audit duplikasi.

## Bukti dan batasannya
Audit membaca file MP3 dan urutan tabel fitur Model 3. Untuk split seimbang 100/100, skrip merekonstruksi keanggotaan train/test dengan permutasi MT19937 legacy seed 42. Pengacakan akhir urutan train/test tidak mengubah keanggotaan. Awalan didefinisikan dengan pola angka-tanda hubung-angka. Dengan definisi ini terdapat 35 awalan, dan 27 awalan pada test semuanya muncul pada train. Angka 28 pada audit awal berbeda; definisi awalan audit awal tidak tersedia. Awalan belum terbukti sebagai identitas responden atau sesi.

Hasil model dan benchmark dalam naskah tetap merupakan hasil historis. Tidak dilakukan pelatihan ulang ensemble atau pengujian mikrofon. Upaya menyiapkan dependensi scikit-learn dan LightGBM terhambat akses jaringan ke PyPI. Protokol lanjutan dalam naskah belum menghasilkan metrik baru. Naskah belum siap dianggap memenuhi seluruh P0.

## Informasi yang perlu diisi penulis
1. Konfirmasi jumlah responden dan ruangan, perangkat, jarak, durasi, kondisi perekaman, prosedur label, serta persetujuan dan kebijakan akses/retensi. Jangan mengisi dengan perkiraan.
2. Verifikasi identitas sesi/sumber dan lakukan pemeriksaan fingerprint serta anotasi konflik. Gunakan dua penilai independen untuk mengukur kesepakatan.
3. Jalankan perbandingan model dan ablation pada fold kelompok yang sama. Simpan hasil per fold dan prediksi berpasangan; tentukan parameter hanya dari data pengembangan. Kumpulkan sesi baru untuk uji eksternal.
4. Jalankan replay artefak deployment dengan jendela 5 s dan hop 1 s. Catat waktu onset sampai alarm, false alarm per jam, dan spesifikasi perangkat. Ukur latensi komputasi secara terpisah.

## Reproduksi audit dan kompilasi
Dari root proyek jalankan `python artikel/audit_data_artikel.py`. Skrip hanya membaca audio dan tabel fitur. Untuk membangun PDF, buka folder artikel lalu kompilasi mainTemplate_JIKI.tex dengan LaTeX dan BibTeX (misalnya `latexmk -pdf mainTemplate_JIKI.tex`). Kompilasi PDF belum berhasil di lingkungan ini: Tectonic tidak memiliki bundle lokal dan gagal mengunduhnya.


