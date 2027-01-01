import { useEffect, useRef } from 'react';
import { drawPose, drawRunner, poseFor, phaseNear, flat, unflat, mirror, paceOf } from './runnerFigure';

export { drawRunner };

/**
 * HabitRunner — the runner lane above a habit's horizontal progress bar
 * (desktop Habits page only).
 *
 * A stick figure travels the streak as a course: walk → brisk walk →
 * jog → run, then obstacles escalate (rocks → low walls → high walls +
 * clotheslines) while the pace holds. The course IS the progress
 * indicator.
 *
 * Motion model:
 *   - Stage params (speed/cadence/stride/gait) interpolate CONTINUOUSLY
 *     with days-clean; within obstacle stages the same fraction
 *     densifies the course ("day 4/7" multiplier).
 *   - The BODY lives in runnerFigure.js: one skeleton posed by angles, a
 *     gait whose planted foot is carried back at the ground's speed (so
 *     he never skates), and a table of keys for each move. This file owns
 *     the lane: the course, the timing, the scenery.
 *   - Obstacle moves are ANCHORED: the acting obstacle's live position
 *     feeds the pose each frame, so hands and feet hold on to the wall
 *     while it passes.
 *   - A change of move never jumps: `settle` keeps the difference between
 *     where he was and where the new move begins, and lets it die away.
 *   - Endless habits that have cleared every milestone don't stop to
 *     celebrate — the figure keeps running in gold with a spark trail.
 *
 * Around the runner (2026-09):
 *   - GHOST: a faint runner at the spot the best previous run reached,
 *     labelled BEST. Once the current run passes it, a gold PB flag
 *     stays at the old mark instead.
 *   - FLAGS: each planned day logged on a Cut-down habit plants an amber
 *     flag ahead that he runs past without breaking stride — only going
 *     over the budget trips him (that is still `stumbleKey`).
 *   - SCENERY: the world behind him grows with the run — grass from day
 *     1, hills at a week, trees at a month, a sun at 90 days, flowers at
 *     180, a gold horizon at a year — at three depths so the lane reads
 *     as travel. It only ever draws behind the figure and fades in, and
 *     with reduced motion it is a still picture like everything else.
 *
 * Rendering: one shared rAF drives every lane; a lane stops when
 * offscreen or the tab is hidden. prefers-reduced-motion freezes a
 * static stance with no obstacles/particles — the bar underneath always
 * carries the value, so nothing is conveyed by motion alone.
 */

// ── Stage ladder ────────────────────────────────────────────────────
// `cadence` is rad/s of stride phase; one cycle = 2 steps, so
// steps/sec = cadence / π. Walk ≈ 1.7/s, run ≈ 2.9/s (~175 spm).
const RUN = { speed: 78, cadence: 9.2, gait: 1 };
export const STAGES = [
  { at: 0,  label: 'Walking',      speed: 22, cadence: 5.4, gait: 0,    kinds: [] },
  { at: 1,  label: 'Brisk walk',   speed: 34, cadence: 6.4, gait: 0.3,  kinds: [] },
  { at: 4,  label: 'Jogging',      speed: 55, cadence: 7.8, gait: 0.65, kinds: [] },
  { at: 7,  label: 'Running',      ...RUN, kinds: ['rock'] },
  { at: 14, label: 'Vaulting',     ...RUN, kinds: ['rock', 'wallLow'] },
  { at: 30, label: 'Full parkour', ...RUN, kinds: ['rock', 'wallLow', 'wallHigh', 'line'] },
];

export function stageForDays(days) {
  let s = STAGES[0];
  for (const st of STAGES) if (days >= st.at) s = st;
  return s;
}

const lerp = (a, b, u) => a + (b - a) * u;
const clamp01 = v => Math.max(0, Math.min(1, v));
const smooth = t => t * t * (3 - 2 * t);

