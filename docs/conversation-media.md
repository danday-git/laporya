# Conversation: Quote Reply dan gambar privat

## Audit dan keputusan

Conversation berada di `apps/frontend/src/pages/detail.tsx`, memakai React Hook Form/Zod, draft teks di sessionStorage, TanStack Query, mention direktori pengguna/grup, serta notifikasi server. Komentar dibaca menurut `createdAt`, lalu `id`, dengan cursor pagination (50 komentar terakhir per halaman), tanpa realtime transport. Izin baca/balas mengikuti `TicketService.authorized`: support/admin, pelapor, atau peserta tiket yang diundang melalui mention. Tidak ada internal note atau endpoint penghapusan komentar pada implementasi ini.

Model `Comment` awalnya hanya menyimpan teks, penulis, tiket, dan waktu. Tidak ditemukan storage/upload existing. Deployment memakai Nest Express dan PostgreSQL dalam Docker Compose, dengan satu backend pada host. Karena itu gambar disimpan pada direktori privat backend melalui named volume, bukan di kolom teks/Base64 PostgreSQL atau direktori publik. Penyimpanan lokal cocok dengan deployment ini; beberapa host/replica membutuhkan shared private storage sebelum scale-out.

UI UX Pro Max dipakai untuk thumbnail yang ringan, ukuran gambar responsif, feedback proses, dan konsistensi token existing. Arah visual enterprise SaaS tetap memakai palet dan tipografi aplikasi. Web Design Guidelines ditinjau untuk label, focus, keyboard, validasi, pembaca layar, dan ukuran gambar. Event paste sengaja tidak memanggil `preventDefault`, sehingga teks dan shortcut paste tetap bekerja; hanya item clipboard yang benar-benar berupa image file ditambahkan. File picker selalu tersedia sebagai alternatif clipboard dan drag/drop.

## Perubahan data yang kompatibel

Migrasi tambahan `20261015000004_comment_media`:

- `comments.quoted_comment_id`: relasi opsional ke komentar sumber, `ON DELETE SET NULL`.
- `comments.has_quote`: mempertahankan penanda kutipan ketika sumber dihapus; UI menampilkan fallback tanpa membocorkan isi yang tidak tersedia.
- `comments.client_request_id` + unique `(author_id, client_request_id)`: retry request yang sama tidak menggandakan komentar, file, aktivitas, atau notifikasi.
- `comment_attachments`: ID, relasi komentar, storage key privat, nama asli yang disanitasi, MIME hasil normalisasi, ukuran byte, dimensi, urutan, dan waktu.
- Tiket attachment selalu diturunkan dari relasi komentar. Tidak ada pasangan ticket ID terpisah yang dapat menjadi tidak konsisten.

Komentar lama tetap valid, tidak ada backfill konten atau penghapusan data. Referensi kutipan hanya diterima untuk komentar dalam tiket yang sama dan diverifikasi lagi dalam transaksi. Isi kutipan tidak disalin menjadi snapshot permanen. Penulis, timestamp, mention, peserta, urutan conversation, read state, aktivitas, dan notifikasi mengikuti alur existing.

## API

Endpoint existing `POST /api/v1/tickets/:id/comments` tetap menerima JSON untuk komentar teks, dengan `body`, `mentions` array, serta tambahan opsional `quoted_comment_id` dan `client_request_id` (UUID).

Endpoint yang sama menerima `multipart/form-data`:

- `body`: teks, maksimal 5.000 karakter; boleh kosong jika ada gambar.
- `mentions`: JSON string array dengan format token existing.
- `quoted_comment_id`: UUID opsional.
- `client_request_id`: UUID opsional untuk retry aman.
- `images`: maksimal 10 image file.

Balasan kosong tanpa gambar tetap ditolak; kutipan saja tidak dianggap isi balasan baru. Response komentar menambahkan `hasQuote`, `quotedComment` (sumber atau null), dan `attachments`. Metadata publik tidak memuat filesystem path maupun storage key.

`GET /api/v1/tickets/:ticketId/comments/:commentId/images/:attachmentId` mengirim gambar penuh. `?thumbnail=1` mengirim thumbnail. Session aktif dan izin tiket diperiksa pada setiap akses; ketiga ID harus cocok. Header menggunakan `image/webp`, `private, no-store`, `nosniff`, dan CSP terbatasi. Tidak ada URL file publik atau bypass autentikasi. Global response interceptor melewatkan `StreamableFile` agar binary tidak dibungkus JSON; response JSON lain tetap sama.

