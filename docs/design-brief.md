# DESIGN.md — Lapor YA!

> **Status:** Product & UI/UX design brief · v1.0  
> **Nama produk:** **Lapor YA!** *(working name; belum dinyatakan lolos pemeriksaan merek)*  
> **Kategori:** Lightweight Helpdesk / Internal Service Desk  
> **Target pengguna:** Karyawan, tim support, dan admin/manajer perusahaan  
> **Prinsip utama:** **Kesederhanaan bagi pengguna, keteraturan bagi tim support.**

---

## 1. Ringkasan Produk

**Lapor YA!** adalah platform helpdesk ringan yang membantu perusahaan menerima, mengelola, memantau, dan menyelesaikan permintaan bantuan dalam satu tempat. Aplikasi ini dirancang untuk menggantikan alur pelaporan informal yang mudah tercecer di percakapan, telepon, atau pesan pribadi dengan proses yang sederhana, transparan, dan terdokumentasi.

Fokus awalnya adalah kebutuhan **IT Support** di perusahaan kecil dan menengah. Secara bertahap, pola kerjanya dapat diperluas ke **HR**, **General Affairs**, dan layanan internal lain tanpa mengubah pengalaman dasar pengguna.

**Positioning:**

> Lapor YA! is a lightweight helpdesk platform that makes reporting easy, support work organized, and issue progress clear to everyone involved.

**Bukan tujuan produk:** menjadi sistem ITSM enterprise dengan fitur sebanyak mungkin sejak hari pertama.

## 2. Filosofi dan Narasi Merek

### Filosofi inti

> **Setiap masalah layak didengar. Setiap laporan perlu arah yang jelas. Setiap penyelesaian harus bisa ditelusuri.**

Masalah kecil pun dapat menghambat pekerjaan ketika tidak ada saluran pelaporan yang jelas. Banyak karyawan tidak membutuhkan sistem yang rumit; mereka hanya ingin tahu **ke mana harus melapor, siapa yang menangani, dan bagaimana perkembangannya**.

Di sisi lain, tim support membutuhkan cara untuk menyusun prioritas, berbagi konteks, dan mendokumentasikan pekerjaan tanpa bergantung pada ingatan atau percakapan yang tersebar.

**Lapor YA!** hadir untuk mempertemukan kedua kebutuhan tersebut: pengalaman melapor yang terasa ringan bagi karyawan, serta alur kerja yang terstruktur dan dapat dipertanggungjawabkan bagi tim support.

### Manifesto produk

> **Ada kendala? Lapor YA!**
>
> Karena sebuah masalah tidak seharusnya hilang di antara pesan yang menumpuk. Melapor harus mudah, perkembangan harus terlihat, dan penanganan harus memiliki arah.
>
> Lapor YA! membantu setiap orang menyampaikan kendala tanpa proses yang membingungkan, sekaligus membantu tim support bekerja lebih tertata. Dari laporan pertama hingga masalah selesai, informasi penting tersimpan di satu tempat.
>
> **Sederhana untuk melapor. Jelas untuk dipantau. Teratur untuk ditangani.**

### Janji produk

1. **Mudah melapor** — Karyawan dapat menjelaskan masalah tanpa memahami istilah teknis.
2. **Jelas perkembangannya** — Status dan tindak lanjut dapat dipantau tanpa perlu terus menanyakan kabar.
3. **Tertata penanganannya** — Tugas, prioritas, penanggung jawab, dan riwayat pekerjaan berada dalam satu alur.

Janji ini adalah **arah desain dan pengembangan**, bukan klaim bahwa performanya telah dibuktikan melalui riset pasar.

### Tagline dan pesan utama

| Kebutuhan | Copy utama |
|---|---|
| Nama merek yang tampil | **Lapor YA!** |
| Ajakan utama | **Ada kendala? Lapor YA!** |
| Tagline bahasa Indonesia | **Setiap masalah tercatat. Setiap solusi terarah.** |
| Tagline ringkas bahasa Inggris | **Every Issue Matters.** |
| Prinsip pengalaman | **Simple to Report. Easy to Manage. Clear to Resolve.** |
| Prinsip internal tim | **Kesederhanaan bagi pengguna, keteraturan bagi tim support.** |

