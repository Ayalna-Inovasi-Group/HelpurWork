import { config } from '../config.js';
import { estimateTokens } from './text.js';

/** Error provider yang membawa status HTTP + kode error agar bisa dilaporkan apa adanya. */
export class AiProviderError extends Error {
  constructor(message, info = {}) {
    super(message);
    this.name = 'AiProviderError';
    this.status = info.status || 0;
    this.code = info.code || '';
    this.retryable = Boolean(info.retryable);
    this.detail = info.detail || '';
  }
}

const RETRYABLE_STATUS = new Set([408, 409, 425, 429, 500, 502, 503, 504, 529]);
const AUTH_STATUS = new Set([401, 403]);

/** Klien LLM kompatibel OpenAI Chat Completions. */
export function isLive() {
  return config.ai.mode === 'live' && Boolean(config.ai.apiKey);
}

export function providerInfo() {
  return {
    mode: isLive() ? 'live' : 'simulate',
    model: config.ai.model,
    fallbacks: config.ai.fallbacks,
    baseUrl: config.ai.baseUrl,
    configured: Boolean(config.ai.apiKey),
  };
}

/** Urutan model yang dicoba: model utama lalu daftar cadangan (tanpa duplikat). */
export function modelCandidates() {
  return [...new Set([config.ai.model, ...(config.ai.fallbacks || [])].filter(Boolean))];
}

