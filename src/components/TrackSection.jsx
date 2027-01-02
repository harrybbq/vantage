import { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useHubModuleMenu } from './HubModuleMenu';
import { eventColour, eventWhen, eventsInMonth, eventsOn } from '../lib/calendar/events';
import { barLayout, isBarEvent, isContiguous } from '../lib/calendar/spans';
import EventModal from './calendar/EventModal';
import Icon from './Icon';
import { motion } from 'framer-motion';
import { getWeekKey, countWeekLogs, getTodayStr, trackerWeeklyCoins } from '../utils/helpers';
import { fireGoal, fireStreak7, fireStreak30 } from '../utils/confetti';
import { recalcStreaks } from '../utils/streaks';
import SectionHelp from './SectionHelp';
import NutritionSection from './NutritionSection';
import VitalsPanel from './track/VitalsPanel';
import { markManual, isAutoFilled, autoProvenance, ruleLabel, ruleChip, sourceById } from '../lib/trackers/autoLog';
import AutoFillModal from './track/AutoFillModal';
import { recoveryProvider } from '../lib/vitals/recoverySource';
import { trackerDone, trackerStep, dailyGoalOf, fmtTrackerValue } from '../lib/trackers/done';
import { editTracker, metEarlier, weeklyTargetOf } from '../lib/trackers/edit';
import { askedOn, daysOf, sayDays } from '../lib/trackers/days';
import DayPicker from './trackers/DayPicker';
import { removeTracker, saveDay } from '../lib/trackers/past';
import { useIsOwner } from '../hooks/useIsOwner';
import { OWNER_SURFACES_IN_BUILD } from '../lib/native/ownerSurfaces';
import { openInDeviceCalendar } from '../lib/calendar/deviceSource';
import { shiftChipsInMonth, shiftOn, showsOnCalendar, setShowOnCalendar } from '../lib/rotation/pattern';
import { effectiveOverrides } from '../lib/lifts/plan';

function getWeekProgress(logs, tracker) {
  const count = countWeekLogs(logs, tracker.id, getTodayStr(), tracker);
  return { count, target: tracker.weeklyTarget };
}

/**
 * TrackersList — compact rows (2026-07 redesign). Each tracker is one
 * ~56px row: a progress-ring button on the left (fills with weekly
 * progress, tap = log today), name + colour dot, then a right-aligned
 * mono column with the weekly fraction and streak/coin meta. Replaces
 * the old ~330px cards with the fat grey week pill.
 *
 * Ring tap semantics mirror the hub QuickLog: boolean trackers toggle
 * today's log; number trackers add one step (a twentieth of the daily
 * target, else 1 — lib/trackers/done.js; long math still lives in the
 * calendar day editor). Streaks recalc on every change.
 */
function TrackerRing({ tracker, count, target, doneToday, onClick }) {
  const R = 13, C = 2 * Math.PI * R;
  const pct = target ? Math.min(1, count / target) : (doneToday ? 1 : 0);
  const weekDone = target > 0 && count >= target;
  const stroke = weekDone ? 'var(--gold)' : (tracker.color || 'var(--em)');
  return (
    <button
      type="button"
      className={`tracker-ring${doneToday ? ' is-done' : ''}`}
      onClick={onClick}
      aria-label={`${tracker.name}: ${doneToday ? 'logged today — tap to undo' : 'tap to log today'}`}
      title={doneToday ? 'Logged today — tap to undo' : 'Log today'}
    >
      <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
        <circle cx="17" cy="17" r={R} fill="none" stroke="var(--border)" strokeWidth="3" />
        {pct > 0 && (
          <circle cx="17" cy="17" r={R} fill="none" stroke={stroke} strokeWidth="3"
            strokeDasharray={`${(pct * C).toFixed(1)} ${C.toFixed(1)}`}
            strokeLinecap="round" transform="rotate(-90 17 17)" />
        )}
      </svg>
      <span className="tracker-ring-center">{doneToday ? '✓' : ''}</span>
    </button>
  );
}

/** The days a tracker is for, changed from its row. Nothing is written until Save. */
function TrackerDays({ tracker, onSave, onCancel }) {
  const [days, setDays] = useState(() => daysOf(tracker));
  return (
    <div className="tracker-days">
      <DayPicker value={days} onChange={setDays} testId="tracker-row-days" />
      <div className="tracker-days-acts">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>Cancel</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => onSave(days)}>Save</button>
      </div>
    </div>
  );
}

