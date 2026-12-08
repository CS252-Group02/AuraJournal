import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { resolveJournalOrigin } from '../../features/journal/journalNavigation.js';
import { locationDestination } from '../../lib/internalDestination.js';

export function useNavigationScroll(userId) {
  const location = useLocation(), type = useNavigationType();
  const positions = useRef(new Map());
  useLayoutEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => { window.history.scrollRestoration = previous; };
  }, []);
  useLayoutEffect(() => {
    const key = `${userId}:${location.key}`;
    const restore = resolveJournalOrigin(location.state?.journalRestore, userId);
    const explicit = restore?.to === locationDestination(location) ? restore.scroll : null;
    const target = type === 'POP' && positions.current.has(key) ? positions.current.get(key) : explicit;
    // Filter and calendar URL changes keep the reader's position.
    if (type !== 'REPLACE' || target !== null) window.scrollTo(0, target || 0);
    // Capture while the source DOM still exists. Reading scrollY in cleanup can
    // see a clamped value after React has replaced a long list with a short page.
    const capture = () => positions.current.set(key, window.scrollY);
    window.addEventListener('scroll', capture, { passive: true });
    let observer, timer;
    const stop = () => { observer?.disconnect(); clearTimeout(timer); };
    if (target > 0) {
      // Lists arrive asynchronously. Retry when content grows, until the user
      // takes over or a bounded wait expires; never steal a later manual scroll.
      observer = new ResizeObserver(() => {
        window.scrollTo(0, target);
        if (document.documentElement.scrollHeight - window.innerHeight >= target) stop();
      });
      observer.observe(document.getElementById('app-content'));
      timer = setTimeout(stop, 3000);
    } else if (location.hash === '#pixel-memories-heading') {
      observer = new ResizeObserver(() => {
        const heading = document.getElementById('pixel-memories-heading');
        if (heading) { heading.scrollIntoView({ block: 'start' }); stop(); }
      });
      observer.observe(document.getElementById('app-content'));
      timer = setTimeout(stop, 3000);
    }
    const events = ['wheel', 'touchstart', 'keydown'];
    events.forEach(event => window.addEventListener(event, stop, { passive: true }));
    return () => {
      window.removeEventListener('scroll', capture);
      if (positions.current.size > 100) positions.current.delete(positions.current.keys().next().value);
      stop(); events.forEach(event => window.removeEventListener(event, stop));
    };
  }, [userId, location.key]);
}
