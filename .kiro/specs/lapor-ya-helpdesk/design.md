# Design Document — Lapor YA! Helpdesk

## Extension 15 Oktober 2026: Pencarian, Notifikasi, dan Grup

- `TicketQueryDto` menambahkan `requester_id`, `created_from`, dan `created_to`. Tanggal yang dipilih sebagai hari kalender menggunakan batas WIB dan filter tetap digabung dengan AND. Employee melihat tiket yang diminta atau dibagikan kepadanya.
- `TeamGroup` dan `TeamGroupMember` menyimpan grup divisi. Admin mengelola grup dan anggota; direktori hanya mengekspos akun/grup aktif untuk pemilihan mention.
- `TicketParticipant` memberi akses baca kepada pengguna yang dipilih langsung atau lewat grup. Partisipasi tidak bergantung pada keberadaan grup sesudah mention dikirim.
- `Notification` menyimpan penerima, pelaku, tiket, jenis, ringkasan, dan waktu baca. Perubahan tiket dan balasan membuat notifikasi dalam transaksi tulis yang sama. Inbox mengambil maksimal 30 item terbaru dan jumlah unread mencakup seluruh inbox.
- Composer menyimpan teks mention sebagai nama yang dapat dibaca dan mengirim target ID secara terpisah. Backend memvalidasi akun/grup aktif, deduplikasi penerima, mengecualikan pelaku, lalu mencatat partisipan dan notifikasi.
- Inbox melakukan polling 30 detik; push notification real-time dan kanal email berada di luar cakupan implementasi ini.

## Overview

Extension status baca/pengingat/referensi memakai tiga model: `TicketRead` (versi/status per tiket/pengguna), `TicketReminder` (pengingat pribadi dengan waktu dan penyelesaian), dan `TicketLink` (pasangan tiket kanonis unik). Mutasi isi tiket memperbarui read-state dalam transaksi yang sama; pembacaan mengunci baris tiket agar request versi lama tidak menghilangkan pembaruan baru. Pengingat berdiri sendiri dari status baca dan notifikasi. Pasangan link diurutkan untuk menghindari duplikasi dua arah; izin target diperiksa saat penambahan dan pembacaan tautan. UI mempertahankan system sans, warna aksi biru, token semantik, dan penanda teks kecil dalam daftar.

Lapor YA! adalah platform helpdesk ringan untuk perusahaan kecil-menengah yang menggantikan alur pelaporan informal (chat, telepon, pesan pribadi) dengan satu sistem terpusat. Sistem ini memungkinkan karyawan melaporkan masalah IT, tim support mengelola antrean dan penugasan, serta manajemen memantau performa operasional melalui dashboard berbasis data aktual.

### Tujuan Desain

- Menyediakan kanal pelaporan IT yang mudah digunakan karyawan nonteknis.
- Menjamin setiap tiket memiliki identitas, status, kategori, prioritas, penanggung jawab, dan riwayat.
- Memudahkan teknisi mengelola antrean, assignment, komentar, dan penyelesaian.
- Menyediakan visibilitas operasional melalui dashboard berbasis data aktual.
- Menjaga kontrol akses dan audit perubahan penting.

### Batasan Desain

- MVP: **modular monolith** — satu backend, satu frontend, satu database. Belum multi-tenant.
- Bahasa antarmuka: Bahasa Indonesia sebagai bahasa default.
- Target platform: web responsif, desktop-first.

---

## Architecture

### Gambaran Umum Arsitektur

Sistem menggunakan arsitektur **client-server** dengan pemisahan layer yang jelas:

```
┌─────────────────────────────────────────────────────────────────┐
│                         CLIENT (Browser)                         │
│  React + TypeScript + Vite                                       │
│  Tailwind CSS + shadcn/ui + Lucide React                         │
│  React Router (routing) + TanStack Query (server state)          │
│  Zod (client-side validation)                                    │
└──────────────────────────────┬──────────────────────────────────┘
                               │ HTTPS (REST/JSON)
                               │ Cookie: HttpOnly, SameSite=Strict
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│                         SERVER (NestJS)                          │
│  ┌────────────┐  ┌────────────┐  ┌────────────┐  ┌───────────┐ │
│  │ AuthModule │  │TicketModule│  │ UserModule │  │DashModule │ │
│  └────────────┘  └────────────┘  └────────────┘  └───────────┘ │
│  ┌────────────┐  ┌────────────┐  ┌────────────┐                 │
│  │CommentMod. │  │ActivityMod.│  │CategoryMod.│                 │
│  └────────────┘  └────────────┘  └────────────┘                 │
│  Guards: AuthGuard, RolesGuard (RBAC)                           │
│  Interceptors: LoggingInterceptor, TransformInterceptor          │
│  Filters: HttpExceptionFilter                                    │
│  Validasi: class-validator DTO + class-transformer               │
│  Rate Limiting: @nestjs/throttler (per IP)                      │
└──────────────────────────────┬──────────────────────────────────┘
                               │ Prisma ORM
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│                      DATABASE (PostgreSQL)                        │
│  Tables: users, categories, tickets, comments,                   │
│          ticket_activities, sessions                             │
│  Indeks: ticket_number, status, requester_id, assignee_id,       │
│          updated_at, resolved_at                                 │
└─────────────────────────────────────────────────────────────────┘
```

