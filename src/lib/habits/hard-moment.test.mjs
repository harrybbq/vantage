// node src/lib/habits/hard-moment.test.mjs — urges, the landing after a slip, taking it back,
// a stop date in the past, and folding a finished habit away (Dec 2026).
import assert from 'node:assert/strict';
import { addUrge, urgeCount, foldUrges, urgeLabel, urgeClock, urgeExtend, readUrge, writeUrge, URGE_MS, URGE_MAX_MS, URGE_STALE_MS } from './urge.js';
import { landingLine, logSlip, canTakeBack, takeBackSlip, LANDING_MS } from './landing.js';
import { startFor, beginAt } from './start.js';
import { isFinished, activeHabits, finishedHabits, canFinish, finishHabit, resumeHabit } from './finished.js';
import { applyRelapse } from './relapse.js';
import { settleRoad, nextTarget } from './road.js';
import { trackedMs, habitElapsed, meanRunMs, slipTimes } from './progress.js';
import { isoDay, addDays, periodDays, hasPrevious, toggleUse, streak } from './cutdown.js';
import { mergeState } from '../state/merge.js';

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };
const DAY = 86400000;
const NOW = new Date(2026, 11, 23, 15, 0, 0).getTime();        // Wednesday 23 Dec 2026
const ms = (days, coins, awarded = false) => ({ id: `m${days}`, label: `${days} days`, duration: days * DAY, coins, awarded });
const quit = (over = {}) => ({ id: 'q', name: 'Vaping', color: '#c4306a', startTime: NOW - 40 * DAY, relapseCount: 0, strikeTimes: [], milestones: [ms(7, 20, true), ms(14, 30, true)], ...over });
const cut = (over = {}) => ({ id: 'c', name: 'Takeaways', kind: 'cut', budget: { max: 2, per: 'week' }, budgetSince: '2026-10-05', startTime: NOW - 90 * DAY, useDays: [], milestones: [], ...over });
const S = (...habits) => ({ habits, coins: 100, coinHistory: [], savings: [{ id: 's' }] });
/** A stand-in for React state: update(fn) runs fn on the latest, as setState does. */
const box = s0 => { let s = s0; const seen = []; return { get: () => s, update: fn => { s = fn(s); }, notify: (...a) => seen.push(a), seen }; };

