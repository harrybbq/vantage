/**
 * The prestige step. One sign, taken from the logo: its top step, a square
 * 13 across with a 2.2 corner, in gold, with the prestige written in it. On
 * a face it stands at the bottom right corner and the face is cut away
 * round it, so it sits cleanly on any ground: the page, a lit row, a photo.
 *
 * Its finishes are earned on the way up (finish.js) and change the step,
 * never where it stands: from Prestige 4 a second, lower step stands at its
 * left foot, and the cut goes round that too.
 *
 * Pure geometry: no React, no colours. step.test.mjs.
 */
import { SECOND_STEP_AT } from './finish.js';

export const STEP_MAX = 99;
export const prestigeOf = p => Math.max(0, Math.min(STEP_MAX, Math.floor(Number(p) || 0)));
/** Sizes in px for a face of this size: the step's side, how far it stands out past the face, the gap cut round it. */
export function stepOn(size) {
  const s = Math.max(16, Math.round(size * 0.29 + 7));
  return { s, out: Math.round(size * 0.1) + 1, gap: size >= 72 ? 3.5 : size >= 44 ? 2.5 : 2 };
}
/** The step's width: square for one figure, a little wider for two. */
export const stepWidth = (s, prestige) => (prestigeOf(prestige) > 9 ? Math.round(s * 1.3) : s);
/** The second step at its foot: how far it stands out to the left, and how tall it is. Nothing before Prestige 4. */
export const footOf = (s, prestige) => (prestigeOf(prestige) >= SECOND_STEP_AT ? { w: Math.max(4, Math.round(s * 0.24)), h: Math.round(s * 0.5) } : { w: 0, h: 0 });
/** The part of a round face that is left: a mask with the step's corner, and the online dot's circle, cut out of it. */
export function faceMask(size, prestige, online) {
  const p = prestigeOf(prestige), { s, out, gap } = stepOn(size), n = v => Number(v.toFixed(2));
  if (!p && !online) return null;
  let d = `M0 0H${size}V${size}H0Z`;
  if (p) {
    const x = size + out - stepWidth(s, p) - gap, y = size + out - s - gap, r = s * 0.17 + gap, e = size + 9, f = footOf(s, p);
    d += `M${n(e)} ${n(y)}H${n(x + r)}Q${n(x)} ${n(y)} ${n(x)} ${n(y + r)}`;
    if (f.w) { const fx = x - f.w, fy = size + out - f.h - gap, q = Math.min(r, f.w + gap); d += `V${n(fy)}H${n(fx + q)}Q${n(fx)} ${n(fy)} ${n(fx)} ${n(fy + q)}`; }
    d += `V${n(e)}H${n(e)}Z`;
  }
  if (online) { const c = dotAt(size), r = dotOf(size) / 2 + gap; d += `M${n(c.x - r)} ${n(c.y)}a${n(r)} ${n(r)} 0 1 0 ${n(r * 2)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-r * 2)} 0Z`; }
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><path fill-rule="evenodd" d="${d}"/></svg>`)}")`;
}
/** Online is a round dot at the top right, so the two are never taken for each other. */
export const dotOf = size => Math.max(9, Math.round(size * 0.2));
export const dotAt = size => ({ x: size / 2 + size * 0.5 * 0.7071, y: size / 2 - size * 0.5 * 0.7071 });
