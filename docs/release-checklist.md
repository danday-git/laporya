# Release checklist

## Kandidat production roadmap · 18 November 2026

Kandidat diverifikasi di salinan source dengan data fiktif. Ikuti [panduan deployment dan rollback](production-deployment.md) dan [runbook backup/restore](recovery.md).

**GO untuk kandidat lokal. NO-GO untuk trafik publik sampai verifikasi di target selesai.**

| Gate | Bukti kandidat lokal |
| --- | --- |
| Build, lint, TypeScript | Lulus frontend dan backend. Install npm bersih lulus di Linux untuk root dan kedua image. |
| Unit dan integrasi | 169 unit, 33 integrasi, 19 audit regresi, dan 1 uji cleanup harness lulus. |
| Browser | 75 E2E, 17 UI, 17 tampilan tiket, 23 media/komentar, 11 follow-up, 21 pengguna, 16 completion, dan 4 skenario Tasks lulus. Pemeriksaan UI mencakup 320 hingga 1440 px dan alur keyboard. |
| Migrasi | 5 skenario lulus. Upgrade berawal sebelum Tasks, mempertahankan data lama, dan menghasilkan 13 migrasi termasuk indeks untuk satu timer aktif. |
| Coverage | `test:coverage` lulus dengan cakupan baris **94,61% pada scope konfigurasi c8**. |
| Staging dan recovery | 6 pemeriksaan Docker lulus di PostgreSQL 16. Termasuk HTTPS lokal, tiga role, akses media, restart, restore ke volume baru, hash media, sesi, dan sequence tiket. |
| Keamanan dependency | Audit runtime npm frontend/backend memberi 0 entri. Audit penuh masih mencatat 17 dan 19 entri high dari satu advisori tooling `picomatch`. |
| Performa terukur | Fixture lokal 10.000 tiket/1.000 pengguna: daftar 12 ms, dashboard 17 ms, detail 4 ms. Hasil build utama 144,47 kB gzip. Bukti ini belum mengukur traffic serentak. |

Review kode menutup tiga masalah sebelum pengujian akhir: penentuan tracker login per route dengan normalisasi IPv6, verifikasi topologi proxy dua hop di Docker, dan perbedaan breakpoint navigasi di dokumentasi. Review juga mendorong uji pencabutan akses melalui browser/API. Lihat [laporan dan screenshot](release-evidence/README.md).

- [x] Review build dan lockfile Linux, upgrade database, staging lokal, serta rollback dan restore dengan data sintetis.
- [x] Verifikasi kebijakan mention yang disetujui, termasuk konfirmasi ulang setelah perubahan grup dan pencabutan oleh Admin.
- [x] Konfirmasi repo tujuan privat `danday-git/laporya` dan daftar branch kosong melalui GitHub. Remote lokal belum ditambahkan.
- [x] Rekonsiliasi audit npm 18 November: tiga scope runtime 0 entri, advisory tooling `picomatch` high masih aktif, dan advisory historis `deepmerge` ditarik. [Laporan dan bukti audit](release-handoff/security-reconciliation.md)
- [ ] Ikat bukti kandidat 18 November ke full SHA dan digest image yang dapat dipromosikan. [Laporan gate dan perbandingan source](release-handoff/README.md)
- [ ] Hubungkan repo tujuan dan jalankan workflow hosted dari commit kandidat yang sama.
- [ ] Verifikasi domain staging eksternal, TLS tepercaya, proxy/limit dari dua jaringan klien, monitoring, backup off-host, dan smoke pada target.
- [ ] Catat PIC release dan rollback sebelum membuka trafik publik.

Batas bukti: belum ada Safari/Firefox, screen reader manual, pengujian beban serentak, atau uji kapasitas ekspor dan histori sangat besar. Peringatan anotasi vendor dari Zod saat build tidak menghentikan build. [Rencana CI hosted](release-handoff/hosted-ci-plan.md) dan [rencana verifikasi eksternal](release-handoff/external-deployment-plan.md) mencatat bukti yang masih perlu dikumpulkan.

## Riwayat audit A01–A20

Scope riwayat lokal ada pada [roadmap lama](implementation-roadmap.md). Hasil periode itu ada di [verifikasi](verification.md). Kelulusan lama berlaku untuk snapshot yang diuji waktu itu.

## Gate source dan data

- [x] Build/lint/typecheck final, unit, API, browser dan Docker pada revisi akhir lulus.
- [x] Dua migration audit diterapkan pada database bersih dan upgrade additive teruji.
- [x] Backup database + gambar dipulihkan di volume baru; hash gambar, metadata, session dan sequence cocok.
- [x] Dependency runtime tanpa advisory yang diketahui dari audit npm saat verifikasi; advisory development ditriase.
- [x] Env, credentials, private media, backup dan hasil test tidak masuk calon berkas Git.
- [x] Roadmap/checklist/API/runbook sesuai perilaku yang diuji.
- [x] Initial commit terpilih `0e4fae9` pada `codex/audit-completion`; source/test/docs/aset direview tanpa env privat.

