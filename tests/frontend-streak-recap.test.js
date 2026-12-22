import assert from 'node:assert/strict';
import { access, readdir, readFile } from 'node:fs/promises';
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

function relativeLuminance(hex) {
  const rgb = hex.match(/[\da-f]{2}/gi).map((channel) => parseInt(channel, 16) / 255);
  const [red, green, blue] = rgb.map((value) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrastRatio(first, second) {
  const values = [relativeLuminance(first), relativeLuminance(second)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

function mixHex(first, second, secondWeight) {
  const firstRgb = first.match(/[\da-f]{2}/gi).map((channel) => parseInt(channel, 16));
  const secondRgb = second.match(/[\da-f]{2}/gi).map((channel) => parseInt(channel, 16));
  return `#${firstRgb
    .map((channel, index) => Math.round(channel * (1 - secondWeight) + secondRgb[index] * secondWeight))
    .map((channel) => channel.toString(16).padStart(2, '0'))
    .join('')}`;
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

test('StreakCelebrationModal returns empty string when closed and renders Duolingo-style flame without Lumi when open', async () => {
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
      weekDays: [true, true, true, true, true, false, false],
      todayIndex: 4,
      reducedMotion: true,
      onClose: () => {},
    })
  );
  assert.match(openHtml, /aj-streak-overlay aj-streak-fullscreen/);
  assert.match(openHtml, /aj-streak-sparks/);
  assert.match(openHtml, /data-streak-flame="true"/);
  assert.match(openHtml, /data-streak-tier="kindle"/);
  assert.match(openHtml, /aj-week-box/);
  assert.match(openHtml, /aj-week-grid/);
  assert.match(openHtml, /aj-week-fill/);
  assert.match(openHtml, /aj-day-circle[^"]*is-stamped/);
  assert.match(openHtml, /day streak!/);
  assert.match(openHtml, />5</);
  assert.match(openHtml, /CONTINUE/);

  // R1: Zero Lumi SVG/mascot inside the streak celebration modal
  assert.doesNotMatch(openHtml, /aj-lumi-svg/);
  assert.doesNotMatch(openHtml, /aj-lumi-tier--/);
  assert.doesNotMatch(openHtml, /aj-fire-aura/);
  assert.doesNotMatch(openHtml, /\/lumi\//);
  assert.doesNotMatch(openHtml, /lumi-mascot/);

  const modalSource = await readFile(
    new URL('../src/frontend/src/features/streak/StreakCelebrationModal.jsx', import.meta.url),
    'utf8'
  );
  assert.doesNotMatch(modalSource, /StreakLumiMascot/);
});

test('StreakLumiMascot remains intact for LandingPage and streak JSX files have zero .css imports', async () => {
  const StreakLumiMascot = await loadComponent(
    '../src/frontend/src/features/streak/StreakLumiMascot.jsx'
  );
  const mascotHtml = renderToStaticMarkup(
    React.createElement(StreakLumiMascot, { mode: 'svg', phase: 'joy', showBurst: true, tier: 'blaze' })
  );
  assert.match(mascotHtml, /aj-lumi-svg/);
  assert.match(mascotHtml, /aj-lumi-tier--blaze/);
  assert.match(mascotHtml, /aj-tier-blaze/);

  const streakDir = new URL('../src/frontend/src/features/streak/', import.meta.url);
  for (const name of await readdir(streakDir)) {
    if (!name.endsWith('.jsx')) continue;
    const source = await readFile(new URL(name, streakDir), 'utf8');
    assert.doesNotMatch(source, /import\s+['"][^'"]+\.css['"]/, `${name} must not import .css directly`);
  }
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

test('streak celebration uses theme-scoped light surfaces, visible sparks, and AA CTA colors', async () => {
  const css = await readFile(
    new URL('../src/frontend/src/features/streak/StreakCelebrationModal.css', import.meta.url),
    'utf8'
  );
  const flameSource = await readFile(
    new URL('../src/frontend/src/features/streak/StreakFlameHero.jsx', import.meta.url),
    'utf8'
  );
  const modalSource = await readFile(
    new URL('../src/frontend/src/features/streak/StreakCelebrationModal.jsx', import.meta.url),
    'utf8'
  );
  const landingCss = await readFile(
    new URL('../src/frontend/src/styles/landing.css', import.meta.url),
    'utf8'
  );
  const palettesCss = await readFile(
    new URL('../src/frontend/src/styles/palettes.css', import.meta.url),
    'utf8'
  );

  assert.match(css, /--aj-streak-canvas:\s*var\(--aj-surface/);
  assert.match(css, /:root\[data-theme="dark"\]\s+\.aj-streak-overlay\.aj-streak-fullscreen\s*\{/);
  assert.match(css, /\.aj-streak-btn:focus-visible/);

  const buttonStops = [...css.matchAll(/--aj-tier-btn-(?:top|bot):\s*(#[\da-f]{6})/gi)];
  assert.equal(buttonStops.length, 10);
  for (const [, color] of buttonStops) {
    assert.ok(contrastRatio(color, '#ffffff') >= 4.5, `${color} fails white text contrast`);
  }

  const lightModeCss = css.split('/* Dark theme applies only')[0];
  const numberStops = [...lightModeCss.matchAll(/--aj-tier-num-(?:top|mid|bot):\s*(#[\da-f]{6})/gi)];
  assert.equal(numberStops.length, 15);
  const lightSurfaces = [...palettesCss.matchAll(/\[data-theme="light"\][^{]*\{([^}]*)\}/g)]
    .map(([, block]) => block.match(/--aj-surface:\s*(#[\da-f]{6})/i)?.[1])
    .filter(Boolean);
  assert.ok(lightSurfaces.length >= 2);
  const tierTints = [...lightModeCss.matchAll(/--aj-tier-tint:\s*(#[\da-f]{6})/gi)].map(([, color]) => color);
  const numberBackgrounds = new Set(['#fffefa', ...lightSurfaces]);
  for (const surface of lightSurfaces) {
    for (const tint of tierTints) numberBackgrounds.add(mixHex(surface, tint, 0.22));
  }
  for (const [, color] of numberStops) {
    for (const background of numberBackgrounds) {
      assert.ok(contrastRatio(color, background) >= 3, `${color} fails large-number contrast on ${background}`);
    }
  }

  assert.match(flameSource, /className="aj-flame-shadow"/);
  assert.match(flameSource, /fill=\{palette\.ring\} className="aj-flame-spark aj-flame-spark--3"/);
  assert.match(flameSource, /fill=\{palette\.ring\} className="aj-flame-spark aj-flame-spark--9"/);
  assert.doesNotMatch(flameSource, /(?:FourPointStar|DiamondSpark)[^\n]*fill="#ffffff"/);
  assert.match(flameSource, /stroke=\{palette\.secondary\}/);

  assert.match(modalSource, /document\.documentElement\?\.dataset\?\.theme === "dark"/);
  assert.match(modalSource, /LIGHT_PARTICLE_EXTRA_COLORS/);
  assert.match(landingCss, /--aj-streak-canvas:\s*var\(--lp-surface\)/);
  assert.match(landingCss, /color:\s*var\(--lp-ink\)/);
});

test('StreakCelebrationModal renders distinct flame tiers, badges, and headlines across all 5 tiers without Lumi', async () => {
  const StreakCelebrationModal = await loadComponent(
    '../src/frontend/src/features/streak/StreakCelebrationModal.jsx'
  );
  const { STREAK_TIERS } = await loadModule(
    '../src/frontend/src/features/streak/streakTiers.js'
  );

  const cases = [
    { streak: 1, tier: STREAK_TIERS[0] },
    { streak: 5, tier: STREAK_TIERS[1] },
    { streak: 7, tier: STREAK_TIERS[2] },
    { streak: 14, tier: STREAK_TIERS[3] },
    { streak: 30, tier: STREAK_TIERS[4] },
  ];

  for (const { streak, tier } of cases) {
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
    assert.match(html, /data-streak-flame="true"/);
    assert.doesNotMatch(html, /aj-lumi-svg/);
    assert.doesNotMatch(html, /aj-lumi-tier--/);
    assert.match(html, new RegExp(`aj-streak-badge[^>]*>${tier.badge}<`));
    assert.match(html, new RegExp(`aj-streak-subline[^>]*>${tier.headline}<`));
  }
});

test('streakSound plays synchronized cues and handles missing/suspended AudioContext and blocked audio safely', async () => {
  const { playStreakSound } = await loadModule(
    '../src/frontend/src/features/streak/streakSound.js'
  );
  const { getStreakTier } = await loadModule(
    '../src/frontend/src/features/streak/streakTiers.js'
  );

  const tier = getStreakTier(7);
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);

  try {
    // Missing AudioContext
    const noopHandle = playStreakSound({ tier, soundEnabled: true });
    noopHandle?.stop?.();

    // Disabled sound does not construct AudioContext
    let constructed = 0;
    class UnusedAudioContext {
      constructor() {
        constructed += 1;
      }
    }
    const disabledHandle = playStreakSound({
      tier,
      soundEnabled: false,
      AudioContextCtor: UnusedAudioContext,
    });
    disabledHandle?.stop?.();
    assert.equal(constructed, 0);

    // Suspended AudioContext with rejected resume() + multi-stage synthesis
    const makeFakeCtx = ({ suspended = false, rejectResume = false } = {}) => {
      const state = {
        resumed: 0,
        closed: 0,
        oscillators: [],
        gains: [],
        sources: [],
      };
      class FakeAudioCtx {
        constructor() {
          this.state = suspended ? 'suspended' : 'running';
          this.currentTime = 0.5;
          this.sampleRate = 44100;
          this.destination = {};
        }
        resume() {
          state.resumed += 1;
          if (rejectResume) return Promise.reject(new Error('Autoplay blocked'));
          this.state = 'running';
          return Promise.resolve();
        }
        close() {
          state.closed += 1;
          this.state = 'closed';
          return Promise.resolve();
        }
        createOscillator() {
          const osc = {
            type: 'sine',
            frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} },
            connect() {},
            start(t) { osc.startedAt = t; },
            stop(t) { osc.stoppedAt = t; },
            disconnect() {},
          };
          state.oscillators.push(osc);
          return osc;
        }
        createGain() {
          const gain = {
            gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} },
            connect() {},
            disconnect() {},
          };
          state.gains.push(gain);
          return gain;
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
        createBuffer(_ch, length) {
          const data = new Float32Array(length);
          return { getChannelData: () => data };
        }
        createBufferSource() {
          const src = { buffer: null, connect() {}, start() {}, stop() {}, disconnect() {} };
          state.sources.push(src);
          return src;
        }
      }
      return { FakeAudioCtx, state };
    };

    const blocked = makeFakeCtx({ suspended: true, rejectResume: true });
    const blockedHandle = playStreakSound({
      tier,
      soundEnabled: true,
      AudioContextCtor: blocked.FakeAudioCtx,
    });
    await new Promise((r) => setTimeout(r, 20));
    blockedHandle?.stop?.();
    assert.equal(blocked.state.resumed, 1);

    const running = makeFakeCtx({ suspended: false });
    const runningHandle = playStreakSound({
      tier,
      soundEnabled: true,
      AudioContextCtor: running.FakeAudioCtx,
    });
    assert.ok(
      running.state.oscillators.length >= 4,
      `Expected multi-stage streak audio cues (>=4 oscillators), got ${running.state.oscillators.length}`
    );
    runningHandle?.stop?.();

    // Blocked HTMLAudioElement.play() falls back cleanly without unhandled rejection
    const origAudio = globalThis.Audio;
    globalThis.Audio = class FakeAudio {
      play() {
        return Promise.reject(new DOMException('play() blocked', 'NotAllowedError'));
      }
    };
    try {
      const urlHandle = playStreakSound({
        tier,
        soundEnabled: true,
        soundUrl: '/sounds/streak.mp3',
        AudioContextCtor: running.FakeAudioCtx,
      });
      await new Promise((r) => setTimeout(r, 20));
      urlHandle?.stop?.();
    } finally {
      if (origAudio === undefined) delete globalThis.Audio;
      else globalThis.Audio = origAudio;
    }

    assert.equal(unhandled.length, 0, `Unexpected unhandled rejections: ${unhandled}`);
  } finally {
    process.off('unhandledRejection', onUnhandled);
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