**Panduan:** gunakan satu headline utama per halaman. Jangan menumpuk semua tagline sekaligus di antarmuka.

## 3. Tujuan Produk dan Indikator Keberhasilan

### Tujuan

- Menyediakan jalur pelaporan resmi yang mudah digunakan.
- Membuat status, penanggung jawab, dan tindak lanjut setiap tiket lebih jelas.
- Mengurangi laporan yang tercecer dan kebutuhan menanyakan progres melalui chat pribadi.
- Membantu tim support mengelola antrean, prioritas, dan dokumentasi troubleshooting.
- Memberi admin gambaran operasional berdasarkan data tiket yang benar-benar tercatat.

### Metrik evaluasi *setelah* produk digunakan

- Jumlah tiket masuk, aktif, selesai, dan ditutup per periode.
- Persentase tiket yang sudah memiliki penanggung jawab.
- Waktu dari pembuatan tiket sampai respons pertama (jika peristiwa respons dicatat).
- Waktu penyelesaian berdasarkan timestamp yang valid.
- Jumlah tiket dibuka kembali dan masalah berulang.

**Tidak boleh:** menampilkan angka performa rekaan, persentase kepuasan palsu, atau janji SLA tanpa fitur dan data yang mendukung.

## 4. Target Pengguna dan Hak Akses

| Peran | Kebutuhan | Kemampuan utama |
|---|---|---|
| **Pelapor / Employee** | Melapor cepat dan mengetahui perkembangan | Membuat tiket; melihat tiket milik sendiri; memberi balasan; mengunggah lampiran; menerima perkembangan; mengonfirmasi penyelesaian bila fitur tersedia |
| **Agent / IT Support** | Menangani permintaan secara efisien | Melihat tiket sesuai kewenangan; mengambil/ditugaskan tiket; menetapkan prioritas sesuai izin; memperbarui status; membalas; menulis catatan internal; mendokumentasikan solusi |
| **Admin / Manager** | Mengatur layanan dan memantau operasional | Mengelola anggota/kategori; mengatur penugasan; melihat dashboard dan laporan sesuai kewenangan; meninjau riwayat aktivitas |

**Prinsip keamanan:** data tiket hanya terlihat sesuai hak akses. Jangan mengandalkan penyembunyian elemen UI saja; pembatasan juga wajib berlaku di sisi server/API.

## 5. Prinsip Desain Pengalaman (UX)

1. **Report first, complexity later.** Form pelaporan hanya meminta data yang benar-benar dibutuhkan untuk mulai menangani masalah.
2. **Clarity over decoration.** Pengguna harus langsung memahami apa yang terjadi dan apa langkah selanjutnya.
3. **Status is a promise of visibility.** Tampilkan status terakhir, pembaruan relevan, dan pihak yang menangani jika tersedia.
4. **One task, one clear action.** Setiap halaman memiliki tindakan utama yang menonjol.
5. **Friendly but professional.** Bahasa ramah tanpa terkesan kekanak-kanakan atau berlebihan.
6. **Design for both sides.** Antarmuka pelapor dioptimalkan untuk kemudahan; antarmuka agent untuk efisiensi kerja.
7. **Accessible by default.** Mudah digunakan dengan keyboard, pembaca layar, dan di layar kecil.
8. **Essential-first.** Jangan menambahkan kompleksitas enterprise sebelum ada kebutuhan nyata.

## 6. Alur Produk Utama

**Alur komunikasi brand:** `Report → Assign → Resolve → Track`.

**Alur operasional produk:**

