# DESIGN-ADMIN: Spesifikasi Desain Panel Admin SilentGuard Lab

Panduan visual dan struktur halaman untuk panel admin SilentGuard Lab. Navigasi memakai **rail ikon tetap di kiri** dengan **flyout detail saat hover**. Panel berjalan sebagai route `/admin` di aplikasi Next.js yang sama dengan dashboard, dan mengikuti tema gelap kaca buram yang sudah ada di frontend.

Panel menampilkan dua hal dari backend: enam pengaturan alarm dan 21 kolom riwayat kejadian keramaian (bagian 5).

> **Ringkasan keputusan**
> - Rail ikon 64 px berlatar kaca gelap. Label tidak tampil permanen. Nama halaman, deskripsi, dan sub-halaman muncul di flyout saat hover atau fokus.
> - Tiga grup menu: Ringkasan, Pengaturan, Data Keramaian. Avatar admin di dasar rail membuka flyout profil.
> - Palet tidak menambah warna baru. Semua warna, radius, bayangan, dan font berasal dari token di `frontend/app/globals.css`.
> - Tidak ada elemen React Bits (ShapeGrid dan efek sejenis) di panel admin.
> - Aksen ungu (`--color-void-violet`) tetap milik tombol Mulai Pemantauan di dashboard. Admin tidak memakainya.
> - Isi halaman berupa kartu kaca (`.glass-card`) dengan pola halaman yang seragam: ringkasan, form, daftar.

## 1. Prinsip desain

1. **Rail ikon tetap.** Rail ada di sisi kiri pada layar 768 px ke atas dan berubah menjadi laci geser di layar yang lebih sempit.
2. **Detail muncul saat dibutuhkan.** Rail berisi ikon saja agar area konten luas. Flyout memuat nama halaman, deskripsi, dan sub-halaman.
3. **Satu tema dengan dashboard.** Latar `--surface-midnight-canvas`, kartu kaca buram, tombol berbentuk pil, font display Space Grotesk untuk judul dan Inter untuk isi.
4. **Tanpa elemen React Bits.** Admin tidak memakai ShapeGrid, jejak kursor, kedipan, atau efek latar interaktif. Latar cukup memakai spotlight `body::after` yang sudah ada di `globals.css`.
5. **Isi berbasis kartu.** Tiap kartu punya judul, dan kontrolnya (filter, aksi) berada di baris atas kartu.
6. **Status selalu berupa ikon dan teks.** Warna hanya memperkuat. Aturan ini berasal dari `CLAUDE.md`.
7. **Responsif.** Rail dan flyout di 768 px ke atas, laci hamburger di bawahnya. Tabel keramaian yang lebar bisa digulir horizontal.
8. **Toast untuk umpan balik, dialog untuk konfirmasi.** Dialog hanya muncul saat admin mengembalikan pengaturan ke default.
9. **Hormati `prefers-reduced-motion`.** Semua animasi masuk dan keluar dimatikan bila pengguna memilihnya.

## 2. Palet dan token

Panel admin memakai palet tema frontend dan tidak menambah warna. Tabel berikut memetakan fungsi ke token yang sudah ada.

| Fungsi | Token |
| --- | --- |
| Latar halaman | `--surface-midnight-canvas` |
| Latar rail, laci mobile, flyout | `--surface-deep-glass` dengan blur 28 px dan border `--color-glass-edge` |
| Latar kartu | `.glass-card` (`--surface-frosted-glass`, blur 16 px, `--radius-cards`) |
| Baris atau item saat hover | `--color-luminous-fill` |
| Item aktif | `--color-luminous-fill` ditambah border `--color-glass-edge` dan penanda garis kiri 3 px `--color-blueprint-blue` |
| Teks utama dan judul | `--color-frost-glow`, judul tegas `--color-pure-white` |
| Teks sekunder dan label | `--color-fog-veil` |
| Teks lembut (angka tabel, nilai bantu) | `--color-moon-mist` |
| Aksen tautan dan ikon aktif | `--color-blueprint-blue` |
| Aksen grafik | `--color-signal-blue`, `--color-blueprint-blue` |
| Berhasil, Selesai | `--color-status-safe` |
| Menunggu, Peringatan 1 | `--color-status-warn` |
| Peringatan 2, galat, bahaya | `--color-status-alert` (`--color-ember-glow`) |
| Garis grid, pemisah | `--color-gridline-blue`, `--color-glass-edge` |
| Bayangan kartu, modal | `--shadow-card`, `--shadow-modal` |
| Focus ring | outline 2 px `--color-blueprint-blue`, offset 2 px |

**Aturan ungu.** `globals.css` memakai ungu pada thumb `input[type="range"]` dan pada focus ring `.btn-ghost`. CSS admin menimpa keduanya dengan `--color-blueprint-blue` agar ungu tetap khusus untuk tombol Mulai Pemantauan.

## 3. Layout utama

