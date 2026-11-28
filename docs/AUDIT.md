# Lapor YA! · Audit Phase 0

Baseline 18 November 2026 (WIB). Acuan Git `c4a3917` beserta perubahan lokal saat salinan audit dibuat. Audit mengikuti PRD, acceptance spec, dokumentasi produk, serta implementasi setelah MVP. Asumsi operasionalnya satu instalasi untuk helpdesk internal, tiga role, dan satu proses backend. Pengujian memakai database serta akun fiktif yang terpisah dari database aplikasi.

**Keputusan saat ini:** landasan desain dapat disiapkan di Phase 1. Rilis produksi masih **NO-GO**. Gate migrasi perlu diperbaiki, kebijakan berbagi tiket perlu diputuskan, dan jalur deployment serta restore perlu diuji pada lingkungan target.

- [Matriks halaman, role, fitur, dan bukti](FEATURE-MATRIX.md)
- [Daftar bug, technical debt, dan risiko](TECHNICAL-DEBT.md)
- [Rencana produksi dan gate tiap fase](PRODUCTION-ROADMAP.md)
- [Katalog screenshot baseline](phase-0-baseline/README.md)

## Arsitektur dan alur

| Area | Implementasi yang diperiksa |
| --- | --- |
| SPA | `apps/frontend/src/main.tsx` memasang React. `App.tsx:8–21` memuat halaman per route, `:22–34` mengatur cache Query, dan `:41–128` mendefinisikan route serta batas role. `components/shell.tsx:31–92` menjaga sesi dan membangun navigasi. |
| Sesi & HTTP | `lib/session.tsx` mengelola sesi dan pergantian akun; `lib/api.ts` dan `lib/service.ts` menangani cookie, CSRF, dan bentuk respons. `apps/backend/src/main.ts:20–106` memasang CORS, validasi, error handling, sesi PostgreSQL, dan Swagger untuk lingkungan pengembangan/uji. `common/guards/auth.guard.ts:28–79` memvalidasi ulang role dan sesi serta mengharuskan CSRF untuk mutasi. |
| Modul REST | `apps/backend/src/app.module.ts:48–75` memasang Auth, Health, Tickets, Comments, Activity, Dashboard, Users/Team, Categories, Groups/Directory, Notifications, Followup, Settings, Reports, dan Tasks. Detail akses tiket memakai `common/ticket-access.ts:10–26`. Endpoint utama didaftar di `docs/api.md:11`. |
| Tulis & baca tiket | Form tiket → validasi dan idempotency server → tiket, lampiran, dan aktivitas → daftar/preview/detail. Update memakai versi tiket. Komentar dapat menyimpan kutipan dan gambar, membuat partisipan dari mention, lalu menulis notifikasi. Gambar disajikan melalui endpoint privat. `tickets/ticket.module.ts:100–175`, `comments/comment.module.ts:124–242`, `comments/image-upload.ts:59–99`. |
| Data & deployment | `apps/backend/prisma/schema.prisma` mencakup User, Category, Ticket, TicketResolution, SavedTicketFilter, TicketAttachment, Comment, CommentAttachment, TicketActivity, TeamGroup/Member, TicketParticipant, Notification, AuditLog, WorkspaceSetting, SlaPolicy, TicketRead, TicketReminder, PersonalTask, dan TicketLink. Sesi dan sebagian aturan indeks dikelola migrasi SQL. Docker Compose memasang PostgreSQL dan volume media privat. Nginx melayani SPA dan mem-proxy REST. |
| Operasional | Dashboard membaca metrik database, laporan memakai periode mingguan dan kebijakan SLA; Tasks menyimpan timer serta mengirim pengingat in-app. `dashboard/dashboard.module.ts`, `reports/reports.module.ts`, `settings/settings.module.ts`, `tasks/tasks.module.ts`. |

## Inventaris komponen dan token saat ini

