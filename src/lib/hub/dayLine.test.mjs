// node src/lib/hub/dayLine.test.mjs
import assert from 'node:assert/strict';
import { lineSources, ticksToday, foodToday, dayLineChips } from './dayLine.js';

let n = 0;
const t = (name, fn) => { fn(); n += 1; };
const D = '2026-12-14';

t('each chip finds the widget that answers it, or nothing', () => {
  const s = lineSources([{ id: 'a', type: 'today' }, { id: 'b', type: 'prime:nutrition' }, { id: 'c', type: 'friends' }, { id: 'd', type: 'league' }]);
  assert.deepEqual(s, { tick: 'a', food: 'b', unread: 'c' });
  assert.deepEqual(lineSources([{ id: 'x', type: 'upnext' }]), { tick: null, food: null, unread: null });
  assert.equal(lineSources([{ id: 't', type: 'prime:trackers' }]).tick, 't', 'the trackers card answers "to tick" too');
  assert.equal(lineSources([{ id: 'm', type: 'macros' }]).food, 'm');
});

t('ticks count what is done today', () => {
  const S = { trackers: [{ id: 'g', type: 'boolean' }, { id: 'p', type: 'boolean' }, null], logs: { [D]: { g: true } } };
  assert.deepEqual(ticksToday(S, D), { left: 1, total: 2 });
  assert.deepEqual(ticksToday({}, D), { left: 0, total: 0 });
});

t('food reads the target, and waits for the day to load', () => {
  const day = { loaded: true, macros: [{ name: 'Calories', daily_goal: 2400 }], summary: { calories: 2054 } };
  assert.deepEqual(foodToday({}, day, D), { left: 346 });
  assert.deepEqual(foodToday({}, { ...day, summary: { calories: 2600 } }, D), { left: -200 });
  assert.equal(foodToday({}, { ...day, loaded: false }, D), null);
  assert.equal(foodToday({}, { loaded: true, macros: [] }, D), null);
  assert.deepEqual(foodToday({}, { ...day, summary: null }, D), { left: 2400 }, 'nothing eaten yet');
});

t('a widget you do not have adds nothing; the rating is always there', () => {
  const only = dayLineChips({ sources: { tick: null, food: null, unread: null }, ticks: { left: 2, total: 3 }, food: { left: 300 }, unread: 4, ovr: 26 });
  assert.deepEqual(only.map(c => c.key), ['rating']);
  assert.equal(only[0].text, '26 OVR');
  assert.equal(only[0].target, 'rating');
});

t('the full line, in order, with each chip pointing at its widget', () => {
  const chips = dayLineChips({ sources: { tick: 'a', food: 'b', unread: 'c' }, ticks: { left: 2, total: 3 }, food: { left: 1346 }, unread: 3, ovr: 23, prestige: 1 });
  assert.deepEqual(chips.map(c => c.text), ['2 to tick', '1,346 kcal left', '3 unread', '23 OVR']);
  assert.deepEqual(chips.map(c => c.target), ['a', 'b', 'c', 'rating']);
  assert.match(chips[3].label, /prestige 1/);
});

t('done, over, and nothing unread', () => {
  const chips = dayLineChips({ sources: { tick: 'a', food: 'b', unread: 'c' }, ticks: { left: 0, total: 3 }, food: { left: -210 }, unread: 0, ovr: null });
  assert.deepEqual(chips.map(c => [c.text, c.tone]), [['All ticked', 'done'], ['210 kcal over', 'warn'], ['Rating', null]]);
  assert.equal(dayLineChips({ sources: { tick: 'a' }, ticks: { left: 0, total: 0 } }).length, 1, 'no trackers, no tick chip');
});

console.log(`day line: ${n} tests passed`);
