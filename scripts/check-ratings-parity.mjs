/**
 * Do the app and the leaderboard agree on a user's rating, by the OLD rules?
 *
 * Since 2026-12-30 the rules in force are ONE file both sides run
 * (src/lib/ratings/rules.js; netlify/lib/recompute.test.mjs checks the two
 * sides on it). The two copies compared here are the rules before that. They
 * still answer until the SQL for the new ones has been run, they say what an
 * account's numbers were on the day it moved over, and going back to an older
 * build goes back to them, so they still have to agree. As written then:
 *
 * There are two implementations of the ratings algorithm on purpose:
 * the client's (src/lib/ratings/derive.js) so the number moves the
 * instant you log something, and the server's (netlify/lib/recompute.js)
 * because a number other people can see must not be computed on the
 * machine of the person it flatters. Both files carry a comment saying
 * the other is a mirror. Nothing checked.
 *
 * They had drifted by half. A user the app showed at OVR 20 appeared on
 * the leaderboard at 9, and it looked frozen rather than wrong because
 * the sqrt curve barely moves down there. This runs the same states
 * through both and fails if any category differs by more than a point.
 *
 * One point of slack, not zero: the two round independently after
 * accumulating floats in a different order, so an exact match is a
 * stricter promise than the algorithm makes. Two would hide a real bug.
 *
 * Run: npm run check:parity   (also part of npm run build)
 */
import { deriveRatings as clientDerive } from '../src/lib/ratings/derive.js';
import { VISIONS } from '../src/lib/visions/definitions.js';
import { shareableView } from '../src/lib/wearables/strip.js';
import { isDeepStrictEqual } from 'node:util';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const require = createRequire(import.meta.url);

// netlify/package.json says the functions are CommonJS, so they load as they are.
const { deriveRatings: serverDerive } = require(join(root, 'netlify/lib/recompute.js'));
const { shareableState: serverShareable } = require(join(root, 'netlify/lib/wearableShare.js'));

/* ── WHOOP / Oura data (item 124, D1 = exclude, 2026-10-20) ──────────
   A band user's state: a WHOOP row every day (sleep/rhr overwritten by
   the sync, plus band-only keys), a hand weight every third day, a
   WHOOP workout and an Apple Health step entry in burnLog, and tracker
   cells auto-ticked from the band next to cells the user ticked. The
   rating must be exactly what the same state scores with the band data
   never there — on both sides. */
const BAND_TRACKERS = [
  { id: 'bSleep', category: 'fitness', type: 'boolean', auto: { source: 'sleep', threshold: 7 } },
  { id: 'bSteps', category: 'fitness', type: 'number', auto: { source: 'steps', threshold: null } },
  { id: 'bStepsB', category: 'fitness', type: 'boolean', auto: { source: 'steps' } },
  { id: 'bGym', category: 'fitness', type: 'boolean', auto: { source: 'workout' } },
  { id: 'bRec', category: 'social', type: 'boolean', auto: { source: 'recovery', threshold: 60 } },
  { id: 'bRead', category: 'brain', type: 'boolean' },
];
function bandState(days, { band = true } = {}) {
  const now = Date.now();
  const d = i => new Date(now - i * 86_400_000).toISOString().slice(0, 10);
  const S = { trackers: BAND_TRACKERS, vitalsLog: {}, burnLog: {}, logs: {}, logsAuto: {} };
  for (let i = 0; i < days; i++) {
    const k = d(i);
    const row = {};
    if (i % 3 === 0) row.weight = 80 + (i % 5) / 10;
    if (i % 7 === 6) { row.sleep = 6.5; row.rhr = 57; }            // typed on a no-band day
    if (band && i % 7 !== 6) Object.assign(row, { sleep: 7.5, rhr: 51, hrv: 60, recovery: 66, strain: 11, burnKcal: 2600, stepsWhoop: 11000 });
    if (Object.keys(row).length) S.vitalsLog[k] = row;
    const burn = [];
    if (i % 2 === 0) burn.push({ id: 'ah-' + i, label: '9,500 steps', steps: 9500, kcal: 200 });
    if (band && i % 3 === 1) burn.push({ id: 'whoop-' + i, label: 'WHOOP workout', kcal: 700, start: k + 'T07:00' });
    if (burn.length) S.burnLog[k] = burn;
    const cells = {}, marks = {};
    if (i % 2 === 1) { cells.bRead = true; marks.bRead = 'manual'; }
    if (i % 7 === 6) { cells.bSleep = false; marks.bSleep = 'manual'; }
    if (band && i % 7 !== 6) {
      cells.bSleep = true; marks.bSleep = 'sleep';
      cells.bSteps = 11000; marks.bSteps = 'steps';
      cells.bStepsB = true; marks.bStepsB = 'steps';
      cells.bRec = true; marks.bRec = 'recovery';
    }
    if (band && i % 3 === 1) { cells.bGym = true; marks.bGym = 'workout'; }
    if (Object.keys(cells).length) S.logs[k] = cells;
    if (Object.keys(marks).length) S.logsAuto[k] = marks;
  }
  return S;
}

