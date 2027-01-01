/**
 * How a friend's week is going, from what friends already share: the
 * activity days in public_stats.heatmap_days, and nothing else.
 *
 *   friendWeek(heatmap, today) → { days, dow, so, active, known }
 *     days    Monday to Sunday: { key, label, level 0–3, at, state }
 *             `at` is the running total a flight stands on
 *     so      days of the week so far · active  how many they were active on
 *     known   whether they share it at all
 * Pure. Nothing new is stored or shared. week.test.mjs.
 */
import { weekDays } from '../hub/weekClimb.js';

const LABEL = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const levelOf = d => Math.max(0, Math.min(3, Math.floor(Number(d && d.intensity) || 0)));

export function friendWeek(heatmap, today) {
  const list = Array.isArray(heatmap) ? heatmap.filter(d => d && d.ymd) : [];
  const by = new Map(list.map(d => [d.ymd, levelOf(d)]));
  const { dow, keys } = weekDays(today);
  let at = 0;
  const days = keys.map((key, i) => {
    const level = i <= dow ? by.get(key) || 0 : 0;
    at += level;
    return { key, label: LABEL[i], level, at, state: i < dow ? 'past' : i === dow ? 'today' : 'ahead' };
  });
  return { days, dow, so: dow + 1, active: days.filter(d => d.level > 0).length, known: list.length > 0 };
}

/** The names of their latest wins, as shared. */
export const winNames = wins => (Array.isArray(wins) ? wins : []).map(w => w && w.name).filter(Boolean);
