/**
 * The rating's rules (owner, 2026-12-30): "New rules, called Track,
 * Health and Social". In one line, for the person: each tab has a
 * number; use a tab on a day and its number goes up.
 *
 *   Track    1 for a day you tick any tracker, or put an event or a trip
 *            in the calendar · 3 for a goal finished (two a week, and at
 *            least seven days after you made it)
 *   Health   1 for a day you log food, vitals, activity or a gym session
 *            · half on top for a day a habit was kept
 *   Social   1 for a day you and a friend both write · 2 for a new friend
 *            (the first four a climb) · 2 for a league week
 *   Shared   a tick on a Health or Social tracker is worth two thirds to
 *            Track and two thirds to that number, when nothing better
 *            fills the day. OVR takes the best number in full and the
 *            next at half, so that is about one whole day.
 *
 * A section pays once a day however much you do in it. Everything counts
 * from the last prestige and nothing decays: a day off is a day the
 * number stands still.
 *
 * ── One file, both sides ─────────────────────────────────────────────
 * The app runs this on S so the number moves as you tick; the Netlify
 * functions run this same file (netlify/lib/recompute.js) because a
 * number other people see must not be worked out on the machine of the
 * person it flatters. The old rules were two hand-kept copies. These
 * cannot drift, provided both sides are given the same evidence, so the
 * server hands over a slimmed S (supabase/rating_climb_2026_12.sql) and
 * everything about what counts is decided here.
 *
 * ── What the app cannot see for itself ───────────────────────────────
 * Food days, friends, league weeks and the days both people wrote live in
 * tables. The server sends their dates (never a word of a message) with
 * the climb, and the app caches the lot as S.ratingClimb:
 *
 *   { v: 1, at, from, start: { brain, fitness, social }, extra,
 *     food: [day], friends: [day], weeks: [Monday], two: [day] }
 *
 *   from    the last day that does NOT count: the day of the last
 *           prestige, or the day before these rules began for you
 *   start   points each number set out with. Zero after a prestige; on
 *           the day the rules changed, whatever keeps the number from
 *           going down (startClimb)
 *   extra   points added to OVR alone, for the same reason
 *
 * No S.ratingClimb means the server has not said these rules are on
 * (the SQL file has not been run): derive.js still answers.
 *
 * ── Days ─────────────────────────────────────────────────────────────
 * The state's own day keys are taken as they are. A moment in time (an
 * event added, a goal finished, a slip) is the UTC day it fell on, on
 * both sides: the server cannot know the phone's time zone, and the
 * league and the snapshots already run on UTC.
 *
 * Points are added up in sixths, as whole numbers, so two sides that
 * count the same things in another order still agree to the last digit.
 *
 * Pure. No React, no network; the clock comes in as `now`.
 */
import { trackerDone } from '../trackers/done.js';
import { shareableView } from '../wearables/strip.js';
import { isCut, periods, budgetOf } from '../habits/cutdown.js';
import { runsOf, slipTimes, MAX_RUNS } from '../habits/progress.js';
import { RATING_IDS } from './names.js';

export const RULES_V = 1;
/** Stored inside profiles.ratings beside the numbers: which rules made them. */
export const RULES_MARK = 2;

const DAY = 86_400_000;
export const PAY = Object.freeze({ day: 6, share: 4, kept: 3, goal: 18, friend: 12, week: 12 }); // in sixths of a day
export const GOALS_A_WEEK = 2;
export const GOAL_AGE_DAYS = 7;
export const FRIENDS_A_CLIMB = 4;
/** A league week is yours if you used the app on this many of its days. */
export const WEEK_DAYS = 3;
/** A kept habit day counts while you are about: up to this long after you were last seen. */
export const SEEN_DAYS = 7;
/** On the day the rules changed, the most that real use since the last prestige can start a number with. */
export const START_CAP = 15;

export const OVR_FULL = 170;
export const NUMBER_FULL = OVR_FULL / 1.6;   // each number's own bar: 106.25
export const WEIGHTS = Object.freeze([1, 0.5, 0.35]);
const CURVE = 0.75;

/* ── Points and numbers ─────────────────────────────────────────────── */

/** Points → 1 to 99, rounded DOWN, so 99 means the bar is full. */
export function toNumber(points, full) {
  if (!Number.isFinite(points) || points <= 0) return 1;
  return Math.max(1, Math.min(99, Math.floor(1 + 98 * Math.pow(Math.min(1, points / full), CURVE) + 1e-9)));
}

