/**
 * The habit runner's body: one skeleton, posed by angles, for every move.
 *
 * Units are "figure units" (he is about 32 tall). x is forward of the
 * hip's own place in the lane, y is up from the ground.
 *
 * A pose is angles, never points, so two poses can be mixed and the limbs
 * keep their length:
 *   x, y      the hip
 *   lean      torso from vertical, forward positive
 *   nod       head on top of the torso's line
 *   twist     -1..1, shoulders against hips (depth in a side view)
 *   legs[i]   { thigh, knee, foot }   thigh from straight down, forward
 *             positive; knee is flexion; foot is toe-down from level
 *   arms[i]   { upper, elbow }        same sense; elbow is flexion
 * Index 0 is the near side, 1 the far side (drawn first, and softer).
 */

export const BODY = { thigh: 8.2, shin: 7.8, foot: 3.1, torso: 8.2, neck: 1.7, head: 3.3, upper: 5.6, fore: 5.3 };
const { thigh: L1, shin: L2, foot: LF, torso: LT, upper: A1, fore: A2 } = BODY;
const TAU = Math.PI * 2;
const lerp = (a, b, u) => a + (b - a) * u;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const clamp01 = v => clamp(v, 0, 1);
const smooth = t => { const u = clamp01(t); return u * u * (3 - 2 * u); };
const bell = (t, a, b, c, d) => smooth((t - a) / (b - a)) * (1 - smooth((t - c) / (d - c)));

/** Value of a keyed curve at t: monotone cubic, so it never overshoots a key. */
export function key(t, ks) {
  const n = ks.length;
  if (t <= ks[0][0]) return ks[0][1];
  if (t >= ks[n - 1][0]) return ks[n - 1][1];
  let i = 0;
  while (t > ks[i + 1][0]) i++;
  const slope = j => (ks[j + 1][1] - ks[j][1]) / (ks[j + 1][0] - ks[j][0]);
  const tan = j => {
    if (j === 0 || j === n - 1) return 0;
    const a = slope(j - 1), b = slope(j);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const h = ks[i + 1][0] - ks[i][0], s = (t - ks[i][0]) / h;
  const m0 = tan(i) * h, m1 = tan(i + 1) * h;
  const s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * ks[i][1] + (s3 - 2 * s2 + s) * m0 + (3 * s2 - 2 * s3) * ks[i + 1][1] + (s3 - s2) * m1;
}

/* ── Solvers: put an ankle or a hand somewhere ─────────────────────── */
function legTo(pose, i, ax, ay, foot) {
  const dx = ax - pose.x, dy = pose.y - ay;
  const d = clamp(Math.hypot(dx, dy), 1, L1 + L2 - 0.02);
  const hipA = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
  const kneeA = Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1));
  pose.legs[i] = { thigh: Math.atan2(dx, dy) + hipA, knee: Math.PI - kneeA, foot };
}
const shoulderOf = pose => ({ x: pose.x + Math.sin(pose.lean) * LT, y: pose.y + Math.cos(pose.lean) * LT });
function handTo(pose, i, hx, hy) {
  const s = shoulderOf(pose);
  const dx = hx - s.x, dy = s.y - hy;
  const d = clamp(Math.hypot(dx, dy), 1, A1 + A2 - 0.02);
  const sA = Math.acos(clamp((A1 * A1 + d * d - A2 * A2) / (2 * A1 * d), -1, 1));
  const eA = Math.acos(clamp((A1 * A1 + A2 * A2 - d * d) / (2 * A1 * A2), -1, 1));
  pose.arms[i] = { upper: Math.atan2(dx, dy) - sA, elbow: Math.PI - eA };
}
const blank = () => ({ x: 0, y: 15, lean: 0, nod: 0, twist: 0, legs: [null, null], arms: [null, null] });

/* ── The gait ──────────────────────────────────────────────────────────
   A foot is PLANTED for part of each stride and is carried back at exactly
   the ground's speed, so it never skates; the rest of the stride swings it
   through. The leg is then solved to reach it. The numbers below were
   tuned by a hill climb against walking and running joint angles, then by
   blind panels (2026-12-23). Change one and run runnerFigure.test.mjs. */
