/** The days a tracker is for: node src/lib/trackers/days.test.mjs */
import assert from 'node:assert/strict';
import { MON_TO_FRI, askedOn, cleanDays, daysOf, missedBetween, sameDays, sayDays, trackersOn, weekdayOf } from './days.js';
import { editTracker, weeklyTargetOf } from './edit.js';
import { applyTick } from './tick.js';
import { proposeAutoLogs, applyAutoLogs } from './autoLog.js';
import { removeTracker } from './past.js';
import { recalcStreaks } from '../../utils/streaks.js';
import { countWeekLogs, getWeekKey } from '../../utils/helpers.js';
import { ticksToday } from '../hub/dayLine.js';
import { weekClimb } from '../hub/weekClimb.js';
import { trackerCompletion } from '../../design/console/track/model.js';
import { todayLines } from '../ratings/todayLine.js';
import { nextStep } from '../ratings/profile.js';
import { mergeState } from '../state/merge.js';
import { buildPatternSnapshot } from '../coach/patterns.js';
import { buildSnapshot } from '../coach/snapshot.js';
import { allInsights, ymd } from '../coach/heuristics.js';
import { comingUp, firstWeek } from '../onboarding/firstWeek.js';
import { linkProgress } from '../achievements/trackerLink.js';

let n = 0;
const t = (name, fn) => { try { fn(); n += 1; } catch (e) { e.message = `${name}: ${e.message}`; throw e; } };
const eq = assert.deepEqual, ok = assert.ok;

// Monday 4 to Sunday 10 January 2027, and the week after.
const d = x => `2027-01-${String(x).padStart(2, '0')}`;
const MON = d(4), FRI = d(8), SAT = d(9), SUN = d(10), NEXT_MON = d(11);
const gym = (o = {}) => ({ id: 'gym', name: 'Gym', type: 'boolean', category: 'fitness', weeklyTarget: 5, weeklyCoins: 20, days: [...MON_TO_FRI], ...o });
const read = (o = {}) => ({ id: 'read', name: 'Read', type: 'boolean', category: 'general', ...o });
const logs = o => Object.fromEntries(Object.entries(o).map(([x, ids]) => [d(x), Object.fromEntries(ids.map(i => [i, true]))]));
const state = (trackers, l = {}, o = {}) => ({ trackers, logs: l, streaks: {}, coins: 0, coinHistory: [], ...o });

t('a list of days is kept in order, once each, and nonsense is no list', () => {
  eq(cleanDays([5, 1, 1, 3]), [1, 3, 5]);
  for (const v of [null, undefined, [], 'Mon', 5, {}, [0, 8, '1', null]]) eq(cleanDays(v), null);
  ok(sameDays([5, 1], [1, 5]) && sameDays(null, []) && !sameDays([1], null));
});
t('the weekday is the calendar day’s, whatever the clock', () => {
  eq([MON, FRI, SAT, SUN].map(weekdayOf), [1, 5, 6, 7]);
  eq(weekdayOf('2027-03-28'), 7, 'the Sunday the clocks go forward');
});
t('the days in words', () => {
  eq(sayDays(null), 'Any day'); eq(sayDays([1, 2, 3, 4, 5]), 'Mon to Fri'); eq(sayDays([1, 3, 5]), 'Mon, Wed, Fri');
  eq(sayDays([6, 7]), 'Weekends'); eq(sayDays([1, 2, 3, 4, 5, 6, 7]), 'Every day'); eq(sayDays([2]), 'Tue'); eq(sayDays([1, 2]), 'Mon, Tue');
});

t('Monday to Friday asks Monday to Friday, and one with no days asks every day as it always has', () => {
  eq([4, 5, 6, 7, 8, 9, 10].map(x => askedOn(gym(), d(x))), [true, true, true, true, true, false, false]);
  for (let x = 4; x <= 10; x++) ok(askedOn(read(), d(x)) && askedOn(read({ days: null }), d(x)) && askedOn(read({ days: [] }), d(x)));
});
t('Saturday’s list leaves it out, and has it if it was done anyway', () => {
  const S = state([gym(), read()], {});
  eq(trackersOn(S, SAT).shown.map(x => x.id), ['read']);
  eq(ticksToday(S, SAT), { left: 1, total: 1 });
  eq(ticksToday(S, FRI), { left: 2, total: 2 });
  const went = state([gym(), read()], logs({ 9: ['gym'] }));
  eq(trackersOn(went, SAT).shown.map(x => x.id), ['gym', 'read']);
  eq(ticksToday(went, SAT), { left: 1, total: 2 });
  eq(trackerCompletion(went, SAT), { done: 1, total: 2 }, 'the calendar counts it the same way');
  eq(trackerCompletion(state([gym()]), SAT), { done: 0, total: 0 }, 'a day off is not a day with nothing done');
  eq(trackersOn(null, SAT).all, []);
});
t('a counted tracker that fills itself in is not asked for on a day off either', () => {
  const S = state([{ id: 's', name: 'Steps', type: 'number', dailyGoal: 8000, weeklyTarget: 5, days: [...MON_TO_FRI] }], { [SAT]: { s: 3000 } });
  eq(ticksToday(S, SAT), { left: 0, total: 0 });
  S.logs[SAT].s = 9000;
  eq(ticksToday(S, SAT), { left: 0, total: 1 });
});

