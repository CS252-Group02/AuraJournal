import JournalLink from '../journal/JournalLink.jsx';
import { Link } from 'react-router-dom';
import JournalCompanion from '../../components/ui/JournalCompanion.jsx';
import { journalPresentation } from '../journal/entryText.js';
import { weekLabel } from '../reflection/week.js';
import { parseDateKey } from '../../lib/localDate.js';
import { journalDayKey, reflectionScope } from './dashboardModel.js';
import { useDashboardReflection } from './useDashboardReflection.js';
import NewJournalButton from '../journal/NewJournalButton.jsx';

function PendingSection({ status }) {
  return <p className="dashboard-muted" role="status">{status === 'loading'
    ? 'Gathering your journal activity…' : 'Unavailable until your journals can be loaded. Use Refresh entries to try again.'}</p>;
}

export function Activity({ activity, status, todayKey, timezone }) {
  return <section className="dashboard-activity" aria-label="Journaling activity" aria-busy={status === 'loading'}>
    {status !== 'ready' ? <PendingSection status={status} /> : <>
      <dl>
        <div><dt>Current streak</dt><dd>{activity.current.count}<span> {activity.current.count === 1 ? 'day' : 'days'}</span></dd></div>
        <div><dt>Longest streak</dt><dd>{activity.longest}<span> {activity.longest === 1 ? 'day' : 'days'}</span></dd></div>
        <div><dt>Journal entries</dt><dd>{activity.total}<span> in all</span></dd></div>
        <div><dt>Days journaled</dt><dd>{activity.activeDays}<span> through today</span></dd></div>
      </dl>
      <p className="dashboard-fine">{activity.current.count ? '' : 'No current streak. '}{activity.todayCount
        ? `${activity.todayCount} ${activity.todayCount === 1 ? 'entry is' : 'entries are'} dated today`
        : 'Nothing dated today'}{timezone ? ` · ${timezone}` : ''}</p>
    </>}
  </section>;
}

