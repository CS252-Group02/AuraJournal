import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { launchBrowser } from './helpers/browser.js';
import { installFixture } from './helpers/journal-management-fixture.js';
const binary=process.env.BROWSER_BIN || ['/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync);

test('saved entry retries only the failed photo and queues art only after a click', { skip: !binary, timeout: 90000 }, async t => {
  const server = await createServer({ root: resolve('src/frontend'), configFile: resolve('src/frontend/vite.config.js'),
    logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
  await server.listen(); t.after(() => server.close());
  const browser = await launchBrowser(binary); t.after(() => browser.close());
  const id = '11111111-1111-4111-8111-000000000001';
  await browser.call('Page.addScriptToEvaluateOnNewDocument', { source: `(${installFixture.toString()})();
    const originalFetch = fetch;
    const counters = window.photoTest = { uploads: [], art: 0 };
    const json = (value, status = 200) => new Response(JSON.stringify(value), { status });
    window.fetch = async (url, options = {}) => {
      const path = new URL(url, location.origin).pathname;
      const photo = /^\\/api\\/entries\\/([^/]+)\\/photos\\/([^/]+)(?:\\/(content|thumbnail))?$/.exec(path);
      if (photo) {
        if (photo[3]) {
          const canvas = document.createElement('canvas');
          const image = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg'));
          return new Response(image);
        }
        counters.uploads.push(photo[2]);
        if (counters.uploads.length === 2) return json({ detail: 'Try this photo again.' }, 422);
        const entry = __manage.rows().find(item => item.id === photo[1]);
        const metadata = { id: photo[2], revision: crypto.randomUUID() };
        __manage.externalEdit(entry.id, { photos: [...(entry.photos || []), metadata] });
        return json(metadata, 201);
      }
      if (path.endsWith('/pixel-art/request')) {
        counters.art++;
        return json({}, 202);
      }
      if (path.endsWith('/pixel-art/status')) return json({
        entry_id: path.split('/')[3], requestable: counters.art === 0, image: null,
        generation: { status: counters.art ? 'pending' : 'not_requested' },
      });
      return originalFetch(url, options);
    };` });
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const go = path => browser.call('Page.navigate', { url: origin + path });
  await go(`/journal/${id}`);
  await browser.waitFor(`document.body.innerText.includes('Generate pixel art')`);
  assert.equal(await browser.evaluate('photoTest.art'), 0);
  await browser.evaluate(`(() => {
    const canvas = document.createElement('canvas');
    canvas.toBlob(blob => {
      const input = document.querySelector('.journal-photos input[type="file"]');
      const transfer = new DataTransfer();
      for (const name of ['one.png', 'two.png']) transfer.items.add(new File([blob], name, {type:'image/png'}));
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  })()`);
  await browser.waitFor(`document.querySelectorAll('img[alt="Photo preview"]').length === 2`);
  await browser.evaluate(`[...document.querySelectorAll('button')].find(button => button.textContent === 'Save photos').click()`);
  await browser.waitFor(`document.body.innerText.includes('Retry photos') && document.querySelector('img[alt="Journal photo 1"]')`);
  await browser.evaluate(`[...document.querySelectorAll('button')].find(button => button.textContent === 'Retry photos').click()`);
  await browser.waitFor(`document.querySelector('img[alt="Journal photo 2"]')`);
  const uploaded = await browser.evaluate('photoTest.uploads');
  assert.equal(uploaded.length, 3);
  assert.equal(uploaded[1], uploaded[2]);
  assert.notEqual(uploaded[0], uploaded[2]);
  assert.equal(await browser.evaluate('photoTest.art'), 0);
  await browser.evaluate(`[...document.querySelectorAll('button')].find(button => button.textContent === 'Generate pixel art').click()`);
  await browser.waitFor(`photoTest.art === 1 && !document.body.innerText.includes('Generate pixel art')`);
  await go('/history');
  await browser.waitFor(`document.querySelector('.journal-photo-thumbnail')`);
  await browser.evaluate(`document.querySelector('.journal-photo-thumbnail').scrollIntoView({ block: 'center' })`);
  await browser.waitFor(`document.querySelector('.journal-photo-thumbnail img')`);
});
test('connected entry, day, calendar and weekly views', {skip:!binary,timeout:90000},async t=>{
 const server=await createServer({root:resolve('src/frontend'),configFile:resolve('src/frontend/vite.config.js'),logLevel:'error',server:{host:'127.0.0.1',port:0}});
 await server.listen();t.after(()=>server.close());const browser=await launchBrowser(binary);t.after(()=>browser.close());
 const errors=[];browser.on('Runtime.exceptionThrown',e=>errors.push(e.exceptionDetails.text));
 await browser.call('Page.addScriptToEvaluateOnNewDocument',{source:`(${installFixture.toString()})()`});
 const origin=`http://127.0.0.1:${server.httpServer.address().port}`;
 const evaluate=async expression=>(await browser.call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})).result.value;
 const wait=async expression=>{for(let n=0;n<150;n++){if(await evaluate(`Boolean(${expression})`))return;await new Promise(r=>setTimeout(r,80));}throw new Error(expression+' URL='+await evaluate('location.href')+' BODY='+await evaluate('document.body.innerText.slice(0,500)')+' ERRORS='+JSON.stringify(errors));};
 const go=async path=>{await browser.call('Page.navigate',{url:origin+path});};
 await go('/journal/11111111-1111-4111-8111-000000000001');await wait("document.querySelector('.entry-paper')");
 await evaluate("[...document.querySelectorAll('a')].find(a=>a.textContent==='View day'&&!a.closest('.book-turn-host')).click()");
 await wait("location.pathname==='/journal/day/2026-10-02' && document.querySelector('.day-spread .day-entry') && document.querySelector('.day-spread .entry-text')");
 assert.match(await evaluate('document.body.innerText'),/Quiet morning/);
 await new Promise(r=>setTimeout(r,1000));
 await evaluate("[...document.querySelectorAll('a')].find(a=>a.textContent==='View week').click()");
 await wait("location.pathname==='/reflection'");assert.equal(await evaluate("new URLSearchParams(location.search).get('week')"),'2026-09-28');
 await go('/history?view=calendar&month=2026-12');await wait("document.querySelector('.calendar-day[data-date=\"2026-12-01\"]')");
 await evaluate("document.querySelector('.calendar-day[data-date=\"2026-12-01\"]').click()");
 await wait("location.pathname==='/journal/day/2026-12-01'");
 await wait("document.querySelectorAll('.bk-rows li').length===2");
 for(const width of [1440,390,320]) {await browser.call('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await new Promise(r=>setTimeout(r,250));assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true,await evaluate("JSON.stringify([...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth).slice(-8).map(e=>[e.className,e.getBoundingClientRect().width]))"));}
 await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==='Discuss day').click()");
 await wait("document.querySelector('#chat-draft')");
 assert.equal(await evaluate("__manage.requests.filter(r=>r.path.endsWith('/turns')).length"),0);
 await evaluate("(()=>{const el=document.querySelector('#chat-draft');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'What happened?');el.dispatchEvent(new Event('input',{bubbles:true}));})()");
 await evaluate("document.querySelector('.chat-composer').requestSubmit()");
 await wait("document.body.innerText.includes('A reply grounded in this day.')");
 assert.equal(await evaluate("Object.values(__manage.chats)[0].context"),'day:2026-12-01');
 await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==='Back').click()");
 await wait("!document.querySelector('#chat-draft')");
 await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==='Discuss day').click()");
 await wait("document.body.innerText.includes('A reply grounded in this day.')");
 assert.equal(await evaluate("Object.keys(__manage.chats).length"),1);
 await go('/dashboard?date=2026-12-01');await wait("location.pathname==='/journal/day/2026-12-01'");
 await go('/journal/new?date=2026-12-01');await wait("document.querySelector('#journal-date')");assert.equal(await evaluate("document.querySelector('#journal-date').value"),'2026-12-01');
 assert.deepEqual(errors,[]);
});

