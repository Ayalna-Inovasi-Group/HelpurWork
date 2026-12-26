/**
 * Daftar font standar Microsoft Word / Office + font UI aplikasi.
 * Dipakai bersama oleh `DocxLiveEditor` dan `PptxLiveEditor` lewat dropdown `ToolFontSelect`.
 *
 * Nama font diteruskan apa adanya ke exporter `.docx` (`TextRun.font` lewat `htmlToDocx`)
 * dan `.pptx` (`fontFace` pada `slideTextStyles` / run inline), jadi font pilihan user
 * tetap ikut terbawa saat export.
 */
export const FONT_GROUPS = [
  {
    label: 'App',
    fonts: ['Lexend', 'Shippori Antique B1'],
  },
  {
    label: 'Sans-Serif · Office & web safe',
    fonts: [
      'Calibri',
      'Aptos',
      'Arial',
      'Helvetica',
      'Verdana',
      'Tahoma',
      'Trebuchet MS',
      'Segoe UI',
      'Century Gothic',
      'Franklin Gothic Medium',
      'Gill Sans',
      'Lucida Sans Unicode',
    ],
  },
  {
    label: 'Serif · formal & official documents',
    fonts: [
      'Times New Roman',
      'Cambria',
      'Georgia',
      'Garamond',
      'Palatino Linotype',
      'Book Antiqua',
      'Baskerville',
    ],
  },
  {
    label: 'Monospace',
    fonts: ['Courier New', 'Consolas', 'Lucida Console'],
  },
  {
    label: 'Display & others',
    fonts: ['Impact', 'Comic Sans MS'],
  },
];

/** Daftar datar (kompatibilitas) — turunan dari FONT_GROUPS. */
export const FONT_FAMILIES = FONT_GROUPS.flatMap((group) => group.fonts);

/** Stack CSS untuk preview font di dropdown (nama di-quote + fallback sans-serif). */
export function fontPreviewStack(name) {
  const family = String(name || '').replace(/"/g, '').trim();
  if (!family) return 'inherit';
  return `"${family}", sans-serif`;
}

export const FONT_SIZES = [10, 11, 12, 13, 14, 16, 18, 20, 22, 24, 28, 32, 36];

export const TEXT_COLORS = ['#063737', '#A25524', '#808000', '#DC2626', '#2563EB', '#7C3AED', '#000000', '#FFFFFF'];

export const HIGHLIGHT_COLORS = ['transparent', '#FEE2E2', '#FDE68A', '#BBF7D0', '#BFDBFE', '#E8C9CF'];

export const PLACEHOLDER_SPLIT = /(\[ISI_MANUAL:[^\]\n]*\])/g;

/** Pecah teks menjadi bagian biasa & placeholder merah (untuk render React). */
export function splitPlaceholders(text) {
  const value = String(text ?? '');
  if (!value) return [];
  return value.split(PLACEHOLDER_SPLIT).filter(Boolean).map((part) => ({
    text: part,
    placeholder: part.startsWith('[ISI_MANUAL:'),
  }));
}

export function countPlaceholders(text) {
  const matches = String(text ?? '').match(/\[ISI_MANUAL:[^\]\n]*\]/g);
  return matches ? matches.length : 0;
}

/** Bungkus setiap [ISI_MANUAL: ...] di dalam contentEditable menjadi badge merah. */
export function paintPlaceholders(root) {
  if (!root) return false;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  let changed = false;

  for (const node of nodes) {
    const parent = node.parentElement;
    if (!parent || parent.closest('.manual-placeholder')) continue;
    const text = node.nodeValue || '';
    if (!text.includes('[ISI_MANUAL:')) continue;
    const re = /\[ISI_MANUAL:[^\]\n]*\]/g;
    const doc = node.ownerDocument;
    let fragment = null;
    let last = 0;
    let match;
    while ((match = re.exec(text)) !== null) {
      if (!fragment) fragment = doc.createDocumentFragment();
      if (match.index > last) fragment.appendChild(doc.createTextNode(text.slice(last, match.index)));
      const span = doc.createElement('span');
      span.className = 'manual-placeholder';
      span.setAttribute('contenteditable', 'false');
      span.setAttribute('title', 'Manual data — delete this badge and type the value');
      span.textContent = match[0];
      fragment.appendChild(span);
      last = match.index + match[0].length;
    }
    if (!fragment) continue;
    if (last < text.length) fragment.appendChild(doc.createTextNode(text.slice(last)));
    node.parentNode.replaceChild(fragment, node);
    changed = true;
  }
  return changed;
}

