import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { navigationMode, shouldGuardLink } from '../src/frontend/src/components/layout/navigation.js';
import { adjacentBookSection, bookTabIndex, bookThickness, turnDirection } from '../src/frontend/src/components/layout/bookPages.js';
import {
  GESTURE_IDLE_MS,
  LINE_DELTA_PX,
  TURN_COOLDOWN_MS,
  WHEEL_THRESHOLD,
  createBookWheelController,
  hasVerticalScrollRegion,
  normalizeWheelDelta,
} from '../src/frontend/src/components/layout/bookWheel.js';
import { handleJournalMethodKey } from '../src/frontend/src/features/journal/journalMethodNavigation.js';

const origin = new URL('https://journal.example/record');
const click = (changes = {}) => ({ button: 0, defaultPrevented: false, ...changes });
const anchor = (href, target = '', download = false) => ({ href, target, hasAttribute: name => name === 'download' && download });

test('floating record visibility is limited to the content routes', () => {
  for (const path of ['/dashboard', '/history', '/reflection', '/memories', '/dashboard/']) {
    assert.equal(navigationMode(path).floatingRecord, true, path);
  }
  for (const path of ['/', '/journal/entry-id', '/settings', '/reflection-chat', '/record', '/record/', '/login', '/register', '/missing', '/journal', '/journal/new', '/journal/new/']) {
    assert.equal(navigationMode(path).floatingRecord, false, path);
  }
});

test('same-tab navigation is guarded without intercepting new tabs, downloads, external links, or content skips', () => {
  assert.equal(shouldGuardLink(click(), anchor('/history'), origin), true);
  assert.equal(shouldGuardLink(click(), anchor('/record?different=1'), origin), true);
  for (const event of [click({ ctrlKey: true }), click({ metaKey: true }), click({ shiftKey: true }),
    click({ altKey: true }), click({ button: 1 }), click({ defaultPrevented: true })]) {
    assert.equal(shouldGuardLink(event, anchor('/history'), origin), false);
  }
  for (const link of [null, anchor('/record#app-content'), anchor('/record'), anchor('https://other.example/'),
    anchor('/history', '_blank'), anchor('/history', '', true)]) {
    assert.equal(shouldGuardLink(click(), link, origin), false);
  }
});

test('journal method arrows activate the adjacent link and stop at either end', () => {
  const selected = [];
  const link = (name, current = false) => ({
    click: () => selected.push(name),
    getAttribute: name => name === 'aria-current' && current ? 'page' : null,
    focus: () => selected.push(`focus-${name}`),
  });
  let links = [link('write', true), link('record')];
  let [write, record] = links;
  const outside = link('outside');
  const navigation = { contains: link => links.includes(link), querySelectorAll: () => links };
  const key = (value, focused, changes = {}) => ({
    key: value, currentTarget: navigation, target: { closest: () => focused }, defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true; }, ...changes,
  });

  const toRecord = key('ArrowRight', write);
  assert.equal(handleJournalMethodKey(toRecord), true);
  assert.equal(toRecord.defaultPrevented, true);
  assert.deepEqual(selected, ['record']);

  write = link('write'); record = link('record', true); links = [write, record];
  const toWrite = key('ArrowLeft', record);
  assert.equal(handleJournalMethodKey(toWrite), true);
  assert.equal(toWrite.defaultPrevented, true);
  assert.deepEqual(selected, ['record', 'write']);

  write = link('write', true); record = link('record'); links = [write, record];
  const toCurrentWrite = key('ArrowLeft', record);
  assert.equal(handleJournalMethodKey(toCurrentWrite), true);
  assert.equal(toCurrentWrite.defaultPrevented, true);
  assert.deepEqual(selected, ['record', 'write', 'focus-write']);

  for (const event of [key('ArrowLeft', write), key('ArrowRight', record), key('ArrowUp', write),
    key('ArrowRight', write, { defaultPrevented: true }), key('ArrowLeft', record, { ctrlKey: true }),
    key('ArrowRight', write, { metaKey: true }), key('ArrowLeft', record, { shiftKey: true }),
    key('ArrowRight', write, { altKey: true }), key('ArrowRight', outside)]) {
    const wasPrevented = event.defaultPrevented;
    assert.equal(handleJournalMethodKey(event), false);
    assert.equal(event.defaultPrevented, wasPrevented);
  }
  assert.deepEqual(selected, ['record', 'write', 'focus-write']);
});

