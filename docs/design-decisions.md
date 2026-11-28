# Keputusan implementasi

Baseline aktif: `.kiro/specs/lapor-ya-helpdesk/{requirements,design,tasks}.md`, dibuat pengguna setelah spec UI awal. PRD terbaru digunakan untuk empat status, prioritas saat create, nomor HD, dan larangan internal notes pada MVP.

## Direction read

Antarmuka helpdesk internal untuk karyawan dan tim IT, bahasa visual minimal dan profesional, ENERGY 1 / RHYTHM 2 / MOTION 1. Ringkasan memadukan kartu kecil, grafik, aktivitas dan tabel karena masing-masing membantu keputusan operasional; form dan detail mempertahankan fokus pada satu pekerjaan.

Anti-slop diterapkan dalam mode DURING sesuai pilihan pengguna pada 14 Oktober 2026. Skill core dibaca dari repositori yang diminta; tidak mengubah AGENTS.md atau memasang aturan global.

- Logo: gunakan A yang sudah dipilih pengguna; tidak membuat simbol atau foto profil baru.
- Warna: biru aksi #345DCE dari PRD terbaru memisahkan tindakan dari informasi; warna logo tetap dari master #2563EB.
- Layout: sidebar 232 px memberi posisi menu yang konsisten; content mempunyai lebar fleksibel untuk tabel dan form.
- Typography: system sans memperjelas teks 14–16 px tanpa bergantung unduhan font; wordmark tetap SVG.
- Spacing: 8 px sebagai ritme dasar; gap 24 px memisahkan kelompok pekerjaan, gap 8–12 px menghubungkan kontrol terkait.
- Card: border memisahkan data; bayangan hanya untuk dialog/toast yang berada di atas konten.
- Badge: teks, ikon dan warna menyatakan status/prioritas, bukan label pemasaran.
- Ikon Lucide: dipilih oleh stack pengguna; ticket, kategori, tim, aktivitas dan pengaturan menyatakan tujuan menu. Tidak memakai sparkle/magic atau panah dekoratif.
- Motif identitas: bahasa laporan yang langsung, nomor tiket biru yang dapat dibuka, dan percakapan dengan respons berurutan menjadi pola yang berulang pada daftar/detail/feed.
- Light mode: ditetapkan oleh PRD dan foto referensi untuk kegiatan kantor; tidak menampilkan toggle tema yang belum diminta.
- Motion: hanya feedback hover/loading, tanpa animasi masuk atau scroll; reduced motion menghilangkan gerakan.
- Demo: akun/tiket contoh hanya melalui seed dan ditandai Data contoh; semua statistik tetap dihitung dari database.
- Durasi sesi: 8 jam dari Requirement 1.4 mengalahkan teks task/desain yang menyebut 24 jam.
- Rata-rata kosong: teks “Belum ada data” mempertahankan arti null dari task tanpa memakai tanda dash dalam copy UI baru, sesuai anti-slop.
- Mobile: tabel memakai area scroll horizontal di dalam card sesuai task 8.1; dokumen UI lama yang memakai kartu mobile tidak menjadi baseline terbaru.
- Implementasi komponen: stack React/Nest dan scaffold Tailwind dipertahankan; komponen produk dibangun dengan HTML semantik dan token CSS agar dimensi referensi dapat dikontrol langsung.
- Password: hanya Argon2id dipakai; dependensi bcrypt yang tidak digunakan dihapus agar tidak membawa dua mekanisme hashing.
- API tambahan: `/team`, `/activities`, dan `categories?all=true` menyediakan data bagi layar pendukung dengan pemeriksaan role.
- Integritas: kolom version mencegah overwrite mutasi bersamaan; tabel audit_logs menyimpan perubahan user/kategori yang tidak punya ticket_id.

Ukuran dan hitungan dalam dokumen desain adalah target atau definisi, bukan bukti bahwa UI telah lolos. Bukti disimpan terpisah pada laporan verifikasi.

## Revisi UX 15 Oktober 2026

- Receipt dan pesan sukses yang menetap: pengguna harus mengetahui bahwa laporan tersimpan meskipun toast tidak sempat terbaca.
- Preview di seluruh tautan tiket pada daftar, Ringkasan, dan Aktivitas: ringkasan mempercepat membaca konteks; detail tetap menjadi tempat percakapan dan penanganan.
- Parameter URL preview dan breadcrumb halaman asal: filter, posisi pagination, dan tujuan kembali tidak hilang saat membaca tiket.
- Isi modal dapat digulir dengan tindakan tetap terlihat: pengguna mobile dapat membuka detail atau menutup preview tanpa mencari tombol di bawah deskripsi panjang.
- Chevron native select dengan ukuran/inset tetap: posisi konsisten tanpa mengganti perilaku keyboard bawaan platform.
- Counter, petunjuk dampak prioritas, dan label draf: memberi tahu batas input serta perbedaan draf lokal dan tiket yang sudah dikirim.
- Field dinonaktifkan saat submit dan navigasi berjalan setelah state sukses: mencegah klik ganda, perubahan draft saat request, serta peringatan meninggalkan draf setelah tiket tersimpan.
- Feedback tersimpan di dekat composer/properti: keberhasilan dapat dibaca di tempat tindakan terjadi; error tidak menghilang sebelum dibaca.
- Focus dialog dan route: keyboard tidak masuk ke halaman di belakang modal, dan kembali ke pemicu setelah modal ditutup.

