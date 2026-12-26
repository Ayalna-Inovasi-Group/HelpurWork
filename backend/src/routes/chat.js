import { Router } from 'express';
import { config } from '../config.js';
import { requireAuth } from '../lib/auth.js';
import {
  addAiUsage,
  addGuardrailLog,
  addMessage,
  createWarning,
  deleteLastAssistantMessage,
  deleteMessage,
  getSessionForUser,
  listMessages,
  updateSessionRow,
} from '../lib/db.js';
import { computeProgress, hasPlaceholder } from '../lib/document.js';
import { buildAgentChecklist, getAgentProfile, needsWizard, isFinalDocument } from '../lib/documentAgent.js';
import {
  discoveryDocument,
  documentPlaceholderLabels,
  normalizeDocType,
  normalizeDocumentPayload,
  normalizePhase,
} from '../lib/documentFormats.js';
import {
  buildFinalDocument,
  cleanFinalCandidate,
  reviseFinalDocument,
} from '../lib/finalDocument.js';
import {
  FORMAT_CHOICES,
  FORMAT_LABEL,
  PLAN_TOTAL,
  attachPlan,
  buildLocalQuestionPlan,
  chooseFormatMessage,
  legacyAnswersFromPlan,
  normalizePlanQuestions,
  planReadyMessage,
  planSummary,
  readPlan,
  summarizePlanAnswers,
  validatePlanAnswers,
} from '../lib/formatFlow.js';
import {
  buildRuntimeSession,
  documentTopic,
  messageToApi,
  nextSessionTitle,
  publicChecklist,
} from '../lib/sessionState.js';
import { finalReplyMessage } from '../lib/finalReply.js';
import { AiProviderError, chatComplete, describeAiError, extractJson, isLive, providerInfo } from '../lib/aiProvider.js';
import { generateFinalWithAi, reviseWithAi } from '../lib/finalGenerator.js';
import { JSON_REPAIR_INSTRUCTION } from '../ai/documentAgentPrompt.js';
import { buildGuardrailMessages, buildMessages } from '../lib/promptBuilder.js';
import {
  autoWarningFor,
  prefilterUserMessage,
  refusalFor,
  softOffTopic,
  violationFromGuardrail,
} from '../lib/guardrails.js';
import { clampText, estimateTokens } from '../lib/text.js';
import { log, recordAi, recordAiFailure, recordDocument } from '../lib/telemetry.js';
import { DEFAULT_LANG, chatCopy, langFromRequest } from '../lib/lang.js';

export const chatRouter = Router();

const STARTER_TEXT = {
  id: 'Saya ingin membuat dokumen baru.',
  en: 'I want to create a new document.',
};

const starterTextFor = (lang) => STARTER_TEXT[lang] || STARTER_TEXT[DEFAULT_LANG];

/** Checklist dinamis dari dokumen; fallback ke checklist lama (sesi sebelum refactor). */
function checklistFor(document, row) {
  const derived = buildAgentChecklist(document);
  if (derived.length) return { checklist: derived, progress: computeProgress(derived) };
  const stored = publicChecklist(Array.isArray(row?.checklist_json) ? row.checklist_json : []);
  return { checklist: stored, progress: computeProgress(stored) };
}

/** Payload kuesioner dinamis (6 pertanyaan) yang dikirim ke frontend. */
function planQuestionnaire(plan) {
  if (!plan || !Array.isArray(plan.questions) || !plan.questions.length) {
    return { required: false, total: PLAN_TOTAL, questions: [] };
  }
  return {
    required: true,
    total: PLAN_TOTAL,
    doc_type: plan.doc_type,
    format_label: FORMAT_LABEL[plan.doc_type] || FORMAT_LABEL.docx,
    source: plan.source,
    questions: plan.questions,
  };
}

/** Nilai `document_json` bersih untuk fase pemilihan format / perencanaan. */
function stagedDocument({ existing = null, topic = null, title = 'Dokumen Baru' } = {}) {
  const base = existing
    ? { ...existing, docx: null, pptx: null, xlsx: null, sections: [] }
    : discoveryDocument({ skill: getAgentProfile(), topic, title });
  base.phase = 'discovery';
  base.doc_type = null;
  base.quick_options = [];
  return base;
}

/**
 * Catat pelanggaran guardrail ke `guardrail_logs` + kirim peringatan otomatis
 * ke `user_warnings`, lalu kembalikan pesan penolakan & objek auto_warning.
 */
async function recordViolation({ req, sessionId, violationType, userPrompt, refusalMessage, layer, lang = DEFAULT_LANG }) {
  const safePrompt = clampText(String(userPrompt || ''), 2000);
  const refusal = refusalMessage || refusalFor(violationType, lang);
  try {
    await addGuardrailLog({
      userId: req.user.id,
      sessionId,
      violationType,
      userPrompt: safePrompt,
      aiRefusalMessage: refusal,
      layer,
    });
  } catch (err) {
    log('warn', `Gagal mencatat guardrail_logs: ${err.message}`);
  }

  let autoWarning = null;
  try {
    const created = await createWarning({
      userId: req.user.id,
      adminId: null,
      message: autoWarningFor(violationType, lang),
    });
    autoWarning = {
      id: created.id,
      user_id: created.user_id,
      message: created.message,
      violation_type: violationType,
      is_read: false,
      created_at: created.created_at,
    };
  } catch (err) {
    log('warn', `Gagal membuat peringatan otomatis: ${err.message}`);
  }

  log('warn', `Guardrail (${layer}) menolak permintaan ${req.user.email}: ${violationType}.`);
  return { refusal, autoWarning };
}

