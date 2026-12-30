// Run: node src/lib/ratings/profile.test.mjs   (npm run check:ratingprofile)
import assert from 'node:assert/strict';
import { categoryProfile, goalCreditHelp, nextStep } from './profile.js';
import { goalCredit } from './rules.js';

const T = '2026-10-21';
const tr = (id, category, name) => ({ id, category, name, type: 'boolean' });

// Nothing scored yet: no profile to show.
assert.deepEqual(categoryProfile({ ratings: { brain: 1, finance: 1, fitness: 1, social: 1 } }, { today: T }), { best: null, workOn: null });
assert.deepEqual(categoryProfile({}, { today: T }), { best: null, workOn: null });

// Best is the highest, work-on the lowest of the rest.
{
  const S = { ratings: { brain: 40, finance: 3, fitness: 72, social: 20 }, trackers: [tr('f', 'fitness', 'Gym')] };
  const p = categoryProfile(S, { today: T });
  assert.equal(p.best.id, 'fitness');
  // Finance left the rating (2026-12-14): never offered as the thing to work on.
  assert.equal(p.workOn.id, 'social');
  assert.equal(p.workOn.step.kind, 'add-tracker');
  assert.match(p.workOn.step.text, /social tracker/);
}

// Ties are stable: earlier category wins both ways.
{
  const p = categoryProfile({ ratings: { brain: 30, finance: 30, fitness: 10, social: 10 } }, { today: T });
  assert.equal(p.best.id, 'brain');
  assert.equal(p.workOn.id, 'fitness');
}

// Steps, in order of what pays for longest.
{
  const base = { trackers: [tr('r', 'brain', 'Read 20 pages')] };
  assert.equal(nextStep({ ...base, logs: {} }, 'brain', { today: T }).kind, 'tick');
  assert.match(nextStep({ ...base, logs: {} }, 'brain', { today: T }).text, /Read 20 pages/);
  const ticked = { ...base, logs: { [T]: { r: true } } };
  assert.equal(nextStep(ticked, 'brain', { today: T }).kind, 'self-check');
  assert.equal(nextStep({ ...ticked, brainScore: { result: 104 } }, 'brain', { today: T }).kind, 'keep');
}
{
  const S = { trackers: [tr('s', 'finance', 'No spend')], logs: { [T]: { s: true } }, financeScore: { result: 100 } };
  assert.equal(nextStep(S, 'finance', { today: T, money: true }).kind, 'savings');
  assert.equal(nextStep({ ...S, savings: [{ target: 5 }] }, 'finance', { today: T, money: true }).kind, 'savings', 'a £5 goal does not count');
  assert.equal(nextStep({ ...S, savings: [{ target: 500 }] }, 'finance', { today: T, money: true }).kind, 'keep');
  assert.equal(nextStep(S, 'finance', { today: T }).kind, 'keep', 'savings are the owner\'s only: nobody else is sent to them');
}
{
  const S = { trackers: [tr('c', 'social', 'Call someone')], logs: { [T]: { c: true } }, socialScore: { result: 100 } };
  assert.equal(nextStep(S, 'social', { today: T, friendCount: 1 }).kind, 'friends');
  assert.equal(nextStep(S, 'social', { today: T }).kind, 'keep', 'unknown friend count never nags');
}

// Since 2026-12-30: with a climb in S the step is today's line (todayLine.js), said as a sentence.
{
  const ratingClimb = { v: 1, from: '2026-10-01', start: {}, extra: 0, food: [], friends: [], weeks: [], two: [] };
  const S = { ratingClimb, trackers: [tr('r', 'brain', 'Read 20 pages')], logs: {}, habits: [{ id: 'h', startTime: 1 }] };
  assert.deepEqual(nextStep(S, 'brain', { today: T }), { kind: 'tick', text: 'Tick Read 20 pages today.' });
  assert.deepEqual(nextStep({ ...S, logs: { [T]: { r: true } } }, 'brain', { today: T }), { kind: 'keep', text: 'Ticked for today. Come back tomorrow.' }, 'and never the self-check, which no longer counts');
  assert.deepEqual(nextStep(S, 'fitness', { today: T }), { kind: 'food', text: 'Log some food.' });
  assert.equal(nextStep(S, 'social', { today: T, friendCount: 0 }).text, 'Invite a friend.');
  const p = categoryProfile({ ...S, ratings: { brain: 40, fitness: 9, social: 20 } }, { today: T });
  assert.deepEqual([p.best.label, p.workOn.label], ['Track', 'Health'], 'by the names on the tabs');
}
// Under the old rules the words still read as words.
assert.equal(nextStep({}, 'brain', { today: T }).text, 'Add a tracker. Every day you tick it counts, for good.');
assert.equal(nextStep({}, 'fitness', { today: T }).text, 'Add a health tracker. Every day you tick it counts, for good.');

// What the goals pages say about this week.
{
  const day = (d, h = 12) => Date.parse(`${d}T00:00:00Z`) + h * 3_600_000;
  const g = (made, done) => ({ completed: true, createdAt: day(made), completedAt: day(done) });
  const c = goalCredit({ achievements: [g('2026-10-01', '2026-10-19'), g('2026-10-01', '2026-10-20'), g('2026-10-01', '2026-10-21'), g('2026-10-18', '2026-10-20'), g('2026-09-01', '2026-10-12'), { completed: false, createdAt: day('2026-10-01') }] }, T);
  assert.deepEqual(c, { counted: 2, max: 2, tooSoon: 1 }, 'two of this week’s three count; the one made on Sunday is too new; last week’s is last week’s');
  assert.deepEqual(goalCredit({}, T), { counted: 0, max: 2, tooSoon: 0 });
  assert.match(goalCreditHelp(c).foot, /^1 you finished this week was made less than 7 days before/);
  assert.ok(!JSON.stringify(goalCreditHelp(c)).includes('undefined'));
}

console.log('ratings profile: ok');
