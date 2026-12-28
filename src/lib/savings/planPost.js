/**
 * The month that has just finished, posted from the plan.
 *
 * ── Why ──────────────────────────────────────────────────────────────
 * The cash flow already states what moves every month: £250 into the
 * house deposit, £100 into the ISA, on a standing order that does not
 * need supervising. And then the user was asked to type both of them
 * into the pot ledger by hand, every month, forever — or, far more
 * likely, not to, and to watch their pots read as behind when they were
 * not.
 *
 * Vantage has no bank connection and no purchase history, so it cannot
 * KNOW the money moved. What it can do is stop asking for data it has
 * already been given: propose the month from the plan and take one tap
 * for the whole thing. Derivation where sensing is not available.
 *
 * ── The line this does not cross ─────────────────────────────────────
 * It never posts on its own. Every entry it writes is money the user
 * confirmed, on rows they can edit or drop first, and the confirmation
 * is per month rather than standing — an app that silently grew your
 * savings would be worse than useless, because the number would be
 * wrong in the direction you wanted to believe.
 *
 * ── Never twice ──────────────────────────────────────────────────────
 * Three guards, because posting the same month twice is inventing money:
 *   1. `S.planLedger.months[month]` records every month decided, posted
 *      or skipped, and a decided month is never proposed again.
 *   2. Contribution ids are deterministic (`plan-2026-08-<itemId>`), and
 *      addContribution refuses an id already on the pot's ledger.
 *   3. `S.planLedger.from` is set the first time a plan is seen, and
 *      nothing before that month is ever proposed — connecting the
 *      feature does not back-post a year the user may already have
 *      entered by hand.
 *
 * New state key, additive:
 *   S.planLedger { from: 'YYYY-MM', months: { 'YYYY-MM': {...} } }
 *
 * Pure. No React, no network.
 */
import { settleAccount } from './interest.js';
import { linesOf } from './rows.js';
import { listOf, feeds } from './pots.js';
import { runForecast } from './forecast.js';
import { monthEnd, ymOf } from './dates.js';
import { bookPayment, upTo, landPots } from './entries.js';
import { addContribution } from './contribute.js';
import { withSnapshot } from './history.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

export const monthKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export function monthLabel(key) {
  const [y, m] = String(key || '').split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return key || '';
  return `${MONTHS[m - 1]} ${y}`;
}

/** Months from `now` to `key` — negative for a month already gone. */
export function monthOffset(key, now) {
  const [y, m] = String(key || '').split('-').map(Number);
  if (!y || !m) return 0;
  return (y * 12 + (m - 1)) - (now.getFullYear() * 12 + now.getMonth());
}

/** The month before this one. */
export function prevMonth(key) {
  const [y, m] = String(key).split('-').map(Number);
  const d = new Date(y, m - 2, 1);
  return monthKey(d);
}

const ledgerOf = S => (S && S.planLedger) || {};
const decided = (S, month) => !!(ledgerOf(S).months || {})[month];

/** Rows that send money somewhere other than the current account. */
export function routedRows(S) {
  const items = listOf(S && S.projection && S.projection.items);
  const known = new Set(listOf(S && S.savingsAccounts).map(a => a.id));
  return items.filter(it => linesOf(it).some(l => l.goalId || known.has(l.accountId)));
}
/** Is there anything here to post from: a routed row, or a dated payment into an account? */
function hasPlan(S) {
  const known = new Set(listOf(S && S.savingsAccounts).map(a => a.id));
  return routedRows(S).length > 0 || listOf(S && S.projection && S.projection.payments).some(p => known.has(p.accountId));
}

/**
 * Start the clock, the first time there is a plan to post from.
 *
 * Returns `prev` unchanged once armed, or while there is nothing
 * routed — so this can run on every open without touching state.
 */
export function armPlanLedger(prev, now = new Date()) {
  const ledger = ledgerOf(prev);
  if (ledger.from) return prev;
  if (!hasPlan(prev)) return prev;
  return { ...prev, planLedger: { ...ledger, from: monthKey(now), months: ledger.months || {} } };
}

/**
 * The one month waiting for a decision, or null.
 *
 * Only ever the month that has just finished. Offering a backlog would
 * mean asking someone to remember what moved in June, and a wrong
 * answer there is money on a pot that never arrived.
 */
export function duePlanMonth(S, now = new Date()) {
  const ledger = ledgerOf(S);
  if (!ledger.from) return null;
  const month = prevMonth(monthKey(now));
  if (month < ledger.from) return null;
  if (decided(S, month)) return null;
  if (!hasPlan(S)) return null;
  return month;
}

/**
 * What the plan says moved in `month`, one row an account: splits, caps,
 * overflow and dated payments worked out by the forecast itself
 * (forecast.js), and a Lifetime ISA's government bonus when one arrived.
 *
 * A payment the balance already holds is left out: an account whose
 * figure was typed in after pay day has it, and posting it again would
 * count it twice.
 *
 * A row naming both a pot and an account is ONE movement, not two.
 */
