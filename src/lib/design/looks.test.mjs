/**
 * Looks (lib/design/looks.js): every accent the app offers has a whole
 * look, and in every look, in both themes, what the app writes on what
 * can be read. Hermetic. Run: npm run check:console
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LOOKS, LOOK_PROPS, LOOK_ALL_PROPS, lookVars, lookProps, lookIdFor, lookLogo } from './looks.js';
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

t('words can be read in all of them: 4.5 to 1, on every ground they sit on', () => {
  const pairs = [['text', 'bg'], ['text', 's1'], ['text', 's2'], ['text', 's3'], ['mid', 'bg'], ['mid', 's1'], ['mid', 's2'], ['mid', 's3'],
    ['muted', 'bg'], ['muted', 's1'], ['muted', 's2'], ['accent', 's1'], ['accent', 's2'], ['on-go', 'go'], ['on-step', 'step'], ['on-accent', 'accent-fill'],
    ['good', 's1'], ['good', 's2'], ['danger', 's1'], ['danger', 's2'], ['gold', 's1'], ['gold', 's2']];
  for (const id of Object.keys(LOOKS)) for (const th of THEMES) {
    const v = lookVars(id, th);
    for (const [a, b] of pairs) {
      const c = contrast(v[`--cx-${a}`], v[`--cx-${b}`]);
      assert.ok(c >= 4.5, `${id} ${th}: ${a} on ${b} is ${c.toFixed(2)}`);
    }
    const d = lookVars(id, 'dark-os');
    for (const a of ['text', 'mid', 'muted', 'good', 'gold']) assert.ok(contrast(d[`--cx-${a}`], v['--cx-hero']) >= 4.5, `${id} ${th}: ${a} on the lead block`);
  }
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

console.log(`looks: ${n} tests passed`);
