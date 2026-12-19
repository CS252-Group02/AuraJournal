import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'vite';
import { launchBrowser } from './helpers/browser.js';

function installFixture() {
  const original = fetch;
  const uuid = n => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`;
  const defaults = [
    { id: uuid(1), content: 'Quiet morning. I read a Vietnamese book.', journal_date: '2026-10-02', created_at: '2026-12-06T10:00:00Z', ai_summary: 'Saved reading note.' },
    { id: uuid(2), content: 'Cà phê với bạn. We talked about exams.', journal_date: '2026-12-01', created_at: '2026-10-01T10:00:00Z', ai_summary: 'A conversation with a friend.' },
    { id: uuid(3), content: 'Another December page. A quiet walk.', journal_date: '2026-12-01', created_at: '2026-12-03T10:00:00Z', ai_summary: null },
  ].map(entry => ({ ...entry, updated_at: entry.created_at, ai_summarized_at: entry.ai_summary ? entry.created_at : null }));
  const f = window.__manage = { identity: Math.random(), defaults, requests: [], patchMode: 'success', listFail: 0, readFail: 0, revision: 0, artworkRescheduled: 0, holdCategory: null };
  f.artwork = {}; f.createdImages = []; f.revokedImages = [];
  const createImageURL = URL.createObjectURL.bind(URL), revokeImageURL = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = blob => { const url = createImageURL(blob); f.createdImages.push(url); return url; };
  URL.revokeObjectURL = url => { f.revokedImages.push(url); revokeImageURL(url); };
  f.rows = () => JSON.parse(localStorage.getItem('manage-test-rows') || JSON.stringify(defaults));
  f.write = rows => localStorage.setItem('manage-test-rows', JSON.stringify(rows));
  f.externalEdit = (id, changes) => f.write(f.rows().map(entry => entry.id === id ? { ...entry, ...changes, updated_at: `2026-12-07T12:00:${String(++f.revision).padStart(2,'0')}Z` } : entry));
  const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
  window.fetch = async (url, options = {}) => {
    const parsed = new URL(url, location.origin), path = parsed.pathname, method = options.method || 'GET';
    if (!path.startsWith('/api/')) return original(url, options);
    const row = { path, query: parsed.search, method, body: typeof options.body === 'string' ? JSON.parse(options.body) : null, aborted: false };
    f.requests.push(row); options.signal?.addEventListener('abort', () => { row.aborted = true; });
    const user = localStorage.getItem('manage-test-user') || 'a';
    if (path === '/api/auth/me') return localStorage.getItem('manage-test-out') ? json({},401) : json({ id: user, email: `${user}@example.test` });
    if (path === '/api/auth/login') { localStorage.removeItem('manage-test-out'); return json({ id: user, email: `${user}@example.test` }); }
    if (path === '/api/auth/logout') { localStorage.setItem('manage-test-out','1'); return json({}); }
    const rows = user === 'a' ? f.rows() : [];
    const artwork = /^\/api\/entries\/([^/]+)\/pixel-art\/(status|content)$/.exec(path);
    if (artwork) {
      const entry = rows.find(item => item.id === artwork[1]);
      if (!entry) return json({}, 404);
      const mode = f.artwork[entry.id];
      if (mode === 'error') return json({}, 503);
      if (artwork[2] === 'status') return json({ entry_id: entry.id,
        generation: { status: mode === 'ready' ? 'ready' : 'not_requested' }, image: mode === 'ready'
        ? { id: uuid(100), width: 128, height: 128, file_format: 'png', created_at: '2026-12-19T10:00:00Z',
          content_url: `/api/entries/${entry.id}/pixel-art/content` } : null });
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
      canvas.getContext('2d').fillRect(0, 0, 128, 128);
      return new Response(Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), char => char.charCodeAt(0)),
        { headers: { 'Content-Type': 'image/png' } });
    }
    if (path === '/api/entries/category-counts') {
      const counts = { personal: 0, study: 0, work: 0, habits: 0, other: 0, uncategorized: 0 };
      const p = parsed.searchParams;
      rows.filter(entry => (!p.get('q') || entry.content.toLowerCase().includes(p.get('q').toLowerCase())) &&
        (!p.get('start') || entry.journal_date >= p.get('start')) && (!p.get('end') || entry.journal_date <= p.get('end')))
        .forEach(entry => counts[entry.category || 'uncategorized']++);
      return json(counts);
    }
    if (path === '/api/entries' && method === 'GET') {
      if (f.listFail) return json({}, f.listFail);
      const { searchParams: params } = parsed;
      let result = rows.filter(entry => (!params.get('q') || entry.content.toLowerCase().includes(params.get('q').toLowerCase())) &&
        (!params.get('category') || (params.get('category') === 'uncategorized' ? !entry.category : entry.category === params.get('category'))) &&
        (!params.get('start') || entry.journal_date >= params.get('start')) && (!params.get('end') || entry.journal_date <= params.get('end')));
      const direction = params.get('sort') === 'oldest' ? 1 : -1;
      result.sort((a,b) => direction * ((params.has('sort') ? a.journal_date.localeCompare(b.journal_date) : 0) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)));
      const response = json(result);
      if ((f.holdList && params.get('q') === f.holdList) || (f.holdCategory && params.get('category') === f.holdCategory)) {
        await new Promise(resolve => { f.releaseList = resolve; });
      }
      return response;
    }
    const match = /^\/api\/entries\/([^/]+)(\/summary)?$/.exec(path);
    if (match) {
      const entry = rows.find(item => item.id === match[1]);
      if (!entry) return json({},404);
      if (match[2]) {
        if (f.holdSummary) await new Promise(resolve => { f.releaseSummary = resolve; });
        if (!options.signal?.aborted) f.externalEdit(entry.id, { ai_summary: 'An explicit new reflection.' });
        return json({ summary: 'An explicit new reflection.', summarized_at: '2026-12-07T12:00:01Z' });
      }
      if (method === 'GET') {
        if (f.readFail) return json({},f.readFail);
        const response = json(entry);
        if (f.holdReadId === entry.id) await new Promise(resolve => { f.releaseRead = resolve; });
        return response;
      }
      if (method === 'PATCH') {
        if (f.patchMode === 'hold') await new Promise(resolve => { f.releasePatch = resolve; });
        if (f.patchMode === '422') return json({ detail: 'Review the journal.' },422);
        if (f.patchMode === '401') return json({},401);
        if (f.patchMode === 'lost-before') throw new TypeError('Request lost');
        const body = JSON.parse(options.body), textChanged = 'content' in body && body.content.trim() !== entry.content;
        const updated = { ...entry, ...body, ...('content' in body ? { content: body.content.trim() } : {}), updated_at: `2026-12-07T12:00:${String(++f.revision).padStart(2,'0')}Z`,
          ...(textChanged ? { ai_summary: null, ai_summarized_at: null } : {}) };
        if (textChanged) f.artworkRescheduled++;
        f.write(f.rows().map(item => item.id === entry.id ? updated : item));
        if (f.patchMode === 'lost-after') throw new TypeError('Response lost after commit');
        if (f.patchMode === 'lost-check-fail') { f.readFail = 503; throw new TypeError('Response and reconciliation lost'); }
        return json(updated);
      }
      if (method === 'DELETE') { f.write(f.rows().filter(item => item.id !== entry.id)); return new Response(null,{status:204}); }
    }
    return json({},404);
  };
}
const binary = process.env.BROWSER_BIN || ['/usr/bin/chromium','/usr/bin/google-chrome','/opt/brave.com/brave/brave'].find(existsSync);
test('saved journal editing and History work through the real application', { skip: !binary && 'Set BROWSER_BIN', timeout: 240000 }, async context => {
  const server = await createServer({ root: resolve('src/frontend'), configFile: resolve('src/frontend/vite.config.js'), logLevel: 'error', server: { host:'127.0.0.1', port:0 } });
  await server.listen(); context.after(() => server.close());
  const browser = await launchBrowser(binary); context.after(() => browser.close());
  await browser.call('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await browser.call('Page.addScriptToEvaluateOnNewDocument',{source:`(${installFixture.toString()})()`});
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const screenshotDirectory = resolve(tmpdir(), 'aurajournal-pr3-screenshots');
  const id = n => `11111111-1111-4111-8111-${String(n).padStart(12,'0')}`, path = n => '/journal/'+id(n);
  const errors=[],dialogs=[]; let accept=false;
  browser.on('Runtime.exceptionThrown',event=>errors.push(event.exceptionDetails.exception?.description||event.exceptionDetails.text));
  browser.on('Page.javascriptDialogOpening',event=>{dialogs.push(event);browser.call('Page.handleJavaScriptDialog',{accept:event.type==='beforeunload'||accept});});
  const evaluate=browser.evaluate,wait=browser.waitFor;
  const click=async selector=>{await wait(`document.querySelector(${JSON.stringify(selector)})`);await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);};
  const textButton=text=>`[...document.querySelectorAll('button')].find(button=>button.textContent.trim()===${JSON.stringify(text)}&&button.getClientRects().length>0&&!button.disabled)`;
  const button=async text=>{await wait(textButton(text));await evaluate(`${textButton(text)}.click()`);};
  const fill=async (selector,text)=>{await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus();document.querySelector(${JSON.stringify(selector)}).select()`);await browser.call('Input.insertText',{text});};
  const date=async (selector,value)=>{await evaluate(`(()=>{const field=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,${JSON.stringify(value)});field.dispatchEvent(new Event('input',{bubbles:true}));})()`);};
  const select=async(selector,value)=>{await evaluate(`(()=>{const field=document.querySelector(${JSON.stringify(selector)});field.value=${JSON.stringify(value)};field.dispatchEvent(new Event('change',{bubbles:true}));})()`);};
  const navigate=async (url,ready='.entry-paper')=>{await browser.call('Page.navigate',{url:origin+url});await wait(`document.querySelector(${JSON.stringify(ready)})`);};
  const fresh=async ()=>{await evaluate("localStorage.removeItem('manage-test-rows');localStorage.removeItem('manage-test-user');localStorage.removeItem('manage-test-out');Object.keys(sessionStorage).filter(key=>key.startsWith('aurajournal:journal-draft:')).forEach(key=>sessionStorage.removeItem(key))");await navigate(path(1));};
  const edit=async()=>{await button('Edit');await wait("document.querySelector('.entry-edit .journal-editor')");};
  const save=()=>click('.journal-editor button[type=submit]');
  const mutations=()=>evaluate("__manage.requests.filter(row=>['POST','PATCH','DELETE'].includes(row.method))");
  const cardIds=()=>evaluate("[...document.querySelectorAll('.history-grid .journal-card')].map(card=>card.getAttribute('href').split('/').at(-1))");
  const pause=()=>evaluate('new Promise(resolve=>setTimeout(resolve,400))');
  await navigate(path(1));

  await context.test('History card artwork and text slots align, and private image URLs are released', async () => {
    await fresh();
    await evaluate(`__manage.write([
      {...__manage.defaults[0], title:'A long English title that should fill more than two lines without moving the date', journal_date:'2026-12-01'},
      {...__manage.defaults[1], title:'Một buổi chiều ở thư viện và những ghi chép về bài thuyết trình của nhóm', journal_date:'2026-12-01'},
      {...__manage.defaults[2], title:'', content:'Brief.', journal_date:'2026-12-01'},
      {...__manage.defaults[2], id:${JSON.stringify(id(4))}, title:'A'.repeat(100), journal_date:'2026-12-01'}
    ]); __manage.artwork[${JSON.stringify(id(1))}]='ready'; __manage.artwork[${JSON.stringify(id(3))}]='error'`);
    await click('.sidebar-link[href="/history"]');
    await wait("document.querySelector('.journal-card-artwork[data-state=ready] img')?.naturalWidth===128");
    await wait("document.querySelector('.journal-card-artwork[data-state=error]')");
    const slots = await evaluate(`[...document.querySelectorAll('.history-grid .journal-card')].map(card => {
      const box = card.getBoundingClientRect();
      const position = selector => { const item = card.querySelector(selector).getBoundingClientRect();
        return {top:item.top-box.top,height:item.height}; };
      return {height:box.height,date:position('time'),art:position('.journal-card-artwork'),
        preview:position('.journal-card-body > p'),footer:position('.journal-card-meta')};
    })`);
    assert.equal(slots.length, 4);
    for (const slot of slots) {
      assert.ok(Math.abs(slot.height - slots[0].height) <= 1);
      assert.equal(slot.art.height, 144);
      for (const part of ['date', 'art', 'preview', 'footer']) assert.ok(Math.abs(slot[part].top - slots[0][part].top) <= 1);
    }
    assert.equal(await evaluate("document.querySelectorAll('.history-grid a a').length"), 0);
    await mkdir(screenshotDirectory, { recursive: true });
    await browser.screenshot(resolve(screenshotDirectory, 'history-artwork-desktop.png'));
    for (const width of [390, 320]) {
      await browser.call('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: true });
      assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'), true);
      const heights = await evaluate("[...document.querySelectorAll('.history-grid .journal-card')].map(card=>card.getBoundingClientRect().height)");
      assert.ok(Math.max(...heights) - Math.min(...heights) <= 1);
      await browser.screenshot(resolve(screenshotDirectory, `history-artwork-${width}.png`));
    }
    await browser.call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await evaluate(`document.querySelector('.history-grid a[href="${path(1)}"]').focus()`);
    assert.equal(await evaluate('document.activeElement.getAttribute("href")'), path(1));
    const imageURL = await evaluate("document.querySelector('.journal-card-artwork img').src");
    await click(`.history-grid a[href="${path(1)}"]`); await wait("document.querySelector('.entry-paper')");
    assert.equal(await evaluate(`__manage.revokedImages.includes(${JSON.stringify(imageURL)})`), true);
    await click('.sidebar-link[href="/history"]');
    await wait("document.querySelector('.journal-card-artwork[data-state=ready] img')?.naturalWidth===128");
    const privateURL = await evaluate("document.querySelector('.journal-card-artwork img').src");
    await evaluate("import('/src/lib/api.js').then(api => api.changeAuthEpoch())");
    await wait("!document.querySelector('.journal-card-artwork img')");
    assert.equal(await evaluate(`__manage.revokedImages.includes(${JSON.stringify(privateURL)})`), true);
    assert.equal(await evaluate("__manage.requests.some(row=>row.path.includes('/pixel-art')&&row.method!=='GET')"), false);
  });

  await context.test('entry artwork follows text, precedes reflection and releases private images while editing', async () => {
    await fresh();
    await evaluate(`__manage.artwork[${JSON.stringify(id(1))}]='ready';dispatchEvent(new Event('focus'))`);
    await wait("document.querySelector('.entry-artwork img')?.naturalWidth===128");
    assert.equal(await evaluate(`(()=>{const text=document.querySelector('.entry-text'),art=document.querySelector('.entry-artwork'),note=document.querySelector('.entry-note');return Boolean(text.compareDocumentPosition(art)&Node.DOCUMENT_POSITION_FOLLOWING)&&Boolean(art.compareDocumentPosition(note)&Node.DOCUMENT_POSITION_FOLLOWING)})()`), true);
    const url = await evaluate("document.querySelector('.entry-artwork img').src");
    for (const width of [1440, 390, 320]) {
      await browser.call('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});
      assert.equal(await evaluate("document.documentElement.scrollWidth<=innerWidth"), true);
      const box = await evaluate("(()=>{const r=document.querySelector('.entry-artwork img').getBoundingClientRect();return {width:r.width,height:r.height,fit:getComputedStyle(document.querySelector('.entry-artwork img')).objectFit}})()");
      assert.ok(box.width <= 256); assert.equal(box.width, box.height); assert.equal(box.fit, 'contain');
    }
    await edit(); assert.equal(await evaluate("document.querySelector('.entry-artwork')"), null);
    assert.ok(await evaluate(`__manage.revokedImages.includes(${JSON.stringify(url)})`));
    await button('Cancel'); await wait("document.querySelector('.entry-artwork img')?.naturalWidth===128");
    await evaluate(`__manage.artwork[${JSON.stringify(id(1))}]='error';dispatchEvent(new Event('focus'))`);
    await wait("document.querySelector('.entry-artwork button')");
    assert.match(await evaluate("document.querySelector('.entry-text').textContent"), /Quiet morning/);
    await button('Refresh artwork status');
    assert.equal((await mutations()).length, 0);
    await browser.call('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  });

  await context.test('detail uses its endpoint, displays journal date separately, and safely switches routes',async()=>{
    await fresh();
    assert.equal(await evaluate("__manage.requests.some(row=>row.path==='/api/entries')"),false);
    assert.equal(await evaluate("document.querySelector('.entry-title time').getAttribute('datetime')"),'2026-10-02');
    assert.match(await evaluate("document.querySelector('.entry-about').textContent"),/Created/);
    await click('.sidebar-link[href="/history"]');await wait("document.querySelector('.history-grid')");
    await evaluate(`__manage.holdReadId=${JSON.stringify(id(1))}`);await click(`.history-grid a[href="${path(1)}"]`);await wait('__manage.releaseRead');
    await click('.sidebar-link[href="/history"]');await wait("document.querySelector('.history-grid')");
    await click(`.history-grid a[href="${path(2)}"]`);await wait("document.querySelector('.entry-text')?.textContent.includes('Cà phê')");
    await evaluate('__manage.releaseRead()');await pause();
    assert.match(await evaluate("document.querySelector('.entry-text').textContent"),/Cà phê/);
    assert.ok(await evaluate(`__manage.requests.some(row=>row.path==='/api/entries/${id(1)}'&&row.aborted)`));
    await navigate(path(99),'.aj-state');assert.match(await evaluate('document.body.innerText'),/Entry not found/);
  });

  await context.test('no-op and cancel never mutate; editor fields, date and metadata are shared',async()=>{
    await fresh();await edit();assert.equal(await evaluate("document.querySelector('#journal-content').value"),'Quiet morning. I read a Vietnamese book.');
    assert.equal(await evaluate("document.querySelector('#journal-date').value"),'2026-10-02');
    assert.equal(await evaluate("!document.querySelector('#journal-title').readOnly&&!document.querySelector('#journal-category').disabled"),true);
    assert.equal(await evaluate("document.querySelector('.journal-editor button[type=submit]').disabled"),true);
    await evaluate("document.querySelector('.journal-editor').requestSubmit()");assert.equal((await mutations()).length,0);
    await fill('#journal-content','Unsaved change.');await button('Cancel');assert.ok(await evaluate("Boolean(document.querySelector('.journal-editor'))"));
    accept=true;await button('Cancel');accept=false;await wait("document.querySelector('.entry-paper')");
    assert.equal((await mutations()).length,0);assert.equal(await evaluate("Object.keys(sessionStorage).filter(key=>key.includes('edit%3A')).length"),0);
  });

  await context.test('metadata-only edits reconcile after a lost response and reopen with saved values', async () => {
    await fresh(); await edit();
    await fill('#journal-title', '  Morning reading  '); await select('#journal-category', 'study');
    await evaluate("__manage.patchMode='lost-before'"); await save();
    await wait("document.querySelector('.journal-save-uncertain')");
    assert.equal(await evaluate("document.querySelector('#journal-title').value"), '  Morning reading  ');
    accept = true; await button('Check and allow retry');
    await wait("!document.querySelector('.journal-save-uncertain')"); accept = false;
    await evaluate("__manage.patchMode='lost-after'"); await save();
    await wait("document.querySelector('.entry-paper')");
    assert.deepEqual((await mutations()).map(call => call.body), [
      { title: 'Morning reading', category: 'study' }, { title: 'Morning reading', category: 'study' },
    ]);
    assert.equal(await evaluate("document.querySelector('.entry-title h1').textContent"), 'Morning reading');
    assert.match(await evaluate("document.querySelector('.entry-about').textContent"), /Study/);
    assert.equal(await evaluate("__manage.rows()[0].ai_summary"), 'Saved reading note.');
    assert.equal(await evaluate('__manage.artworkRescheduled'), 0);
    await edit();
    assert.equal(await evaluate("document.querySelector('#journal-title').value"), 'Morning reading');
    assert.equal(await evaluate("document.querySelector('#journal-category').value"), 'study');
    assert.equal(await evaluate("document.querySelector('.journal-editor button[type=submit]').disabled"), true);
    await fill('#journal-title', ' '); await select('#journal-category', '');
    await evaluate("__manage.patchMode='success'"); await save(); await wait("document.querySelector('.entry-paper')");
    assert.deepEqual((await mutations()).at(-1).body, { title: null, category: null });
    assert.equal(await evaluate("document.querySelector('.entry-title h1').textContent"), 'Quiet morning');
    assert.match(await evaluate("document.querySelector('.entry-about').textContent"), /Uncategorized/);
  });

  await context.test('content, date and combined edits use partial PATCH and authoritative AI state',async()=>{
    for(const changes of [{content:'Updated writing.'},{date:'2026-12-05'},{content:'Updated together.',date:'2026-12-05'}]){
      await fresh();await edit();if(changes.content)await fill('#journal-content',changes.content);if(changes.date)await date('#journal-date',changes.date);
      assert.equal(await evaluate("Boolean(document.querySelector('#journal-art-disclosure'))"),Boolean(changes.content));
      await save();await wait("document.querySelector('.entry-paper')");
      const calls=await mutations();assert.equal(calls.length,1);assert.equal(calls[0].method,'PATCH');assert.equal(calls[0].path,'/api/entries/'+id(1));
      assert.deepEqual(calls[0].body,{...(changes.content?{content:changes.content}:{}),...(changes.date?{journal_date:changes.date}:{})});
      assert.equal(await evaluate("__manage.rows()[0].created_at"),'2026-12-06T10:00:00Z');
      assert.equal(await evaluate("__manage.rows()[0].ai_summary"),changes.content?null:'Saved reading note.');
      assert.equal(await evaluate('__manage.artworkRescheduled'),changes.content?1:0);
      assert.match(await evaluate('location.pathname'),new RegExp(id(1)));
    }
  });

  await context.test('validation preserves full oversized and blank drafts; duplicate saves and navigation are blocked',async()=>{
    await fresh();await edit();await fill('#journal-content','  ');await save();assert.equal((await mutations()).length,0);
    await fill('#journal-content','😀'.repeat(5001));await save();assert.equal((await mutations()).length,0);assert.equal(await evaluate("[...document.querySelector('#journal-content').value].length"),5001);
    await fill('#journal-content','A valid correction.');await evaluate("__manage.patchMode='hold';document.querySelector('.journal-editor').requestSubmit();document.querySelector('.journal-editor').requestSubmit()");
    await wait('__manage.releasePatch');assert.equal((await mutations()).length,1);
    const before=dialogs.length;await click('.sidebar-link[href="/history"]');assert.equal(dialogs.length,before);assert.equal(await evaluate('location.pathname'),path(1));
    await evaluate("__manage.patchMode='success';__manage.releasePatch()");await wait("document.querySelector('.entry-paper')");
    assert.equal((await mutations()).length,1);
  });

  await context.test('recovery isolates entries and new/recording drafts; Back and logout protect edits once',async()=>{
    await fresh();await navigate('/history','.history-grid');await click(`.history-grid a[href="${path(1)}"]`);await wait("document.querySelector('.entry-paper')");await edit();await fill('#journal-content','Recovered writing A.');
    let before=dialogs.length;await evaluate('history.back();new Promise(resolve=>setTimeout(resolve,100))');assert.equal(dialogs.length,before+1);assert.equal(await evaluate('location.pathname'),path(1));
    await click('.account-trigger');await wait("document.querySelector('.account-panel')");await button('Log out');assert.equal(dialogs.length,before+2);
    await navigate(path(2));await edit();assert.match(await evaluate("document.querySelector('#journal-content').value"),/Cà phê/);await fill('#journal-content','Draft B.');
    await navigate('/journal/new','.journal-editor');await fill('#journal-content','Typed creation draft.');
    await navigate(path(1),'.journal-editor');assert.equal(await evaluate("document.querySelector('#journal-content').value"),'Recovered writing A.');
    assert.equal(await evaluate("Object.keys(sessionStorage).filter(key=>key.includes('edit%3A')).length"),2);
    assert.equal(await evaluate("Object.keys(sessionStorage).filter(key=>key.endsWith(':new')).length"),1);
    accept=true;await button('Cancel');accept=false;await wait("document.querySelector('.entry-paper')");
  });

  await context.test('a newer server version blocks recovered and preflight edits until explicit review',async()=>{
    await fresh();await edit();await fill('#journal-content','My private draft.');
    await evaluate(`__manage.externalEdit(${JSON.stringify(id(1))},{content:'Newer server writing.'})`);
    await navigate(path(1),'.journal-editor');await wait("document.querySelector('.journal-edit-conflict')");
    assert.equal(await evaluate("document.querySelector('#journal-content').value"),'My private draft.');assert.equal(await evaluate("document.querySelector('.journal-editor button[type=submit]').disabled"),true);
    assert.match(await evaluate("document.querySelector('.journal-edit-conflict').textContent"),/Newer server writing/);
    await button('Keep my draft against this version');assert.equal(await evaluate("document.querySelector('.journal-editor button[type=submit]').disabled"),true);
    accept=true;await button('Keep my draft against this version');accept=false;await save();await wait("document.querySelector('.entry-paper')");
    assert.equal(await evaluate("document.querySelector('.entry-text').textContent"),'My private draft.');
    await edit();await fill('#journal-content','Another local draft.');await evaluate(`__manage.externalEdit(${JSON.stringify(id(1))},{content:'Changed during editing.'})`);await save();
    await wait("document.querySelector('.journal-edit-conflict')");assert.equal((await mutations()).filter(row=>row.method==='PATCH').length,1);
  });

  await context.test('definite errors preserve content and uncertain PATCH results reconcile without another POST or PATCH',async()=>{
    await fresh();await edit();await fill('#journal-content','A recoverable edit.');await evaluate("__manage.patchMode='422'");await save();await wait("document.querySelector('.journal-editor .aj-error[role=alert]')");
    assert.equal(await evaluate("document.querySelector('#journal-content').value"),'A recoverable edit.');
    await evaluate("__manage.patchMode='lost-after'");await save();await wait("document.querySelector('.entry-paper')");
    assert.equal((await mutations()).length,2);assert.equal(await evaluate("document.querySelector('.entry-text').textContent"),'A recoverable edit.');
    await fresh();await edit();await fill('#journal-content','Uncertain before commit.');await evaluate("__manage.patchMode='lost-before'");await save();
    await wait("document.querySelector('.journal-save-uncertain')");assert.equal(await evaluate("document.querySelector('.journal-editor button[type=submit]').disabled"),true);
    await evaluate("document.querySelector('.journal-editor').requestSubmit()");assert.equal((await mutations()).length,1);
    assert.doesNotMatch(await evaluate("document.querySelector('.journal-save-uncertain').textContent"),/History|duplicate/);
    accept=true;await button('Check and allow retry');await wait("!document.querySelector('.journal-save-uncertain')");accept=false;
    await evaluate("__manage.patchMode='success'");await save();await wait("document.querySelector('.entry-paper')");assert.equal((await mutations()).length,2);
  });

  await context.test('unconfirmed updates survive reload and reconcile the same entry, while unavailable storage warns',async()=>{
    await fresh();await edit();await fill('#journal-content','Saved despite lost response.');await evaluate("__manage.patchMode='lost-check-fail'");await save();await wait("document.querySelector('.journal-save-uncertain')");
    await navigate(path(1));assert.equal(await evaluate("document.querySelector('.entry-text').textContent"),'Saved despite lost response.');
    assert.equal(await evaluate("Object.keys(sessionStorage).filter(key=>key.includes('edit%3A')).length"),0);
    await edit();await evaluate("Storage.prototype.setItem=()=>{throw new DOMException('Full','QuotaExceededError')}");await fill('#journal-content','Still in memory.');
    assert.match(await evaluate("document.querySelector('.journal-editor').textContent"),/recovery cannot be guaranteed/);
  });

  await context.test('late AI replies cannot replace edited journal content or trigger automatic regeneration',async()=>{
    await fresh();await evaluate('__manage.holdSummary=true');await button('Regenerate reflection');await wait('__manage.releaseSummary');
    await edit();await fill('#journal-content','Writing after cancelling the AI request.');await evaluate('__manage.releaseSummary()');await pause();
    assert.equal(await evaluate("document.querySelector('#journal-content').value"),'Writing after cancelling the AI request.');
    await save();await wait("document.querySelector('.entry-paper')");
    assert.equal(await evaluate("document.querySelector('.entry-text').textContent"),'Writing after cancelling the AI request.');
    assert.equal(await evaluate("__manage.requests.filter(row=>row.path.endsWith('/summary')&&row.method==='POST').length"),1);
    assert.equal(await evaluate("__manage.rows()[0].ai_summary"),null);
  });

  await context.test('History uses journal-date order and coherent inclusive filters with no duplicate collection query',async()=>{
    await fresh();await navigate('/history','.history-grid');assert.deepEqual(await cardIds(),[id(3),id(2),id(1)]);
    assert.equal(await evaluate("document.querySelectorAll('.history-month').length"),2);
    assert.ok(await evaluate("__manage.requests.filter(row=>row.path==='/api/entries').every(row=>row.query.includes('sort=newest'))"));
    assert.equal(await evaluate("document.querySelector('select[aria-label=\"Sort by journal date\"]')"),null);
    assert.equal(await evaluate("document.querySelector('.history-filter-toggle').getAttribute('aria-expanded')"),'false');
    await click('.history-filter-toggle');await wait("document.querySelector('#history-filter-menu')");
    await select('select[aria-label="Sort by journal date"]','oldest');await wait("new URLSearchParams(location.search).get('sort')==='oldest'");await wait(`document.querySelector('.history-grid .journal-card')?.getAttribute('href')===${JSON.stringify(path(1))}`);
    assert.deepEqual(await cardIds(),[id(1),id(2),id(3)]);
    await date('input[aria-label="From journal date"]','2026-12-01');await date('input[aria-label="To journal date"]','2026-12-01');await wait("document.querySelectorAll('.history-grid .journal-card').length===2");
    await select('select[aria-label="Show entries"]','ai');await wait("document.querySelectorAll('.history-grid .journal-card').length===1");assert.deepEqual(await cardIds(),[id(2)]);
    assert.match(await evaluate("document.querySelector('.history-filter-count').textContent"),/4 active/);
    assert.equal(await evaluate("document.querySelector('.history-recent')"),null);
    await button('Clear filters');await wait("document.querySelectorAll('.history-grid .journal-card').length===3");assert.equal(await evaluate('location.search'),'');
  });

  await context.test('debounce, superseded queries and browser Back/Forward keep URL and search input aligned',async()=>{
    await fresh();await navigate('/history','.history-grid');
    await evaluate("__manage.holdList='book'");await fill('input[type=search]','book');await wait('__manage.releaseList');
    await fill('input[type=search]','cà');await wait("new URLSearchParams(location.search).get('q')==='cà'");await wait(`document.querySelector('.history-grid .journal-card')?.getAttribute('href')===${JSON.stringify(path(2))}`);
    await evaluate('__manage.releaseList()');await pause();assert.deepEqual(await cardIds(),[id(2)]);
    await evaluate('history.back()');await wait("new URLSearchParams(location.search).get('q')==='book'");assert.equal(await evaluate("document.querySelector('input[type=search]').value"),'book');
    await evaluate("__manage.holdList='';__manage.releaseList()");await pause();
    await evaluate('history.back()');await wait("location.search===''");await pause();assert.equal(await evaluate("document.querySelector('input[type=search]').value"),'');assert.equal(await evaluate('location.search'),'');
    await fill('input[type=search]','pending');await evaluate('history.forward()');await wait("new URLSearchParams(location.search).get('q')==='book'");await pause();assert.equal(await evaluate("document.querySelector('input[type=search]').value"),'book');
    assert.equal(await evaluate("__manage.requests.some(row=>row.query.includes('q=pending'))"),false);
  });

  await context.test('category browsing restores URL context, counts and individual filters', async () => {
    await fresh();
    await navigate('/history', '.history-grid');
    await evaluate("__manage.externalEdit(__manage.defaults[0].id,{category:'study'})");
    await navigate('/history?category=study&q=book&sort=oldest', '.history-grid');
    assert.deepEqual(await cardIds(), [id(1)]);
    assert.match(await evaluate("document.querySelector('.history-categories [aria-pressed=true]').textContent"), /Study.*1/);
    await click(`.history-grid a[href="${path(1)}"]`); await wait("document.querySelector('.entry-paper')");
    assert.match(await evaluate("document.querySelector('.entry-title').textContent"), /Study/);
    await click('.aj-back'); await wait("document.querySelector('.history-grid')");
    assert.equal(await evaluate("new URLSearchParams(location.search).get('category')"), 'study');
    await click('button[aria-label="Clear Study"]');
    await wait("!new URLSearchParams(location.search).has('category')");
    assert.equal(await evaluate("new URLSearchParams(location.search).get('q')"), 'book');
    await evaluate('history.back()');
    await wait("new URLSearchParams(location.search).get('category')==='study'");
    await click('.history-active-filters button:last-child');
    await wait("location.search===''");
  });

  await context.test('category changes hide the previous results until the new category request completes', async () => {
    await fresh();
    await navigate('/history', '.history-grid');
    await evaluate(`__manage.externalEdit(__manage.defaults[0].id,{category:'personal'});__manage.holdCategory='personal'`);
    await click('.history-categories button:nth-child(2)');
    await wait('__manage.releaseList');
    assert.deepEqual(await cardIds(), []);
    assert.equal(await evaluate('document.querySelector(".aj-skeletons[role=status]") !== null'), true);
    await evaluate('__manage.releaseList()');
    await wait(`document.querySelector('.history-grid .journal-card')?.getAttribute('href')===${JSON.stringify(path(1))}`);
    assert.deepEqual(await cardIds(), [id(1)]);
  });

  await context.test('a failed category change does not show results from the previous category', async () => {
    await fresh();
    await navigate('/history', '.history-grid .journal-card');
    await evaluate(`__manage.externalEdit(__manage.defaults[0].id,{category:'personal'});__manage.listFail=503`);
    await click('.history-categories button:nth-child(2)');
    await wait('document.querySelector(".aj-state-error")');
    assert.deepEqual(await cardIds(), []);
    assert.doesNotMatch(await evaluate('document.body.innerText'), /Showing the previous results/);
    await evaluate('__manage.listFail=0');
  });

  await context.test('History exposes invalid, empty, no-match and background-error states without losing safe results',async()=>{
    await fresh();await navigate('/history?start=2026-02-29','.aj-state');assert.match(await evaluate('document.body.innerText'),/Check your filters/);
    assert.equal(await evaluate("__manage.requests.filter(row=>row.path==='/api/entries').length"),0);
    await button('Clear filters');await wait("document.querySelector('.history-grid')");
    await evaluate("__manage.listFail=503;dispatchEvent(new Event('focus'))");await wait("document.querySelector('.aj-state-error')");assert.equal((await cardIds()).length,3);
    await evaluate('__manage.listFail=0');await button('Try again');await wait("!document.querySelector('.aj-state-error')");
    await fill('input[type=search]','missing word');await wait("document.querySelector('.aj-state-title')?.textContent==='Nothing matches'||document.body.innerText.includes('Nothing matches')");
    await evaluate('__manage.write([])');await navigate('/history','.aj-state');assert.match(await evaluate('document.body.innerText'),/No journals yet/);
  });

  await context.test('edits, moved dates, recent cards and deletion are synchronized on subsequent reads',async()=>{
    await fresh();await edit();await fill('#journal-content','Moved journal. Updated content.');await date('#journal-date','2026-12-05');await save();await wait("document.querySelector('.entry-paper')");
    await click('.sidebar-link[href="/history"]');await wait("document.querySelector('.history-grid')");
    assert.equal((await cardIds())[0],id(1));assert.match(await evaluate("document.querySelector('.history-recent').textContent"),/Moved journal/);
    await navigate('/dashboard?month=2026-12&date=2026-12-05','.calendar');await wait(`document.querySelector('a[href="${path(1)}"]')`);
    await navigate(path(1));await button('Delete');await button('Delete entry');await wait("location.pathname==='/history'&&document.querySelector('.history-grid')");
    assert.equal((await cardIds()).includes(id(1)),false);assert.equal(await evaluate("document.querySelector('.history-recent')"),null);assert.match(await evaluate('document.body.innerText'),/Entry deleted/);
  });

  await context.test('account changes, expiry and foreign details cannot reveal or submit another account’s edit',async()=>{
    await fresh();await edit();await fill('#journal-content','Private edit A.');await evaluate("localStorage.setItem('manage-test-user','b');dispatchEvent(new Event('aurajournal:unauthorized'))");await wait("location.pathname==='/login'");
    await navigate(path(1),'.aj-state');assert.match(await evaluate('document.body.innerText'),/Entry not found/);assert.doesNotMatch(await evaluate('document.body.innerText'),/Private edit A/);
    await evaluate("localStorage.setItem('manage-test-user','a')");await navigate(path(1),'.journal-editor');assert.equal(await evaluate("document.querySelector('#journal-content').value"),'Private edit A.');
    await evaluate("__manage.patchMode='401'");await save();await wait("location.pathname==='/login'");assert.ok(await evaluate("Object.keys(sessionStorage).some(key=>key.includes('edit%3A'))"));
  });

  await context.test('reading, editing and History fit desktop/mobile in both themes',async()=>{
    await fresh();await mkdir(screenshotDirectory,{recursive:true});
    for(const width of [1440,390,320]){
      await browser.call('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});
      for(const theme of ['light','dark']){
        await evaluate(`document.documentElement.dataset.theme=${JSON.stringify(theme)};scrollTo(0,0)`);
        assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true);
        await browser.screenshot(resolve(screenshotDirectory, `detail-${width}-${theme}.png`));
      }
    }
    await edit();
    for(const theme of ['light','dark']){
      await evaluate(`document.documentElement.dataset.theme=${JSON.stringify(theme)};scrollTo(0,0)`);
      assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true);
      await browser.screenshot(resolve(screenshotDirectory, `edit-mobile-${theme}.png`));
    }
    accept=true;await button('Cancel');accept=false;await navigate('/history','.history-grid');
    for(const theme of ['light','dark']){
      await evaluate(`document.documentElement.dataset.theme=${JSON.stringify(theme)};scrollTo(0,0)`);
      assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true);
      await browser.screenshot(resolve(screenshotDirectory, `history-mobile-${theme}.png`));
    }
  });
  assert.deepEqual(errors,[]);
});
