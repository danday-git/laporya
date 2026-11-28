# Verifikasi build Lapor YA!

## Kelanjutan operasional lokal — 6 November 2026

Database yang sebelumnya tercantum pada `.env.local` tidak berjalan. Volume Docker Lapor YA! lama ditemukan dalam keadaan berhenti, kemudian disalin read-only ke volume development baru. Backup database dan env sebelum perubahan tersedia privat pada `backups/local-upgrade-2026-11-06T15-44-51-087Z/`. Sumber lama tetap utuh; database proyek lain pada port 5432 tidak disentuh.

Pada salinan port 55432, **2→10 migrasi berhasil**, dengan tiga tiket dan tiga komentar existing tetap tersedia. Seed bawaan menambahkan akun demo tanpa mengganti akun lama. Frontend 5173/API 3000 berjalan; health, login admin demo, auth/me, daftar tiket, SLA settings dan laporan melalui proxy frontend semuanya **HTTP 200**. Halaman login benar-benar dibuka di browser. Detail restart/login/storage: [release checklist](release-checklist.md). Tidak ada perubahan source aplikasi pada langkah ini, sehingga suite regresi sebelumnya tidak diklaim dijalankan ulang.

Remote Git masih kosong. Tidak ditemukan repository Lapor YA! pada akun GitHub yang terhubung. Push, hosted CI, domain/server dan migrasi database production menunggu tujuan yang diberikan pengguna. Status tersebut tetap belum selesai.

## Status terkini — penyelesaian audit 6 November 2026

Implementasi dan gate lokal **A01–A20 telah lulus**. Initial commit terpilih `0e4fae9` menyimpan snapshot hasil QA pada branch `codex/audit-completion`; checklist handover sudah diperbarui. Seluruh pengujian memakai database/direktori/volume disposable; database kerja tidak dimigrasikan. Deployment ke domain production dan GitHub Actions hosted tetap belum dijalankan. Status final per ID: [roadmap](implementation-roadmap.md); batas rilis: [release checklist](release-checklist.md).

### Hasil aktual pada revisi penyelesaian

| Pemeriksaan | Hasil | Bukti / ruang lingkup |
|---|---|---|
| `npm run lint` | PASS | Backend tanpa auto-fix dan seluruh frontend |
| `npm run build` | PASS | Nest; frontend `tsc -b` + Vite 6 |
| Backend TypeScript source/test | PASS | `npx tsc -p tsconfig.json --noEmit --incremental false --pretty false` di apps/backend |
| Vitest | **155/155, 14 file PASS** | `test-results/unit-completion-report.json` |
| Integration PostgreSQL | **31/31 PASS** | `test-results/integration-report.json`; termasuk boot AppModule dan health/settings/reports |
| Regresi temuan audit API | **13/13 PASS** | `test-results/audit-regression-report.json` |
| Quote/gambar conversation | **21/21 PASS** | `test-results/comment-media-report.json`; clipboard native Cmd+V, picker/drop, batas 10, izin, rollback dan retry |
| Follow-up | **10/10 PASS** | `test-results/followup-report.json`; baca/reminder/link dan izin |
| CRUD pengguna/grup/popup | **21/21 PASS** | `test-results/user-crud-report.json`; API/Chrome dan rollback |
| Regresi E2E | **75/75 PASS** | `test-results/e2e-report.json` |
| Empat view tiket | **17/17 PASS** | `test-results/ticket-views-report.json` |
| QA UI | **17/17 PASS** | `test-results/ui-polish-report.json`; 81 kondisi/5.941 teks, tanpa runtime/contrast failure |
| Browser penyelesaian audit | **13/13 PASS** | `test-results/completion-ui-report.json`; bahasa, SLA, CSV, cache, paging, storage, role |
| C8 coverage | **97,16% lines; 88,83% branches** | `apps/backend/coverage-integration/coverage-summary.json`; gate 80% lines |
| Failed-startup cleanup | **1/1 PASS** | `test-results/harness-completion.log`; DB/pool/process/direktori media dibersihkan |
| Upgrade data existing | **2/2 PASS** | `test-results/migration-upgrade-report.json`; 8→10 migrasi dan deploy ulang idempotent |
| Docker production/HTTPS/recovery | **5/5 PASS** | `test-results/docker-report.json`; clean npm ci Linux, Chrome, session, media, volume baru |
| Audit dependency | PASS untuk gate runtime | Backend runtime **0**; frontend full **0**; backend full **3 low dev-only**, ditriase |
| Root lockfile | PASS | `npm ci --dry-run --ignore-scripts`; backend/frontend clean install dibuktikan Docker |

