import { Router } from 'express';
import { config } from '../config.js';
import { chatComplete, describeAiError, isLive, modelCandidates, providerInfo } from '../lib/aiProvider.js';
import { log, recordAi } from '../lib/telemetry.js';

export const aiRouter = Router();

/**
 * GET /api/ai/ping — cek koneksi model aktif tanpa memulai sesi drafting.
 * Selalu membalas 200 dengan { ok, ... } agar mudah dipakai halaman /stats.
 */
aiRouter.get('/ping', async (req, res) => {
  const provider = providerInfo();
  if (!isLive()) {
    return res.json({
      ok: false,
      mode: 'simulate',
      model: provider.model,
      fallbacks: provider.fallbacks,
      candidates: modelCandidates(),
      message: 'Mode simulasi lokal aktif (AI_API_KEY kosong atau AI_MODE=simulate).',
    });
  }

  const started = Date.now();
  try {
    const result = await chatComplete({
      messages: [
        { role: 'system', content: 'Kamu asisten tes koneksi. Balas hanya JSON valid.' },
        { role: 'user', content: 'Balas persis: {"ok":true}' },
      ],
      temperature: 0,
      json: true,
      timeoutMs: Math.min(config.ai.timeoutMs, 25000),
      maxAttempts: 1,
    });
    recordAi({ mode: 'live', model: result.model, latencyMs: result.latencyMs, tokens: result.tokens, ok: true });
    log('info', `Tes AI berhasil via ${result.model} (${result.latencyMs} ms, ${result.attempts} percobaan).`);
    return res.json({
      ok: true,
      mode: 'live',
      model: result.model,
      latencyMs: result.latencyMs,
      attempts: result.attempts,
      fallbackModel: result.fallbackModel,
      tokens: result.tokens,
      candidates: modelCandidates(),
    });
  } catch (err) {
    const reason = describeAiError(err);
    recordAi({ mode: 'live', model: config.ai.model, ok: false });
    log('warn', `AI test failed (${err.message}).`);
    return res.json({
      ok: false,
      mode: 'live',
      model: config.ai.model,
      candidates: modelCandidates(),
      latencyMs: Date.now() - started,
      error: {
        reason,
        message: err.message,
        status: err.status || 0,
        code: err.code || '',
      },
      message: `Gagal memanggil AI (${reason}).`,
    });
  }
});
