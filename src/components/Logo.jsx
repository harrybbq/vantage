/**
 * Vantage logo: the stair V.
 *
 * A V whose right arm climbs in steps, with the top step in a second
 * colour: the letter, and where the climb is heading. Chosen by the owner
 * on 2026-12-08 after eight rounds (it replaced the italic Playfair V with
 * a gold bar, which read as bland and close to another app's mark).
 *
 * Two ways to draw it:
 *
 *   <Logo tile />   the brand tile, in its own three colours (LOGO below).
 *                   Use it wherever the logo stands for the app: sign-in,
 *                   the sidebar, the gate pages. It carries its own
 *                   background, so it reads on any theme.
 *   <Logo />        the bare mark, for small slots that already have a
 *                   chip or bar behind them. It takes the colours it is
 *                   given, because phthalo green on a dark theme would
 *                   not be seen at all.
 *
 * Props:
 *   size  px (square). Default 24.
 *   tile  draw the brand tile; `c` and `c2` are then ignored.
 *   c     the V. Default `currentColor`.
 *   c2    the top step. Default `var(--gold)`. Pass null for a mark in
 *         one colour.
 *   strokeWidth  accepted and ignored: older call sites pass it.
 *
 * The same paths are in scripts/gen-logo-icons.mjs, which draws the
 * home-screen icons. Change one, change the other.
 */
export const LOGO = { tile: '#F3EBDD', v: '#123524', step: '#800020' };

const V = 'M8.74 14.07Q8 12 10.2 12L18.8 12Q21 12 21.74 14.07L30.26 37.93Q31 40 31 37.8L31 28.2Q31 26 33.2 26L41.8 26Q44 26 44 28.2L44 37.8Q44 40 41.8 40L38.2 40Q36 40 36 42.2L36 51.8Q36 54 33.8 54L25.2 54Q23 54 22.26 51.93Z';
const STEP = 'M40 14.2Q40 12 42.2 12L50.8 12Q53 12 53 14.2L53 23.8Q53 26 50.8 26L42.2 26Q40 26 40 23.8Z';

export default function Logo({
  size = 24,
  tile = false,
  c = 'currentColor',
  c2 = 'var(--gold)',
  strokeWidth,
  ...rest
}) {
  if (tile) {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" {...rest}>
        <rect width="64" height="64" rx="14.4" fill={LOGO.tile} />
        {/* A hairline in the V's green: on a cream page the tile is the
            page's own colour, and without an edge only the mark is seen. */}
        <rect x="0.5" y="0.5" width="63" height="63" rx="13.9" fill="none" stroke={LOGO.v} strokeOpacity="0.16" />
        {/* The mark's own box is 8..53 by 12..54: this centres it. */}
        <g transform="translate(1.5 -1)">
          <path d={V} fill={LOGO.v} />
          <path d={STEP} fill={LOGO.step} />
        </g>
      </svg>
    );
  }
  return (
    // Cropped to the mark, so it fills a small slot the way the old glyph did.
    <svg width={size} height={size} viewBox="7 9.5 47 47" aria-hidden="true" {...rest}>
      <path d={V} fill={c} />
      <path d={STEP} fill={c2 || c} />
    </svg>
  );
}
