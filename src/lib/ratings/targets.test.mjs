// Run: node src/lib/ratings/targets.test.mjs
//
// Changing what a tracker asks for, and what that does to the days already
// lived: nothing. The form says so ("Days before today keep the target they
// had"), and a rating other people see, and a league that pays for a climb,
// both hang on it. The edit (lib/trackers/edit.js) and the rating were each
// tested on their own and were wrong together: 28 days of 8,500 steps against
// 8,000, raised to 10,000, took a rating of 26 to 1, and lowering one did the
// opposite. So this joins them, on both sets of rules and on both sides.
//
// The same went for every other everyday change to what a day is judged by:
// removing the tracker (missed days read as kept: 1 to 26), the bar it fills
// itself in at (26 to 1), and a habit's budget (Health 42 to 16). They are
// here too, with a check that nothing writes one of them by another door.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { editTracker, weeklyTargetOf } from '../trackers/edit.js';
import { removeTracker, removedTrackers, saveDay } from '../trackers/past.js';
import { applyAutoLogs, linkTrackerToLifts, proposeAutoLogs, setAutoRule } from '../trackers/autoLog.js';
import { shareableView, stripWearableData } from '../wearables/strip.js';
import { setBudget, toCut, toQuit } from '../habits/cutdown.js';
import { addEvent, bornWith, makeEvent, removeEvent } from '../calendar/events.js';
import { addSpan, makeSpan, removeSpan } from '../calendar/spans.js';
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
/** Noon on a day where this runs. What is written goes by the local calendar, whose today may not be UTC's. */
const noon = i => { const [y, m, day] = d(i).split('-').map(Number); return new Date(y, m - 1, day, 12); };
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

// ── Removing it ──
{
  const all = S => climbNumbers(S, climb, { now: NOW }), gone = S => removeTracker(S, 's', NOW);
  const met = walker(8500, 8000), missed = walker(8500, 10000);
  eq(all(gone(missed)), all(missed), 'days that missed the target are not kept ones because it is gone');
  eq(all(gone(met)), all(met), 'days that met it stay, and stay in Health');
  eq(all(gone(ask(met, 10000))), all(met), 'whatever it had asked before');
  eq(all(gone(ask(missed, 8000))), all(missed), 'and lowering it first is no way round');
  eq(gone(met).removedTrackers.s, { type: 'number', category: 'fitness', dailyGoal: 8000, at: NOW }, 'what is kept: no name, no unit, no colour');
  ok(!JSON.stringify(gone(ask(met, 1)).removedTrackers).includes('Steps'));
  ok(gone(met).logs === met.logs, 'not one log is touched');
  eq(removeTracker({ ...met, logs: {} }, 's', NOW).removedTrackers, undefined, 'one with nothing on it leaves nothing');
  ok(removeTracker(met, 'nobody') === met);

  // Taken away before there were records: as it was treated then, so nobody's number falls today.
  const before = { ...missed, trackers: [] };
  ok(all(before).brain > 30 && all(before).fitness === 1);
  eq(all({ ...before, removedTrackers: { other: { type: 'number', dailyGoal: 5 } } }), all(before));

  // Put back, or made again: nothing twice.
  eq(all({ ...gone(met), trackers: met.trackers }), all(met), 'the same one back, with its record still there');
  eq(removedTrackers({ ...gone(met), trackers: met.trackers }), []);
  const again = { ...gone(met), trackers: [{ ...met.trackers[0], id: 's2' }], logs: Object.fromEntries(Object.entries(met.logs).map(([k, v]) => [k, { ...v, s2: 9000 }])) };
  eq(all(again), all(met), 'a new one like it, filled in over the same days');

  // Classic's day panel shows the trackers there are. Saving a day must not take the others' ticks with it.
  eq(saveDay({ s: 8500, a: true, b: true }, { a: true, c: 4 }, ['a', 'b', 'c']), { s: 8500, a: true, c: 4 }, 'b was cleared on the form; s is not on it');
  eq([saveDay(undefined, { a: 1 }, ['a']), saveDay({ a: 1 }, {}, ['a'])], [{ a: 1 }, {}]);

  // Two devices.
  const two = { ...met, trackers: [...met.trackers, { id: 'w', name: 'Water', type: 'number', category: 'social', dailyGoal: 8 }], logs: Object.fromEntries(Object.entries(met.logs).map(([k, v]) => [k, { ...v, w: 3 }])) }, was = all(two);
  for (const [a, b, what, left] of [
    [removeTracker(two, 's', NOW), removeTracker(two, 'w', NOW), 'one removes each', []],
    [removeTracker(two, 's', NOW), removeTracker(two, 's', NOW - 5), 'both remove the same one', ['w']],
    [removeTracker(two, 's', NOW), ask(two, 20000), 'one removes it, the other changes it', ['s', 'w']],
    [removeTracker(two, 's', NOW), { ...two, coins: 3 }, 'one removes it, the other does something else', ['w']],
  ]) for (const [x, y] of [[a, b], [b, a]]) for (const tieBreak of ['local', 'remote']) {
    const S = mergeState(two, x, y, { tieBreak }).state;
    eq([S.trackers.map(t => t.id).sort(), all(S)], [left, was], what);
  }
  // A copy with no common ancestor brings it back. The record steps aside.
  const back = mergeState({}, two, removeTracker(two, 's', NOW), { tieBreak: 'remote' }).state;
  eq([back.trackers.length, all(back)], [2, was]);
}