// ── Urges ─────────────────────────────────────────────────────────
t('an urge adds one, on its day, and touches nothing else', () => {
  const st = S(quit(), quit({ id: 'other' }));
  const a = addUrge(addUrge(st, 'q', NOW), 'q', NOW + 1000);
  assert.deepEqual(a.habits[0].urges, { '2026-12-23': 2 });
  assert.equal(urgeCount(a.habits[0]), 2);
  assert.equal(a.habits[1], st.habits[1]);
  assert.equal(a.coins, st.coins, 'no coins, so nothing to gain by tapping');
  assert.equal(a.habits[0].startTime, st.habits[0].startTime);
  assert.equal(addUrge(st, 'nope', NOW), st);
  assert.equal(urgeLabel(1), '1 urge ridden out'); assert.equal(urgeLabel(7), '7 urges ridden out'); assert.equal(urgeLabel(0), '');
});
t('old days fold into their month and the total never falls', () => {
  const urges = {}; let want = 0;
  for (let i = 0; i < 400; i++) { urges[addDays(isoDay(NOW), -i)] = 2; want += 2; }
  const f = foldUrges(urges, NOW);
  assert.equal(urgeCount({ urges: f }), want);
  assert.ok(Object.keys(f).length < 80, `${Object.keys(f).length} keys for 400 days`);
  assert.deepEqual(foldUrges(f, NOW), f, 'folding twice changes nothing');
  for (const bad of [undefined, null, [], 'x', { a: -3, b: 'z' }]) assert.equal(urgeCount({ urges: bad }), 0);
  assert.equal(urgeCount(addUrge(S(quit({ urges: ['junk'] })), 'q', NOW).habits[0]), 1);
});
t('two devices keep each other’s urges', () => {
  const base = S(quit({ urges: { '2026-12-20': 1 } }));
  const phone = addUrge(base, 'q', NOW - DAY), laptop = addUrge(base, 'q', NOW);
  const m = mergeState(base, phone, laptop).state;
  assert.deepEqual(m.habits[0].urges, { '2026-12-20': 1, '2026-12-22': 1, '2026-12-23': 1 });
});
t('the timer is a clock time on this device: it survives a locked phone and is dropped when walked away from', () => {
  const mem = {}; const ls = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = v; }, removeItem: k => { delete mem[k]; } };
  writeUrge('q', NOW + URGE_MS, ls);
  assert.equal(readUrge('q', NOW + 60000, ls), NOW + URGE_MS);
  assert.equal(readUrge('other', NOW, ls), null, 'one habit’s timer is not another’s');
  assert.equal(readUrge('q', NOW + URGE_MS + 60000, ls), NOW + URGE_MS, 'just over: still there to be answered');
  assert.equal(readUrge('q', NOW + URGE_MS + URGE_STALE_MS + 1, ls), null);
  assert.deepEqual(mem, {}, 'and forgotten');
  mem.vb_habit_urge = '{oops'; assert.equal(readUrge('q', NOW, ls), null);
  assert.equal(readUrge('q', NOW, null), null, 'private mode');
  assert.equal(urgeClock(NOW + URGE_MS, NOW), '5:00'); assert.equal(urgeClock(NOW + 61000, NOW), '1:01'); assert.equal(urgeClock(NOW - 5, NOW), '0:00');
  assert.equal(urgeExtend(NOW + 60000, NOW), NOW + 60000 + URGE_MS);
  assert.equal(urgeExtend(NOW - 60000, NOW), NOW + URGE_MS, 'after it ran out: five from now');
  assert.equal(urgeExtend(NOW + 14 * 60000, NOW), NOW + URGE_MAX_MS);
});

// ── The landing ───────────────────────────────────────────────────
t('the landing leads with what has not been lost', () => {
  const after = h => applyRelapse(S(h), 'q', NOW).habits[0];
  assert.equal(landingLine(after(quit()), NOW), 'Logged. 29 of your last 30 days were clean.');
  assert.equal(landingLine(after(quit({ startTime: NOW - 5 * DAY })), NOW), 'Logged. 5 of your last 6 days were clean.');
  assert.equal(landingLine(after(quit({ startTime: NOW - 3600e3 })), NOW), 'Logged. The clock starts again from now.');
  assert.equal(landingLine(cut({ useDays: ['2026-12-23'] }), NOW), 'Logged. 1 of 2 this week.');
  assert.equal(landingLine(cut({ useDays: ['2026-12-21', '2026-12-22', '2026-12-23'] }), NOW), 'Logged. 3 this week, 1 over the 2 you planned.');
});
t('one tap on the hub logs it, says so kindly, and Undo puts back the very same habit', () => {
  const b = box(S(quit()));
  const before = b.get().habits[0];
  logSlip({ habit: before, update: b.update, notify: b.notify, now: NOW });
  assert.equal(b.get().habits[0].startTime, NOW);
  assert.equal(b.get().habits[0].relapseCount, 1);
  const [msg, earn, dur, action] = b.seen[0];
  assert.equal(msg, 'Logged. 29 of your last 30 days were clean.');
  assert.equal(earn, false); assert.equal(dur, LANDING_MS); assert.equal(action.label, 'Undo');
  action.onClick();
  assert.equal(b.get().habits[0], before);
});
t('a cut-down habit logs the day; Undo takes back only what this tap added', () => {
  const b = box(S(cut({ useDays: ['2026-12-21'] })));
  logSlip({ habit: b.get().habits[0], update: b.update, notify: b.notify, now: NOW });
  assert.deepEqual(b.get().habits[0].useDays, ['2026-12-21', '2026-12-23']);
  b.seen[0][3].onClick();
  assert.deepEqual(b.get().habits[0].useDays, ['2026-12-21']);
  b.seen[0][3].onClick();
  assert.deepEqual(b.get().habits[0].useDays, ['2026-12-21'], 'pressed twice: still only that');
  const done = box(S(cut({ useDays: ['2026-12-23'] }))); const s0 = done.get();
  logSlip({ habit: s0.habits[0], update: done.update, notify: done.notify, now: NOW });
  assert.equal(done.get(), s0, 'already logged: nothing written');
  assert.equal(done.seen[0][3], undefined);
});
t('later, a slip can still be taken back: the run goes on and nothing is paid twice', () => {
  const h0 = quit({ runs: [{ start: NOW - 90 * DAY, end: NOW - 40 * DAY }], relapseCount: 1, autoPaid: 0 });
  const slipped = applyRelapse(S(h0), 'q', NOW - 2 * DAY);
  assert.deepEqual(canTakeBack(slipped.habits[0]), { start: NOW - 40 * DAY, end: NOW - 2 * DAY });
  const back = takeBackSlip(slipped, 'q');
  const h = back.habits[0];
  assert.equal(h.startTime, h0.startTime);
  assert.deepEqual(h.runs, h0.runs); assert.equal(h.relapseCount, 1); assert.deepEqual(h.strikeTimes, []);
  assert.deepEqual(h.milestones.map(m => m.awarded), [true, true], 'passed in that run: marked earned');
  assert.equal(back.coins, slipped.coins, 'and not paid again');
  assert.equal(back.savings, slipped.savings);
  // Something earned since: the restored run would be paid for it twice, so it is no longer offered.
  const earned = { ...slipped.habits[0], milestones: [ms(1, 5, true)] };
  assert.equal(canTakeBack(earned), null); assert.equal(takeBackSlip(S(earned), 'q').habits[0], earned);
  for (const no of [null, quit(), cut({ relapseCount: 3 }), quit({ relapseCount: 1, runs: [{ start: 1, end: 5 }] })]) assert.equal(canTakeBack(no), null);
});

