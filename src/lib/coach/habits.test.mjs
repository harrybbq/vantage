// node src/lib/coach/habits.test.mjs — what the coach, the hub and the honours say about a habit is true (Dec 2026).
import assert from 'node:assert/strict';
import { _internal, allInsights } from './heuristics.js';
import { buildSnapshot } from './snapshot.js';
import { buildPatternSnapshot } from './patterns.js';
import { slipsByWeek, longestRunMs, habitElapsed } from '../habits/progress.js';
import { towards } from '../habits/road.js';
import { VISIONS } from '../visions/definitions.js';
import { applyRelapse } from '../habits/relapse.js';
import { isoDay, addDays } from '../habits/cutdown.js';

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };
const D = 86400000, now = Date.now();
const ms = (d, c, a) => ({ id: 'm' + d, label: `${d} days`, duration: d * D, coins: c, awarded: !!a });
const quit = (o = {}) => ({ id: 'q', name: 'Vaping', startTime: now - 5 * D, relapseCount: 0, strikeTimes: [], milestones: [ms(7, 20)], ...o });
const back = (...days) => { let end = now - 5 * D; return days.map(len => { const r = { start: end - len * D, end }; end = r.start; return r; }).reverse(); };
const S = (...habits) => ({ habits, trackers: [], achievements: [], holidays: [], shopItems: [], logs: {}, coins: 0, coinHistory: [], profile: { name: 'Sam' } });
const say = (s, id) => allInsights(s).find(i => i.id.startsWith(id));

t('three runs of 40 days average 40, not 5', () => {
  const h = quit({ runs: back(40, 40, 40), relapseCount: 3 });
  assert.equal(_internal.habitDanger(h).avgRun, 40);
  assert.equal(buildSnapshot(S(h)).habits[0].avg_run_days, 40);
  assert.equal(buildPatternSnapshot(S(h)).habits[0].average_run_days, 40);
  assert.equal(say(S(h), 'habit-risk'), undefined, 'day 5 is nowhere near 40: nothing to warn about');
});
t('no run kept, no average claimed', () => {
  const h = quit({ relapseCount: 6 });
  assert.equal(buildSnapshot(S(h)).habits[0].avg_run_days, null);
  assert.equal(say(S(h), 'habit-risk'), undefined);
});
t('the warning comes near the length their runs have really been, and says that length', () => {
  const near = S(quit({ runs: back(5, 6, 4), relapseCount: 3 }));
  assert.match(say(near, 'habit-risk').body, /averaged 5 days, and this is day 5/);
  assert.equal(say(S(quit({ runs: back(5), relapseCount: 1 })), 'habit-risk'), undefined, 'one run is not a pattern');
});
t('a personal best is a run longer than every kept one', () => {
  const h = o => quit({ startTime: now - 30 * D, runs: [{ start: now - 60 * D, end: now - 30 * D - 20 * D }, { start: now - 50 * D, end: now - 30 * D }], relapseCount: 2, ...o });
  assert.match(say(S(h()), 'habit-pb').body, /before this was 20 days, and this is day 30/);
  assert.equal(say(S(h({ startTime: now - 12 * D })), 'habit-pb'), undefined);
});
t('a budget is spoken of as a budget', () => {
  const c = { id: 'c', name: 'Takeaways', kind: 'cut', budget: { max: 2, per: 'week' }, budgetSince: addDays(isoDay(), -30), startTime: now - 30 * D, relapseCount: 0, useDays: [1, 8, 15, 22, 29].map(d => addDays(isoDay(), -d)), milestones: [] };
  const i = say(S(c), 'habit-week');
  assert.match(i.title, /weeks on budget with "Takeaways"/); assert.doesNotMatch(i.body, /clean/);
  assert.equal(buildSnapshot(S(c)).habits[0].kind, 'cut_down');
  assert.equal(buildSnapshot(S(quit())).habits[0].kind, undefined);
});
t('a finished habit is left alone by the coach', () => {
  const s = S(quit({ startTime: now - 400 * D, finishedAt: now }), quit({ id: 'b', name: 'Sugar' }));
  assert.deepEqual(buildSnapshot(s).habits.map(h => h.id), ['b']);
  assert.deepEqual(buildPatternSnapshot(s).habits.map(h => h.id), ['b']);
});
t('the 13-week chart remembers every slip', () => {
  let s = S(quit({ startTime: now - 85 * D }));
  for (let i = 7; i >= 1; i--) s = applyRelapse(s, 'q', now - i * 11 * D);
  assert.equal(s.habits[0].strikeTimes.length < 7, true, 'the strike list forgets, by design');
  const w = slipsByWeek(s.habits, now);
  assert.equal(w.length, 13); assert.equal(w.reduce((a, b) => a + b, 0), 7);
  assert.equal(slipsByWeek([null, {}, quit()], now).reduce((a, b) => a + b, 0), 0);
  assert.equal(Math.round(longestRunMs(s.habits, now) / D), 11, 'and the longest run is the longest, not the current one');
  assert.equal(longestRunMs([quit({ runs: back(40), relapseCount: 1 })], now), 40 * D);
});
t('nothing on the hub runs out: past their own ladder it names the road’s next step', () => {
  const h = quit({ startTime: now - 40 * D, milestones: [ms(7, 20, true)] });
  const r = towards(h, habitElapsed(h, now));
  assert.equal(r.target.label, '2 months'); assert.equal(Math.round(r.pct), 67);
  assert.equal(buildPatternSnapshot(S(h)).habits[0].next_milestone.label, '2 months');
  assert.deepEqual(towards(quit({ milestones: [] }), D), { target: null, pct: 0 });
});
t('honours: a stop date in the past earns from the day it was added', () => {
  const met = (h, id) => VISIONS.find(v => v.id === id).check(S(h));
  assert.equal(met(quit({ startTime: now - 400 * D }), 'streak-365'), true, 'as ever, without addedAt');
  const claimed = quit({ startTime: now - 400 * D, addedAt: now - 8 * D });
  assert.deepEqual(['streak-7', 'streak-30', 'streak-365'].map(i => met(claimed, i)), [true, false, false]);
  assert.match(VISIONS.find(v => v.id === 'streak-30').desc, /clean, or on budget/);
});
console.log(`habits in the coach, the hub and the honours: ${n} tests passed`);
