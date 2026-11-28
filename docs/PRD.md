# Product Requirements Document (PRD)

# Lapor YA!

> **Lapor Mudah, Tindak Lanjut Terarah.**

| Metadata | Detail |
|---|---|
| Produk | **Lapor YA!** |
| Jenis | IT Helpdesk & Ticket Management System |
| Versi dokumen | 1.0 — Draft untuk implementasi |
| Tanggal | 13 Oktober 2026 |
| Status | Proposed / belum diimplementasikan |
| Target platform | Web responsif, desktop-first |
| Target pengguna | Perusahaan kecil–menengah, karyawan, IT Support, Admin |
| Bahasa awal | Bahasa Indonesia |
| Repository (usulan) | `lapor-ya` |

## 1. Ringkasan Produk

**Lapor YA!** adalah aplikasi manajemen permintaan bantuan IT internal yang memusatkan pelaporan masalah, penugasan teknisi, pemantauan progres, percakapan, dan riwayat penyelesaian dalam satu tempat. Produk ini memprioritaskan alur kerja sederhana bagi karyawan serta informasi yang terstruktur bagi tim IT.

**Filosofi:** *Kesederhanaan bagi pelapor, keteraturan bagi tim support.* Setiap laporan perlu tercatat, setiap penanganan memiliki penanggung jawab, dan perkembangan masalah dapat dipantau.

### 1.1 Problem Statement

Pelaporan masalah melalui pesan instan, telepon, atau percakapan informal berisiko membuat permintaan tersebar, terlupakan, sulit diprioritaskan, dan tidak terdokumentasi. Karyawan kesulitan mengetahui progres; tim IT dan manajemen kesulitan melihat beban kerja serta riwayat penanganan.

### 1.2 Tujuan Produk

1. Menyediakan kanal pelaporan IT yang mudah dipahami karyawan nonteknis.
2. Menjamin setiap laporan memiliki identitas, status, kategori, prioritas, dan riwayat.
3. Memudahkan teknisi mengelola antrean, assignment, komentar, dan penyelesaian.
4. Menyediakan visibilitas operasional melalui dashboard berbasis data aktual.
5. Menjaga kontrol akses dan audit perubahan penting.

### 1.3 Indikator Keberhasilan (untuk diukur setelah rilis)

- Persentase permintaan IT yang tercatat sebagai tiket.
- Median waktu dari tiket dibuat sampai mulai ditangani.
- Rata-rata waktu resolusi untuk tiket yang sudah selesai.
- Jumlah tiket terbuka menurut status dan prioritas.
- Persentase tiket yang mempunyai assignee.
- Tingkat keberhasilan penyelesaian alur end-to-end dalam pengujian pengguna.

Tidak ada target angka atau klaim performa yang dianggap sudah tercapai pada tahap draft.

## 2. Ruang Lingkup

### 2.1 Termasuk MVP (P0)

- Login/logout dengan email dan password, sesi aman, dan role-based access control (RBAC).
- Tiga role: **Employee**, **IT Support**, dan **Admin**.
- Membuat, melihat, mencari, dan memfilter tiket.
- Halaman **Overview**, **My Tickets**, **All Tickets**, **Ticket Detail**, dan **Create Ticket**.
- Perubahan status, prioritas, kategori, dan assignee oleh IT Support/Admin.
- Komentar pada tiket serta activity log yang dapat dibaca sesuai izin.
- Dashboard metrik aktual dan grafik volume tiket mingguan.
- Manajemen user dan kategori oleh Admin.
- Validasi form, loading, empty, error, dan success states.
- Pagination server-side dan tampilan responsif.
- Seed data realistis untuk demonstrasi; data produksi tersimpan di database.

### 2.2 Di Luar MVP

- SLA otomatis dan eskalasi, notifikasi email, lampiran, internal notes privat.
- Knowledge base, asset management, email-to-ticket, integrasi Zabbix.
- Multi-workspace/multi-tenant, mobile native, chatbot AI, billing, dan analitik lanjutan.

## 3. Persona dan Hak Akses

