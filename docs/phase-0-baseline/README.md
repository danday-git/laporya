# Baseline visual Lapor YA!

50 screenshot halaman dan state aplikasi di Chrome 157. Ukuran desktop 1440 × 1000, mobile 390 × 844, dan tablet 1024 × 850. Semua memakai database PostgreSQL 14 sementara, data fiktif, bahasa default Indonesia, dan tampilan aplikasi saat audit. Screenshot diambil satu halaman penuh. Area gulir internal seperti Timeline dapat menampilkan kolom tambahan saat digeser.

| Layar | Role yang direkam | Desktop | Mobile |
| --- | --- | --- | --- |
| Masuk | Publik | [Desktop](desktop-login.png) | [Mobile](mobile-login.png) |
| Ringkasan | Admin | [Desktop](desktop-dashboard.png) | [Mobile](mobile-dashboard.png) |
| Semua Tiket | Admin | [Desktop](desktop-all-tickets.png) | [Mobile](mobile-all-tickets.png) |
| Kanban | Admin | [Desktop](desktop-kanban.png) | [Mobile](mobile-kanban.png) |
| Timeline | Admin | [Desktop](desktop-timeline.png) | [Mobile](mobile-timeline.png) |
| Detail / Alur | Admin | [Desktop](desktop-stepper.png) | [Mobile](mobile-stepper.png) |
| Preview tiket | Admin | [Desktop](desktop-ticket-preview.png) | [Mobile](mobile-ticket-preview.png) |
| Detail tiket | Admin | [Desktop](desktop-ticket-detail.png) | [Mobile](mobile-ticket-detail.png) |
| Aktivitas | Admin | [Desktop](desktop-activity.png) | [Mobile](mobile-activity.png) |
| Tasks | Admin | [Desktop](desktop-tasks.png) | [Mobile](mobile-tasks.png) |
| Laporan | Admin | [Desktop](desktop-reports.png) | [Mobile](mobile-reports.png) |
| Pengguna | Admin | [Desktop](desktop-users.png) | [Mobile](mobile-users.png) |
| Kategori | Admin | [Desktop](desktop-categories.png) | [Mobile](mobile-categories.png) |
| Grup Divisi | Admin | [Desktop](desktop-groups.png) | [Mobile](mobile-groups.png) |
| Pengaturan dan SLA | Admin | [Desktop](desktop-settings-admin.png) | [Mobile](mobile-settings-admin.png) |
| Halaman tidak ditemukan | Admin | [Desktop](desktop-not-found.png) | [Mobile](mobile-not-found.png) |
| Inbox notifikasi | Admin | [Desktop](desktop-notifications.png) | [Mobile](mobile-notifications.png) |
| Tim Support | IT Support | [Desktop](desktop-team.png) | [Mobile](mobile-team.png) |
| Tiket Saya | Employee | [Desktop](desktop-my-tickets.png) | [Mobile](mobile-my-tickets.png) |
| Buat Tiket | Employee | [Desktop](desktop-create-ticket.png) | [Mobile](mobile-create-ticket.png) |
| Pengingat aktif | Employee | [Desktop](desktop-reminders.png) | [Mobile](mobile-reminders.png) |
| Pengingat selesai | Employee | [Desktop](desktop-reminders-completed.png) | [Mobile](mobile-reminders-completed.png) |
| Pengaturan akun | Employee | [Desktop](desktop-settings-employee.png) | [Mobile](mobile-settings-employee.png) |
| Detail tiket pelapor | Employee | [Desktop](desktop-employee-ticket-detail.png) | [Mobile](mobile-employee-ticket-detail.png) |

Referensi tablet untuk temuan kontras: [Grup Divisi](tablet-groups.png) dan [Pengingat selesai](tablet-reminders-completed.png). Route `/` mengalihkan ke Ringkasan atau Tiket Saya sehingga tidak punya screenshot terpisah. Endpoint REST dan Swagger dev tidak termasuk UI produk.

[Manifest capture](manifest.json) memuat route, role, viewport, heading, pengukuran overflow dokumen, serta hasil probe yang dijalankan. Lihat [audit](../AUDIT.md) untuk hasil suite dan batas verifikasi.
