import { escapeHtml } from './documentFormats.js';

/**
 * Draf dokumen generik tanpa template — LEGACY / TIDAK DIPAKAI.
 *
 * Sejak rilis 0.1.15 (anti silent-fallback), modul ini TIDAK boleh dipanggil
 * dari route mode live: kegagalan AI harus dilaporkan jujur (502/504), bukan
 * diganti draf dummy. Satu-satunya jalur "simulasi" yang sah adalah mode
 * simulasi eksplisit (`AI_API_KEY` kosong) yang memakai `finalDocument.js`
 * dan menandai respons dengan `is_simulated: true`.
 *
 * Semua data faktual yang belum diketahui ditulis sebagai [ISI_MANUAL: Label]
 * agar tidak pernah mengarang angka, nama, atau tanggal.
 */

const ph = (label) => `[ISI_MANUAL: ${label}]`;

const DEFAULT_TITLE = {
  docx: 'Dokumen Profesional',
  pptx: 'Presentasi Profesional',
  xlsx: 'Laporan Manajemen',
};

function stylesFor({ dark = false } = {}) {
  return {
    bgColor: dark ? '#063737' : '#f7f5f2',
    titleStyle: {
      fontFamily: 'Shippori Antique B1',
      fontSize: 28,
      color: dark ? '#f7f5f2' : '#063737',
      bold: true,
      align: 'left',
    },
    bodyStyle: {
      fontFamily: 'Lexend',
      fontSize: 16,
      color: dark ? '#e8c9cf' : '#063737',
      align: 'left',
    },
  };
}

function slide({ id, layout, transition, animation, title, content, dark = false }) {
  return { id, layout, transition, animation, title, content, styles: stylesFor({ dark }) };
}

/**
 * Satu kolom tanda tangan resmi: label, jabatan, ruang tanda tangan,
 * (opsional) kotak stempel, nama terang bold+underline, lalu NIP/NIK.
 */
function signatureColumn({ label, role, nameLabel, idLabel, stamp = false }) {
  const blanks = stamp ? 2 : 3;
  return [
    `<p style="text-align:center">${escapeHtml(label)}</p>`,
    `<p style="text-align:center">${escapeHtml(ph(role))}</p>`,
    ...Array.from({ length: blanks }, () => '<p>&nbsp;</p>'),
    ...(stamp ? ['<p class="stamp-box"><em>[Tanda Tangan &amp; Stempel]</em></p>'] : []),
    `<p style="text-align:center"><u><strong>${escapeHtml(ph(nameLabel))}</strong></u></p>`,
    `<p style="text-align:center">NIP/NIK: ${escapeHtml(ph(idLabel))}</p>`,
  ].join('');
}

