import { normalizeSection } from './document.js';
import { clampText } from './text.js';

/**
 * Lapisan format dokumen baru: fase percakapan (discovery → drafting →
 * refinement → complete) dan tiga tipe keluaran (docx / pptx / xlsx).
 *
 * Modul ini bebas dari dependensi Express/LLM supaya bisa dipakai bersama oleh
 * route chat, simulator, dan exporter. Semua fungsi normalisasi membatasi
 * ukuran data agar kolom JSON di `chat_sessions` tetap wajar.
 */

export const PHASES = ['discovery', 'drafting', 'refinement', 'complete'];
export const DOC_TYPES = ['docx', 'pptx', 'xlsx'];

export const QUICK_OPTIONS = ['Word (.docx)', 'PowerPoint (.pptx)', 'Excel (.xlsx)'];

export const DOC_TYPE_LABEL = {
  docx: 'Word (.docx)',
  pptx: 'PowerPoint (.pptx)',
  xlsx: 'Excel (.xlsx)',
};

const LIMITS = {
  inputChars: 2_000_000,
  html: 140_000,
  slides: 40,
  slideHtml: 24_000,
  sheets: 12,
  rows: 300,
  cols: 30,
  cell: 2_000,
  sections: 24,
};

const HEX_RE = /^#?[0-9a-fA-F]{6}$/;

const ALLOWED_TAGS = new Set([
  'p', 'div', 'span', 'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del',
  'br', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'blockquote',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'hr', 'a', 'code', 'pre',
]);

const STYLE_PROPS = new Set([
  'color', 'background-color', 'font-family', 'font-size', 'font-weight',
  'font-style', 'text-decoration', 'text-decoration-line', 'text-align', 'line-height',
  'border-left', 'padding', 'border-radius', 'width', 'vertical-align',
]);

/**
 * Class yang boleh bertahan (dipakai callout & badge status di Live Preview,
 * plus tata naskah resmi Indonesia: kop surat, garis ganda, tabel tanda tangan,
 * dan kotak penanda stempel).
 */
const ALLOWED_CLASSES = new Set([
  'manual-placeholder', 'ph', 'callout', 'badge',
  'kop', 'kop-rule', 'no-border', 'signature', 'stamp-box',
]);

const DANGEROUS_BLOCKS = /<\s*(script|style|iframe|object|embed|link|meta|svg|math|template)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;

/* ------------------------------------------------------------------ *
 * Utilitas kecil
 * ------------------------------------------------------------------ */

export function normalizePhase(value) {
  const phase = String(value || '').toLowerCase().trim();
  return PHASES.includes(phase) ? phase : null;
}

