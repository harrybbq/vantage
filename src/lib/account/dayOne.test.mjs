// node src/lib/account/dayOne.test.mjs — an account's first seven days, and the week its rating keeps quiet.
import assert from 'node:assert/strict';
import { dayOne, firstDayNumber, addDays, daysBetween, localDay, noonOf } from './dayOne.js';

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };
const at = (y, m, d, h = 18) => new Date(y, m - 1, d, h).toISOString();   // a moment on this device's calendar

t('days are calendar days, whatever the clocks do', () => {
  assert.equal(addDays('2027-03-27', 1), '2027-03-28');            // the clocks go forward in Britain
  assert.equal(addDays('2027-03-28', 1), '2027-03-29');
  assert.equal(daysBetween('2027-03-26', '2027-04-02'), 7);
  assert.equal(daysBetween('2027-10-30', '2027-11-01'), 2);        // and back
  assert.equal(addDays('2027-12-31', 1), '2028-01-01');
  for (const bad of [null, '', 'x', '2027-2-3', '2027-02-31', 20270203]) assert.equal(noonOf(bad), null, String(bad));
});

t('where the day comes from, best first', () => {
  const made = at(2027, 3, 18);
  assert.equal(dayOne({}, made), '2027-03-18', 'the session');
  assert.equal(dayOne({ ratingInputs: { createdAt: made } }), '2027-03-18', 'the server’s copy in the state');
  assert.equal(dayOne({ onboarding: { day1: '2027-03-17' }, ratingInputs: { createdAt: made } }, made), '2027-03-17', 'the one the evening kept');
  assert.equal(dayOne({ onboarding: { day1: 'nonsense' } }, made), '2027-03-18', 'a broken one is passed over');
  assert.equal(dayOne({}, new Date(2027, 2, 18, 23, 59).getTime()), '2027-03-18', 'a number is a moment too');
  for (const none of [null, undefined, {}, { onboarding: null }, { ratingInputs: { createdAt: null } }, { ratingInputs: { createdAt: 'soon' } }]) assert.equal(dayOne(none), null);
});

t('seven days, then over', () => {
  const S = { onboarding: { day1: '2027-03-18' } };
  assert.deepEqual([0, 1, 5, 6, 7, 40].map(d => firstDayNumber(S, null, addDays('2027-03-18', d))), [0, 1, 5, 6, null, null]);
  assert.equal(firstDayNumber(S, null, '2027-03-17'), 0, 'a day behind is a time zone');
  assert.equal(firstDayNumber(S, null, '2027-03-10'), null, 'a week behind is a wrong clock');
  assert.equal(firstDayNumber({}, null, '2027-03-18'), null, 'nobody knows: not a first week');
  assert.equal(firstDayNumber(S, null, undefined), null);
  assert.equal(localDay(new Date(2027, 0, 5, 0, 0).getTime()), '2027-01-05');
});

console.log(`dayOne: ${n} tests passed`);
