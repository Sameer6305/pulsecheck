/**
 * Keeps track of who is logged in.
 *
 * status: 'loading'        a token exists and we are asking the API who it belongs to
 *         'authenticated'  user is set
 *         'anonymous'      no valid session
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import * as authApi from '../api/auth';
import { AUTH_EXPIRED_EVENT, tokenStorage } from '../api/client';
import { AuthContext } from './auth-context';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState(() => (tokenStorage.get() ? 'loading' : 'anonymous'));
  const [notice, setNotice] = useState(null);

  // On page load, turn a stored token back into a user (or discard it if it is no longer valid).
  useEffect(() => {
    if (!tokenStorage.get()) return undefined;
    let cancelled = false;
    authApi
      .me()
      .then((data) => {
        if (cancelled) return;
        setUser(data.user);
        setStatus('authenticated');
      })
      .catch(() => {
        if (cancelled) return;
        tokenStorage.clear();
        setStatus('anonymous');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // The axios interceptor fires this when any request comes back 401 (expired or revoked token).
  useEffect(() => {
    const onExpired = (event) => {
      setUser(null);
      setStatus('anonymous');
      setNotice(event.detail || 'Your session has ended. Please log in again.');
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
  }, []);

  const startSession = useCallback(({ user: nextUser, token }) => {
    tokenStorage.set(token);
    setUser(nextUser);
    setStatus('authenticated');
    setNotice(null);
  }, []);

  const login = useCallback(
    async (credentials) => startSession(await authApi.login(credentials)),
    [startSession],
  );

  const register = useCallback(
    async (details) => startSession(await authApi.register(details)),
    [startSession],
  );

  const logout = useCallback(() => {
    tokenStorage.clear();
    setUser(null);
    setStatus('anonymous');
  }, []);

  const value = useMemo(
    () => ({ user, status, notice, login, register, logout }),
    [user, status, notice, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
