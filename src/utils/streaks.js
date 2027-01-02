/**
 * Recalculate streaks for all boolean trackers.
 * Returns a new streaks map { [trackerId]: { current, best, lastDate } }
 *
 * Logic:
 * - Sort all logged dates ascending
 * - Walk day-by-day; consecutive true days = streak increments
 * - If yesterday was logged true AND today also true → increment
 * - If today logged true but yesterday not → reset to 1
 * - If today not yet logged → preserve last streak (not broken until tomorrow)
 * - A tracker that is for some days of the week (lib/trackers/days.js) is only
 *   broken by a day it asked for: Friday to Monday is one run for a gym
 *   tracker set to Monday to Friday
 */
import { missedBetween } from '../lib/trackers/days.js';

export function recalcStreaks(logs, trackers, prevStreaks = {}, today = getTodayStr()) {
  const boolTrackers = trackers.filter(t => t.type === 'boolean');

  const newStreaks = { ...prevStreaks };

  boolTrackers.forEach(tracker => {
    // Collect all dates where this tracker was logged true, sorted
    const trueDates = Object.entries(logs)
      .filter(([, dayLog]) => dayLog[tracker.id] === true)
      .map(([date]) => date)
      .sort();

    if (!trueDates.length) {
      newStreaks[tracker.id] = { current: 0, best: (prevStreaks[tracker.id]?.best || 0), lastDate: null };
      return;
    }

    // Calculate longest streak and current streak
    let best = 1;
    let runLen = 1;
    for (let i = 1; i < trueDates.length; i++) {
      if (!missedBetween(tracker, trueDates[i - 1], trueDates[i])) {
        runLen++;
        if (runLen > best) best = runLen;
      } else {
        runLen = 1;
      }
    }

    // Current streak: streak ending at the most recent logged date
    const lastLogged = trueDates[trueDates.length - 1];
    let current = 1;
    for (let i = trueDates.length - 2; i >= 0; i--) {
      if (!missedBetween(tracker, trueDates[i], trueDates[i + 1])) current++;
      else break;
    }

    // A day it asked for has gone by since the last one → streak is broken
    if (missedBetween(tracker, lastLogged, today)) current = 0;

    const prevBest = prevStreaks[tracker.id]?.best || 0;
    newStreaks[tracker.id] = {
      current,
      best: Math.max(best, prevBest, current),
      lastDate: lastLogged,
    };
  });

  return newStreaks;
}

function getTodayStr() {
  const today = new Date();
  return today.getFullYear() + '-' +
    String(today.getMonth() + 1).padStart(2, '0') + '-' +
    String(today.getDate()).padStart(2, '0');
}
