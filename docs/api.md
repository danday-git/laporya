# Panduan API

API JSON tersedia di `/api/v1`. Respons berhasil memakai `{ "data": ..., "timestamp": ... }`. Daftar tiket memakai envelope pagination `{data,total,page,limit,totalPages}`. Respons gagal memakai `{statusCode,error,message,details?,timestamp,path}`. Field `details` memetakan field ke daftar pesan untuk 422.

## Session dan CSRF

`POST /auth/login` menerima `{email,password}` dan mengembalikan `{user,csrfToken,workspace,demo}`. Better Auth menyimpan sesi di PostgreSQL menggunakan cookie `lapor-ya.session_token` (`__Secure-lapor-ya.session_token` di production). Cookie memakai HttpOnly dan SameSite Strict dengan masa berlaku absolut 8 jam. Login dibatasi 10 percobaan per IP per 15 menit, termasuk login yang berhasil. Akun tidak aktif ditolak. `GET /auth/me` menyediakan profil dan token sesi. `POST /auth/logout` menghapus sesi.

Saat migrasi Better Auth, pengguna masuk kembali dengan email dan kata sandi yang sama. Admin tetap mengelola akun melalui menu Pengguna.

`POST /auth/register` menerima nama, email, dan kata sandi. Alamat baru memperoleh peran Employee dengan status nonaktif. Admin memverifikasi identitas melalui kanal internal sebelum mengaktifkan akun di menu Pengguna. Respons `202` juga dipakai untuk alamat yang sudah terdaftar. Pendaftaran tidak menerbitkan sesi.

`GET /auth/methods` menyatakan ketersediaan Google. `POST /auth/google` memulai OAuth melalui Better Auth dan `GET /auth/callback/google` menangani hasilnya. Akun Google baru harus memiliki email terverifikasi dari Google dan tetap menunggu aktivasi admin. Akun berbasis kata sandi dengan email yang sama tetap menggunakan metode asalnya karena penautan otomatis dinonaktifkan.

Untuk mengaktifkan Google, set `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET` di backend dan daftarkan `<FRONTEND_URL>/api/v1/auth/callback/google` sebagai Authorized redirect URI. Contoh untuk preview lokal adalah `http://localhost:5173/api/v1/auth/callback/google`. Simpan client secret di konfigurasi privat.

`POST /auth/forgot-password` menerima email dan mengembalikan respons umum untuk alamat yang memenuhi maupun yang tidak memenuhi syarat. Tautan untuk akun aktif yang memiliki kata sandi berlaku 30 menit. `POST /auth/reset-password` menerima token dan kata sandi baru. Token dipakai satu kali dan penggantian kata sandi mencabut sesi sebelumnya. Akun Google yang hanya memakai Google memulihkan akses melalui Google atau admin.

Aktifkan pengiriman dengan memasang `PASSWORD_RESET_SMTP_URL` dan alamat pengirim `PASSWORD_RESET_FROM` di konfigurasi privat backend, lalu restart layanan. Gunakan SMTP dengan TLS di produksi dan isi `FRONTEND_URL` sesuai domain HTTPS yang digunakan pengguna. Dalam preview lokal, konfigurasi berada di `.env.local`; tanpa SMTP, layar akan mengarahkan pengguna ke admin.

Seluruh mutasi sesudah login wajib mengirim `X-CSRF-Token` yang cocok dengan sesi. Browser memakai credentials dan origin frontend yang terkonfigurasi. Jangan menaruh password atau CSRF token di URL. Perubahan email, password, peran, deaktivasi, atau penghapusan akun menghapus sesi dan membuat bukti login dari sebelum perubahan tidak lagi berlaku.

## Endpoint dan akses

