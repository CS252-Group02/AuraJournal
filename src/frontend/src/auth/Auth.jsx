import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api, changeAuthEpoch } from '../lib/api.js';
import { createAuthContinuationStore } from './authContinuation.js';
import { AuthContext, useAuth } from './AuthContext.js';
export { useAuth } from './AuthContext.js';

export function AuthProvider({ children }) {
  const location = useLocation(), currentLocation = useRef(location); currentLocation.current = location;
  const [user, setUser] = useState(null);
  const currentUser = useRef(null);
  const [continuation, setContinuation] = useState(null);
  const [intentionalLogout, setIntentionalLogout] = useState(false);
  const [continuations] = useState(createAuthContinuationStore);
  const [loading, setLoading] = useState('Loading your account…');
  const [error, setError] = useState('');
  const loggingOut = useRef(false);

  useEffect(() => {
    if (user && !['/login', '/register'].includes(location.pathname)) setContinuation(null);
  }, [user, location.pathname]);

  useEffect(() => {
    let active = true;
    function unauthorized() {
      if (loggingOut.current) return;
      continuations.capture(currentLocation.current, currentUser.current?.id);
      currentUser.current = null;
      changeAuthEpoch();
      setUser(null);
    }
    window.addEventListener('aurajournal:unauthorized', unauthorized);
    api('/api/auth/me')
      .then((value) => { if (active) {
        currentUser.current = value;
        setContinuation(continuations.take(value.id));
        continuations.rememberAccount(value.id); setUser(value);
      } })
      .catch((failure) => {
        if (active && failure.status !== 401) setError('Could not reach AuraJournal. Check the API and database, then retry.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => {
      active = false;
      window.removeEventListener('aurajournal:unauthorized', unauthorized);
    };
  }, []);

  async function authenticate(action, credentials) {
    const account = await api(`/api/auth/${action}`, { method: 'POST', body: credentials });
    setContinuation(continuations.take(account.id));
    continuations.rememberAccount(account.id);
    currentUser.current = account; setIntentionalLogout(false);
    changeAuthEpoch();
    setUser(account);
    return account;
  }

  async function logout() {
    if (loggingOut.current) return;
    loggingOut.current = true;
    continuations.clear(); setContinuation(null); setIntentionalLogout(true); currentUser.current = null;
    changeAuthEpoch();
    setLoading('Logging out…');
    setUser(null);
    setError('');
    try {
      await api('/api/auth/logout', { method: 'POST', body: {} });
    } catch {
      setError('Logout could not be confirmed by the server. Retry before leaving this browser.');
    } finally {
      loggingOut.current = false;
      setLoading(false);
    }
  }

  if (loading) return <main className="page" role="status">{loading}</main>;
  if (error) return (
    <main className="page" role="alert">
      <p>{error}</p>
      <button onClick={() => window.location.reload()}>Retry connection</button>
      <button onClick={logout}>Retry logout</button>
    </main>
  );
  return <AuthContext.Provider value={{ user, authenticate, logout, continuation, intentionalLogout,
    rememberDestination: location => continuations.capture(location) }}>{children}</AuthContext.Provider>;
}

export function PrivatePage({ children }) {
  const { user, rememberDestination, intentionalLogout } = useAuth();
  const location = useLocation();
  useLayoutEffect(() => {
    if (!user && !intentionalLogout) rememberDestination(location);
  }, [user, intentionalLogout, location]);
  return user ? children : <Navigate to="/login" replace />;
}

export function GuestPage({ children }) {
  const { user, continuation } = useAuth();
  return user ? <Navigate to={continuation?.to || '/'} state={continuation?.state} replace /> : children;
}
