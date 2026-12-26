import { clampText } from './text.js';
import { deriveTitleFromPrompt, validateAnswers } from './questionnaire.js';
import { questionFocusFor } from '../ai/templateSkills.js';
import { DEFAULT_LANG, normalizeLang } from './lang.js';
import { docxQuestionPlanId, pptxQuestionPlanId, xlsxQuestionPlanId } from './localPlansId.js';

/**
 * Alur baru 3 tahap: Prompt awal → pilih format → 6 pertanyaan dinamis → dokumen final.
 *
 * Modul ini murni (tanpa DB/LLM). Isinya:
 *  - `FORMAT_CHOICES`           → 3 kartu pilihan format wajib (Word / PowerPoint / Excel).
 *  - `buildLocalQuestionPlan`   → 6 pertanyaan dinamis cadangan (mode simulasi / LLM gagal),
 *                                 tetap spesifik terhadap prompt & format.
 *  - `normalizePlanQuestions`   → memaksa hasil rencana AI selalu TEPAT 6 pertanyaan valid.
 *  - `validatePlanAnswers`      → semua 6 pertanyaan wajib dijawab.
 *  - `summarizePlanAnswers`     → ringkasan jawaban untuk prompt AI.
 *  - `legacyAnswersFromPlan`    → memetakan jawaban dinamis ke paket jawaban generator
 *                                 deterministik (jaminan dokumen 100% lengkap).
 */

export const PLAN_TOTAL = 6;

/** Tiga kartu pilihan format wajib (dipakai UI + balasan fase `choose_format`). */
export const FORMAT_CHOICES = [
  {
    value: 'docx',
    label: 'Word (.docx)',
    title: 'Word',
    extension: '.docx',
    accent: '#063737',
    description: 'Proposals, official letters, contracts/MoUs, minutes, narrative reports, SOPs',
    highlights: ['Letterhead & double rule', 'Signature block + stamp', 'Budget table & amount in words'],
  },
  {
    value: 'pptx',
    label: 'PowerPoint (.pptx)',
    title: 'PowerPoint',
    extension: '.pptx',
    accent: '#A25524',
    description: 'Business presentations, pitch decks, training modules, executive reports, slide infographics',
    highlights: ['Cover → KPI → cards → closing layouts', 'Slideshow transitions & animations', 'Big numbers + compact tables'],
  },
  {
    value: 'xlsx',
    label: 'Excel (.xlsx)',
    title: 'Excel',
    extension: '.xlsx',
    accent: '#808000',
    description: 'Budgets, financial reports, project trackers, schedules, inventories, data summaries',
    highlights: ['Title banner + column headers', 'Live SUM/AVERAGE/IF formulas', 'Status badges & approval block'],
  },
];

/** Label format untuk pesan balasan. */
export const FORMAT_LABEL = {
  docx: 'Word (.docx)',
  pptx: 'PowerPoint (.pptx)',
  xlsx: 'Excel (.xlsx)',
};

/* ------------------------------------------------------------------ *
 * Helper kecil
 * ------------------------------------------------------------------ */

const clean = (value, max = 240) => clampText(String(value ?? '').replace(/\s+/g, ' ').trim(), max);
const cleanMultiline = (value, max = 1200) => clampText(String(value ?? '').replace(/\r\n/g, '\n').trim(), max);

const INPUT_TYPES = ['choice', 'text', 'textarea', 'date', 'number'];

function optionList(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const label = clean(typeof item === 'string' ? item : item?.label, 120);
    if (!label) continue;
    const value = clean(typeof item === 'string' ? label : (item?.value ?? item?.label), 80)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `opsi-${out.length + 1}`;
    if (seen.has(value)) continue;
    seen.add(value);
    const description = clean(item?.description ?? item?.hint ?? '', 200);
    out.push({ value, label, ...(description ? { description } : {}) });
    if (out.length >= 5) break;
  }
  return out;
}

function slugId(raw, index) {
  const id = clean(raw, 40).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return id || `q${index + 1}`;
}

/**
 * Normalisasi satu pertanyaan dinamis hasil AI (atau lokal) agar aman dirender
 * frontend: `id`, `number`, `slot`, `title`, `question`, `hint`, `inputType`,
 * `options[]`, `allowCustom`, `customRequired`, `customLabel`, `customPlaceholder`.
 */
export function normalizePlanQuestion(raw, index = 0, docType = 'docx', lang = DEFAULT_LANG) {
  const active = normalizeLang(lang);
  const src = raw && typeof raw === 'object' ? raw : {};
  const options = optionList(src.options ?? src.choices);
  const declared = String(src.inputType || '').toLowerCase();
  const inputType = INPUT_TYPES.includes(declared) ? declared : (options.length ? 'choice' : 'textarea');
  const allowCustom = src.allowCustom === undefined ? true : Boolean(src.allowCustom);
  const customRequired = src.customRequired === undefined
    ? inputType !== 'choice'
    : Boolean(src.customRequired);
  const focus = questionFocusFor(docType);
  return {
    id: slugId(src.id, index),
    number: index + 1,
    slot: clean(src.slot, 30).toLowerCase().replace(/[^a-z_]/g, '') || `slot_${index + 1}`,
    title: clean(src.title, 80) || (active === 'en' ? `Question ${index + 1}` : `Pertanyaan ${index + 1}`),
    question: clean(src.question, 200)
      || focus?.[index]
      || (active === 'en' ? `Detail ${index + 1} for your document` : `Detail ${index + 1} untuk dokumen Anda`),
    hint: clean(src.hint, 240),
    inputType,
    options: inputType === 'choice' ? options : [],
    allowCustom: inputType === 'choice' ? allowCustom : false,
    customRequired,
    customLabel: clean(src.customLabel, 100) || (active === 'en' ? 'Your answer' : 'Jawaban Anda'),
    customPlaceholder: clean(src.customPlaceholder, 200),
    maxLength: Math.min(4000, Math.max(60, Number(src.maxLength) || 400)),
    required: true,
  };
}

/** Paksa hasil rencana AI menjadi TEPAT 6 pertanyaan valid dengan id unik. */
export function normalizePlanQuestions(raw, docType = 'docx', lang = DEFAULT_LANG) {
  const list = Array.isArray(raw) ? raw.slice(0, PLAN_TOTAL) : [];
  const used = new Set();
  return list.map((item, index) => {
    const question = normalizePlanQuestion(item, index, docType, lang);
    let id = question.id;
    let suffix = 2;
    while (used.has(id)) {
      id = `${question.id}-${suffix}`;
      suffix += 1;
    }
    used.add(id);
    return { ...question, id, number: index + 1 };
  });
}

/* ------------------------------------------------------------------ *
 * Pertanyaan dinamis LOKAL (fallback saat AI live tidak tersedia)
 * ------------------------------------------------------------------ */

