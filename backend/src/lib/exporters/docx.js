import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import { PLACEHOLDER_RE } from '../document.js';
import { htmlToDocxChildren } from './htmlToDocx.js';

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
};

const PAGE = {
  width: 11906, // A4 210mm
  height: 16838, // A4 297mm
  margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 }, // 2cm
};

function alignOf(value) {
  if (value === 'center') return AlignmentType.CENTER;
  if (value === 'right') return AlignmentType.RIGHT;
  return AlignmentType.LEFT;
}

/** Pecah teks menjadi TextRun; placeholder [ISI_MANUAL: ...] selalu merah + blok merah muda. */
function textRuns(text, base = {}) {
  const value = String(text ?? '');
  const out = [];
  const re = new RegExp(PLACEHOLDER_RE.source, 'g');
  let lastIndex = 0;
  let match;
  while ((match = re.exec(value)) !== null) {
    if (match.index > lastIndex) {
      out.push(new TextRun({ ...base, text: value.slice(lastIndex, match.index) }));
    }
    out.push(new TextRun({
      ...base,
      text: match[0],
      color: C.red,
      bold: true,
      shading: { type: ShadingType.CLEAR, color: 'auto', fill: C.redBg },
    }));
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < value.length) out.push(new TextRun({ ...base, text: value.slice(lastIndex) }));
  if (!out.length) out.push(new TextRun({ ...base, text: '' }));
  return out;
}

function bodyParagraph(text, options = {}) {
  const { bold = false, size = 21, align = 'left', before = 0, after = 120, color = C.ink } = options;
  return new Paragraph({
    alignment: alignOf(align),
    spacing: { before, after, line: 300 },
    children: textRuns(text, { font: FONT_BODY, size, bold, color }),
  });
}

function bulletParagraph(text) {
  return new Paragraph({
    spacing: { after: 80, line: 300 },
    indent: { left: 340, hanging: 220 },
    children: [
      new TextRun({ text: '•  ', font: FONT_BODY, size: 21, bold: true, color: C.accent }),
      ...textRuns(text, { font: FONT_BODY, size: 21, color: C.ink }),
    ],
  });
}

function kvParagraph(item) {
  return new Paragraph({
    spacing: { after: 70, line: 300 },
    children: [
      new TextRun({ text: `${item.label}`, font: FONT_BODY, size: 21, bold: true, color: C.ink }),
      new TextRun({ text: '   ', font: FONT_BODY, size: 21 }),
      ...textRuns(item.value, { font: FONT_BODY, size: 21, color: C.ink }),
    ],
  });
}

function cell(value, { width, align, bold, color, fill }) {
  return new TableCell({
    width: { size: width || 12, type: WidthType.PERCENTAGE },
    verticalAlign: VerticalAlign.CENTER,
    shading: fill ? { type: ShadingType.CLEAR, color: 'auto', fill } : undefined,
    margins: { top: 70, bottom: 70, left: 110, right: 110 },
    children: [new Paragraph({
      alignment: alignOf(align),
      spacing: { after: 0, line: 264 },
      children: textRuns(value, { font: FONT_BODY, size: 18, bold: Boolean(bold), color: color || C.ink }),
    })],
  });
}

function tableBlock(table) {
  const columns = table?.columns?.length ? table.columns : [];
  const rows = Array.isArray(table?.rows) ? table.rows : [];
  const totals = Array.isArray(table?.totals) ? table.totals : [];
  if (!columns.length) return [];

  const fallbackWidth = Math.floor(100 / columns.length);
  const nodes = [
    new TableRow({
      tableHeader: true,
      children: columns.map((col) => cell(col.label, {
        width: col.width || fallbackWidth,
        align: col.align,
        bold: true,
        color: C.white,
        fill: C.ink,
      })),
    }),
    ...rows.map((row, index) => new TableRow({
      children: columns.map((col) => cell(row?.[col.key] ?? '', {
        width: col.width || fallbackWidth,
        align: col.align,
        fill: index % 2 === 0 ? C.white : C.stripe,
      })),
    })),
  ];

  for (const total of totals) {
    const span = Math.min(columns.length, Math.max(1, columns.length - 1));
    const labelWidth = columns.slice(0, span).reduce((sum, col) => sum + (col.width || fallbackWidth), 0);
    const valueWidth = Math.max(8, 100 - labelWidth);
    nodes.push(new TableRow({
      children: [
        new TableCell({
          columnSpan: span,
          width: { size: labelWidth, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: C.paper },
          margins: { top: 80, bottom: 80, left: 110, right: 110 },
          children: [new Paragraph({
            alignment: AlignmentType.RIGHT,
            spacing: { after: 0, line: 264 },
            children: [new TextRun({ text: total.label || 'Total', font: FONT_BODY, size: 19, bold: true, color: C.ink })],
          })],
        }),
        cell(total.value, { width: valueWidth, align: 'right', bold: true, fill: C.paper }),
      ],
    }));
  }

  const out = [new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: C.blush },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: C.blush },
      left: { style: BorderStyle.SINGLE, size: 4, color: C.blush },
      right: { style: BorderStyle.SINGLE, size: 4, color: C.blush },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: C.blush },
      insideVertical: { style: BorderStyle.SINGLE, size: 4, color: C.blush },
    },
    rows: nodes,
  })];

  if (table?.note) {
    out.push(new Paragraph({
      spacing: { before: 80, after: 120 },
      children: [new TextRun({ text: table.note, font: FONT_BODY, size: 16, italics: true, color: C.muted })],
    }));
  }
  return out;
}

