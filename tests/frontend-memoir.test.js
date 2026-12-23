import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { clampMemoirProgress, saveMemoirProgress, loadMemoirProgress } from '../src/frontend/src/features/memoir/memoirProgress.ts';
import { buildMemoirHtmlDocument } from '../src/frontend/src/features/memoir/exportMemoirHtml.ts';
import { clampCamera, getZoomTier, MAX_ZOOM } from '../src/frontend/src/features/memoir/useMapCamera.ts';

const feature = new URL('../src/frontend/src/features/memoir/', import.meta.url);
const source = (file) => readFile(new URL(file, feature), 'utf8');

test('memoir camera keeps three semantic zoom tiers, clamps range, and supports immediate reset & reduced motion', async () => {
  assert.equal(getZoomTier(1), 'overview');
  assert.equal(getZoomTier(1.45), 'neighborhood');
  assert.equal(getZoomTier(2.75), 'cluster');
  const camera = clampCamera({ x: -9000, y: 9000, zoom: 99 });
  assert.equal(camera.zoom, MAX_ZOOM);
  assert.ok(camera.x < 0);
  assert.ok(camera.y > 0);

  const cameraSrc = await source('useMapCamera.ts');
  assert.match(cameraSrc, /reducedMotion/);
  assert.match(cameraSrc, /resetImmediate/);
  assert.match(cameraSrc, /data-motion.*reduced/);
});

