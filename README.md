# BandingKos

BandingKos membantu calon penghuni kos menyeleksi kandidat dari catatan mereka sendiri. Kamu bisa membandingkan biaya bulanan dengan dana bulan pertama, menyaring syarat, dan melihat informasi yang masih perlu ditanyakan sebelum mengambil keputusan.

![Daftar kandidat fiktif dan biaya bulan pertama](docs/desktop.jpg)

[Tampilan awal](docs/awal.jpg) · [Cadangan yang ditolak](docs/validasi.jpg) · [Tampilan ponsel](docs/ponsel.jpg)

## Cara menjalankan

Ekstrak ZIP, buka **BandingKos.html** di Chrome atau Edge, lalu klik **Muat contoh**. HTML sudah memuat Vue, gaya, dan logika sehingga bisa dibuka tanpa instalasi atau internet.

1. Klik **Tambah kos**. Isi sewa, tambahan rutin seperti listrik atau iuran, dan total dana satu kali seperti deposit. Gunakan angka rupiah bulat tanpa titik pemisah. Kosongkan yang belum diketahui. Isi **0** jika tambahan atau dana satu kali sudah dipastikan nol.
2. Atur batas bulanan, tipe penghuni, persyaratan kamar mandi, dan syarat ketersediaan. Untuk menilai catatan ketersediaan, isi tanggal acuan dan tanggal saat informasi kandidat dicek.
3. Gunakan filter **Cocok**, **Perlu konfirmasi**, atau **Di luar kriteria**. Setiap kandidat menampilkan alasan status sehingga kamu tahu apa yang perlu ditanyakan.
4. **Unduh CSV** mengekspor semua kandidat dengan status dan alasan. **Simpan JSON** menyimpan daftar dan kriteria untuk dipindahkan. Gunakan **Buka JSON** untuk memulihkannya.

## Contoh fiktif

Batas bulanan contoh adalah Rp750.000, dengan kamar mandi dalam dan ketersediaan sebagai syarat.

| Kandidat | Biaya bulanan | Dana bulan pertama | Hasil |
| --- | ---: | ---: | --- |
| Pondok Pagi | Rp700.000 | Rp850.000 | Cocok |
| Kamar Halaman | Rp600.000 | Rp600.000 | Catatan tersedia perlu dicek ulang |
| Rumah Sore | Minimal Rp620.000 | Belum lengkap | Tambahan bulanan belum diketahui |
| Paviliun Langit | Minimal Rp780.000 | Belum lengkap | Di luar batas bulanan |

Nama dan nilai contoh dibuat untuk mencoba aplikasi. Status ketersediaan mengikuti catatan yang dimasukkan pengguna. Untuk syarat tersedia, catatan dinilai segar jika tanggal cek berada dalam rentang 0–7 hari sebelum tanggal acuan. Tanggal acuan tersimpan dan bisa diubah saat membandingkan kembali.

## Aturan biaya dan penyimpanan

- **Biaya bulanan** = sewa + tambahan bulanan. Bila salah satu belum diketahui, hasil sementara ditampilkan sebagai batas bawah. Kandidat sudah di luar anggaran apabila batas bawahnya sendiri melewati batas.
- **Dana bulan pertama** = biaya bulanan lengkap + dana satu kali. Perhitungan ini mengasumsikan total satu bulan dan semua biaya satu kali perlu disiapkan di awal. Jadwal pembayaran dan sifat deposit mengikuti kesepakatan dengan pemilik.
- **Jaminan klasifikasi.** Kandidat hanya berstatus **Cocok** jika biaya bulanan lengkap dan semua syarat aktif terkonfirmasi. Pelanggaran yang sudah diketahui didahulukan dibanding informasi yang masih kosong. Urutan hasil dan CSV deterministik untuk masukan dan tanggal acuan yang sama.
- **Jaminan impor.** Setiap kandidat diperiksa sebelum daftar diganti. JSON rusak, ID ganda, dan data di luar batas mempertahankan daftar serta CSV sebelumnya. Hingga 60 kandidat dan cadangan 64 KiB didukung.
- Penyimpanan otomatis mengikuti lokasi file dan kebijakan browser. Cadangan JSON dapat dipindah tanpa mengandalkan penyimpanan browser. Penulisan memakai satu snapshot utuh. Untuk penyuntingan berkelanjutan gunakan satu tab.

## Source dan pengujian

`src/core.js` menangani validasi, klasifikasi, dan CSV. `src/app.js` mengelola interaksi dan penyimpanan. `src/page.html` serta `src/style.css` membentuk UI Vue. `build.py` merakit HTML, termasuk Vue yang lisensinya tercantum dalam `LICENSE-VUE`.

Untuk membangun dan menguji ulang, sediakan Node.js 22+ dan Python 3.10+.

```sh
npm ci
python3 build.py
python3 build.py --check
node --test tests/core.test.cjs
python3 -m pip install -r requirements-test.txt
python3 -m playwright install chromium
python3 tests/browser.py
```

Atur `BANDINGKOS_CHROMIUM` jika memakai Chromium yang sudah terpasang. `BANDINGKOS_SCREENSHOTS` dapat menunjuk folder yang sudah ada untuk merekam tampilan.

Pada 2 Desember 2026, pemeriksaan build, enam tes Node.js, dan tiga tes integrasi Chromium di Linux lulus. Pengujian membuka HTML dalam keadaan offline, memakai data fiktif, dan mencakup penyaringan, biaya awal, penyimpanan setelah muat ulang, impor cadangan valid, penolakan ID ganda tanpa perubahan ekspor, serta alur tambah dan hapus di viewport ponsel.
