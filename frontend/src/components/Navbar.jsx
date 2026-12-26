import { Link, NavLink, useNavigate } from 'react-router-dom';
import BrandMark from './BrandMark.jsx';
import LanguageToggle from './LanguageToggle.jsx';
import ThemeToggle from './ThemeToggle.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useLang } from '../context/LanguageContext.jsx';
import { initialsOf } from '../lib/format.js';

const ADMIN_LINKS = [
  { to: '/admin', labelKey: 'nav.admin', shortKey: 'nav.adminShort' },
  { to: '/stats', labelKey: 'nav.stats', shortKey: 'nav.statsShort' },
];

function LogoutIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 3.5H5.2A1.7 1.7 0 0 0 3.5 5.2v9.6a1.7 1.7 0 0 0 1.7 1.7H8M12.4 6.6 15.8 10l-3.4 3.4M15.4 10H8" />
    </svg>
  );
}

export default function Navbar({ onOpenAuth }) {
  const { user, logout } = useAuth();
  const { t } = useLang();
  const navigate = useNavigate();
  const links = user?.role === 'admin' ? ADMIN_LINKS : [];

  // "Masuk" / "Daftar" membuka popup AuthModal di Landing Page (fallback ke halaman /login).
  const openAuth = (mode) => {
    if (onOpenAuth) onOpenAuth(mode);
    else navigate(mode === 'register' ? '/register' : '/login');
  };

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-[1480px] items-center justify-between gap-1.5 px-3 sm:gap-3 sm:px-6">
        <Link to="/" className="group flex min-w-0 items-center gap-2 sm:gap-2.5" aria-label={t('nav.home')}>
          <BrandMark className="h-8 w-8 shrink-0 text-fg transition-transform duration-300 group-hover:-rotate-6 sm:h-9 sm:w-9" />
          <span className="hidden flex-col leading-none sm:flex">
            <span className="font-display text-[1.2rem] leading-none">HelpurWork</span>
            <span className="mt-1 text-[0.6rem] uppercase tracking-[0.22em] text-muted">{t('common.tagline')}</span>
          </span>
        </Link>

        <nav className="flex shrink-0 items-center gap-1 sm:gap-2" aria-label={t('nav.mainNav')}>
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) => [
                'relative rounded-pill px-2 py-2 text-[0.82rem] transition sm:px-3 sm:text-sm',
                isActive ? 'text-fg' : 'text-muted hover:text-fg',
              ].join(' ')}
            >
              {({ isActive }) => (
                <>
                  <span className="hidden sm:inline">{t(link.labelKey)}</span>
                  <span className="sm:hidden">{t(link.shortKey)}</span>
                  {isActive && <span className="absolute inset-x-3 -bottom-[3px] h-[2px] rounded-full bg-accent" />}
                </>
              )}
            </NavLink>
          ))}

          {user && (
            <NavLink
              to="/workspace"
              className={({ isActive }) => [
                'rounded-pill border px-2.5 py-1.5 text-[0.74rem] font-semibold transition sm:px-3.5 sm:text-[0.8rem]',
                isActive
                  ? 'border-accent bg-accent text-white'
                  : 'border-accent/60 bg-accent/10 text-accent hover:bg-accent hover:text-white',
              ].join(' ')}
            >
              {t('nav.workspace')}
            </NavLink>
          )}

          {user ? (
            <div className="flex items-center gap-1.5">
              <span className="hidden items-center gap-2 rounded-pill border border-line bg-surface px-2.5 py-1.5 md:flex">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blush text-[0.56rem] font-bold text-teal">
                  {initialsOf(user.name)}
                </span>
                <span className="max-w-[9rem] truncate text-[0.74rem] font-medium text-fg">{user.name}</span>
                {user.role === 'admin' && (
                  <span className="rounded-pill bg-accent/15 px-1.5 py-0.5 text-[0.5rem] font-bold uppercase tracking-[0.12em] text-accent">
                    {t('nav.adminBadge')}
                  </span>
                )}
              </span>
              <span
                className="flex h-8 w-8 items-center justify-center rounded-full bg-blush text-[0.58rem] font-bold text-teal md:hidden"
                title={user.name}
                aria-hidden="true"
              >
                {initialsOf(user.name)}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                title={t('nav.logoutTitle')}
                aria-label={t('nav.logout')}
                className="inline-flex items-center gap-1.5 rounded-pill border border-line px-2 py-1.5 text-[0.72rem] font-medium text-muted transition hover:border-accent hover:text-accent sm:px-2.5"
              >
                <LogoutIcon />
                <span className="hidden sm:inline">{t('nav.logout')}</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                onClick={() => openAuth('login')}
                className="rounded-pill bg-primary px-3 py-2 text-[0.74rem] font-semibold text-primaryfg transition hover:opacity-90 sm:px-3.5 sm:text-[0.78rem]"
              >
                {t('nav.signIn')}
              </button>
              <button
                type="button"
                onClick={() => openAuth('register')}
                className="rounded-pill border border-accent/60 bg-accent/10 px-3 py-2 text-[0.74rem] font-semibold text-accent transition hover:bg-accent hover:text-white sm:px-3.5 sm:text-[0.78rem] dark:border-blush/50 dark:bg-blush/10 dark:text-blush dark:hover:bg-blush dark:hover:text-teal"
              >
                {t('nav.signUp')}
              </button>
            </div>
          )}

          <LanguageToggle />
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
