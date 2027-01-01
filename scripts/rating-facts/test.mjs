/**
 * Dry-run supabase/rating_climb_2026_12.sql on a throwaway local Postgres 16.
 *
 *   node scripts/rating-facts/test.mjs
 *
 * The rules live in one file both sides run (src/lib/ratings/rules.js), but
 * the server is handed a slimmed state that SQL cut down. So the one thing
 * that could make the board disagree with the app is SQL that drops something
 * the rules would have counted. This makes up hundreds of accounts, awkward
 * ones on purpose, and checks that the slimmed state scores exactly what the
 * whole state scores, whatever day the climb began. It also checks that:
 *   · no name, note, title, message or photo gets out;
 *   · a signed-in person can neither run the function nor touch the column;
 *   · the file runs twice, and refuses a database where a client could write it;
 *   · supabase/wipe_guard_2026_12.sql, which is run first, makes the trigger
 *     keep a copy of a state that is wiped down to nothing but caches.
 *
 * Needs the Postgres 16 server binaries (PGBIN=… to override). As root it drops
 * to the `postgres` user. Everything is in a temp folder deleted on exit. Not
 * part of `npm run build`: the build machine has no Postgres. Run it whenever
 * the SQL file or what rules.js reads changes.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, chownSync, copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { LIMITS, earned, climbPoints, addDays, dayOf, mondayOf } from '../../src/lib/ratings/rules.js';

const HERE = dirname(fileURLToPath(import.meta.url)), REPO = join(HERE, '..', '..');
const BIN = process.env.PGBIN || '/usr/lib/postgresql/16/bin', PORT = process.env.PGPORT_TEST || '54331';
const ROOT = process.getuid() === 0;
const DAY = 86_400_000;
const work = mkdtempSync('/tmp/vb-rating-test.');
chmodSync(work, 0o755);
const uid = ROOT ? Number(execFileSync('id', ['-u', 'postgres']).toString()) : 0, gid = ROOT ? Number(execFileSync('id', ['-g', 'postgres']).toString()) : 0;
if (ROOT) chownSync(work, uid, gid);
const asPg = (cmd, args, opts = {}) => spawnSync(ROOT ? 'setpriv' : cmd, ROOT ? ['--reuid=postgres', '--regid=postgres', '--init-groups', '--', cmd, ...args] : args, { encoding: 'utf8', maxBuffer: 1 << 28, ...opts });
const must = r => { if (r.status !== 0) throw new Error(r.stderr || r.stdout || 'failed'); return r.stdout; };
const file = (name, text) => { const p = join(work, name); writeFileSync(p, text); if (ROOT) chownSync(p, uid, gid); return p; };
const psql = (db, args) => asPg(`${BIN}/psql`, ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-h', work, '-p', PORT, '-U', 'postgres', '-d', db, ...args]);

/* ── Made-up accounts ── */
let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const chance = p => rnd() < p, int = n => Math.floor(rnd() * n), pick = a => a[int(a.length)];
// The database asks its own clock what "now" is, so this has to be the real one.
const NOW = Date.now(), TODAY = dayOf(NOW), MONDAY = mondayOf(TODAY);
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
/** Planted in every field a person types in. None of it may come back. */
const WORDS = 'SECRETWORDS';

