# Penyempurnaan UI/UX helpdesk — 15 Oktober 2026

## Cakupan dan baseline

Audit frontend dari `main.tsx → App.tsx → Shell/RoleRoute → pages`, seluruh 14 layar/varian, komponen bersama, `app.css`, scaffold Tailwind, sesi, query, form, dan API. Runtime hanya memuat `app.css`; `index.css` adalah scaffold Tailwind yang tidak diimpor. Tidak mengaktifkan scaffold itu karena nama tokennya bertabrakan dengan token produk.

Baseline browser direkam dengan API nyata dan database test sementara: `test-results/screenshots/polish-before-*.png`. Screenshot Ringkasan, Semua Tiket, dan detail mobile diperiksa langsung sebelum implementasi.

## Masalah menurut dampak

| Prioritas | Lokasi baseline                                          | Masalah dan akibat                                                                                         | Tindakan                                                                                                 |
| --------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| P1        | `components/shell.tsx:193`, `components/ui.tsx:202`      | Demo, toolbar, breadcrumb statis dan judul mengambil beberapa baris; antrean berada terlalu rendah.        | Satu baris konteks workspace dan aksi; breadcrumb hanya untuk navigasi kembali yang bermakna.            |
| P1        | `app.css:1840`                                           | Properti ditempatkan di atas percakapan pada mobile melalui CSS order, tidak sesuai urutan DOM/fokus.      | Percakapan mengikuti urutan DOM; tautan mobile menuju penanganan untuk akses cepat.                      |
| P1        | `components/ui.tsx:159`, form login/create/user/category | Error inline tersedia, tetapi form dengan beberapa error tidak memiliki ringkasan yang dapat difokuskan.   | Ringkasan error bertaut ke field, fokus hanya sesudah submit gagal; validasi dan submit dipertahankan.   |
| P1        | `pages/login.tsx:54`, `pages/detail.tsx:680`             | Heading utama login tersembunyi pada mobile; tab belum mendukung Home/End dan panah belum mencegah scroll. | Heading login selalu terlihat, semantik main, keyboard tab lengkap.                                      |
| P2        | `app.css:430–740`, `app.css:900–1160`                    | Metadata, badge, feed, label properti sering 10–11 px; hirarki teks lemah.                                 | Skala 12/13/14/16/26 px, rem untuk teks bersama; angka tabular.                                          |
| P2        | `pages/tickets.tsx:229`, `app.css:768`                   | Filter lanjutan mengambil baris sendiri ketika tertutup; kontrol pencarian kurang jelas saat fokus.        | Filter lanjutan ringkas dan bisa dibuka, fokus pada pembungkus pencarian, filter tetap di URL.           |
| P2        | `app.css:520`, `pages/dashboard.tsx:85`                  | Empat kartu metrik dan border berulang menambah kebisingan; feed tidak seimbang dengan grafik.             | Satu strip metrik dengan pemisah, ukuran feed terbaca dan ritme section konsisten.                       |
| P2        | `app.css:1538`, `app.css:1752`                           | Deskripsi preview punya scroll bersarang; posisi inbox mobile memakai offset dari pemicu yang rapuh.       | Satu area scroll preview; inbox mobile dibatasi viewport.                                                |
| P2        | `pages/admin.tsx`, `pages/users.tsx`                     | Banyak tombol sekunder berbatas tebal, nama aksi berulang tidak memberi konteks pengguna/kategori.         | Tombol sekunder lebih tenang, nama aksesibel dengan konteks baris, form dan daftar mengikuti token sama. |
| P3        | `app.css:1`, `pages/login.tsx`, `components/shell.tsx`   | Nilai warna netral/shadow berulang; logo tanpa dimensi; ikon dekoratif belum semuanya tersembunyi.         | Token semantik pada fondasi existing, dimensi logo, ikon dekoratif aria-hidden.                          |

## Arah desain

**Operational clarity**: enterprise SaaS minimal dengan grid yang rapi, densitas kerja sedang, sans sistem, permukaan putih di atas slate sangat muda, satu biru untuk aksi/seleksi, warna status hanya untuk makna operasional. Identitas tetap logo A dan nomor HD biru. Dials UI UX Pro Max: variance 2, motion 1, density 8.

Pencarian lokal UI UX Pro Max dilakukan untuk arah produk dan ringkasan error. Hasil kedua (`B2B SaaS dashboard`) cocok untuk gaya minimal dan palet SaaS biru. Rekomendasi hero/CTA pemasaran, aksen oranye, unduhan font, dan scroll reveal tidak dipakai karena tidak membantu pekerjaan helpdesk. Token existing diperbaiki; tidak ada framework UI atau dependency tambahan.

Aturan audit: [Vercel Web Interface Guidelines](https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md). Pengecualian yang disengaja: tabel, Kanban, dan timeline boleh digulir horizontal dalam region berlabel; pagination 20/100 tetap dipertahankan; label Indonesia mengikuti bahasa produk, bukan aturan kapitalisasi/ampersand bahasa Inggris. Tidak mengubah workflow, status, izin, sesi, kontrak API, query keys, atau backend.

## Verifikasi

- Lint frontend dan TypeScript project references diperiksa melalui script yang tersedia; build frontend membuat output production. Hasil akhir tercatat pada `docs/verification.md`.
- Vitest: 121/121 PASS; unit existing backend/helpers, tanpa penambahan unit React yang sekadar mengulang markup.
- QA visual/interaksi: 17 PASS, 81 kondisi tampilan dan 5.855 teks tanpa kegagalan kontras. Lima lebar: 320, 390, 768, 1024, 1440 px; ditambah landscape 768×390 dan reduced motion. Tidak ditemukan horizontal overflow halaman pada kondisi ini.
- Pemeriksaan langsung screenshot: Ringkasan desktop, daftar desktop/mobile, Kanban desktop, timeline desktop, Alur mobile, detail mobile, create mobile, pengguna desktop, grup desktop, login mobile, dialog validasi 320 px, preview panjang mobile dan notifikasi 320 px.
- Alur diuji dengan API nyata: 75 E2E, 21 CRUD pengguna/popup, 17 tampilan tiket, dan suite tindak lanjut (termasuk pembatalan/konfirmasi hapus pengingat). Laporan JSON disimpan di `test-results/`.
- Regresi tes menyesuaikan accessible name aksi per baris, fokus pemilih view native mobile, serta satu area scroll preview. Pemeriksaan fungsi, izin, persistensi, konflik versi dan batas viewport tidak dilemahkan.
- Source backend, schema/migration dan database aplikasi tidak diubah. Semua fixture berada di database test sementara terisolasi, dihapus oleh harness setelah suite.

## Batas dan tindak lanjut

Pengujian browser memakai Chromium/Chrome desktop headless. Belum melakukan audit pembaca layar manual, Safari/Firefox, perangkat sentuh nyata atau pengukuran performa lapangan. Ini bukan sertifikasi kepatuhan WCAG atau bukti kesiapan deployment produksi.

Build masih mengeluarkan peringatan ukuran chunk JS di atas 500 kB yang sudah ada pada baseline. Tidak menambah dependency. Pemecahan bundle per halaman dan pengukuran cold-load dapat dilakukan sebagai tahap performa berikutnya, dengan regresi routing/loading terpisah. Daftar dibatasi pagination 20/100; tidak menambahkan library virtualisasi tanpa bukti bottleneck.

Teks kontrol default pada 320 px ditinjau dengan pengukuran font browser. Filter utama dan properti menjadi satu kolom di bawah 360 px; filter lanjutan menjadi satu kolom pada mobile agar tanggal dan pilihan orang terbaca.