const DAY = 86_400_000;
const ymd = ms => new Date(ms).toISOString().slice(0, 10);
const CATS = ['brain', 'finance', 'fitness', 'social'];

/** States spanning empty → long-serving, since drift hides at the ends. */
function* cases() {
  const now = Date.now();
  const mkLogs = days => {
    const logs = {};
    for (let i = 0; i < days; i++) logs[ymd(now - i * DAY)] = { t1: true, t2: true, t3: 4 };
    return logs;
  };
  const mkVisions = n => Object.fromEntries(
    VISIONS.slice(0, n).map(v => [v.id, new Date(now - 30 * DAY).toISOString()]),
  );
  const mkAchs = (n, spaced = true) => Array.from({ length: n }, (_, i) => ({
    id: 'a' + i, category: CATS[i % 4], completed: true,
    createdAt: now - 60 * DAY,
    completedAt: now - (spaced ? 20 : 59.5) * DAY,
  }));
  const trackers = [
    { id: 't1', category: 'fitness', type: 'boolean' },
    { id: 't2', category: 'brain', type: 'boolean' },
    { id: 't3', category: 'finance', type: 'number' },
  ];

  yield ['empty', {}, 0, 0];
  yield ['visions only, one', { visions: mkVisions(1) }, 0, 0];
  yield ['visions only, all', { visions: mkVisions(VISIONS.length) }, 0, 0];
  for (const n of [3, 8, 13, 18]) {
    yield [`${n} visions, active`, {
      trackers, logs: mkLogs(24), visions: mkVisions(n), achievements: mkAchs(6),
      savings: [{ id: 'g', target: 4500, current: 3180 }],
      brainScore: { result: 112 }, financeScore: { result: 95 },
      fitnessScore: { result: 130 }, socialScore: { result: 70 },
      vitalsLog: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [ymd(now - i * DAY), { weight: 82 }])),
      burnLog: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [ymd(now - i * DAY), [{ kcal: 900 }]])),
    }, 7, 44];
  }
  yield ['achievement spam, inside the 7-day window', {
    achievements: mkAchs(40, false), visions: mkVisions(5),
  }, 0, 0];
  yield ['achievement pile, properly spaced', { achievements: mkAchs(40), visions: mkVisions(5) }, 20, 0];
  yield ['savings over the cap', {
    savings: [{ id: 'a', target: 30_000, current: 30_000 }, { id: 'b', target: 5_000, current: 5_000 }],
  }, 0, 0];
  yield ['sub-£10 savings goals only', {
    savings: [{ id: 'a', target: 5, current: 5 }, { id: 'b', target: 9, current: 9 }],
  }, 0, 0];
  // The two sources added in the 2026-08-19 rework, stressed on their
  // own: a long log history (which the lifetime accumulator reads) and
  // far more trackers than the cap allows.
  yield ['ten years of logged days', {
    trackers, logs: mkLogs(3650), visions: mkVisions(8),
  }, 0, 0];
  // A daily target: half the days fall short of it and must not count.
  yield ['number tracker with a daily target', {
    trackers: [{ id: 's', category: 'fitness', type: 'number', dailyGoal: 10000 }],
    logs: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [ymd(now - i * DAY), { s: i % 2 ? 6000 : 11000 }])),
  }, 0, 0];
  // A target changed since (lib/trackers/edit.js): the days before keep the one
  // they had. Raised, then lowered: 8,500 steps meet the first and the last.
  yield ['a daily target changed twice', {
    trackers: [{ id: 's', category: 'fitness', type: 'number', dailyGoal: 6000,
      earlier: [{ to: ymd(now - 20 * DAY), dailyGoal: 8000, weeklyTarget: 5 }, { to: ymd(now - 8 * DAY), dailyGoal: 10000, weeklyTarget: 5 }] }],
    logs: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [ymd(now - i * DAY), { s: 8500 }])),
  }, 0, 0];
  yield ['forty trackers in one category', {
    trackers: Array.from({ length: 40 }, (_, i) => ({ id: 'b' + i, category: 'brain', type: 'boolean' })),
    logs: (() => {
      const l = {};
      for (let i = 0; i < 30; i++) {
        l[ymd(now - i * DAY)] = Object.fromEntries(Array.from({ length: 40 }, (_, k) => ['b' + k, true]));
      }
      return l;
    })(),
  }, 0, 0];
  yield ['maxed', {
    trackers, logs: mkLogs(30), visions: mkVisions(VISIONS.length), achievements: mkAchs(200),
    savings: [{ id: 'g', target: 25_000, current: 25_000 }],
    brainScore: { result: 130 }, financeScore: { result: 130 },
    fitnessScore: { result: 130 }, socialScore: { result: 130 },
    vitalsLog: Object.fromEntries(Array.from({ length: 400 }, (_, i) => [ymd(now - i * DAY), { weight: 82 }])),
    burnLog: Object.fromEntries(Array.from({ length: 400 }, (_, i) => [ymd(now - i * DAY), [{ kcal: 1200 }]])),
  }, 50, 400];

  // ── Day-key sanitisation (2026-09-30) ──
  // The fifth element is the account's createdAt (ms). Junk keys, future
  // dates and days before the account existed must score nothing, and
  // lifetime day counts cap at account age — in BOTH implementations.
  const junk = {};
  for (let i = 0; i < 500; i++) junk['x' + i] = { t1: true, t2: true };
  junk['2026-02-30'] = { t1: true };           // not a real date
  junk['20260101'] = { t1: true };             // wrong shape
  junk['2026-01-01T00:00'] = { t1: true };     // wrong shape
  yield ['junk day keys', {
    trackers, logs: { ...mkLogs(10), ...junk },
    vitalsLog: { ...Object.fromEntries(Object.keys(junk).map(k => [k, { weight: 80 }])) },
    burnLog: { ...Object.fromEntries(Object.keys(junk).map(k => [k, [{ kcal: 600 }]])), '2026-01-02': { kcal: 5 } },
  }, 0, 0];
  const future = {};
  for (let i = 2; i < 400; i++) future[ymd(now + i * DAY)] = { t1: true, t2: true, t3: 4 };
  yield ['future-dated days', {
    trackers, logs: { ...mkLogs(5), ...future },
    vitalsLog: Object.fromEntries(Object.keys(future).map(k => [k, { weight: 80 }])),
    burnLog: Object.fromEntries(Object.keys(future).map(k => [k, [{ kcal: 600 }]])),
  }, 0, 0];
  yield ['ten years of days on a ten-day-old account', {
    trackers, logs: mkLogs(3650),
    vitalsLog: Object.fromEntries(Array.from({ length: 3650 }, (_, i) => [ymd(now - i * DAY), { weight: 82 }])),
    burnLog: Object.fromEntries(Array.from({ length: 3650 }, (_, i) => [ymd(now - i * DAY), [{ kcal: 900 }]])),
  }, 3, 5000, now - 10 * DAY];
  yield ['honest year-old account', {
    trackers, logs: mkLogs(300), visions: mkVisions(8), achievements: mkAchs(10),
    vitalsLog: Object.fromEntries(Array.from({ length: 300 }, (_, i) => [ymd(now - i * DAY), { weight: 82 }])),
    burnLog: Object.fromEntries(Array.from({ length: 300 }, (_, i) => [ymd(now - i * DAY), [{ kcal: 450 }]])),
  }, 8, 200, now - 365 * DAY];

  // ── Vision stamps vs account age (2026-09-30) ──
  // Stamps as the app writes them ({ unlockedAt }), ISO strings (as
  // above), and undated — all three shapes, on both sides.
  const stampAll = at => Object.fromEntries(VISIONS.map((v, i) => [v.id,
    i % 3 === 0 ? { unlockedAt: new Date(at).toISOString() } : i % 3 === 1 ? new Date(at).toISOString() : true]));
  yield ['every vision stamped on a day-old account', { visions: stampAll(now) }, 0, 0, now - DAY];
  yield ['every vision stamped on a fresh account', { visions: stampAll(now) }, 0, 0, now - 60_000];
  yield ['visions stamped before the account and in the future', {
    visions: {
      ...Object.fromEntries(VISIONS.slice(0, 10).map(v => [v.id, { unlockedAt: new Date(now - 400 * DAY).toISOString() }])),
      ...Object.fromEntries(VISIONS.slice(10, 20).map(v => [v.id, new Date(now + 30 * DAY).toISOString()])),
      ...Object.fromEntries(VISIONS.slice(20).map(v => [v.id, { unlockedAt: now - 5 * DAY }])),
    },
  }, 0, 0, now - 60 * DAY];
  yield ['every vision, honest two-year-old account', {
    trackers, logs: mkLogs(400), visions: stampAll(now - 10 * DAY),
  }, 5, 100, now - 730 * DAY];

  // ── WHOOP / Oura (item 124) ──
  yield ['WHOOP user, 120 days', bandState(120), 4, 30, now - 200 * DAY];
  yield ['WHOOP user, no account age', { ...bandState(60), visions: mkVisions(6) }, 2, 10];
}

