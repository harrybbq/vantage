/**
 * Trying a look until midnight (tryLook.js): when it ends, and that it is
 * only ever a note on the device. The clock and the storage are stand-ins.
 * Run: npm run check:console
 */
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
let now = new Date(2027, 2, 18, 18, 20).getTime();
Date.now = () => now;
store.set('vb_try_look', JSON.stringify({ id: 'teal', until: now - 1 }));
const { tryLook, triedNow, midnightAfter, TRY_LOOK_KEY } = await import('./tryLook.js');

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };

t('yesterday’s look is gone in the morning, and its note with it', () => {
  assert.equal(triedNow(), null);
  assert.equal(store.size, 0);
});
t('midnight is the next local one, on the day the clocks change too', () => {
  for (const [y, m, d, h] of [[2027, 2, 18, 18], [2027, 2, 28, 0], [2027, 9, 31, 1], [2027, 11, 31, 23]]) {
    const end = new Date(midnightAfter(new Date(y, m, d, h, 30).getTime()));
    assert.deepEqual([end.getHours(), end.getMinutes(), end.getDate()], [0, 0, new Date(y, m, d + 1).getDate()]);
  }
});
t('a look is worn until then, as often as you like, and comes off by itself', () => {
  tryLook('crimson');
  assert.deepEqual(triedNow(), { id: 'crimson', until: midnightAfter(now) });
  tryLook('indigo');
  assert.equal(triedNow().id, 'indigo');
  assert.deepEqual([...store.keys()], [TRY_LOOK_KEY], 'one note, nothing else');
  now = midnightAfter(now) - 1;
  assert.equal(triedNow().id, 'indigo');
  now += 1;
  assert.equal(triedNow(), null);
  assert.equal(store.size, 0);
});
t('going back takes the note away', () => {
  tryLook('crimson');
  tryLook(null);
  assert.equal(triedNow(), null);
  assert.equal(store.size, 0);
});

console.log(`try a look: ${n} tests passed`);
