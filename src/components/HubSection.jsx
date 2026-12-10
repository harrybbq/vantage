import { useEffect, useRef, useCallback, useState, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import WidgetBoundary from './WidgetBoundary';
import { readPhotoFile } from '../lib/image/compress';
import { motion } from 'framer-motion';
import { VitalsBody, BurnBody, MacrosBody } from './mobile/MobileWidget';
import { BodyBody } from './widgets/LifeWidgets';
import { SavingsPotsBody, SavingsProjectionBody, SubscriptionsBody } from './savings/lazy';
import { useMoney } from '../lib/money/MoneyContext';
import { isMoneyWidget } from '../lib/money/gate';
import { GoalsBody, BodyGoalBody } from './widgets/GoalsWidget';
import { RotationBody } from './widgets/RotationWidget';
import { tradingWidgetAvailable, TRADING_WIDGET_BUILD_EXCLUDED } from '../lib/trading/enabled';
import { isRetiredWidget } from '../lib/widgets/retired';
import { apiFetch } from '../lib/authFetch';
import { applyRelapse } from '../lib/habits/relapse';
import { toggleTrackerToday } from '../lib/trackers/tickEffects';
import MarketBody from './widgets/MarketWidget';
import NewsBody from './widgets/NewsWidget';
import { reflow, MIN_W, MIN_H, SNAP_GAP as REFLOW_GAP } from '../lib/hub/reflow';
import { rescaleLayout, rebaseLayout } from '../lib/hub/rescale';
import { observeShape } from '../lib/hub/shape';
import { matchEdge } from '../lib/hub/edgeMatch';
import { primeOf, withBlocks, withBlockOpts } from '../lib/hub/primeBlocks';
import { PrimeFit } from './widgets/prime/PrimeCard';
import { PrimeEditorPopover } from './widgets/prime/PrimeEditor';
import QuickFoodMenu from './widgets/prime/QuickFoodMenu';
const TradingBody = TRADING_WIDGET_BUILD_EXCLUDED ? null : lazy(() => import('./widgets/TradingWidget'));
import { timeAgo } from '../utils/helpers';
import AiCoachWidget from './AiCoachWidget';
import CoachBriefPanel from './CoachBriefPanel';
import QuickLog from './QuickLog';
import HubOsLayout from './HubOsLayout';
import FriendsRail from './friends/FriendsRail';
import RatingsPanel from './RatingsPanel';
import { ovrTier } from '../lib/ratings/tiers';
import { useSubscriptionContext } from '../context/SubscriptionContext';
import { isOsLayoutTheme, resolveEffectiveTheme } from './SettingsSection';
import { useHubModuleMenu } from './HubModuleMenu';
import { APP_PRESETS } from '../data/appPresets';
import { fetchAppPreview } from '../lib/appPreview';
import { strikeState } from '../lib/habits/strikes';
import { isCut, current as cutCurrent } from '../lib/habits/cutdown';
import { habitElapsed, cutHeadline } from '../lib/habits/progress';
import Icon from './Icon';
import { useOwnHandle } from '../hooks/useOwnHandle';

// ── GitHub helpers ──
async function fetchGitHub(username, cache) {
  if (cache[username]) return cache[username];
  try {
    const [userRes, reposRes] = await Promise.all([
      // Encoded: the username is typed by the user, and a raw `../` or
      // `?` in it would point the request somewhere else on the API.
      fetch(`https://api.github.com/users/${encodeURIComponent(username)}`),
      fetch(`https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=updated&per_page=5`),
    ]);
    const user = await userRes.json();
    const repos = await reposRes.json();
    return { user, repos: Array.isArray(repos) ? repos : [] };
  } catch { return null; }
}

// ── Hub content widgets (Habits / Holidays) — imperative HTML ──
function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
/** Only ever emit http(s) into an href — escaping can't stop a
 *  `javascript:` URL, it just stops the attribute being broken out of. */
function safeUrl(u) {
  const v = String(u == null ? '' : u).trim();
  return /^https?:\/\//i.test(v) ? escapeHtml(v) : '#';
}
function fmtHabitElapsed(ms) {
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
function habitTarget(h, elapsed) {
  const ms = (h.milestones || []).slice().sort((a, b) => a.duration - b.duration);
  const next = ms.find(m => m.duration > elapsed);
  const target = next ? next.duration : (ms.length ? ms[ms.length - 1].duration : elapsed || 1);
  return { target, next };
}
function habitsWidgetHtml(S) {
  const habits = (S.habits || []).filter(h => h.startTime).slice()
    .sort((a, b) => a.startTime - b.startTime).slice(0, 5); // oldest = longest running
  if (!habits.length) return '<div class="hub-widget-empty">No habits yet — add one in Habits.</div>';
  const now = Date.now();
  return habits.map(h => {
    const elapsed = habitElapsed(h, now);
    const { target, next } = habitTarget(h, elapsed);
    const pct = Math.max(0, Math.min(100, target ? (elapsed / target) * 100 : 100));
    const cut = isCut(h);
    const strikes = strikeState(h, now);
    const struckCls = cut ? (cutCurrent(h, now).state === 'over' ? ' is-maxed' : '') : strikes.state === 'struck' ? ' is-struck' : strikes.state === 'maxed' ? ' is-maxed' : '';
    // On a Cut-down habit the quick button logs today against the budget.
    const act = cut ? 'Log today against the budget' : 'Log a relapse, now';
    return `<div class="hub-habit hub-row-go" data-go-to="habits" role="link" tabindex="0">
      <div class="hub-habit-top"><span class="hub-habit-name">${escapeHtml(h.name)}</span><span class="hub-habit-time${struckCls}" data-habit-timer="${escapeHtml(h.id)}">${cut ? cutHeadline(h, now) : fmtHabitElapsed(elapsed)}</span><button type="button" class="hub-habit-relapse" data-habit-relapse="${escapeHtml(h.id)}" title="${act}" aria-label="${act}: ${escapeHtml(h.name)}">${cut ? '+' : '↻'}</button></div>
      <div class="hub-habit-bar"><div class="hub-habit-fill" data-habit-bar="${escapeHtml(h.id)}" style="width:${pct}%"></div></div>
      ${next ? `<div class="hub-habit-next">${escapeHtml(next.label || '')}</div>` : ''}
    </div>`;
  }).join('');
}
function holidaysWidgetHtml(S) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const trips = (S.holidays || []).filter(h => h.status !== 'completed').map(h => {
    let dep = null;
    if (h.from) { dep = new Date(h.from); dep.setHours(0, 0, 0, 0); }
    return { h, dep };
  }).filter(x => !x.dep || x.dep >= today)
    .sort((a, b) => { if (!a.dep) return 1; if (!b.dep) return -1; return a.dep - b.dep; })
    .slice(0, 5);
  if (!trips.length) return '<div class="hub-widget-empty">No upcoming trips — plan one in Holidays.</div>';
  return trips.map(({ h, dep }) => {
    const days = dep ? Math.round((dep - today) / 86400000) : null;
    const label = days == null ? 'TBC' : days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `${days}d`;
    const img = h.imageUrl ? ` style="background-image:url(&quot;${escapeHtml(h.imageUrl)}&quot;)"` : '';
    return `<div class="hub-trip hub-row-go${h.imageUrl ? ' has-img' : ''}" data-go-to="holiday" role="link" tabindex="0"${img}><span class="hub-trip-name">${escapeHtml(h.dest || 'Trip')}</span><span class="hub-trip-when">${label}</span></div>`;
  }).join('');
}

// ── Widget canvas (DOM-based dragging) ──
const SNAP_GAP = 12;
function rectsIntersect(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

// ── Canvas height ──
// Absolutely-positioned widgets contribute nothing to their parent's
// height, so the plane stopped dead at its min-height and anything
// dragged or grown past that hung over whatever followed on the page.
// Re-measure the lowest widget whenever one moves and push the floor
// down to meet it — the plane then extends south for as long as the
// user keeps going, the same way the achievement board does.
const CANVAS_PAD = 48;
function canvasFloor() {
  return Math.max(420, (typeof window !== 'undefined' ? window.innerHeight : 900) - 180);
}
function growCanvas(canvas) {
  if (!canvas || canvas.style.display === 'grid') return;
  let bottom = 0;
  canvas.querySelectorAll('.widget-wrapper').forEach(w => {
    const b = w.offsetTop + w.offsetHeight;
    if (b > bottom) bottom = b;
  });
  canvas.style.minHeight = Math.max(canvasFloor(), bottom + CANVAS_PAD) + 'px';
}

// Column count for the free-position canvas. Deliberately the same
// breakpoints as the `#widgetCanvas` container queries in index.css, so
// a widget added in snap mode and one auto-placed here land in the same
// number of columns.
const AUTO_GAP = 14;
function autoCols(cw) {
  return cw > 660 ? 3 : cw > 430 ? 2 : 1;
}

// ── Layout grid ───────────────────────────────────────────────────────
// Widget geometry is stored in pixels and always has been. Rather than
// migrate that (a rewrite of every user's widgetPositions/widgetSizes,
// which is exactly the class of change that must not go near live data),
// the grid is applied as a SNAP: drag or resize a widget and it lands on
// a column boundary. Nothing is rewritten until the user moves something,
// and a hub nobody touches keeps its pixels forever.
//
// Twelve columns because it divides by 2, 3, 4 and 6 — halves, thirds
// and quarters all land on real boundaries, which is what makes a hub
// look composed rather than merely tidy.
export const GRID_COLS = 12;
export const GRID_ROW_H = 78;

/** Column pitch in px, gap included. */
function colPitch(canvasW) {
  return (canvasW + AUTO_GAP) / GRID_COLS;
}
const rowPitch = () => GRID_ROW_H + AUTO_GAP;

/** Nearest grid rect for a pixel rect. Spans are clamped to >= 1. */
export function snapToGrid({ x, y, w, h }, canvasW, { minW = 0, minH = 0, floorX = false, floorY = false } = {}) {
  const cp = colPitch(canvasW);
  const rp = rowPitch();
  // Span first, then origin, so a widget never snaps to a width that
  // pushes its right edge off the canvas.
  //
  // floorX / floorY round that axis's span DOWN instead of to the
  // nearest. They are the fallback when the nearest snap would overlap a
  // neighbour: a rect no larger on an axis, starting no earlier, cannot
  // collide with anything the un-snapped one already cleared. Kept per
  // axis so a horizontal drag never costs the widget its height.
  const rx = floorX ? Math.floor : Math.round;
  const ry = floorY ? Math.floor : Math.round;
  const cols = Math.max(1, Math.min(GRID_COLS, rx((w + AUTO_GAP) / cp)));
  const rows = Math.max(1, ry((h + AUTO_GAP) / rp));
  const col = Math.max(0, Math.min(GRID_COLS - cols, floorX ? Math.ceil(x / cp) : Math.round(x / cp)));
  const row = Math.max(0, floorY ? Math.ceil(y / rp) : Math.round(y / rp));
  return {
    x: Math.round(col * cp),
    y: row * rp,
    w: Math.max(minW, Math.round(cols * cp - AUTO_GAP)),
    h: Math.max(minH, rows * rp - AUTO_GAP),
    cols, rows,
  };
}

/**
 * Would this snapped rect land on top of another widget?
 *
 * Snapping happens after the gesture, by which point snap mode has
 * already pushed and shrunk the neighbours into a valid arrangement.
 * Nudging the widget up to half a column afterwards could undo that and
 * park it on top of something — quietly breaking the one guarantee snap
 * mode makes. When the snapped rect doesn't fit, the un-snapped
 * geometry stands: a widget a few pixels off the grid is a cosmetic
 * flaw, one overlapping its neighbour is a broken feature.
 */
function gridFits(wrapper, rect) {
  const canvas = wrapper.parentElement;
  if (!canvas) return true;
  const me = { x: rect.x, y: rect.y, w: rect.w, h: rect.h };
  for (const other of canvas.querySelectorAll('.widget-wrapper')) {
    if (other === wrapper) continue;
    const o = { x: other.offsetLeft, y: other.offsetTop, w: other.offsetWidth, h: other.offsetHeight };
    if (rectsIntersect(me, o)) return false;
  }
  return true;
}

/**
 * The grid rect to actually use: nearest if it fits, otherwise the
 * shrink-to-fit one, otherwise none.
 *
 * With snap mode on, the nearest rect is often rejected — the reflow has
 * already packed the neighbours tight, so rounding up half a column
 * lands on one. Falling straight through to "no snap" meant alignment
 * almost never applied for exactly the users who care about it most.
 * The floored rect is never larger and never starts earlier, so if the
 * gesture itself was legal, this is too.
 */
function bestSnap(wrapper, rect, canvasW) {
  const opts = { minW: MIN_W, minH: MIN_H };
  // Least disruptive first. Flooring BOTH axes when only one of them
  // collided shrank a widget vertically for a purely horizontal drag —
  // the user pulls the right edge and the card gets shorter, which reads
  // as the app fighting them. Each axis is given up separately.
  const candidates = [
    snapToGrid(rect, canvasW, opts),
    snapToGrid(rect, canvasW, { ...opts, floorX: true }),
    snapToGrid(rect, canvasW, { ...opts, floorY: true }),
    snapToGrid(rect, canvasW, { ...opts, floorX: true, floorY: true }),
  ];
  for (const c of candidates) if (gridFits(wrapper, c)) return c;
  return null;
}

/* ── Edge auto-scroll while dragging ─────────────────────────────────
   Carry a widget to the top or bottom of the visible canvas and the view
   creeps in that direction for as long as you hold it there, faster the
   deeper into the edge band you go. Without it, moving a widget further
   than one screen meant dropping it, scrolling, and picking it up again.

   It only runs in the direction you are dragging (a widget grabbed near
   the top of the screen does not start scrolling the moment you touch
   it), and stops the instant you move out of the band or let go. */
const EDGE_BAND = 64;        // px from the visible edge where it starts
const EDGE_MAX = 10;         // px per frame at the very edge (~600px/s)
const EDGE_MIN = 1.5;        // px per frame just inside the band

/** The element that actually scrolls the canvas: the nearest ancestor
 *  that scrolls vertically, else the page. */
function scrollParentOf(el) {
  for (let n = el && el.parentElement; n && n !== document.body; n = n.parentElement) {
    const oy = getComputedStyle(n).overflowY;
    if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && n.scrollHeight > n.clientHeight + 1) return n;
  }
  return document.scrollingElement || document.documentElement;
}
function isPageScroller(sc) {
  return sc === document.scrollingElement || sc === document.documentElement || sc === document.body;
}
/** Visible top/bottom of the scroller, in viewport coordinates. */
function viewBandOf(sc) {
  if (isPageScroller(sc)) return { top: 0, bottom: window.innerHeight };
  const r = sc.getBoundingClientRect();
  return { top: Math.max(0, r.top), bottom: Math.min(window.innerHeight, r.bottom) };
}
/** Speed for a point `depth` px into the band (0 = at its inner edge). */
function edgeSpeed(depth) {
  const t = Math.max(0, Math.min(1, depth / EDGE_BAND));
  return EDGE_MIN + (EDGE_MAX - EDGE_MIN) * t * t;   // eased: gentle at first
}

function useWidgetDrag(canvasRef, S, update, snapRef) {
  const makeDraggable = useCallback((wrapper, linkId) => {
    const handle = wrapper.querySelector('[data-drag]');
    if (!handle) return;
    // Pointer events cover mouse + touch + pen in one path. touch-action:none
    // on the grip stops the browser fighting scroll-vs-drag on touch devices.
    handle.style.touchAction = 'none';

    handle.addEventListener('pointerdown', e => {
      // Ignore non-primary buttons (right-click etc.).
      if (e.button !== undefined && e.button !== 0) return;
      // Never start a move while this widget is being resized — a second
      // pointer on the handle mid-resize would run both gestures.
      if (wrapper.dataset.resizing) return;
      e.preventDefault();
      const canvas = canvasRef.current;
      if (!canvas) return;

      // ── Snapping → absolute conversion ──
      // Previously this called update() once PER widget inside a forEach,
      // landing N debounced cloud saves and a canvas re-render at exactly
      // the moment the user wanted to drag — visible as click-to-drag lag.
      // Now: do all DOM mutations immediately (instant feel), then commit
      // every position to React state in ONE batched update.
      if (wrapper.classList.contains('snapping')) {
        const all = canvas.querySelectorAll('.widget-wrapper');
        const snapshots = [];
        all.forEach(w => { const r = w.getBoundingClientRect(); snapshots.push({ w, x: r.left, y: r.top }); });
        canvas.style.cssText = 'position:relative;flex:1;min-height:calc(100vh - 180px);display:block;';
        const cr = canvas.getBoundingClientRect();
        const newPositions = {};
        snapshots.forEach(({ w, x, y }) => {
          w.classList.remove('snapping');
          const left = x - cr.left;
          const top  = y - cr.top;
          w.style.cssText = `position:absolute;min-width:280px;max-width:360px;width:300px;user-select:none;left:${left}px;top:${top}px;`;
          const id = w.dataset.linkId;
          if (id) newPositions[id] = { x: left, y: top };
        });
        if (Object.keys(newPositions).length) {
          // First moment this layout has coordinates at all, so this
          // canvas width is the space they are expressed in.
          const spaceW = Math.round(cr.width);
          update(prev => ({
            ...prev,
            widgetPositions: { ...prev.widgetPositions, ...newPositions },
            ...(spaceW > 0 ? { widgetLayoutW: spaceW } : {}),
          }));
        }
      }

      // Auto-scroll bookkeeping. Positions are pointer-minus-offset, so
      // any distance the view has scrolled since pointerdown is added
      // back in — otherwise the widget would stay pinned to the screen
      // while the canvas slid away underneath it.
      const scroller = scrollParentOf(canvas);
      // The page sets `scroll-behavior: smooth` on <html>, which turns
      // every per-frame nudge below into its own smooth animation — the
      // view crawled at a tenth of the intended speed and lagged the
      // widget. Instant for the length of the gesture, restored on drop.
      const prevBehavior = scroller.style.scrollBehavior;
      scroller.style.scrollBehavior = 'auto';
      const scroll0 = scroller.scrollTop;
      const startClientY = e.clientY;
      let lastX = e.clientX, lastY = e.clientY;
      let autoRaf = 0;

      // Cache layout values up-front — onMove ran getBoundingClientRect /
      // offsetWidth every frame before, forcing a relayout on each move.
      const wrapperW = wrapper.offsetWidth;
      const wrapperH = wrapper.offsetHeight;
      const canvasW  = canvas.offsetWidth;
      const maxX     = canvasW - wrapperW;
      const startX   = e.clientX - wrapper.offsetLeft;
      const startY   = e.clientY - wrapper.offsetTop;
      const island   = wrapper.querySelector('.link-island');
      if (island) island.classList.add('dragging-active');
      try { handle.setPointerCapture(e.pointerId); } catch { /* ignore */ }

      // ── Snap mode (toggle in the Actions module) ──
      // ON: while dragging, widgets in the way are pushed DOWN (live)
      // to make room, springing back if the dragged widget moves away
      // — everything is re-derived from original positions each frame.
      // OFF: classic free drag, allowed to overlap.
      let snapOthers = null;
      if (snapRef?.current) {
        snapOthers = [];
        canvas.querySelectorAll('.widget-wrapper').forEach(w2 => {
          if (w2 === wrapper) return;
          w2.classList.add('snap-push'); // smooth top transitions while pushed
          snapOthers.push({ el: w2, x: w2.offsetLeft, y: w2.offsetTop, w: w2.offsetWidth, h: w2.offsetHeight, cur: w2.offsetTop });
        });
        snapOthers.sort((a, b) => a.y - b.y || a.x - b.x);
      }
      function resolveSnap(dx, dy) {
        // Place the dragged rect first, then re-place every other widget
        // top-to-bottom from its ORIGINAL spot, pushing down past any
        // already-placed rect it collides with. Deterministic, no loops.
        const placed = [{ x: dx, y: dy, w: wrapperW, h: wrapperH }];
        for (const o of snapOthers) {
          const r = { x: o.x, y: o.y, w: o.w, h: o.h };
          let hit = placed.find(p => rectsIntersect(p, r));
          let guard = 0;
          while (hit && guard++ < 30) {
            r.y = hit.y + hit.h + SNAP_GAP;
            hit = placed.find(p => rectsIntersect(p, r));
          }
          placed.push(r);
          if (o.cur !== r.y) { o.el.style.top = r.y + 'px'; o.cur = r.y; }
        }
      }

      // rAF-coalesce moves so we never write style more than once per frame.
      let rafId = 0;
      let pending = null;
      // Grown monotonically during the gesture from the dragged widget's
      // own bottom edge — cheap (no DOM query, no extra layout read) and
      // enough to keep the plane ahead of the pointer. The full
      // re-measure, which also accounts for neighbours pushed down by
      // snap, runs once on drop.
      // Seeded from the viewport floor as well as any px min-height
      // already applied: the snapping→absolute conversion above rewrites
      // cssText, leaving a `calc()` that parseFloat can't read, and
      // starting from 0 would briefly shrink the plane under the pointer.
      let liveFloor = Math.max(canvasFloor(), parseFloat(canvas.style.minHeight) || 0);
      function flush() {
        rafId = 0;
        if (!pending) return;
        wrapper.style.left = pending.x + 'px';
        wrapper.style.top  = pending.y + 'px';
        if (snapOthers) resolveSnap(pending.x, pending.y);
        const need = pending.y + wrapperH + CANVAS_PAD;
        if (need > liveFloor) { liveFloor = need; canvas.style.minHeight = need + 'px'; }
        pending = null;
      }
      function posAt(cx, cy) {
        const scrolled = scroller.scrollTop - scroll0;
        return {
          x: Math.max(0, Math.min(cx - startX, maxX)),
          y: Math.max(0, cy - startY + scrolled),
        };
      }
      /** Signed px/frame to scroll now: negative up, positive down, 0 none. */
      function autoVelocity() {
        const band = viewBandOf(scroller);
        const r = wrapper.getBoundingClientRect();
        // Up: the widget's top edge (the grip is there, so it is also
        // where the pointer is) has entered the top band.
        if (lastY < startClientY - 4 && scroller.scrollTop > 0) {
          const depth = band.top + EDGE_BAND - r.top;
          if (depth > 0) return -edgeSpeed(depth);
        }
        // Down: its bottom edge — or the pointer, for a widget taller
        // than the view, whose bottom is off-screen from the start.
        if (lastY > startClientY + 4) {
          const tall = r.height > (band.bottom - band.top) - EDGE_BAND * 2;
          const edge = tall ? lastY : r.bottom;
          const depth = edge - (band.bottom - EDGE_BAND);
          if (depth > 0) return edgeSpeed(depth);
        }
        return 0;
      }
      function autoTick() {
        autoRaf = 0;
        const v = autoVelocity();
        if (!v) return;
        const before = scroller.scrollTop;
        // Going down at the very bottom there is nothing to scroll into
        // yet: the plane only grows as the widget moves, and the widget
        // only moves as the view scrolls. Extend the plane first; the
        // re-measure on drop trims it back to what the layout needs.
        if (v > 0 && before + scroller.clientHeight >= scroller.scrollHeight - 1) {
          liveFloor += Math.ceil(v);
          canvas.style.minHeight = liveFloor + 'px';
        }
        scroller.scrollTop = before + v;
        if (scroller.scrollTop === before && v < 0) return;   // hit the top
        pending = posAt(lastX, lastY);
        flush();
        autoRaf = requestAnimationFrame(autoTick);
      }
      function onMove(ev) {
        lastX = ev.clientX; lastY = ev.clientY;
        pending = posAt(lastX, lastY);
        if (!rafId) rafId = requestAnimationFrame(flush);
        if (!autoRaf && autoVelocity()) autoRaf = requestAnimationFrame(autoTick);
      }
      function onUp() {
        if (autoRaf) { cancelAnimationFrame(autoRaf); autoRaf = 0; }
        scroller.style.scrollBehavior = prevBehavior;
        if (rafId) { cancelAnimationFrame(rafId); flush(); }
        if (island) island.classList.remove('dragging-active');
        // Same snap on drop, so a dragged widget aligns with the ones it
        // sits beside instead of landing a few pixels out.
        const cwDrop = canvas.clientWidth || 0;
        if (cwDrop > 0) {
          const g = bestSnap(wrapper,
            { x: wrapper.offsetLeft, y: wrapper.offsetTop, w: wrapper.offsetWidth, h: wrapper.offsetHeight },
            cwDrop);
          if (g) { wrapper.style.left = g.x + 'px'; wrapper.style.top = g.y + 'px'; }
        }
        update(prev => {
          // The drag landed in CURRENT-width pixels. If the rest of the
          // layout is still stored against another display's width, bring
          // it into this one first — otherwise half the layout would be in
          // one coordinate space and half in another. Rebasing on a real
          // edit rather than on load is what keeps a glance on a small
          // laptop from flattening a layout built on a big monitor.
          const base = rebaseLayout(prev, cwDrop) || {};
          const next = { ...prev, ...base };
          const wp = { ...(next.widgetPositions || {}), [linkId]: { x: wrapper.offsetLeft, y: wrapper.offsetTop } };
          // Snap mode moved neighbours too — commit them in the same write.
          if (snapOthers) {
            for (const o of snapOthers) {
              const id = o.el.dataset.linkId;
              if (id) wp[id] = { x: o.el.offsetLeft, y: o.el.offsetTop };
            }
          }
          return { ...next, widgetPositions: wp };
        });
        if (snapOthers) snapOthers.forEach(o => o.el.classList.remove('snap-push'));
        growCanvas(canvas);
        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', onUp);
        document.removeEventListener('pointercancel', onUp);
      }
      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', onUp);
      document.addEventListener('pointercancel', onUp);
    });
  }, [canvasRef, update, snapRef]);

  return makeDraggable;
}

// ── Profile Card ──
// `children` (when provided) renders inside the same .profile-col rail
// after the action buttons — used by the cream layout to slot the
// QuickLog trackers under "Sort". The `--with-rail` modifier widens
// the column so the trackers stack vertically without being clipped.
function ProfileCard({ profile, S, update, handle, onSaveName, onSaveTagline, onUploadPhoto, onAddWidget, onSnapFill, onToggleSnap, onNavigateSettings, visionState, children }) {
  // OVR replaces the old Lvl badge (F5 Sprint 3). Read from S.ratings
  // — which is refreshed by useRatings on a 1.5s debounce. Falls back
  // to 1 if no rating computed yet (fresh user) so the chip never
  // shows an empty value.
  //
  // `__slim` brands the copy painted from the local backup while the
  // cloud answers. The rating inside it is last session's, and showing
  // it means printing a number that corrects itself a moment later —
  // which from the outside looks exactly like losing progress. A dash
  // for half a second says "not yet" instead of saying something wrong.
  const settling = !!S?.__slim;
  const ovr = S?.ratings?.ovr || 1;
  const prestige = ovrTier(ovr);
  return (
    <div className={`profile-col${children ? ' profile-col--with-rail' : ''}`}>
      <div className="card profile-card">
        <div className="profile-photo-wrap" onClick={() => document.getElementById('photoFileInput').click()}>
          {profile.photo
            ? <img className="profile-photo" src={profile.photo} alt="Profile" style={{ display: 'block' }} />
            : (
              <div className="profile-photo-placeholder" id="profilePlaceholder" style={{ display: 'flex' }}>
                <span><Icon name="image" size={20} strokeWidth={1.5} /></span><p>photo</p>
              </div>
            )
          }
          <div className="profile-edit-overlay">Edit</div>
        </div>
        <input type="file" id="photoFileInput" accept="image/*" style={{ display: 'none' }} onChange={onUploadPhoto} />
        <div className="profile-info-area">
          {/* Name + OVR badge share a row. OVR replaced Lvl (F5 Sprint 3)
              — more informative number (1-99 with category breakdown
              one tap away in the RatingsPanel below). Tooltip surfaces
              the same vision XP context the old Lvl badge had. */}
          <div className="profile-name-row">
            <input
              className="profile-name-input"
              type="text"
              placeholder="Your Name"
              defaultValue={profile.name}
              onChange={e => onSaveName(e.target.value)}
            />
            {handle && <span className="profile-handle" title={`@${handle}`}>@{handle}</span>}
            <span
              className={`profile-level-badge ovr-chip ovr-tier-${settling ? 'starting' : prestige.key}${settling ? ' is-settling' : ''}`}
              title={settling
                ? 'Loading your rating…'
                : visionState
                  ? `OVR ${ovr}/99 · ${visionState.unlockedCount}/${visionState.totalCount} honours earned`
                  : `OVR ${ovr}/99`}
            >
              OVR {settling ? '—' : ovr}
            </span>
          </div>
          <input
            className="profile-tagline-input"
            type="text"
            placeholder="tagline…"
            defaultValue={profile.tagline}
            onChange={e => onSaveTagline(e.target.value)}
          />
        </div>
      </div>

      {/* Ratings breakdown — OVR + 4 category tiles + tap-to-explain
          modal. Compact variant matches the profile rail's width. */}
      <RatingsPanel S={S} update={update} compact />

      <motion.button className="hub-action-btn add-widget" onClick={onAddWidget}
        whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }}
        transition={{ type: 'spring', stiffness: 400, damping: 17 }}><Icon name="plus" size={14} /> Add widget</motion.button>
      {onSnapFill && (
        <motion.button className="hub-action-btn sort-widgets" onClick={onSnapFill}
          whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 400, damping: 17 }}><Icon name="layout-dashboard" size={13} /> Snap to fill</motion.button>
      )}
      {onToggleSnap && (
        <motion.button className={`hub-action-btn sort-widgets hub-snap-toggle${S.hubSnap ? ' is-on' : ''}`} onClick={onToggleSnap}
          whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }} aria-pressed={!!S.hubSnap}
          transition={{ type: 'spring', stiffness: 400, damping: 17 }}>
          <Icon name="move" size={13} /> Snap drag <span className={`hub-snap-pip${S.hubSnap ? ' is-on' : ''}`}>{S.hubSnap ? 'ON' : 'OFF'}</span>
        </motion.button>
      )}
      <motion.button className="hub-action-btn settings-mobile-btn" onClick={onNavigateSettings}
        whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }}
        transition={{ type: 'spring', stiffness: 400, damping: 17 }}><Icon name="settings" size={13} /> Settings</motion.button>
      {children}
    </div>
  );
}

