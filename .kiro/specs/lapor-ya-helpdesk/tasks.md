# Implementation Plan: Lapor YA! Helpdesk

## Overview

Implementasi MVP Lapor YA! mengikuti arsitektur **modular monolith** dengan pemisahan backend (NestJS) dan frontend (React + TypeScript). Rencana ini dibagi menjadi empat sprint sesuai PRD:

- **Sprint 1 — Foundation:** Setup proyek, database, UI shell, autentikasi
- **Sprint 2 — Ticket Workflow:** API tiket, halaman tiket, search/filter
- **Sprint 3 — Dashboard & Collaboration:** Dashboard, komentar, activity log
- **Sprint 4 — Admin, QA, Deployment:** Manajemen admin, pengujian, deployment

Setiap task merujuk pada requirements spesifik. Sub-task bertanda `*` bersifat opsional dan tidak diimplementasikan secara otomatis.

---

## Tasks

### Sprint 1 — Foundation

- [x] 1. Setup struktur proyek dan tooling
  - Inisialisasi monorepo dengan dua workspace: `apps/backend` (NestJS) dan `apps/frontend` (React + Vite)
  - Setup ESLint, Prettier, dan `.editorconfig` di root workspace
  - Buat file `.env.example` dan daftarkan `.env` di `.gitignore`; konfigurasikan semua secret via environment variables
  - Setup `docker-compose.yml` untuk PostgreSQL (development) dan service backend + frontend
  - _Requirements: 12.4_

  - [x] 1.1 Inisialisasi backend NestJS dengan konfigurasi awal
    - Jalankan `nest new backend`, install dependensi: `@nestjs/config`, `@nestjs/throttler`, `@nestjs/swagger`, `class-validator`, `class-transformer`, `bcrypt`, `argon2`, `express-session`, `connect-pg-simple`, `prisma`, `@prisma/client`
    - Konfigurasi `ConfigModule.forRoot()` dengan `isGlobal: true` dan validasi environment variables menggunakan Joi atau class-validator
    - Setup `HttpExceptionFilter` global, `ValidationPipe` global, dan `TransformInterceptor` global
    - _Requirements: 12.4, 12.6_

  - [x] 1.2 Inisialisasi frontend React + Vite dengan konfigurasi awal
    - Jalankan `npm create vite@latest frontend -- --template react-ts`, install dependensi: `tailwindcss`, `@shadcn/ui`, `lucide-react`, `react-router-dom`, `@tanstack/react-query`, `zod`, `@hookform/resolvers`, `react-hook-form`
    - Konfigurasi Tailwind CSS, inisialisasi shadcn/ui, setup path alias `@/` untuk `src/`
    - Buat `src/lib/api.ts` sebagai axios/fetch client dengan interceptor untuk menangani error 401 (redirect ke login) dan error 5xx (toast error)
    - _Requirements: 11.4, 11.6_

  - [ ]* 1.3 Setup Vitest dan konfigurasi testing
    - Install dan konfigurasi Vitest untuk backend dengan `supertest` untuk integration tests
    - Install dan konfigurasi Vitest + React Testing Library untuk frontend
    - Install `fast-check` untuk property-based testing
    - Buat script `test:unit`, `test:integration`, dan `test:coverage` di `package.json`
    - _Requirements: (testing infrastructure)_

- [x] 2. Setup database dan skema Prisma
  - Inisialisasi Prisma di `apps/backend`: `npx prisma init`
  - Buat skema Prisma lengkap sesuai design document: model `User`, `Category`, `Ticket`, `Comment`, `TicketActivity`
  - Definisikan semua enum: `Role`, `TicketStatus`, `TicketPriority`
  - Tambahkan semua index: `@@index([ticketNumber])`, `@@index([status])`, `@@index([requesterId])`, `@@index([assigneeId])`, `@@index([updatedAt])`, `@@index([resolvedAt])`
  - Buat PostgreSQL sequence untuk `ticket_number_seq` via Prisma migration raw SQL
  - _Requirements: 3.5, 12.3, 13.2_

  - [x] 2.1 Buat migration database dan seed data
    - Jalankan `npx prisma migrate dev --name init` untuk membuat tabel dari skema
    - Buat file `prisma/seed.ts` dengan data realistis: minimal 3 kategori aktif, 1 Admin, 2 IT_Support, 3 Employee, dan 10+ tiket dengan berbagai status dan prioritas
    - Hash password seed dengan bcrypt/Argon2id (cost factor ≥ 12)
    - _Requirements: 1.7, 9.1_

  - [ ]* 2.2 Tulis unit test untuk validasi skema dan transformasi data
    - Test bahwa `TicketStatus` dan `TicketPriority` enum memiliki semua nilai yang diharapkan
    - Test bahwa `VALID_TRANSITIONS` map mencakup semua transisi yang diizinkan dan menolak yang tidak diizinkan
    - _Requirements: 5.4_

