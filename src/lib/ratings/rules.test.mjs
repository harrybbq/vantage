// Run: node src/lib/ratings/rules.test.mjs
//
// The rating's rules, one by one (docs/RANKING_SYSTEM.md). The shape of a
// whole climb is in ladder.test.mjs; the server, and the day the rules
// changed, in netlify/lib/recompute.test.mjs.
import assert from 'node:assert/strict';
import {
  PAY, RULES_V, NUMBER_FULL, OVR_FULL, START_CAP, addDays, cleanClimb, climbBreakdown, climbNumbers, climbOf, climbPoints,
  dayOf, daysOf, earned, fromCreation, goalCredit, goalDays, isDay, keptDays, mondayOf, newClimb, numbersFrom, ovrPoints, pointsFor, startClimb, toNumber,
} from './rules.js';
import { RATING_IDS } from './names.js';
import { todayLines } from './todayLine.js';
import { adoptRating, withFoodDay } from './adopt.js';
import { categoryProfile, goalCreditHelp, nextStep } from './profile.js';
import { meaningfulEvidence, looksLikeFactoryDefault } from '../state/meaningful.js';
import { DEFAULT_STATE } from '../../data/initialState.js';

let n = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const ok = (c, m) => { assert.ok(c, m); n++; };
const DAY = 86_400_000, HOUR = 3_600_000;
const NOW = Date.parse('2026-12-17T15:00:00Z');                 // a Thursday
const TODAY = '2026-12-17', d = i => addDays(TODAY, -i), at = (i, h = 15) => Date.parse(`${d(i)}T00:00:00Z`) + h * HOUR;
const climb = { ...newClimb({ from: d(30) }) };
/** Points since `climb` began: [Track, Health, Social]. */
const pts = (S, server = {}, opts = {}) => { const p = climbPoints(S, opts.climb || climb, { server, now: NOW, ...opts }); return RATING_IDS.map(id => Math.round(p[id] * 1000) / 1000); };
const tr = (id, category, more = {}) => ({ id, category, type: 'boolean', ...more });
const third = 0.667;

// ── Days ──
eq(dayOf(NOW), TODAY);
eq([mondayOf(TODAY), mondayOf('2026-12-14'), mondayOf('2026-12-20'), mondayOf('1970-01-05')], ['2026-12-14', '2026-12-14', '2026-12-14', '1970-01-05']);
eq(addDays('2026-10-25', 1), '2026-10-26', 'the clocks going back is still one day');
eq([isDay('2026-02-30'), isDay('20260101'), isDay(null), isDay('2026-02-28')], [false, false, false, true]);

// ── Track: any tracker, with or without a category ──
for (const c of ['brain', 'general', 'finance', undefined, 'something new']) eq(pts({ trackers: [tr('a', c)], logs: { [d(1)]: { a: true } } }), [1, 0, 0], `a ${c} tick is a day of Track`);
eq(pts({ trackers: [tr('a'), tr('b'), tr('c')], logs: { [d(1)]: { a: true, b: true, c: true } } }), [1, 0, 0], 'a day pays once, however many');
eq(pts({ trackers: [tr('a')], logs: { [d(1)]: { a: false }, [d(2)]: { a: 0 }, [d(3)]: {} } }), [0, 0, 0]);
eq(pts({ trackers: [tr('w', undefined, { type: 'number', dailyGoal: 8 })], logs: { [d(1)]: { w: 6 }, [d(2)]: { w: 8 } } }), [1, 0, 0], 'a daily target has to be met');
eq(pts({ trackers: [], logs: { [d(1)]: { gone: true }, [d(2)]: { gone: 4 }, [d(3)]: { gone: 0 } } }), [2, 0, 0], 'a deleted tracker’s days are still days');
// An event or a trip: the day it was ADDED.
eq(pts({ calendarEvents: { '2027-06-01': [{ createdAt: at(2) }, { createdAt: at(2) }], '2027-06-02': [{ createdAt: at(5) }, {}] }, calendarSpans: [{ createdAt: at(7) }], holidays: [{ id: 'h' + at(9) }, { id: 'h7' }, { id: null }] }), [4, 0, 0]);
eq(pts({ trackers: [tr('a')], logs: { [d(2)]: { a: true } }, calendarEvents: { x: [{ createdAt: at(2) }] } }), [1, 0, 0], 'a tick and an event the same day are one day');

