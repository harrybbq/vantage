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
import { removedTrackers } from '../trackers/past.js';
import { shareableView } from '../wearables/strip.js';
import { isCut, periods, budgetOf } from '../habits/cutdown.js';
import { MAX_RUNS } from '../habits/progress.js';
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

/**
 * The most of anything that is looked at. A state is written by its owner,
 * and the server works out other people's boards and the nightly snapshot in
 * the same few seconds, so what one person saved may not decide how long
 * that takes. Each is many times what anybody has; past it the rest is not
 * read. The SQL hands over no more than this either
 * (supabase/rating_climb_2026_12.sql), and rules.test.mjs holds the time.
 */
export const LIMITS = Object.freeze({
  trackers: 200, cells: 200, burns: 100,               // in a day, for the last two
  changes: 100, removed: 200,                          // to one tracker since the climb began; trackers taken away
  budgets: 20,                                         // changes to how one habit is judged
  habits: 100, useDays: 800, answers: 200, strikes: 100,   // each habit's; its runs are MAX_RUNS
  goals: 10_000, events: 20_000, spans: 5000, trips: 5000, sessions: 5000,
});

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
  const v = Math.max(1, Math.min(99, Math.floor(Number(plain(n)) || 1)));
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
/** 1 January 3000. A date past it is nobody's, and past the year 9999 it no longer reads as a day at all. */
const LAST_DAY = 376_200;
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
    if (!(n >= 0 && n < LAST_DAY) || label(n) !== day) n = NaN;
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
/** A stored time (ms, or an ISO string from an old import) in ms, or null for anything that is not a time somebody could have lived through. */
function msOf(v) {
  if (typeof v !== 'number' && typeof v !== 'string') return null;
  const n = typeof v === 'number' ? v : Date.parse(v);
  return Number.isFinite(n) && n > 0 && n < LAST_DAY * DAY ? n : null;
}
const list = v => (Array.isArray(v) ? v : []);
/** A field that should hold one value: that value, or undefined for a list or an object. Turning one of those into a number or a word can throw. */
export const plain = v => (v !== null && typeof v === 'object') || typeof v === 'function' ? undefined : v;
const mapOf = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const latest = (...days) => days.reduce((a, b) => (b > a ? b : a)), earliest = (...days) => days.reduce((a, b) => (b < a ? b : a));

/* ── The evidence ───────────────────────────────────────────────────── */

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
/** The objects in a list, the first `n` of them. */
const some = (v, n) => { const out = []; for (const x of list(v)) if (isObj(x)) { out.push(x); if (out.length >= n) break; } return out; };
/** The newest `n` times in a list, oldest first. */
const newest = (v, n) => v.sort((a, b) => a - b).slice(-n);
const atMost = (o, n) => { const keys = Object.keys(o); return keys.length <= n ? o : Object.fromEntries(keys.slice(0, n).map(k => [k, o[k]])); };

const ruleOf = a => (isObj(a) ? { source: plain(a.source), threshold: plain(a.threshold) } : undefined);
/** The entries of an `earlier` list that can be read, from the day `first` on, oldest first, the newest `n`. */
const pastOf = (v, first, n) => list(v).filter(e => isObj(e) && isDay(e.to) && e.to >= first).sort((a, b) => (a.to < b.to ? -1 : a.to > b.to ? 1 : 0)).slice(-n);

/**
 * What a tracker asked before this, oldest first, each with the last day it
 * applied (trackers/past.js): its target, and its auto-fill rule. Without them a new target would judge
 * days lived under the old one: raising it took weeks of rating away, and
 * lowering it handed out days that were never kept. Undefined when there are
 * none, or none on or after `first`.
 */
export function earlierOf(t, first = '') {
  const out = pastOf(t?.earlier, first, LIMITS.changes).map(e => ({ to: e.to, dailyGoal: plain(e.dailyGoal), ...(isObj(e.auto) ? { auto: ruleOf(e.auto) } : null) }));
  return out.length ? out : undefined;
}

/**
 * The parts of a state that days are read from, cut to the days asked about
 * and to LIMITS, before anything walks them (the band filter below included).
 */
function windowOf(rawS, first, last) {
  const S = isObj(rawS) ? rawS : {};
  const days = (o, cut) => {
    const out = {};
    for (const day of Object.keys(mapOf(o))) if (day >= first && day <= last && isDay(day)) { const v = cut(o[day]); if (v) out[day] = v; }
    return out;
  };
  // '?' for a cell that is not a value: something was put there, and no target is met by it.
  const cells = v => (isObj(v) ? Object.fromEntries(Object.entries(atMost(v, LIMITS.cells)).map(([id, x]) => [id, plain(x) === undefined && x !== undefined ? '?' : x])) : null);
  // Those taken away since are judged as they were (trackers/past.js). From here on one is as good as the other.
  const trackers = [...some(S.trackers, LIMITS.trackers), ...removedTrackers(S).slice(0, LIMITS.removed)];
  return {
    trackers: trackers.map(t => ({
      id: plain(t.id), type: plain(t.type), category: plain(t.category), dailyGoal: plain(t.dailyGoal), auto: ruleOf(t.auto),
      earlier: earlierOf(t, addDays(first, -1)),        // the day before too: a rule switched off on `first` still filled it in
    })),
    logs: days(S.logs, cells), logsAuto: days(S.logsAuto, cells),
    vitalsLog: days(S.vitalsLog, v => (isObj(v) ? v : null)),
    burnLog: days(S.burnLog, v => some(v, LIMITS.burns).map(e => ({ id: plain(e.id), label: plain(e.label), steps: plain(e.steps), kcal: plain(e.kcal) }))),
  };
}

