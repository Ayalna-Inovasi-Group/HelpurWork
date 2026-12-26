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

const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function wordsUnder1000(n) {
  if (n < 20) return ONES[n];
  if (n < 100) {
    const rest = n % 10;
    return `${TENS[Math.floor(n / 10)]}${rest ? `-${ONES[rest]}` : ''}`;
  }
  const rest = n % 100;
  return `${ONES[Math.floor(n / 100)]} hundred${rest ? ` ${wordsUnder1000(rest)}` : ''}`;
}

function terbilangValue(n) {
  if (n < 1000) return wordsUnder1000(n);
  const scales = [
    [1_000_000_000_000, 'trillion'],
    [1_000_000_000, 'billion'],
    [1_000_000, 'million'],
    [1_000, 'thousand'],
  ];
  for (const [unit, name] of scales) {
    if (n >= unit) {
      const rest = n % unit;
      const head = `${terbilangValue(Math.floor(n / unit))} ${name}`;
      return rest ? `${head} ${terbilangValue(rest)}` : head;
    }
  }
  return wordsUnder1000(n);
}

/** `1500000` → `one million five hundred thousand rupiah`. */
export function terbilang(value) {
  const num = Math.floor(Math.abs(Number(value) || 0));
  if (!num) return 'zero rupiah';
  return `${terbilangValue(num).replace(/\s+/g, ' ').trim()} rupiah`;
}

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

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
        else items.push({ name: label, qty: 1, unit: 'packages', price });
        continue;
      }
    }
    const amountMatch = line.match(/^(.+?)\s+(?:rp\.?\s*)([\d.,]+)\s*$/i);
    if (amountMatch) {
      const price = parseNumberLoose(amountMatch[2]);
      if (price && price > 0) {
        items.push({ name: capitalize(amountMatch[1].replace(/[\s,:;-]+$/, '')), qty: 1, unit: 'packages', price });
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
    { name: 'Participant & speaker meals', qty: 50, unit: 'portions', price: 35_000 },
    { name: 'Speaker honorarium', qty: 2, unit: 'people', price: 750_000 },
    { name: 'Venue & equipment rental', qty: 1, unit: 'packages', price: 2_500_000 },
    { name: 'Event publication & documentation', qty: 1, unit: 'packages', price: 1_250_000 },
    { name: 'Stationery & printed participant materials', qty: 50, unit: 'packages', price: 25_000 },
    { name: 'Implementation team transport', qty: 5, unit: 'days', price: 200_000 },
    { name: 'Moderator & host', qty: 2, unit: 'people', price: 300_000 },
  ],
  laporan: [
    { name: 'Implementation team salaries & benefits', qty: 3, unit: 'people', price: 4_500_000 },
    { name: 'Office rent & utilities', qty: 1, unit: 'months', price: 3_200_000 },
    { name: 'Vehicle operations', qty: 1, unit: 'months', price: 1_800_000 },
    { name: 'Marketing & digital advertising', qty: 1, unit: 'packages', price: 2_400_000 },
    { name: 'Hardware & software licenses', qty: 1, unit: 'packages', price: 1_750_000 },
    { name: 'Staff training & development', qty: 4, unit: 'people', price: 650_000 },
  ],
  presentasi: [
    { name: 'Presentation material & video production', qty: 1, unit: 'packages', price: 3_500_000 },
    { name: 'Visual asset & photography licenses', qty: 1, unit: 'packages', price: 1_200_000 },
    { name: 'Presentation equipment rental', qty: 1, unit: 'packages', price: 1_800_000 },
    { name: 'Designer & copywriter fees', qty: 2, unit: 'people', price: 900_000 },
  ],
  legal: [
    { name: 'Legal document drafting & review', qty: 1, unit: 'packages', price: 3_000_000 },
    { name: 'Stamp duty & legalization', qty: 4, unit: 'documents', price: 25_000 },
    { name: 'Administration & duplication', qty: 1, unit: 'packages', price: 350_000 },
  ],
  surat: [
    { name: 'Letter duplication & distribution', qty: 1, unit: 'packages', price: 300_000 },
    { name: 'Stamp duty & correspondence administration', qty: 4, unit: 'documents', price: 25_000 },
  ],
  lainnya: [
    { name: 'Main event operations', qty: 1, unit: 'packages', price: 4_500_000 },
    { name: 'Materials, printing & supplies', qty: 1, unit: 'packages', price: 1_250_000 },
    { name: 'Documentation & publication', qty: 1, unit: 'packages', price: 900_000 },
    { name: 'Operational contingency (5%)', qty: 1, unit: 'packages', price: 350_000 },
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
    items.push({ ...base, name: round > 0 ? `${base.name} (phase ${round + 1})` : base.name });
  }
  return items;
}