export function normalizeDocType(value) {
  const type = String(value || '').toLowerCase().trim();
  if (DOC_TYPES.includes(type)) return type;
  if (/^(word|doc)$/.test(type)) return 'docx';
  if (/^(ppt|powerpoint|presentation|slide)$/.test(type)) return 'pptx';
  if (/^(excel|xls|spreadsheet)$/.test(type)) return 'xlsx';
  return null;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function unescapeHtml(value) {
  return String(value ?? '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/gi, "'");
}

export function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function validHex(value, fallback = null) {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!HEX_RE.test(trimmed)) return fallback;
  return trimmed.startsWith('#') ? trimmed.toLowerCase() : `#${trimmed.toLowerCase()}`;
}

function cleanText(value, max = 200) {
  return clampText(String(value ?? '').replace(/\s+/g, ' ').trim(), max);
}

function clampNum(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function cleanFont(value, fallback) {
  const font = String(value || '').replace(/[<>;"'{}]/g, '').trim();
  return font && font.length <= 60 ? font : fallback;
}

function normalizeAlign(value, fallback = 'left') {
  const align = String(value || '').toLowerCase();
  return ['left', 'center', 'right', 'justify'].includes(align) ? align : fallback;
}

/* ------------------------------------------------------------------ *
 * Deteksi niat user: format file yang diminta / direkomendasikan
 * ------------------------------------------------------------------ */

const CHOICE_PATTERNS = [
  { type: 'xlsx', re: /\b(xlsx|excel|spreadsheet|google sheet|g-?sheet)\b/i },
  { type: 'pptx', re: /\b(pptx|ppt|powerpoint|power point)\b/i },
  { type: 'docx', re: /\b(docx|ms word|microsoft word|word)\b/i },
];

const SHORT_INTENT = [
  { type: 'xlsx', re: /\b(spreadsheet|tabel|sheet)\b/i },
  { type: 'pptx', re: /\b(slide|slides|presentasi|deck|paparan)\b/i },
];

/**
 * Format yang secara eksplisit dipilih/dikonfirmasi user. Dipakai sebagai gate
 * discovery → drafting. Kalimat permintaan panjang seperti "buatkan presentasi
 * pitching" TIDAK dianggap konfirmasi format; AI tetap harus bertanya dulu.
 * Jawaban data berlabel ("Nomor Surat: 041/...") juga tidak dianggap pilihan.
 */
export function detectDocTypeChoice(text) {
  const value = String(text || '').trim();
  if (!value) return null;
  for (const rule of CHOICE_PATTERNS) {
    if (rule.re.test(value)) return rule.type;
  }
  const words = value.split(/\s+/).filter(Boolean);
  if (!/[:=\n]/.test(value) && words.length <= 4 && value.length <= 28) {
    for (const rule of SHORT_INTENT) {
      if (rule.re.test(value)) return rule.type;
    }
  }
  return null;
}

const HINT_RULES = [
  { type: 'xlsx', re: /\b(xlsx|excel|spreadsheet|rekap(?:an)?|neraca|laba rugi|laporan keuangan|arus kas|tabel keuangan)\b/gi },
  { type: 'pptx', re: /\b(pptx|ppt|powerpoint|slide|deck|presentasi|paparan|pitching|pitch|keynote)\b/gi },
  { type: 'docx', re: /\b(docx|word|proposal|surat|dokumen|laporan|kontrak|mou|notulen|sop)\b/gi },
];

/** Rekomendasi format dari bahasa natural (beberapa sinyal → skor terbanyak). */
export function detectDocTypeHint(text, fallback = 'docx') {
  const value = String(text || '');
  const scores = { docx: 0, pptx: 0, xlsx: 0 };
  for (const rule of HINT_RULES) {
    const matches = value.match(rule.re);
    if (matches) scores[rule.type] += matches.length;
  }
  const priority = { xlsx: 2, pptx: 1, docx: 0 };
  const best = Object.entries(scores).sort((a, b) => b[1] - a[1] || priority[b[0]] - priority[a[0]])[0];
  if (!best || best[1] === 0) return normalizeDocType(fallback) || 'docx';
  return best[0];
}

/* ------------------------------------------------------------------ *
 * Sanitasi HTML rich text (dipakai untuk DOCX & isi slide)
 * ------------------------------------------------------------------ */

function sanitizeStyle(raw) {
  const out = [];
  for (const chunk of String(raw || '').split(';')) {
    const index = chunk.indexOf(':');
    if (index === -1) continue;
    const prop = chunk.slice(0, index).trim().toLowerCase();
    let value = chunk.slice(index + 1).trim().replace(/[<>"'{}]/g, '');
    if (!value || !STYLE_PROPS.has(prop)) continue;
    if (prop === 'color' || prop === 'background-color') {
      if (!/^#[0-9a-fA-F]{3,8}$|^rgba?\([\d\s.,%]+\)$|^[a-zA-Z]{3,20}$/.test(value)) continue;
    } else if (prop === 'font-size') {
      if (!/^\d{1,3}(\.\d+)?(px|pt|em|rem|%)$/.test(value)) continue;
    } else if (prop === 'font-family') {
      value = value.replace(/[^a-zA-Z0-9 ,\-]/g, '').trim();
      if (!value) continue;
    } else if (prop === 'text-align') {
      if (!['left', 'center', 'right', 'justify'].includes(value.toLowerCase())) continue;
    } else if (prop === 'text-decoration') {
      if (!/^(none|underline|line-through|underline line-through)$/.test(value.toLowerCase())) continue;
    } else if (prop === 'font-weight') {
      if (!/^(normal|bold|[1-9]00)$/.test(value.toLowerCase())) continue;
    } else if (prop === 'font-style') {
      if (!/^(normal|italic|oblique)$/.test(value.toLowerCase())) continue;
    } else if (prop === 'line-height') {
      if (!/^\d{1,2}(\.\d+)?$/.test(value)) continue;
    } else if (prop === 'border-left') {
      if (!/^\d{1,2}(px|pt)\s+solid\s+(#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,20})$/.test(value)) continue;
    } else if (prop === 'padding') {
      if (!/^\d{1,3}(px|pt|rem|em)( \d{1,3}(px|pt|rem|em)){0,3}$/.test(value)) continue;
    } else if (prop === 'border-radius') {
      if (!/^\d{1,3}(px|rem|%)$/.test(value)) continue;
    } else if (prop === 'width') {
      // Dipakai lebar kolom logo kop surat & kolom tanda tangan (mis. "16%").
      if (!/^\d{1,3}(\.\d+)?%$|^\d{1,3}(px|pt|rem|em)$/.test(value)) continue;
    } else if (prop === 'vertical-align') {
      if (!['top', 'middle', 'bottom', 'center', 'baseline'].includes(value.toLowerCase())) continue;
    }
    out.push(`${prop}: ${value}`);
  }
  return out.join('; ');
}

function parseAttributes(raw) {
  const attrs = {};
  const re = /([a-zA-Z_:][a-zA-Z0-9_:.-]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>`]+)))?/g;
  let match;
  while ((match = re.exec(String(raw || ''))) !== null) {
    const key = match[1].toLowerCase();
    attrs[key] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return attrs;
}

/** Bersihkan HTML dari LLM: hanya tag & atribut aman yang dipertahankan. */
export function sanitizeHtml(input, max = LIMITS.html) {
  let html = String(input || '').slice(0, max);
  if (!html.trim()) return '';
  html = html.replace(DANGEROUS_BLOCKS, '');
  html = html.replace(/<!--[\s\S]*?-->/g, '');
  html = html.replace(/<\s*\/?\s*(script|style|iframe|object|embed|link|meta|svg|math|template)[^>]*>/gi, '');

  html = html.replace(/<([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g, (match, tag, attrRaw) => {
    const name = tag.toLowerCase();
    if (!ALLOWED_TAGS.has(name)) return '';
    const attrs = parseAttributes(attrRaw);
    const keep = [];
    const style = sanitizeStyle(attrs.style);
    if (style) keep.push(`style="${escapeHtml(style)}"`);
    if (attrs.class) {
      const classes = attrs.class.toLowerCase().split(/\s+/).filter((item) => ALLOWED_CLASSES.has(item));
      if (classes.length) keep.push(`class="${classes.join(' ')}"`);
    }
    // Sel tabel boleh membawa colspan/rowspan (dipakai blok tanda tangan resmi Indonesia).
    if (name === 'td' || name === 'th') {
      const colspan = Number(attrs.colspan);
      if (Number.isInteger(colspan) && colspan > 1 && colspan <= 20) keep.push(`colspan="${colspan}"`);
      const rowspan = Number(attrs.rowspan);
      if (Number.isInteger(rowspan) && rowspan > 1 && rowspan <= 60) keep.push(`rowspan="${rowspan}"`);
    }
    if (name === 'a' && /^https?:\/\//i.test(attrs.href || '')) {
      keep.push(`href="${escapeHtml(attrs.href)}"`, 'rel="noreferrer noopener"');
    }
    return `<${name}${keep.length ? ` ${keep.join(' ')}` : ''}>`;
  });

  html = html.replace(/<\s*\/\s*([a-zA-Z][a-zA-Z0-9-]*)\s*>/g, (match, tag) => {
    const name = tag.toLowerCase();
    return ALLOWED_TAGS.has(name) ? `</${name}>` : '';
  });

  return html.trim();
}

/** HTML → teks polos (diselaraskan per blok agar tetap terbaca). */
export function htmlToText(input, max = 40_000) {
  const raw = String(input || '').slice(0, max);
  if (!raw.trim()) return '';
  const withBreaks = raw
    .replace(/<\s*(br|hr)\s*\/?>/gi, '\n')
    .replace(/<\s*\/\s*(p|div|li|h[1-6]|tr|blockquote|pre)\s*>/gi, '\n')
    .replace(/<\s*li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '');
  return unescapeHtml(withBreaks).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}


/* ------------------------------------------------------------------ *
 * Normalisasi payload dokumen (LLM / user manual / simulator)
 * ------------------------------------------------------------------ */

function normalizeRichStyle(style, defaults) {
  const src = style && typeof style === 'object' ? style : {};
  return {
    fontFamily: cleanFont(src.fontFamily || src.font, defaults.fontFamily),
    fontSize: clampNum(src.fontSize || src.size, 8, 96, defaults.fontSize),
    color: validHex(src.color, defaults.color),
    bold: Boolean(src.bold ?? src.b ?? defaults.bold),
    italic: Boolean(src.italic ?? src.i ?? defaults.italic),
    underline: Boolean(src.underline ?? src.u ?? defaults.underline),
    align: normalizeAlign(src.align, defaults.align),
  };
}

const SLIDE_TITLE_STYLE = {
  fontFamily: 'Shippori Antique B1',
  fontSize: 28,
  color: '#063737',
  align: 'left',
};
const SLIDE_BODY_STYLE = {
  fontFamily: 'Lexend',
  fontSize: 16,
  color: '#063737',
  align: 'left',
};

/** Layout slide yang didukung Live Preview Slideshow + exporter PPTX. */
export const SLIDE_LAYOUTS = ['cover', 'split', 'cards', 'kpi', 'timeline', 'closing', 'content'];
/** Transisi antar slide (dipakai slideshow & injeksi `<p:transition>`). */
export const SLIDE_TRANSITIONS = ['none', 'fade', 'slide-left', 'slide-up', 'zoom'];
/** Animasi masuk elemen per slide. */
export const SLIDE_ANIMATIONS = ['fade-in', 'rise-up', 'slide-in', 'pop'];

const LAYOUT_ALIAS = {
  cover: 'cover', sampul: 'cover', title: 'cover', hero: 'cover', opener: 'cover',
  split: 'split', 'two-column': 'split', 'two-columns': 'split', duakolom: 'split', kolom: 'split', comparison: 'split',
  cards: 'cards', card: 'cards', kartu: 'cards', grid: 'cards', features: 'cards', fitur: 'cards',
  kpi: 'kpi', stat: 'kpi', stats: 'kpi', angka: 'kpi', metric: 'kpi', metrics: 'kpi', highlight: 'kpi',
  timeline: 'timeline', steps: 'timeline', step: 'timeline', langkah: 'timeline', alur: 'timeline', roadmap: 'timeline',
  closing: 'closing', penutup: 'closing', thanks: 'closing', 'terima-kasih': 'closing', cta: 'closing', end: 'closing',
  content: 'content', isi: 'content', default: 'content', bullets: 'content', bullet: 'content', table: 'content', teks: 'content',
};

const TRANSITION_ALIAS = {
  none: 'none', off: 'none', tanpa: 'none', no: 'none',
  fade: 'fade', dissolve: 'fade', pudar: 'fade', lembut: 'fade',
  'slide-left': 'slide-left', slideleft: 'slide-left', left: 'slide-left', push: 'slide-left', geser: 'slide-left',
  'slide-up': 'slide-up', slideup: 'slide-up', up: 'slide-up', rising: 'slide-up', naik: 'slide-up',
  zoom: 'zoom', 'zoom-in': 'zoom', zoomin: 'zoom', scale: 'zoom', pop: 'zoom',
};

const ANIMATION_ALIAS = {
  'fade-in': 'fade-in', fadein: 'fade-in', fade: 'fade-in', pudar: 'fade-in', none: 'fade-in',
  'rise-up': 'rise-up', riseup: 'rise-up', rise: 'rise-up', up: 'rise-up', naik: 'rise-up',
  'slide-in': 'slide-in', slidein: 'slide-in', slide: 'slide-in', left: 'slide-in', geser: 'slide-in',
  pop: 'pop', 'pop-in': 'pop', popin: 'pop', zoom: 'pop', scale: 'pop', grow: 'pop',
};

function aliasOf(map, value, allowed, fallback) {
  const key = String(value ?? '').toLowerCase().trim().replace(/\s+/g, '-').replace(/_/g, '-');
  if (!key) return fallback;
  if (allowed.includes(key)) return key;
  return map[key] || fallback;
}

export function defaultLayoutFor({ index = 0, total = 0, title = '' } = {}) {
  if (index === 0) return 'cover';
  const plain = String(title ?? '').toLowerCase();
  if (/terima kasih|thank you|penutup|closing|kontak|hubungi kami/.test(plain)) return 'closing';
  if (total > 2 && index === total - 1 && /penutup|aksi|ajakan|cta/.test(plain)) return 'closing';
  return 'content';
}

export function defaultTransitionFor({ layout = 'content', index = 0 } = {}) {
  if (index === 0) return 'fade';
  if (layout === 'kpi') return 'zoom';
  if (layout === 'closing') return 'fade';
  return 'slide-left';
}

export function defaultAnimationFor({ layout = 'content' } = {}) {
  if (layout === 'kpi' || layout === 'cards') return 'pop';
  if (layout === 'timeline' || layout === 'split') return 'slide-in';
  return 'rise-up';
}

function normalizeSlides(input) {
  const slides = Array.isArray(input) ? input.slice(0, LIMITS.slides) : [];
  return slides.map((slide, index) => {
    const rawTitle = slide?.title ?? slide?.heading ?? '';
    const rawContent = slide?.content ?? slide?.body ?? slide?.points ?? '';
    let content;
    if (Array.isArray(rawContent)) {
      content = `<ul>${rawContent
        .slice(0, 30)
        .map((item) => `<li>${escapeHtml(String(item).slice(0, 800))}</li>`)
        .join('')}</ul>`;
    } else {
      content = sanitizeHtml(rawContent, LIMITS.slideHtml);
      if (!content && String(rawContent || '').trim()) content = `<p>${escapeHtml(String(rawContent).slice(0, 4000))}</p>`;
    }
    const titleHtml = sanitizeHtml(rawTitle, 4_000) || escapeHtml(cleanText(rawTitle, 200));
    const layout = aliasOf(
      LAYOUT_ALIAS,
      slide?.layout ?? slide?.type ?? slide?.variant,
      SLIDE_LAYOUTS,
      defaultLayoutFor({ index, total: slides.length, title: rawTitle }),
    );
    const transition = aliasOf(
      TRANSITION_ALIAS,
      slide?.transition ?? slide?.styles?.transition,
      SLIDE_TRANSITIONS,
      defaultTransitionFor({ layout, index }),
    );
    const animation = aliasOf(
      ANIMATION_ALIAS,
      slide?.animation ?? slide?.animation?.type ?? slide?.styles?.animation,
      SLIDE_ANIMATIONS,
      defaultAnimationFor({ layout }),
    );
    return {
      id: cleanText(slide?.id || `slide-${index + 1}`, 60) || `slide-${index + 1}`,
      title: titleHtml,
      content,
      layout,
      transition,
      animation,
      styles: {
        bgColor: validHex(slide?.styles?.bgColor || slide?.bgColor, '#f7f5f2'),
        titleStyle: normalizeRichStyle(slide?.styles?.titleStyle, { ...SLIDE_TITLE_STYLE, bold: true }),
        bodyStyle: normalizeRichStyle(slide?.styles?.bodyStyle, { ...SLIDE_BODY_STYLE, bold: false }),
      },
    };
  });
}

function normalizeCellStyle(style) {
  const src = style && typeof style === 'object' ? style : {};
  const out = {};
  if (src.bold) out.bold = true;
  if (src.italic) out.italic = true;
  if (src.underline) out.underline = true;
  if (src.fontSize != null) out.fontSize = clampNum(src.fontSize, 6, 48, 12);
  const color = validHex(src.color);
  if (color) out.color = color;
  const bg = validHex(src.bgColor || src.background);
  if (bg) out.bgColor = bg;
  if (src.align) out.align = normalizeAlign(src.align, 'left');
  return out;
}

function normalizeSheetRows(rows) {
  const list = Array.isArray(rows) ? rows.slice(0, LIMITS.rows) : [];
  return list.map((row) => {
    const cells = Array.isArray(row) ? row : (row && typeof row === 'object' ? Object.values(row) : []);
    return cells.slice(0, LIMITS.cols).map((cell) => {
      if (cell && typeof cell === 'object' && !Array.isArray(cell)) {
        const style = normalizeCellStyle(cell.style);
        return {
          value: clampText(String(cell.value ?? cell.formula ?? cell.text ?? ''), LIMITS.cell),
          ...(Object.keys(style).length ? { style } : {}),
        };
      }
      return { value: clampText(String(cell ?? ''), LIMITS.cell) };
    });
  });
}

function normalizeSheets(input) {
  const sheets = Array.isArray(input) ? input.slice(0, LIMITS.sheets) : [];
  return sheets.map((sheet, index) => ({
    id: cleanText(sheet?.id || `sheet-${index + 1}`, 60) || `sheet-${index + 1}`,
    name: cleanText(sheet?.name || sheet?.title || `Sheet ${index + 1}`, 40) || `Sheet ${index + 1}`,
    rows: normalizeSheetRows(sheet?.rows || sheet?.data),
    merges: normalizeMerges(sheet?.merges),
  }));
}

const MERGE_RE = /^[A-Za-z]{1,3}\d{1,5}:[A-Za-z]{1,3}\d{1,5}$/;

/** Rentang merge (`"A1:F1"`) untuk banner judul / KPI / header bergabung. */
function normalizeMerges(input) {
  if (!Array.isArray(input)) return [];
  return input
    .map((item) => String(item ?? '').trim().toUpperCase().replace(/\$/g, ''))
    .filter((item) => MERGE_RE.test(item))
    .slice(0, 40);
}

function normalizeSections(input) {
  if (!Array.isArray(input)) return [];
  return input.slice(0, LIMITS.sections).map(normalizeSection).filter(Boolean);
}


/* ------------------------------------------------------------------ *
 * Render dari `sections` (blueprint) ke tiga tipe keluaran
 * ------------------------------------------------------------------ */

function sectionTableHtml(table) {
  const columns = table?.columns || [];
  const rows = table?.rows || [];
  if (!columns.length) return '';
  const head = columns
    .map((col) => `<th style="border:1px solid #E8C9CF;padding:7px 9px;background:#063737;color:#ffffff;text-align:${normalizeAlign(col.align)}">${escapeHtml(col.label)}</th>`)
    .join('');
  const body = rows
    .map((row, index) => {
      const zebra = index % 2 === 1 ? 'background:#FBF9F6;' : '';
      return `<tr>${columns
        .map((col) => `<td style="border:1px solid #E8C9CF;padding:7px 9px;text-align:${normalizeAlign(col.align)};${zebra}">${escapeHtml(row?.[col.key] ?? '')}</td>`)
        .join('')}</tr>`;
    })
    .join('');
  const span = Math.max(1, columns.length - 1);
  const totals = (table?.totals || [])
    .map((total) => `<tr><td colspan="${span}" style="border:1px solid #E8C9CF;padding:7px 9px;text-align:right;background:#F7F5F2;font-weight:700">${escapeHtml(total.label || 'Total')}</td><td style="border:1px solid #E8C9CF;padding:7px 9px;text-align:right;background:#F7F5F2;font-weight:700">${escapeHtml(total.value || '')}</td></tr>`)
    .join('');
  const note = table?.note ? `<p><em>${escapeHtml(table.note)}</em></p>` : '';
  return `<table style="border-collapse:collapse;width:100%"><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${totals ? `<tfoot>${totals}</tfoot>` : ''}</table>${note}`;
}

function sectionContentHtml(section) {
  switch (section?.kind) {
    case 'kv':
      return `<blockquote class="callout" style="background-color:#F7F5F2;border-left:4px solid #A25524;padding:10px 14px">${(section.items || [])
        .map((item) => `<p style="margin:0 0 4px"><strong>${escapeHtml(item.label)}:</strong> ${escapeHtml(item.value)}</p>`)
        .join('')}</blockquote>`;
    case 'list':
      return `<ul>${(section.list || []).map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
    case 'table':
      return sectionTableHtml(section.table);
    case 'signature': {
      const sig = section.signature || {};
      const placeDate = [sig.place, sig.date].filter(Boolean).join(', ');
      const blocks = (sig.blocks?.length ? sig.blocks : [{ role: '', name: '' }])
        .map((block) => `<p><strong>${escapeHtml(block.role || '')}</strong></p><p><br></p><p><u>${escapeHtml(block.name || '')}</u></p>`)
        .join('');
      return `${placeDate ? `<p>${escapeHtml(placeDate)}</p>` : ''}${blocks}`;
    }
    case 'text':
    default:
      return (section.paragraphs || []).map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join('');
  }
}

export function sectionsToHtml(doc) {
  const parts = [];
  parts.push(`<h1>${escapeHtml(doc?.title || 'Dokumen')}</h1>`);
  if (doc?.subtitle) parts.push(`<p><em>${escapeHtml(doc.subtitle)}</em></p>`);
  parts.push('<hr>');
  let chapter = 0;
  for (const section of doc?.sections || []) {
    chapter += 1;
    parts.push(`<h2>${String(chapter).padStart(2, '0')} · ${escapeHtml(section.label || 'Bagian')}</h2>`);
    const content = sectionContentHtml(section);
    if (content) parts.push(content);
  }
  return sanitizeHtml(parts.join('\n')) || `<h1>${escapeHtml(doc?.title || 'Dokumen')}</h1>`;
}

export function sectionsToSlides(doc) {
  const slides = [{
    id: 'slide-1',
    layout: 'cover',
    transition: 'fade',
    animation: 'rise-up',
    title: escapeHtml(doc?.title || 'Dokumen'),
    content: doc?.subtitle ? `<p>${escapeHtml(doc.subtitle)}</p>` : '',
    styles: {
      bgColor: '#063737',
      titleStyle: normalizeRichStyle({ color: '#f7f5f2', fontSize: 34, bold: true, fontFamily: 'Shippori Antique B1' }, { ...SLIDE_TITLE_STYLE, bold: true }),
      bodyStyle: normalizeRichStyle({ color: '#e8c9cf', fontSize: 18, fontFamily: 'Lexend' }, { ...SLIDE_BODY_STYLE, bold: false }),
    },
  }];

  const SECTION_LAYOUT = { list: 'cards', kv: 'split', text: 'split', table: 'content', signature: 'content' };
  for (const section of doc?.sections || []) {
    if (slides.length >= LIMITS.slides) break;
    const content = sectionContentHtml(section);
    if (!content) continue;
    const label = section.label || 'Bagian';
    const layout = /penutup|terima kasih|closing/i.test(label)
      ? 'closing'
      : (SECTION_LAYOUT[section.kind] || 'content');
    slides.push({
      id: `slide-${slides.length + 1}`,
      layout,
      transition: defaultTransitionFor({ layout, index: slides.length }),
      animation: defaultAnimationFor({ layout }),
      title: escapeHtml(label),
      content,
      styles: {
        bgColor: layout === 'closing' ? '#063737' : '#f7f5f2',
        titleStyle: normalizeRichStyle(
          layout === 'closing' ? { color: '#f7f5f2' } : {},
          { ...SLIDE_TITLE_STYLE, bold: true },
        ),
        bodyStyle: normalizeRichStyle(
          layout === 'closing' ? { color: '#e8c9cf' } : {},
          { ...SLIDE_BODY_STYLE, bold: false },
        ),
      },
    });
  }
  return normalizeSlides(slides);
}


function sheetCell(value, style) {
  return { value: clampText(String(value ?? ''), LIMITS.cell), ...(style ? { style } : {}) };
}

function colLetter(index) {
  let n = Math.max(0, Number(index) || 0);
  let label = '';
  do {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return label;
}

/** Banner judul 2 baris (merge A1:x1 & A2:x2) — dipakai semua sheet hasil blueprint. */
function bannerRows(title, subtitle) {
  return [
    [sheetCell(title, { bold: true, fontSize: 16, color: '#ffffff', bgColor: '#063737', align: 'left' })],
    [sheetCell(subtitle || '', { italic: true, fontSize: 11, color: '#ffffff', bgColor: '#063737', align: 'left' })],
    [],
  ];
}

export function sectionsToSheets(doc) {
  const summaryHeader = [
    sheetCell('Bagian', { bold: true, bgColor: '#063737', color: '#ffffff', align: 'left', fontSize: 12 }),
    sheetCell('Ringkasan Isi', { bold: true, bgColor: '#063737', color: '#ffffff', align: 'left', fontSize: 12 }),
  ];
  const summary = [...bannerRows(doc?.title || 'Dokumen', doc?.subtitle || ''), summaryHeader];
  const tables = [];
  for (const section of doc?.sections || []) {
    if (section.kind === 'table' && section.table?.columns?.length) {
      tables.push(section);
      continue;
    }
    const plain = section.kind === 'kv'
      ? (section.items || []).map((item) => `${item.label}: ${item.value}`).join('\n')
      : section.kind === 'list'
        ? (section.list || []).join('\n')
        : section.kind === 'signature'
          ? [section.signature?.place, section.signature?.date, ...(section.signature?.blocks || []).map((b) => `${b.role} ${b.name}`)]
            .filter(Boolean).join('\n')
          : (section.paragraphs || []).join('\n');
    summary.push([sheetCell(section.label || 'Bagian', { bold: true, bgColor: '#F7F5F2', align: 'left' }), sheetCell(plain, { align: 'left' })]);
  }

  const sheets = [{
    id: 'sheet-1',
    name: 'Ringkasan',
    rows: normalizeSheetRows(summary),
    merges: ['A1:B1', 'A2:B2'],
  }];
  for (const section of tables.slice(0, LIMITS.sheets - 1)) {
    const columns = section.table.columns || [];
    const lastCol = colLetter(Math.max(0, columns.length - 1));
    const rows = [
      ...bannerRows(doc?.title || 'Dokumen', section.label || doc?.subtitle || ''),
      columns.map((col) => sheetCell(col.label, { bold: true, bgColor: '#063737', color: '#ffffff', align: normalizeAlign(col.align, 'left'), fontSize: 12 })),
      ...(section.table.rows || []).map((row) => columns.map((col) => sheetCell(row?.[col.key] ?? '', { align: normalizeAlign(col.align, 'left') }))),
    ];
    for (const total of section.table.totals || []) {
      rows.push([sheetCell(total.label || 'Total', { bold: true, bgColor: '#F7F5F2' }), sheetCell(total.value || '', { bold: true, bgColor: '#F7F5F2' })]);
    }
    sheets.push({
      id: `sheet-${sheets.length + 1}`,
      name: clampText(section.label || `Sheet ${sheets.length + 1}`, 40),
      rows: normalizeSheetRows(rows),
      merges: [`A1:${lastCol}1`, `A2:${lastCol}2`],
    });
  }
  return sheets;
}

/* ------------------------------------------------------------------ *
 * Normalisasi dokumen lengkap
 * ------------------------------------------------------------------ */

export function normalizeDocumentPayload(input, ctx = {}) {
  const src = input && typeof input === 'object' ? input : {};
  const docType = normalizeDocType(src.doc_type || src.docType || ctx.docType)
    || (src.docx ? 'docx' : src.pptx ? 'pptx' : src.xlsx ? 'xlsx' : null);
  const phase = normalizePhase(src.phase || ctx.phase) || (docType ? 'refinement' : 'discovery');
  const title = cleanText(src.title || ctx.title || 'Dokumen', 160) || 'Dokumen';
  const subtitle = src.subtitle === null
    ? null
    : cleanText(src.subtitle ?? ctx.subtitle ?? '', 200) || null;
  const sections = normalizeSections(src.sections);
  const base = {
    phase,
    doc_type: docType,
    title,
    subtitle,
    design: {
      style: cleanText(src.design?.style || 'formal-minimalis', 60) || 'formal-minimalis',
      accent: validHex(src.design?.accent, ctx.accent || '#063737'),
    },
    quick_options: phase === 'discovery'
      ? (Array.isArray(src.quick_options) && src.quick_options.length
        ? src.quick_options.slice(0, 4).map((item) => clampText(String(item), 40)).filter(Boolean)
        : QUICK_OPTIONS)
      : [],
    sections,
    docx: null,
    pptx: null,
    xlsx: null,
  };

  if (docType === 'docx') {
    let html = sanitizeHtml(src.docx?.html ?? src.html ?? ctx.html);
    if (!html) html = sectionsToHtml(base);
    // Dokumen resmi berkop sudah punya kepala dokumen sendiri (kop + garis ganda) —
    // jangan tambahkan blok sampul <h1> di atasnya.
    const officialLetterhead = /class="[^"]*\b(?:kop|signature)\b/i.test(html);
    if (!officialLetterhead && !/<h[1-3][\s>]/i.test(html)) html = `<h1>${escapeHtml(title)}</h1>\n${html}`;
    base.docx = { html };
  } else if (docType === 'pptx') {
    let slides = normalizeSlides(src.pptx?.slides ?? src.slides);
    if (!slides.length) slides = sectionsToSlides(base);
    base.pptx = { slides };
  } else if (docType === 'xlsx') {
    let sheets = normalizeSheets(src.xlsx?.sheets ?? src.sheets);
    if (!sheets.length) sheets = normalizeSheets(sectionsToSheets(base));
    base.xlsx = { sheets };
  }

  return base;
}

/** Dokumen ringan untuk fase discovery (belum ada draf). */
export function discoveryDocument({ skill, topic = null, title = null } = {}) {
  return {
    phase: 'discovery',
    doc_type: null,
    title: cleanText(title || skill?.name || 'Dokumen Baru', 160) || 'Dokumen Baru',
    subtitle: topic ? cleanText(topic, 200) : null,
    design: {
      style: 'formal-minimalis',
      accent: validHex(skill?.accent, '#063737'),
    },
    quick_options: QUICK_OPTIONS,
    sections: [],
    docx: null,
    pptx: null,
    xlsx: null,
  };
}

/** Bangun dokumen bertipe dari slot engine lokal (fallback simulator / LLM kosong). */
export function buildTypedDocumentFromSections({ skill, sectionsDocument, docType, phase = 'drafting' }) {
  const type = normalizeDocType(docType) || 'docx';
  return normalizeDocumentPayload(
    {
      phase,
      doc_type: type,
      title: sectionsDocument?.title || skill?.blueprint?.title || skill?.name || 'Dokumen',
      subtitle: sectionsDocument?.subtitle || null,
      design: sectionsDocument?.design || { accent: skill?.accent },
      sections: sectionsDocument?.sections || [],
    },
    { phase, docType: type, accent: skill?.accent },
  );
}


/* ------------------------------------------------------------------ *
 * Placeholder: label, strip, rekonsiliasi edit manual
 * ------------------------------------------------------------------ */

const PLACEHOLDER_TOKEN_RE = /\[ISI_MANUAL:\s*([^\]\n]*?)\s*\]/gi;
const SKIP_KEYS = new Set([
  'phase', 'doc_type', 'docType', 'design', 'quick_options', 'styles', 'titleStyle',
  'bodyStyle', 'style', 'accent', 'fontFamily', 'color', 'bgColor', 'align', 'id',
  'fontSize', 'bold', 'italic', 'underline',
]);

function hasTypedPayload(doc) {
  if (!doc || typeof doc !== 'object') return false;
  if (doc.doc_type === 'docx' && doc.docx?.html) return true;
  if (doc.doc_type === 'pptx' && Array.isArray(doc.pptx?.slides) && doc.pptx.slides.length) return true;
  if (doc.doc_type === 'xlsx' && Array.isArray(doc.xlsx?.sheets) && doc.xlsx.sheets.length) return true;
  return false;
}

function walkStrings(value, visit, options = {}, key = '') {
  if (value == null) return;
  if (typeof value === 'string') {
    visit(value, key);
    return;
  }
  if (typeof value !== 'object') return;
  if (Array.isArray(value)) {
    value.forEach((item) => walkStrings(item, visit, options, key));
    return;
  }
  for (const [childKey, child] of Object.entries(value)) {
    if (SKIP_KEYS.has(childKey)) continue;
    // `sections`/`subtitle` hanya metadata untuk dokumen legacy; dokumen
    // bertipe memakai html/slides/sheets sebagai sumber kebenaran.
    if (options.skipSections && (childKey === 'sections' || childKey === 'subtitle')) continue;
    walkStrings(child, visit, options, childKey);
  }
}

export function documentPlaceholderLabels(doc) {
  const seen = new Set();
  const labels = [];
  const options = { skipSections: hasTypedPayload(doc) };
  walkStrings(doc, (text) => {
    const re = new RegExp(PLACEHOLDER_TOKEN_RE.source, 'gi');
    let match;
    while ((match = re.exec(text)) !== null) {
      const label = match[1].trim();
      const key = label.toLowerCase();
      if (!label || seen.has(key)) continue;
      seen.add(key);
      labels.push(label);
    }
  }, options);
  return labels;
}

export function documentPlaceholderCount(doc) {
  let count = 0;
  const options = { skipSections: hasTypedPayload(doc) };
  walkStrings(doc, (text) => {
    const matches = text.match(new RegExp(PLACEHOLDER_TOKEN_RE.source, 'gi'));
    if (matches) count += matches.length;
  }, options);
  return count;
}

export function labelsMatch(a, b) {
  const left = String(a || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const right = String(b || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!left || !right) return false;
  if (left === right) return true;
  if (left.length >= 4 && right.length >= 4 && (left.includes(right) || right.includes(left))) return true;
  return false;
}

function replaceStringsDeep(value, replacer, options = {}) {
  if (typeof value === 'string') return replacer(value);
  if (Array.isArray(value)) return value.map((item) => replaceStringsDeep(item, replacer, options));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, child] of Object.entries(value)) {
      if (SKIP_KEYS.has(key) || (options.skipSections && (key === 'sections' || key === 'subtitle'))) {
        out[key] = child;
        continue;
      }
      out[key] = replaceStringsDeep(child, replacer, options);
    }
    return out;
  }
  return value;
}

export function stripPlaceholderLabels(doc, labels) {
  const targets = (labels || []).filter(Boolean);
  if (!targets.length) return doc;
  const clone = JSON.parse(JSON.stringify(doc || {}));
  const options = { skipSections: hasTypedPayload(clone) };
  return replaceStringsDeep(clone, (text) => {
    let next = text;
    for (const label of targets) {
      const re = new RegExp(`\\[ISI_MANUAL:\\s*${escapeRegExp(label)}\\s*\\]`, 'gi');
      next = next.replace(re, '');
    }
    return next;
  }, options);
}

/**
 * Bandingkan dokumen lama vs dokumen terbaru hasil edit manual user.
 * Slot yang placeholder-nya hilang (sudah diganti user) ditandai `done`
 * agar AI tidak menanyakannya lagi.
 */
export function reconcileManualPlaceholders({ prevDoc, nextDoc, checklist }) {
  const entries = Array.isArray(checklist) ? checklist : [];
  if (!prevDoc || !nextDoc) return { checklist: entries, resolvedLabels: [] };
  const prevLabels = documentPlaceholderLabels(prevDoc);
  const nextLabels = documentPlaceholderLabels(nextDoc);
  if (!prevLabels.length) return { checklist: entries, resolvedLabels: [] };
  const resolvedLabels = [];
  const nextChecklist = entries.map((entry) => {
    if (!entry || entry.status === 'done') return entry;
    const had = prevLabels.some((label) => labelsMatch(label, entry.label));
    const remains = nextLabels.some((label) => labelsMatch(label, entry.label));
    if (had && !remains) {
      resolvedLabels.push(entry.label);
      return { ...entry, status: 'done', manuallyFilled: true };
    }
    return entry;
  });
  return { checklist: nextChecklist, resolvedLabels };
}


/** Isi placeholder dengan nilai slot (dipakai simulator). */
export function applySlotValues(doc, updates) {
  const pairs = (updates || []).filter((item) => item && item.label && String(item.value ?? '').trim());
  if (!pairs.length) return doc;
  const clone = JSON.parse(JSON.stringify(doc || {}));
  const replaceText = (text, asHtml) => {
    let next = text;
    for (const pair of pairs) {
      const re = new RegExp(`\\[ISI_MANUAL:\\s*[^\\]]*${escapeRegExp(pair.label)}[^\\]]*\\]`, 'gi');
      const value = asHtml
        ? escapeHtml(pair.value).replace(/\r?\n/g, '<br>')
        : String(pair.value);
      next = next.replace(re, value);
    }
    return next;
  };
  const walk = (value, asHtml) => {
    if (typeof value === 'string') return replaceText(value, asHtml);
    if (Array.isArray(value)) return value.map((item) => walk(item, asHtml));
    if (value && typeof value === 'object') {
      const out = {};
      const skipSections = hasTypedPayload(clone);
      for (const [key, child] of Object.entries(value)) {
        if (SKIP_KEYS.has(key) || (skipSections && (key === 'sections' || key === 'subtitle'))) {
          out[key] = child;
          continue;
        }
        out[key] = walk(child, key === 'html' || key === 'content' || key === 'title');
      }
      return out;
    }
    return value;
  };
  return walk(clone, false);
}

/* ------------------------------------------------------------------ *
 * Ringkasan dokumen untuk prompt LLM (hemat token)
 * ------------------------------------------------------------------ */

/**
 * Potong HTML panjang di TENGAH (bukan di ekor), supaya kop surat di awal dan
 * blok tanda tangan di akhir tetap terlihat AI pada fase refinement.
 */
function clampHtmlMiddle(value, max = 12_000) {
  const html = String(value || '');
  if (html.length <= max) return html;
  const marker = '\n<!-- bagian tengah dokumen dipotong agar hemat token -->\n';
  const budget = Math.max(400, max - marker.length);
  const head = Math.floor(budget * 0.6);
  return `${html.slice(0, head)}${marker}${html.slice(-(budget - head))}`;
}

export function compactDocumentForPrompt(doc) {
  if (!doc || typeof doc !== 'object') return null;
  const out = {
    phase: doc.phase || null,
    doc_type: doc.doc_type || null,
    title: doc.title || null,
    subtitle: doc.subtitle || null,
  };
  if (doc.doc_type === 'docx') {
    const html = String(doc.docx?.html || '');
    out.docx = { html: clampHtmlMiddle(html) };
  } else if (doc.doc_type === 'pptx') {
    out.pptx = {
      slides: (doc.pptx?.slides || []).slice(0, 18).map((slide) => ({
        id: slide.id,
        layout: slide.layout,
        transition: slide.transition,
        animation: slide.animation,
        title: clampText(htmlToText(slide.title), 160),
        content: clampText(htmlToText(slide.content), 900),
        styles: slide.styles,
      })),
    };
  } else if (doc.doc_type === 'xlsx') {
    out.xlsx = {
      sheets: (doc.xlsx?.sheets || []).slice(0, 6).map((sheet) => ({
        id: sheet.id,
        name: sheet.name,
        merges: sheet.merges || [],
        rows: (sheet.rows || []).slice(0, 40).map((row) => row.slice(0, 12).map((cell) => cell?.value ?? '')),
      })),
    };
  }
  if (!hasTypedPayload(doc) && Array.isArray(doc.sections) && doc.sections.length) {
    out.sections = doc.sections.slice(0, LIMITS.sections);
  }
  return out;
}

