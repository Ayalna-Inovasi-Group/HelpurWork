import { clampText } from './text.js';
import {
  documentPlaceholderLabels,
  escapeHtml,
  normalizeDocumentPayload,
} from './documentFormats.js';
import { buildWizardContext, formatTanggalIndo } from './questionnaire.js';

/**
 * Generator Dokumen Final 100% Lengkap.
 *
 * Dipakai setelah user menjawab 6 pertanyaan dinamis (dipetakan ke paket 10 slot
 * data oleh `formatFlow.legacyAnswersFromPlan`). Semua data (kop, tanggal,
 * penerima, rincian, angka, penanda tangan) sudah lengkap sehingga dokumen
 * yang dihasilkan TIDAK boleh memuat `[ISI_MANUAL: ...]` maupun bagian kosong.
 * Modul ini murni (tanpa dependensi DB/LLM) sehingga bisa dipakai route chat
 * (mode live & simulasi) sekaligus diuji mandiri.
 */

/* ------------------------------------------------------------------ *
 * Utilitas angka, uang, dan tanggal
 * ------------------------------------------------------------------ */

export function rupiah(value) {
  const num = Math.round(Number(value) || 0);
  return `Rp ${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(num)}`;
}

export function parseNumberLoose(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  let text = String(raw ?? '').trim();
  if (!text) return null;
  text = text.replace(/rp\.?/gi, '').replace(/\s/g, '');
  if (!/^-?[\d.,]+$/.test(text)) return null;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(text)) text = text.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d+,\d+$/.test(text)) text = text.replace(',', '.');
  else text = text.replace(/,/g, '');
  const num = Number(text);
  return Number.isFinite(num) ? num : null;
}

const ANGKA = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];

function terbilangValue(n) {
  if (n < 12) return ANGKA[n];
  if (n < 20) return `${terbilangValue(n - 10)} belas`;
  if (n < 100) return `${terbilangValue(Math.floor(n / 10))} puluh ${terbilangValue(n % 10)}`.trim();
  if (n < 200) return `seratus ${terbilangValue(n - 100)}`.trim();
  if (n < 1000) return `${terbilangValue(Math.floor(n / 100))} ratus ${terbilangValue(n % 100)}`.trim();
  if (n < 2000) return `seribu ${terbilangValue(n - 1000)}`.trim();
  if (n < 1_000_000) return `${terbilangValue(Math.floor(n / 1000))} ribu ${terbilangValue(n % 1000)}`.trim();
  if (n < 1_000_000_000) return `${terbilangValue(Math.floor(n / 1_000_000))} juta ${terbilangValue(n % 1_000_000)}`.trim();
  if (n < 1_000_000_000_000) return `${terbilangValue(Math.floor(n / 1_000_000_000))} miliar ${terbilangValue(n % 1_000_000_000)}`.trim();
  return `${terbilangValue(Math.floor(n / 1_000_000_000_000))} triliun ${terbilangValue(n % 1_000_000_000_000)}`.trim();
}

/** `1500000` → `satu juta lima ratus ribu rupiah`. */
export function terbilang(value) {
  const num = Math.floor(Math.abs(Number(value) || 0));
  if (!num) return 'nol rupiah';
  return `${terbilangValue(num).replace(/\s+/g, ' ').trim()} rupiah`;
}

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export function romanOf(n) {
  return ROMAN[n] || String(n);
}

export function addDays(iso, days) {
  const match = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return iso;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  date.setDate(date.getDate() + Number(days || 0));
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** `2026-12-26` → `26 Des 2026` (ringkas untuk tabel & slide). */
export function formatTanggalSingkat(iso) {
  const match = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return String(iso || '');
  const month = SHORT_MONTHS[Number(match[2]) - 1] || '';
  return `${Number(match[3])} ${month} ${match[1]}`;
}

const capitalize = (value) => {
  const text = String(value || '').trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
};

/* ------------------------------------------------------------------ *
 * Parsing rincian user → item anggaran + poin naratif
 * ------------------------------------------------------------------ */

const BULLET_RE = /^\s*(?:[-*•·]|\d{1,2}[.)]|[a-z][.)])\s+/i;

/** Label yang menandai TOTAL/BASIS perhitungan (bukan item biaya). */
const TOTAL_LABEL_RE = /^(?:total|jumlah|grand\s*total|subtotal|nilai|pagu|anggaran|basis|pendapatan|omzet|revenue|income|nilai\s+(?:kontrak|proyek|anggaran))\b/i;

const COMPONENT_PART_RE = /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s/&()-]{1,39}$/;

function splitComponentLine(line) {
  if (/\d|@|https?:/i.test(line)) return null;
  const parts = line
    .split(/\s*(?:,|;|\||·)\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length < 2) return null;
  if (!parts.every((part) => COMPONENT_PART_RE.test(part))) return null;
  return parts.map((part) => capitalize(part));
}

/**
 * Pecah teks rincian bebas menjadi:
 *  - `items`      → item ber-nominal (qty × harga atau "Label: Rp 1.000.000")
 *  - `totals`     → nominal total/basis yang ditulis user ("Total pendapatan: 107.000.000.000")
 *  - `components` → daftar komponen/kolom tanpa nominal ("Pendapatan, Pengeluaran, Utang, Aset, Pajak")
 *  - `points`     → poin naratif bebas
 */
export function parseRincian(text) {
  const items = [];
  const points = [];
  const totals = [];
  const components = [];
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((line) => line.replace(BULLET_RE, '').trim())
    .filter(Boolean);

  for (const line of lines) {
    const qtyMatch = line.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s*([A-Za-z]+)?\s*(?:x|×|@|\*)\s*(?:rp\.?\s*)?([\d.,]+)\s*$/i);
    if (qtyMatch) {
      const qty = parseNumberLoose(qtyMatch[2]);
      const price = parseNumberLoose(qtyMatch[4]);
      if (qty && price && qty > 0 && price > 0) {
        items.push({
          name: capitalize(qtyMatch[1].replace(/[\s,:;-]+$/, '')),
          qty,
          unit: qtyMatch[3] ? qtyMatch[3].toLowerCase() : 'unit',
          price,
        });
        continue;
      }
    }
    // "Label: 107.000.000.000" / "Total pendapatan = Rp 107.000.000.000" (tanda "Rp" opsional)
    const labelMatch = line.match(/^(.+?)\s*[:=]\s*(?:rp\.?\s*)?([\d.,]+)\s*(?:rupiah)?$/i);
    if (labelMatch) {
      const price = parseNumberLoose(labelMatch[2]);
      const looksMoney = /rp\.?/i.test(line) || /\d[.,]\d{3}/.test(labelMatch[2]) || (price != null && price >= 1000);
      if (price && price > 0 && looksMoney) {
        const label = capitalize(labelMatch[1].replace(/[\s,:;-]+$/, ''));
        if (TOTAL_LABEL_RE.test(label)) totals.push({ label, amount: Math.round(price) });
        else items.push({ name: label, qty: 1, unit: 'paket', price });
        continue;
      }
    }
    const amountMatch = line.match(/^(.+?)\s+(?:rp\.?\s*)([\d.,]+)\s*$/i);
    if (amountMatch) {
      const price = parseNumberLoose(amountMatch[2]);
      if (price && price > 0) {
        items.push({ name: capitalize(amountMatch[1].replace(/[\s,:;-]+$/, '')), qty: 1, unit: 'paket', price });
        continue;
      }
    }
    const componentParts = splitComponentLine(line);
    if (componentParts) {
      components.push(...componentParts);
      continue;
    }
    points.push(capitalize(line));
  }
  return { items, points, totals, components };
}

/* ------------------------------------------------------------------ *
 * Nominal & komponen dari jawaban user (basis perhitungan utama)
 * ------------------------------------------------------------------ */

/** Bobot turunan untuk daftar komponen laporan (mis. Pendapatan/Utang/Aset/Pajak). */
const COMPONENT_WEIGHT_RULES = [
  { re: /\b(pendapatan|pemasukan|penjualan|omzet|revenue|income)\b/i, weight: 1, anchor: true },
  { re: /\b(pengeluaran|beban|biaya|belanja|expense|cost)\b/i, weight: 0.62 },
  { re: /\b(aset|aktiva|asset|harta|kekayaan)\b/i, weight: 0.55 },
  { re: /\b(modal|ekuitas|equity)\b/i, weight: 0.37 },
  { re: /\b(laba|profit|surplus)\b/i, weight: 0.24 },
  { re: /\b(utang|hutang|kewajiban|liabilitas|liability|pinjaman)\b/i, weight: 0.18 },
  { re: /\b(kas|cash|piutang|receivable)\b/i, weight: 0.14 },
  { re: /\b(pajak|tax|pph|ppn)\b/i, weight: 0.11 },
];
const COMPONENT_FALLBACK_WEIGHTS = [0.1, 0.08, 0.06, 0.05, 0.04, 0.03, 0.02, 0.02, 0.02, 0.02];