// ── A Health or Social tick is shared, and never on top of a better day ──
eq(pts({ trackers: [tr('gym', 'fitness')], logs: { [d(1)]: { gym: true } } }), [third, third, 0]);
eq(pts({ trackers: [tr('call', 'social')], logs: { [d(1)]: { call: true } } }), [third, 0, third]);
eq(pts({ trackers: [tr('gym', 'fitness'), tr('read', 'brain')], logs: { [d(1)]: { gym: true, read: true } } }), [1, third, 0], 'Track takes the better of the two');
eq(pts({ trackers: [tr('gym', 'fitness')], logs: { [d(1)]: { gym: true } }, vitalsLog: { [d(1)]: { weight: 80 } } }), [third, 1, 0]);

// ── Health ──
eq(pts({}, { food: [d(1), d(2)] }), [0, 2, 0], 'any food logged, on target or not');
eq(pts({ vitalsLog: { [d(1)]: { weight: 80 }, [d(2)]: { sleep: 7 }, [d(3)]: { rhr: 55 }, [d(4)]: { weight: null }, [d(5)]: {} } }), [0, 3, 0]);
eq(pts({ burnLog: { [d(1)]: [{ id: 'm1', kcal: 300 }], [d(2)]: [{ id: 'm1', kcal: 0 }], [d(3)]: [] } }), [0, 1, 0]);
eq(pts({ lifts: { sessions: [{ date: d(1) }, { date: d(1) }, { date: d(4) }, null] } }), [0, 2, 0], 'a gym session');
eq(pts({ vitalsLog: { [d(1)]: { weight: 80 } }, burnLog: { [d(1)]: [{ kcal: 300 }] }, lifts: { sessions: [{ date: d(1) }] } }, { food: [d(1)] }), [0, 1, 0], 'all of it on one day is one day');
// WHOOP and Oura readings never move a number other people see (item 124).
eq(pts({ vitalsLog: { [d(1)]: { sleep: 7, rhr: 50, recovery: 60 } }, burnLog: { [d(2)]: [{ id: 'whoop-1', kcal: 500 }] }, trackers: [tr('s', 'fitness', { auto: { source: 'sleep' } })], logs: { [d(1)]: { s: true } }, logsAuto: { [d(1)]: { s: 'sleep' } } }), [0, 0, 0]);

// ── Food, a tick and a message each move the right number ──
{
  const S = { trackers: [tr('read')], logs: {} }, start = climbNumbers(S, climb, { server: {}, now: NOW });
  eq([start.brain, start.fitness, start.social, start.ovr], [1, 1, 1, 1]);
  const moved = (S1, server) => { const r = climbNumbers(S1, climb, { server, now: NOW }); return RATING_IDS.filter(id => r[id] > start[id]).concat(r.ovr > start.ovr ? ['ovr'] : []); };
  eq(moved({ ...S, logs: { [TODAY]: { read: true } } }, {}), ['brain', 'ovr'], 'a tick: Track');
  eq(moved(S, { food: [TODAY] }), ['fitness', 'ovr'], 'food: Health');
  eq(moved(S, { two: [TODAY] }), ['social', 'ovr'], 'a day you both wrote: Social');
}