test('book section helpers follow Today, History and Weekly Reflection without wrapping', () => {
  const groups = [
    ['/'],
    ['/history/', '/journal/entry-1', '/journal/day/2026-12-21', '/dashboard'],
    ['/reflection', '/memories', '/reflection-chat', '/reflection-chat/chat-1'],
  ];
  const previous = [null, '/', '/history'];
  const next = ['/history', '/reflection', null];
  for (const [index, paths] of groups.entries()) {
    for (const path of paths) {
      assert.equal(bookTabIndex(path), index, path);
      assert.equal(adjacentBookSection(path, -1), previous[index], path);
      assert.equal(adjacentBookSection(path, 1), next[index], path);
      assert.equal(adjacentBookSection(path, 0), null, path);
    }
  }
  assert.equal(bookTabIndex('/journal/new'), -1);
  assert.equal(bookTabIndex('/record'), -1);
  assert.equal(adjacentBookSection('/journal/new', -1), null);
  assert.equal(adjacentBookSection('/journal/new', 1), '/record');
  assert.equal(adjacentBookSection('/journal/new', 0), null);
  assert.equal(adjacentBookSection('/record', -1), '/journal/new');
  assert.equal(adjacentBookSection('/record', 1), null);
  assert.equal(adjacentBookSection('/record', 0), null);
  assert.equal(turnDirection('/journal/new', '/record'), 'forward');
  assert.equal(turnDirection('/record', '/journal/new'), 'back');
  for (const path of ['/settings', '/login', '/unknown']) {
    assert.equal(bookTabIndex(path), -1, path);
    assert.equal(adjacentBookSection(path, -1), null, path);
    assert.equal(adjacentBookSection(path, 1), null, path);
  }
});

test('bookThickness keeps left and right page stacks equal and stationary across sections', () => {
  const base = bookThickness(0);
  assert.equal(base['--book-lw'], base['--book-rw']);
  assert.deepEqual(bookThickness(2), base);
  assert.deepEqual(bookThickness(6), base);
});

test('normalizeWheelDelta handles pixel, Firefox line, and page delta modes', () => {
  assert.deepEqual(normalizeWheelDelta({ deltaX: 12, deltaY: 48, deltaMode: 0 }, 900), { x: 12, y: 48 });
  assert.deepEqual(normalizeWheelDelta({ deltaX: 0, deltaY: 1, deltaMode: 1 }, 900), { x: 0, y: LINE_DELTA_PX });
  assert.deepEqual(normalizeWheelDelta({ deltaX: 0, deltaY: -1, deltaMode: 2 }, 900), { x: 0, y: -900 });
});

test('hasVerticalScrollRegion detects scrollable ancestors at any scroll position and ignores subpixel or non-scrollable areas', () => {
  const makeNode = (props = {}) => ({
    nodeType: 1,
    parentElement: null,
    scrollTop: 0,
    scrollHeight: 200,
    clientHeight: 200,
    overflowY: 'visible',
    closest: () => null,
    ...props,
  });
  const styleOf = node => ({ overflowY: node.overflowY });

  const book = makeNode();
  const scrollPane = makeNode({ parentElement: book, overflowY: 'auto', scrollHeight: 800, clientHeight: 400, scrollTop: 0 });
  const entryCard = makeNode({ parentElement: scrollPane });
  const textNode = { nodeType: 3, parentElement: entryCard };

  assert.equal(hasVerticalScrollRegion(textNode, book, styleOf), true);
  scrollPane.scrollTop = 200;
  assert.equal(hasVerticalScrollRegion(entryCard, book, styleOf), true);
  scrollPane.scrollTop = 400;
  assert.equal(hasVerticalScrollRegion(entryCard, book, styleOf), true);

  const subpixelPane = makeNode({ parentElement: book, overflowY: 'auto', scrollHeight: 401, clientHeight: 400, scrollTop: 0 });
  const header = makeNode({ parentElement: book, overflowY: 'visible' });
  const horizontalOnly = makeNode({ parentElement: book, overflowY: 'hidden', scrollHeight: 900, clientHeight: 400 });
  const nestedTextarea = makeNode({ parentElement: scrollPane, overflowY: 'scroll', scrollHeight: 600, clientHeight: 200, scrollTop: 0 });

  assert.equal(hasVerticalScrollRegion(makeNode({ parentElement: subpixelPane }), book, styleOf), false);
  assert.equal(hasVerticalScrollRegion(header, book, styleOf), false);
  assert.equal(hasVerticalScrollRegion(makeNode({ parentElement: horizontalOnly }), book, styleOf), false);
  assert.equal(hasVerticalScrollRegion(nestedTextarea, book, styleOf), true);
});