// ── The bar it fills itself in at ──
// A yes or no tracker on a steps rule. The phone counted 8,500; what ticked the
// day matters, because a day only a band could have ticked never counts (item 124).
{
  const RATES = { ...RULES, 'the new rules': S => climbNumbers(S, climb, { now: NOW }) };
  const auto = (bar, phone = 8500, band = null) => {
    const keys = Array.from({ length: 28 }, (_, i) => d(i + 1)), on = f => Object.fromEntries(keys.map(k => [k, f(k)]));
    return { trackers: [{ id: 's', name: 'Walk', type: 'boolean', category: 'fitness', auto: { source: 'steps', threshold: bar } }], logs: on(() => ({ s: true })), logsAuto: on(() => ({ s: 'steps' })),
      burnLog: on(k => [{ id: 'ah-' + k, label: `${phone} steps`, steps: phone, kcal: 0 }]), ...(band ? { vitalsLog: on(() => ({ stepsWhoop: band })) } : {}) };
  };
  const bar = (S, n, ago = 0) => setAutoRule(S, 's', n == null ? null : { source: 'steps', threshold: n }, { now: noon(ago) });
  for (const [which, rate] of Object.entries(RATES)) {
    const phone = auto(8000), banded = auto(8000, 4000, 11000), high = rate(phone), low = rate(banded);
    ok(high.fitness > low.fitness + 5, `${which}: it matters which ticked it (${high.fitness} and ${low.fitness})`);
    for (const [what, f] of Object.entries({ raised: S => bar(S, 10000), lowered: S => bar(S, 3000), 'twice in a day': S => bar(bar(S, 10000), 12000), 'switched off': S => bar(S, null), 'given to another source': S => setAutoRule(S, 's', { source: 'sleep', threshold: 7 }, { now: noon(0) }), 'handed to Lifts': S => linkTrackerToLifts(S, 's', { now: noon(0) }) })) {
      eq(rate(f(phone)), high, `${which}: ${what}, the phone's days still count`);
      eq(rate(f(banded)), low, `${which}: ${what}, a band's days still do not`);
    }
    // Changed five days ago and again today. Nothing was ticked in between: the bar was out of reach, or there was none.
    const rest = S => ({ ...S, logs: Object.fromEntries(Object.entries(S.logs).filter(([k]) => k < d(5))) });
    for (const [what, f] of Object.entries({ 'raised, then lowered': S => bar(bar(S, 10000, 5), 3000), 'off, then on again': S => bar(bar(S, null, 5), 2000) })) {
      eq([rate(f(rest(phone))), rate(f(rest(banded)))], [rate(rest(phone)), rate(rest(banded))], `${which}: ${what}`);
    }
  }
  // The day it is switched off, too: that tick was the rule's as well.
  for (const [phone, band, counts] of [[8500, null, true], [4000, 11000, false]]) {
    const S = auto(8000, phone, band), now = { ...S, logs: { [TODAY]: { s: true } }, logsAuto: { [TODAY]: { s: 'steps' } }, burnLog: { [TODAY]: [{ id: 'ah', label: 'x', steps: phone, kcal: 0 }] } };
    for (const f of [x => bar(x, null), x => removeTracker(bar(x, null), 's', NOW)]) eq(daysOf(f(now), {}, { first: d(3), last: TODAY }).get(TODAY)?.fitness > 0, counts, 'today');
  }
  // Removed: a band's ticks do not become the person's own.
  const all = RATES['the new rules'];
  for (const S of [auto(8000), auto(8000, 4000, 11000), bar(auto(8000), 12000)]) eq(all(removeTracker(S, 's', NOW)), all(S), 'removed');
  eq(Object.keys(shareableView(removeTracker(auto(8000, 4000, 11000), 's', NOW)).logs).length, 0, 'nor on the page friends see');
  eq(Object.keys(stripWearableData(bar(auto(8000), 12000)).logs || {}).length, 28, 'and deleting a band’s data leaves what the phone ticked');

  // Lowering it fills in the last fortnight on the calendar. Those days were not reached under the bar they had.
  const empty = { ...auto(10000), logs: {}, logsAuto: {} }, eased = bar(empty, 8000), filled = applyAutoLogs(eased, proposeAutoLogs(eased, { now: noon(0) }), { now: noon(0) });
  ok(Object.keys(filled.logs).length > 10);
  eq(all(filled).fitness, all(empty).fitness, 'so they do not count');
  // A first rule has no bar before it: what it fills in counts, as it always has.
  const first = { ...empty, trackers: [{ id: 's', name: 'Walk', type: 'boolean', category: 'fitness' }] }, ruled = setAutoRule(first, 's', { source: 'steps', threshold: 8000 }, { now: noon(0) }), done = applyAutoLogs(ruled, proposeAutoLogs(ruled, { now: noon(0) }), { now: noon(0) });
  eq(ruled.trackers[0].earlier, undefined); ok(all(done).fitness > all(first).fitness);
  // Nothing changed is nothing written.
  ok(bar(auto(8000), 8000) !== null && (S => bar(S, 8000) === S)(auto(8000)));
  eq([bar(auto(8000), null).trackers[0].autoOff, bar(auto(8000), null).trackers[0].auto, bar(bar(auto(8000), null), 9000).trackers[0].autoOff], [true, undefined, undefined]);
}

