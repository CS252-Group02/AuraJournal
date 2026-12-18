import { useEffect, useRef, useState } from 'react';
import { getAuthEpoch, subscribeAuthChanges } from '../../lib/api.js';
import { optionalJournalMetadata, optionalJournalTitle, journalSaveFailure, saveJournal, verifyJournalSession } from './journalServices.js';
import { journalFields, validateJournalDraft } from './journalValidation.js';
import { journalChanged } from './journalChanges.js';

export function useJournalSave({ draft, userId, onSaved, canSave = () => true }) {
  const [status, setStatus] = useState(draft.initialAttempt === 'uncertain' ? 'uncertain' : 'idle');
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [progressMessage, setProgressMessage] = useState('Saving journal…');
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
    setProgressMessage('Saving journal…');
    const epoch = getAuthEpoch();
    let submitted = false, fallbackTitle = false, fallbackCategory = false;
    const controller = new AbortController(); request.current = controller;
    let timeout = setTimeout(() => controller.abort(), 30000);
    try {
      // Cookies can change in another tab while this tab still displays the old
      // account. Verify that identity before submitting its private writing.
      await verifyJournalSession(userId, { signal: controller.signal });
      if (!active.current || epoch !== getAuthEpoch()) return;
      if (!canSave()) { setStatus('idle'); return; }
      const fields = journalFields(draft.valueRef.current);
      const needsTitle = !fields.title, needsCategory = !fields.category;
      if (needsTitle || needsCategory) {
        setProgressMessage(needsCategory ? 'Choosing category…' : 'Generating title…');
        const generated = needsCategory
          ? await optionalJournalMetadata(draft.valueRef.current, { signal: controller.signal })
          : await optionalJournalTitle(draft.valueRef.current, { signal: controller.signal });
        if (!active.current || epoch !== getAuthEpoch()) return;
        controller.signal.throwIfAborted();
        fallbackTitle = needsTitle && generated.fallback;
        fallbackCategory = needsCategory && generated.fallback;
        if (needsTitle) draft.update('title', generated.title);
        if (needsCategory) draft.update('category', generated.category);
        await verifyJournalSession(userId, { signal: controller.signal });
        if (!active.current || epoch !== getAuthEpoch()) return;
        if (!canSave()) { setStatus('idle'); return; }
      }
      controller.signal.throwIfAborted();
      clearTimeout(timeout);
      timeout = setTimeout(() => controller.abort(), 30000);
      setProgressMessage('Saving journal…');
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
      onSaved(saved, { draftCleared, fallbackTitle, fallbackCategory });
    } catch (error) {
      if (!active.current || epoch !== getAuthEpoch()) return;
      const next = submitted || error.status === 401 ? journalSaveFailure(error) : 'error';
      uncertain.current = next === 'uncertain';
      draft.persist(draft.valueRef.current, uncertain.current ? 'uncertain' : 'idle');
      setStatus(next);
      setMessage(next === 'error' ? (controller.signal.aborted ? 'The request timed out. Try saving again.' : error.message) : '');
    } finally {
      clearTimeout(timeout);
      locked.current = false;
      if (request.current === controller) request.current = null;
    }
  }
  function acknowledgeUncertain() {
    if (!window.confirm('Only save again if this journal is missing from Journal. Another save could create a duplicate.')) return;
    uncertain.current = false;
    draft.persist(draft.valueRef.current, 'idle');
    setStatus('idle'); setMessage('');
  }
  function clearFeedback() {
    setErrors({}); setMessage('');
    if (status === 'invalid' || status === 'error') setStatus('idle');
  }
  return { status, errors, message, progressMessage, save, acknowledgeUncertain, locked, clearFeedback };
}
