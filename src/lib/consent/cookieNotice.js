/**
 * The web cookie notice's answer, shared by the notice and the two
 * things that wait for it (legal audit, 2026-12-14): the 1-in-5
 * page-speed beacon (lib/telemetry/webVitals.js) and the install
 * prompt's visit counter (components/InstallPrompt.jsx). Neither is
 * strictly necessary, so neither starts until "Got it".
 *
 * The key and its value are the notice's own, unchanged, so a browser
 * that already said "Got it" is not asked again.
 */
export const COOKIE_KEY = 'vb4_cookie_consent';
const EVENT = 'vantage:cookie-ok';

export function noticeAccepted() {
  try { return typeof localStorage !== 'undefined' && localStorage.getItem(COOKIE_KEY) === 'accepted'; } catch { return false; }
}

export function acceptNotice() {
  try { localStorage.setItem(COOKIE_KEY, 'accepted'); } catch { /* private mode: the notice still closes */ }
  try { window.dispatchEvent(new Event(EVENT)); } catch { /* old browsers */ }
}

/** Run `fn` now if the notice was accepted, else once it is. Returns an unsubscribe. */
export function whenNoticeAccepted(fn) {
  if (noticeAccepted()) { fn(); return () => {}; }
  if (typeof window === 'undefined') return () => {};
  const h = () => fn();
  window.addEventListener(EVENT, h, { once: true });
  return () => window.removeEventListener(EVENT, h);
}
