import { Link, useLocation } from 'react-router-dom';
import NavigationIcon from '../../components/layout/NavigationIcon.jsx';
import JournalLink from '../journal/JournalLink.jsx';

export default function RecordMethod() {
  const location = useLocation();
  return <nav className="bk-seg journal-editor-method" aria-label="Journal method">
    <JournalLink to="/journal/new"><NavigationIcon name="write" />Write</JournalLink>
    <Link to={`${location.pathname}${location.search}`} state={location.state} aria-current="page"><NavigationIcon name="microphone" />Record</Link>
  </nav>;
}