| Endpoint                      | Akses                     | Payload / fungsi                                                              |
| ----------------------------- | ------------------------- | ----------------------------------------------------------------------------- |
| GET /health                   | Publik                    | Memeriksa backend dan koneksi DB                                              |
| GET /categories               | Semua akun                | Kategori aktif; Admin dapat `?all=true`                                       |
| POST /categories              | Admin                     | `{name}` unik tanpa beda huruf besar/kecil, 1–100 karakter                    |
| PATCH /categories/:id         | Admin                     | `{name?,is_active?}`; deaktivasi tidak menghapus tiket lama                   |
| POST /tickets                 | Semua akun                | `{subject,description,category_id,priority?,client_request_id?}`                                 |
| GET /tickets                  | Semua akun                | Filter/pagination; Employee hanya melihat tiket sendiri dan tiket yang dibagikan. |
| GET /tickets/:id              | Pelapor/peserta / Support / Admin | Tiket tidak ada/tidak dapat diakses sama-sama 404 |
| PATCH /tickets/:id            | Support / Admin           | `{status?,priority?,category_id?,assignee_id?,version?}`                      |
| GET /tickets/:id/comments     | Pelapor/peserta / Support / Admin | 50 komentar terakhir kronologis; cursor untuk halaman lebih lama                                                    |
| POST /tickets/:id/comments    | Pelapor/peserta / Support / Admin | Balasan publik dan pengaturan mention; balasan dapat berisi gambar saja. |
| GET /tickets/:id/activities   | Pelapor/peserta / Support / Admin | Kronologis; actor, field, nilai lama/baru, label tampilan |
| GET /tickets/:id/participants  | Admin                     | Pengguna dengan akses tambahan dari mention, tanpa email |
| DELETE /tickets/:id/participants/:userId | Admin         | Cabut akses tambahan dan catat di audit log; akses pelapor dan akses berdasarkan role tetap berlaku. |
| GET /activities               | Support / Admin           | 50 event terbaru workspace                                                    |
| GET /chat, GET /chat/unread | Semua akun | Daftar percakapan milik akun, termasuk arsip dan grup milik pemanggil yang masih dapat dipulihkan. Badge hanya menghitung percakapan aktif. |
| POST /chat | Semua akun | `{recipient_ids,title?}`. Satu penerima untuk pesan pribadi atau 2–19 penerima dan judul untuk grup. Pasangan pesan pribadi memakai satu percakapan yang sama. |
| GET /chat/:id/messages | Anggota percakapan | 50 pesan terbaru yang terlihat sejak bergabung, berurutan dari lama ke baru. `?before=<sequence>` memuat halaman sebelumnya. |
| POST /chat/:id/messages | Anggota percakapan | `{body,client_id}`, maksimal 4.000 karakter setelah dipangkas. Mengulang UUID dengan isi sama mengembalikan pesan yang sudah tersimpan. |
| PATCH /chat/:id/read | Anggota percakapan | `{sequence}` menandai pesan hingga urutan tersebut sebagai dibaca untuk pemanggil saja. |
| PATCH /chat/:id/group | Pemilik grup | `{title}` mengganti nama grup. |
| GET /chat/:id/group-info | Anggota grup | Membaca pengumuman dan pesan tersemat yang termasuk dalam riwayat anggota. |
| PATCH /chat/:id/announcement | Pemilik grup | `{announcement}` menentukan pengumuman. Kirim string kosong untuk menghapusnya. |
| PATCH /chat/:id/pin | Pemilik grup | `{message_id}` menyematkan satu pesan dalam grup. Kirim `null` untuk melepas sematan. |
| GET /chat/:id/events | Anggota grup | `from` dan `to` berupa waktu ISO dengan zona waktu, maksimal 32 hari. |
| POST /chat/:id/events, PATCH /chat/:id/events/:eventId | Anggota grup untuk membuat, pembuat acara atau pemilik untuk mengubah | Kirim `title`, `description`, `starts_at`, `ends_at`, `reminder_minutes`, `notify_all`, dan `recipient_ids`. Isi `recipient_ids` hanya jika memilih anggota tertentu. |
| DELETE /chat/:id/events/:eventId | Pembuat acara atau pemilik grup | Membatalkan acara dan pengingatnya. |
| POST /chat/:id/members | Pemilik grup | `{user_id}` menambahkan akun aktif hingga total 20 anggota. |
| DELETE /chat/:id/members/:memberId | Pemilik grup | Mengeluarkan anggota. Pemilik harus memindahkan kepemilikan sebelum keluar. |
| PATCH /chat/:id/owner | Pemilik grup | `{user_id}` memindahkan kepemilikan ke anggota aktif lain. |
| POST /chat/:id/leave | Anggota grup | Mengeluarkan pemanggil dari grup. |
| PATCH /chat/:id/archive | Anggota percakapan | `{archived}` mengubah arsip pemanggil saja. |
| DELETE /chat/:id/direct | Anggota pesan pribadi | Menyembunyikan pesan pribadi hanya dari daftar pemanggil. Peserta lain tetap memiliki akses; pesan masuk baru atau membuka pesan pribadi yang sama akan menampilkan kembali percakapan. |
| DELETE /chat/:id, POST /chat/:id/restore | Pemilik grup | Tutup akses grup untuk seluruh anggota atau pulihkan dalam 30 hari. |
| PATCH /chat/:id/messages/:messageId | Penulis pesan | `{body}` mengubah isi dan menetapkan `editedAt`. |
| DELETE /chat/:id/messages/:messageId | Penulis pesan | Mengosongkan isi dan menetapkan `deletedAt`. |
| GET /dashboard/summary        | Support / Admin           | Hitungan aktual, ISO week UTC, rata-rata jam, volume 7, 14, atau 30 hari, prioritas aktif, 10 tiket terbaru |
| GET /team                     | Support / Admin           | Petugas aktif dan jumlah assignment aktif                                     |
| GET /users, /users/:id        | Admin                     | Profil tanpa password hash                                                    |
| POST /users                   | Admin                     | `{name,email,password,role}`; password 8–128 karakter                         |
| PATCH /users/:id              | Admin                     | `{name?,email?,password?,role?,is_active?}`; password opsional 8–128 karakter |
| DELETE /users/:id             | Admin                     | Hapus akses akun; riwayat tiket/komentar tetap tersimpan                      |
| GET /directory                | Semua akun                | Pengguna aktif dan jumlah anggota aktif per grup. Email hanya untuk Support/Admin. |
| GET /groups                   | Admin                     | Grup divisi beserta anggota                                                   |
| POST /groups                  | Admin                     | `{name,user_ids}` untuk membuat grup divisi                                   |
| PATCH /groups/:id             | Admin                     | `{name?,user_ids?}`; perubahan anggota mengganti daftar sebelumnya            |
| DELETE /groups/:id            | Admin                     | Menghapus grup; akses peserta tiket yang pernah disebut tetap tersimpan       |
| GET /notifications            | Semua akun                | 30 item per halaman, unreadCount, nextCursor; cursor opsional                        |
| PATCH /notifications/:id/read | Pemilik notifikasi        | Tandai satu notifikasi dibaca                                                 |
| POST /notifications/read-all  | Semua akun                | Tandai seluruh notifikasi dibaca                                              |

