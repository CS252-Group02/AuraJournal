import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { launchBrowser } from './helpers/browser.js';

function installFixture() {
  const originalFetch = window.fetch;
  const NativeSocket = WebSocket;
  const nativeSetTimeout = window.setTimeout.bind(window);
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (offset = 0) => {
    const d = new Date(today);
    d.setDate(d.getDate() - offset);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const todayStr = dayKey(0);
  const initialRows = [
    {
      id: '99999999-9999-4999-8999-000000000001',
      content: 'Existing morning reflection by the window.',
      title: 'Morning Window',
      category: 'personal',
      journal_date: dayKey(1),
      created_at: `${dayKey(1)}T09:00:00Z`,
      updated_at: `${dayKey(1)}T09:00:00Z`,
      ai_summary: 'Calm morning reflection.',
    },
    {
      id: '99999999-9999-4999-8999-000000000002',
      content: 'Yesterday evening tea and notes.',
      title: 'Evening Tea',
      category: 'personal',
      journal_date: dayKey(2),
      created_at: `${dayKey(2)}T20:00:00Z`,
      updated_at: `${dayKey(2)}T20:00:00Z`,
      ai_summary: 'Quiet evening.',
    },
  ];

  const readStore = (key, fallback) => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  };
  const writeStore = (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore on opaque origins like about:blank
    }
  };

  // Optional accelerated idle-sleep timer for testing Lumi's real sleep transition
  window.setTimeout = (fn, delay, ...args) => {
    let effectiveDelay = delay;
    try {
      if (
        localStorage.getItem('streak-lumi-fast-sleep') === '1' &&
        typeof delay === 'number' &&
        delay >= 1800 &&
        delay <= 46000
      ) {
        effectiveDelay = 25;
      }
    } catch {
      // Ignore on opaque origins
    }
    return nativeSetTimeout(fn, effectiveDelay, ...args);
  };

  const fixture = (window.__streakLumi = {
    identity: Math.random(),
    requests: [],
    postedEntries: [],
    audioCalls: [],
    unhandledRejections: [],
    holdStreak: false,
    releaseStreak: null,
  });

  window.addEventListener('unhandledrejection', (event) => {
    fixture.unhandledRejections.push(String(event.reason));
  });

  // Mock AudioContext to observe synchronized sound triggers and test rejected resume()
  class MockAudioContext {
    constructor() {
      this.state = 'suspended';
      this.currentTime = 0.25;
      this.sampleRate = 44100;
      this.destination = {};
      const record = { resumed: false, closed: false, oscillators: 0, sources: 0 };
      this._record = record;
      fixture.audioCalls.push(record);
    }
    resume() {
      this._record.resumed = true;
      return Promise.reject(new Error('Autoplay blocked by fixture'));
    }
    close() {
      this._record.closed = true;
      this.state = 'closed';
      return Promise.resolve();
    }
    createOscillator() {
      this._record.oscillators += 1;
      return {
        type: 'sine',
        frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} },
        connect() {},
        start() {},
        stop() {},
        disconnect() {},
      };
    }
    createGain() {
      return {
        gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} },
        connect() {},
        disconnect() {},
      };
    }
    createBiquadFilter() {
      return {
        type: 'bandpass',
        frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} },
        Q: { value: 1 },
        connect() {},
        disconnect() {},
      };
    }
    createBuffer(_ch, len) {
      const data = new Float32Array(len);
      return { getChannelData: () => data };
    }
    createBufferSource() {
      this._record.sources += 1;
      return { buffer: null, loop: false, connect() {}, start() {}, stop() {}, disconnect() {} };
    }
  }
  window.AudioContext = MockAudioContext;
  window.webkitAudioContext = MockAudioContext;

  const json = (value, status = 200) =>
    new Response(JSON.stringify(value), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  window.fetch = async (url, options = {}) => {
    const parsed = new URL(url, location.origin);
    const path = parsed.pathname;
    const method = options.method || 'GET';
    if (!path.startsWith('/api/')) return originalFetch(url, options);

    fixture.requests.push({ path, method });
    if (localStorage.getItem('streak-lumi-logged-out') === '1') {
      return json({ detail: 'Not authenticated' }, 401);
    }

    if (path === '/api/auth/me') {
      return json({ id: 'streak-lumi-user', email: 'streak-lumi@example.test' });
    }
    if (path === '/api/ai/suggest-title' || path === '/api/ai/suggest-metadata') {
      const body = JSON.parse(options.body || '{}');
      return json({
        suggested_title: body.include_title === false ? null : 'Quiet Dusk Entry',
        ...(path === '/api/ai/suggest-metadata' ? { suggested_category: 'personal' } : {}),
      });
    }
    if (path === '/api/entries' && method === 'POST') {
      const body = JSON.parse(options.body);
      const rows = readStore('streak-lumi-rows', initialRows);
      const seq = Number(localStorage.getItem('streak-lumi-seq') || '10') + 1;
      localStorage.setItem('streak-lumi-seq', String(seq));
      const entry = {
        id: `99999999-9999-4999-8999-${String(seq).padStart(12, '0')}`,
        title: body.title ?? null,
        category: body.category ?? null,
        content: body.content.trim(),
        journal_date: body.journal_date || todayStr,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        ai_summary: null,
      };
      rows.unshift(entry);
      writeStore('streak-lumi-rows', rows);
      fixture.postedEntries.push(entry);
      return json(entry, 201);
    }
    if (path === '/api/entries' && method === 'GET') {
      return json(readStore('streak-lumi-rows', initialRows));
    }
    const found = readStore('streak-lumi-rows', initialRows).find((row) => path === `/api/entries/${row.id}`);
    if (found) return json(found);

    if (path === '/api/recap/streak-event') {
      if (fixture.holdStreak) {
        await new Promise((resolve) => {
          fixture.releaseStreak = () => {
            fixture.releaseStreak = null;
            resolve();
          };
          options.signal?.addEventListener('abort', () => {
            fixture.releaseStreak = null;
            resolve();
          }, { once: true });
        });
      }
      const mode = localStorage.getItem('streak-lumi-mode') || 'extended';
      if (mode === '404') return json({ detail: 'Not found' }, 404);
      const todayIdx = (new Date().getDay() + 6) % 7;
      const weekDays = Array.from({ length: 7 }, (_, i) => i <= todayIdx && i >= Math.max(0, todayIdx - 2));
      return json({
        previous_streak: mode === 'extended' ? 2 : 3,
        current_streak: 3,
        extended_today: mode === 'extended',
        week_days: weekDays,
        today_index: todayIdx,
      });
    }
    if (path === '/api/entries/pixel-art/memories') {
      return json({ as_of: todayStr, days: [] });
    }
    if (path.startsWith('/api/weekly-reflections/')) {
      const start = path.split('/').at(-1);
      return json({
        period_start: start,
        period_end: start,
        entry_count: 1,
        summary: 'A calm week.',
        questions: ['What stayed with you?'],
        source_dates: [start],
        updated_at: `${start}T08:00:00Z`,
      });
    }
    if (path === '/api/reflection-chats') {
      return json({ chats: [], next_cursor: null });
    }
    return json({ detail: 'Not mocked' }, 404);
  };

  class Socket extends EventTarget {
    constructor(url) {
      super();
      if (!url.includes('/api/transcriptions/live')) return new NativeSocket(url);
      this.readyState = 1;
      this.bufferedAmount = 0;
      nativeSetTimeout(
        () =>
          this.emit({
            type: 'ready',
            session_id: 'scenic-take',
            accepted_mime_types: ['audio/webm;codecs=opus'],
          }),
        0,
      );
    }
    emit(value) {
      if (this.readyState === 1) {
        this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(value) }));
      }
    }
    send(value) {
      if (typeof value !== 'string') return;
      const event = JSON.parse(value);
      if (event.type === 'start') {
        this.emit({ type: 'started', session_id: 'scenic-take' });
      }
      if (event.type === 'finish') {
        this.emit({
          type: 'segment',
          session_id: 'scenic-take',
          segment_id: 'seg-1',
          order: 0,
          revision: 1,
          is_final: true,
          text: 'Listening by the water.',
        });
        this.emit({
          type: 'complete',
          session_id: 'scenic-take',
          final_count: 1,
          outcome: 'transcribed',
        });
      }
    }
    close() {
      this.readyState = 3;
    }
  }
  window.WebSocket = Socket;
}

