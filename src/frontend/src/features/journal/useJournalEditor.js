import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { journalReturn, resolveJournalOrigin } from './journalNavigation.js';
import { useJournalDraft } from './useJournalDraft.js';
import { useJournalSave } from './useJournalSave.js';
import { useJournalNavigationGuard } from './useJournalNavigationGuard.js';
import { validateJournalDraft } from './journalValidation.js';
import { useLumi } from '../../components/lumi/lumiContext.js';

export function useJournalEditor({ userId, draftId, initialValue, additionalWork = false,
  onSaved, onDiscard, leaveMessage, canSave, persistEmpty, autoReview = false,
  discardMessage = 'Discard this unfinished journal? Your writing will be removed from this tab.' }) {
  const navigate = useNavigate(), location = useLocation();
  const origin = resolveJournalOrigin(location.state?.journalOrigin, userId);
  const draft = useJournalDraft({ userId, draftId, initialValue, persistEmpty });
  const leaving = useRef(false);
  const lumi = useLumi();
  const [discardError, setDiscardError] = useState('');
  const save = useJournalSave({ draft, userId, canSave, onSaved(entry, { draftCleared }) {
    leaving.current = true;
    onSaved?.(entry);
    if (entry?.streak_event?.extended_today) lumi?.celebrateStreak?.(entry.streak_event);
    // The detail and subsequent lists read fresh server data on mount. Replace
    // the completed editor so browser Back cannot reopen a saved submission.
    const notice = draftCleared
      ? 'Your journal is saved.'
      : 'Your journal is saved. The device draft could not be cleared. Reopen New Journal and discard the retained copy.';
    navigate(`/journal/${entry.id}`, { replace: true, state: { journalOrigin: origin,
      journalNotice: notice,
      ...(entry?.streak_event?.extended_today ? { streakEvent: entry.streak_event } : {}) } });
  } });
  const autoReviewStarted = useRef(false);
  useEffect(() => {
    if (!autoReview || autoReviewStarted.current || save.reviewed || save.status !== 'idle') return;
    // Defer until effects settle so StrictMode's setup/cleanup replay cannot
    // start and abort a provider call. Invalid initial transcripts stay manual.
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      autoReviewStarted.current = true;
      if ((!canSave || canSave()) && !Object.keys(validateJournalDraft(draft.valueRef.current)).length) save.prepare();
    });
    return () => { cancelled = true; };
  }, [autoReview, save.reviewed, save.status]);
  function confirmLeave() {
    if (leaving.current) return true;
    if (save.locked.current) return false;
    if (!additionalWork && !draft.hasWork && save.status !== 'uncertain') return true;
    return window.confirm(leaveMessage || (draft.storageStatus === 'unavailable'
      ? 'Leave the editor? Device recovery is unavailable. Copy your writing first or it may be lost.'
      : 'Leave the editor? Your unfinished draft will remain in this tab for your account.'));
  }
  useJournalNavigationGuard(confirmLeave, !leaving.current && (additionalWork || draft.hasWork || save.status === 'preparing' || save.status === 'saving' || save.status === 'uncertain'));
  function discard() {
    if (save.locked.current) return;
    if ((additionalWork || draft.hasWork || save.status === 'uncertain') && !window.confirm(save.status === 'uncertain'
      ? 'Discard this draft? It may already be saved on the server. Check History before creating another journal.'
      : discardMessage)) return;
    if (!draft.clear()) { setDiscardError('Could not remove the device draft. Check browser storage settings and try again.'); return; }
    leaving.current = true;
    if (onDiscard) onDiscard();
    else {
      const back = origin ? journalReturn({ journalOrigin: origin }, userId) : { to: '/', state: null };
      navigate(back.to, { replace: true, state: back.state });
    }
  }
  function change(field, value) {
    if (save.locked.current) return;
    draft.update(field, value); save.clearFeedback(); setDiscardError('');
  }
  function replaceContent(content) {
    if (save.locked.current || save.status === 'uncertain') return false;
    if (content === draft.valueRef.current.content) return true;
    if (draft.valueRef.current.content && !window.confirm('Replace your current writing with this transcript? Your edits will be replaced.')) return false;
    change('content', content);
    return true;
  }
  return { draft, save, discard, change, replaceContent, message: discardError || save.message };
}
