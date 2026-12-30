// Run: node netlify/lib/recompute.test.mjs
//
// The server's side of the rating, on a pretend database: what an account's
// numbers do on the day the rules change, that the app and the server say
// the same, that a prestige is safe from a recompute it crosses, and that no
// league pays for the change. The SQL that cuts the evidence out of the real
// database has its own test (scripts/rating-facts/test.mjs, needs Postgres).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { adoptRating } from '../../src/lib/ratings/adopt.js';
import { RULES_MARK as MARK, addDays, dayOf, cleanClimb, climbNumbers } from '../../src/lib/ratings/rules.js';
import { ratingsFromPoints, derivePoints as clientPoints } from '../../src/lib/ratings/derive.js';
const require = createRequire(import.meta.url);
const Rc = require('./recompute.js');
const { FORMULA_EPOCH_ISO } = require('./ratingsEpoch.js');
const step = require('./ratingStep.js');

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const DAY = 86_400_000, HOUR = 3_600_000;
const realNow = Date.now, realFetch = globalThis.fetch;
let NOW = Date.parse(FORMULA_EPOCH_ISO) + 14 * HOUR;             // two in the afternoon on ship day
Date.now = () => NOW;
const today = () => dayOf(NOW), day = i => addDays(today(), -i), ms = i => NOW - i * DAY;
const env = { supabaseUrl: 'https://p.supabase.co', serviceKey: 'sb_secret_x' };
const IDS = ['brain', 'fitness', 'social', 'ovr'];

/* ── The pretend database ── */
const db = { installed: true, broken: false, people: new Map(), log: [], groups: [], members: [], weeks: [], snaps: [], grants: [] };
const res = (body, status = 200, headers = {}) => ({ ok: status < 300, status, headers: { get: k => headers[k] ?? null }, json: async () => JSON.parse(JSON.stringify(body)), text: async () => JSON.stringify(body) });
function person(id, S, p = {}) {
  const x = { id, S, created: ms(200), friends: [], food: [], two: [], weeks: [], onTarget: 0, ...p };
  x.profile = { id, prestige: 0, prestige_baseline: {}, prestiged_at: null, ratings: {}, ratings_ovr: 1, ratings_computed_at: null, last_active_at: new Date(ms(1)).toISOString(), rating_climb: null, leaderboard_optin: true, ...(p.profile || {}) };
  db.people.set(id, x);
  return x;
}
/** What the old build would have on the profile: worked out by the old rules a moment ago. */
function oldRated(x, at = NOW - HOUR) {
  const r = Rc.deriveRatings(x.S, x.friends.length, x.profile.prestige_baseline, x.onTarget, new Date(x.created).toISOString());
  Object.assign(x.profile, { ratings: r, ratings_ovr: r.ovr, ratings_computed_at: new Date(at).toISOString() });
  return x;
}
const facts = x => ({
  v: 1, since: addDays(x.profile.rating_climb?.from || (x.profile.prestiged_at ? dayOf(Date.parse(x.profile.prestiged_at)) : dayOf(x.created)), -10),
  created_at: new Date(x.created).toISOString(), friend_count: x.friends.length, macro_days: x.onTarget,
  profile: Object.fromEntries(['prestige', 'prestige_baseline', 'prestiged_at', 'ratings', 'ratings_ovr', 'ratings_computed_at', 'last_active_at', 'rating_climb'].map(k => [k, x.profile[k]])),
  food: x.food, friends: x.friends, weeks: x.weeks, two: x.two, state: x.S,
});
let onPatch = null;                                            // something that happens between a read and the write
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url), q = u.searchParams, method = init.method || 'GET', path = u.pathname.replace('/rest/v1/', '');
  db.log.push(`${method} ${path}`);
  if (path === '/auth/v1/user') return res({ id: (init.headers.Authorization || '').replace('Bearer ', ''), created_at: new Date(db.people.get((init.headers.Authorization || '').replace('Bearer ', ''))?.created || 0).toISOString() });
  if (path === 'rpc/rating_facts') {
    if (db.broken) return res({ message: 'timeout' }, 500);
    if (!db.installed) return res({ code: 'PGRST202', message: 'Could not find the function public.rating_facts(p_user) in the schema cache' }, 404);
    const x = db.people.get(JSON.parse(init.body).p_user);
    return res(x.noProfile ? { ...facts(x), profile: null } : facts(x));
  }
  if (path === 'user_data') { const x = db.people.get(q.get('id').slice(3)); return res([Object.fromEntries(Rc.RATING_STATE_KEYS.map(k => [k, x.S[k] ?? null]))]); }
  if (path === 'friendships') { const id = /requester_id\.eq\.([^,)]+)/.exec(q.get('or'))[1]; return res(db.people.get(id).friends.map(() => ({ requester_id: id }))); }
  if (path === 'nutrition_macros') return res([{ daily_goal: 2000 }]);
  if (path === 'nutrition_daily_summary') return res([], 200, { 'content-range': `0-0/${db.people.get(q.get('user_id').slice(3)).onTarget}` });
  if (path === 'league_weeks') { if (method === 'POST') { db.weeks.push(...JSON.parse(init.body)); return res(null, 201); } return res([]); }
  if (path === 'groups') return res(method === 'PATCH' ? null : db.groups);
  if (path === 'group_members') return res(db.members);
  if (path === 'coin_grants') { db.grants.push(...JSON.parse(init.body)); return res(null, 201); }
  if (path === 'rating_snapshots') {
    if (method === 'POST') { db.snaps.push(...JSON.parse(init.body).map(r => ({ ...r, snapshotted_at: new Date(NOW).toISOString() }))); return res(null, 201); }
    const since = Math.max(...q.getAll('snapshotted_at').map(v => Date.parse(v.replace('gte.', ''))));
    return res(db.snaps.filter(r => Date.parse(r.snapshotted_at) >= since).sort((a, b) => Date.parse(a.snapshotted_at) - Date.parse(b.snapshotted_at)));
  }
  if (path === 'profiles') {
    const sel = q.get('select') || '';
    if (sel.includes('rating_climb') && !db.installed) return res({ code: '42703' }, 400);
    if (method === 'PATCH') {
      onPatch?.(); onPatch = null;
      const x = db.people.get(q.get('id').slice(3)), p = x.profile, body = JSON.parse(init.body);
      if (q.get('rating_climb') === 'is.null' && p.rating_climb != null) return res([]);
      const at = q.get('rating_climb->>at');
      if (at && at !== `eq.${p.rating_climb?.at}`) return res([]);
      if (q.get('prestige') && q.get('prestige') !== `eq.${p.prestige}`) return res([]);
      Object.assign(p, body);
      return res([{ id: x.id }]);
    }
    const shape = p => Object.fromEntries(sel.split(',').filter(Boolean).map(c => (c.startsWith('step:') ? ['step', p.rating_climb?.step ?? null] : [c, p[c] ?? null])));
    const id = q.get('id');
    if (id?.startsWith('eq.')) return res([shape(db.people.get(id.slice(3)).profile)]);
    if (id?.startsWith('in.')) return res(id.slice(4, -1).split(',').map(i => shape(db.people.get(i).profile)));
    return res([...db.people.values()].filter(x => !x.noProfile).map(x => shape(x.profile)));
  }
  throw new Error(`unexpected ${method} ${url}`);
};
const reset = () => { db.people.clear(); db.log.length = 0; Object.assign(db, { installed: true, broken: false, groups: [], members: [], weeks: [], snaps: [], grants: [] }); step.forget(); };
const ask = (x, opts = {}) => { db.log.length = 0; return Rc.recomputeUser(x.id, env, { own: true, createdAt: new Date(x.created).toISOString(), ...opts }); };