```text
Karyawan membuat laporan
        ↓
Tiket tercatat dan menerima nomor referensi
        ↓
Tiket masuk antrean tim support
        ↓
Admin/agent meninjau dan menetapkan penanggung jawab
        ↓
Agent melakukan penanganan dan memperbarui perkembangan
        ↓
Jika perlu, agent meminta informasi tambahan ke pelapor
        ↓
Masalah dinyatakan selesai, solusi dicatat
        ↓
Tiket ditutup sesuai aturan layanan
```

**Catatan:** aktivitas *Track* berlangsung sepanjang siklus tiket, bukan hanya setelah masalah selesai.

### Status tiket yang disarankan untuk MVP

| Status UI | Makna | Tindakan berikutnya |
|---|---|---|
| **Baru** | Laporan berhasil dibuat, belum ditangani | Masuk antrean/ditinjau |
| **Ditugaskan** | Sudah ada penanggung jawab | Agent mulai bekerja |
| **Diproses** | Sedang ditangani | Perbarui hasil troubleshooting |
| **Menunggu Pengguna** | Membutuhkan data atau tindakan pelapor | Pelapor memberi balasan |
| **Selesai** | Agent menyatakan solusi telah diberikan | Pelapor dapat melihat hasil dan, bila didukung, memberi konfirmasi |
| **Ditutup** | Siklus tiket berakhir | Hanya dapat dibuka kembali sesuai kebijakan |

Tampilkan status sebagai **teks + warna + ikon** (jangan hanya mengandalkan warna). Peralihan status harus dicatat di riwayat aktivitas.

### Prioritas internal

Gunakan **Rendah · Normal · Tinggi · Mendesak**. Untuk MVP, penetapan prioritas menjadi kewenangan agent/admin agar istilah teknis tidak membebani pelapor. Jika diperlukan, pelapor dapat menyebutkan dampak kendala melalui pertanyaan sederhana.

## 7. Arsitektur Informasi dan Halaman

### A. Halaman publik / marketing (opsional jika produk internal)

1. **Landing page** — Jelaskan manfaat, untuk siapa, dan ajakan menggunakan produk.
2. **Login** — Akses sesuai organisasi dan hak akses.
3. **Bantuan singkat / FAQ** — Penjelasan alur membuat laporan dan melihat status.

### B. Area pelapor

1. **Dashboard Saya** — Sapaan singkat, tombol “Buat Laporan”, ringkasan tiket sendiri, dan daftar laporan terbaru.
2. **Buat Laporan** — Judul masalah, kategori, deskripsi, lokasi opsional, lampiran opsional.
3. **Laporan Saya** — Daftar tiket milik pengguna dengan pencarian/filter sederhana.
4. **Detail Laporan** — Nomor tiket, status, petugas (jika ada), pembaruan, komentar, dan solusi.
5. **Profil** — Informasi pribadi dasar dan pengaturan relevan.

### C. Area agent

1. **Antrean Tiket** — Tiket baru/aktif, filter status, prioritas, kategori, dan penanggung jawab.
2. **Tiket Saya** — Tiket yang sedang ditangani agent.
3. **Detail Penanganan** — Informasi pelapor, riwayat, respons publik, catatan internal, perubahan status, dan dokumentasi solusi.
4. **Ringkasan Pekerjaan** — Jumlah tiket aktif, perlu tindak lanjut, dan selesai berdasarkan data nyata.

### D. Area admin

1. **Dashboard Operasional** — Gambaran status tiket dan volume penanganan.
2. **Kelola Tiket** — Penugasan ulang, peninjauan status, prioritas.
3. **Tim dan Pengguna** — Pengelolaan peran dan akses.
4. **Kategori Layanan** — Daftar kategori yang dapat dikelola.
5. **Laporan** — Statistik dasar dari aktivitas yang benar-benar tercatat.
6. **Pengaturan** — Konfigurasi organisasi dan kebijakan sederhana.

**Prinsip navigasi:** pengguna melihat hanya menu yang relevan dengan perannya.

## 8. Rancangan Halaman Prioritas

### 8.1 Landing page

**Hero:**

> **Ada kendala? Lapor YA!**  
> Laporkan masalah dengan mudah, pantau perkembangannya, dan bantu tim support menanganinya dalam satu alur yang jelas.

