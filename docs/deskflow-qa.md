# Adaptasi DeskFlow di Lapor YA!

## Cakupan implementasi

| Acuan DeskFlow | Implementasi Lapor YA! |
| --- | --- |
| Sidebar terang dan header workspace | Navigasi mengikuti peran. Header menyediakan pencarian tiket, pengingat, notifikasi, dan aksi **Buat Tiket**. Pada layar kecil, navigasi memakai dialog dan pencarian tetap tersedia. |
| Ringkasan operasional | Strip metrik, grafik tiket masuk dan selesai dengan periode 7, 14, atau 30 hari, tabel data, dan distribusi prioritas tiket aktif. Tiket terbaru dan aktivitas memakai data server yang sama dengan sebelumnya. |
| Antrean tiket | Tampilan daftar, Kanban, Timeline, dan Detail tetap memakai filter URL, urutan, filter tersimpan, pagination, serta batas akses yang sama. Kontrol antrean dirapatkan dan pencarian dapat dimulai dari header. |
| Panel tiket | Preview terbuka dari sisi kanan pada desktop dan tablet. Pada ponsel, preview memakai dialog yang muat di layar. Detail tetap menjadi tempat membuka percakapan, lampiran, aktivitas, dan properti penanganan. |
| Tasks, pengingat, laporan, dan administrasi | Seluruh halaman menerima navigasi dan header baru melalui layout bersama. Form, daftar, ekspor, dan aksi tetap memakai data serta aturan dari aplikasi. |

React, React Router, TanStack Query, React Hook Form, Zod dan CSS yang sudah dipakai tetap menjadi dasar frontend. NestJS dan PostgreSQL menghitung grafik melalui endpoint ringkasan yang sama, dengan tambahan parameter `days` opsional dan field `activeByPriority`. Perubahan ini tidak memerlukan migrasi database.

Rancangan DeskFlow juga menampilkan chat terpisah, knowledge base, status kehadiran, public tracker, dan aksi massal. Itu merupakan fitur produk di luar adaptasi ini. Percakapan tiket dan mention yang sudah tersedia tetap menjadi alur kolaborasi. Login tidak mempunyai padanan di HTML referensi.

Untuk tahap setelah adaptasi awal ini, lihat [Thread Chat](chat-threads.md).

## Lingkungan QA

Chrome melalui Playwright dengan viewport 1440, 1024, 768, 390, dan 320 px. Tes yang menulis data memakai PostgreSQL sementara dengan data seed dan penyimpanan lampiran terpisah. Pemeriksaan visual juga dilakukan pada aplikasi pengembangan yang berjalan di localhost.

Tangkapan hasil ada di `test-results/deskflow/`. Build, lint, dan log suite di direktori yang sama dibuat oleh pemeriksaan lokal. Safari, Firefox, pembaca layar langsung, dan deployment publik tidak termasuk dalam putaran ini.

## Hasil pengujian

| Skenario atau suite | Status | Bukti |
| --- | --- | --- |
| Build TypeScript, bundel frontend, dan lint frontend/backend | PASS | `build.log`, `lint.log` |
| Unit backend | PASS | 169 tes dari 16 file |
| API dan database | PASS | 34 pemeriksaan. Volume 7, 14, dan 30 hari cocok dengan rentang UTC. Prioritas aktif cocok dengan hitungan SQL, rentang yang tidak didukung ditolak, dan role employee tidak dapat membaca ringkasan. `integration.log` |
| Alur utama end-to-end | PASS | 78 pemeriksaan untuk login/register, pencarian per peran, grafik, tiket dan preview, percakapan, navigasi, administrasi, dan lima ukuran layar. Retest lulus setelah mengurutkan penutupan dialog sebelum mengisi pencarian dan memilih kontrol formulir yang tepat. `e2e.log` |
| Empat tampilan tiket | PASS | 17 pemeriksaan mencakup filter, transisi status, pagination di atas 100 tiket, layout kecil, dan URL fallback. `views.log` |
| UI, aksesibilitas, dan responsivitas | PASS | 17 pemeriksaan. 14 rute dicek pada kelima viewport untuk kontras, label kontrol, dan overflow. Navigasi keyboard, dialog, mobile view picker, landscape, dan reduced motion ikut diuji. `ui.log` |
| Pengguna, kategori, dan grup | PASS | 21 pemeriksaan termasuk CRUD, validasi, dialog, otorisasi, dan pemulihan fokus. `users.log` |
| Notifikasi, tautan tiket, dan pengingat | PASS | 11 pemeriksaan dengan penyimpanan nyata, pembatasan akses, serta aksi pada ponsel. `followup.log` |
| Percakapan, mention, dan lampiran | PASS | 23 pemeriksaan termasuk kutipan, gambar, upload gagal, pemulihan, izin, dan pencegahan duplikasi. `comments.log` |
| Pengaturan, SLA, laporan, bahasa, dan tiket baru | PASS | 16 pemeriksaan termasuk draft, filter tersimpan, penggantian bahasa, CSV, dan perhitungan laporan. `completion.log` |
| Tasks | PASS | 4 pemeriksaan untuk privasi antar akun, timer setelah reload atau pergantian task, pengingat dan fokus, serta rentang tanggal dan ekspor sesuai WIB. `tasks.log` |
| Render 30 hari, error grafik, dan pencarian di ponsel | PASS | Chrome memuat data aktual, menampilkan ulang 14 baris setelah kegagalan HTTP 503 yang disimulasikan, serta membuka hasil pencarian setelah tombol ditekan. |

## Temuan yang diperbaiki

- Pencarian di toolbar sekarang memiliki tombol yang bisa diklik dan diarahkan ke antrean yang sesuai peran. Suite yang berinteraksi dengan filter daftar memakai nama aksesibel kolom yang tepat, karena toolbar dan filter memiliki dua tujuan berbeda.
- Slot pemilih periode diringkas di ponsel agar kontrol grafik tetap muat dan petunjuk pencarian di header terbaca.
- Ringkasan, tiket aktif, dan kontrol periode tetap tampil jika pemuatan rentang baru gagal. Pengguna dapat mengulang pemuatan dari grafik.
- Daftar tiket tetap berada di tempat ketika membuka preview. Preview memakai dialog yang sama untuk menahan fokus, menutup lewat Escape atau backdrop, dan mengembalikan fokus ke pemicu.

Pemeriksaan desain otomatis mencatat satu catatan visual pada pola grid di panel login yang sudah ada. Panel tersebut mengikuti referensi login yang sebelumnya dipilih dan berada di luar cakupan DeskFlow.
