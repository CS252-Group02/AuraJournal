import { useEffect, useLayoutEffect, useState } from 'react';

export default function ChatComposer({ state, locale, onLocale, onDraft, onSend, onReload, inputRef,
  placeholder = 'Ask about your saved journals', children }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!state.retryAt) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [state.retryAt]);
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    function sizeInput() {
      input.style.height = 'auto';
      input.style.height = `${input.scrollHeight}px`;
    }
    sizeInput();
    window.addEventListener('resize', sizeInput);
    return () => window.removeEventListener('resize', sizeInput);
  }, [inputRef, state.draft]);
  const waiting = state.retryAt > now;
  const busy = state.creating || state.sending;
  const disabled = busy || state.deleting || state.needsRefresh || state.refreshing || state.accessPending || !state.draft.trim() || state.draft.length > 2000 || waiting;
  return <form className="chat-composer" onSubmit={event => { event.preventDefault(); if (!disabled) onSend(locale); }}>
    <label htmlFor="chat-draft" className="visually-hidden">Your message</label>
    <div className="chat-composer-box">
      <textarea ref={inputRef} id="chat-draft" value={state.draft} maxLength={2000} rows={1} readOnly={busy}
        aria-describedby="chat-journal-note" placeholder={placeholder} onChange={event => onDraft(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
            event.preventDefault(); if (!disabled) onSend(locale);
          }
        }} />
      <button className="aj-btn chat-send" type="submit" disabled={disabled}>
        {state.creating ? 'Starting…' : state.sending ? 'Sending…' : state.retry ? 'Retry message' : 'Send'}
      </button>
    </div>
    <div className="chat-composer-actions">
      <label>Reply language <select aria-label="Reply language" value={locale} disabled={busy} onChange={event => onLocale(event.target.value)}>
        <option value="en">English</option><option value="vi">Tiếng Việt</option>
      </select></label>
      {state.draft.length >= 1800 && <span>{state.draft.length}/2000</span>}
      {children}
    </div>
    {state.error && <p className="chat-composer-error" role="alert">{state.error}</p>}
    {state.needsRefresh && <button className="aj-btn aj-btn-quiet chat-reload" type="button" disabled={state.refreshing} onClick={onReload}>Reload conversation</button>}
    {waiting && <p role="status">Try again in {Math.ceil((state.retryAt - now) / 1000)} seconds.</p>}
    {state.creating && <span className="visually-hidden" role="status">Starting conversation…</span>}
  </form>;
}