### Alur Request

```
Browser → [HTTPS] → NestJS Router → AuthGuard (validasi session)
       → RolesGuard (RBAC) → Controller → Service → Prisma → PostgreSQL
       → Service → Controller → GlobalTransformInterceptor → JSON Response
```

### Prinsip Arsitektur

1. **RBAC di server, bukan UI.** Setiap endpoint yang memerlukan izin khusus diproteksi oleh guard di level controller/handler, bukan hanya disembunyikan dari UI.
2. **Transaksi atomik.** Perubahan tiket dan pencatatan Activity_Log dilakukan dalam satu transaksi database.
3. **Modular NestJS.** Setiap domain (auth, ticket, comment, activity, dashboard, user, category) dienkapsulasi dalam module tersendiri dengan service, controller, dan DTO masing-masing.
4. **TanStack Query di frontend.** Semua server state dikelola melalui TanStack Query untuk caching, invalidasi otomatis, dan loading/error state.

---

## Components and Interfaces

### Backend Modules

#### AuthModule

```
POST   /api/v1/auth/login         — Login dengan email/password
POST   /api/v1/auth/logout        — Invalidasi session aktif
GET    /api/v1/auth/me            — Profil pengguna dari session aktif
```

Tanggung jawab:

- Verifikasi kredensial dengan bcrypt/Argon2id.
- Membuat dan menginvalidasi session (cookie HttpOnly, SameSite=Strict).
- Session expiry: 24 jam dari waktu login.
- Rate limiting login: maksimal 10 percobaan gagal / 15 menit per IP → blokir 15 menit.
- Memvalidasi `is_active` pengguna pada setiap request.

Desain session: menggunakan `express-session` + PostgreSQL session store (tabel `sessions`). Session disimpan sebagai signed cookie HttpOnly. Session ID tidak mengandung data sensitif; data session tersimpan di server.

#### TicketModule

```
GET    /api/v1/tickets            — List tiket (dengan search, filter, pagination)
POST   /api/v1/tickets            — Buat tiket baru
GET    /api/v1/tickets/:id        — Detail tiket
PATCH  /api/v1/tickets/:id        — Update properti tiket
```

Tanggung jawab:

- Pembuatan tiket dengan validasi field dan pembangkitan Ticket_Number.
- Search (ticket_number + subject, case-insensitive) dan filter (status, priority, category_id).
- Pagination server-side (default limit 20, max 100).
- Update field dengan validasi transisi status.
- Memanggil ActivityService dalam transaksi yang sama saat update field.

#### CommentModule

```
GET    /api/v1/tickets/:id/comments   — List komentar tiket
POST   /api/v1/tickets/:id/comments   — Tambah komentar
```

Tanggung jawab:

- Menyimpan komentar dengan author dari session, validasi body (1–5000 karakter).
- Mengembalikan komentar diurutkan ascending berdasarkan created_at.
- Memvalidasi akses: hanya Requester, IT_Support, atau Admin.

#### ActivityModule

```
GET    /api/v1/tickets/:id/activities — Timeline activity log
```

Tanggung jawab:

- Mencatat entri Activity_Log pada setiap perubahan field tiket (status, priority, category_id, assignee_id).
- Mencatat entri CREATED saat tiket dibuat (dipanggil oleh TicketService).
- Mengembalikan activity diurutkan ascending berdasarkan created_at.

#### DashboardModule

```
GET    /api/v1/dashboard/summary  — KPI dan data grafik volume tiket
```

Tanggung jawab:

- Menghitung jumlah tiket per status (OPEN, IN_PROGRESS) dari database.
- Menghitung tiket dengan `resolved_at` dalam minggu berjalan (ISO week, Senin–Minggu UTC).
- Menghitung rata-rata `created_at` → `resolved_at` dalam jam untuk tiket berstatus RESOLVED.
- Mengembalikan `null` untuk rata-rata resolusi jika belum ada tiket RESOLVED.
- Mengembalikan volume harian 7 hari terakhir dan 10 tiket terbaru berdasarkan `updated_at`.

#### UserModule

