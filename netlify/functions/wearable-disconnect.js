/**
 * Netlify function: wearable-disconnect
 *
 * Deletes the caller's stored OAuth tokens for a wearable, which is how
 * consent is withdrawn. The privacy policy already promises this —
 * "disconnect WHOOP in Settings (this also deletes the stored WHOOP
 * access tokens)" and "WHOOP tokens — deleted immediately when you
 * disconnect" — but nothing implemented it. Adding Oura made that a
 * promise about two integrations rather than one, so it's built for
 * both.
 *
 * POST, Bearer Supabase JWT. Body: { provider: 'whoop' | 'oura' }.
 *
 * You can only ever disconnect YOURSELF: the id comes from the verified
 * token, never the body, so there is no id to tamper with. The delete
 * needs the service role because the token tables are RLS-locked with
 * no policies — clients can't touch them directly by design.
 *
 * The synced vitals stay in the user's own state. Disconnecting stops
 * future syncing; it doesn't retract history the user may still want,
 * and deleting it would be a data-loss surprise. Owner decision D4
 * (2026-10-20): no prompt here — Settings → Tools → Health & sync has a
 * separate "Delete data synced from WHOOP/Oura" action for that.
 * Account deletion remains the route for erasing everything.
 *
 * Item 125: before the row goes, the grant is revoked at the provider
 * (WHOOP's DELETE /developer/v2/user/access; Oura unverified) — see
 * ../lib/wearableRevoke.js. Best effort: the row is deleted whatever the
 * provider says, so a WHOOP outage never blocks a disconnect.
 */
const sbKeys = require('../lib/sbKeys');
const { revokeProvider } = require('../lib/wearableRevoke');

const TABLES = { whoop: 'whoop_tokens', oura: 'oura_tokens' };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
};

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: CORS, body: '' };
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: CORS, body: JSON.stringify({ error: 'method not allowed' }) };
  }

  const env = process.env;
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const serviceKey = sbKeys.serviceKey(env);
  if (!url || !serviceKey) {
    return { statusCode: 500, headers: CORS, body: JSON.stringify({ error: 'not configured' }) };
  }

  let body = {};
  try { body = (JSON.parse(event.body || '{}') || {}); } catch { /* treated as missing */ }
  const table = TABLES[String(body.provider || '').toLowerCase()];
  if (!table) {
    return { statusCode: 400, headers: CORS, body: JSON.stringify({ error: 'unknown provider' }) };
  }

  const jwt = (event.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!jwt) return { statusCode: 401, headers: CORS, body: JSON.stringify({ error: 'missing token' }) };
  const userRes = await fetch(`${url}/auth/v1/user`, { headers: sbKeys.userHeaders(process.env, jwt) });
  if (!userRes.ok) return { statusCode: 401, headers: CORS, body: JSON.stringify({ error: 'invalid token' }) };
  const userId = (await userRes.json())?.id;
  if (!userId) return { statusCode: 401, headers: CORS, body: JSON.stringify({ error: 'no user id' }) };

  const provider = String(body.provider || '').toLowerCase();
  // Never throws; logs and carries on.
  const revoke = await revokeProvider(provider, userId, { ...env, SUPABASE_URL: url });

  try {
    const del = await fetch(`${url}/rest/v1/${table}?user_id=eq.${userId}`, {
      method: 'DELETE',
      headers: sbKeys.serviceKeyHeaders(serviceKey, {
        Prefer: 'return=minimal',
      }),
    });
    // 404 = the table doesn't exist yet (schema SQL not run). Nothing is
    // stored, so the user is disconnected either way — say so rather
    // than showing an error for a state that is already correct.
    if (!del.ok && del.status !== 404) {
      const detail = await del.text().catch(() => '');
      console.error('wearable-disconnect: delete failed', del.status, detail.slice(0, 300));
      return { statusCode: 502, headers: CORS, body: JSON.stringify({ error: 'could not disconnect' }) };
    }
    return { statusCode: 200, headers: CORS, body: JSON.stringify({ ok: true, revoked: !!revoke.revoked }) };
  } catch (e) {
    console.error('wearable-disconnect:', e?.message);
    return { statusCode: 502, headers: CORS, body: JSON.stringify({ error: 'could not disconnect' }) };
  }
};
