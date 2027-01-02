/**
 * Today's one line under each of the three numbers: what would move it
 * today, whether it has moved already, and what a tap should do. The
 * rating card reads it (design/climb/hub), and the full ratings panel.
 *
 *   todayLines({ S, today, friends, unread, ate, group })
 *     today    'YYYY-MM-DD', the local day S.logs is keyed by
 *     friends  the friends the host has: [{ id, name, unread }], any order.
 *              null or missing while they are still loading
 *     unread   unread messages in all, for a host that has only the total
 *     ate      food has been logged today (true / false); missing = go by
 *              what the rating has been told
 *     group    the person's league group, or null for none; missing = unknown,
 *              and then nothing is said about groups
 *
 *   → { brain, fitness, social }, each
 *     { id, name, line, done, action, more }
 *       name    Track, Health, Social
 *       done    this number has moved today: `line` says what did it
 *       action  what a tap on the line does, or null when there is nothing
 *               to do:
 *                 { kind: 'tick', trackerId }          tick this tracker
 *                 { kind: 'add-tracker' }
 *                 { kind: 'food' }                     open Food, or its log
 *                 { kind: 'conversation', friendId }   open this conversation
 *                 { kind: 'people' }                   open People
 *                 { kind: 'invite' }                   invite a friend
 *       more    once it is done, one more thing worth doing, as
 *               { line, action }, or null. The kinds above, and:
 *                 { kind: 'goal', goalId }             the goal's sheet
 *                 { kind: 'add-habit' }
 *                 { kind: 'group' }                    join or start a group
 *
 * What it promises is what rules.js pays: `done` is read off the same
 * evidence. A number at 99 is treated like any other, on purpose: its own
 * bar is full and it still feeds OVR.
 *
 * Pure: no clock, no network. An event or a goal is matched to `today` by
 * the UTC day it was made on, as the rating does.
 */
import { trackerDone } from '../trackers/done.js';
import { askedOn, cleanDays } from '../trackers/days.js';
import { goalsView } from '../achievements/goalsList.js';
import { linkProgress } from '../achievements/trackerLink.js';
import { activeHabits } from '../habits/finished.js';
import { RATING_NAMES } from './names.js';
import { GOALS_A_WEEK, GOAL_AGE_DAYS, PAY, addDays, climbOf, daysOf, earlierOf, goalDays, isDay, mondayOf, plain } from './rules.js';

/** The objects in a list; anything else that got into a state is not there. */
const list = v => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object' && !Array.isArray(x)) : []);
/** An object with every field that is not one value left out. */
const flat = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => plain(v) !== undefined));

/**
 * The parts of a state the lines are written from, each field one value. The
 * card is drawn from this: a state gone wrong may lose it a line, not the page.
 */
function tidy(S, today) {
  const cells = S && S.logs && S.logs[today];
  return {
    today,
    trackers: list(S && S.trackers).filter(t => plain(t.id) != null).map(t => ({ ...flat(t), days: cleanDays(t.days), earlier: earlierOf(t), auto: t.auto && typeof t.auto === 'object' ? flat(t.auto) : undefined })),
    ticked: flat(cells && typeof cells === 'object' ? cells : {}),
    goals: list(S && S.achievements).filter(g => plain(g.id) != null).map(g => ({ ...flat(g), link: g.link && typeof g.link === 'object' ? flat(g.link) : undefined })),
    links: (S && Array.isArray(S.connections) ? S.connections : []).filter(c => Array.isArray(c) && c.length >= 2 && c.every(id => plain(id) != null)),
    logs: S && S.logs && typeof S.logs === 'object' ? S.logs : {},
  };
}

const first = name => String(name || '').trim().replace(/^@/, '').split(/\s+/)[0] || 'your friend';
const quote = name => `“${String(name || '').trim()}”`;

/** Trackers that ask for today and are still to tick, the ones a person ticks before the ones that fill themselves in. */
function openTrackers(T) {
  const open = T.trackers.filter(t => askedOn(t, T.today) && !trackerDone(t, T.ticked[t.id], T.today));
  return [...open.filter(t => !(t.auto && t.auto.source)), ...open.filter(t => t.auto && t.auto.source)];
}
const kindOf = t => (t.category === 'fitness' || t.category === 'social' ? t.category : 'brain');
const tickLine = t => ({ line: t.name ? `Tick ${String(t.name).trim()} today` : 'Tick a tracker today', action: { kind: 'tick', trackerId: t.id } });

/** A goal that would pay if it were finished today: one its tracker has completed, else the first open one old enough. */
function readyGoal(S, T, today) {
  const monday = mondayOf(today);
  if (goalDays(S, { first: monday, last: addDays(monday, 6) }).length >= GOALS_A_WEEK) return null;
  const [y, m, d] = today.split('-').map(Number), tonight = new Date(y, m - 1, d, 23, 59).getTime();
  const old = g => !g.createdAt || tonight - g.createdAt >= GOAL_AGE_DAYS * 86_400_000;
  const open = goalsView(T.goals, T.links).next.map(e => e.goal).filter(g => g && g.id != null && String(g.name || '').trim() && old(g));
  const met = g => { try { return !!linkProgress(g, T.trackers, T.logs, tonight)?.met; } catch { return false; } };
  return open.find(met) || open.find(g => !(g.link && g.link.trackerId)) || null;
}