## Tindak lanjut keamanan — 7 November 2026

- [x] Pencabutan sesi, privasi tautan, slot upload, perpindahan akun, konkurensi grup/penugasan, dan pengecualian gambar dari Git sudah diperbaiki dan diperiksa secara lokal.
- [x] Upgrade migrasi sesi/privasi diuji dengan data sintetis. Migrasi belum diterapkan ke preview kerja.
- [ ] Selesaikan verifikasi independen audit keamanan dan periksa advisory dependensi terbaru sebelum rilis.

## Rilis ke lingkungan tujuan

- [ ] Review kandidat, hubungkan remote GitHub yang sudah dikonfirmasi dan minta persetujuan sebelum push.
- [ ] Jalankan GitHub Actions pada commit tujuan dan periksa artifact; workflow lokal tersedia, hasil hosted belum ada.
- [ ] Sediakan domain, server, secret production baru, TLS tepercaya dan reverse proxy yang menghapus forwarded headers klien.
- [ ] Teruskan satu IP klien yang telah diverifikasi melalui jalur proxy production. Pastikan dua IP klien mendapat batas percobaan login yang terpisah.
- [ ] Ambil backup database dan media kerja; jalankan migration pada database tujuan melalui release yang terkontrol.
- [ ] Pastikan storage privat persisten, kapasitas disk, backup off-host, monitoring dan retensi sesuai kebutuhan organisasi.
- [ ] Jalankan smoke login/session Secure, izin, create/reply/gambar/report dan restart pada domain tujuan.
- [ ] Tetapkan rollback ke image sebelumnya dan titik pemulihan DB/media yang sudah diuji. Jangan membatalkan migration dengan penghapusan kolom/data saat rollback aplikasi.

## Preview development lokal — 6 November 2026

- [x] Volume database lama `lapor-ya-build_postgres_data` disalin ketika container sumber berhenti; sumber dipasang read-only dan tetap utuh.
- [x] Salinan persisten `lapor-ya-local_postgres_data` berjalan melalui container `lapor-ya-local-postgres`, port `127.0.0.1:55432`.
- [x] Backup database sebelum migrasi serta env lama disimpan privat di `backups/local-upgrade-2026-11-06T15-44-51-087Z/`; tidak masuk Git. Schema awal dua migrasi berhasil menjadi sepuluh; tiga tiket dan tiga komentar lama tetap tersedia.
- [x] Seed development additive menyediakan akun demo standar. Login `admin@example.com` memakai `SEED_PASSWORD` pada `.env.local`; akun lama dipertahankan.
- [x] Frontend `http://localhost:5173`, API `http://localhost:3000/api/v1`, health dan login/GET tickets/settings SLA/reports melalui proxy frontend merespons 200. Halaman login dibuka melalui browser.

Ini adalah preview development dengan data salinan, bukan deployment production. Storage gambar baru berada di `var/comment-images` privat dan di-ignore; database sumber lama belum memiliki tabel/lampiran gambar. `.env.local` menunjuk ke salinan tersebut. Untuk menjalankan ulang: `docker start lapor-ya-local-postgres`, lalu `npm run dev`. Jangan menjalankan proses kedua bila port 3000/5173 masih dipakai.

## Risiko yang diterima pada gate lokal

- Audit 6 November melaporkan tiga entri **low development-only** dari satu advisory `deepmerge` melalui Nest CLI/fork-ts-checker. Audit runtime 0 dan frontend full audit 0 pada periode itu. Advisory GHSA-gcqx-w48m-w2h4 ditarik pada 16 November. [Rekonsiliasi lintas snapshot](release-handoff/security-reconciliation.md)
- Riwayat role komentar existing tidak dapat direkonstruksi dari akun sekarang. SLA respons menandainya unknown dan mengecualikannya secara eksplisit. Prioritas/target saat laporan dibuka tetap digunakan; policy history bukan fitur yang tersedia.
- Storage gambar lokal dan kapasitas upload per proses sesuai satu backend/host. Multi-host perlu shared private storage dan pengujian kapasitas sebelum scale-out.
- Tidak ada uji beban production, Safari/Firefox, pembaca layar manual, atau paste native pada Windows/Linux. Property testing/RTL yang bertanda opsional tidak ditambahkan; suite API/browser nyata tetap dipertahankan.
- Pengujian HTTPS memakai sertifikat lokal disposable. Ini membuktikan jalur cookie/proxy, bukan validitas TLS pada domain organisasi.
