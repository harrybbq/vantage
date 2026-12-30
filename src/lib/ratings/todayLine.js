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
import { goalsView } from '../achievements/goalsList.js';
import { linkProgress } from '../achievements/trackerLink.js';
import { activeHabits } from '../habits/finished.js';
import { RATING_NAMES } from './names.js';
import { GOALS_A_WEEK, GOAL_AGE_DAYS, PAY, addDays, climbOf, daysOf, goalDays, isDay, mondayOf } from './rules.js';

const list = v => (Array.isArray(v) ? v.filter(Boolean) : []);
const first = name => String(name || '').trim().replace(/^@/, '').split(/\s+/)[0] || 'your friend';
const quote = name => `“${String(name || '').trim()}”`;

/** Trackers still to tick today, the ones a person ticks before the ones that fill themselves in. */
function openTrackers(S, today) {
  const cells = ((S && S.logs) || {})[today] || {};
  const open = list(S && S.trackers).filter(t => t.id != null && !trackerDone(t, cells[t.id]));
  return [...open.filter(t => !(t.auto && t.auto.source)), ...open.filter(t => t.auto && t.auto.source)];
}
const kindOf = t => (t.category === 'fitness' || t.category === 'social' ? t.category : 'brain');
const tickLine = t => ({ line: t.name ? `Tick ${String(t.name).trim()} today` : 'Tick a tracker today', action: { kind: 'tick', trackerId: t.id } });

/** A goal that would pay if it were finished today: one its tracker has completed, else the first open one old enough. */
function readyGoal(S, today) {
  const monday = mondayOf(today);
  if (goalDays(S, { first: monday, last: addDays(monday, 6) }).length >= GOALS_A_WEEK) return null;
  const [y, m, d] = today.split('-').map(Number), tonight = new Date(y, m - 1, d, 23, 59).getTime();
  const old = g => !g.createdAt || tonight - g.createdAt >= GOAL_AGE_DAYS * 86_400_000;
  const open = goalsView(S && S.achievements, S && S.connections).next.map(e => e.goal).filter(g => g && g.id != null && String(g.name || '').trim() && old(g));
  const met = g => { try { return !!linkProgress(g, list(S.trackers), S.logs || {}, tonight)?.met; } catch { return false; } };
  return open.find(met) || open.find(g => !(g.link && g.link.trackerId)) || null;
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
  const open = openTrackers(S, today), openOf = kind => open.find(t => kindOf(t) === kind);

  // ── Track ──
  let brain;
  {
    const plain = openOf('brain'), any = plain || open[0], goal = readyGoal(S, today);
    const next = paid.brain < PAY.day && plain ? tickLine(plain)
      : goal ? { line: `Finish ${quote(goal.name)}. Worth three days`, action: { kind: 'goal', goalId: goal.id } } : null;
    if (paid.brain > 0) brain = say('brain', list(S.trackers).some(t => trackerDone(t, ((S.logs || {})[today] || {})[t.id])) ? 'Ticked for today' : 'Added to your calendar today', true, null, next);
    else if (any) { const t = tickLine(any); brain = say('brain', t.line, false, t.action); }
    else brain = say('brain', 'Add a tracker', false, { kind: 'add-tracker' });
  }

  // ── Health ──
  let fitness;
  {
    const food = ate == null ? !!(climb && climb.food.includes(today)) : !!ate;
    const day = ((S && S.vitalsLog) || {})[today] || {};
    const full = food || paid.fitness >= PAY.day;
    const next = !full ? { line: 'Log some food', action: { kind: 'food' } }
      : !activeHabits(S).length ? { line: 'Start a habit. Each day you keep it adds half a day', action: { kind: 'add-habit' } } : null;
    if (full || paid.fitness > 0) {
      const what = food ? 'Food logged today' : paid.fitness < PAY.day ? 'Ticked for today'
        : day.weight != null ? 'Weight logged today' : day.sleep != null || day.rhr != null ? 'Vitals logged today' : 'Activity logged today';
      fitness = say('fitness', what, true, null, next);
    } else fitness = say('fitness', 'Log some food', false, { kind: 'food' });
  }

  // ── Social ──
  let social;
  {
    const known = Array.isArray(friends), rows = list(friends);
    const none = known ? !rows.length : Number(S && S.ratingInputs && S.ratingInputs.friends) === 0;
    const waiting = rows.filter(f => Number(f.unread) > 0).sort((a, b) => Number(b.unread) - Number(a.unread))[0];
    const talk = waiting ? { line: `Write back to ${first(waiting.name)}`, action: waiting.id != null ? { kind: 'conversation', friendId: waiting.id } : { kind: 'people' } }
      : Number(unread) > 0 ? { line: 'Write back to a friend', action: { kind: 'people' } }
      : { line: 'Write to a friend', action: { kind: 'people' } };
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
