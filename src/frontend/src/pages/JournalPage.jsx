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

function Companion() {
  return <aside className="home-companion" aria-label="A gentle reminder">
    <div className="home-companion-art" aria-hidden="true">
      <div className="home-companion-face"><span className="home-companion-eyes" /><span className="home-companion-blush" /></div>
    </div>
  </aside>;
}

function HomeContent() {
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
        <nav className="home-nav" aria-label="Your journal">
          <Link to="/dashboard">Dashboard</Link><Link to="/history">History</Link><Link to="/reflection">Weekly recap</Link>
        </nav>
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
        {preferences.showQuote && <div className="home-quote"><p className="aj-kicker">Quote of the day</p><blockquote>“{dailyReflection(todayKey)}”</blockquote></div>}
        <div className="home-start">
          <NewJournalButton className="home-record-link">
            <span className="home-record-halo" aria-hidden="true"><span className="home-record-circle"><span /></span></span>
            <span className="home-record-label">New Journal</span>
          </NewJournalButton>
        </div>
        <Companion />
      </section>

      <section className="home-journey" aria-labelledby="home-journey-heading">
        <div className="home-journey-heading"><h2 id="home-journey-heading" className="visually-hidden">Your journals</h2>
          {ready && preferences.showStreak && <p className="home-streak">{streak.count > 0 ? `${streak.count}-day streak` : ''}</p>}
        </div>
        {status === 'error' && <StatePanel title="Your journals are taking a little longer" tone="error" role="alert"
          action={<button className="aj-btn" type="button" onClick={reload}>Try again</button>}>{error}</StatePanel>}
        {status === 'loading' && <p className="home-loading" role="status">Gathering your moments…</p>}
        <div className="home-activity">
          <CalendarPreview todayKey={todayKey} byDay={byDay} status={status} />
          <section className="home-recent" aria-labelledby="home-recent-heading" aria-busy={status === 'loading'}>
            <div className="home-section-head"><h2 id="home-recent-heading">Recent pages</h2><Link to="/history">View all entries <span aria-hidden="true">↗</span></Link></div>
            {ready && entries.length > 0 && <ul>{entries.slice(0, 3).map(entry => <li key={entry.id}><JournalCard entry={entry} /></li>)}</ul>}
            {ready && entries.length === 0 && <div className="home-empty"><span aria-hidden="true">✦</span><p>No journals yet.</p><NewJournalButton className="home-text-button" /></div>}
            {!ready && <p className="home-recent-placeholder">{status === 'loading' ? 'Loading…' : 'Could not load your journals.'}</p>}
          </section>
        </div>
        {ready && invalidCount > 0 && <p className="home-calendar-note">Some entry dates are unavailable. You can still find those journals in <Link to="/history">History</Link>.</p>}
      </section>
    </main>
  );
}

export default function JournalPage() {
  const { user } = useAuth();
  return <HomeContent key={user.id} />;
}
