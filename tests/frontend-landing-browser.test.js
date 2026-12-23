import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { launchBrowser } from './helpers/browser.js';

const binary = process.env.BROWSER_BIN || ['/usr/bin/chromium', '/usr/bin/google-chrome', '/opt/brave.com/brave/brave'].find(existsSync);

function installFixture() {
  const originalFetch = window.fetch;
  const today = new Date();
  const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const entryId = '11111111-1111-4111-8111-111111111111';
  const entry = {
    id: entryId,
    title: 'Quiet morning',
    category: 'personal',
    content: 'Rain tapped on the window while making slow coffee.',
    journal_date: day,
    created_at: `${day}T09:00:00Z`,
    updated_at: `${day}T09:00:00Z`,
    ai_summary: 'A calm rainy morning.',
  };
  const state = window.__landing = {
    identity: Math.random(),
    requests: [],
    sawLandingDuringLoad: false,
    authDelayMs: 0,
  };
  const observer = new MutationObserver(() => {
    if (document.querySelector('.aj-landing')) state.sawLandingDuringLoad = true;
  });
  observer.observe(document, { childList: true, subtree: true });

  const json = (data, status = 200) => new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

  window.fetch = async (url, options = {}) => {
    const path = new URL(url, location.origin).pathname;
    const method = options.method || 'GET';
    if (!path.startsWith('/api/')) return originalFetch(url, options);
    state.requests.push({ path, method });
    if (path === '/api/auth/me') {
      if (state.authDelayMs > 0) await new Promise(r => setTimeout(r, state.authDelayMs));
      return localStorage.getItem('landing-logged-in')
        ? json({ id: 'landing-user', email: 'reader@example.test' })
        : json({ detail: 'Not authenticated' }, 401);
    }
    if (path === '/api/auth/login' || path === '/api/auth/register') {
      localStorage.setItem('landing-logged-in', '1');
      return json({ id: 'landing-user', email: 'reader@example.test' });
    }
    if (path === '/api/auth/logout') {
      localStorage.removeItem('landing-logged-in');
      return json({});
    }
    if (path === '/api/entries' && method === 'GET') return json([entry]);
    if (path === `/api/entries/${entryId}` && method === 'GET') return json(entry);
    return json({});
  };
}

