/**
 * Template Skills — permanent knowledge base distilled from the sample files in
 * `backend/src/ai/template` (Word .docx, PowerPoint .pptx, Excel .xlsx).
 *
 * Module responsibilities:
 *  1. Store the BEST patterns proven by agency-grade reference templates:
 *     placement, data structure, color palette, typography, and slide
 *     transitions/animations.
 *  2. Inject a concise version into the AI system prompt for the chosen format
 *     (`skillsPromptFor`) so the AI designs a mature document — not a copy.
 *
 * RULE: files in `backend/src/ai/template` are QUALITY STANDARDS only. The AI is
 * free to design around the user's request & answers. Never change, delete, or
 * move those reference files.
 */

/** Reference files analysed during research (read from disk, not at runtime). */
export const TEMPLATE_REFERENCE_FILES = {
  docx: [
    'word/Bundel_15_Template_Dokumen_Indonesia_Rapi.docx',
    'word/Bundel_35_Template_Dokumen_Indonesia_Rapi.docx',
    'word/Contoh surat Keluar.pdf',
  ],
  pptx: [
    'ppt/Bahan Paparan Realisasi APBD 2026.pptx',
    'ppt/Company Profile PT Cakrawala Kreasi Digital.pptx',
    'ppt/Company Profile PT. Ayalna Inovasi Group (Edisi Emerald).pptx',
    'ppt/Laporan Evaluasi Kampanye Pemasaran Digital Q4 2026.pptx',
    'ppt/Laporan Kinerja Keuangan Q3 2026.pptx',
    'ppt/Laporan Progres Proyek & K3 2026.pptx',
    'ppt/Materi Onboarding Karyawan Baru.pptx',
    'ppt/Pitch Deck Startup KopiKini.pptx',
    'ppt/Proposal Investasi CapEx 2027.pptx',
    'ppt/template Company Profile PT. Ayalna Inovasi Group (Elegan).pptx',
    'ppt/template Company Profile PT. Ayalna Inovasi Group 1.pptx',
  ],
  xlsx: [
    'excel/5_Template_Excel_Kerja_Indonesia.xlsx',
    'excel/15_Template_Excel_Kerja_Indonesia_Baru.xlsx',
    'excel/35_Template_Excel_Kerja_Indonesia_Berwarna.xlsx',
  ],
};

/** Platform palette & typography (Midcentury Touch) — color reference for all formats. */
export const DESIGN_TOKENS = {
  palette: {
    teal: '#063737',
    rust: '#A25524',
    olive: '#808000',
    blush: '#E8C9CF',
    paper: '#F7F5F2',
    stripe: '#FBF9F6',
    line: '#F1E6E3',
    ink: '#0F172A',
    muted: '#475569',
    red: '#DC2626',
  },
  fonts: {
    display: 'Shippori Antique B1',
    body: 'Lexend',
    docxSerif: 'Times New Roman',
  },
  /** Alternative accent colors the user may pick in the style question. */
  accents: {
    teal: '#063737',
    rust: '#A25524',
    olive: '#808000',
    emerald: '#0F766E',
    navy: '#1E3A8A',
    plum: '#581C87',
    amber: '#B45309',
  },
};

/* ------------------------------------------------------------------ *
 * SKILL 1 — WORD (.docx): formal, pagination-safe document layout
 * ------------------------------------------------------------------ */

