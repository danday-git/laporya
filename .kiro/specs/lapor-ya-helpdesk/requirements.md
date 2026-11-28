# Requirements Document

## Introduction

**Lapor YA!** adalah platform helpdesk ringan untuk perusahaan kecil-menengah yang memusatkan pelaporan masalah IT, penugasan teknisi, pemantauan progres, percakapan, dan riwayat penyelesaian dalam satu aplikasi. Produk ini menggantikan alur pelaporan informal (chat, telepon, pesan pribadi) yang berisiko membuat permintaan tersebar, terlupakan, sulit diprioritaskan, dan tidak terdokumentasi.

Dokumen ini mendefinisikan requirements fungsional dan non-fungsional untuk MVP Lapor YA!, mencakup autentikasi, manajemen tiket, kolaborasi, dashboard, dan administrasi.

---

## Glossary

- **System**: Keseluruhan aplikasi Lapor YA! (frontend + backend + database).
- **Auth_Service**: Komponen yang menangani autentikasi, sesi, dan validasi kredensial.
- **Ticket_Service**: Komponen yang menangani pembuatan, pembacaan, pembaruan, dan pencarian tiket.
- **Comment_Service**: Komponen yang menangani komentar pada tiket.
- **Activity_Service**: Komponen yang mencatat dan menyajikan activity log tiket.
- **Dashboard_Service**: Komponen yang menghitung dan menyajikan metrik operasional.
- **User_Service**: Komponen yang mengelola data pengguna dan kategori.
- **API**: Backend NestJS yang menerima dan merespons HTTP request.
- **UI**: Antarmuka pengguna berbasis React + TypeScript.
- **Employee**: Pengguna dengan role EMPLOYEE; dapat membuat tiket dan melihat tiket milik sendiri.
- **IT_Support**: Pengguna dengan role IT_SUPPORT; dapat melihat semua tiket dan mengubah properti tiket.
- **Admin**: Pengguna dengan role ADMIN; memiliki semua kemampuan IT_Support ditambah manajemen user dan kategori.
- **Requester**: Pengguna yang membuat tiket; selalu diambil dari sesi aktif, bukan input manual.
- **Assignee**: IT_Support atau Admin yang ditugaskan untuk menangani tiket tertentu.
- **Ticket_Number**: Identifikasi tiket yang bisa dibaca manusia, format `HD-XXXX`, dibangkitkan server.
- **Session**: Token/cookie autentikasi yang mewakili sesi login pengguna yang aktif.
- **RBAC**: Role-Based Access Control; mekanisme pembatasan akses berdasarkan role pengguna.
- **Activity_Log**: Catatan kronologis perubahan tiket, mencatat actor, field, nilai lama, dan nilai baru.
- **Pagination**: Mekanisme membagi daftar hasil menjadi halaman-halaman untuk efisiensi.

---

## Requirements

### Requirement 1: Autentikasi Pengguna

**User Story:** Sebagai pengguna, saya ingin login dengan email dan password agar saya dapat mengakses sistem sesuai role saya secara aman.

#### Acceptance Criteria

1. WHEN pengguna mengirimkan email dan password yang terdaftar dan aktif, THE Auth_Service SHALL membuat Session yang valid dan mengembalikan informasi role pengguna.
2. WHEN pengguna mengirimkan email yang tidak terdaftar atau password yang salah, THE Auth_Service SHALL menolak permintaan dengan kode status 401 tanpa mengungkapkan apakah email atau password yang salah.
3. WHEN pengguna melakukan logout, THE Auth_Service SHALL menginvalidasi Session aktif sehingga Session tersebut tidak dapat digunakan kembali.
4. WHILE Session pengguna aktif, THE Auth_Service SHALL mempertahankan Session hingga 8 jam sejak login atau logout eksplisit; setelah 8 jam Session SHALL otomatis tidak valid.
5. WHEN pengguna mengakses endpoint yang memerlukan autentikasi tanpa Session yang valid, THE API SHALL menolak permintaan dengan kode status 401.
6. THE Auth_Service SHALL menyimpan Session dalam cookie dengan atribut `HttpOnly` dan `SameSite=Strict`; IF aplikasi berjalan di atas HTTPS, THEN THE Auth_Service SHALL menyertakan atribut `Secure` pada cookie tersebut.
7. THE Auth_Service SHALL menyimpan password pengguna menggunakan bcrypt dengan cost factor minimal 12, ATAU Argon2id dengan time_cost minimal 2 dan memory minimal 65536 KiB, sesuai rekomendasi OWASP; password plaintext tidak boleh tersimpan di database atau log.
8. WHEN pengguna login lebih dari 10 kali dengan kredensial salah dalam 15 menit dari satu IP address, THE Auth_Service SHALL menolak percobaan login berikutnya dari IP tersebut selama 15 menit.