test('memoir map uses cancellable wheel zoom, atmospheric backdrop, walk loop, chapter reset, and moved story bar', async () => {
  const map = await source('MapZoomCanvas.tsx');
  assert.match(map, /addEventListener\("wheel", handleWheel, \{ passive: false \}\)/);
  assert.match(map, /removeEventListener\("wheel", handleWheel\)/);
  assert.match(map, /disabled=\{!isActiveChapter \|\| storyCompleted\}/);
  assert.match(map, /onClick=\{onAdvanceLumi\}/);
  assert.doesNotMatch(map, /onRewind|rewind|Previous Arc/i);

  // Backdrop, SceneArtSvg, Tier-1 fireflies, LOD HUD, and forward-only trail walk
  assert.match(map, /MemoirEntryArt/);
  assert.match(await source('MemoirEntryArt.tsx'), /SceneArtSvg/);
  assert.match(map, /lm-firefly-hint/);
  assert.match(map, /lm-packed-hint-badge/);
  assert.match(map, /lm-map-lod-chip/);
  assert.match(map, /lm-map-hint-pill/);
  assert.match(map, /getPointAtLength/);
  assert.match(map, /lm-lumi-walker/);
  assert.match(map, /isStoryPlaying/);
  assert.match(map, /onWalkProgress/);

  // #0004: Reset camera, focused arc & expanded clusters on chapter change
  assert.match(map, /resetImmediate\(\)/);
  assert.match(map, /setFocusedArcId\(null\)/);
  assert.match(map, /setExpandedClusters\(\{\}\)/);
  assert.match(map, /chapter\.id/);

  // Segmented story bar moved from MapZoomCanvas into LivingMemoirApp
  assert.doesNotMatch(map, /className="lm-map-progress"/);
  const app = await source('LivingMemoirApp.tsx');
  assert.match(app, /key=\{viewingChapter\.id\}/);
  assert.match(app, /className="lm-story-bar-wrap/);
  assert.match(app, /className="lm-story-segments"/);
  assert.match(app, /className="lm-story-seg-fill"/);
});

test('memoir removes duplicate recap, applies R2 creation fix, and saves title before opening contents', async () => {
  assert.equal(existsSync(new URL('RecapSlides.tsx', feature)), false);
  assert.equal(existsSync(new URL('sampleMemoirData.ts', feature)), false);

  const app = await source('LivingMemoirApp.tsx');
  const creation = await source('BookCreationSequence.tsx');
  assert.doesNotMatch(app, /RecapSlides|sampleMemoirData|SAMPLE_RECAP_DATA/);
  assert.doesNotMatch(app, /setStage\(["']recap["']\)/);
  assert.match(app, /await onPersistTitle\?\.\(chosenTitle\)/);
  assert.match(app, /lm-bookmark-rail/);
  assert.match(app, /lm-page-flip-overlay/);

  // R2 fix: morph-to-tada -> tada timer in its own dedicated useEffect
  assert.match(creation, /if \(phase !== "morph-to-tada"\) return;/);
  assert.match(creation, /setPhase\("tada"\)/);
  assert.match(creation, /Open Your Storybook →/);
  assert.match(creation, /variant="writing"/);
  assert.match(creation, /lm-floating-slip/);
  assert.match(creation, /lm-mini-cover-preview/);
  assert.match(creation, /Saving title/);
  assert.match(creation, /saveError/);
  assert.match(creation, /reducedMotion/);
});

test('memoir API is user-year scoped and uses the application API helper', async () => {
  const api = await source('memoirApi.ts');
  const routes = await readFile(new URL('../src/frontend/src/main.jsx', import.meta.url), 'utf8');
  assert.match(api, /`\/api\/memoir\/\$\{encodeURIComponent\(year\)\}/);
  assert.match(api, /method: "POST"/);
  assert.match(api, /\/title/);
  assert.match(api, /\/chapter-titles/);
  assert.match(api, /generateMemoirChapterTitles/);
  assert.match(routes, /path="\/memoir"/);
  assert.match(routes, /path="\/memoir\/:year"/);
});

test('living memoir automatically hydrates AI chapter titles online and skips offline', async () => {
  const app = await source('LivingMemoirApp.tsx');
  const annualPage = await readFile(new URL('../src/frontend/src/pages/AnnualRecapPage.jsx', import.meta.url), 'utf8');
  const memoirPage = await readFile(new URL('../src/frontend/src/pages/LivingMemoirPage.jsx', import.meta.url), 'utf8');
  assert.match(app, /chapterTitlesSource\?: "groq" \| "fallback"/);
  assert.match(app, /onGenerateChapterTitles\?:/);
  assert.match(app, /if \(offline \|\| !onGenerateChapterTitles \|\| sourceChapters\.length === 0 \|\| chapterTitlesSource === "groq"\)/);
  assert.match(app, /setChapterTitleOverrides/);
  assert.match(annualPage, /generateMemoirChapterTitles/);
  assert.match(annualPage, /chapterTitlesSource=\{memoirState\.data\.chapterTitlesSource\}/);
  assert.match(memoirPage, /generateMemoirChapterTitles/);
  assert.match(memoirPage, /chapterTitlesSource=\{state\.data\.chapterTitlesSource\}/);
});

test('storybook uses Midnight-Indigo palette, fixes #0005 peeking Lumi, restores StoryModal art, and mirrors reduced motion', async () => {
  const peeking = await source('PeekingLumi.tsx');
  const modal = await source('StoryModal.tsx');
  const css = await source('livingMemoir.css');

  // PeekingLumi IDs, sway/blink, and reducedMotion
  assert.match(peeking, /useId\(\)/);
  assert.doesNotMatch(peeking, /id="pk-/);
  assert.match(peeking, /lm-peek-sway/);
  assert.match(peeking, /lm-peek-eyes/);
  assert.match(peeking, /reducedMotion/);

  // StoryModal art frame, voice strip, and reducedMotion
  assert.match(modal, /MemoirEntryArt/);
  assert.match(modal, /lm-modal-art-frame/);
  assert.match(modal, /lm-voice-strip/);
  assert.match(modal, /reducedMotion/);

  // Distinct Midnight-Indigo & Moonlit-Vellum palette (no leftover forest-green tokens)
  assert.match(css, /\.lm-app-shell\s*\{[\s\S]*?min-height:\s*100vh;/);
  assert.match(css, /#1c2541/i);
  assert.match(css, /#2b3860/i);
  assert.match(css, /#fbfaf6/i);
  assert.match(css, /#e4ba6c/i);
  for (const legacyGreen of ['#22382c', '#243b2e', '#274032', '#182920', '#1d3126']) {
    assert.equal(css.toLowerCase().includes(legacyGreen), false, `Found leftover forest-green token ${legacyGreen}`);
  }

  // #0005 fix: anchored directly to .lm-book-outer-anchor (no fragile calc(50% - 655px) or mid-screen occlusion)
  assert.doesNotMatch(css, /left:\s*calc\(50% - 655px\)/);
  assert.match(css, /\.lm-book-outer-anchor\s*\{[\s\S]*?width:\s*fit-content;/);
  assert.match(css, /\.lm-peek-back\.is-visible\s*\{[\s\S]*?rotate\(-22deg\)/);
  assert.match(css, /\.lm-peek-bubble::after/);
  assert.match(css, /@media \(max-width: 760px\)\s*\{[\s\S]*?\.lm-peek-back,\s*\.lm-peek-paws\s*\{\s*display:\s*none;/);

  // Modal & creation theatre styles + reduced motion parity
  assert.match(css, /\.lm-modal-backdrop/);
  assert.match(css, /\.lm-modal-art-frame/);
  assert.match(css, /@keyframes lmModalIn/);
  assert.match(css, /\.lm-naming-spread/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /html\[data-motion="reduced"\]/);
});

test('memoir progress is scoped, survives mode changes, and clamps stale indices', t => {
  const store = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: k => store.get(k), setItem: (k, v) => store.set(k, v),
  }});
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  saveMemoirProgress('a', 2026, { bookBound: true, stage: 'chapter', activeChapterIdx: 8,
    viewingChapterIdx: 9, unlockedChapterIdx: -1, revealedCountByChapter: [99, 0], walkProgress: 2 });
  saveMemoirProgress('a', 2026, { mode: 'recap', recapSpread: 4 });
  assert.equal(loadMemoirProgress('b', 2026), null);
  assert.equal(loadMemoirProgress('a', 2025), null);
  const saved = loadMemoirProgress('a', 2026);
  assert.equal(saved.recapSpread, 4);
  assert.deepEqual(clampMemoirProgress(saved, [3, 2]), {
    stage: 'chapter', bookBound: true, activeChapterIdx: 1, viewingChapterIdx: 1,
    unlockedChapterIdx: 1, revealedCountByChapter: [3, 1], walkProgress: 1, storyCompleted: false,
  });
  assert.equal(clampMemoirProgress(saved, []).stage, 'toc');
  store.set([...store.keys()][0], '{bad');
  assert.equal(loadMemoirProgress('a', 2026), null);
});

test('offline memoir escapes dynamic text and rejects non-PNG image sources', () => {
  const unsafe = '<script>"x"&</script>';
  const html = buildMemoirHtmlDocument({
    bookTitle: unsafe, recapData: {year: 2026, pagesWritten: 1, subtitle: unsafe,
      persona: {archetype: unsafe, comment: unsafe, signatureTrait: unsafe}},
    imageDataUrls: {bad: 'javascript:alert(1)', ok: 'data:image/png;base64,AAAA'},
    chapters: [{title: unsafe, dateRange: unsafe, tags: [unsafe], arcs: [{
      title: unsafe, caption: unsafe, dateRange: unsafe, imageUrl: 'bad',
      sideStories: [{title: unsafe, date: unsafe, mood: unsafe, fullText: [unsafe], imageUrl: 'ok'}],
    }]}],
  }, {js: '/* bundled reader */', css: ''});
  assert.doesNotMatch(html, /<script>|javascript:/);
  assert.match(html, /&lt;script&gt;&quot;x&quot;&amp;/);
  assert.match(html, /data:image\/png;base64,AAAA&quot;/);
  assert.match(html, /id="memoir-data"/);
});
