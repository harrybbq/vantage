/**
 * The climb's Hub, desktop and phone: the console's Hub with today standing
 * in its week at the top (WeekClimb), and a few cards drawn the climb's way
 * (WidgetBody). Mounted by App through the ClimbHub slot (../index.js) with
 * the SectionProps bag.
 *
 * What a person arranged is one thing in both designs: S.hubGrid, through
 * the console's own useHubGrid, HubGrid and grid rules. Adding, moving,
 * resizing, removing, a card's blocks and picks, the card style, Hide and
 * the friend takeover write exactly what the console writes.
 *
 * The top, one of three:
 *   FirstWeek   an account's first seven days (climb/first)
 *   WeekClimb   the week, with the tiles beside it
 *   EmptyWeek   the week waiting, for an account with no trackers
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Icon from '../../../components/Icon';
import RatingsPanel from '../../../components/RatingsPanel';
import { PrimeEditorSheet } from '../../../components/widgets/prime/PrimeEditor';
import QuickFoodMenu from '../../../components/widgets/prime/QuickFoodMenu';
import GettingStartedCard from '../../../components/onboarding/GettingStartedCard';
import { Sheet } from '../../console/ui';
import HubGrid from '../../console/hub/HubGrid';
import { useHubGrid, makeId } from '../../console/hub/useHubGrid';
import { useFriendsHub } from '../../console/hub/useFriendsHub';
import { sizesFor, setItemSize, removeItem, addItem, patchItem, moveVisible, desktopCols } from '../../console/hub/grid';
import { shownType } from '../../console/hub/catalogue';
import { upcoming } from '../../console/hub/UpNextWidget';
import { untilPayMeta } from '../../console/hub/UntilPayWidget';
import FirstWeek from '../first/FirstWeek';
import { firstWeek } from '../../../lib/onboarding/firstWeek';
import { PRIMES, primeOf, withBlocks, withBlockOpts } from '../../../lib/hub/primeBlocks';
import { lineSources, foodToday } from '../../../lib/hub/dayLine';
import { weekClimb, weekDays } from '../../../lib/hub/weekClimb';
import { glanceTiles } from '../../../lib/hub/glance';
import { useDaySummary } from '../../../lib/diet/daySummary';
import { sourceById } from '../../../lib/trackers/autoLog';
import { logSlip } from '../../../lib/habits/landing';
import { toggleTrackerToday } from '../../../lib/trackers/tickEffects';
import { prestigeProgress, resolveCardStyle } from '../../../lib/ratings/prestigeRewards';
import { isRetiredWidget } from '../../../lib/widgets/retired';
import { useMoney } from '../../../lib/money/MoneyContext';
import { getTodayStr } from '../../../utils/helpers';
import WeekClimb, { EmptyWeek } from './WeekClimb';
import WidgetBody, { climbCard } from './WidgetBody';
import { nutritionMeta } from './bodies';
import { climbMeta } from './words';
import { todayMeta } from './TodayWidget';
import { leagueMeta } from './LeagueWidget';
import { FriendTakeover, FriendsOverlays, friendsMeta } from './FriendsWidget';
import AddWidgetSheet from './AddWidgetSheet';
import PrestigeRewardsSheet from './PrestigeRewards';
import RatingCard from './RatingCard';
import PickSheet, { hasPicks } from './PickSheet';
import { todayLines } from '../../../lib/ratings/todayLine';
import { ratingIsQuiet } from '../../../lib/ratings/quietWeek';
import { WROTE_EVENT } from '../../../lib/ratings/bus';
import { useTick } from './useTick';
import { useAddBarHole } from './useAddBarHole';
import { useOpenSoon } from '../../../lib/openSoon';

/** Where a widget's title goes: a route, and the view of it. */
const TITLE_ROUTE = {
  today: ['track'], league: ['leaderboard'], friends: ['friends'], upnext: ['track'], untilpay: ['track'], coins: ['shop'],
  vitals: ['track', 'vitals'], body: ['track', 'vitals'], macros: ['diet'], calories: ['diet'], habits: ['habits'], holidays: ['holiday'],
  'recent-wins': ['achievements'], 'coin-history': ['achievements'], goals: ['achievements'], 'body-goal': ['track'],
};

