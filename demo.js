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

  const salin = (x) => JSON.parse(JSON.stringify(x));
  const jumlah = (a, k) => a.reduce((s, x) => s + x[k], 0);
  const total = (s) => jumlah(s.iuran, "sisa") + jumlah(s.lain, "sisa");
  const gagal = (msg, kode) => ({ status: false, kode: kode || "INPUT", msg });
  const catat = (aktivitas, teks) => riwayat.unshift({
    waktu: new Date().toLocaleString("id-ID", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(", ", " "),
    jenis: "admin", aktivitas, teks
  });
  const hariIni = () => new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "2-digit", year: "numeric" });

  function dataAdmin() {
    const saldoAwal = siswa.reduce((s, x) => s + jumlah(x.iuran, "dibayar"), 0);
    const masuk = jumlah(transaksi, "masuk"), keluar = jumlah(transaksi, "keluar");
    return salin({
      status: true,
      iuranDepan,
      siswa: siswa.map((s) => ({ ...s, totalSisa: total(s) })),
      kas: { saldoAwal, masuk, keluar, saldo: saldoAwal + masuk - keluar, transaksi: transaksi.slice().reverse() }
    });
  }
  const dataWali = (s) => salin({ status: true, ...s, totalSisa: total(s) });

  return function (isi) {
    if (isi.action === "login") {
      if (isi.password !== "demo") return gagal("ID atau password salah.", "LOGIN");
      if (isi.id === "admin") return { status: true, peran: "admin", token: "demo-admin", data: dataAdmin() };
      const s = siswa.find((x) => x.nis === isi.id);
      return s ? { status: true, peran: "wali", token: "demo-" + s.nis, data: dataWali(s) } : gagal("ID atau password salah.", "LOGIN");
    }
    if (isi.action === "tagihanSaya") return dataWali(siswa.find((x) => "demo-" + x.nis === isi.token));
    if (isi.action === "riwayat") return salin({ status: true, riwayat });
    if (isi.action === "bayar" || isi.action === "hapusBayar") {
      const s = siswa.find((x) => x.nis === isi.nis);
      let t = s[isi.jenis].find((x) => x.kolom === isi.kolom);
      if (!t) s.iuran.push(t = diAwal(iuranDepan.find((b) => b.kolom === isi.kolom), 0, ""));
      if (isi.action === "bayar") {
        if (isi.nominal > t.total - t.dibayar) return gagal("Nominal melebihi sisa tagihan.");
        t.dibayar += isi.nominal;
        t.tanggal = hariIni();
        catat("PEMBAYARAN", `Bayar ${t.nama} (${s.nama}) Rp${isi.nominal.toLocaleString("id-ID")}`);
      } else {
        t.dibayar = 0;
        t.tanggal = "";
        catat("HAPUS_BAYAR", `Hapus pembayaran ${t.nama} (${s.nama})`);
      }
      t.sisa = t.diAwal ? 0 : Math.max(0, t.total - t.dibayar);
      if (t.diAwal && !t.dibayar) s.iuran.splice(s.iuran.indexOf(t), 1);
    }
    if (isi.action === "inputKas") {
      const masuk = isi.arah === "masuk" ? isi.nominal : 0;
      transaksi.push({ baris: transaksi.length + 3, tanggal: hariIni(), keterangan: isi.keterangan, masuk, keluar: isi.nominal - masuk });
      catat("KAS", `${masuk ? "Pemasukan" : "Pengeluaran"} ${isi.keterangan} Rp${isi.nominal.toLocaleString("id-ID")}`);
    }
    if (isi.action === "hapusKas") {
      const [t] = transaksi.splice(isi.baris - 3, 1);
      transaksi.forEach((x, i) => { x.baris = i + 3; });
      catat("HAPUS_KAS", `Menghapus ${t.keterangan}`);
    }
    return dataAdmin();
  };
})();
