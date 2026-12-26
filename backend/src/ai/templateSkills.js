/**
 * Template Skills — knowledge base permanen hasil analisa mendalam berkas
 * contoh di `backend/src/ai/template` (Word .docx, PowerPoint .pptx, Excel .xlsx).
 *
 * Fungsi modul ini:
 *  1. Menyimpan pola TERBAIK yang terbukti dipakai template kelas agensi
 *     Indonesia: penempatan, struktur data, palet warna, tipografi, dan
 *     transisi/animasi slide.
 *  2. Menyuntikkan ringkasannya ke system prompt AI sesuai format yang dipilih
 *     user (`skillsPromptFor`) sehingga AI merancang dokumen yang matang —
 *     bukan menyalin template.
 *
 * ATURAN: berkas di `backend/src/ai/template` hanya STANDAR KUALITAS. AI tetap
 * bebas berkreasi mengikuti permintaan & jawaban user. Jangan pernah mengubah,
 * menghapus, atau memindahkan berkas referensi tersebut.
 */

/** Berkas referensi yang dianalisa (dibaca langsung dari disk saat riset). */
export const TEMPLATE_REFERENCE_FILES = {
  docx: [
    'word/Bundel_15_Template_Dokumen_Indonesia_Rapi.docx',
    'word/Bundel_35_Template_Dokumen_Indonesia_Rapi.docx',
    'word/Contoh surat Keluar.pdf',
  ],
  pptx: [
    'ppt/Bahan Paparan Realisasi APBD 2026.pptx',
    'ppt/Company Profile PT Cakrawala Kreasi Digital.pptx',
    'ppt/Company Profile PT. Ayalna Inovasi Group (Edisi Emerald).pptx',
    'ppt/Laporan Evaluasi Kampanye Pemasaran Digital Q4 2026.pptx',
    'ppt/Laporan Kinerja Keuangan Q3 2026.pptx',
    'ppt/Laporan Progres Proyek & K3 2026.pptx',
    'ppt/Materi Onboarding Karyawan Baru.pptx',
    'ppt/Pitch Deck Startup KopiKini.pptx',
    'ppt/Proposal Investasi CapEx 2027.pptx',
    'ppt/template Company Profile PT. Ayalna Inovasi Group (Elegan).pptx',
    'ppt/template Company Profile PT. Ayalna Inovasi Group 1.pptx',
  ],
  xlsx: [
    'excel/5_Template_Excel_Kerja_Indonesia.xlsx',
    'excel/15_Template_Excel_Kerja_Indonesia_Baru.xlsx',
    'excel/35_Template_Excel_Kerja_Indonesia_Berwarna.xlsx',
  ],
};

/** Palet & tipografi platform (Midcentury Touch) — acuan warna semua format. */
export const DESIGN_TOKENS = {
  palette: {
    teal: '#063737',
    rust: '#A25524',
    olive: '#808000',
    blush: '#E8C9CF',
    paper: '#F7F5F2',
    stripe: '#FBF9F6',
    line: '#F1E6E3',
    ink: '#0F172A',
    muted: '#475569',
    red: '#DC2626',
  },
  fonts: {
    display: 'Shippori Antique B1',
    body: 'Lexend',
    docxSerif: 'Times New Roman',
  },
  /** Warna aksen alternatif yang boleh dipilih user pada pertanyaan gaya. */
  accents: {
    teal: '#063737',
    rust: '#A25524',
    olive: '#808000',
    emerald: '#0F766E',
    navy: '#1E3A8A',
    plum: '#581C87',
    amber: '#B45309',
  },
};

/* ------------------------------------------------------------------ *
 * SKILL 1 — WORD (.docx): tata naskah resmi Indonesia anti-terpotong
 * ------------------------------------------------------------------ */

