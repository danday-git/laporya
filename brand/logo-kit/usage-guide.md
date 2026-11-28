# Lapor YA! — panduan logo A

**Respons Jelas** menggunakan centang yang menyatu dengan sisi kanan bingkai percakapan. Bentuk dan tulisan mempertahankan karakter sederhana dari putaran pertama. Nama ditulis **Lapor YA!**, dengan huruf YA kapital dan tanda seru.

## File yang digunakan

- `masters/lapor-ya-horizontal-color.svg`: logo utama untuk header aplikasi dan dokumen.
- `masters/lapor-ya-stacked-color.svg`: susunan vertikal untuk bidang tinggi.
- `masters/lapor-ya-symbol-color.svg`: simbol utama, mulai 32 px.
- `masters/lapor-ya-symbol-small.svg`: gambar yang disederhanakan untuk 16–31 px; bingkai lebih tebal dan ekor lebih ringkas.
- `masters/lapor-ya-wordmark-color.svg`: tulisan tanpa simbol, jika simbol sudah tampil di tempat yang sama.
- Akhiran `ink`, `black`, dan `white`: satu warna gelap, hitam, dan putih. Simbol putih mempunyai koreksi optik pada ketebalannya.
- `digital/`: PNG transparan; simbol 1024 px, logo lainnya 1600 px lebar.
- `web/`: favicon ICO/SVG/PNG, ikon aplikasi, Apple touch icon, ikon maskable, manifest, serta contoh tag HTML. Sesuaikan jalur aset dan pilihan manifest dengan aplikasi.

Semua huruf logo berupa path SVG yang dibuat secara geometris. Tidak ada font eksternal, gambar raster, efek, atau stroke dalam master. SVG adalah sumber utama; jangan memperbesar PNG untuk cetak.

## Ukuran dan ruang bebas

Jaga ruang kosong minimum **x**, setara tebal bingkai simbol. Pada master simbol 256 unit, x = 28 unit. Ukur ruang bebas dari tepi gambar logo, bukan dari tepi kanvas SVG. Tambahkan padding pada layout bila padding bawaan file belum mencukupi.

| Penggunaan | Ukuran minimum yang dianjurkan |
|---|---:|
| Logo horizontal | 180 px lebar / 35 mm cetak |
| Logo vertikal | 180 px lebar / 35 mm cetak |
| Tulisan saja | 140 px lebar / 28 mm cetak |
| Simbol utama | 32 px kanvas / 8 mm cetak |
| Simbol kecil / favicon | 16 px kanvas |

Ukuran kecil adalah batas praktis untuk layar yang diperiksa, bukan jaminan semua media cetak. Lakukan proof untuk bahan dan teknik cetak yang dipilih.

## Warna

| Warna | HEX | RGB | CMYK perkiraan |
|---|---|---|---|
| Biru utama | #2563EB | 37, 99, 235 | 84, 58, 0, 8 |
| Tinta gelap | #0F172A | 15, 23, 42 | 64, 45, 0, 84 |
| Putih | #FFFFFF | 255, 255, 255 | 0, 0, 0, 0 |
| Latar terang | #F8FAFC | 248, 250, 252 | 2, 1, 0, 1 |

CMYK adalah konversi matematis awal, tanpa profil cetak. Pantone belum ditetapkan; tentukan dengan swatch fisik dan proof percetakan. Gunakan HEX/RGB untuk layar.

Gunakan versi berwarna pada putih atau #F8FAFC. Gunakan versi putih pada #0F172A atau #2563EB. Untuk foto, tempatkan logo pada bidang warna polos. Jangan meregangkan, memutar, menambah bayangan, mengubah jarak simbol–tulisan, atau memakai centang saja sebagai pengganti simbol.

## Pemeriksaan dan batasnya

SVG telah diaudit; tidak ditemukan error struktural pada master. Gambar diperiksa setelah dirender, termasuk tampilan satu warna, putih di latar gelap, dan simbol kecil pada 16, 20, 24, 32, 48, dan 64 px. Audit otomatis adalah pemeriksaan teknis, bukan sertifikasi kualitas atau kepemilikan.

**Kemiripan visual dan pemeriksaan merek:** motif bubble–centang sudah digunakan oleh berbagai pihak. Geometri ini dikembangkan dari konsep A yang dibuat untuk proyek ini, tetapi belum melalui reverse-image search dengan unggahan gambar atau pemeriksaan merek terdaftar/permohonan di PDKI. Perbedaan gambar tidak otomatis memastikan aman secara merek; persamaan pada pokoknya dengan merek lain untuk barang/jasa sejenis tetap relevan. Lihat [penjelasan DJKI](https://www.dgip.go.id/artikel/detail-artikel-berita/merek-sama-jenis-produk-beda-tetap-bisa-didaftarkan?kategori=pengumuman). Sebelum penggunaan komersial atau pengajuan merek, lakukan penelusuran nama dan simbol untuk kategori jasa yang sesuai.

Presentasi berisi contoh penerapan, bukan tampilan aplikasi yang sudah diterapkan. Tagline merupakan contoh teks presentasi.