---

### Requirement 2: Kontrol Akses Berbasis Role (RBAC)

**User Story:** Sebagai pengelola sistem, saya ingin setiap pengguna hanya dapat mengakses fitur sesuai rolenya agar data dan operasi terlindungi.

#### Acceptance Criteria

1. THE API SHALL memvalidasi role pengguna pada setiap endpoint yang memerlukan izin khusus; pemeriksaan izin tidak boleh hanya dilakukan di sisi UI.
2. WHEN Employee mengakses endpoint `GET /tickets`, THE API SHALL mengembalikan hanya tiket yang dibuat oleh Employee tersebut.
3. WHEN IT_Support atau Admin mengakses endpoint `GET /tickets`, THE API SHALL mengembalikan semua tiket sesuai parameter filter yang dikirimkan.
4. WHEN Employee mengirimkan request ke endpoint `PATCH /tickets/:id` untuk tiket manapun, THE API SHALL menolak permintaan dengan kode status 403 dan tidak melakukan perubahan apapun pada data tiket tersebut.
5. WHEN pengguna dengan role Employee atau IT_Support mengirimkan request ke endpoint manajemen pengguna (`/users`) atau manajemen kategori (`/categories` dengan metode POST/PATCH), THE API SHALL menolak permintaan dengan kode status 403 dan tidak melakukan perubahan apapun pada data pengguna atau kategori.
6. WHEN pengguna yang bukan Requester tiket dan bukan IT_Support atau Admin mengakses `GET /tickets/:id`, THE API SHALL menolak permintaan dengan kode status 403 dan tidak mengungkapkan apakah tiket tersebut ada atau tidak.
7. IF pengguna yang tidak aktif (`is_active = false`) berhasil mengirimkan Session yang sebelumnya valid, THEN THE Auth_Service SHALL menolak permintaan dengan kode status 401; Auth_Service SHALL menginvalidasi Session tersebut sehingga tidak dapat digunakan kembali, dan operasi yang diminta tidak diproses.
8. WHEN request tanpa Session yang valid diterima pada endpoint yang memerlukan autentikasi, THE API SHALL menolak permintaan dengan respons yang mengindikasikan autentikasi diperlukan dan tidak memproses operasi tersebut.
9. IF pengguna mengirimkan request ke endpoint yang tidak sesuai dengan rolenya, THEN THE API SHALL menolak permintaan dengan respons yang mengindikasikan akses tidak diizinkan, tanpa mengungkapkan detail endpoint atau data lain yang tidak boleh diakses.

---

### Requirement 3: Pembuatan Tiket

**User Story:** Sebagai Employee, saya ingin membuat tiket baru agar masalah IT yang saya hadapi dapat tercatat dan ditangani oleh tim support.

#### Acceptance Criteria

1. WHEN pengguna terautentikasi mengirimkan request pembuatan tiket dengan `subject`, `description`, `category_id`, dan `priority` yang valid, THE Ticket_Service SHALL membuat tiket baru dengan status `OPEN`, `requester_id` dari Session aktif, dan `Ticket_Number` unik yang dibangkitkan server.
2. WHEN pengguna mengirimkan request pembuatan tiket dengan `subject` yang kosong, kurang dari 5 karakter, atau lebih dari 120 karakter, THE API SHALL menolak permintaan dengan kode status 422 dan menyertakan pesan validasi yang menjelaskan field `subject`.
3. WHEN pengguna mengirimkan request pembuatan tiket dengan `description` yang kosong, kurang dari 10 karakter, atau lebih dari 5000 karakter, THE API SHALL menolak permintaan dengan kode status 422 dan menyertakan pesan validasi yang menjelaskan field `description`.
4. WHEN pengguna mengirimkan request pembuatan tiket dengan `category_id` yang tidak terdaftar atau tidak aktif, THE API SHALL menolak permintaan dengan kode status 422 dan menyertakan pesan validasi yang menjelaskan field `category_id`.
5. THE Ticket_Service SHALL membangkitkan `Ticket_Number` secara aman terhadap concurrent requests sehingga tidak ada dua tiket yang memiliki `Ticket_Number` yang sama.
6. WHEN tiket berhasil dibuat, THE Ticket_Service SHALL mencatat peristiwa pembuatan tiket pada Activity_Log dengan actor Requester dan timestamp pembuatan.
7. WHEN pengguna tidak menyertakan `priority` dalam request, THE Ticket_Service SHALL menetapkan prioritas tiket sebagai `MEDIUM` secara default.
8. WHEN tiket berhasil dibuat, THE UI SHALL mengarahkan pengguna ke halaman Ticket Detail tiket tersebut dan menampilkan pesan sukses yang menyertakan `Ticket_Number`.
9. WHEN pengguna yang tidak terautentikasi mengirimkan request POST ke endpoint pembuatan tiket, THE API SHALL menolak permintaan dengan kode status 401 dan tidak membuat tiket apapun.
10. IF Ticket_Service gagal menyimpan tiket ke database karena error internal, THEN THE API SHALL mengembalikan kode status 500 tanpa menyimpan data tiket secara parsial, dan THE UI SHALL menampilkan pesan error yang dapat dipahami pengguna tanpa mengungkapkan detail teknis.

