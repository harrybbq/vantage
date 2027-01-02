/**
 * The first evening and the first week, in the climb (owner, 2026-12-30:
 * "A new account ticks one thing it has already done, in place of
 * October's tour"). The classic design and the console keep October's.
 *
 * THE EVENING (design/climb/first/FirstEvening.jsx)
 *   eveningAt(S, today)       which page it is on, read from the state, so
 *                             a refresh, a second tab or tomorrow lands
 *                             where it should: 'pick' | 'tick' | 'up'
 *   thingsFor(S, picks, …)    what it offers to tick
 *   tickThing / addThing      a ready-made thing becomes a real tracker,
 *                             the same shape the New tracker form saves,
 *                             ticked by the same function as every other
 *                             tick (lib/trackers/tick.js)
 *   setDaysAWeek, takeBack    its target, and a tick on the wrong thing
 *   rehearsalOf(S, today)     a made-up first evening for someone who has
 *                             had theirs (Settings › Replay the welcome).
 *                             Everything done in it is done to this copy.
 *
 * THE WEEK (design/climb/first/FirstWeek.jsx)
 *   The Hub's own week runs Monday to Sunday, so someone who joins on a
 *   Thursday would open on three steps they never had. Their first flight
 *   starts on the day they joined. After seven days the ordinary week
 *   takes over by itself: nothing is written to end it.
 *
 *   firstWeek(S, today)       null when this is not a first week, else
 *     days    7 of { key, label, long, on, state: 'past'|'now'|'ahead' }
 *     now     which of them is today, 0 to 6
 *     at      steps climbed: days with something ticked
 *     done    today's step is climbed
 *     gap     a day has gone by with nothing on it (nothing falls, but
 *             seven in a row can no longer happen this week)
 *   toSetUp(S)                the picks' first things still to do
 *   comingUp(S, fw)           what the next days really bring
 *
 * State. Everything goes through keys that exist: trackers, logs,
 * logsAuto, streaks, S.onboarding, S.tutorialCompleted. One key is new,
 * S.onboarding.day1 (onboarding.js setPicks).
 *
 * Pure: no React, no DOM, no clock. firstWeek.test.mjs.
 */
import { pickById, areasOf, picksOf, isDone } from './onboarding.js';
import { addDays, noonOf, firstDayNumber } from '../account/dayOne.js';
import { applyTick } from '../trackers/tick.js';
import { trackerDone } from '../trackers/done.js';
import { askedOn } from '../trackers/days.js';
import { removeTracker } from '../trackers/past.js';
import { countWeekLogs, trackerWeeklyCoins } from '../../utils/helpers.js';

const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const anyOn = day => !!day && typeof day === 'object' && Object.values(day).some(v => v !== false && v !== 0 && v != null && v !== '');
const listOf = S => (Array.isArray(S && S.trackers) ? S.trackers : []).filter(t => t && t.id);
const onDay = (S, day, id) => { const v = (((S && S.logs) || {})[day] || {})[id]; return v !== false && v !== 0 && v != null && v !== ''; };

// ── The flight ───────────────────────────────────────────────────────

/** Seven days from `start`, with what the logs say about each. */
export function flightFrom(start, today, logs = {}) {
  const keys = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const now = keys.indexOf(today);
  const days = keys.map((key, i) => {
    const dow = noonOf(key).getDay();
    return { key, label: SHORT[dow], long: LONG[dow], on: anyOn(logs[key]), state: i < now ? 'past' : i === now ? 'now' : 'ahead' };
  });
  return {
    days, now,
    at: days.filter(d => d.on && d.state !== 'ahead').length,
    done: !!(days[now] && days[now].on),
    gap: days.some(d => d.state === 'past' && !d.on),
  };
}

/** The first week, or null. `createdAt` is optional: the state answers without it (lib/account/dayOne.js). */
export function firstWeek(S, today, createdAt = null) {
  const n = firstDayNumber(S, createdAt, today);
  return n == null ? null : flightFrom(addDays(today, -n), today, (S && S.logs) || {});
}

/**
 * The flight as steps to draw (design/climb/first/Flight.jsx): heights,
 * and what each says. Nothing falls: a quiet day is a flat step, level
 * with the last one climbed (with the first, before there is one). The
 * last step is always the top.
 */
export const climbTo = (i, n, lo = 0.12, hi = 0.96, bend = 1.25) => lo + (hi - lo) * (i / Math.max(1, n - 1)) ** bend;
export function weekSteps(days, { lo = 0.13, hi = 0.96 } = {}) {
  let last = null;
  return days.map((d, i) => {
    let h = climbTo(i, days.length, lo, hi);
    if (d.state === 'past' && !d.on) h = last ?? lo;
    else last = h;
    const top = i === days.length - 1;
    return {
      h,
      state: top ? 'top' : d.on && d.state !== 'ahead' ? d.state : 'ahead',
      open: d.state === 'now' && !d.on,          // today's, not climbed yet: it wears the light edge
      on: d.on && d.state !== 'ahead',
      mark: d.on && d.state !== 'ahead' ? '+1' : d.state === 'past' ? '–' : null,
      foot: d.state === 'now' ? 'Today' : d.label,
    };
  });
}

