# Handoff kandidat rilis Lapor YA!

18 November 2026 · **GO untuk kandidat lokal yang diuji. NO-GO untuk produksi publik.**

| Urutan | Gate | Status dan syarat penutupan |
| --- | --- | --- |
| 1 · P0 | Identitas source dan image | **Terbuka.** Branch lokal `codex/audit-completion` berada di `c4a3917ad2a23eeebc6bb3f41c0a8985bc0d18a0` (6 November). Sejak commit fitur `0e4fae9`, dua commit setelahnya berisi dokumentasi. Bukti 18 November mengacu pada salinan workspace. Perbandingan cocok pada 160 berkas dalam cakupan yang diperiksa. Satu workflow berbeda dan dua template env belum dapat dibandingkan. Rilis butuh manifest source yang direview, full SHA, dan digest image beserta platform dan provenance. [Bukti lokal](../release-evidence/README.md) · [Identitas kandidat](hosted-ci-plan.md#identitas-kandidat-dan-remote) |
| 2 · P1 | Tujuan GitHub dan CI hosted | **Repo terverifikasi; gate CI terbuka.** GitHub mengonfirmasi `danday-git/laporya` privat, default branch disetel ke `main`, dan daftar branch kosong saat diperiksa. Workspace belum memiliki remote. Belum ada push, run, atau artifact hosted. Tutup dengan run sukses untuk SHA yang disetujui dan pemeriksaan artifact. [Rencana CI](hosted-ci-plan.md) |
| 3 · P1 | Keamanan dependency | **Rekonsiliasi npm selesai; persetujuan rilis terbuka.** Audit runtime tiga scope menghasilkan 0 entri. Full audit masih memiliki satu advisory high pada tooling. Owner perlu menyetujui kontrol dan batas waktu penerimaan risiko atau menunggu patch. Periksa SBOM dan advisory OS/runtime untuk digest deployment sebelum membuka trafik. [Rekonsiliasi dan bukti](security-reconciliation.md) |
| 4 · P0 | Validasi staging eksternal | **Terbuka.** Domain dan akses staging eksternal belum diberikan. Tutup dengan bukti TLS, proxy dan limit dua jaringan, sesi, izin media, persistensi, smoke, dan alert dari target dengan konfigurasi yang disetujui. [Rencana staging](external-deployment-plan.md) |
| 5 · P0 | Pemulihan dan kepemilikan | **Terbuka.** Restore lokal ke volume baru lulus. Backup off-host, restore dari salinan off-host, waktu pemulihan, serta penanggung jawab rilis dan rollback masih perlu dibuktikan. [Prosedur recovery](external-deployment-plan.md#backup-off-host-dan-latihan-rollback) |
| 6 · P0 | Persetujuan dan pembukaan trafik | **Terbuka.** Dibutuhkan persetujuan produksi tersendiri untuk target, SHA/digest, maintenance window, skenario rollback, dan hasil verifikasi. Lakukan smoke tertutup di konfigurasi produksi sebelum membuka trafik. |

Perbandingan memakai SHA-256 per berkas dari daftar Git dan berkas baru yang tidak di-ignore, dibatasi pada kedua aplikasi, `scripts/`, `tests/`, `.github/workflows/`, manifest/lockfile root, Compose, `.gitignore` dan template env. Env privat dikeluarkan. Digest daftar 160 berkas yang cocok (baris `<sha256>  <path>`, urutan path, diakhiri newline) adalah `ad7cc2c17055c8961d0861c8a06de5f37f0abe58093979ec5c17ac71a7d63283`. Salinan verifikasi tidak memuat `.env.example` root atau frontend. Workflow pada workspace menambah Tasks, audit runtime, dan Docker. Bukti Docker yang sudah ada mencatat hash media, enam pemeriksaan, dan 13 migrasi. Identitas commit dan image belum tercakup dalam laporan tersebut. [Laporan Docker lokal](../release-evidence/docker-report.json)

## Penanggung jawab dan persetujuan

| Peran | Penugasan | Keputusan |
| --- | --- | --- |
| Release owner | Nama dan kontak insiden menunggu penetapan | Menyetujui scope, identitas, jadwal, dan keputusan GO/NO-GO. Mencatat persetujuan eksplisit push dan produksi secara terpisah. |
| Rollback owner | Nama, kontak insiden, akses host, dan akses restore menunggu penetapan | Menjalankan rehearsal, memiliki akses image sebelumnya, dan berwenang menghentikan trafik atau memulai rollback ketika gate gagal. |
| Pemeriksa independen | Nama dan akun staging terbatas menunggu penetapan | Mengulang pemeriksaan pada target dan mencatat timestamp, hasil, serta bukti teredaksi yang dipakai kedua owner. |

- [ ] Catat pemilik, pemeriksa, target, maintenance window, waktu observasi, serta kanal eskalasi dan kriteria rollback.
- [ ] Cocokkan SHA, digest frontend/backend/PostgreSQL, platform, workflow run, dan bukti keamanan. Catat keputusan untuk advisory tooling yang masih terbuka.
- [ ] Setujui ekspektasi RPO/RTO dan cocokkan dengan rehearsal off-host. Pastikan titik pemulihan database dan media sebelum mulai migrasi.
- [ ] Dapatkan persetujuan deployment produksi untuk target dan versi tersebut. Setelah smoke pada origin produksi lulus dalam akses terbatas, catat keputusan membuka trafik.

Persiapan berikutnya adalah mengikat workspace yang sudah diverifikasi ke kandidat yang bisa direview pada GitHub. Setelah ada izin, jalankan CI pada SHA tersebut. Siapkan target eksternal secara paralel, kemudian verifikasi image dan lakukan rehearsal sebelum persetujuan produksi.
