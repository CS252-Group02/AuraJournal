import { useId, useLayoutEffect, useRef, useState } from 'react';
import JournalLink from './JournalLink.jsx';
import NavigationIcon from '../../components/layout/NavigationIcon.jsx';
import { usePreferences } from '../settings/usePreferences.js';

const METHODS = [
  { to: '/record', label: 'Record a journal', method: 'voice', icon: 'microphone' },
  { to: '/journal/new', label: 'Write a journal', method: 'writing', icon: 'history' },
];

// Real links preserve contextual return navigation and native new-tab behavior.
// The nonmodal native popover also works inside the navigation drawer's top layer.
export default function NewJournalButton({ className = 'aj-btn', children = 'New Journal',
  variant = 'default', onNavigate, ...props }) {
  const [preferences] = usePreferences();
  const [open, setOpen] = useState(false);
  const panel = useRef(null), trigger = useRef(null);
  const id = useId(), description = useId();
  const preferred = METHODS.find(item => item.method === preferences.startWith) || METHODS[0];
  const methods = [preferred, ...METHODS.filter(item => item !== preferred)];

  function position() {
    const element = panel.current;
    if (!element?.matches(':popover-open')) return;
    const anchor = trigger.current.getBoundingClientRect();
    const bounds = element.getBoundingClientRect();
    element.style.left = `${Math.max(8, Math.min(anchor.right - bounds.width, innerWidth - bounds.width - 8))}px`;
    element.style.top = `${Math.max(8, anchor.bottom + bounds.height + 8 <= innerHeight
      ? anchor.bottom + 8 : anchor.top - bounds.height - 8)}px`;
  }
  useLayoutEffect(() => {
    if (!open) return;
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open]);

  function show() {
    panel.current.showPopover();
    position();
    panel.current.querySelector('a')?.focus({ preventScroll: true });
    setOpen(true);
  }
  function dismiss(restore = false) {
    panel.current?.hidePopover();
    setOpen(false);
    if (restore) trigger.current?.focus({ preventScroll: true });
  }
  function navigate(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    dismiss(); onNavigate?.();
  }

  return <div className={`journal-create journal-create--${variant}`} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) dismiss();
  }}>
    <JournalLink {...props} className={className} to={preferred.to} aria-label="New Journal"
      aria-describedby={description} onClick={navigate}>
      {variant === 'floating' ? <NavigationIcon name={preferred.icon} /> : children}
    </JournalLink>
    <span id={description} className="visually-hidden">{preferred.label} · preferred method</span>
    <button ref={trigger} className="journal-method-toggle" type="button" aria-label="Choose journaling method"
      title="Choose journaling method" aria-haspopup="dialog" aria-expanded={open} aria-controls={id}
      onClick={() => panel.current.matches(':popover-open') ? dismiss() : show()}
      onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault(); show();
        }
      }}>
      {variant === 'today' && <span>{preferred.method === 'voice' ? 'Record' : 'Write'} · Change method</span>}
      <NavigationIcon name="expand" />
    </button>
    <div ref={panel} id={id} popover="auto" role="dialog" aria-label="Choose journaling method"
      className="journal-method-popover" onToggle={event => setOpen(event.currentTarget.matches(':popover-open'))}
      onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(true); }
        const links = [...event.currentTarget.querySelectorAll('a')];
        const index = links.indexOf(document.activeElement);
        const next = { ArrowDown: (index + 1) % links.length, ArrowUp: (index + links.length - 1) % links.length,
          Home: 0, End: links.length - 1 }[event.key];
        if (next !== undefined) { event.preventDefault(); event.stopPropagation(); links[next]?.focus(); }
      }}>
      {methods.map(item => <JournalLink key={item.method} to={item.to} onClick={navigate}>
        <NavigationIcon name={item.icon} /><span>{item.label}</span>
        {item === preferred && <small>Preferred</small>}
      </JournalLink>)}
    </div>
  </div>;
}
