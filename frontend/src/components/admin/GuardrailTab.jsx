import { useCallback, useEffect, useState } from 'react';
import Modal from '../Modal.jsx';
import { api } from '../../lib/api.js';
import { timeAgo } from '../../lib/format.js';
import { useAuth } from '../../context/AuthContext.jsx';

/**
 * Tab "Log Guardrail / Pelanggaran" di dashboard admin.
 * Membaca GET /api/admin/guardrail-logs (search user/prompt, filter jenis,
 * pagination). Setiap pelanggaran otomatis dihasilkan oleh guardrail AI
 * Document Agent (lapis pre-filter maupun LLM).
 */

const PAGE_SIZE = 10;

const TYPE_LABEL = {
  out_of_topic: 'Out of Topic',
  unsafe_command: 'Unsafe Command',
  prompt_injection: 'Prompt Injection',
};

const TYPE_FILTERS = [
  { value: '', label: 'All violation types' },
  { value: 'out_of_topic', label: 'Out of Topic (out_of_topic)' },
  { value: 'unsafe_command', label: 'Unsafe Command (unsafe_command)' },
  { value: 'prompt_injection', label: 'Prompt Injection (prompt_injection)' },
];

const BTN = {
  ghost: 'rounded-pill border border-line px-2.5 py-1 text-[0.66rem] font-medium text-muted transition hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-40',
  danger: 'rounded-pill bg-danger px-3.5 py-1.5 text-[0.76rem] font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50',
};

function TypeBadge({ type, label }) {
  const isRust = type === 'out_of_topic';
  return (
    <span
      className="inline-flex shrink-0 items-center rounded-pill border px-2 py-0.5 text-[0.62rem] font-semibold"
      style={isRust
        ? { color: '#A25524', borderColor: '#A25524', background: 'rgba(162, 85, 36, 0.10)' }
        : { color: 'var(--danger)', borderColor: 'var(--danger)', background: 'rgba(220, 38, 38, 0.08)' }}
    >
      {label || TYPE_LABEL[type] || type}
    </span>
  );
}

function formatDateTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-US', { dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return iso;
  }
}

function BanModal({ log, onClose, onSaved }) {
  const [reason, setReason] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const text = reason.trim();
    if (text.length < 3) {
      setFieldError('The ban reason must be at least 3 characters so the user understands why.');
      return;
    }
    setSaving(true);
    setFormError(null);
    setFieldError(null);
    try {
      await api.admin.users.ban(log.user_id, text);
      onSaved(`${log.user_name || log.user_email} was banned.`);
    } catch (err) {
      if (err.fields?.reason) setFieldError(err.fields.reason);
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Ban User"
      subtitle={`${log.user_name || 'User'} · ${log.user_email || log.user_id}`}
      footer={(
        <>
          <button type="button" onClick={onClose} className={BTN.ghost}>Cancel</button>
          <button type="submit" form="guardrail-ban-form" disabled={saving} className={BTN.danger}>
            {saving ? 'Banning…' : 'Ban user'}
          </button>
        </>
      )}
    >
      <form id="guardrail-ban-form" onSubmit={submit} className="space-y-3.5" noValidate>
        <p className="rounded-xl border border-line bg-surface2 px-3 py-2 text-[0.76rem] leading-relaxed text-muted">
          Violation: <strong className="text-fg">{TYPE_LABEL[log.violation_type] || log.violation_type}</strong>.
          A banned user cannot sign in and their existing token is rejected immediately.
        </p>
        <div>
          <label htmlFor="guardrail-ban-reason" className="text-[0.62rem] font-semibold uppercase tracking-[0.16em] text-muted">
            Ban reason
          </label>
          <textarea
            id="guardrail-ban-reason"
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              if (fieldError) setFieldError(null);
            }}
            className={`mt-1.5 w-full resize-none rounded-xl border bg-bg px-3 py-2 text-[0.84rem] text-fg outline-none transition focus:border-accent ${
              fieldError ? 'border-danger' : 'border-line'
            }`}
            placeholder="Example: Repeated violations outside the document scope."
          />
          {fieldError && <p className="mt-1.5 text-[0.7rem] font-medium text-danger">{fieldError}</p>}
        </div>
        {formError && (
          <p role="alert" className="rounded-xl border border-danger/40 bg-phbg px-3 py-2 text-[0.74rem] leading-relaxed text-phfg">
            {formError}
          </p>
        )}
      </form>
    </Modal>
  );
}