/** Respons standar saat guardrail memblokir permintaan (tanpa mengubah dokumen). */
async function blockedResponse({ req, res, runtime, row, sessionId, violationType, layer, refusalMessage, lang = DEFAULT_LANG }) {
  const { refusal, autoWarning } = await recordViolation({
    req,
    sessionId,
    violationType,
    userPrompt: runtime.lastUserText || '',
    refusalMessage,
    layer,
    lang,
  });
  const replyMessage = refusalMessage || refusal;
  await addMessage(sessionId, 'assistant', replyMessage);

  const existing = runtime.document && Object.keys(runtime.document).length ? runtime.document : null;
  const { checklist, progress } = checklistFor(existing, row);
  const messages = (await listMessages(sessionId)).map(messageToApi);

  return res.json({
    is_simulated: !isLive(),
    sessionId,
    session_id: sessionId,
    title: row.title,
    reply: replyMessage,
    phase: runtime.phase,
    doc_type: runtime.docType,
    quick_options: [],
    missing_placeholders: existing ? documentPlaceholderLabels(existing) : [],
    questionnaire: planQuestionnaire(readPlan(row.document_json)),
    format_choices: [],
    plan: planSummary(readPlan(row.document_json)),
    checklist,
    progress,
    document: existing,
    messages,
    guardrail_status: violationType === 'out_of_topic' ? 'blocked_oot' : 'blocked_unsafe',
    auto_warning: autoWarning,
    meta: {
      mode: layer === 'llm' ? 'live' : providerInfo().mode,
      guardrail: true,
      violation_type: violationType,
      layer,
      provider: providerInfo(),
    },
  });
}

/** Lapis 2 guardrail (live): klasifikasi semantik sebelum wizard ditampilkan. */
async function runGuardrailTurn({ userText }) {
  const completion = await chatComplete({
    messages: buildGuardrailMessages({ message: userText }),
    temperature: 0,
    json: true,
  });
  const parsed = extractJson(completion.content);
  const status = String(parsed?.guardrail_status || 'allowed').toLowerCase().trim();
  const meta = {
    mode: 'live',
    simulated: false,
    model: completion.model,
    latencyMs: completion.latencyMs,
    tokens: completion.tokens,
    promptTokens: completion.promptTokens || 0,
    completionTokens: completion.completionTokens || 0,
    attempts: completion.attempts,
    fallbackModel: completion.fallbackModel,
  };
  if (status === 'blocked_oot' || status === 'blocked_unsafe') {
    const violationType = violationFromGuardrail(status, userText) || 'out_of_topic';
    return { blocked: true, violationType, meta };
  }
  return { blocked: false, meta };
}


/**
 * Satu giliran mode live untuk REVISI dokumen final yang sudah ada.
 *
 * ANTI SILENT FALLBACK: tidak ada lagi `runLocalRevision` di mode live. Bila
 * balasan AI rusak/terpotong/tidak lolos validator, percobaan diulang 1× dengan
 * instruksi perbaikan JSON; bila tetap gagal, error terstruktur dilempar agar
 * route membalas 502/504 (dokumen lama tetap utuh, tidak diganti data dummy).
 */
async function runLiveTurn({ session, userText, history, onFailure, lang = DEFAULT_LANG }) {
  const previous = session.document && Object.keys(session.document).length ? session.document : null;
  const previousType = normalizeDocType(previous?.doc_type)
    || normalizeDocType(session.docType)
    || 'docx';

  const result = await reviseWithAi({
    messagesFor: (attempt) => buildMessages({
      session,
      history,
      message: attempt === 1 ? userText : `${userText}\n\n${JSON_REPAIR_INSTRUCTION}`,
      lang,
    }),
    docType: previousType,
    previous,
    accent: getAgentProfile().accent,
    onFailure,
  });

  if (result.blocked) {
    const violationType = violationFromGuardrail(result.violationType, userText) || 'out_of_topic';
    return {
      blocked: true,
      violationType,
      replyMessage: clampText(result.reply || refusalFor(violationType, lang), 1200),
    };
  }

  if (!result.ok) {
    const err = new AiProviderError(
      `Gagal memproses revisi lewat AI (${result.failures.map((item) => item.code).join(', ')})`,
      {
        code: result.failures[0]?.code || 'provider_error',
        detail: result.failures.map((item) => item.message).join(' | ').slice(0, 400),
      },
    );
    err.status = result.status;
    err.failures = result.failures;
    throw err;
  }

  const document = result.document;
  const missing = documentPlaceholderLabels(document);
  const phase = missing.length ? 'refinement' : 'complete';
  document.phase = phase;
  document.doc_type = previousType;

  return {
    blocked: false,
    completion: result.completion,
    result: {
      replyMessage: result.replyMessage || chatCopy(lang).revisionDefault,
      document,
      topic: session.topic || null,
      phase,
      docType: previousType,
      quickOptions: [],
      missingPlaceholders: missing,
    },
  };
}

const REVISION_HINTS = {
  en: [
    'I could not find a change I can apply automatically from that message.',
    'Examples of revisions that can be processed directly: "double the budget", "add a conclusion slide", "add a risk chapter", or "change the title to ...".',
    'You can also edit any text directly in the Live Preview like Microsoft Office, then click Export.',
  ].join('\n\n'),
  id: [
    'Saya belum menemukan perubahan yang bisa saya terapkan otomatis dari pesan itu.',
    'Contoh revisi yang bisa diproses langsung: "gandakan anggaran", "tambahkan slide kesimpulan", "tambahkan bab risiko", atau "ubah judulnya menjadi ...".',
    'Anda juga bisa menyunting teks langsung di Live Preview seperti di Microsoft Office, lalu klik Ekspor.',
  ].join('\n\n'),
};

const revisionHintFor = (lang) => REVISION_HINTS[lang] || REVISION_HINTS[DEFAULT_LANG];

/**
 * Revisi dokumen final TANPA LLM — HANYA untuk mode simulasi eksplisit
 * (`AI_API_KEY` kosong). Mode live tidak pernah memakai fungsi ini.
 */
