# Roadmap penyelesaian audit Lapor YA!

Tanggal mulai: 6 November 2026, Asia/Jakarta. Panduan: Ponytail full; gunakan pola existing dan perubahan terkecil yang menyelesaikan setiap pekerjaan beserta regresinya.

Baseline temuan: laporan audit 6 November 2026 yang disampaikan pada percakapan project. ID A01–A20 dipertahankan agar dapat ditelusuri. Dokumen audit adalah snapshot historis; status pekerjaan terkini dicatat di sini.

## Aturan status dan batas perubahan

- `Pending`: belum dikerjakan; `In Progress`: implementasi atau verifikasi belum lengkap; `Completed`: kriteria selesai dan pengujian relevan lulus; `Blocked`: ada hambatan yang dijelaskan.
- Checklist hanya dicentang setelah hasil aktual tersedia. Menyelesaikan satu subtask tidak otomatis menyelesaikan seluruh ID audit atau requirement produk.
- Pengujian data memakai database/direktori sementara, tidak memigrasikan atau menghapus database kerja pengguna.
- Arsitektur, permission, workflow, dan kontrak existing dipertahankan kecuali bagian spesifik yang dibutuhkan untuk memperbaiki temuan. Perubahan schema harus additive/kompatibel dengan data lama.
- Tidak menambah framework/dependency baru tanpa kebutuhan nyata. Publish/deployment/push memerlukan tujuan dan konfigurasi yang jelas; persiapan serta verifikasi lokal tetap dilanjutkan.
- Perkiraan kompleksitas: S = lokal; M = beberapa lapisan; L = perubahan model/kebijakan atau lintas lingkungan. Tidak menyatakan estimasi waktu sebagai janji.

## Kelompok pekerjaan, dependency, dan kriteria selesai

| Urutan | Kelompok | Temuan/prioritas | Dependency | Kriteria selesai | Status |
|---|---|---|---|---|---|
| 1 | Pulihkan startup | A01 P0; bagian startup A08 P1 | Tidak ada | Susunan modul asli dapat dibuat; backend hasil build hidup, health dan route settings/reports merespons; unit/integration regresi lulus | Completed — 6 November 2026 |
| 2 | Keamanan dan integritas input/data | A03/A04/A07 P1; A10/A11 P2 sebagai pendukung | 1 untuk verifikasi API | Izin reminder/notifikasi mengikuti tiket setelah downgrade; dependency ditriase/update; retry create tidak menduplikasi; null/tanggal/error dan privacy response teruji | Completed — gate lokal |
| 3 | Pengaturan dan laporan yang dapat dipercaya | A02/A05/A06 P1; A13/A14/A15 P2 | 1; bagian input/akses dari 2 | SLA dapat disimpan/reload, definisi persentase jelas, riwayat respons stabil, zona waktu/cache konsisten, draf aman; fixture API/CSV/browser cocok | Completed — gate lokal |
| 4 | Gate pengujian, recovery, dan rilis | Sisa A08/A09 P1; A19 P2 | 2–3 sebelum release gate akhir | CI dan coverage scope aktual; harness membersihkan kegagalan; restore DB+gambar terbukti; dokumentasi, image, HTTPS/session dan release checklist sesuai bukti | Completed — gate lokal |
| 5 | Usability dan kapasitas | A12/A16/A17/A18 P2 | 2–3 untuk API stabil; diulang dalam gate 4 sebelum rilis | Bahasa sesuai scope, inbox dapat ditelusuri, batas thread/storage/upload sesuai pengukuran, role-aware UI/fallback storage, keyboard/mobile terverifikasi | Completed — gate lokal |
| 6 | Optimasi terukur | A20 P3 | Baseline stabil dari 1–5 | Bundle dibandingkan sebelum/sesudah dan cold-load hasil build diukur; scaffold tidak terpakai dirapikan dengan regresi tanpa migrasi framework | Completed — gate lokal |

Kelompok 4 mulai menyiapkan gate setelah 2–3, lalu memverifikasi kembali hasil kelompok 5–6 sebelum rilis. Pekerjaan P1 tetap didahulukan; P2 pendukung dikerjakan bersama bug P1 terkait agar tidak mengulang perubahan kontrak/test.

