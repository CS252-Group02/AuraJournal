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
  history.replaceState({usr:{fromJourney:true},key:'journey-test',idx:0}, '', location.href);
  const key = 'aurajournal:memoir-progress:v1:reader:' + new Date().getFullYear();
  const titleKey = 'storybook-title:' + new Date().getFullYear();
  if (localStorage.getItem(titleKey) === null) localStorage.setItem(titleKey, 'Book');
  const savedTitle = localStorage.getItem(titleKey);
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
  const data = {savedTitle: savedTitle === 'null' ? null : savedTitle, recap: {year: new Date().getFullYear(), subtitle: 'Year', pagesWritten: 2,
    persona: {archetype: 'Reader', comment: 'Test', signatureTrait: 'Careful'}, recommendedTitles: []},
    chapters: ['I','II'].map(roman => ({id: roman, roman, title: 'Chapter ' + roman,
      dateRange: 'Jan', entryCount: 1, theme: 'spring', palette: ['#fff','#eee','#abc'],
      tags: ['Test'], pathD: 'M780 400 Q660 415 600 310', arcs: [arc]}))};
  window.memoirData = data;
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
    if (path.endsWith('/title') && opts?.method === 'DELETE') {
      localStorage.setItem(titleKey, 'null');
      data.savedTitle = null;
      return new Response(null, {status:204});
    }
    if (path.endsWith('/title') && opts?.method === 'POST') {
      data.savedTitle = JSON.parse(opts.body).title;
      localStorage.setItem(titleKey, data.savedTitle);
      return Response.json({title:data.savedTitle});
    }
    return Response.json(path === '/api/auth/me' ? {id:'reader',email:'user@example.test'} :
      path.startsWith('/api/memoir/') ? data : {});
  };
  HTMLAnchorElement.prototype.click = async function() {
    if (this.download) window.exported = await (await original(this.href)).text();
  };
}

test('yearbook title suggestions keep a custom choice and landing names account creation', {skip: !process.env.BROWSER_BIN, timeout: 90000}, async t => {
  const server = await createServer({root: resolve('src/frontend'), logLevel: 'error',
    server: {host: '127.0.0.1', port: 0}});
  await server.listen();
  t.after(() => server.close());
  const browser = await launchBrowser(process.env.BROWSER_BIN);
  t.after(() => browser.close());
  const {call, evaluate, waitFor} = browser;
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await call('Page.addScriptToEvaluateOnNewDocument', {source: `(${fixture.toString()})();
    localStorage.removeItem('aurajournal:memoir-progress:v1:reader:' + new Date().getFullYear());
    memoirData.savedTitle = null;
    memoirData.recap.recommendedTitles = ['A Walk to the Library', 'My Journal', 'Pages from This Year'];
    const originalFetch = fetch;
    window.titleRequests = 0;
    window.fetch = (url, options) => {
      if (new URL(url, location.href).pathname.endsWith('/title-suggestions')) {
        titleRequests++;
        return new Promise(resolve => {
          window.releaseTitles = () => resolve(Response.json({titles:['Between Library Shelves', 'Walks After Class', 'Quiet Evenings']}));
        });
      }
      return originalFetch(url, options);
    };`});
  await call('Emulation.setDeviceMetricsOverride', {width: 390, height: 850, deviceScaleFactor: 1, mobile: true});
  await call('Page.navigate', {url: origin + '/welcome'});
  await waitFor("document.querySelector('.aj-hero-description')");
  assert.equal(await evaluate("document.querySelector('.aj-nav a[href=\"/register\"]').textContent.trim()"), 'Create account');
  assert.match(await evaluate("document.querySelector('.aj-hero-description').textContent"), /private journal/);
  assert.equal(await evaluate('titleRequests'), 0);
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
  await call('Emulation.setDeviceMetricsOverride', {width: 1440, height: 900, deviceScaleFactor: 1, mobile: false});
  await call('Page.navigate', {url: origin + '/memoir/' + new Date().getFullYear()});
  await waitFor("document.querySelector('.lm-title-input') && window.releaseTitles");
  assert.equal(await evaluate("document.querySelector('.lm-title-input').value"), 'A Walk to the Library');
  await evaluate(`(() => {
    const input = document.querySelector('.lm-title-input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'My own title');
    input.dispatchEvent(new Event('input', {bubbles: true}));
  })()`);
  await evaluate('releaseTitles()');
  await waitFor("document.querySelector('.lm-title-choice').textContent.includes('Between Library Shelves')");
  assert.equal(await evaluate('titleRequests'), 1);
  assert.equal(await evaluate("document.querySelector('.lm-title-input').value"), 'My own title');
  await evaluate("document.querySelector('.lm-more-titles-btn').click()");
  assert.equal(await evaluate("document.querySelector('.lm-title-input').value"), 'My own title');
});

