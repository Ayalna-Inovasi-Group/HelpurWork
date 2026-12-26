import PptxGenJS from 'pptxgenjs';
import { parse } from 'node-html-parser';
import { PLACEHOLDER_RE } from '../document.js';
import { unescapeHtml } from '../documentFormats.js';
import { injectSlideTransitions } from './pptxTransitions.js';
import { PALETTE } from './palette.js';

const FONT_BODY = 'Lexend';
const FONT_DISPLAY = 'Shippori Antique B1';

const C = {
  ink: PALETTE.ink,
  muted: PALETTE.muted,
  accent: PALETTE.accent,
  olive: PALETTE.olive,
  blush: PALETTE.blush,
  paper: PALETTE.paper,
  stripe: PALETTE.stripe,
  line: PALETTE.line,
  white: PALETTE.white,
  deep: PALETTE.ink,
  red: PALETTE.red,
  redBg: PALETTE.redBg,
};

const W = 13.333;
const H = 7.5;
const BODY_X = 0.78;
const BODY_W = 11.78;
const BODY_Y = 1.95;
const BODY_H = 4.7;

function alignOf(value) {
  if (value === 'center') return 'center';
  if (value === 'right') return 'right';
  return 'left';
}

/** Rich text: setiap [ISI_MANUAL: ...] jadi run merah + highlight merah muda. */
function runsFor(text, base = {}, breakAfter = false) {
  const value = String(text ?? '');
  const out = [];
  const re = new RegExp(PLACEHOLDER_RE.source, 'g');
  let lastIndex = 0;
  let match;
  while ((match = re.exec(value)) !== null) {
    if (match.index > lastIndex) out.push({ text: value.slice(lastIndex, match.index), options: { ...base } });
    out.push({ text: match[0], options: { ...base, color: C.red, bold: true, highlight: C.redBg } });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < value.length) out.push({ text: value.slice(lastIndex), options: { ...base } });
  if (!out.length) out.push({ text: ' ', options: { ...base } });
  if (breakAfter) out[out.length - 1].options.breakLine = true;
  return out;
}

function chunkByChars(items, maxChars = 700) {
  const chunks = [];
  let current = [];
  let size = 0;
  for (const item of items) {
    const length = String(item).length;
    if (current.length && size + length > maxChars) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(item);
    size += length;
  }
  if (current.length) chunks.push(current);
  return chunks.length ? chunks : [[]];
}

function chunkRows(rows, perPage = 8) {
  const chunks = [];
  for (let i = 0; i < rows.length; i += perPage) chunks.push(rows.slice(i, i + perPage));
  return chunks.length ? chunks : [[]];
}

function addChrome(slide, pptx, { accent, pageNumber, totalPages, label }) {
  slide.background = { color: C.paper };
  slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.2, h: H, fill: { color: accent }, line: { color: accent, width: 0 } });
  slide.addShape(pptx.ShapeType.ellipse, { x: 11.95, y: 0.15, w: 1.2, h: 1.2, fill: { color: C.blush }, line: { color: C.blush, width: 0 } });
  if (label) {
    slide.addText(String(label).toUpperCase(), {
      x: 0.7, y: 0.5, w: 11.2, h: 0.62,
      fontFace: FONT_DISPLAY, fontSize: 26, bold: true, color: C.ink, valign: 'middle',
    });
  }
  slide.addShape(pptx.ShapeType.line, {
    x: BODY_X, y: 1.42, w: BODY_W, h: 0,
    line: { color: C.blush, width: 1.25 },
  });
  slide.addText('HelpurWork', {
    x: BODY_X, y: 6.92, w: 2, h: 0.3,
    fontFace: FONT_BODY, fontSize: 9, color: C.muted, charSpacing: 1,
  });
  slide.addText(`${pageNumber} / ${totalPages}`, {
    x: 11.4, y: 6.92, w: 1.15, h: 0.3,
    fontFace: FONT_BODY, fontSize: 9, color: C.muted, align: 'right',
  });
}

function addCover(pptx, document, accent) {
  const slide = pptx.addSlide();
  slide.background = { color: C.deep };
  slide.addShape(pptx.ShapeType.ellipse, { x: 10.05, y: 0.45, w: 2.9, h: 2.9, fill: { color: C.blush }, line: { color: C.blush, width: 0 } });
  slide.addShape(pptx.ShapeType.ellipse, { x: 11.35, y: 4.55, w: 1.5, h: 1.5, fill: { color: accent }, line: { color: accent, width: 0 } });
  slide.addShape(pptx.ShapeType.rect, { x: 0.85, y: 2.0, w: 1.0, h: 0.1, fill: { color: accent }, line: { color: accent, width: 0 } });
  slide.addText(runsFor(document?.title || 'DOKUMEN', { fontFace: FONT_DISPLAY, fontSize: 42, bold: true, color: C.paper }), {
    x: 0.85, y: 2.3, w: 9.2, h: 1.9,
    valign: 'top', fontFace: FONT_DISPLAY, fontSize: 42, bold: true, color: C.paper, fit: 'shrink',
  });
  if (document?.subtitle) {
    slide.addText(runsFor(document.subtitle, { fontFace: FONT_BODY, fontSize: 19, color: C.blush }), {
      x: 0.88, y: 4.35, w: 8.8, h: 0.9, valign: 'top',
    });
  }
  slide.addText('Disusun dengan HelpurWork — Skills-Driven Workspace', {
    x: 0.88, y: 6.55, w: 8, h: 0.35,
    fontFace: FONT_BODY, fontSize: 10, color: C.blush, charSpacing: 0.5,
  });
  return slide;
}

function textSlide(pptx, { accent, label, chunk, pageNumber, totalPages }) {
  const slide = pptx.addSlide();
  addChrome(slide, pptx, { accent, pageNumber, totalPages, label });
  const runs = chunk.flatMap((paragraph, i) => runsFor(
    paragraph,
    { fontSize: 15, color: C.ink, fontFace: FONT_BODY },
    i < chunk.length - 1,
  ));
  slide.addText(runs, {
    x: BODY_X, y: BODY_Y, w: BODY_W, h: BODY_H,
    valign: 'top', fontFace: FONT_BODY, fontSize: 15, color: C.ink,
    lineSpacingMultiple: 1.35, paraSpaceAfter: 12,
  });
  return slide;
}