## Batas dan penyimpanan

- Maksimal **10 gambar per komentar**, digabung dari picker/paste/drop; input 8+3 menerima dua gambar tambahan dan memberi tahu satu ditolak.
- Input maksimal **5 MiB (5 × 1.024² byte) per file**, ditampilkan sebagai 5 MB di UI.
- Format input: **PNG, JPEG, WebP statis**. SVG, GIF, format lain, file kosong, gambar terpotong/rusak, mismatch MIME/isi, serta animasi ditolak.
- Maksimal **25 megapiksel** per gambar. Decoder dijalankan berurutan untuk membatasi peak memory per request.
- `sharp` adalah satu dependency runtime baru: diperlukan untuk decode penuh berdasarkan konten, batas dimensi, orientasi, normalisasi dan thumbnail. Ekstensi/MIME client bukan satu-satunya dasar validasi. Multer sudah tersedia melalui Nest platform-express; tidak ditambahkan framework UI atau library upload.
- File dinormalisasi WebP quality 90, metadata dibuang, aspect ratio/orientasi dipertahankan. Output dibatasi 10 MiB. Ini merupakan versi teroptimasi, bukan arsip byte asli. Thumbnail maksimal 360 × 260, fit-inside tanpa crop.
- Storage default `./var/comment-images`, relatif terhadap working directory backend. Override dengan `ATTACHMENT_STORAGE_DIR`. Direktori tidak disajikan sebagai static asset, object key UUID acak, file mode 0600, direktori baru mode 0700.
- Compose memakai `comment_images:/app/var/comment-images`; image Docker menyiapkan pemilik `node`. Nginx mengizinkan body 52 MiB agar 10 file legal beserta multipart dapat lewat. Limit server tetap berlaku sesudah proxy.
- Backup PostgreSQL dan volume gambar sebagai satu kesatuan. Jangan menghapus volume ketika redeploy. Deploy mengharuskan regenerate Prisma client, migrasi, serta image backend yang memuat binary sharp untuk platform target. Image Linux diuji pada platform Docker mesin verifikasi; lintas arsitektur lain tetap belum diuji.

## Konsistensi saat gagal

Satu request mengirim teks, referensi kutipan, dan file. Tidak ada tahap pre-upload yang menghasilkan attachment tanpa komentar. Semua file diproses/disimpan sebelum transaksi metadata dimulai. Metadata attachment, komentar, versi tiket, read state, aktivitas, peserta, dan notifikasi berada dalam transaksi yang sama.

Jika validasi file berikutnya atau transaksi gagal, object baru (gambar penuh dan thumbnail) dibersihkan. Jika proses mati antara penulisan file dan commit, rekonsiliasi pada startup dan setiap jam membersihkan object tanpa metadata yang berumur lebih dari 24 jam; object aktif dan object yang masih direferensikan dipertahankan. Kegagalan cleanup dicatat dengan pesan internal generik dan dicoba ulang pada rekonsiliasi.

Composer mempertahankan teks, kutipan, dan File object pada kegagalan yang dapat dicoba ulang. Request identik memakai client request ID yang sama, termasuk jika respons pertama hilang setelah commit. Field, hapus gambar, ganti kutipan, dan tombol kirim dinonaktifkan selama proses kirim. Progres transfer tidak dianggap sukses; UI menunggu hasil penyimpanan server. Perubahan teks/lampiran/kutipan menghasilkan identitas request baru.

Draft gambar hanya berada di memori browser, tidak di sessionStorage/Base64. Pindah tab Percakapan/Aktivitas mempertahankannya; reload atau keluar halaman memerlukan pemilihan file kembali setelah pengguna menerima peringatan perubahan belum dikirim. Draft teks existing tetap tersimpan.

## UI dan aksesibilitas

Setiap komentar menyediakan aksi **Kutip Balasan** dengan nama penulis/waktu dalam accessible name. Composer menampilkan sumber, nama, waktu, dan aksi batal; fokus diarahkan ke textarea. Blok kutipan dibedakan dari body balasan dengan garis aksen, background netral, dan metadata. Kutipan panjang dibatasi secara visual agar tidak mendominasi.

