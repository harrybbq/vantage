/**
 * Netlify scheduled function: snapshot-ratings
 *
 * Daily (cron in netlify.toml) — writes one row per user with current
 * ratings into rating_snapshots. The "weekly climb" leaderboard metric
 * is `current_ovr − snapshot_ovr_from_~7d_ago`.
 *
 * Idempotency: skip users who already got a snapshot in the last 6
 * hours (prevents double-writes on cron retry / manual nudge).
 *
 * One-off backfill: call with `?backfill=true` to write a baseline
 * snapshot for every rated user right now. Run this once after the
 * schema migration so the weekly board has any data before day 8.
 *
 * TODO: prune snapshots older than 90 days when the table grows past a
 * few hundred MB.
 */

const sbKeys = require('../lib/sbKeys');
const { requireScheduler, hasCronSecret } = require('../lib/cronAuth');
const { chunk } = require('../lib/pgPage');
const { refreshOldFormula, needRefresh } = require('../lib/recompute');

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Content-Type': 'application/json',
};

const PAGE_SIZE = 1000;
const INSERT_CHUNK = 500;
const RECENT_SKIP_MS = 6 * 60 * 60 * 1000; // 6h

function sb(supabaseUrl, serviceKey, path, init = {}) {
  return fetch(`${supabaseUrl}${path}`, {
    ...init,
    headers: sbKeys.serviceKeyHeaders(serviceKey, {
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    }),
  });
}

exports.handler = async (event) => {
  const denied = requireScheduler(event, CORS, 'CRON_SECRET');
  if (denied) return denied;

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey  = sbKeys.serviceKey(process.env);
  if (!supabaseUrl || !serviceKey) {
    return { statusCode: 500, headers: CORS, body: JSON.stringify({ error: 'not configured' }) };
  }
  // Only with the cron secret: backfill skips the once-a-day check, so
  // without it every call would write a row for every rated account.
  const backfill = hasCronSecret(event, 'CRON_SECRET') && (event?.queryStringParameters?.backfill === 'true');

  // Page through every rated profile.
  let written = 0, skipped = 0, considered = 0, offset = 0;
  while (true) {
    const res = await sb(supabaseUrl, serviceKey,
      `/rest/v1/profiles?ratings_ovr=not.is.null&select=id,ratings,ratings_ovr,ratings_computed_at&order=id&limit=${PAGE_SIZE}&offset=${offset}`
    );
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.error('snapshot-ratings: profiles read failed', res.status, detail.slice(0, 300));
      return { statusCode: 500, headers: CORS, body: JSON.stringify({ error: 'profiles read failed' }) };
    }
    const page = await res.json();
    if (!page.length) break;
    considered += page.length;

    // Idempotency filter (skipped on backfill) — drop users who already
    // got a snapshot within the last 6 hours.
    let candidates = page;
    if (!backfill && page.length) {
      const cutoffIso = new Date(Date.now() - RECENT_SKIP_MS).toISOString();
      // Asked in chunks of IN_CHUNK ids: a thousand uuids in one `in.()`
      // is a ~37 kB URL, which gets refused — and a refused read here
      // used to count as "nobody snapshotted recently". A failed chunk
      // still degrades that way (the old behaviour: at worst a second
      // row today, never a missing one), but it no longer fails by
      // construction.
      const recentSet = new Set();
      for (const part of chunk(page.map(p => p.id))) {
        const recentRes = await sb(supabaseUrl, serviceKey,
          `/rest/v1/rating_snapshots?user_id=in.(${part.join(',')})&snapshotted_at=gte.${cutoffIso}&select=user_id`
        );
        const recent = recentRes.ok ? await recentRes.json() : [];
        for (const r of recent) recentSet.add(r.user_id);
      }
      const before = candidates.length;
      candidates = candidates.filter(p => !recentSet.has(p.id));
      skipped += before - candidates.length;
    }

    // A snapshot is the baseline a league week is measured from, so it
    // must be on the current formula: recompute anyone still carrying a
    // rating from before the last change (this is also what moves an
    // account nobody has opened over to the new rules, the night after
    // they come in), and skip (not snapshot) those that could not be — a
    // stale baseline is a fake climb next week.
    const env = { supabaseUrl, serviceKey };
    if ((await needRefresh(candidates, env)).length) {
      await refreshOldFormula(candidates, env, 200);
      const before = candidates.length, left = new Set(await needRefresh(candidates, env));
      candidates = candidates.filter(p => !left.has(p));
      skipped += before - candidates.length;
    }

    // Insert in chunks.
    for (let i = 0; i < candidates.length; i += INSERT_CHUNK) {
      const chunk = candidates.slice(i, i + INSERT_CHUNK).map(p => {
        const r = p.ratings || {};
        return {
          user_id: p.id,
          ovr: p.ratings_ovr || 1,
          brain:   r.brain   || 1,
          finance: r.finance || 1,
          fitness: r.fitness || 1,
          social:  r.social  || 1,
        };
      });
      if (!chunk.length) continue;
      const insRes = await sb(supabaseUrl, serviceKey, `/rest/v1/rating_snapshots`, {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(chunk),
      });
      if (!insRes.ok) {
        const detail = await insRes.text().catch(() => '');
        console.error('snapshot-ratings: insert failed', insRes.status, detail.slice(0, 300));
        return { statusCode: 500, headers: CORS, body: JSON.stringify({ error: 'snapshot insert failed' }) };
      }
      written += chunk.length;
    }

    if (page.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  return {
    statusCode: 200, headers: CORS,
    body: JSON.stringify({ ok: true, considered, written, skipped, backfill }),
  };
};
