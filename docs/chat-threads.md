# Thread Chat

Menu **Chat** menampilkan tiga jenis thread: percakapan tiket, pesan pribadi, dan grup chat. Di desktop, daftar serta percakapan terbuka berdampingan. Di ponsel, percakapan tampil dalam satu panel dengan tombol kembali ke daftar.

| Jenis | Sumber dan akses |
| --- | --- |
| Percakapan tiket | Memakai data, komentar, kutipan, gambar, mention, dan izin tiket yang sudah ada. Balasan dari Chat terlihat juga di detail tiket. Perubahan properti tiket tetap dilakukan dari **Buka Detail Tiket**. |
| Pesan pribadi | Hanya dua anggota yang dapat membaca dan mengirim. Membuka kembali pasangan yang sama memakai thread yang sudah ada. |
| Grup chat | Buat grup lewat **Baru** di daftar grup. Tombol **Anggota** di header membuka daftar dan aksi anggota dalam panel yang bisa dilipat. Pemilik melihat tombol **Edit grup** dan **Hapus grup chat** di header. Anggota baru hanya melihat pesan sejak bergabung, termasuk ketika bergabung kembali. |

Tab **Belum dibaca** mencakup thread tiket yang belum dibaca dan percakapan mandiri. Badge navigasi menghitung percakapan mandiri aktif yang belum dibaca. Pesan pribadi dan grup mendukung teks hingga 4.000 karakter dan pembaruan berkala saat aplikasi terbuka. Riwayat dimuat per 50 pesan. Penulis dapat mengedit atau menghapus pesannya sendiri. Penghapusan mengosongkan isi asli dan mempertahankan posisi pesan di riwayat.

Pemilik dapat mengganti nama grup, menambahkan hingga total 20 anggota, mengeluarkan anggota, memindahkan kepemilikan ke anggota aktif, atau menghapus grup. **Keluar dari grup** hanya melepas akses akun yang keluar. Anggota lain tetap dapat membuka grup dan riwayatnya. Pemilik harus memindahkan kepemilikan sebelum keluar, termasuk ketika pemilik memiliki peran admin. Arsip hanya berlaku untuk akun yang mengarsipkannya dan tersedia lewat **Lainnya → Arsip**. Pesan pribadi memiliki **Hapus chat** di header. Ini menyembunyikan percakapan dari daftar pemanggil, sementara peserta lain tetap melihatnya. Pesan masuk berikutnya atau membuka ulang pesan pribadi yang sama akan mengembalikannya ke daftar.

Jika akun pemilik dinonaktifkan, anggota tetap dapat mengobrol dan mengelola arsip masing-masing. Fungsi khusus pemilik kembali tersedia setelah akun tersebut diaktifkan. Pindahkan kepemilikan sebelum menghapus akun pemilik dari pengelolaan pengguna.

Grup yang dihapus segera ditutup bagi seluruh anggota. Pemilik dapat membuka **Lainnya → Grup dihapus** dan memulihkannya selama 30 hari. Setelah tenggat, grup hilang dari daftar pemulihan dan API menolak pemulihan. Tenggat tersebut mengatur akses pemulihan. Penghapusan fisik riwayat dari database belum dijadwalkan.

Pemilik grup dapat menulis pengumuman dan menyematkan satu pesan di atas percakapan. Pesan tersemat mengikuti batas riwayat setiap anggota.

Anggota bisa membuat acara lewat **Kalender**. Jadwal memakai WIB, dan pengingat bisa diberikan kepada semua anggota aktif atau anggota terpilih. Lonceng notifikasi memeriksa pengingat secara berkala saat aplikasi terbuka dan saat dibuka kembali. Pengingat baru muncul selama acara belum berakhir. Pembuat acara dan pemilik grup dapat mengelola jadwal. Klik pengingat untuk membuka kalender grup pada bulan acara.

Tekan **Enter** untuk mengirim pesan pribadi atau grup dan **Shift+Enter** untuk menambah baris.

## Operasional

Migrasi `20261125000002_workspace_chat` membuat tabel thread, keanggotaan, dan pesan mandiri. Migrasi `20261125000003_chat_management` menambahkan pengelolaan dan menjaga riwayat anggota lama. Grup dari sebelum migrasi mendapatkan pemilik dari anggota aktif yang pertama mengirim pesan, atau anggota aktif pertama menurut ID jika belum ada pesan. Jika tidak ada anggota aktif, aturan yang sama berlaku pada anggota yang tersisa. Data sebelumnya tidak merekam siapa pembuat grup. Untuk pengujian dengan PostgreSQL sementara, jalankan `npm run build`, `npm run test:chat`, dan `npm run test:migrations`.

Endpoint chat mandiri tersedia di [kontrak API](api.md). Pemeriksaan akses berlaku juga untuk admin. Thread tiket memakai tabel dan alur tiket yang sudah ada.

## Verifikasi lokal

Build dan lint lulus. Suite Chat menguji sesi, isolasi anggota, duplikasi pesan, pencarian, penanda dibaca, riwayat, kirim ulang, pembuatan grup, dan balasan tiket yang terlihat dari dua halaman. Chrome memeriksa layout pada 1440, 768, 390, dan 320 px, termasuk fokus dan posisi tombol kirim pada ponsel. Suite regresi menjalankan 34 pemeriksaan integrasi, 6 pemeriksaan migrasi, 23 pemeriksaan komentar dan lampiran, serta 78 pemeriksaan alur utama.
