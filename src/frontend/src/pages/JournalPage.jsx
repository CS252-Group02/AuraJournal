import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/Auth.jsx';
import { parseDateKey, toDateKey } from '../lib/localDate.js';
import { useLocalDay } from '../lib/useLocalDay.js';
import { StatePanel } from '../components/ui/StatePanel.jsx';
import Spread from '../components/layout/Spread.jsx';
import NavigationIcon from '../components/layout/NavigationIcon.jsx';
import { currentStreak, groupEntriesByDay } from '../features/calendar/calendarModel.js';
import EntryRow, { entryTime } from '../features/journal/EntryRow.jsx';
import JournalLink from '../features/journal/JournalLink.jsx';
import { journalDateLabel } from '../features/journal/formatEntryDate.js';
import { useJournalEntries } from '../features/journal/useJournalEntries.js';
import { dailyReflection } from '../features/journal/homeContent.js';
import { usePreferences } from '../features/settings/usePreferences.js';
import { useLumi, useLumiSignal } from '../components/lumi/lumiContext.js';
import ResumeJournalDrafts from '../features/journal/ResumeJournalDrafts.jsx';
import { useRecoverableDrafts } from '../features/journal/useRecoverableDrafts.js';

function weekCount(byDay, today) {
  const start = new Date(today); start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  let count = 0;
  for (let day = new Date(start); day <= today; day.setDate(day.getDate() + 1)) count += byDay.get(toDateKey(day))?.length || 0;
  return count;
}

function StartChoice({ to, icon, title, primary }) {
  return <JournalLink to={to} className={`bk-choice${primary ? ' is-primary' : ''}`}>
    <span className="bk-ci" aria-hidden="true"><NavigationIcon name={icon} /></span>
    <span><b>{title}</b></span>
  </JournalLink>;
}

