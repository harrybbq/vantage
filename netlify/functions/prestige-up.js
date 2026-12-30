/**
 * Netlify serverless function: prestige-up
 *
 * Explicit, user-confirmed prestige: at canonical OVR 99 the user may
 * reset their competitive climb in exchange for prestige += 1 (cap 99).
 *
 * Server-side guards (never trusts the client):
 *   - the OVR RECOMPUTED here, from one fresh read of the state, must
 *     be >= 99 — not the stored profiles.ratings_ovr. Checking the
 *     stored value and then snapshotting the baseline from a second,
 *     later read let a user empty their state in between: the guard
 *     passed on yesterday's 99, the baseline came out as zero, and the
 *     next recompute put them straight back at 99 with prestige + 1.
 *     Repeat to P99. Guard and baseline now come from the same read.
 *   - profiles.prestige must be < 99
 *   - at least PRESTIGE_COOLDOWN_DAYS since profiles.prestiged_at, when
 *     that column exists (supabase/audit_schema_2026_10.sql). Before it
 *     does, the 10 s debounce below is the only brake — fail soft.
 *   - the prestige PATCH is conditional on the prestige value read, so
 *     two concurrent requests cannot both land.
 *
 * Mechanics — competitive reset only, nothing is wiped:
 *   1. The new climb: profiles.rating_climb starts today, from nothing
 *      (src/lib/ratings/rules.js). Only what is dated after today counts.
 *   2. prestige += 1.
 *   3. Canonical OVR drops to the floor, in the same write; achievements /
 *      logs / savings / self-check cooldowns all stay untouched.
 *   4. profiles.prestige_baseline is still written, exactly as it was
 *      before the new rules: the raw per-category points of the OLD rules
 *      at this moment. Nothing reads it while the new rules are on. It is
 *      there so that going back to the build before them finds every
 *      climb started where it really started (docs/RANKING_SYSTEM.md).
 *
 * Until supabase/rating_climb_2026_12.sql has been run there are no climbs,
 * and `oldPrestige` below does what this function always did.
 */

const { pauseGate } = require('../lib/killSwitch');
const sbKeys = require('../lib/sbKeys');
const {
  derivePoints, deriveRatings, loadRatingInputs, writeRatings, ratingInputsOf,
  standing, saveStanding, readRatingState, byOldRules, climbRow, climbForApp, RULES_MARK,
} = require('../lib/recompute');

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Content-Type': 'application/json',
};

const PRESTIGE_MAX = 99;
const PRESTIGE_COOLDOWN_DAYS = 7;
const DAY_MS = 86_400_000;

const reply = (statusCode, body) => ({ statusCode, headers: CORS, body: JSON.stringify(body) });

// One prestige attempt per user per 10s — absorbs double-clicks on the
// confirm button without needing a DB lock.
const recent = new Map();
function debounced(userId) {
  const now = Date.now();
  const last = recent.get(userId) || 0;
  recent.set(userId, now);
  return now - last < 10_000;
}

/**
 * profiles.prestiged_at, read on its own so a missing column (schema
 * not yet run) is a 400 on THIS query only. → { supported, at }.
 * Only 400/404 mean "column absent"; any other failure throws, so a
 * transient error cannot quietly skip the cooldown.
 */
async function readPrestigedAt(supabaseUrl, sbHeaders, userId) {
  const res = await fetch(`${supabaseUrl}/rest/v1/profiles?id=eq.${userId}&select=prestiged_at`, { headers: sbHeaders });
  if (res.status === 400 || res.status === 404) return { supported: false, at: null };
  if (!res.ok) throw new Error(`prestiged_at read ${res.status}`);
  const row = (await res.json())[0];
  return { supported: true, at: row?.prestiged_at || null };
}

/**
 * Prestige under the rules now in force. Guard and new climb come from the
 * one read `standing` made.
 */
