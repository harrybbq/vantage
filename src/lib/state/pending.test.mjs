/** The unsaved edit that outlives the page: node src/lib/state/pending.test.mjs */
import assert from 'node:assert/strict';
import { writePending, readPending, clearPending, PENDING_PREFIX, PENDING_LITE_PREFIX } from './pending.js';
import { mergeState } from './merge.js';

let n = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const ok = (v, m) => { assert.ok(v, m); n++; };

/** A localStorage with room for `max` characters, that throws when it is full, as the real one does. */
function shelf(max = 5000) {
  const m = new Map();
  const used = () => [...m].reduce((s, [k, v]) => s + k.length + v.length, 0);
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem(k, v) { const was = m.get(k); m.delete(k); if (used() + k.length + v.length > max) { if (was !== undefined) m.set(k, was); throw new Error('QuotaExceededError'); } m.set(k, String(v)); },
    removeItem: k => { m.delete(k); },
    keys: () => [...m.keys()],
  };
}
const U = 'u1', cache = 'vb4_visuals:u1';
const pic = c => c.repeat(1500);
const state = { profile: { name: 'x' }, coins: 7, backgrounds: { hub: pic('a'), 'track:diet': pic('b') } };

{ // it fits: whole, as always
  const s = shelf();
  eq(writePending(s, U, { state, baseUpdatedAt: 'v1', ts: 10 }), 'full');
  eq(readPending(s, U), { ts: 10, baseUpdatedAt: 'v1', state });
  clearPending(s, U);
  eq(readPending(s, U), null); eq(s.keys(), []);
}
{ // full because of the pictures cache: that goes first
  const s = shelf(5000); s.setItem(cache, pic('c')); s.setItem('other', pic('d'));
  eq(writePending(s, U, { state, ts: 10 }, () => s.removeItem(cache)), 'full');
  ok(!s.keys().includes(cache), 'the cache was given up');
  ok(s.keys().includes('other'), 'and nothing else was');
}
{ // still no room: the edit is kept without its pictures, where an older version of the app won't read it
  const s = shelf(2500);
  eq(writePending(s, U, { state, baseUpdatedAt: 'v1', ts: 10 }, () => {}), 'lite');
  eq(s.keys(), [PENDING_LITE_PREFIX + U]);
  ok(!JSON.parse(s.getItem(PENDING_LITE_PREFIX + U)).state.backgrounds, 'no pictures in it');
  const cloud = { profile: { name: 'x' }, coins: 5, backgrounds: { hub: 'old', shop: 'theirs' } };
  const p = readPending(s, U, cloud);
  eq(p.state.backgrounds, cloud.backgrounds, 'on the way back in the pictures are the cloud’s');
  eq(mergeState(cloud, p.state, cloud).state, { profile: { name: 'x' }, coins: 7, backgrounds: cloud.backgrounds }, 'so the merge keeps the edit and every picture');
  eq(mergeState({}, p.state, cloud, { tieBreak: 'remote' }).state.backgrounds, cloud.backgrounds, 'with no common ancestor too');
  clearPending(s, U); eq(s.keys(), [], 'both kinds are cleared');
}
{ // an older whole one is replaced by a newer light one, and the newer of two is the one read
  const s = shelf(3000);
  const small = { profile: {}, coins: 1, backgrounds: { hub: 'a' } };
  writePending(s, U, { state: small, ts: 1 });
  eq(writePending(s, U, { state: { ...state, coins: 9 }, ts: 2 }), 'lite');
  eq(s.keys(), [PENDING_LITE_PREFIX + U], 'the older look at the same edits is gone');
  eq(readPending(s, U, null).state.coins, 9);
  s.setItem(PENDING_PREFIX + U, JSON.stringify({ ts: 3, state: { profile: {}, coins: 11 } }));
  eq(readPending(s, U, null).state.coins, 11, 'newest wins');
  eq(writePending(s, U, { state: small, ts: 4 }), 'full'); eq(s.keys(), [PENDING_PREFIX + U], 'a whole one that fits clears the light one');
}
{ // nothing fits: it says so, keeps what is there, and never throws
  const s = shelf(120);
  s.setItem(PENDING_PREFIX + U, '{"ts":1,"state":{"profile":{}}}');
  eq(writePending(s, U, { state: { profile: {}, note: pic('n'), backgrounds: { hub: pic('a') } }, ts: 2 }, () => { throw new Error('no'); }), false);
  eq(readPending(s, U).ts, 1, 'the older one is still there');
}
{ // junk and nothing
  const s = shelf();
  s.setItem(PENDING_PREFIX + U, '{bad'); eq(readPending(s, U), null);
  s.setItem(PENDING_PREFIX + U, JSON.stringify({ ts: 1, state: { coins: 3 } })); eq(readPending(s, U), null, 'a partial state is never replayed');
  eq(writePending(null, U, { state, ts: 1 }), false); eq(readPending(null, U), null); clearPending(null, U); eq(writePending(s, U, { state: null, ts: 1 }), false);
}
console.log(`pending: ${n} checks passed`);