---

### Requirement 4: Melihat dan Mencari Tiket

**User Story:** Sebagai IT_Support, saya ingin mencari dan memfilter tiket agar saya dapat menemukan tiket yang relevan dengan cepat di antara banyak tiket yang masuk.

#### Acceptance Criteria

1. WHEN IT_Support atau Admin mengakses halaman All Tickets, THE UI SHALL menampilkan daftar tiket dalam format tabel dengan kolom: Ticket ID, Subject, Requester, Category, Priority, Status, Assignee, dan Updated.
2. WHEN pengguna mengirimkan parameter `search` pada `GET /tickets`, THE Ticket_Service SHALL mengembalikan tiket yang `Ticket_Number` atau `subject`-nya mengandung string pencarian tersebut (case-insensitive).
3. WHEN pengguna mengirimkan parameter `status`, `priority`, dan/atau `category_id` pada `GET /tickets`, THE Ticket_Service SHALL mengembalikan hanya tiket yang memenuhi semua filter yang dikirimkan.
4. WHEN pengguna mengombinasikan parameter `search` dengan satu atau lebih parameter filter, THE Ticket_Service SHALL mengembalikan tiket yang memenuhi seluruh kriteria secara bersamaan.
5. THE Ticket_Service SHALL menerapkan pagination server-side pada endpoint `GET /tickets` dengan parameter `page` dan `limit`; respons SHALL menyertakan total jumlah tiket yang sesuai, halaman saat ini, dan jumlah halaman total; nilai default untuk parameter `limit` adalah 20 dan nilai maksimum adalah 100; jika `limit` melebihi 100, THE Ticket_Service SHALL menggunakan nilai 100; hasil default diurutkan berdasarkan `updated_at` secara descending.
6. WHEN hasil pencarian atau filter tidak menemukan tiket yang sesuai, THE UI SHALL menampilkan empty state yang menjelaskan bahwa tidak ada tiket yang sesuai dengan kriteria tersebut.
7. WHEN Employee mengakses halaman My Tickets, THE UI SHALL menampilkan hanya tiket yang dibuat oleh Employee tersebut dengan kemampuan melihat detail, status, dan komentar.

---

### Requirement 5: Detail dan Pembaruan Tiket

**User Story:** Sebagai IT_Support, saya ingin mengubah status, prioritas, kategori, dan assignee tiket agar penanganan tiket dapat dilacak dan diprioritaskan dengan benar.

#### Acceptance Criteria

1. WHEN IT_Support atau Admin mengirimkan request `PATCH /tickets/:id` dengan perubahan `status`, `priority`, `category_id`, atau `assignee_id` yang valid, THE Ticket_Service SHALL menyimpan perubahan tersebut dan memperbarui timestamp `updated_at`; pengguna yang bukan IT_Support atau Admin SHALL menerima respons penolakan dan tidak ada perubahan yang disimpan.
2. WHEN status tiket diubah menjadi `RESOLVED`, THE Ticket_Service SHALL mengisi field `resolved_at` dengan timestamp saat ini.
3. WHEN tiket yang sebelumnya berstatus `RESOLVED` diubah kembali ke status `IN_PROGRESS`, THE Ticket_Service SHALL mengosongkan field `resolved_at`.
4. THE Ticket_Service SHALL hanya mengizinkan transisi status berikut: `OPEN` → `IN_PROGRESS`, `IN_PROGRESS` → `RESOLVED`, `RESOLVED` → `CLOSED`, `IN_PROGRESS` → `OPEN`, `RESOLVED` → `IN_PROGRESS`; transisi selain itu SHALL ditolak dengan kode status 422; WHEN IT_Support atau Admin mencoba mengubah `assignee_id`, THE Ticket_Service SHALL memvalidasi bahwa pengguna dengan `assignee_id` tersebut memiliki role IT_Support atau Admin.
5. WHEN IT_Support atau Admin mengubah properti tiket, THE Activity_Service SHALL mencatat setiap perubahan field pada Activity_Log dengan actor, nama field, nilai lama, nilai baru, dan timestamp dalam satu transaksi database bersama pembaruan tiket.
6. WHEN pengguna membuka halaman Ticket Detail, THE UI SHALL menampilkan: judul, `Ticket_Number`, deskripsi, Requester, status, prioritas, Assignee, kategori, `created_at`, `updated_at`, daftar komentar, dan timeline Activity_Log secara kronologis.
7. WHILE pengguna adalah IT_Support atau Admin, THE UI SHALL menampilkan field status, prioritas, kategori, dan Assignee sebagai kontrol yang dapat diedit pada halaman Ticket Detail.
8. WHILE pengguna adalah Employee, THE UI SHALL menampilkan field status, prioritas, kategori, dan Assignee sebagai read-only pada halaman Ticket Detail.