export function buildDocxDraft({ title, subtitle }) {
  const html = [
    // Kop surat instansi/perusahaan: placeholder logo di kiri, teks di tengah, garis ganda.
    '<table class="kop"><tbody><tr>',
    '<td style="width:16%;vertical-align:middle"><p style="text-align:center;color:#8A9494">[LOGO]</p></td>',
    `<td style="width:84%;vertical-align:middle"><p style="text-align:center;font-size:19px"><strong>${escapeHtml(ph('Nama Instansi / Perusahaan'))}</strong></p><p style="text-align:center;font-size:15px"><strong>${escapeHtml(ph('Nama Unit / Bidang'))}</strong></p><p style="text-align:center;font-size:11px">${escapeHtml(ph('Alamat Lengkap'))} · Telp. ${escapeHtml(ph('Telepon'))} · ${escapeHtml(ph('Email'))} · ${escapeHtml(ph('Website'))}</p></td>`,
    '</tr></tbody></table>',
    '<hr class="kop-rule">',
    // Blok metadata (kiri) + kota & tanggal (kanan) + tujuan surat.
    '<table class="no-border"><tbody><tr>',
    `<td style="width:58%;vertical-align:top;text-align:left"><p>Nomor&nbsp;&nbsp;&nbsp;: ${escapeHtml(ph('Nomor Surat'))}</p><p>Lampiran: ${escapeHtml(ph('Jumlah Lampiran'))}</p><p>Perihal&nbsp;&nbsp;: ${escapeHtml(title)}</p></td>`,
    `<td style="width:42%;vertical-align:top;text-align:right"><p>${escapeHtml(ph('Kota'))}, ${escapeHtml(ph('Tanggal Surat'))}</p></td>`,
    '</tr></tbody></table>',
    `<p>Kepada Yth.<br><strong>${escapeHtml(ph('Nama / Jabatan Tujuan'))}</strong><br>di – ${escapeHtml(ph('Tempat'))}</p>`,
    '<p>Dengan hormat,</p>',
    `<blockquote class="callout" style="background-color:#F7F5F2;border-left:4px solid #A25524;padding:10px 14px"><p><strong>Ringkasan Eksekutif:</strong> ${escapeHtml(ph('Ringkasan Singkat'))}</p></blockquote>`,
    '<p style="text-align:justify"><strong>I. LATAR BELAKANG</strong></p>',
    `<p style="text-align:justify">${escapeHtml(ph('Latar Belakang'))}</p>`,
    '<p style="text-align:justify"><strong>II. TUJUAN DAN SASARAN</strong></p>',
    `<p style="text-align:justify">A. ${escapeHtml(ph('Tujuan Utama'))}</p>`,
    `<p style="text-align:justify">B. ${escapeHtml(ph('Sasaran / Target'))}</p>`,
    '<p style="text-align:justify"><strong>III. RUANG LINGKUP</strong></p>',
    `<p style="text-align:justify">${escapeHtml(ph('Ruang Lingkup'))}</p>`,
    '<p style="text-align:justify"><strong>IV. RINCIAN ANGGARAN</strong></p>',
    '<table><thead><tr><th>No</th><th>Uraian</th><th>Volume</th><th>Satuan</th><th>Harga Satuan</th><th>Jumlah</th></tr></thead><tbody>',
    `<tr><td>1</td><td>${escapeHtml(ph('Item Biaya 1'))}</td><td>—</td><td>—</td><td>Rp ${escapeHtml(ph('Harga Satuan 1'))}</td><td>Rp ${escapeHtml(ph('Jumlah 1'))}</td></tr>`,
    `<tr><td>2</td><td>${escapeHtml(ph('Item Biaya 2'))}</td><td>—</td><td>—</td><td>Rp ${escapeHtml(ph('Harga Satuan 2'))}</td><td>Rp ${escapeHtml(ph('Jumlah 2'))}</td></tr>`,
    `<tr><td>3</td><td>${escapeHtml(ph('Item Biaya 3'))}</td><td>—</td><td>—</td><td>Rp ${escapeHtml(ph('Harga Satuan 3'))}</td><td>Rp ${escapeHtml(ph('Jumlah 3'))}</td></tr>`,
    `</tbody><tfoot><tr><td colspan="5">Total</td><td>Rp ${escapeHtml(ph('Total Anggaran'))}</td></tr></tfoot></table>`,
    `<p style="text-align:justify"><strong>Terbilang:</strong> ${escapeHtml(ph('Terbilang'))}</p>`,
    '<p style="text-align:justify"><strong>V. JADWAL PELAKSANAAN</strong></p>',
    '<table><thead><tr><th>Tahap</th><th>Kegiatan</th><th>Mulai</th><th>Selesai</th></tr></thead><tbody>',
    `<tr><td>1</td><td>${escapeHtml(ph('Tahap 1'))}</td><td>${escapeHtml(ph('Tanggal Mulai'))}</td><td>${escapeHtml(ph('Tanggal Selesai'))}</td></tr>`,
    `<tr><td>2</td><td>${escapeHtml(ph('Tahap 2'))}</td><td>—</td><td>—</td></tr>`,
    '</tbody></table>',
    '<p style="text-align:justify"><strong>VI. PENUTUP</strong></p>',
    `<p style="text-align:justify">${escapeHtml(ph('Penutup'))}</p>`,
    '<p style="text-align:justify">Demikian proposal ini disampaikan. Atas perhatian dan persetujuan Bapak/Ibu, kami ucapkan terima kasih.</p>',
    // Blok tanda tangan 3 pihak: Pemohon | Ketua (baris 1) + Mengetahui/Menyetujui (baris 2).
    '<table class="signature"><tbody><tr>',
    `<td style="width:50%;vertical-align:top">${signatureColumn({ label: 'Pemohon,', role: 'Jabatan Pemohon', nameLabel: 'Nama Lengkap Pemohon', idLabel: 'NIP/NIK Pemohon' })}</td>`,
    `<td style="width:50%;vertical-align:top">${signatureColumn({ label: 'Ketua,', role: 'Jabatan Ketua', nameLabel: 'Nama Lengkap Ketua', idLabel: 'NIP/NIK Ketua' })}</td>`,
    '</tr><tr>',
    `<td colspan="2" style="vertical-align:top">${signatureColumn({ label: 'Mengetahui / Menyetujui,', role: 'Jabatan Pemimpin', nameLabel: 'Nama Lengkap Pemimpin', idLabel: 'NIP/NIK Pemimpin', stamp: true })}</td>`,
    '</tr></tbody></table>',
  ].join('\n');

  return { doc_type: 'docx', title, subtitle, design: { style: 'formal-minimalis', accent: '#063737' }, docx: { html } };
}

