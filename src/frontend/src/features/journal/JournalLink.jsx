import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.js';
import { journalOrigin } from './journalNavigation.js';

// Keep a real href for browser/new-tab behavior. Capture scroll at activation,
// after the shell's capture-phase unsaved-work guard has accepted the click.
export default function JournalLink({ to, state, originTo, onClick, children, ...props }) {
  const location = useLocation(), navigate = useNavigate(), auth = useAuth();
  const context = () => ({ ...state, journalOrigin: journalOrigin(location, auth?.user?.id, { to: originTo }) });
  return <Link {...props} to={to} state={context()} onClick={event => {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
        (props.target && props.target !== '_self') || props.download) return;
    event.preventDefault();
    navigate(to, { state: context() });
  }}>{children}</Link>;
}