const WALK = { duty: 0.57, fwd: 0.386, strike: 0.289, flat: 0.349, heel: 0.688, push: 0.82, pushE: 2.566, toe: -0.191, kick: 0.1, retract: 0.399, lift: 1.297, la: 1.103, lb: 3.4, h: 15.375, bob: -0.472, bobLag: -0.034, float: 0 };
const RUN = { duty: 0.278, fwd: 0.301, strike: 0.28, flat: 0.219, heel: 0.404, push: 1.3, pushE: 1.654, toe: 0.075, kick: 1.444, retract: 0.88, lift: 6.854, la: 0.845, lb: 1.29, h: 15.579, bob: 1.15, bobLag: -0.05, float: 0.5 };
// Leaving the ground comes early: a jog already has air in it, a brisk walk never does.
const SINK = 1.15;                          // between the two the stride outgrows the leg: sit into it
const AIR = new Set(['duty', 'bob', 'bobLag', 'float', 'h']);
const gaitAt = g => { const o = {}, u = smooth((g - 0.2) / 0.55); for (const k in WALK) o[k] = lerp(WALK[k], RUN[k], AIR.has(k) ? u : g); o.h -= SINK * 4 * g * (1 - g); return o; };
/** Ground covered in one stride (two steps) when the caller doesn't say. */
export const strideFor = g => 25.6 + 27.7 * g;

/** Where a foot is, f through its stride (0 = it lands). */
function footAt(f, S, P) {
  const b = P.duty, xs = P.fwd * b * S;
  if (f < b) {
    const u = f / b;
    const a = u < P.flat ? -P.strike * (1 - smooth(u / P.flat)) : u < P.heel ? 0 : P.push * Math.pow((u - P.heel) / (1 - P.heel), P.pushE);
    if (a <= 0) return { x: xs - S * f, y: 0, a, planted: true };
    return { x: xs + LF - S * f - LF * Math.cos(a), y: LF * Math.sin(a), a, planted: true };
  }
  const D = 1 - b, s = (f - b) / D, s2 = s * s, s3 = s2 * s;
  const x0 = xs + LF - S * b - LF * Math.cos(P.push), y0 = LF * Math.sin(P.push);
  const pk = P.la / (P.la + P.lb), top = Math.pow(pk, P.la) * Math.pow(1 - pk, P.lb);
  return {
    x: (2 * s3 - 3 * s2 + 1) * x0 - (s3 - 2 * s2 + s) * D * S * P.kick + (3 * s2 - 2 * s3) * xs - (s3 - s2) * D * S * P.retract,
    y: y0 * Math.pow(1 - s, 3) * (1 + 1.8 * s) + P.lift * Math.pow(s, P.la) * Math.pow(1 - s, P.lb) / top + P.float * 6.75 * s2 * (1 - s),
    a: s < 0.45 ? lerp(P.push, P.toe, smooth(s / 0.45)) : lerp(P.toe, -P.strike, smooth((s - 0.45) / 0.55)),
    planted: false,
  };
}
const wrap = f => f - Math.floor(f);

/** Walking to running. p is the stride phase in radians (2π = two steps). */
export function gaitPose(p, g, S = strideFor(g), sink = 0, low = 0) {
  const P = gaitAt(g);
  if (low) { P.duty = lerp(P.duty, 0.47, low); P.bob *= 1 - low; P.float *= 1 - low; P.lift *= 1 - low * 0.35; P.fwd = lerp(P.fwd, 0.5, low); }
  const f = wrap(p / TAU), pose = blank();
  pose.y = P.h - P.bob * Math.cos(2 * TAU * (f - P.duty / 2 - P.bobLag)) - sink;
  const beat = Math.cos(2 * TAU * (f - P.duty * 0.6));
  pose.lean = lerp(0.05, 0.34, g) + lerp(0.015, 0.03, g) * beat + sink * 0.05;
  pose.nod = -pose.lean * 0.55 - lerp(0.0, 0.03, g) * beat;            // eyes stay level
  for (const i of [0, 1]) {
    const q = footAt(wrap(f + i * 0.5), S, P);
    legTo(pose, i, q.x, q.y, q.a);
  }
  // Each arm answers the OTHER leg's thigh, so the widest arms and the widest
  // legs come together at push-off. The thigh leads the foot strike by more the
  // faster he goes; the hand drags a touch behind the elbow.
  const lead = lerp(0.04, 0.17, g);
  pose.twist = Math.cos(TAU * (f + lead)) * lerp(0.6, 1, g);
  for (const i of [0, 1]) {
    const w = TAU * (f + i * 0.5 + lead);
    const s = -Math.cos(w), late = -Math.cos(w - 0.35);
    pose.arms[i] = { upper: lerp(-0.01, -0.20, g) + lerp(0.50, 0.88, g) * s, elbow: lerp(0.36, 1.72, g) + lerp(0.18, 0.24, g) * late + lerp(0.04, 0.46, g) * Math.sin(w) };
  }
  return pose;
}
/** Which feet are on the ground at this phase, and where. */
export function contacts(p, g, S = strideFor(g)) {
  const P = gaitAt(g), f = wrap(p / TAU);
  return [0, 1].map(i => { const q = footAt(wrap(f + i * 0.5), S, P); return { planted: q.planted, x: q.x, y: q.y, a: q.a }; });
}

