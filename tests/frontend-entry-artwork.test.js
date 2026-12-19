import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/frontend/src/features/journal/entryArtwork.js'],
  bundle: true, write: false, platform: 'node', format: 'cjs',
  define: { 'import.meta.env.VITE_API_URL': '"https://api.example.test"' } });
const module = { exports: {} };
new Function('require', 'module', 'exports', result.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
const { createEntryArtworkLoader } = module.exports;

const id = '11111111-1111-4111-8111-000000000001';
const record = status => ({ entry_id: id, generation: { status }, image: status === 'ready' ? {
  id, content_url: `/api/entries/${id}/pixel-art/content`, width: 128, height: 128,
  file_format: 'png', created_at: '2026-12-19T10:00:00Z',
} : null });
function fixture(request = async () => record('ready')) {
  const states = [], reads = [], images = [], timers = new Map();
  const visibility = new EventTarget(), focus = new EventTarget();
  visibility.visibilityState = 'visible';
  let auth, epoch = 1, clock = 0, counter = 0, cancelled = 0;
  const loader = createEntryArtworkLoader({ onChange: s => states.push(s),
    request: (...args) => { reads.push(args); return request(...args); },
    subscribe: fn => { auth = fn; return () => { auth = null; }; }, getEpoch: () => epoch,
    visibility, focus, now: () => clock,
    setTimer: (fn, ms) => { const key = ++counter; timers.set(key, { fn, at: clock + ms }); return key; },
    clearTimer: key => timers.delete(key),
    createImageLoader: ({ onChange }) => ({ load: async path => { images.push(path); onChange({ status: 'ready', url: 'blob:test' }); },
      cancel: () => cancelled++, unavailable: () => {} }),
  });
  return { loader, states, reads, images, timers, visibility, focus,
    get cancelled() { return cancelled; },
    logout() { epoch++; auth?.(); },
    async advance(ms) {
      const end = clock + ms;
      for (;;) {
        const next = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        clock = next[1].at; timers.delete(next[0]); next[1].fn();
        await new Promise(resolve => setImmediate(resolve));
      }
      clock = end;
    },
  };
}

test('entry artwork reads only private status and image content', async () => {
  const f = fixture(); await f.loader.load(id);
  assert.equal(f.states.at(-1).status, 'ready');
  assert.deepEqual(f.images, [`/api/entries/${id}/pixel-art/content`]);
  assert.equal(f.reads[0][0], `/api/entries/${id}/pixel-art/status`);
  assert.equal(f.reads[0][1].method, undefined);
  f.loader.cancel(); assert.equal(f.timers.size, 0);
});

test('pending artwork polls to ready without generation', async () => {
  let calls = 0;
  const f = fixture(async () => record(++calls < 3 ? 'pending' : 'ready'));
  await f.loader.load(id); await f.advance(10000);
  assert.equal(f.reads.length, 3); assert.equal(f.states.at(-1).status, 'ready');
  assert.equal(f.timers.size, 0); f.loader.cancel();
});

test('two-minute polling window expires and explicit refresh restarts it', async () => {
  const f = fixture(async () => record('processing')); await f.loader.load(id);
  await f.advance(120000);
  assert.equal(f.states.at(-1).windowExpired, true);
  const count = f.reads.length; await f.advance(300000); assert.equal(f.reads.length, count);
  await f.loader.refresh(); assert.equal(f.reads.length, count + 1); f.loader.cancel();
});

test('hidden pages pause and resume reads; teardown removes listeners', async () => {
  const f = fixture(async () => record('pending')); await f.loader.load(id);
  f.visibility.visibilityState = 'hidden'; f.visibility.dispatchEvent(new Event('visibilitychange'));
  await f.advance(20000); assert.equal(f.reads.length, 1);
  f.visibility.visibilityState = 'visible'; f.visibility.dispatchEvent(new Event('visibilitychange'));
  await new Promise(resolve => setImmediate(resolve)); assert.equal(f.reads.length, 2);
  f.loader.cancel(); f.focus.dispatchEvent(new Event('focus')); assert.equal(f.reads.length, 2);
});

test('polling deadline aborts a status request still in flight', async () => {
  let calls = 0;
  const f = fixture(() => ++calls < 24 ? Promise.resolve(record('pending')) : new Promise(() => {}));
  await f.loader.load(id); await f.advance(120000);
  assert.equal(f.states.at(-1).windowExpired, true);
  assert.equal(f.reads.at(-1)[1].signal.aborted, true);
  assert.equal(f.timers.size, 0); f.loader.cancel();
});

test('late responses after logout or navigation cannot load images', async () => {
  for (const logout of [true, false]) {
    let release;
    const f = fixture(() => new Promise(resolve => { release = resolve; }));
    const pending = f.loader.load(id);
    if (logout) f.logout(); else f.loader.cancel();
    release(record('ready')); await pending;
    assert.equal(f.images.length, 0); assert.ok(f.cancelled > 0); assert.equal(f.timers.size, 0);
  }
});

test('wrong-entry metadata and malformed ready responses never fetch images', async () => {
  for (const data of [{ ...record('ready'), entry_id: id.replace(/1$/, '2') },
    { ...record('ready'), image: null }, { ...record('ready'), image: { ...record('ready').image, content_url: 'https://example.test/private.png' } }]) {
    const f = fixture(async () => data); await f.loader.load(id);
    assert.equal(f.states.at(-1).status, 'error'); assert.equal(f.images.length, 0); f.loader.cancel();
  }
});

test('terminal generation states do not poll or submit jobs', async () => {
  for (const status of ['not_requested', 'unavailable', 'failed', 'uncertain']) {
    const f = fixture(async () => record(status)); await f.loader.load(id); await f.advance(150000);
    assert.equal(f.states.at(-1).status, status); assert.equal(f.reads.length, 1); assert.equal(f.images.length, 0);
    f.loader.cancel();
  }
});

test('network failures and status timeouts allow read-only refresh', async () => {
  let fail = true;
  const f = fixture(async () => { if (fail) throw new Error('secret provider diagnostics'); return record('ready'); });
  await f.loader.load(id); assert.equal(f.states.at(-1).status, 'error');
  assert.doesNotMatch(f.states.at(-1).error, /secret/);
  fail = false; await f.loader.refresh(); assert.equal(f.states.at(-1).status, 'ready'); f.loader.cancel();
  const slow = fixture(() => new Promise(() => {})); slow.loader.load(id); await slow.advance(30000);
  assert.equal(slow.states.at(-1).status, 'error'); assert.equal(slow.reads[0][1].signal.aborted, true);
  slow.loader.cancel();
});
