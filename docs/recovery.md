# Backup dan pemulihan database + gambar

Database dan `comment_images` adalah satu titik pemulihan. Backup SQL saja tidak cukup untuk conversation bergambar. Contoh ini menggunakan project `lapor-ya`; ganti nama project/env sesuai deployment. Tambahkan `-f docker-compose.yml -f docker-compose.prod.yml` pada setiap perintah Compose production, atau ekspor `COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml` sebelum menjalankannya.

## Membuat backup konsisten

Siapkan maintenance window agar tidak ada penulisan ketika kedua store disalin. Pastikan direktori backup terenkripsi/terbatas dan tersedia salinan di host berbeda. Jangan commit backup atau env.

```sh
umask 077
mkdir -p backups
export COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml
docker compose -p lapor-ya --env-file .env.prod stop frontend backend
docker compose -p lapor-ya --env-file .env.prod exec -T postgres pg_dump -U lapor_ya -d lapor_ya -Fc > backups/database.dump
docker compose -p lapor-ya --env-file .env.prod run --rm --no-deps -T backend tar -cf - -C /app/var/comment-images . > backups/images.tar
docker compose -p lapor-ya --env-file .env.prod up -d backend frontend
shasum -a 256 backups/database.dump backups/images.tar > backups/SHA256SUMS
```

Pastikan setiap perintah exit 0 sebelum menganggap backup berhasil. Jangan melanjutkan backup dengan file dump/archive kosong. Catat waktu, versi image dan jumlah metadata attachment; jangan mencatat password, isi sesi atau URL koneksi privat di laporan publik.

## Restore ke lingkungan baru

Gunakan project/env berbeda, database dan volume gambar baru, versi image yang sama, serta port frontend yang tidak bentrok. Jangan memakai `down -v` pada project aktif. Siapkan env private dan override port/image terlebih dahulu; perintah berikut mengasumsikan konfigurasi tujuan telah tersedia.

```sh
shasum -a 256 -c backups/SHA256SUMS
docker compose -p lapor-ya-restored --env-file .env.restore.local up -d postgres
docker compose -p lapor-ya-restored --env-file .env.restore.local exec -T postgres pg_restore -U lapor_ya -d lapor_ya --no-owner < backups/database.dump
docker compose -p lapor-ya-restored --env-file .env.restore.local run --rm --no-deps -T backend tar -xf - -C /app/var/comment-images < backups/images.tar
docker compose -p lapor-ya-restored --env-file .env.restore.local up -d backend frontend
```

Tunggu health database sebelum pg_restore. Database tujuan harus kosong. Named volume baru mendapat kepemilikan `node` dari image backend; archive mempertahankan file privat. Mount hasil restore di lokasi `ATTACHMENT_STORAGE_DIR` yang sama. Jangan menjalankan seeder demo.

Sebelum mengalihkan trafik, periksa jumlah tiket/komentar/attachment/audit, quote dan urutan conversation; login HTTPS, akses gambar penuh/thumbnail sesuai izin; hash file dari backup; pembuatan tiket baru dan sequence; serta restart backend. Pilih secret sesi lama hanya jika ingin mempertahankan sesi hasil backup. Untuk pemulihan setelah insiden, gunakan secret baru dan hapus sesi pada database tujuan agar seluruh akun login ulang.

Uji otomatis `npm run test:docker` membuat dua project disposable, memakai HTTPS lokal, mengunggah gambar asli, menghentikan penulisan, menyalin kedua store, lalu memeriksa hasil melalui API dan Chrome pada volume baru. Script membersihkan hanya project yang dibuatnya. Ini tidak menggantikan latihan recovery pada infrastruktur/domain production yang sebenarnya.

## Batas deployment

Storage lokal dan limit dua upload multipart berlaku per proses backend. Sebelum multi-host/replica, sediakan shared private storage dan koordinasi kapasitas sesuai pengukuran beban; jangan meletakkan file di public CDN. Tidak ada klaim load test production atau zero-downtime backup. Rekonsiliasi per jam mempertahankan file yang direferensikan serta membersihkan orphan berumur lebih dari 24 jam dalam batch 100 key.