| Kemampuan | Employee | IT Support | Admin |
|---|:---:|:---:|:---:|
| Membuat tiket | Ya | Ya | Ya |
| Melihat tiket sendiri | Ya | Ya | Ya |
| Melihat seluruh tiket | Tidak | Ya | Ya |
| Menulis komentar pada tiket yang dapat diakses | Ya | Ya | Ya |
| Mengubah status/priority/category/assignee | Tidak | Ya | Ya |
| Melihat dashboard operasional seluruh tiket | Tidak | Ya | Ya |
| Mengelola pengguna/role | Tidak | Tidak | Ya |
| Mengelola kategori | Tidak | Tidak | Ya |

**Catatan:** Employee hanya dapat mengakses tiket yang ia buat. Pemeriksaan izin harus dilakukan pada setiap endpoint backend; UI tidak boleh menjadi satu-satunya penghalang.

## 4. User Stories dan Acceptance Criteria

| ID | User Story | Acceptance Criteria |
|---|---|---|
| US-01 | Sebagai Employee, saya ingin login agar laporan saya aman. | Kredensial valid membuat sesi; kredensial salah ditolak tanpa membocorkan detail akun. |
| US-02 | Sebagai Employee, saya ingin membuat tiket. | Subject, description, category, priority tervalidasi; tiket baru berstatus Open, requester diambil dari sesi, ID unik dibuat server. |
| US-03 | Sebagai Employee, saya ingin melihat tiket saya. | Hanya tiket milik saya yang muncul dan bisa dibuka; tiket pengguna lain ditolak di API. |
| US-04 | Sebagai IT Support, saya ingin mencari dan memfilter tiket. | Search ID/subject serta filter status, priority, category dapat dikombinasikan; hasil dipaginasi. |
| US-05 | Sebagai IT Support, saya ingin mengubah status dan assignee. | Perubahan tersimpan, timestamp diperbarui, activity log tercatat, metrik terkait ikut berubah. |
| US-06 | Sebagai pengguna berizin, saya ingin berdiskusi dalam tiket. | Komentar tersimpan dengan author dan waktu; komentar tidak dapat dibuat pada tiket tanpa izin. |
| US-07 | Sebagai IT Support, saya ingin melihat dashboard. | Open, In Progress, Resolved This Week, dan Average Resolution dihitung dari data, bukan angka statis. |
| US-08 | Sebagai Admin, saya ingin mengelola user dan kategori. | Admin dapat membuat/memperbarui/menonaktifkan user dan mengelola kategori; non-admin ditolak. |
| US-09 | Sebagai pengguna, saya ingin melihat status pemrosesan. | Loading, empty, error, dan success state jelas; form menampilkan validasi yang dapat dipahami. |

## 5. Desain dan Halaman

Desain mengikuti mockup HelpDesk Lite sebelumnya dengan identitas baru **Lapor YA!**.

### 5.1 Design System

- Light mode utama; latar `#FAFAF9`, surface `#FFFFFF`, border `#E7E7E5`.
- Teks utama `#202124`; aksi utama biru `#345DCE`.
- Hijau/amber/merah hanya untuk status atau prioritas bermakna.
- Inter atau Geist; radius 6–8px; spacing kelipatan 8px.
- Ikon Lucide; tanpa gradient dekoratif, glassmorphism, atau kartu KPI terlalu besar.
- Sidebar desktop sekitar 232px, header dengan breadcrumb dan tombol aksi kontekstual.
- Fokus keyboard terlihat, label input aksesibel, kontras teks memadai.

### 5.2 Overview

- Empat metrik ringkas: Open Tickets, In Progress, Resolved This Week, Average Resolution.
- Grafik volume tiket mingguan; tabel tiket terbaru; feed aktivitas terakhir.
- Angka mockup (24, 8, 36, 4.2h) **hanya contoh visual**, tidak boleh di-hardcode dalam produk.
- Employee dapat diarahkan ke My Tickets alih-alih dashboard operasional global.

### 5.3 All Tickets

- Tabel: Ticket ID, Subject, Requester, Category, Priority, Status, Assignee, Updated.
- Search ID/subject, filter status/priority/category, pagination, hover, clickable rows.
- Tombol **Tiket Baru**; empty state ketika hasil tidak ditemukan.
- Hanya tersedia bagi IT Support/Admin.

### 5.4 My Tickets

- Menampilkan tiket yang dibuat oleh pengguna login.
- Employee dapat membuka detail, melihat status, membaca dan menambahkan komentar.
- Tidak ada kontrol untuk mengubah field teknisi.

### 5.5 Ticket Detail

