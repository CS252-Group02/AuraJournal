import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { launchBrowser } from './helpers/browser.js';

function installFixture(chatFixture) {
  const original = fetch, NativeSocket = WebSocket;
  const date = new Date(); date.setHours(12, 0, 0, 0);
  const key = day => `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  const day = offset => { const value = new Date(date); value.setDate(value.getDate() - offset); return key(value); };
  const uuid = n => `44444444-4444-4444-8444-${String(n).padStart(12, '0')}`;
  const rows = Array.from({ length: 32 }, (_, n) => ({ id: uuid(n + 1), journal_date: day(n),
    content: `Fictional coffee walk ${n + 1}. A calm afternoon by the river.`,
    created_at: `${day(n)}T08:00:00Z`, updated_at: `${day(n)}T08:00:00Z`, ai_summary: 'A fictional reflection.' }));
  const f = window.__navigation = { identity: Math.random(), uuid, day, rows, requests: [], captures: 0, stops: 0 };
  const getMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async options => {
    f.captures++; const stream = await getMedia(options); f.stream = stream;
    stream.getTracks().forEach(track => { const stop = track.stop.bind(track); track.stop = () => { f.stops++; stop(); }; });
    return stream;
  };
  const json = (value, status = 200) => Response.json(value, { status });
  window.fetch = async (url, options = {}) => {
    const parsed = new URL(url, location.origin), path = parsed.pathname, method = options.method || 'GET';
    if (!path.startsWith('/api/')) return original(url, options);
    f.requests.push({ path, method });
    const account = () => localStorage.getItem('navigation-account') || 'writer-a';
    const user = () => ({ id: account(), email: `${account()}@example.test` });
    if (path === '/api/auth/login' || path === '/api/auth/register') {
      localStorage.removeItem('navigation-out');
      localStorage.setItem('navigation-account', JSON.parse(options.body).email.split('@')[0]);
      return json(user());
    }
    if (path === '/api/auth/logout') { localStorage.setItem('navigation-out', '1'); return json({}); }
    if (localStorage.getItem('navigation-out')) return json({}, 401);
    if (path === '/api/auth/me') return json(user());
    if (account() !== 'writer-a') return path === '/api/entries' ? json([]) : json({}, 404);
    if (path === '/api/entries/pixel-art/memories') {
      const asOf = parsed.searchParams.get('as_of');
      return json({ as_of: asOf, days: rows.filter(row => row.journal_date <= asOf).slice(0, 7).map(row => ({
        journal_date: row.journal_date, entries: [{ entry_id: row.id, image: null,
          generation: { status: 'not_requested', error_code: null, updated_at: null } }],
      })) });
    }
    if (path === '/api/ai/suggest-title') return json({ suggested_title: 'A journal moment' });
    if (path === '/api/ai/suggest-metadata') return json({ suggested_category: 'personal',
      suggested_title: JSON.parse(options.body).include_title ? 'A journal moment' : null });
    if (path === '/api/entries' && method === 'POST') {
      const entry = { ...rows[0], ...JSON.parse(options.body), id: uuid(100) }; rows.unshift(entry); return json(entry, 201);
    }
    if (path === '/api/entries') {
      const q = parsed.searchParams.get('q') || '', start = parsed.searchParams.get('start'), end = parsed.searchParams.get('end');
      const selected = rows.filter(row => row.content.includes(q) && (!start || row.journal_date >= start) && (!end || row.journal_date <= end));
      return json(parsed.searchParams.get('sort') === 'oldest' ? selected.slice().reverse() : selected);
    }
    const entry = rows.find(row => path === `/api/entries/${row.id}`);
    if (entry && method === 'DELETE') { rows.splice(rows.indexOf(entry), 1); return new Response(null, { status: 204 }); }
    if (entry && method === 'PATCH') { Object.assign(entry, JSON.parse(options.body)); return json(entry); }
    if (entry) return json(entry);
    if (path.startsWith('/api/weekly-reflections/')) {
      const start = path.split('/').at(-1);
      return json({ period_start: start, period_end: start, entry_count: 1, summary: 'A fictional week.',
        questions: ['What felt calm?'], source_dates: [start], updated_at: `${start}T08:00:00Z` });
    }
    if (path === '/api/reflection-chats') return json({ chats: [{ ...chatFixture.chat, id: 'chat-1' }], next_cursor: null });
    if (path === '/api/reflection-chats/chat-1') return json({ chat: { ...chatFixture.chat, id: 'chat-1', use_journals: true },
      turns: [{ ...chatFixture.turn_responses.reflection, sources: [{ entry_id: rows[0].id, journal_date: rows[0].journal_date }] }], next_before_revision: null });
    return json({}, 404);
  };
  class Socket extends EventTarget {
    constructor(url) {
      super(); if (!url.includes('/api/transcriptions/live')) return new NativeSocket(url);
      this.readyState = 1; this.bufferedAmount = 0;
      setTimeout(() => this.emit({ type: 'ready', session_id: 'fictional-take', accepted_mime_types: ['audio/webm;codecs=opus'] }), 0);
    }
    emit(value) { if (this.readyState === 1) this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(value) })); }
    send(value) {
      if (typeof value !== 'string') return;
      const event = JSON.parse(value), session_id = 'fictional-take';
      if (event.type === 'start') this.emit({ type: 'started', session_id });
      if (event.type === 'finish') {
        this.emit({ type: 'segment', session_id, segment_id: 'one', order: 0, revision: 0, is_final: true, text: 'A fictional recorded walk.' });
        this.emit({ type: 'complete', session_id, final_count: 1, outcome: 'transcribed' });
      }
    }
    close() { this.readyState = 3; }
  }
  window.WebSocket = Socket;
}

const binary = process.env.BROWSER_BIN || ['/usr/bin/chromium', '/usr/bin/google-chrome', '/opt/brave.com/brave/brave'].find(existsSync);
test('user navigation preserves browsing, recording and authentication continuity', { skip: !binary && 'Set BROWSER_BIN', timeout: 240000 }, async context => {
  const server = await createServer({ root: resolve('src/frontend'), configFile: resolve('src/frontend/vite.config.js'), logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
  await server.listen(); context.after(() => server.close());
  const browser = await launchBrowser(binary); context.after(() => browser.close());
  const fixture = JSON.parse(await readFile('docs/fixtures/reflection-chat.json', 'utf8'));
  await browser.call('Page.addScriptToEvaluateOnNewDocument', { source: `(${installFixture.toString()})(${JSON.stringify(fixture)})` });
  const { evaluate, waitFor: wait } = browser, origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const errors = [], dialogs = []; let accept = false;
  browser.on('Runtime.exceptionThrown', event => errors.push(event.exceptionDetails.exception?.description || event.exceptionDetails.text));
  browser.on('Page.javascriptDialogOpening', event => { dialogs.push(event.type); browser.call('Page.handleJavaScriptDialog', { accept: event.type === 'beforeunload' || accept }); });
  const viewport = (width, height = 900) => browser.call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
  const navigate = async (path, ready) => { await browser.call('Page.navigate', { url: origin + path }); await wait(`document.querySelector(${JSON.stringify(ready)})`); };
  const reload = async (ready = '.entry-text') => {
    const previous = await evaluate('__navigation.identity'); await browser.call('Page.reload');
    await wait(`__navigation.identity !== ${previous} && document.querySelector(${JSON.stringify(ready)})`);
  };
  const click = async selector => { await wait(`document.querySelector(${JSON.stringify(selector)})`); await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`); };
  const fill = async (selector, value) => { await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus();document.querySelector(${JSON.stringify(selector)}).select()`); await browser.call('Input.insertText', { text: value }); };
  const login = async (account = 'writer-a') => { await fill('#email', `${account}@example.test`); await fill('#password', 'fictional password long'); await click('.login-button'); };
  const key = (offset = 0) => evaluate(`__navigation.day(${offset})`);
  const backLabel = () => evaluate('document.querySelector(".entry-page .aj-back").textContent');
  await viewport(1440);

  await context.test('direct journal links use Journal fallback; Today links survive detail refresh', async () => {
    await navigate('/journal/44444444-4444-4444-8444-000000000001', '.entry-text'); assert.match(await backLabel(), /Back to History/);
    await navigate('/', '.home-recent .journal-card'); await click('.home-recent .journal-card'); await wait('document.querySelector(".entry-text")');
    assert.match(await backLabel(), /Back to Today/);
    await reload(); assert.match(await backLabel(), /Back to Today/);
    await click('.entry-page .aj-back'); await wait('document.querySelector(".home-page")');
  });

  await context.test('filtered Journal restores results and scroll with explicit return and browser Back/Forward', async () => {
    const path = '/history?q=coffee&sort=oldest&filter=ai';
    await navigate(path, '.history-grid .journal-card'); await evaluate('document.querySelector(".book-right .book-scroll").scrollTo(0,600)');
    await click('.history-grid .journal-card'); await wait('document.querySelector(".entry-text")');
    assert.match(await backLabel(), /Back to History/);
    await evaluate('history.back()'); await wait('document.querySelector(".history-grid .journal-card")');
    assert.equal(await evaluate('location.pathname+location.search'), path);
    await wait('document.querySelector(".book-right .book-scroll").scrollTop >= 590');
    await evaluate('history.forward()'); await wait('document.querySelector(".entry-text")');
    await click('.entry-page .aj-back'); await wait('document.querySelector(".history-grid .journal-card")');
    assert.equal(await evaluate('location.pathname+location.search'), path); await wait('document.querySelector(".book-right .book-scroll").scrollTop >= 590');
  });

  await context.test('calendar single-entry links retain the clicked date and month', async () => {
    const date = await key(3), month = date.slice(0, 7), path = `/dashboard?month=${month}&date=${date}`;
    await navigate(`/dashboard?month=${month}`, '.calendar-day[tabindex="0"]');
    await click(`a.calendar-day[data-date="${date}"]`); await wait('document.querySelector(".entry-text")');
    assert.match(await backLabel(), /Back to Journey/); await click('.entry-page .aj-back'); await wait('document.querySelector(".dashboard-day-entries")');
    assert.equal(await evaluate('location.pathname+location.search'), path);
  });

  await context.test('previous Moments in Pixels week and Weekly recap source context remain distinct', async () => {
    await navigate('/reflection', '.reflection-page'); await click('[aria-label="Previous week"]');
    await wait('document.querySelector(".week-picker-label")?.textContent!=="This week"&&document.querySelector(".pixel-memory-caption")'); const week = await evaluate('new URLSearchParams(location.search).get("week")');
    await click('.pixel-memory-caption'); await wait('document.querySelector(".entry-text")'); assert.match(await backLabel(), /Back to Moments in Pixels/);
    await click('.entry-page .aj-back'); await wait('document.querySelector(".pixel-memory-caption")');
    assert.equal(await evaluate('new URLSearchParams(location.search).get("week")'), week);
    assert.equal(await evaluate('document.querySelector(".book-tabs a[aria-current=page]").getAttribute("aria-label")'), 'Weekly recap');
    await navigate(`/reflection?week=${week}`, '.saved-reflection-sources a'); await click('.saved-reflection-sources a');
    await wait('document.querySelector(".history-grid .journal-card")'); await click('.history-grid .journal-card'); await wait('document.querySelector(".entry-text")');
    assert.match(await backLabel(), /Back to Weekly recap/); await click('.entry-page .aj-back'); await wait('document.querySelector(".reflection-page")');
    assert.equal(await evaluate('new URLSearchParams(location.search).get("week")'), week);
    await navigate(`/memories?week=${week}`, '.pixel-memory-caption'); assert.equal(await evaluate('new URLSearchParams(location.search).get("week")'), week);
  });

  await context.test('desktop spreads start under each page header, fit the window and scroll inside the page', async () => {
    await viewport(1920, 993);
    for (const [path, selector] of [['/history', '.history-grid .journal-card'], ['/dashboard', '.calendar'], ['/reflection', '.week-picker'], ['/settings', '.settings-section']]) {
      await navigate(path, selector);
      const layout = await evaluate(`(() => {
        const pages = [...document.querySelectorAll('.book-spread > .page-move > .spread, .book-spread > .page-move > .spread-host > .spread')];
        const [left, right] = ['.book-left', '.book-right'].map(side => document.querySelector(side).getBoundingClientRect());
        const run = document.querySelector('.book-left .book-run').getBoundingClientRect();
        const first = document.querySelector('.book-left .book-scroll').firstElementChild.getBoundingClientRect();
        return { spreads: pages.length, sideBySide: Math.abs(left.top - right.top) < 1 && left.right <= right.left + 1, firstTop: first.top, runBottom: run.bottom };
      })()`);
      assert.equal(layout.spreads, 1, path);
      assert.ok(layout.sideBySide, `${path} shows two facing pages`);
      assert.ok(layout.firstTop >= layout.runBottom, `${path} content starts under the page header`);
    }
    await viewport(390, 844);
    await navigate('/reflection', '.week-picker');
    const mobile = await evaluate(`(() => {
      const picker = document.querySelector('.week-picker').getBoundingClientRect();
      return { width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth, pickerRight: picker.right };
    })()`);
    assert.equal(mobile.scrollWidth, mobile.width, 'Weekly recap fits the phone viewport');
    assert.ok(mobile.pickerRight <= mobile.width, 'phone week controls stay inside the viewport');
    const bookFit = () => evaluate(`(() => {const cover=document.querySelector('.book-cover').getBoundingClientRect();
      const page=document.querySelector('.book-right').getBoundingClientRect();
      return {top:cover.top,bottom:cover.bottom,left:cover.left,height:page.height,
        fits:document.documentElement.scrollHeight<=innerHeight&&document.documentElement.scrollWidth<=innerWidth};})()`);
    await viewport(1920, 993);
    await navigate('/', '.home-page');
    const standardBook = await bookFit();
    assert.ok(standardBook.fits && standardBook.top >= 0 && standardBook.bottom <= 993, 'the book fits the window');
    assert.ok(standardBook.height > 800);
    assert.equal(await evaluate('document.querySelector(".app-sidebar")'), null);

    await viewport(1920, 1467);
    await wait(`document.querySelector('.book-right').getBoundingClientRect().height > ${standardBook.height}`);
    const tallBook = await bookFit();
    assert.ok(tallBook.fits && tallBook.bottom <= 1467, 'the book grows with the window and still fits');

    await viewport(1440, 600);
    await navigate('/settings', '.settings-section');
    await evaluate('document.querySelector(".book-left .book-scroll").scrollTo(0, 400)');
    assert.ok(await evaluate('document.querySelector(".book-left .book-scroll").scrollTop > 0 && scrollY === 0'),
      'a long page scrolls inside its own page, not the window');
    await viewport(1440);
  });

  await context.test('Reflection Chat citations return to their original conversation without copying private messages', async () => {
    await navigate('/reflection-chat/chat-1', '.chat-sources a'); await click('.chat-sources a'); await wait('document.querySelector(".entry-text")');
    assert.match(await backLabel(), /Back to Reflection Chat/);
    assert.equal(await evaluate('JSON.stringify(history.state).includes("I took a walk after my meeting")'), false);
    await click('.entry-page .aj-back'); await wait('document.querySelector(".chat-sources a")'); assert.equal(await evaluate('location.pathname'), '/reflection-chat/chat-1');
  });

  await context.test('desktop book tabs replace the sidebar and show flat navigation destinations', async () => {
    await navigate('/reflection-chat/chat-1', '.chat-sources a');
    assert.equal(await evaluate('document.querySelectorAll(".app-sidebar, .sidebar-pin, .shell-mobile-toggle").length'), 0);
    assert.equal(await evaluate('getComputedStyle(document.querySelector(".shell-content")).paddingLeft'), '0px');
    assert.ok(await evaluate('document.querySelector(".chat-conversation").getBoundingClientRect().left >= document.querySelector(".book-left").getBoundingClientRect().right'));
    assert.equal(await evaluate('document.querySelector(".book-tabs a[aria-current=page]").getAttribute("aria-label")'), 'Reflection Chat');
    assert.equal(await evaluate('document.querySelector("a[aria-label=Reflect], a[aria-label=\\"Moments in Pixels\\"]")'), null);
    assert.equal(await evaluate('document.querySelector(".journal-create--floating")'), null);
    for (const label of ['Today', 'History', 'Journey', 'Weekly recap', 'Reflection Chat', 'Settings']) {
      assert.ok(await evaluate(`document.querySelector('.book-tabs [aria-label=${JSON.stringify(label)}]').getBoundingClientRect().height >= 44`), label);
    }
  });

  await context.test('mobile drawer locks scroll, traps focus, closes on Escape and restores its opener', async () => {
    await viewport(390); await navigate('/history', '.history-grid .journal-card'); await click('.shell-mobile-toggle');
    await wait('document.querySelector(".shell-navigation-dialog").open');
    assert.equal(await evaluate('document.body.style.overflow'), 'hidden');
    assert.equal(await evaluate('document.activeElement.getAttribute("aria-label")'), 'Close navigation');
    await browser.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', modifiers: 8 });
    assert.equal(await evaluate('document.activeElement.getAttribute("aria-label")'), 'Settings');
    await browser.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
    await wait('!document.querySelector(".shell-navigation-dialog").open');
    assert.equal(await evaluate('document.activeElement.className'), 'shell-mobile-toggle');
    assert.equal(await evaluate('document.body.style.overflow'), '');
    await click('.shell-mobile-toggle'); await click('.sidebar-link[aria-label="Journey"]'); await wait('document.querySelector(".dashboard-page")');
    assert.equal(await evaluate('document.querySelector(".shell-navigation-dialog").open'), false);
  });

  await context.test('opening navigation preserves active capture; declined departures protect recording and review', async () => {
    await navigate('/record', '.record-trigger'); await click('.record-trigger'); await wait('document.querySelector(".record-page")?.dataset.recordPhase === "recording"');
    await click('.shell-mobile-toggle'); await wait('document.querySelector(".shell-navigation-dialog").open');
    assert.equal(await evaluate('__navigation.captures'), 1); assert.equal(await evaluate('__navigation.stops'), 0);
    await click('.sidebar-link[aria-label="History"]'); assert.equal(await evaluate('location.pathname'), '/record');
    assert.equal(await evaluate('__navigation.stream.getTracks()[0].readyState'), 'live');
    await click('.sidebar-close'); await click('.record-trigger'); await wait('document.querySelector(".record-review-page .journal-editor")');
    await wait('new URLSearchParams(location.search).has("draft")'); await fill('#journal-content', 'A fictional review correction.');
    await click('.shell-mobile-toggle'); await click('.sidebar-link[aria-label="History"]');
    assert.equal(await evaluate('document.querySelector("#journal-content").value'), 'A fictional review correction.');
    await click('.sidebar-close');
    await evaluate('dispatchEvent(new Event("aurajournal:unauthorized"))'); await wait('document.querySelector(".login-button")'); await login();
    await wait('document.querySelector(".record-review-page .journal-editor")');
    assert.equal(await evaluate('document.querySelector("#journal-content").value'), 'A fictional review correction.'); assert.equal(await evaluate('__navigation.captures'), 1);
  });

  await context.test('unsaved text and saved edits keep guards; intentional logout clears continuation', async () => {
    await viewport(1440); await navigate('/journal/new', '#journal-content'); await fill('#journal-content', 'Fictional recoverable writing.');
    const before = dialogs.length; await click('.book-tabs a[aria-label="History"]'); assert.equal(dialogs.length, before + 1); assert.equal(await evaluate('location.pathname'), '/journal/new');
    await evaluate('dispatchEvent(new Event("aurajournal:unauthorized"))'); await wait('document.querySelector(".login-button")'); await login(); await wait('document.querySelector("#journal-content")');
    assert.equal(await evaluate('document.querySelector("#journal-content").value'), 'Fictional recoverable writing.');
    await click('.account-trigger'); accept = true; await evaluate('[...document.querySelectorAll(".account-panel button")].find(button=>button.textContent==="Log out").click()'); accept = false;
    await wait('location.pathname === "/" && document.querySelector(".aj-landing")'); assert.equal(await evaluate('sessionStorage.getItem("aurajournal:auth-continuation")'), null);
    await evaluate('document.querySelector(\'.aj-landing a[href="/login"]\').click()'); await wait('document.querySelector(".login-button")');
    await login(); await wait('document.querySelector(".home-page")');
    await click('.home-recent .journal-card'); await wait('document.querySelector(".entry-text")');
    await evaluate('[...document.querySelectorAll(".entry-actions button")].find(button=>button.textContent==="Edit").click()'); await wait('document.querySelector("#journal-content")');
    await fill('#journal-content', 'Fictional unsaved edit.'); await click('.entry-page .aj-back'); assert.ok(await evaluate('Boolean(document.querySelector("#journal-content"))'));
  });

  await context.test('different-account authentication clears private continuation and cannot resume the first account draft', async () => {
    await evaluate('dispatchEvent(new Event("aurajournal:unauthorized"))'); await wait('document.querySelector(".login-button")'); await login('writer-b'); await wait('document.querySelector(".home-page")');
    assert.equal(await evaluate('location.pathname'), '/'); await navigate('/journal/new', '#journal-content'); assert.equal(await evaluate('document.querySelector("#journal-content").value'), '');
    await evaluate('localStorage.setItem("navigation-account","writer-a");localStorage.setItem("navigation-out","1");sessionStorage.removeItem("aurajournal:navigation-account")');
    await navigate('/dashboard?month=2026-10&date=2026-10-12', '.login-button');
    await click('a[href="/register"]'); await wait('document.querySelector("#confirm")'); await click('a[href="/login"]'); await wait('document.querySelector(".login-button")');
    await login(); await wait('document.querySelector(".dashboard-day-entries")'); assert.equal(await evaluate('location.search'), '?month=2026-10&date=2026-10-12');
  });

  await context.test('tampered return metadata cannot redirect to an external site or an authentication loop', async () => {
    await evaluate('dispatchEvent(new Event("aurajournal:unauthorized"))'); await wait('document.querySelector(".login-button")');
    await evaluate('sessionStorage.setItem("aurajournal:auth-continuation", JSON.stringify({to:"//external.invalid",at:Date.now(),userId:"writer-a"}))');
    await login(); await wait('document.querySelector(".home-page")'); assert.equal(await evaluate('location.pathname'), '/');
    await navigate('/journal/44444444-4444-4444-8444-000000000002', '.entry-text');
    await evaluate('history.replaceState({...history.state,usr:{journalOrigin:{to:"/login",userId:"writer-a",at:Date.now()}}},"")');
    await reload(); assert.match(await backLabel(), /Back to History/);
  });

  await context.test('creation replaces the completed submission and deletion returns to the preserved collection', async () => {
    await evaluate('Object.keys(sessionStorage).filter(key=>key.startsWith("aurajournal:journal-draft:")).forEach(key=>sessionStorage.removeItem(key))');
    await viewport(1440); await navigate('/history?q=coffee&sort=oldest', '.history-grid .journal-card');
    await click('.journal-create--floating .journal-method-toggle'); await click('.journal-method-popover:popover-open a[href="/journal/new"]'); await wait('document.querySelector("#journal-content")');
    await fill('#journal-content', 'Fictional coffee saved from Journal.');
    await click('.journal-editor button[type=submit]'); await wait("document.querySelector('.journal-editor-review')");
    await click('.journal-editor button[type=submit]'); await wait('document.querySelector(".entry-text")');
    assert.equal(await evaluate('__navigation.requests.filter(r=>r.path==="/api/entries"&&r.method==="POST").length'), 1);
    assert.match(await backLabel(), /Back to History/); await evaluate('history.back()'); await wait('document.querySelector(".history-page")');
    await evaluate('history.forward()'); await wait('document.querySelector(".entry-text")');
    await evaluate('[...document.querySelectorAll(".entry-actions button")].find(button=>button.textContent==="Delete").click()');
    await click('.aj-dialog[open] .aj-btn-danger-solid'); await wait('document.querySelector(".history-page")'); assert.equal(await evaluate('location.search'), '?q=coffee&sort=oldest');
  });

  await context.test('desktop and phone navigation fit light/dark themes and reduced motion', async () => {
    await mkdir('/tmp/aurajournal-navigation-checks', { recursive: true });
    for (const width of [1440, 390, 320]) {
      await viewport(width); await evaluate('window.__stale = true');
      await navigate('/history', '.history-grid .journal-card'); await wait('!window.__stale && document.querySelector(".history-grid .journal-card")');
      for (const theme of ['light', 'dark']) {
        await evaluate(`document.documentElement.dataset.theme=${JSON.stringify(theme)}`);
        if (width < 1180) await wait('document.querySelector(".shell-navigation-dialog").open || (document.querySelector(".shell-mobile-toggle").click(), false)');
        assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
        if (width >= 1180) assert.ok(await evaluate('document.querySelector(".book-tabs").getBoundingClientRect().width > 0'));
        await browser.screenshot(`/tmp/aurajournal-navigation-checks/navigation-${width}-${theme}.png`);
        if (width < 1180) await click('.sidebar-close');
      }
    }
  });
  await context.test('recording page and short navigation drawers keep account and utility controls reachable', async () => {
    await viewport(320); await navigate('/record', '.record-trigger');
    assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
    await browser.call('Emulation.setDeviceMetricsOverride', { width: 640, height: 420, deviceScaleFactor: 1, mobile: true });
    await click('.shell-mobile-toggle'); await wait('document.querySelector(".shell-navigation-dialog").open');
    await evaluate('document.querySelector(".sidebar-link[aria-label=Settings]").focus()');
    assert.ok(await evaluate('document.activeElement.getBoundingClientRect().bottom <= innerHeight'));
    await click('.sidebar-close');
  });
  await context.test('wheel scrolling flips book sections sequentially without overriding scrollable content or guards', async () => {
    await viewport(1440, 900);
    await navigate('/', '.home-page');
    const dispatchWheel = (selector, deltaY, deltaX = 0) => evaluate(`(() => {
      const target = document.querySelector(${JSON.stringify(selector)});
      const rect = target.getBoundingClientRect();
      const event = new WheelEvent('wheel', {
        bubbles: true, cancelable: true, deltaY: ${deltaY}, deltaX: ${deltaX}, deltaMode: 0,
        clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2,
      });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    })()`);
    const waitTurnGap = () => new Promise(resolve => setTimeout(resolve, 500));

    for (const [expectedPath, readySelector] of [
      ['/history', '.history-grid .journal-card'],
      ['/dashboard', '.calendar'],
      ['/reflection', '.week-picker'],
      ['/reflection-chat', '.chat-page'],
      ['/settings', '.settings-section'],
    ]) {
      await dispatchWheel('.book-left .book-run', 80);
      await wait(`location.pathname === ${JSON.stringify(expectedPath)} && document.querySelector(${JSON.stringify(readySelector)})`);
      await waitTurnGap();
    }

    // End of book does not wrap; wheel outside .book is ignored.
    await dispatchWheel('.book-left .book-run', 80);
    assert.equal(await evaluate('location.pathname'), '/settings');
    assert.equal(await dispatchWheel('.app-shell', -80), false);
    assert.equal(await evaluate('location.pathname'), '/settings');

    // Rapid burst turns at most one section.
    await dispatchWheel('.book-left .book-run', -80);
    await dispatchWheel('.book-left .book-run', -80);
    await dispatchWheel('.book-left .book-run', -80);
    await wait('location.pathname === "/reflection-chat"');
    await waitTurnGap();

    // Overflowing Journal entries never turn a page, even at top or bottom scroll boundaries.
    await navigate('/history', '.history-grid .journal-card');
    await evaluate('document.querySelector(".book-right .book-scroll").scrollTo(0, 0)');
    assert.equal(await dispatchWheel('.history-grid .journal-card', -80), false);
    assert.equal(await evaluate('location.pathname'), '/history');
    await evaluate('(() => { const s = document.querySelector(".book-right .book-scroll"); s.scrollTo(0, s.scrollHeight); })()');
    assert.equal(await dispatchWheel('.history-grid .journal-card', 80), false);
    assert.equal(await evaluate('location.pathname'), '/history');

    // Creation routes scroll strictly between Write (left) and Record (right) and respect unsaved guards.
    await navigate('/journal/new', '#journal-content');
    assert.equal(await dispatchWheel('.book-left .book-run', -80), false);
    assert.equal(await evaluate('location.pathname'), '/journal/new');
    await dispatchWheel('.book-left .book-run', 80);
    await wait('location.pathname === "/record" && document.querySelector(".record-trigger")');
    await waitTurnGap();

    assert.equal(await dispatchWheel('.book-left .book-run', 80), false);
    assert.equal(await evaluate('location.pathname'), '/record');
    await dispatchWheel('.book-left .book-run', -80);
    await wait('location.pathname === "/journal/new" && document.querySelector("#journal-content")');
    await waitTurnGap();

    await fill('#journal-content', 'Unsaved writing guarded against wheel turn.');
    const beforeDialogs = dialogs.length;
    await dispatchWheel('.book-left .book-run', 80);
    assert.equal(dialogs.length, beforeDialogs + 1);
    assert.equal(await evaluate('location.pathname'), '/journal/new');
  });
  assert.deepEqual(errors, []);
});