export const DOCX_SKILL = {
  format: 'docx',
  ringkasan:
    'Naskah resmi Indonesia satu halaman utuh: kop borderless + garis ganda, metadata Nomor/Lampiran/Perihal, blok tujuan, isi bernomor hierarkis, tabel tegas, dan blok tanda tangan terkunci.',
  penempatan: {
    halaman: 'A4 (210×297 mm). Margin atas/bawah ±1.5 cm, kiri/kanan ±2.3 cm, header/footer ±1.27 cm.',
    kop: 'Tabel 1 baris tanpa garis (class="kop"): sel kiri 16% ruang logo, sel kanan 84% teks tengah — baris 1 nama instansi HURUF BESAR 13pt bold, baris 2 alamat 8–8.5pt, baris 3 telepon/email 8–9pt. Ditutup garis ganda tebal+tipis (<hr class="kop-rule">) tepat di bawah kop.',
    metadata: 'Tabel tanpa garis (class="no-border"): kiri 58% berisi "Nomor : …", "Lampiran : …", "Perihal : …" rata kiri; kanan 42% berisi "Kota, DD Bulan YYYY" rata kanan (format tanggal Indonesia).',
    tujuan: 'Blok "Kepada Yth." + nama jabatan penerima + "di – Kota", lalu "Dengan hormat,".',
    tubuh: 'Paragraf rata kiri-kanan (text-align: justify). Penomoran hierarkis ditulis literal: I., II., A., B., 1., 2., a., b. Subjudul bagian bold tanpa h2 dekoratif pada dokumen resmi.',
    tabel: 'Tabel penuh lebar: header gelap teks putih, zebra striping, nominal rata kanan, baris TOTAL bold di tfoot. Setelah tabel anggaran selalu ada baris "Terbilang: …".',
    tandaTangan: 'Selalu <table class="signature"> tanpa garis, teks tiap sel rata tengah. Urutan kolom: label ("Hormat kami," / "Pemohon," / "Menyetujui," / "Yang Menerima,"), jabatan, ruang tanda tangan kosong, khusus kolom pemimpin memakai <p class="stamp-box"><em>[Tanda Tangan &amp; Stempel]</em></p>, nama terang bergaris bawah (u + bold), NIP/NIK atau nama instansi.',
    pihakTandaTangan: '1 pihak = 2 kolom (kiri kosong, kanan blok pemimpin + tanggal). 2 pihak = kiri pembuat, kanan pemimpin + stempel. 3 pihak = baris 1 dua kolom (Pemohon/Sekretaris | Ketua), baris 2 colspan="2" untuk "Mengetahui / Menyetujui" + stempel.',
    antiTerpotong: 'Blok tanda tangan WAJIB elemen terakhir dan tidak boleh terpisah halaman: jaga tabel tanda tangan rapat (maksimal 3–4 baris ruang tanda tangan) dan pastikan total naskah masih muat satu halaman A4. Tabel panjang memakai header berulang dan baris tidak dipecah antar halaman.',
    sampulNonResmi: 'Dokumen non-resmi (CV, portofolio, modul kreatif) boleh memakai <h1>JUDUL</h1> + subjudul miring + <hr>, bab memakai <h2>01 · Judul Bab</h2>.',
  },
  data: {
    struktur: 'Kop → metadata → tujuan → pembuka → isi bernomor → tabel pendukung → penutup → tanda tangan. Naskah surat 1 halaman; proposal/laporan 3–6 bab (Pendahuluan, Latar Belakang, Ruang Lingkup, Pelaksanaan, Anggaran, Penutup).',
    jenisTercakup:
      'Surat undangan, surat tugas/SPPD, surat keterangan kerja, surat kuasa, memo internal, purchase order, penawaran harga, invoice, kuitansi, berita acara serah terima, addendum kontrak, surat pernyataan/pakta integritas, surat peringatan, notulen, surat lamaran, surat edaran, surat pengantar, permohonan informasi, surat balasan resmi, rekomendasi, permohonan pembayaran, reimbursement, petty cash, reminder, MoU, perjanjian sewa/jual-beli, NDA, somasi, BAP, PKWT, magang, offering letter, resign, cuti, SOP.',
    formatNomorSurat: 'NNN/KODE-JENIS/KODE-INSTANSI/BULAN-ROMAWI/TAHUN — contoh 012/UND-ADM/AIG/XII/2026.',
    uang: 'Rupiah "Rp 1.250.000" rata kanan; setelah total selalu "Terbilang: Satu juta dua ratus lima puluh ribu rupiah."',
    pendukung: 'Checklist lampiran memakai simbol kotak (☐ / ☑), status memakai <span class="badge">, kotak catatan memakai <blockquote class="callout">.',
    kelengkapan: 'Wajib ada: nomor surat, tanggal Indonesia, penerima, isi bernomor, penanda tangan (nama + jabatan + NIP/NIK), dan ruang stempel pada kolom pemimpin.',
  },
  warna: {
    pola: 'Tinta gelap untuk header tabel, satu aksen untuk penanda, satu warna kertas lembut untuk zebra/kotak catatan, garis tipis untuk border tabel.',
    pemetaan: 'Header tabel #063737 + teks #ffffff; zebra #FBF9F6; kotak catatan #F7F5F2 dengan border kiri 4px #A25524; garis kop & border tabel #E8C9CF; aksen judul #A25524; positif/selesai #808000; sorotan lembut #E8C9CF.',
    kontras: 'Teks isi selalu gelap (#063737 / #0F172A). Dilarang teks merah placeholder pada dokumen final — nol [ISI_MANUAL: ...].',
  },
  tipografi: {
    keluarga: 'Times New Roman untuk naskah resmi; Shippori Antique B1 untuk judul + Lexend untuk isi pada dokumen modern.',
    ukuran: 'Kop nama instansi 13pt bold; alamat kop 8–9pt; judul surat 12–13pt bold; metadata & isi 10–10.5pt; tabel 9.5pt; eyebrow/footer 7–8.5pt; nama penanda tangan 10pt bold + underline.',
    bobot: 'Bold untuk nama instansi, judul, label kolom tabel, dan nama penanda tangan. Regular untuk isi. Italic hanya untuk subjudul dan keterangan.',
  },
  animasi: null,
};

