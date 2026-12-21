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
  return <Spread className="day-spread" leftRun={['Journal', label]} rightRun={[discussing ? 'Discussion' : 'Your pages']}
    left={<>
      <Link to="/history" className="aj-back">Journal</Link>
      <header className="day-heading"><h1 className="bk-h">{label}</h1>
      <nav className="book-actions day-navigation" aria-label="Choose day">
        {date > '0001-01-01' && <Link className="aj-btn aj-btn-quiet" to={`/journal/day/${toDateKey(addDays(day,-1))}`}>Previous day</Link>}
        {date < '9999-12-31' && <Link className="aj-btn aj-btn-quiet" to={`/journal/day/${toDateKey(addDays(day,1))}`}>Next day</Link>}
      </nav>
      </header>
      {status === 'loading' && <p role="status">Loading journals...</p>}
      {status === 'error' && <div className="day-status" role="alert"><p>{error}</p><button className="aj-btn aj-btn-outline" onClick={reload}>Retry</button></div>}
      {status === 'ready' && !entries.length && <p>No journals</p>}
      <ul className="bk-rows day-entries" aria-label="Journals for this day">{entries.map(entry => <li key={entry.id}>
        <button type="button" className="day-entry" aria-pressed={selected?.id === entry.id}
          onClick={() => {const next=new URLSearchParams(params);next.set('entry',entry.id);next.delete('discuss');setParams(next);}}>{journalPresentation(entry).title}</button>
      </li>)}</ul>
      <div className="book-actions day-actions">
        <JournalLink className="aj-btn" to={`/journal/new?date=${date}`}>New journal</JournalLink>
        {entries.length > 0 && <button className="aj-btn aj-btn-outline" onClick={() => discuss(true)}>Discuss day</button>}
        <JournalLink className="aj-btn aj-btn-quiet" to={`/reflection?week=${toDateKey(startOfWeek(day))}`}>View week</JournalLink>
      </div>
    </>}
    right={discussing && entries.length > 0 ? <ContextDiscussion context={`day:${date}`} label={label} onBack={() => discuss(false)} /> : selected ? <>
      <header className="day-preview-heading"><h2 className="bk-h">{journalPresentation(selected).title}</h2>
        <JournalLink className="aj-btn aj-btn-outline" to={`/journal/${selected.id}`}>Open entry</JournalLink>
      </header>
      <div className="entry-text bk-prose">{selected.content}</div>
    </> : null} />;
}
