/**
 * Rewards: Track's last tab in the new design (mockup "The Hub and the
 * Old Seams", Rewards A, owner's pick 2026-12-09).
 *
 * The page answers one question: what can my coins get me now? The
 * balance leads. Under it, what you can get now, each one tap; then
 * what you are saving for, with how far off each one is. Bought things
 * fold away. Adding is the + in the top bar, as on Food. A search and a
 * sort appear once the list is long enough to need them. Priority is
 * the order inside each group, not a filter (lib/shop/rewards.js).
 *
 * Getting something is the moment: the balance counts down and the item
 * leaves the list. The notice says it is yours (lib/notices/notice.js).
 *
 * A VIEW handed to classic's ShopSection (its `view` prop), the way
 * FoodDay is handed to NutritionSection: the section keeps every write
 * (the one coin path, markBought; the price checks; delete with Undo)
 * and the add, edit and category forms stay the existing modals.
 */
import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import Icon from '../../../components/Icon';
import { Button, Chip } from '../ui';
import TopBarActions from '../shell/TopBarActions';
import useWide from '../track/useWide';
import { useCountUp } from '../../../hooks/useCountUp';
import { rewardGroups, rewardChips, SEARCH_FROM, REWARD_SORTS } from '../../../lib/shop/rewards';
import { itemPrice, fmtGBP } from '../../../lib/shop/price';
import './rewards.css';

const fmt = n => Math.round(Number(n) || 0).toLocaleString('en-GB');
const coinsText = n => `${fmt(n)} ${n === 1 ? 'coin' : 'coins'}`;

function priceText(item) {
  const p = itemPrice(item);
  const v = p.now ? p.now.value : p.value;
  if (v == null) return '';
  if (p.currency && p.currency !== 'GBP' && !p.now) return String(item.price || '').trim();
  return (fmtGBP(v) || '').replace(/\.00$/, '');
}