/* ------------------------------------------------------------------ *
 * SKILL 2 — POWERPOINT (.pptx): dek 16:9 kelas agensi
 * ------------------------------------------------------------------ */

export const PPTX_SKILL = {
  format: 'pptx',
  ringkasan:
    'Dek 16:9 (13.333×7.5 in) dengan grid konsisten, layout bervariasi (cover, split, cards, kpi, timeline, table, closing), angka besar sebagai hero, dan transisi/animasi bertahap.',
  penempatan: {
    kanvas: 'Rasio 16:9. Margin kiri-kanan 0.67 in; lebar konten 12.67 in; area atas: eyebrow uppercase di y≈0.50 in, judul slide di y≈0.77 in; konten mulai y≈3.0–3.2 in.',
    grid: '3 kartu per baris: lebar 3.81 in, celah ±0.28 in, tinggi 2.0–2.2 in (sudut membulat). 4 kartu memakai lebar 2.9 in. Baris progress memakai batang penuh 12 in tinggi 0.25 in.',
    komposisi: {
      cover: 'Eyebrow uppercase kecil → judul besar 2 baris → subjudul 1 kalimat → garis aksen pendek. Latar gelap (teal) dengan teks kertas.',
      split: 'Kiri: 3–4 poin ringkas. Kanan: satu angka raksasa (39–81pt) + keterangan 1 baris.',
      cards: '3–4 kartu berisi judul 14pt bold + deskripsi 11–12pt + ikon/gambar kecil. Jarak antar kartu konsisten.',
      kpi: '3 kartu angka: nilai besar 29–39pt + label 14pt + delta/status kecil (mis. "+42% vs Q3").',
      timeline: '3–5 langkah bernomor 01/02/03 (atau kuartal/hari) — nomor besar, judul tebal, satu baris penjelasan.',
      table: 'Tabel di dalam panel membulat; header gelap teks putih; maksimal 6–7 baris agar tetap terbaca.',
      closing: 'Ucapan "Terima Kasih", satu kalimat ajakan, lalu baris kontak (instansi • email • kota). Latar gelap.',
    },
    whitespace: 'Sisakan 35–45% ruang kosong. Maksimal 12 kata per butir, 3–5 butir per slide. Jangan menumpuk paragraf panjang di slide.',
  },
  data: {
    strukturDek: 'Cover → ikhtisar/KPI → 2–4 slide tematik (split/kpi/cards/timeline) → tabel analisis → rencana aksi → closing. Dek standar 8 slide; ringkas 5–7; lengkap 12+.',
    angka: 'KPI wajib berformat angka Indonesia: "Rp 1,84 T", "Rp 2,68 M", "91,4%", "+42% vs Q3", "18,4 Jt". Angka besar selalu punya label + konteks.',
    bukti: 'Sisipkan tabel perbandingan (target vs realisasi) atau langkah timeline agar dek tidak hanya berisi bullet.',
    penutup: 'Slide terakhir selalu memuat kontak: nama instansi, email/telepon, kota & tanggal.',
    kelengkapan: 'Tiap slide: title, content (HTML sederhana), layout, transition, animation, styles. Slide 1 = cover, slide terakhir = closing.',
  },
  warna: {
    pola: 'Satu tinta gelap (latar/teks) + satu aksen tajam + satu kertas lembut + satu abu netral untuk teks sekunder. Jangan lebih dari 4 warna.',
    pemetaan: 'Latar terang #F7F5F2 dengan judul #063737; slide cover/closing latar #063737 dengan judul #F7F5F2 dan isi #E8C9CF; aksen angka & garis #A25524; status positif #808000; kartu #FBF9F6 dengan garis tipis #E8C9CF.',
    kontras: 'Teks gelap di latar terang, teks kertas di latar gelap. Hanya satu slide gelap per 4 slide agar ritme tetap hidup.',
  },
  tipografi: {
    keluarga: 'Judul Shippori Antique B1; isi Lexend. (Template referensi memakai Arial — struktur hierarkinya diikuti, keluarga huruf diganti ke font platform.)',
    ukuran: 'Eyebrow 11pt bold uppercase (letter-spacing longgar); judul slide 28–33pt bold; subjudul 14–17pt; butir 11–15pt; angka KPI 36–81pt; footer/kontak 11pt.',
    bobot: 'Bold hanya untuk judul, label KPI, dan angka. Hindari bold pada deskripsi panjang.',
  },
  animasi: {
    transisiSlide: {
      fade: 'Untuk cover, closing, dan slide penutup bagian — paling tenang.',
      'slide-left': 'Untuk alur konten berurutan (default slide isi).',
      'slide-up': 'Untuk slide data/tabel yang terasa "naik" dari bawah.',
      zoom: 'Untuk slide KPI/angka besar agar terasa menonjol.',
      aturan: 'Satu jenis transisi dominan + aksen zoom pada KPI. Durasi 0.5–0.7 detik, jangan berulang berlebihan.',
    },
    animasiElemen: {
      'fade-in': 'Teks pendukung dan footer.',
      'rise-up': 'Butir dan kartu yang masuk dari bawah.',
      pop: 'Kartu dan angka KPI (skala 0.9 → 1).',
      'slide-in': 'Panel split dan langkah timeline.',
      bertahap: 'Munculkan elemen berurutan 0.1–0.2 detik (stagger) mengikuti urutan baca kiri→kanan, atas→bawah.',
    },
    kompatibilitas: 'Semua transisi/animasi di atas dipetakan ke <p:transition> pada ekspor PPTX dan ke SlideshowOverlay di PptxLiveEditor, jadi aman dipakai saat Slide Show.',
  },
};