```
┌────┬────────────────────────────────────────────────────┐
│ SG │  Admin > Data Keramaian > Riwayat                  │
│ -- │  Riwayat Keramaian                [Lihat Dashboard]│
│ Rg │                                                    │
│ Pg │  ┌──────────────────────────────────────────────┐  │
│ Dk ├──┼─────────────────────┐                        │  │
│    │  │ Data Keramaian      │    KONTEN HALAMAN      │  │
│    │  │ Riwayat dan ekspor  │                        │  │
│    │  │ | Riwayat Keramaian │                        │  │
│    │  │   Ekspor Data       │                        │  │
│    │  └─────────────────────┘                        │  │
│ -- │  └──────────────────────────────────────────────┘  │
│ Ad │                                                    │
└────┴────────────────────────────────────────────────────┘
 64px   flyout muncul saat hover, menimpa konten
```

Keterangan: SG = logo, Rg = Ringkasan, Pg = Pengaturan, Dk = Data Keramaian, Ad = avatar admin. Pada implementasi, singkatan ini diganti ikon garis.

### 3.1 Rail (768 px ke atas)

- Lebar tetap 64 px, tinggi penuh viewport, `position: fixed`. Konten bergeser `margin-left: 64px`.
- Latar `--surface-deep-glass` dengan blur dan border kanan 1 px `--color-glass-edge`.
- **Atas:** logo `/logosilent.png` dalam kotak 36 px berradius 10 px, lalu garis pemisah 1 px.
- **Tengah:** ikon menu. Tiap item berupa kotak 44 x 44 px, radius 12 px, ikon garis 20 px berwarna `--color-fog-veil`, jarak antar item 8 px.
  - Hover atau fokus: latar `--color-luminous-fill`, ikon `--color-pure-white`.
  - Aktif (halaman saat ini berada di grup ini): latar `--color-luminous-fill`, border `--color-glass-edge`, ikon `--color-pure-white`, ditambah garis kiri 3 px `--color-blueprint-blue`. Garis dan latar membedakan item aktif tanpa bergantung pada warna.
  - Lencana angka (opsional, lihat 3.4): bulatan kecil di pojok kanan atas ikon, latar `--color-status-alert`, teks putih 10 px, border 2 px `--surface-midnight-canvas`.
  - Fokus keyboard: outline 2 px `--color-blueprint-blue`, offset 2 px.
- **Bawah:** garis pemisah, lalu avatar admin berupa lingkaran 36 px berinisial username, ring 1 px `--color-glass-edge`. Hover membuka flyout profil.
- Rail tidak menampilkan label. Setiap item wajib punya `aria-label`.

### 3.2 Flyout detail (hover)

Kartu kecil di kanan item rail yang muncul saat hover atau fokus. Flyout menjelaskan halaman apa yang ada di balik tiap ikon.

```
┌──────────────────────────────┐
│ [ ]  Data Keramaian          │
│ Riwayat kejadian dan ekspor  │
│ ──────────────────────────── │
│ | [ ] Riwayat Keramaian      │
│       Semua kejadian tercatat│
│   [ ] Ekspor Data            │
│       Unduh data sebagai CSV │
└──────────────────────────────┘
```

"[ ]" adalah tempat ikon garis. Tanda "|" di kiri baris menandai halaman aktif.

**Struktur kartu**

1. **Header:** kotak ikon 32 px (radius 10 px) berlatar `--color-luminous-fill` dengan ikon `--color-blueprint-blue`. Di sampingnya nama grup (15 px, medium, `--font-display`, `--color-pure-white`) dan satu baris deskripsi (12 px, `--color-fog-veil`).
2. **Pemisah:** garis 1 px `--color-glass-edge`.
3. **Daftar sub-halaman:** tiap baris berisi ikon 18 px, nama halaman (13 px, semibold), dan deskripsi satu baris (11 px, `--color-fog-veil`). Tinggi minimal 48 px, padding 8 px 10 px, radius 10 px.
   - Hover baris: latar `--color-luminous-fill`.
   - Baris aktif: latar `--color-luminous-fill`, garis kiri 3 px `--color-blueprint-blue`, nama `--color-pure-white`.
4. **Grup satu halaman** (Ringkasan, Pengaturan): kartu berisi header dan deskripsi, ditambah satu baris info bila ada (misalnya "Terakhir diubah 09 Nov 2026, 10:42" untuk Pengaturan).

**Tampilan**

- Lebar 280 px. Latar `--surface-deep-glass` dengan blur 28 px, border 1 px `--color-glass-edge`, radius `--radius-modals`, padding 12 px, bayangan `--shadow-modal`.
- Posisi: 8 px di kanan tepi rail, sejajar atas item yang di-hover. Bila kartu keluar dari bawah viewport, geser ke atas sampai muat. Flyout profil membuka ke atas, sejajar bawah avatar.
- `z-index: 50`: di atas konten, di bawah dialog (100) dan toast (110).
- Animasi masuk: opacity 0 ke 1 dan translateX -6 px ke 0, 150 ms ease-out. Keluar: 100 ms.
- Flyout menimpa konten dan tidak mendorong layout.

### 3.3 Perilaku hover, fokus, dan sentuh

