/**
 * The day someone would like a goal done by. Optional, and only a date:
 * nothing counts down to it, nothing is sent about it, it does not move
 * the goal up a list, and when it passes the goal is exactly as it was.
 *
 *   goal.wantBy   'YYYY-MM-DD', or absent (null when it was taken off)
 *
 * Pure. No React, no clock: `today` is handed in.
 */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** A real calendar day as 'YYYY-MM-DD', or null. */
export function readDay(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v ?? '').trim());
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] && +m[1] >= 1900 ? m[0] : null;
}

/** What the forms put on the goal: the key only when there is, or was, a date. */
export function wantByPatch(value, had = null) {
  const day = readDay(value);
  return day || had ? { wantBy: day } : {};
}

/**
 * "By 14 March", with the year when it isn't this one; "Wanted by 14
 * March" once the day has gone. '' for a goal that is done or has no date.
 */
export function wantByText(goal, today) {
  const day = goal && !goal.completed ? readDay(goal.wantBy) : null;
  if (!day) return '';
  const [y, m, d] = day.split('-').map(Number);
  const said = `${d} ${MONTHS[m - 1]}${String(today).slice(0, 4) === String(y) ? '' : ` ${y}`}`;
  return day < today ? `Wanted by ${said}` : `By ${said}`;
}
