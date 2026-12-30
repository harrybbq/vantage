/**
 * The console hub (desktop and phone) — mounted by App.jsx through the
 * ConsoleHub slot (hub/index.js) with the SectionProps bag.
 *
 *   1. The day line (Hub B, owner's pick 2026-12-13): one row of chips
 *      about today, built from the widgets you have (lib/hub/dayLine.js):
 *      what is left to tick, to eat, unread messages, and the rating. A
 *      chip jumps to its widget; the rating chip opens the rating card
 *      (the compact player card, which used to sit fixed up here) in a
 *      sheet, with its prestige, honours and ratings links.
 *   2. The widget grid: fixed size families, one shared order in S.hubGrid.
 *   3. The "Add widget" bar naming the three sizes.
 *
 * Desktop: opening a friend takes the widget area (FriendTakeover), as the
 * classic FriendPanel does; Esc or a press outside returns to the grid.
 *
 * Data safety: the only layout write is S.hubGrid (useHubGrid.commit).
 * The rewards sheet writes S.cardStyle (one additive key, withCardStyle);
 * the chosen finish is drawn through `data-cx-card` on the hub.
 * The Getting started card's Hide writes S.onboarding.hidden (additive,
 * lib/onboarding hideGettingStarted); its "Do it" writes nothing.
 * Widget bodies write the same keys they write in classic (logs, habits,
 * vitalsLog …), always through functional `update`.
 */
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Icon from '../../../components/Icon';
import { Sheet } from '../ui';
import RatingsPanel from '../../../components/RatingsPanel';
import { PrimeEditorSheet } from '../../../components/widgets/prime/PrimeEditor';
import QuickFoodMenu from '../../../components/widgets/prime/QuickFoodMenu';
import { PRIMES, primeOf, withBlocks, withBlockOpts } from '../../../lib/hub/primeBlocks';
import { logSlip } from '../../../lib/habits/landing';
import { toggleTrackerToday } from '../../../lib/trackers/tickEffects';
import { isRetiredWidget } from '../../../lib/widgets/retired';
import { useHubGrid, makeId } from './useHubGrid';
import { useFriendsHub } from './useFriendsHub';
import { sizesFor, setItemSize, removeItem, addItem, patchItem, moveVisible, desktopCols } from './grid';
import { metaOf, allowType, shownType } from './catalogue';
import HubGrid from './HubGrid';
import WidgetBody from './WidgetBody';
import { useMoney } from '../../../lib/money/MoneyContext';
import AddWidgetSheet from './AddWidgetSheet';
import { PlayerCard } from './PlayerStrip';
import DayLine from './DayLine';
import { lineSources, ticksToday, foodToday, dayLineChips } from '../../../lib/hub/dayLine';
import { useDaySummary } from '../../../lib/diet/daySummary';
import { getTodayStr } from '../../../utils/helpers';
import PrestigeRewardsSheet from './PrestigeRewards';
import { resolveCardStyle } from '../../../lib/ratings/prestigeRewards';
import { FriendTakeover, FriendsOverlays, friendsMeta } from './FriendsWidget';
import { leagueMeta } from './LeagueWidget';
import { todayMeta } from './TodayWidget';
import { untilPayMeta } from './UntilPayWidget';
import GettingStartedCard from '../../../components/onboarding/GettingStartedCard';
import { useOpenSoon } from '../../../lib/openSoon';

/** Where a widget's title goes. */
const TITLE_ROUTE = {
  today: 'track', league: 'leaderboard', friends: 'friends', upnext: 'track', untilpay: 'track', coins: 'shop',
  vitals: 'track', body: 'track', macros: 'diet', calories: 'diet', habits: 'habits', holidays: 'holiday',
  'recent-wins': 'achievements', 'coin-history': 'achievements', goals: 'achievements', 'body-goal': 'track',
};