const DOCX_TITLE_OPTIONS = [
  { value: 'auto', label: 'Adapt automatically from my initial request' },
  { value: 'surat', label: 'Official letter — invitation, request, notice, cover letter' },
  { value: 'proposal', label: 'Proposal — event, partnership, funding request' },
  { value: 'laporan', label: 'Report / activity report / meeting minutes' },
  { value: 'legal', label: 'Contract, MoU, minutes of handover, statement letter, decree' },
];

const PPTX_TITLE_OPTIONS = [
  { value: 'auto', label: 'Adapt automatically from my initial request' },
  { value: 'pitch', label: 'Pitch deck / investment proposal' },
  { value: 'company', label: 'Company profile / organization profile' },
  { value: 'laporan', label: 'Executive report / performance briefing' },
  { value: 'pelatihan', label: 'Training module / onboarding' },
];

const XLSX_TITLE_OPTIONS = [
  { value: 'auto', label: 'Adapt automatically from my initial request' },
  { value: 'rab', label: 'Budget / project cost estimate' },
  { value: 'keuangan', label: 'Financial report — cash flow, profit & loss, balance sheet, tax' },
  { value: 'tracker', label: 'Project tracker / schedule / timesheet' },
  { value: 'inventaris', label: 'Inventory, stock, or assets' },
];

const SENDER_KIND_OPTIONS = [
  { value: 'perusahaan', label: 'Company / corporation / LLC' },
  { value: 'instansi', label: 'Government agency / department / school' },
  { value: 'organisasi', label: 'Organization / committee / community' },
  { value: 'pribadi', label: 'Individual / personal' },
];

const RECIPIENT_KIND_OPTIONS = [
  { value: 'klien', label: 'Client / business partner / sponsor' },
  { value: 'internal', label: 'Internal leadership / board' },
  { value: 'pemerintah', label: 'Government agency / public institution' },
  { value: 'umum', label: 'General public / event participants / investors' },
];

const STYLE_OPTIONS = [
  { value: 'formal', label: 'Formal & official', description: 'Standard language, letterhead, I./A./1. numbering.' },
  { value: 'modern', label: 'Modern & professional', description: 'Clean corporate style, easy to scan.' },
  { value: 'ringkas_eksekutif', label: 'Concise & executive', description: 'To the point, 1–2 pages.' },
  { value: 'kreatif', label: 'Creative & persuasive', description: 'Great for pitches and sponsors.' },
];

const SIGNER_OPTIONS = [
  { value: '1', label: '1 party — leader/sender only' },
  { value: '2', label: '2 parties — author and approver' },
  { value: '3', label: '3 parties — applicant, chairperson, and approving leader' },
  { value: 'none', label: 'No signature block (electronic statement)' },
];

/** 6 dynamic Word questions — specific to the user's prompt. */
function docxQuestionPlan(prompt) {
  const topic = clean(deriveTitleFromPrompt(prompt, ''), 120);
  return [
    {
      slot: 'title',
      title: 'Document Title & Type',
      question: topic
        ? `What kind of Word document should we create for "${topic}"?`
        : 'What Word document should we create, and what is its title/subject?',
      hint: 'The quick choice determines the document structure (1-page letter, multi-chapter proposal, or a legal document).',
      inputType: 'choice',
      options: DOCX_TITLE_OPTIONS,
      allowCustom: true,
      customRequired: false,
      customLabel: 'Custom title/subject (optional)',
      customPlaceholder: 'e.g. 2026 Digital Literacy Training Partnership Proposal',
      maxLength: 200,
    },
    {
      slot: 'sender',
      title: 'Sender Identity / Letterhead',
      question: 'Who is sending this document? Include the organization name, letterhead address, and contact.',
      hint: 'Used for the letterhead (13pt bold name + address + phone/email) and the double rule underneath.',
      inputType: 'choice',
      options: SENDER_KIND_OPTIONS,
      allowCustom: true,
      customRequired: true,
      customLabel: 'Organization name — address — phone/email',
      customPlaceholder: 'Nusantara Karya Mandiri, PT\nJl. Ahmad Yani No. 12, Kendari 93111\nTel. (0401) 123456 · info@nusantara.id',
      maxLength: 400,
    },
    {
      slot: 'recipient',
      title: 'Recipient, City & Date',
      question: 'Who is the document addressed to, and in which city/date is it issued?',
      hint: 'Used in the "To:" block and the top-right metadata "City, DD Month YYYY".',
      inputType: 'choice',
      options: RECIPIENT_KIND_OPTIONS,
      allowCustom: true,
      customRequired: false,
      customLabel: 'Recipient details, city, date, document number (optional)',
      customPlaceholder: 'Director of PT Sinar Abadi · in Kendari · 26 December 2026 · Number 012/PROP/NKM/XII/2026',
      maxLength: 300,
    },
    {
      slot: 'content',
      title: 'Key Points & Amounts',
      question: 'Which key points, scope, or budget amounts must appear in the document?',
      hint: 'Write one point per line. Example: "Participant meals 50 portions x Rp 35,000".',
      inputType: 'choice',
      options: [
        { value: 'estimasi', label: 'Use realistic estimated figures + a complete budget table', description: 'The AI builds the budget table, totals, and amount in words automatically.' },
        { value: 'isi', label: 'I will provide the details', description: 'Write the points/amounts in the field below.' },
        { value: 'narasi', label: 'No figures — write the full narrative', description: 'Qualitative text with measurable indicators.' },
      ],
      allowCustom: true,
      customRequired: false,
      customLabel: 'Point/schedule/amount details (optional)',
      customPlaceholder: 'Participant meals 50 portions x Rp 35,000\nSpeaker honorarium 2 people x Rp 750,000\nVenue rental Rp 2,500,000',
      maxLength: 2000,
    },
    {
      slot: 'style',
      title: 'Language Style & Document Length',
      question: 'What language style and page length do you want?',
      hint: 'Determines the wording, chapter density, and accent color of the document.',
      inputType: 'choice',
      options: STYLE_OPTIONS,
      allowCustom: true,
      customRequired: false,
      customLabel: 'Additional style/length notes (optional)',
      customPlaceholder: 'e.g. concise 1 page, warm tone, add a schedule table',
      maxLength: 240,
    },
    {
      slot: 'signer',
      title: 'Signer & Stamp',
      question: 'Who signs this document? Provide the name, position, and ID number.',
      hint: 'The signature block is locked at the end of the document: underlined name, position, ID number, and a stamp space in the leader column.',
      inputType: 'choice',
      options: SIGNER_OPTIONS,
      allowCustom: true,
      customRequired: true,
      customLabel: 'Full name, position, ID number (one party per line)',
      customPlaceholder: 'Andi Saputra, S.E. — Committee Secretary — 19900101 202001 1 001\nDr. Budi Hartono, M.M. — Managing Director — 19750512 200501 1 002',
      maxLength: 500,
    },
  ];
}