| Aksi | Hasil |
| --- | --- |
| Kursor masuk ke ikon rail | Flyout grup terbuka setelah jeda 80 ms |
| Kursor pindah ke ikon rail lain | Flyout langsung berganti tanpa jeda |
| Kursor pindah dari ikon ke flyout | Flyout tetap terbuka. Elemen transparan menutup celah 8 px agar kursor tidak "jatuh" |
| Kursor keluar dari rail dan flyout | Flyout tertutup setelah jeda 150 ms |
| Klik ikon grup | Menuju sub-halaman pertama grup. Grup satu halaman langsung menuju halamannya |
| Klik baris di flyout | Menuju halaman itu, flyout tertutup |
| Tab ke ikon | Flyout terbuka seperti hover |
| Panah atas dan bawah di flyout | Pindah antar baris. `Enter` membuka halaman |
| `Esc` atau Tab keluar dari flyout | Flyout tertutup, fokus kembali ke ikon |
| Ketuk ikon grup di layar sentuh | Ketukan pertama membuka flyout, ketukan pada baris membuka halaman, ketukan di luar menutup |

Aksesibilitas: ikon memakai `aria-haspopup="menu"` dan `aria-expanded`. Flyout memakai `role="menu"` dan baris memakai `role="menuitem"`.

### 3.4 Daftar menu rail dan isi flyout

| # | Ikon rail | Grup | Isi flyout | Lencana |
| --- | --- | --- | --- | --- |
| 1 | layout-dashboard | Ringkasan | `/admin`: "Ringkasan kejadian keramaian terbaru." | - |
| 2 | sliders-horizontal | Pengaturan | `/admin/pengaturan`: "Ambang alarm, waktu, dan sensitivitas mikrofon." | - |
| 3 | activity | Data Keramaian | **Riwayat Keramaian** `/admin/keramaian`: "Semua kejadian yang tercatat." **Ekspor Data** `/admin/keramaian/ekspor`: "Unduh data sebagai CSV." | Jumlah kejadian berlangsung (opsional) |
| - | avatar | Profil | Username, keterangan "Administrator", tautan **Lihat Dashboard** (tab baru, `/`) dan **Keluar** | - |

Ikon di rail dan flyout berupa SVG inline bergaya garis (viewBox 24, stroke 2, ujung bulat), sama dengan ikon yang sudah dipakai di dashboard. Bentuk acuannya mengikuti set Lucide: `layout-dashboard`, `sliders-horizontal`, `activity`, `list` (Riwayat), `download` (Ekspor), `external-link`, `log-out`. Jangan menambah paket ikon, karena `CLAUDE.md` melarang dependensi baru tanpa persetujuan. Simpan ikon di `components/admin/icons.tsx`.

- Ikon Data Keramaian aktif untuk kedua sub-halamannya.
- Lencana opsional memakai pembaruan tiap 30 detik dari endpoint daftar kejadian. Bila tidak dipakai, hapus tanpa mengubah bagian lain.

### 3.5 Navigasi mobile (di bawah 768 px)

Layar sentuh kecil tidak punya hover, jadi navigasi memakai laci dengan label penuh.

- Rail tersembunyi (translateX -100%). Tombol hamburger 44 px berada di pojok kiri atas area konten.
- Saat dibuka: overlay `rgba(5, 6, 15, 0.75)` dengan blur (gaya `.drawer-overlay` yang ada) dan laci selebar 280 px dari kiri, berlatar `--surface-deep-glass`.
- Isi laci: logo dan teks "SilentGuard Lab", subjudul "Panel Admin", lalu grup dari tabel 3.4. Grup dengan sub-halaman tampil sebagai akordeon. Item aktif memakai latar `--color-luminous-fill` dan garis kiri 3 px. Bagian bawah memuat username dan tombol "Keluar".
- Klik overlay, tombol X, tautan navigasi, atau tekan `Esc` menutup laci.

### 3.6 Page header

- Di atas area konten dengan padding 24 px (16 px di mobile).
- Baris 1: breadcrumb (contoh: Admin > Data Keramaian > Riwayat) dalam `--color-fog-veil`.
- Baris 2: judul halaman (h1, `--font-display`, `--text-heading-sm`, `--color-pure-white`) di kiri. Di kanan: tombol ghost "Lihat Dashboard" dengan ikon `external-link`, ditambah tombol aksi halaman bila ada. Khusus Ringkasan, dropdown periode berada di sebelahnya.
- Label kecil "ADMIN" memakai gaya `.eyebrow` di atas breadcrumb pada halaman Ringkasan saja.

## 4. Komponen UI

### 4.0 Tipografi, jarak, dan bentuk

| Elemen | Nilai |
| --- | --- |
| Font judul | `--font-display` (Space Grotesk) |
| Font isi | `--font-sans` (Inter) |
| Font angka tabel dan jam | `--font-mono` (JetBrains Mono), `font-variant-numeric: tabular-nums` |
| Judul halaman (h1) | `--text-heading-sm` (24 px) |
| Judul kartu | 16 px, medium, `--font-display` |
| Teks isi dan sel tabel | 13 px |
| Label dan teks bantu | `--text-caption` (12 px), `--color-fog-veil` |
| Angka besar (metrik) | `--text-heading` (28 px), semibold, tabular-nums |
| Padding halaman | `--spacing-24` (16 px di mobile) |
| Lebar maksimal konten | `--page-max-width` (1200 px), rata tengah. Halaman Riwayat Keramaian memakai lebar penuh |
| Jarak antar kartu | `--spacing-16` |
| Radius kartu | `--radius-cards` |
| Radius input | `--radius-inputs` |
| Radius tombol | `--radius-buttons` (pil) |

