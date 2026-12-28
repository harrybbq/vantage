/**
 * The savings forecast: one run, a month at a time, behind every date and
 * total Savings shows (27 Dec 2026).
 *
 * It replaced "what's left ÷ this month's payments", which knew nothing of
 * a rule that starts in April, a cap, a bonus or a Lifetime ISA, and a
 * five-year total that never spent a pot.
 *
 * ── What it does ─────────────────────────────────────────────────────
 * Starts from today's balances. Pays in every rule and dated payment on
 * its day (schedule.js), honouring caps by tax year and sending the rest
 * to the overflow. A Lifetime ISA takes £4,000 a tax year and no more, and
 * earns the government's 25% the month after each payment. Balances grow
 * daily at their own rate. A pot lands the first day the money it can call
 * on covers it (pots.js shares accounts out), and is spent at the end of
 * the month it is due, or lands in, whichever is later. So a month's `end`
 * is before anything is spent and `after` is what is left.
 *
 * ── What is already in a balance ─────────────────────────────────────
 * A balance holds every planned payment up to `countedTo` (or the day it
 * was last entered). Payments after that and before today are still to be
 * posted: last month's, if it has not been answered (planPost.js), and
 * this month's. They count as arriving now. Older ones are let go.
 *
 * Nothing here writes. Pure.
 */
import { balanceNow } from './interest.js';
import { isLisa, isInvested, LISA_LIMIT, LISA_BONUS, NEAR_YEARS } from './accounts.js';
import { listOf, potList, shareOut } from './pots.js';
import { plannedIn } from './schedule.js';
import { isIso, isoDay, ymOf, addYm, monthEnd, monthsApart, addMonthsIso, daysBetween, taxYearOf } from './dates.js';

const EPS = 0.005;
const MAX_MONTHS = 480;                         // forty years; past that a pot is "not at this rate"
const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const sum = o => Object.values(o).reduce((s, v) => s + v, 0);

/** The last day whose planned payments are in this balance; null when nothing says. */
export const countedTo = a => (isIso(a && a.countedTo) ? a.countedTo : Number(a && a.balanceAt) > 0 ? isoDay(Number(a.balanceAt)) : null);

/**
 * `postMonth`: also bring in that past month's payments, for the monthly
 * post (planPost.js), wherever the balance does not already hold them.
 * `only`: stop at `months`, without looking for where every pot lands.
 *
 * → { today, start, months: [{ key, date, end, after, total, totalAfter,
 *     paidIn, interest, growth, gov, payouts }], pots: { [id]: … },
 *     log: [{ date, accountId, goalId, amount, source, itemId, lineId, label, over, from }],
 *     unplaced: [{ accountId, year, amount }] }
 */