/* ── Moves ─────────────────────────────────────────────────────────────
   Each move is a table of keys [t, value], t from 0 to 1. `pace` is how
   fast the ground goes by (1 = his running pace), so a wall can hold him
   up; `ground` adds that up, which is what lets a planted foot stay put
   and a hand hold a wall while it passes. Leg and arm 0 lead; the caller
   mirrors the pose when the far side is the nearer one to lead with. */
const PACE = {
  jump: [[0, 1], [1, 1]],
  vault: [[0, 1], [0.28, 0.44], [0.52, 0.44], [0.80, 1.12], [1, 1]],
  climb: [[0, 1], [0.09, 1], [0.24, 0.06], [0.54, 0.06], [0.75, 1.2], [1, 1]],
};
export const paceOf = (mode, t) => (PACE[mode] ? key(clamp01(t), PACE[mode]) : 1);
const GROUND = {};
for (const m in PACE) { GROUND[m] = [0]; for (let i = 1; i <= 100; i++) GROUND[m][i] = GROUND[m][i - 1] + paceOf(m, (i - 0.5) / 100) / 100; }
export function groundOf(mode, t) {
  const g = GROUND[mode]; if (!g) return clamp01(t);
  const x = clamp01(t) * 100, i = Math.min(99, Math.floor(x));
  return lerp(g[i], g[i + 1], x - i);
}

/* legs: th thigh, kn knee, ft foot. arms: up upper, el elbow. push / land:
   the foot that leaves and the foot that lands, [leg, from, to, x]. */
