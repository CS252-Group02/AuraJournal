import Calendar from '../features/calendar/Calendar.jsx';
import { useCalendarView } from '../features/calendar/useCalendarView.js';
import { groupEntriesByDay, monthKey } from '../features/calendar/calendarModel.js';
import { journalOrigin } from '../features/journal/journalNavigation.js';
import { JOURNAL_CATEGORIES, categoryLabel } from '../features/journal/journalValidation.js';
import { useJournalCategoryCounts } from '../features/journal/useJournalCategoryCounts.js';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/Auth.jsx';
import Spread from '../components/layout/Spread.jsx';
import EntryRow from '../features/journal/EntryRow.jsx';
import { Skeleton, StatePanel } from '../components/ui/StatePanel.jsx';
import JournalCard from '../features/journal/JournalCard.jsx';
import JournalCardArtwork from '../features/journal/JournalCardArtwork.jsx';
import { entryTimestamp, groupJournalMonths } from '../features/journal/formatEntryDate.js';
import { entrySearchPath, journalSearchError, readSearchParams } from '../features/journal/journalSearch.js';
import { getLastOpened } from '../features/journal/recentlyOpened.js';
import { useJournalEntries } from '../features/journal/useJournalEntries.js';
import { useJournalEntry } from '../features/journal/useJournalEntry.js';
import { useFlip } from '../lib/motion.js';
import NewJournalButton from '../features/journal/NewJournalButton.jsx';

