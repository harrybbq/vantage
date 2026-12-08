/**
 * Last week's league result: which row is shown, once, and in what words.
 * Run: npm run check:notices
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  DIVISION_NAMES, divisionName, mondayOf, shouldCheck, readSeen, markSeen, pickResult, resultCopy, LEAGUE_SEEN_KEY,
} from './lastWeek.js';

const require = createRequire(import.meta.url);
let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };
const store = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

t('the division names are the server\'s, in the server\'s order', () => {
  const { DIVISIONS } = require('../../../netlify/lib/leagues.js');
  assert.ok(Array.isArray(DIVISIONS) && DIVISIONS.length === 10, 'netlify/lib/leagues.js exports DIVISIONS');
  assert.deepEqual(DIVISIONS.map(d => d.name), [...DIVISION_NAMES]);
  assert.deepEqual(DIVISIONS.map(d => d.num), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(divisionName(10), 'Iron');
  assert.equal(divisionName(9), 'Bronze');
  assert.equal(divisionName(0), '');
  assert.equal(divisionName(11), '');
});

t('one look a week per device', () => {
  const tue = new Date(2026, 11, 8, 9);          // Tuesday 8 Dec 2026
  assert.equal(mondayOf(tue), '2026-12-07');
  assert.equal(mondayOf(new Date(2026, 11, 7, 0, 1)), '2026-12-07', 'a Monday is its own week');
  assert.equal(mondayOf(new Date(2026, 11, 13, 23, 59)), '2026-12-07', 'Sunday belongs to the week before it ends');
  assert.equal(mondayOf(new Date(2027, 0, 1, 12)), '2026-12-28', 'across a year');
  const s = store();
  assert.equal(readSeen(s), null);
  assert.equal(shouldCheck(readSeen(s), tue), true);
  markSeen(s, mondayOf(tue));
  assert.equal(s.getItem(LEAGUE_SEEN_KEY), '2026-12-07');
  assert.equal(shouldCheck(readSeen(s), tue), false, 'looked already this week');
  assert.equal(shouldCheck(readSeen(s), new Date(2026, 11, 14, 8)), true, 'next Monday it looks again');
  s.setItem(LEAGUE_SEEN_KEY, 'rubbish');
  assert.equal(readSeen(s), null);
  const broken = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } };
  assert.equal(readSeen(broken), null);
  assert.doesNotThrow(() => markSeen(broken, '2026-12-07'));
});

const now = new Date('2026-12-08T09:00:00Z');
const row = (o = {}) => ({ week_start: '2026-11-30', division: 10, position: 2, score: 31, outcome: 'promoted', settled_at: '2026-12-07T00:05:00Z', ...o });

t('the newest row is shown if it is fresh and yours', () => {
  assert.deepEqual(pickResult(row(), { joinedAt: '2026-11-20T10:00:00Z', now }), { week: '2026-11-30', division: 10, position: 2, outcome: 'promoted', score: 31 });
  assert.equal(pickResult(null, { now }), null, 'no group, or a group that has not been through a Monday');
  assert.equal(pickResult(row({ settled_at: '2026-11-30T00:05:00Z' }), { now }), null, 'older than a week: nobody needs last fortnight\'s news');
  assert.equal(pickResult(row(), { joinedAt: '2026-12-07T18:00:00Z', now }), null, 'joined after it was settled: not your result');
  assert.equal(pickResult(row({ outcome: 'won' }), { now }), null);
  assert.equal(pickResult(row({ division: 14 }), { now }), null);
  assert.equal(pickResult(row({ position: 0 }), { now }), null);
  assert.equal(pickResult(row({ settled_at: 'soon' }), { now }), null);
  assert.ok(pickResult(row(), { joinedAt: null, now }), 'an unknown join date does not hide a result');
});

t('the words: up, down and held', () => {
  const up = resultCopy(pickResult(row(), { now }), { groupName: 'Compound Interest', groups: 12 });
  assert.equal(up.eyebrow, 'Last week · Iron division');
  assert.equal(up.title, 'Promoted to Bronze');
  assert.equal(up.line, 'Compound Interest finished 2nd of 12 groups. The top places go up.');
  assert.equal(up.tone, 'up');
  assert.equal(up.climbed, '+31 OVR');
  const down = resultCopy(pickResult(row({ division: 9, position: 11, outcome: 'relegated', score: 0 }), { now }), { groups: 12 });
  assert.equal(down.title, 'Down to Iron');
  assert.equal(down.line, 'Your group finished 11th of 12 groups. The bottom places go down.');
  assert.equal(down.climbed, '0 OVR');
  assert.equal(down.tone, 'down');
  const held = resultCopy(pickResult(row({ position: 3, outcome: 'held' }), { now }), { groupName: 'Slow Carbs' });
  assert.equal(held.title, 'Staying in Iron');
  assert.equal(held.line, 'Slow Carbs finished 3rd. The places in between hold.', 'without a count it does not invent one');
  assert.equal(resultCopy(pickResult(row({ position: 21, outcome: 'held' }), { now }), { groups: 30 }).line, 'Your group finished 21st of 30 groups. The places in between hold.');
  assert.equal(resultCopy(pickResult(row({ position: 12, outcome: 'held' }), { now }), { groups: 30 }).line.includes('12th'), true);
});

console.log(`league result: ${n} tests passed`);
