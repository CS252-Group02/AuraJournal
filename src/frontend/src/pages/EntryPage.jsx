import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/Auth.jsx';
import { api, getAuthEpoch } from '../lib/api.js';
import Spread from '../components/layout/Spread.jsx';
import JournalLink from '../features/journal/JournalLink.jsx';
import EntryRow from '../features/journal/EntryRow.jsx';
import { useJournalEntries } from '../features/journal/useJournalEntries.js';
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
import ContextDiscussion from '../features/reflection-chat/ContextDiscussion.jsx';
import EntryArtwork from '../features/journal/EntryArtwork.jsx';
import JournalPhotos from '../features/journal/JournalPhotos.jsx';
import { categoryLabel, hasJournalChanges } from '../features/journal/journalValidation.js';
import { journalReturn } from '../features/journal/journalNavigation.js';
import { useLumi } from '../components/lumi/lumiContext.js';
import { analyzeLocalMood } from '../features/music/localMoodAnalyzer.js';
import { fetchEntryMood, saveEntryMood } from '../features/music/musicApi.js';
import { useMusic } from '../features/music/MusicContext.jsx';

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
        <p className="entry-note-source">Written by AI. It can be wrong.</p>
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

function SavedEntry({ entry, userId, source, top }) {
  const navigate = useNavigate(), location = useLocation();
  const lumi = useLumi();
  const music = useMusic();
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
  const setViewingEntryMood = music?.setViewingEntryMood;
  const clearViewingEntryMood = music?.clearViewingEntryMood;
  const triggerLumiMood = lumi?.triggerMood;
  useEffect(() => {
    if (editing || !setViewingEntryMood) return undefined;
    const controller = new AbortController();
    const epoch = getAuthEpoch();
    const fallbackLevel = analyzeLocalMood(entry.content).level;
    const isJustSaved = location.state?.createdEntryId === entry.id;
    fetchEntryMood(entry.id, { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted || epoch !== getAuthEpoch()) return;
        const hasServerMood = Number.isInteger(result?.mood_level);
        if (!hasServerMood && isJustSaved) {
          setViewingEntryMood(entry.id, fallbackLevel);
          return;
        }
        const level = hasServerMood ? result.mood_level : fallbackLevel;
        setViewingEntryMood(entry.id, level);
        triggerLumiMood?.(level);
      })
      .catch(() => {
        if (controller.signal.aborted || epoch !== getAuthEpoch()) return;
        setViewingEntryMood(entry.id, fallbackLevel);
        if (!isJustSaved) triggerLumiMood?.(fallbackLevel);
      });
    return () => {
      controller.abort();
      clearViewingEntryMood?.();
    };
  }, [entry.id, entry.content_version, entry.updated_at, editing, setViewingEntryMood, clearViewingEntryMood, triggerLumiMood]);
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
  const [params, setParams] = useSearchParams();
  const discuss = params.get('discuss') === '1';
  function setDiscuss(value) {
    const next = new URLSearchParams(params);
    if (value) next.set('discuss', '1');
    else next.delete('discuss');
    // Carry the return destination without replaying the post-save celebration.
    setParams(next, { state: { journalOrigin: location.state?.journalOrigin } });
  }
  const presentation = journalPresentation(entry);
  const dateLabel = journalDateLabel(entry, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const status = (notice || failure) && <p className={failure ? 'aj-error' : 'bk-toast aj-notice'} role={failure ? 'alert' : 'status'}>{failure || notice}</p>;
  const runs = { leftRun: ['Your saved entry', journalDateLabel(entry, { weekday: 'short', day: 'numeric', month: 'short' })], rightRun: [presentation.title] };
  return <>
    {editing ? <SavedJournalEditor userId={userId} entry={entry} onServerChanged={source.replace} {...runs}
      aside={<>{top}{status}<h1 className="bk-h entry-edit-heading">Editing <span className="bk-soft">{presentation.title}</span></h1></>}
      onCancel={() => setEditing(false)} onSaved={(updated, cleared) => {
        const contentChanged = updated.content !== entry.content;
        source.replace(updated); setEditing(false); setNotice(cleared ? 'Changes saved.' : 'Changes saved. The device edit draft could not be cleared; discard the retained copy when storage is available.');
        if (contentChanged && music?.commitSavedEntryMood) {
          const epoch = getAuthEpoch();
          const localLevel = analyzeLocalMood(updated.content).level;
          music.commitSavedEntryMood(updated, localLevel);
          saveEntryMood(updated.id, { analyze: true, fallbackMoodLevel: localLevel })
            .then(result => {
              if (epoch !== getAuthEpoch()) return;
              if (result && Number.isInteger(result.mood_level)) {
                music.commitSavedEntryMood(updated, result.mood_level);
              }
            })
            .catch(() => {});
        }
      }} /> : <Spread className="entry-spread" {...runs}
      left={discuss ? <ContextDiscussion context={`entry:${entry.id}`} label={presentation.title} onBack={() => setDiscuss(false)} /> : <>
        {top}{status}
        <header className="entry-title"><h1 className="bk-h">{presentation.title}</h1>
          <p className="bk-meta-s"><time dateTime={journalDateKey(entry)}>{dateLabel}</time>{entry.category && <> · {categoryLabel(entry.category)}</>}</p></header>
        <aside className="entry-about" aria-label="Journal metadata"><dl className="bk-rv">
          <div><dt>Journal date</dt><dd>{journalDateLabel(entry)}</dd></div>
          <div><dt>Category</dt><dd>{categoryLabel(entry.category)}</dd></div>
          <div><dt>Created</dt><dd><time dateTime={entry.created_at}>{entryTimestamp(entry.created_at)}</time></dd></div>
          {entry.updated_at !== entry.created_at && <div><dt>Modified</dt><dd><time dateTime={entry.updated_at}>{entryTimestamp(entry.updated_at)}</time></dd></div>}
          <div><dt>Length</dt><dd>{presentation.words} words · {presentation.minutes} min read</dd></div>
        </dl></aside>
        <JournalLink to={`/journal/day/${journalDateKey(entry)}`} className="aj-btn aj-btn-quiet">View day</JournalLink>
        <SameDay entry={entry} />
      </>}
      right={<article className="entry-paper">
        <div className="bk-seg entry-actions entry-mode" role="group" aria-label="Entry view">
          <button type="button" aria-pressed="true">Read</button>
          <button type="button" onClick={startEdit} disabled={busy}>Edit</button>
        </div>
        <h2 className="bk-h entry-paper-title">{presentation.title}</h2>
        {entry.category && <p className="entry-tags"><span className="bk-cat">{categoryLabel(entry.category)}</span></p>}
        <div className="entry-text bk-prose bk-ruled">{entry.content}</div>
        <JournalPhotos entryId={entry.id} photos={entry.photos} reload={source.reload} />
        <EntryArtwork entryId={entry.id} title={presentation.title} />
        <Reflection entry={entry} onSummarize={summarize} state={summary} />
        <div className="book-actions entry-reflection-actions"><button className="aj-btn aj-btn-outline" onClick={() => setDiscuss(true)}>Discuss</button></div>
      </article>}
      rightFoot={<div className="entry-actions entry-foot">
        <span className="bk-meta-s">{presentation.words} words · {presentation.minutes} min read</span><span className="gap" />
        <button className="aj-btn aj-btn-danger" type="button" disabled={busy} onClick={() => {
          ++generation.current; request.current?.abort(); locked.current = false;
          setSummary({ busy: false, error: '' }); dialog.current?.showModal();
        }}>Delete</button></div>} />}
    <dialog ref={dialog} className="aj-dialog" aria-labelledby="delete-heading" onCancel={event => { if (busy) event.preventDefault(); }}>
      <h2 id="delete-heading">Delete this entry?</h2><p>This can’t be undone. The entry, its AI note and generated artwork will be removed.</p>
      <blockquote>{entry.content}</blockquote><div className="aj-dialog-actions">
        <button className="aj-btn aj-btn-quiet" type="button" disabled={busy} autoFocus onClick={() => dialog.current?.close()}>Cancel</button>
        <button className="aj-btn aj-btn-danger-solid" type="button" disabled={busy} onClick={confirmDelete}>{busy ? 'Deleting…' : 'Delete entry'}</button>
      </div>
    </dialog>
  </>;
}
function SameDay({ entry }) {
  const key = journalDateKey(entry);
  const { entries } = useJournalEntries(key ? `/api/entries?start=${key}&end=${key}` : null);
  const others = entries.filter(item => item.id !== entry.id && journalDateKey(item) === key);
  if (!others.length) return null;
  return <section className="entry-same-day" aria-labelledby="same-day-heading">
    <h2 id="same-day-heading" className="bk-lab">Also on this day</h2>
    <ul className="bk-rows">{others.map(item => <li key={item.id}><EntryRow entry={item} when="time" /></li>)}</ul>
  </section>;
}
function EntryState({ top, children }) {
  return <Spread className="entry-spread" leftRun={['Your saved entry']} rightRun={['']} left={top} right={children} />;
}
function EntryContent({ id, userId }) {
  const source = useJournalEntry(id);
  const location = useLocation(), back = journalReturn(location.state, userId);
  const lumi = useLumi();
  useLayoutEffect(() => {
    const createdId = location.state?.createdEntryId;
    if (!createdId || createdId !== id) return;
    const preloadedEvent = location.state?.streakEvent;
    if (preloadedEvent?.extended_today === true) {
      lumi?.celebrateStreak?.(preloadedEvent, { key: location.key || createdId });
    }
  }, [id, location.key, location.state?.createdEntryId, location.state?.streakEvent, lumi]);
  useEffect(() => {
    const createdId = location.state?.createdEntryId;
    if (!createdId || createdId !== id) return;
    if (location.state?.streakEvent !== undefined) return;
    const controller = new AbortController();
    api(`/api/recap/streak-event?entry_id=${encodeURIComponent(createdId)}`, { signal: controller.signal })
      .then(event => {
        if (!controller.signal.aborted && event?.extended_today) {
          lumi?.celebrateStreak?.(event, { key: location.key || createdId });
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [id, location.key, location.state?.createdEntryId, location.state?.streakEvent, lumi]);
  const top = <>
    <Link to={back.to} state={back.state} className="aj-back">← {back.label}</Link>
    {source.entry && source.status === 'error' && <p className="aj-error" role="alert">Could not refresh this journal. Your current view and draft are kept. <button className="aj-btn aj-btn-quiet" type="button" onClick={source.reload}>Retry refresh</button></p>}
  </>;
  return <main className="spread-host entry-page">
    {source.entry ? <SavedEntry key={source.entry.id} entry={source.entry} userId={userId} source={source} top={top} />
      : <EntryState top={top}>{source.status === 'loading' ? <Skeleton count={2} className="entry-skeleton" />
        : source.status === 'missing' ? <StatePanel title="Entry not found" />
          : <StatePanel title="Couldn’t load this entry" tone="error" role="alert" action={<button className="aj-btn" type="button" onClick={source.reload}>Try again</button>}>{source.error}</StatePanel>}</EntryState>}
  </main>;
}
export default function EntryPage() {
  const { id } = useParams(), { user } = useAuth();
  return <EntryContent key={`${user.id}:${id}`} id={id} userId={user.id} />;
}