// ── A stop date in the past ───────────────────────────────────────
t('“I already stopped on…” moves the clock and pays nothing for what has passed', () => {
  const at = startFor('2026-09-23', NOW);
  assert.equal(at, new Date(2026, 8, 23).getTime());
  for (const now of ['', null, 'soon', '2026-12-23', '2027-01-01', '0202-09-01']) assert.equal(startFor(now, NOW), NOW);
  const h = beginAt(quit({ milestones: [ms(7, 20), ms(28, 50), ms(100, 90)] }), at, NOW);
  assert.equal(h.addedAt, NOW);
  assert.equal(Math.floor(habitElapsed(h, NOW) / DAY), 91);
  assert.deepEqual(h.milestones.map(m => m.awarded), [true, true, false]);
  assert.equal(nextTarget(h, habitElapsed(h, NOW)).label, '100 days');
  assert.equal(h.autoPaid, undefined, 'the road is past their own ladder, not reached yet');
  // Past the whole ladder: the road is settled up to here, unpaid.
  const far = beginAt(quit({ milestones: [ms(7, 20)] }), at, NOW);
  assert.equal(far.autoPaid, 90 * DAY);
  const st = S(far); assert.equal(settleRoad(st, 'q', NOW).state, st, 'nothing owed today');
  // From now: an ordinary new habit.
  const fresh = beginAt(quit({ milestones: [ms(7, 20)] }), NOW, NOW);
  assert.equal(fresh.milestones[0].awarded, false); assert.equal('autoPaid' in fresh, false);
});
t('honours count from the day it was added', () => {
  const h = beginAt(quit({ milestones: [] }), startFor('2025-01-01', NOW), NOW);
  assert.equal(trackedMs(h, NOW), 0);
  assert.equal(trackedMs(h, NOW + 8 * DAY), 8 * DAY);
  assert.ok(habitElapsed(h, NOW) > 700 * DAY, 'while the clock itself says what is true');
  assert.equal(trackedMs(quit(), NOW), 40 * DAY, 'a habit from before this has no addedAt and keeps every day');
  const slipped = applyRelapse(S(h), 'q', NOW + 10 * DAY).habits[0];
  assert.equal(trackedMs(slipped, NOW + 13 * DAY), 3 * DAY, 'a run begun since is all ours');
});

