/**
 * The week as a flight of seven steps: the climb's Hub (design/climb/hub).
 *
 * Nothing here is stored or estimated. It reads what the trackers already
 * hold, by the rules that pay: a day counts when lib/trackers/done.js says
 * so, a week is met when countWeekLogs reaches the tracker's weekly target
 * (lib/trackers/tick.js), and what it pays is trackerWeeklyCoins, capped.
 *
 *   weekClimb(S, today) → null with no trackers, else
 *     days    Monday to Sunday: { key, label, ticks, at, state }
 *             `ticks` is what was done that day, `at` the running total,
 *             `state` past · today · ahead. Nothing falls: a quiet day is
 *             a flat step.
 *     at      ticks so far this week
 *     target  what `at` is when every week that can still be met has been,
 *             so the top step is always a place you can reach
 *     coins   { can, paid, weeks, of }: what those weeks pay between them,
 *             what this week has already paid, how many trackers' weeks can
 *             still be met and how many have a week to meet
 *     prize   whether there is anything left up there to promise
 *     next    the one to do now, or null:
 *             { t, have, want | null, value, goal | null, step }
 *     open    trackers asked for today and not done · total · dow (0 = Monday)
 *     idle    why there is nothing to do now (null while there is):
 *             'off'   nothing is for today (lib/trackers/days.js)
 *             'met'   something is, and its week is already met
 *             'more'  everything is ticked, and tomorrow asks again
 *             'done'  everything is ticked, and tomorrow asks for nothing
 *
 * A tracker with chosen days is only asked for on them, and its week can still
 * be met while the chosen days left are enough. A tick on any other day
 * counts all the same: it lifts the flight and can meet the week.
 *
 * A tracker with no weekly target still lifts the flight on the day it is
 * ticked, and promises nothing. When no tracker has one, the top is simply
 * every tracker every day, and there is no prize.
 *
 * Pure: no React, no DOM, no clock. weekClimb.test.mjs.
 */
import { trackerDone, dailyGoalOf, trackerStep } from '../trackers/done.js';
import { askedOn } from '../trackers/days.js';
import { shiftDay } from '../trackers/past.js';
import { getWeekKey, trackerWeeklyCoins } from '../../utils/helpers.js';

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const wantOf = t => { const n = Math.floor(Number(t.weeklyTarget)); return n > 0 ? n : 0; };

/** The seven days of the week `today` is in, Monday first (noon-anchored, so a clock change cannot skip one). */
export function weekDays(today) {
  const [y, m, d] = String(today).split('-').map(Number);
  const t = new Date(y, m - 1, d, 12);
  const dow = (t.getDay() + 6) % 7;
  return { dow, keys: DOW.map((_, i) => iso(new Date(y, m - 1, d - dow + i, 12))) };
}

