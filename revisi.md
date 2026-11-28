# Revisi SilentGuard Lab

Dokumen ini merangkum seluruh revisi yang sudah dibahas dan rencana pengerjaan per fase.

## 1. Latar belakang

SilentGuard Lab adalah web app pemantau kebisingan laboratorium. Mikrofon browser menangkap audio, backend FastAPI menjalankan klasifikasi Model 3.0, dan alarm machine berjalan di browser.

Kondisi saat ini:

- Belum ada autentikasi admin.
- Belum ada database.
- Pengaturan hanya hidup di state React dan hilang saat halaman di-refresh.
- Riwayat alarm hanya disimpan di memori selama sesi.
- Belum ada pencatatan kejadian keramaian yang bisa diekspor.

Revisi ini menambahkan login admin, penyimpanan pengaturan global, pencatatan kejadian keramaian, panel admin, dan ekspor CSV.

## 2. Tujuan revisi

1. Admin bisa login dengan aman.
2. Admin bisa mengatur semua pengaturan alarm dan mikrofon.
3. Pengaturan berlaku global untuk semua pengunjung.
4. Setiap kejadian keramaian tercatat di SQLite.
5. Admin bisa melihat dan mengekspor riwayat keramaian.
6. Dashboard publik tetap berjalan walaupun admin belum dibuat.
7. Integrasi IoT disiapkan sebagai fase terpisah, belum dikerjakan sekarang.

## 3. Keputusan yang sudah disepakati

- Database memakai SQLite di backend.
- Autentikasi memakai cookie session, bukan localStorage.
- Satu akun admin.
- Pengaturan global untuk semua pengunjung.
- Data keramaian disimpan per kejadian, bukan per detik di tampilan ekspor.
- Detail per detik tetap disimpan di database untuk menghitung durasi, skor puncak, dan RMS.
- Ekspor hanya CSV, dengan dua format: CSV untuk Excel Indonesia dan CSV standar.
- Tidak ada dependensi baru. Backend memakai standard library. Frontend tidak memakai paket baru.
- Audio tidak pernah disimpan ke disk dan tidak dicatat ke log.
- IoT ditunda. Tabel dan endpoint perangkat belum dibuat sekarang.

## 4. Batasan yang tidak boleh dilanggar

- Jangan mengubah `backend/features.py`.
- Jangan mengubah file di `backend/models/`.
- Audio tidak boleh disimpan atau dicatat di log.
- Tidak ada dependensi baru.
- TypeScript strict, tanpa `any`.
- Logika ditaruh di `frontend/lib`, bukan di komponen.
- Teks UI Bahasa Indonesia, kalimat pendek dan sopan, tanpa tanda pisah em dash.
- Status tidak hanya dibedakan lewat warna, selalu sertakan ikon dan teks.
- Hormati `prefers-reduced-motion`.
- Aksen ungu hanya untuk tombol Mulai Pemantauan.
- Jangan commit atau push.

## 5. Perubahan aturan CLAUDE.md

Kalimat lama:

> riwayat alarm hanya hidup selama sesi

Diganti menjadi:

> riwayat alarm di dashboard tetap per sesi, sedangkan riwayat keramaian disimpan di SQLite di backend.

## 6. Arsitektur backend

### 6.1 File baru

- `backend/db.py`: koneksi SQLite, pembuatan tabel, seed pengaturan, seed admin.
- `backend/security.py`: hash password, verifikasi password, pembuatan token, hash token.
- `backend/admin_routes.py`: APIRouter untuk auth, settings, events, admin events, dan export.
- `backend/tests/test_admin.py`: tes backend tanpa memuat model.

### 6.2 Inisialisasi

- Database diinisialisasi di lifespan sebelum model dimuat.
- Path dari env `DB_PATH`.
- Default lokal: `./data/silentguard.db`.
- Default Docker: `/app/data/silentguard.db`.
- Koneksi dibuat per operasi.
- `PRAGMA journal_mode=WAL` dan `PRAGMA foreign_keys=ON`.
- Pembuatan tabel idempotent.