function TrackersList({ trackers, logs, streaks, onDelete, onOpenModal, update, onOpenAuto, recProvider = null }) {
  const today = getTodayStr();
  const todayLogs = logs?.[today] || {};
  const [daysFor, setDaysFor] = useState(null);      // the tracker whose days are open

  // Log today from the ring — boolean toggles, number increments by 1.
  // Mirrors the hub QuickLog boolean branch (logs + streak recalc, no
  // direct coin writes — weekly-challenge coins pay out through the
  // same flow they always have).
  function logToday(t) {
    update(prev => {
      const newLogs = { ...prev.logs };
      const dayLog = { ...(newLogs[today] || {}) };
      if (t.type === 'boolean') {
        if (dayLog[t.id]) delete dayLog[t.id];
        else dayLog[t.id] = true;
      } else {
        dayLog[t.id] = (typeof dayLog[t.id] === 'number' ? dayLog[t.id] : 0) + trackerStep(t, sourceById(t.auto?.source)?.step);
      }
      if (Object.keys(dayLog).length) newLogs[today] = dayLog;
      else delete newLogs[today];
      const newStreaks = recalcStreaks(newLogs, prev.trackers || [], prev.streaks || {});
      // The cell is now the user's. Without this an un-tick would be
      // refilled by the next sync, and a re-tick would keep claiming it
      // came from a device.
      return markManual({ ...prev, logs: newLogs, streaks: newStreaks }, today, [t.id]);
    });
  }

  return (
    <div className="card trackers-panel">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
        <h3 style={{ margin: 0 }}>Trackers</h3>
        <motion.button className="btn btn-primary btn-sm" data-ob="add-tracker" onClick={() => onOpenModal('addTrackerModal')}
          whileHover={{ scale: 1.08 }} whileTap={{ scale: 0.93 }}
          transition={{ type: 'spring', stiffness: 400, damping: 17 }}>+</motion.button>
      </div>
      <div id="trackersList">
        {!trackers.length && (
          <div className="section-empty">
            <div className="section-empty-icon"><Icon name="chart-column" size={30} strokeWidth={1.5} /></div>
            <div className="section-empty-title">No trackers yet</div>
            <div className="section-empty-body">Track habits, workouts, water — anything you want to build consistency around.</div>
            <button className="btn btn-primary btn-sm section-empty-cta" data-ob="add-tracker" onClick={() => onOpenModal('addTrackerModal')}>Add first tracker</button>
          </div>
        )}
        {trackers.map((t, index) => {
          const hasChallenge = !!(t.weeklyTarget && trackerWeeklyCoins(t));
          const { count, target } = hasChallenge
            ? getWeekProgress(logs, t)
            : { count: 0, target: 0 };
          const weekDone = hasChallenge && count >= target;
          const v = todayLogs[t.id];
          const doneToday = trackerDone(t, v);
          const s = t.type === 'boolean' ? streaks?.[t.id] : null;
          return (
            <motion.div
              key={t.id}
              className={`tracker-row${daysFor === t.id ? ' is-days' : ''}`}
              initial={{ opacity: 0, x: -16 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.3, delay: index * 0.05, ease: 'easeOut' }}
            >
              <TrackerRing tracker={t} count={count} target={target} doneToday={doneToday} onClick={() => logToday(t)} />
              <div className="tracker-row-main">
                <div className="tracker-row-name">
                  <span className="tracker-dot" style={{ background: t.color }}></span>
                  <span className="tracker-row-label">{t.name}</span>
                  {t.type !== 'boolean' && typeof v === 'number' && v > 0 && (
                    <span className="tracker-row-todayval">{fmtTrackerValue(v)}{dailyGoalOf(t) ? ` / ${fmtTrackerValue(dailyGoalOf(t))}` : ''}{t.unit ? ` ${t.unit}` : ''} today</span>
                  )}
                </div>
                {/* What fills this one in, and a way to change it. A
                    tracker with no rule still shows the control — the
                    feature is invisible otherwise, and it is the whole
                    point of having synced the data. */}
                <span className="tracker-tags">
                <button
                  type="button"
                  className={`tracker-auto${daysOf(t) ? ' is-on' : ''}`}
                  onClick={() => setDaysFor(id => (id === t.id ? null : t.id))}
                  aria-expanded={daysFor === t.id}
                  aria-label={`${t.name}: ${sayDays(t.days)}. Change the days`}
                  title="Which days it asks on"
                >
                  <Icon name="calendar-days" size={10} />
                  <span>{sayDays(t.days)}</span>
                </button>
                <button
                  type="button"
                  className={`tracker-auto${ruleChip(t) ? ' is-on' : ''}`}
                  onClick={() => onOpenAuto(t)}
                  title={ruleLabel(t, recProvider) ? `Filled in automatically — ${ruleLabel(t, recProvider)}` : 'Fill this in from synced data'}
                >
                  <Icon name="zap" size={10} />
                  <span>{ruleChip(t, recProvider) || 'Auto-fill'}</span>
                </button>
                </span>
              </div>
              <div className="tracker-row-right">
                {hasChallenge ? (
                  <div className={`tracker-row-frac${weekDone ? ' is-done' : ''}`}>
                    {weekDone ? '✓ ' : ''}{count}<span>/{target} wk</span>
                  </div>
                ) : (
                  <div className="tracker-row-frac"><span>{!askedOn(t, today) ? 'not today' : t.type === 'boolean' ? (daysOf(t) ? 'today' : 'daily') : (t.unit || 'number')}</span></div>
                )}
                <div className="tracker-row-meta">
                  {s?.current > 0 && <span className="tracker-row-fire">🔥{s.current}</span>}
                  {s?.best > (s?.current || 0) && <span> best {s.best}</span>}
                  {hasChallenge && <span className="tracker-row-coins"> ⬡{trackerWeeklyCoins(t)}</span>}
                </div>
              </div>
              <button
                className="tracker-row-del"
                onClick={e => { e.stopPropagation(); onDelete(t.id); }}
                aria-label={`Delete ${t.name}`}
              ><Icon name="x" size={13} /></button>
              {daysFor === t.id && (
                <TrackerDays tracker={t} onCancel={() => setDaysFor(null)}
                             onSave={days => { update(prev => editTracker(prev, t.id, { days }, { today: getTodayStr() })); setDaysFor(null); }} />
              )}
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

// Tab definition — one source of truth for the nav and the switcher,
// same shape as SETTINGS_TABS so the two read alike.
const TRACK_TABS = [
  { id: 'trackers', label: 'Trackers' },
  { id: 'diet',     label: 'Diet'     },
  { id: 'vitals',   label: 'Vitals'   },
];

/**
 * Right-click a day → tick trackers, saved as you tick.
 *
 * Logging a day used to be: click the day, scroll to a panel below the
 * calendar, tick, then find Save. Four actions and a scroll for a
 * checkbox, and on a tall calendar the panel was off-screen — so the
 * click appeared to do nothing.
 *
 * Every tick here writes immediately. There is no Save because there is
 * nothing to save: an unsaved checkbox is a state the user has to
 * remember they are in, and this is the one interaction in the app
 * where they are doing five in a row.
 *
 * In multi-select the same menu applies to every selected day at once,
 * which is what the mode was always for — it previously selected days
 * and then still made you use the panel.
 *
 * Portalled to <body> because the calendar cell is inside an
 * overflow-hidden card; rendered in place it would be clipped by the
 * cell it belongs to.
 */
function DayTickMenu({ x, y, dates, trackers, logs, events, shift, onClose, update, onAddEvent, onAddSpan, onEditEvent }) {
  const ref = useRef(null);

  // Close on anything that is not this menu: outside click, Escape,
  // scroll, resize. A context menu that survives a scroll ends up
  // floating over unrelated content.
  useEffect(() => {
    const onDown = e => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onClose, true);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onClose, true);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);

  // Keep it on screen. Measured after mount rather than guessed from
  // the click point, because the height depends on how many trackers
  // there are.
  const [pos, setPos] = useState({ left: x, top: y });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const pad = 8;
    setPos({
      left: Math.max(pad, Math.min(x, window.innerWidth - r.width - pad)),
      top: Math.max(pad, Math.min(y, window.innerHeight - r.height - pad)),
    });
  }, [x, y, trackers.length, (events || []).length]);

  const multi = dates.length > 1;
  // A run of neighbouring days picked together is usually ONE thing — a
  // week away — so offer it as one multi-day event beside the per-day add.
  const contiguous = multi && isContiguous(dates);

  /**
   * A tracker's state across the selected days: on, off, or mixed.
   * Mixed matters — with ten days selected and three already ticked,
   * neither "on" nor "off" is true, and showing either would be a lie
   * about data the user is about to overwrite.
   */
  function stateOf(t) {
    let on = 0;
    for (const d of dates) if ((logs[d] || {})[t.id]) on++;
    if (on === 0) return 'off';
    if (on === dates.length) return 'on';
    return 'mixed';
  }

  /** Mixed resolves to ON — the intent of clicking a partial box is
   *  "make them all like this", and off is what the row already mostly
   *  is. Numbers store a count, booleans a flag, same as the panel. */
  function toggle(t) {
    const next = stateOf(t) !== 'on';
    update(prev => {
      const newLogs = { ...prev.logs };
      for (const d of dates) {
        const day = { ...(newLogs[d] || {}) };
        if (next) day[t.id] = t.type === 'boolean' ? true : (typeof day[t.id] === 'number' ? day[t.id] : 1);
        else delete day[t.id];
        if (Object.keys(day).length) newLogs[d] = day;
        else delete newLogs[d];       // an empty day is no day, not {}
      }
      const streaks = recalcStreaks(newLogs, prev.trackers || [], prev.streaks || {});
      let out = { ...prev, logs: newLogs, streaks };
      for (const d of dates) out = markManual(out, d, [t.id]);
      return out;
    });
  }

  function clearAll() {
    update(prev => {
      const newLogs = { ...prev.logs };
      for (const d of dates) delete newLogs[d];
      const streaks = recalcStreaks(newLogs, prev.trackers || [], prev.streaks || {});
      // Clearing a day is a decision about every tracker on it, so no
      // rule may quietly put any of them back tomorrow.
      const ids = (prev.trackers || []).map(t => t.id);
      let out = { ...prev, logs: newLogs, streaks };
      for (const d of dates) out = markManual(out, d, ids);
      return out;
    });
  }

  const label = multi
    ? `${dates.length} days selected`
    : new Date(dates[0] + 'T12:00').toLocaleDateString(undefined,
        { weekday: 'short', day: 'numeric', month: 'short' });

  return createPortal(
    <div ref={ref} className="daymenu" style={{ left: pos.left, top: pos.top }}
         role="dialog" aria-label="Log trackers">
      <div className="daymenu-head">
        {label}
        {multi && <span className="daymenu-multi">applies to all</span>}
      </div>

      {/* Owner only: the day on the rota, first, because on this
          calendar it is the fact that decides everything else. */}
      {shift && (
        <div className={`daymenu-shift is-${shift.shift}`}>
          {shift.chip && <span className="daymenu-shift-chip">{shift.chip}</span>}
          <span className="daymenu-shift-lbl">{shift.label}</span>
        </div>
      )}

      {!trackers.length && <div className="daymenu-empty">No trackers yet.</div>}

      {trackers.map(t => {
        const st = stateOf(t);
        return (
          <button key={t.id} type="button"
                  className={`daymenu-row is-${st}`}
                  onClick={() => toggle(t)}>
            <span className={`daymenu-box is-${st}`} style={st !== 'off' ? { borderColor: t.color, background: st === 'on' ? t.color : 'transparent' } : undefined}>
              {st === 'on' ? '✓' : st === 'mixed' ? '–' : ''}
            </span>
            <span className="daymenu-name">{t.name}</span>
            {st === 'mixed' && <span className="daymenu-partial">some</span>}
          </button>
        );
      })}

      {/* Events. Below the ticks because ticking is the frequent act and
          the frequent act keeps the top of the menu; adding an event is
          deliberate and can afford the extra travel. Existing events are
          listed so the menu answers "what is on this day" too — right-
          clicking a day and being told only about trackers, when the
          cell plainly shows an event, would read as a dead end. */}
      <div className="daymenu-sep" role="separator" />

      {!multi && (events || []).length > 0 && (
        <div className="daymenu-events">
          {events.map(ev => (ev.source === 'device' ? (
            /* The phone's own calendar (lib/calendar/device.js): read-only
               here, so a click opens it in Apple Calendar. */
            <button key={ev.id} type="button" className="daymenu-ev"
                    title={`${ev.title}. From your iPhone calendar; opens in Calendar.`}
                    onClick={() => { openInDeviceCalendar(ev.startMs); onClose(); }}>
              <span className="daymenu-ev-dot" style={{ background: eventColour(ev) }} />
              <span className="daymenu-ev-name">{ev.title}</span>
              <span className="daymenu-ev-when">{eventWhen(ev) || ev.span || 'All day'}</span>
            </button>
          ) : ev.derived ? (
            /* A trip. It is a VIEW of S.holidays, not a stored event, so
               there is nothing here to edit — offering an editor that
               could not save would be worse than not offering one. It
               says where it comes from instead. */
            <div key={ev.id} className="daymenu-ev is-derived" title={`${ev.title} — ${ev.span}. Edit it in the Holiday planner.`}>
              <span className="daymenu-ev-dot" style={{ background: eventColour(ev) }} />
              <span className="daymenu-ev-name">{ev.title}</span>
              <span className="daymenu-ev-when">{ev.span}</span>
            </div>
          ) : (
            /* A multi-day event opens the editor for the WHOLE span —
               "Day 2 of 5" says which day of it this is, and that the
               edit is not just today's. */
            <button key={ev.id} type="button" className="daymenu-ev"
                    title={ev.source === 'span' ? `${ev.title} — ${ev.span}. Edits the whole event.` : undefined}
                    onClick={() => onEditEvent(ev)}>
              <span className="daymenu-ev-dot" style={{ background: eventColour(ev) }} />
              <span className="daymenu-ev-name">{ev.title}</span>
              <span className="daymenu-ev-when">{ev.source === 'span' ? ev.span : (eventWhen(ev) || 'All day')}</span>
            </button>
          )))}
        </div>
      )}

      <button type="button" className="daymenu-add" onClick={onAddEvent}>
        <span className="daymenu-add-plus" aria-hidden="true">+</span>
        Add event{multi ? ` to ${dates.length} days` : ''}
      </button>
      {contiguous && (
        <button type="button" className="daymenu-add is-span" onClick={onAddSpan}>
          <span className="daymenu-add-plus" aria-hidden="true">↔</span>
          Add as one multi-day event
        </button>
      )}

      {trackers.length > 0 && (
        <button type="button" className="daymenu-clear" onClick={clearAll}>
          Clear {multi ? 'these days' : 'this day'}
        </button>
      )}
      <div className="daymenu-foot">Ticks save as you go</div>
    </div>,
    document.body,
  );
}

/** Rows of events a month cell shows before "+N more". */
const MAX_ROWS = 2;

/**
 * What a month cell shows of its day: multi-day bars, then single events.
 *
 * Two rows then a count — a cell that lists everything stops being a
 * month view. Bar lanes count as rows (including an empty lane held open
 * so a bar on the lane below lines up with its neighbours in the week),
 * then single events fill whatever is left.
 *
 * Each cell draws its own SEGMENT of a bar. What makes the segments read
 * as one bar is the lane (same height across the row, from barLayout)
 * and the CSS: a continuing edge runs out through the cell padding to
 * the middle of the grid gap, where the next cell's segment meets it.
 * The title is drawn once, on the first day and at the start of each
 * week row, and runs across the segments after it (`--run` cells).
 */
function CellEvents({ all, lanes: allLanes, col }) {
  if (!all || !all.length) return null;
  const lanes = (allLanes || []).slice(0, MAX_ROWS);
  const barsShown = lanes.filter(Boolean).length;
  const singles = all.filter(ev => !isBarEvent(ev)).slice(0, Math.max(0, MAX_ROWS - lanes.length));
  const more = all.length - barsShown - singles.length;
  return (
    <>
      {lanes.length > 0 && (
        <div className="cal-bars" style={{ '--lanes': lanes.length }}>
          {lanes.map((seg, i) => seg && (
            <span key={seg.key}
                  className={'cal-bar'
                    + (seg.isStart ? ' is-start' : '')
                    + (seg.isEnd ? ' is-end' : '')
                    + (col === 0 ? ' is-row-first' : '')
                    + (col === 6 ? ' is-row-last' : '')}
                  style={{ '--lane': i, '--bar': eventColour(seg.ev) }}
                  title={[seg.ev.title, seg.ev.span, seg.ev.location].filter(Boolean).join(' · ')}>
              {seg.showTitle && (
                <span className="cal-bar-title" style={{ '--run': seg.run }}>{seg.ev.title}</span>
              )}
            </span>
          ))}
        </div>
      )}
      {(singles.length > 0 || more > 0) && (
        <div className="cal-events">
          {singles.map(ev => (
            <span key={ev.id} className="cal-event"
                  title={[ev.span || eventWhen(ev), ev.title, ev.location].filter(Boolean).join(' · ')}>
              <span className="cal-event-dot" style={{ background: eventColour(ev) }} />
              {/* The title needs its own box. text-overflow does
                  nothing on a flex container, so a bare text node
                  here was hard-clipped mid-word instead of
                  ellipsised — "Flight to Dublin — ba". */}
              <span className="cal-event-name">{ev.title}</span>
            </span>
          ))}
          {more > 0 && <span className="cal-event-more">+{more} more</span>}
        </div>
      )}
    </>
  );
}

function CalendarView({ S, update, onShowCoinToast, nutritionMonthData, userId }) {
  // Events for the visible month, read in one pass rather than 42
  // lookups. Empty until the add-event UI exists; the grid is built to
  // carry them now so that UI is a form, not a redesign.
  const monthEvents = useMemo(
    () => eventsInMonth(S, S.calYear, S.calMonth),
    [S, S.calYear, S.calMonth],
  );
  // Multi-day things (spans and trips) as bars: which lane each day of
  // each bar sits in, per week row — see barLayout in lib/calendar/spans.
  const bars = useMemo(
    () => barLayout(monthEvents, S.calYear, S.calMonth),
    [monthEvents, S.calYear, S.calMonth],
  );
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const { calYear, calMonth, trackers, logs, multiSelectMode, multiSelectedDays } = S;

  // The owner's shift pattern on the calendar (Upgrade → Rotation).
  // Owner-only and compiled out of native builds; for anyone else the
  // memo below never runs and nothing is drawn.
  const { isOwner } = useIsOwner(OWNER_SURFACES_IN_BUILD ? userId : null);
  const owner = OWNER_SURFACES_IN_BUILD && isOwner;
  const shiftsOn = owner && showsOnCalendar(S);
  const shiftChips = useMemo(
    () => (shiftsOn ? shiftChipsInMonth(S, calYear, calMonth) : null),
    // S.rotation carries the overrides and the schedule — nothing else matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shiftsOn, S.rotation, calYear, calMonth],
  );

  function changeMonth(d) {
    update(prev => {
      let m = prev.calMonth + d;
      let y = prev.calYear;
      if (m < 0) { m = 11; y--; }
      if (m > 11) { m = 0; y++; }
      return { ...prev, calMonth: m, calYear: y };
    });
  }

  function toggleMultiSelect() {
    update(prev => ({
      ...prev,
      multiSelectMode: !prev.multiSelectMode,
      multiSelectedDays: [],
    }));
  }

  function cancelMultiSelect() {
    update(prev => ({ ...prev, multiSelectMode: false, multiSelectedDays: [], selectedLogDate: null }));
  }

  function clearSelectedDays() {
    if (!multiSelectedDays.length) { alert('Select at least one day.'); return; }
    if (!window.confirm(`Remove all markers from ${multiSelectedDays.length} selected day${multiSelectedDays.length !== 1 ? 's' : ''}?`)) return;
    update(prev => {
      const newLogs = { ...prev.logs };
      (prev.multiSelectedDays || []).forEach(key => { delete newLogs[key]; });
      return { ...prev, logs: newLogs, multiSelectMode: false, multiSelectedDays: [] };
    });
  }

  // Right-click target: the day under the cursor, or — in multi-select
  // — every day currently chosen.
  const [menu, setMenu] = useState(null);   // { x, y, dates } | null
  // { dates, event } — event null for a new one. Separate from `menu`
  // because the menu closes the moment the modal opens; keeping them in
  // one piece of state made "add event" close its own dialog.
  const [eventForm, setEventForm] = useState(null);

  function handleDayContext(e, key) {
    e.preventDefault();
    e.stopPropagation();
    const dates = multiSelectMode
      ? (multiSelectedDays.length ? multiSelectedDays : [key])
      : [key];
    setMenu({ x: e.clientX, y: e.clientY, dates });
  }

  function handleDayClick(key) {
    if (multiSelectMode) {
      update(prev => ({
        ...prev,
        multiSelectedDays: prev.multiSelectedDays.includes(key)
          ? prev.multiSelectedDays.filter(k => k !== key)
          : [...prev.multiSelectedDays, key],
      }));
    } else {
      update(prev => ({ ...prev, selectedLogDate: key }));
      // Scroll log panel into view after React re-renders
      setTimeout(() => {
        const panel = document.querySelector('.log-panel');
        if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 50);
    }
  }

  // Build calendar grid
  const firstDay = new Date(calYear, calMonth, 1).getDay();
  const dim = new Date(calYear, calMonth + 1, 0).getDate();
  const offset = (firstDay + 6) % 7;
  const today = new Date();
  const cells = [];
  for (let i = 0; i < offset; i++) cells.push({ empty: true, key: 'e' + i });
  for (let day = 1; day <= dim; day++) {
    const key = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dayLogs = logs[key] || {};
    const isToday = today.getFullYear() === calYear && today.getMonth() === calMonth && today.getDate() === day;
    const isSelected = multiSelectedDays.includes(key);
    const tids = Object.keys(dayLogs);
    cells.push({ day, key, dayLogs, isToday, isSelected, tids, col: (offset + day - 1) % 7 });
  }

  const selectedKey = S.selectedLogDate;
  const selectedDay = selectedKey ? parseInt(selectedKey.split('-')[2]) : null;
  const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function saveLog() {
    const key = selectedKey;
    if (!key) return;
    const logData = {}, onForm = [];
    trackers.forEach(t => {
      const el = document.getElementById('log-' + t.id);
      if (!el) return;
      onForm.push(t.id);
      if (t.type === 'boolean') { if (el.checked) logData[t.id] = true; }
      else { const v = parseFloat(el.value); if (!isNaN(v) && v !== 0) logData[t.id] = v; }
    });

    // Merge log save + weekly coin check into ONE atomic update to avoid
    // stale-state races across multiple setS calls.
    update(prev => {
      // 1. Save the log entry
      const newLogs = { ...prev.logs };
      const before = prev.logs?.[key] || {};
      const dayLog = saveDay(before, logData, onForm);
      if (Object.keys(dayLog).length) newLogs[key] = dayLog;
      else delete newLogs[key];

      let next = { ...prev, logs: newLogs };

      // Only the cells this save actually CHANGED become the user's.
      // Marking the whole day would mean that opening the panel to type
      // one number froze every rule on that day — including the tick a
      // wearable had not reported yet.
      const changed = trackers.filter(t => before[t.id] !== dayLog[t.id]).map(t => t.id);
      next = markManual(next, key, changed);

      // 2. Recalculate streaks
      const newStreaks = recalcStreaks(newLogs, prev.trackers || [], prev.streaks || {});
      next = { ...next, streaks: newStreaks };

      // 3. Weekly challenge — symmetric award/refund so toggling a log
      // can't farm coins (mirrors QuickLog; see the anti-scam note there).
      trackers.forEach(t => {
        // Capped at read time (trackerWeeklyCoins) — a value stored before
        // the 50-coin cap, or edited into state, can't pay more.
        const reward = trackerWeeklyCoins(t);
        const want = weeklyTargetOf(t, key);
        if (!want || !reward) return;
        const weekKey = getWeekKey(key);
        const awardKey = 'awarded_' + t.id + '_' + weekKey;
        const count = countWeekLogs(newLogs, t.id, key, t);
        const alreadyAwarded = !!next[awardKey];

        if (count >= want && !alreadyAwarded) {
          const coins = (next.coins || 0) + reward;
          const coinHistory = [
            { type: 'earn', label: t.name + ' weekly goal (' + want + 'x)', amount: reward, ts: Date.now() },
            ...(next.coinHistory || []),
          ];
          onShowCoinToast('+' + reward + ' ⬡ — ' + t.name + ' weekly goal!', true);
          fireGoal();
          next = { ...next, [awardKey]: true, coins, coinHistory };
        } else if (count < want && alreadyAwarded && !metEarlier(t, newLogs, key)) {
          const coins = Math.max(0, (next.coins || 0) - reward);
          const coinHistory = [
            { type: 'refund', label: t.name + ' weekly goal reversed', amount: -reward, ts: Date.now() },
            ...(next.coinHistory || []),
          ];
          const reversed = { ...next, coins, coinHistory };
          delete reversed[awardKey];
          next = reversed;
        }
      });

      // 4. Streak milestones (only for today's log)
      const today = getTodayStr();
      if (key === today) {
        trackers.forEach(t => {
          if (t.type !== 'boolean') return;
          const updatedStreak = newStreaks[t.id]?.current;
          if (updatedStreak === 7) {
            fireStreak7();
            onShowCoinToast(`🔥 7 day streak on ${t.name}!`, true);
          } else if (updatedStreak === 30) {
            fireStreak30();
            onShowCoinToast(`🔥 30 day streak — incredible consistency!`, true);
          }
        });
      }

      return next;
    });

    const btn = document.querySelector('.log-save-btn');
    if (btn) { btn.textContent = '✓ Saved'; btn.style.background = 'var(--em-light)'; setTimeout(() => { btn.textContent = 'Save'; btn.style.background = 'var(--em)'; }, 1400); }
  }

  function clearDay() {
    if (!selectedKey) return;
    if (!window.confirm('Remove all markers for this day?')) return;
    update(prev => {
      const newLogs = { ...prev.logs };
      delete newLogs[selectedKey];
      const ids = (prev.trackers || []).map(t => t.id);
      return markManual({ ...prev, logs: newLogs, selectedLogDate: null }, selectedKey, ids);
    });
  }

  return (
    <div className="card" style={{ padding: '22px' }}>
      <div className="cal-header">
        <div className="cal-month-title">{months[calMonth]} {calYear}</div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          {owner && (
            <button type="button"
              className={`multi-toggle-btn cal-shift-toggle${shiftsOn ? ' active' : ''}`}
              onClick={() => update(prev => setShowOnCalendar(prev, !showsOnCalendar(prev)))}
              aria-pressed={shiftsOn}
              title={shiftsOn ? 'Hide your shifts on the calendar' : 'Show your shifts on the calendar'}
            ><span style={{display:'inline-flex',alignItems:'center',gap:6}}><Icon name={shiftsOn ? 'square-check-big' : 'square'} size={14} /> Shifts</span></button>
          )}
          <button
            className={`multi-toggle-btn${multiSelectMode ? ' active' : ''}`}
            onClick={toggleMultiSelect}
          ><span style={{display:'inline-flex',alignItems:'center',gap:6}}><Icon name={multiSelectMode ? 'square-check-big' : 'square'} size={14} /> Multi-select</span></button>
          <div className="cal-nav">
            <button className="cal-nav-btn" onClick={() => changeMonth(-1)} aria-label="Previous month"><Icon name="chevron-left" size={16} /></button>
            <button className="cal-nav-btn" onClick={() => changeMonth(1)} aria-label="Next month"><Icon name="chevron-right" size={16} /></button>
          </div>
        </div>
      </div>

      {multiSelectMode && (
        <div id="multiSelectBar" style={{ display: 'block' }}>
          <div className="cal-multiselect-bar">
            <span>{multiSelectedDays.length} day{multiSelectedDays.length !== 1 ? 's' : ''} selected</span>
            <div className="ms-actions">
              <button className="ms-btn ms-btn-apply" onClick={() => {
                if (!multiSelectedDays.length) { alert('Select at least one day.'); return; }
                update(prev => ({ ...prev, _multiLogOpen: true }));
              }}>Apply to Selected</button>
              <button className="ms-btn" onClick={clearSelectedDays} style={{ background: 'rgba(220,38,38,0.12)', color: '#f87171', border: '1px solid rgba(220,38,38,0.3)' }}>Clear Days</button>
              <button className="ms-btn ms-btn-cancel" onClick={cancelMultiSelect}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      <div className="cal-days-header">
        {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map(d => <div key={d} className="cal-day-label">{d}</div>)}
      </div>
      <div className="cal-grid">
        {cells.map(cell => {
          if (cell.empty) return <div key={cell.key} className="cal-cell empty"></div>;
          const firstTid = cell.tids[0];
          const firstTracker = firstTid ? trackers.find(t => t.id === firstTid) : null;
          return (
            <div
              key={cell.key}
              className={`cal-cell${cell.isToday ? ' today' : ''}${cell.tids.length ? ' has-logs' : ''}${cell.isSelected ? ' selected' : ''}${shiftChips && shiftChips[cell.key] ? ' has-shift' : ''}`}
              onClick={() => handleDayClick(cell.key)}
              onContextMenu={e => handleDayContext(e, cell.key)}
              title={cell.isToday ? 'Today — right-click to tick trackers or add an event' : 'Right-click to tick trackers or add an event'}
              aria-current={cell.isToday ? 'date' : undefined}
            >
              {firstTracker && <div className="cal-cell-fill" style={{ background: firstTracker.color }}></div>}
              {/* Today gets a filled date badge and, where the cell is wide
                  enough, a "Today" tag. It used to share the 2px border with
                  the selected day — and the selected day starts as today, so
                  nothing told you which square was now. */}
              {/* A fixed-height head, so the bar lanes under it start at the
                  same height in every cell of a row — today's badge is
                  taller than a plain numeral, and a bar that stepped down
                  12px on today would stop reading as one bar. */}
              <div className="cal-cell-head">
                <div className="cal-date">{cell.day}</div>
                {cell.isToday && <span className="cal-today-tag" aria-hidden="true">Today</span>}
              </div>
              {/* Owner's shift chip: absolutely placed in the cell's
                  top-right, outside the head, so it adds no row and the
                  head keeps its fixed height. */}
              {shiftChips && shiftChips[cell.key] && (
                <span className={`cal-shift is-${shiftChips[cell.key].shift}`} title={shiftChips[cell.key].label}
                      data-tiny={shiftChips[cell.key].tiny}>
                  <span className="cal-shift-txt">{shiftChips[cell.key].chip}</span>
                </span>
              )}
              <CellEvents all={monthEvents[cell.key]} lanes={bars[cell.key]?.lanes} col={cell.col} />
              {(cell.tids.length > 0 || (nutritionMonthData && nutritionMonthData[cell.key])) && (
                <div className="cal-dots">
                  {cell.tids.map(tid => {
                    const tr = trackers.find(t => t.id === tid);
                    return tr ? <div key={tid} className="cal-dot" style={{ background: tr.color }}></div> : null;
                  })}
                  {nutritionMonthData && nutritionMonthData[cell.key] && (
                    <div
                      className="cal-dot"
                      style={{ background: '#1a7a4a', boxShadow: '0 0 0 1px rgba(26,122,74,.3)' }}
                      title={`${Math.round(nutritionMonthData[cell.key].calories || 0)} kcal logged`}
                    />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {menu && (
        <DayTickMenu
          x={menu.x} y={menu.y} dates={menu.dates}
          trackers={trackers} logs={logs}
          events={menu.dates.length === 1 ? eventsOn(S, menu.dates[0]) : []}
          shift={shiftsOn && menu.dates.length === 1
            // the day's label carries its session — the planned one (owner's edits win, then the lifts plan)
            ? shiftOn({ ...S, rotation: { ...(S.rotation || {}), overrides: effectiveOverrides(S) } }, menu.dates[0]) : null}
          update={update}
          onClose={() => setMenu(null)}
          onAddEvent={() => { setEventForm({ dates: menu.dates, event: null }); setMenu(null); }}
          onAddSpan={() => { setEventForm({ dates: menu.dates, event: null, multiDay: true }); setMenu(null); }}
          onEditEvent={ev => { setEventForm({ dates: menu.dates, event: ev }); setMenu(null); }}
        />
      )}

      {eventForm && (
        <EventModal
          dates={eventForm.dates}
          event={eventForm.event}
          calendarEvents={S.calendarEvents}
          calendarSpans={S.calendarSpans}
          multiDay={!!eventForm.multiDay}
          update={update}
          onClose={() => setEventForm(null)}
        />
      )}

      <div className="cal-legend">
        {trackers.map(t => (
          <div key={t.id} className="legend-item">
            <div className="legend-dot" style={{ background: t.color }}></div>
            {t.name}
          </div>
        ))}
        {Object.keys(nutritionMonthData || {}).length > 0 && (
          <div className="legend-item">
            <div className="legend-dot" style={{ background: '#1a7a4a', boxShadow: '0 0 0 1px rgba(26,122,74,.3)' }}></div>
            Nutrition
          </div>
        )}
      </div>

      {selectedKey && !multiSelectMode && (
        <div className="log-panel" style={{ display: 'block' }}>
          <div className="log-panel-header">{selectedDay} {shortMonths[calMonth]} {calYear}</div>
          <div id="logEntriesForm">
            {!trackers.length && (
              <div style={{ fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', color: 'var(--text-muted)' }}>Add trackers first.</div>
            )}
            {trackers.map(t => {
              const dayLogs = logs[selectedKey] || {};
              // Where a filled cell came from. A number the user cannot
              // trace is a number they stop trusting, so anything a rule
              // wrote says so and says what reading caused it.
              const prov = isAutoFilled(S, selectedKey, t.id) ? autoProvenance(S, selectedKey, t.id) : null;
              return (
                <div key={t.id} className="log-entry-row">
                  <label className="log-entry-label">
                    <div className="log-dot" style={{ background: t.color }}></div>
                    {t.name}
                    {prov && <span className="log-auto" title={`${prov.text} — change it and it stays yours`}>auto</span>}
                  </label>
                  {t.type === 'boolean'
                    ? <input type="checkbox" className="log-checkbox" id={`log-${t.id}`} defaultChecked={dayLogs[t.id] === true} />
                    : <input type="number" className="log-number-input" id={`log-${t.id}`} defaultValue={dayLogs[t.id] !== undefined ? dayLogs[t.id] : ''} placeholder={t.unit || '0'} />
                  }
                </div>
              );
            })}
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button className="log-save-btn" onClick={saveLog}>Save</button>
            <button
              onClick={clearDay}
              style={{ padding: '7px 14px', borderRadius: '8px', border: '1px solid var(--border)', background: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '12px', fontFamily: 'var(--mono)' }}
              title="Remove all markers for this day"
            ><span style={{display:'inline-flex',alignItems:'center',gap:6}}><Icon name="trash-2" size={13} /> Clear Day</span></button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TrackSection({ S, update, active, onOpenModal, onShowCoinToast, userId, requestedTab, onView }) {
  const [nutritionMonthData, setNutritionMonthData] = useState({});
  const [tab, setTab] = useState('trackers');
  // Which tracker's auto-fill rule is being edited, if any.
  const [autoFor, setAutoFor] = useState(null);
  // Whose score a recovery rule reads — WHOOP Recovery / Oura Readiness
  // by name on the tracker chip, neutral when the log can't say.
  const recProvider = useMemo(() => recoveryProvider(S), [S.vitalsLog, S.whoopConnected, S.ouraConnected]); // eslint-disable-line react-hooks/exhaustive-deps
  // Auto-fill offers the Lifts rule to the owner only (Lifts is theirs).
  const { isOwner } = useIsOwner(OWNER_SURFACES_IN_BUILD ? userId : null);
  const owner = OWNER_SURFACES_IN_BUILD && isOwner;

  // Same right-click transparency the hub modules have, same store
  // (S.moduleTransparency) and same menu component — a second
  // implementation would drift the first time either was touched.
  // Day cells stopPropagation on their own context menu, so
  // right-clicking a day still gets the tracker ticks and only the
  // chrome around it opens this.
  const moduleMenu = useHubModuleMenu({ S, update });

  // Deep-link into a tab. Carries a nonce rather than a bare id so
  // asking for the same tab twice still moves you back to it — same
  // shape as SettingsSection's.
  useEffect(() => {
    if (!requestedTab?.tab) return;
    if (!TRACK_TABS.some(t => t.id === requestedTab.tab)) return;
    setTab(requestedTab.tab);
  }, [requestedTab]);
  // Tell App which tab is open: a page's own background follows it (lib/backgrounds/pages.js).
  useEffect(() => { onView?.(tab); }, [tab, onView]);

  return (
    <section id="track" className={`section${active ? ' active' : ''}`}>
      <motion.div
        style={{ marginBottom: '20px' }}
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.4, ease: 'easeOut' }}
      >
        <div className="eyebrow">Daily Habits</div>
        <div className="sec-title">Track <SectionHelp
          title="Track"
          rows={[
            { term: 'Trackers', def: 'Tick habits against weekly targets. Select several days to log at once.' },
            { term: 'Nutrition', def: 'Search, scan a barcode, or photograph a plate.' },
            // Apple Health import is owner-only and compiled out of the
            // native build, so only the owner's help names it (item 119).
            { term: 'Vitals', def: OWNER_SURFACES_IN_BUILD && typeof window !== 'undefined' && window.__vantageOwner
              ? 'Type them in, or sync from WHOOP, Oura or Apple Health.'
              : 'Type them in, or sync from WHOOP or Oura.' },
            { term: 'Body', def: 'Your weight trend against a goal.' },
          ]}
        /></div>
      </motion.div>
      {/* Tabs, not columns.
          This was three columns side by side — Calendar, Vitals+Body,
          Nutrition — which meant the calendar, the thing the page is
          actually organised around, got a third of the width and drew a
          grid of 30px cells. Splitting them into tabs gives each one the
          full page, and the calendar the room to become something you
          can put events on.
          The tab classes are Settings' own, deliberately: consistency
          here is a shared stylesheet, not a second implementation that
          looks similar until one of them is edited. */}
      <div className="track-tabs" role="tablist" aria-label="Track sections">
        {TRACK_TABS.map(t => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={`track-panel-${t.id}`}
            id={`track-tab-${t.id}`}
            className={`settings-tab${tab === t.id ? ' settings-tab-active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div
        id={`track-panel-${tab}`}
        className="track-panel"
        role="tabpanel"
        aria-labelledby={`track-tab-${tab}`}
      >
        {/* ── TRACKERS ── the list beside a full-width calendar. */}
        {tab === 'trackers' && (
          <div className="track-layout"
               ref={moduleMenu.rootRef}
               onContextMenu={moduleMenu.onContextMenu}>
            <aside className="track-side"
                   data-hub-module="track-trackers"
                   data-hub-module-label="Trackers">
              <TrackersList
                trackers={S.trackers}
                logs={S.logs}
                streaks={S.streaks || {}}
                onDelete={id => update(prev => removeTracker(prev, id))}
                onOpenModal={onOpenModal}
                update={update}
                onOpenAuto={setAutoFor}
                recProvider={recProvider}
              />
            </aside>
            <div className="track-main"
                 data-hub-module="track-calendar"
                 data-hub-module-label="Calendar">
              <CalendarView S={S} update={update} onShowCoinToast={onShowCoinToast} nutritionMonthData={nutritionMonthData} userId={userId} />
            </div>
          </div>
        )}

        {/* ── DIET ── */}
        {tab === 'diet' && (
          userId
            ? <NutritionSection
                userId={userId}
                S={S}
                update={update}
                selectedDate={S.selectedLogDate || null}
                calYear={S.calYear}
                calMonth={S.calMonth}
                onShowCoinToast={onShowCoinToast}
                onMonthDataReady={setNutritionMonthData}
                onOpenModal={onOpenModal}
              />
            : <div className="card" style={{ padding: '22px' }}><div className="settings-empty">Sign in to log nutrition.</div></div>
        )}

        {/* ── VITALS ──
            The panel is the whole tab now. The Body card and the old
            Vitals & Macros history card came out on 2026-08-19: both
            displayed the same readings a second time, in a second
            visual language, directly under the panel that already
            shows them.

            The one thing only the history table could do was correct a
            reading from three weeks ago, so that moved into the entry
            modal rather than going with it — the modal picks its date.
            Neither component is deleted; BodyBody is still a hub widget
            and VitalsHistoryCard still holds the Apple Health import,
            which Settings reaches directly. */}
        {tab === 'vitals' && <VitalsPanel S={S} update={update} />}
      </div>

      {/* Rendered OUTSIDE .track-layout on purpose. That element has a
          backdrop-filter, which makes it the containing block for any
          position:fixed descendant — so a menu rendered inside it was
          positioned relative to the panel instead of the viewport and
          landed off-screen the moment the panel was tall. */}
      {moduleMenu.menuNode}

      {autoFor && (
        <AutoFillModal
          tracker={S.trackers.find(t => t.id === autoFor.id) || autoFor}
          S={S}
          update={update}
          owner={owner}
          onClose={() => setAutoFor(null)}
        />
      )}

      {/* The Diet tab reports the month's nutrition totals up so the
          calendar can dot the days that have food logged. It only does
          that while mounted, so a user who has not opened Diet this
          session sees no nutrition dots until they do — mounting it
          hidden purely to collect them would cost a query per month on
          every visit to Track, which is the wrong trade on a Micro
          instance. */}
    </section>
  );
}