export function runForecast(S, { now = Date.now(), months = 60, postMonth = null, only = false } = {}) {
  const today = isoDay(now), cur = ymOf(today);
  const accounts = listOf(S && S.savingsAccounts).filter(a => a.id);
  const acc = Object.fromEntries(accounts.map(a => [a.id, a]));
  const pots = potList(S).map(p => ({ ...p, landDate: null, paidMonth: null, atDue: null }));
  const potBy = Object.fromEntries(pots.map(p => [p.id, p]));
  const ledger = (S && S.planLedger) || {};

  const bal = {}, paid = {};
  for (const a of accounts) {
    bal[a.id] = balanceNow(a, now);
    paid[a.id] = Object.fromEntries(Object.entries(a.paidIn || {}).map(([y, v]) => [y, num(v)]));
  }
  const start = { ...bal };
  const log = [], unplaced = {};

  // ── Which payments are still to come ──
  const openMonth = ym => ym === cur || ym === postMonth
    || (ym === addYm(cur, -1) && !!ledger.from && ym >= ledger.from && !(ledger.months || {})[ym]);
  const pending = (date, id) => {
    const a = id ? acc[id] : null, upTo = a ? countedTo(a) : null;
    if (upTo && date <= upTo) return false;
    if (date > today) return true;
    if (a && !upTo) return ymOf(date) === postMonth;          // an old balance that never said when it was entered
    return openMonth(ymOf(date));
  };

  // ── Money going in ──
  const queue = [];                                            // government bonus and overflow on its way
  for (const a of accounts) {
    for (const [date, v] of Object.entries(a.bonusDue || {})) if (isIso(date) && num(v) > 0 && isLisa(a)) queue.push({ date, accountId: a.id, amount: num(v), source: 'gov', itemId: 'gov', label: 'Government bonus' });
    for (const [date, v] of Object.entries(a.overDue || {})) if (isIso(date) && num(v) > 0) queue.push({ date, accountId: a.id, amount: num(v), source: 'over', itemId: 'over', label: 'Overflow' });
  }
  let rec = null;                                              // the month being filled
  const note = (e, amount) => { log.push({ date: e.date, accountId: e.accountId || null, goalId: e.goalId || null, amount, source: e.source, itemId: e.itemId, lineId: e.lineId || '', label: e.label, over: !!e.over, from: e.from || null }); };

  function payIn(e) {
    const a = acc[e.accountId];
    if (!a || !(e.amount > 0)) return;
    if (e.source === 'gov') {
      if (!pending(e.date, a.id)) return;
      bal[a.id] += e.amount; if (rec) rec.gov += e.amount; note(e, e.amount); return;
    }
    if (!pending(e.date, a.id)) return;                        // its overflow, if any, was left in `overDue`
    const year = taxYearOf(e.date), before = paid[a.id][year] || 0;
    const room = Math.max(0, Math.min(e.cap ?? Infinity, isLisa(a) ? LISA_LIMIT : Infinity) - before);
    const take = Math.min(e.amount, room);
    if (take > 0) {
      bal[a.id] += take; paid[a.id][year] = before + take; note(e, take);
      if (isLisa(a)) queue.push({ date: addMonthsIso(e.date, 1), accountId: a.id, amount: Math.round(take * LISA_BONUS * 100) / 100, source: 'gov', itemId: 'gov', label: 'Government bonus' });
    }
    const rest = e.amount - take;
    if (rest <= EPS) return;
    if (e.overflowId && e.overflowId !== a.id && acc[e.overflowId] && !e.over) payIn({ ...e, accountId: e.overflowId, amount: rest, cap: null, overflowId: null, over: true, from: a.id });
    else { const k = `${a.id}|${year}`; unplaced[k] = (unplaced[k] || 0) + rest; }
  }
  function arrive(e) {
    if (e.source === 'gov' || e.source === 'over') { payIn(e); return; }
    for (const l of e.lines) {
      const one = { date: e.date, source: e.source, itemId: e.itemId, label: e.label, lineId: l.id, amount: l.amount, cap: l.cap, overflowId: l.overflowId };
      if (l.accountId && acc[l.accountId]) { payIn({ ...one, accountId: l.accountId, goalId: l.goalId }); continue; }
      const p = l.goalId ? potBy[l.goalId] : null;
      if (!p) { if (l.accountId && l.overflowId) payIn({ ...one, accountId: l.overflowId, cap: null, overflowId: null }); continue; }
      // A row that names only the pot pays into the first account that pays for it.
      const into = p.payers.find(id => !isLisa(acc[id])) || p.payers[0];
      if (into) payIn({ ...one, accountId: into, goalId: p.id });
      else if (!p.paidMonth && pending(e.date, null) && one.amount > 0) { p.own += one.amount; note({ ...one, goalId: p.id }, one.amount); }
    }
  }

  // ── Growth ──
  let at = today;
  const rateOf = (a, on) => {
    const near = a.nearRate != null && a.nearRate !== '' ? num(a.nearRate) : null;
    if (near == null) return num(a.apy);
    const limit = addMonthsIso(on, NEAR_YEARS * 12);
    return pots.some(p => !p.paidMonth && p.due && p.due <= limit && p.payers.includes(a.id)) ? near : num(a.apy);
  };
  function growTo(date) {
    const days = daysBetween(at, date);
    if (days <= 0) return;
    for (const a of accounts) {
      const r = rateOf(a, at) / 100;
      if (!r || r <= -1 || bal[a.id] <= 0) continue;
      const up = bal[a.id] * (Math.pow(1 + r, days / 365) - 1);
      bal[a.id] += up;
      if (rec) rec[isInvested(a) ? 'growth' : 'interest'] += up;
    }
    at = date;
  }

  // ── Pots ──
  const live = () => pots.filter(p => !p.paidMonth);
  const share = () => shareOut(live(), bal);
  function look(date) {
    const s = share();
    for (const p of live()) {
      if (!p.landDate && p.target > 0 && s[p.id].avail >= p.target - EPS) p.landDate = date;
      if (p.due === date) p.atDue = s[p.id].avail;
    }
  }
  const first = shareOut(pots, bal);
  for (const p of pots) { p.value = first[p.id].value; p.avail = first[p.id].avail; p.startOwn = p.own; if (p.due && p.due <= today) p.atDue = first[p.id].avail; }
  look(today);

  const out = [];
  const queued = ym => queue.filter(q => !q.done && ymOf(q.date) === ym);
  const inOrder = list => list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  for (let i = 0; i <= MAX_MONTHS; i++) {
    if (i > months && (only || live().every(p => p.landDate || !(p.target > 0)))) break;
    const ym = addYm(cur, i), last = monthEnd(ym);
    rec = { key: ym, date: last, interest: 0, growth: 0, gov: 0 };
    let events = plannedIn(S, ym);
    if (i === 0) {
      const back = [postMonth && postMonth < addYm(cur, -1) ? postMonth : null, addYm(cur, -1)].filter(Boolean);
      const past = back.flatMap(m => plannedIn(S, m));
      const overdue = inOrder([...past, ...queue.filter(q => q.date <= today), ...events.filter(e => e.date <= today)]);
      queue.forEach(q => { if (q.date <= today) q.done = true; });
      overdue.forEach(arrive);
      // A bonus earned by a payment only just counted may itself be overdue.
      queue.filter(q => !q.done && q.date <= today).forEach(q => { q.done = true; arrive(q); });
      events = events.filter(e => e.date > today);
      if (overdue.length) look(today);
    }
    for (const p of live()) if (p.due && p.due > today && ymOf(p.due) === ym) events.push({ date: p.due, source: 'due' });
    const coming = queued(ym); coming.forEach(q => { q.done = true; });
    events = inOrder([...events.filter(e => e.source !== 'due'), ...coming, ...events.filter(e => e.source === 'due')]);
    for (const e of events) { growTo(e.date); if (e.source !== 'due') arrive(e); look(e.date); }
    growTo(last); look(last);

    const year = taxYearOf(last);
    rec.end = { ...bal }; rec.total = sum(bal) ;
    rec.paidIn = Object.fromEntries(accounts.map(a => [a.id, paid[a.id][year] || 0]));
    rec.payouts = [];
    const s = share();
    for (const p of live()) {
      if (!p.landDate || (p.due && p.due > last)) continue;
      const draws = s[p.id].takes.map(x => ({ id: x.id, amount: Math.round(x.amount * 100) / 100 }));
      draws.forEach(d => { bal[d.id] = Math.max(0, bal[d.id] - d.amount); });
      if (!p.payers.length) p.own = 0;
      p.paidMonth = ym;
      rec.payouts.push({ goalId: p.id, name: p.goal.name || 'Pot', amount: p.target, draws });
    }
    rec.after = { ...bal }; rec.totalAfter = sum(bal);
    if (i <= months) out.push(rec);
  }

  return {
    today, start, months: out, log,
    unplaced: Object.entries(unplaced).map(([k, amount]) => { const [accountId, year] = k.split('|'); return { accountId, year, amount: Math.round(amount * 100) / 100 }; }),
    pots: Object.fromEntries(pots.map(p => {
      const done = p.target > 0 && p.value >= p.target - EPS;
      const atDue = p.atDue;
      return [p.id, {
        id: p.id, value: p.value, target: p.target, done, due: p.due, payers: p.payers, blocked: p.blocked,
        landDate: p.landDate, landMonth: p.landDate ? ymOf(p.landDate) : null, paidMonth: p.paidMonth,
        monthsAway: p.landDate ? monthsApart(cur, ymOf(p.landDate)) : null,
        onTime: !p.due ? null : done || !!(p.landDate && p.landDate <= p.due),
        shortBy: !p.due || atDue == null ? 0 : Math.max(0, p.target - atDue),
        // What it needs to hold TODAY for the money already planned to carry it there on the day.
        neededNow: !p.due || atDue == null ? null : Math.max(0, p.target - (atDue - p.avail)),
      }];
    })),
  };
}

/** The forecast for this state today, ten years of months, worked out once until something it reads changes. */
let last = null;
export function forecastOf(S, now = Date.now()) {
  const s = S || {};
  const key = [s.savings, s.savingsAccounts, s.projection, s.pay, s.planLedger, isoDay(now)];
  if (last && last.key.every((k, i) => k === key[i])) return last.f;
  last = { key, f: runForecast(s, { now, months: 120 }) };
  return last.f;
}
