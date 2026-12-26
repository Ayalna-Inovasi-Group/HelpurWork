import { buildAgentDraft } from './agentDrafts.js';
import { emptyAgentDocument, getAgentProfile } from './documentAgent.js';
import {
  DOC_TYPE_LABEL,
  QUICK_OPTIONS,
  applySlotValues,
  detectDocTypeChoice,
  detectDocTypeHint,
  documentPlaceholderLabels,
  labelsMatch,
  normalizeDocType,
  normalizeDocumentPayload,
} from './documentFormats.js';
import { splitLines } from './text.js';

/**
 * Mesin simulasi slot-filling (LEGACY — tidak dipakai route mana pun).
 *
 * Sejak rilis 0.1.15, mode live DILARANG jatuh ke modul ini: kegagalan AI
 * dilaporkan jujur (502/504) dan tidak pernah diganti draf dummy. Mode
 * "simulasi" resmi hanya aktif saat `AI_API_KEY` kosong, memakai
 * `finalDocument.js`, dan responsnya ditandai `is_simulated: true`.
 *
 * Tidak lagi membaca `skills.md`: agen menyusun kerangka dokumen generik
 * sesuai format (docx/pptx/xlsx) dari topik permintaan user, menandai data
 * yang belum ada sebagai [ISI_MANUAL: Label], lalu mengisi placeholder dari
 * jawaban user pada fase refinement.
 */

const SKIP_RE = /^\s*(skip|lewati|lewat|belum ada|belum tahu|belum|nanti|nanti saja|isi nanti|isi nanti saja|tidak ada|tdk ada|gak ada|ga ada|nggak ada|ngga ada|kosong|tanpa|none|n\/a|[-—–.]+)\s*[.!]*\s*$/i;

const REQUEST_RE = /\b(buatkan|buat|bikin|bikinkan|bikinin|tolong|siapkan|susun|susunkan|generate|saya butuh|aku butuh|saya ingin|aku ingin|proposal|penawaran|deck|presentasi|surat|dokumen|slide|paparan|laporan|rab|spreadsheet)\b/i;

const DISCOVERY_REASON = {
  docx: 'paling cocok untuk dokumen naratif seperti proposal, surat, kontrak, atau laporan.',
  pptx: 'paling cocok untuk presentasi, pitching, atau pemaparan slide.',
  xlsx: 'paling cocok untuk data tabel, rekap, dan perhitungan angka.',
};