C8 sekarang menggabungkan suite integration, audit, media, follow-up dan CRUD dari satu run bersih. Scope mencakup semua `*.service.ts`/`*.module.ts`, shared ticket access/validation dan guards, termasuk Settings/Reports/Groups/Notifications/Followup/ImageStorage. Ini bukan coverage seluruh frontend atau seluruh baris backend. Log ERROR pada unit negative tests filter/storage sengaja dipicu dan tidak menandakan kegagalan suite.

### Bukti perilaku yang sebelumnya rusak

- Create tiket paralel dengan key sama menghasilkan satu tiket/event; respons hilang, reload draft lalu retry di browser tetap menghasilkan satu tiket. Payload berbeda dengan key lama ditolak 409.
- Role downgrade menyembunyikan metadata tiket lewat reminder/notifikasi/count dan mutasi; tiket tersembunyi/tidak ada memakai 404 identik. Mutasi yang dilarang role tetap 403.
- SLA GET→edit→PUT→reload berfungsi. Background refetch setelah query stale tidak menimpa edit; pembatalan navigasi mempertahankan draft. Menyimpan mereset dirty state.
- Fixture WIB melewati batas tengah malam: jumlah mingguan cocok total; responded=1, overdue=1, unknown=1 menghasilkan attainment 50%, bukan 100%. Role akun berubah tanpa mengubah respons historis. Dashboard tetap UTC sesuai requirement.
- Notifikasi >30 dan conversation >50 bisa dimuat lewat API dan UI tanpa duplikasi. Dua upload lambat mengisi kapasitas; request ketiga 503; pembatalan melepaskan slot dan retry sukses.
- English memperbarui navigation/copy/date/CSV dan document lang, bertahan setelah reload, sementara judul tiket `Pengaturan` serta nama kategori tetap asli. Employee tidak mendapat aksi report/SLA yang tidak bisa dipakai. Reply/logout tetap berjalan ketika sessionStorage ditolak.

### Database, storage dan recovery

Dua migration baru additive: `20261106000000_ticket_idempotency` dan `20261106000001_comment_role_snapshot`. Test upgrade membuat schema delapan migrasi, memasukkan user/tiket/komentar existing, lalu menerapkan dua migrasi baru. Identitas/isi tetap sama dan role lama tetap null; tidak dilakukan backfill yang mengarang sejarah.

Uji Docker membuat **dua project dengan PostgreSQL dan media volume berbeda**, production mode, secret acak dan sertifikat HTTPS disposable. Bootstrap Argon2id, cookie Secure/HttpOnly/SameSite Strict, penolakan CSRF, upload/download privat dan Chrome diuji. Restart mempertahankan sesi dan gambar. Setelah penulisan dihentikan, dump database dan archive media dipulihkan ke volume baru. Hitungan tiket/komentar/attachment/activity/audit cocok **1/1/1/2/2**, hash gambar cocok, login sesi hasil backup tetap bekerja, dan pembuatan tiket baru meneruskan sequence. Kedua project/volume test dibersihkan. Runbook: [recovery](recovery.md).

### Visual dan performa

Screenshot nyata diperiksa langsung: Settings 1440 px, Reports 320/1440 px, serta tiket/gambar pada Docker HTTPS. Browser memeriksa Settings/Reports pada 320/390/768/1024/1440 px. Tabel laporan dipadatkan, tanggal tetap terbaca, angka rata kanan; date filter beralih satu kolom ketika dua field tidak muat. Grafik dapat difokuskan untuk scrolling keyboard. Semua perubahan CSS dibatasi pada komponen laporan.

Chunk utama berubah dari **573,12 kB / gzip 175,18 kB** pada audit menjadi **434,26 kB / gzip 139,87 kB** (main sekitar 24,2% lebih kecil). Halaman lazy-load dan Zod shared 121,22 kB adalah chunk tambahan; angka main bukan jumlah seluruh JavaScript. Uji cold navigation built frontend memeriksa hanya lima script yang dibutuhkan detail, tanpa dashboard/reports/users/tickets. Pengukuran lokal terakhir disimpan pada `docker-report.json`; tidak ada baseline durasi cold-load sebelum perubahan sehingga tidak diklaim persentase percepatan waktu muat. Ini bukan load test production.

### Dependency, CI dan batas verifikasi

