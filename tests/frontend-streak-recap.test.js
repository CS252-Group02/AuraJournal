import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

async function loadModule(relativePath, { mockLumi = false } = {}) {
  const file = new URL(relativePath, import.meta.url);
  const result = await build({
    stdin: {
      contents: await readFile(file, 'utf8'),
      resolveDir: dirname(fileURLToPath(file)),
      loader: 'jsx',
    },
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    packages: 'external',
    jsx: 'automatic',
    plugins: [
      {
        name: 'test-stubs',
        setup(builder) {
          builder.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' }));
          builder.onLoad({ filter: /[\\/]lib[\\/]api\.js$/ }, () => ({
            contents:
              'export const api = () => { throw new Error("Unexpected network request"); }; export const apiPng = api;',
            loader: 'js',
          }));
          if (mockLumi) {
            builder.onResolve({ filter: /components[\\/]lumi[\\/]LumiMascot\.jsx$/ }, () => ({
              path: 'mock-lumi-mascot',
              namespace: 'mock-lumi',
            }));
            builder.onLoad({ filter: /.*/, namespace: 'mock-lumi' }, () => ({
              contents:
                'export default function LumiMascot({ pose, size, className, ariaLabel }) { return <div data-lumi-pose={pose} data-lumi-size={size} className={className} aria-label={ariaLabel} />; }',
              loader: 'jsx',
              resolveDir: dirname(fileURLToPath(file)),
            }));
          }
        },
      },
    ],
  });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(
    createRequire(import.meta.url),
    mod,
    mod.exports
  );
  return mod.exports;
}

async function loadComponent(relativePath, options) {
  const exports = await loadModule(relativePath, options);
  return exports.default;
}

test('all 3 lumi_*.webp and 4 recap/*.webp assets exist on disk', async () => {
  const assets = [
    '../src/frontend/public/lumi/lumi_cheer.webp',
    '../src/frontend/public/lumi/lumi_reading.webp',
    '../src/frontend/public/lumi/lumi_sleepy.webp',
    '../src/frontend/public/recap/coffee.webp',
    '../src/frontend/public/recap/desk.webp',
    '../src/frontend/public/recap/park.webp',
    '../src/frontend/public/recap/street.webp',
  ];
  for (const rel of assets) {
    await access(new URL(rel, import.meta.url));
  }
});

test('StreakCelebrationModal returns empty string when closed and renders fullscreen fire ignition when open', async () => {
  const StreakCelebrationModal = await loadComponent(
    '../src/frontend/src/features/streak/StreakCelebrationModal.jsx'
  );

  const closedHtml = renderToStaticMarkup(
    React.createElement(StreakCelebrationModal, {
      open: false,
      currentStreak: 5,
      onClose: () => {},
    })
  );
  assert.equal(closedHtml, '');

  const openHtml = renderToStaticMarkup(
    React.createElement(StreakCelebrationModal, {
      open: true,
      previousStreak: 4,
      currentStreak: 5,
      reducedMotion: true,
      onClose: () => {},
    })
  );
  assert.match(openHtml, /aj-streak-overlay aj-streak-fullscreen/);
  assert.match(openHtml, /aj-streak-sparks/);
  assert.match(openHtml, /aj-fire-aura/);
  assert.match(openHtml, /day streak!/);
  assert.match(openHtml, />5</);
  assert.match(openHtml, /CONTINUE/);
});

test('getStreakTier maps boundaries deterministically across all 5 tiers', async () => {
  const { STREAK_TIERS, getStreakTier } = await loadModule(
    '../src/frontend/src/features/streak/streakTiers.js'
  );

  assert.equal(STREAK_TIERS.length, 5);
  for (const tier of STREAK_TIERS) {
    assert.ok(tier.id);
    assert.ok(typeof tier.minDays === 'number');
    assert.ok(tier.badge);
    assert.ok(tier.headline);
    assert.ok(tier.subline);
    assert.ok(tier.accentColor);
    assert.ok(tier.secondaryColor);
    assert.ok(tier.glowColor);
    assert.ok(tier.particleCount > 0);
    assert.ok(tier.particleStyle);
    assert.ok(Array.isArray(tier.chimeNotes) && tier.chimeNotes.length >= 3);
  }

  const expectations = [
    [0, 'spark'],
    [1, 'spark'],
    [2, 'kindle'],
    [6, 'kindle'],
    [7, 'blaze'],
    [13, 'blaze'],
    [14, 'supernova'],
    [29, 'supernova'],
    [30, 'legend'],
    [100, 'legend'],
  ];

  for (const [days, expectedId] of expectations) {
    assert.equal(getStreakTier(days).id, expectedId, `Expected day ${days} -> ${expectedId}`);
  }
});

