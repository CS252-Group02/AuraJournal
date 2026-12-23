import { internalDestination, locationDestination } from '../../lib/internalDestination.js';
import { pageScrollTop } from '../../lib/pageScroll.js';

export const CONTEXT_LIFETIME = 24 * 60 * 60 * 1000;
const BROWSING = new Set(['/', '/history', '/dashboard', '/reflection', '/memories']);

export function destinationLabel(to) {
  const url = new URL(to, 'https://aurajournal.invalid');
  if (url.pathname === '/') return 'Today';
  if (url.pathname.startsWith('/journal/day/')) return 'Day review';
  if (url.pathname === '/dashboard') return 'History';
  if (url.pathname === '/memories' || url.searchParams.get('section') === 'pixels') return 'Moments in Pixels';
  if (url.pathname === '/reflection') return 'Weekly Reflection';
  if (url.pathname.startsWith('/reflection-chat')) return 'Reflection Chat';
  return 'History';
}

export function resolveJournalOrigin(value, userId, now = Date.now()) {
  if (!userId || !value || value.userId !== userId || !Number.isFinite(value.at) ||
      value.at > now || now - value.at >= CONTEXT_LIFETIME) return null;
  const to = internalDestination(value.to);
  if (!to) return null;
  const path = to.split(/[?#]/)[0];
  if (!BROWSING.has(path) && !/^\/reflection-chat(?:\/|$)/.test(path) && !/^\/journal\/day\/\d{4}-\d{2}-\d{2}$/.test(path) && !(/^\/journal\/[^/]+$/.test(path) && new URL(to, 'https://aurajournal.invalid').searchParams.get('discuss') === '1')) return null;
  // Carry one History ancestor so entry -> day -> History can restore the view.
  // Copy only primitive fields before validation; never retain an arbitrary chain.
  const parent = value.history;
  const history = parent && resolveJournalOrigin({ to: parent.to, userId: parent.userId, at: parent.at, scroll: parent.scroll }, userId, now);
  return { to, userId, at: value.at,
    scroll: Number.isFinite(value.scroll) && value.scroll >= 0 ? Math.min(value.scroll, 1000000) : 0,
    ...(history?.to.split('?')[0] === '/history' ? { history } : {}) };
}

export function journalOrigin(location, userId, { to = locationDestination(location), scroll = pageScrollTop() } = {}) {
  // A filtered Journal reached through a recap can keep the recap as its source.
  const contextual = location.pathname === '/reflection' || location.pathname.startsWith('/journal/day/') || new URLSearchParams(location.search).get('discuss') === '1';
  const source = resolveJournalOrigin(location.state?.journalOrigin, userId);
  const inherited = contextual ? null : source;
  const history = source?.to.split('?')[0] === '/history' ? source : source?.history;
  return resolveJournalOrigin(inherited || { to, userId, scroll, at: Date.now(), ...(contextual && history ? { history } : {}) }, userId);
}

export function journalReturn(state, userId) {
  const origin = resolveJournalOrigin(state?.journalOrigin, userId);
  return { to: origin?.to || '/history', label: `Back to ${destinationLabel(origin?.to || '/history')}`,
    state: origin ? { journalRestore: origin, ...(origin.history ? { journalOrigin: origin.history } : {}) } : null };
}