/**
 * What a tick on this tracker raises today, as the name of the number, or
 * null when it raises nothing: the day of a prestige (it belongs to the
 * climb that ended), or a number that has moved as far as a tick takes it.
 * For a line beside the tick, so it can't disagree with the three below it.
 */
export function tickRaises(t, lines, S, today) {
  const climb = climbOf(S);
  if (!t || !lines || (climb && today <= climb.from)) return null;
  const at = lines[kindOf(t)];
  if (!at) return null;
  const again = at.more && at.more.action && at.more.action.kind === 'tick' && at.more.action.trackerId === t.id;
  return !at.done || again ? at.name : null;
}

export function todayLines({ S, today, friends = null, unread = 0, ate, group } = {}) {
  const say = (id, line, done, action = null, more = null) => ({ id, name: RATING_NAMES[id], line, done, action, more });
  const climb = climbOf(S);
  if (!isDay(today) || (climb && today <= climb.from)) {
    // The day of a prestige belongs to the climb that ended with it.
    const line = 'A new climb starts tomorrow';
    return { brain: say('brain', line, true), fitness: say('fitness', line, true), social: say('social', line, true) };
  }
  const paid = daysOf(S, climb, { first: today, last: today }).get(today) || { brain: 0, fitness: 0, social: 0 };
  const T = tidy(S, today), open = openTrackers(T), openOf = kind => open.find(t => kindOf(t) === kind);

  // ── Track ──
  let brain;
  {
    const whole = openOf('brain'), any = whole || open[0], goal = readyGoal(S, T, today);
    const next = paid.brain < PAY.day && whole ? tickLine(whole)
      : goal ? { line: `Finish ${quote(goal.name)}. Worth three days`, action: { kind: 'goal', goalId: goal.id } } : null;
    if (paid.brain > 0) brain = say('brain', T.trackers.some(t => trackerDone(t, T.ticked[t.id], today)) ? 'Ticked for today' : 'Added to your calendar today', true, null, next);
    else if (any) { const t = tickLine(any); brain = say('brain', t.line, false, t.action); }
    // There are trackers, and none of them is for today: a goal still counts, and so does anything put on the calendar.
    else if (T.trackers.length) brain = next ? say('brain', next.line, false, next.action) : say('brain', 'Nothing to tick today', false);
    else brain = say('brain', 'Add a tracker', false, { kind: 'add-tracker' });
  }

  // ── Health ──
  let fitness;
  {
    const food = ate == null ? !!(climb && climb.food.includes(today)) : !!ate;
    const day = (S && S.vitalsLog && S.vitalsLog[today]) || {};
    const full = food || paid.fitness >= PAY.day;
    const next = !full ? { line: 'Log some food', action: { kind: 'food' } }
      : !activeHabits({ habits: list(S && S.habits).map(flat) }).length ? { line: 'Start a habit. Each day you keep it adds half a day', action: { kind: 'add-habit' } } : null;
    if (full || paid.fitness > 0) {
      const what = food ? 'Food logged today' : paid.fitness < PAY.day ? 'Ticked for today'
        : day.weight != null ? 'Weight logged today' : day.sleep != null || day.rhr != null ? 'Vitals logged today' : 'Activity logged today';
      fitness = say('fitness', what, true, null, next);
    } else fitness = say('fitness', 'Log some food', false, { kind: 'food' });
  }

  // ── Social ──
  let social;
  {
    const known = Array.isArray(friends), rows = list(friends).map(flat);
    const none = known ? !rows.length : Number(plain(S && S.ratingInputs && S.ratingInputs.friends)) === 0;
    const waiting = rows.filter(f => Number(f.unread) > 0).sort((a, b) => Number(b.unread) - Number(a.unread))[0];
    const talk = waiting ? { line: `Write back to ${first(waiting.name)}`, action: waiting.id != null ? { kind: 'conversation', friendId: waiting.id } : { kind: 'people' } }
      : Number(plain(unread)) > 0 ? { line: 'Write back to a friend', action: { kind: 'people' } }
      : { line: 'Write to a friend. It counts when you both write today', action: { kind: 'people' } };
    const invite = { line: 'Invite a friend', action: { kind: 'invite' } };
    const mine = openOf('social');
    const next = paid.social >= PAY.day ? (group === null ? { line: 'Join a group. A league week is worth two days', action: { kind: 'group' } } : null)
      : none ? invite : talk;
    if (paid.social > 0) social = say('social', paid.social >= PAY.day ? 'You and a friend wrote today' : 'Ticked for today', true, null, next);
    else if (waiting || (!none && !mine)) social = say('social', talk.line, false, talk.action);
    else if (mine) { const t = tickLine(mine); social = say('social', t.line, false, t.action); }
    else social = say('social', invite.line, false, invite.action);
  }
  return { brain, fitness, social };
}