function HomeContent() {
  const { user } = useAuth();
  const drafts = useRecoverableDrafts(user.id);
  const { entries, status, error, reload } = useJournalEntries();
  const { todayKey, timezone } = useLocalDay();
  const today = parseDateKey(todayKey);
  const { byDay, invalidCount } = useMemo(() => groupEntriesByDay(entries), [entries, timezone]);
  const streak = useMemo(() => currentStreak(byDay, today), [byDay, todayKey, timezone]);
  const [preferences] = usePreferences();
  const lumi = useLumi();
  const ready = status === 'ready';
  const todays = byDay.get(todayKey) || [];
  const thisWeek = weekCount(byDay, today);
  const replayStreak = () => {
    const today_index = (today.getDay() + 6) % 7;
    const start = new Date(today);
    start.setDate(start.getDate() - today_index);
    const week_days = Array.from({ length: 7 }, (_, i) => {
      const day = new Date(start);
      day.setDate(start.getDate() + i);
      return (byDay.get(toDateKey(day))?.length || 0) > 0;
    });
    lumi?.celebrateStreak?.({
      previous_streak: Math.max(0, streak.count - 1),
      current_streak: Math.max(1, streak.count),
      extended_today: true,
      week_days,
      today_index,
    }, { force: true });
  };
  useLumiSignal({
    streakDays: ready ? streak.count : 0,
    hasEntryToday: ready && todays.length > 0,
    hasRecapData: ready && entries.length > 0,
  });
  const shown = todays.length ? todays : entries.slice(0, 3);
  const month = today.toLocaleDateString(undefined, { month: 'long' });
  const last = entries[0] && entryTime(entries[0]);
  const writing = preferences.startWith === 'writing';
  const left = <>
    <h1 id="home-heading" className="visually-hidden">Today</h1>
    <time className="bk-date home-date" dateTime={todayKey}>
      <b className="home-date-number">{today.getDate()}</b>
      <span className="home-date-label">{today.toLocaleDateString(undefined, { weekday: 'long' })}, {month}</span>
    </time>
    {preferences.showQuote ? <blockquote className="bk-quote home-quote">{dailyReflection(todayKey)}</blockquote>
      : <p className="bk-quote home-greeting">What part of today would you like to keep?</p>}
    {ready && entries.length > 0 && <dl className="bk-meta home-stats">
      {preferences.showStreak && <div className="home-streak"><dt>Streak</dt><dd className="big"><button type="button" className="home-streak-trigger" onClick={replayStreak} title="Replay streak celebration">{streak.count} <small>{streak.count === 1 ? 'day' : 'days'}</small><svg className="home-streak-flame" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12.5 2.5c.4 3-1.4 5.1-3 6.9-1.4 1.6-2.5 3.1-2.5 5.2a5 5 0 0 0 10 0c0-3.1-2-5.4-3.7-7.4-.5-.6-.8-1.4-.8-4.7Z" fill="currentColor" /><path d="M12 10.6c-.9 1.1-1.6 2-1.6 3.3a2.2 2.2 0 0 0 4.4 0c0-1.4-.9-2.4-2.8-3.3Z" fill="#fff5d6" /></svg></button></dd></div>}
      <div><dt>Today</dt><dd className="big">{todays.length} <small>{todays.length === 1 ? 'page' : 'pages'}</small></dd></div>
      <div><dt>This week</dt><dd className="big">{thisWeek} <small>{thisWeek === 1 ? 'page' : 'pages'}</small></dd></div>
      {last && <div><dt>Last</dt><dd>{todays.length ? last : journalDateLabel(entries[0], { month: 'short', day: 'numeric' })}</dd></div>}
    </dl>}
    <section className="home-recent" aria-labelledby="home-recent-heading" aria-busy={status === 'loading'}>
      <h2 id="home-recent-heading" className="bk-lab">{todays.length ? 'Earlier today' : 'Recent pages'}</h2>
      {status === 'error' && <StatePanel title="Your journals are taking a little longer" tone="error" role="alert"
        action={<button className="aj-btn" type="button" onClick={reload}>Try again</button>}>{error}</StatePanel>}
      {status === 'loading' && <p className="home-loading bk-fine" role="status">Gathering your moments…</p>}
      {ready && entries.length === 0 && <div className="home-empty">
        <h2 className="bk-h">Your story starts here</h2>
        <p className="bk-fine">No journals yet.</p>
      </div>}
      {ready && shown.length > 0 && <ul className="bk-rows">{shown.map(entry => <li key={entry.id}>
        <EntryRow entry={entry} when={todays.length ? 'time' : 'date'} className="journal-card" /></li>)}</ul>}
      {ready && entries.length > 0 && <p className="home-all"><Link className="bk-fine" to="/history">View all entries <span aria-hidden="true">→</span></Link></p>}
      {ready && invalidCount > 0 && <p className="home-calendar-note bk-fine">Some entry dates are unavailable. You can still find those journals in <Link to="/history">History</Link>.</p>}
    </section>
  </>;
  const right = <>
    <h2 className="bk-h">Today’s page</h2>
    <ResumeJournalDrafts drafts={drafts} />
    <h3 className="bk-lab">{drafts.length ? 'Or start a new page' : 'Start a new page'}</h3>
    <div className="bk-two home-start">
      <StartChoice to="/journal/new" icon="write" title="Write" primary={writing} />
      <StartChoice to="/record" icon="microphone" title="Record" primary={!writing} />
    </div>
    <JournalLink to="/journal/new" className="bk-ruled home-anywhere">Start anywhere…</JournalLink>
  </>;
  return <Spread className="home-page" aria-labelledby="home-heading" leftRun={['AuraJournal', `${month} ${today.getFullYear()}`]}
    rightRun={['Today']} leftLabel="Today at a glance" rightLabel="Today’s page" left={left} right={right} />;
}

export default function JournalPage() {
  const { user } = useAuth();
  return <HomeContent key={user.id} />;
}