/* ── People ── */
const logs = (id, from, to, every = 1) => Object.fromEntries(Array.from({ length: from - to + 1 }, (_, i) => i).filter(i => i % every === 0).map(i => [day(to + i), { [id]: true }]));
const merge = (...m) => { const o = {}; for (const x of m) for (const [k, v] of Object.entries(x)) o[k] = { ...(o[k] || {}), ...v }; return o; };
const T = (id, category) => ({ id, name: id, type: 'boolean', category });
/** The seven kinds in the report, and the awkward ones: past 99 in a number, just prestiged, one that never did a thing. */
const spread = () => [
  person('owner', { trackers: [T('gym', 'fitness'), T('protein', 'fitness')], logs: logs('gym', 180, 0, 2), habits: [{ id: 'h', startTime: ms(20), addedAt: ms(150), runs: [{ start: ms(150), end: ms(20) }] }], calendarEvents: { [day(3)]: [{ id: 'e', createdAt: ms(9) }, { id: 'f', createdAt: ms(30) }] } }, { food: [day(1), day(2), day(5)], friends: [day(190), day(150)], two: [day(4)], profile: { prestige: 1, prestiged_at: new Date(ms(62)).toISOString(), prestige_baseline: { brain: 2, fitness: 60, social: 9 } } }),
  person('general', { trackers: [T('read', 'general'), T('walk')], logs: logs('read', 85, 45) }),
  person('starter', { trackers: [T('gym', 'fitness')], logs: logs('gym', 90, 0, 6) }, { friends: [day(60), day(50)], two: [day(40), day(12)] }),
  person('friendly', { trackers: [T('gym', 'fitness')], logs: logs('gym', 100, 0, 11) }, { friends: [day(100), day(90), day(60), day(30)], two: Array.from({ length: 30 }, (_, i) => day(i * 2)) }),
  person('brain', { trackers: [T('read', 'brain')], logs: logs('read', 40, 37), brainScore: { result: 120 }, visions: { 'check-brain': { unlockedAt: new Date(ms(40)).toISOString() } } }),
  person('fresh', { trackers: [T('gym', 'fitness')], logs: logs('gym', 8, 0, 3) }, { created: ms(10), onTarget: 5, food: [day(1), day(3)] }),
  person('gone', { trackers: [T('gym', 'fitness')], logs: logs('gym', 180, 92, 4) }, { profile: { last_active_at: null } }),
  person('nothing', {}),
  person('full', { trackers: [T('gym', 'fitness'), T('run', 'fitness'), T('lift', 'fitness'), T('row', 'fitness')], logs: merge(...['gym', 'run', 'lift', 'row'].map(t => logs(t, 199, 0))) }),
  person('allround', { trackers: ['brain', 'fitness', 'social'].map(c => T(c, c)), logs: merge(...['brain', 'fitness', 'social'].map(c => logs(c, 70, 0))), achievements: [1, 2, 3, 4].map(i => ({ id: 'a' + i, category: 'social', completed: true, createdAt: ms(60 + i), completedAt: ms(30 + i) })) }, { friends: Array(20).fill(day(90)) }),
  person('prestiged', { trackers: [T('gym', 'fitness')], logs: logs('gym', 150, 0) }, { profile: { prestige: 2, prestiged_at: null, prestige_baseline: { brain: 0, fitness: 150, social: 20 } } }),
];

