import ExcelJS from 'exceljs';
import { sectionsToSheets } from '../documentFormats.js';
import { PALETTE, statusBadge, tintOf } from './palette.js';

/**
 * Export XLSX dari `document.xlsx.sheets` (hasil editor Live Preview).
 *
 * Selain menulis gaya sel (bold/italic/fontSize/color/fill/align) dan formula
 * dasar (=SUM / =AVERAGE / =COUNT), exporter ini menambahkan lapisan visual
 * siap pakai untuk manajemen:
 * - banner judul 2 baris (merge, latar `#063737`, teks putih),
 * - baris KPI otomatis di atas tabel (rumus hidup SUM/COUNT/AVERAGE),
 * - header kolom solid + zebra striping + border rapi + freeze pane,
 * - badge warna untuk kolom status (Selesai / Proses / Belum),
 * - format mata uang `"Rp" #,##0` + lebar kolom auto-fit.
 */

const INK = PALETTE.ink;
const RED = PALETTE.red;
const RED_BG = PALETTE.redBg;

const CURRENCY_HEAD_RE = /(harga|nominal|biaya|jumlah|total|anggaran|rab|tarif|omzet|pendapatan|pengeluaran|saldo|dana|investasi|nilai|gaji|honor|unit ?price|subtotal|\brp\b)/i;
const CURRENCY_VALUE_RE = /^\s*rp\.?\s?[\d.,]+/i;
const STATUS_HEAD_RE = /(status|keadaan|progres|progress|pembayaran|state|tahap)/i;
const TOTAL_ROW_RE = /^(total|jumlah total|subtotal|grand total|jumlah keseluruhan)\b/i;
const NUMBER_FMT_RP = '"Rp" #,##0';
const THIN_BORDER = { style: 'thin', color: { argb: `FF${PALETTE.line}` } };
const ALL_BORDERS = { top: THIN_BORDER, left: THIN_BORDER, bottom: THIN_BORDER, right: THIN_BORDER };


function hex(value, fallback = INK) {
  const raw = String(value || '').replace('#', '').trim();
  return /^[0-9a-fA-F]{6}$/.test(raw) ? raw.toUpperCase() : fallback;
}

function colToIndex(label) {
  let index = 0;
  for (const ch of String(label).toUpperCase()) {
    const code = ch.charCodeAt(0);
    if (code < 65 || code > 90) return -1;
    index = index * 26 + (code - 64);
  }
  return index - 1;
}

function parseNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  let raw = String(value ?? '').trim();
  if (!raw) return null;
  raw = raw.replace(/rp\.?/gi, '').replace(/\s/g, '');
  if (!/^-?[\d.,]+$/.test(raw)) return null;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(raw)) {
    raw = raw.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d+,\d+$/.test(raw)) {
    raw = raw.replace(',', '.');
  } else {
    raw = raw.replace(/,/g, '');
  }
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