- Judul, ID, deskripsi, requester, gejala, komentar, dan timeline aktivitas.
- Panel properti: status, priority, assignee, category, requester, created, updated.
- Field teknisi editable hanya untuk IT Support/Admin.
- Aktivitas dan komentar diurutkan kronologis; tampilkan feedback saat menyimpan.

### 5.6 Create Ticket

- Subject (wajib, 5–120 karakter), description (wajib, minimal 10 karakter), category (wajib), priority (default Medium).
- Requester dan tanggal dibuat ditentukan server.
- Error ditampilkan dekat field; setelah berhasil arahkan ke detail tiket dengan pesan sukses.

### 5.7 Activity, Categories, Team, Settings

- **Activity:** daftar perubahan tiket yang boleh dilihat user; MVP dapat menampilkan feed sederhana.
- **Categories:** daftar kategori; Admin dapat mengelola.
- **Team:** daftar teknisi dan jumlah assignment; akses IT Support/Admin.
- **Settings:** informasi akun dan workspace sederhana; pengaturan lanjutan di luar MVP.

## 6. Model Data

### 6.1 Entitas

**users**: `id`, `name`, `email` (unique), `password_hash`, `role` (EMPLOYEE / IT_SUPPORT / ADMIN), `is_active`, `created_at`, `updated_at`.

**categories**: `id`, `name` (unique), `is_active`, `created_at`, `updated_at`.

**tickets**: `id` (PK internal), `ticket_number` (unique, contoh `HD-1042`), `subject`, `description`, `requester_id`, `assignee_id` (nullable), `category_id`, `priority`, `status`, `created_at`, `updated_at`, `resolved_at` (nullable), `closed_at` (nullable).

**comments**: `id`, `ticket_id`, `author_id`, `body`, `created_at`.

**ticket_activities**: `id`, `ticket_id`, `actor_id` (nullable untuk sistem), `action`, `field_name` (nullable), `old_value` (nullable), `new_value` (nullable), `created_at`.

**sessions**: disimpan sesuai mekanisme autentikasi yang dipilih; memiliki masa berlaku dan kemampuan invalidasi.

### 6.2 Aturan Integritas

- Foreign key untuk requester, assignee, category, comment author, dan actor.
- Nomor tiket unik dan dibangkitkan secara aman terhadap concurrent requests.
- `resolved_at` diisi saat transisi ke Resolved; dikosongkan saat tiket dibuka kembali jika metrik menggunakan resolusi terakhir.
- Simpan timestamp dalam UTC dan tampilkan menurut zona waktu pengguna.
- Perubahan tiket dan activity log dicatat dalam satu transaksi.

## 7. Ticket Workflow

```mermaid
flowchart LR
    A[Open] --> B[In Progress]
    B --> C[Resolved]
    C --> D[Closed]
    B --> A
    C --> B
```

- Tiket baru: `Open`.
- IT Support/Admin dapat mengubah status sesuai transisi di atas.
- Perubahan status dicatat pada `ticket_activities`.
- `Resolved This Week` dihitung berdasarkan `resolved_at` dalam minggu berjalan.
- `Average Resolution` dihitung dari selisih `created_at` ke `resolved_at` pada tiket yang telah resolved; bila belum ada data, tampilkan `—`, bukan angka palsu.

## 8. Rancangan API (Draft)

Prefix: `/api/v1`. Respons memakai JSON dan status HTTP sesuai hasil.

| Method | Endpoint | Keterangan | Role |
|---|---|---|---|
| POST | `/auth/login` | Login | Public |
| POST | `/auth/logout` | Logout | Authenticated |
| GET | `/auth/me` | Profil sesi | Authenticated |
| GET | `/tickets` | List, search, filter, pagination | IT Support/Admin; Employee dibatasi milik sendiri |
| POST | `/tickets` | Buat tiket | Authenticated |
| GET | `/tickets/:id` | Detail tiket | Owner/IT Support/Admin |
| PATCH | `/tickets/:id` | Update properti tiket | IT Support/Admin |
| GET | `/tickets/:id/comments` | Komentar | Owner/IT Support/Admin |
| POST | `/tickets/:id/comments` | Tambah komentar | Owner/IT Support/Admin |
| GET | `/tickets/:id/activities` | Activity timeline | Owner/IT Support/Admin |
| GET | `/dashboard/summary` | KPI dan tren | IT Support/Admin |
| GET | `/categories` | Daftar kategori | Authenticated |
| POST/PATCH | `/categories` / `/categories/:id` | Kelola kategori | Admin |
| GET/POST/PATCH | `/users` / `/users/:id` | Kelola pengguna | Admin |