function smartTitle(text) {
  const cleaned = String(text || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return null;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/** Ambil topik dari kalimat permintaan pertama (bukan jawaban data berlabel). */
export function extractTopic(message) {
  const text = String(message || '').trim();
  if (!text) return null;
  if (/\n/.test(text)) return null;
  if (/^[^:]{2,40}:\s*\S/.test(text)) return null;
  if (!REQUEST_RE.test(text)) return null;

  const quoted = text.match(/["“”'‘’](.{3,80})["“”'‘’]/);
  if (quoted) return smartTitle(quoted[1]);

  const explicit = text.match(/\b(?:untuk|bagi|tentang|mengenai)\s+([^,.\n]{3,80})/i);
  if (explicit) {
    const candidate = explicit[1].trim().replace(/^(kegiatan|acara|event|proyek|klien|perusahaan)\s+/i, '');
    if (
      candidate
      && candidate.length <= 60
      && candidate.split(/\s+/).length <= 8
      && !/^(saya|kami|diri|template|contoh|kegiatan|acara)$/i.test(candidate)
    ) {
      return smartTitle(candidate);
    }
  }

  let rest = text.replace(/^(tolong|mohon|bantu|bikinin|bikinkan|buatkan|buat|bikin|susun|susunkan|siapkan|generate|saya butuh|saya ingin|aku butuh|aku ingin)\s+/i, '').trim();
  rest = rest.replace(/\b(dong|ya|yah|nya|saja|ini|itu|baru|saya|aku|kami)\b[\s.!?]*$/i, '').trim();
  rest = rest.replace(/^(?:yang|untuk|berupa|sebuah|suatu)\s+/i, '').trim();
  if (rest.length >= 6 && rest.split(/\s+/).length >= 2) return smartTitle(rest);
  return null;
}

function discoveryReply({ hint, topic }) {
  const label = DOC_TYPE_LABEL[hint] || DOC_TYPE_LABEL.docx;
  return [
    `Saya siap membantu menyusun dokumen${topic ? ` tentang **${topic}**` : ''} dari nol. Sebelum membuat draf, saya perlu memahami kebutuhan Anda dulu.`,
    `Rekomendasi format: **${label}** — ${DISCOVERY_REASON[hint] || DISCOVERY_REASON.docx}`,
    [
      'Boleh dijawab dulu 3 hal singkat ini?',
      '1. Format file: Word (.docx), PowerPoint (.pptx), atau Excel (.xlsx)? (bisa langsung klik tombol pilihan di bawah)',
      '2. Siapa target pembaca atau penerima dokumen ini?',
      '3. Gaya yang diinginkan: formal, modern ringkas, atau detail teknis?',
    ].join('\n'),
  ].join('\n\n');
}

function composeDraftReply({ docType, missing }) {
  const typeLabel = DOC_TYPE_LABEL[docType] || DOC_TYPE_LABEL.docx;
  const ask = missing.slice(0, 3);
  const parts = [
    `Draf awal dalam format **${typeLabel}** sudah saya susun di Live Preview. Data yang belum tersedia saya tandai merah sebagai [ISI_MANUAL: ...] supaya tidak ada angka, nama, atau tanggal yang dikarang.`,
  ];
  if (missing.length) {
    parts.push(
      `Masih ada ${missing.length} bagian berwarna merah. Boleh lengkapi ${ask.length} hal berikut?\n\n${ask.map((label, i) => `${i + 1}. ${label}`).join('\n')}\n\nBalas dengan format "Label: nilai" (boleh beberapa baris), atau tulis "skip" untuk diisi manual nanti.`,
    );
  } else {
    parts.push('Semua bagian sudah terisi. Silakan periksa Live Preview (bisa diedit langsung), lalu klik tombol Export di toolbar kanan.');
  }
  return parts.join('\n\n');
}

function numberedItems(lines) {
  const items = [];
  let current = null;
  for (const line of lines) {
    const match = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
    if (match) {
      if (current) items.push(current);
      current = match[2];
    } else if (current) {
      current = `${current}\n${line}`;
    }
  }
  if (current) items.push(current);
  return items.filter(Boolean);
}

function parseLabeledUpdates(text) {
  const updates = [];
  for (const line of splitLines(text)) {
    const match = line.match(/^([^:]{2,48}?)\s*[:=]\s*(.+)$/);
    if (!match) continue;
    updates.push({ label: match[1].trim(), value: match[2].trim() });
  }
  return updates;
}

/** Cocokkan label jawaban user dengan label placeholder yang masih tersisa. */
function alignUpdates(updates, missing) {
  return updates.map((update) => {
    const needle = String(update.label || '').toLowerCase();
    const hit = missing.find((label) => labelsMatch(label, update.label))
      || missing.find((label) => String(label).toLowerCase().includes(needle) || needle.includes(String(label).toLowerCase()));
    return { label: hit || update.label, value: update.value };
  });
}

/** Teks bebas (tanpa "Label: nilai") dipetakan ke placeholder yang masih kosong. */
function plainUpdates(text, missing) {
  if (!missing.length) return [];
  const lines = splitLines(text);
  const items = numberedItems(lines);
  if (items.length > 1) {
    return items.slice(0, missing.length).map((value, index) => ({ label: missing[index], value }));
  }
  if (lines.length > 1) {
    return lines.slice(0, missing.length).map((value, index) => ({ label: missing[index], value }));
  }
  return [{ label: missing[0], value: lines[0] || text }];
}

function composeRefinementReply({ docType, missingAfter, filledCount, skipped, noChange }) {
  const parts = [];
  if (filledCount > 0) parts.push(`Draf sudah diperbarui — ${filledCount} placeholder terisi.`);
  if (skipped) parts.push('Baik, placeholder yang dilewati saya biarkan merah untuk diisi manual nanti.');
  if (noChange && !skipped) {
    parts.push('Saya belum menemukan data baru yang bisa dimasukkan tanpa mengarang.');
  }

  if (missingAfter.length) {
    const ask = missingAfter.slice(0, 3);
    parts.push(
      `Masih ada ${missingAfter.length} bagian berwarna merah. Boleh lengkapi ${ask.length} hal berikut?\n\n${ask.map((label, i) => `${i + 1}. ${label}`).join('\n')}\n\nBalas dengan format "Label: nilai" (boleh beberapa baris), atau tulis "skip".`,
    );
  } else {
    parts.push(`Semua bagian sudah terisi. Silakan periksa Live Preview (bisa diedit langsung), lalu klik Export .${docType} di toolbar kanan.`);
  }
  return parts.join('\n\n');
}

/**
 * Jalankan satu giliran mesin simulasi (fallback tanpa LLM).
 * @returns {{replyMessage: string, topic: string|null, document: object, phase: string, docType: string|null, quickOptions: string[], missingPlaceholders: string[]}}
 */
export function runAgentSimulator({ session = {}, message = '', isStarter = false } = {}) {
  const profile = getAgentProfile();
  const text = String(message || '').trim();
  const phaseBefore = session.phase || 'discovery';
  const docTypeBefore = normalizeDocType(session.docType) || normalizeDocType(session.document?.doc_type);
  const prevDoc = session.document && typeof session.document === 'object' && session.document.doc_type
    ? session.document
    : null;
  const choice = detectDocTypeChoice(text);
  const topic = session.topic || (isStarter ? null : extractTopic(text));

  /* --- DISCOVERY: user belum memilih format → tanya dulu, jangan buat draf --- */
  if (phaseBefore === 'discovery' && !choice) {
    const hint = detectDocTypeHint(`${text}\n${topic || ''}`, 'docx');
    return {
      replyMessage: discoveryReply({ hint, topic }),
      topic,
      document: emptyAgentDocument({ title: topic || 'Dokumen Baru', topic }),
      phase: 'discovery',
      docType: null,
      quickOptions: QUICK_OPTIONS,
      missingPlaceholders: [],
    };
  }

  const docType = normalizeDocType(choice) || docTypeBefore || detectDocTypeHint(`${text} ${topic || ''}`, 'docx');
  const switchingFormat = Boolean(prevDoc && prevDoc.doc_type && prevDoc.doc_type !== docType);
  const firstDraft = !prevDoc || switchingFormat || phaseBefore === 'discovery';

  /* --- DRAFTING: susun kerangka baru dari nol sesuai format --- */
  if (firstDraft) {
    const draftTitle = topic || prevDoc?.title || null;
    const draftTopic = topic || prevDoc?.subtitle || null;
    const draft = buildAgentDraft({ docType, title: draftTitle, topic: draftTopic });
    const document = normalizeDocumentPayload(draft, { docType, phase: 'drafting', accent: profile.accent });
    const missing = documentPlaceholderLabels(document);
    document.phase = missing.length ? 'drafting' : 'complete';
    return {
      replyMessage: composeDraftReply({ docType, missing }),
      topic: topic || document.subtitle || null,
      document,
      phase: document.phase,
      docType,
      quickOptions: [],
      missingPlaceholders: missing,
    };
  }

  /* --- REFINEMENT: isi placeholder dari jawaban user --- */
  const missingBefore = documentPlaceholderLabels(prevDoc);
  const isSkip = SKIP_RE.test(text);
  const labeled = isSkip ? [] : parseLabeledUpdates(text);
  const updates = isSkip
    ? []
    : (labeled.length ? alignUpdates(labeled, missingBefore) : plainUpdates(text, missingBefore));

  const baseDoc = updates.length ? applySlotValues(prevDoc, updates) : JSON.parse(JSON.stringify(prevDoc));
  const document = normalizeDocumentPayload({ ...baseDoc, doc_type: docType }, {
    docType,
    phase: 'refinement',
    accent: profile.accent,
  });

  const missingAfter = documentPlaceholderLabels(document);
  const filledCount = Math.max(0, missingBefore.length - missingAfter.length);
  document.phase = missingAfter.length ? 'refinement' : 'complete';

  return {
    replyMessage: composeRefinementReply({
      docType,
      missingAfter,
      filledCount,
      skipped: isSkip && missingBefore.length > 0,
      noChange: filledCount === 0,
    }),
    topic: topic || document.subtitle || null,
    document,
    phase: document.phase,
    docType,
    quickOptions: [],
    missingPlaceholders: missingAfter,
  };
}

export const runSimulator = runAgentSimulator;
