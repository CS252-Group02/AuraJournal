import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { launchBrowser } from './helpers/browser.js';
import { PALETTES } from '../src/frontend/src/theme/theme.js';

function installFixture() {
  window.__policyDocument = crypto.randomUUID();
  const original = window.fetch;
  window.__policyRequests = [];
  window.fetch = async (url, options = {}) => {
    const path = new URL(url, location.origin).pathname;
    if (!path.startsWith('/api/')) return original(url, options);
    window.__policyRequests.push({ path, method: options.method || 'GET' });
    const mode = localStorage.getItem('policy-test-auth');
    if (mode === 'offline') throw new TypeError('API unavailable');
    const response = (value, status = 200) => new Response(JSON.stringify(value), {
      status, headers: { 'Content-Type': 'application/json' },
    });
    if (path === '/api/auth/me') return mode === 'signed-in'
      ? response({ id: 'policy-user', email: 'policy@example.test' }) : response({ detail: 'Please log in.' }, 401);
    return response([], 404);
  };
}

const binary = process.env.BROWSER_BIN || ['/usr/bin/chromium', '/usr/bin/google-chrome', '/opt/brave.com/brave/brave'].find(existsSync);
const policies = [['/privacy', 'Privacy Policy'], ['/terms', 'Terms of Service'], ['/cookies', 'Cookie Notice']];