**CTA utama:** `Mulai Lapor` atau `Masuk ke Aplikasi` sesuai target pengunjung.  
**CTA sekunder:** `Lihat Cara Kerja`.

**Tiga manfaat:**

- **Mudah melapor** — Isi laporan tanpa formulir yang berbelit.
- **Jelas progresnya** — Lihat perkembangan penanganan kapan dibutuhkan.
- **Rapi tindak lanjutnya** — Setiap tiket punya riwayat dan arah penyelesaian.

**Bagian “Cara kerja”:** Buat laporan → Tim menerima → Masalah ditangani → Pantau hasil.  
**Bagian “Untuk siapa”:** Karyawan · IT Support · Admin/Manager.  
**Penutup:** “Satu tempat untuk laporan dan penyelesaiannya.”

**Catatan:** hindari logo pelanggan, angka pengguna, testimoni, atau metrik yang belum valid.

### 8.2 Dashboard pelapor

**Hierarki konten:**

1. Header: “Halo, [nama]. Ada yang bisa kami bantu?”
2. Tombol utama: **`+ Buat Laporan`**.
3. Ringkasan sederhana: **Aktif**, **Menunggu Respons Saya**, **Selesai**.
4. Daftar “Laporan Terbaru” dengan nomor, judul, status, dan waktu pembaruan.
5. Empty state: “Belum ada laporan. Jika ada kendala, buat laporan pertama kamu.”

Jangan memenuhi dashboard pelapor dengan grafik manajerial yang tidak relevan.

### 8.3 Form buat laporan

**Urutan field:**

1. **Apa kendalanya?** *(wajib; judul singkat)*
2. **Kategori masalah** *(wajib; gunakan istilah umum)*
3. **Ceritakan kendalanya** *(wajib; deskripsi dengan contoh bantuan)*
4. **Lokasi atau perangkat terkait** *(opsional, jika relevan)*
5. **Lampiran foto/screenshot** *(opsional, jika didukung)*

**CTA:** `Kirim Laporan`.  
**Pesan sukses:** “Laporan berhasil dikirim. Kami sudah mencatatnya sebagai tiket #[nomor].”  
**Tautan berikutnya:** `Lihat Detail Laporan`.

Jangan meminta data yang sudah diketahui sistem dari akun pengguna. Jangan meminta kata sandi di form laporan.

**Kategori awal contoh:** Internet & Jaringan; Laptop & Komputer; Printer & Perangkat; Akun & Akses; Aplikasi/POS; Lainnya. Kategori nantinya harus dapat disesuaikan organisasi.

### 8.4 Detail tiket

Urutan informasi yang disarankan:

1. Judul, nomor tiket, dan status saat ini.
2. Informasi penting: kategori, tanggal dibuat, terakhir diperbarui, penanggung jawab (jika ada).
3. Deskripsi awal dan lampiran.
4. **Timeline aktivitas** (status, respons, perubahan penugasan yang boleh dilihat pelapor).
5. Percakapan dengan support; input balasan bila tiket belum ditutup.
6. Ringkasan penyelesaian, hanya setelah ada solusi yang dicatat.

**Pembedaan penting:** *catatan internal agent* tidak pernah ditampilkan pada pelapor.

### 8.5 Workspace agent

Gunakan tabel atau daftar padat yang mudah dipindai dengan kolom minimum: tiket, subjek, pelapor, status, prioritas, assignee, pembaruan terakhir.

Aksi cepat yang aman: filter, pencarian, buka detail, ambil tiket (jika berwenang). Konfirmasi saat aksi berisiko mengubah data penting secara massal.

### 8.6 Dashboard admin

Fokus pada **antrian perlu perhatian**, **ticket aging**, **distribusi status**, dan **kapasitas tim**, sesuai data yang tersedia. Hindari dashboard dekoratif dengan grafik tanpa kegunaan keputusan.

## 9. Bahasa dan Microcopy

