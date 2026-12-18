import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createJournalDraft } from '../src/frontend/src/features/journal/journalValidation.js';
import { createJournalDraftStore, JOURNAL_DRAFT_RETENTION } from '../src/frontend/src/features/journal/journalDraftStorage.js';
import { readRecordingDrafts, recordingDraftId } from '../src/frontend/src/features/record/recordingDrafts.js';

function memory() {
  const data = new Map();
  return { get length() { return data.size; }, key: index => [...data.keys()][index],
    getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
}

test('recording recovery discovers distinct takes without touching typed drafts or another account/tab', () => {
  const storage = memory();
  const make = (userId, draftId, now = Date.now) => createJournalDraftStore({ userId, draftId, now, storage: () => storage });
  make('a', 'new').write(createJournalDraft({ content: 'Typed' }));
  make('a', recordingDraftId('first')).write(createJournalDraft({ content: 'First take' }), 'uncertain');
  make('a', recordingDraftId('second')).write(createJournalDraft({ content: 'Edited second take' }));
  make('b', recordingDraftId('other')).write(createJournalDraft({ content: 'Another account' }));
  const ids = readRecordingDrafts('a', () => storage).drafts.map(d => d.draftId).sort();
  assert.deepEqual(ids, ['record:first', 'record:second']);
  assert.equal(make('a', 'record:first').read().attempt, 'uncertain');
  assert.equal(make('a', 'record:second').read().draft.content, 'Edited second take');
  make('a', 'record:first').clear();
  assert.deepEqual(readRecordingDrafts('a', () => storage).drafts.map(d => d.draftId), ['record:second']);
  assert.equal(make('a', 'new').read().draft.content, 'Typed');
  assert.deepEqual(readRecordingDrafts('a', () => memory()).drafts, []);
});

test('recovery expires individual records, reports corrupt/unavailable storage and never hides valid older takes', () => {
  const storage = memory();
  const store = (id, now) => createJournalDraftStore({ userId: 'a', draftId: recordingDraftId(id), now, storage: () => storage });
  store('expired', () => Date.now() - JOURNAL_DRAFT_RETENTION).write(createJournalDraft({ content: 'Expired' }));
  store('kept', Date.now).write(createJournalDraft({ content: 'Keep' }));
  storage.setItem(store('corrupt', Date.now).key, '{broken');
  storage.setItem(store('kept', Date.now).key.replace('record%3Akept', '%zz'), 'bad key');
  const result = readRecordingDrafts('a', () => storage);
  assert.deepEqual(result.drafts.map(d => d.draftId).sort(), ['record:corrupt', 'record:kept']);
  assert.equal(result.unavailable, true);
  assert.equal(result.drafts.find(d => d.draftId === 'record:corrupt').unavailable, true);
  assert.equal(readRecordingDrafts('a', () => { throw new Error('Blocked'); }).unavailable, true);
});

// Minimal React hook runtime for deterministic save lifecycle tests; requests use
// the real journal services/validation with a scripted existing API boundary.
async function saveFixture({ content = 'Reviewed recording.', title = 'Reviewed recording', category = 'personal', canSave = () => true, post, profile, suggest, metadata, reviewed = Boolean(title.trim() && category) } = {}) {
  const slots = [], effects = []; let cursor = 0;
  const react = {
    useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
    useRef(initial) { const i = cursor++; return slots[i] ||= { current: initial }; },
    useEffect(effect) { const i = cursor++; if (!(i in slots)) { slots[i] = true; effects.push(effect); } },
  };
  const auth = new Set(), calls = [], persisted = []; let cleared = 0, saved = null, savedOptions = null, epoch = 0;
  const value = createJournalDraft({ content, title, category, journal_date: '2026-12-07' });
  const draft = { initialAttempt: 'idle', initialReviewStage: reviewed ? 'review' : 'draft', valueRef: { current: value }, persist: (v, attempt) => persisted.push({ v, attempt }), clear: () => { cleared++; return true; } };
  draft.markReviewed = () => { draft.initialReviewStage = 'review'; draft.persist(draft.valueRef.current, 'idle'); };
  draft.update = (field, next) => { draft.valueRef.current = { ...draft.valueRef.current, [field]: next }; draft.persist(draft.valueRef.current, 'idle'); };
  const adapters = { epoch: () => epoch, subscribe: listener => { auth.add(listener); return () => auth.delete(listener); },
    async api(path, options = {}) {
      calls.push({ path, options });
      if (path === '/api/auth/me') return profile ? profile() : { id: 'a' };
      if (path === '/api/ai/suggest-title') return suggest ? suggest(options) : { suggested_title: 'A quiet afternoon' };
      if (path === '/api/ai/suggest-metadata') return metadata ? metadata(options)
        : { suggested_category: 'study', suggested_title: options.body.include_title ? 'A quiet afternoon' : null };
      if (post) return post(path, options);
      return { id: '11111111-1111-4111-8111-111111111111', ...options.body, content: options.body.content.trim() };
    } };
  const result = await build({ entryPoints: [fileURLToPath(new URL('../src/frontend/src/features/journal/useJournalSave.js', import.meta.url))],
    bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external',
    plugins: [{ name: 'scripted-api', setup(builder) {
      builder.onLoad({ filter: /[\\/]lib[\\/]api\.js$/ }, () => ({ contents: 'export const api=(...args)=>globalThis.__recordJournalApi.api(...args);export const getAuthEpoch=()=>globalThis.__recordJournalApi.epoch();export const subscribeAuthChanges=fn=>globalThis.__recordJournalApi.subscribe(fn);', loader: 'js' }));
    } }], });
  const module = { exports: {} }, require = createRequire(import.meta.url);
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(name => name === 'react' ? react : require(name), module, module.exports);
  globalThis.__recordJournalApi = adapters;
  const render = () => { cursor = 0; return module.exports.useJournalSave({ userId: 'a', draft, canSave, onSaved: (value, options) => { saved = value; savedOptions = options; } }); };
  let view = render(); const cleanups = effects.map(effect => effect());
  return { calls, persisted, draft, render, async complete() {
    if (!render().reviewed) await render().prepare();
    if (render().reviewed) await render().save();
  }, get view() { return view = render(); }, get cleared() { return cleared; }, get saved() { return saved; }, get savedOptions() { return savedOptions; },
    expire() { epoch++; auth.forEach(listener => listener()); }, cleanup() { cleanups.forEach(fn => fn?.()); delete globalThis.__recordJournalApi; } };
}
const tick = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

test('review prepares editable metadata without creating an entry, and save uses the final displayed values', async context => {
  const f = await saveFixture({ title: '', category: '' }); context.after(f.cleanup);
  await f.view.save();
  assert.equal(f.calls.length, 0, 'save cannot bypass review');
  await f.view.submit();
  assert.equal(f.view.reviewed, true);
  assert.equal(f.view.status, 'idle');
  assert.equal(f.saved, null);
  assert.equal(f.cleared, 0);
  assert.equal(f.calls.some(call => call.path === '/api/entries'), false);
  f.draft.update('title', 'My corrected title');
  f.draft.update('category', 'work');
  f.draft.update('content', 'My corrected writing.');
  f.draft.update('journal_date', '2026-12-08');
  await f.view.submit();
  assert.equal(f.saved.title, 'My corrected title');
  assert.equal(f.saved.category, 'work');
  assert.equal(f.saved.content, 'My corrected writing.');
  assert.equal(f.saved.journal_date, '2026-12-08');
  assert.equal(f.calls.filter(call => call.path.startsWith('/api/ai/')).length, 1);
});

test('clearing reviewed suggestions and restoring reviewed drafts never triggers generation on save', async context => {
  const f = await saveFixture({ title: '', category: '' }); context.after(f.cleanup);
  await f.view.prepare();
  f.draft.update('title', ''); f.draft.update('category', '');
  await f.view.save();
  assert.equal(f.saved.title ?? null, null);
  assert.equal(f.saved.category ?? null, null);
  assert.equal(f.calls.filter(call => call.path.startsWith('/api/ai/')).length, 1);

  const restored = await saveFixture({ title: '', category: '', reviewed: true }); context.after(restored.cleanup);
  await restored.view.prepare(); await restored.view.save();
  assert.equal(restored.calls.some(call => call.path.startsWith('/api/ai/')), false);
  assert.equal(restored.saved.title ?? null, null);
});

test('provider fallback is displayed before saving and manual metadata skips generation during review', async context => {
  const f = await saveFixture({ title: '', category: '', metadata: async () => { throw Object.assign(new Error('Unavailable'), { status: 503 }); } });
  context.after(f.cleanup);
  await f.view.prepare();
  assert.equal(f.saved, null);
  assert.equal(f.view.reviewed, true);
  assert.match(f.view.reviewNotice, /unavailable/);
  assert.equal(f.draft.valueRef.current.title, 'Journal · 2026-12-07');
  assert.equal(f.draft.valueRef.current.category, '');
  const manual = await saveFixture({ reviewed: false }); context.after(manual.cleanup);
  await manual.view.prepare();
  assert.equal(manual.view.reviewed, true);
  assert.equal(manual.calls.some(call => call.path.startsWith('/api/ai/')), false);
  assert.equal(manual.saved, null);
});

test('new metadata generation covers every manual/automatic title and category combination', async () => {
  for (const [title, category, endpoint] of [
    ['Manual title', 'work', null], ['', 'habits', '/api/ai/suggest-title'],
    ['Manual title', '', '/api/ai/suggest-metadata'], ['', '', '/api/ai/suggest-metadata'],
  ]) {
    const f = await saveFixture({ title, category });
    try {
      await f.complete();
      const ai = f.calls.filter(call => call.path.startsWith('/api/ai/'));
      assert.equal(ai.length, endpoint ? 1 : 0);
      if (endpoint) assert.equal(ai[0].path, endpoint);
      if (endpoint === '/api/ai/suggest-metadata') assert.equal(ai[0].options.body.include_title, !title);
      assert.equal(f.saved.title, title || 'A quiet afternoon');
      assert.equal(f.saved.category, category || 'study');
      assert.equal(f.calls.filter(call => call.path === '/api/entries').length, 1);
    } finally { f.cleanup(); }
  }
});

test('failed and invalid classification saves Uncategorized and preserves manual titles', async () => {
  const outcomes = [null, {}, { suggested_category: 'unknown', suggested_title: null },
    { suggested_category: ['study'], suggested_title: null },
    { suggested_category: 'study', suggested_title: 'Unexpected title' },
    ...[404, 429, 503, 504, undefined].map(status => Object.assign(new Error('Unavailable'), { status }))];
  for (const outcome of outcomes) {
    const f = await saveFixture({ category: '', metadata: async () => {
      if (outcome instanceof Error) throw outcome;
      return outcome;
    } });
    try {
      await f.complete();
      assert.equal(f.view.status, 'saved');
      assert.equal(f.saved.category ?? null, null);
      assert.equal(f.saved.title, 'Reviewed recording');
      assert.match(f.view.reviewNotice, /unavailable/);
    } finally { f.cleanup(); }
  }
});

test('combined suggestions persist before POST and are reused after rejected saves', async context => {
  let reject = true;
  const f = await saveFixture({ title: '', category: '', metadata: async () => ({
    suggested_title: 'Đọc sách sau giờ học', suggested_category: 'study',
  }), post: async (path, options) => {
    if (reject) throw Object.assign(new Error('Review journal'), { status: 422 });
    return { id: '11111111-1111-4111-8111-111111111111', ...options.body };
  } }); context.after(f.cleanup);
  await f.complete();
  assert.equal(f.draft.valueRef.current.category, 'study');
  assert.equal(f.draft.valueRef.current.title, 'Đọc sách sau giờ học');
  assert.equal(f.persisted.at(-1).attempt, 'idle');
  reject = false; await f.complete();
  assert.equal(f.view.status, 'saved');
  assert.equal(f.calls.filter(call => call.path === '/api/ai/suggest-metadata').length, 1);
});

test('classification timeout saves once and late metadata cannot change the saved entry', async context => {
  let release;
  const f = await saveFixture({ title: '', category: '', metadata: () => new Promise(resolve => { release = resolve; }) });
  context.after(f.cleanup); context.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = f.complete(); await tick(); await f.complete();
  assert.equal(f.view.progressMessage, 'Choosing category…');
  context.mock.timers.tick(2500); await pending;
  assert.equal(f.saved.title, 'Journal · 2026-12-07');
  assert.equal(f.saved.category ?? null, null);
  release({ suggested_title: 'Late private title', suggested_category: 'work' }); await tick();
  assert.equal(f.saved.category ?? null, null);
  assert.equal(f.calls.filter(call => call.path === '/api/entries').length, 1);
});

test('account changes during classification discard suggestions before persistence', async context => {
  let release;
  const f = await saveFixture({ category: '', metadata: () => new Promise(resolve => { release = resolve; }) });
  context.after(f.cleanup);
  const pending = f.complete(); await tick(); f.expire();
  release({ suggested_title: null, suggested_category: 'work' }); await pending;
  assert.equal(f.saved, null);
  assert.equal(f.draft.valueRef.current.category, '');
  assert.equal(f.calls.some(call => call.path === '/api/entries'), false);
});

test('blank new titles generate once, retain Unicode, and are persisted before journal creation', async context => {
  for (const title of ['', ' \t ']) {
    let release;
    const f = await saveFixture({ title, content: 'Mình đọc sách sau giờ học.',
      suggest: () => new Promise(resolve => { release = resolve; }) });
    const pending = f.complete(); await tick(); await f.complete();
    assert.equal(f.view.progressMessage, 'Generating title…');
    assert.equal(f.view.status, 'preparing');
    assert.equal(f.calls.filter(call => call.path === '/api/entries').length, 0);
    release({ suggested_title: '  Đọc sách sau giờ học  ' }); await pending;
    assert.deepEqual(f.calls.map(call => call.path), ['/api/auth/me', '/api/ai/suggest-title', '/api/auth/me', '/api/entries']);
    assert.deepEqual(f.calls[1].options.body, { content: 'Mình đọc sách sau giờ học.' });
    assert.equal(f.calls.at(-1).options.body.title, 'Đọc sách sau giờ học');
    assert.equal(f.persisted[0].v.title, 'Đọc sách sau giờ học');
    assert.equal(f.persisted[0].attempt, 'idle');
    assert.equal(f.view.status, 'saved'); f.cleanup();
  }
});

test('manual titles bypass Groq and keep their existing normalization', async context => {
  const f = await saveFixture({ title: '  My own title  ', suggest: () => { throw new Error('Unexpected AI call'); } });
  context.after(f.cleanup);
  await f.complete();
  assert.equal(f.saved.title, 'My own title');
  assert.equal(f.calls.some(call => call.path === '/api/ai/suggest-title'), false);
});

test('provider outages save complete recorded writing with a local editable title', async () => {
  for (const status of [404, 429, 502, 503, 504, undefined]) {
    const f = await saveFixture({ title: '', suggest: async () => { throw Object.assign(new Error('Unavailable'), { status }); } });
    await f.complete();
    assert.equal(f.view.status, 'saved');
    assert.equal(f.saved.content, 'Reviewed recording.');
    assert.equal(f.saved.title, 'Journal · 2026-12-07');
    assert.equal(f.cleared, 1); f.cleanup();
  }
});

test('invalid title responses save with deterministic local titles', async () => {
  for (const result of [null, {}, { suggested_title: '' }, { suggested_title: 'a'.repeat(101) }, { suggested_title: 'Two\nlines' }]) {
    const f = await saveFixture({ title: '', suggest: async () => result });
    await f.complete();
    assert.equal(f.view.status, 'saved');
    assert.equal(f.saved.title, 'Journal · 2026-12-07'); f.cleanup();
  }
});

test('a generated title survives a rejected save and is reused on retry', async context => {
  let fail = true;
  const f = await saveFixture({ title: '', post: async (path, options) => {
    if (fail) throw Object.assign(new Error('Review content'), { status: 422 });
    return { id: '11111111-1111-4111-8111-111111111111', ...options.body };
  } }); context.after(f.cleanup);
  await f.complete();
  assert.equal(f.draft.valueRef.current.title, 'A quiet afternoon');
  fail = false; await f.complete();
  assert.equal(f.calls.filter(call => call.path === '/api/ai/suggest-title').length, 1);
  assert.equal(f.view.status, 'saved');
});

test('an expired generation deadline blocks even an uncancellable late response', async context => {
  let release;
  const f = await saveFixture({ title: '', suggest: () => new Promise(resolve => { release = resolve; }) });
  context.after(f.cleanup); context.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = f.complete(); await tick(); context.mock.timers.tick(30000);
  release({ suggested_title: 'Too late' }); await pending;
  assert.equal(f.view.status, 'error');
  assert.equal(f.calls.some(call => call.path === '/api/entries'), false);
  assert.equal(f.draft.valueRef.current.title, '');
});

test('journal submission gets a separate deadline after slow title generation', async context => {
  let release;
  const f = await saveFixture({ title: '', suggest: () => new Promise(resolve => { release = resolve; }),
    post: (path, { signal }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })) });
  context.after(f.cleanup); context.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = f.complete(); await tick(); context.mock.timers.tick(2000);
  release({ suggested_title: 'An afternoon reading' }); await tick();
  assert.equal(f.calls.at(-1).path, '/api/entries');
  context.mock.timers.tick(29999);
  assert.equal(f.calls.at(-1).options.signal.aborted, false);
  context.mock.timers.tick(1); await pending;
  assert.equal(f.view.status, 'uncertain');
  assert.equal(f.draft.valueRef.current.title, 'An afternoon reading');
});

