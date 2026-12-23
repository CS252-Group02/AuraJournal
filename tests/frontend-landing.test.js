import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function loadLandingPage() {
  const result = await build({
    stdin: {
      contents: 'export { default } from "./pages/LandingPage.jsx";',
      resolveDir: path.join(ROOT_DIR, 'src/frontend/src'),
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
        name: 'css-stub',
        setup(builder) {
          builder.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' }));
        },
      },
    ],
  });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(
    createRequire(import.meta.url),
    mod,
    mod.exports,
  );
  return mod.exports.default;
}

test('LandingPage.jsx does not import .css files and all /landing/*.webp assets exist', async () => {
  const source = await readFile(path.join(ROOT_DIR, 'src/frontend/src/pages/LandingPage.jsx'), 'utf8');
  assert.doesNotMatch(source, /\.css['"]/, 'LandingPage.jsx must not import .css files directly');

  for (const file of ['coffee.webp', 'street.webp', 'desk.webp', 'park.webp']) {
    await access(path.join(ROOT_DIR, 'src/frontend/public/landing', file));
  }
});

test('LandingPage renders 4 app tabs, Scenic Voice Studio pills, streak tiers, keepsake images, and auth/policy links', async () => {
  const LandingPage = await loadLandingPage();
  const html = renderToStaticMarkup(
    React.createElement(MemoryRouter, { initialEntries: ['/'] }, React.createElement(LandingPage)),
  );

  // Nav & auth/footer links
  assert.match(html, /href="#capture"[^>]*>Write &amp; Scenic Voice<\/a>/);
  assert.match(html, /href="#pixels"[^>]*>Pixels &amp; Recap<\/a>/);
  assert.match(html, /href="#journey"[^>]*>Lumi &amp; Streaks<\/a>/);
  assert.match(html, /href="\/login"/);
  assert.match(html, /href="\/register"/);
  assert.match(html, /href="\/privacy"/);
  assert.match(html, /href="\/terms"/);
  assert.match(html, /href="\/cookies"/);

  // All 4 open-book tabs
  for (const tab of ['Today', 'History', 'Weekly Reflection', 'Annual Recap']) {
    assert.match(html, new RegExp(`role="tab"[^>]*>${tab}</button>`));
  }

  // Peeking Lumi companion
  assert.match(html, /aj-peek-lumi-svg/);
  assert.match(html, /Lumi · Companion/);

  // Scenic Voice Studio atmosphere pills & simulation button
  for (const label of ['Fishing Dock', 'Rainy Forest', 'Campfire']) {
    assert.match(html, new RegExp(`aj-scenic-pill[^>]*>${label}</button>`));
  }
  assert.match(html, /Lake &amp; breeze/);
  assert.match(html, /Simulate voice/);

  // Streak tier showcase buttons & animated celebration preview
  for (const tierLabel of ['Day 1 · Spark', 'Day 7 · Blaze', 'Day 14 · Blue Flame', 'Day 30\\+ · Legend']) {
    assert.match(html, new RegExp(`aj-tier-btn[^>]*>${tierLabel}</button>`));
  }
  assert.match(html, /aj-flame-svg/);
  assert.match(html, /class="aj-streak-number">14<\/p>/);
  assert.match(html, /aj-week-box/);

  // Keepsake images strictly use /landing/*.webp
  const imgSrcs = [...html.matchAll(/<img[^>]+src="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(imgSrcs.length >= 6, 'Expected Today + Keepsakes images');
  for (const src of imgSrcs) {
    assert.match(src, /^\/landing\/(coffee|street|desk|park)\.webp$/);
  }
  for (const expected of ['/landing/coffee.webp', '/landing/street.webp', '/landing/desk.webp', '/landing/park.webp']) {
    assert.ok(imgSrcs.includes(expected), `Missing ${expected}`);
  }
});
