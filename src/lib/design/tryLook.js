/**
 * Trying a look on: in the climb, the whole app wears any look until
 * midnight, free and as often as you like (owner, 2026-12-30).
 *
 * Nothing goes into S. It is one small note on this device, so a reload
 * keeps it, another phone never sees it, and at midnight it is over.
 */
import { useSyncExternalStore } from 'react';

export const TRY_LOOK_KEY = 'vb_try_look';
const subs = new Set();
let cur;            // undefined until read; then { id, until } or null
let timer = null;

/** The next local midnight after `now`. */
export const midnightAfter = (now = Date.now()) => { const d = new Date(now); d.setHours(24, 0, 0, 0); return d.getTime(); };

const tell = () => subs.forEach(f => f());
function arm() {
  if (timer) { clearTimeout(timer); timer = null; }
  if (cur && subs.size) timer = setTimeout(() => { read(); tell(); }, Math.min(2 ** 31 - 1, Math.max(0, cur.until - Date.now()) + 50));
}
function read() {
  if (cur === undefined) {
    try {
      const v = JSON.parse(localStorage.getItem(TRY_LOOK_KEY) || 'null');
      cur = v && typeof v.id === 'string' && Number.isFinite(v.until) ? { id: v.id, until: v.until } : null;
    } catch { cur = null; }
  }
  if (cur && !(cur.until > Date.now())) {
    cur = null;
    try { localStorage.removeItem(TRY_LOOK_KEY); } catch { /* private window */ }
  }
  return cur;
}

/** Wear `id` until midnight; null takes it off. */
export function tryLook(id) {
  cur = id ? { id, until: midnightAfter() } : null;
  try { if (cur) localStorage.setItem(TRY_LOOK_KEY, JSON.stringify(cur)); else localStorage.removeItem(TRY_LOOK_KEY); } catch { /* private window */ }
  arm();
  tell();
}

/** Sign-out: storage has been cleared, so forget what was read from it. The next person here is not wearing it. */
export function forgetTriedLook() {
  cur = undefined;
  arm();
  tell();
}

const subscribe = f => { subs.add(f); arm(); return () => { subs.delete(f); arm(); }; };

/** What is being tried right now, for code outside React and for the test. */
export const triedNow = () => read();
/** { id, until } while a look is being tried, else null. */
export const useTryLook = () => useSyncExternalStore(subscribe, read, () => null);