/* What an honest user can stamp on day one — self-checks, savings,
   holidays, habits, coins, achievements, a wearable/food backfill, and
   every habit streak (a habit's start date can predate the account).
   4,550 xp; the ceiling on a brand-new account is 5,000. */
const DAY_ONE_VISIONS = [
  'check-brain', 'check-finance', 'check-fitness', 'check-social',
  'savings-first', 'savings-goals-3', 'savings-1k', 'savings-10k',
  'coins-1k', 'coins-5k', 'holiday-planned', 'holiday-done', 'habits-3',
  'ach-3', 'ach-10', 'ach-25', 'vitals-7', 'macros-7',
  'streak-7', 'streak-30', 'streak-100', 'streak-365',
];

/* Behaviour, not just agreement: a sanitised state must score exactly
   what its clean half scores, on both sides. Parity alone would pass if
   both files counted junk identically. */
function* behaviourCases() {
  const now = Date.now();
  const clean = {};
  for (let i = 0; i < 10; i++) clean[ymd(now - i * DAY)] = { t1: true };
  const trackers = [{ id: 't1', category: 'fitness', type: 'boolean' }];
  const junky = { ...clean };
  for (let i = 0; i < 300; i++) junky['k' + i] = { t1: true };
  for (let i = 2; i < 300; i++) junky[ymd(now + i * DAY)] = { t1: true };
  yield ['junk + future keys add nothing', { trackers, logs: junky }, { trackers, logs: clean }, {}, {}];
  const old = {};
  for (let i = 0; i < 2000; i++) old[ymd(now - i * DAY)] = { t1: true };
  const recent = {};
  for (let i = 0; i < 6; i++) recent[ymd(now - i * DAY)] = { t1: true };
  // A 4-day-old account: its window runs from the day before creation,
  // so at most six keys (days -5 .. 0) can count.
  yield ['pre-account history adds nothing', { trackers, logs: old }, { trackers, logs: recent },
    { createdAt: now - 4 * DAY }, {}];

  // Vision stamps outside the account's life are dropped: the dirty
  // state scores exactly its in-life half.
  const inLife = Object.fromEntries(VISIONS.slice(0, 6).map(v => [v.id, { unlockedAt: new Date(now - 3 * DAY).toISOString() }]));
  const outOfLife = {
    ...inLife,
    ...Object.fromEntries(VISIONS.slice(6, 14).map(v => [v.id, { unlockedAt: new Date(now - 90 * DAY).toISOString() }])),
    ...Object.fromEntries(VISIONS.slice(14, 20).map(v => [v.id, new Date(now + 3 * DAY).toISOString()])),
  };
  const ctx30 = { createdAt: now - 30 * DAY };
  yield ['pre-account and future vision stamps add nothing', { visions: outOfLife }, { visions: inLife }, ctx30, ctx30];

  // The ceiling never touches an honest day one: the day-one set on a
  // minutes-old account scores what it scores with no age known at all.
  const dayOne = Object.fromEntries(DAY_ONE_VISIONS.map(id => [id, { unlockedAt: new Date(now).toISOString() }]));
  yield ['honest day-one visions are not capped', { visions: dayOne }, { visions: dayOne },
    { createdAt: now - 60_000 }, {}];

  // WHOOP/Oura data adds nothing to a rating (item 124, D1 = exclude):
  // a band user's state scores exactly what it scores with the band
  // never connected — hand weights, typed sleep, Apple Health steps and
  // manual ticks only.
  const ctxBand = { createdAt: now - 200 * DAY };
  yield ['band data adds nothing (120 days)', bandState(120), bandState(120, { band: false }), ctxBand, ctxBand];
  yield ['band data adds nothing (no account age)', bandState(45), bandState(45, { band: false }), {}, {}];
}

