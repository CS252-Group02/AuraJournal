import ContextDiscussion from '../features/reflection-chat/ContextDiscussion.jsx';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { journalReturn } from '../features/journal/journalNavigation.js';
import NewJournalButton from '../features/journal/NewJournalButton.jsx';

import { useAuth } from '../auth/Auth.jsx';
import Spread from '../components/layout/Spread.jsx';
import { Skeleton, StatePanel } from '../components/ui/StatePanel.jsx';
import { useJournalEntries } from '../features/journal/useJournalEntries.js';
import WeekPixels from '../features/pixelMemories/PixelMemories.jsx';
import { ReflectionQuestions, ReflectionSummary, useSavedReflection } from '../features/reflection/SavedReflection.jsx';
import { addDays, entriesByDay, parseDateKey, startOfWeek, toDateKey, weekLabel } from '../features/reflection/week.js';
import { useLocalDay } from '../lib/useLocalDay.js';
import { useLumiSignal } from '../components/lumi/lumiContext.js';

function WeekPicker({ start, isCurrentWeek, onMove }) {
  return (
    <div className="week-picker" role="group" aria-label="Choose a week">
      <button type="button" className="aj-btn aj-btn-outline" onClick={() => onMove(-7)} aria-label="Previous week">←</button>
      <span className="week-picker-label" aria-live="polite">{isCurrentWeek ? 'This week' : weekLabel(start)}</span>
      <button type="button" className="aj-btn aj-btn-outline" onClick={() => onMove(7)} disabled={isCurrentWeek} aria-label="Next week">→</button>
    </div>
  );
}

export default function ReflectionPage() {
  useLumiSignal({ isReflecting: true });
  const { user } = useAuth();
  const { todayKey, timezone } = useLocalDay();
  const [params, setParams] = useSearchParams();
  const { entries, status, error, reload } = useJournalEntries();

  const thisWeek = startOfWeek(new Date());
  const requested = parseDateKey(params.get('week'));
  const start = requested ? startOfWeek(requested) : thisWeek;
  const weekKey = toDateKey(start);
  const isCurrentWeek = weekKey === toDateKey(thisWeek);

  const byDay = entriesByDay(entries, start);
  const weekCount = [...byDay.values()].reduce((total, list) => total + list.length, 0);

  function move(days) {
    const next = addDays(start, days);
    const nextParams = new URLSearchParams(params);
    if (toDateKey(next) === toDateKey(thisWeek)) nextParams.delete('week');
    else nextParams.set('week', toDateKey(next));
    setParams(nextParams);
  }

  let content;
  if (status === 'loading') {
    content = <Skeleton count={3} className="reflection-skeleton" />;
  } else if (status === 'error') {
    content = (
      <StatePanel icon="⚠" tone="error" role="alert" title="Couldn’t load your journals"
        action={<button type="button" className="aj-btn" onClick={reload}>Try again</button>}>
        {error}
      </StatePanel>
    );
  } else if (weekCount === 0) {
    content = (
      <StatePanel icon="✦" title={isCurrentWeek ? 'Nothing to recap yet' : 'A quiet week'}
        action={isCurrentWeek
          ? <NewJournalButton />
          : <button type="button" className="aj-btn aj-btn-outline" onClick={() => move(-7)}>See the week before</button>}>
        {isCurrentWeek ? null : `You didn’t write any entries ${weekLabel(start)}.`}
      </StatePanel>
    );
  } else {
    content = <WeekPixels key={user.id} weekStart={weekKey} todayKey={todayKey} timezone={timezone} userId={user.id} />;
  }

  return <WeekSpread key={`${user.id}:${weekKey}`} weekKey={weekKey} start={start} isCurrentWeek={isCurrentWeek} move={move}
    content={content} />;
}

function WeekSpread({ weekKey, start, isCurrentWeek, move, content }) {
  const reflection = useSavedReflection(weekKey);
  const { user } = useAuth();
  const location = useLocation();
  const back = journalReturn(location.state, user.id);
  const [params,setParams] = useSearchParams();
  const discussing=params.get('discuss')==='1';
  const question=params.has('question') ? reflection.data?.questions?.[Number(params.get('question'))] || '' : '';
  function discussion(value, index) {
    const next = new URLSearchParams(params);
    next.delete('question');
    if (value) next.set('discuss', '1');
    else next.delete('discuss');
    if (index !== undefined) next.set('question', String(index));
    setParams(next, { state: location.state });
  }
  return (
    <Spread className="reflection-page" leftRun={['Weekly Reflection', weekLabel(start)]} rightRun={discussing ? ['Discussion'] : undefined}
      left={<>
        {back.to.startsWith('/journal/day/') && <Link className="aj-back" to={back.to} state={back.state}>← {back.label}</Link>}
        <header className="aj-title reflection-title">
          <h1 className="visually-hidden">Weekly Reflection</h1>
          <WeekPicker start={start} isCurrentWeek={isCurrentWeek} onMove={move} />
        </header>
        <ReflectionSummary model={reflection} />
        {content}
      </>}
      right={discussing ? <ContextDiscussion key={`${weekKey}:${params.get('question')}`} context={`week:${weekKey}`} label={weekLabel(start)} question={question} onBack={() => discussion(false)} /> : <div className="bk-fill reflection-right">
        <nav className="book-actions reflection-navigation" aria-label="Saved conversations">
          <Link to={`/reflection-chat?week=${weekKey}`} className="aj-btn aj-btn-quiet">Reflection Chat</Link>
        </nav>
        <ReflectionQuestions model={reflection} onDiscuss={index => discussion(true,index)} />
        {!reflection.loading && !reflection.data?.questions?.length && <p className="bk-empty reflection-questions-empty">No reflection yet.</p>}
        <div className="book-actions reflection-discussion-actions"><button type="button" className="aj-btn aj-btn-outline" onClick={() => discussion(true)}>Discuss week</button></div>
      </div>} />
  );
}