Picker, event paste, dan drop memakai satu jalur validasi/counter. Thumbnail pending mempunyai tombol hapus berlabel dan counter `n/10`. Galeri memakai grid responsif dengan `object-fit: contain`, lebar terbatas, dimensi gambar, lazy loading, dan thumbnail backend. Satu gambar dibatasi agar tidak menguasai conversation. Klik thumbnail membuka native dialog existing, dengan gambar besar, sebelumnya/berikutnya, navigasi panah saat area gambar difokuskan, Escape, focus trap, dan pengembalian fokus. File yang tidak dapat dimuat menampilkan fallback; gambar besar menyediakan retry.

## Verifikasi

Hasil dan perintah final dicatat pada bagian conversation media di `docs/verification.md`. Suite baru `npm run test:comments` membuat database dan direktori attachment sementara sendiri, lalu menghapus keduanya. Playwright menjalankan Chromium/Chrome nyata dengan akun/session lokal terisolasi.

Batas platform: paste native diperiksa dengan **Cmd+V pada macOS**. Handler `paste` tidak bergantung OS; Ctrl+V Windows/Linux, Safari/Firefox, screen reader manual, storage terdistribusi, serta infrastruktur production sebenarnya belum diperiksa secara langsung. Build/runtime Docker, HTTPS lokal, restart dan restore media diuji pada penyelesaian audit November; lihat verifikasi terkini. File picker tetap menjadi fallback browser.

## File yang berubah

- Backend: `src/comments/comment.module.ts`, `src/comments/image-storage.service.ts`, dua `*.spec.ts` dalam direktori yang sama, `src/common/dto.ts`, `src/common/dto.spec.ts`, `src/common/interceptors/transform.interceptor.ts`, `src/config/env.validation.ts`, `prisma/schema.prisma`, dan migration `20261015000004_comment_media/migration.sql`.
- Frontend: `src/components/comment-composer.tsx` (ekstraksi composer existing + attachment), `src/components/comment-media.tsx`, `src/pages/detail.tsx`, `src/lib/types.ts`, `src/app.css`.
- Pengujian: `scripts/comment-media-checks.mjs`, `scripts/e2e.mjs` (pesan validasi baru), `tests/harness.mjs` (storage test terisolasi), `package.json` root (script `test:comments`).
- Deployment: backend `package.json`/`package-lock.json` (`sharp`), `Dockerfile`, `.dockerignore`, frontend `nginx.conf`, root `docker-compose.yml`, `.env.example`, `.gitignore`.
- Dokumentasi: `README.md`, dokumen ini, dan `docs/verification.md`.

Hasil final: lint, kedua TypeScript check, backend/frontend build lulus; **145 unit test, 21 skenario fitur, 75 skenario regresi** lulus. Penampil gambar menggunakan lebar hingga 960 px pada desktop dan footer dua tombol dengan counter terpisah pada layar kecil. Screenshot lightbox 1440/390/320 px tersedia di `test-results/screenshots/`.

## Pembaruan audit November 2026

- Batas **dua request multipart aktif per proses backend** diterapkan sebelum buffering; request JSON biasa tidak memakai slot upload. Kapasitas penuh mendapat 503 yang menjelaskan retry, dan pembatalan koneksi melepaskan slot. Ini bukan batas dua gambar: satu komentar tetap boleh 10 gambar.
- Rekonsiliasi mengelompokkan nama file sekali dan memeriksa referensi database dalam batch 100 key. File aktif/referenced tetap dipertahankan. Tidak ada perubahan format file, penghapusan attachment lama, atau URL publik.
- `GET comments` kini mengambil 50 terakhir; tombol muat balasan sebelumnya mengambil cursor lebih lama tanpa mengubah bentuk array response atau urutan kronologis.
- `author_role_at_creation` baru nullable dan additive. Komentar baru menyimpan role untuk laporan respons historis; nilai null lama tetap tidak diketahui. Metadata peran ini tidak memperluas izin baca.
- Backup/restore DB dan media, termasuk hash gambar, session dan sequence tiket, dibuktikan lewat `npm run test:docker`. Runbook: [recovery](recovery.md).