export const DOCX_SKILL = {
  format: 'docx',
  summary:
    'A complete single-page formal document: borderless letterhead + double rule, Number/Attachment/Subject metadata, recipient block, hierarchically numbered body, crisp tables, and a locked signature block.',
  placement: {
    page: 'A4 (210×297 mm). Top/bottom margins ±1.5 cm, left/right ±2.3 cm, header/footer ±1.27 cm.',
    letterhead: 'Single-row borderless table (class="kop"): left cell 16% logo space, right cell 84% centered text — row 1 organization name UPPERCASE 13pt bold, row 2 address 8–8.5pt, row 3 phone/email 8–9pt. Closed by a thick+thin double rule (<hr class="kop-rule">) directly below the letterhead.',
    metadata: 'Borderless table (class="no-border"): left 58% holds "Number : …", "Attachment : …", "Subject : …" aligned left; right 42% holds "City, DD Month YYYY" aligned right.',
    recipient: '"To:" block + recipient name/position + "in – City", followed by "Dear Sir/Madam,".',
    body: 'Justified paragraphs (text-align: justify). Hierarchical numbering written literally: I., II., A., B., 1., 2., a., b. Section subheadings bold without decorative h2 on formal documents.',
    table: 'Full-width table: dark header with white text, zebra striping, amounts right-aligned, bold TOTAL row in tfoot. After a budget table always add an "In words: …" line.',
    signature: 'Always <table class="signature"> without borders, every cell centered. Column order: label ("Sincerely," / "Applicant," / "Approved by," / "Received by,"), position, empty signature space, leader column uses <p class="stamp-box"><em>[Signature &amp; Stamp]</em></p>, printed name underlined (u + bold), then ID number or organization name.',
    signatureParties: '1 party = 2 columns (left empty, right leader block + date). 2 parties = left author, right leader + stamp. 3 parties = row 1 two columns (Applicant/Secretary | Chairperson), row 2 colspan="2" for "Acknowledged / Approved" + stamp.',
    paginationSafety: 'The signature block MUST be the last element and must not split across pages: keep the signature table compact (max 3–4 signature-space rows) and make sure the whole document fits on one A4 page. Long tables repeat their header and rows never split across pages.',
    informalCover: 'Non-formal documents (CV, portfolio, creative module) may use <h1>TITLE</h1> + italic subtitle + <hr>, with chapters using <h2>01 · Chapter Title</h2>.',
  },
  data: {
    structure: 'Letterhead → metadata → recipient → opening → numbered body → supporting tables → closing → signature. Letters fit on 1 page; proposals/reports use 3–6 chapters (Introduction, Background, Scope, Implementation, Budget, Closing).',
    documentTypes:
      'Invitation letters, assignment letters, employment certificates, powers of attorney, internal memos, purchase orders, quotations, invoices, receipts, handover minutes, contract addenda, statements/integrity pacts, warning letters, meeting minutes, cover letters, circulars, cover notes, information requests, official replies, recommendations, payment requests, reimbursements, petty cash, reminders, MoUs, lease/sale agreements, NDAs, legal notices, official reports, fixed-term contracts, internships, offer letters, resignations, leave requests, SOPs.',
    documentNumber: 'NNN/TYPE-CODE/ORG-CODE/ROMAN-MONTH/YEAR — example 012/INV-ADM/AIG/XII/2026.',
    money: 'Currency amounts "Rp 1,250,000" or "$1,250.00" right-aligned; after the total always add "In words: One million two hundred fifty thousand rupiah."',
    support: 'Attachment checklists use box symbols (☐ / ☑), statuses use <span class="badge">, note boxes use <blockquote class="callout">.',
    completeness: 'Required: document number, issue date, recipient, numbered body, signer (name + position + ID number), and a stamp space in the leader column.',
  },
  colors: {
    pattern: 'Dark ink for table headers, one accent for markers, one soft paper tint for zebra/note boxes, thin lines for table borders.',
    mapping: 'Table header #063737 + text #ffffff; zebra #FBF9F6; note box #F7F5F2 with 4px left border #A25524; letterhead rules & table borders #E8C9CF; title accent #A25524; positive/completed #808000; soft highlight #E8C9CF.',
    contrast: 'Body text is always dark (#063737 / #0F172A). Red placeholder text is forbidden in final documents — zero [ISI_MANUAL: ...].',
  },
  typography: {
    family: 'Times New Roman for formal documents; Shippori Antique B1 for titles + Lexend for body text in modern documents.',
    sizes: 'Letterhead organization name 13pt bold; letterhead address 8–9pt; letter title 12–13pt bold; metadata & body 10–10.5pt; tables 9.5pt; eyebrow/footer 7–8.5pt; signer name 10pt bold + underline.',
    weights: 'Bold for organization name, titles, table column labels, and signer names. Regular for body text. Italic only for subtitles and captions.',
  },
  animation: null,
};

/* ------------------------------------------------------------------ *
 * SKILL 2 — POWERPOINT (.pptx): agency-grade 16:9 deck
 * ------------------------------------------------------------------ */