function UserModal({ log, onClose }) {
  const [warnings, setWarnings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    api.admin.users.warnings(log.user_id)
      .then((data) => { if (alive) setWarnings(data.warnings || []); })
      .catch((err) => { if (alive) setError(err.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [log.user_id]);

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="User Details"
      subtitle={`${log.user_name || 'User'} · ${log.user_email || '—'}`}
      footer={<button type="button" onClick={onClose} className={BTN.ghost}>Close</button>}
    >
      <dl className="grid gap-2 text-[0.78rem] sm:grid-cols-2">
        <div className="rounded-xl border border-line bg-surface2 px-3 py-2">
          <dt className="text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-muted">User ID</dt>
          <dd className="mt-0.5 break-all text-fg">{log.user_id || '—'}</dd>
        </div>
        <div className="rounded-xl border border-line bg-surface2 px-3 py-2">
          <dt className="text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-muted">Violation</dt>
          <dd className="mt-1"><TypeBadge type={log.violation_type} label={log.violation_label} /></dd>
        </div>
      </dl>

      <div className="mt-4 rounded-xl border border-line bg-surface2 px-3 py-2.5">
        <p className="text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-muted">User prompt content</p>
        <p className="mt-1 whitespace-pre-wrap text-[0.78rem] leading-relaxed text-fg">{log.user_prompt || '—'}</p>
        <p className="mt-2 text-[0.62rem] text-muted">{formatDateTime(log.created_at)} · {timeAgo(log.created_at)}</p>
      </div>

      <div className="mt-4">
        <p className="text-[0.62rem] font-semibold uppercase tracking-[0.18em] text-muted">
          Warning history {!loading && !error && <span className="text-fg">({warnings.length})</span>}
        </p>
        {loading && <p className="mt-2 text-[0.74rem] text-muted">Loading history…</p>}
        {!loading && error && <p className="mt-2 text-[0.74rem] text-danger">{error}</p>}
        {!loading && !error && !warnings.length && (
          <p className="mt-2 text-[0.74rem] text-muted">No warnings have been sent to this user yet.</p>
        )}
        {!loading && !error && warnings.length > 0 && (
          <ul className="mt-2 max-h-56 space-y-2 overflow-y-auto pr-1">
            {warnings.map((item) => (
              <li key={item.id} className="rounded-xl border border-line bg-surface2 px-3 py-2">
                <p className="whitespace-pre-wrap text-[0.76rem] leading-relaxed text-fg">{item.message}</p>
                <p className="mt-1 text-[0.62rem] text-muted">
                  {item.admin_name || 'Automatic system'} · {timeAgo(item.created_at)} · {item.is_read ? 'read' : 'unread'}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

const COUNT_CHIPS = [
  { value: '', label: 'All' },
  { value: 'out_of_topic', label: 'Out of Topic' },
  { value: 'unsafe_command', label: 'Unsafe Command' },
  { value: 'prompt_injection', label: 'Prompt Injection' },
];

export default function GuardrailTab() {
  const { user: currentUser } = useAuth();
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [violationType, setViolationType] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({
    logs: [],
    total: 0,
    page: 1,
    totalPages: 1,
    limit: PAGE_SIZE,
    counts: { out_of_topic: 0, unsafe_command: 0, prompt_injection: 0, total: 0 },
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [modal, setModal] = useState({ type: null, log: null });

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.admin.guardrailLogs({
        search: debouncedSearch,
        violation_type: violationType,
        page,
        limit: PAGE_SIZE,
      });
      setData({
        logs: res.logs || [],
        total: res.total || 0,
        page: res.page || 1,
        totalPages: res.totalPages || 1,
        limit: res.limit || PAGE_SIZE,
        counts: res.counts || {},
      });
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, violationType, page]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const closeModal = useCallback(() => setModal({ type: null, log: null }), []);
  const handleSaved = useCallback((message) => {
    setNotice(message);
    setModal({ type: null, log: null });
    load();
  }, [load]);

  const logs = data.logs;
  const counts = data.counts || {};
  const from = data.total === 0 ? 0 : (data.page - 1) * data.limit + 1;
  const to = Math.min(data.total, data.page * data.limit);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-card lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <label className="sr-only" htmlFor="guardrail-search">Search user or prompt content</label>
            <input
              id="guardrail-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name, email, or prompt…"
              className="w-full rounded-pill border border-line bg-bg px-4 py-2 text-[0.82rem] text-fg outline-none transition placeholder:text-muted/60 focus:border-accent"
            />
          </div>
          <label className="sr-only" htmlFor="guardrail-type">Filter violation type</label>
          <select
            id="guardrail-type"
            value={violationType}
            onChange={(event) => { setViolationType(event.target.value); setPage(1); }}
            className="rounded-pill border border-line bg-surface px-3.5 py-2 text-[0.78rem] text-fg outline-none transition focus:border-accent"
          >
            {TYPE_FILTERS.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </div>
        <p className="text-[0.7rem] leading-relaxed text-muted">
          Violations are recorded automatically by the AI Document Agent guardrails and trigger a user warning.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {COUNT_CHIPS.map((chip) => {
          const active = violationType === chip.value;
          const total = chip.value ? (counts[chip.value] ?? 0) : (counts.total ?? 0);
          return (
            <button
              key={chip.value || 'all'}
              type="button"
              onClick={() => { setViolationType(chip.value); setPage(1); }}
              className={`inline-flex items-center gap-1.5 rounded-pill border px-3 py-1.5 text-[0.72rem] font-medium transition ${
                active ? 'border-accent bg-accent text-white' : 'border-line bg-surface text-muted hover:border-accent hover:text-accent'
              }`}
            >
              {chip.label}
              <span className={`rounded-pill px-1.5 text-[0.62rem] tabular-nums ${active ? 'bg-white/20' : 'bg-surface2'}`}>{total}</span>
            </button>
          );
        })}
      </div>

      {notice && (
        <div role="status" className="rounded-card border border-ok/50 bg-surface px-4 py-2.5 text-[0.78rem] text-fg">
          {notice}
        </div>
      )}

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-danger/40 bg-surface px-4 py-3 text-[0.78rem] text-danger">
          <span>{error}</span>
          <button type="button" onClick={load} className={BTN.ghost}>Try again</button>
        </div>
      )}

      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[58rem] border-collapse text-left">
            <thead>
              <tr className="border-b border-line bg-surface2 text-[0.6rem] uppercase tracking-[0.16em] text-muted">
                <th className="px-4 py-3 font-semibold">Time</th>
                <th className="px-4 py-3 font-semibold">User Name / Email</th>
                <th className="px-4 py-3 font-semibold">Violation Type</th>
                <th className="px-4 py-3 font-semibold">User Prompt Content</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && !logs.length && [0, 1, 2].map((row) => (
                <tr key={row} className="border-b border-line/70">
                  <td colSpan={5} className="px-4 py-3">
                    <div className="h-3 w-full animate-pulse rounded-full bg-line/50" />
                  </td>
                </tr>
              ))}

              {!loading && !logs.length && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-[0.82rem] text-muted">
                    No guardrail violations have been recorded yet.
                  </td>
                </tr>
              )}

              {logs.map((item) => {
                const isSelf = item.user_id && item.user_id === currentUser?.id;
                return (
                  <tr key={item.id} className="border-b border-line/70 align-top last:border-b-0 hover:bg-surface2/60">
                    <td className="whitespace-nowrap px-4 py-3 text-[0.74rem] text-muted">
                      <span className="block text-fg">{formatDateTime(item.created_at)}</span>
                      <span className="text-[0.64rem]">{timeAgo(item.created_at)}</span>
                    </td>
                    <td className="px-4 py-3">
                      {item.user_id ? (
                        <>
                          <p className="text-[0.82rem] font-medium text-fg">{item.user_name || 'User'}</p>
                          <p className="text-[0.7rem] text-muted">{item.user_email || item.user_id}</p>
                        </>
                      ) : (
                        <p className="text-[0.76rem] text-muted">User has been deleted</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <TypeBadge type={item.violation_type} label={item.violation_label} />
                      <p className="mt-1 text-[0.62rem] uppercase tracking-[0.08em] text-muted">
                        layer {item.layer === 'llm' ? 'LLM' : 'pre-filter'}
                      </p>
                    </td>
                    <td className="max-w-[22rem] px-4 py-3">
                      <p className="line-clamp-3 text-[0.78rem] leading-relaxed text-fg" title={item.user_prompt}>
                        {item.user_prompt}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        <button
                          type="button"
                          className={BTN.ghost}
                          disabled={!item.user_id}
                          onClick={() => setModal({ type: 'user', log: item })}
                        >
                          View User
                        </button>
                        <button
                          type="button"
                          className={`${BTN.ghost} hover:border-danger hover:text-danger`}
                          disabled={!item.user_id || isSelf}
                          title={isSelf ? 'You cannot ban yourself' : 'Block this user account'}
                          onClick={() => setModal({ type: 'ban', log: item })}
                        >
                          Ban User
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-[0.72rem] text-muted">
          <span>{loading ? 'Loading…' : `Showing ${from}–${to} of ${data.total} violations`}</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className={BTN.ghost}
              disabled={data.page <= 1 || loading}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
            >
              ← Previous
            </button>
            <span className="px-1 tabular-nums">Page {data.page} / {data.totalPages}</span>
            <button
              type="button"
              className={BTN.ghost}
              disabled={data.page >= data.totalPages || loading}
              onClick={() => setPage((value) => Math.min(data.totalPages, value + 1))}
            >
              Next →
            </button>
          </div>
        </div>
      </div>

      {modal.type === 'ban' && modal.log && (
        <BanModal log={modal.log} onClose={closeModal} onSaved={handleSaved} />
      )}
      {modal.type === 'user' && modal.log && (
        <UserModal log={modal.log} onClose={closeModal} />
      )}
    </div>
  );
}


