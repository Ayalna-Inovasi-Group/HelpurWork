import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useCallback, useState } from 'react';
import { Link, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import AdminRoute from './components/AdminRoute.jsx';
import AuthModal from './components/AuthModal.jsx';
import Footer from './components/Footer.jsx';
import Navbar from './components/Navbar.jsx';
import RequireAuth from './components/RequireAuth.jsx';
import WarningBanner from './components/WarningBanner.jsx';
import { useAuth } from './context/AuthContext.jsx';
import { useLang } from './context/LanguageContext.jsx';
import { clearPendingPrompt } from './lib/promptHandoff.js';
import Admin from './pages/Admin.jsx';
import Auth from './pages/Auth.jsx';
import Landing from './pages/Landing.jsx';
import Stats from './pages/Stats.jsx';
import Workspace from './pages/Workspace.jsx';

function NotFound() {
  const { t } = useLang();
  return (
    <section className="mx-auto flex max-w-2xl flex-col items-start gap-4 px-6 py-24">
      <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">{t('notFound.code')}</p>
      <h1 className="text-4xl">{t('notFound.title')}</h1>
      <p className="text-muted">{t('notFound.body')}</p>
      <Link
        to="/workspace"
        className="mt-2 rounded-pill bg-primary px-5 py-2.5 text-sm font-medium text-primaryfg transition hover:opacity-90"
      >
        {t('notFound.cta')}
      </Link>
    </section>
  );
}

const AUTH_PATHS = ['/login', '/register'];

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const { user } = useAuth();
  const [authModal, setAuthModal] = useState({ open: false, mode: 'login' });
  const isWorkspace = location.pathname.startsWith('/workspace');
  const isAuthPage = AUTH_PATHS.includes(location.pathname);

  const openAuthModal = useCallback((mode = 'login') => {
    setAuthModal({ open: true, mode: mode === 'register' ? 'register' : 'login' });
  }, []);

  // Tutup manual (X / backdrop / Escape): teks prompt di Landing tetap ada di textarea,
  // tetapi handoff dibatalkan agar tidak terkirim otomatis saat login dari halaman lain.
  const closeAuthModal = useCallback(() => {
    setAuthModal((prev) => ({ ...prev, open: false }));
    clearPendingPrompt();
  }, []);

  // Login/daftar sukses → tutup modal, lalu Workspace auto-resume prompt tertunda.
  const handleAuthSuccess = useCallback(() => {
    setAuthModal({ open: false, mode: 'login' });
    navigate('/workspace');
  }, [navigate]);

  return (
    <div className="grain flex min-h-[100dvh] flex-col bg-bg text-fg">
      {!isAuthPage && <Navbar onOpenAuth={openAuthModal} />}
      {!isAuthPage && user && <WarningBanner />}
      <main className={isWorkspace ? 'flex min-h-0 flex-1' : 'flex-1'}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={location.pathname}
            className={isWorkspace ? 'flex min-h-0 w-full flex-1' : 'w-full'}
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
          >
            <Routes location={location}>
              <Route path="/login" element={<Auth mode="login" />} />
              <Route path="/register" element={<Auth mode="register" />} />
              <Route path="/" element={<Landing onOpenAuth={openAuthModal} />} />
              <Route path="/workspace" element={<RequireAuth><Workspace /></RequireAuth>} />
              <Route path="/workspace/:sessionId" element={<RequireAuth><Workspace /></RequireAuth>} />
              <Route path="/admin" element={<AdminRoute><Admin /></AdminRoute>} />
              <Route path="/stats" element={<AdminRoute><Stats /></AdminRoute>} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </motion.div>
        </AnimatePresence>
      </main>
      {!isWorkspace && !isAuthPage && <Footer />}

      <AuthModal
        open={authModal.open}
        mode={authModal.mode}
        onClose={closeAuthModal}
        onModeChange={(mode) => setAuthModal((prev) => ({ ...prev, mode }))}
        onSuccess={handleAuthSuccess}
      />
    </div>
  );
}
