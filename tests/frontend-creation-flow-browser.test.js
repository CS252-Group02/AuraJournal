import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { launchBrowser } from './helpers/browser.js';

function installFixture() {
  const original = fetch;
  const date = new Date(), day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const row = { id: '77777777-7777-4777-8777-777777777777', content: 'A fictional afternoon walk.',
    title: 'A quiet afternoon', category: 'personal', journal_date: day, created_at: `${day}T08:00:00Z`, updated_at: `${day}T08:00:00Z`, ai_summary: null };
  const f = window.__creation = { identity: Math.random(), rows: Array.from({ length: 8 }, (_, index) => ({ ...row, id: `77777777-7777-4777-8777-${String(index + 1).padStart(12, '0')}` })), listMode: 'ready', requests: [], captures: 0, save: 'success' };
  navigator.mediaDevices.getUserMedia = async () => { f.captures++; throw Error('Unexpected microphone request'); };
  window.fetch = async (url, options = {}) => {
    const parsed = new URL(url, location.origin), path = parsed.pathname, method = options.method || 'GET';
    if (!path.startsWith('/api/')) return original(url, options);
    f.requests.push({ path, method });
    if (path === '/api/auth/me') return Response.json({ id: localStorage.getItem('creation-user') || 'creation-owner', email: 'writer@example.test' });
    if (path === '/api/entries' && method === 'POST') {
      if (f.save === 'uncertain') throw Error('Fictional lost response');
      const saved = { ...row, title: null, category: null, ...JSON.parse(options.body), id: '88888888-8888-4888-8888-888888888888' };
      f.rows.unshift(saved); return Response.json(saved, { status: 201 });
    }
    if (path === '/api/entries') {
      if (f.listMode === 'error') return Response.json({ detail: 'Fictional unavailable connection' }, { status: 503 });
      if (f.listMode === 'loading') return new Promise(() => {});
      return Response.json(f.rows);
    }
    const entry = f.rows.find(row => path === `/api/entries/${row.id}`);
    if (entry) return Response.json(entry);
    return Response.json({}, { status: 404 });
  };
}

