/**
 * Changing a tracker after it is made: its name, unit, the days it is for,
 * days a week, daily amount and category. Pure — no React, no DOM.
 *
 * The id never moves, so everything filed under it stays: the ticks, the
 * auto-fill rule, a goal linked to it, its hub card, the coins it has
 * paid. No log is rewritten. What needed deciding is what the PAST means
 * once a target moves:
 *
 *   A day already lived is judged by the target it was lived under. The
 *   old one goes on `earlier` with the last day it applied (past.js), and done.js
 *   reads it for that day. Raising 8,000 steps to 10,000 does not undo
 *   last month, or a linked goal's count, and lowering it does not hand
 *   out days that weren't kept. Today is judged by the new one.
 *
 *   A week already paid stays paid (`metEarlier`). The ticking code takes
 *   a week's coins back when its count falls below the target, which is
 *   right when a tick is undone and wrong when the target moved.
 *
 *   A name some feature reads keeps its meaning. Auto-fill, linked goals
 *   and the Lifts tick go by id and are safe. The body goal guesses which
 *   trackers are training by name (lib/body/goal.js), so a rename that
 *   would change its mind writes the old answer down as `trains`. Moving
 *   the tracker to another category says it is something else now, and
 *   drops it.
 *
 *   The days it is for (days.js) set the week: five chosen is five a week,
 *   whatever the form said. Cleared, the week keeps the number it had.
 *
 * New keys, all on the tracker and all additive: `earlier`, `trains`, `days`.
 */
import { getWeekKey, countWeekLogs } from '../../utils/helpers.js';
import { trainingKind, isDailyAmount } from '../body/goal.js';
import { keepPast, shiftDay as shift } from './past.js';
import { cleanDays, sameDays } from './days.js';

const target = v => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? n : null; };
/** Days a week: 1 to 7, or none. */
const perWeek = v => { const n = Math.round(parseFloat(v)); return Number.isFinite(n) && n > 0 ? Math.min(7, n) : null; };

/**
 * State with the tracker changed. `patch` holds whichever of name, unit,
 * dailyGoal, weeklyTarget, days and category are on the form, as typed. `prev`
 * itself when there is nothing to change, so nothing is saved.
 */
export function editTracker(prev, id, patch, { today }) {
  const t = ((prev && prev.trackers) || []).find(x => x && x.id === id);
  if (!t) return prev;
  const next = { ...t };
  const has = k => Object.prototype.hasOwnProperty.call(patch, k);
  const name = String(patch.name ?? '').trim();
  if (name) next.name = name;
  if (has('category') && patch.category) next.category = patch.category;
  if (has('weeklyTarget')) next.weeklyTarget = perWeek(patch.weeklyTarget);
  if (has('days') && !sameDays(patch.days, t.days)) next.days = cleanDays(patch.days);
  const chosen = cleanDays(next.days);
  if (chosen && (has('days') || has('weeklyTarget'))) next.weeklyTarget = chosen.length;
  if (t.type !== 'boolean') {
    if (has('unit')) next.unit = String(patch.unit ?? '').trim();
    if (has('dailyGoal')) next.dailyGoal = target(patch.dailyGoal);
  }

  const same = k => (next[k] || null) === (t[k] || null);
  const daysMoved = !sameDays(next.days, t.days);
  if (['name', 'unit', 'category', 'weeklyTarget', 'dailyGoal'].every(same) && !daysMoved) return prev;

  if (!same('dailyGoal') || !same('weeklyTarget') || daysMoved) next.earlier = keepPast(t, today);
  if (!same('category')) delete next.trains;
  else if (!same('name')) {
    // 'none': a day's amount (steps), which a new name must not turn into sessions
    const was = t.trains || trainingKind(t) || (isDailyAmount(t) ? 'none' : null);
    delete next.trains;
    if (was && (trainingKind(next) || 'none') !== was) next.trains = was;
  }
  return { ...prev, trackers: prev.trackers.map(x => (x === t ? next : x)) };
}

/**
 * How many days a week it asks for, in the week `day` falls in: the target it
 * had when that week ended. For this week that is the one it has now. So a
 * day added to an old week is paid, or not, by what that week asked, and
 * lowering a target does not pay for weeks that missed the old one.
 */
export function weeklyTargetOf(t, day) {
  if (!t) return null;
  const [y, m, d] = String(day).split('-').map(Number);
  const sunday = shift(day, (7 - new Date(Date.UTC(y, m - 1, d)).getUTCDay()) % 7);
  const was = Array.isArray(t.earlier) ? t.earlier.find(e => e && sunday <= e.to) : null;
  const n = Number(was ? was.weeklyTarget : t.weeklyTarget);
  return n > 0 ? n : null;
}

/**
 * Was the week `day` falls in met under a target the tracker had then? The
 * week a target changed in counts under either.
 */
export function metEarlier(t, logs, day) {
  if (!Array.isArray(t && t.earlier)) return false;
  const week = getWeekKey(day);
  return t.earlier.some(e => e && e.weeklyTarget > 0 && getWeekKey(shift(e.to, 1)) >= week
    && countWeekLogs(logs, t.id, day, { ...t, dailyGoal: e.dailyGoal, earlier: undefined }) >= e.weeklyTarget);
}
