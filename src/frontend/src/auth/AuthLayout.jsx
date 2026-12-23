import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import PolicyLinks from '../features/privacy/PolicyLinks.jsx';
import AppearanceToggle from '../theme/AppearanceToggle.jsx';
import FlyingPages from './FlyingPages.jsx';

export default function AuthLayout({ tagline, children }) {
  const heroRef = useRef(null);
  return <div className="login">
    <FlyingPages heroRef={heroRef} />
    <div className="login-hero" ref={heroRef}>
      <p className="login-brand">Aura <br />Journal</p>
      <p className="login-tagline">{tagline}</p>
    </div>
    <div className="login-card">
      <header className="login-header"><AppearanceToggle /></header>
      <main className="login-main">{children}</main>
      <footer><PolicyLinks /></footer>
    </div>
  </div>;
}

export function SwitchLink({ text, to, label }) {
  return <p className="login-switch">{text} <Link to={to}>{label}</Link></p>;
}

export function Field({ id, label, type, error, ...props }) {
  const [visible, setVisible] = useState(false);
  const password = type === 'password';
  return (
    <div className="login-field">
      <label htmlFor={id}>{label}</label>
      <div className="login-control">
        <input
          {...props}
          id={id}
          name={id}
          type={visible ? 'text' : type}
          className="login-input"
          required
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        {password && <button type="button" className="login-visibility"
          aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
          aria-controls={id} onClick={() => setVisible(!visible)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
            {visible && <path d="M3 3l18 18" />}
          </svg>
        </button>}
      </div>
      <p id={`${id}-error`} className="login-error" aria-live="polite">{error}</p>
    </div>
  );
}

export function authError(status) {
  switch (status) {
    case 401: return 'Invalid email or password.';
    case 409: return 'That email is already registered.';
    case 422: return 'Check your email and password.';
    case 429: return 'Too many attempts. Try again later.';
    default: return 'Could not connect. Please try again.';
  }
}