// ── Habits: half a day on top, finished days only ──
const quit = (added, slips = [], more = {}) => { const runs = []; let st = at(added); for (const s of slips) { runs.push({ start: st, end: at(s) }); st = at(s); } return { startTime: st, addedAt: at(added), runs, ...more }; };
eq(pts({ habits: [quit(10)] }), [0, 4.5, 0], 'added ten days ago: nine finished days since, and not the day itself');
eq(pts({ habits: [quit(10, [4])] }), [0, 4, 0], 'the day of a slip is not kept');
eq(pts({ habits: [quit(10, [0])] }), [0, 4.5, 0], 'a slip today takes nothing back');
eq(pts({ habits: [quit(10), quit(10), quit(10, [4])] }), [0, 4.5, 0], 'however many habits, half a day');
eq(pts({ habits: [quit(10)], vitalsLog: { [d(3)]: { weight: 80 } } }), [0, 5.5, 0], 'on top of the day itself');
eq(pts({ habits: [quit(200)] }), [0, 14.5, 0], 'only what this climb holds');
eq(pts({ habits: [{ startTime: at(400), addedAt: at(3) }] }), [0, 1, 0], '“I already stopped” counts from the day it was added');
eq(pts({ habits: [{ startTime: at(6), runs: [{ start: at(12), end: at(6) }] }] }), [0, 5, 0], 'no addedAt (made before it was kept): from the first run');
eq(pts({ habits: [{ startTime: 'x' }, null, {}] }), [0, 0, 0]);
// About: it stops a week after you were last seen, and catches up when you are back.
eq(pts({ habits: [quit(29)] }, {}, { seen: at(20) }), [0, 8, 0]);
eq(pts({ habits: [quit(29)] }, {}, { seen: NOW }), [0, 14, 0]);
// Cut down: the budget's own week (Mon 7 to Sun 13 is the last closed one).
const cut = (since, useDays, more = {}) => ({ kind: 'cut', addedAt: at(since), startTime: at(since), budgetSince: d(since), budget: { max: 2, per: 'week' }, useDays, ...more });
const kept = h => [...keptDays({ habits: [h] }, { first: d(29), last: d(1), now: NOW })].sort();
eq(kept(cut(10, [d(8), d(6)])), [d(9), d(8), d(7), d(6), d(5), d(4)], 'inside the budget: every day of the week, from the one after it was added');
eq(kept(cut(10, [d(8), d(7), d(6), d(5)])), [d(9), d(8), d(7)], 'going over ends it there; the days before it stand');
eq(kept(cut(10, [])), [d(9), d(8), d(7), d(6), d(5), d(4)], 'a week from before anyone was asked keeps the verdict it had');
{
  // From 28 December a week nobody said anything about says nothing (cutdown.js ANSWER_FROM).
  const later = Date.parse('2027-01-13T12:00:00Z'), o = { first: '2026-12-29', last: '2027-01-12', now: later };
  const h = { kind: 'cut', addedAt: at(10), budgetSince: d(10), budget: { max: 1, per: 'week' }, useDays: ['2027-01-06'] };
  eq([...keptDays({ habits: [h] }, o)].length, 7, 'the silent week of 28 December pays nothing yet, nor this one');
  eq([...keptDays({ habits: [{ ...h, none: { '2026-12-28': '2027-01-04' } }] }, o)].length, 13, 'and all of it once they say they had none');
  eq([...keptDays({ habits: [{ ...h, useDays: ['2027-01-06', '2027-01-12'] }] }, o)].length, 9, 'this week counts from the first day logged in it');
}
eq(kept({ ...cut(4, []), addedAt: at(12), startTime: at(12) }).slice(0, 7), [d(11), d(10), d(9), d(8), d(7), d(6), d(5)], 'a Quit habit made into a budget keeps the days it had');

// ── Goals ──
const goal = (made, done, more = {}) => ({ completed: true, createdAt: made == null ? undefined : at(made), completedAt: at(done), ...more });
eq(pts({ achievements: [goal(20, 10)] }), [3, 0, 0], 'three days, to Track');
eq(pts({ achievements: [goal(20, 10, { category: 'fitness' })] }), [3, 0, 0], 'whatever it was filed under');
eq(pts({ achievements: [goal(12, 6)] }), [0, 0, 0], 'six days old is too soon');
eq(pts({ achievements: [goal(13, 6)] }), [3, 0, 0], 'seven is not');
eq(pts({ achievements: [goal(null, 10)] }), [3, 0, 0], 'no creation date: taken at its word, as before');
eq(pts({ achievements: [{ completed: true, createdAt: at(20) }, { completed: false, completedAt: at(3), createdAt: at(20) }] }), [0, 0, 0], 'no finish date: nothing says when');
eq(pts({ achievements: [0, 1, 2, 3].map(i => goal(25, i)) }), [6, 0, 0], 'Mon to Thu of one week: two count');
eq(pts({ achievements: [2, 9, 16].map(i => goal(29, i)) }), [9, 0, 0], 'three weeks: all three');
eq(pts({ achievements: [goal(25, 3), goal(25, 2), goal(25, 1), goal(25, 0)] }, {}, { climb: newClimb({ from: d(2) }) }), [0, 0, 0], 'a prestige on the Tuesday is not two more goals that week');
eq(pts({ achievements: [goal(30, 1, { createdAt: new Date(at(30)).toISOString(), completedAt: new Date(at(1)).toISOString() })] }), [3, 0, 0], 'dates kept as words by an old import');
eq(goalDays({}, { first: d(5), last: TODAY }), []);