function runLocalRevision({ session, userText, lang = DEFAULT_LANG }) {
  const REVISION_HINT = revisionHintFor(lang);
  const previous = session.document && Object.keys(session.document).length ? session.document : null;
  if (!previous) {
    return { replyMessage: REVISION_HINT, document: null, phase: 'discovery', docType: null };
  }
  const revised = reviseFinalDocument({ document: previous, message: userText });
  if (!revised) {
    return { replyMessage: REVISION_HINT, document: previous, phase: previous.phase || 'complete', docType: previous.doc_type };
  }
  const normalized = normalizeDocumentPayload(
    { ...revised.document, phase: 'complete' },
    { docType: previous.doc_type, phase: 'complete', accent: getAgentProfile().accent, title: previous.title },
  );
  const safe = cleanFinalCandidate(normalized, { fallback: previous });
  safe.phase = 'complete';
  return {
    replyMessage: `${revised.summary}\n\n${chatCopy(lang).revisionUpdated}`,
    document: safe,
    phase: 'complete',
    docType: safe.doc_type,
  };
}


/**
 * POST /api/chat — satu giliran AI Document Agent.
 *
 * Alur baru:
 *  - Guardrails berjalan lebih dulu (pre-filter + klasifier LLM pada mode live).
 *  - Bila permintaan VALID dan dokumen final belum ada → sistem TIDAK membuat
 *    draf setengah jadi, melainkan mengembalikan `questionnaire.required = true`
 *    agar frontend menampilkan 3 kartu pilihan format (word/ppt/excel) lalu 6
 *    pertanyaan dinamis dari rencana AI.
 *  - Setelah dokumen final ada, pesan user diperlakukan sebagai revisi lanjutan
 *    (live: LLM; simulasi: mesin revisi lokal) dengan jaminan nol placeholder.
 */
