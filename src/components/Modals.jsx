import { useState, useRef, useEffect, lazy, Suspense } from 'react';
import { MONEY_IN_BUILD } from '../lib/money/build';
import { useMoney } from '../lib/money/MoneyContext';
import { supabase } from '../lib/supabase';
import AddMobileWidgetModal from './mobile/AddMobileWidgetModal';
import { appPresetToLink, visibleAppPresets } from '../data/appPresets';
import { applyRelapse, relapseFloor } from '../lib/habits/relapse';
import { WEEKLY_COINS_MAX } from '../utils/helpers';
import { toCut, toQuit, setBudget, isoDay } from '../lib/habits/cutdown';
import { landingLine } from '../lib/habits/landing';
import { STARTER_LADDER } from '../lib/habits/ladder';
import { startFor, beginAt } from '../lib/habits/start';
import { relapseCategory } from '../lib/coach/safety';
import { targetFromName } from '../lib/trackers/done';
import { cleanDays } from '../lib/trackers/days';
import DayPicker from './trackers/DayPicker';
import { readDay, wantByPatch } from '../lib/achievements/wantBy';
import PrimePicker from './widgets/prime/PrimePicker';
import { isSuperseded } from '../lib/hub/primeBlocks';
import { useSubscriptionContext } from '../context/SubscriptionContext';
import { backdropClose } from '../utils/backdropClose';
import { useIsMobile } from '../hooks/useIsMobile';
import Icon from './Icon';
import { tradingWidgetAvailable } from '../lib/trading/enabled';
import { widgetReadiness } from '../lib/widgets/readiness';
import { authFetch } from '../lib/authFetch';
import { parsePrice } from '../lib/shop/price';
import { applyPriceEdit } from '../lib/shop/sweep';
import { markManual } from '../lib/trackers/autoLog';
import {
  emptyHolidayForm, HolidayTabBar, BasicsFields, ItineraryFields, BudgetFields, HOLIDAY_TABS,
} from './holiday/HolidayFormTabs';
import { ask } from '../lib/ask';
import Overlay, { useOnTop } from './ui/Overlay';
import { ratingName } from '../lib/ratings/names';
import { GOALS_A_WEEK, GOAL_AGE_DAYS } from '../lib/ratings/rules';
import { useDesign } from '../hooks/useDesign';

/**
 * ImageField — URL input plus, on mobile, a photo-library picker.
 *
 * A picked photo is resized client-side (long edge `max`, JPEG @ .78 —
 * same treatment as SavingsImagePicker so the user_data blob stays
 * lean) and stored as a data URL in the SAME field a pasted URL would
 * use. Consumers (holiday cards, hub trip widget, shop cards) render
 * either form without changes. On a phone the hidden file input opens
 * the native photo library / camera sheet; desktop keeps URL-only to
 * avoid tempting people into multi-MB uploads from disk.
 */
function ImageField({ label, value, onChange, max = 900, placeholder, id }) {
  const isMobile = useIsMobile();
  const inputRef = useRef(null);
  const isData = (value || '').startsWith('data:');
  function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        onChange(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }
  return (
    <div className="fg">
      <label htmlFor={isData ? undefined : id}>{label}</label>
      {isData ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ width: 56, height: 56, borderRadius: 10, background: `center/cover no-repeat url(${value})`, border: '1px solid var(--border)', flexShrink: 0 }} />
          <span style={{ fontSize: '12px', color: 'var(--text-muted)', flex: 1 }}>Photo attached</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange('')}>Remove</button>
        </div>
      ) : (
        <>
          <input id={id} type="url" placeholder={placeholder} value={value} onChange={e => onChange(e.target.value)} />
          {isMobile && (
            <>
              <input ref={inputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={onFile} />
              <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: '8px', fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={() => inputRef.current?.click()}>
                <Icon name="camera" size={14} /> Add from your photos
              </button>
            </>
          )}
        </>
      )}
    </div>
  );
}

/** One thing, two names: classic says achievement, item and holiday; both newer designs say goal, reward and trip. */
function Say({ classic, now }) { return useDesign().isConsole ? now : classic; }

/** The box every form here is drawn in: always mounted, shown while `open`, and on top of whatever it was opened from. */
function ModalBox({ open, onBackdrop, id, className = '', style, children }) {
  const ref = useRef(null);
  useOnTop(ref, open);
  return (
    <Overlay>
      <div ref={ref} className={`modal-overlay${open ? ' open' : ''}`} id={id} {...backdropClose(onBackdrop)}>
        <div className={`modal ${className}`} style={style}>
          {children}
        </div>
      </div>
    </Overlay>
  );
}

export function Modal({ id, openId, onClose, children, style, className = '' }) {
  return <ModalBox open={openId === id} onBackdrop={() => onClose(id)} id={id} className={className} style={style}>{children}</ModalBox>;
}

// ── Add Widget picker ──
/**
 * One tile in the desktop Add Widget grid.
 *
 * Exists so the readiness gate is applied in ONE place. These were
 * sixteen hand-rolled buttons, and a rule enforced sixteen times is a
 * rule that will be enforced fifteen times by the next person to add a
 * widget.
 *
 * A widget with no data behind it is shown, dimmed, with what unlocks
 * it — and tapping it goes to the page that fills it in rather than
 * adding a card whose only possible state is an empty state.
 */
function HubWidgetTile({ type, icon, title, sub, S, onClose, onAdd, onNavigate, locked, onLocked }) {
  const { ready, need, where } = widgetReadiness(type, S);
  // Hidden, not removed: a prime card now shows this widget's data (see
  // SUPERSEDED in lib/hub/primeBlocks). Hubs that have one keep it.
  if (isSuperseded(type)) return null;
  return (
    <button
      type="button"
      className={`aw-tile${ready && !locked ? '' : ' is-dim'}`}
      title={locked ? `${title} is a Pro feature — upgrade to add it` : ready ? `Add ${title} to your hub` : need}
      onClick={() => {
        onClose('addLinkModal');
        if (locked) { onLocked?.(); return; }
        if (!ready) { if (where) onNavigate?.(where); return; }
        onAdd(type);
      }}
    >
      {locked && <span className="aw-lock" aria-hidden="true">🔒</span>}
      <span className="aw-tile-icon"><Icon name={icon} size={17} strokeWidth={1.75} /></span>
      <span className="aw-tile-t">{title}</span>
      <span className={`aw-tile-s${ready || locked ? '' : ' is-need'}`}>
        {locked ? 'Pro feature' : ready ? sub : need}
      </span>
    </button>
  );
}

function AddLinkModal({ openId, onClose, onSwitchModal, onAddApp, onAddHubWidget, S = {}, onNavigate, userId }) {
  // Our Apps presets are a Pro bonus. Free users see them locked with
  // a PRO badge; clicking routes to the paywall instead of adding.
  const { hasPro } = useSubscriptionContext();
  function openPaywall() {
    onClose('addLinkModal');
    onSwitchModal('paywall:ourApps');
  }
  const tile = { S, onClose, onAdd: onAddHubWidget, onNavigate };
  return (
    <Modal id="addLinkModal" openId={openId} onClose={onClose} className="aw-modal">
      <h3>Add Widget</h3>

      {/* Primes first, and in their own style — see PrimePicker. The
          standalone Savings pots / Projection / Subscriptions / Habits /
          Holidays tiles are gone from here because a prime shows each of
          them as a block. Hubs that already have one keep it. */}
      {openId === 'addLinkModal' && (
        <PrimePicker
          S={S}
          userId={userId}
          widgets={S.hubWidgets || []}
          onAdd={w => { onClose('addLinkModal'); onAddHubWidget(w); }}
        />
      )}

      <span className="aw-section-lbl">Widgets</span>
      <div className="aw-grid">
        <button type="button" className="aw-tile" onClick={() => onSwitchModal('addLinkOnlyModal')}>
          <span className="aw-tile-icon"><Icon name="link" size={17} strokeWidth={1.75} /></span>
          <span className="aw-tile-t">Link</span>
          <span className="aw-tile-s">URL bookmark or GitHub profile</span>
        </button>
        <HubWidgetTile type="vitals" icon="activity" title="Vitals" sub="Weight · sleep · resting HR" {...tile} />
        <HubWidgetTile type="macros" icon="pie-chart" title="Macros" sub="% rings · net calories" {...tile} />
        <HubWidgetTile type="calories" icon="zap" title="Calories Burned" sub="Activity burn · net intake" {...tile} />
        <HubWidgetTile type="goals" icon="target" title="Goals" sub="Pin any goal · progress" {...tile} />
        {/* Body goal is Pro. Locked tiles stay clickable and route to
            the paywall rather than being a dead control. */}
        <HubWidgetTile type="body-goal" icon="target" title="Body Goal" sub="Target weight · plan" {...tile}
          locked={!hasPro} onLocked={() => onSwitchModal('paywall:generic')} />
        <HubWidgetTile type="leaderboard" icon="trophy" title="Leaderboard" sub="Top friends, at a glance" {...tile} />
        <HubWidgetTile type="market" icon="trending-up" title="Market" sub="Delayed quotes" {...tile} />
        <HubWidgetTile type="news" icon="newspaper" title="News" sub="Today’s headlines" {...tile} />
        {/* Owner-only AND web-only. tradingWidgetAvailable() is false in
            native builds, so this never reaches an app-store reviewer. */}
        {tradingWidgetAvailable() && typeof window !== 'undefined' && window.__vantageOwner && (
          <HubWidgetTile type="trading" icon="trending-up" title="Trading" sub="Agents · P/L" {...tile} />
        )}
        {/* Rotation retired 2026-08-16, Body retired later — see
            lib/widgets/retired.js. Existing hubs keep theirs. */}
      </div>

      {/* Our Apps — one-click presets for our own apps, a Pro bonus.
          Free users see them locked (→ paywall). For Pro users, a preset
          with no URL yet renders disabled with its deploy hint.
          Web build only: APP_PRESETS is empty natively (item 119), so
          the heading goes with it rather than sitting over nothing. */}
      {visibleAppPresets().length > 0 && <>
      <span className="aw-section-lbl" style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
        Our Apps
        <span style={{
          fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', fontWeight: 700,
          letterSpacing: 1, padding: '1px 6px', borderRadius: 4,
          background: 'rgba(200,151,10,.14)', color: 'var(--gold, #c8970a)',
          border: '1px solid rgba(200,151,10,.30)',
        }}>PRO</span>
      </span>
      <div className="aw-grid">
        {visibleAppPresets().map(preset => {
          const notDeployed = !preset.url;
          const locked = !hasPro;
          const title = locked
            ? `${preset.name} is a Pro bonus — upgrade to add it`
            : notDeployed ? preset.requires : `Add ${preset.name} to your hub`;
          return (
            <button
              key={preset.id}
              type="button"
              className={`aw-tile${locked || notDeployed ? ' is-dim' : ''}`}
              // Locked tiles stay clickable (→ paywall); only an
              // undeployed app for a Pro user is truly disabled.
              disabled={!locked && notDeployed}
              title={title}
              style={{ cursor: (!locked && notDeployed) ? 'not-allowed' : 'pointer' }}
              onClick={() => {
                if (locked) { openPaywall(); return; }
                if (!notDeployed) onAddApp(preset);
              }}
            >
              {locked && <span className="aw-lock" aria-hidden="true">🔒</span>}
              <span className="aw-tile-icon" style={{
                width: 24, height: 24, borderRadius: 7,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 13, lineHeight: 1,
                background: preset.color + '1a',
                border: '1px solid ' + preset.color + '55',
              }}>{preset.icon}</span>
              <span className="aw-tile-t">{preset.name}</span>
              <span className="aw-tile-s">
                {locked ? 'Pro bonus tool' : notDeployed ? 'Deploy first to enable' : preset.tagline}
              </span>
            </button>
          );
        })}
      </div>
      </>}

      <div className="modal-actions" style={{ marginTop: '14px' }}>
        <button className="btn btn-ghost" onClick={() => onClose('addLinkModal')}>Cancel</button>
      </div>
    </Modal>
  );
}

