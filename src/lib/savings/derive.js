/**
 * The savings maths, with no React in it.
 *
 * Everything the pots, the projection chart and the accounts panel show
 * is derived here, so the two surfaces that render it — the desktop
 * board and the mobile sub-tabs — cannot disagree about a number, and
 * so the arithmetic can be checked without a browser.
 *
 * The state shapes are the ones already in `S`; nothing here invents a
 * new key:
 *   S.savings         [{id,name,icon,image,target,current,targetDate,
 *                       achievementId,contributions:[{id,amount,note,ts}],createdAt}]
 *   S.projection      {items,groups,horizon,startBalance,payments}
 *   S.projection.items[{id,kind,label,amount,freq,goalId,accountId,
 *                       groupId,from,until,payDay,split,start,end}]
 *   S.savingsAccounts [{id,name,balance,apy,balanceAt,…}]
 *     `balance` is as of `balanceAt`; today's figure is interest.js.
 *
 * Since 27 Dec 2026 the pots, their dates and the savings line come from
 * one run of forecast.js; this file dresses it for the screen and keeps
 * the month's flow sums. Rows: rows.js. Accounts: accounts.js. Who pays
 * for which pot: pots.js.
 */
import { balanceNow } from './interest.js';
import { isInvested } from './accounts.js';
import { linesOf, isRouted, toMonthly } from './rows.js';
import { payersOf, listOf, feeds } from './pots.js';
import { forecastOf } from './forecast.js';
import { addYm, monthsApart } from './dates.js';

export { toMonthly, isRouted };

export const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Is a row live in month `m` from now? Rows can carry a from/until
 * window ("Nursery fees until Sep 2027"), and a projection that ignored
 * it would quietly promise money that stops arriving.
 */
export function activeAt(item, m, now = new Date()) {
  if (!item.from && !item.until) return true;
  const at = new Date(now.getFullYear(), now.getMonth() + m, 1);
  if (item.from) {
    const [y, mo] = item.from.split('-').map(Number);
    if (y && mo && at < new Date(y, mo - 1, 1)) return false;
  }
  if (item.until) {
    const [y, mo] = item.until.split('-').map(Number);
    if (y && mo && at > new Date(y, mo - 1, 1)) return false;
  }
  return true;
}

/**
 * A row's signed effect on CASH in month m.
 *
 * Income that is routed into a pot or an account is deliberately worth
 * zero here: it never lands in the current account, it lands in the
 * thing it is routed to. Counting it in both places was the obvious
 * bug to write and would have inflated every projection.
 */
export function signedMonthly(item, m, now) {
  if (!activeAt(item, m, now)) return 0;
  if (item.kind === 'income' && isRouted(item)) return 0;
  return (item.kind === 'income' ? 1 : -1) * toMonthly(item.amount, item.freq);
}

const asGoal = g => (g && typeof g === 'object' ? g : g ? { id: g } : null);

/** The accounts a pot keeps its money in, in the order they pay for it. */
export const accountsForPot = (accounts, goal) => (goal ? payersOf(asGoal(goal), accounts) : []);

/**
 * Monthly total routed into one pot: rows pointed straight at it, and
 * rows or split lines pointed at an account that pays for it. A row that
 * names both the pot and one of its accounts is one line, counted once.
 * Nominal: a cap that is reached part way through the year is the
 * forecast's business, not this month's.
 */
export function routedFor(items, goal, accounts = [], m = 0, now) {
  const g = asGoal(goal);
  if (!g) return 0;
  const own = new Set(accountsForPot(accounts, g).map(a => a.id));
  return listOf(items).filter(it => activeAt(it, m, now)).flatMap(linesOf)
    .filter(l => l.goalId === g.id || (l.accountId && own.has(l.accountId)))
    .reduce((s, l) => s + l.amount, 0);
}

/** Monthly total routed into one account. */
export function routedToAccount(items, accountId, m = 0, now) {
  if (!accountId) return 0;
  return listOf(items).filter(it => activeAt(it, m, now)).flatMap(linesOf)
    .filter(l => l.accountId === accountId).reduce((s, l) => s + l.amount, 0);
}

/** Whole months (fractional by day) between two dates. */
export function monthsBetween(a, b) {
  return (b.getFullYear() - a.getFullYear()) * 12
       + (b.getMonth() - a.getMonth())
       + (b.getDate() - a.getDate()) / 30;
}

