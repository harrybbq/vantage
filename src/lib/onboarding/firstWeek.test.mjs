// node src/lib/onboarding/firstWeek.test.mjs — the climb's first evening and first week (owner, 2026-12-30).
import assert from 'node:assert/strict';
import { DEFAULT_STATE } from '../../data/initialState.js';
import { PICKS, PICK_IDS, setPicks, finishOverlay, markInvited, hideGettingStarted, addArea } from './onboarding.js';
import {
  STARTERS, SETUP_IDS, DAYS_A_WEEK, NAME_MAX, startersFor, moreStarters, thingsFor, ownThing, addThing, tickThing, setDaysAWeek, takeBack,
  eveningAt, tickedBefore, asksDays, rehearsalOf, firstWeek, flightFrom, weekSteps, toSetUp, comingUp,
} from './firstWeek.js';
import { withoutExamples } from '../trackers/examples.js';
import { addDays } from '../account/dayOne.js';
import { meaningfulEvidence } from '../state/meaningful.js';
import { mergeState } from '../state/merge.js';
import { VISIONS_BY_ID } from '../visions/definitions.js';

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };
const fresh = () => JSON.parse(JSON.stringify(DEFAULT_STATE));
const DAY = '2027-03-18';                 // a Thursday
const on = d => addDays(DAY, d);
const picked = (picks = ['fitness', 'habits', 'goals'], S = fresh()) => setPicks(S, picks, 5, { scoped: true, day1: DAY });
const walk = STARTERS.fitness[0];
const tick = (S, it, day = DAY) => tickThing(S, it, day, 1).next;
const logs = (...ds) => Object.fromEntries(ds.map(d => [on(d), { 'st-walk': true }]));
const view = S => withoutExamples(S);
const keysOf = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => a[k] !== b[k]).sort();

// ── The evening ──────────────────────────────────────────────────────

t('every pick has something to tick, short enough to read at a glance', () => {
  assert.deepEqual(Object.keys(STARTERS).sort(), [...PICK_IDS].sort());
  const all = Object.values(STARTERS).flat();
  assert.equal(new Set(all.map(s => s.id)).size, all.length, 'ids are not shared');
  for (const s of all) { assert.match(s.id, /^st-/); assert.ok(s.name.split(' ').length <= 6, s.name); }
  for (const id of PICK_IDS) assert.equal(startersFor([id])[0], STARTERS[id][0], `${id} leads with its own`);
  assert.equal(startersFor([]).length, 4, '"Show me everything" is offered the same number');
});

t('one tap: a real tracker, ticked, and nothing else in the state touched', () => {
  const S = picked(), next = tick(S, walk);
  assert.deepEqual(next.trackers.slice(0, 2), S.trackers, 'the examples are still saved');
  const made = next.trackers[2];
  assert.deepEqual(Object.keys(made).sort(), ['category', 'color', 'dailyGoal', 'goal', 'id', 'name', 'type', 'unit', 'weeklyCoins', 'weeklyTarget'], 'the New tracker form’s shape');
  assert.deepEqual([made.name, made.type, made.weeklyTarget], [walk.name, 'boolean', DAYS_A_WEEK]);
  assert.deepEqual(next.logs, { [DAY]: { 'st-walk': true } });
  assert.deepEqual(next.logsAuto, { [DAY]: { 'st-walk': 'manual' } }, 'their own tick: no rule may touch it');
  assert.deepEqual(keysOf(S, next), ['logs', 'logsAuto', 'streaks', 'trackers']);
  assert.equal(next.streaks['st-walk'].current, 1);
  assert.equal(tick(next, walk), next, 'twice is once');
  assert.equal(addThing(next, walk), next);
  assert.ok(meaningfulEvidence(next).includes('logs'));
});

t('an existing account’s trackers and ticks are never touched by one', () => {
  const S = { ...picked(), trackers: [{ id: 'x1', name: 'Mine', type: 'number', dailyGoal: 8 }], logs: { '2027-01-01': { x1: 3 }, [DAY]: { x1: 4 } }, coins: 90 };
  const next = tick(S, walk);
  assert.equal(next.trackers[0], S.trackers[0]);
  assert.deepEqual(next.logs, { '2027-01-01': { x1: 3 }, [DAY]: { x1: 4, 'st-walk': true } });
  assert.equal(next.coins, 90);
});

