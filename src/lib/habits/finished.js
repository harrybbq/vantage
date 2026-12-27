/**
 * A finished habit (owner, Dec 2026). After a year there was one step a
 * year to look forward to and the only way out was Delete, which cannot
 * be undone. Now a habit that has run a year can be folded away: it keeps
 * its clock, its history and its coins, leaves the lanes, the hub and the
 * coach alone, and one tap brings it back.
 *
 * It also stops counting toward the free plan's five, which has always
 * been a cap on ACTIVE habits (useTierLimits). Bringing one back is never
 * refused, cap or no cap: nobody is locked out of their own habit.
 *
 * STATE: one additive key, `finishedAt` (ms). Bringing it back writes
 * null rather than removing the key, because a key removed on one device
 * and changed on another would be kept by the merge (lib/state/merge.js).
 *
 * Pure.
 */
import { isCut, budgetOf, streak, keepFinishedSpan, DAY } from './cutdown.js';
import { habitElapsed } from './progress.js';

export const isFinished = h => !!(h && Number(h.finishedAt) > 0);
const listOf = S => ((S && Array.isArray(S.habits)) ? S.habits : []).filter(Boolean);
export const activeHabits = S => listOf(S).filter(h => !isFinished(h));
export const finishedHabits = S => listOf(S).filter(isFinished);

/** Has this run gone a year? 365 days clean, or 52 weeks / 12 months on budget. */
export function canFinish(h, now = Date.now()) {
  if (!h || isFinished(h)) return false;
  if (isCut(h)) return streak(h, now) >= (budgetOf(h).per === 'month' ? 12 : 52);
  return habitElapsed(h, now) >= 365 * DAY;
}

const put = (prev, id, finishedAt, keep = h => h) => {
  const habits = (prev && prev.habits) || [];
  const h = habits.find(x => x && x.id === id);
  if (!h || isFinished(h) === !!finishedAt) return prev;
  return { ...prev, habits: habits.map(x => (x && x.id === id ? { ...keep(x), finishedAt } : x)) };
};
export const finishHabit = (prev, id, now = Date.now()) => put(prev, id, now);
export const resumeHabit = (prev, id, now = Date.now()) => put(prev, id, null, h => keepFinishedSpan(h, now));