const TOLERANCE = 1;
let checked = 0;
const failures = [];

/* Every case twice: fresh, and after a prestige. A prestige snapshots
   the raw points per category as profiles.prestige_baseline and both
   sides take it off — the app from its cached S.prestigeBaseline — so
   a baseline that one side ignored would leave the app at 99 while the
   leaderboard restarted the climb. Since 2026-10-21 a committed user
   prestiges every three months, so that is the common case, not an
   edge. Uneven on purpose: the OVR weights depend on which category
   is ahead after the subtraction. */
const BASELINES = [{}, { brain: 6, finance: 0, fitness: 40, social: 3.5 }];
for (const [name, S, friendCount, macroDays, createdAt = null] of cases()) {
  for (const baseline of BASELINES) {
    const c = clientDerive(S, { friendCount, macroDays, createdAt, baseline });
    const s = serverDerive(S, friendCount, baseline, macroDays, createdAt);
    const tag = Object.keys(baseline).length ? ' (after a prestige)' : '';
    for (const k of [...CATS, 'ovr']) {
      checked++;
      if (Math.abs(c[k] - s[k]) > TOLERANCE) {
        failures.push(`${name}${tag} · ${k}: app ${c[k]}, leaderboard ${s[k]} (off by ${c[k] - s[k]})`);
      }
    }
  }
}