### 4.1 Kartu

- Pakai kelas `.glass-card`. Padding dalam `--card-padding` (24 px), 16 px di mobile.
- **Header kartu** (opsional): judul di kiri dengan teks bantu 12 px di bawahnya, kontrol (filter, tombol kecil, tautan "Lihat semua") di kanan. Jarak ke isi 16 px.
- Kartu yang bisa diklik: hover mengubah border menjadi `--color-blueprint-blue` dengan transisi 150 ms.

### 4.2 Tabel data

- Berada di dalam kartu. Padding sel 12 px 16 px.
- Header: tanpa latar penuh, uppercase 11 px semibold, tracking lebar, `--color-fog-veil`, border bawah 1 px `--color-glass-edge`.
- Baris: tinggi minimal 48 px, border bawah 1 px `--color-glass-edge`, hover latar `--color-luminous-fill`. Baris yang bisa diklik memakai kursor pointer dan `tabindex="0"`.
- Kolom angka rata kanan, `--font-mono`. Nilai kosong tampil sebagai "-".
- Kolom `no` dan `tanggal` menempel di kiri (sticky) saat tabel digulir horizontal, dengan latar `--surface-deep-glass` agar teks di bawahnya tidak tembus.
- Kolom aksi: tombol Soft kecil "Detail".

### 4.3 Form dan slider

- Label: 13 px, semibold, `--color-frost-glow`, margin bawah 6 px.
- Input: tinggi 40 px, latar `--color-luminous-fill`, border 1 px `--color-glass-edge`, radius `--radius-inputs`, teks `--color-frost-glow`.
- Fokus: border `--color-blueprint-blue` dan ring 2 px `--color-blueprint-blue` 25%.
- Slider: memakai `input[type="range"]` yang ada. CSS admin mengganti warna thumb menjadi `--color-blueprint-blue` (lihat bagian 2).
- Pasangan slider dan input angka: slider di kiri, input angka mono selebar 72 px di kanan, dengan satuan sebagai teks akhiran ("%", "dtk", "x").
- Galat: teks 12 px `--color-status-alert` di bawah field dengan ikon peringatan, border input berubah `--color-status-alert`.

### 4.4 Tombol

| Variasi | Tampilan | Pemakaian |
| --- | --- | --- |
| Primary | Latar `--gradient-ice-highlight`, teks `--color-midnight-canvas`, tanpa border | Simpan, Unduh CSV, Masuk |
| Ghost | Kelas `.btn-ghost` yang ada, focus ring diganti `--color-blueprint-blue` | Batal, Lihat Dashboard, Muat ulang, Reset filter |
| Soft | Latar `--color-luminous-fill`, teks `--color-blueprint-blue`, border `--color-glass-edge` | Detail di baris tabel, Ekspor di header kartu |
| Danger | Latar `--color-status-alert` 15%, teks dan border `--color-status-alert`. Di dialog: latar solid `--color-status-alert`, teks putih | Kembalikan Default |

Semua tombol berbentuk pil, tinggi 40 px (36 px untuk yang kecil), font-weight medium, transisi 200 ms. Tombol nonaktif memakai opacity 0.45 dan kursor `not-allowed`.

### 4.5 Badge level dan status

Badge memakai bentuk `.badge` yang ada (radius `--radius-badges`, 12 px) dan selalu memuat ikon 12 px dan teks.

| Nilai | Ikon | Warna teks dan ikon | Latar |
| --- | --- | --- | --- |
| Menunggu | clock | `--color-status-warn` | `rgba(228, 109, 76, 0.10)` |
| Peringatan 1 | bell | `--color-ember-glow` | `rgba(228, 109, 76, 0.16)` |
| Peringatan 2 | triangle-alert | `--color-status-alert` | `rgba(228, 109, 76, 0.24)` |
| Berlangsung | activity, dengan `.dot-pulse` | `--color-blueprint-blue` | `rgba(182, 217, 252, 0.12)` |
| Selesai | check | `--color-status-safe` | `rgba(38, 150, 132, 0.12)` |
| Terputus | wifi-off | `--color-fog-veil` | `--color-luminous-fill` |

Ketiga level memakai bobot visual naik (latar makin pekat) dan ikon berbeda, sehingga admin tetap bisa membedakannya tanpa warna. `.dot-pulse` mati bila pengguna memilih `prefers-reduced-motion`.

### 4.6 Toast

- Muncul di pojok kanan bawah, geser masuk dari bawah, lebar maksimal 360 px, radius `--radius-modals`, bayangan `--shadow-modal`.
- Isi: ikon, satu kalimat pendek. Variasi sukses (`--color-status-safe`), galat (`--color-status-alert`), info (`--color-blueprint-blue`) hanya pada ikon dan garis kiri 3 px.
- Hilang otomatis setelah 4 detik. Memakai `role="status"` (galat memakai `role="alert"`).

### 4.7 Dialog konfirmasi

