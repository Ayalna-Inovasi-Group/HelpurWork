import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import BrandMark from '../components/BrandMark.jsx';
import LanguageToggle from '../components/LanguageToggle.jsx';
import { AuthLoading } from '../components/RequireAuth.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useLang } from '../context/LanguageContext.jsx';
import { consumeBanNotice } from '../lib/api.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const AUTH_PATHS = ['/login', '/register'];

function Field({ id, label, error, children, hint }) {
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

export default function Auth({ mode = 'login' }) {
  const isRegister = mode === 'register';
  const { user, loading, login, register } = useAuth();
  const { t } = useLang();
  const navigate = useNavigate();
  const location = useLocation();
  const requestedFrom = location.state?.from;
  const redirectTo = typeof requestedFrom === 'string'
    && requestedFrom.startsWith('/')
    && !AUTH_PATHS.includes(requestedFrom.split('?')[0])
    ? requestedFrom
    : '/workspace';
  const redirectedRef = useRef(null);

  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [banNotice, setBanNotice] = useState(() => consumeBanNotice());
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    setErrors({});
    setFormError(null);
    setShowPassword(false);
  }, [mode]);

  // Sudah login → arahkan ke tujuan (sekali saja, tanpa loop saat transisi).
  useEffect(() => {
    if (loading || !user) return;
    if (redirectedRef.current === redirectTo) return;
    redirectedRef.current = redirectTo;
    navigate(redirectTo, { replace: true });
  }, [loading, user, redirectTo, navigate]);

  const update = (key) => (event) => {
    const { value } = event.target;
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: null } : prev));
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
    if (Object.keys(nextErrors).length) return;

    setSubmitting(true);
    try {
      if (isRegister) {
        await register({ name: form.name.trim(), email: form.email.trim(), password: form.password });
      } else {
        await login({ email: form.email.trim(), password: form.password });
      }
      redirectedRef.current = redirectTo;
      navigate(redirectTo, { replace: true });
    } catch (err) {
      if (err.code === 'ACCOUNT_BANNED') {
        setErrors({});
        setFormError(null);
        setBanNotice(err.banReason || '');
        return;
      }
      if (err.fields) setErrors((prev) => ({ ...prev, ...err.fields }));
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <AuthLoading label={t('auth.page.loadingPrepare')} />;
  if (user) return <AuthLoading label={t('auth.page.loadingRedirect')} />;


  return (
    <section className="relative flex min-h-[100dvh] w-full items-center justify-center overflow-hidden px-4 py-12 sm:py-16">
      <div className="pointer-events-none absolute -left-28 top-24 h-72 w-72 rounded-full bg-blush/50 dark:bg-blush/10" aria-hidden="true" />
      <div className="pointer-events-none absolute -right-24 bottom-10 h-64 w-64 rounded-full bg-blush/40 dark:bg-blush/10" aria-hidden="true" />
      <div className="pointer-events-none absolute right-16 top-16 hidden h-12 w-12 rounded-full bg-rust/80 sm:block" aria-hidden="true" />

      <div className="relative w-full max-w-[26.5rem]">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <BrandMark className="h-10 w-10 text-fg" />
            <span className="flex flex-col leading-none">
              <span className="font-display text-[1.1rem] leading-none">HelpurWork</span>
              <span className="mt-1 text-[0.58rem] uppercase tracking-[0.22em] text-muted">{t('common.tagline')}</span>
            </span>
          </div>
          <LanguageToggle size="sm" />
        </div>

        <div className="mt-5 rounded-card border border-line bg-surface p-6 shadow-card sm:p-7">
          <p className="text-[0.62rem] font-semibold uppercase tracking-[0.24em] text-accent">
            {isRegister ? t('auth.modal.newAccount') : t('auth.modal.welcomeBack')}
          </p>
          <h1 className="mt-2 text-[1.85rem] leading-tight">
            {isRegister ? t('auth.page.titleRegister') : t('auth.page.titleLogin')}
          </h1>
          <p className="mt-2 text-[0.82rem] leading-relaxed text-muted">
            {isRegister ? t('auth.page.leadRegister') : t('auth.page.leadLogin')}
          </p>

          {banNotice !== null && (
            <div role="alert" className="mt-4 rounded-xl border border-danger/50 bg-phbg px-3.5 py-3 text-[0.78rem] leading-relaxed text-phfg">
              <p className="font-semibold">{t('auth.ban.title')}</p>
              <p className="mt-1">
                {banNotice ? t('auth.ban.reason', { reason: banNotice }) : t('auth.ban.contact')}
              </p>
            </div>
          )}

          <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
            {isRegister && (
              <Field id="name" label={t('auth.fields.name')} error={errors.name}>
                <input
                  id="name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  value={form.name}
                  onChange={update('name')}
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? 'name-error' : undefined}
                  placeholder={t('auth.fields.namePlaceholder')}
                  className={inputClass(Boolean(errors.name))}
                />
              </Field>
            )}

            <Field id="email" label={t('auth.fields.email')} error={errors.email}>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                value={form.email}
                onChange={update('email')}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'email-error' : undefined}
                placeholder="name@email.com"
                className={inputClass(Boolean(errors.email))}
              />
            </Field>

            <Field
              id="password"
              label={t('auth.fields.password')}
              error={errors.password}
              hint={isRegister ? t('auth.fields.passwordHint') : undefined}
            >
              <div className="relative">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                  value={form.password}
                  onChange={update('password')}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? 'password-error' : undefined}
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
              {submitting
                ? (isRegister ? t('auth.buttons.registering') : t('auth.buttons.loggingIn'))
                : (isRegister ? t('auth.page.submitRegister') : t('auth.page.submitLogin'))}
            </button>
          </form>

          <p className="mt-5 text-center text-[0.8rem] text-muted">
            {isRegister ? t('auth.footer.hasAccount') : t('auth.footer.noAccount')}{' '}
            <Link
              to={isRegister ? '/login' : '/register'}
              state={location.state}
              className="font-semibold text-accent underline-offset-4 transition hover:underline"
            >
              {isRegister ? t('auth.footer.goLogin') : t('auth.footer.goRegister')}
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}
