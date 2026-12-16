/**
 * Recent: what the coin balance opens in the new design (mockup "Notices,
 * Food, Vitals, Social", option C).
 *
 * A notice shows for a few seconds; this is where one you missed still
 * is. Nothing new is stored: the list is read from what the state already
 * keeps, `coinHistory` (coins in and out, each with its time) and
 * `visions` (the date each honour was earned). It can therefore only show
 * those two things. A food goal or a streak with no coins attached is not
 * recorded anywhere, and is not here.
 *
 * Pure.
 */
import { VISIONS_BY_ID } from '../visions/definitions.js';

const COIN_SUB = { earn: 'Earned', spend: 'Spent', refund: 'Refunded' };

/** Newest first: { kind: 'coin' | 'honour', title, sub, amount, ts } */
export function recentItems(S, { limit = 40 } = {}) {
  const out = [];
  for (const h of Array.isArray(S?.coinHistory) ? S.coinHistory : []) {
    const ts = Number(h?.ts), amount = Number(h?.amount);
    if (!Number.isFinite(ts) || !Number.isFinite(amount) || !amount) continue;
    out.push({ kind: 'coin', title: String(h.label || 'Coins'), sub: COIN_SUB[h.type] || (amount > 0 ? 'Earned' : 'Spent'), amount, ts });
  }
  const visions = S?.visions && typeof S.visions === 'object' ? S.visions : {};
  for (const [id, v] of Object.entries(visions)) {
    const def = VISIONS_BY_ID[id], ts = Date.parse(v?.unlockedAt || '');
    if (!def || !Number.isFinite(ts)) continue;
    out.push({ kind: 'honour', title: def.title, sub: def.desc, amount: 0, ts });
  }
  out.sort((a, b) => b.ts - a.ts);
  return out.slice(0, Math.max(0, limit));
}

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayStart = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };

export function dayLabel(ts, now = Date.now()) {
  const days = Math.round((dayStart(now) - dayStart(ts)) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  const d = new Date(ts), sameYear = d.getFullYear() === new Date(now).getFullYear();
  return `${DOW[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}${sameYear ? '' : ` ${d.getFullYear()}`}`;
}

/** [{ label, items }] in the order given (newest first). */
export function groupByDay(items, now = Date.now()) {
  const groups = [];
  for (const it of items) {
    const label = dayLabel(it.ts, now);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(it);
    else groups.push({ label, items: [it] });
  }
  return groups;
}

export const timeOf = ts => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