```
GET    /api/v1/users              — List pengguna (Admin only)
POST   /api/v1/users              — Buat pengguna (Admin only)
GET    /api/v1/users/:id          — Detail pengguna (Admin only)
PATCH  /api/v1/users/:id          — Update pengguna (Admin only)
```

Tanggung jawab:

- CRUD pengguna dengan validasi email unik, password minimal 8 karakter.
- Menonaktifkan pengguna (`is_active = false`) dan menginvalidasi semua session aktif mereka dalam ≤60 detik.
- Hash password dengan bcrypt (cost ≥ 12) atau Argon2id.

#### CategoryModule

```
GET    /api/v1/categories         — List kategori aktif (Authenticated)
POST   /api/v1/categories         — Buat kategori (Admin only)
PATCH  /api/v1/categories/:id     — Update kategori (Admin only)
```

Tanggung jawab:

- CRUD kategori dengan validasi nama unik (case-insensitive) dan maksimal 100 karakter.
- Endpoint GET /categories hanya mengembalikan kategori aktif (`is_active = true`).

### Guards dan Middleware

#### AuthGuard

Memvalidasi session cookie pada setiap request. Jika session tidak valid atau pengguna tidak aktif → 401. Diterapkan secara global kecuali endpoint yang diberi dekorator `@Public()`.

```typescript
// Contoh penggunaan guard
@UseGuards(AuthGuard, RolesGuard)
@Roles(Role.IT_SUPPORT, Role.ADMIN)
@Patch(':id')
updateTicket(@Param('id') id: string, @Body() dto: UpdateTicketDto) { ... }
```

#### RolesGuard

Memeriksa role pengguna dari session berdasarkan dekorator `@Roles()`. Jika role tidak sesuai → 403.

#### LoginThrottleGuard

Ekstensi `ThrottlerGuard` dari `@nestjs/throttler`. Melacak percobaan login gagal per IP. Setelah 10 percobaan gagal dalam 15 menit dari IP yang sama → menolak semua percobaan selanjutnya selama 15 menit.

```typescript
ThrottlerModule.forRoot([{ ttl: seconds(900), limit: 10 }]);
```

### Frontend Components

#### Struktur Routing

```
/ (redirect berdasarkan role)
/login
/dashboard                   — IT Support/Admin: Overview dashboard
/tickets                     — IT Support/Admin: All Tickets
/my-tickets                  — Semua role: My Tickets
/tickets/new                 — Semua role: Create Ticket
/tickets/:id                 — Semua role (sesuai akses): Ticket Detail
/admin/users                 — Admin: Manajemen pengguna
/admin/categories            — Admin: Manajemen kategori
/team                        — IT Support/Admin: Daftar teknisi
/settings                    — Semua role: Pengaturan akun
```

#### Halaman dan Komponen Utama

| Halaman             | Komponen Kunci                                                          | Role              |
| ------------------- | ----------------------------------------------------------------------- | ----------------- |
| Overview            | `MetricCard`, `WeeklyVolumeChart`, `RecentTicketsTable`, `ActivityFeed` | IT_Support, Admin |
| All Tickets         | `TicketTable`, `SearchBar`, `FilterPanel`, `Pagination`                 | IT_Support, Admin |
| My Tickets          | `TicketTable`, `FilterPanel`                                            | Semua             |
| Ticket Detail       | `TicketHeader`, `TicketProperties`, `CommentThread`, `ActivityTimeline` | Sesuai akses      |
| Create Ticket       | `TicketForm`                                                            | Semua             |
| User Management     | `UserTable`, `UserForm`, `UserModal`                                    | Admin             |
| Category Management | `CategoryList`, `CategoryForm`                                          | Admin             |

#### State Management (TanStack Query)

```typescript
// Contoh query key convention
['tickets', { status, priority, categoryId, search, page }][('tickets', ticketId)][
  ('tickets', ticketId, 'comments')
][('tickets', ticketId, 'activities')][('dashboard', 'summary')]['users']['categories'];
```

Setiap mutasi (create/update) menginvalidasi query terkait secara otomatis.

---

## Data Models

### Skema Database (Prisma)

