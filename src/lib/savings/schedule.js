/**
 * When planned money moves, to the day.
 *
 * A monthly row is paid on pay day (S.pay, marked on the calendar: the
 * working day before when it lands on a weekend or bank holiday), or on
 * the day of the month the row itself names. With neither, on the month's
 * last day. Weekly and yearly rows are still spread evenly over the
 * months: they carry an amount and a cadence, not a date.
 *
 * Dated payments (S.projection.payments, additive, 27 Dec 2026):
 *   { id, label, accountId, on, every, until, amount, amounts }
 *   every    0 = once, else the months between them
 *   amounts  { '0': 1600 } what the nth one really is, when it is not
 *            `amount`: a bonus is a different figure every time
 *
 * Pure.
 */
import { linesOf } from './rows.js';
import { listOf } from './pots.js';
import { monthlyPayDay, workingDayOnOrBefore } from '../money/payday.js';
import { isIso, isoOf, ymOf, addYm, monthEnd, addMonthsIso } from './dates.js';

const payDays = new WeakMap();
function payDayIn(S, ym) {
  const pay = S && S.pay;
  if (!pay || typeof pay !== 'object') return null;
  if (!payDays.has(pay)) payDays.set(pay, new Map());
  const seen = payDays.get(pay);
  if (!seen.has(ym)) seen.set(ym, monthlyPayDay(S, ym));
  return seen.get(ym);
}

/** The day a row is paid in a month. */
export function payDateFor(S, row, ym) {
  const own = Number(row && row.payDay);
  if (own >= 1 && own <= 31) {
    const [y, m] = ym.split('-').map(Number);
    return isoOf(workingDayOnOrBefore(new Date(y, m - 1, Math.min(own, new Date(y, m, 0).getDate()))));
  }
  return payDayIn(S, ym) || monthEnd(ym);
}

/** The first and last day a row may be paid ('' = no limit). */
export function windowOf(row) {
  const ym = v => typeof v === 'string' && /^\d{4}-\d{2}$/.test(v);
  return {
    start: isIso(row.start) ? row.start : ym(row.from) ? `${row.from}-01` : '',
    end: isIso(row.end) ? row.end : ym(row.until) ? monthEnd(row.until) : '',
  };
}

/** The keys to write for exact dates: the days, and the first and last months it is paid in (rows.js). */
export function windowPatch(S, row, { start = null, end = null }) {
  let from = null, until = null;
  if (isIso(start)) { from = ymOf(start); if (payDateFor(S, row, from) < start) from = addYm(from, 1); }
  if (isIso(end)) { until = ymOf(end); if (payDateFor(S, row, until) > end) until = addYm(until, -1); }
  return { start: isIso(start) ? start : null, end: isIso(end) ? end : null, from, until };
}

/** The nth dated payment falls on. */
export const nthDate = (p, i) => addMonthsIso(p.on, i * (Number(p.every) || 0));
export const nthAmount = (p, i) => { const own = p.amounts && p.amounts[i]; return parseFloat(own != null && own !== '' ? own : p.amount) || 0; };

/** Every dated payment from one day to another, inclusive. → [{ i, date, amount }] */
export function datesOf(p, fromIso, toIso) {
  if (!p || !isIso(p.on)) return [];
  const out = [];
  for (let i = 0; i < 600; i++) {
    const date = nthDate(p, i);
    if (date > toIso || (isIso(p.until) && date > p.until)) break;
    if (date >= fromIso) out.push({ i, date, amount: nthAmount(p, i) });
    if (!(Number(p.every) > 0)) break;
  }
  return out;
}

/** Everything planned for one month, in date order, before any cap: [{ date, lines, label, itemId, source }] */
export function plannedIn(S, ym) {
  const proj = (S && S.projection) || {};
  const out = [];
  for (const row of listOf(proj.items)) {
    const lines = linesOf(row);
    if (!lines.length) continue;
    const { start, end } = windowOf(row);
    // Pay day on the 1st can be pulled back into the month before.
    for (const m of [ym, addYm(ym, 1)]) {
      const date = payDateFor(S, row, m);
      if (ymOf(date) !== ym || (start && date < start) || (end && date > end)) continue;
      out.push({ date, lines, label: row.label || '', itemId: row.id, source: 'rule' });
    }
  }
  for (const p of listOf(proj.payments)) {
    if (!p.accountId) continue;
    for (const d of datesOf(p, `${ym}-01`, monthEnd(ym))) {
      out.push({ date: d.date, lines: [{ id: String(d.i), accountId: p.accountId, goalId: null, amount: d.amount, cap: null, overflowId: p.overflowId || null }], label: p.label || '', itemId: p.id, source: 'oneoff' });
    }
  }
  return out.map((e, i) => ({ e, i })).sort((a, b) => (a.e.date < b.e.date ? -1 : a.e.date > b.e.date ? 1 : a.i - b.i)).map(x => x.e);
}