export const MOVES = {
  jump: {
    y: [[0, 14.4], [0.13, 14.75], [0.27, 16.62], [0.5, 22.05], [0.76, 14.48], [0.87, 12.71], [1, 14.4]],
    lean: [[0, 0.26], [0.13, 0.46], [0.28, 0.34], [0.5, 0.24], [0.76, 0.22], [0.88, 0.46], [1, 0.28]],
    nod: [[0, -0.14], [0.13, -0.3], [0.5, -0.12], [0.88, -0.3], [1, -0.14]],
    twist: [[0, 0.6], [0.3, -1], [0.7, -0.6], [1, 0.5]],
    l0: { th: [[0, -0.2], [0.14, 0.45], [0.3, 1.3], [0.5, 1.49], [0.76, 0.65]], kn: [[0, 1.5], [0.14, 1.86], [0.32, 1.62], [0.5, 0.3], [0.76, 0.26]], ft: [[0, 0.8], [0.4, 0.2], [0.76, -0.15]] },
    l1: { th: [[0.24, -0.23], [0.42, -0.84], [0.62, -0.55], [0.84, 0.35], [1, 0.95]], kn: [[0.24, 0.29], [0.44, 0.49], [0.66, 1.75], [0.86, 1.95], [1, 1.5]], ft: [[0.24, 1.2], [0.5, 1.15], [1, 0.4]] },
    a0: { up: [[0, 0.3], [0.13, -1.15], [0.34, -0.85], [0.55, -1.25], [0.8, -0.5], [1, -0.7]], el: [[0, 1.4], [0.13, 0.7], [0.4, 0.9], [0.6, 0.8], [1, 1.5]] },
    a1: { up: [[0, -0.6], [0.13, 0.35], [0.34, 1.35], [0.55, 1.25], [0.8, 0.45], [1, 0.45]], el: [[0, 1.4], [0.13, 1.2], [0.34, 1.0], [0.55, 0.7], [0.8, 1.3], [1, 1.75]] },
    push: [1, 0, 0.26, 4.4], land: [0, 0.76, 1, 6.4],
  },
  vault: {
    y: [[0, 14.4], [0.1, 14.95], [0.24, 19.35], [0.38, 21.17], [0.5, 21.61], [0.62, 20.49], [0.84, 14.39], [0.91, 12.62], [1, 14.4]],
    lean: [[0, 0.3], [0.12, 0.65], [0.3, 1], [0.46, 1.13], [0.58, 1.07], [0.74, 0.22], [0.9, 0.48], [1, 0.32]],
    nod: [[0, -0.14], [0.34, -0.55], [0.52, -0.55], [0.75, -0.05], [0.9, -0.3], [1, -0.14]],
    twist: [[0, 0.4], [0.35, -1], [0.7, -0.8], [1, 0.4]],
    l0: { th: [[0, -0.02], [0.12, 0.17], [0.24, 1.57], [0.4, 2.07], [0.56, 1.72], [0.7, 1.24], [0.84, 0.55]], kn: [[0, 1.4], [0.12, 2.12], [0.24, 2.55], [0.4, 1.08], [0.56, 0.33], [0.7, 0.25], [0.84, 0.28]], ft: [[0, 0.6], [0.5, 0.1], [0.84, -0.1]] },
    l1: { th: [[0.2, -0.38], [0.34, -0.82], [0.44, -0.33], [0.55, 1.31], [0.68, 1.84], [0.84, 0.95], [1, 0.95]], kn: [[0.2, 0.1], [0.34, 0.53], [0.44, 1.83], [0.55, 2.55], [0.68, 2.37], [0.86, 1.9], [1, 1.46]], ft: [[0.2, 1.1], [0.5, 1.0], [1, 0.35]] },
    a0: { up: [[0, 0.4], [0.18, 1.0], [0.52, -0.5], [0.66, -1.3], [0.84, -0.8], [1, -0.7]], el: [[0, 1.6], [0.2, 0.7], [0.5, 0.6], [1, 1.5]] },
    a1: { up: [[0, -0.6], [0.2, -1.4], [0.45, -1.9], [0.72, -0.9], [0.86, 0.9], [1, 0.45]], el: [[0, 1.4], [0.3, 0.7], [0.6, 0.6], [1, 1.75]] },
    push: [1, 0, 0.20, 3.6], land: [0, 0.84, 1, 5.8],
    grip: [[0, 0, 0.12, 0.22, 0.54, 0.64]],            // arm, off-centre, on from-to, off from-to
  },
  climb: {
    y: [[0, 14.4], [0.113, 15.05], [0.24, 19.18], [0.304, 21.05], [0.368, 26.02], [0.469, 33.46], [0.56, 37.08], [0.643, 39.3], [0.745, 42.6], [0.8, 40.2], [0.92, 14.6], [0.948, 10.6], [0.972, 10.2], [1, 13.2]],
    x: [[0, 0], [0.226, -7.75], [0.368, -4.36], [0.506, -5.43], [0.643, -2.15], [1, 0]],
    lean: [[0, 0.3], [0.113, 0.6], [0.24, 0.4], [0.359, 0.33], [0.487, 0.95], [0.579, 0.96], [0.652, 0.6], [0.744, 0.23], [0.89, 0.21], [0.945, 0.8], [0.97, 0.78], [1, 0.42]],
    nod: [[0, -0.14], [0.113, -0.55], [0.359, -0.40], [0.506, -0.65], [0.744, -0.1], [0.89, 0.1], [0.945, -0.35], [1, -0.16]],
    twist: [[0, 0.5], [0.359, 0.1], [0.725, -0.6], [1, 0.4]],
    l0: { th: [[0.414, 0.66], [0.506, 1.49], [0.597, 1.83], [0.652, 1.47], [0.744, 0.09], [0.817, 0.3], [0.908, 0.5]], kn: [[0.414, 0.92], [0.506, 2.05], [0.597, 2.13], [0.652, 1.62], [0.744, 1.62], [0.817, 1.05], [0.908, 0.41]], ft: [[0.414, -0.2], [0.588, 0], [0.762, 0.9], [0.908, 0.1]] },
    l1: { th: [[0.359, -0.05], [0.506, 0.68], [0.597, 1.33], [0.69, 1.25], [0.755, 1.4], [0.85, 0.55], [0.92, 0.02], [1, 0.59]], kn: [[0.359, 0.3], [0.506, 1.09], [0.597, 2.02], [0.69, 1.95], [0.755, 1.55], [0.85, 1], [0.92, 0.95], [1, 1.56]], ft: [[0.359, 0.8], [0.52, 0.8], [0.59, 0.0], [0.725, 0.3], [0.908, 0.7], [1, 0.4]] },
    a0: { up: [[0, 0.3], [0.09, -0.9], [0.165, 2.35], [0.615, 0.7], [0.725, -0.9], [0.853, -1.7], [0.945, -1.0], [1, -0.7]], el: [[0, 1.5], [0.09, 0.7], [0.165, 0.2], [0.615, 0.5], [0.853, 0.75], [1, 1.4]] },
    a1: { up: [[0, -0.6], [0.09, -1.0], [0.17, 2.15], [0.615, 0.5], [0.725, 1.0], [0.853, 1.7], [0.945, 0.8], [1, 0.45]], el: [[0, 1.4], [0.09, 0.7], [0.17, 0.25], [0.615, 0.5], [0.853, 0.6], [1, 1.7]] },
    push: [1, 0, 0.226, 3.0], land: [0, 0.92, 1, 3.4],
    grip: [[0, -3, 0.165, 0.225, 0.579, 0.652], [1, -1, 0.175, 0.24, 0.56, 0.634]],
    // feet on the face while he climbs it: leg, on and off, height up the face, foot
    steps: [
      { leg: 0, on: [0.113, 0.24], off: [0.396, 0.46], h: [[0, 5.61], [0.24, 3.83], [0.423, 8.53]], ft: [[0, -0.9], [0.451, -0.5]] },
      { leg: 1, on: [0.313, 0.387], off: [0.478, 0.542], h: [[0, 7.37], [0.387, 8.28], [0.524, 16.62]], ft: [[0, -0.8], [0.542, -0.4]] },
    ],
    top: [[0, 0.56, 0.755, -1.2], [1, 0.634, 0.698, 1.6]],
  },
};

