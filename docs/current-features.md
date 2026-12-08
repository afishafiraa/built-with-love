# Fitur dan batasan saat ini

Ditinjau dari source pada 27 November 2026, termasuk revisi section Mempelai dalam commit yang menyertakan dokumen ini. Status deployment, DNS, dan layanan eksternal perlu diperiksa tersendiri melalui [panduan operasional](production-configuration.md).

## Pengalaman tamu

| Bagian | Perilaku yang tersedia |
| --- | --- |
| Link pribadi | Dashboard membuat `?to=Nama+Tamu&ref=<6-karakter>`. Label nama pada URL dibatasi 20 karakter Unicode; nama lengkap tetap disimpan dan ditampilkan dari record server. `ref` menentukan identitas undangan. Format `?to=slug-token8digit` lama tetap didukung. |
| Akses | Root tanpa link tamu dan link tidak valid tidak membuka konten pribadi. Link yang sama dapat digunakan lintas perangkat. Memiliki link berarti dapat mengakses undangan tersebut; tidak ada verifikasi identitas penerima. |
| Sampul | Poster amplop tertutup, nama tamu, dan tombol buka. Ketukan memutar animasi amplop, kemudian transisi kertas menuju hero. Nama dan tanggal terpisah di sampul dihilangkan; tulisan yang tertanam di video dipertahankan. |
| Hero dan section | Hero watercolor, dua karakter ilustrasi asli tanpa frame yang tampil bersebelahan pada section Mempelai. Bagian bawah karakter melebur ke sapuan watercolor transparan dengan bunga kecil. Pengenalan setiap mempelai tersusun vertikal dengan nama lengkap bergaya tulisan tangan, orang tua, dan Instagram. Foto mempelai lama tidak dirender. Section lain mencakup quote, countdown lengkap hingga detik, acara, lokasi, cerita benang merah, RSVP, ucapan, tanda kasih, dan penutup. Hero memakai fade bertahap; reveal scroll berlangsung sekitar 2–4,4 detik dan diputar sekali. Reduced motion menonaktifkan animasi. |
| Bahasa | Tombol bulat ID/EN tersedia pada sampul dan isi. Copy, tanggal, parkir, dan cerita mendukung dua bahasa. Cerita EN memakai field EN, lalu fallback ke cerita Indonesia yang diisi (babak kosong tetap disembunyikan). Sapaan `Bapak/Ibu` pada nama orang tua menjadi `Mr./Mrs.` dalam EN. Nama dan gelar lainnya tetap dipertahankan. |
| Acara dan lokasi | Tombol utama acara menyimpan tanggal melalui Google Calendar. Tombol buka peta berada di bawah peta lokasi. Belum ada unduhan kalender `.ics`. |
| Musik | Audio mulai saat hero ditampilkan. Tamu dapat play/pause; musik dijeda saat tab/aplikasi ditinggalkan dan otomatis lanjut kembali saat kembali ke halaman (termasuk ketika modal amplop digital sedang terbuka) maupun pada interaksi sentuh/klik pertama bila browser seluler menahan autoplay. Mendukung file audio bawaan, upload Storage (maks. 10 MB/lagu), YouTube, dan fallback nada sintetis. |
| RSVP | Hadir/tidak hadir dan jumlah 1–2 orang ditentukan langsung oleh tamu saat mengisi RSVP (tanpa pembatasan kuota di awal dari Dashboard). Jawaban disimpan di server dan dimuat pada perangkat lain. Jawaban gagal kirim disimpan di outbox browser untuk dicoba kembali saat koneksi/halaman aktif. |
| Ucapan | Maksimal dua ucapan per undangan, ditegakkan server. Daftar tampil empat ucapan per halaman dengan navigasi ikon dan penyegaran berkala. Setiap teks ucapan memiliki batas tinggi (`max-height`) dengan scroll internal tipis bila teks panjang. Keterangan kuota tidak muncul sebelum batas tercapai. Admin dapat menyembunyikan, menampilkan, atau menghapus ucapan. |
| Amplop digital | Rekening/alamat tampil hanya bila diisi. Modal menyediakan salin nomor/alamat, close, tap luar, Escape, dan swipe down saat konten berada di posisi paling atas. Isi modal tetap dapat di-scroll. Fokus keyboard dijaga di dalam dialog dan dikembalikan saat ditutup. Tidak ada pembayaran langsung. |
| Hari H | Kartu praktis muncul pada tanggal acara menurut `Asia/Jakarta`, atau melalui preview Hari H. Berisi jadwal, alamat, peta, salin alamat, parkir/kontak opsional, serta QR bagi tamu yang RSVP hadir. |
| Share preview | Metadata server memakai judul dinamis `Wedding Invitation {Groom} & {Bride}` dari konfigurasi terbit, tanggal pernikahan sesuai bahasa undangan, dan logo kecil `/share-logo-small-v2.png`. Platform berbagi mengelola cache preview sendiri. |

## Alat pengelola

