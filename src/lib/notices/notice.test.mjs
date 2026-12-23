/**
 * Notices: the pill's strings become notices, and they wait in a line.
 * Run: npm run check:notices
 */
import assert from 'node:assert/strict';
import { toNotice, push, shift, label, emptyQueue, QUEUE_MAX, NOTICE_MS, NOTICE_MS_PROBLEM } from './notice.js';
import { wasSaid, markSaid, GOAL_SAID_KEY } from '../diet/goalSaid.js';
import { recentItems, groupByDay, dayLabel, timeOf } from './recent.js';

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };
const store = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

t('a coin pill becomes "+N coins" with what it was for underneath', () => {
  assert.deepEqual(toNotice('+25 ⬡ — Gym weekly goal!', 'earn'), { kind: 'coin', title: '+25 coins', sub: 'Gym weekly goal', ms: NOTICE_MS, action: null });
  assert.equal(toNotice("+120 ⬡ from your group's week", 'earn').sub, "From your group's week");
  const plain = toNotice('+50 ⬡ earned!', 'earn');
  assert.equal(plain.title, '+50 coins');
  assert.equal(plain.sub, '', '"earned" says nothing the title has not');
  assert.equal(toNotice('+1 ⬡ earned!', 'earn').title, '+1 coin');
});

t('a slip logged from the hub: "Logged", and the number that was not lost', () => {
  const undo = { label: 'Undo', onClick() {} };
  assert.deepEqual(toNotice('Logged. 26 of your last 30 days were clean.', 'spend', { duration: 9000, action: undo }),
    { kind: 'note', title: 'Logged', sub: '26 of your last 30 days were clean', ms: 9000, action: undo });
});

t('a streak is a best, named for its tracker', () => {
  const s = toNotice('🔥 7 day streak on Read 20 min!', 'earn');
  assert.equal(s.kind, 'best');
  assert.equal(s.title, '7 days in a row');
  assert.equal(s.sub, 'Read 20 min');
  const long = toNotice('🔥 30 day streak — incredible consistency!', 'earn', { duration: 4000 });
  assert.equal(long.title, '30 days in a row');
  assert.equal(long.sub, '');
  assert.equal(long.ms, 4000, 'a caller\'s own duration is kept');
});

t('a problem is a problem and stays longer; anything else keeps its words', () => {
  const bad = toNotice('Need 40 more coins', 'error');
  assert.equal(bad.kind, 'bad');
  assert.equal(bad.title, 'Need 40 more coins');
  assert.equal(bad.ms, NOTICE_MS_PROBLEM);
  assert.equal(toNotice('Protein goal hit!', 'spend').kind, 'ok');
  assert.equal(toNotice('Protein goal hit!', 'spend').title, 'Protein goal hit');
  const note = toNotice('Invite link copied. Paste it to a friend.', 'spend');
  assert.equal(note.kind, 'note');
  assert.equal(note.title, 'Invite link copied. Paste it to a friend');
  assert.equal(toNotice('✦ Your coach has a note for you', 'spend').title, 'Your coach has a note for you', 'the pill\'s leading glyph is dropped');
  const act = { label: 'See all', onClick() {} };
  assert.equal(toNotice('Created 3 stepping-stone milestones', 'earn', { action: act }).action, act);
});

t('getting a reward reads as yours, with what it cost underneath', () => {
  const one = toNotice('-400 ⬡ spent on Cinema night!', 'error');
  assert.equal(one.kind, 'ok');
  assert.equal(one.title, 'Cinema night is yours');
  assert.equal(one.sub, '400 coins spent');
  assert.equal(toNotice('-1500 ⬡ spent on Massage!').sub, '1,500 coins spent');
  const many = toNotice('-1,200 ⬡ spent on 3 items');
  assert.equal(many.title, '3 things are yours');
  assert.equal(many.sub, '1,200 coins spent');
  // a part-bought batch keeps its words
  assert.equal(toNotice('-900 ⬡ spent on 2 items · 1 skipped, not enough ⬡').kind, 'note');
});

t('three at once are all shown, in order, and counted', () => {
  let q = emptyQueue();
  const a = toNotice('+25 ⬡ — Gym weekly goal!', 'earn'), b = toNotice('🔥 7 day streak on Gym!', 'earn'), c = toNotice('Protein goal hit!', 'spend');
  q = push(push(push(q, a), b), c);
  assert.equal(q.items.length, 3);
  assert.equal(q.items[0], a, 'the first is still the one showing: nothing replaces it');
  assert.equal(label(q), '1 of 3');
  q = shift(q); assert.equal(q.items[0], b); assert.equal(label(q), '2 of 3');
  q = shift(q); assert.equal(label(q), '3 of 3');
  q = shift(q); assert.deepEqual(q, emptyQueue());
  assert.equal(label(q), '');
  assert.equal(shift(q), q, 'shifting an empty line is nothing');
});