function RecentlyOpened({ entry, openedAt }) {
  return <section className="history-recent" aria-labelledby="recent-heading">
    <h2 id="recent-heading" className="bk-lab">Recently opened · {entryTimestamp(openedAt)}</h2>
    <EntryRow entry={entry} className="recent-card" />
  </section>;
}
function HistoryContent({ userId }) {
  const location = useLocation(), [params, setParams] = useSearchParams();
  const search = readSearchParams(params), error = journalSearchError(search);
  const filter = params.get('filter') === 'ai' ? 'ai' : 'all';
  const [input, setInput] = useState({ key: location.key, text: search.q });
  const locationRef = useRef(location); locationRef.current = location;
  useLayoutEffect(() => { setInput({ key: location.key, text: search.q }); }, [location.key]);
  const query = input.key === location.key ? input.text : search.q;
  function update(changes) {
    const next = new URLSearchParams(window.location.search);
    const all = { ...(input.key === location.key ? { q: input.text.trim() } : {}), ...changes };
    for (const [key, value] of Object.entries(all)) {
      if (!value || (key === 'filter' && value === 'all') || (key === 'sort' && value === 'newest')) next.delete(key);
      else next.set(key, value);
    }
    if (next.toString() !== new URLSearchParams(window.location.search).toString()) setParams(next);
  }
  useEffect(() => {
    if (input.key !== location.key || input.text.trim() === search.q) return;
    const key = location.key, originalSearch = location.search;
    const timer = setTimeout(() => {
      if (locationRef.current.key === key && window.location.search === originalSearch) update({ q: input.text.trim() });
    }, 300);
    return () => clearTimeout(timer);
  }, [input, location.key, search.q, location.search]);
  function clearSearch() {
    const next = new URLSearchParams(params);
    ['q', 'start', 'end', 'sort', 'filter', 'category'].forEach(key => next.delete(key));
    setInput({ key: '', text: '' }); setParams(next);
  }
  const source = useJournalEntries(entrySearchPath(search));
  const navigate=useNavigate();
  const calendar=useCalendarView();
  const calendarView=params.get('view')==='calendar';
  function changeView(view) { update({ view: view === 'calendar' ? view : '' }); }
  const categoryCounts = useJournalCategoryCounts(search);
  const filtering = Boolean(search.q || search.start || search.end || search.category || filter === 'ai');
  const searching = filtering || search.sort === 'oldest';
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { if (source.status === 'ready') setLoaded(true); }, [source.status]);
  const visible = useMemo(() => source.entries.filter(entry => filter !== 'ai' || entry.ai_summary), [source.entries, filter]);
  const { byDay } = groupEntriesByDay(visible);
  const monthCount = [...byDay].filter(([date]) => date.startsWith(`${monthKey(calendar.month)}-`))
    .reduce((sum, [, entries]) => sum + entries.length, 0);
  function openDay(key) {
    const next = new URLSearchParams(params);
    next.set('view', 'calendar'); next.set('month', key.slice(0, 7)); next.set('date', key);
    navigate(`/journal/day/${key}`, { state: { journalOrigin: journalOrigin(location, userId, { to: `/history?${next}` }) } });
  }
  const last = getLastOpened(userId);
  const fromList = !searching && last && source.entries.find(entry => entry.id === last.id);
  const recent = useJournalEntry(!calendarView && !searching && !error && source.status === 'ready' && last && !fromList ? last.id : null);
  const recentEntry = fromList || (!searching && recent.entry?.id === last?.id && recent.status === 'ready' && recent.entry);
  const box = useRef(null);
  const activeFilters = [search.start, search.end, search.category, filter === 'ai', !calendarView && search.sort === 'oldest'].filter(Boolean).length;
  useFlip(box, visible.map(entry => entry.id).join(','), { selector: '.journal-card', keyOf: element => element.getAttribute('href') });
  let content;
  if (error) content = <StatePanel title="Check your filters" role="alert" action={<button className="aj-btn aj-btn-quiet" type="button" onClick={clearSearch}>Clear filters</button>}>{error}</StatePanel>;
  else if (source.status === 'loading' && (!loaded || source.entries.length === 0)) content = <Skeleton count={6} className="history-grid" />;
  else if (source.status === 'error' && source.entries.length === 0) content = <StatePanel title="Couldn’t load your journals" tone="error" role="alert"
    action={<button className="aj-btn" type="button" onClick={source.reload}>Try again</button>}>{source.error}</StatePanel>;
  else content = <>
    {source.status === 'loading' && <p className="history-refresh-status" role="status">Refreshing journals…</p>}
    {source.status === 'error' && <StatePanel title="Couldn’t load your journals" tone="error" role="alert"
      action={<button className="aj-btn" type="button" onClick={source.reload}>Try again</button>}>{source.error}{source.entries.length > 0 && ' Showing the previous results.'}</StatePanel>}
    {visible.length === 0 && source.status === 'ready' ? <StatePanel title={searching ? 'Nothing matches' : 'No journals yet'}
      action={searching ? <button className="aj-btn aj-btn-quiet" type="button" onClick={clearSearch}>Clear filters</button> : <NewJournalButton />}>
      {searching ? filter === 'ai' ? 'No matching entries have an AI reflection.' : 'Try another keyword or journal date range.' : null}</StatePanel> :
      <section ref={box} aria-label="Journal results" aria-busy={source.status === 'loading'} className={source.status === 'loading' ? 'history-refreshing' : undefined}>
        <p className="visually-hidden" role="status">{visible.length} {visible.length === 1 ? 'entry' : 'entries'}</p>
        {groupJournalMonths(visible).map(group => <div key={group.key} className="history-month">
          <h3 className="bk-lab history-month-label">{group.label} · {group.entries.length} {group.entries.length === 1 ? 'entry' : 'entries'}</h3>
          <div className="history-grid">{group.entries.map(entry => <JournalCard key={entry.id} entry={entry}
            artwork={<JournalCardArtwork key={`${entry.id}:${entry.updated_at}`} entryId={entry.id} />} />)}</div>
        </div>)}
      </section>}
  </>;
  const total = visible.length;
  const heading = source.status === 'error' ? 'Previous results' : search.q ? `${total} ${total === 1 ? 'page mentions' : 'pages mention'} “${search.q}”` : searching ? 'Results' : 'All entries';
  const left = <>
    <header className="history-title"><h1 className="bk-h">History</h1>
      <div className="bk-seg history-views" role="group" aria-label="History view">
        <button type="button" aria-controls="history-results" onClick={() => changeView('list')} aria-pressed={!calendarView}>List</button>
        <button type="button" aria-controls="history-results" onClick={() => changeView('calendar')} aria-pressed={calendarView}>Calendar</button>
      </div>
    </header>
    {location.state?.notice && <p className="aj-notice bk-note" role="status">{location.state.notice}</p>}
    <label className="bk-search aj-search"><span className="visually-hidden">Search your journals</span><span aria-hidden="true">⌕</span>
      <input type="search" value={query} placeholder="Search your pages" onChange={event => setInput({ key: location.key, text: event.target.value })} /></label>
    <details className="history-filter-panel">
    <summary>Filters{activeFilters > 0 && <span className="bk-meta-s">{activeFilters}</span>}</summary>
    <div className="history-filters" role="group" aria-label="Journal filters">
      <label className="bk-field"><span>From</span><input type="date" aria-label="From journal date" value={search.start} max={search.end || '9999-12-31'} min="0001-01-01" onChange={event => update({ start: event.target.value })} /></label>
      <label className="bk-field"><span>To</span><input type="date" aria-label="To journal date" value={search.end} min={search.start || '0001-01-01'} max="9999-12-31" onChange={event => update({ end: event.target.value })} /></label>
      <label className="bk-field"><span>Show</span><select aria-label="Show entries" value={filter} onChange={event => update({ filter: event.target.value })}>
        <option value="all">All entries</option><option value="ai">With AI reflection</option></select></label>
      {!calendarView && <label className="bk-field"><span>Sort</span><select aria-label="Sort by journal date" value={search.sort} onChange={event => update({ sort: event.target.value })}>
        <option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>}
    </div>
    <h2 className="bk-lab">Category</h2>
    <nav className="history-categories bk-chips" aria-label="Journal categories">
      {Object.entries({ '': 'All journals', ...JOURNAL_CATEGORIES, uncategorized: 'Uncategorized' }).map(([value, label]) =>
        <button key={value} type="button" className="bk-chip" aria-pressed={search.category === value}
          onClick={() => update({ category: value })}>{label}{categoryCounts && <small>{value ? categoryCounts[value] || 0 : Object.values(categoryCounts).reduce((sum, count) => sum + count, 0)}</small>}</button>)}
    </nav>
    </details>
    {(search.q || activeFilters > 0) && <div className="history-active-filters bk-chips" aria-label="Active filters">
      {Object.entries({ q: search.q, category: search.category && categoryLabel(search.category), start: search.start && `From ${search.start}`,
        end: search.end && `To ${search.end}`, filter: filter === 'ai' && 'With AI reflection', sort: !calendarView && search.sort === 'oldest' && 'Oldest first' })
        .filter(([, value]) => value).map(([key, value]) => <button key={key} className="bk-chip" type="button"
          aria-label={`Clear ${value}`} onClick={() => update({ [key]: '' })}>{value} ×</button>)}
      <button type="button" className="bk-chip" onClick={clearSearch}>Clear filters</button>
    </div>}
    {!calendarView && recentEntry && !searching && !error && <RecentlyOpened entry={recentEntry} openedAt={last.openedAt} />}
  </>;
  const resultCount = calendarView ? monthCount : total;
  const resultLabel = source.status === 'ready'
    ? `${resultCount} ${(calendarView ? filtering : searching) ? 'matching ' : ''}${resultCount === 1 ? 'entry' : 'entries'}`
    : source.status === 'loading' ? 'Loading...' : 'Unavailable';
  return <Spread className="history-page" leftRun={['History', 'Search · Filters']}
    rightRun={[calendarView ? 'Calendar' : 'List', resultLabel]}
    leftLabel="Find a page" rightLabel="Journal results" left={left} right={<div id="history-results">
      {!calendarView && !error && !(source.status === 'loading' && !loaded) && <h2 className="bk-h history-heading">{heading}</h2>}
      {calendarView && !error ? <>
        {source.status === 'loading' && <p className="history-refresh-status" role="status">Loading journals...</p>}
        {source.status === 'error' && <StatePanel title="Couldn’t load your journals" tone="error" role="alert"
          action={<button className="aj-btn" type="button" onClick={source.reload}>Try again</button>}>{source.error}</StatePanel>}
        <Calendar month={calendar.month} todayKey={calendar.todayKey} selectedKey={calendar.selectedKey} byDay={byDay} status={source.status}
          onMonthChange={calendar.changeMonth} onToday={calendar.goToday} onSelectDate={openDay} dayLinks />
      </> : content}
    </div>} />;
}
export default function HistoryPage() {
  const { user } = useAuth();
  return <HistoryContent key={user.id} userId={user.id} />;
}