---

### Requirement 6: Komentar pada Tiket

**User Story:** Sebagai pengguna yang memiliki akses ke tiket, saya ingin menulis dan membaca komentar agar saya dapat berdiskusi dan berbagi informasi mengenai penanganan tiket.

#### Acceptance Criteria

1. WHEN Requester, IT_Support, atau Admin mengirimkan komentar dengan `body` yang tidak kosong pada tiket yang dapat mereka akses, THE Comment_Service SHALL menyimpan komentar dengan `author_id` dari Session aktif, `ticket_id`, `body`, dan `created_at`; body komentar tidak boleh lebih dari 5000 karakter.
2. WHEN pengguna mengirimkan komentar dengan `body` yang kosong, hanya berisi whitespace, atau lebih dari 5000 karakter, THE API SHALL menolak permintaan dengan kode status 422 dan menyertakan pesan validasi yang menjelaskan field `body`.
3. WHEN pengguna yang bukan Requester tiket, bukan IT_Support, dan bukan Admin mengirimkan request `POST /tickets/:id/comments`, THE API SHALL menolak permintaan dengan kode status 403.
4. WHEN pengguna mengakses komentar tiket yang dapat mereka lihat, THE Comment_Service SHALL mengembalikan semua komentar tiket tersebut yang diurutkan berdasarkan `created_at` secara ascending (komentar terlama lebih dulu).
5. THE UI SHALL menampilkan setiap komentar dengan nama author, waktu komentar dibuat, dan isi komentar.
6. WHEN pengguna mengirimkan request POST komentar pada tiket yang tidak ada (ticket_id tidak valid), THE API SHALL menolak permintaan dengan kode status 404.

---

### Requirement 7: Activity Log

**User Story:** Sebagai IT_Support atau Admin, saya ingin melihat riwayat perubahan tiket agar saya dapat memahami kronologi penanganan dan mengaudit perubahan yang telah terjadi.

#### Acceptance Criteria

1. THE Activity_Service SHALL mencatat setiap perubahan pada field `status`, `priority`, `category_id`, dan `assignee_id` tiket ke dalam Activity_Log dalam satu transaksi yang sama dengan pembaruan tiket.
2. THE Activity_Service SHALL mencatat pembuatan tiket baru sebagai entri Activity_Log pertama dengan action `CREATED`; untuk entri CREATED, field_name SHALL bernilai null dan new_value SHALL berisi ringkasan data awal tiket (minimal subject dan status awal).
3. WHEN pengguna yang memiliki akses ke tiket mengakses `GET /tickets/:id/activities`, THE Activity_Service SHALL mengembalikan semua entri Activity_Log tiket tersebut yang diurutkan berdasarkan `created_at` secara ascending.
4. THE UI SHALL menampilkan Activity_Log sebagai timeline kronologis pada halaman Ticket Detail, dengan setiap entri menampilkan nama actor, jenis perubahan, nilai sebelum dan sesudah (jika ada), dan timestamp; setiap entri perubahan SHALL menampilkan label field yang ramah pengguna (bukan nama kolom database).
5. IF actor pada entri Activity_Log adalah sistem (bukan pengguna), THEN THE Activity_Service SHALL menyimpan `actor_id` sebagai null dan THE UI SHALL menampilkan sumber perubahan sebagai "System".

---

### Requirement 8: Dashboard Operasional

**User Story:** Sebagai IT_Support atau Admin, saya ingin melihat dashboard dengan metrik aktual agar saya dapat memantau kondisi antrean dan performa penanganan tiket secara real-time.

#### Acceptance Criteria

