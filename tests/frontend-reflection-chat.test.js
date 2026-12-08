import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const fixtures = JSON.parse(readFileSync(new URL('../docs/fixtures/reflection-chat.json', import.meta.url)));
fixtures.chat.use_journals = true;
fixtures.empty_detail.chat.use_journals = true;
const loaded = await build({ entryPoints: ['src/frontend/src/features/reflection-chat/chatApi.js'], bundle: true,
  write: false, platform: 'node', format: 'esm', define: { 'import.meta.env.VITE_API_URL': '""' } });
const { createChatApi } = await import(`data:text/javascript;base64,${Buffer.from(loaded.outputFiles[0].text).toString('base64')}`);

test('chat adapters preserve payloads, cancellation and pagination', async () => {
  const calls = [], signal = new AbortController().signal;
  const api = createChatApi(async (...args) => { calls.push(args); return fixtures.empty_detail; });
  await api.create(signal); await api.list('a+b=', signal); await api.read('id', 4, signal);
  await api.send('id', fixtures.turn_request, signal); await api.remove('id', signal);
  await api.support('VN', 'vi', signal);
  assert.deepEqual(calls.map(([path]) => path), ['/api/reflection-chats', '/api/reflection-chats?cursor=a%2Bb%3D',
    '/api/reflection-chats/id?before_revision=4', '/api/reflection-chats/id/turns', '/api/reflection-chats/id',
    '/api/reflection-chats/support?country=VN&locale=vi']);
  assert.deepEqual(calls[0][1].body, { journal_access_acknowledged: true }); assert.deepEqual(calls[4][1].body, {});
  assert.equal(calls[3][1].body, fixtures.turn_request);
  assert.ok(calls.every(([, options]) => options.signal === signal));
});

test('chat adapters preserve server errors including retry metadata', async () => {
  const error = Object.assign(new Error('Wait'), { status: 429, retryAfter: 5 });
  const api = createChatApi(async () => { throw error; });
  await assert.rejects(api.send('id', fixtures.turn_request), actual => actual === error);
});

async function loadWorkspace(api) {
  const result = await build({ entryPoints: ['src/frontend/src/features/reflection-chat/chatWorkspace.js'], bundle: true,
    write: false, platform: 'node', format: 'esm', define: { 'import.meta.env.VITE_API_URL': '""' } });
  const module = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
  return module.createChatWorkspace(api);
}
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }

test('history pagination merges chats and conversation switching discards late reads', async () => {
  const late = deferred(), signals = [];
  const workspace = await loadWorkspace({ list: async cursor => ({ chats: [{ ...fixtures.chat, id: cursor || 'a' }], next_cursor: cursor ? null : 'b' }),
    read: (id, before, signal) => { signals.push(signal); return id === 'a' ? late.promise : Promise.resolve(fixtures.empty_detail); } });
  await workspace.list(); await workspace.list(true);
  assert.deepEqual(workspace.getSnapshot().chats.map(chat => chat.id), ['a', 'b']);
  const first = workspace.open('a'); await workspace.open('b');
  late.resolve({ ...fixtures.empty_detail, chat: { ...fixtures.chat, title: 'Stale' } }); await first;
  assert.ok(signals[0].aborted); assert.equal(workspace.getSnapshot().detail.chat.title, 'New reflection');
  workspace.setDraft('private'); await workspace.open('a');
  await workspace.open('b'); assert.equal(workspace.getSnapshot().draft, 'private');
  workspace.clear(); assert.equal(workspace.getSnapshot().draft, ''); assert.deepEqual(workspace.getSnapshot().chats, []);
});