// ── Before the SQL is run: the old rules, said so, and nothing new written ──
{
  reset(); db.installed = false;
  for (const x of spread()) {
    const r = await ask(x);
    eq(r.climb, null, `${x.id}: no climb says the old rules are on`);
    const want = Rc.deriveRatings(x.S, x.friends.length, x.profile.prestige_baseline, x.onTarget, new Date(x.created).toISOString());
    eq(r.ratings, want, `${x.id}: the old number`);
    eq(x.profile.ratings, want, `${x.id}: written as the old build writes it`);
    eq(x.profile.rating_climb, null, `${x.id}: nothing about a climb is written`);
    const app = adoptRating({ ...x.S, ratings: { ovr: 1 } }, { ...r, climb: null });
    eq(app.ratingClimb, undefined, `${x.id}: and the app keeps to the old rules with it`);
    eq(app.ratings.ovr, r.ratings.ovr);
  }
}

// ── A bad minute at the database is not "the old rules" ──
{
  reset(); db.broken = true;
  const x = spread()[0], before = JSON.stringify(x.profile);
  await assert.rejects(ask(x), /rating facts read 500/); n++;
  eq(JSON.stringify(x.profile), before, 'nothing written');
}

// ── The day the rules change: nobody goes down ──
{
  for (const shown of ['fresh', 'stale-high', 'never']) {
    reset();
    for (const x of spread()) {
      if (shown !== 'never') oldRated(x);
      // The boards show the last number written, which the old thirty-day form may have worn away since.
      if (shown === 'stale-high' && x.profile.ratings.ovr > 1) Object.assign(x.profile, { ratings: { ...x.profile.ratings, social: 40 }, ratings_ovr: Math.min(99, x.profile.ratings_ovr + 6) });
      const old = Rc.deriveRatings(x.S, x.friends.length, x.profile.prestige_baseline, x.onTarget, new Date(x.created).toISOString());
      const was = { ...old }; if (shown !== 'never') for (const k of IDS) was[k] = Math.max(old[k], k === 'ovr' ? x.profile.ratings_ovr : x.profile.ratings[k]);
      const r = await ask(x);
      for (const k of IDS) ok(r.ratings[k] >= was[k], `${shown} · ${x.id}: ${k} went from ${was[k]} to ${r.ratings[k]}`);
      eq(r.ratings.finance, 1);
      ok(r.climb && r.climb.from === day(1), `${x.id}: counts from yesterday on`);
      eq(x.profile.ratings.rules, MARK, 'the profile says which rules made it');
      eq(x.profile.ratings_ovr, r.ratings.ovr);
      eq(Object.keys(x.profile.rating_climb).sort(), ['at', 'extra', 'from', 'start', 'step', 'v'], 'and no list of anybody’s days');
      eq(x.profile.rating_climb.step.by, r.ratings.ovr - was.ovr, `${x.id}: the step is written down`);
      eq(db.log, ['POST rpc/rating_facts', 'GET user_data', 'PATCH profiles'], 'one read more than usual, once');
      // Asked again a minute later: the same number, one read and one write.
      const again = await ask(x);
      eq(again.ratings, r.ratings, `${x.id}: and it stays`);
      eq(db.log, ['POST rpc/rating_facts', 'PATCH profiles'], 'one light call');
    }
    ok(db.people.get('full').profile.rating_climb.extra >= 0);
  }
  // The leap is held: a year of use does not hand anyone a prestige.
  reset(); const g = await ask(oldRated(spread()[1]));
  eq([g.ratings.brain, g.ratings.ovr], [23, 16], 'forty days of ticks nobody counted: fifteen points, 23, not 48');
}