test('account changes and unmount discard late title output without posting journals', async context => {
  for (const expire of [true, false]) {
    let release;
    const f = await saveFixture({ title: '', suggest: () => new Promise(resolve => { release = resolve; }) });
    const pending = f.complete(); await tick();
    if (expire) f.expire(); else f.cleanup();
    release({ suggested_title: 'Private late output' }); await pending;
    assert.equal(f.calls.some(call => call.path === '/api/entries'), false);
    assert.equal(f.draft.valueRef.current.title, '');
    assert.equal(f.cleared, 0); if (expire) f.cleanup();
  }
});

test('shared save verifies identity, supplies date, locks duplicates and clears only after confirmed persistence', async context => {
  let release;
  const f = await saveFixture({ post: (path, options) => new Promise(resolve => { release = () => resolve({ id: '11111111-1111-4111-8111-111111111111', ...options.body }); }) });
  context.after(f.cleanup);
  const pending = f.complete(); await f.complete(); await tick();
  assert.equal(f.view.status, 'saving'); assert.equal(f.cleared, 0);
  assert.equal(f.calls.filter(c => c.path === '/api/entries').length, 1);
  assert.deepEqual(f.calls[1].options.body, { content: 'Reviewed recording.', title: 'Reviewed recording', category: 'personal', journal_date: '2026-12-07' });
  assert.equal(f.calls[1].options.idempotencyKey, undefined);
  assert.equal(f.persisted.at(-1).attempt, 'uncertain');
  release(); await pending;
  assert.equal(f.view.status, 'saved'); assert.equal(f.cleared, 1); assert.ok(f.saved.id);
});