**Query contoh:** `GET /tickets?search=printer&status=OPEN&priority=HIGH&categoryId=1&page=1&limit=20`.

**Standar error:** kode stabil (`VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`), pesan aman untuk pengguna, serta detail validasi per field jika relevan.

## 9. Non-Functional Requirements

### 9.1 Security

- Hash password menggunakan Argon2id atau bcrypt dengan konfigurasi yang sesuai.
- Sesi berbasis cookie `HttpOnly`, `Secure` saat HTTPS, `SameSite` yang sesuai; perlindungan CSRF untuk operasi mutasi.
- Rate limiting login, validasi server-side, pemeriksaan ownership, dan RBAC di seluruh endpoint.
- Hindari kebocoran data sensitif pada log dan pesan error.
- Audit perubahan tiket, user, dan konfigurasi penting.
- Gunakan environment variables untuk secret; tidak menyimpan secret di repository.

### 9.2 Performance dan Reliability

- Target awal respons API utama <500ms dalam lingkungan pengujian normal (di luar latensi jaringan), untuk diverifikasi saat testing.
- Pagination server-side dan indeks pada `ticket_number`, `status`, `requester_id`, `assignee_id`, `updated_at`.
- Backup PostgreSQL dan uji restore sebelum produksi.
- Migrasi database terversi; error handling dan health check.

### 9.3 Accessibility dan UX

- Navigasi keyboard, visible focus, label form, pesan error yang terbaca screen reader.
- Kontras warna cukup dan status tidak hanya disampaikan lewat warna.
- Layout responsif; tabel dapat discroll horizontal pada layar kecil.

## 10. Tech Stack yang Diusulkan

| Layer | Teknologi |
|---|---|
| Frontend | React + TypeScript + Vite |
| Styling | Tailwind CSS + shadcn/ui + Lucide React |
| Routing | React Router |
| Server state | TanStack Query |
| Backend | NestJS (Node.js) |
| ORM | Prisma |
| Database | PostgreSQL |
| Validasi | Zod (frontend), DTO validation (backend) |
| Testing | Vitest, React Testing Library, Playwright, API integration tests |
| Dokumentasi API | OpenAPI / Swagger |
| Deployment | Docker Compose (awal) |

Arsitektur awal: **modular monolith**. Satu backend, satu frontend, satu database; belum multi-tenant.

## 11. Development Backlog

Estimasi kasar untuk satu developer; perlu dikalibrasi setelah implementasi dimulai.

| ID | Task | Priority | Estimasi | Output |
|---|---|---|---|---|
| SET-01 | Initialize React + TypeScript + Vite | P0 | 0.5 hari | Frontend berjalan |
| SET-02 | Setup NestJS | P0 | 0.5 hari | Backend berjalan |
| SET-03 | Setup PostgreSQL + Prisma | P0 | 1 hari | Koneksi DB + migrasi |
| SET-04 | ESLint, formatter, environment | P0 | 0.5 hari | Tooling standar |
| UI-01 | Application shell, sidebar, breadcrumb | P0 | 1 hari | Navigasi responsif |
| UI-02 | Reusable components + states | P0 | 1–2 hari | Button, input, badge, table, feedback |
| AUTH-01 | Login/logout/session | P0 | 2 hari | Autentikasi |
| AUTH-02 | RBAC + ownership guards | P0 | 1–2 hari | Akses sesuai role |
| DB-01 | Schema, migration, seed data | P0 | 1 hari | Model data siap |
| API-01 | Ticket create/read/update | P0 | 2 hari | Endpoint tiket |
| API-02 | Search/filter/pagination | P0 | 1–2 hari | Query tiket |
| API-03 | Status/priority/assignment workflow | P0 | 1–2 hari | Update tervalidasi |
| API-04 | Comments + activity log | P0 | 2 hari | Kolaborasi dan audit |
| FE-01 | Overview dashboard | P0 | 2 hari | KPI dan feed aktual |
| FE-02 | All Tickets | P0 | 2 hari | Tabel dan filter |
| FE-03 | Ticket Detail | P0 | 2 hari | Detail + panel properti |
| FE-04 | Create Ticket | P0 | 1 hari | Form tervalidasi |
| FE-05 | My Tickets | P0 | 1 hari | Tiket milik employee |
| ADMIN-01 | User management | P0 | 2 hari | Kelola user dan role |
| ADMIN-02 | Category management | P0 | 1 hari | Kelola kategori |
| QA-01 | Unit/integration/security authorization tests | P0 | 2–3 hari | Test suite |
| QA-02 | E2E role-based ticket workflow | P0 | 2 hari | Skenario demo lulus |
| DEP-01 | Docker Compose + deployment guide | P0 | 1–2 hari | Lingkungan deploy |
| DOC-01 | README + API docs + demo guide | P0 | 1 hari | Dokumentasi |

