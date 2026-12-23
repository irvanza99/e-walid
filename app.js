(function () {
  "use strict";

  const CFG = window.EWALID;
  const DEMO = !CFG.API_URL;
  const KUNCI = DEMO ? "ewalid-demo" : "ewalid-sesi";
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

  function bacaSesi() {
    try { return JSON.parse(localStorage.getItem(KUNCI)); } catch (_) { return null; }
  }
  function simpanSesi() {
    try { localStorage.setItem(KUNCI, JSON.stringify(sesi)); } catch (_) { /* mode privat: sesi hilang saat ditutup */ }
  }
  function keluar(alasan) {
    sesi = data = riwayat = null;
    segar = false;
    galatMuat = "";
    filter = { cari: "", status: "semua" };
    try { localStorage.removeItem(KUNCI); } catch (_) { /* tidak ada yang tersimpan */ }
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
    // Hanya data milik wali murid sendiri yang disimpan di perangkat, untuk dibuka saat offline.
    if (sesi.peran === "wali") {
      sesi.data = baru;
      sesi.waktu = Date.now();
      simpanSesi();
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
    gambar();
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

  /* ---------- Login ---------- */

  function gambarLogin() {
    app.className = "hal-login";
    app.innerHTML = `
      <main class="login">
        <img src="icons/icon-192.png" alt="" width="64" height="64">
        <h1>E-Walid</h1>
        <p class="redup">${esc(CFG.MADRASAH)}<br>${esc(CFG.KELAS)}</p>
        <form id="formLogin" method="post">
          <label for="id">ID</label>
          <input id="id" name="id" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required>
          <label for="password">Password</label>
          <div class="sandi">
            <input id="password" name="password" type="password" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false" required>
            <button type="button" data-aksi="lihatSandi" aria-pressed="false">Lihat</button>
          </div>
          <p id="galat" class="galat" role="alert"></p>
          <button class="utama" type="submit">Masuk</button>
        </form>
        <p class="redup kecil">Wali murid masuk dengan ID siswa. Lupa password? Hubungi wali kelas.</p>
        ${tombolPasang()}
        ${DEMO ? `<div class="kotak-demo"><b>Coba demo</b>, password <code>demo</code>
          <div class="baris"><button type="button" class="kedua" data-aksi="isiDemo" data-id="admin">Admin</button>
          <button type="button" class="kedua" data-aksi="isiDemo" data-id="1002">Wali murid</button></div></div>` : ""}
      </main>`;
  }

  async function masuk(form) {
    const tombol = $("button[type=submit]", form);
    const galat = $("#galat");
    galat.textContent = "";
    tombol.disabled = true;
    tombol.textContent = "Memeriksa...";
    try {
      const hasil = await kirim("login", { id: form.elements.id.value.trim(), password: form.elements.password.value.trim() });
      sesi = { peran: hasil.peran, token: hasil.token };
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

  function tombolPasang() {
    if (matchMedia("(display-mode: standalone)").matches || navigator.standalone) return "";
    if (promptPasang) return `<button type="button" class="kedua penuh" data-aksi="pasang">Pasang aplikasi di perangkat ini</button>`;
    if (/iphone|ipad/i.test(navigator.userAgent)) {
      return `<p class="redup kecil">Untuk memasang: ketuk tombol Bagikan di Safari, lalu "Tambah ke Layar Utama".</p>`;
    }
    return "";
  }

  /* ---------- Potongan tampilan ---------- */

  function kepala(judul, sub) {
    return `<header class="kepala"><div class="isi">
      <div><strong>${esc(judul)}</strong><span>${esc(sub)}</span></div>
      <button type="button" data-aksi="perbarui">Perbarui</button>
      <button type="button" data-aksi="keluar">Keluar</button>
    </div></header>`;
  }

  function infoData() {
    if (galatMuat) {
      const sejak = !segar && sesi.waktu
        ? " Yang tampil adalah data " + new Date(sesi.waktu).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) + "." : "";
      return `<p class="info" role="alert">${esc(galatMuat + sejak)}</p>`;
    }
    return "";
  }

  function lencana(t) {
    if (t.diAwal) return `<span class="lencana awal">Dibayar di awal</span>`;
    if (t.bebas || (t.total > 0 && t.sisa === 0)) return `<span class="lencana lunas">Lunas</span>`;
    if (t.dibayar > 0) return `<span class="lencana cicil">Dicicil</span>`;
    return `<span class="lencana belum">Belum</span>`;
  }

  const kurang = (t) => Math.max(0, t.total - t.dibayar);
  const bisaDibayar = (t) => t.total === 0 || kurang(t) > 0;

  function barisTagihan(t, jenis, admin) {
    const rincian = t.bebas ? "Ditandai lunas di spreadsheet"
      : `${rp(t.dibayar)} dari ${rp(t.total)}${t.tanggal && t.dibayar ? " · " + esc(t.tanggal) : ""}`;
    const kunci = `data-jenis="${jenis}" data-kolom="${t.kolom}"`;
    return `<li>
      <div class="tagihan">
        <div><b>${esc(t.nama)}</b><span class="redup">${rincian}</span>
          ${t.sisa > 0 && t.dibayar > 0 ? `<span class="sisa">Sisa ${rp(t.sisa)}</span>` : ""}
          ${t.lebih > 0 ? `<span class="sisa">Lebih bayar ${rp(t.lebih)}</span>` : ""}</div>
        ${lencana(t)}
      </div>
      ${admin && !t.bebas ? `<div class="aksi">
        ${bisaDibayar(t) ? `<button type="button" class="kedua" data-aksi="bayar" ${kunci}>Catat bayar</button>` : ""}
        ${t.dibayar > 0 ? `<button type="button" class="bahaya" data-aksi="hapusBayar" ${kunci}>Hapus</button>` : ""}
      </div>` : ""}
    </li>`;
  }

  function daftarTagihan(judul, daftar, jenis, admin) {
    return `<section><h2>${judul}</h2>${daftar.length
      ? `<ul class="kartu daftar">${daftar.map((t) => barisTagihan(t, jenis, admin)).join("")}</ul>`
      : `<p class="kartu kosong">Tidak ada tagihan yang perlu ditampilkan.</p>`}</section>`;
  }

  function ringkasanSisa(s) {
    return `<section class="total ${s.totalSisa > 0 ? "" : "beres"}">
      <span>${s.totalSisa > 0 ? "Total kekurangan" : "Semua tagihan sudah lunas"}</span>
      <b>${rp(s.totalSisa)}</b></section>`;
  }

  /* ---------- Wali murid ---------- */

  function gambarWali() {
    app.className = "hal-wali";
    app.innerHTML = kepala(data.nama, "ID " + data.nis + " · " + CFG.KELAS) + `
      <main class="isi">
        ${infoData()}
        ${ringkasanSisa(data)}
        ${daftarTagihan("Iuran bulanan", data.iuran, "iuran", false)}
        ${daftarTagihan("Tagihan lain", data.lain, "lain", false)}
        ${tombolPasang()}
        <footer class="redup kecil">${esc(CFG.MADRASAH)} · ${esc(CFG.TAHUN)}<br>Wali kelas: ${esc(CFG.WALI_KELAS)}</footer>
      </main>`;
  }

  /* ---------- Admin ---------- */

  const rute = () => location.hash.slice(1).split("/");

  function gambarAdmin() {
    const [hal, nis] = rute();
    const siswa = hal === "siswa" && nis ? data.siswa.find((s) => s.nis === decodeURIComponent(nis)) : null;
    const isi = siswa ? halDetail(siswa)
      : hal === "siswa" ? halSiswa()
      : hal === "kas" ? halKas()
      : hal === "riwayat" ? halRiwayat()
      : halBeranda();
    const tab = [["", "Beranda"], ["siswa", "Siswa"], ["kas", "Kas"], ["riwayat", "Riwayat"]];
    const aktif = tab.some(([h]) => h === hal) ? hal : "";
    app.className = "hal-admin";
    app.innerHTML = kepala("Wali Kelas", CFG.KELAS) + `
      <nav class="tab" aria-label="Menu admin"><div class="isi">${tab.map(([h, n]) =>
        `<a href="#${h}" ${h === aktif ? 'aria-current="page"' : ""}>${n}</a>`).join("")}</div></nav>
      <main class="isi">${infoData()}${isi}</main>`;
    if (hal === "siswa" && !siswa) isiDaftarSiswa();
  }

  function halBeranda() {
    const belum = data.siswa.filter((s) => s.totalSisa > 0).sort((a, b) => b.totalSisa - a.totalSisa);
    const tunggakan = belum.reduce((n, s) => n + s.totalSisa, 0);
    return `
      <div class="angka">
        <a class="kartu" href="#kas"><span class="redup">Saldo kas</span><b>${rp(data.kas.saldo)}</b></a>
        <div class="kartu"><span class="redup">Total kekurangan</span><b>${rp(tunggakan)}</b></div>
        <div class="kartu"><span class="redup">Siswa lunas</span><b>${data.siswa.length - belum.length} dari ${data.siswa.length}</b></div>
      </div>
      <section><h2>Kekurangan terbesar</h2>
        ${belum.length ? `<ul class="kartu daftar">${belum.slice(0, 5).map(barisSiswa).join("")}</ul>
          ${belum.length > 5 ? `<button type="button" class="kedua penuh" data-aksi="lihatBelum">Lihat semua ${belum.length} siswa yang belum lunas</button>` : ""}`
        : `<p class="kartu kosong">Semua siswa sudah lunas.</p>`}
      </section>
      ${tombolPasang()}`;
  }

  const barisSiswa = (s) => `<li><a class="tagihan" href="#siswa/${encodeURIComponent(s.nis)}">
    <div><b>${esc(s.nama)}</b><span class="redup">ID ${esc(s.nis)}</span></div>
    ${s.totalSisa > 0 ? `<span class="nominal kurang">${rp(s.totalSisa)}</span>` : `<span class="lencana lunas">Lunas</span>`}</a></li>`;

  function halSiswa() {
    const pilih = [["semua", "Semua"], ["belum", "Belum lunas"], ["lunas", "Lunas"]];
    return `<div class="saring">
        <input id="cari" type="search" placeholder="Cari nama atau ID" aria-label="Cari siswa" value="${esc(filter.cari)}">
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
      : `<p class="kartu kosong">Tidak ada siswa yang cocok.</p>`;
  }

  function halDetail(s) {
    return `<a class="kembali" href="#siswa">&larr; Daftar siswa</a>
      <h1 class="nama">${esc(s.nama)}</h1><p class="redup">ID ${esc(s.nis)}</p>
      ${ringkasanSisa(s)}
      ${daftarTagihan("Iuran bulanan", s.iuran, "iuran", true)}
      ${bulanDepan(s) ? `<button type="button" class="kedua penuh" data-aksi="bayarDiAwal">Catat iuran di awal (${esc(bulanDepan(s).nama)})</button>` : ""}
      ${daftarTagihan("Tagihan lain", s.lain, "lain", true)}`;
  }

  /** Bulan pertama yang belum ditagih dan belum dibayar siswa ini. */
  const bulanDepan = (s) => (data.iuranDepan || []).find((b) => !s.iuran.some((t) => t.kolom === b.kolom));

  function halKas() {
    const k = data.kas;
    return `<section class="total beres"><span>Saldo kas</span><b>${rp(k.saldo)}</b>
        <small>Iuran terkumpul ${rp(k.saldoAwal)} · Masuk ${rp(k.masuk)} · Keluar ${rp(k.keluar)}</small></section>
      <button type="button" class="utama penuh" data-aksi="inputKas">Tambah transaksi</button>
      <section><h2>Transaksi</h2>${k.transaksi.length ? `<ul class="kartu daftar">${k.transaksi.map((t) => `<li>
        <div class="tagihan"><div><b>${esc(t.keterangan || "(Tanpa keterangan)")}</b><span class="redup">${esc(t.tanggal)}</span></div>
        <div class="kanan"><span class="nominal ${t.keluar > 0 ? "kurang" : "tambah"}">${t.keluar > 0 ? "-" + rp(t.keluar) : "+" + rp(t.masuk)}</span>
        <button type="button" class="bahaya" data-aksi="hapusKas" data-baris="${t.baris}" aria-label="Hapus ${esc(t.keterangan)}">Hapus</button></div></div></li>`).join("")}</ul>`
        : `<p class="kartu kosong">Belum ada transaksi.</p>`}</section>`;
  }

  function halRiwayat() {
    if (!riwayat) return galatMuat ? "" : `<p class="kartu kosong">Memuat riwayat...</p>`;
    return `<section><h2>100 aktivitas terakhir</h2>${riwayat.length ? `<ul class="kartu daftar">${riwayat.map((r) => `<li>
      <b>${esc(r.teks)}</b><span class="redup">${esc(r.waktu)} · ${r.jenis === "admin" ? "Admin" : "Wali murid"}</span></li>`).join("")}</ul>`
      : `<p class="kartu kosong">Belum ada aktivitas.</p>`}</section>`;
  }

  /* ---------- Dialog ---------- */

  /** Membuka formulir di dialog. simpan(form) mengirim ke server dan mengembalikan data admin terbaru. */
  function bukaDialog({ judul, isi, tombol, bahaya, berhasil, simpan, siap }) {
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
        return kirim("bayar", { nis: s.nis, jenis, kolom: t.kolom, nama: t.nama, dibayar: t.dibayar, nominal: n });
      }
    });
  }

  const aksi = {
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
      el.textContent = "Memuat...";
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
    tutupDialog: () => { if (!$("form", dialog).dataset.sibuk) dialog.close(); },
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
        isi: `<div class="baris pilihan"><label><input type="radio" name="arah" value="keluar" checked> Pengeluaran</label>
          <label><input type="radio" name="arah" value="masuk"> Pemasukan</label></div>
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
      app.className = "";
      app.innerHTML = kepala("E-Walid", CFG.KELAS) + `<main class="isi">${galatMuat ? infoData() : `<p class="kartu kosong">Memuat data...</p>`}</main>`;
      return;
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
  document.addEventListener("input", (e) => {
    if (e.target.id === "cari") { filter.cari = e.target.value; isiDaftarSiswa(); }
  });
  dialog.addEventListener("cancel", (e) => { if ($("form", dialog).dataset.sibuk) e.preventDefault(); });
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
  gambar();
  muat();
  if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js");
})();
