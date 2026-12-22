import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { launchBrowser } from './helpers/browser.js';

function installSleepWakeFixture() {
  const originalFetch = window.fetch;
  const origSetTimeout = window.setTimeout.bind(window);
  window.__sleepFast = true;
  window.setTimeout = (fn, delay, ...args) => {
    if (window.__sleepFast && (delay >= 20000 || delay === 1800)) {
      delay = 40;
    }
    return origSetTimeout(fn, delay, ...args);
  };

  const json = (value, status = 200) =>
    new Response(JSON.stringify(value), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  window.fetch = async (url, options = {}) => {
    const path = new URL(url, location.origin).pathname;
    if (!path.startsWith('/api/')) return originalFetch(url, options);
    if (path === '/api/auth/me') return json({ id: 'sleep-user', email: 'sleep@example.test' });
    if (path === '/api/entries') return json([]);
    if (path === '/api/entries/pixel-art/memories') return json({ as_of: '2026-12-22', days: [] });
    if (path === '/api/reflection-chats') return json({ chats: [], next_cursor: null });
    return json({ detail: 'Not mocked' }, 404);
  };
}

const binary =
  process.env.BROWSER_BIN ||
  ['/usr/bin/brave-browser', '/usr/bin/chromium', '/usr/bin/google-chrome', '/opt/brave.com/brave/brave'].find(
    existsSync,
  );

test(
  'Real mouse click on sleeping Lumi wakes Lumi with wake reaction and opens the Lumi note card',
  { skip: !binary && 'Set BROWSER_BIN', timeout: 60000 },
  async (context) => {
    const server = await createServer({
      root: resolve('src/frontend'),
      configFile: resolve('src/frontend/vite.config.js'),
      logLevel: 'error',
      server: { host: '127.0.0.1', port: 0 },
    });
    await server.listen();
    context.after(() => server.close());

    const browser = await launchBrowser(binary);
    context.after(() => browser.close());
    await browser.call('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 960,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await browser.call('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
    });

    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    await browser.call('Page.addScriptToEvaluateOnNewDocument', {
      source: `(${installSleepWakeFixture.toString()})()`,
    });

    await browser.call('Page.navigate', { url: `${origin}/history` });
    await browser.waitFor("document.querySelector('.lumi-mascot-btn--sleeping')");
    await browser.evaluate('window.__sleepFast = false');
    await new Promise((r) => setTimeout(r, 120));

    const sleepBox = await browser.evaluate(`(() => {
      const r = document.querySelector('.lumi-mascot-btn--sleeping').getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);

    await browser.call('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      button: 'left',
      clickCount: 1,
      x: sleepBox.x,
      y: sleepBox.y,
    });
    await browser.call('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      button: 'left',
      clickCount: 1,
      x: sleepBox.x,
      y: sleepBox.y,
    });
    await new Promise((r) => setTimeout(r, 120));

    const result = await browser.evaluate(`(() => {
      const root = document.querySelector('.lumi-companion');
      return {
        sleepPhase: root?.dataset.sleepPhase,
        reaction: root?.dataset.lumiReaction,
        cardOpen: Boolean(document.querySelector('.lumi-paper-card[role="dialog"]')),
      };
    })()`);

    assert.equal(result.sleepPhase, 'awake');
    assert.equal(result.reaction, 'wake');
    assert.equal(result.cardOpen, true);
  },
);