test('weekly conversation drafts, sends and resumes messages only for the selected week', { skip: !binary, timeout: 60000 }, async t => {
  const server = await createServer({ root: resolve('src/frontend'), configFile: resolve('src/frontend/vite.config.js'),
    logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
  await server.listen(); t.after(() => server.close());
  const browser = await launchBrowser(binary); t.after(() => browser.close());
  const { evaluate, waitFor } = browser;
  await browser.call('Page.addScriptToEvaluateOnNewDocument', { source: `(${installFixture.toString()})();
    const originalFetch = fetch;
    window.fetch = (url, options) => new URL(url, location.origin).pathname.startsWith('/api/weekly-reflections/')
      ? Promise.resolve(Response.json({ period_start: '2026-11-30', period_end: '2026-12-06',
          summary: 'A walk with friends.', questions: ['What stood out during the walk?', 'What would you like to revisit?'],
          source_dates: ['2026-12-01'] }))
      : originalFetch(url, options);` });
  const go = async path => {
    await browser.call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}${path}` });
    await waitFor(`location.pathname + location.search === ${JSON.stringify(path)} && document.querySelector('.week-conversation #chat-draft')`);
  };
  await browser.call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await go('/reflection?week=2026-11-30');
  const clickWeek = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  assert.equal(await evaluate('document.querySelectorAll(".saved-reflection-questions").length'), 0);
  assert.equal(await evaluate('document.querySelector(".week-conversation .chat-composer").getBoundingClientRect().bottom < innerHeight'), true);
  assert.equal(await evaluate('Object.keys(__manage.chats).length'), 0);
  await clickWeek('.week-discuss');
  assert.equal(await evaluate('document.activeElement.id'), 'chat-draft');
  assert.match(await evaluate('document.querySelector("#chat-draft").value'), /this week/);
  assert.equal(await evaluate('Object.keys(__manage.chats).length'), 0);
  await clickWeek('.week-conversation .chat-send');
  await waitFor('document.querySelector(".week-conversation .chat-message-reply")');
  assert.equal(await evaluate('Object.values(__manage.chats)[0].context'), 'week:2026-11-30');
  assert.equal(await evaluate('location.pathname + location.search'), '/reflection?week=2026-11-30');
  await clickWeek('[aria-label="Previous week"]');
  await waitFor('location.search === "?week=2026-11-23" && document.querySelector(".week-welcome")');
  assert.equal(await evaluate('document.querySelectorAll(".chat-turn").length'), 0);
  await clickWeek('[aria-label="Next week"]');
  await waitFor('document.querySelector(".week-conversation .chat-message-reply")');
  assert.equal(await evaluate('Object.keys(__manage.chats).length'), 1);
  await waitFor('document.querySelector(".week-prompts [aria-expanded]")');
  await clickWeek('.week-prompts [aria-expanded]');
  await clickWeek('.week-conversation .chat-starter');
  assert.equal(await evaluate('document.querySelector("#chat-draft").value'), 'What stood out during the walk?');
  assert.equal(await evaluate('__manage.requests.filter(r => r.path.endsWith("/turns")).length'), 1);
  await go('/reflection?week=2026-11-30&discuss=1&question=1');
  await waitFor('document.querySelector("#chat-draft").value === "What would you like to revisit?"');
});

test('connected layouts keep long journals and controls usable across sizes and themes', { skip: !binary, timeout: 180000 }, async t => {
  const server = await createServer({ root: resolve('src/frontend'), configFile: resolve('src/frontend/vite.config.js'),
    logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
  await server.listen(); t.after(() => server.close());
  const browser = await launchBrowser(binary); t.after(() => browser.close());
  const errors = [];
  browser.on('Runtime.exceptionThrown', event => errors.push(event.exceptionDetails.text));
  await browser.call('Page.addScriptToEvaluateOnNewDocument', { source: `(${installFixture.toString()})();
    __manage.write(__manage.defaults.map((entry, index) => ({ ...entry,
      title: index === 2 ? 'Một buổi chiều đọc sách và đi bộ cùng bạn bè sau giờ học'.repeat(3) : 'A quiet morning and a long walk through the park',
      content: ('A long walk through the park.\\n\\nMình đọc sách cùng bạn bè.\\n').repeat(60)
    })));
    const originalFetch = fetch;
    window.fetch = (url, options) => {
      const path = new URL(url, location.origin).pathname;
      if (window.__holdDay && path === '/api/entries') return new Promise(resolve => {
        window.__releaseDay = () => resolve(originalFetch(url, options));
      });
      if (path.startsWith('/api/weekly-reflections/')) return Promise.resolve(new Response(JSON.stringify({
        period_start: '2026-11-30', period_end: '2026-12-06', summary: 'You read and walked with friends.',
        source_dates: ['2026-12-01'], questions: ['What stood out during the walk?', 'What would you like to revisit?']
      }), { headers: { 'Content-Type': 'application/json' } }));
      return originalFetch(url, options);
    };` });
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const evaluate = browser.evaluate;
  const go = async (path, selector) => {
    await browser.call('Page.navigate', { url: origin + path });
    await browser.waitFor(`document.querySelector(${JSON.stringify(selector)})`);
  };
  const screenshots = process.env.SCREENSHOT_DIR;
  if (screenshots) await mkdir(screenshots, { recursive: true });
  const capture = async name => { if (screenshots) await browser.screenshot(resolve(screenshots, `${name}.png`)); };
  const checkLayout = async () => {
    const problems = await evaluate(`(() => {
      const problems = [];
      if (document.documentElement.scrollWidth > innerWidth) problems.push('document overflow');
      for (const group of document.querySelectorAll('.book-actions, .context-discussion-header, .day-preview-heading')) {
        const bounds = group.getBoundingClientRect();
        const children = [...group.children].map(child => child.getBoundingClientRect());
        if (children.some(rect => rect.left < bounds.left - 1 || rect.right > bounds.right + 1)) problems.push(group.className + ' overflow');
        if (children.some((a, i) => children.slice(i + 1).some(b => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1))) problems.push(group.className + ' overlap');
      }
      for (const control of document.querySelectorAll('.day-entry, .book-actions .aj-btn, .context-discussion-header .aj-btn')) {
        if (control.getBoundingClientRect().height < 43) problems.push(control.textContent + ' touch target');
      }
      return problems;
    })()`);
    assert.deepEqual(problems, []);
  };
  for (const [path, selector, name] of [
    ['/journal/day/2026-12-01', '.day-entry', 'day'],
    ['/journal/11111111-1111-4111-8111-000000000003', '.entry-paper', 'entry'],
    ['/reflection?week=2026-11-30', '.week-conversation #chat-draft', 'week'],
    ['/journal/day/2026-12-01?discuss=1', '#chat-draft', 'discussion'],
    ['/journal/11111111-1111-4111-8111-000000000003?discuss=1', '#chat-draft', 'entry-discussion'],
    ['/reflection?week=2026-11-30&discuss=1', '#chat-draft', 'week-discussion'],
  ]) {
    await go(path, selector);
    for (const theme of ['light', 'dark']) {
      await evaluate(`document.documentElement.dataset.theme = ${JSON.stringify(theme)}`);
      for (const width of [1440, 900, 390, 320]) {
        await browser.call('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 768 });
        await new Promise(resolve => setTimeout(resolve, 250));
        await checkLayout();
        if (width === 1440 || width === 320) {
          if (name.includes('discussion') && width === 320) await evaluate(`document.querySelector('.chat-composer').scrollIntoView({ block: 'center' })`);
          await capture(`${name}-${theme}-${width}`);
        }
      }
    }
    if (name === 'day') {
      assert.equal(await evaluate(`document.querySelectorAll('.day-entry').length`), 2);
      assert.equal(await evaluate(`document.querySelectorAll('.day-entry[aria-pressed="true"]').length`), 1);
      assert.equal(await evaluate(`document.querySelector('.day-preview-heading a').compareDocumentPosition(document.querySelector('.entry-text')) & Node.DOCUMENT_POSITION_FOLLOWING`), 4);
      const before = await evaluate(`document.querySelector('.day-preview-heading h2').textContent`);
      await evaluate(`document.querySelector('.day-entry[aria-pressed="false"]').click()`);
      await browser.waitFor(`document.querySelector('.day-preview-heading h2').textContent !== ${JSON.stringify(before)}`);
      await evaluate(`document.querySelector('.day-entry[aria-pressed="true"]').focus()`);
      assert.equal(await evaluate(`document.activeElement.matches('.day-entry[aria-pressed="true"]')`), true);
      assert.equal(await evaluate(`getComputedStyle(document.activeElement).outlineStyle`), 'solid');
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('.day-entry[aria-pressed="true"]')).backgroundColor !== getComputedStyle(document.querySelector('.day-entry[aria-pressed="false"]')).backgroundColor`), true);
    }
    if (name === 'entry') assert.equal(await evaluate(`[...document.querySelectorAll('a')].filter(a => a.textContent === 'View day').length`), 1);
  }
  assert.equal(await evaluate(`__manage.requests.filter(request => request.path.endsWith('/turns')).length`), 0);
  await go('/journal/day/2026-10-02', '.day-entry');
  assert.equal(await evaluate(`document.querySelectorAll('.day-entry').length`), 1);
  await evaluate(`window.__holdDay = true; __manage.listFail = 503; document.querySelector('.day-navigation a:last-child').click()`);
  await browser.waitFor(`document.querySelector('[role="status"]')?.textContent.includes('Loading journals') && window.__releaseDay`);
  await evaluate(`window.__holdDay = false; window.__releaseDay()`);
  await browser.waitFor(`document.querySelector('.day-status[role="alert"]')`);
  await checkLayout();
  await evaluate(`__manage.listFail = 0; document.querySelector('.day-status button').click()`);
  await browser.waitFor(`document.body.innerText.includes('No journals')`);
  assert.equal(await evaluate(`document.querySelector('.day-actions a').textContent`), 'New journal');
  assert.equal(await evaluate(`document.querySelector('.day-actions button')`), null);
  assert.deepEqual(errors, []);
});