export default function ConsoleHub(props) {
  const {
    S, update, userId, isMobile, isOwner, hasPro, visionState, navigate,
    onOpenPaywall, onShowCoinToast, onOpenVisions,
  } = props;
  const { grid, commit, presetIds } = useHubGrid(S, update, { isOwner });
  const hub = useFriendsHub({ userId });
  const [ratingsOpen, setRatingsOpen] = useState(false);
  const [cardOpen, setCardOpen] = useState(false);
  const [rewardsOpen, setRewardsOpen] = useState(false);
  useOpenSoon('rating', true, () => setCardOpen(true));   // "Your rating", from search
  const [addOpen, setAddOpen] = useState(false);
  const [primeEdit, setPrimeEdit] = useState(null);   // item id
  const [foodMenu, setFoodMenu] = useState(null);     // { rect } | null

  // Money widgets are the owner's only: hidden here, kept in the grid.
  const moneyOn = useMoney();
  const visible = useCallback(it => !!sizesFor(it.type, { presetIds }) && shownType(it.type, { isOwner, money: moneyOn }) && !isRetiredWidget(it.type), [presetIds, isOwner, moneyOn]);
  const items = useMemo(() => grid.items.filter(visible), [grid.items, visible]);

  const metaFor = useCallback(item => {
    const m = metaOf(item);
    let meta = null;
    if (item.type === 'today') meta = todayMeta(S);
    else if (item.type === 'league') meta = leagueMeta(hub);
    else if (item.type === 'friends') meta = friendsMeta(hub);
    else if (item.type === 'upnext') meta = 'Calendar';
    else if (item.type === 'coins') meta = isMobile ? null : 'Rewards';   // a phone's small card has room for its own name only
    else if (item.type === 'untilpay') meta = untilPayMeta(S);
    return { ...m, meta };
  }, [S, hub, isMobile]);

  // Read when a button is pressed, so the handler (and every card it is handed to) stays the same object.
  const habitsRef = useRef(S.habits);
  habitsRef.current = S.habits;
  const onPrimeAct = useCallback(act => {
    if (act?.kind === 'relapse') logSlip({ habit: (habitsRef.current || []).find(h => h && h.id === act.id), update, notify: onShowCoinToast });
    if (act?.kind === 'tick') toggleTrackerToday(update, act.trackerId, onShowCoinToast);
    if (act?.kind === 'logfood') setFoodMenu(cur => (cur ? null : { rect: act.rect || null }));
  }, [update, onShowCoinToast]);

  // `extra`: px a desktop card was stretched by to meet its neighbour (masonry.js).
  const renderBody = (item, size, extra = 0) => (
    <WidgetBody
      item={item}
      ctx={{
        S, update, navigate, userId, hasPro, isMobile, size, extra,
        patch: fn => commit(g => patchItem(g, item.id, fn)),
        onOpenPaywall, onShowCoinToast, onPrimeAct, friendsHub: hub,
      }}
    />
  );

  // The day line: only what the widgets on this hub can answer.
  const sources = useMemo(() => lineSources(items), [items]);
  const todayKey = getTodayStr();
  const dayData = useDaySummary(sources.food ? userId : null);
  const chips = useMemo(() => dayLineChips({
    sources,
    ticks: sources.tick ? ticksToday(S, todayKey) : null,
    food: sources.food ? foodToday(S, dayData, todayKey) : null,
    unread: sources.unread ? hub.unreadTotal : 0,
    ovr: S.__slim ? null : (S.ratings?.ovr || null),
    prestige: S.prestige,
  }), [sources, S, todayKey, dayData, hub.unreadTotal]);
  const flashTimer = useRef(0);
  const onChip = useCallback(chip => {
    if (chip.target === 'rating') { setCardOpen(true); return; }
    const el = hubRef.current?.querySelector(`[data-id="${CSS.escape(chip.target)}"]`);
    if (!el) return;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
    el.classList.remove('is-flash');
    void el.offsetWidth;   // restart the pulse on a second tap
    el.classList.add('is-flash');
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => el.classList.remove('is-flash'), 1400);
  }, []);

  const editing = primeEdit && items.find(i => i.id === primeEdit);
  const patchEditing = fn => commit(g => patchItem(g, primeEdit, fn));
  const openRatings = () => setRatingsOpen(true);
  const openRewards = () => setRewardsOpen(true);
  const cardStyle = resolveCardStyle(S);
  // Desktop columns follow the page's width (grid.js desktopCols): six on a very wide screen.
  const hubRef = useRef(null);
  const [deskCols, setDeskCols] = useState(4);
  useLayoutEffect(() => {
    const el = hubRef.current;
    if (!el || isMobile) return undefined;
    const read = () => {
      const ui = parseFloat(getComputedStyle(el).getPropertyValue('--cx-ui')) || 1;
      const next = desktopCols(el.clientWidth / ui);
      setDeskCols(prev => (prev === next ? prev : next));
    };
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isMobile]);
  const takeover = !isMobile && hub.selected;

  return (
    <section className={`section active cx-page cx-hub-page${isMobile ? ' is-phone' : ' is-desk'}`} aria-label="Hub">
      <div className="cx-hub" data-cx-card={cardStyle} ref={hubRef}>
        <DayLine chips={chips} onChip={onChip} />

        {/* Onboarding's Getting started: renders nothing unless this
            account picked (S.onboarding.picks) and has items left. */}
        <div className={isMobile ? undefined : 'cx-uizoom'} style={{ display: 'contents' }}>
          <GettingStartedCard S={S} update={update} variant="console" phone={!!isMobile}
                              friends={hub.friends?.friends?.length} />
        </div>

        {takeover ? (
          <FriendTakeover hub={hub} />
        ) : (
          <>
            {items.length ? (
              <HubGrid
                items={items}
                cols={isMobile ? 2 : deskCols}
                isMobile={isMobile}
                hasPro={hasPro}
                presetIds={presetIds}
                metaFor={metaFor}
                renderBody={renderBody}
                onTitle={item => {
                  const pk = primeOf(item);
                  const to = pk ? PRIMES[pk].section : TITLE_ROUTE[item.type];
                  if (to) navigate?.(to);
                }}
                onMove={(from, to) => commit(g => moveVisible(g, visible, from, to))}
                onSize={(id, size) => commit(g => setItemSize(g, id, size, { hasPro, presetIds }))}
                onRemove={id => commit(g => removeItem(g, id))}
                onEditBlocks={item => (primeOf(item) ? () => setPrimeEdit(item.id) : null)}
                onOpenPaywall={onOpenPaywall}
              />
            ) : (
              <div className="cx-panel cx-hub-first">
                <Icon name="layout-grid" size={22} strokeWidth={1.75} />
                <p className="cx-hub-first-t">Your hub is empty</p>
                <p className="cx-muted">Add the things you want to see first thing. Everything fills from data you already log.</p>
              </div>
            )}
            <button type="button" className="cx-hub-addbar" onClick={() => setAddOpen(true)}>
              <Icon name="plus" size={16} strokeWidth={1.75} />
              <span>Add widget</span>
              <span className="cx-hub-addbar-sizes" aria-hidden="true">
                <span className="cx-muted">·</span><span>Small 1×1</span><span>Medium 2×1</span><span>Large 2×2</span>
              </span>
            </button>
          </>
        )}
      </div>

      {cardOpen && (
        <Sheet title="Your rating" onClose={() => setCardOpen(false)} className="cx-hub-cardsheet" testId="cx-hub-card-sheet" width={480}>
          {/* Zoomed whole by the screen scale, so the ring grows with the figure inside it. */}
          <div className="cx-uizoom">
            <PlayerCard S={S} visionState={visionState} hub={hub} navigate={navigate}
                        onOpenVisions={() => { setCardOpen(false); onOpenVisions?.(); }}
                        onOpenRatings={() => { setCardOpen(false); openRatings(); }}
                        onOpenRewards={() => { setCardOpen(false); openRewards(); }} />
          </div>
        </Sheet>
      )}
      {ratingsOpen && (
        <Sheet title="Ratings" onClose={() => setRatingsOpen(false)} className="cx-hub-ratings" testId="cx-hub-ratings-sheet" width={520}>
          <div className="cx-uizoom"><RatingsPanel S={S} update={update} /></div>
        </Sheet>
      )}
      {rewardsOpen && (
        <PrestigeRewardsSheet
          S={S}
          update={update}
          onClose={() => setRewardsOpen(false)}
          onOpenRatings={() => { setRewardsOpen(false); setRatingsOpen(true); }}
        />
      )}
      {addOpen && (
        <AddWidgetSheet
          S={S}
          items={items}
          hasPro={hasPro}
          isOwner={isOwner}
          presetIds={presetIds}
          navigate={navigate}
          onOpenPaywall={onOpenPaywall}
          onClose={() => setAddOpen(false)}
          onAdd={spec => commit(g => addItem(g, spec, { makeId, presetIds }))}
        />
      )}
      {editing && (
        <PrimeEditorSheet
          widget={editing}
          pots={(S.savings || []).map(g => ({ id: g.id, name: g.name }))}
          onSet={ids => patchEditing(w => withBlocks(w, ids))}
          onOpts={(blockId, patch) => patchEditing(w => withBlockOpts(w, blockId, patch))}
          onTitle={t => patchEditing(w => ({ ...w, title: t }))}
          onClose={() => setPrimeEdit(null)}
        />
      )}
      {foodMenu && (
        <QuickFoodMenu
          anchorRect={foodMenu.rect}
          userId={userId}
          update={update}
          onClose={() => setFoodMenu(null)}
          onSearch={() => {
            setFoodMenu(null);
            try { sessionStorage.setItem('vb_quicklog_food', '1'); } catch { /* ignore */ }
            navigate?.('diet');
          }}
        />
      )}
      <FriendsOverlays hub={hub} isMobile={isMobile} />
    </section>
  );
}
