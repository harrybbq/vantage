/**
 * The shape of the ladder.
 *
 * Every other rating test checks that a source pays what it says it
 * pays. None of them could tell you whether the game is worth playing —
 * and that is the failure this file exists to catch, because it has now
 * happened four times.
 *
 * The first time, the scale ended at 42: a committed year reached OVR
 * 24 and OVR 99 — where Prestige unlocks — was unreachable by anyone.
 * The second time the middle of the ladder took three weeks a level.
 * The third time (2026-10-21) the ladder worked as designed and the
 * design was the problem: 99 took six years, and OVR was the mean of
 * four categories, so anyone who skipped one was held under 20 for good.
 * The fourth (2026-12-30) was what those rules did after a prestige:
 * most of what they counted was paid once, so two of the owner's three
 * numbers stood at 1 for good, and somebody who planned trips, wrote to
 * friends or quit smoking never saw a number move at all.
 *
 * What the owner asked for, and what this asserts:
 *   · a committed user reaches a prestige about every three months;
 *   · progress in ANY number raises OVR — none you skip holds it back;
 *   · doing more climbs faster, but doing one thing well is not a
 *     penalty, and no kind of tick pays more than another;
 *   · the climb after a prestige is as good as the first;
 *   · nothing falls because you rested.
 *
 * So: simulate real people over real time, through the real rules.js,
 * across several prestiges. The bounds are deliberately wide — this is
 * not pinning today's arithmetic, it is refusing to ship a ladder
 * nobody can climb, or one that hands out the top in a fortnight.
 *
 * ── Bounds that moved on 2026-12-30, on purpose ──────────────────────
 * The owner accepted a slower first month for these rules: there is no
 * day-one questionnaire to bank and no thirty-day form that fills at once.
 *   · a committed first month was 45 to 80, and read 59; it reads 41,
 *     and the bound is 35 to 60;
 *   · the first prestige was day 83 and is day 101. It is now the same
 *     length as the ones after it, so "the first may be quicker" is gone;
 *   · someone who only trains was 150 to 220 days a prestige, and is 135,
 *     in 115 to 165: they log their weight and what they burned as well,
 *     which is Health, and tick a tracker, which is Track;
 *   · for the same reason trainer and reader are 27% apart where 15 was
 *     allowed. What that bound was written to stop (a gym tick paying
 *     three times a reading tick) is asserted directly instead: one tick a
 *     day is worth exactly the same to OVR whatever it is about.
 */
import assert from 'node:assert/strict';
import { climbPoints, climbNumbers, numbersFrom, newClimb, ovrPoints, dayOf, NUMBER_FULL } from './rules.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const between = (v, lo, hi, m) => {
  assert.ok(v >= lo && v <= hi, `${m} — got ${v}, wanted ${lo}–${hi}`);
  n++;
};

const DAY = 86_400_000;
const T0 = Date.parse('2026-01-05T00:00:00Z');         // a Monday, and day 0 for everyone
const key = d => dayOf(T0 + d * DAY);
const evening = d => T0 + d * DAY + 20 * 3_600_000;
const NUMBERS = ['brain', 'fitness', 'social'];

/**
 * A life of `days` days, starting on day 0.
 *   committed  trackers in every category, six days in seven, weight and
 *              activity logged, food on most days, a goal every 25 days,
 *              friends from the start: someone doing the thing
 *   fitness    only trains: a gym tracker six days in seven, weight and
 *              activity logged, food most days
 *   brain      only a reading tracker, six days in seven
 *   casual     a gym and a reading tracker, three days a week
 *   planner    talks to friends, plans trips, finishes goals, never trains
 *   quitter    quits smoking with a slip now and then, ticks goals
 */
