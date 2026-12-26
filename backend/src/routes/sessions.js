import { Router } from 'express';
import { requireAuth } from '../lib/auth.js';
import {
  createSessionRow,
  deleteSessionForUser,
  getSessionForUser,
  listMessages,
  listSessionSummaries,
  updateSessionRow,
} from '../lib/db.js';
import { computeProgress } from '../lib/document.js';
import {
  AGENT_ID,
  buildAgentChecklist,
  emptyAgentDocument,
  getAgentProfile,
  needsWizard,
} from '../lib/documentAgent.js';
import {
  FORMAT_CHOICES,
  FORMAT_LABEL,
  PLAN_TOTAL,
  attachPlan,
  planSummary,
  readPlan,
} from '../lib/formatFlow.js';
import {
  documentPlaceholderLabels,
  normalizeDocumentPayload,
} from '../lib/documentFormats.js';
import { documentPhaseInfo, messageToApi, publicChecklist } from '../lib/sessionState.js';
import { clampText } from '../lib/text.js';
import { log } from '../lib/telemetry.js';

export const sessionsRouter = Router();

const TITLE_MAX = 120;

function toSummary(row) {
  return {
    id: row.id,
    title: row.title,
    skill_id: row.skill_id,
    progress_percent: Number(row.progress_percent) || 0,
    message_count: Number(row.message_count) || 0,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function stripPlan(document) {
  if (!document || typeof document !== 'object' || !document.plan) return document;
  const { plan, ...rest } = document;
  return rest;
}

function toDetail(row) {
  const checklist = publicChecklist(row.checklist_json);
  const rawDocument = row.document_json && Object.keys(row.document_json).length ? row.document_json : null;
  const plan = readPlan(rawDocument);
  const document = stripPlan(rawDocument);
  const { phase, docType, quickOptions } = documentPhaseInfo(document);
  const wizardRequired = needsWizard(document);
  // Alur baru: 6 pertanyaan dinamis bila format sudah dipilih; selain itu 3 kartu format.
  const questionnaire = plan
    ? {
      required: true,
      total: PLAN_TOTAL,
      doc_type: plan.doc_type,
      format_label: FORMAT_LABEL[plan.doc_type] || FORMAT_LABEL.docx,
      source: plan.source,
      questions: plan.questions,
    }
    : { required: false, total: PLAN_TOTAL, questions: [] };
  return {
    id: row.id,
    title: row.title,
    skill_id: row.skill_id,
    progress_percent: Number(row.progress_percent) || 0,
    checklist,
    progress: computeProgress(checklist),
    document,
    phase: plan && wizardRequired ? 'questions_ready' : phase,
    // Saat user baru memilih format (belum ada dokumen), format aktif diambil dari rencana.
    doc_type: docType || (plan && wizardRequired ? plan.doc_type : null),
    quick_options: quickOptions,
    format_choices: !plan && wizardRequired ? FORMAT_CHOICES : [],
    plan: planSummary(plan),
    questionnaire,
    missing_placeholders: document ? documentPlaceholderLabels(document) : [],
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/** GET /api/sessions — daftar dokumen milik user, terbaru di atas. */
sessionsRouter.get('/', requireAuth, async (req, res) => {
  const sessions = (await listSessionSummaries(req.user.id)).map(toSummary);
  return res.json({ sessions, count: sessions.length });
});

/**
 * POST /api/sessions — buat sesi dokumen baru untuk AI Document Agent.
 * Tidak ada lagi template: sesi selalu mulai dari fase discovery yang bersih.
 */
sessionsRouter.post('/', requireAuth, async (req, res) => {
  const body = req.body || {};
  const profile = getAgentProfile();
  const requestedTitle = clampText(String(body.title || '').trim(), TITLE_MAX);

  const document = emptyAgentDocument({ title: requestedTitle || 'Dokumen Baru' });

  const row = await createSessionRow({
    userId: req.user.id,
    skillId: AGENT_ID,
    title: requestedTitle || 'Dokumen Baru',
    checklist: [],
    document,
    progressPercent: 0,
  });

  log('info', `New document session created (${profile.name}) for ${req.user.email}.`);
  return res.status(201).json({ session: { ...toDetail(row), messages: [] } });
});

/** GET /api/sessions/:id — detail lengkap: pesan, checklist, dokumen. */
sessionsRouter.get('/:id', requireAuth, async (req, res) => {
  const row = await getSessionForUser(req.params.id, req.user.id);
  if (!row) {
    return res.status(404).json({ error: 'Session not found or does not belong to your account.' });
  }

  const messages = (await listMessages(row.id)).map(messageToApi);
  return res.json({ session: { ...toDetail(row), message_count: messages.length, messages } });
});

/** PATCH /api/sessions/:id — ganti judul sesi. */
sessionsRouter.patch('/:id', requireAuth, async (req, res) => {
  const row = await getSessionForUser(req.params.id, req.user.id);
  if (!row) {
    return res.status(404).json({ error: 'Session not found or does not belong to your account.' });
  }

  const title = clampText(String(req.body?.title || '').trim(), TITLE_MAX);
  if (!title) {
    return res.status(400).json({ error: 'The document title cannot be empty.' });
  }

  const updated = await updateSessionRow(row.id, { title });
  const messages = await listMessages(row.id);
  return res.json({ session: { ...toSummary(updated), message_count: messages.length } });
});

/**
 * PATCH /api/sessions/:id/document — simpan perubahan manual dari Live Preview.
 * Hanya pemilik sesi; checklist & progress ikut disesuaikan bila placeholder
 * merah sudah diganti manual oleh user.
 */
sessionsRouter.patch('/:id/document', requireAuth, async (req, res) => {
  const row = await getSessionForUser(req.params.id, req.user.id);
  if (!row) {
    return res.status(404).json({ error: 'Session not found or does not belong to your account.' });
  }
  const incoming = req.body?.document;
  if (!incoming || typeof incoming !== 'object') {
    return res.status(400).json({ error: 'The `document` field must be an object.' });
  }

  const prevDoc = row.document_json || {};
  const { phase: prevPhase, docType: prevType } = documentPhaseInfo(prevDoc);
  const profile = getAgentProfile();
  const plan = readPlan(prevDoc);
  const document = normalizeDocumentPayload(incoming, {
    docType: prevType,
    phase: prevPhase,
    accent: profile.accent,
  });

  // Checklist dinamis diturunkan dari struktur dokumen (tanpa slot template).
  const checklist = buildAgentChecklist(document);
  const labels = documentPlaceholderLabels(document);
  const pendingLeft = checklist.filter((item) => item.status === 'pending');
  if (document.doc_type && ['drafting', 'refinement'].includes(document.phase) && !labels.length && !pendingLeft.length) {
    document.phase = 'complete';
  } else if (document.doc_type && document.phase === 'complete' && labels.length) {
    document.phase = 'refinement';
  }

  const progress = computeProgress(checklist);
  const updated = await updateSessionRow(row.id, {
    // Rencana 6 pertanyaan tetap disimpan selama dokumen belum final.
    documentJson: attachPlan(document, labels.length ? plan : null),
    checklistJson: checklist,
    progressPercent: progress.percent,
  });
  const messages = await listMessages(row.id);

  return res.json({
    ok: true,
    session: { ...toDetail(updated), message_count: messages.length, messages: messages.map(messageToApi) },
    checklist: publicChecklist(checklist),
    progress,
    document,
    phase: document.phase,
    doc_type: document.doc_type,
    missing_placeholders: labels,
    saved_at: new Date().toISOString(),
  });
});

/** DELETE /api/sessions/:id — hapus sesi beserta seluruh pesannya (ON DELETE CASCADE). */
sessionsRouter.delete('/:id', requireAuth, async (req, res) => {
  const deleted = await deleteSessionForUser(req.params.id, req.user.id);
  if (!deleted) {
    return res.status(404).json({ error: 'Session not found or does not belong to your account.' });
  }
  return res.json({ ok: true, id: req.params.id });
});
