import { clampText, formatRupiah, parseNumber, sameLabel, slugify, splitLines, titleCase } from './text.js';

/**
 * Placeholder merah: satu-satunya cara sistem menandai data yang belum diisi.
 * Format baku: [ISI_MANUAL: Label Data]
 */
export const PLACEHOLDER_TEST = /\[ISI_MANUAL:[^\]\n]*\]/;
export const PLACEHOLDER_RE = /\[ISI_MANUAL:[^\]\n]*\]/g;

export function placeholderFor(label) {
  return `[ISI_MANUAL: ${String(label || 'Data').trim()}]`;
}

export function hasPlaceholder(value) {
  return typeof value === 'string' && PLACEHOLDER_TEST.test(value);
}

export function emptySlots(skill) {
  const slots = {};
  for (const slot of skill.slots) {
    slots[slot.key] = { status: 'pending', value: '', question: slot.question, updatedAt: null };
  }
  return slots;
}

export function buildChecklist(skill, slotsState) {
  return skill.slots.map((slot) => {
    const state = slotsState?.[slot.key];
    const status = ['pending', 'done', 'manual_red'].includes(state?.status) ? state.status : 'pending';
    return {
      id: slot.key,
      label: slot.label,
      status,
      required: slot.required,
      kind: slot.kind,
      section: slot.section,
      preview: status === 'done' && state?.value ? clampText(state.value, 90) : null,
    };
  });
}

export function computeProgress(checklist) {
  const total = checklist.length || 0;
  const done = checklist.filter((i) => i.status === 'done').length;
  const manualRed = checklist.filter((i) => i.status === 'manual_red').length;
  const pending = Math.max(0, total - done - manualRed);
  return {
    total,
    done,
    manualRed,
    pending,
    percent: total ? Math.round((done / total) * 100) : 0,
    resolvedPercent: total ? Math.round(((done + manualRed) / total) * 100) : 0,
  };
}

/* ------------------------------------------------------------------ *
 * Parser nilai slot -> struktur dokumen
 * ------------------------------------------------------------------ */

function findIndexColumn(columns) {
  return columns.findIndex((col, i) => i === 0 && ((col.align === 'center' && Number(col.width || 0) <= 12)
    || ['no', 'nomor'].includes(col.key)));
}

export function placeholderTable(bpSection, slotDef) {
  const columns = bpSection.columns || [];
  const row = {};
  let marked = false;
  for (const col of columns) {
    if (col.align === 'left') {
      row[col.key] = marked ? placeholderFor(col.label) : placeholderFor(slotDef?.label || bpSection.label);
      marked = true;
    } else {
      row[col.key] = '—';
    }
  }
  const totals = bpSection.totalLabel
    ? [{ label: bpSection.totalLabel, value: placeholderFor(bpSection.totalLabel) }]
    : [];
  return { columns, rows: [row], totals };
}

export function placeholderSection(bpSection, slotDef) {
  const base = {
    id: bpSection.id,
    slot: bpSection.slot,
    label: bpSection.label,
    kind: bpSection.kind,
  };
  const ph = placeholderFor(slotDef?.label || bpSection.label);
  switch (bpSection.kind) {
    case 'kv':
      return {
        ...base,
        items: (bpSection.items?.length ? bpSection.items : [bpSection.label])
          .map((label) => ({ label, value: placeholderFor(label) })),
      };
    case 'list':
      return { ...base, list: [ph] };
    case 'table':
      return { ...base, table: placeholderTable(bpSection, slotDef) };
    case 'signature':
      return {
        ...base,
        signature: {
          place: placeholderFor('Kota'),
          date: placeholderFor('Tanggal Surat'),
          blocks: [{ role: placeholderFor('Jabatan Penandatangan'), name: placeholderFor('Nama Penandatangan') }],
        },
      };
    case 'text':
    default:
      return { ...base, kind: 'text', paragraphs: [ph] };
  }
}

export function parseParagraphs(text) {
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => clampText(p, 4000));
}