- Modal di tengah layar, overlay `rgba(5, 6, 15, 0.75)` dengan blur.
- Kartu maksimal 400 px, radius `--radius-modals`, padding 24 px, bayangan `--shadow-modal`.
- Ikon peringatan di atas, kalimat yang menyebut tindakannya, dua tombol pil: "Batal" (Ghost) dan aksi (Danger).
- Fokus awal berada di "Batal". `Esc` menutup dialog.

### 4.8 Pagination

- Footer kartu tabel, dipisah border atas 1 px `--color-glass-edge`. Kiri: "Menampilkan 1-25 dari 240". Kanan: tombol panah dan tombol angka.
- Tombol angka bulat 32 px. Halaman aktif: latar `--color-luminous-fill`, border `--color-blueprint-blue`, teks `--color-pure-white`.
- Ukuran halaman bawaan 25 kejadian.

### 4.9 Kartu metrik

- Memakai `.glass-card`. Baris atas: label 12 px `--color-fog-veil` dan ikon kecil di kanan.
- Angka utama: 28 px, semibold, `--color-pure-white`, tabular-nums.
- Teks bantu di bawah angka: 12 px `--color-fog-veil` (contoh: "dibanding 3 kemarin").
- Kartu yang berisi tautan menuju daftar terkait memakai aturan hover 4.1.

### 4.10 Grafik SVG

Grafik digambar sebagai SVG buatan sendiri di `components/admin/`, tanpa pustaka grafik, karena `CLAUDE.md` melarang dependensi besar baru.

- **Grafik tren (kejadian per hari):** batang bertumpuk per hari, satu segmen per level. Garis grid horizontal putus-putus `--color-gridline-blue`, sumbu X berisi tanggal pendek (contoh: "09 Nov"), tinggi 220 px. Tooltip saat hover menampilkan tanggal dan jumlah per level.
- **Legenda:** pill kecil di kanan header kartu berisi ikon level, nama, dan jumlah, sehingga level tidak dibedakan hanya lewat warna segmen. Segmen memakai pola isi berbeda per level (polos, garis diagonal, titik) selain warnanya.
- **Grafik jam ramai (kejadian per jam):** 24 batang tipis untuk jam 00 sampai 23, warna `--color-signal-blue`, batang tertinggi diberi label angka. Sumbu X menampilkan jam 00, 06, 12, 18.
- Ringkasan teks untuk pembaca layar: `role="img"` dengan `aria-label` yang menyebut total dan puncaknya.
- Kosong: teks "Belum ada kejadian pada periode ini." di tengah area grafik.

### 4.11 Drawer detail kejadian

- Memakai kelas `.drawer-panel` dan `.drawer-overlay` yang ada (lebar `min(420px, 92vw)`, masuk dari kanan).
- Header: "Kejadian #[no]" dan badge status, tombol tutup di kanan.
- Isi dikelompokkan dalam lima blok, tiap blok berjudul label kecil uppercase dan daftar pasangan label dan nilai:
  1. **Waktu:** tanggal, hari, jam mulai, jam selesai, jam puncak.
  2. **Tingkat keramaian:** level tertinggi, skor puncak, skor rata-rata, durasi ramai, durasi sangat ramai.
  3. **Alarm:** alarm 1, alarm 2, jam alarm pertama, detik ke alarm pertama.
  4. **Volume:** RMS rata-rata, RMS maksimum.
  5. **Setting saat kejadian:** ambang 1, ambang 2, mic gain.
- `Esc` dan klik overlay menutup drawer. Fokus kembali ke baris yang membukanya.

## 5. Halaman per halaman

### 5.1 Ringkasan (`/admin`)

```
Selamat malam, admin                    [7 hari v]  [Lihat Dashboard]
Ringkasan kejadian keramaian laboratorium.

┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐
│ Kejadian   │ │ Peringatan │ │ Skor       │ │ Sedang     │
│ hari ini   │ │ 2 hari ini │ │ puncak     │ │ berlangsung│
│ 6          │ │ 1          │ │ 92%        │ │ 0          │
└────────────┘ └────────────┘ └────────────┘ └────────────┘
┌──────────────────────────────┐ ┌──────────────────────────┐
│ Kejadian per Hari            │ │ Aksi Cepat               │
│ (grafik batang bertumpuk)    │ │ [Ekspor Data]            │
└──────────────────────────────┘ │ [Lihat Dashboard]        │
┌──────────────────────────────┐ ├──────────────────────────┤
│ Jam Paling Ramai             │ │ Kejadian Terbaru         │
│ (24 batang)                  │ │ (daftar 6 entri)         │
└──────────────────────────────┘ └──────────────────────────┘
```

- **Sapaan:** "Selamat [pagi/siang/sore/malam], [username]" (h1) dan subjudul "Ringkasan kejadian keramaian laboratorium." Kata sapaan mengikuti jam lokal browser.
- **Dropdown periode** (pil, kanan atas): "7 hari" (bawaan), "30 hari", "90 hari". Memengaruhi grafik tren dan grafik jam ramai. Kartu metrik selalu menunjukkan kondisi hari ini.
- **Baris 1, empat kartu metrik** (4.9), empat kolom di desktop:
  - Kejadian hari ini: jumlah kejadian dengan `tanggal` hari ini.
  - Peringatan 2 hari ini: jumlah kejadian berlevel Peringatan 2 hari ini.
  - Skor puncak hari ini: nilai `skor_puncak` tertinggi hari ini, atau "-" bila belum ada.
  - Sedang berlangsung: jumlah kejadian berstatus Berlangsung, dengan ikon `.dot-pulse` bila lebih dari 0.
