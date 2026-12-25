// Membuat PDF buku kas A4. Dimuat oleh app.js saat tombol PDF ditekan, setelah jsPDF dan AutoTable.
"use strict";
window.EWALID_PDF = async function (buku, { cfg, namaBulan }) {
  const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4" });
  const KIRI = 15, KANAN = 195, BATAS_BAWAH = 280;
  const NAVY = [11, 47, 107], EMAS = [240, 184, 73], GARIS = [170, 182, 202];
  const judul = "Buku Kas " + buku.kelas;
  const angka = (n) => (n < 0 ? "-" : "") + Math.abs(n).toLocaleString("id-ID");
  const isiAngka = (n) => (n ? angka(n) : "");
  // Huruf bawaan PDF hanya mengenal aksara Latin.
  const latin = (t) => String(t).replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/[^\x20-\xff]/g, "").trim();
  const hariIni = new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });

  /* Kepala halaman pertama */
  const logo = new Image();
  logo.src = "icons/icon-192.png";
  try {
    await logo.decode();
    doc.addImage(logo, "PNG", KIRI, 12, 20, 20);
  } catch (_) { /* laporan tetap jadi tanpa logo */ }
  doc.setTextColor(...NAVY).setFont("helvetica", "bold").setFontSize(15).text(latin(judul).toUpperCase(), 40, 18);
  doc.setTextColor(40).setFont("helvetica", "normal").setFontSize(10.5).text(latin(cfg.MADRASAH), 40, 24);
  doc.text("Periode: " + buku.nama, 40, 30);
  doc.setDrawColor(...EMAS).setLineWidth(0.8).line(KIRI, 35, KANAN, 35);

  /* Ringkasan */
  const dasar = {
    theme: "grid",
    margin: { left: KIRI, right: 210 - KANAN, top: 20, bottom: 18 },
    styles: { font: "helvetica", fontSize: 9, cellPadding: 1.8, textColor: 30, lineColor: GARIS, lineWidth: 0.15 },
    headStyles: { fillColor: NAVY, textColor: 255, fontStyle: "bold", halign: "center" },
    footStyles: { fillColor: [223, 233, 248], textColor: 20, fontStyle: "bold" },
    showFoot: "lastPage",
    rowPageBreak: "avoid"
  };
  // Judul kolom rata tengah, angka rata kanan.
  const rataKanan = (mulai) => ({ didParseCell: (d) => { if (d.section !== "head" && d.column.index >= mulai) d.cell.styles.halign = "right"; } });
  doc.autoTable({
    ...dasar, startY: 40,
    head: [["Saldo awal (Rp)", "Pemasukan (Rp)", "Pengeluaran (Rp)", "Saldo akhir (Rp)"]],
    body: [[buku.saldoAwal, buku.masuk, buku.keluar, buku.saldoAkhir].map(angka)],
    bodyStyles: { halign: "center", fontStyle: "bold", fontSize: 11 }
  });
  let y = doc.lastAutoTable.finalY + 9;

  function subjudul(teks, perlu) {
    if (y + perlu > BATAS_BAWAH) { doc.addPage(); y = 24; }
    doc.setTextColor(...NAVY).setFont("helvetica", "bold").setFontSize(11.5).text(teks, KIRI, y);
    y += 2.5;
  }

  /* Buku kas, satu tabel per bulan */
  for (const b of buku.bulan) {
    if (!b.baris.length && buku.setahun) continue; // tetap ada di rekapitulasi
    subjudul(namaBulan(b.bulan), 38);
    doc.autoTable({
      ...dasar, ...rataKanan(3), startY: y,
      head: [["No", "Tanggal", "Uraian", "Pemasukan (Rp)", "Pengeluaran (Rp)", "Saldo (Rp)"]],
      body: [["", "", { content: "Saldo awal", styles: { fontStyle: "bold" } }, "", "", { content: angka(b.saldoAwal), styles: { fontStyle: "bold" } }],
        ...b.baris.map((t, i) => [i + 1, t.tanggal, latin(t.uraian), isiAngka(t.masuk), isiAngka(t.keluar), angka(t.saldo)])],
      foot: [["", "", "Jumlah dan saldo akhir", angka(b.masuk), angka(b.keluar), angka(b.saldoAkhir)]],
      columnStyles: { 0: { cellWidth: 10, halign: "center" }, 1: { cellWidth: 22, halign: "center" }, 3: { cellWidth: 28 }, 4: { cellWidth: 30 }, 5: { cellWidth: 28 } }
    });
    y = doc.lastAutoTable.finalY + 11;
  }

  /* Rekapitulasi satu tahun */
  if (buku.setahun) {
    subjudul("Rekapitulasi " + buku.nama.toLowerCase(), 28 + buku.bulan.length * 7);
    doc.autoTable({
      ...dasar, ...rataKanan(1), startY: y,
      head: [["Bulan", "Saldo awal (Rp)", "Pemasukan (Rp)", "Pengeluaran (Rp)", "Saldo akhir (Rp)"]],
      body: buku.bulan.map((b) => [namaBulan(b.bulan), angka(b.saldoAwal), angka(b.masuk), angka(b.keluar), angka(b.saldoAkhir)]),
      foot: [["Jumlah", angka(buku.saldoAwal), angka(buku.masuk), angka(buku.keluar), angka(buku.saldoAkhir)]]
    });
    y = doc.lastAutoTable.finalY + 8;
  }

  /* Catatan dan tanda tangan */
  const catatan = ["Isi buku ini adalah iuran bulanan dan transaksi kas kelas. Tagihan lain tidak termasuk kas."];
  if (buku.tanpaTanggal) catatan.push(`Saldo awal memuat Rp${angka(buku.tanpaTanggal)} dari transaksi yang tidak bertanggal atau tanggalnya keliru.`);
  if (y + 52 > BATAS_BAWAH) { doc.addPage(); y = 24; }
  doc.setTextColor(90).setFont("helvetica", "normal").setFontSize(8.5).text(catatan, KIRI, y);
  y += catatan.length * 4 + 8;
  doc.setTextColor(30).setFontSize(10.5);
  doc.text("Magetan, " + hariIni, 130, y);
  doc.text("Wali Kelas", 130, y + 5.5);
  doc.setFont("helvetica", "bold").text(latin(cfg.WALI_KELAS), 130, y + 30);

  /* Kepala halaman lanjutan dan nomor halaman */
  const jumlah = doc.getNumberOfPages();
  for (let i = 1; i <= jumlah; i++) {
    doc.setPage(i).setFont("helvetica", "normal").setFontSize(8.5).setTextColor(100);
    if (i > 1) doc.text(latin(judul) + ", " + buku.nama, KIRI, 13);
    doc.text("Dicetak " + hariIni, KIRI, 289);
    doc.text(`Halaman ${i} dari ${jumlah}`, KANAN, 289, { align: "right" });
  }
  doc.setProperties({ title: latin(judul) + ", " + buku.nama });

  const nama = (judul + " " + buku.nama).replace("Tahun ajaran ", "").replace(/[^A-Za-z0-9]+/g, "-") + ".pdf";
  const file = new File([doc.output("blob")], nama, { type: "application/pdf" });
  // Di iPhone, aplikasi yang terpasang tidak bisa mengunduh langsung; lembar Bagikan menyimpannya ke File.
  if (/iphone|ipad/i.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] });
    } catch (err) {
      if (err.name === "AbortError") return;
    }
  }
  doc.save(nama);
};
