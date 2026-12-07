# Operasional production

Diperbarui berdasarkan source pada 25 November 2026. Panduan ini menjelaskan konfigurasi aplikasi; keberhasilan deploy, migration, DNS, dan aktivasi monitor harus dibuktikan di layanan terkait.

## Arsitektur dan environment

Browser memanggil Vercel Functions same-origin (`/api/auth`, `/api/public`, `/api/admin`). Functions memakai Supabase PostgreSQL + Storage. Region Vercel dikonfigurasi `sin1`. Root HTML dirender melalui `/api/invitation` agar metadata share mengikuti nama mempelai yang terbit.

| Variable | Pemakaian |
| --- | --- |
| `SUPABASE_URL` | URL project database, server-only. |
| `SUPABASE_SECRET_KEY` | Secret key database, server-only. |
| `ADMIN_PASSWORD_HASH` | Hash password admin penuh (`/dashboard`, `/studio`, `/checkin`), hasil `npm run security:set-password`. |
| `USHER_PASSWORD_HASH` | Opsional, hash password khusus petugas meja penerima tamu (hanya memiliki akses ke `/checkin`). Buat dengan `npm run security:set-password`. |
| `SESSION_SECRET` | Nilai acak minimal 32 karakter untuk sesi admin. |
| `CRON_SECRET` | Nilai acak minimal 32 karakter untuk Vercel Cron. |
| `KEEPALIVE_SECRET` | Opsional, token terpisah untuk monitor VPS. |
| `VITE_DEMO_MODE` | `true` hanya untuk demo visual; hapus atau set `false` pada full-stack/production. |

Gunakan nilai berbeda untuk setiap secret. Jangan memberi prefix `VITE_` pada credential server, menyimpan password asli di source, atau mengirim secret lewat URL. `.env`, `.env.monitor`, dan `src/config/invitation.local.ts` di-ignore Git. Perubahan environment production memerlukan deployment baru.

Lokal: `npm ci`, salin `.env.example` ke `.env`, isi credential, lalu gunakan `npm run dev:full`. Vite dan handler `api/*.ts` berjalan bersama di **http://localhost:3000**, termasuk `/dashboard`, `/studio`, dan `/checkin`. Server memuat `.env.local` lalu `.env` tanpa menimpa variable dari shell, dan tetap menerapkan login serta CSRF pada API. Startup tidak memanggil Vercel API; koneksi Supabase tetap dibutuhkan untuk data. `npm run dev:vercel` tersedia untuk pengujian runtime Vercel CLI. `npm run dev` hanya menyediakan frontend; `/?preview=1` dapat dipakai untuk melihat draf lokal.

## Database dan deployment

Jika resolver OS gagal (`ENOTFOUND`/`EAI_AGAIN`), `dev:full` mencoba DNS IPv4 yang sudah tercantum di konfigurasi resolver sistem. Fallback berlaku hanya pada proses development, mempertahankan hostname dan verifikasi TLS, serta tidak mengganti DNS komputer. Terminal mencatat saat fallback berhasil dipakai. Kegagalan DNS maupun Supabase tetap dilaporkan sebagai kegagalan; aplikasi tidak memakai data tiruan sebagai pengganti database.

Jalankan migration yang belum diterapkan dalam urutan nama, sebelum merilis kode yang membutuhkannya:

1. [Schema awal](../supabase/migrations/202609160001_initial_schema.sql): tabel, RPC, RLS, dan bucket gambar.
2. [Storage audio](../supabase/migrations/202609160002_audio_storage.sql): bucket audio.
3. [RSVP dan riwayat konfigurasi](../supabase/migrations/202611060001_rsvp_and_config_history.sql): bootstrap RSVP serta versi publish/restore Studio.
4. [Batas ucapan](../supabase/migrations/202611160001_wish_limit.sql): maksimal dua ucapan per undangan dan penanganan retry.
5. [Wedding Gift per tamu](../supabase/migrations/202611270001_guest_wedding_gift.sql): pengaturan tampil/sembunyi hadiah; default aktif untuk tamu lama dan baru. Bootstrap tamu tanpa hadiah tidak mengirim detail rekening dan alamat hadiah.
6. [RSVP fleksibel 1–2 kursi, deteksi duplikasi check-in, & batas audio 10 MB](../supabase/migrations/202612070001_p0_fixes.sql): mengizinkan tamu memilih 1 atau 2 kursi saat RSVP, status `alreadyCheckedIn` beserta waktu kedatangan pertama pada RPC check-in, serta batas ukuran file 10 MB per lagu pada bucket `invitation-audio`.

Di Dashboard, gunakan **Edit → Tampilkan Wedding Gift → Simpan perubahan** untuk mengatur tamu tertentu. Pengaturan juga tersedia saat menambah tamu. Link tetap sama; perubahan terlihat setelah tamu memuat ulang undangan. Preview Studio tetap menampilkan hadiah jika detail hadiah terisi.

