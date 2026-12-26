/**
 * Token desain bersama untuk tiga exporter (DOCX / PPTX / XLSX).
 * Palet default mengikuti "Midcentury Touch" yang dipakai UI HelpurWork
 * (lihat `frontend/src/index.css`): teal `#063737`, rust `#A25524`,
 * olive `#808000`, blush `#E8C9CF`, kertas `#F7F5F2`.
 *
 * Warna aksen bisa diubah user lewat `document.design.accent`, sedangkan
 * warna lain tetap mengikuti palet agar hasil tiga format selalu konsisten.
 */

export const PALETTE = {
  ink: '063737',
  muted: '4A5D5D',
  accent: 'A25524',
  olive: '808000',
  blush: 'E8C9CF',
  paper: 'F7F5F2',
  stripe: 'FBF9F6',
  line: 'F1E6E3',
  white: 'FFFFFF',
  red: 'DC2626',
  redBg: 'FEE2E2',
  // Tint lembut untuk badge status (dipakai XLSX + PPTX)
  okBg: 'EDF0D6',
  okFg: '5C5C00',
  warnBg: 'F8E7DA',
  warnFg: '8A4318',
  badBg: 'FCE4E4',
  badFg: '991B1B',
};

/** `#0af` / `0af` / `#0AFFAA` → `0AFFAA`; selain itu fallback. */
export function hexOf(value, fallback = null) {
  const raw = String(value ?? '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(raw)) return raw.toUpperCase();
  if (/^[0-9a-fA-F]{3}$/.test(raw)) return raw.split('').map((ch) => ch + ch).join('').toUpperCase();
  return fallback;
}

/** Campur `base` ke arah `target` sebanyak `weight` (0–1) → hex 6 digit. */
export function mixHex(base, target, weight) {
  const a = hexOf(base, PALETTE.ink);
  const b = hexOf(target, PALETTE.white);
  const w = Math.min(1, Math.max(0, Number(weight) || 0));
  const part = (offset) => {
    const left = parseInt(a.slice(offset, offset + 2), 16);
    const right = parseInt(b.slice(offset, offset + 2), 16);
    const mixed = Math.round(left * (1 - w) + right * w);
    return mixed.toString(16).padStart(2, '0');
  };
  return `${part(0)}${part(2)}${part(4)}`.toUpperCase();
}

/** Tint sangat lembut dari sebuah warna (mis. `tint('808000', 0.85)`). */
export function tintOf(color, weight = 0.85) {
  return mixHex(color, PALETTE.white, weight);
}

/** Palet siap pakai untuk sebuah dokumen (aksen mengikuti preferensi user). */
export function paletteFor(document) {
  const accent = hexOf(document?.design?.accent, PALETTE.accent);
  return {
    ...PALETTE,
    accent,
    accentSoft: tintOf(accent, 0.88),
  };
}

/* ------------------------------------------------------------------ *
 * Badge status (dipakai XLSX; bisa juga untuk PPTX)
 * ------------------------------------------------------------------ */

const BADGE_RULES = [
  { key: 'done', re: /\b(selesai|lunas|done|beres|tuntas|disetujui|approved|approve|aktif|terpenuhi|tercapai|ok)\b/i },
  { key: 'progress', re: /\b(proses|pending|menunggu|berjalan|on.?going|revisi|dalam proses|sebagian|draft|rencana|scheduled|terjadwal)\b/i },
  { key: 'blocked', re: /\b(belum|batal|ditolak|tolak|gagal|terlambat|tidak ada|ditunda|kendala|blocked|overdue)\b/i },
];

/** Kembalikan `{ key, bg, fg }` untuk sebuah teks status, atau `null`. */
export function statusBadge(value) {
  const text = String(value ?? '').trim();
  if (!text || text.length > 40 || /^[=]/.test(text)) return null;
  for (const rule of BADGE_RULES) {
    if (!rule.re.test(text)) continue;
    if (rule.key === 'done') return { key: 'done', bg: PALETTE.okBg, fg: PALETTE.okFg };
    if (rule.key === 'progress') return { key: 'progress', bg: PALETTE.warnBg, fg: PALETTE.warnFg };
    return { key: 'blocked', bg: PALETTE.badBg, fg: PALETTE.badFg };
  }
  return null;
}

export const BADGE_LABEL = { done: 'Selesai', progress: 'Proses', blocked: 'Belum' };
