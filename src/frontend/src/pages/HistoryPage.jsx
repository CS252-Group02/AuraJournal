import { JOURNAL_CATEGORIES, categoryLabel } from '../features/journal/journalValidation.js';
import { useJournalCategoryCounts } from '../features/journal/useJournalCategoryCounts.js';
import JournalLink from '../features/journal/JournalLink.jsx';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/Auth.jsx';
import PageHeader from '../components/layout/PageHeader.jsx';
import { Skeleton, StatePanel } from '../components/ui/StatePanel.jsx';
import JournalCard from '../features/journal/JournalCard.jsx';
import JournalCardArtwork from '../features/journal/JournalCardArtwork.jsx';
import { journalPresentation } from '../features/journal/entryText.js';
import { entryTimestamp, groupJournalMonths, journalDateKey, journalDateLabel } from '../features/journal/formatEntryDate.js';
import { entrySearchPath, journalSearchError, readSearchParams } from '../features/journal/journalSearch.js';
import { getLastOpened } from '../features/journal/recentlyOpened.js';
import { useJournalEntries } from '../features/journal/useJournalEntries.js';
import { useJournalEntry } from '../features/journal/useJournalEntry.js';
import { useFlip } from '../lib/motion.js';
import NewJournalButton from '../features/journal/NewJournalButton.jsx';