1. WHEN IT_Support atau Admin mengakses endpoint `GET /dashboard/summary`, THE Dashboard_Service SHALL menghitung dan mengembalikan jumlah tiket berstatus `OPEN`, jumlah tiket berstatus `IN_PROGRESS`, jumlah tiket dengan `resolved_at` dalam minggu berjalan (Senin–Minggu), dan rata-rata durasi dari `created_at` ke `resolved_at` dalam jam untuk tiket yang telah berstatus `RESOLVED`; "minggu berjalan" didefinisikan sebagai Senin 00:00:00 UTC hingga Minggu 23:59:59 UTC pada minggu kalender ISO yang sedang berjalan.
2. THE Dashboard_Service SHALL menghitung semua metrik dari data aktual di database; metrik tidak boleh berupa nilai yang di-hardcode.
3. IF belum ada tiket yang berstatus `RESOLVED`, THEN THE Dashboard_Service SHALL mengembalikan nilai rata-rata durasi resolusi sebagai `null` dan THE UI SHALL menampilkan nilai tersebut sebagai "—" bukan angka nol.
4. WHEN Employee mengakses halaman Overview, THE UI SHALL mengarahkan Employee ke halaman My Tickets, bukan halaman dashboard operasional global.
5. THE UI SHALL menampilkan grafik volume tiket mingguan pada halaman Overview berdasarkan jumlah tiket yang dibuat per hari dalam 7 hari terakhir, dihitung dari data aktual.
6. THE UI SHALL menampilkan daftar tiket terbaru pada halaman Overview berdasarkan `updated_at` terbaru dari data aktual; daftar ini SHALL menampilkan maksimal 10 tiket terbaru, diurutkan berdasarkan `updated_at` secara descending.

---

### Requirement 9: Manajemen Pengguna

**User Story:** Sebagai Admin, saya ingin membuat, memperbarui, dan menonaktifkan akun pengguna agar saya dapat mengelola siapa saja yang dapat mengakses sistem dan dengan role apa.

#### Acceptance Criteria

1. WHEN Admin mengirimkan request pembuatan pengguna baru dengan `name`, `email` unik, `password`, dan `role` yang valid, THE User_Service SHALL membuat akun pengguna baru dengan status `is_active = true`.
2. WHEN Admin mengirimkan request pembuatan pengguna dengan `email` yang sudah terdaftar, THE API SHALL menolak permintaan dengan kode status 409 dan menyertakan pesan yang menjelaskan bahwa email sudah digunakan.
3. WHEN Admin mengirimkan request pembaruan pengguna (`PATCH /users/:id`) dengan `role` atau `name` yang valid, THE User_Service SHALL memperbarui data pengguna tersebut.
4. WHEN Admin menonaktifkan pengguna dengan mengubah `is_active` menjadi `false`, THE User_Service SHALL menyimpan perubahan tersebut; pengguna yang dinonaktifkan tidak dapat login hingga diaktifkan kembali.
5. WHEN non-Admin mengirimkan request ke endpoint `/users` dengan metode POST atau PATCH, THE API SHALL menolak permintaan dengan kode status 403.
6. THE User_Service SHALL memvalidasi bahwa `password` baru memenuhi panjang minimal 8 karakter dan tidak lebih dari 128 karakter sebelum menyimpannya.
7. WHEN Admin menonaktifkan pengguna yang sedang memiliki Session aktif, THE Auth_Service SHALL menginvalidasi semua Session aktif pengguna tersebut dalam waktu tidak lebih dari 60 detik.

---

### Requirement 10: Manajemen Kategori

**User Story:** Sebagai Admin, saya ingin membuat dan mengelola kategori tiket agar tiket dapat diklasifikasikan dengan konsisten sesuai kebutuhan organisasi.

#### Acceptance Criteria

1. WHEN Admin mengirimkan request pembuatan kategori dengan `name` yang unik dan tidak kosong, THE User_Service SHALL membuat kategori baru dengan status `is_active = true`; name kategori tidak boleh lebih dari 100 karakter.
2. WHEN Admin mengirimkan request pembuatan kategori dengan `name` yang sudah terdaftar, THE API SHALL menolak permintaan dengan kode status 409 dan menyertakan pesan yang menjelaskan bahwa nama kategori sudah digunakan.
3. WHEN Admin mengirimkan request pembaruan kategori (`PATCH /categories/:id`) dengan `name` yang valid, THE User_Service SHALL memperbarui nama kategori tersebut; jika nama baru sama dengan nama kategori lain yang sudah aktif, THE API SHALL menolak dengan kode 409.
4. WHEN Admin menonaktifkan kategori dengan mengubah `is_active` menjadi `false`, THE User_Service SHALL menyimpan perubahan tersebut; kategori yang tidak aktif tidak boleh tersedia sebagai pilihan saat membuat tiket baru.
5. WHEN pengguna dengan role Employee atau IT_Support mengirimkan request POST atau PATCH ke endpoint `/categories`, THE API SHALL menolak permintaan dengan kode status 403.
6. WHEN pengguna terautentikasi mengakses `GET /categories`, THE API SHALL mengembalikan daftar semua kategori yang aktif.

