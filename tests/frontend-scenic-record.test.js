import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DEFAULT_SCENIC_THEME_ID,
  SCENIC_THEMES,
  getScenicTheme,
  suggestScenicTheme,
} from '../src/frontend/src/features/scenic-record/scenicThemes.js';
import { createScenicAudioController } from '../src/frontend/src/features/scenic-record/scenicAudio.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCENIC_DIR = path.join(ROOT_DIR, 'src/frontend/src/features/scenic-record');

async function loadScenicBackdrop() {
  const result = await build({
    stdin: {
      contents: 'export { ScenicBackdrop, default } from "./features/scenic-record/ScenicBackdrop.jsx";',
      resolveDir: path.join(ROOT_DIR, 'src/frontend/src'),
      loader: 'jsx',
    },
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    packages: 'external',
    jsx: 'automatic',
  });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(
    createRequire(import.meta.url),
    mod,
    mod.exports,
  );
  return mod.exports;
}

function createFakeAudioContextClass() {
  const createdContexts = [];

  class FakeAudioParam {
    constructor(initial = 0) {
      this.value = initial;
      this.ramps = [];
      this.setValues = [];
      this.canceled = [];
    }

    cancelScheduledValues(time) {
      this.canceled.push(time);
    }

    setValueAtTime(value, time) {
      this.value = value;
      this.setValues.push({ value, time });
    }

    linearRampToValueAtTime(value, endTime) {
      this.value = value;
      this.ramps.push({ value, endTime });
    }
  }

  class FakeAudioNode {
    constructor(kind) {
      this.kind = kind;
      this.connected = [];
      this.disconnected = false;
      this.started = false;
      this.stopped = false;
    }

    connect(dest) {
      this.connected.push(dest);
      return dest;
    }

    disconnect() {
      this.disconnected = true;
    }

    start() {
      this.started = true;
    }

    stop() {
      this.stopped = true;
    }
  }

  class FakeAudioContext {
    constructor() {
      this.sampleRate = 44100;
      this.currentTime = 1.0;
      this.state = 'running';
      this.destination = { kind: 'destination' };
      this.nodes = [];
      this.gains = [];
      this.closed = false;
      this.resumed = false;
      createdContexts.push(this);
    }

    createGain() {
      const node = new FakeAudioNode('gain');
      node.gain = new FakeAudioParam(1);
      this.nodes.push(node);
      this.gains.push(node);
      return node;
    }

    createBiquadFilter() {
      const node = new FakeAudioNode('filter');
      node.type = 'lowpass';
      node.frequency = new FakeAudioParam(350);
      node.Q = new FakeAudioParam(1);
      this.nodes.push(node);
      return node;
    }

    createOscillator() {
      const node = new FakeAudioNode('oscillator');
      node.type = 'sine';
      node.frequency = new FakeAudioParam(440);
      this.nodes.push(node);
      return node;
    }

    createBufferSource() {
      const node = new FakeAudioNode('bufferSource');
      node.buffer = null;
      node.loop = false;
      this.nodes.push(node);
      return node;
    }

    createBuffer(_channels, length, sampleRate) {
      const data = new Float32Array(length);
      return {
        length,
        sampleRate,
        getChannelData: () => data,
      };
    }

    resume() {
      this.resumed = true;
      this.state = 'running';
      return Promise.resolve();
    }

    close() {
      this.closed = true;
      this.state = 'closed';
      return Promise.resolve();
    }
  }

  return { FakeAudioContext, createdContexts };
}

test('SCENIC_THEMES defines fishing, rainy-forest, and campfire with exact metadata', () => {
  assert.equal(DEFAULT_SCENIC_THEME_ID, 'fishing');
  assert.equal(SCENIC_THEMES.length, 3);
  assert.deepEqual(
    SCENIC_THEMES.map((t) => t.id),
    ['fishing', 'rainy-forest', 'campfire'],
  );

  const fishing = getScenicTheme('fishing');
  assert.equal(fishing.name, 'Lakeside Fishing Pier');
  assert.equal(fishing.shortLabel, 'Fishing Pier');
  assert.equal(fishing.musicLabel, 'Sunset Vibes');
  assert.equal(fishing.prompt, 'Want to sit on the wooden pier and fish with me while you record?');

  const rainy = getScenicTheme('rainy-forest');
  assert.equal(rainy.name, 'Rainy Forest Porch');
  assert.equal(rainy.shortLabel, 'Rainy Forest');
  assert.equal(rainy.musicLabel, 'Lofi Study Rainy Night');
  assert.equal(rainy.prompt, 'How about recording on a quiet rainy forest porch with warm tea?');

  const campfire = getScenicTheme('campfire');
  assert.equal(campfire.name, 'Starry Meadow Campfire');
  assert.equal(campfire.shortLabel, 'Starry Campfire');
  assert.equal(campfire.musicLabel, 'Forest Trail');
  assert.equal(campfire.prompt, 'Want to sit under the stars by a warm campfire while you talk?');

  // Unknown/missing IDs safely resolve to the default theme.
  assert.equal(getScenicTheme('nonexistent').id, 'fishing');
  assert.equal(getScenicTheme(undefined).id, 'fishing');

  // suggestScenicTheme rotates deterministically across all 3 scenes.
  assert.equal(suggestScenicTheme().id, 'fishing');
  assert.equal(suggestScenicTheme(0).id, 'fishing');
  assert.equal(suggestScenicTheme(1).id, 'rainy-forest');
  assert.equal(suggestScenicTheme(2).id, 'campfire');
  assert.equal(suggestScenicTheme(3).id, 'fishing');
  assert.equal(suggestScenicTheme(-1).id, 'campfire');
});

test('createScenicAudioController safely starts, switches, ducks, mutes, and disposes in Node without AudioContext', () => {
  const controller = createScenicAudioController();
  const initial = controller.getState();
  assert.equal(initial.supported, false);
  assert.equal(initial.playing, false);
  assert.equal(initial.themeId, 'fishing');

  controller.start('fishing');
  assert.equal(controller.getState().playing, true);
  assert.equal(controller.getState().themeId, 'fishing');

  controller.setVolume(0.5);
  assert.equal(controller.getState().volume, 0.5);
  assert.equal(controller.getState().effectiveGain, 0.5);

  controller.switchTheme('rainy-forest');
  assert.equal(controller.getState().themeId, 'rainy-forest');

  controller.setDucked(true);
  assert.equal(controller.getState().ducked, true);
  assert.ok(Math.abs(controller.getState().effectiveGain - 0.09) < 1e-6);

  controller.setDucked(false);
  assert.equal(controller.getState().ducked, false);
  assert.ok(Math.abs(controller.getState().effectiveGain - 0.5) < 1e-6);

  controller.setMuted(true);
  assert.equal(controller.getState().muted, true);
  assert.equal(controller.getState().effectiveGain, 0);

  controller.setMuted(false);
  controller.switchTheme('campfire');
  assert.equal(controller.getState().themeId, 'campfire');

  controller.stop();
  assert.equal(controller.getState().playing, false);

  controller.dispose();
  assert.equal(controller.getState().disposed, true);
  assert.equal(controller.getState().playing, false);
});

