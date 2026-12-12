import { createJournalDraftStore, JOURNAL_DRAFT_PREFIX } from '../journal/journalDraftStorage.js';

export const recordingDraftId = takeId => `record:${takeId}`;
export const isRecordingDraftId = value => /^record:[a-z0-9][a-z0-9-]{0,127}$/i.test(value || '');

// Discover the shared draft records themselves; no second content store or
// fragile recovery pointer. Snapshot keys first because read() expires records.
export function readRecordingDrafts(userId, storage = () => globalThis.sessionStorage, now = Date.now) {
  const drafts = [];
  let unavailable = false;
  try {
    const browserStorage = storage();
    const prefix = `${JOURNAL_DRAFT_PREFIX}${encodeURIComponent(userId)}:`;
    const keys = Array.from({ length: browserStorage.length }, (_, index) => browserStorage.key(index));
    for (const key of keys) {
      if (!key?.startsWith(prefix)) continue;
      let draftId;
      try { draftId = decodeURIComponent(key.slice(prefix.length)); }
      catch { unavailable = true; continue; }
      if (!isRecordingDraftId(draftId)) continue;
      const record = createJournalDraftStore({ userId, draftId, storage, now }).read();
      if (record.status === 'restored' || record.status === 'unavailable') {
        drafts.push({ draftId, updatedAt: record.updatedAt, journalDate: record.draft?.journal_date,
          attempt: record.attempt,
          unavailable: record.status === 'unavailable' });
      }
    }
  } catch { unavailable = true; }
  drafts.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0) || a.draftId.localeCompare(b.draftId));
  return { drafts, unavailable };
}
