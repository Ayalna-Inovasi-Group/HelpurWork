import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatBytes, formatNumber, formatUptime, timeAgo } from '../../lib/format.js';

const POLL_MS = 7000;

const STATUS_COLOR = {
  online: 'var(--ok)',
  degraded: 'var(--accent)',
  offline: 'var(--danger)',
};
const STATUS_LABEL = {
  online: 'Online',
  degraded: 'Degraded',
  offline: 'Offline',
};

function StatusPill({ status }) {
  const color = STATUS_COLOR[status] || STATUS_COLOR.offline;
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1.5 rounded-pill border px-2 py-0.5 text-[0.62rem] font-semibold"
      style={{ borderColor: color, color }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
      {STATUS_LABEL[status] || status}
    </span>
  );
}

function MeterTile({ label, percent, detail, suffix = '%' }) {
  const safe = Math.min(100, Math.max(0, Number(percent) || 0));
  return (
    <div className="rounded-card border border-line bg-surface p-4 shadow-card">
      <p className="text-[0.6rem] font-semibold uppercase tracking-[0.2em] text-muted">{label}</p>
      <p className="mt-2 flex items-baseline gap-1 font-display text-[1.7rem] leading-none tabular-nums">
        {safe}
        <span className="text-[0.8rem] text-muted">{suffix}</span>
      </p>
      <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-line/70">
        <div
          className="h-full rounded-full transition-[width] duration-500"
          style={{ width: `${safe}%`, background: safe >= 85 ? 'var(--accent)' : 'var(--ok)' }}
        />
      </div>
      {detail && <p className="mt-1.5 text-[0.66rem] tabular-nums text-muted">{detail}</p>}
    </div>
  );
}

export default function ServerTab() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [updatedAt, setUpdatedAt] = useState(0);

  const load = useCallback(async () => {
    try {
      const res = await api.stats();
      setData(res);
      setError(null);
      setUpdatedAt(Date.now());
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  if (error && !data) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-danger/40 bg-surface px-4 py-3 text-[0.78rem] text-danger">
        <span>{error}</span>
        <button
          type="button"
          onClick={load}
          className="rounded-pill border border-line px-2.5 py-1 text-[0.66rem] text-muted transition hover:border-accent hover:text-accent"
        >
          Try again
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-hidden="true">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="rounded-card border border-line bg-surface p-4 shadow-card">
            <div className="h-2.5 w-1/2 animate-pulse rounded-full bg-line/60" />
            <div className="mt-3 h-8 w-2/3 animate-pulse rounded-lg bg-line/50" />
          </div>
        ))}
      </div>
    );

  }

  const { resources, services, metrics } = data;
  const uptimeLabel = resources.uptime?.label || formatUptime(resources.uptime?.seconds || 0);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MeterTile
          label="CPU"
          percent={resources.cpu?.percent ?? 0}
          detail={`${resources.cpu?.cores ?? '-'} core · load ${resources.cpu?.load1 ?? '-'}`}
        />
        <MeterTile
          label="RAM"
          percent={resources.memory?.usagePercent ?? 0}
          detail={`${formatBytes(resources.memory?.used || 0)} / ${formatBytes(resources.memory?.total || 0)}`}
        />
        <MeterTile
          label="Disk"
          percent={resources.disk?.usagePercent ?? 0}
          detail={`${formatBytes(resources.disk?.used || 0)} / ${formatBytes(resources.disk?.total || 0)}`}
        />
        <div className="rounded-card border border-line bg-surface p-4 shadow-card">
          <p className="text-[0.6rem] font-semibold uppercase tracking-[0.2em] text-muted">Uptime</p>
          <p className="mt-2 font-display text-[1.5rem] leading-tight">{uptimeLabel}</p>
          <p className="mt-1.5 text-[0.66rem] text-muted">
            {metrics.totalSessions} sessions · {formatNumber(metrics.totalTokens)} tokens recorded
          </p>
        </div>
      </div>

      <div className="rounded-card border border-line bg-surface p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[0.62rem] font-semibold uppercase tracking-[0.2em] text-muted">Service status</p>
            <p className="mt-1 text-[0.72rem] text-muted">
              Updated {updatedAt ? timeAgo(updatedAt) : '—'} · auto-refresh every 7 seconds
            </p>
          </div>
          <Link
            to="/stats"
            className="rounded-pill bg-primary px-4 py-2 text-[0.76rem] font-semibold text-primaryfg transition hover:opacity-90"
          >
            Open full Stats →
          </Link>
        </div>

        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {services.map((service) => (
            <li key={service.id} className="rounded-xl border border-line bg-surface2 px-3.5 py-3">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[0.62rem] font-semibold uppercase tracking-[0.16em] text-muted">{service.name}</p>
                <StatusPill status={service.status} />
              </div>
              <p className="mt-1.5 break-words text-[0.8rem] leading-relaxed text-fg">{service.detail}</p>
              {service.latencyMs != null && (
                <p className="mt-1 text-[0.64rem] tabular-nums text-muted">latency {service.latencyMs} ms</p>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