```prisma
enum Role {
  EMPLOYEE
  IT_SUPPORT
  ADMIN
}

enum TicketStatus {
  OPEN
  IN_PROGRESS
  RESOLVED
  CLOSED
}

enum TicketPriority {
  LOW
  MEDIUM
  HIGH
  URGENT
}

model User {
  id           String    @id @default(uuid())
  name         String
  email        String    @unique
  passwordHash String    @map("password_hash")
  role         Role
  isActive     Boolean   @default(true) @map("is_active")
  createdAt    DateTime  @default(now()) @map("created_at")
  updatedAt    DateTime  @updatedAt @map("updated_at")

  ticketsAsRequester Ticket[]         @relation("Requester")
  ticketsAsAssignee  Ticket[]         @relation("Assignee")
  comments           Comment[]
  activities         TicketActivity[]

  @@map("users")
}

model Category {
  id        String   @id @default(uuid())
  name      String   @unique
  isActive  Boolean  @default(true) @map("is_active")
  createdAt DateTime @default(now()) @map("created_at")
  updatedAt DateTime @updatedAt @map("updated_at")

  tickets Ticket[]

  @@map("categories")
}

model Ticket {
  id           String         @id @default(uuid())
  ticketNumber String         @unique @map("ticket_number")
  subject      String
  description  String
  status       TicketStatus   @default(OPEN)
  priority     TicketPriority @default(MEDIUM)
  createdAt    DateTime       @default(now()) @map("created_at")
  updatedAt    DateTime       @updatedAt @map("updated_at")
  resolvedAt   DateTime?      @map("resolved_at")
  closedAt     DateTime?      @map("closed_at")

  requesterId String   @map("requester_id")
  requester   User     @relation("Requester", fields: [requesterId], references: [id])

  assigneeId String?   @map("assignee_id")
  assignee   User?     @relation("Assignee", fields: [assigneeId], references: [id])

  categoryId String   @map("category_id")
  category   Category @relation(fields: [categoryId], references: [id])

  comments    Comment[]
  activities  TicketActivity[]

  @@index([ticketNumber])
  @@index([status])
  @@index([requesterId])
  @@index([assigneeId])
  @@index([updatedAt])
  @@index([resolvedAt])
  @@map("tickets")
}

model Comment {
  id        String   @id @default(uuid())
  body      String
  createdAt DateTime @default(now()) @map("created_at")

  ticketId String @map("ticket_id")
  ticket   Ticket @relation(fields: [ticketId], references: [id])

  authorId String @map("author_id")
  author   User   @relation(fields: [authorId], references: [id])

  @@map("comments")
}

model TicketActivity {
  id        String   @id @default(uuid())
  action    String
  fieldName String?  @map("field_name")
  oldValue  String?  @map("old_value")
  newValue  String?  @map("new_value")
  createdAt DateTime @default(now()) @map("created_at")

  ticketId String @map("ticket_id")
  ticket   Ticket @relation(fields: [ticketId], references: [id])

  actorId String? @map("actor_id")
  actor   User?   @relation(fields: [actorId], references: [id])

  @@map("ticket_activities")
}
```

### Pembangkitan Ticket_Number

Ticket_Number (format `HD-XXXX`) harus unik dan aman terhadap concurrent requests. Strategi yang digunakan:

1. Gunakan PostgreSQL **sequence** untuk menjamin atomisitas:

```sql
CREATE SEQUENCE ticket_number_seq START 1001;
```

2. Di dalam transaksi Prisma, ambil nilai sequence dengan raw query:

```typescript
async createTicket(dto: CreateTicketDto, requesterId: string): Promise<Ticket> {
  return this.prisma.$transaction(async (tx) => {
    // Ambil nomor berikutnya dari sequence — atomic di PostgreSQL
    const result = await tx.$queryRaw<[{ nextval: bigint }]>`
      SELECT nextval('ticket_number_seq')
    `;
    const ticketNumber = `HD-${result[0].nextval.toString().padStart(4, '0')}`;

    const ticket = await tx.ticket.create({
      data: {
        ticketNumber,
        subject: dto.subject,
        description: dto.description,
        categoryId: dto.categoryId,
        priority: dto.priority ?? TicketPriority.MEDIUM,
        requesterId,
        status: TicketStatus.OPEN,
      },
    });

    await tx.ticketActivity.create({
      data: {
        ticketId: ticket.id,
        actorId: requesterId,
        action: 'CREATED',
        fieldName: null,
        newValue: JSON.stringify({ subject: ticket.subject, status: ticket.status }),
      },
    });

    return ticket;
  });
}
```

Pendekatan ini menjamin tidak ada dua tiket yang mendapat `ticket_number` yang sama, bahkan pada request concurrent.

### Transisi Status Tiket

```
OPEN ──────→ IN_PROGRESS
IN_PROGRESS → RESOLVED
RESOLVED ──→ CLOSED
IN_PROGRESS → OPEN        (reopen dari in progress)
RESOLVED ──→ IN_PROGRESS  (reopen dari resolved)
```

Transisi di luar daftar di atas ditolak dengan HTTP 422.

```typescript
const VALID_TRANSITIONS: Record<TicketStatus, TicketStatus[]> = {
  OPEN: [TicketStatus.IN_PROGRESS],
  IN_PROGRESS: [TicketStatus.RESOLVED, TicketStatus.OPEN],
  RESOLVED: [TicketStatus.CLOSED, TicketStatus.IN_PROGRESS],
  CLOSED: [],
};
```

