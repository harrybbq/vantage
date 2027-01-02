/**
 * Which days of the week a tracker is for: seven buttons, Monday first, and
 * the two answers most people want as one tap each. None lit is any day.
 *
 * Used wherever a tracker is made or changed, in every design: the New
 * tracker form (Modals.jsx), Manage trackers (design/console/track), and
 * classic's Trackers list. What the days mean is lib/trackers/days.js.
 *
 *   value      the days, [1, 2, 3, 4, 5], or null
 *   onChange   (days or null)
 */
import { useId } from 'react';
import { WEEKDAYS, MON_TO_FRI, cleanDays, sameDays, sayDays } from '../../lib/trackers/days';
import './day-picker.css';

/** What the choice means, in one line. */
export function daysHint(value) {
  const days = cleanDays(value);
  if (!days) return 'Any day. Pick days, and it only asks on those.';
  if (days.length === 7) return 'It asks every day.';
  const say = sayDays(days), when = say === 'Weekends' ? 'at weekends' : say.includes(' to ') ? say : `on ${say.replace(/, (\w+)$/, ' and $1')}`;
  return `It asks ${when} only. A tick on another day still counts.`;
}

export default function DayPicker({ value, onChange, label = 'Which days?', testId = 'day-picker' }) {
  const id = useId();
  const days = cleanDays(value);
  const toggle = n => onChange(cleanDays(days && days.includes(n) ? days.filter(d => d !== n) : [...(days || []), n]));
  return (
    <div className="day-pick" role="group" aria-labelledby={`${id}-l`} aria-describedby={`${id}-h`} data-testid={testId}>
      <div className="day-pick-top">
        <span className="day-pick-l" id={`${id}-l`}>{label}</span>
        <button type="button" className="day-pick-q" aria-pressed={sameDays(days, MON_TO_FRI)} onClick={() => onChange([...MON_TO_FRI])}>Mon to Fri</button>
        <button type="button" className="day-pick-q" aria-pressed={!days} onClick={() => onChange(null)}>Any day</button>
      </div>
      <div className="day-pick-row">
        {WEEKDAYS.map(d => (
          <button key={d.n} type="button" className="day-pick-d" aria-pressed={!!days && days.includes(d.n)} aria-label={d.name} onClick={() => toggle(d.n)}>{d.letter}</button>
        ))}
      </div>
      <p className="day-pick-h" id={`${id}-h`} aria-live="polite">{daysHint(days)}</p>
    </div>
  );
}