export function weekClimb(S, today, { stepOf = () => null } = {}) {
  const trackers = ((S && S.trackers) || []).filter(t => t && t.id);
  if (!trackers.length || !today) return null;
  const logs = (S && S.logs) || {};
  const { dow, keys } = weekDays(today);
  const done = (t, i) => trackerDone(t, (logs[keys[i]] || {})[t.id], keys[i]);   // by that day's target
  const asked = (t, i) => askedOn(t, keys[i]);
  // A day ahead can be ticked on the calendar, and the week's coins count it.
  const have = new Map(trackers.map(t => [t.id, keys.filter((_, i) => done(t, i)).length]));

  let at = 0;
  const days = keys.map((key, i) => {
    const ticks = i > dow ? 0 : trackers.filter(t => done(t, i)).length;
    at += ticks;
    return { key, label: DOW[i], ticks, at, state: i < dow ? 'past' : i === dow ? 'today' : 'ahead' };
  });

  // Which weeks can still be met: what is done, plus every day it still asks for, today included until it is ticked.
  const aims = trackers.filter(t => wantOf(t) > 0);
  const free = t => keys.filter((_, i) => i >= dow && asked(t, i) && !done(t, i)).length;
  const met = t => have.get(t.id) >= wantOf(t);
  const can = aims.filter(t => met(t) || have.get(t.id) + free(t) >= wantOf(t));
  const pay = list => list.reduce((s, t) => s + trackerWeeklyCoins(t), 0);
  const week = getWeekKey(today);
  const coins = {
    can: pay(can),
    paid: pay(can.filter(t => met(t) && S[`awarded_${t.id}_${week}`])),
    weeks: can.length,
    of: aims.length,
  };
  const left = can.reduce((s, t) => s + Math.max(0, wantOf(t) - have.get(t.id)), 0);
  const target = Math.max(1, aims.length ? at + left : trackers.reduce((s, t) => s + keys.filter((_, i) => asked(t, i)).length, 0));

  // What to do now: a yes/no tracker before one you count, the week furthest behind first. A week that is out of
  // reach comes after every one that can still be met, and one that is met is never asked for.
  const row = t => {
    const want = wantOf(t), n = have.get(t.id);
    const rank = !want ? 1 : can.includes(t) ? 0 : 2;
    return { t, have: n, want: want || null, rank, need: want ? (want - n) / Math.max(1, free(t)) : 0 };
  };
  const todays = trackers.filter(t => asked(t, dow)), open = todays.filter(t => !done(t, dow));
  const next = open.filter(t => !(wantOf(t) && met(t))).map(row)
    .sort((a, b) => (a.rank - b.rank) || ((b.t.type === 'boolean') - (a.t.type === 'boolean'))
      || (b.need - a.need) || ((a.want ? a.have / a.want : 0) - (b.want ? b.have / b.want : 0)))[0] || null;
  const value = next ? (logs[today] || {})[next.t.id] : null;
  const idle = next ? null : open.length ? 'met'
    : !todays.length && !days[dow].ticks ? 'off'
      : trackers.some(t => askedOn(t, shiftDay(today, 1))) ? 'more' : 'done';

  return {
    days, at, target, coins, dow,
    prize: coins.weeks > 0,
    next: next && {
      t: next.t, have: next.have, want: next.want,
      value: next.t.type === 'boolean' ? !!value : Number(value) || 0,
      goal: dailyGoalOf(next.t),
      step: next.t.type === 'boolean' ? null : trackerStep(next.t, stepOf(next.t)),
    },
    total: trackers.length,
    open: open.length,
    idle,
  };
}

/**
 * How high each step stands, in px, for a sky `H` tall.
 *   base  the foot of the flight          room  how far it can rise
 *   head  px the figure takes at the top left, over the first `under` steps
 *   face  px your face stands above today's step
 * The proportions are the week's own. Only when a step would climb into the
 * figure, or lift your face out of the top, is the whole flight drawn lower,
 * all of it by the same amount, so it still never falls.
 * On Sunday today IS the top step: the flight is drawn low, so you can stand
 * inside it, under what is still to be won.
 */
export function flightHeights(week, { H, base, head = 0, under = 3, face = 0, sunday = { base: 0, room: 0 } }) {
  const { days, dow, target } = week;
  const part = d => Math.max(0, Math.min(1, d.at / target));
  if (dow === 6) return days.map(d => Math.round(sunday.base + part(d) * sunday.room));
  const room = H - base;
  const cap = i => (i < under ? H - head : H - 8) - (i === dow ? face : 0);
  let k = 1;
  for (let i = 0; i <= dow; i++) { const up = part(days[i]) * room; if (up > 0) k = Math.min(k, Math.max(0, cap(i) - base) / up); }
  const stand = base + part(days[dow]) * room * k;
  const last = Math.max(stand, base + room * 0.9);
  return days.map((d, i) => {
    if (i === 6) return H;
    if (d.state !== 'ahead') return Math.round(base + part(d) * room * k);
    const h = stand + ((last - stand) * (i - dow)) / Math.max(1, 6 - dow);
    return Math.round(i < under ? Math.min(h, H - head) : h);
  });
}
