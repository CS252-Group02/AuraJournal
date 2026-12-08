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

  await context.test('populated account keeps streak, calendar, this week, companion and recent journals without mood widgets', async () => {
    const body = await text();
    assert.match(await evaluate('document.querySelector(".dashboard-activity").innerText'), /Current streak\s*3\s*days/);
    for (const kept of ['Longest streak', 'This week', 'Recent memories', 'Refresh entries', '4+ entries']) assert.ok(body.includes(kept), kept);
    assert.equal(await evaluate('document.querySelector(".calendar-legend").getAttribute("aria-label")'), 'Entries per day');
    for (const gone of ['Moods', 'Mood unavailable', 'Back to Main', 'All journal entries']) assert.ok(!body.includes(gone), gone);
    assert.equal(await evaluate('[...document.querySelectorAll(".calendar button")].some(button => /^(Mood|Heatmap)$/.test(button.textContent.trim()))'), false);
    assert.ok(await evaluate('Boolean(document.querySelector(".journal-companion"))'));
    assert.equal(await evaluate('document.querySelectorAll(".dashboard-recent-list > li").length'), 3);
    assert.ok(await evaluate('Boolean(document.querySelector(".calendar .dashboard-month"))'));
    await browser.screenshot(`${screenshots}/dashboard-populated.png`);
    await click('.dashboard-week a[href="/reflection"]');
    await wait('location.pathname === "/reflection"');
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
    for (const expected of ['No journals yet', 'No current streak', 'No journals this month', 'No entries this week yet']) assert.ok(body.includes(expected), expected);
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
        const columns = getComputedStyle(document.querySelector('.dashboard-activity dl')).gridTemplateColumns.split(' ').length;
        return { scroll: document.documentElement.scrollWidth - width, overflow: overflow.slice(0, 5), columns };
      })()`);
      assert.deepEqual(layout, { scroll: 0, overflow: [], columns: 2 });
      const day = await dayKey(2);
      await navigate(`/dashboard?month=${day.slice(0, 7)}`);
      await click(`button.calendar-day[data-date="${day}"]`);
      await wait('document.querySelector(".dashboard-day-entries")');
      await browser.screenshot(`${screenshots}/dashboard-phone.png`);
    } finally { await desktop(); }
  });

  assert.deepEqual(errors, []);
});
