import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'vite';
import { launchBrowser } from './helpers/browser.js';

function installFixture() {
  const original = window.fetch;
  const id = '11111111-1111-4111-8111-111111111111';
  const fixture = window.__editor = { identity: Math.random(), requests: [], next: 'success', release: null };
  const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
  window.fetch = async (url, options = {}) => {
    const path = new URL(url, location.origin).pathname, method = options.method || 'GET';
    if (!path.startsWith('/api/')) return original(url, options);
    fixture.requests.push({ path, method, body: options.body ? JSON.parse(options.body) : undefined });
    const userId = localStorage.getItem('editor-test-user') || 'writer-a';
    const user = { id: userId, email: `${userId}@example.test` };
    if (path === '/api/auth/me') return localStorage.getItem('editor-test-logout') ? json({}, 401) : json(user);
    if (path === '/api/auth/login') { localStorage.removeItem('editor-test-logout'); return json(user); }
    if (path === '/api/auth/logout') { localStorage.setItem('editor-test-logout', '1'); return json({}); }
    if (path === '/api/ai/suggest-title' || path === '/api/ai/suggest-metadata') {
      if (fixture.titleMode === 'hold') await new Promise(resolve => { fixture.releaseTitle = resolve; });
      if (fixture.titleMode === '503') return json({}, 503);
      const metadata = path === '/api/ai/suggest-metadata';
      return json({ suggested_title: metadata && !JSON.parse(options.body).include_title ? null : fixture.suggestedTitle || 'An afternoon journal',
        ...(metadata ? { suggested_category: fixture.suggestedCategory || 'study' } : {}) });
    }
    const entriesKey = 'editor-test-entries-' + userId;
    const entries = () => JSON.parse(localStorage.getItem(entriesKey) || '[]');
    if (path === '/api/entries' && method === 'GET') return json(entries());
    if (path === '/api/entries' && method === 'POST') {
      if (fixture.next === 'hold') await new Promise(resolve => { fixture.release = resolve; });
      if (fixture.next === '422') return json({ detail: 'Could not save. Review the journal.' }, 422);
      if (fixture.next === '401') return json({}, 401);
      if (fixture.next === '503') return json({}, 503);
      const entry = { id, ...JSON.parse(options.body), content: JSON.parse(options.body).content.trim(),
        created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ai_summary: null };
      localStorage.setItem(entriesKey, JSON.stringify([entry, ...entries().filter(e => e.id !== id)]));
      if (fixture.next === 'network') throw new Error('Lost response after commit');
      if (fixture.next === 'malformed') return json({});
      return json(entry, 201);
    }
    if (path === `/api/entries/${id}`) return json(entries().find(entry => entry.id === id));
    return json({ detail: 'Not configured in fixture' }, 404);
  };
}