t('one alone has no count; a repeat of one still waiting is dropped; a storm is capped', () => {
  let q = push(emptyQueue(), toNotice('+25 ⬡ earned!', 'earn'));
  assert.equal(label(q), '');
  assert.equal(push(q, toNotice('+25 ⬡ earned!', 'earn')), q, 'the same notice twice is one notice');
  assert.equal(push(q, null), q);
  assert.equal(push(q, { kind: 'note', title: '', sub: '' }), q);
  for (let i = 0; i < 20; i++) q = push(q, toNotice(`+${i + 30} ⬡ earned!`, 'earn'));
  assert.equal(q.items.length, QUEUE_MAX);
  // a later burst starts its own count
  let r = shift(push(emptyQueue(), toNotice('A', 'spend')));
  r = push(push(r, toNotice('B', 'spend')), toNotice('C', 'spend'));
  assert.equal(label(r), '1 of 2');
});

t('a food goal is announced once a day, however often the page is opened', () => {
  const s = store();
  assert.equal(wasSaid(s, '2026-12-08', 'prot'), false);
  markSaid(s, '2026-12-08', 'prot');
  assert.equal(wasSaid(s, '2026-12-08', 'prot'), true);
  assert.equal(wasSaid(s, '2026-12-08', 'cal'), false, 'each goal has its own turn');
  markSaid(s, '2026-12-08', 'cal');
  assert.equal(wasSaid(s, '2026-12-08', 'cal'), true);
  assert.equal(wasSaid(s, '2026-12-08', 'prot'), true, 'marking one keeps the other');
  assert.equal(wasSaid(s, '2026-12-09', 'prot'), false, 'a new day starts clean');
  markSaid(s, '2026-12-09', 'cal');
  assert.deepEqual(JSON.parse(s.getItem(GOAL_SAID_KEY)), { d: '2026-12-09', k: ['cal'] }, 'only one day is ever kept');
  // storage that throws, or is not there, never breaks the page: it just says "not yet"
  const broken = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } };
  assert.equal(wasSaid(broken, '2026-12-08', 'cal'), false);
  assert.doesNotThrow(() => markSaid(broken, '2026-12-08', 'cal'));
  assert.equal(wasSaid(null, '2026-12-08', 'cal'), false);
  s.setItem(GOAL_SAID_KEY, 'not json');
  assert.equal(wasSaid(s, '2026-12-09', 'cal'), false);
});

t('Recent is read from what the state already keeps, newest first, by day', () => {
  const now = new Date(2026, 11, 8, 20, 0).getTime(), at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime();
  const S = {
    coins: 3418,
    coinHistory: [
      { type: 'earn', label: 'Gym Session', amount: 25, ts: at(8, 8, 40) },
      { type: 'spend', label: 'Cinema night', amount: -400, ts: at(3, 19) },
      { type: 'earn', label: '2nd contributor · Compound Interest', amount: 120, ts: at(7, 9, 5) },
      { type: 'refund', label: 'Run 5K', amount: -50, ts: at(7, 9, 30) },
      { type: 'earn', label: 'broken', amount: 'x', ts: at(8, 9) },
      { type: 'earn', label: 'no time', amount: 5 },
    ],
    visions: {
      'tracker-perfect-week': { unlockedAt: new Date(at(8, 9, 12)).toISOString() },
      'streak-7': { unlockedAt: new Date(at(5, 7)).toISOString(), silent: true },
      'not-a-real-honour': { unlockedAt: new Date(at(8, 10)).toISOString() },
      'log-7': { unlockedAt: 'never' },
    },
  };
  const items = recentItems(S);
  assert.deepEqual(items.map(i => i.title), ['Perfect Week', 'Gym Session', 'Run 5K', '2nd contributor · Compound Interest', 'Week One', 'Cinema night']);
  assert.deepEqual(items[0], { kind: 'honour', title: 'Perfect Week', sub: 'Hit every weekly tracker target in a single week.', amount: 0, ts: at(8, 9, 12) });
  assert.deepEqual(items.map(i => i.sub).filter((_, k) => [1, 2, 5].includes(k)), ['Earned', 'Refunded', 'Spent']);
  const groups = groupByDay(items, now);
  assert.deepEqual(groups.map(g => [g.label, g.items.length]), [['Today', 2], ['Yesterday', 2], ['Sat 5 Dec', 1], ['Thu 3 Dec', 1]]);
  assert.equal(timeOf(at(8, 8, 40)), '08:40');
  assert.equal(dayLabel(new Date(2025, 11, 30, 12).getTime(), now), 'Tue 30 Dec 2025', 'another year says so');
  assert.equal(recentItems(S, { limit: 2 }).length, 2);
  assert.deepEqual(recentItems({}), []);
  assert.deepEqual(recentItems(null), []);
  assert.deepEqual(recentItems({ coinHistory: 'no', visions: 7 }), []);
  assert.deepEqual(groupByDay([]), []);
});

console.log(`notices: ${n} tests passed`);