function person(n) {
  const life = 5 + int(220), day = i => addDays(TODAY, -i), ms = i => NOW - i * DAY + int(DAY);
  const S = { profile: { name: WORDS, photo: `data:${WORDS}` }, backgrounds: { hub: WORDS }, trackers: [], logs: {}, logsAuto: {}, vitalsLog: {}, burnLog: {}, achievements: [], habits: [], calendarEvents: {}, calendarSpans: [], holidays: [], lifts: { sessions: [], log: [{ name: WORDS }] }, savings: [{ name: WORDS, current: 5 }] };
  const cats = ['brain', 'fitness', 'social', 'general', 'finance', undefined, 'odd'];
  const rule = () => pick([undefined, null, WORDS, { source: WORDS }, { source: 'sleep', threshold: 7 }, ...[null, 9000, '8000', 10000, 12000, WORDS].map(threshold => ({ source: 'steps', threshold }))]);
  for (let i = 0; i < int(7); i++) {
    const type = pick(['boolean', 'number', undefined]);
    S.trackers.push({ id: pick(['t', 'tr-']) + i, name: `${WORDS} ${i}`, unit: WORDS, type, category: pick(cats), dailyGoal: pick([null, undefined, 5, '7', 0, 10000]), auto: pick([undefined, null, ...[null, 9000, '8000', ''].map(threshold => ({ source: 'steps', threshold })), { source: 'sleep', threshold: 7 }, { source: 'workout' }]) });
    // Changed since it was made: the targets it had, some of them nothing a form would write.
    if (chance(0.5)) S.trackers[i].earlier = pick([[], 'x', null, Array.from({ length: 1 + int(5) }, () => pick([
      ...Array(5).fill(0).map(() => ({ to: day(int(life + 30)), dailyGoal: pick([null, 1, 3, 5, '6', 8000, 20000]), weeklyTarget: 3, auto: rule() })),
      ...Array(4).fill(0).map(() => ({ to: day(5 + 10 * int(3)), dailyGoal: pick([null, 2, 5, 9000]), auto: rule() })),   // two of the same day
      { to: '2026-02-31', dailyGoal: 1 }, { to: 20260101, dailyGoal: 1 }, { dailyGoal: 2 }, null, WORDS, { to: day(int(life)), dailyGoal: WORDS, note: WORDS }]))]);
  }
  // Some have been taken away: with a record of what they were, and (gone-1) from before there were any.
  const made = S.trackers;
  S.trackers = made.filter(() => chance(0.7));
  S.removedTrackers = pick([{}, {}, {}, undefined, null, WORDS, [WORDS]]) ?? undefined;
  if (S.removedTrackers && typeof S.removedTrackers === 'object' && !Array.isArray(S.removedTrackers)) {
    for (const t of made) if (!S.trackers.includes(t) || chance(0.1)) S.removedTrackers[t.id] = { type: t.type, category: t.category, dailyGoal: t.dailyGoal, auto: t.auto, earlier: t.earlier, name: WORDS, at: ms(int(life)) };
    if (chance(0.3)) S.removedTrackers['gone-2'] = pick([null, WORDS, [], {}, { type: 'boolean', auto: rule(), category: WORDS }]);
  }
  const ids = [...made.map(t => t.id), 'gone-1', 'gone-2'];
  for (let i = 0; i < life + 20; i++) {
    const d = day(i);
    if (chance(0.55)) {
      const cells = {}, marks = {};
      for (const id of ids) if (chance(0.45)) { cells[id] = pick([true, true, false, 0, 3, 12000, '6', '', null, WORDS]); if (chance(0.5)) marks[id] = pick(['manual', 'steps', 'steps', 'steps', 'sleep', 'workout', 'recovery', 'weight', 'burn']); }
      S.logs[d] = cells; if (Object.keys(marks).length) S.logsAuto[d] = marks;
    }
    if (chance(0.3)) S.vitalsLog[d] = pick([{ weight: 80 }, { sleep: 7, rhr: 50, hrv: 60, recovery: 70 }, { sleep: 6 }, { strain: 12 }, { weight: 79, stepsWhoop: 9000, sleep: 7 }, { note: WORDS }, { weight: null }]);
    if (chance(0.3)) S.burnLog[d] = pick([[{ id: 'ah-steps-' + d, label: '9,500 steps', kcal: 200 }], [{ id: 'whoop-1', label: WORDS, kcal: 500 }], [{ id: 'm1', label: WORDS, kcal: '120' }], [{ id: 'x', kcal: 0, steps: 11000 }, { id: 'oura-2', kcal: 90 }], [], [null], [{ id: 'y', label: `${WORDS} steps`, steps: 8000, kcal: 1 }]]);
    if (chance(0.06)) S.lifts.sessions.push({ id: 's' + i, date: d, name: WORDS, exercises: [{ name: WORDS, sets: [{ kg: 100 }] }] });
    if (chance(0.08)) (S.calendarEvents[addDays(d, int(30))] ||= []).push({ id: 'e' + i, title: WORDS, note: WORDS, location: WORDS, createdAt: chance(0.95) ? ms(i) : pick([null, undefined, WORDS]) });
    if (chance(0.02)) S.calendarSpans.push({ id: 'sp' + i, title: WORDS, start: d, end: d, createdAt: ms(i) });
    if (chance(0.02)) S.holidays.push({ id: pick(['h' + ms(i), 'h' + ms(i), 'trip-' + i]), dest: WORDS, imageUrl: `data:image/png;base64,${WORDS.repeat(50)}` });
    if (chance(0.05)) { const made = ms(i + int(20)); S.achievements.push({ id: 'g' + i, name: WORDS, desc: WORDS, category: pick(cats), completed: chance(0.8), createdAt: pick([made, made, undefined, new Date(made).toISOString()]), completedAt: pick([ms(i), ms(i), null, new Date(ms(i)).toISOString()]) }); }
  }
  S.logs[WORDS] = { t0: true }; S.logs['2026-13-45'] = { t0: true }; S.vitalsLog[addDays(TODAY, 40)] = { weight: 80 }; S.logs[addDays(TODAY, 1)] = { 'gone-1': true };
  for (let i = 0; i < int(4); i++) {
    const from = int(life), cut = chance(0.4), runs = [];
    let st = ms(from);
    if (!cut) for (let k = 0; k < int(6); k++) { const e = st + int(9 * DAY); if (e >= NOW) break; if (e > st) runs.push({ start: st, end: e }); st = e; }
    S.habits.push({
      id: 'hb' + i, name: WORDS, note: WORDS, startTime: st, ...(chance(0.6) ? { addedAt: ms(from) } : {}), ...(runs.length ? { runs } : {}), strikeTimes: runs.slice(-1).map(r => r.end), relapseCount: runs.length, milestones: [{ label: WORDS, duration: DAY }],
      ...(cut ? { kind: 'cut', budget: { max: pick([0, 1, 2, '2']), per: pick(['week', 'month']) }, budgetSince: day(from), useDays: Array.from({ length: int(12) }, () => day(int(from + 1))).sort(), ...(chance(0.7) ? { none: Object.fromEntries(Array.from({ length: 1 + int(6) }, () => { const w = addDays(MONDAY, 7 * (int(14) - 4)); return [w, addDays(w, 7 * (1 + int(2)))]; })) } : {}) } : {}),
      ...(chance(0.15) ? { finishedAt: ms(int(from + 1)) } : {}),
      // Its budget, or its kind, changed along the way.
      ...(chance(0.5) ? { earlier: pick([WORDS, Array.from({ length: 1 + int(4) }, () => pick([{ to: day(int(from + 9)), kind: 'cut', max: pick([0, 1, 3, '4', WORDS]), per: pick(['week', 'month', WORDS]) }, { to: day(int(from + 9)), kind: 'cut', max: 2, per: 'week' }, { to: day(int(from + 9)), kind: pick(['quit', WORDS]) }, null, { to: WORDS, kind: 'cut' }]))]) } : {}),
    });
  }
  // One in five walks with a phone and keeps moving the bar; one in five keeps changing one budget.
  if (n % 5 === 1) {
    const bars = () => ({ source: 'steps', threshold: pick([null, 7500, '8500', 9900, 12000]) }), past = Array.from({ length: 1 + int(4) }, () => ({ to: day(int(life)), dailyGoal: null, auto: bars() })).sort((a, b) => (a.to < b.to ? -1 : 1));
    const t = { id: 'w', name: WORDS, type: 'boolean', category: pick(cats), auto: pick([bars(), bars(), undefined]), earlier: past };
    Object.assign(S, { trackers: [], removedTrackers: {}, logs: {}, logsAuto: {}, vitalsLog: {}, burnLog: {}, calendarEvents: {} });
    if (chance(0.6)) S.trackers.push(t); else S.removedTrackers.w = { ...t, at: NOW };
    for (let i = 0; i < life; i++) { const k = day(i); if (chance(0.8)) { S.logs[k] = { w: true }; S.logsAuto[k] = { w: 'steps' }; S.burnLog[k] = [{ id: 'ah', steps: pick([7000, 8000, 9000, 9950, 11000]), kcal: 0 }]; } }
  } else if (n % 5 === 2) {
    const b = () => ({ max: int(5), per: pick(['week', 'month']) });
    S.habits = [{ id: 'c', name: WORDS, kind: pick(['cut', 'cut', 'quit']), startTime: ms(life), addedAt: ms(life), budget: b(), budgetSince: day(life), useDays: Array.from({ length: life }, (_, i) => day(i)).filter(() => chance(0.3)),
      earlier: Array.from({ length: 1 + int(5) }, () => ({ to: day(int(life)), kind: pick(['cut', 'cut', 'quit']), ...b() })) }];
  }
  return { id: uuid(n), S, life, created: ms(life) };
}
const N = Number(process.env.PEOPLE || 240);
const people = Array.from({ length: N }, (_, i) => person(i + 1));
// One the dice rarely throw: the only thing done each day is a step tracker
// its own lower bar ticked, from the phone's count, with nothing burned.
{
  const days = Array.from({ length: 60 }, (_, i) => addDays(TODAY, -i)), all = v => Object.fromEntries(days.map(d => [d, v]));
  people[0].S = { trackers: [{ id: 't1', name: WORDS, type: 'boolean', category: 'fitness', auto: { source: 'steps', threshold: 9000 } }], logs: all({ t1: true }), logsAuto: all({ t1: 'steps' }), burnLog: all([{ id: 'ah-steps', label: '9,500 steps', kcal: 0 }]) };
}

