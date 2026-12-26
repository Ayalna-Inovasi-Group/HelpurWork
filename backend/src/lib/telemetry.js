import fs from 'node:fs';
import os from 'node:os';
import { config } from '../config.js';

/**
 * Telemetri ringan untuk halaman /stats.
 * Semua data disimpan di memori + dipersistensikan lewat JsonStore (lihat store.js).
 */

const startedAt = Date.now();

const counters = {
  requests: 0,
  aiRequests: 0,
  aiErrors: 0,
  aiSuccess: 0,
  aiFailures: 0,
  aiRetries: 0,
  documents: 0,
  exports: 0,
  exportErrors: 0,
  tokens: 0,
  responseMs: 0,
  responseCount: 0,
  fallbackCount: 0,
};

/** Rincian kegagalan AI per kode (timeout, json_parse_error, validation_failed, …). */
const failureBreakdown = {};
/** Riwayat kegagalan AI terstruktur (ring buffer) untuk admin/stats. */
const aiFailures = [];
const AI_FAILURE_RING = 40;

const logs = [];
let cpuPrev = null;
let cpuPercent = 0;
let lastAi = null;
let lastExport = null;

/** Buang kemungkinan rahasia (API key / bearer token) dari teks log. */
export function redactSecrets(text) {
  const apiKey = config.ai.apiKey || '';
  let out = String(text ?? '');
  if (apiKey) out = out.split(apiKey).join('***');
  return out
    .replace(/\b(sk|pk|rk)-[A-Za-z0-9_-]{8,}\b/g, '***')
    .replace(/\bBearer\s+[A-Za-z0-9._-]{8,}/gi, 'Bearer ***');
}

/**
 * Taksonomi kode kegagalan AI yang dilaporkan ke log/admin:
 *  timeout · json_parse_error · truncated · validation_failed · provider_error
 * Kode spesifik (doc_type_mismatch, amount_mismatch, network, …) tetap disimpan
 * di `reason_code` agar informatif.
 */
const PASS_THROUGH_CODES = new Set(['timeout', 'json_parse_error', 'truncated', 'validation_failed']);
const VALIDATION_CODES = new Set([
  'empty_document',
  'unknown_doc_type',
  'doc_type_mismatch',
  'format_payload_mismatch',
  'missing_sheets',
  'empty_sheet',
  'empty_sheets',
  'missing_slides',
  'empty_slide',
  'missing_docx_html',
  'docx_too_short',
  'placeholder_left',
  'placeholder_class',
  'signature_not_requested',
  'amount_mismatch',
  'no_document',
]);

export function normalizeAiFailureCode(rawCode) {
  const code = String(rawCode || '').trim();
  if (PASS_THROUGH_CODES.has(code)) return code;
  if (VALIDATION_CODES.has(code)) return 'validation_failed';
  return 'provider_error';
}

export function log(level, message, meta) {
  const entry = { time: new Date().toISOString(), level, message: redactSecrets(message) };
  if (meta && typeof meta === 'object') {
    entry.meta = JSON.parse(redactSecrets(JSON.stringify(meta)));
  }
  logs.push(entry);
  if (logs.length > config.limits.logRingSize) logs.splice(0, logs.length - config.limits.logRingSize);
  if (level === 'error') console.error(`[error] ${entry.message}`);
  else if (level === 'warn') console.warn(`[warn] ${entry.message}`);
  return entry;
}

export function getLogs(limit = 10) {
  return logs.slice(-limit).reverse();
}

export function incr(key, by = 1) {
  if (key in counters) counters[key] += by;
}

export function setCounters(saved) {
  if (!saved || typeof saved !== 'object') return;
  for (const [key, value] of Object.entries(saved)) {
    if (key in counters && Number.isFinite(Number(value))) counters[key] = Number(value);
  }
}

export function getCounters() {
  return { ...counters };
}

export function recordAi({ mode, model, latencyMs = 0, tokens = 0, ok = true, simulated = false }) {
  counters.aiRequests += 1;
  if (ok) counters.aiSuccess += 1;
  else counters.aiErrors += 1;
  counters.tokens += Number(tokens) || 0;
  counters.responseMs += Number(latencyMs) || 0;
  counters.responseCount += 1;
  if (simulated) counters.fallbackCount += 1;
  lastAi = { at: Date.now(), ok, mode, model, latencyMs };
}

/**
 * Catat kegagalan AI secara TERSTRUKTUR (tanpa membocorkan API key).
 * Dipakai untuk memantau provider bermasalah dari /admin & /stats.
 *
 * @param {object} info
 * @param {'chat'|'plan'|'generate'|'revise'|'guardrail'|'ping'} info.phase
 * @param {string|null} [info.sessionId]
 * @param {string|null} [info.docType]
 * @param {string|null} [info.model]
 * @param {string} info.code      timeout | json_parse_error | validation_failed | provider_error | …
 * @param {string|null} [info.finishReason]
 * @param {string} [info.detail]
 * @param {number} [info.attempt]
 * @param {boolean} [info.retry]
 * @returns {object|null} entri terstruktur yang dicatat
 */
