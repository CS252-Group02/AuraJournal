import { Link, useLocation } from 'react-router-dom';
import NavigationIcon from './NavigationIcon.jsx';
import NewJournalButton from '../../features/journal/NewJournalButton.jsx';
import { RECAP_TAB } from './bookPages.js';
import { activeDestination, NAVIGATION, sectionPath } from './navigation.js';

export default function Sidebar({ onClose, onNavigate }) {
  const location = useLocation(), active = activeDestination(location);
  function link(item, nested = false, parent = false) {
    const name = item.name || item.label;
    const current = active === name;
    return <Link to={sectionPath(item.to, location)} aria-label={name} title={name}
      aria-current={current ? 'page' : undefined}
      className={`sidebar-link${nested ? ' sidebar-nested' : ''}${current ? ' is-active' : ''}${parent ? ' is-parent-active' : ''}`}
      onClick={event => {
        if (!event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onNavigate?.();
      }}><NavigationIcon name={item.icon} /><span className="sidebar-label">{item.label}</span></Link>;
  }
  return <aside className="app-sidebar is-drawer">
    <div className="sidebar-brand"><span aria-hidden="true">✦</span><span className="sidebar-label">AuraJournal</span></div>
    <button type="button" className="sidebar-close" onClick={onClose} aria-label="Close navigation"><NavigationIcon name="close" /></button>
    <NewJournalButton variant="sidebar" className={`sidebar-link sidebar-create${active === 'creation' ? ' is-active' : ''}`}
      title="New Journal" aria-current={active === 'creation' ? 'page' : undefined} onNavigate={onNavigate}>
      <NavigationIcon name="new" /><span className="sidebar-label">New Journal</span>
    </NewJournalButton>
    <nav aria-label="Main navigation"><ul>{NAVIGATION.map(item => {
      const name = item.name || item.label;
      const parentActive = item.children?.some(child => (child.name || child.label) === active);
      return <li key={item.label} data-active={active === name || parentActive || undefined}>
        {link(item, false, parentActive)}
        {item.children && <ul aria-label={item.label}>{item.children.map(child => <li key={child.label}>{link(child, true)}</li>)}</ul>}
      </li>;
    })}
      <li><Link to={RECAP_TAB.to} aria-label={RECAP_TAB.name || RECAP_TAB.label} title={RECAP_TAB.name || RECAP_TAB.label} className="sidebar-link"
        onClick={event => {
          if (!event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onNavigate?.();
        }}><span aria-hidden="true">✦</span><span className="sidebar-label">{RECAP_TAB.label}</span></Link></li>
    </ul></nav>
    <div className="sidebar-utilities">{link({ to: '/settings', label: 'Settings', icon: 'settings' })}</div>
  </aside>;
}
