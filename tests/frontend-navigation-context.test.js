import assert from 'node:assert/strict';
import test from 'node:test';
import { internalDestination } from '../src/frontend/src/lib/internalDestination.js';
import { CONTEXT_LIFETIME, journalOrigin, journalReturn, resolveJournalOrigin } from '../src/frontend/src/features/journal/journalNavigation.js';
import { createAuthContinuationStore } from '../src/frontend/src/auth/authContinuation.js';
import { activeDestination } from '../src/frontend/src/components/layout/navigation.js';

const now = Date.now(), userId = 'fictional-writer';
const origin = (to, extra = {}) => ({ to, userId, at: now, scroll: 560, ...extra });

test('continuations accept known internal routes and reject URL normalization, redirects and auth loops', () => {
  for (const path of ['/', '/history?q=coffee&sort=oldest&filter=ai&category=study', '/dashboard?month=2026-10&date=2026-10-12',
    '/reflection?week=2026-10-12&section=pixels#pixel-memories-heading', '/journal/entry-1', '/record?draft=record%3Atake-1',
    '/recap', '/recap/2026', '/memoir', '/memoir/2026', '/record/scenic?theme=campfire',
    '/reflection-chat/chat-1?week=2026-12-14', '/reflection-chat/chat-1', '/journal/new', '/journal/new?date=2026-12-16', '/settings']) assert.equal(internalDestination(path), path);
  for (const path of ['https://evil.test', '//evil.test', '/\\evil.test', '/login', '/register?next=/record',
    '/history/../login', '/%2f%2fevil.test', '/%68istory', '/history\n', '/history?q=%FF', '/history?q=%',
    '/memoir/9999', '/recap/foo', '/recap/2026/next', '/unknown', 'javascript:alert(1)', null, {}, '/journal/a/b']) assert.equal(internalDestination(path), null, String(path));
  assert.equal(internalDestination('/history?q=coffee&content=private&returnTo=https://evil.test'), '/history?q=coffee');
  assert.equal(internalDestination('/record?draft=other-user-text'), '/record');
  assert.equal(internalDestination('/record/scenic?theme=private&draft=text'), '/record/scenic');
  assert.equal(internalDestination('/reflection-chat?week=2026-02-30&message=secret'), '/reflection-chat');
  assert.equal(internalDestination('/recap/2026?redirect=private'), '/recap/2026');
  assert.equal(internalDestination('/reflection?message=private#arbitrary'), '/reflection');
});

test('journal returns retain URL-backed browsing state and use destination-specific labels', () => {
  for (const [to, label] of [['/', 'Today'], ['/history?q=coffee&sort=oldest&start=2026-01-01&filter=ai&category=study', 'History'],
    ['/dashboard?month=2026-10&date=2026-10-12', 'History'], ['/reflection?week=2026-10-12', 'Weekly Reflection'],
    ['/reflection?week=2026-10-12&section=pixels#pixel-memories-heading', 'Moments in Pixels'], ['/reflection-chat/chat-1', 'Reflection Chat']]) {
    const back = journalReturn({ journalOrigin: origin(to) }, userId);
    assert.equal(back.to, to); assert.equal(back.label, `Back to ${label}`); assert.equal(back.state.journalRestore.scroll, 560);
  }
});

test('context is account-bound, expires, rejects loops and falls back predictably for direct journal links', () => {
  for (const value of [null, origin('/journal/entry-1'), origin('/journal/new'), origin('/record'), origin('//evil.test'),
    origin('/history', { userId: 'another-account' }), origin('/history', { at: now - CONTEXT_LIFETIME }),
    origin('/history', { at: now + 60000 }), origin('/history', { at: 'yesterday' })]) {
    assert.equal(resolveJournalOrigin(value, userId, now), null);
    assert.deepEqual(journalReturn({ journalOrigin: value }, userId), { to: '/history', label: 'Back to History', state: null });
  }
  assert.equal(resolveJournalOrigin(origin('/history', { scroll: Infinity }), userId, now).scroll, 0);
});

test('links carry only validated context and preserve an inherited recap through a date-filtered collection', () => {
  const inherited = origin('/reflection?week=2026-10-12');
  const source = journalOrigin({ pathname: '/history', search: '?start=2026-10-12', state: { journalOrigin: inherited, draft: 'private' } }, userId);
  assert.deepEqual(source, inherited);
  assert.equal('draft' in source, false);
  const calendar = journalOrigin({ pathname: '/dashboard', search: '?month=2026-09' }, userId,
    { to: '/dashboard?month=2026-10&date=2026-10-12', scroll: 400 });
  assert.equal(calendar.to, '/dashboard?month=2026-10&date=2026-10-12');
});

