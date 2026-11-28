# Panduan Reset Kata Sandi Admin

Panduan ini memperbarui admin awal di database Docker tanpa menghapus riwayat kejadian atau pengaturan.

1. Dari root repository, ubah .env agar berisi username dan kata sandi baru:

    ADMIN_USERNAME=admin
    ADMIN_PASSWORD=isi-kata-sandi-baru-yang-kuat

    Sesuaikan username bila diperlukan. Jangan menyimpan .env ke Git.

2. Hentikan layanan agar database tidak sedang dipakai:

    docker compose stop frontend backend

3. Hapus baris admin lama dari SQLite. Perintah ini mempertahankan pengaturan dan kejadian:

    docker compose run --rm --no-deps --entrypoint python backend -c "import sqlite3; c=sqlite3.connect('/app/data/silentguard.db'); c.execute('PRAGMA foreign_keys=ON'); c.execute('DELETE FROM admins'); c.commit(); c.close()"

4. Mulai kembali layanan. Backend akan membuat admin baru dari variabel di .env:

    docker compose up -d backend frontend
    docker compose logs -f backend

5. Masuk ke /admin memakai username dan kata sandi baru.

Jika Docker Compose memakai nama proyek berbeda, database tetap di volume proyek tersebut selama volume tidak dihapus.