// ── A habit's budget, and whether it has one ──
{
  const at = i => NOW - i * 864e5, here = i => noon(i).getTime(), wide7 = newClimb({ from: d(70) }), rate = h => climbNumbers({ habits: [h] }, wide7, { now: NOW }).fitness;
  // Three days in every week of nine: over a budget of one, inside three.
  const uses = Array.from({ length: 63 }, (_, i) => d(i + 1)).filter(k => (Date.parse(k) / 864e5 + 3) % 7 < 3).sort();
  const habit = (max, over = {}) => ({ id: 'h', kind: 'cut', startTime: at(68), addedAt: at(68), budget: { max, per: 'week' }, budgetSince: d(66), useDays: uses, runs: [], ...over });
  const three = habit(3), one = habit(1), was3 = rate(three), was1 = rate(one);
  ok(was3 > was1 + 10, `the budget matters (${was3} and ${was1})`);
  // Today is not finished, so not one day has been lived under the new one yet.
  eq(rate(setBudget(three, { max: 1, per: 'week' }, here(0))), was3, 'made stricter, the days behind it stand');
  eq(rate(setBudget(one, { max: 7, per: 'week' }, here(0))), was1, 'made easier, none is handed out');
  eq(rate(setBudget(three, { max: 3, per: 'month' }, here(0))), was3, 'by the month instead');
  eq([rate(toQuit(three, here(0))), rate(toQuit(one, here(0)))], [was3, was1], 'made a Quit habit');
  eq(rate(setBudget(setBudget(three, { max: 0, per: 'week' }, here(0)), { max: 7, per: 'week' }, here(0))), was3, 'twice in a day');
  const quit = { id: 'q', kind: 'quit', startTime: at(20), addedAt: at(68), runs: [{ start: at(68), end: at(20) }] };
  eq(rate(toCut(quit, { max: 0, per: 'week' }, here(0))), rate(quit), 'given a budget');
  // Changed three weeks ago: each stretch by its own.
  const then = setBudget(three, { max: 1, per: 'week' }, here(21));
  ok(rate(then) < was3 && rate(then) > was1, 'and from then on, by the new one');
  eq(setBudget(three, { max: 3, per: 'week' }), three, 'the same budget is no change');
  eq(setBudget(three, { max: 1, per: 'week' }, here(0)).earlier, [{ to: d(1), kind: 'cut', max: 3, per: 'week' }]);
}