- **Kolom kiri (8 dari 12 kolom):** kartu Kejadian per Hari (4.10) dan kartu Jam Paling Ramai (4.10).
- **Kolom kanan (4 dari 12 kolom):** kartu Aksi Cepat berisi tombol Primary "Ekspor Data" dan tombol Ghost "Lihat Dashboard", lalu kartu Kejadian Terbaru.
- **Kejadian Terbaru:** maksimal 6 entri. Tiap entri berisi ikon bulat 36 px sesuai level (latar `--color-luminous-fill`), satu baris teks 13 px ("Peringatan 2, skor 88%"), dan waktu relatif 11 px `--color-fog-veil` ("2 jam lalu"). Entri menuju drawer detail. Tautan "Lihat semua" di dasar kartu menuju Riwayat Keramaian.
- **Responsif:** di bawah 1200 px menjadi satu kolom dengan urutan metrik (2 x 2 di tablet, satu kolom di mobile), Aksi Cepat, Kejadian per Hari, Jam Paling Ramai, Kejadian Terbaru.

**Kebutuhan data.** Semua angka dihitung dari tabel `crowd_events`, dengan batas hari mengikuti zona waktu lab (WIB). Halaman ini butuh endpoint ringkasan baru, `GET /admin/summary?days=7|30|90`, yang mengembalikan: jumlah kejadian hari ini, jumlah Peringatan 2 hari ini, skor puncak hari ini, jumlah Berlangsung, deret harian per level, distribusi per jam, dan 6 kejadian terbaru.

### 5.2 Pengaturan (`/admin/pengaturan`)

Tiga kartu bertumpuk dalam satu kolom selebar maksimal 720 px, dengan bilah aksi menempel di bawah layar.

**Kartu "Ambang Alarm"**
- Dua kontrol: Ambang alarm 1 (bawaan 60%) dan Ambang alarm 2 (bawaan 75%). Tiap kontrol berupa slider dan input angka (4.3) dengan teks bantu satu kalimat.
- Di bawahnya, **pratinjau skala** berupa batang horizontal 0 sampai 100% dengan dua penanda: "Alarm 1 · 60%" dan "Alarm 2 · 75%". Penanda memakai ikon dan label teks, dan bergeser mengikuti nilai yang diedit.
- Galat inline bila ambang 2 tidak lebih besar dari ambang 1: "Ambang alarm 2 harus lebih besar dari ambang alarm 1."

**Kartu "Waktu Alarm"**
- Tahan tenang (bawaan 3 dtk): lama skor harus di bawah ambang 1 sebelum status kembali aman.
- Jeda konfirmasi (bawaan 3 dtk): lama skor harus melewati ambang sebelum alarm berbunyi.
- Jeda ulang alarm (bawaan 10 dtk): jarak pengulangan alarm saat ruangan masih ramai.

**Kartu "Mikrofon"**
- Sensitivitas mic (bawaan 2,5x): pengali penguatan mikrofon, rentang 0,5x sampai 5x.
- Teks bantu: "Gain yang lebih tinggi membuat skor lebih mudah naik dan ikut menaikkan nilai RMS yang tercatat."

**Ketentuan umum**
- Rentang, langkah, dan satuan setiap kontrol sama dengan yang dipakai validasi backend dan slider `SettingsDrawer.tsx`.
- Tiap kontrol menampilkan teks "Bawaan: [nilai]" di bawah label.
- **Bilah aksi** (sticky): kiri berisi status "Belum disimpan" (ikon titik dan teks) atau "Tersimpan" (ikon centang dan teks) beserta "Terakhir diubah [tanggal, jam]". Kanan berisi tombol Ghost "Kembalikan Default" dan tombol Primary "Simpan". "Simpan" nonaktif saat tidak ada perubahan atau ada galat.
- "Kembalikan Default" membuka dialog (4.7): "Kembalikan semua pengaturan ke nilai bawaan?"
- Setelah simpan berhasil, toast: "Pengaturan tersimpan. Dashboard menerapkannya dalam beberapa detik." Bila gagal, toast galat dengan pesan dari server.

### 5.3 Riwayat Keramaian (`/admin/keramaian`)

Satu kartu besar berlebar penuh.

- **Header kartu:** judul "Riwayat Keramaian" dan pil abu "[n] data" di kiri. Kontrol di kanan: tanggal dari dan sampai, pilihan Level (Semua, Menunggu, Peringatan 1, Peringatan 2), pilihan Status (Semua, Berlangsung, Selesai, Terputus), tombol Ghost "Reset filter", tombol Ghost "Muat ulang", dan tombol Soft "Ekspor" yang membuka halaman Ekspor dengan filter yang sedang aktif.
- **Tabel** 21 kolom (tabel di bawah), urutan terbaru di atas, footer berisi pagination (4.8).
- **Klik baris** membuka drawer detail (4.11).
- Kolom Level dan Status memakai badge (4.5).