function asDate(iso) {
  if (!iso) return null;
  const d = new Date(iso.length <= 10 ? iso + 'T00:00:00' : iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Everything one pot knows about itself, for the screen.
 *
 * On pace means the forecast has it landing on or before its date. The
 * `pace` line is what it needs to hold TODAY for the money already
 * planned to get it there on the day, so the line and the word cannot
 * disagree. A pot with no date has neither: it is open, never late.
 */
export function derivePot(goal, S, f = forecastOf(S), now = new Date(), routedIn = null) {
  const p = f.pots[goal.id] || { value: Number(goal.current) || 0, target: Number(goal.target) || 0, payers: [], blocked: [] };
  const target = Number(goal.target) || 0;
  const targetDate = asDate(goal.targetDate);
  const current = p.value;
  const done = !!p.done;
  const accounts = listOf(S && S.savingsAccounts);
  const monthsLeft = targetDate ? Math.max(0, monthsBetween(now, targetDate)) : null;
  return {
    pct: target > 0 ? clamp01(current / target) : 0,
    done, target, current, left: Math.max(0, target - current),
    pace: !done && targetDate && target > 0 && p.neededNow != null ? clamp01(p.neededNow / target) : null,
    monthsLeft, targetDate,
    routed: routedIn != null ? routedIn : routedFor(S && S.projection && S.projection.items, goal, accounts, 0, now),
    lands: done ? null : p.landMonth || null,
    monthsAway: done ? null : p.monthsAway ?? null,
    shortBy: p.shortBy || 0,
    extra: p.shortBy > 0 && monthsLeft != null ? p.shortBy / Math.max(1, monthsLeft) : 0,
    state: done ? 'funded' : !targetDate ? 'open' : p.onTime ? 'ontrack' : 'behind',
    accounts: p.payers.map(id => accounts.find(a => a.id === id)).filter(Boolean),
    blocked: (p.blocked || []).map(id => accounts.find(a => a.id === id)).filter(Boolean),
  };
}

/**
 * The last 12 calendar months of contributions to a pot, oldest first.
 * Buckets by the contribution's own timestamp rather than assuming a
 * regular standing order, so a lumpy year looks lumpy.
 */
export function last12Months(goal, now = new Date()) {
  const out = new Array(12).fill(0);
  const base = now.getFullYear() * 12 + now.getMonth();
  for (const c of (goal.contributions || [])) {
    const d = asDate(c.ts);
    if (!d) continue;
    const idx = 11 - (base - (d.getFullYear() * 12 + d.getMonth()));
    if (idx >= 0 && idx < 12) out[idx] += Number(c.amount) || 0;
  }
  return out;
}

/**
 * Projected CASH at month m: what is left over, accumulated.
 *
 * `bills` drains every month of the horizon. It has no start or end date
 * — a subscription row records an amount and a cadence, not a term — so
 * it is the same flat monthly figure the bar uses. Without it the chart
 * would climb by a "left over" the header no longer agrees with.
 */
export function cashSeries(startBalance, items, horizon, now = new Date(), bills = 0) {
  let bal = parseFloat(startBalance) || 0;
  const drain = Math.max(0, Number(bills) || 0);
  const out = [bal];
  for (let m = 1; m <= horizon; m++) {
    bal += (items || []).reduce((s, it) => s + signedMonthly(it, m, now), 0) - drain;
    out.push(bal);
  }
  return out;
}

/**
 * Projected SAVINGS at month m, after anything spent that month: point 0
 * is today, point m the end of the month m from now.
 */
export const savingsSeries = (f, horizon) =>
  [Object.values(f.start).reduce((s, v) => s + v, 0), ...f.months.slice(1, horizon + 1).map(m => m.totalAfter)];

/** The headline numbers above the pots. */
export function potTotals(S, f = forecastOf(S), now = new Date()) {
  // A completed pot has been spent; its money is not "in pots" any more.
  const list = listOf(S && S.savings).filter(g => !g.completedAt);
  const items = listOf(S && S.projection && S.projection.items).filter(it => activeAt(it, 0, now)).flatMap(linesOf);
  // Money into an account two pots share counts towards one of them.
  const to = feeds(S, now instanceof Date ? now.getTime() : now);
  const into = {};
  for (const l of items) { const id = (l.accountId && to[l.accountId]) || l.goalId; if (id) into[id] = (into[id] || 0) + l.amount; }
  const derived = list.map(goal => ({ goal, d: derivePot(goal, S, f, now, into[goal.id] || 0) }));
  const open = derived.filter(x => !x.d.done);
  const saved = derived.reduce((s, x) => s + x.d.current, 0);
  const target = derived.reduce((s, x) => s + x.d.target, 0);
  const next = open.filter(x => x.d.lands).sort((a, b) => a.d.monthsAway - b.d.monthsAway)[0] || null;
  return {
    derived, saved, target,
    routed: derived.reduce((s, x) => s + x.d.routed, 0),
    behind: open.filter(x => x.d.state === 'behind').length,
    undated: open.filter(x => x.d.state === 'open').length,
    dated: open.filter(x => x.d.targetDate).length,
    doneCount: derived.length - open.length,
    pct: target > 0 ? clamp01(saved / target) : 0,
    count: list.length,
    next: next ? { goal: next.goal, month: next.d.lands, months: next.d.monthsAway } : null,
  };
}

/**
 * Money in pots that have no account. It is where the cash line starts
 * when nobody has said: the other pots are on the savings line already,
 * and starting both lines from them counted that money twice.
 */
export const loosePots = t => t.derived.filter(x => !x.d.accounts.length).reduce((s, x) => s + x.d.current, 0);

/** The Off pace figure. "None" only when every pot has a date to be on pace for. */
export function paceWords({ behind, undated, dated }) {
  const no = `${undated} ${undated === 1 ? 'pot has' : 'pots have'} no date`;
  if (behind) return { value: `${behind} ${behind === 1 ? 'pot' : 'pots'}`, note: `${behind === 1 ? 'lands after its' : 'land after their'} date${undated ? ` · ${no}` : ''}`, tone: 'bad' };
  if (undated) return { value: `${undated} undated`, note: `${no}${dated ? ` · ${dated === 1 ? 'the other lands' : `the other ${dated} land`} on time` : ''}`, tone: '' };
  return { value: 'none', note: dated ? 'every pot lands on time' : 'nothing left to save for', tone: 'good' };
}

/**
 * Income, spend and net per month, for the flow header and segments.
 *
 * `bills` is the monthly total of the Subscriptions & Bills list, which
 * lives in its own store (`S.subscriptions`) and is not a flow row. It
 * belongs in `spend` all the same: it is money leaving every month, and
 * leaving it out made "left over" the amount you have left BEFORE your
 * bills — a number that is always wrong and always flattering.
 */
export function flowTotals(items, goals = [], accounts = [], now = new Date(), bills = 0) {
  const list = items || [];
  // Every account that belongs to some pot — money into one of those is
  // money into a pot, even though the row never names the pot.
  const potAccounts = new Set([
    ...listOf(goals).flatMap(g => payersOf(g, accounts)),
    ...listOf(accounts).filter(a => a.goalId && !listOf(goals).some(g => g.id === a.goalId)),
  ].map(a => a.id));
  const billsMonthly = Math.max(0, Number(bills) || 0);
  const income = list.filter(i => i.kind === 'income' && activeAt(i, 0, now))
    .reduce((s, i) => s + toMonthly(i.amount, i.freq), 0);
  const spend = list.filter(i => i.kind === 'expense' && activeAt(i, 0, now))
    .reduce((s, i) => s + toMonthly(i.amount, i.freq), 0) + billsMonthly;
  const routed = list
    .filter(i => activeAt(i, 0, now)).flatMap(linesOf)
    .filter(l => l.goalId || potAccounts.has(l.accountId))
    .reduce((s, l) => s + l.amount, 0);
  return {
    income, spend, bills: billsMonthly, net: income - spend, routed,
    rate: income > 0 ? routed / income : 0,
  };
}

/**
 * The bands of the "where the month goes" bar.
 *
 * A FOLDER is one band, labelled with the folder's name and sized by
 * everything inside it — the point of putting eight subscriptions in a
 * folder called Subscriptions is to see one band called Subscriptions,
 * not eight slivers. A row outside every folder is its own band.
 *
 * Bands come out in the order the rows are shown: loose rows first, then
 * folders, so the bar reads left to right in the same order as the list
 * under it.
 *
 * BILLS is the exception to that, and comes last. The Subscriptions &
 * Bills list is a store of its own rather than flow rows — there is no
 * row under the bar to line up with — and it is the one band the user
 * cannot drag, colour or reorder, so putting it at the end keeps the
 * editable part of the bar reading in the order of the editable list.
 * Pass `{ amount, count }`; anything at zero draws nothing.
 *
 * `share` is of income, which is what makes the leftover the honest
 * remainder rather than a percentage of spending.
 */
/** The bills band's id and colour, named so the UI can recognise it
 *  without matching on a label the copy might change. */
export const BILLS_SECTION_ID = '__bills';
export const BILLS_COLOUR = '#8a8f98';

export function flowSections(items, groups, now = new Date(), bills = null) {
  const list = (items || []).filter(i => i.kind === 'expense' && activeAt(i, 0, now));
  const income = (items || [])
    .filter(i => i.kind === 'income' && activeAt(i, 0, now))
    .reduce((s, i) => s + toMonthly(i.amount, i.freq), 0);
  const denom = Math.max(1, income);

  const out = [];
  for (const it of list) {
    if (it.groupId) continue;
    const amount = toMonthly(it.amount, it.freq);
    out.push({
      id: it.id,
      kind: 'row',
      label: it.label || 'Untitled',
      amount,
      share: amount / denom,
      colour: it.color || null,
      routed: isRouted(it),
      count: 1,
    });
  }
  for (const g of (groups || [])) {
    const kids = list.filter(i => i.groupId === g.id);
    const amount = kids.reduce((s, i) => s + toMonthly(i.amount, i.freq), 0);
    // A folder with nothing in it is not a band — it would draw a zero
    // width sliver and a legend entry for no money.
    if (!kids.length) continue;
    out.push({
      id: g.id,
      kind: 'group',
      label: g.name || 'Folder',
      amount,
      share: amount / denom,
      colour: g.color || null,
      routed: kids.every(isRouted),
      count: kids.length,
    });
  }

  const billsAmount = Math.max(0, Number(bills && bills.amount) || 0);
  if (billsAmount > 0) {
    out.push({
      id: BILLS_SECTION_ID,
      kind: 'bills',
      label: 'Bills',
      amount: billsAmount,
      share: billsAmount / denom,
      // A fixed colour rather than one derived from position: this band
      // means the same thing on everybody's bar, and it would otherwise
      // change hue every time a flow row was added above it.
      colour: BILLS_COLOUR,
      routed: false,
      count: Math.max(0, Number(bills && bills.count) || 0),
    });
  }
  return out;
}

/** Blended rate across the CASH accounts, weighted by balance: a rate assumed for shares is not one anybody is paying. */
export function blendedApy(accounts, now = Date.now()) {
  const list = listOf(accounts).filter(a => !isInvested(a));
  const total = list.reduce((s, a) => s + balanceNow(a, now), 0);
  if (total <= 0) return 0;
  return list.reduce((s, a) => s + balanceNow(a, now) * (parseFloat(a.apy) || 0), 0) / total;
}

// ── Formatting ───────────────────────────────────────────────────────

export function money(n, opts = {}) {
  const v = Number(n) || 0;
  const sign = v < 0 ? '−' : '';
  const abs = Math.abs(v);
  const dp = opts.pence && abs < 1000 ? 2 : 0;
  return sign + '£' + abs.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });
}

