import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'vite';
import { launchBrowser } from './helpers/browser.js';

function installFixture() {
  const originalFetch = fetch, OriginalSocket = WebSocket;
  const config = JSON.parse(localStorage.getItem('record-test-config') || '{}');
  const f = window.__record = { identity: Math.random(), requests: [], uploads: [], writes: [], revoked: [],
    upload: 'success', proofread: 'success', save: 'success', ...config };
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const originalSet = Storage.prototype.setItem;
  Storage.prototype.setItem = function(key, value) {
    if (this === sessionStorage && key.startsWith('aurajournal:journal-draft:')) f.writes.push(JSON.parse(value));
    return originalSet.call(this, key, value);
  };
  const revoke = URL.revokeObjectURL;
  URL.revokeObjectURL = url => { f.revoked.push(url); revoke.call(URL, url); };
  window.fetch = async (url, options = {}) => {
    const path = new URL(url, location.origin).pathname, method = options.method || 'GET';
    if (!path.startsWith('/api/')) return originalFetch(url, options);
    f.requests.push({ path, method, ...(typeof options.body === 'string' ? { body: JSON.parse(options.body) } : {}) });
    const user = { id: localStorage.getItem('record-test-user') || 'record-user-a', email: 'record@example.test' };
    if (path === '/api/auth/me') return localStorage.getItem('record-test-out') ? json({}, 401) : json(user);
    if (path === '/api/auth/login') { localStorage.removeItem('record-test-out'); return json(user); }
    if (path === '/api/auth/logout') { localStorage.setItem('record-test-out', '1'); return json({}); }
    if (path === '/api/ai/suggest-title' || path === '/api/ai/suggest-metadata') {
      if (f.titleMode === '503') return json({}, 503);
      const metadata = path === '/api/ai/suggest-metadata';
      return json({ suggested_title: metadata && !JSON.parse(options.body).include_title ? null : 'A recorded afternoon',
        ...(metadata ? { suggested_category: 'personal' } : {}) });
    }
    if (path === '/api/test/proofread') {
      if (f.proofread === 'hold') await new Promise(resolve => { f.releaseProofread = resolve; });
      return f.proofread === 'fail' ? json({}, 503) : json({ proofread_content: 'Proofread live journal.' });
    }
    if (path === '/api/transcriptions') {
      f.uploads.push({ signal: options.signal, size: options.body.size, type: options.headers['Content-Type'] });
      if (f.upload === 'hold') await new Promise(resolve => { f.releaseUpload = resolve; });
      if (f.upload === 'fail') return json({}, 503);
      return json({ transcript: f.uploadText ?? 'Uploaded recording journal.', outcome: f.uploadText === '' ? 'no_speech' : 'transcribed' });
    }
    if (path === '/api/entries' && method === 'POST') {
      if (f.save === 'hold') await new Promise(resolve => { f.releaseSave = resolve; });
      if (f.save === '422' || f.save === '503' || f.save === '401') return json({ detail: 'Review the journal.' }, Number(f.save));
      const entry = { id: crypto.randomUUID(), ...JSON.parse(options.body), content: JSON.parse(options.body).content.trim(),
        created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ai_summary: null };
      const entries = JSON.parse(localStorage.getItem('record-test-entries') || '[]');
      localStorage.setItem('record-test-entries', JSON.stringify([entry, ...entries]));
      if (f.save === 'network') throw new Error('Response lost after commit');
      return json(entry, 201);
    }
    if (path === '/api/entries' && method === 'GET') return json(JSON.parse(localStorage.getItem('record-test-entries') || '[]'));
    if (method === 'GET' && path.startsWith('/api/entries/')) {
      const saved = JSON.parse(localStorage.getItem('record-test-entries') || '[]').find(row => path === `/api/entries/${row.id}`);
      if (saved) return json(saved);
    }
    return json({ detail: 'Fixture endpoint not configured' }, 404);
  };
  class Socket extends EventTarget {
    constructor(url) {
      super();
      if (!url.includes('/api/transcriptions/live')) return new OriginalSocket(url);
      this.readyState = 1; this.bufferedAmount = 0;
      setTimeout(() => this.emit(f.local ? { type: 'error', code: 'provider_unavailable', message: 'Live unavailable' }
        : { type: 'ready', session_id: 'fixture-take', accepted_mime_types: ['audio/webm;codecs=opus'] }), 0);
    }
    emit(value) { if (this.readyState === 1) this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(value) })); }
    send(value) {
      if (typeof value !== 'string') return;
      const event = JSON.parse(value), session_id = 'fixture-take';
      if (event.type === 'start') {
        this.emit({ type: 'started', session_id });
        if (f.outcome !== 'no_speech') this.emit({ type: 'segment', session_id, segment_id: 'a', order: 0, revision: 0, is_final: false, text: 'Original live' });
      }
      if (event.type === 'finish') {
        const complete = () => {
          if (f.outcome !== 'no_speech') this.emit({ type: 'segment', session_id, segment_id: 'a', order: 0, revision: 1, is_final: true, text: f.liveText ?? 'Original live journal.' });
          if (f.outcome === 'incomplete') this.emit({ type: 'segment', session_id, segment_id: 'b', order: 1, revision: 0, is_final: false, text: 'Unconfirmed tail' });
          this.emit({ type: 'complete', session_id, final_count: f.outcome === 'no_speech' ? 0 : 1, outcome: f.outcome || 'transcribed' });
        };
        if (f.holdFinish) f.releaseFinish = complete; else complete();
      }
    }
    close() { this.readyState = 3; }
  }
  window.WebSocket = Socket;
}

