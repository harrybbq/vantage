// node src/lib/visions/localDays.test.mjs — "seven days in a row" is seven of the person's own days, summer time included.
process.env.TZ = 'Europe/London';
import assert from 'node:assert/strict';
import { VISIONS_BY_ID } from './definitions.js';

const Real = globalThis.Date;
const at = (now, fn) => {
  const ms = new Real(now).getTime();
  globalThis.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(ms); } static now() { return ms; } };
  try { return fn(); } finally { globalThis.Date = Real; }
};
const days = (...ds) => Object.fromEntries(ds.map(d => [d, { a: true }]));
const row = VISIONS_BY_ID['log-7'], week = VISIONS_BY_ID['tracker-perfect-week'];
const JULY = ['2027-07-12', '2027-07-13', '2027-07-14', '2027-07-15', '2027-07-16', '2027-07-17', '2027-07-18'];
const trackers = [{ id: 'a', type: 'boolean', weeklyTarget: 7 }];

assert.equal(new Real('2027-07-18T12:00:00Z').getHours(), 13, 'this test runs on British summer time');
for (const now of ['2027-07-18T07:00:00+01:00', '2027-07-18T23:59:00+01:00']) {
  at(now, () => {
    assert.equal(row.check({ logs: days(...JULY) }), true, 'the seventh tick is the honour, that day');
    assert.equal(row.check({ logs: days(...JULY.slice(0, 6)) }), false, 'six is not seven');
    assert.equal(week.check({ logs: days(...JULY), trackers }), true);
    assert.equal(week.check({ logs: days(...JULY.slice(1)), trackers }), false);
  });
}
// across the night the clocks change, both ways
at('2027-03-31T09:00:00+01:00', () => assert.equal(row.check({ logs: days('2027-03-25', '2027-03-26', '2027-03-27', '2027-03-28', '2027-03-29', '2027-03-30', '2027-03-31') }), true));
at('2027-11-03T00:10:00Z', () => assert.equal(row.check({ logs: days('2027-10-28', '2027-10-29', '2027-10-30', '2027-10-31', '2027-11-01', '2027-11-02', '2027-11-03') }), true));

console.log('visions local days: passed');
