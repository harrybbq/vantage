/**
 * The days of the week a tracker is for.
 *
 *   tracker.days   [1, 2, 3, 4, 5]: Monday 1 to Sunday 7, in order. Missing
 *                  or null is any day, which is what every tracker made
 *                  before this one is.
 *
 * It decides what the app ASKS for, never what counts. A gym tracker set to
 * Monday to Friday is not on Saturday's list, Saturday is not a day it
 * missed, and a run of ticks carries on over the weekend. Go on a Saturday
 * anyway and tick it, and the tick counts like any other: toward its week,
 * its coins, a linked goal and the rating. No rule that pays reads `days`.
 *
 * The week's target follows the days (edit.js): five days chosen is five a
 * week. And as with a target, a day already lived is judged by what was asked
 * then: `tracker.earlier` keeps the old days (past.js).
 *
 * Pure. No React, no clock. days.test.mjs.
 */
import { trackerDone } from './done.js';
import { shiftDay } from './past.js';

const SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const WEEKDAYS = LONG.map((name, i) => ({ n: i + 1, name, letter: name[0] }));
export const MON_TO_FRI = [1, 2, 3, 4, 5];

/** A list of weekdays as it is stored: 1 to 7, each once, in order. Null for none, or for anything that is not one. */
export function cleanDays(v) {
  if (!Array.isArray(v)) return null;
  const out = WEEKDAYS.map(d => d.n).filter(n => v.includes(n));
  return out.length ? out : null;
}
export const sameDays = (a, b) => String(cleanDays(a)) === String(cleanDays(b));

/** 1 to 7, Monday first, for 'YYYY-MM-DD'. */
export function weekdayOf(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7;
}
export const dayName = iso => LONG[weekdayOf(iso) - 1];

/** The days it is for, now or as they stood on `day`. Null: any day. */
export function daysOf(t, day = null) {
  if (!t) return null;
  const was = day && Array.isArray(t.earlier) ? t.earlier.find(e => e && day <= e.to) : null;
  return cleanDays(was ? was.days : t.days);
}

/** Does it ask to be ticked on this day? */
export function askedOn(t, iso) {
  const days = daysOf(t, iso);
  return !days || days.includes(weekdayOf(iso));
}

/**
 * A day's trackers, each list in the person's own order:
 *   all     every tracker
 *   asked   the ones that are for this day
 *   off     the ones that are not
 *   done    done that day, whether it asked or not
 *   open    asked for and not done: what is left to tick
 *   shown   what a list of the day holds: asked, and anything done anyway
 *   total   what "3 of 5 done" is out of: open and done together
 */
export function trackersOn(S, iso) {
  const all = ((S && S.trackers) || []).filter(t => t && t.id);
  const cells = ((S && S.logs) || {})[iso] || {};
  const ok = t => trackerDone(t, cells[t.id], iso);
  const asked = all.filter(t => askedOn(t, iso)), off = all.filter(t => !asked.includes(t));
  const done = all.filter(ok), open = asked.filter(t => !ok(t));
  return { all, asked, off, done, open, shown: all.filter(t => asked.includes(t) || done.includes(t)), total: open.length + done.length };
}

/** Did a day it asked for go by between these two, neither of them counted? Some weekday always asks, so it is answered within days. */
export function missedBetween(t, from, to) {
  let d = shiftDay(from, 1);
  for (let i = 0; d < to; i++, d = shiftDay(d, 1)) if (i > 60 || askedOn(t, d)) return true;
  return false;
}

/** "Mon to Fri", "Mon, Wed, Fri", "Weekends", "Every day"; "Any day" when none are chosen. */
export function sayDays(v) {
  const days = cleanDays(v);
  if (!days) return 'Any day';
  if (days.length === 7) return 'Every day';
  if (String(days) === '6,7') return 'Weekends';
  const run = days.length > 2 && days[days.length - 1] - days[0] === days.length - 1;
  return run ? `${SHORT[days[0] - 1]} to ${SHORT[days[days.length - 1] - 1]}` : days.map(n => SHORT[n - 1]).join(', ');
}
