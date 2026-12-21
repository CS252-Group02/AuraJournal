import { useLayoutEffect, useRef } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/Auth.jsx';
import NavigationIcon from '../components/layout/NavigationIcon.jsx';
import JournalEditor from '../features/journal/JournalEditor.jsx';
import JournalLink from '../features/journal/JournalLink.jsx';
import { useJournalEditor } from '../features/journal/useJournalEditor.js';
import { journalReturn, resolveJournalOrigin } from '../features/journal/journalNavigation.js';
import { scrollPageTo } from '../lib/pageScroll.js';
import { runDate } from '../features/journal/runDate.js';

const PROMPTS = ['What surprised you today?', 'Who made today a little easier?', 'What would you tell yourself this morning?'];

function EditorContent({ userId, draftId, initialValue }) {
  const { draft, save, discard, change, message } = useJournalEditor({ userId, draftId, initialValue });
  const location = useLocation();
  const back = resolveJournalOrigin(location.state?.journalOrigin, userId)
    ? journalReturn(location.state, userId) : { to: '/', label: 'Back to Today', state: null };
  const page = useRef(null);
  useLayoutEffect(() => {
    scrollPageTo(0);
    page.current?.querySelector('textarea')?.focus({ preventScroll: true });
  }, []);
  const busy = ['saving', 'checking', 'preparing'].includes(save.status);
  function addPrompt(prompt) {
    const content = draft.draft.content.replace(/\s+$/, '');
    change('content', content ? `${content}\n\n${prompt}\n` : `${prompt}\n`);
    const area = page.current?.querySelector('textarea');
    requestAnimationFrame(() => { area?.focus({ preventScroll: true }); area?.setSelectionRange(area.value.length, area.value.length); });
  }
  const intro = <>
    <Link className="aj-back" to={back.to} state={back.state}>← {back.label}</Link>
    <h1 className="visually-hidden">A page of your own</h1>
    <nav className="bk-seg journal-editor-method" aria-label="Journal method">
      <Link to={location.pathname} aria-current="page"><NavigationIcon name="write" />Write</Link>
      <JournalLink to="/record"><NavigationIcon name="microphone" />Record</JournalLink>
    </nav>
    {!save.reviewed && <>
      <p className="bk-quote journal-editor-prompt">What part of today would you like to keep?</p>
      <h2 className="bk-lab">Stuck? Try one</h2>
      <ul className="journal-editor-prompts">
        {PROMPTS.map(prompt => <li key={prompt}><button type="button" disabled={busy} onClick={() => addPrompt(prompt)}>{prompt}</button></li>)}
      </ul>
    </>}
  </>;
  return <main ref={page} className="spread-host journal-editor-page">
    <JournalEditor value={draft.draft} onChange={change} onSubmit={save.submit} onDiscard={discard}
      status={save.status === 'idle' && draft.hasWork ? 'dirty' : save.status} errors={save.errors}
      message={message} storageStatus={draft.storageStatus} recovery={draft.recovery}
      onAcknowledgeUncertain={save.acknowledgeUncertain} automaticTitle={!save.reviewed} automaticCategory={!save.reviewed}
      reviewReady={save.reviewed} reviewNotice={save.reviewNotice} submitLabel={save.reviewed ? 'Save journal' : 'Review journal'}
      progressMessage={save.progressMessage} aside={intro}
      leftRun={[save.reviewed ? 'Review' : 'New page', save.reviewed ? 'Before saving' : runDate()]}
      rightRun={[save.reviewed ? 'Preview' : 'Writing']} />
  </main>;
}

export default function JournalEditorPage({ initialValue, draftId = 'new' }) {
  const { user } = useAuth();
  const [params] = useSearchParams();
  initialValue = initialValue || (params.get('date') ? { journal_date: params.get('date') } : undefined);
  return <EditorContent key={`${user.id}:${draftId}`} userId={user.id} draftId={draftId} initialValue={initialValue} />;
}
