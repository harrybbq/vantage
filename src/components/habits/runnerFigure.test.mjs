/* The runner's body, checked by number: what the eye forgives at 32 px and
   notices on the hundredth look. Run: node src/components/habits/runnerFigure.test.mjs */
import assert from 'node:assert/strict';
import { gaitPose, contacts, joints, poseFor, groundOf, paceOf, flat, unflat, mirror, phaseNear } from './runnerFigure.js';

const TAU = Math.PI * 2;
// The stages and obstacles as HabitRunner has them (a .jsx file, so not importable here).
const STAGES = [[0, 22, 5.4, 0], [1, 34, 6.4, 0.3], [4, 55, 7.8, 0.65], [7, 78, 9.2, 1]];
const KINDS = { jump: { w: 10, h: 7, dur: 0.62, lead: 0.34 }, vault: { w: 11, h: 13, dur: 0.80, lead: 0.28 }, climb: { w: 9, h: 29, dur: 1.50, lead: 0.36 } };
const SMALLEST_LANE = 64;
const paceAt = d => {
  let i = 0; STAGES.forEach((s, k) => { if (d >= s[0]) i = k; });
  const a = STAGES[i], b = STAGES[i + 1] || a, u = a === b ? 0 : (d - a[0]) / (b[0] - a[0]);
  const [v, w, g] = [1, 2, 3].map(k => a[k] + (b[k] - a[k]) * u);
  return { S: (v * TAU) / w, g };
};
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok', name); };

ok('a planted foot stays where it was put, at every pace', () => {
  for (const d of [0, 0.5, 1, 2, 3, 4, 5.5, 7]) {
    const { S, g } = paceAt(d), step = 1 / 240;
    for (let i = 0; i < 240; i++) {
      const a = contacts(i * step * TAU, g, S), b = contacts((i + 1) * step * TAU, g, S);
      for (const k of [0, 1]) if (a[k].planted && b[k].planted) {
        // the ball of the foot is what holds once the heel is up
        const ball = q => (q.a > 0 ? q.x + 3.1 * Math.cos(q.a) : q.x + 3.1);
        assert.ok(Math.abs(ball(b[k]) - ball(a[k]) + S * step) < 0.02, `day ${d}: foot slid`);
      }
    }
  }
});

ok('the leg always reaches the foot, and no foot goes under the ground', () => {
  for (const d of [0, 0.5, 1, 1.5, 2, 3, 4, 5.5, 7]) {
    const { S, g } = paceAt(d);
    for (let i = 0; i < 120; i++) {
      const p = (i / 120) * TAU, P = gaitPose(p, g, S), J = joints(P), c = contacts(p, g, S);
      J.legs.forEach((l, k) => {
        const hip = l.h.x - P.x;
        assert.ok(Math.hypot(l.an.x - hip - c[k].x, l.an.y - c[k].y) < 0.1, `day ${d}: leg short of its foot`);
        assert.ok(Math.min(l.an.y, l.toe.y) > -0.1, `day ${d}: foot under the ground`);
      });
    }
  }
});

ok('a walk always has a foot down; a run leaves the ground', () => {
  const air = d => { const { S, g } = paceAt(d); let k = 0; for (let i = 0; i < 200; i++) if (!contacts((i / 200) * TAU, g, S).some(c => c.planted)) k++; return k / 200; };
  assert.equal(air(0), 0); assert.equal(air(1), 0);
  assert.ok(air(4) > 0.2); assert.ok(air(7) > 0.3);
});

ok('arms and legs are widest together', () => {
  const { S, g } = paceAt(7); let legs = [-1, 0], arms = [-1, 0];
  for (let i = 0; i < 120; i++) {
    const P = gaitPose((i / 120) * TAU, g, S), a = Math.abs(P.legs[0].thigh - P.legs[1].thigh), b = Math.abs(P.arms[0].upper - P.arms[1].upper);
    if (a > legs[0]) legs = [a, i % 60]; if (b > arms[0]) arms = [b, i % 60];
  }
  const gap = Math.abs(legs[1] - arms[1]); assert.ok(Math.min(gap, 60 - gap) <= 9, `apart by ${gap} of 60`);
});

for (const mode of ['jump', 'vault', 'climb']) ok(`${mode}: clears it, holds it, and fits the lane`, () => {
  const k = KINDS[mode], run = 78 * k.dur; let prev = null;
  for (let i = 0; i <= 120; i++) {
    const t = i / 120, rel = k.lead * 78 - run * groundOf(mode, t), J = joints(poseFor({ mode, t, run, ob: { rel, h: k.h, w: k.w } }));
    for (const l of J.legs) for (const q of [l.k, l.an, l.toe]) {
      const half = k.w / 2, inX = Math.min(q.x - (rel - half), rel + half - q.x);
      const top = mode === 'jump' ? k.h * clamp01(inX / half) : k.h;
      assert.ok(!(inX > 1.1 && top - q.y > 1.1), `t ${t.toFixed(2)}: a leg is inside it`);
    }
    if (mode === 'vault' && t > 0.24 && t < 0.50) {   // the near hand is ON the wall, not near it
      const h = J.arms[0].hand;
      assert.ok(Math.abs(h.x - rel) < k.w / 2 && h.y > k.h - 0.2 && h.y < k.h + 1.6, `t ${t.toFixed(2)}: hand off the wall`);
    }
    if (mode === 'climb' && t > 0.25 && t < 0.55) assert.ok(J.arms.every(a => Math.abs(a.hand.x - rel) < k.w / 2 + 1 && Math.abs(a.hand.y - k.h) < 1.8), `t ${t.toFixed(2)}: hands off the wall`);
    assert.ok(J.head.y + 3.3 + 1 < SMALLEST_LANE, `t ${t.toFixed(2)}: head out of the lane at ${J.head.y.toFixed(1)}`);
    const pts = [J.hip, J.head, ...J.legs.flatMap(l => [l.k, l.an])];
    if (prev) pts.forEach((q, j) => assert.ok(Math.hypot(q.x - prev[j].x, q.y - prev[j].y) < 3.2, `t ${t.toFixed(2)}: a joint jumps`));
    prev = pts;
  }
});
function clamp01(v) { return Math.max(0, Math.min(1, v)); }

ok('a move begins and ends at running pace, so the ground never jerks', () => {
  for (const m of ['jump', 'vault', 'climb']) { assert.equal(paceOf(m, 0), 1); assert.equal(paceOf(m, 1), 1); }
  assert.equal(paceOf('run', 0.5), 1);
});

ok('poses survive the round trip that blending makes', () => {
  const P = gaitPose(1.1, 1); assert.deepEqual(flat(unflat(flat(P))), flat(P)); assert.deepEqual(flat(mirror(mirror(P))), flat(P));
  assert.ok(Math.abs(phaseNear(gaitPose(2, 1, 53), 1, 53) - 2) < 0.15);
});
console.log(`${n} runner checks passed`);
