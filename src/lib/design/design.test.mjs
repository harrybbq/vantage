/**
 * The design switch (lib/design/design.js): resolution, the owner preview
 * gate, the one-line launch flip, the additive updater, and the accent
 * derivation per theme. Hermetic: no env, no DOM. Run: npm run check:console
 */
import assert from 'node:assert/strict';
import {
  DESIGNS, DEFAULT_DESIGN, CLIMB_FROM, isDesign, isConsoleFamily, isConsoleGated, defaultDesignFor, resolveDesign, withDesign,
  consoleAccentVars, CONSOLE_ACCENT_PROPS, CX_SURFACES, ACCENT_TEXT_MIN,
} from './design.js';
import { contrast } from './contrast.js';

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };

t('three designs; the shipped default is classic until launch', () => {
  assert.deepEqual([...DESIGNS], ['classic', 'console', 'climb']);
  assert.ok(isDesign(DEFAULT_DESIGN));
  assert.equal(DEFAULT_DESIGN, 'classic', 'flip this only at the public launch');
  assert.ok(Object.isFrozen(DESIGNS));
});

t('isDesign accepts only the three ids', () => {
  for (const v of ['classic', 'console', 'climb']) assert.equal(isDesign(v), true);
  for (const v of [undefined, null, '', 'Console', 'dark-os', 1, {}, ['console']]) assert.equal(isDesign(v), false);
});

t('absent / garbage S.design → the default', () => {
  for (const S of [undefined, null, {}, { design: null }, { design: 'nope' }, { design: 7 }, { design: ' console' }]) {
    assert.equal(resolveDesign(S), 'classic');
    assert.equal(resolveDesign(S, { allowConsole: true }), 'classic');
    assert.equal(resolveDesign(S, { allowConsole: true, defaultDesign: 'console' }), 'console');
    assert.equal(resolveDesign(S, { allowConsole: false, defaultDesign: 'console' }), 'console');
  }
});

t('preview: console is owner-only while the default is classic', () => {
  assert.equal(resolveDesign({ design: 'console' }, { allowConsole: true }), 'console', 'owner gets it');
  assert.equal(resolveDesign({ design: 'console' }, { allowConsole: false }), 'classic', 'non-owner does not');
  assert.equal(resolveDesign({ design: 'console' }), 'classic', 'no option = not allowed');
  assert.equal(resolveDesign({ design: 'classic' }, { allowConsole: true }), 'classic', 'owner who chose classic keeps it');
  assert.equal(isConsoleGated(), true);
  assert.equal(isConsoleGated('classic'), true);
});

t('launch flip: default console opens the gate for everyone, classic stays selectable', () => {
  const launch = { defaultDesign: 'console' };
  assert.equal(isConsoleGated('console'), false);
  assert.equal(resolveDesign({}, launch), 'console', 'absent → console for a non-owner');
  assert.equal(resolveDesign({ design: 'console' }, launch), 'console');
  assert.equal(resolveDesign({ design: 'classic' }, launch), 'classic', 'the backup is still selectable');
  assert.equal(resolveDesign({ design: 'garbage' }, launch), 'console');
});

t('a garbage defaultDesign option falls back to classic (never throws)', () => {
  assert.equal(resolveDesign({}, { defaultDesign: 'nope' }), 'classic');
  assert.equal(resolveDesign({ design: 'console' }, { defaultDesign: 'nope' }), 'classic');
  assert.equal(isConsoleGated('nope'), true);
});

t('the climb: an owner preview, and nobody else sees it', () => {
  assert.equal(CLIMB_FROM, null, 'set this only to start the friends’ test');
  assert.equal(resolveDesign({ design: 'climb' }, { allowConsole: true }), 'climb');
  assert.equal(resolveDesign({ design: 'climb' }), 'classic', 'an earlier account, not the owner');
  assert.equal(resolveDesign({ design: 'climb' }, { defaultDesign: 'console' }), 'console', 'a new account gets what it would have had');
  assert.equal(resolveDesign({ design: 'console' }, { allowConsole: true }), 'console', 'the owner can go back');
  assert.equal(resolveDesign({ design: 'classic' }, { allowConsole: true }), 'classic');
  assert.deepEqual([isConsoleFamily('climb'), isConsoleFamily('console'), isConsoleFamily('classic'), isConsoleFamily('wait')], [true, true, false, false]);
});

