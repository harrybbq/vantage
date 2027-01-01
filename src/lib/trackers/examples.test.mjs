// node src/lib/trackers/examples.test.mjs — the two example trackers, and when the climb leaves them out.
import assert from 'node:assert/strict';
import { withoutExamples, isUntouchedExample } from './examples.js';
import { applyTick } from './tick.js';
import { DEFAULT_STATE } from '../../data/initialState.js';
import { setPicks, finishOverlay } from '../onboarding/onboarding.js';
import { hasMeaningfulData, looksLikeFactoryDefault, meaningfulEvidence } from '../state/meaningful.js';
import { mergeState } from '../state/merge.js';

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };
const fresh = () => JSON.parse(JSON.stringify(DEFAULT_STATE));
const evening = S => finishOverlay(setPicks(S, ['fitness'], 1, { scoped: true, day1: '2027-03-18' }));
const ids = S => withoutExamples(S).trackers.map(x => x.id);
const DAY = '2027-03-18';

t('the seeds are still what this file thinks they are', () => {
  assert.deepEqual(DEFAULT_STATE.trackers.map(x => x.name), ['Gym Session', 'Protein Goal']);
});

t('after the climb’s first evening the two are left out, and the saved state still has them', () => {
  const S = evening(fresh());
  assert.deepEqual(ids(S), []);
  assert.deepEqual(S.trackers.map(x => x.id), ['t1', 't2']);
  const mine = { id: 'st-walk', name: 'Walk for 20 minutes', type: 'boolean' };
  assert.deepEqual(ids({ ...S, trackers: [...S.trackers, mine] }), ['st-walk']);
});

t('any account that did not come in that way sees what it always saw, and the same object', () => {
  const finishedOctober = finishOverlay(setPicks(fresh(), ['fitness'], 1, { scoped: true }));
  for (const S of [fresh(), finishedOctober, { ...finishedOctober, tutorialCompleted: false }, { trackers: null, onboarding: { day1: DAY } }, {}, null]) assert.equal(withoutExamples(S), S);
});

t('one tick, on any day, from anywhere, and it is shown', () => {
  const S = evening(fresh());
  assert.deepEqual(ids({ ...S, logs: { '2027-01-02': { t1: true } } }), ['t1']);
  assert.deepEqual(ids(applyTick(S, { day: DAY, trackerId: 't2', value: true, today: DAY, now: 1 }).next), ['t2']);
  assert.deepEqual(ids({ ...S, logsAuto: { [DAY]: { t1: 'workout' } } }), ['t1'], 'filled in by a wearable');
  // ticked and unticked again: they used it, so it stays in view
  const on = applyTick(S, { day: DAY, trackerId: 't1', value: true, today: DAY, now: 1 }).next;
  assert.deepEqual(ids(applyTick(on, { day: DAY, trackerId: 't1', value: false, today: DAY, now: 2 }).next), ['t1']);
  assert.deepEqual(ids({ ...S, awarded_t2_2027W11: true }), ['t2'], 'paid for once');
});

t('changed in any way, or pointed at, and it is shown', () => {
  const S = evening(fresh());
  const change = patch => ({ ...S, trackers: S.trackers.map(x => (x.id === 't1' ? { ...x, ...patch } : x)) });
  for (const patch of [{ name: 'Gym' }, { weeklyTarget: 4 }, { color: '#000000' }, { auto: { source: 'workout', threshold: null } }, { autoOff: true }]) assert.deepEqual(ids(change(patch)), ['t1'], JSON.stringify(patch));
  assert.deepEqual(ids({ ...S, achievements: [{ id: 'g', link: { trackerId: 't2', mode: 'count', count: 5 } }] }), ['t2'], 'a goal ticks off with it');
  assert.deepEqual(ids({ ...S, bodyGoal: { gymTrackerId: 't1' } }), ['t1'], 'the body goal counts it');
  assert.equal(isUntouchedExample(S, { id: 't3', name: 'Amount Saved' }), false, 'the retired third example is not one of these');
});

t('the save and load guards read the same state they always read', () => {
  const S = evening(fresh());
  assert.equal(looksLikeFactoryDefault(fresh()), true);
  assert.equal(hasMeaningfulData(S), true, 'the picks alone are something to lose');
  assert.deepEqual(meaningfulEvidence(S), ['onboarding'], 'and nothing about the trackers changed that');
  const ticked = applyTick({ ...S, trackers: [...S.trackers, { id: 'st-walk', name: 'Walk', type: 'boolean', weeklyTarget: 3, weeklyCoins: 15 }] }, { day: DAY, trackerId: 'st-walk', value: true, today: DAY, now: 1 }).next;
  assert.ok(meaningfulEvidence(ticked).includes('logs') && meaningfulEvidence(ticked).includes('trackers'));
});

t('why they are not deleted: another device may be ticking one at that moment', () => {
  const base = fresh();
  const phone = evening(fresh());                                             // the climb, on a phone
  const laptop = applyTick(fresh(), { day: DAY, trackerId: 't1', value: true, today: DAY, now: 1 }).next;   // the console, on a laptop
  const both = mergeState(base, phone, laptop).state;
  assert.deepEqual(both.trackers.map(x => x.id), ['t1', 't2']);
  assert.deepEqual(ids(both), ['t1'], 'the one that was used comes back into view');
  const deleted = mergeState(base, { ...phone, trackers: [] }, laptop).state;
  assert.deepEqual([deleted.trackers.length, deleted.logs[DAY].t1], [0, true], 'deleting would have kept the tick and lost its tracker');
});

console.log(`examples: ${n} tests passed`);
