/**
 * agent-relay — what the owner's coding agents are doing, for JUBLIS.
 *
 * JUBLIS is the owner's private Windows dashboard. Cloud agents cannot
 * reach it, so each posts a short note here (tools/agent-relay, a Claude
 * Code plugin) and JUBLIS reads the board. Nothing here is Vantage user
 * data: it has its own table (supabase/agent_relay_2026_12.sql) and never
 * reads another.
 *
 *   POST  one note      X-Agent-Relay-Token: <AGENT_RELAY_POST_TOKEN>
 *         { session, agent, project, place, state, act, detail, seq }
 *         → 200 { ok, result: 'ok' | 'older' }
 *   GET   the board     X-Agent-Relay-Token: <AGENT_RELAY_READ_TOKEN>
 *         → 200 { v: 1, now, pollAfter, agents: [{ session, helper, project,
 *                 place, state, act, detail, since, seen, url }] }
 *   400 a note with a missing, malformed or EXTRA field · 401 token ·
 *   405 · 413 · 503 not configured, or the SQL has not been run · 500 else
 *
 * Two keys, each good for one method: the one the agents hold can post a
 * status and read nothing. Its own header, not Authorization, because a
 * cloud environment attaches the key to EVERY request to this host, and on
 * Authorization it would replace the user's session on Vantage's own calls.
 *
 * An unknown field is refused rather than dropped, so a later change to
 * the plugin cannot quietly start sending prompts, commands or code.
 *
 * Env (Netlify UI only, never the repo): AGENT_RELAY_POST_TOKEN and
 * AGENT_RELAY_READ_TOKEN (each ≥ 32 characters, and different),
 * SUPABASE_URL + the service key (lib/sbKeys). Fails CLOSED without them.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import sbKeys from './sbKeys.js';

export const TOKEN_HEADER = 'x-agent-relay-token';
export const MIN_TOKEN_LENGTH = 32;
export const MAX_BODY = 2048;
export const STATES = Object.freeze(['working', 'waiting', 'resting', 'ended']);
export const ACTS = Object.freeze(['', 'think', 'read', 'write', 'run', 'web', 'helper', 'tool', 'permission', 'question', 'plan', 'error']);
export const FIELDS = Object.freeze(['session', 'agent', 'project', 'place', 'state', 'act', 'detail', 'seq']);
const BOARD_HOURS = 48;
const HELPER_SILENT_MS = 10 * 60 * 1000;
const UPSTREAM_TIMEOUT_MS = 8000;

const reply = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  body: JSON.stringify(body),
});
const fail = (statusCode, error) => reply(statusCode, { error });

/** Constant-time, and length-blind: both sides are hashed first. */
function sameToken(given, expected) {
  const a = createHash('sha256').update(String(given)).digest();
  const b = createHash('sha256').update(String(expected)).digest();
  return timingSafeEqual(a, b);
}

const isStr = (v, re) => typeof v === 'string' && re.test(v);

/** A posted body → the note to store, or null if anything about it is off. */
export function parseNote(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  if (Object.keys(input).some(k => !FIELDS.includes(k))) return null;
  const { session, agent = '', project, place, state, act = '', detail = '', seq } = input;
  if (!isStr(session, /^[A-Za-z0-9_-]{8,80}$/) || !isStr(agent, /^[A-Za-z0-9_-]{0,80}$/)) return null;
  if (!isStr(project, /^[a-z0-9._-]{1,40}$/)) return null;
  if (place !== 'cloud' && place !== 'local') return null;
  if (!STATES.includes(state) || !ACTS.includes(act)) return null;
  // A file or tool name: one line, no path separators, no control characters.
  if (!isStr(detail, /^[^\p{C}\p{Zl}\p{Zp}/\\]{0,80}$/u)) return null;
  if (!Number.isSafeInteger(seq) || seq <= 0) return null;
  return { session, agent, project, place, state, act, detail, seq };
}