// ── Set by hand is not earned ──
for (const hand of [{ hand: true }, { computedAt: 'x' }]) {
  reset();
  const x = oldRated(spread()[4]);
  Object.assign(x.profile, { ratings: { brain: 90, finance: 1, fitness: 90, social: 90, ovr: 95, ...hand }, ratings_ovr: 95 });
  const r = await ask(x);
  ok(r.ratings.ovr < 30, `a number typed into the admin box is not kept (${r.ratings.ovr})`);
}

// ── A new account starts from nothing, with none of the old day-one points ──
{
  reset();
  const x = person('new', { trackers: [T('t1', 'fitness')], logs: { [today()]: { t1: true } }, brainScore: { result: 130 }, visions: { 'check-brain': { unlockedAt: new Date(NOW).toISOString() } } }, { created: Date.parse(FORMULA_EPOCH_ISO) + HOUR });
  const r = await ask(x);
  eq(r.climb.start, { brain: 0, fitness: 0, social: 0 });
  eq([r.ratings.brain, r.ratings.fitness, r.ratings.social], [3, 3, 1], 'one Health tick: two thirds of a day each');
  eq(x.profile.rating_climb.step, undefined, 'and no step to take off');
  // Before the profile row exists there is nowhere to keep it; the answer is the same.
  x.noProfile = true; x.profile.rating_climb = null; x.profile.ratings_computed_at = null;
  eq((await ask(x)).ratings, r.ratings);
  ok(!db.log.includes('PATCH profiles'));
}

// ── The app and the server say the same ──
{
  reset();
  for (const x of spread()) {
    const r = await ask(oldRated(x));
    const app = adoptRating({ ...x.S, ratings: { ovr: 1 }, coins: 5 }, r, NOW);
    eq(IDS.map(k => app.ratings[k]), IDS.map(k => r.ratings[k]), `${x.id}: app and boards`);
    eq(app.coins, 5);
    eq(adoptRating(app, r, NOW), app, 'told twice, saved once');
    ok(adoptRating(app, r, NOW) === app, 'by identity');
    // A tick made since the server read the save is not taken away again.
    const ticked = { ...app, trackers: [T('new', 'brain')], logs: { ...(x.S.logs || {}), [addDays(today(), 1)]: { new: true } } };
    ok(adoptRating(ticked, r, NOW).ratings.brain >= r.ratings.brain);
  }
  const back = adoptRating({ ratingClimb: cleanClimb({ v: 1, from: day(9), start: {} }), ratings: { ovr: 40 } }, { ratings: { brain: 1, finance: 1, fitness: 9, social: 1, ovr: 7 } });
  eq([back.ratingClimb, back.ratings.ovr], [null, 7], 'an answer with no climb puts the app back on the old rules');
}

