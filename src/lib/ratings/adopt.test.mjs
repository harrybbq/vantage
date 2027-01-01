// Run: node src/lib/ratings/adopt.test.mjs
//
// What the server's answer may and may not do to a person's state.
import assert from 'node:assert/strict';
import { adoptRating, sameNumbers, withFoodDay } from './adopt.js';
import { climbNumbers, newClimb } from './rules.js';

let n = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const ok = (c, m) => { assert.ok(c, m); n++; };
const NOW = Date.parse('2026-12-17T15:00:00Z'), T = '2026-12-17';
const climb = { ...newClimb({ from: '2026-12-01', at: '2026-12-01T10:00:00.000Z' }), food: ['2026-12-03'], friends: [], weeks: [], two: [] };
const S = Object.freeze({
  trackers: Object.freeze([{ id: 't', type: 'boolean' }]), logs: Object.freeze({ '2026-12-05': { t: true }, [T]: { t: true } }), coins: 40,
  achievements: [], ratings: Object.freeze({ brain: 9, finance: 1, fitness: 9, social: 1, ovr: 8, computedAt: 'x' }), prestige: 0,
});
const reply = { ok: true, ratings: { brain: 3, finance: 1, fitness: 3, social: 1, ovr: 3 }, computedAt: '2026-12-17T14:59:00.000Z', prestige: 1, baseline: { brain: 4, fitness: 60 }, inputs: { friends: 2, macroDays: 5, createdAt: '2026-01-01T00:00:00.000Z' }, climb };

// Only the rating's own keys, whatever the answer holds.
{
  const next = adoptRating(S, { ...reply, coins: 0, logs: {}, trackers: [], habits: [] }, NOW);
  eq(Object.keys(next).filter(k => next[k] !== S[k]).sort(), ['prestige', 'prestigeBaseline', 'ratingClimb', 'ratingInputs', 'ratings']);
  eq([next.logs, next.trackers, next.coins], [S.logs, S.trackers, 40]);
  eq(next.ratings.ovr, climbNumbers(S, climb, { now: NOW }).ovr, 'the number is worked out from what is on this device, not copied');
  ok(next.ratings.brain > reply.ratings.brain, 'so a tick the server had not seen saved yet does not blink out');
  ok(adoptRating(next, reply, NOW) === next, 'the same answer again changes nothing, so nothing is saved');
}
// The old rules: the server's numbers, as they always were.
{
  const next = adoptRating({ ...S, ratingClimb: climb }, { ...reply, climb: null }, NOW);
  eq([next.ratingClimb, next.ratings.ovr, next.ratings.computedAt], [null, 3, reply.computedAt]);
  ok(!('ratingClimb' in adoptRating(S, { ...reply, climb: null }, NOW)), 'no key is made just to say no');
}
// Nothing usable: nothing happens.
for (const bad of [null, undefined, 'x', {}, { error: 'recompute failed' }, { climb: { v: 9 } }, { ratings: { ovr: 'x' } }]) ok(adoptRating(S, bad, NOW) === S, JSON.stringify(bad));
eq(sameNumbers(null, S.ratings), false);

// Food
{
  const at = { ...S, ratingClimb: climb };
  const ate = withFoodDay(at, T, true);
  eq(ate.ratingClimb.food, ['2026-12-03', T]);
  ok(climbNumbers(ate, ate.ratingClimb, { now: NOW }).fitness > climbNumbers(at, at.ratingClimb, { now: NOW }).fitness, 'Health moves as soon as food is logged');
  ok(withFoodDay(ate, T, true) === ate, 'the second entry of a day is no news');
  eq(withFoodDay(ate, T, false).ratingClimb.food, ['2026-12-03'], 'and the last one taken out takes the day with it');
  eq(withFoodDay(ate, '2026-12-02', true).ratingClimb.food, ['2026-12-02', '2026-12-03', T], 'a day filled in later goes in its place');
  ok(withFoodDay(S, T, true) === S, 'the old rules count food another way: left alone');
  eq(climb.food, ['2026-12-03'], 'nothing is changed in place');
}
console.log(`taking in the server’s answer: ${n} checks passed`);
