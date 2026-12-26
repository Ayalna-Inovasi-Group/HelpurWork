import { motion } from 'framer-motion';
import { useState } from 'react';
import { useLang } from '../context/LanguageContext.jsx';

function StatusIcon({ status }) {
  if (status === 'done') {
    return (
      <motion.span
        initial={{ scale: 0.4, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 460, damping: 18 }}
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white"
        style={{ background: 'var(--ok)' }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3.4 8.4l3 3 6.2-7" />
        </svg>
      </motion.span>
    );
  }
  if (status === 'manual_red') {
    return (
      <span
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[0.72rem] font-bold"
        style={{ background: 'var(--ph-bg)', color: 'var(--ph-fg)' }}
        aria-hidden="true"
      >
        !
      </span>
    );
  }
  return (
    <span
      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-dashed border-linestrong"
      aria-hidden="true"
    />
  );
}

function ChevronIcon({ open = false }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={`h-3 w-3 shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 6.2 8 10l4-3.8" />
    </svg>
  );
}

/**
 * Kelengkapan Draf — versi ringkas (compact progress bar).
 *
 * Default-nya hanya satu strip tipis di atas panel chat: label + persentase + progress bar h-1.5
 * + badge angka ringkas. Daftar slot/checklist detail disembunyikan di balik tombol "Detail"
 * supaya area percakapan AI Document Agent mendapat tinggi maksimal.
 */
export default function ChecklistPanel({ checklist = [], progress = {}, loading = false }) {
  const { t } = useLang();
  const [expanded, setExpanded] = useState(false);
  const percent = progress.resolvedPercent ?? 0;
  const done = progress.done ?? 0;
  const manualRed = progress.manualRed ?? 0;
  const pending = progress.pending ?? 0;
  const total = Math.max(progress.total || 0, checklist.length, 0);
  const denom = total || 1;
  const donePct = (done / denom) * 100;
  const redPct = (manualRed / denom) * 100;
  // Dokumen final: semua bagian selesai, nol placeholder merah, nol yang menunggu.
  const isFinal = total > 0 && done === total && manualRed === 0 && pending === 0;

  return (
    <section
      className="shrink-0 rounded-card border border-line bg-surface px-3 py-2 shadow-card"
      aria-label={t('checklist.progressAria')}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <p className="truncate text-[0.6rem] font-semibold uppercase tracking-[0.18em] text-muted">
            {t('checklist.label')}
          </p>
          {isFinal ? (
            <motion.span
              initial={{ opacity: 0.4, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              className="whitespace-nowrap font-display text-[0.78rem] leading-none"
              style={{ color: 'var(--ok)' }}
            >
              {t('checklist.final')}
            </motion.span>
          ) : (
            <motion.span
              key={percent}
              initial={{ opacity: 0.4, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              className="font-display text-[0.92rem] leading-none tabular-nums text-fg"
            >
              {percent}%
            </motion.span>
          )}
          {loading && <span className="text-[0.6rem] text-muted">{t('checklist.updating')}</span>}
        </div>

        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          aria-controls="checklist-detail"
          className="inline-flex shrink-0 items-center gap-1 rounded-pill border border-line bg-surface2 px-2 py-0.5 text-[0.62rem] font-semibold text-muted transition hover:border-accent hover:text-accent"
        >
          {expanded ? t('common.close') : t('checklist.details')}
          <ChevronIcon open={expanded} />
        </button>
      </div>

      <div
        className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-line/70"
        role="progressbar"
        aria-label={t('checklist.label')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={isFinal ? 100 : percent}
      >
        <motion.div
          className="h-full"
          style={{ background: 'var(--ok)' }}
          initial={{ width: 0 }}
          animate={{ width: `${isFinal ? 100 : donePct}%` }}
          transition={{ type: 'spring', stiffness: 130, damping: 22 }}
        />
        {!isFinal && (
          <motion.div
            className="h-full"
            style={{ background: 'var(--accent)' }}
            initial={{ width: 0 }}
            animate={{ width: `${redPct}%` }}
            transition={{ type: 'spring', stiffness: 130, damping: 22, delay: 0.06 }}
          />
        )}
      </div>

      {isFinal ? (
        <p className="mt-1.5 flex items-center gap-1.5 text-[0.62rem] leading-none" style={{ color: 'var(--ok)' }}>
          <span aria-hidden="true">●</span>
          <span className="font-semibold">{t('checklist.final')}</span>
          <span className="text-muted">{t('checklist.sectionsFilled', { total })}</span>
        </p>
      ) : (
        <p className="mt-1.5 flex items-center gap-1 text-[0.62rem] leading-none text-muted">
          <span className="tabular-nums">
            <span className="font-semibold text-ok">{done}</span> {t('checklist.filled')}
          </span>
          <span aria-hidden="true" className="text-muted/50">•</span>
          <span className="tabular-nums">
            <span className="font-semibold text-phfg">{manualRed}</span> {t('checklist.manual')}
          </span>
          <span aria-hidden="true" className="text-muted/50">•</span>
          <span className="tabular-nums">
            <span className="font-semibold text-fg">{pending}</span> {t('checklist.pending')}
          </span>
          {total > 0 && (
            <span className="ml-auto text-[0.58rem] tabular-nums text-muted/80">
              {t('checklist.slots', { total })}
            </span>
          )}
        </p>
      )}

      {expanded && (
        <div id="checklist-detail" className="mt-2 border-t border-line/70 pt-2">
          {checklist.length > 0 ? (
            <ul className="max-h-[24vh] space-y-0.5 overflow-y-auto pr-1">
              {checklist.map((item) => (
                <motion.li
                  key={item.id}
                  layout
                  className="flex items-start gap-2.5 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-surface2"
                >
                  <StatusIcon status={item.status} />
                  <div className="min-w-0 flex-1">
                    <p className={`truncate text-[0.82rem] ${item.status === 'pending' ? 'text-muted' : 'text-fg'}`}>
                      {item.label}
                    </p>
                    {item.status === 'manual_red' && (
                      <p className="text-[0.68rem] text-phfg">{t('checklist.redNote')}</p>
                    )}
                  </div>
                  {item.required && item.status === 'pending' && (
                    <span className="mt-0.5 text-[0.58rem] font-semibold uppercase tracking-[0.14em] text-accent">
                      {t('checklist.required')}
                    </span>
                  )}
                </motion.li>
              ))}
            </ul>
          ) : (
            <p className="px-1 py-1 text-[0.74rem] text-muted">
              {loading ? t('checklist.loadingSlots') : t('checklist.emptySlots')}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

