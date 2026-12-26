import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { formatNumber } from '../../lib/format.js';

function dayLabel(dateStr, long = false) {
  const [year, month, day] = String(dateStr || '').split('-').map(Number);
  if (!year || !month || !day) return dateStr;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    ...(long ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });
}

function KpiCard({ label, value, unit, hint }) {
  return (
    <div className="rounded-card border border-line bg-surface p-4 shadow-card">
      <p className="text-[0.6rem] font-semibold uppercase tracking-[0.2em] text-muted">{label}</p>
      <p className="mt-2 flex items-baseline gap-1.5">
        <span className="font-display text-[2.05rem] leading-none tabular-nums">{value}</span>
        {unit && <span className="text-[0.8rem] text-muted">{unit}</span>}
      </p>
      {hint && <p className="mt-1.5 text-[0.68rem] leading-relaxed text-muted">{hint}</p>}
    </div>
  );
}

export default function UsageTab() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.admin.aiUsage(days);
      setData(res);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    load();
  }, [load]);

  if (error && !data) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-danger/40 bg-surface px-4 py-3 text-[0.78rem] text-danger">
        <span>{error}</span>
        <button type="button" onClick={load} className="rounded-pill border border-line px-2.5 py-1 text-[0.66rem] text-muted transition hover:border-accent hover:text-accent">
          Coba lagi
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

  const { summary, daily, topUsers, models, range, runtime } = data;
  const maxTokens = Math.max(1, ...daily.map((item) => item.tokens));
  const failureRows = Object.entries(runtime?.breakdown || {}).sort((a, b) => b[1] - a[1]);
  const recentFailures = Array.isArray(runtime?.recent) ? runtime.recent : [];
  const aiTotalRuntime = (runtime?.success || 0) + (runtime?.failures || 0);
  const successRate = aiTotalRuntime ? Math.round(((runtime?.success || 0) / aiTotalRuntime) * 100) : 100;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Request AI"
          value={formatNumber(summary.totalRequests)}
          hint={`${days} hari terakhir · ${formatNumber(summary.uniqueUsers)} user aktif`}
        />
        <KpiCard
          label="Total Token Terpakai"
          value={formatNumber(summary.totalTokens)}
          hint={`prompt ${formatNumber(summary.promptTokens)} · completion ${formatNumber(summary.completionTokens)}`}
        />
        <KpiCard
          label="Rata-rata Respons"
          value={formatNumber(summary.avgResponseMs)}
          unit="ms"
          hint="latensi rata-rata balasan AI"
        />
        <KpiCard
          label="Total Dokumen Dihasilkan"
          value={formatNumber(summary.totalDocuments)}
          hint="seluruh sesi dokumen yang tersimpan"
        />
      </div>

      <div className="rounded-card border border-line bg-surface p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[0.62rem] font-semibold uppercase tracking-[0.2em] text-muted">Kesehatan provider AI (runtime)</p>
            <p className="mt-1 text-[0.76rem] text-muted">
              Sukses {formatNumber(runtime?.success || 0)} · Gagal {formatNumber(runtime?.failures || 0)} · Retry{' '}
              {formatNumber(runtime?.retries || 0)} · Tingkat sukses {successRate}%
            </p>
          </div>
          <span
            className={`shrink-0 rounded-pill border px-3 py-1 text-[0.66rem] font-semibold ${
              (runtime?.failures || 0) > 0
                ? 'border-accent/60 bg-accent/10 text-accent'
                : 'border-olive/60 bg-olive/10 text-olive'
            }`}
          >
            {(runtime?.failures || 0) > 0 ? 'Ada kegagalan AI' : 'Semua panggilan AI sukses'}
          </span>
        </div>

        {failureRows.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {failureRows.map(([code, count]) => (
              <span
                key={code}
                className="rounded-pill border border-line bg-surface2 px-2.5 py-1 text-[0.64rem] text-muted"
                title={`Kegagalan AI dengan kode ${code}`}
              >
                {code} · {formatNumber(count)}
              </span>
            ))}
          </div>
        )}

        {recentFailures.length > 0 ? (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-[0.72rem]">
              <thead>
                <tr className="text-[0.56rem] uppercase tracking-[0.14em] text-muted">
                  <th className="pb-2 pr-3 font-semibold">Waktu</th>
                  <th className="pb-2 pr-3 font-semibold">Phase</th>
                  <th className="pb-2 pr-3 font-semibold">Format</th>
                  <th className="pb-2 pr-3 font-semibold">Kode</th>
                  <th className="pb-2 font-semibold">Detail</th>
                </tr>
              </thead>
              <tbody>
                {recentFailures.slice(0, 6).map((item, index) => (
                  <tr key={`${item.time}-${index}`} className="border-t border-line/70 align-top">
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums text-muted">
                      {item.time ? new Date(item.time).toLocaleTimeString('id-ID') : '—'}
                    </td>
                    <td className="py-2 pr-3 text-fg">{item.phase}</td>
                    <td className="py-2 pr-3 uppercase text-muted">{item.doc_type || '—'}</td>
                    <td className="py-2 pr-3 font-medium text-accent">
                      {item.code}
                      {item.reason_code && (
                        <span className="mt-0.5 block text-[0.6rem] font-normal text-muted">{item.reason_code}</span>
                      )}
                    </td>
                    <td className="max-w-[22rem] break-words py-2 text-muted">
                      {item.finish_reason ? `finish_reason=${item.finish_reason} · ` : ''}
                      {item.detail || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-3 text-[0.72rem] leading-relaxed text-muted">
            Belum ada kegagalan panggilan AI sejak server terakhir dijalankan. Jika provider bermasalah, kode
            kegagalan (timeout, json_parse_error, validation_failed, provider_error) akan tampil di sini.
          </p>
        )}
      </div>

      <div className="rounded-card border border-line bg-surface p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[0.62rem] font-semibold uppercase tracking-[0.2em] text-muted">Penggunaan harian</p>
            <p className="mt-1 text-[0.76rem] text-muted">
              {range?.from ? `${dayLabel(range.from, true)} — ${dayLabel(range.to, true)}` : 'Belum ada data'}
              {loading ? ' · memuat…' : ''}
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-pill border border-line bg-surface2 p-1" role="group" aria-label="Rentang hari">
            {[7, 30].map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setDays(value)}
                aria-pressed={days === value}
                className={`rounded-pill px-3 py-1 text-[0.72rem] font-medium transition ${
                  days === value ? 'bg-primary text-primaryfg' : 'text-muted hover:text-fg'
                }`}
              >
                {value} hari
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5">
          <div
            className="flex h-36 items-end gap-1 sm:gap-1.5"
            role="img"
            aria-label={`Grafik pemakaian token ${days} hari terakhir`}
          >
            {daily.map((item) => {
              const height = item.tokens > 0 ? Math.max(6, Math.round((item.tokens / maxTokens) * 100)) : 2;
              return (
                <div
                  key={item.date}
                  className="flex h-full min-w-0 flex-1 items-end"
                  title={`${dayLabel(item.date, true)} · ${item.requests} request · ${formatNumber(item.tokens)} token · rata-rata ${item.avgResponseMs} ms`}
                >
                  <div
                    className="w-full rounded-t-md"
                    style={{
                      height: `${height}%`,
                      background: item.tokens ? 'var(--ok)' : 'var(--line-strong)',
                      opacity: item.tokens ? 0.85 : 0.5,
                    }}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-1.5 flex gap-1 sm:gap-1.5">
            {daily.map((item, index) => {
              const showLabel = days === 7 || index % 5 === 0 || index === daily.length - 1;
              return (
                <span key={item.date} className="min-w-0 flex-1 truncate text-center text-[0.52rem] tabular-nums text-muted">
                  {showLabel ? dayLabel(item.date) : ''}
                </span>
              );
            })}
          </div>
        </div>
      </div>


      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-card border border-line bg-surface p-4 shadow-card sm:p-5">
          <p className="text-[0.62rem] font-semibold uppercase tracking-[0.2em] text-muted">Top user · pemakaian token</p>
          {topUsers.length > 0 ? (
            <ol className="mt-3 space-y-2.5">
              {topUsers.map((item, index) => (
                <li key={item.id} className="flex items-start gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line bg-surface2 text-[0.62rem] font-semibold tabular-nums text-muted">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[0.82rem] font-medium text-fg">{item.name}</p>
                    <p className="truncate text-[0.68rem] text-muted">{item.email}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[0.8rem] font-semibold tabular-nums">{formatNumber(item.tokens)}</p>
                    <p className="text-[0.6rem] text-muted">{formatNumber(item.requests)} request</p>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-3 text-[0.76rem] leading-relaxed text-muted">
              Belum ada pemakaian AI pada rentang ini. Coba buka workspace dan kirim satu pesan.
            </p>
          )}
        </div>

        <div className="rounded-card border border-line bg-surface p-4 shadow-card sm:p-5">
          <p className="text-[0.62rem] font-semibold uppercase tracking-[0.2em] text-muted">Breakdown per model</p>
          {models.length > 0 ? (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-[0.76rem]">
                <thead>
                  <tr className="text-[0.58rem] uppercase tracking-[0.14em] text-muted">
                    <th className="pb-2 pr-3 font-semibold">Model</th>
                    <th className="pb-2 pr-3 text-right font-semibold">Request</th>
                    <th className="pb-2 pr-3 text-right font-semibold">Token</th>
                    <th className="pb-2 text-right font-semibold">Rata-rata</th>
                  </tr>
                </thead>
                <tbody>
                  {models.map((item) => (
                    <tr key={item.model} className="border-t border-line/70 align-top">
                      <td className="py-2 pr-3">
                        <span className="break-words font-medium text-fg">{item.model}</span>
                        <span className="mt-0.5 block text-[0.62rem] text-muted">
                          prompt {formatNumber(item.promptTokens)} · completion {formatNumber(item.completionTokens)}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">{formatNumber(item.requests)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{formatNumber(item.tokens)}</td>
                      <td className="py-2 text-right tabular-nums text-muted">{formatNumber(item.avgResponseMs)} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-3 text-[0.76rem] leading-relaxed text-muted">Belum ada data model pada rentang ini.</p>
          )}
        </div>
      </div>
    </div>
  );
}
