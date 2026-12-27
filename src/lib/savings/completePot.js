/**
 * Completing a pot: the money is spent, so take it out of the accounts
 * that were holding it.
 *
 * ── Which accounts, in what order ────────────────────────────────────
 * The pot's own list (`payFrom`, pots.js), top first, each emptied as far
 * as it needs to be before the next is touched. Until 27 Dec 2026 there
 * was one list for every pot, the accounts ticked "pays out completed
 * pots" in the order they sat, so buying a car could empty the house
 * fund. Those ticks (`drainable`) are kept in state and no longer read.
 *
 * A Lifetime ISA is on no list but a first home's, whatever the list
 * says: `payersOf` leaves it out, and any other withdrawal costs 25%.
 *
 * If its accounts hold less than was spent, they are drawn to zero and
 * the rest is reported as `short`. The pot still completes: the confirm
 * step shows the shortfall first, and whether the rest came from a
 * current account is the user's business, not ours.
 *
 * ── What happens to the pot ──────────────────────────────────────────
 * Nothing is deleted and `current` is not touched: a pot that reached
 * its target is still an achievement (ratings and visions both read it).
 * It gains `completedAt`, `completedAmount` and `drained` — the exact
 * withdrawals, which is what makes UNDO exact: each amount goes back to
 * the account it came from.
 *
 * Every balance change goes through `settleAccount`, so interest earned
 * up to today is folded in before anything is taken out.
 */
import { balanceNow, settleAccount } from './interest.js';
import { payersOf, blockedFor, potsNow } from './pots.js';
import { withSnapshot } from './history.js';

const pence = v => Math.round((Number(v) || 0) * 100) / 100;

/** Pots that are still being saved into. */
export const livePots = goals => (goals || []).filter(g => g && !g.completedAt);

/**
 * What completing this pot WOULD do — for the confirm step.
 * `amount` is what it really cost; left out, it is the target of a full
 * pot, or what one that isn't full yet holds.
 * @returns null if no such live pot, else
 *   { goal, amount, draws: [{ id, name, before, take, after }], covered, short, payers, blocked }
 */
export function planPotCompletion(S, goalId, now = Date.now(), { accounts: useAccounts = true, amount: spent = null } = {}) {
  const goal = (S?.savings || []).find(g => g.id === goalId);
  if (!goal || goal.completedAt) return null;
  const accounts = useAccounts ? payersOf(goal, S?.savingsAccounts) : [];
  const holds = accounts.length ? Number((potsNow(S, now).find(g => g && g.id === goalId) || goal).current) || 0 : Number(goal.current) || 0;
  const target = Number(goal.target) || 0;
  const usual = accounts.length && target > 0 ? Math.min(target, holds) : holds;
  const amount = pence(Math.max(0, spent != null && Number.isFinite(Number(spent)) ? Number(spent) : usual));
  let left = amount;
  const draws = [];
  for (const a of accounts) {
    const before = pence(balanceNow(a, now));
    const take = pence(Math.min(before, left));
    draws.push({ id: a.id, name: a.name || 'Account', before, take, after: pence(before - take) });
    left = pence(left - take);
  }
  return {
    goal, amount, draws: draws.filter(d => d.take > 0),
    covered: pence(amount - left), short: left, payers: accounts.length,
    blocked: useAccounts ? blockedFor(goal, S?.savingsAccounts).map(a => a.name || 'Lifetime ISA') : [],
  };
}

/**
 * The state with the pot completed and its accounts drawn down.
 *
 * `{ accounts: false }` is for someone who cannot see accounts (they are
 * owner-only — lib/savings/visibleAccounts): the pot completes with
 * nothing drawn, and `savingsAccounts` and `savingsHistory` are not
 * touched at all — not even re-mapped.
 */
export function completePot(prev, goalId, now = Date.now(), { accounts = true, amount = null } = {}) {
  if (!accounts) {
    const plan = planPotCompletion(prev, goalId, now, { accounts: false, amount });
    if (!plan) return prev;
    return {
      ...prev,
      savings: (prev.savings || []).map(g => (g.id === goalId
        // A record kept by an earlier accounts-off undo stays put.
        ? { ...g, completedAt: now, completedAmount: plan.amount,
            drained: Array.isArray(g.drained) && g.drained.length ? g.drained : [] }
        : g)),
    };
  }
  const plan = planPotCompletion(prev, goalId, now, { amount });
  if (!plan) return prev;
  const takes = new Map(plan.draws.map(d => [d.id, d.take]));
  return withSnapshot({
    ...prev,
    savingsAccounts: (prev.savingsAccounts || []).map(a =>
      (takes.has(a.id) ? settleAccount(a, -takes.get(a.id), now) : a)),
    savings: (prev.savings || []).map(g => (g.id === goalId ? {
      ...g,
      completedAt: now,
      completedAmount: plan.amount,
      drained: plan.draws.map(d => ({ accountId: d.id, amount: d.take })),
    } : g)),
  }, now);
}

/**
 * Undo a completion: every withdrawal goes back where it came from, and
 * the pot is live again. An account deleted since simply cannot be
 * refunded — the rest still are. `{ accounts: false }`: see completePot.
 */
export function undoCompletePot(prev, goalId, now = Date.now(), { accounts = true } = {}) {
  const goal = (prev.savings || []).find(g => g.id === goalId);
  if (!goal || !goal.completedAt) return prev;
  if (!accounts) {
    // No refund — that would rewrite balances this person cannot see —
    // and `drained` is KEPT rather than cleared: it is the only record
    // of what was taken from which account, should the gate ever lift.
    return {
      ...prev,
      savings: (prev.savings || []).map(g => (g.id === goalId
        ? { ...g, completedAt: null, completedAmount: null }
        : g)),
    };
  }
  const back = new Map();
  for (const d of (goal.drained || [])) {
    if (d && d.accountId) back.set(d.accountId, pence((back.get(d.accountId) || 0) + (Number(d.amount) || 0)));
  }
  return withSnapshot({
    ...prev,
    savingsAccounts: (prev.savingsAccounts || []).map(a =>
      (back.has(a.id) ? settleAccount(a, back.get(a.id), now) : a)),
    savings: (prev.savings || []).map(g => (g.id === goalId
      ? { ...g, completedAt: null, completedAmount: null, drained: null }
      : g)),
  }, now);
}