Multer/minimatch/glob diperbarui/di-override ke patch aman; Zod 3 yang tidak memiliki patch sesuai advisory diganti ke Zod 4 dengan resolver kompatibel. RHF, React 18, Vite 6, Nest 11 dan Prisma 6 dipertahankan. Sembilan dependency UI tidak dipakai serta scaffold CSS/helper/interceptor yang tidak diimpor dihapus.

Tiga advisory low backend adalah rantai tooling `@nestjs/cli → fork-ts-checker-webpack-plugin → deepmerge` (GHSA-gcqx-w48m-w2h4), tidak ada di runtime; build memakai source/config tepercaya. Jangan menjalankan audit-fix paksa yang mengganti CLI tanpa uji. Dua warning annotation Rollup dari upstream Zod dan warning mode config Vitest untuk versi masa depan bukan error pada versi sekarang.

Workflow `.github/workflows/verify.yml` menyiapkan Node 22/PostgreSQL/Chrome lalu menjalankan build/lint/typecheck/unit, cleanup/migration, coverage dan browser suites serta mengunggah artifact. Perintah tersebut lulus lokal; workflow belum dieksekusi GitHub karena repository belum memiliki remote tujuan. Tidak ada push/deployment eksternal.

Belum diperiksa: domain/TLS production, CI hosted, Safari/Firefox, screen reader manual, paste native Windows/Linux, beban serentak production dan multi-host storage. Property-based/RTL yang ditandai opsional pada baseline tidak ditambahkan. Bahasa tidak menerjemahkan isi tiket, nama, kategori atau pesan historis yang disimpan sebagai data. Database kerja pengguna belum dimigrasikan; backup kedua store dan terapkan migration sebelum menjalankan release ini pada database tersebut.

Bagian di bawah adalah arsip Oktober, bukan hasil pemeriksaan ulang November.

## Arsip verifikasi Oktober 2026

Baseline build: 14 Oktober 2026, Asia/Jakarta. Revisi UI/UX: 15 Oktober 2026. Baseline adalah spec `.kiro/specs/lapor-ya-helpdesk` terbaru dengan [penyempurnaan UX](ux-refinement.md) sesuai masukan pengguna. Build ini siap untuk demo lokal; deployment ke domain production belum dilakukan.

Build kedua aplikasi, lint source yang berubah, seluruh lint frontend, 121 unit test, 29 pemeriksaan integration, dan 75 pemeriksaan browser dijalankan kembali pada 15 Oktober. Suite tambahan `test:followup` memverifikasi status baca, pengingat, tautan tiket, dan izin; `test:users` memverifikasi CRUD pengguna, grup, popup, dan validasi pada database terisolasi. Coverage, Docker, dan dump/restore tetap merupakan bukti baseline 14 Oktober; coverage layanan baru belum diukur ulang.

## Hasil akhir

| Pemeriksaan                   | Hasil                         | Bukti                                                                                                                         |
| ----------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Build backend dan frontend    | PASS                          | `npm run build`, TypeScript dan Vite selesai tanpa error                                                                      |
| Lint kedua aplikasi           | PASS                          | ESLint seluruh frontend dan source backend yang berubah tanpa error                                                           |
| Unit                          | 121 PASS                      | 9 file Vitest; tes pengguna, model timeline/riwayat, parser dan pesan error                                                   |
| API dengan PostgreSQL nyata   | 29 PASS                       | `test-results/integration-report.json`, database baru per suite                                                               |
| Service line coverage         | 94,99%, PASS                  | `apps/backend/coverage-integration/coverage-summary.json`, target c8 80%                                                      |
| Browser Chrome                | 75 PASS                       | `test-results/e2e-report.json`, termasuk receipt sukses, preview, draft, keyboard, pemulihan konflik edit dan admin mobile    |
| Console browser               | PASS                          | Tidak ada pageerror atau error console tak terduga; HTTP error yang sengaja dipicu dicatat sebagai skenario                   |
| Layout                        | PASS                          | Support dan Employee pada 1440, 1024, 768, 390, 320 px; tabel scroll di dalam region, halaman tidak overflow                  |
| Kontras                       | PASS pada 32 view, 2.315 teks | Pengukuran computed style untuk teks, field, badge, dialog preview, dan label grafik; detail tiap view dalam report E2E       |
| Keyboard dan motion           | PASS                          | Tab mengikuti urutan form, focus terlihat, Escape menutup dialog/drawer, reduced motion mematikan spinner                     |
| Docker                        | 5 PASS                        | `test-results/docker-report.json`, backend/DB healthy, Nginx melayani frontend                                                |
| Persistensi dan recovery data | PASS                          | Restart proses API dan container; dump/restore ke database baru mempertahankan tiket, komentar, activity, audit, dan sequence |