for (const [name, dirty, clean, dirtyCtx, cleanCtx] of behaviourCases()) {
  const pairs = [
    ['app', clientDerive(dirty, dirtyCtx), clientDerive(clean, cleanCtx)],
    ['leaderboard',
      serverDerive(dirty, 0, {}, 0, dirtyCtx.createdAt ?? null),
      serverDerive(clean, 0, {}, 0, cleanCtx.createdAt ?? null)],
  ];
  for (const [side, d, c] of pairs) {
    for (const k of [...CATS, 'ovr']) {
      checked++;
      if (d[k] !== c[k]) failures.push(`${name} · ${side} ${k}: sanitised ${d[k]}, clean ${c[k]}`);
    }
  }
}

// The two copies of the band rule must strip exactly the same values.
for (const [name, S] of [
  ['band 120', bandState(120)],
  // The bar moved, the rule went, the tracker went (src/lib/trackers/past.js).
  ['band 40, a bar raised since', { ...bandState(40),
    trackers: BAND_TRACKERS.map(t => (t.id === 'bStepsB' ? { ...t, auto: { source: 'steps', threshold: 12000 }, earlier: [{ to: ymd(Date.now() - 20 * DAY), dailyGoal: null, weeklyTarget: null, auto: { source: 'steps', threshold: 9000 } }, { to: ymd(Date.now() - 3 * DAY), dailyGoal: null, weeklyTarget: null, auto: { source: 'steps', threshold: null } }] } : t)) }],
  ['band 40, a rule switched off since', { ...bandState(40),
    trackers: BAND_TRACKERS.map(t => { if (t.id !== 'bStepsB') return t; const { auto, ...rest } = t; return { ...rest, autoOff: true, earlier: [{ to: ymd(Date.now() - DAY), dailyGoal: null, weeklyTarget: null, auto }] }; }) }],
  ['band 40, a tracker removed', { ...bandState(40), trackers: BAND_TRACKERS.filter(t => t.id !== 'bStepsB'),
    removedTrackers: { bStepsB: { type: 'boolean', category: 'fitness', dailyGoal: null, auto: { source: 'steps', threshold: 12000 }, at: Date.now() }, junk: null, bRead: { type: 'number', dailyGoal: 9 } } }],
  ['band 10, no trackers list', { ...bandState(10), trackers: undefined }],
  ['band 30, steps tracker with its own bar', {
    ...bandState(30),
    trackers: BAND_TRACKERS.map(t => (t.id === 'bStepsB' ? { ...t, auto: { source: 'steps', threshold: 9000 } } : t)),
  }],
  ['no band data', bandState(20, { band: false })],
]) {
  const c = shareableView(S);
  const v = serverShareable(S);
  for (const key of ['vitalsLog', 'burnLog', 'logs', 'logsAuto']) {
    checked++;
    if (!isDeepStrictEqual(c[key], v[key])) failures.push(`band strip · ${name} · ${key}: app and server differ`);
  }
}