async function newPrestige({ userId, env, sbHeaders, st }) {
  if (!st.profile) return reply(404, { error: 'no profile' });
  if (st.prestige >= PRESTIGE_MAX) return reply(400, { error: 'max prestige reached' });
  if (st.ratings.ovr < 99) {
    // Store the honest number while we have it, so the button the
    // client showed off a stale 99 goes away.
    await saveStanding(userId, st, env).catch(() => null);
    return reply(400, { error: 'OVR must be 99 to prestige' });
  }

  // For going back, not for now (see the top). If it cannot be read there is
  // no prestige: a climb with no way back is worse than trying again.
  const { friends, macroDays, createdAt } = st.inputs;
  const whole = await readRatingState(userId, env);
  const baseline = byOldRules(() => derivePoints(whole, friends, macroDays, createdAt), st.baseline);

  // Today belongs to the climb just finished; tomorrow is the first day of this one.
  const at = new Date(st.now).toISOString();
  const climb = st.R.newClimb({ from: st.R.dayOf(st.now), at });
  const ratings = st.R.climbNumbers(st.state, climb, { server: st.server, now: st.now, seen: st.seen });
  const prestige = st.prestige + 1;

  // One write, conditional on the prestige we read: a concurrent request
  // that got there first leaves this one matching zero rows.
  const res = await fetch(`${env.supabaseUrl}/rest/v1/profiles?id=eq.${userId}&prestige=eq.${st.prestige}&select=id`, {
    method: 'PATCH',
    headers: { ...sbHeaders, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({
      prestige, prestiged_at: at, prestige_baseline: baseline, rating_climb: climbRow(climb, st.step),
      ratings: { ...ratings, rules: RULES_MARK }, ratings_ovr: ratings.ovr, ratings_computed_at: at,
    }),
  });
  if (!res.ok) {
    console.error('prestige-up: patch failed', res.status, (await res.text().catch(() => '')).slice(0, 300));
    throw new Error('prestige patch failed');
  }
  const updated = await res.json().catch(() => []);
  if (!Array.isArray(updated) || !updated.length) return reply(409, { error: 'try again in a moment' });

  return reply(200, { ok: true, prestige, ratings, computedAt: at, baseline, inputs: st.inputs, climb: climbForApp(climb, st.server) });
}

/** As it was before the new rules, for as long as they are not on. */
async function oldPrestige({ userId, env, sbHeaders, stamp, createdAt }) {
  const { supabaseUrl } = env;
  // ── ONE read: state, friends, prestige row, macro days ──
  const inp = await loadRatingInputs(userId, env, { createdAt });
  if (!inp.profile) return reply(404, { error: 'no profile' });
  const prevPrestige = inp.prestige;
  if (prevPrestige >= PRESTIGE_MAX) return reply(400, { error: 'max prestige reached' });

  // Guard on the value recomputed from THIS read, net of the current
  // baseline — exactly what the leaderboard would show right now.
  const current = deriveRatings(inp.state, inp.friends, inp.baseline, inp.macroDays, inp.createdAt);
  if (current.ovr < 99) {
    // Store the honest number while we have it, so the button the
    // client showed off a stale 99 goes away.
    await writeRatings(userId, current, env).catch(() => null);
    return reply(400, { error: 'OVR must be 99 to prestige' });
  }

  // ── Baseline from the same read ──
  const baseline = derivePoints(inp.state, inp.friends, inp.macroDays, inp.createdAt);
  const newPrestige = prevPrestige + 1;
  const patch = { prestige: newPrestige, prestige_baseline: baseline };
  if (stamp.supported) patch.prestiged_at = new Date().toISOString();

  // Conditional on the prestige we read: a concurrent request that got
  // there first leaves this one matching zero rows.
  const patchRes = await fetch(
    `${supabaseUrl}/rest/v1/profiles?id=eq.${userId}&prestige=eq.${prevPrestige}&select=id`, {
      method: 'PATCH',
      headers: { ...sbHeaders, 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify(patch),
    });
  if (!patchRes.ok) {
    console.error('prestige-up: patch failed', patchRes.status, (await patchRes.text().catch(() => '')).slice(0, 300));
    throw new Error('prestige patch failed');
  }
  const updated = await patchRes.json().catch(() => []);
  if (!Array.isArray(updated) || !updated.length) return reply(409, { error: 'try again in a moment' });

  // ── Canonical OVR drops to the new floor — same inputs, new baseline ──
  const ratings = deriveRatings(inp.state, inp.friends, baseline, inp.macroDays, inp.createdAt);
  const computedAt = await writeRatings(userId, ratings, env);

  return reply(200, { ok: true, prestige: newPrestige, ratings, computedAt, baseline, inputs: ratingInputsOf(inp), climb: null });
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: CORS, body: '' };
  const pausedRes = pauseGate('social', CORS);
  if (pausedRes) return pausedRes;
  if (event.httpMethod !== 'POST') return reply(405, { error: 'method not allowed' });

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey  = sbKeys.serviceKey(process.env);
  if (!supabaseUrl || !serviceKey) return reply(500, { error: 'not configured' });
  const env = { supabaseUrl, serviceKey };

  // ── Auth ──
  const auth = event.headers.authorization || event.headers.Authorization || '';
  const token = auth.replace(/^Bearer\s+/i, '');
  if (!token) return reply(401, { error: 'missing token' });
  const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: sbKeys.userHeaders(process.env, token),
  });
  if (!userRes.ok) return reply(401, { error: 'invalid token' });
  const user = await userRes.json();
  const userId = user?.id;
  if (!userId) return reply(401, { error: 'no user id' });

  if (debounced(userId)) return reply(429, { error: 'try again in a moment' });

  const sbHeaders = sbKeys.serviceKeyHeaders(serviceKey);

  try {
    // ── Cooldown (fail soft until the column exists) ──
    const stamp = await readPrestigedAt(supabaseUrl, sbHeaders, userId);
    if (stamp.at && Date.now() - new Date(stamp.at).getTime() < PRESTIGE_COOLDOWN_DAYS * DAY_MS) {
      return reply(429, { error: `You can prestige once every ${PRESTIGE_COOLDOWN_DAYS} days.` });
    }

    const st = await standing(userId, env, { createdAt: user.created_at || null, own: true });
    return st
      ? await newPrestige({ userId, env, sbHeaders, st })
      : await oldPrestige({ userId, env, sbHeaders, stamp, createdAt: user.created_at || null });
  } catch (e) {
    console.error('prestige-up failed', e?.message);
    return reply(500, { error: 'prestige failed' });
  }
};
