import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth/Auth.jsx';
import { api, getAuthEpoch } from '../lib/api.js';
import PageHeader from '../components/layout/PageHeader.jsx';
import { Skeleton, StatePanel } from '../components/ui/StatePanel.jsx';
import { journalPresentation } from '../features/journal/entryText.js';
import { entryTimestamp, journalDateKey, journalDateLabel } from '../features/journal/formatEntryDate.js';
import { forgetLastOpened, setLastOpened } from '../features/journal/recentlyOpened.js';
import { useJournalEntry } from '../features/journal/useJournalEntry.js';
import { useJournalNavigationGuard } from '../features/journal/useJournalNavigationGuard.js';
import { createJournalDraftStore } from '../features/journal/journalDraftStorage.js';
import { entryPath, readJournal, verifyJournalSession } from '../features/journal/journalServices.js';
import { journalChanged } from '../features/journal/journalChanges.js';
import SavedJournalEditor from '../features/journal/SavedJournalEditor.jsx';
import EntryArtwork from '../features/journal/EntryArtwork.jsx';
import { categoryLabel, hasJournalChanges } from '../features/journal/journalValidation.js';
import { journalReturn } from '../features/journal/journalNavigation.js';

function summaryError(error) {
  if (error.status === 503) return 'The AI is resting right now. Try again in a little while.';
  if (error.status === 502) return 'The AI sent back something we couldn’t read. Try again.';
  return error.message || 'Could not connect to AuraJournal.';
}

function Reflection({ entry, onSummarize, state }) {
  if (entry.ai_summary) {
    return (
      <aside className="entry-note" aria-labelledby="note-heading">
        <span className="aj-kicker" id="note-heading">✦ AI reflection</span>
        <p className="entry-note-summary">{entry.ai_summary}</p>
        <p className="entry-note-source">Written by AI from this journal. It can be wrong.</p>
        <button
          type="button"
          className="aj-btn aj-btn-quiet"
          onClick={onSummarize}
          disabled={state.busy}
        >
          {state.busy ? 'Refreshing…' : 'Regenerate reflection'}
        </button>
        {state.error && <p className="aj-error" role="alert">{state.error}</p>}
      </aside>
    );
  }
  return (
    <aside className="entry-note entry-note-empty" aria-labelledby="note-heading">
      <span className="aj-kicker" id="note-heading">✦ AI reflection</span>
      <p className="entry-note-source">Reflect sends this journal to AI.</p>
      <button type="button" className="aj-btn" onClick={onSummarize} disabled={state.busy}>
        {state.busy ? 'Reflecting…' : 'Reflect'}
      </button>
      {state.error && <p className="aj-error" role="alert">{state.error}</p>}
    </aside>
  );
}

