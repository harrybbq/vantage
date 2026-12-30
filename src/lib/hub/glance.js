/**
 * The tiles beside the climb's week: what is next on the calendar, food,
 * messages and the rating. One way to say a number everywhere: the figure,
 * what it counts, and what else is true about it.
 *
 *   glanceTiles({ sources, event, food, unread, waiting, ovr, prestige, now })
 *     → [{ key, target, n, what, more, label, tone, word }]
 *       target  the hub item a tap jumps to, or 'rating'
 *       n       the figure; `word` when it is a word ("Today") and not one
 *       what    on a phone, the one line under the figure
 *       more    the second line, on a desktop
 *       tone    'warn' for over the day's calories
 *
 * A tile is only there when something on this hub answers it (lineSources,
 * dayLine.js); the rating is always there. Pure: the clock is passed in.
 */
const fmt = n => Math.round(Math.abs(Number(n) || 0)).toLocaleString('en-GB');
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const noon = iso => { const [y, m, d] = String(iso).split('-').map(Number); return new Date(y, m - 1, d, 12); };

/** "Today" · "Tomorrow" · "Sat" within the week · "26 Mar" after it. */
export function dayWord(iso, now) {
  const d = noon(iso), t = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const days = Math.round((d - t) / 86400000);
  return days <= 0 ? 'Today' : days === 1 ? 'Tomorrow' : days < 7 ? WD[d.getDay()] : `${d.getDate()} ${MON[d.getMonth()]}`;
}

/** "In 40 minutes" when it is within the hour, "Now" once it has started. */
export function inWords(time, now) {
  const m = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) - (now.getHours() * 60 + now.getMinutes());
  if (m <= 0) return 'Now';
  return m < 60 ? `In ${m} ${m === 1 ? 'minute' : 'minutes'}` : 'Today';
}

/** `event`: one of upcoming()'s rows ({ iso, sort, title }), its time read from the sort key. */
export function eventTile(event, target, now) {
  if (!event || !target) return null;
  const time = (/ (\d\d:\d\d)/.exec(event.sort || '') || [])[1] || null;
  const day = dayWord(event.iso, now), today = day === 'Today';
  const title = event.title || 'Untitled';
  return {
    key: 'next', target, n: time || day, word: !time, tone: null,
    what: title, phone: time && !today ? day : title,
    more: !time ? 'Up next' : today ? inWords(time, now) : day,
    label: `${title}, ${day}${time ? ` at ${time}` : ''}. Show what is up next`,
  };
}

/** The rating as ten steps: which one you stand on, 0 to 9. The last is 99 itself, so nobody stands on it early. */
export const ratingStep = ovr => Math.max(0, Math.min(9, Math.floor(((Number(ovr) || 0) * 9) / 99)));

const first = name => String(name || '').trim().split(/\s+/)[0];

export function glanceTiles({ sources = {}, event = null, food = null, unread = 0, waiting = [], ovr = null, prestige = 0, next = null, now = new Date() } = {}) {
  const out = [];
  const ev = eventTile(event, sources.next, now);
  if (ev) out.push(ev);
  if (sources.food && food) {
    const over = food.left < 0, n = fmt(food.left);
    out.push({ key: 'food', target: sources.food, n, what: over ? 'kcal over' : 'kcal left', more: 'Food today', tone: over ? 'warn' : null, label: `${n} calories ${over ? 'over today’s target' : 'left today'}. Show food` });
  }
  const u = Math.max(0, Math.floor(Number(unread) || 0));
  if (sources.unread && u > 0) {
    const from = waiting.filter(w => w && w.n > 0).slice(0, 2);
    const rest = u - from.reduce((s, w) => s + w.n, 0);
    out.push({
      key: 'unread', target: sources.unread, n: u > 99 ? '99+' : String(u), what: 'unread', tone: null,
      more: from.length ? `${from.map(w => `${w.n} from ${first(w.name)}`).join(', ')}${rest > 0 ? `, ${rest} more` : ''}` : 'Messages',
      label: `${u} unread ${u === 1 ? 'message' : 'messages'}. Show friends`,
    });
  }
  const p = Math.max(0, Math.floor(Number(prestige) || 0));
  out.push({
    key: 'rating', target: 'rating', n: ovr ? String(ovr) : '–', what: 'rating', tone: null,
    more: next ? `${next} at 99` : p ? `Prestige ${p}` : 'Out of 99', ovr: ovr || 0,
    label: `${ovr ? `Your rating, ${ovr}` : 'Your rating'}${p ? `, prestige ${p}` : ''}. Open your rating card`,
  });
  return out;
}