// A ten-day-old account cannot bank ten years: the capped fitness
// rating must sit far below the uncapped one.
{
  const now = Date.now();
  const logs = {};
  for (let i = 0; i < 3650; i++) logs[ymd(now - i * DAY)] = { t1: true };
  const S = { trackers: [{ id: 't1', category: 'fitness', type: 'boolean' }], logs };
  const capped = serverDerive(S, 0, {}, 0, now - 10 * DAY).fitness;
  const open = serverDerive(S, 0, {}, 0, null).fitness;
  checked++;
  if (!(capped < open / 2)) failures.push(`age cap: 10-day account scored ${capped}, uncapped ${open}`);
}

// Every vision stamped on a day-old account: the xp ceiling binds, on
// both sides, and by the same amount.
{
  const now = Date.now();
  const S = { visions: Object.fromEntries(VISIONS.map(v => [v.id, { unlockedAt: new Date(now).toISOString() }])) };
  const total = VISIONS.reduce((s, v) => s + (v.xp || 0), 0);
  for (const [side, capped, open] of [
    ['app', clientDerive(S, { createdAt: now - DAY }), clientDerive(S, {})],
    ['leaderboard', serverDerive(S, 0, {}, 0, now - DAY), serverDerive(S, 0, {}, 0, null)],
  ]) {
    checked++;
    if (!(total > 5100 && capped.ovr < open.ovr)) {
      failures.push(`vision ceiling (${side}): day-old account ovr ${capped.ovr}, uncapped ${open.ovr}, catalogue ${total} xp`);
    }
  }
}

// The two copies of the vision ceiling constants must agree — a drift
// here moves the leaderboard without moving the app.
{
  const read = f => readFileSync(join(root, f), 'utf8');
  const pick = (src, name) => (src.match(new RegExp(`const ${name} = ([\\d_]+);`)) || [])[1];
  for (const name of ['VISION_XP_BASE', 'VISION_XP_PER_DAY']) {
    checked++;
    const a = pick(read('src/lib/ratings/derive.js'), name);
    const b = pick(read('netlify/lib/recompute.js'), name);
    if (!a || a !== b) failures.push(`${name}: derive.js ${a}, recompute.js ${b}`);
  }
}

if (failures.length) {
  console.error(`✗ the app and the leaderboard disagree on ${failures.length} of ${checked} values\n`);
  for (const f of failures) console.error('  ' + f);
  console.error('\nsrc/lib/ratings/derive.js and netlify/lib/recompute.js have to');
  console.error('stay in step — whichever one you changed, change the other.');
  process.exit(1);
}
console.log(`✓ ratings parity — ${checked} values across ${[...cases()].length} states, within ${TOLERANCE}`);