Coverage memakai satu run integration yang bersih, bukan gabungan dengan run yang gagal. Scope mencakup seluruh file service bisnis Auth, Ticket, Comment, Activity, Dashboard, User, Category, serta PrismaService. Beberapa controller berada dalam file module yang sama sehingga ikut terukur. Ini bukan klaim coverage 94,99% untuk seluruh frontend/backend.

Uji performa lokal menggunakan 10.000 tiket dan 1.000 pengguna pada database terisolasi. Run integration terbaru menghasilkan list 14 ms, dashboard 16 ms, detail 3 ms, termasuk transport lokal. Angka ini memenuhi ambang task 500 ms pada mesin ini; bukan benchmark beban serentak atau jaminan latency production.

Suite tindak lanjut: 10 pemeriksaan API/browser pada `test-results/followup-report.json`. Status baca per pengguna, race versi lama/pembaruan baru, filter gabungan, privasi pengingat, reschedule/completion, penghubungan bersamaan, ID/URL, tautan dua arah, izin target, clipboard, dan alur kembali ke tiket sebelumnya diperiksa. Detail dan Pengingat diperiksa pada 1440, 390, dan 320 px, termasuk keyboard dan kontras teks. Screenshot menggunakan database test dan tersedia di `test-results/screenshots/followup-detail-*.png` serta `reminders-due-*.png`. Migrasi `20261015000002_ticket_followup` berhasil pada database test bersih dan database development lokal.

## Dua belas skenario penerimaan PRD

Suite pengguna/popup: **21 PASS** pada `test-results/user-crud-report.json`, dengan 15 view/1.029 teks untuk kontras dan tanpa runtime error. Bukti meliputi create/read/update/delete nyata, edit email/password/peran/status, duplikat dan null yang ditolak, invalidasi sesi, izin Admin, larangan hapus diri/admin terakhir, riwayat tiket/komentar dan penggunaan ulang email tanpa mewarisi tiket, pelepasan assignment aktif dengan notifikasi/read-state, serta rollback ketika audit gagal. CRUD grup, pesan validasi spesifik, pengingat lewat, referensi kosong/tidak ditemukan, klik luar/Escape/pilihan notifikasi/mention, dialog bertumpuk, pembatalan navigasi draf, drawer mobile dan fallback salin manual ketika clipboard ditolak diperiksa. Daftar, form, hapus dan inbox fit pada 1440/390/320 px. Screenshot `users-simple-*`, `users-form-*` dan `notifications-popup-*` diperiksa secara visual. Migrasi `20261015000003_user_crud` sukses pada database test bersih dan development; API development telah dimuat ulang dan endpoint DELETE tersedia. Akun development tidak dihapus untuk pengujian.

| No. | Skenario                                        | Bukti                                                                                                          |
| --- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| 1   | Employee login dan membuat tiket                | Browser login, validasi, receipt sukses/preview, konfirmasi menetap, lanjut ke detail                          |
| 2   | Nomor unik, OPEN, muncul di My Tickets          | API default/sequence, 8 create serentak; browser membuka tiket dari My Tickets                                 |
| 3   | Support melihat semua tiket                     | Browser login Support, pencarian dan filter tiket baru                                                         |
| 4   | Assignment dan IN_PROGRESS                      | Browser memilih petugas lalu menyimpan status                                                                  |
| 5   | Employee melihat status baru, properti readonly | Context Employee terpisah membuka detail dari My Tickets setelah perubahan Support                             |
| 6   | Percakapan dua peran                            | Browser Employee dan Support mengirim balasan publik yang tersimpan                                            |
| 7   | Resolusi                                        | Browser mengubah status ke RESOLVED; API menguji resolvedAt dan reopen                                         |
| 8   | Dashboard aktual                                | API membandingkan count, ISO week dan rata-rata dengan SQL; browser melihat metrik berubah                     |
| 9   | Activity dengan actor dan waktu                 | API memeriksa CREATED/UPDATED/COMMENTED dan urutan; UI memakai label nama kategori/petugas                     |
| 10  | Data bertahan setelah restart                   | API process restart dan Docker restart, termasuk session dan komentar                                          |
| 11  | Employee tidak membaca tiket lain               | URL browser dan API detail/list/comments/activity; PATCH langsung mendapat 403                                 |
| 12  | Form, search, filter, empty/error/loading       | Browser validasi, debounce, pagination, no-results reset, error retry, request tertunda dan draft gagal submit |