/** 6 dynamic PowerPoint questions — presentation focus. */
function pptxQuestionPlan(prompt) {
  const topic = clean(deriveTitleFromPrompt(prompt, ''), 120);
  return [
    {
      slot: 'title',
      title: 'Deck Title & Key Message',
      question: topic
        ? `What key message should the "${topic}" deck highlight on the opening slide?`
        : 'What is the presentation deck title and the key message to deliver?',
      hint: 'The cover slide contains an uppercase eyebrow, a 2-line big title, and one key-message sentence.',
      inputType: 'choice',
      options: PPTX_TITLE_OPTIONS,
      allowCustom: true,
      customRequired: false,
      customLabel: 'Deck title & key message (optional)',
      customPlaceholder: 'e.g. KopiKini — IoT-based smart coffee machine network',
      maxLength: 240,
    },
    {
      slot: 'audience',
      title: 'Speaker & Audience',
      question: 'Who is the speaker/organization presenting, and who is the target audience?',
      hint: 'Used on the profile slide, contact footer, and for choosing terms that fit the audience.',
      inputType: 'choice',
      options: [
        { value: 'investor', label: 'Investors / funders / investment committee' },
        { value: 'klien', label: 'Clients / prospective business partners' },
        { value: 'internal', label: 'Internal — board, management, employees' },
        { value: 'publik', label: 'Public / training participants / general forum' },
      ],
      allowCustom: true,
      customRequired: true,
      customLabel: 'Speaker/organization name + target audience',
      customPlaceholder: 'Nusantara Karya Mandiri, PT · Managing Director · audience: Investment Committee',
      maxLength: 300,
    },
    {
      slot: 'length',
      title: 'Slide Count & Flow',
      question: 'How long should the deck be, and what slide flow do you want?',
      hint: 'Standard 8 slides: cover → KPI overview → 3–4 thematic slides → action plan → closing.',
      inputType: 'choice',
      options: [
        { value: 'ringkas', label: 'Concise — 5–7 slides', description: 'Cover, 3–4 core slides, closing.' },
        { value: 'standar', label: 'Standard — 8–10 slides', description: 'Cover, KPI, thematic, table, action plan, closing.' },
        { value: 'komprehensif', label: 'Complete — 12 slides or more', description: 'Adds analysis, risks, and roadmap.' },
      ],
      allowCustom: false,
      customRequired: false,
    },
    {
      slot: 'data',
      title: 'Data, KPIs & Key Figures',
      question: 'Which figures/KPIs must be highlighted as heroes on the slides?',
      hint: 'Examples: "91.4% budget realization", "ROAS 4.8x", "18.4M reach".',
      inputType: 'choice',
      options: [
        { value: 'estimasi', label: 'Use realistic KPIs & figures estimated by the AI', description: 'The AI builds figures consistent with the presentation context.' },
        { value: 'isi', label: 'I will provide the key figures', description: 'Write the KPIs in the field below.' },
        { value: 'narasi', label: 'No figures — focus on narrative & qualitative achievements' },
      ],
      allowCustom: true,
      customRequired: false,
      customLabel: 'KPI / key figures (optional)',
      customPlaceholder: 'Budget realization 91.4% of the Rp 1.84T cap\nPhysical realization 88.7%\nLocal revenue 104.2% of target',
      maxLength: 1200,
    },
    {
      slot: 'style',
      title: 'Visual Style & Color Mood',
      question: 'Which visual mood best fits your audience?',
      hint: 'Palette from the template skill: one dark ink + one sharp accent + soft paper.',
      inputType: 'choice',
      options: [
        { value: 'teal', label: 'Calm, corporate teal', description: 'Paper background #F7F5F2, title #063737, accent #A25524.' },
        { value: 'rust', label: 'Warm, expressive rust', description: 'Dominant #A25524 accent for creative pitches.' },
        { value: 'olive', label: 'Understated, institutional olive', description: '#808000 accent for government/institutional briefings.' },
        { value: 'emerald', label: 'Premium emerald', description: '#063737 + #0F766E combination for corporate brands.' },
      ],
      allowCustom: true,
      customRequired: false,
      customLabel: 'Additional visual style notes (optional)',
      customPlaceholder: 'e.g. minimalist, plenty of whitespace, rounded cards',
      maxLength: 200,
    },
    {
      slot: 'closing',
      title: 'Transitions, Animations & Closing',
      question: 'Which slide transition effects do you want, and what should the closing/contact page contain?',
      hint: 'Transitions & animations are mapped to <p:transition> and work in Slide Show as well as PptxLiveEditor.',
      inputType: 'choice',
      options: [
        { value: 'campuran', label: 'AI recommendation — fade for cover/closing, slide-left for content, zoom for KPIs', description: 'Staggered pop/slide-in/rise-up animations.' },
        { value: 'fade', label: 'All soft fade', description: 'The calmest and most formal.' },
        { value: 'slide-left', label: 'Sequential slide-left (push)', description: 'Feels dynamic and follows the story.' },
        { value: 'zoom', label: 'Zoom on every slide', description: 'Energetic for pitch decks.' },
      ],
      allowCustom: true,
      customRequired: false,
      customLabel: 'Closing page: contact / call to action / contact person (optional)',
      customPlaceholder: 'e.g. founders@kopikini.id • South Jakarta • Q&A session',
      maxLength: 300,
    },
  ];
}

