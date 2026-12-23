/**
 * After a slip (owner, Dec 2026: "a kinder landing").
 *
 * The message used to state only the loss: "run ended at 12d 4h". The
 * number that says how it is really going (record.js: clean days of the
 * last 30) was a line further down and nobody reads further down just
 * then. So the landing leads with it, everywhere a slip can be logged.
 *
 *   landingLine   what the bar says, from the habit as it is AFTER
 *   logSlip       log it now, from a hub button, with a notice that can
 *                 be undone: one tap, no "Sure?"
 *   canTakeBack / takeBackSlip
 *                 undo it later. The notice lasts nine seconds and a hub
 *                 button is small; a year-long run must not hang on
 *                 somebody noticing in time. The opened lane offers this
 *                 for as long as it is safe.
 *
 * Pure except logSlip, which is handed `update` and the notice function.
 */
import { applyRelapse, undoRelapse } from './relapse.js';
import { isCut, addUse, toggleUse, current, isoDay } from './cutdown.js';
import { runsOf } from './progress.js';
import { recordOf } from './record.js';
import { roadReached } from './road.js';

/** How long the landing stays (ms). Long enough to read and reach; short enough not to sit there. */
export const LANDING_MS = 9000;

/** "Logged. 26 of your last 30 days were clean." From the habit AFTER the slip. */
export function landingLine(h, now = Date.now()) {
  if (isCut(h)) {
    const c = current(h, now);
    return c.used > c.max
      ? `Logged. ${c.used} this ${c.per}, ${c.used - c.max} over the ${c.max} you planned.`
      : `Logged. ${c.used} of ${c.max} this ${c.per}.`;
  }
  const r = recordOf(h, now);
  // A habit in its first days has no record to lean on, and "0 of 1" is no kindness.
  if (r.of < 3 || r.good < 1) return 'Logged. The clock starts again from now.';
  return `Logged. ${r.good} of your last ${r.of} days were clean.`;
}

/**
 * One tap from the hub. `habit` is what the button was drawn from; the
 * write itself reads the state inside `update`, so a stale card cannot
 * undo or double anything.
 *   notify(message, isEarn, ms, { label, onClick })   App's showCoinToast
 */
export function logSlip({ habit, update, notify, now = Date.now() }) {
  if (!habit || !habit.id || typeof update !== 'function') return;
  const id = habit.id;
  const day = isoDay(now);
  if (isCut(habit)) {
    if (current(habit, now).days.includes(day)) { notify?.('Today is already logged', false); return; }
    update(prev => addUse(prev, id, day, now));
    const after = addUse({ habits: [habit] }, id, day, now).habits[0];
    // Take back only what this tap added, and only if it is still there.
    const undo = () => update(prev => {
      const h = (prev.habits || []).find(x => x && x.id === id);
      return h && (h.useDays || []).includes(day) ? toggleUse(prev, id, day) : prev;
    });
    notify?.(landingLine(after, now), false, LANDING_MS, { label: 'Undo', onClick: undo });
    return;
  }
  // The habit as it was, captured inside the update so Undo restores the
  // state's own object and not a render-old copy.
  const last = { before: null };
  update(prev => {
    const cur = (prev.habits || []).find(h => h && h.id === id);
    if (!cur) return prev;
    last.before = cur;
    return applyRelapse(prev, id, now);
  });
  const after = applyRelapse({ habits: [habit] }, id, now).habits[0];
  notify?.(landingLine(after, now), false, LANDING_MS, {
    label: 'Undo',
    onClick: () => { if (last.before) update(prev => undoRelapse(prev, last.before, now)); },
  });
}

/**
 * Can the last slip still be taken back? Only while the run it ended is
 * the last one kept and nothing has been earned since: a milestone paid
 * in the new run would otherwise be paid again in the restored one.
 * → { start, end } of the run that would come back, or null.
 */
export function canTakeBack(h) {
  if (!h || isCut(h) || !(h.relapseCount > 0)) return null;
  const runs = runsOf(h);
  const run = runs[runs.length - 1];
  if (!run || run.end !== Number(h.startTime)) return null;
  if ((h.milestones || []).some(m => m && m.awarded) || Number(h.autoPaid) > 0) return null;
  return run;
}

/**
 * "That wasn't a slip." The run goes on from where it began: start, runs,
 * count and banked strike as they were. Milestones the run had passed by
 * then are marked earned WITHOUT paying (they were paid at the time); any
 * reached since will pay as usual. `prev` by identity when it is not
 * possible.
 */
export function takeBackSlip(prev, id) {
  const habits = (prev && prev.habits) || [];
  const h = habits.find(x => x && x.id === id);
  const run = canTakeBack(h);
  if (!run) return prev;
  const len = run.end - run.start;
  const restored = {
    ...h,
    startTime: run.start,
    runs: (h.runs || []).filter(r => !(r && r.start === run.start && r.end === run.end)),
    relapseCount: Math.max(0, (h.relapseCount || 0) - 1),
    strikeTimes: (h.strikeTimes || []).filter(t => t !== run.end),
    milestones: (h.milestones || []).map(m => ({ ...m, awarded: Number(m.duration) <= len })),
    ...(h.autoPaid !== undefined ? { autoPaid: roadReached(h, len) } : {}),
  };
  return { ...prev, habits: habits.map(x => (x && x.id === id ? restored : x)) };
}