**Total indikatif:** 30–40 hari kerja, bukan tenggat yang dijanjikan.

### 11.1 Sprint Plan

- **Sprint 1 — Foundation:** SET-01–04, DB-01, UI-01–02, AUTH-01–02.
- **Sprint 2 — Ticket Workflow:** API-01–04, FE-02–05.
- **Sprint 3 — Dashboard & Collaboration:** FE-01, penyempurnaan komentar/activity, sinkronisasi metrik.
- **Sprint 4 — Admin, QA, Deployment:** ADMIN-01–02, QA-01–02, DEP-01, DOC-01.

## 12. MVP Demo Scenario / Release Acceptance

1. Employee login dan membuat tiket valid.
2. Tiket mendapat ID unik, status Open, dan muncul di My Tickets.
3. IT Support login dan melihat tiket di All Tickets.
4. IT Support mengambil assignment serta mengubah status ke In Progress.
5. Employee melihat status baru tanpa hak mengubah properti teknisi.
6. Employee dan IT Support bertukar komentar.
7. IT Support mengubah status ke Resolved.
8. Dashboard menampilkan jumlah tiket dan metrik berdasarkan data aktual.
9. Activity log menyimpan perubahan penting dengan actor dan timestamp.
10. Tiket dan komentar tetap ada setelah restart aplikasi.
11. Employee tidak dapat membaca tiket pengguna lain melalui URL maupun API langsung.
12. Form, pencarian, filter, empty state, error, dan loading bekerja dengan benar.

## 13. Definition of Done

Task selesai jika implementasi sesuai acceptance criteria, validasi dan authorization tersedia, perubahan penting diuji, tidak ada error kritis, UX konsisten dengan design system, dan dokumentasi diperbarui bila diperlukan.

## 14. Roadmap Setelah MVP

### V1.0

- SLA tracking dan eskalasi.
- Email notifications.
- Attachment dengan batas ukuran dan validasi file.
- Internal notes untuk teknisi.
- Reporting/export CSV.
- Assignment rules.

### V2.0 (bergantung validasi kebutuhan)

- Multi-workspace dan isolasi data tenant.
- Knowledge base.
- Asset management.
- Email-to-ticket.
- Integrasi Zabbix/monitoring.
- Integrasi API eksternal.

## 15. Risiko dan Keputusan Terbuka

| Item | Risiko / keputusan |
|---|---|
| Nama **Lapor YA!** | Nama produk sudah dipilih pengguna; ketersediaan merek dan domain belum diverifikasi dalam dokumen ini. |
| Format nomor tiket | Prefix `HD-` dipertahankan untuk kompatibilitas mockup; dapat diganti menjadi `LY-` sebelum implementasi. |
| Autentikasi | Finalisasi penyimpanan sesi dan strategi reset password sebelum produksi. |
| Workflow Closed | Konfirmasi apakah Employee boleh menutup tiket pada V1; MVP dibatasi pada IT Support/Admin. |
| Resolusi | Tentukan apakah metrik memakai resolusi terakhir atau total siklus jika tiket reopened. |
| Deployment | Pilih penyedia hosting setelah kebutuhan keamanan, biaya, dan backup ditentukan. |
| Privasi | Tetapkan retensi tiket, kebijakan akses, dan pemberitahuan privasi sesuai konteks organisasi. |

---

**Dokumen ini merupakan baseline PRD untuk memulai implementasi Lapor YA!, bukan spesifikasi final yang tidak dapat berubah.** Setiap perubahan scope harus tercatat agar pengembangan tetap terarah.