- [x] 3. Implementasi autentikasi (AuthModule)
  - Buat `AuthModule`, `AuthController`, `AuthService`, dan DTO: `LoginDto`
  - Implementasi `POST /api/v1/auth/login`: verifikasi email + password dengan bcrypt/Argon2id, buat session, set cookie `HttpOnly`, `SameSite=Strict`; tambahkan `Secure` jika HTTPS
  - Implementasi `POST /api/v1/auth/logout`: invalidasi session aktif
  - Implementasi `GET /api/v1/auth/me`: kembalikan profil pengguna dari session aktif
  - Konfigurasi `express-session` dengan `connect-pg-simple` sebagai session store (tabel `sessions`), TTL 24 jam
  - Implementasi `AuthGuard` global yang memvalidasi session dan status `is_active` pengguna; gunakan dekorator `@Public()` untuk endpoint login
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.7_

  - [x] 3.1 Implementasi rate limiting login
    - Konfigurasi `@nestjs/throttler` dengan `ThrottlerModule.forRoot([{ ttl: seconds(900), limit: 10 }])`
    - Buat `LoginThrottleGuard` yang menolak percobaan login ke-11 dari IP yang sama dalam 15 menit
    - Terapkan guard hanya pada endpoint `POST /auth/login`
    - _Requirements: 1.8_

  - [ ]* 3.2 Tulis property test untuk autentikasi
    - **Property 20: Penolakan Login dengan Kredensial Salah Tidak Mengungkapkan Detail**
    - **Validates: Requirements 1.2**
    - Test bahwa setiap kombinasi email/password tidak valid selalu menghasilkan 401 dengan pesan yang identik (tidak membedakan email salah vs password salah)

  - [x]* 3.3 Tulis integration test untuk session management
    - Test login berhasil → session aktif → logout → session diinvalidasi
    - Test akses endpoint terproteksi tanpa session → 401
    - Test session expire setelah 24 jam (mock waktu)
    - _Requirements: 1.1, 1.3, 1.4, 1.5_

- [x] 4. Implementasi RBAC (RolesGuard)
  - Buat decorator `@Roles(...roles: Role[])` menggunakan `SetMetadata`
  - Buat `RolesGuard` yang membaca role dari session dan membandingkan dengan `@Roles()` decorator; jika tidak sesuai → 403
  - Terapkan `RolesGuard` secara global bersama `AuthGuard`
  - Validasi bahwa pengguna `is_active = false` ditolak 401 dan session diinvalidasi
  - _Requirements: 2.1, 2.7, 2.8, 2.9_

  - [ ]* 4.1 Tulis property test untuk RBAC
    - **Property 2: Penolakan PATCH oleh Employee**
    - **Validates: Requirements 2.4**
    - Test bahwa setiap request PATCH /tickets/:id oleh Employee selalu menghasilkan 403 tanpa perubahan data

    - **Property 3: Penolakan Mutasi User/Kategori oleh Non-Admin**
    - **Validates: Requirements 2.5**
    - Test bahwa setiap request POST/PATCH ke /users atau /categories oleh Employee atau IT_Support selalu menghasilkan 403

- [x] 5. Implementasi UI shell dan komponen dasar
  - Buat layout utama dengan sidebar (lebar ~232px), header dengan breadcrumb, dan area konten
  - Konfigurasi React Router dengan route: `/login`, `/dashboard`, `/tickets`, `/my-tickets`, `/tickets/new`, `/tickets/:id`, `/admin/users`, `/admin/categories`
  - Buat `ProtectedRoute` component yang redirect ke `/login` jika tidak ada session; buat `RoleRoute` yang redirect jika role tidak sesuai
  - Buat `QueryClientProvider` wrapper di `App.tsx` dengan konfigurasi TanStack Query
  - _Requirements: 2.4, 8.4_

  - [x] 5.1 Buat komponen UI dasar yang dapat digunakan ulang
    - Buat komponen: `Button`, `Input`, `Select`, `Textarea`, `Badge` (untuk status/prioritas), `Spinner`, `EmptyState`, `ErrorMessage`, `Toast/Snackbar`
    - Implementasi `Badge` status dengan kombinasi teks + warna + ikon (bukan warna saja) sesuai design system
    - Pastikan semua komponen memiliki atribut aksesibilitas: `aria-label`, `aria-describedby`, `role`; semua elemen interaktif harus memiliki `focus-visible`
    - Implementasi `prefers-reduced-motion` media query untuk menonaktifkan animasi/transisi
    - _Requirements: 11.5, 11.6, 13.3, 13.4, 13.6, 13.8_

  - [x] 5.2 Implementasi halaman Login
    - Buat form login dengan field `email` dan `password` menggunakan `react-hook-form` + Zod schema
    - Tampilkan loading state (spinner + disable tombol) saat request berjalan
    - Tampilkan pesan error yang tidak mengungkapkan detail (email salah vs password salah) sesuai respons API
    - Redirect ke `/dashboard` atau `/my-tickets` berdasarkan role setelah login berhasil
    - _Requirements: 1.1, 1.2, 11.1, 11.2, 11.3, 11.4_

- [x] 6. Checkpoint Sprint 1
  - Pastikan semua test Sprint 1 lulus, docker-compose berjalan, migration berhasil, dan login/logout berfungsi. Tanyakan kepada user jika ada pertanyaan.

---

### Sprint 2 — Ticket Workflow

