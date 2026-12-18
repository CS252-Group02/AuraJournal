import { useLayoutEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/Auth.jsx';
import PageHeader from '../components/layout/PageHeader.jsx';
import JournalEditor from '../features/journal/JournalEditor.jsx';
import { useJournalEditor } from '../features/journal/useJournalEditor.js';
import { journalReturn, resolveJournalOrigin } from '../features/journal/journalNavigation.js';

function EditorContent({ userId, draftId, initialValue }) {
  const { draft, save, discard, change, message } = useJournalEditor({ userId, draftId, initialValue });
  const location = useLocation();
  const back = resolveJournalOrigin(location.state?.journalOrigin, userId)
    ? journalReturn(location.state, userId) : { to: '/', label: 'Back to Today', state: null };
  const page = useRef(null);
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    page.current?.querySelector('textarea')?.focus({ preventScroll: true });
  }, []);
  return <main ref={page} className="aj-page journal-editor-page"><div className="aj-inner">
    <PageHeader />
    <Link className="aj-back" to={back.to} state={back.state}>← {back.label}</Link>
    <header className="aj-title"><h1>A page of your own</h1></header>
    <JournalEditor value={draft.draft} onChange={change} onSubmit={save.submit} onDiscard={discard}
      status={save.status === 'idle' && draft.hasWork ? 'dirty' : save.status} errors={save.errors}
      message={message} storageStatus={draft.storageStatus} recovery={draft.recovery}
      onAcknowledgeUncertain={save.acknowledgeUncertain} automaticTitle={!save.reviewed} automaticCategory={!save.reviewed}
      reviewReady={save.reviewed} reviewNotice={save.reviewNotice} submitLabel={save.reviewed ? 'Save journal' : 'Review journal'}
      progressMessage={save.progressMessage} />
  </div></main>;
}

export default function JournalEditorPage({ initialValue, draftId = 'new' }) {
  const { user } = useAuth();
  return <EditorContent key={`${user.id}:${draftId}`} userId={user.id} draftId={draftId} initialValue={initialValue} />;
}
