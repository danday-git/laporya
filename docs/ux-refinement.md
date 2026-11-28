# Penyempurnaan UX Lapor YA!

Tanggal: 15 Oktober 2026. Scope: frontend aplikasi helpdesk yang sudah berjalan, sesuai masukan pengguna tentang konfirmasi tiket, dropdown, preview, dan kemudahan penggunaan.

## Arah dan tujuan

Helpdesk internal untuk karyawan dan tim IT, minimal dan profesional, ENERGY 1 / RHYTHM 2 / MOTION 1. Tujuannya membantu pengguna mengenali hasil tindakan dan memilih langkah berikutnya. Logo A, system sans, warna aksi biru, token semantik, dan ritme ruang dari implementasi sebelumnya dipertahankan.

## Perilaku yang diterapkan

| Bagian                | Perilaku dan alasan                                                                                                                                                                                                                                                                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tiket berhasil dibuat | Preview menampilkan konfirmasi beserta nomor server. Setelah ditutup, konfirmasi tetap di Tiket Saya sampai ditutup pengguna atau navigasi baru. Sukses tidak bergantung pada toast yang menghilang.                                                                                                                                                         |
| Preview tiket         | Nomor/judul dalam daftar, Ringkasan, dan Aktivitas membuka ringkasan berisi judul, status, prioritas, pelapor, petugas, kategori, waktu, dan deskripsi aktual. “Buka Detail Tiket” melanjutkan ke percakapan dan penanganan.                                                                                                                                 |
| Konteks navigasi      | Preview memakai parameter URL; filter dan pagination tetap tersimpan saat preview ditutup. Breadcrumb detail kembali ke halaman asal dengan label yang sesuai.                                                                                                                                                                                               |
| Modal                 | Escape, tombol tutup, dan klik backdrop menutup preview. Tab berputar dalam dialog dan focus kembali ke pemicu. Body scroll dikunci; isi preview dapat digulir, sedangkan tindakan tetap tersedia.                                                                                                                                                           |
| Dropdown              | Native select tetap menangani pilihan dan keyboard. Chevron berukuran 16 px, terpusat vertikal, dengan inset kanan 12 px dan ruang teks 40 px, konsisten pada semua layar.                                                                                                                                                                                   |
| Form tiket            | Hitungan karakter dan batas panjang menjelaskan ruang input. Petunjuk prioritas memakai dampak kerja. Draf ditandai belum dikirim, pulih setelah reload, dan dihapus setelah sukses.                                                                                                                                                                         |
| Submit berlangsung    | Field, Batal, dan Kirim dinonaktifkan saat request berjalan. Feedback menyatakan proses penyimpanan. Navigasi sukses tidak memicu peringatan draf.                                                                                                                                                                                                           |
| Filter                | Pilihan aktif ditampilkan sebagai kontrol yang dapat dihapus satu per satu. Tombol “Reset Filter” terlihat di bar filter saat filter aktif dan menghapus seluruh filter serta pencarian; tombol panah melingkar hanya memuat ulang data dan diberi tooltip “Muat ulang daftar tiket”. Filter lanjutan mencakup rentang tanggal dibuat, pelapor, dan petugas. |
| Notifikasi            | Tombol lonceng menampilkan jumlah belum dibaca. Inbox in-app memuat notifikasi perubahan tiket, balasan, dan mention; item membuka tiket terkait, dan pengguna dapat menandai satu atau semua notifikasi sebagai dibaca. Inbox diperbarui otomatis berkala.                                                                                                  |
| Mention               | Ketik `@` di composer untuk mencari pengguna atau grup. Admin mengelola grup divisi dari menu Grup Divisi. Mention grup mengirim satu notifikasi per anggota dan memberi mereka akses baca ke tiket yang dibagikan.                                                                                                                                          |
| Feedback detail       | Balasan terkirim dan properti tersimpan memiliki feedback di dekat tindakan. Error toast memakai ikon error dan bertahan sampai ditutup; timer sukses berhenti ketika hover atau focus.                                                                                                                                                                      |
| Pergantian halaman    | Judul tab mengikuti layar aktif. Focus berpindah ke main dan posisi scroll kembali ke atas ketika route halaman berubah.                                                                                                                                                                                                                                     |

Tambahan tindak lanjut: status baca disimpan per pengguna/versi dan ditampilkan dengan penanda biru serta teks, mengikuti sistem warna/typografi aplikasi. Preview mempertahankan status belum dibaca; detail menandai versi yang telah dimuat. Pengingat pribadi memiliki halaman/indikator jatuh tempo tersendiri dan tidak hilang ketika tiket dibaca. Bagian Tiket terkait menerima nomor, ID, atau URL serta tombol salin. Hubungan tampil pada kedua tiket tanpa menambah izin baca target. Form properti mempertahankan versi awal saat dirty supaya pembaruan latar tidak melewati penanganan konflik.

Menu Pengguna memakai empat kolom: nama/email dalam satu sel, peran, status, dan Edit/Hapus. Pencarian nama/email tersedia; pada ponsel baris berubah menjadi kartu sederhana. Status aktif dipindahkan ke form edit bersama email, peran, dan password opsional. Hapus memakai dialog yang menjelaskan bahwa akses berakhir tetapi riwayat tetap tersimpan.