---

### Requirement 11: Validasi Form dan Feedback UI

**User Story:** Sebagai pengguna, saya ingin mendapatkan umpan balik yang jelas dari form dan tindakan saya agar saya tahu apakah operasi berhasil, sedang diproses, atau gagal.

#### Acceptance Criteria

1. WHEN pengguna mengirimkan form dengan field yang tidak valid, THE UI SHALL menampilkan pesan validasi yang spesifik di dekat field yang bersangkutan sebelum request dikirim ke API; THE UI SHALL menampilkan minimal satu pesan validasi per field yang tidak valid.
2. WHEN request API sedang diproses, THE UI SHALL menampilkan indikator loading yang terlihat dan menonaktifkan tombol submit untuk mencegah pengiriman ganda; THE UI SHALL mengembalikan tombol ke state aktif setelah request selesai (baik berhasil maupun gagal).
3. WHEN request API berhasil, THE UI SHALL menampilkan pesan sukses yang menjelaskan apa yang telah terjadi.
4. WHEN request API gagal karena error server (kode 5xx) atau koneksi, THE UI SHALL menampilkan pesan error yang dapat dipahami pengguna tanpa mengungkapkan detail teknis internal.
5. WHEN daftar data kosong (tidak ada tiket, tidak ada komentar, tidak ada kategori), THE UI SHALL menampilkan empty state yang menjelaskan kondisi tersebut dan, jika relevan, menawarkan tindakan untuk mengisi data.
6. THE UI SHALL menampilkan semua teks antarmuka dalam Bahasa Indonesia sebagai bahasa default.

---

### Requirement 12: Keamanan dan Integritas Data

**User Story:** Sebagai pengelola sistem, saya ingin data tiket dan pengguna terlindungi dari akses tidak sah dan perubahan yang tidak terdokumentasi agar sistem dapat dipercaya dan diaudit.

#### Acceptance Criteria

1. THE API SHALL memvalidasi ownership dan role pengguna pada setiap endpoint yang bersifat mutasi (POST, PATCH, DELETE); validasi tidak boleh hanya dilakukan di sisi UI.
2. THE System SHALL menyimpan semua timestamp dalam format UTC dan THE UI SHALL menampilkan timestamp tersebut sesuai zona waktu pengguna; konversi zona waktu dilakukan di sisi client menggunakan zona waktu browser pengguna.
3. THE Ticket_Service SHALL membangkitkan `Ticket_Number` dalam satu transaksi database yang mencegah kondisi race condition pada pembuatan tiket secara concurrent.
4. THE System SHALL menggunakan environment variables untuk menyimpan semua secret (database credentials, session secret, API keys); secret tidak boleh tersimpan dalam repository kode; file `.env` dan sejenisnya SHALL terdaftar dalam `.gitignore`.
5. WHEN perubahan tiket, pembuatan user, atau perubahan kategori terjadi, THE System SHALL mencatat perubahan tersebut dalam satu transaksi database sehingga data tiket dan Activity_Log selalu konsisten.
6. THE API SHALL mengembalikan kode error yang stabil (`VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`) dalam respons error; pesan error tidak boleh mengungkapkan stack trace atau detail infrastruktur internal.

---

### Requirement 13: Performa dan Aksesibilitas

**User Story:** Sebagai pengguna, saya ingin aplikasi merespons dengan cepat dan dapat digunakan dengan keyboard agar saya dapat bekerja secara efisien di berbagai kondisi.

#### Acceptance Criteria

