// Run: node src/lib/ratings/todayLine.test.mjs
import assert from 'node:assert/strict';
import { todayLines, tickRaises } from './todayLine.js';
import { climbNumbers, newClimb } from './rules.js';

let n = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const ok = (c, m) => { assert.ok(c, m); n++; };
const T = '2026-12-17', at = (day, h = 12) => Date.parse(`${day}T00:00:00Z`) + h * 3_600_000;
const tr = (id, name, category, more = {}) => ({ id, name, category, type: 'boolean', ...more });
const climb = { ...newClimb({ from: '2026-12-01' }), food: [], friends: [], weeks: [], two: [] };
const base = { trackers: [tr('gym', 'Gym session', 'fitness'), tr('read', 'Read', 'brain')], logs: {}, ratingClimb: climb };
const say = (S, opts = {}) => todayLines({ S, today: T, friends: [{ id: 'p', name: 'Priya Shah', unread: 0 }], unread: 0, ate: false, ...opts });
const pick = r => [r.line, r.done, r.action];

// The shape a card reads.
{
  const r = say(base);
  eq(Object.keys(r), ['brain', 'fitness', 'social']);
  eq(Object.values(r).map(x => x.name), ['Track', 'Health', 'Social']);
  for (const x of Object.values(r)) eq(Object.keys(x), ['id', 'name', 'line', 'done', 'action', 'more']);
}

// ── Track ──
eq(pick(say(base).brain), ['Tick Read today', false, { kind: 'tick', trackerId: 'read' }], 'a tick that fills the day before one that is shared');
eq(pick(say({ ...base, trackers: [base.trackers[0]] }).brain), ['Tick Gym session today', false, { kind: 'tick', trackerId: 'gym' }]);
eq(pick(say({ ...base, trackers: [] }).brain), ['Add a tracker', false, { kind: 'add-tracker' }]);
eq(pick(say({ ...base, trackers: [tr('s', 'Steps', undefined, { auto: { source: 'steps' } }), tr('w', 'Water')] }).brain)[2], { kind: 'tick', trackerId: 'w' }, 'one that fills itself in is asked for last');
{
  const r = say({ ...base, logs: { [T]: { read: true } } }).brain;
  eq(pick(r), ['Ticked for today', true, null]);
  eq(r.more, null, 'and nothing more to say with no goal ready');
  const half = say({ ...base, logs: { [T]: { gym: true } } });
  eq([half.brain.done, half.brain.more], [true, { line: 'Tick Read today', action: { kind: 'tick', trackerId: 'read' } }], 'a gym tick moved it; reading fills the day');
  eq(pick(say({ ...base, trackers: [], calendarEvents: { '2027-03-01': [{ createdAt: at(T) }] } }).brain), ['Added to your calendar today', true, null]);
}
{
  const done = { ...base, logs: { [T]: { read: true } } }, g = (id, more = {}) => ({ id, name: id, createdAt: at('2026-12-01'), ...more });
  eq(say({ ...done, achievements: [g('Book the dentist')] }).brain.more, { line: 'Finish “Book the dentist”. Worth three days', action: { kind: 'goal', goalId: 'Book the dentist' } });
  eq(say({ ...done, achievements: [g('New', { createdAt: at('2026-12-14') })] }).brain.more, null, 'too new to count');
  eq(say({ ...done, achievements: [g('a', { completed: true, completedAt: at('2026-12-14') }), g('b', { completed: true, completedAt: at('2026-12-15') }), g('c')] }).brain.more, null, 'two finished this week already');
  const linked = { trackerId: 'gym', mode: 'count', count: 3, since: at('2026-12-01') };
  const logs = { ...done.logs, '2026-12-08': { gym: true }, '2026-12-09': { gym: true }, '2026-12-10': { gym: true } };
  eq(say({ ...done, logs, achievements: [g('Other'), g('Three sessions', { link: linked })] }).brain.more.action, { kind: 'goal', goalId: 'Three sessions' }, 'one its tracker has completed comes first');
  eq(say({ ...done, achievements: [g('Three sessions', { link: linked })] }).brain.more, null, 'and one it has not is not ready');
}