// ── Social ──
eq(pts({}, { two: [d(1), d(2), d(2)] }), [0, 0, 2]);
eq(pts({}, { friends: [d(1), d(1), d(2), d(3), d(4), d(5)] }), [0, 0, 8], 'the first four a climb');
eq(pts({}, { friends: [d(31), d(30), d(29)] }), [0, 0, 2], 'since it began');
const monday = '2026-12-07', week = { trackers: [tr('a')], logs: { '2026-12-07': { a: true }, '2026-12-09': { a: true } }, vitalsLog: { '2026-12-13': { weight: 80 } } };
eq(pts(week, { weeks: [monday] })[2], 2, 'a league week you used the app on three days of');
eq(pts({ ...week, vitalsLog: {} }, { weeks: [monday] })[2], 0, 'two is not enough');
eq(pts(week, { weeks: [monday, monday, '2026-12-14'] })[2], 2, 'once each, and only when it has been settled');
eq(pts(week, { weeks: [monday] }, { climb: newClimb({ from: '2026-12-10' }) })[2], 2, 'a climb begun in the middle of it still has it, and the days before');
eq(pts(week, { weeks: [monday] }, { climb: newClimb({ from: '2026-12-14' }) })[2], 0, 'not one begun after it was settled');

// ── What does not count ──
const junk = { trackers: [tr('a')], logs: { nonsense: { a: true }, '2026-02-30': { a: true }, '20261201': { a: true }, [addDays(TODAY, 2)]: { a: true }, [d(30)]: { a: true }, [d(400)]: { a: true } }, vitalsLog: { [addDays(TODAY, 9)]: { weight: 80 } }, achievements: [{ completed: true, completedAt: NOW + 9 * DAY }], habits: [quit(-5)] };
eq(pts(junk, { food: ['x', addDays(TODAY, 3)], two: [null], friends: [d(30)], weeks: ['2026-12-28', 7] }), [0, 0, 0], 'junk keys, the future, and before the climb');
eq(pts({ trackers: [tr('a')], logs: { [addDays(TODAY, 1)]: { a: true } } }), [1, 0, 0], 'tomorrow is today somewhere');
for (const S of [null, undefined, 5, [], { logs: [], trackers: {}, habits: 'x', achievements: 3, lifts: [], calendarEvents: [1], holidays: {} }]) eq(pts(S), [0, 0, 0], 'a broken state is nothing, not an error');
eq(pts({ brainScore: { result: 130 }, visions: { 'streak-7': true }, coins: 900, savings: [{ target: 500, current: 500 }] }), [0, 0, 0], 'self-checks, honours, coins and savings are not in it');

// ── Points and numbers ──
for (const full of [NUMBER_FULL, OVR_FULL]) for (let v = 1; v <= 99; v++) assert.equal(toNumber(pointsFor(v, full), full), v, `${v} there and back`);
n += 2;
eq([toNumber(NUMBER_FULL - 0.01, NUMBER_FULL), toNumber(NUMBER_FULL, NUMBER_FULL), toNumber(9999, NUMBER_FULL), toNumber(NaN, 5), toNumber(0, 5)], [98, 99, 99, 1, 1], '99 is a full bar');
eq(ovrPoints({ brain: 10, fitness: 100, social: 20 }), 113.5, 'best in full, next at half, last at 0.35');
eq(numbersFrom({ brain: 200, fitness: 1, social: 1 }).finance, 1, 'finance still reads 1');
ok(numbersFrom({ brain: 160, fitness: 0, social: 0 }).ovr > numbersFrom({ brain: 110, fitness: 0, social: 0 }).ovr, 'a number at 99 keeps feeding OVR');
eq(PAY.share * 1.5, PAY.day, 'two shares, one weighed at half, are one day');