### DTO Utama

```typescript
// Buat tiket
class CreateTicketDto {
  @IsString() @MinLength(5) @MaxLength(120) subject: string;
  @IsString() @MinLength(10) @MaxLength(5000) description: string;
  @IsUUID() categoryId: string;
  @IsOptional() @IsEnum(TicketPriority) priority?: TicketPriority;
}

// Update tiket
class UpdateTicketDto {
  @IsOptional() @IsEnum(TicketStatus) status?: TicketStatus;
  @IsOptional() @IsEnum(TicketPriority) priority?: TicketPriority;
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @IsUUID() @IsNullable() assigneeId?: string | null;
}

// Buat komentar
class CreateCommentDto {
  @IsString() @MinLength(1) @MaxLength(5000) body: string;
}
```

---

## Correctness Properties

_A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees._

### Property 1: Isolasi Tiket Employee

_Untuk setiap_ Employee dan setiap koleksi tiket yang ada di sistem, request `GET /tickets` oleh Employee tersebut tidak boleh pernah mengandung tiket yang dibuat oleh Employee lain.

**Validates: Requirements 2.2**

---

### Property 2: Penolakan PATCH oleh Employee

_Untuk setiap_ tiket yang ada dan setiap pengguna dengan role EMPLOYEE, request `PATCH /tickets/:id` selalu menghasilkan respons 403 tanpa perubahan data.

**Validates: Requirements 2.4**

---

### Property 3: Penolakan Mutasi User/Kategori oleh Non-Admin

_Untuk setiap_ pengguna dengan role EMPLOYEE atau IT_SUPPORT, setiap request mutasi (POST/PATCH) ke endpoint `/users` atau `/categories` selalu menghasilkan respons 403.

**Validates: Requirements 2.5**

---

### Property 4: Penolakan Akses Tiket Orang Lain oleh Employee

_Untuk setiap_ pasangan (employee, tiket) di mana employee bukan requester tiket tersebut, request `GET /tickets/:id` selalu menghasilkan respons 403 tanpa mengungkapkan keberadaan tiket.

**Validates: Requirements 2.6**

---

### Property 5: Validasi Subject Tiket

_Untuk setiap_ string subject yang panjangnya di luar rentang 5–120 karakter (termasuk string kosong), request pembuatan tiket selalu ditolak dengan 422 yang menyertakan pesan validasi untuk field `subject`.

**Validates: Requirements 3.2**

---

### Property 6: Validasi Description Tiket

_Untuk setiap_ string description yang panjangnya di luar rentang 10–5000 karakter, request pembuatan tiket selalu ditolak dengan 422 yang menyertakan pesan validasi untuk field `description`.

**Validates: Requirements 3.3**

---

### Property 7: Uniqueness Ticket_Number pada Pembuatan Concurrent

_Untuk setiap_ batch N tiket yang dibuat secara concurrent, semua Ticket_Number yang dihasilkan bersifat unik (tidak ada dua tiket dengan Ticket_Number yang sama).

**Validates: Requirements 3.5, 12.3**

---

### Property 8: Round-trip Pembuatan Tiket dan Activity_Log

_Untuk setiap_ tiket yang berhasil dibuat, Activity_Log tiket tersebut selalu mengandung tepat satu entri dengan action `CREATED` sebagai entri pertama.

**Validates: Requirements 3.6, 7.2**

---

### Property 9: Konsistensi Hasil Search dan Filter

_Untuk setiap_ kombinasi parameter `search`, `status`, `priority`, dan `category_id`, setiap tiket yang dikembalikan dalam response harus memenuhi semua kriteria yang dikirimkan secara bersamaan.

**Validates: Requirements 4.2, 4.3, 4.4**

---

### Property 10: Invariant Pagination

_Untuk setiap_ request dengan parameter `page` dan `limit` yang valid, jumlah tiket dalam response tidak pernah melebihi nilai `limit`, nilai `total` konsisten dengan jumlah aktual tiket yang sesuai filter, dan tidak ada tiket yang muncul di lebih dari satu halaman.

**Validates: Requirements 4.5**

---

### Property 11: Round-trip Update Tiket

_Untuk setiap_ perubahan valid pada field `status`, `priority`, `category_id`, atau `assignee_id` oleh IT_Support/Admin, nilai yang tersimpan di database harus sama dengan nilai yang dikirimkan, dan `updated_at` harus lebih baru dari nilai sebelumnya.

**Validates: Requirements 5.1**

---

### Property 12: Invariant resolved_at

