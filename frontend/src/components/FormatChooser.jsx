import { motion } from 'framer-motion';
import { useLang } from '../context/LanguageContext.jsx';

/**
 * FormatChooser — TAHAP 1 alur baru.
 *
 * Menampilkan 3 kartu pilihan format WAJIB (Word / PowerPoint / Excel) dengan
 * tema Midcentury Touch. Selama AI merencanakan struktur format terpilih,
 * komponen ini menampilkan indikator loading yang menjelaskan prosesnya.
 */

const ICONS = {
  docx: (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20V4a.5.5 0 0 1 .5-.5z" />
      <path d="M14 3.5V8h4" />
      <path d="M9.5 12h5M9.5 15h5M9.5 18h3" />
    </svg>
  ),
  pptx: (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="4.5" width="17" height="11" rx="1.6" />
      <path d="M12 15.5V20M9 20h6" />
      <path d="M7 8h5M7 11h3" />
    </svg>
  ),
  xlsx: (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="4.5" width="17" height="15" rx="1.6" />
      <path d="M3.5 9.5h17M3.5 14.5h17M9 4.5v15M14.5 4.5v15" />
    </svg>
  ),
};

export default function FormatChooser({
  choices = [],
  prompt = '',
  onChoose,
  busy = false,
  busyFormat = null,
  error = null,
}) {
  const { t, raw } = useLang();
  const matchedBusy = choices.find((item) => item.value === busyFormat);
  const busyLabel = raw(`formats.${busyFormat}.title`) || matchedBusy?.title || t('formats.document');

  return (
    <section
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-card border border-line bg-surface shadow-card"
      aria-label={t('formatChooser.aria')}
    >
      <div className="border-b border-line px-4 pb-3 pt-3.5">
        <p className="text-[0.6rem] font-semibold uppercase tracking-[0.2em] text-accent">{t('formatChooser.step')}</p>
        <h2 className="mt-0.5 font-display text-[1.05rem] leading-tight">{t('formatChooser.title')}</h2>
        <p className="mt-1 text-[0.74rem] leading-relaxed text-muted">
          {prompt
            ? <>{t('formatChooser.yourRequest')} <span className="font-medium text-fg">“{prompt.slice(0, 120)}”</span></>
            : t('formatChooser.hint')}
        </p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {error && (
          <p className="mb-3 rounded-xl border border-danger/40 bg-phbg px-3 py-2 text-[0.74rem] leading-relaxed text-phfg">
            {error}
          </p>
        )}

        {busy && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-3 flex items-center gap-3 rounded-xl border border-line bg-surface2 px-3 py-2.5"
          >
            <motion.span
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center"
              animate={{ rotate: 360 }}
              transition={{ repeat: Infinity, duration: 1.1, ease: 'linear' }}
              aria-hidden="true"
            >
              <svg viewBox="0 0 20 20" className="h-4 w-4 text-accent" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M10 3.2a6.8 6.8 0 1 0 6.8 6.8" />
              </svg>
            </motion.span>
            <p className="min-w-0 text-[0.76rem] leading-relaxed text-fg">
              {t('formatChooser.planning', { format: busyLabel })}
            </p>
          </motion.div>
        )}

        <div className="space-y-2.5">
          {choices.map((choice, index) => {
            const active = busy && busyFormat === choice.value;
            const copy = raw(`formats.${choice.value}`) || {};
            const label = copy.label || choice.label;
            const description = copy.description || choice.description;
            const highlights = Array.isArray(copy.highlights) ? copy.highlights : choice.highlights;
            return (
              <motion.button
                key={choice.value}
                type="button"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.04 * index, duration: 0.22, ease: 'easeOut' }}
                onClick={() => onChoose?.(choice.value)}
                disabled={busy}
                className={[
                  'group flex w-full items-start gap-3 rounded-xl border px-3 py-3 text-left transition disabled:cursor-not-allowed',
                  active
                    ? 'border-accent bg-blush/35 dark:bg-blush/15'
                    : 'border-line bg-surface2 hover:border-accent/80 hover:bg-surface',
                  busy && !active ? 'opacity-50' : '',
                ].join(' ')}
              >
                <span
                  className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
                  style={{ background: `${choice.accent}1f`, color: choice.accent }}
                  aria-hidden="true"
                >
                  {ICONS[choice.value] || null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="font-display text-[0.98rem] leading-tight text-fg">{label}</span>
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: choice.accent }} aria-hidden="true" />
                  </span>
                  <span className="mt-0.5 block text-[0.74rem] leading-relaxed text-muted">{description}</span>
                  {Array.isArray(highlights) && highlights.length > 0 && (
                    <span className="mt-1.5 flex flex-wrap gap-1">
                      {highlights.map((item) => (
                        <span
                          key={item}
                          className="rounded-pill border border-line bg-surface px-2 py-0.5 text-[0.62rem] font-medium text-muted"
                        >
                          {item}
                        </span>
                      ))}
                    </span>
                  )}
                </span>
              </motion.button>
            );
          })}
        </div>
      </div>

      <div className="border-t border-line px-4 pb-4 pt-3">
        <p className="text-[0.68rem] leading-relaxed text-muted">
          {t('formatChooser.footerBefore')}
          <span className="font-semibold text-fg"> {t('formatChooser.footerHighlight')} </span>
          {t('formatChooser.footerAfter')}
        </p>
      </div>
    </section>
  );
}
