// Run: node src/lib/ratings/targets.test.mjs
//
// Changing what a tracker asks for, and what that does to the days already
// lived: nothing. The form says so ("Days before today keep the target they
// had"), and a rating other people see, and a league that pays for a climb,
// both hang on it. The edit (lib/trackers/edit.js) and the rating were each
// tested on their own and were wrong together: 28 days of 8,500 steps against
// 8,000, raised to 10,000, took a rating of 26 to 1, and lowering one did the
// opposite. So this joins them, on both sets of rules and on both sides.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { editTracker, weeklyTargetOf } from '../trackers/edit.js';
import { applyTick } from '../trackers/tick.js';
import { mergeState } from '../state/merge.js';
import { countWeekLogs } from '../../utils/helpers.js';
import { weekClimb } from '../hub/weekClimb.js';
import { lookPreview } from '../design/lookPreview.js';
import { deriveRatings } from './derive.js';
import { todayLines } from './todayLine.js';
import { LIMITS, addDays, climbNumbers, dayOf, daysOf, earlierOf, mondayOf, newClimb } from './rules.js';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const server = createRequire(import.meta.url)(join(root, 'netlify/lib/recompute.js'));

let n = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const ok = (v, m) => { assert.ok(v, m); n++; };

// The old rules read the clock themselves, so this uses the real day.
const NOW = Date.now(), TODAY = dayOf(NOW), d = i => addDays(TODAY, -i);
/** 28 days of the same amount, up to yesterday. */
const walker = (amount, dailyGoal, over = {}) => ({
  trackers: [{ id: 's', name: 'Steps', type: 'number', unit: 'steps', category: 'fitness', dailyGoal, weeklyTarget: 5, weeklyCoins: 10 }],
  logs: Object.fromEntries(Array.from({ length: 28 }, (_, i) => [d(i + 1), { s: amount }])), ...over,
});
const ask = (S, dailyGoal, today = TODAY) => editTracker(S, 's', { dailyGoal: String(dailyGoal) }, { today });
const climb = newClimb({ from: d(40) });
const RULES = {
  'the new rules': S => climbNumbers(S, climb, { now: NOW }),
  'the old rules, in the app': S => { const { computedAt: _at, ...r } = deriveRatings(S); return r; },
  'the old rules, on the server': S => server.deriveRatings(server.boundedState(S)),
};
const wide = r => ({ fitness: r.fitness, ovr: r.ovr });

for (const [which, rate] of Object.entries(RULES)) {
  const met = walker(8500, 8000), missed = walker(8500, 10000), high = wide(rate(met)), low = wide(rate(missed));
  ok(high.fitness > low.fitness + 5, `${which}: the target matters (${high.fitness} and ${low.fitness})`);
  eq(wide(rate(ask(met, 10000))), high, `${which}: raised, the days that met it still did`);
  eq(wide(rate(ask(missed, 8000))), low, `${which}: lowered, the days that missed it still did`);
  eq(wide(rate(ask(met, ''))), high, `${which}: no target any more`);
  eq(wide(rate(ask(missed, ''))), low, `${which}: and that is no way round it`);
  eq(wide(rate(ask(ask(met, 10000), 12000))), high, `${which}: twice in a day`);

  // Raised ten days ago and lowered today: three stretches, each by its own.
  // (A day that misses is written as 100 steps, not none: the old rules give something for a day with any amount.)
  const twice = ask(ask(met, 10000, d(10)), 6000);
  const between = { ...met, logs: Object.fromEntries(Object.entries(met.logs).map(([k, v]) => [k, k < d(10) ? v : { s: 100 }])) };
  eq(wide(rate(twice)), wide(rate(between)), `${which}: changed twice, the ten days between are judged by the target between`);

  // Today is judged by the new one.
  const on = (S, s) => ({ ...S, logs: { ...S.logs, [TODAY]: { s } } });
  eq(wide(rate(on(ask(met, 10000), 8500))), wide(rate(on(met, 100))), `${which}: 8,500 today does not meet 10,000`);
  eq(wide(rate(on(ask(missed, 8000), 8500))), wide(rate(on(missed, 10000))), `${which}: and does meet 8,000`);

  // Any other change to it leaves the number alone.
  eq(wide(rate(editTracker(met, 's', { name: 'Daily walk', unit: 'st', weeklyTarget: '2' }, { today: TODAY }))), high, `${which}: a name, a unit, days a week`);
}