export function parseListItems(text) {
  let lines = splitLines(text).map((line) => line.replace(/^\s*(?:[-*•–—]|\d+[.)])\s*/, '').trim())
    .filter(Boolean);
  if (lines.length === 1 && /[;]/.test(lines[0])) {
    lines = lines[0].split(';').map((l) => l.trim()).filter(Boolean);
  }
  return lines.map((l) => clampText(l, 600));
}

/** Pecah teks KV menjadi segmen "Label: nilai" (mendukung pemisah titik koma dalam satu baris). */
function kvSegments(text) {
  const out = [];
  for (const line of splitLines(text)) {
    for (const part of line.split(/\s*;\s*/)) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      if (/^[^:]{2,40}:\s*.+/.test(trimmed)) out.push(trimmed);
      else if (out.length) out[out.length - 1] = `${out[out.length - 1]}; ${trimmed}`;
      else out.push(trimmed);
    }
  }
  return out;
}

export function parseKvItems(text, labels = [], slotDef) {
  const items = [];
  const used = new Set();
  for (const line of kvSegments(text)) {
    const match = line.match(/^([^:]{2,40}):\s*(.+)$/);
    if (match) {
      const key = match[1].trim();
      const value = match[2].trim();
      const label = labels.find((l) => sameLabel(l, key));
      if (label) used.add(label);
      items.push({ label: label || titleCase(key), value: clampText(value, 600) });
      continue;
    }
    const next = labels.find((l) => !used.has(l));
    if (next) {
      used.add(next);
      items.push({ label: next, value: clampText(line, 600) });
    } else {
      items.push({ label: slotDef?.label || 'Keterangan', value: clampText(line, 600) });
    }
  }
  return items;
}

export function parseSignature(text) {
  const lines = splitLines(text);
  const result = { place: '', date: '', blocks: [{ role: '', name: '' }] };
  const loose = [];
  for (const line of lines) {
    const match = line.match(/^([^:]{2,40}):\s*(.+)$/);
    if (!match) {
      loose.push(line);
      continue;
    }
    const key = match[1].toLowerCase();
    const value = match[2].trim();
    if (/kota|tempat/.test(key)) result.place = value;
    else if (/tanggal/.test(key)) result.date = value;
    else if (/jabatan|role/.test(key)) result.blocks[0].role = value;
    else if (/nama/.test(key)) result.blocks[0].name = value;
    else loose.push(line);
  }
  if (!result.blocks[0].role && !result.blocks[0].name && loose.length) {
    if (loose.length >= 2) {
      result.blocks[0].role = loose[0];
      result.blocks[0].name = loose.slice(1).join(', ');
    } else {
      const parts = loose[0].split(',').map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        result.blocks[0].role = parts[0];
        result.blocks[0].name = parts.slice(1).join(', ');
      } else {
        result.blocks[0].name = loose[0];
      }
    }
  } else if (loose.length) {
    result.blocks[0].name = [result.blocks[0].name, ...loose].filter(Boolean).join(', ');
  }
  if (!result.blocks[0].role) result.blocks[0].role = placeholderFor('Jabatan');
  if (!result.blocks[0].name) result.blocks[0].name = placeholderFor('Nama');
  return result;
}

const QTY_KEYS = ['qty', 'kuantitas', 'volume', 'jumlah_item'];
const PRICE_KEYS = ['harga', 'harga_satuan', 'unit_price'];

function parseLooseRow(line) {
  const patterns = [
    /^(.+?)\s*[:=]\s*(\d[\d.,]*)\s*(.*?)\s*(?:[×*@]|\s[xX]\s)\s*(?:Rp\.?\s*)?([\d.,]+)\s*$/,
    /^(.+?)\s+(\d[\d.,]*)\s*([^\d]{0,14}?)\s*(?:[×*@]|\s[xX]\s)\s*(?:Rp\.?\s*)?([\d.,]+)\s*$/i,
    /^(.+?)\s+(\d[\d.,]*)\s*([^\d]{0,14}?)\s+@?\s*Rp\.?\s*([\d.,]{4,})\s*$/i,
  ];
  for (const pattern of patterns) {
    const match = line.match(pattern);
    if (!match) continue;
    const qty = parseNumber(match[2]);
    const harga = parseNumber(match[4]);
    if (qty != null && harga != null) {
      return {
        uraian: match[1].replace(/[-:,]$/, '').trim(),
        qty,
        satuan: String(match[3] || '').replace(/^(x|×|@|rp\.?)\s*/i, '').replace(/[-:,]$/, '').trim(),
        harga,
      };
    }
  }
  return null;
}

