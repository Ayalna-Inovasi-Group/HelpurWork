import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { useLang } from '../context/LanguageContext.jsx';
import { groupSessionsByDay, initialsOf, timeAgo } from '../lib/format.js';

/**
 * Sidebar riwayat dokumen (collapsible).
 * Desktop: rail sempit saat ditutup. Mobile: drawer dengan backdrop.
 * Semua data berasal dari GET /api/sessions (milik user yang login).
 */

function PlusIcon({ className = 'h-3.5 w-3.5' }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M8 3.2v9.6M3.2 8h9.6" />
    </svg>
  );
}

function PanelIcon({ className = 'h-4 w-4', flip = false }) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.8" y="3.6" width="14.4" height="12.8" rx="2.4" />
      <path d={flip ? 'M12.4 3.6v12.8' : 'M7.6 3.6v12.8'} />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.8 2.6l2.6 2.6-7.4 7.4-3.2.6.6-3.2 7.4-7.4z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.2 4.6h9.6M6.4 4.6V3.2h3.2v1.4M4.6 4.6l.6 8h5.6l.6-8" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  );
}


function HistoryItem({ item, active, renaming, confirming, draft, saving, handlers }) {
  const { t } = useLang();
  const percent = Math.max(0, Math.min(100, Number(item.progress_percent) || 0));
  const complete = percent >= 100;
  const agentLabel = item.skill_id === 'document-agent'
    ? t('sidebar.agentLabel')
    : String(item.skill_id || '').replace(/-/g, ' ');

  if (confirming) {
    return (
      <li className="rounded-xl border border-danger/40 bg-surface2 px-2.5 py-2">
        <p className="text-[0.74rem] font-semibold text-fg">{t('sidebar.deleteTitle')}</p>
        <p className="mt-0.5 truncate text-[0.66rem] text-muted">{item.title}</p>
        <div className="mt-2 flex items-center gap-1.5">
          <button
            type="button"
            onClick={handlers.onDelete}
            disabled={saving}
            className="rounded-pill bg-danger px-2.5 py-1 text-[0.66rem] font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
          >
            {saving ? t('sidebar.deleting') : t('sidebar.yesDelete')}
          </button>
          <button
            type="button"
            onClick={handlers.onCancelDelete}
            className="rounded-pill border border-line px-2.5 py-1 text-[0.66rem] text-muted transition hover:border-accent hover:text-accent"
          >
            {t('common.cancel')}
          </button>
        </div>
      </li>
    );
  }

  if (renaming) {
    return (
      <li className="rounded-xl border border-accent/60 bg-surface2 px-2 py-2">
        <form onSubmit={handlers.onSaveRename}>
          <label className="sr-only" htmlFor={`rename-${item.id}`}>{t('sidebar.documentTitle')}</label>
          <input
            id={`rename-${item.id}`}
            autoFocus
            value={draft}
            onChange={(event) => handlers.onDraft(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Escape') handlers.onCancelRename(); }}
            maxLength={120}
            className="w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-[0.78rem] text-fg outline-none focus:border-accent"
          />
          <div className="mt-1.5 flex gap-1.5">
            <button
              type="submit"
              disabled={saving || !draft.trim()}
              className="rounded-pill bg-primary px-2.5 py-1 text-[0.66rem] font-semibold text-primaryfg transition hover:opacity-90 disabled:opacity-50"
            >
              {saving ? t('sidebar.saving') : t('sidebar.save')}
            </button>
            <button
              type="button"
              onClick={handlers.onCancelRename}
              className="rounded-pill border border-line px-2.5 py-1 text-[0.66rem] text-muted transition hover:border-accent hover:text-accent"
            >
              {t('common.cancel')}
            </button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className="group relative">
      <button
        type="button"
        onClick={handlers.onSelect}
        aria-current={active ? 'true' : undefined}
        className={[
          'w-full rounded-xl border px-2.5 py-2 text-left transition',
          active ? 'border-line bg-surface2 shadow-card' : 'border-transparent hover:border-line hover:bg-surface2',
        ].join(' ')}
      >
        <span className="block truncate pr-12 text-[0.8rem] font-medium leading-snug text-fg">{item.title}</span>
        <span className="mt-0.5 block truncate text-[0.64rem] uppercase tracking-[0.1em] text-muted">
          {agentLabel}
        </span>
        <span className="mt-1.5 flex items-center gap-2">
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-line/70">
            <span
              className="block h-full rounded-full transition-[width] duration-500"
              style={{ width: `${percent}%`, background: complete ? 'var(--ok)' : 'var(--accent)' }}
            />
          </span>
          <span className="w-8 shrink-0 text-right text-[0.6rem] tabular-nums text-muted">{percent}%</span>
        </span>
      </button>

      <div className="absolute right-1.5 top-1.5 flex items-center gap-0.5 opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100">
        <button
          type="button"
          onClick={handlers.onStartRename}
          title={t('sidebar.renameTitle', { title: item.title })}
          aria-label={t('sidebar.renameTitle', { title: item.title })}
          className="flex h-6 w-6 items-center justify-center rounded-md bg-surface/90 text-muted shadow-sm transition hover:text-accent"
        >
          <PencilIcon />
        </button>
        <button
          type="button"
          onClick={handlers.onAskDelete}
          title={t('sidebar.deleteTitleAria', { title: item.title })}
          aria-label={t('sidebar.deleteTitleAria', { title: item.title })}
          className="flex h-6 w-6 items-center justify-center rounded-md bg-surface/90 text-muted shadow-sm transition hover:text-danger"
        >
          <TrashIcon />
        </button>
      </div>
    </li>
  );
}


function SidebarBody({
  sessions,
  groups,
  loading,
  error,
  onReload,
  activeSessionId,
  renamingId,
  confirmId,
  renameDraft,
  savingId,
  itemHandlers,
  onNew,
  collapsible,
  onToggleCollapsed,
  onCloseMobile,
}) {
  const { t } = useLang();
  return (
    <>
      <div className="flex items-start justify-between gap-2 border-b border-line px-3 py-3">
        <div className="min-w-0">
          <p className="text-[0.58rem] font-semibold uppercase tracking-[0.22em] text-muted">{t('sidebar.history')}</p>
          <p className="mt-0.5 font-display text-[0.98rem] leading-tight">{t('sidebar.myDocuments')}</p>
        </div>
        <button
          type="button"
          onClick={collapsible ? onToggleCollapsed : onCloseMobile}
          title={collapsible ? t('sidebar.hideSidebar') : t('sidebar.closeHistory')}
          aria-label={collapsible ? t('sidebar.collapse') : t('sidebar.closeHistory')}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line text-muted transition hover:border-accent hover:text-accent"
        >
          {collapsible ? <PanelIcon flip /> : <CloseIcon />}
        </button>
      </div>

      <div className="px-3 pt-3">
        <button
          type="button"
          onClick={onNew}
          className="flex w-full items-center justify-center gap-1.5 rounded-pill bg-accent px-3 py-2 text-[0.78rem] font-semibold text-white shadow-card transition hover:opacity-90"
        >
          <PlusIcon />
          {t('sidebar.newDocument')}
        </button>
      </div>

      <div className="mt-1 min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {loading && !sessions.length && (
          <div className="space-y-2 px-1 pt-2" aria-hidden="true">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="rounded-xl border border-line/60 px-2 py-2">
                <div className="h-2.5 w-4/5 animate-pulse rounded-full bg-line/70" />
                <div className="mt-1.5 h-2 w-1/2 animate-pulse rounded-full bg-line/50" />
                <div className="mt-2 h-1.5 w-full animate-pulse rounded-full bg-line/40" />
              </div>
            ))}
          </div>
        )}

        {error && (
          <div className="mx-1 mt-2 rounded-xl border border-dashed border-danger/50 bg-surface2 px-2.5 py-2">
            <p className="text-[0.7rem] leading-relaxed text-danger">{error}</p>
            <button
              type="button"
              onClick={onReload}
              className="mt-1.5 rounded-pill border border-line px-2.5 py-1 text-[0.64rem] text-muted transition hover:border-accent hover:text-accent"
            >
              {t('sidebar.tryAgain')}
            </button>
          </div>
        )}

        {!loading && !error && !sessions.length && (
          <div className="mx-1 mt-2 rounded-xl border border-dashed border-line px-2.5 py-3 text-center">
            <p className="text-[0.74rem] font-medium">{t('sidebar.noDocs')}</p>
            <p className="mt-1 text-[0.66rem] leading-relaxed text-muted">
              {t('sidebar.noDocsBody')}
            </p>
          </div>
        )}

        {groups.map((group) => (
          <div key={group.key} className="pt-2">
            <p className="px-2 pb-1 text-[0.56rem] font-semibold uppercase tracking-[0.2em] text-muted">{group.label}</p>
            <ul className="space-y-0.5">
              {group.items.map((item) => (
                <HistoryItem
                  key={item.id}
                  item={item}
                  active={item.id === activeSessionId}
                  renaming={renamingId === item.id}
                  confirming={confirmId === item.id}
                  draft={renameDraft}
                  saving={savingId === item.id}
                  handlers={itemHandlers(item)}
                />
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-2 text-[0.6rem] text-muted">
        <span>{sessions.length} saved documents</span>
        {loading && <span>loading…</span>}
      </div>
    </>
  );
}


export default function SessionSidebar({
  activeSessionId = null,
  version = 0,
  collapsed = false,
  onToggleCollapsed,
  mobileOpen = false,
  onCloseMobile,
  onSelect,
  onNew,
  onChanged,
  onDeleted,
}) {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [renamingId, setRenamingId] = useState(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmId, setConfirmId] = useState(null);
  const [savingId, setSavingId] = useState(null);
  const { lang, t } = useLang();

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api.sessions.list()
      .then((data) => {
        if (!alive) return;
        setSessions(data.sessions || []);
        setError(null);
      })
      .catch((err) => { if (alive) setError(err.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [version, reloadKey]);

  useEffect(() => {
    if (!mobileOpen) setConfirmId(null);
  }, [mobileOpen]);

  const groups = useMemo(() => groupSessionsByDay(sessions, lang), [sessions, lang]);

  const handleSelect = useCallback((item) => {
    onCloseMobile?.();
    onSelect?.(item);
  }, [onCloseMobile, onSelect]);

  const itemHandlers = useCallback((item) => ({
    onSelect: () => handleSelect(item),
    onStartRename: () => {
      setConfirmId(null);
      setRenamingId(item.id);
      setRenameDraft(item.title);
    },
    onDraft: (value) => setRenameDraft(value),
    onCancelRename: () => {
      setRenamingId(null);
      setRenameDraft('');
    },
    onSaveRename: async (event) => {
      event.preventDefault();
      const title = renameDraft.trim();
      if (!title || savingId) return;
      setSavingId(item.id);
      try {
        const data = await api.sessions.rename(item.id, title);
        setSessions((prev) => prev.map((entry) => (
          entry.id === item.id
            ? { ...entry, title: data.session.title, updated_at: data.session.updated_at }
            : entry
        )));
        setRenamingId(null);
        setError(null);
        onChanged?.();
      } catch (err) {
        setError(err.message);
      } finally {
        setSavingId(null);
      }
    },
    onAskDelete: () => {
      setRenamingId(null);
      setConfirmId(item.id);
    },
    onCancelDelete: () => setConfirmId(null),
    onDelete: async () => {
      if (savingId) return;
      setSavingId(item.id);
      try {
        await api.sessions.remove(item.id);
        setSessions((prev) => prev.filter((entry) => entry.id !== item.id));
        setConfirmId(null);
        setError(null);
        onChanged?.();
        onDeleted?.(item.id);
      } catch (err) {
        setError(err.message);
      } finally {
        setSavingId(null);
      }
    },
  }), [handleSelect, renameDraft, savingId, onChanged, onDeleted]);

  const sharedProps = {
    sessions,
    groups,
    loading,
    error,
    onReload: () => setReloadKey((value) => value + 1),
    activeSessionId,
    renamingId,
    confirmId,
    renameDraft,
    savingId,
    itemHandlers,
    onNew: () => {
      onCloseMobile?.();
      onNew?.();
    },
  };

  return (
    <>
      {!collapsed && (
        <aside
          className="hidden h-full w-[17.5rem] shrink-0 flex-col border-r border-line bg-surface lg:flex"
          aria-label={t('sidebar.myDocuments')}
        >
          <SidebarBody {...sharedProps} collapsible onToggleCollapsed={onToggleCollapsed} />
        </aside>
      )}

      {collapsed && (
        <aside
          className="hidden h-full w-[3.9rem] shrink-0 flex-col items-center gap-2 border-r border-line bg-surface py-3 lg:flex"
          aria-label={t('sidebar.myDocuments')}
        >
          <button
            type="button"
            onClick={onToggleCollapsed}
            title={t('sidebar.expand')}
            aria-label={t('sidebar.expand')}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-line text-muted transition hover:border-accent hover:text-accent"
          >
            <PanelIcon />
          </button>
          <button
            type="button"
            onClick={onNew}
            title={t('sidebar.newDocument')}
            aria-label={t('sidebar.newDocument')}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-accent text-white transition hover:opacity-90"
          >
            <PlusIcon className="h-4 w-4" />
          </button>
          <div className="mt-1 flex min-h-0 w-full flex-1 flex-col items-center gap-1.5 overflow-y-auto px-1">
            {sessions.slice(0, 16).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item)}
                title={`${item.title} · ${timeAgo(item.updated_at, lang)}`}
                aria-label={item.title}
                className={[
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-[0.6rem] font-semibold transition',
                  item.id === activeSessionId
                    ? 'border-accent bg-accent text-white'
                    : 'border-line bg-surface2 text-muted hover:border-accent hover:text-accent',
                ].join(' ')}
              >
                {initialsOf(item.title)}
              </button>
            ))}
          </div>
        </aside>
      )}

      {mobileOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal="true" aria-label={t('sidebar.myDocuments')}>
          <button
            type="button"
            aria-label={t('sidebar.closeHistory')}
            onClick={onCloseMobile}
            className="absolute inset-0 h-full w-full cursor-default bg-teal/50 backdrop-blur-sm"
          />
          <div className="absolute inset-y-0 left-0 flex w-[17.5rem] max-w-[86vw] flex-col border-r border-line bg-surface shadow-page">
            <SidebarBody {...sharedProps} collapsible={false} onCloseMobile={onCloseMobile} />
          </div>
        </div>
      )}
    </>
  );
}