_Untuk setiap_ tiket, jika status tiket adalah `RESOLVED` atau `CLOSED`, maka `resolved_at` tidak boleh null. Jika status adalah `OPEN` atau `IN_PROGRESS`, maka `resolved_at` harus null.

**Validates: Requirements 5.2, 5.3**

---

### Property 13: Penolakan Transisi Status Tidak Valid

_Untuk setiap_ pasangan `(old_status, new_status)` yang tidak terdapat dalam daftar transisi yang diizinkan, request PATCH yang mencoba transisi tersebut selalu ditolak dengan 422.

**Validates: Requirements 5.4**

---

### Property 14: Konsistensi Activity_Log dengan Perubahan Tiket

_Untuk setiap_ perubahan pada field `status`, `priority`, `category_id`, atau `assignee_id`, Activity_Log tiket tersebut harus mengandung entri baru yang mencatat nama field, nilai lama, dan nilai baru yang benar, dan entri ini selalu dibuat dalam transaksi yang sama dengan perubahan tiket.

**Validates: Requirements 5.5, 7.1**

---

### Property 15: Validasi Body Komentar

_Untuk setiap_ string body komentar yang kosong, hanya berisi whitespace, atau panjangnya lebih dari 5000 karakter, request POST komentar selalu ditolak dengan 422.

**Validates: Requirements 6.2**

---

### Property 16: Urutan Komentar Ascending

_Untuk setiap_ tiket dengan satu atau lebih komentar, response `GET /tickets/:id/comments` selalu mengembalikan komentar yang diurutkan secara ascending berdasarkan `created_at` (komentar terlama pertama).

**Validates: Requirements 6.4**

---

### Property 17: Konsistensi Metrik Dashboard dengan Data Aktual

_Untuk setiap_ state database yang valid, nilai metrik yang dikembalikan oleh `GET /dashboard/summary` harus sama persis dengan hasil menghitung tiket berdasarkan status, `resolved_at`, dan `created_at` secara langsung dari tabel `tickets`.

**Validates: Requirements 8.1, 8.2**

---

### Property 18: Penolakan Email Duplikat saat Buat Pengguna

_Untuk setiap_ email yang sudah terdaftar di sistem, request POST /users dengan email tersebut selalu ditolak dengan 409.

**Validates: Requirements 9.2**

---

### Property 19: Penolakan Nama Kategori Duplikat

_Untuk setiap_ nama kategori yang sudah terdaftar (aktif atau tidak aktif), request pembuatan atau pembaruan kategori dengan nama yang sama selalu ditolak dengan 409.

**Validates: Requirements 10.2, 10.3**

---

### Property 20: Penolakan Login dengan Kredensial Salah Tidak Mengungkapkan Detail

_Untuk setiap_ kombinasi email/password yang tidak valid (email tidak terdaftar, password salah, atau pengguna tidak aktif), respons login selalu 401 dengan pesan yang tidak membedakan antara email salah dan password salah.

**Validates: Requirements 1.2**

---

## Error Handling

### Format Respons Error

Semua error dikembalikan dalam format JSON yang konsisten:

```typescript
interface ErrorResponse {
  statusCode: number;
  error: string; // Kode error stabil: VALIDATION_ERROR, UNAUTHORIZED, FORBIDDEN, NOT_FOUND, CONFLICT, INTERNAL_ERROR
  message: string; // Pesan aman untuk pengguna (Bahasa Indonesia)
  details?: Record<string, string[]>; // Hanya untuk VALIDATION_ERROR: error per field
  timestamp: string;
  path: string;
}
```

Contoh response validasi:

```json
{
  "statusCode": 422,
  "error": "VALIDATION_ERROR",
  "message": "Input tidak valid.",
  "details": {
    "subject": ["Subject harus antara 5 dan 120 karakter."],
    "categoryId": ["Kategori tidak ditemukan atau tidak aktif."]
  },
  "timestamp": "2026-10-13T08:00:00.000Z",
  "path": "/api/v1/tickets"
}
```

### Pemetaan Error ke HTTP Status

| Skenario                           | HTTP Status | Error Code         |
| ---------------------------------- | ----------- | ------------------ |
| Validasi field gagal               | 422         | `VALIDATION_ERROR` |
| Session tidak valid / tidak ada    | 401         | `UNAUTHORIZED`     |
| Role tidak sesuai                  | 403         | `FORBIDDEN`        |
| Resource tidak ditemukan           | 404         | `NOT_FOUND`        |
| Konflik data (email/nama duplikat) | 409         | `CONFLICT`         |
| Error database / server            | 500         | `INTERNAL_ERROR`   |

### Prinsip Error Handling