const LIFE = 700;
function life(kind) {
  const six = d => d % 7 !== 6, three = d => d % 7 < 3;
  const cats = { committed: ['brain', 'finance', 'fitness', 'social'], fitness: ['fitness'], brain: ['brain'], casual: ['fitness', 'brain'] }[kind] || [];
  const health = kind === 'committed' || kind === 'fitness';
  const on = kind === 'casual' ? three : six;
  const S = { trackers: cats.map(c => ({ id: 't-' + c, category: c, type: 'boolean' })), logs: {}, vitalsLog: {}, burnLog: {}, achievements: [], calendarEvents: {}, holidays: [], habits: [] };
  const server = { food: [], friends: [], weeks: [], two: [] };
  for (let d = 0; d < LIFE; d++) {
    if (cats.length && on(d)) {
      S.logs[key(d)] = Object.fromEntries(S.trackers.map(t => [t.id, true]));
      if (health) { S.vitalsLog[key(d)] = { weight: 80 }; S.burnLog[key(d)] = [{ kcal: 450 }]; }
    }
    if (health && d % 5 < 3) server.food.push(key(d));
    if (kind === 'planner') {
      if (d % 7 === 1 || d % 7 === 4) server.two.push(key(d));
      if (d % 7 < 4) (S.calendarEvents[key(d + 9)] ||= []).push({ id: 'e' + d, createdAt: evening(d) });
      if (d % 45 === 8) S.holidays.push({ id: 'h' + evening(d) });
    }
  }
  const every = { committed: 25, planner: 30, quitter: 14 }[kind] || 45;
  for (let d = 0; d + 10 < LIFE; d += every) S.achievements.push({ id: 'g' + d, category: 'general', completed: true, createdAt: evening(d), completedAt: evening(d + 9) + 1 });
  server.friends = { committed: Array(12).fill(key(0)), planner: [1, 3, 6, 15, 40, 90, 200].map(key), quitter: [] }[kind] || Array(3).fill(key(0));
  if (kind === 'quitter') {
    const slips = [9, 31, 88, 190, 301, 420, 512], runs = [];
    let st = evening(0);
    for (const x of slips) { runs.push({ start: st, end: evening(x) }); st = evening(x); }
    S.habits.push({ id: 'h', startTime: st, addedAt: evening(0), runs });
  }
  return { S, server };
}
const LIVES = Object.fromEntries(['committed', 'fitness', 'brain', 'casual', 'planner', 'quitter'].map(k => [k, life(k)]));

/** The life as it stood on the evening of day d. */
function until(kind, d) {
  const { S, server } = LIVES[kind], last = key(d), cut = o => Object.fromEntries(Object.entries(o).filter(([k]) => k <= last));
  return {
    S: { ...S, logs: cut(S.logs), vitalsLog: cut(S.vitalsLog), burnLog: cut(S.burnLog),
      calendarEvents: Object.fromEntries(Object.entries(S.calendarEvents).map(([k, l]) => [k, l.filter(e => e.createdAt <= evening(d))])),
      holidays: S.holidays.filter(h => Number(h.id.slice(1)) <= evening(d)),
      achievements: S.achievements.map(a => (a.completedAt <= evening(d) + 1 ? a : { ...a, completed: false, completedAt: null })),
      habits: S.habits.map(h => { const runs = h.runs.filter(r => r.end <= evening(d)); return { ...h, runs, startTime: runs.length ? runs[runs.length - 1].end : h.addedAt }; }) },
    server: Object.fromEntries(Object.entries(server).map(([k, l]) => [k, l.filter(x => x <= last)])),
  };
}
/** `since`: the day of the last prestige, −1 from the start. The whole life is
 *  handed over and read up to day d, which is a great deal quicker than
 *  cutting it; the first check below is that the two are the same. */
const points = (kind, d, since = -1) => climbPoints(LIVES[kind].S, newClimb({ from: key(since) }), { server: LIVES[kind].server, now: evening(d), to: key(d) });
const rate = (kind, d, since) => numbersFrom(points(kind, d, since));
for (const kind of Object.keys(LIVES)) for (const [d, since] of [[4, -1], [29, -1], [97, 40], [230, 120]]) {
  const { S, server } = until(kind, d);
  assert.deepEqual(points(kind, d, since), climbPoints(S, newClimb({ from: key(since) }), { server, now: evening(d) }), `${kind}, day ${d}`); n++;
}

/** Days to each prestige: [first, P1→P2, P2→P3]. */
function cycles(kind) {
  const out = [];
  let at = -1;
  for (let c = 0; c < 3; c++) {
    let hit = null;
    for (let d = at + 7; d < LIFE; d++) if (rate(kind, d, at).ovr >= 99) { hit = d; break; }
    out.push(hit == null ? Infinity : hit - at);
    if (hit == null) break;
    at = hit;
  }
  return out;
}
const C = Object.fromEntries(Object.keys(LIVES).map(k => [k, cycles(k)]));

// ── A committed user prestiges about every three months ──
{
  const [first, second, third] = C.committed;
  between(second, 75, 115, 'the climb after a prestige is the pace — about three months');
  between(third, 75, 115, 'and it holds on the next one');
  between(first, 75, 115, 'the first is the same climb: nothing is paid only once');
}

