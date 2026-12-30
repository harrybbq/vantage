/**
 * The Hub's cards that the climb draws its own way: food, the next trip,
 * vitals, goals, coins and habits. What adds up is a stair, what has a
 * target to land on is a level with a mark, and a reading is a row of
 * squares against your usual. Same data and the same routes as the
 * console's bodies; the only writes are the ones they make.
 */
import { useEffect, useState } from 'react';
import Icon from '../../../components/Icon';
import MiniRunner from '../../../components/widgets/prime/MiniRunner';
import { MiniFlight, PathFlight, Strip } from '../Stair';
import { getTodayStr } from '../../../utils/helpers';
import { useDaySummary } from '../../../lib/diet/daySummary';
import { useTodayMeals } from '../../../lib/diet/todayMeals';
import { groupByTime, weekOf, weekWords, shiftDay } from '../../../lib/diet/foodDay';
import { planDayFor, planGoalFor } from '../../../lib/plan/planDay';
import { mealWord, onNights } from '../../../lib/hub/mealWord';
import { goalsView } from '../../../lib/achievements/goalsList';
import { pinnableGoals } from '../../../components/widgets/GoalsWidget';
import { fmtMetric, metricLabel, resolvePicks } from '../../../lib/vitals/metrics';
import { recoveryProvider, recoveryShort } from '../../../lib/vitals/recoverySource';
import { usualRange, standingOf } from '../../../lib/vitals/usual';
import { flightOn } from '../../../lib/holiday/flights';
import { tripBudgets } from '../../../lib/holiday/savings';
import { rewardGroups, nextReward } from '../../../lib/shop/rewards';
import { logSlip } from '../../../lib/habits/landing';
import { habitStep, toStep } from '../../../lib/habits/step';
import { habitView } from '../../../lib/habits/view';
import { habitElapsed, cutHeadline } from '../../../lib/habits/progress';
import { activeHabits } from '../../../lib/habits/finished';
import { strikeState } from '../../../lib/habits/strikes';
import { isCut, current as cutCurrent, budgetOf } from '../../../lib/habits/cutdown';
import { accentFor } from '../../../lib/design/contrast';

const int = v => Math.round(Number(v) || 0).toLocaleString('en-GB');

/** A level against a mark. It fills, it never climbs, and it can run past. */
export function Level({ value, goal, over = false }) {
  const f = goal > 0 ? Math.min(1, (value / goal) * 0.8) : 0;
  return <span className={`cx-lv${over ? ' is-over' : ''}`} aria-hidden="true"><i style={{ width: `${f * 100}%` }} />{goal > 0 && <u />}</span>;
}

/* ── Food ──────────────────────────────────────────────────────────── */

/** The day's food as steps: a step a meal, each standing on what came before it, then what is left under the target. */
function DayFlight({ groups, eaten, goal }) {
  const max = Math.max(goal, eaten) || 1, known = groups.reduce((t, g) => t + g.kcal, 0);
  const list = (known > 0 ? groups : eaten > 0 ? [{ key: 'all', kcal: eaten }] : []).filter(g => g.kcal > 0);
  let sum = 0;
  return (
    <span className="cx-df" aria-hidden="true">
      {list.map(g => { sum += g.kcal; return <i key={g.key} style={{ height: `${((sum / max) * 88).toFixed(1)}%` }}><u style={{ height: `${((g.kcal / sum) * 100).toFixed(1)}%` }} /></i>; })}
      {eaten < goal && <i className="is-goal" style={{ height: '100%' }}><u style={{ height: `${(((goal - eaten) / max) * 88).toFixed(1)}%` }} /></i>}
    </span>
  );
}

/** "2 of 6 days on target": the week before today, counted only on days that were logged. */
export const nutritionMeta = S => { const t = getTodayStr(); return weekWords(weekOf(S.macroHistory, shiftDay(t, -1), t)).title || null; };