// ── An event that becomes several days, or one again, was added when it was added ──
{
  const born = NOW - 9 * 864e5, S0 = addEvent({}, '2027-05-01', { ...makeEvent({ title: 'Away' }), id: 'ev_a', createdAt: born });
  const days = S => [...daysOf(S, {}, { first: d(30), last: TODAY }).keys()];
  const span = bornWith(makeSpan({ title: 'Away', start: '2027-05-01', end: '2027-05-04' }), S0.calendarEvents['2027-05-01'][0]);
  const S1 = removeEvent(addSpan(S0, span), '2027-05-01', 'ev_a');
  eq([days(S0), days(S1)], [[d(9)], [d(9)]]);
  const S2 = removeSpan(addEvent(S1, '2027-05-01', bornWith(makeEvent({ title: 'Away' }), S1.calendarSpans[0])), span.id);
  eq(days(S2), [d(9)]);
  ok(Math.abs(bornWith(makeEvent({ title: 'New' }), undefined).createdAt - Date.now()) < 5000, 'a new one is added now');
}

// ── One door ──
// A target, a rule or a budget written straight on, or a tracker filtered out
// of the list, forgets what the days behind it were judged by. Classic's own
// target box did exactly that. Each has one function that remembers.
{
  const files = dir => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [p]; });
  const DOORS = [
    ['a daily target', /\{\s*\.\.\.(t|x|tracker)\b[^}]*\bdailyGoal\b\s*[:,}]/, 'editTracker (lib/trackers/edit.js)', ['src/lib/trackers/edit.js']],
    ['an auto-fill rule', /\{\s*\.\.\.(t|x|rest|tracker)\b[^}]*\bauto\b\s*:/, 'setAutoRule (lib/trackers/autoLog.js)', [
      'src/lib/trackers/past.js',
      'src/components/track/AutoFillModal.jsx',      // the preview, on a copy that is thrown away
      'src/lib/ratings/todayLine.js',                // a view
    ]],
    ['a tracker removed', /\btrackers\s*:(?!\s*\[\])[^,;\n]*\.filter\(/, 'removeTracker (lib/trackers/past.js)', [
      'src/lib/trackers/past.js', 'src/lib/ratings/todayLine.js',
    ]],
    ['a habit’s budget', /\{\s*\.\.\.(h|data|habit)\b[^}]*\bbudget\b\s*[:,}]/, 'setBudget (lib/habits/cutdown.js)', ['src/lib/habits/cutdown.js']],
  ];
  for (const [what, writes, use, allowed] of DOORS) {
    const found = files(join(root, 'src')).filter(f => /\.(jsx?|mjs)$/.test(f) && !/\.test\.mjs$/.test(f))
      .map(f => [relative(root, f), readFileSync(f, 'utf8')]).filter(([rel, text]) => !allowed.includes(rel) && writes.test(text)).map(([rel]) => rel);
    eq(found, [], `${what} is written by another door: use ${use}`);
  }
}

console.log(`changing what a day is judged by: ${n} checks passed`);