function listSlide(pptx, { accent, label, chunk, pageNumber, totalPages }) {
  const slide = pptx.addSlide();
  addChrome(slide, pptx, { accent, pageNumber, totalPages, label });
  const runs = chunk.flatMap((item, i) => [
    { text: '•  ', options: { color: accent, bold: true, fontSize: 15, fontFace: FONT_BODY } },
    ...runsFor(item, { fontSize: 15, color: C.ink, fontFace: FONT_BODY }, i < chunk.length - 1),
  ]);
  slide.addText(runs, {
    x: BODY_X, y: BODY_Y, w: BODY_W, h: BODY_H,
    valign: 'top', fontFace: FONT_BODY, fontSize: 15, color: C.ink,
    lineSpacingMultiple: 1.4, paraSpaceAfter: 14,
  });
  return slide;
}

function kvSlide(pptx, { accent, label, chunk, pageNumber, totalPages }) {
  const slide = pptx.addSlide();
  addChrome(slide, pptx, { accent, pageNumber, totalPages, label });
  if (!chunk.length) return slide;
  const rows = chunk.map((item) => ([
    {
      text: runsFor(item.label, { fontSize: 11, bold: true, color: C.muted, fontFace: FONT_BODY }),
      options: { bold: true, color: C.muted, fill: { color: C.white }, valign: 'top', fontSize: 11, margin: 0.1 },
    },
    {
      text: runsFor(item.value, { fontSize: 13, color: C.ink, fontFace: FONT_BODY }),
      options: { color: C.ink, fill: { color: C.white }, valign: 'top', fontSize: 13, margin: 0.1 },
    },
  ]));
  slide.addTable(rows, {
    x: BODY_X, y: BODY_Y, w: BODY_W, colW: [3.1, BODY_W - 3.1],
    border: { type: 'solid', pt: 0.75, color: 'F3E7E9' },
    valign: 'top', autoPage: false, rowH: 0.5,
  });
  return slide;
}

function tableSlide(pptx, { accent, label, chunk, withTotals, section, pageNumber, totalPages }) {
  const slide = pptx.addSlide();
  addChrome(slide, pptx, { accent, pageNumber, totalPages, label });
  const columns = section?.table?.columns || [];
  const totals = section?.table?.totals || [];
  if (!columns.length) return slide;

  const sizeFallback = 100 / columns.length;
  const denominator = columns.reduce((sum, col) => sum + (Number(col.width) || sizeFallback), 0);
  const colW = columns.map((col) => ((Number(col.width) || sizeFallback) / denominator) * BODY_W);

  const headerRow = columns.map((col) => ({
    text: runsFor(col.label, { fontSize: 10, bold: true, color: C.white, fontFace: FONT_BODY }),
    options: { fill: { color: accent }, color: C.white, bold: true, align: alignOf(col.align), fontSize: 10, valign: 'middle', margin: 0.08 },
  }));

  const bodyRows = chunk.map((row) => columns.map((col) => ({
    text: runsFor(row?.[col.key] ?? '', { fontSize: 9.5, color: C.ink, fontFace: FONT_BODY }),
    options: { fill: { color: C.white }, align: alignOf(col.align), fontSize: 9.5, valign: 'middle', margin: 0.08 },
  })));

  const tableRows = [headerRow, ...bodyRows];

  if (withTotals) {
    for (const total of totals) {
      const span = Math.max(1, columns.length - 1);
      tableRows.push([
        {
          text: runsFor(total.label || 'Total', { fontSize: 10, bold: true, color: C.ink, fontFace: FONT_BODY }),
          options: { colspan: span, align: 'right', bold: true, fill: { color: C.paper }, color: C.ink, fontSize: 10, margin: 0.08 },
        },
        {
          text: runsFor(total.value, { fontSize: 10, bold: true, color: C.ink, fontFace: FONT_BODY }),
          options: { align: 'right', bold: true, fill: { color: C.paper }, color: C.ink, fontSize: 10, margin: 0.08 },
        },
      ]);
    }
  }

  slide.addTable(tableRows, {
    x: BODY_X, y: BODY_Y, w: BODY_W, colW,
    border: { type: 'solid', pt: 0.75, color: 'F3E7E9' },
    valign: 'middle', autoPage: false, rowH: 0.34,
  });

  if (withTotals && section?.table?.note) {
    slide.addText(section.table.note, {
      x: BODY_X, y: 6.45, w: BODY_W, h: 0.32,
      fontFace: FONT_BODY, fontSize: 9, italic: true, color: C.muted,
    });
  }
  return slide;
}

function signatureSlide(pptx, { accent, label, section, pageNumber, totalPages }) {
  const slide = pptx.addSlide();
  addChrome(slide, pptx, { accent, pageNumber, totalPages, label });
  const signature = section?.signature || {};
  const placeDate = [signature.place, signature.date].filter(Boolean).join(', ');
  if (placeDate) {
    slide.addText(runsFor(placeDate, { fontSize: 13, color: C.ink, fontFace: FONT_BODY }), {
      x: BODY_X, y: BODY_Y, w: 7, h: 0.45, fontFace: FONT_BODY, fontSize: 13,
    });
  }
  const blocks = signature.blocks?.length ? signature.blocks : [{ role: '', name: '' }];
  blocks.slice(0, 3).forEach((block, index) => {
    const x = BODY_X + index * 3.9;
    slide.addText(runsFor(block.role || '', { fontSize: 11, bold: true, color: C.muted, fontFace: FONT_BODY }), {
      x, y: BODY_Y + 0.55, w: 3.5, h: 0.4, fontFace: FONT_BODY, fontSize: 11,
    });
    slide.addText(runsFor(block.name || '', { fontSize: 15, bold: true, color: C.ink, fontFace: FONT_BODY }), {
      x, y: BODY_Y + 2.1, w: 3.5, h: 0.7, fontFace: FONT_BODY, fontSize: 15,
    });
  });
  return slide;
}