1. **Pesan error tidak mengungkapkan detail infrastruktur** (stack trace, nama tabel, nama kolom internal).
2. **Error 401 untuk login** tidak mengungkapkan apakah email atau password yang salah.
3. **Error 403 untuk akses tiket** tidak mengungkapkan apakah tiket tersebut ada atau tidak.
4. **Error 500** mencatat detail lengkap di log server, tetapi respons ke client hanya berisi pesan generik.
5. **Validasi dilakukan dua lapis**: client-side (Zod) untuk UX cepat, server-side (class-validator) sebagai enforcement.

### Error Handling di Frontend

```typescript
// Contoh error boundary dengan TanStack Query
const { data, isLoading, isError, error } = useQuery({
  queryKey: ['tickets', ticketId],
  queryFn: () => fetchTicket(ticketId),
  retry: (failureCount, error) => {
    // Jangan retry untuk 401/403/404 — ini bukan error sementara
    if (error.statusCode === 401 || error.statusCode === 403 || error.statusCode === 404) {
      return false;
    }
    return failureCount < 3;
  },
});
```

State yang harus dihandle di setiap halaman:

- `isLoading` → skeleton/spinner
- `isError` → pesan error yang dapat dipahami pengguna
- Data kosong → empty state dengan CTA yang relevan
- Mutasi sedang berjalan → disable tombol submit
- Mutasi berhasil → toast sukses + invalidasi query

---

## Testing Strategy

### Pendekatan Pengujian

Sistem menggunakan pendekatan pengujian berlapis yang saling melengkapi:

1. **Unit tests** — Logika bisnis terisolasi (service, transformasi data, validasi DTO).
2. **Property-based tests** — Properti universal yang diverifikasi terhadap banyak input acak.
3. **Integration tests** — Endpoint API dengan database test.
4. **E2E tests** — Alur lengkap dari browser menggunakan Playwright.

### Property-Based Testing

