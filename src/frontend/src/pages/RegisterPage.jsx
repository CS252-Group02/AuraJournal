import { useState } from 'react';
import AuthLayout, { authError, Field, SwitchLink } from '../auth/AuthLayout.jsx';
import { useAuth } from '../auth/Auth.jsx';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Register() {
  const [form, setForm] = useState({ email: '', password: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const { authenticate } = useAuth();
  const [errors, setErrors] = useState({});

  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const next = {};
    if (!EMAIL.test(form.email.trim())) next.email = 'Enter a valid email.';
    if ([...form.password].length < 15 || [...form.password].length > 128) next.password = 'Use 15–128 characters.';
    if (form.confirm !== form.password) next.confirm = 'Passwords do not match.';
    setMessage('');
    setErrors(next);

    if (Object.keys(next).length > 0) {
      event.currentTarget.elements.namedItem(Object.keys(next)[0]).focus();
      return;
    }

    setBusy(true);
    try {
      await authenticate('register', { email: form.email, password: form.password });
    } catch (error) {
      setMessage(authError(error.status));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout tagline="Where every emotion finds its color.">
      <form className="login-form" onSubmit={submit} noValidate>
        <h1 className="visually-hidden">Create account</h1>

        <Field id="email" label="Email address" placeholder="you@example.com" type="email" autoComplete="email" value={form.email} onChange={set('email')} error={errors.email} />
        <p className="login-hint">Use 15–128 characters and avoid common passwords.</p>
        <Field id="password" label="Password" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} error={errors.password} />
        <Field id="confirm" label="Confirm password" type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} error={errors.confirm} />

        <p role="alert" className="login-error login-message">{message}</p>
        <button type="submit" className="login-button" disabled={busy}>{busy ? 'Creating account…' : 'Register'}</button>
        <SwitchLink text="Have an account?" to="/login" label="Log in" />
      </form>
    </AuthLayout>
  );
}