// ── Prestige ──
{
  reset();
  const prestige = require('../functions/prestige-up.js').handler;
  process.env.SUPABASE_URL = env.supabaseUrl; process.env.SUPABASE_SECRET_KEY = env.serviceKey;
  const up = async x => { const r = await prestige({ httpMethod: 'POST', headers: { authorization: `Bearer ${x.id}` } }); return { status: r.statusCode, ...JSON.parse(r.body) }; };
  const low = oldRated(person('low', { trackers: [T('gym', 'fitness')], logs: logs('gym', 20, 0) }));
  const no = await up(low);
  eq([no.status, low.profile.prestige], [400, 0], 'not before 99');
  eq(low.profile.ratings.rules, MARK, 'and the honest number is kept');

  const all = ['brain', 'fitness', 'social'].map(c => T(c, c));
  const top = person('top', { trackers: all, logs: merge(...['brain', 'fitness', 'social'].map(c => logs(c, 130, 0))) }, { food: Array.from({ length: 130 }, (_, i) => day(i)), two: Array.from({ length: 130 }, (_, i) => day(i)), friends: [day(100)] });
  top.profile.rating_climb = { v: 1, at: new Date(ms(131)).toISOString(), from: day(131), start: { brain: 0, fitness: 0, social: 0 }, extra: 0, step: { at: new Date(ms(3)).toISOString(), by: 9 } };
  Object.assign(top.profile, { ratings: { rules: MARK, brain: 99, fitness: 99, social: 99, ovr: 99 }, ratings_ovr: 99, ratings_computed_at: new Date(ms(1)).toISOString() });
  const S0 = JSON.stringify(top.S);
  const yes = await up(top);
  eq([yes.status, yes.prestige, top.profile.prestige], [200, 1, 1]);
  eq(IDS.map(k => yes.ratings[k]), [1, 1, 1, 1], 'the climb starts from the floor');
  eq([yes.climb.from, top.profile.rating_climb.from], [today(), today()], 'today belongs to the last one');
  eq(top.profile.prestiged_at, top.profile.rating_climb.at, 'both say the same moment');
  eq(top.profile.rating_climb.step.by, 9, 'the step stays on record for the week it is in');
  eq(JSON.stringify(top.S), S0, 'nothing of theirs is touched');
  eq(yes.baseline, Rc.derivePoints(top.S, 1, 0, new Date(top.created).toISOString()), 'the old rules’ baseline is still kept');
  eq(ratingsFromPoints(clientPoints(top.S, { friendCount: 1, createdAt: top.created }), top.profile.prestige_baseline).ovr, 1, 'so the build before this one also starts it from the floor');
  const app = adoptRating({ ...top.S, prestige: 0, ratings: { ovr: 99 } }, yes, NOW);
  eq([app.prestige, app.ratings.ovr, app.ratingClimb.from], [1, 1, today()], 'and the app follows at once');
  NOW += 2 * DAY; top.S.logs[today()] = { brain: true };
  const next = await ask(top);
  ok(next.ratings.brain > 1 && next.ratings.brain < 5, `a day or two on, it is climbing again (${next.ratings.brain})`);
  NOW -= 2 * DAY; delete top.S.logs[addDays(today(), 2)];
}

// ── A recompute that crosses a prestige does not put the old climb back ──
{
  reset();
  const x = oldRated(spread()[0]);
  await ask(x);
  onPatch = () => { Object.assign(x.profile, { prestige: 2, rating_climb: { v: 1, at: new Date(NOW).toISOString() + 'x', from: today(), start: {}, extra: 0 } }); x.profile.rating_climb.at = new Date(NOW + 5).toISOString(); };
  const r = await ask(x);
  eq(r.ratings.ovr, 1, 'it read again and found the new climb');
  eq([x.profile.rating_climb.from, x.profile.ratings_ovr], [today(), 1]);
}

// ── Off and on again: an old build in between ──
{
  reset();
  const x = oldRated(spread()[0]);
  await ask(x);
  const before = { ...x.profile.ratings };
  oldRated(x, NOW);                                             // the old build answers for a while: no mark
  Object.assign(x.profile, { ratings: { ...x.profile.ratings, fitness: before.fitness + 7 }, ratings_ovr: before.ovr + 4 });
  const r = await ask(x);
  ok(r.ratings.fitness >= before.fitness + 7 && r.ratings.ovr >= before.ovr + 4 && r.ratings.brain >= before.brain, 'nobody goes down the second time either');
  // And one who prestiged under it starts from there.
  const y = oldRated(person('y', { trackers: [T('gym', 'fitness')], logs: logs('gym', 150, 0) }));
  await ask(y);
  Object.assign(y.profile, { prestige: 1, prestiged_at: new Date(NOW + 1000).toISOString(), prestige_baseline: Rc.derivePoints(y.S, 0, 0, new Date(y.created).toISOString()) });
  oldRated(y, NOW + 2000);
  NOW += HOUR;
  const z = await ask(y);
  ok(z.ratings.ovr <= 3, `a prestige taken in the old build is a prestige (${z.ratings.ovr})`);
  NOW -= HOUR;
}

// ── The night job moves over whoever has not opened the app ──
{
  reset();
  process.env.CRON_SECRET = 'c'.repeat(40);
  const people = spread().map(x => oldRated(x, NOW - HOUR));     // computed on ship day, before the deploy: the date alone cannot tell
  const snap = require('../functions/snapshot-ratings.js').handler;
  const run = async () => { db.snaps.length = 0; const r = await snap({ httpMethod: 'POST', headers: { 'x-cron-secret': process.env.CRON_SECRET, authorization: `Bearer ${process.env.CRON_SECRET}` }, queryStringParameters: { secret: process.env.CRON_SECRET }, body: '{"next_run":"x"}' }); return JSON.parse(r.body); };
  db.installed = false;
  let out = await run();
  ok(out.ok, JSON.stringify(out));
  eq(db.snaps.length, people.length);
  ok(people.every(x => !x.profile.rating_climb), 'nobody moves while the SQL is not in');
  eq(db.snaps.find(s => s.user_id === 'gone').ovr, people.find(x => x.id === 'gone').profile.ratings_ovr);
  db.installed = true; step.forget();
  out = await run();
  ok(people.every(x => x.profile.ratings.rules === MARK && x.profile.rating_climb), 'and everyone does the night after it is');
  ok(db.snaps.every(s => s.ovr === db.people.get(s.user_id).profile.ratings_ovr && s.finance === 1), 'each snapshot is by the new rules, in the columns it always had');
  db.log.length = 0; await run();
  ok(!db.log.includes('POST rpc/rating_facts'), 'the night after, nothing is worked out again');
}

