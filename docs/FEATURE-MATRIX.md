# Lapor YA! · Feature Matrix

Baseline 18 November 2026. **Lulus** berarti ada bukti terbaru untuk skenario yang disebut. **Parsial** berarti fitur ada tetapi suite, cakupan, atau keputusan produk masih terbuka. **Belum diverifikasi** berarti source saja atau bukti lama. **Di luar scope** mengikuti PRD MVP dan keputusan rilis yang sudah dicatat.

## Semua route aplikasi

Role: E = Employee, S = IT Support, A = Admin. Pengguna tanpa sesi diarahkan dari route terproteksi ke login. Notifikasi, preview, dan mode tiket adalah state dari route yang ada.

| Route atau state | Role | Halaman atau komponen | Bukti / status |
| --- | --- | --- | --- |
| `/login` | Publik | LoginPage | Lulus login valid/salah, form, redirect, dan logout dalam E2E serta integration. |
| `/` | E/S/A | Home dalam Shell | Redirect per role ke Tiket Saya atau Ringkasan. Tidak memiliki layar tersendiri. |
| `/dashboard` | S/A | DashboardPage | Lulus metrik berubah setelah penyelesaian, navigasi ke tiket, dan proteksi Employee. |
| `/my-tickets` | E/S/A | TicketsPage (`own`) | Lulus alur daftar pribadi, paging, filter, dan akses. Lihat catatan peserta. |
| `/tickets` | S/A | TicketsPage, TicketTable | Lulus pencarian, filter, urutan, pagination, dan preferensi filter. |
| `/tickets?view=kanban` | S/A | KanbanTickets | Lulus pindah status, keyboard, dan paging. |
| `/tickets?view=timeline` | S/A | TimelineTickets | Lulus render, navigasi, dan gulir di dalam tampilan. |
| `/tickets?view=stepper` | S/A | StepperTickets | Lulus alur berurutan dan perubahan status yang diizinkan. |
| `?preview=:id` pada Ringkasan, Tiket Saya, Semua Tiket, dan Aktivitas | A/S atau E/S/A sesuai halaman | TicketPreview | Lulus preview, izin, dan preservasi konteks daftar. Membuka preview tidak otomatis menandai dibaca. |
| `/tickets/new` | E/S/A | NewTicketPage | Lulus buat, validasi, draf/retry, Batal, dan media pada skenario yang dijalankan. |
| `/tickets/:id` | S/A; E jika requester atau peserta | TicketDetailPage | Lulus detail, komentar, riwayat, perubahan versi, dan penolakan tanpa izin. |
| `/reminders` | E/S/A | RemindersPage | Parsial. CRUD/read state via API dan interaksi awal browser lulus. Pemeriksaan kontras browser berhenti pada tab Selesai. |
| `/tasks` | E/S/A, privat per akun | TasksPage | Lulus unit Tasks dan ada bukti render desktop/mobile. Timer setelah reload pernah dicek pada iterasi sebelumnya; rangkaian regresi browser persisten belum ada. |
| `/activity` | S/A | ActivityPage | Lulus navigasi dan pencatatan aktivitas. Feed inti terbatas pada 50 event terbaru. |
| `/reports` | S/A | ReportsPage | Lulus perhitungan API, data historis, akses, serta CSV English dan penyegaran metrik setelah penyelesaian tiket di browser. |
| `/team` | S/A | TeamPage | Lulus navigasi support. Admin bisa membuka URL; navigasinya memakai menu Pengguna. |
| `/admin/users` | A | UsersPage | Lulus 21 pemeriksaan CRUD, izin, konfirmasi, dan feedback. |
| `/admin/categories` | A | CategoriesPage | Lulus create, edit, aktif/nonaktif, dan pengaruhnya pada form. |
| `/admin/groups` | A | GroupsPage | Parsial. Manajemen grup dan konsistensi edit bersamaan punya bukti. Suite UI menandai kontras tombol pada viewport 1024. |
| `/settings` | E/S/A | SettingsPage | Bahasa & informasi akun untuk role terautentikasi; baca konfigurasi SLA untuk S/A dan ubah untuk A. API persistensi SLA lulus. Bahasa disimpan di browser. |
| Inbox di toolbar | E/S/A | NotificationButton | Lulus mention dan batas akses/paging di suite terkait. Pengiriman in-app memakai polling. |
| `*` | E/S/A | Empty dalam Shell | Halaman tak ditemukan tersedia. Lihat hasil screenshot untuk bukti render. |

