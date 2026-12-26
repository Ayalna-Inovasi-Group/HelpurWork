/** Utilitas spreadsheet: label kolom, normalisasi baris, evaluasi formula dasar. */

export function colLabel(index) {
  let n = Number(index) || 0;
  let label = '';
  do {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return label;
}

export function colIndex(label) {
  let index = 0;
  for (const ch of String(label || '').toUpperCase()) {
    const code = ch.charCodeAt(0);
    if (code < 65 || code > 90) return -1;
    index = index * 26 + (code - 64);
  }
  return index - 1;
}

export function cellRef(row, col) {
  return `${colLabel(col)}${row + 1}`;
}

export function parseNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  let raw = String(value ?? '').trim();
  if (!raw) return null;
  raw = raw.replace(/rp\.?/gi, '').replace(/\s/g, '');
  if (!/^-?[\d.,]+$/.test(raw)) return null;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(raw)) raw = raw.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d+,\d+$/.test(raw)) raw = raw.replace(',', '.');
  else raw = raw.replace(/,/g, '');
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

function rawValue(rows, col, row) {
  return String(rows[row]?.[col]?.value ?? '');
}

function makeResolver(rows) {
  const cache = new Map();
  const get = (col, row, depth = 0) => {
    if (depth > 12 || col < 0 || row < 0) return null;
    const key = `${col}:${row}`;
    if (cache.has(key)) return cache.get(key);
    const value = rawValue(rows, col, row);
    let out;
    if (value.startsWith('=') && value.length > 1) out = evaluate(value.slice(1), get, depth);
    else out = parseNumber(value);
    cache.set(key, out);
    return out;
  };
  return get;
}

function evalFunction(name, argText, get, depth) {
  const fn = String(name).toUpperCase();
  const numbers = [];
  for (const arg of String(argText).split(/[;,]/)) {
    const part = arg.trim();
    if (!part) continue;
    const range = part.match(/^\$?([A-Za-z]{1,3})\$?(\d{1,4})\s*:\s*\$?([A-Za-z]{1,3})\$?(\d{1,4})$/);
    if (range) {
      const c1 = colIndex(range[1]);
      const r1 = Number(range[2]) - 1;
      const c2 = colIndex(range[3]);
      const r2 = Number(range[4]) - 1;
      for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r += 1) {
        for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c += 1) {
          const value = get(c, r, depth + 1);
          if (value != null) numbers.push(value);
        }
      }
      continue;
    }
    const cell = part.match(/^\$?([A-Za-z]{1,3})\$?(\d{1,4})$/);
    if (cell) {
      const value = get(colIndex(cell[1]), Number(cell[2]) - 1, depth + 1);
      if (value != null) numbers.push(value);
      continue;
    }
    const num = parseNumber(part);
    if (num != null) numbers.push(num);
  }
  if (fn === 'COUNT') return numbers.length;
  if (!numbers.length) return 0;
  if (fn === 'AVERAGE' || fn === 'AVG') return numbers.reduce((a, b) => a + b, 0) / numbers.length;
  if (fn === 'MIN') return Math.min(...numbers);
  if (fn === 'MAX') return Math.max(...numbers);
  return numbers.reduce((a, b) => a + b, 0);
}

function evaluate(body, get, depth = 0) {
  if (depth > 12) return null;
  let expr = String(body || '').trim();
  if (!expr) return null;
  const fnRe = /\b(SUM|AVERAGE|AVG|MIN|MAX|COUNT)\s*\(([^()]*)\)/gi;
  let guard = 0;
  while (fnRe.test(expr) && guard < 40) {
    expr = expr.replace(fnRe, (match, name, args) => String(evalFunction(name, args, get, depth)));
    guard += 1;
  }
  expr = expr.replace(/\$?([A-Za-z]{1,3})\$?(\d{1,4})/g, (match, col, row) => {
    const value = get(colIndex(col), Number(row) - 1, depth + 1);
    return String(value ?? 0);
  });
  if (!/^[\d+\-*/().\s]+$/.test(expr)) return null;
  try {
    const result = Function(`"use strict"; return (${expr});`)();
    return Number.isFinite(result) ? result : null;
  } catch {
    return null;
  }
}

/** Nilai tampilan tiap sel (formula dievaluasi). */
export function computeGrid(rows) {
  const get = makeResolver(rows);
  const rowCount = rows.length;
  const grid = [];
  for (let r = 0; r < rowCount; r += 1) {
    const cols = rows[r]?.length || 0;
    const line = [];
    for (let c = 0; c < cols; c += 1) {
      const value = rawValue(rows, c, r);
      if (value.startsWith('=') && value.length > 1) {
        const result = get(c, r);
        line.push(result == null ? '#VALUE!' : String(Math.round(result * 10000) / 10000));
      } else {
        line.push(value);
      }
    }
    grid.push(line);
  }
  return grid;
}