export function parseTableValue(bpSection, rawValue) {
  const columns = bpSection.columns || [];
  const lines = splitLines(rawValue);
  if (!columns.length) return { columns: [], rows: [{ uraian: clampText(rawValue, 2000) }], totals: [] };

  const idxIndex = findIndexColumn(columns);
  const idxCol = idxIndex >= 0 ? columns[idxIndex] : null;
  const valueCols = columns.filter((_, i) => i !== idxIndex);
  const leftCol = valueCols.find((c) => c.align === 'left');
  const computeKey = bpSection.computeColumn && columns.some((c) => c.key === bpSection.computeColumn)
    ? bpSection.computeColumn
    : null;
  const priceCol = valueCols.find((c) => c.key !== computeKey && PRICE_KEYS.includes(c.key))
    || valueCols.find((c) => c.key !== computeKey && c.align === 'right');
  const qtyCol = valueCols.find((c) => QTY_KEYS.includes(c.key))
    || (computeKey ? valueCols.find((c) => c.align === 'center') : null);
  const satuanCol = valueCols.find((c) => ['satuan', 'unit'].includes(c.key));

  const rows = [];
  let canCompute = Boolean(computeKey);

  for (const line of lines) {
    const row = {};
    if (idxCol) row[idxCol.key] = String(rows.length + 1);
    for (const col of valueCols) row[col.key] = '—';

    if (/[|;]/.test(line)) {
      let cells = line.split(/[|;]/).map((c) => c.trim());
      if (idxCol && cells.length >= columns.length) cells = cells.slice(1);
      if (cells.length > valueCols.length) {
        const overflow = cells.splice(valueCols.length);
        const target = Math.max(0, cells.length - 1);
        cells[target] = `${cells[target]} ${overflow.join(' ')}`.trim();
      }
      cells.forEach((cell, i) => {
        const col = valueCols[i];
        if (col && cell) row[col.key] = cell;
      });
    } else {
      const loose = parseLooseRow(line);
      if (loose) {
        if (leftCol) row[leftCol.key] = loose.uraian;
        if (qtyCol) row[qtyCol.key] = String(loose.qty);
        if (satuanCol) row[satuanCol.key] = loose.satuan || '—';
        if (priceCol) row[priceCol.key] = formatRupiah(loose.harga);
      } else if (leftCol) {
        row[leftCol.key] = line;
      }
    }

    if (computeKey) {
      const qtyVal = qtyCol ? parseNumber(row[qtyCol.key]) : null;
      const priceVal = priceCol ? parseNumber(row[priceCol.key]) : null;
      if (qtyVal != null && priceVal != null) {
        row[computeKey] = formatRupiah(qtyVal * priceVal);
      } else {
        canCompute = false;
        row[computeKey] = placeholderFor(columns.find((c) => c.key === computeKey)?.label || 'Jumlah');
      }
    }
    rows.push(row);
  }

  if (!rows.length) return placeholderTable(bpSection, null);

  const totals = [];
  let note;
  if (bpSection.totalLabel) {
    let total = null;
    if (computeKey && canCompute) {
      const sum = rows.reduce((acc, row) => acc + (parseNumber(row[computeKey]) || 0), 0);
      if (sum > 0) total = sum;
    }
    totals.push({
      label: bpSection.totalLabel,
      value: total != null ? formatRupiah(total) : placeholderFor(bpSection.totalLabel),
    });
    if (total != null) note = 'Total dihitung otomatis dari rincian yang Anda isi.';
  }
  return { columns, rows, totals, note };
}