### Voice & tone

- **Ramah:** terasa seperti rekan kerja yang siap membantu.
- **Jelas:** langsung ke inti, hindari jargon teknis untuk pelapor.
- **Meyakinkan:** jelaskan apa yang sudah terjadi dan apa langkah berikutnya.
- **Profesional:** tetap cocok digunakan di lingkungan perusahaan.

### Konvensi istilah

| Untuk karyawan | Untuk support/admin |
|---|---|
| “Laporan” | “Tiket” |
| “Buat Laporan” | “Buat Tiket” jika dibutuhkan |
| “Perkembangan” | “Aktivitas Tiket” |
| “Sedang Ditangani” | “Diproses” |
| “Petugas” | “Assignee/Agent” (istilah internal saja) |

### Contoh pesan antarmuka

| Kondisi | Copy |
|---|---|
| Tiket terkirim | “Laporanmu berhasil dicatat.” |
| Tiket baru | “Laporan sudah masuk. Tim support akan meninjaunya.” |
| Ditugaskan | “Laporan sudah memiliki petugas penanganan.” |
| Diproses | “Laporan sedang ditangani.” |
| Butuh balasan | “Tim support membutuhkan informasi tambahan darimu.” |
| Selesai | “Penanganan sudah dinyatakan selesai. Lihat ringkasan solusinya.” |
| Gagal menyimpan | “Perubahan belum tersimpan. Coba lagi.” |
| Daftar kosong | “Belum ada laporan yang sesuai dengan filter ini.” |
| Tidak punya akses | “Kamu tidak memiliki akses untuk melihat laporan ini.” |

Hindari janji seperti “pasti selesai dalam 5 menit” bila belum ada dasar operasional/SLA.

## 10. Identitas Visual

### Arah visual

**Modern, ringan, terpercaya, dan mudah digunakan.** Hindari gaya dashboard enterprise yang padat, tetapi jangan terlalu kekanak-kanakan. Seimbangkan kesan ramah dari nama “Lapor YA!” dengan visual yang rapi dan profesional.

### Warna dasar yang diusulkan

| Token | Nilai | Penggunaan |
|---|---|---|
| `--color-primary` | `#2563EB` | CTA dan interaksi utama |
| `--color-primary-hover` | `#1D4ED8` | Hover tombol utama |
| `--color-ink` | `#0F172A` | Teks utama |
| `--color-muted` | `#475569` | Teks sekunder |
| `--color-background` | `#F8FAFC` | Latar aplikasi |
| `--color-surface` | `#FFFFFF` | Card, panel, form |
| `--color-border` | `#E2E8F0` | Pemisah dan input |
| `--color-success-text` | `#166534` | Teks status sukses |
| `--color-warning-text` | `#9A3412` | Teks peringatan |
| `--color-danger-text` | `#991B1B` | Teks error/critical |

**Aksesibilitas:** uji rasio kontras aktual pada setiap kombinasi teks/latar; warna di atas hanyalah usulan awal, bukan sertifikasi WCAG.

### Tipografi

- **Heading:** Plus Jakarta Sans atau Inter, `600–700`.
- **Body/UI:** Inter atau font sans-serif sistem, `400–600`.
- **Ukuran body:** umumnya 14–16 px; teks utama sebaiknya tidak terlalu kecil.
- **Line height:** sekitar 1.5 untuk teks paragraf.
- Gunakan sistem skala dan hierarki konsisten di seluruh halaman.

### Layout dan komponen

- Spacing menggunakan kelipatan **4 px**, dengan ritme utama **8 px**.
- Radius card dan input: **10–12 px**; modal besar **16 px**.
- Gunakan grid, whitespace, dan border halus; shadow hanya saat perlu memberi elevasi.
- Ikon bergaya sederhana dan konsisten (contoh: Lucide), bukan emoji sebagai ikon UI utama.
- Animasi mikro 150–250 ms bila membantu orientasi, tidak wajib untuk semua interaksi.
- **Desktop:** sidebar + header ringkas untuk agent/admin.
- **Mobile:** navigasi ringkas dan form satu kolom, terutama untuk pelapor.

