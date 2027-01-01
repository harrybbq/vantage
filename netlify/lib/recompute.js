/**
 * The rating, worked out on the server: the number friends, groups and the
 * boards see. Used by recompute-ratings, prestige-up, snapshot-ratings and
 * get-leaderboard, so all four do exactly the same sum.
 *
 * ── Two sets of rules live here (2026-12-30) ─────────────────────────
 * THE RULES are src/lib/ratings/rules.js (Track, Health and Social), the
 * same file the app runs. This side hands it the evidence, which the SQL
 * function rating_facts cuts out of the database, and keeps where each
 * climb started in profiles.rating_climb. See "The new rules" below.
 *
 * THE OLD RULES (Brain, Fitness, Social: everything from "Constants" to
 * recomputeOld) are kept on purpose, unchanged, for three things: they
 * answer until supabase/rating_climb_2026_12.sql has been run; they say
 * what an account's numbers were on the day it moved over, so none goes
 * down; and they still write prestige_baseline at each prestige, so
 * deploying the build before this one brings the old numbers back. They
 * mirror src/lib/ratings/derive.js by hand; check:parity holds the two
 * together. Change neither.
 *
 * docs/RANKING_SYSTEM.md has the rules in full.
 */

const { VISION_XP } = require('./visionXp');
const { serviceKeyHeaders } = require('./sbKeys');
const { rulesInstalled } = require('./ratingStep');
const { pool } = require('./pool');
const { shareableState } = require('./wearableShare');

// ── Constants (mirror derive.js) ─────────────────────────────────────────
const DAY_MS = 86_400_000;
const TIME_SPACING_MS = 7 * DAY_MS;
const SAVINGS_MIN_TARGET = 10;
const SAVINGS_TOTAL_CAP = 25_000;
const TRACKER_HISTORY_DAYS = 30;
const FULL_CREDIT_N = 8;
const TRACKER_CAP_N = 4;

function clamp(n, lo = 1, hi = 99) {
  return Math.max(lo, Math.min(hi, Math.round(n)));
}
function ymd(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}
/* Points → the 1-99 scale. Mirrors toRating in src/lib/ratings/derive.js
   — see the note there for the curve, why OVR comes from the weighted
   total rather than the mean, and what to bump alongside it. This copy
   exists because a number other people can see must not be computed on
   the machine of the person it flatters; `npm run check:parity` fails
   the build if the two ever disagree. */
const OVR_FULL = 170;
const BREADTH_WEIGHTS = [1, 0.5, 0.35];
// The four-category value, kept when Finance left (derive.js says why).
const PILLAR_FULL = OVR_FULL / 2.1;
const CURVE = 0.75;
// Finance left the rating on 2026-12-14 (mirror of derive.js): its points
// are still derived but count toward nothing, and `finance` reads 1.
const CATEGORIES = ['brain', 'fitness', 'social'];
function toRating(points, full) {
  if (!Number.isFinite(points) || points <= 0) return 1;
  // Rounded down: 99 only when the bar is full (mirrors derive.js).
  return clamp(Math.floor(1 + 98 * Math.pow(Math.min(1, points / full), CURVE)));
}

/* ── Which day keys count (mirror of derive.js) ──────────────────────
   `logs`, `vitalsLog` and `burnLog` are client-written maps keyed by
   day, and until 2026-09-30 every key counted as a day. So a state with
   ten thousand junk keys, or ten years of dates before the account
   existed, or dates in the future, scored as ten years of logging —
   which is how anyone could reach global #1 without doing anything.

   A key now counts only if it is a real calendar date (YYYY-MM-DD that
   round-trips), not after tomorrow (one day of slack for timezones
   ahead of UTC), and — when the account's creation time is known — not
   before the day before it was created (slack the other way). Lifetime
   day counts are also capped at the account's age in days, which the
   window already implies; the cap is kept explicit so a future change
   to the window cannot silently lift it.

   Unknown creation time (createdAt null) keeps today's behaviour for
   the lower bound: no floor, no cap. Honest users are unaffected either
   way — their keys are real, past dates.

   Achievements are NOT touched: undated ones still count unspaced,
   because legitimate accounts older than the createdAt stamp would lose
   rating they earned. That hole is known and waits on item 26.

   Known cost: history imported from before sign-up (an Apple Health
   export, a wearable's 30-day backfill on connect) stays in the user's
   data but does not count toward the rating. A public ranking should
   measure what happened while the account existed. */