function plainNumber(value) {
  const raw = String(value ?? '').trim();
  if (!raw || /^0\d/.test(raw)) return null;
  if (!/^-?\d+(\.\d+)?$/.test(raw)) return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

function makeSheetResolver(rows) {
  const cache = new Map();
  const raw = (col, row) => String(rows[row]?.[col]?.value ?? '');
  const get = (col, row, depth = 0) => {
    if (depth > 12 || col < 0 || row < 0) return null;
    const key = `${col}:${row}`;
    if (cache.has(key)) return cache.get(key);
    const value = raw(col, row);
    let out;
    if (value.startsWith('=') && value.length > 1) {
      out = evaluateExpression(value.slice(1), get, depth);
    } else {
      out = parseNumber(value);
    }
    cache.set(key, out);
    return out;
  };
  return { get };
}

function evalFunction(name, argText, get, depth) {
  const fn = name.toUpperCase();
  const numbers = [];
  for (const arg of String(argText).split(/[;,]/)) {
    const part = arg.trim();
    if (!part) continue;
    const range = part.match(/^\$?([A-Za-z]{1,3})\$?(\d{1,4})\s*:\s*\$?([A-Za-z]{1,3})\$?(\d{1,4})$/);
    if (range) {
      const c1 = colToIndex(range[1]);
      const r1 = Number(range[2]) - 1;
      const c2 = colToIndex(range[3]);
      const r2 = Number(range[4]) - 1;
      const cLo = Math.min(c1, c2);
      const cHi = Math.max(c1, c2);
      const rLo = Math.min(r1, r2);
      const rHi = Math.max(r1, r2);
      for (let r = rLo; r <= rHi; r += 1) {
        for (let c = cLo; c <= cHi; c += 1) {
          const value = get(c, r, depth + 1);
          if (value != null) numbers.push(value);
        }
      }
      continue;
    }
    const cell = part.match(/^\$?([A-Za-z]{1,3})\$?(\d{1,4})$/);
    if (cell) {
      const value = get(colToIndex(cell[1]), Number(cell[2]) - 1, depth + 1);
      if (value != null) numbers.push(value);
      continue;
    }
    const num = parseNumber(part);
    if (num != null) numbers.push(num);
  }
  if (!numbers.length) return fn === 'COUNT' ? 0 : 0;
  if (fn === 'COUNT') return numbers.length;
  if (fn === 'AVERAGE' || fn === 'AVG') return numbers.reduce((a, b) => a + b, 0) / numbers.length;
  if (fn === 'MIN') return Math.min(...numbers);
  if (fn === 'MAX') return Math.max(...numbers);
  return numbers.reduce((a, b) => a + b, 0);
}

function evaluateExpression(body, get, depth = 0) {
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
    const value = get(colToIndex(col), Number(row) - 1, depth + 1);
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

function safeSheetName(name, index, used) {
  const base = String(name || `Sheet ${index + 1}`)
    .replace(/[[\]:*?/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 31) || `Sheet ${index + 1}`;
  let candidate = base;
  let counter = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` (${counter})`;
    candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    counter += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function cellFont(style = {}) {
  const font = {
    name: style.fontFamily || 'Lexend',
    size: Math.min(48, Math.max(8, Number(style.fontSize) || 11)),
    bold: Boolean(style.bold),
    italic: Boolean(style.italic),
  };
  if (style.underline) font.underline = true;
  if (style.color) font.color = { argb: `FF${hex(style.color)}` };
  return font;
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

function cellValueOf(cell) {
  if (cell && typeof cell === 'object' && !Array.isArray(cell)) return String(cell.value ?? '');
  return String(cell ?? '');
}

function cellStyleOf(cell) {
  return cell && typeof cell === 'object' && cell.style && typeof cell.style === 'object' ? cell.style : {};
}

function parseRange(range) {
  const match = String(range || '').toUpperCase().match(/^([A-Z]{1,3})(\d{1,5}):([A-Z]{1,3})(\d{1,5})$/);
  if (!match) return null;
  return {
    c1: colToIndex(match[1]), r1: Number(match[2]) - 1,
    c2: colToIndex(match[3]), r2: Number(match[4]) - 1,
  };
}

function rangeToString(range) {
  return `${colLetter(range.c1)}${range.r1 + 1}:${colLetter(range.c2)}${range.r2 + 1}`;
}

/**
 * Baca struktur sebuah sheet: baris header, baris data, kolom angka,
 * kolom mata uang, dan kolom status.
 */
function analyzeSheet(rows) {
  const rowCount = rows.length;
  let styledHeader = -1;
  let plainHeader = -1;
  for (let r = 0; r < Math.min(rowCount, 12); r += 1) {
    const row = Array.isArray(rows[r]) ? rows[r] : [];
    const filled = row.filter((cell) => cellValueOf(cell).trim()).length;
    if (filled < 2) continue;
    const firstText = row.map((cell) => cellValueOf(cell).trim()).find(Boolean) || '';
    if (TOTAL_ROW_RE.test(firstText)) continue;
    const styled = row.filter((cell) => {
      const style = cellStyleOf(cell);
      return style.bold || style.bgColor;
    }).length;
    if (styledHeader === -1 && styled >= 2) styledHeader = r;
    if (plainHeader === -1) plainHeader = r;
  }
  // Baris pertama dengan >= 2 sel terisi adalah header tabel; baris bergaya
  // (bold/fill) hanya dipakai bila header tidak ditemukan.
  const headerIndex = plainHeader !== -1 ? plainHeader : (styledHeader !== -1 ? styledHeader : 0);
  const headers = (Array.isArray(rows[headerIndex]) ? rows[headerIndex] : []).map((cell) => cellValueOf(cell).trim());
  const columnCount = Math.min(30, Math.max(1, ...rows.map((row) => (Array.isArray(row) ? row.length : 0))));

  const dataIndexes = [];
  const totalsIndexes = [];
  for (let r = headerIndex + 1; r < rowCount; r += 1) {
    const row = Array.isArray(rows[r]) ? rows[r] : [];
    const filled = row.filter((cell) => cellValueOf(cell).trim()).length;
    if (!filled) continue;
    const firstText = row.map((cell) => cellValueOf(cell).trim()).find(Boolean) || '';
    const span = row.reduce((max, cell) => Math.max(max, Number(cell?.colspan) || 1), 1);
    if (filled <= 2 && (TOTAL_ROW_RE.test(firstText) || span > 1)) totalsIndexes.push(r);
    else dataIndexes.push(r);
  }

  const numericCols = [];
  const currencyCols = [];
  const statusCols = [];
  for (let c = 0; c < columnCount; c += 1) {
    const head = headers[c] || '';
    const values = dataIndexes.map((r) => cellValueOf(rows[r]?.[c]).trim()).filter(Boolean);
    const numeric = values.filter((value) => parseNumber(value) != null && !value.startsWith('=')).length;
    if (CURRENCY_HEAD_RE.test(head)) currencyCols.push(c);
    if (values.some((value) => CURRENCY_VALUE_RE.test(value)) && !currencyCols.includes(c)) currencyCols.push(c);
    if (values.length && numeric >= Math.max(1, Math.ceil(values.length * 0.6))) numericCols.push(c);
    const badges = values.filter((value) => statusBadge(value)).length;
    if (STATUS_HEAD_RE.test(head) || (values.length >= 2 && badges >= Math.ceil(values.length * 0.6))) statusCols.push(c);
  }

  const hasFormula = rows.some((row) => (Array.isArray(row) ? row : [])
    .some((cell) => cellValueOf(cell).trim().startsWith('=')));
  const firstRowFilled = (Array.isArray(rows[0]) ? rows[0] : []).filter((cell) => cellValueOf(cell).trim()).length;
  const hasBanner = headerIndex > 0 && firstRowFilled <= 1;

  return {
    headerIndex, headers, columnCount, dataIndexes, totalsIndexes,
    numericCols, currencyCols, statusCols, hasFormula, hasBanner,
  };
}

/** Bank data KPI (label + formula hidup) di atas tabel utama. */
function kpiBlocks(rows, info, rowOffset) {
  const col = info.numericCols[0];
  if (col == null) return null;
  const letter = colLetter(col);
  const head = info.headers[col] || 'Nilai';
  const first = rowOffset + 1; // baris Excel pertama data
  const last = first + info.dataIndexes.length - 1;
  if (info.dataIndexes.length < 1 || last < first) return null;
  const range = `${letter}${first}:${letter}${last}`;
  const currency = info.currencyCols.includes(col);
  return [
    { label: `Total ${head}`, formula: `SUM(${range})`, currency },
    { label: `Jumlah ${head}`, formula: `COUNT(${range})`, currency: false },
    { label: `Rata-rata ${head}`, formula: `AVERAGE(${range})`, currency },
  ];
}

export async function buildXlsx(document) {
  const sourceSheets = Array.isArray(document?.xlsx?.sheets) && document.xlsx.sheets.length
    ? document.xlsx.sheets
    : sectionsToSheets(document);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'HelpurWork';
  workbook.lastModifiedBy = 'HelpurWork';
  workbook.title = document?.title || 'Dokumen';
  workbook.subject = 'Dibuat dengan HelpurWork — AI Document & Proposal Generator';
  // Excel menghitung ulang seluruh formula saat file dibuka.
  workbook.calcProperties.fullCalcOnLoad = true;

  const usedNames = new Set();
  sourceSheets.forEach((sheet, sheetIndex) => writeRichSheet({
    workbook, sheet, sheetIndex, usedNames, document,
  }));

  if (!workbook.worksheets.length) {
    const fallback = workbook.addWorksheet('Sheet 1');
    fallback.getCell('A1').value = document?.title || 'Dokumen';
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
}

/** Tulis satu sheet lengkap: banner judul → KPI hidup → tabel ber-style. */
function writeRichSheet({ workbook, sheet, sheetIndex, usedNames, document }) {
  const sourceRows = Array.isArray(sheet?.rows) ? sheet.rows.map((row) => (Array.isArray(row) ? [...row] : [])) : [];
  const info = analyzeSheet(sourceRows);
  const colCount = info.columnCount;
  const lastCol = colLetter(Math.max(0, colCount - 1));
  const rows = sourceRows.map((row) => [...row]);
  const origHeaderIndex = info.headerIndex;

  // 1) Banner judul 2 baris bila sheet belum punya.
  let bannerRows = 0;
  if (!info.hasBanner) {
    const bannerTitle = String(document?.title || sheet?.name || 'Laporan');
    const bannerSub = [document?.subtitle, sheet?.name].filter(Boolean).join('  ·  ');
    rows.unshift(
      [{ value: bannerTitle, style: { bold: true, fontSize: 16, color: '#ffffff', bgColor: `#${INK}`, align: 'left' } }],
      [{ value: bannerSub, style: { italic: true, fontSize: 11, color: '#ffffff', bgColor: `#${INK}`, align: 'left' } }],
      [],
    );
    bannerRows = 3;
    info.headerIndex += bannerRows;
  }

  // 2) Baris KPI berrumus hidup (hanya bila sheet belum memakai formula).
  let kpiRows = 0;
  if (!info.hasFormula) {
    const firstDataRowExcel = info.headerIndex + 2 + 3;
    const kpi = kpiBlocks(rows, info, firstDataRowExcel - 1);
    if (kpi) {
      const labelRow = [];
      const valueRow = [];
      kpi.forEach((metric, i) => {
        labelRow[i] = {
          value: metric.label,
          style: { bold: true, fontSize: 10, color: '#4A5D5D', bgColor: `#${PALETTE.paper}`, align: 'left' },
        };
        valueRow[i] = {
          value: `=${metric.formula}`,
          style: {
            bold: true,
            fontSize: 13,
            color: `#${metric.currency ? PALETTE.accent : INK}`,
            bgColor: `#${PALETTE.paper}`,
            align: 'left',
          },
        };
      });
      rows.splice(info.headerIndex, 0, labelRow, valueRow, []);
      kpiRows = 3;
      info.headerIndex += kpiRows;
    }
  }

  const rowShift = bannerRows + kpiRows;
  if (rowShift) {
    // Indeks baris data & total ikut bergeser karena banner/KPI disisipkan di atas.
    info.dataIndexes = info.dataIndexes.map((i) => i + rowShift);
    info.totalsIndexes = info.totalsIndexes.map((i) => i + rowShift);
  }

  const worksheet = workbook.addWorksheet(safeSheetName(sheet?.name, sheetIndex, usedNames), {
    properties: { defaultRowHeight: 20 },
    views: [{ state: 'frozen', ySplit: info.headerIndex + 1 }],
  });

  // 3) Merge: banner + rentang dari dokumen (digeser mengikuti baris baru).
  const mergeLabels = [];
  if (bannerRows || info.hasBanner) {
    mergeLabels.push(`A1:${lastCol}1`, `A2:${lastCol}2`);
  }
  for (const raw of Array.isArray(sheet?.merges) ? sheet.merges : []) {
    const range = parseRange(raw);
    if (!range) continue;
    const originalStart = range.r1;
    range.r1 += bannerRows;
    range.r2 += bannerRows;
    if (originalStart >= origHeaderIndex) {
      range.r1 += kpiRows;
      range.r2 += kpiRows;
    }
    if (range.r2 < range.r1 || range.c2 < range.c1) continue;
    mergeLabels.push(rangeToString(range));
  }
  const mergedRows = new Set();
  const seen = new Set();
  for (const label of mergeLabels) {
    if (seen.has(label)) continue;
    seen.add(label);
    try {
      worksheet.mergeCells(label);
    } catch {
      continue;
    }
    const range = parseRange(label);
    if (range) {
      mergedRows.add(range.r1);
      mergedRows.add(range.r2);
    }
  }

  const headerRow = info.headerIndex + 1;
  worksheet.getRow(headerRow).height = 24;
  if (bannerRows || info.hasBanner) {
    worksheet.getRow(1).height = 30;
    worksheet.getRow(2).height = 20;
  }
  if (kpiRows) {
    worksheet.getRow(headerRow - 3).height = 18;
    worksheet.getRow(headerRow - 2).height = 24;
  }

  styleSheetCells({
    worksheet,
    rows,
    info,
    mergedRows,
    colCount,
    shiftInfo: { bannerRows, kpiRows, origHeaderIndex },
  });
}

/** Geser referensi A1 di dalam formula agar tetap menunjuk baris yang benar. */
function shiftFormula(formula, shiftInfo) {
  if (!shiftInfo || (!shiftInfo.bannerRows && !shiftInfo.kpiRows)) return String(formula);
  const { bannerRows = 0, kpiRows = 0, origHeaderIndex = 0 } = shiftInfo;
  return String(formula).replace(/(\$?)([A-Z]{1,3})(\$?)(\d{1,5})/g, (match, absCol, col, absRow, rowText) => {
    const row = Number(rowText);
    const shift = bannerRows + (row - 1 >= origHeaderIndex ? kpiRows : 0);
    return `${absCol}${col}${absRow}${row + shift}`;
  });
}

/** Salinan baris dengan formula yang sudah digeser (untuk evaluator nilai). */
function withShiftedFormulas(rows, fromIndex, shiftInfo) {
  if (!shiftInfo || (!shiftInfo.bannerRows && !shiftInfo.kpiRows)) return rows;
  return rows.map((row, rowIndex) => (Array.isArray(row) ? row.map((cell) => {
    if (rowIndex < fromIndex) return cell;
    const value = cellValueOf(cell);
    if (!value.startsWith('=')) return cell;
    return { ...(cell && typeof cell === 'object' ? cell : {}), value: `=${shiftFormula(value.slice(1), shiftInfo)}` };
  }) : []));
}

/** Isi nilai, gaya, badge status, format Rupiah, border, dan lebar kolom. */
function styleSheetCells({ worksheet, rows, info, mergedRows, colCount, shiftInfo }) {
  const resolver = makeSheetResolver(withShiftedFormulas(rows, info.headerIndex, shiftInfo));
  const widths = new Array(colCount).fill(11);
  const bump = (col, text) => {
    if (col >= colCount) return;
    widths[col] = Math.max(widths[col], Math.min(52, String(text ?? '').length + 3));
  };
  const dataSet = new Set(info.dataIndexes);
  const totalSet = new Set(info.totalsIndexes);

  rows.forEach((row, rowIndex) => {
    if (!Array.isArray(row)) return;
    const isHeader = rowIndex === info.headerIndex;
    const isBanner = rowIndex < info.headerIndex && mergedRows.has(rowIndex);
    const isData = dataSet.has(rowIndex);
    const isTotal = totalSet.has(rowIndex);
    const zebra = isData && info.dataIndexes.indexOf(rowIndex) % 2 === 1;

    row.forEach((cell, colIndex) => {
      if (colIndex >= colCount) return;
      const target = worksheet.getCell(rowIndex + 1, colIndex + 1);
      const value = cellValueOf(cell);
      const style = cellStyleOf(cell);
      if (!isBanner) bump(colIndex, value);

      // Nilai + formula hidup
      const currencyCell = CURRENCY_VALUE_RE.test(value);
      if (value.startsWith('=') && value.length > 1) {
        const raw = value.slice(1).trim();
        const formula = rowIndex >= info.headerIndex ? shiftFormula(raw, shiftInfo) : raw;
        const result = evaluateExpression(formula, resolver.get);
        target.value = result == null ? { formula } : { formula, result };
      } else {
        const num = plainNumber(value);
        const parsed = parseNumber(value);
        if (num != null) target.value = num;
        else if (parsed != null && (currencyCell || info.currencyCols.includes(colIndex))) target.value = parsed;
        else target.value = value;
      }

      target.font = cellFont(style);

      // Header kolom: solid teal + teks putih
      if (isHeader) {
        target.font = {
          ...cellFont(style),
          bold: true,
          color: { argb: `FF${PALETTE.white}` },
          size: Math.max(11, Number(style.fontSize) || 11),
        };
      }
      // Banner: putih di atas teal (baris 1 judul, baris 2 subjudul)
      if (isBanner) {
        const isTitleRow = rowIndex === 0;
        target.font = {
          ...cellFont(style),
          bold: isTitleRow,
          italic: !isTitleRow,
          color: { argb: `FF${PALETTE.white}` },
          size: isTitleRow ? 16 : 11,
        };
      }

      // Fill: eksplisit → header → banner → total → zebra
      let fill = style.bgColor ? hex(style.bgColor, 'FFFFFF') : null;
      if (!fill) {
        if (isHeader) fill = INK;
        else if (isBanner) fill = INK;
        else if (isTotal) fill = PALETTE.paper;
        else if (zebra) fill = PALETTE.stripe;
      }
      if (fill) target.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${hex(fill, 'FFFFFF')}` } };

      // Alignment: eksplisit → header tengah → angka rata kanan
      const numeric = parseNumber(value) != null;
      const align = style.align || (isHeader ? 'center' : (numeric ? 'right' : 'left'));
      target.alignment = { horizontal: align, vertical: 'middle', wrapText: true };

      if (isHeader || isData || isTotal) target.border = ALL_BORDERS;

      // Format mata uang Rupiah
      const isCurrency = info.currencyCols.includes(colIndex) || currencyCell;
      if (isCurrency && (numeric || target.value?.formula)) {
        target.numFmt = NUMBER_FMT_RP;
        widths[colIndex] = Math.max(widths[colIndex], 16);
      }

      // Badge status berwarna (Selesai / Proses / Belum)
      if (info.statusCols.includes(colIndex) && !isHeader && !isBanner) {
        const badge = statusBadge(value);
        if (badge) {
          target.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${badge.bg}` } };
          target.font = { ...cellFont(style), bold: true, color: { argb: `FF${badge.fg}` } };
          target.alignment = { horizontal: 'center', vertical: 'middle' };
        }
      }

      // Placeholder merah tetap mencolok sampai diganti manual
      if (/\[ISI_MANUAL:/.test(value)) {
        target.font = { ...cellFont(style), bold: true, color: { argb: `FF${RED}` } };
        target.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${RED_BG}` } };
      }
    });
  });

  // Lebar kolom auto-fit (teks tidak terpotong ###)
  worksheet.columns = widths.map((width) => ({ width }));
}

export { evaluateExpression, makeSheetResolver, parseNumber };