/** 6 dynamic Excel questions — work spreadsheet focus. */
function xlsxQuestionPlan(prompt) {
  const topic = clean(deriveTitleFromPrompt(prompt, ''), 120);
  return [
    {
      slot: 'title',
      title: 'Report Title & Period',
      question: topic
        ? `What title and period should the "${topic}" spreadsheet have?`
        : 'What spreadsheet should we create — its title and time period?',
      hint: 'Row 1 title banner, row 2 subtitle/period on every sheet.',
      inputType: 'choice',
      options: XLSX_TITLE_OPTIONS,
      allowCustom: true,
      customRequired: false,
      customLabel: 'Custom title & period (optional)',
      customPlaceholder: 'e.g. Warehouse Renovation Budget — Q4 2026',
      maxLength: 240,
    },
    {
      slot: 'owner',
      title: 'Organization / Data Owner',
      question: 'Which organization, unit, or project owns this data?',
      hint: 'Appears in the banner subtitle and the "Prepared By" block.',
      inputType: 'choice',
      options: SENDER_KIND_OPTIONS,
      allowCustom: true,
      customRequired: true,
      customLabel: 'Organization/unit/project name + location',
      customPlaceholder: 'Nusantara Karya Mandiri, PT · Operations Division · Kendari',
      maxLength: 300,
    },
    {
      slot: 'columns',
      title: 'Data Components / Columns',
      question: 'Which key components, categories, or columns must the sheet include?',
      hint: 'Example: "Description, Volume, Unit, Unit Price, Amount, Status".',
      inputType: 'choice',
      options: [
        { value: 'standar', label: 'Use standard components for this report type', description: 'The AI builds complete columns, descriptions, and data rows.' },
        { value: 'isi', label: 'I will define the components myself', description: 'Write the component list in the field below.' },
      ],
      allowCustom: true,
      customRequired: false,
      customLabel: 'List of categories/columns/components (optional)',
      customPlaceholder: 'Work description\nVolume\nUnit\nUnit price\nAmount\nStatus',
      maxLength: 1200,
    },
    {
      slot: 'scale',
      title: 'Data Scale, Currency & Formulas',
      question: 'How should the data scale and calculations work: automatic estimates or your own figures?',
      hint: 'All totals use live formulas (=SUM, =AVERAGE, =COUNT, =IF) and a currency format "Rp "#,##0.',
      inputType: 'choice',
      options: [
        { value: 'estimasi', label: 'Automatic realistic estimates + complete formulas', description: 'The AI fills the data, totals, KPIs, and amount in words.' },
        { value: 'isi', label: 'I will provide the figures myself', description: 'Write the amounts/valued components in the field below.' },
        { value: 'formula', label: 'Leave figures empty — provide structure & formulas only', description: 'Formulas stay live, base figures are set to 0.' },
      ],
      allowCustom: true,
      customRequired: false,
      customLabel: 'Data scale / currency notes (optional)',
      customPlaceholder: 'e.g. amounts in Rupiah, excluding VAT, scale of tens of millions',
      maxLength: 600,
    },
    {
      slot: 'sheets',
      title: 'Sheet Count & KPI Summary',
      question: 'How many sheets do you need, and do you want a KPI summary on the first sheet?',
      hint: 'The summary always includes KPIs: item count, average, total, plus "In words".',
      inputType: 'choice',
      options: [
        { value: 'ringkas', label: 'Concise — 1 focused sheet', description: 'All data + totals + KPIs in one sheet.' },
        { value: 'standar', label: 'Standard — 2–3 sheets + KPI summary', description: 'Summary, main data, and schedule/realization.' },
        { value: 'komprehensif', label: 'Comprehensive — 4 sheets or more', description: 'Summary, data, schedule, realization, and status recap.' },
      ],
      allowCustom: false,
      customRequired: false,
    },
    {
      slot: 'approval',
      title: 'Status, Badges & Approval Block',
      question: 'Do you need a colored status column and an approval/responsible-person block?',
      hint: 'Standard status values: DONE/PAID (green), IN PROGRESS/PENDING (yellow), NOT STARTED/OVERDUE (red).',
      inputType: 'choice',
      options: [
        { value: '2', label: 'Yes — status column + "Approved By" & "Prepared By"' },
        { value: '1', label: 'Yes — status column + a single responsible person' },
        { value: 'none', label: 'No approval block (raw data)' },
      ],
      allowCustom: true,
      customRequired: false,
      customLabel: 'Responsible person name, position, ID number (optional)',
      customPlaceholder: 'Approved: Dr. Budi Hartono, M.M. — Managing Director\nPrepared: Rina Lestari — Finance Staff',
      maxLength: 400,
    },
  ];
}

/**
 * 6 pertanyaan dinamis LOKAL sesuai format & bahasa aktif.
 * `lang = 'id'` (default) → Bahasa Indonesia, `lang = 'en'` → English.
 */
export function buildLocalQuestionPlan({ docType = 'docx', prompt = '', lang = DEFAULT_LANG } = {}) {
  const type = ['docx', 'pptx', 'xlsx'].includes(docType) ? docType : 'docx';
  const active = normalizeLang(lang);
  const buildEn = () => (type === 'pptx'
    ? pptxQuestionPlan(prompt)
    : type === 'xlsx'
      ? xlsxQuestionPlan(prompt)
      : docxQuestionPlan(prompt));
  const raw = active === 'en'
    ? buildEn()
    : (type === 'pptx'
      ? pptxQuestionPlanId(prompt)
      : type === 'xlsx'
        ? xlsxQuestionPlanId(prompt)
        : docxQuestionPlanId(prompt));
  return normalizePlanQuestions(raw, type, active);
}

/* ------------------------------------------------------------------ *
 * Validasi jawaban 6/6
 * ------------------------------------------------------------------ */

/** Bentuk jawaban baku: `{ value: opsi terpilih, custom: isian bebas }`. */
export function normalizeAnswer(raw) {
  if (raw == null) return { value: '', custom: '' };
  if (typeof raw === 'string') return { value: '', custom: clampText(raw, 4000) };
  const value = clean(raw.value ?? raw.option ?? '', 120);
  const custom = cleanMultiline(raw.custom ?? raw.note ?? raw.text ?? '', 4000);
  return { value, custom };
}

/** Apakah satu pertanyaan sudah terjawab lengkap? */
export function isAnswerFilled(question, rawAnswer) {
  if (!question) return false;
  const answer = normalizeAnswer(rawAnswer);
  const options = question.options || [];
  if (question.inputType === 'choice' && options.length) {
    const hit = options.some((option) => option.value === answer.value);
    if (!hit) return false;
    if (question.customRequired && !answer.custom) return false;
    return true;
  }
  return Boolean(answer.custom);
}

/** Semua 6 pertanyaan wajib dijawab — tanpa skip (pesan error mengikuti bahasa). */
export function validatePlanAnswers(questions, rawAnswers, lang = DEFAULT_LANG) {
  const requiredError = normalizeLang(lang) === 'en' ? 'This question is required.' : 'Pertanyaan ini wajib dijawab.';
  const list = Array.isArray(questions) ? questions : [];
  const source = rawAnswers && typeof rawAnswers === 'object' ? rawAnswers : {};
  const errors = {};
  const answers = {};
  let filled = 0;
  for (const question of list) {
    const answer = normalizeAnswer(source[question.id]);
    answers[question.id] = answer;
    if (isAnswerFilled(question, answer)) filled += 1;
    else errors[question.id] = requiredError;
  }
  return {
    ok: list.length === PLAN_TOTAL && filled === list.length,
    errors,
    answers,
    filled,
  };
}

/* ------------------------------------------------------------------ *
 * Ringkasan jawaban untuk prompt AI
 * ------------------------------------------------------------------ */

function slotEntry(questions, answers, slot) {
  const list = Array.isArray(questions) ? questions : [];
  const question = list.find((item) => item.slot === slot) || null;
  if (!question) return { question: null, answer: { value: '', custom: '' }, option: null, text: '', value: '', custom: '' };
  const answer = normalizeAnswer(answers?.[question.id]);
  const option = (question.options || []).find((item) => item.value === answer.value) || null;
  const parts = [];
  if (option && option.value !== 'auto' && option.value !== 'standar') parts.push(option.label);
  if (answer.custom) parts.push(answer.custom);
  return { question, answer, option, text: parts.join(' — '), value: answer.value, custom: answer.custom };
}

