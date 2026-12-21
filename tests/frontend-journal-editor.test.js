import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createJournalDraft, hasJournalText, journalLength, journalPayload, validJournalDate, validateJournalDraft } from '../src/frontend/src/features/journal/journalValidation.js';
import { createJournalDraftStore, JOURNAL_DRAFT_RETENTION } from '../src/frontend/src/features/journal/journalDraftStorage.js';

const draft = changes => createJournalDraft({ content: 'A quiet moment.', journal_date: '2026-12-06', ...changes });
const memory = () => {
  const values = new Map();
  return { values, getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
};

test('device drafts restore the review stage while old drafts still require review', () => {
  const storage = memory();
  const store = createJournalDraftStore({ userId: 'writer', storage: () => storage });
  store.write(draft({ title: '', category: '' }), 'idle', undefined, 'review');
  assert.equal(store.read().reviewStage, 'review');
  assert.equal(store.read().draft.title, '');
  const old = JSON.parse(storage.getItem(store.key)); delete old.reviewStage;
  storage.setItem(store.key, JSON.stringify(old));
  assert.equal(store.read().reviewStage, 'draft');
  store.write(draft(), 'uncertain', undefined, 'review');
  assert.equal(store.read().attempt, 'uncertain');
  assert.equal(store.read().reviewStage, 'review');
});

test('empty and seeded journal drafts preserve exact content and metadata without adopting unrelated fields', () => {
  assert.equal(hasJournalText(createJournalDraft()), false);
  assert.equal(createJournalDraft().content, '');
  assert.deepEqual(draft({ title: 'Morning', category: 'supplied-by-another-feature', token: 'excluded' }), {
    title: 'Morning', category: 'supplied-by-another-feature', content: 'A quiet moment.', journal_date: '2026-12-06',
  });
  assert.equal(draft({ content: '\nA transcript.\n' }).content, '\nA transcript.\n');
});

test('validation rejects blank and over-limit writing without truncating, and counts Unicode like the Python API', () => {
  for (const content of ['', '  \n\t ']) assert.ok(validateJournalDraft(draft({ content })).content);
  assert.deepEqual(validateJournalDraft(draft({ content: 'x'.repeat(5000) })), {});
  const tooLong = draft({ content: 'x'.repeat(5001) });
  assert.ok(validateJournalDraft(tooLong).content);
  assert.equal(tooLong.content.length, 5001);
  assert.equal(journalLength('🌿'.repeat(5000)), 5000);
  assert.deepEqual(validateJournalDraft(draft({ content: '🌿'.repeat(5000) })), {});
});

test('dates match Python calendar-date rules, including leap years and supported boundaries', () => {
  for (const date of ['0001-01-01', '0099-12-31', '2000-02-29', '2024-02-29', '9999-12-31']) assert.equal(validJournalDate(date), true, date);
  for (const date of ['', '0000-01-01', '1900-02-29', '2026-02-29', '2026-04-31', '2026-00-01', '2026-12-00', '2026-12-06T10:00:00Z', '2026-1-01']) {
    assert.equal(validJournalDate(date), false, date);
    assert.ok(validateJournalDraft(draft({ journal_date: date })).journal_date);
  }
});

test('metadata payload trims optional titles and validates categories and Unicode length', () => {
  assert.deepEqual(journalPayload(draft()), { content: 'A quiet moment.', journal_date: '2026-12-06', title: null, category: null });
  assert.deepEqual(journalPayload(draft({ title: '  Morning  ', category: 'personal' })), {
    content: 'A quiet moment.', journal_date: '2026-12-06', title: 'Morning', category: 'personal',
  });
  assert.equal(journalPayload(draft({ title: ' 🌿  ' })).title, '🌿');
  assert.deepEqual(validateJournalDraft(draft({ title: '🌿'.repeat(100) })), {});
  assert.ok(validateJournalDraft(draft({ title: '🌿'.repeat(101) })).title);
  assert.ok(validateJournalDraft(draft({ title: 'Two\nlines' })).title);
  assert.ok(validateJournalDraft(draft({ category: 'uncategorized' })).category);
  assert.throws(() => journalPayload(draft({ category: 'unknown' })), /Review your journal/);
});

test('recoverable drafts are isolated by authenticated account and draft source', () => {
  const storage = memory();
  const make = (userId, draftId) => createJournalDraftStore({ userId, draftId, storage: () => storage });
  const a = make('account-a', 'new'), b = make('account-b', 'new'), recorded = make('account-a', 'take-1');
  assert.equal(a.write(draft({ title: 'local metadata' }), 'uncertain'), true);
  assert.equal(a.read().draft.title, 'local metadata');
  assert.equal(a.read().attempt, 'uncertain');
  assert.equal(b.read().status, 'empty');
  assert.equal(recorded.read().status, 'empty');
  assert.throws(() => make(''), /authenticated user/);
  assert.equal(a.clear(), true);
  assert.equal(a.read().status, 'empty');
});

test('storage retains a whitelisted draft only, expires it after 24 hours and does not touch unrelated keys', () => {
  const storage = memory(); let now = 100;
  storage.setItem('unrelated', 'keep');
  const store = createJournalDraftStore({ userId: 'a', storage: () => storage, now: () => now });
  store.write({ ...draft(), audio: new Blob(['audio']), token: 'secret', user: { email: 'private' } });
  const persisted = JSON.parse(storage.getItem(store.key));
  assert.deepEqual(Object.keys(persisted.draft).sort(), ['category', 'content', 'journal_date', 'title']);
  now += JOURNAL_DRAFT_RETENTION - 1;
  assert.equal(store.read().status, 'restored');
  now += 1;
  assert.equal(store.read().status, 'expired');
  assert.equal(storage.getItem(store.key), null);
  assert.equal(storage.getItem('unrelated'), 'keep');
});

test('corrupt, unavailable and full storage never throw or erase in-memory input', () => {
  const storage = memory();
  const store = createJournalDraftStore({ userId: 'a', storage: () => storage });
  for (const raw of ['{broken', 'null', JSON.stringify({ version: 1, updatedAt: Date.now(), attempt: 'idle', draft: { content: 'partial' } })]) {
    storage.setItem(store.key, raw);
    assert.equal(store.read().status, 'unavailable');
  }
  const blocked = createJournalDraftStore({ userId: 'a', storage() { throw new Error('Blocked'); } });
  assert.equal(blocked.read().status, 'unavailable');
  assert.equal(blocked.write(draft()), false);
  assert.equal(blocked.clear(), false);
  storage.setItem = () => { throw new Error('Full'); };
  assert.equal(store.write(draft()), false);
});

async function loadComponents() {
  const result = await build({ stdin: {
    contents: 'export {default as Editor} from "./features/journal/JournalEditor.jsx"; export {default as Page} from "./pages/JournalEditorPage.jsx"; export * from "./features/journal/journalServices.js";',
    resolveDir: fileURLToPath(new URL('../src/frontend/src/', import.meta.url)), loader: 'jsx',
  }, bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external', jsx: 'automatic',
  plugins: [{ name: 'editor-context', setup(builder) {
    builder.onLoad({ filter: /[\\/]lib[\\/]api\.js$/ }, () => ({ contents: 'export const api=(...args)=>globalThis.__journalApi(...args); export const getAuthEpoch=()=>0; export const subscribeAuthChanges=()=>()=>{};', loader: 'js' }));
    builder.onLoad({ filter: /[\\/]auth[\\/]Auth\.jsx$/ }, () => ({ contents: 'export const useAuth=()=>({user:{id:"editor-user",email:"writer@example.test"}});', loader: 'js' }));
  } }], });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
  return module.exports;
}
const components = loadComponents();
const render = (Component, props) => renderToStaticMarkup(React.createElement(MemoryRouter, {}, React.createElement(Component, props)));

test('journal creation uses product labels and keeps privacy available without technical hints', async () => {
  const { Editor } = await components;
  const html = render(Editor, { value: draft(), onChange() {}, automaticTitle: true, automaticCategory: true });
  assert.doesNotMatch(html, /Groq|PixelLab|Deepgram|journal-title-hint|journal-category-hint|left blank|Choose automatically/);
  assert.match(html, /AI artwork/);
  assert.match(html, /href="\/privacy"/);
  assert.match(html, /<label for="journal-category">Category<\/label>/);
  assert.match(html, /<label class="visually-hidden" for="journal-title">Title<\/label>/);
  for (const [, references] of html.matchAll(/aria-describedby="([^"]+)"/g)) {
    for (const id of references.split(' ')) assert.ok(html.includes(`id="${id}"`), id);
  }
  const invalid = render(Editor, { value: draft(), errors: { title: 'Review title.', category: 'Review category.' }, onChange() {} });
  assert.match(invalid, /aria-describedby="journal-title-error"/);
  assert.match(invalid, /aria-describedby="journal-category-error"/);
});