test('public draft policies remain accessible independently of authentication and use existing themes', {
  skip: !binary && 'Set BROWSER_BIN', timeout: 180000,
}, async context => {
  const server = await createServer({ root: resolve('src/frontend'), configFile: resolve('src/frontend/vite.config.js'),
    logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
  await server.listen(); context.after(() => server.close());
  const browser = await launchBrowser(binary); context.after(() => browser.close());
  await browser.call('Page.addScriptToEvaluateOnNewDocument', { source: `(${installFixture.toString()})()` });
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const { evaluate, waitFor: wait } = browser;
  const errors = [];
  browser.on('Runtime.exceptionThrown', event => errors.push(event.exceptionDetails.exception?.description || event.exceptionDetails.text));
  const navigate = async (path, selector = '.policy-content', expectedPath = path) => {
    const previous = await evaluate('window.__policyDocument || null');
    await browser.call('Page.navigate', { url: origin + path });
    await wait(`window.__policyDocument && window.__policyDocument !== ${JSON.stringify(previous)} && location.pathname === '${expectedPath}' && document.querySelector(${JSON.stringify(selector)})`);
  };
  const click = async path => {
    const title = policies.find(([route]) => route === path)[1];
    await evaluate(`document.querySelector('.policy-links a[href="${path}"]').click()`);
    await wait(`location.pathname === '${path}' && document.querySelector('#policy-title')?.textContent === ${JSON.stringify(title)} && document.title === ${JSON.stringify(`${title} · AuraJournal`)}`);
  };

  await navigate('/privacy');
  await context.test('direct URLs, reloads and cross-policy links work signed out, signed in and offline', async () => {
    for (const mode of ['signed-out', 'signed-in', 'offline']) {
      await evaluate(`localStorage.setItem('policy-test-auth', '${mode}')`);
      for (const [path, title] of policies) {
        await navigate(path);
        assert.equal(await evaluate('location.pathname'), path);
        assert.equal(await evaluate('document.title'), `${title} · AuraJournal`);
        assert.equal(await evaluate("document.querySelector('h1').textContent"), title);
        assert.match(await evaluate("document.querySelector('.policy-draft').textContent"), /pending approval/);
        assert.deepEqual(await evaluate('__policyRequests'), []);
        assert.equal(await evaluate("document.querySelectorAll('.policy-links a[aria-current=page]').length"), 1);
        const previous = await evaluate('__policyDocument');
        await browser.call('Page.reload');
        await wait(`window.__policyDocument !== ${JSON.stringify(previous)} && document.querySelector('.policy-content')`);
        assert.equal(await evaluate('location.pathname'), path);
      }
      for (const [path] of policies) await click(path);
      assert.deepEqual(await evaluate('__policyRequests'), []);
    }
  });

  await context.test('privacy distinguishes current playback from proposed schedules and pending decisions', async () => {
    await click('/privacy');
    const content = await evaluate("document.querySelector('.policy-content').innerText");
    for (const expression of [/Current application behavior/, /after successful transcription/, /Daily backups/, /30 days/, /14 days/,
      /cleanup hourly/, /Recorded entries can prepare suggestions automatically/, /before you edit the fields or save/,
      /Privacy contact email: pending Team Lead confirmation/, /pending AI Team confirmation/,
      /does not claim these periods or cleanup jobs are already enforced/, /Categories, artwork, chat history and saved reflections are outside this export/]) {
      assert.match(content, expression);
    }
    assert.deepEqual(await evaluate("[...document.querySelectorAll('a')].filter(a => a.getAttribute('href').endsWith('.md')).map(a => a.href)"), []);
  });

  await context.test('all supported palettes fit desktop and narrow screens with readable tables and text', async () => {
    for (const theme of ['light', 'dark']) {
      for (const palette of PALETTES.filter(palette => palette.modes.includes(theme))) {
        await evaluate(`localStorage.setItem('aurajournal-theme', '${theme}'); localStorage.setItem('aurajournal-palette-${theme}', '${palette.id}')`);
        await navigate('/privacy');
        assert.equal(await evaluate('document.documentElement.dataset.theme'), theme);
        assert.equal(await evaluate('document.documentElement.dataset.palette'), palette.id);
        const contrast = await evaluate(`(() => {
          const rgb = value => value.match(/[\\d.]+/g).slice(0, 3).map(Number).map(v => {
            v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
          });
          const luminance = value => rgb(value).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
          const ratio = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
          const background = getComputedStyle(document.querySelector('.policy-page')).backgroundColor;
          return [ratio(getComputedStyle(document.querySelector('.policy-content')).color, background),
            ratio(getComputedStyle(document.querySelector('.policy-links a')).color, background)];
        })()`);
        assert.ok(contrast.every(value => value >= 4.5), `${theme}/${palette.id} text/link contrast: ${contrast}`);
        for (const [path] of policies) {
          await click(path);
          for (const width of [1280, 390, 320]) {
            await browser.call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 });
            assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, `${path} ${theme}/${palette.id} at ${width}px`);
            const backgrounds = await evaluate(`(() => {
              const probe = document.createElement('span'); probe.style.backgroundColor = 'var(--aj-bg)';
              document.body.append(probe);
              const result = [getComputedStyle(document.querySelector('.policy-page')).backgroundColor, getComputedStyle(probe).backgroundColor];
              probe.remove(); return result;
            })()`);
            assert.equal(backgrounds[0], backgrounds[1], `${path} ${theme}/${palette.id} background at ${width}px`);
            assert.equal(await evaluate("[...document.querySelectorAll('.policy-table-wrap')].every(el => el.tabIndex === 0 && getComputedStyle(el).overflowX === 'auto')"), true);
          }
        }
      }
    }
    await click('/privacy');
    const { data } = await browser.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await writeFile('/tmp/aurajournal-privacy-mobile.png', Buffer.from(data, 'base64'));
  });

  await context.test('keyboard links, focus, scroll reset and appearance controls work', async () => {
    await click('/privacy');
    await evaluate("scrollTo(0, document.body.scrollHeight); document.querySelector('.policy-links a[href=\"/terms\"]').focus()");
    assert.equal(await evaluate('getComputedStyle(document.activeElement).outlineStyle'), 'solid');
    await browser.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await browser.call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await wait("location.pathname === '/terms' && document.activeElement.id === 'policy-title' && scrollY === 0");
    await evaluate("[...document.querySelectorAll('.appearance-toggle button')].find(b => b.textContent.trim() === 'Light').click()");
    assert.equal(await evaluate('document.documentElement.dataset.theme'), 'light');
    await evaluate("[...document.querySelectorAll('.appearance-toggle button')].find(b => b.textContent.trim() === 'Dark').click()");
    assert.equal(await evaluate('document.documentElement.dataset.theme'), 'dark');
  });

  await context.test('Login, Register and Settings link to every policy without submitting forms or ending the session', async () => {
    await evaluate("localStorage.setItem('policy-test-auth', 'signed-out')");
    await navigate('/settings', '.login-form', '/login');
    assert.equal(await evaluate('location.pathname'), '/login');
    for (const [source, selector, mode] of [['/login', '.login-form', 'signed-out'],
      ['/register', '.login-form', 'signed-out'], ['/settings', '.settings-page', 'signed-in']]) {
      await evaluate(`localStorage.setItem('policy-test-auth', '${mode}')`);
      for (const [path, title] of policies) {
        await navigate(source, selector);
        assert.equal(await evaluate("document.querySelectorAll('.policy-links a').length"), 3);
        await click(path);
        assert.equal(await evaluate("document.querySelector('h1').textContent"), title);
        assert.equal(await evaluate("__policyRequests.some(r => r.method !== 'GET')"), false);
        assert.equal(await evaluate("localStorage.getItem('policy-test-auth')"), mode);
      }
    }
    await navigate('/settings', '.settings-page');
    assert.equal(await evaluate("document.querySelector('.settings-delete').textContent"), 'Delete account…');
    await click('/privacy');
    await evaluate("document.querySelector('.policy-footer a').click()");
    await wait("location.pathname === '/' && document.querySelector('.home-page')");
    assert.equal(await evaluate("__policyRequests.some(r => r.method !== 'GET')"), false);
  });
  assert.deepEqual(errors, []);
});
