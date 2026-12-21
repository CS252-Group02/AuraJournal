import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/Auth.jsx';
import Spread from '../components/layout/Spread.jsx';
import { useJournalEntries } from '../features/journal/useJournalEntries.js';
import JournalLink from '../features/journal/JournalLink.jsx';
import ContextDiscussion from '../features/reflection-chat/ContextDiscussion.jsx';
import { parseDateKey, addDays, toDateKey } from '../lib/localDate.js';
import { journalPresentation } from '../features/journal/entryText.js';
import { startOfWeek } from '../features/reflection/week.js';

export default function DayPage() {
  const { user } = useAuth(), { date } = useParams();
  return <Day key={`${user.id}:${date}`} date={date} />;
}
function Day({ date }) {
  const day = parseDateKey(date), [params, setParams] = useSearchParams();
  const { entries, status, error, reload } = useJournalEntries(day ? `/api/entries?start=${date}&end=${date}` : null);
  const selected = entries.find(e => e.id === params.get('entry')) || entries[0];
  const discussing = params.get('discuss') === '1';
  function discuss(value) { const next = new URLSearchParams(params); if(value) next.set('discuss','1');else next.delete('discuss');setParams(next); }
  if (!day) return <Spread left={<h1>Invalid date</h1>} right={<Link to="/history">Journal</Link>} />;
  const label = day.toLocaleDateString(undefined, {year:'numeric',month:'long',day:'numeric'});
  return <Spread leftRun={['Journal', label]} rightRun={[discussing ? 'Discussion' : 'Your pages']}
    left={<>
      <Link to="/history" className="aj-back">Journal</Link><h1 className="bk-h">{label}</h1>
      <nav className="entry-actions" aria-label="Choose day">
        {date > '0001-01-01' && <Link to={`/journal/day/${toDateKey(addDays(day,-1))}`}>Previous day</Link>}
        {date < '9999-12-31' && <Link to={`/journal/day/${toDateKey(addDays(day,1))}`}>Next day</Link>}
      </nav>
      {status === 'loading' && <p role="status">Loading journals...</p>}
      {status === 'error' && <p role="alert">{error}<button onClick={reload}>Retry</button></p>}
      {status === 'ready' && !entries.length && <p>No journals</p>}
      <ul className="bk-rows">{entries.map(entry => <li key={entry.id}>
        <button type="button" className="aj-btn aj-btn-quiet" aria-pressed={selected?.id === entry.id}
          onClick={() => {const next=new URLSearchParams(params);next.set('entry',entry.id);next.delete('discuss');setParams(next);}}>{journalPresentation(entry).title}</button>
      </li>)}</ul>
      <div className="entry-actions">
        <JournalLink to={`/journal/new?date=${date}`}>New journal</JournalLink>
        {entries.length > 0 && <button className="aj-btn" onClick={() => discuss(true)}>Discuss day</button>}
        <JournalLink to={`/reflection?week=${toDateKey(startOfWeek(day))}`}>View week</JournalLink>
      </div>
    </>}
    right={discussing && entries.length > 0 ? <ContextDiscussion context={`day:${date}`} label={label} onBack={() => discuss(false)} /> : selected ? <>
      <h2 className="bk-h">{journalPresentation(selected).title}</h2><p className="entry-text bk-prose">{selected.content}</p>
      <JournalLink className="aj-btn" to={`/journal/${selected.id}`}>Open entry</JournalLink>
    </> : null} />;
}
