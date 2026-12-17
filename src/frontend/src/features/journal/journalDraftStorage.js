import { createJournalDraft, journalSnapshot } from './journalValidation.js';

export const JOURNAL_DRAFT_PREFIX = 'aurajournal:journal-draft:v1:';
export const JOURNAL_DRAFT_RETENTION = 24 * 60 * 60 * 1000;

// Invalidation only: draft content stays in the existing tab-scoped store.
const listeners = new Set();
export function subscribeJournalDraftChanges(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function changed(userId) { listeners.forEach(listener => listener(userId)); }

// sessionStorage is private to a tab. Other tabs cannot overwrite this draft.
// Keep an expired-session/logout draft for the SAME user to recover in this tab;
// expire it after 24 hours without an edit, or when the browser closes the tab.
export function createJournalDraftStore({ userId, draftId = 'new', storage = () => globalThis.sessionStorage, now = Date.now }) {
  if (!userId) throw new Error('A journal draft requires an authenticated user.');
  const key = `${JOURNAL_DRAFT_PREFIX}${encodeURIComponent(userId)}:${encodeURIComponent(draftId)}`;
  return {
    key,
    read() {
      try {
        const raw = storage().getItem(key);
        if (!raw) return { status: 'empty' };
        const value = JSON.parse(raw);
        if (value?.version !== 1 || !Number.isFinite(value.updatedAt) ||
            !['title', 'category', 'content', 'journal_date'].every(field => typeof value.draft?.[field] === 'string') ||
            !['idle', 'uncertain'].includes(value.attempt)) throw new Error('Invalid draft');
        if (now() - value.updatedAt >= JOURNAL_DRAFT_RETENTION || value.updatedAt > now()) {
          storage().removeItem(key);
          return { status: 'expired' };
        }
        return { status: 'restored', draft: createJournalDraft(value.draft), attempt: value.attempt, updatedAt: value.updatedAt,
          base: journalSnapshot(value.base), reviewStage: value.reviewStage === 'review' ? 'review' : 'draft' };
      } catch { return { status: 'unavailable' }; }
    },
    write(draft, attempt = 'idle', base, reviewStage = 'draft') {
      try {
        storage().setItem(key, JSON.stringify({ version: 1, updatedAt: now(), draft: createJournalDraft(draft), attempt,
          reviewStage: reviewStage === 'review' ? 'review' : 'draft', ...(journalSnapshot(base) ? { base: journalSnapshot(base) } : {}) }));
        changed(userId);
        return true;
      } catch { return false; }
    },
    clear() {
      try { storage().removeItem(key); changed(userId); return true; }
      catch { return false; }
    },
  };
}