test('sending prevents duplicates and clears draft only after a saved response', async () => {
  const response = deferred(), calls = [];
  const workspace = await loadWorkspace({ read: async () => fixtures.empty_detail, list: async () => fixtures.empty_list,
    send: (id, payload) => { calls.push(payload); return response.promise; } });
  await workspace.open('a'); workspace.setDraft('Một buổi chiều yên tĩnh.');
  const sending = workspace.send('vi'); await workspace.send('vi');
  assert.equal(calls.length, 1); assert.equal(workspace.getSnapshot().draft, 'Một buổi chiều yên tĩnh.');
  assert.equal(calls[0].locale, 'vi'); assert.equal(calls[0].expected_revision, 0);
  response.resolve({ ...fixtures.turn_responses.reflection, turn_id: calls[0].turn_id }); await sending;
  assert.equal(workspace.getSnapshot().draft, ''); assert.equal(workspace.getSnapshot().detail.turns.length, 1);
});

test('first send creates once, adopts the saved URL and retries the same turn', async () => {
  const creation = deferred(), calls = [];
  let creates = 0, firstTurn = true;
  const workspace = await loadWorkspace({
    create: () => { creates++; return creation.promise; },
    list: async () => fixtures.empty_list,
    read: () => assert.fail('Opening the new URL should reuse the create response'),
    send: async (id, payload) => {
      calls.push({ id, payload });
      if (firstTurn) { firstTurn = false; throw new Error('Provider is unavailable'); }
      return { ...fixtures.turn_responses.reflection, turn_id: payload.turn_id };
    },
  });
  workspace.setDraft('What did I do last week?');
  const starting = workspace.start('en', workspace.open);
  await workspace.start('en', workspace.open);
  assert.equal(creates, 1);
  creation.resolve({ ...fixtures.chat, id: 'new', revision: 0 });
  await starting;
  assert.equal(workspace.getSnapshot().chatId, 'new');
  assert.equal(workspace.getSnapshot().draft, 'What did I do last week?');
  await workspace.send('en');
  assert.deepEqual(calls.map(call => call.id), ['new', 'new']);
  assert.equal(calls[0].payload.turn_id, calls[1].payload.turn_id);
  assert.equal(workspace.getSnapshot().draft, '');
});

test('failed chat creation keeps the unsaved draft', async () => {
  const workspace = await loadWorkspace({ create: async () => { throw new Error('Offline'); } });
  workspace.setDraft('A draft worth keeping');
  await workspace.start('en', () => assert.fail('Creation failed'));
  assert.equal(workspace.getSnapshot().chatId, null);
  assert.equal(workspace.getSnapshot().draft, 'A draft worth keeping');
  assert.equal(workspace.getSnapshot().error, 'Offline');
});

for (const leave of ['switch', 'sign out']) {
  test(`first send ignores a late create response after ${leave}`, async () => {
    const creation = deferred();
    let signal;
    const workspace = await loadWorkspace({
      create: input => { signal = input; return creation.promise; },
      read: async () => fixtures.empty_detail,
      send: () => assert.fail('An abandoned draft may not be sent'),
    });
    workspace.setDraft('An unsaved private draft');
    const starting = workspace.start('en', () => assert.fail('An abandoned chat may not be opened'));
    if (leave === 'switch') await workspace.open('other');
    else workspace.clear();
    creation.resolve({ ...fixtures.chat, id: 'new' });
    await starting;
    assert.equal(signal.aborted, true);
    assert.equal(workspace.getSnapshot().chatId, leave === 'switch' ? 'other' : null);
    assert.equal(workspace.getSnapshot().draft, '');
    await workspace.open(null);
    assert.equal(workspace.getSnapshot().draft, leave === 'switch' ? 'An unsaved private draft' : '');
  });
}

test('retry preserves IDs, edits create new IDs, conflicts refresh before explicit resend', async () => {
  const calls = []; let failure = 503, revision = 0;
  const workspace = await loadWorkspace({ read: async () => ({ ...fixtures.empty_detail, chat: { ...fixtures.chat, revision } }),
    send: async (id, body) => { calls.push(body); throw Object.assign(new Error('Try again'), { status: failure }); } });
  await workspace.open('a'); workspace.setDraft('An experience.'); await workspace.send('en'); await workspace.send('en');
  assert.equal(calls[0].turn_id, calls[1].turn_id);
  workspace.setDraft('A different experience.'); await workspace.send('en'); assert.notEqual(calls[1].turn_id, calls[2].turn_id);
  failure = 409; revision = 2; await workspace.send('en');
  assert.equal(workspace.getSnapshot().detail.chat.revision, 2); assert.equal(calls.length, 4);
  await workspace.send('en'); assert.equal(calls[4].expected_revision, 2);
});

