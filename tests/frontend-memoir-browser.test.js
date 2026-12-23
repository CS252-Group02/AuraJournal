import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { launchBrowser } from './helpers/browser.js';

function fixture() {
  if (location.protocol === 'file:') return;
  const key = 'aurajournal:memoir-progress:v1:reader:' + new Date().getFullYear();
  window.progress = () => JSON.parse(localStorage.getItem(key));
  if (!progress()) localStorage.setItem(key, JSON.stringify({
    version: 1, updatedAt: Date.now(), mode: 'storybook', recapSpread: 4,
    stage: 'chapter', bookBound: true, activeChapterIdx: 0, viewingChapterIdx: 0,
    unlockedChapterIdx: 0, revealedCountByChapter: [1, 0], walkProgress: .97, storyCompleted: false,
  }));
  const imageUrl = '/api/entries/11111111-1111-4111-8111-111111111111/pixel-art/content';
  const story = {id: 'a', date: 'January', title: 'Page', excerpt: 'Text', fullText: ['<private>'],
    mood: 'Quiet', sceneType: 'wandering', imageUrl, dx: 20, dy: 10};
  const arc = {id: 'arc', index: 0, title: 'Trail', dateRange: 'Jan', caption: 'Start',
    sceneType: 'wandering', imageUrl, pathT: 1, x: 600, y: 310, cardX: 330, cardY: 168,
    tiltDeg: 0, density: 'quiet', totalEntries: 1, heroStory: story, sideStories: [story]};
  const data = {savedTitle: 'Book', recap: {year: new Date().getFullYear(), subtitle: 'Year', pagesWritten: 2,
    persona: {archetype: 'Reader', comment: 'Test', signatureTrait: 'Careful'}, recommendedTitles: []},
    chapters: ['I','II'].map(roman => ({id: roman, roman, title: 'Chapter ' + roman,
      dateRange: 'Jan', entryCount: 1, theme: 'spring', palette: ['#fff','#eee','#abc'],
      tags: ['Test'], pathD: 'M780 400 Q660 415 600 310', arcs: [arc]}))};
  // The second waypoint lies at 98.5% of the line, not at the server hint of 2/3.
  data.chapters[0].pathD = 'M100 310 L1085 310 L1100 310';
  data.chapters[0].arcs = [100, 1085, 1100].map((x, i) => ({
    ...arc, id: 'arc' + i, x, cardX: 200 + i * 300, pathT: (i + 1) / 3,
  }));
  const original = window.fetch;
  window.fetch = async (url, opts) => {
    const path = new URL(url, location.href).pathname;
    if (!path.startsWith('/api/')) return original(url, opts);
    if (path === imageUrl) {
      const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
      return new Response(Uint8Array.from(atob(png), c => c.charCodeAt(0)), {headers:{'Content-Type':'image/png'}});
    }
    return Response.json(path === '/api/auth/me' ? {id:'reader',email:'user@example.test'} :
      path.startsWith('/api/memoir/') ? data : {});
  };
  HTMLAnchorElement.prototype.click = async function() {
    if (this.download) window.exported = await (await original(this.href)).text();
  };
}

