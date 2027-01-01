/** Changing a tracker after it is made: node src/lib/trackers/edit.test.mjs */
import assert from 'node:assert/strict';
import { editTracker, metEarlier } from './edit.js';
import { trackerDone, dailyGoalOf } from './done.js';
import { applyTick } from './tick.js';
import { proposeAutoLogs, applyAutoLogs, isStepTracker, linkTrackerToLifts, liftsLinkedTrackers } from './autoLog.js';
import { countWeekLogs, getWeekKey } from '../../utils/helpers.js';
import { linkProgress } from '../achievements/trackerLink.js';
import { trainingTrackers } from '../body/goal.js';

let n = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const ok = (v, m) => { assert.ok(v, m); n++; };
const get = (S, id) => S.trackers.find(t => t.id === id);

const today = '2026-12-30';                         // a Wednesday
const day = d => `2026-12-${String(d).padStart(2, '0')}`;
const S = {
  coins: 40, coinHistory: [], streaks: {}, profile: {},
  trackers: [
    { id: 't1', name: 'Gym Session', type: 'boolean', color: '#1a7a4a', weeklyTarget: 3, weeklyCoins: 15, category: 'fitness' },
    { id: 't9', name: 'Steps', type: 'number', unit: 'steps', dailyGoal: 8000, weeklyTarget: 2, weeklyCoins: 10, category: 'fitness', auto: { source: 'steps', threshold: null } },
    { id: 't5', name: 'Water', type: 'number', unit: 'glasses', dailyGoal: null, weeklyTarget: null, category: 'general' },
  ],
  logs: { [day(20)]: { t9: 8500 }, [day(21)]: { t1: true, t9: 9000 }, [day(22)]: { t1: true, t9: 8200 }, [day(24)]: { t1: true }, [day(28)]: { t1: true, t9: 8100, t5: 3 }, [day(29)]: { t9: 8800 } },
};

