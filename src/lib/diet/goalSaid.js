/**
 * Has today's food goal been announced on this device?
 *
 * The Food page used to remember that in a ref, which lives as long as
 * the page is mounted: every visit to the tab announced "Calorie goal
 * hit" and "Protein goal hit" again. This keeps one small record in
 * localStorage, for one day only (a new day overwrites it), and holds a
 * date and the names of the goals said: nothing about what was eaten.
 *
 * Never throws: with no storage the answer is "not yet", which is the
 * old behaviour.
 */
export const GOAL_SAID_KEY = 'vb_food_goal_said';

function read(storage) {
  try {
    const v = JSON.parse(storage.getItem(GOAL_SAID_KEY) || 'null');
    return v && typeof v.d === 'string' && Array.isArray(v.k) ? v : null;
  } catch { return null; }
}

export function wasSaid(storage, date, which) {
  const v = storage ? read(storage) : null;
  return !!v && v.d === date && v.k.includes(which);
}

export function markSaid(storage, date, which) {
  if (!storage) return;
  try {
    const v = read(storage);
    const k = v && v.d === date ? v.k.filter(x => x !== which) : [];
    storage.setItem(GOAL_SAID_KEY, JSON.stringify({ d: date, k: [...k, which] }));
  } catch { /* private window, storage full: say it again next time */ }
}
