/**
 * "Take me there and open it": search knows where a thing lives, but the
 * page that can open it may not be on screen yet.
 *
 *   openSoon('friend', id)          say what to open, then navigate
 *   useOpenSoon('friend', ready, fn)   on that page: fn(id) once, when it is
 *                                   ready, whether it was already there or
 *                                   has only just arrived
 *
 * Kinds: 'friend' (their card), 'habit' (its lane), 'rating' (your card on
 * the Hub). One thing at a time, forgotten after a few seconds if nothing
 * takes it, so a page opened later by hand doesn't spring something open.
 */
import { useEffect, useRef } from 'react';

const EVENT = 'vantage:open-soon', FOR_MS = 8000;
let want = null;   // { kind, id, at }

export function openSoon(kind, id = null) {
  want = { kind, id, at: Date.now() };
  try { window.dispatchEvent(new Event(EVENT)); } catch { /* tests, old browsers */ }
}

export function useOpenSoon(kind, ready, fn) {
  const run = useRef(fn);
  run.current = fn;
  useEffect(() => {
    if (!ready) return undefined;
    const take = () => {
      if (!want || want.kind !== kind) return;
      const { id, at } = want;
      want = null;
      if (Date.now() - at < FOR_MS) run.current(id);
    };
    take();
    window.addEventListener(EVENT, take);
    return () => window.removeEventListener(EVENT, take);
  }, [kind, ready]);
}