export const PPTX_SKILL = {
  format: 'pptx',
  summary:
    'A 16:9 deck (13.333×7.5 in) with a consistent grid, varied layouts (cover, split, cards, kpi, timeline, table, closing), big numbers as heroes, and staggered transitions/animations.',
  placement: {
    canvas: '16:9 ratio. Left/right margins 0.67 in; content width 12.67 in; top area: uppercase eyebrow at y≈0.50 in, slide title at y≈0.77 in; content starts at y≈3.0–3.2 in.',
    grid: '3 cards per row: width 3.81 in, gap ±0.28 in, height 2.0–2.2 in (rounded corners). 4 cards use 2.9 in width. Progress rows use a full 12 in bar with 0.25 in height.',
    compositions: {
      cover: 'Small uppercase eyebrow → 2-line big title → 1-sentence subtitle → short accent rule. Dark (teal) background with paper-colored text.',
      split: 'Left: 3–4 concise points. Right: one giant number (39–81pt) + one-line caption.',
      cards: '3–4 cards with a 14pt bold title + 11–12pt description + small icon/image. Consistent spacing between cards.',
      kpi: '3 number cards: big value 29–39pt + 14pt label + small delta/status (e.g. "+42% vs Q3").',
      timeline: '3–5 numbered steps 01/02/03 (or quarters/days) — big number, bold title, one-line explanation.',
      table: 'Table inside a rounded panel; dark header with white text; max 6–7 rows so it stays readable.',
      closing: '"Thank You", one call-to-action sentence, then a contact line (organization • email • city). Dark background.',
    },
    whitespace: 'Keep 35–45% of the slide empty. Max 12 words per bullet, 3–5 bullets per slide. Never pile long paragraphs on a slide.',
  },
  data: {
    deckStructure: 'Cover → overview/KPI → 2–4 thematic slides (split/kpi/cards/timeline) → analysis table → action plan → closing. Standard deck 8 slides; concise 5–7; complete 12+.',
    numbers: 'KPIs use locale-aware number formats: "Rp 1.84 T", "$2.68 M", "91.4%", "+42% vs Q3", "18.4 M". Big numbers always have a label + context.',
    evidence: 'Include a comparison table (target vs actual) or a timeline so the deck is not bullets only.',
    closingSlide: 'The last slide always contains contact details: organization name, email/phone, city & date.',
    completeness: 'Per slide: title, content (simple HTML), layout, transition, animation, styles. Slide 1 = cover, last slide = closing.',
  },
  colors: {
    pattern: 'One dark ink (background/text) + one sharp accent + one soft paper + one neutral gray for secondary text. Never more than 4 colors.',
    mapping: 'Light background #F7F5F2 with title #063737; cover/closing slides background #063737 with title #F7F5F2 and body #E8C9CF; number & rule accents #A25524; positive status #808000; cards #FBF9F6 with thin #E8C9CF borders.',
    contrast: 'Dark text on light backgrounds, paper text on dark backgrounds. Only one dark slide per 4 slides to keep the rhythm lively.',
  },
  typography: {
    family: 'Titles Shippori Antique B1; body Lexend. (Reference templates use Arial — follow their hierarchy, but swap the family to the platform fonts.)',
    sizes: 'Eyebrow 11pt bold uppercase (loose letter-spacing); slide title 28–33pt bold; subtitle 14–17pt; bullets 11–15pt; KPI numbers 36–81pt; footer/contact 11pt.',
    weights: 'Bold only for titles, KPI labels, and numbers. Avoid bold on long descriptions.',
  },
  animation: {
    slideTransitions: {
      fade: 'For covers, closings, and section enders — the calmest option.',
      'slide-left': 'For sequential content flow (default for content slides).',
      'slide-up': 'For data/table slides that feel like they rise from below.',
      zoom: 'For KPI/big-number slides to make them stand out.',
      rule: 'One dominant transition + a zoom accent on KPIs. Duration 0.5–0.7 s, do not over-repeat.',
    },
    elementAnimations: {
      'fade-in': 'Supporting text and footers.',
      'rise-up': 'Bullets and cards entering from below.',
      pop: 'Cards and KPI numbers (scale 0.9 → 1).',
      'slide-in': 'Split panels and timeline steps.',
      stagger: 'Reveal elements in sequence every 0.1–0.2 s following left→right, top→bottom reading order.',
    },
    compatibility: 'All transitions/animations above are mapped to <p:transition> on PPTX export and to SlideshowOverlay in PptxLiveEditor, so they are safe to use during Slide Show.',
  },
};

/* ------------------------------------------------------------------ *
 * SKILL 3 — EXCEL (.xlsx): work-ready spreadsheet
 * ------------------------------------------------------------------ */

