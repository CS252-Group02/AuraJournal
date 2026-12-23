import { useLayoutEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import { BOOK_TABS, bookTabIndex } from './bookPages.js';
import { parseDateKey } from '../../lib/localDate.js';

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

export const NAVIGATION = BOOK_TABS;

// Only the selected week travels between the weekly page and its conversations.
export function weekSearch(search) {
  const week = new URLSearchParams(search).get('week');
  return parseDateKey(week) ? `?week=${week}` : '';
}

export function sectionPath(to, location) {
  if (to === '/reflection' && /^\/reflection(?:-chat)?(?:\/|$)/.test(location.pathname)) {
    return to + weekSearch(location.search);
  }
  return to;
}

export function activeDestination(location) {
  const path = location.pathname.replace(/\/+$/, '') || '/';
  if (['/record', '/journal/new'].includes(path)) return 'creation';
  if (path === '/settings') return 'Settings';
  const tab = BOOK_TABS[bookTabIndex(path)];
  return tab ? (tab.name || tab.label) : null;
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