const screenshotDirectory = resolve(tmpdir(), 'aurajournal-pr2-screenshots');
const binary = process.env.BROWSER_BIN || ['/usr/bin/chromium', '/usr/bin/google-chrome', '/opt/brave.com/brave/brave'].find(existsSync);
test('recording uses shared journal ownership, recovery and saving in Chromium', { skip: !binary && 'Set BROWSER_BIN', timeout: 180000 }, async context => {
  const server = await createServer({ root: resolve('src/frontend'), configFile: resolve('src/frontend/vite.config.js'), logLevel: 'error',
    define: { 'import.meta.env.VITE_RECORD_PROOFREAD_PATH': '"/api/test/proofread"' }, server: { host: '127.0.0.1', port: 0 } });
  await server.listen(); context.after(() => server.close());
  const browser = await launchBrowser(binary); context.after(() => browser.close());
  await browser.call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.call('Page.addScriptToEvaluateOnNewDocument', { source: `(${installFixture.toString()})()` });
  const errors = [], dialogs = []; let accept = false;
  browser.on('Runtime.exceptionThrown', event => errors.push(event.exceptionDetails.exception?.description || event.exceptionDetails.text));
  browser.on('Page.javascriptDialogOpening', event => {
    dialogs.push(event); browser.call('Page.handleJavaScriptDialog', { accept: event.type === 'beforeunload' || accept });
  });
  const evaluate = browser.evaluate, wait = browser.waitFor;
  const click = async selector => { await wait(`document.querySelector(${JSON.stringify(selector)})`); await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`); };
  const button = label => `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)})`;
  const clickText = async label => { await wait(button(label)); await evaluate(`${button(label)}.click()`); };
  const fill = async (text, field = '#journal-content') => {
    await evaluate(`document.querySelector(${JSON.stringify(field)}).focus();document.querySelector(${JSON.stringify(field)}).select()`);
    await browser.call('Input.insertText', { text });
  };
  const navigate = async (path, ready = '.record-page') => { await browser.call('Page.navigate', { url: origin + path }); await wait(`document.querySelector(${JSON.stringify(ready)})`); };
  const fresh = async config => {
    await evaluate(`localStorage.setItem('record-test-config',${JSON.stringify(JSON.stringify(config))});localStorage.removeItem('record-test-out');localStorage.removeItem('record-test-user');Object.keys(sessionStorage).filter(k=>k.startsWith('aurajournal:journal-draft:')).forEach(k=>sessionStorage.removeItem(k))`).catch(() => {});
    await navigate('/record');
  };
  const start = async (local = false) => {
    await click('.record-trigger');
    if (local) { await wait("document.querySelector('.record-page')?.dataset.recordPhase==='error'"); await clickText('Record locally instead'); }
    await wait("document.querySelector('.record-page')?.dataset.recordPhase==='recording'");
    assert.equal(await evaluate("document.querySelector('textarea')"), null);
    await evaluate('new Promise(resolve=>setTimeout(resolve,350))');
  };
  const stop = () => click('.record-trigger');
  const review = () => wait("document.querySelector('.record-review-page .journal-editor')?.getAttribute('aria-busy') === 'false'");
  const submit = () => click('.journal-editor button[type=submit]');
  const posts = () => evaluate("__record.requests.filter(r=>r.path==='/api/entries'&&r.method==='POST')");
  const keys = () => evaluate("Object.keys(sessionStorage).filter(k=>k.startsWith('aurajournal:journal-draft:'))");
  await navigate('/record');

  await context.test('live finalization and optional proofreading hand off once with audio, original and disclosure', async () => {
    await fresh({ holdFinish: true }); await start(); await stop(); await wait('__record.releaseFinish');
    assert.equal(await evaluate("document.querySelector('textarea')"), null);
    await evaluate('__record.releaseFinish()'); await review();
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'Proofread live journal.');
    assert.equal(await evaluate("document.querySelectorAll('textarea').length"), 1);
    assert.equal(await evaluate("document.querySelector('#record-draft,.record-save')"), null);
    assert.ok(await evaluate("document.querySelector('audio')?.src.startsWith('blob:')"));
    assert.match(await evaluate("document.querySelector('.record-original').textContent"), /Original live journal/);
    assert.match(await evaluate("document.querySelector('#journal-art-disclosure').textContent"), /Groq.*PixelLab/);
    assert.equal(await evaluate('__record.writes.filter(row=>!row.draft.title && !row.draft.category).length'), 1);
    await fill('My edited recording.'); await evaluate('dispatchEvent(new Event("resize"))');
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'My edited recording.');
    assert.equal((await posts()).length, 0);
    await click('.record-original summary'); await clickText('Replace draft with original transcript');
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'My edited recording.');
    accept=true; await clickText('Replace draft with original transcript'); accept=false;
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'Original live journal.');
  });

  await context.test('voice title failures save the complete reviewed writing with a date title', async () => {
    await fresh({ titleMode: '503' }); await start(); await stop(); await review();
    assert.equal((await posts()).length, 0);
    assert.match(await evaluate("document.querySelector('.journal-editor-review').textContent"), /unavailable/);
    await submit(); await wait("document.querySelector('.entry-paper')");
    assert.equal((await posts()).length, 1);
    assert.match((await posts())[0].body.title, /^Journal · /);
    assert.equal((await posts())[0].body.content, 'Proofread live journal.');
    assert.equal(await evaluate("document.querySelector('.entry-text').textContent"), 'Proofread live journal.');
    assert.match(await evaluate("document.querySelector('.aj-notice').textContent"), /journal is saved/);
  });

  await context.test('voice creation obtains title and category with one metadata request', async () => {
    await fresh({}); await start(); await stop(); await review();
    assert.equal((await posts()).length, 0);
    assert.equal(await evaluate("document.querySelector('#journal-title').value"), 'A recorded afternoon');
    assert.equal(await evaluate("document.querySelector('#journal-category').value"), 'personal');
    assert.equal(await evaluate("document.querySelector('#journal-title').readOnly"), false);
    await evaluate("const title=document.querySelector('#journal-title');title.focus();title.select()");
    await browser.call('Input.insertText', { text: 'My reviewed recording' });
    await evaluate("const category=document.querySelector('#journal-category');category.value='habits';category.dispatchEvent(new Event('change',{bubbles:true}))");
    await submit(); await wait("document.querySelector('.entry-paper')");
    const requests = await evaluate("__record.requests.filter(row=>row.path.startsWith('/api/ai/'))");
    assert.equal(requests.length, 1);
    assert.equal(requests[0].path, '/api/ai/suggest-metadata');
    assert.equal(requests[0].body.include_title, true);
    assert.equal((await posts())[0].body.category, 'habits');
    assert.equal((await posts())[0].body.title, 'My reviewed recording');
  });

  await context.test('failed, disabled or skipped proofreading keeps original; late AI cannot replace edits', async () => {
    for (const proofread of ['fail', 'disabled', 'hold']) {
      await fresh({ proofread: proofread === 'disabled' ? 'success' : proofread });
      await evaluate(`localStorage.setItem('aurajournal-preferences',JSON.stringify({proofread:${proofread !== 'disabled'}}))`);
      await navigate('/record'); await start(); await stop();
      if (proofread === 'hold') { await wait('__record.releaseProofread'); await clickText('Review original now'); }
      await review(); assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'Original live journal.');
      await fill('My correction.');
      if (proofread === 'hold') await evaluate('__record.releaseProofread()');
      assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'My correction.');
    }
    await evaluate("localStorage.removeItem('aurajournal-preferences')");
  });

  await context.test('incomplete, no-speech and oversized transcripts enter shared manual review without losing text', async () => {
    for (const config of [{ outcome: 'incomplete' }, { outcome: 'no_speech' }, { liveText: '😀'.repeat(5001) }]) {
      await fresh(config); await start(); await stop(); await review();
      if (config.outcome === 'incomplete') assert.match(await evaluate("document.querySelector('.record-original').textContent"), /Unconfirmed tail/);
      if (config.outcome === 'no_speech') assert.equal(await evaluate("document.querySelector('#journal-content').value"), '');
      if (config.liveText) assert.equal(await evaluate("[...document.querySelector('#journal-content').value].length"), 5001);
      await submit();
      if (config.outcome !== 'incomplete') { assert.equal((await posts()).length, 0); await fill('Manually reviewed.'); }
    }
  });

  await context.test('local automatic upload blocks premature initialization and then seeds its exact transcript', async () => {
    await fresh({ local: true, upload: 'hold' }); await start(true); await stop(); await wait('__record.releaseUpload');
    assert.equal(await evaluate("document.querySelector('.journal-editor')"), null);
    assert.equal(await evaluate('__record.writes.length'), 0);
    assert.ok(await evaluate("document.querySelector('audio')?.src.startsWith('blob:')"));
    await evaluate("__record.upload='success';__record.releaseUpload()"); await review();
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'Uploaded recording journal.');
    assert.equal(await evaluate('__record.uploads.length'), 1); assert.equal(await evaluate('__record.writes.filter(row=>!row.draft.title && !row.draft.category).length'), 1);
    assert.equal(await evaluate('__record.uploads[0].type'), 'audio/webm;codecs=opus');
    assert.ok(await evaluate('__record.uploads[0].size>0'));
  });

  await context.test('upload retry/cancel keeps edited and intentionally empty drafts; replacement requires confirmation', async () => {
    await fresh({ local: true, upload: 'fail' }); await start(true); await stop(); await review(); await fill('Keep my edits.');
    await evaluate("__record.upload='hold'"); await clickText('Retry transcription'); await wait('__record.releaseUpload');
    await fill('Edited while retrying.'); await submit(); assert.equal((await posts()).length, 0);
    await clickText('Cancel transcription'); await wait("document.querySelector('.record-review-page')?.dataset.recordPhase==='review'");
    assert.equal(await evaluate("__record.uploads.at(-1).signal.aborted"), true);
    await evaluate("__record.upload='success';__record.releaseUpload()");
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'Edited while retrying.');
    await clickText('Retry transcription'); await wait("document.querySelector('.record-original[open]')");
    await clickText('Replace draft with uploaded transcript');
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'Edited while retrying.');
    accept = true; await clickText('Replace draft with uploaded transcript'); accept = false;
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'Uploaded recording journal.');
    await fresh({ local: true, upload: 'fail' }); await start(true); await stop(); await review(); await fill('');
    await evaluate("__record.upload='success'"); await clickText('Retry transcription');
    await wait("document.querySelector('.record-original[open]')");
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), '');
  });

  await context.test('recording and typed drafts survive independently; another take and refresh retain edited text only', async () => {
    await fresh({}); await navigate('/journal/new', '.journal-editor'); await fill('Typed draft.');
    await navigate('/record'); await start(); await stop(); await review(); await fill('First recording edits.');
    const first = (await keys()).find(k => k.includes('record%3A')); assert.ok(first);
    accept = true; await clickText('Keep draft and record another'); accept = false;
    await wait("document.querySelector('.record-page')?.dataset.recordPhase==='ready'");
    await start(); await stop(); await review(); await fill('Second recording edits.');
    assert.equal((await keys()).length, 3);
    await navigate('/record'); await wait("document.querySelectorAll('.record-draft-recovery li').length===2");
    await click('.record-draft-recovery li:first-child a'); await review();
    assert.match(await evaluate("document.querySelector('.record-review-tools').textContent"), /original audio.*no longer available/);
    assert.equal(await evaluate("document.querySelector('audio')"), null);
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'Second recording edits.');
    const url = await evaluate('location.href'); await navigate(new URL(url).pathname + new URL(url).search, '.record-review-page');
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'Second recording edits.');
    accept = true; await clickText('Discard draft'); accept = false; await wait("document.querySelector('.record-page')");
    assert.equal((await keys()).length, 2); assert.ok((await keys()).includes(first));
    await navigate('/journal/new', '.journal-editor'); assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'Typed draft.');
  });

  await context.test('expired recovery links report missing text and do not recreate the expired draft', async () => {
    await fresh({}); await start(); await stop(); await review();
    const key = (await keys())[0];
    const draftId = decodeURIComponent(key.slice(key.lastIndexOf(':') + 1));
    await evaluate(`(() => {const key=${JSON.stringify(key)},record=JSON.parse(sessionStorage.getItem(key));record.updatedAt=Date.now()-86400001;sessionStorage.setItem(key,JSON.stringify(record));})()`);
    await navigate('/record?draft=' + encodeURIComponent(draftId), '.record-review-page');
    assert.match(await evaluate("document.querySelector('.record-review-tools').textContent"), /could not be recovered/);
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), '');
    assert.equal((await keys()).length, 0);
    assert.equal(await evaluate("document.querySelector('audio')"), null);
  });

  await context.test('shared saving verifies identity, date and disclosure; failure retains audio; duplicates and navigation are blocked', async () => {
    await fresh({}); await start(); await stop(); await review(); await fill('Save this recording.');
    await fill('Recorded title', '#journal-title');
    await evaluate("const category=document.querySelector('#journal-category');category.value='habits';category.dispatchEvent(new Event('change',{bubbles:true}));");
    const audio = await evaluate("document.querySelector('audio').src");
    await evaluate("__record.save='422'"); await submit(); await wait("document.querySelector('.journal-editor .aj-error[role=alert]')");
    assert.equal(await evaluate("document.querySelector('audio').src"), audio);
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'Save this recording.');
    await evaluate("__record.save='hold';document.querySelector('.journal-editor').requestSubmit();document.querySelector('.journal-editor').requestSubmit()");
    await wait('__record.releaseSave'); assert.equal((await posts()).length, 2);
    const before = dialogs.length; await click('.aj-back'); assert.equal(dialogs.length, before);
    assert.equal(await evaluate('location.pathname'), '/record');
    await click('.record-sidebar-toggle'); await click('.is-drawer a[href="/history"]');
    assert.equal(dialogs.length, before); assert.equal(await evaluate('location.pathname'), '/record');
    await browser.call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', windowsVirtualKeyCode: 27 });
    await evaluate("__record.save='success';__record.releaseSave()"); await wait("document.querySelector('.entry-paper')");
    const sent = (await posts()).at(-1).body;
    assert.deepEqual(Object.keys(sent).sort(), ['category', 'content', 'journal_date', 'title']);
    assert.match(sent.journal_date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(sent.title, 'Recorded title'); assert.equal(sent.category, 'habits');
    assert.ok(await evaluate(`__record.revoked.includes(${JSON.stringify(audio)})`)); assert.equal((await keys()).length, 0);
    assert.match(await evaluate('location.pathname'), /^\/journal\//);
    assert.equal(await evaluate("document.querySelector('.entry-text').textContent"), 'Save this recording.');
    assert.equal(await evaluate("document.querySelector('.entry-title h1').textContent"), 'Recorded title');
  });

  await context.test('uncertain results stay locked after refresh and are discoverable without audio', async () => {
    await fresh({ save: 'network' }); await start(); await stop(); await review(); await submit();
    await wait("document.querySelector('.journal-save-uncertain')"); assert.equal((await posts()).length, 1);
    assert.ok(await evaluate("Boolean(document.querySelector('audio'))"));
    await navigate('/record'); await click('.record-draft-recovery a'); await review();
    assert.equal(await evaluate("document.querySelector('.journal-editor button[type=submit]').disabled"), true);
    await submit(); assert.equal((await posts()).length, 0); assert.equal(await evaluate("document.querySelector('audio')"), null);
  });

  await context.test('capture and review links, browser Back/Forward and account departures confirm once', async () => {
    await fresh({}); await navigate('/', '.home-page');
    await click('.home-record-link');
    await wait("document.querySelector('.record-page')"); await start();
    let before = dialogs.length; await evaluate('history.back();new Promise(resolve=>setTimeout(resolve,100))');
    assert.equal(dialogs.length, before + 1); assert.equal(await evaluate('location.pathname'), '/record');
    await stop(); await review(); before = dialogs.length; await click('.aj-back');
    assert.equal(dialogs.length, before + 1); assert.equal(await evaluate('location.pathname'), '/record');
    await click('.account-trigger'); await wait("document.querySelector('.account-panel')"); await clickText('Log out');
    assert.equal(dialogs.length, before + 2); assert.equal(await evaluate('location.pathname'), '/record');
    await browser.call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', windowsVirtualKeyCode: 27 });
    accept = true; await evaluate('history.back()'); await wait("document.querySelector('.home-page')"); accept = false;
    await evaluate('history.forward()'); await review();
    assert.match(await evaluate("document.querySelector('.record-review-page').textContent"), /Recovered journal text/);
    assert.equal(await evaluate("document.querySelector('audio')"), null);
  });

  await context.test('account changes and session expiry recover only the originating account’s journal', async () => {
    await fresh({}); await start(); await stop(); await review(); await fill('Private account A.');
    await evaluate("localStorage.setItem('record-test-user','record-user-b');dispatchEvent(new Event('aurajournal:unauthorized'))"); await wait("location.pathname==='/login'");
    await navigate('/record'); assert.equal(await evaluate("document.querySelector('.record-draft-recovery')"), null);
    await evaluate("localStorage.setItem('record-test-user','record-user-a')"); await navigate('/record');
    await click('.record-draft-recovery a'); await review(); assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'Private account A.');
    await evaluate("__record.save='401'"); await submit(); await wait("location.pathname==='/login'");
    await navigate('/record'); await click('.record-draft-recovery a'); await review();
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'Private account A.');
    assert.equal(await evaluate("document.querySelector('.journal-editor button[type=submit]').disabled"), true);
  });

  await context.test('storage failures keep text and audio; desktop/mobile themes remain usable', async () => {
    await fresh({}); await start(); await stop(); await review();
    await evaluate("Storage.prototype.setItem=()=>{throw new DOMException('Full','QuotaExceededError')}"); await fill('Still safe in memory.');
    assert.match(await evaluate("document.querySelector('.journal-editor').textContent"), /recovery cannot be guaranteed/);
    assert.ok(await evaluate("Boolean(document.querySelector('audio'))"));
    await mkdir(screenshotDirectory, { recursive: true });
    for (const width of [1440, 390, 320]) {
      await browser.call('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 768 });
      for (const theme of ['light', 'dark']) {
        await evaluate(`document.documentElement.dataset.theme=${JSON.stringify(theme)};scrollTo(0,0)`);
        assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'), true);
        await browser.screenshot(resolve(screenshotDirectory, `review-${width}-${theme}.png`));
      }
    }
  });
  assert.deepEqual(errors, []);
});
