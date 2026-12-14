/**
 * The Hub's day line (mockup "The Hub and the Old Seams", Hub B, owner's
 * pick 2026-12-13).
 *
 * The rating card used to sit fixed at the top of the Hub and take its
 * first third. Now the top is one line about today, built from the
 * widgets you have: what is left to tick, what is left to eat, unread
 * messages, and your rating as a chip. A widget you do not have adds
 * nothing to the line. Each chip jumps to its widget; the rating chip
 * opens the card that used to sit there.
 *
 * Pure: the host works out the inputs (which widgets are on the hub,
 * today's ticks, today's food, the unread count) and draws the chips.
 */
import { trackerDone } from '../trackers/done.js';
import { planDayFor, planGoalFor } from '../plan/planDay.js';
import { primeOf } from './primeBlocks.js';

const fmt = n => Math.round(Math.abs(Number(n) || 0)).toLocaleString('en-GB');

/** Which widget on the hub answers each chip: its item id, or null. */
export function lineSources(items = []) {
  const find = test => (items.find(test) || {}).id || null;
  return {
    tick: find(it => it.type === 'today') || find(it => primeOf(it) === 'trackers'),
    food: find(it => primeOf(it) === 'nutrition') || find(it => it.type === 'macros'),
    unread: find(it => it.type === 'friends'),
  };
}

/** Today's trackers: { left, total }. */
export function ticksToday(S, day) {
  const trackers = ((S && S.trackers) || []).filter(t => t && t.id);
  const logs = ((S && S.logs) || {})[day] || {};
  const done = trackers.filter(t => trackerDone(t, logs[t.id])).length;
  return { left: trackers.length - done, total: trackers.length };
}

/**
 * Today's calories against the day's target: { left } (negative when
 * over), or null until the day summary has answered or with no target.
 * `day` is useDaySummary's { macros, summary, loaded }; the owner's plan
 * sets the target where it has one, the same way the Food page reads it.
 */
export function foodToday(S, dayData, dayKey) {
  if (!dayData || !dayData.loaded) return null;
  const cal = (dayData.macros || []).find(m => m && m.name === 'Calories');
  if (!cal) return null;
  const goal = Number(planGoalFor(planDayFor(dayKey, S), 'Calories') ?? cal.daily_goal) || 0;
  if (goal <= 0) return null;
  const eaten = Number(dayData.summary && dayData.summary.calories) || 0;
  return { left: Math.round(goal - eaten) };
}

/**
 * The chips, in order: { key, text, tone, target, label }.
 *   tone    'done' (all ticked) · 'warn' (over the calorie target) · null
 *   target  the item id to jump to, or 'rating' (open the rating card)
 *   label   what a screen reader hears
 */
export function dayLineChips({ sources = {}, ticks = null, food = null, unread = 0, ovr = null, prestige = 0 } = {}) {
  const chips = [];
  if (sources.tick && ticks && ticks.total > 0) {
    chips.push(ticks.left > 0
      ? { key: 'tick', text: `${ticks.left} to tick`, tone: null, target: sources.tick, label: `${ticks.left} of ${ticks.total} trackers left to tick today` }
      : { key: 'tick', text: 'All ticked', tone: 'done', target: sources.tick, label: `All ${ticks.total} trackers ticked today` });
  }
  if (sources.food && food) {
    chips.push(food.left >= 0
      ? { key: 'food', text: `${fmt(food.left)} kcal left`, tone: null, target: sources.food, label: `${fmt(food.left)} calories left today` }
      : { key: 'food', text: `${fmt(food.left)} kcal over`, tone: 'warn', target: sources.food, label: `${fmt(food.left)} calories over today's target` });
  }
  const n = Math.max(0, Math.floor(Number(unread) || 0));
  if (sources.unread && n > 0) {
    chips.push({ key: 'unread', text: `${n} unread`, tone: null, target: sources.unread, label: `${n} unread ${n === 1 ? 'message' : 'messages'}` });
  }
  const p = Math.max(0, Math.floor(Number(prestige) || 0));
  chips.push({
    key: 'rating',
    text: ovr ? `${ovr} OVR` : 'Rating',
    tone: null,
    target: 'rating',
    prestige: p,
    label: ovr ? `Your rating, ${ovr} OVR${p ? `, prestige ${p}` : ''}. Open your rating card` : 'Open your rating card',
  });
  return chips;
}
