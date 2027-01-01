/**
 * Completing a pot draws down its own accounts, in its own order — and
 * undo puts every penny back. Run: node src/lib/savings/completePot.test.mjs
 */
import assert from 'node:assert/strict';
import { planPotCompletion, completePot, undoCompletePot, livePots } from './completePot.js';
import { balanceNow } from './interest.js';
import { potsNow } from './pots.js';
import { completeLinked, enterBalance, landPots } from './entries.js';
import { addContribution } from './contribute.js';
import { goalDays } from '../ratings/rules.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const T = new Date(2027, 2, 1).getTime();

const base = () => ({
  savings: [
    { id: 'car', name: 'Car', current: 4990, target: 5000, payFrom: ['easy', 'monzo'], contributions: [{ id: 'c1', amount: 4990 }] },
    { id: 'hol', name: 'Holiday', current: 900, target: 1400 },
  ],
  savingsAccounts: [
    { id: 'isa', name: 'ISA', balance: 20000, apy: 0, drainable: true },       // ticked the old way: no longer read
    { id: 'easy', name: 'Easy', balance: 3000, apy: 0, balanceAt: T },
    { id: 'monzo', name: 'Monzo', balance: 4000, apy: 0, balanceAt: T },
  ],
  other: { keep: 'me' },
});

// ── The plan ──
{
  const p = planPotCompletion(base(), 'car', T);
  eq(p.amount, 5000, 'a full pot costs its target, whatever its accounts hold past it');
  eq(p.draws.map(d => [d.id, d.take]), [['easy', 3000], ['monzo', 2000]], 'its accounts, in its order, first emptied first');
  eq([p.covered, p.short], [5000, 0], 'fully covered');
  ok(!p.draws.some(d => d.id === 'isa'), 'an account not on its list is never drawn on, even with the most money in it');
  eq(planPotCompletion(base(), 'nope', T), null, 'no such pot → null');
}

// ── It cost more than its accounts hold ──
{
  const S = base();
  const p = planPotCompletion(S, 'car', T, { amount: 9000 });
  eq([p.covered, p.short], [7000, 2000], 'the shortfall is reported, not invented');
  const next = completePot(S, 'car', T, { amount: 9000 });
  eq(next.savingsAccounts.map(a => Number(a.balance)), [20000, 0, 0], 'its accounts go to zero, never below');
  eq(next.savings[0].completedAmount, 9000, 'and what it really cost is what is kept');
}

// ── Completing ──
{
  const S = base();
  const next = completePot(S, 'car', T + 1000);
  eq(next.savingsAccounts.map(a => Number(a.balance)), [20000, 0, 2000], 'balances drawn down');
  const car = next.savings.find(g => g.id === 'car');
  ok(car.completedAt === T + 1000 && car.completedAmount === 5000, 'the pot is stamped complete with its amount');
  eq(car.current, 4990, 'what was added by hand is untouched');
  eq(potsNow(next, T).find(g => g.id === 'car').current, 5000, 'and it still reads as a pot that was filled');
  eq(car.contributions.length, 1, 'and its history is intact');
  eq(car.drained, [{ accountId: 'easy', amount: 3000 }, { accountId: 'monzo', amount: 2000 }], 'withdrawals are recorded exactly');
  eq(next.other, { keep: 'me' }, 'nothing else in state changes');
  eq(next.savings[1], S.savings[1], 'other pots are untouched');
  eq(next.savingsAccounts[0], S.savingsAccounts[0], 'the account not on its list is untouched');
  eq(livePots(next.savings).map(g => g.id), ['hol'], 'a completed pot is no longer live');
  eq(completePot(next, 'car', T + 2000), next, 'completing twice is a no-op, not a double withdrawal');
}

// ── Undo is exact ──
{
  const S = base();
  const done = completePot(S, 'car', T + 1000);
  const undone = undoCompletePot(done, 'car', T + 2000);
  eq(undone.savingsAccounts.map(a => Number(a.balance)), [20000, 3000, 4000], 'undo refunds every account it drew from');
  const car = undone.savings.find(g => g.id === 'car');
  ok(!car.completedAt && !car.drained, 'and the pot is live again');
  eq(livePots(undone.savings).length, 2, 'both pots live');
  eq(undoCompletePot(undone, 'car', T), undone, 'undo on a live pot is a no-op');
}

