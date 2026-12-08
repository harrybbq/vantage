/**
 * Two small facts about signing in, kept on the phone:
 *
 *   the way in last time  ("google" | "apple" | "email"), so the sign-in
 *                         screen can offer that one button first
 *   an attempt in flight  so the app can tell "someone just signed in"
 *                         from "someone who was signed in opened the app"
 *
 * Why an attempt and not the session: a Google or Apple sign-in on the
 * web leaves the page and comes back as a fresh page load, which looks
 * exactly like a returning user. And the session itself does not say
 * which way was used this time (its `provider` is the first one the
 * account ever had). So the button that was tapped is written down
 * before leaving, and promoted to "last time" only when a session
 * actually arrives. A sign-in that is abandoned promotes nothing.
 *
 * Only the name of the method is stored. No email, no id.
 *
 * Pure: storage and the clock are passed in.
 */
export const LAST_KEY = 'vb_last_signin';
export const TRY_KEY = 'vb_signin_try';
export const METHODS = ['google', 'apple', 'email'];
/** An attempt older than this is not the sign-in that just happened. */
export const TRY_TTL_MS = 15 * 60_000;

const ok = m => METHODS.includes(m);
const safe = (fn, fallback = null) => { try { return fn(); } catch { return fallback; } };

/** The method used last time on this device, or null. */
export function readLast(storage) {
  const m = safe(() => storage && storage.getItem(LAST_KEY));
  return ok(m) ? m : null;
}

export function clearLast(storage) {
  safe(() => storage && storage.removeItem(LAST_KEY));
}

/** Write down the button that was tapped, just before the sign-in call. */
export function noteAttempt(method, storage, now = Date.now()) {
  if (!ok(method)) return;
  safe(() => storage && storage.setItem(TRY_KEY, JSON.stringify({ m: method, at: now })));
}

/** The sign-in call failed: there is nothing to promote. */
export function clearAttempt(storage) {
  safe(() => storage && storage.removeItem(TRY_KEY));
}

/**
 * A session has arrived. If an attempt was in flight, it becomes "last
 * time" and this was a fresh sign-in. Reads the attempt once and removes
 * it, so the several auth events that follow one sign-in agree on the
 * answer: the first says fresh, the rest say not.
 *
 * → { fresh: boolean, method: string|null }
 */
export function sessionArrived(storage, now = Date.now()) {
  const raw = safe(() => storage && storage.getItem(TRY_KEY));
  if (!raw) return { fresh: false, method: null };
  clearAttempt(storage);
  const v = safe(() => JSON.parse(raw));
  if (!v || !ok(v.m) || typeof v.at !== 'number' || !Number.isFinite(v.at)) return { fresh: false, method: null };
  const age = now - v.at;
  if (age < 0 || age > TRY_TTL_MS) return { fresh: false, method: null };
  safe(() => storage.setItem(LAST_KEY, v.m));
  return { fresh: true, method: v.m };
}

/**
 * Should the sign-in moment (the logo building itself) play?
 * Only for a fresh sign-in, on a phone, with motion allowed.
 */
export const shouldPlayMoment = ({ fresh, phone, reducedMotion }) => !!fresh && !!phone && !reducedMotion;

/** What the "last time" line and its button say. */
export const METHOD_LABEL = { google: 'Google', apple: 'Apple', email: 'email' };
