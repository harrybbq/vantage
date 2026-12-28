/**
 * What a cash-flow row says: how much a month, and where it goes.
 * (S.projection.items; the shape is in derive.js.) No imports, so
 * anything may use it.
 *
 * A row used to name one pot or one account. Since 27 Dec 2026 it can
 * also carry (all additive; a row without them reads as it always did):
 *   split  [{ id, accountId, amount, cap, overflowId }]
 *          `amount` at the row's own cadence. `cap` is how much may go
 *          into that account in a tax year; past it the rest goes to
 *          `overflowId`. With a split, the row's `amount` is their sum.
 *   start, end  'YYYY-MM-DD', the first and last day it may be paid.
 *          `from` / `until` ('YYYY-MM') are written beside them as the
 *          first and last MONTH it is paid in, which is what the month
 *          sums below and older versions of the app read.
 */

/** A row's amount expressed per month, whatever cadence it is entered at. */
export function toMonthly(amount, freq) {
  const v = parseFloat(amount) || 0;
  if (freq === 'year') return v / 12;
  if (freq === 'week') return v * 52 / 12;
  return v;
}

const capOf = v => { const n = parseFloat(v); return Number.isFinite(n) && n >= 0 && v !== '' ? n : null; };
export const splitOf = it => (it && Array.isArray(it.split) ? it.split.filter(l => l && l.accountId) : []);

/** Where a row's money goes, per month: one line an account (or the one pot it names); [] when it goes nowhere. */
export function linesOf(it) {
  if (!it) return [];
  const split = splitOf(it);
  if (split.length) {
    return split.map((l, i) => ({
      id: l.id || String(i), accountId: l.accountId, goalId: null,
      amount: toMonthly(l.amount, it.freq), cap: capOf(l.cap), overflowId: l.overflowId || null,
    }));
  }
  if (!it.goalId && !it.accountId) return [];
  return [{ id: '', accountId: it.accountId || null, goalId: it.goalId || null, amount: toMonthly(it.amount, it.freq), cap: null, overflowId: null }];
}
export const isRouted = it => linesOf(it).length > 0;
