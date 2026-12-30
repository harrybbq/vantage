/**
 * A habit as ONE step of its climb: how much of the way to the next
 * milestone this run has done, and what is left in words.
 *
 * Counted from the start of the run, as the big number beside it is, so
 * 5 days of 7 stands at five sevenths. The milestone is nextTarget
 * (road.js), the one answer every surface gives. Pure. step.test.mjs.
 */
import { nextTarget } from './road.js';

/** → { target, frac } with frac 0–1; a habit with nothing further to reach stands at the end. */
export function habitStep(h, elapsed) {
  const target = nextTarget(h, elapsed);
  return { target, frac: target ? Math.max(0, Math.min(1, elapsed / Math.max(1, target.duration))) : 1 };
}

const DAY = 86400000;
const say = (n, word) => `in ${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * What is left, as a person says it and never generous: rounded up and
 * spelled out. 5 days 7 hours into 7 days is "in 2 days". A Cut down habit
 * is counted in its own weeks or months (`per`).
 */
export function toStep(ms, per = null) {
  if (!(ms > 0)) return 'today';
  if (per) return say(Math.max(1, Math.ceil(ms / (per === 'month' ? 30 : 7) / DAY)), per);
  if (ms < DAY) { const h = Math.ceil(ms / 3600000); return h >= 24 ? 'in 1 day' : say(h, 'hour'); }
  return say(Math.ceil(ms / DAY), 'day');
}