// ── Two devices ──
// Both start from the same state; whichever saves second merges the other's in.
{
  const base = walker(8500, 8000), before = wide(climbNumbers(base, climb, { now: NOW }));
  const phone = ask(base, 10000, d(3)), desktop = editTracker(base, 's', { name: 'Daily walk', weeklyTarget: '3' }, { today: TODAY }), lower = ask(base, 6000);
  const both = (what, a, b, opts) => {
    for (const [first, second] of [[a, b], [b, a]]) {
      const S = mergeState(base, first, second, opts).state;
      const days = daysOf(S, {}, { first: d(40), last: TODAY });
      ok(Array.from({ length: 25 }, (_, i) => d(i + 4)).every(k => days.get(k)?.fitness > 0), `${what}: every day before the first change is as it was`);
      ok(climbNumbers(S, climb, { now: NOW }).fitness >= before.fitness - 3, `${what}: no cliff`);
    }
  };
  both('one changes the target, the other the name and the week', phone, desktop);
  both('both change the target', phone, lower);
  both('one of them a copy from an earlier session', phone, desktop, { tieBreak: 'remote' });
  eq(mergeState(base, desktop, phone).state.trackers[0].dailyGoal, 10000);

  // The other way: two devices are not a way to be handed days.
  const missed = walker(8500, 10000), none = wide(climbNumbers(missed, climb, { now: NOW }));
  for (const [a, b] of [[ask(missed, 8000), ask(missed, 6000)], [ask(missed, 6000), ask(missed, 8000)]]) eq(wide(climbNumbers(mergeState(missed, a, b).state, climb, { now: NOW })), none, 'both lower it, nothing is handed out');
  eq(wide(climbNumbers(mergeState({}, ask(missed, 8000), missed, { tieBreak: 'remote' }).state, climb, { now: NOW })), none, 'nor with no common copy to go by');
}

// ── The week: the coins, the Hub's steps and the small drawings count the same days ──
{
  const thu = '2027-03-18', logs = { '2027-03-15': { s: 8500 }, '2027-03-16': { s: 8200 }, '2027-03-17': { s: 100 }, [thu]: { s: 8500 } };
  const S = editTracker({ ...walker(0, 8000), logs }, 's', { dailyGoal: '10000' }, { today: thu }), t = S.trackers[0];
  const w = weekClimb(S, thu), look = lookPreview(S, thu, new Date(2027, 2, 18, 12).getTime());
  eq(countWeekLogs(S.logs, 's', thu, t), 2, 'raised on Thursday: Monday and Tuesday stand');
  eq(w.days.map(x => x.ticks), [1, 1, 0, 0, 0, 0, 0], 'the same two on the Hub, and not today');
  eq(w.next.have, 2);
  eq(look.week.map(x => x.up), [1, 1, 0, 0, 0, 0, 0], 'and in the drawings of it');

  // Days a week, for a week that is over: what that week asked.
  const old = { ...walker(0, null), coins: 0, coinHistory: [], streaks: {}, logs: { '2027-03-08': { s: 1 }, '2027-03-09': { s: 1 } } };
  const eased = editTracker(old, 's', { weeklyTarget: '2' }, { today: thu }), e = eased.trackers[0];
  eq([weeklyTargetOf(e, '2027-03-08'), weeklyTargetOf(e, '2027-03-14'), weeklyTargetOf(e, '2027-03-15'), weeklyTargetOf(e, thu), weeklyTargetOf(e, '2027-03-29')], [5, 5, 2, 2, 2], 'to its Sunday');
  const tick = (St, day, v = 1) => applyTick(St, { day, trackerId: 's', value: v, today: thu, now: 1 });
  eq(tick(eased, '2027-03-10').next.coins, 0, 'lowering it does not pay for a week that asked for five');
  eq(tick(tick(eased, '2027-03-15').next, '2027-03-16').next.coins, 10, 'this week pays at two');
  const added = editTracker({ ...old, trackers: [{ ...old.trackers[0], weeklyTarget: null }] }, 's', { weeklyTarget: '1' }, { today: thu });
  eq(tick(added, '2027-03-10').next.coins, 0, 'nor does giving it a target');
  const raised = editTracker({ ...old, trackers: [{ ...old.trackers[0], weeklyTarget: 3 }] }, 's', { weeklyTarget: '6' }, { today: thu });
  const paid = tick(raised, '2027-03-10');
  eq([paid.next.coins, paid.next.coinHistory[0].label], [10, 'Steps weekly goal (3x)'], 'a day added late to a week that asked for three still completes it');
  eq(tick(paid.next, '2027-03-10', 0).next.coins, 0, 'and taking it away again gives the coins back');
  eq(weeklyTargetOf({ weeklyTarget: 4 }, thu), 4, 'a tracker never changed is as it always was');
}

