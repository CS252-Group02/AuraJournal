import { useEffect, useId, useRef, useState } from 'react';
import JournalLink from './JournalLink.jsx';
import { usePreferences } from '../settings/usePreferences.js';

export default function NewJournalButton({ className = 'aj-btn', children = 'New Journal', onNavigate, ...props }) {
  const [preferences] = usePreferences();
  const [open, setOpen] = useState(false);
  const dialog = useRef(null), trigger = useRef(null);
  const heading = useId();
  const methods = [
    { to: '/journal/new', label: 'Write a journal', method: 'writing' },
    { to: '/record', label: 'Record a journal', method: 'voice' },
  ].sort((a, b) => Number(b.method === preferences.startWith) - Number(a.method === preferences.startWith));

  useEffect(() => {
    if (!open) return;
    const element = dialog.current;
    element.showModal();
    element.querySelector('a')?.focus();
    return () => { element.close(); trigger.current?.focus({ preventScroll: true }); };
  }, [open]);

  return <>
    <button {...props} ref={trigger} className={className} type="button" aria-label="New Journal"
      aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>{children}</button>
    <dialog ref={dialog} className="journal-method-dialog" aria-labelledby={heading}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === 'Escape') { event.preventDefault(); setOpen(false); }
      }}
      onClose={event => { event.stopPropagation(); setOpen(false); }}
      onCancel={event => { event.stopPropagation(); setOpen(false); }}
      onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <h2 id={heading}>New Journal</h2>
      <div className="journal-methods">{methods.map((item, index) => <JournalLink key={item.method} to={item.to}
        className={`aj-btn${index ? ' aj-btn-outline' : ''}`} onClick={event => {
          if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          setOpen(false); onNavigate?.();
        }}>{item.label}{index === 0 && <span className="journal-method-default">Preferred</span>}</JournalLink>)}</div>
      <button className="aj-btn aj-btn-quiet" type="button" onClick={() => setOpen(false)}>Cancel</button>
    </dialog>
  </>;
}
