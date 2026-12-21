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
  DEFAULT_TOUR_STEPS,
  LUMI_POSES,
  nextLumiStage,
  resolveLumiPose,
} from '../src/frontend/src/components/lumi/lumiPoses.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_LUMI_DIR = path.join(ROOT_DIR, 'src/frontend/public/lumi');

async function loadLumiWidget() {
  const result = await build({
    stdin: {
      contents: 'export { LumiCompanionWidget } from "./components/lumi/LumiCompanionWidget.jsx";',
      resolveDir: path.join(ROOT_DIR, 'src/frontend/src'),
      loader: 'jsx',
    },
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    packages: 'external',
    jsx: 'automatic',
    loader: { '.css': 'empty' },
  });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(
    createRequire(import.meta.url),
    mod,
    mod.exports,
  );
  return mod.exports;
}

test('all 12 Lumi SVG assets exist in src/frontend/public/lumi/', () => {
  const poses = Object.values(LUMI_POSES);
  assert.equal(poses.length, 12);
  for (const pose of poses) {
    const filePath = path.join(PUBLIC_LUMI_DIR, pose.fileName);
    assert.ok(fs.existsSync(filePath), `Missing SVG: ${pose.fileName}`);
  }
});

test('resolveLumiPose maps journaling states and time of day to expected poses', () => {
  assert.equal(resolveLumiPose({ isRecording: true, isReflecting: true }), 'listening');
  assert.equal(resolveLumiPose({ isReflecting: true, isWriting: true }), 'thinking');
  assert.equal(resolveLumiPose({ isWriting: true }), 'writing');
  assert.equal(resolveLumiPose({ mode: 'recap' }), 'recap');
  assert.equal(resolveLumiPose({ hasEntryToday: true, hour: 21 }), 'cozy-tea');
  assert.equal(resolveLumiPose({ hasEntryToday: false, streakDays: 5, hour: 20 }), 'streak-nudge');
  assert.equal(resolveLumiPose({ hasEntryToday: false, streakDays: 0, hour: 14 }), 'sleepy');
  assert.equal(resolveLumiPose({ hasEntryToday: true, hour: 14 }), 'reading');
});

test('DEFAULT_TOUR_STEPS materials are preserved for future tour use', () => {
  assert.ok(Array.isArray(DEFAULT_TOUR_STEPS));
  assert.equal(DEFAULT_TOUR_STEPS.length, 3);
  assert.equal(DEFAULT_TOUR_STEPS[0].pose, 'guide');
});

test('nextLumiStage cycles idle stages cleanly and prefers rim-walk when busy', () => {
  assert.equal(nextLumiStage('peek-left', { hasRecapData: true }), 'rim-walk');
  assert.equal(nextLumiStage('rim-walk', { hasRecapData: true }), 'peek-recap');
  assert.equal(nextLumiStage('peek-recap', { hasRecapData: true }), 'peek-left');
  assert.equal(nextLumiStage('rim-walk', { hasRecapData: false }), 'peek-left');
  assert.equal(nextLumiStage('peek-left', { isBusy: true }), 'rim-walk');
});

test('LumiCompanionWidget SSR renders cleanly without opening a tour dialog', async () => {
  const { LumiCompanionWidget } = await loadLumiWidget();
  const html = renderToStaticMarkup(React.createElement(LumiCompanionWidget));
  assert.match(html, /lumi-companion/);
  assert.match(html, /lumi-stage--peek-left/);
  assert.doesNotMatch(html, /role="dialog"/);
  assert.doesNotMatch(html, /Welcome to your quiet book/);
});