{ // the id, the logs and everything else on it stay
  const T = editTracker(S, 't1', { name: '  Leg day ', weeklyTarget: '3', category: 'fitness' }, { today });
  eq(get(T, 't1'), { ...get(S, 't1'), name: 'Leg day', trains: 'weights' });
  ok(T.logs === S.logs, 'not one log is touched');
  eq(T.trackers.map(t => t.id), ['t1', 't9', 't5'], 'and it keeps its place');
  eq(S.trackers[0].name, 'Gym Session', 'the state given is not changed');
}
{ // nothing changed, nothing saved
  ok(editTracker(S, 't1', { name: 'Gym Session', weeklyTarget: '3', category: 'fitness' }, { today }) === S);
  ok(editTracker(S, 't5', { name: 'Water', unit: 'glasses', dailyGoal: '', weeklyTarget: '', category: 'general' }, { today }) === S);
  ok(editTracker(S, 'nobody', { name: 'x' }, { today }) === S);
  ok(editTracker(S, 't1', { name: '   ' }, { today }) === S, 'a name can’t be emptied');
}
{ // odd numbers
  eq(get(editTracker(S, 't1', { weeklyTarget: '12' }, { today }), 't1').weeklyTarget, 7);
  eq(get(editTracker(S, 't1', { weeklyTarget: '-2' }, { today }), 't1').weeklyTarget, null);
  eq(get(editTracker(S, 't5', { dailyGoal: '2.5' }, { today }), 't5').dailyGoal, 2.5);
  eq(get(editTracker(S, 't1', { unit: 'kg', dailyGoal: '9' }, { today }), 't1').unit, undefined, 'a yes or no has no unit and no amount');
}
{ // a day already lived keeps the target it was lived under
  const T = editTracker(S, 't9', { dailyGoal: '10000' }, { today });
  const t = get(T, 't9');
  eq(t.earlier, [{ to: day(29), dailyGoal: 8000, weeklyTarget: 2, auto: { source: 'steps', threshold: null } }]);
  ok(trackerDone(t, 8500, day(20)), 'yesterday and before: 8,000');
  ok(!trackerDone(t, 8500, today) && !trackerDone(t, 8500), 'today: 10,000');
  eq([dailyGoalOf(t, day(29)), dailyGoalOf(t, today), dailyGoalOf(t)], [8000, 10000, 10000]);
  eq(countWeekLogs(T.logs, 't9', day(22), t), 2, 'last week’s count is what it was');
  // changed again the same day: only finished days matter
  eq(get(editTracker(T, 't9', { dailyGoal: '12000' }, { today }), 't9').earlier, t.earlier);
  // and later
  const later = get(editTracker(T, 't9', { dailyGoal: '6000' }, { today: '2027-01-10' }), 't9');
  eq(later.earlier.map(e => [e.to, e.dailyGoal]), [[day(29), 8000], ['2027-01-09', 10000]]);
  eq([dailyGoalOf(later, day(22)), dailyGoalOf(later, '2027-01-05'), dailyGoalOf(later, '2027-01-10')], [8000, 10000, 6000]);
  // a first target doesn't fail the days before there was one
  const w = get(editTracker(S, 't5', { dailyGoal: '8' }, { today }), 't5');
  ok(trackerDone(w, 3, day(28)) && !trackerDone(w, 3, today));
}
{ // a linked goal keeps its count, by id, whatever the tracker is called or asks for now
  const goal = { id: 'a', link: { trackerId: 't9', mode: 'count', count: 20, since: new Date(2026, 11, 20).getTime() } };
  const now = new Date(2026, 11, 30, 12).getTime();
  const before = linkProgress(goal, S.trackers, S.logs, now);
  const T = editTracker(S, 't9', { name: 'Daily walk', dailyGoal: '12000' }, { today });
  const after = linkProgress(goal, T.trackers, T.logs, now);
  eq([before.done, after.done], [5, 5]); eq(after.tracker, 'Daily walk');
}
{ // auto-fill goes on, and doesn't come from the name
  const T = editTracker(S, 't9', { name: 'Daily walk', unit: '' }, { today });
  const t = get(T, 't9');
  eq(t.auto, { source: 'steps', threshold: null });
  const at = { ...T, vitalsLog: { [today]: { stepsWhoop: 11000 } } };
  const p = proposeAutoLogs(at, { now: new Date(2026, 11, 30, 20) });
  eq(p.map(x => [x.day, x.trackerId, x.value]), [[today, 't9', 11000]], 'the watch still fills it');
  eq(applyAutoLogs(at, p, { now: new Date(2026, 11, 30, 20) }).logs[today].t9, 11000);
  ok(isStepTracker({ name: 'Walk', unit: 'steps' }));
  const L = editTracker(linkTrackerToLifts(S, 't1'), 't1', { name: 'Leg day' }, { today });
  eq(liftsLinkedTrackers(L).map(t => t.id), ['t1', ], 'a finished workout still ticks it');
}
{ // a week already paid is not taken back because the target moved
  const wk = `awarded_t1_${getWeekKey(day(22))}`;
  const paid = { ...S, [wk]: true };
  const T = editTracker(paid, 't1', { weeklyTarget: '5' }, { today });
  const tick = (St, d, id, v) => applyTick(St, { day: d, trackerId: id, value: v, today, now: 1 });
  const of = (r, id) => r.effects.filter(e => e.tracker.id === id).map(e => e.type);
  eq(of(tick(T, day(26), 't5', 1), 't1'), [], 'ticking something else in that week');
  ok(tick(T, day(26), 't5', 1).next[wk]);
  eq(of(tick(T, day(24), 't1', false), 't1'), ['refund'], 'undoing one of its own ticks still does');
  // the week it changed in: met at 2 before, asks for 5 now
  const thisWk = `awarded_t9_${getWeekKey(today)}`;
  const U = editTracker({ ...S, [thisWk]: true }, 't9', { weeklyTarget: '5', dailyGoal: '9000' }, { today });
  ok(metEarlier(get(U, 't9'), U.logs, today));
  eq(of(tick(U, today, 't5', 2), 't9'), []);
  ok(!metEarlier(get(U, 't9'), U.logs, '2027-01-12'), 'a week that starts after the change has only the new one');
  ok(!metEarlier(get(S, 't9'), S.logs, today), 'a tracker never changed is as it always was');
  // lowering it pays this week on the next tick, as reaching it does
  eq(tick(editTracker(S, 't1', { weeklyTarget: '1' }, { today }), today, 't5', 1).effects.map(e => [e.type, e.tracker.id]), [['award', 't1'], ['award', 't9']]);
}
{ // the body goal reads training by name
  const kinds = St => trainingTrackers(St, {});
  eq(kinds(S), { weights: ['t1'], cardio: [] });
  const T = editTracker(S, 't1', { name: 'Leg day' }, { today });
  eq(kinds(T).weights, ['t1'], 'renamed, it is still training');
  eq(get(editTracker(T, 't1', { name: 'Gym' }, { today }), 't1').trains, undefined, 'and says so itself once it can');
  eq(kinds(editTracker(T, 't1', { category: 'brain', name: 'Reading' }, { today })).weights, [], 'moved to another category it is something else');
  eq(kinds(editTracker(S, 't9', { name: 'Daily walk' }, { today })).cardio, [], 'a step count is not a session, whatever it is called');
  eq(kinds(editTracker(S, 't5', { name: 'Swim' }, { today })).cardio, ['t5'], 'a new name can still say what it is');
}
console.log(`tracker edit: ${n} checks passed`);
