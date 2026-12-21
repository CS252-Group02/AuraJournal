import { Link, useLocation } from 'react-router-dom';
import NavigationIcon from '../../components/layout/NavigationIcon.jsx';
import { handleJournalMethodKey } from './journalMethodNavigation.js';
import JournalLink from './JournalLink.jsx';

export default function JournalMethodSwitch() {
  const location = useLocation();
  const writing = location.pathname.replace(/\/+$/, '') === '/journal/new';
  const current = `${location.pathname}${location.search}`;

  return <nav className="bk-seg journal-editor-method" aria-label="Journal method" onKeyDown={handleJournalMethodKey}>
    {writing
      ? <Link to={current} state={location.state} aria-current="page"><NavigationIcon name="write" />Write</Link>
      : <JournalLink to="/journal/new"><NavigationIcon name="write" />Write</JournalLink>}
    {writing
      ? <JournalLink to="/record"><NavigationIcon name="microphone" />Record</JournalLink>
      : <Link to={current} state={location.state} aria-current="page"><NavigationIcon name="microphone" />Record</Link>}
  </nav>;
}
