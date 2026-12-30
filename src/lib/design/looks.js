/**
 * Looks: what an accent colour is in the climb design.
 *
 * A look is a two-colour logo: an INK (the V) and a STEP (its top step).
 * Everything the app draws is worked out from those two: the ground, the
 * panels, the lines, the words, the main button, the steps climbed and
 * the target. Three things never follow the look: good news (one green),
 * a problem (one red) and coins or bests (one gold).
 *
 * Every palette is built on the same ladder of lightness (OKLCH), so two
 * looks differ in colour and never in how they read.
 *
 * A colour the app does not know (a Pro account's own) becomes a look the
 * same way: its hue, and how strong it is for its lightness, are all that
 * is taken from it (lookFrom). A pale pink and a deep one give the same
 * rosewood; white, black and grey give a plain grey look.
 */
import { parseColor, contrast } from './contrast.js';

const toLin = v => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
export function oklch(L, C, h) {
  const a = C * Math.cos((h * Math.PI) / 180), b = C * Math.sin((h * Math.PI) / 180);
  const conv = (l, c1, c2) => {
    const l_ = (l + 0.3963377774 * c1 + 0.2158037573 * c2) ** 3;
    const m_ = (l - 0.1055613458 * c1 - 0.0638541728 * c2) ** 3;
    const s_ = (l - 0.0894841775 * c1 - 1.291485548 * c2) ** 3;
    return [4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
      -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
      -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_];
  };
  // out of gamut: take the chroma down, never the lightness
  let k = 1, rgb = conv(L, a, b);
  while (k > 0 && rgb.some(v => v < -0.0005 || v > 1.0005)) { k -= 0.02; rgb = conv(L, a * k, b * k); }
  return '#' + rgb.map(v => Math.round(Math.max(0, Math.min(1, toLin(Math.max(0, v)))) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/**
 * ink and paper are [hue, chroma]: the dark theme's ground and the light
 * theme's. step is the top step in the dark theme, then in the light one.
 * cream: the one look whose paper is the logo's own cream.
 */
export const LOOKS = {
  green:   { pair: 'Fir and burgundy', cream: true, ink: [158, 0.052], paper: [82, 0.022], step: ['#B42A4F', '#800020'], logo: ['#123524', '#800020', '#F3EBDD'] },
  blue:    { pair: 'Ink and orchid',       ink: [258, 0.075], paper: [255, 0.018], step: ['#B4489F', '#8A2A82'] },
  slate:   { pair: 'Slate and lilac',      ink: [240, 0.026], paper: [240, 0.009], step: ['#7F63C9', '#5B3FA6'] },
  purple:  { pair: 'Aubergine and azure',  ink: [310, 0.07],  paper: [312, 0.016], step: ['#2B78B8', '#1B5C93'] },
  orange:  { pair: 'Cocoa and harbour',    ink: [48, 0.045],  paper: [62, 0.022],  step: ['#2A78AD', '#1C5A86'] },
  pink:    { pair: 'Rosewood and slate blue', ink: [352, 0.07],  paper: [355, 0.015], step: ['#4A6CC0', '#33519E'] },
  teal:    { pair: 'Lagoon and plum',      ink: [192, 0.05],  paper: [190, 0.014], step: ['#A84A86', '#7E2A62'] },
  crimson: { pair: 'Wine and sky',         ink: [8, 0.085],   paper: [22, 0.016],  step: ['#2378B2', '#1B5E8C'] },
  indigo:  { pair: 'Indigo and orchid',    ink: [280, 0.09],  paper: [282, 0.016], step: ['#B4489F', '#8A2A82'] },
  amber:   { pair: 'Umber and violet',     ink: [70, 0.042],  paper: [82, 0.024],  step: ['#8B5CC4', '#663B9C'] },
  magenta: { pair: 'Mulberry and sea',     ink: [335, 0.08],  paper: [338, 0.015], step: ['#1B7A92', '#13627A'] },
  steel:   { pair: 'Steel and rose',       ink: [250, 0.016], paper: [250, 0.006], step: ['#B04A7E', '#8A2D5C'] },
};
LOOKS.moss = { pair: 'Moss and plum', ink: [118, 0.045], paper: [112, 0.022], step: ['#A0509A', '#6E2A6B'] };
LOOKS.lagoon = { pair: 'Deep water and rose', ink: [222, 0.055], paper: [220, 0.014], step: ['#B5487F', '#8A2458'] };
LOOKS.ultramarine = { pair: 'Ultramarine and rose', ink: [268, 0.1], paper: [268, 0.016], step: ['#B5487F', '#8A2458'] };
const cream = '#F6EFE2';

/** The scheme's saved colour is how a look is known: S.colorScheme and its hex are untouched. */
const BY_HEX = { '#1a7a4a': 'green', '#1a4a7a': 'blue', '#1a3a5a': 'slate', '#5a1a7a': 'purple', '#7a3a1a': 'orange', '#7a1a4a': 'pink', '#4a5a14': 'moss', '#006d8f': 'lagoon', '#2a3fa8': 'ultramarine', '#0f5e5a': 'teal', '#7a1a1a': 'crimson', '#2a1a7a': 'indigo', '#7a5a1a': 'amber', '#7a1a6a': 'magenta', '#33414f': 'steel' };
/** The look a colour belongs to: one of the fifteen, 'own' for any other colour, green for no colour at all. */
export const lookIdFor = hex => BY_HEX[String(hex || '').toLowerCase()] || (parseColor(hex) ? 'own' : 'green');

// ── A look from any colour ──────────────────────────────────────────

const linear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** '#1a7a4a' → [lightness 0 to 1, chroma, hue 0 to 360], or null. */
export function toOklch(hex) {
  const rgb = parseColor(hex);
  if (!rgb) return null;
  const [r, g, b] = rgb.map(v => linear(v / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), (Math.atan2(B, A) * 180 / Math.PI + 360) % 360];
}
const clamp01 = v => Math.max(0, Math.min(1, v));
/**
 * How strong a colour is, 0 (grey) to 1 (as strong as its lightness and
 * hue allow). Measured against the most the screen can show, so a pale or
 * a very dark colour still counts; below the first few steps of chroma it
 * is a grey with a tint nobody chose.
 */
function strength([L, C, h]) {
  const most = toOklch(oklch(L, 0.34, h))[1];
  return Math.min(1, 1.15 * (C / Math.max(C, most, 0.001))) ** 1.3 * clamp01((C - 0.006) / 0.024);
}
/** The problem red sits near 29 degrees. A red moves to one side of it, toward wine; an orange to the other, toward cocoa. */
const clearOfRed = (h, wine = 8, cocoa = 48) => (h > 12 && h < 34 ? wine : h >= 34 && h < cocoa ? cocoa : h);
const near = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
/** The designed looks' own grounds and papers round the wheel: [ink hue, ink chroma, paper hue, paper chroma]. */
const WHEEL = Object.values(LOOKS).filter(k => !k.cream && k.ink[1] > 0.03).map(k => [...k.ink, ...k.paper]).sort((a, b) => a[0] - b[0]);
function onWheel(h) {
  const j = WHEEL.findIndex(w => w[0] >= h), b = WHEEL[j < 0 ? 0 : j], a = WHEEL[(j <= 0 ? WHEEL.length : j) - 1];
  const span = (b[0] - a[0] + 360) % 360 || 360, t = ((h - a[0] + 360) % 360) / span;
  const turn = (x, y) => (x + (((y - x + 540) % 360) - 180) * t + 360) % 360;
  return { ink: a[1] + (b[1] - a[1]) * t, paperHue: turn(a[2], b[2]), paper: a[3] + (b[3] - a[3]) * t };
}
/**
 * The top step in this colour, for the dark theme and the light one, always
 * dark enough to carry white words. A red becomes the logo's burgundy, which
 * is what keeps it from being read as a problem.
 */
function stepFrom(hex) {
  const lch = toOklch(hex), k = strength(lch), h = clearOfRed(lch[2], 12, 55), red = h <= 12 || h >= 352, orange = h > 12 && h < 66;
  return [[red ? 0.515 : orange ? 0.535 : 0.565, 0.165, 4.6], [red ? 0.385 : orange ? 0.43 : 0.455, 0.155, 6.9]].map(([L, C, min]) => {
    let at = L, c = oklch(at, C * k, h);
    while (contrast(c, '#FFFFFF') < min) { at -= 0.005; c = oklch(at, C * k, h); }
    return c;
  });
}

/**
 * The look for a saved colour and, when one was chosen, its second colour.
 * One of the fifteen by its hex; any other colour is worked out. With no
 * second colour it borrows the top step of the designed look nearest to it
 * round the wheel, so an account that chose one colour years ago has a
 * whole look and nothing is written.
 */
export function lookFrom(hex, second = null) {
  const id = lookIdFor(hex), step = toOklch(second) ? stepFrom(second) : null;
  if (id !== 'own') return step ? { ...LOOKS[id], pair: 'Your own pair', step, logo: null } : LOOKS[id];
  const lch = toOklch(hex), k = strength(lch), h = k ? clearOfRed(lch[2]) : 250, w = onWheel(h);
  const kin = k < 0.05 ? LOOKS.steel : Object.values(LOOKS).filter(l => l.ink[1] > 0.03).sort((a, b) => near(a.ink[0], h) - near(b.ink[0], h))[0];
  return { pair: 'Your own pair', ink: [h, w.ink * k], paper: [w.paperHue, w.paper * k], step: step || kin.step };
}
const lookOf = look => (typeof look === 'object' && look) || LOOKS[look] || LOOKS.green;

/** The look's logo: the tile, the V and its top step. `look` is an id or what lookFrom returned. */
export function lookLogo(look) {
  const k = lookOf(look);
  if (k.logo) return { v: k.logo[0], step: k.logo[1], tile: k.logo[2] };
  const v = lookVars(k, 'cream-pro');
  return { v: v['--cx-text'], step: v['--cx-step'], tile: v['--cx-bg'] };
}

/** Every colour of a look in one theme, as custom properties. `look` is an id or what lookFrom returned. */
export function lookVars(look, theme) {
  const k = lookOf(look), g = !!k.cream;
  const [h, c] = k.ink;
  const red = h < 60 || h > 325;
  if (theme === 'dark-os') {
    // a red look climbs in a pale blush, well clear of the problem red
    const climbD = red ? oklch(0.815, Math.min(0.054, c * 0.7), h) : oklch(0.8, Math.min(0.075, c * 0.95), h);
    const text = g ? cream : oklch(0.955, 0.014, h);
    return {
      '--cx-bg': oklch(0.236, c * 0.86, h),
      '--cx-s1': oklch(0.312, c * 1.05, h),
      '--cx-s2': oklch(0.362, c * 1.1, h),
      '--cx-s3': oklch(0.432, c * 1.2, h),
      '--cx-well': oklch(0.262, c * 0.95, h),
      '--cx-hero': oklch(0.356, c * 1.36, h),
      '--cx-ahead': oklch(0.44, c * 1.4, h),
      '--cx-track': oklch(0.468, c * 1.1, h),
      '--cx-climb': climbD,
      '--cx-text': text,
      '--cx-fill': oklch(0.425, c * 1.35, h),
      '--cx-eaten': oklch(0.475, c * 1.45, h),
      '--cx-lane': oklch(0.356, c * 1.36, h), '--cx-lane-line': oklch(0.45, c * 1.3, h),
      '--cx-mid': oklch(0.875, Math.min(0.03, c * 0.45), h),
      '--cx-muted': oklch(0.828, Math.min(0.04, c * 0.6), h),
      '--cx-line': 'transparent',
      '--cx-rule': oklch(0.415, c * 1.1, h),
      '--cx-line-strong': oklch(0.66, c * 0.8, h),
      '--cx-accent': oklch(0.87, Math.min(0.09, c * 1.3), h),
      '--cx-accent-fill': climbD,
      '--cx-on-accent': oklch(0.24, c * 0.9, h),
      '--cx-accent-tint': oklch(0.44, c * 1.2, h),
      '--cx-go': text,
      '--cx-on-go': oklch(0.26, c, h),
      '--cx-step': k.step[0],
      '--cx-on-step': '#FFFFFF',
      '--cx-tread': text, '--cx-lid': text,
      '--cx-mark': k.step[0], '--cx-here': k.step[0], '--cx-wait': k.step[0], '--cx-on-wait': '#FFFFFF',
      '--cx-good': '#6BE3A0', '--cx-good-fill': '#2F9E66', '--cx-on-good': '#FFFFFF',
      '--cx-danger': '#FF9A8A', '--cx-danger-fill': '#DE4A3C', '--cx-gold': '#F2C864', '--cx-gold-tint': 'rgba(242,200,100,.14)', '--cx-night': '#C3CEFF', '--cx-warn': '#F2C864',
      '--cx-scrim': 'rgba(0,0,0,.55)', '--cx-shadow': 'none',
    };
  }
  const [ph, pc] = k.paper;
  const ink = g ? '#123524' : oklch(0.3, c * 1.15, h);
  // a red look's progress is drawn as deep wine, so it can never be taken for the problem red
  const climb = g ? '#2F6B4C' : red ? oklch(0.4, c * 1.05, h) : oklch(0.47, c * 1.7, h);
  return {
    '--cx-bg': g ? '#F0E6D4' : oklch(0.93, pc * 1.35, ph),
    '--cx-s1': g ? '#FCF7ED' : oklch(0.978, pc * 0.45, ph),
    '--cx-s2': g ? '#F2E9D9' : oklch(0.94, pc * 1.0, ph),
    '--cx-s3': g ? '#E4D8C2' : oklch(0.89, pc * 1.6, ph),
    '--cx-well': g ? '#F2E9D9' : oklch(0.94, pc * 1.0, ph),
    '--cx-hero': g ? '#123524' : oklch(0.32, c * 1.2, h),
    '--cx-ahead': g ? '#DDD0B8' : oklch(0.86, pc * 1.9, ph),
    '--cx-track': g ? '#E0D4BD' : oklch(0.875, pc * 1.7, ph),
    '--cx-climb': climb,
    '--cx-text': ink,
    '--cx-fill': g ? '#D5DECB' : oklch(0.875, pc * 2.4, ph),
    '--cx-eaten': g ? '#A9BEA6' : oklch(0.76, pc * 3.2, ph),
    '--cx-lane': g ? '#FCF7ED' : oklch(0.978, pc * 0.45, ph), '--cx-lane-line': g ? '#DCE3CF' : oklch(0.9, pc * 2.1, ph),
    '--cx-mid': oklch(0.385, c, h),
    '--cx-muted': oklch(0.455, c * 0.8, h),
    '--cx-line': 'transparent',
    '--cx-rule': g ? '#E9DEC9' : oklch(0.915, pc * 1.2, ph),
    '--cx-line-strong': oklch(0.6, c * 0.5, h),
    '--cx-accent': oklch(0.42, c * 1.6, h),
    '--cx-accent-fill': climb,
    '--cx-on-accent': '#FFFFFF',
    '--cx-accent-tint': g ? '#DFE3CF' : oklch(0.9, pc * 2.2, ph),
    '--cx-go': ink,
    '--cx-on-go': g ? '#F6EFE2' : oklch(0.97, pc * 0.5, ph),
    '--cx-step': k.step[1],
    '--cx-on-step': '#FFFFFF',
    '--cx-tread': k.step[1], '--cx-lid': ink,
    '--cx-mark': k.step[1], '--cx-here': k.step[1], '--cx-wait': k.step[1], '--cx-on-wait': '#FFFFFF',
    '--cx-good': '#0B6B3D', '--cx-good-fill': '#17804C', '--cx-on-good': '#FFFFFF',
    '--cx-danger': '#B3261A', '--cx-danger-fill': '#C8362A', '--cx-gold': '#755000', '--cx-gold-tint': 'rgba(122,80,0,.1)', '--cx-night': '#3B4FB8', '--cx-warn': '#7F5300',
    '--cx-scrim': 'rgba(20,18,14,.45)', '--cx-shadow': 'none',
  };
}

const mixHex = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('').toUpperCase();
export const LOOK_PROPS = Object.keys(lookVars('green', 'dark-os'));
/** Everything <html> carries: the look in this theme, and the same look's dark half for "deep" blocks. `second` is the person's own top step, if they chose one. */
export function lookProps(hex, theme, second = null) {
  const look = lookFrom(hex, second);
  const v = lookVars(look, theme), d = lookVars(look, 'dark-os');
  const out = { ...v };
  for (const k of LOOK_PROPS) out[k.replace('--cx-', '--cxd-')] = d[k];
  // on cream the lead block's top step leans back toward the logo's own burgundy: its cream lid keeps it clear of the green
  if (theme !== 'dark-os') { const [a, b] = look.step; out['--cxd-step'] = mixHex(a, b, 0.45); }
  return out;
}
/** Every inline property a look can put on <html>, so leaving the climb can take them all off. */
export const LOOK_ALL_PROPS = Object.freeze(Object.keys(lookProps('#1a7a4a', 'cream-pro')));
