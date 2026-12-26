/**
 * Helper teks & angka yang dipakai bersama oleh skills loader, simulator,
 * normalizer dokumen, dan exporter.
 */

export function slugify(input, fallback = 'dokumen') {
  const slug = String(input || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || fallback;
}

export function clampText(value, max = 4000) {
  if (value == null) return '';
  const text = String(value).replace(/\r\n/g, '\n').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function splitLines(text) {
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

/** "Rp 15.000" | "15000" | "1,5" -> number (atau null jika tidak valid). */
export function parseNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  let s = value.replace(/[^\d.,-]/g, '').trim();
  if (!s || !/\d/.test(s)) return null;

  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (hasComma) {
    const parts = s.split(',');
    if (parts.length === 2 && parts[1].length !== 3) s = s.replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (hasDot) {
    const parts = s.split('.');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const rupiahFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

export function formatRupiah(value) {
  const n = parseNumber(value);
  if (n == null) return String(value ?? '');
  return rupiahFormatter.format(n).replace(/\u00a0/g, ' ');
}

export function formatNumber(value) {
  const n = parseNumber(value);
  if (n == null) return String(value ?? '');
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(n);
}

/** Bandingkan label longgar: "Nomor Surat" == "nomor_surat" == "No. Surat" */
export function sameLabel(a, b) {
  const norm = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  return x === y || x.includes(y) || y.includes(x);
}

export function titleCase(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

export function estimateTokens(text) {
  return Math.max(0, Math.ceil(String(text || '').length / 4));
}