// ── Widget Canvas (imperative DOM approach) ──
export default function HubSection({ S, update, active, onOpenModal, onOpenPaywall, onNavigateSettings, onNavigateTrack, onShowCoinToast, onCoachAct, visionState, userId, onUpgrade, onNavigate }) {
  const canvasRef = useRef(null);
  // Snap toggle lives in the Actions module; the drag engine reads the
  // live value through a ref so mid-drag state is never stale.
  const snapRef = useRef(false);
  snapRef.current = !!S.hubSnap;
  const makeDraggable = useWidgetDrag(canvasRef, S, update, snapRef);
  const { hasPro } = useSubscriptionContext();
  const ownHandle = useOwnHandle(userId);

  // React islands inside the imperative canvas — Vitals / Macros /
  // Calories reuse the mobile widget bodies rather than duplicating
  // their logic as HTML strings. hwId → { root, type }. Mounted by
  // renderCanvas, re-rendered with fresh props by the effect below,
  // unmounted before every canvas rebuild.
  const reactRootsRef = useRef(new Map());
  // Running top of the widget z-stack — click-to-front bumps this and
  // stamps the widget with the new value (persisted in S.widgetZ).
  const topZRef = useRef(10);
  // Which widget the user is actively resizing (grip held). Only that
  // widget's ResizeObserver reflows neighbours in snap mode — so the
  // neighbour width writes we make don't cascade into their observers.
  const activeResizeRef = useRef(null);
  // Which grip is held — the reflow needs the direction, not just the fact.
  const activeSideRef = useRef(null);
  function setHubWidgetCount(id, n) {
    update(prev => ({ ...prev, hubWidgets: (prev.hubWidgets || []).map(w => w.id === id ? { ...w, count: n } : w) }));
  }
  // Which items a widget instance shows. Additive: widgets with no
  // `picks` keep behaving exactly as before until the user opens the
  // picker, so nothing changes under existing hubs.
  function setHubWidgetPicks(id, picks) {
    update(prev => ({ ...prev, hubWidgets: (prev.hubWidgets || []).map(w => w.id === id ? { ...w, picks } : w) }));
  }
  /* ── Prime cards ────────────────────────────────────────────────────
     Every change goes through one functional patch of that ONE widget,
     so a block reorder can never write over the rest of the list (or a
     concurrent edit from another device, which the merge sees as a
     change to a single entry). */
  function patchHubWidget(id, fn) {
    update(prev => ({ ...prev, hubWidgets: (prev.hubWidgets || []).map(w => (w.id === id ? fn(w) : w)) }));
  }
  function removeHubWidget(id) {
    update(prev => ({
      ...prev,
      hubWidgets: (prev.hubWidgets || []).filter(w => w.id !== id),
      widgetPositions: (() => { const p = { ...prev.widgetPositions }; delete p[id]; return p; })(),
    }));
  }
  const [primeEdit, setPrimeEdit] = useState(null); // { id, rect } | null
  const closePrimeEdit = useCallback(() => setPrimeEdit(null), []);
  const [foodMenu, setFoodMenu] = useState(null);   // { rect } | null
  const onPrimeAct = useCallback(act => {
    if (act?.kind === 'relapse') update(prev => applyRelapse(prev, act.id, Date.now()));
    if (act?.kind === 'tick') toggleTrackerToday(update, act.trackerId, onShowCoinToast);
    // The small recent-foods menu; full search stays on the diet page.
    if (act?.kind === 'logfood') setFoodMenu(cur => (cur ? null : { rect: act.rect || null }));
  }, [update, onShowCoinToast]);
  const closeFoodMenu = useCallback(() => setFoodMenu(null), []);
  const openFoodSearch = useCallback(() => {
    // Same hand-off the Macros widget uses: NutritionSection reads the
    // flag on mount and opens the food search.
    setFoodMenu(null);
    try { sessionStorage.setItem('vb_quicklog_food', '1'); } catch { /* ignore */ }
    onNavigate && onNavigate('diet');
  }, [onNavigate]);

  // Every island body sits inside its own boundary: one widget throwing
  // shows a "Reload widget" card in its own box instead of emptying the
  // island (each island is a separate React root, so an uncaught throw
  // unmounted it silently).
  function reactWidgetEl(hw) {
    return <WidgetBoundary name={hw.type}>{reactWidgetBody(hw)}</WidgetBoundary>;
  }
  function reactWidgetBody(hw) {
    if (primeOf(hw)) {
      return (
        <PrimeFit
          widget={hw}
          S={S}
          onEdit={e => {
            const r = e.currentTarget.closest('.widget-wrapper')?.getBoundingClientRect()
              || e.currentTarget.getBoundingClientRect();
            setPrimeEdit(cur => (cur && cur.id === hw.id ? null : { id: hw.id, rect: r }));
          }}
          onDelete={() => removeHubWidget(hw.id)}
          onAct={onPrimeAct}
          userId={userId}
        />
      );
    }
    switch (hw.type) {
      case 'vitals':   return <VitalsBody S={S} update={update} picks={hw.picks}
        onSetPicks={p => setHubWidgetPicks(hw.id, p)} />;
      case 'rotation': return <RotationBody S={S} navigate={onNavigate} />;
      case 'macros':   return <MacrosBody S={S} userId={userId} navigate={onNavigate} />;
      case 'calories': return <BurnBody S={S} update={update} userId={userId} />;
      case 'savings-pots': return SavingsPotsBody && <Suspense fallback={null}><SavingsPotsBody S={S} count={hw.count || 1} picks={hw.picks}
        onSetCount={n => setHubWidgetCount(hw.id, n)} onSetPicks={p => setHubWidgetPicks(hw.id, p)} navigate={onNavigate} /></Suspense>;
      case 'goals':         return <GoalsBody S={S} picks={hw.picks} onSetPicks={p => setHubWidgetPicks(hw.id, p)} navigate={onNavigate} hasPro={hasPro} />;
      case 'body-goal':     return <BodyGoalBody S={S} update={update} navigate={onNavigate} userId={userId} hasPro={hasPro} onUpgrade={onUpgrade} />;
      case 'savings-projection': return SavingsProjectionBody && <Suspense fallback={null}><SavingsProjectionBody S={S} navigate={onNavigate} /></Suspense>;
      case 'body':          return <BodyBody S={S} update={update} navigate={onNavigate} />;
      case 'subscriptions': return SubscriptionsBody && <Suspense fallback={null}><SubscriptionsBody S={S} navigate={onNavigate} /></Suspense>;
      case 'market':        return <MarketBody S={S} update={update} hasPro={hasPro} />;
      case 'news':          return <NewsBody S={S} update={update} hasPro={hasPro} />;
      case 'trading':       return (TradingBody && tradingWidgetAvailable())
        ? <Suspense fallback={null}><TradingBody /></Suspense> : null;
      default:         return null;
    }
  }
  const reactWidgetElRef = useRef(reactWidgetEl);
  reactWidgetElRef.current = reactWidgetEl;

  // Keep mounted islands in sync with state — the canvas only rebuilds
  // on structural changes (widget list, positions), not on every S
  // mutation (e.g. logging a vital), so re-render the roots directly.
  useEffect(() => {
    for (const [id, { root }] of reactRootsRef.current) {
      const hw = (S.hubWidgets || []).find(w => w.id === id) || { id, type: reactRootsRef.current.get(id).type };
      root.render(reactWidgetElRef.current(hw));
    }
  }, [S, userId]);

  // Right-click a hub module → toggle its background transparency.
  // syncKey re-applies after the imperative widget canvas re-renders
  // (S.links change) so the attribute isn't lost.
  const moduleMenu = useHubModuleMenu({
    S, update,
    syncKey: `${S.links?.length || 0}:${active}`,
  });

  // Live habit-timer ticks for Habits hub widgets — update the timer
  // text + progress bar widths in place each second (no canvas rebuild,
  // so drag/positions are preserved). Reads latest habits via a ref.
  const stateRef = useRef(S);
  stateRef.current = S;
  useEffect(() => {
    if (!active) return undefined;
    const id = setInterval(() => {
      const habits = stateRef.current.habits || [];
      if (!habits.length) return;
      const now = Date.now();
      const byId = {};
      habits.forEach(h => { byId[h.id] = h; });
      document.querySelectorAll('#widgetCanvas [data-habit-timer]').forEach(el => {
        const h = byId[el.getAttribute('data-habit-timer')];
        if (h && h.startTime) el.textContent = isCut(h) ? cutHeadline(h, now) : fmtHabitElapsed(now - h.startTime);
      });
      document.querySelectorAll('#widgetCanvas [data-habit-bar]').forEach(el => {
        const h = byId[el.getAttribute('data-habit-bar')];
        if (!h || !h.startTime) return;
        const elapsed = habitElapsed(h, now);
        const { target } = habitTarget(h, elapsed);
        el.style.width = Math.max(0, Math.min(100, target ? (elapsed / target) * 100 : 100)) + '%';
      });
    }, 1000);
    return () => clearInterval(id);
  }, [active]);

  // Click-through: any element inside the imperative canvas tagged
  // with [data-go-to="<section>"] jumps to that page. Lets habit/trip/
  // leaderboard rows act as navigational shortcuts without each render
  // function having to wire its own React handler. Capture-phase, but
  // we ignore clicks on the drag handle, delete button, or any anchor
  // so the existing affordances still win.
  useEffect(() => {
    if (!active || !onNavigate) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const handler = (e) => {
      if (e.defaultPrevented) return;
      const skip = e.target.closest('a, button, [data-drag], .link-del-btn, .widget-drag-handle');
      if (skip) return;
      const row = e.target.closest('[data-go-to]');
      if (!row || !canvas.contains(row)) return;
      const dest = row.getAttribute('data-go-to');
      if (dest) onNavigate(dest);
    };
    canvas.addEventListener('click', handler);
    return () => canvas.removeEventListener('click', handler);
  }, [active, onNavigate]);

  /* Relapse, from the habit widget, without leaving the hub.
     ──────────────────────────────────────────────────────────────────
     A slip is the one habit event you want to record the moment it
     happens, and the route to it was: notice the widget, click through
     to Habits, find the card, click Relapse, confirm in a modal. So the
     widget does it here.

     It asks first — one click arms the button, the second logs it —
     because a relapse restarts a timer somebody may have been watching
     for months and re-arms the milestones that pay for it, and neither
     comes back. The arming clears itself after four seconds so a
     half-pressed button never sits there waiting to be leaned on.

     Delegated, like the navigation above, because the widget body is an
     HTML string rather than React. `stopPropagation` keeps the click
     off the row's own "go to Habits" shortcut: having just logged the
     thing, being thrown onto another page is not the reward.

     Always NOW. Back-dating is real and stays where it was — the modal
     on the Habits page, which has a time picker. This is the quick one. */
  useEffect(() => {
    if (!active) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let timer = 0;
    /* The armed state lives on the BUTTON, not in a variable here. The
       widget body is re-rendered from scratch whenever the state it
       reads changes, which would leave a remembered id pointing at a
       button that no longer looks armed — and the next click would log
       a relapse with no "Sure?" ever shown. A class cannot survive that
       re-render, which is exactly the property wanted. */
    const disarmAll = () => {
      clearTimeout(timer);
      canvas.querySelectorAll('[data-habit-relapse].is-arming').forEach(b => {
        b.classList.remove('is-arming');
        b.textContent = b.getAttribute('title') === 'Log today against the budget' ? '+' : '↻';
      });
    };
    const handler = e => {
      const btn = e.target.closest('[data-habit-relapse]');
      if (!btn || !canvas.contains(btn)) { disarmAll(); return; }
      e.stopPropagation();
      e.preventDefault();
      const armed = btn.classList.contains('is-arming');
      disarmAll();
      if (!armed) {
        btn.classList.add('is-arming');
        btn.textContent = 'Sure?';
        timer = setTimeout(disarmAll, 4000);
        return;
      }
      update(prev => applyRelapse(prev, btn.getAttribute('data-habit-relapse'), Date.now()));
    };
    canvas.addEventListener('click', handler, true);
    return () => { clearTimeout(timer); canvas.removeEventListener('click', handler, true); };
  }, [active, update]);

  // Pro-gated: the operator-console layout (HubOsLayout) renders for
  // EITHER dark-os OR cream-pro when the user has Pro. Free users
  // never see it. The two themes share the same panel/grid structure
  // but keep their own palettes (dark for dark-os, cream for cream-pro)
  // via the data-hub-os attribute + theme-scoped token overrides.
  // No longer gated on Pro. applyTheme sets data-hub-os for both themes,
  // so gating the LAYOUT on the tier while the STYLESHEET followed the
  // theme would have handed free users the operator-console CSS wrapped
  // round the old cream markup. Resolved rather than raw, so a retired
  // `cream`/`dark` still picks the right branch on the render before the
  // write-back lands.
  const isOsLayout = isOsLayoutTheme(resolveEffectiveTheme(S.theme));

  // Downscaled to 512px before it reaches state — the raw camera file
  // was ~5 MB and rode along with every save (see lib/image/compress).
  async function handleUploadPhoto(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const photo = await readPhotoFile(file);
    if (!photo) {
      alert('That image couldn\'t be read. Try a JPEG or PNG.');
      return;
    }
    update(prev => ({ ...prev, profile: { ...prev.profile, photo } }));
  }

  function handleToggleSnap() {
    update(prev => ({ ...prev, hubSnap: !prev.hubSnap }));
  }

  // Snap-to-fill: pack every widget into a uniform grid, at most three
  // per row, rows stacking downward with no limit — the canvas grows to
  // meet them (growCanvas). The previous version distributed widgets
  // into rows by a hand-tuned weight per widget type and capped the
  // layout at four rows, so a big hub got squeezed into progressively
  // shorter rows instead of simply running further down the page.
  //
  // Read-only over current S — writes positions + sizes once.
  const SNAP_FILL_ROW_MIN = 260;
  const SNAP_FILL_ROW_MAX = 420;
  function handleSnapToFill() {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Gather every widget currently on the canvas, in the order they
    // render, so the result matches what the user is looking at.
    const ids = [];
    for (const l of (S.links || [])) ids.push(l.id);
    for (const h of (S.hubWidgets || [])) ids.push(h.id);
    if (!ids.length) return;

    // Switch canvas to absolute-positioned mode (matches drag flow).
    canvas.style.cssText = 'position:relative;flex:1;min-height:calc(100vh - 180px);display:block;';
    const cw = canvas.clientWidth;
    const ch = Math.max(420, canvas.clientHeight);
    const gap = AUTO_GAP;

    // Three across where the canvas can hold three, fewer where it
    // genuinely can't (same breakpoints as the CSS grid). Never more
    // columns than there are widgets, so four widgets give 3 + 1 rather
    // than a stretched row of four.
    const cols = Math.min(autoCols(cw), ids.length);
    // Widths are whole numbers of grid columns, so a filled layout and a
    // hand-dragged one share the same boundaries and line up with each
    // other. 12 divides by 1, 2, 3 and 4, which is every column count
    // autoCols can return.
    const colSpan = Math.floor(GRID_COLS / cols);
    const colW = Math.round((colSpan * (cw + gap)) / GRID_COLS) - gap;
    const rowCount = Math.ceil(ids.length / cols);

    // Fill the visible canvas when the layout fits inside it; past that
    // keep rows a readable height and let the page carry on downward.
    // Quantised to whole grid rows for the same reason the widths are.
    const rawRowH = Math.max(
      SNAP_FILL_ROW_MIN,
      Math.min(SNAP_FILL_ROW_MAX, Math.floor((ch - gap * (rowCount - 1)) / rowCount)),
    );
    const rowSpan = Math.max(1, Math.round((rawRowH + gap) / (GRID_ROW_H + gap)));
    const rowH = rowSpan * (GRID_ROW_H + gap) - gap;

    const newPositions = {};
    const newSizes = {};
    ids.forEach((id, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      // Last column of a full row absorbs the rounding remainder so the
      // grid's right edge is flush rather than a pixel or two short.
      // Last column absorbs the rounding remainder so the grid's right
      // edge is flush rather than a pixel or two short.
      const w = col === cols - 1 ? cw - col * (colW + gap) : colW;
      const x = col * (colW + gap);
      const y = row * (rowH + gap);
      newPositions[id] = { x, y };
      newSizes[id] = { w, h: rowH };
    });

    update(prev => ({
      ...prev,
      widgetPositions: { ...(prev.widgetPositions || {}), ...newPositions },
      widgetSizes:     { ...(prev.widgetSizes || {}),     ...newSizes     },
      // Everything just moved, computed against this canvas — so this
      // width IS the layout's space now.
      widgetLayoutW: cw,
    }));
  }

  // Make a widget wrapper user-resizable: apply any saved size, show a
  // resize grip (CSS resize: both), and commit the new size to
  // S.widgetSizes ONLY when the user actually drags the grip. We detect
  // that by a pointerdown landing in the bottom-right grip zone, then
  // read the size on pointerup — so content-driven layout changes (e.g.
  // a GitHub widget's stats loading) never get mistaken for a resize.
  const makeResizable = useCallback((wrapper, id, sizeMap) => {
    // sizeMap is the SCALED map from renderCanvas — falling back to the
    // stored one keeps any caller that predates the scaling working.
    const saved = (sizeMap || S.widgetSizes || {})[id];
    if (saved) {
      if (saved.w) wrapper.style.width = saved.w + 'px';
      if (saved.h) wrapper.style.height = saved.h + 'px';
    }
    // Apply any saved stacking order + track the running top so a fresh
    // click always lands above every sibling (see click-to-front below).
    const savedZ = (S.widgetZ || {})[id];
    if (savedZ) { wrapper.style.zIndex = savedZ; topZRef.current = Math.max(topZRef.current, savedZ); }

    // Custom grips on all edges (below) replace the native corner grip,
    // so the resize affordance matches on left / right / bottom.
    wrapper.style.resize = 'none';
    wrapper.style.overflow = 'hidden';
    // The default link wrapper is clamped 280–360px wide; lift the cap
    // and set floors so resize can grow/shrink freely.
    wrapper.style.maxWidth = 'none';
    wrapper.style.minWidth = MIN_W + 'px';
    wrapper.style.minHeight = MIN_H + 'px';

    // ── Click-to-front ──
    // A pointerdown anywhere on the widget raises it above overlapping
    // siblings. Instant in the DOM; the new order persists to S.widgetZ
    // (debounced by the save pipeline, so rapid clicks coalesce).
    wrapper.addEventListener('pointerdown', () => {
      const next = ++topZRef.current;
      wrapper.style.zIndex = next;
      update(prev => {
        if ((prev.widgetZ || {})[id] === next) return prev;
        return { ...prev, widgetZ: { ...(prev.widgetZ || {}), [id]: next } };
      });
    });

    // Per-gesture neighbour snapshot, used by the snap-resize reflow so
    // shrinking is measured from each neighbour's ORIGINAL rect (and
    // springs back cleanly when the widget is pulled small again).
    // Shared by all three custom edge grips below.
    let resizeNeighbours = null;
    // Snap ON → snapshot neighbours and arm the reflow observer. Only the
    // rightward-growth grip ('r') arms this — left/bottom never reflow.
    function armSnap() {
      if (!snapRef?.current) return;
      resizeNeighbours = [];
      canvasRef.current?.querySelectorAll('.widget-wrapper').forEach(w2 => {
        if (w2 === wrapper) return;
        w2.classList.add('snap-push');
        resizeNeighbours.push({ el: w2, x0: w2.offsetLeft, y0: w2.offsetTop, w0: w2.offsetWidth, h0: w2.offsetHeight });
      });
      activeResizeRef.current = id;
    }
    function commitResize() {
      activeResizeRef.current = null;
      activeSideRef.current = null;
      const nbs = resizeNeighbours;
      resizeNeighbours = null;

      // Land on the grid. Snapping on COMMIT rather than during the drag
      // keeps the gesture itself continuous — the edge tracks the pointer
      // the whole way and settles when released, which reads as precision
      // rather than as the widget fighting you.
      //
      // Only when snap is ON, though. This used to run unconditionally,
      // which quietly made the toggle a lie for resizing: every commit
      // rounded to the grid, so the smallest a widget could ever be was
      // one column by one row (~78px tall) no matter what the floors
      // said. Snap OFF now means what it says — free sizing down to
      // MIN_W x MIN_H.
      const cw = canvasRef.current?.clientWidth || 0;
      let w = wrapper.offsetWidth, h = wrapper.offsetHeight;
      let x = wrapper.offsetLeft, y = wrapper.offsetTop;
      const g = (snapRef?.current && cw > 0) ? bestSnap(wrapper, { x, y, w, h }, cw) : null;
      if (g) {
        ({ x, y, w, h } = g);
        wrapper.style.left = x + 'px';
        wrapper.style.top = y + 'px';
        wrapper.style.width = w + 'px';
        wrapper.style.height = h + 'px';
      }
      growCanvas(canvasRef.current);

      update(prev => {
        // Same rebase as the drag commit — see there for why.
        const base = rebaseLayout(prev, cw) || {};
        const next = { ...prev, ...base };
        const sizes = { ...(next.widgetSizes || {}) };
        const pos = { ...(next.widgetPositions || {}) };
        sizes[id] = { w, h };
        pos[id] = { x, y };
        if (nbs) {
          for (const nb of nbs) {
            nb.el.classList.remove('snap-push');
            const nid = nb.el.dataset.linkId;
            if (!nid) continue;
            pos[nid] = { x: nb.el.offsetLeft, y: nb.el.offsetTop };
            sizes[nid] = { w: nb.el.offsetWidth, h: nb.el.offsetHeight };
          }
        }
        return { ...next, widgetSizes: sizes, widgetPositions: pos };
      });
    }

    // ── Snap reflow ──
    // While a grip is held with snap ON, the widgets being grown into
    // MOVE first and only give up size once they are against the
    // perimeter. The old behaviour shrank the neighbour immediately,
    // so a row lost total width every time you nudged one widget wider
    // even when there was empty canvas to slide into.
    //
    // Direction comes from the grip, and the geometry lives in
    // lib/hub/reflow.js so it can be asserted on without a browser.
    // Fires continuously because resizing mutates the box every frame.
    const ro = new ResizeObserver(() => {
      if (activeResizeRef.current !== id || !resizeNeighbours) return;
      const side = activeSideRef.current;
      if (!side) return;

      const moving = { id, x: wrapper.offsetLeft, y: wrapper.offsetTop,
                       w: wrapper.offsetWidth, h: wrapper.offsetHeight };
      // Neighbours are measured from their ORIGINAL rects so pulling the
      // widget small again springs them back rather than ratcheting.
      const others = resizeNeighbours.map(nb => ({
        id: nb.el.dataset.linkId || nb.el, el: nb.el,
        x: nb.x0, y: nb.y0, w: nb.w0, h: nb.h0,
      }));

      const canvasW = canvasRef.current?.clientWidth ?? null;
      const axis = (side === 'b' || side === 't') ? 'y' : 'x';
      const dir  = (side === 'l' || side === 't') ? -1 : 1;
      // Three of the four directions have a wall. Downward is the
      // exception: the canvas grows, so a push down never needs to
      // shrink anyone and passes a null limit.
      const limit = side === 'r' ? canvasW
                  : side === 'l' ? 0
                  : side === 't' ? 0
                  : null;

      const { ok, moved, maxExtent } = reflow(moving, others, axis, dir, {
        limit, min: axis === 'x' ? MIN_W : MIN_H, gap: REFLOW_GAP,
      });

      // Refused: a neighbour would drop below the size at which its own
      // contents stop fitting. Clamp the drag instead of letting that
      // happen — the promise is that a shrunken widget stays readable.
      // Refused: a neighbour would drop below the size at which its own
      // contents stop fitting. Clamp ONLY when the widget has actually
      // gone past the allowed edge — applying it unconditionally yanked
      // the widget to the limit on every frame of the gesture, including
      // frames where the pointer was still well inside it, which read as
      // snapping to a fixed size rather than stopping at a wall.
      if (!ok && maxExtent != null) {
        if (side === 'r') {
          if (moving.x + moving.w > maxExtent) {
            wrapper.style.width = Math.max(MIN_W, maxExtent - moving.x) + 'px';
          }
        } else if (side === 'l') {
          if (moving.x < maxExtent) {
            const right = moving.x + moving.w;
            wrapper.style.left = maxExtent + 'px';
            wrapper.style.width = Math.max(MIN_W, right - maxExtent) + 'px';
          }
        } else if (side === 't') {
          if (moving.y < maxExtent) {
            const bottom = moving.y + moving.h;
            wrapper.style.top = maxExtent + 'px';
            wrapper.style.height = Math.max(MIN_H, bottom - maxExtent) + 'px';
          }
        }
        return;
      }

      for (const o of others) {
        const r = moved.get(o.id);
        if (!r) {
          // Untouched this frame — restore its original rect so a
          // neighbour freed by shrinking the widget doesn't stay shoved.
          o.el.style.left = o.x + 'px';
          o.el.style.top = o.y + 'px';
          o.el.style.width = o.w + 'px';
          o.el.style.height = o.h + 'px';
          continue;
        }
        o.el.style.left = r.x + 'px';
        o.el.style.top = r.y + 'px';
        o.el.style.width = r.w + 'px';
        o.el.style.height = r.h + 'px';
      }
      // Neighbours pushed down can now sit below the plane's floor.
      growCanvas(canvasRef.current);
    });
    ro.observe(wrapper);

    // ── Edge resize grips (custom, matching design on all three sides) ──
    // Only meaningful once a widget is absolutely placed. Each grip is a
    // thin rail with a centred pill (see .widget-resize-* in index.css):
    //   left  → pins the RIGHT edge, grows/shrinks leftward
    //   right → pins the LEFT edge, grows/shrinks rightward (snap reflow)
    //   bottom→ pins the TOP edge, grows/shrinks downward
    if (wrapper.style.position === 'absolute') {
      // Same floors as the snap reflow — one decision, not two that can
      // drift into disagreeing about how small a widget may get.
      const minW = MIN_W, minH = MIN_H;
      const canvasRect = () => canvasRef.current.getBoundingClientRect();
      const addGrip = (side) => {
        if (wrapper.querySelector('.widget-resize-' + side)) return;
        const grip = document.createElement('div');
        grip.className = 'widget-resize widget-resize-' + side;
        wrapper.appendChild(grip);
        grip.addEventListener('pointerdown', e => {
          if (e.button !== undefined && e.button !== 0) return;
          e.preventDefault(); e.stopPropagation();
          const startLeft = wrapper.offsetLeft, startTop = wrapper.offsetTop;
          const rightAnchor = startLeft + wrapper.offsetWidth; // for 'l'
          const bottomAnchor = startTop + wrapper.offsetHeight; // for 't'
          try { grip.setPointerCapture(e.pointerId); } catch { /* ignore */ }
          wrapper.dataset.resizing = '1';   // the drag handle checks this
          activeSideRef.current = side;
          armSnap(); // every direction reflows now, not just rightward

          // Snap drag OFF: near-miss edge matching (lib/hub/edgeMatch).
          // Neighbours are read once here, not every frame; nothing else
          // moves while one widget is being resized with snap off.
          const peers = snapRef?.current ? null
            : [...(canvasRef.current?.querySelectorAll('.widget-wrapper') || [])]
                .filter(w2 => w2 !== wrapper && w2.offsetWidth > 0)
                .map(w2 => ({ x: w2.offsetLeft, y: w2.offsetTop, w: w2.offsetWidth, h: w2.offsetHeight }));
          let guideEl = null;
          function showGuide(g) {
            if (!g) { if (guideEl) guideEl.hidden = true; return; }
            if (!guideEl) {
              guideEl = document.createElement('div');
              guideEl.className = 'edge-guide';
              canvasRef.current?.appendChild(guideEl);
            }
            guideEl.hidden = false;
            guideEl.classList.toggle('is-y', g.axis === 'y');
            guideEl.style.cssText = g.axis === 'x'
              ? `left:${g.at}px;top:${g.from}px;height:${g.to - g.from}px;width:0;`
              : `top:${g.at}px;left:${g.from}px;width:${g.to - g.from}px;height:0;`;
          }
          function matchNearMiss() {
            if (!peers) return;
            const raw = { x: wrapper.offsetLeft, y: wrapper.offsetTop, w: wrapper.offsetWidth, h: wrapper.offsetHeight };
            const { rect, guide } = matchEdge(raw, side, peers, { minW, minH });
            if (rect !== raw) {
              if (rect.y !== raw.y) wrapper.style.top = rect.y + 'px';
              if (rect.x !== raw.x) wrapper.style.left = rect.x + 'px';
              if (rect.w !== raw.w) wrapper.style.width = rect.w + 'px';
              if (rect.h !== raw.h) wrapper.style.height = rect.h + 'px';
            }
            showGuide(guide);
          }

          function mv(ev) {
            if (side === 'l') {
              const newLeft = Math.max(0, Math.min(ev.clientX - canvasRect().left, rightAnchor - minW));
              wrapper.style.left = newLeft + 'px';
              wrapper.style.width = (rightAnchor - newLeft) + 'px';
            } else if (side === 'r') {
              wrapper.style.width = Math.max(minW, ev.clientX - canvasRect().left - startLeft) + 'px';
            } else if (side === 't') {
              // Mirror of 'l': the bottom edge is anchored and the top
              // travels, so height is derived rather than measured from
              // the pointer. bottomAnchor is captured once, so anything
              // that moved the widget mid-gesture would inflate the
              // height — the drag handle refuses to start while
              // data-resizing is set, and the clamp is the second line
              // of defence.
              const newTop = Math.max(0, Math.min(ev.clientY - canvasRect().top, bottomAnchor - minH));
              wrapper.style.top = newTop + 'px';
              // No canvas-height cap. It was defence against the drag and
              // resize both firing, which the inert handle now prevents —
              // and it capped the height at a CONSTANT, so past that point
              // the edge stopped following the pointer and looked like it
              // had snapped to a fixed size. newTop is already clamped to
              // [0, bottomAnchor - minH], so the height is bounded anyway.
              wrapper.style.height = (bottomAnchor - newTop) + 'px';
            } else { // 'b'
              wrapper.style.height = Math.max(minH, ev.clientY - canvasRect().top - startTop) + 'px';
              // Downward growth has no wall — let the plane follow, or
              // the bottom edge runs off the end of the canvas.
              const need = wrapper.offsetTop + wrapper.offsetHeight + CANVAS_PAD;
              const cv = canvasRef.current;
              if (cv && need > (parseFloat(cv.style.minHeight) || canvasFloor())) {
                cv.style.minHeight = need + 'px';
              }
            }
            matchNearMiss();
          }
          function up() {
            document.removeEventListener('pointermove', mv);
            document.removeEventListener('pointerup', up);
            if (guideEl) { guideEl.remove(); guideEl = null; }
            delete wrapper.dataset.resizing;
            commitResize();
            growCanvas(canvasRef.current);
          }
          document.addEventListener('pointermove', mv);
          document.addEventListener('pointerup', up);
        });
      };
      // Top rail only exists with snap ON. Without snap it would just
      // be a second way to resize that also steals the drag handle.
      //
      // When it IS present it takes the whole bar and the handle beneath
      // stops receiving pointers. Sharing the bar meant a pointerdown in
      // the lower half started a DRAG while a resize was live, and the
      // resize measures height from the bottom edge captured at
      // pointerdown — so the height grew as the drag carried the widget
      // upward, ending as tall as the canvas. Making the two gestures
      // mutually exclusive removes that combination entirely.
      // All four edges, in both modes. The top rail is a thin strip above
      // the drag handle (see .widget-resize-t), so the handle stays live
      // and a widget can always be moved from its bar.
      addGrip('l'); addGrip('r'); addGrip('b'); addGrip('t');
      wrapper.classList.remove('has-top-grip');
      const dragHandle = wrapper.querySelector('[data-drag]');
      if (dragHandle) dragHandle.style.pointerEvents = '';
    }
  // S.hubSnap, not just snapRef: the ref's identity never changes, so
  // with only the ref in here the top grip was created (or removed)
  // whenever some UNRELATED dependency happened to change, and not when
  // the user actually toggled snap. That is why the top edge appeared
  // dead until something else forced a re-render.
  }, [S.widgetSizes, S.widgetZ, S.hubSnap, update, snapRef]);

  // Structural signature of the widget list: which widgets exist, of
  // what type, in what order. Per-widget SETTINGS (count, picks) are
  // deliberately excluded — they ride on the same array, so depending on
  // the array itself meant ticking a box in a widget's own picker
  // rebuilt the entire canvas, unmounted every React island, and threw
  // away the picker's open/closed state. The user had to reopen it after
  // every single tick. Settings changes reach the island through the
  // sync effect above, which re-renders the mounted root with the fresh
  // hw — no rebuild needed.
  const moneyOn = useMoney();
  const hubWidgetSig = (S.hubWidgets || [])
    .filter(w => !isRetiredWidget(w.type) && (moneyOn || !isMoneyWidget(w.type)))
    .map(w => `${w.id}:${w.type}`).join(',');

  // Render all widgets imperatively into the canvas
  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Tear down React islands before wiping their DOM. The observers stop
    // now; the roots unmount on the next task. renderCanvas runs inside
    // this component's effects, i.e. while React is committing, and an
    // island unmounted synchronously from there is a root torn down
    // mid-render — React warns once per island per rebuild, and the
    // island's own cleanup can run against a half-committed tree.
    const dying = [...reactRootsRef.current.values()];
    for (const { stopShape } of dying) {
      try { stopShape?.(); } catch { /* already gone */ }
    }
    setTimeout(() => dying.forEach(({ root }) => {
      try { root.unmount(); } catch { /* already gone */ }
    }), 0);
    reactRootsRef.current.clear();

    // ── Preserve the caret across the rebuild ──
    // Everything below is destroyed and recreated, so whatever the user
    // was typing into loses focus, caret and selection. Remember where
    // the caret was and put it back after. Restoring rather than
    // skipping the rebuild keeps the canvas honest — the widgets still
    // redraw, the user just isn't thrown out of the box they were
    // typing in.
    const focused = document.activeElement;
    const caret = focused && focused.id && canvas.contains(focused)
      && (focused.tagName === 'TEXTAREA' || focused.tagName === 'INPUT')
      ? { id: focused.id, start: focused.selectionStart, end: focused.selectionEnd, scroll: focused.scrollTop }
      : null;

    canvas.innerHTML = '';

    // Positions and sizes are stored in the coordinate space of the
    // display they were arranged on (S.widgetLayoutW). Map them into the
    // canvas width in front of us before anything reads them, so a
    // layout built at 1440 fills a 2560 monitor in the same proportions
    // instead of hugging the left half of it. View-only — see
    // lib/hub/rescale.js for why this is never written back on load.
    const canvasW0 = canvas.clientWidth || 0;
    const scaled = rescaleLayout(
      S.widgetPositions || {}, S.widgetSizes || {}, S.widgetLayoutW, canvasW0,
    );
    const layoutPositions = scaled.positions;
    const layoutSizes = scaled.sizes;
    const hasPositions = Object.keys(layoutPositions).length > 0;
    // Widgets added AFTER the canvas went free-position have no saved
    // spot. They used to all land on the same default coordinate, one
    // on top of the next — the three-across rule only ever applied to
    // the pristine grid, which a single drag permanently leaves. These
    // get auto-placed into the next free column below (see placeNew).
    const unplaced = [];

    if (hasPositions) {
      canvas.style.cssText = 'position:relative;flex:1;min-height:calc(100vh - 180px);display:block;';
    } else {
      // Columns deliberately NOT set here — CSS owns them (see
      // #widgetCanvas in index.css). auto-fill with a 300px minimum only
      // ever fitted two across in the OS layout's middle column, so a
      // fourth widget started a new row while a third would have fitted.
      // Leaving it to CSS also means the count reacts to the canvas
      // being resized, which an inline style set once at render cannot.
      canvas.style.cssText = 'flex:1;display:grid;gap:14px;align-content:start;align-items:start;';
    }

    // Links
    S.links.forEach(link => {
      const wrapper = document.createElement('div');
      wrapper.className = 'widget-wrapper' + (hasPositions ? '' : ' snapping');
      wrapper.dataset.linkId = link.id;

      if (hasPositions) {
        const pos = layoutPositions[link.id];
        wrapper.style.cssText = `position:absolute;min-width:280px;max-width:360px;width:300px;user-select:none;left:${pos ? pos.x : 0}px;top:${pos ? pos.y : 0}px;`;
        if (!pos) unplaced.push({ id: link.id, wrapper });
      }

      const island = document.createElement('div');
      island.className = 'card link-island';
      island.id = 'island-' + link.id;

      // Tinted icon chip uses the link's brand colour as the accent ring;
      // the card surface itself stays neutral so it reads as a sibling
      // of the surrounding OS panels rather than a poster.
      const c = link.color || '#1a7a4a';

      const isGH = !!link.ghUser;
      const eyebrow = isGH ? 'WIDGET · GITHUB' : 'WIDGET · LINK';
      const host = link.url.replace(/^https?:\/\//, '').split('/')[0];
      const handle = isGH ? '@' + link.ghUser : host;
      // Live-data Our Apps presets — render a hero-image slot the
      // deferred fetcher (loadLivePreviewIntoLink) fills in after mount.
      const presetMeta = link.presetId ? APP_PRESETS.find(p => p.id === link.presetId) : null;
      const isLivePreset = !!(presetMeta && presetMeta.live);
      const bodyHtml = isGH
        ? `<div class="link-island-body"><div class="gh-skeleton" id="gh-body-${escapeHtml(link.id)}"><div class="sk-stats"><div class="sk-stat"></div><div class="sk-stat"></div><div class="sk-stat"></div></div><div class="sk-repo"></div><div class="sk-repo"></div><div class="sk-repo"></div></div></div>`
        : isLivePreset
          ? `<div class="link-island-body link-island-live" id="lp-body-${escapeHtml(link.id)}"><div class="link-island-live-hero">Loading…</div>${link.notes ? `<div class="link-island-notes">${escapeHtml(link.notes)}</div>` : ''}</div>`
          // escapeHtml, like the live-preset branch one line up. Notes
          // went into innerHTML raw here, so `<img src=x onerror=…>` in
          // a link's notes executed on every hub render — and notes ride
          // in user_data.state, which syncs across that account's
          // devices and is read back on every load.
          : (link.notes ? `<div class="link-island-body"><div class="link-island-notes">${escapeHtml(link.notes)}</div></div>` : '');

      island.innerHTML = `
        <div class="widget-drag-handle" data-drag="${escapeHtml(link.id)}"><span></span></div>
        <div class="link-island-header">
          <div class="link-island-icon" style="background:${escapeHtml(c)}1a;border-color:${escapeHtml(c)}55;color:${escapeHtml(c)};">${escapeHtml(link.icon)}</div>
          <div class="link-island-info">
            <span class="link-island-name">${escapeHtml(eyebrow)}</span>
            <span class="link-island-url">${escapeHtml(handle)}</span>
          </div>
        </div>
        <div class="link-island-brand">
          <div class="link-island-brand-info">
            <div class="link-island-brand-title">${escapeHtml(link.name)}</div>
            <div class="link-island-brand-host">${escapeHtml(host)}</div>
          </div>
          <div class="link-island-actions">
            <a class="link-open-btn" href="${safeUrl(link.url)}" target="_blank" rel="noreferrer" style="color:${escapeHtml(c)};">Open ↗</a>
            <button class="link-del-btn" data-del-link="${escapeHtml(link.id)}">✕</button>
          </div>
        </div>
        ${bodyHtml}
      `;

      // Delete handler
      island.querySelector('[data-del-link]')?.addEventListener('click', e => {
        e.stopPropagation();
        update(prev => ({ ...prev, links: prev.links.filter(l => l.id !== link.id), widgetPositions: (() => { const p = { ...prev.widgetPositions }; delete p[link.id]; return p; })() }));
      });

      wrapper.appendChild(island);
      canvas.appendChild(wrapper);
      makeDraggable(wrapper, link.id);
      makeResizable(wrapper, link.id, layoutSizes);

      if (isGH) loadGHIsland(link, S.ghCache, update);
      else if (isLivePreset) loadLivePreviewIntoLink(link.id, link.url);
    });

    // Hub content widgets (Habits / Holidays) — added via the Add-Widget
    // picker, stored in S.hubWidgets. Same draggable/resizable island
    // shell as links. Habit timers tick via the interval effect below
    // (targeted DOM updates, no canvas rebuild).
    (S.hubWidgets || []).forEach(hw => {
      // A withdrawn widget is skipped rather than deleted — the saved
      // layout keeps the entry so un-retiring it restores the widget in
      // place. Skipping BEFORE the META fallback matters: that fallback
      // is `|| META.habits`, so a retired type would otherwise render as
      // a second Habits card rather than disappearing.
      if (isRetiredWidget(hw.type)) return;
      // Money widgets are the owner's only: skipped the same way, kept in the layout.
      if (!moneyOn && isMoneyWidget(hw.type)) return;
      const wrapper = document.createElement('div');
      wrapper.className = 'widget-wrapper' + (hasPositions ? '' : ' snapping');
      wrapper.dataset.linkId = hw.id;
      if (hasPositions) {
        const pos = layoutPositions[hw.id];
        wrapper.style.cssText = `position:absolute;min-width:280px;max-width:360px;width:300px;user-select:none;left:${pos ? pos.x : 40}px;top:${pos ? pos.y : 40}px;`;
        if (!pos) unplaced.push({ id: hw.id, wrapper, prime: !!primeOf(hw) });
      }

      const island = document.createElement('div');
      island.className = 'card link-island';
      island.id = 'island-' + hw.id;
      const META = {
        habits:      { eyebrow: 'WIDGET · HABITS',      icon: '◷', title: 'Habits',      sub: 'Longest streaks',   body: () => habitsWidgetHtml(S) },
        holidays:    { eyebrow: 'WIDGET · HOLIDAYS',    icon: '✈', title: 'Holidays',    sub: 'Upcoming trips',    body: () => holidaysWidgetHtml(S) },
        // Leaderboard is rendered as a placeholder shell; live data is
        // fetched async after mount (we don't have the leaderboard data
        // synchronously here). The body fills in via fetch + DOM patch.
        leaderboard: { eyebrow: 'WIDGET · LEADERBOARD', icon: '⊿', title: 'Leaderboard', sub: 'Friends · all-time', body: () => `<div class="hub-widget-empty" data-lb-host="${escapeHtml(hw.id)}">Loading leaderboard…</div>` },
        // Vitals / Macros / Calories are interactive React components
        // shared with the mobile hub — rendered as React islands into
        // hosts the mount pass below picks up (see reactRootsRef).
        vitals:      { eyebrow: 'WIDGET · VITALS',      icon: '◐', title: 'Vitals',      sub: 'Weight · sleep · HR', body: () => `<div data-react-widget="vitals"></div>` },
        rotation:    { eyebrow: 'WIDGET · ROTATION',   icon: '◷', title: 'Rotation',   sub: 'Shift · session · holiday', body: () => `<div data-react-widget="rotation"></div>` },
        macros:      { eyebrow: 'WIDGET · MACROS',      icon: '◑', title: 'Macros',      sub: 'Today · net kcal',    body: () => `<div data-react-widget="macros"></div>` },
        calories:    { eyebrow: 'WIDGET · BURN',        icon: '◔', title: 'Calories Burned', sub: 'Activity · net',  body: () => `<div data-react-widget="calories"></div>` },
        'savings-pots':       { eyebrow: 'WIDGET · SAVINGS',    icon: '◒', title: 'Savings pots', sub: 'Progress',      body: () => `<div data-react-widget="savings-pots"></div>` },
        'savings-projection': { eyebrow: 'WIDGET · PROJECTION', icon: '⌁', title: 'Projection',   sub: 'Net · balance', body: () => `<div data-react-widget="savings-projection"></div>` },
        'trading':            { eyebrow: 'WIDGET · TRADING',    icon: '↗', title: 'Trading',      sub: 'Agents · P/L',  body: () => `<div data-react-widget="trading"></div>` },
        goals:                { eyebrow: 'WIDGET · GOALS',      icon: '◈', title: 'Goals',        sub: 'Pinned progress', body: () => `<div data-react-widget="goals"></div>` },
        'body-goal':          { eyebrow: 'WIDGET · BODY GOAL',  icon: '◎', title: 'Body goal',    sub: 'Target · plan',   body: () => `<div data-react-widget="body-goal"></div>` },
        'market':             { eyebrow: 'WIDGET · MARKET',     icon: '↗', title: 'Market',       sub: 'Delayed quotes', body: () => `<div data-react-widget="market"></div>` },
        'news':               { eyebrow: 'WIDGET · NEWS',       icon: '❑', title: 'News',         sub: 'Today\u2019s headlines', body: () => `<div data-react-widget="news"></div>` },
        body:          { eyebrow: 'WIDGET · BODY', icon: '◍', title: 'Body',          sub: '7-day avg · goal',      body: () => `<div data-react-widget="body"></div>` },
        subscriptions: { eyebrow: 'WIDGET · BILLS', icon: '↻', title: 'Subscriptions', sub: 'Monthly burn · renewals', body: () => `<div data-react-widget="subscriptions"></div>` },
      };
      /* A prime card draws its own title row and count chip; the island
         keeps only the drag grip every canvas widget shares. A card with
         no saved size gets one — the packer fits blocks INTO a box, and
         an auto-height wrapper would hand it a height of nothing. */
      if (primeOf(hw)) {
        island.classList.add('prime-island');
        island.innerHTML = `
          <div class="widget-drag-handle" data-drag="${escapeHtml(hw.id)}"><span></span></div>
          <div data-react-widget="prime"></div>
        `;
        const saved = layoutSizes[hw.id] || {};
        if (!saved.w) wrapper.style.width = '440px';
        if (!saved.h) wrapper.style.height = '330px';
        wrapper.appendChild(island);
        canvas.appendChild(wrapper);
        makeDraggable(wrapper, hw.id);
        makeResizable(wrapper, hw.id, layoutSizes);
        const root = createRoot(island.querySelector('[data-react-widget]'));
        root.render(reactWidgetElRef.current(hw));
        const stopShape = observeShape(wrapper);
        reactRootsRef.current.set(hw.id, { root, type: hw.type, stopShape });
        return;
      }

      const meta = META[hw.type] || META.habits;
      const { eyebrow, icon, title, sub } = meta;
      const body = meta.body();

      island.innerHTML = `
        <div class="widget-drag-handle" data-drag="${escapeHtml(hw.id)}"><span></span></div>
        <div class="link-island-header">
          <div class="link-island-icon" style="background:rgba(var(--em-rgb),.10);border-color:rgba(var(--em-rgb),.32);color:var(--em);">${escapeHtml(icon)}</div>
          <div class="link-island-info">
            <span class="link-island-name">${escapeHtml(eyebrow)}</span>
            <span class="link-island-url">${escapeHtml(sub)}</span>
          </div>
          <div class="link-island-actions">
            <button class="link-del-btn" data-del-hw="${escapeHtml(hw.id)}">✕</button>
          </div>
        </div>
        <div class="link-island-brand">
          <div class="link-island-brand-info">
            <div class="link-island-brand-title">${escapeHtml(title)}</div>
          </div>
        </div>
        <div class="link-island-body hub-widget-body">${body}</div>
      `;

      island.querySelector('[data-del-hw]')?.addEventListener('click', e => {
        e.stopPropagation();
        update(prev => ({
          ...prev,
          hubWidgets: (prev.hubWidgets || []).filter(w => w.id !== hw.id),
          widgetPositions: (() => { const p = { ...prev.widgetPositions }; delete p[hw.id]; return p; })(),
        }));
      });

      wrapper.appendChild(island);
      canvas.appendChild(wrapper);
      makeDraggable(wrapper, hw.id);
      makeResizable(wrapper, hw.id, layoutSizes);
      if (hw.type === 'leaderboard') loadLeaderboardIntoWidget(hw.id);
      // Mount React-island bodies (vitals / macros / calories).
      const host = island.querySelector('[data-react-widget]');
      if (host) {
        const root = createRoot(host);
        root.render(reactWidgetElRef.current(hw));
        // Measure the WRAPPER, not the body host. The host sits inside
        // the card's header and padding, so a 300x300 card gives a
        // 300x180 body and classified as "wide" — the attribute has to
        // describe the shape the user actually dragged. The attribute
        // lands on the wrapper too, and every rule is a descendant
        // selector, so nothing else changes.
        //
        // Torn down with the root: renderCanvas rebuilds these wholesale,
        // and an observer left behind would hold a detached node alive.
        const stopShape = observeShape(wrapper);
        reactRootsRef.current.set(hw.id, { root, type: hw.type, stopShape });
      }
    });


    // Put the caret back in the element the user was typing in. Same id,
    // same offsets — the rebuild recreates elements with stable ids.
    if (caret) {
      const el = document.getElementById(caret.id);
      if (el && canvas.contains(el)) {
        el.focus({ preventScroll: true });
        try { el.setSelectionRange(caret.start, caret.end); } catch { /* type doesn't support it */ }
        el.scrollTop = caret.scroll;
      }
    }

    // ── Auto-place widgets added to a free-position canvas ──
    // Masonry into `autoCols(width)` columns: each new widget goes to
    // whichever column currently ends highest, so three fill a row and
    // the fourth starts the next one. Deferred a frame because the
    // React islands mounted just above have not laid out yet and their
    // height decides where the widget below them starts.
    if (unplaced.length) {
      requestAnimationFrame(() => {
        const live = unplaced.filter(u => u.wrapper.isConnected);
        if (!live.length) return;
        const cw = canvas.clientWidth;
        if (!cw) return;
        const cols = autoCols(cw);
        // Grid columns, not an arbitrary division, so a freshly added
        // widget lines up with everything already on the canvas.
        const colSpan = Math.floor(GRID_COLS / cols);
        const colW = Math.round((colSpan * (cw + AUTO_GAP)) / GRID_COLS) - AUTO_GAP;
        const newIds = new Set(live.map(u => u.id));

        // Where each column currently ends. A widget counts towards a
        // column if it overlaps it horizontally at all — widgets the
        // user has dragged do not respect column boundaries.
        const colBottom = new Array(cols).fill(0);
        canvas.querySelectorAll('.widget-wrapper').forEach(w => {
          if (newIds.has(w.dataset.linkId)) return;
          const x = w.offsetLeft, x2 = x + w.offsetWidth, b = w.offsetTop + w.offsetHeight + AUTO_GAP;
          for (let c = 0; c < cols; c++) {
            const cx = c * (colW + AUTO_GAP);
            if (x < cx + colW && x2 > cx) colBottom[c] = Math.max(colBottom[c], b);
          }
        });

        const newPos = {}, newSizes = {};
        for (const u of live) {
          // A prime card takes two columns: its blocks are laid out side
          // by side from ~440px, and one column (~230px on a laptop) would
          // leave it a stack of one-line facts on arrival.
          const span = u.prime && cols >= 2 ? 2 : 1;
          const bottomOf = c => Math.max(...colBottom.slice(c, c + span));
          let c = 0;
          for (let i = 1; i <= cols - span; i++) if (bottomOf(i) < bottomOf(c)) c = i;
          const w = span * colW + (span - 1) * AUTO_GAP;
          const x = c * (colW + AUTO_GAP), y = bottomOf(c);
          u.wrapper.style.left = x + 'px';
          u.wrapper.style.top = y + 'px';
          u.wrapper.style.width = w + 'px';
          for (let k = c; k < c + span; k++) colBottom[k] = y + u.wrapper.offsetHeight + AUTO_GAP;
          newPos[u.id] = { x, y };
          // Width only. Pinning the height here would freeze the widget
          // at whatever its body happened to measure one frame after
          // mount, which for the async widgets is a loading skeleton.
          newSizes[u.id] = { ...(S.widgetSizes || {})[u.id], w };
        }
        growCanvas(canvas);
        update(prev => ({
          ...prev,
          widgetPositions: { ...(prev.widgetPositions || {}), ...newPos },
          widgetSizes:     { ...(prev.widgetSizes || {}),     ...newSizes },
        }));
      });
    }

    growCanvas(canvas);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [S.links, hubWidgetSig, S.holidays, S.habits, S.widgetPositions, S.widgetSizes, S.widgetLayoutW, S.hubSnap]);

  useEffect(() => {
    if (active) renderCanvas();
  }, [active, renderCanvas, isOsLayout]);

  // Re-lay the canvas when the window changes WIDTH.
  //
  // Only width: height changes constantly on mobile as the URL bar
  // slides, and the layout does not depend on it — rebuilding the whole
  // canvas for that would be a lot of work to change nothing. rAF-
  // coalesced so a drag of the window edge does one rebuild per frame at
  // most, and guarded on the width actually differing so a resize event
  // that only moved the height is free.
  const lastCanvasWRef = useRef(0);
  useEffect(() => {
    if (!active) return undefined;
    let raf = 0;
    const onResize = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const w = canvasRef.current?.clientWidth || 0;
        if (!w || w === lastCanvasWRef.current) return;
        lastCanvasWRef.current = w;
        renderCanvas();
      });
    };
    lastCanvasWRef.current = canvasRef.current?.clientWidth || 0;
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [active, renderCanvas]);

  // Tear down any live React islands when HubSection itself unmounts.
  // Deferred a tick — unmounting a root synchronously inside React's
  // own unmount pass triggers a dev warning.
  useEffect(() => () => {
    const roots = [...reactRootsRef.current.values()];
    reactRootsRef.current.clear();
    setTimeout(() => roots.forEach(({ root, stopShape }) => {
      try { stopShape?.(); } catch { /* gone */ }
      try { root.unmount(); } catch { /* gone */ }
    }), 0);
  }, []);

  const primeEditing = primeEdit && (S.hubWidgets || []).find(w => w.id === primeEdit.id);
  const primeEditorNode = primeEditing && primeOf(primeEditing) ? (
    <PrimeEditorPopover
      widget={primeEditing}
      anchorRect={primeEdit.rect}
      pots={(S.savings || []).map(g => ({ id: g.id, name: g.name }))}
      onSet={ids => patchHubWidget(primeEditing.id, w => withBlocks(w, ids))}
      onOpts={(blockId, patch) => patchHubWidget(primeEditing.id, w => withBlockOpts(w, blockId, patch))}
      onTitle={t => patchHubWidget(primeEditing.id, w => ({ ...w, title: t }))}
      onClose={closePrimeEdit}
    />
  ) : null;
  const foodMenuNode = foodMenu ? (
    <QuickFoodMenu anchorRect={foodMenu.rect} userId={userId} update={update}
                   onSearch={openFoodSearch} onClose={closeFoodMenu} />
  ) : null;

  // ── Operator-console layout — both themes, every tier ────────────────
  if (isOsLayout) {
    return (
      <section id="hub" className={`section${active ? ' active' : ''}`}>
        <HubOsLayout
          S={S}
          update={update}
          canvasRef={canvasRef}
          onAddWidget={() => onOpenModal('addLinkModal')}
          onSnapFill={handleSnapToFill}
          onNavigateSettings={onNavigateSettings}
          onNavigateTrack={onNavigateTrack}
          onShowCoinToast={onShowCoinToast}
          onOpenPaywall={onOpenPaywall}
          onCoachAct={onCoachAct}
          onUploadPhoto={handleUploadPhoto}
          onToggleSnap={handleToggleSnap}
          userId={userId}
          onUpgrade={onUpgrade}
        />
        {primeEditorNode}
        {foodMenuNode}
      </section>
    );
  }

  // ── Cream (default) layout ────────────────────────────────────────────
  return (
    <section id="hub" className={`section${active ? ' active' : ''}`}>
      <div className="hub-layout" ref={moduleMenu.rootRef} onContextMenu={moduleMenu.onContextMenu}>
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        >
        <ProfileCard
          profile={S.profile}
          S={S}
          update={update}
          handle={ownHandle}
          onSaveName={name => update(prev => ({ ...prev, profile: { ...prev.profile, name } }))}
          onSaveTagline={tagline => update(prev => ({ ...prev, profile: { ...prev.profile, tagline } }))}
          onUploadPhoto={handleUploadPhoto}
          onAddWidget={() => onOpenModal('addLinkModal')}
          onSnapFill={handleSnapToFill}
          onToggleSnap={handleToggleSnap}
          onNavigateSettings={onNavigateSettings}
          visionState={visionState}
        >
          {/* Trackers sit in the left rail, directly under the Sort button.
              On mobile the .profile-col flips to a row and the rail wraps to
              its own line via CSS — see .profile-col--with-rail in index.css. */}
          <QuickLog S={S} update={update} onNavigateTrack={onNavigateTrack} onShowCoinToast={onShowCoinToast} />
        </ProfileCard>
        </motion.div>
        {/* Widget canvas wrapped in a panel shell so the cream hub
            reads as one consistent panel system (Trackers · Widgets ·
            Friends all share the same border/header treatment).
            The inner #widgetCanvas keeps its imperative drag math —
            position:relative is set inline by renderCanvas so the
            wrapper doesn't change the coordinate system. */}
        <div className="hub-canvas-panel">
          <div className="hub-canvas-panel-head">
            <span className="hub-canvas-panel-label">Widgets</span>
            <span className="hub-canvas-panel-meta">Canvas</span>
          </div>
          <div id="widgetCanvas" className="hub-links-col" ref={canvasRef}></div>
        </div>
        {/* Right rail — Sprint 2: friends list + expanded card. Mock
            data for now; Sprint 3 swaps in a real Supabase query.
            Animation + width handled in CSS so widgetCanvas keeps its
            existing flex behaviour and isn't pushed around. */}
        <aside className="hub-right-col">
          <FriendsRail userId={userId} onUpgrade={onUpgrade} />
        </aside>
      </div>
      <AiCoachWidget S={S} update={update} onOpenPaywall={onOpenPaywall} onCoachAct={onCoachAct} />
      <CoachBriefPanel S={S} update={update} onCoachAct={onCoachAct} userId={userId} />
      {moduleMenu.menuNode}
      {primeEditorNode}
      {foodMenuNode}
    </section>
  );
}

