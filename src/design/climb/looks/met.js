/**
 * Whether this device has already told the person that their accent is a
 * whole look now (LookBar.jsx). One small note in localStorage: answering,
 * or choosing any look in Appearance, is enough. It goes at sign-out with
 * the rest (lib/state/clearLocal.js).
 */
import { useSyncExternalStore } from 'react';

export const LOOKS_MET_KEY = 'vb_looks_met';
const subs = new Set();
let met;   // undefined until read
const read = () => {
  if (met === undefined) { try { met = localStorage.getItem(LOOKS_MET_KEY) === '1'; } catch { met = true; } }
  return met;
};
export function metLooks() {
  met = true;
  try { localStorage.setItem(LOOKS_MET_KEY, '1'); } catch { /* private window: it is not asked there */ }
  subs.forEach(f => f());
}
/** Sign-out: storage has been cleared, so the next person here has not been told. */
export function forgetLooksMet() { met = undefined; subs.forEach(f => f()); }
const subscribe = f => { subs.add(f); return () => subs.delete(f); };
export const useLooksMet = () => useSyncExternalStore(subscribe, read, () => true);
