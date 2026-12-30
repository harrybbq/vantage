/**
 * Rewards, arranged (mockup "The Hub and the Old Seams", Rewards A,
 * owner's pick 2026-12-09).
 *
 * The page answers one question: what can my coins get me now? So the
 * wish list splits into what you can get now and what you are saving
 * for, with how far off each one is, and bought things fold away.
 * Priority (High, Medium, Low) is no longer a filter row: it is the
 * order inside each group.
 *
 * A view of `S.shopItems`; nothing here writes. Getting something still
 * goes through the one coin path, `markBought` (./buy.js).
 */
import { searchItems } from './list.js';

const RANK = { high: 0, med: 1, low: 2 };
const rankOf = item => RANK[item?.priority] ?? 1;

/** The wish list grows a search box and a sort at this many wanted items. */
export const SEARCH_FROM = 12;

export const REWARD_SORTS = Object.freeze([
  { key: 'priority', label: 'Priority' },
  { key: 'coins', label: 'Fewest coins' },
  { key: 'added', label: 'Newest' },
]);

/** What an item costs in coins: a whole number, 0 when it has none. */
export function coinCostOf(item) {
  const n = Number(item?.coinCost);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

const isUncat = (item, catIds) => !item.categoryId || !catIds.has(item.categoryId);

/**
 * The chips over the list: every category that still has something
 * wanted in it, then "Other" for the wanted things in none. Fewer than
 * two means there is nothing to choose between, and no chips are shown.
 */
export function rewardChips(items, categories) {
  const list = (Array.isArray(items) ? items : []).filter(it => it && !it.bought);
  const cats = Array.isArray(categories) ? categories.filter(c => c && c.id) : [];
  const catIds = new Set(cats.map(c => c.id));
  const chips = cats
    .map(c => ({ id: c.id, name: c.name || 'Untitled', count: list.filter(it => it.categoryId === c.id).length }))
    .filter(c => c.count > 0);
  const loose = list.filter(it => isUncat(it, catIds)).length;
  if (loose && chips.length) chips.push({ id: 'none', name: 'Other', count: loose });
  return chips.length >= 2 ? chips : [];
}

/**
 * @param items       S.shopItems
 * @param coins       S.coins
 * @param opts.requireCoins  S.shopRequireCoins !== false. Off, everything
 *                    wanted can be had now: the list is a plain list.
 * @param opts.category      'all', a category id, or 'none' (in no category)
 * @param opts.categories    S.shopCategories
 * @param opts.query         search text (every word must appear)
 * @param opts.sort          'priority' (default) · 'coins' · 'added'
 * @returns {{ now: {item, cost}[], saving: {item, cost, toGo, share}[], bought: object[], wanted: number }}
 *   `wanted` counts every item not yet bought, before the category and
 *   the search narrow it, so the page knows when to offer a search.
 */
export function rewardGroups(items, coins, { requireCoins = true, category = 'all', categories = [], query = '', sort = 'priority' } = {}) {
  const list = (Array.isArray(items) ? items : []).filter(Boolean);
  const have = Math.max(0, Math.floor(Number(coins) || 0));
  const catIds = new Set((Array.isArray(categories) ? categories : []).filter(c => c && c.id).map(c => c.id));
  const pos = new Map(list.map((it, i) => [it, i]));
  const inCat = it => category === 'all' || !category
    || (category === 'none' ? isUncat(it, catIds) : it.categoryId === category);

  const open = list.filter(it => !it.bought);
  const shown = searchItems(open.filter(inCat), query);

  const now = [];
  const saving = [];
  for (const item of shown) {
    const cost = coinCostOf(item);
    if (!requireCoins || cost <= have) now.push({ item, cost });
    else saving.push({ item, cost, toGo: cost - have, share: have / cost });
  }

  const added = it => Number(it.addedAt) || 0;
  const byPos = (a, b) => pos.get(a.item) - pos.get(b.item);
  const cmp = sort === 'coins'
    ? (a, b) => a.cost - b.cost || byPos(a, b)
    : sort === 'added'
      ? (a, b) => added(b.item) - added(a.item) || pos.get(b.item) - pos.get(a.item)
      : null;
  now.sort(cmp || ((a, b) => rankOf(a.item) - rankOf(b.item) || byPos(a, b)));
  // Saving for: the nearest first inside each priority, so the next thing
  // you will be able to get sits at the top of its group.
  saving.sort(cmp || ((a, b) => rankOf(a.item) - rankOf(b.item) || a.toGo - b.toGo || byPos(a, b)));

  const bought = list
    .filter(it => it.bought)
    .sort((a, b) => (Number(b.boughtAt) || 0) - (Number(a.boughtAt) || 0) || pos.get(b) - pos.get(a));

  return { now, saving, bought, wanted: open.length };
}

/**
 * The one reward the Hub's Coins card names: the wanted thing the coins
 * reach next, or, when they already cover every wanted thing that has a
 * price, the dearest of them. Null when nothing wanted has a price.
 *
 * @returns {{ item, cost, share } | null}   share: 0 to 1 of the way there
 */
export function nextReward(items, coins) {
  const { now, saving } = rewardGroups(items, coins, { sort: 'coins' });
  if (saving.length) return { item: saving[0].item, cost: saving[0].cost, share: saving[0].share };
  const top = now[now.length - 1];
  return top && top.cost > 0 ? { item: top.item, cost: top.cost, share: 1 } : null;
}
