// node src/lib/auth/signInMoment.test.mjs
import assert from 'node:assert/strict';
import {
  LAST_KEY, TRY_KEY, TRY_TTL_MS, readLast, clearLast, noteAttempt, clearAttempt, sessionArrived, shouldPlayMoment,
} from './signInMoment.js';

let n = 0;
const test = (name, fn) => { fn(); n++; };
const mem = (init = {}) => { const m = new Map(Object.entries(init)); return {
  getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), _m: m }; };
const T = 1_800_000_000_000;

test('nothing stored: no last method, and a session is not a fresh sign-in', () => {
  const s = mem();
  assert.equal(readLast(s), null);
  assert.deepEqual(sessionArrived(s, T), { fresh: false, method: null });
  assert.equal(readLast(s), null);
});

test('an attempt becomes "last time" only when a session arrives', () => {
  const s = mem();
  noteAttempt('google', s, T);
  assert.equal(readLast(s), null, 'tapping the button alone records nothing');
  assert.deepEqual(sessionArrived(s, T + 4000), { fresh: true, method: 'google' });
  assert.equal(readLast(s), 'google');
});

test('one sign-in is fresh once: the auth events that follow say not', () => {
  const s = mem();
  noteAttempt('email', s, T);
  assert.equal(sessionArrived(s, T + 1).fresh, true);
  assert.equal(sessionArrived(s, T + 2).fresh, false);
  assert.equal(sessionArrived(s, T + 3).fresh, false);
  assert.equal(readLast(s), 'email');
});

test('an abandoned attempt promotes nothing and keeps the earlier answer', () => {
  const s = mem({ [LAST_KEY]: 'apple' });
  noteAttempt('google', s, T);
  clearAttempt(s);
  assert.deepEqual(sessionArrived(s, T + 10), { fresh: false, method: null });
  assert.equal(readLast(s), 'apple');
});

test('an old attempt is not the sign-in that just happened', () => {
  const s = mem({ [LAST_KEY]: 'apple' });
  noteAttempt('google', s, T);
  assert.equal(sessionArrived(s, T + TRY_TTL_MS + 1).fresh, false);
  assert.equal(readLast(s), 'apple');
  assert.equal(s.getItem(TRY_KEY), null, 'and it is cleared, not left to fire later');
  const f = mem();
  noteAttempt('google', f, T);
  assert.equal(sessionArrived(f, T - 5000).fresh, false, 'nor one from the future');
});

test('only the three methods are ever stored or believed', () => {
  const s = mem();
  noteAttempt('facebook', s, T);
  assert.equal(s.getItem(TRY_KEY), null);
  for (const junk of ['{', 'null', '{"m":"google"}', '{"m":"x","at":1}', '{"m":"google","at":"soon"}']) {
    const j = mem({ [TRY_KEY]: junk });
    assert.equal(sessionArrived(j, T).fresh, false, junk);
    assert.equal(readLast(j), null, junk);
  }
  assert.equal(readLast(mem({ [LAST_KEY]: 'someone@example.com' })), null, 'a value that is not a method reads as none');
});

test('storage that throws (private mode) never throws out', () => {
  const bad = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); }, removeItem() { throw new Error('no'); } };
  noteAttempt('google', bad, T); clearAttempt(bad); clearLast(bad);
  assert.equal(readLast(bad), null);
  assert.deepEqual(sessionArrived(bad, T), { fresh: false, method: null });
  assert.equal(readLast(null), null);
  assert.deepEqual(sessionArrived(undefined, T), { fresh: false, method: null });
});

test('clearLast forgets the method', () => {
  const s = mem({ [LAST_KEY]: 'google' });
  clearLast(s);
  assert.equal(readLast(s), null);
});

test('the moment plays for a fresh sign-in, on a phone, with motion allowed, and only then', () => {
  assert.equal(shouldPlayMoment({ fresh: true, phone: true, reducedMotion: false }), true);
  assert.equal(shouldPlayMoment({ fresh: false, phone: true, reducedMotion: false }), false);
  assert.equal(shouldPlayMoment({ fresh: true, phone: false, reducedMotion: false }), false);
  assert.equal(shouldPlayMoment({ fresh: true, phone: true, reducedMotion: true }), false);
});

console.log(`signInMoment: ${n} tests passed`);
