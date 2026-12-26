import {
  GUARDRAIL_CLASSIFIER_PROMPT,
  buildSystemPrompt,
} from '../ai/documentAgentPrompt.js';
import { compactDocumentForPrompt, documentPlaceholderLabels } from './documentFormats.js';
import { estimateTokens } from './text.js';

/**
 * Menyusun prompt untuk mode live: Global System Prompt AI Document Agent +
 * SKILL TEMPLATE format terpilih (hasil analisa `backend/src/ai/template`) +
 * snapshot state sesi + riwayat chat. Tidak ada lagi `skills.md` — aturan
 * guardrail tunggal ada di `ai/documentAgentPrompt.js`.
 *
 * `answersText` = ringkasan paket 6 jawaban dinamis. Bila dikirim, AI wajib
 * menyusun dokumen final 100% lengkap tanpa placeholder merah.
 * `mode` = 'plan' (menyusun 6 pertanyaan) | 'generate' (dokumen final) | 'revise'.
 */

export function buildMessages({
  session = {},
  history = [],
  message,
  answersText = null,
  docType = null,
  mode = 'generate',
  lang = 'id',
}) {
  const document = session.document && Object.keys(session.document).length ? session.document : null;
  const resolvedType = docType || session.docType || document?.doc_type || null;
  const system = buildSystemPrompt({
    session,
    document,
    phase: session.phase || document?.phase || 'discovery',
    docType: resolvedType,
    missingPlaceholders: document ? documentPlaceholderLabels(document) : [],
    compactDocument: compactDocumentForPrompt(document),
    answersText,
    mode,
    lang,
  });

  const messages = [{ role: 'system', content: system }];
  for (const item of history.slice(-10)) {
    if (!item?.content) continue;
    messages.push({
      role: item.role === 'assistant' ? 'assistant' : 'user',
      content: String(item.content).slice(0, 4000),
    });
  }
  messages.push({ role: 'user', content: String(message || '').slice(0, 4000) });
  return messages;
}

/** Pesan untuk lapis kedua guardrail (klasifier ringan, sebelum wizard tampil). */
export function buildGuardrailMessages({ message }) {
  return [
    { role: 'system', content: GUARDRAIL_CLASSIFIER_PROMPT },
    { role: 'user', content: String(message || '').slice(0, 2000) },
  ];
}

export function estimatePromptTokens(messages) {
  return estimateTokens(JSON.stringify(messages));
}

