/**
 * The selected day: what is on it, then the trackers ready to tick.
 *
 * Phones show it under the month; wide screens in the right column
 * ("Today" when the day is today). Events come through eventsOn (trips
 * and multi-day events merged in by lib/calendar), the trips' itinerary
 * items for the day, the day's subscription renewals, and — owner only,
 * already gated by the caller — the rota shift.
 *
 * A day lists the trackers that are for it, and any other you ticked that
 * day anyway; the rest are one tap away, under the list (lib/trackers/days).
 *
 * Ticking writes through applyTick (tick.js), the composition of the
 * same library calls classic QuickLog/TrackSection make: log cell,
 * markManual, streaks, the symmetric weekly coin award. Toasts and
 * confetti fire exactly as classic fires them.
 */
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { eventColour, eventWhen, eventsOn } from '../../../lib/calendar/events';
import { trackerDone, trackerProgress, trackerStep, dailyGoalOf, fmtTrackerValue } from '../../../lib/trackers/done';
import { sourceById, isAutoFilled, autoProvenance } from '../../../lib/trackers/autoLog';
import { weeklyTargetOf } from '../../../lib/trackers/edit';
import { countWeekLogs, getTodayStr } from '../../../utils/helpers';
import { fireTickEffects } from '../../../lib/trackers/tickEffects';
import { Checkbox, Button } from '../ui';
import { applyTick, tapValue } from './tick';
import { itineraryOn, billsInRange, money } from './model';
import { trackersOn, dayName } from '../../../lib/trackers/days';
import { isPayDay, payOf, freqLabel } from '../../../lib/money/payday';
import TIcon from './icons';
import { useMoney } from '../../../lib/money/MoneyContext';

const ITEM_ICON = { travel: 'plane', stay: 'bed', food: 'utensils', activity: 'ticket', other: 'circle-dot' };
const longDate = iso => new Date(iso + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDate = iso => new Date(iso + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

export { fireTickEffects };

function Ring({ pct, colour }) {
  const R = 8, C = 2 * Math.PI * R;
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r={R} fill="none" stroke="var(--cx-track)" strokeWidth="2.5" />
      {pct > 0 && (
        <circle cx="10" cy="10" r={R} fill="none" stroke={colour} strokeWidth="2.5" strokeLinecap="round"
                strokeDasharray={`${(Math.min(1, pct) * C).toFixed(1)} ${C.toFixed(1)}`} transform="rotate(-90 10 10)" />
      )}
    </svg>
  );
}

function NumberEdit({ tracker, value, onSave, onCancel }) {
  const [v, setV] = useState(value ? String(value) : '');
  const num = s => { const n = parseFloat(String(s).replace(/,/g, '')); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
  return (
    <form className="cx-track-numedit" onSubmit={e => { e.preventDefault(); onSave(num(v)); }}
          onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } }}>
      <label className="cx-track-sr" htmlFor={`num-${tracker.id}`}>{tracker.name}{tracker.unit ? ` (${tracker.unit})` : ''}</label>
      <input id={`num-${tracker.id}`} className="cx-input cx-num" type="text" inputMode="decimal" autoFocus value={v} placeholder="0"
             onChange={e => setV(e.target.value)} onFocus={e => e.target.select()} />
      <Button variant="ghost" onClick={onCancel}>Cancel</Button>
      <Button variant="primary" type="submit">Save</Button>
    </form>
  );
}

