# Docker dan deploy manual ke server lab

## Menjalankan aplikasi

Pastikan Docker Engine dan Docker Compose v2 tersedia. Dari root repository, salin contoh konfigurasi:

```bash
cp .env.example .env
```

Isi ADMIN_PASSWORD di file .env dengan kata sandi admin yang kuat. Admin awal dibuat hanya saat database belum berisi admin. Username bawaan adalah admin; offset waktu bawaan adalah WIB (LAB_UTC_OFFSET_HOURS=7). Jangan masukkan file .env ke Git.

Bangun dan jalankan aplikasi:

```bash
docker compose up --build --detach
docker compose ps
```

Dashboard tersedia di http://localhost:8007 dan panel admin tersedia di http://localhost:8007/admin. Backend tidak membuat akun admin jika ADMIN_PASSWORD kosong. Untuk melihat log atau menghentikan layanan:

```bash
docker compose logs -f
docker compose down
```

Compose membangun dua image dari Dockerfile root. Dashboard Next.js meneruskan request /api ke backend FastAPI melalui jaringan internal Docker. Backend tidak membuka port langsung ke host.

## Database dan cadangan

SQLite tersimpan di /app/data/silentguard.db dalam named volume Compose silentguard-data. Nama aktual biasanya silentguard-lab_silentguard-data. Akun admin, sesi, pengaturan, dan riwayat kejadian berada di database ini. Rebuild image atau docker compose down mempertahankan data. Jangan memakai docker compose down --volumes kecuali memang ingin menghapus database.

Cadangkan volume secara berkala dari direktori repository pada server:

```bash
docker run --rm \
  -v silentguard-lab_silentguard-data:/data:ro \
  -v "$PWD:/backup" \
  alpine tar czf /backup/silentguard-data-backup.tar.gz -C /data .
```

Jika nama volume berbeda, periksa dengan docker volume ls atau docker volume inspect. Simpan arsip cadangan di lokasi terpisah dari server.

## Mengganti kata sandi admin

Mengubah ADMIN_PASSWORD saja tidak mengubah admin yang sudah ada. Ikuti [Panduan Reset Kata Sandi Admin](PANDUAN_RESET_PASSWORD.md) untuk memperbarui konfigurasi, menghapus baris admin lama, dan membuat akun kembali tanpa menghapus riwayat maupun pengaturan.

## Deploy manual ke server lab

Auto-deploy belum dikonfigurasi. Setelah push ke GitHub, jalankan langkah berikut secara manual di server lab. Langkah ini memerlukan akses ke server; hubungi pengelola lab jika kamu tidak memilikinya.

Pastikan Git, Docker Engine, dan Docker Compose v2 tersedia:

```bash
git --version
docker compose version
```

Clone repository satu kali jika belum ada:

```bash
git clone https://github.com/zeovarince/Audio-clasification.git
cd Audio-clasification
cp .env.example .env
```

Isi ADMIN_PASSWORD di .env sebelum startup pertama. Untuk memperbarui aplikasi setelah perubahan di-push, jalankan dari folder repository di server:

```bash
git pull --ff-only origin main
docker compose up --build --detach --remove-orphans
docker compose ps
```

Browser mensyaratkan HTTPS atau localhost untuk akses mikrofon. Untuk penggunaan dari komputer lain, pasang reverse proxy HTTPS (misalnya Caddy atau Nginx) di depan port 8007 dan gunakan nama domain lab.