/** Ringkasan jawaban 6/6 untuk prompt AI (blok "PAKET JAWABAN DINAMIS"). */
export function summarizePlanAnswers({
  docType = 'docx',
  prompt = '',
  questions = [],
  answers = {},
  lang = DEFAULT_LANG,
} = {}) {
  const type = ['docx', 'pptx', 'xlsx'].includes(docType) ? docType : 'docx';
  const active = normalizeLang(lang);
  const emptyLabel = active === 'en' ? '(not provided)' : '(belum diisi)';
  const lines = [
    active === 'en'
      ? `MANDATORY ANSWER PACK (${PLAN_TOTAL}/${PLAN_TOTAL}) — FORMAT ${FORMAT_LABEL[type]} — ALL DATA MUST BE USED:`
      : `PAKET JAWABAN WAJIB (${PLAN_TOTAL}/${PLAN_TOTAL}) — FORMAT ${FORMAT_LABEL[type]} — SEMUA DATA WAJIB DIPAKAI:`,
  ];
  questions.forEach((question) => {
    const entry = slotEntry(questions, answers, question.slot);
    lines.push(`${question.number}. ${question.title}: ${entry.text || emptyLabel}`);
  });
  if (prompt) {
    lines.push(active === 'en' ? `User's initial request: ${prompt}` : `Permintaan awal user: ${prompt}`);
  }
  return lines.join('\n');
}

/* ------------------------------------------------------------------ *
 * Pemetaan jawaban dinamis → paket jawaban generator deterministik
 * ------------------------------------------------------------------ */

const MONTHS_ID = [
  'januari', 'februari', 'maret', 'april', 'mei', 'juni',
  'juli', 'agustus', 'september', 'oktober', 'november', 'desember',
];

const CITY_STOP = /\b(?:tanggal|tgl|nomor|no\.?|perihal|hal|audiens|telp|email|nip|nik|oleh)\b/i;

/** Ambil tanggal Indonesia ("26 Desember 2026") atau ISO dari teks bebas. */
export function parseDateFromText(text) {
  const value = String(text || '');
  const iso = value.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) return iso[0];
  const full = value.match(/(\d{1,2})\s+(Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember)\s+(\d{4})/i);
  if (!full) return null;
  const month = MONTHS_ID.indexOf(full[2].toLowerCase()) + 1;
  if (!month) return null;
  const day = String(Number(full[1])).padStart(2, '0');
  return `${full[3]}-${String(month).padStart(2, '0')}-${day}`;
}

function parseCity(text) {
  const value = String(text || '');
  const afterDate = value.match(/([A-Z][\p{L}'’\-]+(?:\s+[A-Z][\p{L}'’\-]+){0,2})\s*,\s*\d{1,2}\s+[A-Za-z]+\s+\d{4}/u);
  if (afterDate && !CITY_STOP.test(afterDate[1])) return clean(afterDate[1], 40);
  const afterDi = value.match(/\bdi\s+([A-Z][\p{L}'’\-]+(?:\s+[A-Z][\p{L}'’\-]+){0,2})/u);
  if (afterDi && !CITY_STOP.test(afterDi[1])) return clean(afterDi[1], 40);
  const bare = value.match(/\b(Kendari|Makassar|Jakarta|Bandung|Surabaya|Medan|Semarang|Yogyakarta|Denpasar|Manado|Ambon|Jayapura|Balikpapan|Banjarmasin|Palembang|Palu|Pontianak|Mataram|Kupang|Sorong|Ternate|Samarinda|Pekanbaru|Jambi|Bengkulu|Serang|Bogor|Depok|Bekasi|Malang|Surakarta)\b/i);
  return bare ? clean(bare[1], 40) : null;
}

function parseNomor(text) {
  const value = String(text || '');
  const labelled = value.match(/(?:nomor|no\.?)\s*[:.]?\s*([0-9]{1,4}\s?\/\s?[A-Za-z0-9.\-]+(?:\s?\/\s?[A-Za-z0-9.\-]+)*)/i);
  if (labelled) return labelled[1].replace(/\s+/g, '').toUpperCase();
  const bare = value.match(/\b(\d{1,4}\/[A-Za-z0-9.\-]+(?:\/[A-Za-z0-9.\-]+)+)\b/);
  return bare ? bare[1].toUpperCase() : '';
}

/** "PT X — Jl. Y — Telp Z" / multi-baris → `{ nama, alamat, kontak }`. */
export function parseIdentity(text) {
  const raw = String(text || '').replace(/\r/g, '\n').trim();
  if (!raw) return { nama: '', alamat: '', kontak: '' };
  let parts = raw.split(/\n+/).map((item) => item.trim()).filter(Boolean);
  if (parts.length === 1) {
    parts = raw.split(/\s*(?:\||;|·|—|–|\s-\s)\s*/).map((item) => item.trim()).filter(Boolean);
  }
  if (parts.length === 1) {
    parts = raw.split(/,\s*(?=(?:Jl\.|Jalan|Telp|Telepon|Email|Website|www|@|Divisi|Kec\.|Kel\.))/i)
      .map((item) => item.trim()).filter(Boolean);
  }
  const [nama = '', second = '', ...rest] = parts;
  const kontak = rest.join(' · ') || (/telp|telepon|email|@|www/i.test(second) ? secondaryContact(second) : '');
  return {
    nama: clean(nama.replace(/^([A-Za-z]+\s*:\s*)/, ''), 120),
    alamat: clean(/telp|telepon|email|@|www/i.test(second) ? '' : second, 200),
    kontak: clean(kontak, 160),
  };
}

function secondaryContact(value) {
  return /telp|telepon|email|@|www/i.test(value) ? value : '';
}

/** Satu pihak per baris: "Nama — Jabatan — NIP/NIK" (pemisah `|`, `;`, `—`, ` - `). */
export function parseSignerLines(text) {
  const lines = String(text || '').split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const signers = [];
  for (const line of lines) {
    const cleaned = line
      .replace(/^(disetujui(?:\s+oleh)?|dibuat(?:\s+oleh)?|mengetahui|menyetujui|pemohon|ketua|hormat kami)\s*[:—-]\s*/i, '')
      .trim();
    const parts = cleaned.split(/\s*(?:\||;|—|–|\s-\s)\s*/).map((item) => item.trim()).filter(Boolean);
    if (!parts.length) continue;
    let nip = '';
    const rest = [];
    parts.forEach((part) => {
      if (/^\d[\d\s.]{5,}$/.test(part)) nip = clean(part, 60);
      else rest.push(part);
    });
    const unique = rest.filter((item, index) => rest.indexOf(item) === index && item);
    signers.push({
      nama: clean(unique[0] || '', 100),
      jabatan: clean(unique[1] || '', 100),
      nip,
    });
  }
  return signers;
}

/* ------------------------------------------------------------------ *
 * Paket jawaban default (jaminan validasi 10/10 untuk generator lokal)
 * ------------------------------------------------------------------ */