### Konsep identitas/logo

Jelajahi bentuk **bubble percakapan** yang dipadukan dengan **check mark** atau **alur tiket** sebagai simbol laporan dan tindak lanjut. Wordmark **“Lapor YA!”** dapat menggunakan penekanan visual pada “YA!”, tetapi harus memiliki tipografi, komposisi, dan identitas yang **orisinal**; jangan meniru logo, warna khas, tata letak, atau gaya visual merek restoran yang menjadi inspirasi.

## 11. Komponen UI dan State yang Wajib Didesain

Komponen inti: button (primary/secondary/ghost/danger), text field, textarea, select, attachment uploader, search, filter, ticket list/table, ticket card, status badge, priority badge, tabs, timeline, comments, modal, confirmation dialog, toast/alert, pagination, empty state, skeleton/loading, dan error state.

Setiap komponen interaktif minimal mempertimbangkan state: **default, hover, focus-visible, disabled, loading, success/error bila relevan**.

Form harus menyertakan label yang terlihat, petunjuk yang berguna, dan error message dekat field terkait. Gunakan target sentuh yang cukup besar di mobile.

## 12. Responsivitas dan Aksesibilitas

- Prioritaskan pengalaman pembuatan dan pelacakan tiket di mobile.
- Pada tabel agent di layar kecil, ubah menjadi card list atau pertahankan scroll yang jelas dan terkontrol.
- Jangan menyembunyikan tindakan kritis hanya di hover.
- Semua fungsi utama harus bisa digunakan dengan keyboard.
- Fokus keyboard harus terlihat; form dan dialog memiliki label semantik.
- Status tidak boleh hanya dibedakan lewat warna.
- Gunakan bahasa Indonesia yang konsisten sebagai bahasa awal aplikasi.
- Hindari animasi yang mengganggu; hormati preferensi `prefers-reduced-motion`.
- Targetkan **WCAG 2.2 AA** untuk implementasi, dan lakukan pengujian saat komponen dibuat.

## 13. Lingkup MVP (Essential-first)

### Wajib untuk MVP

- Autentikasi dan peran dasar (pelapor, agent, admin).
- Pembuatan tiket dengan nomor referensi unik.
- Daftar, pencarian, filter, dan detail tiket.
- Penugasan tiket ke agent.
- Perubahan status dan prioritas yang sesuai izin.
- Percakapan/tanggapan pada tiket.
- Catatan internal untuk support yang terpisah dari komentar publik.
- Riwayat aktivitas dan cap waktu.
- Dashboard ringkas berdasarkan data aktual.
- Pengelolaan kategori dan pengguna dasar.
- Validasi input, otorisasi server-side, dan penanganan error yang jelas.

### Opsional jika waktu memungkinkan

- Lampiran dengan pembatasan ukuran/jenis dan penyimpanan aman.
- Notifikasi dalam aplikasi atau email.
- Konfirmasi penyelesaian dan pembukaan ulang tiket.
- Dashboard metrik yang lebih lengkap.

### Di luar MVP (evaluasi sesudah ada pengguna)

- Otomasi SLA dan eskalasi kompleks.
- AI chatbot dan auto-resolution.
- Multi-tenant SaaS dengan billing lengkap.
- Integrasi WhatsApp, Slack, dan platform enterprise lainnya.
- Asset management / CMDB.
- Workflow builder dan knowledge base canggih.

## 14. Data, Privasi, dan Keamanan Desain

- Tampilkan informasi minimum yang diperlukan setiap peran.
- Pisahkan **balasan publik** dan **catatan internal**, termasuk pada API, notifikasi, dan export.
- Catat aktor, waktu, dan jenis perubahan penting di audit trail.
- Jangan tampilkan password, token, atau data sensitif dalam contoh UI, screenshot publik, atau log.
- Validasi dan batasi file upload; jangan menjadikan lampiran dapat diakses publik tanpa otorisasi.
- Konfirmasi tindakan destruktif; sediakan umpan balik yang jelas saat tindakan berhasil/gagal.
- Gunakan data contoh fiktif dalam demo/portofolio.