t('something of their own', () => {
  assert.equal(ownThing('   ', 7), null);
  assert.deepEqual({ ...ownThing('  Rang   Mum ', 7) }, { id: 'st-own-7', name: 'Rang Mum', category: 'general' });
  assert.equal(ownThing('x'.repeat(200), 7).name.length, NAME_MAX);
});

t('how many days a week changes the target and nothing else', () => {
  const S = tick(picked(), walk), next = setDaysAWeek(S, 'st-walk', 5);
  assert.deepEqual(keysOf(S, next), ['trackers']);
  assert.equal(next.trackers[2].weeklyTarget, 5);
  assert.equal(setDaysAWeek(next, 'st-walk', 5), next);
  assert.equal(setDaysAWeek(next, 'nope', 5), next);
  assert.equal(asksDays(next.trackers[2]), true);
  assert.equal(asksDays(next.trackers[0]), false, 'never about a tracker the evening did not add');
});

t('the wrong thing: untick it, and the tracker it made goes with it', () => {
  const S = picked(), back = takeBack(tick(S, walk), 'st-walk', DAY);
  assert.deepEqual(back.trackers, S.trackers);
  assert.deepEqual(back.logs, {});
  // …but never one that has been used on another day, or that was there before
  const used = { ...tick(S, walk), logs: logs(-1, 0) };
  assert.deepEqual(takeBack(used, 'st-walk', DAY).trackers.map(x => x.id), ['t1', 't2', 'st-walk']);
  const gym = tick(S, S.trackers[0]);
  assert.deepEqual(takeBack(gym, 't1', DAY).trackers.map(x => x.id), ['t1', 't2']);
  assert.equal(takeBack(S, 'st-walk', DAY), S, 'nothing to take back');
});

t('which page it is on comes from the state, so a refresh or a second tab lands on it', () => {
  assert.equal(eveningAt(fresh(), DAY).page, 'pick');
  assert.equal(eveningAt(null, DAY).page, 'pick');
  assert.equal(eveningAt(setPicks(fresh(), ['fitness'], 5, { scoped: true }), DAY).page, 'pick', 'someone who had started October’s tour is asked once more, with their picks ticked');
  assert.deepEqual(eveningAt(picked(), DAY), { page: 'tick', did: null });
  const up = eveningAt(tick(picked(), walk), DAY);
  assert.deepEqual([up.page, up.did.id], ['up', 'st-walk']);
  assert.equal(eveningAt(tick(picked(), walk), on(1)).page, 'tick', 'left on the step and opened tomorrow: a new day to tick');
  assert.equal(tickedBefore(tick(picked(), walk), DAY), false);
  assert.equal(tickedBefore(tick(picked(), walk), on(1)), true);
  assert.equal(tickedBefore({ logs: { [on(-1)]: { t1: false } } }, DAY), false, 'an untick is not a tick');
});

t('what is offered: their own trackers first, then ready-made ones, within the plan', () => {
  const S = view(picked());
  assert.deepEqual(thingsFor(S, ['goals'], { today: DAY }).map(x => x.id), ['st-read', 'st-walk', 'st-water', 'st-call']);
  const mine = { ...S, trackers: [{ id: 'a', name: 'Stretch', type: 'boolean' }, { id: 'b', name: 'Water', type: 'number' }, { id: 'c', name: 'Done', type: 'boolean' }], logs: { [DAY]: { c: true } } };
  assert.deepEqual(thingsFor(mine, ['fitness'], { today: DAY }).map(x => x.id), ['a', 'st-walk', 'st-water', 'st-read'], 'a count and a done one are left out');
  assert.deepEqual(thingsFor(mine, ['fitness'], { today: DAY, room: 0 }).map(x => x.id), ['a'], 'a full free plan adds nothing');
  assert.deepEqual(moreStarters(tick(S, walk), ['fitness'], 2).map(x => x.id), ['st-water', 'st-read']);
});