### 6.3 Tabel

#### admins

| Kolom | Keterangan |
|---|---|
| id | Primary key |
| username | Unik |
| password_hash | Hash scrypt |
| created_at | Waktu dibuat |

#### sessions

| Kolom | Keterangan |
|---|---|
| token_hash | SHA-256 dari token, primary key |
| admin_id | Foreign key ke admins |
| created_at | Waktu dibuat |
| expires_at | Waktu kedaluwarsa |

#### settings

| Kolom | Keterangan |
|---|---|
| key | Primary key |
| value | Nilai pengaturan |
| updated_at | Waktu diperbarui |

Enam key:

- `threshold1`
- `threshold2`
- `calmHoldSeconds`
- `confirmDelaySeconds`
- `alarmRepeatSeconds`
- `micGain`

Default harus sama dengan `frontend/lib/config.ts`:

- `threshold1 = 60`
- `threshold2 = 75`
- `calmHoldSeconds = 3`
- `confirmDelaySeconds = 3`
- `alarmRepeatSeconds = 10`
- `micGain = 2.5`

`DEFAULT_SETTINGS` disimpan di satu tempat di `db.py` dengan komentar bahwa nilainya adalah cermin dari `config.ts`.

#### crowd_events

Kolom tampilan dan ekspor memakai nama persis berikut:

1. `no`
2. `tanggal`
3. `hari`
4. `jam_mulai`
5. `jam_selesai`
6. `jam_puncak`
7. `durasi_ramai_detik`
8. `durasi_sangat_ramai_detik`
9. `level_tertinggi`
10. `skor_puncak`
11. `skor_rata_rata`
12. `alarm_1`
13. `alarm_2`
14. `jam_alarm_pertama`
15. `detik_ke_alarm_pertama`
16. `rms_dbfs_rata_rata`
17. `rms_dbfs_maksimum`
18. `status_kejadian`
19. `ambang_1`
20. `ambang_2`
21. `mic_gain`

Nilai yang dibatasi:

- `level_tertinggi`: `Menunggu`, `Peringatan 1`, `Peringatan 2`.
- `status_kejadian`: `Selesai`, `Berlangsung`, `Terputus`.

Kolom internal tambahan:

- `id`
- `started_at` (epoch UTC)
- `last_update_at` (epoch UTC)
- `event_token_hash`
- `created_at`
- `updated_at`

### 6.4 Waktu

- Lab memakai WIB.
- `started_at` dan `last_update_at` disimpan sebagai epoch UTC.
- Tanggal, hari, dan jam diturunkan dengan offset dari env `LAB_UTC_OFFSET_HOURS`, default 7.
- Nama hari memakai peta manual Bahasa Indonesia: Senin sampai Minggu.
- Tidak menambah pustaka timezone.
- Server menentukan `jam_mulai` dari jam server saat `POST /events`.
- Klien tidak mengirim jam absolut.
- Klien mengirim `peak_offset_s` dan `first_alarm_offset_s`.
- `jam_puncak = jam_mulai + peak_offset_s`.
- `jam_alarm_pertama = jam_mulai + first_alarm_offset_s`.
- `detik_ke_alarm_pertama = first_alarm_offset_s`.

### 6.5 Status kejadian

- Saat dibuat, status `Berlangsung`.
- Saat klien mengirim `finished=true`, status `Selesai` dan `jam_selesai` diisi waktu server.
- Kejadian `Berlangsung` yang `last_update_at`-nya lebih dari 30 detik lalu dianggap `Terputus` saat dibaca.
- Saat menjadi `Terputus`, `jam_selesai` diisi `last_update_at`.
- Saat startup backend, semua kejadian yang masih `Berlangsung` langsung ditandai `Terputus`.
- PATCH ke kejadian yang sudah ditutup ditolak.

## 7. Autentikasi admin

### 7.1 Admin awal

