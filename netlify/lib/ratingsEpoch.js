/**
 * Comparing a rating with an older one — shared by the weekly
 * leaderboard (get-leaderboard.js) and the group leagues (leagues.js).
 *
 * ── The formula epoch ────────────────────────────────────────────────
 * A climb is `today's OVR − an older OVR`, which only means anything if
 * both were computed the same way. When the formula changes, every
 * number moves at once, and comparing across that hands everyone a
 * one-off climb (or fall) they did not earn — in a week the leagues pay
 * coins on exactly that number. So snapshots from before the last
 * change are not read: the weekly board shows "—" until a week of
 * comparable ones exists, and a league week measures from the first
 * snapshot after the change. The rows stay in the table; nothing is
 * deleted.
 *
 *   2026-09-14  RATING_SCALE 6 → 8, server vision prices corrected
 *   2026-10-21  OVR from the weighted total instead of the mean, a new
 *               curve, even days across categories (derive.js toRating)
 *   2026-12-14  Finance left the rating; OVR from Brain, Fitness and
 *               Social (weights 1, 0.5, 0.35)
 *   2026-12-30  New rules: Track, Health and Social, a day at a time
 *               (src/lib/ratings/rules.js). >>> SET FORMULA_EPOCH_ISO TO
 *               THE DAY THIS DEPLOYS. <<< It is the day it was written
 *               until then, and ratingsEpoch.test.mjs fails if it is any
 *               earlier than RULES_WRITTEN.
 *
 * Set to the day the change DEPLOYS, not the day it was written.
 *
 * ── The step ─────────────────────────────────────────────────────────
 * The epoch is one date for everyone, and one date cannot be exact: a
 * snapshot taken at 03:00 on the day itself is still by the old rules,
 * and the new ones only begin for an account when it is next worked out,
 * or for everyone when the SQL file is run, if that is later. So since
 * 2026-12-30 each account also carries the size of its own step and the
 * moment it took it (profiles.rating_climb.step: { at, by }), and a climb
 * measured across that moment has it taken off (`climbSince`). That holds
 * whatever this date says; the date still keeps snapshots from before
 * the change off the boards.
 *
 * ── Prestige ─────────────────────────────────────────────────────────
 * A prestige takes OVR from 99 back to the floor. Since 2026-10-21 a
 * committed user does that every three months, so a week containing one
 * is common — and `now − then` scored it as no growth at all, losing
 * everything earned before it. A prestige since the older snapshot
 * counts as the climb to 99 plus the climb since. The 7-day prestige
 * cooldown (prestige-up.js) means at most one falls between snapshots
 * a week apart.
 */
const FORMULA_EPOCH_ISO = '2026-12-30T00:00:00.000Z';

/** The day the rules now in force were written. The epoch may not be earlier. */
const RULES_WRITTEN = '2026-12-30';

/** Did an account's own step to the current rules fall after `thenAt`? */
function steppedSince(step, thenAt) {
  const at = step && step.at ? Date.parse(step.at) : NaN;
  const t = thenAt ? Date.parse(thenAt) : NaN;
  return Number.isFinite(at) && Number.isFinite(t) && at > t;
}

/**
 * OVR growth from `then` (taken at `thenAt`) to `now`, across a prestige
 * if `prestigedAt` falls after `thenAt`, and without the part that was
 * only the rules changing (`step`, see above). Null when either side is
 * missing. Can be negative; callers that must not punish a fall clamp.
 */
function climbSince(now, then, prestigedAt, thenAt, step = null) {
  if (now == null || then == null) return null;
  const p = prestigedAt ? Date.parse(prestigedAt) : NaN;
  const t = thenAt ? Date.parse(thenAt) : NaN;
  const given = steppedSince(step, thenAt) ? Math.max(0, Number(step.by) || 0) : 0;
  if (Number.isFinite(p) && Number.isFinite(t) && p > t) return (99 - then) + (now - 1) - given;
  return now - then - given;
}

/** Was this stored rating computed with an older formula (or never)?
 *  profiles.ratings is only recomputed when its owner uses the app, so
 *  after a formula change a friend who has not opened it since still
 *  carries the old number — on everyone's board and into the snapshot
 *  their league week is measured from. */
function oldFormula(computedAt) {
  const t = computedAt ? Date.parse(computedAt) : NaN;
  return !Number.isFinite(t) || t < Date.parse(FORMULA_EPOCH_ISO);
}

/** The later of `from` and the formula epoch, as a Date. */
function sinceEpoch(from) {
  const epoch = new Date(FORMULA_EPOCH_ISO);
  return from && from.getTime() > epoch.getTime() ? from : epoch;
}

module.exports = { FORMULA_EPOCH_ISO, RULES_WRITTEN, climbSince, steppedSince, sinceEpoch, oldFormula };