const screenshotDirectory = resolve(tmpdir(), 'aurajournal-editor-checks');
const binary = process.env.BROWSER_BIN || ['/usr/bin/chromium', '/usr/bin/google-chrome', '/opt/brave.com/brave/brave'].find(existsSync);
test('journal creation, draft protection and save recovery work in Chromium', { skip: !binary && 'Set BROWSER_BIN', timeout: 180000 }, async context => {
  const server = await createServer({ root: resolve('src/frontend'), configFile: resolve('src/frontend/vite.config.js'), logLevel: 'error',
    server: { host: '127.0.0.1', port: 0 } });
  await server.listen(); context.after(() => server.close());
  const browser = await launchBrowser(binary); context.after(() => browser.close());
  await browser.call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.call('Page.addScriptToEvaluateOnNewDocument', { source: `(${installFixture.toString()})()` });
  const errors = [], dialogs = []; let accept = false;
  browser.on('Runtime.exceptionThrown', event => errors.push(event.exceptionDetails.exception?.description || event.exceptionDetails.text));
  browser.on('Page.javascriptDialogOpening', event => {
    dialogs.push(event.type);
    browser.call('Page.handleJavaScriptDialog', { accept: event.type === 'beforeunload' || accept });
  });
  const evaluate = browser.evaluate, wait = browser.waitFor;
  const click = async selector => { await wait(`document.querySelector(${JSON.stringify(selector)})`); await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`); };
  const press = async key => {
    const windowsVirtualKeyCode = { ArrowLeft: 37, ArrowRight: 39 }[key];
    await browser.call('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode });
    await browser.call('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode });
  };
  const fill = async (selector, value) => {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus();document.querySelector(${JSON.stringify(selector)}).select()`);
    await browser.call('Input.insertText', { text: value });
  };
  const navigate = async (path, ready = '.journal-editor') => {
    await browser.call('Page.navigate', { url: origin + path }); await wait(`document.querySelector(${JSON.stringify(ready)})`);
  };
  const reload = async () => {
    const old = await evaluate('__editor.identity');
    await browser.call('Page.reload');
    await wait(`__editor?.identity !== ${old} && document.querySelector('.journal-editor')`);
  };
  const reviewOnly = () => click('.journal-editor button[type=submit]');
  const submit = async () => {
    const reviewing = await evaluate("document.querySelector('.journal-editor button[type=submit]').textContent === 'Review journal'");
    await reviewOnly();
    if (!reviewing) return;
    await wait("!document.querySelector('.journal-editor') || document.querySelector('.journal-editor').getAttribute('aria-busy') === 'false' || __editor.releaseTitle");
    if (await evaluate("document.querySelector('.journal-editor button[type=submit]')?.textContent === 'Save journal'")) await reviewOnly();
  };
  const posts = () => evaluate("__editor.requests.filter(r=>r.path==='/api/entries'&&r.method==='POST').length");
  const discard = async () => { accept = true; await click('.journal-editor-actions button[type=button]'); await wait("location.pathname==='/'"); accept = false; };
  const start = async () => {
    await click('.home-start a[href="/journal/new"]'); await wait("document.querySelector('.journal-editor')");
  };

  await context.test('written review shows editable suggestions and survives refresh without saving or regenerating', async () => {
    await navigate('/journal/new');
    await fill('#journal-content', 'I finished a fictional assignment.');
    assert.equal(await evaluate("document.querySelector('.journal-editor button[type=submit]').textContent"), 'Review journal');
    await reviewOnly(); await wait("document.querySelector('.journal-editor-review')");
    assert.equal(await posts(), 0);
    assert.equal(await evaluate("document.querySelector('#journal-title').value"), 'An afternoon journal');
    assert.equal(await evaluate("document.querySelector('#journal-category').value"), 'study');
    assert.equal(await evaluate("document.querySelector('#journal-title').readOnly"), false);
    await fill('#journal-title', 'My corrected title');
    await evaluate("const category=document.querySelector('#journal-category');category.value='work';category.dispatchEvent(new Event('change',{bubbles:true}))");
    await fill('#journal-content', 'My corrected fictional journal.');
    await reload();
    await wait("document.querySelector('.journal-editor-review')");
    assert.equal(await evaluate("document.querySelector('.journal-editor button[type=submit]').textContent"), 'Save journal');
    assert.equal(await evaluate("__editor.requests.some(row=>row.path.startsWith('/api/ai/'))"), false);
    assert.equal(await posts(), 0);
    await reviewOnly(); await wait("document.querySelector('.entry-paper')");
    assert.equal(await evaluate("document.querySelector('.entry-title h1').textContent"), 'My corrected title');
    assert.equal(await evaluate("document.querySelector('.entry-text').textContent"), 'My corrected fictional journal.');
    assert.match(await evaluate("document.querySelector('.entry-about').textContent"), /Work/);
    assert.equal(await posts(), 1);
  });

  await context.test('fallback values are editable before save and cleared suggestions stay cleared', async () => {
    await navigate('/journal/new'); await fill('#journal-content', 'A fictional walk.');
    await evaluate("__editor.titleMode='503'");
    await reviewOnly(); await wait("document.querySelector('.journal-editor-review')");
    assert.equal(await posts(), 0);
    assert.match(await evaluate("document.querySelector('.journal-editor-review').textContent"), /unavailable/);
    assert.match(await evaluate("document.querySelector('#journal-title').value"), /^Journal · /);
    assert.equal(await evaluate("document.querySelector('#journal-category option[value=\"\"]').textContent"), 'Uncategorized');
    await fill('#journal-title', '');
    await reviewOnly(); await wait("document.querySelector('.entry-paper')");
    const saved = await evaluate("__editor.requests.find(row=>row.path==='/api/entries'&&row.method==='POST').body");
    assert.equal(saved.title, undefined); assert.equal(saved.category, undefined);
    assert.equal(await evaluate("__editor.requests.filter(row=>row.path.startsWith('/api/ai/')).length"), 1);
  });

  await context.test('Today and floating creation controls offer both methods and honor the saved preference', async () => {
    await navigate('/', '.home-page');
    assert.equal(await evaluate("document.querySelector('.home-start a').getAttribute('href')"), '/journal/new');
    assert.ok(await evaluate("Boolean(document.querySelector('.home-start a[href=\"/record\"]'))"));
    await click('.home-start a[href="/journal/new"]');
    await wait("document.querySelector('#journal-content')");
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), '');
    assert.equal(await evaluate("!document.querySelector('#journal-title').readOnly && !document.querySelector('#journal-category').disabled"), true);
    assert.equal(await evaluate("document.querySelector('.journal-editor-method [aria-current=page]').textContent"), 'Write');
    assert.equal(await evaluate("document.querySelector('.floating-record')"), null);
    await evaluate("localStorage.setItem('aurajournal-preferences',JSON.stringify({startWith:'writing'}))");
    await navigate('/history', '.history-page'); await click('.journal-create--floating .journal-method-toggle');
    assert.equal(await evaluate("document.querySelector('.journal-method-popover:popover-open a').getAttribute('href')"), '/journal/new');
    await click('.journal-method-popover:popover-open a[href="/record"]'); await wait("document.querySelector('.record-page')");
    assert.equal(await evaluate("document.querySelector('.book .record-page .record-trigger')!==null"), true);
    assert.equal(await evaluate("document.querySelector('.record-page').dataset.recordPhase"), 'ready');
  });

  await context.test('focused Write/Record switch arrows change methods and respect the draft guard', async () => {
    await navigate('/journal/new');
    await evaluate("document.querySelector('.journal-editor-method [aria-current=page]').focus()");
    await press('ArrowRight'); await wait("location.pathname==='/record' && document.querySelector('.journal-editor-method [aria-current=page]')?.textContent==='Record'");
    assert.equal(await evaluate("document.querySelector('.journal-editor-method [aria-current=page]').textContent"), 'Record');

    await evaluate("document.querySelector('.journal-editor-method [aria-current=page]').focus()");
    await press('ArrowLeft'); await wait("location.pathname==='/journal/new' && document.querySelector('.journal-editor-method [aria-current=page]')?.textContent==='Write'");
    assert.equal(await evaluate("document.querySelector('.journal-editor-method [aria-current=page]').textContent"), 'Write');

    await fill('#journal-content', 'Keep this fictional draft.');
    await press('ArrowRight');
    assert.equal(await evaluate('location.pathname'), '/journal/new');
    const before = dialogs.length;
    await evaluate("document.querySelector('.journal-editor-method [aria-current=page]').focus()");
    await press('ArrowRight');
    assert.equal(dialogs.length, before + 1);
    assert.equal(await evaluate('location.pathname'), '/journal/new');
    await discard();
  });

  await context.test('blank validation, exact length limit and refreshing keep all writing', async () => {
    await navigate('/journal/new'); await submit();
    await wait("document.querySelector('#journal-content-error')"); assert.equal(await posts(), 0);
    const content = 'x'.repeat(5001); await fill('#journal-content', content); await submit();
    assert.equal(await posts(), 0);
    assert.equal(await evaluate("document.querySelector('#journal-content').value.length"), 5001);
    await reload();
    assert.equal(await evaluate("document.querySelector('#journal-content').value.length"), 5001);
    assert.match(await evaluate("document.querySelector('.journal-editor').textContent"), /restored/);
    await fill('#journal-content', 'x'.repeat(5000));
    await fill('#journal-title', 'x'.repeat(101)); await submit();
    await wait("document.querySelector('#journal-title-error')"); assert.equal(await posts(), 0);
    await fill('#journal-title', '  A long journal  ');
    await evaluate("const category=document.querySelector('#journal-category');category.value='personal';category.dispatchEvent(new Event('change',{bubbles:true}));");
    await reload();
    assert.equal(await evaluate("document.querySelector('#journal-title').value"), '  A long journal  ');
    assert.equal(await evaluate("document.querySelector('#journal-category').value"), 'personal');
    await submit();
    await wait("document.querySelector('.entry-paper')");
    assert.equal(await posts(), 1);
    assert.equal(await evaluate("document.querySelector('.entry-text').textContent.length"), 5000);
    assert.equal(await evaluate("document.querySelector('.entry-title h1').textContent"), 'A long journal');
    assert.equal(await evaluate("__editor.requests.some(row=>row.path==='/api/ai/suggest-title')"), false);
    assert.match(await evaluate("document.querySelector('.entry-about').textContent"), /Personal/);
    assert.equal(await evaluate("Object.keys(sessionStorage).filter(key=>key.startsWith('aurajournal:journal-draft:')).length"), 0);
    await click('.book-tabs a[href="/history"]'); await wait("document.querySelector('.history-grid')");
    assert.equal(await evaluate("document.querySelectorAll('.history-grid .journal-card').length"), 1);
    assert.equal(await evaluate("document.querySelector('.history-grid .journal-card h3').textContent"), 'A long journal');
  });

  await context.test('link, account and browser Back protections cancel cleanly and allow recoverable departure', async () => {
    await navigate('/', '.home-page'); await start(); await fill('#journal-content', 'Keep my private writing.');
    const before = dialogs.length;
    await click('.book-tabs a[href="/history"]');
    assert.equal(dialogs.length, before + 1); assert.equal(await evaluate('location.pathname'), '/journal/new');
    await evaluate('history.back();new Promise(resolve=>setTimeout(resolve,100))');
    await wait("location.pathname==='/journal/new'");
    await wait("document.querySelector('#journal-content')?.value==='Keep my private writing.'");
    assert.equal(dialogs.length, before + 2);
    await click('.account-trigger'); await wait("document.querySelector('.account-panel')");
    await evaluate("[...document.querySelectorAll('.account-panel button')].find(b=>b.textContent==='Log out').click()");
    assert.equal(dialogs.length, before + 3);
    assert.equal(await evaluate("__editor.requests.filter(r=>r.path==='/api/auth/logout').length"), 0);
    await browser.call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await browser.call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    accept = true; await evaluate('history.back()'); await wait("location.pathname==='/'"); accept = false;
    await start(); assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'Keep my private writing.');
    await click('.journal-editor-actions button[type=button]');
    assert.equal(await evaluate('location.pathname'), '/journal/new');
    await discard(); await start(); assert.equal(await evaluate("document.querySelector('#journal-content').value"), '');
  });

  await context.test('definite rejection preserves draft and an active save blocks double clicks, links and Back', async () => {
    await navigate('/', '.home-page'); await start();
    await fill('#journal-content', 'A recoverable journal.'); await evaluate("__editor.next='422'"); await submit();
    await wait("document.querySelector('.aj-error[role=alert]')");
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'A recoverable journal.');
    await evaluate("__editor.next='hold';document.querySelector('.journal-editor').requestSubmit();document.querySelector('.journal-editor').requestSubmit()");
    await wait('__editor.release'); assert.equal(await posts(), 2);
    const before = dialogs.length; await click('.book-tabs a[href="/history"]'); await evaluate('history.back();new Promise(resolve=>setTimeout(resolve,100))');
    await wait("location.pathname==='/journal/new'");
    assert.equal(dialogs.length, before);
    await evaluate('__editor.release()'); await wait("document.querySelector('.entry-paper')");
    assert.equal(await posts(), 2);
  });

  await context.test('lost or malformed responses and server errors require explicit reconciliation, even after refresh', async () => {
    for (const failure of ['network', 'malformed', '503']) {
      await navigate('/journal/new'); await fill('#journal-content', `Uncertain ${failure}.`);
      await evaluate(`__editor.next=${JSON.stringify(failure)}`); await submit();
      await wait("document.querySelector('.journal-save-uncertain')"); assert.equal(await posts(), 1);
      await reload();
      assert.equal(await evaluate("document.querySelector('.journal-editor button[type=submit]').disabled"), true);
      assert.equal(await evaluate("document.querySelector('#journal-content').value"), `Uncertain ${failure}.`);
      await evaluate("document.querySelector('.journal-editor').requestSubmit()"); assert.equal(await posts(), 0);
      await click('.journal-save-uncertain button');
      assert.equal(await evaluate("document.querySelector('.journal-editor button[type=submit]').disabled"), true);
      accept = true; await click('.journal-save-uncertain button'); accept = false;
      assert.equal(await evaluate("document.querySelector('.journal-editor button[type=submit]').disabled"), false);
      assert.equal(await posts(), 0); await discard();
    }
  });

  await context.test('refresh during a pending POST keeps a locked recovery marker', async () => {
    await navigate('/journal/new'); await fill('#journal-content', 'Interrupted save.');
    await evaluate("__editor.next='hold'"); await submit(); await wait('__editor.release');
    await reload();
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'Interrupted save.');
    assert.equal(await evaluate("document.querySelector('.journal-editor button[type=submit]').disabled"), true);
    assert.equal(await posts(), 0); await discard();
  });

  await context.test('independent tabs cannot overwrite each other’s draft', async () => {
    await navigate('/journal/new'); await fill('#journal-content', 'First tab only.');
    const { targetId } = await browser.call('Target.createTarget', { url: 'about:blank' });
    try {
      const { sessionId } = await browser.call('Target.attachToTarget', { targetId, flatten: true });
      await browser.call('Page.enable', {}, sessionId);
      await browser.call('Page.addScriptToEvaluateOnNewDocument', { source: `(${installFixture.toString()})()` }, sessionId);
      await browser.call('Page.navigate', { url: origin + '/journal/new' }, sessionId);
      const read = async expression => {
        const result = await browser.call('Runtime.evaluate', { expression, returnByValue: true }, sessionId);
        return result.result.value;
      };
      const deadline = Date.now() + 10000;
      while (!(await read("Boolean(document.querySelector('#journal-content'))")) && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 30));
      }
      assert.equal(await read("document.querySelector('#journal-content').value"), '');
      await browser.call('Page.bringToFront', {}, sessionId);
      await browser.call('Runtime.evaluate', { expression: "document.querySelector('#journal-content').focus()" }, sessionId);
      await browser.call('Input.insertText', { text: 'Second tab only.' }, sessionId);
      assert.equal(await read("document.querySelector('#journal-content').value"), 'Second tab only.');
      assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'First tab only.');
    } finally { await browser.call('Target.closeTarget', { targetId }); }
    await browser.call('Page.bringToFront');
    await reload(); assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'First tab only.');
    await discard();
  });

  await context.test('session expiry and user switching never expose the previous account draft or accept its late save', async () => {
    await navigate('/journal/new'); await fill('#journal-content', 'Only writer A.');
    await evaluate("__editor.next='hold'"); await submit(); await wait('__editor.release');
    await evaluate("localStorage.setItem('editor-test-user','writer-b');dispatchEvent(new Event('aurajournal:unauthorized'))");
    await wait("location.pathname==='/login'");
    await fill('#email', 'writer-b@example.test'); await fill('#password', 'a fixture password'); await click('.login-button');
    await wait("document.querySelector('.home-page')"); await start();
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), '');
    await evaluate('__editor.release()');
    assert.equal(await evaluate('location.pathname'), '/journal/new');
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), '');
    await evaluate("localStorage.setItem('editor-test-user','writer-a')"); await navigate('/journal/new');
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'Only writer A.');
    assert.equal(await evaluate("document.querySelector('.journal-editor button[type=submit]').disabled"), true);
    await discard();
    await navigate('/journal/new'); await fill('#journal-content', 'An expired session draft.');
    await evaluate("__editor.next='401'"); await submit(); await wait("location.pathname==='/login'");
    await fill('#email', 'writer-a@example.test'); await fill('#password', 'a fixture password'); await click('.login-button');
    await wait("document.querySelector('.journal-editor')");
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'An expired session draft.');
    await discard();
  });

  await context.test('a stale tab cannot submit its draft after the cookie account changes', async () => {
    await navigate('/journal/new'); await fill('#journal-content', 'Private to writer A.');
    await evaluate("localStorage.setItem('editor-test-user','writer-b')");
    await submit(); await wait("location.pathname==='/login'");
    assert.equal(await posts(), 0);
    await evaluate("localStorage.setItem('editor-test-user','writer-a')");
    await fill('#email', 'writer-a@example.test'); await fill('#password', 'a fixture password'); await click('.login-button');
    await wait("document.querySelector('.journal-editor')");
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'Private to writer A.');
    assert.equal(await evaluate("document.querySelector('.journal-editor button[type=submit]').disabled"), false);
    await discard();
  });

  await context.test('unavailable storage preserves current input and adds a navigation warning', async () => {
    const { identifier } = await browser.call('Page.addScriptToEvaluateOnNewDocument', {
      source: "Object.defineProperty(window,'sessionStorage',{get(){throw new DOMException('Blocked','SecurityError')}})",
    });
    await navigate('/journal/new'); await fill('#journal-content', 'Still in memory.');
    assert.match(await evaluate("document.querySelector('.journal-editor').textContent"), /recovery cannot be guaranteed/);
    const before = dialogs.length; await click('.book-tabs a[href="/history"]'); assert.equal(dialogs.length, before + 1);
    assert.equal(await evaluate("document.querySelector('#journal-content').value"), 'Still in memory.');
    await browser.call('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  });

  await context.test('automatic titles fall back on provider failure and still use successful generated titles', async () => {
    await navigate('/journal/new');
    await evaluate("sessionStorage.clear();localStorage.removeItem('editor-test-logout')");
    await navigate('/journal/new');
    await fill('#journal-content', 'Mình đọc sách ở thư viện sau giờ học.');
    await evaluate("const category=document.querySelector('#journal-category');category.value='study';category.dispatchEvent(new Event('change',{bubbles:true}));");
    assert.equal(await evaluate("document.querySelector('#journal-title').placeholder"), 'Title');
    assert.match(await evaluate("document.querySelector('#journal-title-hint').textContent"), /Groq/);
    await evaluate("__editor.titleMode='503'"); await submit();
    await wait("document.querySelector('.entry-paper')");
    assert.equal(await posts(), 1);
    assert.match(await evaluate("document.querySelector('.entry-title h1').textContent"), /^Journal · /);
    assert.equal(await evaluate("document.querySelector('.entry-text').textContent"), 'Mình đọc sách ở thư viện sau giờ học.');
    assert.match(await evaluate("document.querySelector('.aj-notice').textContent"), /journal is saved/);
    await navigate('/journal/new');
    await fill('#journal-content', 'Mình đọc sách ở thư viện sau giờ học.');
    await evaluate("const category=document.querySelector('#journal-category');category.value='study';category.dispatchEvent(new Event('change',{bubbles:true}));");
    await evaluate("__editor.titleMode='hold';__editor.suggestedTitle='Đọc sách sau giờ học'");
    await submit(); await wait('__editor.releaseTitle');
    assert.equal(await evaluate("document.querySelector('#journal-content').readOnly"), true);
    assert.equal(await evaluate("document.querySelector('.journal-editor button[type=submit]').textContent"), 'Generating title…');
    await evaluate("document.querySelector('.journal-editor').requestSubmit()");
    assert.equal(await posts(), 0);
    assert.equal(await evaluate("__editor.requests.filter(row=>row.path==='/api/ai/suggest-title').length"), 1);
    await evaluate('__editor.releaseTitle()'); await wait("document.querySelector('.journal-editor-review')"); await submit(); await wait("document.querySelector('.entry-paper')");
    assert.equal(await posts(), 1);
    assert.equal(await evaluate("document.querySelector('.entry-title h1').textContent"), 'Đọc sách sau giờ học');
  });

  await context.test('automatic categories preserve manual titles and provider failures save Uncategorized', async () => {
    await navigate('/journal/new');
    await fill('#journal-content', 'I finished my database assignment.');
    await fill('#journal-title', 'My own assignment title');
    assert.equal(await evaluate("document.querySelector('#journal-category option[value=\"\"]').textContent"), 'Choose automatically');
    await evaluate("__editor.titleMode='hold'"); await submit(); await wait('__editor.releaseTitle');
    assert.equal(await evaluate("document.querySelector('#journal-category').disabled"), true);
    assert.equal(await evaluate("document.querySelector('.journal-editor button[type=submit]').textContent"), 'Choosing category…');
    assert.equal(await evaluate("__editor.requests.filter(row=>row.path==='/api/ai/suggest-metadata').length"), 1);
    assert.equal(await evaluate("__editor.requests.find(row=>row.path==='/api/ai/suggest-metadata').body.include_title"), false);
    await evaluate('__editor.releaseTitle()'); await wait("document.querySelector('.journal-editor-review')"); await submit(); await wait("document.querySelector('.entry-paper')");
    assert.equal(await evaluate("document.querySelector('.entry-title h1').textContent"), 'My own assignment title');
    assert.match(await evaluate("document.querySelector('.entry-about').textContent"), /Study/);
    await navigate('/journal/new');
    await fill('#journal-content', 'A fictional journal with unavailable classification.');
    await evaluate("__editor.titleMode='503'"); await submit(); await wait("document.querySelector('.entry-paper')");
    assert.match(await evaluate("document.querySelector('.entry-about').textContent"), /Uncategorized/);
    assert.match(await evaluate("document.querySelector('.aj-notice').textContent"), /journal is saved/);
    assert.equal(await evaluate("__editor.requests.filter(row=>row.path==='/api/ai/suggest-metadata').length"), 1);
    assert.equal(await evaluate("__editor.requests.some(row=>row.path==='/api/ai/suggest-title')"), false);
  });

  await context.test('desktop and mobile layouts work in both themes with visible focus and an accessible chooser', async () => {
    await navigate('/journal/new'); await mkdir(screenshotDirectory, { recursive: true });
    for (const width of [1440, 390, 320]) {
      await browser.call('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 768 });
      for (const theme of ['light', 'dark']) {
        await evaluate(`document.documentElement.dataset.theme=${JSON.stringify(theme)};document.querySelector('#journal-content').focus()`);
        await browser.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab' });
        await browser.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', modifiers: 8 });
        assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'), true);
        assert.ok(await evaluate("getComputedStyle(document.querySelector('#journal-content')).outlineStyle!=='none'"));
        await browser.screenshot(resolve(screenshotDirectory, `editor-${width}-${theme}.png`));
      }
      if (width < 768) {
        await click('.shell-mobile-toggle'); await wait("document.querySelector('.is-drawer')");
        await click('.is-drawer .journal-method-toggle');
        await wait("document.querySelector('.journal-method-popover:popover-open')");
        assert.equal(await evaluate("document.activeElement.textContent.includes('Write a journal')"), true);
        await browser.call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await browser.call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
        await wait("!document.querySelector('.journal-method-popover:popover-open')");
        await browser.call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await browser.call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      }
    }
  });
  await context.test('the editor deep link requires authentication and keeps auth pages outside the shell', async () => {
    await evaluate("localStorage.setItem('editor-test-logout','1')");
    await navigate('/journal/new', '.login');
    assert.equal(await evaluate('location.pathname'), '/login');
    assert.equal(await evaluate("document.querySelector('.app-shell')"), null);
    await click('.login-switch a'); await wait("location.pathname==='/register'");
    assert.equal(await evaluate("document.querySelector('.app-shell')"), null);
  });
  assert.deepEqual(errors, []);
});