export function recordAiFailure({
  phase = 'chat',
  sessionId = null,
  docType = null,
  model = null,
  code = 'provider_error',
  finishReason = null,
  detail = '',
  attempt = 1,
  retry = false,
} = {}) {
  counters.aiFailures += 1;
  const rawCode = String(code || 'provider_error');
  const normalized = normalizeAiFailureCode(rawCode);
  failureBreakdown[normalized] = (failureBreakdown[normalized] || 0) + 1;
  if (retry) counters.aiRetries += 1;
  const entry = {
    time: new Date().toISOString(),
    phase,
    session_id: sessionId,
    doc_type: docType,
    model: model || config.ai.model || 'unknown',
    code: normalized,
    reason_code: rawCode === normalized ? null : rawCode,
    finish_reason: finishReason || null,
    attempt,
    detail: clamp(redactSecrets(detail), 300),
  };
  aiFailures.push(entry);
  if (aiFailures.length > AI_FAILURE_RING) aiFailures.splice(0, aiFailures.length - AI_FAILURE_RING);
  log('error', `AI gagal · phase=${phase} · code=${normalized}${entry.reason_code ? ` (${entry.reason_code})` : ''} · session=${sessionId || '-'} · doc_type=${docType || '-'} · model=${entry.model} · finish_reason=${finishReason || '-'} · ${entry.detail}`, {
    phase,
    session_id: entry.session_id,
    doc_type: entry.doc_type,
    model: entry.model,
    code: normalized,
    reason_code: entry.reason_code,
    finish_reason: entry.finish_reason,
  });
  return entry;
}

function clamp(text, max = 300) {
  const value = String(text ?? '');
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

/** Ringkasan sukses/gagal/retry untuk admin & /stats. */
export function getAiFailureStats() {
  const totalFailures = counters.aiFailures;
  return {
    success: counters.aiSuccess,
    failures: totalFailures,
    retries: counters.aiRetries,
    errors: counters.aiErrors,
    simulateTurns: counters.fallbackCount,
    breakdown: { ...failureBreakdown },
    recent: aiFailures.slice(-10).reverse(),
  };
}

export function resetAiFailureStats() {
  for (const key of Object.keys(failureBreakdown)) delete failureBreakdown[key];
  aiFailures.length = 0;
}

export function recordDocument() {
  counters.documents += 1;
}

export function recordExport({ format, ok, bytes = 0 }) {
  if (ok) counters.exports += 1;
  else counters.exportErrors += 1;
  lastExport = { at: Date.now(), format, ok, bytes };
}

export function getLastAi() {
  return lastAi;
}

export function getLastExport() {
  return lastExport;
}

/* ----------------------------- resource ----------------------------- */

function cpuSnapshot() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    for (const value of Object.values(cpu.times)) total += value;
    idle += cpu.times.idle;
  }
  return { idle, total };
}

export function sampleCpu() {
  const now = cpuSnapshot();
  if (cpuPrev) {
    const idleDiff = now.idle - cpuPrev.idle;
    const totalDiff = now.total - cpuPrev.total;
    if (totalDiff > 0) {
      cpuPercent = Math.max(0, Math.min(100, Math.round((1 - idleDiff / totalDiff) * 1000) / 10));
    }
  }
  cpuPrev = now;
  return cpuPercent;
}

export function startSampling(intervalMs = 2000) {
  sampleCpu();
  const timer = setInterval(sampleCpu, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  return timer;
}

export function cpuUsage() {
  const cpus = os.cpus();
  const load = os.loadavg();
  return {
    percent: cpuPercent,
    cores: cpus.length,
    model: cpus[0]?.model?.trim() || 'CPU',
    load1: Math.round((load[0] || 0) * 100) / 100,
  };
}

export function memoryUsage() {
  const total = os.totalmem();
  const free = os.freemem();
  const used = total - free;
  const proc = process.memoryUsage();
  return {
    total,
    used,
    free,
    usagePercent: total ? Math.round((used / total) * 1000) / 10 : 0,
    processRss: proc.rss,
    heapUsed: proc.heapUsed,
  };
}

export function diskUsage(dir = config.dataDir) {
  try {
    const stat = fs.statfsSync(dir);
    const total = Number(stat.blocks) * Number(stat.bsize);
    const free = Number(stat.bavail) * Number(stat.bsize);
    const used = Math.max(0, total - free);
    return {
      total,
      used,
      free,
      usagePercent: total ? Math.round((used / total) * 1000) / 10 : 0,
    };
  } catch (err) {
    return { total: 0, used: 0, free: 0, usagePercent: 0, error: err.message };
  }
}

export function uptimeSeconds() {
  return Math.floor(process.uptime());
}

export function processStartedAt() {
  return startedAt;
}

export function formatBytes(bytes) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = Number(bytes) || 0;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

export function formatUptime(seconds = uptimeSeconds()) {
  const total = Math.max(0, Math.floor(seconds));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (days) return `${days} hari ${hours} jam`;
  if (hours) return `${hours} jam ${minutes} mnt`;
  if (minutes) return `${minutes} mnt ${secs} dtk`;
  return `${secs} dtk`;
}
