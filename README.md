# Lapor YA!

Lapor YA! adalah proyek full-stack pribadi untuk mengelola laporan kendala IT di tempat kerja. Karyawan melaporkan masalah dan memantau tindak lanjut, tim IT Support mengelola antrean dan penugasan, dan Admin mengatur pengguna, kategori, serta target layanan.

**Status proyek.** Aplikasi dapat dijalankan sebagai demo lokal dengan data fiktif. Mode demo publik (masuk satu klik, sesi tamu 30 menit, reset berkala) sudah tersedia di kode dan lulus pengujian, tetapi **belum di-deploy**: URL publik menunggu hosting. Lihat [demo untuk portofolio](#demo-untuk-portofolio), [model keamanan demo](docs/demo-security.md), dan [status rilis](docs/release-checklist.md).

## Studi kasus

Ketika laporan IT masuk lewat chat pribadi atau grup, pelapor harus mencari percakapan lama untuk mengetahui siapa yang menangani masalahnya. Tim support juga perlu menyatukan konteks dari beberapa pesan untuk melihat prioritas, lampiran, dan progres.

Lapor YA! menempatkan setiap laporan dalam tiket dengan status, penanggung jawab, percakapan, dan riwayat perubahan. Tim support mendapat antrean yang dapat disaring dan beberapa cara melihat tiket. Laporan mingguan membantu meninjau penyelesaian dan target SLA. Chat grup dan kalender mendukung koordinasi yang lebih luas di luar satu tiket.

| Peran | Alur utama |
| --- | --- |
| Karyawan | Membuat tiket dengan gambar, melihat tiket sendiri atau tiket yang dibagikan, membalas, dan mengikuti status. |
| IT Support | Meninjau antrean, mengatur penugasan dan prioritas, membalas, memperbarui status, serta membaca dashboard dan laporan. |
| Admin | Mengelola pengguna, kategori, grup divisi, dan target SLA per prioritas. |

**Contoh alur.** Karyawan melaporkan printer yang gagal mencetak dan melampirkan foto. IT Support menemukan tiket di antrean, mengambil penugasan, meminta informasi lewat balasan, lalu menandai tiket selesai. Pelapor dapat melihat status dan percakapan. Penyelesaian pertama masuk ke laporan minggu yang sesuai.

![Dashboard Lapor YA! untuk tim IT Support](docs/screenshots/overview-desktop.png)

[Antrean tiket](docs/screenshots/tickets-desktop.png) · [Detail tiket](docs/screenshots/detail-desktop.png) · [Tampilan ponsel](docs/screenshots/tickets-mobile.png)

## Fitur

| Area | Yang tersedia |
| --- | --- |
| Tiket | Status **Open**, **In Progress**, **Resolved**, dan **Closed**. Ada prioritas, penanggung jawab, riwayat perubahan, preview, dan tautan antar tiket. |
| Antrean | Pencarian, filter lanjutan, pengurutan, pagination, dan filter pribadi tersimpan. Pilihan tampilan mencakup tabel, Kanban, Timeline, dan Stepper. |
| Percakapan tiket | Balasan publik, kutip balasan, dan hingga 10 gambar per komentar. Gambar dapat dipilih, ditempel, atau diseret ke composer. Laporan awal juga dapat memuat hingga 10 gambar. |
| Tindak lanjut | Status baca per pengguna, pengingat pribadi, notifikasi dalam aplikasi, serta mention pengguna atau grup divisi. Jika mention memberi akses baru ke tiket, aplikasi meminta konfirmasi. |
| Chat | Pesan pribadi, grup, dan thread tiket. Chat pribadi dan grup mendukung edit atau hapus pesan sendiri. Grup punya pengelolaan anggota, pengumuman, pin pesan, kalender acara dalam WIB, dan pengingat untuk semua anggota aktif atau anggota terpilih. |
| Tasks pribadi | To Do, In Progress, Done, prioritas, jadwal, sumber URL, timer, pengingat dalam aplikasi, filter tanggal, dan ekspor CSV. |
| SLA dan laporan | Target respons pertama dan penyelesaian per prioritas. Laporan mingguan dan ekspor CSV mencakup volume, durasi, dan pencapaian SLA. Perhitungan memakai jam kalender dan target saat laporan dibuka. Komentar lama yang peran penulisnya tidak tersimpan dapat ditandai belum bisa dinilai. |
| Akun dan pengaturan | Login email/kata sandi, pendaftaran dengan aktivasi Admin, serta Google dan reset kata sandi saat dikonfigurasi. Bahasa antarmuka dapat diatur ke Indonesia atau English. |

Lampiran tersimpan privat dan hanya dapat dibuka oleh pengguna yang memiliki akses ke tiket terkait. Anggota baru di chat grup membaca pesan sejak waktu bergabung. Pengingat acara muncul di lonceng saat aplikasi memeriksa jadwal, selama acara masih berlangsung atau belum dimulai. [Lampiran](docs/conversation-media.md) · [Aturan Chat](docs/chat-threads.md)

## Tech stack dan arsitektur

| Bagian | Teknologi |
| --- | --- |
| Frontend | React 18, TypeScript, Vite 6, React Router 7, dan CSS aplikasi dengan design tokens. Tailwind CSS tersedia dalam toolchain. |
| Data dan formulir | TanStack Query, Axios, React Hook Form, dan Zod. |
| Backend | Node.js 22, NestJS 11, REST API, Swagger, DTO dengan class-validator. |
| Data dan autentikasi | PostgreSQL, Prisma 6, Better Auth untuk sesi berbasis cookie, dan Argon2id untuk hashing kata sandi. |
| Deployment | Docker Compose, Nginx sebagai server frontend dan proxy API, serta volume terpisah untuk database dan lampiran. |
| Pengujian | Vitest, Playwright dengan Chrome, pemeriksaan lint, dan type check melalui build. |

React memanggil API `/api/v1` lewat Vite saat development atau Nginx saat dijalankan dengan Compose. NestJS memeriksa sesi dan hak akses sebelum membaca atau mengubah data melalui Prisma. PostgreSQL menyimpan tiket, sesi, chat, jadwal, dan metadata lampiran. Isi file gambar disimpan di direktori atau volume privat backend. [Panduan API dan aturan akses](docs/api.md)

```text
apps/frontend/       UI, routing, dan integrasi API
apps/backend/        REST API, autentikasi, dan Prisma
apps/backend/prisma/ Schema, migrasi, dan seed
scripts/             Development, bootstrap, dan pengujian
tests/               Harness, pengujian migrasi, dan smoke Docker
docs/                PRD, audit, API, panduan operasional, dan bukti verifikasi
brand/logo-kit/      Logo Lapor YA! (master SVG, PNG, dan panduan pemakaian)
.kiro/specs/         Requirements, desain, dan task awal (spec-driven)
```

## Demo untuk portofolio

Untuk portofolio, tampilkan studi kasus dan, bila tersedia, tombol **Coba Demo** yang mengarah ke deployment demo publik. Source tetap dapat disimpan di repo privat. Demo interaktif memerlukan hosting API dan database sendiri; GitHub Pages hanya dapat menyajikan halaman portofolio.

| Komponen | Status |
| --- | --- |
| Demo lokal | Tersedia dengan akun dan data contoh dari seed (`DEMO_MODE=true`). |
| Mode demo publik | Tersedia di kode (`PUBLIC_DEMO=true`) dan diuji lewat `npm run test:demo`. Stack terpisah dengan reset per jam ada di `docker-compose.demo.yml`. |
| Akses pengunjung | **Masuk satu klik tanpa email.** Pengunjung memilih peran Karyawan, IT Support, atau Admin dan mendapat sesi tamu 30 menit. Menggantikan rencana magic link: tidak memerlukan SMTP dan tidak mengumpulkan alamat email. |
| Batasan tamu | Tanpa unggah gambar, tanpa perubahan pengguna, kategori, SLA, grup, atau chat. Admin tamu hanya dapat melihat. Banner menampilkan sisa waktu dan tombol **Akhiri demo**. |
| Isolasi data | Sandbox bersama dengan data fiktif, direset berkala. Tiket buatan pengunjung **tidak** terisolasi per sesi; lihat [batasannya](docs/demo-security.md#yang-perlu-dipahami-pengunjung-dan-pemilik). |
| Demo publik terdeploy | Menunggu hosting, URL HTTPS, dan verifikasi pada target. |

Akun seed lokal ditujukan untuk pengembangan dan jangan dipakai di internet. Demo publik memakai akun tamu tanpa kata sandi pada database yang berisi data fiktif saja, dan server menolak start bila menemukan akun sungguhan. Reset password lewat email tetap tersedia pada deployment biasa saat SMTP dikonfigurasi. [Model keamanan demo](docs/demo-security.md) · [Rencana verifikasi deployment](docs/release-handoff/external-deployment-plan.md)

## Menjalankan proyek secara lokal

Prasyaratnya Node.js 22.17+ pada seri 22, npm, dan PostgreSQL 14+. Buat database development dan akun PostgreSQL yang dapat membuat tabel. Jalankan perintah dari direktori proyek.

```sh
npm ci
npm ci --prefix apps/backend
npm ci --prefix apps/frontend
cp .env.example .env.local
chmod 600 .env.local
```

Isi konfigurasi berikut di `.env.local`. Gunakan nilai privat untuk database dan secret. Perintah `openssl rand -hex 32` dapat membuat secret baru.

| Variabel | Kegunaan |
| --- | --- |
| `DATABASE_URL` | Koneksi ke database development yang sudah dibuat. |
| `SESSION_SECRET` | Secret sesi acak dengan panjang minimal 32 karakter. |
| `FRONTEND_URL` | Origin Vite, misalnya `http://localhost:5173`. Buka origin yang sama di browser. |
| `DEMO_MODE` | Atur `true` untuk mengaktifkan mode data contoh di development. |
| `SEED_PASSWORD` | Kata sandi akun demo baru, minimal 8 karakter. |
| `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET` | Opsional untuk login Google. |
| `PASSWORD_RESET_SMTP_URL` dan `PASSWORD_RESET_FROM` | Opsional untuk mengirim tautan reset kata sandi. |

```sh
npm run db:generate
npm run db:migrate
npm run build
npm run db:seed
npm run dev
```

| Layanan | Alamat default |
| --- | --- |
| Aplikasi | <http://localhost:5173> |
| Swagger development | <http://localhost:3000/api/docs> |
| Status API dan database | <http://localhost:3000/api/v1/health> |

Gunakan `employee1@example.com`, `support1@example.com`, atau `admin@example.com` untuk mencoba masing-masing peran. Seed juga membuat akun `employee2@example.com`, `employee3@example.com`, dan `support2@example.com`. Kata sandi akun baru berasal dari `SEED_PASSWORD`. Seed ulang mempertahankan akun dan kata sandi yang sudah ada serta membuat tiket contoh hanya ketika database belum berisi tiket.

Untuk mulai dengan data kosong, lewati `db:seed` dan gunakan langkah bootstrap. Jika port 3000 atau 5173 sudah dipakai, gunakan proses yang berjalan atau hentikan proses lama sebelum menjalankan ulang. Simpan konfigurasi privat di file env yang diabaikan Git.

## Docker dan deployment

Untuk Docker development, isi `.env.docker.local` dengan `POSTGRES_PASSWORD` acak dalam format hex, `SESSION_SECRET` acak, `FRONTEND_URL=http://localhost:8080`, `WORKSPACE_NAME`, `APP_NODE_ENV=development`, dan `DEMO_MODE=false`.

```sh
docker compose -p lapor-ya --env-file .env.docker.local up -d --build
```

Buka <http://localhost:8080>. Backend menjalankan migrasi sebelum mulai menerima request. PostgreSQL dan lampiran memakai volume persisten. `docker compose down` mempertahankan volume. Untuk membuat akun pertama, gunakan bootstrap.

Untuk deployment, gunakan `.env.prod` dengan secret terpisah dan `FRONTEND_URL` sesuai origin HTTPS. Tempatkan reverse proxy TLS di depan Nginx frontend yang terikat ke loopback. Pada topologi edge TLS → Nginx → backend, atur `TRUST_PROXY_HOPS=2` dan pastikan edge mengganti header IP klien serta mengirim skema HTTPS. Override production memakai cookie Secure dan menjaga port PostgreSQL di jaringan internal.

```sh
docker compose -p lapor-ya --env-file .env.prod -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

Jalankan smoke test pada target untuk HTTPS, login, izin tiket dan lampiran, serta persistensi setelah restart. [Panduan deployment dan rollback](docs/production-deployment.md) · [Checklist rilis](docs/release-checklist.md)

### Bootstrap admin pertama

Tambahkan `BOOTSTRAP_NAME`, `BOOTSTRAP_EMAIL`, dan `BOOTSTRAP_PASSWORD` dengan 8–128 karakter ke file env privat yang sesuai.

```sh
# Instalasi lokal
node --env-file=.env.local scripts/bootstrap-admin.mjs

# Compose production
node --env-file=.env.prod scripts/bootstrap-admin.mjs --docker
```

Gunakan `COMPOSE_PROJECT` dan `COMPOSE_ENV_FILE` bila nama project atau file env Compose berbeda. Skrip menolak bootstrap ketika admin aktif sudah ada. Hapus variabel bootstrap setelah berhasil. Pengguna berikutnya dapat dikelola lewat menu Admin.

### Upgrade, backup, dan restore

Cadangkan database dan lampiran pada titik yang sama sebelum upgrade. Jalankan seluruh migrasi sebelum menyalakan backend baru. Upgrade dari sesi lama ke Better Auth membuat pengguna masuk ulang satu kali dengan kredensial yang sama. Untuk verifikasi pemulihan, restore dump PostgreSQL dan volume gambar ke lingkungan terpisah, lalu periksa hubungan metadata dengan file. [Runbook backup dan recovery](docs/recovery.md)

## Pengujian

```sh
npm run build
npm run lint
npm run test:unit
npm run test:integration
npm run test:e2e
npm run test:chat
npm run test:comments
npm run test:tasks
npm run test:demo
npm run test:migrations
```

Tes integrasi dan browser memakai database sementara. Akun database pengujian memerlukan izin `CREATE DATABASE`. Pastikan port API pengujian 3001 dan frontend 5174 tersedia. API dapat memakai `TEST_API_PORT` untuk menghindari bentrok. Tes browser memakai Chrome terpasang dengan profil terisolasi. Tes unit membangun backend terlebih dahulu dan dapat berjalan tanpa PostgreSQL.

- `test:chat` mencakup hak akses grup, pesan, kalender, penerima pengingat, dan pintasan keyboard.
- `test:comments` mencakup kutip balasan, clipboard gambar, batas lampiran, izin akses, serta pemulihan setelah kegagalan upload.
- `test:tasks` mencakup timer setelah reload, pengingat, privasi lintas akun, dan filter serta ekspor berdasarkan WIB.
- `test:demo` mencakup sesi tamu 30 menit, penutupan login kata sandi, penolakan aksi admin dan unggah untuk tamu, serta pengaman terhadap database berisi akun sungguhan.
- `test:migrations` memeriksa bahwa migrasi dapat diterapkan pada database baru dan pada fixture dengan data lama.
- `test:coverage` membuat laporan integrasi di `apps/backend/coverage-integration/index.html`. `test:docker` memerlukan Docker, OpenSSL, dan Chrome.

Bukti historis berlaku untuk revisi yang diuji. [Laporan verifikasi](docs/verification.md) · [Bukti rilis](docs/release-evidence/README.md) · [Audit UI/UX](docs/ui-ux-audit.md)

## Dokumentasi proyek

- [Keputusan desain](docs/design-decisions.md) dan [sistem desain](docs/DESIGN-SYSTEM.md)
- [Roadmap implementasi](docs/implementation-roadmap.md) dan [roadmap production](docs/PRODUCTION-ROADMAP.md)
- [Spesifikasi awal](.kiro/specs/lapor-ya-helpdesk/requirements.md), [desain awal](.kiro/specs/lapor-ya-helpdesk/design.md), dan [task awal](.kiro/specs/lapor-ya-helpdesk/tasks.md)
