/**
 * How many groups go up and down on Monday, in words.
 *
 * The rule is the server's (`movementFor` in netlify/lib/leagues.js): it
 * grows with the division, so "the top three go up" was only ever true of
 * a division with thirteen groups or more. The server is CommonJS the
 * client can't import, so the steps are repeated here once, and
 * moves.test.mjs holds the two together. Every sentence about it is
 * written from here.
 *
 * Pure. No React.
 */

/** [groups in the division, how many move each way] */
export const MOVE_STEPS = Object.freeze([[3, 1], [8, 2], [13, 3]]);

const WORDS = ['zero', 'one', 'two', 'three'];

/** How many groups move each way in a division of this many. */
export function movesFor(groups) {
  let n = 0;
  for (const [from, moved] of MOVE_STEPS) if (Number(groups) >= from) n = moved;
  return n;
}

/** The line under the page's title. `groups` null: not known yet, so it names no number. */
export function movesLine(groups = null) {
  if (groups == null) return 'The top groups go up, the bottom ones go down.';
  const n = movesFor(groups);
  if (!n) return `Nobody moves until a division has ${WORDS[MOVE_STEPS[0][0]]} groups.`;
  return n === 1 ? 'The top group goes up, the bottom one goes down.' : `The top ${WORDS[n]} groups go up, the bottom ${WORDS[n]} go down.`;
}

/** The whole rule, for the "how groups work" texts. Starts mid-sentence: "Each Monday …". */
export const MOVES_RULE = 'the top groups in a division go up and the bottom ones go down: one each way once it has three groups, two from eight, three from thirteen';

const ORD = n => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : 'rd'}`;

/**
 * What the board says under your group's place.
 *   zone 'promoted' | 'relegated' | 'held', `division` 1 (top) to 10,
 *   `groups` in it, `up` and `down` the neighbouring divisions' names.
 */
export function zoneNote({ zone, division, groups, up, down }) {
  const n = movesFor(groups);
  if (!n) return movesLine(groups);
  if (zone === 'promoted') return n === 1 ? `Finish top and the group moves up to ${up}.` : `Finish in the top ${WORDS[n]} and the group moves up to ${up}.`;
  if (zone === 'relegated') return n === 1 ? `The bottom group drops to ${down} when the week closes.` : `The bottom ${WORDS[n]} drop to ${down} when the week closes.`;
  if (division === 1) return 'This is the top division, so there is nowhere higher to go.';
  return `Nothing moves from here. ${ORD(n)} place or better goes up to ${up}.`;
}
