import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import BrandMark from './BrandMark.jsx';
import LanguageToggle from './LanguageToggle.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useLang } from '../context/LanguageContext.jsx';
import { peekPendingPrompt } from '../lib/promptHandoff.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TABS = [
  { key: 'login', labelKey: 'auth.tabs.login' },
  { key: 'register', labelKey: 'auth.tabs.register' },
];

function CloseIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4.5" y="8.6" width="11" height="7.4" rx="2" />
      <path d="M7.2 8.6V6.8a2.8 2.8 0 0 1 5.6 0v1.8" />
    </svg>
  );
}

function Field({ id, label, error, hint, children }) {
  return (
    <div>
      <label
        htmlFor={id}
        className="text-[0.64rem] font-semibold uppercase tracking-[0.18em] text-muted"
      >
        {label}
      </label>
      <div className="mt-1.5">{children}</div>
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-[0.72rem] font-medium text-danger">{error}</p>
      ) : hint ? (
        <p className="mt-1.5 text-[0.7rem] text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

const inputClass = (invalid) => [
  'w-full rounded-xl border bg-bg px-3.5 py-2.5 text-[0.88rem] text-fg outline-none transition',
  'placeholder:text-muted/60 focus:border-accent',
  invalid ? 'border-danger' : 'border-line',
].join(' ');

/** Popup login / register di atas Landing Page (Midcentury Touch). */
export default function AuthModal({ open = false, mode = 'login', onClose, onModeChange, onSuccess }) {
  const reduced = useReducedMotion();
  const { login, register } = useAuth();
  const { t } = useLang();
  const [tab, setTab] = useState(mode);
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [banReason, setBanReason] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [pendingPrompt, setPendingPrompt] = useState('');
  const emailRef = useRef(null);
  const isRegister = tab === 'register';

  // Sinkronkan tab + baca prompt tertunda setiap kali modal dibuka.
  useEffect(() => {
    if (!open) return;
    setTab(mode === 'register' ? 'register' : 'login');
    setPendingPrompt(peekPendingPrompt());
    setErrors({});
    setFormError(null);
    setBanReason(null);
    setShowPassword(false);
  }, [open, mode]);

  // Esc untuk menutup + kunci scroll halaman di belakang modal.
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  // Fokus ke field pertama begitu kartu muncul.
  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setTimeout(() => emailRef.current?.focus(), 140);
    return () => window.clearTimeout(timer);
  }, [open, tab]);

  const switchTab = (next) => {
    if (next === tab || submitting) return;
    setTab(next);
    setErrors({});
    setFormError(null);
    setBanReason(null);
    setShowPassword(false);
    onModeChange?.(next);
  };

  const update = (key) => (event) => {
    const { value } = event.target;
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: null } : prev));
    setFormError(null);
  };

  const validate = () => {
    const next = {};
    if (isRegister && form.name.trim().length < 2) next.name = t('auth.errors.nameShort');
    if (!form.email.trim()) next.email = t('auth.errors.emailRequired');
    else if (!EMAIL_RE.test(form.email.trim())) next.email = t('auth.errors.emailInvalid');
    if (!form.password) next.password = t('auth.errors.passwordRequired');
    else if (form.password.length < 6) next.password = t('auth.errors.passwordShort');
    return next;
  };

  const submit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    const nextErrors = validate();
    setErrors(nextErrors);
    setFormError(null);
    setBanReason(null);
    if (Object.keys(nextErrors).length) return;

    setSubmitting(true);
    try {
      if (isRegister) {
        await register({ name: form.name.trim(), email: form.email.trim(), password: form.password });
      } else {
        await login({ email: form.email.trim(), password: form.password });
      }
      onSuccess?.(tab);
    } catch (err) {
      if (err.code === 'ACCOUNT_BANNED') {
        setErrors({});
        setBanReason(err.banReason || '');
        return;
      }
      if (err.fields) setErrors((prev) => ({ ...prev, ...err.fields }));
      setFormError(err.message || t('auth.errors.generic'));
    } finally {
      setSubmitting(false);
    }
  };

  const submitLabel = isRegister
    ? (pendingPrompt ? t('auth.buttons.registerContinue') : t('auth.buttons.register'))
    : (pendingPrompt ? t('auth.buttons.loginContinue') : t('auth.buttons.login'));

  const submittingLabel = isRegister ? t('auth.buttons.registering') : t('auth.buttons.loggingIn');

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[90] flex items-end justify-center p-3 sm:items-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
        >
          <motion.button
            type="button"
            aria-label={t('auth.modal.closeDialog')}
            onClick={() => onClose?.()}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="absolute inset-0 h-full w-full cursor-default bg-teal/55 backdrop-blur-sm dark:bg-[#042A2A]/75"
          />
          <motion.div
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 22, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.98 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="relative max-h-[92dvh] w-full max-w-[26rem] overflow-y-auto rounded-card border border-line bg-surface p-5 shadow-page sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <BrandMark className="h-9 w-9 shrink-0 text-fg" />
                <div className="min-w-0">
                  <p className="text-[0.58rem] font-semibold uppercase tracking-[0.22em] text-accent">
                    {isRegister ? t('auth.modal.newAccount') : t('auth.modal.welcomeBack')}
                  </p>
                  <h2 id="auth-modal-title" className="font-display text-[1.3rem] leading-tight">
                    {isRegister ? t('auth.modal.registerTitle') : t('auth.modal.loginTitle')}
                  </h2>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <LanguageToggle size="sm" />
                <button
                  type="button"
                  onClick={() => onClose?.()}
                  aria-label={t('common.close')}
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-line text-muted transition hover:border-accent hover:text-accent"
                >
                  <CloseIcon />
                </button>
              </div>
            </div>

            {pendingPrompt && (
              <div className="mt-4 rounded-xl border border-blush bg-blush/30 px-3.5 py-3 dark:border-blush/30 dark:bg-blush/10">
                <p className="inline-flex items-center gap-1.5 text-[0.62rem] font-semibold uppercase tracking-[0.16em] text-accent dark:text-blush">
                  <LockIcon />
                  {t('auth.modal.savedTitle')}
                </p>
                <p className="mt-1.5 line-clamp-2 text-[0.78rem] leading-relaxed text-fg">“{pendingPrompt}”</p>
                <p className="mt-1.5 text-[0.72rem] leading-relaxed text-muted">
                  {t('auth.modal.savedBody')}
                </p>
              </div>
            )}

            <div
              role="tablist"
              aria-label={t('auth.modal.tablistAria')}
              className="mt-4 grid grid-cols-2 gap-1 rounded-pill border border-line bg-surface2 p-1"
            >
              {TABS.map((item) => {
                const active = tab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => switchTab(item.key)}
                    className={[
                      'rounded-pill px-3 py-1.5 text-[0.8rem] font-semibold transition',
                      active ? 'bg-primary text-primaryfg' : 'text-muted hover:text-fg',
                    ].join(' ')}
                  >
                    {t(item.labelKey)}
                  </button>
                );
              })}
            </div>

            {banReason !== null && (
              <div role="alert" className="mt-4 rounded-xl border border-danger/50 bg-phbg px-3.5 py-3 text-[0.78rem] leading-relaxed text-phfg">
                <p className="font-semibold">{t('auth.ban.title')}</p>
                <p className="mt-1">
                  {banReason ? t('auth.ban.reason', { reason: banReason }) : t('auth.ban.contact')}
                </p>
              </div>
            )}

            <form onSubmit={submit} className="mt-5 space-y-3.5" noValidate>
              {isRegister && (
                <Field id="auth-name" label={t('auth.fields.name')} error={errors.name}>
                  <input
                    id="auth-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    value={form.name}
                    onChange={update('name')}
                    aria-invalid={Boolean(errors.name)}
                    aria-describedby={errors.name ? 'auth-name-error' : undefined}
                    placeholder={t('auth.fields.namePlaceholder')}
                    className={inputClass(Boolean(errors.name))}
                  />
                </Field>
              )}

              <Field id="auth-email" label={t('auth.fields.email')} error={errors.email}>
                <input
                  ref={emailRef}
                  id="auth-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={form.email}
                  onChange={update('email')}
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? 'auth-email-error' : undefined}
                  placeholder="name@email.com"
                  className={inputClass(Boolean(errors.email))}
                />
              </Field>

              <Field
                id="auth-password"
                label={t('auth.fields.password')}
                error={errors.password}
                hint={isRegister ? t('auth.fields.passwordHint') : undefined}
              >
                <div className="relative">
                  <input
                    id="auth-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={isRegister ? 'new-password' : 'current-password'}
                    value={form.password}
                    onChange={update('password')}
                    aria-invalid={Boolean(errors.password)}
                    aria-describedby={errors.password ? 'auth-password-error' : undefined}
                    placeholder="••••••••"
                    className={`${inputClass(Boolean(errors.password))} pr-20`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={showPassword ? t('auth.fields.hideAria') : t('auth.fields.showAria')}
                    className="absolute inset-y-1 right-1 rounded-lg px-2.5 text-[0.68rem] font-semibold text-muted transition hover:text-accent"
                  >
                    {showPassword ? t('auth.fields.hide') : t('auth.fields.show')}
                  </button>
                </div>
              </Field>

              {formError && (
                <p role="alert" className="rounded-xl border border-danger/40 bg-phbg px-3 py-2 text-[0.76rem] leading-relaxed text-phfg">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-pill bg-primary px-5 py-2.5 text-[0.84rem] font-semibold text-primaryfg transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? submittingLabel : submitLabel}
              </button>
            </form>

            {pendingPrompt && (
              <p className="mt-3 text-center text-[0.7rem] leading-relaxed text-muted">
                {t('auth.modal.savedAfter')}
              </p>
            )}

            <p className="mt-4 text-center text-[0.78rem] text-muted">
              {isRegister ? t('auth.footer.hasAccount') : t('auth.footer.noAccount')}{' '}
              <button
                type="button"
                onClick={() => switchTab(isRegister ? 'login' : 'register')}
                className="font-semibold text-accent underline-offset-4 transition hover:underline dark:text-blush"
              >
                {isRegister ? t('auth.footer.goLogin') : t('auth.footer.goRegister')}
              </button>
            </p>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