- [x] 7. Implementasi pembuatan tiket (TicketModule — POST)
  - Buat `TicketModule`, `TicketController`, `TicketService`, dan DTO: `CreateTicketDto`
  - Implementasi `POST /api/v1/tickets`: validasi field (subject 5–120 char, description 10–5000 char, category_id valid+aktif, priority default MEDIUM), set requester dari session
  - Implementasi pembangkitan `Ticket_Number` via PostgreSQL sequence dalam transaksi Prisma (`$transaction`) — atomic, aman terhadap concurrent requests
  - Catat entri Activity_Log `CREATED` dalam transaksi yang sama dengan pembuatan tiket
  - Kembalikan 422 dengan `details` per field untuk input tidak valid; 401 untuk unauthenticated; 500 tanpa data parsial untuk error DB
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.9, 3.10_

  - [x] 7.1 Implementasi halaman Create Ticket (frontend)
    - Buat halaman `/tickets/new` dengan form menggunakan `react-hook-form` + Zod
    - Field: `subject` (wajib, 5–120 char), `description` (wajib, 10–5000 char), `category` (dropdown dari GET /categories), `priority` (dropdown, default MEDIUM)
    - Tampilkan validasi per field sebelum submit, loading state saat submit, dan redirect ke `/tickets/:id` dengan pesan sukses setelah berhasil
    - Gunakan TanStack Query `useMutation` untuk POST /tickets; invalidasi query `['tickets']` setelah sukses
    - _Requirements: 3.1, 3.7, 3.8, 11.1, 11.2, 11.3_

  - [ ]* 7.2 Tulis property test untuk validasi tiket
    - **Property 5: Validasi Subject Tiket**
    - **Validates: Requirements 3.2**
    - Test bahwa setiap subject di luar rentang 5–120 karakter (termasuk string kosong) selalu menghasilkan 422 dengan `details.subject`

    - **Property 6: Validasi Description Tiket**
    - **Validates: Requirements 3.3**
    - Test bahwa setiap description di luar rentang 10–5000 karakter selalu menghasilkan 422 dengan `details.description`

  - [ ]* 7.3 Tulis property test untuk uniqueness Ticket_Number
    - **Property 7: Uniqueness Ticket_Number pada Pembuatan Concurrent**
    - **Validates: Requirements 3.5, 12.3**
    - Test bahwa N tiket yang dibuat secara concurrent (5–20) menghasilkan Ticket_Number yang semuanya unik (gunakan `numRuns: 50`)

  - [ ]* 7.4 Tulis property test untuk round-trip Activity_Log CREATED
    - **Property 8: Round-trip Pembuatan Tiket dan Activity_Log**
    - **Validates: Requirements 3.6, 7.2**
    - Test bahwa setiap tiket yang berhasil dibuat memiliki tepat satu entri Activity_Log dengan action `CREATED` sebagai entri pertama

- [x] 8. Implementasi list dan detail tiket (TicketModule — GET)
  - Implementasi `GET /api/v1/tickets`: filter berdasarkan role (Employee hanya tiket sendiri), parameter `search` (ticket_number + subject, case-insensitive), parameter `status`, `priority`, `category_id`
  - Implementasi pagination server-side: parameter `page` (default 1) dan `limit` (default 20, max 100); respons menyertakan `total`, `page`, `totalPages`, `data`
  - Implementasi `GET /api/v1/tickets/:id`: kembalikan detail tiket; validasi akses (Employee hanya tiket sendiri, IT_Support/Admin semua) → 403 tanpa mengungkapkan keberadaan tiket
  - Hasil default diurutkan berdasarkan `updated_at` descending
  - _Requirements: 2.2, 2.3, 2.6, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_

  - [x] 8.1 Implementasi halaman All Tickets (frontend)
    - Buat halaman `/tickets` dengan tabel kolom: Ticket ID, Subject, Requester, Category, Priority, Status, Assignee, Updated
    - Implementasi `SearchBar` (debounced 300ms), `FilterPanel` (dropdown status/priority/category), dan `Pagination` component
    - Gunakan TanStack Query `useQuery` dengan query key `['tickets', { status, priority, categoryId, search, page }]`
    - Tampilkan `EmptyState` ketika tidak ada hasil; tampilkan skeleton loading saat fetching
    - Implementasi scroll horizontal pada layar < 768px
    - _Requirements: 4.1, 4.6, 11.2, 11.5, 13.7_

  - [x] 8.2 Implementasi halaman My Tickets (frontend)
    - Buat halaman `/my-tickets` yang menampilkan tiket milik pengguna login
    - Gunakan endpoint yang sama `/tickets` (backend akan filter otomatis berdasarkan role Employee)
    - Employee hanya melihat tiket sendiri; field status/prioritas/assignee/kategori tampil sebagai read-only
    - _Requirements: 4.7, 5.8_

  - [ ]* 8.3 Tulis property test untuk isolasi tiket Employee
    - **Property 1: Isolasi Tiket Employee**
    - **Validates: Requirements 2.2**
    - Test bahwa setiap response GET /tickets oleh Employee tidak mengandung tiket milik Employee lain

  - [ ]* 8.4 Tulis property test untuk konsistensi search dan filter
    - **Property 9: Konsistensi Hasil Search dan Filter**
    - **Validates: Requirements 4.2, 4.3, 4.4**
    - Test bahwa setiap tiket dalam response memenuhi semua kriteria search/filter yang dikirimkan secara bersamaan

  - [ ]* 8.5 Tulis property test untuk invariant pagination
    - **Property 10: Invariant Pagination**
    - **Validates: Requirements 4.5**
    - Test bahwa jumlah tiket dalam response ≤ limit, nilai `total` konsisten, dan tidak ada tiket yang muncul di lebih dari satu halaman