function TrackerRow({ S, t, iso, onSet, award = null }) {
  const [editing, setEditing] = useState(false);
  // The tick's moment: the box springs when it becomes done by hand (not on load, not when unticked).
  const [just, setJust] = useState(false);
  const mark = () => { setJust(true); setTimeout(() => setJust(false), 900); };
  const paid = award && award.id === t.id ? award : null;
  const v = ((S.logs || {})[iso] || {})[t.id];
  const done = trackerDone(t, v, iso);
  const auto = isAutoFilled(S, iso, t.id) ? autoProvenance(S, iso, t.id) : null;
  const want = weeklyTargetOf(t, iso), week = want ? countWeekLogs(S.logs || {}, t.id, iso, t) : null;
  const colour = t.color || 'var(--cx-accent)';
  if (t.type === 'boolean') {
    return (
      <div className={`cx-track-tr${just ? ' is-just' : ''}${paid ? ' is-paid' : ''}`} data-tracker={t.id}>
        <Checkbox checked={v === true} onChange={next => { if (next) mark(); onSet(t, next); }} label={t.name} />
        <span className="cx-track-tr-n" onClick={() => { if (v !== true) mark(); onSet(t, v !== true); }}>{t.name}</span>
        {auto && <span className="cx-track-auto" title={`${auto.text}. Change it and it stays yours.`}>Auto</span>}
        <span className="cx-track-tr-v cx-num">{week != null ? `${week}/${want} wk` : ''}</span>
      </div>
    );
  }
  const num = typeof v === 'number' ? v : 0;
  const goal = dailyGoalOf(t, iso);
  const step = trackerStep(t, sourceById(t.auto?.source)?.step);
  return (
    <div className={`cx-track-tr is-num${editing ? ' is-editing' : ''}${paid ? ' is-paid' : ''}`} data-tracker={t.id}>
      <button type="button" className="cx-track-ring" onClick={() => onSet(t, tapValue(t, v, step))}
              aria-label={`${t.name}: add ${fmtTrackerValue(step)}${t.unit ? ' ' + t.unit : ''}`}>
        {done ? <span className="cx-track-ring-done" style={{ background: colour }}><TIcon name="check" size={13} strokeWidth={2.5} /></span>
          : <Ring pct={trackerProgress(t, num, iso)} colour={colour} />}
      </button>
      <span className="cx-track-tr-n">{t.name}</span>
      {auto && <span className="cx-track-auto" title={`${auto.text}. Change it and it stays yours.`}>Auto</span>}
      <button type="button" className="cx-track-tr-v cx-track-tr-edit cx-num" onClick={() => setEditing(e => !e)} aria-expanded={editing}
              aria-label={`${t.name}: ${fmtTrackerValue(num)}${goal ? ` of ${fmtTrackerValue(goal)}` : ''}. Type an amount`}>
        {t.unit === '£'
          ? `£${fmtTrackerValue(num)}${goal ? ` / £${fmtTrackerValue(goal)}` : ''}`
          : `${fmtTrackerValue(num)}${goal ? ` / ${fmtTrackerValue(goal)}` : ''}${t.unit && t.unit.length <= 3 ? ` ${t.unit}` : ''}`}
      </button>
      {editing && (
        <NumberEdit tracker={t} value={num} onCancel={() => setEditing(false)}
                    onSave={n => { if (n !== num) onSet(t, n); setEditing(false); }} />
      )}
    </div>
  );
}