// ── Things to tick ───────────────────────────────────────────────────

const thing = (id, name, category) => Object.freeze({ id, name, category });
/** Six words or fewer, a yes or a no, and something most people have done by the evening. */
export const STARTERS = Object.freeze({
  fitness: [thing('st-walk', 'Walk for 20 minutes', 'fitness'), thing('st-water', 'Drink enough water', 'fitness')],
  habits: [thing('st-table', 'Eat with the phone away', 'fitness')],
  goals: [thing('st-read', 'Read 10 pages', 'brain')],
  friends: [thing('st-call', 'Ring or see a friend', 'social')],
  trips: [thing('st-cook', 'Cook instead of ordering in', 'fitness')],
});
const FILL = ['fitness', 'goals', 'friends', 'habits', 'trips'];
/** How often, until its owner says otherwise. */
export const DAYS_A_WEEK = 3;
export const NAME_MAX = 60;
const COINS = 15;
const STARTER = /^st-/;

/** Ready-made things for these picks, the picks' own first. */
export function startersFor(picks, n = 4) {
  const out = [];
  for (const id of [...(picks || []), ...FILL]) for (const s of STARTERS[id] || []) if (out.length < n && !out.includes(s)) out.push(s);
  return out;
}

/** The ready-made things this account does not have yet. */
export const moreStarters = (S, picks, n = 3) => startersFor(picks, 6).filter(s => !listOf(S).some(t => t.id === s.id)).slice(0, n);

/**
 * What the first evening offers. Someone who already added trackers of
 * their own (they had started October's tour) sees those first, and only
 * as many ready-made ones as there is `room` for on their plan.
 */
export function thingsFor(S, picks, { today, n = 4, room = Infinity } = {}) {
  const mine = listOf(S).filter(t => t.type === 'boolean' && !onDay(S, today, t.id)).slice(0, n);
  return [...mine, ...moreStarters(S, picks, Math.max(0, Math.min(n - mine.length, room)))];
}

/** Something typed in: a name of their own, or null for nothing. */
export function ownThing(text, now) {
  const name = String(text || '').trim().replace(/\s+/g, ' ').slice(0, NAME_MAX);
  return name ? thing(`st-own-${now}`, name, 'general') : null;
}

/** It becomes a tracker. `prev` itself if it is one already. */
export function addThing(prev, it, days = DAYS_A_WEEK) {
  if (!it || !it.id || listOf(prev).some(t => t.id === it.id)) return prev;
  return {
    ...prev,
    trackers: [...(prev.trackers || []), {
      id: it.id, name: it.name, type: 'boolean', unit: '', goal: null, dailyGoal: null,
      color: '#1a7a4a', weeklyTarget: days, weeklyCoins: COINS, category: it.category || 'general',
    }],
  };
}

/** Add it if it is new, and tick it today → { next, effects } (lib/trackers/tick.js). Ticked already: nothing to do. */
export function tickThing(prev, it, today, now = undefined) {
  if (onDay(prev, today, it && it.id)) return { next: prev, effects: [] };
  return applyTick(addThing(prev, it), { day: today, trackerId: it.id, value: true, today, ...(now == null ? {} : { now }) });
}

/** How many days a week they want it. */
export function setDaysAWeek(prev, id, days) {
  const n = Math.max(1, Math.min(7, Math.round(Number(days)) || DAYS_A_WEEK));
  const t = listOf(prev).find(x => x.id === id);
  if (!t || t.weeklyTarget === n) return prev;
  return { ...prev, trackers: prev.trackers.map(x => (x && x.id === id ? { ...x, weeklyTarget: n } : x)) };
}

/**
 * The wrong one was tapped: untick it. If the evening made the tracker
 * and no other day has anything on it, it goes too; a tracker that was
 * there before, or has ever been used, stays.
 */
export function takeBack(prev, id, today) {
  if (!onDay(prev, today, id)) return prev;
  const { next } = applyTick(prev, { day: today, trackerId: id, value: false, today });
  const used = Object.values(next.logs || {}).some(day => day && Object.prototype.hasOwnProperty.call(day, id));
  return STARTER.test(id) && !used ? removeTracker(next, id) : next;
}

// ── The evening ──────────────────────────────────────────────────────

/** Ticked something before today? Then this is not somebody's first step. */
export const tickedBefore = (S, today) => Object.keys((S && S.logs) || {}).some(k => k < today && anyOn(S.logs[k]));

/** → { page, did }: `did` is the tracker that was ticked today, on 'up'. */
export function eveningAt(S, today) {
  if (!(S && S.onboarding && S.onboarding.day1)) return { page: 'pick', did: null };
  const did = listOf(S).filter(t => onDay(S, today, t.id)).pop() || null;
  return { page: did ? 'up' : 'tick', did };
}

