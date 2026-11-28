# Lapor YA! · Design System

## Arah visual

Gunakan karakter helpdesk yang tenang dan teratur. Pertahankan sidebar navy, permukaan abu kebiruan, dan satu warna biru yang menunjuk tindakan utama atau pilihan aktif. Status tetap memuat teks, dan bila relevan ikon, supaya antrean bisa dipindai cepat. Bahasa mengikuti preferensi ID atau EN dan isi buatan pengguna tetap apa adanya.

| Elemen | Aturan |
| --- | --- |
| Warna | Brand `#2659d1`, hover `#2048ae`, nav `#15243a`, ink `#162033`, teks sekunder `#526071`, permukaan `#fff`, latar `#f7f8fa`. Pasangan success, warning, danger didefinisikan di token runtime. |
| Tipografi | System UI dengan dasar 14 px. Metadata 12–13 px, isi 14 px, subjudul 16 px, heading login 27 px, heading halaman 32 px. Gunakan angka tabular saat nilai dibandingkan. |
| Jarak dan bentuk | Skala jarak 4/8/12/16/24/32 px. Radius kontrol 8, panel 12, dialog besar 14 px. Panel memakai garis pemisah ringan; shadow dipakai pada lapisan yang terangkat. |
| Kontrol | Tinggi standar 40 px, ringkas 34 px, kontrol sentuh utama 44 px. Primary untuk tindakan utama, secondary untuk alternatif, destructive untuk tindakan yang menghapus. Fokus terlihat dengan outline 2 px. |
| Konten | Judul menyebut pekerjaan pengguna. Aksi utama berdekatan dengan judul. Bantu teks kosong menyebut apa yang bisa dilakukan. Feedback sukses, loading, dan gagal punya teks sendiri. |
| Responsif | Drawer menggantikan sidebar pada 1023 px dan lebih kecil, sekaligus memperbesar area tekan. Grid dashboard lebar mulai 1360 px. Horizontal scroll berada di dalam area terfokus seperti Timeline. |
| Motion | 120 ms untuk batas dan efek kecil. Pergantian warna tombol perlu serempak supaya kontras teks terjaga. Reduced motion mengikuti preferensi sistem. |

Token runtime dan aturan pemakaian tercatat di [DESIGN-TOKENS.md](DESIGN-TOKENS.md).

## Inventaris komponen

| Pola | Sumber yang digunakan | Pemakaian |
| --- | --- | --- |
| Halaman dan navigasi | `components/shell.tsx`, `PageHeader` | Landing sesuai role; area aplikasi memiliki satu heading utama, skip link dan drawer. |
| Tombol, input, select | `.button`, `.icon-button`, `Field`, `ValidationSummary` | Label terlihat atau nama aksesibel. Hubungkan pesan validasi ke field. Tombol ikon memiliki accessible name. |
| Dialog dan drawer | `Modal`, `ConfirmationProvider`, Shell drawer | Nama dialog, fokus masuk dan kembali, Escape, serta aksi Batal. Konfirmasi hanya untuk dampak penting. |
| Tabel dan paging | `TicketTable`, `.pagination`, `TicketViews` | Kolom bisa dipindai, paging mengikuti filter, versi mobile menjaga label data. |
| Status, prioritas dan penanda waktu | `Badge`, `UnreadLabel`, `.task-tag` | Label tetap terbaca saat tanpa warna. Angka dan waktu berbaris untuk perbandingan. |
| Feedback dan notifikasi | `Loading`, `ErrorState`, `Empty`, `SuccessNotice`, `Toasts`, `NotificationButton` | Error tampil di dekat pekerjaan pengguna, dengan aksi pemulihan bila tersedia. Inbox dapat dibuka dan ditutup lewat keyboard. |
| Percakapan dan media | `CommentComposer`, `QuoteBlock`, `AttachmentGallery`, `TicketPreview` | Pisahkan isi, kutipan, dan lampiran dengan hierarki visual. Gambar sensitif tetap disajikan lewat API privat. |

## Referensi arah visual

Gunakan pola yang terlihat pada [Login](phase-0-baseline/desktop-login.png), [Semua Tiket](phase-0-baseline/desktop-all-tickets.png), dan [Preview](phase-0-baseline/mobile-ticket-preview.png) sebagai titik pembanding. Login punya satu tindakan utama, daftar menempatkan subjek dan status pada urutan pindai pertama, dan dialog menangani fokus tanpa menghilangkan konteks. Referensi adalah tangkapan aplikasi dengan data fiktif.