// ── GitHub island loader ──
async function loadGHIsland(link, cache, update) {
  const bodyEl = document.getElementById('gh-body-' + link.id);
  if (!bodyEl) return;
  const data = await fetchGitHub(link.ghUser, cache);
  if (!data || data.user.message) {
    bodyEl.textContent = 'Could not load GitHub data.';
    return;
  }
  const { user, repos } = data;
  // Every field below is written by whoever owns the GitHub account —
  // a repo description is anyone's free text — and this goes into
  // outerHTML. Escape all of it; hrefs must also be http(s) (safeUrl),
  // since escaping alone lets `javascript:` through. Counts are coerced
  // to numbers so a non-numeric value can't carry markup either.
  const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const reposHtml = repos.map(r => `
    <a class="gh-repo" href="${safeUrl(r.html_url)}" target="_blank" rel="noreferrer">
      <div class="gh-repo-name">${escapeHtml(r.name)}</div>
      <div class="gh-repo-desc">${escapeHtml(r.description || 'No description')}</div>
      <div class="gh-repo-meta">
        ${r.language ? `<span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:7px;height:7px;border-radius:7px;background:var(--gold,#c8970a);display:inline-block;"></span>${escapeHtml(r.language)}</span>` : ''}
        <span>★ ${num(r.stargazers_count)}</span>
        <span>⑂ ${num(r.forks_count)}</span>
      </div>
    </a>`).join('');

  const lid = escapeHtml(link.id);
  bodyEl.outerHTML = `
    <div class="link-island-body" id="gh-body-${lid}">
      <div class="gh-username-form">
        <input id="gh-input-${lid}" placeholder="Change username…" value="${escapeHtml(link.ghUser)}">
        <button class="btn btn-primary btn-sm" data-gh-go="${lid}">Go</button>
      </div>
      <div class="gh-stats">
        <div class="gh-stat"><div class="gh-stat-val">${num(user.public_repos)}</div><div class="gh-stat-lbl">Repos</div></div>
        <div class="gh-stat"><div class="gh-stat-val">${num(user.followers)}</div><div class="gh-stat-lbl">Followers</div></div>
        <div class="gh-stat"><div class="gh-stat-val">${num(user.following)}</div><div class="gh-stat-lbl">Following</div></div>
      </div>
      <div class="gh-repos">${reposHtml}</div>
    </div>
  `;

  // Wire up "Go" button to change GitHub user
  const goBtn = document.querySelector(`[data-gh-go="${CSS.escape(String(link.id))}"]`);
  if (goBtn) {
    goBtn.addEventListener('click', () => {
      const input = document.getElementById('gh-input-' + link.id);
      if (!input) return;
      const newUser = input.value.trim();
      if (!newUser) return;
      update(prev => ({
        ...prev,
        links: prev.links.map(l => l.id === link.id ? { ...l, ghUser: newUser, url: `https://github.com/${newUser}` } : l),
        ghCache: (() => { const c = { ...prev.ghCache }; delete c[newUser]; return c; })(),
      }));
    });
  }

  // Update cache
  update(prev => ({ ...prev, ghCache: { ...prev.ghCache, [link.ghUser]: data } }));
}