Subject wajib 5–120 karakter; description 10–5000; kategori harus aktif. Server menetapkan requester dari sesi, status OPEN, prioritas MEDIUM jika tidak dikirim, dan nomor dari sequence PostgreSQL. Prioritas: LOW, MEDIUM, HIGH, URGENT. Role: EMPLOYEE, IT_SUPPORT, ADMIN.

CRUD pengguna hanya tersedia bagi Admin. Email dinormalisasi dan harus unik; duplikasi menghasilkan 409 dengan petunjuk memakai email lain. Field edit boleh dihilangkan, tetapi `null` tidak diterima untuk nama/email/password/peran/status. Password tidak dikembalikan atau dicatat di audit. Admin aktif terakhir dan penghapusan akun sendiri dilindungi. `DELETE` menandai akun dihapus, mengakhiri sesi, serta melepas keanggotaan grup. Identitas/nama lama tetap tersedia untuk riwayat tiket dan komentar. Email akun yang dihapus dibebaskan; mendaftarkannya kembali menghasilkan ID baru tanpa mewarisi tiket lama. Assignment OPEN/IN_PROGRESS dikosongkan, versi/status baca diperbarui dan pemilik diberi notifikasi; assignment tiket selesai tetap menjadi riwayat. Semua perubahan dan audit penghapusan berada dalam satu transaksi. GET/PATCH/DELETE ulang untuk akun terhapus menghasilkan 404.