chatRouter.post('/', requireAuth, async (req, res) => {
  const started = Date.now();
  let insertedUserMessageId = null;
  let sessionId = null;
  let assistantReplied = false;

  try {
    const body = req.body || {};
    const lang = langFromRequest(req, body);
    sessionId = String(body.session_id || body.sessionId || '').trim();
    if (!sessionId) {
      return res.status(400).json({ error: 'session_id wajib dikirim. Buat sesi lewat POST /api/sessions lebih dulu.' });
    }

    const row = await getSessionForUser(sessionId, req.user.id);
    if (!row) {
      return res.status(404).json({ error: 'Session not found or does not belong to your account.' });
    }

    const profile = getAgentProfile();
    const message = clampText(body.message || '', config.limits.messageChars);
    const isStarter = Boolean(body.starter);
    const isRetry = Boolean(body.retry);
    if (!message && !isStarter && !isRetry) {
      return res.status(400).json({ error: 'The message cannot be empty.' });
    }
    if (isRetry && !isLive()) {
      return res.status(409).json({ error: 'Live AI mode is not active (AI_API_KEY is empty or AI_MODE=simulate).' });
    }

    let rows = await listMessages(sessionId);
    let userText;

    if (isRetry) {
      if (rows.at(-1)?.role === 'assistant') {
        await deleteLastAssistantMessage(sessionId);
        rows = rows.slice(0, -1);
      }
      const lastUser = [...rows].reverse().find((item) => item.role === 'user');
      if (lastUser) {
        userText = lastUser.content;
      } else {
        userText = starterTextFor(lang);
        const inserted = await addMessage(sessionId, 'user', userText);
        insertedUserMessageId = inserted.id;
        rows = [...rows, inserted];
      }
    } else {
      userText = message || starterTextFor(lang);
      const inserted = await addMessage(sessionId, 'user', userText);
      insertedUserMessageId = inserted.id;
      rows = [...rows, inserted];
    }

    const runtime = buildRuntimeSession({ row, skill: profile, messages: rows });
    runtime.lastUserText = userText;
    const history = rows.slice(0, -1);

    // Sinkronisasi dua arah: dokumen terbaru dari Live Editor (termasuk hasil edit manual).
    const incomingRaw = body.document && typeof body.document === 'object' ? body.document : null;
    if (incomingRaw) {
      const incoming = normalizeDocumentPayload(incomingRaw, {
        docType: runtime.docType,
        phase: runtime.phase,
        accent: profile.accent,
      });
      runtime.document = incoming;
      runtime.phase = incoming.phase;
      runtime.docType = incoming.doc_type || runtime.docType;
    }

    /* ---------- LAPIS 1: PRE-FILTER (cepat & hemat token) ---------- */
    const prefilter = prefilterUserMessage(userText);
    let violationType = prefilter.blocked ? prefilter.violation_type : null;
    let violationLayer = 'prefilter';
    const refusalFromAi = null;
    let guardMeta = null;

    const userTurns = rows.filter((item) => item.role === 'user').length;
    const hasDraft = Boolean(runtime.docType || runtime.document?.doc_type);
    const isFirstTurn = !hasDraft && userTurns <= 1;
    if (!violationType && isFirstTurn && softOffTopic(userText)) {
      violationType = 'out_of_topic';
    }

    const wizardNeeded = needsWizard(runtime.document);

    // Lapis 2 (live): nilai guardrail dulu sebelum wizard ditampilkan.
    if (!violationType && isLive() && wizardNeeded) {
      try {
        const guard = await runGuardrailTurn({ userText });
        guardMeta = guard.meta;
        if (guard.blocked) {
          violationType = guard.violationType;
          violationLayer = 'llm';
        }
        try {
          await addAiUsage({
            userId: req.user.id,
            sessionId,
            model: guard.meta.model || config.ai.model,
            promptTokens: guard.meta.promptTokens || 0,
            completionTokens: guard.meta.completionTokens || 0,
            totalTokens: guard.meta.tokens || 0,
            responseTimeMs: guard.meta.latencyMs || (Date.now() - started),
          });
        } catch (usageErr) {
          log('warn', `Gagal mencatat pemakaian AI: ${usageErr.message}`);
        }
      } catch (err) {
        log('warn', `Klasifier guardrail LLM gagal (${describeAiError(err)}); lanjut dengan pre-filter.`);
        recordAiFailure({
          phase: 'guardrail',
          sessionId,
          docType: null,
          model: config.ai.model,
          code: err.code || 'provider_error',
          finishReason: err.finishReason || null,
          detail: err.message,
        });
      }
    }


    /* ---------- PELANGGARAN GUARDRAIL: tolak sopan + catat + auto-warning ---------- */
    if (violationType) {
      const { refusal, autoWarning } = await recordViolation({
        req,
        sessionId,
        violationType,
        userPrompt: userText,
        refusalMessage: refusalFromAi || refusalFor(violationType, lang),
        layer: violationLayer,
        lang,
      });
      const replyMessage = refusalFromAi || refusal;
      await addMessage(sessionId, 'assistant', replyMessage);
      assistantReplied = true;
      insertedUserMessageId = null;

      const existing = runtime.document && Object.keys(runtime.document).length ? runtime.document : null;
      const { checklist, progress } = checklistFor(existing, row);
      const messages = (await listMessages(sessionId)).map(messageToApi);

      return res.json({
        is_simulated: !isLive(),
        sessionId,
        session_id: sessionId,
        title: row.title,
        reply: replyMessage,
        phase: runtime.phase,
        doc_type: runtime.docType,
        quick_options: [],
        missing_placeholders: existing ? documentPlaceholderLabels(existing) : [],
        questionnaire: planQuestionnaire(readPlan(row.document_json)),
        format_choices: [],
        plan: planSummary(readPlan(row.document_json)),
        checklist,
        progress,
        document: existing,
        messages,
        guardrail_status: violationType === 'out_of_topic' ? 'blocked_oot' : 'blocked_unsafe',
        auto_warning: autoWarning,
        meta: {
          mode: violationLayer === 'llm' ? 'live' : providerInfo().mode,
          guardrail: true,
          violation_type: violationType,
          layer: violationLayer,
          provider: providerInfo(),
          durationMs: Date.now() - started,
        },
      });
    }

    /* ---------- GATE: pilih format (3 kartu) → 6 pertanyaan dinamis ---------- */
    if (wizardNeeded) {
      const existing = runtime.document && Object.keys(runtime.document).length ? runtime.document : null;
      const storedPlan = readPlan(row.document_json);

      // Format sudah dipilih sebelumnya & 6 pertanyaan sudah tersusun → tampilkan lagi.
      if (storedPlan) {
        const replyMessage = planReadyMessage(storedPlan.doc_type, { source: storedPlan.source, lang });
        await addMessage(sessionId, 'assistant', replyMessage);
        assistantReplied = true;
        insertedUserMessageId = null;
        const messages = (await listMessages(sessionId)).map(messageToApi);
        return res.json({
          is_simulated: !isLive(),
          sessionId,
          session_id: sessionId,
          title: row.title,
          reply: replyMessage,
          phase: 'questions_ready',
          doc_type: storedPlan.doc_type,
          quick_options: [],
          missing_placeholders: [],
          questionnaire: planQuestionnaire(storedPlan),
          format_choices: [],
          plan: planSummary(storedPlan),
          checklist: [],
          progress: computeProgress([]),
          document: existing,
          messages,
          guardrail_status: 'allowed',
          auto_warning: null,
          meta: {
            ...(guardMeta || {}),
            mode: guardMeta ? 'live' : providerInfo().mode,
            stage: 'questions_ready',
            provider: providerInfo(),
            durationMs: Date.now() - started,
          },
        });
      }

      // Tahap 1 — user belum memilih format: tampilkan 3 kartu pilihan format wajib.
      const discovery = attachPlan(
        stagedDocument({ existing, topic: runtime.topic, title: row.title || 'Dokumen Baru' }),
        null,
      );
      const replyMessage = chooseFormatMessage(runtime.topic || row.title || userText, lang);
      await addMessage(sessionId, 'assistant', replyMessage);
      assistantReplied = true;
      await updateSessionRow(sessionId, {
        checklistJson: [],
        documentJson: discovery,
        progressPercent: 0,
      });
      insertedUserMessageId = null;
      const messages = (await listMessages(sessionId)).map(messageToApi);

      return res.json({
        is_simulated: !isLive(),
        sessionId,
        session_id: sessionId,
        title: row.title,
        reply: replyMessage,
        phase: 'choose_format',
        doc_type: null,
        quick_options: [],
        missing_placeholders: [],
        questionnaire: planQuestionnaire(null),
        format_choices: FORMAT_CHOICES,
        plan: null,
        checklist: [],
        progress: computeProgress([]),
        document: discovery,
        messages,
        guardrail_status: 'allowed',
        auto_warning: null,
        meta: {
          ...(guardMeta || {}),
          mode: guardMeta ? 'live' : providerInfo().mode,
          stage: 'choose_format',
          provider: providerInfo(),
          durationMs: Date.now() - started,
        },
      });
    }


    /* ---------- REVISI LANJUTAN atas dokumen final ---------- */
    let result;
    let meta;

    if (isLive()) {
      try {
        const live = await runLiveTurn({
          session: runtime,
          userText,
          history,
          lang,
          onFailure: ({ attempt, failure }) => {
            recordAiFailure({
              phase: 'revise',
              sessionId,
              docType: runtime.docType || runtime.document?.doc_type || null,
              model: config.ai.model,
              code: failure.code || 'provider_error',
              finishReason: failure.finishReason,
              detail: failure.message || failure.reason,
              attempt,
              retry: attempt < 2,
            });
            recordAi({ mode: 'live', model: config.ai.model, ok: false });
          },
        });
        if (live.blocked) {
          return blockedResponse({
            req,
            res,
            runtime: { ...runtime, lastUserText: userText },
            row,
            sessionId,
            violationType: live.violationType,
            layer: 'llm',
            refusalMessage: live.replyMessage,
            lang,
          });
        }
        result = live.result;
        const completion = live.completion || {};
        meta = {
          mode: 'live',
          simulated: false,
          model: completion.model || config.ai.model,
          latencyMs: completion.latencyMs || (Date.now() - started),
          tokens: completion.tokens || 0,
          promptTokens: completion.promptTokens || 0,
          completionTokens: completion.completionTokens || 0,
          attempts: completion.attempts || 1,
          fallbackModel: completion.fallbackModel || false,
        };
        recordAi({
          mode: 'live',
          model: meta.model,
          latencyMs: meta.latencyMs,
          tokens: meta.tokens,
          ok: true,
        });
      } catch (err) {
        // ANTI SILENT FALLBACK: provider gagal → 502/504 jujur, pesan user di-rollback.
        if (insertedUserMessageId) {
          try {
            await deleteMessage(insertedUserMessageId);
          } catch {
            /* abaikan */
          }
          insertedUserMessageId = null;
        }
        const failures = Array.isArray(err.failures) ? err.failures : [];
        const detail = (failures.map((item) => `${item.code}: ${item.message}`).join(' | ') || err.message || '').slice(0, 480);
        const status = err.status === 504 ? 504 : 502;
        log('error', `Revisi via AI gagal untuk ${req.user.email}: ${detail}`);
        return res.status(status).json({
          error: status === 504
            ? 'The AI timed out while processing the revision — your document was not changed. Please send your message again.'
            : 'The AI failed to process your revision (invalid output). The previous document is intact — please send your message again.',
          detail: detail || 'The AI provider did not return a valid document.',
          code: err.code || 'ai_revise_failed',
          retry: true,
          is_simulated: false,
        });
      }
    } else {
      const local = runLocalRevision({ session: runtime, userText, lang });
      result = {
        replyMessage: local.replyMessage,
        document: local.document,
        topic: runtime.topic,
        phase: local.phase,
        docType: local.docType,
        quickOptions: [],
        missingPlaceholders: [],
      };
      const promptTokens = estimateTokens(userText);
      const completionTokens = estimateTokens(local.replyMessage);
      meta = {
        mode: 'simulate',
        simulated: true,
        model: 'document-agent-local',
        latencyMs: Date.now() - started,
        tokens: promptTokens + completionTokens,
        promptTokens,
        completionTokens,
      };
      recordAi({
        mode: 'simulate',
        model: meta.model,
        latencyMs: meta.latencyMs,
        tokens: meta.tokens,
        ok: true,
        simulated: true,
      });
    }

    const { checklist, progress } = checklistFor(result.document, row);

    const previousTitle = documentTopic(runtime.document, profile);
    const resultTopic = result.topic
      || (result.document?.subtitle && !hasPlaceholder(result.document.subtitle) ? result.document.subtitle : null);
    const title = nextSessionTitle({
      skill: profile,
      topic: resultTopic,
      currentTitle: row.title,
      previousTitle,
    });

    await addMessage(sessionId, 'assistant', result.replyMessage);
    assistantReplied = true;
    await updateSessionRow(sessionId, {
      checklistJson: checklist,
      documentJson: result.document,
      progressPercent: progress.percent,
      title,
    });
    insertedUserMessageId = null;
    recordDocument();

    try {
      await addAiUsage({
        userId: req.user.id,
        sessionId,
        model: meta.model || providerInfo().model,
        promptTokens: meta.promptTokens || 0,
        completionTokens: meta.completionTokens || 0,
        totalTokens: meta.tokens || 0,
        responseTimeMs: meta.latencyMs || (Date.now() - started),
      });
    } catch (usageErr) {
      log('warn', `Gagal mencatat pemakaian AI: ${usageErr.message}`);
    }

    const messages = (await listMessages(sessionId)).map(messageToApi);

    return res.json({
      is_simulated: !isLive(),
      sessionId,
      session_id: sessionId,
      title,
      reply: result.replyMessage,
      phase: result.phase,
      doc_type: result.docType,
      quick_options: [],
      missing_placeholders: result.missingPlaceholders || [],
      questionnaire: planQuestionnaire(null),
      format_choices: [],
      plan: null,
      checklist,
      progress,
      document: result.document,
      messages,
      guardrail_status: 'allowed',
      auto_warning: null,
      meta: { ...meta, provider: providerInfo(), durationMs: Date.now() - started },
    });
  } catch (err) {
    // Jangan tinggalkan pesan user tanpa balasan bila proses gagal total.
    if (insertedUserMessageId) {
      try {
        await deleteMessage(insertedUserMessageId);
      } catch {
        /* abaikan */
      }
    }
    if (assistantReplied && sessionId) {
      try {
        await deleteLastAssistantMessage(sessionId);
      } catch {
        /* abaikan */
      }
    }
    log('error', `POST /api/chat gagal: ${err.message}`);
    return res.status(500).json({ error: 'Gagal memproses percakapan.', detail: err.message });
  }
});