1. WHEN pengguna mengakses endpoint API utama (`/tickets`, `/dashboard/summary`, `/tickets/:id`) dalam kondisi pengujian dengan database yang berisi tidak lebih dari 10.000 tiket dan tidak lebih dari 1.000 pengguna, THE API SHALL merespons dalam waktu kurang dari 500ms di luar latensi jaringan.
2. THE System SHALL membuat indeks database pada kolom `ticket_number`, `status`, `requester_id`, `assignee_id`, dan `updated_at` pada tabel `tickets` untuk mendukung operasi pencarian dan filter.
3. THE UI SHALL dapat dinavigasi sepenuhnya menggunakan keyboard; semua elemen interaktif SHALL memiliki indikator focus-visible yang terlihat.
4. THE UI SHALL menampilkan label yang terlihat pada setiap field form; pesan error form SHALL dapat dibaca oleh screen reader.
5. THE UI SHALL memastikan rasio kontras teks terhadap latar belakang memenuhi standar WCAG 2.2 AA (minimal 4.5:1 untuk teks normal, 3:1 untuk teks besar).
6. THE UI SHALL menampilkan status tiket menggunakan kombinasi teks, warna, dan ikon; status tidak boleh hanya dibedakan melalui warna saja.
7. THE UI SHALL menampilkan tabel tiket yang dapat di-scroll secara horizontal pada layar dengan lebar kurang dari 768px.
8. THE UI SHALL menghormati preferensi `prefers-reduced-motion` pada sistem operasi pengguna; animasi dan transisi SHALL dinonaktifkan atau dikurangi ketika preferensi tersebut aktif.

---

### Requirement 14: Pencarian Lanjutan, Notifikasi, dan Mention Divisi

**User Story:** Sebagai karyawan atau tim support, saya ingin menemukan tiket berdasarkan tanggal dan orang, menerima kabar saat tiket berubah, serta menyebut orang atau satu grup divisi dalam balasan agar tindak lanjut tidak terlewat.

#### Acceptance Criteria

1. WHEN support/admin memfilter tiket, THE API SHALL dapat menggabungkan status, prioritas, kategori, pelapor, petugas, kata pencarian, dan rentang tanggal dibuat.
2. WHEN Employee mencari tiket, THE API SHALL membatasi hasil pada tiket miliknya dan tiket yang dibagikan kepadanya lewat mention.
3. THE UI SHALL menyediakan tombol reset yang menghapus seluruh filter dan pencarian, terpisah dari tombol muat ulang daftar.
4. WHEN properti tiket berubah, THE System SHALL membuat notifikasi bagi pemilik tiket dalam transaksi yang sama.
5. WHEN balasan publik dikirim, THE System SHALL memberi tahu pemilik dan petugas; mention langsung atau mention grup SHALL memberi notifikasi satu kali kepada setiap penerima aktif selain pelaku.
6. WHEN pengguna memilih mention seseorang atau grup, THE System SHALL memberi anggota yang disebut akses baca ke tiket dan balasan terkait.
7. THE Admin SHALL dapat membuat, mengubah, dan menghapus grup divisi beserta anggotanya.
8. THE UI SHALL menampilkan jumlah notifikasi belum dibaca, menyediakan daftar notifikasi yang dapat dibuka ke tiket, serta tindakan tandai dibaca per item atau seluruhnya.

---

### Requirement 15: Status Baca, Pengingat Pribadi, dan Referensi Tiket

**User Story:** Sebagai pengguna, saya ingin mengenali tiket yang belum dibaca, menjadwalkan waktu pengecekan, dan menghubungkan kejadian berulang dengan tiket terdahulu agar tindak lanjut dan penanganannya mudah dilacak.

1. THE System SHALL menyimpan status baca per pengguna dan versi tiket. Pembaruan properti, balasan, dan tautan SHALL mengaktifkan kembali status belum dibaca bagi pembaca lain.
2. WHEN detail berhasil dimuat, THE UI SHALL menandai versi yang ditampilkan sebagai dibaca; preview tidak otomatis mengubah status baca. Request untuk versi lama SHALL tidak menyembunyikan pembaruan lebih baru.
3. THE UI SHALL menampilkan teks dan penanda belum dibaca serta filter pembacaan yang bekerja bersama filter lain. Pengguna SHALL dapat menandai ulang tiket sebagai belum dibaca.
4. THE System SHALL menyediakan pengingat pribadi dengan waktu dan catatan pada halaman terpisah. Membaca tiket SHALL tidak menyelesaikan pengingat.
5. THE UI SHALL mengelompokkan pengingat jatuh tempo dan terjadwal, menyediakan tindakan selesai, tunda, jadwalkan ulang, dan hapus, serta indikator jumlah jatuh tempo.
6. THE System SHALL menerima nomor tiket, UUID, atau URL detail/preview untuk menghubungkan dua tiket dan menampilkan hubungan pada kedua detail. Hubungan ke diri sendiri dan duplikasi SHALL dicegah.
7. THE UI SHALL menyediakan tombol salin nomor/tautan dan membuka tiket terkait untuk crosscheck. Hubungan SHALL tidak melewati izin akses kedua tiket.