/* ------------------------------------------------------------------ *
 * SKILL 3 — EXCEL (.xlsx): spreadsheet kerja siap pakai
 * ------------------------------------------------------------------ */

export const XLSX_SKILL = {
  format: 'xlsx',
  ringkasan:
    'Spreadsheet kerja: banner judul, blok meta, header kolom gelap, baris data rapi, total & KPI berrumus hidup, badge status berwarna, dan blok pengesahan.',
  penempatan: {
    baris: 'Baris 1 banner judul (merge A1:…1, 14–16pt bold, teks putih, latar gelap). Baris 2 subjudul/periode (merge A2:…2, 10–11pt italic, teks putih, latar gelap). Baris 3 kosong. Baris 4 header kolom. Baris 5+ data.',
    meta: 'Blok identitas di baris 4–6 sebelum header bila dokumen bersifat tagihan/RAB: kiri "Kepada Yth./Nama Proyek/Klien/Alamat/Lokasi", kanan "No. Dokumen/Tanggal/Dibuat Oleh".',
    kolom: 'Lebar kolom: No/Kode 6–12; Uraian/Nama 24–38; Volume/Qty 8–10; Satuan 10; Harga Satuan & Jumlah 20–22; Status/Keterangan 14–24. Aktifkan wrap text untuk uraian panjang.',
    rekap: 'Baris total tepat di bawah data terakhir (bold, latar #F7F5F2), memakai =SUM(...). Di bawahnya baris "Terbilang" untuk nominal Rupiah.',
    kpi: 'Kartu KPI ringkas (label kecil di atas, nilai besar di bawah) memakai rumus hidup: =COUNT(...), =AVERAGE(...), =SUM(...), rasio pencapaian =E5/D5.',
    pengesahan: 'Blok pengesahan di 4–5 baris terbawah: label "Disetujui Oleh," dan "Dibuat Oleh," berdampingan, 2–3 baris kosong untuk tanda tangan, lalu nama & jabatan.',
    freeze: 'Bekukan panel (freeze pane) pada baris header (baris 5) bila data lebih dari 8 baris agar header tetap terlihat saat scroll.',
  },
  data: {
    jenisTercakup:
      'RAB, invoice/faktur, kuitansi, rekonsiliasi bank, laba rugi, neraca, kertas kerja pajak, aset tetap, delivery log, perbandingan vendor, purchase order, timesheet, database PKWT, roster shift, CRM piutang, jadwal, leger nilai, kas kecil, reimbursement, budget vs actual, HPP, faktur pajak, kalkulator kredit, BBM kendaraan, maintenance alat, stok opname, audit K3, produksi harian, payroll, laporan penjualan.',
    rumus: '=C9*E9 (qty × harga), =SUM(F9:F11), =F12-F13, =F14*0.11 (PPN), =-F14*0.02 (PPh), =E5/D5 (pencapaian), =IF(F5>=1,"TERCAPAI",IF(F5>=0.85,"MENDEKATI","BELUM")), =IF(B10=D10,"SEIMBANG (BALANCE)","TIDAK SEIMBANG"), =COUNT(...), =AVERAGE(...).',
    formatAngka: 'Rupiah "Rp "#,##0; persen 0.0%; bilangan "#,##0". Nominal selalu rata kanan, teks rata kiri, nomor/status rata tengah.',
    status: 'Kolom status berisi nilai baku agar badge otomatis muncul: SELESAI / LUNAS / DISETUJUI / SESUAI / TERCAPAI (hijau), PROSES / PENDING / DALAM PERJALANAN / MENDEKATI (kuning), BELUM / OVERDUE / DITOLAK / TERLAMBAT (merah).',
    alurKeuangan:
      'RAB: kelompok pekerjaan (baris A/B) → Subtotal (=SUM) → PPN 11% → TOTAL KESELURUHAN. Invoice: Subtotal → Diskon → DPP → PPN 11% → PPh 23 2% → TOTAL TAGIHAN (NET) → Terbilang.',
    kelengkapan: 'Setiap sheet wajib: judul, periode/tanggal, header kolom lengkap, data terisi (bukan kosong), total/rumus, dan status. Tidak boleh ada sel kosong pada kolom wajib.',
  },
  warna: {
    pola: 'Satu warna induk (banner + header) + satu tint sangat lembut untuk zebra/latar blok + tetap terang agar mudah dibaca saat dicetak.',
    pemetaan: 'Banner & header #063737 teks #ffffff; latar lembut baris meta #F7F5F2; zebra #FBF9F6; border tipis #E8C9CF; total bold #F7F5F2; aksen angka penting #A25524; badge hijau #EDF0D6/#5C5C00, kuning #F8E7DA/#8A4318, merah #FCE4E4/#991B1B.',
    variasi: 'Sheet bertopik berbeda boleh memakai aksen berbeda (mis. keuangan teal, HRD olive, operasional rust) asalkan tint-nya serasi.',
  },
  tipografi: {
    keluarga: 'Calibri (default Excel) untuk data; judul boleh Shippori Antique B1 / bold 14–16pt.',
    ukuran: 'Judul banner 14–16pt bold; subjudul 10–11pt italic; header kolom 10–12pt bold; isi 10pt; total 10–11pt bold; nilai KPI 13–16pt bold.',
    bobot: 'Bold untuk judul, header kolom, baris total, dan nilai KPI. Regular untuk data.',
  },
  animasi: null,
};