t('a run carries on over the days it is not for', () => {
  const week = logs({ 4: ['gym'], 5: ['gym'], 6: ['gym'], 7: ['gym'], 8: ['gym'] });
  const run = (l, today, tr = gym()) => recalcStreaks(l, [tr], {}, today).gym;
  eq(run(week, SAT).current, 5); eq(run(week, SUN).current, 5); eq(run(week, NEXT_MON).current, 5, 'Monday is not over yet');
  eq(run({ ...week, ...logs({ 11: ['gym'] }) }, NEXT_MON).current, 6);
  eq(run(week, d(12)).current, 0, 'Monday went by');
  eq(run(logs({ 4: ['gym'], 6: ['gym'] }), d(6)).current, 1, 'a missed Tuesday ends it');
  eq(run({ ...week, ...logs({ 9: ['gym'], 11: ['gym'] }) }, NEXT_MON).current, 7, 'an extra Saturday is a tick like any other');
  eq(run(week, SUN, gym({ days: undefined })).current, 0, 'with no days it is as strict as it was');
  eq(run(week, SAT, gym({ days: undefined })).current, 5);
});
t('streaks without days are what they were, day by day', () => {
  const old = (l, today) => {                     // the rule before days, as it was written
    const dates = Object.keys(l).filter(k => l[k].gym === true).sort(), gap = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);
    if (!dates.length) return [0, 0];
    let best = 1, len = 1, cur = 1;
    for (let i = 1; i < dates.length; i++) { len = gap(dates[i - 1], dates[i]) === 1 ? len + 1 : 1; best = Math.max(best, len); }
    for (let i = dates.length - 2; i >= 0 && gap(dates[i], dates[i + 1]) === 1; i--) cur++;
    if (gap(dates[dates.length - 1], today) > 1) cur = 0;
    return [cur, Math.max(best, cur)];
  };
  for (let m = 0; m < 512; m++) {
    const l = {};
    for (let i = 0; i < 9; i++) if (m & (1 << i)) l[d(3 + i)] = { gym: true };
    const now = recalcStreaks(l, [gym({ days: undefined })], {}, d(12)).gym;
    eq([now.current, now.best], old(l, d(12)), `pattern ${m}`);
  }
});
t('a date that is not one cannot hang it', () => {
  ok(missedBetween(gym(), 'rubbish', 'zzz')); ok(!missedBetween(gym(), FRI, FRI)); ok(!missedBetween(gym(), NEXT_MON, FRI));
});