test('account clear and switching cancel turns even if transport ignores abort', async () => {
  const response = deferred(); let signal;
  const workspace = await loadWorkspace({ read: async () => fixtures.empty_detail,
    send: (id, payload, value) => { signal = value; return response.promise; } });
  await workspace.open('a'); workspace.setDraft('private'); const pending = workspace.send('en');
  workspace.clear(); response.resolve(fixtures.turn_responses.reflection); await pending;
  assert.ok(signal.aborted); assert.equal(workspace.getSnapshot().detail, null); assert.equal(workspace.getSnapshot().draft, '');
});

test('429 cooldown blocks sends and conflict reload failure blocks stale revisions', async () => {
  let count = 0, readFails = false, code = 429;
  const workspace = await loadWorkspace({ read: async () => { if (readFails) throw new Error('Offline'); return fixtures.empty_detail; },
    send: async () => { count++; throw Object.assign(new Error('Wait'), { status: code, retryAfter: 10 }); } });
  await workspace.open('a'); workspace.setDraft('hello'); await workspace.send('en'); await workspace.send('en');
  assert.equal(count, 1); assert.ok(workspace.getSnapshot().retryAt > Date.now());
  await workspace.open('b'); workspace.setDraft('hello'); code = 409; readFails = true;
  await workspace.send('en'); await workspace.send('en');
  assert.equal(count, 2); assert.equal(workspace.getSnapshot().needsRefresh, true);
});

test('deletion is confirmed by the server, prevents duplicates, and keeps failed chats', async () => {
  const deletion = deferred(); let calls = 0;
  const workspace = await loadWorkspace({ read: async () => fixtures.empty_detail,
    remove: () => { calls++; return deletion.promise; } });
  await workspace.open('a'); workspace.setDraft('keep');
  const first = workspace.remove(); assert.equal(await workspace.remove(), false); assert.equal(calls, 1);
  deletion.reject(new Error('Offline')); assert.equal(await first, false);
  assert.equal(workspace.getSnapshot().draft, 'keep'); assert.ok(workspace.getSnapshot().detail);
});

test('support links accept HTTPS and call actions and reject executable metadata', async () => {
  const { safeSupportUrl } = await import('../src/frontend/src/features/reflection-chat/supportLinks.js');
  assert.equal(safeSupportUrl('https://example.test/support'), 'https://example.test/support');
  assert.equal(safeSupportUrl('tel:+1234'), 'tel:+1234');
  for (const value of ['javascript:alert(1)', 'data:text/html,bad', '//evil.test', 'https://user:pass@example.test', 'tel:abc', 'https://a.test/\n']) assert.equal(safeSupportUrl(value), null);
});

test('older pages remain chronological, deduplicate boundaries and preserve current metadata', async () => {
  const turn = fixtures.turn_responses.reflection;
  const workspace = await loadWorkspace({ read: async (id, before) => ({ ...fixtures.empty_detail,
    chat: { ...fixtures.chat, revision: before ? 0 : 2 },
    turns: before ? [{ ...turn, turn_id: 'older', revision: 1 }] : [{ ...turn, turn_id: 'newer', revision: 2 }],
    next_before_revision: before ? null : 2 }) });
  await workspace.open('a'); await workspace.older();
  assert.deepEqual(workspace.getSnapshot().detail.turns.map(turn => turn.revision), [1, 2]);
  assert.equal(workspace.getSnapshot().detail.chat.revision, 2);
});