/** The fewest points that read as `n`: toNumber, backwards. */
export function pointsFor(n, full) {
  const v = Math.max(1, Math.min(99, Math.floor(Number(n) || 1)));
  return v <= 1 ? 0 : full * Math.pow((v - 1) / 98, 1 / CURVE) + 1e-6;
}

const zero = () => ({ brain: 0, fitness: 0, social: 0 });

/** The OVR total: best number in full, the next at half, the last at a third. */
export function ovrPoints(points) {
  return RATING_IDS.map(id => Math.max(0, Number(points?.[id]) || 0)).sort((a, b) => b - a)
    .reduce((sum, v, i) => sum + v * WEIGHTS[i], 0);
}

/** { brain, fitness, social } points → the rating object everything passes
 *  around. `finance` still reads 1: older apps and the snapshot column expect it. */
export function numbersFrom(points, extra = 0) {
  return {
    brain: toNumber(points?.brain, NUMBER_FULL),
    finance: 1,
    fitness: toNumber(points?.fitness, NUMBER_FULL),
    social: toNumber(points?.social, NUMBER_FULL),
    ovr: toNumber(ovrPoints(points) + Math.max(0, Number(extra) || 0), OVR_FULL),
  };
}

/* ── Days ───────────────────────────────────────────────────────────── */

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/* A day is a label ('2026-12-30') everywhere outside and a count of days in
   here. Turning one into the other is most of the work of a rating, and it is
   the same few hundred days every time, so both ways are remembered. */
const LABELS = new Map(), COUNTS = new Map();
function label(n) {
  let s = LABELS.get(n);
  if (!s) { s = new Date(n * DAY).toISOString().slice(0, 10); if (LABELS.size < 20_000) LABELS.set(n, s); }
  return s;
}
/** The day's number, or NaN when it is not a real date. */
function count(day) {
  if (typeof day !== 'string') return NaN;
  let n = COUNTS.get(day);
  if (n === undefined) {
    if (!DAY_RE.test(day)) return NaN;
    n = Date.parse(`${day}T00:00:00Z`) / DAY;
    if (Number.isFinite(n) && label(n) !== day) n = NaN;
    if (COUNTS.size < 20_000) COUNTS.set(day, n);
  }
  return n;
}
/** The UTC day of an instant. */
export const dayOf = ms => label(Math.floor(ms / DAY));
export const isDay = d => Number.isFinite(count(d));
export const addDays = (day, n) => label(count(day) + n);
/** The Monday of a day's week. 1970-01-01 was a Thursday. */
export const mondayOf = day => { const n = count(day); return label(n - ((n + 3) % 7)); };
/** cutdown.js reads "today" off the local clock; this instant is `day` in any time zone. */
function localNoon(day) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12).getTime();
}
/** A stored time (ms, or an ISO string from an old import) in ms, or null. */
function msOf(v) {
  if (v == null || v === '' || typeof v === 'boolean') return null;
  const n = typeof v === 'number' ? v : Date.parse(v);
  return Number.isFinite(n) && n > 0 && n < 8.64e15 ? n : null;
}
const list = v => (Array.isArray(v) ? v : []);
const mapOf = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/* ── The evidence ───────────────────────────────────────────────────── */

/** When a trip was added: its id is 'h' + the moment (trips.js). */
function tripMs(id) {
  const m = /^h(\d{12,14})$/.exec(String(id || ''));
  return m ? Number(m[1]) : null;
}
// A tick whose tracker has since been deleted still happened. It counts as
// a tick with no category, so tidying your trackers cannot undo your days.
const orphanDone = v => v !== false && v !== 0 && v != null && v !== '' && v !== '0';

/**
 * What each day holds, in sixths: Map day → { brain, fitness, social }.
 * Only days from `first` to `last`. A day with a dated entry that pays
 * nothing (a goal made) is there with zeros: it still says the person was
 * about, which is what a league week asks.
 */