export function sectionFromValue(bpSection, slotDef, rawValue) {
  const value = clampText(rawValue || '', 12000);
  if (!value.trim()) return placeholderSection(bpSection, slotDef);
  const base = { id: bpSection.id, slot: bpSection.slot, label: bpSection.label, kind: bpSection.kind };
  switch (bpSection.kind) {
    case 'kv':
      return { ...base, items: parseKvItems(value, bpSection.items || [], slotDef) };
    case 'list':
      return { ...base, list: parseListItems(value) };
    case 'table':
      return { ...base, table: parseTableValue(bpSection, value) };
    case 'signature':
      return { ...base, signature: parseSignature(value) };
    case 'text':
    default:
      return { ...base, kind: 'text', paragraphs: parseParagraphs(value) };
  }
}

export function buildDocumentFromSlots(skill, slotsState, ctx = {}) {
  const bp = skill.blueprint;
  const preferenceSlot = skill.slots.find((s) => s.kind === 'preference');
  const subtitle = ctx.topic
    ? clampText(ctx.topic, 140)
    : placeholderFor(bp.subtitleLabel || 'Nama Kegiatan');

  return {
    title: bp.title || skill.name,
    subtitle,
    design: {
      style: slotsState?.[preferenceSlot?.key]?.value || 'formal-minimalis',
      accent: skill.accent,
    },
    sections: bp.sections.map((sec) => {
      const slotDef = skill.slots.find((s) => s.key === sec.slot);
      const state = slotsState?.[sec.slot];
      return state?.status === 'done' ? sectionFromValue(sec, slotDef, state.value) : placeholderSection(sec, slotDef);
    }),
  };
}

/* ------------------------------------------------------------------ *
 * Normalisasi dokumen dari LLM + penjaga placeholder
 * ------------------------------------------------------------------ */

const KIND_ALIAS = {
  paragraph: 'text', paragraphs: 'text', text: 'text',
  bullet: 'list', bullets: 'list', list: 'list',
  kv: 'kv', keyvalue: 'kv', 'key-value': 'kv', identity: 'kv',
  table: 'table', rab: 'table', grid: 'table',
  signature: 'signature', sign: 'signature', ttd: 'signature',
};

export function asText(value, max = 3000) {
  if (value == null) return '';
  if (typeof value === 'string') return clampText(value, max);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map((v) => asText(v, max)).filter(Boolean).join('\n');
  if (typeof value === 'object') return asText(value.text ?? value.value ?? value.label ?? '', max);
  return '';
}

function toStringArray(input) {
  if (!Array.isArray(input)) return input ? [asText(input)].filter(Boolean) : [];
  return input.map((v) => asText(v)).filter(Boolean);
}

function normalizeColumns(input, rows) {
  let columns = Array.isArray(input)
    ? input.map((c) => ({
      key: String(c?.key || c?.label || '').trim(),
      label: asText(c?.label || c?.key || '', 80),
      align: ['left', 'center', 'right'].includes(c?.align) ? c.align : 'left',
      width: Number(c?.width) > 0 ? Number(c?.width) : null,
    })).filter((c) => c.key)
    : [];
  if (!columns.length && rows.length && rows[0] && typeof rows[0] === 'object' && !Array.isArray(rows[0])) {
    columns = Object.keys(rows[0]).slice(0, 12).map((key) => ({ key, label: titleCase(key.replace(/_/g, ' ')), align: 'left', width: null }));
  }
  return columns;
}