export function MonthlyOverview({ summary, month, status, onSelectDate }) {
  const label = month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const comparison = summary.comparison;
  const previousLabel = comparison && parseDateKey(`${comparison.previousMonth}-01`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  return <section className="dashboard-month" aria-label={`${label} summary`} aria-busy={status === 'loading'}>
    {status !== 'ready' ? <PendingSection status={status} /> : <>
      <p className="dashboard-month-counts"><strong>{summary.count}</strong> {summary.count === 1 ? 'entry' : 'entries'} across{' '}
        <strong>{summary.activeDays}</strong> {summary.activeDays === 1 ? 'journal day' : 'journal days'}.</p>
      {summary.mostActive ? <p className="dashboard-fine">Most entries on{' '}
        <button type="button" className="dashboard-text-action" onClick={() => onSelectDate(summary.mostActive.key)}>
          {parseDateKey(summary.mostActive.key).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
        </button>{' '}· {summary.mostActive.count} {summary.mostActive.count === 1 ? 'entry' : 'entries'}
        {summary.mostActive.tiedDays > 1 ? ` (${summary.mostActive.tiedDays} dates tied; earliest shown)` : ''}.</p>
        : <p className="dashboard-fine">No journals this month.</p>}
      {comparison && <p className="dashboard-fine">{comparison.delta === 0 ? 'The same number of entries' : `${Math.abs(comparison.delta)} ${Math.abs(comparison.delta) === 1 ? 'entry' : 'entries'} ${comparison.delta > 0 ? 'more' : 'fewer'}`}{' '}
        than {previousLabel}{comparison.throughDay ? ` (first ${comparison.throughDay} ${comparison.throughDay === 1 ? 'day' : 'days'})` : ''}
</p>}
      {summary.futureCount > 0 && <p className="dashboard-fine">Includes {summary.futureCount} {summary.futureCount === 1 ? 'entry' : 'entries'} dated after today.</p>}
    </>}
  </section>;
}

export function ReflectionBody({ state, generate, reload }) {
  if (state.status === 'loading') return <p role="status" className="dashboard-muted">Creating your weekly reflection…</p>;
  if (state.status === 'error') return <div className="dashboard-reflection-error" role="alert">
    <p>{state.error}</p>
    {state.code !== 413 && <button type="button" className="aj-btn aj-btn-outline" onClick={state.code === 409 ? reload : generate}>
      {state.code === 409 ? 'Refresh entries' : 'Try again'}</button>}
  </div>;
  if (state.status === 'ready') return state.data.entry_count ? <div className="dashboard-reflection-result">
    <span className="aj-kicker">AI-generated · {state.data.entry_count} {state.data.entry_count === 1 ? 'entry' : 'entries'} dated this week</span>
    <p>{state.data.summary}</p>
    <ul>{state.data.highlights.map((highlight, index) => <li key={index}>{highlight.text}
      <span className="dashboard-highlight-sources">{highlight.entry_ids.map((id, source) => <JournalLink key={id} to={`/journal/${encodeURIComponent(id)}`}>
        View entry{highlight.entry_ids.length > 1 ? ` ${source + 1}` : ''}</JournalLink>)}</span>
    </li>)}</ul>
    <button type="button" className="aj-btn aj-btn-outline" onClick={generate}>Regenerate recap</button>
  </div> : <p className="dashboard-muted">No entries remain in this week. <button className="aj-btn aj-btn-quiet" type="button" onClick={reload}>Refresh entries</button></p>;
  return <div className="dashboard-reflection-invite">
    <p className="dashboard-fine">Sends this week’s text to AI.</p>
    <button type="button" className="aj-btn aj-btn-outline" onClick={generate}>Generate weekly recap</button>
  </div>;
}

function WeeklyReflection({ week, userId, timezone, reload }) {
  const scope = reflectionScope(userId, week, timezone);
  const { state, generate } = useDashboardReflection({ scope, startKey: week.startKey, timezone, enabled: week.sources.length > 0 });
  return <ReflectionBody state={state} generate={generate} reload={reload} />;
}

export function WeeklyRecap({ week, status, userId, timezone, reload, onSelectDate }) {
  const delta = week.count - week.previous.count;
  const comparison = delta === 0 ? 'The same number of entries' : `${Math.abs(delta)} ${Math.abs(delta) === 1 ? 'entry' : 'entries'} ${delta > 0 ? 'more' : 'fewer'}`;
  return <section className="dashboard-week" aria-labelledby="dashboard-week-heading" aria-busy={status === 'loading'}>
    <div className="dashboard-section-heading"><h2 id="dashboard-week-heading">This week</h2><Link to="/reflection">Weekly recap ↗</Link></div>
    {status !== 'ready' ? <PendingSection status={status} /> : <>
      <p className="dashboard-fine">{weekLabel(parseDateKey(week.startKey))}</p>
      <p className="dashboard-week-story">{week.count
        ? <>You’ve kept <strong>{week.count} {week.count === 1 ? 'entry' : 'entries'}</strong> across <strong>{week.activeDays} {week.activeDays === 1 ? 'day' : 'days'}</strong> so far this week.</>
        : 'No entries this week yet.'}</p>
      <p className="dashboard-fine">{comparison} than last week ({week.previous.count})</p>
      <ol className="dashboard-week-days" aria-label="This week’s journal days">
        {week.days.map(day => <li key={day.key}>
          <button type="button" disabled={day.future} className={day.count ? 'has-entries' : ''}
            aria-label={`${parseDateKey(day.key).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}, ${day.future ? 'upcoming' : `${day.count} ${day.count === 1 ? 'entry' : 'entries'}`}`}
            onClick={() => onSelectDate(day.key)}>
            <span>{parseDateKey(day.key).toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
            <span className="dashboard-week-mark" aria-hidden="true">{day.count ? '•' : '·'}</span>
          </button>
        </li>)}
      </ol>
      {week.sources.length > 0 && <WeeklyReflection week={week} userId={userId} timezone={timezone} reload={reload} />}
    </>}
  </section>;
}

export function RecentEntries({ entries, status }) {
  return <section className="dashboard-recent" aria-labelledby="dashboard-recent-heading" aria-busy={status === 'loading'}>
    <div className="dashboard-section-heading"><h2 id="dashboard-recent-heading">Recent memories</h2><Link to="/history">All entries ↗</Link></div>
    {status !== 'ready' ? <PendingSection status={status} /> : entries.length === 0
      ? <p className="dashboard-muted">No journals yet.</p>
      : <ul className="dashboard-recent-list">{entries.slice(0, 3).map(entry => {
        const key = journalDayKey(entry);
        return <li key={entry.id}><JournalLink to={`/journal/${encodeURIComponent(entry.id)}`}>
          {key ? <time className="aj-kicker" dateTime={key}>{parseDateKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</time>
            : <span className="aj-kicker">Date unavailable</span>}
          <h3>{journalPresentation(entry).title}</h3>
          {journalPresentation(entry).preview && <p>{journalPresentation(entry).preview}</p>}
          <span className="dashboard-recent-open">Open entry ↗</span>
        </JournalLink></li>;
      })}</ul>}
  </section>;
}

export function DashboardCompanion({ activity, week, status }) {
  return <JournalCompanion>
    <NewJournalButton className="aj-btn aj-btn-quiet" />
  </JournalCompanion>;
}
