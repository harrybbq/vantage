/**
 * Looks (lib/design/looks.js): every accent the app offers has a whole
 * look, and in every look, in both themes, what the app writes on what
 * can be read. The same holds for a colour of the person's own, whatever
 * it is. Hermetic. Run: npm run check:console
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LOOKS, LOOK_PROPS, LOOK_ALL_PROPS, lookVars, lookProps, lookIdFor, lookLogo, lookFrom, toOklch } from './looks.js';
import { contrast } from './contrast.js';
import { PRESTIGE_ACCENTS } from '../ratings/prestigeRewards.js';

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };
const THEMES = ['dark-os', 'cream-pro'];

t('every colour scheme has its own look', () => {
  const src = readFileSync(new URL('../../components/SettingsSection.jsx', import.meta.url), 'utf8');
  const ems = [...src.slice(src.indexOf('export const SCHEMES'), src.indexOf('];', src.indexOf('export const SCHEMES'))).matchAll(/id: '(\w+)'.*?em: '(#[0-9a-f]{6})'/g)].map(m => [m[1], m[2]]);
  assert.equal(ems.length, 12);
  for (const [id, em] of [...ems, ...PRESTIGE_ACCENTS.map(a => [a.id, a.em])]) assert.equal(lookIdFor(em), id, em);
  assert.equal(Object.keys(LOOKS).length, 15);
});

t('one set of tokens, whatever the look and theme', () => {
  for (const id of Object.keys(LOOKS)) for (const th of THEMES) {
    assert.deepEqual(Object.keys(lookVars(id, th)), LOOK_PROPS, `${id} ${th}`);
    assert.deepEqual(Object.keys(lookProps(null, th)), [...LOOK_ALL_PROPS]);
  }
});

const PAIRS = [['text', 'bg'], ['text', 's1'], ['text', 's2'], ['text', 's3'], ['mid', 'bg'], ['mid', 's1'], ['mid', 's2'], ['mid', 's3'],
    ['muted', 'bg'], ['muted', 's1'], ['muted', 's2'], ['accent', 's1'], ['accent', 's2'], ['on-go', 'go'], ['on-step', 'step'], ['on-accent', 'accent-fill'],
    ['good', 's1'], ['good', 's2'], ['danger', 's1'], ['danger', 's2'], ['gold', 's1'], ['gold', 's2']];
function readable(look, name) {
  for (const th of THEMES) {
    const v = lookVars(look, th), d = lookVars(look, 'dark-os');
    for (const [a, b] of PAIRS) {
      const c = contrast(v[`--cx-${a}`], v[`--cx-${b}`]);
      assert.ok(c >= 4.5, `${name} ${th}: ${a} on ${b} is ${c.toFixed(2)}`);
    }
    for (const a of ['text', 'mid', 'muted', 'good', 'gold']) assert.ok(contrast(d[`--cx-${a}`], v['--cx-hero']) >= 4.5, `${name} ${th}: ${a} on the lead block`);
    // the flight: words stand on a climbed step, on today's, on one ahead, and on the top one
    for (const [a, b] of [['--cx-on-go', '--cx-climb'], ['--cx-on-go', '--cx-text'], ['--cx-text', '--cx-ahead'], ['--cx-on-step', '--cx-step']]) assert.ok(contrast(d[a], d[b]) >= 4.5, `${name} ${th}: ${a} on ${b} of the flight is ${contrast(d[a], d[b]).toFixed(2)}`);
  }
}
t('words can be read in all of them: 4.5 to 1, on every ground they sit on', () => {
  for (const id of Object.keys(LOOKS)) readable(id, id);
});

t('good news, problems and gold are the same in every look', () => {
  for (const th of THEMES) for (const k of ['--cx-good', '--cx-good-fill', '--cx-danger', '--cx-danger-fill', '--cx-gold']) {
    assert.equal(new Set(Object.keys(LOOKS).map(id => lookVars(id, th)[k])).size, 1, `${th} ${k}`);
  }
});

t('the default look is the logo: phthalo, burgundy, cream', () => {
  assert.deepEqual(lookLogo('green'), { v: '#123524', step: '#800020', tile: '#F3EBDD' });
  assert.equal(lookIdFor('nonsense'), 'green');
});

// ── A colour of your own ──
const hsl = (h, s, l) => { const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return `#${[f(0), f(8), f(4)].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`; };
const ANY = ['#000000', '#ffffff', '#808080', '#0a0a0c', '#fffdfb', '#ffe0e0', '#ff0000', '#e02020', '#ffff00', '#00ff00', '#0000ff', '#ff00ff'];
for (let h = 0; h < 360; h += 10) for (const s of [0.15, 0.55, 1]) for (const l of [0.06, 0.3, 0.55, 0.94]) ANY.push(hsl(h, s, l));
/** Every colour alone, and every colour with another as its top step. */
const OWN = ANY.flatMap((c, i) => [[c, lookFrom(c)], [`${c} with ${ANY[(i * 7 + 3) % ANY.length]}`, lookFrom(c, ANY[(i * 7 + 3) % ANY.length])]]);

