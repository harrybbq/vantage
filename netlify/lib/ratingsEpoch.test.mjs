// Run: node netlify/lib/ratingsEpoch.test.mjs   (npm run check:ratingsepoch)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { climbSince, steppedSince, sinceEpoch, oldFormula, FORMULA_EPOCH_ISO, RULES_WRITTEN } = require('./ratingsEpoch.js');

const MON = '2026-11-02T03:00:00.000Z';
// No prestige: plain difference, falls allowed (callers clamp).
assert.equal(climbSince(50, 40, null, MON), 10);
assert.equal(climbSince(35, 40, null, MON), -5);
// Prestige after the snapshot: 90 → 99 is 9, then 1 → 20 is 19.
assert.equal(climbSince(20, 90, '2026-11-04T12:00:00.000Z', MON), 28);
// Prestige before the snapshot: the snapshot is already post-prestige.
assert.equal(climbSince(20, 5, '2026-11-01T12:00:00.000Z', MON), 15);
// Missing sides.
assert.equal(climbSince(null, 40, null, MON), null);
assert.equal(climbSince(40, undefined, null, MON), null);
// Unparseable times never invent a prestige.
assert.equal(climbSince(20, 90, 'nonsense', MON), -70);
// The league week starts no earlier than the formula change.
const before = new Date(Date.parse(FORMULA_EPOCH_ISO) - 86_400_000);
const after = new Date(Date.parse(FORMULA_EPOCH_ISO) + 86_400_000);
assert.equal(sinceEpoch(before).toISOString(), FORMULA_EPOCH_ISO);
assert.equal(sinceEpoch(after), after);
// A stored rating from before the formula change (or never computed) is old.
assert.equal(oldFormula(null), true);
assert.equal(oldFormula('garbage'), true);
assert.equal(oldFormula(before.toISOString()), true);
assert.equal(oldFormula(after.toISOString()), false);
assert.equal(oldFormula(FORMULA_EPOCH_ISO), false, 'computed at the epoch is on the new formula');
// ── The epoch must be the day the rules now in force DEPLOYED ──
// An epoch from before they were written would let the boards compare an old
// number with a new one. If this fails, the date was not moved with the change.
assert.ok(FORMULA_EPOCH_ISO.slice(0, 10) >= RULES_WRITTEN,
  `FORMULA_EPOCH_ISO is ${FORMULA_EPOCH_ISO.slice(0, 10)}, before the rules were written (${RULES_WRITTEN}). Set it to the day this deploys (netlify/lib/ratingsEpoch.js).`);
assert.equal(new Date(FORMULA_EPOCH_ISO).toISOString(), FORMULA_EPOCH_ISO, 'a whole instant, midnight UTC');
assert.match(FORMULA_EPOCH_ISO, /T00:00:00\.000Z$/);

// ── Each account's own step is taken off the week it falls in ──
const step = { at: '2026-11-04T15:00:00.000Z', by: 14 };
assert.equal(climbSince(47, 31, null, MON, step), 2, '31 to 47 with a step of 14 is two points of climbing');
assert.equal(climbSince(47, 45, null, '2026-11-05T03:00:00.000Z', step), 2, 'measured from after the step: nothing to take off');
assert.equal(climbSince(20, 90, '2026-11-06T12:00:00.000Z', MON, { ...step, by: 5 }), 23, 'across a prestige as well: the climb to 99 had the step in it');
assert.equal(climbSince(40, 31, null, MON, { at: 'nonsense', by: 14 }), 9);
assert.equal(climbSince(40, 31, null, MON, { at: step.at, by: -3 }), 9, 'a step never adds');
assert.equal(climbSince(40, 31, null, null, step), 9, 'no date on the snapshot: nothing is assumed');
assert.equal(steppedSince(step, MON), true);
assert.equal(steppedSince(null, MON), false);
console.log('ratingsEpoch: ok');