/** May the evening ask how many days a week? Only about something it added itself. */
export const asksDays = t => !!t && STARTER.test(t.id);

/** A first evening on nobody's account: this person's name, face and look, and nothing else of theirs. */
export function rehearsalOf(S) {
  const s = S || {};
  return {
    profile: { name: (s.profile && s.profile.name) || '', photo: (s.profile && s.profile.photo) || null },
    colorScheme: s.colorScheme, customColor: s.customColor || null, theme: s.theme,
    trackers: [], logs: {}, logsAuto: {}, streaks: {}, coins: 0, coinHistory: [],
    habits: [], achievements: [], holidays: [], shopItems: [],
    onboarding: { picks: picksOf(s) },
  };
}

// ── What's next ──────────────────────────────────────────────────────

const SETUP = Object.freeze({
  fitness: { t: 'Tick your first tracker', s: 'Anything you do most days', cta: 'Open' },
  habits: { t: 'Start a habit', s: 'Quit something, or cut it down', cta: 'Start' },
  goals: { t: 'Set a goal of your own', s: 'Coins the day it’s done', cta: 'Set one' },
  friends: { t: 'Bring a friend', s: 'Send them your invite link', cta: 'Share' },
  trips: { t: 'Plan a trip', s: 'Its countdown goes on your calendar', cta: 'Plan one' },
});
export const SETUP_IDS = Object.freeze(Object.keys(SETUP));

/**
 * The picks' first things still to do: October's tour opened one after
 * another, and here they wait on the Hub. Done is read from the state
 * (onboarding.js isDone), never from a button. Fitness has no row: its
 * first thing is the tick itself, which the page is already about.
 */
export function toSetUp(S, ctx = {}) {
  if (S && S.onboarding && S.onboarding.hidden) return [];
  return areasOf(S).filter(id => id !== 'fitness' && !isDone(S, id, ctx)).map(id => ({ id, ...SETUP[id], pick: pickById(id).label }));
}

const TIMES = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh'];

/** The soonest a tracker can meet its own week, if it still can before the week starts again on Monday. */
function soonestCoins(S, today) {
  const dow = (noonOf(today).getDay() + 6) % 7;
  return listOf(S)
    .filter(t => Number(t.weeklyTarget) > 0 && trackerWeeklyCoins(t) > 0)
    .map(t => {
      const need = Number(t.weeklyTarget) - countWeekLogs(S.logs || {}, t.id, today, t);
      const doneToday = trackerDone(t, ((S.logs || {})[today] || {})[t.id]);
      // The days left this week that it asks for (lib/trackers/days.js), today among them until it is ticked.
      const ahead = Array.from({ length: 7 - dow }, (_, i) => i).filter(i => !(i === 0 && doneToday) && askedOn(t, addDays(today, i)));
      return { t, need, off: ahead[need - 1] };
    })
    .filter(o => o.need > 0 && o.off != null)
    .sort((a, b) => a.off - b.off)[0] || null;
}

/**
 * What the next days bring, from the rules the app already has, soonest
 * first → [{ key, when, short, what, coins?, honour? }], three at most:
 *   the next step · the first weekly coins (lib/trackers/tick.js) · the
 *   "Consistent" honour for seven days in a row (lib/visions) · and on
 *   the last day, the rating's number (lib/ratings/quietWeek.js).
 */
export function comingUp(S, fw) {
  const out = [];
  const today = fw.days[fw.now].key;
  const day = off => {
    const key = addDays(today, off), dow = noonOf(key).getDay();
    return off === 0 ? { when: 'Today', short: 'Today' } : off === 1 ? { when: 'Tomorrow', short: 'Tomorrow' } : { when: LONG[dow], short: SHORT[dow] };
  };
  const left = 6 - fw.now;                       // days until the top step
  const row = !fw.gap && (left > 0 || !fw.done); // seven in a row can still happen

  const c = fw.at ? soonestCoins(S, today) : null;
  if (c && c.off <= 6) {
    const nth = TIMES[Math.round(Number(c.t.weeklyTarget))] || 'Last';
    out.push({ key: 'coins', off: c.off, ...day(c.off), what: listOf(S).length === 1 ? `${nth} time this week` : `${c.t.name}, ${nth.toLowerCase()} time`, coins: trackerWeeklyCoins(c.t) });
  }
  if (row) {
    out.push({
      key: 'honour', off: left, ...day(left), honour: true,
      what: left > 1 ? 'An extra: a tick every day until then is an honour' : 'Tick anything: seven days in a row is an honour',
    });
  }
  if (left === 0) out.push({ key: 'rating', off: 1, ...day(1), what: 'Your rating shows its number' });
  else if (!out.some(r => r.off === 1)) out.push({ key: 'step', off: 1, ...day(1), what: fw.at ? 'Tick anything for your next step' : 'A new day, a new step' });
  return out.sort((a, b) => a.off - b.off).slice(0, 3);
}
