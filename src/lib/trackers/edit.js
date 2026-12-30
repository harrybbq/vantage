/**
 * Changing a tracker after it is made: its name, unit, days a week, daily
 * amount and category. Pure — no React, no DOM.
 *
 * The id never moves, so everything filed under it stays: the ticks, the
 * auto-fill rule, a goal linked to it, its hub card, the coins it has
 * paid. No log is rewritten. What needed deciding is what the PAST means
 * once a target moves:
 *
 *   A day already lived is judged by the target it was lived under. The
 *   old one goes on `earlier` with the last day it applied, and done.js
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
 * New keys, all on the tracker and all additive: `earlier`, `trains`.
 */
import { getWeekKey, countWeekLogs } from '../../utils/helpers.js';
import { trainingKind, isDailyAmount } from '../body/goal.js';

const pad = n => String(n).padStart(2, '0');
/** 'YYYY-MM-DD' moved by `n` days, by the calendar. */
function shift(iso, n) {
  const [y, m, d] = String(iso).split('-').map(Number);
  const at = new Date(Date.UTC(y, m - 1, d + n));
  return `${at.getUTCFullYear()}-${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}`;
}

const target = v => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? n : null; };
/** Days a week: 1 to 7, or none. */
const days = v => { const n = Math.round(parseFloat(v)); return Number.isFinite(n) && n > 0 ? Math.min(7, n) : null; };

/**
 * State with the tracker changed. `patch` holds whichever of name, unit,
 * dailyGoal, weeklyTarget and category are on the form, as typed. `prev`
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
  if (has('weeklyTarget')) next.weeklyTarget = days(patch.weeklyTarget);
  if (t.type !== 'boolean') {
    if (has('unit')) next.unit = String(patch.unit ?? '').trim();
    if (has('dailyGoal')) next.dailyGoal = target(patch.dailyGoal);
  }

  const same = k => (next[k] || null) === (t[k] || null);
  if (['name', 'unit', 'category', 'weeklyTarget', 'dailyGoal'].every(same)) return prev;

  if (!same('dailyGoal') || !same('weeklyTarget')) {
    const to = shift(today, -1);
    const earlier = Array.isArray(t.earlier) ? t.earlier : [];
    // changed twice in a day: no finished day was ever lived under the first change
    if (!earlier.length || earlier[earlier.length - 1].to < to) {
      next.earlier = [...earlier, { to, dailyGoal: t.dailyGoal || null, weeklyTarget: t.weeklyTarget || null }];
    }
  }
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