function signatureBlock(signature) {
  const out = [];
  if (!signature) return out;
  const placeDate = [signature.place, signature.date].filter(Boolean).join(', ');
  if (placeDate) out.push(bodyParagraph(placeDate, { before: 200, after: 200 }));

  const blocks = Array.isArray(signature.blocks) && signature.blocks.length
    ? signature.blocks
    : [{ role: '', name: '' }];
  for (const block of blocks) {
    if (block.role) out.push(bodyParagraph(block.role, { bold: true, after: 40 }));
    out.push(new Paragraph({ spacing: { after: 900 }, children: [new TextRun({ text: ' ', font: FONT_BODY, size: 21 })] }));
    out.push(new Paragraph({
      spacing: { after: 240 },
      children: textRuns(block.name || '', { font: FONT_BODY, size: 21, bold: true, color: C.ink, underline: { type: 'single' } }),
    }));
  }
  return out;
}

function sectionHeading(label, index) {
  return new Paragraph({
    spacing: { before: 320, after: 160 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: C.blush, space: 6 } },
    children: [
      new TextRun({ text: `${String(index).padStart(2, '0')}  `, font: FONT_BODY, size: 19, bold: true, color: C.accent }),
      new TextRun({ text: String(label || '').toUpperCase(), font: FONT_BODY, size: 22, bold: true, color: C.ink }),
    ],
  });
}

function renderSection(section, index) {
  const nodes = [sectionHeading(section.label, index)];
  switch (section.kind) {
    case 'kv':
      (section.items || []).forEach((item) => nodes.push(kvParagraph(item)));
      break;
    case 'list':
      (section.list || []).forEach((item) => nodes.push(bulletParagraph(item)));
      break;
    case 'table':
      nodes.push(...tableBlock(section.table));
      break;
    case 'signature':
      nodes.push(...signatureBlock(section.signature));
      break;
    case 'text':
    default:
      (section.paragraphs || []).forEach((paragraph) => nodes.push(bodyParagraph(paragraph, { align: 'both' })));
  }
  nodes.push(new Paragraph({ spacing: { after: 80 }, children: [] }));
  return nodes;
}

export async function buildDocx(document) {
  const accent = (document?.design?.accent || '#063737').replace('#', '').toUpperCase();
  const children = [];

  // Utamakan HTML hasil editor Live Preview / LLM (sudah memuat judul & isi terbaru).
  const htmlChildren = document?.docx?.html ? htmlToDocxChildren(document.docx.html) : [];
  if (htmlChildren.length) {
    children.push(...htmlChildren);
  } else {
    // Blok sampul: accent bar kiri + latar kertas lembut (setara template agensi).
    children.push(new Paragraph({
      spacing: { before: 80, after: 200, line: 340 },
      border: { left: { style: BorderStyle.SINGLE, size: 24, color: accent, space: 12 } },
      shading: { type: ShadingType.CLEAR, color: 'auto', fill: C.paper },
      indent: { left: 260, right: 220 },
      children: textRuns(document?.title || 'DOKUMEN', {
        font: FONT_DISPLAY,
        size: 40,
        bold: true,
        color: C.ink,
      }),
    }));
    if (document?.subtitle) {
      children.push(new Paragraph({
        spacing: { after: 200 },
        children: textRuns(document.subtitle, { font: FONT_BODY, size: 24, color: C.muted }),
      }));
    }
    children.push(new Paragraph({
      spacing: { before: 120, after: 220 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: C.blush, space: 4 } },
      children: [],
    }));

    const sections = Array.isArray(document?.sections) ? document.sections : [];
    sections.forEach((section, index) => {
      children.push(...renderSection(section, index + 1));
    });
  }

  const doc = new Document({
    creator: 'HelpurWork',
    title: document?.title || 'Dokumen',
    description: 'Dibuat dengan HelpurWork — AI Document & Proposal Generator',
    styles: {
      default: {
        document: { run: { font: FONT_BODY, size: 21, color: C.ink } },
      },
    },
    sections: [{
      properties: {
        page: {
          size: { width: PAGE.width, height: PAGE.height },
          margin: PAGE.margin,
        },
      },
      footers: {
        default: new Footer({
          children: [new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({ text: 'HelpurWork  ·  ', font: FONT_BODY, size: 16, color: C.muted }),
              new TextRun({ children: [PageNumber.CURRENT], font: FONT_BODY, size: 16, color: C.muted }),
            ],
          })],
        }),
      },
      children,
    }],
  });

  return Packer.toBuffer(doc);
}