test('blank, oversized and processing-stage drafts cannot reach POST', async context => {
  for (const options of [{ content: ' \n ' }, { content: '😀'.repeat(5001) }, { canSave: () => false }]) {
    const f = await saveFixture(options); await f.complete();
    assert.equal(f.calls.length, 0); assert.equal(f.cleared, 0); f.cleanup();
  }
});

test('definite rejection preserves editable input and permits one deliberate corrected submission', async context => {
  let reject = true;
  const f = await saveFixture({ post: async (path, options) => {
    if (reject) throw Object.assign(new Error('Review content'), { status: 422 });
    return { id: '11111111-1111-4111-8111-111111111111', ...options.body };
  } }); context.after(f.cleanup);
  await f.complete(); assert.equal(f.view.status, 'error'); assert.equal(f.cleared, 0);
  assert.equal(f.draft.valueRef.current.content, 'Reviewed recording.');
  f.draft.valueRef.current.content = 'Corrected'; reject = false; await f.complete();
  assert.equal(f.view.status, 'saved'); assert.equal(f.cleared, 1);
});

test('network, 5xx and invalid success outcomes preserve text and never retry without reconciliation', async context => {
  for (const post of [async () => { throw new Error('Lost response'); }, async () => { throw Object.assign(new Error('Unavailable'), { status: 503 }); }, async () => ({ id: 'invalid' })]) {
    const f = await saveFixture({ post });
    await f.complete(); await f.complete();
    assert.equal(f.view.status, 'uncertain'); assert.equal(f.calls.filter(c => c.path === '/api/entries').length, 1);
    assert.equal(f.cleared, 0); assert.equal(f.draft.valueRef.current.content, 'Reviewed recording.'); f.cleanup();
  }
});

