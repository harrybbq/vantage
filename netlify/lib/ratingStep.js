/**
 * Is supabase/rating_climb_2026_12.sql in, and what to ask a profile for if
 * it is. For the readers that want only the size of an account's step (the
 * league, the groups page, the leaderboard): recompute.js finds out for
 * itself. Kept apart from recompute.js so those three do not carry the
 * rules with them.
 */
const { serviceKeyHeaders } = require('./sbKeys');

// Asked of the column. A yes is for good; a no is asked again in a minute.
const known = { url: null, yes: false, noUntil: 0 };

async function rulesInstalled({ supabaseUrl, serviceKey }) {
  if (known.url !== supabaseUrl) Object.assign(known, { url: supabaseUrl, yes: false, noUntil: 0 });
  if (known.yes) return true;
  if (Date.now() < known.noUntil) return false;
  const res = await fetch(`${supabaseUrl}/rest/v1/profiles?select=rating_climb&limit=1`, { headers: serviceKeyHeaders(serviceKey) });
  if (res.ok) { known.yes = true; return true; }
  // PostgREST answers 400 for a column that is not there. Anything else is a bad minute, not an answer.
  if (res.status !== 400 && res.status !== 404) throw new Error(`rating_climb probe ${res.status}`);
  known.noUntil = Date.now() + 60_000;
  return false;
}

/**
 * To add to a select on profiles: `step`, how far an account's OVR moved when
 * the rules changed (ratingsEpoch.js climbSince takes it off a climb), or
 * nothing when there is no such column. `strict` throws when it cannot tell:
 * the Monday settle must not pay out on a guess.
 */
async function stepColumn(env, { strict = false } = {}) {
  try {
    return (await rulesInstalled(env)) ? ',step:rating_climb->step' : '';
  } catch (e) {
    if (strict) throw e;
    return '';
  }
}

/** For the tests: forget what was learned. */
const forget = () => Object.assign(known, { url: null, yes: false, noUntil: 0 });

module.exports = { rulesInstalled, stepColumn, forget };