/* Written by hand to be as much work as a state can be. What comes back is cut
   to the rules' own limits, in good time, whatever was saved. */
const many = (k, f) => Array.from({ length: k }, (_, i) => f(i));
const hostile = { id: uuid(800001), S: {
  trackers: many(5000, i => ({ id: 't' + i, type: 'number', earlier: i ? [{ to: TODAY, dailyGoal: 2 }] : many(9000, k => ({ to: addDays(TODAY, -(k % 90)), dailyGoal: k })) })),
  logs: Object.fromEntries(many(3000, i => [addDays(TODAY, 1000 - i), i < 1010 ? Object.fromEntries(many(300, k => ['t' + k, 1])) : { t0: 1 }])),
  burnLog: { [TODAY]: many(5000, i => ({ id: 'b' + i, kcal: 1 })) },
  removedTrackers: Object.fromEntries(many(5000, i => ['r' + i, { type: 'number', dailyGoal: 2, at: i, earlier: i % 100 ? [] : many(500, k => ({ to: addDays(TODAY, -(k % 90)), dailyGoal: k })) }])),
  habits: many(3000, i => ({ id: 'h' + i, kind: 'cut', earlier: i ? [] : many(9000, k => ({ to: addDays(TODAY, -(k % 90)), kind: 'cut', max: k, per: 'week' })), budgetSince: '1990-01-01', startTime: 1, addedAt: 1, budget: { max: 1, per: 'week' }, useDays: i ? [] : many(9000, k => addDays(TODAY, -(k % 700))), runs: i ? [] : many(9000, k => ({ start: NOW - 9e8 - k, end: NOW - k })), strikeTimes: i ? [] : many(9000, k => NOW - k) })),
  achievements: many(20000, i => ({ completed: true, createdAt: 1, completedAt: NOW - i })), calendarEvents: { [TODAY]: many(30000, i => ({ createdAt: NOW - i })) },
} };