export const TEMPLATE_SKILLS = {
  docx: DOCX_SKILL,
  pptx: PPTX_SKILL,
  xlsx: XLSX_SKILL,
};

/** Skill untuk satu format (fallback ke docx). */
export function skillFor(docType) {
  return TEMPLATE_SKILLS[docType] || DOCX_SKILL;
}

/* ------------------------------------------------------------------ *
 * Fokus 6 pertanyaan dinamis per format (panduan AI saat merencanakan)
 * ------------------------------------------------------------------ */

export const QUESTION_FOCUS = {
  docx: [
    'Judul/perihal & jenis surat atau proposal yang dituju',
    'Identitas pengirim/kop surat: nama instansi, alamat, telepon/email',
    'Tujuan/penerima surat, kota & tanggal penerbitan (serta nomor surat bila ada)',
    'Poin inti, ruang lingkup kegiatan, atau nominal utama yang wajib masuk',
    'Gaya bahasa & panjang halaman (ringkas / standar / komprehensif)',
    'Data penanda tangan: nama lengkap, jabatan, NIP/NIK, dan ruang stempel pemimpin',
  ],
  pptx: [
    'Judul deck & pesan utama/tujuan presentasi',
    'Profil pembicara/instansi & audiens target',
    'Jumlah & alur slide (ringkas 5–7 / standar 8–10 / lengkap 12+)',
    'Poin data/KPI/angka kunci yang wajib ditonjolkan',
    'Gaya visual & nuansa warna slide (rekomendasi palet dari skill template)',
    'Efek transisi/animasi slideshow & halaman penutup/kontak',
  ],
  xlsx: [
    'Judul laporan/RAB/tracker & periode waktu',
    'Nama instansi/unit/proyek pemilik data',
    'Daftar kategori/kolom/komponen utama yang dibutuhkan',
    'Skala data & mata uang/rumus (estimasi realistis otomatis vs input manual)',
    'Jumlah sheet & ringkasan KPI yang diinginkan',
    'Status/badge & blok pengesahan/penanggung jawab (bila diperlukan)',
  ],
};