test('StreakCelebrationModal renders distinct badges, headlines, and SVG choreography across all 5 tiers', async () => {
  const StreakCelebrationModal = await loadComponent(
    '../src/frontend/src/features/streak/StreakCelebrationModal.jsx'
  );
  const { STREAK_TIERS } = await loadModule(
    '../src/frontend/src/features/streak/streakTiers.js'
  );

  const cases = [
    { streak: 1, tier: STREAK_TIERS[0], svgClass: 'aj-tier-spark' },
    { streak: 5, tier: STREAK_TIERS[1], svgClass: 'aj-tier-kindle' },
    { streak: 7, tier: STREAK_TIERS[2], svgClass: 'aj-tier-blaze' },
    { streak: 14, tier: STREAK_TIERS[3], svgClass: 'aj-tier-supernova' },
    { streak: 30, tier: STREAK_TIERS[4], svgClass: 'aj-tier-legend' },
  ];

  for (const { streak, tier, svgClass } of cases) {
    const html = renderToStaticMarkup(
      React.createElement(StreakCelebrationModal, {
        open: true,
        previousStreak: streak - 1,
        currentStreak: streak,
        reducedMotion: true,
        onClose: () => {},
      })
    );

    assert.match(html, new RegExp(`data-streak-tier="${tier.id}"`));
    assert.match(html, new RegExp(`aj-streak-tier--${tier.id}`));
    assert.match(html, new RegExp(`aj-lumi-tier--${tier.id}`));
    assert.match(html, /aj-fire-aura/);
    assert.match(html, new RegExp(svgClass));
    assert.match(html, new RegExp(`aj-streak-badge[^>]*>${tier.badge}<`));
    assert.match(html, new RegExp(`aj-streak-subline[^>]*>${tier.headline}<`));
  }
});

test('AnnualRecapBook renders cover, includes .aj-recap__lumi-host, and omits Typed/Voice split bar', async () => {
  const AnnualRecapBook = await loadComponent(
    '../src/frontend/src/features/recap/AnnualRecapBook.jsx',
    { mockLumi: true }
  );

  const coverHtml = renderToStaticMarkup(
    React.createElement(AnnualRecapBook, {
      data: {
        year: 2026,
        totalPages: 42,
        activeDays: 30,
        totalWords: 12000,
        longestStreak: 9,
        longestStreakRange: 'May 1 – May 9',
        monthlyCounts: [1, 2, 3, 4, 5, 6, 4, 3, 2, 4, 5, 3],
        peakHourLabel: '9:30 PM',
        peakWindowLabel: 'Evening reflections',
        illustrations: [],
        archetypeTitle: 'The Lantern Keeper',
        archetypeLine: 'Steady pages.',
      },
      reducedMotion: true,
      onClose: () => {},
    })
  );

  assert.doesNotMatch(coverHtml, /aj-recap__brand/);
  assert.match(coverHtml, /aj-recap__cover/);
  assert.match(coverHtml, /aj-recap__lumi-host/);
  assert.match(coverHtml, /data-lumi-size="210"/);
  assert.match(coverHtml, /2026/);
  assert.match(coverHtml, /Your Year in Pages/);

  const source = await readFile(
    new URL('../src/frontend/src/features/recap/AnnualRecapBook.jsx', import.meta.url),
    'utf8'
  );
  assert.doesNotMatch(source, /Typed ·/);
  assert.doesNotMatch(source, /Voice ·/);
  assert.match(source, /apiPng/);
  assert.match(source, /URL\.revokeObjectURL/);
});
