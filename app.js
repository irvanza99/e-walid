(function () {
  "use strict";

  const CFG = window.EWALID;
  const DEMO = !CFG.API_URL;
  const KUNCI = DEMO ? "ewalid-demo" : "ewalid-sesi";
  const KUNCI_DATA = KUNCI + "-data";
  const KUNCI_ID = KUNCI + "-id";
  const $ = (s, akar) => (akar || document).querySelector(s);
  const app = $("#app");
  const dialog = $("#dialog");

  let sesi = bacaSesi();      // { peran, token, data?, waktu? }
  let data = null;            // data terakhir dari server
  let riwayat = null;
  let filter = { cari: "", status: "semua" };
  let segar = false;          // false = data dari simpanan perangkat
  let galatMuat = "";
  let promptPasang = null;

  /* ---------- Alat bantu ---------- */

  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rp = (n) => (n < 0 ? "-" : "") + "Rp" + Math.abs(Math.round(n)).toLocaleString("id-ID");
  const angka = (t) => Number(String(t).replace(/\D/g, ""));

  // "Tetap masuk" memakai localStorage; tanpa itu sesi hanya hidup selama tab terbuka.
  function bacaSesi() {
    for (const gudang of ["localStorage", "sessionStorage"]) {
      try {
        const isi = JSON.parse(window[gudang].getItem(KUNCI));
        if (isi) return isi;
      } catch (_) { /* penyimpanan diblokir atau isinya rusak */ }
    }
    return null;
  }
  function simpanSesi() {
    try { (sesi.ingat === false ? sessionStorage : localStorage).setItem(KUNCI, JSON.stringify(sesi)); } catch (_) { /* mode privat */ }
  }
  function hapusSimpanan() {
    for (const gudang of ["localStorage", "sessionStorage"]) {
      for (const k of [KUNCI, KUNCI_DATA, KUNCI_ID]) {
        try { window[gudang].removeItem(k); } catch (_) { /* tidak ada yang tersimpan */ }
      }
    }
  }
  function keluar(alasan) {
    const idTerakhir = alasan && sesi && sesi.ingat ? sesi.id : "";
    sesi = data = riwayat = null;
    pilihan = pilihanBaru("");
    segar = false;
    galatMuat = "";
    filter = { cari: "", status: "semua" };
    hapusSimpanan();
    // Sesi yang habis sendiri cukup mengetik password lagi.
    if (idTerakhir) try { localStorage.setItem(KUNCI_ID, idTerakhir); } catch (_) { /* tidak wajib */ }
    if (dialog.open) dialog.close();
    history.replaceState(null, "", location.pathname);
    gambar();
    if (alasan) $("#galat").textContent = alasan;
  }

  let jamPesan;
  function pesan(teks) {
    const el = $("#pesan");
    el.textContent = teks;
    el.classList.add("tampil");
    clearTimeout(jamPesan);
    jamPesan = setTimeout(() => el.classList.remove("tampil"), 4500);
  }

  /** Mengirim permintaan. Hasil gagal dilempar sebagai Error dengan .kode. */
  async function kirim(action, isi) {
    const badan = { action, token: sesi && sesi.token, ...isi };
    let hasil;
    if (DEMO) {
      await new Promise((r) => setTimeout(r, 250));
      hasil = window.EWALID_DEMO(badan);
    } else {
      const batal = new AbortController();
      const jam = setTimeout(() => batal.abort(), 45000);
      try {
        // text/plain dipakai karena Apps Script tidak melayani preflight CORS.
        const res = await fetch(CFG.API_URL, {
          method: "POST",
          credentials: "omit",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify(badan),
          signal: batal.signal
        });
        hasil = await res.json();
      } catch (_) {
        throw Object.assign(new Error("Tidak bisa terhubung ke server. Periksa internet Anda, lalu coba lagi."), { kode: "JARINGAN" });
      } finally {
        clearTimeout(jam);
      }
    }
    if (!hasil.status) throw Object.assign(new Error(hasil.msg || "Permintaan gagal."), { kode: hasil.kode });
    return hasil;
  }

  function terima(baru) {
    data = baru;
    segar = true;
    galatMuat = "";
    if (baru.token) {
      sesi.token = baru.token; // sesi diperpanjang server
      delete baru.token;
      simpanSesi();
    }
    if (sesi.peran === "wali") {
      // Data wali murid disimpan di perangkat, untuk dibuka saat offline.
      sesi.data = baru;
      sesi.waktu = Date.now();
      simpanSesi();
    } else {
      // Data satu kelas hanya disimpan selama tab terbuka, supaya halaman langsung tampil saat dimuat ulang.
      try { sessionStorage.setItem(KUNCI_DATA, JSON.stringify(baru)); } catch (_) { /* tidak wajib */ }
    }
  }

  async function muat() {
    if (!sesi) return;
    const token = sesi.token;
    try {
      const hasil = await kirim(sesi.peran === "admin" ? "dataAdmin" : "tagihanSaya");
      if (!sesi || sesi.token !== token) return;
      terima(hasil);
      if (sesi.peran === "admin" && rute()[0] === "riwayat") return muatRiwayat();
    } catch (err) {
      if (!sesi || sesi.token !== token) return;
      if (err.kode === "SESI") return keluar(err.message);
      galatMuat = err.message;
    }
    // Isian yang sedang diketik tetap terpilih setelah halaman digambar ulang.
    const aktif = document.activeElement && document.activeElement.id;
    gambar();
    if (["uang", "cari"].includes(aktif) && $("#" + aktif)) $("#" + aktif).focus();
  }

  async function muatRiwayat() {
    try {
      riwayat = (await kirim("riwayat")).riwayat;
      galatMuat = "";
    } catch (err) {
      if (err.kode === "SESI") return keluar(err.message);
      galatMuat = err.message;
    }
    if (sesi) gambar();
  }

  /* ---------- Gambar kecil (SVG) ---------- */

  const IKON = {
    beranda: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
    siswa: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-4 3-6 6.5-6s6 2 6.5 6"/><path d="M15.5 5a3.5 3.5 0 0 1 0 6.5M18 14.5c2 .8 3.2 2.6 3.5 5.5"/>',
    kas: '<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M4 7l11-3v3M20 11.5h-4a2 2 0 0 0 0 4h4"/>',
    laporan: '<path d="M4 4v16h16"/><path d="M8.5 16v-4M13 16V8M17.5 16v-6"/>',
    riwayat: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
    profil: '<circle cx="12" cy="8" r="4"/><path d="M4 20.5c.7-4.5 3.7-6.5 8-6.5s7.3 2 8 6.5"/>',
    tagihan: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
    perbarui: '<path d="M20 11a8 8 0 0 0-14.5-3.5L4 9M4 4v5h5M4 13a8 8 0 0 0 14.5 3.5L20 15M20 20v-5h-5"/>',
    keluar: '<path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9"/>',
    centang: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    masuk: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    turun: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    toga: '<path d="M2 9.5L12 5l10 4.5L12 14z"/><path d="M6 11.5V16c2 2 10 2 12 0v-4.5M21 10v5"/>',
    cetak: '<path d="M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7z"/>',
    kunci: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    tambah: '<path d="M12 5v14M5 12h14"/>',
    cari: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'
  };
  const ikon = (n) => `<svg class="ikon" viewBox="0 0 24 24" aria-hidden="true">${IKON[n]}</svg>`;

  // Kamera emas dari logo M5M Multimedia Class.
  const LOGO = `<svg class="logo" viewBox="240 150 1480 880" aria-hidden="true">
    <path class="garis" d="M287 279H975V187H1373V279H1453V247H1598V279H1674V997H780M448 455H853M335 655H740M479 822H884"/>
    <path class="bilah" d="M1102 368A280 280 0 0 1 1333 390L1102 522zM1376 420A280 280 0 0 1 1470 631L1242 497zM1466 684A280 280 0 0 1 1330 872V608zM1283 892A280 280 0 0 1 1052 870L1283 737zM1010 840A280 280 0 0 1 914 630L1142 763zM919 577A280 280 0 0 1 1055 388V655z"/></svg>`;

  const MASJID = `<svg class="masjid" viewBox="0 0 400 130" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <path d="M0 130V104h22V62h-3v-6h4l5-16 5 16h4v6h-3v42h30c0-20 12-26 22-34 10 8 22 14 22 34h22c0-30 20-46 45-60 1-9 3-14 5-26 2 12 4 17 5 26 25 14 45 30 45 60h22c0-20 12-26 22-34 10 8 22 14 22 34h30V62h-3v-6h4l5-16 5 16h4v6h-3v42h44v26z"/></svg>`;

  const inisial = (nama) => esc(nama.trim().split(/\s+/).slice(0, 2).map((k) => k[0]).join("").toUpperCase());
  const avatar = (nama) => `<span class="avatar" aria-hidden="true">${inisial(nama)}</span>`;

  /* ---------- Login ---------- */

  function gambarLogin() {
    let idTerakhir = "";
    try { idTerakhir = localStorage.getItem(KUNCI_ID) || ""; } catch (_) { /* tidak wajib */ }
    app.className = "hal-login";
    app.innerHTML = `
      <div class="login">
        <div class="login-sampul">
          <span class="lambang">${LOGO}</span>
          <h1>E-Walid</h1>
          <p>Laporan Keuangan Kelas</p>
          <p class="moto">Transparan, akurat, dan mudah diakses</p>
          ${MASJID}
        </div>
        <main class="login-isi">
          <h2>Selamat datang</h2>
          <p class="redup">${esc(CFG.KELAS)}, ${esc(CFG.MADRASAH)}</p>
          <form id="formLogin" method="post">
            <label for="id">ID</label>
            <input id="id" name="id" value="${esc(idTerakhir)}" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required>
            <label for="password">Password</label>
            <div class="sandi">
              <input id="password" name="password" type="password" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false" required>
              <button type="button" data-aksi="lihatSandi" aria-pressed="false">Lihat</button>
            </div>
            <label class="centang"><input type="checkbox" name="ingat" checked><span>Tetap masuk di perangkat ini</span></label>
            <p id="galat" class="galat" role="alert"></p>
            <button class="utama penuh" type="submit">Masuk</button>
          </form>
          <p class="redup kecil">Wali murid memakai ID siswa. Lupa password? Hubungi wali kelas.</p>
          ${tombolPasang()}
          ${DEMO ? `<div class="kotak-demo"><b>Coba demo</b>, password <code>demo</code>
            <div class="baris"><button type="button" class="kedua" data-aksi="isiDemo" data-id="1002">Wali murid</button>
            <button type="button" class="kedua" data-aksi="isiDemo" data-id="admin">Wali kelas</button></div></div>` : ""}
        </main>
      </div>`;
  }

  async function masuk(form) {
    const tombol = $("button[type=submit]", form);
    const galat = $("#galat");
    galat.textContent = "";
    tombol.disabled = true;
    tombol.textContent = "Memeriksa...";
    try {
      const id = form.elements.id.value.trim();
      const password = form.elements.password.value.trim();
      const ingat = form.elements.ingat.checked;
      const hasil = await kirim("login", { id, password, ingat });
      hapusSimpanan();
      sesi = { peran: hasil.peran, token: hasil.token, id, ingat };
      if (ingat) tawarkanSimpanPassword(id, password);
      simpanSesi();
      history.replaceState(null, "", location.pathname);
      terima(hasil.data);
      gambar();
      scrollTo(0, 0);
    } catch (err) {
      galat.textContent = err.message;
      tombol.disabled = false;
      tombol.textContent = "Masuk";
    }
  }

  /** Meminta browser menyimpan password di pengelola passwordnya; aplikasi sendiri tidak menyimpannya. */
  function tawarkanSimpanPassword(id, password) {
    if (!window.PasswordCredential || DEMO) return;
    navigator.credentials.store(new PasswordCredential({ id, password, name: "E-Walid " + id })).catch(() => { /* ditolak pengguna */ });
  }

  function tombolPasang() {
    if (matchMedia("(display-mode: standalone)").matches || navigator.standalone) return "";
    if (promptPasang) return `<button type="button" class="kedua penuh" data-aksi="pasang">Pasang aplikasi di perangkat ini</button>`;
    if (/iphone|ipad/i.test(navigator.userAgent)) {
      return `<p class="redup kecil">Untuk memasang: ketuk tombol Bagikan di Safari, lalu "Tambah ke Layar Utama".</p>`;
    }
    return "";
  }

  /* ---------- Kerangka halaman ---------- */

  // [alamat, nama, ikon, hanya di layar lebar]
  const MENU = {
    admin: [["", "Beranda", "beranda"], ["siswa", "Siswa", "siswa"], ["tagihan", "Tagihan", "tagihan"], ["kas", "Kas", "kas"], ["laporan", "Laporan", "laporan"],
      ["riwayat", "Riwayat", "riwayat", true], ["profil", "Profil", "profil", true]],
    wali: [["", "Beranda", "beranda"], ["tagihan", "Tagihan", "tagihan"], ["pembayaran", "Pembayaran", "riwayat"], ["profil", "Profil", "profil"]]
  };

  function kerangka(judul, isi) {
    const menu = MENU[sesi.peran];
    const hal = rute()[0];
    const aktif = menu.some(([h]) => h === hal) ? hal : "";
    app.className = "hal-" + sesi.peran;
    app.innerHTML = `
      <aside class="sisi">
        <div class="merek">${LOGO}<b>E-Walid</b></div>
        <nav aria-label="Menu utama">${menu.map(([h, n, i, lebar]) =>
          `<a href="#${h}" class="${lebar ? "hanya-lebar" : ""}" ${h === aktif ? 'aria-current="page"' : ""}>${ikon(i)}<span>${n}</span></a>`).join("")}</nav>
        <div class="kotak-kelas">${ikon("toga")}<span><b>${esc(CFG.KELAS)}</b>Tahun ${esc(CFG.TAHUN)}</span></div>
      </aside>
      <div class="badan">
        <header class="atas"><div class="isi">
          <span class="merek-kecil">${LOGO}</span>
          <h1>${esc(judul)}</h1>
          <button type="button" class="bulat" data-aksi="perbarui" aria-label="Perbarui data" title="Perbarui data">${ikon("perbarui")}</button>
          ${sesi.peran === "admin" ? `<a class="bulat hanya-sempit" href="#profil" aria-label="Profil" title="Profil">${ikon("profil")}</a>` : ""}
          <button type="button" class="bulat ${sesi.peran === "admin" ? "hanya-lebar" : ""}" data-aksi="keluar" aria-label="Keluar" title="Keluar">${ikon("keluar")}</button>
        </div></header>
        <main class="isi">${infoData()}${isi}</main>
      </div>`;
  }

  function infoData() {
    if (!galatMuat) return "";
    const sejak = !segar && sesi.waktu
      ? " Yang tampil adalah data " + new Date(sesi.waktu).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) + "." : "";
    return `<p class="info" role="alert">${esc(galatMuat + sejak)}</p>`;
  }

  /* ---------- Potongan tampilan ---------- */

  const kosong = (teks) => `<p class="kartu kosong">${teks}</p>`;
  const kepalaBagian = (judul, tautan, teks) =>
    `<div class="kepala-bagian"><h2>${judul}</h2>${tautan ? `<a href="#${tautan}">${teks || "Lihat semua"}</a>` : ""}</div>`;

  const petak = (gaya, ik, nama, nilai) =>
    `<div class="petak ${gaya}"><span class="petak-ikon">${ikon(ik)}</span><div><span>${nama}</span><b>${nilai}</b></div></div>`;

  function lencana(t) {
    if (t.diAwal) return `<span class="lencana awal">Dibayar di awal</span>`;
    if (t.bebas || (t.total > 0 && t.sisa === 0)) return `<span class="lencana lunas">Lunas</span>`;
    if (t.dibayar > 0) return `<span class="lencana cicil">Sebagian</span>`;
    return `<span class="lencana belum">Belum lunas</span>`;
  }

  const kurang = (t) => Math.max(0, t.total - t.dibayar);
  const bisaDibayar = (t) => t.total === 0 || kurang(t) > 0;

  function barisTagihan(t, jenis, admin) {
    const rincian = t.bebas ? "Ditandai lunas di spreadsheet"
      : `${rp(t.dibayar)} dari ${rp(t.total)}${t.tanggal && t.dibayar ? `<br>${esc(t.tanggal)}` : ""}`;
    const kunci = `data-jenis="${jenis}" data-kolom="${t.kolom}"`;
    return `<li>
      <div class="lajur">
        <div class="tumbuh"><b>${esc(t.nama)}</b><span class="redup">${rincian}</span>
          ${t.sisa > 0 && t.dibayar > 0 ? `<span class="sisa">Sisa ${rp(t.sisa)}</span>` : ""}
          ${t.lebih > 0 ? `<span class="sisa">Lebih bayar ${rp(t.lebih)}</span>` : ""}</div>
        <div class="kanan">${lencana(t)}
        ${admin && !t.bebas ? `<div class="aksi">
          ${t.dibayar > 0 ? `<button type="button" class="bahaya" data-aksi="hapusBayar" ${kunci}>Hapus</button>` : ""}
          ${bisaDibayar(t) ? `<button type="button" class="kedua" data-aksi="bayar" ${kunci}>Catat bayar</button>` : ""}
        </div>` : ""}</div>
      </div>
    </li>`;
  }

  function daftarTagihan(judul, daftar, jenis, admin) {
    return `<section>${kepalaBagian(judul)}${daftar.length
      ? `<ul class="kartu daftar">${daftar.map((t) => barisTagihan(t, jenis, admin)).join("")}</ul>`
      : kosong("Tidak ada tagihan yang perlu ditampilkan.")}</section>`;
  }

  function kartuSiswa(s, awalan) {
    const lunas = s.totalSisa <= 0;
    return `<div class="dua kartu-siswa">
      <div class="kartu profil-siswa">${avatar(s.nama)}<div><span class="redup">${awalan}</span><b class="nama">${esc(s.nama)}</b><span class="redup">ID ${esc(s.nis)}, ${esc(CFG.KELAS)}</span></div></div>
      <div class="total ${lunas ? "beres" : ""}"><span>Total kekurangan</span><b>${rp(s.totalSisa)}</b>
        <span class="tanda">${lunas ? ikon("centang") + "Semua tagihan lunas" : jumlahBelum(s) + " tagihan belum lunas"}</span></div>
    </div>`;
  }
  const jumlahBelum = (s) => s.iuran.concat(s.lain).filter((t) => t.sisa > 0).length;

  /* ---------- Pembayaran dan arus kas per bulan ---------- */

  const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const BULAN_PANJANG = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

  /** "23/12/2026" -> 20261223, atau 0 bila bukan tanggal atau tanggalnya di masa depan (salah ketik). */
  function urutan(tgl) {
    const c = String(tgl || "").match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    const n = c ? Number(c[3] + c[2] + c[1]) : 0;
    const besok = new Date(Date.now() + 864e5);
    return n > besok.getFullYear() * 10000 + (besok.getMonth() + 1) * 100 + besok.getDate() ? 0 : n;
  }
  const bulanDari = (t) => Math.floor(urutan(t) / 100);              // 202612, atau 0
  const geserBulan = (b, n) => {
    const i = Math.floor(b / 100) * 12 + (b % 100) - 1 + n;
    return Math.floor(i / 12) * 100 + (i % 12) + 1;
  };
  const namaBulan = (b) => BULAN_PANJANG[b % 100 - 1] + " " + Math.floor(b / 100);
  const terbaru = (a, b) => urutan(b.tanggal) - urutan(a.tanggal);

  /** Semua pembayaran seorang siswa, dari yang terbaru. */
  const pembayaran = (s) => s.iuran.concat(s.lain).filter((t) => t.dibayar > 0).sort(terbaru);

  /** Uang masuk dan keluar kas: iuran bulanan ditambah transaksi KAS_KELAS, sama seperti saldo di spreadsheet. */
  function arusKas() {
    const iuran = data.siswa.flatMap((s) => s.iuran.filter((t) => t.dibayar > 0)
      .map((t) => ({ tanggal: t.tanggal, nama: "Iuran " + t.nama, siapa: s.nama, masuk: t.dibayar, keluar: 0 })));
    const kas = data.kas.transaksi.map((t) =>
      ({ tanggal: t.tanggal, nama: t.keterangan || "(Tanpa keterangan)", siapa: "Kas kelas", masuk: t.masuk, keluar: t.keluar }));
    return kas.concat(iuran).sort(terbaru);
  }

  function rekapBulan(arus, bulan) {
    const isi = arus.filter((t) => bulanDari(t.tanggal) === bulan);
    return { bulan, isi, masuk: isi.reduce((n, t) => n + t.masuk, 0), keluar: isi.reduce((n, t) => n + t.keluar, 0) };
  }
  const enamBulan = (arus, akhir) => [-5, -4, -3, -2, -1, 0].map((n) => rekapBulan(arus, geserBulan(akhir, n)));
  const bulanIni = () => { const d = new Date(); return d.getFullYear() * 100 + d.getMonth() + 1; };

  const ringkas = (n) => n >= 1e6 ? (n / 1e6).toLocaleString("id-ID") + " jt" : n >= 1e3 ? (n / 1e3).toLocaleString("id-ID") + " rb" : String(n);

  /** Grafik batang masuk dan keluar per bulan, lengkap dengan tabel angkanya. */
  function grafik(rekap) {
    const maks = Math.max(...rekap.map((r) => Math.max(r.masuk, r.keluar)));
    if (!maks) return kosong("Belum ada transaksi dalam enam bulan ini.");
    const pangkat = 10 ** Math.floor(Math.log10(maks / 4));
    const langkah = [1, 2, 2.5, 5, 10].map((k) => k * pangkat).find((k) => k * 4 >= maks);
    const jenjang = Array.from({ length: Math.ceil(maks / langkah) + 1 }, (_, i) => i * langkah);
    const puncak = jenjang[jenjang.length - 1];
    const label = (r) => BULAN[r.bulan % 100 - 1];
    return `<div class="kartu grafik">
      <div class="legenda"><span><i class="w-masuk"></i>Pemasukan</span><span><i class="w-keluar"></i>Pengeluaran</span></div>
      <div class="bidang">
        ${jenjang.map((j) => `<div class="garis-bantu" style="bottom:${j / puncak * 100}%"><span>${ringkas(j)}</span></div>`).join("")}
        <div class="batang-batang">${rekap.map((r) => `<div class="kelompok" tabindex="0" role="img"
          aria-label="${namaBulan(r.bulan)}: pemasukan ${rp(r.masuk)}, pengeluaran ${rp(r.keluar)}">
          <i class="w-masuk" style="height:${r.masuk / puncak * 100}%"></i><i class="w-keluar" style="height:${r.keluar / puncak * 100}%"></i>
          <span class="balon"><b>${namaBulan(r.bulan)}</b><span><i class="w-masuk"></i>${rp(r.masuk)}</span><span><i class="w-keluar"></i>${rp(r.keluar)}</span></span>
        </div>`).join("")}</div>
      </div>
      <div class="sumbu" aria-hidden="true">${rekap.map((r) => `<span>${label(r)}</span>`).join("")}</div>
      <details><summary>Lihat angka</summary><table><thead><tr><th>Bulan</th><th>Pemasukan</th><th>Pengeluaran</th></tr></thead>
        <tbody>${rekap.map((r) => `<tr><td>${namaBulan(r.bulan)}</td><td>${rp(r.masuk)}</td><td>${rp(r.keluar)}</td></tr>`).join("")}</tbody></table></details>
    </div>`;
  }

  const barisArus = (t) => `<li><div class="lajur">
    <span class="bundar ${t.keluar > 0 ? "keluar" : "masuk"}">${ikon(t.keluar > 0 ? "turun" : "masuk")}</span>
    <div class="tumbuh"><b>${esc(t.nama)}</b><span class="redup">${esc(t.siapa)}${t.tanggal ? ", " + esc(t.tanggal) : ""}</span></div>
    <span class="nominal ${t.keluar > 0 ? "kurang" : "tambah"}">${t.keluar > 0 ? "-" + rp(t.keluar) : "+" + rp(t.masuk)}</span></div></li>`;

  /* ---------- Wali murid ---------- */

  function gambarWali() {
    const hal = rute()[0];
    if (hal === "tagihan") {
      return kerangka("Tagihan", daftarTagihan("Iuran bulanan", data.iuran, "iuran", false) + daftarTagihan("Tagihan lain", data.lain, "lain", false));
    }
    if (hal === "pembayaran") return kerangka("Riwayat pembayaran", daftarPembayaran(pembayaran(data)));
    if (hal === "profil") return kerangka("Profil", halProfil());

    const belum = data.iuran.concat(data.lain).filter((t) => t.sisa > 0);
    kerangka("Beranda", `
      ${kartuSiswa(data, "Ananda")}
      <div class="dua">
        <section>${kepalaBagian("Belum lunas", belum.length ? "tagihan" : "")}
          ${belum.length ? `<ul class="kartu daftar">${belum.slice(0, 5).map((t) => `<li><div class="lajur"><div class="tumbuh"><b>${esc(t.nama)}</b>
            <span class="redup">${t.dibayar > 0 ? "Sudah dibayar " + rp(t.dibayar) : "Belum dibayar"}</span></div><span class="nominal kurang">${rp(t.sisa)}</span></div></li>`).join("")}</ul>`
          : `<div class="kartu kosong">${ikon("centang")}<br>Terima kasih, semua tagihan sudah lunas.</div>`}</section>
        <section>${kepalaBagian("Pembayaran terakhir", "pembayaran")}${daftarPembayaran(pembayaran(data).slice(0, 5))}</section>
      </div>${tombolPasang()}`);
  }

  function daftarPembayaran(daftar) {
    if (!daftar.length) return kosong("Belum ada pembayaran yang tercatat.");
    return `<ul class="kartu daftar">${daftar.map((t) => `<li><button type="button" class="lajur polos" data-aksi="bukti" data-nama="${esc(t.nama)}" data-kolom="${t.kolom}">
      <span class="bundar masuk">${ikon("centang")}</span>
      <span class="tumbuh"><b>${esc(t.nama)}</b><span class="redup">${esc(t.tanggal || "Tanggal tidak tercatat")}</span></span>
      <span class="nominal">${rp(t.dibayar)}</span></button></li>`).join("")}</ul>`;
  }

  function halProfil() {
    const admin = sesi.peran === "admin";
    const baris = [["Madrasah", CFG.MADRASAH], ["Kelas", CFG.KELAS], ["Tahun ajaran", CFG.TAHUN], ["Wali kelas", CFG.WALI_KELAS]];
    return `<div class="dua">
      <section class="kartu profil"><img src="icons/logo-kelas.webp" alt="Logo M5M Multimedia Class" width="640" height="502">
        <dl>${baris.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join("")}</dl></section>
      <section class="kartu menu-profil">
        ${admin ? `<a href="#riwayat">${ikon("riwayat")}<span class="tumbuh"><b>Riwayat aktivitas</b><span class="redup">Login, pembayaran, dan perubahan kas</span></span></a>` : ""}
        <div>${ikon("kunci")}<span class="tumbuh"><b>Ganti password</b><span class="redup">${admin
          ? "Di spreadsheet, buka menu E-Walid, lalu Atur akun admin." : "Hubungi wali kelas untuk mengganti password."}</span></span></div>
        <button type="button" class="polos" data-aksi="keluar">${ikon("keluar")}<span class="tumbuh"><b>Keluar</b><span class="redup">${admin
          ? "Akhiri sesi di perangkat ini" : esc(data.nama) + ", ID " + esc(data.nis)}</span></span></button>
      </section></div>${tombolPasang()}`;
  }

  /* ---------- Admin ---------- */

  const rute = () => location.hash.slice(1).split("/");

  function gambarAdmin() {
    const [hal, nis, bagian] = rute();
    const siswa = hal === "siswa" && nis ? data.siswa.find((s) => s.nis === decodeURIComponent(nis)) : null;
    if (siswa && bagian === "bayar" && serverBaru()) { kerangka("Terima pembayaran", halBayar(siswa)); return hitungBayar(); }
    if (siswa) return kerangka("Detail siswa", halDetail(siswa));
    if (hal === "tagihan") {
      const k = serverBaru() && tagihanTerbuka();
      kerangka(k ? "Detail tagihan" : "Tagihan", k ? halDetailTagihan(k) : halTagihan());
      return k ? hitungSiswa() : undefined;
    }
    if (hal === "siswa") { kerangka("Status pembayaran", halSiswa()); return isiDaftarSiswa(); }
    if (hal === "kas") return kerangka("Kas kelas", halKas());
    if (hal === "laporan") return kerangka("Laporan", halLaporan());
    if (hal === "riwayat") return kerangka("Riwayat", halRiwayat());
    if (hal === "profil") return kerangka("Profil", halProfil());
    kerangka("Beranda", halBeranda());
  }

  const petakKas = (masuk, keluar, saldo, namaSaldo) => `<div class="petak-petak">
    ${petak("biru", "masuk", "Pemasukan", rp(masuk))}${petak("jingga", "turun", "Pengeluaran", rp(keluar))}${petak("hijau", "kas", namaSaldo, rp(saldo))}</div>`;

  function halBeranda() {
    const k = data.kas;
    const arus = arusKas();
    const belum = data.siswa.filter((s) => s.totalSisa > 0).sort((a, b) => b.totalSisa - a.totalSisa);
    const tunggakan = belum.reduce((n, s) => n + s.totalSisa, 0);
    const lunas = data.siswa.length - belum.length;
    return `${serverBaru() ? "" : pesanServer()}${petakKas(k.saldoAwal + k.masuk, k.keluar, k.saldo, "Saldo kas")}
      <div class="dua">
        <section>${kepalaBagian("Keuangan enam bulan", "laporan", "Laporan")}${grafik(enamBulan(arus, bulanIni()))}</section>
        <section>${kepalaBagian("Transaksi terbaru", "laporan")}${arus.length ? `<ul class="kartu daftar">${arus.slice(0, 5).map(barisArus).join("")}</ul>` : kosong("Belum ada transaksi.")}</section>
      </div>
      <section>${kepalaBagian("Kekurangan terbesar", "siswa", "Semua siswa")}
        <div class="kartu kemajuan"><div class="lajur"><span><b>${lunas} dari ${data.siswa.length}</b> siswa lunas</span><span>Kekurangan <b>${rp(tunggakan)}</b></span></div>
          ${rel(lunas, data.siswa.length)}</div>
        ${belum.length ? `<ul class="kartu daftar">${belum.slice(0, 5).map(barisSiswa).join("")}</ul>
          ${belum.length > 5 ? `<button type="button" class="kedua penuh" data-aksi="lihatBelum">Lihat ${belum.length} siswa yang belum lunas</button>` : ""}`
        : kosong("Semua siswa sudah lunas.")}
      </section>
      ${tombolPasang()}`;
  }

  const barisSiswa = (s) => `<li><a class="lajur" href="#siswa/${encodeURIComponent(s.nis)}">
    ${avatar(s.nama)}<div class="tumbuh"><b>${esc(s.nama)}</b><span class="redup">ID ${esc(s.nis)}${s.totalSisa > 0 ? `, ${jumlahBelum(s)} tagihan` : ""}</span></div>
    <div class="kanan">${s.totalSisa > 0 ? `<span class="nominal kurang">${rp(s.totalSisa)}</span>` : `<span class="lencana lunas">Lunas</span>`}</div></a></li>`;

  function halSiswa() {
    const pilih = [["semua", "Semua"], ["belum", "Belum lunas"], ["lunas", "Lunas"]];
    return `<div class="saring">
        <div class="kotak-cari">${ikon("cari")}<input id="cari" type="search" placeholder="Cari nama atau ID" aria-label="Cari siswa" value="${esc(filter.cari)}"></div>
        <div class="baris" role="group" aria-label="Saring siswa">${pilih.map(([k, n]) =>
          `<button type="button" class="pil" data-aksi="saring" data-nilai="${k}" aria-pressed="${filter.status === k}">${n}</button>`).join("")}</div>
      </div><div id="daftarSiswa"></div>`;
  }

  function isiDaftarSiswa() {
    const q = filter.cari.trim().toLowerCase();
    const hasil = data.siswa.filter((s) =>
      (!q || s.nama.toLowerCase().includes(q) || s.nis.includes(q)) &&
      (filter.status === "semua" || (filter.status === "belum") === (s.totalSisa > 0)));
    $("#daftarSiswa").innerHTML = hasil.length
      ? `<p class="redup kecil">${hasil.length} siswa</p><ul class="kartu daftar">${hasil.map(barisSiswa).join("")}</ul>`
      : kosong("Tidak ada siswa yang cocok.");
  }

  function halDetail(s) {
    return `<a class="kembali" href="#siswa">&larr; Daftar siswa</a>
      ${kartuSiswa(s, "Siswa")}
      ${serverBaru() ? `<a class="tombol utama penuh" href="#siswa/${encodeURIComponent(s.nis)}/bayar">${ikon("kas")}Terima pembayaran</a>` : ""}
      <div class="dua">
        <div>${daftarTagihan("Iuran bulanan", s.iuran, "iuran", true)}
        ${bulanDepan(s) ? `<button type="button" class="kedua penuh" data-aksi="bayarDiAwal">Catat iuran di awal (${esc(bulanDepan(s).nama)})</button>` : ""}</div>
        ${daftarTagihan("Tagihan lain", s.lain, "lain", true)}
      </div>`;
  }

  /** Bulan pertama yang belum ditagih dan belum dibayar siswa ini. */
  const bulanDepan = (s) => (data.iuranDepan || []).find((b) => !s.iuran.some((t) => t.kolom === b.kolom));

  /* ---------- Memilih beberapa tagihan atau siswa sekaligus ---------- */

  // Pilihan disimpan di sini supaya tidak hilang saat halaman digambar ulang.
  function pilihanBaru(halaman) { return { halaman, centang: new Set(), uang: 0, otomatis: true }; }
  let pilihan = pilihanBaru("");

  const serverBaru = () => data.versi >= 2;
  const pesanServer = () => `<div class="info">Fitur tagihan dan bayar sekaligus menunggu server diperbarui. Ganti isi Code.gs dengan versi terbaru,
    lalu pilih Terapkan &gt; Kelola deployment &gt; Edit &gt; Versi baru.</div>`;

  function pilihanUntuk(halaman) {
    if (pilihan.halaman !== halaman) pilihan = pilihanBaru(halaman);
    return pilihan;
  }

  /** Tagihan siswa yang masih bisa dibayar, dari yang paling lama, lalu bulan yang belum ditagih. */
  function daftarBayar(s) {
    const beri = (jenis) => (t) => ({ ...t, jenis, kunci: jenis + t.kolom });
    const tertagih = s.iuran.filter((t) => !t.diAwal).map(beri("iuran")).concat(s.lain.map(beri("lain"))).filter((t) => t.sisa > 0);
    const depan = data.iuranDepan.slice(0, 6)
      .map((b) => s.iuran.find((t) => t.kolom === b.kolom) || { ...b, dibayar: 0, diAwal: true })
      .filter((t) => kurang(t) > 0).map(beri("iuran"));
    return { tertagih, depan, semua: tertagih.concat(depan) };
  }

  /** Membagi uang berurutan ke tagihan sampai habis. */
  function alokasikan(daftar, uang) {
    const hasil = [];
    for (const t of daftar) {
      const nominal = Math.min(uang, kurang(t));
      if (nominal <= 0) break;
      hasil.push({ t, nominal });
      uang -= nominal;
    }
    return { hasil, lebih: uang };
  }

  function halBayar(s) {
    const p = pilihanUntuk("bayar" + s.nis);
    const { tertagih, depan } = daftarBayar(s);
    const baris = (t) => `<li><label class="lajur centang-baris"><input type="checkbox" data-pilih="${t.kunci}" ${p.centang.has(t.kunci) ? "checked" : ""}>
      <span class="tumbuh"><b>${esc(t.nama)}</b><span class="redup">${t.dibayar > 0 ? `Sudah dibayar ${rp(t.dibayar)}` : t.diAwal ? "Belum ditagih" : "Belum dibayar"}</span>
      <span class="jatah" data-jatah="${t.kunci}"></span></span><span class="nominal ${t.diAwal ? "" : "kurang"}">${rp(kurang(t))}</span></label></li>`;
    return `<a class="kembali" href="#siswa/${encodeURIComponent(s.nis)}">&larr; ${esc(s.nama)}</a>
      <div class="total ${s.totalSisa > 0 ? "" : "beres"}"><span>Total kekurangan</span><b>${rp(s.totalSisa)}</b><span class="tanda">${tertagih.length} tagihan belum lunas</span></div>
      ${tertagih.length ? `<div class="kepala-bagian"><h2>Tagihan</h2><button type="button" class="kedua" data-aksi="pilihSemua"></button></div>
        <ul class="kartu daftar">${tertagih.map(baris).join("")}</ul>` : ""}
      ${depan.length ? `${kepalaBagian("Bayar di awal")}<ul class="kartu daftar">${depan.map(baris).join("")}</ul>` : ""}
      <div class="panel"><label for="uang">Uang yang dibayarkan (Rp)</label>
        <input id="uang" inputmode="numeric" autocomplete="off" value="${p.uang ? p.uang.toLocaleString("id-ID") : ""}">
        <p id="ringkasan" class="kecil" role="status"></p>
        <button type="button" class="utama penuh" data-aksi="simpanBayar"></button></div>`;
  }

  /** Menghitung ulang alokasi setiap kali centang atau nominal berubah. */
  function hitungBayar() {
    const s = siswaTerbuka();
    const p = pilihan;
    const { tertagih, semua } = daftarBayar(s);
    const dicentang = semua.filter((t) => p.centang.has(t.kunci));
    const jumlahCentang = dicentang.reduce((n, t) => n + kurang(t), 0);
    if (p.otomatis) {
      p.uang = jumlahCentang;
      $("#uang").value = p.uang ? p.uang.toLocaleString("id-ID") : "";
    }
    const { hasil, lebih } = alokasikan(dicentang.length ? dicentang : tertagih, p.uang);
    document.querySelectorAll("[data-jatah]").forEach((el) => {
      const a = hasil.find((x) => x.t.kunci === el.dataset.jatah);
      el.textContent = a ? `Dibayar ${rp(a.nominal)}, ${a.nominal === kurang(a.t) ? "lunas" : "sisa " + rp(kurang(a.t) - a.nominal)}` : "";
    });
    const teks = [];
    if (dicentang.length) teks.push(`${dicentang.length} tagihan dicentang, jumlahnya ${rp(jumlahCentang)}.`);
    else if (p.uang) teks.push("Belum ada yang dicentang, jadi uang dibagi mulai dari tagihan paling lama.");
    else teks.push("Centang tagihan, atau langsung isi uangnya.");
    if (lebih > 0) teks.push(`<b>Kembalian ${rp(lebih)}.</b> Centang tagihan lain jika ingin dialokasikan juga.`);
    $("#ringkasan").innerHTML = teks.join(" ");
    const dipakai = p.uang - lebih;
    const tombol = $("[data-aksi=simpanBayar]");
    tombol.disabled = !dipakai;
    tombol.textContent = dipakai ? `Simpan ${rp(dipakai)}` : "Simpan";
    labelPilihSemua(tertagih.map((t) => t.kunci));
    return hasil;
  }

  function labelPilihSemua(kunci) {
    const el = $("[data-aksi=pilihSemua]");
    if (el) el.textContent = kunci.every((k) => pilihan.centang.has(k)) ? "Kosongkan" : "Pilih semua";
  }

  /* ---------- Daftar tagihan ---------- */

  const NAMA_JENIS = { iuran: "Iuran bulanan", lain: "Tagihan lain" };

  /** Rekap satu tagihan: siapa yang sudah dan belum lunas. */
  function rekapTagihan(jenis, k) {
    const isi = data.siswa.map((s) => ({ s, t: s[jenis].find((t) => t.kolom === k.kolom) })).filter((x) => x.t);
    const belum = isi.filter((x) => x.t.sisa > 0);
    return { ...k, jenis, isi, belum, lunas: isi.length - belum.length,
      terkumpul: isi.reduce((n, x) => n + x.t.dibayar, 0), sisa: belum.reduce((n, x) => n + x.t.sisa, 0) };
  }

  function tagihanTerbuka() {
    const [, jenis, kolom] = rute();
    const k = (jenis === "iuran" || jenis === "lain") && data.tagihan[jenis].find((x) => x.kolom === Number(kolom));
    return k ? rekapTagihan(jenis, k) : null;
  }

  const rel = (bagian, jumlah) => `<div class="rel"><i style="width:${jumlah ? bagian / jumlah * 100 : 0}%"></i></div>`;

  function halTagihan() {
    if (!serverBaru()) return pesanServer();
    const bagian = (jenis) => `<section>${kepalaBagian(NAMA_JENIS[jenis])}<ul class="kartu daftar">${data.tagihan[jenis].slice().reverse().map((k) => {
      const r = rekapTagihan(jenis, k);
      return `<li><a class="blok" href="#tagihan/${jenis}/${k.kolom}"><span class="lajur"><b class="tumbuh">${esc(k.nama)}</b><span class="nominal">${rp(k.total)}</span></span>
        ${rel(r.lunas, r.isi.length)}<span class="lajur redup kecil"><span>${r.lunas} dari ${r.isi.length} lunas</span><span>${r.sisa ? "Kurang " + rp(r.sisa) : "Selesai"}</span></span></a></li>`;
    }).join("")}</ul></section>`;
    return `<button type="button" class="utama penuh tanpa-jarak" data-aksi="tambahTagihan">${ikon("tambah")}Buat tagihan</button>
      <div class="dua">${bagian("iuran")}${bagian("lain")}</div>`;
  }

  function halDetailTagihan(r) {
    const p = pilihanUntuk("tagihan" + r.jenis + r.kolom);
    const terakhir = data.tagihan[r.jenis].length > 1 && data.tagihan[r.jenis].slice(-1)[0].kolom === r.kolom;
    const bisaHapus = terakhir && r.isi.every((x) => !x.t.dibayar && !x.t.bebas);
    return `<a class="kembali" href="#tagihan">&larr; Daftar tagihan</a>
      <div class="kartu kepala-tagihan"><span class="redup">${NAMA_JENIS[r.jenis]}</span><b class="nama">${esc(r.nama)}</b><span>${rp(r.total)} per siswa</span>
        ${rel(r.lunas, r.isi.length)}<div class="lajur kecil"><span>${r.lunas} dari ${r.isi.length} lunas</span><span>Terkumpul ${rp(r.terkumpul)}</span></div>
        <div class="aksi">${bisaHapus ? `<button type="button" class="bahaya" data-aksi="hapusTagihan">Hapus</button>` : ""}
          <button type="button" class="kedua" data-aksi="ubahTagihan">Ubah</button></div></div>
      <div class="kepala-bagian"><h2>Siapa yang membayar?</h2>${r.belum.length ? `<button type="button" class="kedua" data-aksi="pilihSemua"></button>` : ""}</div>
      <ul class="kartu daftar">${r.isi.map(({ s, t }) => t.sisa > 0
        ? `<li><label class="lajur centang-baris"><input type="checkbox" data-pilih="${esc(s.nis)}" ${p.centang.has(s.nis) ? "checked" : ""}>
          <span class="tumbuh"><b>${esc(s.nama)}</b><span class="redup">${t.dibayar > 0 ? "Sudah dibayar " + rp(t.dibayar) : "Belum dibayar"}</span></span><span class="nominal kurang">${rp(t.sisa)}</span></label></li>`
        : `<li><div class="lajur centang-baris"><span class="sudah">${ikon("centang")}</span><span class="tumbuh"><b>${esc(s.nama)}</b><span class="redup">${esc(t.dibayar && t.tanggal || "")}</span></span>${lencana(t)}</div></li>`).join("")}</ul>
      ${r.belum.length ? `<div class="panel"><p id="ringkasan" class="kecil" role="status"></p>
        <button type="button" class="utama penuh" data-aksi="simpanSiswa"></button></div>` : ""}`;
  }

  function hitungSiswa() {
    const r = tagihanTerbuka();
    const dipilih = r.belum.filter((x) => pilihan.centang.has(x.s.nis));
    if (!r.belum.length) return dipilih;
    const jumlah = dipilih.reduce((n, x) => n + x.t.sisa, 0);
    $("#ringkasan").innerHTML = dipilih.length ? `<b>${dipilih.length} siswa</b> dicentang, masing-masing dicatat lunas.` : "Centang siswa yang membayar lunas. Untuk cicilan, buka halaman siswanya.";
    const tombol = $("[data-aksi=simpanSiswa]");
    tombol.disabled = !dipilih.length;
    tombol.textContent = dipilih.length ? `Tandai lunas, ${rp(jumlah)}` : "Tandai lunas";
    labelPilihSemua(r.belum.map((x) => x.s.nis));
    return dipilih;
  }

  function halKas() {
    const k = data.kas;
    return `${petakKas(k.saldoAwal + k.masuk, k.keluar, k.saldo, "Saldo kas")}
      <p class="redup kecil">Pemasukan terdiri dari iuran bulanan ${rp(k.saldoAwal)} dan pemasukan lain ${rp(k.masuk)}.</p>
      <div class="kepala-bagian"><h2>Transaksi kas</h2><button type="button" class="utama" data-aksi="inputKas">${ikon("tambah")}Tambah</button></div>
      ${k.transaksi.length ? `<ul class="kartu daftar">${k.transaksi.map((t) => `<li><div class="lajur">
        <span class="bundar ${t.keluar > 0 ? "keluar" : "masuk"}">${ikon(t.keluar > 0 ? "turun" : "masuk")}</span>
        <div class="tumbuh"><b>${esc(t.keterangan || "(Tanpa keterangan)")}</b><span class="redup">${esc(t.tanggal)}</span></div>
        <div class="kanan"><span class="nominal ${t.keluar > 0 ? "kurang" : "tambah"}">${t.keluar > 0 ? "-" + rp(t.keluar) : "+" + rp(t.masuk)}</span>
        <button type="button" class="bahaya" data-aksi="hapusKas" data-baris="${t.baris}" aria-label="Hapus ${esc(t.keterangan)}">Hapus</button></div></div></li>`).join("")}</ul>`
        : kosong("Belum ada transaksi.")}`;
  }

  let bulanLaporan = 0;

  function halLaporan() {
    const arus = arusKas();
    const ada = [...new Set(arus.map((t) => bulanDari(t.tanggal)).filter(Boolean))];
    const pilihan = [...new Set([bulanIni(), ...ada])].sort((a, b) => b - a);
    if (!pilihan.includes(bulanLaporan)) bulanLaporan = ada.length ? Math.max(...ada) : bulanIni();
    const r = rekapBulan(arus, bulanLaporan);
    // Saldo akhir bulan = saldo sekarang dikurangi semua pergerakan setelah bulan itu.
    const saldoAkhir = arus.filter((t) => bulanDari(t.tanggal) > bulanLaporan).reduce((n, t) => n - t.masuk + t.keluar, data.kas.saldo);
    const tanpaTanggal = data.kas.saldo - arus.filter((t) => bulanDari(t.tanggal)).reduce((n, t) => n + t.masuk - t.keluar, 0);
    return `
      <div class="kop"><span>${LOGO}</span><div><b>Laporan Keuangan ${esc(CFG.KELAS)}</b>${esc(CFG.MADRASAH)}, Tahun ${esc(CFG.TAHUN)}<br>${namaBulan(bulanLaporan)}</div></div>
      <div class="alat"><select id="bulan" aria-label="Pilih bulan">${pilihan.map((b) =>
        `<option value="${b}" ${b === bulanLaporan ? "selected" : ""}>${namaBulan(b)}</option>`).join("")}</select>
        <button type="button" class="utama" data-aksi="cetak">${ikon("cetak")}Cetak / simpan PDF</button></div>
      ${petakKas(r.masuk, r.keluar, saldoAkhir, "Saldo akhir bulan")}
      ${tanpaTanggal ? `<p class="redup kecil">Transaksi senilai ${rp(tanpaTanggal)} tidak bertanggal atau tanggalnya keliru di spreadsheet, jadi hanya dihitung dalam saldo.</p>` : ""}
      <section class="tanpa-cetak">${kepalaBagian("Enam bulan sampai " + namaBulan(bulanLaporan))}${grafik(enamBulan(arus, bulanLaporan))}</section>
      <section>${kepalaBagian("Rincian " + namaBulan(bulanLaporan))}
        ${r.isi.length ? `<div class="kartu gulung"><table class="rincian"><thead><tr><th>Tanggal</th><th>Keterangan</th><th>Pemasukan</th><th>Pengeluaran</th></tr></thead>
          <tbody>${r.isi.map((t) => `<tr><td>${esc(t.tanggal)}</td><td>${esc(t.nama)}<span class="redup">${esc(t.siapa)}</span></td>
            <td>${t.masuk ? rp(t.masuk) : ""}</td><td>${t.keluar ? rp(t.keluar) : ""}</td></tr>`).join("")}</tbody>
          <tfoot><tr><td colspan="2">Jumlah</td><td>${rp(r.masuk)}</td><td>${rp(r.keluar)}</td></tr></tfoot></table></div>`
        : kosong("Tidak ada transaksi di bulan ini.")}</section>
      <div class="ttd">Magetan, ${new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}<br>Wali Kelas<b>${esc(CFG.WALI_KELAS)}</b></div>`;
  }

  function halRiwayat() {
    if (!riwayat) return galatMuat ? "" : kosong("Memuat riwayat...");
    return `<section>${kepalaBagian("100 aktivitas terakhir")}${riwayat.length ? `<ul class="kartu daftar">${riwayat.map((r) => `<li><div class="lajur">
      <span class="bundar ${r.jenis === "admin" ? "masuk" : "netral"}">${ikon(r.jenis === "admin" ? "toga" : "profil")}</span>
      <div class="tumbuh"><b>${esc(r.teks)}</b><span class="redup">${esc(r.waktu)}, ${r.jenis === "admin" ? "admin" : "wali murid"}</span></div></div></li>`).join("")}</ul>`
      : kosong("Belum ada aktivitas.")}</section>`;
  }

  /* ---------- Dialog ---------- */

  /** Membuka formulir di dialog. simpan(form) mengirim ke server dan mengembalikan data admin terbaru. */
  function bukaDialog({ judul, isi, tombol, bahaya, berhasil, simpan, siap, sesudah }) {
    dialog.innerHTML = `<form method="dialog"><h2>${judul}</h2>${isi}
      <p class="galat" role="alert"></p>
      <div class="baris"><button type="button" class="kedua" data-aksi="tutupDialog">Batal</button>
      <button type="submit" class="${bahaya ? "utama merah" : "utama"}">${tombol}</button></div></form>`;
    const form = $("form", dialog);
    if (siap) siap(form);
    form.onsubmit = async (e) => {
      e.preventDefault();
      const kirimBtn = $("button[type=submit]", form);
      const galat = $(".galat", form);
      const label = kirimBtn.textContent;
      galat.textContent = "";
      kirimBtn.disabled = true;
      kirimBtn.textContent = "Menyimpan...";
      form.dataset.sibuk = "1";
      try {
        const hasil = await simpan(form);
        terima(hasil);
        riwayat = null;
        dialog.close();
        if (sesudah) sesudah();
        gambar();
        pesan(berhasil);
      } catch (err) {
        if (err.kode === "SESI") return keluar(err.message);
        if (err.kode === "BERUBAH") {
          dialog.close();
          pesan(err.message);
          return muat();
        }
        galat.textContent = err.kode === "JARINGAN"
          ? "Koneksi terputus, jadi belum pasti tersimpan. Aman untuk menekan simpan lagi: data tidak akan tercatat dua kali."
          : err.message;
        kirimBtn.disabled = false;
        kirimBtn.textContent = label;
      } finally {
        delete form.dataset.sibuk;
      }
    };
    dialog.showModal();
  }

  const sedangSimpan = () => Boolean($("form[data-sibuk]", dialog));

  function formatNominal(input) {
    input.addEventListener("input", () => {
      const n = angka(input.value);
      input.value = n ? n.toLocaleString("id-ID") : "";
    });
  }

  const siswaTerbuka = () => data.siswa.find((x) => x.nis === decodeURIComponent(rute()[1]));

  function cariTagihan(el) {
    const s = siswaTerbuka();
    const t = s[el.dataset.jenis].find((x) => x.kolom === Number(el.dataset.kolom));
    return { s, t, isi: { nis: s.nis, jenis: el.dataset.jenis, kolom: t.kolom, nama: t.nama, dibayar: t.dibayar } };
  }

  const wajibNominal = (input) => {
    const n = angka(input.value);
    if (!n) throw new Error("Isi nominal dengan angka lebih dari 0.");
    return n;
  };

  const rincianBayar = (s, t, jenis, nominal) => ({ nis: s.nis, jenis, kolom: t.kolom, nama: t.nama, dibayar: t.dibayar, nominal });
  const hitungUlang = () => (rute()[0] === "tagihan" ? hitungSiswa() : hitungBayar());

  function wajibNama(f) {
    const nama = f.elements.namaTagihan.value.trim();
    if (!nama) throw new Error("Isi nama tagihan.");
    return nama;
  }

  function dialogBayar(s, t, jenis) {
    const sisa = kurang(t);
    bukaDialog({
      judul: t.diAwal ? "Catat iuran di awal" : "Catat pembayaran",
      isi: `<p>${esc(s.nama)}<br><b>${esc(t.nama)}</b>${t.total ? `, ${t.diAwal ? "iuran" : "sisa"} ${rp(sisa)}` : ""}</p>
        <label for="nominal">Nominal (Rp)</label>
        <input id="nominal" name="nominal" inputmode="numeric" autocomplete="off" value="${sisa ? sisa.toLocaleString("id-ID") : ""}">`,
      tombol: "Simpan",
      berhasil: "Pembayaran tersimpan.",
      siap: (f) => formatNominal(f.nominal),
      simpan: (f) => {
        const n = wajibNominal(f.nominal);
        if (t.total && n > sisa) throw new Error("Nominal melebihi sisa tagihan (" + rp(sisa) + ").");
        return kirim("bayar", rincianBayar(s, t, jenis, n));
      }
    });
  }

  const aksi = {
    bukti(el) {
      const t = pembayaran(data).find((x) => x.nama === el.dataset.nama && x.kolom === Number(el.dataset.kolom));
      dialog.innerHTML = `<div class="bukti"><span class="bundar besar masuk">${ikon("centang")}</span><h2>Pembayaran tercatat</h2>
        <b class="jumlah">${rp(t.dibayar)}</b>
        <dl><div><dt>Nama</dt><dd>${esc(data.nama)}</dd></div><div><dt>Untuk</dt><dd>${esc(t.nama)}</dd></div>
        <div><dt>Tanggal</dt><dd>${esc(t.tanggal || "Tidak tercatat")}</dd></div><div><dt>Status</dt><dd>${lencana(t)}</dd></div>
        ${t.sisa > 0 ? `<div><dt>Sisa</dt><dd>${rp(t.sisa)}</dd></div>` : ""}</dl>
        <button type="button" class="utama penuh" data-aksi="tutupDialog">Tutup</button></div>`;
      dialog.showModal();
    },
    cetak: () => print(),
    pilihSemua() {
      const semua = rute()[0] === "tagihan" ? tagihanTerbuka().belum.map((x) => x.s.nis) : daftarBayar(siswaTerbuka()).tertagih.map((t) => t.kunci);
      const penuh = semua.every((k) => pilihan.centang.has(k));
      semua.forEach((k) => (penuh ? pilihan.centang.delete(k) : pilihan.centang.add(k)));
      document.querySelectorAll("[data-pilih]").forEach((el) => { el.checked = pilihan.centang.has(el.dataset.pilih); });
      hitungUlang();
    },
    simpanBayar() {
      const s = siswaTerbuka();
      const hasil = hitungBayar();
      const jumlah = hasil.reduce((n, a) => n + a.nominal, 0);
      const kembali = pilihan.uang - jumlah;
      bukaDialog({
        judul: "Simpan pembayaran?",
        isi: `<p><b>${esc(s.nama)}</b></p><dl>${hasil.map((a) => `<div><dt>${esc(a.t.nama)}<br><span class="kecil">${a.nominal === kurang(a.t) ? "Lunas" : "Sebagian"}</span></dt><dd>${rp(a.nominal)}</dd></div>`).join("")}
          <div><dt>Jumlah</dt><dd>${rp(jumlah)}</dd></div>${kembali ? `<div><dt>Kembalian</dt><dd>${rp(kembali)}</dd></div>` : ""}</dl>`,
        tombol: "Simpan",
        berhasil: `Pembayaran ${rp(jumlah)} tersimpan.`,
        simpan: () => kirim("bayarBanyak", { daftar: hasil.map((a) => rincianBayar(s, a.t, a.t.jenis, a.nominal)) }),
        sesudah: () => { pilihan = pilihanBaru(""); location.hash = "siswa/" + encodeURIComponent(s.nis); }
      });
    },
    simpanSiswa() {
      const r = tagihanTerbuka();
      const dipilih = hitungSiswa();
      const jumlah = dipilih.reduce((n, x) => n + x.t.sisa, 0);
      bukaDialog({
        judul: `Tandai ${dipilih.length} siswa lunas?`,
        isi: `<p><b>${esc(r.nama)}</b>, jumlah ${rp(jumlah)}</p><p class="redup nama-nama">${dipilih.map((x) => esc(x.s.nama)).join(", ")}</p>`,
        tombol: "Simpan",
        berhasil: `${dipilih.length} pembayaran tersimpan.`,
        simpan: () => kirim("bayarBanyak", { daftar: dipilih.map((x) => rincianBayar(x.s, x.t, r.jenis, x.t.sisa)) }),
        sesudah: () => { pilihan = pilihanBaru(""); }
      });
    },
    tambahTagihan() {
      const saran = data.iuranDepan[0] || { nama: "", total: 0 };
      bukaDialog({
        judul: "Buat tagihan",
        isi: `<div class="pilihan"><label><input type="radio" name="jenis" value="iuran" checked><span>Iuran bulanan</span></label>
          <label><input type="radio" name="jenis" value="lain"><span>Tagihan lain</span></label></div>
          <label for="namaTagihan"></label><input id="namaTagihan" name="namaTagihan" maxlength="40" autocomplete="off">
          <label for="nominal">Nominal per siswa (Rp)</label><input id="nominal" name="nominal" inputmode="numeric" autocomplete="off">
          <p class="redup kecil">Tagihan langsung berlaku untuk ${data.siswa.length} siswa dan terlihat oleh wali murid.</p>`,
        tombol: "Buat",
        berhasil: "Tagihan dibuat.",
        siap(f) {
          formatNominal(f.elements.nominal);
          const isiSaran = () => {
            const iuran = f.elements.jenis.value === "iuran";
            $("label[for=namaTagihan]", f).textContent = iuran ? "Bulan dan tahun" : "Nama tagihan";
            f.elements.namaTagihan.value = iuran ? saran.nama : "";
            f.elements.nominal.value = iuran && saran.total ? saran.total.toLocaleString("id-ID") : "";
          };
          f.addEventListener("change", (e) => { if (e.target.name === "jenis") isiSaran(); });
          isiSaran();
        },
        simpan: (f) => kirim("tambahTagihan", { jenis: f.elements.jenis.value, nama: wajibNama(f), nominal: wajibNominal(f.elements.nominal) })
      });
    },
    ubahTagihan() {
      const r = tagihanTerbuka();
      bukaDialog({
        judul: "Ubah tagihan",
        isi: `<label for="namaTagihan">Nama</label><input id="namaTagihan" name="namaTagihan" maxlength="40" autocomplete="off" value="${esc(r.nama)}">
          <label for="nominal">Nominal per siswa (Rp)</label><input id="nominal" name="nominal" inputmode="numeric" autocomplete="off" value="${r.total ? r.total.toLocaleString("id-ID") : ""}">
          <p class="redup kecil">Pembayaran yang sudah tercatat tidak berubah, tetapi sisa tagihan setiap siswa dihitung ulang.</p>`,
        tombol: "Simpan",
        berhasil: "Tagihan diubah.",
        siap: (f) => formatNominal(f.elements.nominal),
        simpan: (f) => kirim("ubahTagihan", { jenis: r.jenis, kolom: r.kolom, nama: r.nama, total: r.total, namaBaru: wajibNama(f), nominal: wajibNominal(f.elements.nominal) })
      });
    },
    hapusTagihan() {
      const r = tagihanTerbuka();
      bukaDialog({
        judul: "Hapus tagihan?",
        isi: `<p><b>${esc(r.nama)}</b>, ${rp(r.total)}</p><p class="redup">Belum ada siswa yang membayar tagihan ini.</p>`,
        tombol: "Hapus",
        bahaya: true,
        berhasil: "Tagihan dihapus.",
        simpan: () => kirim("hapusTagihan", { jenis: r.jenis, kolom: r.kolom, nama: r.nama, total: r.total }),
        sesudah: () => { location.hash = "tagihan"; }
      });
    },
    lihatSandi(el) {
      const input = $("#password");
      const tampak = input.type === "text";
      input.type = tampak ? "password" : "text";
      el.textContent = tampak ? "Lihat" : "Tutup";
      el.setAttribute("aria-pressed", String(!tampak));
    },
    isiDemo(el) {
      const form = $("#formLogin");
      form.elements.id.value = el.dataset.id;
      form.elements.password.value = "demo";
      masuk(form);
    },
    async pasang() {
      const p = promptPasang;
      promptPasang = null;
      await p.prompt();
      gambar();
    },
    keluar: () => keluar(),
    async perbarui(el) {
      el.disabled = true;
      el.classList.add("putar");
      riwayat = null;
      await muat();
      if (sesi && !galatMuat) pesan("Data sudah diperbarui.");
    },
    saring(el) {
      filter.status = el.dataset.nilai;
      gambar();
    },
    lihatBelum() {
      filter = { cari: "", status: "belum" };
      location.hash = "siswa";
    },
    tutupDialog: () => { if (!sedangSimpan()) dialog.close(); },
    bayar(el) {
      const { s, t } = cariTagihan(el);
      dialogBayar(s, t, el.dataset.jenis);
    },
    bayarDiAwal() {
      const s = siswaTerbuka();
      dialogBayar(s, { ...bulanDepan(s), dibayar: 0, diAwal: true }, "iuran");
    },
    hapusBayar(el) {
      const { s, t, isi } = cariTagihan(el);
      bukaDialog({
        judul: "Hapus pembayaran?",
        isi: `<p>${esc(s.nama)}<br><b>${esc(t.nama)}</b>, ${rp(t.dibayar)}</p><p class="redup">Seluruh pembayaran di tagihan ini dihapus dari spreadsheet.</p>`,
        tombol: "Hapus",
        bahaya: true,
        berhasil: "Pembayaran dihapus.",
        simpan: () => kirim("hapusBayar", isi)
      });
    },
    inputKas() {
      const idKirim = Date.now() + "-" + Math.random().toString(36).slice(2);
      bukaDialog({
        judul: "Tambah transaksi kas",
        isi: `<div class="pilihan"><label><input type="radio" name="arah" value="masuk"><span>Pemasukan</span></label>
          <label><input type="radio" name="arah" value="keluar" checked><span>Pengeluaran</span></label></div>
          <label for="ket">Keterangan</label><input id="ket" name="ket" maxlength="200" autocomplete="off">
          <label for="nominal">Nominal (Rp)</label><input id="nominal" name="nominal" inputmode="numeric" autocomplete="off">`,
        tombol: "Simpan",
        berhasil: "Transaksi tersimpan.",
        siap: (f) => formatNominal(f.nominal),
        simpan: (f) => {
          if (!f.ket.value.trim()) throw new Error("Isi keterangan transaksi.");
          return kirim("inputKas", { idKirim, arah: f.arah.value, keterangan: f.ket.value.trim(), nominal: wajibNominal(f.nominal) });
        }
      });
    },
    hapusKas(el) {
      const t = data.kas.transaksi.find((x) => x.baris === Number(el.dataset.baris));
      bukaDialog({
        judul: "Hapus transaksi?",
        isi: `<p><b>${esc(t.keterangan)}</b><br>${esc(t.tanggal)}, ${rp(t.masuk || t.keluar)}</p>`,
        tombol: "Hapus",
        bahaya: true,
        berhasil: "Transaksi dihapus.",
        simpan: () => kirim("hapusKas", { baris: t.baris, tanggal: t.tanggal, keterangan: t.keterangan, masuk: t.masuk, keluar: t.keluar })
      });
    }
  };

  /* ---------- Jalankan ---------- */

  function gambar() {
    if (!sesi) return gambarLogin();
    if (!data) {
      return kerangka("E-Walid", galatMuat ? "" : kosong("Memuat data..."));
    }
    if (sesi.peran === "admin") gambarAdmin(); else gambarWali();
  }

  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-aksi]");
    if (el) aksi[el.dataset.aksi](el);
  });
  document.addEventListener("submit", (e) => {
    if (e.target.matches("#formLogin")) { e.preventDefault(); masuk(e.target); }
  });
  document.addEventListener("change", (e) => {
    if (e.target.dataset.pilih) {
      pilihan.centang[e.target.checked ? "add" : "delete"](e.target.dataset.pilih);
      hitungUlang();
    }
    if (e.target.id === "bulan") { bulanLaporan = Number(e.target.value); gambar(); $("#bulan").focus(); }
  });
  document.addEventListener("input", (e) => {
    if (e.target.id === "uang") {
      pilihan.uang = angka(e.target.value);
      pilihan.otomatis = !pilihan.uang; // dikosongkan = ikuti jumlah centang lagi
      e.target.value = pilihan.uang ? pilihan.uang.toLocaleString("id-ID") : "";
      if (!pilihan.otomatis) hitungBayar();
    }
    if (e.target.id === "cari") { filter.cari = e.target.value; isiDaftarSiswa(); }
  });
  dialog.addEventListener("cancel", (e) => { if (sedangSimpan()) e.preventDefault(); });
  addEventListener("hashchange", () => {
    if (!sesi || !data) return;
    if (dialog.open) dialog.close();
    gambar();
    scrollTo(0, 0);
    if (sesi.peran === "admin" && rute()[0] === "riwayat") muatRiwayat();
  });
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    promptPasang = e;
    // Jangan gambar ulang halaman login: isian yang sedang diketik akan hilang.
    if (sesi || !($("#id") && ($("#id").value || $("#password").value))) gambar();
  });

  if (DEMO) {
    $("#pita").hidden = false;
    $("#pita").textContent = "Mode demo dengan data karangan";
  }
  if (sesi && sesi.data) data = sesi.data;
  if (sesi && sesi.peran === "admin") {
    try { data = JSON.parse(sessionStorage.getItem(KUNCI_DATA)); } catch (_) { /* dimuat dari server */ }
  }
  gambar();
  muat();
  if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js");
})();
