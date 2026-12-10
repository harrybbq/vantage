/**
 * MobileWidget — single widget card rendered below AI Coach on the
 * mobile hub. Type determines content. All widgets share the same
 * outer chrome (em-tinted border, mono eyebrow, optional × remove).
 *
 * Each type either works today (recent-wins / coin-history)
 * or surfaces a "Coming soon" CTA explaining what's needed to wire
 * the real data (HealthKit entitlement, Gmail OAuth, etc).
 *
 * Adding a new widget type:
 *   1. Add entry in WIDGET_META below
 *   2. Add a case in renderBody()
 *   3. Add an option in AddMobileWidgetModal's picker
 */
import { useState, useRef, useEffect, lazy, Suspense } from 'react';
import { getTodayStr } from '../../utils/helpers';
import { useBootFill } from '../../hooks/useBootFill';
import { useDaySummary } from '../../lib/diet/daySummary';
import { currentWeightKg, dayBurn, ACTIVITIES, activityKcal, stepsKcal } from '../../lib/burn';
import { APP_PRESETS, getAppPreset, RETIRED_PRESETS } from '../../data/appPresets';
import { fetchAppPreview } from '../../lib/appPreview';
import { strikeState } from '../../lib/habits/strikes';
import { applyRelapse } from '../../lib/habits/relapse';
import { toggleTrackerToday } from '../../lib/trackers/tickEffects';
import { isCut, current as cutCurrent } from '../../lib/habits/cutdown';
import { habitElapsed, cutHeadline } from '../../lib/habits/progress';
import { SavingsPotsBody, SavingsProjectionBody, SubscriptionsBody } from '../savings/lazy';
import { BodyBody } from '../widgets/LifeWidgets';
import { GoalsBody, BodyGoalBody } from '../widgets/GoalsWidget';
import { useSubscriptionContext } from '../../context/SubscriptionContext';
import { observeShape } from '../../lib/hub/shape';
import { createDragScroller } from '../../lib/mobile/dragScroll';
import { RotationBody } from '../widgets/RotationWidget';
import { metricAvailability, metricSeries, resolvePicks, sourceLabel } from '../../lib/vitals/metrics';
import { PickChip, PickList } from '../widgets/GoalsWidget';
import { tradingWidgetAvailable, TRADING_WIDGET_BUILD_EXCLUDED } from '../../lib/trading/enabled';
import MarketBody from '../widgets/MarketWidget';
import NewsBody from '../widgets/NewsWidget';
// Dead branch when the flag is set, so the chunk is never emitted.
const TradingBody = TRADING_WIDGET_BUILD_EXCLUDED ? null : lazy(() => import('../widgets/TradingWidget'));
import Icon from '../Icon';
import WidgetBoundary from '../WidgetBoundary';
import { PRIMES, primeOf, blocksOf, withBlocks, withBlockOpts } from '../../lib/hub/primeBlocks';
import { PrimeFit } from '../widgets/prime/PrimeCard';
import { PrimeEditorSheet } from '../widgets/prime/PrimeEditor';
import { useShowAccounts } from '../../hooks/useShowAccounts';
import { visibleBlockIds } from '../../lib/savings/visibleAccounts';
import QuickFoodMenu from '../widgets/prime/QuickFoodMenu';
import { planDayFor, planGoalFor, planBadge } from '../../lib/plan/planDay';

// App presets (FloorplanStudio / …) become mobile widget
// types too — generated from the shared config so adding an app in one
// place lights it up on both surfaces. A preset with no URL carries a
// `requires` hint and renders as a "deploy first" stub.
const APP_WIDGET_META = Object.fromEntries(
  APP_PRESETS.map(p => [p.id, {
    label: p.name,
    eyebrow: p.name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12),
    icon: p.icon,
    accent: p.color,
    ...(p.url ? {} : { requires: p.requires }),
  }])
);

const BASE_WIDGET_META = {
  // Owner-only, web-only. See src/lib/trading/enabled.js for why it is
  // absent rather than hidden in native builds.
  'trading': {
    label: 'Trading',
    eyebrow: 'TRADING',
    icon: '↗', svg: 'trending-up',
    ownerOnly: true,
  },
  'rotation': {
    label: 'Rotation',
    eyebrow: 'ROTATION',
    icon: '◷', svg: 'calendar-days',
    ownerOnly: true,
  },
  'market': {
    label: 'Market',
    eyebrow: 'MARKET',
    icon: '↗', svg: 'trending-up',
  },
  'news': {
    label: 'News',
    eyebrow: 'NEWS',
    icon: '❑', svg: 'newspaper',
  },
  'recent-wins': {
    label: 'Recent Wins',
    eyebrow: 'WINS',
    icon: '★', svg: 'star',
  },
  'coin-history': {
    label: 'Coin Activity',
    eyebrow: 'COINS',
    icon: '⬡',
  },
  'habits': {
    label: 'Habits',
    eyebrow: 'STREAKS',
    icon: '◷', svg: 'flame',
  },
  'holidays': {
    label: 'Holidays',
    eyebrow: 'TRIPS',
    icon: '✈', svg: 'plane',
  },
  // F4 Sprint 4 — mobile parity for the desktop hub widgets.
  // These are read-only summaries of what the user has configured on
  // desktop (S.links, S.ghCache). No new API calls fire
  // from mobile so they can't introduce a fresh failure mode.
  'github': {
    label: 'GitHub',
    eyebrow: 'GITHUB',
    icon: '◉',
    accent: '#1c1a17',
  },
  'linkedin': {
    label: 'LinkedIn',
    eyebrow: 'LINK',
    icon: 'in',
    accent: '#4d9ec4',
  },
  // Vitals — manual daily log (weight / sleep / resting HR). Started
  // life as a HealthKit stub; reworked to manual entry so it works on
  // every platform today. When HealthKit lands it can auto-fill the
  // same S.vitalsLog store.
  'vitals': {
    label: 'Vitals',
    eyebrow: 'HEALTH',
    icon: '◐', svg: 'activity',
  },
  // Calories Burned — Phase 1 (docs/FEATURES.md): BMR estimate from
  // the burn profile + manual MET activity log. Health Connect /
  // HealthKit later overwrite estimates with sensor data.
  'calories': {
    label: 'Calories Burned',
    eyebrow: 'BURN',
    icon: '◔', svg: 'zap',
  },
  // Macros — % of each macro consumed today as rings; the calorie
  // ring shows eaten with the burned portion in a second colour.
  'macros': {
    label: 'Macros',
    eyebrow: 'MACROS',
    icon: '◑', svg: 'pie-chart',
  },
  // Body — weight trend + goal, built on the same S.vitalsLog store as
  // Vitals so WHOOP / Apple Health / manual entries all feed the trend.
  'body': {
    label: 'Body',
    eyebrow: 'BODY',
    icon: '◍', svg: 'scale',
  },
  // Goals — pinned progress across body / savings / achievements.
  'goals': {
    label: 'Goals',
    eyebrow: 'GOALS',
    icon: '\u25c8', svg: 'target',
  },
  // Body goal — one target, its progress and the plan to reach it.
  'body-goal': {
    label: 'Body Goal',
    eyebrow: 'BODY GOAL',
    icon: '\u25ce', svg: 'target',
  },
  'savings-pots': {
    label: 'Savings Pots',
    eyebrow: 'SAVINGS',
    icon: '◒', svg: 'piggy-bank',
  },
  // Subscriptions — monthly burn + upcoming renewals; manage on the
  // Achievements → Savings tab.
  'subscriptions': {
    label: 'Subscriptions',
    eyebrow: 'BILLS',
    icon: '↻', svg: 'repeat',
  },
  'savings-projection': {
    label: 'Projection',
    eyebrow: 'PROJECTION',
    icon: '⌁', svg: 'trending-up',
  },
  'mail': {
    label: 'Recent Mail',
    eyebrow: 'INBOX',
    icon: '✉', svg: 'mail',
    requires: 'Gmail / Outlook OAuth — deferred (separate vertical)',
  },
};