const GAYA_VALUES = ['formal', 'modern', 'ringkas_eksekutif', 'kreatif'];
const PANJANG_VALUES = ['ringkas', 'standar', 'komprehensif'];
const DATA_VALUES = ['isi', 'narasi', 'estimasi'];
const SENDER_VALUES = ['perusahaan', 'instansi', 'organisasi', 'pribadi'];
const RECIPIENT_VALUES = ['klien', 'internal', 'pemerintah', 'umum'];
const JENIS_VALUES = ['proposal', 'surat', 'laporan', 'presentasi', 'legal', 'lainnya'];

const RECIPIENT_FALLBACK = {
  klien: 'Client / Business Partner',
  internal: 'Internal Leadership / Board of Directors',
  pemerintah: 'Relevant Government Agency',
  umum: 'Event Participants / Investors',
};

const GAYA_BY_STYLE = {
  teal: 'formal',
  rust: 'modern',
  olive: 'ringkas_eksekutif',
  emerald: 'modern',
  navy: 'formal',
  plum: 'kreatif',
  amber: 'kreatif',
  formal: 'formal',
  modern: 'modern',
  ringkas_eksekutif: 'ringkas_eksekutif',
  kreatif: 'kreatif',
};

/** Aksen warna pilihan user (dipakai untuk `document.design.accent`). */
export function accentForStyle(docType, questions, answers) {
  const entry = slotEntry(questions, answers, 'style');
  const value = String(entry.value || '').toLowerCase();
  const map = {
    teal: '#063737',
    rust: '#A25524',
    olive: '#808000',
    emerald: '#0F766E',
    navy: '#1E3A8A',
    plum: '#581C87',
    amber: '#B45309',
    formal: '#063737',
    modern: '#A25524',
    ringkas_eksekutif: '#808000',
    kreatif: '#A25524',
  };
  if (map[value]) return map[value];
  return docType === 'pptx' ? '#063737' : null;
}

/** Paket jawaban 10/10 yang selalu valid — dipakai sebagai jaring pengaman. */
export function defaultLegacyAnswers({ docType = 'docx', prompt = '' } = {}) {
  const type = ['docx', 'pptx', 'xlsx'].includes(docType) ? docType : 'docx';
  const judul = clean(deriveTitleFromPrompt(prompt, ''), 110) || 'Professional Document';
  const jenis = type === 'pptx' ? 'presentasi' : (type === 'xlsx' ? 'laporan' : 'proposal');
  return {
    format: { value: type, fields: {}, note: '' },
    jenis: { value: jenis, fields: {}, note: '' },
    judul: { value: 'custom', fields: { judul, tema: judul }, note: '' },
    // This emergency pack MUST pass `validateAnswers` (name/address at least filled)
    // so per-slot repair never discards the other user answers.
    instansi: { value: 'perusahaan', fields: { nama: 'Organization', alamat: 'Head Office', kontak: '' }, note: '' },
    penerima: { value: 'klien', fields: { tujuan: 'Stakeholders', lokasi: 'Jakarta' }, note: '' },
    waktu: { value: 'hari_ini', fields: { kota: 'Jakarta', nomor: '' }, note: '' },
    gaya: { value: 'formal', fields: {}, note: '' },
    data: { value: 'estimasi', fields: {}, note: '' },
    panjang: { value: 'standar', fields: {}, note: '' },
    penandatangan: { value: '1', fields: { nama: 'Organization', jabatan: 'Director', nip: '' }, note: '' },
  };
}

/* ------------------------------------------------------------------ *
 * Pemetaan jawaban dinamis → 10 jawaban generator deterministik
 * ------------------------------------------------------------------ */

function firstLine(text, max = 110) {
  return clean(String(text || '').split(/\n+/).map((item) => item.trim()).filter(Boolean)[0] || '', max);
}

function joinTexts(...values) {
  return values.filter(Boolean).join('\n');
}

function detectJenis(docType, titleValue, text) {
  const haystack = `${titleValue} ${text}`.toLowerCase();
  if (docType === 'pptx') return 'presentasi';
  if (docType === 'xlsx') {
    if (/\b(rab|anggaran|biaya|pengadaan)\b/.test(haystack)) return 'proposal';
    if (/\b(keuangan|kas|laba|rugi|neraca|pajak|invoice|faktur|payroll|gaji|tracker|jadwal|timesheet|monitoring|rekap)\b/.test(haystack)) return 'laporan';
    return 'lainnya';
  }
  if (titleValue === 'surat' || /\b(surat|undangan|permohonan|pemberitahuan|edaran|pengantar|kuasa|tugas)\b/.test(haystack)) return 'surat';
  if (titleValue === 'legal' || /\b(kontrak|perjanjian|mou|nda|berita acara|addendum|pernyataan)\b/.test(haystack)) return 'legal';
  if (titleValue === 'laporan' || /\b(laporan|lpj|notulen|pertanggungjawaban)\b/.test(haystack)) return 'laporan';
  return 'proposal';
}

function detectDataMode(value, custom, needNumbers) {
  const haystack = `${value} ${custom}`.toLowerCase();
  const hasAmount = hasUserAmount(custom);
  // Nominal yang benar-benar ditulis user selalu menang atas opsi pilihan.
  if (hasAmount) return 'isi';
  if (/\b(narasi|tanpa angka|kualitatif)\b/.test(haystack)) return 'narasi';
  if (/\b(isi|manual|saya tentukan|saya isi)\b/.test(haystack)) return 'isi';
  if (/\b(estimasi|realistis)\b/.test(haystack)) return 'estimasi';
  return needNumbers ? 'estimasi' : 'narasi';
}

/** Teks jawaban memuat nominal nyata (mis. "Rp 1.500.000" / "Total pendapatan: 107.000.000.000"). */
function hasUserAmount(text) {
  const value = String(text || '');
  if (/rp\.?\s*\d/i.test(value)) return true;
  return /\d{1,3}(?:[.,]\d{3}){2,}/.test(value);
}

/**
 * Mode blok tanda tangan/pengesahan. Selain angka '1'/'2'/'3'/'none', kenali
 * juga label & teks bebas — termasuk "Tanpa Status dan Pengesahan" (→ none).
 */
function detectSignatureMode(rawValue, custom, optionLabel) {
  const value = String(rawValue || '').trim().toLowerCase();
  if (['1', '2', '3', 'none'].includes(value)) return value;
  const haystack = `${value} ${optionLabel || ''} ${custom || ''}`.toLowerCase();
  if (/\b(tanpa|tidak perlu|tidak ada|non)\b|data murni/.test(haystack)) return 'none';
  if (/\b3\b|tiga pihak/.test(haystack)) return '3';
  if (/\b2\b|dua pihak/.test(haystack)) return '2';
  // Teks bebas: "Disetujui: ... / Dibuat: ..." → dua pihak (pembuat + penyetuju).
  if (/\bdisetujui\b|\bmenyetujui\b/.test(haystack) && /\bdibuat\b|\bpemohon\b/.test(haystack)) return '2';
  return '1';
}

