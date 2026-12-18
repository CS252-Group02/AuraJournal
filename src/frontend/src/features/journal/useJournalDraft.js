import { useEffect, useRef, useState } from 'react';
import { createJournalDraftStore } from './journalDraftStorage.js';
import { createJournalDraft, hasJournalText, journalSnapshot } from './journalValidation.js';

// Mount the owner keyed by user and draftId so written, recorded and saved-entry
// drafts remain isolated while sharing recovery and optional initial content.
export function useJournalDraft({ userId, draftId = 'new', initialValue, persistEmpty = false, persistInitial = true, baseEntry }) {
  const [store] = useState(() => createJournalDraftStore({ userId, draftId }));
  const [recovery] = useState(() => store.read());
  const [draft, setDraft] = useState(() => recovery.draft || createJournalDraft(initialValue));
  const valueRef = useRef(draft);
  const [baseline, setBaseline] = useState(() => recovery.draft ? recovery.base : journalSnapshot(baseEntry));
  const baseRef = useRef(baseline);
  const attempt = useRef(recovery.attempt || 'idle');
  const reviewStage = useRef(recovery.reviewStage || 'draft');
  const [storageStatus, setStorageStatus] = useState(recovery.status);
  const initialized = useRef(false);
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    if (persistInitial && !recovery.draft && (persistEmpty || hasJournalText(valueRef.current))) persist();
  }, []);

  function persist(next = valueRef.current, nextAttempt = attempt.current) {
    attempt.current = nextAttempt;
    const ok = store.write(next, nextAttempt, baseRef.current, reviewStage.current);
    setStorageStatus(ok ? 'stored' : 'unavailable');
    return ok;
  }
  function update(field, value) {
    const next = { ...valueRef.current, [field]: value };
    valueRef.current = next;
    setDraft(next);
    // Write synchronously on input: refresh and session expiry cannot race a
    // pending debounce. Storage includes draft fields, review/attempt state and
    // an optional original entry snapshot for saved-entry conflict detection.
    persist(next);
  }
  function rebase(entry) {
    const next = journalSnapshot(entry); baseRef.current = next; setBaseline(next);
    return persist(valueRef.current, 'idle');
  }
  function markReviewed() {
    reviewStage.current = 'review';
    return persist();
  }
  function clear() {
    const ok = store.clear();
    setStorageStatus(ok ? 'empty' : 'unavailable');
    return ok;
  }

  return { draft, valueRef, baseline, baseRef, rebase, update, persist, clear, storageStatus, recovery: recovery.status,
    initialAttempt: recovery.attempt || 'idle', initialReviewStage: recovery.reviewStage || 'draft',
    markReviewed, hasWork: hasJournalText(draft) };
}