function buildSlide(pptx, plan) {
  switch (plan.kind) {
    case 'kv': return kvSlide(pptx, plan);
    case 'list': return listSlide(pptx, plan);
    case 'table': return tableSlide(pptx, plan);
    case 'signature': return signatureSlide(pptx, plan);
    case 'text':
    default: return textSlide(pptx, plan);
  }
}

async function buildLegacyPptx(document) {
  const rawAccent = String(document?.design?.accent || '#063737').replace('#', '').toUpperCase();
  const accent = /^[0-9A-F]{6}$/.test(rawAccent) ? rawAccent : C.accent;

  const pptx = new PptxGenJS();
  // LAYOUT_WIDE = 13.333 × 7.5 in (16:9) — sama dengan kanvas desain slide.
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'HelpurWork';
  pptx.company = 'HelpurWork';
  pptx.title = document?.title || 'Dokumen';
  pptx.subject = 'Dibuat dengan HelpurWork — AI Document & Proposal Generator';

  addCover(pptx, document, accent);

  const sections = Array.isArray(document?.sections) ? document.sections : [];
  const plans = [];
  for (const section of sections) {
    const label = section.label || 'Bagian';
    switch (section.kind) {
      case 'kv':
        chunkRows(section.items || [], 7).forEach((chunk) => plans.push({ kind: 'kv', section, label, chunk }));
        break;
      case 'list':
        chunkRows(section.list || [], 6).forEach((chunk) => plans.push({ kind: 'list', section, label, chunk }));
        break;
      case 'table': {
        const chunks = chunkRows(section.table?.rows || [], 8);
        chunks.forEach((chunk, i) => plans.push({ kind: 'table', section, label, chunk, withTotals: i === chunks.length - 1 }));
        break;
      }
      case 'signature':
        plans.push({ kind: 'signature', section, label });
        break;
      case 'text':
      default:
        chunkByChars(section.paragraphs || [], 720).forEach((chunk) => plans.push({ kind: 'text', section, label, chunk }));
    }
  }

  const totalPages = plans.length + 1;
  plans.forEach((plan, index) => {
    buildSlide(pptx, { ...plan, accent, pageNumber: index + 2, totalPages });
  });

  const output = await pptx.write({ outputType: 'nodebuffer' });
  const buffer = Buffer.isBuffer(output) ? output : Buffer.from(output);
  // Deck legacy tidak punya pilihan transisi per slide → pakai fade halus.
  return injectSlideTransitions(buffer, plans.map(() => 'fade').concat('fade'));
}

/* ------------------------------------------------------------------ *
 * Export dari `document.pptx.slides` (hasil editor Live Preview)
 * ------------------------------------------------------------------ */