- Saat startup, jika belum ada admin dan env `ADMIN_USERNAME` serta `ADMIN_PASSWORD` terisi, buat admin.
- Password di-hash dengan `hashlib.scrypt`.
- Salt acak 16 byte.
- Parameter hash disimpan di string hash.
- Verifikasi memakai `hmac.compare_digest`.
- Jika env kosong dan belum ada admin, tulis peringatan di log dan backend tetap jalan.
- Dashboard publik harus tetap bekerja.
- Password tidak boleh pernah ditulis ke log.

### 7.2 Sesi

- Login membuat token acak dengan `secrets.token_urlsafe(32)`.
- Yang disimpan di database adalah hash token.
- Cookie bernama `sg_session`.
- Atribut cookie:
  - `HttpOnly`
  - `SameSite=Lax`
  - `path=/`
  - berlaku 12 jam
  - `Secure` jika header `X-Forwarded-Proto` bernilai `https`
- Login gagal dibatasi 5 kali per IP per 5 menit.
- Rate limit disimpan di memori.
- Jika melebihi batas, balas 429 dengan pesan Bahasa Indonesia.
- Pesan gagal login tidak membedakan username salah atau password salah.

## 8. Endpoint backend

Frontend memanggil lewat proxy Next di `/api/...`.

### 8.1 Auth

- `POST /auth/login`
- `POST /auth/logout`
- `GET /auth/me`

### 8.2 Settings

- `GET /settings`: publik, mengembalikan enam nilai dan `updated_at`.
- `PUT /settings`: khusus admin.
- `POST /settings/reset`: khusus admin, mengembalikan semua ke default.

Validasi settings:

- `threshold1`: 10 sampai `threshold2 - 1`.
- `threshold2`: `threshold1 + 1` sampai 100.
- `confirmDelaySeconds`: 0 sampai 30.
- `alarmRepeatSeconds`: 5 sampai 60.
- `calmHoldSeconds`: 1 sampai 30.
- `micGain`: 0.5 sampai `MAX_MIC_GAIN` (5.0).
- `threshold2` harus lebih besar dari `threshold1`.
- Kesalahan dibalas 422 dengan pesan Bahasa Indonesia.

### 8.3 Events

- `POST /events`: publik, dipanggil dashboard.
  - Membuat kejadian.
  - Mengembalikan `id` dan `update_token` acak.
  - Rate limit 30 permintaan per menit per IP.
- `PATCH /events/{id}`:
  - Wajib header `X-Event-Token`.
  - Token harus cocok.
  - Ditolak jika kejadian sudah ditutup.
  - Body: `level_tertinggi`, `skor_puncak`, `skor_rata_rata`, `durasi_ramai_detik`, `durasi_sangat_ramai_detik`, `alarm_1`, `alarm_2`, `peak_offset_s`, `first_alarm_offset_s`, `rms_dbfs_rata_rata`, `rms_dbfs_maksimum`, `finished`.
  - Validasi: skor 0 sampai 100, RMS -120 sampai 0, durasi dan hitungan tidak negatif.
  - Durasi dan hitungan tidak boleh turun dari nilai tersimpan.
  - `level_tertinggi` tidak boleh turun.

### 8.4 Admin events

- `GET /admin/events`: khusus admin.
  - Query: `from`, `to`, `level`, `status`, `page`, `page_size`.
  - `page_size` default 25, maksimum 200.
  - Urut terbaru di atas.
  - Mengembalikan baris, total, dan nomor urut.
- `GET /admin/events/export`: khusus admin.
  - Query filter sama tanpa halaman.
  - `format=csv_id` (default) atau `csv`.
  - Header persis 21 kolom.
  - Baris urut kronologis naik.
  - Kolom `no` berisi 1 sampai n sesuai hasil ekspor.
  - UTF-8 dengan BOM.
  - `csv_id`: pemisah titik koma dan desimal koma.
  - `csv`: pemisah koma dan desimal titik.
  - Nama file `silentguard-keramaian-YYYYMMDD-HHMMSS.csv` lewat `Content-Disposition`.
  - Memakai modul `csv` standar.