// ── Add Link ──
function AddLinkOnlyModal({ openId, onClose, onAdd }) {
  const [form, setForm] = useState({ name: '', url: '', icon: '', color: '#1a7a4a', notes: '' });
  function submit() {
    if (!form.name || !form.url) return;
    const ghMatch = form.url.match(/github\.com\/([^/?#]+)/);
    const ghUser = ghMatch ? ghMatch[1] : null;
    onAdd({ id: 'l' + Date.now(), name: form.name, url: form.url, icon: form.icon || '🔗', color: form.color, notes: form.notes, ghUser });
    setForm({ name: '', url: '', icon: '', color: '#1a7a4a', notes: '' });
    onClose('addLinkOnlyModal');
  }
  return (
    <Modal id="addLinkOnlyModal" openId={openId} onClose={onClose}>
      <h3>Add Link</h3>
      <div className="fg"><label>Name</label><input type="text" placeholder="e.g. Twitter" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></div>
      <div className="fg"><label>URL</label><input type="url" placeholder="https://..." value={form.url} onChange={e => setForm(f => ({ ...f, url: e.target.value }))} /></div>
      <div className="fg"><label>Icon (emoji)</label><input type="text" placeholder="🔗" maxLength={2} value={form.icon} onChange={e => setForm(f => ({ ...f, icon: e.target.value }))} /></div>
      <div className="fg"><label>Colour</label><input type="color" value={form.color} onChange={e => setForm(f => ({ ...f, color: e.target.value }))} /></div>
      <div className="fg"><label>Notes (optional)</label><input type="text" placeholder="Brief description..." value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} /></div>
      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={() => onClose('addLinkOnlyModal')}>Cancel</button>
        <button className="btn btn-primary" onClick={submit}>Add</button>
      </div>
    </Modal>
  );
}

// ── Add Achievement ──
// Cap on the coins a single achievement can award. Stops a runaway
// reward (typo or deliberate) from minting a meaningless coin balance.
const MAX_ACH_COINS = 10000;
function clampCoins(v) {
  return Math.min(MAX_ACH_COINS, Math.max(0, parseInt(v) || 0));
}

const PRESET_EMOJIS = [
  '🏆','⭐','💰','🏠','🏃','🎯','📚','💪','🎓','🚗',
  '✈️','🏅','🎮','💻','🎸','🏋️','🌟','💎','🔑','🧘',
  '🎨','🏊','🚴','🌍','📱','🎤','🧠','💼','🏡','🎉',
  '🤝','📈','🍎','⚽','🎵','🧗','🦋','🌱','🔥','👑',
];

/**
 * What a tracker counts toward besides Track (lib/ratings/rules.js). Every
 * tracker counts toward Track, with nothing to choose; this is for the ones
 * that are about your health or other people, whose tick is shared with that
 * number. Tapping the chosen one again clears it. Stored as `category`, with
 * the ids it always had: 'general' for neither.
 *
 * Goals had this picker too, until 2026-12-30. A finished goal counts toward
 * Track whatever it is about, so there is nothing to pick; the category an
 * older one was given stays on it.
 */
function AlsoCountsFor({ value, onChange }) {
  const on = value === 'fitness' || value === 'social' ? value : null;
  return (
    <div className="fg">
      <label id="also-counts-for">Also counts for</label>
      <div role="group" aria-labelledby="also-counts-for" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {['fitness', 'social'].map(id => {
          const active = on === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(active ? 'general' : id)}
              style={{
                padding: '6px 16px', minHeight: 44, borderRadius: 6,
                fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)',
                letterSpacing: 0.6, fontWeight: 600,
                cursor: 'pointer',
                border: active ? '2px solid var(--em)' : '2px solid var(--border)',
                background: active ? 'rgba(var(--em-rgb), 0.12)' : 'transparent',
                color: active ? 'var(--em-text)' : 'var(--text)',
                transition: 'all .12s',
              }}
            >{ratingName(id)}</button>
          );
        })}
      </div>
      <div style={{ fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', color: 'var(--text-muted)', marginTop: 6 }}>
        {on ? `Each tick is shared between ${ratingName('brain')} and ${ratingName(on)}.` : `Every tick counts toward ${ratingName('brain')}.`}
      </div>
    </div>
  );
}

/**
 * "Link a tracker" on an achievement — see lib/achievements/trackerLink.
 *
 * Two ways to count, because people mean two different things by the
 * same sentence: WEEKLY is the goal exactly as said ("5 times a week,
 * for 4 weeks" — a missed week resets it); COUNT is the forgiving one
 * ("20 sessions, whenever"). The one-line summary under the fields reads
 * the choice back in words, so what the tracker will count is never a
 * guess.
 *
 * `value` is the form's link draft: null (not linked) or
 * { trackerId, mode, perWeek, weeks, count }.
 */
function TrackerLinkFields({ trackers = [], value, onChange, relinking }) {
  const list = trackers.filter(t => t && t.id);
  const on = !!(value && value.trackerId);
  const t = on ? list.find(x => x.id === value.trackerId) : null;
  const set = patch => onChange({ ...(value || {}), ...patch });
  const num = (v, lo, hi) => (v === '' ? '' : Math.min(hi, Math.max(lo, Math.round(Number(v) || lo))));
  const summary = !on ? null
    : !t ? 'That tracker no longer exists — pick another.'
    : value.mode === 'count'
      ? `Completes after ${value.count || '…'} ${t.name} logs, in any pattern.`
      : `Completes after ${value.weeks || '…'} weeks in a row of ${value.perWeek || '…'}× ${t.name} a week. A missed week starts the run again.`;
  return (
    <div className="fg ach-link">
      <label>Count it with a tracker</label>
      {list.length === 0 ? (
        <div className="ach-link-empty">Add a tracker in Track first — then it can fill this in for you.</div>
      ) : (
        <>
          <select
            value={on ? value.trackerId : ''}
            onChange={e => {
              const id = e.target.value;
              if (!id) { onChange(null); return; }
              const tr = list.find(x => x.id === id);
              onChange({
                mode: value?.mode || 'weekly',
                perWeek: value?.perWeek || Number(tr?.weeklyTarget) || 3,
                weeks: value?.weeks || 4,
                count: value?.count || 20,
                trackerId: id,
              });
            }}
          >
            <option value="">Not linked — I’ll tick it myself</option>
            {list.map(tr => <option key={tr.id} value={tr.id}>{tr.name}</option>)}
          </select>
          {on && (
            <>
              <div className="ach-link-modes" role="radiogroup" aria-label="How to count">
                {[['weekly', 'Weekly goal', 'Strict — every week counts'], ['count', 'Simple count', 'Wiggle room — any pattern']].map(([m, name, sub]) => (
                  <button
                    key={m} type="button" role="radio" aria-checked={value.mode === m}
                    className={`ach-link-mode${value.mode === m ? ' is-on' : ''}`}
                    onClick={() => set({ mode: m })}
                  >
                    <span className="ach-link-mode-t">{name}</span>
                    <span className="ach-link-mode-s">{sub}</span>
                  </button>
                ))}
              </div>
              {value.mode === 'count' ? (
                <div className="ach-link-row">
                  <input type="number" min="1" max="1000" inputMode="numeric" value={value.count ?? ''}
                         onChange={e => set({ count: num(e.target.value, 1, 1000) })} aria-label="Total logs" />
                  <span>logs in total</span>
                </div>
              ) : (
                <div className="ach-link-row">
                  <input type="number" min="1" max="7" inputMode="numeric" value={value.perWeek ?? ''}
                         onChange={e => set({ perWeek: num(e.target.value, 1, 7) })} aria-label="Times per week" />
                  <span>× a week, for</span>
                  <input type="number" min="1" max="52" inputMode="numeric" value={value.weeks ?? ''}
                         onChange={e => set({ weeks: num(e.target.value, 1, 52) })} aria-label="Weeks in a row" />
                  <span>weeks</span>
                </div>
              )}
              <div className="ach-link-sum">
                {summary} {relinking ? 'Counting starts from today.' : 'Counting starts when you create it.'}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

/** A form draft → the stored link, stamping `since` the first time (or
 *  when what is being counted changes — a new rule is a fresh start). */
function linkForSave(draft, prevLink, now = Date.now()) {
  if (!draft || !draft.trackerId) return null;
  const clean = {
    trackerId: draft.trackerId,
    mode: draft.mode === 'count' ? 'count' : 'weekly',
    perWeek: Math.min(7, Math.max(1, Number(draft.perWeek) || 3)),
    weeks: Math.min(52, Math.max(1, Number(draft.weeks) || 4)),
    count: Math.min(1000, Math.max(1, Number(draft.count) || 20)),
  };
  const same = prevLink && prevLink.trackerId === clean.trackerId && prevLink.mode === clean.mode;
  return { ...clean, since: same && prevLink.since ? prevLink.since : now };
}

/** A day you'd like it done by. Optional, and only shown back to you (lib/achievements/wantBy.js). */
function WantByField({ id, value, onChange }) {
  return (
    <div className="fg">
      <label htmlFor={id}>I’d like it done by <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span></label>
      <input id={id} type="date" value={value} onChange={e => onChange(e.target.value)} />
    </div>
  );
}

function AddAchievementModal({ openId, onClose, onAdd, trackers }) {
  const [form, setForm] = useState({ name: '', desc: '', icon: '', coins: '', link: null, wantBy: '' });
  function submit() {
    if (!form.name) return;
    const link = linkForSave(form.link, null);
    onAdd({
      ...(link ? { link } : {}),
      ...wantByPatch(form.wantBy),
      id: 'a' + Date.now(),
      name: form.name,
      desc: form.desc,
      icon: form.icon || '🏆',
      x: 40 + Math.random() * 360,
      y: 40 + Math.random() * 260,
      completed: false,
      coins: clampCoins(form.coins),
      category: 'general',
      createdAt: Date.now(),
    });
    setForm({ name: '', desc: '', icon: '', coins: '', link: null, wantBy: '' });
    onClose('addAchievementModal');
  }
  return (
    <Modal id="addAchievementModal" openId={openId} onClose={onClose}>
      <h3><Say classic="New Achievement" now="New goal" /></h3>
      <div className="fg"><label>Title</label><input type="text" placeholder="e.g. Run a half marathon" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></div>
      <div className="fg"><label>Description</label><input type="text" placeholder="e.g. Build emergency fund" value={form.desc} onChange={e => setForm(f => ({ ...f, desc: e.target.value }))} /></div>
      <div className="fg">
        <label>Icon</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '8px' }}>
          {PRESET_EMOJIS.map(e => (
            <button
              key={e}
              type="button"
              onClick={() => setForm(f => ({ ...f, icon: e }))}
              style={{
                fontSize: '18px', padding: '4px', borderRadius: '7px', cursor: 'pointer', lineHeight: 1,
                border: form.icon === e ? '2px solid var(--em)' : '2px solid transparent',
                background: form.icon === e ? 'rgba(42,158,98,0.15)' : 'rgba(0,0,0,0.06)',
                transition: 'all .12s',
              }}
            >{e}</button>
          ))}
        </div>
        <input type="text" placeholder="Or type a custom emoji…" maxLength={2} value={form.icon} onChange={e => setForm(f => ({ ...f, icon: e.target.value }))} />
      </div>
      <div className="fg"><label>⬡ Coin Reward on Completion</label><input type="number" placeholder="e.g. 50" min="0" max={MAX_ACH_COINS} value={form.coins} onChange={e => setForm(f => ({ ...f, coins: e.target.value }))} /><span style={{ fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>Max {MAX_ACH_COINS.toLocaleString()} ⬡ per <Say classic="achievement" now="goal" />.</span></div>
      <TrackerLinkFields trackers={trackers} value={form.link} onChange={link => setForm(f => ({ ...f, link }))} />
      <WantByField id="ach-add-by" value={form.wantBy} onChange={wantBy => setForm(f => ({ ...f, wantBy }))} />
      {/* The spacing rule, stated at the moment it starts applying.
          Hiding it made the rating feel arbitrary to anyone who noticed
          their completions weren't moving it. */}
      <div className="ach-rule-note">
        Coins pay out the moment you complete this. Finish it at least
        {' '}{GOAL_AGE_DAYS} days after you make it and it is worth three days of
        {' '}{ratingName('brain')} on your rating too, up to {GOALS_A_WEEK} goals a week.
      </div>
      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={() => onClose('addAchievementModal')}>Cancel</button>
        <button className="btn btn-primary" onClick={submit}>Create</button>
      </div>
    </Modal>
  );
}

// ── Edit Achievement ──
function EditAchievementModal({ openId, onClose, achievements, onEdit, onDelete, trackers }) {
  // openId format: 'editAchievementModal:${id}'. Mirrors EditHabitModal
  // — keeps the parsing pattern consistent across edit modals.
  const isOpen = typeof openId === 'string' && openId.startsWith('editAchievementModal:');
  const achId = isOpen ? openId.split(':')[1] : null;
  const ach = achId ? (achievements || []).find(a => a.id === achId) : null;

  const [form, setForm] = useState({ name: '', desc: '', icon: '', coins: '', link: null, wantBy: '' });

  // Sync form when the target achievement changes (i.e. modal opens
  // for a new id). Don't sync on every render — that wipes user edits.
  useEffect(() => {
    if (ach) {
      setForm({
        name: ach.name || '',
        desc: ach.desc || '',
        icon: ach.icon || '',
        coins: ach.coins != null ? String(ach.coins) : '',
        link: ach.link && ach.link.trackerId ? { ...ach.link } : null,
        wantBy: readDay(ach.wantBy) || '',
      });
    }
  }, [achId]);

  if (!isOpen || !ach) return null;

  function submit() {
    if (!form.name.trim()) return;
    onEdit(achId, {
      name: form.name.trim(),
      desc: form.desc.trim(),
      icon: form.icon || ach.icon || '🏆',
      coins: clampCoins(form.coins),
      // `category` is left out: whatever the goal was filed under stays on it.
      // null clears it — an unlinked achievement goes back to a manual tick.
      link: linkForSave(form.link, ach.link),
      ...wantByPatch(form.wantBy, ach.wantBy),
    });
    onClose(openId);
  }

  async function handleDelete() {
    if (!(await ask({ title: 'Delete this goal?', body: 'Its links to other goals go with it. This can’t be undone.', yes: 'Delete the goal', danger: true, classic: 'Delete this achievement? Any connections to/from it will be removed too. This cannot be undone.' }))) return;
    onDelete(achId);
    onClose(openId);
  }

  return (
    <Modal id={openId} openId={openId} onClose={onClose}>
      <h3><Say classic="Edit Achievement" now="Edit goal" /></h3>
      <div className="fg"><label>Title</label><input type="text" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></div>
      <div className="fg"><label>Description</label><input type="text" value={form.desc} onChange={e => setForm(f => ({ ...f, desc: e.target.value }))} /></div>
      <div className="fg">
        <label>Icon</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '8px' }}>
          {PRESET_EMOJIS.map(e => (
            <button
              key={e}
              type="button"
              onClick={() => setForm(f => ({ ...f, icon: e }))}
              style={{
                fontSize: '18px', padding: '4px', borderRadius: '7px', cursor: 'pointer', lineHeight: 1,
                border: form.icon === e ? '2px solid var(--em)' : '2px solid transparent',
                background: form.icon === e ? 'rgba(42,158,98,0.15)' : 'rgba(0,0,0,0.06)',
                transition: 'all .12s',
              }}
            >{e}</button>
          ))}
        </div>
        <input type="text" placeholder="Or type a custom emoji…" maxLength={2} value={form.icon} onChange={e => setForm(f => ({ ...f, icon: e.target.value }))} />
      </div>
      <div className="fg"><label>⬡ Coin Reward on Completion</label><input type="number" min="0" max={MAX_ACH_COINS} value={form.coins} onChange={e => setForm(f => ({ ...f, coins: e.target.value }))} /><span style={{ fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>Max {MAX_ACH_COINS.toLocaleString()} ⬡ per <Say classic="achievement" now="goal" />.</span></div>
      {!ach.completed && (
        <TrackerLinkFields
          trackers={trackers}
          value={form.link}
          onChange={link => setForm(f => ({ ...f, link }))}
          relinking={!(ach.link && form.link && ach.link.trackerId === form.link.trackerId && ach.link.mode === form.link.mode)}
        />
      )}
      {!ach.completed && <WantByField id="ach-edit-by" value={form.wantBy} onChange={wantBy => setForm(f => ({ ...f, wantBy }))} />}
      {ach.completed && (
        <div style={{
          padding: '10px 12px', borderRadius: '8px', marginBottom: '12px',
          background: 'rgba(200,151,10,0.10)', border: '1px solid rgba(200,151,10,0.32)',
          fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', color: 'var(--text)',
          lineHeight: 1.5,
        }}>
          This <Say classic="achievement" now="goal" /> is completed. Editing the coin reward won't refund or re-award coins —
          that's intentional so historical reward totals stay honest.
        </div>
      )}
      <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
        <button className="btn btn-ghost" onClick={handleDelete} style={{ color: 'rgb(220,60,60)' }}>Delete</button>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button className="btn btn-ghost" onClick={() => onClose(openId)}>Cancel</button>
          <button className="btn btn-primary" onClick={submit}>Save</button>
        </div>
      </div>
    </Modal>
  );
}

// ── Add Tracker ──
function AddTrackerModal({ openId, onClose, onAdd }) {
  const [form, setForm] = useState({ name: '', type: 'boolean', unit: '', goal: '', dailyGoal: '', color: '#1a7a4a', weeklyTarget: '', weeklyCoins: '', category: 'general', days: null });
  const isNumber = form.type === 'number';
  const days = cleanDays(form.days);          // chosen days set the week: five days is five a week
  function submit() {
    if (!form.name) return;
    onAdd({
      id: 't' + Date.now(),
      name: form.name,
      type: form.type,
      unit: form.unit,
      goal: parseFloat(form.goal) || null,
      dailyGoal: form.type === 'number' ? (parseFloat(form.dailyGoal) || null) : null,
      color: form.color,
      weeklyTarget: days ? days.length : parseInt(form.weeklyTarget) || null,
      // Capped at 50 — the reward is paid every week the goal is met.
      weeklyCoins: Math.min(WEEKLY_COINS_MAX, parseInt(form.weeklyCoins) || 0) || null,
      category: form.category || 'general',
      ...(days ? { days } : null),
    });
    setForm({ name: '', type: 'boolean', unit: '', goal: '', dailyGoal: '', color: '#1a7a4a', weeklyTarget: '', weeklyCoins: '', category: 'general', days: null });
    onClose('addTrackerModal');
  }
  return (
    <Modal id="addTrackerModal" openId={openId} onClose={onClose}>
      <h3><Say classic="New Tracker" now="New tracker" /></h3>
      <div className="fg"><label>Name</label><input type="text" placeholder="e.g. Gym Session" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></div>
      <div className="fg">
        <label>Type</label>
        <select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
          <option value="boolean">✓ / ✗  (Yes or No)</option>
          <option value="number">Number (e.g. amount saved)</option>
        </select>
      </div>
      {isNumber && <div className="fg"><label>Unit</label><input type="text" placeholder="£, g, km..." value={form.unit} onChange={e => setForm(f => ({ ...f, unit: e.target.value }))} /></div>}
      {isNumber && <div className="fg"><label>Daily target <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(the day only ticks once it's reached)</span></label><input type="number" min="0" step="any" placeholder={targetFromName(form.name) ? String(targetFromName(form.name)) : 'e.g. 10000'} value={form.dailyGoal} onChange={e => setForm(f => ({ ...f, dailyGoal: e.target.value }))} /></div>}
      {isNumber && <div className="fg"><label>Monthly Target</label><input type="number" placeholder="500" value={form.goal} onChange={e => setForm(f => ({ ...f, goal: e.target.value }))} /></div>}
      <DayPicker value={days} onChange={v => setForm(f => ({ ...f, days: v }))} testId="tracker-add-days" />
      <div className="fg"><label>Colour</label><input type="color" value={form.color} onChange={e => setForm(f => ({ ...f, color: e.target.value }))} /></div>
      <div style={{ borderTop: '1px solid var(--border-lt)', margin: '14px 0' }}></div>
      <div style={{ fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', color: 'var(--em-mid)', letterSpacing: '2px', textTransform: 'uppercase', marginBottom: '10px' }}>⬡ Weekly Coin Challenge (optional)</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
        <div className="fg" style={{ marginBottom: 0 }}><label>Times per week</label><input type="number" placeholder="e.g. 5" min="1" max="7" value={days ? days.length : form.weeklyTarget} disabled={!!days} onChange={e => setForm(f => ({ ...f, weeklyTarget: e.target.value }))} /></div>
        <div className="fg" style={{ marginBottom: 0 }}><label>⬡ Coins reward</label><input type="number" placeholder="e.g. 10" min="1" max={WEEKLY_COINS_MAX} value={form.weeklyCoins} onChange={e => setForm(f => ({ ...f, weeklyCoins: e.target.value }))} /></div>
      </div>
      <div style={{ fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', color: 'var(--text-muted)', marginTop: '6px' }}>{days ? `${days.length === 1 ? 'One day' : `${days.length} days`} a week, from the days you picked. ` : ''}Hit the weekly target to earn coins every week.</div>
      <div style={{ borderTop: '1px solid var(--border-lt)', margin: '14px 0' }}></div>
      <AlsoCountsFor value={form.category} onChange={v => setForm(f => ({ ...f, category: v }))} />
      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={() => onClose('addTrackerModal')}>Cancel</button>
        <button className="btn btn-primary" onClick={submit}>Add</button>
      </div>
    </Modal>
  );
}

// ── Multi-log modal ──
function MultiLogModal({ openId, onClose, trackers, multiSelectedDays, onSave }) {
  function submit() {
    const logs = {};
    trackers.forEach(t => {
      const el = document.getElementById('mlog-' + t.id);
      if (!el) return;
      if (t.type === 'boolean') { if (el.checked) logs[t.id] = true; }
      else { const v = parseFloat(el.value); if (!isNaN(v) && v !== 0) logs[t.id] = v; }
    });
    onSave(logs);
    onClose('multiLogModal');
  }
  return (
    <Modal id="multiLogModal" openId={openId} onClose={onClose}>
      <h3>Log for {multiSelectedDays.length} selected day{multiSelectedDays.length !== 1 ? 's' : ''}</h3>
      <div>
        {!trackers.length
          ? <div style={{ color: 'var(--text-muted)', fontFamily: 'var(--mono)', fontSize: '12px' }}>Add trackers first.</div>
          : trackers.map(t => (
            <div key={t.id} className="log-entry-row">
              <label className="log-entry-label">
                <div className="log-dot" style={{ background: t.color }}></div>
                {t.name}
              </label>
              {t.type === 'boolean'
                ? <input type="checkbox" className="log-checkbox" id={`mlog-${t.id}`} />
                : <input type="number" className="log-number-input" id={`mlog-${t.id}`} placeholder={t.unit || '0'} />
              }
            </div>
          ))
        }
      </div>
      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={() => onClose('multiLogModal')}>Cancel</button>
        <button className="btn btn-primary" onClick={submit}>Apply to All</button>
      </div>
    </Modal>
  );
}

// Integer coin value of a free-text price ("£149.99", "$1,299", "10")
// at £1 = 1 coin, rounded. Returns null if there's no price to read.
// Same reader as every total on the Shop page (lib/shop/price.js), so
// "1.299,99 €" mirrors as 1300, not 1.
function priceToCoins(str) {
  const { value } = parsePrice(str);
  return value == null ? null : Math.round(value);
}

// ── Add Shop Item ──
function AddShopModal({ openId, onClose, onAdd, categories = [] }) {
  const [form, setForm] = useState({ name: '', price: '', url: '', imageUrl: '', priority: 'med', notes: '', coinCost: '', categoryId: '' });
  const [status, setStatus] = useState('');
  const [fetching, setFetching] = useState(false);
  // Until the user edits the coin field themselves, it tracks the price
  // (£1 = 1 coin). Once they touch it, we stop mirroring so their value
  // is respected.
  const [coinTouched, setCoinTouched] = useState(false);
  const timerRef = useRef(null);

  // Apply a new price and, unless the coin field has been hand-edited,
  // mirror it into coinCost.
  function applyPrice(f, price) {
    if (coinTouched) return { ...f, price };
    const coins = priceToCoins(price);
    return { ...f, price, coinCost: coins != null ? String(coins) : '' };
  }

  async function runAutofill(url) {
    if (!url || !url.startsWith('http')) return;
    setStatus('⏳ Fetching product info…');
    setFetching(true);
    try {
      // Routed through a Netlify function — calling Anthropic / fetching
      // arbitrary URLs from the browser is blocked by CORS and would
      // also leak the API key. The function does OG / JSON-LD / Twitter
      // Card extraction server-side. No API spend.
      const resp = await authFetch('/.netlify/functions/shop-autofill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      const data = await resp.json();
      if (data && data.ok && (data.name || data.imageUrl)) {
        setForm(f => {
          const price = f.price || data.price || '';
          const base = {
            ...f,
            name:     f.name     || data.name     || '',
            imageUrl: data.imageUrl || f.imageUrl || '',
            notes:    f.notes    || data.notes    || '',
          };
          // Mirror the auto-filled price into coins too (unless hand-edited).
          return applyPrice(base, price);
        });
        setStatus('✓ Auto-filled from URL');
      } else {
        setStatus('Could not extract info — fill in manually');
      }
    } catch {
      setStatus('Auto-fill unavailable — fill in manually');
    }
    setFetching(false);
  }

  function handleUrlChange(val) {
    setForm(f => ({ ...f, url: val }));
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => runAutofill(val), 900);
  }

  function submit() {
    if (!form.name) return;
    onAdd({
      id: 's' + Date.now(),
      name: form.name,
      categoryId: form.categoryId || null,
      price: form.price,
      url: form.url,
      imageUrl: form.imageUrl,
      priority: form.priority,
      notes: form.notes,
      coinCost: parseInt(form.coinCost) || 0,
      bought: false,
      // When it joined the list: "Recently added" sorts by it, and price
      // history seeds from it. Items from before this key keep sorting
      // by list position.
      addedAt: Date.now(),
    });
    setForm({ name: '', price: '', url: '', imageUrl: '', priority: 'med', notes: '', coinCost: '', categoryId: '' });
    setStatus('');
    setCoinTouched(false);
    onClose('addShopModal');
  }

  return (
    <Modal id="addShopModal" openId={openId} onClose={onClose}>
      <h3><Say classic="Add Item" now="Add a reward" /></h3>
      <div className="fg">
        <label htmlFor="shop-add-url">Link (optional — paste to auto-fill)</label>
        <div style={{ display: 'flex', gap: '8px' }}>
          <input id="shop-add-url" aria-describedby="shop-add-status" type="url" placeholder="https://amazon.co.uk/..." style={{ flex: 1 }} value={form.url} onChange={e => handleUrlChange(e.target.value)} />
          <button className="btn btn-ghost btn-sm" disabled={fetching} onClick={() => runAutofill(form.url)} style={{ whiteSpace: 'nowrap', flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 5 }}>Fill <Icon name="arrow-down" size={13} /></button>
        </div>
        <div id="shop-add-status" role="status" style={{ fontFamily: 'var(--mono)', fontSize: '12px', color: status.startsWith('✓') ? 'var(--em-text)' : 'var(--text-muted)', marginTop: '5px', minHeight: '16px' }}>{status}</div>
      </div>
      <div className="fg"><label htmlFor="shop-add-name"><Say classic="Item Name" now="What it is" /></label><input id="shop-add-name" type="text" placeholder="e.g. AirPods Pro" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></div>
      <div className="fg"><label htmlFor="shop-add-price">Price (optional)</label><input id="shop-add-price" type="text" placeholder="£149.99" value={form.price} onChange={e => setForm(f => applyPrice(f, e.target.value))} /></div>
      <ImageField id="shop-add-image" label="Image (optional)" placeholder="Auto-filled from link, or paste directly" max={600} value={form.imageUrl} onChange={v => setForm(f => ({ ...f, imageUrl: v }))} />
      <div className="fg">
        <label htmlFor="shop-add-priority">Priority</label>
        <select id="shop-add-priority" value={form.priority} onChange={e => setForm(f => ({ ...f, priority: e.target.value }))}>
          <option value="high">High — want soon</option>
          <option value="med">Medium</option>
          <option value="low">Low — nice to have</option>
        </select>
      </div>
      <div className="fg">
        <label htmlFor="shop-add-category">Category</label>
        <select id="shop-add-category" value={form.categoryId} onChange={e => setForm(f => ({ ...f, categoryId: e.target.value }))}>
          <option value="">Uncategorised</option>
          {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div className="fg"><label htmlFor="shop-add-notes">Notes</label><input id="shop-add-notes" type="text" placeholder="Why you want it, alternatives..." value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} /></div>
      <div className="fg">
        <label htmlFor="shop-add-coins">⬡ Coin Cost (optional)</label>
        <input id="shop-add-coins" aria-describedby="shop-add-coins-hint" type="number" placeholder="e.g. 100" min="0" value={form.coinCost}
          onChange={e => { setCoinTouched(true); setForm(f => ({ ...f, coinCost: e.target.value })); }} />
        <div id="shop-add-coins-hint" style={{ fontFamily: 'var(--mono)', fontSize: '12px', color: 'var(--text-muted)', marginTop: '5px' }}>
          {coinTouched ? 'Custom coin cost.' : 'Auto-matches the price (£1 = 1 ⬡). Edit to override.'}
        </div>
      </div>
      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={() => onClose('addShopModal')}>Cancel</button>
        <button className="btn btn-primary" onClick={submit}><Say classic="Add Item" now="Add reward" /></button>
      </div>
    </Modal>
  );
}

// ── Edit Shop Item ──
function EditShopModal({ openId, onClose, shopItems, categories = [], onEdit, onDelete }) {
  const isOpen = typeof openId === 'string' && openId.startsWith('editShopModal:');
  const itemId = isOpen ? openId.split(':')[1] : null;
  const item = itemId ? (shopItems || []).find(s => s.id === itemId) : null;
  const [form, setForm] = useState({ name: '', price: '', url: '', imageUrl: '', priority: 'med', notes: '', coinCost: '', categoryId: '' });
  useEffect(() => {
    if (item) setForm({
      name: item.name || '',
      price: item.price || '',
      url: item.url || '',
      imageUrl: item.imageUrl || '',
      priority: item.priority || 'med',
      notes: item.notes || '',
      coinCost: item.coinCost ? String(item.coinCost) : '',
      categoryId: item.categoryId || '',
    });
  }, [itemId]);
  if (!isOpen || !item) return null;
  function submit() {
    if (!form.name) return;
    onEdit(itemId, {
      name: form.name,
      price: form.price,
      url: form.url,
      imageUrl: form.imageUrl,
      priority: form.priority,
      notes: form.notes,
      coinCost: parseInt(form.coinCost) || 0,
      categoryId: form.categoryId || null,
    });
    onClose(openId);
  }
  async function handleDelete() {
    if (!(await ask({ title: 'Delete this reward?', body: 'This can’t be undone.', yes: 'Delete', danger: true, classic: 'Delete this item? This cannot be undone.' }))) return;
    onDelete(itemId);
    onClose(openId);
  }
  return (
    <Modal id={openId} openId={openId} onClose={onClose}>
      <h3><Say classic="Edit Item" now="Edit reward" /></h3>
      <div className="fg"><label htmlFor="shop-edit-name"><Say classic="Item Name" now="What it is" /></label><input id="shop-edit-name" type="text" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></div>
      <div className="fg"><label htmlFor="shop-edit-price">Price (optional)</label><input id="shop-edit-price" type="text" placeholder="£149.99" value={form.price} onChange={e => setForm(f => ({ ...f, price: e.target.value }))} /></div>
      <div className="fg"><label htmlFor="shop-edit-url">Link (optional)</label><input id="shop-edit-url" type="url" placeholder="https://..." value={form.url} onChange={e => setForm(f => ({ ...f, url: e.target.value }))} /></div>
      <ImageField id="shop-edit-image" label="Image (optional)" placeholder="https://..." max={600} value={form.imageUrl} onChange={v => setForm(f => ({ ...f, imageUrl: v }))} />
      <div className="fg">
        <label htmlFor="shop-edit-priority">Priority</label>
        <select id="shop-edit-priority" value={form.priority} onChange={e => setForm(f => ({ ...f, priority: e.target.value }))}>
          <option value="high">High — want soon</option>
          <option value="med">Medium</option>
          <option value="low">Low — nice to have</option>
        </select>
      </div>
      <div className="fg">
        <label htmlFor="shop-edit-category">Category</label>
        <select id="shop-edit-category" value={form.categoryId} onChange={e => setForm(f => ({ ...f, categoryId: e.target.value }))}>
          <option value="">Uncategorised</option>
          {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div className="fg"><label htmlFor="shop-edit-notes">Notes</label><input id="shop-edit-notes" type="text" value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} /></div>
      <div className="fg"><label htmlFor="shop-edit-coins">⬡ Coin Cost (optional)</label><input id="shop-edit-coins" type="number" min="0" value={form.coinCost} onChange={e => setForm(f => ({ ...f, coinCost: e.target.value }))} /></div>
      <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
        <button className="btn btn-ghost" onClick={handleDelete} style={{ color: 'rgb(220,60,60)' }}>Delete</button>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button className="btn btn-ghost" onClick={() => onClose(openId)}>Cancel</button>
          <button className="btn btn-primary" onClick={submit}>Save</button>
        </div>
      </div>
    </Modal>
  );
}

// ── Add Category ──
function AddCategoryModal({ openId, onClose, onAdd }) {
  const [name, setName] = useState('');
  function submit() {
    if (!name.trim()) return;
    onAdd({ id: 'c' + Date.now(), name: name.trim() });
    setName('');
    onClose('addCategoryModal');
  }
  return (
    <Modal id="addCategoryModal" openId={openId} onClose={onClose}>
      <h3><Say classic="New Category" now="New category" /></h3>
      <div className="fg"><label>Category Name</label><input type="text" placeholder="e.g. Clothes, Tech, Books" value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && submit()} /></div>
      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={() => onClose('addCategoryModal')}>Cancel</button>
        <button className="btn btn-primary" onClick={submit}>Create</button>
      </div>
    </Modal>
  );
}

// ── Coin History ──
function CoinHistoryModal({ openId, onClose, coins, coinHistory }) {
  return (
    <Modal id="coinHistoryModal" openId={openId} onClose={onClose} style={{ maxWidth: '420px' }}>
      <h3>⬡ Coin Wallet</h3>
      <div style={{ textAlign: 'center', padding: '16px 0 8px' }}>
        <div style={{ fontFamily: 'var(--mono)', fontSize: '42px', fontWeight: 700, color: 'var(--gold-text)' }}>{coins}</div>
        <div style={{ fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', color: 'var(--text-muted)', letterSpacing: '2px', textTransform: 'uppercase', marginTop: '4px' }}>Available Coins</div>
      </div>
      <div style={{ fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', color: 'var(--text-muted)', letterSpacing: '1.5px', textTransform: 'uppercase', marginTop: '8px' }}>History</div>
      <div className="coin-history-list">
        {(!coinHistory || coinHistory.length === 0)
          ? <div style={{ textAlign: 'center', fontFamily: 'var(--mono)', fontSize: '12px', color: 'var(--text-muted)', padding: '20px' }}>No transactions yet — complete achievements to earn coins!</div>
          : coinHistory.slice(0, 30).map((h, i) => {
            const pos = h.amount > 0;
            const label = h.type === 'earn' ? '⬡ Earned — ' : h.type === 'spend' ? '⬡ Spent on ' : '⬡ Refund — ';
            const ts = new Date(h.ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
            return (
              <div key={i} className="coin-hist-row">
                <div>
                  <div className="coin-hist-label">{label}{h.label}</div>
                  <div style={{ fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', color: 'var(--text-muted)' }}>{ts}</div>
                </div>
                <div className={`coin-hist-amount ${pos ? 'pos' : 'neg'}`}>{pos ? '+' : ''}{h.amount}</div>
              </div>
            );
          })
        }
      </div>
      <div className="modal-actions" style={{ marginTop: '16px' }}>
        <button className="btn btn-ghost" onClick={() => onClose('coinHistoryModal')}>Close</button>
      </div>
    </Modal>
  );
}

// ── Add Holiday ──
function AddHolidayModal({ openId, onClose, onAdd, S }) {
  const [form, setForm] = useState(emptyHolidayForm);
  const [tab, setTab] = useState('basics');

  function submit() {
    if (!form.dest.trim()) return;
    onAdd({ id: 'h' + Date.now(), ...form });
    setForm(emptyHolidayForm());
    setTab('basics');
    onClose('addHolidayModal');
  }
  return (
    <Modal id="addHolidayModal" openId={openId} onClose={onClose} style={{ maxWidth: '480px' }}>
      <h3><Say classic="Plan a Holiday" now="Plan a trip" /></h3>
      <HolidayTabBar tab={tab} setTab={setTab} counts={{ itinerary: (form.items || []).length }} />
      <div className="hol-modal-body">
        {tab === 'basics' && <BasicsFields form={form} setForm={setForm} ImageField={ImageField} />}
        {tab === 'itinerary' && <ItineraryFields form={form} setForm={setForm} />}
        {tab === 'budget' && <BudgetFields form={form} setForm={setForm} S={S} />}
      </div>
      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={() => onClose('addHolidayModal')}>Cancel</button>
        <button className="btn btn-primary" onClick={submit}><Say classic="Add Trip" now="Add trip" /></button>
      </div>
    </Modal>
  );
}

// ── Edit Holiday ──
function EditHolidayModal({ openId, onClose, holidays, onEdit, onDelete, S }) {
  // openId format: 'editHolidayModal:${id}' — with an optional third
  // segment naming the tab to land on, so the planner's "Itinerary"
  // button opens the itinerary rather than the basics. The id is still
  // segment 1, so every existing caller keeps working untouched.
  const isOpen = typeof openId === 'string' && openId.startsWith('editHolidayModal:');
  const holidayId = isOpen ? openId.split(':')[1] : null;
  const wantTab = isOpen ? openId.split(':')[2] : null;
  const holiday = holidayId ? (holidays || []).find(h => h.id === holidayId) : null;

  const [form, setForm] = useState(emptyHolidayForm);
  const [tab, setTab] = useState('basics');

  // Sync form when holiday changes. Every optional extra is seeded from
  // the saved trip — the submit path spreads `form` over the existing
  // record, so a field missing HERE would be written back as empty.
  useEffect(() => {
    if (holiday) {
      setForm({
        dest: holiday.dest || '',
        from: holiday.from || '',
        to: holiday.to || '',
        accom: holiday.accom || '',
        flight: holiday.flight || '',
        budget: holiday.budget || '',
        status: holiday.status || 'planning',
        notes: holiday.notes || '',
        imageUrl: holiday.imageUrl || '',
        items: Array.isArray(holiday.items) ? holiday.items : [],
        savingsGoalId: holiday.savingsGoalId || '',
      });
      setTab(HOLIDAY_TABS.some(t => t.key === wantTab) ? wantTab : 'basics');
    }
  }, [holidayId]);

  function submit() {
    if (!form.dest.trim() || !holidayId) return;
    onEdit(holidayId, form);
    onClose(openId);
  }

  async function handleDelete() {
    if (!holidayId) return;
    if (!(await ask({ title: 'Delete this trip?', body: 'This can’t be undone.', yes: 'Delete the trip', danger: true, classic: 'Delete this trip? This cannot be undone.' }))) return;
    onDelete(holidayId);
    onClose(openId);
  }

  return (
    <ModalBox open={isOpen} onBackdrop={() => onClose(openId)} style={{ maxWidth: '480px' }}>
        <h3><Say classic="Edit Trip" now="Edit trip" /></h3>
        <HolidayTabBar tab={tab} setTab={setTab} counts={{ itinerary: (form.items || []).length }} />
        <div className="hol-modal-body">
          {tab === 'basics' && <BasicsFields form={form} setForm={setForm} ImageField={ImageField} />}
          {tab === 'itinerary' && <ItineraryFields form={form} setForm={setForm} />}
          {tab === 'budget' && <BudgetFields form={form} setForm={setForm} S={S} />}
        </div>
        <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
          <button
            className="btn btn-danger btn-sm"
            onClick={handleDelete}
            style={{ marginRight: 'auto' }}
          ><Say classic="Delete Trip" now="Delete trip" /></button>
          <button className="btn btn-ghost" onClick={() => onClose(openId)}>Cancel</button>
          <button className="btn btn-primary" onClick={submit}>Save Changes</button>
        </div>
    </ModalBox>
  );
}

/** A habit's colour: the ready ones, then any. The same row for a new habit and for editing one, which was a bare browser box and drew as a thin line. */
function ColourPick({ value, onChange }) {
  const own = useRef(null);
  const ready = HABIT_SWATCHES.includes(value);
  return (
    <div className="habit-swatches">
      {HABIT_SWATCHES.map(c => (
        <button key={c} type="button" className={`habit-swatch${value === c ? ' sel' : ''}`} style={{ background: c }}
                onClick={() => onChange(c)} aria-label={`Colour ${c}`} aria-pressed={value === c} />
      ))}
      <button type="button" className={`habit-swatch habit-swatch-custom${ready ? '' : ' sel'}`} style={ready ? undefined : { background: value }}
              onClick={() => own.current?.click()} aria-label="Custom colour">{ready ? <Icon name="plus" size={14} /> : ''}</button>
      <input ref={own} type="color" value={value} onChange={e => onChange(e.target.value)} tabIndex={-1} aria-hidden="true"
             style={{ position: 'absolute', width: 0, height: 0, opacity: 0, pointerEvents: 'none' }} />
    </div>
  );
}

// ── Add Habit ──
// Kept deliberately simple for first-time users: name + colour are the
// only things you have to touch. A starter ladder that rises is prefilled
// (lib/habits/ladder.js) and the next milestone always arrives by itself
// past the last (road.js), so there is no "endless" box. The "planned
// allowance" went on 23 Dec 2026: Cut down does that job without
// restarting the clock. Habits that already have one keep it, and their
// edit form offers to make it a budget.
const HABIT_SWATCHES = ['#1a7a4a', '#2d6cdf', '#c84040', '#d99114', '#7a4fd0', '#12a5a5', '#d0498f', '#5a6472'];

function AddHabitModal({ openId, onClose, onAdd }) {
  const emptyMs = (coins = '', amount = '1', unit = 'weeks') => ({ _id: 'ms' + Date.now() + Math.random(), amount, unit, coins });
  const ladder = kind => STARTER_LADDER[kind].map(m => emptyMs(String(m.coins), String(m.amount), m.unit));
  const freshForm = () => ({ name: '', color: '#1a7a4a', stopped: '',
    kind: 'quit', budgetMax: '2', budgetPer: 'week', msTouched: false, milestones: ladder('quit') });
  const [form, setForm] = useState(freshForm);
  const [open, setOpen] = useState({ rewards: false, stopped: false });
  const nameRef = useRef(null);

  // Modal shells stay mounted (visibility is a class toggle), so
  // focus the name field on open rather than with autoFocus.
  useEffect(() => {
    if (openId === 'addHabitModal') setTimeout(() => nameRef.current?.focus(), 60);
  }, [openId]);

  function toDuration(amount, unit) {
    const mul = { hours: 3600000, days: 86400000, weeks: 604800000, months: 2592000000 };
    return parseInt(amount) * (mul[unit] || mul.days);
  }
  function msLabel(amount, unit) {
    const n = parseInt(amount);
    const s = { hours: 'hour', days: 'day', weeks: 'week', months: 'month' };
    return `${n} ${n === 1 ? s[unit] : unit}`;
  }
  function updateMs(_id, key, val) {
    setForm(f => ({ ...f, msTouched: true, milestones: f.milestones.map(m => m._id === _id ? { ...m, [key]: val } : m) }));
  }
  function removeMs(_id) {
    setForm(f => ({ ...f, msTouched: true, milestones: f.milestones.filter(m => m._id !== _id) }));
  }
  function setKind(kind) {
    setForm(f => ({
      ...f, kind,
      // Swap the starter ladder with the type, unless it has been edited.
      milestones: f.msTouched ? f.milestones : ladder(kind),
    }));
  }
  // Cut down: milestone units follow the budget's period.
  const cutUnit = form.budgetPer === 'month' ? 'months' : 'weeks';

  function submit() {
    if (!form.name.trim()) return;
    const cut = form.kind === 'cut';
    const milestones = form.milestones
      .filter(m => m.amount && m.coins && parseInt(m.coins) > 0)
      .map((m, i) => ({
        id: 'm' + Date.now() + i,
        duration: toDuration(parseInt(m.amount), cut ? cutUnit : m.unit),
        coins: parseInt(m.coins),
        label: msLabel(parseInt(m.amount), cut ? cutUnit : m.unit),
        awarded: false,
      }))
      .sort((a, b) => a.duration - b.duration);
    const now = Date.now();
    const habit = {
      id: 'hb' + now,
      name: form.name.trim(),
      color: form.color,
      // Nothing here reads this any more; an app version from before the
      // road was for everyone does, and would stop the habit at its ladder.
      endless: true,
      startTime: now,
      addedAt: now,
      relapseCount: 0,
      strikesAllowed: 0,
      strikesPeriod: 'week',
      strikeTimes: [],
      milestones,
      ...(cut ? {
        kind: 'cut',
        budget: { max: Math.max(0, parseInt(form.budgetMax) || 0), per: form.budgetPer === 'month' ? 'month' : 'week' },
        budgetSince: isoDay(now),
        useDays: [],
      } : {}),
    };
    onAdd(cut ? habit : beginAt(habit, open.stopped ? startFor(form.stopped, now) : now, now));
    setForm(freshForm());
    setOpen({ rewards: false, stopped: false });
    onClose('addHabitModal');
  }

  // Collapsed-state summaries so a closed section still tells you what
  // it's set to (new users can safely ignore both sections entirely).
  const validMs = form.milestones.filter(m => m.amount && m.coins && parseInt(m.coins) > 0);
  const rewardsSummary = !validMs.length
    ? 'None'
    : validMs.length === 1
      ? `${msLabel(parseInt(validMs[0].amount), form.kind === 'cut' ? cutUnit : validMs[0].unit)} → ⬡ ${validMs[0].coins}`
      : `${validMs.length} milestones`;
  const today = isoDay();
  const stoppedAt = open.stopped ? startFor(form.stopped) : 0;
  const stoppedDays = form.stopped && form.stopped < today ? Math.floor((Date.now() - stoppedAt) / 86400000) : 0;

  return (
    <Modal id="addHabitModal" openId={openId} onClose={onClose} style={{ maxWidth: '460px' }}>
      <h3><Say classic="New Habit" now="New habit" /></h3>
      <div className="habit-kind-seg" role="radiogroup" aria-label="Habit type">
        <button type="button" role="radio" aria-checked={form.kind === 'quit'} className={form.kind === 'quit' ? 'is-on' : ''} onClick={() => setKind('quit')}>
          <b>Quit it</b><span>A timer from your last relapse</span>
        </button>
        <button type="button" role="radio" aria-checked={form.kind === 'cut'} className={form.kind === 'cut' ? 'is-on' : ''} onClick={() => setKind('cut')}>
          <b>Cut down</b><span>A budget, e.g. 2 days a week</span>
        </button>
      </div>
      <div style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '0 0 16px' }}>
        {form.kind === 'cut'
          ? 'Log the days you have one. Nothing resets; every week you stay within budget moves the runner on.'
          : stoppedDays > 0 ? 'Your clock picks up from the day you stopped.' : 'Your clock starts the moment you hit Start.'}
      </div>

      <div className="fg">
        <label>{form.kind === 'cut' ? 'What are you cutting down?' : 'What are you quitting?'}</label>
        <input ref={nameRef} type="text" placeholder="e.g. Vaping, fast food, late scrolling" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
        {form.kind === 'quit' && !stoppedDays && relapseCategory(form.name) === 'alcohol' && (
          <div className="habit-kind-note">If you drink most days, talk to your GP before you stop all at once. For someone who is dependent on alcohol, stopping suddenly can be dangerous.</div>
        )}
      </div>

      {form.kind === 'quit' && (open.stopped ? (
        <div className="fg">
          <label htmlFor="habitStopped">I already stopped on</label>
          <div className="habit-ms-row">
            <input id="habitStopped" type="date" value={form.stopped} max={today} onChange={e => setForm(f => ({ ...f, stopped: e.target.value }))} />
            <button type="button" className="habit-ms-del" onClick={() => { setForm(f => ({ ...f, stopped: '' })); setOpen(o => ({ ...o, stopped: false })); }} aria-label="Start from now instead"><Icon name="x" size={13} /></button>
          </div>
          <div className="habit-kind-note">{stoppedDays > 0
            ? `Your clock starts at ${stoppedDays} ${stoppedDays === 1 ? 'day' : 'days'}. Milestones already behind you don\u2019t pay, and honours count from today.`
            : 'The clock starts from that day.'}</div>
        </div>
      ) : (
        <button type="button" className="habit-stopped-link" onClick={() => setOpen(o => ({ ...o, stopped: true }))}>I already stopped a while ago</button>
      ))}

      {form.kind === 'cut' && (
        <div className="fg">
          <label>Budget</label>
          <div className="habit-ms-row">
            <span className="habit-ms-word">Up to</span>
            <input type="number" min="0" max="31" value={form.budgetMax} onChange={e => setForm(f => ({ ...f, budgetMax: e.target.value }))} className="habit-ms-num" aria-label="Days allowed" />
            <span className="habit-ms-word">days per</span>
            <select value={form.budgetPer} onChange={e => setForm(f => ({ ...f, budgetPer: e.target.value }))} className="habit-ms-unit" aria-label="Budget period">
              <option value="week">week</option>
              <option value="month">month</option>
            </select>
          </div>
        </div>
      )}

      <div className="fg">
        <label>Colour</label>
        <ColourPick value={form.color} onChange={color => setForm(f => ({ ...f, color }))} />
      </div>

      {/* Optional: reward milestones */}
      <div className="habit-opt-sec">
        <button type="button" className="habit-opt-head" onClick={() => setOpen(o => ({ ...o, rewards: !o.rewards }))}>
          <div>
            <div className="habit-opt-title">⬡ Reward milestones</div>
            <div className="habit-opt-sub">{form.kind === 'cut' ? `Earn coins for ${cutUnit} on target` : 'Earn coins for staying clean'}</div>
          </div>
          <span className="habit-opt-sum">{rewardsSummary}</span>
          <span className={`habit-opt-chev${open.rewards ? ' open' : ''}`}><Icon name="chevron-down" size={14} /></span>
        </button>
        {open.rewards && (
          <div className="habit-opt-body">
            {form.milestones.map(m => (
              <div key={m._id} className="habit-ms-row">
                <span className="habit-ms-word">After</span>
                <input type="number" min="1" value={m.amount} onChange={e => updateMs(m._id, 'amount', e.target.value)} className="habit-ms-num" />
                {form.kind === 'cut' ? (
                  <span className="habit-ms-word">{cutUnit} on target</span>
                ) : (
                  <select value={m.unit} onChange={e => updateMs(m._id, 'unit', e.target.value)} className="habit-ms-unit">
                    <option value="hours">hours</option>
                    <option value="days">days</option>
                    <option value="weeks">weeks</option>
                    <option value="months">months</option>
                  </select>
                )}
                <span className="habit-ms-word">earn ⬡</span>
                <input type="number" min="1" placeholder="20" value={m.coins} onChange={e => updateMs(m._id, 'coins', e.target.value)} className="habit-ms-num" />
                <button type="button" className="habit-ms-del" onClick={() => removeMs(m._id)} aria-label="Remove milestone"><Icon name="x" size={13} /></button>
              </div>
            ))}
            <button className="btn btn-ghost btn-sm" onClick={() => setForm(f => ({ ...f, msTouched: true, milestones: [...f.milestones, emptyMs()] }))} style={{ fontSize: '12px' }}>
              + Add milestone
            </button>
            {validMs.length > 0 && <div className="habit-kind-note">Past the last one, the next arrives by itself.</div>}
          </div>
        )}
      </div>

      <div className="modal-actions" style={{ marginTop: '18px' }}>
        <button className="btn btn-ghost" onClick={() => onClose('addHabitModal')}>Cancel</button>
        <button className="btn btn-primary" onClick={submit} disabled={!form.name.trim()}>Start Tracking</button>
      </div>
    </Modal>
  );
}

// ── Edit Habit ──
function EditHabitModal({ openId, onClose, habits, onEdit, onDelete }) {
  // openId format: 'editHabitModal:${id}'
  const isOpen = typeof openId === 'string' && openId.startsWith('editHabitModal:');
  const habitId = isOpen ? openId.split(':')[1] : null;
  const habit = habitId ? (habits || []).find(h => h.id === habitId) : null;

  const emptyMs = () => ({ _id: 'ms' + Date.now() + Math.random(), _existingId: null, amount: '1', unit: 'weeks', coins: '' });
  const [form, setForm] = useState({ name: '', color: '#1a7a4a', milestones: [emptyMs()],
    kind: 'quit', budgetMax: '2', budgetPer: 'week', bestDays: '' });

  // Convert a stored milestone back into form shape (best-effort unit detection)
  function msFromStored(m) {
    const ms = m.duration;
    const units = [
      { k: 'months', v: 2592000000 },
      { k: 'weeks',  v: 604800000  },
      { k: 'days',   v: 86400000   },
      { k: 'hours',  v: 3600000    },
    ];
    for (const u of units) {
      if (ms % u.v === 0) return { unit: u.k, amount: String(ms / u.v) };
    }
    return { unit: 'days', amount: String(Math.max(1, Math.round(ms / 86400000))) };
  }

  // Sync form when habit changes
  useEffect(() => {
    if (habit) {
      setForm({
        name: habit.name || '',
        color: habit.color || '#1a7a4a',
        kind: habit.kind === 'cut' ? 'cut' : 'quit',
        budgetMax: String(habit.budget?.max ?? habit.strikesAllowed ?? 2),
        budgetPer: (habit.budget?.per ?? habit.strikesPeriod) === 'month' ? 'month' : 'week',
        bestDays: habit.bestManualMs ? String(Math.round(habit.bestManualMs / 86400000)) : '',
        milestones: (habit.milestones || []).length
          ? habit.milestones.map(m => {
              const parsed = msFromStored(m);
              return { _id: m.id, _existingId: m.id, amount: parsed.amount, unit: parsed.unit, coins: String(m.coins) };
            })
          : [emptyMs()],
      });
    }
  }, [habitId]);

  function toDuration(amount, unit) {
    const mul = { hours: 3600000, days: 86400000, weeks: 604800000, months: 2592000000 };
    return parseInt(amount) * (mul[unit] || mul.days);
  }
  function msLabel(amount, unit) {
    const n = parseInt(amount);
    const s = { hours: 'hour', days: 'day', weeks: 'week', months: 'month' };
    return `${n} ${n === 1 ? s[unit] : unit}`;
  }
  function updateMs(_id, key, val) {
    setForm(f => ({ ...f, milestones: f.milestones.map(m => m._id === _id ? { ...m, [key]: val } : m) }));
  }
  function removeMs(_id) {
    setForm(f => ({ ...f, milestones: f.milestones.filter(m => m._id !== _id) }));
  }

  function submit() {
    if (!form.name.trim() || !habitId) return;
    // Preserve awarded status for existing milestones (match by _existingId)
    const existingAwarded = new Map((habit?.milestones || []).map(m => [m.id, m.awarded]));
    const milestones = form.milestones
      .filter(m => m.amount && m.coins && parseInt(m.coins) > 0)
      .map((m, i) => ({
        id: m._existingId || 'm' + Date.now() + i,
        duration: toDuration(parseInt(m.amount), m.unit),
        coins: parseInt(m.coins),
        label: msLabel(parseInt(m.amount), m.unit),
        awarded: existingAwarded.get(m._existingId) ?? false,
      }))
      .sort((a, b) => a.duration - b.duration);
    const budget = { max: Math.max(0, parseInt(form.budgetMax) || 0), per: form.budgetPer === 'month' ? 'month' : 'week' };
    const kind = form.kind;
    const best = parseInt(form.bestDays);
    // Worked out against the LATEST habit inside the state update, so a
    // day logged or a relapse while this dialog was open is never undone.
    // Switching type goes through the converters, which keep the timer,
    // the history and the logged days, and re-mark milestones without
    // paying — nothing is deleted either way.
    onEdit(habitId, h => {
      let data = { ...h, name: form.name.trim(), color: form.color, endless: true, milestones };
      const wasCut = h.kind === 'cut';
      if (kind === 'cut' && !wasCut) data = toCut(data, budget);
      else if (kind === 'quit' && wasCut) data = toQuit(data);
      else if (kind === 'cut') data = setBudget(data, budget);
      if (kind === 'quit') {
        if (best > 0) data.bestManualMs = best * 86400000;
        else if (h.bestManualMs) data.bestManualMs = 0;
      }
      return data;
    });
    onClose(openId);
  }

  // An allowance from before 23 Dec 2026. "Ever" has no matching budget, so it is left as it is.
  const allowance = habit && habit.kind !== 'cut' && habit.strikesAllowed > 0 && habit.strikesPeriod !== 'ever'
    ? { max: habit.strikesAllowed, per: habit.strikesPeriod === 'month' ? 'month' : 'week' } : null;

  async function handleDelete() {
    if (!habitId) return;
    if (!(await ask({ title: 'Delete this habit?', body: 'This can’t be undone, and its clean days stop counting toward your Health number.', yes: 'Delete the habit', danger: true, classic: 'Delete this habit? This cannot be undone.' }))) return;
    onDelete(habitId);
    onClose(openId);
  }

  return (
    <ModalBox open={isOpen} onBackdrop={() => onClose(openId)} style={{ maxWidth: '460px' }}>
        <h3><Say classic="Edit Habit" now="Edit habit" /></h3>
        <div className="fg"><label>Habit Name</label><input type="text" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></div>
        <div className="fg"><label>Colour</label><ColourPick value={form.color} onChange={color => setForm(f => ({ ...f, color }))} /></div>

        <div className="habit-kind-seg" role="radiogroup" aria-label="Habit type">
          <button type="button" role="radio" aria-checked={form.kind === 'quit'} className={form.kind === 'quit' ? 'is-on' : ''} onClick={() => setForm(f => ({ ...f, kind: 'quit' }))}>
            <b>Quit it</b><span>Timer from the last relapse</span>
          </button>
          <button type="button" role="radio" aria-checked={form.kind === 'cut'} className={form.kind === 'cut' ? 'is-on' : ''} onClick={() => setForm(f => ({ ...f, kind: 'cut' }))}>
            <b>Cut down</b><span>A budget of days</span>
          </button>
        </div>
        {allowance && form.kind === 'quit' && (
          <div className="habit-kind-note habit-allowance">
            <span>This one still has a planned allowance: {allowance.max} a {allowance.per}. Each slip restarts the clock all the same. A budget lets the plan include them.</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm(f => ({ ...f, kind: 'cut', budgetMax: String(allowance.max), budgetPer: allowance.per }))}>Make it a budget</button>
          </div>
        )}
        {form.kind === 'cut' ? (
          <div className="fg">
            <label>Budget</label>
            <div className="habit-ms-row">
              <span className="habit-ms-word">Up to</span>
              <input type="number" min="0" max="31" value={form.budgetMax} onChange={e => setForm(f => ({ ...f, budgetMax: e.target.value }))} className="habit-ms-num" aria-label="Days allowed" />
              <span className="habit-ms-word">days per</span>
              <select value={form.budgetPer} onChange={e => setForm(f => ({ ...f, budgetPer: e.target.value }))} className="habit-ms-unit" aria-label="Budget period">
                <option value="week">week</option>
                <option value="month">month</option>
              </select>
            </div>
            {habit && habit.kind !== 'cut' && (
              <div className="habit-kind-note">Your timer, history and coins stay as they are. Weeks on target start counting from today, and milestones pay again as they climb.</div>
            )}
          </div>
        ) : (
          <div className="fg">
            <label>Best run before now <span style={{ textTransform: 'none', letterSpacing: 0, opacity: .7 }}>(days, optional)</span></label>
            <input type="number" min="0" placeholder="e.g. 41" value={form.bestDays} onChange={e => setForm(f => ({ ...f, bestDays: e.target.value }))} />
            <div className="habit-kind-note">Sets the ghost you race. Runs are recorded from now on, so this only matters for your history before.</div>
          </div>
        )}

        <div style={{ borderTop: '1px solid var(--border-lt)', margin: '14px 0' }}></div>
        <div style={{ fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', color: 'var(--em-mid)', letterSpacing: '2px', textTransform: 'uppercase', marginBottom: '12px' }}>⬡ Reward Milestones</div>

        {form.milestones.map((m, i) => (
          <div key={m._id} style={{ display: 'flex', gap: '8px', alignItems: 'flex-end', marginBottom: '10px' }}>
            <div className="fg" style={{ flex: '0 0 54px', marginBottom: 0 }}>
              {i === 0 && <label style={{ fontSize: 'var(--fs-floor)' }}>After</label>}
              <input type="number" min="1" value={m.amount} onChange={e => updateMs(m._id, 'amount', e.target.value)} style={{ textAlign: 'center' }} />
            </div>
            <div className="fg" style={{ flex: 1, marginBottom: 0 }}>
              {i === 0 && <label style={{ fontSize: 'var(--fs-floor)' }}>Unit</label>}
              <select value={m.unit} onChange={e => updateMs(m._id, 'unit', e.target.value)}>
                <option value="hours">Hours</option>
                <option value="days">Days</option>
                <option value="weeks">Weeks</option>
                <option value="months">Months</option>
              </select>
            </div>
            <div className="fg" style={{ flex: '0 0 72px', marginBottom: 0 }}>
              {i === 0 && <label style={{ fontSize: 'var(--fs-floor)' }}>⬡ Coins</label>}
              <input type="number" min="1" value={m.coins} onChange={e => updateMs(m._id, 'coins', e.target.value)} />
            </div>
            <button
              onClick={() => removeMs(m._id)}
              style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '8px 4px', flexShrink: 0, lineHeight: 1, marginBottom: '1px', display: 'inline-flex' }}
              aria-label="Remove milestone"
            ><Icon name="x" size={13} /></button>
          </div>
        ))}
        <button className="btn btn-ghost btn-sm" onClick={() => setForm(f => ({ ...f, milestones: [...f.milestones, emptyMs()] }))} style={{ marginBottom: '14px', fontSize: '12px' }}>
          + Add Milestone
        </button>

        {form.milestones.some(m => parseInt(m.coins) > 0) && <div className="habit-kind-note" style={{ marginTop: 0 }}>Past the last one, the next arrives by itself.</div>}

        <div className="modal-actions" style={{ marginTop: '18px', justifyContent: 'space-between' }}>
          <button
            className="btn btn-danger btn-sm"
            onClick={handleDelete}
            style={{ marginRight: 'auto' }}
          >Delete Habit</button>
          <button className="btn btn-ghost" onClick={() => onClose(openId)}>Cancel</button>
          <button className="btn btn-primary" onClick={submit}>Save Changes</button>
        </div>
    </ModalBox>
  );
}

// ── Relapse (back-date support) ──
function RelapseModal({ openId, onClose, habits, onRelapse }) {
  // openId format: 'relapseModal:${id}'
  const isOpen = typeof openId === 'string' && openId.startsWith('relapseModal:');
  const habitId = isOpen ? openId.split(':')[1] : null;
  const habit = habitId ? (habits || []).find(h => h.id === habitId) : null;

  // Local datetime input needs 'YYYY-MM-DDTHH:MM' in local tz
  function toLocalInput(d) {
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  const [when, setWhen] = useState(() => toLocalInput(new Date()));
  const [error, setError] = useState('');
  // A datetime-local input has no seconds field, so reading it back
  // gives a timestamp on the minute exactly. Left as-is that made every
  // relapse start at :00.000 — which is why the habit cards all ticked
  // their minute over in unison, however far apart the relapses were.
  // Knowing whether the picker was actually touched is what lets us
  // keep the real seconds when it wasn't.
  const [touched, setTouched] = useState(false);

  // Reset input to "now" each time the modal opens for a different habit
  useEffect(() => {
    if (isOpen) {
      setWhen(toLocalInput(new Date()));
      setError('');
      setTouched(false);
    }
  }, [habitId, isOpen]);

  function submit() {
    if (!habitId) return;
    const picked = new Date(when).getTime();
    if (isNaN(picked)) { setError('Please pick a valid time.'); return; }
    const now = Date.now();
    // Untouched means "it just happened", so the clock is the truth and
    // we keep its full precision. A back-dated minute genuinely has no
    // seconds in it, so it borrows the current sub-minute offset: still
    // inside the minute the user chose (never later than now, since the
    // picker caps at the current minute), but distinct per relapse, so
    // two habits reset from the same minute keep their own second.
    const ts = touched ? picked + (now % 60000) : now;
    if (ts > now) { setError('Relapse time can’t be in the future.'); return; }
    // Nor before the streak it ends began — applyRelapse clamps it
    // anyway (it was a coin exploit), but say so rather than silently
    // logging a different time.
    if (floor && ts < floor - 60000) { setError('That’s before this streak started.'); return; }
    onRelapse(habitId, ts);
    onClose(openId);
  }

  const maxInput = toLocalInput(new Date()); // disables future in supporting browsers
  const floor = relapseFloor(habit);
  const minInput = floor ? toLocalInput(new Date(floor)) : undefined;

  return (
    <ModalBox open={isOpen} onBackdrop={() => onClose(openId)} style={{ maxWidth: '420px' }}>
        <h3>Log Relapse{habit ? ` — ${habit.name}` : ''}</h3>
        <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '14px', lineHeight: 1.5 }}>
          Pick when the relapse actually happened. Your streak restarts from that moment, so if you already spent time clean since then, it counts.
        </p>
        <div className="fg">
          <label>When did it happen?</label>
          <input
            type="datetime-local"
            value={when}
            min={minInput}
            max={maxInput}
            onChange={e => { setWhen(e.target.value); setTouched(true); setError(''); }}
          />
        </div>
        {error && <div style={{ fontSize: '12px', color: '#b92020', marginTop: '-6px', marginBottom: '8px' }}>{error}</div>}
        <div className="modal-actions" style={{ marginTop: '18px' }}>
          <button className="btn btn-ghost" onClick={() => onClose(openId)}>Cancel</button>
          <button className="btn btn-primary" onClick={submit}>Log Relapse</button>
        </div>
    </ModalBox>
  );
}

// ── Main Modals container ──
/* Savings goals, contributions and their editor are the owner's only
   (2026-12-09) and are left out of the store build: the import is behind
   a build-time constant, so a native bundle has none of it. */
const SavingsModals = MONEY_IN_BUILD ? lazy(() => import('./savings/SavingsModals')) : null;

export default function Modals({ openModal, S, update, onClose, onOpen, userId, onNavigate, onShowCoinToast }) {
  const { hasPro } = useSubscriptionContext();
  function handleAddLink(link) {
    update(prev => ({ ...prev, links: [...prev.links, link] }));
  }
  function handleAddAchievement(ach) {
    // createdAt stamped server-time so the rating engine's time-spacing
    // rule (≥7 days created→completed) has a reliable signal.
    //
    // Anti-gaming rate limit: cap new achievements per rolling 24h.
    // Pro users get a higher cap. (The diminishing-returns curve in
    // derive.js makes bulk spam mostly worthless anyway; this also
    // keeps the canvas usable.)
    const DAILY_CREATE_CAP = hasPro ? 40 : 15;
    const since = Date.now() - 86_400_000;
    update(prev => {
      const recent = (prev.achievements || []).filter(a => (a.createdAt || 0) > since).length;
      if (recent >= DAILY_CREATE_CAP) {
        if (typeof window !== 'undefined') {
          alert(`Daily limit reached: max ${DAILY_CREATE_CAP} new achievements per 24 hours. This prevents inflated ratings — try again later.`);
        }
        return prev;
      }
      const withTimestamp = { ...ach, createdAt: ach.createdAt || Date.now() };
      return { ...prev, achievements: [...prev.achievements, withTimestamp] };
    });
  }
  function handleEditAchievement(id, patch) {
    // Preserve x/y/completed/locked/coinAwarded — only swap user-editable
    // fields so editing doesn't accidentally reset position or lose
    // completion state.
    update(prev => ({
      ...prev,
      achievements: (prev.achievements || []).map(a =>
        a.id === id ? { ...a, ...patch } : a
      ),
    }));
  }
  function handleAddMobileWidget(widget) {
    update(prev => ({
      ...prev,
      mobileWidgets: [...(prev.mobileWidgets || []), widget],
    }));
  }

  function handleDeleteAchievement(id) {
    // Drop the achievement and any connections that touch it. Without
    // the connection sweep, orphaned edges would render with broken
    // endpoints in the SVG.
    update(prev => ({
      ...prev,
      achievements: (prev.achievements || []).filter(a => a.id !== id),
      connections: (prev.connections || []).filter(([f, t]) => f !== id && t !== id),
    }));
  }
  function handleAddTracker(tracker) {
    update(prev => ({ ...prev, trackers: [...prev.trackers, tracker] }));
  }
  function handleAddHubWidget(spec) {
    // A type string for a standalone widget, or `{ type, blocks }` for a
    // prime card added with a starting layout.
    const w = typeof spec === 'string' ? { type: spec } : spec;
    update(prev => ({
      ...prev,
      hubWidgets: [...(prev.hubWidgets || []), { ...w, id: 'hw' + Date.now() }],
    }));
  }
  function handleMultiLogSave(logs) {
    update(prev => {
      const newLogs = { ...prev.logs };
      (prev.multiSelectedDays || []).forEach(key => {
        if (Object.keys(logs).length) newLogs[key] = { ...(newLogs[key] || {}), ...logs };
      });
      let next = { ...prev, logs: newLogs, multiSelectMode: false, multiSelectedDays: [], _multiLogOpen: false };
      // Applied by hand across several days — those cells belong to the
      // user, whatever a wearable says about them later.
      const ids = Object.keys(logs);
      (prev.multiSelectedDays || []).forEach(key => { next = markManual(next, key, ids); });
      return next;
    });
  }
  function handleAddShopItem(item) {
    update(prev => ({ ...prev, shopItems: [...prev.shopItems, item] }));
  }
  function handleEditShopItem(id, patch) {
    // applyPriceEdit = { ...item, ...patch }, plus a fresh price-history
    // point when the typed price changed, so the drop badge measures from
    // what you just wrote rather than a number you've since corrected.
    const at = new Date().toISOString();
    update(prev => ({
      ...prev,
      shopItems: prev.shopItems.map(s => s.id === id ? applyPriceEdit(s, patch, at) : s),
    }));
  }
  function handleDeleteShopItem(id) {
    update(prev => ({ ...prev, shopItems: prev.shopItems.filter(s => s.id !== id) }));
  }
  function handleAddCategory(cat) {
    update(prev => ({ ...prev, shopCategories: [...prev.shopCategories, cat] }));
  }
  function handleAddHoliday(holiday) {
    update(prev => ({ ...prev, holidays: [...(prev.holidays || []), holiday] }));
  }
  function handleEditHoliday(id, data) {
    update(prev => ({
      ...prev,
      holidays: (prev.holidays || []).map(h => h.id === id ? { ...h, ...data } : h),
    }));
  }
  function handleDeleteHoliday(id) {
    update(prev => ({ ...prev, holidays: (prev.holidays || []).filter(h => h.id !== id) }));
  }
  function handleAddHabit(habit) {
    update(prev => ({ ...prev, habits: [...(prev.habits || []), habit] }));
  }
  function handleEditHabit(id, data) {
    update(prev => ({
      ...prev,
      // `data` is a patch, or a function of the latest habit for edits
      // that must be worked out against it (a type switch).
      habits: (prev.habits || []).map(h => h.id === id ? { ...h, ...(typeof data === 'function' ? data(h) : data), id: h.id } : h),
    }));
  }
  function handleDeleteHabit(id) {
    update(prev => ({ ...prev, habits: (prev.habits || []).filter(h => h.id !== id) }));
  }
  function handleRelapseHabit(id, whenTs) {
    // Restart the timer, bank the strike, re-arm the milestones — all of
    // it in src/lib/habits/relapse.js, because the hub's habit widget
    // logs relapses too now and two copies of those rules would drift
    // the first time one of them changed.
    update(prev => applyRelapse(prev, id, whenTs));
    // The same kind landing as the one-tap slip (lib/habits/landing.js).
    const after = (applyRelapse(S, id, whenTs).habits || []).find(h => h && h.id === id);
    if (after) onShowCoinToast?.(landingLine(after), false, 5000);
  }

  // Determine effective openId — _multiLogOpen overrides
  // editHolidayModal uses a compound id (editHolidayModal:id) so check for prefix
  const effectiveOpen = S._multiLogOpen ? 'multiLogModal' : openModal;
  const moneyOn = useMoney();

  return (
    <>
      <AddLinkModal
        openId={effectiveOpen}
        onClose={onClose}
        onSwitchModal={onOpen}
        onAddApp={preset => { handleAddLink(appPresetToLink(preset)); onClose('addLinkModal'); }}
        onAddHubWidget={handleAddHubWidget}
        userId={userId}
        S={S}
        onNavigate={onNavigate}
      />
      <AddLinkOnlyModal openId={effectiveOpen} onClose={onClose} onAdd={handleAddLink} />
      <CoinHistoryModal openId={effectiveOpen} onClose={onClose} coins={S.coins || 0} coinHistory={S.coinHistory || []} />
      <AddAchievementModal openId={effectiveOpen} onClose={onClose} onAdd={handleAddAchievement} trackers={S.trackers} />
      <EditAchievementModal openId={effectiveOpen} onClose={onClose} achievements={S.achievements} onEdit={handleEditAchievement} onDelete={handleDeleteAchievement} trackers={S.trackers} />
      {SavingsModals && moneyOn && (
        <Suspense fallback={null}>
          <SavingsModals openId={effectiveOpen} onClose={onClose} S={S} update={update} />
        </Suspense>
      )}
      <AddMobileWidgetModal
        openId={effectiveOpen}
        onClose={onClose}
        existingTypes={(S.mobileWidgets || []).map(w => w.type)}
        onAdd={handleAddMobileWidget}
        onUpgrade={() => onOpen('paywall:ourApps')}
        S={S}
        userId={userId}
        onNavigate={onNavigate}
      />
      <AddTrackerModal openId={effectiveOpen} onClose={onClose} onAdd={handleAddTracker} />
      <MultiLogModal
        openId={effectiveOpen}
        onClose={id => { update(prev => ({ ...prev, _multiLogOpen: false })); onClose(id); }}
        trackers={S.trackers}
        multiSelectedDays={S.multiSelectedDays || []}
        onSave={handleMultiLogSave}
      />
      <AddShopModal openId={effectiveOpen} onClose={onClose} onAdd={handleAddShopItem} categories={S.shopCategories} />
      <EditShopModal openId={effectiveOpen} onClose={onClose} shopItems={S.shopItems} categories={S.shopCategories} onEdit={handleEditShopItem} onDelete={handleDeleteShopItem} />
      <AddCategoryModal openId={effectiveOpen} onClose={onClose} onAdd={handleAddCategory} />
      <AddHolidayModal openId={effectiveOpen} onClose={onClose} onAdd={handleAddHoliday} S={S} />
      <EditHolidayModal openId={effectiveOpen} onClose={onClose} holidays={S.holidays} onEdit={handleEditHoliday} onDelete={handleDeleteHoliday} S={S} />
      <AddHabitModal openId={effectiveOpen} onClose={onClose} onAdd={handleAddHabit} />
      <EditHabitModal openId={effectiveOpen} onClose={onClose} habits={S.habits} onEdit={handleEditHabit} onDelete={handleDeleteHabit} />
      <RelapseModal openId={effectiveOpen} onClose={onClose} habits={S.habits} onRelapse={handleRelapseHabit} />
    </>
  );
}