Error validasi mengembalikan penyebab spesifik dan/atau `details` per field. UI menampilkan pesan tersebut beserta langkah pemulihan; timeout, koneksi terputus, server bermasalah, dan sesi berakhir memiliki pesan berbeda. Detail infrastruktur internal tidak dikirim ke pengguna.

List menerima `search`, `status`, `priority`, `category_id`, `assignee_id`, `requester_id`, `created_from`, `created_to`, `scope=all|mine|assigned`, `page=1`, `limit=20` (maksimal 100). Tanggal memakai `YYYY-MM-DD`, inklusif, dengan batas hari WIB. Employee hanya melihat tiket miliknya dan tiket yang dibagikan melalui mention. Filter digabung dengan AND; pencarian nomor/subject tidak membedakan huruf besar/kecil. Urutan default `updatedAt DESC, id DESC`.

`sort` menerima `updated_desc`, `created_desc`, `created_asc`, `priority_desc`, atau `assignee_asc`. Server mengurutkan seluruh hasil yang boleh diakses sebelum mengambil halaman.

`GET /tickets/saved-filters?scope=mine|all` mengembalikan filter pribadi pada daftar tersebut. `POST /tickets/saved-filters` menerima `{name,scope,...filterDanSort}` dengan nama 1–60 karakter dan maksimal 30 filter per daftar. `DELETE /tickets/saved-filters/:filterId` menghapus filter milik akun pemanggil. Scope `all` memerlukan Support atau Admin.

`POST /tickets` menerima multipart dengan field pembuatan tiket yang sama dan hingga 10 file pada field `images`. File PNG, JPEG, atau WebP statis maksimal 5 MiB diproses bersama pembuatan tiket. Retry identik dengan `client_request_id` yang sama mengembalikan tiket dan lampiran yang sudah disimpan. `GET /tickets/:id` mengembalikan metadata lampiran tanpa storage key. `GET /tickets/:id/images/:attachmentId` menyajikan gambar privat kepada pengguna yang berhak mengakses tiket, dengan `?thumbnail=1` untuk thumbnail.

`read_state=unread|read` memfilter status baca milik pengguna sesi, termasuk sebelum count/pagination. Daftar dan detail mengembalikan `isUnread`. `POST /tickets/:id/read` menerima `{version}` yang benar-benar ditampilkan; versi lama tidak menghapus status belum dibaca dari pembaruan lebih baru. `POST /tickets/:id/unread` menandai tiket belum dibaca kembali. Preview tidak otomatis menandai dibaca; frontend mengirim read setelah detail/percakapan/aktivitas berhasil dimuat.

`GET /reminders?completed=true|false&ticket_id=<id>` mengembalikan `{data,dueCount}` untuk pengguna sesi. `POST /reminders` menerima `{ticket_id,due_at,note?}`. Waktu wajib di masa depan. `PATCH /reminders/:id` menerima `{due_at?,completed?,note?}`, dan `DELETE /reminders/:id` menghapus pengingat pribadi. Reschedule membuka kembali pengingat yang selesai. Waktu dikirim dalam ISO UTC dari input zona waktu browser. Membaca tiket atau notifikasi tidak menyelesaikan pengingat. Pengingat jatuh tempo ditampilkan pada halaman/ikon Pengingat melalui polling in-app 30 detik, tanpa email atau push eksternal.

`/tasks` berisi task pribadi pemilik sesi. `GET /tasks` menerima `from`, `to` (tanggal kalender WIB, inklusif), `status`, `priority`, `page`, dan `limit`; respons menyertakan ringkasan sesuai filter, timer aktif, dan jumlah pengingat jatuh tempo. `POST /tasks` menerima `title`, URL `source_url` opsional (HTTP/HTTPS), `scheduled_start` dan `scheduled_end` opsional sebagai pasangan, `reminder_minutes` opsional (1–525600), serta `priority` (LOW/MEDIUM/HIGH). `PATCH /tasks/:id` memperbarui field tersebut dan menerima `null` untuk menghapus sumber/jadwal/pengingat. Task tanpa jadwal tidak memiliki pengingat.