Sumber route: `apps/frontend/src/App.tsx:35–128`; menu dan gating: `apps/frontend/src/components/shell.tsx:31–92`. Endpoint non-SPA seperti `/api/v1/health` serta Swagger lingkungan dev/uji dicatat di [audit arsitektur](AUDIT.md). Katalog layar di [baseline visual](phase-0-baseline/README.md).

## Perilaku lintas halaman

| Kapabilitas | Status | Bukti atau batas |
| --- | --- | --- |
| Sesi cookie; invalidasi logout, akun nonaktif dan perubahan role; CSRF | Lulus | Integration, E2E, CRUD. Pengaturan HTTPS target tetap menjadi gate rilis. |
| Pembatasan login | Lulus | 10 per IP dalam 15 menit, diuji oleh integration. Rate limit umum masih menjadi gap. |
| Hak akses, assignment, status dan konflik write | Lulus | Integration + audit-regression; PRD awal hanya mengenal kepemilikan, implementasi terbaru menambah peserta mention. |
| Kutipan + gambar awal/balasan, retry, penyimpanan privat | Lulus | Suite komentar 21/21 dan audit-regression. Scope format PNG/JPEG/WebP, maksimal 10 gambar, masing-masing 5 MiB. |
| Notifikasi mention pengguna/grup, read/unread, dan tautan tiket | Lulus | Audit-regression, suite komentar, dan bagian awal follow-up. Aturan pemberian/pencabutan akses peserta perlu keputusan produk. |
| Pengingat tiket | Parsial | Semantik API tervalidasi, bagian akhir suite follow-up gagal pada pemeriksaan kontras. |
| Timer, durasi aktual, CSV, pengingat Tasks | Parsial | Ada implementasi dan unit. Gate CI/browser belum mencakup semua alur Tasks sebagai skenario persisten. |
| Ringkasan, laporan CSV, SLA historis | Lulus untuk API, browser sesuai suite | Audit-regression memeriksa persistensi SLA, pembatasan role, periode WIB, penerapan riwayat respons dan resolusi. Eskalasi otomatis belum dibangun. |
| ID/EN dan aksesibilitas | Parsial | Pemeriksaan browser mencakup alur utama. Kontras suite tertentu dan uji screen reader lintas browser masih terbuka. |
| Upgrade data, restore media dan database | Parsial | Fresh setup/restart lulus integration. Upgrade data lama mencapai assertion akhir yang gagal. Bukti Docker/restore lama bersifat historis. |
| Pendaftaran mandiri dan reset kata sandi mandiri | Di luar scope | Admin provisioning serta pengelolaan akun tersedia. |
| Catatan internal privat, email/push, assignment rules, eskalasi SLA | Di luar scope MVP; belum dibangun | Ada di rencana pasca-MVP atau berbeda dari fitur in-app yang dirilis. Putuskan scope secara eksplisit sebelum menjadikannya gate. |
| Knowledge base, aset, email-to-ticket, Zabbix, tenant bersama, aplikasi native, billing otomatis | Di luar scope | Rencana PRD pasca-MVP atau belum disetujui; roadmap ini berasumsi satu deployment per organisasi. |

Rujukan produk: [PRD](PRD.md) dan [produk](../PRODUCT.md). Item berlabel lulus berlaku pada skenario yang benar-benar dijalankan, bukan sertifikasi kesiapan produksi.