- [x] 9. Implementasi update tiket (TicketModule — PATCH)
  - Implementasi `PATCH /api/v1/tickets/:id`: validasi role (hanya IT_Support/Admin), validasi transisi status menggunakan `VALID_TRANSITIONS` map
  - Validasi `assignee_id`: harus berisi UUID pengguna dengan role IT_Support atau Admin; dapat di-set ke `null`
  - Isi `resolved_at` saat transisi ke `RESOLVED`; kosongkan `resolved_at` saat reopen ke `IN_PROGRESS`
  - Catat semua perubahan field ke Activity_Log dalam satu transaksi yang sama dengan update tiket
  - Perbarui `updated_at` secara otomatis (Prisma `@updatedAt`)
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 12.5_

  - [x] 9.1 Implementasi halaman Ticket Detail (frontend)
    - Buat halaman `/tickets/:id` yang menampilkan: judul, Ticket_Number, deskripsi, Requester, status, prioritas, Assignee, kategori, `created_at`, `updated_at`
    - IT_Support/Admin: tampilkan field status, prioritas, kategori, Assignee sebagai kontrol yang dapat diedit (Select/Combobox); simpan perubahan via PATCH dengan loading state
    - Employee: tampilkan semua field sebagai read-only
    - Tampilkan skeleton saat loading; tampilkan ErrorMessage untuk 403/404
    - _Requirements: 5.6, 5.7, 5.8_

  - [ ]* 9.2 Tulis property test untuk round-trip update tiket
    - **Property 11: Round-trip Update Tiket**
    - **Validates: Requirements 5.1**
    - Test bahwa setiap perubahan valid oleh IT_Support/Admin menghasilkan nilai tersimpan yang sama di database dan `updated_at` lebih baru

  - [ ]* 9.3 Tulis property test untuk invariant resolved_at
    - **Property 12: Invariant resolved_at**
    - **Validates: Requirements 5.2, 5.3**
    - Test bahwa untuk setiap tiket: jika status RESOLVED/CLOSED maka `resolved_at` tidak null; jika status OPEN/IN_PROGRESS maka `resolved_at` null

  - [ ]* 9.4 Tulis property test untuk penolakan transisi status tidak valid
    - **Property 13: Penolakan Transisi Status Tidak Valid**
    - **Validates: Requirements 5.4**
    - Test bahwa setiap pasangan (old_status, new_status) di luar `VALID_TRANSITIONS` selalu ditolak dengan 422

  - [ ]* 9.5 Tulis property test untuk akses tiket orang lain oleh Employee
    - **Property 4: Penolakan Akses Tiket Orang Lain oleh Employee**
    - **Validates: Requirements 2.6**
    - Test bahwa setiap request GET /tickets/:id oleh Employee yang bukan requester selalu menghasilkan 403

- [x] 10. Checkpoint Sprint 2
  - Pastikan semua test Sprint 2 lulus dan alur buat tiket → lihat list → lihat detail → update status berfungsi end-to-end. Tanyakan kepada user jika ada pertanyaan.

---

### Sprint 3 — Dashboard & Collaboration

- [x] 11. Implementasi komentar (CommentModule)
  - Buat `CommentModule`, `CommentController`, `CommentService`, dan DTO: `CreateCommentDto`
  - Implementasi `POST /api/v1/tickets/:id/comments`: simpan komentar dengan `author_id` dari session, validasi body (1–5000 char, tidak hanya whitespace); kembalikan 422 untuk body tidak valid, 403 untuk pengguna yang bukan Requester/IT_Support/Admin, 404 untuk ticket_id tidak valid
  - Implementasi `GET /api/v1/tickets/:id/comments`: kembalikan semua komentar diurutkan ascending berdasarkan `created_at`
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.6_

  - [x] 11.1 Implementasi CompThread di halaman Ticket Detail (frontend)
    - Tambahkan `CommentThread` di halaman `/tickets/:id`: tampilkan semua komentar dengan nama author, waktu, dan isi
    - Tambahkan form komentar inline dengan validasi Zod (body wajib, 1–5000 char); tampilkan loading state saat submit
    - Gunakan TanStack Query untuk `useQuery(['tickets', id, 'comments'])` dan `useMutation` untuk POST komentar; invalidasi query setelah sukses
    - _Requirements: 6.1, 6.5, 11.1, 11.2, 11.3_

  - [ ]* 11.2 Tulis property test untuk validasi body komentar
    - **Property 15: Validasi Body Komentar**
    - **Validates: Requirements 6.2**
    - Test bahwa setiap body komentar yang kosong, hanya whitespace, atau > 5000 karakter selalu ditolak dengan 422

  - [ ]* 11.3 Tulis property test untuk urutan komentar
    - **Property 16: Urutan Komentar Ascending**
    - **Validates: Requirements 6.4**
    - Test bahwa response GET /tickets/:id/comments selalu mengembalikan komentar yang diurutkan ascending berdasarkan `created_at`

