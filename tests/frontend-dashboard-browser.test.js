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
    if (path === '/api/entries' && method === 'GET') return json(owned);
    const match = /^\/api\/entries\/([^/]+)$/.exec(path);
    if (match) { const entry = owned.find(item => item.id === match[1]); return entry ? json(entry) : json({}, 404); }
    return json({}, 404);
  };
}

const binary = process.env.BROWSER_BIN || ['/usr/bin/chromium', '/usr/bin/google-chrome', '/opt/brave.com/brave/brave'].find(existsSync);
test('Dashboard works for populated and empty accounts, narrow screens and every date-selection path', { skip: !binary && 'Set BROWSER_BIN', timeout: 180000 }, async context => {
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
  const text = () => evaluate('document.querySelector(".dashboard-page").innerText');

  await navigate('/dashboard');

  await context.test('populated account keeps calendar and activity metrics under this week without companion or recent journals', async () => {
    const body = await text();
    assert.match(await evaluate('document.querySelector(".dashboard-activity").innerText'), /Current streak\s*3\s*days/);
    const activityLayout = await evaluate(`(() => {
      const grid = document.querySelector('.dashboard-activity dl');
      const tiles = [...grid.children];
      const outer = getComputedStyle(document.querySelector('.dashboard-activity'));
      return { count: tiles.length, columns: getComputedStyle(grid).gridTemplateColumns.split(' ').length,
        outerFrame: parseFloat(outer.borderTopWidth) > 0,
        centered: tiles.every(tile => {
          const style = getComputedStyle(tile);
          return style.alignContent === 'center' && style.justifyItems === 'center' && style.textAlign === 'center'
            && parseFloat(style.borderTopWidth) === 0 && style.backgroundColor === 'rgba(0, 0, 0, 0)';
        }) };
    })()`);
    assert.deepEqual(activityLayout, { count: 4, columns: 2, outerFrame: true, centered: true });
    const activityAlignment = await evaluate(`(() => {
      const calendar = document.querySelector('.calendar').getBoundingClientRect();
      const activity = document.querySelector('.dashboard-activity').getBoundingClientRect();
      return { calendarBottom: calendar.bottom, activityBottom: activity.bottom };
    })()`);
    assert.ok(Math.abs(activityAlignment.calendarBottom - activityAlignment.activityBottom) < 1,
      `activity ends at ${activityAlignment.activityBottom}px; calendar ends at ${activityAlignment.calendarBottom}px`);
    for (const kept of ['Longest streak', 'This week', '4+ entries']) assert.ok(body.includes(kept), kept);
    assert.equal(await evaluate('document.querySelector(".dashboard-title button")'), null);
    for (const removed of ['Recent memories', 'Your journal companion', 'No current streak', 'Nothing dated today', 'dated today', 'fewer than last week']) assert.ok(!body.includes(removed), removed);
    assert.equal(await evaluate('document.querySelector(".calendar-legend").getAttribute("aria-label")'), 'Entries per day');
    assert.equal(await evaluate('document.querySelector(".dashboard-week").nextElementSibling === document.querySelector(".dashboard-activity")'), true);
    for (const gone of ['Moods', 'Mood unavailable', 'Back to Main', 'All journal entries']) assert.ok(!body.includes(gone), gone);
    assert.equal(await evaluate('[...document.querySelectorAll(".calendar button")].some(button => /^(Mood|Heatmap)$/.test(button.textContent.trim()))'), false);
    assert.equal(await evaluate('Boolean(document.querySelector(".journal-companion, .dashboard-recent"))'), false);
    assert.equal(await evaluate(`(() => { const input = document.querySelector('.calendar-date-picker input'); return input.labels.length === 1 && input.labels[0].textContent.trim() === 'Choose a date to view journal entries'; })()`), true);
    assert.equal(await evaluate('document.querySelector(".calendar-date-picker").innerText.includes("See entries for a date")'), false);
    assert.equal(await evaluate('Boolean(document.querySelector(".calendar .dashboard-month"))'), false);
    await browser.screenshot(`${screenshots}/dashboard-populated.png`);
    await click('.dashboard-week a[href="/reflection"]');
    await wait('location.pathname === "/reflection"');
  });

  await context.test('Journey fetches fresh entries on route entry and browser reload', async () => {
    const beforeNavigation = await evaluate('__dash.requests.filter(request => request.path === "/api/entries" && request.method === "GET").length');
    await click('.sidebar-link[aria-label="Journey"]');
    await wait('location.pathname === "/dashboard" && document.querySelector(".dashboard-page")');
    await wait(`__dash.requests.filter(request => request.path === "/api/entries" && request.method === "GET").length > ${beforeNavigation}`);

    await browser.call('Page.reload');
    await wait('document.querySelector(".dashboard-page") && __dash.requests.some(request => request.path === "/api/entries" && request.method === "GET")');
  });

  await context.test('calendar clicks, keyboard, the date field and shared links all select the same day', async () => {
    const busy = await dayKey(2), single = await dayKey(1);
    await navigate(`/dashboard?month=${busy.slice(0, 7)}`);
    await click(`button.calendar-day[data-date="${busy}"]`);
    await wait(`new URLSearchParams(location.search).get('date') === ${JSON.stringify(busy)}`);
    await wait('document.querySelector(".dashboard-day-entries")?.innerText.includes("2 journals on this date")');
    assert.equal(await evaluate('document.querySelectorAll(".dashboard-entry-list .journal-card").length'), 2);

    await evaluate(`document.querySelector('.calendar-day[data-date="${busy}"]').focus()`);
    await browser.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    await browser.call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    await wait(`document.activeElement?.dataset.date === ${JSON.stringify(single)}`);

    const older = await dayKey(40);
    await evaluate(`(() => { const field = document.querySelector('.calendar-date-picker input');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, ${JSON.stringify(older)});
      field.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await wait(`new URLSearchParams(location.search).get('date') === ${JSON.stringify(older)}`);
    assert.equal(await search('month'), older.slice(0, 7));
    await wait('document.querySelector(".dashboard-day-entries")?.innerText.includes("An older page")');

    await navigate(`/dashboard?date=${busy}`, '.dashboard-day-entries');
    assert.equal(await search('month'), null);
    assert.equal(await evaluate(`document.querySelector('.calendar-day[data-date="${busy}"]').classList.contains('is-selected')`), true);
    await navigate(`/dashboard?date=2026-02-30`);
    assert.equal(await evaluate('document.querySelector(".dashboard-day-entries")'), null);

    await navigate(`/dashboard?month=${single.slice(0, 7)}`);
    await click(`a.calendar-day[data-date="${single}"]`);
    await wait(`location.pathname === '/journal/' + __dash.uuid(2)`);
  });

  await context.test('a new account shows empty states instead of zeros posing as data', async () => {
    await evaluate("localStorage.setItem('dash-test-user', 'empty')");
    await navigate('/dashboard');
    const body = await text();
    for (const expected of ['No journals yet', 'No journals this month', 'No entries this week yet']) assert.ok(body.includes(expected), expected);
    for (const removed of ['No current streak', 'Nothing dated today', 'dated today']) assert.ok(!body.includes(removed), removed);
    assert.equal(await evaluate('document.querySelectorAll(".calendar-entry-dot").length'), 0);
    await browser.screenshot(`${screenshots}/dashboard-empty.png`);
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
        const centered = tiles.length === 4 && tiles.every(tile => {
          const style = getComputedStyle(tile);
          return style.alignContent === 'center' && style.justifyItems === 'center' && style.textAlign === 'center'
            && parseFloat(style.borderTopWidth) === 0 && style.backgroundColor === 'rgba(0, 0, 0, 0)';
        });
        return { scroll: document.documentElement.scrollWidth - width, overflow: overflow.slice(0, 5),
          columns: getComputedStyle(grid).gridTemplateColumns.split(' ').length, count: tiles.length, centered };
      })()`);
      assert.deepEqual(layout, { scroll: 0, overflow: [], columns: 2, count: 4, centered: true });
      const day = await dayKey(2);
      await navigate(`/dashboard?month=${day.slice(0, 7)}`);
      await click(`button.calendar-day[data-date="${day}"]`);
      await wait('document.querySelector(".dashboard-day-entries")');
      await browser.screenshot(`${screenshots}/dashboard-phone.png`);
    } finally { await desktop(); }
  });

  await context.test('short laptop layouts center Journey, align streaks, and avoid floating controls', async () => {
    try {
      for (const [width, height] of [[1280, 720], [1366, 768]]) {
        await browser.call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
        await navigate('/dashboard');
        const layout = await evaluate(`(() => {
          const page = document.querySelector('.dashboard-page');
          const pageRect = page.getBoundingClientRect();
          const pageStyle = getComputedStyle(page);
          const inner = document.querySelector('.dashboard-page .aj-inner').getBoundingClientRect();
          const rail = document.querySelector('.app-sidebar').getBoundingClientRect();
          const card = document.querySelector('.dashboard-activity').getBoundingClientRect();
          const calendar = document.querySelector('.calendar').getBoundingClientRect();
          const action = document.querySelector('.journal-create--floating').getBoundingClientRect();
          return {
            width: document.documentElement.clientWidth,
            scrollWidth: document.documentElement.scrollWidth,
            titleTop: document.querySelector('.dashboard-title').getBoundingClientRect().top,
            railTop: rail.top,
            innerWidth: inner.width,
            leftSlack: inner.left - pageRect.left - parseFloat(pageStyle.paddingLeft),
            rightSlack: pageRect.right - parseFloat(pageStyle.paddingRight) - inner.right,
            columns: getComputedStyle(document.querySelector('.dashboard-primary')).gridTemplateColumns.split(' ').length,
            dayHeight: document.querySelector('.calendar-day').getBoundingClientRect().height,
            calendarTop: calendar.top,
            calendarBottom: calendar.bottom,
            calendarHeight: calendar.height,
            activityTop: card.top,
            activityBottom: card.bottom,
            floatingTop: action.top,
            floatingOverlap: Math.min(card.right, action.right) > Math.max(card.left, action.left)
              && Math.min(card.bottom, action.bottom) > Math.max(card.top, action.top)
          };
        })()`);
        await browser.screenshot(`${screenshots}/dashboard-laptop-${width}.png`);
        assert.equal(layout.scrollWidth, layout.width, `${width}x${height} has no horizontal overflow`);
        assert.ok(Math.abs(layout.titleTop - layout.railTop) < 1,
          `${width}x${height} title starts at ${layout.titleTop}px; rail starts at ${layout.railTop}px`);
        assert.equal(layout.innerWidth, 1120);
        assert.ok(Math.abs(layout.leftSlack - layout.rightSlack) < 1,
          `${width}x${height} content is centered in its page: ${layout.leftSlack}px / ${layout.rightSlack}px`);
        assert.equal(layout.columns, 2);
        assert.equal(layout.dayHeight, 44);
        assert.ok(Math.abs(layout.calendarBottom - layout.activityBottom) < 1,
          `${width}x${height} streak card and calendar bottoms align`);
        assert.ok(layout.calendarBottom <= layout.floatingTop - 4,
          `${width}x${height} calendar ${layout.calendarTop}-${layout.calendarBottom} (${layout.calendarHeight}px), `
          + `activity ${layout.activityTop}-${layout.activityBottom}px, controls start at ${layout.floatingTop}px`);
        assert.equal(layout.floatingOverlap, false);
      }
    } finally { await desktop(); }
  });

  assert.deepEqual(errors, []);
});
