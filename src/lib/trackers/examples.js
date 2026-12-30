/**
 * The two example trackers every new account is seeded with ("Gym
 * Session" and "Protein Goal", data/initialState.js), and when the climb
 * leaves them out.
 *
 * The climb's first evening asks what you have already done today, and
 * that is your first tracker. Two more you never asked for would sit in
 * the list, hold the week's full mark out of reach and take two of the
 * free plan's five places. So for an account that came in through that
 * evening they are not shown, for as long as nobody has used them.
 *
 * It is a VIEW. Nothing is removed from S, because removing them could
 * lose something: a second device might be ticking "Gym Session" at the
 * same moment, and a merge drops an item one side deleted and the other
 * left alone. The saved state keeps them, so the console and classic show
 * them as they always have, the anti-wipe guard reads the state it always
 * read, and one tick (from anywhere, on any day) brings one back here too.
 *
 * An example is left out only when ALL of this is true:
 *   · the account came through the climb's first evening
 *     (S.onboarding.day1: no account from before it has that key);
 *   · it is exactly as it was seeded: same name, target, colour, coins,
 *     and no auto-fill rule;
 *   · no day has an entry for it, ticked, cleared or filled in;
 *   · no coins were ever paid for it;
 *   · nothing points at it (a goal it ticks off, the body goal's gym).
 *
 * Hand components the view and keep every write on `update(prev => …)`,
 * which is the real state. Pure. examples.test.mjs.
 */
import { DEFAULT_STATE } from '../../data/initialState.js';
import { sameValue } from '../state/merge.js';

const EXAMPLES = new Map(DEFAULT_STATE.trackers.map(t => [t.id, t]));
const hasIn = (byDay, id) => Object.values(byDay || {}).some(day => day && typeof day === 'object' && Object.prototype.hasOwnProperty.call(day, id));

/** Is this one of the examples, never used and never changed? */
export function isUntouchedExample(S, tracker) {
  const seed = tracker && EXAMPLES.get(tracker.id);
  if (!seed || !sameValue(tracker, seed)) return false;
  const id = tracker.id;
  if (hasIn(S.logs, id) || hasIn(S.logsAuto, id)) return false;
  if (Object.keys(S).some(k => k.startsWith(`awarded_${id}_`))) return false;
  if ((S.achievements || []).some(a => a && a.link && a.link.trackerId === id)) return false;
  const body = S.bodyGoal || {};
  return body.gymTrackerId !== id && body.cardioTrackerId !== id;
}

/** S as the climb shows it. `S` itself when there is nothing to leave out. */
export function withoutExamples(S) {
  if (!S || !S.onboarding || !S.onboarding.day1 || !Array.isArray(S.trackers)) return S;
  const trackers = S.trackers.filter(t => !isUntouchedExample(S, t));
  return trackers.length === S.trackers.length ? S : { ...S, trackers };
}
