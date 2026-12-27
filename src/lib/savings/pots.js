/**
 * What a pot holds, and which accounts pay for it.
 *
 * One source of truth (27 Dec 2026). A pot's amount used to be a second
 * hand-entered figure beside its accounts, so the two drifted: a pound
 * apart, then more with every day's interest. A pot that has accounts now
 * IS what they hold. A pot with none still counts its contributions.
 *
 * Additive keys on S.savings[]:
 *   payFrom    [accountId, …] the accounts that can pay for it, in the
 *              order they are drawn on. Without it: the accounts marked
 *              for this pot (account.goalId), in list order.
 *   firstHome  true lets a Lifetime ISA pay for it. Nothing else does:
 *              any other withdrawal from one costs 25%.
 *
 * Two pots may share an account. Each pound is counted once: pots with a
 * date come first, soonest first, then the rest in list order, and each
 * takes what it still needs. What nobody needs yet sits with the last pot
 * on that account, so the pots always add up to the accounts behind them.
 *
 * Pure. `potsNow` is a VIEW: never write what it returns back to state.
 */
import { isLisa } from './accounts.js';
import { isIso } from './dates.js';
import { balanceNow } from './interest.js';

export const listOf = v => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []);
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

function chosenFor(goal, accounts) {
  const list = listOf(accounts);
  const picked = Array.isArray(goal && goal.payFrom)
    ? goal.payFrom.map(id => list.find(a => a.id === id)).filter(Boolean)
    : list.filter(a => goal && a.goalId && a.goalId === goal.id);
  return [...new Set(picked)];
}
/** The accounts that can pay for a pot, in order. */
export const payersOf = (goal, accounts) => chosenFor(goal, accounts).filter(a => !isLisa(a) || goal.firstHome === true);
/** Lifetime ISAs on its list that may not pay for it, because it isn't marked as a first home. */
export const blockedFor = (goal, accounts) => chosenFor(goal, accounts).filter(a => isLisa(a) && goal.firstHome !== true);
/** The list as it stands, before the Lifetime ISA rule, for editing. */
export const payListOf = chosenFor;

/** Pots in the order they are served. */
export function byPriority(goals) {
  const due = g => (isIso(g.targetDate) ? g.targetDate : '9999');
  return goals.map((g, i) => ({ g, i })).sort((a, b) => (due(a.g) < due(b.g) ? -1 : due(a.g) > due(b.g) ? 1 : a.i - b.i)).map(x => x.g);
}

/**
 * Share the balances out.
 *   pots   [{ id, target, payers: [accountId], own }] in priority order;
 *          `own` is the pot's own money when it has no accounts
 *   bal    { accountId: amount }
 * → { [id]: { avail, value, takes: [{ id, amount }] } }
 *   avail  everything it could call on after the pots before it
 *   takes  what it has claimed, account by account, in its own order
 */
export function shareOut(pots, bal) {
  const rem = { ...bal };
  const out = {};
  for (const p of pots) {
    if (!p.payers.length) { out[p.id] = { avail: p.own, value: p.own, takes: [] }; continue; }
    const avail = p.payers.reduce((s, id) => s + (rem[id] || 0), 0);
    let need = Math.max(0, p.target);
    const takes = [];
    for (const id of p.payers) {
      const take = Math.min(rem[id] || 0, need);
      if (take > 0) { takes.push({ id, amount: take }); rem[id] -= take; need -= take; }
    }
    out[p.id] = { avail, value: takes.reduce((s, x) => s + x.amount, 0), takes };
  }
  for (let i = pots.length - 1; i >= 0; i--) for (const id of pots[i].payers) if (rem[id] > 0) { out[pots[i].id].value += rem[id]; rem[id] = 0; }
  return out;
}

/** The pots as shareOut wants them, from state. */
export function potList(S) {
  const accounts = listOf(S && S.savingsAccounts);
  return byPriority(listOf(S && S.savings).filter(g => g.id && !g.completedAt)).map(g => ({
    id: g.id, goal: g, target: num(g.target), due: isIso(g.targetDate) ? g.targetDate : null,
    payers: payersOf(g, accounts).map(a => a.id), blocked: blockedFor(g, accounts).map(a => a.id), own: num(g.current),
  }));
}
export const balancesNow = (S, now = Date.now()) => Object.fromEntries(listOf(S && S.savingsAccounts).filter(a => a.id).map(a => [a.id, balanceNow(a, now)]));

/** S.savings with each pot's `current` as it really stands today. `S.savings` itself when no pot has accounts. */
export function potsNow(S, now = Date.now()) {
  const list = S && S.savings;
  if (!Array.isArray(list) || !listOf(S.savingsAccounts).length) return Array.isArray(list) ? list : [];
  const pots = potList(S);
  const spent = g => g && g.completedAt && Number(g.completedAmount) > (Number(g.current) || 0);
  if (!pots.some(p => p.payers.length) && !list.some(spent)) return list;
  const share = shareOut(pots, balancesNow(S, now));
  const backed = new Set(pots.filter(p => p.payers.length).map(p => p.id));
  return list.map(g => (g && backed.has(g.id) ? { ...g, current: Math.round(share[g.id].value * 100) / 100 } : spent(g) ? { ...g, current: Number(g.completedAmount) } : g));
}

/** Which pot an account's money counts towards today: the first it pays for that isn't full, else the last. → { accountId: goalId } */
export function feeds(S, now = Date.now()) {
  const pots = potList(S), share = shareOut(pots, balancesNow(S, now)), out = {};
  for (const p of [...pots].reverse()) for (const id of p.payers) if (!out[id] || share[p.id].avail < p.target - 0.005) out[id] = p.id;
  return out;
}