- [x] 12. Implementasi Activity Log (ActivityModule)
  - Buat `ActivityModule`, `ActivityController`, `ActivityService`
  - Implementasi `GET /api/v1/tickets/:id/activities`: kembalikan semua entri Activity_Log tiket diurutkan ascending berdasarkan `created_at`; validasi akses sesuai role
  - `ActivityService.recordChange(tx, ticketId, actorId, changes[])`: method yang dipanggil oleh TicketService dalam transaksi; mencatat setiap field yang berubah dengan `field_name`, `old_value`, `new_value`
  - Jika `actor_id` null (sistem), UI menampilkan "System" sebagai sumber perubahan
  - _Requirements: 7.1, 7.2, 7.3, 7.5_

  - [x] 12.1 Implementasi ActivityTimeline di halaman Ticket Detail (frontend)
    - Tambahkan `ActivityTimeline` di halaman `/tickets/:id`: tampilkan setiap entri dengan nama actor, jenis perubahan, nilai sebelum/sesudah, dan timestamp
    - Gunakan label field ramah pengguna (bukan nama kolom database): `status` → "Status", `priority` → "Prioritas", `category_id` → "Kategori", `assignee_id` → "Ditugaskan ke"
    - Tampilkan timestamp dalam zona waktu browser pengguna (konversi client-side dari UTC)
    - Tampilkan `actor_id = null` sebagai "System"
    - _Requirements: 7.3, 7.4, 7.5, 12.2_

  - [ ]* 12.2 Tulis property test untuk konsistensi Activity_Log dengan perubahan tiket
    - **Property 14: Konsistensi Activity_Log dengan Perubahan Tiket**
    - **Validates: Requirements 5.5, 7.1**
    - Test bahwa setiap perubahan field status/priority/category_id/assignee_id menghasilkan entri Activity_Log baru yang mencatat nama field, nilai lama, dan nilai baru yang benar dalam transaksi yang sama

- [x] 13. Implementasi Dashboard (DashboardModule)
  - Buat `DashboardModule`, `DashboardController`, `DashboardService`
  - Implementasi `GET /api/v1/dashboard/summary` (hanya IT_Support/Admin):
    - Hitung tiket berstatus `OPEN` dan `IN_PROGRESS` dari database
    - Hitung tiket dengan `resolved_at` dalam minggu berjalan (ISO week, Senin 00:00:00 UTC – Minggu 23:59:59 UTC)
    - Hitung rata-rata durasi `created_at` → `resolved_at` dalam jam untuk tiket RESOLVED; kembalikan `null` jika belum ada
    - Kembalikan volume harian 7 hari terakhir (tiket dibuat per hari) dan 10 tiket terbaru berdasarkan `updated_at` descending
  - Semua metrik dihitung dari query aktual ke database, tidak ada nilai hardcode
  - _Requirements: 8.1, 8.2, 8.3, 8.5, 8.6_

  - [x] 13.1 Implementasi halaman Overview dashboard (frontend)
    - Buat halaman `/dashboard` dengan 4 `MetricCard`: Open Tickets, In Progress, Resolved This Week, Average Resolution (tampilkan "—" jika null)
    - Buat `WeeklyVolumeChart` menggunakan data 7 hari terakhir (bar chart atau area chart sederhana)
    - Buat `RecentTicketsTable` menampilkan 10 tiket terbaru berdasarkan `updated_at`
    - Employee diarahkan ke `/my-tickets` via `RoleRoute`; halaman ini hanya untuk IT_Support/Admin
    - Gunakan TanStack Query dengan query key `['dashboard', 'summary']`
    - _Requirements: 8.3, 8.4, 8.5, 8.6_

  - [ ]* 13.2 Tulis property test untuk konsistensi metrik dashboard
    - **Property 17: Konsistensi Metrik Dashboard dengan Data Aktual**
    - **Validates: Requirements 8.1, 8.2**
    - Test bahwa nilai metrik yang dikembalikan API sama persis dengan hasil menghitung tiket langsung dari tabel `tickets` berdasarkan status dan `resolved_at`

- [x] 14. Checkpoint Sprint 3
  - Pastikan semua test Sprint 3 lulus dan alur komentar, activity log, serta dashboard berfungsi. Tanyakan kepada user jika ada pertanyaan.

---

### Sprint 4 — Admin, QA, Deployment

- [x] 15. Implementasi manajemen pengguna (UserModule)
  - Buat `UserModule`, `UserController`, `UserService`, dan DTO: `CreateUserDto`, `UpdateUserDto`
  - Implementasi `GET /api/v1/users` (Admin only): kembalikan daftar pengguna
  - Implementasi `POST /api/v1/users` (Admin only): buat pengguna baru dengan validasi email unik (→ 409), validasi password 8–128 karakter; hash password dengan bcrypt (cost ≥ 12) atau Argon2id; set `is_active = true`
  - Implementasi `GET /api/v1/users/:id` (Admin only): detail pengguna
  - Implementasi `PATCH /api/v1/users/:id` (Admin only): update `name`, `role`, `is_active`; jika `is_active` diubah ke `false`, invalidasi semua session aktif pengguna tersebut dalam ≤ 60 detik
  - Validasi password: panjang minimal 8, maksimal 128 karakter
  - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7_

  - [x] 15.1 Implementasi halaman User Management (frontend)
    - Buat halaman `/admin/users` dengan `UserTable` menampilkan daftar pengguna
    - Implementasi `UserModal` untuk buat pengguna baru dan edit pengguna existing dengan validasi form
    - Tampilkan konfirmasi sebelum menonaktifkan pengguna; tampilkan loading/success/error state
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 11.1, 11.2, 11.3_

  - [ ]* 15.2 Tulis property test untuk penolakan email duplikat
    - **Property 18: Penolakan Email Duplikat saat Buat Pengguna**
    - **Validates: Requirements 9.2**
    - Test bahwa setiap request POST /users dengan email yang sudah terdaftar selalu ditolak dengan 409

