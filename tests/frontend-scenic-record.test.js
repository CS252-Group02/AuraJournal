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
  assert.equal(fishing.musicLabel, 'Lake Breeze & Kalimba');
  assert.equal(fishing.prompt, 'Want to sit on the wooden pier and fish with me while you record?');

  const rainy = getScenicTheme('rainy-forest');
  assert.equal(rainy.name, 'Rainy Forest Porch');
  assert.equal(rainy.shortLabel, 'Rainy Forest');
  assert.equal(rainy.musicLabel, 'Forest Rain & Rhodes');
  assert.equal(rainy.prompt, 'How about recording on a quiet rainy forest porch with warm tea?');

  const campfire = getScenicTheme('campfire');
  assert.equal(campfire.name, 'Starry Meadow Campfire');
  assert.equal(campfire.shortLabel, 'Starry Campfire');
  assert.equal(campfire.musicLabel, 'Night Crackle & Chimes');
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
  const controller = createScenicAudioController({ AudioContext: FakeAudioContext, volume: 0.5 });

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
  controller.switchTheme('campfire');
  assert.equal(controller.getState().themeId, 'campfire');

  controller.dispose();
  assert.equal(ctx.closed, true);
  const activeStoppable = ctx.nodes.filter(
    (node) => (node.kind === 'oscillator' || node.kind === 'bufferSource') && node.started && !node.stopped,
  );
  assert.equal(activeStoppable.length, 0, 'all started oscillators and buffer sources must be stopped on dispose');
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

test('ScenicBackdrop.jsx has zero .css imports and scenicRecord.css covers layout and reduced-motion rules', () => {
  const jsxSource = fs.readFileSync(path.join(SCENIC_DIR, 'ScenicBackdrop.jsx'), 'utf8');
  assert.doesNotMatch(jsxSource, /\.css['"]/, 'ScenicBackdrop.jsx must not import .css files');

  const cssSource = fs.readFileSync(path.join(SCENIC_DIR, 'scenicRecord.css'), 'utf8');
  assert.match(cssSource, /\.scenic-record\b/);
  assert.match(cssSource, /\.scenic-backdrop\b/);
  assert.match(cssSource, /\.scenic-topbar\b/);
  assert.match(cssSource, /\.scenic-dock\b/);
  assert.match(cssSource, /\.scenic-review-sheet\b/);
  assert.match(cssSource, /prefers-reduced-motion:\s*reduce/);
  assert.match(cssSource, /html\[data-motion="reduced"\]/);
});