// App presets slot in alongside the built-in widget types.
const WIDGET_META = { ...BASE_WIDGET_META, ...APP_WIDGET_META };

export default function MobileWidget({ widget, S, update, onRemove, navigate, userId, index, onReorder }) {
  // Mobile widgets render inside the React tree, so the subscription
  // context is reachable here (unlike the desktop hub's detached island
  // roots, which have to be handed hasPro as a prop).
  const { hasPro } = useSubscriptionContext();
  // Owner-only prime blocks (Savings › Account balances) are not drawn
  // for anyone else, so the count chip does not count them either.
  const showAccounts = useShowAccounts();
  // Same shape publishing as the desktop islands, and on the same
  // element type (the card, not its body) so one set of CSS covers both.
  const bodyRef = useRef(null);
  // No height bands here: mobile cards are auto-height, so a short card
  // is short because its content is, not because the user shrank it.
  useEffect(() => observeShape(bodyRef.current, { heightBands: false }), []);
  // A prime (or a legacy savings card read as one) takes its chrome from
  // the prime registry: its own name, icon and section colour.
  const primeKey = primeOf(widget);
  const P = primeKey ? PRIMES[primeKey] : null;
  const meta = P
    ? { label: `${P.name} card`, eyebrow: widget.title ? `${P.name} · ${widget.title}` : P.name,
        icon: P.glyph, svg: P.icon, accent: P.col }
    : (WIDGET_META[widget.type] || { label: widget.type, eyebrow: '?', icon: '·' });
  const [editing, setEditing] = useState(false);
  const [foodMenu, setFoodMenu] = useState(null);
  function patchSelf(fn) {
    update(prev => ({
      ...prev,
      mobileWidgets: (prev.mobileWidgets || []).map(w => (w.id === widget.id ? fn(w) : w)),
    }));
  }

  // Brand-tinted icon chip when the type carries an `accent` (the new
  // GitHub / LinkedIn widgets). Falls back to the default
  // em-accent for the original three.
  const chipStyle = meta.accent ? {
    color: meta.accent,
    background: meta.accent + '1a',
    borderColor: meta.accent + '55',
  } : undefined;

  // ── Gestures ──
  // Swipe left → reveal a red Delete button. Hold (long-press) → the
  // card lifts: drag it up/down to reorder the stack (the mobile analog
  // of the desktop click-and-drag), or release in place for the small
  // menu (transparency toggle + delete). A single touchstart decides:
  // horizontal drag = swipe, vertical drag = native scroll, hold-still
  // = lift into reorder.
  const REVEAL = 84;
  const [offset, setOffset] = useState(0);
  const [menu, setMenu] = useState(null); // { x, y } | null
  const [lifted, setLifted] = useState(false);
  const startX = useRef(0);
  const startY = useRef(0);
  const startOff = useRef(0);
  const mode = useRef(null); // null | 'swipe' | 'scroll' | 'drag'
  const lpTimer = useRef(0);
  const rootRef = useRef(null);
  const cardRef = useRef(null);
  const dragCtx = useRef(null); // { allRoots, myIdx, myRect, rects, lastDy, to, scrolled }
  const scroller = useRef(null);

  const transparent = !!widget.transparent;

  function clearLP() { clearTimeout(lpTimer.current); lpTimer.current = 0; }
  function setTransparent(val) {
    update(prev => ({
      ...prev,
      mobileWidgets: (prev.mobileWidgets || []).map(w => w.id === widget.id ? { ...w, transparent: val } : w),
    }));
  }

  // ── Hold-and-drag reorder ──
  // Fires when the long-press timer completes without a swipe/scroll.
  // We take over touch handling with document-level non-passive
  // listeners so we can preventDefault the page scroll while dragging.
  function enterDrag() {
    if (!rootRef.current) return;
    mode.current = 'drag';
    setOffset(0);
    setLifted(true);
    if (navigator.vibrate) { try { navigator.vibrate(18); } catch { /* ignore */ } }
    const allRoots = Array.from(document.querySelectorAll('.m-widget-swipe'));
    const myIdx = allRoots.indexOf(rootRef.current);
    dragCtx.current = {
      allRoots, myIdx,
      myRect: rootRef.current.getBoundingClientRect(),
      rects: allRoots.map(el => el.getBoundingClientRect()),
      lastDy: 0, to: myIdx, scrolled: 0,
    };

    // ── Edge auto-scroll ──
    // Rects above are captured once, in VIEWPORT space. Scrolling moves
    // the document under them, so every frame's delta is accumulated and
    // added back — both to keep the card pinned under the finger and to
    // keep the insertion index measured against where the cards actually
    // are now. Without that the card slides out from under the thumb and
    // the drop lands in the wrong slot.
    scroller.current = createDragScroller({
      getBounds: () => {
        // Measure the content area, not the glass: the app bar and tab
        // bar are not scroll targets, so a thumb resting on the tab bar
        // should already be at full speed.
        const bar = document.querySelector('.m-tabs');
        const top = document.querySelector('.m-appbar');
        return {
          top: top ? top.getBoundingClientRect().bottom : 0,
          bottom: bar ? bar.getBoundingClientRect().top : window.innerHeight,
        };
      },
      onScrolled: total => {
        const c = dragCtx.current;
        if (!c) return;
        c.scrolled = total;
        applyDrag();
      },
    });

    document.addEventListener('touchmove', dragMove, { passive: false });
    document.addEventListener('touchend', dragEnd);
    document.addEventListener('touchcancel', dragEnd);
  }
  /**
   * Position the card and recompute the drop slot.
   *
   * Shared by touchmove and by the auto-scroll frame, because BOTH move
   * the card relative to the list — the finger moving down and the list
   * moving up are the same thing from the card's point of view.
   */
  function applyDrag() {
    const ctx = dragCtx.current;
    if (!ctx) return;
    // The card is transformed in viewport space, so a document that has
    // scrolled under it has to be added back or it drifts off the thumb.
    const shift = ctx.lastDy + ctx.scrolled;
    if (cardRef.current) cardRef.current.style.transform = `translateY(${shift}px) scale(1.03)`;
    // Insertion index = how many OTHER cards have their midpoint above
    // the dragged card's live centre. Both sides were captured in the
    // same frame, so the scroll offset cancels and only `shift` is added.
    const center = ctx.myRect.top + ctx.myRect.height / 2 + shift;
    let to = 0;
    for (let i = 0; i < ctx.allRoots.length; i++) {
      if (i === ctx.myIdx) continue;
      const rc = ctx.rects[i];
      if (rc.top + rc.height / 2 < center) to++;
    }
    ctx.to = to;
  }

  function dragMove(e) {
    const t = e.touches[0];
    const ctx = dragCtx.current;
    if (!t || !ctx) return;
    e.preventDefault();
    ctx.lastDy = t.clientY - startY.current;
    scroller.current?.move(t.clientY);
    applyDrag();
  }
  function dragEnd() {
    document.removeEventListener('touchmove', dragMove);
    document.removeEventListener('touchend', dragEnd);
    document.removeEventListener('touchcancel', dragEnd);
    scroller.current?.stop();
    scroller.current = null;
    const ctx = dragCtx.current;
    dragCtx.current = null;
    if (cardRef.current) cardRef.current.style.transform = '';
    setLifted(false);
    mode.current = null;
    if (!ctx) return;
    // A hold that never moved → open the menu (transparency / delete),
    // preserving the old long-press affordance.
    if (Math.abs(ctx.lastDy + ctx.scrolled) < 6) {
      setMenu({ x: startX.current, y: startY.current });
    } else if (ctx.to !== ctx.myIdx && onReorder) {
      onReorder(ctx.myIdx, ctx.to);
    }
  }

  function onTouchStart(e) {
    if (e.touches.length !== 1) return;
    startX.current = e.touches[0].clientX;
    startY.current = e.touches[0].clientY;
    startOff.current = offset;
    mode.current = null;
    clearLP();
    lpTimer.current = setTimeout(enterDrag, 450);
  }
  function onTouchMove(e) {
    if (mode.current === 'drag') return; // handled by document listeners
    const t = e.touches[0];
    if (!t) return;
    const dx = t.clientX - startX.current;
    const dy = t.clientY - startY.current;
    if (mode.current === null) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) { mode.current = 'swipe'; clearLP(); }
      else if (Math.abs(dy) > 8) { mode.current = 'scroll'; clearLP(); }
    }
    if (mode.current === 'swipe') {
      setOffset(Math.max(-REVEAL, Math.min(0, startOff.current + dx)));
    }
  }
  function onTouchEnd() {
    clearLP();
    if (mode.current === 'drag') return; // dragEnd (document listener) owns cleanup
    if (mode.current === 'swipe') setOffset(o => (o < -REVEAL / 2 ? -REVEAL : 0));
    mode.current = null;
  }

  // Safety: if this widget unmounts mid-drag, drop the document
  // listeners so they can't fire against a dead node.
  useEffect(() => () => {
    document.removeEventListener('touchmove', dragMove);
    document.removeEventListener('touchend', dragEnd);
    document.removeEventListener('touchcancel', dragEnd);
    clearLP();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Dismiss the long-press menu on any outside tap / scroll.
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const id = setTimeout(() => {
      document.addEventListener('pointerdown', close);
      document.addEventListener('scroll', close, true);
    }, 0);
    return () => {
      clearTimeout(id);
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('scroll', close, true);
    };
  }, [menu]);

  const open = offset < 0;

  return (
    <>
      <div
        ref={rootRef}
        className={`m-widget-swipe${lifted ? ' is-lifted' : ''}`}
        style={{ position: 'relative', overflow: lifted ? 'visible' : 'hidden', borderRadius: 12, zIndex: lifted ? 40 : undefined }}
      >
        {/* Red delete action — only mounted while swiping, so it never
            shows through a transparent widget when closed. */}
        {open && (
          <button
            type="button"
            className="m-widget-delete"
            onClick={() => onRemove(widget.id)}
            aria-label="Delete widget"
            style={{
              position: 'absolute', top: 0, right: 0, bottom: 0, width: REVEAL,
              border: 'none', background: 'rgb(214,69,69)', color: '#fff',
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              gap: 5, fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', letterSpacing: 1.2,
              textTransform: 'uppercase', fontWeight: 700, cursor: 'pointer',
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
            </svg>
            Delete
          </button>
        )}

        {/* Foreground card */}
        <div
          // One element, two consumers. These were two separate `ref`
          // attributes, which JSX resolves to the LAST one — so cardRef
          // was never populated and the long-press lift transform below
          // was a no-op on every mobile widget.
          ref={el => { cardRef.current = el; bodyRef.current = el; }}
          className={`m-widget${transparent ? ' is-transparent' : ''}${lifted ? ' is-lifted' : ''}`}
          style={{
            transform: `translateX(${offset}px)`,
            transition: (mode.current === 'swipe' || lifted) ? 'none' : 'transform .2s ease',
            touchAction: 'pan-y',
            position: 'relative',
          }}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          onTouchCancel={onTouchEnd}
          onClickCapture={e => { if (open) { e.preventDefault(); e.stopPropagation(); setOffset(0); } }}
        >
          <div className="m-widget-head">
            <span className="m-widget-icon m-widget-chip" style={chipStyle}>{meta.svg ? <Icon name={meta.svg} size={16} /> : meta.icon}</span>
            <span className="m-widget-eyebrow">// {meta.eyebrow}</span>
            {P && (
              <button
                type="button"
                className="prime-count"
                onClick={() => setEditing(true)}
                /* The card starts a 450ms hold-to-lift on touchstart;
                   reaching for the chip must open the editor, not pick
                   the card up. */
                onTouchStart={e => e.stopPropagation()}
                onPointerDown={e => e.stopPropagation()}
                aria-label={`Edit which blocks ${P.name} shows`}
              >
                {visibleBlockIds(primeOf(widget), blocksOf(widget), showAccounts).length || PRIMES[primeOf(widget)].def.length} <span aria-hidden="true">▾</span>
              </button>
            )}
          </div>
          {P ? (
            <div className="m-widget-body is-prime">
              <WidgetBoundary name={widget.type}>
              <PrimeFit
                auto
                head={false}
                widget={widget}
                S={S}
                userId={userId}
                onAct={act => {
                  if (act?.kind === 'relapse') update(prev => applyRelapse(prev, act.id, Date.now()));
                  if (act?.kind === 'tick') toggleTrackerToday(update, act.trackerId);
                  if (act?.kind === 'logfood') setFoodMenu(cur => (cur ? null : { rect: act.rect || null }));
                }}
              />
              </WidgetBoundary>
            </div>
          ) : (
            <div className="m-widget-body">
              {/* One widget throwing shows its own "Reload widget" card
                  rather than taking the whole hub down with it. */}
              <WidgetBoundary name={widget.type}>
                {renderBody(widget, meta, S, update, navigate, userId, hasPro)}
              </WidgetBoundary>
            </div>
          )}
        </div>
      </div>

      {/* Long-press menu — transparency toggle + delete */}
      {menu && (
        <div
          className="hub-module-menu"
          style={{ left: Math.min(menu.x, window.innerWidth - 230), top: Math.min(menu.y, window.innerHeight - (P ? 196 : 150)) }}
          onPointerDown={e => e.stopPropagation()}
          role="menu"
        >
          <div className="hub-module-menu-head">{meta.label}</div>
          {P && (
            <button
              type="button"
              className="hub-module-menu-row"
              onClick={() => { setMenu(null); setEditing(true); }}
            >
              <span className="hub-module-menu-label">Edit blocks…</span>
            </button>
          )}
          <button
            type="button"
            className="hub-module-menu-row"
            onClick={() => setTransparent(!transparent)}
            role="menuitemcheckbox"
            aria-checked={transparent}
          >
            <span className="hub-module-menu-label">Transparent background</span>
            <span className={`hub-switch${transparent ? ' is-on' : ''}`} aria-hidden="true">
              <span className="hub-switch-knob" />
            </span>
          </button>
          <button
            type="button"
            className="hub-module-menu-row"
            onClick={() => { setMenu(null); onRemove(widget.id); }}
          >
            <span className="hub-module-menu-label" style={{ color: 'rgb(214,69,69)' }}>Delete widget</span>
          </button>
        </div>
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
            navigate && navigate('diet');
          }}
        />
      )}

      {P && editing && (
        <PrimeEditorSheet
          widget={widget}
          pots={(S.savings || []).map(g => ({ id: g.id, name: g.name }))}
          onSet={ids => patchSelf(w => withBlocks(w, ids))}
          onOpts={(blockId, patch) => patchSelf(w => withBlockOpts(w, blockId, patch))}
          onTitle={t => patchSelf(w => ({ ...w, title: t }))}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}

function renderBody(widget, meta, S, update, navigate, userId, hasPro) {
  if (meta.requires) {
    return (
      <div className="m-widget-stub">
        <div className="m-widget-stub-label">Coming soon</div>
        <div className="m-widget-stub-detail">{meta.requires}</div>
      </div>
    );
  }
  // App presets (FloorplanStudio / …) — render a static brand card
  // straight from the shared config. No state, no fetch.
  const preset = getAppPreset(widget.type);
  if (preset) return <AppPresetBody preset={preset} />;
  // A preset that has been retired since this widget was added. The
  // widget stays in state — it is the user's, and deleting other
  // people's data to tidy a list is not on — but it says what happened
  // rather than sitting there blank under a raw id.
  if (RETIRED_PRESETS[widget.type]) return (
    <div className="m-widget-stub">
      <div className="m-widget-stub-label">No longer available</div>
      <div className="m-widget-stub-detail">
        {RETIRED_PRESETS[widget.type]} has been removed. Long-press this card to delete it.
      </div>
    </div>
  );
  switch (widget.type) {
    case 'trading':     return (TradingBody && tradingWidgetAvailable())
      ? <Suspense fallback={null}><TradingBody compact /></Suspense> : null;
    case 'market':      return <MarketBody S={S} update={update} compact />;
    case 'news':        return <NewsBody S={S} update={update} compact />;
    case 'recent-wins': return <RecentWinsBody S={S} />;
    case 'coin-history':return <CoinHistoryBody S={S} />;
    case 'habits':      return <HabitsBody S={S} update={update} navigate={navigate} />;
    case 'holidays':    return <HolidaysBody S={S} navigate={navigate} />;
    case 'github':      return <GithubBody S={S} meta={meta} />;
    case 'linkedin':    return <LinkedinBody S={S} meta={meta} />;
    case 'vitals':      return <VitalsBody S={S} update={update} picks={widget.picks}
      onSetPicks={p => update(prev => ({ ...prev, mobileWidgets: (prev.mobileWidgets || []).map(w => w.id === widget.id ? { ...w, picks: p } : w) }))} />;
    case 'calories':    return <BurnBody S={S} update={update} userId={userId} />;
    case 'rotation':    return <RotationBody S={S} navigate={navigate} />;
    case 'macros':      return <MacrosBody S={S} userId={userId} navigate={navigate} />;
    case 'body':        return <BodyBody S={S} update={update} navigate={navigate} />;
    case 'subscriptions': return SubscriptionsBody && <Suspense fallback={null}><SubscriptionsBody S={S} navigate={navigate} /></Suspense>;
    case 'goals':       return <GoalsBody S={S} picks={widget.picks} compact navigate={navigate} hasPro={hasPro}
      onSetPicks={p => update(prev => ({ ...prev, mobileWidgets: (prev.mobileWidgets || []).map(w => w.id === widget.id ? { ...w, picks: p } : w) }))} />;
    case 'body-goal':   return <BodyGoalBody S={S} update={update} navigate={navigate} userId={userId} hasPro={hasPro} />;
    case 'savings-pots': return SavingsPotsBody && <Suspense fallback={null}><SavingsPotsBody S={S} count={widget.count || 1} picks={widget.picks} navigate={navigate}
      onSetCount={n => update(prev => ({ ...prev, mobileWidgets: (prev.mobileWidgets || []).map(w => w.id === widget.id ? { ...w, count: n } : w) }))}
      onSetPicks={p => update(prev => ({ ...prev, mobileWidgets: (prev.mobileWidgets || []).map(w => w.id === widget.id ? { ...w, picks: p } : w) }))} /></Suspense>;
    case 'savings-projection': return SavingsProjectionBody && <Suspense fallback={null}><SavingsProjectionBody S={S} navigate={navigate} /></Suspense>;
    default:            return <div className="m-widget-stub-label">Unknown widget type.</div>;
  }
}

// ── Vitals — manual daily log ──
// Three tap-to-log tiles (weight / sleep / resting HR) writing to
// S.vitalsLog = { 'YYYY-MM-DD': { weight, sleep, rhr } }, plus a
// weight sparkline over the last 14 logged entries. A tile shows
// today's value; if today isn't logged yet it falls back to the most
// recent entry, dimmed, so the widget never reads as empty once
// you've logged anything.
function VitalsBody({ S, update, picks, onSetPicks }) {
  const today = getTodayStr();
  const [picking, setPicking] = useState(false);
  const log = S.vitalsLog || {};
  const dates = Object.keys(log).sort();
  const [editing, setEditing] = useState(null); // field key | null
  const [draft, setDraft] = useState('');

  function latest(key) {
    for (let i = dates.length - 1; i >= 0; i--) {
      const v = log[dates[i]]?.[key];
      if (v != null) return { v, date: dates[i] };
    }
    return null;
  }
  function open(field) {
    const cur = log[today]?.[field.key] ?? latest(field.key)?.v;
    setDraft(cur != null ? String(cur) : '');
    setEditing(field.key);
  }
  function save(field) {
    const num = parseFloat(draft);
    setEditing(null);
    if (!Number.isFinite(num) || num <= 0 || num > field.max) return;
    update(prev => ({
      ...prev,
      vitalsLog: {
        ...(prev.vitalsLog || {}),
        [today]: { ...((prev.vitalsLog || {})[today] || {}), [field.key]: num },
      },
    }));
  }

  // Which metrics this widget instance shows. Filtered against what the
  // user's connected devices can actually supply, on every read — see
  // resolvePicks for why picks are not cleaned up on disconnect.
  const shownMetrics = resolvePicks(S, picks);
  const series = metricSeries(S, shownMetrics.map(m => m.key));

  // Weight delta is still called out on its own tile — it is the one
  // metric where the direction matters more than the number.
  const weights = dates.map(d => log[d]?.weight).filter(v => v != null).slice(-14);
  const prevWeight = weights.length >= 2 ? weights[weights.length - 2] : null;
  const delta = prevWeight != null ? weights[weights.length - 1] - prevWeight : null;

  if (picking) {
    const all = metricAvailability(S);
    // Name the device rather than "wearable" (item 126, gap C8); when the
    // log can't say which, name both rather than guess.
    const deviceTag = m => {
      const src = sourceLabel(m, S);
      return src === 'whoop' ? 'WHOOP' : src === 'oura' ? 'Oura' : src === '2 src' ? 'WHOOP + Oura' : 'WHOOP or Oura';
    };
    return (
      <div className="m-vitals is-picking">
        {/* The chip stays, and it toggles. Savings and goals both keep
            theirs while their picker is open; vitals hid it and made the
            chip one-way (setPicking(true)), so Done was the ONLY way back
            to the chart — and Done is the last thing in the flow, so on a
            default-sized card it fell outside an overflow:hidden wrapper
            and took the exit with it. */}
        {onSetPicks && (
          <PickChip n={shownMetrics.length} open onToggle={() => setPicking(false)}
                    label="Back to the chart" />
        )}
        <PickList
          items={all.map(m => ({
            id: m.key,
            name: m.label,
            tag: m.available ? `${m.unit || 'index'} · ${m.src === 'whoop' ? deviceTag(m) : 'logged by hand'}` : m.reason,
            disabled: !m.available,
          }))}
          picked={shownMetrics.map(m => m.key)}
          onToggle={k => {
            const meta = all.find(m => m.key === k);
            if (!meta || !meta.available) return;
            const cur = shownMetrics.map(m => m.key);
            const next = cur.includes(k) ? cur.filter(x => x !== k) : [...cur, k];
            if (next.length) onSetPicks?.(next);
          }}
          onDone={() => setPicking(false)}
          // Empty picks is what "default" IS — resolvePicks falls back to
          // the first three available metrics — so the reset writes [] and
          // the chart goes back to weight / sleep / rest HR.
          onReset={picks && picks.length ? () => onSetPicks?.([]) : null}
          note="Each line is scaled to its own range — the chart shows shape, the tiles show values."
        />
      </div>
    );
  }

  return (
    <div className="m-vitals">
      {onSetPicks && (
        <PickChip n={shownMetrics.length} open={false} onToggle={() => setPicking(true)}
                  label="Choose which vitals to show" />
      )}
      <div className={'m-vitals-tiles' + (onSetPicks ? ' has-chip' : '')}>
        {shownMetrics.map(f => {
          const todayVal = log[today]?.[f.key];
          const fallback = todayVal == null ? latest(f.key) : null;
          const shown = todayVal ?? fallback?.v;
          return editing === f.key ? (
            <div key={f.key} className="m-vitals-tile is-editing">
              <input
                type="number"
                inputMode="decimal"
                step={f.step}
                autoFocus
                value={draft}
                onChange={e => setDraft(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') save(f); if (e.key === 'Escape') setEditing(null); }}
                onBlur={() => save(f)}
                className="m-vitals-input"
                aria-label={`${f.label} in ${f.unit}`}
              />
              <span className="m-vitals-label">{f.unit.toUpperCase()}</span>
            </div>
          ) : (
            <button key={f.key} type="button" className={`m-vitals-tile${todayVal == null && shown != null ? ' is-stale' : ''}`} onClick={() => open(f)}>
              <span className="m-vitals-val">
                {shown != null ? shown : '–'}
                {shown != null && <span className="m-vitals-unit">{f.unit}</span>}
              </span>
              <span className="m-vitals-label" style={{ color: f.color }}>{f.label}</span>
              {f.key === 'weight' && delta != null && todayVal != null && (
                <span className={`m-vitals-delta${delta > 0 ? ' up' : delta < 0 ? ' down' : ''}`}>
                  <Icon name={delta > 0 ? 'arrow-up' : delta < 0 ? 'arrow-down' : 'minus'} size={10} /> {Math.abs(delta).toFixed(1)}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {series.length > 0 && <VitalsSparkline series={series} />}
      <div className="m-vitals-hint">
        {log[today] ? 'Tap a tile to update today’s entry.' : 'Tap a tile to log today.'}
      </div>
    </div>
  );
}

/**
 * Multi-series sparkline.
 *
 * Every series is normalised to ITS OWN min/max, not a shared axis.
 * Weight in kilograms and strain out of 21 have no common scale — one
 * axis would flatten the smaller range into a straight line at the
 * bottom and say nothing. What this chart shows is the SHAPE of each
 * trend against a common time axis, which is the honest thing a
 * 34px-tall sparkline can carry. The tiles above hold the real values.
 *
 * Time is the x axis (not sample index), so two metrics logged on
 * different days still line up with each other.
 */
function VitalsSparkline({ series }) {
  const W = 260, H = 34, PAD = 3;
  const withPoints = (series || []).filter(s => s.points.length >= 2);
  if (!withPoints.length) return null;

  const allT = withPoints.flatMap(s => s.points.map(([t]) => t));
  const t0 = Math.min(...allT), t1 = Math.max(...allT);
  const tSpan = t1 - t0 || 1;

  return (
    <svg className="m-vitals-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      {withPoints.map(s => {
        const vals = s.points.map(([, v]) => v);
        const min = Math.min(...vals), max = Math.max(...vals);
        const span = max - min || 1;
        const d = s.points.map(([t, v], i) => {
          const x = PAD + ((t - t0) / tSpan) * (W - PAD * 2);
          const y = PAD + (1 - (v - min) / span) * (H - PAD * 2);
          return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
        }).join(' ');
        return <path key={s.key} d={d} fill="none" stroke={s.color} strokeWidth="1.6"
                     strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />;
      })}
    </svg>
  );
}

// Today's macros + summary come from lib/diet/daySummary — one cached
// request shared by these widgets and the Nutrition prime.

// ── Calories Burned — Phase 1 (docs/FEATURES.md) ──
function BurnBody({ S, update, userId }) {
  const today = getTodayStr();
  const { summary } = useDaySummary(userId);
  const profile = S.burnProfile;
  const weight = currentWeightKg(S);
  const [form, setForm] = useState({ heightCm: '', age: '', sex: 'male', weightKg: '' });
  const [adding, setAdding] = useState(false);
  const [act, setAct] = useState({ key: 'weights', mins: '45' });

  // One-time setup — height/age/sex (+ weight only if Vitals has none).
  if (!profile?.heightCm) {
    const needWeight = weight == null;
    const canSave = form.heightCm && form.age && (!needWeight || form.weightKg);
    return (
      <div className="m-burn-setup">
        <div className="m-burn-setup-title">Set up your burn profile</div>
        <div className="m-burn-setup-row">
          <input type="number" inputMode="numeric" placeholder="Height cm" value={form.heightCm} onChange={e => setForm(f => ({ ...f, heightCm: e.target.value }))} />
          <input type="number" inputMode="numeric" placeholder="Age" value={form.age} onChange={e => setForm(f => ({ ...f, age: e.target.value }))} />
          <select value={form.sex} onChange={e => setForm(f => ({ ...f, sex: e.target.value }))}>
            <option value="male">Male</option>
            <option value="female">Female</option>
          </select>
        </div>
        {needWeight && (
          <div className="m-burn-setup-row">
            <input type="number" inputMode="decimal" placeholder="Weight kg (or log it in Vitals)" value={form.weightKg} onChange={e => setForm(f => ({ ...f, weightKg: e.target.value }))} />
          </div>
        )}
        <button
          type="button" className="m-burn-btn" disabled={!canSave}
          onClick={() => update(prev => ({
            ...prev,
            burnProfile: {
              heightCm: parseFloat(form.heightCm),
              age: parseInt(form.age),
              sex: form.sex,
              ...(form.weightKg ? { weightKg: parseFloat(form.weightKg) } : {}),
            },
          }))}
        >Save profile</button>
        <div className="m-burn-note">Used for your resting-burn estimate (Mifflin-St Jeor). Weight follows your Vitals log automatically.</div>
      </div>
    );
  }

  // When WHOOP has synced a measured all-day burn we show that as the
  // headline (matching the WHOOP app), and net = eaten − all-day burn.
  // Otherwise it's the activity-only estimate (exercise + steps), with
  // resting shown as an info line only (owner call).
  const { bmr, activity, whoopTotal } = dayBurn(S, today);
  const burned = whoopTotal != null ? whoopTotal : activity;
  const fromWhoop = whoopTotal != null;
  const eaten = summary?.calories ?? null;
  const net = eaten != null ? Math.round(eaten - burned) : null;
  const acts = S.burnLog?.[today] || [];

  function addActivity() {
    const preset = ACTIVITIES.find(a => a.key === act.key);
    const amount = parseInt(act.mins);
    if (!preset || !amount || amount <= 0 || !weight) return;
    const isSteps = preset.key === 'steps';
    const kcal = isSteps ? stepsKcal(amount, weight) : activityKcal(preset.met, weight, amount);
    const label = isSteps ? `${amount.toLocaleString()} steps` : `${preset.label} ${amount}m`;
    update(prev => ({
      ...prev,
      burnLog: {
        ...(prev.burnLog || {}),
        [today]: [...((prev.burnLog || {})[today] || []), { id: 'a' + Date.now(), label, kcal }],
      },
    }));
    setAdding(false);
  }
  function removeActivity(id) {
    update(prev => ({
      ...prev,
      burnLog: { ...(prev.burnLog || {}), [today]: ((prev.burnLog || {})[today] || []).filter(a => a.id !== id) },
    }));
  }

  return (
    <div className="m-burn">
      <div className="m-burn-hero">
        <span className="m-burn-total">{burned.toLocaleString()}</span>
        <span className="m-burn-unit">kcal burned today{fromWhoop && <span className="m-burn-whoop"> · WHOOP</span>}</span>
      </div>
      <div className="m-burn-split">
        {net != null && (
          <span className={net > 0 ? 'is-surplus' : 'is-deficit'}>
            {`net ${net.toLocaleString()} kcal`}
          </span>
        )}
        <span>{fromWhoop ? 'Measured all-day (incl. resting)' : `Resting est. ${bmr?.toLocaleString() ?? '–'} (info only)`}</span>
      </div>
      {acts.length > 0 && (
        <ul className="m-burn-acts">
          {acts.map(a => (
            <li key={a.id}>
              <span>{a.label}</span>
              <span className="m-burn-act-kcal">{a.kcal} kcal</span>
              <button type="button" onClick={() => removeActivity(a.id)} aria-label={`Remove ${a.label}`}><Icon name="x" size={12} /></button>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <div className="m-burn-setup-row">
          <select value={act.key} onChange={e => setAct(a => ({ ...a, key: e.target.value }))}>
            {ACTIVITIES.map(a => <option key={a.key} value={a.key}>{a.label}</option>)}
          </select>
          <input type="number" inputMode="numeric" placeholder={act.key === 'steps' ? 'steps' : 'min'} value={act.mins} onChange={e => setAct(a => ({ ...a, mins: e.target.value }))} style={{ width: act.key === 'steps' ? 84 : 64 }} />
          <button type="button" className="m-burn-btn" onClick={addActivity}>Add</button>
        </div>
      ) : (
        <button type="button" className="m-burn-add" onClick={() => setAdding(true)}><span style={{display:'inline-flex',alignItems:'center',gap:5}}><Icon name="plus" size={13} /> Add activity</span></button>
      )}
    </div>
  );
}

// ── Macros — % rings, burn-aware calorie ring (owner idea) ──
function MacroRing({ label, consumed, goal, color, size = 52 }) {
  const R = (size - 8) / 2, C = 2 * Math.PI * R, c = size / 2;
  const pct = goal > 0 ? Math.min(1, consumed / goal) : 0;
  const boot = useBootFill();
  const over = goal > 0 && consumed > goal;
  return (
    <div className="m-macro-ring" style={{ width: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={c} cy={c} r={R} fill="none" stroke="rgba(255,255,255,.10)" strokeWidth="4" />
        {pct > 0 && (
          <circle cx={c} cy={c} r={R} fill="none" stroke={over ? 'var(--gold, #d4a017)' : color} strokeWidth="4"
            strokeDasharray={`${(pct * boot * C).toFixed(1)} ${C.toFixed(1)}`} strokeLinecap="round"
            transform={`rotate(-90 ${c} ${c})`} />
        )}
      </svg>
      <span className="m-macro-ring-pct">{goal > 0 ? Math.round((consumed / goal) * 100) + '%' : '–'}</span>
      <span className="m-macro-ring-label">{label}</span>
    </div>
  );
}

function MacrosBody({ S, userId, navigate }) {
  const boot = useBootFill();
  const today = getTodayStr();
  const { macros, summary, loaded } = useDaySummary(userId);
  // The plan, when it applies. Owner-only and inactive for everyone
  // else, so every read below falls back to the macro's own goal.
  const plan = planDayFor(today, S);
  if (!userId) return <div className="m-widget-empty">Sign in to see your macros.</div>;
  if (!loaded) return <div className="m-widget-empty">Loading macros…</div>;
  if (!macros.length) return <div className="m-widget-empty">Set up macros in Track → Daily Macros first.</div>;

  const byName = n => macros.find(m => m.name === n);
  const goalOf = m => (m ? (planGoalFor(plan, m.name) ?? m.daily_goal) : 0);
  const calGoal = goalOf(byName('Calories')) || 2000;
  const eaten = summary?.calories || 0;
  // Use the SAME burn figure the Calories Burned widget shows so the two
  // never disagree: WHOOP's measured all-day total when present, else the
  // activity-only estimate (exercise + steps). net = eaten − burned.
  const { activity, whoopTotal } = dayBurn(S, today);
  const burned = whoopTotal != null ? whoopTotal : activity;
  const net = Math.round(eaten - burned);

  // Calorie ring: eaten arc in the accent; the leading portion that
  // burn cancels out re-painted in teal, so net intake reads visually.
  const R = 30, C = 2 * Math.PI * R;
  const eatenPct = Math.min(1, eaten / calGoal);
  const burnedPct = Math.min(eatenPct, burned / calGoal);
  const BURN_COLOR = '#12a5a5';

  const rings = [
    { name: 'Protein', field: 'protein_g' },
    { name: 'Carbs',   field: 'carbs_g'  },
    { name: 'Fat',     field: 'fat_g'    },
  ].map(r => {
    const m = byName(r.name);
    return m ? { label: r.name, consumed: Number(summary?.[r.field] || 0), goal: goalOf(m) || 0, color: m.color || 'var(--em)' } : null;
  }).filter(Boolean);

  return (
    /* 'diet' rather than 'track': the macro rings mean "take me to my
       food log", and landing on Track's Trackers tab made that a second
       click every single time. */
    <div className="m-macros m-widget-clickable" onClick={() => navigate && navigate('diet')} role="link" tabIndex={0}>
      {/* Where today's numbers come from. Without it a target that moves
          with the rota looks like the widget changing its mind. */}
      {plan.active && (
        <div className="m-macros-plan">
          <span className="m-macros-plan-badge">{planBadge(plan)}</span>
          {plan.targets.kcalDelta !== 0 && (
            <span className={'m-macros-plan-d' + (plan.targets.kcalDelta > 0 ? ' is-up' : ' is-down')}>
              {plan.targets.kcalDelta > 0 ? '+' : '\u2212'}{Math.abs(plan.targets.kcalDelta)}
            </span>
          )}
        </div>
      )}
      <div className="m-macros-cal">
        <div className="m-macros-cal-ring">
          <svg width="76" height="76" viewBox="0 0 76 76" aria-hidden="true">
            <circle cx="38" cy="38" r={R} fill="none" stroke="rgba(255,255,255,.10)" strokeWidth="5" />
            {eatenPct > 0 && (
              <circle cx="38" cy="38" r={R} fill="none" stroke="var(--em)" strokeWidth="5"
                strokeDasharray={`${(eatenPct * boot * C).toFixed(1)} ${C.toFixed(1)}`} strokeLinecap="round"
                transform="rotate(-90 38 38)" />
            )}
            {burnedPct > 0 && (
              <circle cx="38" cy="38" r={R} fill="none" stroke={BURN_COLOR} strokeWidth="5"
                strokeDasharray={`${(burnedPct * boot * C).toFixed(1)} ${C.toFixed(1)}`} strokeLinecap="round"
                transform="rotate(-90 38 38)" opacity="0.9" />
            )}
          </svg>
          <div className="m-macros-cal-center">
            <span className="m-macros-net">{net.toLocaleString()}</span>
            <span className="m-macros-net-label">net</span>
          </div>
        </div>
        <div className="m-macros-cal-legend">
          <div><i style={{ background: 'var(--em)' }} /> eaten {Math.round(eaten).toLocaleString()}</div>
          <div><i style={{ background: BURN_COLOR }} /> burned {Math.round(burned).toLocaleString()}</div>
          <div className="m-macros-goal">goal {calGoal.toLocaleString()} kcal</div>
        </div>
      </div>
      <div className="m-macros-rings">
        {rings.map(r => <MacroRing key={r.label} {...r} />)}
      </div>
      {/* Quick log — jumps straight into the food search on Track.
          NutritionSection reads the flag on mount and opens the sheet. */}
      <button
        type="button"
        className="m-macros-quicklog"
        onClick={e => {
          e.stopPropagation();
          try { sessionStorage.setItem('vb_quicklog_food', '1'); } catch { /* ignore */ }
          navigate && navigate('diet');
        }}
      ><span style={{display:'inline-flex',alignItems:'center',gap:5}}><Icon name="plus" size={13} /> Log food</span></button>
    </div>
  );
}

// ── Recent wins (last 3 completed achievements) ──
function RecentWinsBody({ S }) {
  const wins = (S.achievements || [])
    .filter(a => a.completed)
    .slice(-3)
    .reverse();
  if (!wins.length) {
    return <div className="m-widget-empty">No completed achievements yet — tap the ★ on any node to mark complete.</div>;
  }
  return (
    <ul className="m-widget-list">
      {wins.map(a => (
        <li key={a.id} className="m-widget-list-row">
          <span className="m-widget-list-icon">{a.icon || '✨'}</span>
          <span className="m-widget-list-name">{a.name}</span>
          {a.coins > 0 && <span className="m-widget-list-meta">+{a.coins} ⬡</span>}
        </li>
      ))}
    </ul>
  );
}

// ── Habits — longest-running first, with live streak timers ──
function fmtElapsed(ms) {
  if (ms < 0) ms = 0;
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${sec}s`;
  if (m > 0) return `${m}m ${sec}s`;
  return `${sec}s`;
}
// Progress toward the next un-reached milestone (or the last one once
// all are hit). Returns { pct, label }.
function habitProgress(h, elapsed) {
  const ms = (h.milestones || []).slice().sort((a, b) => a.duration - b.duration);
  if (!ms.length) return { pct: 0, label: null };
  const next = ms.find(m => m.duration > elapsed);
  const target = next ? next.duration : ms[ms.length - 1].duration;
  const pct = Math.max(0, Math.min(100, target ? (elapsed / target) * 100 : 100));
  return { pct, label: next ? next.label : 'All milestones hit' };
}
function HabitsBody({ S, update, navigate }) {
  const boot = useBootFill();
  const go = () => navigate && navigate('habits');
  // Tick once a second so the timers + bars stay live.
  const [, setTick] = useState(0);
  /* Which habit is mid-confirm. A relapse restarts a timer somebody may
     have been watching for months and re-arms the milestones that pay
     for it — one-way, both of them — so it asks. Two taps on the card
     still beats a page change and a modal, which is the point. */
  const [arming, setArming] = useState(null);
  useEffect(() => {
    const id = setInterval(() => setTick(t => t + 1), 1000);
    return () => clearInterval(id);
  }, []);
  // Nobody leaves a half-pressed button lying around on purpose.
  useEffect(() => {
    if (!arming) return undefined;
    const id = setTimeout(() => setArming(null), 4000);
    return () => clearTimeout(id);
  }, [arming]);
  const habits = (S.habits || [])
    .filter(h => h.startTime)
    .slice()
    .sort((a, b) => a.startTime - b.startTime) // oldest start = longest running
    .slice(0, 4);
  if (!habits.length) {
    return <div className="m-widget-empty">No habits yet — add one in Habits to see live streak timers here.</div>;
  }
  const now = Date.now();
  return (
    <ul className="m-widget-list m-widget-habits">
      {habits.map(h => {
        const elapsed = habitElapsed(h, now);
        const { pct, label } = habitProgress(h, elapsed);
        const cut = isCut(h);
        const strikes = strikeState(h, now);
        const struckCls = cut ? (cutCurrent(h, now).state === 'over' ? ' is-maxed' : '') : strikes.state === 'struck' ? ' is-struck' : strikes.state === 'maxed' ? ' is-maxed' : '';
        return (
          <li key={h.id} className="m-widget-habit m-widget-clickable" onClick={go}>
            <div className="m-widget-habit-top">
              <span className="m-widget-habit-name">{h.name}</span>
              <span className={`m-widget-habit-time${struckCls}`}>{cut ? cutHeadline(h, now) : fmtElapsed(elapsed)}</span>
              {/* stopPropagation, not preventDefault: the whole row is a
                  shortcut to the Habits page, and relapsing should not
                  also navigate away from the thing you just did. */}
              <button
                type="button"
                className={`m-habit-relapse${arming === h.id ? ' is-arming' : ''}`}
                onClick={e => {
                  e.stopPropagation();
                  if (arming !== h.id) { setArming(h.id); return; }
                  setArming(null);
                  update(prev => applyRelapse(prev, h.id, Date.now()));
                }}
                title={arming === h.id ? 'Tap again to log it' : cut ? 'Log today against the budget' : 'Log a relapse, now'}
                aria-label={arming === h.id ? `Confirm for ${h.name}` : cut ? `Log today for ${h.name}` : `Log a relapse for ${h.name}`}
              >
                {arming === h.id ? 'Sure?' : cut ? <Icon name="plus" size={12} /> : <Icon name="rotate-ccw" size={12} />}
              </button>
            </div>
            <div className="m-widget-habit-bar"><div className="m-widget-habit-fill" style={{ width: `${pct * boot}%` }} /></div>
            {label && <div className="m-widget-habit-next">{label}</div>}
          </li>
        );
      })}
    </ul>
  );
}

// ── Holidays — closest upcoming trips first ──
function HolidaysBody({ S, navigate }) {
  const go = () => navigate && navigate('holiday');
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const trips = (S.holidays || [])
    .filter(h => h.status !== 'completed')
    .map(h => {
      let dep = null;
      if (h.from) { dep = new Date(h.from); dep.setHours(0, 0, 0, 0); }
      return { h, dep };
    })
    .filter(x => !x.dep || x.dep >= today) // upcoming or undated
    .sort((a, b) => {
      if (!a.dep) return 1;
      if (!b.dep) return -1;
      return a.dep - b.dep;
    })
    .slice(0, 4);
  if (!trips.length) {
    return <div className="m-widget-empty">No upcoming trips — plan one in Holidays.</div>;
  }
  return (
    <ul className="m-widget-list m-widget-trips">
      {trips.map(({ h, dep }) => {
        const days = dep ? Math.round((dep - today) / 86400000) : null;
        const label = days == null ? 'TBC'
          : days === 0 ? 'Today'
          : days === 1 ? 'Tomorrow'
          : `${days}d`;
        return (
          <li
            key={h.id}
            className={`m-widget-trip m-widget-clickable${h.imageUrl ? ' has-img' : ''}`}
            style={h.imageUrl ? { backgroundImage: `url(${h.imageUrl})` } : undefined}
            onClick={go}
          >
            <span className="m-widget-trip-name">{h.dest || 'Trip'}</span>
            <span className="m-widget-trip-when">{label}</span>
          </li>
        );
      })}
    </ul>
  );
}

// ── Coin history (last 5 entries) ──
function CoinHistoryBody({ S }) {
  const history = (S.coinHistory || []).slice(0, 5);
  const balance = S.coins || 0;
  if (!history.length) {
    return (
      <div className="m-widget-coins">
        <div className="m-widget-coins-balance">{balance}</div>
        <div className="m-widget-coins-label">Total coins · no activity yet</div>
      </div>
    );
  }
  return (
    <div>
      <div className="m-widget-coins-balance" style={{ marginBottom: 8 }}>{balance}</div>
      <ul className="m-widget-list">
        {history.map((h, i) => (
          <li key={i} className="m-widget-list-row">
            <span className={`m-widget-list-amount ${h.amount > 0 ? 'pos' : 'neg'}`}>
              {h.amount > 0 ? '+' : ''}{h.amount}
            </span>
            <span className="m-widget-list-name">{h.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── Brand-link widgets (mobile parity for desktop hub) ──
//
// Each one reads from existing state — we don't fetch on mobile, just
// surface what's already cached/configured on the desktop hub. That
// keeps the mobile widgets zero-failure (nothing new to go wrong).
// Setup happens on desktop; mobile mirrors it for at-a-glance use.

function BrandCard({ title, host, openHref, accent, info }) {
  return (
    <div className="m-widget-brand">
      <div className="m-widget-brand-head">
        <div className="m-widget-brand-title">{title}</div>
        <div className="m-widget-brand-host">{host}</div>
      </div>
      {info && <div className="m-widget-brand-info">{info}</div>}
      {openHref && (
        <a
          className="m-widget-brand-open"
          href={openHref}
          target="_blank"
          rel="noreferrer"
          style={accent ? { color: accent, borderColor: accent + '55' } : undefined}
        ><span style={{display:'inline-flex',alignItems:'center',gap:4}}>Open <Icon name="external-link" size={11} /></span></a>
      )}
    </div>
  );
}

// App preset card. When preset.live === true and a URL is set, fetch
// a richer preview (og image + scraped title/description) via the
// shared appPreview cache. Falls back to the static brand card if
// nothing came back (offline / autofill function down / preset.live
// false).
function AppPresetBody({ preset }) {
  const host = preset.url ? preset.url.replace(/^https?:\/\//, '').replace(/\/$/, '') : '';
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    if (!preset.live || !preset.url) { setPreview(null); return; }
    let cancelled = false;
    fetchAppPreview(preset.url).then(p => { if (!cancelled) setPreview(p || {}); });
    return () => { cancelled = true; };
  }, [preset.live, preset.url]);

  const hasImage = !!(preview && preview.imageUrl);
  const snippet  = (preview && (preview.notes || preview.name)) || preset.tagline;

  if (!preset.live) {
    return (
      <BrandCard
        title={preset.name}
        host={host}
        openHref={preset.url}
        accent={preset.color}
        info={preset.tagline ? <div className="m-widget-brand-note">{preset.tagline}</div> : null}
      />
    );
  }

  return (
    <div className="m-widget-brand m-widget-brand-live">
      {hasImage && (
        <a href={preset.url} target="_blank" rel="noreferrer" className="m-widget-brand-hero">
          <img src={preview.imageUrl} alt="" loading="lazy"
            onError={e => { e.target.style.display = 'none'; }} />
        </a>
      )}
      <div className="m-widget-brand-head">
        <div className="m-widget-brand-title">{preset.name}</div>
        <div className="m-widget-brand-host">{host}</div>
      </div>
      {snippet && <div className="m-widget-brand-note">{snippet}</div>}
      <a
        className="m-widget-brand-open"
        href={preset.url}
        target="_blank"
        rel="noreferrer"
        style={preset.color ? { color: preset.color, borderColor: preset.color + '55' } : undefined}
      ><span style={{display:'inline-flex',alignItems:'center',gap:4}}>Open <Icon name="external-link" size={11} /></span></a>
    </div>
  );
}

function GithubBody({ S, meta }) {
  // First link with a ghUser; falls back to a setup hint.
  const ghLink = (S.links || []).find(l => l.ghUser);
  if (!ghLink) {
    return (
      <div className="m-widget-empty">
        Add a GitHub link on the desktop hub to surface stats here.
      </div>
    );
  }
  const cached = (S.ghCache || {})[ghLink.ghUser];
  return (
    <BrandCard
      title="GitHub"
      host={`github.com/${ghLink.ghUser}`}
      openHref={ghLink.url}
      accent={meta.accent}
      info={cached?.user ? (
        <div className="m-widget-stat-row">
          <div className="m-widget-stat"><div className="m-widget-stat-val">{cached.user.public_repos}</div><div className="m-widget-stat-lbl">Repos</div></div>
          <div className="m-widget-stat"><div className="m-widget-stat-val">{cached.user.followers}</div><div className="m-widget-stat-lbl">Followers</div></div>
          <div className="m-widget-stat"><div className="m-widget-stat-val">{cached.user.following}</div><div className="m-widget-stat-lbl">Following</div></div>
        </div>
      ) : (
        <div className="m-widget-empty">No stats cached yet — open the desktop hub once to populate.</div>
      )}
    />
  );
}

function LinkedinBody({ S, meta }) {
  // First link whose host contains "linkedin"; setup hint otherwise.
  const link = (S.links || []).find(l => /linkedin\.com/i.test(l.url || ''));
  if (!link) {
    return (
      <div className="m-widget-empty">
        Add a LinkedIn link on the desktop hub to surface it here.
      </div>
    );
  }
  const host = link.url.replace(/^https?:\/\//, '').split('/').slice(0, 2).join('/');
  return (
    <BrandCard
      title={link.name || 'LinkedIn'}
      host={host}
      openHref={link.url}
      accent={meta.accent}
      info={link.notes ? <div className="m-widget-brand-note">{link.notes}</div> : null}
    />
  );
}

// Bodies shared with the desktop hub canvas (HubSection mounts them
// as React islands inside the imperative widget shells).
export { WIDGET_META, VitalsBody, BurnBody, MacrosBody };