export function NutritionBody({ S, userId, navigate, onPrimeAct, isMobile }) {
  const today = getTodayStr(), now = new Date();
  const day = useDaySummary(userId), sum = day.summary || {};
  const eaten = Number(sum.calories) || 0;
  const meals = useTodayMeals(userId, today, eaten);
  const plan = planDayFor(today, S);
  const goalOf = name => Number(planGoalFor(plan, name) ?? (day.macros || []).find(m => m && m.name === name)?.daily_goal) || 0;
  const goal = goalOf('Calories'), left = goal - eaten;
  const meal = mealWord({ entries: meals, now, night: onNights(S, today, now) });
  const rows = [['Protein', sum.protein_g], ['Carbs', sum.carbs_g], ['Fat', sum.fat_g]].map(([name, v]) => ({ name, v: Number(v) || 0, goal: goalOf(name) }));
  return (
    <div className="cx-nu">
      <div className="cx-nu-lead">
        <button type="button" className="cx-nu-n" onClick={() => navigate?.('diet')} aria-label="Open Food">
          {goal > 0
            ? <><b>{int(Math.abs(left))}</b><span>kcal {left < 0 ? 'over' : 'left'}<small>{int(eaten)}{isMobile ? '' : ` of ${int(goal)}`} eaten</small></span></>
            : <><b>{day.loaded ? int(eaten) : '–'}</b><span>kcal eaten<small>{day.loaded ? 'No target set' : 'Today'}</small></span></>}
        </button>
        {(goal > 0 || eaten > 0) && <DayFlight groups={groupByTime(meals)} eaten={eaten} goal={goal} />}
        <button type="button" className="cx-btn cx-nu-add" onClick={e => onPrimeAct?.({ kind: 'logfood', rect: e.currentTarget.getBoundingClientRect() })}>
          <Icon name="plus" size={16} strokeWidth={2.2} />Log {meal || 'food'}
        </button>
      </div>
      {rows.some(r => r.goal > 0 || r.v > 0) && (
        <dl className="cx-nu-mac">
          {rows.map(r => (
            <div key={r.name}>
              <dt>{r.name}</dt>
              <dd className="cx-nu-v"><b>{int(r.v)}</b>{r.goal > 0 ? ` of ${int(r.goal)} g` : ' g'}</dd>
              <dd><Level value={r.v} goal={r.goal} /></dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/* ── The next trip ─────────────────────────────────────────────────── */

const noon = iso => new Date(`${iso}T12:00`);
const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const placeOf = t => String(t.dest || t.name || t.destination || 'your trip').split(',')[0].trim();
const nightsOf = t => (t.to && t.to > t.from ? Math.round((noon(t.to) - noon(t.from)) / 86400000) : 0);

/** "£900 budget", or as it was typed when it is not in pounds. */
const budgetOfTrip = t => { const [b] = tripBudgets([t]); return b ? `${b.pounds ? `£${int(b.amount)}` : b.text} budget` : ''; };

/** Trips still to come or under way, soonest first; ones with no date yet last. */
export function tripsAhead(S, today) {
  return (S.holidays || []).filter(h => h && h.status !== 'completed' && (!h.from || (h.to || h.from) >= today))
    .sort((a, b) => (!a.from ? 1 : !b.from ? -1 : a.from < b.from ? -1 : 1));
}

export function TripBody({ S, navigate }) {
  const today = getTodayStr();
  const [t, after] = tripsAhead(S, today);
  if (!t) return <p className="cx-hub-empty">No trips planned.</p>;
  const open = () => navigate?.('holiday');
  const go = t.from ? Math.round((noon(t.from) - noon(today)) / 86400000) : null, nights = t.from ? nightsOf(t) : 0;
  const days = !t.from ? [] : Array.from({ length: Math.min(7, nights + 1) }, (_, i) => {
    const d = noon(t.from); d.setDate(d.getDate() + i);
    const k = dayKey(d), fly = flightOn(t, k);
    const items = (t.items || []).filter(x => x && x.day === k).sort((a, b) => String(a.time || '99').localeCompare(String(b.time || '99')));
    return { k, label: d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' }), items: (i ? [...items, fly] : [fly, ...items]).filter(Boolean) };
  });
  const img = /^(https?:|data:image\/)/i.test(t.imageUrl || '') ? t.imageUrl : null;
  const facts = [t.from && noon(t.from).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }), nights > 0 && `${nights} ${nights === 1 ? 'night' : 'nights'}`, budgetOfTrip(t)].filter(Boolean).join(', ');
  return (
    <button type="button" className="cx-tp" onClick={open}>
      <span className={`cx-tp-h${img ? ' has-img' : ''}`} style={img ? { backgroundImage: `linear-gradient(0deg, rgba(6,14,10,.88), rgba(6,14,10,.62) 46%, rgba(6,14,10,.06)), url("${img.replace(/"/g, '%22')}")` } : undefined}>
        {go > 0 && <b>{go}</b>}
        <span>{go == null ? placeOf(t) : go > 0 ? `${go === 1 ? 'day' : 'days'} to ${placeOf(t)}` : `${placeOf(t)}, ${go === 0 ? 'today' : 'under way'}`}<small>{facts || 'No dates yet'}</small></span>
      </span>
      {days.length > 0 && (
        <span className="cx-tp-days">
          {days.map(d => (
            <span key={d.k} className={d.items.length ? 'is-on' : ''}><small>{d.label}</small>
              {d.items.length ? d.items.map((x, i) => <span key={x.id || i}>{x.time && <em>{x.time} </em>}{x.title || x.name}</span>) : <span className="is-free">Nothing planned</span>}
            </span>
          ))}
        </span>
      )}
      {after && <span className="cx-tp-after">Then {placeOf(after)}{after.from ? `, ${noon(after.from).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}` : ''}</span>}
    </button>
  );
}

/* ── Vitals ────────────────────────────────────────────────────────── */

/** Fourteen days as squares: on a band where there is a usual range, else between their own lowest and highest. */
function Lane({ pts, range }) {
  if (pts.length < 2) return <span className="cx-vb-lane" aria-hidden="true" />;
  const vals = pts.map(p => p.v), lo = range ? range.lo : Math.min(...vals), hi = range ? range.hi : Math.max(...vals);
  const at = v => 100 - Math.max(6, Math.min(94, range ? 26 + ((v - lo) / Math.max(1e-6, hi - lo)) * 48 : 14 + ((v - lo) / (hi - lo || 1)) * 72));
  return (
    <span className="cx-vb-lane" aria-hidden="true">
      {range && <u />}
      {pts.map((p, i) => <i key={p.d} className={i === pts.length - 1 ? 'is-now' : ''} style={{ left: `${2 + (i / (pts.length - 1)) * 95}%`, top: `${at(p.v)}%` }} />)}
    </span>
  );
}

/** The card is narrow and its own label is read out in full: "Recovery", with the maker's name for a screen reader. */
const shortLabel = (m, S) => (m.key === 'recovery' ? recoveryShort(recoveryProvider(S)) : metricLabel(m, S));
const STAND = { usual: 'usual', high: 'above usual', low: 'below usual' };

export function VitalsLines({ S, picks, navigate }) {
  const log = S.vitalsLog || {}, today = getTodayStr();
  const dates = Object.keys(log).filter(d => d <= today).sort().slice(-14);
  return (
    <ul className="cx-vb">
      {resolvePicks(S, picks).map(m => {
        const pts = dates.map(d => ({ d, v: log[d] && log[d][m.key] != null ? Number(log[d][m.key]) : NaN })).filter(p => Number.isFinite(p.v));
        const last = pts[pts.length - 1], range = usualRange(log, m.key, today), st = standingOf(last && last.v, range);
        return (
          <li key={m.key}>
            <button type="button" onClick={() => navigate?.('track', 'vitals')} aria-label={`${metricLabel(m, S)}, ${last ? `${fmtMetric(last.v, m)} ${m.unit}${st ? `, ${STAND[st]}` : ''}` : 'nothing yet'}. Open Vitals`}>
              <span className="cx-vb-t"><small>{shortLabel(m, S)}</small><b>{last ? fmtMetric(last.v, m) : '–'}<em>{m.unit}</em></b></span>
              <Lane pts={pts} range={range} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/* ── Goals ─────────────────────────────────────────────────────────── */

/** The paths nearest their end, or the goals pinned to this widget. */
export function GoalClimbs({ S, picks, navigate, isMobile, hasPro }) {
  const v = goalsView(S.achievements || [], S.connections || []);
  const open = () => navigate?.('achievements');
  const pinned = picks && picks.length ? pinnableGoals(S, hasPro).filter(i => picks.includes(i.id)) : [];
  let rows;
  if (pinned.length) {
    rows = pinned.map(g => {
      const a = g.id.startsWith('ach:') ? v.at(g.id.slice(4)) : null;
      return { key: g.id, name: a || g.id.startsWith('ach:') ? (S.achievements || []).find(x => `ach:${x.id}` === g.id)?.name || g.name : g.name,
        note: a ? `Step ${a.step} of ${a.of}` : g.meta, states: a ? a.path.states : null, pct: g.pct, count: a ? null : `${g.pct}%` };
    });
  } else {
    rows = v.paths.filter(p => p.pct < 1).sort((a, b) => b.pct - a.pct).slice(0, isMobile ? 3 : 4)
      .map(p => ({ key: p.key, name: p.name, note: p.next ? `Next: ${p.next.name}` : 'Waiting on a step', states: p.states, count: <><b>{p.done}</b> of {p.total}</> }));
    // No linked paths yet: the goals you can finish now, each on its own.
    if (!rows.length) rows = v.next.slice(0, 4).map(e => ({ key: e.goal.id, name: e.goal.name, note: e.goal.coins > 0 ? `Pays ${e.goal.coins} coins` : 'You can do this now', states: null, count: null }));
  }
  if (!rows.length) {
    return (
      <div className="cx-hub-empty-cta">
        <p className="cx-hub-empty">{v.total ? `All ${v.total} goals done.` : 'No goals yet.'}</p>
        <button type="button" className="cx-btn" onClick={open}>{v.total ? 'Open Goals' : 'Add one in Goals'}</button>
      </div>
    );
  }
  return (
    <>
      <ul className="cx-hub-list cx-gc">
        {rows.map(r => (
          <li key={r.key}><button type="button" onClick={open}>
            <span className="cx-gc-t"><b>{r.name}</b><small>{r.note}</small></span>
            {r.states ? <PathFlight states={r.states} /> : r.pct != null ? <MiniFlight states={Array.from({ length: 6 }, (_, i) => (i < Math.round((r.pct / 100) * 6) ? 'on' : 'ahead'))} capped /> : <span />}
            <span className="cx-gc-n">{r.count}</span>
          </button></li>
        ))}
      </ul>
      <button type="button" className="cx-hub-more" onClick={open}>{v.total === 1 ? 'Open Goals' : `All ${v.total} goals`} <Icon name="chevron-right" size={14} /></button>
    </>
  );
}

/* ── Coins ─────────────────────────────────────────────────────────── */

export function CoinsBody({ S, navigate }) {
  const coins = S.coins || 0, from = Date.now() - 7 * 86400000;
  const week = (Array.isArray(S.coinHistory) ? S.coinHistory : []).reduce((a, h) => a + (h && (h.ts || 0) >= from && h.amount > 0 && h.type !== 'spend' ? h.amount : 0), 0);
  const next = nextReward(S.shopItems, coins), ready = rewardGroups(S.shopItems, coins).now.filter(x => x.cost > 0).length;
  return (
    <div className="cx-cb">
      <p className="cx-cb-n"><Icon name="coin" size={20} strokeWidth={1.75} /><b>{int(coins)}</b></p>
      <p className="cx-cb-s">{week > 0 ? <><span className="cx-good">+{int(week)}</span> in the last 7 days</> : 'None earned in the last 7 days'}</p>
      {next && next.cost > coins && (
        <button type="button" className="cx-cb-next" onClick={() => navigate?.('shop')}>
          <Strip p={next.share} />
          <span><b>{next.item.name}</b><small>{int(next.cost - coins)} to go</small></span>
        </button>
      )}
      {ready > 0 && <button type="button" className="cx-hub-more" onClick={() => navigate?.('shop')}>{ready} you can get now <Icon name="chevron-right" size={14} /></button>}
    </div>
  );
}

/* ── Habits ────────────────────────────────────────────────────────── */

/** The panel the runners stand on: a canvas needs the colour itself. */
const laneBg = () => (typeof document !== 'undefined' && document.documentElement.style.getPropertyValue('--cx-s1').trim()) || '#153926';

/** The run so far, as the big figure and its word. */
function runWords(h, elapsed, now) {
  if (isCut(h)) { const [n, ...rest] = cutHeadline(h, now, false).split(' '); return [n, rest[0]]; }
  const d = Math.floor(elapsed / 86400000), hrs = Math.floor(elapsed / 3600000);
  return d > 0 ? [d, d === 1 ? 'day' : 'days'] : hrs > 0 ? [hrs, hrs === 1 ? 'hour' : 'hours'] : [Math.max(0, Math.floor(elapsed / 60000)), 'min'];
}

/** Habits, nearest its next step first, as the Habits page leads. One tap logs a slip; the notice offers Undo. */
export function HabitsBody({ S, update, navigate, size, onShowCoinToast, isMobile }) {
  const [, setBeat] = useState(0);
  useEffect(() => { const id = setInterval(() => setBeat(t => t + 1), 30000); return () => clearInterval(id); }, []);
  const now = Date.now();
  const toGo = h => { const e = habitElapsed(h, now), t = habitStep(h, e).target; return t ? t.duration - e : Infinity; };
  const all = activeHabits(S).filter(h => h.startTime).sort((a, b) => toGo(a) - toGo(b));
  const habits = all.slice(0, size === 'large' ? 8 : isMobile ? 3 : 5);
  if (!habits.length) return <p className="cx-hub-empty">No habits running.</p>;
  return (
    <>
      <ul className="cx-hub-list">
        {habits.map(h => {
          const elapsed = habitElapsed(h, now), cut = isCut(h), { target, frac } = habitStep(h, elapsed);
          const warn = cut ? cutCurrent(h, now).state === 'over' : strikeState(h, now).state === 'struck';
          const [n, word] = runWords(h, elapsed, now), pct = `${(frac * 100).toFixed(1)}%`;
          return (
            <li key={h.id} className="cx-hub-habit">
              <button type="button" className="cx-hub-habit-main" onClick={() => navigate?.('habits')}>
                <span className="cx-hh-t"><span className="cx-hub-ell">{h.name}</span>{target && <small>Next step {toStep(target.duration - elapsed, cut ? budgetOf(h).per : null)}</small>}</span>
                <span className="cx-hh-run" aria-hidden="true"><i style={{ width: pct }} /><span style={{ left: pct }}><MiniRunner days={habitView(h, now).runnerDays} height={isMobile ? 34 : 40} colour={accentFor(h.color, laneBg(), 4.6)} className="cx-hh-man" /></span></span>
                <span className={`cx-num cx-hub-habit-t${warn ? ' is-warn' : ''}`}><b>{n}</b> {word}</span>
              </button>
              <button type="button" className="cx-hub-mini" onClick={() => logSlip({ habit: h, update, notify: onShowCoinToast })}
                      aria-label={cut ? `Log today for ${h.name}` : `I slipped: ${h.name}`} title={cut ? 'Log today against the budget' : 'I slipped, just now'}>
                <Icon name={cut ? 'plus' : 'rotate-ccw'} size={14} strokeWidth={1.75} />
              </button>
            </li>
          );
        })}
      </ul>
      {all.length > habits.length && <button type="button" className="cx-hub-more" onClick={() => navigate?.('habits')}>All {all.length} habits <Icon name="chevron-right" size={14} /></button>}
    </>
  );
}