function hexCss(value, fallback = C.ink) {
  const raw = String(value || '').trim();
  const match = raw.match(/^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
  if (!match) return fallback;
  let hex = match[1];
  if (hex.length === 3) hex = hex.split('').map((ch) => ch + ch).join('');
  return hex.toUpperCase();
}

function pxToPt(value) {
  const match = String(value || '').match(/^(\d{1,3}(?:\.\d+)?)(px|pt)?$/i);
  if (!match) return null;
  const num = Number(match[1]);
  if (!Number.isFinite(num)) return null;
  const pt = (match[2] || 'px').toLowerCase() === 'pt' ? num : num * 0.75;
  return Math.min(96, Math.max(8, Math.round(pt * 10) / 10));
}

function styleFromAttr(el) {
  const out = {};
  for (const chunk of String(el.getAttribute?.('style') || '').split(';')) {
    const index = chunk.indexOf(':');
    if (index === -1) continue;
    const prop = chunk.slice(0, index).trim().toLowerCase();
    const value = chunk.slice(index + 1).trim();
    if (prop === 'color') {
      const color = hexCss(value, null);
      if (color) out.color = color;
    } else if (prop === 'font-family') out.fontFace = value.split(',')[0].replace(/["']/g, '').trim();
    else if (prop === 'font-size') {
      const size = pxToPt(value);
      if (size) out.fontSize = size;
    } else if (prop === 'font-weight' && /bold|[6-9]00/i.test(value)) out.bold = true;
    else if (prop === 'font-style' && /italic|oblique/i.test(value)) out.italic = true;
    else if (prop === 'text-decoration' && /underline/i.test(value)) out.underline = true;
    else if (prop === 'text-align') out.align = value;
  }
  return out;
}

function inlineStyle(el, tag) {
  const style = styleFromAttr(el);
  if (tag === 'strong' || tag === 'b') style.bold = true;
  if (tag === 'em' || tag === 'i') style.italic = true;
  if (tag === 'u') style.underline = true;
  if (tag === 'h1') Object.assign(style, { fontSize: 34, bold: true, fontFace: FONT_DISPLAY });
  else if (tag === 'h2') Object.assign(style, { fontSize: 24, bold: true, fontFace: FONT_DISPLAY });
  else if (tag === 'h3') Object.assign(style, { fontSize: 18, bold: true });
  return style;
}

function collectInline(node, style, runs) {
  for (const child of node.childNodes) {
    if (child.nodeType === 3) {
      const text = unescapeHtml(child.rawText ?? child.text ?? '');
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
    collectInline(child, { ...style, ...inlineStyle(child, tag) }, runs);
  }
}

function collectPptxBlocks(parent, style, blocks) {
  let current = null;
  const flush = () => {
    if (current && current.runs.length) blocks.push(current);
    current = null;
  };
  const ensure = () => {
    if (!current) current = { runs: [], bullet: false, style: {} };
    return current;
  };
  const inlineTag = (tag) => !['p', 'div', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'table', 'blockquote'].includes(tag);

  for (const node of parent.childNodes) {
    if (node.nodeType === 3) {
      const text = unescapeHtml(node.rawText ?? node.text ?? '');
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
    if (tag === 'ul' || tag === 'ol') {
      flush();
      for (const li of node.childNodes) {
        if (li.nodeType !== 1) continue;
        const liTag = (li.rawTagName || '').toLowerCase();
        if (liTag !== 'li') continue;
        const runs = [];
        collectInline(li, inlineStyle(li, 'li'), runs);
        if (runs.length) blocks.push({ runs, bullet: true, ordered: tag === 'ol', style: inlineStyle(li, 'li') });
      }
      continue;
    }
    if (tag === 'table') {
      flush();
      for (const tr of node.querySelectorAll('tr')) {
        const cells = tr.querySelectorAll('th,td');
        const text = cells.map((cellEl) => (cellEl.text || '').trim()).filter(Boolean).join('  |  ');
        if (text) blocks.push({ runs: [{ text, style: {} }], bullet: false, style: {}, table: true });
      }
      continue;
    }
    if (!inlineTag(tag)) {
      flush();
      const blockStyle = inlineStyle(node, tag);
      const runs = [];
      collectInline(node, blockStyle, runs);
      if (runs.length) blocks.push({ runs, bullet: false, style: blockStyle, heading: /^h[1-4]$/.test(tag) });
      continue;
    }
    const patch = inlineStyle(node, tag);
    const runs = [];
    collectInline(node, patch, runs);
    if (runs.length) ensure().runs.push(...runs);
  }
  flush();
}

function pushPlaceholderRuns(text, options, out) {
  const value = String(text ?? '');
  if (!value) {
    out.push({ text: ' ', options: { ...options } });
    return;
  }
  const re = new RegExp(PLACEHOLDER_RE.source, 'g');
  let last = 0;
  let match;
  while ((match = re.exec(value)) !== null) {
    if (match.index > last) out.push({ text: value.slice(last, match.index), options: { ...options } });
    out.push({ text: match[0], options: { ...options, color: C.red, bold: true, highlight: C.redBg } });
    last = match.index + match[0].length;
  }
  if (last < value.length) out.push({ text: value.slice(last), options: { ...options } });
}

function blockToPptxRuns(blocks, base = {}, accent = C.accent) {
  const out = [];
  for (const block of blocks) {
    const style = { ...base, ...block.style };
    if (block.bullet) {
      out.push({ text: '•  ', options: { ...style, bold: true, color: accent, fontSize: base.fontSize } });
    }
    for (const run of block.runs) {
      if (run.br) {
        out.push({ text: '\n', options: { ...style } });
        continue;
      }
      const runStyle = { ...style, ...run.style };
      pushPlaceholderRuns(run.text, runStyle, out);
    }
    if (out.length) out[out.length - 1].options.breakLine = true;
  }
  if (!out.length) out.push({ text: ' ', options: { ...base } });
  return out;
}

function htmlToPptxRuns(html, base, accent) {
  const root = parse(String(html || ''), { comment: false, lowerCaseTagName: true });
  const blocks = [];
  collectPptxBlocks(root, {}, blocks);
  return blockToPptxRuns(blocks, base, accent);
}

/* ------------------------------------------------------------------ *
 * Layout slide modern (cover / split / cards / kpi / timeline / closing)
 * ------------------------------------------------------------------ */

const MX = 0.78;
const CW = W - MX * 2;
const SHADOW = { type: 'outer', color: '063737', blur: 3, offset: 1, angle: 45, opacity: 0.14 };

function luminance(hex) {
  const value = hexCss(hex, C.paper);
  const r = parseInt(value.slice(0, 2), 16) / 255;
  const g = parseInt(value.slice(2, 4), 16) / 255;
  const b = parseInt(value.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function isDark(hex) {
  return luminance(hex) < 0.5;
}

/** Warna teks yang tetap kontras dengan latar slide. */
function contrastColor(preferred, fallback, darkBg) {
  const color = hexCss(preferred, fallback);
  const light = luminance(color) > 0.62;
  if (darkBg && !light) return fallback;
  if (!darkBg && light) return C.ink;
  return color;
}

function slideTextStyles(slide, darkBg) {
  const ts = slide?.styles?.titleStyle || {};
  const bs = slide?.styles?.bodyStyle || {};
  return {
    title: {
      fontFace: ts.fontFamily || FONT_DISPLAY,
      fontSize: ts.fontSize || 28,
      color: contrastColor(ts.color, darkBg ? C.paper : C.ink, darkBg),
      bold: ts.bold !== false,
      italic: Boolean(ts.italic),
      underline: Boolean(ts.underline),
      align: ['left', 'center', 'right'].includes(ts.align) ? ts.align : 'left',
    },
    body: {
      fontFace: bs.fontFamily || FONT_BODY,
      fontSize: bs.fontSize || 15,
      color: contrastColor(bs.color, darkBg ? C.blush : C.ink, darkBg),
      bold: Boolean(bs.bold),
      italic: Boolean(bs.italic),
      underline: Boolean(bs.underline),
      align: ['left', 'center', 'right'].includes(bs.align) ? bs.align : 'left',
    },
  };
}

/** Pecah isi slide menjadi item teks (bullet/paragraf) + tabel terstruktur. */
function slideParts(html, base, accent) {
  const root = parse(String(html || ''), { comment: false, lowerCaseTagName: true });
  const blocks = [];
  collectPptxBlocks(root, {}, blocks);

  const tables = [];
  for (const tableEl of root.querySelectorAll('table')) {
    const rows = [];
    for (const tr of tableEl.querySelectorAll('tr')) {
      const cells = tr.querySelectorAll('th,td').map((cellEl) => (cellEl.text || '').replace(/\s+/g, ' ').trim());
      if (cells.some(Boolean)) rows.push(cells);
    }
    if (rows.length) tables.push({ rows });
  }

  const items = blocks.filter((block) => !block.table).map((block) => ({
    text: block.runs.filter((run) => !run.br).map((run) => run.text).join('').trim(),
    bullet: Boolean(block.bullet),
    ordered: Boolean(block.ordered),
    heading: Boolean(block.heading),
    runs: (override) => {
      const out = blockToPptxRuns([block], override ? { ...base, ...override } : base, accent);
      // Glyph bullet bawaan blok dibuang: renderer layout menambahkan sendiri
      // (atau tidak perlu, mis. di dalam kartu / timeline).
      const trimmed = block.bullet && out.length > 1 && /^•/.test(out[0].text) ? out.slice(1) : out;
      const copy = trimmed.map((run) => ({ ...run, options: { ...run.options } }));
      if (copy.length) copy[copy.length - 1].options.breakLine = false;
      return copy;
    },
  })).filter((item) => item.text);

  return { items, tables };
}

const STAT_PATTERNS = [
  /Rp\.?\s?\d[\d.,]*\s?(?:jt|juta|rb|ribu|m|miliar|k)?/i,
  /\d+[.,]?\d*\s?%/,
  /\d+[.,]?\d*\s?(?:bulan|minggu|hari|tahun|jam|menit|orang|peserta|unit|kali|item|poin|produk|klien|proyek)\b/i,
];

/** Ambil pasangan angka besar + label, mis. "95% — Kepuasan Klien". */
function extractStat(text) {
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

function statPairs(items) {
  return items.map((item) => extractStat(item.text)).filter(Boolean).slice(0, 3);
}

/** Gabungkan item menjadi runs PPTX (bullet / nomor + spasi antar paragraf). */
function itemsToRuns(items, base, accent, { numbered = false } = {}) {
  const out = [];
  items.forEach((item, index) => {
    const runs = item.runs(base);
    if (numbered || item.ordered) {
      out.push({ text: `${String(index + 1).padStart(2, '0')}   `, options: { ...base, bold: true, color: accent } });
    } else if (item.bullet) {
      out.push({ text: '•  ', options: { ...base, bold: true, color: accent } });
    }
    out.push(...runs);
    if (out.length) out[out.length - 1].options.breakLine = true;
  });
  if (!out.length) out.push({ text: ' ', options: { ...base } });
  return out;
}

function addPager(slide, index, total, dark) {
  slide.addText(`${index + 1} / ${total}`, {
    x: 11.3, y: 6.95, w: 1.25, h: 0.3,
    fontFace: FONT_BODY, fontSize: 9, color: dark ? C.blush : C.muted, align: 'right', margin: 0,
  });
}

function addBrand(slide, dark) {
  slide.addText('HelpurWork', {
    x: MX, y: 6.95, w: 2, h: 0.3,
    fontFace: FONT_BODY, fontSize: 9, color: dark ? C.blush : C.muted, charSpacing: 1, margin: 0,
  });
}

/** Kerangka umum slide konten: accent bar, ornamen, judul, garis aksen. */
function frameSlide(pptx, slide, accent) {
  const s = pptx.addSlide();
  const bg = hexCss(slide?.styles?.bgColor, C.paper);
  const dark = isDark(bg);
  s.background = { color: bg };
  s.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.16, h: H, fill: { color: accent }, line: { color: accent, width: 0 } });
  s.addShape(pptx.ShapeType.ellipse, {
    x: 12.05, y: 0.2, w: 1.1, h: 1.1,
    fill: { color: dark ? '0F4F4F' : C.blush }, line: { color: dark ? '0F4F4F' : C.blush, width: 0 },
  });
  const tx = slideTextStyles(slide, dark);
  s.addText(htmlToPptxRuns(slide?.title, tx.title, accent), {
    x: MX, y: 0.42, w: CW, h: 0.92, valign: 'top', ...tx.title, fit: 'shrink', margin: 0,
  });
  s.addShape(pptx.ShapeType.rect, { x: MX + 0.02, y: 1.46, w: 1.0, h: 0.07, fill: { color: accent }, line: { color: accent, width: 0 } });
  return { s, dark, tx, bg };
}

/** Tabel asli PPTX (lebih rapi daripada teks "a | b | c"). */
function addDataTable(s, table, { x, y, w, accent, dark }) {
  const rows = table.rows;
  const colCount = Math.max(1, ...rows.map((row) => row.length));
  const colW = new Array(colCount).fill(w / colCount);
  const headerFill = dark ? accent : C.ink;
  const cellFill = (index) => (dark ? (index % 2 ? '0F4F4F' : '0B4747') : (index % 2 ? C.stripe : C.white));
  const textColor = dark ? C.paper : C.ink;
  const built = rows.map((row, rowIndex) => {
    const isHeader = rowIndex === 0;
    return Array.from({ length: colCount }, (_, colIndex) => {
      const value = row[colIndex] ?? '';
      const numeric = /^(?:Rp\.?\s?)?-?[\d][\d.,\s%]*$/.test(value.trim());
      return {
        text: runsFor(value, {
          fontFace: FONT_BODY,
          fontSize: isHeader ? 11 : 10,
          bold: isHeader,
          color: isHeader ? C.white : textColor,
        }),
        options: {
          fill: { color: isHeader ? headerFill : cellFill(rowIndex) },
          color: isHeader ? C.white : textColor,
          bold: isHeader,
          fontSize: isHeader ? 11 : 10,
          align: isHeader ? 'left' : (numeric ? 'right' : 'left'),
          valign: 'middle',
          margin: 0.06,
        },
      };
    });
  });
  s.addTable(built, {
    x, y, w, colW, rowH: 0.32,
    border: { type: 'solid', pt: 0.75, color: dark ? '16605F' : C.line },
    autoPage: false,
  });
}

/** Slide sampul: latar gelap, judul besar, ornamen geometris. */
function coverSlide({ pptx, slide, index, total, accent, document, parts }) {
  const s = pptx.addSlide();
  const rawBg = hexCss(slide?.styles?.bgColor, C.deep);
  const bg = isDark(rawBg) ? rawBg : C.deep;
  s.background = { color: bg };
  const tx = slideTextStyles(slide, true);
  s.addShape(pptx.ShapeType.ellipse, { x: 10.05, y: 0.45, w: 2.9, h: 2.9, fill: { color: C.blush }, line: { color: C.blush, width: 0 } });
  s.addShape(pptx.ShapeType.ellipse, { x: 11.35, y: 4.55, w: 1.5, h: 1.5, fill: { color: accent }, line: { color: accent, width: 0 } });
  s.addShape(pptx.ShapeType.rect, { x: 0.85, y: 1.85, w: 1.0, h: 0.09, fill: { color: accent }, line: { color: accent, width: 0 } });
  const eyebrow = String(document?.title || '').trim();
  if (eyebrow) {
    s.addText(eyebrow.toUpperCase().slice(0, 64), {
      x: 0.88, y: 1.28, w: 8.4, h: 0.34,
      fontFace: FONT_BODY, fontSize: 11, color: C.blush, charSpacing: 2, margin: 0,
    });
  }
  const titleSize = Math.min(46, Math.max(30, tx.title.fontSize || 40));
  s.addText(htmlToPptxRuns(slide?.title, { ...tx.title, fontSize: titleSize }, accent), {
    x: 0.85, y: 2.08, w: 8.6, h: 2.15, valign: 'top',
    fontFace: tx.title.fontFace, fontSize: titleSize, color: tx.title.color, bold: true,
    align: tx.title.align === 'center' ? 'center' : 'left', fit: 'shrink', lineSpacingMultiple: 0.95, margin: 0,
  });
  if (slide?.content) {
    const bodySize = Math.max(14, tx.body.fontSize);
    s.addText(itemsToRuns(parts.items, { ...tx.body, fontSize: bodySize }, accent), {
      x: 0.88, y: 4.42, w: 8.2, h: 1.5, valign: 'top',
      fontFace: tx.body.fontFace, fontSize: bodySize, color: tx.body.color, lineSpacingMultiple: 1.25, fit: 'shrink', margin: 0,
    });
  }
  addBrand(s, true);
  addPager(s, index, total, true);
}

/** Slide penutup / terima kasih dengan aksen kontras. */
function closingSlide({ pptx, slide, index, total, accent, parts }) {
  const s = pptx.addSlide();
  const rawBg = hexCss(slide?.styles?.bgColor, C.deep);
  const bg = isDark(rawBg) ? rawBg : C.deep;
  s.background = { color: bg };
  const tx = slideTextStyles(slide, true);
  s.addShape(pptx.ShapeType.ellipse, {
    x: 0.3, y: 4.35, w: 2.1, h: 2.1,
    fill: { color: accent, transparency: 20 }, line: { color: accent, width: 0 },
  });
  s.addShape(pptx.ShapeType.ellipse, { x: 10.6, y: 0.35, w: 2.4, h: 2.4, fill: { color: C.blush }, line: { color: C.blush, width: 0 } });
  s.addShape(pptx.ShapeType.rect, { x: 6.17, y: 2.02, w: 1.0, h: 0.08, fill: { color: accent }, line: { color: accent, width: 0 } });
  const titleSize = Math.min(44, Math.max(28, tx.title.fontSize || 40));
  const centeredTitle = { ...tx.title, fontSize: titleSize, align: 'center' };
  s.addText(htmlToPptxRuns(slide?.title, centeredTitle, accent), {
    x: 1.4, y: 2.3, w: 10.5, h: 1.5, valign: 'top',
    fontFace: tx.title.fontFace, fontSize: titleSize, color: tx.title.color, bold: true,
    align: 'center', fit: 'shrink', margin: 0,
  });
  if (slide?.content) {
    const bodySize = Math.max(14, tx.body.fontSize);
    const centeredBody = { ...tx.body, fontSize: bodySize, align: 'center' };
    s.addText(itemsToRuns(parts.items, centeredBody, accent), {
      x: 1.9, y: 3.92, w: 9.5, h: 1.7, valign: 'top',
      fontFace: tx.body.fontFace, fontSize: bodySize, color: tx.body.color, align: 'center',
      lineSpacingMultiple: 1.3, fit: 'shrink', margin: 0,
    });
  }
  addBrand(s, true);
  addPager(s, index, total, true);
}

/** Slide konten standar: panel putih lembut + bullet + tabel asli. */
function contentSlide({ pptx, slide, index, total, accent, parts }) {
  const { s, dark, tx } = frameSlide(pptx, slide, accent);
  const panelFill = dark ? '0B4747' : C.white;
  s.addShape(pptx.ShapeType.roundRect, {
    x: MX - 0.18, y: 1.72, w: CW + 0.36, h: 4.88, rectRadius: 0.05,
    fill: { color: panelFill }, line: { color: dark ? '16605F' : C.line, width: 1 }, shadow: dark ? undefined : SHADOW,
  });

  const hasTable = parts.tables.length > 0;
  const bodyTop = 1.95;
  const bodyHeight = hasTable && parts.items.length ? 2.1 : 4.4;
  if (parts.items.length) {
    const size = Math.max(13, tx.body.fontSize - 1);
    s.addText(itemsToRuns(parts.items, { ...tx.body, fontSize: size }, accent), {
      x: MX + 0.06, y: bodyTop, w: CW - 0.12, h: bodyHeight, valign: 'top',
      fontFace: tx.body.fontFace, fontSize: size, color: tx.body.color,
      lineSpacingMultiple: 1.3, paraSpaceAfter: 8, fit: 'shrink', margin: 0,
    });
  }
  if (hasTable) {
    const table = parts.tables[0];
    const tableTop = parts.items.length ? bodyTop + bodyHeight + 0.15 : bodyTop;
    addDataTable(s, table, { x: MX + 0.04, y: tableTop, w: CW - 0.08, accent, dark });
  }
  addBrand(s, dark);
  addPager(s, index, total, dark);
}

/** Slide 2 kolom: poin utama di kiri, kartu highlight/angka besar di kanan. */
function splitSlide({ pptx, slide, index, total, accent, parts }) {
  const { s, dark, tx } = frameSlide(pptx, slide, accent);
  const stats = statPairs(parts.items);
  const leftW = 6.55;
  const size = Math.max(13, tx.body.fontSize - 1);
  if (parts.items.length) {
    s.addText(itemsToRuns(parts.items, { ...tx.body, fontSize: size }, accent), {
      x: MX, y: 1.95, w: leftW, h: parts.tables.length ? 2.6 : 4.5, valign: 'top',
      fontFace: tx.body.fontFace, fontSize: size, color: tx.body.color,
      lineSpacingMultiple: 1.32, paraSpaceAfter: 10, fit: 'shrink', margin: 0,
    });
  }

  const cardX = MX + leftW + 0.45;
  const cardW = W - cardX - MX + 0.05;
  s.addShape(pptx.ShapeType.roundRect, {
    x: cardX, y: 1.9, w: cardW, h: 4.4, rectRadius: 0.07,
    fill: { color: dark ? '0B4747' : C.white }, line: { color: dark ? '16605F' : C.blush, width: 1 },
    shadow: dark ? undefined : SHADOW,
  });
  s.addShape(pptx.ShapeType.rect, { x: cardX, y: 2.2, w: 0.12, h: 3.8, fill: { color: accent }, line: { color: accent, width: 0 } });

  const highlight = stats[0] || {
    stat: String(parts.items.length || parts.tables.length || 0),
    label: parts.items.length ? 'Poin utama' : (parts.tables.length ? 'Tabel data' : 'Ringkasan'),
  };
  s.addText(highlight.stat, {
    x: cardX + 0.35, y: 2.5, w: cardW - 0.7, h: 1.5, valign: 'middle', align: 'center',
    fontFace: FONT_DISPLAY, fontSize: 44, bold: true, color: accent, fit: 'shrink', margin: 0,
  });
  s.addText(highlight.label, {
    x: cardX + 0.35, y: 4.2, w: cardW - 0.7, h: 1.35, valign: 'top', align: 'center',
    fontFace: FONT_BODY, fontSize: 14, color: tx.body.color, fit: 'shrink', margin: 0,
  });
  if (parts.tables.length) {
    addDataTable(s, parts.tables[0], { x: MX, y: 4.75, w: leftW, accent, dark });
  }
  addBrand(s, dark);
  addPager(s, index, total, dark);
}

/** Slide kartu: 3–4 kartu sejajar (fitur / keunggulan / roadmap). */
function cardsSlide({ pptx, slide, index, total, accent, parts }) {
  const { s, dark, tx } = frameSlide(pptx, slide, accent);
  const items = parts.items.slice(0, 6);
  const cols = items.length <= 3 ? Math.max(1, items.length) : 3;
  const rows = Math.ceil(items.length / cols);
  const gap = 0.32;
  const cardW = (CW - gap * (cols - 1)) / cols;
  const areaH = 4.55;
  const cardH = rows === 1 ? Math.min(areaH, 3.4) : (areaH - gap * (rows - 1)) / rows;
  // Blok kartu dipusatkan vertikal agar tidak menggantung di atas.
  const areaTop = 1.85 + Math.max(0, (areaH - (rows * cardH + gap * (rows - 1))) / 2);

  items.forEach((item, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = MX + col * (cardW + gap);
    const y = areaTop + row * (cardH + gap);
    s.addShape(pptx.ShapeType.roundRect, {
      x, y, w: cardW, h: cardH, rectRadius: 0.08,
      fill: { color: dark ? '0B4747' : C.white }, line: { color: dark ? '16605F' : C.blush, width: 1 },
      shadow: dark ? undefined : SHADOW,
    });
    s.addText(String(i + 1).padStart(2, '0'), {
      x: x + 0.24, y: y + 0.18, w: 1.0, h: 0.34, valign: 'top',
      fontFace: FONT_BODY, fontSize: 12, bold: true, color: accent, charSpacing: 1, margin: 0,
    });
    s.addShape(pptx.ShapeType.rect, {
      x: x + 0.24, y: y + 0.58, w: 0.55, h: 0.05,
      fill: { color: accent }, line: { color: accent, width: 0 },
    });
    const textSize = cardH > 4 ? 17 : (cardH > 2.2 ? 14 : 12);
    s.addText(item.runs(), {
      x: x + 0.24, y: y + 0.78, w: cardW - 0.48, h: Math.max(0.8, cardH - 1.02), valign: 'top',
      fontFace: tx.body.fontFace, fontSize: textSize, color: tx.body.color,
      lineSpacingMultiple: 1.3, fit: 'shrink', margin: 0,
    });
  });
  addBrand(s, dark);
  addPager(s, index, total, dark);
}

/** Slide KPI: angka statistik besar + label ringkas. */
function kpiSlide({ pptx, slide, index, total, accent, parts }) {
  const { s, dark, tx } = frameSlide(pptx, slide, accent);
  const stats = statPairs(parts.items);
  if (!stats.length) return;
  const gap = 0.4;
  const cardW = (CW - gap * (stats.length - 1)) / stats.length;
  const cardTop = 1.95;
  const cardH = 4.35;

  stats.forEach((item, i) => {
    const x = MX + i * (cardW + gap);
    s.addShape(pptx.ShapeType.roundRect, {
      x, y: cardTop, w: cardW, h: cardH, rectRadius: 0.08,
      fill: { color: dark ? '0B4747' : C.white }, line: { color: dark ? '16605F' : C.blush, width: 1 },
      shadow: dark ? undefined : SHADOW,
    });
    s.addShape(pptx.ShapeType.rect, {
      x: x + (cardW - 0.7) / 2, y: cardTop + 0.42, w: 0.7, h: 0.07,
      fill: { color: accent }, line: { color: accent, width: 0 },
    });
    s.addText(item.stat, {
      x: x + 0.24, y: cardTop + 0.85, w: cardW - 0.48, h: 1.65, valign: 'middle', align: 'center',
      fontFace: FONT_DISPLAY, fontSize: 44, bold: true, color: accent, fit: 'shrink', margin: 0,
    });
    s.addText(item.label, {
      x: x + 0.3, y: cardTop + 2.6, w: cardW - 0.6, h: 1.45, valign: 'top', align: 'center',
      fontFace: FONT_BODY, fontSize: 13, color: tx.body.color, lineSpacingMultiple: 1.2, fit: 'shrink', margin: 0,
    });
  });
  addBrand(s, dark);
  addPager(s, index, total, dark);
}

/** Slide timeline/alur: langkah bernomor (horizontal bila ≤ 4 langkah). */
function timelineSlide({ pptx, slide, index, total, accent, parts }) {
  const { s, dark, tx } = frameSlide(pptx, slide, accent);
  const steps = parts.items.slice(0, 6);
  if (!steps.length) return;
  const circleFill = accent;
  const textColor = tx.body.color;

  if (steps.length <= 4) {
    const gap = 0.3;
    const colW = (CW - gap * (steps.length - 1)) / steps.length;
    const railY = 3.05;
    s.addShape(pptx.ShapeType.rect, {
      x: MX + 0.4, y: railY + 0.34, w: CW - 0.8, h: 0.04,
      fill: { color: dark ? '16605F' : C.blush }, line: { color: dark ? '16605F' : C.blush, width: 0 },
    });
    steps.forEach((step, i) => {
      const x = MX + i * (colW + gap);
      s.addShape(pptx.ShapeType.ellipse, {
        x: x + colW / 2 - 0.36, y: railY, w: 0.72, h: 0.72,
        fill: { color: circleFill }, line: { color: circleFill, width: 0 },
      });
      s.addText(String(i + 1), {
        x: x + colW / 2 - 0.36, y: railY, w: 0.72, h: 0.72, valign: 'middle', align: 'center',
        fontFace: FONT_BODY, fontSize: 16, bold: true, color: C.white, margin: 0,
      });
      s.addText(step.runs(), {
        x: x + 0.08, y: railY + 0.95, w: colW - 0.16, h: 2.2, valign: 'top', align: 'center',
        fontFace: tx.body.fontFace, fontSize: 13, color: textColor, lineSpacingMultiple: 1.25, fit: 'shrink', margin: 0,
      });
    });
  } else {
    const rowH = Math.min(0.82, 4.4 / steps.length);
    const railX = MX + 0.36;
    s.addShape(pptx.ShapeType.rect, {
      x: railX + 0.5, y: 2.05, w: 0.04, h: rowH * steps.length - 0.1,
      fill: { color: dark ? '16605F' : C.blush }, line: { color: dark ? '16605F' : C.blush, width: 0 },
    });
    steps.forEach((step, i) => {
      const y = 1.95 + i * rowH;
      const size = Math.min(0.56, rowH - 0.18);
      s.addShape(pptx.ShapeType.ellipse, {
        x: railX + 0.52 - size / 2 + 0.02, y: y + 0.06, w: size, h: size,
        fill: { color: circleFill }, line: { color: circleFill, width: 0 },
      });
      s.addText(String(i + 1), {
        x: railX + 0.52 - size / 2 + 0.02, y: y + 0.06, w: size, h: size, valign: 'middle', align: 'center',
        fontFace: FONT_BODY, fontSize: 13, bold: true, color: C.white, margin: 0,
      });
      s.addText(step.runs(), {
        x: railX + 1.15, y, w: CW - 1.3, h: rowH - 0.06, valign: 'middle',
        fontFace: tx.body.fontFace, fontSize: 14, color: textColor, fit: 'shrink', margin: 0,
      });
    });
  }
  addBrand(s, dark);
  addPager(s, index, total, dark);
}

/**
 * Export dari `document.pptx.slides`: setiap slide dirender sesuai `layout`
 * (cover/split/cards/kpi/timeline/closing/content), lalu transisi OOXML
 * disuntikkan sesuai `slide.transition`.
 */
async function buildSlidesPptx(document) {
  const accent = hexCss(document?.design?.accent, C.accent);
  const slides = Array.isArray(document?.pptx?.slides) ? document.pptx.slides : [];
  const pptx = new PptxGenJS();
  // LAYOUT_WIDE = 13.333 × 7.5 in (16:9) — koordinat layout memakai kanvas ini.
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'HelpurWork';
  pptx.company = 'HelpurWork';
  pptx.title = document?.title || 'Dokumen';
  pptx.subject = 'Dibuat dengan HelpurWork — AI Document & Proposal Generator';

  slides.forEach((slide, index) => {
    const layout = slide?.layout || (index === 0 ? 'cover' : 'content');
    const ctx = { pptx, slide, index, total: slides.length, accent, document };
    const tx = slideTextStyles(slide, isDark(hexCss(slide?.styles?.bgColor, C.paper)));
    const parts = slideParts(slide?.content, { ...tx.body, fontSize: tx.body.fontSize }, accent);

    switch (layout) {
      case 'cover': coverSlide({ ...ctx, parts }); break;
      case 'closing': closingSlide({ ...ctx, parts }); break;
      case 'split': splitSlide({ ...ctx, parts }); break;
      case 'cards': parts.items.length ? cardsSlide({ ...ctx, parts }) : contentSlide({ ...ctx, parts }); break;
      case 'kpi': statPairs(parts.items).length ? kpiSlide({ ...ctx, parts }) : contentSlide({ ...ctx, parts }); break;
      case 'timeline': parts.items.length ? timelineSlide({ ...ctx, parts }) : contentSlide({ ...ctx, parts }); break;
      case 'content':
      default: contentSlide({ ...ctx, parts });
    }
  });

  const output = await pptx.write({ outputType: 'nodebuffer' });
  const buffer = Buffer.isBuffer(output) ? output : Buffer.from(output);
  return injectSlideTransitions(buffer, slides.map((slide) => slide?.transition));
}

/** Export PPTX: utamakan slides hasil editor; fallback ke builder legacy (sections). */
export async function buildPptx(document) {
  if (Array.isArray(document?.pptx?.slides) && document.pptx.slides.length) {
    return buildSlidesPptx(document);
  }
  return buildLegacyPptx(document);
}