const binary = process.env.BROWSER_BIN || ['/usr/bin/chromium', '/usr/bin/google-chrome', '/opt/brave.com/brave/brave'].find(existsSync);
test('Today creation and recoverable drafts work across navigation, accounts, keyboard and themes', { skip: !binary && 'Set BROWSER_BIN', timeout: 180000 }, async context => {
  const server = await createServer({ root: resolve('src/frontend'), configFile: resolve('src/frontend/vite.config.js'), logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
  await server.listen(); context.after(() => server.close());
  const browser = await launchBrowser(binary); context.after(() => browser.close());
  await browser.call('Page.addScriptToEvaluateOnNewDocument', { source: `(${installFixture.toString()})()` });
  const { evaluate, waitFor: wait } = browser, origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const exceptions = []; let accept = false;
  browser.on('Runtime.exceptionThrown', event => exceptions.push(event.exceptionDetails.exception?.description || event.exceptionDetails.text));
  browser.on('Page.javascriptDialogOpening', event => browser.call('Page.handleJavaScriptDialog', { accept: event.type === 'beforeunload' || accept }));
  const click = async selector => { await wait(`document.querySelector(${JSON.stringify(selector)})`); await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`); };
  const navigate = async (path, ready = '.home-page') => {
    const identity = await evaluate('window.__creation?.identity');
    await browser.call('Page.navigate', { url: origin + path });
    await wait(`window.__creation?.identity !== ${identity} && document.querySelector(${JSON.stringify(ready)})`);
  };
  const press = async (key, modifiers = 0) => {
    await browser.call('Page.bringToFront');
    await browser.call('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, modifiers });
    await browser.call('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, modifiers });
  };
  const fill = async text => {
    await evaluate('document.querySelector("#journal-content").focus();document.querySelector("#journal-content").select()');
    await browser.call('Input.insertText', { text });
  };
  const preference = value => evaluate(`import('/src/features/settings/preferences.js').then(m=>m.updatePreferences(${JSON.stringify(value)}))`);
  const seed = (draftId = 'new', attempt = 'idle', offset = 0, userId = 'creation-owner') => evaluate(`(async()=>{
    const {createJournalDraftStore}=await import('/src/features/journal/journalDraftStorage.js');
    const {createJournalDraft}=await import('/src/features/journal/journalValidation.js');
    return createJournalDraftStore({userId:${JSON.stringify(userId)},draftId:${JSON.stringify(draftId)},now:()=>Date.now()+${offset}})
      .write(createJournalDraft({title:'Fictional draft title',category:'personal',content:'Fictional recoverable writing.'}),${JSON.stringify(attempt)});
  })()`);
  const clear = () => evaluate(`Object.keys(sessionStorage).filter(key=>key.startsWith('aurajournal:journal-draft:')).forEach(key=>sessionStorage.removeItem(key));dispatchEvent(new Event('focus'))`);
  const submit = async () => {
    const reviewing = await evaluate("document.querySelector('.journal-editor button[type=submit]').textContent === 'Review journal'");
    await click('.journal-editor button[type=submit]');
    if (reviewing) {
      await wait("!document.querySelector('.journal-editor') || document.querySelector('.journal-editor').getAttribute('aria-busy') === 'false'");
      if (await evaluate("document.querySelector('.journal-editor button[type=submit]')?.textContent === 'Save journal'")) await click('.journal-editor button[type=submit]');
    }
  };
  const posts = () => evaluate('__creation.requests.filter(r=>r.path==="/api/entries"&&r.method==="POST").length');
  const width = async value => {
    await browser.call('Emulation.setDeviceMetricsOverride', { width: value, height: 900, deviceScaleFactor: 1, mobile: value < 768 });
    await wait(`innerWidth === ${value}`);
    await evaluate(`new Promise(done => { let last = '', stable = 0; const tick = () => { const box = document.querySelector('.book')?.getBoundingClientRect(); const now = box ? box.left + ':' + box.width : ''; stable = now === last ? stable + 1 : 0; last = now; stable > 2 ? done() : requestAnimationFrame(tick); }; requestAnimationFrame(tick); })`);
  };
  await width(1440); await navigate('/');

  await context.test('voice preference opens Record immediately without requesting microphone access', async () => {
    await preference({ startWith: 'voice' }); await click('.home-start .is-primary'); await wait('document.querySelector(".record-page")');
    assert.equal(await evaluate('location.pathname'), '/record');
    assert.equal(await evaluate('__creation.captures'), 0);
    assert.equal(await evaluate('document.querySelector(".record-page").dataset.recordPhase'), 'ready');
    assert.equal(await evaluate('document.querySelector(".journal-create--floating")'), null);
    await click('.record-back'); await wait('document.querySelector(".home-page")');
  });

  await context.test('writing preference opens the editor directly and one-off alternatives never change Settings', async () => {
    await preference({ startWith: 'writing' });
    await wait('document.querySelector(".home-start .is-primary").getAttribute("href")==="/journal/new"');
    await click('.home-start .is-primary'); await wait('document.querySelector("#journal-content")');
    await click('.journal-editor-page .aj-back'); await wait('document.querySelector(".home-page")');
    const before = await evaluate('localStorage.getItem("aurajournal-preferences")');
    await click('.home-start a[href="/record"]'); await wait('document.querySelector(".record-page")');
    assert.equal(await evaluate('localStorage.getItem("aurajournal-preferences")'), before);
    assert.equal(await evaluate('__creation.captures'), 0);
    await click('.record-back'); await wait('document.querySelector(".home-page")');
    await preference({ startWith: 'voice' }); await click('.home-start a[href="/journal/new"]'); await wait('document.querySelector("#journal-content")');
    assert.equal(await evaluate('JSON.parse(localStorage.getItem("aurajournal-preferences")).startWith'), 'voice');
    await click('.journal-editor-page .aj-back'); await wait('document.querySelector(".home-page")');
  });

  await context.test('popover supports arrows, Home/End, Escape focus restoration, Tab dismissal and outside clicks', async () => {
    await navigate('/history', '.journal-create--floating .journal-method-toggle');
    await evaluate('document.querySelector(".journal-create--floating .journal-method-toggle").focus()'); await press('ArrowDown');
    await wait('document.activeElement.closest(".journal-method-popover:popover-open")');
    assert.equal(await evaluate('document.activeElement.getAttribute("href")'), '/record');
    await press('ArrowDown'); assert.equal(await evaluate('document.activeElement.getAttribute("href")'), '/journal/new');
    await press('Home'); assert.equal(await evaluate('document.activeElement.getAttribute("href")'), '/record');
    await press('End'); assert.equal(await evaluate('document.activeElement.getAttribute("href")'), '/journal/new');
    await press('Escape'); await wait('!document.querySelector(".journal-method-popover:popover-open")');
    assert.equal(await evaluate('document.activeElement.className'), 'journal-method-toggle');
    await press('ArrowDown'); await wait('document.activeElement.closest(".journal-method-popover:popover-open")');
    await press('End'); await press('Tab'); await wait('!document.querySelector(".journal-method-popover:popover-open")');
    await click('.journal-create--floating .journal-method-toggle'); await wait('document.querySelector(".journal-method-popover:popover-open")');
    await browser.call('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1200, y: 70, button: 'left', clickCount: 1 });
    await browser.call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1200, y: 70, button: 'left', clickCount: 1 });
    await wait('!document.querySelector(".journal-method-popover:popover-open")');
    await wait('document.querySelector(".journal-create--floating .journal-method-toggle").getAttribute("aria-expanded")==="false"');
    await navigate('/');
  });

  await context.test('written Resume restores all fields and save returns through Detail to Today without a remaining draft', async () => {
    await seed(); await wait('document.querySelector(".home-drafts .home-resume-link")');
    assert.equal(await evaluate('document.querySelectorAll(".home-drafts .home-resume-link").length'), 1);
    await click('.home-drafts .home-resume-link'); await wait('document.querySelector("#journal-content")');
    assert.equal(await evaluate('document.querySelector("#journal-content").value'), 'Fictional recoverable writing.');
    assert.equal(await evaluate('document.querySelector("#journal-title").value'), 'Fictional draft title');
    assert.equal(await evaluate('document.querySelector("#journal-category").value'), 'personal');
    await submit(); await wait('document.querySelector(".entry-text")');
    assert.equal(await posts(), 1); assert.match(await evaluate('document.querySelector(".entry-page .aj-back").textContent'), /Back to Today/);
    await click('.entry-page .aj-back'); await wait('document.querySelector(".home-page")');
    assert.equal(await evaluate('document.querySelector(".home-drafts")'), null);
    assert.ok(await evaluate('Boolean(document.querySelector(".home-start .is-primary"))'));
  });

  await context.test('multiple drafts are ordered by update time and recording Resume recovers text without audio or capture', async () => {
    await seed('record:older', 'idle', -10000); await seed('new', 'idle', -5000); await seed('record:newest');
    await wait('document.querySelectorAll(".home-drafts .home-resume-link").length===3');
    assert.equal(await evaluate('document.querySelector(".home-drafts .home-resume-link").getAttribute("href")'), '/record?draft=record%3Anewest');
    assert.equal(await evaluate('document.querySelector(".home-drafts details").open'), false);
    await click('.home-drafts summary'); assert.equal(await evaluate('document.querySelector(".home-drafts details").open'), true);
    assert.match(await evaluate('document.querySelector(".home-drafts").textContent'), /Audio is no longer available/);
    await click('.home-drafts .home-resume-link'); await wait('document.querySelector(".record-review-page .journal-editor")');
    assert.equal(await evaluate('document.querySelector("#journal-content").value'), 'Fictional recoverable writing.');
    assert.equal(await evaluate('document.querySelector("audio")'), null); assert.equal(await evaluate('__creation.captures'), 0);
    accept = true; await click('.journal-editor-actions button[type=button]'); accept = false;
    await wait('document.querySelector(".record-page")'); await click('.record-back'); await wait('document.querySelector(".home-page")');
    assert.equal(await evaluate('document.querySelectorAll(".home-drafts .home-resume-link").length'), 2);
    assert.equal(await evaluate('document.querySelector(".home-drafts").textContent.includes("newest")'), false);
    await clear(); await wait('!document.querySelector(".home-drafts")');
  });

  await context.test('uncertain written and recording saves remain locked after resuming from Today', async () => {
    for (const id of ['new', 'record:uncertain']) {
      await seed(id, 'uncertain'); await wait('document.querySelector(".home-drafts .home-resume-link")');
      assert.match(await evaluate('document.querySelector(".home-drafts").textContent'), /save may have completed/);
      await click('.home-drafts .home-resume-link'); await wait('document.querySelector(".journal-save-uncertain")');
      assert.equal(await evaluate('document.querySelector(".journal-editor button[type=submit]").disabled'), true);
      await evaluate('document.querySelector(".journal-editor").requestSubmit()'); assert.equal(await posts(), 1);
      accept = true; await click('.aj-back'); accept = false; await wait('document.querySelector(".home-page")');
      await clear(); await wait('!document.querySelector(".home-drafts")');
    }
  });

  await context.test('malformed, expired and other-account drafts stay hidden; expiry removes a visible draft without polling', async () => {
    await seed('new', 'idle', 0, 'other-account'); await seed('record:other', 'idle', 0, 'other-account');
    await seed('record:expired', 'idle', -86400001);
    await evaluate('sessionStorage.setItem("aurajournal:journal-draft:v1:creation-owner:record%3Abroken","{broken");dispatchEvent(new Event("focus"))');
    assert.equal(await evaluate('document.querySelector(".home-drafts")'), null);
    await seed('record:deadline', 'idle', -86400000 + 2000); await wait('document.querySelector(".home-drafts")');
    await wait('!document.querySelector(".home-drafts")');
    await seed('new'); await wait('document.querySelector(".home-drafts")');
    await evaluate('localStorage.setItem("creation-user","other-account")'); await navigate('/');
    await wait('document.querySelectorAll(".home-drafts .home-resume-link").length===2');
    assert.equal(await evaluate('Array.from(document.querySelectorAll(".home-drafts a")).filter(a=>a.getAttribute("href")==="/record?draft=record%3Aother").length'), 1);
    assert.equal(await evaluate('document.querySelector(".home-drafts").textContent.includes("deadline")'), false);
    await clear(); await evaluate('localStorage.removeItem("creation-user")'); await navigate('/');
  });

  await context.test('Today remains usable when browser draft storage is unavailable', async () => {
    const { identifier } = await browser.call('Page.addScriptToEvaluateOnNewDocument', { source: "Object.defineProperty(window,'sessionStorage',{get(){throw new DOMException('Blocked','SecurityError')}})" });
    await navigate('/'); await wait('document.querySelector(".home-recent .journal-card")');
    assert.equal(await evaluate('document.querySelector(".home-drafts")'), null);
    assert.ok(await evaluate('Boolean(document.querySelector(".home-start .is-primary"))'));
    await browser.call('Page.removeScriptToEvaluateOnNewDocument', { identifier }); await navigate('/');
  });

  await context.test('creation from filtered History, Day review and Weekly Reflection preserves URL and scroll context', async () => {
    await preference({ startWith: 'writing' });
    for (const path of ['/history?q=afternoon&sort=oldest', '/journal/day/2026-11-16', '/reflection?week=2026-11-16']) {
      const day = path.startsWith('/journal/day/');
      const start = day ? '.day-actions a[href^="/journal/new"]' : '.floating-record';
      await navigate(path, start);
      assert.equal(await evaluate(`document.querySelector('${start}').getAttribute("href")`), day ? '/journal/new?date=2026-11-16' : '/journal/new');
      await wait('!document.querySelector("[aria-busy=true]") && !document.querySelector(".aj-skeleton")');
      await evaluate('document.fonts.ready');
      await evaluate('document.querySelector(".book-right .book-scroll").scrollTo(0,180)'); const scroll = await evaluate('document.querySelector(".book-right .book-scroll").scrollTop');
      await click(start); await wait('document.querySelector("#journal-content")');
      if (day) assert.equal(await evaluate('document.querySelector("#journal-date").value'), '2026-11-16');
      assert.equal(await evaluate('history.state.usr.journalOrigin.scroll'), scroll);
      await fill('A fictional page from a collection.'); await submit(); await wait('document.querySelector(".entry-text")');
      const expected = path.startsWith('/history') ? 'History' : day ? 'Day review' : 'Weekly Reflection';
      assert.match(await evaluate('document.querySelector(".entry-page .aj-back").textContent'), new RegExp(`Back to ${expected}`));
      await click('.entry-page .aj-back'); await wait(`location.pathname+location.search===${JSON.stringify(path)} && document.querySelector(${JSON.stringify(start)})`);
      await wait(`(page => Math.abs(page.scrollTop-Math.min(${scroll},Math.max(0,page.scrollHeight-page.clientHeight))) < 5)(document.querySelector('.book-right .book-scroll'))`);
    }
    await navigate('/');
  });

  await navigate('/');
  await context.test('mobile drawer keeps focus and stays open when its creation popover is dismissed', async () => {
    await width(390); await click('.shell-mobile-toggle'); await wait('document.querySelector(".shell-navigation-dialog").open');
    await click('.is-drawer .journal-method-toggle'); await wait('document.querySelector(".journal-method-popover:popover-open")');
    await press('Escape'); await wait('!document.querySelector(".journal-method-popover:popover-open")');
    assert.equal(await evaluate('document.querySelector(".shell-navigation-dialog").open'), true);
    assert.equal(await evaluate('document.activeElement.className'), 'journal-method-toggle');
    await click('.is-drawer .sidebar-create'); await wait('document.querySelector("#journal-content")');
    assert.equal(await evaluate('document.querySelector(".shell-navigation-dialog").open'), false);
    assert.equal(await evaluate('document.querySelector(".journal-create--floating")'), null);
    await click('.journal-editor-page .aj-back'); await wait('document.querySelector(".home-page")');
  });

  await navigate('/');
  await context.test('Today states and every palette fit desktop, tablet and mobile with immediate actions and reduced motion', async () => {
    await mkdir('/tmp/aurajournal-creation-checks', { recursive: true });
    await seed();
    for (const viewport of [1440, 820, 390, 320]) {
      await width(viewport);
      for (const [mode, palettes] of [['light', ['aura', 'github', 'catppuccin', 'gruvbox', 'rose-pine', 'white-blue']], ['dark', ['aura', 'github', 'catppuccin', 'gruvbox', 'rose-pine', 'nord', 'tokyo-night', 'dracula', 'one-dark']]]) {
        for (const palette of palettes) {
          await evaluate(`document.documentElement.dataset.theme=${JSON.stringify(mode)};document.documentElement.dataset.palette=${JSON.stringify(palette)};scrollTo(0,0)`);
          assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'), true, `${viewport} ${mode} ${palette}`);
          const bounds = await evaluate('(()=>{const r=document.querySelector(".home-start").getBoundingClientRect();return {left:r.left,right:r.right,width:innerWidth}})()');
          assert.ok(bounds.left >= 0 && bounds.right <= bounds.width, `${viewport} ${mode} ${palette} ${JSON.stringify(bounds)}`);
        }
      }
      await evaluate('document.documentElement.dataset.theme="light";document.documentElement.dataset.palette="aura";scrollTo(0,0)');
      await browser.screenshot(`/tmp/aurajournal-creation-checks/today-${viewport}.png`);
    }
    await preference({ showQuote: false, showStreak: false, motion: 'reduced' });
    assert.equal(await evaluate('document.querySelector(".home-quote")'), null); assert.equal(await evaluate('document.querySelector(".home-streak")'), null);
    assert.equal(await evaluate('document.documentElement.dataset.motion'), 'reduced');
    await browser.call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await preference({ motion: 'system', showQuote: true });
    assert.equal(await evaluate('getComputedStyle(document.querySelector(".home-quote")).animationName'), 'none');
    await clear(); await evaluate('__creation.rows=[];dispatchEvent(new Event("focus"))');
    await wait('document.querySelector(".home-empty")');
    assert.equal(await evaluate('document.querySelector(".home-stats")'), null); assert.equal(await evaluate('document.querySelector(".home-recent .bk-rows")'), null);
    await browser.screenshot('/tmp/aurajournal-creation-checks/today-empty-320.png');
    await evaluate('__creation.listMode="error";dispatchEvent(new Event("focus"))'); await wait('document.querySelector(".home-page [role=alert]")');
    assert.ok(await evaluate('Boolean(document.querySelector(".home-start .is-primary"))'));
    await browser.screenshot('/tmp/aurajournal-creation-checks/today-error-320.png');
    await evaluate('__creation.listMode="loading";dispatchEvent(new Event("focus"))'); await wait('document.querySelector(".home-loading")');
    assert.equal(await evaluate('document.querySelector(".home-empty")'), null);
    assert.equal(await evaluate('document.querySelector(".home-recent").getAttribute("aria-busy")'), 'true');
    await browser.screenshot('/tmp/aurajournal-creation-checks/today-loading-320.png');
  });
  assert.deepEqual(exceptions, []);
});