test('History calendar context survives entry and day returns without retaining arbitrary state', () => {
  const history = origin('/history?view=calendar&month=2026-12&date=2026-12-01&q=walk&filter=ai');
  const day = journalOrigin({ pathname: '/journal/day/2026-12-01', search: '?entry=entry-1',
    state: { journalOrigin: history, draft: 'private journal' } }, userId, { scroll: 20 });
  assert.equal(day.to, '/journal/day/2026-12-01?entry=entry-1');
  assert.deepEqual(day.history, history);
  assert.equal('draft' in day, false);
  const toDay = journalReturn({ journalOrigin: day }, userId);
  assert.equal(toDay.label, 'Back to Day review');
  assert.deepEqual(toDay.state.journalOrigin, history);
  const toHistory = journalReturn(toDay.state, userId);
  assert.equal(toHistory.to, history.to);
  assert.equal(toHistory.label, 'Back to History');
  for (const invalid of [origin('/history', { userId: 'someone-else' }), origin('/history', { at: now - CONTEXT_LIFETIME }),
    origin('//evil.test'), origin('/reflection')]) {
    assert.equal('history' in resolveJournalOrigin({ ...day, at: now, history: invalid }, userId, now), false);
  }
  const nested = resolveJournalOrigin({ ...day, at: now, history: { ...history, history: day, content: 'private' } }, userId, now);
  assert.deepEqual(nested.history, history);
});

function setup() {
  const map = new Map();
  const storage = { getItem: key => map.get(key) || null, setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) };
  return { map, store: createAuthContinuationStore({ storage: () => storage, now: () => now }) };
}

test('auth carries anonymous deep links through login and consumes continuations once', () => {
  const { store } = setup();
  store.capture({ pathname: '/journal/entry-1', search: '' });
  assert.equal(store.take(userId).to, '/journal/entry-1');
  assert.equal(store.take(userId).to, '/');
});

test('auth resumes the same account, isolates different accounts and clears intentional logout context', () => {
  const { store, map } = setup();
  store.rememberAccount(userId);
  const location = { pathname: '/record', search: '?draft=record%3Atake-1', state: { journalOrigin: origin('/history?q=coffee'), draft: 'never serialize' } };
  store.capture(location);
  assert.equal([...map.values()].join('').includes('never serialize'), false);
  assert.deepEqual(store.take(userId), { to: '/record?draft=record%3Atake-1', state: { journalOrigin: origin('/history?q=coffee') } });
  store.capture(location); assert.deepEqual(store.take('another-account'), { to: '/', state: null });
  store.capture(location); store.clear(); assert.equal(map.size, 0); assert.equal(store.take(userId).to, '/');
});

test('auth fails safely with unavailable storage, stale context and tampered destinations', () => {
  const unavailable = createAuthContinuationStore({ storage() { throw new Error('Storage denied'); } });
  unavailable.capture({ pathname: '/history' }); unavailable.clear(); assert.equal(unavailable.take(userId).to, '/');
  for (const value of [{ to: '//evil.test', at: now }, { to: '/login', at: now }, { to: '/history', at: now - CONTEXT_LIFETIME },
    { to: '/history', at: now + 1 }, { to: '/history' }]) {
    const { store, map } = setup(); map.set('aurajournal:auth-continuation', JSON.stringify(value));
    assert.equal(store.take(userId).to, '/');
  }
});

test('active destinations distinguish top-level links and keep saved journals in History', () => {
  for (const [pathname, search, active] of [['/journal/entry-1', '', 'History'], ['/record', '', 'creation'],
    ['/reflection', '?section=pixels', 'Weekly Reflection'], ['/reflection', '', 'Weekly Reflection'],
    ['/reflection-chat/chat-1', '', 'Weekly Reflection']]) assert.equal(activeDestination({ pathname, search }), active);
});


test('intentional logout invalidates in-memory continuation even when storage cleanup fails', () => {
  let record = null;
  const store = createAuthContinuationStore({ storage: () => ({ getItem: () => record,
    setItem(key, value) { record = value; }, removeItem() { throw new Error('Storage unavailable'); } }) });
  store.capture({ pathname: '/journal/new' }, userId); store.clear();
  assert.deepEqual(store.take(userId), { to: '/', state: null });
});
