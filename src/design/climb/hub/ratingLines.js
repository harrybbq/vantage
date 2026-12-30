/**
 * TEMPORARY. Today's one way to raise each of the three numbers, for the
 * rating card, under the rules in force today. The new rules bring their own:
 * lib/ratings/todayLine.js `todayLines({ S, today, friends, unread, ate })`,
 * the same shape, keyed by the stored ids. Swap it in ClimbHub.jsx (one
 * import and one call) and delete this file.
 *   → { brain, fitness, social }: each { line, done, action }
 */
import { trackerDone } from '../../../lib/trackers/done';

export function ratingLines({ S, today, friends = [], unread = [], ate = false }) {
  const logs = (S.logs || {})[today] || {};
  const brain = (S.trackers || []).filter(t => t && t.id && t.category === 'brain');
  const open = brain.find(t => !trackerDone(t, logs[t.id]));
  const who = unread[0] ? String(unread[0].name || '').split(/\s+/)[0] : null;
  return {
    brain: open ? { line: `Tick ${open.name}`, done: false, action: 'tick' } : brain.length ? { line: 'Ticked for today', done: true, action: null } : { line: 'Finish a goal', done: false, action: 'goals' },
    fitness: ate ? { line: 'Food logged today', done: true, action: null } : { line: 'Log some food', done: false, action: 'food' },
    social: who ? { line: `Write back to ${who}`, done: false, action: 'message' } : friends.length ? { line: 'Write to a friend', done: false, action: 'message' } : { line: 'Add a friend', done: false, action: 'friend' },
  };
}