test('resume, auto-advance, complete, export and return to recap', {skip: !process.env.BROWSER_BIN}, async t => {
  const server = await createServer({root: resolve('src/frontend'), logLevel:'error',
    server:{host:'127.0.0.1',port:0}});
  await server.listen();
  t.after(() => server.close());
  const browser = await launchBrowser(process.env.BROWSER_BIN);
  t.after(() => browser.close());
  const {call, waitFor, evaluate} = browser;
  await call('Emulation.setEmulatedMedia', {features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await call('Page.addScriptToEvaluateOnNewDocument', {source: `(${fixture.toString()})()`});
  await call('Page.navigate', {url: `http://127.0.0.1:${server.httpServer.address().port}/recap/${new Date().getFullYear()}`});
  await waitFor('document.querySelector(".lm-storybook-prompt[open]")');
  assert.equal(await evaluate('document.querySelector(".lm-storybook-prompt-actions .lm-btn-primary")?.textContent.trim()'), 'Continue Storybook →');
  const promptPrimaryStyle = await evaluate(`(() => {
    const style = getComputedStyle(document.querySelector('.lm-storybook-prompt-actions .lm-btn-primary'));
    return {color: style.color, backgroundImage: style.backgroundImage};
  })()`);
  assert.equal(promptPrimaryStyle.color, 'rgb(255, 250, 240)');
  assert.match(promptPrimaryStyle.backgroundImage, /linear-gradient/);
  await evaluate('document.querySelector(".lm-storybook-prompt-actions .lm-btn-primary").click()');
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
  assert.deepEqual(await evaluate(`(() => {
    const speed = document.querySelector('.lm-story-speed-control input');
    return {min: speed.min, max: speed.max, step: speed.step, value: speed.value, valueText: speed.getAttribute('aria-valuetext')};
  })()`), {min: '0.5', max: '3', step: '0.1', value: '1', valueText: '1×'});
  await evaluate('document.querySelector(".lm-story-bar-actions .lm-btn-primary").click()');
  await waitFor('document.querySelector("dialog[open]")');
  await evaluate('document.querySelector("dialog .lm-btn-primary").click()');
  await waitFor('window.exported');
  const html = await evaluate('window.exported');
  assert.match(html, /&lt;private&gt;/);
  assert.match(html, /data:image\/png;base64,/);
  assert.doesNotMatch(html, /\/api\/entries/);
  assert.doesNotMatch(html, /VITE_API_URL|\/title-suggestions/);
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
  const activeChapter = await evaluate('progress().activeChapterIdx');
  await evaluate('document.querySelectorAll(".lm-bm-tab")[0].click()');
  await waitFor('document.querySelector(".lm-storybook-cover")');
  assert.equal(await evaluate('document.querySelectorAll(".lm-storybook-cover-layout .lm-btn-ghost").length'), 1);
  assert.equal(await evaluate('Boolean(document.querySelector(".lm-storybook-cover-layout .lm-btn-primary"))'), false);
  await evaluate('document.querySelector(".lm-storybook-cover-rename-button").click()');
  await waitFor('document.querySelector("#lm-cover-title")');
  await evaluate(`(() => {
    const input = document.querySelector('#lm-cover-title');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Renamed Book');
    input.dispatchEvent(new Event('input', {bubbles:true}));
  })()`);
  await evaluate('document.querySelector(".lm-cover-rename [type=submit]").click()');
  await waitFor('document.querySelector(".lm-storybook-cover") && !document.querySelector("#lm-cover-title")');
  assert.equal(await evaluate('progress().activeChapterIdx'), activeChapter);
  assert.equal(await evaluate('memoirData.savedTitle'), 'Renamed Book');
  await evaluate('document.querySelector(".lm-storybook-cover").click()');
  await waitFor('document.querySelector(".lm-map-world")');
  await evaluate('document.querySelector(".lm-reader-topbar .lm-btn-primary").click()');
  const activeChapterRoman = ['I', 'II'][activeChapter];
  await waitFor(`document.querySelector(".lm-story-chapter-label")?.textContent.includes("Chapter ${activeChapterRoman}")`);
  const base = `http://127.0.0.1:${server.httpServer.address().port}`;
  await evaluate('document.querySelector(".lm-reader-topbar button").click()');
  await call('Page.navigate', {url: base + `/recap/${new Date().getFullYear()}`});
  await waitFor('document.querySelector(".lm-storybook-prompt[open]")');
  assert.equal(await evaluate('Boolean(document.querySelector(".lm-storybook-prompt-recap"))'), false);
  await evaluate('document.querySelector(".lm-storybook-prompt-actions .lm-btn-ghost").click()');
  await waitFor('document.querySelector(".aj-recap__cover")');
  assert.equal(await evaluate('memoirData.savedTitle'), null);
  assert.equal(await evaluate('Boolean(document.querySelector(".aj-recap__play-btn"))'), false);
  assert.equal(await evaluate('Boolean(document.querySelector(".aj-recap__progress[role=progressbar]"))'), true);
  await evaluate('document.querySelector(".aj-recap__cover").click()');
  await waitFor('document.querySelector(".aj-recap__book")?.getAttribute("aria-label") === "Annual recap spread 1 of 4"');
  await waitFor('progress().recapElapsedMs > 250');
  assert.ok(Number.parseFloat(await evaluate('document.querySelectorAll(".aj-recap__progress .lm-story-seg-fill")[1].style.width')) > 0);
  await new Promise(resolve => setTimeout(resolve, 10100));
  await waitFor('document.querySelector(".aj-recap__book")?.getAttribute("aria-label") === "Annual recap spread 2 of 4"');
  assert.equal(await evaluate('Boolean(document.querySelector(".lm-replay-books"))'), false);
  for (const spread of [3]) {
    await evaluate("document.querySelector('[aria-label=\"Next spread\"]').click()");
    await waitFor(`document.querySelector('.aj-recap__book')?.getAttribute('aria-label') === 'Annual recap spread ${spread} of 4'`);
  }
  await new Promise(resolve => setTimeout(resolve, 1200));
  const savedElapsed = await evaluate('progress().recapElapsedMs');
  assert.ok(savedElapsed >= 1000);
  await call('Page.reload');
  await waitFor('document.querySelector(".lm-storybook-prompt[open]")');
  assert.equal(await evaluate('document.querySelector(".lm-storybook-prompt-actions .lm-btn-primary")?.textContent.trim()'), 'Continue Annual Recap →');
  await evaluate('document.querySelector(".lm-storybook-prompt-actions .lm-btn-primary").click()');
  await waitFor('document.querySelector(".aj-recap__book")?.getAttribute("aria-label") === "Annual recap spread 3 of 4"');
  assert.ok(await evaluate('progress().recapElapsedMs') >= savedElapsed);
  assert.ok(Number.parseFloat(await evaluate('document.querySelectorAll(".aj-recap__progress .lm-story-seg-fill")[3].style.width')) > 0);
  await evaluate("document.querySelector('[aria-label=\"Next spread\"]').click()");
  await waitFor('document.querySelector(".aj-recap__book")?.getAttribute("aria-label") === "Annual recap spread 4 of 4"');
  assert.equal(await evaluate('document.querySelector(".aj-recap__invite-cta")?.textContent.trim()'), 'Name Your Storybook →');
  await evaluate('document.querySelector(".aj-recap__invite-cta").click()');
  await waitFor('document.querySelector(".lm-naming-spread")');
  assert.equal(await evaluate('memoirData.savedTitle'), null);

  await evaluate('document.querySelector(".lm-reader-topbar button").click()');
  await call('Page.navigate', {url: base + `/recap/${new Date().getFullYear()}`});
  await waitFor('document.querySelector(".lm-storybook-prompt[open]")');
  await evaluate('document.querySelector(".lm-storybook-prompt-actions .lm-btn-ghost").click()');
  await waitFor('document.querySelector(".aj-recap__cover")');
  assert.deepEqual(await evaluate(`(() => {
    const state = progress();
    return {mode: state.mode, recapSpread: state.recapSpread, activeChapterIdx: state.activeChapterIdx,
      stage: state.stage, bookBound: state.bookBound, storyCompleted: state.storyCompleted};
  })()`), {mode: 'recap', recapSpread: 0, activeChapterIdx: 0, stage: 'creation', bookBound: false, storyCompleted: false});

  const firstVisitYear = new Date().getFullYear() + 1;
  await call('Page.navigate', {url: base + `/recap/${firstVisitYear}`});
  await waitFor('document.querySelector(".aj-recap__cover")');
  assert.equal(await evaluate('Boolean(document.querySelector(".lm-storybook-prompt"))'), false);
  await call('Page.reload');
  await waitFor('document.querySelector(".lm-storybook-prompt[open]")');
  assert.equal(await evaluate('document.querySelector(".lm-storybook-prompt-actions .lm-btn-primary")?.textContent.trim()'), 'Continue Annual Recap →');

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