Library yang digunakan: **[fast-check](https://github.com/dubzzz/fast-check)** (TypeScript).

Konfigurasi: minimal **100 iterasi** per property test.

Setiap property test diberi tag sesuai format:

```
Feature: lapor-ya-helpdesk, Property {nomor}: {nama property}
```

Contoh implementasi:

```typescript
import fc from 'fast-check';
import { describe, it, expect } from 'vitest';

// Property 5: Validasi Subject Tiket
// Feature: lapor-ya-helpdesk, Property 5: Validasi Subject Tiket
it('menolak subject di luar rentang 5-120 karakter', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.oneof(
        fc.string({ maxLength: 4 }), // terlalu pendek
        fc.string({ minLength: 121 }), // terlalu panjang
        fc.constant(''), // kosong
      ),
      async (invalidSubject) => {
        const response = await createTicketRequest({ subject: invalidSubject });
        expect(response.status).toBe(422);
        expect(response.body.error).toBe('VALIDATION_ERROR');
        expect(response.body.details).toHaveProperty('subject');
      },
    ),
    { numRuns: 100 },
  );
});

// Property 7: Uniqueness Ticket_Number pada Pembuatan Concurrent
// Feature: lapor-ya-helpdesk, Property 7: Uniqueness Ticket_Number pada Pembuatan Concurrent
it('tidak menghasilkan Ticket_Number duplikat pada pembuatan concurrent', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 5, max: 20 }), // jumlah request concurrent
      async (concurrentCount) => {
        const results = await Promise.all(
          Array.from({ length: concurrentCount }, () => createValidTicket()),
        );
        const ticketNumbers = results.map((r) => r.ticketNumber);
        const uniqueNumbers = new Set(ticketNumbers);
        expect(uniqueNumbers.size).toBe(concurrentCount);
      },
    ),
    { numRuns: 50 }, // dikurangi karena operasi DB mahal
  );
});
```

### Unit Tests (Vitest)

Fokus pada:

- Logika transisi status (`isValidTransition`)
- Perhitungan metrik dashboard (dengan data mock)
- Transformasi data Activity_Log (field label, format nilai)
- Validasi DTO dengan berbagai input edge case

```
src/
├── tickets/
│   ├── tickets.service.spec.ts
│   └── ticket-status.spec.ts
├── auth/
│   └── auth.service.spec.ts
├── dashboard/
│   └── dashboard.service.spec.ts
└── comments/
    └── comments.service.spec.ts
```

### Integration Tests

Menggunakan database PostgreSQL terpisah (test database) yang direset sebelum setiap test suite.

```typescript
// Contoh integration test
describe('POST /api/v1/tickets', () => {
  it('membuat tiket dengan Ticket_Number unik dan activity log CREATED', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/tickets')
      .set('Cookie', supportCookie)
      .send({
        subject: 'Printer tidak bisa print',
        description: 'Sudah dicoba restart belum bisa',
        categoryId: hardwareCategory.id,
      });

    expect(response.status).toBe(201);
    expect(response.body.ticketNumber).toMatch(/^HD-\d{4,}$/);
    expect(response.body.status).toBe('OPEN');

    const activities = await getTicketActivities(response.body.id);
    expect(activities[0].action).toBe('CREATED');
  });
});
```

### E2E Tests (Playwright)

Skenario alur utama yang harus lulus sebelum rilis:

1. Employee login → buat tiket → lihat di My Tickets → tambah komentar.
2. IT Support login → lihat di All Tickets → ambil assignment → ubah status → tambah komentar.
3. Employee melihat status baru tanpa bisa mengubah field teknisi.
4. IT Support ubah status ke Resolved → dashboard menampilkan perubahan metrik.
5. Admin buat pengguna baru → login sebagai pengguna baru.
6. Admin buat dan nonaktifkan kategori → kategori tidak muncul di form create ticket.
7. Employee mencoba akses tiket orang lain via URL → ditolak.
8. Login dengan kredensial salah → pesan error tidak mengungkapkan detail.

### Coverage Target

- Unit + integration: minimal **80% line coverage** pada service layer.
- Setiap property dalam dokumen ini memiliki minimal 1 property-based test.
- Semua 12 skenario E2E harus lulus.

### Perintah Test

```bash
# Unit + integration tests (single run, non-watch)
npx vitest --run

# E2E tests
npx playwright test

# Coverage
npx vitest --run --coverage
```

## Pengguna, popup, dan validasi (Requirement 16)

Menu Pengguna menggunakan satu daftar empat kolom dengan pencarian nama/email. Form edit menyatukan nama, email, peran, password baru opsional dan status aktif. API `PATCH /users/:id` mengakhiri sesi ketika akses/kredensial berubah; `DELETE /users/:id` menyimpan `deleted_at`, mempertahankan row identitas sejarah, menghapus sesi/keanggotaan grup dan melepaskan assignment aktif. Email asli dicatat pada audit, kemudian dibebaskan agar registrasi berikutnya memiliki ID baru. Penghapusan dan audit atomik; guard admin terakhir/akun sendiri berlaku di server.

Popup nonmodal memakai hook dismiss bersama untuk pointer di luar, Escape, serta Tab ke luar panel. Dialog form/preview dan konfirmasi menggunakan native `dialog` dengan backdrop, focus trap, focus restoration, dan penguncian scroll yang mendukung dialog bertumpuk. Konfirmasi keluar, kategori, grup, tutup tiket, konflik, serta navigasi draf memakai satu provider Promise; dismiss selalu menghasilkan pembatalan. Browser tetap mengelola peringatan reload/menutup tab.

DTO menolak field edit null untuk profil/kategori/grup. Validasi client menjelaskan panjang nama/password, email, anggota grup, waktu pengingat dan referensi kosong. Filter error API mempertahankan pesan domain dan field-specific details. UI membedakan respons server, timeout dan koneksi; tidak menampilkan stack atau data internal. Verifikasi berulang tersedia melalui `npm run test:users`, selain suite regresi pada README.

## Tampilan Semua Tiket (Requirement 17)

Pilihan URL `view=list|kanban|timeline|stepper` menggunakan query tiket yang sama. Parameter UI `view`, `selected`, dan `preview` dihapus sebelum request API. Filter/pencarian dipertahankan ketika view berganti; reset tetap mempertahankan view. Daftar memakai limit 20, view lain limit 100 dengan footer navigasi dan count halaman. Tidak mengambil seluruh workspace tanpa batas atau menyatakan count kolom sebagai total global.

Kanban mengelompokkan status yang sudah tersedia dan memakai PATCH `{status,version}`. HTML drag desktop dan select native keyboard/mobile menuju handler yang sama; transisi, izin, activity, notifikasi dan read-state tetap di backend. Mutasi dikunci sampai selesai/refetch; close memakai provider konfirmasi. Konflik mempertahankan data server terbaru dan memberi pesan pemulihan.

Timeline menghitung interval dari createdAt sampai resolvedAt/closedAt atau waktu observasi untuk tiket aktif. End yang hilang hanya menampilkan penanda awal dengan label belum tercatat. Range dan bar tidak menciptakan SLA, deadline atau dependensi rencana. Unit test memeriksa rentang kosong/pendek, batas bar, long-lived tickets, timestamp final dan reopen.

Detail/Alur memuat satu detail dan activity untuk tiket yang dipilih dari halaman yang diperbolehkan. Diagram tahap menggambarkan posisi sekarang; daftar event kronologis mempertahankan status yang dikunjungi ulang. View ini merupakan ringkasan tanpa menandai unread; navigasi Buka Detail membawa `from` dengan view/filter/selected agar breadcrumb mengembalikan konteks.