t('choosing days sets the week, and clearing them leaves it', () => {
  const S = state([gym({ days: undefined, weeklyTarget: 3 })]);
  const a = editTracker(S, 'gym', { name: 'Gym', weeklyTarget: '3', days: [5, 4, 3, 2, 1] }, { today: NEXT_MON }).trackers[0];
  eq(a.days, [1, 2, 3, 4, 5]); eq(a.weeklyTarget, 5);
  eq(a.earlier, [{ to: SUN, dailyGoal: null, weeklyTarget: 3 }]);
  const b = editTracker(state([gym()]), 'gym', { days: null }, { today: NEXT_MON }).trackers[0];
  eq(b.days, null); eq(b.weeklyTarget, 5);
  const c = editTracker(state([gym()]), 'gym', { weeklyTarget: '2', days: null }, { today: NEXT_MON }).trackers[0];
  eq(c.weeklyTarget, 2);
  eq(editTracker(state([gym()]), 'gym', { weeklyTarget: '2' }, { today: NEXT_MON }).trackers[0].weeklyTarget, 5, 'the days decide while there are any');
});
t('nothing changed is nothing saved, and a tracker with no days gains no key', () => {
  const S = state([gym(), read()]);
  ok(editTracker(S, 'gym', { name: 'Gym', weeklyTarget: '', days: [1, 2, 3, 4, 5], category: 'fitness' }, { today: MON }) === S);
  ok(editTracker(S, 'read', { name: 'Read', weeklyTarget: '', days: null }, { today: MON }) === S);
  ok(!('days' in editTracker(S, 'read', { name: 'Books', weeklyTarget: '', days: null }, { today: MON }).trackers[1]));
  ok(editTracker(S, 'gym', { days: [1] }, { today: MON }).logs === S.logs, 'not one log is touched');
});
t('a day already lived is judged by the days it had then', () => {
  let T = editTracker(state([gym({ days: undefined, weeklyTarget: 3 })]), 'gym', { days: MON_TO_FRI }, { today: NEXT_MON });
  eq(trackerCompletion(T, SAT).total, 1, 'last Saturday still asked'); eq(trackerCompletion(T, d(16)).total, 0, 'this one does not');
  T = editTracker(T, 'gym', { days: [1, 3] }, { today: d(20) });
  eq(daysOf(T.trackers[0], SAT), null); eq(daysOf(T.trackers[0], d(13)), MON_TO_FRI); eq(daysOf(T.trackers[0], d(20)), [1, 3]); eq(daysOf(T.trackers[0]), [1, 3]);
  eq(weeklyTargetOf(T.trackers[0], d(13)), 5); eq(weeklyTargetOf(T.trackers[0], d(20)), 2);
});

t('a week of the chosen days pays once, and a Saturday can make up for a missed Tuesday', () => {
  const tick = (S, x) => applyTick(S, { day: d(x), trackerId: 'gym', value: true, today: d(x), now: x }).next;
  let S = state([gym()]);
  for (const x of [4, 6, 7, 8]) S = tick(S, x);
  eq(S.coins, 0);
  S = tick(S, 9);
  eq(S.coins, 20); ok(S[`awarded_gym_${getWeekKey(SAT)}`]); eq(countWeekLogs(S.logs, 'gym', SAT, S.trackers[0]), 5);
});
t('a tick on a day off counts for a linked goal too', () => {
  const S = state([gym()], logs({ 4: ['gym'], 9: ['gym'] }));
  const goal = { id: 'g', link: { trackerId: 'gym', kind: 'count', target: 2 }, createdAt: new Date(2026, 11, 1).getTime() };
  const withDays = linkProgress(goal, S.trackers, S.logs), without = linkProgress(goal, [gym({ days: undefined })], S.logs);
  eq(withDays, without);
});

t('the week’s card never asks for it on a day off, and says why there is nothing to do', () => {
  const week = logs({ 4: ['gym'], 5: ['gym'], 6: ['gym'], 7: ['gym'] });
  const at = (S, day) => { const w = weekClimb(S, day); return [w.next && w.next.t.id, w.open, w.idle]; };
  eq(at(state([gym()], week), FRI), ['gym', 1, null]);
  eq(at(state([gym()], week), SAT), [null, 0, 'off']);
  eq(at(state([gym()], { ...week, ...logs({ 8: ['gym'] }) }), FRI), [null, 0, 'done'], 'Saturday asks for nothing');
  eq(at(state([gym()], { ...week, ...logs({ 8: ['gym'] }) }), d(7)), [null, 0, 'more']);
  eq(at(state([gym(), read()], week), SAT), ['read', 1, null]);
  eq(at(state([read({ weeklyTarget: 1 })], logs({ 4: ['read'] })), d(5)), [null, 1, 'met']);
});
t('it promises a week only while the days it still asks for are enough', () => {
  const S = state([gym()], logs({ 4: ['gym'], 5: ['gym'] }));
  eq(weekClimb(S, d(6)).coins, { can: 20, paid: 0, weeks: 1, of: 1 }); eq(weekClimb(S, d(6)).target, 5);
  eq(weekClimb(S, d(7)).coins.weeks, 0, 'Wednesday went by');
  const made = state([gym()], logs({ 4: ['gym'], 5: ['gym'], 7: ['gym'], 8: ['gym'], 9: ['gym'] }));
  eq(weekClimb(made, SAT).coins.weeks, 1, 'and a Saturday that made it up is a met week');
});

