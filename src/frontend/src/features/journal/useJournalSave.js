import { useEffect, useRef, useState } from 'react';
import { getAuthEpoch, subscribeAuthChanges } from '../../lib/api.js';
import { optionalJournalMetadata, optionalJournalTitle, journalSaveFailure, saveJournal, verifyJournalSession } from './journalServices.js';
import { journalFields, validateJournalDraft } from './journalValidation.js';
import { journalChanged } from './journalChanges.js';

export function useJournalSave({ draft, userId, onSaved, canSave = () => true }) {
  const [status, setStatus] = useState(draft.initialAttempt === 'uncertain' ? 'uncertain' : 'idle');
  const [reviewed, setReviewed] = useState(draft.initialReviewStage === 'review');
  const reviewedRef = useRef(reviewed);
  const [reviewNotice, setReviewNotice] = useState('');
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [progressMessage, setProgressMessage] = useState('Saving journal…');
  const locked = useRef(false), savedRef = useRef(false), uncertain = useRef(draft.initialAttempt === 'uncertain');
  const active = useRef(false), request = useRef(null);
  useEffect(() => {
    active.current = true;
    const unsubscribe = subscribeAuthChanges(() => { active.current = false; request.current?.abort(); });
    return () => { active.current = false; request.current?.abort(); unsubscribe(); };
  }, []);

  async function prepare(event) {
    event?.preventDefault();
    if (locked.current || savedRef.current || uncertain.current || reviewedRef.current || !active.current || !canSave()) return;
    const validation = validateJournalDraft(draft.valueRef.current);
    setErrors(validation); setMessage('');
    if (Object.keys(validation).length) { setStatus('invalid'); return; }
    locked.current = true;
    setStatus('preparing');
    setProgressMessage('Preparing review…');
    const epoch = getAuthEpoch();
    const controller = new AbortController(); request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      // Verify identity before sharing private writing with the provider.
      await verifyJournalSession(userId, { signal: controller.signal });
      if (!active.current || epoch !== getAuthEpoch()) return;
      controller.signal.throwIfAborted();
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
        if (!canSave()) { setStatus('idle'); return; }
        if (needsTitle) draft.update('title', generated.title);
        if (needsCategory) draft.update('category', generated.category);
        setReviewNotice(generated.fallback
          ? 'AI suggestions are unavailable.' : '');
      }
      draft.markReviewed();
      reviewedRef.current = true;
      setReviewed(true);
      setStatus('idle');
    } catch (error) {
      if (!active.current || epoch !== getAuthEpoch()) return;
      setStatus(error.status === 401 ? 'session-expired' : 'error');
      setMessage(error.status === 401 ? '' : controller.signal.aborted
        ? 'Preparing your review timed out. Try Review journal again.' : error.message);
    } finally {
      clearTimeout(timeout);
      locked.current = false;
      if (request.current === controller) request.current = null;
    }
  }

  async function save(event) {
    event?.preventDefault();
    if (locked.current || savedRef.current || uncertain.current || !reviewedRef.current || !active.current || !canSave()) return;
    const validation = validateJournalDraft(draft.valueRef.current);
    setErrors(validation); setMessage('');
    if (Object.keys(validation).length) { setStatus('invalid'); return; }
    locked.current = true;
    setStatus('saving');
    setProgressMessage('Saving journal…');
    const epoch = getAuthEpoch();
    let submitted = false;
    const controller = new AbortController(); request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      await verifyJournalSession(userId, { signal: controller.signal });
      if (!active.current || epoch !== getAuthEpoch()) return;
      controller.signal.throwIfAborted();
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
      savedRef.current = true;
      setStatus('saved');
      journalChanged();
      onSaved(saved, { draftCleared });
    } catch (error) {
      if (!active.current || epoch !== getAuthEpoch()) return;
      const next = submitted || error.status === 401 ? journalSaveFailure(error) : 'error';
      uncertain.current = next === 'uncertain';
      draft.persist(draft.valueRef.current, uncertain.current ? 'uncertain' : 'idle');
      setStatus(next);
      setMessage(next === 'error' ? (controller.signal.aborted ? 'The request timed out. Try saving again.' : error.message) : '');
    } finally {
      clearTimeout(timeout);
      if (!savedRef.current) locked.current = false;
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
  function submit(event) {
    return reviewedRef.current ? save(event) : prepare(event);
  }
  return { status, errors, message, progressMessage, reviewed, reviewNotice, prepare, submit, save,
    acknowledgeUncertain, locked, clearFeedback };
}
