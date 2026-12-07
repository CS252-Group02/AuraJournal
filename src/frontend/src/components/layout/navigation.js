import { useLayoutEffect } from 'react';
import { matchPath, useOutletContext } from 'react-router-dom';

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
    record: path === '/record',
    floatingRecord: ['/dashboard', '/history', '/memories', '/reflection'].includes(path) ||
      (path !== '/journal/new' && Boolean(matchPath('/journal/:id', path))),
  };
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