/** Ubah daftar komponen + basis total menjadi item anggaran yang konsisten. */
function componentItems(components, basisTotal) {
  return components.map((name, index) => {
    const rule = COMPONENT_WEIGHT_RULES.find((item) => item.re.test(name));
    const weight = rule ? rule.weight : (COMPONENT_FALLBACK_WEIGHTS[index % COMPONENT_FALLBACK_WEIGHTS.length] || 0.05);
    return {
      name,
      qty: 1,
      unit: 'periode',
      price: Math.max(1, Math.round(basisTotal * weight)),
      anchor: Boolean(rule?.anchor),
    };
  });
}

/** Skalakan item agar totalnya persis sama dengan nominal yang ditulis user. */
function scaleItemsToTotal(items, target) {
  const sum = items.reduce((acc, item) => acc + Math.round(item.qty * item.price), 0);
  if (!sum || !target || sum === target) return items;
  const factor = target / sum;
  const scaled = items.map((item) => ({ ...item, price: Math.max(1, Math.round(item.price * factor)) }));
  const check = scaled.reduce((acc, item) => acc + Math.round(item.qty * item.price), 0);
  const diff = target - check;
  if (diff !== 0 && scaled.length) {
    const last = scaled[scaled.length - 1];
    const adjusted = Math.round(last.price + diff / (Number(last.qty) || 1));
    if (adjusted > 0) scaled[scaled.length - 1] = { ...last, price: adjusted };
  }
  return scaled;
}


/** Bank item estimasi realistis per jenis dokumen (dipakai mode "estimasi"). */
const ESTIMASI_BANK = {
  proposal: [
    { name: 'Konsumsi peserta dan narasumber', qty: 50, unit: 'porsi', price: 35_000 },
    { name: 'Honor narasumber', qty: 2, unit: 'orang', price: 750_000 },
    { name: 'Sewa venue dan perlengkapan', qty: 1, unit: 'paket', price: 2_500_000 },
    { name: 'Publikasi dan dokumentasi kegiatan', qty: 1, unit: 'paket', price: 1_250_000 },
    { name: 'ATK dan materi cetak peserta', qty: 50, unit: 'paket', price: 25_000 },
    { name: 'Transportasi tim pelaksana', qty: 5, unit: 'hari', price: 200_000 },
    { name: 'Moderator dan pembawa acara', qty: 2, unit: 'orang', price: 300_000 },
  ],
  laporan: [
    { name: 'Gaji dan tunjangan tim pelaksana', qty: 3, unit: 'orang', price: 4_500_000 },
    { name: 'Sewa kantor dan utilitas', qty: 1, unit: 'bulan', price: 3_200_000 },
    { name: 'Operasional kendaraan', qty: 1, unit: 'bulan', price: 1_800_000 },
    { name: 'Pemasaran dan iklan digital', qty: 1, unit: 'paket', price: 2_400_000 },
    { name: 'Perangkat dan lisensi perangkat lunak', qty: 1, unit: 'paket', price: 1_750_000 },
    { name: 'Pelatihan dan pengembangan staf', qty: 4, unit: 'orang', price: 650_000 },
  ],
  presentasi: [
    { name: 'Produksi materi presentasi dan video', qty: 1, unit: 'paket', price: 3_500_000 },
    { name: 'Lisensi aset visual dan fotografi', qty: 1, unit: 'paket', price: 1_200_000 },
    { name: 'Sewa perangkat presentasi', qty: 1, unit: 'paket', price: 1_800_000 },
    { name: 'Honor desainer dan copywriter', qty: 2, unit: 'orang', price: 900_000 },
  ],
  legal: [
    { name: 'Penyusunan dan reviu dokumen hukum', qty: 1, unit: 'paket', price: 3_000_000 },
    { name: 'Bea materai dan legalisasi', qty: 4, unit: 'dokumen', price: 25_000 },
    { name: 'Administrasi dan penggandaan', qty: 1, unit: 'paket', price: 350_000 },
  ],
  surat: [
    { name: 'Penggandaan dan distribusi surat', qty: 1, unit: 'paket', price: 300_000 },
    { name: 'Materai dan administrasi korespondensi', qty: 4, unit: 'dokumen', price: 25_000 },
  ],
  lainnya: [
    { name: 'Operasional utama kegiatan', qty: 1, unit: 'paket', price: 4_500_000 },
    { name: 'Materi, cetak, dan perlengkapan', qty: 1, unit: 'paket', price: 1_250_000 },
    { name: 'Dokumentasi dan publikasi', qty: 1, unit: 'paket', price: 900_000 },
    { name: 'Cadangan operasional (5%)', qty: 1, unit: 'paket', price: 350_000 },
  ],
};


const ITEM_COUNT = { ringkas: 3, standar: 5, komprehensif: 7 };
const SCHEDULE_COUNT = { ringkas: 3, standar: 4, komprehensif: 6 };

function estimatedItems(ctx, count) {
  const pool = ESTIMASI_BANK[ctx.jenis] || ESTIMASI_BANK.lainnya;
  const items = [];
  for (let i = 0; i < count; i += 1) {
    const base = pool[i % pool.length];
    const round = Math.floor(i / pool.length);
    items.push({ ...base, name: round > 0 ? `${base.name} (tahap ${round + 1})` : base.name });
  }
  return items;
}

function defaultPoints(ctx) {
  const subject = ctx.tema || ctx.judul;
  const base = [
    `Kebutuhan ${subject} diselesaikan secara terukur dan terdokumentasi.`,
    `Alur kerja ${ctx.instansi.nama} menjadi lebih efisien dan mudah diaudit.`,
    `Progres dilaporkan berkala kepada ${ctx.penerima.tujuan}.`,
    `Kualitas hasil akhir dijaga sesuai standar mutu internal organisasi.`,
    `Dampak kegiatan dievaluasi memakai indikator yang jelas dan terukur.`,
    `Risiko utama dimitigasi lewat rencana cadangan yang sudah disiapkan.`,
  ];
  const count = ctx.panjang === 'ringkas' ? 3 : (ctx.panjang === 'standar' ? 4 : 6);
  return base.slice(0, count);
}

function defaultSchedule(ctx) {
  const steps = [
    { kegiatan: 'Koordinasi awal & penetapan ruang lingkup', durasi: 3 },
    { kegiatan: 'Penyusunan rencana kerja rinci & pembagian tugas', durasi: 4 },
    { kegiatan: 'Pelaksanaan utama sesuai ruang lingkup', durasi: 10 },
    { kegiatan: 'Evaluasi hasil & penyusunan laporan', durasi: 3 },
    { kegiatan: 'Presentasi hasil kepada pemberi tugas', durasi: 2 },
    { kegiatan: 'Serah terima dokumen & penutupan', durasi: 2 },
  ];
  const count = SCHEDULE_COUNT[ctx.panjang] || 4;
  const statuses = ['Selesai', 'Selesai', 'Proses', 'Belum', 'Belum', 'Belum'];
  let cursor = 0;
  return steps.slice(0, count).map((step, index) => {
    const mulai = addDays(ctx.waktu.tanggalIso, cursor);
    cursor += step.durasi;
    const selesai = addDays(ctx.waktu.tanggalIso, cursor);
    return {
      tahap: `Tahap ${index + 1}`,
      kegiatan: step.kegiatan,
      mulai,
      selesai,
      status: statuses[index] || 'Belum',
    };
  });
}

/**
 * Rencana isi dokumen final: item anggaran, total, poin naratif, jadwal.
 * Mode "narasi" → tanpa angka (kecuali file XLSX yang selalu butuh angka).
 *
 * Nominal yang ditulis user (mis. "Total pendapatan: 107.000.000.000") SELALU
 * dipakai sebagai basis perhitungan utama — tidak pernah diganti angka dummy.
 */
export function buildPlan(ctx) {
  const parsed = parseRincian(ctx.data.rincian);
  const needNumbers = ctx.data.mode !== 'narasi' || ctx.docType === 'xlsx';
  const count = ITEM_COUNT[ctx.panjang] || 5;

  // Basis total = nominal terbesar yang dilabeli total/pendapatan oleh user.
  const basisEntry = parsed.totals.length
    ? parsed.totals.reduce((best, item) => (item.amount > (best?.amount || 0) ? item : best), null)
    : null;
  const basisTotal = basisEntry?.amount || null;
  const anchorLabel = basisEntry?.label || null;

  let items = [];
  let source = ctx.data.mode;
  let anchorIndex = -1;

  if (needNumbers) {
    if (ctx.data.mode === 'isi' && parsed.items.length) {
      items = basisTotal ? scaleItemsToTotal(parsed.items, basisTotal) : parsed.items;
      source = 'isi';
    } else if (ctx.data.mode === 'isi' && parsed.components.length >= 2 && basisTotal) {
      items = componentItems(parsed.components, basisTotal);
      anchorIndex = Math.max(0, items.findIndex((item) => item.anchor));
      items[anchorIndex] = { ...items[anchorIndex], price: basisTotal };
      source = 'isi-komponen';
    } else {
      items = estimatedItems(ctx, count);
      source = ctx.data.mode === 'isi' ? 'estimasi-pelengkap' : 'estimasi';
      if (basisTotal) {
        items = scaleItemsToTotal(items, basisTotal);
        source = `${source}-basis`;
      }
    }
  }
  const rows = items.map((item, index) => ({
    no: index + 1,
    ...item,
    total: Math.round(item.qty * item.price),
    status: index < Math.ceil(items.length * 0.5) ? 'Selesai' : (index < items.length - 1 ? 'Proses' : 'Belum'),
  }));
  const rowsSum = rows.reduce((sum, row) => sum + row.total, 0);
  // Mode komponen: total = nominal user (anchor), bukan penjumlahan komponen.
  const anchorMode = anchorIndex >= 0 && Boolean(basisTotal);
  const total = anchorMode ? basisTotal : rowsSum;
  const points = parsed.points.length ? parsed.points : defaultPoints(ctx);
  const schedule = defaultSchedule(ctx);

  return {
    rows,
    total,
    rowsSum,
    basisTotal,
    anchorLabel,
    anchorRowNo: anchorMode ? rows[anchorIndex].no : null,
    points,
    schedule,
    hasNumbers: rows.length > 0 && total > 0,
    source,
  };
}


