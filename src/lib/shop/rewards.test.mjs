// node src/lib/shop/rewards.test.mjs
import assert from 'node:assert/strict';
import { rewardGroups, rewardChips, coinCostOf, nextReward, SEARCH_FROM } from './rewards.js';

let n = 0;
const t = (name, fn) => { fn(); n += 1; console.log('ok -', name); };

const CATS = [{ id: 'c1', name: 'Treats' }, { id: 'c2', name: 'Kit' }, { id: 'c3', name: 'Empty' }];
const ITEMS = [
  { id: 'i1', name: 'Cinema night', coinCost: 400, priority: 'med', categoryId: 'c1', addedAt: 1 },
  { id: 'i2', name: 'Running shoes', coinCost: 1200, priority: 'high', categoryId: 'c2', addedAt: 2 },
  { id: 'i3', name: 'Standing desk', coinCost: 4000, priority: 'low', categoryId: 'c2', addedAt: 3 },
  { id: 'i4', name: 'Weekend away', coinCost: 6500, priority: 'med', categoryId: null, addedAt: 4 },
  { id: 'i5', name: 'Book', coinCost: 0, priority: 'low', categoryId: 'c1', addedAt: 5 },
  { id: 'i6', name: 'Headphones', coinCost: 300, priority: 'high', categoryId: 'gone', addedAt: 6 },
  { id: 'b1', name: 'Old treat', coinCost: 200, bought: true, boughtAt: 100 },
  { id: 'b2', name: 'Newer treat', coinCost: 200, bought: true, boughtAt: 200 },
];
const ids = rows => rows.map(r => (r.item || r).id);

t('splits what you can get now from what you are saving for', () => {
  const g = rewardGroups(ITEMS, 1500, { categories: CATS });
  assert.deepEqual(ids(g.now), ['i2', 'i6', 'i1', 'i5']);   // priority, then list order
  assert.deepEqual(ids(g.saving), ['i4', 'i3']);              // med before low
  assert.equal(g.wanted, 6);
});

t('saving for says how far off, nearest first inside a priority', () => {
  const items = [
    { id: 'a', coinCost: 9000, priority: 'med' },
    { id: 'b', coinCost: 2000, priority: 'med' },
  ];
  const g = rewardGroups(items, 1000);
  assert.deepEqual(ids(g.saving), ['b', 'a']);
  assert.equal(g.saving[0].toGo, 1000);
  assert.equal(g.saving[0].share, 0.5);
});

t('the Hub names the wanted reward the coins reach next, never a bought one', () => {
  assert.deepEqual([nextReward(ITEMS, 350)].map(r => [r.item.id, r.cost, r.share]), [['i1', 400, 350 / 400]]);
  assert.equal(nextReward(ITEMS, 100).item.id, 'i6', 'the bought ones cost less and are skipped');
  assert.deepEqual([nextReward(ITEMS, 99999)].map(r => [r.item.id, r.share]), [['i4', 1]], 'all covered: the dearest');
  assert.equal(nextReward([{ id: 'x', name: 'Free thing' }], 50), null);
  assert.equal(nextReward(null, 50), null);
});

t('an item that costs nothing can always be had; costs are whole numbers', () => {
  assert.equal(coinCostOf({ coinCost: '250' }), 250);
  assert.equal(coinCostOf({ coinCost: -5 }), 0);
  assert.equal(coinCostOf({}), 0);
  const g = rewardGroups([{ id: 'x', coinCost: 0 }], 0);
  assert.deepEqual(ids(g.now), ['x']);
});

t('with coins switched off everything wanted is now', () => {
  const g = rewardGroups(ITEMS, 0, { requireCoins: false });
  assert.equal(g.saving.length, 0);
  assert.equal(g.now.length, 6);
});

t('bought folds away, newest first, and never counts as wanted', () => {
  const g = rewardGroups(ITEMS, 99999);
  assert.deepEqual(ids(g.bought), ['b2', 'b1']);
  assert.ok(!ids(g.now).includes('b1'));
});

t('a category narrows both groups; "none" is the wanted things in no category', () => {
  const kit = rewardGroups(ITEMS, 1500, { category: 'c2', categories: CATS });
  assert.deepEqual(ids(kit.now), ['i2']);
  assert.deepEqual(ids(kit.saving), ['i3']);
  const loose = rewardGroups(ITEMS, 1500, { category: 'none', categories: CATS });
  assert.deepEqual([...ids(loose.now), ...ids(loose.saving)].sort(), ['i4', 'i6']); // i6's category is gone
  assert.equal(loose.wanted, 6);
});

t('chips: categories with something wanted, then Other; none when fewer than two', () => {
  const chips = rewardChips(ITEMS, CATS);
  assert.deepEqual(chips.map(c => c.id), ['c1', 'c2', 'none']);
  assert.equal(chips.find(c => c.id === 'c1').count, 2);
  assert.deepEqual(rewardChips(ITEMS.filter(i => i.categoryId === 'c1'), CATS), []);
  assert.deepEqual(rewardChips([], CATS), []);
});

t('search and the other sorts', () => {
  assert.deepEqual(ids(rewardGroups(ITEMS, 1500, { query: 'shoe' }).now), ['i2']);
  assert.deepEqual(ids(rewardGroups(ITEMS, 1500, { sort: 'coins' }).now), ['i5', 'i6', 'i1', 'i2']);
  assert.deepEqual(ids(rewardGroups(ITEMS, 1500, { sort: 'added' }).now), ['i6', 'i5', 'i2', 'i1']);
  assert.ok(SEARCH_FROM > 5);
});

t('survives junk', () => {
  const g = rewardGroups([null, { id: 'z' }], 'lots');
  assert.deepEqual(ids(g.now), ['z']);
  assert.deepEqual(rewardGroups(undefined, undefined), { now: [], saving: [], bought: [], wanted: 0 });
});

console.log(`\n${n} rewards tests passed`);