Timer: `POST /tasks/:id/timer/start` menerima `{pause_current?:boolean}`; `POST /tasks/:id/timer/pause` menjeda; `POST /tasks/:id/complete` menghentikan timer dan menyelesaikan task; `POST /tasks/:id/reopen` membuka task selesai kembali sebagai TODO tanpa menghapus durasi. Hanya satu timer per pengguna yang dapat berjalan. `PATCH /tasks/:id/duration` menerima `{actual_duration_seconds}` dan hanya dapat dipakai saat timer berhenti. `POST /tasks/reminders/check` menandai pengingat baru satu kali dan mengembalikan task baru jatuh tempo beserta total yang masih perlu diingat. `GET /tasks/export.csv` menerima filter daftar yang sama dan `locale=id-ID|en-US`; ekspor mencakup semua hasil filter, tidak hanya halaman aktif. Task, timer, ekspor, dan pengingat dibatasi ke akun pemanggil.

`GET /tickets/:id/links` mengembalikan tautan dua arah yang targetnya boleh diakses pengguna. `POST /tickets/:id/links` menerima `{reference,relation?}`; referensi berupa nomor `HD-`, UUID, URL `/tickets/:id`, atau URL preview `?preview=:id`. Hubungan `RELATED|RECURRENCE` disimpan satu kali meskipun referensi diulang atau arah dibalik. URL hanya diekstrak ID-nya dan tidak di-fetch. Target yang tidak ada dan yang tidak dapat diakses sama-sama mendapat respons 404. Tautan tidak memberi akses tambahan ke target. `DELETE /tickets/:id/links/:linkId` boleh dilakukan pembuat tautan atau support/admin. Perubahan tautan tercatat pada kedua tiket dan mengaktifkan kembali status belum dibaca bagi pembaca lain. Nomor tiket pasangan hanya ditampilkan di daftar tautan yang sudah memeriksa akses; riwayat dan notifikasi perubahan memakai teks umum.

Balasan dapat mengirim `mentions` sebagai daftar `user:<id>` dan/atau `group:<id>` di samping `body`. Jika tidak ada akses baru, balasan langsung dikirim. Jika mention menambah akses Employee, POST mengembalikan 422 dengan `details.mention_confirmation[0]` tanpa menyimpan balasan atau akses. Setelah pengirim mengonfirmasi, kirim ulang body yang sama, `client_request_id` yang sama, dan nilai `mention_confirmation` dari respons. Jika himpunan penerima akses berubah, API meminta konfirmasi baru. Akses baru mencakup riwayat dan lampiran tiket. Notifikasi dikirim ke penerima unik, pemilik dan petugas sesuai peristiwa, selain pelaku sendiri.

Semua pengguna yang sudah boleh membalas, termasuk peserta Employee, dapat menyebut akun aktif dan grup. Support/Admin sudah punya akses lewat role dan menerima notifikasi tanpa penambahan akses peserta. Perubahan anggota atau penghapusan grup tidak menarik akses yang sudah diberikan. Admin dapat mencabut akses eksplisit per tiket lewat **Akses tambahan tiket**. Sesudah dicabut, API memeriksa ulang izin pada tiket, media, reminder, notifikasi, dan tautan terkait. Mention yang disetujui di kemudian hari dapat memberi akses lagi.

## Status dan konsistensi

- OPEN ke IN_PROGRESS.
- IN_PROGRESS ke OPEN atau RESOLVED.
- RESOLVED ke IN_PROGRESS atau CLOSED.
- CLOSED tidak dapat dibuka kembali pada MVP.

Sertakan `version` dari detail saat PATCH untuk mencegah overwrite perubahan pengguna lain. Versi lama mendapat 409 dan harus dimuat ulang. UI mengirim hanya field yang berubah. Resolusi mengisi `resolvedAt`; reopen mengosongkannya; close mengisi `closedAt`. Assignment harus petugas aktif dengan role Support/Admin atau `null` untuk melepasnya. Perubahan properti dan event dicatat pada transaksi yang sama; komentar dan event juga atomik.

