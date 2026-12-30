/**
 * What the Hub's log button says: "Log dinner", or just "Log food".
 *
 * The clock alone offers someone on nights the wrong meal. So a meal is
 * named only when today's own log agrees with the clock: something earlier
 * in the day's order is already logged, and this one is not. On a night
 * shift in the rota (the owner's; the same nights the gym log rolls over
 * for) no meal is named at all.
 *
 *   mealWord({ entries, now, night }) → 'dinner' | null
 * `entries` are today's food rows, or anything with `meal_type`.
 * Pure. mealWord.test.mjs.
 */
import { mealForTime } from '../diet/logMath.js';
import { shiftOn } from '../rotation/pattern.js';
import { usesRota, nightBefore } from '../rotation/trainingDay.js';

const ORDER = ['breakfast', 'lunch', 'dinner'];

/** Is this account on a night shift now: working tonight, or still up after one? */
export function onNights(S, today, now) {
  if (!usesRota(S)) return false;
  if (nightBefore(S, today, now.getHours())) return true;
  const day = shiftOn(S, today);
  return !!day && day.shift === 'night';
}

export function mealWord({ entries = [], now, night = false }) {
  if (night) return null;
  const meal = mealForTime(now.getHours(), now.getMinutes());
  const at = ORDER.indexOf(meal);
  if (at < 1) return null;
  const had = new Set((entries || []).map(e => e && e.meal_type));
  return !had.has(meal) && ORDER.slice(0, at).some(m => had.has(m)) ? meal : null;
}