function boughtWhen(ts) {
  const n = Number(ts);
  if (!n) return 'Bought';
  return `Bought ${new Date(n).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
}

function Thumb({ item }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="cx-rw-thumb" aria-hidden="true">
      {item.imageUrl && !broken
        ? <img src={item.imageUrl} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} />
        : <Icon name="shopping-bag" size={16} strokeWidth={1.75} />}
    </span>
  );
}

export default function Rewards({
  items = [], categories = [], coins = 0, requireCoins = true,
  onGet, onPutBack, onEdit, onAdd, onAddCategory, onDeleteCategory,
}) {
  const wide = useWide(1024);
  const still = useReducedMotion();
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('priority');
  const [showBought, setShowBought] = useState(false);

  const chips = useMemo(() => rewardChips(items, categories), [items, categories]);
  // A chosen category that has emptied (its last thing got, or deleted)
  // hands back to All rather than showing an empty page.
  useEffect(() => {
    if (category !== 'all' && !chips.some(c => c.id === category)) setCategory('all');
  }, [chips, category]);
  const cat = chips.some(c => c.id === category) ? category : 'all';

  const { now, saving, bought, wanted } = useMemo(
    () => rewardGroups(items, coins, { requireCoins, category: cat, categories, query, sort }),
    [items, coins, requireCoins, cat, categories, query, sort],
  );
  const searching = wanted >= SEARCH_FROM;
  // The search box only exists on a long list; if the list shrinks below
  // it, a leftover query must not keep hiding things.
  useEffect(() => { if (!searching && query) setQuery(''); }, [searching, query]);

  const shown = useCountUp(coins);
  const addBtn = (
    <TopBarActions placement="end">
      {wide
        ? <Button variant="primary" icon="plus" onClick={onAdd} data-testid="cx-rw-add">Add a reward</Button>
        : <Button variant="primary" icon="plus" iconOnly label="Add a reward" onClick={onAdd} data-testid="cx-rw-add" />}
    </TopBarActions>
  );

  if (!items.length) {
    return (
      <div className="cx-rw" data-testid="cx-rw">
        {addBtn}
        <div className="cx-rw-empty" data-testid="cx-rw-empty">
          <h2>Something to spend on</h2>
          <p>Add a thing you want. The coins you earn from trackers, goals and habits go towards it.</p>
          <Button variant="primary" icon="plus" onClick={onAdd}>Add a reward</Button>
        </div>
      </div>
    );
  }

  const exit = still ? undefined : { opacity: 0, height: 0, transition: { duration: 0.22, ease: [0.4, 0, 1, 1] } };
  const meta = (item, cost) => [
    requireCoins ? (cost ? coinsText(cost) : 'No coin cost') : '',
    priceText(item),
    chips.length && cat === 'all' ? (categories.find(c => c.id === item.categoryId)?.name || '') : '',
  ].filter(Boolean).join(' · ');

  return (
    <div className={`cx-rw${wide ? ' is-wide' : ''}`} data-testid="cx-rw">
      {addBtn}

      {requireCoins && (
        <section className="cx-rw-bal" aria-label="Coins to spend">
          <span className="cx-rw-lab">To spend</span>
          <p className="cx-rw-big"><b className="cx-num" data-testid="cx-rw-balance">{fmt(shown)}</b> <span>coins</span></p>
          <p className="cx-rw-note">Earned from trackers, goals and habits.</p>
        </section>
      )}

      {(chips.length > 0 || searching) && (
        <div className="cx-rw-tools">
          {chips.length > 0 && (
            <div className="cx-rw-chips" role="group" aria-label="Show">
              <Chip selected={cat === 'all'} onClick={() => setCategory('all')}>All</Chip>
              {chips.map(c => (
                <Chip key={c.id} selected={cat === c.id} onClick={() => setCategory(c.id)}>{c.name}</Chip>
              ))}
            </div>
          )}
          {searching && (
            <div className="cx-rw-find">
              <label className="cx-rw-search">
                <Icon name="search" size={15} strokeWidth={1.75} />
                <input type="search" value={query} onChange={e => setQuery(e.target.value)}
                       placeholder="Search your list" aria-label="Search your list" data-testid="cx-rw-search" />
              </label>
              <label className="cx-rw-sort">
                <span className="cx-sr">Order</span>
                <select value={sort} onChange={e => setSort(e.target.value)} data-testid="cx-rw-sort">
                  {REWARD_SORTS.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
                </select>
              </label>
            </div>
          )}
        </div>
      )}

      {now.length > 0 && (
        <section className="cx-rw-group" aria-labelledby="cx-rw-now">
          <h2 className="cx-rw-lab" id="cx-rw-now">{requireCoins ? 'You can get now' : 'Your list'} · {now.length}</h2>
          <ul className="cx-rw-list" data-testid="cx-rw-now">
            <AnimatePresence initial={false}>
              {now.map(({ item, cost }) => (
                <motion.li key={item.id} exit={exit} className="cx-rw-li">
                  <div className="cx-rw-row">
                    <button type="button" className="cx-rw-main" onClick={() => onEdit?.(item.id)} aria-label={`${item.name}, edit`}>
                      <Thumb item={item} />
                      <span className="cx-rw-text"><b>{item.name}</b><span>{meta(item, cost)}</span></span>
                    </button>
                    <Button variant="primary" className="cx-rw-get" onClick={() => onGet?.(item.id)}
                            aria-label={`Get ${item.name}`} data-testid="cx-rw-get">{requireCoins ? 'Get' : 'Bought'}</Button>
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </section>
      )}

      {saving.length > 0 && (
        <section className="cx-rw-group" aria-labelledby="cx-rw-saving">
          <h2 className="cx-rw-lab" id="cx-rw-saving">Saving for · {saving.length}</h2>
          <ul className="cx-rw-list" data-testid="cx-rw-saving">
            {saving.map(({ item, cost, toGo, share }) => (
              <li key={item.id} className="cx-rw-li">
                <button type="button" className="cx-rw-main cx-rw-far" onClick={() => onEdit?.(item.id)} aria-label={`${item.name}, ${coinsText(toGo)} to go, edit`}>
                  <span className="cx-rw-farhead">
                    <Thumb item={item} />
                    <span className="cx-rw-text"><b>{item.name}</b><span>{meta(item, cost)}</span></span>
                    <span className="cx-rw-togo cx-num">{fmt(toGo)} to go</span>
                  </span>
                  <span className="cx-rw-meter" aria-hidden="true"><i style={{ width: `${Math.max(2, Math.min(100, share * 100))}%` }} /></span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!now.length && !saving.length && (
        <p className="cx-rw-quiet" data-testid="cx-rw-none">
          {query ? 'Nothing on your list matches that.' : 'Everything on your list is yours. Add something new to save for.'}
        </p>
      )}

      {cat !== 'all' && cat !== 'none' && (
        <button type="button" className="cx-rw-link" onClick={() => onDeleteCategory?.(cat)} data-testid="cx-rw-delcat">
          Delete the category {chips.find(c => c.id === cat)?.name}
        </button>
      )}

      {bought.length > 0 && (
        <div className="cx-rw-boughtwrap">
          <button type="button" className="cx-rw-fold" aria-expanded={showBought} onClick={() => setShowBought(v => !v)} data-testid="cx-rw-bought">
            <b>Bought</b>
            <span className="cx-num">{bought.length} <Icon name="chevron-down" size={14} strokeWidth={1.75} /></span>
          </button>
          {showBought && (
            <ul className="cx-rw-list cx-rw-boughtlist">
              {bought.map(item => (
                <li key={item.id} className="cx-rw-li">
                  <div className="cx-rw-row">
                    <button type="button" className="cx-rw-main" onClick={() => onEdit?.(item.id)} aria-label={`${item.name}, edit`}>
                      <Thumb item={item} />
                      <span className="cx-rw-text"><b>{item.name}</b><span>{boughtWhen(item.boughtAt)}</span></span>
                    </button>
                    <Button variant="ghost" onClick={() => onPutBack?.(item.id)} aria-label={`Put ${item.name} back on the list`}>Put back</Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <button type="button" className="cx-rw-link" onClick={onAddCategory} data-testid="cx-rw-addcat">Add a category</button>
    </div>
  );
}
