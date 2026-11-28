# Undangan Pernikahan

Undangan digital React/TypeScript dan Vite, dengan Vercel Functions serta Supabase PostgreSQL + Storage. Domain undangan: https://hanif-afi.my.id.

## Menjalankan aplikasi

Gunakan Node.js 22.6+ untuk menjalankan skrip pengujian TypeScript.

```bash
npm ci
cp .env.example .env
```

Untuk pratinjau visual, biarkan `VITE_DEMO_MODE=true` lalu jalankan:

```bash
npm run dev
```

Buka `/?preview=1`. Preview mengikuti draf Studio di browser yang sama dan tidak menyimpan RSVP atau ucapan ke server.

Untuk pengujian full-stack, isi credential server pada `.env`, ubah `VITE_DEMO_MODE=false`, lalu jalankan `npm run dev:full`. Buka **http://localhost:3000/dashboard**. Perintah ini menjalankan Vite dan handler API yang sama dengan production secara lokal, tanpa login atau mengambil konfigurasi dari Vercel CLI. Supabase tetap membutuhkan koneksi internet dan migration database yang sesuai. Vite biasa (`npm run dev`) tidak menyediakan endpoint `/api/*`.

Untuk menguji runtime Vercel CLI secara khusus, gunakan `npm run dev:vercel`. Jika port 3000 sedang dipakai, hentikan server lama terlebih dahulu; `dev:full` melaporkan konflik port dan tidak berpindah port otomatis.

## Panduan

| Dokumen | Isi |
| --- | --- |
| [Fitur saat ini](docs/current-features.md) | Alur tamu, Dashboard, Studio, check-in, serta batasan produk. |
| [Operasional production](docs/production-configuration.md) | Environment, migration, deploy, domain, monitoring, dan pemulihan. |

Dokumentasi disesuaikan dengan source pada 25 November 2026. Proposal fitur yang dibatalkan dan laporan revisi desain yang sudah digantikan tidak menjadi backlog aktif.

## Rute

| Rute | Fungsi |
| --- | --- |
| `/?to=Nama+Tamu&ref=ABC234` | Bentuk link pribadi; nama hanya label, `ref` diverifikasi server. Contoh ini bukan token tamu aktif. |
| `/?to=slug-token8digit` | Format link lama yang tetap didukung. |
| `/?preview=1` | Pratinjau draf lokal tanpa link tamu. |
| `/dashboard` | Daftar tamu, pesan undangan, RSVP, ucapan, QR, dan ekspor CSV. |
| `/studio` | Konten, aset, preview, publikasi, dan riwayat konfigurasi. |
| `/checkin` | Scan/unggah QR dan konfirmasi kehadiran oleh admin. |

Tautan tamu dibuat melalui Dashboard. Link personal dapat dibuka di beberapa perangkat; tidak ada OTP atau penguncian browser.

## Struktur source

| Path | Isi |
| --- | --- |
| `src/pages/` | Halaman tamu dan pengelola. |
| `src/components/` | Pemutar amplop, navigasi, dan gerbang login admin. |
| `src/styles/garden-theatre.css` | Tema watercolor aktif dan animasi scroll. |
| `src/styles/blossom.css` | Layout dasar dan fallback. |
| `src/config/` | Konten contoh, copy ID/EN, font, musik, dan slot aset. |
| `src/lib/` | API client, link tamu, musik, outbox RSVP, dan gestur modal. |
| `api/`, `server/`, `shared/` | Endpoint, sesi admin, validasi, database, metadata share, dan referensi tamu. |
| `supabase/migrations/` | Schema, RPC, constraint, RLS, dan bucket Storage. |
| `assets/source/`, `public/assets/` | Sumber amplop dan aset yang disajikan ke browser. |

Konten asli diterbitkan dari Studio. Untuk override visual lokal, salin `src/config/invitation.local.example.ts` menjadi `src/config/invitation.local.ts`; file ini di-ignore Git dan tidak dipakai pada build production.

## Pemeriksaan

```bash
npm run preflight
```

Menjalankan lint, typecheck server, kontrak API, tes otomatis, build, dan pemeriksaan kebocoran credential ke frontend. `npm run check:database` adalah pemeriksaan read-only terpisah yang memakai credential di `.env` dan mengakses database yang dikonfigurasi.

Build dapat memperingatkan bahwa `/fonts/display.*` tidak ada. Berkas tersebut hanya diperlukan bila memilih font custom di Studio; lihat [panduan font](public/fonts/README.txt). Lisensi font tetap disertakan di repository.