| Halaman | Fitur |
| --- | --- |
| Navigasi admin | Bar navigasi bersama (`AdminNav`) tersedia di bagian atas Dashboard, Studio, dan Scanner Check-in dengan lebar dan tinggi seragam untuk berpindah halaman secara instan, membuka pratinjau undangan (`/?preview=1`), serta keluar dari sesi. Untuk sesi petugas (`usher`), navigasi otomatis dibatasi hanya pada Scanner Check-in. |
| Dashboard | Terbagi menjadi dua section terpisah: **Tambah Tamu Baru** dengan kategori `Pihak CPP` / `Pihak CPW` (tanpa input kuota kursi di awal karena tamu memilih 1–2 orang saat RSVP), serta **Daftar Tamu** dengan pencarian, filter pihak (`Semua Pihak`, `Pihak CPP`, `Pihak CPW`), filter status (termasuk `Sudah RSVP`, `Belum RSVP`, dan `Terkirim · Belum RSVP`), sticky pagination `10/30/50` tanpa lompat posisi layar, ekspor CSV, antrean WA, tombol aksi ikon per tamu (preview pesan Undangan/Pengingat RSVP, salin link, QR, edit, hapus), dan moderasi ucapan berbasis ikon. |
| Pesan undangan | Preview mendukung mode **Undangan** dan **Pengingat RSVP** (follow-up) dalam Bahasa Indonesia maupun English. Nomor opsional; isi pesan dan link tetap bisa dibagikan lewat kanal lain. Nomor dengan awalan `+` mempertahankan kode negara; `08…` dinormalisasi menjadi kode Indonesia. |
| Status pengiriman | Toggle manual menandai undangan sudah dikirim melalui WhatsApp, email, DM, atau kanal lain. Membuka WhatsApp atau menyalin pesan tidak membuktikan pesan terkirim; pengelola mengonfirmasinya sendiri. Antrean WhatsApp memuat tamu bernomor valid yang belum ditandai terkirim. |
| Studio | Edit konten, cerita ID/EN, jadwal, lokasi, logistik, hadiah, font, hashtag, ilustrasi, dan 26 slot ornamen aktif. **Reset** mengembalikan draf ke setelan terbitan terakhir di server, sedangkan **Hard Reset** mengembalikan seluruh isi ke template awal sekali. Pustaka musik mendukung unggah lagu ke Supabase Storage (`invitation-audio`, maks. 10 MB/lagu; MP3, M4A, MP4, WAV, OGG, AAC), tautan YouTube / YouTube Music, pratinjau putar, serta penghapusan lagu unggahan Storage maupun penghapusan lagu bawaan dari daftar. Riwayat, perbandingan field, dan pemulihan versi tersedia. |
| Check-in | Kamera, unggah gambar QR, pencarian manual berdasarkan nama atau kode `Ref`, serta link `/checkin?g=ref:<kode>` (link lama tetap kompatibel). Petugas melihat nama, kategori, jumlah tamu RSVP, peringatan scan ganda beserta jam check-in pertama (WIB), serta tombol **Batalkan check-in (Undo)** bila terjadi kesalahan konfirmasi. |

Studio, Dashboard, dan check-in memakai sesi delapan jam dengan cookie HttpOnly, CSRF, dan pemeriksaan same-origin. Tersedia pemisahan role opsional melalui `USHER_PASSWORD_HASH` untuk petugas meja penerima tamu yang hanya diizinkan mengakses `/checkin` (`getGuestById`, `searchGuestsForCheckIn`, `checkIn`, `undoCheckIn`), sedangkan `ADMIN_PASSWORD_HASH` mengakses seluruh halaman pengelola.

## Batasan produk

- Angka check-in adalah jumlah record undangan yang tercatat hadir, bukan jumlah orang aktual di pintu. Jumlah kursi berasal dari RSVP.
- Belum ada mode check-in offline, pengiriman pesan otomatis, impor CSV massal, atau pemeriksaan duplikasi tamu saat impor.
- Belum ada galeri atau upload foto oleh tamu. Tidak ada OTP atau pembatasan akses ke satu browser.
- Daftar di atas menjelaskan batasan; bukan daftar fitur yang telah disetujui untuk dikerjakan.

## Data dan media

Database runtime adalah Supabase PostgreSQL. Tabel aplikasi mencakup `guests`, `wishes`, `events`, `invitation_config`, dan `invitation_config_versions`; bucket media adalah `invitation-assets` serta `invitation-audio`. Akses data tamu dan konfigurasi melalui Vercel Functions; credential database tetap di server. Upload audio menggunakan signed upload URL ke Storage.

Aset amplop memakai sumber 720p dan hasil MP4 dengan matte transparansi yang direkonstruksi di canvas. Pengunjung tidak mengunduh sumber video 1080p. Dashboard, Studio, dan scanner dimuat terpisah dari bundle halaman tamu. Panduan memperbarui amplop ada di [operasional production](production-configuration.md#memperbarui-aset-amplop).