| Kelompok | Pemilik / bentuk sekarang |
| --- | --- |
| App shell dan navigasi | `components/shell.tsx`: sidebar, toolbar, drawer mobile, skip link, pengecekan role. |
| Judul, feedback, input | `components/ui.tsx`: PageHeader, Field, ValidationSummary, SuccessNotice, Toasts, Loading, Spinner, ErrorState, Empty, Avatar, Badge. Button, input, select, card memakai kelas CSS bersama. |
| Dialog dan popover | Modal dan ConfirmationProvider di `components/ui.tsx:269`; TicketPreview; dialog gallery di CommentMedia; drawer di Shell; inbox NotificationButton; `lib/use-dismissible.ts` untuk Escape dan klik luar. |
| Tabel, filter, paging | TicketTable dan SavedTicketFilters; TicketsPage memiliki toolbar dan pagination; TicketViews berisi Kanban, Timeline, Stepper; users, kategori, laporan, dan Tasks punya markup masing-masing. |
| Conversation | CommentComposer, QuoteBlock, AttachmentGallery, TicketFollowup, UnreadLabel, ReminderButton, ActivityTimeline. |
| Warna | `app.css:12–44`: brand biru `#2659d1`, nav navy `#15243a`, ink `#162033`, secondary text `#526071`, surface putih, background `#f7f8fa`, serta pasangan success/warning/danger. |
| Tipografi, ruang dan bentuk | `app.css:1–61`: system-ui 14 px dasar, skala 12/13/14/16/32 px, line-height dasar 1,5, ruang 4/8/12/16/24/32 px, radius 8/12/14 px, target kontrol 40 px, content max 1440 px, sidebar 224 px, shadow `--raised`, transisi `120ms`. Beberapa komponen masih punya nilai sendiri. |
| Responsif dan styling | CSS khusus di `app.css`, konfigurasi Tailwind/PostCSS terpisah. Media queries ditemukan di 359/480/767/1023/1200 px (max) dan 1360 px (min), plus reduced-motion. Tabel tiket punya layout sempit dan Kanban/Timeline memiliki area gulir sendiri. |

## Pemeriksaan kualitas

- **Keamanan yang ada.** Argon2id, pesan autentikasi generik, cookie HttpOnly/SameSite Strict dan Secure pada produksi, sesi menetap di PostgreSQL, invalidasi saat role berubah, pemeriksaan izin di server, dan validasi gambar serta penyimpanan privat. Fresh integration dan suite gambar mendukung jalur ini. Batas login sudah diuji. Batas umum API belum terpasang sebagai guard global.
- **Performa.** Integration pada 10.000 tiket dan 1.000 pengguna mencatat daftar 12 ms, dashboard 15 ms, detail 4 ms pada HTTP lokal. Angka tersebut berasal dari pengukuran suite, tanpa beban pengguna serentak. Build frontend menghasilkan chunk utama sekitar 448 kB sebelum gzip dan 144 kB setelah gzip. Halaman dimuat per route.
- **Aksesibilitas dan responsif.** E2E menguji alur keyboard, reduced motion, 320–1440 px, dan kontras pada cakupannya. Suite UI dan follow-up punya hasil kontras berbeda pada skenario tertentu. Baseline screenshot adalah bukti render, sehingga hasil interaksi dan a11y tetap dibaca dari suite masing-masing.
- **Operasi.** Health memeriksa PostgreSQL dengan `SELECT 1`. CI punya definisi untuk build, lint, unit, coverage, migrasi, dan browser. Belum ada bukti CI remote untuk snapshot ini. Recovery punya runbook di `docs/recovery.md`; verifikasi produksi baru tetap wajib.

## Hasil pemeriksaan snapshot

Lingkungan macOS, Node 22.17.1, npm 11.7.0, PostgreSQL 14.22, dan Chrome melalui Playwright. Target Compose menggunakan PostgreSQL 16. Pemeriksaan dijalankan dari salinan source. Test unit dijalankan ulang memakai entry point resmi setelah percobaan langsung mendahului build dan gagal memuat `dist`.

