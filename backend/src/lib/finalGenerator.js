import { config } from '../config.js';
import { AiProviderError, chatComplete, describeAiError, extractJson } from './aiProvider.js';
import {
  documentPlaceholderLabels,
  normalizeDocType,
  normalizeDocumentPayload,
} from './documentFormats.js';
import { cleanFinalCandidate } from './finalDocument.js';
import { evaluateReplyMessage, validateGeneratedOutput } from './outputValidator.js';
import { finalReplyMessage } from './finalReply.js';
import { clampText } from './text.js';
import { normalizeAiFailureCode } from './telemetry.js';

/**
 * Orkestrator generasi dokumen final via LLM — ANTI SILENT FALLBACK.
 *
 * Kontrak:
 *  - Mode live: tidak ada penggantian diam-diam ke dokumen dummy/simulator.
 *    Setiap kegagalan (timeout, HTTP error, JSON rusak/terpotong, struktur
 *    salah format, placeholder merah, tanda tangan tak diminta, nominal beda)
 *    → retry 1× dengan instruksi perbaikan JSON → bila tetap gagal dikembalikan
 *    sebagai error terstruktur (`ok:false`) agar route membalas 502/504.
 *  - `complete` dapat diinjeksi (untuk pengujian unit kegagalan tanpa jaringan).
 *  - Validasi kontrak output dilakukan oleh `outputValidator.js` sebelum
 *    dokumen disimpan / dikirim ke frontend.
 */

export const FINAL_ATTEMPT_TOTAL = 2;

function normalizeCompletionError(err) {
  if (err instanceof AiProviderError) return err;
  return new AiProviderError(err?.message || String(err), {
    status: 0,
    code: err?.code || 'provider_error',
    retryable: false,
    detail: '',
  });
}

/**
 * Jalankan percobaan LLM + validasi. `evaluate` menerima `{ parsed, completion }`
 * dan harus mengembalikan `{ document, replyMessage, ... }` atau melempar error.
 */
async function runAttempts({ messagesFor, complete, attemptTotal, onFailure, evaluate }) {
  const failures = [];
  for (let attempt = 1; attempt <= attemptTotal; attempt += 1) {
    try {
      const completion = await complete({
        messages: messagesFor(attempt),
        maxTokens: config.ai.generateMaxTokens,
        timeoutMs: config.ai.generateTimeoutMs,
        maxAttempts: 1,
      });

      if (completion.truncated) {
        throw new AiProviderError(
          `Balasan AI terpotong (finish_reason=length, max_tokens=${completion.maxTokens}) — dokumen terlalu panjang untuk satu balasan.`,
          { code: 'truncated', retryable: true, detail: `finish_reason=${completion.finishReason || 'length'}` },
        );
      }

      let parsed;
      try {
        parsed = extractJson(completion.content);
      } catch (parseErr) {
        throw new AiProviderError(`Balasan AI bukan JSON yang valid: ${parseErr.message}`, {
          code: 'json_parse_error',
          retryable: true,
          detail: String(completion.content || '').slice(0, 200),
        });
      }

      const guardStatus = String(parsed?.guardrail_status || 'allowed').toLowerCase().trim();
      if (guardStatus === 'blocked_oot' || guardStatus === 'blocked_unsafe') {
        return {
          ok: false,
          blocked: true,
          violationType: guardStatus,
          reply: clampText(parsed?.reply_message || '', 800),
          completion,
          attempts: attempt,
        };
      }

      const evaluated = evaluate({ parsed, completion });
      return { ok: true, ...evaluated, completion, attempts: attempt, failures };
    } catch (err) {
      const normalized = normalizeCompletionError(err);
      const rawCode = normalized.code || '';
      const code = normalizeAiFailureCode(rawCode);
      const failure = {
        attempt,
        code,
        reasonCode: rawCode || code,
        message: normalized.message || String(err),
        reason: describeAiError(normalized),
        finishReason: normalized.finishReason || null,
        status: normalized.status || 0,
        detail: clampText([rawCode && rawCode !== code ? `[${rawCode}]` : '', normalized.detail || ''].filter(Boolean).join(' ') || normalized.message || '', 300),
        validationErrors: Array.isArray(normalized.validationErrors) ? normalized.validationErrors : [],
      };
      failures.push(failure);
      if (typeof onFailure === 'function') {
        try {
          onFailure({ attempt, failure, error: normalized });
        } catch {
          /* hook logging tidak boleh menggagalkan alur */
        }
      }
    }
  }
  const status = failures.some((item) => item.code === 'timeout') ? 504 : 502;
  return { ok: false, failures, status, attempts: attemptTotal };
}