test('book wheel controller turns one section per gesture, respects scrollable regions, overlays, and unsaved guards', () => {
  const makeNode = (props = {}) => ({
    nodeType: 1,
    parentElement: null,
    scrollTop: 0,
    scrollHeight: 200,
    clientHeight: 200,
    overflowY: 'visible',
    closest: () => null,
    contains(node) {
      for (let cur = node; cur; cur = cur.parentElement) if (cur === this) return true;
      return false;
    },
    ...props,
  });

  let openDialog = null;
  const book = makeNode({
    ownerDocument: { defaultView: { innerHeight: 900 }, querySelector: selector => (selector === 'dialog[open]' ? openDialog : null) },
  });
  const header = makeNode({ parentElement: book });
  const entriesScroll = makeNode({ parentElement: book, overflowY: 'auto', scrollHeight: 900, clientHeight: 400, scrollTop: 0 });
  const entryItem = makeNode({ parentElement: entriesScroll });
  const outside = makeNode();

  let currentPath = '/';
  let clock = 1000;
  let allowed = true;
  const navigated = [];
  const confirms = [];
  const controller = createBookWheelController({
    getPath: () => currentPath,
    onNavigate: dest => { navigated.push(dest); currentPath = dest; },
    confirmNavigation: () => { confirms.push(currentPath); clock += 50; return allowed; },
    now: () => clock,
    getStyle: node => ({ overflowY: node.overflowY }),
  });

  const wheel = (target, overrides = {}) => {
    const event = {
      target,
      deltaX: 0,
      deltaY: 50,
      deltaMode: 0,
      defaultPrevented: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      preventDefault() { this.defaultPrevented = true; },
      ...overrides,
    };
    return { handled: controller.handleWheel(event, book), event };
  };

  // Traverse the three primary tabs, one gesture at a time, and stop at Weekly Reflection.
  for (const expected of ['/history', '/reflection']) {
    const res = wheel(header, { deltaY: 1, deltaMode: 1 }); // Firefox line tick
    assert.equal(res.handled, true);
    assert.equal(res.event.defaultPrevented, true);
    assert.equal(currentPath, expected);
    clock += TURN_COOLDOWN_MS + GESTURE_IDLE_MS;
  }
  const atEnd = wheel(header, { deltaY: 60 });
  assert.equal(atEnd.handled, false);
  assert.equal(atEnd.event.defaultPrevented, false);
  assert.equal(currentPath, '/reflection');

  // Traverse back to Today and stop at Today.
  clock += TURN_COOLDOWN_MS + GESTURE_IDLE_MS;
  for (const expected of ['/history', '/']) {
    assert.equal(wheel(header, { deltaY: -40 }).handled, true);
    assert.equal(currentPath, expected);
    clock += TURN_COOLDOWN_MS + GESTURE_IDLE_MS;
  }
  assert.equal(wheel(header, { deltaY: -40 }).handled, false);
  assert.equal(currentPath, '/');

  // Write and Record form a two-page pair (Write on left, Record on right) that never scrolls into other sections.
  currentPath = '/journal/new';
  clock += TURN_COOLDOWN_MS + GESTURE_IDLE_MS;
  assert.equal(wheel(header, { deltaY: -50 }).handled, false);
  assert.equal(currentPath, '/journal/new');
  assert.equal(wheel(header, { deltaY: 50 }).handled, true);
  assert.equal(currentPath, '/record');

  clock += TURN_COOLDOWN_MS + GESTURE_IDLE_MS;
  assert.equal(wheel(header, { deltaY: 50 }).handled, false);
  assert.equal(currentPath, '/record');
  assert.equal(wheel(header, { deltaY: -50 }).handled, true);
  assert.equal(currentPath, '/journal/new');

  // Trackpad burst & sustained inertia: stays on /history even past TURN_COOLDOWN_MS while gaps < GESTURE_IDLE_MS.
  currentPath = '/';
  navigated.length = 0;
  clock += TURN_COOLDOWN_MS + GESTURE_IDLE_MS;
  assert.equal(wheel(header, { deltaY: 40 }).handled, true);
  assert.equal(currentPath, '/history');
  for (let i = 0; i < 6; i++) {
    clock += 100;
    const burst = wheel(header, { deltaY: 40 });
    assert.equal(burst.handled, false);
    assert.equal(burst.event.defaultPrevented, true);
  }
  assert.deepEqual(navigated, ['/history']);

  // Scrollable content (e.g. Journal entries at top, middle, bottom) never turns and never prevents default—even while locked.
  const overEntriesTop = wheel(entryItem, { deltaY: -50 });
  assert.equal(overEntriesTop.handled, false);
  assert.equal(overEntriesTop.event.defaultPrevented, false);
  entriesScroll.scrollTop = 500;
  const overEntriesBottom = wheel(entryItem, { deltaY: 50 });
  assert.equal(overEntriesBottom.handled, false);
  assert.equal(overEntriesBottom.event.defaultPrevented, false);

  // Sub-threshold accumulation, direction reset, horizontal/modifier/outside/overlay ignores.
  clock += TURN_COOLDOWN_MS + GESTURE_IDLE_MS;
  currentPath = '/history';
  assert.equal(wheel(header, { deltaY: WHEEL_THRESHOLD - 10 }).handled, false);
  clock += 20;
  assert.equal(wheel(header, { deltaY: -15 }).handled, false); // reversed: resets accumulation to -15
  clock += 20;
  assert.equal(wheel(header, { deltaY: -20 }).handled, true); // -15 + -20 = -35 crosses threshold
  assert.equal(currentPath, '/');

  clock += TURN_COOLDOWN_MS + GESTURE_IDLE_MS;
  for (const ignored of [
    wheel(outside, { deltaY: 60 }),
    wheel(header, { deltaX: 60, deltaY: 40 }),
    wheel(header, { deltaY: 0 }),
    wheel(header, { deltaY: 60, ctrlKey: true }),
    wheel(header, { deltaY: 60, shiftKey: true }),
    wheel(header, { deltaY: 60, altKey: true }),
    wheel(header, { deltaY: 60, metaKey: true }),
    wheel(header, { deltaY: 60, defaultPrevented: true }),
  ]) {
    assert.equal(ignored.handled, false);
  }
  assert.equal(currentPath, '/');

  openDialog = makeNode();
  assert.equal(wheel(header, { deltaY: 60 }).handled, false);
  openDialog = null;

  const openPopover = makeNode({ parentElement: book, matches: selector => selector === ':popover-open' });
  const popoverItem = makeNode({ parentElement: openPopover, closest: selector => (selector === '[popover]' ? openPopover : null) });
  assert.equal(wheel(popoverItem, { deltaY: 60 }).handled, false);

  // Unsaved-work guard blocks navigation when rejected and locks the gesture.
  currentPath = '/journal/new';
  allowed = false;
  confirms.length = 0;
  clock += TURN_COOLDOWN_MS + GESTURE_IDLE_MS;
  const blocked = wheel(header, { deltaY: 50 });
  assert.equal(blocked.handled, false);
  assert.equal(blocked.event.defaultPrevented, true);
  assert.equal(currentPath, '/journal/new');
  assert.deepEqual(confirms, ['/journal/new']);

  clock += 50;
  const followUp = wheel(header, { deltaY: 50 });
  assert.equal(followUp.handled, false);
  assert.deepEqual(confirms, ['/journal/new']);

  allowed = true;
  clock += TURN_COOLDOWN_MS + GESTURE_IDLE_MS;
  assert.equal(wheel(header, { deltaY: 50 }).handled, true);
  assert.equal(currentPath, '/record');
});

