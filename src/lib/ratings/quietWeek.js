/**
 * The first seven days, the climb shows that your rating has started but
 * not its number (owner, 2026-12-30). A new account reads 1 in everything,
 * and "1" on the first evening says "you are nothing" rather than "you
 * have begun".
 *
 *   ratingIsQuiet({ S, createdAt, today })
 *     S          the state
 *     createdAt  the session's user.created_at, when the caller has it
 *     today      'YYYY-MM-DD', the device's day (utils/helpers getTodayStr)
 *
 * A VIEW, for your own rating in the climb and nowhere else. The rating is
 * worked out, saved and sent as it always was, friends' and leagues'
 * numbers are not touched, and what a friend sees of yours is not changed.
 * An account whose age nobody knows is not quiet.
 *
 * Pure. quietWeek.test.mjs.
 */
import { firstDayNumber } from '../account/dayOne.js';

export function ratingIsQuiet({ S = null, createdAt = null, today } = {}) {
  return firstDayNumber(S, createdAt, today) != null;
}