export default function DayPanel({
  S, iso, today, update, onShowCoinToast, onOpenTrip, onEditEvent, onAdd, onManage, onPay, shift, compact, wide,
}) {
  const moneyOn = useMoney();   // bills and pay day are the owner's only
  const [all, setAll] = useState(false);
  const evs = useMemo(() => eventsOn(S, iso), [S, iso]);
  const items = useMemo(() => itineraryOn(S, iso), [S, iso]);
  const bills = useMemo(() => (moneyOn ? billsInRange(S, iso, iso)[iso] || [] : []), [S, iso, moneyOn]);
  const payHere = moneyOn && isPayDay(S, iso);
  const pay = payHere ? payOf(S) : null;
  const on = trackersOn(S, iso);
  // Folded: what the day is for, then anything else done that day. Unfolded: the same, then every one that is not for it.
  const list = [...on.asked, ...on.off.filter(t => on.done.includes(t))];
  const cut = compact && list.length > 5;
  const listed = all ? on.asked : cut ? list.slice(0, 5) : list;
  const rest = on.off.filter(t => !on.done.includes(t)).length;      // not for this day, and not done on it
  const row = t => <TrackerRow key={t.id} S={S} t={t} iso={iso} onSet={setValue} award={award} />;

  // A tick that meets a tracker's week pays coins (tick.js): they rise from that row, and the
  // balance in the bar counts up to match (the shell's coin chip).
  const [award, setAward] = useState(null);     // { id, amount, n }
  function setValue(t, value) {
    update(prev => {
      const r = applyTick(prev, { day: iso, trackerId: t.id, value, today: getTodayStr() });
      fireTickEffects(r.effects, onShowCoinToast);
      const paid = (r.effects || []).find(e => e.type === 'award');
      if (paid) setAward({ id: t.id, amount: paid.amount, n: Date.now() });
      return r.next;
    });
  }
  useEffect(() => {
    if (!award) return undefined;
    const timer = setTimeout(() => setAward(null), 1300);
    return () => clearTimeout(timer);
  }, [award]);
  // The coins travel from the row to the balance in the bar. Drawn over the page (a portal), because
  // the panel would clip them; measured when the award lands. No chip on screen: they rise and fade.
  const [fly, setFly] = useState(null);      // { n, amount, x, y, dx, dy }
  useLayoutEffect(() => {
    if (!award || typeof document === 'undefined') { setFly(null); return; }
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const row = document.querySelector(`.cx-track-tr[data-tracker="${String(award.id).replace(/"/g, '')}"]`);
    if (!row) return;
    const r = row.getBoundingClientRect();
    const chip = document.querySelector('.cx-shell-coins');
    const c = chip ? chip.getBoundingClientRect() : null;
    const x = r.right - 56, y = r.top + r.height / 2 - 8;
    setFly({ n: award.n, amount: award.amount, x, y, dx: c ? c.left + c.width / 2 - x - 12 : 0, dy: c ? c.top + c.height / 2 - y - 8 : -40 });
  }, [award]);

  const isToday = iso === today;
  const empty = !evs.length && !items.length && !bills.length && !shift && !payHere;

  return (
    <section className="cx-panel cx-track-day" aria-label={`${longDate(iso)}`}>
      {fly && createPortal(
        <span key={fly.n} className="cx-track-coinfly cx-num" aria-hidden="true"
              style={{ left: `${fly.x}px`, top: `${fly.y}px`, '--dx': `${fly.dx}px`, '--dy': `${fly.dy}px` }}>+{fly.amount}</span>,
        document.body,
      )}
      <header className="cx-track-day-head">
        {wide && isToday
          ? <h2 className="cx-track-day-t">Today <span className="cx-track-day-sub">{shortDate(iso)}</span></h2>
          : <h2 className="cx-track-day-t">{longDate(iso)}</h2>}
        <span className="cx-track-day-meta cx-num">{on.total ? `${on.done.length} of ${on.total} done` : ''}</span>
        <Button variant="ghost" iconOnly icon="plus" label={`Add to ${shortDate(iso)}`} onClick={() => onAdd(iso)} />
      </header>

      <div className="cx-track-agenda">
        {payHere && (
          <button type="button" className="cx-track-ar is-pay" onClick={() => onPay?.(iso)}>
            <span className="cx-track-kbar" style={{ '--k': 'var(--cx-gold)' }} />
            <span className="cx-track-ar-tm cx-num">£</span>
            <span className="cx-track-ar-main">
              <span className="cx-track-ar-t">Pay day</span>
              <span className="cx-track-ar-s">{freqLabel(pay.freq)}{pay.weekendEarly ? ', or the working day before' : ''}</span>
            </span>
            <TIcon name="pencil" size={16} className="cx-track-ar-i" />
          </button>
        )}
        {shift && (
          <div className={`cx-track-ar is-shift is-${shift.shift}`}>
            <span className="cx-track-kbar" style={{ '--k': 'var(--cx-night)' }} />
            <span className="cx-track-ar-tm cx-num">{shift.chip || ''}</span>
            <span className="cx-track-ar-t">{shift.label}</span>
          </div>
        )}
        {evs.map(ev => {
          const trip = ev.source === 'holiday';
          const span = ev.source === 'span';
          // From the phone's calendar: a tap opens Apple Calendar (ConsoleTrack).
          const device = ev.source === 'device';
          const sub = device
            ? [ev.end ? eventWhen(ev) : (ev.dayCount > 1 ? ev.span : ''), ev.location, 'iPhone calendar'].filter(Boolean).join(' · ')
            : null;
          return (
            <button key={ev.id} type="button" className="cx-track-ar"
                    onClick={() => (trip ? onOpenTrip(ev.tripId) : onEditEvent(ev, iso))}>
              <span className="cx-track-kbar" style={{ '--k': eventColour(ev) }} />
              <span className="cx-track-ar-tm cx-num">{trip || span ? '' : (ev.time || '')}</span>
              <span className="cx-track-ar-main">
                <span className="cx-track-ar-t">{ev.title}</span>
                {device && <span className="cx-track-ar-s">{sub}</span>}
                {!device && (trip || span || ev.location || ev.end) && (
                  <span className="cx-track-ar-s">
                    {trip || span ? ev.span : [ev.end ? eventWhen(ev) : '', ev.location].filter(Boolean).join(' · ')}
                  </span>
                )}
              </span>
              <TIcon name={trip ? 'plane' : span || device ? 'calendar-days' : (ev.kind === 'training' ? 'dumbbell' : 'clock')} size={16} className="cx-track-ar-i" />
            </button>
          );
        })}
        {items.map(it => (
          <button key={it.trip.id + it.id} type="button" className="cx-track-ar is-itin" onClick={() => onOpenTrip(it.trip.id)}>
            <span className="cx-track-kbar" style={{ '--k': 'var(--cx-mid)' }} />
            <span className="cx-track-ar-tm cx-num">{it.time || ''}</span>
            <span className="cx-track-ar-main">
              <span className="cx-track-ar-t">{it.title || it.note}</span>
              <span className="cx-track-ar-s">{it.trip.dest}{it.title && it.note ? ` · ${it.note}` : ''}</span>
            </span>
            <TIcon name={ITEM_ICON[it.kind] || 'circle-dot'} size={16} className="cx-track-ar-i" />
          </button>
        ))}
        {bills.map(b => (
          <div key={b.id} className="cx-track-ar is-bill">
            <span className="cx-track-kbar" style={{ '--k': 'var(--cx-muted)' }} />
            <span className="cx-track-ar-tm cx-num">{money(b.amount)}</span>
            <span className="cx-track-ar-t">{b.name} renews</span>
          </div>
        ))}
        {empty && <p className="cx-track-empty">Nothing on. Add an event, a multi-day event or a trip.</p>}
      </div>

      <div className="cx-track-sub">
        <span className="cx-track-sub-t">Trackers</span>
        <span className="cx-track-sub-m">{isToday ? 'Tick for today' : `Tick for ${shortDate(iso)}`}</span>
      </div>
      {!on.all.length && <p className="cx-track-empty">No trackers yet.</p>}
      {on.all.length > 0 && !list.length && <p className="cx-track-empty">Nothing to tick on a {dayName(iso)}.</p>}
      <div className="cx-track-trs">
        {listed.map(row)}
        {all && on.off.length > 0 && <p className="cx-track-offh">Not for {dayName(iso)}s</p>}
        {all && on.off.map(row)}
      </div>
      {(cut || rest > 0) && (
        <button type="button" className="cx-track-link" onClick={() => setAll(a => !a)} aria-expanded={all} data-testid="day-off-trackers">
          <span>{all ? 'Fewer trackers' : cut ? `All ${on.all.length} trackers` : `${rest} not for ${dayName(iso)}s`}</span>
          <TIcon name={all ? 'chevron-up' : 'chevron-down'} size={16} />
        </button>
      )}
      <button type="button" className="cx-track-link" data-ob="add-tracker" onClick={onManage}>
        <span>Manage trackers</span>
        <span className="cx-track-link-m">Auto-fill · add · remove</span>
      </button>
    </section>
  );
}