Jangan mengubah migration yang sudah diterapkan; buat migration baru untuk perubahan schema berikutnya. Periksa riwayat migration project sebelum menjalankan SQL.

```bash
npm run preflight
```

Preflight menjalankan lint, typecheck server, kontrak API, tes otomatis, build, serta pemeriksaan credential pada source frontend/bundle. Opsional, jalankan `npm run check:database` untuk pemeriksaan read-only database menggunakan `.env`; diperlukan satu record tamu dan konfigurasi terbit. Pemeriksaan ini mengakses database yang tercantum di `.env`.

Vercel menjalankan build `npm run build && node scripts/prepare-vercel.mjs`. Script terakhir mengubah `dist/index.html` menjadi `dist/invitation-shell.html` agar rewrite root tetap melewati handler metadata. Jangan menghapus langkah tersebut dari build Vercel.

## Domain dan preview link

Domain yang dipakai adalah `hanif-afi.my.id`; pengelolaan DNS dilakukan melalui Domainesia dan hosting aplikasi melalui Vercel. Jika perlu memperbaiki DNS, cocokkan record dengan instruksi **Settings → Domains** pada project Vercel yang benar. Gunakan nilai yang ditampilkan untuk project tersebut; jangan menyalin IP/CNAME lama. Lihat [panduan domain Vercel](https://vercel.com/docs/domains/working-with-domains/add-a-domain).

Dashboard membentuk link/QR dari origin tempat Dashboard dibuka. Gunakan domain undangan saat membuat link baru. Pertahankan domain deployment lama yang masih digunakan pada link yang telah dibagikan.

Judul share mengambil `groomName` dan `brideName` dari konfigurasi terbit. Deskripsi preview menampilkan tanggal dari `dateISO` sesuai `lang`: `Sunday, January 3rd, 2027` untuk Inggris atau `Minggu, 3 Januari 2027` untuk Indonesia. Tanggal kosong/tidak valid tidak menghasilkan deskripsi. Logo memakai `public/share-logo-small-v2.png` (256 × 256), dengan kartu Twitter `summary` untuk thumbnail kecil. Platform pesan menentukan ukuran kartu akhirnya; metadata tidak bisa memaksa layout WhatsApp. URL gambar baru membantu menyegarkan cache gambar, tetapi kartu pada pesan lama bisa tetap tersimpan. Jika preview berbeda dari metadata terbaru, periksa deployment dan metadata HTML terlebih dahulu, kemudian cache pada platform berbagi. Draf lokal Studio tidak mengubah metadata share server.

Palet undangan tetap sama saat preferensi OS terang/gelap. HTML awal dan CSS root mendeklarasikan `color-scheme: only light` agar browser yang mendukungnya tidak mengubah warna otomatis. Samsung Internet dengan **Force Dark mode for web content** dapat mengabaikan deklarasi situs dan mengubah warna/gambar; kesamaan warna dalam mode paksa tersebut harus diperiksa pada perangkat asli dan tidak dapat dijamin oleh CSS. Lihat [penjelasan Samsung](https://developer.samsung.com/browser/blog/en/2020/12/15/dark-mode-in-samsung-internet).

## Pemeriksaan setelah deploy

Gunakan record tamu uji untuk operasi yang menulis data; jangan mencoba hapus atau moderasi pada data tamu asli.

1. Pastikan HTTPS/domain valid, `VITE_DEMO_MODE` tidak aktif, dan deployment berasal dari commit yang dimaksud.
2. Root tanpa referensi tidak membuka konten pribadi. Link valid membuka nama yang sesuai record server; ref tidak valid ditolak. Uji juga link lama yang masih dibagikan.
3. Periksa poster, playback amplop, transisi hero, musik setelah hero, serta pause/resume saat pindah tab. Uji reduced motion.
4. Ubah ID/EN; periksa nama orang tua, tanggal, cerita, dan teks amplop. Periksa tombol kalender di acara dan tombol peta di bawah map.
5. Buka modal amplop: uji close, tap luar, Escape, fokus keyboard, scroll isi, dan swipe down dari posisi teratas. Uji sentuhan pada HP fisik.
6. Kirim RSVP pada record uji, muat link di perangkat lain, lalu periksa status. Uji maksimal dua ucapan, pagination, serta notifikasi batas tercapai.
7. Login Dashboard: periksa pagination/filter, pesan ID/EN, nomor internasional/nomor kosong, copy body, dan toggle pengiriman. Jangan mengirim pesan sungguhan hanya untuk smoke test.
8. Studio: periksa draf, preview Hari H, riwayat/perbandingan versi, dan publish/restore bila memang ada perubahan yang disetujui. Restore membuat publikasi baru.
9. Scanner: scan QR record uji, konfirmasi nama, dan periksa status di Dashboard. Status check-in tidak dapat di-undo dari UI.
10. Pastikan endpoint keep-alive yang terautentikasi berhasil membaca konfigurasi. Lakukan pemeriksaan perangkat/browser sesuai cakupan perubahan; tes otomatis tidak menggantikan pengujian gestur di HP.

## Keep-alive dan monitor opsional

`vercel.json` menjadwalkan `GET /api/keep-alive` pada `17 3 * * *` (03.17 UTC / 10.17 WIB). Endpoint menerima bearer `CRON_SECRET` atau `KEEPALIVE_SECRET` yang valid. Hasil `200` dengan `ok:true` berarti konfigurasi berhasil dibaca; tanpa token valid menghasilkan `401` ketika secret sudah dikonfigurasi, sedangkan konfigurasi/layanan yang tidak tersedia menghasilkan `503`.

Periksa Cron dan log Functions di Dashboard Vercel. Jadwal yang terpicu belum membuktikan pembacaan database berhasil. Keep-alive tidak menjamin ketersediaan; jika project dipause, resume melalui Supabase Dashboard dan ulangi pemeriksaan. Acuan kebijakan: [Supabase Project Pausing](https://supabase.com/docs/guides/platform/free-project-pausing).

Script monitor email tersedia, tetapi keberadaan script tidak membuktikan monitor sudah terpasang pada VPS. Untuk mengaktifkannya bila diperlukan:

1. Gunakan Node.js 22.6+, salin source ke VPS dan jalankan `npm ci --omit=dev`.
2. Salin [.env.monitor.example](../.env.monitor.example) menjadi `.env.monitor`. Isi `MONITOR_URL` dengan origin HTTPS production, `KEEPALIVE_SECRET` yang sama dengan server, penerima email, credential SMTP, dan lokasi state yang writable.
3. Batasi akses `.env.monitor` dengan `chmod 600`. Jangan commit credential SMTP atau email pribadi.
4. Jalankan `npm run monitor:test-email`, lalu `npm run monitor:check`. Keduanya dapat mengirim email ke penerima yang dikonfigurasi.
5. Jadwalkan pemeriksaan melalui cron VPS. Contoh berikut memakai path instalasi yang perlu disesuaikan:

```cron
17 */6 * * * cd /opt/wedding-invitation/app && /usr/bin/npm run monitor:check >> /opt/wedding-invitation/monitor.log 2>&1
```

Monitor mengirim email saat gagal, pulih, dan mengingatkan kegagalan sesuai `MONITOR_REMINDER_HOURS` (default 24). Kegagalan cek menghasilkan exit code 1. Gunakan state terpisah untuk pengujian kegagalan/pemulihan dan lindungi log agar tidak memuat credential.

## Pemulihan

- **Konten salah:** bandingkan riwayat Studio dan pulihkan versi yang benar. Pemulihan membuat versi baru; draf lokal bukan backup database.
- **Deployment gagal:** rollback ke deployment Vercel terakhir yang sehat. Rollback kode tidak membalik migration atau data tamu.
- **Database tidak tersedia:** periksa status project, environment server, dan log Functions. Setelah pulih, cek bootstrap serta keep-alive; jangan menyalakan backend writer kedua.
- **Kehilangan data:** gunakan prosedur backup/restore database dan Storage yang sesuai. CSV tamu dan riwayat Studio tidak mencakup seluruh database/media. Berkas recovery lokal di `.migration/` tidak digunakan runtime.
- **Domain bermasalah:** perbaiki DNS/sertifikat melalui pengaturan domain; gunakan URL deployment yang masih terhubung sebagai jalur sementara. Tidak perlu mengubah data tamu untuk memperbaiki DNS.

## Memperbarui aset amplop

Sumber yang dipakai: `assets/source/open-envelope-720.mp4` dan `assets/source/close-envelope.webp`. Sumber 1080p tetap disimpan sebagai arsip aset. Browser memuat hasil `public/assets/ivory-garden/open-envelope-alpha.mp4` serta poster `close-envelope.webp` di folder yang sama.

Jangan langsung mengganti MP4 hasil dengan video biasa: bagian bawah MP4 menyimpan matte alpha yang dibaca `EnvelopePlayback.tsx`. Converter menghapus latar putih di luar amplop, mempertahankan putih kartu, dan menyelaraskan poster dengan frame video.

Bila sumber berubah, jalankan converter di environment Python terpisah dengan Pillow, NumPy, dan imageio-ffmpeg:

```bash
python3 -m venv /tmp/invitation-media-venv
/tmp/invitation-media-venv/bin/python -m pip install Pillow numpy imageio-ffmpeg
/tmp/invitation-media-venv/bin/python scripts/prepare-envelope-video.py
npm run build
```

Default converter adalah lebar 540 px, 24 fps, CRF 20. Periksa transparansi, ukuran hasil, keselarasan poster, dan transisi hero setelah konversi. Pertahankan berkas lisensi font; font custom opsional dijelaskan pada [panduan font](../public/fonts/README.txt).