function validationError(validation) {
  const codes = validation.errors.map((item) => item.code);
  const err = new AiProviderError(
    `Validasi output AI gagal: ${validation.errors.map((item) => item.message).join(' ')}`,
    { code: codes[0] || 'validation_failed', detail: codes.join(', '), retryable: true },
  );
  err.validationErrors = validation.errors;
  return err;
}

/**
 * Tahap 3 — generate dokumen final dari 6 jawaban user.
 *
 * @returns {Promise<
 *   | {ok: true, document: object, replyMessage: string, completion: object, attempts: number, sanitized: boolean, replyReplaced: boolean, failures: object[]}
 *   | {ok: false, blocked: true, violationType: string, reply: string, completion: object}
 *   | {ok: false, blocked?: false, failures: object[], status: 502|504}
 * >}
 */
export async function generateFinalWithAi({
  messagesFor,
  ctx,
  plan = null,
  accent = null,
  complete = chatComplete,
  attemptTotal = FINAL_ATTEMPT_TOTAL,
  onFailure = null,
  onInfo = null,
}) {
  return runAttempts({
    messagesFor,
    complete,
    attemptTotal,
    onFailure,
    evaluate: ({ parsed }) => {
      const candidateRaw = parsed?.document && typeof parsed.document === 'object' ? parsed.document : null;
      if (!candidateRaw) {
        throw new AiProviderError('Balasan AI tidak memuat objek "document".', { code: 'no_document', retryable: true });
      }
      const candidate = normalizeDocumentPayload(
        { ...candidateRaw, doc_type: normalizeDocType(candidateRaw.doc_type) || ctx.docType, phase: 'complete' },
        { docType: ctx.docType, phase: 'complete', accent, title: ctx.judul },
      );
      // `fallback: null` → tidak ada penggantian diam-diam ke dokumen deterministik.
      const cleaned = cleanFinalCandidate(candidate, { ctx, plan, fallback: null }) || candidate;
      const validation = validateGeneratedOutput({ document: cleaned, docType: ctx.docType, ctx, plan });
      if (!validation.ok) throw validationError(validation);

      const fallbackReply = finalReplyMessage(ctx, plan, validation.document);
      const replyEval = evaluateReplyMessage({
        reply: parsed?.reply_message,
        docType: ctx.docType,
        title: ctx.judul,
        ctx,
        document: validation.document,
        fallback: fallbackReply,
      });
      if (!replyEval.ok && typeof onInfo === 'function') {
        onInfo({ code: 'reply_replaced', errors: replyEval.errors });
      }
      return {
        document: validation.document,
        replyMessage: replyEval.reply || fallbackReply,
        sanitized: validation.sanitized,
        replyReplaced: replyEval.replaced,
      };
    },
  });
}

/**
 * Revisi lanjutan atas dokumen final yang sudah ada (via LLM) — juga tanpa
 * fallback diam-diam. Validasi: format tetap sama, tanpa placeholder merah.
 */
export async function reviseWithAi({
  messagesFor,
  docType,
  previous = null,
  accent = null,
  complete = chatComplete,
  attemptTotal = FINAL_ATTEMPT_TOTAL,
  onFailure = null,
}) {
  const expected = normalizeDocType(docType) || normalizeDocType(previous?.doc_type) || 'docx';
  return runAttempts({
    messagesFor,
    complete,
    attemptTotal,
    onFailure,
    evaluate: ({ parsed }) => {
      const candidateRaw = parsed?.document && typeof parsed.document === 'object' ? parsed.document : null;
      if (!candidateRaw) {
        throw new AiProviderError('Balasan AI tidak memuat objek "document" hasil revisi.', { code: 'no_document', retryable: true });
      }
      const declared = normalizeDocType(candidateRaw.doc_type)
        || (candidateRaw.docx ? 'docx' : candidateRaw.pptx ? 'pptx' : candidateRaw.xlsx ? 'xlsx' : null)
        || expected;
      const candidate = normalizeDocumentPayload(
        { ...candidateRaw, doc_type: declared, phase: 'complete' },
        { docType: expected, phase: 'complete', accent, title: candidateRaw?.title || previous?.title || 'Dokumen' },
      );
      const cleaned = cleanFinalCandidate(candidate, { fallback: null }) || candidate;
      const validation = validateGeneratedOutput({ document: cleaned, docType: expected });
      if (!validation.ok) throw validationError(validation);
      const doc = validation.document;
      doc.doc_type = expected;
      doc.phase = documentPlaceholderLabels(doc).length ? 'refinement' : 'complete';
      return {
        document: doc,
        replyMessage: clampText(parsed?.reply_message || parsed?.reply || '', 4000),
        sanitized: validation.sanitized,
        replyReplaced: false,
      };
    },
  });
}