// ── The climb itself ──
{
  between(rate('committed', 6).ovr, 12, 40, 'a first week should feel like it went somewhere');
  between(rate('committed', 29).ovr, 35, 60, 'a first month is well up the board');
  ok(rate('committed', 0).ovr < 25, 'a single day does not vault anyone up the board');
  ok(rate('committed', 13).ovr < 60, 'nor does a fortnight buy the top half');
}

// ── Any number moves OVR; none you skip holds it back ──
{
  for (const k of ['fitness', 'brain', 'casual', 'planner']) {
    ok(Number.isFinite(C[k][1]), `${k}: the ladder has a top — Prestige is reachable without all three`);
    between(rate(k, 89).ovr, 30, 85, `${k}: three months in, comfortably off the floor`);
  }
  between(C.fitness[1], 115, 165, 'someone who only trains: a prestige about every four and a half months');
  between(C.brain[1], 150, 220, 'one tick a day done well: about every six');
  between(C.casual[1], 180, 330, 'two trackers three days a week: inside a year');
  // The two who had no way up at all under the old rules.
  ok(C.planner[0] <= 365, `friends and trips, and never a gym: ${C.planner[0]} days`);
  between(rate('quitter', 89).ovr, 25, 60, 'a quitter ticking goals is climbing too');
  ok(C.quitter[0] <= 400, `and gets there in about a year: ${C.quitter[0]} days`);
}

// ── No kind of tick pays more than another ──
{
  const one = category => {
    const S = { trackers: [{ id: 't', type: 'boolean', category }], logs: Object.fromEntries(Array.from({ length: 60 }, (_, d) => [key(d), { t: true }])) };
    return ovrPoints(climbPoints(S, newClimb({ from: key(-1) }), { server: {}, now: evening(59) }));
  };
  for (const c of ['brain', 'fitness', 'social', 'general', 'finance', undefined]) ok(Math.abs(one(c) - 60) < 1e-9, `sixty days of one ${c} tick are sixty points to OVR, got ${one(c)}`);
}

// ── Doing more climbs faster, but focus is not punished ──
{
  ok(C.committed[1] < C.fitness[1] && C.fitness[1] < C.brain[1], 'three numbers prestige faster than two, and two than one');
  ok(C.brain[1] / C.committed[1] <= 2.5,
    `but one thing done well is not four times slower — ${C.brain[1]} vs ${C.committed[1]} days`);
}

// ── Nobody waits for a number to move ──
// The one that would have caught the "stuck on 29" report.
{
  for (const [k, worstAllowed] of [['committed', 4], ['fitness', 7], ['planner', 9]]) {
    let prev = null, start = 0, worst = 0;
    for (let d = 0; d < 220; d++) {
      const r = rate(k, d).ovr;
      if (prev !== null && r !== prev) {
        if (prev >= 20 && prev <= 90) worst = Math.max(worst, d - start);
        start = d;
      }
      prev = r;
    }
    ok(worst <= worstAllowed, `${k}: no point between 20 and 90 takes more than ${worstAllowed} days — worst was ${worst}`);
  }
  // And not only OVR: each number a person uses rises in nearly every week they use it, after a prestige as before.
  for (const [k, used] of [['committed', NUMBERS], ['fitness', ['brain', 'fitness']], ['planner', ['brain', 'social']]]) for (const since of [-1, C[k][0] - 1]) for (const id of used) {
    let rose = 0;
    for (let w = 0; w < 8; w++) if (rate(k, since + 7 * w + 7, since)[id] > (w ? rate(k, since + 7 * w, since)[id] : 1)) rose++;
    ok(rose >= 7, `${k}: ${id} rose in ${rose} of the first 8 weeks${since > 0 ? ' after a prestige' : ''}`);
  }
}

// ── Nothing falls because you rested ──
{
  for (const k of Object.keys(LIVES)) {
    let prev = null;
    for (let d = 0; d < 400; d++) {
      const r = rate(k, d);
      if (prev) for (const id of [...NUMBERS, 'ovr']) assert.ok(r[id] >= prev[id], `${k}: ${id} fell from ${prev[id]} to ${r[id]} on day ${d}`);
      prev = r;
    }
    n++;
  }
  // A month away: the numbers are where they were left (a kept habit runs on for a week).
  const { S, server } = until('committed', 60), climb = newClimb({ from: key(-1) });
  const left = climbNumbers(S, climb, { server, now: evening(60) }), back = climbNumbers(S, climb, { server, now: evening(92) });
  assert.deepEqual(back, left); n++;
}

