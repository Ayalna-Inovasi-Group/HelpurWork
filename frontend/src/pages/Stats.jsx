import { motion } from 'framer-motion';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { clockTime, formatBytes, formatNumber, timeAgo } from '../lib/format.js';

const POLL_MS = 7000;

const STATUS_META = {
  online: { label: 'Online', color: 'var(--ok)' },
  degraded: { label: 'High load / Degraded', color: 'var(--accent)' },
  offline: { label: 'Offline', color: 'var(--danger)' },
};

const LEVEL_META = {
  info: { color: 'var(--muted)', label: 'INFO' },
  warn: { color: 'var(--accent)', label: 'WARN' },
  error: { color: 'var(--danger)', label: 'ERROR' },
};

function StatusBadge({ status }) {
  const meta = STATUS_META[status] || STATUS_META.offline;
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1.5 rounded-pill border px-2.5 py-1 text-[0.66rem] font-semibold"
      style={{ borderColor: meta.color, color: meta.color }}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${status === 'online' ? 'live-dot' : ''}`} style={{ background: meta.color }} />
      {meta.label}
    </span>
  );
}

function ServiceCard({ service, index }) {
  return (
    <motion.article
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: index * 0.05, ease: 'easeOut' }}
      className="rounded-card border border-line bg-surface p-4 shadow-card"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[0.62rem] font-semibold uppercase tracking-[0.2em] text-muted">{service.name}</p>
          <p className="mt-1.5 break-words text-[0.84rem] leading-relaxed">{service.detail}</p>
        </div>
        <StatusBadge status={service.status} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.68rem] tabular-nums text-muted">
        {service.latencyMs != null && <span>latency {service.latencyMs} ms</span>}
        {service.model && <span>model {service.model}</span>}
      </div>
    </motion.article>
  );
}

function Meter({ label, percent, detail, delay = 0 }) {
  const safe = Math.min(100, Math.max(0, Number(percent) || 0));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-muted">{label}</span>
        <span className="text-[0.82rem] font-semibold tabular-nums">{safe}%</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-line/70">
        <motion.div
          className="h-full rounded-full"
          style={{ background: safe >= 85 ? 'var(--accent)' : 'var(--ok)' }}
          initial={{ width: 0 }}
          animate={{ width: `${safe}%` }}
          transition={{ type: 'spring', stiffness: 120, damping: 22, delay }}
        />
      </div>
      {detail && <p className="mt-1.5 text-[0.68rem] tabular-nums text-muted">{detail}</p>}
    </div>
  );
}

function StatTile({ label, value, hint, index }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.05 * index, ease: 'easeOut' }}
      className="rounded-card border border-line bg-surface p-4 shadow-card"
    >
      <p className="text-[0.62rem] font-semibold uppercase tracking-[0.2em] text-muted">{label}</p>
      <p className="mt-2 font-display text-[2rem] leading-none tabular-nums">{value}</p>
      {hint && <p className="mt-1.5 text-[0.7rem] text-muted">{hint}</p>}
    </motion.div>
  );
}

export default function Stats() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [updatedAt, setUpdatedAt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [pinging, setPinging] = useState(false);
  const [ping, setPing] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await api.stats();
      setData(res);
      setError(null);
      setUpdatedAt(Date.now());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const testAi = async () => {
    setPinging(true);
    setPing(null);
    try {
      const res = await api.aiPing();
      if (res.ok) {
        setPing({ ok: true, text: `${res.model} · ${res.latencyMs} ms${res.attempts > 1 ? ` · ${res.attempts} attempts` : ''}` });
      } else {
        setPing({ ok: false, text: res.error?.reason || res.message || 'unknown' });
      }
      load();
    } catch (err) {
      setPing({ ok: false, text: err.message });
    } finally {
      setPinging(false);
    }
  };

  useEffect(() => {
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
    const onVisible = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  useEffect(() => {
    const timer = setInterval(() => setTick((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const services = data?.services || [];
  const resources = data?.resources;
  const metrics = data?.metrics || {};
  const logs = data?.logs || [];
  const provider = data?.provider || {};

  return (
    <div className="mx-auto w-full max-w-[1480px] px-4 py-10 sm:px-6 lg:py-14">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <Link to="/admin" className="text-[0.66rem] text-muted transition hover:text-accent">← Admin Dashboard</Link>
          <p className="mt-3 text-[0.64rem] font-semibold uppercase tracking-[0.24em] text-accent">Monitoring</p>
          <h1 className="mt-2 text-[2.1rem] leading-tight sm:text-[2.5rem]">Server Stats</h1>
          <p className="mt-2 max-w-xl text-[0.86rem] leading-relaxed text-muted">
            Live metrics from the Node process: services, machine resources, AI usage, and recent logs.
            This page is for admins only.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[0.72rem] text-muted">
          <span className="inline-flex items-center gap-2">
            <span className="live-dot" style={{ background: 'var(--ok)', color: 'var(--ok)' }} />
            polling every {Math.round((data?.pollAfterMs || POLL_MS) / 1000)}s
          </span>
          <span className="tabular-nums" key={tick}>updated {updatedAt ? timeAgo(updatedAt) : '—'}</span>
          <button
            type="button"
            onClick={load}
            className="rounded-pill border border-line bg-surface px-3 py-1.5 text-[0.72rem] font-medium text-fg transition hover:border-accent hover:text-accent"
          >
            Reload
          </button>
        </div>
      </header>

      {error && (
        <div className="mt-8 rounded-card border border-dashed border-line bg-surface p-5">
          <p className="font-display text-lg">Unable to read /api/stats</p>
          <p className="mt-1.5 text-[0.84rem] text-muted">
            {error}. Make sure you are signed in as an admin and the backend is running (<code className="rounded bg-bg px-1.5 py-0.5">npm run dev</code>).
          </p>
        </div>
      )}

      {loading && !data && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="h-28 animate-pulse rounded-card border border-line bg-surface" />
          ))}
        </div>
      )}

      {services.length > 0 && (
        <section className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="text-[1.3rem]">Service status</h2>
            <p className="text-[0.7rem] text-muted">Backend API · Database · AI Provider · Export Engine</p>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {services.map((service, index) => (
              <ServiceCard key={service.id} service={service} index={index} />
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={testAi}
              disabled={pinging}
              className="rounded-pill border border-line bg-surface px-3.5 py-1.5 text-[0.72rem] font-medium text-fg transition hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
            >
              {pinging ? 'Testing the AI connection…' : 'Test AI connection'}
            </button>
            {ping && (
              <span
                className="text-[0.74rem]"
                style={{ color: ping.ok ? 'var(--ok)' : 'var(--danger)' }}
              >
                {ping.ok ? `Success · ${ping.text}` : `Failed · ${ping.text}`}
              </span>
            )}
            {!ping && data?.provider?.fallbacks?.length > 0 && (
              <span className="text-[0.7rem] text-muted">
                fallbacks: {data.provider.fallbacks.join(', ')}
              </span>
            )}
          </div>
        </section>
      )}

      {resources && (
        <section className="mt-10 grid gap-4 lg:grid-cols-[1.3fr_0.7fr]">
          <div className="rounded-card border border-line bg-surface p-5 shadow-card">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-[1.3rem]">Server resources</h2>
              <span className="text-[0.68rem] text-muted">sampled every 2s</span>
            </div>
            <div className="mt-5 grid gap-5 sm:grid-cols-3">
              <Meter label="CPU" percent={resources.cpu.percent} detail={`${resources.cpu.cores} core · load ${resources.cpu.load1}`} />
              <Meter
                label="RAM"
                percent={resources.memory.usagePercent}
                detail={`${formatBytes(resources.memory.used)} / ${formatBytes(resources.memory.total)}`}
                delay={0.05}
              />
              <Meter
                label="Disk"
                percent={resources.disk.usagePercent}
                detail={`${formatBytes(resources.disk.used)} / ${formatBytes(resources.disk.total)}`}
                delay={0.1}
              />
            </div>
            <p className="mt-5 truncate text-[0.68rem] text-muted" title={resources.cpu.model}>{resources.cpu.model}</p>
          </div>
          <div className="flex flex-col justify-between gap-4 rounded-card border border-line bg-surface p-5 shadow-card">
            <div>
              <p className="text-[0.62rem] font-semibold uppercase tracking-[0.2em] text-muted">Process uptime</p>
              <p className="mt-2 font-display text-[2.1rem] leading-none">{resources.uptime.label}</p>
              <p className="mt-1.5 text-[0.7rem] text-muted">{resources.process.platform}</p>
            </div>
            <dl className="space-y-1.5 text-[0.72rem] text-muted">
              <div className="flex justify-between gap-2"><dt>PID</dt><dd className="tabular-nums">{resources.process.pid}</dd></div>
              <div className="flex justify-between gap-2"><dt>Process RSS</dt><dd className="tabular-nums">{formatBytes(resources.process.rss)}</dd></div>
              <div className="flex justify-between gap-2"><dt>Heap used</dt><dd className="tabular-nums">{formatBytes(resources.process.heapUsed)}</dd></div>
            </dl>
          </div>
        </section>
      )}

      <section className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-[1.3rem]">AI &amp; document metrics</h2>
          <span className="text-[0.68rem] text-muted">
            mode {provider.mode === 'live' ? `live · ${provider.model}` : 'local simulation'}
          </span>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
          <StatTile index={0} label="Documents created" value={formatNumber(metrics.totalDocuments)} hint="total drafting turns" />
          <StatTile index={1} label="Average AI response" value={`${formatNumber(metrics.avgResponseMs)} ms`} hint={`${formatNumber(metrics.aiRequests)} AI requests`} />
          <StatTile index={2} label="Tokens used" value={formatNumber(metrics.totalTokens)} hint="estimated prompt + completion" />
          <StatTile index={3} label="Active sessions" value={formatNumber(metrics.activeSessions)} hint={`${formatNumber(metrics.totalSessions)} stored sessions`} />
          <StatTile index={4} label="Files exported" value={formatNumber(metrics.exports)} hint={`${formatNumber(metrics.exportErrors)} failed`} />
          <StatTile index={5} label="Guardrail logs" value={formatNumber(metrics.guardrailLogs)} hint="violations recorded" />
        </div>
      </section>

      <section className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-[1.3rem]">Recent logs</h2>
          <span className="text-[0.68rem] text-muted">latest 10 activities</span>
        </div>
        <div className="mt-4 overflow-hidden rounded-card border border-line bg-surface shadow-card">
          {logs.length === 0 && <p className="px-4 py-5 text-[0.82rem] text-muted">No logs recorded yet.</p>}
          <ul className="divide-y divide-line">
            {logs.map((entry, index) => {
              const level = LEVEL_META[entry.level] || LEVEL_META.info;
              return (
                <li key={`${entry.time}-${index}`} className="flex items-start gap-3 px-4 py-3">
                  <span
                    className="mt-0.5 rounded px-1.5 py-0.5 text-[0.58rem] font-semibold tracking-wide"
                    style={{ color: level.color, border: `1px solid ${level.color}` }}
                  >
                    {level.label}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-[0.82rem] leading-relaxed">{entry.message}</p>
                    <p className="mt-0.5 text-[0.64rem] tabular-nums text-muted">
                      {clockTime(entry.time)} · {timeAgo(entry.time)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>
    </div>
  );
}