export function normalizeSection(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const kind = KIND_ALIAS[String(raw.kind || '').toLowerCase()] || 'text';
  const base = {
    id: slugify(raw.id || raw.slot || raw.label || raw.heading || 'bagian', 'bagian'),
    slot: raw.slot ? String(raw.slot) : null,
    label: asText(raw.label || raw.heading || raw.title || 'Bagian', 160) || 'Bagian',
    kind,
  };

  if (kind === 'kv') {
    const source = Array.isArray(raw.items) ? raw.items : (Array.isArray(raw.rows) ? raw.rows : []);
    const items = source.map((entry) => {
      if (typeof entry === 'string') return { label: base.label, value: clampText(entry, 600) };
      return {
        label: asText(entry?.label ?? entry?.key ?? entry?.name ?? 'Keterangan', 160),
        value: clampText(asText(entry?.value ?? entry?.content ?? '', 1200), 1200),
      };
    }).filter((item) => item.label || item.value);
    return { ...base, items };
  }

  if (kind === 'list') {
    return { ...base, list: toStringArray(raw.list ?? raw.items ?? raw.bullets ?? raw.points).map((l) => clampText(l, 600)) };
  }

  if (kind === 'table') {
    const source = raw.table && typeof raw.table === 'object' ? raw.table : raw;
    const rawRows = Array.isArray(source.rows) ? source.rows : (Array.isArray(raw.rows) ? raw.rows : []);
    const columns = normalizeColumns(source.columns ?? raw.columns, rawRows);
    const rows = rawRows.map((row) => {
      const out = {};
      if (Array.isArray(row)) {
        columns.forEach((col, i) => { out[col.key] = asText(row[i], 500); });
        return out;
      }
      if (row && typeof row === 'object') {
        for (const col of columns) out[col.key] = asText(row[col.key] ?? row[col.label] ?? '', 500);
        for (const [key, value] of Object.entries(row)) {
          if (!(key in out)) out[key] = asText(value, 500);
        }
        return out;
      }
      if (columns.length) out[columns[0].key] = asText(row, 500);
      return out;
    });
    const totals = (Array.isArray(source.totals) ? source.totals : []).map((entry) => (typeof entry === 'string'
      ? { label: 'Total', value: clampText(entry, 200) }
      : { label: asText(entry?.label ?? 'Total', 120), value: clampText(asText(entry?.value ?? '', 200), 200) }));
    const note = asText(source.note, 240);
    return { ...base, table: { columns, rows, totals, ...(note ? { note } : {}) } };
  }

  if (kind === 'signature') {
    const sig = raw.signature && typeof raw.signature === 'object' ? raw.signature : raw;
    const rawBlocks = Array.isArray(sig.blocks) ? sig.blocks : (sig.role || sig.name ? [sig] : []);
    const blocks = rawBlocks.map((block) => ({
      role: asText(block?.role ?? block?.jabatan ?? block?.position ?? '', 160),
      name: asText(block?.name ?? block?.nama ?? '', 160),
    })).filter((block) => block.role || block.name);
    return {
      ...base,
      signature: { place: asText(sig.place ?? sig.kota ?? '', 120), date: asText(sig.date ?? sig.tanggal ?? '', 120), blocks },
    };
  }

  const paragraphs = toStringArray(raw.paragraphs ?? raw.paragraph ?? raw.content ?? raw.text ?? raw.body)
    .map((p) => clampText(p, 4000));
  return { ...base, kind: 'text', paragraphs };
}

/** Pastikan setiap slot yang belum selesai punya penanda merah di dokumen. */
export function ensurePlaceholders(doc, skill, slotsState) {
  for (const slot of skill.slots) {
    if (slot.kind === 'preference') continue;
    const status = slotsState?.[slot.key]?.status || 'pending';
    if (status === 'done') continue;

    const bpSec = skill.blueprint.sections.find((s) => s.slot === slot.key) || null;
    let section = doc.sections.find((s) => s.slot === slot.key) || (bpSec ? doc.sections.find((s) => s.id === bpSec.id) : null);
    if (!section) {
      if (!bpSec) continue;
      doc.sections.push(placeholderSection(bpSec, slot));
      continue;
    }
    if (!section.slot) section.slot = slot.key;
    if (PLACEHOLDER_TEST.test(JSON.stringify(section))) continue;

    const ph = placeholderFor(slot.label);
    switch (section.kind) {
      case 'kv':
        section.items = [...(section.items || []), { label: slot.label, value: ph }];
        break;
      case 'list':
        section.list = [...(section.list || []), ph];
        break;
      case 'table': {
        section.table = section.table || { columns: [], rows: [], totals: [] };
        const row = {};
        for (const col of section.table.columns || []) row[col.key] = col.align === 'left' ? ph : '—';
        section.table.rows = [...(section.table.rows || []), row];
        if (section.table.totals?.length && !section.table.totals.some((t) => PLACEHOLDER_TEST.test(t.value || ''))) {
          section.table.totals = section.table.totals.map((t) => ({ ...t, value: placeholderFor(t.label || 'Total') }));
        }
        break;
      }
      case 'signature':
        section.signature = section.signature || { place: '', date: '', blocks: [] };
        section.signature.blocks = [...(section.signature.blocks || []), { role: slot.label, name: ph }];
        break;
      default:
        section.paragraphs = [...(section.paragraphs || []), ph];
    }
  }
  return doc;
}

