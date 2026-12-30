/**
 * TEMPORARY. Today's one way to raise each of the three numbers, for the
 * rating card, under the rules in force today. The new rules bring their own:
 * lib/ratings/todayLine.js `todayLines({ S, today, friends, unread, ate })`,
 * called with the same things. Swap it in ClimbHub.jsx (the import and the
 * name of the call), turn NEW_RATING_RULES on there, and delete this file.
 *   → { brain, fitness, social }, each { line, done, action }
 */
import { trackerDone } from '../../../lib/trackers/done';

export function ratingLines({ S, today, friends = null, unread = 0, ate = false }) {
  const logs = (S.logs || {})[today] || {};
  const brain = (S.trackers || []).filter(t => t && t.id && t.category === 'brain');
  const open = brain.find(t => !trackerDone(t, logs[t.id]));
  const rows = friends || [], waiting = rows.find(f => f.unread > 0), who = waiting ? String(waiting.name || '').split(/\s+/)[0] : unread > 0 ? 'a friend' : null;
  return {
    brain: open ? { line: `Tick ${open.name}`, done: false, action: { kind: 'tick', trackerId: open.id } } : brain.length ? { line: 'Ticked for today', done: true, action: null } : { line: 'Finish a goal', done: false, action: null },
    fitness: ate ? { line: 'Food logged today', done: true, action: null } : { line: 'Log some food', done: false, action: { kind: 'food' } },
    social: who ? { line: `Write back to ${who}`, done: false, action: { kind: 'people' } } : !friends || rows.length ? { line: 'Write to a friend', done: false, action: { kind: 'people' } } : { line: 'Add a friend', done: false, action: { kind: 'invite' } },
  };
}
