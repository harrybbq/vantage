/**
 * What the calendar is about to ask for: a training event starting within
 * three hours, and the tracker it ticks. The climb's Today list lights
 * that row.
 *
 * Which tracker is the app's own answer (lib/body/goal.js trainingTrackers):
 * the gym and cardio trackers picked with the body goal first, then the names
 * it already reads as weights or cardio. A tracker that fills itself from
 * a workout wins among the weights. Two that fit equally well is a guess,
 * so then nothing is lit.
 *   → { id, title, time } | null
 * Pure: the clock is passed in. soon.test.mjs.
 */
import { eventsOn } from '../calendar/events.js';
import { trainingTrackers, CARDIO_RE } from '../body/goal.js';

const AHEAD = 180;

export function trackerForTraining(S, title) {
  const goal = (S && S.bodyGoal) || {};
  const cardio = CARDIO_RE.test(title || '');
  const list = trainingTrackers(S, goal)[cardio ? 'cardio' : 'weights'];
  const picked = cardio ? goal.cardioTrackerId : goal.gymTrackerId;
  if (picked && list.includes(picked)) return picked;
  if (!cardio) {
    const auto = ((S && S.trackers) || []).filter(t => t && t.auto && (t.auto.source === 'workout' || t.auto.source === 'lifts'));
    if (auto.length === 1) return auto[0].id;
  }
  return list.length === 1 ? list[0] : null;
}

export function soonFor(S, today, now) {
  const m = now.getHours() * 60 + now.getMinutes();
  for (const ev of eventsOn(S, today)) {
    if (!ev || ev.kind !== 'training' || !/^\d\d:\d\d/.test(ev.time || '')) continue;
    const at = Number(ev.time.slice(0, 2)) * 60 + Number(ev.time.slice(3, 5));
    if (at < m || at > m + AHEAD) continue;
    const id = trackerForTraining(S, ev.title);
    if (id) return { id, title: ev.title, time: ev.time.slice(0, 5) };
  }
  return null;
}