function limbOf(t, L) { return { thigh: key(t, L.th), knee: key(t, L.kn), foot: key(t, L.ft) }; }
function armOf(t, A) { return { upper: key(t, A.up), elbow: key(t, A.el) }; }
const EASE = 0.05;                          // a planted foot is let go over this much of the move
function moveBy(mode, t, run, ob) {
  const M = MOVES[mode], pose = blank(), at = groundOf(mode, t);
  for (const k of ['y', 'x', 'lean', 'nod', 'twist']) if (M[k]) pose[k] = key(t, M[k]);
  pose.legs = [limbOf(t, M.l0), limbOf(t, M.l1)];
  pose.arms = [armOf(t, M.a0), armOf(t, M.a1)];
  const put = (i, x, y, foot, u) => {
    if (u <= 0) return;
    const free = pose.legs[i]; legTo(pose, i, x, y, foot);
    if (u < 1) pose.legs[i] = mixLimb(free, pose.legs[i], u);
  };
  if (M.steps && ob) for (const s of M.steps) {
    const face = ob.rel - ob.w / 2 - 0.9, y = key(t, s.h);
    put(s.leg, face - 1.6, y, key(t, s.ft), bell(t, s.on[0], s.on[1], s.off[0], s.off[1]));
  }
  if (M.top && ob) for (const [i, a, b, dx] of M.top) put(i, ob.rel + dx - 1.4, ob.h, 0, bell(t, a - 0.05, a + 0.01, b, b + 0.05));
  if (M.push && t < M.push[2] + EASE) {      // heel comes up, then the toe goes
    const [i, , b, x] = M.push, a = 1.15 * smooth((t - b * 0.3) / (b * 0.7));
    put(i, x + LF - run * at - LF * Math.cos(a), LF * Math.sin(a), a, 1 - smooth((t - b) / EASE));
  }
  if (M.land && t > M.land[1] - EASE) {
    const [i, a, , x] = M.land, gone = run * (at - groundOf(mode, a)), lift = Math.max(0, a - t) * 40;
    put(i, x - gone, lift, -0.15 * (1 - smooth((t - a) / 0.06)), smooth((t - a + EASE) / EASE));
  }
  if (M.grip && ob) {
    const hold = blank(); hold.x = pose.x; hold.y = pose.y; hold.lean = pose.lean;
    for (const [i, dx, a, b, c, d] of M.grip) { handTo(hold, i, ob.rel + dx, ob.h + 0.6); pose.arms[i] = mixLimb(pose.arms[i], hold.arms[i], bell(t, a, b, c, d)); }
  }
  return pose;
}