test('History list and calendar share filters and preserve the return path through saved entries', { skip: !binary, timeout: 90000 }, async t => {
  const server = await createServer({ root: resolve('src/frontend'), configFile: resolve('src/frontend/vite.config.js'),
    logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
  await server.listen(); t.after(() => server.close());
  const browser = await launchBrowser(binary); t.after(() => browser.close());
  await browser.call('Page.addScriptToEvaluateOnNewDocument', { source: `(${installFixture.toString()})()` });
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const evaluate = browser.evaluate;
  const wait = browser.waitFor;
  const click = async selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const go = async path => browser.call('Page.navigate', { url: origin + path });
  await go('/history?month=2026-12&sort=oldest');
  await wait(`document.querySelectorAll('.journal-card').length === 3`);
  assert.equal(await evaluate(`document.querySelector('.history-title h1').textContent`), 'History');
  assert.equal(await evaluate(`document.querySelector('.history-views button[aria-pressed="true"]').textContent`), 'List');
  assert.equal(await evaluate(`document.querySelector('.history-filter-panel').open`), false);
  await evaluate(`(() => {
    const input = document.querySelector('input[type="search"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'quiet');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await click('.history-views button:last-child');
  await wait(`new URLSearchParams(location.search).get('q') === 'quiet' && document.querySelector('.calendar-day[data-date="2026-12-01"][data-level="1"]')`);
  assert.equal(await evaluate(`new URLSearchParams(location.search).get('sort')`), 'oldest');
  assert.equal(await evaluate(`document.querySelector('select[aria-label="Sort by journal date"]')`), null);
  await click('.history-filter-panel summary');
  assert.equal(await evaluate(`document.querySelector('.history-filter-panel').open`), true);
  await evaluate(`(() => { const select = document.querySelector('select[aria-label="Show entries"]'); select.value = 'ai'; select.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await wait(`document.querySelector('.calendar-day[data-date="2026-12-01"][data-level="0"]')`);
  assert.equal(await evaluate(`document.querySelectorAll('.journal-card').length`), 0);
  await click('.history-views button:first-child');
  await wait(`document.querySelectorAll('.journal-card').length === 1`);
  assert.equal(await evaluate(`document.querySelector('select[aria-label="Sort by journal date"]').value`), 'oldest');
  await click('.history-views button:last-child');
  await wait(`document.querySelector('.calendar')`);
  await evaluate(`[...document.querySelectorAll('.history-active-filters button')].find(button => button.textContent === 'Clear filters').click()`);
  await wait(`document.querySelector('.calendar-day[data-date="2026-12-01"][data-level="2"]')`);
  assert.equal(await evaluate(`new URLSearchParams(location.search).get('month')`), '2026-12');
  await click('.calendar-day[data-date="2026-12-01"]');
  await wait(`document.querySelectorAll('.day-entry').length === 2`);
  assert.match(await evaluate(`document.querySelector('.day-spread .aj-back').getAttribute('href')`), /view=calendar.*month=2026-12|month=2026-12.*view=calendar/);
  await click('.day-entry[aria-pressed="false"]');
  await click('.day-preview-heading a');
  await wait(`document.querySelector('.entry-paper')`);
  assert.match(await evaluate(`document.querySelector('.entry-spread .aj-back').textContent`), /Day review/);
  await click('.entry-spread .aj-back');
  await wait(`document.querySelector('.day-spread')`);
  await click('.day-spread .aj-back');
  await wait(`document.querySelector('.calendar-day[data-date="2026-12-01"].is-selected')`);
  assert.equal(await evaluate(`document.querySelector('.history-views button[aria-pressed="true"]').textContent`), 'Calendar');
  await evaluate(`__manage.listFail = 503; window.dispatchEvent(new Event('focus'))`);
  await wait(`document.querySelector('#history-results [role="alert"]')`);
  assert.equal(await evaluate(`document.querySelectorAll('.calendar-day[href]').length`), 0);
  await evaluate(`__manage.listFail = 0; document.querySelector('#history-results [role="alert"] button').click()`);
  await wait(`document.querySelector('.calendar-day[data-date="2026-12-01"][href]')`);
  await click('.calendar-day[data-date="2026-12-01"]');
  await wait(`document.querySelector('.day-navigation')`);
  await click('.day-navigation a:last-child');
  await wait(`location.pathname.endsWith('2026-12-02')`);
  await click('.day-spread .aj-back');
  await wait(`document.querySelector('.calendar')`);
  await browser.call('Emulation.setDeviceMetricsOverride', { width: 320, height: 900, deviceScaleFactor: 1, mobile: true });
  await new Promise(resolve => setTimeout(resolve, 250));
  assert.equal(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), true);
  if (process.env.SCREENSHOT_DIR) await browser.screenshot(resolve(process.env.SCREENSHOT_DIR, 'history-calendar-320.png'));
});