test('save timeout aborts the request and preserves an uncertain marker', async context => {
  const f = await saveFixture({ post: (path, { signal }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })) });
  context.after(f.cleanup); context.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = f.complete(); await tick(); context.mock.timers.tick(30000); await pending;
  assert.equal(f.calls[1].options.signal.aborted, true); assert.equal(f.view.status, 'uncertain'); assert.equal(f.cleared, 0);
});

test('session changes and unmount abort save and ignore late successful results', async context => {
  for (const expire of [true, false]) {
    let release;
    const f = await saveFixture({ post: (path, options) => new Promise(resolve => { release = () => resolve({ id: '11111111-1111-4111-8111-111111111111', ...options.body }); }) });
    const pending = f.complete(); await tick();
    if (expire) f.expire(); else f.cleanup();
    assert.equal(f.calls[1].options.signal.aborted, true);
    release(); await pending; assert.equal(f.cleared, 0); assert.equal(f.saved, null);
    assert.equal(f.persisted.at(-1).attempt, 'uncertain'); if (expire) f.cleanup();
  }
});


test('processing that starts during identity verification prevents the journal POST', async context => {
  let release, processing = false;
  const f = await saveFixture({ canSave: () => !processing, profile: () => new Promise(resolve => { release = resolve; }) });
  context.after(f.cleanup);
  const pending = f.complete(); await tick(); processing = true; release({ id: 'a' }); await pending;
  assert.equal(f.calls.filter(c => c.path === '/api/entries').length, 0);
  assert.equal(f.view.status, 'idle'); assert.equal(f.persisted.length, 0); assert.equal(f.cleared, 0);
});