// ── A state saved wrong still moves over, and keeps its number ──
// The old rules trust a state's shape and threw on these: a 500 for that
// account at every try, for good.
{
  const said = console.warn; console.warn = () => {};
  const gym = { id: 'gym', type: 'boolean', category: 'fitness' };
  for (const [what, S] of Object.entries({
    'trackers that are not a list': { trackers: { 0: gym }, logs: { [day(1)]: { gym: true } } },
    'goals that are not a list': { trackers: [gym], achievements: { a: 1 }, logs: { [day(1)]: { gym: true } } },
    'a list where a value should be': { trackers: [gym, { id: ['x'], dailyGoal: { a: 1 } }, null, 'x'], achievements: [{ completed: true, completedAt: { toString: 1 } }], logs: { [day(1)]: { gym: true } } },
    'a run in the year 287,000': { trackers: { 0: gym }, habits: [{ id: 'h', runs: [{ start: 9e15, end: 9.1e15 }] }] },
  })) {
    reset();
    const x = person('odd', S, { profile: { ratings: { brain: 5, finance: 1, fitness: 40, social: 3, ovr: 30 }, ratings_ovr: 30, ratings_computed_at: new Date(NOW - HOUR).toISOString() } });
    const r = await ask(x);
    ok(r.ratings.fitness >= 40 && r.ratings.ovr >= 30, `${what}: the number people were seeing stands (${JSON.stringify(r.ratings)})`);
    eq(x.profile.ratings.rules, MARK, `${what}: moved over`);
  }
  console.warn = said;
  // But a state that could not be fetched is not a state with nothing in it.
  reset();
  const x = oldRated(person('later', { trackers: [gym] })), before = JSON.stringify(x.profile), real = globalThis.fetch;
  globalThis.fetch = async (url, init) => (/user_data/.test(url) ? res({ message: 'busy' }, 503) : real(url, init));
  await assert.rejects(ask(x)); n++;
  globalThis.fetch = real;
  eq(JSON.stringify(x.profile), before, 'nothing is written on a failed read');
}

