import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import JournalLink from '../journal/JournalLink.jsx';
import { parseDateKey, toDateKey } from '../../lib/localDate.js';
import { calendarKeyboardDate, HEATMAP, heatLevel, monthCells, monthKey, parseMonthKey, shiftMonth } from './calendarModel.js';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export default function Calendar({ month, todayKey, selectedKey, byDay, status, onMonthChange, onToday, onSelectDate, dayLinks = false, children }) {
  const location = useLocation();
  const displayedMonth = monthKey(month);
  const cells = useMemo(() => monthCells(month), [displayedMonth]);
  const monthLabel = month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const preferredFocus = selectedKey || (todayKey.startsWith(`${displayedMonth}-`) ? todayKey : toDateKey(cells.find(Boolean)));
  const [focusedKey, setFocusedKey] = useState(preferredFocus);
  const controls = useRef(new Map());
  const pendingFocus = useRef(null);
  const ready = status === 'ready';
  const tabKey = focusedKey.startsWith(`${displayedMonth}-`) ? focusedKey : preferredFocus;

  useEffect(() => {
    // Today/date-picker/URL changes update the grid's tab stop without stealing
    // focus from the control used to select the date. Keyboard moves own focus.
    if (!pendingFocus.current) setFocusedKey(preferredFocus);
  }, [preferredFocus]);

  useEffect(() => {
    if (pendingFocus.current && controls.current.has(pendingFocus.current)) {
      controls.current.get(pendingFocus.current).focus();
      pendingFocus.current = null;
    }
  }, [focusedKey, displayedMonth, ready]);

  function moveFocus(event, date) {
    const next = calendarKeyboardDate(date, event.key);
    if (!next) return;
    event.preventDefault();
    const key = toDateKey(next);
    pendingFocus.current = key;
    setFocusedKey(key);
    if (monthKey(next) !== displayedMonth) onMonthChange(next);
    // Home/End can point to the already focused day and need no rerender.
    else if (key === focusedKey) { controls.current.get(key)?.focus(); pendingFocus.current = null; }
  }

  const previous = shiftMonth(month, -1), next = shiftMonth(month, 1);

  return (
    <section className="calendar" aria-label="Journal calendar">
      <div className="calendar-heading">
        <h2 id="calendar-month" aria-live="polite" aria-atomic="true">{monthLabel}</h2>
      </div>
      <div className="calendar-navigation">
        <div role="group" aria-label="Calendar month navigation">
          <button type="button" aria-label="Previous month" disabled={monthKey(previous) === displayedMonth}
            onClick={() => onMonthChange(previous, -1)}>←</button>
          <button type="button" onClick={onToday}>Today</button>
          <button type="button" aria-label="Next month" disabled={monthKey(next) === displayedMonth}
            onClick={() => onMonthChange(next, 1)}>→</button>
        </div>
        <label className="calendar-month-picker"><span className="visually-hidden">Jump to month</span>
          <input type="month" aria-label="Jump to month" value={displayedMonth} min="1000-01" max="9999-12"
            onChange={event => { const value = parseMonthKey(event.target.value); if (value) onMonthChange(value); }} />
        </label>
        <p id="calendar-help" className="visually-hidden">Select a date to open its journal.</p>
      </div>
      <table className="calendar-grid" role="grid" aria-labelledby="calendar-month" aria-describedby="calendar-help"
        aria-busy={status === 'loading'}>
        <thead><tr role="row">{WEEKDAYS.map(day => (
          <th key={day} scope="col" role="columnheader"><abbr title={day}>{day.slice(0, 3)}</abbr></th>
        ))}</tr></thead>
        <tbody>{Array.from({ length: cells.length / 7 }, (_, row) => (
          <tr key={row} role="row">{cells.slice(row * 7, row * 7 + 7).map((date, column) => {
            if (!date) return <td key={`empty-${column}`} role="gridcell" className="calendar-empty" />;
            const key = toDateKey(date);
            const entries = ready ? byDay.get(key) || [] : [];
            const count = entries.length;
            const color = HEATMAP[heatLevel(count)].color;
            const label = `${date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}, ${ready
              ? `${count} ${count === 1 ? 'journal' : 'journals'}`
              : 'journal activity unavailable'}${key === todayKey ? ', today' : ''}`;
            const properties = {
              className: `calendar-day${key === todayKey ? ' is-today' : ''}${key === selectedKey ? ' is-selected' : ''}`,
              style: { '--calendar-day-color': color },
              'aria-label': label,
              'aria-current': key === todayKey ? 'date' : undefined,
              tabIndex: ready && key === tabKey ? 0 : -1,
              ref: element => { if (element) controls.current.set(key, element); else controls.current.delete(key); },
              onFocus: () => setFocusedKey(key),
              onKeyDown: event => moveFocus(event, date),
              'data-date': key,
              'data-level': heatLevel(count),
            };
            const content = <><span>{date.getDate()}</span>{count > 0 && <span className="calendar-entry-dot" aria-hidden="true" />}</>;
            return (
              <td key={key} role="gridcell" aria-selected={key === selectedKey}>
                {((dayLinks && ready) || count === 1)
                  ? <JournalLink {...properties} originTo={(() => {
                    const params = new URLSearchParams(location.search); params.set('month', displayedMonth); params.set('date', key);
                    return `${dayLinks ? "/history" : "/dashboard"}?${params}`;
                  })()} to={dayLinks ? `/journal/day/${key}` : `/journal/${encodeURIComponent(entries[0].id)}`}
                    onClick={event => {
                      if (!event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { if (!dayLinks) onSelectDate(key); }
                    }}>{content}</JournalLink>
                  : <button {...properties} type="button" disabled={!ready} onClick={() => onSelectDate(key)}>{content}</button>}
              </td>
            );
          })}</tr>
        ))}</tbody>
      </table>
      <label className="calendar-date-picker">
        <span className="visually-hidden">Choose a date to view journal entries</span>
        <input type="date" value={selectedKey || ''} min="1000-01-01" max="9999-12-31" disabled={!ready}
          onChange={event => { if (parseDateKey(event.target.value)) onSelectDate(event.target.value); }} />
      </label>
      <ul className="calendar-legend" aria-label="Entries per day">
        {HEATMAP.map((item, level) => <li key={item.label}><span data-level={level} style={{ '--calendar-day-color': item.color }} aria-hidden="true" />{item.label}</li>)}
      </ul>
      {children}
      <p className="visually-hidden">Use arrow keys to move between dates, Home and End within a row, and Page Up or Page Down to change months.</p>
    </section>
  );
}
