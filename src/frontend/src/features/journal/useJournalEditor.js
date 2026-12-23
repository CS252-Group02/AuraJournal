import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, getAuthEpoch, subscribeAuthChanges } from '../../lib/api.js';
import { journalReturn, resolveJournalOrigin } from './journalNavigation.js';
import { useJournalDraft } from './useJournalDraft.js';
import { useJournalSave } from './useJournalSave.js';
import { useJournalNavigationGuard } from './useJournalNavigationGuard.js';
import { validateJournalDraft } from './journalValidation.js';
import { analyzeLocalMood } from '../music/localMoodAnalyzer.js';
import { saveEntryMood } from '../music/musicApi.js';
import { useMusic } from '../music/MusicContext.jsx';

const STREAK_EVENT_TIMEOUT_MS = 650;

export function useJournalEditor({ userId, draftId, initialValue, additionalWork = false,
  onSaved, onDiscard, leaveMessage, canSave, persistEmpty, autoReview = false,
  discardMessage = 'Discard this unfinished journal? Your writing will be removed from this tab.' }) {
  const navigate = useNavigate(), location = useLocation();
  const music = useMusic();
  const origin = resolveJournalOrigin(location.state?.journalOrigin, userId);
  const draft = useJournalDraft({ userId, draftId, initialValue, persistEmpty });
  const leaving = useRef(false);
  const mountedRef = useRef(false);
  const streakControllerRef = useRef(null);
  const [discardError, setDiscardError] = useState('');

  useEffect(() => {
    mountedRef.current = true;
    const unsubscribe = subscribeAuthChanges(() => {
      streakControllerRef.current?.abort();
    });
    return () => {
      mountedRef.current = false;
      streakControllerRef.current?.abort();
      unsubscribe();
    };
  }, []);

  const save = useJournalSave({ draft, userId, canSave, async onSaved(entry, { draftCleared }) {
    leaving.current = true;
    const notice = draftCleared
      ? 'Your journal is saved.'
      : 'Your journal is saved. The device draft could not be cleared. Reopen New Journal and discard the retained copy.';
    const epoch = getAuthEpoch();
    const controller = new AbortController();
    streakControllerRef.current?.abort();
    streakControllerRef.current = controller;
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, STREAK_EVENT_TIMEOUT_MS);

    let streakEvent;
    try {
      streakEvent = await api(`/api/recap/streak-event?entry_id=${encodeURIComponent(entry.id)}`, {
        signal: controller.signal,
      });
    } catch {
      // Timeout or abort lets EntryPage run its fallback fetch (undefined);
      // explicit HTTP/404 errors resolve to null so test mocks don't auto-trigger.
      streakEvent = timedOut || controller.signal.aborted ? undefined : null;
    } finally {
      clearTimeout(timeoutId);
      if (streakControllerRef.current === controller) streakControllerRef.current = null;
    }

    if (!mountedRef.current || epoch !== getAuthEpoch()) return;
    // Update today's music and Lumi mood immediately with local estimate, then refine with Groq AI.
    const localLevel = analyzeLocalMood(entry.content).level;
    music?.commitSavedEntryMood?.(entry, localLevel);
    if (music?.commitSavedEntryMood) {
      saveEntryMood(entry.id, { analyze: true, fallbackMoodLevel: localLevel })
        .then(result => {
          if (epoch !== getAuthEpoch()) return;
          if (result && Number.isInteger(result.mood_level)) {
            music.commitSavedEntryMood(entry, result.mood_level);
          }
        })
        .catch(() => {
          // Keep the local mood already applied if backend/AI is unavailable.
        });
    }
    onSaved?.(entry);
    // The detail and subsequent lists read fresh server data on mount. Replace
    // the completed editor so browser Back cannot reopen a saved submission.
    navigate(`/journal/${entry.id}`, {
      replace: true,
      state: {
        journalOrigin: origin,
        journalNotice: notice,
        createdEntryId: entry.id,
        streakEvent,
      },
    });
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
    if (leaving.current || save.locked.current || save.status === 'saved') return;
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
    if (leaving.current || save.locked.current || save.status === 'saved') return;
    draft.update(field, value); save.clearFeedback(); setDiscardError('');
  }
  function replaceContent(content) {
    if (leaving.current || save.locked.current || save.status === 'saved' || save.status === 'uncertain') return false;
    if (content === draft.valueRef.current.content) return true;
    if (draft.valueRef.current.content && !window.confirm('Replace your current writing with this transcript? Your edits will be replaced.')) return false;
    change('content', content);
    return true;
  }
  return { draft, save, discard, change, replaceContent, message: discardError || save.message };
}