export function daysOf(rawS, server, { first, last }) {
  // WHOOP and Oura readings never move a number other people see (item 124).
  const S = shareableView(rawS && typeof rawS === 'object' ? rawS : {});
  const days = new Map();
  const mark = (day, id = null, pay = 0) => {
    if (!isDay(day) || day < first || day > last) return;
    let d = days.get(day);
    if (!d) days.set(day, d = zero());
    if (id && d[id] < pay) d[id] = pay;
  };
  const markMs = (v, id, pay) => { const ms = msOf(v); if (ms != null) mark(dayOf(ms), id, pay); };

  const trackers = new Map(list(S.trackers).filter(t => t && t.id != null).map(t => [String(t.id), t]));
  // Years of days, of which this climb needs a hundred: skipped by the key alone.
  const within = o => Object.keys(o).filter(day => day >= first && day <= last);
  const logs = mapOf(S.logs), vitals = mapOf(S.vitalsLog), burned = mapOf(S.burnLog);
  for (const day of within(logs)) {
    const cells = mapOf(logs[day]);
    for (const id of Object.keys(cells)) {
      const t = trackers.get(id), v = cells[id];
      if (!(t ? trackerDone(t, v) : orphanDone(v))) continue;
      const own = t && (t.category === 'fitness' || t.category === 'social') ? t.category : null;
      mark(day, 'brain', own ? PAY.share : PAY.day);
      if (own) mark(day, own, PAY.share);
    }
  }
  for (const day of Object.values(mapOf(S.calendarEvents))) for (const e of list(day)) if (e) markMs(typeof e.createdAt === 'number' ? e.createdAt : null, 'brain', PAY.day);
  for (const e of list(S.calendarSpans)) if (e) markMs(typeof e.createdAt === 'number' ? e.createdAt : null, 'brain', PAY.day);
  for (const h of list(S.holidays)) if (h) markMs(tripMs(h.id), 'brain', PAY.day);

  for (const day of within(vitals)) { const v = vitals[day]; if (v && (v.weight != null || v.sleep != null || v.rhr != null)) mark(day, 'fitness', PAY.day); }
  for (const day of within(burned)) if (list(burned[day]).some(a => Number(a?.kcal) > 0)) mark(day, 'fitness', PAY.day);
  for (const s of list(mapOf(S.lifts).sessions)) if (s) mark(s.date, 'fitness', PAY.day);
  for (const day of list(server?.food)) mark(day, 'fitness', PAY.day);

  for (const day of list(server?.two)) mark(day, 'social', PAY.day);

  // Nothing to pay here, only that the person was about that day.
  for (const a of list(S.achievements)) if (a) { markMs(a.createdAt); if (a.completed) markMs(a.completedAt); }
  for (const h of list(S.habits)) if (h) { for (const d of list(h.useDays)) mark(d); for (const r of runsOf(h)) markMs(r.end); }
  return days;
}

/**
 * The days goals were finished that count: old enough, and two a week.
 * The week a climb begins in is looked at from its Monday, so a prestige
 * on a Wednesday is not two more goals.
 */
export function goalDays(S, { first, last }) {
  const days = [], monday = mondayOf(first);
  for (const a of list(S?.achievements)) {
    if (!a || !a.completed) continue;
    const done = msOf(a.completedAt), made = msOf(a.createdAt);
    // No finish date: nothing says it belongs to this climb. No creation
    // date (goals from before it was kept): taken at its word, as before.
    if (done == null || (made != null && done - made < GOAL_AGE_DAYS * DAY)) continue;
    const day = dayOf(done);
    if (day >= monday && day <= last) days.push(day);
  }
  const week = new Map();
  return days.sort().filter(day => {
    const w = mondayOf(day), n = (week.get(w) || 0) + 1;
    week.set(w, n);
    return n <= GOALS_A_WEEK && day >= first;
  });
}

/**
 * How this week's finished goals stand, for the goals pages: how many have
 * counted, out of how many can, and how many were finished too soon after
 * they were made to count at all.
 */
export function goalCredit(S, today) {
  const monday = mondayOf(today), sunday = addDays(monday, 6);
  const inWeek = a => { const ms = a && a.completed ? msOf(a.completedAt) : null; return ms != null && dayOf(ms) >= monday && dayOf(ms) <= sunday; };
  const early = a => { const made = msOf(a.createdAt); return made != null && msOf(a.completedAt) - made < GOAL_AGE_DAYS * DAY; };
  return { counted: goalDays(S, { first: monday, last: sunday }).length, max: GOALS_A_WEEK, tooSoon: list(S?.achievements).filter(inWeek).filter(early).length };
}

/**
 * The days at least one habit was kept: clean on a Quit habit, inside the
 * budget on a Cut-down one. Only finished days, so a slip this evening
 * takes nothing back, and never the day the habit was added.
 *
 * A budget week with nothing logged in it says nothing until its owner
 * does (cutdown.js `silent`), so it pays when they answer, not before.
 */