---

### Requirement 16: Pengguna Sederhana, Popup Konsisten, dan Pesan Kegagalan

**User Story:** Sebagai Admin/pengguna, saya ingin mengelola akun melalui daftar sederhana, menutup popup dengan mudah, dan memahami penyebab kegagalan agar saya tahu langkah berikutnya.

1. THE Admin UI SHALL menyajikan nama/email, peran, status dan aksi Edit/Hapus, dengan pencarian nama/email serta reflow pada ponsel.
2. THE Admin SHALL dapat membuat, melihat, mengubah nama/email/password/peran/status dan menghapus akun melalui API nyata. Duplikasi email dan field tidak valid SHALL ditolak tanpa mengubah data.
3. WHEN akun dihapus, THE System SHALL mengakhiri akses/sesi dan keanggotaan grup, mempertahankan identitas riwayat tiket/komentar, serta melepaskan penugasan tiket aktif dengan event, versi, read-state dan notifikasi. Email yang dipakai kembali SHALL menghasilkan identitas baru.
4. THE System SHALL melindungi admin aktif terakhir dan menolak penghapusan akun yang sedang dipakai. Mutasi dan audit penghapusan SHALL bersifat atomik.
5. WHEN pengguna klik di luar popup atau menekan Escape, THE UI SHALL menutup panel notifikasi, saran mention, preview, dialog atau drawer. Klik di dalam form SHALL tetap memungkinkan pengisian. Konfirmasi yang ditutup SHALL membatalkan tindakan, dan draf tidak dibuang tanpa persetujuan eksplisit.
6. THE UI SHALL mengunci form selama mutasi. Notifikasi SHALL mengambil data terbaru saat dibuka dan menutup ketika item/aksi selesai dipilih.
7. THE UI/API SHALL mempertahankan penyebab validasi serta memberikan pesan Indonesia yang menjelaskan isian bermasalah dan tindakan pemulihan, termasuk email/nama duplikat, anggota grup tidak aktif, waktu pengingat lewat, tiket referensi tidak tersedia, koneksi, timeout dan masalah server.

---

### Requirement 17: Empat Tampilan Semua Tiket

**User Story:** Sebagai tim support/Admin, saya ingin memilih daftar, Kanban, timeline, atau alur tiket agar saya dapat mencari tiket, memantau antrean, melihat durasi penanganan, dan memeriksa riwayat sesuai kebutuhan.

1. THE Semua Tiket UI SHALL menyediakan Daftar, Kanban, Timeline, dan Detail/Alur dengan pilihan dalam URL. Pencarian/filter SHALL tetap berlaku ketika tampilan diganti; reset filter SHALL mempertahankan tampilan.
2. THE Daftar SHALL mempertahankan tabel yang ada. Tampilan lain SHALL memakai data API yang sama, pagination maksimal 100 tiket per halaman dan jumlah yang jelas. Kanban SHALL menjelaskan bahwa jumlah kolom merujuk halaman yang ditampilkan.
3. THE Kanban SHALL mengelompokkan kartu OPEN/IN_PROGRESS/RESOLVED/CLOSED, memperlihatkan prioritas, kategori, pelapor, petugas, dan penanda belum dibaca. Kartu SHALL dapat dipindah lewat drag desktop atau dropdown keyboard/mobile sesuai transisi status yang diizinkan.
4. WHEN status berubah dari Kanban atau Alur, THE UI SHALL mengirim version untuk optimistic concurrency, memperlihatkan pending/sukses/error, memperbarui tampilan, serta mempertahankan transaksi activity/read-state/notifikasi pada API. Menutup tiket SHALL membutuhkan konfirmasi yang dapat dibatalkan.
5. THE Timeline SHALL menampilkan durasi aktual dari dibuat sampai resolvedAt/closedAt; tiket aktif sampai waktu observasi. Waktu selesai yang hilang SHALL tidak direkayasa. Diagram SHALL diberi keterangan bahwa data merupakan riwayat aktual, bukan jadwal/tenggat rencana.
6. THE Detail/Alur SHALL menyediakan pilihan tiket, informasi ringkas, tahap saat ini, dan riwayat perubahan status kronologis, termasuk reopen/kembali ke antrean. Pembacaan ringkas SHALL tidak menghapus unread sebelum detail percakapan dibuka.
7. THE UI SHALL membuka preview/detail nyata dengan konteks view/filter/tiket terpilih yang dipertahankan saat kembali. Semua tampilan SHALL mengikuti izin API, memiliki loading/empty/error/retry, serta menyediakan scroll diagram yang tidak membuat halaman overflow pada ponsel.