const leg = (t, th, kn, ft) => ({ thigh: key(t, th), knee: key(t, kn), foot: key(t, ft) });
const arm = (t, up, el) => ({ upper: key(t, up), elbow: key(t, el) });

function duck(t, p, g, S) {                 // under the line, still running: hips first, head after, fists in
  const k = bell(t, 0, 0.26, 0.76, 1), late = bell(t, 0.04, 0.29, 0.80, 1);
  const pose = gaitPose(p, g, S, 5.0 * k, k);
  pose.lean = lerp(pose.lean, 1.08, late);
  pose.nod = lerp(pose.nod, -0.30, late);
  pose.arms[0] = mixLimb(pose.arms[0], { upper: 0.62 + 0.25 * Math.sin(p), elbow: 1.85 }, k);
  pose.arms[1] = mixLimb(pose.arms[1], { upper: 0.52 - 0.25 * Math.sin(p), elbow: 1.95 }, k);
  return pose;
}

function trip(t) {                          // a slip: arms fly, he goes down on a knee, gets up
  const pose = blank();
  pose.y = key(t, [[0, 14.6], [0.14, 15.4], [0.38, 9.6], [0.48, 8.4], [0.62, 8.8], [1, 14.9]]);
  pose.x = key(t, [[0, 0], [0.4, 2.4], [1, 0]]);
  pose.lean = key(t, [[0, 0.25], [0.16, 0.72], [0.40, 1.12], [0.50, 1.18], [0.66, 0.85], [1, 0.08]]);
  pose.nod = key(t, [[0, -0.1], [0.16, -0.7], [0.42, -0.1], [0.55, 0.35], [0.75, 0.2], [1, 0]]);
  pose.twist = key(t, [[0, 0], [0.18, -1], [0.5, 0], [1, 0.2]]);
  pose.legs[0] = leg(t, [[0, 0.6], [0.16, 1.1], [0.42, 1.4], [0.62, 1.35], [1, 0.3]], [[0, 0.8], [0.16, 0.5], [0.42, 1.6], [0.62, 1.55], [1, 0.25]], [[0, 0], [1, 0]]);
  pose.legs[1] = leg(t, [[0, -0.5], [0.16, -1.05], [0.42, -0.3], [0.62, -0.2], [1, -0.25]], [[0, 0.5], [0.16, 0.9], [0.42, 1.2], [0.62, 1.25], [1, 0.15]], [[0, 0.8], [0.42, 1.35], [0.62, 1.35], [1, 0.4]]);
  const down = smooth((t - 0.20) / 0.14);
  const free = pose.legs[0]; legTo(pose, 0, key(t, [[0, 6], [0.34, 7.4], [0.62, 7], [1, 2.6]]), 0, 0); pose.legs[0] = mixLimb(free, pose.legs[0], down);
  pose.arms[0] = arm(t, [[0, 0.4], [0.16, 2.0], [0.42, 0.55], [0.62, 0.40], [1, 0.1]], [[0, 0.8], [0.16, 0.25], [0.42, 0.10], [0.62, 0.15], [1, 0.4]]);
  pose.arms[1] = arm(t, [[0, -0.5], [0.16, -2.0], [0.30, -1.2], [0.44, 0.30], [0.62, 0.15], [1, -0.1]], [[0, 0.6], [0.16, 0.2], [0.44, 0.08], [0.62, 0.15], [1, 0.35]]);
  return pose;
}

