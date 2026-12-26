import os from 'node:os';
import { Router } from 'express';
import { config } from '../config.js';
import { countActiveSessions, countSessions, dbHealth, guardrailViolationCounts } from '../lib/db.js';
import { requireAdmin, requireAuth } from '../lib/auth.js';
import { providerInfo } from '../lib/aiProvider.js';
import {
  cpuUsage,
  diskUsage,
  formatUptime,
  getAiFailureStats,
  getCounters,
  getLastAi,
  getLastExport,
  getLogs,
  memoryUsage,
  uptimeSeconds,
} from '../lib/telemetry.js';

export const statsRouter = Router();

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

statsRouter.get('/', requireAuth, requireAdmin, async (req, res) => {
  const started = performance.now();
  const counters = getCounters();
  const dbProbe = await dbHealth();
  const guardrails = await guardrailViolationCounts();
  const aiFailureStats = getAiFailureStats();
  const provider = providerInfo();
  const lastAi = getLastAi();
  const lastExport = getLastExport();

  const cpu = cpuUsage();
  const memory = memoryUsage();
  const disk = diskUsage(config.dataDir);
  const uptime = uptimeSeconds();

  const aiStatus = provider.mode === 'live'
    ? (lastAi && !lastAi.ok ? 'degraded' : 'online')
    : 'degraded';
  const aiDetail = provider.mode === 'live'
    ? `${provider.model} @ ${hostOf(provider.baseUrl)}${provider.fallbacks?.length ? ` (+${provider.fallbacks.length} model cadangan)` : ''}`
    : 'Local simulation mode — set AI_API_KEY in backend/.env for live mode';

  const services = [
    {
      id: 'api',
      name: 'Backend API',
      status: 'online',
      detail: `Express 5 · Node ${process.version}`,
      latencyMs: Math.round((performance.now() - started) * 100) / 100,
    },
    {
      id: 'database',
      name: dbProbe.engine === 'SQLite' ? 'Database SQLite (demo)' : 'Database MySQL',
      status: dbProbe.ok ? (dbProbe.latencyMs > 120 ? 'degraded' : 'online') : 'offline',
      detail: dbProbe.ok
        ? `${dbProbe.version || dbProbe.engine} · ${dbProbe.host}/${dbProbe.database} · ${dbProbe.users} user · ${dbProbe.sessions} sesi · ${dbProbe.messages} pesan`
        : (dbProbe.error || `Tidak bisa terhubung ke ${dbProbe.engine} (${dbProbe.host})`),
      latencyMs: dbProbe.latencyMs,
    },
    {
      id: 'ai',
      name: 'AI Provider / LLM',
      status: aiStatus,
      detail: aiDetail,
      latencyMs: lastAi?.latencyMs ?? null,
      mode: provider.mode,
      model: provider.model,
    },
    {
      id: 'export',
      name: 'Engine Export',
      status: lastExport && !lastExport.ok ? 'degraded' : 'online',
      detail: `docx + pptxgenjs siap · ${counters.exports} file dibuat`,
      latencyMs: null,
    },
  ];

  return res.json({
    generatedAt: new Date().toISOString(),
    pollAfterMs: 7000,
    services,
    resources: {
      cpu,
      memory,
      disk,
      uptime: { seconds: uptime, label: formatUptime(uptime) },
      process: {
        rss: memory.processRss,
        heapUsed: memory.heapUsed,
        pid: process.pid,
        platform: `${os.type()} ${os.release()} (${os.arch()})`,
      },
    },
    metrics: {
      totalDocuments: counters.documents,
      avgResponseMs: counters.responseCount ? Math.round(counters.responseMs / counters.responseCount) : 0,
      totalTokens: counters.tokens,
      activeSessions: await countActiveSessions(),
      totalSessions: await countSessions(),
      aiRequests: counters.aiRequests,
      aiErrors: counters.aiErrors,
      aiSuccess: aiFailureStats.success,
      aiFailures: aiFailureStats.failures,
      aiRetries: aiFailureStats.retries,
      simulateTurns: counters.fallbackCount,
      exports: counters.exports,
      exportErrors: counters.exportErrors,
      guardrailLogs: guardrails.total,
      lastAiAt: lastAi?.at || null,
      lastExportAt: lastExport?.at || null,
    },
    aiFailures: {
      breakdown: aiFailureStats.breakdown,
      recent: aiFailureStats.recent,
    },
    logs: getLogs(10),
    provider,
    agent: { name: 'AI Document Agent', formats: ['docx', 'pptx', 'xlsx'], guardrails },
  });
});
