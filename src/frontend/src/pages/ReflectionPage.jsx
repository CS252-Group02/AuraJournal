import WeekConversation from '../features/reflection-chat/WeekConversation.jsx';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { journalReturn } from '../features/journal/journalNavigation.js';
import NewJournalButton from '../features/journal/NewJournalButton.jsx';

import { useAuth } from '../auth/Auth.jsx';
import Spread from '../components/layout/Spread.jsx';
import { Skeleton, StatePanel } from '../components/ui/StatePanel.jsx';
import { useJournalEntries } from '../features/journal/useJournalEntries.js';
import WeekPixels from '../features/pixelMemories/PixelMemories.jsx';
import { ReflectionSummary, useSavedReflection } from '../features/reflection/SavedReflection.jsx';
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
    nextParams.delete('question');
    nextParams.delete('discuss');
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
  const [params] = useSearchParams();
  const questions = reflection.data?.questions ?? [];
  const question = params.get('discuss') === '1' && params.has('question')
    ? questions[Number(params.get('question'))] : undefined;
  return (
    <Spread className="reflection-page" leftRun={['Weekly Reflection', weekLabel(start)]}
      left={<>
        {back.to.startsWith('/journal/day/') && <Link className="aj-back" to={back.to} state={back.state}>← {back.label}</Link>}
        <header className="aj-title reflection-title">
          <h1 className="visually-hidden">Weekly Reflection</h1>
          <WeekPicker start={start} isCurrentWeek={isCurrentWeek} onMove={move} />
        </header>
        <ReflectionSummary model={reflection} />
        {content}
      </>}
      right={<WeekConversation weekKey={weekKey} label={weekLabel(start)} questions={questions} initialQuestion={question} />} />
  );
}
