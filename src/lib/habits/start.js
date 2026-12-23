/**
 * "I already stopped on…" (owner, Dec 2026). The clock on a new habit
 * always began at the tap of Start, so somebody three months clean had to
 * begin again at zero. They can now say when they stopped.
 *
 * What that buys is the clock, not the prizes. Milestones the run has
 * already passed are marked earned without paying, and the road is
 * settled up to where they are (road.js), so the next one is a real next
 * one. Honours, which feed the rating other people see, count from the
 * day the habit was added (`addedAt`, progress.js trackedMs).
 *
 * Pure.
 */
import { isoDay } from './cutdown.js';
import { roadReached } from './road.js';

const isIso = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
/** Further back than this is a typo, not a quit date. */
const OLDEST = '1940-01-01';

/**
 * When the clock starts for a stop date: the start of that day, local. An
 * empty, future or absurd date, and today's, mean now.
 */
export function startFor(iso, now = Date.now()) {
  if (!isIso(iso) || iso >= isoDay(now) || iso < OLDEST) return now;
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(y, m - 1, d, 0, 0, 0).getTime();
  return Number.isFinite(t) && t < now ? t : now;
}

/** A new Quit habit, begun at `startTime`, with what it has already passed settled unpaid. */
export function beginAt(h, startTime, now = Date.now()) {
  const el = Math.max(0, now - startTime);
  const next = { ...h, startTime, addedAt: now };
  if (!el) return next;
  next.milestones = (h.milestones || []).map(m => ({ ...m, awarded: Number(m.duration) <= el }));
  const reached = roadReached(next, el);
  if (reached) next.autoPaid = reached;
  return next;
}