function cheer(p) {                         // the course is done: a dip, a leap in an X, a bounce, and again
  const f = wrap(p / (TAU * 0.74)), pose = blank();
  pose.y = key(f, [[0, 13.6], [0.10, 11.6], [0.21, 16.4], [0.40, 25.4], [0.59, 16.2], [0.68, 12.0], [0.80, 15.3], [0.90, 14.9], [1, 13.6]]);
  pose.lean = key(f, [[0, 0.20], [0.10, 0.50], [0.24, 0.05], [0.40, -0.10], [0.59, 0.02], [0.68, 0.34], [0.82, -0.02], [1, 0.20]]);
  pose.nod = key(f, [[0, -0.22], [0.10, -0.35], [0.40, -0.12], [0.68, -0.28], [0.82, -0.12], [1, -0.22]]);
  pose.twist = key(f, [[0, 0.3], [0.40, 0.6], [1, 0.3]]);
  const air = bell(f, 0.19, 0.31, 0.49, 0.61);
  for (const i of [0, 1]) {
    const s = i ? -1 : 1, x = i ? -3.4 : 2.8;
    legTo(pose, i, x, 0, 0);
    if (f > 0.19 && f < 0.61) legTo(pose, i, x, Math.max(0, pose.y - 15.4), 0.9 * bell(f, 0.19, 0.26, 0.54, 0.61));
    pose.legs[i] = mixLimb(pose.legs[i], { thigh: s * 0.62 + 0.12, knee: i ? 0.75 : 0.35, foot: i ? 1.0 : 0.35 }, air);
    pose.arms[i] = {
      upper: key(f, i ? [[0, -1.7], [0.10, -1.25], [0.25, -2.30], [0.45, -2.45], [0.68, -2.05], [0.82, -2.45], [1, -1.7]]
                      : [[0, 0.7], [0.10, -0.85], [0.25, 2.05], [0.45, 2.45], [0.68, 2.05], [0.82, 2.45], [1, 0.7]]),
      elbow: key(f, [[0, 0.4], [0.10, 0.5], [0.30, 0.1], [0.68, 0.4], [0.82, 0.1], [1, 0.4]]),
    };
  }
  return pose;
}

/* ── Mixing ────────────────────────────────────────────────────────── */
function mixLimb(a, b, u) { const o = {}; for (const k in a) o[k] = lerp(a[k], b[k], u); return o; }
const FIELDS = ['x', 'y', 'lean', 'nod', 'twist'];
/** A pose as a flat list, for differences between poses. */
export const flat = P => [...FIELDS.map(k => P[k]), ...P.legs.flatMap(l => [l.thigh, l.knee, l.foot]), ...P.arms.flatMap(a => [a.upper, a.elbow])];
export function unflat(v) {
  const P = {}; FIELDS.forEach((k, i) => { P[k] = v[i]; });
  P.legs = [0, 1].map(i => ({ thigh: v[5 + i * 3], knee: Math.max(0, v[6 + i * 3]), foot: v[7 + i * 3] }));
  P.arms = [0, 1].map(i => ({ upper: v[11 + i * 2], elbow: Math.max(0, v[12 + i * 2]) }));
  return P;
}
export const mirror = P => ({ ...P, twist: -P.twist, legs: [P.legs[1], P.legs[0]], arms: [P.arms[1], P.arms[0]] });

/** The pose for a move. `far` = the far-side leg leads. */
export function poseFor({ mode, p = 0, t = 0, gait = 1, stride, land = 0, ob = null, run = 48, far = false }) {
  const u = clamp01(t);
  let P;
  if (MOVES[mode]) P = moveBy(mode, u, run, ob);
  else if (mode === 'duck') return duck(u, p, gait, stride);
  else if (mode === 'stumble') P = trip(u);
  else if (mode === 'celebrate') return cheer(p);
  else return gaitPose(mode === 'idle' ? lerp(0.35, 0.05, gait) : p, gait, stride, land * 2.2);
  if (!far) return P;
  const Q = mirror(P);
  if (mode === 'vault') Q.arms = P.arms;   // the near hand always takes the wall
  return Q;
}