test('optional title timeout saves once with a fresh persistence deadline and ignores late AI output', async context => {
  let release;
  const f = await saveFixture({ title: '', suggest: () => new Promise(resolve => { release = resolve; }) });
  context.after(f.cleanup); context.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = f.complete(); await tick(); context.mock.timers.tick(2500); await pending;
  assert.equal(f.view.status, 'saved');
  assert.equal(f.saved.title, 'Journal · 2026-12-07');
  assert.equal(f.calls.at(-1).options.signal.aborted, false);
  release({ suggested_title: 'Late title' }); await tick();
  assert.equal(f.saved.title, 'Journal · 2026-12-07');
  assert.equal(f.calls.filter(call => call.path === '/api/entries').length, 1);
});

test('authentication failures during title generation never fall back or submit a journal', async context => {
  const original = globalThis.window;
  globalThis.window = { dispatchEvent() {} };
  context.after(() => { globalThis.window = original; });
  const f = await saveFixture({ title: '', suggest: async () => { throw Object.assign(new Error('Expired'), { status: 401 }); } });
  context.after(f.cleanup);
  await f.complete();
  assert.equal(f.view.status, 'session-expired');
  assert.equal(f.calls.some(call => call.path === '/api/entries'), false);
  assert.equal(f.draft.valueRef.current.title, '');
});
