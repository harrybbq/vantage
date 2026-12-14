/**
 * People: each friend once, with their last message.
 * Run: npm run check:people
 */
import assert from 'node:assert/strict';
import { peopleRows, seenText, peopleWaiting } from './people.js';

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };
const at = h => ({ id: `m${h}`, body: `said ${h}h ago`, sender_id: 'x', created_at: new Date(Date.UTC(2026, 11, 8, 12) - h * 3600e3).toISOString() });
const F = (id, ovr, online = false, extra = {}) => ({ id, name: id, handle: id, ovr, online, lastSeenDays: online ? 0 : 2, ...extra });
const C = (id, h, unread = 0, extra = {}) => ({ id, name: id, last: at(h), unread, canSend: true, muted: false, friend: {}, ...extra });

t('each friend is one row, carrying both what Friends and Messages showed', () => {
  const friends = [F('maya', 78, true), F('priya', 83), F('jonas', 71), F('bex', 69), F('tomasz', 64)];
  const inbox = [C('maya', 0.2, 2), C('priya', 5, 1), C('jonas', 27), C('bex', 120)];
  const { people, earlier } = peopleRows(friends, inbox);
  assert.equal(people.length, 5, 'nobody is listed twice');
  assert.deepEqual(earlier, []);
  assert.deepEqual(people.map(p => p.id), ['maya', 'priya', 'jonas', 'bex', 'tomasz']);
  assert.equal(people[0].unread, 2);
  assert.equal(people[0].ovr, 78, 'the rating stays on the row');
  assert.equal(people[0].last.body, 'said 0.2h ago');
  assert.equal(people[4].last, null, 'a friend you have not messaged is still there');
  assert.equal(people[4].canSend, true);
});

t('order: unread, then recent conversations, then the rest by online and rating', () => {
  const friends = [F('quiet-high', 90), F('quiet-online', 50, true), F('old-chat', 60), F('new-chat', 55), F('unread-old', 40)];
  const inbox = [C('new-chat', 1), C('old-chat', 200), C('unread-old', 300, 3)];
  assert.deepEqual(peopleRows(friends, inbox).people.map(p => p.id), ['unread-old', 'new-chat', 'old-chat', 'quiet-online', 'quiet-high']);
});

t('muted friends go last and are not counted; ex-friends keep their thread under Earlier', () => {
  const friends = [F('loud', 50), F('muted', 99, true, { silenced: true })];
  const inbox = [C('muted', 0.1, 7, { silenced: true }), C('loud', 3, 1), C('gone', 50, 0, { canSend: false, note: 'Not friends any more', friend: null }), C('blocked', 20, 0, { canSend: false, note: 'Blocked', friend: null })];
  const { people, earlier } = peopleRows(friends, inbox);
  assert.deepEqual(people.map(p => p.id), ['loud', 'muted']);
  assert.equal(people[1].unread, 0, 'a muted friend\'s unread is not shouted');
  assert.equal(people[1].silenced, true);
  assert.deepEqual(earlier.map(r => r.id), ['blocked', 'gone'], 'newest first');
  assert.equal(earlier[1].note, 'Not friends any more');
  // a friend whose conversation cannot be sent to (suspended) says so
  assert.equal(peopleRows([F('sus', 10)], [C('sus', 1, 0, { canSend: false })]).people[0].canSend, false);
});

t('nothing in, nothing out', () => {
  assert.deepEqual(peopleRows([], []), { people: [], earlier: [] });
  assert.deepEqual(peopleRows(null, null), { people: [], earlier: [] });
  assert.deepEqual(peopleRows([null, {}], [null, {}]), { people: [], earlier: [] });
});

t('the line under a name, and the badge', () => {
  assert.equal(seenText(F('a', 1, true)), 'Online now');
  assert.equal(seenText({ id: 'a', lastSeenDays: 0 }), 'Active today');
  assert.equal(seenText({ id: 'a', lastSeenDays: 1 }), 'Active yesterday');
  assert.equal(seenText({ id: 'a', lastSeenDays: 5 }), 'Active 5 days ago');
  assert.equal(seenText({ id: 'a' }), 'No messages yet', 'presence is friends-only and can be unknown');
  assert.equal(seenText(null), '');
  assert.equal(peopleWaiting(1, 3), 4);
  assert.equal(peopleWaiting(undefined, null), 0);
  assert.equal(peopleWaiting(-2, 3), 3);
});

console.log(`people: ${n} tests passed`);