t('two devices on the same evening: both ticks are kept, and the end wins', () => {
  const base = picked();
  const a = finishOverlay(tick(base, walk)), b = tick(base, STARTERS.fitness[1]);
  const { state } = mergeState(base, a, b);
  assert.deepEqual(state.trackers.map(x => x.id).sort(), ['st-walk', 'st-water', 't1', 't2']);
  assert.deepEqual(state.logs[DAY], { 'st-walk': true, 'st-water': true });
  assert.equal(state.tutorialCompleted, true);
  const same = mergeState(base, tick(base, walk), tick(base, walk)).state;
  assert.equal(same.trackers.length, 3, 'the same tap on both is one tracker');
});

t('a rehearsal is a copy: it carries a name, a face and a look, and none of their data', () => {
  const S = { ...fresh(), profile: { name: 'Robin', tagline: 'x', photo: 'p' }, colorScheme: 'blue', logs: { [DAY]: { t1: true } }, habits: [{ id: 'h' }], savings: [{ id: 's' }], coins: 500, onboarding: { picks: ['trips'], day1: '2026-01-01' } };
  const before = JSON.stringify(S), R = rehearsalOf(S);
  assert.deepEqual([R.profile, R.colorScheme, R.trackers, R.logs, R.coins, R.onboarding], [{ name: 'Robin', photo: 'p' }, 'blue', [], {}, 0, { picks: ['trips'] }]);
  assert.equal('savings' in R || 'visions' in R, false);
  assert.equal(eveningAt(R, DAY).page, 'pick');
  tick(setPicks(R, ['trips'], 1, { day1: DAY }), walk);
  assert.equal(JSON.stringify(S), before);
  assert.deepEqual(rehearsalOf(null).profile, { name: '', photo: null });
});

// ── The week ─────────────────────────────────────────────────────────

t('seven steps from the day the account was made, and then nothing', () => {
  const S = tick(picked(), walk);
  const fw = firstWeek(S, DAY);
  assert.deepEqual(fw.days.map(d => d.label), ['Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed']);
  assert.deepEqual([fw.now, fw.at, fw.done, fw.gap], [0, 1, true, false]);
  assert.equal(firstWeek(S, on(6)).now, 6);
  assert.equal(firstWeek(S, on(7)), null, 'day eight: the ordinary week');
  assert.equal(firstWeek(fresh(), DAY), null, 'no first evening and no age: not a first week');
  assert.equal(firstWeek({ ...fresh(), ratingInputs: { createdAt: '2024-01-01T00:00:00Z' }, onboarding: { picks: ['fitness'], pickedAt: Date.now() } }, DAY), null, 'an old account that picked again');
  assert.equal(firstWeek(fresh(), DAY, new Date(2027, 2, 16, 9).toISOString()).now, 2, 'the session’s own date works too');
});

t('a quiet day is a flat step, and nothing falls', () => {
  const fw = firstWeek({ ...picked(), logs: logs(0, 1) }, on(3));
  assert.deepEqual([fw.now, fw.at, fw.done, fw.gap], [3, 2, false, true]);
  const steps = weekSteps(fw.days);
  for (let i = 1; i < 7; i++) assert.ok(steps[i].h >= steps[i - 1].h, `step ${i + 1} is no lower`);
  assert.equal(steps[2].h, steps[1].h, 'level with the last one climbed');
  assert.deepEqual(steps.map(s => s.state), ['past', 'past', 'ahead', 'ahead', 'ahead', 'ahead', 'top']);
  assert.deepEqual(steps.map(s => s.mark), ['+1', '+1', '–', null, null, null, null]);
  assert.deepEqual(steps.map(s => s.open), [false, false, false, true, false, false, false], 'today’s wears the light edge until it is climbed');
  const never = weekSteps(firstWeek(picked(), on(4)).days);
  assert.ok(never.slice(0, 4).every(s => s.h > 0 && s.h === never[0].h) && never[4].h > never[0].h);
});

t('a tick dated ahead does not climb a step early', () => {
  const fw = firstWeek({ ...picked(), logs: logs(0, 2) }, DAY);
  assert.equal(fw.at, 1);
  assert.equal(weekSteps(fw.days)[2].on, false);
});