export function formatNumber(value) {
  if (value == null || value === '' || Number.isNaN(Number(value))) return '';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(Number(value));
}

/* ------------------------------------------------------------------ *
 * Analisis kolom untuk tampilan spreadsheet "siap pakai"
 * ------------------------------------------------------------------ */

const CURRENCY_HEAD_RE = /(price|amount|cost|total|budget|rate|revenue|income|expense|balance|fund|investment|value|salary|fee|subtotal|\brp\b|\busd\b|harga|nominal|biaya|jumlah|anggaran|rab|tarif|omzet|pendapatan|pengeluaran|saldo|dana|investasi|nilai|gaji|honor|unit ?price)/i;
const CURRENCY_VALUE_RE = /^\s*(?:rp\.?|\$|usd)\s?[\d.,]+/i;
const STATUS_HEAD_RE = /(status|state|progress|payment|stage|phase|keadaan|progres|pembayaran|tahap)/i;

const BADGE_RULES = [
  { key: 'is-done', re: /\b(done|completed|complete|paid|lunas|approved|approve|active|achieved|achieved|selesai|beres|tuntas|disetujui|aktif|terpenuhi|tercapai|ok)\b/i },
  { key: 'is-progress', re: /\b(in progress|in-progress|ongoing|on.?going|pending|waiting|draft|planned|scheduled|proses|menunggu|berjalan|revisi|dalam proses|sebagian|rencana|terjadwal)\b/i },
  { key: 'is-blocked', re: /\b(blocked|not started|overdue|cancelled|canceled|rejected|failed|late|delayed|belum|batal|ditolak|tolak|gagal|terlambat|tidak ada|ditunda|kendala)\b/i },
];

/** Kelas badge status untuk sebuah nilai sel (atau `null`). */
export function statusBadgeClass(value) {
  const text = String(value ?? '').trim();
  if (!text || text.length > 40 || text.startsWith('=')) return null;
  for (const rule of BADGE_RULES) {
    if (rule.re.test(text)) return rule.key;
  }
  return null;
}

/** Format tampilan Rupiah: `750000` → `Rp 750,000`. */
export function formatRupiah(value) {
  const num = parseNumber(value);
  if (num == null) return String(value ?? '');
  return `Rp ${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(num)}`;
}

/**
 * Deteksi baris header, kolom mata uang, dan kolom status pada sebuah sheet
 * agar Live Preview bisa memformat angka & memberi badge warna.
 */
export function analyzeColumns(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const textOf = (cell) => {
    if (cell && typeof cell === 'object') return String(cell.value ?? '').trim();
    return String(cell ?? '').trim();
  };
  let headerRow = 0;
  for (let r = 0; r < Math.min(list.length, 8); r += 1) {
    const filled = (list[r] || []).filter((cell) => textOf(cell)).length;
    if (filled >= 2) { headerRow = r; break; }
  }
  const headers = (list[headerRow] || []).map(textOf);
  const colCount = Math.max(1, ...list.map((row) => (Array.isArray(row) ? row.length : 0)));
  const currencyCols = new Set();
  const statusCols = new Set();

  for (let c = 0; c < colCount; c += 1) {
    const head = headers[c] || '';
    const values = list.slice(headerRow + 1).map((row) => textOf(row?.[c])).filter(Boolean);
    if (CURRENCY_HEAD_RE.test(head) || values.some((value) => CURRENCY_VALUE_RE.test(value))) currencyCols.add(c);
    const badges = values.filter((value) => statusBadgeClass(value)).length;
    if (STATUS_HEAD_RE.test(head) || (values.length >= 2 && badges >= Math.ceil(values.length * 0.6))) statusCols.add(c);
  }

  return { headerRow, currencyCols, statusCols };
}

export function cellAt(rows, r, c) {
  const cell = rows?.[r]?.[c];
  if (cell && typeof cell === 'object') {
    return { value: String(cell.value ?? ''), style: cell.style && typeof cell.style === 'object' ? cell.style : {} };
  }
  return { value: String(cell ?? ''), style: {} };
}

/** Pastikan baris/kolom ada, lalu set satu sel. */
export function withCell(rows, r, c, patch) {
  const next = (Array.isArray(rows) ? rows : []).map((row) => (Array.isArray(row) ? row.map((cell) => ({ ...(cell || {}) })) : []));
  while (next.length <= r) next.push([]);
  while (next[r].length <= c) next[r].push({ value: '' });
  next[r][c] = { ...next[r][c], ...patch };
  return next;
}