async function loadComponents() {
  const result = await build({
    stdin: { contents: 'export {default as Shell} from "./AppShell.jsx"; export {default as Sidebar} from "./Sidebar.jsx"; export {default as Floating} from "./FloatingRecordButton.jsx";',
      resolveDir: fileURLToPath(new URL('../src/frontend/src/components/layout/', import.meta.url)), loader: 'jsx' },
    bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external', jsx: 'automatic',
    define: { 'import.meta.env': '{}' },
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
  return module.exports;
}
const components = loadComponents();
const render = (Component, props = {}, path = '/') => renderToStaticMarkup(React.createElement(MemoryRouter,
  { initialEntries: [path] }, React.createElement(Component, props)));

test('navigation drawer lists every destination with working links, accessible names, and a close control', async () => {
  const { Sidebar } = await components;
  const html = render(Sidebar);
  assert.match(html, /aria-label="Close navigation"/);
  assert.doesNotMatch(html, /Expand navigation|aria-pressed/);
  assert.match(html, /aria-label="Main navigation"/);
  for (const [label, path] of [['Today', '/'], ['History', '/history'], ['Weekly Reflection', '/reflection']]) {
    assert.match(html, new RegExp(`aria-label="${label}"`));
    assert.ok(html.includes(`href="${path}"`));
  }
  assert.match(html, /aria-label="Weekly Reflection"/);
  assert.doesNotMatch(html, /Moments in Pixels|aria-label="Journey"|sidebar-nested|<ul aria-label=/);
  assert.match(html, /d="M3 15h5v-4h5v5h4v5M8 3v5h6V3"/);
  assert.match(html, /sidebar-create/);
  assert.doesNotMatch(html, /soon|aria-disabled="true"|tabindex="-1"/);
  assert.match(html, /d="M9 2h6l1 3 2 1 3-1 1 4-2 2v2l2 2-1 4-3-1-2 1-1 3H9l-1-3-2-1-3 1-1-4 2-2v-2l-2-2 1-4 3 1 2-1z"/);
  assert.match(html, /circle cx="12" cy="12" r="3"/);
  assert.doesNotMatch(html, /M12 2v3m0 14v3M2 12h3m14 0h3/);
});

test('sidebar highlights exactly one route, including History for a journal detail', async () => {
  const { Sidebar } = await components;
  for (const [path, label] of [['/', 'Today'], ['/dashboard', 'History'], ['/history', 'History'],
    ['/journal/id', 'History'], ['/journal/new', 'New Journal'], ['/record', 'New Journal'], ['/reflection', 'Weekly Reflection'], ['/reflection-chat/abc', 'Weekly Reflection'], ['/reflection?section=pixels', 'Weekly Reflection'], ['/settings', 'Settings']]) {
    const html = render(Sidebar, {}, path);
    assert.equal((html.match(/aria-current="page"/g) || []).length, 1, path);
    const active = html.match(/<(?:a|button)[^>]*aria-current="page"[^>]*>/)?.[0];
    assert.ok(active?.includes(`aria-label="${label}"`), active);
  }
});

test('floating control links directly to the preferred method and exposes the shared chooser', async () => {
  const { Floating } = await components;
  const html = render(Floating);
  assert.match(html, /aria-label="New Journal"/);
  assert.match(html, /aria-haspopup="dialog"/);
  assert.match(html, /href="\/journal\/new"/);
  assert.match(html, /href="\/record"/);
  assert.equal((html.match(/<a /g) || []).length, 3);
  assert.match(html, /class="floating-record"[^>]*href="\/record"/);
  assert.match(html, /aria-label="Choose journaling method"/);
  assert.doesNotMatch(html, /<audio|<textarea/);
});

test('layout routes render one floating control where needed, Record inside the book, and shell-free auth pages', async () => {
  const { Shell } = await components;
  for (const path of ['/', '/dashboard', '/history', '/journal/id', '/memories', '/reflection', '/record', '/login', '/register']) {
    const routes = React.createElement(Routes, {},
      React.createElement(Route, { element: React.createElement(Shell) },
        ...['/', '/dashboard', '/history', '/journal/:id', '/memories', '/reflection', '/record'].map(route => React.createElement(Route,
          { key: route, path: route, element: React.createElement('main', {}, `Content ${path}`) }))),
      ...['/login', '/register'].map(route => React.createElement(Route,
        { key: route, path: route, element: React.createElement('main', {}, 'Authentication') })));
    const html = renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: [path] }, routes));
    assert.equal((html.match(/class="floating-record"/g) || []).length, navigationMode(path).floatingRecord ? 1 : 0, path);
    if (['/login', '/register'].includes(path)) {
      assert.doesNotMatch(html, /app-shell|Main navigation/);
    } else {
      assert.match(html, /Skip to content/);
      assert.ok(html.includes(`Content ${path}`));
      assert.match(html, /<div class="book"[^>]*>[\s\S]*<div class="book-spread">/);
      assert.doesNotMatch(html, /class="book-tabs"/);
      assert.doesNotMatch(html, /aria-label="Expand navigation"|app-shell-record/);
    }
  }
});