test('createScenicAudioController ramps master gain via linearRampToValueAtTime when ducking and cleans up AudioContext', () => {
  const { FakeAudioContext, createdContexts } = createFakeAudioContextClass();
  const tracks = [];
  class FakeAudio {
    constructor(src) { this.src = src; tracks.push(this); }
    async play() { this.paused = false; }
    pause() { this.paused = true; }
    removeAttribute(name) { delete this[name]; }
    load() {}
  }
  FakeAudioContext.prototype.createMediaElementSource = () => ({ connect() {}, disconnect() {} });
  const controller = createScenicAudioController({ AudioContext: FakeAudioContext, Audio: FakeAudio, volume: 0.5 });

  controller.start('fishing');
  assert.equal(createdContexts.length, 1);
  const ctx = createdContexts[0];
  const masterGain = ctx.gains[0];

  controller.setDucked(true);
  const duckRamp = masterGain.gain.ramps.at(-1);
  assert.ok(duckRamp, 'expected linearRampToValueAtTime on duck');
  assert.ok(Math.abs(duckRamp.value - 0.5 * 0.18) < 1e-6, `expected ~18% ducked gain, got ${duckRamp.value}`);

  controller.setDucked(false);
  const unduckRamp = masterGain.gain.ramps.at(-1);
  assert.ok(Math.abs(unduckRamp.value - 0.5) < 1e-6, `expected restored gain 0.5, got ${unduckRamp.value}`);

  controller.switchTheme('rainy-forest');
  assert.ok(tracks[0].paused);
  assert.match(tracks[1].src, /rainy-night-568166\.mp3$/);
  controller.switchTheme('campfire');
  assert.equal(controller.getState().themeId, 'campfire');
  assert.ok(tracks[1].paused && !tracks[2].paused);
  assert.ok(tracks.every(track => track.loop));

  controller.dispose();
  assert.equal(ctx.closed, true);
  assert.ok(tracks.every(track => track.paused && !track.src));
});

test('ScenicBackdrop SSR renders fishing pier, rod, bobber, Lumi, rainy-forest, and campfire scenes cleanly', async () => {
  const { ScenicBackdrop } = await loadScenicBackdrop();

  const fishingHtml = renderToStaticMarkup(
    React.createElement(ScenicBackdrop, { themeId: 'fishing', isRecording: true, reducedMotion: false }),
  );
  assert.match(fishingHtml, /class="scenic-backdrop scenic-backdrop--fishing is-recording"/);
  assert.match(fishingHtml, /preserveAspectRatio="xMidYMid slice"/);
  assert.match(fishingHtml, /data-scenic-part="wooden-pier"/);
  assert.match(fishingHtml, /data-scenic-part="fishing-rod"/);
  assert.match(fishingHtml, /data-scenic-part="fishing-line"/);
  assert.match(fishingHtml, /data-scenic-part="fishing-bobber"/);
  assert.match(fishingHtml, /data-scenic-part="lumi"/);
  assert.match(fishingHtml, /data-scenic-part="lumi-lantern"/);
  assert.match(fishingHtml, /data-scenic-part="fireflies"/);

  const rainyHtml = renderToStaticMarkup(
    React.createElement(ScenicBackdrop, { themeId: 'rainy-forest', isRecording: false, reducedMotion: true }),
  );
  assert.match(rainyHtml, /class="scenic-backdrop scenic-backdrop--rainy-forest is-reduced-motion"/);
  assert.match(rainyHtml, /data-scenic-part="wooden-porch"/);
  assert.match(rainyHtml, /data-scenic-part="rain-streaks"/);
  assert.match(rainyHtml, /data-scenic-part="leaf-umbrella"/);
  assert.match(rainyHtml, /data-scenic-part="tea-cup"/);
  assert.match(rainyHtml, /data-scenic-part="lumi"/);

  const campfireHtml = renderToStaticMarkup(
    React.createElement(ScenicBackdrop, { themeId: 'campfire', isRecording: false, reducedMotion: false }),
  );
  assert.match(campfireHtml, /class="scenic-backdrop scenic-backdrop--campfire"/);
  assert.match(campfireHtml, /data-scenic-part="crescent-moon"/);
  assert.match(campfireHtml, /data-scenic-part="stars"/);
  assert.match(campfireHtml, /data-scenic-part="campfire"/);
  assert.match(campfireHtml, /data-scenic-part="embers"/);
  assert.match(campfireHtml, /data-scenic-part="mossy-log"/);
  assert.match(campfireHtml, /data-scenic-part="lumi"/);

  // Unknown theme falls back to fishing.
  const fallbackHtml = renderToStaticMarkup(
    React.createElement(ScenicBackdrop, { themeId: 'unknown-scene' }),
  );
  assert.match(fallbackHtml, /scenic-backdrop--fishing/);
});