/** Fokus 6 pertanyaan untuk satu format. */
export function questionFocusFor(docType) {
  return QUESTION_FOCUS[docType] || QUESTION_FOCUS.docx;
}

/* ------------------------------------------------------------------ *
 * Ringkasan skill → teks prompt (hemat token, hanya format terpilih)
 * ------------------------------------------------------------------ */

function bulletsFrom(obj, indent = '  ') {
  const lines = [];
  for (const [key, value] of Object.entries(obj || {})) {
    if (value == null) continue;
    if (typeof value === 'string') {
      lines.push(`${indent}- ${key}: ${value}`);
      continue;
    }
    if (typeof value === 'object') {
      lines.push(`${indent}- ${key}:`);
      for (const [childKey, childValue] of Object.entries(value)) {
        if (typeof childValue === 'string') lines.push(`${indent}    · ${childKey}: ${childValue}`);
      }
    }
  }
  return lines.join('\n');
}

const FORMAT_LABEL = { docx: 'WORD (.docx)', pptx: 'POWERPOINT (.pptx)', xlsx: 'EXCEL (.xlsx)' };

/**
 * Ringkasan skill satu format untuk disuntikkan ke system prompt.
 * Warna template sudah dipetakan ke palet Midcentury Touch platform agar hasil
 * konsisten dengan UI HelpurWork.
 */
export function skillsPromptFor(docType) {
  const skills = skillFor(docType);
  const label = FORMAT_LABEL[skills.format] || FORMAT_LABEL.docx;
  const parts = [
    `=== SKILL TEMPLATE ${label} (hasil analisa backend/src/ai/template — STANDAR KUALITAS, BUKAN TEMPLATE KAKU) ===`,
    `Intisari: ${skills.ringkasan}`,
    '',
    'PENEMPATAN & TATA LETAK:',
    bulletsFrom(skills.penempatan),
    '',
    'POLA DATA & KELENGKAPAN:',
    bulletsFrom(skills.data),
    '',
    'WARNA & KONTRAK VISUAL:',
    bulletsFrom(skills.warna),
    '',
    'TIPOGRAFI & HIERARKI:',
    bulletsFrom(skills.tipografi),
  ];
  if (skills.animasi) {
    parts.push('', 'TRANSISI & ANIMASI SLIDE:', bulletsFrom(skills.animasi));
  }
  parts.push(
    '',
    `Palet platform yang WAJIB dipakai: teal #063737, rust #A25524, olive #808000, blush #E8C9CF, kertas #F7F5F2. Font: Shippori Antique B1 (judul) + Lexend (isi)${skills.format === 'docx' ? ', atau Times New Roman untuk naskah resmi' : ''}.`,
    'Gunakan skill di atas sebagai arah mutu; sesuaikan struktur, jumlah bagian, dan diksi dengan permintaan unik + jawaban user.',
    `FOKUS 6 PERTANYAAN DINAMIS untuk format ini:\n${questionFocusFor(skills.format).map((item, index) => `  ${index + 1}. ${item}`).join('\n')}`,
  );
  return parts.join('\n');
}

/** Daftar berkas referensi (untuk dokumentasi/telemetri, bukan dibaca ulang). */
export function referenceFilesFor(docType) {
  return TEMPLATE_REFERENCE_FILES[docType] || [];
}
