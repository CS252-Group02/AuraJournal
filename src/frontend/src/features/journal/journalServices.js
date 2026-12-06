import { api } from '../../lib/api.js';
import { journalPayload } from './journalValidation.js';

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
  const body = journalPayload(draft);
  const entry = await api('/api/entries', { method: 'POST', body, signal });
  // A malformed success is uncertain too: the POST may already be committed.
  if (!entry || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(entry.id) ||
      entry.content !== body.content.trim() || entry.journal_date !== body.journal_date) {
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
