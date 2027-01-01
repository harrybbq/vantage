// node src/lib/hub/weekClimb.test.mjs
import assert from 'node:assert/strict';
import { weekClimb, weekDays, flightHeights } from './weekClimb.js';
import { applyTick } from '../trackers/tick.js';
import { countWeekLogs } from '../../utils/helpers.js';

let n = 0;
const t = (name, fn) => { try { fn(); n += 1; } catch (e) { e.message = `${name}: ${e.message}`; throw e; } };
const THU = '2027-03-18', SUN = '2027-03-21', MON = '2027-03-15';
const yes = (id, o = {}) => ({ id, name: id, type: 'boolean', ...o });
const num = (id, o = {}) => ({ id, name: id, type: 'number', ...o });
const log = o => Object.fromEntries(Object.entries(o).map(([d, ids]) => [`2027-03-${d}`, Object.fromEntries(ids.map(i => (Array.isArray(i) ? i : [i, true])))]));

t('the week is Monday to Sunday, across a month and a clock change', () => {
  assert.deepEqual(weekDays(THU), { dow: 3, keys: ['2027-03-15', '2027-03-16', '2027-03-17', '2027-03-18', '2027-03-19', '2027-03-20', '2027-03-21'] });
  assert.equal(weekDays('2027-03-28').keys[6], '2027-03-28', 'the Sunday the clocks go forward');
  assert.equal(weekDays('2027-01-01').keys[0], '2026-12-28');
});

t('no trackers is no flight', () => {
  assert.equal(weekClimb({ trackers: [] }, THU), null);
  assert.equal(weekClimb({}, THU), null);
  assert.equal(weekClimb(null, THU), null);
});

t('ticks are what was done, and a quiet day is a flat step', () => {
  const w = weekClimb({ trackers: [yes('a', { weeklyTarget: 5 }), yes('b')], logs: log({ 15: ['a', 'b'], 17: ['a'] }) }, THU);
  assert.deepEqual(w.days.map(d => d.ticks), [2, 0, 1, 0, 0, 0, 0]);
  assert.deepEqual(w.days.map(d => d.at), [2, 2, 3, 3, 3, 3, 3]);
  assert.deepEqual(w.days.map(d => d.state), ['past', 'past', 'past', 'today', 'ahead', 'ahead', 'ahead']);
  assert.equal(w.open, 2);
});

t('a counted tracker is a tick only once its day is done, as the coins see it', () => {
  const S = { trackers: [num('w', { dailyGoal: 8, weeklyTarget: 5, weeklyCoins: 5 })], logs: log({ 15: [['w', 7]], 16: [['w', 8]], 17: [['w', 9]] }) };
  const w = weekClimb(S, THU);
  assert.equal(w.at, 2);
  assert.equal(w.at, countWeekLogs(S.logs, 'w', THU, S.trackers[0]));
});

t('the top is what can still be met, and what it pays', () => {
  const S = { trackers: [yes('a', { weeklyTarget: 3, weeklyCoins: 20 }), yes('w', { weeklyTarget: 5, weeklyCoins: 5 })], logs: log({ 15: ['a'] }) };
  const w = weekClimb(S, THU);
  assert.deepEqual(w.coins, { can: 20, paid: 0, weeks: 1, of: 2 }, 'five days of w do not fit in the four that are left');
  assert.equal(w.target, 3, 'one done, two to go');
  assert.equal(weekClimb(S, '2027-03-17').coins.weeks, 2, 'the day before, they did');
});

t('today counts as a day left until it is ticked', () => {
  const trackers = [yes('a', { weeklyTarget: 4, weeklyCoins: 10 })];
  assert.equal(weekClimb({ trackers, logs: {} }, THU).coins.weeks, 1);
  assert.equal(weekClimb({ trackers, logs: {} }, '2027-03-19').coins.weeks, 0);
  assert.equal(weekClimb({ trackers, logs: log({ 18: ['a'] }) }, THU).coins.weeks, 1);
});

t('what is paid is what the app has paid, and the most a week can pay is capped', () => {
  let S = { trackers: [yes('a', { weeklyTarget: 1, weeklyCoins: 20 }), yes('b', { weeklyTarget: 2, weeklyCoins: 400 })], logs: {}, coins: 0 };
  assert.equal(weekClimb(S, THU).coins.can, 70);
  S = applyTick(S, { day: THU, trackerId: 'a', value: true, today: THU, now: 1 }).next;
  assert.equal(weekClimb(S, THU).coins.paid, 20);
  assert.equal(S.coins, 20, 'the same figure as the balance');
  S = applyTick(S, { day: THU, trackerId: 'a', value: false, today: THU, now: 2 }).next;
  assert.equal(weekClimb(S, THU).coins.paid, 0, 'and an untick takes it back');
});

