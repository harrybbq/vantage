/**
 * The facts on the small drawings of your own Hub (lookPreview.js).
 * Hermetic: the day and the moment are handed in. Run: npm run check:console
 */
import assert from 'node:assert/strict';
import { lookPreview } from './lookPreview.js';

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };
const TODAY = '2027-03-18', NOW = new Date(2027, 2, 18, 18, 20).getTime();   // a Thursday
const S = {
  profile: { name: 'Sam Hale' }, coins: 1465, prestige: 1, ratings: { ovr: 44 },
  trackers: [
    { id: 'gym', name: 'Gym session', type: 'boolean', weeklyTarget: 4, weeklyCoins: 20 },
    { id: 'read', name: 'Read 20 pages', type: 'boolean', weeklyTarget: 5, weeklyCoins: 10 },
    { id: 'steps', name: 'Steps', type: 'number', dailyGoal: 10000, weeklyTarget: 5, weeklyCoins: 15 },
    { id: 'free', name: 'No week of its own', type: 'boolean' },
  ],
  logs: { '2027-03-14': { gym: true }, '2027-03-15': { gym: true, read: true }, '2027-03-16': { steps: 10400 }, '2027-03-17': { gym: true, steps: 9000 }, [TODAY]: { read: true, steps: 7240 } },
  calendarEvents: { [TODAY]: [{ title: 'Stand-up', time: '09:30' }, { title: 'Book club', time: '20:30' }, { title: 'Leg day', time: '19:00' }] },
  achievements: [{ id: 'a', completed: true }, { id: 'b' }],
  habits: [{ id: 'h', name: 'Smoking', startTime: NOW - 74 * 86400000, milestones: [{ id: 'm', label: '100 days', duration: 100 * 86400000 }] }],
};

t('the week counts ticks from Monday, and only up to each tracker’s own week', () => {
  const p = lookPreview(S, TODAY, NOW);
  assert.deepEqual(p.week.map(d => d.up), [2, 1, 1, 1, 0, 0, 0], 'Sunday the 14th is last week, and 9,000 steps is not a tick');
  assert.deepEqual(p.week.map(d => d.state), ['past', 'past', 'past', 'today', 'ahead', 'ahead', 'ahead']);
  assert.equal(p.ticks, 5);
  assert.equal(p.left, 3, 'gym, steps and the one with no week');
  assert.equal(p.prize, 45);
  const over = lookPreview({ ...S, trackers: [{ ...S.trackers[0], weeklyTarget: 1 }] }, TODAY, NOW);
  assert.equal(over.ticks, 1, 'a second gym day adds nothing to a week of one');
});

t('steps never fall, and the last one is the tallest', () => {
  for (const day of ['2027-03-15', '2027-03-18', '2027-03-21']) {
    const h = lookPreview(S, day, NOW).week.map(d => d.h);
    for (let i = 1; i < 7; i++) assert.ok(h[i] >= h[i - 1], `${day}: ${h}`);
    assert.equal(h[6], 96);
    assert.ok(h.every(Number.isFinite), `${day}: ${h}`);
  }
});

t('the next thing, the rows and the facts are the person’s own', () => {
  const p = lookPreview(S, TODAY, NOW);
  assert.equal(p.next.name, 'Gym session');
  assert.deepEqual(p.next.week, { have: 2, want: 4 });
  assert.deepEqual(p.rows.map(r => r.name), ['No week of its own', 'Steps']);
  assert.deepEqual(p.rows[1].amount, { p: 0.724, have: '7,240', of: '10,000' });
  assert.deepEqual(p.facts, [{ n: '19:00', l: 'Leg day' }, { n: '1', l: 'habit' }, { n: '1', l: 'goal done' }, { n: '44', l: 'rating' }]);
  assert.deepEqual(p.habits, [{ name: 'Smoking', p: 0.74, say: '74 days' }]);
  assert.deepEqual(p.goals, { done: 1, total: 2 });
});

t('an account with nothing in it still draws, and nothing is made up', () => {
  for (const empty of [null, {}, { trackers: null, logs: null, habits: null, achievements: null, calendarEvents: null }]) {
    const p = lookPreview(empty, TODAY, NOW);
    assert.equal(p.left, null);
    assert.equal(p.next, null);
    assert.deepEqual([p.rows, p.habits, p.goals], [[], [], null]);
    assert.deepEqual(p.facts, [{ n: '0', l: 'coins' }]);
    assert.equal(p.week.length, 7);
  }
});

t('nothing in S is touched', () => {
  const before = JSON.stringify(S);
  lookPreview(S, TODAY, NOW);
  assert.equal(JSON.stringify(S), before);
});

console.log(`look preview: ${n} tests passed`);
