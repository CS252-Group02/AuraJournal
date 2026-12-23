const SECTIONS = [
  { test: path => path === '/', title: 'Today' },
  { test: path => path === '/journal/new', title: 'A new page' },
  { test: path => path === '/record', title: 'A new page' },
  { test: path => path === '/history', title: 'History' },
  { test: path => /^\/journal\//.test(path), title: 'A saved page' },
  { test: path => path === '/dashboard', title: 'History' },
  { test: path => path === '/reflection' || path === '/memories', title: 'Weekly Reflection' },
  { test: path => /^\/reflection-chat(?:\/|$)/.test(path), title: 'Reflection Chat' },
  { test: path => path === '/settings', title: 'Settings' },
];

export const BOOK_LENGTH = SECTIONS.length;

export const CREATION_PAGES = ['/journal/new', '/record'];

export const BOOK_TABS = [
  { to: '/', label: 'Today', icon: 'main', tone: 'sage' },
  { to: '/history', label: 'History', icon: 'history', tone: 'butter' },
  { to: '/reflection', label: 'Reflect', name: 'Weekly Reflection', icon: 'pixels', tone: 'lavender' },
];

export const RECAP_TAB = { to: '/recap', label: 'Recap', name: 'Annual Recap', tone: 'wrapped' };

export function bookTabIndex(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return 0;
  if (path === '/journal/new' || path === '/record') return -1;
  if (path === '/history' || path === '/dashboard' || /^\/journal\//.test(path)) return 1;
  if (path === '/reflection' || path === '/memories' || /^\/reflection-chat(?:\/|$)/.test(path)) return 2;
  return -1;
}

export function adjacentBookSection(pathname, step) {
  if (!step) return null;
  const path = pathname.replace(/\/+$/, '') || '/';
  const creationIndex = CREATION_PAGES.indexOf(path);
  if (creationIndex >= 0) {
    return CREATION_PAGES[creationIndex + (step > 0 ? 1 : -1)] || null;
  }
  const index = bookTabIndex(path);
  if (index < 0) return null;
  const next = index + (step > 0 ? 1 : -1);
  return BOOK_TABS[next]?.to || null;
}

export function pageNumber(pathname) {
  return bookSection(pathname).order * 12 + 1;
}

export function bookSection(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/';
  const order = SECTIONS.findIndex(section => section.test(path));
  if (order < 0) return { order: BOOK_LENGTH, title: 'AuraJournal' };
  return { order, title: SECTIONS[order].title };
}

export function turnDirection(from, to) {
  if (from === to) return 'none';
  const before = bookSection(from).order, after = bookSection(to).order;
  if (after !== before) return after > before ? 'forward' : 'back';
  const depth = path => path.split('/').filter(Boolean).length;
  return depth(to) < depth(from) ? 'back' : 'forward';
}

function stack(pages, side) {
  const layers = Array.from({ length: pages * 2 }, (_, index) => {
    const step = index + 1, tone = index % 2 ? 'var(--book-edge)' : 'var(--book-gap)';
    return `${side * step}px ${(step * .4).toFixed(1)}px 0 ${tone}`;
  });
  const last = pages * 2 + 1;
  layers.push(`${side * last}px ${(last * .4).toFixed(1)}px 0 var(--book-rim)`);
  return layers.join(', ');
}

const FIXED_PAGES = 6;
const FIXED_DEPTH = FIXED_PAGES * 2 + 1;
const FIXED_THICKNESS = Object.freeze({
  '--book-left-stack': stack(FIXED_PAGES, -1),
  '--book-right-stack': stack(FIXED_PAGES, 1),
  '--book-lw': `${FIXED_DEPTH}px`,
  '--book-rw': `${FIXED_DEPTH}px`,
  '--book-rb': `${(FIXED_DEPTH * .4).toFixed(1)}px`,
});

export function bookThickness() {
  return FIXED_THICKNESS;
}