t('every week met: the flight is at its top, and nothing more is asked for', () => {
  const w = weekClimb({ trackers: [yes('a', { weeklyTarget: 2 }), yes('b', { weeklyTarget: 1 })], logs: log({ 15: ['a', 'b'], 16: ['a'] }) }, THU);
  assert.equal(w.at, w.target);
  assert.equal(w.next, null);
  assert.equal(w.open, 2, 'they can still be ticked');
});

t('no weekly targets: every tracker every day, no prize, no coins', () => {
  const w = weekClimb({ trackers: [yes('a'), yes('b')], logs: log({ 15: ['a'], 18: ['a'] }) }, THU);
  assert.equal(w.target, 14);
  assert.equal(w.prize, false);
  assert.deepEqual(w.coins, { can: 0, paid: 0, weeks: 0, of: 0 });
  assert.equal(w.next.t.id, 'b');
  assert.equal(w.next.want, null);
});

t('nothing can be won any more: no prize is promised', () => {
  const w = weekClimb({ trackers: [yes('a', { weeklyTarget: 5, weeklyCoins: 20 })], logs: {} }, SUN);
  assert.equal(w.prize, false);
  assert.equal(w.coins.can, 0);
  assert.equal(w.next.t.id, 'a', 'it can still be ticked');
});

t('next: what can still be met first, a tick before a count, furthest behind first', () => {
  const S = { trackers: [
    yes('lost', { weeklyTarget: 7 }), num('steps', { weeklyTarget: 5, dailyGoal: 10000 }), yes('plain'),
    yes('gym', { weeklyTarget: 3 }), yes('read', { weeklyTarget: 5 }),
  ], logs: log({ 15: ['read', ['steps', 10000]], 18: [['steps', 7200]] }) };
  const pick = (skip = []) => weekClimb({ ...S, trackers: S.trackers.filter(x => !skip.includes(x.id)) }, THU).next;
  assert.equal(pick().t.id, 'read');
  assert.equal(pick(['read']).t.id, 'gym');
  const s = pick(['read', 'gym']);
  assert.deepEqual([s.t.id, s.value, s.goal, s.step], ['steps', 7200, 10000, 500]);
  assert.equal(pick(['read', 'gym', 'steps']).t.id, 'plain');
  assert.equal(pick(['read', 'gym', 'steps', 'plain']).t.id, 'lost');
});

t('a day already ticked ahead is not a day still free', () => {
  const S = { trackers: [yes('a', { weeklyTarget: 4 })], logs: log({ 19: ['a'] }) };
  const w = weekClimb(S, THU);
  assert.equal(w.next.have, 1);
  assert.equal(w.coins.weeks, 1);
  assert.equal(w.at, 0, 'the flight stands on what has happened');
  assert.equal(w.target, 3, 'and the top waits for the three that are left');
});

const box = { H: 236, base: 34, head: 94, face: 44, sunday: { base: 52, room: 58 } };
const flat = (w, o = box) => flightHeights(w, o);
const up = hs => hs.every((h, i) => !i || h >= hs[i - 1]);
t('a flight never falls, tops out at the sky, and leaves room for the figure and your face', () => {
  const weeks = [];
  for (const today of [MON, '2027-03-16', '2027-03-17', THU, '2027-03-19', '2027-03-20']) for (const target of [1, 3, 7]) for (let k = 0; k < 4; k++) {
    const trackers = Array.from({ length: [1, 2, 9, 20][k] }, (_, i) => yes(`t${i}`, { weeklyTarget: target }));
    const logs = Object.fromEntries(weekDays(today).keys.slice(0, weekDays(today).dow + 1).map(d => [d, Object.fromEntries(trackers.map(x => [x.id, true]))]));
    weeks.push(weekClimb({ trackers, logs }, today), weekClimb({ trackers, logs: {} }, today));
  }
  for (const w of weeks) {
    const hs = flat(w);
    assert.ok(up(hs), `falls: ${hs}`);
    assert.equal(hs[6], 236);
    assert.ok(hs[w.dow] + 44 <= (w.dow < 3 ? 236 - 94 : 236), `today's face has no room: ${hs} on ${w.dow}`);
    for (let i = 0; i < 3; i++) assert.ok(hs[i] <= 236 - 94, `under the figure: ${hs}`);
  }
});

t('on Sunday the flight is drawn low, and full only when every week is met', () => {
  const trackers = [yes('a', { weeklyTarget: 7 })];
  const all = d => Object.fromEntries(weekDays(SUN).keys.slice(0, d).map(k => [k, { a: true }]));
  assert.equal(flat(weekClimb({ trackers, logs: all(7) }, SUN))[6], 110);
  const six = flat(weekClimb({ trackers, logs: all(6) }, SUN));
  assert.ok(up(six) && six[6] === six[5] && six[6] < 110);
});

console.log(`weekClimb: ${n} checks passed`);
