import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createJournalDraft } from '../src/frontend/src/features/journal/journalValidation.js';
import { createJournalDraftStore, JOURNAL_DRAFT_RETENTION, subscribeJournalDraftChanges } from '../src/frontend/src/features/journal/journalDraftStorage.js';
import { readRecoverableDrafts } from '../src/frontend/src/features/journal/recoverableDrafts.js';

function memory() {
  const data = new Map();
  return { get length() { return data.size; }, key: index => [...data.keys()][index],
    getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
}
const now = 1800000000000;
const value = content => createJournalDraft({ content, title: 'Private title', journal_date: '2026-11-16' });
function store(storage, userId = 'owner', draftId = 'new', at = now) {
  return createJournalDraftStore({ userId, draftId, storage: () => storage, now: () => at });
}

test('Today discovers written and multiple recorded drafts newest first without returning private content', () => {
  const storage = memory();
  store(storage, 'owner', 'new', now - 20).write(value('Written text'));
  store(storage, 'owner', 'record:older', now - 30).write(value('Older transcript'));
  store(storage, 'owner', 'record:newest', now - 10).write(value('New transcript'), 'uncertain');
  store(storage, 'owner', 'edit:entry', now).write(value('Saved-entry edit'));
  store(storage, 'someone-else', 'new', now).write(value('Other account'));
  store(storage, 'someone-else', 'record:other', now).write(value('Other transcript'));
  const drafts = readRecoverableDrafts('owner', () => storage, () => now);
  assert.deepEqual(drafts.map(draft => draft.draftId), ['record:newest', 'new', 'record:older']);
  assert.deepEqual(drafts.map(draft => draft.kind), ['recording', 'writing', 'recording']);
  assert.equal(drafts[0].to, '/record?draft=record%3Anewest');
  assert.equal(drafts[1].to, '/journal/new');
  assert.equal(drafts[0].attempt, 'uncertain');
  assert.equal(drafts[0].expiresAt, now - 10 + JOURNAL_DRAFT_RETENTION);
  assert.doesNotMatch(JSON.stringify(drafts), /Private title|Written text|transcript|Other account/);
  assert.equal(store(storage, 'owner', 'record:newest', now).read().attempt, 'uncertain');
  assert.deepEqual(readRecoverableDrafts(null, () => { throw Error('Should not read'); }), []);
});

test('expired, future, malformed, empty written drafts and unavailable storage offer no Resume action', () => {
  const storage = memory();
  store(storage, 'owner', 'new').write(createJournalDraft());
  store(storage, 'owner', 'record:expired', now - JOURNAL_DRAFT_RETENTION).write(value('Expired'));
  store(storage, 'owner', 'record:future', now + 1).write(value('Future'));
  storage.setItem(store(storage, 'owner', 'record:broken').key, '{broken');
  const malformed = store(storage, 'owner', 'record:malformed');
  storage.setItem(malformed.key, JSON.stringify({ version: 1, updatedAt: now, draft: { content: 4 }, attempt: 'idle' }));
  storage.setItem(store(storage, 'owner', 'record:bad-key').key.replace('record%3Abad-key', '%zz'), '{}');
  assert.deepEqual(readRecoverableDrafts('owner', () => storage, () => now), []);
  assert.equal(storage.getItem(store(storage, 'owner', 'record:expired').key), null);
  assert.deepEqual(readRecoverableDrafts('owner', () => { throw new Error('Blocked'); }), []);
  store(storage).write(value('Valid writing'));
  assert.deepEqual(readRecoverableDrafts('owner', () => storage, () => now).map(draft => draft.draftId), ['new']);
});

test('draft read and discovery do not extend retention or unlock an uncertain attempt', () => {
  const storage = memory(), at = now - JOURNAL_DRAFT_RETENTION + 1;
  const draft = store(storage, 'owner', 'new', at);
  draft.write(value('Uncertain writing'), 'uncertain');
  const raw = storage.getItem(draft.key);
  assert.equal(readRecoverableDrafts('owner', () => storage, () => now)[0].attempt, 'uncertain');
  assert.equal(storage.getItem(draft.key), raw);
  assert.deepEqual(readRecoverableDrafts('owner', () => storage, () => now + 1), []);
});

test('successful writes and clears emit only account invalidations; failed writes and unsubscribed listeners do not', () => {
  const storage = memory(), events = [];
  const unsubscribe = subscribeJournalDraftChanges(owner => events.push(owner));
  const draft = store(storage);
  assert.equal(draft.write(value('Private writing')), true);
  draft.read(); readRecoverableDrafts('owner', () => storage, () => now);
  assert.deepEqual(events, ['owner']);
  assert.equal(draft.clear(), true);
  assert.deepEqual(events, ['owner', 'owner']);
  assert.deepEqual(readRecoverableDrafts('owner', () => storage, () => now), []);
  assert.equal(createJournalDraftStore({ userId: 'blocked', storage: () => { throw Error('Blocked'); } }).write(value('Private')), false);
  unsubscribe(); draft.write(value('After unsubscribe'));
  assert.deepEqual(events, ['owner', 'owner']);
});

// Exercise the hook's deadlines and lifecycle with the real stores and an event
// target, keeping time deterministic without sleeping or using browser polling.
async function recoveryFixture(context) {
  context.mock.timers.enable({ apis: ['Date', 'setTimeout'], now });
  const storage = memory(), window = new EventTarget(), document = new EventTarget();
  document.visibilityState = 'visible';
  const globals = { window, document, sessionStorage: storage }, descriptors = {};
  let cleanups = [];
  for (const [name, object] of Object.entries(globals)) {
    descriptors[name] = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value: object, configurable: true });
  }
  context.after(() => {
    cleanups.forEach(cleanup => cleanup?.());
    for (const name of Object.keys(globals)) {
      if (descriptors[name]) Object.defineProperty(globalThis, name, descriptors[name]);
      else delete globalThis[name];
    }
  });
  const slots = [], effects = []; let cursor = 0;
  const react = {
    useState(initial) { const index = cursor++; if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [slots[index], next => { slots[index] = typeof next === 'function' ? next(slots[index]) : next; }]; },
    useEffect(effect) { const index = cursor++; if (!(index in slots)) { slots[index] = true; effects.push(effect); } },
  };
  const result = await build({
    stdin: { contents: 'export {useRecoverableDrafts} from "./useRecoverableDrafts.js";export {createJournalDraftStore} from "./journalDraftStorage.js";',
      resolveDir: fileURLToPath(new URL('../src/frontend/src/features/journal/', import.meta.url)), loader: 'js' },
    bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external',
  });
  const module = { exports: {} }, require = createRequire(import.meta.url);
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(name => name === 'react' ? react : require(name), module, module.exports);
  const render = () => { cursor = 0; return module.exports.useRecoverableDrafts('owner'); };
  render(); cleanups = effects.map(effect => effect());
  return { render, storage, window, store: (draftId = 'new', at) => module.exports.createJournalDraftStore({
    userId: 'owner', draftId, ...(at ? { now: () => at } : {}),
  }) };
}

test('Today reacts to store writes and clears, removes an expired draft at its deadline and refreshes on focus', async context => {
  const f = await recoveryFixture(context);
  assert.deepEqual(f.render(), []);
  const draft = f.store(); draft.write(value('Writing'));
  assert.equal(f.render().length, 1);
  draft.clear(); assert.deepEqual(f.render(), []);
  const expiring = f.store('record:soon', now - JOURNAL_DRAFT_RETENTION + 100);
  expiring.write(value('Expiring'));
  assert.equal(f.render()[0].draftId, 'record:soon');
  context.mock.timers.setTime(now + 100); context.mock.timers.tick(100);
  assert.deepEqual(f.render(), []);
  store(f.storage, 'owner', 'new', Date.now()).write(value('External write'));
  assert.deepEqual(f.render(), []);
  f.window.dispatchEvent(new Event('focus'));
  assert.equal(f.render().length, 1);
});