/* ------------------------------------------------------------------ *
 * DOCX — naskah resmi Indonesia (kop, metadata, bab, tabel, tanda tangan)
 * ------------------------------------------------------------------ */

const esc = (value) => escapeHtml(value ?? '');
const P_JUST = '<p style="text-align:justify">';
const LIST = (items) => `<ul>${items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>`;
const NUM_LIST = (items) => `<ol>${items.map((item) => `<li>${esc(item)}</li>`).join('')}</ol>`;

function budgetTable(plan) {
  const rows = plan.rows.map((row) => [
    `<tr><td style="text-align:center">${row.no}</td>`,
    `<td>${esc(row.name)}</td>`,
    `<td style="text-align:center">${row.qty}</td>`,
    `<td style="text-align:center">${esc(row.unit)}</td>`,
    `<td style="text-align:right">${rupiah(row.price)}</td>`,
    `<td style="text-align:right">${rupiah(row.total)}</td></tr>`,
  ].join('')).join('');
  return [
    '<table><thead><tr><th>No</th><th>Uraian</th><th>Volume</th><th>Satuan</th><th>Harga Satuan</th><th>Jumlah</th></tr></thead>',
    `<tbody>${rows}</tbody><tfoot><tr><td colspan="5">Total Anggaran</td><td>${rupiah(plan.total)}</td></tr></tfoot></table>`,
    `${P_JUST}<strong>Terbilang:</strong> ${esc(capitalize(terbilang(plan.total)))}.</p>`,
  ].join('');
}

