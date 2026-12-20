import NewJournalButton from '../features/journal/NewJournalButton.jsx';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/Auth.jsx';
import Spread from '../components/layout/Spread.jsx';
import { StatePanel } from '../components/ui/StatePanel.jsx';
import Calendar from '../features/calendar/Calendar.jsx';
import { monthKey } from '../features/calendar/calendarModel.js';
import { useCalendarView } from '../features/calendar/useCalendarView.js';
import EntryRow, { categoryTone } from '../features/journal/EntryRow.jsx';
import { useJournalEntries } from '../features/journal/useJournalEntries.js';
import { parseDateKey } from '../lib/localDate.js';
import { activitySummary, indexJournalDays, monthlyActivity, weeklyActivity } from '../features/dashboard/dashboardModel.js';
import { Activity, MonthlyOverview, WeeklyRecap } from '../features/dashboard/DashboardSections.jsx';

function SelectedDayEntries({ dateKey, entries }) {
  const [visibleCount, setVisibleCount] = useState(20);
  const date = parseDateKey(dateKey);
  const label = date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  return (
    <section className="dashboard-day-entries" aria-labelledby="dashboard-day-heading">
      <h2 id="dashboard-day-heading" className="visually-hidden">{label}</h2>
      <div className="bk-day" aria-hidden="true"><b>{date.getDate()}</b>
        <span>{date.toLocaleDateString(undefined, { weekday: 'long' })}<br />{date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span></div>
      {entries.length > 0 && <div className="dashboard-day-strip" aria-hidden="true">
        {entries.map(entry => <i key={entry.id} className={`tone-${categoryTone(entry.category)}`} />)}</div>}
      <p className="bk-meta-s dashboard-day-count" role="status">{entries.length} {entries.length === 1 ? 'journal' : 'journals'} on this date</p>
      {entries.length === 0 ? <p className="bk-empty">No journals on this date</p> : <>
        <ul className="bk-rows dashboard-entry-list">
          {entries.slice(0, visibleCount).map(entry => <li key={entry.id}><EntryRow entry={entry} when="time" className="journal-card" /></li>)}
        </ul>
        {visibleCount < entries.length && <button type="button" className="aj-btn aj-btn-outline dashboard-more"
          onClick={() => setVisibleCount(count => count + 20)}>Show more journals</button>}
      </>}
    </section>
  );
}

function DashboardContent({ user }) {
  const { entries, status, error, reload } = useJournalEntries();
  const view = useCalendarView();
  const displayedMonth = monthKey(view.month);
  const { byDay, invalidCount } = useMemo(() => indexJournalDays(entries), [entries, view.timezone]);
  const activity = useMemo(() => activitySummary(entries, byDay, view.todayKey), [entries, byDay, view.todayKey]);
  const monthly = useMemo(() => monthlyActivity(byDay, displayedMonth, view.todayKey), [byDay, displayedMonth, view.todayKey]);
  const week = useMemo(() => weeklyActivity(byDay, view.todayKey), [byDay, view.todayKey]);
  const ready = status === 'ready';

  return (
    <Spread className="dashboard-page" aria-labelledby="dashboard-heading"
      leftRun={['Your journey', view.month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })]}
      rightRun={[ready && view.selectedKey ? 'This day at a glance' : 'This week']}
      left={<>
        <h1 id="dashboard-heading" className="visually-hidden">Your journey</h1>
        {status === 'loading' && <p className="dashboard-status" role="status">Loading your journal activity…</p>}
        {status === 'error' && <StatePanel title="Couldn’t load your journals" tone="error" role="alert"
          action={<button type="button" className="aj-btn" onClick={reload}>Try again</button>}>{error}</StatePanel>}
        {ready && invalidCount > 0 && <p className="dashboard-status" role="status">
          {invalidCount} {invalidCount === 1 ? 'entry could' : 'entries could'} not be placed on the calendar because the date is unavailable. <Link to="/history">View them in Journal.</Link>
        </p>}
        {ready && entries.length === 0 && <StatePanel title="No journals yet" action={<NewJournalButton />} />}
        <Calendar month={view.month} todayKey={view.todayKey} selectedKey={view.selectedKey}
          byDay={byDay} status={status} onMonthChange={view.changeMonth} onToday={view.goToday} onSelectDate={view.selectDate}>
          <MonthlyOverview summary={monthly} month={view.month} status={status} />
        </Calendar>
      </>}
      right={<>
        {ready && view.selectedKey ? <SelectedDayEntries key={view.selectedKey} dateKey={view.selectedKey} entries={byDay.get(view.selectedKey) || []} />
          : null}
        <WeeklyRecap week={week} status={status} userId={user.id} timezone={view.timezone} reload={reload} onSelectDate={view.selectDate} />
        <Activity activity={activity} status={status} />
      </>} />
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  return <DashboardContent key={user.id} user={user} />;
}
