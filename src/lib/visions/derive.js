/**
 * Which visions (honours) are currently met, and how many are stamped.
 *
 * Pure functions only — these run on every render via useVisions and
 * must be cheap. The most expensive call is consecutiveLogDays inside
 * definitions.js (caps at 365 iterations); everything else is O(n) on
 * habits/achievements/trackers, all of which are tiny lists.
 *
 * Level/XP was retired in 2026-10, and honours stopped moving the ratings
 * on 2026-12-30. They are kept for their own sake; `xp` still counts under
 * the rules before then (lib/ratings/derive.js, netlify/lib/visionXp.js).
 * Prestige is the long-term goal (lib/ratings/prestigeRewards.js).
 */

import { VISIONS } from './definitions.js';
import { shareableView } from '../wearables/strip.js';
import { MONEY_HONOURS, moneyNow } from '../money/gate.js';

// ── Pure helpers ──────────────────────────────────────────────────────

/** All vision IDs whose check(S) currently returns true.
 *
 *  Checked against the state WITHOUT WHOOP/Oura-derived values (item
 *  124, owner decision D1): a vision's xp feeds the ratings that
 *  friends and leagues see, so a band syncing your
 *  sleep must not unlock "vitals-7" or carry a logging streak. Stamps
 *  already in S.visions are never removed. Memoised per S. */
export function metVisionIds(rawS) {
  const S = shareableView(rawS);
  const ids = [];
  for (const v of VISIONS) {
    try {
      if (v.check(S)) ids.push(v.id);
    } catch {
      // A misbehaving check shouldn't crash the whole derivation —
      // skip it. (Wrapped in try so a bad rule can't take down the UI.)
    }
  }
  return ids;
}

/** Vision IDs that are met now AND not yet stamped in S.visions. */
export function newlyUnlockedIds(S) {
  const stamped = S.visions || {};
  return metVisionIds(S).filter(id => !stamped[id]);
}

/** Honours earned so far, for the hub and the catalogue. Memoise
 *  upstream if hot. (Returned as `visionState`, a section-props key.) */
/** The honours this account is shown: every one, except those that need
 *  savings goals (the owner's only, lib/money/gate.js) unless already
 *  earned. Stamps are never removed. */
// The Finance category's own honours, retired with it from the rating on
// 2026-12-14 (the savings ones are MONEY_HONOURS). Shown only once earned.
export const RETIRED_HONOURS = Object.freeze(new Set(['check-finance', 'finance-30', 'finance-100']));
// The self-checks went with the old rules (2026-12-30): nothing offers one
// once the new ones are on, so their honours show only if already earned.
export const CHECK_HONOURS = Object.freeze(new Set(['check-brain', 'check-fitness', 'check-social']));

export function shownVisions(S, money = moneyNow()) {
  const stamped = (S && S.visions) || {};
  return VISIONS.filter(v => stamped[v.id]
    || ((money || !MONEY_HONOURS.has(v.id)) && !RETIRED_HONOURS.has(v.id) && !(S && S.ratingClimb && CHECK_HONOURS.has(v.id))));
}

export function deriveVisionState(S) {
  return {
    unlockedCount: Object.keys(S.visions || {}).length,
    totalCount: shownVisions(S).length,
  };
}