/** One habit's dates, checked and cut down. Null when it has no beginning. */
function habitOf(h) {
  const runs = [];
  for (const r of list(h.runs)) { const start = msOf(r?.start), end = msOf(r?.end); if (start != null && end != null && end > start) runs.push({ start, end }); }
  runs.sort((a, b) => a.end - b.end);
  runs.splice(0, Math.max(0, runs.length - MAX_RUNS));
  const slips = newest([...runs.map(r => r.end), ...newest(list(h.strikeTimes).map(msOf).filter(v => v != null), LIMITS.strikes)], MAX_RUNS + LIMITS.strikes);
  const began = msOf(h.startTime), added = msOf(h.addedAt);
  let first = added ?? (runs.length ? Math.min(runs[0].start, ...runs.map(r => r.start), began ?? Infinity) : began);
  // Only the newest runs are kept (progress.js). Past that many slips, what came before is unknown.
  if (first != null && runs.length >= MAX_RUNS) first = Math.max(first, Math.min(...runs.map(r => r.start)));
  // A day in here twice counts twice, as it does on the habit's own card (cutdown.js periods).
  const used = list(h.useDays).filter(isDay).sort().slice(-LIMITS.useDays);
  return { begin: first, ends: runs.map(r => r.end), slips, used };
}

const goalsOf = S => some(S?.achievements, LIMITS.goals);
/** When a trip was added: its id is 'h' + the moment (trips.js). */
function tripMs(id) {
  const m = /^h(\d{12,14})$/.exec(String(plain(id) || ''));
  return m ? Number(m[1]) : null;
}
// A tick whose tracker was removed still happened, so tidying your trackers
// cannot undo your days. One removed since 30 December 2026 left what its days
// are judged by. Before that nothing did, and its ticks count with no category.
const orphanDone = v => v !== false && v !== 0 && v != null && v !== '' && v !== '0';

/**
 * What each day holds, in sixths: Map day → { brain, fitness, social }.
 * Only days from `first` to `last`. A day with a dated entry that pays
 * nothing (a goal made) is there with zeros: it still says the person was
 * about, which is what a league week asks.
 */
export function daysOf(rawS, server, { first, last }) {
  // WHOOP and Oura readings never move a number other people see (item 124).
  const S = shareableView(windowOf(rawS, first, last)), rest = isObj(rawS) ? rawS : {};
  const days = new Map();
  const mark = (day, id = null, pay = 0) => {
    if (!isDay(day) || day < first || day > last) return;
    let d = days.get(day);
    if (!d) days.set(day, d = zero());
    if (id && d[id] < pay) d[id] = pay;
  };
  const markMs = (v, id, pay) => { const ms = msOf(v); if (ms != null) mark(dayOf(ms), id, pay); };

  const trackers = new Map(S.trackers.filter(t => t.id != null).map(t => [String(t.id), t]));
  for (const day of Object.keys(S.logs)) {
    const cells = S.logs[day];
    for (const id of Object.keys(cells)) {
      const t = trackers.get(id), v = cells[id];
      if (!(t ? trackerDone(t, v, day) : orphanDone(v))) continue;
      const own = t && (t.category === 'fitness' || t.category === 'social') ? t.category : null;
      mark(day, 'brain', own ? PAY.share : PAY.day);
      if (own) mark(day, own, PAY.share);
    }
  }
  const added = v => markMs(typeof v?.createdAt === 'number' ? v.createdAt : null, 'brain', PAY.day);
  let left = LIMITS.events;
  for (const day of Object.values(mapOf(rest.calendarEvents))) { for (const e of list(day).slice(0, left)) added(e); left -= list(day).length; if (left <= 0) break; }
  for (const e of list(rest.calendarSpans).slice(0, LIMITS.spans)) added(e);
  for (const h of list(rest.holidays).slice(0, LIMITS.trips)) markMs(tripMs(h?.id), 'brain', PAY.day);

  for (const day of Object.keys(S.vitalsLog)) { const v = S.vitalsLog[day]; if (v.weight != null || v.sleep != null || v.rhr != null) mark(day, 'fitness', PAY.day); }
  for (const day of Object.keys(S.burnLog)) if (S.burnLog[day].some(a => Number(a.kcal) > 0)) mark(day, 'fitness', PAY.day);
  for (const s of list(mapOf(rest.lifts).sessions).slice(-LIMITS.sessions)) mark(s?.date, 'fitness', PAY.day);
  for (const day of list(server?.food)) mark(day, 'fitness', PAY.day);

  for (const day of list(server?.two)) mark(day, 'social', PAY.day);

  // Nothing to pay here, only that the person was about that day.
  for (const a of goalsOf(rest)) { markMs(a.createdAt); if (a.completed) markMs(a.completedAt); }
  for (const h of some(rest.habits, LIMITS.habits)) { const { used, ends } = habitOf(h); for (const d of used) mark(d); for (const t of ends) markMs(t); }
  return days;
}