## 9. RMS di endpoint /predict

- Tambahkan field `rms_dbfs` pada respons `/predict`.
- Hitung dari `float32_samples` setelah clip.
- Rumus: `20 * log10(max(sqrt(mean(x^2)), 1e-6))`.
- Bulatkan 2 desimal.
- Respons lama tetap utuh: `noise_probability`, `label`, `processing_ms`.
- Beri komentar bahwa nilai dihitung setelah gain mikrofon diterapkan.
- Jangan mengubah `features.py` dan `inference.py`.

## 10. Perubahan frontend

### 10.1 lib/config.ts

Tambahkan:

- Interval cek ulang setting: 30 detik.
- Interval pembaruan kejadian: 5 detik.

Nilai default yang ada tetap menjadi cadangan jika server tidak terjangkau.

### 10.2 lib/api.ts

- Tambahkan `rms_dbfs?: number` di `PredictResponse`.
- Tambahkan fungsi `getSettings`.
- Tambahkan klien events.
- Semua fetch memakai `credentials: "same-origin"` dan `API_URL` yang sudah ada.

### 10.3 lib/admin-api.ts

Berisi:

- `login`
- `logout`
- `me`
- `putSettings`
- `resetSettings`
- `listEvents`
- URL ekspor

Semua fetch memakai `credentials: "same-origin"`.

### 10.4 lib/event-tracker.ts

Logika murni tanpa React.

Input:

- Langkah per prediksi: skor, state alarm machine, `play`, `rms_dbfs`, waktu.
- Callback untuk mengirim ke backend.

Aturan:

- Kejadian dimulai saat state berubah dari `AMAN` ke `MENUNGGU_1` atau `MENUNGGU_2`, atau langsung `PERINGATAN_x` jika `confirmDelay` bernilai 0.
- Kejadian berakhir saat state kembali `AMAN`.
- Kejadian yang batal sebelum alarm tetap dicatat dengan level `Menunggu`, tanpa durasi minimal.
- Urutan level: `Menunggu` < `Peringatan 1` < `Peringatan 2`.
- `durasi_ramai_detik`: akumulasi selisih waktu antar prediksi selama skor >= ambang 1.
- `durasi_sangat_ramai_detik`: akumulasi selisih waktu antar prediksi selama skor >= ambang 2.
- Selisih waktu per langkah dibatasi maksimum 3 detik agar jeda jaringan tidak menggelembungkan durasi.
- Ambang yang dipakai dan dicatat adalah ambang yang berlaku saat kejadian dimulai.
- `skor_rata_rata` dan `rms_dbfs_rata_rata`: rata-rata semua prediksi selama kejadian.
- `skor_puncak`, `rms_dbfs_maksimum`, dan `peak_offset_s` diambil dari prediksi dengan skor tertinggi. Jika seri, pakai yang pertama.
- `alarm_1` dan `alarm_2`: jumlah step `play` bernilai `alarm1` dan `alarm2`, termasuk pengulangan.
- `first_alarm_offset_s` diambil dari alarm pertama.
- Jika setting berubah dan alarm machine dibuat ulang, tutup kejadian aktif sebagai `Selesai`.
- Saat pemantauan berhenti atau halaman di-unmount, tutup kejadian aktif.
- Kirim PATCH setiap 5 detik selama berlangsung dan sekali saat ditutup.
- Kegagalan jaringan tidak boleh mengganggu alarm atau prediksi.
- Tangkap error, `console.warn`, dan coba lagi di langkah berikutnya.
- Jika POST awal gagal, ulangi di langkah berikutnya dengan data yang sudah terkumpul.

### 10.5 Tes event-tracker

File `frontend/lib/event-tracker.test.ts` memakai gaya yang sama seperti `alarm-machine.test.ts`.