| Pemeriksaan | Hasil terbaru |
| --- | --- |
| `npm run build`, `npm run lint`, TypeScript backend `--noEmit` | Lulus. Build frontend menjalankan `tsc -b`. Build memuat peringatan anotasi Zod dari paket, dan Vitest memperingatkan penggunaan `__dirname` pada konfigurasi. |
| `test:unit` dan `test:harness` | **167/167** di 15 file; cleanup database, proses, dan direktori media saat startup gagal **1/1**. |
| `test:integration` dan `test:audit` | **31/31** dan **19/19**. Termasuk HTTP, peran, transaksi, izin/integritas media, SLA, dan pagination. |
| `test:e2e`, `test:users`, `test:views` | **75/75**, **21/21**, **17/17** di Chrome. |
| `test:comments`, `test:completion` | **21/21** dan **16/16**. Mencakup gambar, kutipan, ID/EN, laporan/CSV, pengaturan, dan recovery draf saat retry. |
| `test:migrations` | **Gagal** pada assertion terakhir (`13 !== 12`). Migrasi berhasil dieksekusi; pemeriksaan histori yang mendahului assertion jumlah tercapai. Fixture lama masih memasukkan Tasks. TD-01. |
| `test:followup` | **Gagal** setelah 8 skenario lolos, ketika pemeriksa kontras menilai tombol Aktif/Selesai. Probe ulang setelah transisi dan pemuatan selesai melaporkan 0 temuan di tiga viewport; kegagalan suite tetap dicatat. |
| `test:ui` | **Gagal** setelah pemeriksaan login dan 14 route desktop. Pemeriksa memberi 1,13:1 untuk Buat Grup di 1024 px. Probe pada Grup setelah halaman stabil melaporkan 0 temuan di tiga viewport, sementara suite asli tetap gagal. |
| `test:coverage` | **Gagal** saat menjalankan check follow-up yang sama, sebelum c8 menghasilkan laporan. Baseline tidak memakai angka coverage lama sebagai hasil baru. |
| `tests/smoke.mjs` (skrip manual lama) | **Gagal** menunggu Ringkasan setelah submit login pada server audit port 5173. Penyebab timeout belum dipastikan; pengujian login E2E dan integration lulus lewat harness resmi. Skrip masih memakai beberapa judul halaman lama. |
| Compose production config; `test:docker` | `docker compose config --quiet` lulus dengan placeholder lokal. Runtime smoke, HTTPS dan restore **terblokir** karena daemon Colima berhenti. |
| Audit dependency | Audit frontend/backend `--omit=dev` menghasilkan **0** advisori. Audit penuh menghasilkan **17/19** entri high melalui satu advisori tooling `picomatch` (TD-09). |
| Baseline visual | **50** PNG, Chrome 157, dua ukuran untuk 24 layar/state dan dua contoh tablet. Semua capture terdaftar selesai tanpa overflow dokumen atau kesalahan API tak terduga yang tercatat selama capture. [Indeks](phase-0-baseline/README.md) · [manifest](phase-0-baseline/manifest.json). |

Probe kontras yang sudah stabil mendukung dugaan bahwa pergantian state, fokus, hover, atau transisi memengaruhi tes otomatis. Penyebab per skenario masih perlu diverifikasi. Tidak ada perubahan kode atau tes untuk membuat baseline hijau.

## Batas audit

Audit meninjau route dan controller, jalur sesi/izin, media, transaksi tiket, laporan, Tasks, styling, test runner dan deployment. Belum ada peninjauan baris per baris seluruh aset, seluruh dependensi pihak ketiga, atau seluruh paket skill. Belum ada pengujian Firefox, Safari, screen reader, traffic serentak, ataupun staging eksternal. Daftar fitur membedakan implementasi dari perilaku yang diuji ulang.