// ── A prestige really is a fresh start ──
{
  const at = C.committed[0] - 1;
  ok(rate('committed', at, at).ovr === 1, 'straight after a prestige OVR is back at the floor');
  between(rate('committed', at + 30, at).ovr, 30, 75, 'and a month later it is a month up the next climb');
  ok(points('committed', at).fitness >= NUMBER_FULL * 0.8, 'and it was not one number that carried it');
}

// ── Doing nothing earns nothing ──
{
  const idle = climbNumbers({}, newClimb({ from: key(-1) }), { server: {}, now: evening(300) });
  between(idle.ovr, 1, 1, 'an empty state is 1, not a participation score');
  for (const id of [...NUMBERS, 'finance']) between(idle[id], 1, 1, `${id} is 1 too`);
}

// ── More never lowers OVR ──
// OVR weights your best number in full and the rest less; adding
// points anywhere must still never take OVR down.
{
  const base = points('casual', 60);
  for (const id of NUMBERS) {
    const more = { ...base, [id]: base[id] + 5 };
    ok(numbersFrom(more).ovr >= numbersFrom(base).ovr, `5 more ${id} points never lower OVR`);
  }
}

// ── Can it be gamed? ──
// Points to OVR after sixty days, against one honest tick a day (60). The
// report's table, and the bounds it set.
{
  const cheat = (S, server = {}, seen = 59) => ovrPoints(climbPoints(S, newClimb({ from: key(-1) }), { server, now: evening(59), seen: evening(seen) })) / 60;
  const cats = ['brain', 'fitness', 'social', 'general'];
  const many = Array.from({ length: 160 }, (_, i) => ({ id: 'x' + i, type: 'boolean', category: cats[i % 4] }));
  const all = Object.fromEntries(many.map(t => [t.id, true]));
  const r1 = cheat({ trackers: many, logs: Object.fromEntries(Array.from({ length: 60 }, (_, d) => [key(d), all])) });
  between(r1, 1, 1.6, '160 trackers in every category, all ticked every day');
  const r2 = cheat({ achievements: Array.from({ length: 600 }, (_, i) => ({ id: 'g' + i, completed: true, createdAt: evening(0), completedAt: evening(8 + Math.floor(i / 12)) })) });
  between(r2, 0, 0.9, '600 goals, twelve finished a day');
  const lazy = { habits: [{ id: 'h', startTime: evening(0), addedAt: evening(0) }] };
  between(cheat(lazy, {}, 0), 0, 0.1, 'a Quit habit added and the app never opened again');
  between(cheat(lazy), 0, 0.55, 'an untouched Quit habit, looked in on once a week');
  const three = { habits: Array.from({ length: 30 }, (_, i) => ({ id: 'h' + i, startTime: evening(0), addedAt: evening(0) })) };
  ok(cheat(three) === cheat(lazy), 'thirty of them pay no more than one');
  const year = { calendarEvents: Object.fromEntries(Array.from({ length: 360 }, (_, i) => [key(i), [{ id: 'e' + i, createdAt: evening(0) }]])) };
  between(cheat(year), 0, 0.05, 'a calendar filled for a year in one evening');
  between(cheat({}, { friends: Array(60).fill(key(3)) }), 0, 0.15, 'sixty friends in a day');
  // Everything there is, every day, at its cap: no faster than about six weeks.
  const S = { trackers: many, logs: {}, achievements: [], habits: lazy.habits };
  for (let d = 0; d < 60; d++) { S.logs[key(d)] = all; S.achievements.push({ id: 'a' + d, completed: true, createdAt: evening(d) - 8 * DAY, completedAt: evening(d) }); }
  const server = { food: [], two: Array.from({ length: 60 }, (_, d) => key(d)), friends: Array(4).fill(key(0)), weeks: Array.from({ length: 8 }, (_, w) => key(w * 7)) };
  let fast = 0;
  while (fast < 60 && climbNumbers(S, newClimb({ from: key(-1) }), { server, now: evening(fast) }).ovr < 99) fast++;
  // (The whole two months of evidence is there from day one, so this is a floor on the floor.)
  ok(fast >= 42, `the most the rules can pay anyone still takes ${fast} days`);
}

console.log(`ratings ladder: ${n} assertions passed`);
console.log('  days to prestige (first, then each climb after):');
for (const [k, v] of Object.entries(C)) console.log(`    ${k.padEnd(10)} ${v.join(' · ')}`);
console.log(`  a committed first month reads ${rate('committed', 29).ovr}`);