/** Continuous motion parameters for a streak length. `frac` is progress
 *  through the CURRENT stage toward the next — it blends motion toward
 *  the next stage's values and densifies the course within a stage. */
export function paramsForDays(days) {
  let i = 0;
  for (let k = 0; k < STAGES.length; k++) if (days >= STAGES[k].at) i = k;
  const cur = STAGES[i];
  const next = STAGES[i + 1] || null;
  const frac = next
    ? clamp01((days - cur.at) / (next.at - cur.at))
    : clamp01((days - cur.at) / 30);
  const to = next || cur;
  const speed = lerp(cur.speed, to.speed, frac), cadence = lerp(cur.cadence, to.cadence, frac);
  return {
    label: cur.label,
    kinds: cur.kinds,
    frac,
    speed,
    cadence,
    // Ground covered in one stride (two steps): what keeps a planted foot planted.
    stride: (speed * Math.PI * 2) / cadence,
    gait: lerp(cur.gait, to.gait, frac),
  };
}

// Obstacle geometry + the move each demands. `lead` is seconds-of-travel
// before contact at which the move starts, so the arc lands on the thing.
// Leads are tuned so the obstacle sits within ARM'S REACH for the whole
// contact phase — a hand can't plant on something 30px away.
const KINDS = {
  rock:     { w: 10, h: 7,  action: 'jump',  dur: 0.62, lead: 0.34 },
  wallLow:  { w: 11, h: 13, action: 'vault', dur: 0.80, lead: 0.28 },
  wallHigh: { w: 9,  h: 29, action: 'climb', dur: 1.50, lead: 0.36 },
  line:     { w: 22, h: 24, action: 'duck',  dur: 0.80, lead: 0.46 },
};
const AERIAL = new Set(['jump', 'vault', 'climb']);

// ── Shared ticker ───────────────────────────────────────────────────
// One rAF for the page; stride phase / scroll / particles are PER-LANE.
const TICKER = { lanes: new Set(), raf: 0, last: 0 };

function startTicker() {
  if (TICKER.raf) return;
  TICKER.last = performance.now();
  const frame = now => {
    const dt = Math.min(0.05, (now - TICKER.last) / 1000);
    TICKER.last = now;
    for (const lane of TICKER.lanes) {
      if (lane.visible) lane.step(dt, now);
    }
    TICKER.raf = requestAnimationFrame(frame);
  };
  TICKER.raf = requestAnimationFrame(frame);
}
function stopTicker() {
  if (!TICKER.raf) return;
  cancelAnimationFrame(TICKER.raf);
  TICKER.raf = 0;
}

// Obstacles draw in danger red so the course reads at a glance. In the
// climb design red is kept for a problem, so there they are solid blocks
// in the look's own colour (`block`), with the logo's one round corner.
// The sizes are KINDS either way: only the paint differs.
function drawObstacle(ctx, o, groundY, red, block) {
  const k = KINDS[o.kind];
  ctx.save();
  if (block) {
    const x = o.x - k.w / 2, y = groundY - k.h, h = o.kind === 'line' ? 3 : k.h, r = Math.min(3, h / 2);
    ctx.fillStyle = block;
    ctx.beginPath();
    ctx.moveTo(x, y + h); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.lineTo(x + k.w, y); ctx.lineTo(x + k.w, y + h);
    ctx.closePath(); ctx.fill();
    if (o.kind === 'line') ctx.fillRect(x + k.w - 3, y, 3, k.h);   // the post it hangs from
    ctx.restore();
    return;
  }
  ctx.strokeStyle = red;
  ctx.fillStyle = red;
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';
  if (o.kind === 'rock') {
    ctx.beginPath();
    ctx.moveTo(o.x - k.w / 2, groundY);
    ctx.lineTo(o.x - k.w * 0.22, groundY - k.h);
    ctx.lineTo(o.x + k.w * 0.28, groundY - k.h * 0.72);
    ctx.lineTo(o.x + k.w / 2, groundY);
    ctx.closePath();
    ctx.globalAlpha = 0.22; ctx.fill();
    ctx.globalAlpha = 1;    ctx.stroke();
  } else if (o.kind === 'line') {
    ctx.beginPath();
    ctx.moveTo(o.x - k.w / 2, groundY - k.h);
    ctx.lineTo(o.x + k.w / 2, groundY - k.h);
    ctx.stroke();
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.moveTo(o.x + k.w / 2, groundY - k.h);
    ctx.lineTo(o.x + k.w / 2, groundY);
    ctx.stroke();
  } else {
    ctx.globalAlpha = 0.22;
    ctx.fillRect(o.x - k.w / 2, groundY - k.h, k.w, k.h);
    ctx.globalAlpha = 1;
    ctx.strokeRect(o.x - k.w / 2, groundY - k.h, k.w, k.h);
  }
  ctx.restore();
}

