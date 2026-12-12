import { createJournalDraftStore, JOURNAL_DRAFT_RETENTION } from './journalDraftStorage.js';
import { hasJournalText } from './journalValidation.js';
import { readRecordingDrafts } from '../record/recordingDrafts.js';

// Discover creation drafts only. Saved-entry edits have a separate recovery flow.
// Reuse the store's validation/expiry policy; never return private draft content.
export function readRecoverableDrafts(userId, storage = () => globalThis.sessionStorage, now = Date.now) {
  if (!userId) return [];
  const written = createJournalDraftStore({ userId, storage, now }).read();
  const drafts = written.status === 'restored' && (hasJournalText(written.draft) || written.attempt === 'uncertain')
    ? [{ draftId: 'new', updatedAt: written.updatedAt, journalDate: written.draft.journal_date, attempt: written.attempt }] : [];
  drafts.push(...readRecordingDrafts(userId, storage, now).drafts.filter(draft => !draft.unavailable));
  return drafts.map(draft => ({ ...draft, expiresAt: draft.updatedAt + JOURNAL_DRAFT_RETENTION,
    to: draft.draftId === 'new' ? '/journal/new' : `/record?draft=${encodeURIComponent(draft.draftId)}`,
    kind: draft.draftId === 'new' ? 'writing' : 'recording',
  })).sort((a, b) => b.updatedAt - a.updatedAt || a.draftId.localeCompare(b.draftId));
}