/** Table rows at `now` → the board. Pure. Copies field by field. */
export function boardBody(rows, now) {
  const main = new Map(rows.filter(r => !r.agent).map(r => [r.session, r.state]));
  const t = now.getTime();
  const live = rows.filter(r => {
    if (r.state === 'ended') return false;
    if (!r.agent) return true;
    // A helper that never said goodbye must not sit at a desk for ever.
    const m = main.get(r.session);
    return m !== 'ended' && m !== 'resting' && t - Date.parse(r.seen_at) < HELPER_SILENT_MS;
  });
  return {
    v: 1,
    now: now.toISOString(),
    // Seconds until it is worth asking again: function calls are metered.
    pollAfter: live.some(r => r.state === 'working' && t - Date.parse(r.seen_at) < HELPER_SILENT_MS) ? 10 : 60,
    agents: live.map(r => ({
      session: r.session,
      helper: r.agent || null,
      project: r.project,
      place: r.place,
      state: r.state,
      act: r.act,
      detail: r.detail,
      since: r.since,
      seen: r.seen_at,
      url: r.place === 'cloud' && r.session.startsWith('session_') ? `https://claude.ai/code/${r.session}` : null,
    })),
  };
}

async function supabase(url, key, path, init = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const res = await fetch(`${url}/rest/v1/${path}`, {
      ...init,
      headers: sbKeys.serviceKeyHeaders(key, { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}) }),
      redirect: 'error',
      signal: ctrl.signal,
    });
    // 404: the table or function is not there yet (the SQL has not been run).
    if (!res.ok) return { error: res.status === 404 ? 503 : 500, status: res.status };
    return { data: await res.json() };
  } catch (e) {
    return { error: 500, status: e && e.name };
  } finally {
    clearTimeout(timer);
  }
}

/** v1-style handler. `now` is injectable for tests only. */
export async function agentRelayHandler(event, { now = new Date() } = {}) {
  const method = event && event.httpMethod;
  if (method !== 'GET' && method !== 'POST') return fail(405, 'method not allowed');

  const env = process.env;
  const post = String(env.AGENT_RELAY_POST_TOKEN || '').trim();
  const read = String(env.AGENT_RELAY_READ_TOKEN || '').trim();
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const key = sbKeys.serviceKey(env);
  if (post.length < MIN_TOKEN_LENGTH || read.length < MIN_TOKEN_LENGTH || post === read || !url || !key) {
    return fail(503, 'not configured');
  }
  const given = String((event.headers || {})[TOKEN_HEADER] || '').trim();
  if (!given || !sameToken(given, method === 'POST' ? post : read)) return fail(401, 'unauthorized');

  if (method === 'POST') {
    const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : String(event.body || '');
    if (Buffer.byteLength(raw) > MAX_BODY) return fail(413, 'too large');
    let note = null;
    try { note = parseNote(JSON.parse(raw)); } catch { /* refused below */ }
    if (!note) return fail(400, 'not a valid note');
    const args = Object.fromEntries(Object.entries(note).map(([k, v]) => [`p_${k}`, v]));
    const out = await supabase(url, key, 'rpc/agent_relay_post', { method: 'POST', body: JSON.stringify(args) });
    if (out.error) {
      console.warn(`[agent-relay] post failed: ${out.status}`);
      return fail(out.error, out.error === 503 ? 'not set up' : 'could not save');
    }
    return out.data === 'full' ? fail(503, 'full') : reply(200, { ok: true, result: out.data });
  }

  const from = new Date(now.getTime() - BOARD_HOURS * 3600 * 1000).toISOString();
  const out = await supabase(url, key,
    `agent_relay?select=session,agent,project,place,state,act,detail,since,seen_at&seen_at=gte.${from}&order=seen_at.desc&limit=200`,
    { method: 'GET' });
  if (out.error || !Array.isArray(out.data)) {
    console.warn(`[agent-relay] read failed: ${out.status}`);
    return fail(out.error || 500, out.error === 503 ? 'not set up' : 'could not read');
  }
  return reply(200, boardBody(out.data, now));
}

export const handler = event => agentRelayHandler(event);
