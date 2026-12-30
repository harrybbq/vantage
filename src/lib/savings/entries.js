/**
 * Money going into, or being entered on, an account.
 *
 * Three things put money on an account: typing its balance, the monthly
 * post, and adding to a pot by hand. All three come through here, so all
 * three keep the same books: what has been paid in this tax year, the
 * government bonus a Lifetime ISA is owed next month, and which planned
 * payments the balance already holds. Without the last one, typing a
 * balance after pay day and then confirming the month added it twice.
 *
 * New keys, all additive and all on the account: accounts.js lists them.
 * Pure: state in, state out.
 */
import { settleAccount } from './interest.js';
import { isLisa, LISA_BONUS } from './accounts.js';
import { listOf, payersOf, potsNow } from './pots.js';
import { runForecast, countedTo } from './forecast.js';
import { isoDay, taxYearOf, addMonthsIso } from './dates.js';

const pence = v => Math.round((Number(v) || 0) * 100) / 100;
const bump = (map, key, by) => ({ ...(map || {}), [key]: pence((Number((map || {})[key]) || 0) + by) });
/** Nothing owed from days the balance already covers. */
const after = (map, day) => Object.fromEntries(Object.entries(map || {}).filter(([d]) => d > day));

/** The books for a payment into this account; the balance is not touched. */
export function bookPayment(a, amount, date) {
  if (!(amount > 0)) return a;
  const out = { ...a, paidIn: bump(a.paidIn, taxYearOf(date), amount) };
  if (isLisa(a)) out.bonusDue = bump(a.bonusDue, addMonthsIso(date, 1), amount * LISA_BONUS);
  return out;
}

/** The balance now holds every planned payment up to `day`. */
export function upTo(a, day) {
  const was = countedTo(a);
  if (was && was >= day) return a;
  const out = { ...a, countedTo: day };
  if (a.bonusDue) out.bonusDue = after(a.bonusDue, day);
  if (a.overDue) out.overDue = after(a.overDue, day);
  return out;
}

/**
 * "This is what it holds today." The interest clock restarts, and any
 * payment planned since the last figure is taken to be in the new one.
 */
export function enterBalance(prev, id, value, now = Date.now()) {
  const accounts = listOf(prev && prev.savingsAccounts);
  const a = accounts.find(x => x.id === id);
  if (!a) return prev;
  const today = isoDay(now), was = countedTo(a);
  let mine = a;
  const spill = {};                                            // overflow this account's payments sent elsewhere
  if (was && was < today) {
    for (const e of runForecast(prev, { now, months: 0, only: true }).log) {
      if (e.date > today) continue;
      if (e.accountId === id && e.source !== 'gov') mine = bookPayment(mine, e.amount, e.date);
      else if (e.over && e.from === id) (spill[e.accountId] = spill[e.accountId] || []).push(e);
    }
  }
  const entered = { ...upTo(mine, today), balance: value, balanceAt: now };
  return {
    ...prev,
    savingsAccounts: prev.savingsAccounts.map(x => {
      if (!x) return x;
      if (x.id === id) return entered;
      return spill[x.id] ? { ...x, overDue: spill[x.id].reduce((m, e) => bump(m, e.date, e.amount), x.overDue) } : x;
    }),
  };
}

/** Money into (or out of) one account on a day. */
export function moveMoney(prev, id, amount, now = Date.now(), date = isoDay(now)) {
  if (!listOf(prev && prev.savingsAccounts).some(a => a.id === id) || !Number.isFinite(amount) || amount === 0) return prev;
  return { ...prev, savingsAccounts: prev.savingsAccounts.map(a => (a && a.id === id ? bookPayment(settleAccount(a, amount, now), amount, date) : a)) };
}

/** Tick the achievement a pot is linked to, paying what ticking it by hand pays. */
export function completeLinked(state, achievementId, now = Date.now()) {
  const linked = achievementId && listOf(state.achievements).find(a => a.id === achievementId);
  if (!linked || linked.completed) return state;
  const next = { ...state, achievements: state.achievements.map(a => (a && a.id === achievementId ? { ...a, completed: true, completedAt: now } : a)) };
  if (linked.coins > 0) {
    next.coins = (state.coins || 0) + linked.coins;
    next.coinHistory = [{ type: 'earn', label: linked.name, amount: linked.coins, ts: now }, ...(state.coinHistory || [])];
  }
  return next;
}

/**
 * After a balance moved: any pot this carried over its target ticks its
 * linked achievement. Pots with accounts only; one without is watched
 * where its contributions are added (contribute.js).
 */
export function landPots(before, state, now = Date.now()) {
  const linked = listOf(state.savings).filter(g => g.achievementId && !g.completedAt && payersOf(g, state.savingsAccounts).length);
  if (!linked.length) return state;
  const at = S => Object.fromEntries(potsNow(S, now).filter(Boolean).map(g => [g.id, Number(g.current) || 0]));
  const was = at(before), is = at(state);
  return linked.reduce((s, g) => (g.target > 0 && is[g.id] >= g.target && !(was[g.id] >= g.target) ? completeLinked(s, g.achievementId, now) : s), state);
}