/**
 * POST /api/chat/plan — TAHAP 2 alur baru.
 *
 * User sudah memilih format (`docx` / `pptx` / `xlsx`). AI berpikir ulang dengan
 * skill template format tersebut lalu menyusun TEPAT 6 pertanyaan dinamis yang
 * spesifik terhadap permintaan awal user. Bila AI live tidak tersedia, rencana
 * lokal (tetap dinamis & spesifik per format) dipakai agar alur tidak putus.
 */
chatRouter.post('/plan', requireAuth, async (req, res) => {
  const started = Date.now();
  try {
    const body = req.body || {};
    const lang = langFromRequest(req, body);
    const sessionId = String(body.session_id || body.sessionId || '').trim();
    if (!sessionId) {
      return res.status(400).json({ error: 'session_id wajib dikirim.' });
    }

    const row = await getSessionForUser(sessionId, req.user.id);
    if (!row) {
      return res.status(404).json({ error: 'Session not found or does not belong to your account.' });
    }

    const docType = normalizeDocType(body.doc_type || body.format || body.docType);
    if (!docType) {
      return res.status(422).json({
        error: 'Choose one format: docx (Word), pptx (PowerPoint), or xlsx (Excel).',
        format_choices: FORMAT_CHOICES,
      });
    }

    const profile = getAgentProfile();
    const existingMessages = await listMessages(sessionId);
    const runtime = buildRuntimeSession({ row, skill: profile, messages: existingMessages });
    const promptRaw = body.prompt
      || ([...existingMessages].reverse().find((item) => item.role === 'user')?.content || '')
      || row.title
      || '';
    const prompt = clampText(String(promptRaw), config.limits.messageChars);

    // Pengaman tambahan: guardrail lapis 1 atas permintaan awal.
    const prefilter = prefilterUserMessage(prompt);
    if (prefilter.blocked) {
      return blockedResponse({
        req,
        res,
        runtime: { ...runtime, lastUserText: prompt },
        row,
        sessionId,
        violationType: prefilter.violation_type,
        layer: 'prefilter',
        refusalMessage: refusalFor(prefilter.violation_type, lang),
        lang,
      });
    }

    /* ---------- Rencana lokal: HANYA untuk mode simulasi (AI_API_KEY kosong) ---------- */
    let plan = {
      doc_type: docType,
      prompt,
      questions: buildLocalQuestionPlan({ docType, prompt, lang }),
      source: 'local',
      created_at: new Date().toISOString(),
    };
    let replyMessage = planReadyMessage(docType, { source: 'local', lang });
    let meta = {
      mode: isLive() ? 'live' : providerInfo().mode,
      simulated: !isLive(),
      model: providerInfo().model,
      latencyMs: Date.now() - started,
      tokens: 0,
    };

    if (isLive()) {
      // ANTI SILENT FALLBACK: rencana 6 pertanyaan TIDAK diambil dari template
      // lokal bila mode live. Retry 1× dengan instruksi perbaikan JSON, lalu 502/504.
      const attemptTotal = 2;
      const failures = [];
      let aiPlan = null;

      for (let attempt = 1; attempt <= attemptTotal && !aiPlan; attempt += 1) {
        try {
          const messages = buildMessages({
            session: { ...runtime, phase: 'planning', document: null, docType },
            history: existingMessages.slice(-6),
            message: [
              lang === 'en' ? `CHOSEN FORMAT: ${FORMAT_LABEL[docType]}` : `FORMAT TERPILIH: ${FORMAT_LABEL[docType]}`,
              lang === 'en' ? `USER'S INITIAL REQUEST: ${prompt}` : `PERMINTAAN AWAL USER: ${prompt}`,
              lang === 'en'
                ? `Compose EXACTLY ${PLAN_TOTAL} dynamic questions for this format.`
                : `Susun TEPAT ${PLAN_TOTAL} pertanyaan dinamis untuk format ini.`,
              ...(attempt > 1 ? [JSON_REPAIR_INSTRUCTION] : []),
            ].join('\n'),
            docType,
            mode: 'plan',
            lang,
          });
          const completion = await chatComplete({
            messages,
            temperature: 0.5,
            maxTokens: config.ai.maxTokens,
          });
          if (completion.truncated) {
            throw new AiProviderError('Balasan rencana terpotong (finish_reason=length).', { code: 'truncated' });
          }
          const parsed = extractJson(completion.content);

          const guardStatus = String(parsed?.guardrail_status || 'allowed').toLowerCase().trim();
          if (guardStatus === 'blocked_oot' || guardStatus === 'blocked_unsafe') {
            return blockedResponse({
              req,
              res,
              runtime: { ...runtime, lastUserText: prompt },
              row,
              sessionId,
              violationType: violationFromGuardrail(guardStatus, prompt) || 'out_of_topic',
              layer: 'llm',
              refusalMessage: clampText(parsed?.reply_message || '', 800) || refusalFor('out_of_topic', lang),
              lang,
            });
          }

          const questions = normalizePlanQuestions(parsed?.questions, docType, lang);
          if (questions.length !== PLAN_TOTAL) {
            throw new AiProviderError(
              `Rencana AI hanya memuat ${questions.length} pertanyaan (wajib ${PLAN_TOTAL}).`,
              { code: 'validation_failed' },
            );
          }

          aiPlan = {
            questions,
            reply: clampText(parsed?.reply_message || '', 800),
            completion,
          };
          meta = {
            mode: 'live',
            simulated: false,
            model: completion.model,
            latencyMs: completion.latencyMs,
            tokens: completion.tokens,
            promptTokens: completion.promptTokens || 0,
            completionTokens: completion.completionTokens || 0,
            attempts: attempt,
            fallbackModel: completion.fallbackModel,
          };
          recordAi({
            mode: 'live',
            model: completion.model,
            latencyMs: completion.latencyMs,
            tokens: completion.tokens,
            ok: true,
          });
          try {
            await addAiUsage({
              userId: req.user.id,
              sessionId,
              model: completion.model || config.ai.model,
              promptTokens: meta.promptTokens,
              completionTokens: meta.completionTokens,
              totalTokens: meta.tokens,
              responseTimeMs: meta.latencyMs,
            });
          } catch (usageErr) {
            log('warn', `Gagal mencatat pemakaian AI: ${usageErr.message}`);
          }
        } catch (err) {
          const code = err.code || 'provider_error';
          failures.push(`${code}: ${err.message}`);
          recordAiFailure({
            phase: 'plan',
            sessionId,
            docType,
            model: config.ai.model,
            code,
            finishReason: err.finishReason || null,
            detail: err.message,
            attempt,
            retry: attempt < attemptTotal,
          });
          recordAi({ mode: 'live', model: config.ai.model, ok: false });
        }
      }

      if (!aiPlan) {
        const status = failures.some((item) => item.startsWith('timeout')) ? 504 : 502;
        const detail = failures.join(' | ').slice(0, 480);
        log('error', `POST /api/chat/plan gagal di provider AI untuk ${req.user.email}: ${detail}`);
        return res.status(status).json({
          error: status === 504
            ? 'The AI timed out while composing the 6 dynamic questions. Please choose the format again to retry.'
            : 'The AI failed to compose 6 valid dynamic questions. Please choose the format again to retry.',
          detail: detail || 'The AI provider did not return a valid plan.',
          code: 'ai_plan_failed',
          retry: true,
          is_simulated: false,
        });
      }

      plan = { ...plan, questions: aiPlan.questions, source: 'ai' };
      if (aiPlan.reply) replyMessage = aiPlan.reply;
    }    const discovery = attachPlan(
      stagedDocument({ topic: runtime.topic, title: row.title || 'Dokumen Baru' }),
      plan,
    );

    await addMessage(sessionId, 'user', chatCopy(lang).formatChosen(FORMAT_LABEL[docType]));
    await addMessage(sessionId, 'assistant', replyMessage);
    await updateSessionRow(sessionId, {
      checklistJson: [],
      documentJson: discovery,
      progressPercent: 0,
    });

    const messages = (await listMessages(sessionId)).map(messageToApi);
    log('info', `Rencana ${PLAN_TOTAL} pertanyaan ${docType.toUpperCase()} (${plan.source}) siap untuk ${req.user.email}.`);

    return res.json({
      is_simulated: !isLive(),
      sessionId,
      session_id: sessionId,
      title: row.title,
      reply: replyMessage,
      phase: 'questions_ready',
      doc_type: docType,
      quick_options: [],
      missing_placeholders: [],
      questionnaire: planQuestionnaire(plan),
      format_choices: FORMAT_CHOICES,
      plan: planSummary(plan),
      checklist: [],
      progress: computeProgress([]),
      document: discovery,
      messages,
      guardrail_status: 'allowed',
      auto_warning: null,
      meta: { ...meta, provider: providerInfo(), durationMs: Date.now() - started },
    });
  } catch (err) {
    log('error', `POST /api/chat/plan gagal: ${err.message}`);
    return res.status(500).json({ error: 'Failed to plan the dynamic questions.', detail: err.message });
  }
});


