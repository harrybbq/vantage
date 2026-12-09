/**
 * gym-week — the owner's rota-block muscle tally, read-only, for JUBLIS.
 *
 * JUBLIS is the owner's private Windows dashboard. Its Body tab shades a
 * silhouette by how much each muscle has been trained this rota block:
 * the same numbers the Lifts "This week, by muscle" panel shows
 * (WeekMuscles.jsx). The owner allowed one link from JUBLIS to his
 * Vantage account, for the gym data and nothing else, so this answers
 * with the muscle tally and nothing else.
 *
 *   GET /.netlify/functions/gym-week
 *   Authorization: Bearer <JUBLIS_GYM_TOKEN>
 *
 *   200 { v: 1, asOf, block: { start, end, done, planned } | null,
 *         groups: [{ group, done, target, hits }],
 *         parts:  [{ part, group, done, target }] }
 *   401 bad or missing token · 405 not GET · 503 not configured · 500 else
 *
 * Env (Netlify UI only, never the repo):
 *   JUBLIS_GYM_TOKEN    the shared token (≥ 32 characters). JUBLIS has no
 *                       Supabase session and never gets one.
 *   JUBLIS_GYM_USER_ID  the ONE account it reads (a Supabase user id).
 *   SUPABASE_URL + the service key (lib/sbKeys).
 * Fails CLOSED: any of them unset, or the id not a uuid → 503.
 *
 * What it reads: ONE row, two JSON paths — state->lifts and
 * state->rotation, the only keys weekView's path touches (adaptive.js,
 * plan.js, rotation/pattern.js). Never the whole state.
 * What it writes: nothing. There is no write call anywhere in this file.
 * What it returns: the field-by-field copy below. weekView also carries
 * the target-change notes (with lift names and e1RMs), the missed list
 * and the label; none of them are copied out.
 *
 * The numbers are weekView's own (imported, not re-implemented), on the
 * same day the panel would use: the owner's London wall clock, rolled
 * back to the night shift before 09:00 like the Lifts tab
 * (rotation/trainingDay.js). The server runs in UTC, so this matters
 * every summer night and every night shift.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import sbKeys from './sbKeys.js';
import { weekView } from '../../src/lib/lifts/adaptive.js';
import { blockProgress } from '../../src/lib/lifts/plan.js';
import { trainingDayFor } from '../../src/lib/rotation/trainingDay.js';

export const TIME_ZONE = 'Europe/London';
export const MIN_TOKEN_LENGTH = 32;
/** The only state keys read. */
export const STATE_KEYS = Object.freeze(['lifts', 'rotation']);
const UPSTREAM_TIMEOUT_MS = 8000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const HEADERS = {
  'Content-Type': 'application/json',
  // A stale tally reads as a current one.
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};
const reply = (statusCode, body) => ({ statusCode, headers: { ...HEADERS }, body: JSON.stringify(body) });
const fail = (statusCode, error) => reply(statusCode, { error });

/** Constant-time, and length-blind: both sides are hashed first. */
function sameToken(given, expected) {
  const a = createHash('sha256').update(String(given)).digest();
  const b = createHash('sha256').update(String(expected)).digest();
  return timingSafeEqual(a, b);
}

/** The owner's wall clock at `now` → { iso: 'YYYY-MM-DD', hour }. */
export function londonClock(now) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map(p => [p.type, p.value]));
  return { iso: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) % 24 };
}

/** The day the Lifts tab treats as today at `now` (night-shift rollover included). */
export function trainingToday(S, now) {
  const { iso, hour } = londonClock(now);
  return trainingDayFor(S, iso, hour);
}

/** Rebuild the slice of S from the projected row: a key the row lacks stays absent, as on the client. */
export function stateFromRow(row) {
  const S = {};
  for (const k of STATE_KEYS) if (row && row[k] != null) S[k] = row[k];
  return S;
}

/** S (lifts + rotation) at `now` → the response body. Pure. Copies field by field. */
export function gymWeekBody(S, now) {
  const today = trainingToday(S, now);
  const view = weekView(S, today);
  const bp = view ? blockProgress(S, today) : null;
  if (!view || !bp) return { v: 1, asOf: now.toISOString(), block: null, groups: [], parts: [] };
  return {
    v: 1,
    asOf: now.toISOString(),
    block: { start: view.start, end: view.end, done: bp.done.length, planned: bp.total },
    groups: view.groups.map(g => ({ group: g.group, done: g.done, target: g.target, hits: g.hits })),
    parts: view.parts.map(p => ({ part: p.part, group: p.group, done: p.done, target: p.target })),
  };
}

/** v1-style handler. `now` is injectable for tests only. */
export async function gymWeekHandler(event, { now = new Date() } = {}) {
  if (!event || event.httpMethod !== 'GET') return fail(405, 'method not allowed');

  const env = process.env;
  const expected = String(env.JUBLIS_GYM_TOKEN || '').trim();
  // Without a (long enough) token nobody can be let in.
  if (expected.length < MIN_TOKEN_LENGTH) return fail(503, 'not configured');

  const h = event.headers || {};
  const raw = String(h.authorization || h.Authorization || '');
  const m = /^Bearer\s+(\S+)\s*$/i.exec(raw);
  if (!m || !sameToken(m[1], expected)) return fail(401, 'unauthorized');

  const userId = String(env.JUBLIS_GYM_USER_ID || '').trim();
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const key = sbKeys.serviceKey(env);
  if (!UUID.test(userId) || !url || !key) return fail(503, 'not configured');

  const select = STATE_KEYS.map(k => `${k}:state->${k}`).join(',');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT_MS);
  let rows;
  try {
    const res = await fetch(`${url}/rest/v1/user_data?id=eq.${userId}&select=${select}`, {
      method: 'GET',
      headers: sbKeys.serviceKeyHeaders(key, { Accept: 'application/json' }),
      redirect: 'error',
      signal: ctrl.signal,
    });
    if (!res.ok) {
      console.warn(`[gym-week] read failed: ${res.status}`);
      return fail(500, 'could not read');
    }
    rows = await res.json();
  } catch (e) {
    console.warn(`[gym-week] read failed: ${e && e.name}`);
    return fail(500, 'could not read');
  } finally {
    clearTimeout(timer);
  }
  // No row is a fault, never an empty week.
  if (!Array.isArray(rows) || rows.length !== 1) return fail(500, 'no data');

  try {
    return reply(200, gymWeekBody(stateFromRow(rows[0]), now));
  } catch (e) {
    console.warn(`[gym-week] tally failed: ${e && e.name}`);
    return fail(500, 'could not work out the week');
  }
}

export const handler = event => gymWeekHandler(event);