/**
 * Perbaiki paket jawaban per-slot. Hanya slot yang benar-benar gagal validasi
 * yang diganti — jawaban user lain (judul, nominal, mode tanda tangan) TIDAK
 * pernah ikut terbuang.
 */
function repairLegacyAnswers(raw, fallback) {
  const answers = { ...raw };
  const repairedIds = new Set();
  for (let round = 0; round < 4; round += 1) {
    const check = validateAnswers(answers);
    if (check.ok) return { answers: check.answers, repaired: repairedIds.size };
    let changed = false;
    for (const id of Object.keys(check.errors)) {
      if (repairedIds.has(id)) continue;
      answers[id] = fallback[id];
      repairedIds.add(id);
      changed = true;
    }
    if (!changed) break;
  }
  return { answers: validateAnswers(answers).answers, repaired: repairedIds.size };
}

function detectPanjang(text, fallback = 'standar') {
  const value = String(text || '').toLowerCase();
  if (/\b(ringkas|pendek|singkat|1-2|1–2|satu halaman|5-7|5–7)\b/.test(value)) return 'ringkas';
  if (/\b(komprehensif|lengkap|panjang|12|detail|mendalam|4 sheet|multi)\b/.test(value)) return 'komprehensif';
  if (/\b(standar|sedang|2-3|2–3|8-10|8–10)\b/.test(value)) return 'standar';
  return fallback;
}

const pickFrom = (value, allowed, fallback) => (allowed.includes(String(value || '')) ? String(value) : fallback);

/**
 * Ubah 6 jawaban dinamis menjadi paket jawaban 10/10 yang dipahami generator
 * deterministik (`buildFinalDocument`). Selalu mengembalikan paket yang lolos
 * `validateAnswers` sehingga dokumen final dijamin 100% lengkap.
 *
 * @returns {{answers: object, accent: string|null, meta: object}}
 */
export function legacyAnswersFromPlan({ docType = 'docx', prompt = '', questions = [], answers = {} } = {}) {
  const type = ['docx', 'pptx', 'xlsx'].includes(docType) ? docType : 'docx';
  const entry = (slot) => slotEntry(questions, answers, slot);

  const title = entry('title');
  const sender = entry('sender');
  const owner = entry('owner');
  const recipient = entry('recipient');
  const audience = entry('audience');
  const content = entry('content');
  const data = entry('data');
  const scale = entry('scale');
  const style = entry('style');
  const length = entry('length');
  const sheets = entry('sheets');
  const signer = entry('signer');
  const approval = entry('approval');
  const closing = entry('closing');
  const columns = entry('columns');

  const derivedTitle = clean(deriveTitleFromPrompt(prompt, ''), 110);
  const judul = clean(firstLine(title.custom, 110) || derivedTitle || 'Professional Document', 110);
  const tema = judul;

  const identityText = type === 'docx' ? sender.custom : type === 'pptx' ? audience.custom : owner.custom;
  const identity = parseIdentity(identityText);
  const instansiNama = identity.nama || 'Organization';
  const instansiJenis = pickFrom(
    type === 'docx' ? sender.value : type === 'pptx' ? 'organisasi' : owner.value,
    SENDER_VALUES,
    'perusahaan',
  );

  const contextualText = joinTexts(
    type === 'docx' ? recipient.custom : '',
    type === 'pptx' ? `${audience.custom}\n${closing.custom}` : '',
    type === 'xlsx' ? `${scale.custom}\n${approval.custom}` : '',
    sender.custom,
    owner.custom,
  );
  const city = parseCity(contextualText) || parseCity(recipient.custom) || 'Jakarta';
  const tanggalIso = parseDateFromText(contextualText) || parseDateFromText(recipient.custom);
  const nomor = parseNomor(contextualText) || parseNomor(recipient.custom);

  const penerimaJenis = pickFrom(
    type === 'docx' ? recipient.value : type === 'pptx' ? audience.value : 'internal',
    RECIPIENT_VALUES,
    'klien',
  );
  const recipientTarget = type === 'docx'
    ? (firstLine(String(recipient.custom || '').split(/\s*(?:\||;|·|—|–)\s*/)[0] || '', 120) || RECIPIENT_FALLBACK[penerimaJenis])
    : RECIPIENT_FALLBACK[penerimaJenis];

  const jenis = detectJenis(type, title.value, `${prompt}\n${judul}\n${content.custom}`);
  const jenisLain = jenis === 'lainnya' ? (title.option?.label || 'Operational Data Recap') : '';

  const styleValue = type === 'docx'
    ? pickFrom(style.value, GAYA_VALUES, 'formal')
    : type === 'pptx'
      ? (GAYA_BY_STYLE[String(style.value || '').toLowerCase()] || 'modern')
      : 'modern';
  const gaya = GAYA_VALUES.includes(styleValue) ? styleValue : 'formal';

  const panjangRaw = type === 'pptx'
    ? (length.value || detectPanjang(length.custom, 'standar'))
    : type === 'xlsx'
      ? (sheets.value || detectPanjang(`${sheets.custom} ${sheets.option?.label || ''}`, 'standar'))
      : detectPanjang(`${style.custom} ${style.option?.description || ''}`, 'standar');
  const panjang = pickFrom(panjangRaw, PANJANG_VALUES, 'standar');

  const dataRaw = type === 'docx'
    ? detectDataMode(content.value, content.custom, true)
    : type === 'pptx'
      ? detectDataMode(data.value, data.custom, false)
      : detectDataMode(scale.value, scale.custom, true);
  const dataMode = pickFrom(dataRaw, DATA_VALUES, 'estimasi');
  // Rincian selalu memuat SEMUA data yang ditulis user (komponen + nominal),
  // apa pun opsi yang dipilih, agar angka user tidak pernah hilang.
  const rincian = type === 'docx'
    ? content.custom
    : type === 'pptx'
      ? joinTexts(data.custom, closing.custom)
      : joinTexts(columns.custom, scale.custom);

  const ttdRaw = type === 'docx' ? signer.value : type === 'xlsx' ? approval.value : '';
  const ttdOption = type === 'docx' ? signer.option : type === 'xlsx' ? approval.option : null;
  const modeTtd = type === 'pptx'
    ? 'none'
    : detectSignatureMode(ttdRaw, type === 'xlsx' ? approval.custom : signer.custom, ttdOption?.label || '');
  const signerText = type === 'docx' ? signer.custom : type === 'xlsx' ? approval.custom : '';
  const parsedSigners = parseSignerLines(signerText);
  const fallbackParty = { nama: instansiNama, jabatan: 'Director', nip: '' };
  const party = (index) => parsedSigners[index] || {};
  const partyFields = (prefix, source) => ({
    [`${prefix}nama`]: source.nama || fallbackParty.nama,
    [`${prefix}jabatan`]: source.jabatan || fallbackParty.jabatan,
    [`${prefix}nip`]: source.nip || '',
  });
  let fields = {};
  if (modeTtd === '1') fields = partyFields('', party(0));
  else if (modeTtd === '2') fields = { ...partyFields('', party(0)), ...partyFields('dua_', party(1)) };
  else if (modeTtd === '3') {
    fields = { ...partyFields('', party(0)), ...partyFields('dua_', party(1)), ...partyFields('tiga_', party(2)) };
  }

  const waktu = tanggalIso
    ? { value: 'tanggal_khusus', fields: { tanggal: tanggalIso, kota: city, nomor }, note: '' }
    : { value: 'hari_ini', fields: { kota: city, nomor }, note: '' };

  const raw = {
    format: { value: type, fields: {}, note: '' },
    jenis: {
      value: pickFrom(jenis, JENIS_VALUES, 'proposal'),
      fields: jenis === 'lainnya' ? { jenis_lain: jenisLain } : {},
      note: '',
    },
    judul: { value: 'custom', fields: { judul, tema }, note: '' },
    instansi: {
      value: instansiJenis,
      // Alamat minimal terisi dari kota yang disebut user agar paket jawaban
      // selalu lolos validasi tanpa membuang jawaban lain.
      fields: { nama: instansiNama, alamat: identity.alamat || city, kontak: identity.kontak || '' },
      note: '',
    },
    penerima: { value: penerimaJenis, fields: { tujuan: recipientTarget, lokasi: city }, note: '' },
    waktu,
    gaya: { value: gaya, fields: {}, note: '' },
    data: {
      value: dataMode,
      fields: dataMode === 'isi' ? { rincian } : {},
      note: dataMode === 'isi' ? '' : rincian,
    },
    panjang: { value: panjang, fields: {}, note: '' },
    penandatangan: { value: modeTtd, fields, note: '' },
  };

  const fallback = defaultLegacyAnswers({ docType: type, prompt });
  const { answers: answersOut, repaired } = repairLegacyAnswers(raw, fallback);

  return {
    answers: answersOut,
    accent: accentForStyle(type, questions, answers),
    meta: {
      docType: type,
      title: judul,
      city,
      tanggalIso: tanggalIso || null,
      nomor: nomor || null,
      modeTtd,
      parties: modeTtd === 'none' ? 0 : modeTtd === '3' ? 3 : modeTtd === '2' ? 2 : 1,
      repaired,
      columns: columns.custom || '',
    },
  };
}