test('landing page integrates cleanly across auth states, interactions, viewports, dark theme, and reduced motion', {
  skip: !binary && 'Set BROWSER_BIN to a Chromium executable',
  timeout: 180000,
}, async context => {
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

  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const { call, evaluate, waitFor } = browser;
  const errors = [];
  browser.on('Runtime.exceptionThrown', event => {
    errors.push(event.exceptionDetails.exception?.description || event.exceptionDetails.text);
  });

  await call('Page.addScriptToEvaluateOnNewDocument', { source: `(${installFixture.toString()})()` });
  await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  const navigate = async (path, ready) => {
    const nav = await call('Page.navigate', { url: origin + path });
    if (nav.errorText) throw new Error(`Navigation failed: ${nav.errorText}`);
    await waitFor(`location.pathname === ${JSON.stringify(path)} && Boolean(document.querySelector(${JSON.stringify(ready)}))`);
  };
  const click = async selector => {
    await waitFor(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  };
  const clickText = async (selector, text) => {
    await waitFor(`[...document.querySelectorAll(${JSON.stringify(selector)})].some(n => n.textContent.trim() === ${JSON.stringify(text)})`);
    await evaluate(`[...document.querySelectorAll(${JSON.stringify(selector)})].find(n => n.textContent.trim() === ${JSON.stringify(text)}).click()`);
  };

  await context.test('logged-out / renders LandingPage outside Book shell with working assets and interactive demos', async () => {
    await navigate('/', '.aj-landing');
    assert.equal(await evaluate('document.querySelector(".app-shell")'), null);
    assert.equal(await evaluate('document.querySelector(".book-tabs")'), null);
    assert.equal(await evaluate('document.querySelector(".floating-record")'), null);
    assert.deepEqual(await evaluate('[...new Set(__landing.requests.map(r => r.path))]'), ['/api/auth/me']);

    await waitFor('[...document.querySelectorAll(".aj-landing img")].every(img => img.complete && img.naturalWidth === 320)');
    assert.equal(await evaluate('document.querySelectorAll(".aj-landing img").length >= 2'), true);

    await clickText('.aj-tab', 'History');
    assert.match(await evaluate('document.querySelector(".aj-folio").textContent'), /Archive · 168 pages/);
    await clickText('.aj-tab', 'Weekly Reflection');
    assert.match(await evaluate('document.querySelector(".aj-spread").textContent'), /When did I feel most rested/);
    await waitFor('[...document.querySelectorAll(".aj-spread img")].every(img => img.complete && img.naturalWidth === 320)');
    await clickText('.aj-tab', 'Annual Recap');
    assert.match(await evaluate('document.querySelector(".aj-folio").textContent'), /Annual Recap · 2026/);
    assert.match(await evaluate('document.querySelector(".aj-spread").textContent'), /The Night Owl/);
    await waitFor('[...document.querySelectorAll(".aj-spread img")].every(img => img.complete && img.naturalWidth === 320)');
    await clickText('.aj-tab', 'Today');
    assert.match(await evaluate('document.querySelector(".aj-spread").textContent'), /14-day streak/);

    await clickText('.aj-prompt-pill', '+ What surprised you?');
    assert.match(await evaluate('document.querySelector(".aj-ruled-textarea").value'), /What surprised you today\?/);
    await clickText('.aj-lp-btn-ink', 'Smart review');
    assert.match(await evaluate('document.querySelector("#capture").textContent'), /Study/);

    await clickText('.aj-scenic-pill', 'Rainy Forest');
    assert.match(await evaluate('document.querySelector(".aj-voice-card").textContent'), /Rain on pines/);
    await clickText('.aj-scenic-pill', 'Campfire');
    assert.match(await evaluate('document.querySelector(".aj-voice-card").textContent'), /Crackling hearth/);

    await clickText('.aj-voice-card button', 'Simulate voice');
    await waitFor('document.querySelector(".aj-voice-card").textContent.includes("Listening...")');
    await clickText('.aj-voice-card button', 'Stop');

    await evaluate('document.querySelectorAll(".aj-keepsake")[2].click()');
    assert.match(await evaluate('document.querySelector(".aj-whisper").textContent'), /Late desk lamp/);
    await clickText('.aj-heat-cell', '8');
    assert.match(await evaluate('document.querySelector("#journey").textContent'), /Dec 8 · 4 pages/);
    await evaluate('document.querySelector(".aj-lp-streak-celebration").scrollIntoView({ block: "center" })');
    await waitFor('document.querySelector(".aj-lp-streak-celebration").classList.contains("is-ignited")');
    await clickText('.aj-tier-btn', 'Day 30+ · Legend');
    assert.match(await evaluate('document.querySelector("#journey").textContent'), /LANTERN LEGEND/);
    await waitFor('document.querySelector("#journey .aj-streak-flame-stage")?.dataset.streakTier === "legend"');
    await waitFor('document.querySelector("#journey .aj-lp-streak-celebration")?.classList.contains("is-ignited")');
    assert.equal(await evaluate('document.querySelector("#journey svg.aj-flame-svg") !== null'), true);
    assert.equal(await evaluate('document.querySelector("#journey .aj-streak-number").textContent'), '30');

    assert.equal(await evaluate('document.querySelector(".aj-nav a[href=\'/login\']") !== null'), true);
    assert.equal(await evaluate('document.querySelector(".aj-nav a[href=\'/register\']") !== null'), true);
    assert.equal(await evaluate('document.querySelectorAll(".aj-footer a").length'), 3);
    await click('.aj-footer a[href="/privacy"]');
    await waitFor('location.pathname === "/privacy" && document.querySelector("h1")?.textContent === "Privacy Policy"');
  });

  await context.test('logged-in / opens Today directly without landing flash and keeps Book mounted', async () => {
    await evaluate('localStorage.setItem("landing-logged-in", "1")');
    await call('Page.addScriptToEvaluateOnNewDocument', {
      source: 'setTimeout(() => { if (window.__landing) window.__landing.authDelayMs = 80; }, 0);',
    });
    const nav = await call('Page.navigate', { url: origin + '/' });
    if (nav.errorText) throw new Error(`Navigation failed: ${nav.errorText}`);
    await waitFor('location.pathname === "/" && Boolean(document.querySelector(".home-page"))');
    assert.equal(await evaluate('__landing.sawLandingDuringLoad'), false);
    assert.equal(await evaluate('document.querySelector(".aj-landing")'), null);

    const rectOf = sel => `(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; })()`;
    const beforeCover = await evaluate(rectOf('.book-cover'));
    const beforeTabs = await evaluate(rectOf('.book-tabs'));
    await evaluate('void (window.__sameBook = document.querySelector(".book"))');
    await click('.book-tabs a[href="/history"]');
    await waitFor('location.pathname === "/history" && Boolean(document.querySelector(".history-page"))');
    assert.equal(await evaluate('document.querySelector(".book") === window.__sameBook'), true);
    assert.deepEqual(await evaluate(rectOf('.book-cover')), beforeCover);
    assert.deepEqual(await evaluate(rectOf('.book-tabs')), beforeTabs);

    const dispatchWheel = (selector, deltaY) => evaluate(`(() => {
      const target = document.querySelector(${JSON.stringify(selector)});
      const rect = target.getBoundingClientRect();
      const event = new WheelEvent('wheel', {
        bubbles: true, cancelable: true, deltaY: ${deltaY}, deltaX: 0, deltaMode: 0,
        clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2,
      });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    })()`);
    await click('.journal-create--floating .journal-method-toggle');
    await click('.journal-method-popover:popover-open a[href="/journal/new"]');
    await waitFor('location.pathname === "/journal/new" && Boolean(document.querySelector("#journal-content"))');
    assert.match(await evaluate('document.querySelector(".aj-back").textContent'), /Back to History/);
    assert.equal(await dispatchWheel('.book-left .book-run', -80), false);
    assert.equal(await evaluate('location.pathname'), '/journal/new');
    await dispatchWheel('.book-left .book-run', 80);
    await waitFor('location.pathname === "/record" && Boolean(document.querySelector(".record-trigger"))');
    assert.match(await evaluate('document.querySelector(".aj-back").textContent'), /Back to History/);
    await new Promise(resolve => setTimeout(resolve, 500));
    assert.equal(await dispatchWheel('.book-left .book-run', 80), false);
    assert.equal(await evaluate('location.pathname'), '/record');
    await dispatchWheel('.book-left .book-run', -80);
    await waitFor('location.pathname === "/journal/new" && Boolean(document.querySelector("#journal-content"))');
    assert.deepEqual(await evaluate(rectOf('.book-cover')), beforeCover);
  });

  await context.test('logged-in /welcome always renders LandingPage outside Book without auth probe', async () => {
    await navigate('/welcome', '.aj-landing');
    assert.equal(await evaluate('document.querySelector(".app-shell")'), null);
    assert.equal(await evaluate('__landing.requests.filter(r => r.path === "/api/auth/me").length'), 0);
  });

  await context.test('deep-link preservation, login redirect to /, and logout return to / work cleanly', async () => {
    await evaluate('localStorage.removeItem("landing-logged-in"); sessionStorage.clear()');
    await call('Page.navigate', { url: origin + '/journal/11111111-1111-4111-8111-111111111111' });
    await waitFor('location.pathname === "/login" && Boolean(document.querySelector(".login-form"))');

    await evaluate('document.getElementById("email").focus()');
    await call('Input.insertText', { text: 'reader@example.test' });
    await evaluate('document.getElementById("password").focus()');
    await call('Input.insertText', { text: 'a valid password string' });
    await click('.login-button');
    await waitFor('location.pathname === "/journal/11111111-1111-4111-8111-111111111111" && Boolean(document.querySelector(".entry-paper"))');

    await click('.account-trigger');
    await clickText('.account-panel button', 'Log out');
    await waitFor('location.pathname === "/" && Boolean(document.querySelector(".aj-landing"))');

    await click('.aj-landing a[href="/login"]');
    await waitFor('location.pathname === "/login" && Boolean(document.querySelector(".login-form"))');
    await evaluate('document.getElementById("email").focus()');
    await call('Input.insertText', { text: 'reader@example.test' });
    await evaluate('document.getElementById("password").focus()');
    await call('Input.insertText', { text: 'a valid password string' });
    await click('.login-button');
    await waitFor('location.pathname === "/" && Boolean(document.querySelector(".home-page"))');
  });

  await context.test('responsive layouts, CSS isolation, dark-mode resilience, and reduced motion hold', async () => {
    await evaluate('localStorage.removeItem("landing-logged-in"); localStorage.setItem("aurajournal-theme", "dark")');
    for (const [width, height, expectedWritingMode] of [
      [1440, 900, 'vertical-rl'],
      [768, 1024, 'vertical-rl'],
      [390, 844, 'horizontal-tb'],
    ]) {
      await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
      await navigate('/', '.aj-landing');
      await waitFor(`innerWidth === ${width}`);
      const metrics = await evaluate(`(() => ({
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        writingMode: getComputedStyle(document.querySelector('.aj-tab')).writingMode,
        navMarginBottom: getComputedStyle(document.querySelector('.aj-nav')).marginBottom,
        pageHeight: document.querySelector('.aj-lp-page').getBoundingClientRect().height,
        textareaPadTop: getComputedStyle(document.querySelector('.aj-ruled-textarea')).paddingTop,
        landingBg: getComputedStyle(document.querySelector('.aj-landing')).backgroundColor,
      }))()`);
      assert.equal(metrics.overflow, 0, `horizontal overflow at ${width}px`);
      assert.equal(metrics.writingMode, expectedWritingMode, `writingMode at ${width}px`);
      assert.equal(metrics.navMarginBottom, '0px', `global.css header leak at ${width}px`);
      assert.ok(metrics.pageHeight < height, `aj-page 100dvh collision at ${width}px`);
      assert.equal(metrics.textareaPadTop, '0px', `global.css textarea padding leak at ${width}px`);
      assert.equal(metrics.landingBg, 'rgb(245, 242, 234)', `landing light surface preserved at ${width}px`);
    }

    await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const reduced = await evaluate(`(() => ({
      tabTransition: getComputedStyle(document.querySelector('.aj-tab')).transitionDuration,
      pageAnimation: getComputedStyle(document.querySelector('.aj-lp-page')).animationName,
      streakAnimation: getComputedStyle(document.querySelector('.aj-flame-rays svg')).animationName,
    }))()`);
    assert.equal(reduced.tabTransition, '0s');
    assert.equal(reduced.pageAnimation, 'none');
    assert.equal(reduced.streakAnimation, 'none');

    await call('Emulation.setEmulatedMedia', { features: [] });
    await evaluate('document.documentElement.dataset.motion = "reduced"');
    const appReduced = await evaluate(`(() => ({
      tabTransition: getComputedStyle(document.querySelector('.aj-tab')).transitionDuration,
      pageAnimation: getComputedStyle(document.querySelector('.aj-lp-page')).animationName,
      streakAnimation: getComputedStyle(document.querySelector('.aj-flame-rays svg')).animationName,
    }))()`);
    assert.equal(appReduced.tabTransition, '0s');
    assert.equal(appReduced.pageAnimation, 'none');
    assert.equal(appReduced.streakAnimation, 'none');
  });

  assert.deepEqual(errors, []);
});