/**
 * POST /api/chat/generate — TAHAP 3.
 *
 * Generasi DOKUMEN FINAL 100% lengkap dari 6 jawaban dinamis. Semua jawaban
 * wajib valid; hasilnya dijamin bebas `[ISI_MANUAL: ...]`, langsung siap
 * diedit di Live Preview & diekspor.
 */
chatRouter.post('/generate', requireAuth, async (req, res) => {
  const started = Date.now();
  let insertedUserMessageId = null;
  let sessionId = null;
  let assistantReplied = false;

  try {
    const body = req.body || {};
    const lang = langFromRequest(req, body);
    sessionId = String(body.session_id || body.sessionId || '').trim();
    if (!sessionId) {
      return res.status(400).json({ error: 'session_id wajib dikirim.' });
    }

    const row = await getSessionForUser(sessionId, req.user.id);
    if (!row) {
      return res.status(404).json({ error: 'Session not found or does not belong to your account.' });
    }

    const profile = getAgentProfile();
    const storedPlan = readPlan(row.document_json);
    const docType = normalizeDocType(body.doc_type || body.format)
      || storedPlan?.doc_type
      || normalizeDocType(body.answers?.format?.value)
      || 'docx';

    const existingMessages = await listMessages(sessionId);
    const runtime = buildRuntimeSession({ row, skill: profile, messages: existingMessages });
    const promptRaw = body.prompt
      || storedPlan?.prompt
      || ([...existingMessages].reverse().find((item) => item.role === 'user')?.content || '')
      || row.title
      || '';
    const prompt = clampText(String(promptRaw), config.limits.messageChars);

    // Definisi 6 pertanyaan: pakai yang tersimpan (atau dikirim balik frontend),
    // fallback ke rencana lokal format tersebut agar jawaban selalu bisa dipetakan.
    const sentQuestions = normalizePlanQuestions(body.questions, docType, lang);
    const questions = sentQuestions.length === PLAN_TOTAL
      ? sentQuestions
      : (storedPlan?.doc_type === docType && storedPlan.questions.length === PLAN_TOTAL
        ? storedPlan.questions
        : buildLocalQuestionPlan({ docType, prompt, lang }));

    const validation = validatePlanAnswers(questions, body.answers, lang);
    if (!validation.ok) {
      return res.status(422).json({
        error: lang === 'en'
          ? `All ${PLAN_TOTAL} dynamic questions must be answered completely.`
          : `Semua ${PLAN_TOTAL} pertanyaan dinamis wajib dijawab dengan lengkap.`,
        fields: validation.errors,
        filled: validation.filled,
        total: PLAN_TOTAL,
        questionnaire: planQuestionnaire({
          doc_type: docType,
          questions,
          source: storedPlan?.source || 'local',
        }),
      });
    }

    // Pengaman tambahan: guardrail lapis 1 atas permintaan awal.
    const prefilter = prefilterUserMessage(prompt);
    if (prefilter.blocked) {
      return blockedResponse({
        req,
        res,
        runtime: { ...runtime, lastUserText: prompt },
        row,
        sessionId,
        violationType: prefilter.violation_type,
        layer: 'prefilter',
        refusalMessage: refusalFor(prefilter.violation_type, lang),
        lang,
      });
    }

    const summaryText = summarizePlanAnswers({
      docType,
      prompt,
      questions,
      answers: validation.answers,
      lang,
    });
    const mapped = legacyAnswersFromPlan({
      docType,
      prompt,
      questions,
      answers: validation.answers,
    });
    const deterministic = buildFinalDocument({ answers: mapped.answers, prompt });
    const { ctx, plan } = deterministic;
    const accent = mapped.accent || deterministic.document.design?.accent || profile.accent;

    // Catat ringkasan jawaban pada riwayat chat agar konteks revisi tetap ada.
    const inserted = await addMessage(
      sessionId,
      'user',
      clampText(chatCopy(lang).answersSubmitted(summaryText), config.limits.messageChars),
    );
    insertedUserMessageId = inserted.id;

    let document = deterministic.document;
    document.design = { ...(document.design || {}), accent };
    let replyMessage = finalReplyMessage(ctx, plan, document, lang);
    let meta = {
      mode: providerInfo().mode,
      simulated: !isLive(),
      model: providerInfo().model,
      latencyMs: Date.now() - started,
      tokens: 0,
    };


    const liveMode = isLive();
    if (liveMode) {
      // Fase generate final: anggaran token & timeout khusus, retry 1× dengan
      // instruksi perbaikan JSON, validasi kontrak output (format, placeholder,
      // tanda tangan tak diminta, nominal user), dan TANPA fallback diam-diam.
      const result = await generateFinalWithAi({
        messagesFor: (attempt) => buildMessages({
          session: { ...runtime, phase: 'discovery', document: null, docType },
          history: existingMessages.slice(-6),
          message: attempt === 1 ? summaryText : `${summaryText}\n\n${JSON_REPAIR_INSTRUCTION}`,
          answersText: summaryText,
          docType,
          mode: 'generate',
          lang,
        }),
        ctx,
        plan,
        accent,
        onFailure: ({ attempt, failure }) => {
          recordAiFailure({
            phase: 'generate',
            sessionId,
            docType,
            model: config.ai.model,
            code: failure.code || 'provider_error',
            finishReason: failure.finishReason,
            detail: failure.message || failure.reason,
            attempt,
            retry: attempt < 2,
          });
          recordAi({ mode: 'live', model: config.ai.model, ok: false });
        },
        onInfo: ({ code, errors }) => {
          log('warn', `Pesan ringkasan AI tidak dipakai (${code}): ${(errors || []).map((item) => item.code).join(', ')}`);
        },
      });

      if (result.blocked) {
        await deleteMessage(insertedUserMessageId);
        insertedUserMessageId = null;
        return blockedResponse({
          req,
          res,
          runtime: { ...runtime, lastUserText: prompt },
          row,
          sessionId,
          violationType: violationFromGuardrail(result.violationType, prompt) || 'out_of_topic',
          layer: 'llm',
          refusalMessage: result.reply || refusalFor('out_of_topic', lang),
          lang,
        });
      }

      if (!result.ok) {
        // Provider benar-benar gagal → laporkan apa adanya, JANGAN simpan dokumen palsu.
        if (insertedUserMessageId) {
          try {
            await deleteMessage(insertedUserMessageId);
          } catch {
            /* abaikan */
          }
          insertedUserMessageId = null;
        }
        const detail = result.failures.map((item) => `${item.code}: ${item.message}`).join(' | ').slice(0, 480);
        const status = result.status === 504 ? 504 : 502;
        log('error', `POST /api/chat/generate gagal di provider AI untuk ${req.user.email}: ${detail}`);
        return res.status(status).json({
          error: status === 504
            ? 'The AI timed out or the output was too long and got truncated. Your 6/6 answers are safe — please click Try Again.'
            : 'The AI is busy or the output failed validation. Your 6/6 answers are safe — please click Try Again.',
          detail: detail || 'The AI provider did not return a valid document.',
          code: result.failures[0]?.code || 'ai_generate_failed',
          retry: true,
          is_simulated: false,
        });
      }

      document = result.document;
      replyMessage = result.replyMessage || replyMessage;
      const completion = result.completion || {};
      meta = {
        mode: 'live',
        simulated: false,
        model: completion.model || config.ai.model,
        latencyMs: completion.latencyMs || (Date.now() - started),
        tokens: completion.tokens || 0,
        promptTokens: completion.promptTokens || 0,
        completionTokens: completion.completionTokens || 0,
        attempts: result.attempts,
        fallbackModel: completion.fallbackModel || false,
        finishReason: completion.finishReason || null,
        sanitized: Boolean(result.sanitized),
        replyReplaced: Boolean(result.replyReplaced),
      };
      recordAi({
        mode: 'live',
        model: meta.model,
        latencyMs: meta.latencyMs,
        tokens: meta.tokens,
        ok: true,
      });
      try {
        await addAiUsage({
          userId: req.user.id,
          sessionId,
          model: meta.model,
          promptTokens: meta.promptTokens,
          completionTokens: meta.completionTokens,
          totalTokens: meta.tokens,
          responseTimeMs: meta.latencyMs,
        });
      } catch (usageErr) {
        log('warn', `Gagal mencatat pemakaian AI: ${usageErr.message}`);
      }
    }



    /* ---------- PERSIST DOKUMEN FINAL (dijamin nol placeholder) ---------- */
    if (!liveMode) {
      document = cleanFinalCandidate(document, { ctx, plan, fallback: deterministic.document });
    }
    document.phase = 'complete';
    document.design = { ...(document.design || {}), accent };

    const checklist = buildAgentChecklist(document);
    const progress = computeProgress(checklist);
    const title = clampText(ctx.judul || row.title || 'Dokumen', 120);

    await addMessage(sessionId, 'assistant', replyMessage);
    assistantReplied = true;
    await updateSessionRow(sessionId, {
      checklistJson: checklist,
      // Rencana 6 pertanyaan dilepas setelah dokumen final jadi.
      documentJson: attachPlan(document, null),
      progressPercent: progress.percent,
      title,
    });
    insertedUserMessageId = null;
    recordDocument();

    const messages = (await listMessages(sessionId)).map(messageToApi);
    log('info', `Dokumen final ${document.doc_type.toUpperCase()} dibuat untuk ${req.user.email} (${plan.rows.length} baris anggaran).`);

    return res.json({
      is_simulated: !isLive(),
      sessionId,
      session_id: sessionId,
      title,
      reply: replyMessage,
      phase: 'complete',
      doc_type: document.doc_type,
      quick_options: [],
      missing_placeholders: documentPlaceholderLabels(document),
      questionnaire: planQuestionnaire(null),
      format_choices: [],
      plan: null,
      checklist,
      progress,
      document,
      messages,
      guardrail_status: 'allowed',
      auto_warning: null,
      meta: { ...meta, provider: providerInfo(), durationMs: Date.now() - started },
    });
  } catch (err) {
    if (insertedUserMessageId) {
      try {
        await deleteMessage(insertedUserMessageId);
      } catch {
        /* abaikan */
      }
    }
    if (assistantReplied && sessionId) {
      try {
        await deleteLastAssistantMessage(sessionId);
      } catch {
        /* abaikan */
      }
    }
    log('error', `POST /api/chat/generate gagal: ${err.message}`);
    return res.status(500).json({ error: 'Failed to assemble the final document.', detail: err.message });
  }
});

