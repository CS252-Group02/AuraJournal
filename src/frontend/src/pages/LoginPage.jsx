import { useState } from 'react';
import AuthLayout, { authError, Field, SwitchLink } from '../auth/AuthLayout.jsx';
import { useAuth } from '../auth/Auth.jsx';
import { takeAccountDeletedNotice } from '../features/settings/accountData.js';

export default function Login() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [deleted] = useState(takeAccountDeletedNotice);
  const { authenticate } = useAuth();
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const next = {};
    if (!email.trim()) next.email = 'Enter your email.';
    if (!password) next.password = 'Enter your password.';
    setMessage('');
    setErrors(next);

    if (Object.keys(next).length > 0) {
      event.currentTarget.elements.namedItem(Object.keys(next)[0]).focus();
      return;
    }

    setBusy(true);
    try {
      await authenticate('login', { email, password });
    } catch (error) {
      setMessage(authError(error.status));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      <form className="login-form" onSubmit={submit} noValidate>
        <h1 className="login-title">Welcome back.</h1>
        <p className="login-subtitle">A little space for everything you feel.</p>
        {deleted && <p className="login-notice" role="status">Your account and journals were deleted.</p>}

        <Field
          id="email"
          label="Email address" placeholder="you@example.com"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={errors.email}
        />
        <Field
          id="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
        />

        <p role="alert" className="login-error login-message">{message}</p>
        <button type="submit" className="login-button" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
        <SwitchLink text="No account?" to="/register" label="Register" />
      </form>
    </AuthLayout>
  );
}
