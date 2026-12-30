// node src/design/climb/person/step.test.mjs (also run by check:console)
import assert from 'node:assert/strict';
import { stepOn, stepWidth, footOf, faceMask, prestigeOf, dotAt, dotOf } from './step.js';
import { stepFinish, CLIMB_REWARDS, SECOND_STEP_AT, nextClimbReward } from './finish.js';
import { REWARDS } from '../../../lib/ratings/prestigeRewards.js';

let n = 0;
const t = (name, fn) => { try { fn(); n += 1; } catch (e) { e.message = `${name}: ${e.message}`; throw e; } };

t('a prestige is a whole number from 0 to 99, whatever it is given', () => {
  assert.deepEqual([null, undefined, 'x', -3, 0, 2.9, '4', 150].map(prestigeOf), [0, 0, 0, 0, 0, 2, 4, 99]);
});
t('the step is never under 16 px, and two figures get a wider one', () => {
  for (const f of [20, 28, 30, 32, 40, 48, 76, 112]) {
    const { s } = stepOn(f);
    assert.ok(s >= 16 && s < f, `${f}: ${s}`);
    assert.ok(stepWidth(s, 10) > stepWidth(s, 9));
  }
});
t('most of the face is left, at every size and prestige it is drawn at', () => {
  for (const f of [28, 32, 40, 88]) for (const p of [1, 4, 10, 15, 99]) {
    const { s, out, gap } = stepOn(f), w = stepWidth(s, p) + footOf(s, p).w - out + gap;
    assert.ok(w <= f * 0.92, `${f} px at ${p}: the step takes ${w}`);
    assert.ok(s - out + gap <= f * 0.62, 'and never reaches the eyes');
  }
});
t('the step and the online dot never touch', () => {
  for (const f of [28, 32, 40, 88]) { const { s, out, gap } = stepOn(f); assert.ok(dotAt(f).y + dotOf(f) / 2 < f + out - s - gap + 1, String(f)); }
});
t('no prestige, no mark: nothing is cut out of the face', () => {
  assert.equal(faceMask(40, 0, false), null);
  assert.match(faceMask(40, 1, false), /^url\("data:image\/svg/);
  assert.ok(faceMask(40, SECOND_STEP_AT, false).length > faceMask(40, SECOND_STEP_AT - 1, false).length, 'the second step is cut round too');
});
t('a finish is kept as the next is earned', () => {
  assert.deepEqual([0, 1, 3, 4, 7, 10, 15, 40].map(p => stepFinish(p).split(' ').filter(Boolean).length), [0, 0, 0, 1, 2, 3, 4, 4]);
  assert.equal(stepFinish(null), '');
});
t('the climb’s ladder pays at the same prestiges as the console’s, and never a ring', () => {
  assert.deepEqual(CLIMB_REWARDS.map(r => [r.at, r.id]), REWARDS.map(r => [r.at, r.id]));
  for (const r of CLIMB_REWARDS) {
    assert.ok(r.name && r.desc && ['step', 'look', 'card'].includes(r.kind), r.id);
    assert.doesNotMatch(`${r.name} ${r.desc}`, /ring|badge|halo|accent across|OVR|Pro\b/i, r.id);
  }
  assert.equal(nextClimbReward(3).name, 'Second step');
  assert.equal(nextClimbReward(20), null);
});
t('the console’s ladder still says ring, badge and halo', () => {
  assert.deepEqual(REWARDS.filter(r => r.kind === 'frame' || r.kind === 'badge').map(r => r.name), ['Double ring', 'Solid badge', 'Segmented ring', 'Halo']);
});

console.log(`step: ${n} checks passed`);