const screenshotDir = resolve(tmpdir(), 'aurajournal-streak-lumi-checks');
const binary =
  process.env.BROWSER_BIN ||
  ['/usr/bin/brave-browser', '/usr/bin/chromium', '/usr/bin/google-chrome', '/opt/brave.com/brave/brave'].find(
    existsSync,
  );

test(
  'Duolingo streak celebration, immediate post-save trigger, Today replay, and Lumi interactions work in browser',
  { skip: !binary && 'Set BROWSER_BIN', timeout: 180000 },
  async (context) => {
    await mkdir(screenshotDir, { recursive: true });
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
    // Enable motion so animations, transitions, and immediate timing are exercised
    await browser.call('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
    });

    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    await browser.call('Page.addScriptToEvaluateOnNewDocument', {
      source: `(${installFixture.toString()})()`,
    });

    const errors = [];
    browser.on('Runtime.exceptionThrown', (event) => {
      errors.push(event.exceptionDetails.exception?.description || event.exceptionDetails.text);
    });
    browser.on('Page.javascriptDialogOpening', () => {
      browser.call('Page.handleJavaScriptDialog', { accept: true });
    });

    const { evaluate, waitFor: wait } = browser;
    const navigate = async (path, ready) => {
      await browser.call('Page.navigate', { url: origin + path });
      await wait(`document.querySelector(${JSON.stringify(ready)})`);
    };
    const click = async (selector) => {
      await wait(`document.querySelector(${JSON.stringify(selector)})`);
      await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    };
    const fill = async (selector, value) => {
      await evaluate(
        `document.querySelector(${JSON.stringify(selector)}).focus();document.querySelector(${JSON.stringify(selector)}).select()`,
      );
      await browser.call('Input.insertText', { text: value });
    };

    await context.test('Lumi tutorial follows both creation paths and responds to filters and week changes', async () => {
      const tour = '.lumi-tutorial';
      const next = tour + ' .lumi-btn-primary';
      const start = async () => {
        await click('.lumi-mascot-btn');
        await click('.lumi-start-tour');
        await wait("document.querySelector('.home-start[data-lumi-highlight]')");
      };
      await navigate('/', '.lumi-mascot-btn');
      await start();
      await click('.home-start a[href="/journal/new"]');
      await wait("document.querySelector('#journal-content[data-lumi-highlight]')");
      await fill('#journal-content', 'An afternoon walk');
      await wait("document.querySelector('.journal-editor-actions [data-lumi-highlight]')");
      await evaluate("document.querySelector('#journal-content').select()");
      await browser.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Backspace', windowsVirtualKeyCode: 8 });
      await wait("document.querySelector('#journal-content[data-lumi-highlight]')");
      await click(next);
      await wait("document.querySelector('.history-filter-panel summary[data-lumi-highlight]')");
      await click('.history-filter-panel summary');
      await wait("document.querySelector('.history-categories[data-lumi-highlight]')");
      await click(next);
      await wait("document.querySelector('.week-picker[data-lumi-highlight]')");
      await click('[aria-label="Previous week"]');
      await wait("document.querySelector('.lumi-tutorial h2').textContent.includes('turned back')");
      await click(next);
      await wait("!document.querySelector('.lumi-tutorial, [data-lumi-highlight]')");
      await browser.call('Emulation.setDeviceMetricsOverride', {
        width: 390, height: 844, deviceScaleFactor: 1, mobile: true,
      });
      try {
        await start();
        await wait(`(() => {
          const link = document.querySelector('.home-start a[href="/record"]');
          const r = link.getBoundingClientRect();
          return link.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        })()`);
        await click('.home-start a[href="/record"]');
        await wait("document.querySelector('.record-trigger[data-lumi-highlight]')");
        await wait(`(() => {
          const card = document.querySelector('.lumi-tutorial').getBoundingClientRect();
          const mic = document.querySelector('.record-trigger').getBoundingClientRect();
          return card.left >= 0 && card.right <= innerWidth && card.bottom <= innerHeight &&
            mic.top >= 0 && mic.bottom <= innerHeight && (card.bottom < mic.top || card.top > mic.bottom);
        })()`);
        await evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))");
        await wait("!document.querySelector('.lumi-tutorial, [data-lumi-highlight]')");
        assert.equal(await evaluate('__streakLumi.postedEntries.length'), 0);
      } finally {
        await browser.call('Emulation.setDeviceMetricsOverride', {
          width: 1440, height: 960, deviceScaleFactor: 1, mobile: false,
        });
      }
    });

    await context.test('landing page shows the streak and changes milestones on selection', async () => {
      await navigate('/welcome', '#journey .aj-tier-btn');
      const before = await evaluate("document.querySelector('.aj-milestones-title').textContent");
      await click('#journey .aj-tier-btn[aria-pressed="false"]');
      await wait(`document.querySelector('.aj-milestones-title').textContent !== ${JSON.stringify(before)}`);
      assert.ok(await evaluate("Boolean(document.querySelector('#journey .aj-lp-streak-preview svg.aj-flame-svg'))"));
    });

    await context.test('Today-page streak replay opens Duolingo flame without Lumi and handles blocked AudioContext', async () => {
      await navigate('/', '.home-streak-trigger');
      const callsBefore = await evaluate('__streakLumi.audioCalls.length');
      await click('.home-streak-trigger');
      await wait("document.querySelector('.aj-streak-overlay')");

      const state = await evaluate(`(() => {
        const overlay = document.querySelector('.aj-streak-overlay');
        const lumiNodes = overlay.querySelectorAll('.aj-lumi-svg, .aj-lumi-wrap, .lumi-companion, [src*="lumi"]');
        return {
          hasFlame: Boolean(overlay.querySelector('[data-streak-flame="true"]')),
          hasTier: Boolean(overlay.dataset.streakTier),
          hasWeekBox: Boolean(overlay.querySelector('.aj-week-box')),
          numberVisible: overlay.querySelector('.aj-streak-num-wrap')?.classList.contains('is-visible'),
          lumiCount: lumiNodes.length,
          audioCalls: __streakLumi.audioCalls.length,
          lastAudio: __streakLumi.audioCalls.at(-1),
        };
      })()`);

      assert.equal(state.hasFlame, true);
      assert.equal(state.hasTier, true);
      assert.equal(state.hasWeekBox, true);
      assert.equal(state.numberVisible, true, 'Streak number should appear immediately without 580ms delay');
      assert.equal(state.lumiCount, 0, 'Streak celebration modal must contain zero Lumi elements');
      assert.ok(state.audioCalls > callsBefore, 'Streak audio should trigger alongside modal');
      assert.equal(state.lastAudio.resumed, true);
      assert.ok(state.lastAudio.oscillators >= 4);

      await browser.screenshot(resolve(screenshotDir, 'streak-modal.png'));
      await click('.aj-streak-btn');
      await wait("!document.querySelector('.aj-streak-overlay')");

      // Replay a second time on Today page
      await click('.home-streak-trigger');
      await wait("document.querySelector('.aj-streak-overlay')");
      assert.ok((await evaluate('__streakLumi.audioCalls.length')) > state.audioCalls);
      await click('.aj-streak-btn');
      await wait("!document.querySelector('.aj-streak-overlay')");
    });

    await context.test('First entry of day triggers streak immediately on post-save; second save and 404 do not', async () => {
      const saveJournal = async (mode, text) => {
        await evaluate(`localStorage.setItem('streak-lumi-mode', ${JSON.stringify(mode)})`);
        await navigate('/journal/new', '#journal-content');
        await fill('#journal-content', text);
        await click('.journal-editor button[type=submit]');
        await wait("document.querySelector('.journal-editor-review')");
        await evaluate(`window.__saveStartTime = performance.now()`);
        await click('.journal-editor button[type=submit]');
        await wait("document.querySelector('.entry-paper')");
      };

      // First entry of the day (extended_today: true)
      await saveJournal('extended', 'First entry today should celebrate immediately.');
      await wait("document.querySelector('.aj-streak-overlay')");
      const timing = await evaluate(`(() => ({
        elapsedAfterSubmitMs: performance.now() - window.__saveStartTime,
        hasFlame: Boolean(document.querySelector('.aj-streak-overlay [data-streak-flame="true"]')),
        numberVisible: document.querySelector('.aj-streak-num-wrap')?.classList.contains('is-visible'),
        postedKeys: Object.keys(__streakLumi.postedEntries.at(-1) || {}),
      }))()`);

      assert.equal(timing.hasFlame, true);
      assert.equal(timing.numberVisible, true);
      assert.equal(timing.postedKeys.includes('streak_event'), false, 'POST /api/entries must remain strict EntryResponse');
      assert.ok(timing.elapsedAfterSubmitMs < 600, `Expected immediate celebration, took ${timing.elapsedAfterSubmitMs}ms`);
      await click('.aj-streak-btn');
      await wait("!document.querySelector('.aj-streak-overlay')");

      // Second entry same day (extended_today: false)
      await saveJournal('same-day', 'Second entry today must not auto-trigger.');
      await new Promise((r) => setTimeout(r, 260));
      assert.equal(await evaluate("Boolean(document.querySelector('.aj-streak-overlay'))"), false);

      // Missing/404 streak-event must not auto-trigger or throw
      await saveJournal('404', 'Fallback entry when streak-event returns 404.');
      await new Promise((r) => setTimeout(r, 260));
      assert.equal(await evaluate("Boolean(document.querySelector('.aj-streak-overlay'))"), false);
      await evaluate("localStorage.setItem('streak-lumi-mode', 'extended')");
    });

    await context.test('Duplicate Save or Discard during pending post-save streak-event cannot double-POST or discard', async () => {
      await evaluate("localStorage.setItem('streak-lumi-mode', 'extended')");
      await navigate('/journal/new', '#journal-content');
      await fill('#journal-content', 'Pending streak-event should lock duplicate save and discard.');
      await click('.journal-editor button[type=submit]');
      await wait("document.querySelector('.journal-editor-review')");

      const beforePosts = await evaluate('__streakLumi.postedEntries.length');
      await evaluate('__streakLumi.holdStreak = true');
      await click('.journal-editor button[type=submit]');
      await wait('Boolean(__streakLumi.releaseStreak)');

      const pendingState = await evaluate(`(() => {
        const form = document.querySelector('.journal-editor');
        const submitBtn = form.querySelector('button[type="submit"]');
        const discardBtn = document.querySelector('.journal-editor-actions button[type="button"]');
        form.requestSubmit();
        submitBtn.click();
        discardBtn.click();
        return {
          pathname: location.pathname,
          submitDisabled: submitBtn.disabled,
          discardDisabled: discardBtn.disabled,
          posts: __streakLumi.postedEntries.length,
        };
      })()`);

      assert.equal(pendingState.pathname, '/journal/new');
      assert.equal(pendingState.submitDisabled, true);
      assert.equal(pendingState.discardDisabled, true);
      assert.equal(pendingState.posts, beforePosts + 1, 'Duplicate save must not trigger a second POST /api/entries');

      await evaluate('__streakLumi.holdStreak = false; __streakLumi.releaseStreak?.()');
      await wait("document.querySelector('.entry-paper')");
      await wait("document.querySelector('.aj-streak-overlay')");
      assert.equal(await evaluate('__streakLumi.postedEntries.length'), beforePosts + 1);
      await click('.aj-streak-btn');
      await wait("!document.querySelector('.aj-streak-overlay')");
    });

    await context.test('Page-flipping stays inactive across tab and wheel navigation; normal pages show cute Lumi reactions', async () => {
      await navigate('/', '.lumi-companion .lumi-mascot-btn');

      // Install MutationObserver to verify lumi-state--flipping never activates
      await evaluate(`(() => {
        window.__flipEvents = [];
        const root = document.querySelector('.lumi-companion');
        const observer = new MutationObserver(() => {
          if (root.className.includes('lumi-state--flipping')
              || String(root.dataset.lumiState || '').startsWith('flipping')
              || document.querySelector('.lumi-effort-flip-svg')) {
            window.__flipEvents.push(root.className + ':' + root.dataset.lumiState);
          }
        });
        observer.observe(root, { attributes: true, childList: true, subtree: true });
      })()`);

      // Tab navigation across Today -> History -> Reflect -> wheel back to History
      await click('.book-tabs a[href="/history"]');
      await wait("document.querySelector('.history-page')");
      await click('.book-tabs a[href="/reflection"]');
      await wait("document.querySelector('.reflection-page')");

      // Wheel turn back to /history
      await evaluate(`(() => {
        const target = document.querySelector('.book-left .book-run');
        const rect = target.getBoundingClientRect();
        target.dispatchEvent(new WheelEvent('wheel', {
          bubbles: true, cancelable: true, deltaY: -80, deltaMode: 0,
          clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2,
        }));
      })()`);
      await wait("location.pathname === '/history'");
      await new Promise((r) => setTimeout(r, 200));

      assert.deepEqual(await evaluate('window.__flipEvents'), [], 'Lumi page-flipping must stay inactive');

      // Test cute Lumi hover & click reactions on History and Today
      for (const route of ['/history', '/']) {
        await navigate(route, '.lumi-companion .lumi-mascot-btn');
        const btnBox = await evaluate(`(() => {
          const r = document.querySelector('.lumi-mascot-btn').getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        })()`);

        await browser.call('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x: btnBox.x,
          y: btnBox.y,
        });
        await wait("Boolean(document.querySelector('.lumi-companion .lumi-hover-whisper'))");
        const hoverState = await evaluate(`(() => {
          const root = document.querySelector('.lumi-companion');
          const whisper = root.querySelector('.lumi-hover-whisper, [data-lumi-whisper]');
          return {
            hasDialogOnHover: Boolean(root.querySelector('[role="dialog"]')),
            whisperText: whisper?.textContent?.trim() || '',
          };
        })()`);
        assert.equal(hoverState.hasDialogOnHover, false, 'Hover must not open blocking dialog');
        assert.ok(hoverState.whisperText.length > 0, `Expected hover whisper on ${route}`);

        await click('.lumi-mascot-btn');
        await wait("document.querySelector('.lumi-paper-card[role=\"dialog\"]')");
        const clickState = await evaluate(`(() => {
          const root = document.querySelector('.lumi-companion');
          return {
            cardOpen: Boolean(root.querySelector('.lumi-paper-card[role="dialog"]')),
            interactions: Number(root.dataset.lumiInteractions || 0),
            reaction: root.dataset.lumiReaction || '',
            hasBurst: Boolean(root.querySelector('.lumi-reaction-burst, [data-lumi-burst]')),
            interactBtns: root.querySelectorAll('.lumi-interact-btn').length,
          };
        })()`);
        assert.equal(clickState.cardOpen, true);
        assert.ok(clickState.interactions >= 1);
        assert.notEqual(clickState.reaction, 'idle');
        assert.equal(clickState.hasBurst, true);
        assert.ok(clickState.interactBtns >= 1);

        if (route === '/') {
          await browser.screenshot(resolve(screenshotDir, 'lumi-today-interactive.png'));
        }
        await click('.lumi-icon-close');
      }
    });

    await context.test('Sleeping Lumi cap geometry sits cleanly atop head inside pillow bounds and wakes on click', async () => {
      await evaluate("localStorage.setItem('streak-lumi-fast-sleep', '1')");
      try {
        await navigate('/', '.lumi-companion');
        await wait("document.querySelector('.lumi-companion')?.dataset.sleepPhase === 'sleeping'");
        await wait("document.querySelector('.lumi-blanket-sleep-svg .lumi-blanket-cap')");

        const boxes = await evaluate(`(() => {
          const svg = document.querySelector('.lumi-blanket-sleep-svg');
          const box = (selector) => {
            const b = svg.querySelector(selector).getBBox();
            return { x: b.x, y: b.y, width: b.width, height: b.height };
          };
          return {
            pillow: box('.lumi-blanket-pillow'),
            head: box('.lumi-blanket-head'),
            cap: box('.lumi-blanket-cap'),
          };
        })()`);

        assert.ok(
          boxes.cap.x >= boxes.pillow.x - 4,
          `Leaf cap (${boxes.cap.x}) must sit inside/over pillow (${boxes.pillow.x}), not off left edge`,
        );
        assert.ok(
          boxes.cap.y < boxes.head.y + boxes.head.height * 0.5,
          `Leaf cap y (${boxes.cap.y}) must sit atop head (${boxes.head.y})`,
        );
        await browser.screenshot(resolve(screenshotDir, 'lumi-sleep.png'));

        // Clicking sleeping Lumi wakes it with a wake reaction
        await click('.lumi-mascot-btn--sleeping');
        await wait("document.querySelector('.lumi-companion')?.dataset.sleepPhase === 'awake'");
        assert.equal(
          await evaluate("document.querySelector('.lumi-companion')?.dataset.lumiReaction"),
          'wake',
        );
      } finally {
        await evaluate("localStorage.removeItem('streak-lumi-fast-sleep')");
      }
    });

    await context.test('Scenic recording shows distinct idle vs recording Lumi states across all 3 themes', async () => {
      for (const themeId of ['fishing', 'rainy-forest', 'campfire']) {
        await navigate(`/record/scenic?theme=${themeId}`, '.scenic-record');
        await wait(`document.querySelector('[data-scenic-part="lumi"]')`);

        const idleState = await evaluate(`(() => {
          const lumi = document.querySelector('[data-scenic-part="lumi"]');
          return {
            mode: lumi.dataset.lumiMode,
            isIdleClass: lumi.classList.contains('is-idle'),
            hasWaves: Boolean(document.querySelector('[data-scenic-part="listening-waves"]')),
          };
        })()`);
        assert.equal(idleState.mode, 'idle', `Expected idle mode on ${themeId}`);
        assert.equal(idleState.isIdleClass, true);
        assert.equal(idleState.hasWaves, false);

        const ambientMotion = {
          fishing: ['scenicCrossing', 'scenicSwim'],
          'rainy-forest': ['scenicVapor', 'scenicReflectedLight'],
          campfire: ['scenicWander', 'scenicTentLight'],
        }[themeId];
        const animations = "document.querySelector('.scenic-backdrop').getAnimations({subtree:true})";
        const running = `${JSON.stringify(ambientMotion)}.every(name =>
          ${animations}.some(a => a.animationName === name && a.playState === 'running'))`;
        await wait(running);
        const wind = await evaluate(`(() => {
          const trees = [...document.querySelectorAll('.scenic-forest-sway, use.scenic-foliage-sway')];
          return trees.map(tree => {
            const sway = tree.getAnimations().find(a => a.animationName === 'scenicFoliageSway');
            const { delay, duration } = sway.effect.getTiming();
            const sample = fraction => {
              sway.currentTime = delay + duration * fraction;
              const matrix = tree.getScreenCTM();
              return { x: matrix.e, y: matrix.f, crown: matrix.e - 100 * matrix.c };
            };
            const start = sample(.32), end = sample(.92);
            return { near: tree.matches('use'), fixed: Math.hypot(start.x - end.x, start.y - end.y) < .1,
              travel: Math.abs(start.crown - end.crown) };
          });
        })()`);
        assert.ok(wind.some(t => t.near) && wind.some(t => !t.near), themeId);
        assert.ok(wind.every(t => t.fixed && t.travel > 1), `Tree roots and crowns in ${themeId}`);
        try {
          await browser.call('Emulation.setEmulatedMedia', {
            features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
          });
          await wait(`${animations}.length === 0`);
        } finally {
          await browser.call('Emulation.setEmulatedMedia', {
            features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
          });
        }

        if (themeId === 'fishing') {
          await browser.screenshot(resolve(screenshotDir, 'scenic-fishing-idle.png'));
        }

        await click('.record-trigger');
        await wait("document.querySelector('.scenic-record')?.dataset.recordPhase === 'recording'");

        const recState = await evaluate(`(() => {
          const lumi = document.querySelector('[data-scenic-part="lumi"]');
          return {
            mode: lumi.dataset.lumiMode,
            isRecordingClass: lumi.classList.contains('is-recording'),
            hasListeningFace: Boolean(document.querySelector('[data-scenic-part="lumi-listening-face"]')),
            hasWaves: Boolean(document.querySelector('[data-scenic-part="listening-waves"]')),
          };
        })()`);
        assert.equal(recState.mode, 'recording', `Expected recording mode on ${themeId}`);
        assert.equal(recState.isRecordingClass, true);
        assert.equal(recState.hasListeningFace, true);
        assert.equal(recState.hasWaves, true);
        await wait(running);

        if (themeId === 'fishing') {
          await browser.screenshot(resolve(screenshotDir, 'scenic-fishing-recording.png'));
        }

        // Stop recording and clear review before next theme
        await click('.record-trigger');
        await wait("document.querySelector('.scenic-review-sheet')");
        await evaluate("Object.keys(sessionStorage).filter(k => k.startsWith('aurajournal:journal-draft:')).forEach(k => sessionStorage.removeItem(k))");
      }
    });

    assert.deepEqual(errors, [], `Unexpected browser runtime exceptions: ${errors.join('; ')}`);
    assert.deepEqual(
      await evaluate('__streakLumi.unhandledRejections'),
      [],
      'Unexpected unhandled promise rejections in browser',
    );
  },
);