t('every pick’s first thing is on the Hub, or is the tick itself', () => {
  assert.deepEqual([...SETUP_IDS].sort(), [...PICK_IDS].sort());
  const S = picked(PICK_IDS);
  const rows = toSetUp(S);
  assert.deepEqual(rows.map(r => r.id), ['habits', 'goals', 'friends', 'trips']);
  for (const r of rows) { assert.ok(r.t && r.s && r.cta); assert.equal(r.pick, PICKS.find(p => p.id === r.id).label); }
  // each goes when the state says it is done, never because it was pressed
  assert.deepEqual(toSetUp({ ...S, habits: [{ id: 'h' }] }).map(r => r.id), ['goals', 'friends', 'trips']);
  assert.deepEqual(toSetUp(markInvited(S, 1)).map(r => r.id), ['habits', 'goals', 'trips']);
  assert.deepEqual(toSetUp(S, { friends: 2 }).map(r => r.id), ['habits', 'goals', 'trips']);
  assert.deepEqual(toSetUp(hideGettingStarted(S)), [], 'Hide set-up');
  assert.deepEqual(toSetUp(addArea(picked(['fitness']), 'trips')).map(r => r.id), ['trips'], 'an area added later joins it');
  assert.deepEqual(toSetUp(picked([])), [], '"Show me everything" asks for nothing');
});

const next = (S, d) => comingUp(view(S), firstWeek(S, on(d))).map(r => [r.when, r.what, r.coins || (r.honour ? 'honour' : '')]);

t('what’s next, on the first evening', () => {
  assert.deepEqual(next(tick(picked(), walk), 0), [
    ['Tomorrow', 'Tick anything for your next step', ''],
    ['Saturday', 'Third time this week', 15],
    ['Wednesday', 'An extra: a tick every day until then is an honour', 'honour'],
  ]);
  assert.deepEqual(next(picked(), 0), [
    ['Tomorrow', 'A new day, a new step', ''],
    ['Wednesday', 'An extra: a tick every day until then is an honour', 'honour'],
  ], 'nothing ticked, so no coins are promised');
});

t('coins are only promised where the week that pays them still has room', () => {
  // Saturday: three in a row runs past Sunday, and Monday starts the count again
  const S = { ...tick(picked(), walk), logs: { [on(2)]: { 'st-walk': true } } };
  assert.ok(!next(S, 2).some(r => r[2] === 15));
  // Monday: last week's ticks do not count toward this one
  assert.deepEqual(next({ ...S, logs: logs(0, 1, 2, 3, 4) }, 4).find(r => r[2] === 15), ['Wednesday', 'Third time this week', 15]);
  // two trackers: it says which
  const two = tick(tick(picked(), walk), STARTERS.goals[0]);
  assert.match(next(two, 0)[1][1], /^Walk for 20 minutes, third time$/);
  // met already: nothing more to earn from it
  const met = { ...tick(picked(), walk), logs: logs(0, 1, 2) };
  assert.ok(!next(met, 2).some(r => r[2] === 15));
});

t('a missed day takes the honour off the list, quietly', () => {
  assert.deepEqual(next({ ...tick(picked(), walk), logs: logs(0, 1) }, 3), [
    ['Today', 'Third time this week', 15],
    ['Tomorrow', 'Tick anything for your next step', ''],
  ]);
});

t('the last two days, and what the honour asks for is what it checks', () => {
  const six = { ...tick(picked(), walk), logs: logs(0, 1, 2, 3, 4, 5) };
  assert.ok(next(six, 5).some(r => r[0] === 'Tomorrow' && r[2] === 'honour'));
  assert.ok(!next(six, 5).some(r => /next step/.test(r[1])), 'tomorrow has something better to say than "next step"');
  assert.deepEqual(next(six, 6).filter(r => r[2] !== 15), [['Today', 'Tick anything: seven days in a row is an honour', 'honour'], ['Tomorrow', 'Your rating shows its number', '']]);
  const seven = { ...six, logs: logs(0, 1, 2, 3, 4, 5, 6) };
  assert.ok(!next(seven, 6).some(r => r[2] === 'honour'), 'it is theirs now');
  assert.equal(VISIONS_BY_ID['log-7'].desc, 'Logged something seven days in a row.');
});

t('the flight on its own, for an account whose first week is over', () => {
  const fl = flightFrom(DAY, DAY, {});
  assert.deepEqual([fl.now, fl.at, fl.days.length], [0, 0, 7]);
});

console.log(`firstWeek: ${n} tests passed`);
