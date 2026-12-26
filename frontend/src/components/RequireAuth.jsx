import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import BrandMark from './BrandMark.jsx';
import { useAuth } from '../context/AuthContext.jsx';

/** Loading layar penuh saat token sedang diverifikasi (mis. setelah refresh). */
export function AuthLoading({ label = 'Checking your sign-in session…' }) {
  return (
    <div className="flex min-h-[60vh] w-full flex-col items-center justify-center gap-3 px-6">
      <BrandMark className="h-10 w-10 animate-pulse text-fg" />
      <p className="text-[0.8rem] text-muted">{label}</p>
    </div>
  );
}

/**
 * Guard rute: user yang belum login otomatis diarahkan ke /login.
 *
 * Redirect dilakukan lewat effect satu kali (bukan `<Navigate>` dengan objek
 * `state` baru tiap render) supaya tidak memicu loop navigasi saat halaman
 * sedang dianimasikan keluar oleh AnimatePresence.
 */
export default function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const redirectedFrom = useRef(null);
  const target = `${location.pathname}${location.search || ''}`;

  useEffect(() => {
    if (loading || user) return;
    // Sudah diarahkan ke /login oleh handler lain (mis. tombol Logout).
    if (typeof window !== 'undefined' && ['/login', '/register'].includes(window.location.pathname)) return;
    if (redirectedFrom.current === target) return;
    redirectedFrom.current = target;
    navigate('/login', { replace: true, state: { from: target } });
  }, [loading, user, target, navigate]);

  if (loading) return <AuthLoading />;
  if (!user) return <AuthLoading label="Redirecting to the sign-in page…" />;
  return children;
}
