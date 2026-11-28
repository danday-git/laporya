# Lapor YA! · Production Roadmap

Roadmap ini mengikuti scope produksi yang diajukan. Phase 0 mengunci catatan awal. Pengembangan fitur, migrasi tooling, dan deployment punya gate tersendiri. Temuan dirujuk dengan ID di [Technical Debt](TECHNICAL-DEBT.md).

| Fase | Status 18 November 2026 | Keluaran dan syarat lanjut |
| --- | --- | --- |
| **0 · Baseline & codebase audit** | Selesai | [Audit](AUDIT.md), [matriks fitur](FEATURE-MATRIX.md), [technical debt](TECHNICAL-DEBT.md), dan 50 screenshot baseline. |
| **1 · Design system & visual identity** | Selesai | [Sistem desain](DESIGN-SYSTEM.md), [token](DESIGN-TOKENS.md), inventaris komponen, dan acuan visual. |
| **2 · UI/UX refinement** | Selesai lokal | Token dan state dipakai lintas modul. Login, tabel/timeline, Kanban, percakapan, formulir Tasks, dan dialog berbagi memiliki perubahan yang dapat dibandingkan dengan baseline. [Bukti visual](release-evidence/README.md). |
| **3 · Functional & regression testing** | Gate lokal lulus | Tambah uji upgrade pra-Tasks, suite Tasks di CI, serta skenario akses mention dan pencabutan. Hasil kandidat dicatat di [release checklist](release-checklist.md). |
| **4 · Security & performance hardening** | Gate lokal lulus | Konfirmasi berbagi dan pencabutan oleh Admin, directory lebih terbatas, rate limiter umum, log error tanpa query string, header keamanan, dan readiness media. Fan-out notifikasi memakai bulk write. Risiko kapasitas dan operasi pada target dicatat di checklist. |
| **5 · Release preparation** | Staging lokal lulus; publik menunggu target | [Panduan deployment dan rollback](production-deployment.md) dan [release checklist](release-checklist.md). Staging eksternal dan CI hosted membutuhkan repo/server/domain tujuan. |

## Urutan implementasi setelah baseline

1. Tetapkan sistem desain. Pakai login, daftar tiket, dan satu dialog sebagai contoh utama. Kelompokkan state dan token sebelum menerapkannya ke seluruh aplikasi.
2. Poles login/sesi, shell, dashboard, Tiket Saya, dan Semua Tiket. Pastikan rute, query filter, paging, dan redirect tetap sesuai role.
3. Poles Kanban, Timeline, Stepper, form Buat Tiket, preview dan detail. Selesaikan keputusan berbagi tiket sebelum mendesain ulang mention, komentar, dan inbox.
4. Poles pengingat, Tasks/timer, laporan/SLA dan preferensi. Kunci makna periode, durasi, dan CSV dengan fixture yang dapat dibandingkan.
5. Poles user, kategori, grup divisi, tim, aktivitas dan pengaturan. Pertahankan konfirmasi aksi berdampak dan izin server.
6. Jalankan regression, hardening, lalu validasi staging. Tempatkan pembaruan major framework/dependency pada perubahan terpisah dengan gate sendiri agar bukti baseline tetap dapat ditelusuri.

## Syarat GO

- Semua gate CI pada commit kandidat hijau, termasuk upgrade data dan pengujian browser; kegagalan sementara punya diagnosis dan hasil rerun.
- Keputusan berbagi tiket dan scope directory disepakati. Izin setiap role diuji di API, termasuk gambar, tautan, dan pencabutan akses.
- Artefak dibangun ulang dari lockfile bersih dan advisori diberi keputusan berdasarkan jalur runtime serta build.
- Staging memakai env terpisah, HTTPS, demo/seeding yang sesuai, volume media privat, dan database target. Smoke login, tiket, upload, Tasks, dan laporan lulus.
- Backup database dan media dipulihkan bersama ke lingkungan baru; owner dan prosedur rollback tersedia. Rujuk [runbook recovery](recovery.md) dan [release checklist](release-checklist.md).

[Audit baseline](AUDIT.md) mempertahankan kondisi sebelum perubahan fase lanjutan. Database kerja tidak digunakan untuk verifikasi kandidat.
