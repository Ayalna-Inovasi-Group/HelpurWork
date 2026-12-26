import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, clearToken, getToken, setToken } from '../lib/api.js';

/**
 * AuthContext — menyimpan token JWT di localStorage dan profil user yang login.
 * Saat aplikasi dimuat ulang, token diverifikasi lewat GET /api/auth/me sehingga
 * user tetap login tanpa perlu memasukkan kredensial lagi.
 */

const AuthContext = createContext({
  user: null,
  token: null,
  loading: true,
  login: async () => {},
  register: async () => {},
  logout: () => {},
});

export function AuthProvider({ children }) {
  const [token, setTokenState] = useState(() => getToken());
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(getToken()));

  useEffect(() => {
    if (!token) {
      setUser(null);
      setLoading(false);
      return undefined;
    }

    let alive = true;
    setLoading(true);
    api.me()
      .then((data) => {
        if (alive) setUser(data.user || null);
      })
      .catch(() => {
        if (!alive) return;
        clearToken();
        setTokenState(null);
        setUser(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => { alive = false; };
  }, [token]);

  const applySession = useCallback((data) => {
    setToken(data.token);
    setTokenState(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const login = useCallback(async ({ email, password }) => {
    const data = await api.login({ email, password });
    return applySession(data);
  }, [applySession]);

  const register = useCallback(async ({ name, email, password }) => {
    const data = await api.register({ name, email, password });
    return applySession(data);
  }, [applySession]);

  const logout = useCallback(() => {
    clearToken();
    setTokenState(null);
    setUser(null);
  }, []);

  // Token kedaluwarsa / ditolak server → bersihkan state agar guard redirect ke /login.
  useEffect(() => {
    const handler = () => {
      clearToken();
      setTokenState(null);
      setUser(null);
    };
    window.addEventListener('helpurwork:unauthorized', handler);
    return () => window.removeEventListener('helpurwork:unauthorized', handler);
  }, []);

  const value = useMemo(
    () => ({ user, token, loading, login, register, logout }),
    [user, token, loading, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