- [x] 16. Implementasi manajemen kategori (CategoryModule)
  - Buat `CategoryModule`, `CategoryController`, `CategoryService`, dan DTO: `CreateCategoryDto`, `UpdateCategoryDto`
  - Implementasi `GET /api/v1/categories` (Authenticated): kembalikan hanya kategori aktif (`is_active = true`)
  - Implementasi `POST /api/v1/categories` (Admin only): buat kategori baru dengan validasi nama unik case-insensitive (→ 409), maksimal 100 karakter; set `is_active = true`
  - Implementasi `PATCH /api/v1/categories/:id` (Admin only): update nama (validasi unik → 409) atau `is_active`; kategori tidak aktif tidak muncul di form create ticket
  - Tolak POST/PATCH dari Employee atau IT_Support dengan 403
  - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6_

  - [x] 16.1 Implementasi halaman Category Management (frontend)
    - Buat halaman `/admin/categories` dengan `CategoryList` menampilkan semua kategori
    - Implementasi `CategoryForm` untuk buat dan edit kategori dengan validasi form
    - Tampilkan loading/success/error state; invalidasi query `['categories']` setelah mutasi
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 11.1, 11.2, 11.3_

  - [ ]* 16.2 Tulis property test untuk penolakan nama kategori duplikat
    - **Property 19: Penolakan Nama Kategori Duplikat**
    - **Validates: Requirements 10.2, 10.3**
    - Test bahwa setiap request pembuatan atau pembaruan kategori dengan nama yang sudah terdaftar selalu ditolak dengan 409

- [x] 17. Penyempurnaan aksesibilitas dan validasi UI
  - Audit semua halaman: pastikan semua elemen interaktif memiliki `focus-visible` yang terlihat dan dapat dinavigasi dengan keyboard (Tab, Enter, Space, Escape)
  - Audit semua label form: setiap field harus memiliki `<label>` yang visible; pesan error harus menggunakan `aria-describedby` agar terbaca screen reader
  - Pastikan rasio kontras teks memenuhi WCAG 2.2 AA (4.5:1 untuk teks normal, 3:1 untuk teks besar)
  - Pastikan status tiket ditampilkan dengan kombinasi teks + warna + ikon (bukan warna saja)
  - Pastikan semua timestamp dikonversi ke zona waktu browser (bukan UTC mentah)
  - _Requirements: 13.3, 13.4, 13.5, 13.6, 13.7, 13.8, 12.2_

- [x] 18. QA — Unit dan integration tests
  - [x] 18.1 Tulis unit tests untuk logika bisnis backend
    - Test `isValidTransition(oldStatus, newStatus)` untuk semua kombinasi valid dan tidak valid
    - Test perhitungan metrik dashboard (open count, in-progress count, resolved this week, avg resolution) dengan data mock berbagai skenario termasuk kasus tanpa tiket RESOLVED
    - Test transformasi label Activity_Log (field_name → label ramah pengguna)
    - Test validasi DTO dengan berbagai input edge case (boundary values untuk subject, description, body komentar)
    - _Requirements: 5.4, 8.1, 8.3, 7.4_

  - [x] 18.2 Tulis integration tests untuk endpoint API utama
    - Test `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`
    - Test `POST /tickets`, `GET /tickets`, `GET /tickets/:id`, `PATCH /tickets/:id`
    - Test `POST /tickets/:id/comments`, `GET /tickets/:id/comments`
    - Test `GET /tickets/:id/activities`
    - Test `GET /dashboard/summary`
    - Test `POST /users`, `PATCH /users/:id` (termasuk deaktivasi + invalidasi session)
    - Test `POST /categories`, `PATCH /categories/:id`
    - Gunakan database test terpisah yang direset sebelum setiap test suite
    - _Requirements: semua requirement backend_

  - [ ]* 18.3 Tulis React Testing Library tests untuk komponen kritis
    - Test `TicketForm`: validasi field, loading state, error state
    - Test `TicketTable`: render data, empty state, filter
    - Test `CommentThread`: render komentar, submit komentar baru
    - _Requirements: 11.1, 11.2, 11.5_

- [x] 19. QA — E2E tests dengan Playwright
  - [x]* 19.1 Tulis E2E test untuk alur Employee
    - Skenario: Employee login → buat tiket → lihat di My Tickets → buka detail → tambah komentar
    - Skenario: Employee mencoba akses tiket orang lain via URL → respons aman 404; mutasi role tetap 403
    - _Requirements: 3.8, 4.7, 6.1, 2.6_

  - [x]* 19.2 Tulis E2E test untuk alur IT Support
    - Skenario: IT Support login → lihat All Tickets → filter/search → ambil assignment → ubah status ke In Progress → tambah komentar → ubah status ke Resolved
    - Skenario: Verifikasi dashboard menampilkan perubahan metrik setelah resolusi
    - _Requirements: 4.1, 5.1, 5.2, 8.1_

  - [x]* 19.3 Tulis E2E test untuk alur Admin
    - Skenario: Admin buat pengguna baru → login sebagai pengguna baru
    - Skenario: Admin buat kategori baru → verifikasi muncul di form create ticket → nonaktifkan kategori → verifikasi tidak muncul di form
    - _Requirements: 9.1, 9.4, 10.1, 10.4_

  - [x]* 19.4 Tulis E2E test untuk skenario keamanan
    - Skenario: Login dengan kredensial salah → pesan error tidak mengungkapkan detail email vs password
    - Skenario: Employee mencoba PATCH tiket via API langsung → 403
    - _Requirements: 1.2, 2.4_

