// Only application routes and their browsing parameters can be continued.
// Unknown parameters (including nested return URLs and private payloads) are dropped.
const PARAMETERS = {
  '/': [], '/history': ['q', 'start', 'end', 'sort', 'filter', 'category', 'view', 'month', 'date'],
  '/dashboard': ['month', 'date'], '/reflection': ['week', 'section', 'discuss', 'question'],
  '/memories': ['week'], '/record': ['draft'], '/journal/new': ['date'], '/settings': [],
};
const ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;

export function internalDestination(value) {
  if (typeof value !== 'string' || value.length > 65536 || !value.startsWith('/') ||
      value.startsWith('//') || /[\\\s\u0000-\u001f\u007f]/.test(value) || /%(?![0-9a-f]{2})/i.test(value)) return null;
  let url;
  try { decodeURI(value); url = new URL(value, 'https://aurajournal.invalid'); } catch { return null; }
  // Reject normalization tricks instead of interpreting them as a different route.
  const rawPath = value.split(/[?#]/)[0];
  if (url.origin !== 'https://aurajournal.invalid' || url.pathname !== rawPath || /%/.test(rawPath)) return null;
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const day = /^\/journal\/day\/(\d{4}-\d{2}-\d{2})$/.exec(path);
  const entry = /^\/journal\/([^/]+)$/.exec(path);
  const chat = /^\/reflection-chat(?:\/([^/]+))?$/.exec(path);
  const keys = day ? ['entry', 'discuss'] : PARAMETERS[path] || ((entry && ID.test(entry[1])) || (chat && (!chat[1] || ID.test(chat[1]))) ? ['discuss'] : null);
  if (!keys) return null;
  const params = new URLSearchParams();
  for (const [key, item] of url.searchParams) {
    if (!keys.includes(key) || params.has(key) || item.length > (key === 'q' ? 10000 : 160) || /[\u0000-\u001f\u007f]/.test(item)) continue;
    if (key === 'draft' && !/^record:[a-zA-Z0-9_-]{1,128}$/.test(item)) continue;
    if (key === 'section' && item !== 'pixels') continue;
    params.set(key, item);
  }
  const query = params.toString();
  const hash = path === '/reflection' && url.hash === '#pixel-memories-heading' ? url.hash : '';
  return path + (query ? `?${query}` : '') + hash;
}

export function locationDestination(location) {
  return internalDestination(`${location.pathname}${location.search || ''}${location.hash || ''}`);
}