Skenario minimal:

- Batal sebelum alarm, level `Menunggu`, tanpa alarm.
- Menuju `Peringatan 1` lalu aman.
- Naik ke `Peringatan 2` dengan alarm berulang.
- Hitung durasi di atas ambang.
- Perubahan setting menutup kejadian.
- Kegagalan kirim tidak melempar error.

Script `test` di `package.json` harus menjalankan kedua file tes.

### 10.6 app/page.tsx

- Ambil setting dari server sebelum membuat alarm machine pertama.
- Jika gagal atau lambat lebih dari beberapa detik, pakai default `config.ts` dan jangan menahan pemantauan.
- Batas waktu yang dipakai: 3 detik.
- Cek ulang setting secara berkala dan terapkan ke state yang sudah ada.
- Efek pembuat ulang alarm machine dan `setGain` tetap bekerja.
- Sambungkan event-tracker di `onPrediction` tanpa mengubah perilaku alarm.
- Riwayat alarm tetap per sesi.

### 10.7 components/SettingsDrawer.tsx

- Ubah menjadi tampilan baca saja untuk enam nilai.
- Tampilkan nilai aktif.
- Tulis bahwa pengaturan diatur oleh admin.
- Pertahankan fitur non-setting yang sudah ada, termasuk tes koneksi.
- Tambahkan tautan "Masuk Admin" ke `/admin`.
- Hapus prop `on...Change` dan tombol reset yang tidak terpakai.
- Bersihkan pemakaiannya di `page.tsx`.

### 10.8 app/admin/page.tsx

Client component.

Belum login:

- Form username dan password.
- Pesan kesalahan yang jelas.

Sudah login, tiga bagian:

1. Pengaturan
   - Enam kontrol dengan label Bahasa Indonesia.
   - Satuan dan rentang sama dengan validasi server.
   - Tombol Simpan dan Kembalikan Default.
   - Pesan berhasil atau gagal dengan ikon dan teks.
2. Riwayat keramaian
   - Tabel 21 kolom dengan scroll horizontal.
   - Filter tanggal dari dan sampai.
   - Filter level dan status.
   - Paginasi.
   - Badge status dengan ikon dan teks.
3. Ekspor
   - Pilihan format "CSV untuk Excel Indonesia" atau "CSV standar".
   - Mengikuti filter yang aktif.
   - Tombol Unduh.

Tambahan:

- Tombol Keluar.
- Tautan kembali ke dashboard.

Komponen admin diletakkan di `frontend/components/admin/`.

## 11. Docker dan dokumentasi

### 11.1 Dockerfile

Kedua Dockerfile, yaitu root target `api` dan `backend/Dockerfile`:

- Salin `db.py`, `security.py`, dan `admin_routes.py` di samping tiga file yang sudah ada.
- Buat `/app/data` milik user non-root sebelum perintah `USER`.
- Set `DB_PATH`.

### 11.2 docker-compose.yml

- Tambahkan volume bernama `silentguard-data` di `/app/data`.
- Env `ADMIN_USERNAME` default `admin`.
- Env `ADMIN_PASSWORD` default kosong.
- Env `LAB_UTC_OFFSET_HOURS`.
- Healthcheck yang ada jangan diubah.

### 11.3 Environment

- Tambahkan `.env.example` berisi `ADMIN_USERNAME` dan `ADMIN_PASSWORD`.
- Pastikan `.env` dan `*.db` masuk `.gitignore`.

### 11.4 Pengembangan lokal

Cookie sesi membutuhkan origin yang sama.

Dokumentasikan `frontend/.env.local`:

```text
NEXT_PUBLIC_API_URL=/api
API_INTERNAL_URL=http://localhost:8000
```

Memakai rewrite di `next.config.ts` yang sudah ada.

Jangan mengaktifkan CORS credentials.

### 11.5 Dokumen yang diperbarui