/**
 * The days goals were finished that count: old enough, and two a week.
 * The week a climb begins in is looked at from its Monday, so a prestige
 * on a Wednesday is not two more goals.
 */
export function goalDays(S, { first, last }) {
  const days = [], monday = mondayOf(first);
  for (const a of goalsOf(S)) {
    if (!a.completed) continue;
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
  const inWeek = a => { const ms = a.completed ? msOf(a.completedAt) : null; return ms != null && dayOf(ms) >= monday && dayOf(ms) <= sunday; };
  const early = a => { const made = msOf(a.createdAt); return made != null && msOf(a.completedAt) - made < GOAL_AGE_DAYS * DAY; };
  return { counted: goalDays(S, { first: monday, last: sunday }).length, max: GOALS_A_WEEK, tooSoon: goalsOf(S).filter(inWeek).filter(early).length };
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
  const add = (from, to, bad = null) => {
    for (let d = from > first ? from : first; d <= to && d <= last; d = addDays(d, 1)) if (!bad?.has(d)) kept.add(d);
  };
  // A budget is judged on its own whole week or month, so no further back than
  // the month `first` falls in. How old the habit says it is costs nothing.
  const floor = addDays(first, -40), today = localNoon(dayOf(now));
  for (const h of some(S?.habits, LIMITS.habits)) {
    const { begin, slips, used } = habitOf(h);
    if (begin == null) continue;
    const born = addDays(dayOf(begin), 1), slipped = new Set([...slips.map(dayOf), ...used]);
    const since = isDay(h.budgetSince) ? h.budgetSince : null, told = msOf(h.finishedAt);
    const answers = Object.entries(mapOf(h.none)).filter(([a, b]) => isDay(a) && isDay(b) && b >= floor).sort((x, y) => (x[0] < y[0] ? -1 : 1)).slice(-LIMITS.answers);
    // Its weeks or months, whatever the budget: what was used in each does not turn on how much was allowed.
    const walked = {};
    const walk = per => (walked[per] ||= periods({
      kind: 'cut', budget: { max: 0, per }, budgetSince: since > floor ? since : floor, useDays: used.filter(d => d >= floor),
      none: Object.fromEntries(answers), finishedAt: told ? localNoon(dayOf(told)) : null,
    }, today));
    // How it was judged, stretch by stretch: a new budget, or going from Quit to
    // Cut down, says nothing about the days behind it (cutdown.js `earlier`).
    const judge = (cut, budget, from, to) => {
      if (!cut || since) add(latest(born, from), earliest(to, cut ? addDays(since, -1) : last), slipped);
      if (!cut || !since) return;
      const { max, per } = budgetOf({ budget: { max: plain(budget?.max), per: budget?.per } });
      for (const p of walk(per)) {
        if (p.end <= first || p.end <= from || p.start > to || p.silent || (p.current && !p.used)) continue;
        // Going over budget ends the week's kept days; the ones before it stand.
        const over = [...p.days].sort()[max];
        add(latest(p.start, since, born, from), earliest(to, addDays(over || p.end, -1)));
      }
    };
    let from = first;
    for (const e of pastOf(h.earlier, first, LIMITS.budgets)) { judge(e.kind === 'cut', e, from, e.to); from = addDays(e.to, 1); }
    judge(isCut(h), h.budget, from, last);
  }
  return kept;
}

/* ── A climb ────────────────────────────────────────────────────────── */

const cleanDays = (v, cap = 1200) => list(v).filter(isDay).slice(-cap);
const num = (v, max = 1000) => { const n = Number(plain(v)); return Number.isFinite(n) && n > 0 ? Math.min(max, n) : 0; };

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
  if (!RATING_IDS.includes(id)) return [];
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
  for (const id of RATING_IDS) start[id] = num(Math.max(start[id], pointsFor(old?.[id], NUMBER_FULL)));
  // Someone past 99 in one number was earning OVR beyond that number's own
  // bar. Their numbers alone would read a lower OVR; this makes up the rest.
  const extra = num(Math.max(floor, pointsFor(old?.ovr, OVR_FULL)) - ovrPoints(start));
  return { v: RULES_V, at: at || new Date(now).toISOString(), from, start, extra };
}
