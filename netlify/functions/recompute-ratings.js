/**
 * Netlify serverless function: recompute-ratings
 *
 * FEATURE 5 Sprint 3 — Level 2 trust boundary for the ranked
 * categories system. Friends read profiles.{ratings, ratings_ovr}
 * — NOT a user's claimed S.ratings — so this function is the
 * single source of truth for what friends see.
 *
 * The sum is in netlify/lib/recompute.js, which runs the app's own rules
 * (src/lib/ratings/rules.js; docs/RANKING_SYSTEM.md). This file is just
 * the auth + rate-limit wrapper that exposes recomputeUser() to the
 * JWT-bearing client. `climb` in the answer is what the app needs to do
 * the same sum; null means the new rules are not on yet.
 */

const sbKeys = require('../lib/sbKeys');
const { recomputeUser } = require('../lib/recompute');

// ── Rate limiting ─────────────────────────────────────────────────────────
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 30;
const rateLimits = new Map();

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Content-Type': 'application/json',
};

function checkRateLimit(ip) {
  const now = Date.now();
  const e = rateLimits.get(ip) || { count: 0, t: now };
  if (now - e.t > RATE_LIMIT_WINDOW_MS) { e.count = 0; e.t = now; }
  e.count++;
  rateLimits.set(ip, e);
  return e.count <= RATE_LIMIT_MAX;
}

// ── Handler ───────────────────────────────────────────────────────────────
exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: CORS, body: '' };
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: CORS, body: JSON.stringify({ error: 'method not allowed' }) };
  }

  const ip = event.headers['x-forwarded-for']?.split(',')[0]?.trim() || 'anon';
  if (!checkRateLimit(ip)) {
    return { statusCode: 429, headers: CORS, body: JSON.stringify({ error: 'rate limited' }) };
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey  = sbKeys.serviceKey(process.env);
  if (!supabaseUrl || !serviceKey) {
    return { statusCode: 500, headers: CORS, body: JSON.stringify({ error: 'not configured' }) };
  }

  // ── Auth: verify the user's JWT ──
  const auth = event.headers.authorization || event.headers.Authorization || '';
  const token = auth.replace(/^Bearer\s+/i, '');
  if (!token) return { statusCode: 401, headers: CORS, body: JSON.stringify({ error: 'missing token' }) };

  const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: sbKeys.userHeaders(process.env, token),
  });
  if (!userRes.ok) return { statusCode: 401, headers: CORS, body: JSON.stringify({ error: 'invalid token' }) };
  const user = await userRes.json();
  const userId = user?.id;
  if (!userId) return { statusCode: 401, headers: CORS, body: JSON.stringify({ error: 'no user id' }) };

  try {
    // created_at from the verified auth user: nothing dated before the
    // account counts. `own`: this is the person's app, so they are here now.
    const { ratings, computedAt, prestige, baseline, inputs, climb } = await recomputeUser(
      userId, { supabaseUrl, serviceKey }, { createdAt: user?.created_at || null, own: true });
    return { statusCode: 200, headers: CORS, body: JSON.stringify({ ok: true, ratings, computedAt, prestige, baseline, inputs, climb }) };
  } catch (e) {
    console.error('recompute-ratings failed', e?.message);
    return { statusCode: 500, headers: CORS, body: JSON.stringify({ error: 'recompute failed' }) };
  }
};
