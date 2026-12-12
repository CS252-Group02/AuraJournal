import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import NavigationIcon from './NavigationIcon.jsx';
import NewJournalButton from '../../features/journal/NewJournalButton.jsx';
import { activeDestination, NAVIGATION } from './navigation.js';

export default function Sidebar({ drawer = false, onClose, onNavigate, expanded: controlledExpanded, onExpandedChange }) {
  const [pinned, setPinned] = useState(false);
  const location = useLocation(), active = activeDestination(location);
  const expanded = drawer || (controlledExpanded ?? pinned);
  function link(item, nested = false, parent = false) {
    const current = active === item.label;
    return <Link to={item.to} aria-label={item.label} title={item.label}
      aria-current={current ? 'page' : undefined}
      className={`sidebar-link${nested ? ' sidebar-nested' : ''}${current ? ' is-active' : ''}${parent ? ' is-parent-active' : ''}`}
      onClick={event => {
        if (!event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onNavigate?.();
      }}><NavigationIcon name={item.icon} /><span className="sidebar-label">{item.label}</span></Link>;
  }
  return <aside className={`app-sidebar${drawer ? ' is-drawer' : ''}`} data-expanded={expanded}>
    <div className="sidebar-brand"><span aria-hidden="true">✦</span><span className="sidebar-label">AuraJournal</span></div>
    {drawer && <button type="button" className="sidebar-close" onClick={onClose} aria-label="Close navigation"><NavigationIcon name="close" /></button>}
    <NewJournalButton variant="sidebar" className={`sidebar-link sidebar-create${active === 'creation' ? ' is-active' : ''}`}
      title="New Journal" aria-current={active === 'creation' ? 'page' : undefined} onNavigate={onNavigate}>
      <NavigationIcon name="new" /><span className="sidebar-label">New Journal</span>
    </NewJournalButton>
    <nav aria-label="Main navigation"><ul>{NAVIGATION.map(item => {
      const parentActive = item.children?.some(child => child.label === active);
      return <li key={item.label} data-active={active === item.label || parentActive || undefined}>
        {link(item, false, parentActive)}
        {item.children && <ul aria-label={item.label}>{item.children.map(child => <li key={child.label}>{link(child, true)}</li>)}</ul>}
      </li>;
    })}</ul></nav>
    <div className="sidebar-utilities">{link({ to: '/settings', label: 'Settings', icon: 'settings' })}</div>
    {!drawer && <button type="button" className="sidebar-pin" aria-label={expanded ? 'Collapse navigation' : 'Expand navigation'}
      aria-pressed={expanded} aria-expanded={expanded} onClick={() => { setPinned(!expanded); onExpandedChange?.(!expanded); }}><NavigationIcon name="expand" />
      <span className="sidebar-label">Collapse navigation</span></button>}
  </aside>;
}