/** Ambil blok JSON terbesar dari teks yang (mungkin) dibungkus markdown code fence. */
function largestJsonBlock(text) {
  const blocks = [];
  const fenceRe = /```(?:json|JSON)?\s*([\s\S]*?)```/g;
  let match;
  while ((match = fenceRe.exec(text)) !== null) blocks.push(match[1]);
  // Code fence belum tertutup (balasan terpotong) — ambil sisanya.
  const open = text.match(/```(?:json|JSON)?\s*([\s\S]*)$/);
  if (open) blocks.push(open[1]);
  if (!blocks.length) return text;
  const looksJson = blocks.filter((block) => /[{[]/.test(block));
  const pool = looksJson.length ? looksJson : blocks;
  return pool.sort((a, b) => b.length - a.length)[0];
}

/** Perbaiki kasus umum JSON hasil LLM: koma menggantung & karakter kontrol. */
function repairJson(text) {
  return String(text || '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/,\s*([}\]])/g, '$1');
}

function sliceMainObject(text) {
  const start = text.search(/[{[]/);
  if (start === -1) return '';
  const openChar = text[start];
  const closeChar = openChar === '{' ? '}' : ']';
  const end = text.lastIndexOf(closeChar);
  if (end <= start) return '';
  return text.slice(start, end + 1);
}

/**
 * Ambil objek JSON dari balasan model.
 * Toleran terhadap markdown code fence (` ```json … ``` `), teks pembuka/penutup,
 * beberapa blok fence, fence yang terpotong, serta koma menggantung.
 */
export function extractJson(text) {
  if (text && typeof text === 'object') return text;
  let raw = String(text || '').replace(/^\uFEFF/, '').trim();
  if (!raw) throw new Error('Balasan model kosong');

  const candidates = [];
  const fenced = largestJsonBlock(raw).trim();
  if (fenced) candidates.push(fenced);
  const sliced = sliceMainObject(fenced || raw).trim();
  if (sliced) candidates.push(sliced);
  candidates.push(raw);

  let lastError = null;
  for (const candidate of candidates) {
    for (const variant of [candidate, repairJson(candidate)]) {
      try {
        const parsed = JSON.parse(variant);
        if (parsed && typeof parsed === 'object') return parsed;
      } catch (err) {
        lastError = err;
      }
    }
  }
  throw new Error(`Balasan model bukan JSON yang valid${lastError ? ` (${lastError.message})` : ''}`);
}

function parseErrorPayload(raw) {
  try {
    const data = JSON.parse(raw);
    const error = data?.error ?? data;
    return {
      code: String(error?.code || error?.error_class || error?.type || '').trim(),
      message: String(error?.message || raw || '').trim(),
    };
  } catch {
    return { code: '', message: String(raw || '').trim() };
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestOnce({ model, messages, temperature, json, timeoutMs, maxTokens }) {
  const url = `${config.ai.baseUrl}/chat/completions`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  const budget = Number(maxTokens) > 0 ? Math.round(Number(maxTokens)) : 0;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.ai.apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature,
        messages,
        ...(budget ? { max_tokens: budget } : {}),
        ...(json ? { response_format: { type: 'json_object' } } : {}),
      }),
      signal: controller.signal,
    });

    const raw = await response.text();
    if (!response.ok) {
      const { code, message } = parseErrorPayload(raw);
      throw new AiProviderError(
        `HTTP ${response.status}${code ? ` · ${code}` : ''} — ${message.slice(0, 200)}`,
        {
          status: response.status,
          code,
          retryable: RETRYABLE_STATUS.has(response.status),
          detail: raw.slice(0, 600),
        },
      );
    }

    const data = JSON.parse(raw);
    const content = data?.choices?.[0]?.message?.content ?? '';
    const finishReason = String(data?.choices?.[0]?.finish_reason || '').toLowerCase();
    const usage = data?.usage || {};
    const promptTokens = Number(usage.prompt_tokens) || estimateTokens(JSON.stringify(messages));
    const completionTokens = Number(usage.completion_tokens) || estimateTokens(content);
    const tokens = Number(usage.total_tokens) || promptTokens + completionTokens;
    return {
      content,
      tokens,
      promptTokens,
      completionTokens,
      latencyMs: Date.now() - started,
      model: data?.model || model,
      finishReason,
      truncated: finishReason === 'length',
    };
  } catch (err) {
    if (err instanceof AiProviderError) throw err;
    const aborted = err?.name === 'AbortError';
    throw new AiProviderError(
      aborted ? `Timeout setelah ${timeoutMs} ms` : `Gagal menghubungi provider: ${err.message}`,
      { status: 0, code: aborted ? 'timeout' : 'network', retryable: false },
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Panggil LLM dengan retry+backoff untuk 429/5xx, lalu coba model cadangan.
 * Error autentikasi (401/403) langsung dilempar tanpa retry.
 */
export async function chatComplete({
  messages,
  temperature = 0.4,
  json = true,
  timeoutMs = config.ai.timeoutMs,
  maxTokens = config.ai.maxTokens,
  maxAttempts = config.ai.maxAttempts,
}) {
  if (!isLive()) {
    throw new AiProviderError('Provider AI tidak dikonfigurasi (mode simulasi).', { code: 'not_configured' });
  }

  const models = modelCandidates();
  const failures = [];
  const started = Date.now();
  let attempts = 0;

  for (const model of models) {
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      attempts += 1;
      try {
        const result = await requestOnce({ model, messages, temperature, json, timeoutMs, maxTokens });
        // Balasan terpotong (finish_reason=length) = JSON rusak → coba lagi bila masih ada jatah.
        if (result.truncated && attempt < maxAttempts) {
          failures.push({ model, attempt, status: 0, code: 'truncated', message: 'finish_reason=length' });
          await sleep(config.ai.retryBaseMs * attempt);
          continue;
        }
        return {
          ...result,
          maxTokens: Number(maxTokens) || 0,
          attempts,
          fallbackModel: model !== config.ai.model,
          totalLatencyMs: Date.now() - started,
        };
      } catch (err) {
        failures.push({ model, attempt, status: err.status, code: err.code, message: err.message });
        if (AUTH_STATUS.has(err.status)) {
          throw new AiProviderError(`Autentikasi provider ditolak (HTTP ${err.status}). Periksa AI_API_KEY di backend/.env.`, {
            status: err.status,
            code: err.code || 'auth',
            detail: err.detail,
          });
        }
        if (!err.retryable) break;
        if (attempt < maxAttempts) await sleep(config.ai.retryBaseMs * attempt);
      }
    }
  }

  const summary = failures
    .map((f) => `${f.model}: ${f.code || f.status || f.message}`)
    .join('; ')
    .slice(0, 280);
  const last = failures[failures.length - 1];
  throw new AiProviderError(summary || 'Semua model AI gagal dihubungi.', {
    status: last?.status || 0,
    code: last?.code || 'all_failed',
    detail: summary,
  });
}

/** Ringkasan singkat error untuk ditampilkan di UI ("HTTP 429 · capacity_saturated"). */
export function describeAiError(err) {
  if (!err) return 'kesalahan tidak diketahui';
  if (err.name === 'AiProviderError') {
    if (err.code === 'timeout') return 'timeout';
    if (err.status) return `HTTP ${err.status}${err.code ? ` · ${err.code}` : ''}`;
    return err.code || err.message;
  }
  return err.message || String(err);
}
