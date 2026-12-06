import { useLayoutEffect, useRef } from 'react';
import { registerPopNavigationGuard, useNavigationGuard } from '../../components/layout/navigation.js';

export function useJournalNavigationGuard(confirmLeave, hasWork, { enabled = true } = {}) {
  const confirm = useRef(confirmLeave);
  confirm.current = confirmLeave;
  useNavigationGuard(enabled ? confirmLeave : null);
  useLayoutEffect(() => {
    if (!enabled) return;
    // BrowserRouter supplies an index for same-document history entries. Capture
    // rejected POPs before its listener runs, then restore the prior index.
    let index = window.history.state?.idx ?? 0;
    let restoring = false;
    function pop(event) {
      const next = event.state?.idx;
      if (typeof next !== 'number') return; // Full document departure: beforeunload.
      if (restoring) {
        event.stopImmediatePropagation();
        if (next === index) restoring = false;
        else window.history.go(index - next);
        return;
      }
      const delta = index - next;
      if (delta && !confirm.current()) {
        event.stopImmediatePropagation();
        restoring = true;
        window.history.go(delta);
      } else index = next;
    }
    return registerPopNavigationGuard(pop);
  }, [enabled]);
  useLayoutEffect(() => {
    if (!enabled || !hasWork) return;
    function warn(event) { event.preventDefault(); event.returnValue = ''; }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasWork, enabled]);
}
