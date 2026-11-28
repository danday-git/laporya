# Menyiapkan rilis Lapor YA!

Gunakan satu project Compose per perusahaan dengan database, volume gambar privat, dan secret terpisah. Gunakan akun fiktif saat menguji staging. Buat backup dan ambil keputusan GO sebelum mengalihkan trafik.

## Konfigurasi

| Pengaturan | Produksi |
| --- | --- |
| Compose | Gunakan `docker-compose.yml` bersama `docker-compose.prod.yml`; beri nama project yang unik. Backend dan PostgreSQL tetap berada pada jaringan Compose, dan frontend hanya dipublikasikan di loopback. |
| `FRONTEND_URL` | Origin HTTPS persis sesuai domain, tanpa path atau garis miring di akhir. |
| `SESSION_SECRET`, `POSTGRES_PASSWORD` | Buat secret acak baru, simpan di env privat, dan batasi akses. Password PostgreSQL dapat dibuat dengan `openssl rand -hex 32` agar aman untuk URL koneksi Compose. |
| `TRUST_PROXY_HOPS` | Gunakan `2` hanya untuk jalur browser → terminator HTTPS tepercaya → frontend Nginx → backend. Terminator harus mengganti `X-Forwarded-For` dengan alamat klien yang diverifikasi dan menetapkan `X-Forwarded-Proto` sendiri. Jangan beri jalur publik langsung ke port frontend loopback atau backend. Default `1` hanya memercayai hop di depan backend. |
| Media | Mount volume privat persisten di `/app/var/comment-images`. Pantau kapasitas dan umur backup. Jangan layani direktori itu lewat web server umum. |
| Sesi dan demo | Cookie Secure memerlukan HTTPS. Mode production menolak `DEMO_MODE=true`; buat akun admin dari perintah bootstrap dengan input interaktif atau secret yang aman. |

Edge HTTPS perlu redirect HTTP ke HTTPS dan memasang HSTS sesuai kebijakan domain. Endpoint `/api/v1/health` memeriksa database dan akses filesystem media. Pantau hasil endpoint, ruang media, umur backup, jumlah 5xx, dan 429. Tes health hanya memeriksa akses saat diperiksa; alert ruang disk tetap diperlukan.

## Staging dan release

1. Ambil kandidat dari satu commit dan satu set image. Jalankan workflow verifikasi, `npm run test:docker`, dan periksa audit paket produksi.
2. Validasi konfigurasi dengan `docker compose -f docker-compose.yml -f docker-compose.prod.yml --env-file .env.prod config --quiet`. Jalankan staging dengan project terpisah, HTTPS, serta database/volume kosong atau pemulihan salinan anonim.
3. Uji ketiga role, cookie Secure, batas login dari dua jaringan berbeda, event mention dan konfirmasinya, akses gambar, pembuatan tiket, Tasks, laporan, serta restart.
4. Di lingkungan rilis, catat image sebelumnya dan ambil backup database/media konsisten sesuai [runbook recovery](recovery.md). Validasi checksum dan uji restore ke project terpisah sebelum memindahkan trafik.
5. Mulai kandidat melalui Compose. Backend menjalankan migrasi additive saat startup. Tunggu readiness, catat migrasi, dan periksa smoke test melalui origin tujuan.

## Rollback

Jika health, login HTTPS, izin, penyimpanan, atau integritas data gagal, hentikan perubahan dan alihkan trafik kembali ke image sebelumnya setelah memastikan kompatibilitas schema. Untuk masalah integritas, hentikan penulisan dan pulihkan database beserta media dari titik yang sama ke volume baru. Bandingkan checksum, jumlah data, izin, dan sequence tiket sebelum membuka trafik. Simpan volume terdampak untuk investigasi. Putar secret sesi bila insiden menyangkut kepercayaan pada sesi.

Checklist eksternal dan keputusan kandidat ada di [release checklist](release-checklist.md). Rehearsal HTTPS lokal memvalidasi jalur aplikasi dan restore, sementara sertifikat domain, topologi proxy sebenarnya, monitoring, dan keputusan rollback harus dibuktikan pada target.