test('shared presentation exposes labelled title and category controls without helper copy', async () => {
  const { Editor } = await components;
  const html = render(Editor, { value: draft(), onChange() {} });
  for (const field of ['title', 'category', 'date', 'content']) assert.match(html, new RegExp(`for="journal-${field}"`));
  assert.match(html, /<select id="journal-category"/);
  assert.match(html, /<option value="" selected="">Uncategorized/);
  assert.doesNotMatch(html, /even after you log out|journal-draft-privacy/);
  assert.match(html, /A quiet moment/);
  assert.doesNotMatch(html, /maxlength=/);
  assert.doesNotMatch(html, /id="journal-title"[^>]*(?:disabled|readonly)/i);
});

test('review presentation keeps fields editable and leaves uncertain-save messaging authoritative', async () => {
  const { Editor } = await components;
  const props = { value: draft(), onChange() {}, reviewReady: true, reviewNotice: 'AI suggestions are unavailable.' };
  const html = render(Editor, props);
  assert.match(html, /Ready to review/);
  assert.match(html, /AI suggestions are unavailable/);
  assert.doesNotMatch(html, /id="journal-title"[^>]*(?:disabled|readonly)/i);
  const uncertain = render(Editor, { ...props, status: 'uncertain' });
  assert.match(uncertain, /may already be saved/);
  assert.doesNotMatch(uncertain, /Ready to review/);
  const preparing = render(Editor, { ...props, status: 'preparing', progressMessage: 'Choosing category…' });
  assert.match(preparing, /aria-busy="true"/);
  assert.match(preparing, /Choosing category/);
  assert.match(preparing, /id="journal-title"[^>]*readonly/i);
});

