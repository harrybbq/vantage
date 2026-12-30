/**
 * What the prestige step looks like further up, and the climb's names for
 * the ladder.
 *
 * The ladder (lib/ratings/prestigeRewards.js REWARDS) pays a ring and a
 * badge at 4, 7, 10 and 15. In the climb nobody has a ring: prestige is one
 * gold step on a face (Face.jsx). So those four pay a finish for the step,
 * at the same prestiges:
 *
 *    4  Second step     a lower step at its left foot, as in the logo
 *    7  Engraved edge   a fine dark line cut round it
 *   10  Cut gold        two golds, split corner to corner
 *   15  Light lid       the light edge along the top of every last step
 *
 * Each is kept as the next is earned. As with frameFor, all of it is worked
 * out from the prestige number alone, so nothing is saved and a friend's
 * phone can draw it. The console and classic keep their rings, badges and
 * names: the ladder itself is not changed.
 *
 * Pure: no React, no DOM. step.test.mjs.
 */
import { REWARDS } from '../../../lib/ratings/prestigeRewards.js';

const at = id => REWARDS.find(r => r.id === id).at;
export const SECOND_STEP_AT = at('double');
const EDGE_AT = at('solid'), CUT_AT = at('segmented'), LID_AT = at('halo');

/** The step's classes at this prestige ('' for a plain one). Drawn in face.css. */
export function stepFinish(prestige) {
  const p = Math.floor(Number(prestige) || 0);
  return [p >= SECOND_STEP_AT && 'has-foot', p >= EDGE_AT && 'has-edge', p >= CUT_AT && 'is-cut', p >= LID_AT && 'has-lid'].filter(Boolean).join(' ');
}

const STEP = {
  double:    { name: 'Second step', desc: 'A lower step at the foot of yours, as in the logo. Friends and leagues see it on your face.' },
  solid:     { name: 'Engraved edge', desc: 'A fine line cut round your step.' },
  segmented: { name: 'Cut gold', desc: 'Your step in two golds, split from corner to corner.' },
  halo:      { name: 'Light lid', desc: 'The light edge along the top that only the last step of a flight wears.' },
};
const LOOK = {
  purple: 'Aubergine and azure', orange: 'Cocoa and harbour blue', pink: 'Rosewood and slate blue',
  moss: 'Moss and plum', lagoon: 'Deep water and rose', ultramarine: 'Ultramarine and rose',
};
const CARD = {
  rule: 'A line in the climb colour along the top of every hub card.',
  ticks: 'Small marks at the corners of your hub cards.',
  gilt: 'A fine gold border round every hub card.',
  engraved: 'Hub cards look pressed into the page.',
};

/** The ladder as the climb says it: the same prizes at the same prestiges, an accent as the whole look it now is. */
export const CLIMB_REWARDS = Object.freeze(REWARDS.map(r => Object.freeze(
  STEP[r.id] && (r.kind === 'frame' || r.kind === 'badge') ? { at: r.at, id: r.id, kind: 'step', ...STEP[r.id] }
    : r.kind === 'accent' ? { at: r.at, id: r.id, kind: 'look', name: `${r.name.replace(/ accent$/, '')} look`, desc: `${LOOK[r.id] || 'Its own two colours'}, over the whole app.` }
      : { at: r.at, id: r.id, kind: 'card', name: r.name, desc: CARD[r.id] || r.desc },
)));
export const STEP_WORD = 'Your step';

/** What every prestige gives, before the ladder. */
export const FIRST_REWARD = Object.freeze({ name: 'The gold step', desc: 'A gold step on your face with your prestige in it, wherever friends and leagues see you.' });

/** The next prize above this prestige, or null when the ladder is done. */
export const nextClimbReward = prestige => CLIMB_REWARDS.find(r => r.at > Math.floor(Number(prestige) || 0)) || null;