/** The stride phase whose pose is nearest to this one: where to pick the run back up. */
export function phaseNear(P, gait, stride) {
  const a = flat(P); let best = 0, bd = Infinity;
  for (let i = 0; i < 48; i++) {
    const b = flat(gaitPose((i / 48) * TAU, gait, stride));
    let d = 0;
    for (let k = 5; k < 11; k++) d += (a[k] - b[k]) ** 2;
    for (let k = 11; k < 15; k++) d += 0.3 * (a[k] - b[k]) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return (best / 48) * TAU;
}

/* ── Drawing ───────────────────────────────────────────────────────── */
export function joints(P) {
  const sL = Math.sin(P.lean), cL = Math.cos(P.lean), tw = P.twist;
  const neck = { x: P.x + sL * LT, y: P.y + cL * LT };
  const hA = P.lean + P.nod, r = BODY.neck + BODY.head;
  const head = { x: neck.x + Math.sin(hA) * r, y: neck.y + Math.cos(hA) * r };
  const legs = P.legs.map((l, i) => {
    const h = { x: P.x - (i ? -1 : 1) * tw * 0.55, y: P.y };
    const k = { x: h.x + Math.sin(l.thigh) * L1, y: h.y - Math.cos(l.thigh) * L1 };
    const s = l.thigh - l.knee;
    const an = { x: k.x + Math.sin(s) * L2, y: k.y - Math.cos(s) * L2 };
    return { h, k, an, toe: { x: an.x + Math.cos(l.foot) * LF, y: an.y - Math.sin(l.foot) * LF } };
  });
  const arms = P.arms.map((a, i) => {
    const s = { x: neck.x + (i ? -1 : 1) * tw * 0.9, y: neck.y - 0.5 };
    const e = { x: s.x + Math.sin(a.upper) * A1, y: s.y - Math.cos(a.upper) * A1 };
    const f = a.upper + a.elbow;
    return { s, e, hand: { x: e.x + Math.sin(f) * A2, y: e.y - Math.cos(f) * A2 } };
  });
  return { hip: { x: P.x, y: P.y }, neck, head, legs, arms };
}

const SOFT = 0.68;                            // the far side is softer, so limbs stay readable
export function drawPose(ctx, x, groundY, colour, P, { shadow = null, soft = SOFT } = {}) {
  const J = joints(P), base = ctx.globalAlpha, X = v => x + v.x, Y = v => groundY - Math.max(0, v.y) - 0.9;
  ctx.save();
  if (shadow) {
    const low = Math.min(...J.legs.map(l => Math.min(l.an.y, l.toe.y))), air = clamp01(low / 14);
    ctx.fillStyle = shadow; ctx.globalAlpha = base * 0.24 * (1 - air * 0.65);
    ctx.beginPath(); ctx.ellipse(x + P.x + Math.sin(P.lean) * 3, groundY - 0.4, 8.5 * (1 - air * 0.4), 1.5, 0, 0, TAU); ctx.fill();
  }
  ctx.strokeStyle = colour; ctx.fillStyle = colour; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const line = (w, ...pts) => { ctx.lineWidth = w; ctx.beginPath(); pts.forEach((v, i) => (i ? ctx.lineTo(X(v), Y(v)) : ctx.moveTo(X(v), Y(v)))); ctx.stroke(); };
  const limbs = i => { const l = J.legs[i]; line(2.3, l.h, l.k, l.an, l.toe); const a = J.arms[i]; line(1.8, a.s, a.e, a.hand); };
  ctx.globalAlpha = base * soft; limbs(1);
  ctx.globalAlpha = base;
  line(2.7, J.neck, J.hip);
  line(2.1, J.head, J.neck);
  ctx.beginPath(); ctx.arc(X(J.head), groundY - J.head.y - 0.9, BODY.head, 0, TAU); ctx.fill();
  limbs(0);
  ctx.restore();
}

/** One call for a figure that needs no memory: the ghost and the small runners. */
export function drawRunner(ctx, x, groundY, colour, pose) {
  drawPose(ctx, x, groundY, colour, poseFor(pose), { shadow: pose.shadow, soft: pose.soft });
}