Semua waktu API berbentuk ISO UTC. UI mengonversi timestamp ke zona waktu browser; definisi grafik harian dan ISO week tetap UTC dan diberi label. Rata-rata hanya tiket berstatus RESOLVED; jika belum ada, API mengembalikan `null` dan UI menampilkan “Belum ada data”.

## Swagger

Development tersedia pada `/api/docs`, schema `/api/docs-json`. Login melalui operasi `/auth/login`, salin `csrfToken`, lalu sertakan `X-CSRF-Token` untuk operasi mutasi. Cookie disimpan browser. Swagger dimatikan pada production; panduan ini tetap berlaku. Error umum: 401 sesi, 403 izin/CSRF, 404 data, 409 konflik, 422 validasi, 429 batas login, 500 error aman, 503 DB tidak tersedia.

## Retry, pagination, SLA dan laporan

`client_request_id` pada create tiket adalah UUID opsional. Client resmi menyimpan key bersama draft; retry payload sama oleh requester sama mengembalikan tiket semula tanpa event/notifikasi ganda. Memakai ulang key untuk payload berbeda menghasilkan 409. Tanpa key, perilaku client lama tetap diterima. Key tidak boleh dipakai untuk perubahan data baru.

`GET /tickets/:id/comments?cursor=<commentId>` mengembalikan array maksimal 50 komentar terbaru sebelum cursor, tetap dalam urutan kronologis di tiap halaman. Gunakan ID item pertama sebagai cursor halaman lebih lama; halaman kurang dari 50 berarti habis. Cursor harus berasal dari tiket tersebut. `GET /notifications?cursor=<notificationId>` mengembalikan `{data,unreadCount,nextCursor}` di dalam envelope standar; pakai nextCursor sampai null. UnreadCount mencakup seluruh notifikasi yang masih boleh diakses, bukan hanya halaman saat ini. Cursor asing/tidak terlihat ditolak. Akses tiket diperiksa ulang pada daftar, count dan mark-read notifikasi serta CRUD pengingat.

`GET /settings/sla` untuk Admin/IT Support mengembalikan `{enabled,targets:[{priority,firstResponseHours,resolutionHours}]}`. `PUT /settings/sla` hanya Admin dengan bentuk sama, empat prioritas unik, integer 1–8760 jam. Metadata database tidak diterima sebagai field target. Penyimpanan dicatat dalam audit secara atomik.

`GET /reports/weekly?from=YYYY-MM-DD&to=YYYY-MM-DD` untuk Admin/IT Support menerima tanggal kalender valid dengan rentang inklusif maksimal 366 hari. Hari dan bucket Senin memakai WIB. Setiap tiket masuk ke metrik penyelesaian pada periode pertama selesai, dengan durasi dihitung sejak dibuat. StatusCounts tetap menunjukkan status terkini dari tiket yang dibuat pada periode tersebut. Dashboard memakai ISO week UTC sesuai Requirement 8.1.

`GET /dashboard/summary?days=14` memilih rentang data volume harian. Nilai yang diterima adalah `7` (default), `14`, dan `30`. `weeklyVolume` tetap menjadi nama field respons dan memuat hitungan masuk serta selesai per hari UTC. `activeByPriority` mencakup tiket berstatus `OPEN` atau `IN_PROGRESS` saat ini dan tidak mengikuti rentang volume.

SLA respons membagi jumlah respons tepat waktu dengan **sudah direspons + belum direspons yang melewati target**. Laporan menampilkan tiket yang masih menunggu dan histori tanpa snapshot peran secara terpisah. SLA penyelesaian memakai prioritas saat tiket pertama selesai. Untuk data lama, migrasi mengambil prioritas dari riwayat yang tersedia atau memakai prioritas saat upgrade. Target SLA yang berlaku saat laporan dibuka tetap menjadi pembanding.

Nilai null untuk field tiket wajib ditolak; `assignee_id:null` tetap diperbolehkan untuk melepas penugasan. Error nested memakai path seperti `targets.0.firstResponseHours`, sehingga penyebab dapat ditampilkan pada input yang sesuai.
