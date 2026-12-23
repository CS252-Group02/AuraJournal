import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { launchBrowser } from './helpers/browser.js';

function installFixture() {
  const original = fetch;
  const key = offset => { const day = new Date(); day.setHours(12, 0, 0, 0); day.setDate(day.getDate() - offset);
    return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`; };
  const uuid = n => `22222222-2222-4222-8222-${String(n).padStart(12, '0')}`;
  const rows = [
    [1, 0, 'Morning pages before class.'], [2, 1, 'Coffee with Linh after the exam.'],
    [3, 2, 'Library until late.'], [4, 2, 'Phone call with my sister.'], [5, 40, 'An older page from last month.'],
  ].map(([n, offset, content]) => ({ id: uuid(n), content, journal_date: key(offset), created_at: `${key(offset)}T09:00:00Z`,
    updated_at: `${key(offset)}T09:00:00Z`, ai_summary: null, ai_summarized_at: null }));
  const f = window.__dash = { key, uuid, rows, requests: [] };
  const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
  window.fetch = async (url, options = {}) => {
    const parsed = new URL(url, location.origin), path = parsed.pathname, method = options.method || 'GET';
    if (!path.startsWith('/api/')) return original(url, options);
    f.requests.push({ path, method });
    const user = localStorage.getItem('dash-test-user') || 'full';
    if (path === '/api/auth/me') return json({ id: user, email: `${user}@example.test` });
    const owned = user === 'full' ? rows : [];
    if (path === '/api/entries' && method === 'GET') {
      const start = parsed.searchParams.get('start'), end = parsed.searchParams.get('end');
      return json(owned.filter(row => (!start || row.journal_date >= start) && (!end || row.journal_date <= end)));
    }
    const match = /^\/api\/entries\/([^/]+)$/.exec(path);
    if (match) { const entry = owned.find(item => item.id === match[1]); return entry ? json(entry) : json({}, 404); }
    return json({}, 404);
  };
}

const binary = process.env.BROWSER_BIN || ['/usr/bin/chromium', '/usr/bin/google-chrome', '/opt/brave.com/brave/brave'].find(existsSync);
test('Legacy dashboard links and History calendar navigation', { skip: !binary && 'Set BROWSER_BIN', timeout: 180000 }, async context => {
  const server = await createServer({ root: resolve('src/frontend'), configFile: resolve('src/frontend/vite.config.js'), logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
  await server.listen(); context.after(() => server.close());
  const browser = await launchBrowser(binary); context.after(() => browser.close());
  const screenshots = join(tmpdir(), 'aurajournal-dashboard-checks'); await mkdir(screenshots, { recursive: true });
  const desktop = () => browser.call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await desktop();
  await browser.call('Page.addScriptToEvaluateOnNewDocument', { source: `(${installFixture.toString()})()` });
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const errors = [];
  browser.on('Runtime.exceptionThrown', event => errors.push(event.exceptionDetails.exception?.description || event.exceptionDetails.text));
  const { evaluate, waitFor: wait } = browser;
  const navigate = async (url, ready = '.calendar-day[tabindex="0"]') => { await browser.call('Page.navigate', { url: origin + url }); await wait(`document.querySelector(${JSON.stringify(ready)})`); };
  const click = async selector => { await wait(`document.querySelector(${JSON.stringify(selector)})`); await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`); };
  const dayKey = offset => evaluate(`__dash.key(${offset})`);
  const search = name => evaluate(`new URLSearchParams(location.search).get(${JSON.stringify(name)})`);

  await navigate('/dashboard');

  await context.test('dashboard bookmarks open the History calendar with weekly navigation', async () => {
    assert.equal(await evaluate('location.pathname'), '/history');
    assert.equal(await search('view'), 'calendar');
    assert.equal(await evaluate('document.querySelector(".book-tabs a[aria-current=page]").textContent'), 'History');
    assert.ok(await evaluate('Boolean(document.querySelector(".book-left .history-views") && document.querySelector(".book-right .calendar"))'));
    assert.equal(await evaluate('document.querySelector(".calendar-legend").getAttribute("aria-label")'), 'Entries per day');
    assert.equal(await evaluate(`(() => { const input = document.querySelector('.calendar-date-picker input'); return input.labels.length === 1 && input.labels[0].textContent.trim() === 'Choose a date to view journal entries'; })()`), true);
    assert.equal(await evaluate('document.querySelector(".calendar-date-picker").innerText.includes("See entries for a date")'), false);
    await browser.screenshot(`${screenshots}/history-calendar.png`);
    await click('.book-tabs a[href="/reflection"]');
    await wait('location.pathname === "/reflection"');
  });

  await context.test('History fetches fresh entries on route entry and browser reload', async () => {
    const beforeNavigation = await evaluate('__dash.requests.filter(request => request.path === "/api/entries" && request.method === "GET").length');
    await click('.book-tabs a[aria-label="History"]');
    await wait('location.pathname === "/history" && document.querySelector(".history-page")');
    await wait(`__dash.requests.filter(request => request.path === "/api/entries" && request.method === "GET").length > ${beforeNavigation}`);

    await browser.call('Page.reload');
    await wait('document.querySelector(".history-page") && __dash.requests.some(request => request.path === "/api/entries" && request.method === "GET")');
  });

  await context.test('calendar clicks, keyboard, the date field and shared links all select the same day', async () => {
    const busy = await dayKey(2), single = await dayKey(1);
    await navigate(`/dashboard?month=${busy.slice(0, 7)}`);
    await click(`a.calendar-day[data-date="${busy}"]`);
    await wait('document.querySelectorAll(".day-entry").length === 2');
    assert.equal(await evaluate('location.pathname'), '/journal/day/' + busy);
    await click('.day-spread .aj-back'); await wait('document.querySelector(".calendar-day.is-selected")');
    assert.equal(await search('date'), busy);
    assert.equal(await search('month'), busy.slice(0, 7));
    await evaluate(`document.querySelector('.calendar-day[data-date="${busy}"]').focus()`);
    await browser.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    await browser.call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    await wait(`document.activeElement?.dataset.date === ${JSON.stringify(single)}`);

    const older = await dayKey(40);
    await evaluate(`(() => { const field = document.querySelector('.calendar-date-picker input');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, ${JSON.stringify(older)});
      field.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await wait('document.querySelector(".day-spread .entry-text")?.innerText.includes("An older page")');
    assert.equal(await evaluate('location.pathname'), '/journal/day/' + older);
    await click('.day-spread .aj-back'); await wait('document.querySelector(".calendar-day.is-selected")');
    assert.equal(await search('month'), older.slice(0, 7));
    await navigate(`/dashboard?date=${busy}`, '.day-entry');
    assert.equal(await evaluate('location.pathname'), '/journal/day/' + busy);
    await navigate('/dashboard?date=2026-02-30', '.book-left h1');
    assert.equal(await evaluate('document.querySelector(".book-left h1").textContent'), 'Invalid date');
    await navigate(`/dashboard?month=${single.slice(0, 7)}`);
    await click(`a.calendar-day[data-date="${single}"]`);
    await wait('document.querySelector(".day-preview-heading a")');
    assert.equal(await evaluate('document.querySelector(".day-preview-heading a").pathname'), '/journal/' + await evaluate('__dash.uuid(2)'));
  });

  await context.test('empty calendar days lead to a dated new journal', async () => {
    await evaluate("localStorage.setItem('dash-test-user', 'empty')");
    await navigate('/dashboard');
    assert.equal(await evaluate('document.querySelectorAll(".calendar-entry-dot").length'), 0);
    await click('.calendar-day.is-today'); await wait('document.querySelector(".day-spread .day-status, .day-spread .book-left")?.innerText.includes("No journals")');
    assert.equal(await evaluate('document.querySelector(".day-actions a").search'), '?date=' + await dayKey(0));
    await browser.screenshot(`${screenshots}/empty-day.png`);
    await evaluate("localStorage.removeItem('dash-test-user')");
  });

  await context.test('a 390px phone keeps everything inside the screen', async () => {
    await browser.call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    try {
      await navigate('/dashboard');
      const layout = await evaluate(`(() => {
        const width = document.documentElement.clientWidth, overflow = [...document.querySelectorAll('.dashboard-page *')]
          .filter(element => { const box = element.getBoundingClientRect(); return box.width && (box.left < -1 || box.right > width + 1); })
          .map(element => element.className || element.tagName);
        const grid = document.querySelector('.dashboard-activity dl'), tiles = [...grid.children];
        return { scroll: document.documentElement.scrollWidth - width, overflow: overflow.slice(0, 5),
          columns: getComputedStyle(grid).gridTemplateColumns.split(' ').length, count: tiles.length };
      })()`);
      assert.deepEqual(layout, { scroll: 0, overflow: [], columns: 2, count: 4 });
      const day = await dayKey(2);
      await navigate(`/dashboard?month=${day.slice(0, 7)}`);
      await click(`button.calendar-day[data-date="${day}"]`);
      await wait('document.querySelector(".dashboard-day-entries")');
      await browser.screenshot(`${screenshots}/dashboard-phone.png`);
    } finally { await desktop(); }
  });

  await context.test('short laptop layouts keep History on its two pages and avoid floating controls', async () => {
    try {
      for (const [width, height] of [[1280, 720], [1366, 768]]) {
        await browser.call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
        await navigate('/dashboard');
        const layout = await evaluate(`(() => {
          const run = document.querySelector('.book-right .book-run').getBoundingClientRect();
          const card = document.querySelector('.calendar-grid').getBoundingClientRect();
          const calendar = document.querySelector('.calendar').getBoundingClientRect();
          const right = document.querySelector('.book-right').getBoundingClientRect();
          const action = document.querySelector('.journal-create--floating').getBoundingClientRect();
          return {
            width: document.documentElement.clientWidth,
            scrollWidth: document.documentElement.scrollWidth,
            calendarTop: calendar.top,
            runBottom: run.bottom,
            calendarInRight: calendar.left >= right.left && calendar.right <= right.right,
            floatingOverlap: Math.min(card.right, action.right) > Math.max(card.left, action.left)
              && Math.min(card.bottom, action.bottom) > Math.max(card.top, action.top)
          };
        })()`);
        await browser.screenshot(`${screenshots}/dashboard-laptop-${width}.png`);
        assert.equal(layout.scrollWidth, layout.width, `${width}x${height} has no horizontal overflow`);
        assert.ok(layout.calendarTop >= layout.runBottom,
          `${width}x${height} calendar starts at ${layout.calendarTop}px; book page header ends at ${layout.runBottom}px`);
        assert.ok(layout.calendarInRight, `${width}x${height} calendar stays on the right page`);
        assert.equal(layout.floatingOverlap, false);
      }
    } finally { await desktop(); }
  });

  assert.deepEqual(errors, []);
});