// ── A goal linked to it, in the lines under the numbers ──
{
  const goal = { id: 'g', name: 'Walk every day', createdAt: NOW - 60 * 864e5, link: { trackerId: 's', mode: 'count', count: 25, since: NOW - 40 * 864e5 } };
  const other = { id: 'h', name: 'Something else', createdAt: NOW - 60 * 864e5 };
  const line = S => { const l = todayLines({ S: { ...S, achievements: [other, goal], ratingClimb: climb, logs: { ...S.logs, [TODAY]: { s: 20000 } } }, today: TODAY, friends: [] }).brain; return (l.more || l).action?.goalId; };
  eq(line(walker(8500, 8000)), 'g', '28 days of 25: ready to finish');
  eq(line(ask(walker(8500, 8000), 10000)), 'g', 'and still ready once the target is raised');
  eq(line(ask(walker(8500, 10000), 8000)), 'h', 'and not made ready by lowering it');
}

// ── Whatever is on the tracker ──
{
  const t = { earlier: [{ to: '2026-12-09', dailyGoal: 9 }, null, 'x', { to: '2026-12-01', dailyGoal: { a: 1 } }, { to: '2026-02-31', dailyGoal: 1 }, { to: ['2026-12-05'], dailyGoal: 1 }, { dailyGoal: 3 }] };
  eq(earlierOf(t), [{ to: '2026-12-01', dailyGoal: undefined }, { to: '2026-12-09', dailyGoal: 9 }], 'only what can be read, in order');
  eq(earlierOf(t, '2026-12-05').length, 1, 'only what a day asked about can fall under');
  eq([earlierOf({}), earlierOf({ earlier: 'x' }), earlierOf(null), earlierOf(t, '2027-01-01')], [undefined, undefined, undefined, undefined]);
  const many = Array.from({ length: 50_000 }, (_, i) => ({ to: d(i % 300), dailyGoal: i }));
  eq(earlierOf({ earlier: many }).length, LIMITS.changes);
  const S = { trackers: Array.from({ length: 200 }, (_, i) => ({ id: 't' + i, type: 'number', category: 'fitness', dailyGoal: 5, earlier: many.slice(0, 5000) })), logs: Object.fromEntries(Array.from({ length: 400 }, (_, i) => [d(i), Object.fromEntries(Array.from({ length: 200 }, (_x, k) => ['t' + k, 1]))])) };
  for (const [which, rate] of Object.entries(RULES)) { if (which.includes('app')) continue; const t0 = performance.now(); rate(S); const took = performance.now() - t0; ok(took < 2500, `${which}: a million changes took ${Math.round(took)} ms`); }
}

// ── One door ──
// A target written straight onto a tracker forgets the one it had. Classic's
// own box did exactly that. New trackers are made with one; after that it is
// editTracker's to change.
{
  const files = dir => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [p]; });
  const found = [];
  for (const f of files(join(root, 'src'))) {
    if (!/\.(jsx?|mjs)$/.test(f) || /\.test\.mjs$/.test(f)) continue;
    const rel = relative(root, f);
    if (rel === 'src/lib/trackers/edit.js') continue;
    if (/\{\s*\.\.\.(t|x|tracker)\b[^}]*\bdailyGoal\b\s*[:,}]/.test(readFileSync(f, 'utf8'))) found.push(rel);
  }
  eq(found, [], 'use editTracker (lib/trackers/edit.js)');
}

console.log(`a tracker’s target and the rating: ${n} checks passed`);
