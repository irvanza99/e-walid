// Mode demo: dipakai hanya selama API_URL di config.js masih kosong. Semua nama karangan.
window.EWALID_DEMO = (function () {
  const nama = ["Siswa Contoh A", "Siswa Contoh B", "Siswa Contoh C", "Siswa Contoh D", "Siswa Contoh E", "Siswa Contoh F"];
  const bulan = ["September 2026", "Oktober 2026", "November 2026", "Desember 2026"];
  const lunasSampai = [4, 2, 4, 3, 1, 4];
  const tagihan = (n, total, dibayar, kolom, tanggal) =>
    ({ nama: n, total, dibayar, sisa: Math.max(0, total - dibayar), lebih: 0, bebas: false, tanggal: dibayar ? tanggal : "", kolom });

  const siswa = nama.map((n, i) => ({
    nis: String(1001 + i),
    nama: n,
    iuran: bulan.map((b, j) => tagihan(b, 50000, j < lunasSampai[i] ? 50000 : 0, 3 + j * 2, "0" + (5 + i % 4) + "/" + (9 + j < 10 ? "0" : "") + (9 + j) + "/2026")),
    lain: [
      tagihan("Modul Kls 8 Genap", 190000, [190000, 100000, 190000, 0, 0, 190000][i], 3, "10/12/2026"),
      tagihan("Study Tour", 490000, [490000, 490000, 490000, 490000, 250000, 490000][i], 5, "14/11/2026")
    ]
  }));
  // Satu siswa sudah membayar bulan yang belum ditagih.
  const iuranDepan = ["Januari 2027", "Februari 2027", "Maret 2027"].map((n, i) => ({ nama: n, total: 50000, kolom: 11 + i * 2 }));
  const diAwal = (b, dibayar, tanggal) => ({ ...tagihan(b.nama, b.total, dibayar, b.kolom, tanggal), sisa: 0, diAwal: true });
  siswa[0].iuran.push(diAwal(iuranDepan[0], 50000, "10/12/2026"));
  const transaksi = [
    { baris: 3, tanggal: "12/09/2026", keterangan: "Beli sapu dan alat pel", masuk: 0, keluar: 85000 },
    { baris: 4, tanggal: "02/10/2026", keterangan: "Hadiah lomba kebersihan", masuk: 150000, keluar: 0 },
    { baris: 5, tanggal: "20/11/2026", keterangan: "Fotokopi soal latihan", masuk: 0, keluar: 42000 }
  ];
  const riwayat = [{ waktu: "10/12/2026 08:05", jenis: "wali", aktivitas: "LOGIN", teks: "Login Portal (Siswa Contoh A) (Sukses)" }];

  const daftar = { iuran: [], lain: [] };
  for (const jenis of ["iuran", "lain"]) {
    daftar[jenis] = siswa[1][jenis].map((t) => ({ nama: t.nama, total: t.total, kolom: t.kolom }));
  }

  const salin = (x) => JSON.parse(JSON.stringify(x));
  const jumlah = (a, k) => a.reduce((s, x) => s + x[k], 0);
  const hitung = (t) => {
    t.sisa = t.diAwal || t.bebas ? 0 : Math.max(0, t.total - t.dibayar);
    t.lebih = Math.max(0, t.dibayar - t.total);
  };
  const total = (s) => jumlah(s.iuran, "sisa") + jumlah(s.lain, "sisa");
  const gagal = (msg, kode) => ({ status: false, kode: kode || "INPUT", msg });
  const catat = (aktivitas, teks) => riwayat.unshift({
    waktu: new Date().toLocaleString("id-ID", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(", ", " "),
    jenis: "admin", aktivitas, teks
  });
  const tanggalDari = (isi) => (isi.tanggal ? isi.tanggal.split("-").reverse().join("/") : hariIni());
  const hariIni = () => new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "2-digit", year: "numeric" });

  function dataAdmin() {
    const saldoAwal = siswa.reduce((s, x) => s + jumlah(x.iuran, "dibayar"), 0);
    const masuk = jumlah(transaksi, "masuk"), keluar = jumlah(transaksi, "keluar");
    return salin({
      status: true,
      versi: 4,
      tagihan: daftar,
      iuranDepan,
      siswa: siswa.map((s) => ({ ...s, totalSisa: total(s) })),
      kas: { saldoAwal, masuk, keluar, saldo: saldoAwal + masuk - keluar, transaksi: transaksi.slice().reverse() }
    });
  }
  const dataWali = (s) => salin({ status: true, ...s, totalSisa: total(s),
    iuran: s.iuran.filter((t) => !t.bebas), lain: s.lain.filter((t) => !t.bebas) });

  return function (isi) {
    if (isi.action === "login") {
      if (isi.password !== "demo") return gagal("ID atau password salah.", "LOGIN");
      if (isi.id === "admin") return { status: true, peran: "admin", token: "demo-admin", data: dataAdmin() };
      const s = siswa.find((x) => x.nis === isi.id);
      return s ? { status: true, peran: "wali", token: "demo-" + s.nis, data: dataWali(s) } : gagal("ID atau password salah.", "LOGIN");
    }
    if (isi.action === "tagihanSaya") return dataWali(siswa.find((x) => "demo-" + x.nis === isi.token));
    if (isi.action === "riwayat") return salin({ status: true, riwayat: riwayat.slice(0, isi.jumlah) });
    if (isi.action === "bayar" || isi.action === "bayarBanyak") {
      for (const b of isi.daftar || [isi]) {
        const s = siswa.find((x) => x.nis === b.nis);
        let t = s[b.jenis].find((x) => x.kolom === b.kolom);
        if (!t) s.iuran.push(t = diAwal(iuranDepan.find((d) => d.kolom === b.kolom), 0, ""));
        t.dibayar += b.nominal;
        t.tanggal = tanggalDari(isi);
        hitung(t);
        catat("PEMBAYARAN", `Bayar ${t.nama} (${s.nama}) Rp${b.nominal.toLocaleString("id-ID")}`);
      }
    }
    if (isi.action === "hapusBayar") {
      const s = siswa.find((x) => x.nis === isi.nis);
      const t = s[isi.jenis].find((x) => x.kolom === isi.kolom);
      t.dibayar = 0;
      t.tanggal = "";
      hitung(t);
      if (t.diAwal) s.iuran.splice(s.iuran.indexOf(t), 1);
      catat("HAPUS_BAYAR", `Hapus pembayaran ${t.nama} (${s.nama})`);
    }
    if (isi.action === "tambahTagihan") {
      if (daftar[isi.jenis].some((t) => t.nama === isi.nama)) return gagal(`Tagihan ${isi.nama} sudah ada.`);
      const kolom = daftar[isi.jenis].at(-1).kolom + 2;
      if (isi.jenis === "iuran") {
        if (!iuranDepan.length || iuranDepan[0].nama !== isi.nama) return gagal("Di mode demo, buat iuran secara berurutan.");
        iuranDepan.shift();
      }
      daftar[isi.jenis].push({ nama: isi.nama, total: isi.nominal, kolom });
      for (const s of siswa) {
        const ada = s[isi.jenis].find((t) => t.kolom === kolom);
        if (ada) { ada.diAwal = false; ada.total = isi.nominal; hitung(ada); } else s[isi.jenis].push(tagihan(isi.nama, isi.nominal, 0, kolom, ""));
      }
      catat("TAGIHAN", `Buat tagihan ${isi.nama}`);
    }
    if (isi.action === "ubahTagihan") {
      for (const t of [daftar[isi.jenis], ...siswa.map((s) => s[isi.jenis])].map((d) => d.find((x) => x.kolom === isi.kolom))) {
        t.nama = isi.namaBaru;
        t.total = isi.nominal;
        if ("dibayar" in t) hitung(t);
      }
      catat("TAGIHAN", `Ubah tagihan ${isi.nama} menjadi ${isi.namaBaru}`);
    }
    if (isi.action === "hapusTagihan") {
      for (const d of [daftar[isi.jenis], ...siswa.map((s) => s[isi.jenis])]) d.splice(d.findIndex((x) => x.kolom === isi.kolom), 1);
      if (isi.jenis === "iuran") iuranDepan.unshift({ nama: isi.nama, total: isi.total, kolom: isi.kolom });
      catat("TAGIHAN", `Hapus tagihan ${isi.nama}`);
    }
    if (isi.action === "inputKas") {
      const masuk = isi.arah === "masuk" ? isi.nominal : 0;
      transaksi.push({ baris: transaksi.length + 3, tanggal: tanggalDari(isi), keterangan: isi.keterangan, masuk, keluar: isi.nominal - masuk });
      catat("KAS", `${masuk ? "Pemasukan" : "Pengeluaran"} ${isi.keterangan} Rp${isi.nominal.toLocaleString("id-ID")}`);
    }
    if (isi.action === "ubahKas") {
      const t = transaksi[isi.baris - 3], b = isi.baru;
      const masuk = b.arah === "masuk" ? b.nominal : 0;
      catat("UBAH_KAS", `Ubah ${t.keterangan} menjadi ${b.keterangan} Rp${b.nominal.toLocaleString("id-ID")}`);
      Object.assign(t, { tanggal: tanggalDari(b), keterangan: b.keterangan, masuk, keluar: b.nominal - masuk });
    }
    if (isi.action === "ubahBayar") {
      const s = siswa.find((x) => x.nis === isi.nis);
      const t = s[isi.jenis].find((x) => x.kolom === isi.kolom);
      if (isi.nominal > t.total) return gagal("Nominal melebihi tagihan.", "NOMINAL");
      t.dibayar = isi.nominal;
      t.tanggal = tanggalDari(isi);
      hitung(t);
      catat("UBAH_BAYAR", `Ubah pembayaran ${t.nama} (${s.nama}) menjadi Rp${isi.nominal.toLocaleString("id-ID")}`);
    }
    if (isi.action === "bebaskan") {
      for (const b of isi.daftar) {
        const s = siswa.find((x) => x.nis === b.nis);
        const t = s[b.jenis].find((x) => x.kolom === b.kolom);
        t.bebas = !isi.batal;
        hitung(t);
        catat("BEBASKAN", `${isi.batal ? "Batal membebaskan" : "Bebaskan"} ${t.nama} (${s.nama})`);
      }
    }
    if (isi.action === "hapusKas") {
      const [t] = transaksi.splice(isi.baris - 3, 1);
      transaksi.forEach((x, i) => { x.baris = i + 3; });
      catat("HAPUS_KAS", `Menghapus ${t.keterangan}`);
    }
    return dataAdmin();
  };
})();
