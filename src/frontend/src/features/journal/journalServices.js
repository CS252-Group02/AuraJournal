import { api } from '../../lib/api.js';
import { journalPayload, matchesJournalFields, validJournalDate, validateJournalDraft, journalFields, JOURNAL_CATEGORIES } from './journalValidation.js';

export async function generateJournalTitle(draft, { signal } = {}) {
  const result = await api('/api/ai/suggest-title', { method: 'POST', body: { content: draft.content }, signal });
  if (typeof result?.suggested_title !== 'string') throw new Error('The AI returned an invalid title. Try again.');
  const titled = { ...draft, title: result.suggested_title };
  if (validateJournalDraft(titled).title || !journalFields(titled).title) {
    throw new Error('The AI returned an invalid title. Try again.');
  }
  return journalFields(titled).title;
}

// This child deadline must never abort the later persistence request.
async function optionalSuggestion(generate, fallback, { signal, timeoutMs = 2500 } = {}) {
  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) abort();
  let timer;
  try {
    const suggestion = await Promise.race([
      generate(controller.signal),
      new Promise((_, reject) => { timer = setTimeout(() => {
        controller.abort(); reject(new Error('Suggestion deadline exceeded.'));
      }, timeoutMs); }),
    ]);
    signal?.throwIfAborted();
    return { ...suggestion, fallback: false };
  } catch (error) {
    signal?.throwIfAborted();
    // Authentication, permission and invalid-input errors require user action.
    if (error.status && ![404, 408, 429, 502, 503, 504].includes(error.status) && error.status < 500) throw error;
    return { ...fallback, fallback: true };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
    controller.abort();
  }
}

export function optionalJournalTitle(draft, options) {
  return optionalSuggestion(async signal => ({ title: await generateJournalTitle(draft, { signal }) }),
    { title: `Journal · ${draft.journal_date}` }, options);
}

export function optionalJournalMetadata(draft, options) {
  const includeTitle = !journalFields(draft).title;
  return optionalSuggestion(async signal => {
    const result = await api('/api/ai/suggest-metadata', {
      method: 'POST', body: { content: draft.content, include_title: includeTitle }, signal,
    });
    if (typeof result?.suggested_category !== 'string' || !Object.hasOwn(JOURNAL_CATEGORIES, result.suggested_category) ||
        (includeTitle ? typeof result?.suggested_title !== 'string' : result?.suggested_title !== null)) {
      throw new Error('The AI returned invalid journal metadata.');
    }
    const suggested = { ...draft, category: result.suggested_category,
      title: includeTitle ? result.suggested_title : draft.title };
    const errors = validateJournalDraft(suggested);
    const title = journalFields(suggested).title;
    if (errors.title || errors.category || (includeTitle && !title)) throw new Error('The AI returned invalid journal metadata.');
    return { category: suggested.category, title };
  }, { category: '', title: includeTitle ? `Journal · ${draft.journal_date}` : draft.title }, options);
}

export async function verifyJournalSession(userId, { signal } = {}) {
  try {
    const account = await api('/api/auth/me', { signal, cache: 'no-store' });
    if (!userId || account?.id !== userId) throw Object.assign(new Error('Your account changed. Sign in again to recover your own draft.'), { status: 401 });
  } catch (error) {
    if (error.status === 401) window.dispatchEvent(new Event('aurajournal:unauthorized'));
    throw error;
  }
}

export async function saveJournal(draft, { signal } = {}) {
  const { title, category, ...writing } = journalPayload(draft);
  const body = { ...writing, ...(title === null ? {} : { title }), ...(category === null ? {} : { category }) };
  const entry = await api('/api/entries', { method: 'POST', body, signal });
  // A malformed success is uncertain too: the POST may already be committed.
  if (!entry || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(entry.id) ||
      !matchesJournalFields(entry, { ...body, content: body.content.trim() })) {
    throw new Error('The journal save could not be confirmed.');
  }
  return entry;
}

export function journalSaveFailure(error) {
  if (error.status === 401) return 'session-expired';
  // The backend has no verified idempotency contract. Network loss, timeouts,
  // invalid success bodies and 5xx errors can all follow a committed write.
  if (!error.status || error.status === 408 || error.status >= 500) return 'uncertain';
  return 'error';
}

export function entryPath(id) { return `/api/entries/${encodeURIComponent(id)}`; }
export async function readJournal(id, { signal } = {}) {
  const entry = await api(entryPath(id), { signal, cache: 'no-store' });
  if (!entry || entry.id !== id || typeof entry.content !== 'string' || !validJournalDate(entry.journal_date)) throw new Error('Could not read this journal. Try again.');
  return entry;
}
export function sameJournalSnapshot(a, b) {
  return Boolean(a && b && a.id === b.id && a.updated_at === b.updated_at && matchesJournalFields(a, b));
}
export function journalChanges(draft, base) {
  const body = journalPayload(draft);
  return Object.fromEntries(Object.entries(body).filter(([key, value]) => (key === 'content' ? value.trim() : value) !== (base[key] ?? null)));
}
export async function updateJournal(base, body, { signal } = {}) {
  const entry = await api(entryPath(base.id), { method: 'PATCH', body, signal });
  const expected = { ...base, ...body, content: body.content?.trim() ?? base.content };
  if (!entry || entry.id !== base.id || entry.created_at !== base.created_at ||
      !matchesJournalFields(entry, expected) ||
      ['title', 'category'].some(key => Object.hasOwn(body, key) && entry[key] !== body[key])) {
    throw new Error('The journal update could not be confirmed.');
  }
  return entry;
}
