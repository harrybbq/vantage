/**
 * How far a background picture is squeezed before it is kept. Pure: the
 * canvas is handed in, so this runs in Node (pages.test.mjs).
 *
 * A picture sits behind a veil of the page's own colour, usually dimmed,
 * so it gives up quality before size and both before it is allowed to
 * weigh down every save (lib/backgrounds/pages.js says why).
 */
export const PICTURE_STEPS = Object.freeze([
  [1600, 0.72], [1600, 0.6], [1440, 0.56], [1280, 0.52], [1120, 0.5], [960, 0.46], [800, 0.42],
]);

/**
 * The first step whose result is within `max` characters, or the
 * smallest of them. `encode(edge, quality)` draws the picture with its
 * long edge at most `edge` and returns a data URL (or null).
 */
export function squeeze(encode, max, steps = PICTURE_STEPS) {
  let best = null;
  for (const [edge, quality] of steps) {
    const out = encode(edge, quality);
    if (typeof out !== 'string' || !out.startsWith('data:image/')) continue;
    if (out.length <= max) return out;
    if (!best || out.length < best.length) best = out;
  }
  return best;
}
