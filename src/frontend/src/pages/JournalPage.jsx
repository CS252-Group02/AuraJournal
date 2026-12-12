import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/Auth.jsx';
import { parseDateKey } from '../lib/localDate.js';
import { useLocalDay } from '../lib/useLocalDay.js';
import { StatePanel } from '../components/ui/StatePanel.jsx';
import CalendarPreview from '../features/calendar/CalendarPreview.jsx';
import { currentStreak, groupEntriesByDay } from '../features/calendar/calendarModel.js';
import JournalCard from '../features/journal/JournalCard.jsx';
import { useJournalEntries } from '../features/journal/useJournalEntries.js';
import { dailyReflection } from '../features/journal/homeContent.js';
import AccountMenu from '../components/layout/AccountMenu.jsx';
import NewJournalButton from '../features/journal/NewJournalButton.jsx';
import { usePreferences } from '../features/settings/usePreferences.js';
import NavigationIcon from '../components/layout/NavigationIcon.jsx';
import ResumeJournalDrafts from '../features/journal/ResumeJournalDrafts.jsx';
import { useRecoverableDrafts } from '../features/journal/useRecoverableDrafts.js';

function Companion() {
  return <aside className="home-companion" aria-label="A gentle reminder">
    <div className="home-companion-art" aria-hidden="true">
      <div className="home-companion-face"><span className="home-companion-eyes" /><span className="home-companion-blush" /></div>
    </div>
  </aside>;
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
  const ready = status === 'ready';
  return (
    <main className="aj-page home-page">
      <header className="home-header">
        <AccountMenu className="home-account" />
      </header>

      <section className="home-invitation" aria-labelledby="home-heading">
        <div className="home-date">
          <h1 id="home-heading" className="visually-hidden">Today</h1>
          <time dateTime={todayKey}>
            <span className="home-date-label">{today.toLocaleDateString(undefined, { weekday: 'long' })} · {today.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
            <span className="home-date-number">{today.getDate()}</span>
            <span className="home-date-month">{today.toLocaleDateString(undefined, { month: 'long' })}</span>
          </time>
        </div>
        {preferences.showQuote ? <div className="home-quote"><p className="aj-kicker">Quote of the day</p><blockquote>“{dailyReflection(todayKey)}”</blockquote></div>
          : <p className="home-greeting">A little space for your day.</p>}
        <div className="home-start">
          <NewJournalButton variant="today" className="home-record-link">
            <span className="home-record-halo" aria-hidden="true"><span className="home-record-circle"><NavigationIcon name={preferences.startWith === 'writing' ? 'history' : 'microphone'} /></span></span>
            <span className="home-record-label">New Journal</span>
          </NewJournalButton>
          <p>{ready && (byDay.get(todayKey)?.length || 0) > 0 ? 'There’s room for another moment today.' : 'Speak freely, or start with a few words.'}</p>
        </div>
        <Companion />
      </section>

      <ResumeJournalDrafts drafts={drafts} />

      <section className="home-journey" aria-labelledby="home-journey-heading">
        <h2 id="home-journey-heading" className="visually-hidden">Your journals</h2>
        {status === 'error' && <StatePanel title="Your journals are taking a little longer" tone="error" role="alert"
          action={<button className="aj-btn" type="button" onClick={reload}>Try again</button>}>{error}</StatePanel>}
        {status === 'loading' && <p className="home-loading" role="status">Gathering your moments…</p>}
        {ready && entries.length === 0 ? <div className="home-empty">
          <h2>Your story starts here</h2>
          <p>{drafts.length ? 'No saved journals yet. Continue an unfinished page, or begin a new one above.' : 'No journals yet. A thought, a small moment, a few spoken words—your first page can be simple.'}</p>
        </div> : <div className="home-activity">
          <section className="home-recent" aria-labelledby="home-recent-heading" aria-busy={status === 'loading'}>
            <div className="home-section-head"><h2 id="home-recent-heading">Recent pages</h2><Link to="/history">View all entries <span aria-hidden="true">↗</span></Link></div>
            {ready && entries.length > 0 && <ul>{entries.slice(0, 3).map(entry => <li key={entry.id}><JournalCard entry={entry} /></li>)}</ul>}
            {!ready && <p className="home-recent-placeholder">{status === 'loading' ? 'Your recent pages will appear here.' : 'Your saved pages will appear here when the connection returns.'}</p>}
          </section>
          <CalendarPreview todayKey={todayKey} byDay={byDay} status={status} />
        </div>}
        {ready && preferences.showStreak && streak.count > 0 && <p className="home-streak">{streak.count}-day streak</p>}
        {ready && invalidCount > 0 && <p className="home-calendar-note">Some entry dates are unavailable. You can still find those journals in <Link to="/history">Journal</Link>.</p>}
      </section>
    </main>
  );
}

export default function JournalPage() {
  const { user } = useAuth();
  return <HomeContent key={user.id} />;
}
