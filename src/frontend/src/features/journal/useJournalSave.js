import { useEffect, useRef, useState } from 'react';
import { getAuthEpoch, subscribeAuthChanges } from '../../lib/api.js';
import { journalSaveFailure, saveJournal, verifyJournalSession } from './journalServices.js';
import { validateJournalDraft } from './journalValidation.js';
import { journalChanged } from './journalChanges.js';

export function useJournalSave({ draft, userId, onSaved, canSave = () => true }) {
  const [status, setStatus] = useState(draft.initialAttempt === 'uncertain' ? 'uncertain' : 'idle');
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const locked = useRef(false), uncertain = useRef(draft.initialAttempt === 'uncertain');
  const active = useRef(false), request = useRef(null);
  useEffect(() => {
    active.current = true;
    const unsubscribe = subscribeAuthChanges(() => { active.current = false; request.current?.abort(); });
    return () => { active.current = false; request.current?.abort(); unsubscribe(); };
  }, []);

  async function save(event) {
    event?.preventDefault();
    if (locked.current || uncertain.current || !active.current || !canSave()) return;
    const validation = validateJournalDraft(draft.valueRef.current);
    setErrors(validation); setMessage('');
    if (Object.keys(validation).length) { setStatus('invalid'); return; }
    locked.current = true;
    setStatus('saving');
    const epoch = getAuthEpoch();
    let submitted = false;
    const controller = new AbortController(); request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      // Cookies can change in another tab while this tab still displays the old
      // account. Verify that identity before submitting its private writing.
      await verifyJournalSession(userId, { signal: controller.signal });
      if (!active.current || epoch !== getAuthEpoch()) return;
      if (!canSave()) { setStatus('idle'); return; }
      // Mark before POST. A refresh during the identity GET is a safe retry;
      // interruption after this point must restore as an uncertain submission.
      draft.persist(draft.valueRef.current, 'uncertain');
      submitted = true;
      const saved = await saveJournal(draft.valueRef.current, { signal: controller.signal });
      if (!active.current || epoch !== getAuthEpoch()) return;
      // Retain a locked recovery marker if storage cleanup fails: reopening must
      // not offer another POST for a journal that has already been saved.
      const draftCleared = draft.clear();
      setStatus('saved');
      journalChanged();
      onSaved(saved, { draftCleared });
    } catch (error) {
      if (!active.current || epoch !== getAuthEpoch()) return;
      const next = submitted || error.status === 401 ? journalSaveFailure(error) : 'error';
      uncertain.current = next === 'uncertain';
      draft.persist(draft.valueRef.current, uncertain.current ? 'uncertain' : 'idle');
      setStatus(next);
      setMessage(next === 'error' ? error.message : '');
    } finally {
      clearTimeout(timeout);
      locked.current = false;
      if (request.current === controller) request.current = null;
    }
  }
  function acknowledgeUncertain() {
    if (!window.confirm('Only save again if this journal is missing from History. Another save could create a duplicate.')) return;
    uncertain.current = false;
    draft.persist(draft.valueRef.current, 'idle');
    setStatus('idle'); setMessage('');
  }
  function clearFeedback() {
    setErrors({}); setMessage('');
    if (status === 'invalid' || status === 'error') setStatus('idle');
  }
  return { status, errors, message, save, acknowledgeUncertain, locked, clearFeedback };
}