- [x] 20. Setup Docker Compose dan deployment
  - Tulis `docker-compose.yml` final dengan service: `postgres`, `backend`, `frontend` (atau Nginx untuk static build)
  - Buat `Dockerfile` untuk backend (multi-stage: build + production) dan frontend (multi-stage: build + Nginx)
  - Buat `docker-compose.prod.yml` override untuk production (environment variables via `.env.prod`)
  - Pastikan migrasi Prisma berjalan otomatis pada startup backend (`prisma migrate deploy`)
  - Tambahkan health check endpoint `GET /api/v1/health` (unauthenticated) yang memeriksa koneksi database
  - _Requirements: 12.4_

  - [x] 20.1 Buat dokumentasi API dengan Swagger dan README
    - Setup `@nestjs/swagger` dan dekorasi semua controller/DTO dengan `@ApiOperation`, `@ApiResponse`, `@ApiProperty`
    - Tambahkan komentar JSDoc pada semua public method service
    - Buat `README.md` root dengan: deskripsi produk, cara menjalankan development, cara menjalankan production (Docker), dan link ke Swagger UI
    - _Requirements: (dokumentasi)_

- [x] 21. Final Checkpoint — Lapor YA! MVP siap demo
  - Jalankan seluruh test suite (unit + integration + E2E) dan pastikan semua lulus
  - Verifikasi 12 skenario demo acceptance dari PRD section 12 berjalan end-to-end
  - Pastikan tidak ada credential atau secret yang tersimpan di repository
  - Pastikan semua pesan error menggunakan Bahasa Indonesia dan tidak mengungkapkan detail teknis
  - Tanyakan kepada user jika ada pertanyaan sebelum dianggap selesai.

- [x] 22. Pencarian lanjutan, notifikasi tiket, dan mention grup divisi
  - [x] 22.1 Tambahkan parameter pelapor, petugas, dan rentang tanggal WIB pada query tiket; jaga akses Employee untuk tiket milik sendiri atau tiket yang dibagikan.
  - [x] 22.2 Tambahkan inbox notifikasi persisten untuk perubahan properti, balasan, serta mention langsung/grup; kecualikan pelaku dan deduplikasi penerima.
  - [x] 22.3 Tambahkan pengelolaan grup divisi Admin dan saran `@` pada composer; mention memberi penerima akses baca ke tiket.
  - [x] 22.4 Verifikasi migrasi pada database bersih, integrasi filter/mention/notifikasi, dan alur visual desktop/mobile.
    - _Requirements: 13.2, 13.3, 14.1–14.8_

- [x] 23. Status baca, pengingat pribadi, dan tautan tiket
  - [x] 23.1 Simpan read-state per pengguna/versi, aktivasi ulang saat pembaruan, serta filter pembacaan sebelum pagination.
  - [x] 23.2 Tambahkan pengingat pribadi, indikator jatuh tempo, halaman terpisah, dan kontrol selesai/tunda/jadwal ulang/hapus.
  - [x] 23.3 Resolusi referensi nomor/UUID/URL, tautan dua arah yang unik, salin nomor/tautan, dan pemeriksaan akses kedua tiket.
  - [x] 23.4 Verifikasi API, race pembacaan, privasi, clipboard browser, keyboard, kontras, dan lebar 1440/390/320 px pada database pengujian terisolasi.
    - _Requirements: 15.1–15.7_

---

- [x] 24. Pengguna sederhana, popup konsisten, dan pesan kegagalan
  - [x] 24.1 Ringkas daftar pengguna, gabungkan nama/email, pindahkan status ke edit, dan tambahkan pencarian serta layout ponsel.
  - [x] 24.2 Lengkapi CRUD API/UI, edit email/password dan sesi, soft-delete dengan riwayat/assignment/notifikasi, serta guard akun sendiri/admin terakhir.
  - [x] 24.3 Tutup popup dari luar/Escape/pilihan; gunakan konfirmasi aplikasi yang dapat dibatalkan dan jaga draf/pending.
  - [x] 24.4 Perbaiki validasi dan pesan kegagalan; verifikasi CRUD, rollback, popup, kontras/keyboard/mobile dan regresi tiket pada database terisolasi.
  - [x] 24.5 Lengkapi unit test service/controller pengguna dan validasi DTO, termasuk hashing, invalidasi sesi, admin terakhir, soft-delete, race assignment dan penolakan field identitas; bangun backend otomatis sebelum unit test.
    - _Requirements: 16.1–16.7; bukti: docs/verification.md dan test-results/user-crud-report.json_

- [x] 25. Empat tampilan Semua Tiket
  - [x] 25.1 Tambahkan pilihan Daftar/Kanban/Timeline/Detail-Alur di URL dengan filter/reset/pagination yang konsisten.
  - [x] 25.2 Implementasikan kartu Kanban dan mutasi status lewat drag/dropdown dengan version, feedback, serta konfirmasi close.
  - [x] 25.3 Gambar interval aktual tanpa tenggat buatan dan tampilkan riwayat status/posisi workflow, termasuk reopen.
  - [x] 25.4 Verifikasi model waktu/riwayat dengan unit test, izin/mutasi/konflik/preview/detail/pagination melalui API-browser, serta keyboard/kontras/layout lima lebar.
    - _Requirements: 17.1–17.7; bukti: docs/verification.md dan test-results/ticket-views-report.json_

## Penyelesaian audit 6 November 2026

Roadmap dan status A01–A20: [implementation-roadmap.md](../../../docs/implementation-roadmap.md). Checklist historis di atas bukan bukti bahwa seluruh scope audit sudah production-ready.

