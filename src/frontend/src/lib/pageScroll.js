export function pageScroller() {
  const document = globalThis.document;
  if (!document) return null;
  const spread = document.querySelector('.book-spread');
  if (spread && getComputedStyle(spread).overflowY !== 'visible') return spread;
  return document.querySelector('.book-right .book-scroll') || document.scrollingElement || document.documentElement;
}

export function pageScrollTop() {
  return pageScroller()?.scrollTop || 0;
}

export function scrollPageTo(top) {
  pageScroller()?.scrollTo(0, top);
}

export function pageContent(scroller) {
  const document = globalThis.document;
  if (scroller?.matches?.('.book-spread')) return [...scroller.querySelectorAll('.book-page')];
  if (scroller?.matches?.('.book-scroll')) return [...scroller.children];
  return [document?.getElementById('app-content')].filter(Boolean);
}