test('page interface accepts transcript and metadata without overwriting or silently dropping either', async () => {
  const { Page } = await components;
  const html = render(Page, { initialValue: draft({ title: 'Seed title', category: 'study', content: 'An initial transcript.' }), draftId: 'recording-take' });
  assert.match(html, /An initial transcript/);
  assert.match(html, /value="Seed title"/);
  assert.match(html, /value="study" selected/);
});

test('shared save uses the API client, verifies round trip and treats malformed success as uncertain', async () => {
  const { saveJournal, journalSaveFailure } = await components;
  const id = '11111111-1111-4111-8111-111111111111';
  const withMetadata = draft({ title: 'Morning', category: 'personal' });
  const controller = new AbortController();
  globalThis.__journalApi = async (path, options) => {
    assert.equal(path, '/api/entries');
    assert.equal(options.method, 'POST');
    assert.equal(options.signal, controller.signal);
    assert.deepEqual(options.body, journalPayload(withMetadata));
    assert.equal(options.idempotencyKey, undefined);
    return { id, ...options.body };
  };
  assert.equal((await saveJournal(withMetadata, { signal: controller.signal })).id, id);
  globalThis.__journalApi = async () => ({ id, content: withMetadata.content, journal_date: withMetadata.journal_date });
  await assert.rejects(saveJournal(withMetadata), /could not be confirmed/);
  for (const response of [null, {}, { id: 'bad' }, { id, ...journalPayload(draft()), content: 'wrong content' }]) {
    globalThis.__journalApi = async () => response;
    await assert.rejects(saveJournal(draft()), /could not be confirmed/);
  }
  for (const status of [undefined, 408, 500, 502, 503, 504]) assert.equal(journalSaveFailure({ status }), 'uncertain');
  for (const status of [400, 403, 422, 429]) assert.equal(journalSaveFailure({ status }), 'error');
  assert.equal(journalSaveFailure({ status: 401 }), 'session-expired');
  delete globalThis.__journalApi;
});


test('identity verification rejects stale-account cookies before journal creation', async context => {
  const { verifyJournalSession } = await components;
  const events = [];
  const original = globalThis.window;
  globalThis.window = { dispatchEvent: event => events.push(event.type) };
  context.after(() => { globalThis.window = original; delete globalThis.__journalApi; });
  globalThis.__journalApi = async (path, options) => {
    assert.equal(path, '/api/auth/me'); assert.equal(options.cache, 'no-store');
    return { id: 'writer-a' };
  };
  await verifyJournalSession('writer-a');
  await assert.rejects(verifyJournalSession('writer-b'), /account changed/);
  assert.deepEqual(events, ['aurajournal:unauthorized']);
});

test('optional title generation bounds waiting and preserves cancellation and authentication', async context => {
  const { optionalJournalTitle } = await components;
  context.after(() => { delete globalThis.__journalApi; });
  const value = draft({ content: '  Fictional complete writing.\nSecond line.  ' });
  globalThis.__journalApi = async () => ({ suggested_title: 'A quiet afternoon' });
  assert.deepEqual(await optionalJournalTitle(value), { title: 'A quiet afternoon', fallback: false });
  for (const status of [undefined, 404, 429, 502, 503, 504]) {
    globalThis.__journalApi = async () => { throw Object.assign(new Error('Unavailable'), { status }); };
    assert.deepEqual(await optionalJournalTitle(value), { title: 'Journal · 2026-12-06', fallback: true });
  }
  for (const result of [{}, { suggested_title: '' }, { suggested_title: 'x'.repeat(101) }, { suggested_title: 'Two\nlines' }]) {
    globalThis.__journalApi = async () => result;
    assert.equal((await optionalJournalTitle(value)).fallback, true);
  }
  for (const status of [401, 403, 422]) {
    globalThis.__journalApi = async () => { throw Object.assign(new Error('Stop'), { status }); };
    await assert.rejects(optionalJournalTitle(value), error => error.status === status);
  }
  const controller = new AbortController();
  globalThis.__journalApi = async () => new Promise(() => {});
  assert.equal((await optionalJournalTitle(value, { signal: controller.signal, timeoutMs: 5 })).fallback, true);
  assert.equal(controller.signal.aborted, false, 'persistence retains a valid parent signal');
  controller.abort();
  await assert.rejects(optionalJournalTitle(value, { signal: controller.signal, timeoutMs: 5 }), { name: 'AbortError' });
  assert.equal(value.content, '  Fictional complete writing.\nSecond line.  ');
});