export function getCaretOffset(root) {
  const selection = window.getSelection();
  if (!root || !selection || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer)) return null;
  const pre = range.cloneRange();
  pre.selectNodeContents(root);
  pre.setEnd(range.startContainer, range.startOffset);
  return pre.toString().length;
}

export function setCaretOffset(root, offset) {
  if (!root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
  let remaining = Math.max(0, offset);
  let node = walker.nextNode();
  while (node) {
    const length = node.nodeValue.length;
    if (remaining <= length) {
      const range = document.createRange();
      range.setStart(node, remaining);
      range.collapse(true);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      return;
    }
    remaining -= length;
    node = walker.nextNode();
  }
  const range = document.createRange();
  range.selectNodeContents(root);
  range.collapse(false);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

/** Jalankan mutasi DOM sambil menjaga posisi kursor di contentEditable. */
export function withCaretPreserved(root, mutate) {
  if (!root) return;
  const active = document.activeElement;
  const focused = active === root || root.contains(active);
  const offset = focused ? getCaretOffset(root) : null;
  mutate();
  if (focused && offset != null) setCaretOffset(root, offset);
}

export function execCommand(command, value = null) {
  try {
    document.execCommand(command, false, value);
  } catch {
    /* perintah tidak didukung browser */
  }
}

function insertStyledSpan(range, styles) {
  const span = document.createElement('span');
  Object.assign(span.style, styles);
  span.appendChild(document.createTextNode('\u200b'));
  range.insertNode(span);
  const next = document.createRange();
  next.setStart(span.firstChild, 1);
  next.collapse(true);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(next);
}

/** Terapkan gaya inline ke seleksi (atau siapkan gaya untuk ketikan berikutnya). */
export function applyStyle(styles) {
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount) return false;
  const range = selection.getRangeAt(0);
  if (!range.commonAncestorContainer || !document.contains(range.commonAncestorContainer)) return false;

  if (range.collapsed) {
    insertStyledSpan(range, styles);
    return true;
  }
  const span = document.createElement('span');
  Object.assign(span.style, styles);
  try {
    range.surroundContents(span);
  } catch {
    const fragment = range.extractContents();
    span.appendChild(fragment);
    range.insertNode(span);
  }
  const next = document.createRange();
  next.selectNodeContents(span);
  selection.removeAllRanges();
  selection.addRange(next);
  return true;
}

/** Ambil HTML bersih dari root contentEditable (tanpa atribut contenteditable sisa). */
export function readEditableHtml(root) {
  if (!root) return '';
  return root.innerHTML;
}

/** HTML → teks polos untuk thumbnail slide. */
export function htmlToPlain(html, max = 160) {
  const value = String(html ?? '');
  if (!value) return '';
  const text = typeof document !== 'undefined'
    ? (() => {
      const div = document.createElement('div');
      div.innerHTML = value;
      return div.textContent || '';
    })()
    : value.replace(/<[^>]+>/g, ' ');
  return text.replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Cek apakah seleksi saat ini tidak kosong dan berada di dalam root. */
export function hasRangeIn(root) {
  const selection = window.getSelection();
  if (!root || !selection || !selection.rangeCount) return false;
  const range = selection.getRangeAt(0);
  return root.contains(range.commonAncestorContainer) && !range.collapsed;
}

