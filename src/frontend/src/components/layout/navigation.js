import { useLayoutEffect } from 'react';
import { useOutletContext } from 'react-router-dom';

// Register before BrowserRouter mounts. A listener installed by a route can run
// after the router has already handled a POP and unmounted that route's guard.
let popNavigationGuard = null;
globalThis.addEventListener?.('popstate', event => popNavigationGuard?.(event), true);

export function registerPopNavigationGuard(callback) {
  popNavigationGuard = callback;
  return () => { if (popNavigationGuard === callback) popNavigationGuard = null; };
}

export function navigationMode(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/';
  return {
    // Today owns its prominent action. Editors, recording, chat and Settings
    // are focused workflows; saved detail can become an editor in place.
    floatingRecord: ['/dashboard', '/history', '/reflection', '/memories'].includes(path),
  };
}

export const NAVIGATION = [
  { to: '/', label: 'Today', icon: 'main' },
  { to: '/history', label: 'History', icon: 'history' },
  { to: '/reflection', label: 'Reflect', icon: 'pixels' },
];

export function activeDestination(location) {
  const path = location.pathname.replace(/\/+$/, '') || '/';
  if (['/record', '/journal/new'].includes(path)) return 'creation';
  if (path === '/history' || /^\/journal\//.test(path)) return 'History';
  if (path === '/memories' || (path === '/reflection' && new URLSearchParams(location.search).get('section') === 'pixels')) return 'Reflect';
  if (path === '/dashboard') return 'History';
  if (path === '/reflection') return 'Reflect';
  if (/^\/reflection-chat(?:\/|$)/.test(path)) return 'Reflect';
  if (path === '/settings') return 'Settings';
  return path === '/' ? 'Today' : null;
}

// BrowserRouter remains the router. Guard only same-tab departures through links;
// native reload/close protection stays with the page's existing beforeunload hook.
export function shouldGuardLink(event, link, location) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
      !link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return false;
  const destination = new URL(link.href, location.href);
  return destination.origin === location.origin &&
    (destination.pathname !== location.pathname || destination.search !== location.search);
}

export function useNavigationGuard(guard) {
  const shell = useOutletContext();
  const register = shell?.registerNavigationGuard;
  useLayoutEffect(() => guard ? register?.(guard) : undefined, [register, guard]);
  return Boolean(register);
}