/* ── Their rows in the other tables, and what each should come back as ── */
const q = v => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`), iso = t => new Date(t).toISOString();
const sql = [], want = new Map();
const G = 6;
for (let g = 1; g <= G; g++) { sql.push(`insert into public.groups values (${q(uuid(900000 + g))}, ${q(WORDS)});`); for (let w = 0; w < 30; w++) if (chance(0.85)) sql.push(`insert into public.league_weeks (group_id, week_start) values (${q(uuid(900000 + g))}, ${q(addDays(MONDAY, -7 * (w + 1)))});`); }
for (const p of people) {
  sql.push(`insert into auth.users values (${q(p.id)}, ${q(iso(p.created))});`);
  sql.push(`insert into public.user_data values (${q(p.id)}, ${q(JSON.stringify(p.S))}::jsonb);`);
  p.from = pick([null, null, addDays(TODAY, -int(p.life + 1)), addDays(TODAY, -int(60))]);
  p.prestiged = !p.from && chance(0.3) ? iso(NOW - int(p.life) * DAY) : null;
  sql.push(`insert into public.profiles (id, handle, display_name, prestige, prestiged_at, last_active_at) values (${q(p.id)}, ${q(WORDS + p.id.slice(-4))}, ${q(WORDS)}, ${p.prestiged ? 1 : 0}, ${q(p.prestiged)}, ${q(iso(NOW - int(5) * DAY))});`);
  if (chance(0.7)) sql.push(`insert into public.nutrition_macros (user_id, name, daily_goal) values (${q(p.id)}, 'Calories', 2001), (${q(p.id)}, ${q(WORDS)}, 3);`);
  for (let i = 0; i < p.life; i++) if (chance(0.4)) sql.push(`insert into public.nutrition_daily_summary values (${q(p.id)}, ${q(addDays(TODAY, -i))}, ${int(4000)}, ${int(4)});`);
  if (chance(0.6)) sql.push(`insert into public.group_members values (${q(uuid(900000 + 1 + int(G)))}, ${q(p.id)}, 'member', ${q(iso(NOW - int(p.life + 1) * DAY))});`);
}
sql.push(`insert into auth.users values (${q(hostile.id)}, ${q(iso(NOW - 60 * DAY))});`, `insert into public.user_data values (${q(hostile.id)}, ${q(JSON.stringify(hostile.S))}::jsonb);`);
people.forEach((p, i) => { for (let k = 1; k <= 3; k++) { const o = people[(i + k * 7) % N]; if (o === p || chance(0.4)) continue;
  sql.push(`insert into public.friendships values (${q(p.id)}, ${q(o.id)}, ${q(chance(0.85) ? 'accepted' : 'pending')}, ${q(iso(NOW - int(200) * DAY))}, ${chance(0.9) ? q(iso(NOW - int(200) * DAY + int(DAY))) : 'null'}) on conflict do nothing;`);
  for (let m = 0; m < int(40); m++) { const back = chance(0.5); sql.push(`insert into public.messages (sender_id, recipient_id, body, created_at) values (${q(back ? o.id : p.id)}, ${q(back ? p.id : o.id)}, ${q(WORDS)}, ${q(iso(NOW - int(25) * DAY + int(DAY)))});`); }
} });

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
try {
  must(asPg(`${BIN}/initdb`, ['-D', join(work, 'data'), '-U', 'postgres', '-A', 'trust']));
  must(asPg(`${BIN}/pg_ctl`, ['-D', join(work, 'data'), '-o', `-p ${PORT} -k ${work} -c listen_addresses=''`, '-l', join(work, 'pg.log'), '-w', 'start'], { stdio: 'ignore' }));
  for (const [from, to] of [[join(HERE, 'stub.sql'), 'stub.sql'], [join(REPO, 'supabase/rating_climb_2026_12.sql'), 'climb.sql'],
    [join(REPO, 'supabase/wipe_guard_2026_12.sql'), 'guard.sql'], [join(REPO, 'supabase/user_data_history_schema.sql'), 'history.sql']]) { copyFileSync(from, join(work, to)); if (ROOT) chownSync(join(work, to), uid, gid); }
  must(psql('postgres', ['-c', 'create database t']));
  must(psql('t', ['-f', join(work, 'stub.sql')]));

  // The wipe safety net, on the trigger as it is live: the history file, then the audit's version of the question it asks.
  {
    must(psql('postgres', ['-c', 'create database net template t']));
    const run = (...args) => psql('net', args), guard = () => run('-f', join(work, 'guard.sql'));
    ok(/does not exist/.test(guard().stderr), 'with no safety net there it says so, and stops');
    must(run('-f', join(work, 'history.sql')));
    must(guard());   // over the first version as well
    const audit = readFileSync(join(REPO, 'supabase/audit_schema_2026_10.sql'), 'utf8'), at = audit.indexOf('create or replace function public.vb_state_meaningful');
    must(run('-f', file('audit.sql', audit.slice(at, audit.indexOf('$$;', at) + 3))));
    const caches = { prestigeBaseline: { brain: 4 }, ratingInputs: { friends: 2 }, ratingClimb: { v: 1, from: '2026-12-29' }, ratings: { ovr: 31 } };
    let who = 900000;
    // Somebody with a year of weights is wiped to a fresh start that still carries the caches, an hour after the day's copy was taken.
    const wipe = (to, from = { ...caches, vitalsLog: { '2026-09-01': { weight: 80 } } }) => {
      const id = uuid(++who);
      must(run('-c', `insert into auth.users values (${q(id)}, now()); insert into public.user_data values (${q(id)}, ${q(JSON.stringify(from))}::jsonb);
        insert into public.user_data_history (user_id, state, reason, snapshot_at) values (${q(id)}, '{}', 'daily', now() - interval '1 hour');
        update public.user_data set state = ${q(JSON.stringify(to))}::jsonb where id = ${q(id)};`));
      return must(run('-c', `select reason, state ? 'vitalsLog' from public.user_data_history where user_id = ${q(id)} and snapshot_at > now() - interval '30 minutes'`)).trim();
    };
    const fresh = { ...caches, trackers: [{ id: 't1' }], logs: {}, habits: [], coins: 0 };
    ok(wipe(fresh) === '', 'before: that wipe keeps no copy, which is the fault');
    const before = must(run('-c', "select proacl from pg_proc where proname = 'vb_state_meaningful'"));
    must(guard()); must(guard());
    ok(must(run('-c', "select proacl from pg_proc where proname = 'vb_state_meaningful'")) === before, 'runs twice, and changes nobody’s rights');
    ok(wipe(fresh) === 'pre-wipe|t', 'after: the copy is kept, with the weights in it');
    ok(wipe({ trackers: [], logs: {} }) === 'pre-wipe|t', 'as it always was for one with no caches');
    ok(wipe({ ...caches, vitalsLog: { '2026-09-01': { weight: 80 }, '2026-09-02': { weight: 81 } } }) === '', 'an ordinary save within the day still keeps none');
    ok(wipe({ ...fresh, habits: [{ id: 'h1' }] }) === '', 'and a state with something of theirs in it is not a wipe');
    ok(wipe({ ...fresh, removedTrackers: {} }) === 'pre-wipe|t' && wipe({ ...fresh, removedTrackers: { t9: { type: 'number' } } }) === '', 'the record of a removed tracker is theirs, as the app has it (meaningful.test.mjs)');
    // By hand: left alone.
    must(run('-c', "create or replace function public.vb_state_meaningful(s jsonb) returns boolean language sql stable as $f$ select true $f$"));
    ok(/changed by hand/.test(guard().stderr) && must(run('-c', "select public.vb_state_meaningful('{}')")).trim() === 't', 'a version nobody here knows is not replaced');
  }

  // A database where a client still holds the whole table is refused, and nothing is left behind.
  must(psql('postgres', ['-c', 'create database loose template t']));
  must(psql('loose', ['-c', 'grant update on public.profiles to authenticated']));
  const loose = psql('loose', ['-f', join(work, 'climb.sql')]);
  ok(loose.status !== 0 && /table-level grant/.test(loose.stderr), `a table-level grant should be refused: ${loose.stderr}`);
  ok(must(psql('loose', ['-c', "select count(*) from information_schema.columns where column_name = 'rating_climb'"])).trim() === '0', 'and rolled back');

  must(psql('t', ['-f', join(work, 'climb.sql')]));
  must(psql('t', ['-f', join(work, 'climb.sql')]));
  ok(true, 'runs twice');

  must(psql('t', ['-f', file('people.sql', `begin;\n${sql.join('\n')}\ncommit;\nanalyze;`)]));
  for (const p of people) if (p.from) must(psql('t', ['-c', `update public.profiles set rating_climb = '{"v":1,"from":"${p.from}"}' where id = ${q(p.id)}`]));

  // Who may ask
  const as = (role, claims, stmt) => psql('t', ['-c', `begin; set local role ${role}; select set_config('request.jwt.claims', ${q(JSON.stringify(claims))}, true); ${stmt}; rollback;`]);
  const a = people[0].id, b = people[1].id;
  ok(/permission denied/.test(as('authenticated', { sub: a, role: 'authenticated' }, `select public.rating_facts('${a}')`).stderr), 'a signed-in person cannot run it');
  ok(/permission denied/.test(as('anon', { role: 'anon' }, `select public.rating_facts('${a}')`).stderr), 'nor a visitor');
  ok(as('service_role', { role: 'service_role' }, `select public.rating_facts('${a}') is not null`).status === 0, 'the server can');
  ok(as('service_role', {}, `select public.rating_facts('${a}') is not null`).status === 0, 'and with no claims in the token (the new secret keys)');
  ok(/permission denied/.test(as('authenticated', { sub: a, role: 'authenticated' }, `update public.profiles set rating_climb = '{}' where id = '${a}'`).stderr), 'nobody can write their own start');
  ok(/permission denied/.test(as('authenticated', { sub: a, role: 'authenticated' }, 'select rating_climb from public.profiles').stderr), 'or read one');
  must(psql('t', ['-c', 'grant execute on function public.rating_facts(uuid) to authenticated']));
  ok(as('authenticated', { sub: a, role: 'authenticated' }, `select public.rating_facts('${a}') is not null`).status === 0, 'if it were ever granted: yourself');
  ok(/not allowed/.test(as('authenticated', { sub: a, role: 'authenticated' }, `select public.rating_facts('${b}')`).stderr), 'and never anyone else');
  must(psql('t', ['-c', 'revoke execute on function public.rating_facts(uuid) from authenticated']));

  // A hostile state: bounded in what comes back, and in how long it takes.
  {
    const t0 = Date.now();
    const f = JSON.parse(must(psql('t', ['-c', "select set_config('request.jwt.claims', '{\"role\":\"service_role\"}', false)", '-c', `select public.rating_facts('${hostile.id}')`])).trim().split('\n').pop());
    const took = Date.now() - t0, st = f.state, most = o => Math.max(...Object.values(o).map(v => Object.keys(v).length));
    ok(took < 5000, `the hostile state took ${took} ms`);
    assert.deepEqual([st.trackers.length, st.trackers[0].earlier.length, Object.keys(st.removedTrackers).length, st.removedTrackers.r4900.earlier.length, st.habits[0].earlier.length, most(st.logs), most(st.burnLog), st.habits.length, st.habits[0].runs.length, st.habits[0].strikeTimes.length, st.achievements.length, st.calendarEvents.added.length],
      [LIMITS.trackers, LIMITS.changes, LIMITS.removed, LIMITS.changes, LIMITS.budgets, LIMITS.cells, LIMITS.burns, LIMITS.habits, 60, LIMITS.strikes, LIMITS.goals, LIMITS.events], 'the same limits as the rules'); checks++;
    ok(st.habits[0].useDays.length <= LIMITS.useDays && !Object.keys(st.logs).some(d => d > addDays(TODAY, 2)), 'and no day from the future');
    console.log(`  a hostile state of ${Math.round(JSON.stringify(hostile.S).length / 1e6)} MB: ${took} ms`);
  }

  // Does the slimmed state score what the whole state scores?
  const out = must(psql('t', ['-c', "select set_config('request.jwt.claims', '{\"role\":\"service_role\"}', false)", '-c', 'select id::text || E\'\\t\' || public.rating_facts(id)::text from public.profiles'])).trim().split('\n').slice(1);
  ok(out.length === N, `${out.length} answers`);
  let bytes = 0, whole = 0;
  for (const line of out) {
    const [id, json] = line.split('\t'), f = JSON.parse(json), p = people.find(x => x.id === id);
    ok(!json.includes(WORDS), `somebody's words got out for ${id}: …${json.slice(Math.max(0, json.indexOf(WORDS) - 80), json.indexOf(WORDS) + 20)}`);
    bytes += json.length; whole += JSON.stringify(p.S).length;
    const server = { food: f.food, friends: f.friends, weeks: f.weeks, two: f.two };
    const first = addDays(f.since, 8);
    for (const from of [first, addDays(first, 3), addDays(first, 30)]) {
      for (const now of [NOW, NOW + 9 * DAY]) { assert.deepEqual(earned(f.state, server, { from, now }), earned(p.S, server, { from, now }), `${id} from ${from}`); checks++; }
      // Ten weeks on, habits alone: only a budget week that closed after 28 December 2026 can be waiting for an answer.
      const later = { from, now: NOW + 70 * DAY };
      assert.deepEqual(earned(f.state, server, later).fitness.kept, earned(p.S, server, later).fitness.kept, `${id} from ${from}: kept days`); checks++;
    }
    const c = { from: first, start: { brain: 1 }, extra: 0 };
    assert.deepEqual(climbPoints(f.state, c, { server, now: NOW }), climbPoints(p.S, c, { server, now: NOW })); checks++;
    want.set(id, f);
  }
  console.log(`rating_facts: ${N} accounts, ${Math.round(bytes / N / 100) / 10} kB an answer on average (${Math.round(whole / N / 1000)} kB of state), ${checks} checks passed`);

  // The other tables' days, against the same rows counted here.
  const rows = t => JSON.parse(must(psql('t', ['-c', `select coalesce(json_agg(x), '[]') from ${t} x`])));
  const food = rows('public.nutrition_daily_summary'), fr = rows('public.friendships'), msgs = rows('public.messages'), gm = rows('public.group_members'), lw = rows('public.league_weeks'), macros = rows('public.nutrition_macros');
  const day = t => new Date(t).toISOString().slice(0, 10);
  for (const p of people) {
    const f = want.get(p.id), eq = (x, y, m) => { assert.deepEqual(x, y, `${m} ${p.id}`); checks++; };
    eq(f.food, food.filter(r => r.user_id === p.id && r.entry_count > 0 && r.log_date >= f.since).map(r => r.log_date).sort(), 'food');
    const mine = fr.filter(r => r.status === 'accepted' && (r.requester_id === p.id || r.addressee_id === p.id));
    eq(f.friend_count, mine.length, 'friend count');
    eq(f.friends, mine.map(r => day(r.accepted_at || r.created_at)).filter(d => d >= f.since).sort(), 'friends');
    const pairs = new Map();
    for (const m of msgs) if (m.sender_id === p.id || m.recipient_id === p.id) { const k = `${day(m.created_at)} ${m.sender_id === p.id ? m.recipient_id : m.sender_id}`; pairs.set(k, (pairs.get(k) || 0) | (m.sender_id === p.id ? 1 : 2)); }
    eq(f.two, [...new Set([...pairs].filter(([, v]) => v === 3).map(([k]) => k.slice(0, 10)))].filter(d => d >= f.since).sort(), 'days both wrote');
    const g = gm.find(r => r.user_id === p.id);
    eq(f.weeks, g ? lw.filter(w => w.group_id === g.group_id && Date.parse(w.week_start) >= Date.parse(g.joined_at) && w.week_start >= addDays(f.since, -7)).map(w => w.week_start).sort() : [], 'league weeks');
    const goal = macros.find(m => m.user_id === p.id && m.name === 'Calories')?.daily_goal;
    eq(f.macro_days, goal ? food.filter(r => r.user_id === p.id && r.calories >= Math.round(goal * 0.5) && r.calories <= Math.round(goal * 1.3)).length : 0, 'days on target');
  }
  console.log(`  and the rows of the other tables: ${checks} checks in all`);
} finally {
  asPg(`${BIN}/pg_ctl`, ['-D', join(work, 'data'), '-m', 'immediate', 'stop']);
  rmSync(work, { recursive: true, force: true });
}
