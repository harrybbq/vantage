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
 */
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

/** ink = [hue, chroma of the ground], step = [L dark, C, hue], stepL = light theme. */
export const LOOKS = {
  green:   { pair: 'Fir and burgundy', ink: [158, 0.052], paper: [82, 0.022], step: ['#B42A4F', '#800020'], logo: ['#123524', '#800020', '#F3EBDD'] },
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
export const lookIdFor = hex => BY_HEX[String(hex || '').toLowerCase()] || 'green';

/** The look's logo: the tile, the V and its top step. */
export function lookLogo(id) {
  const k = LOOKS[id] || LOOKS.green;
  if (k.logo) return { v: k.logo[0], step: k.logo[1], tile: k.logo[2] };
  const v = lookVars(id, 'cream-pro');
  return { v: v['--cx-text'], step: v['--cx-step'], tile: v['--cx-bg'] };
}

export function lookVars(id, theme) {
  const k = LOOKS[id] || LOOKS.green;
  const [h, c] = k.ink;
  const red = h < 60 || h > 325;
  if (theme === 'dark-os') {
    // a red look climbs in a pale blush, well clear of the problem red
    const climbD = red ? oklch(0.815, Math.min(0.054, c * 0.7), h) : oklch(0.8, Math.min(0.075, c * 0.95), h);
    const g = id === 'green' || !LOOKS[id];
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
  const g = id === 'green' || !LOOKS[id];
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
/** Everything <html> carries: the look in this theme, and the same look's dark half for "deep" blocks. */
export function lookProps(hex, theme) {
  const id = lookIdFor(hex);
  const v = lookVars(id, theme), d = lookVars(id, 'dark-os');
  const out = { ...v };
  for (const k of LOOK_PROPS) out[k.replace('--cx-', '--cxd-')] = d[k];
  // on cream the lead block's top step leans back toward the logo's own burgundy: its cream lid keeps it clear of the green
  if (theme !== 'dark-os') { const [a, b] = (LOOKS[id] || LOOKS.green).step; out['--cxd-step'] = mixHex(a, b, 0.45); }
  return out;
}
/** Every inline property a look can put on <html>, so leaving the climb can take them all off. */
export const LOOK_ALL_PROPS = Object.freeze(Object.keys(lookProps('#1a7a4a', 'cream-pro')));
