import { useEffect, useState } from 'react';
import { JOURNAL_DRAFT_PREFIX, subscribeJournalDraftChanges } from './journalDraftStorage.js';
import { readRecoverableDrafts } from './recoverableDrafts.js';

export function useRecoverableDrafts(userId) {
  const [drafts, setDrafts] = useState(() => readRecoverableDrafts(userId));
  useEffect(() => {
    let timer;
    function refresh() {
      clearTimeout(timer);
      const next = readRecoverableDrafts(userId);
      setDrafts(next);
      // One deadline for the next expiry, rescheduled only when drafts change.
      if (next.length) timer = setTimeout(refresh, Math.max(1, Math.min(...next.map(draft => draft.expiresAt)) - Date.now()));
    }
    function visible() { if (document.visibilityState === 'visible') refresh(); }
    function storage(event) {
      if (event.key === null || event.key?.startsWith(`${JOURNAL_DRAFT_PREFIX}${encodeURIComponent(userId)}:`)) refresh();
    }
    const unsubscribe = subscribeJournalDraftChanges(owner => { if (owner === userId) refresh(); });
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('storage', storage);
    refresh();
    return () => {
      clearTimeout(timer); unsubscribe();
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('storage', storage);
    };
  }, [userId]);
  return drafts;
}