export default function ClimbHub(props) {
  const { S, update, userId, isMobile, isOwner, hasPro, visionState, navigate, createdAt = null, onOpenModal, onOpenPaywall, onShowCoinToast, onOpenVisions } = props;
  const { grid, commit, presetIds } = useHubGrid(S, update, { isOwner });
  const base = useFriendsHub({ userId });
  const [sheet, setSheet] = useState(null);           // 'card' | 'ratings' | 'rewards' | 'add' | null
  useOpenSoon('rating', true, () => setSheet('card'));   // "Your rating", from search
  const [editId, setEditId] = useState(null);         // the item whose blocks or picks are open
  const [foodMenu, setFoodMenu] = useState(null);     // { rect } | null

  // Opening a friend marks their messages read, so what was waiting is kept from the moment they were opened: the button still
  // says "Write back", until you have.
  const [waited, setWaited] = useState(0);
  useEffect(() => {
    const wrote = () => setWaited(0);
    window.addEventListener(WROTE_EVENT, wrote);
    return () => window.removeEventListener(WROTE_EVENT, wrote);
  }, []);
  const hub = {
    ...base,
    selected: base.selected && { ...base.selected, waited },
    openFriend: id => { setWaited((base.rows.find(r => r.id === id) || {}).unread || 0); base.openFriend(id); },
  };

  // Money widgets are the owner's only: hidden here, kept in the grid.
  const moneyOn = useMoney();
  const visible = useCallback(it => !!sizesFor(it.type, { presetIds }) && shownType(it.type, { isOwner, money: moneyOn }) && !isRetiredWidget(it.type), [presetIds, isOwner, moneyOn]);
  const items = useMemo(() => grid.items.filter(visible), [grid.items, visible]);

  const today = getTodayStr();
  const fw = firstWeek(S, today, createdAt);
  const week = useMemo(() => weekClimb(S, today, { stepOf: t => sourceById(t.auto?.source)?.step }), [S, today]);
  const leads = !fw && !!week;                       // the week's card is on show, so it holds the first thing to tick
  const nextId = leads && week.next ? week.next.t.id : null;
  const { tick } = useTick({ update, onShowCoinToast });

  // The tiles: only what the widgets on this Hub can answer.
  const sources = useMemo(() => ({ ...lineSources(items), next: (items.find(i => i.type === 'upnext') || {}).id || null }), [items]);
  const dayData = useDaySummary(sources.food ? userId : null);
  const event = useMemo(() => (sources.next ? upcoming(S, new Date(), 1)[0] || null : null), [sources.next, S]);
  const ovr = S.__slim ? null : S.ratings?.ovr || null;
  const waiting = (hub.rows || []).filter(r => r.unread > 0);
  const tiles = glanceTiles({
    sources, event, food: sources.food ? foodToday(S, dayData, today) : null,
    unread: sources.unread ? hub.unreadTotal : 0, waiting: waiting.map(r => ({ name: r.name, n: r.unread })),
    ovr, prestige: S.prestige, next: prestigeProgress(ovr, S.prestige).nextName || null, now: new Date(),
  });
  const faces = waiting.slice(0, 3).map(r => ({ id: r.id, name: r.name, src: r.avatar_url || null }));

  const metaFor = useCallback(item => {
    const m = climbMeta(item);
    let { title } = m, meta = null;
    if (item.type === 'today') { meta = todayMeta(S, nextId); if (nextId) title = 'Also today'; }
    else if (item.type === 'league') meta = leagueMeta(base, isMobile);
    else if (item.type === 'friends') meta = friendsMeta(base);
    else if (item.type === 'upnext') meta = 'Calendar';
    else if (item.type === 'coins') meta = isMobile ? null : 'Rewards';
    else if (item.type === 'untilpay') meta = untilPayMeta(S);
    else if (primeOf(item) === 'nutrition' && climbCard(item, S)) meta = nutritionMeta(S);
    return { ...m, title, meta };
  }, [S, base, nextId, isMobile]);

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
        S, update, navigate, userId, hasPro, isMobile, size, extra, createdAt,
        patch: fn => commit(g => patchItem(g, item.id, fn)),
        onOpenPaywall, onShowCoinToast, onPrimeAct, friendsHub: hub,
        nextId, eventShown: !fw && !!event && event.iso === today && tiles[0]?.key === 'next',
        tripShown: items.some(i => i.type === 'holidays' || primeOf(i) === 'holidays'),
      }}
    />
  );

  const hubRef = useRef(null), flashTimer = useRef(0);
  const openTile = useCallback(tile => {
    if (tile.target === 'rating') { setSheet('card'); return; }
    const el = hubRef.current?.querySelector(`[data-id="${CSS.escape(tile.target)}"]`);
    if (!el) return;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
    el.classList.remove('is-flash');
    void el.offsetWidth;   // restart the pulse on a second tap
    el.classList.add('is-flash');
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => el.classList.remove('is-flash'), 1400);
  }, []);

  // Desktop columns follow the page's width (grid.js desktopCols): six on a very wide screen.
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
  const hole = useAddBarHole(hubRef, !isMobile && !takeover && deskCols === 4 && items.length > 0, items);
  const editing = editId && items.find(i => i.id === editId);
  const patchEditing = fn => commit(g => patchItem(g, editId, fn));
  const close = () => setSheet(null);
  const openRatings = () => setSheet('ratings');
  const ate = Number(dayData.summary && dayData.summary.calories) > 0;

  const foodBelow = items.slice(0, 3).some(i => i.id === sources.food);
  const lead = fw
    ? <FirstWeek S={S} update={update} fw={fw} phone={!!isMobile} navigate={navigate} onRating={() => setSheet('card')} onToast={onShowCoinToast} createdAt={createdAt || S.ratingInputs?.createdAt || null} />
    : week
      ? <WeekClimb week={week} tiles={tiles} onOpen={openTile} S={S} onTick={tick} phone={!!isMobile} faces={faces} foodBelow={foodBelow} />
      : <EmptyWeek phone={!!isMobile} dow={weekDays(today).dow} tiles={tiles} onOpen={openTile} faces={faces} foodBelow={foodBelow} onAdd={() => onOpenModal?.('addTrackerModal')} />;

  return (
    <section className={`section active cx-page cx-hub-page${isMobile ? ' is-phone' : ' is-desk'}`} aria-label="Hub">
      <div className="cx-hub" data-cx-card={resolveCardStyle(S)} ref={hubRef}>
        {lead}

        {/* Onboarding's Getting started: renders nothing unless this account picked and has items left. */}
        <div className={isMobile ? undefined : 'cx-uizoom'} style={{ display: 'contents' }}>
          <GettingStartedCard S={S} update={update} variant="console" phone={!!isMobile} friends={hub.friends?.friends?.length} />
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
                  const pk = primeOf(item), to = pk ? [PRIMES[pk].section] : TITLE_ROUTE[item.type];
                  if (to) navigate?.(...to);
                }}
                onMove={(from, to) => commit(g => moveVisible(g, visible, from, to))}
                onSize={(id, size) => commit(g => setItemSize(g, id, size, { hasPro, presetIds }))}
                onRemove={id => commit(g => removeItem(g, id))}
                onEditBlocks={item => (primeOf(item) || hasPicks(item) ? () => setEditId(item.id) : null)}
                onOpenPaywall={onOpenPaywall}
              />
            ) : (
              <div className="cx-panel cx-hub-first">
                <p className="cx-hub-first-t">Your hub is empty</p>
                <p className="cx-muted">Add the things you want to see first thing. Everything fills from data you already log.</p>
              </div>
            )}
            <button type="button" className={`cx-hub-addbar${hole ? ' is-hole' : ''}`} style={hole || undefined} onClick={() => setSheet('add')}>
              <Icon name="plus" size={16} strokeWidth={1.75} />
              <span>Add widget</span>
            </button>
          </>
        )}
      </div>

      {sheet === 'card' && (
        <Sheet title="Your rating" onClose={close} className="cx-hub-cardsheet" testId="cx-hub-card-sheet" width={480}>
          <div className="cx-uizoom">
            <RatingCard S={S} visionState={visionState} hub={hub} newRules={!!S.ratingClimb} quiet={ratingIsQuiet({ S, createdAt, today })}
                        lines={todayLines({ S, today, friends: hub.loading ? null : hub.rows, unread: hub.unreadTotal, ate })}
                        next={week?.next || null} idle={week?.idle || null} today={today} onTick={tick} navigate={navigate}
                        onAddTracker={() => { close(); onOpenModal?.('addTrackerModal'); }}
                        onOpenVisions={() => { close(); onOpenVisions?.(); }} onOpenRatings={openRatings} onOpenRewards={() => setSheet('rewards')} />
          </div>
        </Sheet>
      )}
      {sheet === 'ratings' && (
        <Sheet title="Ratings" onClose={close} className="cx-hub-ratings" testId="cx-hub-ratings-sheet" width={520}>
          <div className="cx-uizoom"><RatingsPanel S={S} update={update} /></div>
        </Sheet>
      )}
      {sheet === 'rewards' && <PrestigeRewardsSheet S={S} update={update} onClose={close} onOpenRatings={openRatings} />}
      {sheet === 'add' && (
        <AddWidgetSheet S={S} items={items} hasPro={hasPro} isOwner={isOwner} presetIds={presetIds} navigate={navigate} onOpenPaywall={onOpenPaywall}
                        onClose={close} onAdd={spec => commit(g => addItem(g, spec, { makeId, presetIds }))} />
      )}
      {editing && (hasPicks(editing) ? (
        <PickSheet item={editing} S={S} hasPro={hasPro} onSet={picks => patchEditing(w => ({ ...w, picks }))} onClose={() => setEditId(null)} />
      ) : (
        <PrimeEditorSheet
          widget={editing}
          pots={(S.savings || []).map(g => ({ id: g.id, name: g.name }))}
          onSet={ids => patchEditing(w => withBlocks(w, ids))}
          onOpts={(blockId, patch) => patchEditing(w => withBlockOpts(w, blockId, patch))}
          onTitle={t => patchEditing(w => ({ ...w, title: t }))}
          onClose={() => setEditId(null)}
        />
      ))}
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
