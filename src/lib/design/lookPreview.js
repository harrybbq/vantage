/**
 * What a small drawing of the person's own Hub says, in any look.
 *
 * A look is chosen from pictures of your own Hub, so the pictures need
 * your numbers: what is left to tick, this week's steps, the next thing,
 * a habit, your goals. All of it is read from S, once, and every look
 * draws the same facts (design/climb/looks/MiniHub.jsx, LookStamp.jsx).
 * Nothing is fetched and nothing is stored; a part with nothing in it is
 * left out rather than filled with an example.
 *
 * Pure: `today` ('2027-03-18') and `now` (ms) come from the caller.
 */
import { trackerDone, trackerProgress, dailyGoalOf, fmtTrackerValue } from '../trackers/done.js';
import { trackersOn } from '../trackers/days.js';
import { trackerWeeklyCoins } from '../../utils/helpers.js';
import { activeHabits } from '../habits/finished.js';
import { habitElapsed, cutHeadline } from '../habits/progress.js';
import { isCut } from '../habits/cutdown.js';
import { towards } from '../habits/road.js';
import { ratingIsQuiet } from '../ratings/quietWeek.js';

const DAY = 86400000;
const pad = n => String(n).padStart(2, '0');
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** With nothing to track yet the steps are drawn as a plain climb. */
const PLAIN = [20, 31, 42, 53, 65, 78, 96];
const list = v => (Array.isArray(v) ? v.filter(Boolean) : []);

/** Monday to Sunday of today's week, each step standing on the one before. A tick past a tracker's own week adds nothing. */
function weekOf(trackers, logs, today) {
  const [y, m, d] = today.split('-').map(Number), t0 = new Date(y, m - 1, d, 12), dow = (t0.getDay() + 6) % 7;
  const have = new Map(trackers.map(t => [t.id, 0]));
  let at = 0;
  const days = LABELS.map((label, i) => {
    const day = isoOf(new Date(y, m - 1, d - dow + i, 12)), log = (i <= dow && logs[day]) || {};
    const up = trackers.filter(t => have.get(t.id) < Number(t.weeklyTarget) && trackerDone(t, log[t.id], day));
    up.forEach(t => have.set(t.id, have.get(t.id) + 1));
    at += up.length;
    return { label, up: up.length, at, state: i === dow ? 'today' : i < dow ? 'past' : 'ahead' };
  });
  const target = Math.max(1, trackers.reduce((s, t) => s + Number(t.weeklyTarget), 0));
  const share = i => days[i].at / target;
  return {
    dow, at, have,
    days: days.map((x, i) => ({ ...x, h: Math.round(i === 6 ? 96 : i <= dow ? 20 + 72 * share(i) : 20 + 72 * (share(dow) + (0.94 - share(dow)) * ((i - dow) / (6 - dow)))) })),
  };
}

export function lookPreview(S, today, now, createdAt = null) {
  const logs = (S && S.logs) || {}, todayLog = logs[today] || {};
  const trackers = list(S && S.trackers).filter(t => t.id), weekly = trackers.filter(t => Number(t.weeklyTarget) > 0);
  const { open, done: ticked } = trackersOn({ trackers, logs }, today);
  const week = weekly.length ? weekOf(weekly, logs, today) : null;
  const wk = t => (week && Number(t.weeklyTarget) > 0 ? { have: week.have.get(t.id), want: Number(t.weeklyTarget) } : null);
  // what can simply be ticked first, then what is furthest behind its week
  const queue = [...open].sort((a, b) => ((b.type === 'boolean') - (a.type === 'boolean')) || ((wk(a) ? wk(a).have / wk(a).want : 1) - (wk(b) ? wk(b).have / wk(b).want : 1)));
  const row = t => ({
    name: String(t.name || ''), week: wk(t),
    amount: dailyGoalOf(t) ? { p: trackerProgress(t, todayLog[t.id]), have: fmtTrackerValue(todayLog[t.id]), of: fmtTrackerValue(dailyGoalOf(t)) } : null,
  });

  const clock = (() => { const d = new Date(now); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; })();
  const event = list(((S && S.calendarEvents) || {})[today]).filter(e => e.time && e.time >= clock).sort((a, b) => (a.time < b.time ? -1 : 1))[0];
  const goals = list(S && S.achievements), done = goals.filter(g => g.completed).length;
  const habits = activeHabits(S).filter(h => h.startTime);
  const ovr = Math.round(Number(S && S.ratings && S.ratings.ovr) || 0);
  const facts = [
    event && { n: event.time, l: String(event.title || '') },
    habits.length > 0 && { n: String(habits.length), l: habits.length === 1 ? 'habit' : 'habits' },
    goals.length > 0 && { n: String(done), l: done === 1 ? 'goal done' : 'goals done' },
    ovr > 1 && !ratingIsQuiet({ S, createdAt, today }) && { n: String(ovr), l: 'rating' },
    { n: Math.round(Number(S && S.coins) || 0).toLocaleString('en-GB'), l: 'coins' },
  ].filter(Boolean).slice(0, 4);

  return {
    name: String((S && S.profile && S.profile.name) || '').trim(),
    photo: (S && S.profile && S.profile.photo) || null,
    prestige: Math.max(0, Math.floor(Number(S && S.prestige) || 0)),
    coins: Math.round(Number(S && S.coins) || 0).toLocaleString('en-GB'),
    left: trackers.length ? open.length : null,
    ticks: week ? week.at : 0,
    week: week ? week.days : LABELS.map((label, i) => ({ label, up: 0, at: 0, state: 'ahead', h: PLAIN[i] })),
    prize: weekly.reduce((s, t) => s + trackerWeeklyCoins(t), 0),
    next: queue[0] ? row(queue[0]) : null,
    rows: queue.slice(1, 4).map(row),
    done: ticked.length,
    facts,
    habits: habits.slice(0, 3).map(h => {
      const ms = habitElapsed(h, now), days = Math.floor(ms / DAY);
      return { name: String(h.name || ''), p: Math.max(0.04, towards(h, ms).pct / 100), say: isCut(h) ? cutHeadline(h, now, true) : `${days} ${days === 1 ? 'day' : 'days'}` };
    }),
    goals: goals.length ? { done, total: goals.length } : null,
  };
}
