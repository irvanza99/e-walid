# E-Walid

PWA laporan keuangan kelas dengan satu halaman login: tampilan admin untuk wali kelas dan tampilan tagihan untuk wali murid.

Repositori ini hanya berisi tampilan. Data siswa dan password tetap di Google Spreadsheet dan hanya bisa dibaca lewat server Apps Script setelah login. Jangan menaruh data siswa di sini.

- `config.js`: URL server (`API_URL`), nama kelas, tahun ajaran, dan wali kelas. Selama `API_URL` kosong, aplikasi memakai data karangan.
- Setelah mengubah file, naikkan nomor `CACHE` di `sw.js`.
- `buku-pdf.js` membuat PDF buku kas dengan jsPDF 4.2.1 dan jsPDF-AutoTable 5.0.9 di folder `lib` (lisensi MIT). Dimuat hanya saat tombol PDF ditekan.
- Huruf: Plus Jakarta Sans (`font.woff2`), lisensi SIL Open Font License 1.1.