Detail scope dan perilaku ada pada [penyempurnaan UX](ux-refinement.md). Arah, palette, font, motif nomor HD, dan dials tetap mengikuti direction read di atas.

## Penyempurnaan sistem visual dan komponen bersama

Arah **Operational clarity** menerapkan panduan UI UX Pro Max untuk SaaS minimal, dengan audit Vercel Web Interface Guidelines. Panduan dipakai sesuai pekerjaan helpdesk: pola hero pemasaran, aksen oranye, scroll reveal dan unduhan font tidak dipakai. Fondasi CSS produk tetap menjadi sumber styling; scaffold Tailwind yang tidak aktif tidak diimpor atau dimigrasikan.

| Token / aturan        | Nilai dan tujuan                                                                                                                                                                 |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Teks utama / sekunder | `--ink #17243B`, `--muted #526174`; metadata tetap terbaca                                                                                                                       |
| Primary / accent      | `--brand #345DCE`, hover `#264AAD`, soft `#EAF0FF`, teks putih; accent memakai biru yang sama                                                                                    |
| Secondary / permukaan | `--secondary #F1F4F8`, surface putih, background `#F6F8FB`                                                                                                                       |
| Border                | Pemisah `#E2E7EF`; batas input `#8794A5` lebih jelas daripada pemisah dekoratif                                                                                                  |
| Success               | `#166534` / `#EAF7EE`                                                                                                                                                            |
| Warning               | `#8A4B0B` / `#FFF4E2`                                                                                                                                                            |
| Error                 | `#B42318` / `#FFF0EE`                                                                                                                                                            |
| Typography            | Sans sistem; skala shared 12/13/14/16/26 px berbasis rem pada root 14 px, root mobile 16 px; heading 650, label/aksi 600, metadata 400–550, line-height 1.5–1.75                 |
| Spacing               | 4/8/12/16/24/32 px melalui `--space-1` sampai `--space-6`; 24 px antar section, 8–12 px antarkontrol                                                                             |
| Radius / elevasi      | 6 px kontrol, 8 px panel, 12 px dialog; shadow hanya untuk overlay; tidak menambahkan shadow pada kartu data                                                                     |
| Ukuran kontrol        | 40 px desktop, aksi kecil 34 px, ikon 36 px; minimal 44 px pada layout tablet/mobile existing                                                                                    |
| Breakpoint            | 1200 px grid metrik/overview, 1023 px drawer/touch, 767 px form/selection mobile, 359 px kontrol sempit menjadi satu kolom; tabel dan diagram tetap dalam scroll region berlabel |
| Motion / state        | Transisi border/hover singkat 120 ms; perubahan warna tombol pending langsung agar tidak melewati kontras rendah; preferensi reduced-motion tetap dihormati                      |

Header workspace dan aksi disatukan; breadcrumb statis berulang dihilangkan, sedangkan breadcrumb kembali ke daftar/filter dipertahankan. Metrik menggunakan satu strip. Form, tabel, badge, feed, Kanban, timeline, detail dan administrasi mengikuti token yang sama. Pilihan view mobile memakai select native; semua opsi dan filter tetap tersedia.

Dialog memakai slot isi yang dapat digulir dan slot footer terpisah. Tombol submit di footer terhubung ke form lewat atribut HTML `form`, sehingga React Hook Form/Zod dan submit Enter tetap berjalan. Fokus tidak tertutup header/footer pada layar kecil. Preview memakai satu area scroll untuk seluruh isi, tanpa scroll deskripsi bersarang.

Ringkasan validasi memfokuskan daftar field bermasalah setelah submit gagal, dengan tautan ke field dan error inline tetap tersedia. Tab detail mendukung panah, Home dan End. Percakapan mendahului properti pada mobile sesuai urutan DOM; tautan Penanganan menuju kontrol existing. Penghapusan pengingat memerlukan konfirmasi dan memberi feedback sukses.

Pengecualian fokus: `main` adalah target programatis route/skip-link, bukan kontrol interaktif, sehingga tidak diberi garis yang mengelilingi seluruh halaman. Semua kontrol interaktif tetap memiliki indikator focus-visible; pembungkus pencarian menampilkan pengganti outline input melalui focus-within.
