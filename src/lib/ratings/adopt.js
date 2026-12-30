/**
 * Taking the server's answer about the rating into S: the reply of
 * recompute-ratings and of prestige-up, in one place because both carry
 * the same things and a caller that forgot one would show a number the
 * boards do not.
 *
 *   prestige           S.prestige
 *   climb              S.ratingClimb: where this climb started and the
 *                      dates the app cannot see (rules.js). Null, or
 *                      missing, says the new rules are not on.
 *   baseline, inputs   S.prestigeBaseline, S.ratingInputs: what the old
 *                      rules need, kept in step for going back to them
 *   ratings            S.ratings
 *
 * With a climb the numbers are worked out HERE, from the state on this
 * device and by the same file, not copied from the reply: the server read
 * the last save, and a tick made since would vanish for a moment and come
 * back. Without one they are the server's, as before.
 *
 * Additive: only these keys, and `prev` itself when nothing is new, so an
 * answer that says what we knew costs no save.
 *
 * Pure.
 */
import { sameValue } from '../state/merge.js';
import { cleanBaseline, cleanRatingInputs } from './derive.js';
import { cleanClimb, climbNumbers } from './rules.js';

const KEYS = ['brain', 'finance', 'fitness', 'social', 'ovr'];
export const sameNumbers = (a, b) => !!a && !!b && KEYS.every(k => a[k] === b[k]);

export function adoptRating(prev, body, now = Date.now()) {
  if (!prev || !body || typeof body !== 'object') return prev;
  const next = {};
  const put = (key, v) => { if (!sameValue(prev[key], v)) next[key] = v; };

  if (typeof body.prestige === 'number') put('prestige', body.prestige);
  const baseline = cleanBaseline(body.baseline);
  if (baseline) put('prestigeBaseline', baseline);
  const inputs = cleanRatingInputs(body.inputs);
  if (inputs) put('ratingInputs', inputs);

  const climb = cleanClimb(body.climb);
  if (climb) put('ratingClimb', climb);
  else if (prev.ratingClimb) next.ratingClimb = null;

  const ratings = climb ? climbNumbers(prev, climb, { now }) : (typeof body.ratings?.ovr === 'number' ? body.ratings : null);
  if (ratings && !sameNumbers(prev.ratings, ratings)) {
    next.ratings = { ...(prev.ratings || {}), ...ratings, computedAt: body.computedAt || prev.ratings?.computedAt };
  }
  return Object.keys(next).length ? { ...prev, ...next } : prev;
}

/**
 * Food was logged, or the last of a day's food was taken out. Food lives in
 * its own table, so S cannot show it: the day goes into the cached climb and
 * Health moves now, not at the next answer. `prev` when it changes nothing,
 * or while the old rules are on.
 */
export function withFoodDay(prev, day, on) {
  const climb = cleanClimb(prev && prev.ratingClimb);
  if (!climb || climb.food.includes(day) === !!on) return prev;
  const food = on ? [...climb.food, day].sort() : climb.food.filter(d => d !== day);
  return { ...prev, ratingClimb: { ...climb, food } };
}