// ── Health ──
eq(pick(say(base).fitness), ['Log some food', false, { kind: 'food' }]);
{
  const r = say(base, { ate: true }).fitness;
  eq(pick(r), ['Food logged today', true, null]);
  eq(r.more, { line: 'Start a habit. Each day you keep it adds half a day', action: { kind: 'add-habit' } });
  eq(say({ ...base, habits: [{ id: 'h', startTime: 1 }] }, { ate: true }).fitness.more, null);
  eq(pick(say({ ...base, ratingClimb: { ...climb, food: [T] } }, { ate: undefined }).fitness)[0], 'Food logged today', 'a host that does not know goes by the rating');
  eq(pick(say({ ...base, vitalsLog: { [T]: { weight: 80 } } }).fitness), ['Weight logged today', true, null]);
  eq(pick(say({ ...base, burnLog: { [T]: [{ id: 'm', kcal: 200 }] } }).fitness)[0], 'Activity logged today');
  const tick = say({ ...base, logs: { [T]: { gym: true } } }).fitness;
  eq([tick.line, tick.done, tick.more], ['Ticked for today', true, { line: 'Log some food', action: { kind: 'food' } }]);
  eq(pick(say({ ...base, vitalsLog: { [T]: { sleep: 7, recovery: 60 } } }).fitness)[1], false, 'a band’s own reading moves nothing, so nothing is claimed');
}

// ── Social ──
eq(pick(say(base).social), ['Write to a friend. It counts when you both write today', false, { kind: 'people' }], 'the condition is part of the promise');
eq(pick(say(base, { friends: [{ id: 'a', name: 'Al', unread: 1 }, { id: 'p', name: 'Priya Shah', unread: 4 }] }).social), ['Write back to Priya', false, { kind: 'conversation', friendId: 'p' }]);
eq(pick(say(base, { friends: null, unread: 2 }).social), ['Write back to a friend', false, { kind: 'people' }], 'only a total to go on');
eq(pick(say(base, { friends: [] }).social), ['Invite a friend', false, { kind: 'invite' }]);
eq(pick(say({ ...base, ratingInputs: { friends: 0 } }, { friends: null }).social)[0], 'Invite a friend', 'still loading, but we know there are none');
eq(pick(say(base, { friends: null }).social)[0], 'Write to a friend. It counts when you both write today', 'still loading: nobody is told they have no friends');
eq(pick(say({ ...base, trackers: [tr('c', 'Call home', 'social')] }, { friends: [] }).social), ['Tick Call home today', false, { kind: 'tick', trackerId: 'c' }]);
{
  const both = { ...base, ratingClimb: { ...climb, two: [T] } };
  eq(pick(say(both).social), ['You and a friend wrote today', true, null]);
  eq(say(both).social.more, null, 'a group is only mentioned when we know there is none');
  eq(say(both, { group: null }).social.more.action, { kind: 'group' });
  eq(say(both, { group: { id: 'g' } }).social.more, null);
}

// What the tick beside the lines says it raises never disagrees with them.
{
  const raise = (id, S) => tickRaises(S.trackers.find(t => t.id === id), say(S), S, T);
  eq(raise('gym', base), 'Health');
  eq(raise('read', base), 'Track');
  eq(raise('gym', { ...base, vitalsLog: { [T]: { weight: 80 } } }), null, 'Health has already moved as far as a tick takes it');
  eq(raise('read', { ...base, ratingClimb: { ...climb, from: T } }), null, 'nothing is raised on the day of a prestige');
  eq(tickRaises(null, say(base), base, T), null);
}

// The day of a prestige belongs to the climb that ended.
for (const x of Object.values(say({ ...base, ratingClimb: { ...climb, from: T } }))) eq(pick(x), ['A new climb starts tomorrow', true, null]);
eq(say({}).brain.line, 'Add a tracker', 'an empty state is a new person, not an error');
eq(todayLines({ S: undefined, today: T }).brain.action, { kind: 'add-tracker' });
eq(todayLines().brain.done, true, 'no day given: nothing is asked of anyone');

// A number at 99 is never told that it has stopped counting.
{
  const full = { ...base, ratingClimb: { ...climb, start: { brain: 200, fitness: 200, social: 200 } }, ratings: { brain: 99, fitness: 99, social: 99, ovr: 98 } };
  eq(say(full), say(base));
  ok(!JSON.stringify(say(full)).match(/full|enough|stop/i));
}

// Every line that asks for something is telling the truth: do it, and that number goes up.
{
  const now = at(T, 15), before = climbNumbers(base, climb, { now });
  const after = (S, c = climb) => climbNumbers(S, c, { now });
  const r = say(base);
  ok(after({ ...base, logs: { [T]: { [r.brain.action.trackerId]: true } } }).brain > before.brain);
  ok(after(base, { ...climb, food: [T] }).fitness > before.fitness);
  ok(after(base, { ...climb, two: [T] }).social > before.social);
  ok(after(base, { ...climb, friends: [T] }).social > before.social);
}
console.log(`today’s lines: ${n} checks passed`);