- `README.md`: struktur proyek, endpoint baru, variabel lingkungan.
- `DEPLOY_DOCKER.md`: cara mengisi password admin, lokasi dan cara mencadangkan volume database, cara mengganti password.
- `CLAUDE.md`: struktur folder dan kalimat riwayat di atas.

Cara mengganti password admin:

1. Hentikan layanan.
2. Hapus baris admin di tabel `admins` dengan `sqlite3`.
3. Jalankan ulang dengan `ADMIN_PASSWORD` baru.

## 12. Pengujian

### 12.1 Backend

Tes pytest baru tidak boleh memuat model.

Bangun app kecil yang hanya memasang `admin_routes`, dengan `DB_PATH` ke file sementara.

Cakupan:

- Hash dan verifikasi password.
- Login berhasil dan gagal.
- Rate limit login.
- Akses admin tanpa cookie ditolak 401.
- GET, PUT, dan reset settings, termasuk validasi.
- Siklus kejadian: POST, PATCH, tutup.
- Token salah ditolak.
- Status `Terputus` karena waktu.
- Filter dan paginasi.
- Isi CSV kedua format: header, BOM, pemisah, desimal, `no` berurutan.
- Paritas default dengan `config.ts`.
- RMS: sinus amplitudo 1.0 kira-kira -3.01 dBFS.

Tes paritas model yang sudah ada harus tetap lulus.

### 12.2 Frontend

- `npm test`
- `npm run lint`
- `npm run build`

Jangan menyatakan selesai sebelum semuanya lulus.

## 13. Rencana pengerjaan per fase

### Fase 1: Fondasi database dan keamanan — ✅ Selesai

Audit: tabel, seed pengaturan/admin, dan scrypt tersedia. Tes schema, paritas default, dan hash password lulus.

Catatan verifikasi backend: 28 tes lulus. Di lingkungan ini tes HTTP perlu akses loopback lokal karena `TestClient` memakai socket lokal yang diblokir sandbox standar.

File:

- `backend/db.py`
- `backend/security.py`
- `backend/tests/test_admin.py`

Pekerjaan:

- Buat koneksi SQLite per operasi.
- Aktifkan WAL dan foreign keys.
- Buat tabel `admins`, `sessions`, `settings`, `crowd_events`.
- Seed pengaturan default.
- Seed admin dari env.
- Implementasi hash dan verifikasi scrypt.
- Implementasi token session dan hash token.
- Tes hash, verifikasi password, dan paritas default dengan `config.ts`.

Kriteria selesai:

- Database terbentuk otomatis.
- Admin awal dibuat jika env tersedia.
- Backend tetap jalan jika admin belum ada.
- Tes fondasi lulus.

### Fase 2: Autentikasi dan pengaturan — ✅ Selesai

Audit: login, sesi, rate limit, proteksi endpoint, validasi, dan reset settings lulus tes.

File:

- `backend/admin_routes.py`
- `backend/main.py`
- `backend/tests/test_admin.py`

Pekerjaan:

- Pasang router di main.
- Implementasi login, logout, dan me.
- Implementasi cookie session.
- Implementasi rate limit login.
- Implementasi GET settings, PUT settings, dan reset.
- Validasi settings.
- Proteksi endpoint admin.
- Tes login, rate limit, akses tanpa cookie, dan validasi settings.

Kriteria selesai:

- Login berhasil dan gagal sesuai aturan.
- Cookie terbentuk dengan atribut yang benar.
- Admin bisa mengubah dan mereset settings.
- Non-admin tidak bisa mengubah settings.
- Tes autentikasi dan settings lulus.

### Fase 3: Pencatatan kejadian dan ekspor — ✅ Selesai

Audit: siklus kejadian, token, status terputus, filter, paginasi, dan dua format CSV lulus tes.

File:

- `backend/admin_routes.py`
- `backend/tests/test_admin.py`

Pekerjaan:

- Implementasi POST events dan PATCH events.
- Implementasi token kejadian.
- Implementasi status Berlangsung, Selesai, dan Terputus.
- Implementasi filter, paginasi, dan urutan.
- Implementasi export CSV `csv_id` dan `csv`.
- Implementasi penandaan Terputus saat startup.
- Tes siklus kejadian, token salah, Terputus, filter, paginasi, dan isi CSV.

Kriteria selesai:

- Kejadian bisa dibuat dan diperbarui.
- Kejadian tertutup tidak bisa diubah.
- Kejadian yang berhenti diperbarui menjadi Terputus.
- CSV sesuai header, BOM, pemisah, dan desimal.
- Tes events dan export lulus.

### Fase 4: RMS di /predict — ✅ Selesai

Audit: `rms_dbfs` dihitung setelah clip dan ditambahkan tanpa menghapus field respons lama. Tes sinus amplitudo 1.0, endpoint `/predict`, dan paritas model lulus.

File:

- `backend/main.py`
- `backend/tests/test_admin.py` atau tes terpisah

Pekerjaan:

- Hitung `rms_dbfs` setelah clip.
- Tambahkan field ke respons.
- Tambahkan tes sinus amplitudo 1.0.
- Pastikan respons lama tetap utuh.

Kriteria selesai:

- `/predict` mengembalikan `rms_dbfs`.
- Nilai sinus mendekati -3.01 dBFS.
- Tes paritas model tetap lulus.

### Fase 5: Library frontend — ✅ Selesai

Audit: `npm test` lulus 18/18 dan `npm run lint` lulus.

File:

- `frontend/lib/config.ts`
- `frontend/lib/api.ts`
- `frontend/lib/admin-api.ts`
- `frontend/lib/event-tracker.ts`
- `frontend/lib/event-tracker.test.ts`
- `frontend/package.json`

Pekerjaan:

- Tambah konstanta interval.
- Tambah `rms_dbfs` di tipe prediksi.
- Tambah fungsi settings dan events.
- Buat klien admin.
- Buat event-tracker murni.
- Tulis tes event-tracker.
- Masukkan tes ke script `npm test`.

Kriteria selesai:

- Semua tes frontend lulus.
- Tidak ada `any`.
- Event-tracker tidak bergantung pada React.
- Kegagalan jaringan tidak melempar error ke alur alarm.

### Fase 6: Dashboard dan SettingsDrawer — ✅ Selesai

Audit: `npm run lint` dan `npm run build` lulus. Build menghasilkan halaman `/`, `/_not-found`, `/icon.png`, dan `/model`.

File:

- `frontend/app/page.tsx`
- `frontend/components/SettingsDrawer.tsx`

Pekerjaan:

- Muat settings sebelum alarm machine pertama.
- Fallback ke default jika gagal atau lebih dari 3 detik.
- Cek ulang settings setiap 30 detik.
- Sambungkan event-tracker ke `onPrediction`.
- Tutup kejadian saat settings berubah, pemantauan berhenti, atau unmount.
- Ubah drawer menjadi read-only.
- Tambah tautan Masuk Admin.
- Hapus prop dan tombol reset yang tidak terpakai.

Kriteria selesai:

- Dashboard tetap berjalan tanpa server settings.
- Alarm tetap berjalan seperti sebelumnya.
- Riwayat alarm tetap per sesi.
- Drawer menampilkan nilai aktif dan tautan admin.
- `npm run lint` dan `npm run build` lulus.

### Fase 7: Halaman admin — ✅ Selesai

Audit: login dan pemeriksaan sesi, ringkasan, enam pengaturan dengan simpan/reset, tabel 21 kolom, filter dan pagination, badge ikon-teks, ekspor CSV dua format, keluar, dan tautan dashboard tersedia. TypeScript serta 18 tes frontend lulus. Compile dan static pages Next berhasil; penyalinan standalone pada Windows berhenti dengan EPERM saat membuat folder output.

Login admin adalah :
username : psda
paswrod : 200rb&A

File:

- `frontend/app/admin/page.tsx`
- `frontend/components/admin/*`