test('resume, auto-advance, complete, export and return to recap', {skip: !process.env.BROWSER_BIN}, async t => {
  const server = await createServer({root: resolve('src/frontend'), logLevel:'error',
    server:{host:'127.0.0.1',port:0}});
  await server.listen();
  t.after(() => server.close());
  const browser = await launchBrowser(process.env.BROWSER_BIN);
  t.after(() => browser.close());
  const {call, waitFor, evaluate} = browser;
  await call('Emulation.setEmulatedMedia', {features:[]});
  await call('Page.addScriptToEvaluateOnNewDocument', {source: `(${fixture.toString()})()`});
  await call('Page.navigate', {url: `http://127.0.0.1:${server.httpServer.address().port}/recap/${new Date().getFullYear()}`});
  await waitFor('document.querySelector(".lm-map-world .lm-map-spine-gutter")');
  await waitFor('document.querySelector(".lm-entry-photo")?.naturalWidth === 1');
  await waitFor('document.querySelectorAll(".lm-arc-overview-card[hidden] img").length === 2');
  const arrivalX = await evaluate(`new Promise(resolve => {
    const card = document.querySelectorAll(".lm-arc-overview-card")[1];
    const observer = new MutationObserver(() => {
      observer.disconnect();
      resolve(parseFloat(document.querySelector(".lm-map-lumi").style.left));
    });
    observer.observe(card, {attributes:true, attributeFilter:["hidden"]});
  })`);
  assert.ok(arrivalX >= 1084.9 && arrivalX <= 1087.2, 'reveal on crossing frame at ' + arrivalX);
  await waitFor('progress().activeChapterIdx === 1');
  assert.ok(await evaluate('progress().walkProgress < .2'));
  await evaluate('document.querySelector(".lm-story-bar-actions .lm-btn-primary").click()');
  await waitFor('document.querySelector("dialog[open]")');
  await evaluate('document.querySelector("dialog .lm-btn-primary").click()');
  await waitFor('window.exported');
  const html = await evaluate('window.exported');
  assert.match(html, /&lt;private&gt;/);
  assert.match(html, /data:image\/png;base64,/);
  assert.doesNotMatch(html, /\/api\/entries/);
  await evaluate('document.querySelectorAll(".lm-bm-tab")[1].click()');
  await waitFor('document.querySelector(".lm-toc-spread")?.innerText.includes("Export HTML")');
  await evaluate('document.querySelectorAll(".lm-bm-tab")[2].click()');
  await waitFor('document.querySelector(".lm-arc-card-art img")');
  await evaluate('document.querySelector(".lm-arc-card-art").closest("button").click()');
  await waitFor('document.querySelector(".lm-poi-thumb img")');
  assert.ok(await evaluate(`(() => {
    const world = document.querySelector('.lm-map-world').getBoundingClientRect();
    const spine = document.querySelector('.lm-map-spine-gutter').getBoundingClientRect();
    return Math.abs(world.left + world.width/2 - spine.left - spine.width/2) < 1;
  })()`));
  await new Promise(resolve => setTimeout(resolve, 5100));
  assert.equal(await evaluate('Boolean(document.querySelector(".lm-peek-bubble.is-visible"))'), false);
  await evaluate('document.querySelector(".lm-bm-tab").click()');
  await waitFor('progress().mode === "recap" && progress().recapSpread === 4');
  await call('Page.reload');
  await waitFor('document.querySelector(".aj-recap") && !document.querySelector(".lm-map-world")');

  const base = `http://127.0.0.1:${server.httpServer.address().port}`;
  await call('Page.navigate', {url: base + '/recap'});
  await waitFor('document.querySelector(".lm-replay-books")');
  await evaluate('document.querySelector(".lm-volume-recap").click()');
  await waitFor('progress().recapSpread === 1 && !progress().storyCompleted && document.querySelector(".aj-recap")');
  await call('Page.navigate', {url: base + '/recap'});
  await waitFor('document.querySelector(".lm-replay-books")');
  await evaluate('document.querySelector(".lm-volume:last-child").click()');
  await waitFor('progress().stage === "creation" && document.querySelector(".lm-app-shell input")');

  const directory = await mkdtemp(resolve(tmpdir(), 'memoir-offline-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const file = resolve(directory, 'storybook.html');
  await writeFile(file, html);
  await call('Network.emulateNetworkConditions', {offline:true, latency:0, downloadThroughput:0, uploadThroughput:0});
  await call('Page.navigate', {url: pathToFileURL(file).href});
  await waitFor('document.querySelector(".lm-offline-cover button")');
  await evaluate('document.querySelector(".lm-offline-cover button").click()');
  await waitFor('document.querySelector(".lm-toc-thumb img")?.naturalWidth === 1');
  await evaluate('document.querySelector(".lm-toc-card").click()');
  await waitFor('document.querySelector(".lm-arc-overview-card")');
  await evaluate('document.querySelector(".lm-arc-overview-card").click()');
  await waitFor('document.querySelector(".lm-poi-pin")');
  await evaluate('document.querySelector(".lm-poi-pin").click()');
  await waitFor('document.querySelector(".lm-story-card")?.textContent.includes("<private>")');
  await evaluate('document.querySelector(".lm-close-btn").click()');
  await evaluate('document.querySelector(".lm-bm-tab:last-child").click()');
  await waitFor('document.querySelector(".lm-story-chapter-label")?.textContent.includes("Chapter II")');
});