// ── A tracker's target changed: the server and the app agree, before the move, at it and after ──
// And the same for one removed, one whose auto-fill bar moved, and a habit's budget.
{
  const { removeTracker } = await import('../../src/lib/trackers/past.js');
  const { setAutoRule } = await import('../../src/lib/trackers/autoLog.js');
  const { setBudget } = await import('../../src/lib/habits/cutdown.js');
  const [y, m, dd] = today().split('-').map(Number), noonHere = new Date(y, m - 1, dd, 12);   // today by UTC, wherever this runs
  const days28 = f => Object.fromEntries(Array.from({ length: 28 }, (_, i) => [day(i + 1), f(day(i + 1))]));
  const missed = { trackers: [{ id: 's', name: 'Steps', type: 'number', category: 'fitness', dailyGoal: 10000 }], logs: days28(() => ({ s: 8500 })) };
  const auto = { trackers: [{ id: 'a', name: 'Walk', type: 'boolean', category: 'fitness', auto: { source: 'steps', threshold: 8000 } }], logs: days28(() => ({ a: true })), logsAuto: days28(() => ({ a: 'steps' })), burnLog: days28(k => [{ id: 'ah-' + k, label: '8,500 steps', steps: 8500, kcal: 0 }]) };
  const cut = { habits: [{ id: 'h', kind: 'cut', startTime: ms(40), addedAt: ms(40), budget: { max: 3, per: 'week' }, budgetSince: day(39), useDays: Array.from({ length: 38 }, (_, i) => day(i + 1)).filter((_, i) => i % 7 < 3) }] };
  for (const [what, S, change, oldRulesToo] of [
    ['a tracker removed', missed, x => removeTracker(x, 's', NOW), false],       // the old rules never counted a removed one's days
    ['an auto-fill bar raised', auto, x => setAutoRule(x, 'a', { source: 'steps', threshold: 10000 }, { now: noonHere }), true],
    ['an auto-fill rule switched off', auto, x => setAutoRule(x, 'a', null, { now: noonHere }), true],
    ['a stricter budget', cut, x => ({ ...x, habits: x.habits.map(h => setBudget(h, { max: 1, per: 'week' }, noonHere.getTime())) }), true],
  ]) {
    reset();
    const x = person('p', S), was = (await ask(x)).ratings;
    x.S = change(S);
    const now = await ask(x), app = adoptRating({ ...x.S, ratings: { ovr: 1 } }, now, NOW);
    eq([now.ratings, climbNumbers(app, app.ratingClimb).ovr], [was, was.ovr], `${what}: the board and the app stay where they were`);
    if (!oldRulesToo) continue;
    reset();
    eq((await ask(person('p', change(S)))).ratings, was, `${what}: before the account moved over`);
    reset(); db.installed = false;
    const y = person('p', S), before = (await ask(y)).ratings;
    y.S = change(S);
    eq((await ask(y)).ratings, before, `${what}: under the old rules`);
  }
}
{
  const { editTracker } = await import('../../src/lib/trackers/edit.js');
  const steps = { id: 's', name: 'Steps', type: 'number', category: 'fitness', dailyGoal: 8000, weeklyTarget: 5 };
  const S = { trackers: [steps], logs: Object.fromEntries(Array.from({ length: 28 }, (_, i) => [day(i + 1), { s: 8500 }])) };
  const change = (g, from = S) => editTracker(from, 's', { dailyGoal: g }, { today: today() });
  for (const [what, from, to] of [['raised', S, change('10000')], ['lowered', { ...S, trackers: [{ ...steps, dailyGoal: 10000 }] }, change('8000', { ...S, trackers: [{ ...steps, dailyGoal: 10000 }] })]]) {
    // Moved over first, then changed; and changed first, then moved over.
    reset();
    const x = person('walker', from), was = (await ask(x)).ratings;
    x.S = to;
    const now = await ask(x);
    eq(now.ratings, was, `${what}: the number on the board does not move`);
    const app = adoptRating({ ...to, ratings: { ovr: 1 } }, now, NOW);
    eq(climbNumbers(app, app.ratingClimb).ovr, now.ratings.ovr, `${what}: and the app has the same`);
    reset();
    eq((await ask(person('walker', to))).ratings, was, `${what}: nor when it was changed before the move`);
    // The rules that are live until the SQL is run.
    reset(); db.installed = false;
    const y = person('walker', from), before = (await ask(y)).ratings;
    y.S = to;
    eq((await ask(y)).ratings, before, `${what}: nor under the old rules`);
  }
}

// ── One account cannot hold up the night, or a board ──
{
  reset();
  const snap = require('../functions/snapshot-ratings.js').handler;
  const night = async () => { db.snaps.length = 0; const r = await snap({ httpMethod: 'POST', headers: {}, body: '{"next_run":"x"}' }); return JSON.parse(r.body); };
  const people = spread().map(x => oldRated(x, NOW - HOUR));
  // Twelve thousand budget habits from 1990, and a day with thousands of cells and entries: 29.9 s before.
  const many = (k, f) => Array.from({ length: k }, (_, i) => f(i));
  const heavy = oldRated(person('hostile', {
    trackers: many(5000, i => ({ id: 't' + i, type: 'number', category: 'fitness' })),
    logs: { [day(1)]: Object.fromEntries(many(5000, i => ['t' + i, 5])) }, logsAuto: { [day(1)]: Object.fromEntries(many(5000, i => ['t' + i, 'steps'])) },
    burnLog: { [day(1)]: many(5000, i => ({ id: 'a' + i, label: '1 steps', kcal: 0 })) },
    habits: many(12000, i => ({ id: 'h' + i, kind: 'cut', startTime: 1, addedAt: 1, budgetSince: '1990-01-01', budget: { max: 1, per: 'week' }, useDays: [] })),
  }), NOW - HOUR);
  const t0 = performance.now();
  const out = await night();
  const took = performance.now() - t0;
  ok(took < 5000, `a hostile account cost the night ${Math.round(took)} ms`);
  eq(out.written, people.length + 1);
  eq(heavy.profile.ratings.rules, MARK, 'and is worked out itself, on what may be read of it');

  // One that throws, one the database refuses, one that never answers: everybody else has a row.
  reset();
  const others = spread().map(x => oldRated(x, NOW - HOUR));
  const bad = oldRated(person('broken', {}), NOW - HOUR), gone = oldRated(person('deleted', {}), NOW - HOUR), done = oldRated(person('ready', {}));
  Object.assign(done.profile, { ratings: { ...done.profile.ratings, rules: MARK } });
  const real = globalThis.fetch; const order = [];
  globalThis.fetch = async (url, init = {}) => {
    if (url.includes('rating_facts') && init.body.includes('broken')) return res({ message: 'boom' }, 500);
    if (url.includes('rating_snapshots') && init.method === 'POST') { order.push(init.body.includes('ready') ? 'ready' : 'late'); if (init.body.includes('deleted')) return res({ code: '23503' }, 409); }
    return real(url, init);
  };
  const r = await night();
  globalThis.fetch = real;
  eq([r.ok, r.written, r.skipped], [true, others.length + 1, 2]);
  eq(db.snaps.map(x => x.user_id).sort(), [...others.map(x => x.id), 'ready'].sort(), 'the two are missing and nobody else');
  eq(order[0], 'ready', 'who was ready is written before anyone is worked out');
  ok(!bad.profile.rating_climb && gone.profile.rating_climb);

  // The time limits themselves.
  const rows = many(6, i => ({ id: 'p' + i, ratings: {}, ratings_ovr: 5, ratings_computed_at: null }));
  const t1 = performance.now();
  await Rc.refreshOldFormula(rows, env, { eachMs: 60, budgetMs: 1000, recompute: async id => { if (id === 'p2') return new Promise(() => {}); if (id === 'p3') throw new Error('no'); return { ratings: { ovr: 9 }, computedAt: new Date(NOW).toISOString(), climb: {} }; } });
  ok(performance.now() - t1 < 1000, 'one that never answers is left behind');
  eq(rows.map(p => p.ratings_ovr), [9, 9, 5, 5, 9, 9], 'with the number it had, as is one that fails');
}

