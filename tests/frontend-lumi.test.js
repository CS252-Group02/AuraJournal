import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as lumiPosesModule from '../src/frontend/src/components/lumi/lumiPoses.js';
import {
  DEFAULT_TOUR_STEPS,
  IDLE_SLEEP_MAX_MS,
  IDLE_SLEEP_MIN_MS,
  LUMI_POSES,
  randomIdleSleepDelayMs,
  resolveLumiPose,
} from '../src/frontend/src/components/lumi/lumiPoses.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LUMI_DIR = path.join(ROOT_DIR, 'src/frontend/src/components/lumi');
const PUBLIC_LUMI_DIR = path.join(ROOT_DIR, 'src/frontend/public/lumi');

async function loadLumiModules() {
  const result = await build({
    stdin: {
      contents: [
        'export { LumiCompanionWidget, computeCompanionPosition } from "./components/lumi/LumiCompanionWidget.jsx";',
        'export { LumiEffortFlipSvg } from "./components/lumi/LumiEffortFlipSvg.jsx";',
        'export { LumiBlanketSleepSvg } from "./components/lumi/LumiBlanketSleepSvg.jsx";',
      ].join('\n'),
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

test('all 17 Lumi SVG assets exist in src/frontend/public/lumi/', () => {
  const poses = Object.values(LUMI_POSES);
  assert.equal(poses.length, 17);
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

test('randomIdleSleepDelayMs always returns an integer in [25000, 45000] ms', () => {
  assert.equal(IDLE_SLEEP_MIN_MS, 25000);
  assert.equal(IDLE_SLEEP_MAX_MS, 45000);
  assert.equal(randomIdleSleepDelayMs(() => 0), 25000);
  assert.equal(randomIdleSleepDelayMs(() => 0.5), 35000);
  assert.equal(randomIdleSleepDelayMs(() => 0.999999), 45000);
  assert.equal(randomIdleSleepDelayMs(() => 1), 45000);
  assert.equal(randomIdleSleepDelayMs(() => -0.25), 25000);
  for (let i = 0; i < 100; i += 1) {
    const delay = randomIdleSleepDelayMs();
    assert.equal(Number.isInteger(delay), true);
    assert.ok(delay >= 25000 && delay <= 45000, `Expected delay in [25000, 45000], got ${delay}`);
  }
});

test('all walking, hiding, and sideways bezel-clinging code is removed and no JSX imports CSS', () => {
  assert.equal('nextLumiStage' in lumiPosesModule, false);

  const filesToCheck = [
    path.join(LUMI_DIR, 'lumiPoses.js'),
    path.join(LUMI_DIR, 'LumiCompanionWidget.jsx'),
    path.join(LUMI_DIR, 'lumi.css'),
  ];
  const forbiddenPatterns = [
    /walk-bottom-rim/,
    /peek-left/,
    /peek-top-rim/,
    /peek-right-recap/,
    /rotateZ\(-?74deg\)/,
    /rotateZ\(176deg\)/,
  ];
  for (const filePath of filesToCheck) {
    const text = fs.readFileSync(filePath, 'utf8');
    for (const pattern of forbiddenPatterns) {
      assert.doesNotMatch(text, pattern, `Unexpected ${pattern} in ${path.basename(filePath)}`);
    }
  }

  for (const name of fs.readdirSync(LUMI_DIR)) {
    if (!name.endsWith('.jsx')) continue;
    const source = fs.readFileSync(path.join(LUMI_DIR, name), 'utf8');
    assert.doesNotMatch(
      source,
      /import\s+['"][^'"]+\.css['"]/,
      `JSX file ${name} must not import .css directly`,
    );
  }
});

test('LumiEffortFlipSvg renders grimacing effort face, sweat drop, and mirrors cleanly by side', async () => {
  const { LumiEffortFlipSvg } = await loadLumiModules();

  const rightHtml = renderToStaticMarkup(
    React.createElement(LumiEffortFlipSvg, { side: 'right', size: 136 }),
  );
  assert.match(rightHtml, /data-flip-side="right"/);
  assert.match(rightHtml, /width="136"/);
  assert.match(rightHtml, /height="136"/);
  assert.match(rightHtml, /lumi-effort-sweat/);
  assert.match(rightHtml, /lumi-effort-face/);
  assert.doesNotMatch(rightHtml, /scale\(-1 1\)/);

  const leftHtml = renderToStaticMarkup(
    React.createElement(LumiEffortFlipSvg, { side: 'left', size: 92 }),
  );
  assert.match(leftHtml, /data-flip-side="left"/);
  assert.match(leftHtml, /width="92"/);
  assert.match(leftHtml, /height="92"/);
  assert.match(leftHtml, /scale\(-1 1\)/);
});

test('LumiBlanketSleepSvg renders horizontal pillow, quilted blanket, breathing rig, and z Z z with aligned leaf cap', async () => {
  const { LumiBlanketSleepSvg } = await loadLumiModules();
  const html = renderToStaticMarkup(React.createElement(LumiBlanketSleepSvg, { size: 136 }));

  assert.match(html, /data-lumi-sleeping="true"/);
  assert.match(html, /lumi-blanket-pillow/);
  assert.match(html, /lumi-blanket-quilt-clip/);
  assert.match(html, /lumi-blanket-breathe/);
  assert.match(html, /lumi-blanket-head/);
  assert.match(html, /lumi-blanket-cap/);
  assert.doesNotMatch(html, /translate\(59 164\) rotate\(-80\)/);
  assert.match(html, /lumi-sleep-z1/);
  assert.match(html, /lumi-sleep-z2/);
  assert.match(html, /lumi-sleep-z3/);
  assert.match(html, />z<\/text>/);
  assert.match(html, />Z<\/text>/);

  const lumiCss = fs.readFileSync(path.join(LUMI_DIR, 'lumi.css'), 'utf8');
  assert.match(lumiCss, /\.lumi-blanket-head\b/);
  assert.match(lumiCss, /\.lumi-blanket-cap\b/);
});

test('computeCompanionPosition keeps perched Lumi fully visible and anchors flips to outer book edges', async () => {
  const { computeCompanionPosition } = await loadLumiModules();
  const desktopLayout = {
    viewportW: 1440,
    viewportH: 900,
    book: { left: 160, top: 24, right: 1280, bottom: 860, width: 1120, height: 836 },
  };

  const perched = computeCompanionPosition({
    flippingSide: null,
    size: 136,
    layout: desktopLayout,
  });
  assert.ok(perched.x >= 12 && perched.x <= desktopLayout.viewportW - 136 - 12);
  assert.ok(perched.y >= 12 && perched.y <= desktopLayout.viewportH - 136 - 12);
  assert.ok(perched.x < desktopLayout.book.left, 'Perched Lumi sits beside the left edge of .book');

  const flipRight = computeCompanionPosition({
    flippingSide: 'right',
    size: 136,
    layout: desktopLayout,
  });
  assert.ok(flipRight.x > desktopLayout.book.right - 136, 'Forward flip positions Lumi at right page outer edge');
  assert.ok(flipRight.x <= desktopLayout.viewportW - 136 - 12);

  const flipLeft = computeCompanionPosition({
    flippingSide: 'left',
    size: 136,
    layout: desktopLayout,
  });
  assert.ok(flipLeft.x < desktopLayout.book.left, 'Back flip positions Lumi at left page outer edge');
  assert.ok(flipLeft.x >= 12);
});

test('LumiCompanionWidget SSR renders 136px grounded perch with no tour dialog or off-screen offset', async () => {
  const { LumiCompanionWidget } = await loadLumiModules();
  const html = renderToStaticMarkup(React.createElement(LumiCompanionWidget));

  assert.match(html, /lumi-companion/);
  assert.match(html, /lumi-state--perched/);
  assert.match(html, /data-sleep-phase="awake"/);
  assert.match(html, /lumi-ground-shadow/);
  assert.match(html, /translate3d\(\d+px, \d+px, 0\)/);
  assert.match(html, /width="136"/);
  assert.match(html, /height="136"/);
  assert.doesNotMatch(html, /role="dialog"/);
  assert.doesNotMatch(html, /Welcome to your quiet book/);
  assert.doesNotMatch(html, /data-lumi-scenic="true"/);
});

test('LumiCompanionWidget shows scenic theme suggestion ONLY on the audio record page when idle', async () => {
  const { LumiCompanionWidget } = await loadLumiModules();
  const suggestedTheme = {
    id: 'misty-forest',
    prompt: 'Want to record under a soft misty forest canopy?',
  };

  // Must NEVER show when isRecordPage is false
  const nonRecordHtml = renderToStaticMarkup(
    React.createElement(LumiCompanionWidget, {
      isRecordPage: false,
      suggestedTheme,
    }),
  );
  assert.doesNotMatch(nonRecordHtml, /data-lumi-scenic="true"/);
  assert.doesNotMatch(nonRecordHtml, /misty forest canopy/);

  // Must show when isRecordPage is true and not recording
  const recordIdleHtml = renderToStaticMarkup(
    React.createElement(LumiCompanionWidget, {
      isRecordPage: true,
      isRecording: false,
      suggestedTheme,
    }),
  );
  assert.match(recordIdleHtml, /data-lumi-scenic="true"/);
  assert.match(recordIdleHtml, /Want to record under a soft misty forest canopy\?/);
  assert.match(recordIdleHtml, /Let&#x27;s go|Let's go/);
  assert.match(recordIdleHtml, /Another scene/);
  assert.match(recordIdleHtml, /Dismiss scenic suggestion/);

  // Must hide while actively recording
  const recordingHtml = renderToStaticMarkup(
    React.createElement(LumiCompanionWidget, {
      isRecordPage: true,
      isRecording: true,
      suggestedTheme,
    }),
  );
  assert.doesNotMatch(recordingHtml, /data-lumi-scenic="true"/);
  assert.match(recordingHtml, /Listening…/);
});

test('Lumi page-flipping is deactivated in UI flow while LumiEffortFlipSvg and CSS remain intact', async () => {
  const { LumiCompanionWidget } = await loadLumiModules();

  assert.ok(fs.existsSync(path.join(LUMI_DIR, 'LumiEffortFlipSvg.jsx')));
  const lumiCss = fs.readFileSync(path.join(LUMI_DIR, 'lumi.css'), 'utf8');
  assert.match(lumiCss, /\.lumi-state--flipping\b/);
  assert.match(lumiCss, /\.lumi-effort-sweat\b/);

  const widgetSource = fs.readFileSync(path.join(LUMI_DIR, 'LumiCompanionWidget.jsx'), 'utf8');
  assert.match(widgetSource, /enablePageFlip\s*=\s*false/);
  const appShellSource = fs.readFileSync(
    path.join(ROOT_DIR, 'src/frontend/src/components/layout/AppShell.jsx'),
    'utf8',
  );
  assert.doesNotMatch(appShellSource, /enablePageFlip\s*=\s*\{?\s*true/);

  for (const currentPath of ['/', '/history', '/dashboard', '/reflection']) {
    const html = renderToStaticMarkup(
      React.createElement(LumiCompanionWidget, {
        currentPath,
        turnKey: currentPath,
        turnDirection: 'forward',
      }),
    );
    assert.match(html, /lumi-state--perched/);
    assert.doesNotMatch(html, /lumi-state--flipping/);
    assert.doesNotMatch(html, /role="dialog"/);
  }
});
