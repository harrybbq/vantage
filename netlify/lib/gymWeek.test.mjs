/**
 * netlify/lib/gymWeek.mjs + netlify/functions/gym-week.mjs — the read-only
 * muscle tally for JUBLIS.
 *
 *   · refusals: 405 (anything but GET), 503 (not configured), 401 (token),
 *     500 (read failed / no row), none of which touch the network unless
 *     the token was right, and none of which echo the token;
 *   · the one read: a GET for ONE row and exactly two JSON paths;
 *   · the shape: exact key sets at every level, nothing else of the state
 *     (sentinels planted in exercise names, weights, notes, set dates and
 *     other state keys must not come out);
 *   · the numbers are weekView's, on the Lifts tab's day (London wall
 *     clock, night-shift rollover), and match the full-state answer;
 *   · the v2 entry answers the same through the adapter.
 *
 * Every id, token, name and weight here is INVENTED test data.
 * Run: npm run check:gymweek   (also part of npm run build)
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROGRAMME } from '../../src/data/trainingProgramme.js';
import { progId } from '../../src/lib/lifts/workout.js';
import { weekView, PARTS, GROUPS } from '../../src/lib/lifts/adaptive.js';
import { blockProgress } from '../../src/lib/lifts/plan.js';
import { trainingDayFor } from '../../src/lib/rotation/trainingDay.js';

const here = dirname(fileURLToPath(import.meta.url));
let n = 0;
const eq = (a, b, m) => { assert.equal(a, b, m); n++; };
const deq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const ok = (v, m) => { assert.ok(v, m); n++; };

// ── Environment (invented) ───────────────────────────────────────────
const TOKEN = 'tok_INVENTED_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const USER = '0f8fad5b-d9cb-469f-a165-70867728950e';
const SB = 'https://example-project.supabase.invalid';
function configure(over = {}) {
  const base = {
    JUBLIS_GYM_TOKEN: TOKEN, JUBLIS_GYM_USER_ID: USER, SUPABASE_URL: SB,
    SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
  };
  for (const k of ['JUBLIS_GYM_TOKEN', 'JUBLIS_GYM_USER_ID', 'SUPABASE_URL', 'VITE_SUPABASE_URL',
    'SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY']) delete process.env[k];
  for (const [k, v] of Object.entries({ ...base, ...over })) if (v != null) process.env[k] = v;
}

// Everything printed is kept, to prove the token never reaches a log.
const logged = [];
for (const m of ['log', 'warn', 'error', 'info']) {
  const orig = console[m].bind(console);
  console[m] = (...a) => { logged.push(a.map(String).join(' ')); if (m !== 'warn') orig(...a); };
}

// ── The owner's state (invented), with sentinels ─────────────────────
// Default rota: day block 2026-10-11 Push · 12 Pull · 13 Legs · 14 Upper ·
// 15 Lower · 16–18 rest; the block before is a NIGHT block (10-03 Night 1).
const SECRET_LIFT = 'SENTINEL lift name';
const SECRET_NOTE = 'SENTINEL note';
const SECRET_KG = 987.5;
const NAMES = [...new Set(Object.values(PROGRAMME).flat().map(x => x.name))];
const LIST = [
  ...NAMES.map(name => ({ id: progId(name), name, load: 'weight', unit: 'kg' })),
  { id: 'own-secret', name: SECRET_LIFT, load: 'weight', unit: 'kg', muscles: ['Shoulders'] },
];
let k = 0;
function W(date, code, extra = []) {
  k++;
  const exercises = PROGRAMME[code].filter(x => !x.optional).map(x => ({
    liftId: progId(x.name),
    sets: Array.from({ length: x.sets }, (_, i) => ({ id: `s${k}-${i}`, reps: 9, weight: 41.5, done: true, at: `${date}T10:0${i}:00Z` })),
  }));
  for (const e of extra) exercises.push(e);
  return { id: `w${k}`, date, startedAt: k * 1000, finishedAt: k * 1000 + 600, name: code, rotaSession: code, shift: 'day', gym: 'dxc', notes: SECRET_NOTE, exercises };
}
const sessions = [
  W('2026-10-05', 'Legs'),                         // tracking started on the night block
  W('2026-10-11', 'Push'),
  W('2026-10-12', 'Pull', [{ liftId: 'own-secret', notes: SECRET_NOTE, sets: [{ reps: 12, weight: SECRET_KG, done: true }] }]),
  W('2026-10-13', 'Legs'),
];
const FULL = {
  lifts: { list: LIST, log: [{ liftId: 'own-secret', weight: SECRET_KG, date: '2026-10-12' }], sessions, gyms: [{ id: 'dxc', name: 'SENTINEL gym' }] },
  rotation: { overrides: {}, holidayBlocks: [{ id: 'h1', start: '2027-02-01', end: '2027-02-07', label: 'SENTINEL holiday' }] },
  vitalsLog: { '2026-10-13': { weight: 81.3, recovery: 22, sleep: 'SENTINEL sleep' } },
  moodLog: [{ note: 'SENTINEL mood' }],
  savings: { total: 'SENTINEL money' },
  privacy: { secret: 'SENTINEL privacy' },
  profile: { email: 'sentinel@example.test' },
};
const SENTINELS = ['SENTINEL', 'sentinel@', String(SECRET_KG), '41.5', '2026-10-05', '2026-10-12', '2026-10-13', 'dxc', 'Lat pulldown', 'w1', 's1-0'];

// ── A PostgREST stand-in that honours the projection ─────────────────
const calls = [];
let upstream = 'ok';
globalThis.fetch = async (url, init = {}) => {
  calls.push({ url: String(url), init });
  if (upstream === 'throw') throw new TypeError('fetch failed');
  if (upstream === 'status') return new Response('{"message":"boom"}', { status: 503 });
  if (upstream === 'empty') return new Response('[]', { status: 200 });
  const u = new URL(String(url));
  const row = {};
  for (const col of u.searchParams.get('select').split(',')) {
    const [alias, path] = col.split(':');
    const key = path.replace(/^state->/, '');
    row[alias] = FULL[key] ?? null;
  }
  return new Response(JSON.stringify([row]), { status: 200, headers: { 'Content-Type': 'application/json' } });
};

const { gymWeekHandler, gymWeekBody, londonClock, trainingToday, stateFromRow, STATE_KEYS } = await import('./gymWeek.mjs');

const ev = (method = 'GET', headers = { authorization: `Bearer ${TOKEN}` }) => ({ httpMethod: method, headers });
const NOW = new Date('2026-10-14T17:00:00Z');   // 18:00 BST, Upper day of the 10-11 block
const run = (e, now = NOW) => gymWeekHandler(e, { now });
const body = r => JSON.parse(r.body);

// ── Refusals ─────────────────────────────────────────────────────────
configure();
for (const m of ['POST', 'PUT', 'DELETE', 'OPTIONS', 'HEAD', 'PATCH']) {
  const r = await run(ev(m));
  eq(r.statusCode, 405, `${m} → 405`);
  deq(body(r), { error: 'method not allowed' }, `${m}: JSON error`);
}
eq(calls.length, 0, '405: no network call');

for (const [label, token] of [['unset', null], ['blank', '   '], ['too short', 'abc123']]) {
  configure({ JUBLIS_GYM_TOKEN: token });
  const r = await run(ev('GET', { authorization: `Bearer ${token || ''}` }));
  eq(r.statusCode, 503, `token ${label} → 503`);
  deq(body(r), { error: 'not configured' }, `token ${label}: JSON error`);
}
eq(calls.length, 0, '503 (no token): no network call');

configure();
const badAuth = {
  missing: {},
  empty: { authorization: '' },
  'no scheme': { authorization: TOKEN },
  basic: { authorization: `Basic ${TOKEN}` },
  wrong: { authorization: 'Bearer tok_INVENTED_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' },
  prefix: { authorization: `Bearer ${TOKEN.slice(0, -1)}` },
  longer: { authorization: `Bearer ${TOKEN}x` },
  'two words': { authorization: `Bearer ${TOKEN} ${TOKEN}` },
  'in query-ish': { 'x-token': TOKEN },
};
for (const [label, headers] of Object.entries(badAuth)) {
  const r = await run(ev('GET', headers));
  eq(r.statusCode, 401, `auth ${label} → 401`);
  deq(body(r), { error: 'unauthorized' }, `auth ${label}: JSON error`);
  ok(!r.body.includes(TOKEN.slice(4, 20)), `auth ${label}: no token in the error`);
}
eq(calls.length, 0, '401: no network call');

// Right token, but whose data is not (properly) named → 503, still no network.
for (const [label, over] of [
  ['user id unset', { JUBLIS_GYM_USER_ID: null }],
  ['user id not a uuid', { JUBLIS_GYM_USER_ID: 'harry' }],
  ['user id smuggling a filter', { JUBLIS_GYM_USER_ID: `${USER}&select=state` }],
  ['supabase url unset', { SUPABASE_URL: null }],
  ['service key unset', { SUPABASE_SERVICE_ROLE_KEY: null }],
]) {
  configure(over);
  const r = await run(ev());
  eq(r.statusCode, 503, `${label} → 503`);
  deq(body(r), { error: 'not configured' }, `${label}: JSON error`);
}
eq(calls.length, 0, '503 (not configured): no network call');

// Header names in either case (v1 events keep the case they were sent with).
configure();
eq((await run(ev('GET', { Authorization: `Bearer ${TOKEN}` }))).statusCode, 200, 'Authorization (capitalised) accepted');
eq((await run(ev('GET', { authorization: `bearer ${TOKEN}` }))).statusCode, 200, 'scheme is case-insensitive');
configure({ JUBLIS_GYM_TOKEN: `  ${TOKEN}\n` });
eq((await run(ev())).statusCode, 200, 'env token is trimmed');
calls.length = 0;

// Upstream failures → 500, never an empty week.
configure();
for (const [mode, label] of [['throw', 'unreachable'], ['status', 'non-2xx'], ['empty', 'no row']]) {
  upstream = mode;
  const r = await run(ev());
  eq(r.statusCode, 500, `${label} → 500`);
  ok(typeof body(r).error === 'string' && Object.keys(body(r)).length === 1, `${label}: JSON { error }`);
  ok(!r.body.includes(TOKEN), `${label}: no token`);
}
upstream = 'ok';
calls.length = 0;

// ── The one read ─────────────────────────────────────────────────────
const r200 = await run(ev());
eq(r200.statusCode, 200, 'GET with the token → 200');
eq(r200.headers['Cache-Control'], 'no-store', 'Cache-Control: no-store');
eq(r200.headers['Content-Type'], 'application/json', 'JSON');
ok(!('Access-Control-Allow-Origin' in r200.headers), 'no CORS: not for browsers');
eq(calls.length, 1, 'exactly one network call');
{
  const { url, init } = calls[0];
  eq(init.method, 'GET', 'it is a GET');
  ok(!init.body, 'no body sent');
  eq(init.redirect, 'error', 'redirects refused');
  const u = new URL(url);
  eq(`${u.origin}${u.pathname}`, `${SB}/rest/v1/user_data`, 'reads user_data');
  deq([...u.searchParams.keys()].sort(), ['id', 'select'], 'only id and select');
  eq(u.searchParams.get('id'), `eq.${USER}`, 'one row: the configured account');
  eq(u.searchParams.get('select'), 'lifts:state->lifts,rotation:state->rotation', 'two JSON paths, never the whole state');
  ok(!JSON.stringify(init.headers).includes(TOKEN), 'the JUBLIS token is not forwarded to Supabase');
  eq(init.headers.apikey, 'test-service-key', 'service key on apikey');
}
deq(STATE_KEYS, ['lifts', 'rotation'], 'STATE_KEYS');

// ── The shape: exact keys, nothing else ──────────────────────────────
const out = body(r200);
deq(Object.keys(out).sort(), ['asOf', 'block', 'groups', 'parts', 'v'], 'top-level keys');
eq(out.v, 1, 'v: 1');
eq(out.asOf, NOW.toISOString(), 'asOf: the ISO time');
deq(Object.keys(out.block).sort(), ['done', 'end', 'planned', 'start'], 'block keys');
ok(out.groups.length > 0 && out.parts.length > 0, 'groups and parts present inside a block');
for (const g of out.groups) {
  deq(Object.keys(g).sort(), ['done', 'group', 'hits', 'target'], `group ${g.group}: keys`);
  ok(GROUPS.includes(g.group), `${g.group} is one of Vantage's GROUPS`);
  ok(Number.isFinite(g.done) && Number.isFinite(g.target) && Number.isInteger(g.hits), `${g.group}: numbers`);
}
const PART_GROUP = Object.fromEntries(PARTS);
for (const p of out.parts) {
  deq(Object.keys(p).sort(), ['done', 'group', 'part', 'target'], `part ${p.part}: keys`);
  eq(PART_GROUP[p.part], p.group, `${p.part} is one of Vantage's PARTS, in its own group`);
  ok(Number.isFinite(p.done) && Number.isFinite(p.target), `${p.part}: numbers`);
}
for (const s of SENTINELS) ok(!r200.body.includes(s), `nothing of the state leaks: "${s}"`);
for (const word of ['changes', 'missed', 'label', 'belowStandard', 'twiceAWeek', 'why', 'e1RM', 'kg']) {
  ok(!r200.body.includes(word), `weekView's "${word}" is not copied out`);
}

// Even handed the WHOLE state, the shaper copies only the tally.
{
  const direct = JSON.stringify(gymWeekBody(FULL, NOW));
  for (const s of SENTINELS) ok(!direct.includes(s), `gymWeekBody(full state) leaks nothing: "${s}"`);
  deq(JSON.parse(direct), out, 'projected state and full state give the same answer');
}

// ── The numbers are the Lifts panel's ────────────────────────────────
{
  const today = trainingDayFor(FULL, '2026-10-14', 18);
  eq(today, '2026-10-14', 'an evening on a day block is that day');
  const v = weekView(FULL, today);
  const bp = blockProgress(FULL, today);
  deq(out.block, { start: v.start, end: v.end, done: bp.done.length, planned: bp.total }, 'block = weekView span + the panel\'s "N of M"');
  eq(out.block.start, '2026-10-11', 'block starts on its Push day');
  eq(out.block.done, 3, 'Push, Pull and Legs done');
  eq(out.block.planned, 5, 'five planned');
  deq(out.groups, v.groups.map(({ group, done, target, hits }) => ({ group, done, target, hits })), 'groups = weekView groups');
  deq(out.parts, v.parts.map(({ part, group, done, target }) => ({ part, group, done, target })), 'parts = weekView parts');
  ok(v.changes !== undefined && v.missed !== undefined, 'weekView does carry the fields left out');
  const shoulders = out.groups.find(g => g.group === 'Shoulders');
  ok(shoulders.done > 0 && shoulders.hits >= 1, 'the logged week shows on a group');
}

// ── Which day: London wall clock and the night shift ─────────────────
deq(londonClock(new Date('2026-07-14T23:30:00Z')), { iso: '2026-07-15', hour: 0 }, 'BST: 23:30 UTC is 00:30 the next day');
deq(londonClock(new Date('2026-12-09T23:30:00Z')), { iso: '2026-12-09', hour: 23 }, 'GMT: 23:30 UTC is 23:30');
deq(londonClock(new Date('2026-03-29T01:30:00Z')), { iso: '2026-03-29', hour: 2 }, 'the spring-forward hour');
// 03:30 BST on 10-04, after Night 1 (10-03): the Lifts tab files it under 10-03.
eq(trainingToday(FULL, new Date('2026-10-04T02:30:00Z')), '2026-10-03', 'before 09:00 after a night shift → the night\'s day');
eq(trainingToday(FULL, new Date('2026-10-04T09:30:00Z')), '2026-10-04', 'after 09:00 → the calendar day');
eq(trainingToday(FULL, new Date('2026-10-12T02:30:00Z')), '2026-10-12', 'early morning after a DAY shift keeps its date');
{
  const night = await run(ev(), new Date('2026-10-04T02:30:00Z'));
  const v = weekView(FULL, '2026-10-03');
  eq(body(night).block.start, v.start, 'the endpoint uses the rolled-back day');
}

// ── Outside a rota block ─────────────────────────────────────────────
{
  const r = await run(ev(), new Date('2026-01-05T12:00:00Z'));
  eq(weekView(FULL, '2026-01-05'), null, 'fixture: 2026-01-05 is outside the rota');
  eq(r.statusCode, 200, 'outside a block is still a 200');
  const b = body(r);
  deq({ ...b, asOf: null }, { v: 1, asOf: null, block: null, groups: [], parts: [] }, 'block null, lists empty');
}

// A row with neither key (no lifts, no rota yet) answers like the client would.
deq(stateFromRow({ lifts: null, rotation: null }), {}, 'null paths stay absent');
deq(stateFromRow({ lifts: { list: [] }, rotation: null }), { lifts: { list: [] } }, 'present paths kept as-is');

// ── The v2 entry, through the adapter ────────────────────────────────
{
  const src = readFileSync(join(here, '..', 'functions', 'gym-week.mjs'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  ok(!/\bpath\s*:/.test(src), 'no custom path: the URL stays /.netlify/functions/gym-week');
  ok(/^export default adapt\(handler\);$/m.test(src), 'default export is the adapted handler');
  const mod = await import('../functions/gym-week.mjs');
  deq(mod.config, { rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] } }, 'rate limit config');
  eq(mod.handler, undefined, 'no named handler export (stays v2)');
  const URL_ = 'https://vantagevision.netlify.app/.netlify/functions/gym-week';
  const good = await mod.default(new Request(URL_, { headers: { Authorization: `Bearer ${TOKEN}` } }), {});
  eq(good.status, 200, 'v2: 200 with the token');
  eq(good.headers.get('cache-control'), 'no-store', 'v2: no-store');
  const gb = await good.json();
  deq(Object.keys(gb).sort(), ['asOf', 'block', 'groups', 'parts', 'v'], 'v2: same top-level keys');
  const bad = await mod.default(new Request(URL_), {});
  eq(bad.status, 401, 'v2: 401 without the token');
  deq(await bad.json(), { error: 'unauthorized' }, 'v2: JSON error');
  const post = await mod.default(new Request(URL_, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: '{}' }), {});
  eq(post.status, 405, 'v2: POST → 405');
}

// ── Nothing writes ───────────────────────────────────────────────────
ok(calls.every(c => (c.init.method || 'GET') === 'GET'), 'every network call was a GET');
{
  const code = readFileSync(join(here, 'gymWeek.mjs'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  ok(!/\b(POST|PATCH|PUT|DELETE)\b/.test(code), 'no write method appears in the source');
  ok(!/mergeStateCAS|stateWrite|upsert|Prefer/.test(code), 'no write helper is used');
}
ok(logged.every(l => !l.includes(TOKEN) && !l.includes(TOKEN.slice(4, 20))), 'the token never reaches a log');

console.log(`✓ gym-week — ${n} checks`);
