import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { launchBrowser } from './helpers/browser.js';

const binary = process.env.BROWSER_BIN || ['/usr/bin/chromium', '/usr/bin/google-chrome', '/opt/brave.com/brave/brave'].find(existsSync);

function installFixture() {
  const original = window.fetch;
  window.fetch = async (url, options) => {
    const path = new URL(url, location.origin).pathname;
    if (!path.startsWith('/api/')) return original(url, options);
    if (path === '/api/auth/login') {
      await new Promise(resolve => { window.finishLogin = resolve; });
    }
    if (path === '/api/auth/register') {
      window.registration = JSON.parse(options.body);
      return Response.json({ id: 'guest', email: window.registration.email }, { status: 201 });
    }
    if (path === '/api/auth/me' || path === '/api/auth/login') {
      return Response.json({ detail: 'Private server detail' }, { status: 401 });
    }
    return Response.json([]);
  };
}

test('guest forms stay centered in their card beside the artwork, support keyboard submission and handle errors safely', {
  skip: !binary && 'Set BROWSER_BIN', timeout: 120000,
}, async context => {
  const server = await createServer({ root: resolve('src/frontend'), configFile: resolve('src/frontend/vite.config.js'),
    logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
  await server.listen();
  context.after(() => server.close());
  const browser = await launchBrowser(binary);
  context.after(() => browser.close());
  const { call, evaluate, waitFor } = browser;
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `(${installFixture.toString()})()` });
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/login` });
  await waitFor('document.querySelector(".login-form")');
  const click = selector => evaluate(`document.querySelector('${selector}').click()`);
  const buttonTop = () => evaluate('document.querySelector(".login-button").getBoundingClientRect().top');

  const fill = async (id, text) => {
    await evaluate(`document.getElementById('${id}').focus()`);
    await call('Input.insertText', { text });
  };

  for (const page of ['login', 'register']) {
    await waitFor(`location.pathname === '/${page}' && document.querySelector('.login-form')`);
    await evaluate('document.fonts.ready.then(() => true)');
    for (const [width, height] of [[1920,1080], [1440,900], [1280,720], [768,1024], [390,844], [320,568]]) {
      await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await waitFor(`innerWidth === ${width} && innerHeight === ${height}`);
      await evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))");
      const before = await buttonTop();
      for (const theme of ['light', 'dark']) {
        await click(`.appearance-toggle button:${theme === 'light' ? 'first' : 'last'}-of-type`);
        await waitFor(`document.documentElement.dataset.theme === '${theme}'`);
        const label = `${page} ${width} ${theme}`;
        assert.equal(await buttonTop(), before, label);
        assert.ok(await evaluate(`(() => {
          const rect = selector => document.querySelector(selector).getBoundingClientRect();
          const form = rect('form'), header = rect('header'), footer = rect('footer');
          const card = rect('.login-card'), hero = rect('.login-hero'), art = rect('.login-art');
          return document.documentElement.scrollWidth <= document.documentElement.clientWidth &&
            (innerHeight < 720 || document.documentElement.scrollHeight <= innerHeight) &&
            Math.abs(form.left + form.right - card.left - card.right) < 2 &&
            (innerWidth > 820 ? hero.right <= card.left : hero.bottom <= card.top) && hero.height >= 180 &&
            art.width === document.documentElement.clientWidth &&
            (innerWidth < 1280 || Math.abs(hero.width / innerWidth - .7) < .02) &&
            rect('.login-title').bottom <= rect('label').top &&
            Math.abs(form.top + form.bottom - header.bottom - footer.top) < 2 &&
            form.bottom <= footer.top && rect('.appearance-toggle').left > document.documentElement.clientWidth / 2 &&
            rect('input').height >= 44 && rect('.login-button').height >= 44;
        })()`), label);
        if (process.env.AUTH_SCREENSHOTS && [1440, 390, 320].includes(width)) {
          await browser.screenshot(`${process.env.AUTH_SCREENSHOTS}/${page}-${theme}-${width}.png`);
        }
      }
    }
    const before = await buttonTop();
    await click('.login-button');
    await waitFor('document.activeElement.id === "email" && document.querySelector("#email-error").textContent');
    assert.equal(await buttonTop(), before);
    await click('.login-switch a');
  }

  await waitFor('location.pathname === "/login" && !document.querySelector("#confirm")');
  await fill('email', 'guest@example.test');
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', windowsVirtualKeyCode: 9 });
  assert.equal(await evaluate('document.activeElement.id'), 'password');
  await call('Input.insertText', { text: 'fixture password' });
  await click('.login-visibility');
  assert.equal(await evaluate('document.querySelector("#password").type'), 'text');
  await click('.login-visibility');
  assert.equal(await evaluate('document.querySelector("#password").type'), 'password');
  const before = await buttonTop();
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await waitFor('window.finishLogin && document.querySelector(".login-button").disabled');
  await evaluate('finishLogin()');
  await waitFor('!document.querySelector(".login-button").disabled');
  assert.equal(await evaluate('document.querySelector("[role=alert]").textContent'), 'Invalid email or password.');
  assert.equal(await buttonTop(), before);

  await click('.login-switch a');
  await waitFor('document.querySelector("#confirm")');
  await fill('email', 'guest@example.test');
  await fill('password', 'fixture password');
  await click('.login-button');
  await waitFor('document.activeElement.id === "confirm" && document.querySelector("#confirm-error").textContent');
  assert.equal(await evaluate('Boolean(window.registration)'), false);
  await fill('confirm', 'fixture password');
  await click('.login-button');
  await waitFor('location.pathname === "/" && document.querySelector(".home-page")');
  assert.deepEqual(await evaluate('window.registration'), { email: 'guest@example.test', password: 'fixture password' });
});