t('the rating’s line asks for today’s trackers only', () => {
  const S = climb => state([gym({ category: 'general' })], {}, climb ? { ratingClimb: { v: 1, from: '2026-12-01', food: [], talk: [], events: [] }, habits: [], achievements: [] } : {});
  const say = (s, day) => todayLines({ S: s, today: day, friends: [] }).brain;
  eq(say(S(true), FRI).action, { kind: 'tick', trackerId: 'gym' });
  eq([say(S(true), SAT).line, say(S(true), SAT).done, say(S(true), SAT).action], ['Nothing to tick today', false, null]);
  ok(/Tick/.test(nextStep(S(false), 'brain', { today: FRI }).text) || nextStep(S(false), 'brain', { today: FRI }).kind === 'add-tracker');
  eq(nextStep(state([gym()]), 'fitness', { today: FRI }).kind, 'tick');
  ok(nextStep(state([gym()]), 'fitness', { today: SAT }).kind !== 'tick');
});
t('the coach does not read a day off as a weak day', () => {
  const now = Date.now(), l = {}, days = MON_TO_FRI;
  for (let i = 0; i < 60; i++) { const k = new Date(now - i * 86400000).toISOString().slice(0, 10); if (weekdayOf(k) <= 5) l[k] = { gym: true }; }
  const snap = buildPatternSnapshot(state([gym({ days })], l), { days: 60 }).trackers[0];
  eq([snap.weekday.sat.days, snap.weekday.sun.days], [0, 0]); eq(snap.series.length, 60); eq(snap.streaks.runs_closed, []);
});

t('the coach says "slipping" only on a day it asks, and only while a day it asked for is undone', () => {
  const ago = i => ymd(new Date(Date.now() - i * 86400000)), now = weekdayOf(ago(0)), other = now % 7 + 1, l = {};
  for (let i = 7; i <= 13; i++) l[ago(i)] = { gym: true };
  const says = (days, more = {}) => allInsights(state([gym({ days, name: 'Gym' })], { ...l, ...more }, { profile: { name: 'Sam' }, habits: [], achievements: [] })).some(x => x.id === 'decline:gym');
  ok(says(null), 'with no days it is as it was'); ok(says([now])); ok(!says([other]), 'not on a day off');
  ok(!says([now], { [ago(0)]: { gym: true } }), 'not once it is all done');
  const snap = d => buildSnapshot(state([gym({ days: d })], l, { profile: { name: 'Sam' }, habits: [], achievements: [] })).trackers[0];
  eq(snap([1, 5]).asked_on, ['Monday', 'Friday']); ok(!('asked_on' in snap(null)));
});
t('a new account’s first week promises the coins on a day that asks', () => {
  const THU = d(7), S = days => state([gym({ days, weeklyTarget: 2 })], logs({ 7: ['gym'] }), { onboarding: { day1: THU }, habits: [], achievements: [] });
  const coins = s => comingUp(s, firstWeek(s, THU)).find(r => r.key === 'coins');
  eq([coins(S(undefined)).off, coins(S([4, 7])).off], [1, 3]);
  ok(!coins(S([1, 4])), 'Monday is next week');
});

t('auto-fill, removing it, and two devices at once all keep working', () => {
  const S = state([gym({ auto: { source: 'weight', threshold: null } })], {}, { vitalsLog: { [SAT]: { weight: 80 } } });
  const now = new Date(2027, 0, 9, 12), p = proposeAutoLogs(S, { now });
  eq(p.map(x => [x.day, x.value]), [[SAT, true]]);
  ok(applyAutoLogs(S, p, { now }).logs[SAT].gym, 'a reading on a day off still fills it in');
  const gone = removeTracker(state([gym({ earlier: [{ to: MON, dailyGoal: null, weeklyTarget: 3, days: [1] }] })], logs({ 4: ['gym'] })), 'gym', 1);
  eq(gone.removedTrackers.gym.earlier, [{ to: MON, dailyGoal: null }]); eq(gone.logs, logs({ 4: ['gym'] }));
  const base = state([gym({ days: undefined, weeklyTarget: 3 })]);
  const here = editTracker(base, 'gym', { days: MON_TO_FRI }, { today: NEXT_MON });
  const there = applyTick(base, { day: NEXT_MON, trackerId: 'gym', value: true, today: NEXT_MON, now: 1 }).next;
  const { state: m } = mergeState(base, here, there);
  eq(m.trackers[0].days, MON_TO_FRI); ok(m.logs[NEXT_MON].gym);
});

console.log(`tracker days: ${n} checks passed`);