Popup notifikasi dan saran mention menutup saat klik di luar, Escape, atau pilihan dijalankan. Notifikasi mengambil data terbaru ketika dibuka. Preview, form pengguna/kategori, konfirmasi, dan drawer navigasi memakai perilaku backdrop yang sama. Konfirmasi aplikasi menggantikan `window.confirm` untuk keluar, hapus grup, perubahan kategori, tutup tiket, refresh konflik, dan buang draf. Klik backdrop/Escape membatalkan konfirmasi; klik di dalam panel tetap bisa mengisi form. Saat request mutasi berlangsung, form dikunci agar hasil penyimpanan tidak kehilangan konteks. Peringatan native browser saat reload/menutup tab tetap mengikuti perilaku browser.

Validasi nama/email/password, anggota/nama grup, waktu pengingat, dan referensi kosong tampil dekat input. Pesan duplikat menjelaskan isian yang sudah digunakan dan meminta alternatif. Server mempertahankan penyebab kegagalan domain, seperti waktu pengingat yang lewat, token keamanan yang kedaluwarsa, atau tiket referensi yang tidak ditemukan. UI membedakan koneksi, timeout, dan masalah server tanpa menampilkan detail internal.

Jika browser menolak penyalinan clipboard, dialog Salin manual menjelaskan penyebab dan menyediakan teks readonly untuk dipilih/disalin. Dialog tersebut juga dapat ditutup dari backdrop atau Escape.

Semua data preview berasal dari endpoint detail yang sama dengan halaman detail. Employee tetap tidak dapat membuka tiket milik pengguna lain. Tidak ada endpoint atau mekanisme izin baru.

## Verifikasi

Hasil final dicatat pada [laporan verifikasi](verification.md), [report browser](../test-results/e2e-report.json), dan [Delivery Gate anti-slop](anti-slop-delivery.md). Suite `scripts/e2e.mjs` menguji receipt, submit tertunda, kegagalan POST, pemulihan draf, preview loading/error/retry/ownership, penutupan dan focus, filter, penyimpanan detail, serta layout pada 1440, 1024, 768, 390, dan 320 px.

Screenshot: [konfirmasi sukses](../test-results/screenshots/ticket-created-preview.png), [preview desktop](../test-results/screenshots/ticket-preview-1440.png), dan [preview mobile](../test-results/screenshots/ticket-preview-390.png). Dataset screenshot merupakan data pengujian pada database terisolasi yang dihapus setelah suite.

Pengujian memakai Chrome lokal, keyboard, pengukuran computed contrast, serta request nyata dan kegagalan yang sengaja dipicu. Safari/Firefox, pembaca layar fisik, dan usability study dengan pengguna belum dijalankan. Perbaikan ini tidak menyatakan hasil riset pengguna atau sertifikasi aksesibilitas.

## Pilihan tampilan Semua Tiket

Arah tetap minimal profesional, ENERGY 1 / RHYTHM 2 / MOTION 1. Nomor tiket biru, badge status, dan penanda belum dibaca menjadi penghubung empat tampilan; system sans, token warna/spacing, dan dialog yang ada dipakai kembali.

- Daftar mempertahankan tabel 20 tiket per halaman untuk pencarian dan pemeriksaan kolom.
- Kanban mengelompokkan kartu menjadi empat status, dengan drag desktop dan pilihan status untuk keyboard/mobile. Mutasi memakai version, sehingga edit bersamaan tidak ditimpa; close meminta konfirmasi.
- Timeline memakai batang rentang aktual dibuat sampai selesai/ditutup, atau hari ini bagi tiket aktif. Diagram tidak menambahkan due date, jadwal rencana, atau dependensi yang belum ada pada data produk. Bar membuka preview.
- Detail/Alur menyediakan daftar pilihan, deskripsi/properti ringkas, posisi workflow dan riwayat status sebenarnya. Reopen muncul sebagai event tersendiri. Buka Detail mengembalikan konteks ke tampilan dan pilihan tiket yang sama.

Tampilan selain Daftar memuat maksimal 100 tiket per halaman dan tetap menyediakan navigasi halaman. Jumlah tiap kolom Kanban adalah jumlah pada halaman itu; total hasil filter tetap ditampilkan. Pencarian/filter sama di semua view, pilihan disimpan dalam URL, dan reset hanya menghapus filter. Diagram melebar di region scroll berlabel; halaman tetap fit pada ponsel. Preview/Alur ringkas tidak otomatis menghapus status belum dibaca.

## Konsistensi visual dan operasional

Penyempurnaan 15 Oktober 2026 menerapkan token netral slate, teks bersama yang lebih terbaca, strip metrik, header yang ringkas, filter lanjutan yang tidak memakan baris saat tertutup, serta pemilih tampilan native pada mobile. Detail mengikuti urutan baca percakapan lalu properti dan menyediakan tautan Penanganan di mobile. Seluruh dialog berbagi area isi yang dapat digulir dan footer terpisah; preview tidak lagi memakai scroll deskripsi tersendiri. Ringkasan validasi berfungsi pada login, pembuatan tiket, pengguna, kategori dan grup, dengan aturan validasi/submit existing tetap berlaku.

Rincian audit, prioritas, pengecualian dan bukti ada di [audit UI/UX](ui-ux-audit.md); token berada di [keputusan desain](design-decisions.md).