function SavedEntry({ entry, userId, source }) {
  const navigate = useNavigate(), location = useLocation();
  const [editing, setEditing] = useState(() => {
    const recovered = createJournalDraftStore({ userId, draftId: `edit:${entry.id}` }).read();
    return recovered.status === 'restored' && (recovered.attempt === 'uncertain' || hasJournalChanges(recovered.draft, recovered.base));
  });
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState(location.state?.journalNotice || ''), [failure, setFailure] = useState('');
  const [summary, setSummary] = useState({ busy: false, error: '' });
  const dialog = useRef(null), active = useRef(false), request = useRef(null), generation = useRef(0), locked = useRef(false), currentEntry = useRef(entry);
  currentEntry.current = entry;
  useEffect(() => {
    active.current = true; setLastOpened(userId, entry.id);
    return () => { active.current = false; ++generation.current; request.current?.abort(); };
  }, [userId, entry.id]);
  useJournalNavigationGuard(() => !locked.current, busy, { enabled: !editing });
  function startEdit() {
    ++generation.current; request.current?.abort(); locked.current = false;
    setSummary({ busy: false, error: '' }); setEditing(true); setFailure(''); setNotice('');
  }
  async function summarize() {
    if (locked.current) return;
    locked.current = true; setSummary({ busy: true, error: '' });
    const controller = new AbortController(); request.current = controller;
    const token = ++generation.current, epoch = getAuthEpoch(), original = entry;
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      await verifyJournalSession(userId, { signal: controller.signal });
      await api(`${entryPath(entry.id)}/summary`, { method: 'POST', body: {}, signal: controller.signal });
      const latest = await readJournal(entry.id, { signal: controller.signal });
      if (!active.current || token !== generation.current || epoch !== getAuthEpoch()) return;
      if (currentEntry.current.content !== original.content || currentEntry.current.journal_date !== original.journal_date) return;
      source.replace(latest); journalChanged(); setSummary({ busy: false, error: '' });
    } catch (error) {
      if (active.current && token === generation.current && epoch === getAuthEpoch()) setSummary({ busy: false, error: summaryError(error) });
    } finally { clearTimeout(timeout); if (token === generation.current) locked.current = false; }
  }
  async function confirmDelete() {
    if (locked.current) return;
    locked.current = true; setBusy(true); setFailure('');
    const controller = new AbortController(); request.current = controller;
    const token = ++generation.current, epoch = getAuthEpoch();
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      await verifyJournalSession(userId, { signal: controller.signal });
      await api(entryPath(entry.id), { method: 'DELETE', signal: controller.signal });
      if (!active.current || token !== generation.current || epoch !== getAuthEpoch()) return;
      forgetLastOpened(userId, entry.id);
      createJournalDraftStore({ userId, draftId: `edit:${entry.id}` }).clear();
      dialog.current?.close(); journalChanged();
      const back = journalReturn(location.state, userId);
      navigate(back.to, { replace: true, state: { ...back.state, notice: 'Entry deleted.' } });
    } catch (error) {
      if (active.current && token === generation.current && epoch === getAuthEpoch()) {
        dialog.current?.close(); setFailure(error.message || 'Could not confirm deletion. Reload this journal before trying again.'); setBusy(false);
      }
    } finally { clearTimeout(timeout); if (token === generation.current) locked.current = false; }
  }
  const presentation = journalPresentation(entry);
  return <>
    <header className="aj-title entry-title"><h1>{presentation.title}</h1>
      <p><time dateTime={journalDateKey(entry)}>{journalDateLabel(entry, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</time>{entry.category && <> · {categoryLabel(entry.category)}</>}</p></header>
    {(notice || failure) && <p className={failure ? 'aj-error' : 'aj-notice'} role={failure ? 'alert' : 'status'}>{failure || notice}</p>}
    {editing ? <SavedJournalEditor userId={userId} entry={entry} onServerChanged={source.replace}
      onCancel={() => setEditing(false)} onSaved={(updated, cleared) => {
        source.replace(updated); setEditing(false); setNotice(cleared ? 'Changes saved.' : 'Changes saved. The device edit draft could not be cleared; discard the retained copy when storage is available.');
      }} /> : <div className="entry-layout">
      <article className="entry-paper"><div className="entry-text">{entry.content}</div>
        <EntryArtwork entryId={entry.id} title={presentation.title} />
        <Reflection entry={entry} onSummarize={summarize} state={summary} />
        <div className="entry-actions"><button className="aj-btn aj-btn-outline" type="button" onClick={startEdit} disabled={busy}>Edit</button>
          <button className="aj-btn aj-btn-danger" type="button" disabled={busy} onClick={() => {
            ++generation.current; request.current?.abort(); locked.current = false;
            setSummary({ busy: false, error: '' }); dialog.current?.showModal();
          }}>Delete</button></div>
      </article>
      <aside className="entry-about" aria-label="Journal metadata"><dl>
        <div><dt>Journal date</dt><dd>{journalDateLabel(entry)}</dd></div>
        <div><dt>Category</dt><dd>{categoryLabel(entry.category)}</dd></div>
        <div><dt>Created</dt><dd><time dateTime={entry.created_at}>{entryTimestamp(entry.created_at)}</time></dd></div>
        {entry.updated_at !== entry.created_at && <div><dt>Modified</dt><dd><time dateTime={entry.updated_at}>{entryTimestamp(entry.updated_at)}</time></dd></div>}
        <div><dt>Length</dt><dd>{presentation.words} words · {presentation.minutes} min read</dd></div>
      </dl></aside>
    </div>}
    <dialog ref={dialog} className="aj-dialog" aria-labelledby="delete-heading" onCancel={event => { if (busy) event.preventDefault(); }}>
      <h2 id="delete-heading">Delete this entry?</h2><p>This can’t be undone. The entry, its AI note and generated artwork will be removed.</p>
      <blockquote>{entry.content}</blockquote><div className="entry-actions">
        <button className="aj-btn aj-btn-quiet" type="button" disabled={busy} autoFocus onClick={() => dialog.current?.close()}>Cancel</button>
        <button className="aj-btn aj-btn-danger-solid" type="button" disabled={busy} onClick={confirmDelete}>{busy ? 'Deleting…' : 'Delete entry'}</button>
      </div>
    </dialog>
  </>;
}
function EntryContent({ id, userId }) {
  const source = useJournalEntry(id);
  const location = useLocation(), back = journalReturn(location.state, userId);
  return <main className="aj-page entry-page"><div className="aj-inner">
    <PageHeader /><Link to={back.to} state={back.state} className="aj-back">← {back.label}</Link>
    {source.entry && source.status === 'error' && <p className="aj-error" role="alert">Could not refresh this journal. Your current view and draft are kept. <button className="aj-btn aj-btn-quiet" type="button" onClick={source.reload}>Retry refresh</button></p>}
    {source.entry ? <SavedEntry key={source.entry.id} entry={source.entry} userId={userId} source={source} />
      : source.status === 'loading' ? <Skeleton count={2} className="entry-skeleton" />
        : source.status === 'missing' ? <StatePanel title="Entry not found" />
          : <StatePanel title="Couldn’t load this entry" tone="error" role="alert" action={<button className="aj-btn" type="button" onClick={source.reload}>Try again</button>}>{source.error}</StatePanel>}
  </div></main>;
}
export default function EntryPage() {
  const { id } = useParams(), { user } = useAuth();
  return <EntryContent key={`${user.id}:${id}`} id={id} userId={user.id} />;
}
