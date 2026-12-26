import { parse } from 'node-html-parser';
import {
  AlignmentType,
  BorderStyle,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import { PLACEHOLDER_RE } from '../document.js';
import { unescapeHtml } from '../documentFormats.js';

/**
 * Konversi HTML rich-text (editor Live Preview / output LLM) menjadi node
 * `docx`: blok sampul beraksen, callout (blockquote), pemisah bab (hr),
 * heading bernomor, list, tabel profesional (header solid + zebra striping +
 * angka rata kanan), serta inline bold/italic/underline/strikethrough/warna/
 * font/size. Placeholder [ISI_MANUAL: ...] selalu merah.
 */

const FONT_BODY = 'Lexend';
const FONT_DISPLAY = 'Shippori Antique B1';

const C = {
  ink: '063737',
  muted: '4A5D5D',
  accent: 'A25524',
  blush: 'E8C9CF',
  paper: 'F7F5F2',
  stripe: 'FBF9F6',
  white: 'FFFFFF',
  red: 'DC2626',
  redBg: 'FEE2E2',
  stamp: '9AA3A3',
};

const BLOCK_TAGS = new Set(['p', 'div', 'h1', 'h2', 'h3', 'h4', 'li', 'blockquote', 'pre']);
const MAX_RUNS = 6000;

/**
 * Tata naskah resmi Indonesia: tabel berkop (`.kop`), blok metadata (`.no-border`),
 * dan tabel tanda tangan (`.signature`) tidak memakai garis tabel dan tidak di-zebra.
 */
const BORDERLESS_TABLE_CLASSES = ['signature', 'kop', 'no-border', 'borderless'];
const STAMP_BOX_CLASS = 'stamp-box';

const NONE_BORDER = { style: BorderStyle.NONE, size: 0, color: 'auto' };
const STAMP_BORDERS = {
  top: { style: BorderStyle.DASH_SMALL_GAP, size: 6, color: '9AA3A3', space: 6 },
  bottom: { style: BorderStyle.DASH_SMALL_GAP, size: 6, color: '9AA3A3', space: 6 },
  left: { style: BorderStyle.DASH_SMALL_GAP, size: 6, color: '9AA3A3', space: 6 },
  right: { style: BorderStyle.DASH_SMALL_GAP, size: 6, color: '9AA3A3', space: 6 },
};

function classTokens(el) {
  return String(el?.getAttribute?.('class') || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

function hasClass(el, names) {
  const wanted = Array.isArray(names) ? names : [names];
  return classTokens(el).some((token) => wanted.includes(token));
}

function verticalAlignOf(value, fallback = VerticalAlign.TOP) {
  const align = String(value || '').toLowerCase();
  if (align === 'middle' || align === 'center') return VerticalAlign.CENTER;
  if (align === 'bottom') return VerticalAlign.BOTTOM;
  if (align === 'top') return VerticalAlign.TOP;
  return fallback;
}

/** "16%" → 16 (persen), nilai lain → null. */
function percentOf(value) {
  const match = String(value || '').match(/^(\d{1,3}(?:\.\d+)?)%$/);
  if (!match) return null;
  const num = Number(match[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.min(100, Math.round(num));
}

function hexOf(value, fallback = null) {
  if (!value) return fallback;
  const raw = String(value).trim();
  const named = { white: 'FFFFFF', black: '000000', red: 'DC2626', teal: '063737', transparent: null };
  const lower = raw.toLowerCase();
  if (named[lower] !== undefined) return named[lower];
  const match = raw.match(/^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
  if (!match) return fallback;
  let hex = match[1];
  if (hex.length === 3) hex = hex.split('').map((ch) => ch + ch).join('');
  return hex.toUpperCase();
}

function pxToHalfPoints(value) {
  const match = String(value || '').match(/^(\d{1,3}(?:\.\d+)?)(px|pt|em|rem|%)?$/i);
  if (!match) return null;
  const num = Number(match[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  const unit = (match[2] || 'px').toLowerCase();
  const px = unit === 'pt' ? num * 1.333 : unit === 'em' || unit === 'rem' ? num * 16 : num;
  return Math.min(96, Math.max(8, Math.round(px * 1.5)));
}

function parseStyleAttr(styleAttr) {
  const out = {};
  for (const chunk of String(styleAttr || '').split(';')) {
    const index = chunk.indexOf(':');
    if (index === -1) continue;
    const prop = chunk.slice(0, index).trim().toLowerCase();
    const value = chunk.slice(index + 1).trim();
    if (!prop || !value) continue;
    if (prop === 'color') out.color = hexOf(value);
    else if (prop === 'background-color' || prop === 'background') out.bg = hexOf(value);
    else if (prop === 'font-family') out.font = value.split(',')[0].replace(/["']/g, '').trim().slice(0, 60);
    else if (prop === 'font-size') {
      const size = pxToHalfPoints(value);
      if (size) out.size = size;
    } else if (prop === 'font-weight') {
      if (/bold|[6-9]00/.test(value.toLowerCase())) out.bold = true;
    } else if (prop === 'font-style') {
      if (/italic|oblique/.test(value.toLowerCase())) out.italic = true;
    } else if (prop === 'text-decoration' || prop === 'text-decoration-line') {
      if (/underline/.test(value.toLowerCase())) out.underline = true;
      if (/line-through/.test(value.toLowerCase())) out.strike = true;
    } else if (prop === 'text-align') {
      out.align = value.toLowerCase();
    } else if (prop === 'vertical-align') {
      out.valign = value.toLowerCase();
    } else if (prop === 'width') {
      out.width = value;
    }
  }
  return out;
}

function elementStyle(el, tag) {
  const style = parseStyleAttr(el.getAttribute('style'));
  if (tag === 'strong' || tag === 'b') style.bold = true;
  if (tag === 'em' || tag === 'i') style.italic = true;
  if (tag === 'u') style.underline = true;
  if (tag === 's' || tag === 'strike' || tag === 'del') style.strike = true;
  if (tag === 'code' || tag === 'pre') style.font = style.font || 'Courier New';
  if (tag === 'h1') Object.assign(style, { font: FONT_DISPLAY, size: 40, bold: true });
  else if (tag === 'h2') Object.assign(style, { font: FONT_DISPLAY, size: 32, bold: true });
  else if (tag === 'h3') Object.assign(style, { size: 26, bold: true });
  else if (tag === 'h4') Object.assign(style, { size: 24, bold: true });
  const alignAttr = el.getAttribute('align');
  if (alignAttr && !style.align) style.align = alignAttr.toLowerCase();
  return style;
}

function alignOf(value) {
  if (value === 'center') return AlignmentType.CENTER;
  if (value === 'right') return AlignmentType.RIGHT;
  if (value === 'justify' || value === 'both') return AlignmentType.BOTH;
  return AlignmentType.LEFT;
}

function nodeText(node) {
  return unescapeHtml(node.rawText ?? node.text ?? '');
}

/** Kumpulkan potongan teks beserta gayanya dari sebuah elemen inline/block. */
function collectRuns(node, style, runs) {
  if (runs.length > MAX_RUNS) return;
  for (const child of node.childNodes) {
    if (child.nodeType === 3) {
      const text = nodeText(child);
      if (text) runs.push({ text, style });
      continue;
    }
    if (child.nodeType !== 1) continue;
    const tag = (child.rawTagName || '').toLowerCase();
    if (!tag) continue;
    if (tag === 'br') {
      runs.push({ br: true });
      continue;
    }
    if (tag === 'table') {
      runs.push({ text: ` ${child.text || ''} `, style });
      continue;
    }
    const patch = elementStyle(child, tag);
    const nextStyle = { ...style, ...patch };
    if (tag === 'span' && /(?:^|\s)badge(?:\s|$)/.test(child.getAttribute('class') || '')) {
      nextStyle.badge = true;
    }
    if (BLOCK_TAGS.has(tag)) {
      runs.push({ br: true });
      collectRuns(child, nextStyle, runs);
      runs.push({ br: true });
      continue;
    }
    collectRuns(child, nextStyle, runs);
  }
}

function textRunStyle(style) {
  const badge = Boolean(style.badge);
  return {
    font: style.font || FONT_BODY,
    size: style.size || 21,
    bold: badge ? true : Boolean(style.bold),
    italics: Boolean(style.italic),
    strike: Boolean(style.strike),
    underline: style.underline ? { type: 'single' } : undefined,
    color: hexOf(style.color, C.ink),
    shading: style.bg
      ? { type: ShadingType.CLEAR, color: 'auto', fill: style.bg }
      : badge
        ? { type: ShadingType.CLEAR, color: 'auto', fill: C.blush }
        : undefined,
  };
}

function makeRuns(runs, base = {}) {
  const out = [];
  for (const run of runs) {
    if (run.br) {
      out.push(new TextRun({ break: 1 }));
      continue;
    }
    const style = { ...base, ...run.style };
    const value = String(run.text ?? '');
    if (!value) continue;
    const re = new RegExp(PLACEHOLDER_RE.source, 'g');
    let lastIndex = 0;
    let match;
    while ((match = re.exec(value)) !== null) {
      if (match.index > lastIndex) {
        out.push(new TextRun({ ...textRunStyle(style), text: value.slice(lastIndex, match.index) }));
      }
      out.push(new TextRun({
        ...textRunStyle(style),
        text: match[0],
        bold: true,
        color: C.red,
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: C.redBg },
      }));
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < value.length) out.push(new TextRun({ ...textRunStyle(style), text: value.slice(lastIndex) }));
  }
  if (!out.length) out.push(new TextRun({ ...textRunStyle(base), text: '' }));
  return out;
}

function paragraphFromRuns(block) {
  const style = block.style || {};
  const heading = block.heading;
  const base = heading === 'h1'
    ? { font: FONT_DISPLAY, size: 40, bold: true, color: C.ink }
    : heading === 'h2'
      ? { font: FONT_DISPLAY, size: 30, bold: true, color: C.ink }
      : heading === 'h3' || heading === 'h4'
        ? { size: 26, bold: true, color: C.ink }
        : {};
  const isList = block.listType === 'bullet' || block.listType === 'number';
  const runs = [];
  if (isList) {
    runs.push({
      text: block.listType === 'number' ? `${block.listIndex || 1}.  ` : '•  ',
      style: { ...base, bold: true, color: C.accent },
    });
  }
  runs.push(...block.runs);

  const options = {
    alignment: alignOf(style.align || block.align),
    spacing: {
      before: heading === 'h1' ? 120 : heading ? 280 : 0,
      after: heading ? 140 : isList ? 80 : 140,
      line: heading === 'h1' ? 340 : 300,
    },
    indent: isList ? { left: 360, hanging: 240 } : undefined,
    children: makeRuns(runs, base),
  };

  // Blok sampul: accent bar kiri + latar kertas lembut (setara template agensi).
  if (heading === 'h1') {
    options.spacing = { before: 60, after: 220, line: 340 };
    options.border = { left: { style: BorderStyle.SINGLE, size: 24, color: C.accent, space: 12 } };
    options.shading = { type: ShadingType.CLEAR, color: 'auto', fill: C.paper };
    options.indent = { left: 260, right: 220 };
  } else if (heading === 'h2') {
    // Judul bab tegas dengan garis pemisah tipis elegan.
    options.spacing = { before: 360, after: 180, line: 320 };
    options.border = { bottom: { style: BorderStyle.SINGLE, size: 8, color: C.blush, space: 6 } };
  }

  // Kotak penanda ruang tanda tangan & stempel (teks abu-abu miring di kotak putus-putus).
  if (block.stamp) {
    options.alignment = AlignmentType.CENTER;
    options.spacing = { before: 80, after: 160, line: 300 };
    options.indent = undefined;
    options.border = STAMP_BORDERS;
  }

  return new Paragraph(options);
}

function convertList(listEl, ordered, out) {
  let index = 0;
  for (const child of listEl.childNodes) {
    if (child.nodeType !== 1) continue;
    const tag = (child.rawTagName || '').toLowerCase();
    if (tag === 'ul' || tag === 'ol') {
      convertList(child, tag === 'ol', out);
      continue;
    }
    if (tag !== 'li') continue;
    index += 1;
    const runs = [];
    collectRuns(child, elementStyle(child, 'li'), runs);
    out.push(paragraphFromRuns({
      runs,
      style: elementStyle(child, 'li'),
      listType: ordered ? 'number' : 'bullet',
      listIndex: index,
    }));
  }
}


function looksNumeric(value) {
  const text = String(value ?? '').trim();
  if (!text || text.length > 28) return false;
  return /\d/.test(text) && /^(rp\.?\s*)?-?[\d][\d.,\s%]*$/i.test(text);
}

/** Kotak callout: latar tint tipis + border kiri tebal aksen. */
function calloutBox(paragraphs) {
  const none = { style: BorderStyle.NONE, size: 0, color: 'auto' };
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: none,
      bottom: none,
      right: none,
      insideHorizontal: none,
      insideVertical: none,
      left: { style: BorderStyle.SINGLE, size: 24, color: C.accent },
    },
    rows: [new TableRow({
      children: [new TableCell({
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: C.paper },
        margins: { top: 160, bottom: 160, left: 240, right: 200 },
        children: paragraphs.length ? paragraphs : [new Paragraph({ children: [] })],
      })],
    })],
  });
}

/** Isi callout: satu paragraf per blok anak (atau satu paragraf gabungan). */
function calloutParagraphs(el) {
  const out = [];
  const children = [...el.childNodes].filter((node) => node.nodeType === 1 && BLOCK_TAGS.has((node.rawTagName || '').toLowerCase()));
  if (children.length) {
    for (const child of children) {
      const tag = (child.rawTagName || '').toLowerCase();
      const style = elementStyle(child, tag);
      const runs = [];
      collectRuns(child, style, runs);
      if (!runs.length) continue;
      out.push(paragraphFromRuns({ runs, style, heading: /^h[1-4]$/.test(tag) ? tag : null }));
    }
    return out;
  }
  const runs = [];
  collectRuns(el, {}, runs);
  if (runs.length) out.push(paragraphFromRuns({ runs, style: {} }));
  return out;
}

function dividerParagraph(className = '') {
  // Garis ganda kop surat: garis tebal + garis tipis (standar naskah dinas Indonesia).
  if (/kop-rule/.test(String(className).toLowerCase())) {
    return new Paragraph({
      spacing: { before: 40, after: 220 },
      border: { bottom: { style: BorderStyle.DOUBLE, size: 18, color: C.ink, space: 2 } },
      children: [],
    });
  }
  return new Paragraph({
    spacing: { before: 200, after: 240 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: C.blush, space: 4 } },
    children: [],
  });
}

/**
 * Paragraf di dalam sel tabel.
 * - Tabel biasa: satu paragraf per blok anak (baris tetap terjaga).
 * - Tabel borderless (kop / metadata / tanda tangan): `text-align` default center,
 *   jarak antar baris lebih longgar, dan `<p class="stamp-box">` menjadi kotak putus-putus.
 * - Paragraf kosong (`<p>&nbsp;</p>`) dipertahankan sebagai ruang kosong vertikal
 *   untuk tanda tangan basah & stempel.
 */
function cellParagraphs(cellEl, base, { defaultAlign = null, borderless = false } = {}) {
  const blocks = [...cellEl.childNodes].filter((node) => (
    node.nodeType === 1 && BLOCK_TAGS.has((node.rawTagName || '').toLowerCase())
  ));
  const targets = blocks.length ? blocks : [cellEl];
  const out = [];
  const gapAfter = borderless ? 160 : 40;

  for (const block of targets) {
    const isCell = block === cellEl;
    const tag = isCell ? 'p' : (block.rawTagName || 'p').toLowerCase();
    const style = isCell ? {} : elementStyle(block, tag);
    const stamp = hasClass(block, STAMP_BOX_CLASS);
    const align = style.align || defaultAlign || (stamp ? 'center' : null);

    const runs = [];
    collectRuns(block, {}, runs);
    const hasText = runs.some((run) => run.br || String(run.text || '').trim());
    if (!hasText) {
      out.push(new Paragraph({
        alignment: alignOf(align),
        spacing: { after: gapAfter, line: 300 },
        children: [],
      }));
      continue;
    }

    // Gaya blok (bold/italic/color/font-size) diwariskan ke run, kecuali properti tata letak sel.
    const runBase = { ...base, ...style };
    delete runBase.bg;
    delete runBase.width;
    delete runBase.valign;
    delete runBase.align;

    const options = {
      alignment: alignOf(align),
      spacing: { after: gapAfter, line: 300 },
      children: makeRuns(runs, runBase),
    };
    if (stamp) {
      options.alignment = AlignmentType.CENTER;
      options.spacing = { before: 80, after: 160, line: 300 };
      options.border = STAMP_BORDERS;
    }
    out.push(new Paragraph(options));
  }
  return out.length ? out : [new Paragraph({ children: [] })];
}

function tableToDocx(tableEl) {
  const trs = tableEl.querySelectorAll('tr');
  if (!trs.length) return [];
  const borderless = hasClass(tableEl, BORDERLESS_TABLE_CLASSES);
  // Jumlah kolom efektif menghitung colspan (blok tanda tangan 3 pihak memakai colspan="2").
  const colCount = Math.max(1, ...trs.map((tr) => (
    [...tr.querySelectorAll('th,td')].reduce((sum, cell) => sum + Math.max(1, Number(cell.getAttribute('colspan')) || 1), 0)
  )));
  const widthPct = Math.max(4, Math.floor(100 / colCount));
  const rows = [];
  let bodyIndex = -1;

  for (const tr of trs) {
    const parentTag = (tr.parentNode?.rawTagName || '').toLowerCase();
    const cellEls = tr.querySelectorAll('th,td');
    const isHeaderRow = parentTag === 'thead' || Boolean(tr.querySelector('th'));
    const isTotalRow = !isHeaderRow && parentTag === 'tfoot';
    if (!isHeaderRow && !isTotalRow) bodyIndex += 1;
    const zebra = !borderless && bodyIndex >= 0 && bodyIndex % 2 === 1;

    const cells = [];
    for (const cellEl of cellEls) {
      const tag = (cellEl.rawTagName || '').toLowerCase();
      if (tag !== 'th' && tag !== 'td') continue;
      const isHeader = tag === 'th' || isHeaderRow;
      const style = elementStyle(cellEl, tag);
      const span = Math.min(20, Math.max(1, Number(cellEl.getAttribute('colspan')) || 1));
      const rowSpan = Math.min(60, Math.max(1, Number(cellEl.getAttribute('rowspan')) || 1));
      const text = (cellEl.text || '').trim();
      const base = borderless
        ? { size: 21, color: C.ink }
        : isHeader
          ? { bold: true, color: C.white, size: 18 }
          : isTotalRow
            ? { bold: true, color: C.ink, size: 18 }
            : { size: 18 };
      let align = style.align;
      if (!align) {
        align = borderless
          ? 'center'
          : isHeader
            ? 'center'
            : (looksNumeric(text) ? 'right' : 'left');
      }
      let fill = style.bg;
      if (!borderless && !fill) {
        if (isHeader) fill = C.ink;
        else if (isTotalRow) fill = C.paper;
        else if (zebra) fill = C.stripe;
      }
      const explicitWidth = percentOf(style.width);
      cells.push(new TableCell({
        columnSpan: span > 1 ? span : undefined,
        rowSpan: rowSpan > 1 ? rowSpan : undefined,
        width: { size: explicitWidth ?? Math.min(100, widthPct * span), type: WidthType.PERCENTAGE },
        verticalAlign: verticalAlignOf(style.valign, borderless ? VerticalAlign.TOP : VerticalAlign.CENTER),
        shading: fill ? { type: ShadingType.CLEAR, color: 'auto', fill } : undefined,
        margins: borderless
          ? { top: 0, bottom: 0, left: 80, right: 80 }
          : { top: 80, bottom: 80, left: 120, right: 120 },
        children: cellParagraphs(cellEl, base, { defaultAlign: align, borderless }),
      }));
    }
    if (!cells.length) continue;
    rows.push(new TableRow({
      cantSplit: borderless,
      tableHeader: !borderless && isHeaderRow,
      children: cells,
    }));
  }
  if (!rows.length) return [];
  const table = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    // Tabel tanda tangan/kop memakai lebar kolom tetap agar tidak bergeser di Word.
    layout: borderless ? TableLayoutType.FIXED : undefined,
    borders: borderless
      ? {
        top: NONE_BORDER,
        bottom: NONE_BORDER,
        left: NONE_BORDER,
        right: NONE_BORDER,
        insideHorizontal: NONE_BORDER,
        insideVertical: NONE_BORDER,
      }
      : {
        top: { style: BorderStyle.SINGLE, size: 4, color: C.blush },
        bottom: { style: BorderStyle.SINGLE, size: 4, color: C.blush },
        left: { style: BorderStyle.SINGLE, size: 4, color: C.blush },
        right: { style: BorderStyle.SINGLE, size: 4, color: C.blush },
        insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: C.blush },
        insideVertical: { style: BorderStyle.SINGLE, size: 4, color: C.blush },
      },
    rows,
  });
  return [table, new Paragraph({ spacing: { after: borderless ? 80 : 120 }, children: [] })];
}

function convertBlocks(parent, out) {
  let current = null;
  const flush = () => {
    if (current) {
      if (current.runs.length) out.push(paragraphFromRuns(current));
      current = null;
    }
  };
  const ensure = () => {
    if (!current) current = { runs: [], style: {} };
    return current;
  };

  for (const node of parent.childNodes) {
    if (node.nodeType === 3) {
      const text = nodeText(node);
      if (text.trim()) ensure().runs.push({ text, style: {} });
      continue;
    }
    if (node.nodeType !== 1) continue;
    const tag = (node.rawTagName || '').toLowerCase();
    if (!tag) continue;
    if (tag === 'br') {
      ensure().runs.push({ br: true });
      continue;
    }
    if (tag === 'hr') {
      flush();
      out.push(dividerParagraph(node.getAttribute('class') || ''));
      continue;
    }
    if (tag === 'blockquote' || (tag === 'div' && /(?:^|\s)callout(?:\s|$)/.test(node.getAttribute('class') || ''))) {
      flush();
      const paras = calloutParagraphs(node);
      if (paras.length) {
        out.push(calloutBox(paras));
        out.push(new Paragraph({ spacing: { after: 140 }, children: [] }));
      }
      continue;
    }
    if (tag === 'ul' || tag === 'ol') {
      flush();
      convertList(node, tag === 'ol', out);
      continue;
    }
    if (tag === 'table') {
      flush();
      out.push(...tableToDocx(node));
      continue;
    }
    if (tag === 'div' && node.querySelector('p,h1,h2,h3,h4,ul,ol,table,blockquote')) {
      flush();
      convertBlocks(node, out);
      continue;
    }
    if (BLOCK_TAGS.has(tag)) {
      flush();
      const style = elementStyle(node, tag);
      const runs = [];
      collectRuns(node, style, runs);
      if (runs.length) {
        out.push(paragraphFromRuns({
          runs,
          style,
          heading: /^h[1-4]$/.test(tag) ? tag : null,
          stamp: hasClass(node, STAMP_BOX_CLASS),
        }));
      }
      continue;
    }
    const patch = elementStyle(node, tag);
    const runs = [];
    collectRuns(node, patch, runs);
    if (runs.length) ensure().runs.push(...runs);
  }
  flush();
}

/** HTML → array node docx (Paragraph/Table). Mengembalikan [] bila kosong/gagal. */
export function htmlToDocxChildren(html) {
  const source = String(html || '').trim();
  if (!source) return [];
  try {
    const root = parse(source, { comment: false, lowerCaseTagName: true });
    const out = [];
    convertBlocks(root, out);
    return out.slice(0, 800);
  } catch {
    const plain = source.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!plain) return [];
    return [new Paragraph({ children: makeRuns([{ text: plain, style: {} }], {}) })];
  }
}