function defaultPoints(ctx) {
  const subject = ctx.tema || ctx.judul;
  const base = [
    `The need for ${subject} is fulfilled in a measurable, well-documented way.`,
    `${ctx.instansi.nama} workflows become more efficient and easier to audit.`,
    `Progress is reported regularly to ${ctx.penerima.tujuan}.`,
    `Final quality is maintained to the organization's internal standards.`,
    `The impact is evaluated using clear, measurable indicators.`,
    `Key risks are mitigated through a prepared contingency plan.`,
  ];
  const count = ctx.panjang === 'ringkas' ? 3 : (ctx.panjang === 'standar' ? 4 : 6);
  return base.slice(0, count);
}

function defaultSchedule(ctx) {
  const steps = [
    { kegiatan: 'Kickoff coordination & scope definition', durasi: 3 },
    { kegiatan: 'Detailed work plan & task assignment', durasi: 4 },
    { kegiatan: 'Main execution per the agreed scope', durasi: 10 },
    { kegiatan: 'Outcome evaluation & report preparation', durasi: 3 },
    { kegiatan: 'Results presentation to the requester', durasi: 2 },
    { kegiatan: 'Document handover & closing', durasi: 2 },
  ];
  const count = SCHEDULE_COUNT[ctx.panjang] || 4;
  const statuses = ['DONE', 'DONE', 'IN PROGRESS', 'PENDING', 'PENDING', 'PENDING'];
  let cursor = 0;
  return steps.slice(0, count).map((step, index) => {
    const mulai = addDays(ctx.waktu.tanggalIso, cursor);
    cursor += step.durasi;
    const selesai = addDays(ctx.waktu.tanggalIso, cursor);
    return {
      tahap: `Phase ${index + 1}`,
      kegiatan: step.kegiatan,
      mulai,
      selesai,
      status: statuses[index] || 'PENDING',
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
    '<table><thead><tr><th>No</th><th>Description</th><th>Volume</th><th>Unit</th><th>Unit Price</th><th>Amount</th></tr></thead>',
    `<tbody>${rows}</tbody><tfoot><tr><td colspan="5">Total Budget</td><td>${rupiah(plan.total)}</td></tr></tfoot></table>`,
    `${P_JUST}<strong>In words:</strong> ${esc(capitalize(terbilang(plan.total)))}.</p>`,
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
  return `<table><thead><tr><th>Phase</th><th>Activity</th><th>Start</th><th>End</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>`;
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
  const lampiran = ctx.panjang === 'ringkas' ? '1 (one) file' : `${ctx.panjang === 'komprehensif' ? 3 : 2} (two) files`;
  return [
    '<table class="no-border"><tbody><tr>',
    `<td style="width:58%;vertical-align:top;text-align:left"><p>Number&nbsp;&nbsp;&nbsp;: ${esc(ctx.waktu.nomor)}</p><p>Attachment: ${esc(lampiran)}</p><p>Subject&nbsp;&nbsp;: ${esc(ctx.judul)}</p></td>`,
    `<td style="width:42%;vertical-align:top;text-align:right"><p>${esc(ctx.waktu.kota)}, ${esc(ctx.waktu.tanggalLabel)}</p></td>`,
    '</tr></tbody></table>',
    `<p>To:<br><strong>${esc(ctx.penerima.tujuan)}</strong><br>in – ${esc(ctx.penerima.lokasi)}</p>`,
    '<p>Dear Sir/Madam,</p>',
  ].join('');
}

function signatureBlock(ctx) {
  const parties = ctx.penandatangan.parties || [];
  if (ctx.penandatangan.mode === 'none' || !parties.length) {
    return `${P_JUST}This document was issued electronically by <strong>${esc(ctx.instansi.nama)}</strong> in ${esc(ctx.waktu.kota)} on ${esc(ctx.waktu.tanggalLabel)} and is valid without a wet signature.</p>`;
  }
  const column = (party, { withDate = false } = {}) => [
    ...(withDate ? [`<p style="text-align:center">${esc(ctx.waktu.kota)}, ${esc(ctx.waktu.tanggalLabel)}</p>`] : []),
    `<p style="text-align:center">${esc(party.label)}</p>`,
    `<p style="text-align:center">${esc(party.jabatan)}</p>`,
    '<p>&nbsp;</p>',
    party.stamp ? '<p class="stamp-box"><em>[Signature &amp; Stamp]</em></p>' : '<p>&nbsp;</p>',
    `<p style="text-align:center"><u><strong>${esc(party.nama)}</strong></u></p>`,
    party.nip
      ? `<p style="text-align:center">ID No.: ${esc(party.nip)}</p>`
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
    `${P_JUST}The need for ${esc(tema)} is one of ${esc(instansi.nama)}'s priorities for the current period. Rapid developments demand planning that is tidy, measurable, and accountable to ${esc(penerima.tujuan)}.</p>`,
    brief ? '' : `${P_JUST}Through this ${esc(judul)} document, ${esc(instansi.nama)} presents the work plan in full — from the rationale, scope, and implementation stages to a realistically prepared budget.</p>`,
    deep ? `${P_JUST}This plan also considers lessons from previous implementation, stakeholder input, and the resources available to the organization.</p>` : '',
  ];

  const penutup = [
    `${P_JUST}Thus this ${esc(String(ctx.jenisLabel).toLowerCase())} is submitted. We hope it can serve as the basis for approval and follow-up together with ${esc(penerima.tujuan)}.</p>`,
    brief ? '' : `${P_JUST}Thank you for your attention, support, and kind cooperation.</p>`,
  ];

  if (ctx.jenis === 'surat') {
    add('PURPOSE AND OBJECTIVES', [
      `${P_JUST}With reference to ${esc(tema)}, we submit ${esc(judul)} to ${esc(penerima.tujuan)}. This letter is an official communication from ${esc(instansi.nama)} and is valid for its intended purpose.</p>`,
      brief ? '' : `${P_JUST}The purpose of this letter is to obtain support, approval, and a follow-up schedule within ${esc(penerima.tujuan)}'s authority.</p>`,
    ]);
    add('LETTER CONTENT', [
      SUB('A', 'Request Details', [
        `${P_JUST}${esc(instansi.nama)} submits ${esc(judul)} with the following scope.</p>`,
        NUM_LIST(plan.points),
      ]),
      SUB('B', 'Implementation Terms', [
        brief ? '' : `${P_JUST}All activities are carried out under the rules applicable at ${esc(instansi.nama)}, with continuous coordination with ${esc(penerima.tujuan)}.</p>`,
        LIST([
          `Implementation starts once this letter is approved by ${penerima.tujuan}.`,
          `The person in charge is ${ctx.penandatangan.parties[0]?.nama || instansi.nama}.`,
          'Any scope change is agreed in writing by both sides.',
        ]),
      ]),
    ]);
    add('CLOSING', penutup);
    return sections;
  }

  if (ctx.jenis === 'laporan') {
    add('INTRODUCTION', [
      SUB('A', 'Background', latar),
      SUB('B', 'Report Scope', [
        `${P_JUST}This report covers the implementation of ${esc(tema)}, budget realization, indicator achievement, and follow-up recommendations for ${esc(penerima.tujuan)}.</p>`,
      ]),
    ]);
    add('IMPLEMENTATION', [
      `${P_JUST}Implementation ran according to the approved work plan. The summary of key achievements is as follows.</p>`,
      SUB('A', 'Key Achievements', [LIST(plan.points)]),
      SUB('B', 'Implementation Schedule', [scheduleTable(plan.schedule)]),
    ]);
    if (plan.hasNumbers) {
      add('BUDGET REALIZATION', [
        `${P_JUST}Budget realization for ${esc(judul)} is recorded in the table below. All amounts have been verified by the finance team of ${esc(instansi.nama)}.</p>`,
        budgetTable(plan),
      ]);
    }
    add('EVALUATION AND FOLLOW-UP', [
      `${P_JUST}The evaluation covers timeliness, output quality, and budget efficiency. Overall implementation went well with a few notes for improvement.</p>`,
      brief ? '' : NUM_LIST([
        'Implementation was on time per the approved schedule.',
        'Output quality met the organization\'s internal quality standards.',
        'Budget efficiency was on plan, with any remaining balance reported transparently.',
        `Follow-up focuses on improving coordination with ${penerima.tujuan}.`,
      ]),
      deep ? `${P_JUST}Medium-term recommendations focus on stronger documentation, digital reporting, and building team capacity so the next period is more effective.</p>` : '',
    ]);
    add('CLOSING', penutup);
    return sections;
  }


  if (ctx.jenis === 'legal') {
    const partiesTable = (ctx.penandatangan.parties.length ? ctx.penandatangan.parties : [{ nama: instansi.nama, jabatan: 'Director' }])
      .map((party, index) => `<tr><td style="text-align:center">Party ${romanOf(index + 1)}</td><td>${esc(party.nama)}</td><td>${esc(party.jabatan)}</td><td>${esc(instansi.nama)}</td></tr>`)
      .join('');
    add('THE PARTIES', [
      `${P_JUST}This cooperation agreement is made by and between the following parties, hereinafter referred to as the Parties:</p>`,
      `<table><thead><tr><th>Party</th><th>Name</th><th>Position</th><th>Organization</th></tr></thead><tbody>${partiesTable}</tbody></table>`,
    ]);
    add('SCOPE OF COOPERATION', [
      `${P_JUST}The Parties agree to cooperate on ${esc(tema)} as set out in the ${esc(judul)} document.</p>`,
      SUB('A', 'Scope of Work', [NUM_LIST(plan.points)]),
    ]);
    add('RIGHTS AND OBLIGATIONS', [
      SUB('A', 'Obligations', [NUM_LIST([
        'Carry out the scope of work to the agreed quality standards.',
        'Keep confidential any information obtained during the cooperation.',
        'Provide periodic progress reports to the other party.',
      ])]),
      SUB('B', 'Rights', [NUM_LIST([
        'Receive progress reports and deliverables on schedule.',
        'Give improvement input on the work performed.',
        'Terminate the cooperation per the agreed termination terms.',
      ])]),
    ]);
    add('TERM AND FINANCING', [
      `${P_JUST}The cooperation is effective from the signing date until all obligations of the Parties are completed, namely on ${esc(formatTanggalIndo(plan.schedule.at(-1)?.selesai || waktu.tanggalIso, waktu.tanggalLabel))}.</p>`,
      plan.hasNumbers
        ? budgetTable(plan)
        : `${P_JUST}All financing comes from the official budget of ${esc(instansi.nama)} with accountability per the applicable rules.</p>`,
    ]);
    if (deep) {
      add('DISPUTE RESOLUTION', [
        `${P_JUST}Any dispute is first settled amicably within thirty days. If no agreement is reached, the Parties proceed under the applicable laws of Indonesia.</p>`,
      ]);
    }
    add('CLOSING PROVISIONS', [
      `${P_JUST}Matters not yet regulated will be decided later in writing as an inseparable part of this document.</p>`,
      ...penutup,
    ]);
    return sections;
  }

  if (ctx.jenis === 'presentasi') {
    add('EXECUTIVE SUMMARY', [
      `<blockquote class="callout" style="background-color:#F7F5F2;border-left:4px solid #A25524;padding:10px 14px"><p><strong>Key message:</strong> ${esc(judul)} is prepared for ${esc(penerima.tujuan)} as a briefing guide for ${esc(tema)}.</p></blockquote>`,
      `${P_JUST}This material is concise yet complete: it explains the need, the solution offered by ${esc(instansi.nama)}, the implementation plan, and the support required to reach the objectives.</p>`,
    ]);
    add('BACKGROUND AND OPPORTUNITY', [
      `${P_JUST}${esc(tema)} opens a real improvement opportunity for both ${esc(instansi.nama)} and ${esc(penerima.tujuan)}. This briefing explains the main reasons the step should be taken soon.</p>`,
      SUB('A', 'Key Points', [LIST(plan.points)]),
    ]);
    add('ACTION PLAN', [
      `${P_JUST}Implementation is staged with clear owners and measurable success indicators.</p>`,
      scheduleTable(plan.schedule),
      plan.hasNumbers ? budgetTable(plan) : '',
    ]);
    if (deep) {
      add('SUCCESS INDICATORS', [
        NUM_LIST([
          'All key outputs are completed per the agreed schedule.',
          'Stakeholder satisfaction reaches at least 90%.',
          'Result reports are complete and auditable.',
          'Improvement recommendations are followed up in the next cycle.',
        ]),
      ]);
    }
    add('CLOSING', penutup);
    return sections;
  }

  if (ctx.jenis === 'lainnya') {
    add('PENDAHULUAN', latar);
    add('CONTENT AND DETAILS', [
      `${P_JUST}This section contains the core details of ${esc(judul)}, prepared based on the needs of ${esc(penerima.tujuan)}.</p>`,
      LIST(plan.points),
      plan.hasNumbers ? budgetTable(plan) : '',
    ]);
    if (!brief) add('IMPLEMENTATION SCHEDULE', [scheduleTable(plan.schedule)]);
    add('CLOSING', penutup);
    return sections;
  }


  /* ---- default: PROPOSAL / PENGAJUAN DANA ---- */
  add('INTRODUCTION', [
    SUB('A', 'Background', latar),
    SUB('B', 'Objectives', [NUM_LIST([
      `Present the full ${tema} plan to ${penerima.tujuan}.`,
      'Obtain approval to proceed and the necessary resource support.',
      'Serve as the reference for implementation, monitoring, and evaluation.',
    ])]),
    brief ? '' : SUB('C', 'Target Audience', [LIST([
      `${penerima.tujuan} gets a complete picture of the scope, schedule, and budget needs.`,
      `The ${instansi.nama} implementation team has a clear work guide.`,
      'All outputs are measurable and accountable.',
    ])]),
  ]);
  add('SCOPE', [
    `${P_JUST}The scope of ${esc(judul)} covers the following main activities.</p>`,
    NUM_LIST(plan.points),
    brief ? '' : `${P_JUST}Activities outside this list may be added with written approval from ${esc(penerima.tujuan)}.</p>`,
  ]);
  add('IMPLEMENTATION PLAN', [
    `${P_JUST}Implementation is arranged in the following phases with a timeline that can be monitored together.</p>`,
    scheduleTable(plan.schedule),
  ]);
  if (plan.hasNumbers) {
    add('BUDGET DETAILS', [
      `${P_JUST}The budget for ${esc(judul)} is based on unit prices applicable when this document was prepared.</p>`,
      budgetTable(plan),
      `${P_JUST}All spending is accounted for with valid evidence per ${esc(instansi.nama)}'s rules.</p>`,
    ]);
  }
  if (!brief) {
    add('SUCCESS INDICATORS', [
      `${P_JUST}Success is measured using the following indicators.</p>`,
      NUM_LIST([
        'Key outputs are 100% complete per the agreed scope.',
        'Implementation does not exceed the agreed schedule.',
        'Stakeholder satisfaction is at least 90%.',
        'The result report is submitted no later than 7 days after the activity ends.',
      ]),
    ]);
  }
  if (deep) {
    add('RISKS AND MITIGATION', [
      `${P_JUST}The risks to anticipate and their mitigation steps are as follows.</p>`,
      '<table><thead><tr><th>Risk</th><th>Impact</th><th>Mitigation</th></tr></thead><tbody>',
      '<tr><td>Sudden schedule changes</td><td>Delayed outputs</td><td>Schedule adjustment &amp; backup team assignment</td></tr>',
      '<tr><td>Limited budget</td><td>Reduced scope</td><td>Prioritize core activities &amp; unit-cost efficiency</td></tr>',
      '<tr><td>Speaker availability</td><td>Material reassignment</td><td>A prepared list of backup speakers</td></tr>',
      '</tbody></table>',
    ]);
  }
  add('CLOSING', penutup);
  return sections;
}

/** Susun HTML DOCX final (kop → metadata → bab bernomor → tanda tangan). */
export function buildDocxHtml(ctx, plan) {
  const sections = docxSections(ctx, plan);
  const firstLine = plan.points[0] || ctx.tema;
  const html = [
    kopSurat(ctx),
    metadataBlock(ctx),
    `<blockquote class="callout" style="background-color:#F7F5F2;border-left:4px solid #A25524;padding:10px 14px"><p><strong>Executive Summary:</strong> ${esc(ctx.judul)} — ${esc(firstLine)}</p></blockquote>`,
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
  return `<table><thead><tr><th>Description</th><th>Volume</th><th>Amount</th></tr></thead><tbody>${rows}<tr><td><strong>Total Budget</strong></td><td></td><td><strong>${rupiah(plan.total)}</strong></td></tr></tbody></table>`;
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
    title: 'Executive Summary',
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
    title: 'Implementation Plan',
    content: steps(plan.schedule.slice(0, 4).map((step) => `${step.tahap}: ${step.kegiatan}`)),
  });
  if (plan.hasNumbers) {
    push(2, {
      layout: 'content', transition: 'slide-left', animation: 'rise-up',
      title: 'Budget Details',
      content: slideBudgetTable(plan),
    });
  }


  push(2, {
    layout: 'cards', transition: 'slide-left', animation: 'pop',
    title: 'Benefits & Impact',
    content: bullets([
      'Faster, measurable work processes',
      'Pelaporan lebih transparan dan mudah diaudit',
      'More consistent output quality',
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
    title: 'Risks & Mitigation',
    content: '<table><thead><tr><th>Risk</th><th>Mitigation</th></tr></thead><tbody>'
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
    content: bullets((ctx.penandatangan.parties.length ? ctx.penandatangan.parties : [{ nama: instansi.nama, jabatan: 'Director' }])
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
  const totalLabel = plan.anchorLabel || 'Total Budget';
  const rows = [
    ...xlsxBanner(ctx, 'G', `${ctx.jenisLabel} · ${ctx.instansi.nama} · ${ctx.waktu.kota}, ${ctx.waktu.tanggalLabel}`).rows,
    ['No', 'Description', 'Volume', 'Unit', 'Unit Price', 'Amount', 'Status'].map((head) => CELL(head, XS.head)),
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
  rows.push([CELL('In words', XS.kpiLabel), CELL(capitalize(terbilang(plan.total)))]);
  if (anchorMode) {
    rows.push([CELL(`Calculation basis: ${totalLabel}`, XS.kpiLabel), CELL(rupiah(plan.total))]);
  }
  rows.push(...xlsxApprovalRows(ctx));

  return {
    id: 'sheet-1',
    name: 'Summary',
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
  const banner = xlsxBanner(ctx, 'E', `Implementation Schedule · ${ctx.waktu.kota}, ${ctx.waktu.tanggalLabel}`);
  const rows = [
    ...banner.rows,
    ['Phase', 'Activity', 'Start', 'End', 'Status'].map((head) => CELL(head, XS.head)),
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
  const banner = xlsxBanner(ctx, 'F', `Budget Realization · ${ctx.instansi.nama}`);
  const rows = [
    ...banner.rows,
    ['No', 'Description', 'Budget', 'Realization', 'Variance', 'Status'].map((head) => CELL(head, XS.head)),
  ];
  const firstRow = rows.length + 1;
  plan.rows.forEach((row) => {
    const excelRow = rows.length + 1;
    const ratio = row.status === 'DONE' ? 1 : (row.status === 'IN PROGRESS' ? 0.6 : 0);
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
  return { id: 'sheet-3', name: 'Realization', rows, merges: banner.merges };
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
    next = next.replace(/(<strong>In words:<\/strong>\s*)([^<]*)/i, (match, prefix) => `${prefix}${capitalize(terbilang(total))}.`);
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
      if (!/^(terbilang|in words)$/i.test(first) || !total) return row;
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