export function keptDays(S, { first, last, now }) {
  const kept = new Set();
  const add = (from, to, bad) => {
    for (let d = from > first ? from : first; d <= to && d <= last; d = addDays(d, 1)) if (!bad(d)) kept.add(d);
  };
  for (const h of list(S?.habits)) {
    if (!h) continue;
    const runs = runsOf(h), added = msOf(h.addedAt);
    const starts = [...runs.map(r => r.start), msOf(h.startTime)].filter(v => v != null);
    let begin = added ?? (starts.length ? Math.min(...starts) : null);
    if (begin == null) continue;
    // Only the newest runs are kept (progress.js). Past that many slips, what came before is unknown.
    if (runs.length >= MAX_RUNS) begin = Math.max(begin, Math.min(...runs.map(r => r.start)));
    const born = addDays(dayOf(begin), 1);
    const used = list(h.useDays).filter(isDay);
    const slips = new Set([...slipTimes({ ...h, kind: 'quit' }).filter(t => msOf(t) != null).map(dayOf), ...used]);
    const cut = isCut(h), since = isDay(h.budgetSince) ? h.budgetSince : null;
    if (!cut || since) add(born, cut ? addDays(since, -1) : last, d => slips.has(d));
    if (!cut || !since) continue;
    const { max } = budgetOf(h);
    const told = msOf(h.finishedAt);
    const at = localNoon(dayOf(now));
    for (const p of periods({ ...h, finishedAt: told ? localNoon(dayOf(told)) : null }, at)) {
      if (p.end <= first || p.silent || (p.current && !p.used)) continue;
      const from = [p.start, since, born].sort().pop();
      // Going over budget ends the week's kept days; the ones before it stand.
      const inWeek = [...p.days].sort();
      const over = inWeek[max];
      add(from, over ? addDays(over, -1) : addDays(p.end, -1), () => false);
    }
  }
  return kept;
}

/* ── A climb ────────────────────────────────────────────────────────── */

const cleanDays = (v, cap = 1200) => list(v).filter(isDay).slice(-cap);
const num = (v, max = 1000) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.min(max, Number(v)) : 0);

/** A stored or received climb, made safe; null when it is not one. */
export function cleanClimb(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x) || x.v !== RULES_V || !isDay(x.from)) return null;
  const s = mapOf(x.start);
  return {
    v: RULES_V,
    at: typeof x.at === 'string' && msOf(x.at) != null ? x.at : null,
    from: x.from,
    start: { brain: num(s.brain), fitness: num(s.fitness), social: num(s.social) },
    extra: num(x.extra),
    food: cleanDays(x.food), friends: cleanDays(x.friends), weeks: cleanDays(x.weeks), two: cleanDays(x.two),
  };
}

/** A climb that begins now, from nothing. `from` is the last day that does not count. */
export const newClimb = ({ from, at }) => ({ v: RULES_V, at: at || null, from, start: zero(), extra: 0 });

/** The climb of an account that has never prestiged: the day before it was made is the first that counts, for time zones ahead of UTC. */
export const fromCreation = createdAt => { const ms = msOf(createdAt); return ms == null ? null : addDays(dayOf(ms), -2); };

/**
 * What a stretch of days earned, in sixths, by source.
 *   from / to   the last day that does not count, and the last that does
 *   seen        when the person was last about (ms); now, for their own app
 */
export function earned(rawS, server, { from, to = null, now = Date.now(), seen = null }) {
  const today = dayOf(now);
  const first = addDays(from, 1);
  const end = addDays(today, 1);                       // a day of slack for time zones ahead of UTC
  const last = to && to < end ? to : end;
  const out = {
    brain: { days: 0, goals: 0 }, fitness: { days: 0, kept: 0 }, social: { days: 0, friends: 0, weeks: 0 },
  };
  if (last < first) return out;
  // A week back as well, for the league week a climb began in the middle of.
  const days = daysOf(rawS, server, { first: addDays(first, -7), last });
  for (const [day, d] of days) if (day >= first) for (const id of RATING_IDS) out[id].days += d[id];

  out.brain.goals = goalDays(rawS, { first, last }).length * PAY.goal;

  const about = addDays(dayOf(seen ?? now), SEEN_DAYS), yesterday = addDays(today, -1);
  const until = [last, yesterday, about].sort()[0];
  if (until >= first) out.fitness.kept = keptDays(rawS, { first, last: until, now }).size * PAY.kept;

  const made = list(server?.friends).filter(d => isDay(d) && d >= first && d <= last).length;
  out.social.friends = Math.min(FRIENDS_A_CLIMB, made) * PAY.friend;
  for (const monday of new Set(list(server?.weeks))) {
    if (!isDay(monday)) continue;
    const paid = addDays(monday, 7);                   // the Monday it was settled
    if (paid < first || paid > last) continue;
    let n = 0;
    for (let i = 0; i < 7; i++) if (days.has(addDays(monday, i))) n++;
    if (n >= WEEK_DAYS) out.social.weeks += PAY.week;
  }
  return out;
}

