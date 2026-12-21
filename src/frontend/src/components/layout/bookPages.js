const SECTIONS = [
  { test: path => path === '/', title: 'Today' },
  { test: path => path === '/journal/new' || path === '/record', title: 'A new page' },
  { test: path => path === '/history', title: 'Your journal' },
  { test: path => /^\/journal\//.test(path), title: 'A saved page' },
  { test: path => path === '/dashboard', title: 'Journey' },
  { test: path => path === '/reflection' || path === '/memories', title: 'Weekly recap' },
  { test: path => /^\/reflection-chat(?:\/|$)/.test(path), title: 'Reflection Chat' },
  { test: path => path === '/settings', title: 'Settings' },
];

export const BOOK_LENGTH = SECTIONS.length;

export const BOOK_TABS = [
  { to: '/', label: 'Today', tone: 'sage' },
  { to: '/history', label: 'Journal', tone: 'butter' },
  { to: '/dashboard', label: 'Journey', tone: 'rose' },
  { to: '/reflection', label: 'Weekly recap', tone: 'lavender' },
  { to: '/reflection-chat', label: 'Chat', name: 'Reflection Chat', tone: 'sky' },
  { to: '/settings', label: 'Settings', tone: 'paper' },
];

export function bookTabIndex(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return 0;
  if (path === '/history' || path === '/journal/new' || path === '/record' || /^\/journal\//.test(path)) return 1;
  if (path === '/dashboard') return 2;
  if (path === '/reflection' || path === '/memories') return 3;
  if (/^\/reflection-chat(?:\/|$)/.test(path)) return 4;
  if (path === '/settings') return 5;
  return -1;
}

export function adjacentBookSection(pathname, step) {
  const index = bookTabIndex(pathname);
  if (index < 0 || !step) return null;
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

export function bookThickness(order) {
  const left = Math.round(3 + order * 1.6), right = Math.max(3, Math.round(16 - order * 1.6));
  const deepest = Math.max(left, right) * 2 + 1;
  return {
    '--book-left-stack': stack(left, -1), '--book-right-stack': stack(right, 1),
    '--book-lw': `${left * 2 + 1}px`, '--book-rw': `${right * 2 + 1}px`, '--book-rb': `${(deepest * .4).toFixed(1)}px`,
  };
}