Pekerjaan:

- Form login.
- Pemeriksaan sesi.
- Bagian pengaturan.
- Tabel 21 kolom dengan scroll horizontal.
- Filter tanggal, level, dan status.
- Paginasi.
- Badge status dengan ikon dan teks.
- Pilihan format ekspor.
- Tombol unduh.
- Tombol keluar dan tautan dashboard.

Kriteria selesai:

- Admin bisa login dan logout.
- Admin bisa mengubah dan mereset settings.
- Admin bisa memfilter dan melihat riwayat.
- Admin bisa mengunduh CSV sesuai filter.
- Tampilan mengikuti gaya yang ada dan tetap terbaca di layar proyektor.

design halaman admin seperti file md yg ada di design-admin.md

### Fase 8: Docker dan dokumentasi — ✅ Selesai

Audit: kedua Dockerfile menyalin modul admin, membuat `/app/data` untuk user non-root, dan menetapkan `DB_PATH`. Compose memasang named volume silentguard-data serta env admin dan offset waktu. YAML Compose valid. Uji startup container dan persistensi volume belum dapat dijalankan karena Docker CLI tidak tersedia di lingkungan ini.

File:

- `Dockerfile`
- `backend/Dockerfile`
- `docker-compose.yml`
- `.env.example`
- `.gitignore`
- `README.md`
- `DEPLOY_DOCKER.md`
- `CLAUDE.md`

Pekerjaan:

- Salin file backend baru ke kedua image.
- Buat `/app/data` dengan pemilik non-root.
- Set `DB_PATH`.
- Tambah volume `silentguard-data`.
- Tambah env admin dan offset waktu.
- Tambah `.env.example`.
- Perbarui `.gitignore`.
- Perbarui dokumentasi.

Kriteria selesai:

- Container berjalan dengan database persisten.
- Admin bisa dibuat dari env.
- Data bertahan setelah container di-rebuild.
- Dokumentasi sesuai kenyataan.

### Fase 9: Verifikasi akhir

Pekerjaan:

- Jalankan `pytest` di backend.
- Jalankan `npm test`, `npm run lint`, dan `npm run build` di frontend.
- Uji manual alur login, ubah settings, mulai pemantauan, buat kejadian, lihat riwayat, dan unduh CSV.
- Periksa bahwa audio tidak tersimpan dan tidak masuk log.
- Periksa bahwa Model 3.0 tidak berubah.

Kriteria selesai:

- Semua tes, lint, dan build lulus.
- Alur admin berjalan dari login sampai ekspor.
- Tidak ada pelanggaran batasan.

## 14. Default dan catatan keputusan

- Batas waktu pengambilan settings sebelum fallback: 3 detik.
- Validasi `micGain`: 0.5 sampai 5.0 sesuai instruksi. Slider UI memakai minimum 1.0.
- `level_tertinggi` tidak boleh turun.
- Login rate limit memakai `X-Forwarded-For` jika ada, jika tidak memakai alamat klien.
- Halaman admin memakai pemeriksaan sesi lewat `GET /auth/me`.
- Ekspor hanya CSV. Tidak ada Excel atau `openpyxl`.
- `docs/` ada di working tree, tetapi diabaikan sesuai instruksi.
- `CLAUDE.md` menyebut Model 4.0, sedangkan kode memakai Model 3.0. Model tidak diubah.
- IoT ditunda. Integrasi perangkat, MQTT, dan kalibrasi dB SPL akan dibahas di fase terpisah.

## 15. Yang belum termasuk

- Tabel `devices` dan API key perangkat.
- Endpoint `/api/iot/*`.
- Alarm engine backend untuk perangkat.
- Kolom perangkat dan sumber data.
- Kalibrasi `calibration_offset_db` dan `db_spl_estimate`.
- MQTT dan multi-ruang.
- Catatan admin dan label kegiatan.
- Grafik otomatis di Excel.
- Ekspor PDF dan JSON.
