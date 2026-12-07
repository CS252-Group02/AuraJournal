import { useEffect, useRef, useState } from 'react';
import { getAuthEpoch, subscribeAuthChanges } from '../../lib/api.js';
import { useJournalDraft } from './useJournalDraft.js';
import { useJournalNavigationGuard } from './useJournalNavigationGuard.js';
import { hasJournalChanges, validateJournalDraft } from './journalValidation.js';
import { journalChanges, journalSaveFailure, readJournal, sameJournalSnapshot, updateJournal, verifyJournalSession } from './journalServices.js';
import { journalChanged } from './journalChanges.js';

export function useJournalEdit({ userId, entry, onSaved, onCancel, onServerChanged }) {
  const draft = useJournalDraft({ userId, draftId: `edit:${entry.id}`, initialValue: entry, baseEntry: entry, persistInitial: false });
  const [status, setStatus] = useState(draft.initialAttempt === 'uncertain' ? 'uncertain' : 'idle');
  const [errors, setErrors] = useState({}), [message, setMessage] = useState('');
  const active = useRef(false), locked = useRef(false), leaving = useRef(false), controller = useRef(null), sequence = useRef(0);
  const dirty = hasJournalChanges(draft.draft, draft.baseline);
  const conflict = !sameJournalSnapshot(draft.baseline, entry);
  const unknown = status === 'uncertain' || status === 'checking';
  useEffect(() => {
    active.current = true;
    const invalidate = () => { active.current = false; ++sequence.current; controller.current?.abort(); locked.current = false; };
    const unsubscribe = subscribeAuthChanges(invalidate);
    return () => { invalidate(); unsubscribe(); };
  }, []);
  function begin(nextStatus) {
    locked.current = true; setStatus(nextStatus); setMessage('');
    const pending = new AbortController(); controller.current = pending;
    const token = ++sequence.current, epoch = getAuthEpoch();
    const timer = setTimeout(() => pending.abort(), 30000);
    return { signal: pending.signal, current: () => active.current && token === sequence.current && epoch === getAuthEpoch(),
      finish() { clearTimeout(timer); if (token === sequence.current) locked.current = false; } };
  }
  function complete(saved) {
    const cleared = draft.clear(); leaving.current = true; setStatus('saved');
    onSaved(saved, cleared); journalChanged();
  }
  async function reconcile(allowRetry = false) {
    if (locked.current || !active.current) return;
    const operation = begin('checking');
    try {
      await verifyJournalSession(userId, operation);
      const latest = await readJournal(entry.id, operation);
      if (!operation.current()) return;
      const base = draft.baseRef.current, value = draft.valueRef.current;
      if (base && !value.title && !value.category && latest.content === value.content.trim() && latest.journal_date === value.journal_date) {
        complete(latest); return;
      }
      onServerChanged(latest);
      if (!sameJournalSnapshot(base, latest)) { setStatus('conflict'); setMessage('The saved journal changed. Compare it with your recovered draft before continuing.'); return; }
      if (allowRetry && window.confirm('The server currently shows the original journal. Allow another save? The earlier request may still finish later.')) {
        draft.persist(value, 'idle'); setStatus('idle');
      } else {
        setStatus('uncertain'); setMessage('The server currently shows the original journal. The earlier request may still finish. Check again before allowing another save.');
      }
    } catch (error) {
      if (operation.current()) { setStatus('uncertain'); setMessage(error.status === 404 ? 'This journal is no longer available. Your draft is kept.' : 'Could not confirm the saved changes. Your draft is kept; check again when connected.'); }
    } finally { operation.finish(); }
  }
  useEffect(() => { if (draft.initialAttempt === 'uncertain') void reconcile(); }, []);
  async function save(event) {
    event?.preventDefault();
    if (!active.current || locked.current || unknown || conflict) return;
    const validation = validateJournalDraft(draft.valueRef.current); setErrors(validation); setMessage('');
    if (Object.keys(validation).length) { setStatus('invalid'); return; }
    const base = draft.baseRef.current, body = journalChanges(draft.valueRef.current, base);
    if (!Object.keys(body).length) return;
    const operation = begin('saving'); let submitted = false, check = false;
    try {
      await verifyJournalSession(userId, operation);
      const latest = await readJournal(entry.id, operation);
      if (!operation.current()) return;
      if (!sameJournalSnapshot(base, latest)) {
        onServerChanged(latest); setStatus('conflict'); setMessage('This journal changed on the server. Your draft has been kept.'); return;
      }
      draft.persist(draft.valueRef.current, 'uncertain'); submitted = true;
      const updated = await updateJournal(base, body, operation);
      if (operation.current()) complete(updated);
    } catch (error) {
      if (!operation.current()) return;
      check = submitted && journalSaveFailure(error) === 'uncertain';
      draft.persist(draft.valueRef.current, check ? 'uncertain' : 'idle');
      setStatus(check ? 'uncertain' : 'error'); setMessage(error.message || 'Could not save these changes.');
    } finally { operation.finish(); }
    if (check && active.current) await reconcile();
  }
  function change(field, value) {
    if (locked.current || unknown) return;
    draft.update(field, value); setErrors({}); setMessage(''); if (status === 'invalid' || status === 'error') setStatus('idle');
  }
  function cancel() {
    if (locked.current) return;
    if ((dirty || unknown) && !window.confirm(unknown ? 'Discard this edit draft? The update may already be saved on the server.' : 'Discard your unsaved changes to this journal?')) return;
    if (!draft.clear()) { setMessage('Could not remove the device draft. Check browser storage settings and try again.'); return; }
    leaving.current = true; onCancel();
  }
  function keepAgainstLatest() {
    if (locked.current || !window.confirm('Keep your draft against the current saved version? Saving may overwrite its content or date. The server does not provide conditional updates.')) return;
    draft.rebase(entry); setStatus('idle'); setMessage('');
  }
  useJournalNavigationGuard(() => leaving.current || (!locked.current && (!(dirty || unknown) || window.confirm(
    draft.storageStatus === 'unavailable' ? 'Leave this journal? Recovery is unavailable. Copy your changes first.' : 'Leave this journal? Your edit draft stays in this tab for your account.'))), !leaving.current && (dirty || unknown || status === 'saving'));
  return { draft, status, errors, message, dirty, conflict, unknown, locked, save, change, cancel, reconcile, keepAgainstLatest };
}