export function buildPptxDraft({ title, subtitle }) {
  const slides = [
    slide({
      id: 'slide-1',
      layout: 'cover',
      transition: 'fade',
      animation: 'rise-up',
      title: escapeHtml(title),
      content: `<p>${escapeHtml(subtitle)}</p>`,
      dark: true,
    }),
    slide({
      id: 'slide-2',
      layout: 'content',
      transition: 'slide-left',
      animation: 'rise-up',
      title: 'Latar Belakang',
      content: `<ul><li>${escapeHtml(ph('Latar Belakang'))}</li><li>${escapeHtml(ph('Masalah Utama'))}</li><li>${escapeHtml(ph('Peluang'))}</li></ul>`,
    }),
    slide({
      id: 'slide-3',
      layout: 'cards',
      transition: 'slide-left',
      animation: 'pop',
      title: 'Poin Utama',
      content: `<ul><li>${escapeHtml(ph('Poin 1'))}</li><li>${escapeHtml(ph('Poin 2'))}</li><li>${escapeHtml(ph('Poin 3'))}</li></ul>`,
    }),
    slide({
      id: 'slide-4',
      layout: 'kpi',
      transition: 'zoom',
      animation: 'pop',
      title: 'Target dan Indikator',
      content: `<ul><li>${escapeHtml(ph('Target 1'))} — ${escapeHtml(ph('Indikator 1'))}</li><li>${escapeHtml(ph('Target 2'))} — ${escapeHtml(ph('Indikator 2'))}</li></ul>`,
    }),
    slide({
      id: 'slide-5',
      layout: 'timeline',
      transition: 'slide-up',
      animation: 'slide-in',
      title: 'Rencana Langkah',
      content: `<ol><li>${escapeHtml(ph('Langkah 1'))}</li><li>${escapeHtml(ph('Langkah 2'))}</li><li>${escapeHtml(ph('Langkah 3'))}</li><li>${escapeHtml(ph('Langkah 4'))}</li></ol>`,
    }),
    {
      ...slide({
        id: 'slide-6',
        layout: 'closing',
        transition: 'fade',
        animation: 'fade-in',
        title: 'Terima Kasih',
        content: `<p>${escapeHtml(ph('Nama Kontak'))} · ${escapeHtml(ph('Email / Telepon'))}</p>`,
        dark: true,
      }),
    },
  ];

  return { doc_type: 'pptx', title, subtitle, design: { style: 'modern-ringkas', accent: '#A25524' }, pptx: { slides } };
}

