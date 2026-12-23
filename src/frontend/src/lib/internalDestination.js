import { SCENIC_THEMES } from '../features/scenic-record/scenicThemes.js';
import { parseDateKey } from './localDate.js';

// Only application routes and their browsing parameters can be continued.
// Unknown parameters (including nested return URLs and private payloads) are dropped.
const PARAMETERS = {
  '/': [], '/history': ['q', 'start', 'end', 'sort', 'filter', 'category', 'view', 'month', 'date'],
  '/dashboard': ['month', 'date'], '/reflection': ['week', 'section', 'discuss', 'question'],
  '/memories': ['week'], '/record': ['draft'], '/record/scenic': ['theme', 'draft'],
  '/recap': [], '/memoir': [], '/journal/new': ['date'], '/settings': [],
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
  const annual = /^\/(?:recap|memoir)\/(\d{4})$/.exec(path);
  let keys = PARAMETERS[path];
  if (day) keys = ['entry', 'discuss'];
  else if (chat && (!chat[1] || ID.test(chat[1]))) keys = ['week'];
  else if (annual && Number(annual[1]) >= 1970 && Number(annual[1]) <= 2100) keys = [];
  else if (!keys && entry && ID.test(entry[1])) keys = ['discuss'];
  if (!keys) return null;
  const params = new URLSearchParams();
  for (const [key, item] of url.searchParams) {
    if (!keys.includes(key) || params.has(key) || item.length > (key === 'q' ? 10000 : 160) || /[\u0000-\u001f\u007f]/.test(item)) continue;
    if (key === 'draft' && !/^record:[a-zA-Z0-9_-]{1,128}$/.test(item)) continue;
    if (key === 'section' && item !== 'pixels') continue;
    if (key === 'week' && !parseDateKey(item)) continue;
    if (key === 'theme' && !SCENIC_THEMES.some(theme => theme.id === item)) continue;
    params.set(key, item);
  }
  const query = params.toString();
  const hash = path === '/reflection' && url.hash === '#pixel-memories-heading' ? url.hash : '';
  return path + (query ? `?${query}` : '') + hash;
}

export function locationDestination(location) {
  return internalDestination(`${location.pathname}${location.search || ''}${location.hash || ''}`);
}