## Integritas yang diuji

Unit pengguna ditambahkan pada 15 Oktober: 31 tes service/controller dalam `apps/backend/src/users/user.spec.ts` dan 35 tes batas input dalam `user-dto.spec.ts`. Total terbaru **121/121 PASS** pada 9 file, dengan laporan mesin `test-results/unit-report.json`. Database, notifikasi dan session dimock; Argon2id diverifikasi dengan hashing nyata. Tes mencakup password/audit tanpa kredensial, perubahan akses dan sesi, perlindungan admin terakhir/diri sendiri, identitas riwayat pada penghapusan, assignment yang berubah bersamaan, serta validasi panjang, tipe, null, email dan field identitas yang tidak boleh diedit. Rollback database nyata tetap dibuktikan suite `test:users`, bukan diasumsikan dari mock. Suite CRUD/popup 21 pemeriksaan dijalankan kembali dan lulus. Build kedua aplikasi, ESLint tes baru dan pemeriksaan TypeScript seluruh source backend juga lulus. Perintah `test:unit` membangun backend terlebih dahulu supaya import kode hasil kompilasi tidak tertinggal dari source.

- CSRF dan ownership diterapkan server-side, bukan hanya menu UI.
- Versi tiket lama menghasilkan 409. Tombol pemulihan memuat versi terbaru, mengonfirmasi pembuangan edit yang belum disimpan, membersihkan error, dan memungkinkan retry.
- Trigger gagal pada penulisan activity dipasang hanya di database test. Create ticket, update properti, dan komentar semuanya rollback, tanpa data parsial.
- Email dan nama kategori unik tanpa membedakan huruf besar/kecil. Kategori nonaktif hilang dari form; tiket lama tetap ada.
- Deaktivasi dan perubahan peran menghapus session. Admin aktif terakhir tidak dapat dinonaktifkan/didemote; perubahan role diri sendiri tidak meresave session yang sudah dihapus.
- Expiry absolut 8 jam dan login ke-11 dalam 15 menit diverifikasi. Batas login diterapkan pada semua percobaan, lebih ketat daripada hanya percobaan gagal.

## Revisi UX yang diuji

- Submit tertunda menampilkan feedback dan mengunci field/Batal/Kirim; POST gagal mempertahankan draf, termasuk setelah reload.
- POST sukses menghasilkan satu tiket aktual dan receipt dengan nomor server. Tidak ada dialog meninggalkan draf setelah sukses.
- Konfirmasi masih terlihat setelah 7,5 detik dan dapat ditutup. Nomor/judul serta aktivitas membuka preview sebelum detail.
- Preview menguji loading, GET 500, retry, ownership 403, klik backdrop, Escape, loop Tab, dan focus kembali ke pemicu.
- Filter aktif dapat dihapus satu per satu. Filter tetap tersedia setelah preview ditutup; breadcrumb mengembalikan pengguna ke Ringkasan atau Aktivitas yang tadi dibuka.
- Deskripsi panjang dan kata tanpa spasi tidak menyebabkan overflow preview. Area isi dapat digulir dan seluruh footer aksi berada dalam viewport pada lima lebar yang diuji.
- Native dropdown dapat dipilih melalui keyboard type-ahead; appearance, padding 40 px, chevron SVG, dan tap target mobile diperiksa pada computed style.
- Feedback balasan dan properti tersimpan muncul dekat tindakan. Screenshot sukses dan preview tersedia dalam `test-results/screenshots`.

## Batas verifikasi dan pekerjaan opsional

Property-based testing 50 putaran dan React Testing Library yang bertanda opsional belum dijalankan. Suite boundary/concurrency/API/browser memberi bukti terbatas pada kasus yang dicantumkan, bukan bukti universal. Screen reader fisik, browser Safari/Firefox, traffic production, dan TLS pada domain nyata belum diuji. Pemeriksaan aksesibilitas ini bukan sertifikasi WCAG menyeluruh.

`npm audit` backend melaporkan 0 advisori. `npm audit --omit=dev` frontend juga 0. Full audit frontend mencatat 7 advisori pada tooling build Tailwind 3 dan dependensinya (5 high, 2 moderate); perbaikan utama memerlukan migrasi major Tailwind 4. Tooling tersebut tidak ikut dalam image Nginx runtime, tetapi build perlu memakai source tepercaya sampai migrasi dilakukan. Build Linux bisa melaporkan jumlah transitive advisori yang berbeda. Tidak ada klaim bahwa seluruh dependency development sudah bebas advisori.