// ── The rows of the panel add up to the number ──
{
  const S = { ...week, achievements: [goal(20, 10)], habits: [quit(10)] }, server = { food: [d(1)], two: [d(1)], friends: [d(2)], weeks: [monday] };
  const c = { ...climb, start: { brain: 5, fitness: 0, social: 2 }, extra: 1 };
  const p = climbPoints(S, c, { server, now: NOW });
  for (const id of RATING_IDS) {
    const rows = climbBreakdown(S, id, c, { server, now: NOW });
    ok(Math.abs(rows.reduce((a, r) => a + r.points, 0) - p[id]) < 1e-9, id);
    eq(rows.some(r => r.key === 'start'), id !== 'fitness', 'what they set out with is said, when there is any');
  }
  eq(climbBreakdown(S, 'finance', c), []);
}

// ── The day the rules changed ──
{
  const S = { trackers: [tr('gym', 'fitness'), tr('read')], logs: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [d(i), { gym: true, read: true }])) };
  const old = { brain: 1, fitness: 52, social: 1, ovr: 30 };
  const c = startClimb(S, {}, { old, since: d(61), now: NOW });
  eq([c.from, c.start.brain, c.start.social, c.v], [d(1), START_CAP, 0, RULES_V], 'real use since then, held to fifteen points; from yesterday on');
  const r = climbNumbers(S, c, { server: {}, now: NOW });
  ok(r.fitness >= 52 && r.brain >= 23 && r.social >= 1 && r.ovr >= 30);
  const quiet = climbNumbers({}, c, { server: {}, now: NOW });
  eq([quiet.brain, quiet.fitness, quiet.social], [23, 52, 1], 'exactly what they had, or exactly what the fifteen points read as');
  ok(climbNumbers({ ...S, logs: { ...S.logs } }, c, { now: NOW, server: {} }).brain > quiet.brain, 'and a tick on the day itself moves it');
  // Every number there is, OVR too, for someone far past one bar or none.
  for (const o of [{ brain: 99, fitness: 1, social: 1, ovr: 88 }, { brain: 99, fitness: 1, social: 1, ovr: 99 }, { brain: 60, fitness: 60, social: 60, ovr: 71 }, { brain: 1, fitness: 1, social: 1, ovr: 1 }, { brain: 3, fitness: 99, social: 99, ovr: 98 }]) {
    const k = startClimb({}, {}, { old: o, since: d(90), now: NOW }), v = climbNumbers({}, k, { server: {}, now: NOW });
    for (const id of [...RATING_IDS, 'ovr']) ok(v[id] >= o[id], `${JSON.stringify(o)}: ${id} ${v[id]}`);
    ok(o.ovr === 99 || v.ovr < 99, 'and nobody is handed a prestige');
  }
  eq(startClimb({}, {}, { now: NOW }).start, { brain: 0, fitness: 0, social: 0 });
  // Off and on again: a climb already under way is kept whole, not capped.
  const long = { v: 1, from: d(50), start: { brain: 12, fitness: 30, social: 3 }, extra: 4 }, before = climbPoints(S, long, { server: {}, now: NOW, to: d(1) });
  const again = startClimb(S, {}, { base: long, old, now: NOW });
  eq(again.start, before);
  ok(climbNumbers(S, again, { server: {}, now: NOW }).ovr >= climbNumbers(S, long, { server: {}, now: NOW }).ovr);
}
eq(fromCreation('2026-12-17T23:30:00Z'), '2026-12-15', 'the day before it was made is the first that can count');
eq(fromCreation(null), null);

// ── A climb kept in S ──
eq(cleanClimb({ v: 1, from: d(3), start: { brain: '4', fitness: -2, social: null }, extra: 'x', food: [d(1), 'x', 5], two: null }), { v: 1, at: null, from: d(3), start: { brain: 4, fitness: 0, social: 0 }, extra: 0, food: [d(1)], friends: [], weeks: [], two: [] });
for (const bad of [null, {}, [], { v: 2, from: d(3) }, { v: 1, from: 'x' }, 'x']) eq(cleanClimb(bad), null);
eq([climbOf({}), climbOf(null)], [null, null], 'no climb: the old rules answer');
ok(!meaningfulEvidence({ ratingClimb: cleanClimb({ v: 1, from: d(3), food: [d(1)] }) }).length, 'the cache is never mistaken for something a person did (state/meaningful.js)');
eq(DEFAULT_STATE.ratingClimb, null);
ok(looksLikeFactoryDefault({ ...DEFAULT_STATE, ratingClimb: cleanClimb({ v: 1, from: d(3), two: [d(1)] }) }));