test('journal access adapter sends explicit consent and optimistic version', async () => {
  const calls = [], signal = new AbortController().signal;
  const api = createChatApi(async (...args) => { calls.push(args); return fixtures.journal_access_response; });
  await api.access('id', fixtures.journal_access_request, signal);
  assert.deepEqual(calls[0], ['/api/reflection-chats/id', { method: 'PATCH', body: fixtures.journal_access_request, signal }]);
});

test('confirmation unlocks a legacy chat exactly once and keeps its draft', async () => {
  const patch = deferred(); let enabled = false, patches = 0, sends = 0;
  const metadata = () => ({ ...fixtures.chat, use_journals: enabled, journal_access_version: Number(enabled) });
  const workspace = await loadWorkspace({
    read: async () => ({ ...fixtures.empty_detail, chat: metadata() }),
    access: async (id, body) => {
      patches++;
      assert.deepEqual(body, { use_journals: true, expected_journal_access_version: 0 });
      await patch.promise; enabled = true; return metadata();
    },
    list: async () => fixtures.empty_list,
    send: async () => { sends++; return fixtures.turn_responses.grounded_reflection; },
  });
  await workspace.open('a'); workspace.setDraft('What did I do last week?');
  await workspace.send('en'); assert.equal(sends, 0);
  const confirming = workspace.confirmJournalAccess();
  assert.ok(workspace.getSnapshot().accessPending);
  await workspace.confirmJournalAccess(); await workspace.send('en');
  assert.equal(sends, 0);
  patch.resolve(); await confirming;
  assert.equal(workspace.getSnapshot().draft, 'What did I do last week?');
  await workspace.confirmJournalAccess(); assert.equal(patches, 1);
  await workspace.send('en'); assert.equal(sends, 1);
});

test('stale consent reloads the server setting without silently applying it again', async () => {
  let version = 0, patches = 0;
  const workspace = await loadWorkspace({ read: async () => ({ ...fixtures.empty_detail, chat: { ...fixtures.chat, use_journals: false, journal_access_version: version } }),
    access: async () => { version++; patches++; throw Object.assign(new Error('Stale'), { status: 409 }); } });
  await workspace.open('a'); await workspace.confirmJournalAccess();
  assert.equal(patches, 1); assert.equal(workspace.getSnapshot().detail.chat.use_journals, false);
  assert.equal(workspace.getSnapshot().detail.chat.journal_access_version, 1);
  assert.match(workspace.getSnapshot().error, /another tab/);
});

test('source dates use calendar dates and citations link only returned entry IDs', async () => {
  const { createRequire } = await import('node:module');
  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { MemoryRouter } = await import('react-router-dom');
  const result = await build({ entryPoints: ['src/frontend/src/features/reflection-chat/ChatSources.jsx'], bundle: true,
    write: false, platform: 'node', format: 'cjs', packages: 'external', jsx: 'automatic' });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
  const { default: Sources, sourceDate } = module.exports;
  assert.equal(sourceDate('2026-11-27'), 'Nov 27, 2026');
  const render = sources => renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(Sources, { sources })));
  assert.equal(render([]), '');
  assert.match(render(fixtures.turn_responses.grounded_reflection.sources), /href="\/journal\/3514c39a-4637-40e5-b332-4b4b423fa82c"/);
});

