/**
 * Utilitas slide untuk Live Preview PPTX + Slideshow.
 *
 * Satu sumber kebenaran untuk:
 * - daftar pilihan layout / transisi / animasi (dipakai dropdown toolbar),
 * - parsing HTML isi slide menjadi item teks (bullet/langkah) + tabel,
 * - ekstraksi angka KPI ("95% — Kepuasan Klien"),
 * - varian Framer Motion untuk transisi slide dan animasi elemen.
 */

export const SLIDE_LAYOUTS = [
  { value: 'content', label: 'Content' },
  { value: 'cover', label: 'Cover' },
  { value: 'split', label: 'Split' },
  { value: 'cards', label: 'Cards' },
  { value: 'kpi', label: 'KPI' },
  { value: 'timeline', label: 'Timeline' },
  { value: 'closing', label: 'Closing' },
];

export const SLIDE_TRANSITIONS = [
  { value: 'none', label: 'None' },
  { value: 'fade', label: 'Fade' },
  { value: 'slide-left', label: 'Slide left' },
  { value: 'slide-up', label: 'Slide up' },
  { value: 'zoom', label: 'Zoom' },
];

export const SLIDE_ANIMATIONS = [
  { value: 'fade-in', label: 'Fade in' },
  { value: 'rise-up', label: 'Rise up' },
  { value: 'slide-in', label: 'Slide in' },
  { value: 'pop', label: 'Pop' },
];

export const LAYOUT_LABEL = Object.fromEntries(SLIDE_LAYOUTS.map((option) => [option.value, option.label]));

export const TRANSITION_LABEL = Object.fromEntries(SLIDE_TRANSITIONS.map((option) => [option.value, option.label]));

export const ANIMATION_LABEL = Object.fromEntries(SLIDE_ANIMATIONS.map((option) => [option.value, option.label]));

/** Layout default mengikuti posisi & judul slide (mirror backend). */
export function defaultLayout(index, total, title = '') {
  if (index === 0) return 'cover';
  const plain = String(title || '').toLowerCase();
  if (/thank you|terima kasih|penutup|closing|kontak|contact|hubungi kami|reach us/.test(plain)) return 'closing';
  if (total > 2 && index === total - 1 && /penutup|aksi|ajakan|cta|call to action/.test(plain)) return 'closing';
  return 'content';
}

export function defaultTransition(layout, index) {
  if (index === 0) return 'fade';
  if (layout === 'kpi') return 'zoom';
  if (layout === 'closing') return 'fade';
  return 'slide-left';
}

export function defaultAnimation(layout) {
  if (layout === 'kpi' || layout === 'cards') return 'pop';
  if (layout === 'timeline' || layout === 'split') return 'slide-in';
  return 'rise-up';
}