// ── True numbers ──────────────────────────────────────────────────
t('the average run is the average of the runs, and slips are not forgotten', () => {
  const runs = [120, 80, 40].map(d => ({ start: NOW - (d + 41) * DAY, end: NOW - (d + 1) * DAY }));
  const h = quit({ runs, startTime: NOW - DAY, relapseCount: 3, strikeTimes: [NOW - DAY] });
  assert.equal(meanRunMs(h), 40 * DAY);
  assert.equal(slipTimes(h).length, 4, 'three run ends and the banked strike');
  assert.equal(meanRunMs(quit()), 0); assert.deepEqual(slipTimes(quit()), []); assert.deepEqual(slipTimes(cut({ strikeTimes: [5] })), []);
});
t('a day forgotten last week can be put right', () => {
  const h = cut({ useDays: ['2026-12-15'] });
  const last = periodDays(h, NOW, 1);
  assert.deepEqual([last[0].iso, last[6].iso, last.length], ['2026-12-14', '2026-12-20', 7]);
  assert.ok(last.every(d => !d.future && !d.today && !d.before));
  assert.equal(last[1].used, true);
  assert.deepEqual(periodDays(h, NOW).map(d => d.iso), periodDays(h, NOW, 0).map(d => d.iso));
  assert.equal(hasPrevious(h, NOW), true);
  assert.equal(hasPrevious(cut({ budgetSince: '2026-12-22' }), NOW), false, 'the budget began this week: no last week to correct');
  // Two more drinks remembered on Monday: last week was over after all, and the run says so.
  const before = streak(h, NOW);
  const st = ['2026-12-19', '2026-12-20'].reduce((s, d) => toggleUse(s, 'c', d, NOW), S(h));
  assert.ok(before > 0); assert.equal(streak(st.habits[0], NOW), 0);
  const month = periodDays(cut({ budget: { max: 4, per: 'month' } }), NOW, 1);
  assert.deepEqual([month[0].iso, month.length], ['2026-11-01', 30]);
});

// ── Finished ──────────────────────────────────────────────────────
t('a year in, a habit can be folded away; it keeps everything and comes back', () => {
  const h = quit({ startTime: NOW - 366 * DAY, urges: { '2026-01': 4 } });
  assert.equal(canFinish(h, NOW), true);
  assert.equal(canFinish(quit({ startTime: NOW - 364 * DAY }), NOW), false);
  assert.equal(canFinish(cut({ budgetSince: '2025-11-03' }), NOW), true, 'over 52 weeks on budget');
  assert.equal(canFinish(cut(), NOW), false);
  const st = S(h, quit({ id: 'b' }));
  const f = finishHabit(st, 'q', NOW);
  assert.equal(isFinished(f.habits[0]), true);
  assert.deepEqual(activeHabits(f).map(x => x.id), ['b']); assert.deepEqual(finishedHabits(f).map(x => x.id), ['q']);
  assert.equal(finishHabit(f, 'q', NOW + 5), f, 'twice is once');
  assert.equal(canFinish(f.habits[0], NOW), false);
  assert.equal(habitElapsed(f.habits[0], NOW + DAY), habitElapsed(h, NOW + DAY), 'still counting');
  const r = resumeHabit(f, 'q');
  assert.equal(isFinished(r.habits[0]), false);
  const { finishedAt, ...rest } = r.habits[0]; assert.equal(finishedAt, null); assert.deepEqual(rest, h);
  assert.equal(resumeHabit(st, 'q'), st);
  assert.deepEqual(activeHabits(null), []);
});
t('brought back on one device while the other did something else: it comes back', () => {
  const base = finishHabit(S(quit({ startTime: NOW - 400 * DAY })), 'q', NOW);
  const m = mergeState(base, resumeHabit(base, 'q'), { ...base, coins: 120 }).state;
  assert.equal(isFinished(m.habits[0]), false); assert.equal(m.coins, 120);
});

console.log(`urges, landing, stop dates, finished habits: ${n} tests passed`);
