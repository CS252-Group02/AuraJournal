import { useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/Auth.jsx';
import PageHeader from '../components/layout/PageHeader.jsx';
import JournalEditor from '../features/journal/JournalEditor.jsx';
import { useJournalDraft } from '../features/journal/useJournalDraft.js';
import { useJournalSave } from '../features/journal/useJournalSave.js';
import { useJournalNavigationGuard } from '../features/journal/useJournalNavigationGuard.js';

function EditorContent({ userId, draftId, initialValue }) {
  const navigate = useNavigate();
  const draft = useJournalDraft({ userId, draftId, initialValue });
  const leaving = useRef(false);
  const page = useRef(null);
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    page.current?.querySelector('textarea')?.focus({ preventScroll: true });
  }, []);
  const [discardError, setDiscardError] = useState('');
  const save = useJournalSave({ draft, userId, onSaved(entry, { draftCleared }) {
    leaving.current = true;
    // The detail and subsequent lists read fresh server data on mount. Replace
    // the completed editor so browser Back cannot reopen a saved submission.
    navigate(`/journal/${entry.id}`, { replace: true, state: { journalNotice: draftCleared
      ? 'Your journal is saved.'
      : 'Your journal is saved. The device draft could not be cleared. Reopen New Journal and discard the retained copy.' } });
  } });
  function confirmLeave() {
    if (leaving.current) return true;
    if (save.locked.current) return false;
    if (!draft.hasWork && save.status !== 'uncertain') return true;
    return window.confirm(draft.storageStatus === 'unavailable'
      ? 'Leave the editor? Device recovery is unavailable. Copy your writing first or it may be lost.'
      : 'Leave the editor? Your unfinished draft will remain in this tab for your account.');
  }
  useJournalNavigationGuard(confirmLeave, !leaving.current && (draft.hasWork || save.status === 'saving' || save.status === 'uncertain'));
  function discard() {
    if (save.locked.current) return;
    if ((draft.hasWork || save.status === 'uncertain') && !window.confirm(save.status === 'uncertain'
      ? 'Discard this draft? It may already be saved on the server. Check History before creating another journal.'
      : 'Discard this unfinished journal? Your writing will be removed from this tab.')) return;
    if (!draft.clear()) { setDiscardError('Could not remove the device draft. Check browser storage settings and try again.'); return; }
    leaving.current = true;
    navigate('/', { replace: true });
  }
  return <main ref={page} className="aj-page journal-editor-page"><div className="aj-inner">
    <PageHeader />
    <Link className="aj-back" to="/">← Today</Link>
    <header className="aj-title"><h1>A page of your own</h1></header>
    <JournalEditor value={draft.draft} onChange={(field, value) => {
      if (save.locked.current) return;
      draft.update(field, value); save.clearFeedback(); setDiscardError('');
    }}
      onSubmit={save.save} onDiscard={discard} status={save.status === 'idle' && draft.hasWork ? 'dirty' : save.status} errors={save.errors}
      message={discardError || save.message} storageStatus={draft.storageStatus} recovery={draft.recovery}
      onAcknowledgeUncertain={save.acknowledgeUncertain} />
  </div></main>;
}

export default function JournalEditorPage({ initialValue, draftId = 'new' }) {
  const { user } = useAuth();
  return <EditorContent key={`${user.id}:${draftId}`} userId={user.id} draftId={draftId} initialValue={initialValue} />;
}
