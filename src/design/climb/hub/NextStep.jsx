/**
 * The strip under a flight: the one thing to do now, and its button. The
 * week and the rating card both end on it.
 *
 * With no tracker at all (`onAdd`) that one thing is to add one.
 *
 * The button is the tick itself. As soon as it lands the next thing takes
 * its place, right under the finger, so a second tap within HOLD_MS is
 * taken for the same one: a double tap must not tick two things. Timed by
 * when the taps happened, not when a busy phone got round to them.
 */
import { useRef } from 'react';
import Icon from '../../../components/Icon';

const HOLD_MS = 450;
const num = v => Number(v || 0).toLocaleString('en-GB', { maximumFractionDigits: 2 });
const unitOf = t => (t.unit && t.unit !== 'steps' ? ` ${t.unit}` : '');

/** "Tick", or for a counted tracker what the tap adds: "Add 1 km", "Add 500". */
export const tickWord = next => (next.step == null ? 'Tick' : `Add ${num(next.step)}${unitOf(next.t)}`);

/** Nothing to do now, by why (`idle`, lib/hub/weekClimb.js). */
const IDLE = {
  off: 'Nothing to tick today',
  met: 'This week is done. Anything more is extra',
  more: 'Everything is ticked. More tomorrow',
  done: 'Everything is ticked',
};

/** What is known about it, in a few words: today's amount for one you count, else its week. */
function known(next, phone) {
  if (next.step != null && (next.goal || next.value > 0)) return next.goal ? `${num(next.value)} of ${num(next.goal)}${unitOf(next.t)}` : `${num(next.value)}${unitOf(next.t)} today`;
  if (next.want) return `${next.have} of ${next.want}${phone ? ' days' : ' this week'}`;
  return next.have ? `${next.have} this week` : '';
}

export default function NextStep({ next, idle = null, phone = false, stacked = false, note = null, onTick, onAdd = null, testId }) {
  const last = useRef(-HOLD_MS);
  if (!next && onAdd) {
    return (
      <div className="cx-wc-next">
        <span className="cx-wc-next-t"><small>Next step</small><b>Add a tracker</b>{stacked && <small>Something to tick, a few days a week</small>}</span>
        <button type="button" className="cx-btn cx-btn--primary" onClick={onAdd} data-testid={testId ? `${testId}-add` : undefined}><Icon name="plus" size={16} strokeWidth={2.4} />Add</button>
      </div>
    );
  }
  if (!next) {
    return (
      <div className="cx-wc-next is-none">
        <span className="cx-wc-next-t"><small>Next step</small><b>{IDLE[idle] || IDLE.more}</b></span>
      </div>
    );
  }
  const press = e => {
    if (e.timeStamp - last.current < HOLD_MS) return;
    last.current = e.timeStamp;
    onTick?.(next.t, next.value);
  };
  const m = known(next, phone), under = note || (stacked && m);
  return (
    <div className="cx-wc-next">
      <span className="cx-wc-next-t" key={next.t.id}><small>Next step</small><b>{next.t.name}</b>{under && <small>{under}</small>}</span>
      {!under && m && <small className="cx-wc-next-m">{m}</small>}
      <button type="button" className="cx-btn cx-btn--primary" onClick={press} data-testid={testId}
              aria-label={next.step == null ? `Tick ${next.t.name}` : `${tickWord(next)} to ${next.t.name}`}>
        <Icon name={next.step == null ? 'check' : 'plus'} size={16} strokeWidth={2.4} />{tickWord(next)}
      </button>
    </div>
  );
}