/* ------------------------------------------------------------------ *
 * Penyimpanan rencana (plan) pada `document_json` sesi
 * ------------------------------------------------------------------ */

/** Bentuk rencana yang aman disimpan & dikirim ulang ke frontend. */
export function normalizeStoredPlan(raw, fallbackDocType = null) {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = String(raw.doc_type || fallbackDocType || '');
  const docType = ['docx', 'pptx', 'xlsx'].includes(candidate) ? candidate : null;
  if (!docType) return null;
  const questions = normalizePlanQuestions(raw.questions, docType);
  if (questions.length !== PLAN_TOTAL) return null;
  return {
    doc_type: docType,
    prompt: clampText(String(raw.prompt || '').replace(/\s+/g, ' ').trim(), 4000),
    questions,
    source: raw.source === 'ai' ? 'ai' : 'local',
    created_at: raw.created_at || new Date().toISOString(),
  };
}

/** Baca rencana dari `document_json` sesi (aman untuk sesi lama). */
export function readPlan(documentJson) {
  const raw = documentJson && typeof documentJson === 'object' ? documentJson.plan : null;
  return normalizeStoredPlan(raw);
}

/** Tempelkan rencana ke dokumen sebelum disimpan ke DB. */
export function attachPlan(document, plan) {
  if (!document || typeof document !== 'object') return document;
  return { ...document, plan: plan || null };
}

/* ------------------------------------------------------------------ *
 * Pesan balasan tiap fase
 * ------------------------------------------------------------------ */

/** Fase `choose_format`: AI paham perintah lalu meminta user memilih format. */
export function chooseFormatMessage(prompt, lang = DEFAULT_LANG) {
  const topic = clampText(String(prompt || '').replace(/\s+/g, ' ').trim(), 140);
  if (normalizeLang(lang) === 'en') {
    return [
      `I understand your request${topic ? `: **${topic}**` : ''}. Before drafting, please choose the format that fits best —`,
      'the format determines the layout, formulas, and effects I will prepare for your document.',
      'Once the format is chosen, I will rethink the structure and prepare **6 dynamic questions** specific to that format.',
    ].join('\n\n');
  }
  return [
    `Saya memahami permintaan Anda${topic ? `: **${topic}**` : ''}. Sebelum menyusun, silakan pilih format yang paling sesuai —`,
    'format menentukan tata letak, rumus, dan efek yang akan saya siapkan untuk dokumen Anda.',
    'Setelah format dipilih, saya akan memikirkan ulang strukturnya dan menyiapkan **6 pertanyaan dinamis** khusus untuk format tersebut.',
  ].join('\n\n');
}

/** Phase `questions_ready`: the 6-question plan is ready to be answered. */
export function planReadyMessage(docType, { source = 'local', lang = DEFAULT_LANG } = {}) {
  const label = FORMAT_LABEL[docType] || FORMAT_LABEL.docx;
  if (normalizeLang(lang) === 'en') {
    return [
      `Format **${label}** selected. I have planned the best structure following the HelpurWork template quality standards${source === 'ai' ? ' and your request' : ''}.`,
      `Please answer the **${PLAN_TOTAL} dynamic questions** in the questionnaire panel — all are required so the final document is 100% complete with no red placeholders.`,
      'Once 6/6 are answered, click **Generate Final Document ✨** and the document appears in the Live Preview, ready to edit and export.',
    ].join('\n\n');
  }
  return [
    `Format **${label}** dipilih. Saya sudah merencanakan struktur terbaik mengikuti standar kualitas template HelpurWork${source === 'ai' ? ' dan permintaan Anda' : ''}.`,
    `Silakan jawab **${PLAN_TOTAL} pertanyaan dinamis** pada panel kuesioner — semuanya wajib agar dokumen final 100% lengkap tanpa placeholder merah.`,
    'Setelah 6/6 terjawab, klik **Buat Dokumen Final ✨** dan dokumen langsung muncul di Live Preview, siap diedit dan diekspor.',
  ].join('\n\n');
}

/** Ringkasan singkat rencana untuk log/telemetri. */
export function planSummary(plan) {
  if (!plan) return null;
  return {
    doc_type: plan.doc_type,
    source: plan.source,
    total: plan.questions.length,
    slots: plan.questions.map((question) => question.slot),
  };
}