function plainText(html) {
  return String(html ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Pecah isi slide (HTML) menjadi item teks + tabel opsional. */
export function parseSlideContent(html) {
  const items = [];
  let table = null;
  if (typeof document === 'undefined') return { items, table };
  const container = document.createElement('div');
  container.innerHTML = String(html || '');

  for (const tableEl of container.querySelectorAll('table')) {
    const rows = [];
    for (const tr of tableEl.querySelectorAll('tr')) {
      const cells = [...tr.querySelectorAll('th,td')].map((cell) => (cell.textContent || '').trim());
      if (cells.some(Boolean)) rows.push(cells);
    }
    if (rows.length) table = { rows };
    break;
  }

  const walk = (parent, ordered = false) => {
    for (const node of parent.children) {
      const tag = node.tagName.toLowerCase();
      if (tag === 'ul' || tag === 'ol') {
        walk(node, tag === 'ol');
        continue;
      }
      if (tag === 'table') continue;
      if (tag === 'li') {
        const text = plainText(node.innerHTML);
        if (text) items.push({ text, ordered, bullet: !ordered, html: node.innerHTML });
        continue;
      }
      if (['p', 'h1', 'h2', 'h3', 'h4', 'blockquote'].includes(tag)) {
        const text = plainText(node.innerHTML);
        if (text) items.push({ text, ordered: false, bullet: false, html: node.innerHTML });
        continue;
      }
      if (tag === 'div' && node.children.length) {
        walk(node, ordered);
        continue;
      }
      const text = plainText(node.innerHTML || '');
      if (text) items.push({ text, ordered: false, bullet: false, html: node.innerHTML });
    }
  };
  walk(container, false);
  return { items, table };
}

export const STAT_PATTERNS = [
  /Rp\.?\s?\d[\d.,]*\s?(?:jt|juta|rb|ribu|m|miliar|k|b|bn|million|billion)?/i,
  /\$\s?\d[\d.,]*/, 
  /\d+[.,]?\d*\s?%/,
  /\d+[.,]?\d*\s?(?:bulan|minggu|hari|tahun|jam|menit|orang|peserta|unit|kali|item|poin|produk|klien|proyek|month|week|day|year|hour|minute|people|participants|items|points|products|clients|projects)\b/i,
];

/** Ambil pasangan angka besar + label dari satu item teks. */
export function extractStat(text) {
  const value = String(text || '').trim();
  if (!value) return null;
  for (const re of STAT_PATTERNS) {
    const match = value.match(re);
    if (!match) continue;
    const stat = match[0].trim();
    const label = value
      .replace(match[0], ' ')
      .replace(/^[\s:—–\-|·()]+|[\s:—–\-|·()]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!label) continue;
    return { stat, label };
  }
  return null;
}

export function statPairs(items) {
  return items.map((item) => extractStat(item.text)).filter(Boolean).slice(0, 3);
}

/* ------------------------------------------------------------------ *
 * Framer Motion variants
 * ------------------------------------------------------------------ */

export const slideTransitionVariants = {
  none: {
    initial: { opacity: 1 },
    animate: { opacity: 1, transition: { duration: 0 } },
    exit: { opacity: 0, transition: { duration: 0.12 } },
  },
  fade: {
    initial: { opacity: 0 },
    animate: { opacity: 1, transition: { duration: 0.42, ease: 'easeOut' } },
    exit: { opacity: 0, transition: { duration: 0.24, ease: 'easeIn' } },
  },
  'slide-left': {
    initial: { opacity: 0.35, x: '8%' },
    animate: { opacity: 1, x: 0, transition: { duration: 0.46, ease: [0.22, 0.61, 0.36, 1] } },
    exit: { opacity: 0.2, x: '-6%', transition: { duration: 0.26, ease: 'easeIn' } },
  },
  'slide-up': {
    initial: { opacity: 0.35, y: '10%' },
    animate: { opacity: 1, y: 0, transition: { duration: 0.46, ease: [0.22, 0.61, 0.36, 1] } },
    exit: { opacity: 0.2, y: '-6%', transition: { duration: 0.26, ease: 'easeIn' } },
  },
  zoom: {
    initial: { opacity: 0, scale: 0.9 },
    animate: { opacity: 1, scale: 1, transition: { duration: 0.44, ease: [0.22, 0.61, 0.36, 1] } },
    exit: { opacity: 0, scale: 1.04, transition: { duration: 0.24, ease: 'easeIn' } },
  },
};

export const elementAnimations = {
  'fade-in': {
    hidden: { opacity: 0 },
    show: { opacity: 1 },
  },
  'rise-up': {
    hidden: { opacity: 0, y: 26 },
    show: { opacity: 1, y: 0 },
  },
  'slide-in': {
    hidden: { opacity: 0, x: -34 },
    show: { opacity: 1, x: 0 },
  },
  pop: {
    hidden: { opacity: 0, scale: 0.9 },
    show: { opacity: 1, scale: 1 },
  },
};

/**
 * Props Framer Motion untuk satu elemen: varian sesuai `animation`
 * + jeda bertahap (stagger) berdasarkan urutan elemen.
 */
export function elementMotion(animation, order = 0, base = 0.08) {
  const variants = elementAnimations[animation] || elementAnimations['rise-up'];
  return {
    variants,
    initial: 'hidden',
    animate: 'show',
    transition: {
      duration: animation === 'pop' ? 0.36 : 0.42,
      delay: base + order * 0.09,
      ease: animation === 'pop' ? [0.34, 1.56, 0.64, 1] : [0.22, 0.61, 0.36, 1],
    },
  };
}

