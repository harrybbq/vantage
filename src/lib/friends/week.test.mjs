// node src/lib/friends/week.test.mjs
import assert from 'node:assert/strict';
import { friendWeek, winNames } from './week.js';
const w = friendWeek([{ ymd: '2027-03-14', intensity: 3 }, { ymd: '2027-03-15', intensity: 2 }, { ymd: '2027-03-17', intensity: 9 }, { ymd: '2027-03-19', intensity: 3 }, null], '2027-03-18');
assert.deepEqual(w.days.map(d => d.level), [2, 0, 3, 0, 0, 0, 0], 'last Sunday and a day ahead are not this week so far');
assert.deepEqual(w.days.map(d => d.at), [2, 2, 5, 5, 5, 5, 5], 'nothing falls');
assert.deepEqual([w.so, w.active, w.known], [4, 2, true]);
assert.equal(friendWeek(null, '2027-03-18').known, false);
assert.deepEqual(winNames([{ name: 'Parkrun' }, null, {}]), ['Parkrun']);
console.log('friend week: 5 checks passed');