export const XLSX_SKILL = {
  format: 'xlsx',
  summary:
    'A work spreadsheet: title banner, meta block, dark column headers, tidy data rows, live-formula totals & KPIs, colored status badges, and an approval block.',
  placement: {
    rows: 'Row 1 title banner (merge A1:…1, 14–16pt bold, white text, dark background). Row 2 subtitle/period (merge A2:…2, 10–11pt italic, white text, dark background). Row 3 empty. Row 4 column headers. Row 5+ data.',
    meta: 'Identity block in rows 4–6 before the header when the document is an invoice/budget: left "To / Project Name / Client / Address / Location", right "Document No. / Date / Prepared By".',
    columns: 'Column widths: No/Code 6–12; Description/Name 24–38; Volume/Qty 8–10; Unit 10; Unit Price & Amount 20–22; Status/Notes 14–24. Enable wrap text for long descriptions.',
    totals: 'Total row directly under the last data row (bold, background #F7F5F2) using =SUM(...). Below it an "In words" row for currency totals.',
    kpi: 'Compact KPI cards (small label on top, big value below) using live formulas: =COUNT(...), =AVERAGE(...), =SUM(...), achievement ratio =E5/D5.',
    approval: 'Approval block in the bottom 4–5 rows: "Approved By," and "Prepared By," side by side, 2–3 empty rows for signatures, then names & positions.',
    freeze: 'Freeze panes on the header row (row 5) when data exceeds 8 rows so headers stay visible while scrolling.',
  },
  data: {
    documentTypes:
      'Budgets, invoices, receipts, bank reconciliations, profit & loss, balance sheets, tax workpapers, fixed assets, delivery logs, vendor comparisons, purchase orders, timesheets, employee databases, shift rosters, accounts receivable CRM, schedules, grade books, petty cash, reimbursements, budget vs actual, cost of goods sold, tax invoices, credit calculators, vehicle fuel logs, equipment maintenance, stock opname, safety audits, daily production, payroll, sales reports.',
    formulas: '=C9*E9 (qty × price), =SUM(F9:F11), =F12-F13, =F14*0.11 (VAT), =-F14*0.02 (withholding tax), =E5/D5 (achievement), =IF(F5>=1,"ACHIEVED",IF(F5>=0.85,"NEAR TARGET","NOT YET")), =IF(B10=D10,"BALANCED","NOT BALANCED"), =COUNT(...), =AVERAGE(...).',
    numberFormat: 'Currency "Rp "#,##0 or "$"#,##0; percent 0.0%; number "#,##0". Amounts always right-aligned, text left-aligned, numbers/statuses centered.',
    status: 'Status columns contain standard values so badges appear automatically: DONE / PAID / APPROVED / OK / ACHIEVED (green), IN PROGRESS / PENDING / ONGOING / NEAR TARGET (yellow), NOT STARTED / OVERDUE / REJECTED / LATE (red).',
    financeFlow:
      'Budget: work groups (rows A/B) → Subtotal (=SUM) → VAT 11% → GRAND TOTAL. Invoice: Subtotal → Discount → Tax base → VAT 11% → Withholding 2% → NET AMOUNT DUE → In words.',
    completeness: 'Every sheet requires: title, period/date, complete column headers, filled data (not empty), totals/formulas, and status. No empty cells in required columns.',
  },
  colors: {
    pattern: 'One primary color (banner + header) + one very soft tint for zebra/block backgrounds + stay light enough to read when printed.',
    mapping: 'Banner & header #063737 with #ffffff text; soft meta row background #F7F5F2; zebra #FBF9F6; thin borders #E8C9CF; bold total #F7F5F2; highlight accent for key numbers #A25524; green badge #EDF0D6/#5C5C00, yellow #F8E7DA/#8A4318, red #FCE4E4/#991B1B.',
    variation: 'Sheets with different topics may use different accents (e.g. finance teal, HR olive, operations rust) as long as the tints stay harmonious.',
  },
  typography: {
    family: 'Calibri (Excel default) for data; titles may use Shippori Antique B1 / bold 14–16pt.',
    sizes: 'Banner title 14–16pt bold; subtitle 10–11pt italic; column headers 10–12pt bold; body 10pt; totals 10–11pt bold; KPI values 13–16pt bold.',
    weights: 'Bold for titles, column headers, total rows, and KPI values. Regular for data.',
  },
  animation: null,
};

export const TEMPLATE_SKILLS = {
  docx: DOCX_SKILL,
  pptx: PPTX_SKILL,
  xlsx: XLSX_SKILL,
};

/** Skill for one format (falls back to docx). */
export function skillFor(docType) {
  return TEMPLATE_SKILLS[docType] || DOCX_SKILL;
}

