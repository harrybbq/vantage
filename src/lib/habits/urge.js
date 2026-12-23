/**
 * "Got an urge" (owner, Dec 2026): something to press BEFORE a slip.
 *
 * The only button on a Quit lane recorded a failure. This one starts five
 * minutes on the clock, and when it has passed adds one to a count that
 * only goes up. It pays no coins, so there is nothing to gain by tapping
 * it, and it is a timer: never described as treatment.
 *
 * STATE, one additive key on the habit:
 *   urges  { 'YYYY-MM-DD': n, …, 'YYYY-MM': n, … }
 * by day, because the merge between two devices keeps both sides of a
 * date-keyed object (lib/state/merge.js) where it would have to choose
 * between two numbers. Days older than KEEP_DAYS are folded into their
 * month, so a year is a dozen short keys and the total never falls.
 *
 * The RUNNING timer is not state: it is the clock time it ends, on this
 * device only, so a locked phone or another tab of the app costs nothing
 * (and nothing about an urge that was not ridden out is kept anywhere).
 */
import { isoDay, addDays } from './cutdown.js';

export const URGE_MS = 5 * 60000;
/** "Another five" stacks to this much ahead of now, and no further. */
export const URGE_MAX_MS = 15 * 60000;
/** A timer that ended longer ago than this was walked away from: it is dropped, not asked about. */
export const URGE_STALE_MS = 60 * 60000;
const KEEP_DAYS = 62;
const KEY = 'vb_habit_urge';

/** Every urge ridden out on this habit. */
export function urgeCount(h) {
  const u = h && h.urges;
  if (!u || typeof u !== 'object' || Array.isArray(u)) return 0;
  return Object.values(u).reduce((s, n) => s + (Number(n) > 0 ? Math.floor(Number(n)) : 0), 0);
}

/** Days older than KEEP_DAYS become their month. The total is unchanged. */
export function foldUrges(urges, now = Date.now()) {
  const cut = addDays(isoDay(now), -KEEP_DAYS);
  const out = {};
  for (const [k, n] of Object.entries(urges || {})) {
    if (!(Number(n) > 0)) continue;
    const key = k.length === 10 && k < cut ? k.slice(0, 7) : k;
    out[key] = (out[key] || 0) + Math.floor(Number(n));
  }
  return out;
}

/** One more ridden out → next state, or `prev` itself when there is no such habit. */
export function addUrge(prev, id, now = Date.now()) {
  const habits = (prev && prev.habits) || [];
  if (!id || !habits.some(h => h && h.id === id)) return prev;
  const day = isoDay(now);
  return {
    ...prev,
    habits: habits.map(h => {
      if (!h || h.id !== id) return h;
      const urges = foldUrges(h.urges && !Array.isArray(h.urges) ? h.urges : {}, now);
      return { ...h, urges: { ...urges, [day]: (urges[day] || 0) + 1 } };
    }),
  };
}

/** "1 urge ridden out" / "7 urges ridden out" / '' */
export const urgeLabel = n => (n > 0 ? `${n} ${n === 1 ? 'urge' : 'urges'} ridden out` : '');

/** mm:ss left, for the face of the timer. */
export function urgeClock(ends, now = Date.now()) {
  const s = Math.max(0, Math.ceil((ends - now) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** When the timer ends after "Another five". */
export const urgeExtend = (ends, now = Date.now()) => Math.min(now + URGE_MAX_MS, Math.max(ends, now) + URGE_MS);

const store = () => { try { return globalThis.localStorage || null; } catch { return null; } };

/** The timer running on this device for this habit → its end time, or null. */
export function readUrge(id, now = Date.now(), ls = store()) {
  try {
    const u = JSON.parse(ls.getItem(KEY) || 'null');
    if (!u || u.id !== id || !Number.isFinite(u.ends)) return null;
    if (now - u.ends > URGE_STALE_MS) { ls.removeItem(KEY); return null; }
    return Math.min(u.ends, now + URGE_MAX_MS);
  } catch { return null; }
}
export function writeUrge(id, ends, ls = store()) {
  try { if (ends) ls.setItem(KEY, JSON.stringify({ id, ends })); else ls.removeItem(KEY); } catch { /* private mode */ }
}