const sum = o => Object.values(o).reduce((a, b) => a + b, 0) / 6;

/** Points a number: what the climb set out with, plus what has been earned since. */
export function climbPoints(rawS, climb, opts = {}) {
  const e = earned(rawS, opts.server || climb, { ...opts, from: climb.from });
  return Object.fromEntries(RATING_IDS.map(id => [id, (climb.start?.[id] || 0) + sum(e[id])]));
}

/** The numbers, now. `climb` carries the server's dates unless `opts.server` does. */
export function climbNumbers(rawS, climb, opts = {}) {
  return numbersFrom(climbPoints(rawS, climb, opts), climb.extra);
}

/** The cached climb to use, or null while the old rules are still in force. */
export const climbOf = S => cleanClimb(S && S.ratingClimb);

/**
 * Where one number's points came from, for the panel: rows that add up to it.
 * → [{ key, label, points, hint? }]
 */
export function climbBreakdown(rawS, id, climb, opts = {}) {
  const e = earned(rawS, opts.server || climb, { ...opts, from: climb.from });
  const pt = v => v / 6;
  const rows = {
    brain: () => [
      { key: 'days', label: 'Days you used Track', points: pt(e.brain.days), hint: 'A tick, an event or a trip added' },
      { key: 'goals', label: 'Goals finished', points: pt(e.brain.goals), hint: `Three days each, ${GOALS_A_WEEK} a week` },
    ],
    fitness: () => [
      { key: 'days', label: 'Days you used Health', points: pt(e.fitness.days), hint: 'Food, vitals, activity or a gym session, or a Health tracker ticked' },
      { key: 'kept', label: 'Days a habit was kept', points: pt(e.fitness.kept), hint: 'Half a day each' },
    ],
    social: () => [
      { key: 'days', label: 'Days you and a friend both wrote', points: pt(e.social.days), hint: 'Or a Social tracker ticked' },
      { key: 'friends', label: 'New friends', points: pt(e.social.friends), hint: `Two days each, the first ${FRIENDS_A_CLIMB}` },
      { key: 'weeks', label: 'League weeks', points: pt(e.social.weeks), hint: 'Two days each' },
    ],
  }[id];
  if (!rows) return [];
  const start = climb.start?.[id] || 0;
  return start > 0 ? [...rows(), { key: 'start', label: 'What you had when the rules changed', points: start }] : rows();
}

/* ── The day the rules changed ──────────────────────────────────────── */

/**
 * The climb an account sets out with under these rules, so that no number
 * goes down on the day.
 *
 *   old    the numbers it has: { brain, fitness, social, ovr }
 *   since  the last day before what may be counted again: its last
 *          prestige, or its creation. Real use since then is worth up to
 *          START_CAP points a number, whichever is higher.
 *   base   a climb already under these rules (they were on, went off with
 *          an old deploy, and are on again): kept in full, not capped.
 *
 * It counts to the end of YESTERDAY and `from` is yesterday, so what is
 * done on the day itself moves the numbers on the day.
 */
export function startClimb(rawS, server, { old = null, since = null, base = null, now = Date.now(), seen = null, at = null }) {
  const from = addDays(dayOf(now), -1);
  const start = zero();
  let floor = 0;
  if (base) {
    const pts = climbPoints(rawS, base, { server, now, seen, to: from });
    for (const id of RATING_IDS) start[id] = pts[id];
    floor = ovrPoints(pts) + (base.extra || 0);
  } else if (since) {
    const e = earned(rawS, server, { from: since, to: from, now, seen });
    for (const id of RATING_IDS) start[id] = Math.min(START_CAP, sum(e[id]));
  }
  for (const id of RATING_IDS) start[id] = Math.max(start[id], pointsFor(old?.[id], NUMBER_FULL));
  // Someone past 99 in one number was earning OVR beyond that number's own
  // bar. Their numbers alone would read a lower OVR; this makes up the rest.
  const extra = Math.max(0, Math.max(floor, pointsFor(old?.ovr, OVR_FULL)) - ovrPoints(start));
  return { v: RULES_V, at: at || new Date(now).toISOString(), from, start, extra };
}