export function normalizeDocument(input, skill, slotsState, ctx = {}) {
  const bp = skill.blueprint;
  const src = input && typeof input === 'object' ? input : {};
  const preferenceSlot = skill.slots.find((s) => s.kind === 'preference');

  const doc = {
    title: asText(src.title, 160) || bp.title || skill.name,
    subtitle: asText(src.subtitle, 160) || (ctx.topic ? clampText(ctx.topic, 140) : null),
    design: {
      style: asText(src.design?.style, 60) || slotsState?.[preferenceSlot?.key]?.value || 'formal-minimalis',
      accent: /^#[0-9a-fA-F]{6}$/.test(src.design?.accent || '') ? src.design.accent : skill.accent,
    },
    sections: [],
  };

  const rawSections = Array.isArray(src.sections) ? src.sections.slice(0, 24) : [];
  for (const raw of rawSections) {
    const section = normalizeSection(raw);
    if (section) doc.sections.push(section);
  }

  for (const bpSec of bp.sections) {
    const exists = doc.sections.some((s) => (s.slot && s.slot === bpSec.slot) || s.id === bpSec.id);
    if (!exists) doc.sections.push(placeholderSection(bpSec, skill.slots.find((s) => s.key === bpSec.slot)));
  }

  const order = new Map(bp.sections.map((s, i) => [s.slot || s.id, i]));
  const indexOf = (section) => {
    for (const key of [section.slot, section.id]) {
      if (key && order.has(key)) return order.get(key);
    }
    return 999;
  };
  doc.sections.sort((a, b) => indexOf(a) - indexOf(b));

  ensurePlaceholders(doc, skill, slotsState);
  return doc;
}

/** Gabungkan checklist balasan AI dengan state slot lokal (sumber id tetap dari skills.md). */
export function mergeChecklist(skill, slotsState, incoming, options = {}) {
  const map = new Map();
  if (Array.isArray(incoming)) {
    for (const item of incoming) {
      const id = String(item?.id ?? item?.key ?? '').trim();
      if (id) map.set(id, item);
    }
  }
  const next = {};
  for (const slot of skill.slots) {
    const prev = slotsState?.[slot.key] || { status: 'pending', value: '', question: slot.question, updatedAt: null };
    const hit = map.get(slot.key)
      || [...map.values()].find((item) => sameLabel(item?.label, slot.label));
    let status = ['pending', 'done', 'manual_red'].includes(hit?.status) ? hit.status : prev.status;
    // Draf pertama: belum ada yang di-skip user, jadi semua slot kosong = pending (bukan manual_red).
    if (options.firstTurn && status === 'manual_red') status = 'pending';
    const value = hit && typeof hit.value === 'string' && hit.value.trim()
      ? clampText(hit.value, 6000)
      : prev.value;
    next[slot.key] = { ...prev, status, value, question: slot.question };
  }
  return next;
}

export function collectPlaceholders(value, out = []) {
  if (typeof value === 'string') {
    const found = value.match(PLACEHOLDER_RE);
    if (found) out.push(...found);
  } else if (Array.isArray(value)) {
    value.forEach((item) => collectPlaceholders(item, out));
  } else if (value && typeof value === 'object') {
    Object.values(value).forEach((item) => collectPlaceholders(item, out));
  }
  return out;
}
