import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useLang } from '../context/LanguageContext.jsx';
import { timeAgo } from '../lib/format.js';

function AlertIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 3.2 2.6 16h14.8L10 3.2Z" />
      <path d="M10 8v3.6M10 13.8v.2" />
    </svg>
  );
}

/**
 * Banner peringatan dari admin untuk user yang sedang login.
 * Menampilkan peringatan pertama yang belum dibaca + tombol "Mengerti".
 */
export default function WarningBanner() {
  const { user } = useAuth();
  const { t, lang } = useLang();
  const [warnings, setWarnings] = useState([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!user) {
      setWarnings([]);
      return;
    }
    try {
      const data = await api.warnings.list();
      setWarnings(data.warnings || []);
    } catch {
      /* banner bersifat pelengkap — jangan ganggu halaman */
    }
  }, [user]);

  useEffect(() => {
    load();
    if (!user) return undefined;
    const timer = setInterval(load, 45000);
    const onWarning = () => load();
    window.addEventListener('focus', load);
    window.addEventListener('helpurwork:warning-created', onWarning);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', load);
      window.removeEventListener('helpurwork:warning-created', onWarning);
    };
  }, [load, user]);

  const current = warnings[0];
  if (!current) return null;

  const acknowledge = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await api.warnings.read(current.id);
      setWarnings((prev) => prev.filter((item) => item.id !== current.id));
      load();
    } catch {
      /* biarkan banner tetap tampil */
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border-b border-accent/30 bg-accent/10" role="alert">
      <div className="mx-auto flex w-full max-w-[1480px] flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:px-6">
        <div className="flex min-w-0 items-start gap-2.5 text-accent">
          <AlertIcon />
          <div className="min-w-0">
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.18em]">
              {current.admin_name ? t('warning.fromAdmin') : t('warning.auto')}
              {warnings.length > 1 && (
                <span className="ml-2 rounded-pill border border-accent/40 px-1.5 py-0.5 text-[0.56rem] tracking-[0.1em] text-accent">
                  {t('warning.more', { count: warnings.length - 1 })}
                </span>
              )}
            </p>
            <p className="mt-1 whitespace-pre-wrap text-[0.84rem] leading-relaxed text-fg">{current.message}</p>
            <p className="mt-1 text-[0.66rem] text-muted">
              {current.admin_name ? `${current.admin_name} · ` : `${t('warning.system')} · `}
              {timeAgo(current.created_at, lang)}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={acknowledge}
          disabled={busy}
          className="shrink-0 self-start rounded-pill bg-accent px-3.5 py-1.5 text-[0.72rem] font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
        >
          {busy ? t('common.saving') : t('warning.understood')}
        </button>
      </div>
    </div>
  );
}