function scheduleTable(schedule) {
  const rows = schedule.map((step) => [
    `<tr><td style="text-align:center">${esc(step.tahap)}</td>`,
    `<td>${esc(step.kegiatan)}</td>`,
    `<td style="text-align:center">${esc(formatTanggalSingkat(step.mulai))}</td>`,
    `<td style="text-align:center">${esc(formatTanggalSingkat(step.selesai))}</td>`,
    `<td style="text-align:center">${esc(step.status)}</td></tr>`,
  ].join('')).join('');
  return `<table><thead><tr><th>Tahap</th><th>Kegiatan</th><th>Mulai</th><th>Selesai</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function kopSurat(ctx) {
  return [
    '<table class="kop"><tbody><tr>',
    '<td style="width:16%;vertical-align:middle"><p style="text-align:center;color:#A25524;font-size:22px"><strong>◆</strong></p></td>',
    '<td style="width:84%;vertical-align:middle">',
    `<p style="text-align:center;font-size:19px"><strong>${esc(ctx.instansi.nama.toUpperCase())}</strong></p>`,
    ctx.instansi.alamat ? `<p style="text-align:center;font-size:12px">${esc(ctx.instansi.alamat)}</p>` : '',
    ctx.instansi.kontak ? `<p style="text-align:center;font-size:11px">${esc(ctx.instansi.kontak)}</p>` : '',
    '</td></tr></tbody></table>',
    '<hr class="kop-rule">',
  ].join('');
}

function metadataBlock(ctx) {
  const lampiran = ctx.panjang === 'ringkas' ? '1 (satu) berkas' : `${ctx.panjang === 'komprehensif' ? 3 : 2} (dua) berkas`;
  return [
    '<table class="no-border"><tbody><tr>',
    `<td style="width:58%;vertical-align:top;text-align:left"><p>Nomor&nbsp;&nbsp;&nbsp;: ${esc(ctx.waktu.nomor)}</p><p>Lampiran: ${esc(lampiran)}</p><p>Perihal&nbsp;&nbsp;: ${esc(ctx.judul)}</p></td>`,
    `<td style="width:42%;vertical-align:top;text-align:right"><p>${esc(ctx.waktu.kota)}, ${esc(ctx.waktu.tanggalLabel)}</p></td>`,
    '</tr></tbody></table>',
    `<p>Kepada Yth.<br><strong>${esc(ctx.penerima.tujuan)}</strong><br>di – ${esc(ctx.penerima.lokasi)}</p>`,
    '<p>Dengan hormat,</p>',
  ].join('');
}

function signatureBlock(ctx) {
  const parties = ctx.penandatangan.parties || [];
  if (ctx.penandatangan.mode === 'none' || !parties.length) {
    return `${P_JUST}Dokumen ini diterbitkan secara elektronik oleh <strong>${esc(ctx.instansi.nama)}</strong> di ${esc(ctx.waktu.kota)} pada ${esc(ctx.waktu.tanggalLabel)} dan sah digunakan tanpa tanda tangan basah.</p>`;
  }
  const column = (party, { withDate = false } = {}) => [
    ...(withDate ? [`<p style="text-align:center">${esc(ctx.waktu.kota)}, ${esc(ctx.waktu.tanggalLabel)}</p>`] : []),
    `<p style="text-align:center">${esc(party.label)}</p>`,
    `<p style="text-align:center">${esc(party.jabatan)}</p>`,
    '<p>&nbsp;</p>',
    party.stamp ? '<p class="stamp-box"><em>[Tanda Tangan &amp; Stempel]</em></p>' : '<p>&nbsp;</p>',
    `<p style="text-align:center"><u><strong>${esc(party.nama)}</strong></u></p>`,
    party.nip
      ? `<p style="text-align:center">NIP/NIK: ${esc(party.nip)}</p>`
      : `<p style="text-align:center">${esc(ctx.instansi.nama)}</p>`,
  ].join('');

  if (parties.length === 1) {
    return `<table class="signature"><tbody><tr><td style="width:50%;vertical-align:top"><p>&nbsp;</p></td><td style="width:50%;vertical-align:top">${column(parties[0], { withDate: true })}</td></tr></tbody></table>`;
  }
  if (parties.length === 2) {
    return `<table class="signature"><tbody><tr><td style="width:50%;vertical-align:top">${column(parties[0])}</td><td style="width:50%;vertical-align:top">${column(parties[1], { withDate: true })}</td></tr></tbody></table>`;
  }
  return [
    '<table class="signature"><tbody><tr>',
    `<td style="width:50%;vertical-align:top">${column(parties[0])}</td>`,
    `<td style="width:50%;vertical-align:top">${column(parties[1])}</td>`,
    '</tr><tr>',
    `<td colspan="2" style="vertical-align:top">${column(parties[2], { withDate: true })}</td>`,
    '</tr></tbody></table>',
  ].join('');
}


const SUB = (letter, title, blocks) => [
  `${P_JUST}<strong>${letter}. ${esc(title)}</strong></p>`,
  ...blocks,
].join('');

function docxSections(ctx, plan) {
  const { instansi, penerima, waktu, judul, tema } = ctx;
  const brief = ctx.panjang === 'ringkas';
  const deep = ctx.panjang === 'komprehensif';
  const sections = [];
  const add = (title, blocks) => sections.push({ title, blocks: blocks.filter(Boolean) });

  const latar = [
    `${P_JUST}Kebutuhan akan ${esc(tema)} menjadi salah satu prioritas ${esc(instansi.nama)} pada periode berjalan. Perkembangan yang cepat menuntut perencanaan yang rapi, terukur, dan dapat dipertanggungjawabkan kepada ${esc(penerima.tujuan)}.</p>`,
    brief ? '' : `${P_JUST}Melalui dokumen ${esc(judul)} ini, ${esc(instansi.nama)} memaparkan rancangan kerja secara menyeluruh mulai dari dasar pemikiran, ruang lingkup, tahapan pelaksanaan, hingga kebutuhan anggaran yang disusun secara realistis.</p>`,
    deep ? `${P_JUST}Penyusunan rancangan ini juga mempertimbangkan pembelajaran dari pelaksanaan sebelumnya, masukan pemangku kepentingan, serta ketersediaan sumber daya yang dimiliki organisasi.</p>` : '',
  ];

  const penutup = [
    `${P_JUST}Demikian ${esc(String(ctx.jenisLabel).toLowerCase())} ini disampaikan. Kami berharap dokumen ini dapat menjadi dasar persetujuan dan tindak lanjut bersama ${esc(penerima.tujuan)}.</p>`,
    brief ? '' : `${P_JUST}Atas perhatian, dukungan, dan kerja sama yang baik, kami sampaikan terima kasih.</p>`,
  ];

  if (ctx.jenis === 'surat') {
    add('MAKSUD DAN TUJUAN', [
      `${P_JUST}Sehubungan dengan ${esc(tema)}, kami menyampaikan ${esc(judul)} kepada ${esc(penerima.tujuan)}. Surat ini dibuat sebagai bentuk komunikasi resmi ${esc(instansi.nama)} yang sah dan dapat digunakan sebagaimana mestinya.</p>`,
      brief ? '' : `${P_JUST}Adapun maksud penyampaian surat ini adalah untuk memperoleh dukungan, persetujuan, serta penetapan jadwal tindak lanjut sesuai kewenangan ${esc(penerima.tujuan)}.</p>`,
    ]);
    add('ISI SURAT', [
      SUB('A', 'Pokok Permohonan', [
        `${P_JUST}${esc(instansi.nama)} mengajukan ${esc(judul)} dengan ruang lingkup sebagai berikut.</p>`,
        NUM_LIST(plan.points),
      ]),
      SUB('B', 'Ketentuan Pelaksanaan', [
        brief ? '' : `${P_JUST}Seluruh kegiatan dilaksanakan sesuai ketentuan yang berlaku di ${esc(instansi.nama)}, dengan koordinasi berkelanjutan bersama ${esc(penerima.tujuan)}.</p>`,
        LIST([
          `Pelaksanaan kegiatan dimulai setelah surat ini memperoleh persetujuan ${penerima.tujuan}.`,
          `Penanggung jawab kegiatan adalah ${ctx.penandatangan.parties[0]?.nama || instansi.nama}.`,
          'Perubahan ruang lingkup disepakati bersama secara tertulis.',
        ]),
      ]),
    ]);
    add('PENUTUP', penutup);
    return sections;
  }

  if (ctx.jenis === 'laporan') {
    add('PENDAHULUAN', [
      SUB('A', 'Dasar Pelaksanaan', latar),
      SUB('B', 'Ruang Lingkup Laporan', [
        `${P_JUST}Laporan ini memuat pelaksanaan ${esc(tema)}, realisasi penggunaan anggaran, capaian indikator, serta rekomendasi tindak lanjut untuk ${esc(penerima.tujuan)}.</p>`,
      ]),
    ]);
    add('PELAKSANAAN KEGIATAN', [
      `${P_JUST}Pelaksanaan kegiatan berjalan sesuai rencana kerja yang telah ditetapkan. Ringkasan capaian utama adalah sebagai berikut.</p>`,
      SUB('A', 'Capaian Utama', [LIST(plan.points)]),
      SUB('B', 'Jadwal Pelaksanaan', [scheduleTable(plan.schedule)]),
    ]);
    if (plan.hasNumbers) {
      add('REALISASI ANGGARAN', [
        `${P_JUST}Realisasi penggunaan anggaran ${esc(judul)} tercatat pada tabel berikut. Seluruh nominal sudah diverifikasi oleh bagian keuangan ${esc(instansi.nama)}.</p>`,
        budgetTable(plan),
      ]);
    }
    add('EVALUASI DAN TINDAK LANJUT', [
      `${P_JUST}Evaluasi dilakukan terhadap ketepatan waktu, kualitas hasil, dan efisiensi anggaran. Secara umum pelaksanaan berjalan baik dengan beberapa catatan perbaikan.</p>`,
      brief ? '' : NUM_LIST([
        'Ketepatan waktu pelaksanaan sesuai jadwal yang ditetapkan.',
        'Kualitas hasil memenuhi standar mutu internal organisasi.',
        'Efisiensi anggaran sesuai rencana, dengan sisa saldo dilaporkan transparan.',
        `Tindak lanjut berupa penyempurnaan koordinasi bersama ${penerima.tujuan}.`,
      ]),
      deep ? `${P_JUST}Rekomendasi jangka menengah diarahkan pada penguatan dokumentasi, digitalisasi pelaporan, dan penguatan kapasitas tim pelaksana agar periode berikutnya lebih efektif.</p>` : '',
    ]);
    add('PENUTUP', penutup);
    return sections;
  }


  if (ctx.jenis === 'legal') {
    const partiesTable = (ctx.penandatangan.parties.length ? ctx.penandatangan.parties : [{ nama: instansi.nama, jabatan: 'Pimpinan' }])
      .map((party, index) => `<tr><td style="text-align:center">Pihak ${romanOf(index + 1)}</td><td>${esc(party.nama)}</td><td>${esc(party.jabatan)}</td><td>${esc(instansi.nama)}</td></tr>`)
      .join('');
    add('PARA PIHAK', [
      `${P_JUST}Perjanjian kerja sama ini dibuat oleh dan antara pihak-pihak berikut, yang selanjutnya disebut Para Pihak:</p>`,
      `<table><thead><tr><th>Pihak</th><th>Nama</th><th>Jabatan</th><th>Instansi</th></tr></thead><tbody>${partiesTable}</tbody></table>`,
    ]);
    add('RUANG LINGKUP KERJA SAMA', [
      `${P_JUST}Para Pihak sepakat bekerja sama dalam ${esc(tema)} sebagaimana dituangkan pada dokumen ${esc(judul)}.</p>`,
      SUB('A', 'Lingkup Pekerjaan', [NUM_LIST(plan.points)]),
    ]);
    add('HAK DAN KEWAJIBAN PARA PIHAK', [
      SUB('A', 'Kewajiban', [NUM_LIST([
        'Melaksanakan lingkup pekerjaan sesuai standar mutu yang disepakati.',
        'Menjaga kerahasiaan informasi yang diperoleh selama kerja sama.',
        'Menyampaikan laporan progres secara berkala kepada pihak lain.',
      ])]),
      SUB('B', 'Hak', [NUM_LIST([
        'Memperoleh laporan progres dan hasil pekerjaan sesuai jadwal.',
        'Memberikan masukan perbaikan atas pelaksanaan pekerjaan.',
        'Mengakhiri kerja sama sesuai ketentuan pengakhiran yang disepakati.',
      ])]),
    ]);
    add('JANGKA WAKTU DAN PEMBIAYAAN', [
      `${P_JUST}Kerja sama berlaku sejak tanggal penandatanganan sampai seluruh kewajiban Para Pihak dinyatakan selesai, yaitu pada ${esc(formatTanggalIndo(plan.schedule.at(-1)?.selesai || waktu.tanggalIso, waktu.tanggalLabel))}.</p>`,
      plan.hasNumbers
        ? budgetTable(plan)
        : `${P_JUST}Seluruh pembiayaan bersumber dari anggaran resmi ${esc(instansi.nama)} dengan mekanisme pertanggungjawaban sesuai ketentuan yang berlaku.</p>`,
    ]);
    if (deep) {
      add('PENYELESAIAN PERSELISIHAN', [
        `${P_JUST}Setiap perselisihan diselesaikan terlebih dahulu secara musyawarah mufakat dalam tenggang waktu tiga puluh hari. Apabila tidak tercapai kesepakatan, Para Pihak menempuh jalur sesuai ketentuan hukum yang berlaku di Indonesia.</p>`,
      ]);
    }
    add('KETENTUAN PENUTUP', [
      `${P_JUST}Hal-hal yang belum diatur akan ditetapkan kemudian secara tertulis sebagai bagian tidak terpisahkan dari dokumen ini.</p>`,
      ...penutup,
    ]);
    return sections;
  }

  if (ctx.jenis === 'presentasi') {
    add('RINGKASAN EKSEKUTIF', [
      `<blockquote class="callout" style="background-color:#F7F5F2;border-left:4px solid #A25524;padding:10px 14px"><p><strong>Inti pesan:</strong> ${esc(judul)} disiapkan untuk ${esc(penerima.tujuan)} sebagai panduan paparan ${esc(tema)}.</p></blockquote>`,
      `${P_JUST}Materi ini disusun ringkas namun lengkap: menjelaskan kebutuhan, solusi yang ditawarkan ${esc(instansi.nama)}, rencana pelaksanaan, serta kebutuhan dukungan agar tujuan tercapai.</p>`,
    ]);
    add('LATAR BELAKANG DAN PELUANG', [
      `${P_JUST}${esc(tema)} membuka peluang perbaikan yang nyata bagi ${esc(instansi.nama)} maupun ${esc(penerima.tujuan)}. Pemaparan ini menunjukkan alasan utama mengapa langkah tersebut perlu segera dilaksanakan.</p>`,
      SUB('A', 'Poin Kunci', [LIST(plan.points)]),
    ]);
    add('RENCANA TINDAK LANJUT', [
      `${P_JUST}Implementasi disusun bertahap dengan penanggung jawab yang jelas dan indikator keberhasilan terukur.</p>`,
      scheduleTable(plan.schedule),
      plan.hasNumbers ? budgetTable(plan) : '',
    ]);
    if (deep) {
      add('INDIKATOR KEBERHASILAN', [
        NUM_LIST([
          'Seluruh keluaran utama selesai sesuai jadwal yang disepakati.',
          'Tingkat kepuasan pemangku kepentingan mencapai minimal 90%.',
          'Laporan hasil tersedia lengkap dan dapat diaudit.',
          'Rekomendasi perbaikan ditindaklanjuti pada siklus berikutnya.',
        ]),
      ]);
    }
    add('PENUTUP', penutup);
    return sections;
  }

  if (ctx.jenis === 'lainnya') {
    add('PENDAHULUAN', latar);
    add('ISI DAN RINCIAN', [
      `${P_JUST}Bagian ini memuat rincian pokok ${esc(judul)} yang disusun berdasarkan kebutuhan ${esc(penerima.tujuan)}.</p>`,
      LIST(plan.points),
      plan.hasNumbers ? budgetTable(plan) : '',
    ]);
    if (!brief) add('JADWAL PELAKSANAAN', [scheduleTable(plan.schedule)]);
    add('PENUTUP', penutup);
    return sections;
  }


  /* ---- default: PROPOSAL / PENGAJUAN DANA ---- */
  add('PENDAHULUAN', [
    SUB('A', 'Latar Belakang', latar),
    SUB('B', 'Tujuan Pengajuan', [NUM_LIST([
      `Menyampaikan rancangan ${tema} secara lengkap kepada ${penerima.tujuan}.`,
      'Memperoleh persetujuan pelaksanaan dan dukungan sumber daya yang diperlukan.',
      'Menjadi acuan pelaksanaan, pemantauan, dan evaluasi kegiatan.',
    ])]),
    brief ? '' : SUB('C', 'Sasaran yang Dituju', [LIST([
      `${penerima.tujuan} memperoleh gambaran utuh mengenai lingkup, jadwal, dan kebutuhan anggaran.`,
      `Tim pelaksana ${instansi.nama} memiliki panduan kerja yang jelas.`,
      'Seluruh keluaran dapat diukur dan dipertanggungjawabkan.',
    ])]),
  ]);
  add('RUANG LINGKUP', [
    `${P_JUST}Ruang lingkup ${esc(judul)} mencakup kegiatan utama berikut.</p>`,
    NUM_LIST(plan.points),
    brief ? '' : `${P_JUST}Kegiatan di luar daftar tersebut dapat ditambahkan melalui persetujuan tertulis dari ${esc(penerima.tujuan)}.</p>`,
  ]);
  add('RENCANA PELAKSANAAN', [
    `${P_JUST}Pelaksanaan disusun dalam tahapan berikut dengan rentang waktu yang dapat dipantau bersama.</p>`,
    scheduleTable(plan.schedule),
  ]);
  if (plan.hasNumbers) {
    add('RINCIAN ANGGARAN', [
      `${P_JUST}Kebutuhan anggaran ${esc(judul)} disusun berdasarkan harga satuan yang berlaku saat dokumen ini disusun.</p>`,
      budgetTable(plan),
      `${P_JUST}Seluruh pembiayaan dipertanggungjawabkan dengan bukti yang sah sesuai ketentuan ${esc(instansi.nama)}.</p>`,
    ]);
  }
  if (!brief) {
    add('INDIKATOR KEBERHASILAN', [
      `${P_JUST}Keberhasilan kegiatan diukur memakai indikator berikut.</p>`,
      NUM_LIST([
        'Keluaran utama selesai 100% sesuai lingkup yang disepakati.',
        'Pelaksanaan tidak melewati jadwal yang ditetapkan.',
        'Tingkat kepuasan pemangku kepentingan minimal 90%.',
        'Laporan hasil disampaikan paling lambat 7 hari setelah kegiatan berakhir.',
      ]),
    ]);
  }
  if (deep) {
    add('RISIKO DAN MITIGASI', [
      `${P_JUST}Beberapa risiko yang perlu diantisipasi beserta langkah mitigasinya adalah sebagai berikut.</p>`,
      '<table><thead><tr><th>Risiko</th><th>Dampak</th><th>Mitigasi</th></tr></thead><tbody>',
      '<tr><td>Perubahan jadwal mendadak</td><td>Keterlambatan keluaran</td><td>Penyesuaian jadwal &amp; penugasan tim cadangan</td></tr>',
      '<tr><td>Keterbatasan anggaran</td><td>Pengurangan lingkup</td><td>Prioritas kegiatan inti &amp; efisiensi biaya satuan</td></tr>',
      '<tr><td>Ketersediaan narasumber</td><td>Mutasi materi</td><td>Daftar narasumber pengganti yang sudah disiapkan</td></tr>',
      '</tbody></table>',
    ]);
  }
  add('PENUTUP', penutup);
  return sections;
}

/** Susun HTML DOCX final (kop → metadata → bab bernomor → tanda tangan). */
export function buildDocxHtml(ctx, plan) {
  const sections = docxSections(ctx, plan);
  const firstLine = plan.points[0] || ctx.tema;
  const html = [
    kopSurat(ctx),
    metadataBlock(ctx),
    `<blockquote class="callout" style="background-color:#F7F5F2;border-left:4px solid #A25524;padding:10px 14px"><p><strong>Ringkasan Eksekutif:</strong> ${esc(ctx.judul)} — ${esc(firstLine)}</p></blockquote>`,
    ...sections.map((section, index) => [
      `${P_JUST}<strong>${romanOf(index + 1)}. ${esc(section.title)}</strong></p>`,
      ...section.blocks,
    ].join('\n')),
    signatureBlock(ctx),
  ].join('\n');
  return html;
}


/* ------------------------------------------------------------------ *
 * PPTX — slide modern dengan variasi layout, transisi & animasi
 * ------------------------------------------------------------------ */

const slideLight = () => ({
  bgColor: '#f7f5f2',
  titleStyle: { fontFamily: 'Shippori Antique B1', fontSize: 28, color: '#063737', bold: true, align: 'left' },
  bodyStyle: { fontFamily: 'Lexend', fontSize: 16, color: '#063737', align: 'left' },
});

const slideDark = () => ({
  bgColor: '#063737',
  titleStyle: { fontFamily: 'Shippori Antique B1', fontSize: 40, color: '#F7F5F2', bold: true, align: 'left' },
  bodyStyle: { fontFamily: 'Lexend', fontSize: 18, color: '#E8C9CF', align: 'left' },
});

const bullets = (items) => `<ul>${items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>`;
const steps = (items) => `<ol>${items.map((item) => `<li>${esc(item)}</li>`).join('')}</ol>`;

function slideBudgetTable(plan) {
  const rows = plan.rows.map((row) => `<tr><td>${esc(row.name)}</td><td>${row.qty} ${esc(row.unit)}</td><td>${rupiah(row.total)}</td></tr>`).join('');
  return `<table><thead><tr><th>Uraian</th><th>Volume</th><th>Jumlah</th></tr></thead><tbody>${rows}<tr><td><strong>Total Anggaran</strong></td><td></td><td><strong>${rupiah(plan.total)}</strong></td></tr></tbody></table>`;
}

/** Semua slide dengan penanda `tier` (1=ringkas, 2=standar, 3=komprehensif). */
function pptxSlidePool(ctx, plan) {
  const { instansi, penerima, waktu, judul, tema } = ctx;
  const points = plan.points;
  const pool = [];
  const push = (tier, spec) => pool.push({ tier, ...spec });

  push(1, {
    layout: 'cover', transition: 'fade', animation: 'rise-up', dark: true,
    title: esc(judul),
    content: `<p>${esc(ctx.jenisLabel)}</p><p>${esc(instansi.nama)} · ${esc(waktu.kota)}, ${esc(waktu.tanggalLabel)}</p>`,
  });
  push(1, {
    layout: 'content', transition: 'slide-left', animation: 'rise-up',
    title: 'Ringkasan Eksekutif',
    content: bullets([
      `Topik: ${tema}`,
      `Disusun oleh ${instansi.nama} untuk ${penerima.tujuan}`,
      ...points.slice(0, 2),
    ]),
  });
  push(1, {
    layout: 'content', transition: 'slide-left', animation: 'rise-up',
    title: 'Ruang Lingkup',
    content: bullets(points.slice(0, 4)),
  });
  push(1, {
    layout: 'cards', transition: 'slide-left', animation: 'pop',
    title: 'Poin Utama',
    content: bullets(points.slice(0, 3)),
  });
  push(1, {
    layout: 'kpi', transition: 'zoom', animation: 'pop',
    title: 'Target dan Indikator',
    content: bullets([
      '100% — Keluaran selesai tepat waktu',
      '90% — Kepuasan pemangku kepentingan',
      '7 hari — Batas penyampaian laporan',
    ]),
  });
  push(2, {
    layout: 'split', transition: 'slide-left', animation: 'slide-in',
    title: 'Latar Belakang & Peluang',
    content: bullets([
      '90% — Kesiapan pelaksanaan',
      `Kebutuhan ${tema} meningkat dan menuntut penanganan terencana`,
      `Peluang perbaikan proses kerja di ${instansi.nama}`,
      `Dukungan ${penerima.tujuan} menjadi kunci percepatan`,
    ]),
  });
  push(2, {
    layout: 'timeline', transition: 'slide-up', animation: 'slide-in',
    title: 'Rencana Pelaksanaan',
    content: steps(plan.schedule.slice(0, 4).map((step) => `${step.tahap}: ${step.kegiatan}`)),
  });
  if (plan.hasNumbers) {
    push(2, {
      layout: 'content', transition: 'slide-left', animation: 'rise-up',
      title: 'Rincian Anggaran',
      content: slideBudgetTable(plan),
    });
  }


  push(2, {
    layout: 'cards', transition: 'slide-left', animation: 'pop',
    title: 'Manfaat & Dampak',
    content: bullets([
      'Proses kerja lebih cepat dan terukur',
      'Pelaporan lebih transparan dan mudah diaudit',
      'Kualitas keluaran lebih konsisten',
      'Kapasitas tim pelaksana meningkat',
    ]),
  });
  push(2, {
    layout: 'content', transition: 'slide-left', animation: 'rise-up',
    title: 'Kesimpulan',
    content: bullets([
      `${judul} siap dilaksanakan bersama ${penerima.tujuan}`,
      `Penanggung jawab: ${ctx.penandatangan.parties[0]?.nama || instansi.nama}`,
      `Tanggal acuan: ${waktu.kota}, ${waktu.tanggalLabel}`,
    ]),
  });
  push(3, {
    layout: 'content', transition: 'slide-left', animation: 'rise-up',
    title: 'Risiko & Mitigasi',
    content: '<table><thead><tr><th>Risiko</th><th>Mitigasi</th></tr></thead><tbody>'
      + '<tr><td>Perubahan jadwal</td><td>Penyesuaian jadwal &amp; tim cadangan</td></tr>'
      + '<tr><td>Keterbatasan anggaran</td><td>Prioritas kegiatan inti &amp; efisiensi</td></tr>'
      + '<tr><td>Ketersediaan narasumber</td><td>Daftar narasumber pengganti</td></tr>'
      + '</tbody></table>',
  });
  push(3, {
    layout: 'timeline', transition: 'slide-up', animation: 'slide-in',
    title: 'Roadmap Implementasi',
    content: steps(plan.schedule.map((step) => `${step.tahap} (${formatTanggalSingkat(step.mulai)})`)),
  });
  push(3, {
    layout: 'cards', transition: 'slide-left', animation: 'pop',
    title: 'Tim & Peran',
    content: bullets((ctx.penandatangan.parties.length ? ctx.penandatangan.parties : [{ nama: instansi.nama, jabatan: 'Pimpinan' }])
      .map((party) => `${party.nama} — ${party.jabatan}`)),
  });
  push(1, {
    layout: 'closing', transition: 'fade', animation: 'fade-in', dark: true,
    title: 'Terima Kasih',
    content: [instansi.nama, instansi.kontak, `${waktu.kota}, ${waktu.tanggalLabel}`]
      .filter(Boolean)
      .map((line) => `<p>${esc(line)}</p>`)
      .join(''),
  });
  return pool;
}

export function buildPptxSlides(ctx, plan) {
  const maxTier = ctx.panjang === 'ringkas' ? 1 : (ctx.panjang === 'standar' ? 2 : 3);
  const ordered = pptxSlidePool(ctx, plan).filter((slide) => slide.tier <= maxTier);
  // Closing selalu di akhir meski bertier 1.
  ordered.sort((a, b) => Number(a.layout === 'closing') - Number(b.layout === 'closing'));
  return ordered.map((slide, index) => ({
    id: `slide-${index + 1}`,
    layout: slide.layout,
    transition: slide.transition,
    animation: slide.animation,
    title: slide.title,
    content: slide.content,
    styles: slide.dark ? slideDark() : slideLight(),
  }));
}


/* ------------------------------------------------------------------ *
 * XLSX — banner judul, KPI berrumus hidup, border/zebra, Rupiah, badge
 * ------------------------------------------------------------------ */

const CELL = (value, style) => ({ value: String(value ?? ''), ...(style ? { style } : {}) });

const XS = {
  banner: { bold: true, fontSize: 16, color: '#ffffff', bgColor: '#063737', align: 'left' },
  sub: { italic: true, fontSize: 11, color: '#ffffff', bgColor: '#063737', align: 'left' },
  head: { bold: true, fontSize: 12, color: '#ffffff', bgColor: '#063737', align: 'center' },
  kpiLabel: { bold: true, fontSize: 10, color: '#4A5D5D', bgColor: '#F7F5F2', align: 'center' },
  kpiValue: { bold: true, fontSize: 13, color: '#A25524', bgColor: '#F7F5F2', align: 'right' },
  total: { bold: true, bgColor: '#F7F5F2' },
  note: { italic: true, fontSize: 10, color: '#4A5D5D' },
  center: { align: 'center' },
  right: { align: 'right' },
};

function xlsxBanner(ctx, lastCol, subtitle) {
  return {
    rows: [
      [CELL(ctx.judul, XS.banner)],
      [CELL(subtitle, XS.sub)],
      [],
    ],
    merges: [`A1:${lastCol}1`, `A2:${lastCol}2`],
  };
}

function buildRingkasanSheet(ctx, plan) {
  const anchorMode = Boolean(plan.anchorRowNo && plan.basisTotal);
  const totalLabel = plan.anchorLabel || 'Total Anggaran';
  const rows = [
    ...xlsxBanner(ctx, 'G', `${ctx.jenisLabel} · ${ctx.instansi.nama} · ${ctx.waktu.kota}, ${ctx.waktu.tanggalLabel}`).rows,
    ['No', 'Uraian', 'Volume', 'Satuan', 'Harga Satuan', 'Jumlah', 'Status'].map((head) => CELL(head, XS.head)),
  ];
  const firstRow = rows.length + 1; // baris Excel data pertama
  plan.rows.forEach((row) => {
    const excelRow = rows.length + 1;
    rows.push([
      CELL(String(row.no), XS.center),
      CELL(row.name),
      CELL(String(row.qty), XS.center),
      CELL(row.unit, XS.center),
      CELL(rupiah(row.price), XS.right),
      CELL(`=C${excelRow}*E${excelRow}`, XS.right),
      CELL(row.status, XS.center),
    ]);
  });
  const lastRow = rows.length;
  // Mode komponen: total menunjuk baris basis (mis. Pendapatan) agar angkanya
  // persis nominal yang ditulis user, bukan penjumlahan komponen.
  const anchorExcelRow = anchorMode ? 4 + plan.anchorRowNo : null;
  const totalFormula = anchorExcelRow ? `=F${anchorExcelRow}` : `=SUM(F${firstRow}:F${lastRow})`;
  rows.push([
    CELL(totalLabel, XS.total),
    CELL('', XS.total),
    CELL('', XS.total),
    CELL('', XS.total),
    CELL('', XS.total),
    CELL(totalFormula, XS.total),
    CELL('', XS.total),
  ]);
  rows.push([]);
  // Kartu KPI (rumus hidup) di kolom D–F agar total & rata-rata tampil Rupiah.
  const kpiLabels = [];
  kpiLabels[3] = CELL('BANYAK ITEM', XS.kpiLabel);
  kpiLabels[4] = CELL('RATA-RATA PER ITEM', XS.kpiLabel);
  kpiLabels[5] = CELL(String(totalLabel).toUpperCase(), XS.kpiLabel);
  rows.push(kpiLabels);
  const kpiValues = [];
  kpiValues[3] = CELL(`=COUNT(A${firstRow}:A${lastRow})`, XS.kpiValue);
  kpiValues[4] = CELL(`=AVERAGE(F${firstRow}:F${lastRow})`, XS.kpiValue);
  kpiValues[5] = CELL(totalFormula, XS.kpiValue);
  rows.push(kpiValues);
  rows.push([]);
  rows.push([CELL('Terbilang', XS.kpiLabel), CELL(capitalize(terbilang(plan.total)))]);
  if (anchorMode) {
    rows.push([CELL(`Basis perhitungan: ${totalLabel}`, XS.kpiLabel), CELL(rupiah(plan.total))]);
  }
  rows.push(...xlsxApprovalRows(ctx));

  return {
    id: 'sheet-1',
    name: 'Ringkasan',
    rows,
    merges: [`A1:G1`, `A2:G2`],
  };
}

/**
 * Blok pengesahan spreadsheet. Kosong bila user memilih "Tanpa Status dan
 * Pengesahan" — hanya satu baris pernyataan, tanpa nama/jabatan/NIP/NIK/stempel.
 */
function xlsxApprovalRows(ctx) {
  const mode = ctx.penandatangan.mode;
  if (mode === 'none') {
    return [[], [CELL('Tanpa blok status dan pengesahan (data murni) sesuai pilihan Anda.', XS.note)]];
  }
  const parties = ctx.penandatangan.parties || [];
  if (!parties.length) return [];
  const out = [[]];
  out.push([
    CELL('Pengesahan', XS.head),
    CELL('Nama', XS.head),
    CELL('Jabatan', XS.head),
    CELL('NIP/NIK', XS.head),
  ]);
  parties.forEach((party) => {
    out.push([
      CELL(String(party.label || 'Hormat kami,').replace(/,$/, ''), XS.kpiLabel),
      CELL(party.nama),
      CELL(party.jabatan),
      CELL(party.nip || '-'),
      ...(party.stamp ? [CELL('Ruang tanda tangan & stempel', XS.note)] : []),
    ]);
  });
  return out;
}

function buildJadwalSheet(ctx, plan) {
  const banner = xlsxBanner(ctx, 'E', `Jadwal Pelaksanaan · ${ctx.waktu.kota}, ${ctx.waktu.tanggalLabel}`);
  const rows = [
    ...banner.rows,
    ['Tahap', 'Kegiatan', 'Mulai', 'Selesai', 'Status'].map((head) => CELL(head, XS.head)),
    ...plan.schedule.map((step) => ([
      CELL(step.tahap, XS.center),
      CELL(step.kegiatan),
      CELL(formatTanggalSingkat(step.mulai), XS.center),
      CELL(formatTanggalSingkat(step.selesai), XS.center),
      CELL(step.status, XS.center),
    ])),
  ];
  return { id: 'sheet-2', name: 'Jadwal', rows, merges: banner.merges };
}

function buildRealisasiSheet(ctx, plan) {
  const banner = xlsxBanner(ctx, 'F', `Realisasi Anggaran · ${ctx.instansi.nama}`);
  const rows = [
    ...banner.rows,
    ['No', 'Uraian', 'Anggaran', 'Realisasi', 'Selisih', 'Status'].map((head) => CELL(head, XS.head)),
  ];
  const firstRow = rows.length + 1;
  plan.rows.forEach((row) => {
    const excelRow = rows.length + 1;
    const ratio = row.status === 'Selesai' ? 1 : (row.status === 'Proses' ? 0.6 : 0);
    rows.push([
      CELL(String(row.no), XS.center),
      CELL(row.name),
      CELL(rupiah(row.total), XS.right),
      CELL(rupiah(Math.round(row.total * ratio)), XS.right),
      CELL(`=C${excelRow}-D${excelRow}`, XS.right),
      CELL(row.status, XS.center),
    ]);
  });
  const lastRow = rows.length;
  rows.push([
    CELL('Total', XS.total),
    CELL('', XS.total),
    CELL(`=SUM(C${firstRow}:C${lastRow})`, XS.total),
    CELL(`=SUM(D${firstRow}:D${lastRow})`, XS.total),
    CELL(`=SUM(E${firstRow}:E${lastRow})`, XS.total),
    CELL('', XS.total),
  ]);
  return { id: 'sheet-3', name: 'Realisasi', rows, merges: banner.merges };
}

export function buildXlsxSheets(ctx, plan) {
  const sheets = [buildRingkasanSheet(ctx, plan)];
  if (ctx.panjang !== 'ringkas') sheets.push(buildJadwalSheet(ctx, plan));
  if (ctx.panjang === 'komprehensif') sheets.push(buildRealisasiSheet(ctx, plan));
  return sheets;
}


/* ------------------------------------------------------------------ *
 * Dispatcher dokumen final + penjaga "nol placeholder"
 * ------------------------------------------------------------------ */

const ACCENT_BY_GAYA = {
  formal: '#063737',
  modern: '#A25524',
  ringkas_eksekutif: '#808000',
  kreatif: '#A25524',
};

const STYLE_BY_GAYA = {
  formal: 'formal-nasional',
  modern: 'modern-profesional',
  ringkas_eksekutif: 'ringkas-eksekutif',
  kreatif: 'kreatif-persuasif',
};

export const MANUAL_TOKEN_RE = /\[ISI_MANUAL:\s*([^\]\n]*?)\s*\]/gi;

/** Dokumen final deterministik 100% lengkap sesuai 10 jawaban wizard. */
export function buildFinalDocument({ answers, prompt = '', now = new Date() } = {}) {
  const ctx = buildWizardContext({ answers, prompt, now });
  const plan = buildPlan(ctx);
  const accent = ACCENT_BY_GAYA[ctx.gaya] || '#063737';
  const payload = {
    phase: 'complete',
    doc_type: ctx.docType,
    title: ctx.judul,
    subtitle: `${ctx.jenisLabel} · ${ctx.instansi.nama}`,
    design: { style: STYLE_BY_GAYA[ctx.gaya] || 'midcentury-touch', accent },
  };
  if (ctx.docType === 'pptx') payload.pptx = { slides: buildPptxSlides(ctx, plan) };
  else if (ctx.docType === 'xlsx') payload.xlsx = { sheets: buildXlsxSheets(ctx, plan) };
  else payload.docx = { html: buildDocxHtml(ctx, plan) };

  const document = normalizeDocumentPayload(payload, {
    docType: ctx.docType,
    phase: 'complete',
    accent,
    title: ctx.judul,
  });
  document.phase = 'complete';
  return { document, ctx, plan };
}

const PLACEHOLDER_RULES = [
  { re: /(nama instansi|instansi|perusahaan|organisasi|lembaga|pemerintah)/i, value: (ctx) => ctx.instansi.nama },
  { re: /(alamat|sekretariat)/i, value: (ctx) => ctx.instansi.alamat },
  { re: /(telepon|telp|email|kontak|website|narahubung)/i, value: (ctx) => ctx.instansi.kontak },
  { re: /(nomor surat|nomor dokumen|no\.?\s*surat|nomor)/i, value: (ctx) => ctx.waktu.nomor },
  { re: /(kota|tempat)/i, value: (ctx) => ctx.waktu.kota },
  { re: /(tanggal|tgl|hari)/i, value: (ctx) => ctx.waktu.tanggalLabel },
  { re: /(perihal|judul|hal|topik|tema)/i, value: (ctx) => ctx.judul },
  { re: /(penerima|tujuan|yth|kepada)/i, value: (ctx) => ctx.penerima.tujuan },
  { re: /(jabatan)/i, value: (ctx) => ctx.penandatangan.parties[0]?.jabatan || 'Pimpinan' },
  { re: /(nip|nik)/i, value: (ctx) => ctx.penandatangan.parties[0]?.nip || '-' },
  { re: /(nama)/i, value: (ctx) => ctx.penandatangan.parties[0]?.nama || ctx.instansi.nama },
  { re: /(total|anggaran|jumlah|biaya|nominal)/i, value: (ctx, total) => rupiah(total) },
  { re: /(terbilang)/i, value: (ctx, total) => capitalize(terbilang(total)) },
  { re: /(logo)/i, value: () => '◆' },
];

function placeholderValue(label, ctx, total) {
  const rule = PLACEHOLDER_RULES.find((item) => item.re.test(label));
  return rule ? String(rule.value(ctx, total)) : null;
}

function mapStrings(value, fn, key = '') {
  if (typeof value === 'string') return fn(value, key);
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, fn, key));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [childKey, child] of Object.entries(value)) {
      out[childKey] = mapStrings(child, fn, childKey);
    }
    return out;
  }
  return value;
}

/**
 * Bersihkan dokumen hasil LLM: ganti sisa `[ISI_MANUAL: ...]` memakai data
 * jawaban wizard. Bila masih ada token yang tak bisa dipetakan, kembalikan
 * `fallback` (dokumen deterministik) agar UI tidak pernah menampilkan warna merah.
 */
export function cleanFinalCandidate(candidate, { ctx = null, plan = null, fallback = null } = {}) {
  if (!candidate || typeof candidate !== 'object') return fallback || candidate;
  const total = plan?.total || 0;
  const unresolved = [];
  const cleaned = mapStrings(candidate, (text, key) => {
    const htmlContext = ['html', 'content', 'title'].includes(key);
    const stripped = text.replace(/class="[^"]*manual-placeholder[^"]*"/gi, '');
    if (!ctx) {
      if (/\[ISI_MANUAL:/i.test(stripped)) {
        unresolved.push(stripped);
        return stripped;
      }
      return stripped;
    }
    return stripped.replace(MANUAL_TOKEN_RE, (match, label) => {
      const value = placeholderValue(label, ctx, total);
      if (value == null) {
        unresolved.push(label);
        return match;
      }
      return htmlContext ? escapeHtml(value) : value;
    });
  });
  if (unresolved.length) return fallback || candidate;
  if (documentPlaceholderLabels(cleaned).length) return fallback || candidate;
  return cleaned;
}

/** Cek cepat: apakah dokumen masih memuat placeholder merah / class manual-placeholder. */
export function hasResidualPlaceholder(document) {
  if (!document || typeof document !== 'object') return false;
  if (documentPlaceholderLabels(document).length) return true;
  return JSON.stringify(document).includes('manual-placeholder');
}


/* ------------------------------------------------------------------ *
 * Revisi lanjutan via chat (dipakai saat AI live tidak tersedia)
 * ------------------------------------------------------------------ */

const WORD_MULTIPLIERS = { setengah: 0.5, dua: 2, tiga: 3, empat: 4, lima: 5, sepuluh: 10 };
const MULTIPLIER_RE = /(\d+(?:[.,]\d+)?)\s*(?:x|kali|lipat)/i;
const WORD_MULTIPLIER_RE = /\b(setengah|dua|tiga|empat|lima|sepuluh)\s*kali(?:\s*lipat)?\b/i;

export function detectMultiplier(message) {
  const text = String(message || '');
  const numeric = text.match(MULTIPLIER_RE);
  if (numeric) {
    const value = parseNumberLoose(numeric[1]);
    if (value && value > 0 && value !== 1) return value;
  }
  const word = text.match(WORD_MULTIPLIER_RE);
  if (word) return WORD_MULTIPLIERS[word[1].toLowerCase()] || null;
  return null;
}

/** Kalikan semua nominal `Rp ...` di dalam teks (HTML/slide/sel). */
export function scaleRupiahText(text, factor) {
  return String(text ?? '').replace(/Rp\s?([\d.]+(?:,\d+)?)/g, (match, amount) => {
    const value = parseNumberLoose(amount);
    if (value == null) return match;
    return rupiah(value * factor);
  });
}

function scaleDocxHtml(html, factor) {
  let next = scaleRupiahText(html, factor);
  const totalMatch = next.match(/Total Anggaran<\/td><td>(Rp\s?[\d.]+)<\/td>/i);
  const total = totalMatch ? (parseNumberLoose(totalMatch[1]) || 0) : 0;
  if (total) {
    next = next.replace(/(<strong>Terbilang:<\/strong>\s*)([^<]*)/i, (match, prefix) => `${prefix}${capitalize(terbilang(total))}.`);
  }
  return next;
}

function sheetBudgetTotal(sheet) {
  const rows = Array.isArray(sheet?.rows) ? sheet.rows : [];
  const headerIndex = rows.findIndex((row) => (row || []).some((cell) => /^jumlah$/i.test(String(cell?.value ?? '').trim())));
  if (headerIndex === -1) return 0;
  const colIndex = rows[headerIndex].findIndex((cell) => /^jumlah$/i.test(String(cell?.value ?? '').trim()));
  let total = 0;
  for (let r = headerIndex + 1; r < rows.length; r += 1) {
    const firstCell = String(rows[r]?.[0]?.value ?? '');
    if (/^(total|jumlah total)\b/i.test(firstCell)) {
      // Total bisa berupa rumus penunjuk satu sel (mis. =F5 pada mode komponen).
      const pointer = String(rows[r]?.[colIndex]?.value ?? '').trim().match(/^=\s*[A-Z]+(\d+)\s*$/i);
      if (pointer) {
        const target = rows[Number(pointer[1]) - 1];
        const pointed = parseNumberLoose(target?.[colIndex]?.value);
        if (pointed != null) return pointed;
      }
      break;
    }
    const num = parseNumberLoose(rows[r]?.[colIndex]?.value);
    if (num != null) total += num;
  }
  return total;
}

/**
 * Apakah dokumen (hasil LLM) benar-benar memakai nominal yang ditulis user?
 * Dipakai sebagai penjaga agar angka dummy tidak diam-diam menggantikan angka user.
 */
export function documentMentionsTotal(document, total) {
  const target = Math.round(Number(total) || 0);
  if (!target) return true;
  if (!document || typeof document !== 'object') return false;
  const json = JSON.stringify(document);
  if (json.toLowerCase().includes(terbilang(target))) return true;
  const tolerance = Math.max(1, target * 0.005);
  const tokens = json.match(/-?\d[\d.,]*/g) || [];
  return tokens.some((raw) => {
    const num = parseNumberLoose(raw);
    return num != null && Math.abs(num - target) <= tolerance;
  });
}

function scaleSheets(sheets, factor) {
  return sheets.map((sheet) => {
    const rows = (sheet.rows || []).map((row) => (row || []).map((cell) => {
      const value = String(cell?.value ?? '');
      if (!/^\s*rp\.?\s?[\d.,]+/i.test(value)) return cell;
      const num = parseNumberLoose(value);
      if (num == null) return cell;
      return { ...cell, value: rupiah(num * factor) };
    }));
    // Perbarui sel "Terbilang" mengikuti total baru.
    const total = sheetBudgetTotal({ ...sheet, rows });
    const nextRows = rows.map((row) => {
      const first = String(row?.[0]?.value ?? '').trim();
      if (!/^terbilang$/i.test(first) || !total) return row;
      const clone = [...row];
      clone[1] = { ...(clone[1] || {}), value: capitalize(terbilang(total)) };
      return clone;
    });
    return { ...sheet, rows: nextRows };
  });
}

function insertSlideBeforeClosing(slides, slide) {
  const closingIndex = slides.findIndex((item) => item.layout === 'closing');
  const next = [...slides];
  if (closingIndex === -1) next.push(slide);
  else next.splice(closingIndex, 0, slide);
  return next.map((item, index) => ({ ...item, id: `slide-${index + 1}` }));
}


/**
 * Revisi dokumen final lewat chat tanpa LLM (mode simulasi): kalikan anggaran,
 * tambah slide/bab, atau ganti judul. Mengembalikan `null` bila tidak ada
 * perubahan yang bisa diterapkan.
 * @returns {{document: object, summary: string}|null}
 */
export function reviseFinalDocument({ document, message } = {}) {
  if (!document || typeof document !== 'object') return null;
  const text = String(message || '').trim();
  if (!text) return null;
  const next = JSON.parse(JSON.stringify(document));
  const changes = [];

  const factor = detectMultiplier(text);
  if (factor && factor !== 1) {
    if (next.doc_type === 'docx' && next.docx?.html) {
      next.docx.html = scaleDocxHtml(next.docx.html, factor);
      changes.push(`Seluruh nominal anggaran dikalikan ${factor}x.`);
    } else if (next.doc_type === 'xlsx' && Array.isArray(next.xlsx?.sheets)) {
      next.xlsx.sheets = scaleSheets(next.xlsx.sheets, factor);
      changes.push(`Seluruh nominal anggaran dikalikan ${factor}x (rumus & total ikut menyesuaikan).`);
    } else if (next.doc_type === 'pptx' && Array.isArray(next.pptx?.slides)) {
      next.pptx.slides = next.pptx.slides.map((slide) => ({
        ...slide,
        content: scaleRupiahText(slide.content || '', factor),
      }));
      changes.push(`Seluruh nominal anggaran pada slide dikalikan ${factor}x.`);
    }
  }

  if (next.doc_type === 'pptx' && Array.isArray(next.pptx?.slides)
    && /\b(tambah|tambahkan|buat)\b[^.]{0,20}\bslide\b/i.test(text)) {
    const topic = text.replace(/^.*?\bslide\b/i, '').replace(/^(tentang|mengenai|berjudul|baru)\s*/i, '').replace(/[.!?]+$/, '').trim();
    const title = capitalize(topic || 'Kesimpulan');
    const slide = {
      id: 'slide-baru',
      layout: 'content',
      transition: 'slide-left',
      animation: 'rise-up',
      title: esc(title),
      content: bullets([
        `${title} merupakan bagian penting dari ${next.title || 'dokumen ini'}.`,
        'Poin disusun dari data yang sudah ada pada slide sebelumnya.',
        'Silakan sesuaikan detailnya langsung di Live Preview.',
      ]),
      styles: slideLight(),
    };
    next.pptx.slides = insertSlideBeforeClosing(next.pptx.slides, slide);
    changes.push(`Slide baru "${title}" ditambahkan sebelum slide penutup.`);
  }

  if (next.doc_type === 'docx' && next.docx?.html
    && /\b(tambah|tambahkan|sisipkan)\b[^.]{0,30}\b(bab|bagian|pasal|section)\b/i.test(text)) {
    const topicRaw = text.replace(/^.*?\b(bab|bagian|pasal|section)\b/i, '').replace(/^(tentang|mengenai|berjudul|baru)\s*/i, '').replace(/[.!?]+$/, '').trim();
    const label = topicRaw || 'catatan tambahan';
    const title = label.toUpperCase();
    const sectionHtml = `${P_JUST}<strong>${romanOf(9)}. ${esc(title)}</strong></p>`
      + `${P_JUST}Bagian ini ditambahkan sesuai permintaan revisi. Uraian berikut merangkum ${esc(label)} sebagai pelengkap dokumen ${esc(next.title || '')}.</p>`;
    const signatureIndex = next.docx.html.search(/<table class="signature"/i);
    next.docx.html = signatureIndex === -1
      ? `${next.docx.html}\n${sectionHtml}`
      : `${next.docx.html.slice(0, signatureIndex)}${sectionHtml}\n${next.docx.html.slice(signatureIndex)}`;
    changes.push(`Bab baru "${title}" ditambahkan sebelum blok tanda tangan.`);
  }

  const titleMatch = text.match(/ganti\s+judul(?:\s+menjadi|\s+jadi)?\s*[:"]?\s*(.+)$/i)
    || text.match(/ubah\s+judul(?:\s+menjadi|\s+jadi)?\s*[:"]?\s*(.+)$/i);
  if (titleMatch && titleMatch[1] && titleMatch[1].trim().length > 2) {
    const title = capitalize(titleMatch[1].replace(/^["“']|["”']$/g, '').replace(/[.!?]+$/, '').trim());
    next.title = clampText(title, 160);
    if (next.doc_type === 'docx' && next.docx?.html) {
      next.docx.html = next.docx.html.replace(/(Perihal&nbsp;&nbsp;:\s*)([^<]*)/i, (match, prefix) => `${prefix}${escapeHtml(next.title)}`);
    } else if (next.doc_type === 'pptx' && next.pptx?.slides?.length) {
      next.pptx.slides[0].title = escapeHtml(next.title);
    }
    changes.push(`Judul dokumen diganti menjadi "${next.title}".`);
  }

  if (!changes.length) return null;
  return { document: next, summary: changes.join(' ') };
}

