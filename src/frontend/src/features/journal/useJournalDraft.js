import { useEffect, useRef, useState } from 'react';
import { createJournalDraftStore } from './journalDraftStorage.js';
import { createJournalDraft, hasJournalText } from './journalValidation.js';

// Mount the owner keyed by user and draftId. PR2 can give each recording take its
// own draftId and seed a transcript without replacing an unfinished typed draft.
export function useJournalDraft({ userId, draftId = 'new', initialValue, persistEmpty = false }) {
  const [store] = useState(() => createJournalDraftStore({ userId, draftId }));
  const [recovery] = useState(() => store.read());
  const [draft, setDraft] = useState(() => recovery.draft || createJournalDraft(initialValue));
  const valueRef = useRef(draft);
  const attempt = useRef(recovery.attempt || 'idle');
  const [storageStatus, setStorageStatus] = useState(recovery.status);
  const initialized = useRef(false);
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    if (!recovery.draft && (persistEmpty || hasJournalText(valueRef.current))) persist();
  }, []);

  function persist(next = valueRef.current, nextAttempt = attempt.current) {
    attempt.current = nextAttempt;
    const ok = store.write(next, nextAttempt);
    setStorageStatus(ok ? 'stored' : 'unavailable');
    return ok;
  }
  function update(field, value) {
    const next = { ...valueRef.current, [field]: value };
    valueRef.current = next;
    setDraft(next);
    // Write synchronously on input: refresh and session expiry cannot race a
    // pending debounce. Only the four draft fields and attempt state are stored.
    persist(next);
  }
  function clear() {
    const ok = store.clear();
    setStorageStatus(ok ? 'empty' : 'unavailable');
    return ok;
  }

  return { draft, valueRef, update, persist, clear, storageStatus, recovery: recovery.status,
    initialAttempt: recovery.attempt || 'idle', hasWork: hasJournalText(draft) };
}