t('the climb: once it has a date, accounts from then on open in it and can still leave', () => {
  const from = '2027-02-01T00:00:00Z';
  assert.equal(defaultDesignFor('2027-02-02T09:00:00Z', from), 'climb');
  assert.equal(defaultDesignFor('2027-01-31T09:00:00Z', from), 'console', 'a new-cohort account from before the date');
  assert.equal(defaultDesignFor('2026-10-01T09:00:00Z', from), 'classic', 'every earlier account is left alone');
  assert.equal(defaultDesignFor('2027-02-02T09:00:00Z'), 'console', 'no date yet: as before');
  assert.equal(resolveDesign({}, { defaultDesign: 'climb' }), 'climb');
  assert.equal(resolveDesign({ design: 'console' }, { defaultDesign: 'climb' }), 'console');
  assert.equal(resolveDesign({ design: 'classic' }, { defaultDesign: 'climb' }), 'classic');
});

t('withDesign is additive: one key, never a rewrite', () => {
  const prev = { theme: 'dark-os', habits: [{ id: 'h1' }], nested: { a: 1 } };
  const next = withDesign(prev, 'console');
  assert.notEqual(next, prev);
  assert.equal(next.design, 'console');
  assert.deepEqual(Object.keys(next).sort(), ['design', 'habits', 'nested', 'theme']);
  assert.equal(next.habits, prev.habits, 'other keys carried by reference, untouched');
  assert.equal(next.nested, prev.nested);
  assert.equal(prev.design, undefined, 'prev not mutated');
  assert.equal(withDesign(next, 'console'), next, 'no change → same object (no save queued)');
  assert.equal(withDesign(prev, 'garbage'), prev, 'unknown value → same object');
  assert.equal(withDesign(prev, undefined), prev);
  assert.deepEqual(withDesign(undefined, 'classic'), { design: 'classic' });
});

t('accent: fill ≥ 3:1 on s1, text ≥ the theme target on s1 and s2, label ≥ 4.5:1 on fill', () => {
  // The schemes' `em` (SettingsSection SCHEMES is JSX, so copied) + custom extremes.
  const ems = ['#1a7a4a', '#1a4a7a', '#1a3a5a', '#5a1a7a', '#7a3a1a', '#7a1a4a', '#0f5e5a', '#7a1a1a', '#2a1a7a',
    '#7a5a1a', '#7a1a6a', '#33414f', '#ffd400', '#cfe8ff', '#000000', '#ffffff'];
  for (const theme of ['dark-os', 'cream-pro']) {
    const s = CX_SURFACES[theme];
    for (const em of ems) {
      const v = consoleAccentVars(em, theme);
      assert.deepEqual(Object.keys(v), [...CONSOLE_ACCENT_PROPS]);
      assert.ok(contrast(v['--cx-accent-fill'], s.s1) >= 3 - 1e-9, `${theme} ${em} fill`);
      const min = ACCENT_TEXT_MIN[theme];
      assert.ok(contrast(v['--cx-accent'], s.s1) >= min - 1e-9, `${theme} ${em} text on s1`);
      assert.ok(contrast(v['--cx-accent'], s.s2) >= min - 1e-9, `${theme} ${em} text on s2`);
      if (!['#33414f'].includes(em)) assert.ok(contrast(v['--cx-accent-fill'], v['--cx-on-accent']) >= 4.5, `${theme} ${em} label`);
      assert.match(v['--cx-accent-tint'], /^rgba\(\d+, \d+, \d+, 0\.\d+\)$/);
    }
  }
});

t('accent: the default green lands on the Direction A table where the table allows', () => {
  const d = consoleAccentVars('#1a7a4a', 'dark-os');
  assert.equal(d['--cx-accent-fill'], '#1A7A4A');
  assert.equal(d['--cx-on-accent'], '#FFFFFF');
  assert.equal(d['--cx-accent'], '#2CCE7D', 'bright accent text on near-black (table: #3FBF7F, 7.22:1)');
  const p = consoleAccentVars('#1a7a4a', 'cream-pro');
  assert.equal(p['--cx-accent-fill'], '#1A7A4A');
  assert.equal(p['--cx-accent'], '#166940', 'darkened a step to hold 4.5 on the cream s2 (2026-12-08; was #1A7A4A on Paper)');
  assert.deepEqual(consoleAccentVars('garbage', 'dark-os'), d, 'unreadable → default green');
  assert.deepEqual(consoleAccentVars(undefined, 'dark-os'), d);
  assert.deepEqual(consoleAccentVars('#1a7a4a', 'cream'), p, 'unknown theme → Paper');
});

console.log(`design: ${n} tests passed`);