const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function toMs(v) {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Date.parse(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/* ── Vision stamps (mirror of derive.js, 2026-09-30, item 44) ─────────
   Visions are stamped by the client (`S.visions[id] = { unlockedAt }`)
   and the server cannot re-run their checks — the predicates live in
   the app's module graph (see visionXp.js). So a state could stamp all
   34 on a day-old account and bank 8,200 xp. Two limits, both from the
   account's age, so an honest user never meets either:

   · A stamp dated before the account existed (a day's slack, as for
     day keys) or after tomorrow does not count. Undated stamps (none
     are written today; tolerated for anything legacy) still count, but
     inside the ceiling below.
   · The xp counted in total is at most VISION_XP_BASE +
     VISION_XP_PER_DAY × age in days. Past it, every counted vision is
     scaled by the same factor, so no category is favoured by which
     vision happened to be dropped.

   Why these numbers: of the 8,200 xp catalogue, what an honest user
   can meet on day one is ~4,550 — self-checks, savings, holidays,
   habits, coins, 25 achievements, a wearable or food backfill (2,800),
   plus all four habit-streak visions (1,750), because a habit's start
   date is the user's to set and "I quit two years ago" is true for
   some. The rest needs logged days in a row — 7, 30, 100 — and so
   arrives no faster than the ceiling grows: ~5,700 xp is reachable by
   day 30 against a ceiling of 8,000, the whole 8,200 by day 100
   against 15,000. The ceiling only bites on a state that claims more
   than its account could have done (a day-old account stamping all 34
   counts 5,000 of the 8,200).

   Unknown creation time: no floor, no ceiling, like the day keys. */
const VISION_XP_BASE = 5000;
const VISION_XP_PER_DAY = 100;

function dayWindow(createdAt, now = Date.now()) {
  const created = toMs(createdAt);
  const known = created != null && created <= now;
  return {
    min: known ? ymd(created - DAY_MS) : null,
    max: ymd(now + DAY_MS),
    cap: known ? Math.floor((now - created) / DAY_MS) + 3 : Infinity,
    stampFrom: known ? created - DAY_MS : null,
    stampUntil: now + DAY_MS,
    visionXpCap: known ? VISION_XP_BASE + VISION_XP_PER_DAY * Math.floor((now - created) / DAY_MS) : Infinity,
  };
}

/** A vision stamp's time in ms: `{ unlockedAt }`, an ISO string or ms. Null = undated. */
function stampMs(v) {
  if (v == null || typeof v === 'boolean') return null;
  return toMs(typeof v === 'object' ? v.unlockedAt : v);
}

function isCountableDay(key, win) {
  if (!DAY_KEY_RE.test(key)) return false;
  if (key > win.max) return false;
  if (win.min && key < win.min) return false;
  const t = Date.parse(key + 'T00:00:00Z');
  return Number.isFinite(t) && ymd(t) === key;
}

// ── Point sources ────────────────────────────────────────────────────────
function achievementPoints(state, category) {
  const list = state.achievements || [];
  let count = 0;
  for (const a of list) {
    if (a.category !== category) continue;
    if (!a.completed) continue;
    if (a.createdAt && a.completedAt) {
      if ((a.completedAt - a.createdAt) < TIME_SPACING_MS) continue;
    }
    count += 1;
  }
  if (count <= FULL_CREDIT_N) return count;
  return FULL_CREDIT_N + Math.sqrt((count - FULL_CREDIT_N) * FULL_CREDIT_N);
}

// Mirror of src/lib/trackers/done.js: a number tracker with a daily
// target (`dailyGoal`) is done at or above it, otherwise at any amount. A day
// before the target was changed keeps the one it had (`earlier`).
function trackerDone(t, v, day) {
  if (t.type === 'boolean') return !!v;
  const n = Number(v) || 0;
  const was = Array.isArray(t.earlier) ? t.earlier.find(e => e && day <= e.to) : null;
  const g = Number(was ? was.dailyGoal : t.dailyGoal);
  return g > 0 ? n >= g : n > 0;
}

function trackerPoints(state, category, win) {
  const trackers = (state.trackers || []).filter(t => t.category === category);
  if (!trackers.length) return 0;
  const logs = state.logs || {};
  const today = Date.now();
  let total = 0;
  for (const t of trackers) {
    let hits = 0;
    for (let i = 0; i < TRACKER_HISTORY_DAYS; i++) {
      const k = ymd(today - i * DAY_MS);
      if (win.min && k < win.min) break;
      const v = logs[k]?.[t.id];
      if (trackerDone(t, v, k)) hits++;
    }
    total += (hits / TRACKER_HISTORY_DAYS) * 10;
  }
  return Math.min(total, TRACKER_CAP_N * 10);
}

/* Days you showed up in a category, DAY_POINTS each, for life. Fitness
   counts a ticked tracker, a vitals entry or logged activity as showing
   up, and on-target macro days (a count without dates) as a floor.
   Mirrors pillarDays in derive.js. */
const DAY_POINTS = 1;
const loggedTruthy = v => v !== false && v !== 0 && v != null && v !== '';

function pillarDays(state, category, win, macroDays = 0) {
  const days = new Set();
  const ids = new Set((state.trackers || []).filter(t => t.category === category).map(t => t.id));
  if (ids.size) {
    const logs = state.logs || {};
    for (const key of Object.keys(logs)) {
      if (!isCountableDay(key, win)) continue;
      const day = logs[key] || {};
      for (const id of ids) if (loggedTruthy(day[id])) { days.add(key); break; }
    }
  }
  if (category === 'fitness') {
    const vitals = state.vitalsLog || {};
    for (const key of Object.keys(vitals)) {
      const e = vitals[key];
      if (e && (e.weight != null || e.sleep != null || e.rhr != null) && isCountableDay(key, win)) days.add(key);
    }
    const burn = state.burnLog || {};
    for (const key of Object.keys(burn)) {
      const list = Array.isArray(burn[key]) ? burn[key] : [];
      if (list.some(a => Number(a?.kcal) > 0) && isCountableDay(key, win)) days.add(key);
    }
  }
  let n = Math.min(days.size, win.cap);
  if (category === 'fitness') n = Math.max(n, Math.max(0, Math.min(macroDays || 0, win.cap)));
  return n;
}
const dayPoints = (state, category, win, macroDays) => pillarDays(state, category, win, macroDays) * DAY_POINTS;

function savingsPoints(state) {
  const goals = (state.savings || []).filter(g => (g.target || 0) >= SAVINGS_MIN_TARGET);
  if (!goals.length) return 0;
  let target = 0, current = 0;
  for (const g of goals) {
    const cap = SAVINGS_TOTAL_CAP - target;
    if (cap <= 0) break;
    const t = Math.min(g.target, cap);
    const c = Math.min(g.current || 0, t);
    target += t; current += c;
  }
  if (target <= 0) return 0;
  const completion = current / target;
  const scale = Math.min(1, target / SAVINGS_TOTAL_CAP);
  return completion * 30 * (0.5 + 0.5 * scale);
}

function selfCheckPoints(score) {
  if (!score?.result) return 0;
  const result = Math.max(70, Math.min(130, score.result));
  return ((result - 70) / 60) * 4 + 2;
}
const brainScorePoints      = s => selfCheckPoints(s.brainScore);
const financeScorePoints    = s => selfCheckPoints(s.financeScore);
const fitnessScorePoints    = s => selfCheckPoints(s.fitnessScore);
const socialSelfCheckPoints = s => selfCheckPoints(s.socialScore);

function socialPoints(state, friendCount = 0, win) {
  const friends = Math.min(friendCount, 20);
  const logs = state.logs || {};
  const today = Date.now();
  let activeDays = 0;
  for (let i = 0; i < 30; i++) {
    const k = ymd(today - i * DAY_MS);
    if (win.min && k < win.min) break;
    if (logs[k] && Object.keys(logs[k]).length > 0) activeDays++;
  }
  return (friends / 20) * 12 + (activeDays / 30) * 16;
}

/**
 * Count the user's lifetime "on-target" nutrition days server-side:
 * days with a daily summary whose calories land between 50% and 130%
 * of the CURRENT calorie goal (goal changes over time — accepted
 * approximation, documented in RANKING_SYSTEM.md). The client passes
 * its own cached count via ctx for the local preview; this count is
 * the canonical one.
 */
async function fetchMacroDays(userId, { supabaseUrl, serviceKey }) {
  const headers = serviceKeyHeaders(serviceKey);
  try {
    const goalRes = await fetch(
      `${supabaseUrl}/rest/v1/nutrition_macros?user_id=eq.${userId}&name=eq.Calories&select=daily_goal`,
      { headers }
    );
    const goal = goalRes.ok ? Number((await goalRes.json())[0]?.daily_goal) : 0;
    if (!goal || goal <= 0) return 0;
    const lo = Math.round(goal * 0.5), hi = Math.round(goal * 1.3);
    const cntRes = await fetch(
      `${supabaseUrl}/rest/v1/nutrition_daily_summary?user_id=eq.${userId}&calories=gte.${lo}&calories=lte.${hi}&select=log_date`,
      { headers: { ...headers, Prefer: 'count=exact', Range: '0-0' } }
    );
    if (!cntRes.ok) return 0;
    const range = cntRes.headers.get('content-range') || '';
    const total = parseInt(range.split('/')[1]);
    return Number.isFinite(total) ? total : 0;
  } catch {
    return 0;
  }
}

/**
 * Vision points for one category — the same arithmetic as the client's
 * `visionPoints` in src/lib/ratings/derive.js, reading the mirrored XP
 * table in ./visionXp.js.
 *
 * What this replaced: every vision priced at a flat 8 xp, split four
 * ways. The real catalogue runs 50–1000 xp and totals 5,100, so the
 * server was scoring the whole set as 176 and reporting an OVR around
 * half what the app showed the same user. That is the "leaderboard is
 * stuck at the wrong number" bug — not staleness. See visionXp.js.
 *
 * A vision with no category counts a quarter toward each of the four,
 * exactly as on the client.
 *
 * Stamps outside the account's lifetime are dropped and the total is
 * held to the age ceiling — see "Vision stamps" at dayWindow.
 */
function countedVisions(state, win) {
  const stamped = state.visions || {};
  const ids = [];
  let xp = 0;
  for (const id of Object.keys(stamped)) {
    const def = VISION_XP[id];
    if (!def || !def.xp) continue;
    const t = stampMs(stamped[id]);
    if (t != null && (t > win.stampUntil || (win.stampFrom != null && t < win.stampFrom))) continue;
    ids.push(id);
    xp += def.xp;
  }
  return { ids, scale: xp > win.visionXpCap ? win.visionXpCap / xp : 1 };
}

const VISION_XP_PER_POINT = 40;

function visionPoints(state, category, win) {
  const { ids, scale } = countedVisions(state, win);
  let points = 0;
  for (const id of ids) {
    const def = VISION_XP[id];
    if (def.category && def.category !== category) continue;
    const weight = def.category ? 1 : 0.25;
    points += (def.xp / VISION_XP_PER_POINT) * weight;
  }
  return points * scale;
}

// ── Public API ───────────────────────────────────────────────────────────

/**
 * Raw per-category point sums BEFORE the sqrt rating curve. Exposed so
 * prestige-up.js can snapshot them as the new competitive baseline.
 * `createdAt` (ISO string or ms) is when the account was created; null
 * means unknown, which leaves day keys unfloored and uncapped.
 */
function derivePoints(rawState, friendCount = 0, macroDays = 0, createdAt = null) {
  const win = dayWindow(createdAt);
  // Item 124 / D1: WHOOP- and Oura-derived values never move a number
  // other people see. Same rule as the client (derive.js) and the AI
  // coach guard — see ./wearableShare.js.
  const state = shareableState(rawState || {});
  return {
    brain:
      brainScorePoints(state) +
      dayPoints(state, 'brain', win) +
      trackerPoints(state, 'brain', win) * 1.0 +
      achievementPoints(state, 'brain') * 2.5 +
      visionPoints(state, 'brain', win),
    finance:
      financeScorePoints(state) +
      dayPoints(state, 'finance', win) +
      savingsPoints(state) +
      trackerPoints(state, 'finance', win) * 1.0 +
      achievementPoints(state, 'finance') * 2.5 +
      visionPoints(state, 'finance', win),
    fitness:
      fitnessScorePoints(state) +
      // nutrition rows are client-written too, so the same age cap holds
      dayPoints(state, 'fitness', win, macroDays) +
      trackerPoints(state, 'fitness', win) * 1.0 +
      achievementPoints(state, 'fitness') * 2.5 +
      visionPoints(state, 'fitness', win),
    social:
      socialSelfCheckPoints(state) +
      dayPoints(state, 'social', win) +
      socialPoints(state, friendCount, win) +
      achievementPoints(state, 'social') * 2.5 +
      visionPoints(state, 'social', win),
  };
}

/**
 * Points → 1-99 ratings. `baseline` is the prestige snapshot
 * (profiles.prestige_baseline): per-category raw points captured at
 * prestige time, subtracted here so the post-prestige climb starts
 * from the floor without wiping any user data. {} = no prestige yet.
 *
 * OVR is the weighted total — best category in full, the rest by
 * BREADTH_WEIGHTS — not the mean of the four. Mirrors ratingsFromPoints
 * in derive.js.
 */
function deriveRatings(state, friendCount = 0, baseline = {}, macroDays = 0, createdAt = null) {
  const pts = derivePoints(state, friendCount, macroDays, createdAt);
  const adj = {};
  for (const c of CATEGORIES) adj[c] = Math.max(0, pts[c] - (Number(baseline?.[c]) || 0));
  const total = CATEGORIES.map(c => adj[c]).sort((a, b) => b - a)
    .reduce((sum, v, i) => sum + v * BREADTH_WEIGHTS[i], 0);
  return {
    brain:   toRating(adj.brain, PILLAR_FULL),
    finance: 1,   // retired 2026-12-14
    fitness: toRating(adj.fitness, PILLAR_FULL),
    social:  toRating(adj.social, PILLAR_FULL),
    ovr:     toRating(total, OVR_FULL),
  };
}

/* The state keys the maths above reads — and nothing else. The state
   is ~1 MB, most of it base64 images and logs the rating never looks
   at, and this runs on every recompute and every stale leaderboard
   open. A JSON-path projection hands back only these, which is the
   difference between moving a megabyte and moving the part that
   counts on a Micro instance. Add a key here when a point source
   starts reading a new one, or it will silently read as empty. */
const RATING_STATE_KEYS = [
  'achievements', 'trackers', 'logs', 'savings', 'visions',
  'brainScore', 'financeScore', 'fitnessScore', 'socialScore',
  'vitalsLog', 'burnLog',
  // Read by wearableShare to tell an auto-tick from a band apart from
  // one the user made. Small: { day: { trackerId: source } }, and what is
  // kept of a tracker that was removed (src/lib/trackers/past.js).
  'logsAuto', 'removedTrackers',
];
const RATING_STATE_SELECT = RATING_STATE_KEYS.map(k => `${k}:state->${k}`).join(',');

/**
 * When the account was created, from the auth server — profiles has no
 * created_at. Callers that already verified the user's JWT hold this
 * from /auth/v1/user and should pass it in instead; this is the
 * fallback. Null on any failure, which means "no floor, no cap" rather
 * than a wrong one.
 */
async function fetchCreatedAt(userId, { supabaseUrl, serviceKey }) {
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/admin/users/${userId}`, {
      headers: serviceKeyHeaders(serviceKey),
    });
    if (!res.ok) return null;
    return (await res.json())?.created_at || null;
  } catch {
    return null;
  }
}

/* The old rules walk every day of a state for every tracker in it, and a state
   is written by its owner, so what they are handed is cut to many times what
   anybody has. Without this one account could keep the nightly job busy until
   Netlify stopped it, for everybody. The new rules hold themselves to the
   same (LIMITS in rules.js). */
const OLD_LIMITS = { days: 4000, trackers: 200, cells: 200, burns: 100, changes: 100, list: 10_000 };
const objects = (v, n) => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object').slice(0, n) : v);
function boundedState(state) {
  const out = { ...state };
  const firstKeys = (o, n) => { const k = Object.keys(o); return k.length <= n ? o : Object.fromEntries(k.slice(0, n).map(x => [x, o[x]])); };
  for (const key of ['logs', 'logsAuto', 'vitalsLog', 'burnLog']) {
    const all = state[key];
    if (!all || typeof all !== 'object') continue;
    const days = Object.keys(all).filter(d => DAY_KEY_RE.test(d)).sort().slice(-OLD_LIMITS.days);
    out[key] = Object.fromEntries(days.map(d => [d, Array.isArray(all[d]) ? all[d].slice(0, OLD_LIMITS.burns)
      : all[d] && typeof all[d] === 'object' ? firstKeys(all[d], OLD_LIMITS.cells) : all[d]]));
  }
  out.trackers = objects(state.trackers, OLD_LIMITS.trackers);
  if (Array.isArray(out.trackers)) out.trackers = out.trackers.map(t => (Array.isArray(t.earlier) && t.earlier.length > OLD_LIMITS.changes ? { ...t, earlier: t.earlier.slice(-OLD_LIMITS.changes) } : t));
  const gone = state.removedTrackers;
  if (gone && typeof gone === 'object') out.removedTrackers = Object.fromEntries(Object.entries(gone).filter(([, r]) => r && typeof r === 'object').slice(-OLD_LIMITS.trackers).map(([id, r]) => [id, Array.isArray(r.earlier) ? { ...r, earlier: r.earlier.slice(-OLD_LIMITS.changes) } : r]));
  out.achievements = objects(state.achievements, OLD_LIMITS.list);
  out.savings = objects(state.savings, OLD_LIMITS.list);
  for (const k of ['trackers', 'achievements', 'savings']) if (out[k] === undefined) delete out[k];
  return out;
}

/**
 * What the old rules make of a state, or `otherwise` when they cannot read it.
 * They trust its shape, and one saved wrong threw here at every try: that
 * account could never have moved over. Only the arithmetic goes in `fn`: a
 * state that could not be FETCHED is another matter, and still throws.
 */
function byOldRules(fn, otherwise) {
  try { return fn(); } catch (e) { console.warn('old rating rules could not read a state:', e.message); return otherwise; }
}

/** The state keys the old rules read, and nothing else of the state. Throws when it cannot be read. */
async function readRatingState(userId, { supabaseUrl, serviceKey }) {
  const stateRes = await fetch(
    `${supabaseUrl}/rest/v1/user_data?id=eq.${userId}&select=${RATING_STATE_SELECT}`,
    { headers: serviceKeyHeaders(serviceKey) }
  );
  if (!stateRes.ok) throw new Error('state read failed');
  const row = (await stateRes.json())?.[0] || {};
  const state = {};
  for (const k of RATING_STATE_KEYS) if (row[k] != null) state[k] = row[k];
  return boundedState(state);
}

/**
 * Everything the rating is computed from, read ONCE: the projected
 * state, the friend count, the prestige row and the macro-day count.
 * prestige-up uses this directly so the value it guards on and the
 * baseline it stores come from the same read — reading twice is what
 * let a state be emptied in between.
 */
async function loadRatingInputs(userId, { supabaseUrl, serviceKey }, { createdAt } = {}) {
  const headers = serviceKeyHeaders(serviceKey);
  const state = await readRatingState(userId, { supabaseUrl, serviceKey });

  const friendsRes = await fetch(
    `${supabaseUrl}/rest/v1/friendships?status=eq.accepted&or=(requester_id.eq.${userId},addressee_id.eq.${userId})&select=requester_id`,
    { headers }
  );
  const friends = friendsRes.ok ? (await friendsRes.json()).length : 0;

  // Prestige baseline: raw points snapshotted at prestige time. The
  // canonical (friend-visible) ratings are computed net of it so each
  // prestige climb restarts from the floor. It is returned to the app,
  // which caches it as S.prestigeBaseline and subtracts it the same way.
  const profRes = await fetch(
    `${supabaseUrl}/rest/v1/profiles?id=eq.${userId}&select=prestige,prestige_baseline`,
    { headers }
  );
  const prof = profRes.ok ? (await profRes.json())[0] : null;

  const macroDays = await fetchMacroDays(userId, { supabaseUrl, serviceKey });
  const created = createdAt !== undefined ? createdAt : await fetchCreatedAt(userId, { supabaseUrl, serviceKey });

  return {
    state,
    friends,
    profile: prof,
    prestige: prof?.prestige || 0,
    baseline: prof?.prestige_baseline || {},
    macroDays,
    createdAt: created || null,
  };
}

/** Write the canonical ratings to profiles. Throws on failure. */
async function writeRatings(userId, ratings, { supabaseUrl, serviceKey }) {
  const computedAt = new Date().toISOString();
  const patchRes = await fetch(
    `${supabaseUrl}/rest/v1/profiles?id=eq.${userId}`,
    {
      method: 'PATCH',
      headers: serviceKeyHeaders(serviceKey, {
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      }),
      body: JSON.stringify({
        ratings,
        ratings_ovr: ratings.ovr,
        ratings_computed_at: computedAt,
      }),
    }
  );
  if (!patchRes.ok) {
    // Detail stays in the server log; callers return a generic error.
    const detail = await patchRes.text().catch(() => '');
    console.error('recompute: profile patch failed', patchRes.status, detail.slice(0, 300));
    throw new Error('profile patch failed');
  }
  return computedAt;
}

/** The whole old sum, for a server where the new rules are not on yet. */
async function recomputeOld(userId, env, opts = {}) {
  const inp = await loadRatingInputs(userId, env, opts);
  const ratings = deriveRatings(inp.state, inp.friends, inp.baseline, inp.macroDays, inp.createdAt);
  const computedAt = await writeRatings(userId, ratings, env);
  return { ratings, computedAt, prestige: inp.prestige, baseline: inp.baseline, inputs: ratingInputsOf(inp), climb: null, step: null };
}

/** What the app needs to repeat this sum (see recomputeUser). */
function ratingInputsOf(inp) {
  return { friends: inp.friends || 0, macroDays: inp.macroDays || 0, createdAt: inp.createdAt || null };
}

/* ══ The new rules ════════════════════════════════════════════════════ */

/** In profiles.ratings beside the numbers: these rules made them. Same as RULES_MARK in rules.js. */
const RULES_MARK = 2;

/* A CommonJS file cannot `require` an ES module on Lambda, but it may
   `import()` one, and the bundler follows it. The three functions that are
   themselves CommonJS are bundled with esbuild for this (netlify.toml); the
   .mjs ones always are. */
let rulesModule = null;
function rules() {
  if (!rulesModule) {
    rulesModule = import('../../src/lib/ratings/rules.js').then(m => (m.climbNumbers ? m : m.default));
    rulesModule.catch(() => { rulesModule = null; });
  }
  return rulesModule;
}

const enc = encodeURIComponent;
const timeOf = v => { const t = v ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : null; };

/**
 * Everything the new rules are worked out from, in ONE request: dates, ids,
 * tracker amounts and targets, an activity's calories and steps, and counts
 * (supabase/rating_climb_2026_12.sql). Null when the database has
 * no such function yet, and only then: that keeps the old rules on, for the
 * app and the boards alike. Any other failure throws, so a bad minute at the
 * database can never be read as "back to the old rules".
 */
async function readFacts(userId, { supabaseUrl, serviceKey }) {
  const res = await fetch(`${supabaseUrl}/rest/v1/rpc/rating_facts`, {
    method: 'POST',
    headers: serviceKeyHeaders(serviceKey, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ p_user: userId }),
  });
  if (res.ok) {
    const facts = await res.json();
    if (!facts || facts.v !== 1) throw new Error('rating facts unreadable');
    return facts;
  }
  const body = await res.json().catch(() => null);
  if (res.status === 404 && body?.code === 'PGRST202') return null;   // PostgREST: no function by that name
  throw new Error(`rating facts read ${res.status}`);
}

/* A rating set by hand (admin-set-rating) is nobody's score: it must not be
   kept as "the number they had". Older ones are known by the time inside. */
const setByHand = r => !!(r && (r.hand || r.computedAt));

/** The numbers on the profile, as { brain, fitness, social, ovr }, or null when
 *  there are none, they were set by hand, or they are from before the last prestige. */
function storedNumbers(profile) {
  const at = timeOf(profile?.ratings_computed_at), up = timeOf(profile?.prestiged_at), r = profile?.ratings;
  if (at == null || !r || setByHand(r) || (up != null && at < up)) return null;
  const n = v => clamp(Number(v) || 1);
  return { brain: n(r.brain), fitness: n(r.fitness), social: n(r.social), ovr: n(profile.ratings_ovr) };
}

/**
 * Where one account stands under the new rules, or null while they are not
 * on. Reads only; saveStanding writes.
 *
 * Three ways an account gets its climb:
 *   · it has one: use it;
 *   · it is new since the change and was never rated: it starts from nothing;
 *   · anyone else moves over now. Each number starts at the higher of what
 *     it reads today (the old rules, asked one last time, and the number on
 *     the profile, which is what people have been seeing) and up to fifteen
 *     points of what was really done since the last prestige. No number can
 *     go down on the day, OVR included (rules.js startClimb).
 *
 * The third also covers the rules having been off for a while: an old build
 * writes ratings without RULES_MARK, or prestiges someone without touching
 * their climb, and either is seen here.
 *
 * opts.own        the person's own app is asking, so they are here now
 * opts.createdAt  when the account was made, if the caller holds it
 */
async function standing(userId, env, { createdAt = null, own = false, now = Date.now() } = {}) {
  const facts = await readFacts(userId, env);
  if (!facts) return null;
  const R = await rules();
  const profile = facts.profile || null;
  const state = facts.state || {};
  const server = { food: facts.food, friends: facts.friends, weeks: facts.weeks, two: facts.two };
  const created = createdAt || facts.created_at || null;
  const raw = profile?.rating_climb || null;
  const prestiged = timeOf(profile?.prestiged_at);

  let seen = now;
  if (!own) {
    // Last about: their own heartbeat (blank when they hide it), or the newest thing they put in.
    const today = R.dayOf(now);
    const days = [...R.daysOf(state, server, { first: facts.since, last: today }).keys()].sort();
    const newest = days.length ? Date.parse(`${days[days.length - 1]}T12:00:00Z`) : 0;
    seen = Math.min(now, Math.max(newest, timeOf(profile?.last_active_at) || 0, timeOf(created) || 0));
  }

  let climb = R.cleanClimb(raw);
  // Prestiged since by a build that knows nothing of climbs.
  if (climb && prestiged != null && prestiged > (timeOf(climb.at) ?? Infinity)) climb = null;
  const rated = timeOf(profile?.ratings_computed_at) != null;
  const marked = !rated || setByHand(profile?.ratings) || profile?.ratings?.rules === RULES_MARK;

  let step = raw?.step || null, fresh = false;
  if (!climb || !marked) {
    const { FORMULA_EPOCH_ISO } = require('./ratingsEpoch');
    const at = new Date(now).toISOString();
    const isNew = !climb && !rated && !(profile?.prestige > 0) && (timeOf(created) ?? 0) >= Date.parse(FORMULA_EPOCH_ISO);
    fresh = true;
    if (isNew) {
      climb = R.newClimb({ from: R.fromCreation(created), at });
    } else {
      // One more read, once in an account's life: the keys the old rules looked at.
      const whole = await readRatingState(userId, env);
      const today = byOldRules(() => deriveRatings(whole, facts.friend_count || 0, profile?.prestige_baseline || {}, facts.macro_days || 0, created),
        { brain: 1, finance: 1, fitness: 1, social: 1, ovr: 1 });
      const shown = storedNumbers(profile);
      const old = { ...today };
      if (shown) for (const k of ['brain', 'fitness', 'social', 'ovr']) old[k] = Math.max(today[k], shown[k]);
      // A prestige from before its date was kept: the last thirty days.
      const since = prestiged != null ? R.dayOf(prestiged)
        : profile?.prestige > 0 ? R.addDays(R.dayOf(now), -30) : R.fromCreation(created);
      climb = R.startClimb(state, server, { old, since, base: climb, now, seen, at });
      const by = R.climbNumbers(state, climb, { server, now, seen }).ovr - old.ovr;
      step = { at, by: Math.max(0, by) };
    }
  }
  return {
    R, state, server, seen, now, profile, climb, step, fresh,
    ratings: R.climbNumbers(state, climb, { server, now, seen }),
    prestige: profile?.prestige || 0,
    baseline: profile?.prestige_baseline || {},
    inputs: { friends: facts.friend_count || 0, macroDays: facts.macro_days || 0, createdAt: created },
    was: raw,
  };
}

/** The climb as the column holds it: no dates of anybody's days. */
const climbRow = (climb, step) => ({ v: climb.v, at: climb.at, from: climb.from, start: climb.start, extra: climb.extra, ...(step ? { step } : {}) });
/** And as the app caches it (S.ratingClimb): with the dates it cannot see for itself. */
const climbForApp = (climb, server) => ({
  v: climb.v, at: climb.at, from: climb.from, start: climb.start, extra: climb.extra,
  food: server.food || [], friends: server.friends || [], weeks: server.weeks || [], two: server.two || [],
});

/**
 * Write a standing to the profile, on condition that the climb there is
 * still the one it was worked out from. A recompute that read the profile
 * just before a prestige would otherwise put the old climb, and its 99,
 * back over the new one. → the time written, or null when it had moved.
 */
async function saveStanding(userId, st, { supabaseUrl, serviceKey }) {
  const computedAt = new Date(st.now).toISOString();
  if (!st.profile) return computedAt;                     // no profile row yet: nothing to write to, as before
  const same = !st.was ? '&rating_climb=is.null' : st.was.at ? `&rating_climb->>at=eq.${enc(st.was.at)}` : '';
  const res = await fetch(`${supabaseUrl}/rest/v1/profiles?id=eq.${userId}${same}&select=id`, {
    method: 'PATCH',
    headers: serviceKeyHeaders(serviceKey, { 'Content-Type': 'application/json', Prefer: 'return=representation' }),
    body: JSON.stringify({
      ratings: { ...st.ratings, rules: RULES_MARK },
      ratings_ovr: st.ratings.ovr,
      ratings_computed_at: computedAt,
      ...(st.fresh ? { rating_climb: climbRow(st.climb, st.step) } : {}),
    }),
  });
  if (!res.ok) {
    console.error('recompute: profile patch failed', res.status, (await res.text().catch(() => '')).slice(0, 300));
    throw new Error('profile patch failed');
  }
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) && rows.length ? computedAt : null;
}

/**
 * End-to-end recompute for one user: read, work out, write the profile.
 * Used by recompute-ratings.js, snapshot-ratings.js and get-leaderboard.js.
 * `opts.createdAt`: the account's creation time if the caller already has
 * it. `opts.own`: true when the person's own app is asking.
 *
 * Returns { ratings, computedAt, prestige, baseline, inputs, climb, step },
 * throws on failure. `climb` goes back to the app, which caches it as
 * S.ratingClimb and does the same sum with the same file; null tells it the
 * new rules are not on, and it answers with the old ones. `baseline` and
 * `inputs` are what the old rules need for that (S.prestigeBaseline,
 * S.ratingInputs), and are sent either way.
 */
async function recomputeUser(userId, env, opts = {}) {
  for (let i = 0; i < 3; i++) {
    const st = await standing(userId, env, opts);
    if (!st) return recomputeOld(userId, env, opts);
    const computedAt = await saveStanding(userId, st, env);
    if (computedAt) return { ratings: st.ratings, computedAt, prestige: st.prestige, baseline: st.baseline, inputs: st.inputs, climb: climbForApp(st.climb, st.server), step: st.step };
  }
  throw new Error('climb kept moving');
}

/**
 * Recompute, in place, the profiles in `profiles` whose stored rating is not
 * by the current rules: older than the last change (ratingsEpoch.js
 * oldFormula), or never moved over to the new ones. At most `cap` of them,
 * a few at a time. Each is one small read (rating_facts) and one write; an
 * account moving over reads its state's rating keys once as well. Mutates
 * and returns the profile objects: ratings, ratings_ovr,
 * ratings_computed_at, step.
 *
 * Nobody waits on one account. One that fails, or takes longer than
 * `eachMs`, keeps its stored values and the rest go on; after `budgetMs`
 * no more are started. Whoever is left is found again by the next caller.
 */
async function refreshOldFormula(profiles, env, { cap = 25, eachMs = 4000, budgetMs = 4000, recompute = recomputeUser } = {}) {
  const stale = (await needRefresh(profiles, env)).slice(0, cap);
  if (!stale.length) return profiles;
  const { results, notReached } = await pool(stale, 8, p => within(eachMs, recompute(p.id, env)), { deadline: Date.now() + budgetMs });
  const failed = results.filter(d => !d.ok);
  if (failed.length || notReached) console.warn(`rating refresh: ${failed.length} failed or too slow, ${notReached} left for next time`);
  results.forEach(d => {
    if (!d.ok) return;
    const p = d.item;
    p.ratings = d.value.climb ? { ...d.value.ratings, rules: RULES_MARK } : d.value.ratings;
    p.ratings_ovr = d.value.ratings.ovr;
    p.ratings_computed_at = d.value.computedAt;
    if (d.value.step) p.step = d.value.step;
  });
  return profiles;
}

/** A promise, or an error if it takes longer than `ms`. */
function within(ms, promise) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`took longer than ${ms} ms`)), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/** The ones refreshOldFormula would redo. `ratings` must have been selected. */
async function needRefresh(profiles, env) {
  const { oldFormula } = require('./ratingsEpoch');
  const rated = (profiles || []).filter(p => p && p.id && p.ratings_ovr != null);
  const stale = rated.filter(p => oldFormula(p.ratings_computed_at));
  const waiting = rated.filter(p => !oldFormula(p.ratings_computed_at) && !setByHand(p.ratings) && p.ratings?.rules !== RULES_MARK);
  if (waiting.length && await rulesInstalled(env).catch(() => false)) stale.push(...waiting);
  return stale;
}

module.exports = {
  deriveRatings, derivePoints, recomputeUser, fetchMacroDays, refreshOldFormula, needRefresh,
  loadRatingInputs, writeRatings, fetchCreatedAt, ratingInputsOf, RATING_STATE_KEYS,
  standing, saveStanding, readRatingState, boundedState, byOldRules, climbRow, climbForApp, setByHand, RULES_MARK,
};