function RecentlyOpened({ entry, openedAt }) {
  const view = journalPresentation(entry);
  return <section className="history-recent" aria-labelledby="recent-heading">
    <div className="aj-section-head"><h2 id="recent-heading">Recently opened</h2></div>
    <JournalLink to={`/journal/${entry.id}`} className="recent-card">
      <div className="recent-body"><span className="aj-kicker">Last opened · {entryTimestamp(openedAt)}</span>
        <h3>{view.title}</h3>{view.preview && <p>{view.preview}</p>}
        <div className="recent-meta"><time dateTime={journalDateKey(entry)}>{journalDateLabel(entry)}</time>
          <span>{view.minutes} min read</span><span className="recent-open">Open entry ↗</span></div>
      </div>
    </JournalLink>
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
  const categoryCounts = useJournalCategoryCounts(search);
  const searching = Boolean(search.q || search.start || search.end || search.category || search.sort === 'oldest' || filter === 'ai');
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { if (source.status === 'ready') setLoaded(true); }, [source.status]);
  const visible = useMemo(() => source.entries.filter(entry => filter !== 'ai' || entry.ai_summary), [source.entries, filter]);
  const last = getLastOpened(userId);
  const fromList = !searching && last && source.entries.find(entry => entry.id === last.id);
  const recent = useJournalEntry(!searching && !error && source.status === 'ready' && last && !fromList ? last.id : null);
  const recentEntry = fromList || (!searching && recent.entry?.id === last?.id && recent.status === 'ready' && recent.entry);
  const box = useRef(null), filterBox = useRef(null), filterButton = useRef(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilters = [search.start, search.end, search.category, filter === 'ai', search.sort === 'oldest'].filter(Boolean).length;
  useEffect(() => {
    if (!filtersOpen) return;
    function outside(event) { if (!filterBox.current?.contains(event.target)) setFiltersOpen(false); }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [filtersOpen]);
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
    {recentEntry && !searching && <RecentlyOpened entry={recentEntry} openedAt={last.openedAt} />}
    {visible.length === 0 && source.status === 'ready' ? <StatePanel title={searching ? 'Nothing matches' : 'No journals yet'}
      action={searching ? <button className="aj-btn aj-btn-quiet" type="button" onClick={clearSearch}>Clear filters</button> : <NewJournalButton />}>
      {searching ? filter === 'ai' ? 'No matching entries have an AI reflection.' : 'Try another keyword or journal date range.' : null}</StatePanel> :
      <section ref={box} aria-label="Journal results" aria-busy={source.status === 'loading'} className={source.status === 'loading' ? 'history-refreshing' : undefined}>
        <div className="aj-section-head"><h2>{source.status === 'error' ? 'Previous results' : searching ? 'Results' : 'All entries'}</h2>
          <span role="status">{visible.length} {visible.length === 1 ? 'entry' : 'entries'}</span></div>
        {groupJournalMonths(visible).map(group => <div key={group.key} className="history-month">
          <h3 className="aj-kicker history-month-label">{group.label} · {group.entries.length} {group.entries.length === 1 ? 'entry' : 'entries'}</h3>
          <div className="history-grid">{group.entries.map(entry => <JournalCard key={entry.id} entry={entry}
            artwork={<JournalCardArtwork key={`${entry.id}:${entry.updated_at}`} entryId={entry.id} />} />)}</div>
        </div>)}
      </section>}
  </>;
  return <main className="aj-page history-page"><div className="aj-inner"><PageHeader />
    <header className="aj-title"><h1>Your journal</h1></header>
    {location.state?.notice && <p className="aj-notice" role="status">{location.state.notice}</p>}
    <div className="history-toolbar">
      <label className="aj-search"><span className="visually-hidden">Search your journals</span><span aria-hidden="true">⌕</span>
        <input type="search" value={query} placeholder="Search" onChange={event => setInput({ key: location.key, text: event.target.value })} /></label>
      <div className="history-filter" ref={filterBox} onKeyDown={event => {
        if (event.key === 'Escape' && filtersOpen) { event.preventDefault(); setFiltersOpen(false); filterButton.current?.focus(); }
      }}>
        <button ref={filterButton} type="button" className="aj-btn aj-btn-outline history-filter-toggle" aria-expanded={filtersOpen}
          aria-controls="history-filter-menu" onClick={() => setFiltersOpen(open => !open)}>
          Filters{activeFilters > 0 && <span className="history-filter-count"><span className="visually-hidden">, </span>{activeFilters}<span className="visually-hidden"> active</span></span>}
        </button>
        {filtersOpen && <div id="history-filter-menu" className="history-filter-menu" role="group" aria-label="Journal filters">
          <label className="aj-date"><span>From</span><input type="date" aria-label="From journal date" value={search.start} max={search.end || '9999-12-31'} min="0001-01-01" onChange={event => update({ start: event.target.value })} /></label>
          <label className="aj-date"><span>To</span><input type="date" aria-label="To journal date" value={search.end} min={search.start || '0001-01-01'} max="9999-12-31" onChange={event => update({ end: event.target.value })} /></label>
          <label className="aj-select"><span>Show</span><select aria-label="Show entries" value={filter} onChange={event => update({ filter: event.target.value })}>
            <option value="all">All entries</option><option value="ai">With AI reflection</option></select></label>
          <label className="aj-select"><span>Sort</span><select aria-label="Sort by journal date" value={search.sort} onChange={event => update({ sort: event.target.value })}>
            <option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
          <button className="aj-btn aj-btn-quiet" type="button" onClick={clearSearch} disabled={!activeFilters && !query}>Clear filters</button>
        </div>}
      </div>
    </div>
    <nav className="history-categories" aria-label="Journal categories">
      {Object.entries({ '': 'All journals', ...JOURNAL_CATEGORIES, uncategorized: 'Uncategorized' }).map(([value, label]) =>
        <button key={value} type="button" className="aj-btn aj-btn-quiet" aria-pressed={search.category === value}
          onClick={() => update({ category: value })}>{label}{categoryCounts && <span> ({value ? categoryCounts[value] || 0 : Object.values(categoryCounts).reduce((total, count) => total + count, 0)})</span>}</button>)}
    </nav>
    {(search.q || activeFilters > 0) && <div className="history-active-filters" aria-label="Active filters">
      {Object.entries({ q: search.q, category: search.category && categoryLabel(search.category), start: search.start && `From ${search.start}`,
        end: search.end && `To ${search.end}`, filter: filter === 'ai' && 'With AI reflection', sort: search.sort === 'oldest' && 'Oldest first' })
        .filter(([, value]) => value).map(([key, value]) => <button key={key} className="aj-btn aj-btn-quiet" type="button"
          aria-label={`Clear ${value}`} onClick={() => update({ [key]: '' })}>{value} ×</button>)}
      <button type="button" className="aj-btn aj-btn-quiet" onClick={clearSearch}>Reset all</button>
    </div>}
    {content}
  </div></main>;
}
export default function HistoryPage() {
  const { user } = useAuth();
  return <HistoryContent key={user.id} userId={user.id} />;
}
