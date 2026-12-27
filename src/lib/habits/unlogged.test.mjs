/**
 * "I had none" and "I never logged" are different things (Dec 2026).
 * Invented data only. NOW is Wed 24 Feb 2027, 15:00: the open week began Mon 22 Feb.
 */
import assert from 'node:assert/strict';
import { periods, streak, bestStreak, bestBefore, dryTotal, onTargetTotal, dryBonusDue, unanswered, answerNone, toggleUse, addUse, isoDay, addDays, ANSWER_FROM, DAY } from './cutdown.js';
import { recordOf, recordLabel } from './record.js';
import { sceneryLevel } from './view.js';
import { finishHabit, resumeHabit } from './finished.js';
import { mergeState } from '../state/merge.js';

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };
const NOW = new Date(2027, 1, 24, 15).getTime();
const cut = (o = {}) => ({ id: 'c', name: 'Takeaways', kind: 'cut', startTime: NOW - 60 * DAY, budget: { max: 2, per: 'week' }, budgetSince: '2027-01-25', useDays: [], milestones: [], ...o });
const wrap = h => ({ habits: [h] }), of = s => s.habits[0];
// closed weeks since the budget began: 25 Jan, 1 Feb, 8 Feb, 15 Feb

t('never logged: no weeks on budget, none dry, no coins', () => {
  const h = cut();
  assert.equal(streak(h, NOW), 0); assert.equal(bestStreak(h, NOW), 0); assert.equal(onTargetTotal(h, NOW), 0); assert.equal(dryTotal(h, NOW), 0);
  assert.equal(dryBonusDue(h, NOW), null); assert.equal(sceneryLevel(h, NOW), 0);
  assert.equal(unanswered(h, NOW).length, 4);
  assert.equal(recordLabel(recordOf(h, NOW)), 'Nothing logged yet');
});
t('one tap says "none", and then they all count', () => {
  const h = of(answerNone(wrap(cut()), 'c', NOW));
  assert.equal(streak(h, NOW), 4); assert.equal(dryTotal(h, NOW), 4); assert.equal(dryBonusDue(h, NOW), '2027-02-15', 'the last one only, never a backlog');
  assert.deepEqual(h.none, { '2027-01-25': '2027-02-22' }, 'kept as one span');
  assert.equal(unanswered(h, NOW).length, 0);
  const s = wrap(h); assert.equal(answerNone(s, 'c', NOW), s, 'nothing to answer, nothing written');
  assert.equal(unanswered(h, NOW + 7 * DAY).length, 1, 'next week is asked about in its turn');
});
t('a quiet week neither breaks a run nor adds to it', () => {
  const h = cut({ useDays: ['2027-01-26', '2027-02-03', '2027-02-16'] });     // 8 Feb has nothing
  assert.deepEqual(periods(h, NOW).map(p => !!p.silent), [false, false, true, false, false]);
  assert.equal(streak(h, NOW), 3); assert.equal(bestStreak(h, NOW), 3); assert.equal(bestBefore(h, NOW), 0);
  const r = recordOf(h, NOW); assert.deepEqual([r.good, r.of], [3, 3]); assert.equal(recordLabel(r), '3 of 3 logged weeks on budget');
  assert.equal(r.marks.filter(m => m.silent).length, 1);
  assert.equal(streak(of(answerNone(wrap(h), 'c', NOW)), NOW), 4);
});
t('an over-budget week still ends the run, with a quiet week either side', () => {
  const h = cut({ useDays: ['2027-02-02', '2027-02-03', '2027-02-04', '2027-02-16'] });   // 1 Feb is over
  assert.equal(streak(h, NOW), 1); assert.equal(sceneryLevel(h, NOW), 0);
});
t('any day logged answers for its week; so does taking the only one back', () => {
  const s = addUse(wrap(cut()), 'c', '2027-02-17', NOW);
  assert.equal(streak(of(s), NOW), 1);
  const back = of(toggleUse(s, 'c', '2027-02-17', NOW));
  assert.deepEqual(back.useDays, []); assert.equal(streak(back, NOW), 1, 'they looked at that week and said none'); assert.equal(unanswered(back, NOW).length, 3);
  const open = of(toggleUse(addUse(wrap(cut()), 'c', '2027-02-23', NOW), 'c', '2027-02-23', NOW));
  assert.equal(open.none, undefined, 'the week still open is not answered early');
});
t('a day added later to a week marked none counts as the day it was', () => {
  const h = of(addUse(answerNone(wrap(cut()), 'c', NOW), 'c', '2027-02-10', NOW));
  assert.equal(streak(h, NOW), 4); assert.equal(dryTotal(h, NOW), 3);
});
t('weeks from before this rule keep the verdict they had', () => {
  const h = cut({ budgetSince: '2026-11-30' });                          // four closed weeks before, eight after
  assert.equal(ANSWER_FROM, '2026-12-28');
  assert.equal(streak(h, NOW), 4); assert.equal(unanswered(h, NOW).length, 8);
  const at = new Date(2026, 11, 30, 12).getTime();
  assert.equal(streak(h, at), 4, 'the day it ships, nothing moves'); assert.equal(unanswered(h, at).length, 0);
});
t('months work the same way, and changing the budget to months keeps the answer', () => {
  const m = cut({ budget: { max: 4, per: 'month' }, budgetSince: '2026-12-10' });
  assert.equal(streak(m, NOW), 1); assert.equal(unanswered(m, NOW).length, 1);
  assert.equal(streak(of(answerNone(wrap(m), 'c', NOW)), NOW), 2);
  const weeks = of(answerNone(wrap(cut({ budgetSince: '2026-12-28' })), 'c', NOW));
  assert.equal(unanswered({ ...weeks, budget: { max: 4, per: 'month' } }, NOW).length, 0);
});
t('a finished habit keeps counting without being asked, and still has it when it comes back', () => {
  const year = cut({ budgetSince: '2027-01-25', useDays: ['2027-01-26', '2027-02-02'] });
  const at = new Date(2027, 1, 10, 12).getTime();                        // folded away on Wed 10 Feb
  const s = finishHabit(wrap(year), 'c', at);
  assert.equal(streak(of(s), NOW), 4); assert.equal(unanswered(of(s), NOW).length, 0);
  const b = of(resumeHabit(s, 'c', NOW));
  assert.equal(streak(b, NOW), 4); assert.equal(b.finishedAt, null);
  assert.equal(unanswered(b, NOW + 7 * DAY).length, 1);
});
t('answers from two devices both survive', () => {
  const base = wrap(cut({ useDays: ['2027-02-02'] }));
  const early = answerNone(base, 'c', new Date(2027, 1, 3, 12).getTime());
  const late = toggleUse(addUse(base, 'c', '2027-02-17', NOW), 'c', '2027-02-17', NOW);
  const h = of(mergeState(base, early, late).state);
  assert.equal(Object.keys(h.none).length, 2); assert.equal(streak(h, NOW), 3);
});
t('junk in the saved answer is ignored', () => {
  for (const none of [null, [], 'x', { a: 'b' }, { '2027-02-15': 7 }, { '2027-02-22': '2027-02-15' }]) assert.equal(streak(cut({ none }), NOW), 0);
  assert.equal(isoDay(NOW), addDays('2027-02-23', 1));
});
console.log(`unlogged Cut down weeks: ${n} tests passed`);