// A flag on a post: planned days (amber) and the beaten best (gold, 'PB').
function drawFlag(ctx, x, groundY, col, label) {
  ctx.save();
  ctx.strokeStyle = col;
  ctx.fillStyle = col;
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, groundY); ctx.lineTo(x, groundY - 17); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, groundY - 17); ctx.lineTo(x + 8, groundY - 14); ctx.lineTo(x, groundY - 11); ctx.closePath(); ctx.fill();
  if (label) { ctx.font = '600 8px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.fillText(label, x, groundY - 21); }
  ctx.restore();
}

// Deterministic 0..1 per integer, so a tree keeps its height as it scrolls.
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// The world behind the runner. `level` is days (or day-equivalents) of
// the run; `dist` is how far the world has scrolled. Layers fade in over
// the days after they unlock rather than popping.
function drawScenery(ctx, w, g, level, dist, pal) {
  if (level >= 90) {
    const a = Math.min(1, (level - 90) / 40);
    ctx.save();
    ctx.fillStyle = pal.gold;
    ctx.globalAlpha = 0.18 * a; ctx.beginPath(); ctx.arc(w - 36, 20, 16, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.6 * a;  ctx.beginPath(); ctx.arc(w - 36, 20, 9, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  if (level >= 7) {
    const a = Math.min(1, (level - 7) / 10), off = dist * 0.12;
    ctx.save();
    ctx.globalAlpha = 0.7 * a;
    ctx.fillStyle = pal.line;
    ctx.beginPath(); ctx.moveTo(0, g);
    for (let x = 0; x <= w + 6; x += 6) {
      const X = x + off;
      ctx.lineTo(x, g - 15 - 9 * Math.sin(X / 57) - 5 * Math.sin(X / 23 + 1));
    }
    ctx.lineTo(w, g); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  if (level >= 365) {
    ctx.save();
    ctx.strokeStyle = pal.gold; ctx.globalAlpha = 0.7; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, g - 0.5); ctx.lineTo(w, g - 0.5); ctx.stroke();
    ctx.restore();
  }
  if (level >= 30) {
    const a = Math.min(1, (level - 30) / 20), off = dist * 0.45, sp = 64;
    const base = Math.floor(off / sp);
    ctx.save();
    ctx.globalAlpha = 0.5 * a;
    ctx.fillStyle = pal.em; ctx.strokeStyle = pal.em; ctx.lineWidth = 1.5;
    for (let k = -1; k < w / sp + 2; k++) {
      const seed = base + k;
      const x = k * sp - (off % sp) + hash(seed) * 30;
      const th = 16 + hash(seed + 7) * 12;
      ctx.beginPath(); ctx.moveTo(x, g); ctx.lineTo(x, g - th * 0.4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - 6, g - th * 0.34); ctx.lineTo(x, g - th); ctx.lineTo(x + 6, g - th * 0.34); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  if (level >= 1) {
    const dens = Math.min(1, level / 14), sp = 14;
    const base = Math.floor(dist / sp);
    const flowers = level >= 180 ? Math.min(0.4, (level - 180) / 250) : 0;
    ctx.save();
    ctx.strokeStyle = pal.em; ctx.lineWidth = 1.1; ctx.lineCap = 'round';
    for (let k = -1; k < w / sp + 2; k++) {
      const seed = base + k;
      if (hash(seed + 3) > dens) continue;
      const x = k * sp - (dist % sp) + hash(seed) * 8;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.moveTo(x - 2, g); ctx.lineTo(x - 3, g - 4);
      ctx.moveTo(x, g);     ctx.lineTo(x, g - 6);
      ctx.moveTo(x + 2, g); ctx.lineTo(x + 3, g - 4);
      ctx.stroke();
      if (hash(seed + 11) < flowers) {
        ctx.globalAlpha = 0.95; ctx.fillStyle = pal.gold;
        ctx.beginPath(); ctx.arc(x, g - 7, 1.8, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }
}

/** Should the far leg lead this move? Whichever is nearer to where his legs are now. */
function leadsFar(st, mode, prm) {
  if (!st.was || mode === 'duck') return false;
  const start = poseFor({ mode, t: 0, run: prm.speed * 0.6 });
  const near = flat(start), far = flat(mirror(start));
  let a = 0, b = 0;
  for (let i = 5; i < near.length; i++) { a += (st.was[i] - near[i]) ** 2; b += (st.was[i] - far[i]) ** 2; }
  return b < a;
}

/** Changing move never jumps: the difference between where he is and where the
 *  new move starts is kept, with its speed, and dies away over SETTLE seconds. */
const SETTLE = 0.20;
function settle(st, target, mode, dt) {
  const v = flat(target);
  if (st.lastMode !== null && st.lastMode !== mode && st.was) {
    st.off = v.map((x, i) => st.was[i] - x);
    st.offT = 0;
  }
  st.lastMode = mode;
  let out = v;
  if (st.off) {
    st.offT += dt;
    const u = st.offT / SETTLE;
    if (u >= 1) st.off = null;
    else { const k = 1 - smooth(u); out = v.map((x, i) => x + st.off[i] * k); }
  }
  st.was = out;
  return st.off ? unflat(out) : target;
}

// ── Component ───────────────────────────────────────────────────────
/**
 * ghost    { progress, days } — the best previous run, or null
 * pbAt     0..1 — where a beaten best sits (gold PB flag), or null
 * flagKey  bump it to plant one planned-day flag ahead
 * scenery  days of the run for the backdrop, or null for none
 * scale    draws the whole lane — the same figure, course and scenery —
 *          this many times larger (the Habits page's hero lane uses 1.6).
 *          Nothing about the figure changes but its size.
 */
export default function HabitRunner({ progress, days, colour, done, endless = false, stumbleKey,
  ghost = null, pbAt = null, flagKey, scenery = null, scale = 1 }) {
  const canvasRef = useRef(null);
  const stateRef = useRef({
    obstacles: [], action: null, spawnGap: 170,
    stumbleStart: 0, phase: 0, scroll: 0,
    particles: [], stepCount: 0, land: 0, trailAcc: 0,
    markers: [], dist: 0, gphase: Math.random() * 6,
    was: null, vel: null, off: null, offV: null, offT: 0, lastMode: null, far: false,
  });
  const propsRef = useRef({ progress, days, colour, done, endless, ghost, pbAt, scenery });
  propsRef.current = { progress, days, colour, done, endless, ghost, pbAt, scenery };

  // A relapse restarts the streak (startTime changes) — the figure trips.
  // The first run is mount, not a relapse, so it doesn't tumble on load.
  const seenStumbleKey = useRef(null);
  useEffect(() => {
    if (seenStumbleKey.current !== null && stumbleKey) {
      stateRef.current.stumbleStart = performance.now();
      stateRef.current.obstacles = [];
      stateRef.current.action = null;
    }
    seenStumbleKey.current = stumbleKey ?? 0;
  }, [stumbleKey]);

  // A planned day was logged: plant a flag ahead (x is set on the next
  // frame, when the lane knows its width). Mount is not an event.
  const seenFlagKey = useRef(null);
  useEffect(() => {
    if (seenFlagKey.current !== null && (flagKey ?? 0) > seenFlagKey.current) {
      stateRef.current.markers.push({ x: null });
    }
    seenFlagKey.current = flagKey ?? 0;
  }, [flagKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let w = 0, h = 0;

    // `w`/`h` are the lane in FIGURE units: at scale 1.6 a 180px lane is
    // 112 units tall and everything is drawn 1.6× — backing store stays
    // at device resolution so the larger figure is just as crisp.
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const k = scale > 0 ? scale : 1;
      w = r.width / k; h = r.height / k;
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      ctx.setTransform(dpr * k, 0, 0, dpr * k, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let palette = null;
    const readPalette = () => {
      const s = getComputedStyle(document.documentElement);
      const theme = document.documentElement.getAttribute('data-theme') || '';
      const dark = theme.includes('dark') ||
        (!theme && window.matchMedia('(prefers-color-scheme: dark)').matches);
      const v = (name, other) => s.getPropertyValue(name).trim() || other;
      palette = {
        line: v('--border', '#ddd'),
        gold: v('--gold', '#c8970a'),
        red:  dark ? '#e2685c' : '#c0392b',
        ink:  v('--text-muted', '#8a8175'),
        em:   v('--em', '#1a7a4a'),
        amber: v('--strike-amber', '#d99114'),
        block: null,
      };
      // The climb dyes the lane with its look: the hills, the grass and the obstacles.
      if (document.documentElement.dataset.look) {
        palette = { ...palette, line: v('--cx-lane-line', palette.line), gold: v('--cx-gold', palette.gold), ink: v('--cx-muted', palette.ink), em: v('--cx-climb', palette.em), block: v('--cx-line-strong', palette.red) };
      }
    };
    readPalette();
    const mo = new MutationObserver(readPalette);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style'] });

    const spawnParticles = (st, x, y, n, colour, up) => {
      for (let i = 0; i < n; i++) {
        st.particles.push({
          x: x + (Math.random() - 0.5) * 4,
          y,
          vx: (Math.random() - 0.5) * (up ? 26 : 18) - (up ? 0 : 10),
          vy: up ? -(14 + Math.random() * 26) : -(4 + Math.random() * 8),
          life: 0.45 + Math.random() * 0.25,
          age: 0,
          colour,
        });
      }
    };

    const lane = {
      visible: true,
      step(dt, now) {
        const st = stateRef.current;
        const { progress: pr, days: dy, colour: col, done: dn, endless: el, ghost: gh, pbAt, scenery: scn } = propsRef.current;
        const prm = paramsForDays(dy);
        const still = reduced.matches;

        // Endless + done: never stop — golden run with a spark trail.
        const goldenRun = dn && el;
        const running = !dn || goldenRun;

        const stumbleT = st.stumbleStart ? (now - st.stumbleStart) / 700 : 2;
        const stumbling = stumbleT < 1;

        // While a hand or foot is committed to an obstacle the world slows
        // with it, or the wall would scroll out from under the grip. The
        // curve belongs to the move, so it lives with the move's own keys.
        const worldMul = st.action ? paceOf(st.action.mode, st.action.t) : 1;

        if (!still && !stumbling) {
          // Phase keeps ticking even for a finished non-endless habit —
          // it drives the celebration hop.
          st.phase += dt * (running ? prm.cadence : 3.4);
          if (running) {
            st.scroll = (st.scroll + prm.speed * worldMul * dt) % 12;
            st.dist += prm.speed * worldMul * dt;
          }
        }
        // A finished endless habit sits at 100%, but pinning the figure to
        // the very edge leaves no runway to see obstacles coming — hold it
        // back far enough that the course still reads.
        const maxX = goldenRun ? w - 52 : w - 10;
        const runnerX = Math.max(10, Math.min(maxX, pr * w));

        // ── obstacles (spawn gap shrinks with the stage fraction) ──
        if (!still && prm.kinds.length && running && !stumbling) {
          for (const o of st.obstacles) o.x -= prm.speed * worldMul * dt;
          st.obstacles = st.obstacles.filter(o => o.x > -40);
          const lastOb = st.obstacles[st.obstacles.length - 1];
          if (!lastOb || lastOb.x < w - st.spawnGap) {
            const kind = prm.kinds[Math.floor(Math.random() * prm.kinds.length)];
            st.obstacles.push({ kind, x: w + 24, acted: false });
            const density = 1 - 0.35 * prm.frac;
            st.spawnGap = (130 + Math.random() * 130) * density;
          }
          if (!st.action) {
            for (const o of st.obstacles) {
              if (o.acted) continue;
              const k = KINDS[o.kind];
              const d = o.x - runnerX;
              if (d <= prm.speed * k.lead && d > -14) {
                o.acted = true;
                st.action = { mode: k.action, t: 0, dur: k.dur, ob: o };
                st.far = leadsFar(st, k.action, prm);
                break;
              }
            }
          }
        } else if (still) {
          st.obstacles = [];
        }

        // Planned-day flags ride the world past him. Under reduced motion
        // there is no travel, so they are simply not drawn.
        for (const m of st.markers) if (m.x == null) m.x = w + 16;
        if (still) st.markers = [];
        else if (running && !stumbling) {
          for (const m of st.markers) m.x -= Math.max(prm.speed * worldMul, prm.speed * 0.6) * dt;
        }
        st.markers = st.markers.filter(m => m.x > -20);

        if (st.action) {
          st.action.t += dt / st.action.dur;
          if (st.action.t >= 1) {
            if (!still) {
              spawnParticles(st, runnerX, h - 3, 5, palette.gold, true);
              if (AERIAL.has(st.action.mode)) st.land = 1;
            }
            if (st.action.mode !== 'duck') {
              st.phase = phaseNear(poseFor({ mode: st.action.mode, t: 1, far: st.far, run: prm.speed * st.action.dur }), prm.gait, prm.stride);
            }
            st.action = null;
          }
        }
        st.land = Math.max(0, st.land - dt * 6);

        // Footfall dust at running gaits.
        if (!still && running && !stumbling && !st.action && prm.gait > 0.45) {
          const stepIdx = Math.floor(st.phase / Math.PI);
          if (stepIdx !== st.stepCount) {
            st.stepCount = stepIdx;
            spawnParticles(st, runnerX - 4, h - 2, 2, palette.ink, false);
          }
        }

        // Golden trail — steady gold sparks streaming off the run.
        if (!still && goldenRun && !stumbling) {
          st.trailAcc += dt;
          if (st.trailAcc > 0.07) {
            st.trailAcc = 0;
            st.particles.push({
              x: runnerX - 6 - Math.random() * 4,
              y: h - 6 - Math.random() * 14,
              vx: -(24 + Math.random() * 20),
              vy: -(2 + Math.random() * 10),
              life: 0.5 + Math.random() * 0.3,
              age: 0,
              colour: palette.gold,
            });
          }
        }

        // ── particles ──
        for (const q of st.particles) {
          q.age += dt;
          q.x += q.vx * dt;
          q.y += q.vy * dt;
          q.vy += (q.colour === palette.gold && goldenRun ? 30 : 90) * dt;
        }
        st.particles = st.particles.filter(q => q.age < q.life);

        // ── draw ──
        const groundY = h - 1;
        ctx.clearRect(0, 0, w, h);

        if (scn != null && scn > 0) drawScenery(ctx, w, groundY, scn, st.dist, palette);

        const mode = stumbling ? 'stumble'
          : (dn && !el) ? 'celebrate'
          : st.action ? st.action.mode
          : still ? 'idle'
          : 'run';

        if (!still && running && !stumbling) {
          ctx.save();
          ctx.strokeStyle = palette.line;
          ctx.globalAlpha = 0.85;
          ctx.lineWidth = 1.4;
          ctx.lineCap = 'round';
          for (let d = -12; d < w; d += 12) {
            const dx = d - st.scroll;
            if (dx < runnerX - 48 || dx > runnerX + 34) continue;
            ctx.beginPath();
            ctx.moveTo(dx, groundY - 1.5);
            ctx.lineTo(dx + 5, groundY - 1.5);
            ctx.stroke();
          }
          ctx.restore();
        }

        for (const m of st.markers) drawFlag(ctx, m.x, groundY, palette.amber);
        for (const o of st.obstacles) drawObstacle(ctx, o, groundY, palette.red, palette.block);

        for (const q of st.particles) {
          const a = 1 - q.age / q.life;
          ctx.save();
          ctx.fillStyle = q.colour;
          ctx.globalAlpha = 0.7 * a;
          ctx.beginPath();
          ctx.arc(q.x, q.y, 1.1 + 0.6 * a, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // The best previous run: a ghost while it is still ahead, a gold
        // PB flag once it has been passed.
        if (gh && Number.isFinite(gh.progress)) {
          const gx = Math.max(10, Math.min(w - 10, gh.progress * w));
          if (runnerX < gx - 2) {
            const gp = paramsForDays(gh.days || 0);
            if (!still) st.gphase += dt * gp.cadence;
            ctx.save();
            ctx.globalAlpha = 0.3;
            drawRunner(ctx, gx, groundY, palette.ink, {
              mode: still ? 'idle' : 'run', p: st.gphase, gait: gp.gait, stride: gp.stride, shadow: null,
            });
            ctx.restore();
            ctx.save();
            ctx.fillStyle = palette.ink;
            ctx.font = '600 8px ui-monospace, Menlo, monospace';
            ctx.textAlign = 'center';
            ctx.fillText('BEST', gx, 9);
            ctx.restore();
          }
        }
        if (pbAt != null && Number.isFinite(pbAt)) {
          const px = Math.max(10, Math.min(w - 10, pbAt * w));
          if (Math.abs(px - runnerX) > 6) drawFlag(ctx, px, groundY, palette.gold, 'PB');
        }

        // Live obstacle anchor for the current move — rel drifts left
        // through the action, so hands track the wall as it passes.
        const ob = st.action?.ob
          ? { rel: st.action.ob.x - runnerX, h: KINDS[st.action.ob.kind].h, w: KINDS[st.action.ob.kind].w }
          : null;

        const g = goldenRun ? 1 : prm.gait;
        const target = poseFor({
          mode, p: st.phase,
          t: mode === 'stumble' ? clamp01(stumbleT) : (st.action ? st.action.t : 0),
          gait: g, stride: prm.stride, land: st.land, ob, far: st.far,
          run: st.action ? prm.speed * st.action.dur : 0,
        });
        const shown = still ? target : settle(st, target, mode, dt);
        drawPose(ctx, runnerX, groundY, dn ? palette.gold : col, shown, { shadow: still ? null : palette.ink });
      },
    };

    const io = new IntersectionObserver(es => { lane.visible = es[0].isIntersecting; }, { threshold: 0 });
    io.observe(canvas);

    TICKER.lanes.add(lane);
    startTicker();
    const onVis = () => { document.hidden ? stopTicker() : startTicker(); };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      TICKER.lanes.delete(lane);
      if (!TICKER.lanes.size) stopTicker();
      document.removeEventListener('visibilitychange', onVis);
      ro.disconnect(); io.disconnect(); mo.disconnect();
    };
  }, [scale]);

  return <canvas ref={canvasRef} className="habit-lane-canvas" aria-hidden="true" />;
}