export function proposePlanPosts(S, month, now = new Date()) {
  if (!month) return [];
  const byAccount = new Map(listOf(S && S.savingsAccounts).map(a => [a.id, a]));
  const byGoal = new Map(listOf(S && S.savings).map(g => [g.id, g]));
  const at = now instanceof Date ? now.getTime() : now;
  const toPot = feeds(S, at);
  const out = [];
  for (const e of runForecast(S, { now: at, months: 0, only: true, postMonth: month }).log) {
    if (ymOf(e.date) !== month) continue;
    const amount = Math.round(e.amount * 100) / 100;
    if (!(amount > 0)) continue;
    const account = e.accountId ? byAccount.get(e.accountId) : null;
    // A completed pot takes no more contributions; money routed through
    // an account still lands in the account.
    const hit = byGoal.get(e.goalId || (account && toPot[account.id]));
    const goal = hit && !hit.completedAt ? hit : null;
    if (!goal && !account) continue;
    const own = e.source === 'gov' || e.source === 'over' ? `${e.itemId}.${e.accountId}` : e.itemId;
    out.push({
      itemId: `${own}${e.lineId ? `.${e.lineId}` : ''}${e.over ? '.over' : ''}`,
      label: e.over ? `${e.label || 'Untitled'}, over the limit` : e.label || 'Untitled',
      amount, date: e.date, source: e.source,
      goalId: goal ? goal.id : null,
      goalName: goal ? goal.name : null,
      accountId: account ? account.id : null,
      accountName: account ? account.name : null,
    });
  }
  return out;
}

/** Noon on the last day of the month, so a post buckets into the month
 *  it belongs to wherever it is read from. */
function stampFor(month) {
  const [y, m] = String(month).split('-').map(Number);
  return new Date(y, m, 0, 12, 0, 0).toISOString();
}

export const contributionId = (month, itemId) => `plan-${month}-${itemId}`;

/**
 * Post the confirmed rows.
 *
 * `rows` is what the user agreed to, which may be fewer rows and
 * different amounts than were proposed — the proposal is the plan, the
 * post is what happened, and those are allowed to differ.
 *
 * Returns `prev` unchanged if the month has already been decided.
 * `{ accounts: false }`: pots only — a row's `accountId` is ignored and
 * no account balance or savings snapshot is written.
 */
export function applyPlanPosts(prev, month, rows, now = Date.now(), { accounts: useAccounts = true } = {}) {
  if (!month || decided(prev, month)) return prev;

  const ts = stampFor(month);
  const note = `Plan · ${monthLabel(month)}`;
  let next = prev;
  let total = 0;
  const posted = [];

  for (const row of (rows || [])) {
    const amount = Math.round(Number(row.amount) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) continue;

    let touched = false;

    if (row.goalId) {
      const before = next;
      next = addContribution(next, row.goalId, {
        id: contributionId(month, row.itemId),
        amount, note, ts, auto: 'plan',
      });
      touched = next !== before;
    }

    // The account is where the money physically sits; the pot is what
    // it is for. The proposal names both, so both move.
    if (useAccounts && row.accountId) {
      const accounts = next.savingsAccounts || [];
      const idx = accounts.findIndex(a => a.id === row.accountId);
      if (idx >= 0) {
        const nextAccounts = accounts.slice();
        // Interest earned so far is folded in before the deposit, and the
        // clock restarts — so the new money earns from today, not from
        // whenever the balance was last typed (see savings/interest).
        // From here it holds everything planned up to the end of `month`.
        const paid = settleAccount(upTo(accounts[idx], monthEnd(month)), amount, now);
        nextAccounts[idx] = row.source === 'gov' ? paid : bookPayment(paid, amount, row.date || monthEnd(month));
        next = { ...next, savingsAccounts: nextAccounts };
        touched = true;
      }
    }

    if (touched) { total += amount; posted.push(row.itemId); }
  }

  const ledger = ledgerOf(next);
  const closed = {
    ...next,
    planLedger: {
      ...ledger,
      from: ledger.from || month,
      months: { ...(ledger.months || {}), [month]: { ts: Date.now(), total, itemIds: posted } },
    },
  };
  // Without accounts (owner-only — lib/savings/visibleAccounts) no
  // balance moved, so there is no month-end figure to stamp, and
  // `savingsAccounts` / `savingsHistory` are left exactly as they were.
  if (!useAccounts) return closed;
  // The post closes `month`, so the balances after it are that month's
  // end — stamped as its savings snapshot (lib/savings/history).
  return landPots(prev, withSnapshot(closed, now, month), now);
}

/** Decide the month by deciding nothing moved. Recorded, so it is not
 *  asked again — a question you already answered is not a reminder. */
export function skipPlanMonth(prev, month) {
  if (!month || decided(prev, month)) return prev;
  const ledger = ledgerOf(prev);
  return {
    ...prev,
    planLedger: {
      ...ledger,
      from: ledger.from || month,
      months: { ...(ledger.months || {}), [month]: { ts: Date.now(), skipped: true, total: 0, itemIds: [] } },
    },
  };
}

/** Months already decided, most recent first — the "what has this done"
 *  answer for a user who wants to check its work. */
export function postedMonths(S) {
  const months = ledgerOf(S).months || {};
  return Object.keys(months).sort().reverse().map(k => ({ month: k, ...months[k] }));
}