// ── Interest is folded in before the draw ──
{
  const S = base();
  S.savingsAccounts[1] = { id: 'easy', name: 'Easy', balance: 3000, apy: 5, balanceAt: T - 365 * 86400000 };
  const p = planPotCompletion(S, 'car', T);
  eq(p.draws[0].before, 3150, 'a year at 5% is there to be drawn');
  eq(p.draws.map(d => d.take), [3150, 1850], 'so less is needed from the next account');
  const next = completePot(S, 'car', T);
  eq(Number(next.savingsAccounts[1].balance), 0, 'the interest went with it');
  eq(next.savingsAccounts[1].balanceAt, T, 'and the account clock restarted');
  eq(balanceNow(next.savingsAccounts[2], T), 2150, 'the second account holds the rest');
}

// ── Each pot has its own list, and a Lifetime ISA is on none but a first home's ──
{
  const S = base();
  S.savingsAccounts.push({ id: 'lisa', name: 'LISA', kind: 'cash', lisa: true, balance: 9000, apy: 0, balanceAt: T });
  S.savings[0].payFrom = ['lisa', 'monzo', 'easy'];
  const p = planPotCompletion(S, 'car', T);
  eq(p.draws.map(d => [d.id, d.take]), [['monzo', 4000], ['easy', 1000]], 'the LISA is passed over, the rest keep the pot\'s order');
  eq(p.blocked, ['LISA'], 'and the confirm step can say why');
  eq(Number(completePot(S, 'car', T).savingsAccounts[3].balance), 9000, 'it is untouched');
  S.savings[0].firstHome = true;
  eq(planPotCompletion(S, 'car', T).draws.map(d => d.id), ['lisa'], 'marked as a first home, it pays');
  const old = base(); delete old.savings[0].payFrom; old.savingsAccounts[2].goalId = 'car';
  eq(planPotCompletion(old, 'car', T).draws.map(d => [d.id, d.take]), [['monzo', 4000]], 'with no list yet: the accounts marked for it, not every ticked one');
}

// ── An empty pot completes without touching anything ──
{
  const S = base(); S.savings[1].current = 0;
  const next = completePot(S, 'hol', T);
  eq(next.savingsAccounts, S.savingsAccounts.map(a => a), 'no money, no withdrawals');
  ok(next.savings[1].completedAt === T, 'but it is complete');
}

// ── A goal finished by its pot is dated, like one ticked by hand ──
// Without a date it paid its coins and earned the rating nothing.
{
  const day = new Date(T).toISOString().slice(0, 10), old = { id: 'done', completed: true, coins: 5 };
  const S = { ...base(), coins: 1, achievements: [{ id: 'g', name: 'Car', coins: 10, completed: false, createdAt: T - 30 * 86_400_000 }, old] };
  S.savings[0].achievementId = 'g'; S.savingsAccounts[1].balance = 500;      // 4,500 of 5,000
  const earns = s => goalDays(s, { first: day, last: day });

  const byAccount = (() => { const next = enterBalance(S, 'easy', 1000, T); return landPots(S, next, T); })();
  eq([byAccount.achievements[0].completed, byAccount.achievements[0].completedAt, byAccount.coins], [true, T, 11], 'filled by what its accounts hold');
  eq(earns(byAccount), [day], 'and the rating has a day for it');

  const plain = { ...S, savings: S.savings.map(g => ({ ...g, payFrom: undefined })), savingsAccounts: [] };
  const t0 = Date.now(), byHand = addContribution(plain, 'car', { id: 'c2', amount: 10 }).achievements[0];
  ok(byHand.completed && byHand.completedAt >= t0 && byHand.completedAt <= Date.now(), 'filled by hand');

  eq(byAccount.achievements[1], old, 'a goal finished before this keeps exactly what it had: no date is made up for it');
  ok(completeLinked({ achievements: [old], coins: 0 }, 'done', T).achievements[0] === old, 'even when its own pot fills again');
}

console.log(`complete pot: ${n} assertions passed`);