- [x] 26. Kelompok 1 — pulihkan startup backend P0 (A01; bagian startup A08)
  - [x] 26.1 Import WorkspaceSettingsModule pada ReportsModule tanpa menduplikasi provider atau mengubah kontrak API.
  - [x] 26.2 Tambah test kompilasi AppModule asli; buktikan gagal sebelum fix dan lulus sesudah fix.
  - [x] 26.3 Tambah HTTP smoke health, GET settings SLA dan GET laporan; jalankan build/lint/typecheck, 146 unit test dan 31 integration checks pada PostgreSQL terisolasi.
  - _Bukti: docs/implementation-roadmap.md, docs/verification.md, test-results/unit-startup-stage1-report.json dan test-results/integration-startup-stage1-report.json._

- [x] 27. Kelompok 2 — akses metadata, dependency, idempotency tiket, validasi input dan privacy response (A03/A04/A07/A10/A11).
- [x] 28. Kelompok 3 — penyimpanan SLA, definisi metrik/histori, tanggal, cache dan draft (A02/A05/A06/A13/A14/A15).
- [x] 29. Kelompok 4 — CI/coverage, restore database+gambar, cleanup harness dan handover rilis (sisa A08/A09/A19).
- [x] 30. Kelompok 5 — bahasa, inbox, kapasitas dan QA UI/a11y (A12/A16/A17/A18); hasil diulang pada gate rilis kelompok 4.
- [x] 31. Kelompok 6 — bundle dan scaffold tidak dipakai berdasarkan pengukuran (A20).

Catatan penyelesaian November: kelompok 26–31 dan verifikasi 22.4 lulus pada database/volume terisolasi. Seluruh 20 temuan audit sudah ditutup untuk gate lokal; hosted CI/domain production tetap unchecked pada release checklist.

## Notes

### Bukti penyelesaian, 14 Oktober 2026

Task wajib selesai untuk MVP lokal. Bukti: `docs/verification.md`, `docs/anti-slop-delivery.md`, serta suite unit, integration dan browser yang dapat dijalankan dari README. Hasil: 35 unit test, 29 pemeriksaan API, 65 pemeriksaan browser, service line coverage 94,99%, dan verifikasi Docker/persistensi/backup restore.

Requirement 1.4 (8 jam) menjadi acuan masa sesi meskipun teks task awal menyebut 24 jam. Rata-rata kosong ditampilkan sebagai “Belum ada data”. Komponen native HTML dan token CSS merealisasikan UI; file scaffold Tailwind tetap tersedia. Password memakai Argon2id, tanpa dependensi bcrypt yang tidak dipakai. Lihat keputusan desain untuk alasan.

Task opsional property-based testing dan RTL tetap belum dicentang; boundary/concurrency API tests bukan pengganti klaim property testing 50 putaran. Task 3.3 menggunakan pengujian expiry 8 jam sesuai requirement. Setup deployment selesai dan diuji lokal dengan Docker; deployment ke domain production belum dilakukan. Checkpoint ditutup berdasarkan bukti pengujian, tanpa meminta konfirmasi ulang untuk pekerjaan yang telah diotorisasi.

- Sub-task bertanda `*` bersifat opsional dan dapat dilewati untuk MVP yang lebih cepat
- Setiap task merujuk requirements spesifik untuk traceability
- Checkpoint di setiap akhir sprint memastikan validasi inkremental
- Property tests memvalidasi properti universal dari correctness properties di design document
- Unit tests memvalidasi logika spesifik dan edge cases
- Integration tests memvalidasi endpoint API dengan database nyata
- E2E tests memvalidasi alur lengkap dari browser
- Target coverage: minimal 80% line coverage pada service layer
- Semua timestamp disimpan dalam UTC di database dan dikonversi ke zona waktu browser di sisi client

## Catatan

- Sub-task bertanda `*` bersifat opsional dan dapat dilewati untuk MVP yang lebih cepat
- Setiap task merujuk requirements spesifik untuk traceability
- Checkpoint di setiap akhir sprint memastikan validasi inkremental
- Property tests memvalidasi properti universal dari correctness properties di design document
- Unit tests memvalidasi logika spesifik dan edge cases
- Integration tests memvalidasi endpoint API dengan database nyata
- E2E tests memvalidasi alur lengkap dari browser
- Target coverage: minimal 80% line coverage pada service layer
- Semua timestamp disimpan dalam UTC dan dikonversi di sisi client

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["1.3", "2.1"] },
    { "id": 2, "tasks": ["2.2", "3.1"] },
    { "id": 3, "tasks": ["3.2", "3.3", "4.1", "5.1"] },
    { "id": 4, "tasks": ["5.2", "7.1"] },
    { "id": 5, "tasks": ["7.2", "7.3", "7.4", "8.1", "8.2"] },
    { "id": 6, "tasks": ["8.3", "8.4", "8.5", "9.1"] },
    { "id": 7, "tasks": ["9.2", "9.3", "9.4", "9.5", "11.1"] },
    { "id": 8, "tasks": ["11.2", "11.3", "12.1", "13.1"] },
    { "id": 9, "tasks": ["12.2", "13.2", "15.1", "16.1"] },
    { "id": 10, "tasks": ["15.2", "16.2", "18.1", "18.2"] },
    { "id": 11, "tasks": ["18.3", "19.1", "19.2", "19.3", "19.4", "20.1"] }
  ]
}
```
