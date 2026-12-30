// node src/lib/holiday/savings.test.mjs
import assert from 'node:assert/strict';
import { parseBudget, tripBudgets } from './savings.js';

let n = 0;
const t = (name, fn) => { fn(); n += 1; console.log('ok -', name); };
const NOW = new Date(2027, 2, 18, 18, 20);
const trip = (id, from, to, budget, status = 'booked') => ({ id, dest: id, from, to, budget, status });

t('a budget is free text: pound signs, commas and k are read', () => {
  assert.equal(parseBudget('£900'), 900);
  assert.equal(parseBudget('£1,200'), 1200);
  assert.equal(parseBudget('1.2k'), 1200);
  assert.equal(parseBudget(650), 650);
  assert.equal(parseBudget('not sure yet'), null);
  assert.equal(parseBudget(''), null);
});

t('budgets still ahead, soonest first, whatever order they were added in', () => {
  const got = tripBudgets([
    trip('Snowdonia', '2027-05-28', '2027-05-31', '£320', 'planning'),
    trip('Lisbon', '2027-03-26', '2027-03-30', '£900'),
    trip('Someday', '', '', '£2,000', 'planning'),
    trip('Edinburgh', '2026-12-29', '2027-01-02', '£450', 'completed'),
    trip('Copenhagen', '2027-02-05', '2027-02-08', '£610'),   // over, never marked complete
    trip('Leeds', '2027-04-02', '2027-04-03', ''),
  ], NOW);
  assert.deepEqual(got.map(b => [b.trip.id, b.amount, b.pounds]), [['Lisbon', 900, true], ['Snowdonia', 320, true], ['Someday', 2000, true]]);
});

t('a trip you are on still counts', () => {
  assert.equal(tripBudgets([trip('Now', '2027-03-16', '2027-03-20', '£200')], NOW).length, 1);
});

t('another currency keeps its own words and is not pounds', () => {
  const [a, b, c] = tripBudgets([trip('a', '2027-04-01', '', '€800'), trip('b', '2027-04-02', '', '1200 eur'), trip('c', '2027-04-03', '', 'GBP 500')], NOW);
  assert.deepEqual([a.pounds, a.text], [false, '€800']);
  assert.deepEqual([b.pounds, b.text], [false, '1200 eur']);
  assert.equal(c.pounds, true);
});

t('survives junk', () => {
  assert.deepEqual(tripBudgets(null, NOW), []);
  assert.deepEqual(tripBudgets([null, {}, { id: 'x' }], NOW), []);
});

console.log(`\n${n} trip budget tests passed`);