## Ledger seluruh temuan audit

| ID | Pekerjaan | Prioritas | Kompleksitas | Status | Bukti/ketergantungan |
|---|---|---|---|---|---|
| A01 | Sambungkan module provider laporan/pengaturan | P0 | S | Completed | AppModule red/green; boot HTTP, unit/integration final lulus |
| A02 | Kontrak GET→draft→PUT SLA | P1 | S | Completed | API round-trip SLA dan browser save/reload lulus |
| A03 | Scope akses ulang reminder/notifikasi | P1 | M | Completed | Scope bersama; test downgrade metadata/count/mutasi lulus |
| A04 | Triase dan update dependency | P1 | M | Completed | Runtime backend/frontend 0 advisory; 3 low dev-only ditriase; clean install Docker lulus |
| A05 | Denominator/label pencapaian SLA | P1 | M | Completed | Fixture responded 1 + overdue 1 memberi 50%; unknown/waiting eksplisit |
| A06 | Fakta respons historis yang stabil | P1 | M–L | Completed | Snapshot role baru; legacy null aman; perubahan role tidak mengubah metrik |
| A07 | Idempotency pembuatan tiket | P1 | M | Completed | API paralel/replay + browser respons hilang/reload/retry satu tiket |
| A08 | Startup regression, CI, coverage aktual | P1 | M | Completed | 155 unit, 97,16% coverage bisnis; CI tersedia dan langkah lokal lulus; hosted belum dijalankan |
| A09 | Backup/restore database dan gambar | P1 | M | Completed | Docker restore DB+media ke volume baru; hash/count/session/sequence cocok |
| A10 | Null, tanggal kalender, error nested | P2 | M | Completed | 7 unit validasi tambahan; API null/tanggal/nested 422 lulus |
| A11 | Respons tidak terlihat/tidak ada yang konsisten | P2 | S | Completed | API hidden/missing 404 identik; role mutation tetap 403; browser lulus |
| A12 | Bahasa dari Pengaturan sesuai scope | P2 | M–L | Completed | Dictionary ID/EN; browser nav/form/CSV/locale dan preservasi user content lulus |
| A13 | Zona tanggal operasional konsisten | P2 | M | Completed | Filter/report WIB; raw SQL UTC eksplisit; dashboard tetap UTC sesuai requirement |
| A14 | Invalidation cache reports | P2 | S | Completed | Browser resolve tiket memperbarui report cache tanpa reload |
| A15 | Proteksi draft SLA | P2 | S–M | Completed | Browser stale refetch, navigation guard, save/reload lulus |
| A16 | Penelusuran notifikasi lebih dari 30 item | P2 | M | Completed | API 30/cursor/ownership; browser muat 60 item lulus |
| A17 | Kapasitas conversation/storage/upload | P2 | M | Completed | API conversation 50/cursor; limit 2 upload/cancel/retry; batch storage unit lulus |
| A18 | Role-aware UI, storage fallback, QA/a11y | P2 | M | Completed | Browser storage denied dan Employee UI; 17 QA UI, 75 E2E, 17 view lulus |
| A19 | Cleanup harness, bukti, checklist dan handover Git | P2 | S–M | Completed | Cleanup failure/secret review/docs selesai; initial commit lokal 0e4fae9 pada codex/audit-completion |
| A20 | Bundle eager dan scaffold tidak terpakai | P3 | S–M | Completed | Main 573,12→434,26 kB; lazy route terukur pada cold built frontend; scaffold tak dipakai dihapus |

## Kelompok 1 — rencana implementasi sebelum perubahan produk

Scope: `apps/backend/src/reports/reports.module.ts`, test baru `apps/backend/src/app.spec.ts`, smoke assertions pada `scripts/integration.mjs`, serta dokumentasi/checklist. Callers terhubung: AppModule → ReportsModule → ReportsService → WorkspaceSettingsService; WorkspaceSettingsModule sudah mengekspor service tersebut. Tidak diperlukan perubahan AppModule, DTO, UI, migration, dependency, atau fixture produk.

Langkah:

- [x] Tambah test kompilasi AppModule asli menggunakan TestingModule; test gagal dengan error provider sebelum perbaikan. Tidak memanggil lifecycle koneksi database pada unit test.
- [x] Import WorkspaceSettingsModule pada ReportsModule; tidak menduplikasi provider atau menjadikan module global.
- [x] Tambah pemeriksaan HTTP health dan smoke route settings/reports pada integration existing.
- [x] Jalankan build, lint tanpa auto-fix, typecheck, unit dan integration dengan PostgreSQL terisolasi; pemeriksaan lulus.
- [x] Catat file/hasil aktual, perbarui checklist, tandai A01 Completed setelah seluruh pemeriksaan kelompok 1 lulus.

Risiko: tes DI tidak menggantikan startup HTTP; integration real database tetap wajib. Kelulusan GET settings/reports tidak menyatakan PUT SLA, akurasi metrik, atau seluruh UI sudah benar—A02/A05/A06 tetap pending.

## Log verifikasi

### Kelompok 1 — 6 November 2026

| Pemeriksaan | Hasil | Bukti/batas |
|---|---|---|
| Test baru sebelum fix | FAIL seperti yang diharapkan | `vitest run src/app.spec.ts`: dependency WorkspaceSettingsService tidak tersedia dalam ReportsModule |
| Build backend/frontend | PASS | `npm run build`; frontend menjalankan `tsc -b` |
| Lint backend tanpa fix | PASS | `eslint 'src/**/*.ts' --no-fix` |
| Lint frontend | PASS | `npm run lint --prefix apps/frontend` |
| TypeScript backend termasuk tests | PASS | `tsc -p tsconfig.json --noEmit --incremental false --pretty false`, dijalankan setelah build |
| Unit | 146/146 PASS, 12 file | `test-results/unit-startup-stage1-report.json`; termasuk tes susunan modul asli, tanpa koneksi DB |
| Integration | 31/31 PASS | `test-results/integration-startup-stage1-report.json`; dua check baru health/route dan 29 check existing |
| HTTP route smoke | PASS | Health unauthenticated 200; GET settings SLA dan report mingguan admin 200 pada `/api/v1` |
| Dataset/performa lokal | PASS untuk ambang suite existing | 10.000 tiket / 1.000 pengguna: daftar 14 ms, dashboard 16 ms, detail 4 ms; bukan load test pengguna serentak |
| Migrasi/startup/restart | PASS pada DB sementara | Harness menerapkan 8 migrasi, menyalakan backend, dan menguji session/tiket/komentar setelah restart |

File implementasi: `apps/backend/src/reports/reports.module.ts`, `apps/backend/src/app.spec.ts`, `scripts/integration.mjs`. Dokumentasi/checklist: dokumen ini, `.kiro/specs/lapor-ya-helpdesk/tasks.md`, `docs/verification.md`, dan `README.md`.

Peringatan existing: bundle JS 573,12 kB (gzip 175,18 kB), ditangani A20. Pesan ERROR pada unit negative tests filter/storage sengaja dipicu dan tidak membuat test gagal. Tidak ada schema, migration, dependency, frontend, atau database kerja yang diubah.

Status setelah kelompok 1: **A01 Completed; A08 In Progress; 18 ID lainnya Pending**. Tes browser, CI, coverage baru, Docker runtime dan production deployment belum dijalankan pada kelompok ini. A02/A03 dan temuan lain tetap terbuka meskipun smoke GET lulus.

Ringkasan mesin: `test-results/startup-stage1-summary.json`. Database test sudah tidak tersisa; cluster PostgreSQL sementara dihentikan dan dihapus setelah pemeriksaan.