for (const status of [503, 409, null]) {
  test(`a pending history page survives a ${status || 'network'} turn failure`, async () => {
    const page = deferred(), calls = [];
    let historySignal;
    const firstChat = { ...fixtures.chat, id: 'current' }, olderChat = { ...fixtures.chat, id: 'older' };
    const workspace = await loadWorkspace({
      read: async () => fixtures.empty_detail,
      list: (cursor, signal) => {
        if (!cursor) return Promise.resolve({ chats: [firstChat], next_cursor: 'older-page' });
        assert.equal(cursor, 'older-page'); historySignal = signal; return page.promise;
      },
      send: async (id, body) => { calls.push(body); throw Object.assign(new Error('Try again'), { status }); },
    });
    await workspace.open('current'); await workspace.list();
    const history = workspace.list(true);
    workspace.setDraft('A fictional follow-up'); await workspace.send('en');
    assert.equal(historySignal.aborted, false);
    assert.equal(workspace.getSnapshot().draft, 'A fictional follow-up');
    assert.equal(workspace.getSnapshot().cursor, 'older-page');
    assert.deepEqual(workspace.getSnapshot().chats, [firstChat]);
    page.resolve({ chats: [olderChat], next_cursor: null }); await history;
    assert.equal(workspace.getSnapshot().listStatus, 'ready');
    assert.deepEqual(workspace.getSnapshot().chats, [firstChat, olderChat]);
    assert.equal(workspace.getSnapshot().cursor, null);
    await workspace.send('en');
    assert.equal(calls[0].turn_id, calls[1].turn_id);
    workspace.cancelAll();
  });
}

test('history failure retains loaded chats and pagination and can be explicitly retried', async () => {
  let fail = false;
  const firstChat = { ...fixtures.chat, id: 'current' };
  const workspace = await loadWorkspace({
    list: async cursor => {
      if (!cursor) return { chats: [firstChat], next_cursor: 'older-page' };
      if (fail) throw new Error('History unavailable');
      return { chats: [{ ...fixtures.chat, id: 'older' }], next_cursor: null };
    },
  });
  await workspace.list(); fail = true; await workspace.list(true);
  assert.equal(workspace.getSnapshot().listStatus, 'error');
  assert.equal(workspace.getSnapshot().listError, 'History unavailable');
  assert.deepEqual(workspace.getSnapshot().chats, [firstChat]);
  assert.equal(workspace.getSnapshot().cursor, 'older-page');
  fail = false; await workspace.list(true);
  assert.equal(workspace.getSnapshot().listStatus, 'ready');
  assert.equal(workspace.getSnapshot().listError, '');
  assert.deepEqual(workspace.getSnapshot().chats.map(chat => chat.id), ['current', 'older']);
});

test('successful turns supersede older history refreshes without accepting stale results', async () => {
  const oldPage = deferred(); let reads = 0, oldSignal;
  const workspace = await loadWorkspace({
    read: async () => fixtures.empty_detail,
    list: (cursor, signal) => {
      if (++reads === 1) { oldSignal = signal; return oldPage.promise; }
      return Promise.resolve({ chats: [{ ...fixtures.chat, title: 'Fresh title' }], next_cursor: null });
    },
    send: async () => fixtures.turn_responses.reflection,
  });
  await workspace.open(fixtures.chat.id); const oldRead = workspace.list();
  workspace.setDraft('A fictional experience'); await workspace.send('en');
  assert.equal(oldSignal.aborted, true);
  oldPage.resolve({ chats: [{ ...fixtures.chat, title: 'Stale title' }], next_cursor: 'stale' }); await oldRead;
  assert.equal(workspace.getSnapshot().chats[0].title, 'Fresh title');
  assert.equal(workspace.getSnapshot().detail.chat.title, 'Fresh title');
  assert.equal(workspace.getSnapshot().listStatus, 'ready');
});

test('account changes discard late history even when the transport ignores cancellation', async () => {
  const oldPage = deferred(); let reads = 0, oldSignal;
  const workspace = await loadWorkspace({ list: (cursor, signal) => {
    if (++reads === 1) { oldSignal = signal; return oldPage.promise; }
    return Promise.resolve({ chats: [{ ...fixtures.chat, id: 'new-account-chat' }], next_cursor: null });
  } });
  const oldRead = workspace.list(); workspace.clear(); await workspace.list();
  oldPage.resolve({ chats: [{ ...fixtures.chat, id: 'old-account-chat' }], next_cursor: 'old' }); await oldRead;
  assert.equal(oldSignal.aborted, true);
  assert.deepEqual(workspace.getSnapshot().chats.map(chat => chat.id), ['new-account-chat']);
  assert.equal(workspace.getSnapshot().cursor, null);
});