| Kolom | Label header | Tampilan |
| --- | --- | --- |
| no | No | Angka, rata kiri, sticky |
| tanggal | Tanggal | "09 Nov 2026", sticky |
| hari | Hari | Teks |
| jam_mulai | Jam Mulai | Mono, HH:MM:SS |
| jam_selesai | Jam Selesai | Mono, "-" bila Berlangsung |
| jam_puncak | Jam Puncak | Mono, HH:MM:SS |
| durasi_ramai_detik | Durasi Ramai (dtk) | Angka, rata kanan |
| durasi_sangat_ramai_detik | Durasi Sangat Ramai (dtk) | Angka, rata kanan |
| level_tertinggi | Level Tertinggi | Badge level |
| skor_puncak | Skor Puncak (%) | Angka, rata kanan |
| skor_rata_rata | Skor Rata-rata (%) | Angka satu desimal, koma |
| alarm_1 | Alarm 1 | Angka, rata kanan |
| alarm_2 | Alarm 2 | Angka, rata kanan |
| jam_alarm_pertama | Jam Alarm Pertama | Mono, "-" bila belum ada |
| detik_ke_alarm_pertama | Ke Alarm Pertama (dtk) | Angka, "-" bila belum ada |
| rms_dbfs_rata_rata | RMS Rata-rata (dBFS) | Angka dua desimal, koma |
| rms_dbfs_maksimum | RMS Maks (dBFS) | Angka dua desimal, koma |
| status_kejadian | Status | Badge status |
| ambang_1 | Ambang 1 (%) | Angka, rata kanan |
| ambang_2 | Ambang 2 (%) | Angka, rata kanan |
| mic_gain | Gain Mic | Angka satu desimal, "x" |

Angka di UI memakai format Indonesia (desimal koma) lewat `toLocaleString("id-ID")`.

### 5.4 Ekspor Data (`/admin/keramaian/ekspor`)

Dua kolom di 1024 px ke atas (kolom utama 7, kolom samping 5), satu kolom di bawahnya.

- **Kartu "Filter Data"** (kolom utama): tanggal dari dan sampai, Level, Status. Nilai awal berasal dari query string bila admin datang dari tombol "Ekspor" di Riwayat.
- **Kartu "Format"** (kolom utama): dua pilihan berbentuk kartu radio.
  - "CSV untuk Excel Indonesia": pemisah titik koma, desimal koma, UTF-8 dengan BOM. Pilihan bawaan.
  - "CSV standar": pemisah koma, desimal titik, UTF-8 dengan BOM.
- **Kartu "Ringkasan Ekspor"** (kolom samping): jumlah baris yang akan diekspor, rentang tanggal, contoh nama file (`silentguard-keramaian-20261109-104200.csv`), dan daftar 21 kolom dalam bentuk lipat (collapsible).
- **Aksi:** tombol Primary "Unduh CSV" dengan ikon `download`. Tombol nonaktif bila jumlah baris 0, disertai teks "Tidak ada data pada filter ini."
- Unduhan memakai tautan ke endpoint ekspor dengan atribut `download`. Cookie sesi ikut terkirim karena origin-nya sama.

### 5.5 Login (`/admin/login`)

- Tidak memakai rail maupun laci. Layout tersendiri.
- Latar `--surface-midnight-canvas` dengan spotlight bawaan `body::after`. Tidak ada ShapeGrid atau efek interaktif.
- Satu `.glass-card` selebar maksimal 400 px di tengah layar: logo, judul "Panel Admin" (`--font-display`), subjudul "Masuk untuk mengatur SilentGuard Lab.", field username, field kata sandi dengan tombol tampil dan sembunyi, tombol Primary "Masuk" selebar penuh.
- Galat tampil di atas form dengan `.error-banner` yang ada. Pesan gagal tidak menyebut apakah username atau kata sandi yang salah. Saat backend membalas 429, pesan memakai kalimat dari server (percobaan terlalu banyak).
- Tautan "Kembali ke Dashboard" di bawah form.
- Tombol "Masuk" menampilkan teks "Memeriksa..." dan nonaktif selama permintaan berjalan.

## 6. State kosong, memuat, dan galat

**Kosong.** Riwayat Keramaian tanpa data menampilkan ikon `activity` besar berwarna `--color-fog-veil`, judul "Belum ada kejadian keramaian", subjudul "Kejadian muncul di sini setelah dashboard mendeteksi keramaian.", dan tombol Ghost "Lihat Dashboard". Filter yang tidak menghasilkan baris menampilkan "Tidak ada kejadian pada filter ini." dengan tombol "Reset filter".

**Memuat.** Tabel dan kartu metrik menampilkan blok placeholder berlatar `--color-luminous-fill` dengan animasi `.animate-pulse-slow` yang sudah ada. Animasi mati bila pengguna memilih `prefers-reduced-motion`.

**Galat.** Kegagalan memuat data menampilkan `.error-banner` di dalam kartu terkait dengan tombol "Coba lagi". Sesi habis (401) mengarahkan admin ke `/admin/login`.

## 7. Responsif