// Async fetch for the Leaderboard hub widget — friends/all-time top 5,
// patched into the placeholder host span on mount. Read-only summary;
// detailed views live on the dedicated Leaderboard page.
// Async hero-image preview for a live-data preset link. Replaces the
// placeholder slot in #lp-body-{id} once shop-autofill returns
// (cached 24h via fetchAppPreview).
async function loadLivePreviewIntoLink(linkId, url) {
  try {
    const data = await fetchAppPreview(url);
    const body = document.getElementById(`lp-body-${linkId}`);
    if (!body) return;
    const hero = body.querySelector('.link-island-live-hero');
    if (!hero) return;
    if (data && data.imageUrl) {
      // Both values come back from a scrape of a third-party page, so
      // both go through safeUrl before reaching outerHTML.
      hero.outerHTML = `<a class="link-island-live-hero" href="${safeUrl(url)}" target="_blank" rel="noreferrer"><img src="${safeUrl(data.imageUrl)}" alt="" loading="lazy"></a>`;
      // Hide a broken image with a listener, not an inline onerror
      // attribute — an enforced CSP (no 'unsafe-inline') blocks those.
      // The error event is queued as a task, so attaching now is in time.
      body.querySelector('.link-island-live-hero img')
        ?.addEventListener('error', e => { e.currentTarget.style.display = 'none'; }, { once: true });
    } else if (data && data.notes) {
      hero.outerHTML = `<div class="link-island-notes">${escapeHtml(data.notes)}</div>`;
    } else {
      // Nothing scrapeable — drop the loading slot so the card collapses cleanly.
      hero.remove();
      if (!body.children.length) body.remove();
    }
  } catch { /* swallow — body keeps its 'Loading…' label which is fine */ }
}

