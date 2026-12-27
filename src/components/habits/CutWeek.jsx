/**
 * The current week (or month) of a Cut-down habit, one cell a day. Tap a
 * day to log it, tap again to take it back. Days inside the budget go
 * amber, days past it red; future days can't be tapped.
 *
 * A month budget shows the month as a small calendar, Monday first.
 *
 * A day forgotten until the period closed can still be put right: the
 * line underneath turns the strip to the period before (Dec 2026). A
 * closed period with nothing in it is asked about: it only counts once
 * it is answered (cutdown.js `silent`).
 */
import { useState } from 'react';
import { periodDays, hasPrevious, unansweredLine } from '../../lib/habits/cutdown';

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function CutWeek({ habit, now, onToggle, onNone }) {
  const month = (habit.budget && habit.budget.per) === 'month';
  const canGoBack = hasPrevious(habit, now);
  const [back, setBack] = useState(false);
  const prev = back && canGoBack;
  const days = periodDays(habit, now, prev ? 1 : 0);
  const word = month ? 'month' : 'week';
  const ask = onNone ? unansweredLine(habit, now) : '';
  const lead = month && days.length ? (new Date(days[0].iso + 'T12:00:00').getDay() + 6) % 7 : 0;
  return (
    <>
    <div className={`cut-week${month ? ' is-month' : ''}`} role="group" aria-label={`${prev ? 'Last' : 'This'} ${word}`}>
      {month && DOW.map(d => <span key={d} className="cut-week-dow" aria-hidden="true">{d[0]}</span>)}
      {Array.from({ length: lead }, (_, i) => <span key={'x' + i} aria-hidden="true" />)}
      {days.map((d, i) => {
        const dayNum = Number(d.iso.slice(8));
        const label = month ? String(dayNum) : DOW[i];
        const cls = ['cut-day', d.used ? (d.over ? 'is-over' : 'is-used') : '', d.today ? 'is-today' : '', d.future ? 'is-future' : '', d.before ? 'is-before' : '']
          .filter(Boolean).join(' ');
        const when = new Date(d.iso + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
        return (
          <button
            key={d.iso}
            type="button"
            className={cls}
            disabled={d.future || (prev && d.before)}
            aria-pressed={d.used}
            aria-label={`${when}${d.used ? ', logged' + (d.over ? ', over budget' : '') : ''}`}
            onClick={() => onToggle(d.iso)}
          >
            <span>{label}</span>
            {!month && <i aria-hidden="true" />}
          </button>
        );
      })}
    </div>
    {ask && (
      <div className="cut-week-ask">
        <span>{ask}</span>
        <button type="button" onClick={onNone}>None</button>
      </div>
    )}
    {canGoBack && (
      <button type="button" className="cut-week-back" onClick={() => setBack(b => !b)}>
        {prev ? `Back to this ${word}` : `Missed a day last ${word}?`}
      </button>
    )}
    </>
  );
}