| Lebar | Navigasi | Isi |
| --- | --- | --- |
| 1200 px ke atas | Rail 64 px dan flyout hover | Ringkasan dua kolom (8 + 4). Konten maksimal 1200 px, kecuali Riwayat Keramaian yang berlebar penuh |
| 768 sampai 1199 px | Rail 64 px dan flyout hover | Satu kolom. Kartu metrik 2 x 2. Tabel keramaian digulir horizontal |
| Di bawah 768 px | Laci hamburger 280 px dengan label dan akordeon | Satu kolom, padding 16 px. Kartu metrik satu kolom. Riwayat Keramaian tampil sebagai daftar kartu ringkas (tanggal, jam mulai, level, skor puncak, status) dan ketukan membuka drawer detail. Bilah aksi Pengaturan tetap menempel di dasar layar tanpa offset rail |

Pada perangkat sentuh selebar 768 px ke atas, rail tetap tampil dan flyout dibuka dengan ketukan pertama (lihat 3.3).

## 8. Implementasi di Next.js

Panel memakai App Router. Sebelum menulis kode, jalankan `npm install` di `frontend` lalu baca dokumen yang relevan di `node_modules/next/dist/docs/`. `frontend/AGENTS.md` menyatakan versi Next.js ini punya perubahan breaking, dan `next.config.ts` mengaktifkan `cacheComponents`.

### 8.1 Struktur route dan file

```
frontend/
├── app/admin/
│   ├── admin.css                    # kelas .adm-* berbasis token globals.css
│   ├── login/page.tsx               # tanpa rail
│   └── (panel)/
│       ├── layout.tsx               # memasang AdminShell
│       ├── page.tsx                 # Ringkasan
│       ├── pengaturan/page.tsx
│       └── keramaian/
│           ├── page.tsx             # Riwayat Keramaian
│           └── ekspor/page.tsx
├── components/admin/
│   ├── AdminShell.tsx               # rail, flyout, header, laci mobile, guard sesi
│   ├── AdminRail.tsx
│   ├── RailFlyout.tsx
│   ├── PageHeader.tsx
│   ├── MetricCard.tsx
│   ├── TrendChart.tsx               # SVG
│   ├── HourChart.tsx                # SVG
│   ├── EventsTable.tsx
│   ├── EventDetailDrawer.tsx
│   ├── LevelBadge.tsx
│   ├── StatusBadge.tsx
│   ├── SettingField.tsx
│   ├── ThresholdPreview.tsx
│   ├── Toast.tsx
│   ├── ConfirmDialog.tsx
│   └── icons.tsx
└── lib/
    ├── admin-api.ts                 # klien API admin (credentials same-origin)
    └── admin-nav.ts                 # konfigurasi menu, satu sumber untuk rail, flyout, laci, breadcrumb
```

Folder `(panel)` adalah route group, jadi URL tetap `/admin`, `/admin/pengaturan`, dan seterusnya. Halaman login berada di luar group agar tidak memakai rail.

### 8.2 Aturan implementasi

- **Menu satu sumber.** `lib/admin-nav.ts` memuat daftar grup, sub-halaman, ikon, route, dan deskripsi. Rail, flyout, laci mobile, dan breadcrumb membaca daftar ini.
- **Item aktif** ditentukan dari `usePathname()` di komponen client.
- **Navigasi** memakai `next/link`.
- **Guard sesi.** `AdminShell` memanggil `GET /auth/me` lewat `lib/admin-api.ts`. Bila 401, ia mengarahkan ke `/admin/login`. Bila ingin pengecekan di sisi server, pilih mekanismenya setelah membaca dokumen Next di `node_modules`, karena nama dan perilaku middleware atau proxy dapat berbeda antar versi.
- **Pengambilan data** terjadi di komponen client, karena sesi berupa cookie HttpOnly yang diteruskan proxy `/api` di `next.config.ts`. Semua fetch memakai `credentials: "same-origin"`.
- **`cacheComponents`.** Halaman admin berisi data dinamis per pengguna. Periksa di dokumen versi ini cara membungkus hook seperti `useSearchParams` (Suspense atau pola lain) agar `npm run build` lulus.
- **Metadata.** Halaman admin memakai judul "Admin | SilentGuard Lab" dan `robots: { index: false, follow: false }`.
- **Gaya.** Tulis kelas di `app/admin/admin.css` dengan awalan `.adm-`, impor di layout admin, dan rujuk token `globals.css` dengan `var(--...)`. Jangan menulis nilai warna heksadesimal baru. Kelas global yang ada (`.glass-card`, `.btn-ghost`, `.badge`, `.eyebrow`, `.drawer-panel`, `.drawer-overlay`, `.error-banner`) dipakai ulang.
- **Logika di `lib/`.** Format angka, format tanggal Indonesia, dan penyusunan query filter berada di `lib/`, bukan di dalam komponen.
- **Tanpa dependensi baru.** Ikon dan grafik berupa SVG buatan sendiri. Aturan ini berasal dari `CLAUDE.md`.
- **Tanpa React Bits.** Jangan mengimpor `ShapeGrid` atau komponen sejenis di route `/admin`.
- **TypeScript `strict`** dan hindari `any`.
- **Teks antarmuka** berbahasa Indonesia, kalimat pendek dan sopan, tanpa tanda pisah em dash.