t('any colour gives a whole look whose words can be read', () => {
  assert.ok(ANY.length > 400, `${ANY.length} colours`);
  for (const [name, look] of OWN) readable(look, name);
});

t('a red of your own stays as clear of the problem red as the designed looks do', () => {
  const lab = hex => { const [L, c, h] = toOklch(hex); return [L, c * Math.cos(h * Math.PI / 180), c * Math.sin(h * Math.PI / 180)]; };
  const apart = (a, b) => { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
  for (const th of THEMES) for (const k of ['climb', 'accent', 'step', 'bg', 's3', 'hero']) for (const red of ['danger', 'danger-fill']) {
    const d = look => { const v = lookVars(look, th); return apart(v[`--cx-${k}`], v[`--cx-${red}`]); };
    const least = Math.min(...Object.keys(LOOKS).map(d));
    for (const [name, look] of OWN) assert.ok(d(look) >= least * 0.93, `${name} ${th}: ${k} is ${d(look).toFixed(3)} from ${red}, the looks keep ${least.toFixed(3)}`);
  }
  assert.ok(toOklch(lookFrom('#1a7a4a', '#ff0000').step[0])[2] < 14, 'a pure red as the top step is a burgundy, not an orange');
});

t('a grey is a grey look, and a pale or very dark colour keeps its hue', () => {
  for (const c of ['#000000', '#ffffff', '#808080', '#fffdfb']) assert.ok(lookFrom(c).ink[1] < 0.002, `${c} has no tint`);
  for (const [pale, deep] of [['#ffe0ea', '#8a1a48'], ['#00061f', '#2a3fa8']]) {
    const a = lookFrom(pale).ink, b = lookFrom(deep).ink;
    assert.ok(Math.abs(((a[0] - b[0] + 540) % 360) - 180) < 25, `${pale} and ${deep} are one family`);
    assert.ok(a[1] > 0.03, `${pale} is a colour, not a grey`);
  }
});

t('a second colour is found when none was chosen, and used when one was', () => {
  assert.equal(lookFrom('#1a7a4a'), LOOKS.green, 'a saved scheme colour is still its designed look');
  assert.deepEqual(lookFrom('#1c7d50').step, LOOKS.green.step, 'a green near it borrows its burgundy');
  assert.notDeepEqual(lookFrom('#1c7d50', '#3355cc').step, LOOKS.green.step);
  const mixed = lookFrom('#1a4a7a', '#0a8a55');
  assert.deepEqual(mixed.ink, LOOKS.blue.ink);
  assert.notDeepEqual(mixed.step, LOOKS.blue.step);
  assert.equal(lookProps('#1a4a7a', 'dark-os', 'not a colour')['--cx-step'], LOOKS.blue.step[0]);
  assert.equal(lookIdFor('#123456'), 'own');
  assert.equal(lookLogo(lookFrom('#123456')).v, lookVars(lookFrom('#123456'), 'cream-pro')['--cx-text']);
});

console.log(`looks: ${n} tests passed`);