const BANNER_STYLE = { bold: true, fontSize: 16, color: '#ffffff', bgColor: '#063737', align: 'left' };
const SUBTITLE_STYLE = { italic: true, fontSize: 11, color: '#ffffff', bgColor: '#063737', align: 'left' };
const HEAD_STYLE = { bold: true, fontSize: 12, color: '#ffffff', bgColor: '#063737', align: 'left' };
const LABEL_STYLE = { bold: true, bgColor: '#F7F5F2', align: 'left' };
const TOTAL_STYLE = { bold: true, bgColor: '#F7F5F2' };

const sheetCell = (value, style) => ({ value: String(value ?? ''), ...(style ? { style } : {}) });

export function buildXlsxDraft({ title, subtitle }) {
  const summaryRows = [
    [sheetCell(title, BANNER_STYLE)],
    [sheetCell(subtitle, SUBTITLE_STYLE)],
    [],
    [sheetCell('Bagian', HEAD_STYLE), sheetCell('Keterangan', HEAD_STYLE)],
    [sheetCell('Nama Proyek', LABEL_STYLE), sheetCell(ph('Nama Proyek'))],
    [sheetCell('Pemilik / Klien', LABEL_STYLE), sheetCell(ph('Nama Klien'))],
    [sheetCell('Periode', LABEL_STYLE), sheetCell(ph('Periode'))],
    [sheetCell('Catatan', LABEL_STYLE), sheetCell(ph('Catatan'))],
  ];

  const detailRows = [
    [sheetCell(title, BANNER_STYLE)],
    [sheetCell(`${subtitle} · Rincian`, SUBTITLE_STYLE)],
    [],
    ['No', 'Uraian', 'Volume', 'Satuan', 'Harga Satuan', 'Jumlah', 'Status'].map((label) => sheetCell(label, HEAD_STYLE)),
    [sheetCell('1'), sheetCell(ph('Item 1')), sheetCell(ph('Volume 1')), sheetCell(ph('Satuan 1')), sheetCell(ph('Harga Satuan 1')), sheetCell('=C5*E5'), sheetCell('Belum')],
    [sheetCell('2'), sheetCell(ph('Item 2')), sheetCell(ph('Volume 2')), sheetCell(ph('Satuan 2')), sheetCell(ph('Harga Satuan 2')), sheetCell('=C6*E6'), sheetCell('Belum')],
    [sheetCell('3'), sheetCell(ph('Item 3')), sheetCell(ph('Volume 3')), sheetCell(ph('Satuan 3')), sheetCell(ph('Harga Satuan 3')), sheetCell('=C7*E7'), sheetCell('Belum')],
    [sheetCell(''), sheetCell('Total', TOTAL_STYLE), sheetCell('', TOTAL_STYLE), sheetCell('', TOTAL_STYLE), sheetCell('', TOTAL_STYLE), sheetCell('=SUM(F5:F7)', TOTAL_STYLE), sheetCell('', TOTAL_STYLE)],
  ];

  return {
    doc_type: 'xlsx',
    title,
    subtitle,
    design: { style: 'formal-minimalis', accent: '#063737' },
    xlsx: {
      sheets: [
        { id: 'sheet-1', name: 'Ringkasan', rows: summaryRows, merges: ['A1:B1', 'A2:B2'] },
        { id: 'sheet-2', name: 'Rincian', rows: detailRows, merges: ['A1:G1', 'A2:G2'] },
      ],
    },
  };
}

/**
 * Dispatcher draf generik sesuai format.
 * @param {{docType?: string, title?: string|null, topic?: string|null}} options
 */
export function buildAgentDraft({ docType = 'docx', title = null, topic = null } = {}) {
  const type = ['docx', 'pptx', 'xlsx'].includes(docType) ? docType : 'docx';
  const finalTitle = String(title || '').trim() || DEFAULT_TITLE[type];
  const subtitle = String(topic || '').trim() || ph('Nama Kegiatan / Proyek');
  if (type === 'pptx') return buildPptxDraft({ title: finalTitle, subtitle });
  if (type === 'xlsx') return buildXlsxDraft({ title: finalTitle, subtitle });
  return buildDocxDraft({ title: finalTitle, subtitle });
}