/* ------------------------------------------------------------------ *
 * Focus of the 6 dynamic questions per format (AI planning guidance)
 * ------------------------------------------------------------------ */

export const QUESTION_FOCUS = {
  docx: [
    'Title/subject & the type of letter or proposal',
    'Sender identity/letterhead: organization name, address, phone/email',
    'Recipient/audience, city & issue date (plus document number if any)',
    'Key points, activity scope, or main amounts that must be included',
    'Language style & page length (concise / standard / comprehensive)',
    'Signer data: full name, position, ID number, and the leader stamp space',
  ],
  pptx: [
    'Deck title & main message/presentation objective',
    'Speaker/organization profile & target audience',
    'Slide count & flow (concise 5–7 / standard 8–10 / complete 12+)',
    'Data/KPI/key figures that must be highlighted',
    'Visual style & slide color mood (palette recommendation from the template skill)',
    'Slideshow transition/animation effects & the closing/contact slide',
  ],
  xlsx: [
    'Report/budget/tracker title & time period',
    'Organization/unit/project that owns the data',
    'List of key categories/columns/components needed',
    'Data scale & currency/formulas (auto realistic estimate vs manual input)',
    'Number of sheets & desired KPI summary',
    'Status/badges & approval/responsible-person block (if needed)',
  ],
};

/** The 6-question focus for one format. */
export function questionFocusFor(docType) {
  return QUESTION_FOCUS[docType] || QUESTION_FOCUS.docx;
}

/* ------------------------------------------------------------------ *
 * Skill summary → prompt text (token-efficient, chosen format only)
 * ------------------------------------------------------------------ */

function bulletsFrom(obj, indent = '  ') {
  const lines = [];
  for (const [key, value] of Object.entries(obj || {})) {
    if (value == null) continue;
    if (typeof value === 'string') {
      lines.push(`${indent}- ${key}: ${value}`);
      continue;
    }
    if (typeof value === 'object') {
      lines.push(`${indent}- ${key}:`);
      for (const [childKey, childValue] of Object.entries(value)) {
        if (typeof childValue === 'string') lines.push(`${indent}    · ${childKey}: ${childValue}`);
      }
    }
  }
  return lines.join('\n');
}

const FORMAT_LABEL = { docx: 'WORD (.docx)', pptx: 'POWERPOINT (.pptx)', xlsx: 'EXCEL (.xlsx)' };

/**
 * Skill summary for one format, injected into the system prompt.
 * Template colors are mapped to the platform's Midcentury Touch palette so the
 * output stays consistent with the HelpurWork UI.
 */
export function skillsPromptFor(docType) {
  const skills = skillFor(docType);
  const label = FORMAT_LABEL[skills.format] || FORMAT_LABEL.docx;
  const parts = [
    `=== SKILL TEMPLATE ${label} (analysed from backend/src/ai/template — QUALITY STANDARD, NOT A RIGID TEMPLATE) ===`,
    `Essence: ${skills.summary}`,
    '',
    'PLACEMENT & LAYOUT:',
    bulletsFrom(skills.placement),
    '',
    'DATA PATTERNS & COMPLETENESS:',
    bulletsFrom(skills.data),
    '',
    'COLOR & VISUAL CONTRACT:',
    bulletsFrom(skills.colors),
    '',
    'TYPOGRAPHY & HIERARCHY:',
    bulletsFrom(skills.typography),
  ];
  if (skills.animation) {
    parts.push('', 'SLIDE TRANSITIONS & ANIMATIONS:', bulletsFrom(skills.animation));
  }
  parts.push(
    '',
    `Mandatory platform palette: teal #063737, rust #A25524, olive #808000, blush #E8C9CF, paper #F7F5F2. Fonts: Shippori Antique B1 (titles) + Lexend (body)${skills.format === 'docx' ? ', or Times New Roman for formal documents' : ''}.`,
    'Use the skill above as a quality direction; adapt the structure, number of sections, and wording to the unique request + the user answers.',
    `FOCUS OF THE 6 DYNAMIC QUESTIONS for this format:\n${questionFocusFor(skills.format).map((item, index) => `  ${index + 1}. ${item}`).join('\n')}`,
  );
  return parts.join('\n');
}

/** Reference file list (for documentation/telemetry, not re-read at runtime). */
export function referenceFilesFor(docType) {
  return TEMPLATE_REFERENCE_FILES[docType] || [];
}