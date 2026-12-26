import { hasPlaceholder } from './document.js';
import { QUICK_OPTIONS, normalizeDocType, normalizePhase } from './documentFormats.js';
import { clampText } from './text.js';

/**
 * Jembatan antara state sesi di memori (slot engine) dan kolom JSON di tabel
 * `chat_sessions`.
 *
 * `checklist_json` menyimpan superset dari checklist yang dikirim ke UI:
 * status, nilai slot, pertanyaan, dan hitungan slot yang sudah ditanyakan
 * (`askedCount`) agar mesin slot bisa melanjutkan percakapan setelah reload.
 */

export function serializeSlotState(skill, slots = {}) {
  return skill.slots.map((slot) => {
    const state = slots[slot.key] || {};
    const status = ['pending', 'done', 'manual_red'].includes(state.status) ? state.status : 'pending';
    return {
      id: slot.key,
      label: slot.label,
      status,
      value: typeof state.value === 'string' ? state.value : '',
      question: slot.question,
      required: Boolean(slot.required),
      kind: slot.kind,
      section: slot.section,
      askedCount: Number(state.askedCount) || 0,
    };
  });
}

export function slotsFromChecklist(entries, skill) {
  const list = Array.isArray(entries) ? entries : [];
  const byId = new Map(list.map((item) => [String(item?.id ?? ''), item]));
  const slots = {};
  for (const slot of skill.slots) {
    const hit = byId.get(slot.key) || {};
    slots[slot.key] = {
      status: ['pending', 'done', 'manual_red'].includes(hit.status) ? hit.status : 'pending',
      value: typeof hit.value === 'string' ? hit.value : '',
      question: slot.question,
      askedCount: Number(hit.askedCount) || 0,
      updatedAt: null,
    };
  }
  return slots;
}

/** Checklist bersih untuk respons API (tanpa value/askedCount internal). */
export function publicChecklist(entries) {
  const list = Array.isArray(entries) ? entries : [];
  return list.map((item) => ({
    id: String(item?.id ?? ''),
    label: String(item?.label ?? ''),
    status: ['pending', 'done', 'manual_red'].includes(item?.status) ? item.status : 'pending',
    required: Boolean(item?.required),
    kind: item?.kind || 'text',
    section: item?.section || '',
    preview: item?.status === 'done' && item?.value ? clampText(item.value, 90) : null,
  }));
}

export function messageToApi(row) {
  const at = Date.parse(row.created_at);
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    at: Number.isNaN(at) ? Date.now() : at,
    created_at: row.created_at,
  };
}

/** Subtitle dokumen (nama kegiatan/klien) yang layak dipakai sebagai judul sesi. */
export function documentTopic(document, skill) {
  const subtitle = document?.subtitle;
  if (typeof subtitle !== 'string') return null;
  const clean = subtitle.trim();
  if (!clean || hasPlaceholder(clean)) return null;
  const label = skill?.blueprint?.subtitleLabel;
  if (label && clean.toLowerCase() === String(label).toLowerCase()) return null;
  return clampText(clean, 120);
}

/** Metadata fase & tipe file dari `document_json` (aman untuk sesi lama). */
export function documentPhaseInfo(document) {
  const doc = document && typeof document === 'object' ? document : {};
  const docType = normalizeDocType(doc.doc_type);
  const legacySections = Array.isArray(doc.sections) && doc.sections.length > 0;
  const phase = normalizePhase(doc.phase)
    || (docType ? 'refinement' : (legacySections ? 'complete' : 'discovery'));
  const quickOptions = phase === 'discovery'
    ? (Array.isArray(doc.quick_options) && doc.quick_options.length ? doc.quick_options : QUICK_OPTIONS)
    : [];
  return { phase, docType, quickOptions };
}

/**
 * Bentuk sesi yang dipakai promptBuilder + simulator (mirip objek lama di store).
 * `turn` = jumlah balasan asisten (giliran yang sudah selesai).
 */
export function buildRuntimeSession({ row, skill, messages }) {
  const slots = slotsFromChecklist(row.checklist_json, skill);
  const turns = messages.filter((message) => message.role === 'assistant').length;
  const document = row.document_json && Object.keys(row.document_json).length ? row.document_json : {};
  const { phase, docType, quickOptions } = documentPhaseInfo(document);
  return {
    id: row.id,
    skillId: row.skill_id,
    createdAt: Date.parse(row.created_at) || Date.now(),
    updatedAt: Date.parse(row.updated_at) || Date.now(),
    turn: turns,
    topic: documentTopic(document, skill),
    slots,
    pendingQuestions: skill.slots
      .filter((slot) => slots[slot.key].status === 'pending' && slots[slot.key].askedCount > 0)
      .map((slot) => slot.key),
    messages,
    document,
    phase,
    docType,
    quickOptions,
    manualResolved: [],
    mode: 'simulate',
  };
}

/**
 * Judul sesi otomatis dari topik dokumen. Judul yang sudah diganti user
 * (tidak sama dengan nama template maupun topik lama) tidak ditimpa.
 */
export function nextSessionTitle({ skill, topic, currentTitle, previousTitle }) {
  const candidate = typeof topic === 'string' ? clampText(topic.trim(), 120) : '';
  if (!candidate) return currentTitle;
  const isAuto = !currentTitle
    || currentTitle === skill.name
    || currentTitle === 'New Document'
    || (previousTitle && currentTitle === previousTitle);
  return isAuto ? candidate : currentTitle;
}
