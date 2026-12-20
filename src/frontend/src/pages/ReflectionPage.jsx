import NewJournalButton from '../features/journal/NewJournalButton.jsx';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { useAuth } from '../auth/Auth.jsx';
import Spread from '../components/layout/Spread.jsx';
import { Skeleton, StatePanel } from '../components/ui/StatePanel.jsx';
import { useJournalEntries } from '../features/journal/useJournalEntries.js';
import WeekPixels from '../features/pixelMemories/PixelMemories.jsx';
import { chatApi } from '../features/reflection-chat/chatApi.js';
import { ReflectionQuestions, ReflectionSummary, useSavedReflection } from '../features/reflection/SavedReflection.jsx';
import { addDays, entriesByDay, parseDateKey, startOfWeek, toDateKey, weekLabel } from '../features/reflection/week.js';
import { useLocalDay } from '../lib/useLocalDay.js';

function WeekPicker({ start, isCurrentWeek, onMove }) {
  return (
    <div className="week-picker" role="group" aria-label="Choose a week">
      <button type="button" className="aj-btn aj-btn-outline" onClick={() => onMove(-7)} aria-label="Previous week">←</button>
      <span className="week-picker-label" aria-live="polite">{isCurrentWeek ? 'This week' : weekLabel(start)}</span>
      <button type="button" className="aj-btn aj-btn-outline" onClick={() => onMove(7)} disabled={isCurrentWeek} aria-label="Next week">→</button>
    </div>
  );
}

export function AskAboutWeek({ label }) {
  const navigate = useNavigate();
  const [state, setState] = useState({ busy: false, error: '' });
  async function ask() {
    if (state.busy) return;
    setState({ busy: true, error: '' });
    try {
      const chat = await chatApi.create();
      navigate(`/reflection-chat/${chat.id}`, { state: { draft: `What stood out in my journals from ${label}?` } });
    } catch (error) {
      setState({ busy: false, off: error.status === 404, error: error.message || 'Could not start a chat. Try again.' });
    }
  }
  if (state.off) return <p className="week-ask saved-reflection-note" role="status">Reflection Chat is turned off on this server right now.</p>;
  return (
    <div className="week-ask">
      <button type="button" className="aj-btn aj-btn-outline" disabled={state.busy} onClick={ask}>
        {state.busy ? 'Starting chat…' : 'Ask about this week'}
      </button>
      {state.error && <p role="alert">{state.error}</p>}
    </div>
  );
}

export default function ReflectionPage() {
  const { user } = useAuth();
  const { todayKey, timezone } = useLocalDay();
  const [params, setParams] = useSearchParams();
  const { entries, status, error, reload } = useJournalEntries();

  const thisWeek = startOfWeek(new Date());
  const requested = parseDateKey(params.get('week'));
  const start = requested && requested < thisWeek ? startOfWeek(requested) : thisWeek;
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
    content={content} ask={status === 'ready' && weekCount > 0 ? <AskAboutWeek label={weekLabel(start)} /> : null} />;
}

function WeekSpread({ weekKey, start, isCurrentWeek, move, content, ask }) {
  const reflection = useSavedReflection(weekKey);
  return (
    <Spread className="reflection-page" leftRun={['Weekly review', weekLabel(start)]} rightRun={['Questions for you']}
      left={<>
        <header className="aj-title reflection-title">
          <h1 className="visually-hidden">Weekly recap</h1>
          <WeekPicker start={start} isCurrentWeek={isCurrentWeek} onMove={move} />
        </header>
        <ReflectionSummary model={reflection} />
        {content}
      </>}
      right={<div className="bk-fill reflection-right">
        <ReflectionQuestions model={reflection} />
        {!reflection.loading && !reflection.data?.questions?.length && <p className="bk-empty reflection-questions-empty">Generate a reflection to get questions about this week.</p>}
        {ask && <div className="reflection-ask"><h2 className="bk-lab">Discuss this week</h2>{ask}</div>}
      </div>} />
  );
}