Secret development berada di `.env.local` dan `.env.docker.local` privat, di-ignore dan permission 0600. Password tidak dicetak di output pengujian maupun dokumen. Akun, tiket, dan nama contoh ditandai sebagai data demo. Backup test disimpan di memori dan restore dilakukan pada database baru yang dihapus setelah verifikasi.

## Artefak

- [README](../README.md): menjalankan aplikasi, bootstrap, deployment dan backup.
- [Panduan API](api.md): endpoint, role, payload, session dan CSRF.
- [Keputusan desain](design-decisions.md): baseline, dials, motif dan tradeoff.
- [Delivery Gate](anti-slop-delivery.md): laporan per item dan click-through kontrol.
- [Screenshot dashboard](screenshots/overview-desktop.png) dan [mobile](screenshots/tickets-mobile.png): hasil dari aplikasi berjalan, bukan mockup statis.

## Empat tampilan Semua Tiket

Requirement 17: **17 PASS** pada `test-results/ticket-views-report.json`. Daftar/Kanban/Timeline/Detail-Alur memakai query/filter yang sama dan pilihan URL. Suite memeriksa reset yang mempertahankan view, preview tanpa membaca tiket, dropdown dan drag status nyata, optimistic conflict/retry, pembatalan close, reopen, riwayat kronologis, navigasi detail/kembali ke selected ticket, error riwayat/retry, serta pagination 123 tiket. Izin API tetap diperiksa; view tidak memperluas akses Employee.

Keempat view diperiksa pada 1440/1024/768/390/320 px: 20 view/1.300 teks lulus kontras, keyboard focus dan region scroll, tanpa page overflow atau runtime/console error tak terduga. Screenshot `test-results/screenshots/ticket-{list,kanban,timeline,stepper}-{1440,390}.png` menggunakan data fixture lintas hari dan telah diperiksa secara visual. Timeline menunjukkan durasi aktual, tanpa deadline/dependensi rencana. Missing final timestamp tidak dibuat-buat. Ringkasan Alur tidak menghapus unread; detail percakapan tetap menjadi alur baca yang sudah ada.

Ada 12 unit test tambahan pada `apps/backend/src/common/ticket-views.spec.ts` untuk helper frontend waktu/bar/riwayat, termasuk empty/short range, durasi lama, timestamp final, reopen dan repeat status. Total unit 121/121 PASS (9 file). Regresi browser 75 PASS dijalankan kembali. Build frontend kini memakai `tsc -b` untuk memeriksa kedua project TypeScript yang dirujuk sebelum Vite, dengan deklarasi environment/CSS dan tipe ref mutable yang diperbaiki. Build kedua aplikasi, ESLint frontend dan tes tambahan, serta TypeScript backend lulus. Tidak ada schema/migrasi atau dependency chart baru.

## Audit dan implementasi sistem visual helpdesk

15 Oktober 2026: frontend diperbaiki mengikuti UI UX Pro Max dan audit Vercel Web Interface Guidelines, dengan rincian [audit UI/UX](ui-ux-audit.md) dan [token desain](design-decisions.md). Header, strip metrik, tabel/filters, badge, form, semua dialog, preview, navigasi keyboard dan layout mobile mengikuti fondasi CSS yang sama. Source backend, schema/migration, kontrak API, autentikasi dan database aplikasi tidak diubah.

| Pemeriksaan pada revisi ini | Hasil        | Bukti                                                                                                              |
| --------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------ |
| ESLint seluruh frontend     | PASS         | `npm run lint --prefix apps/frontend`                                                                              |
| TypeScript frontend         | PASS         | `apps/frontend/node_modules/.bin/tsc -b apps/frontend/tsconfig.json --pretty false`                                |
| Build frontend              | PASS         | `npm run build --prefix apps/frontend`; backend build juga berjalan lewat pretest unit                             |
| Vitest unit existing        | 121/121 PASS | `test-results/unit-ui-polish-report.json`, 9 file backend/helpers                                                  |
| Browser E2E                 | 75 PASS      | `test-results/e2e-report.json`                                                                                     |
| CRUD pengguna/popup         | 21 PASS      | `test-results/user-crud-report.json`                                                                               |
| Tampilan tiket              | 17 PASS      | `test-results/ticket-views-report.json`                                                                            |
| Tindak lanjut               | 10 PASS      | `test-results/followup-report.json`, termasuk cancel/confirm hapus pengingat dan persistensi respons API           |
| QA perapian UI              | 17 PASS      | `test-results/ui-polish-report.json`, 81 kondisi tampilan / 5.855 teks, tanpa kegagalan kontras atau runtime error |

