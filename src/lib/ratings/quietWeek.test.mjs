// node src/lib/ratings/quietWeek.test.mjs — the climb keeps a new account's rating number to itself for seven days.
import assert from 'node:assert/strict';
import { ratingIsQuiet } from './quietWeek.js';
import { firstWeek } from '../onboarding/firstWeek.js';
import { addDays } from '../account/dayOne.js';

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };
const made = new Date(2027, 2, 18, 18, 19).toISOString();
const on = d => addDays('2027-03-18', d);

t('quiet for seven days from the day the account was made, then not', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].map(d => ratingIsQuiet({ S: {}, createdAt: made, today: on(d) })), [true, true, true, true, true, true, true, false, false]);
});

t('an old account is never quiet, a rehearsed welcome included', () => {
  const old = '2024-08-01T09:00:00Z';
  assert.equal(ratingIsQuiet({ S: { tutorialCompleted: false, onboarding: { picks: ['fitness'], pickedAt: Date.parse(made) } }, createdAt: old, today: on(0) }), false);
  assert.equal(ratingIsQuiet({ S: { ratingInputs: { createdAt: old } }, today: on(0) }), false);
});

t('nobody knows how old it is: the number shows', () => {
  for (const q of [undefined, {}, { today: on(0) }, { S: null, today: on(0) }, { S: {}, createdAt: 'x', today: on(0) }, { S: {}, createdAt: made }]) assert.equal(ratingIsQuiet(q), false);
});

t('it ends with the first week on the Hub, never before or after it', () => {
  for (const S of [{ onboarding: { day1: '2027-03-18' } }, { ratingInputs: { createdAt: made } }]) {
    for (let d = -1; d < 10; d++) assert.equal(ratingIsQuiet({ S, today: on(d) }), firstWeek(S, on(d)) != null, `day ${d + 1}`);
  }
});

console.log(`quietWeek: ${n} tests passed`);
