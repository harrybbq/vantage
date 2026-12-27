/**
 * The savings forecast. Made-up numbers only, never anyone's real ones.
 * The first test is the owner's acceptance test (27 Dec 2026), word for word.
 */
import assert from 'node:assert/strict';
import { runForecast, forecastOf } from './forecast.js';
import { taxYearOf, addMonthsIso, daysBetween } from './dates.js';
import { potsNow } from './pots.js';
import { kindOf } from './accounts.js';
import { workingDayOnOrBefore, setPayDay } from '../money/payday.js';

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };
const NOW = new Date(2027, 0, 1, 9).getTime();
const near = (a, b, m = '') => assert.ok(Math.abs(a - b) < 0.005, `${m} got ${a}, wanted ${b}`);
const pay21 = { anchor: '2027-01-21', freq: 'month', weekendEarly: true };

const S0 = (o = {}) => ({
  pay: pay21,
  savingsAccounts: [
    { id: 'ss', name: 'S&S', kind: 'stocks', balance: 5000, apy: 0, balanceAt: NOW },
    { id: 'cash', name: 'Cash ISA', kind: 'cash', balance: 7000, apy: 0, balanceAt: NOW },
    { id: 'lisa', name: 'LISA', kind: 'cash', lisa: true, balance: 10000, apy: 0, balanceAt: NOW },
  ],
  savings: [
    { id: 'house', name: 'House', target: 60000, current: 0, firstHome: true, payFrom: ['lisa', 'ss'] },
    { id: 'car', name: 'Car', target: 15000, current: 0, targetDate: '2027-09-30', payFrom: ['cash'] },
  ],
  projection: {
    items: [
      { id: 'r1', kind: 'expense', label: 'Until April', amount: 1050, freq: 'month', end: '2027-04-05',
        split: [{ id: 'a', accountId: 'cash', amount: 700 }, { id: 'b', accountId: 'ss', amount: 350 }] },
      { id: 'r2', kind: 'expense', label: 'From April', amount: 1050, freq: 'month', start: '2027-04-06',
        split: [{ id: 'a', accountId: 'lisa', amount: 1050, cap: 4000, overflowId: 'cash' }] },
    ],
    payments: [{ id: 'bonus', label: 'Work bonus', accountId: 'cash', on: '2027-03-21', every: 3, until: '2027-09-30', amount: 1400, amounts: { 0: 1600 } }],
  },
  ...o,
});
const month = (f, ym) => f.months.find(m => m.key === ym);

