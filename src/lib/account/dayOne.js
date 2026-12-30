/**
 * An account's first seven days, counted from the day it was made.
 *
 * Two things read this: the Hub's first week (lib/onboarding/firstWeek.js)
 * and the week the rating keeps its number to itself
 * (lib/ratings/quietWeek.js), so they always start and end together.
 *
 * Where the day comes from, best first:
 *   S.onboarding.day1        written once by the climb's first evening
 *                            (onboarding.js setPicks), so a week does not
 *                            move when its owner crosses a time zone
 *   createdAt                the session's user.created_at
 *   S.ratingInputs.createdAt the same time, as the server last sent it
 * None of the three → null: not a first week, and nothing is hidden.
 *
 * Pure: no React, no clock (`today` is passed in). dayOne.test.mjs.
 */
export const FIRST_DAYS = 7;

const pad = n => String(n).padStart(2, '0');
/** The device's calendar date for a moment. */
export const localDay = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

/** Noon of a day, so a clock change can never move it to its neighbour. */
export function noonOf(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof key === 'string' ? key : '');
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], 12);
  return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null;   // no 31 February
}
export function addDays(key, n) {
  const d = noonOf(key);
  d.setDate(d.getDate() + n);
  return localDay(d.getTime());
}
export const daysBetween = (from, to) => Math.round((noonOf(to) - noonOf(from)) / 86_400_000);

/** The day the account was made ('YYYY-MM-DD', this device's calendar), or null when nothing says. */
export function dayOne(S, createdAt = null) {
  const kept = S && S.onboarding && S.onboarding.day1;
  if (noonOf(kept)) return kept;
  const made = createdAt || (S && S.ratingInputs && S.ratingInputs.createdAt);
  const t = typeof made === 'number' ? made : Date.parse(made || '');
  return Number.isFinite(t) ? localDay(t) : null;
}

/**
 * How many days into its first seven the account is: 0 on day one, 6 on
 * day seven, null once they are over (or when nobody knows). A day that
 * reads as tomorrow is a time zone, not the future, and counts as day one.
 */
export function firstDayNumber(S, createdAt, today) {
  const start = dayOne(S, createdAt);
  if (!start || !noonOf(today)) return null;
  const n = daysBetween(start, today);
  return n >= -1 && n < FIRST_DAYS ? Math.max(0, n) : null;
}
