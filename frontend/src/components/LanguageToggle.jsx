import { useId } from 'react';
import { motion } from 'framer-motion';
import { useLang } from '../context/LanguageContext.jsx';

/**
 * Toggle bahasa ringkas berbentuk pill (`ID | EN`) dengan tema Midcentury Touch.
 * Dipakai di Navbar, Landing Page, dan AuthModal.
 */
export default function LanguageToggle({ className = '', size = 'md' }) {
  const { lang, setLang, t } = useLang();
  const pillId = useId();
  const options = [
    { value: 'id', label: t('lang.id'), title: t('lang.switchToId') },
    { value: 'en', label: t('lang.en'), title: t('lang.switchToEn') },
  ];
  const compact = size === 'sm';

  return (
    <div
      role="group"
      aria-label={t('lang.label')}
      className={[
        'relative inline-flex items-center gap-0.5 rounded-pill border border-line bg-surface p-0.5',
        compact ? 'h-9' : 'h-9 sm:h-10',
        className,
      ].join(' ')}
    >
      {options.map((option) => {
        const active = lang === option.value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => setLang(option.value)}
            aria-pressed={active}
            title={option.title}
            className={[
              'relative rounded-pill font-semibold uppercase tracking-[0.08em] transition',
              compact ? 'px-2 py-1 text-[0.62rem]' : 'px-2.5 py-1 text-[0.66rem] sm:text-[0.7rem]',
              active ? 'text-white' : 'text-muted hover:text-fg',
            ].join(' ')}
          >
            {active && (
              <motion.span
                layoutId={`lang-toggle-pill-${pillId}`}
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                className="absolute inset-0 rounded-pill bg-accent"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