## 15. Standar Implementasi untuk Tim/AI Coding Agent

Gunakan dokumen ini sebagai **source of truth untuk arah produk, copy, tata bahasa, dan rancangan UI/UX**. Saat membangun antarmuka:

1. Pertahankan fokus pada **kemudahan bagi pelapor** dan **efisiensi bagi agent**.
2. Bangun komponen reusable dan gunakan design token yang konsisten.
3. Utamakan fungsionalitas nyata di atas tampilan dashboard yang sekadar dekoratif.
4. Jangan membuat statistik, integrasi, notifikasi, atau alur otomatis yang belum diimplementasikan seolah-olah aktif.
5. Setiap aksi pengguna harus memberi feedback dan memiliki state loading/error.
6. Terapkan role-based access pada backend/API, bukan hanya frontend.
7. Pastikan halaman inti nyaman digunakan di desktop dan mobile.
8. Jangan menambah field, langkah, atau fitur besar tanpa alasan yang berkaitan dengan kebutuhan pengguna.
9. Pisahkan keputusan desain dari keputusan teknologi; framework/backend dapat dipilih pada dokumen arsitektur terpisah.
10. Tandai asumsi atau fitur rencana secara eksplisit, jangan menganggapnya sudah tersedia.

### Checklist penerimaan UI/UX

- [ ] Pengguna baru dapat menemukan tombol **Buat Laporan** tanpa instruksi.
- [ ] Form laporan ringkas dengan validasi dan pesan error yang mudah dipahami.
- [ ] Setiap tiket menampilkan status terkini dan waktu pembaruan.
- [ ] Pengguna bisa memahami langkah berikutnya pada tiap status.
- [ ] Agent dapat melihat antrean, mengambil/ditugaskan tiket, dan memperbarui progres.
- [ ] Catatan internal tidak terlihat oleh pelapor.
- [ ] Tampilan mobile tidak memotong CTA, label, atau informasi tiket penting.
- [ ] Komponen keyboard accessible dan status tidak bergantung pada warna saja.
- [ ] Tidak ada metrik, testimoni, logo pelanggan, atau klaim performa rekaan.
- [ ] Produk tetap mudah digunakan walaupun tidak ada fitur lanjutan.

## 16. Catatan Nama dan Legalitas Brand

**“Lapor YA!” adalah nama kerja untuk kebutuhan eksplorasi desain.** Dokumen ini **tidak** menyatakan nama tersebut bebas hak merek, tersedia sebagai domain/username, atau siap digunakan secara komersial.

Sebelum finalisasi brand, lakukan pemeriksaan merek identik maupun yang mirip secara bunyi/tampilan di **PDKI DJKI**, pertimbangkan **kelas 9 dan 42** serta kelas relevan lainnya, dan lakukan pengecekan internasional jika akan berekspansi. Periksa juga penggunaan di marketplace aplikasi, domain, dan identitas digital. Bila risikonya tidak jelas, minta pendapat profesional kekayaan intelektual.

Gunakan identitas visual yang orisinal dan jangan membuat tampilan yang dapat menimbulkan kesan hubungan resmi dengan brand yang menginspirasi namanya.

---

## 17. Ringkasan Arah Desain

> **Lapor YA! — Ada kendala? Lapor YA!**  
> **Setiap masalah tercatat. Setiap solusi terarah.**
>
> Aplikasi yang terasa **sederhana** ketika dipakai melapor, **jelas** ketika dipakai memantau, dan **teratur** ketika dipakai menangani.

**Pertanyaan pengarah setiap keputusan desain:**

> *Apakah ini membuat pelaporan lebih mudah, progres lebih jelas, atau pekerjaan support lebih teratur?*

Jika tidak, fitur atau elemen visual tersebut bukan prioritas.