async function loadLeaderboardIntoWidget(hwId) {
  const host = document.querySelector(`[data-lb-host="${hwId}"]`);
  if (!host) return;
  try {
    const { supabase } = await import('../lib/supabase');
    const session = (await supabase.auth.getSession()).data?.session;
    const token = session?.access_token;
    if (!token) { host.textContent = 'Sign in to see the leaderboard.'; return; }
    const res = await apiFetch('/.netlify/functions/get-leaderboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ scope: 'friends', timeframe: 'alltime' }),
    });
    if (!res.ok) { host.textContent = 'Leaderboard unavailable.'; return; }
    const data = await res.json();
    const rows = (data.rows || []).slice(0, 5);
    if (!rows.length) { host.textContent = 'No friends yet — add some to compete.'; return; }
    const { prestigeBadge } = await import('../lib/ratings/prestige');
    host.outerHTML = `<div class="hub-lb-list" data-go-to="leaderboard" role="link" tabindex="0">${rows.map(r => {
      const badge = prestigeBadge(r.prestige);
      const badgeHtml = badge
        ? `<span class="prestige-badge prestige-badge-sm prestige-${badge.band.key}">${badge.text}</span>`
        : '';
      return `
      <div class="hub-lb-row hub-row-go${r.isSelf ? ' is-self' : ''}">
        <span class="hub-lb-rank">${escapeHtml(r.rank)}</span>
        <span class="hub-lb-name">${escapeHtml(r.username)}</span>
        ${badgeHtml}
        <span class="hub-lb-ovr">${escapeHtml(r.ovr)}</span>
      </div>`;
    }).join('')}</div>`;
  } catch {
    host.textContent = 'Leaderboard unavailable.';
  }
}