QA UI mencakup 14 layar/varian pada 320/390/768/1024/1440 px, login, validasi multi-error, form/dialog kecil tanpa fokus tertutup, pemilih tampilan mobile yang mempertahankan filter, panel notifikasi, filter tanggal yang diperluas, tab Home/End/panah, tautan Penanganan, peran Support/Employee, landscape dan reduced motion. Screenshot baseline `polish-before-*` dan hasil `polish-after-*` direkam lewat browser; beberapa hasil desktop/mobile/overlay diperiksa langsung sebagaimana dicatat di audit.

Dua kegagalan perilaku UI yang ditemukan selama proses telah diperbaiki: kontras sementara pada transisi pending tombol, dan field dialog yang tertutup footer. Tes lama disesuaikan untuk nama aksesibel per baris, select view mobile, serta satu area scroll preview; skenario fungsional/persistensi/konflik tetap dijalankan.

Pengujian memakai Chrome headless dengan API dan PostgreSQL test terisolasi. Semua database per suite dihapus oleh harness. Integration 29, coverage, Docker dan recovery merupakan bukti tahap sebelumnya, tidak diulang atau diklaim sebagai audit baru pada revisi frontend ini.

Build Vite tetap memberi peringatan chunk JS >500 kB: 545,82 kB (gzip 167,65 kB), tanpa error build atau dependency baru. Pengukuran cold-load/pemecahan bundle dan audit manual Safari/Firefox/pembaca layar adalah tahap berikutnya. Belum dilakukan deployment production.

## Conversation media: Quote Reply dan gambar privat

Implementasi end-to-end berada dalam `docs/conversation-media.md`. Tidak ada penggantian API nyata dengan mock data atau perubahan permission/session/workflow tiket. Migrasi additive `20261015000004_comment_media` diterapkan pada database preview terisolasi yang sebelumnya berisi data demo. Database development lama dan produksi tidak diubah.

Pemeriksaan yang benar-benar dijalankan pada source akhir:

| Pemeriksaan | Hasil | Bukti |
| --- | --- | --- |
| `npm run lint` | PASS, backend dan frontend | Exit 0 |
| Frontend `tsc -b apps/frontend/tsconfig.json --pretty false` | PASS | Exit 0 |
| Backend `tsc -p apps/backend/tsconfig.json --noEmit --incremental false --pretty false` | PASS | Exit 0 |
| `npm run build` + build frontend akhir | PASS | Build Nest dan Vite berhasil |
| `npm run test:unit --prefix apps/backend -- --reporter=json --outputFile=../../test-results/unit-comment-media-report.json` | **145/145 PASS** | `test-results/unit-comment-media-report.json` |
| `npm run test:comments` | **21/21 PASS** | `test-results/comment-media-report.json` |
| `npm run test:e2e` | **75/75 PASS** | `test-results/e2e-report.json` |

Pengujian browser memakai PostgreSQL lokal port 55439 dengan URL melalui environment override, database baru per suite, dan direktori file sementara. Suite fitur memakai `TEST_API_PORT=3002`, sementara suite E2E lama memakai 3001; keduanya berjalan bergantian pada Vite 5174. Preview pengguna dipisah pada API 3003/Vite 5173. Semua database dan direktori attachment milik suite dibersihkan setelah selesai. Preview lokal tetap aktif untuk dicoba.

145 unit test mencakup seluruh test existing serta decoder gambar PNG/JPEG/WebP nyata, format/MIME palsu, file terpotong, ukuran/dimensi berlebihan, 10/11 file, rollback object, sanitasi filename/path, crash reconciliation, akses service, sumber kutipan, idempotensi, dan parsing DTO multipart. Log error generik selama negative tests sengaja dipicu; tidak menyebabkan kegagalan suite.

21 skenario fitur menguji:

1. Komentar JSON biasa dan validasi kosong.
2. Pilih/batal/kirim kutipan; identitas/waktu/referensi sumber dan body balasan terpisah.
3. **Clipboard gambar native Cmd+V macOS**, teks existing tetap ada, tidak auto-submit.
4. Clipboard teks biasa tetap berupa teks.
5. Hapus thumbnail sebelum kirim tanpa menghapus teks.
6. File picker 8+3 menerima dua tambahan, satu ditolak; counter dan pindah tab tidak menghilangkan draft.
7. Drag/drop memakai aturan jumlah dan validasi yang sama.
8. **Kegagalan transaksi database nyata** melalui trigger uji: komentar, metadata, aktivitas, versi dan file tidak berubah; draft tetap ada.
9. Retry sukses dengan **tepat 10 gambar + kutipan + field mention**, semua kontrol terkunci selama request, submit ganda tidak terkirim, data bertahan setelah reload.
10. Gambar besar di lightbox, next/previous, panah, Escape dan focus restoration.
11. Galeri rasio campuran, tanpa crop/overflow pada **1440, 768, 390, 320 px**; kontras **359 teks pada 4 kondisi** lulus.
12. Session/izin tiket melindungi file penuh dan thumbnail, upload tanpa izin ditolak, ID tiket/komentar tidak cocok tidak bisa dipakai untuk mengambil file.
13. Multipart mention sungguhan tetap membuat notifikasi dan memberikan akses peserta sesuai alur existing.
14. Manipulasi 11 file, konten palsu/non-gambar/terlalu besar, multipart rusak dan kutipan lintas tiket ditolak tanpa side effect.
15. **Kegagalan filesystem nyata** memberi 503 yang humanized dan tidak membuat komentar/metadata.
16. Dua request dengan client ID sama secara bersamaan commit sekali dan membersihkan object request yang kalah.
17. Komentar gambar tanpa teks dan retry idempotent.
18. Validasi frontend format/ukuran dan fokus textarea untuk balasan kosong.
19. Penghapusan sumber kutipan tidak menghapus balasan; fallback informatif ditampilkan.
20. File disk yang tidak tersedia ditampilkan sebagai fallback, tanpa merusak layout.
21. Tidak ada browser runtime error.

Suite E2E 75 skenario lama lulus untuk auth, permission, create/update tiket, komentar biasa, riwayat aktivitas, filters, pagination, admin CRUD, responsive dan keyboard. Pada run awal, assertion pesan kosong lama gagal karena copy validasi sekarang menjelaskan alternatif lampiran gambar. Assertion diperbarui ke pesan baru; validasi dan assertion sukses kirim tetap dipertahankan, kemudian seluruh suite dijalankan ulang dan lulus.

Screenshot nyata telah diperiksa secara visual: `test-results/screenshots/comment-media-1440.png`, `comment-media-320.png`, dan `comment-lightbox-desktop.png`. Screenshot juga tersedia pada lebar 768 dan 390 px. Review kode final mengikuti Web Design Guidelines, dengan label controls, semantic buttons, alt/dimensi gambar, live feedback, fokus visible, grid responsif dan pola native dialog aplikasi.

Hasil audit kode terfokus:

- `apps/frontend/src/components/comment-composer.tsx`: PASS; label/name, autocomplete, paste teks tidak diblokir, feedback, validasi/fokus, input alternatif dan pending state.
- `apps/frontend/src/components/comment-media.tsx`: PASS; galeri berkelompok, thumbnail, alt/dimensi, lazy loading, dialog keyboard dan fallback file.
- `apps/frontend/src/pages/detail.tsx`: PASS; tombol kutip jelas, sumber dipisahkan, urutan dan tab existing dipertahankan.
- `apps/frontend/src/app.css`: PASS pada ukuran yang diuji; token existing, contain tanpa crop, hover/focus dan tidak ada overflow halaman.

Batas verifikasi: Windows/Linux Ctrl+V belum dijalankan pada OS tersebut; handler event paste bersifat lintas platform. Safari/Firefox, pembaca layar manual, Docker image/volume deployment dan multi-host storage belum dijalankan. Build Vite masih memberi warning bundle di atas 500 kB (sekitar 557 kB sebelum gzip), bukan error. Tidak dilakukan migrasi framework, penghapusan attachment existing, deployment produksi, atau perubahan auth/permission.

Pemeriksaan visual lanjutan menemukan dua konflik CSS lightbox yang sudah diperbaiki sebelum selesai: lebar 960 px semula tertimpa aturan `.dialog`, dan footer tiga kolom meluber pada 320 px. Selector sekarang dibatasi ke `.dialog.comment-image-dialog`; footer mobile memakai counter di atas dua tombol. Suite fitur final dijalankan ulang penuh: **21/21 PASS**, termasuk assertion lebar dialog desktop >800 px, batas horizontal dialog 320/390 px, dan tombol navigasi di dalam viewport. Screenshot final `comment-lightbox-desktop.png`, `comment-lightbox-390.png`, dan `comment-lightbox-320.png` telah diperiksa langsung. Build frontend final kembali lulus (JS 556,89 kB / gzip 171,21 kB; warning ukuran bundle tetap ada).
