# Demo publik: model keamanan dan operasional

Dokumen ini menjelaskan cara menjalankan Lapor YA! sebagai demo publik yang aman dicoba siapa saja, dan apa yang sengaja dibatasi. Mode ini dikendalikan oleh `PUBLIC_DEMO=true` dan **tidak berpengaruh** pada deployment biasa.

## Prinsip

1. **Tidak ada data sungguhan.** Demo berjalan di stack terpisah (database, secret, dan domain sendiri) dengan data fiktif. Tidak ada akun pengunjung yang dibuat dan tidak ada email yang dikumpulkan atau dikirim.
2. **Mudah dicoba.** Pengunjung memilih peran (Karyawan, IT Support, atau Admin) dan langsung masuk. Tanpa daftar, tanpa email, tanpa kata sandi.
3. **Tertutup secara default.** Tamu hanya boleh melakukan daftar aksi tulis yang disebut eksplisit. Route baru otomatis ditolak sampai ditambahkan ke daftar.
4. **Bisa dibuang kapan saja.** Seluruh isi database demo dihapus dan diisi ulang secara berkala.

## Cara kerja

| Bagian | Perilaku |
| --- | --- |
| Masuk | `POST /api/v1/auth/demo` dengan peran. Server memilih akun tamu dengan sesi aktif paling sedikit dari kumpulan akun (6 Karyawan, 3 IT Support, 2 Admin) dan membuat sesi **30 menit**. Batas 20 permintaan per jam per IP dan 150 sesi aktif sekaligus. |
| Akun tamu | Alamat `*@demo.lapor-ya.invalid` (domain yang tidak dapat dikirimi email). Kata sandinya acak dan dibuang saat seed, jadi tidak ada yang bisa masuk dengan kata sandi. |
| Jalur kredensial | Login kata sandi, pendaftaran, lupa/reset kata sandi, dan Google ditolak (403) untuk semua orang selama demo publik aktif. |
| Aksi tulis tamu | Hanya: membuat dan memperbarui tiket, membalas tiket, menandai baca, pengingat, tautan tiket, filter tersimpan, notifikasi, Tasks pribadi, dan keluar. |
| Ditolak untuk tamu | Pengguna, kategori, SLA, grup divisi, chat, pencabutan akses peserta tiket, dan semua route lain yang tidak terdaftar. Admin tamu dapat **melihat** halaman ini, tetapi tidak dapat mengubahnya. |
| Unggah gambar | Dinonaktifkan. Server menolak permintaan tulis tamu di atas 64 KB atau dengan transfer chunked sebelum file dibaca, dan antarmuka menonaktifkan tombol lampiran. Tidak ada file pengunjung yang tersimpan. |
| Reset | Layanan `demo-reset` menghapus semua tabel (kecuali kebijakan SLA dan pengaturan workspace dari migrasi) lalu mengisi ulang 18 tiket fiktif dan akun tamu. Nomor tiket kembali ke HD-1001 dan semua sesi berakhir. Default tiap 3600 detik (`DEMO_RESET_INTERVAL_SECONDS`). |

## Pengaman terhadap salah konfigurasi

- Server **menolak start** dengan `PUBLIC_DEMO=true` jika database berisi akun selain `@example.com` dan `@demo.lapor-ya.invalid`.
- Reset **menolak berjalan** dengan alasan yang sama, sebelum menghapus apa pun.
- Reset dan seed demo hanya berjalan dengan `PUBLIC_DEMO=true`. Seed biasa tetap menolak `NODE_ENV=production`.
- `DEMO_MODE=true` (data contoh lokal) tetap dilarang di produksi. Demo publik memakai flag terpisah.
- Swagger tidak aktif di produksi, cookie sesi `Secure` dan `SameSite=Strict`, dan semua permintaan tulis tetap memerlukan token CSRF.

## Menjalankan

```sh
cp .env.example .env.demo   # isi POSTGRES_PASSWORD, SESSION_SECRET, FRONTEND_URL (HTTPS)
docker compose -p lapor-ya-demo --env-file .env.demo \
  -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.demo.yml up -d --build
```

Gunakan nilai `POSTGRES_PASSWORD` dan `SESSION_SECRET` yang **berbeda** dari deployment lain. Atur `TRUST_PROXY_HOPS` sesuai rantai proxy agar batas per IP memakai alamat pengunjung yang benar. Layanan `demo-reset` menjalankan seed saat pertama naik, sehingga akun tamu langsung tersedia.

## Yang perlu dipahami pengunjung dan pemilik

- Demo adalah **sandbox bersama**. Pengunjung yang memakai peran sama berbagi akun dari kumpulan yang sama, jadi teks yang diketik satu orang dapat terlihat oleh orang lain sampai reset berikutnya. Banner dan halaman masuk menyatakan ini dan meminta pengunjung tidak memasukkan data pribadi.
- Tidak ada pemindaian isi teks. Perlindungannya adalah batas panjang, tanpa unggah, sesi singkat, dan reset berkala.
- Batas laju global (100 permintaan per menit untuk anonim, 240 untuk akun) tetap berlaku.
- Gate lokal lulus, tetapi demo ini **belum di-deploy**. Verifikasi HTTPS, header IP klien di balik proxy, dan alarm pada domain tujuan tetap menjadi syarat sebelum membagikan URL (lihat [release checklist](release-checklist.md)).

## Verifikasi

`npm run test:demo` memeriksa dua belas hal pada database sementara: metode login publik, penutupan jalur kredensial, peran tidak dikenal, umur sesi 30 menit, penolakan aksi tulis Admin tamu, aksi yang tetap diizinkan, penolakan unggah, isolasi tiket Karyawan tamu, logout, sebaran akun, sesi kedaluwarsa, dan database yang hanya berisi akun fiktif. Pengujian unit `demo.guard.spec.ts` mencakup daftar izin, ukuran badan, dan identifikasi tamu.