Rujukan teknis yang diperiksa sebelum implementasi: [NestJS 11 module encapsulation/imports/exports](https://github.com/nestjs/docs.nestjs.com/blob/11.0.0/content/modules.md), diambil melalui Context7. Modul pemakai mengimpor modul penyedia; provider tidak didaftarkan ulang.

## Kelompok 2–6 — rencana dan implementasi bertahap

Perubahan mengikuti dependency roadmap: akses dan integritas → SLA/laporan → usability/kapasitas → optimasi → gate rilis. Tidak ada migrasi framework atau perluasan fitur helpdesk di luar temuan.

- **Akses/input/retry:** satukan scope akses tiket pada notifikasi/pengingat; respons tiket tersembunyi 404; validasi null/tanggal/nested; simpan UUID retry dan fingerprint pada tiket dengan unique requester/key. Callers yang diperbarui: DTO, service, Prisma, create form/draft, fixture dan assertion permission.
- **SLA/laporan:** batasi payload target, simpan role penulis saat komentar dibuat, masukkan respons terlambat dalam denominator, tampilkan histori yang tidak diketahui, selaraskan filter/laporan ke WIB. Dashboard tetap ISO week UTC sesuai Requirement 8.1. Lindungi draft dan invalidasi cache reports melalui helper mutasi existing.
- **Usability/kapasitas:** bahasa Indonesia/English memakai dictionary lokal; konten pengguna tetap asli. Gunakan cursor untuk notifikasi (30) dan conversation (50), batasi upload multipart dua request per proses, serta batch rekonsiliasi file. Perbaiki link menurut role, label aksesibel dan fallback storage browser.
- **Optimasi:** route lazy-load, pindahkan kontrol pengingat kecil dari modul halaman, hapus scaffold/dependency yang tidak diimpor; pertahankan CSS aplikasi dan Tailwind tersedia.
- **Gate:** CI mengeksekusi script existing dan regresi baru; c8 mencakup seluruh module/service bisnis. Uji kegagalan startup, clean install Docker, HTTPS/session, restart, serta restore DB+media ke volume baru. Dokumentasi dan checklist diperbarui hanya setelah pengujian lulus.

Migrasi additive: `20261106000000_ticket_idempotency` dan `20261106000001_comment_role_snapshot`. Tidak ada backfill role lama yang menebak sejarah, penghapusan attachment existing, atau perubahan database kerja pengguna selama verifikasi.

## Hasil akhir kelompok 2–6

Implementasi sudah ada di source, dengan perubahan minimum pada callers/DTO/model/migration/fixture/query/UI. Hasil aktual: 155 unit pada 14 file; 31 integration; 13 regresi audit API; 21 media; 10 follow-up; 21 CRUD; 75 E2E; 17 view; 17 QA UI; 13 browser penyelesaian; 1 cleanup; 2 upgrade migration; dan 5 Docker/HTTPS/recovery lulus. Lint/typecheck/build lulus. Coverage service/module bisnis 97,16% lines dan 88,83% branches. Detail, perintah dan batas bukti: [verification.md](verification.md).

Bukan blocker source: role komentar lama tetap unknown, tiga advisory low tooling development ditriase, storage lokal per host, dan pengujian browser lintas platform/manual screen reader belum tersedia. GitHub Actions hosted dan domain production belum diverifikasi; keduanya tetap unchecked pada [release checklist](release-checklist.md). Database kerja belum dimigrasikan—backup kedua store dan terapkan dua migration additive saat upgrade tujuan.

Penyesuaian assertions: akses tiket tersembunyi kini 404; sidebar `Pengaturan` menggantikan label lama `Pengaturan Akun`; filter compact memakai button/popover menggantikan selector summary lama. Assertion izin, mutation, persistensi, konflik, keyboard dan kontras tetap dijalankan; tidak menonaktifkan test yang gagal.

### Penutupan handover

**20/20 ID audit A01–A20 Completed untuk implementasi dan gate lokal.** Initial commit terpilih `0e4fae9` dibuat sesudah QA dan secret review pada branch `codex/audit-completion`. Commit menyimpan source, lockfile, migration, test, docs dan aset yang diperlukan; env privat, generated output, backup, media kerja dan execution history editor di-ignore. Tidak ada remote atau push.

Jumlah ini adalah penyelesaian ledger audit, **bukan persentase kesiapan deployment production**. Domain/server/secret tujuan, migration database kerja dan hosted CI tetap langkah rilis eksternal yang belum dijalankan. Ringkasan mesin beserta manifest perubahan terhadap snapshot audit: [verification-summary.json](verification-summary.json).