// ── The same on both sides of the world: the clock's zone changes nothing ──
eq(earned({ habits: [cut(10, [d(8)])] }, {}, { from: d(30), now: NOW }).fitness.kept, 6 * PAY.kept);

// ── A state is written by its owner: it may be wrong, or meant to be ──
// In the app these run while a screen is being drawn, and on the server for
// everybody at once. Nothing in a state may make them throw.
eq(pts({ habits: [{ runs: [{ start: 9e15, end: 9.1e15 }] }] }), [0, 0, 0], 'a run in the year 287,000 (this one threw)');
eq(pts({ habits: [quit(10, [4], { runs: [{ start: at(10), end: at(4) }, { start: 9e15, end: 9.1e15 }, { start: 5 }, null, 'x'] })] }), [0, 4, 0], 'and the good runs beside it still count');
{
  let seed = Number(process.env.SEED) || 11;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, pick = a => a[Math.floor(rnd() * a.length)];
  const scalar = () => pick([null, undefined, NaN, Infinity, -Infinity, 0, -1, 1, 1e308, 9e15, 8.64e15, 8.7e15, -9e15, 253402300800000, NOW, at(3), at(20), '', 'x', '9e99', '2026-12-17', '2026-02-31', '9999-12-31', '0000-00-00', '+275760-09-13', '__proto__', 'constructor', true, false, 'fitness', 'cut', 'boolean', 'steps', 'week']);
  const key = () => pick([TODAY, d(1), d(9), d(400), '2026-13-01', '9999-12-31', '0001-01-01', 'a', '__proto__', 'constructor', 'toString', 'id', '0', '']);
  const NAMES = ['id', 'type', 'category', 'dailyGoal', 'earlier', 'to', 'auto', 'removedTrackers', 'source', 'threshold', 'name', 'completed', 'createdAt', 'completedAt', 'link', 'trackerId', 'mode', 'since', 'count', 'startTime', 'addedAt', 'finishedAt', 'runs', 'start', 'end', 'strikeTimes', 'useDays', 'none', 'budget', 'max', 'per', 'budgetSince', 'kind', 'weight', 'sleep', 'rhr', 'recovery', 'kcal', 'steps', 'label', 'date', 'sessions', 'friends', 'v', 'at', 'from', 'extra', 'food', 'weeks', 'two', 'brain', 'fitness', 'social', 'unread'];
  const junk = depth => { const r = rnd(); if (depth <= 0 || r < 0.35) return scalar(); if (r < 0.6) return Array.from({ length: Math.floor(rnd() * 4) }, () => junk(depth - 1)); const o = {}; for (let i = 0; i < 1 + rnd() * 5; i++) Object.defineProperty(o, rnd() < 0.7 ? pick(NAMES) : key(), { value: junk(depth - 1), enumerable: true, configurable: true, writable: true }); return o; };
  const KEYS = ['trackers', 'removedTrackers', 'logs', 'logsAuto', 'vitalsLog', 'burnLog', 'achievements', 'connections', 'habits', 'calendarEvents', 'calendarSpans', 'holidays', 'lifts', 'ratings', 'ratingInputs', 'ratingClimb', 'visions'];
  // Half pure noise; half the right shape with noise in its fields, which gets further in.
  const nearly = () => ({
    trackers: [{ id: pick(['a', 'b', 1, null]), type: scalar(), category: scalar(), dailyGoal: scalar(), auto: junk(2), name: scalar(), earlier: pick([scalar(), junk(2), [{ to: key(), dailyGoal: scalar() }, { to: junk(1), dailyGoal: junk(1) }]]) }], logs: { [key()]: { a: scalar(), b: junk(1) }, [TODAY]: junk(2) }, logsAuto: { [TODAY]: { a: 'steps', b: scalar() } },
    removedTrackers: pick([junk(2), { b: { type: scalar(), category: scalar(), dailyGoal: scalar(), auto: junk(2), at: scalar(), earlier: [{ to: key(), dailyGoal: junk(1), auto: junk(1) }] }, [key()]: junk(2) }]),
    vitalsLog: { [TODAY]: junk(2) }, burnLog: { [TODAY]: junk(3) }, achievements: [{ id: 'g', name: scalar(), completed: scalar(), createdAt: scalar(), completedAt: scalar(), link: junk(2) }, junk(2)], connections: junk(3),
    habits: [{ id: 'h', kind: pick(['cut', 'quit', scalar()]), startTime: scalar(), addedAt: scalar(), finishedAt: scalar(), budgetSince: pick([d(20), scalar()]), budget: junk(2), runs: [{ start: scalar(), end: scalar() }, junk(1)], useDays: [scalar(), d(2)], strikeTimes: [scalar()], none: { [key()]: scalar(), [d(20)]: d(2) }, earlier: pick([scalar(), junk(2), [{ to: pick([d(9), d(3), scalar()]), kind: pick(['cut', 'quit', scalar()]), max: junk(1), per: junk(1) }]]) }, junk(3)],
    calendarEvents: { x: [{ createdAt: scalar() }, junk(1)] }, calendarSpans: [junk(2)], holidays: [{ id: pick(['h' + at(3), 'h99999999999999', scalar()]) }, junk(1)], lifts: { sessions: [{ date: scalar() }, junk(1)] }, ratings: junk(2), ratingInputs: junk(1),
    ratingClimb: { v: 1, at: scalar(), from: pick([d(30), d(0), scalar()]), start: junk(2), extra: scalar(), food: junk(2), friends: [scalar()], weeks: [scalar(), '2026-12-07'], two: junk(1) },
  });
  let tries = 0;
  const whole = (r, what) => { for (const id of [...RATING_IDS, 'ovr']) assert.ok(Number.isInteger(r[id]) && r[id] >= 1 && r[id] <= 99, `${what}: ${id} is ${r[id]}`); };
  for (let i = 0; i < 4000; i++) {
    const S = i % 2 ? nearly() : rnd() < 0.05 ? junk(3) : Object.fromEntries(KEYS.map(k => [k, junk(4)])), server = junk(3);
    const c = climbOf(S) || climb, told = { v: 1, climb: S?.ratingClimb, ratings: S?.ratings, inputs: S?.ratingInputs, baseline: junk(1), prestige: scalar(), computedAt: scalar() };
    try {
      whole(climbNumbers(S, c, { server, now: NOW }), 'numbers'); whole(climbNumbers(S, c, { now: NOW, seen: pick([0, NOW, null]) }), 'numbers');
      for (const id of [...RATING_IDS, scalar()]) climbBreakdown(S, id, c, { now: NOW });
      const k = startClimb(S, server, { old: junk(2), since: pick([d(60), null]), base: pick([null, c]), now: NOW });
      assert.deepEqual(cleanClimb(k)?.start, k.start, 'a start that survives being stored'); whole(climbNumbers(S, k, { server, now: NOW }), 'after moving over');
      daysOf(S, server, { first: d(30), last: TODAY }); goalCreditHelp(goalCredit(S, TODAY));
      for (const today of [TODAY, scalar()]) todayLines({ S, today, friends: junk(2), unread: scalar(), ate: scalar(), group: junk(1) });
      for (const id of RATING_IDS) nextStep(S || {}, id, { today: TODAY });
      categoryProfile(S || {}, { today: TODAY }); cleanClimb(S); withFoodDay(S, TODAY, true);
      if (S && typeof S === 'object' && !Array.isArray(S)) adoptRating(S, told, NOW);
    } catch (e) { e.message = `state ${i}: ${e.message}\n${JSON.stringify(S)?.slice(0, 900)}`; throw e; }
    tries++;
  }
  eq(tries, 4000);
}
// Nor may it decide how long they take. One account with twelve thousand
// budget habits from 1990 took thirty seconds, which is all the time the
// nightly job has for everybody. The bound is loose because machines are;
// each of these is a few hundredths of a second, and was seconds or a minute.
{
  const many = (k, f) => Array.from({ length: k }, (_, i) => f(i)), from = d(400), c = newClimb({ from });
  const cells = v => Object.fromEntries(many(300, i => ['t' + i, v])), year = f => Object.fromEntries(many(400, i => [d(i), f(i)]));
  const heavy = {
    'habits, all budgets from 1990': { habits: many(12000, i => ({ id: 'h' + i, kind: 'cut', startTime: 1, addedAt: 1, budgetSince: '1990-01-01', budget: { max: 1, per: 'week' }, useDays: [] })) },
    'one habit with fifty thousand days and answers': { habits: [{ kind: 'cut', startTime: 1, addedAt: 1, budgetSince: '2000-01-01', budget: { max: 1, per: 'week' }, useDays: many(50000, i => d(i % 700)), none: Object.fromEntries(many(5000, i => [d(i + 1), d(i)])) }] },
    'a hundred thousand trackers taken away, each changed a hundred times': { logs: year(() => cells(5)), logsAuto: year(() => cells('steps')), removedTrackers: Object.fromEntries(many(100000, i => ['t' + i, { type: 'boolean', auto: { source: 'steps', threshold: 5 }, at: i, earlier: i > 99000 ? many(300, k => ({ to: d(k), dailyGoal: k, auto: { source: 'steps', threshold: k } })) : [] }])) },
    'habits whose budget changed every day': { habits: many(300, i => ({ id: 'h' + i, kind: 'cut', startTime: 1, addedAt: 1, budgetSince: '1990-01-01', budget: { max: 1, per: 'week' }, useDays: many(700, k => d(k)), earlier: many(700, k => ({ to: d(k), kind: 'cut', max: k % 5, per: k % 2 ? 'week' : 'month' })) })) },
    'two hundred thousand slips': { habits: [{ startTime: at(9), addedAt: at(90), runs: many(200000, i => ({ start: at(90) + i, end: at(90) + i + 1 })) }] },
    'a crowded day, all year, filled in by a band': { trackers: many(300, i => ({ id: 't' + i, type: 'number', category: 'fitness' })), logs: year(() => cells(5)), logsAuto: year(() => cells('steps')), burnLog: year(() => many(300, i => ({ id: 'a' + i, label: '1 steps', kcal: 0 }))) },
    'calendar, goals and trips': { calendarEvents: { x: many(300000, i => ({ createdAt: NOW - i })) }, achievements: many(100000, i => ({ completed: true, createdAt: 1, completedAt: NOW - i })), holidays: many(100000, i => ({ id: 'h' + (NOW - i) })) },
    'years nobody lived': { logs: Object.fromEntries(many(200000, i => [addDays('1970-01-01', i), { a: true }])) },
  };
  for (const [what, S] of Object.entries(heavy)) {
    const t0 = performance.now();
    climbNumbers(S, c, { server: {}, now: NOW });
    const took = performance.now() - t0;
    ok(took < 2500, `${what}: ${Math.round(took)} ms`);
  }
}
// Cutting a habit down to size must not change what it says: the same days as its own card, a day logged twice included.
{
  const h = u => ({ habits: [{ kind: 'cut', startTime: at(200), addedAt: at(200), budgetSince: d(35), budget: { max: 1, per: 'week' }, useDays: u }] });
  const kept = u => keptDays(h(u), { first: d(30), last: d(1), now: NOW }).size, monday = mondayOf(d(14));
  ok(kept([monday, monday]) < kept([monday]), 'twice in a day is two against a budget of one');
  eq([...daysOf({ habits: [quit(20, [], { strikeTimes: [at(3)], runs: [{ start: at(20), end: at(5) }] })] }, {}, { first: d(30), last: TODAY }).keys()], [d(5)], 'a slip that ended a run is a day about; a strike never was');
}
// The limits are out of reach of anyone using the app: a full year, thirty trackers a day, twenty habits.
{
  const S = { trackers: Array.from({ length: 30 }, (_, i) => tr('t' + i, i === 29 ? 'brain' : 'fitness')), logs: Object.fromEntries(Array.from({ length: 365 }, (_, i) => [d(i + 1), { t29: true }])), habits: Array.from({ length: 20 }, () => quit(366)) };
  eq(pts(S, {}, { climb: newClimb({ from: d(366) }) }), [365, 182.5, 0]);
}

console.log(`rating rules: ${n} checks passed (${process.env.TZ || 'local time'})`);