// ── No league pays for the change ──
{
  reset();
  const settle = require('../functions/settle-leagues.js').handler;
  const monday = Date.parse(`${addDays(today(), -((new Date(NOW).getUTCDay() + 6) % 7))}T00:00:00Z`);
  const [a, b] = [spread()[0], person('b', { trackers: [T('read', 'brain')], logs: logs('read', 60, 0) })].map(x => oldRated(x));
  // Three in the morning on ship day, by the old rules: later than the epoch, and still the wrong ruler.
  const dawn = Date.parse(FORMULA_EPOCH_ISO) + 3 * HOUR;
  for (const x of [a, b]) db.snaps.push({ user_id: x.id, ovr: x.profile.ratings_ovr, brain: x.profile.ratings.brain, finance: 1, fitness: x.profile.ratings.fitness, social: x.profile.ratings.social, snapshotted_at: new Date(dawn).toISOString() });
  for (const x of [a, b]) await ask(x);
  ok(a.profile.ratings_ovr - db.snaps[0].ovr >= 5, `the owner’s number did step (${db.snaps[0].ovr} to ${a.profile.ratings_ovr})`);
  db.groups = [{ id: 'g', name: 'g', division: 10, created_at: new Date(ms(100)).toISOString() }];
  db.members = [a, b].map(x => ({ group_id: 'g', user_id: x.id, joined_at: new Date(ms(100)).toISOString() }));
  const keep = NOW; NOW = monday + 7 * DAY + 5 * 60_000;
  const run = async () => { db.grants.length = 0; db.weeks.length = 0; const r = await settle({ httpMethod: 'POST', headers: { 'x-cron-secret': process.env.CRON_SECRET, authorization: `Bearer ${process.env.CRON_SECRET}` }, body: '{"next_run":"x"}' }); return { status: r.statusCode, ...JSON.parse(r.body) }; };
  let out = await run();
  ok(out.ok, JSON.stringify(out));
  eq([db.weeks[0].score, db.grants], [0, []], 'a week with only the change in it is worth nothing');
  a.profile.ratings_ovr += 3;
  out = await run();
  eq([db.weeks[0].score, db.grants.map(g => [g.user_id, g.amount])], [3, [['owner', 300]]], 'and what was climbed on top still counts');
  NOW = keep;
}

// ── How the functions are bundled ──
{
  eq(Rc.RULES_MARK, MARK, 'the mark is the same on both sides');
  // A CommonJS function that works a rating out must be bundled with esbuild,
  // or Lambda cannot load the rules file (netlify.toml says why). Nothing
  // else would say so before the first person's rating failed.
  const dir = new URL('../functions/', import.meta.url), toml = readFileSync(new URL('../../netlify.toml', import.meta.url), 'utf8');
  const need = readdirSync(dir).filter(f => f.endsWith('.js') && /require\('\.\.\/lib\/recompute'\)/.test(readFileSync(new URL(f, dir), 'utf8'))).map(f => f.slice(0, -3));
  eq(need.sort(), ['prestige-up', 'recompute-ratings', 'snapshot-ratings']);
  for (const f of need) {
    const block = (toml.split(`[functions."${f}"]`)[1] || '').split(/^\[/m)[0];
    ok(/^\s*node_bundler\s*=\s*"esbuild"/m.test(block), `netlify.toml: [functions."${f}"] needs node_bundler = "esbuild"`);
  }
}

Date.now = realNow; globalThis.fetch = realFetch;
console.log(`recompute (the rating on the server): ${n} checks passed`);
