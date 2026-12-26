import { clampText } from './text.js';
import { computeProgress } from './document.js';
import { discoveryDocument, documentPlaceholderLabels, htmlToText } from './documentFormats.js';

/**
 * Profil AI Document Agent global — pengganti `skillsLoader.js`.
 *
 * Tidak ada lagi template/slot statis: agen merancang dokumen dari nol.
 * Profil ini menjaga kontrak objek yang dipakai bersama route chat, sessions,
 * promptBuilder, dan simulator (id, name, accent, defaultOutput, slots kosong).
 */

export const AGENT_ID = 'document-agent';
export const AGENT_NAME = 'AI Document Agent';

export const documentAgentProfile = {
  id: AGENT_ID,
  name: AGENT_NAME,
  category: 'Word · PowerPoint · Excel',
  defaultOutput: 'docx',
  paper: 'A4',
  accent: '#063737',
  description:
    'An AI agent that designs Word documents (DOCX), PowerPoint presentations (PPTX), and Excel spreadsheets (XLSX) from scratch based on your request.',
  keywords: [],
  starterPrompt: '',
  slots: [],
  guardrails: [
    'Only creates DOCX, PPTX, and XLSX documents.',
    'Declines coding, terminal commands, hacking, and off-topic chat.',
    'Valid requests go through a 3-stage flow: choose a format (Word/PowerPoint/Excel) → answer 6 dynamic questions → the final document is generated.',
    'Final documents are always 100% complete — no red placeholders or empty sections.',
  ],
  blueprint: { title: 'Document', subtitleLabel: null, sections: [] },
  raw: '',
  file: null,
};

export function getAgentProfile() {
  return documentAgentProfile;
}

/** Dokumen ringan fase discovery (belum ada draf). */
export function emptyAgentDocument({ title = null, topic = null } = {}) {
  return discoveryDocument({
    skill: documentAgentProfile,
    title: title || 'New Document',
    topic: topic || null,
  });
}

/** Dokumen bertipe (docx/pptx/xlsx) yang benar-benar berisi. */
export function hasTypedDocument(document) {
  if (!document || typeof document !== 'object') return false;
  if (document.doc_type === 'docx' && document.docx?.html) return true;
  if (document.doc_type === 'pptx' && Array.isArray(document.pptx?.slides) && document.pptx.slides.length > 0) return true;
  if (document.doc_type === 'xlsx' && Array.isArray(document.xlsx?.sheets) && document.xlsx.sheets.length > 0) return true;
  return false;
}

/** Dokumen final = bertipe, terisi, dan bebas placeholder merah. */
export function isFinalDocument(document) {
  if (!hasTypedDocument(document)) return false;
  return documentPlaceholderLabels(document).length === 0;
}

/** Alur 3 tahap (pilih format → 6 pertanyaan dinamis → final) diperlukan selama dokumen final belum ada. */
export function needsWizard(document) {
  return !isFinalDocument(document);
}

function cleanLabel(value, fallback = 'Section') {
  const text = clampText(String(value || '').replace(/\s+/g, ' ').trim(), 90);
  const stripped = text.replace(/^\d{1,2}\s*[·.\-:)]\s*/, '').trim();
  return stripped || text || fallback;
}

const HAS_PLACEHOLDER_RE = /\[ISI_MANUAL:[^\]]*\]/;

/**
 * Checklist dinamis diturunkan dari struktur dokumen (tanpa slot template):
 * - docx  → tiap <h2> sebagai satu bagian;
 * - pptx  → tiap slide;
 * - xlsx  → tiap sheet.
 * Status `pending` berarti masih ada placeholder merah di bagian tersebut.
 */
export function buildAgentChecklist(document) {
  if (!document || typeof document !== 'object' || !document.doc_type) return [];
  const items = [];

  if (document.doc_type === 'docx') {
    const html = String(document.docx?.html || '');
    // Bab resmi Indonesia memakai <p><strong>I. PENDAHULUAN</strong></p> (bukan <h2>),
    // jadi dukung keduanya agar checklist menampilkan bagian yang sebenarnya.
    const headingRe = /<(h2|h3)[^>]*>([\s\S]*?)<\/\1>|<p[^>]*>\s*<strong>([IVX]{1,4}\.\s*[^<]{2,80})<\/strong>\s*<\/p>/gi;
    const headings = [];
    let match;
    while ((match = headingRe.exec(html)) !== null) {
      const raw = match[2] ?? match[3] ?? '';
      headings.push({
        label: cleanLabel(htmlToText(raw), `Section ${headings.length + 1}`),
        start: match.index,
        end: match.index + match[0].length,
      });
    }
    if (!headings.length) {
      items.push({
        id: 'doc',
        label: cleanLabel(htmlToText(document.title), 'Document'),
        status: HAS_PLACEHOLDER_RE.test(html) ? 'pending' : 'done',
      });
    } else {
      headings.forEach((heading, index) => {
        const segment = html.slice(heading.start, headings[index + 1]?.start ?? html.length);
        items.push({
          id: `sec-${index + 1}`,
          label: heading.label,
          status: HAS_PLACEHOLDER_RE.test(segment) ? 'pending' : 'done',
        });
      });
    }
  } else if (document.doc_type === 'pptx') {
    (document.pptx?.slides || []).forEach((slide, index) => {
      const text = `${slide?.title || ''} ${slide?.content || ''}`;
      items.push({
        id: slide?.id || `slide-${index + 1}`,
        label: cleanLabel(htmlToText(slide?.title), `Slide ${index + 1}`),
        status: HAS_PLACEHOLDER_RE.test(text) ? 'pending' : 'done',
      });
    });
  } else if (document.doc_type === 'xlsx') {
    (document.xlsx?.sheets || []).forEach((sheet, index) => {
      const text = (sheet?.rows || [])
        .map((row) => (Array.isArray(row) ? row.map((cell) => cell?.value ?? '').join(' ') : ''))
        .join(' ');
      items.push({
        id: sheet?.id || `sheet-${index + 1}`,
        label: cleanLabel(sheet?.name, `Sheet ${index + 1}`),
        status: HAS_PLACEHOLDER_RE.test(text) ? 'pending' : 'done',
      });
    });
  }

  return items.map((item) => ({
    ...item,
    required: false,
    kind: 'section',
    section: '',
  }));
}

/** Checklist + progress siap kirim ke API. */
export function agentProgress(document) {
  const checklist = buildAgentChecklist(document);
  return { checklist, progress: computeProgress(checklist) };
}

/** Label ringkas dokumen untuk judul sesi. */
export function agentDocumentTitle(document, fallback = 'New Document') {
  const title = typeof document?.title === 'string' ? document.title.trim() : '';
  return title ? clampText(title, 120) : fallback;
}