t('ACCEPTANCE: the two rules, the bonuses, the LISA and Car', () => {
  const f = runForecast(S0(), { now: NOW, months: 60 });
  const end = (ym, id) => month(f, ym).end[id];
  near(end('2027-03', 'cash'), 10700); near(end('2027-03', 'ss'), 6050); near(end('2027-03', 'lisa'), 10000);
  near(end('2027-06', 'cash'), 12100); near(month(f, '2027-06').paidIn.lisa, 3150);
  near(end('2027-07', 'cash'), 12300); near(month(f, '2027-07').paidIn.lisa, 4000);
  near(end('2027-08', 'cash'), 13350);
  near(end('2027-09', 'cash'), 15800);
  const car = f.pots.car;
  assert.equal(car.landMonth, '2027-09'); assert.equal(car.landDate, '2027-09-21'); assert.equal(car.onTime, true);
  near(end('2027-09', 'lisa'), 15000);
  near(f.log.filter(e => e.source === 'gov' && e.date <= '2027-09-30').reduce((s, e) => s + e.amount, 0), 1000);
  const sep = month(f, '2027-09');
  assert.deepEqual(sep.payouts, [{ goalId: 'car', name: 'Car', amount: 15000, draws: [{ id: 'cash', amount: 15000 }] }]);
  near(sep.after.cash, 800); near(sep.after.lisa, 15000); near(sep.after.ss, 6050);
});
t('paid on the 21st, or the working day before', () => {
  const f = runForecast(S0(), { now: NOW, months: 9 });
  assert.deepEqual([...new Set(f.log.filter(e => e.source === 'rule').map(e => e.date))].slice(0, 10),
    ['2027-01-21', '2027-02-19', '2027-03-19', '2027-04-21', '2027-05-21', '2027-06-21', '2027-07-21', '2027-08-20', '2027-09-21', '2027-10-21']);
  const d = iso => { const [y, m, x] = iso.split('-').map(Number); const r = workingDayOnOrBefore(new Date(y, m - 1, x)); return `${r.getFullYear()}-${r.getMonth() + 1}-${r.getDate()}`; };
  assert.equal(d('2025-04-21'), '2025-4-17', 'Easter Monday, then the weekend, then Good Friday');
  assert.equal(d('2027-12-27'), '2027-12-24', 'the days standing in for a weekend Christmas');
  assert.equal(d('2027-05-03'), '2027-4-30'); assert.equal(d('2027-06-21'), '2027-6-21');
});
t('the government bonus comes the month after, apart from interest', () => {
  const f = runForecast(S0(), { now: NOW, months: 9 });
  assert.deepEqual(f.log.filter(e => e.source === 'gov' && e.date < '2028').map(e => [e.date, e.amount]),
    [['2027-05-21', 262.5], ['2027-06-21', 262.5], ['2027-07-21', 262.5], ['2027-08-21', 212.5]]);
  near(month(f, '2027-05').gov, 262.5); near(month(f, '2027-05').interest, 0);
});
t('a payment that crosses the cap is split at the pound', () => {
  const S = S0(); S.savingsAccounts[2].paidIn = { 2026: 3500 };
  S.projection.payments = [{ id: 'x', accountId: 'lisa', on: '2027-02-10', every: 0, amount: 1200 }];
  const f = runForecast(S, { now: NOW, months: 3 });
  assert.deepEqual(f.log.filter(e => e.itemId === 'x').map(e => [e.accountId, e.amount]), [['lisa', 500]]);
  assert.deepEqual(f.unplaced, [{ accountId: 'lisa', year: '2026', amount: 700 }], 'with nowhere to go it is reported, never paid in');
});
t('a tax year rolls over on 6 April and the allowance starts again', () => {
  assert.deepEqual(['2027-04-05', '2027-04-06', '2027-12-31', '2028-01-01'].map(taxYearOf), ['2026', '2027', '2027', '2027']);
  const f = runForecast(S0(), { now: NOW, months: 24 });
  near(month(f, '2028-03').paidIn.lisa, 4000);
  const apr = f.log.filter(e => e.itemId === 'r2' && e.date.startsWith('2028-04'));
  assert.deepEqual(apr.map(e => [e.accountId, e.amount]), [['lisa', 1050]], 'April 2028 goes to the LISA again');
  near(month(f, '2028-04').paidIn.lisa, 1050);
  near(f.log.filter(e => e.source === 'gov' && e.date > '2027-04-06' && e.date < '2028-04-06').reduce((s, e) => s + e.amount, 0), 1000, 'never more than £1,000 a year');
});
t('a pot with no date: open, not late, and spent when it lands', () => {
  const S = S0(); S.savings[1].targetDate = null;
  const f = runForecast(S, { now: NOW, months: 60 });
  assert.equal(f.pots.car.onTime, null); assert.equal(f.pots.car.landMonth, '2027-09');
  assert.equal(month(f, '2027-09').payouts[0].goalId, 'car');
});
t('landed early, it waits for its date; landed late, it is spent then', () => {
  const S = S0(); S.savings[1].targetDate = '2027-12-31';
  const f = runForecast(S, { now: NOW, months: 60 });
  assert.equal(f.pots.car.landMonth, '2027-09'); assert.equal(month(f, '2027-09').payouts.length, 0); assert.equal(month(f, '2027-12').payouts.length, 1);
  S.savings[1].targetDate = '2027-06-30';
  const g = runForecast(S, { now: NOW, months: 60 });
  assert.equal(g.pots.car.onTime, false); near(g.pots.car.shortBy, 15000 - 12100); assert.equal(month(g, '2027-09').payouts.length, 1);
});
t('old saved data with none of the new fields still forecasts', () => {
  const S = {
    savingsAccounts: [{ id: 'a', name: 'Saver', balance: '1000', apy: '' , goalId: 'g' }, { id: 'b', name: 'Other', balance: '', apy: null }],
    savings: [{ id: 'g', name: 'Trip', target: 2000, current: 950 }, { id: 'h', name: 'No accounts', target: 500, current: 100 }],
    projection: { items: [
      { id: '1', kind: 'expense', amount: '100', freq: 'month', accountId: 'a', from: '2027-02', until: '2027-03' },
      { id: '2', kind: 'expense', amount: '50', freq: 'month', goalId: 'h' },
      { id: '3', kind: 'expense', amount: '900', freq: 'month' }, { id: '4', kind: 'income', amount: 9, accountId: 'gone' }] },
  };
  const before = JSON.stringify(S);
  const f = runForecast(S, { now: NOW, months: 12 });
  near(month(f, '2027-01').end.a, 1000); near(month(f, '2027-04').end.a, 1200, 'only February and March pay in');
  assert.equal(f.pots.g.value, 1000, 'the pot is what its account holds'); assert.equal(f.pots.g.landMonth, null, 'and it never gets there');
  assert.equal(f.pots.h.value, 100); assert.equal(f.pots.h.landMonth, '2027-08');
  assert.equal(JSON.stringify(S), before, 'nothing is written');
  for (const junk of [{}, null, { savings: null, savingsAccounts: 'x', projection: [] }, { savings: [null, { id: 'q' }], savingsAccounts: [null], projection: { items: [null], payments: [null, {}] } }]) runForecast(junk, { now: NOW, months: 3 });
});
t('a LISA never pays for anything but a first home', () => {
  const S = S0(); S.savings[1].payFrom = ['lisa', 'cash'];
  const f = runForecast(S, { now: NOW, months: 60 });
  assert.deepEqual(month(f, '2027-09').payouts[0].draws, [{ id: 'cash', amount: 15000 }]);
  assert.deepEqual(f.pots.car.blocked, ['lisa']);
  assert.deepEqual(kindOf({ name: 'My Lifetime ISA' }), { invested: false, lisa: true }, 'one named for what it is counts as one before anyone marks it');
  assert.deepEqual(kindOf({ name: 'S&S ISA' }), { invested: true, lisa: false });
  assert.deepEqual(kindOf({ name: 'LISA', kind: 'cash', lisa: false }), { invested: false, lisa: false }, 'and saying otherwise wins');
  assert.deepEqual(kindOf({ name: 'Melisa’s saver' }), { invested: false, lisa: false });
});
t('two pots on one account: the dated one first, and no pound counted twice', () => {
  const S = S0(); S.savings.unshift({ id: 'lab', name: 'HomeLab', target: 500, current: 0, payFrom: ['cash'] });
  const f = runForecast(S, { now: NOW, months: 60 });
  assert.equal(f.pots.lab.value, 0); assert.equal(f.pots.car.value, 7000);
  assert.equal(f.pots.lab.landMonth, '2027-09', 'the £800 left once Car is full'); 
  const sep = month(f, '2027-09'); near(sep.after.cash, 300); assert.deepEqual(sep.payouts.map(p => p.goalId), ['car', 'lab']);
  const now = potsNow(S, NOW); near(now.reduce((s, g) => s + g.current, 0), 22000, 'pots add up to the accounts');
});
t('in five years the money that was spent is gone', () => {
  const f = runForecast(S0(), { now: NOW, months: 60 });
  const last = f.months[60];
  near(last.totalAfter, 22000 + f.log.filter(e => e.date <= last.date).reduce((s, e) => s + e.amount, 0) - 15000 - (f.pots.house.paidMonth && f.pots.house.paidMonth <= last.key ? 60000 : 0));
});
t('interest and assumed growth are kept apart, and a near pot uses the lower rate until it is paid', () => {
  const S = { savingsAccounts: [{ id: 'c', kind: 'cash', balance: 10000, apy: 4, balanceAt: NOW }, { id: 's', kind: 'stocks', balance: 10000, apy: 8, nearRate: 2, balanceAt: NOW }],
    savings: [{ id: 'p', name: 'P', target: 5000, targetDate: '2028-01-31', payFrom: ['s'] }], projection: {} };
  const f = runForecast(S, { now: NOW, months: 36 });
  const y1 = f.months[12];
  near(y1.end.c, 10000 * Math.pow(1.04, daysBetween('2027-01-01', '2028-01-31') / 365));
  near(y1.end.s, 10000 * Math.pow(1.02, daysBetween('2027-01-01', '2028-01-31') / 365));
  near(f.months[13].end.s, y1.after.s * Math.pow(1.08, 29 / 365), 'back to the usual rate');
  assert.ok(f.months[1].interest > 0 && f.months[1].growth > 0);
  S.savings[0].targetDate = '2033-01-31';
  near(runForecast(S, { now: NOW, months: 2 }).months[0].end.s, 10000 * Math.pow(1.08, 30 / 365), 'six years off: the usual rate');
  S.savingsAccounts[1].nearRate = ''; S.savings[0].targetDate = '2028-01-31';
  near(runForecast(S, { now: NOW, months: 2 }).months[0].end.s, 10000 * Math.pow(1.08, 30 / 365), 'none set: the usual rate');
});
t('a payment already in the balance is not added again', () => {
  const at = new Date(2027, 1, 25, 12).getTime();
  const S = S0(); S.savingsAccounts.forEach(a => { a.balanceAt = at; });
  near(month(runForecast(S, { now: at, months: 2 }), '2027-02').end.cash, 7000, 'typed after pay day: February is in it');
  S.savingsAccounts.forEach(a => { a.balanceAt = new Date(2027, 1, 10).getTime(); });
  near(month(runForecast(S, { now: at, months: 2 }), '2027-02').end.cash, 7700, 'typed before pay day: February is still to be posted');
  S.savingsAccounts.forEach(a => { a.countedTo = '2027-02-19'; });
  near(month(runForecast(S, { now: at, months: 2 }), '2027-02').end.cash, 7000, 'a rate change restarts the interest clock, not this one');
});
t('the same inputs are worked out once a day', () => {
  const S = S0(); assert.equal(forecastOf(S, NOW), forecastOf({ ...S, coins: 5 }, NOW + 1000));
  assert.notEqual(forecastOf(S, NOW), forecastOf({ ...S, savings: [...S.savings] }, NOW));
  assert.equal(addMonthsIso('2027-01-31', 1), '2027-02-28'); assert.ok(setPayDay({}, '2027-01-21').pay);
});
console.log(`savings forecast: ${n} tests passed`);