/** Short form for axis labels, where £26,400 is three characters too many. */
export function moneyK(n) {
  const v = Number(n) || 0;
  const abs = Math.abs(v);
  const sign = v < 0 ? '−' : '';
  if (abs >= 10000) return sign + '£' + Math.round(abs / 1000) + 'k';
  if (abs >= 1000) return sign + '£' + (Math.round(abs / 100) / 10) + 'k';
  return money(v);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "now", "Mar", "Jan ’28" — the year only where it changes. */
export function monthLabel(m, now = new Date()) {
  if (m === 0) return 'now';
  const t = now.getMonth() + m;
  const y = now.getFullYear() + Math.floor(t / 12);
  const mo = ((t % 12) + 12) % 12;
  return MONTHS[mo] + (mo === 0 ? ' ’' + String(y).slice(2) : '');
}

/** '2027-09' → 'Sep 2027' */
export const ymLabel = ym => { const [y, m] = String(ym || '').split('-').map(Number); return y && m ? `${MONTHS[m - 1]} ${y}` : ''; };
/** The month `m` points from now on the chart. */
export const chartIndex = (f, ym) => (ym ? monthsApart(f.today.slice(0, 7), ym) : null);
export const chartMonth = (f, m) => addYm(f.today.slice(0, 7), m);

/** A pot's colour: its own if set, else a stable one from its position. */
export const POT_PALETTE = ['#2fbf83', '#5b8cff', '#d0498f', '#12a5a5', '#d99114', '#7a4fd0', '#e05252', '#4dc485'];
export function potColor(goal, index) {
  return goal?.color || POT_PALETTE[((index % POT_PALETTE.length) + POT_PALETTE.length) % POT_PALETTE.length];
}

/**
 * The colours offered for a flow section. Deliberately the same set the
 * pots use, so a section feeding a pot can be given that pot's colour and
 * the bar and the vessels agree without anyone matching hex by eye.
 */
export const SECTION_PALETTE = POT_PALETTE;

/** A section's drawn colour: chosen, else a stable one from its position. */
export function sectionColor(section, index) {
  if (section?.colour) return section.colour;
  return SECTION_PALETTE[((index % SECTION_PALETTE.length) + SECTION_PALETTE.length) % SECTION_PALETTE.length];
}