test('ScenicBackdrop.jsx and ScenicRecordPage.jsx have zero .css imports and scenicRecord.css covers layout and reduced-motion rules', () => {
  const jsxSource = fs.readFileSync(path.join(SCENIC_DIR, 'ScenicBackdrop.jsx'), 'utf8');
  assert.doesNotMatch(jsxSource, /\.css['"]/, 'ScenicBackdrop.jsx must not import .css files');

  const pageSource = fs.readFileSync(
    path.join(ROOT_DIR, 'src/frontend/src/pages/ScenicRecordPage.jsx'),
    'utf8',
  );
  assert.doesNotMatch(pageSource, /\.css['"]/, 'ScenicRecordPage.jsx must not import .css files');

  const cssSource = fs.readFileSync(path.join(SCENIC_DIR, 'scenicRecord.css'), 'utf8');
  assert.match(cssSource, /\.scenic-record\b/);
  assert.match(cssSource, /\.scenic-backdrop\b/);
  assert.match(cssSource, /\.scenic-topbar\b/);
  assert.match(cssSource, /\.scenic-dock\b/);
  assert.match(cssSource, /\.scenic-review-sheet\b/);
  assert.match(cssSource, /prefers-reduced-motion:\s*reduce/);
  assert.match(cssSource, /html\[data-motion="reduced"\]/);
});

test('ScenicBackdrop renders distinct idle vs recording Lumi modes and listening details across all 3 themes', async () => {
  const { ScenicBackdrop } = await loadScenicBackdrop();

  for (const themeId of ['fishing', 'rainy-forest', 'campfire']) {
    const idleHtml = renderToStaticMarkup(
      React.createElement(ScenicBackdrop, { themeId, isRecording: false, reducedMotion: false }),
    );
    assert.match(idleHtml, /data-scenic-part="lumi"/);
    assert.match(idleHtml, /data-lumi-mode="idle"/);
    assert.match(idleHtml, /scenic-lumi[^"]*is-idle/);
    assert.doesNotMatch(idleHtml, /data-lumi-mode="recording"/);
    assert.doesNotMatch(idleHtml, /data-scenic-part="listening-waves"/);

    const recordingHtml = renderToStaticMarkup(
      React.createElement(ScenicBackdrop, { themeId, isRecording: true, reducedMotion: false }),
    );
    assert.match(recordingHtml, /data-scenic-part="lumi"/);
    assert.match(recordingHtml, /data-lumi-mode="recording"/);
    assert.match(recordingHtml, /scenic-lumi[^"]*is-recording/);
    assert.match(recordingHtml, /data-scenic-part="lumi-listening-face"/);
    assert.match(recordingHtml, /data-scenic-part="listening-waves"/);
  }
});

// ── Autoplay, Blocked-Resume & Gesture-Unlock Helpers ────────────────────────

function createControllableAudioContextClass({
  initialState = 'running',
  resumeBehavior = 'resolve',
} = {}) {
  const createdContexts = [];
  let currentBehavior = resumeBehavior;

  class FakeAudioParam {
    constructor(initial = 0) {
      this.value = initial;
      this.ramps = [];
      this.setValues = [];
      this.canceled = [];
    }
    cancelScheduledValues(time) { this.canceled.push(time); }
    setValueAtTime(value, time) { this.value = value; this.setValues.push({ value, time }); }
    linearRampToValueAtTime(value, endTime) { this.value = value; this.ramps.push({ value, endTime }); }
  }

  class FakeAudioNode {
    constructor(kind) {
      this.kind = kind;
      this.connected = [];
      this.disconnected = false;
      this.started = false;
      this.stopped = false;
    }
    connect(dest) { this.connected.push(dest); return dest; }
    disconnect() { this.disconnected = true; }
    start() { this.started = true; }
    stop() { this.stopped = true; }
  }

  class ControllableAudioContext {
    constructor() {
      this.sampleRate = 44100;
      this.currentTime = 1.0;
      this.state = initialState;
      this.destination = { kind: 'destination' };
      this.nodes = [];
      this.gains = [];
      this.closed = false;
      this.resumeCalls = 0;
      this.onstatechange = null;
      createdContexts.push(this);
    }
    createGain() {
      const node = new FakeAudioNode('gain');
      node.gain = new FakeAudioParam(1);
      this.nodes.push(node);
      this.gains.push(node);
      return node;
    }
    createBiquadFilter() {
      const node = new FakeAudioNode('filter');
      node.type = 'lowpass';
      node.frequency = new FakeAudioParam(350);
      node.Q = new FakeAudioParam(1);
      this.nodes.push(node);
      return node;
    }
    createOscillator() {
      const node = new FakeAudioNode('oscillator');
      node.type = 'sine';
      node.frequency = new FakeAudioParam(440);
      this.nodes.push(node);
      return node;
    }
    createBufferSource() {
      const node = new FakeAudioNode('bufferSource');
      node.buffer = null;
      node.loop = false;
      this.nodes.push(node);
      return node;
    }
    createBuffer(_channels, length, sampleRate) {
      const data = new Float32Array(length);
      return { length, sampleRate, getChannelData: () => data };
    }
    resume() {
      this.resumeCalls += 1;
      if (currentBehavior === 'reject') {
        return Promise.reject(Object.assign(new Error('Autoplay blocked'), { name: 'NotAllowedError' }));
      }
      if (currentBehavior === 'stay-suspended') {
        return Promise.resolve();
      }
      this.state = 'running';
      this.onstatechange?.();
      return Promise.resolve();
    }
    close() {
      this.closed = true;
      this.state = 'closed';
      return Promise.resolve();
    }
  }

  return {
    AudioContext: ControllableAudioContext,
    createdContexts,
    setResumeBehavior(next) { currentBehavior = next; },
  };
}

function createWindowStub({ mobile = false } = {}) {
  const captureListeners = new Map();
  const bubbleListeners = new Map();
  const mediaListeners = new Set();
  const confirmed = [];

  const stub = {
    location: { origin: 'http://localhost:5173', href: 'http://localhost:5173/record/scenic' },
    confirm(message) {
      confirmed.push(message);
      return true;
    },
    matchMedia(query) {
      const matches = query.includes('900px') ? mobile : false;
      return {
        matches,
        media: query,
        addEventListener(_type, fn) { mediaListeners.add(fn); },
        removeEventListener(_type, fn) { mediaListeners.delete(fn); },
        addListener(fn) { mediaListeners.add(fn); },
        removeListener(fn) { mediaListeners.delete(fn); },
      };
    },
    addEventListener(type, fn, options) {
      const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
      const map = capture ? captureListeners : bubbleListeners;
      if (!map.has(type)) map.set(type, new Set());
      map.get(type).add(fn);
    },
    removeEventListener(type, fn, options) {
      const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
      const map = capture ? captureListeners : bubbleListeners;
      map.get(type)?.delete(fn);
    },
    dispatchEvent(event) {
      for (const fn of [...(captureListeners.get(event.type) || [])]) {
        fn(event);
      }
      for (const fn of [...(bubbleListeners.get(event.type) || [])]) {
        fn(event);
      }
      return true;
    },
    _captureListeners: captureListeners,
    _bubbleListeners: bubbleListeners,
    _mediaListeners: mediaListeners,
    _confirmed: confirmed,
  };
  return stub;
}

function createVDomNode(element, parent = null) {
  if (element == null || typeof element === 'boolean') return null;
  if (typeof element === 'string' || typeof element === 'number') {
    return { kind: 'text', text: String(element), parent };
  }
  const props = element.props || {};
  const node = {
    kind: 'element',
    type: element.type,
    props,
    parent,
    children: [],
    matches(selector) {
      const classList = String(this.props.className || '').split(/\s+/).filter(Boolean);
      const parts = selector.split(',').map((s) => s.trim()).filter(Boolean);
      return parts.some((part) => {
        if (part.startsWith('.')) return classList.includes(part.slice(1));
        return this.type === part;
      });
    },
    closest(selector) {
      let cur = this;
      while (cur) {
        if (cur.kind === 'element' && cur.matches(selector)) return cur;
        cur = cur.parent;
      }
      return null;
    },
  };
  const rawChildren = Array.isArray(props.children) ? props.children.flat(Infinity) : [props.children];
  for (const child of rawChildren) {
    if (Array.isArray(child)) {
      for (const nested of child.flat(Infinity)) {
        const built = createVDomNode(nested, node);
        if (built) node.children.push(built);
      }
    } else {
      const built = createVDomNode(child, node);
      if (built) node.children.push(built);
    }
  }
  return node;
}

function expandVDom(element, renderComponent) {
  if (element == null || typeof element === 'boolean') return null;
  if (typeof element === 'string' || typeof element === 'number') return element;
  if (Array.isArray(element)) return element.flat(Infinity).map((c) => expandVDom(c, renderComponent));
  if (typeof element.type === 'function') {
    return expandVDom(element.type(element.props || {}), renderComponent);
  }
  if (typeof element.type === 'symbol') {
    return expandVDom(element.props?.children, renderComponent);
  }
  const props = { ...(element.props || {}) };
  if (props.children !== undefined) {
    props.children = expandVDom(props.children, renderComponent);
  }
  return { ...element, props };
}

function findNodes(root, predicate, out = []) {
  if (!root) return out;
  if (root.kind === 'element' && predicate(root)) out.push(root);
  if (root.children) {
    for (const child of root.children) findNodes(child, predicate, out);
  }
  return out;
}

function textOf(node) {
  if (!node) return '';
  if (node.kind === 'text') return node.text;
  return (node.children || []).map(textOf).join('');
}

async function mountScenicRecordPageFixture({
  initialState = 'running',
  resumeBehavior = 'resolve',
  initialTheme = 'fishing',
} = {}) {
  const audioStub = createControllableAudioContextClass({ initialState, resumeBehavior });
  const winStub = createWindowStub({ mobile: false });

  const prevWindow = globalThis.window;
  const prevAudio = globalThis.AudioContext;
  const prevWebkitAudio = globalThis.webkitAudioContext;
  globalThis.window = winStub;
  globalThis.AudioContext = audioStub.AudioContext;
  globalThis.webkitAudioContext = audioStub.AudioContext;

  let searchString = initialTheme ? `theme=${initialTheme}` : '';
  let flowPhase = 'ready';
  let captureStatus = 'ready';
  const flowListeners = new Set();

  const slots = [];
  let hookCursor = 0;
  let pendingEffects = [];
  let activeCleanups = [];
  let mounted = true;
  let rootTree = null;

  function depsChanged(prev, next) {
    if (!prev || !next) return true;
    if (prev.length !== next.length) return true;
    return next.some((v, i) => !Object.is(v, prev[i]));
  }

  const reactRuntime = {
    Fragment: Symbol.for('react.fragment'),
    createElement: React.createElement,
    useState(initial) {
      const idx = hookCursor++;
      if (!(idx in slots)) {
        slots[idx] = typeof initial === 'function' ? initial() : initial;
      }
      const setState = (updater) => {
        const next = typeof updater === 'function' ? updater(slots[idx]) : updater;
        if (!Object.is(slots[idx], next)) {
          slots[idx] = next;
        }
      };
      return [slots[idx], setState];
    },
    useRef(initial) {
      const idx = hookCursor++;
      if (!(idx in slots)) slots[idx] = { current: initial };
      return slots[idx];
    },
    useEffect(effect, deps) {
      const idx = hookCursor++;
      const prev = slots[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        slots[idx] = { deps, cleanup: prev?.cleanup };
        pendingEffects.push({ idx, effect });
      }
    },
    useLayoutEffect(effect, deps) {
      const idx = hookCursor++;
      const prev = slots[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        slots[idx] = { deps, cleanup: prev?.cleanup };
        pendingEffects.push({ idx, effect });
      }
    },
    useCallback(fn) { return fn; },
    useMemo(fn) { return fn(); },
  };

  const result = await build({
    stdin: {
      contents: 'export { default as ScenicRecordPage } from "./pages/ScenicRecordPage.jsx";',
      resolveDir: path.join(ROOT_DIR, 'src/frontend/src'),
      loader: 'jsx',
    },
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    packages: 'external',
    jsx: 'automatic',
    define: { 'import.meta.env': '{}' },
    plugins: [
      {
        name: 'scenic-page-test-stubs',
        setup(builder) {
          builder.onResolve({ filter: /^react-router-dom$/ }, () => ({ path: 'stub-router', namespace: 'stub' }));
          builder.onLoad({ filter: /^stub-router$/, namespace: 'stub' }, () => ({
            contents: `
              import React from 'react';
              export function Link({ to, children, ...rest }) {
                return React.createElement('a', { href: typeof to === 'string' ? to : '/', ...rest }, children);
              }
              export function useLocation() {
                return { pathname: '/record/scenic', search: globalThis.__scenicTestRouter.getSearch(), state: null };
              }
              export function useSearchParams() {
                const params = new URLSearchParams(globalThis.__scenicTestRouter.getSearch());
                return [params, (next) => globalThis.__scenicTestRouter.setSearch(next.toString())];
              }
              export function useOutletContext() {
                return null;
              }
            `,
            loader: 'jsx',
            resolveDir: path.join(ROOT_DIR, 'src/frontend/src'),
          }));
          builder.onLoad({ filter: /[\\/]auth[\\/]Auth\.jsx$/ }, () => ({
            contents: 'export function useAuth() { return { user: { id: "user-scenic-1" } }; }',
            loader: 'js',
          }));
          builder.onLoad({ filter: /[\\/]features[\\/]settings[\\/]usePreferences\.js$/ }, () => ({
            contents: 'export function usePreferences() { return [{ motion: "normal" }]; }',
            loader: 'js',
          }));
          builder.onLoad({ filter: /[\\/]features[\\/]journal[\\/]useJournalNavigationGuard\.js$/ }, () => ({
            contents: 'export function useJournalNavigationGuard() {}',
            loader: 'js',
          }));
          builder.onLoad({ filter: /[\\/]features[\\/]record[\\/]useRecordFlow\.js$/ }, () => ({
            contents: 'export function useRecordFlow() { return globalThis.__scenicTestFlow.getModel(); }',
            loader: 'js',
          }));
          builder.onLoad({ filter: /[\\/]features[\\/]record[\\/]RecordedJournalReview\.jsx$/ }, () => ({
            contents: 'export default function RecordedJournalReview() { return null; }',
            loader: 'js',
          }));
          builder.onLoad({ filter: /[\\/]features[\\/]record[\\/]RecordingDraftRecovery\.jsx$/ }, () => ({
            contents: 'export default function RecordingDraftRecovery() { return null; }',
            loader: 'js',
          }));
          builder.onLoad({ filter: /[\\/]features[\\/]record[\\/]TranscriptView\.jsx$/ }, () => ({
            contents: 'export default function TranscriptView() { return null; }',
            loader: 'js',
          }));
        },
      },
    ],
  });

  globalThis.__scenicTestRouter = {
    getSearch: () => searchString,
    setSearch: (s) => { searchString = s; },
  };
  globalThis.__scenicTestFlow = {
    getModel: () => ({
      phase: flowPhase,
      capture: { status: captureStatus, blob: null },
      error: '',
      warning: '',
      elapsedSeconds: 0,
      hasUnsavedWork: flowPhase !== 'ready',
      takeId: null,
      draftClaimed: false,
      reviewPending: false,
      capabilities: { transcriptionAvailable: true, uploadAvailable: true },
      transcript: { finalized: [], interim: null },
      flow: {
        start() {
          flowPhase = 'connecting';
          captureStatus = 'requesting_permission';
          flowListeners.forEach((fn) => fn());
        },
        stop() {
          flowPhase = 'ready';
          captureStatus = 'ready';
        },
        reset() {
          flowPhase = 'ready';
          captureStatus = 'ready';
        },
        cancelUpload() {},
      },
    }),
  };

  const mod = { exports: {} };
  const nodeRequire = createRequire(import.meta.url);
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(
    (id) => {
      if (id === 'react') return reactRuntime;
      if (id === 'react/jsx-runtime') {
        return {
          Fragment: reactRuntime.Fragment,
          jsx: (type, props, key) => React.createElement(type, key !== undefined ? { ...props, key } : props),
          jsxs: (type, props, key) => React.createElement(type, key !== undefined ? { ...props, key } : props),
        };
      }
      return nodeRequire(id);
    },
    mod,
    mod.exports,
  );

  const { ScenicRecordPage } = mod.exports;

  function renderAndFlushEffects() {
    if (!mounted) return rootTree;
    for (let pass = 0; pass < 4; pass += 1) {
      hookCursor = 0;
      pendingEffects = [];
      const expanded = expandVDom(React.createElement(ScenicRecordPage, {}));
      rootTree = createVDomNode(expanded);
      if (pendingEffects.length === 0) break;
      const toRun = pendingEffects;
      pendingEffects = [];
      for (const { idx, effect } of toRun) {
        if (typeof slots[idx]?.cleanup === 'function') {
          slots[idx].cleanup();
        }
        const cleanup = effect();
        slots[idx].cleanup = typeof cleanup === 'function' ? cleanup : undefined;
      }
    }
    return rootTree;
  }

  async function flushMicrotasks() {
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
    renderAndFlushEffects();
  }

  function query(selector) {
    return findNodes(rootTree, (n) => n.matches(selector))[0] || null;
  }

  function queryAll(selector) {
    return findNodes(rootTree, (n) => n.matches(selector));
  }

  async function dispatchGestureOn(node, type = 'pointerdown') {
    const event = {
      type,
      target: node || { closest: () => null },
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
    };
    winStub.dispatchEvent(event);
    await flushMicrotasks();
    return event;
  }

  async function clickElement(node) {
    assert.ok(node, 'Expected target element to exist for click');
    await dispatchGestureOn(node, 'pointerdown');
    const clickEvent = {
      type: 'click',
      target: node,
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
    };
    winStub.dispatchEvent(clickEvent);
    if (!clickEvent.defaultPrevented) {
      node.props.onClick?.(clickEvent);
    }
    await flushMicrotasks();
  }

  async function clickWithoutPointerDown(node) {
    assert.ok(node, 'Expected target element to exist for click');
    const clickEvent = {
      type: 'click',
      target: node,
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
    };
    winStub.dispatchEvent(clickEvent);
    if (!clickEvent.defaultPrevented) {
      node.props.onClick?.(clickEvent);
    }
    await flushMicrotasks();
  }

  renderAndFlushEffects();
  await flushMicrotasks();

  return {
    audioStub,
    winStub,
    get tree() { return rootTree; },
    query,
    queryAll,
    textOf,
    dispatchGestureOn,
    clickElement,
    clickWithoutPointerDown,
    flushMicrotasks,
    setPhase(nextPhase) {
      flowPhase = nextPhase;
      renderAndFlushEffects();
    },
    unmount() {
      mounted = false;
      for (const slot of slots) {
        if (slot && typeof slot.cleanup === 'function') slot.cleanup();
      }
      activeCleanups.forEach((fn) => fn?.());
      delete globalThis.__scenicTestRouter;
      delete globalThis.__scenicTestFlow;
      globalThis.window = prevWindow;
      globalThis.AudioContext = prevAudio;
      globalThis.webkitAudioContext = prevWebkitAudio;
    },
  };
}

test('createScenicAudioController handles suspended autoplay block, zero unhandled rejections, unlock, ducking, and dispose cleanup', async (t) => {
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  t.after(() => process.off('unhandledRejection', onUnhandled));

  const stub = createControllableAudioContextClass({
    initialState: 'suspended',
    resumeBehavior: 'reject',
  });
  const stateUpdates = [];
  const controller = createScenicAudioController({
    AudioContext: stub.AudioContext,
    volume: 0.5,
    onStateChange: (s) => stateUpdates.push(s),
  });

  const started = controller.start('fishing');
  assert.equal(stub.createdContexts.length, 1);
  const ctx = stub.createdContexts[0];
  assert.equal(ctx.resumeCalls, 1);
  assert.equal(started.playing, true);

  // Let the rejected resume() promise settle without unhandledRejection.
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
  assert.equal(unhandled.length, 0, 'Blocked AudioContext.resume() must never produce unhandledRejection');
  assert.equal(controller.getState().blocked, true);
  assert.equal(controller.getState().contextState, 'suspended');

  // Now simulate user gesture unlocking AudioContext.
  stub.setResumeBehavior('resolve');
  const unlocked = await controller.unlock();
  assert.equal(ctx.resumeCalls, 2);
  assert.equal(unlocked.playing, true);
  assert.equal(unlocked.blocked, false);
  assert.equal(unlocked.contextState, 'running');
  assert.ok(stateUpdates.some((s) => s.blocked === false && s.contextState === 'running'));

  // Ducking, mute, volume, theme switch while unlocked.
  controller.setDucked(true);
  const duckedRamp = ctx.gains[0].gain.ramps.at(-1);
  assert.ok(Math.abs(duckedRamp.value - 0.5 * 0.18) < 1e-6);
  controller.setMuted(true);
  assert.equal(controller.getState().effectiveGain, 0);
  controller.setMuted(false);
  controller.setDucked(false);
  controller.setVolume(0.7);
  controller.switchTheme('campfire');
  assert.equal(controller.getState().themeId, 'campfire');

  // Dispose must clear ctx.onstatechange and never emit callbacks afterward.
  const countBeforeDispose = stateUpdates.length;
  const savedOnStateChange = ctx.onstatechange;
  controller.dispose();
  assert.equal(ctx.onstatechange, null, 'dispose() must clear ctx.onstatechange = null');
  assert.equal(ctx.closed, true);
  savedOnStateChange?.();
  assert.equal(stateUpdates.length, countBeforeDispose, 'No onStateChange callback allowed after dispose');
});

test('ScenicRecordPage autoplays on mount, unlocks on blocked gesture, guards toggle click, respects Pause, and ducks on .record-trigger', async (t) => {
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  t.after(() => process.off('unhandledRejection', onUnhandled));

  // 1. Unblocked browser: entering /record/scenic starts ambient playback immediately on mount.
  const unblocked = await mountScenicRecordPageFixture({
    initialState: 'running',
    resumeBehavior: 'resolve',
    initialTheme: 'fishing',
  });
  try {
    assert.equal(unblocked.audioStub.createdContexts.length, 1);
    const toggle = unblocked.query('.scenic-music-toggle');
    assert.equal(toggle.props['aria-pressed'], true);
    assert.match(unblocked.textOf(toggle), /^Pause · Sunset Vibes$/);
  } finally {
    unblocked.unmount();
  }

  // 2. Autoplay-blocked browser: zero unhandled rejections, unlocks on pointerdown/keydown.
  const blocked = await mountScenicRecordPageFixture({
    initialState: 'suspended',
    resumeBehavior: 'reject',
    initialTheme: 'rainy-forest',
  });
  try {
    assert.equal(unhandled.length, 0, 'Mount with blocked AudioContext must not emit unhandledRejection');
    assert.equal(blocked.audioStub.createdContexts.length, 1);
    let toggle = blocked.query('.scenic-music-toggle');
    assert.equal(toggle.props['aria-pressed'], false, 'Blocked audio must not falsely display Pause/playing');

    // First user gesture unlocks cleanly.
    blocked.audioStub.setResumeBehavior('resolve');
    await blocked.dispatchGestureOn(null, 'pointerdown');
    toggle = blocked.query('.scenic-music-toggle');
    assert.equal(toggle.props['aria-pressed'], true);
    assert.match(blocked.textOf(toggle), /^Pause · Lofi Study Rainy Night$/);

    // Explicit Pause prevents subsequent pointerdown/keydown gestures from re-unlocking.
    await blocked.clickElement(toggle);
    toggle = blocked.query('.scenic-music-toggle');
    assert.equal(toggle.props['aria-pressed'], false);
    assert.match(blocked.textOf(toggle), /^Play · Lofi Study Rainy Night$/);

    await blocked.dispatchGestureOn(null, 'pointerdown');
    await blocked.dispatchGestureOn(null, 'keydown');
    toggle = blocked.query('.scenic-music-toggle');
    assert.equal(toggle.props['aria-pressed'], false, 'Manual Pause must prevent gestures from re-unlocking');
  } finally {
    blocked.unmount();
  }

  // 3. Clicking .scenic-music-toggle directly when blocked must NOT double-toggle back off.
  const toggleFirst = await mountScenicRecordPageFixture({
    initialState: 'suspended',
    resumeBehavior: 'reject',
    initialTheme: 'fishing',
  });
  try {
    toggleFirst.audioStub.setResumeBehavior('resolve');
    await toggleFirst.clickElement(toggleFirst.query('.scenic-music-toggle'));
    const toggle = toggleFirst.query('.scenic-music-toggle');
    assert.equal(toggle.props['aria-pressed'], true, 'Clicking .scenic-music-toggle when blocked must start cleanly without capture-listener double toggle');
    assert.equal(toggleFirst.audioStub.createdContexts[0].state, 'running');
  } finally {
    toggleFirst.unmount();
  }

  // 4. Clicking .record-trigger as first gesture when blocked unlocks with ducking (DUCK_GAIN_RATIO = 0.18).
  const recordFirst = await mountScenicRecordPageFixture({
    initialState: 'suspended',
    resumeBehavior: 'reject',
    initialTheme: 'campfire',
  });
  try {
    recordFirst.audioStub.setResumeBehavior('resolve');
    const recordBtn = recordFirst.query('.record-trigger');
    await recordFirst.clickWithoutPointerDown(recordBtn);
    const ctx = recordFirst.audioStub.createdContexts[0];
    assert.equal(ctx.state, 'running');
    assert.equal(recordFirst.query('.scenic-music-toggle').props['aria-pressed'], true);
    const lastRamp = ctx.gains[0].gain.ramps.at(-1);
    assert.ok(lastRamp, 'Expected masterGain ramp when unlocking via .record-trigger');
    assert.ok(
      Math.abs(lastRamp.value - 0.45 * 0.18) < 1e-6,
      `Expected ducked gain ${0.45 * 0.18} on first-gesture .record-trigger unlock, got ${lastRamp.value}`,
    );
    assert.ok(recordFirst.query('.scenic-duck-badge'), 'Expected ducking badge to render');

    // Theme switch preserves active playback without throwing.
    const fishingPill = recordFirst.queryAll('.scenic-theme-pill').find((p) => recordFirst.textOf(p) === 'Fishing Pier');
    await recordFirst.clickElement(fishingPill);
    assert.equal(recordFirst.query('.scenic-music-toggle').props['aria-pressed'], true);
  } finally {
    recordFirst.unmount();
    assert.equal(recordFirst.audioStub.createdContexts[0].closed, true);
    assert.equal(recordFirst.audioStub.createdContexts[0].onstatechange, null);
  }
});

// ── Geometry & Non-Overlapping Layout Helpers ────────────────────────────────

function extractBalancedGroup(markup, marker) {
  const idx = markup.indexOf(marker);
  if (idx === -1) return null;
  const start = markup.lastIndexOf('<g', idx);
  const startClose = markup.indexOf('>', start);
  if (start === -1 || startClose === -1) return null;
  let pos = startClose + 1;
  let depth = 1;
  while (pos < markup.length) {
    const nextOpen = markup.indexOf('<g', pos);
    const nextClose = markup.indexOf('</g>', pos);
    if (nextClose === -1) break;
    if (nextOpen !== -1 && nextOpen < nextClose) {
      const nextChar = markup[nextOpen + 2];
      if (nextChar === '>' || /\s/.test(nextChar || '')) {
        const tagEnd = markup.indexOf('>', nextOpen);
        const selfClosing = tagEnd !== -1 && markup[tagEnd - 1] === '/';
        if (!selfClosing) depth += 1;
      }
      pos = nextOpen + 2;
    } else {
      depth -= 1;
      if (depth === 0) return markup.slice(start, nextClose + 4);
      pos = nextClose + 4;
    }
  }
  return null;
}

function parseTransform(attr = '') {
  let tx = 0;
  let ty = 0;
  let sx = 1;
  let sy = 1;
  const tMatch = attr.match(/translate\(\s*([-\d.]+)(?:[\s,]+([-\d.]+))?\s*\)/);
  if (tMatch) {
    tx = Number(tMatch[1]);
    ty = tMatch[2] !== undefined ? Number(tMatch[2]) : 0;
  }
  const sMatch = attr.match(/scale\(\s*([-\d.]+)(?:[\s,]+([-\d.]+))?\s*\)/);
  if (sMatch) {
    sx = Number(sMatch[1]);
    sy = sMatch[2] !== undefined ? Number(sMatch[2]) : sx;
  }
  return { tx, ty, sx, sy };
}

function extractPathBounds(d) {
  const nums = d.match(/-?\d*\.?\d+/g)?.map(Number) || [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+/g) || [];
  let cmd = '';
  let i = 0;
  const addPt = (x, y) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  let cx = 0;
  let cy = 0;
  while (i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i])) {
      cmd = tokens[i++];
      if (cmd === 'Z' || cmd === 'z') continue;
    }
    const readNum = () => Number(tokens[i++]);
    if (cmd === 'M' || cmd === 'L' || cmd === 'T') {
      cx = readNum(); cy = readNum(); addPt(cx, cy);
    } else if (cmd === 'm' || cmd === 'l' || cmd === 't') {
      cx += readNum(); cy += readNum(); addPt(cx, cy);
    } else if (cmd === 'H') {
      cx = readNum(); addPt(cx, cy);
    } else if (cmd === 'h') {
      cx += readNum(); addPt(cx, cy);
    } else if (cmd === 'V') {
      cy = readNum(); addPt(cx, cy);
    } else if (cmd === 'v') {
      cy += readNum(); addPt(cx, cy);
    } else if (cmd === 'C') {
      addPt(readNum(), readNum());
      addPt(readNum(), readNum());
      cx = readNum(); cy = readNum(); addPt(cx, cy);
    } else if (cmd === 'c') {
      addPt(cx + readNum(), cy + readNum());
      addPt(cx + readNum(), cy + readNum());
      cx += readNum(); cy += readNum(); addPt(cx, cy);
    } else if (cmd === 'S' || cmd === 'Q') {
      addPt(readNum(), readNum());
      cx = readNum(); cy = readNum(); addPt(cx, cy);
    } else if (cmd === 's' || cmd === 'q') {
      addPt(cx + readNum(), cy + readNum());
      cx += readNum(); cy += readNum(); addPt(cx, cy);
    } else if (cmd === 'A' || cmd === 'a') {
      const rx = readNum(); const ry = readNum();
      readNum(); readNum(); readNum();
      const nx = cmd === 'A' ? readNum() : cx + readNum();
      const ny = cmd === 'A' ? readNum() : cy + readNum();
      addPt(cx - rx, cy - ry);
      addPt(cx + rx, cy + ry);
      cx = nx; cy = ny;
      addPt(cx, cy);
    } else {
      i += 1;
    }
  }
  if (!Number.isFinite(minX) && nums.length >= 2) {
    return { minX: nums[0], minY: nums[1], maxX: nums[0], maxY: nums[1] };
  }
  return { minX, minY, maxX, maxY };
}

function extractSvgGroupBBox(groupMarkup) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const expand = (x0, y0, x1, y1, stack) => {
    let ax0 = x0; let ay0 = y0; let ax1 = x1; let ay1 = y1;
    for (let k = stack.length - 1; k >= 0; k -= 1) {
      const { tx, ty, sx, sy } = stack[k];
      ax0 = tx + ax0 * sx; ax1 = tx + ax1 * sx;
      ay0 = ty + ay0 * sy; ay1 = ty + ay1 * sy;
    }
    minX = Math.min(minX, ax0, ax1);
    maxX = Math.max(maxX, ax0, ax1);
    minY = Math.min(minY, ay0, ay1);
    maxY = Math.max(maxY, ay0, ay1);
  };

  const stack = [];
  const tagRegex = /<\/?([a-zA-Z0-9]+)([^>]*)>/g;
  let match;
  while ((match = tagRegex.exec(groupMarkup)) !== null) {
    const full = match[0];
    const tag = match[1];
    const attrs = match[2] || '';
    const isClose = full.startsWith('</');
    const isSelfClosing = full.endsWith('/>');
    if (isClose) {
      if (tag === 'g') stack.pop();
      continue;
    }
    const numAttr = (name, fallback = 0) => {
      const m = attrs.match(new RegExp(`\\b${name}="([^"]+)"`));
      return m ? Number(m[1]) : fallback;
    };
    const strAttr = (name) => {
      const m = attrs.match(new RegExp(`\\b${name}="([^"]+)"`));
      return m ? m[1] : '';
    };
    if (tag === 'g') {
      const xf = parseTransform(strAttr('transform'));
      if (!isSelfClosing) stack.push(xf);
      continue;
    }
    const localXf = parseTransform(strAttr('transform'));
    const curStack = strAttr('transform') ? [...stack, localXf] : stack;

    if (tag === 'circle') {
      const cx = numAttr('cx'); const cy = numAttr('cy'); const r = numAttr('r');
      expand(cx - r, cy - r, cx + r, cy + r, curStack);
    } else if (tag === 'ellipse') {
      const cx = numAttr('cx'); const cy = numAttr('cy');
      const rx = numAttr('rx'); const ry = numAttr('ry');
      expand(cx - rx, cy - ry, cx + rx, cy + ry, curStack);
    } else if (tag === 'rect') {
      const x = numAttr('x'); const y = numAttr('y');
      const w = numAttr('width'); const h = numAttr('height');
      expand(x, y, x + w, y + h, curStack);
    } else if (tag === 'line') {
      expand(numAttr('x1'), numAttr('y1'), numAttr('x2'), numAttr('y2'), curStack);
    } else if (tag === 'path') {
      const d = strAttr('d');
      if (d) {
        const b = extractPathBounds(d);
        expand(b.minX, b.minY, b.maxX, b.maxY, curStack);
      }
    } else if (tag === 'text') {
      const x = numAttr('x'); const y = numAttr('y');
      const fs = numAttr('fontSize', 16);
      expand(x, y - fs, x + fs, y + 4, curStack);
    }
  }
  return { minX, minY, maxX, maxY };
}

function projectSvgBoxToViewport(svgBox, viewBoxStr, vw, vh) {
  const [vbX, vbY, vbW, vbH] = viewBoxStr.trim().split(/\s+/).map(Number);
  const scale = Math.max(vw / vbW, vh / vbH);
  const offsetX = (vw - vbW * scale) / 2 - vbX * scale;
  const offsetY = (vh - vbH * scale) / 2 - vbY * scale;
  return {
    left: offsetX + svgBox.minX * scale,
    top: offsetY + svgBox.minY * scale,
    right: offsetX + svgBox.maxX * scale,
    bottom: offsetY + svgBox.maxY * scale,
  };
}

function parseCssSectionRules(cssBlock, selector) {
  const props = {};
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const ruleRegex = new RegExp(`(?:^|[}\\s])${escaped}\\s*\\{([^}]*)\\}`, 'g');
  let m;
  while ((m = ruleRegex.exec(cssBlock)) !== null) {
    const body = m[1];
    for (const decl of body.split(';')) {
      const colon = decl.indexOf(':');
      if (colon === -1) continue;
      const key = decl.slice(0, colon).trim();
      const val = decl.slice(colon + 1).trim();
      if (key) props[key] = val;
    }
  }
  return props;
}

function extractMediaBlock(cssText, mediaQueryNeedle) {
  const idx = cssText.indexOf(mediaQueryNeedle);
  if (idx === -1) return '';
  const openBrace = cssText.indexOf('{', idx);
  let depth = 1;
  let pos = openBrace + 1;
  while (pos < cssText.length && depth > 0) {
    if (cssText[pos] === '{') depth += 1;
    else if (cssText[pos] === '}') depth -= 1;
    pos += 1;
  }
  return cssText.slice(openBrace + 1, pos - 1);
}

function stripMediaBlocks(cssText) {
  let out = '';
  let i = 0;
  while (i < cssText.length) {
    const mediaIdx = cssText.indexOf('@media', i);
    if (mediaIdx === -1) {
      out += cssText.slice(i);
      break;
    }
    out += cssText.slice(i, mediaIdx);
    const openBrace = cssText.indexOf('{', mediaIdx);
    let depth = 1;
    let pos = openBrace + 1;
    while (pos < cssText.length && depth > 0) {
      if (cssText[pos] === '{') depth += 1;
      else if (cssText[pos] === '}') depth -= 1;
      pos += 1;
    }
    i = pos;
  }
  return out;
}

function evalCssLength(expr, vw, vh) {
  if (!expr) return 0;
  const cleaned = expr
    .replace(/(\d+(?:\.\d+)?)vw/g, (_, n) => String((Number(n) / 100) * vw))
    .replace(/(\d+(?:\.\d+)?)d?vh/g, (_, n) => String((Number(n) / 100) * vh))
    .replace(/(\d+(?:\.\d+)?)px/g, (_, n) => n)
    .replace(/\bcalc\(/g, '(')
    .replace(/\bmin\(/g, 'Math.min(')
    .replace(/\bmax\(/g, 'Math.max(');
  return Number(new Function(`return (${cleaned});`)());
}

function parseMarginShorthand(marginVal, vw, vh) {
  const parts = String(marginVal || '0').trim().split(/\s+/);
  const resolvePart = (p) => (p === 'auto' ? 'auto' : evalCssLength(p, vw, vh));
  if (parts.length === 1) {
    const v = resolvePart(parts[0]);
    return { top: v, right: v, bottom: v, left: v };
  }
  if (parts.length === 2) {
    const tb = resolvePart(parts[0]); const lr = resolvePart(parts[1]);
    return { top: tb, right: lr, bottom: tb, left: lr };
  }
  if (parts.length === 3) {
    return {
      top: resolvePart(parts[0]),
      right: resolvePart(parts[1]),
      bottom: resolvePart(parts[2]),
      left: resolvePart(parts[1]),
    };
  }
  return {
    top: resolvePart(parts[0]),
    right: resolvePart(parts[1]),
    bottom: resolvePart(parts[2]),
    left: resolvePart(parts[3]),
  };
}

function computeCssHudBoxes(cssText, vw, vh) {
  const baseCss = stripMediaBlocks(cssText);
  const media900 = vw <= 900 ? extractMediaBlock(cssText, '@media (max-width: 900px)') : '';
  const media600 = vw <= 600 ? extractMediaBlock(cssText, '@media (max-width: 600px)') : '';

  const getProps = (selector) => ({
    ...parseCssSectionRules(baseCss, selector),
    ...parseCssSectionRules(media900, selector),
    ...parseCssSectionRules(media600, selector),
  });

  const topbarProps = getProps('.scenic-topbar');
  const chipProps = getProps('.scenic-lumi-chip');
  const dockProps = getProps('.scenic-dock');

  const topbarMargin = parseMarginShorthand(topbarProps.margin || '16px 20px 0', vw, vh);
  const topbarWidth = vw - (topbarMargin.left === 'auto' ? 0 : topbarMargin.left) - (topbarMargin.right === 'auto' ? 0 : topbarMargin.right);
  // Conservative upper-bound wrapped height of topbar across left/center/right groups
  const topbarRows = vw <= 420 ? 3 : vw <= 900 ? 2 : 1;
  const topbarPad = vw <= 900 ? 18 : 22;
  const topbarHeight = topbarPad + topbarRows * 32 + (topbarRows - 1) * 10;
  const topbarBox = {
    left: topbarMargin.left === 'auto' ? 0 : topbarMargin.left,
    top: topbarMargin.top === 'auto' ? 0 : topbarMargin.top,
    right: vw - (topbarMargin.right === 'auto' ? 0 : topbarMargin.right),
    bottom: (topbarMargin.top === 'auto' ? 0 : topbarMargin.top) + topbarHeight,
    width: topbarWidth,
  };

  const chipMargin = parseMarginShorthand(chipProps.margin || '10px 20px 0', vw, vh);
  const chipWidth = 178;
  const chipHeight = 32;
  const chipRight = vw - (chipMargin.right === 'auto' ? 0 : chipMargin.right);
  const chipTop = topbarBox.bottom + (chipMargin.top === 'auto' ? 0 : chipMargin.top);
  const lumiChipBox = {
    left: chipRight - chipWidth,
    top: chipTop,
    right: chipRight,
    bottom: chipTop + chipHeight,
  };

  const dockWidth = evalCssLength(dockProps.width, vw, vh);
  const dockMargin = parseMarginShorthand(dockProps.margin || 'auto auto 20px', vw, vh);
  const dockBottomMargin = dockMargin.bottom === 'auto' ? 20 : dockMargin.bottom;
  const dockLeft = dockMargin.left === 'auto' && dockMargin.right === 'auto'
    ? (vw - dockWidth) / 2
    : dockMargin.left === 'auto'
      ? vw - dockWidth - (dockMargin.right === 'auto' ? 0 : dockMargin.right)
      : dockMargin.left;
  const dockMaxHeight = dockProps['max-height']
    ? evalCssLength(dockProps['max-height'], vw, vh)
    : (vw > 900 ? Math.min(540, vh - 150) : vh * 0.38);
  const dockHeight = Math.min(dockMaxHeight, vw > 900 ? vh - 150 : vh * 0.38);
  const dockBox = {
    left: dockLeft,
    top: vh - dockBottomMargin - dockHeight,
    right: dockLeft + dockWidth,
    bottom: vh - dockBottomMargin,
    width: dockWidth,
    height: dockHeight,
  };

  return { topbarBox, lumiChipBox, dockBox, dockProps };
}

function rectsIntersect(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function vdomToMarkup(node) {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(vdomToMarkup).join('');
  const { type, props = {} } = node;
  if (typeof type !== 'string') return vdomToMarkup(props.children);
  const attrs = Object.entries(props)
    .filter(([k, v]) => k !== 'children' && v !== undefined && v !== null && v !== false)
    .map(([k, v]) => {
      const name = k === 'className' ? 'class' : k;
      return `${name}="${String(v).replace(/"/g, '&quot;')}"`;
    })
    .join(' ');
  const open = attrs ? `<${type} ${attrs}>` : `<${type}>`;
  return `${open}${vdomToMarkup(props.children)}</${type}>`;
}

async function renderBackdropWithViewport(themeId, { mobile = false, isRecording = false } = {}) {
  const winStub = createWindowStub({ mobile });
  const prevWindow = globalThis.window;
  globalThis.window = winStub;

  const slots = [];
  let hookCursor = 0;
  let pendingEffects = [];
  const reactRuntime = {
    Fragment: Symbol.for('react.fragment'),
    createElement: React.createElement,
    useState(initial) {
      const idx = hookCursor++;
      if (!(idx in slots)) slots[idx] = typeof initial === 'function' ? initial() : initial;
      return [slots[idx], (v) => { slots[idx] = typeof v === 'function' ? v(slots[idx]) : v; }];
    },
    useEffect(effect, deps) {
      const idx = hookCursor++;
      const prev = slots[idx];
      if (!prev || !prev.deps || prev.deps.some((d, i) => !Object.is(d, deps?.[i]))) {
        slots[idx] = { deps, cleanup: prev?.cleanup };
        pendingEffects.push({ idx, effect });
      }
    },
  };

  const result = await build({
    stdin: {
      contents: 'export { ScenicBackdrop } from "./features/scenic-record/ScenicBackdrop.jsx";',
      resolveDir: path.join(ROOT_DIR, 'src/frontend/src'),
      loader: 'jsx',
    },
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    packages: 'external',
    jsx: 'automatic',
  });
  const mod = { exports: {} };
  const nodeRequire = createRequire(import.meta.url);
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(
    (id) => {
      if (id === 'react') return reactRuntime;
      if (id === 'react/jsx-runtime') {
        return {
          Fragment: reactRuntime.Fragment,
          jsx: (type, props, key) => React.createElement(type, key !== undefined ? { ...props, key } : props),
          jsxs: (type, props, key) => React.createElement(type, key !== undefined ? { ...props, key } : props),
        };
      }
      return nodeRequire(id);
    },
    mod,
    mod.exports,
  );

  const { ScenicBackdrop } = mod.exports;
  let tree;
  try {
    for (let pass = 0; pass < 3; pass += 1) {
      hookCursor = 0;
      pendingEffects = [];
      tree = expandVDom(React.createElement(ScenicBackdrop, { themeId, isRecording }));
      if (pendingEffects.length === 0) break;
      for (const { idx, effect } of pendingEffects) {
        slots[idx].cleanup = effect();
      }
    }
    const viewBox = tree.props.viewBox;
    const preserveAspectRatio = tree.props.preserveAspectRatio;
    const staticMarkup = vdomToMarkup(tree);
    return {
      viewBox,
      preserveAspectRatio,
      staticMarkup,
      unmount: () => {
        for (const s of slots) {
          if (s && typeof s.cleanup === 'function') s.cleanup();
        }
        assert.equal(winStub._mediaListeners.size, 0, 'matchMedia listener must clean up on unmount');
      },
    };
  } finally {
    globalThis.window = prevWindow;
  }
}

test('ScenicBackdrop preserves SSR viewBox="0 0 1600 900" and frames Lumi without overlapping HUD on desktop & mobile across all 3 themes', async () => {
  const { ScenicBackdrop } = await loadScenicBackdrop();
  const cssText = fs.readFileSync(path.join(SCENIC_DIR, 'scenicRecord.css'), 'utf8');

  const viewports = [
    { name: 'desktop-1440', vw: 1440, vh: 900, mobile: false },
    { name: 'desktop-1280', vw: 1280, vh: 800, mobile: false },
    { name: 'mobile-390', vw: 390, vh: 844, mobile: true },
    { name: 'mobile-375', vw: 375, vh: 667, mobile: true },
  ];

  for (const themeId of ['fishing', 'rainy-forest', 'campfire']) {
    // SSR initial render must keep default viewBox="0 0 1600 900" for hydration parity.
    const ssrHtml = renderToStaticMarkup(
      React.createElement(ScenicBackdrop, { themeId, isRecording: false }),
    );
    assert.match(ssrHtml, /viewBox="0 0 1600 900"/);
    assert.match(ssrHtml, /preserveAspectRatio="xMidYMid slice"/);

    for (const isRecording of [false, true]) {
      for (const vp of viewports) {
        const rendered = await renderBackdropWithViewport(themeId, {
          mobile: vp.mobile,
          isRecording,
        });
        try {
          if (!vp.mobile) {
            assert.equal(rendered.viewBox, '0 0 1600 900');
          } else {
            assert.notEqual(
              rendered.viewBox,
              '0 0 1600 900',
              `Expected mobile viewBox update via useEffect for ${themeId} at ${vp.name}`,
            );
          }
          assert.equal(rendered.preserveAspectRatio, 'xMidYMid slice');

          const lumiGroup = extractBalancedGroup(rendered.staticMarkup, 'data-scenic-part="lumi"');
          assert.ok(lumiGroup, `Missing Lumi SVG group for ${themeId}`);
          const lumiSvgBox = extractSvgGroupBBox(lumiGroup);
          const lumiBox = projectSvgBoxToViewport(lumiSvgBox, rendered.viewBox, vp.vw, vp.vh);
          const { topbarBox, lumiChipBox, dockBox, dockProps } = computeCssHudBoxes(cssText, vp.vw, vp.vh);

          // Lumi must remain fully inside visible viewport bounds.
          assert.ok(
            lumiBox.left >= 0 && lumiBox.right <= vp.vw && lumiBox.top >= 0 && lumiBox.bottom <= vp.vh,
            `${themeId} (${vp.name}, rec=${isRecording}): Lumi clipped outside viewport: ${JSON.stringify(lumiBox)}`,
          );

          // Zero bounding-box intersection with .scenic-dock, .scenic-topbar, and .scenic-lumi-chip.
          assert.equal(
            rectsIntersect(lumiBox, dockBox),
            false,
            `${themeId} (${vp.name}, rec=${isRecording}): Lumi ${JSON.stringify(lumiBox)} intersects .scenic-dock ${JSON.stringify(dockBox)}`,
          );
          assert.equal(
            rectsIntersect(lumiBox, topbarBox),
            false,
            `${themeId} (${vp.name}, rec=${isRecording}): Lumi ${JSON.stringify(lumiBox)} intersects .scenic-topbar ${JSON.stringify(topbarBox)}`,
          );
          assert.equal(
            rectsIntersect(lumiBox, lumiChipBox),
            false,
            `${themeId} (${vp.name}, rec=${isRecording}): Lumi ${JSON.stringify(lumiBox)} intersects .scenic-lumi-chip ${JSON.stringify(lumiChipBox)}`,
          );

          const hudTopClearance = Math.max(topbarBox.bottom, lumiChipBox.bottom);
          if (vp.mobile) {
            assert.ok(
              lumiBox.top >= hudTopClearance && lumiBox.bottom <= dockBox.top,
              `${themeId} (${vp.name}, rec=${isRecording}): Mobile Lumi y=[${lumiBox.top.toFixed(1)}, ${lumiBox.bottom.toFixed(1)}] must fit inside [${hudTopClearance.toFixed(1)}, ${dockBox.top.toFixed(1)}]`,
            );
          } else {
            assert.equal(dockProps['align-self'], 'flex-start', 'Desktop .scenic-dock must be left-aligned');
            assert.ok(
              lumiBox.left >= dockBox.right,
              `${themeId} (${vp.name}, rec=${isRecording}): Desktop Lumi left (${lumiBox.left.toFixed(1)}) must stay to the right of .scenic-dock (${dockBox.right.toFixed(1)})`,
            );
            assert.ok(
              lumiBox.top >= hudTopClearance,
              `${themeId} (${vp.name}, rec=${isRecording}): Desktop Lumi top (${lumiBox.top.toFixed(1)}) must stay below top HUD (${hudTopClearance.toFixed(1)})`,
            );
          }
        } finally {
          rendered.unmount();
        }
      }
    }
  }
});

test('Zero .css imports exist in any .jsx file under src/frontend/src (except main.jsx importing ./styles/index.css)', () => {
  const srcRoot = path.join(ROOT_DIR, 'src/frontend/src');
  const violations = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && entry.name.endsWith('.jsx')) {
        const rel = path.relative(ROOT_DIR, full).split(path.sep).join('/');
        const text = fs.readFileSync(full, 'utf8');
        const matches = text.match(/import\s+[^;\n]*\.css['"]/g) || [];
        if (full === path.join(srcRoot, 'main.jsx')) {
          for (const m of matches) {
            if (!m.includes('./styles/index.css')) violations.push(`${rel}: ${m}`);
          }
        } else if (matches.length > 0 || /\.css['"]/.test(text)) {
          violations.push(rel);
        }
      }
    }
  }
  walk(srcRoot);
  assert.deepEqual(violations, [], `Found forbidden .css imports in JSX files: ${violations.join(', ')}`);
});
