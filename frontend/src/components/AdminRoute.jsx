import { useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { AuthLoading } from './RequireAuth.jsx';

/** Halaman 403 untuk user biasa yang mencoba membuka rute khusus admin. */
export function Forbidden() {
  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col items-start gap-4 px-5 py-20 sm:px-6">
      <p className="font-display text-[3.2rem] leading-none text-accent">403</p>
      <h1 className="text-3xl leading-tight sm:text-[2.2rem]">Access denied.</h1>
      <p className="max-w-lg text-[0.9rem] leading-relaxed text-muted">
        This page is for admins only. Your account is signed in as a regular user, so the admin dashboard and
        server statistics cannot be opened from here.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Link
          to="/"
          className="rounded-pill bg-primary px-5 py-2.5 text-sm font-medium text-primaryfg transition hover:opacity-90"
        >
          Back to home
        </Link>
        <Link
          to="/workspace"
          className="rounded-pill border border-line px-5 py-2.5 text-sm font-medium text-muted transition hover:border-accent hover:text-accent"
        >
          Open workspace
        </Link>
      </div>
    </section>
  );
}

/**
 * Guard rute admin: belum login → /login, user biasa → halaman 403.
 * Dipakai untuk `/admin` dan `/stats`.
 * Redirect memakai effect satu kali agar tidak loop saat transisi halaman.
 */
export default function AdminRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const redirectedFrom = useRef(null);
  const target = `${location.pathname}${location.search || ''}`;

  useEffect(() => {
    if (loading || user) return;
    if (typeof window !== 'undefined' && ['/login', '/register'].includes(window.location.pathname)) return;
    if (redirectedFrom.current === target) return;
    redirectedFrom.current = target;
    navigate('/login', { replace: true, state: { from: target } });
  }, [loading, user, target, navigate]);

  if (loading) return <AuthLoading label="Checking access rights…" />;
  if (!user) return <AuthLoading label="Redirecting to the sign-in page…" />;
  if (user.role !== 'admin') return <Forbidden />;
  return children;
}
