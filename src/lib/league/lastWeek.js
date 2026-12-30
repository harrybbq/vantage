/**
 * What happened to your group last week, said once.
 *
 * Every Monday settle-leagues writes one `league_weeks` row per group
 * (division, position, score, outcome) and moves the group. Nothing ever
 * told the member: the only trace was a coin payout for the top three
 * climbers. The rows are readable by any signed-in user (groups_schema
 * RLS), so the app reads the newest one for its own group and shows it
 * once.
 *
 * "Once" is kept on the device (localStorage, a week's date and nothing
 * else): a result is not state worth syncing, and the cost of forgetting
 * is seeing it a second time on another phone.
 *
 *   mondayOf(now)      the Monday of this week, YYYY-MM-DD, local time
 *   shouldCheck        has this device already looked this week?
 *   pickResult         the row to show, or null (seen, stale, or from
 *                      before you joined)
 *   resultCopy         the sheet's words
 *
 * Pure, apart from the two storage helpers, which never throw.
 */
export const LEAGUE_SEEN_KEY = 'vb_league_seen';

/** Division names, best first. netlify/lib/leagues.js DIVISIONS is the
 *  source; lastWeek.test.mjs reads that file and fails if they differ. */
export const DIVISION_NAMES = Object.freeze([
  'Obsidian', 'Ruby', 'Diamond', 'Sapphire', 'Emerald', 'Jade', 'Gold', 'Silver', 'Bronze', 'Iron',
]);
export const divisionName = num => DIVISION_NAMES[Number(num) - 1] || '';

const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function mondayOf(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return iso(d);
}

export function readSeen(storage) {
  try { const v = storage.getItem(LEAGUE_SEEN_KEY); return /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null; } catch { return null; }
}
export function markSeen(storage, monday) {
  try { storage.setItem(LEAGUE_SEEN_KEY, monday); } catch { /* shown again next time */ }
}

/** One look a week per device: after it, nothing is asked of the server until next Monday. */
export function shouldCheck(seen, now = new Date()) {
  return !seen || seen < mondayOf(now);
}

const DAY = 86400000;
const ORD = n => { const v = n % 100; return n + (v >= 11 && v <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'); };

/**
 * `row`: the newest league_weeks row for the member's group, or null.
 * Shown only if it was settled in the last seven days and the member was
 * in the group before that week ended (a result from before you joined
 * is not yours).
 */
export function pickResult(row, { joinedAt = null, now = new Date() } = {}) {
  if (!row || !row.week_start || !['promoted', 'held', 'relegated'].includes(row.outcome)) return null;
  const settled = Date.parse(row.settled_at || '');
  if (!Number.isFinite(settled) || now.getTime() - settled > 7 * DAY || settled > now.getTime() + DAY) return null;
  const joined = Date.parse(joinedAt || '');
  if (Number.isFinite(joined) && joined > settled) return null;
  const division = Number(row.division), position = Number(row.position);
  if (!divisionName(division) || !(position >= 1)) return null;
  return { week: row.week_start, division, position, outcome: row.outcome, score: Number(row.score) || 0 };
}

/** The sheet's words. `groupName` and `groups` (how many were ranked) are optional. */
export function resultCopy(result, { groupName = '', groups = 0, overall = 'OVR' } = {}) {
  const from = divisionName(result.division);
  const to = result.outcome === 'promoted' ? divisionName(result.division - 1)
    : result.outcome === 'relegated' ? divisionName(result.division + 1) : from;
  const title = result.outcome === 'promoted' ? `Promoted to ${to}`
    : result.outcome === 'relegated' ? `Down to ${to}` : `Staying in ${from}`;
  const who = groupName || 'Your group';
  const place = groups >= result.position && groups > 1 ? `${ORD(result.position)} of ${groups} groups` : ORD(result.position);
  const why = result.outcome === 'promoted' ? 'The top places go up.'
    : result.outcome === 'relegated' ? 'The bottom places go down.' : 'The places in between hold.';
  return {
    eyebrow: `Last week · ${from} division`,
    title,
    line: `${who} finished ${place}. ${why}`,
    tone: result.outcome === 'promoted' ? 'up' : result.outcome === 'relegated' ? 'down' : 'held',
    climbed: `${result.score > 0 ? '+' : ''}${result.score}${overall ? ` ${overall}` : ''}`,
  };
}
