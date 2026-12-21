import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { launchBrowser } from './helpers/browser.js';

function installFixture() {
  const original = fetch;
  const f = window.__data = { requests: [], deleteStatus: 204, exportData: [
    { journal_date: '2026-12-05', title: 'Library until late', content: 'Library until late.\nTôi mệt nhưng vui.' },
    { journal_date: '2026-12-06', title: 'A walk', content: 'A walk in the park.' },
  ] };
  const json = (value, status = 200) => new Response(status === 204 ? null : JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
  window.fetch = async (url, options = {}) => {
    const parsed = new URL(url, location.origin), path = parsed.pathname, method = options.method || 'GET';
    if (!path.startsWith('/api/')) return original(url, options);
    f.requests.push({ path, method, body: typeof options.body === 'string' ? JSON.parse(options.body) : null });
    const gone = localStorage.getItem('data-test-gone');
    if (path === '/api/auth/me' && method === 'GET') return gone ? json({ detail: 'Please log in.' }, 401) : json({ id: 'data-user', email: 'data@example.test' });
    if (path === '/api/auth/me' && method === 'DELETE') {
      if (f.deleteStatus === 'network') throw new TypeError('Failed to fetch');
      if (f.deleteStatus !== 204) return json({ detail: 'Server error' }, f.deleteStatus);
      localStorage.setItem('data-test-gone', '1');
      return json(null, 204);
    }
    if (path === '/api/auth/login') return json({ detail: 'Invalid email or password.' }, 401);
    if (path === '/api/entries/export') return json(f.exportData);
    if (path === '/api/entries') return json([]);
    return json({}, 404);
  };
}

const binary = process.env.BROWSER_BIN || ['/usr/bin/chromium', '/usr/bin/google-chrome', '/opt/brave.com/brave/brave'].find(existsSync);
test('Settings exports readable and JSON files and deletes the account only after typed confirmation', { skip: !binary && 'Set BROWSER_BIN', timeout: 180000 }, async context => {
  const server = await createServer({ root: resolve('src/frontend'), configFile: resolve('src/frontend/vite.config.js'), logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
  await server.listen(); context.after(() => server.close());
  const browser = await launchBrowser(binary); context.after(() => browser.close());
  await browser.call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await browser.call('Page.addScriptToEvaluateOnNewDocument', { source: `(${installFixture.toString()})()` });
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const screenshots = join(tmpdir(), 'aurajournal-settings-checks'); await mkdir(screenshots, { recursive: true });
  const errors = [];
  browser.on('Runtime.exceptionThrown', event => errors.push(event.exceptionDetails.exception?.description || event.exceptionDetails.text));
  const { evaluate, waitFor: wait } = browser;
  const navigate = async (url, ready) => { await browser.call('Page.navigate', { url: origin + url }); await wait(`document.querySelector(${JSON.stringify(ready)})`); };
  const textButton = (text, scope = 'document') => `[...${scope}.querySelectorAll('button')].find(button => button.textContent.trim() === ${JSON.stringify(text)})`;
  const press = async (text, scope) => { await wait(`${textButton(text, scope)} && !${textButton(text, scope)}.disabled`); await evaluate(`${textButton(text, scope)}.click()`); };
  const dialog = "document.querySelector('.settings-delete-dialog')";
  const type = async text => {
    await evaluate("document.querySelector('#delete-account-confirm').focus(); document.querySelector('#delete-account-confirm').select()");
    await browser.call('Input.insertText', { text });
  };
  const deletes = () => evaluate("__data.requests.filter(r => r.method === 'DELETE')");

  await navigate('/settings', '#settings-data');

  await context.test('both export buttons download meaningful files from one export request each', async context => {
    const directory = await mkdtemp(join(tmpdir(), 'aurajournal-settings-export-'));
    context.after(() => rm(directory, { recursive: true, force: true }));
    await browser.call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: directory, eventsEnabled: true }, null);
    const started = [], completed = new Set();
    browser.on('Browser.downloadWillBegin', event => started.push(event));
    browser.on('Browser.downloadProgress', event => { if (event.state === 'completed') completed.add(event.guid); });
    const finished = async index => {
      for (let attempt = 0; attempt < 100 && !completed.has(started[index]?.guid); attempt++) await new Promise(done => setTimeout(done, 50));
      assert.ok(completed.has(started[index]?.guid));
      return readFile(join(directory, started[index].suggestedFilename), 'utf8');
    };
    await press('Readable (.md)');
    const markdown = await finished(0);
    assert.equal(started[0].suggestedFilename, 'aurajournal-journals.md');
    assert.match(markdown, /^# My AuraJournal\n\nExported .* · 2 journals/);
    assert.match(markdown, /## Saturday, December 5, 2026\n\n\*\*Library until late\*\*\n\nLibrary until late\.\nTôi mệt nhưng vui\./);
    await press('Data (.json)');
    assert.deepEqual(JSON.parse(await finished(1)), await evaluate('__data.exportData'));
    assert.equal(started[1].suggestedFilename, 'aurajournal-export.json');
    assert.equal(await evaluate("__data.requests.filter(r => r.path === '/api/entries/export').length"), 2);
  });

  await context.test('the AI table names each service and its #ai-privacy link scrolls to it', async () => {
    const rows = await evaluate("[...document.querySelectorAll('#ai-privacy tbody tr')].map(row => row.innerText)");
    assert.equal(rows.length, 3);
    assert.match(rows.join('\n'), /Groq[\s\S]*Deepgram[\s\S]*Audio stays in this tab for replay[\s\S]*PixelLab/);
    await navigate('/settings#ai-privacy', '#ai-privacy');
    await wait("(box => box.top >= document.querySelector('.book-right .book-scroll').getBoundingClientRect().top - 1 && box.top < innerHeight - 100)(document.querySelector('#ai-privacy').getBoundingClientRect())");
  });

  await context.test('delete stays disabled until DELETE is typed and a failure keeps the account', async () => {
    await navigate('/settings', '#settings-data');
    await press('Delete account…');
    await wait("document.querySelector('.settings-delete-dialog').open");
    const submit = "document.querySelector('.settings-delete-dialog button[type=submit]')";
    assert.equal(await evaluate(`${submit}.disabled`), true);
    await type('delete');
    assert.equal(await evaluate(`${submit}.disabled`), true);
    await evaluate("document.querySelector('.settings-delete-dialog form').requestSubmit()");
    assert.equal((await deletes()).length, 0);
    await type('DELETE');
    assert.equal(await evaluate(`${submit}.disabled`), false);
    await browser.screenshot(`${screenshots}/settings-delete-dialog.png`);

    for (const [status, message] of [[500, /Nothing was removed/], ['network', /deletion wasn’t confirmed/], [401, /session expired, so nothing was deleted/]]) {
      await evaluate(`__data.deleteStatus = ${JSON.stringify(status)}`);
      await press('Delete forever', dialog);
      await wait("document.querySelector('#delete-account-error')");
      assert.match(await evaluate("document.querySelector('#delete-account-error').textContent"), message);
      assert.equal(await evaluate("document.querySelector('.settings-delete-dialog').open && location.pathname"), '/settings');
    }
    assert.deepEqual((await deletes()).map(row => row.body), [{ confirmation: 'DELETE' }, { confirmation: 'DELETE' }, { confirmation: 'DELETE' }]);
    await press('Cancel', dialog);
    await wait("!document.querySelector('.settings-delete-dialog').open && document.activeElement === document.querySelector('.settings-delete')");
  });

  await context.test('a confirmed deletion clears this account’s drafts and signs out with a notice', async () => {
    await evaluate(`sessionStorage.setItem('aurajournal:journal-draft:v1:data-user:new', '{}');
      sessionStorage.setItem('aurajournal:journal-draft:v1:someone-else:new', '{}');
      localStorage.setItem('aurajournal:last-opened:data-user', '{"id":"x"}'); __data.deleteStatus = 204`);
    await press('Delete account…');
    await type('DELETE');
    await press('Delete forever', dialog);
    await wait("location.pathname === '/login' && document.querySelector('.login-notice')");
    assert.equal(await evaluate("document.querySelector('.login-notice').textContent"), 'Your account and journals were deleted.');
    assert.deepEqual(await evaluate("Object.keys(sessionStorage).filter(key => key.startsWith('aurajournal:journal-draft')).sort()"), ['aurajournal:journal-draft:v1:someone-else:new']);
    assert.equal(await evaluate("localStorage.getItem('aurajournal:last-opened:data-user')"), null);
    await browser.screenshot(`${screenshots}/login-after-delete.png`);
    await browser.call('Page.reload');
    await wait("document.querySelector('.login-form')");
    assert.equal(await evaluate("document.querySelector('.login-notice')"), null);
  });

  await context.test('a 390px phone fits the data and AI sections', async () => {
    await evaluate("localStorage.removeItem('data-test-gone')");
    await browser.call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await navigate('/settings', '#ai-privacy');
    assert.equal(await evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth'), 0);
    await evaluate("document.querySelector('#settings-data').scrollIntoView()");
    await browser.screenshot(`${screenshots}/settings-phone.png`);
  });

  assert.deepEqual(errors, []);
});
