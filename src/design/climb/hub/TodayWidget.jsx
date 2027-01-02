/**
 * Today: what is left to tick, then what is done.
 *
 * Today leads each row and the week is the quiet note. A tracker you count
 * shows today's amount over ONE bar, and a bar only ever means today. One
 * with nothing to count shows its week there instead, as separate blocks.
 * The tracker the week's card already asks for (`nextId`) is not asked for
 * twice, so this list is what comes after it. A tracker that is not for
 * today (lib/trackers/days.js) is not asked for at all; ticked anyway, it is
 * with what is done.
 *
 * Every change goes through useTick, the console's own state change.
 */
import { useState } from 'react';
import Icon from '../../../components/Icon';
import { Checkbox } from '../../console/ui';
import { getTodayStr, countWeekLogs } from '../../../utils/helpers';
import { trackerDone, dailyGoalOf, fmtTrackerValue } from '../../../lib/trackers/done';
import { trackersOn } from '../../../lib/trackers/days';
import { soonFor } from '../../../lib/hub/soon';
import { Strip, Pips } from '../Stair';
import { useTick, stepFor } from './useTick';

export default function TodayWidget({ S, update, navigate, size, isMobile, onShowCoinToast, nextId = null, eventShown = false }) {
  const { set, tick } = useTick({ update, onShowCoinToast });
  const [showDone, setShowDone] = useState(false);
  const today = getTodayStr();
  const logs = S.logs || {}, todayLogs = logs[today] || {};
  const on = trackersOn(S, today), trackers = on.all;
  if (!trackers.length) {
    return (
      <div className="cx-hub-empty-cta">
        <p className="cx-hub-empty">No trackers yet.</p>
        <button type="button" className="cx-btn" onClick={() => navigate?.('track')}>Set one up in Track</button>
      </div>
    );
  }
  const soon = soonFor(S, today, new Date());
  const row = t => {
    const v = todayLogs[t.id], n = Number(v) || 0;
    const isBool = t.type === 'boolean', ok = trackerDone(t, v);
    const goal = isBool ? null : dailyGoalOf(t);
    const want = Number(t.weeklyTarget) > 0 ? Number(t.weeklyTarget) : null;
    const wk = want ? countWeekLogs(logs, t.id, today, t) : null;
    const met = want != null && wk >= want;
    const unit = t.unit && t.unit !== 'steps' ? ` ${t.unit}` : '';
    const counted = !isBool && (goal || n > 0), byWeek = !counted && wk != null && !ok;
    const now = !ok && soon && soon.id === t.id ? soon : null;
    const big = n >= 10000 && isMobile ? fmtTrackerValue(n, true) : n.toLocaleString('en-GB', { maximumFractionDigits: 2 });
    return (
      <li key={t.id} className={`cx-td${ok ? ' is-done' : ''}${met ? ' is-met' : ''}${counted || byWeek ? ' is-counted' : ''}${now ? ' is-soon' : ''}`}>
        <span className="cx-td-t">
          <button type="button" className="cx-td-nm" onClick={() => navigate?.('track')} title={t.name}>{t.name}</button>
          {/* The tile above already says what and when, so the row only says that this is it. */}
          {now && <small className="cx-td-wk">{eventShown ? 'Next on your calendar' : `${now.title} at ${now.time}`}</small>}
          {wk != null && !byWeek && !now && <small className="cx-td-wk">{met ? 'Week met' : `${wk} of ${want} this week`}</small>}
        </span>
        {counted && !ok && (
          <span className="cx-td-day">
            <span><b>{big}</b>{goal ? ` of ${goal.toLocaleString('en-GB')}` : ''}{unit}{goal ? '' : ' today'}</span>
            {goal ? <Strip p={n / goal} /> : null}
          </span>
        )}
        {byWeek && (
          <span className="cx-td-day is-wk">
            <span><b>{wk}</b> of {want} this week</span>
            <Pips n={want} done={wk} />
          </span>
        )}
        {isBool ? (
          <Checkbox checked={!!v} label={`${t.name}, done today`} onChange={next => set(t.id, !!next)} />
        ) : (
          <button type="button" className={`cx-hub-step${ok ? ' is-met' : ''}`} aria-label={`Add ${stepFor(t).toLocaleString('en-GB')}${unit} to ${t.name}`} onClick={() => tick(t, n)}>
            <Icon name={ok ? 'check' : 'plus'} size={14} strokeWidth={ok ? 2.6 : 2} />
          </button>
        )}
      </li>
    );
  };

  const ticked = on.done;
  const open = on.open.filter(t => t.id !== nextId)
    .sort((a, b) => (soon ? (b.id === soon.id) - (a.id === soon.id) : 0));
  const cap = size === 'large' ? (isMobile ? 6 : 12) : 5;
  const lead = open.slice(0, cap), hidden = open.length - lead.length;
  const under = isMobile ? (showDone ? ticked : []) : ticked.slice(0, Math.max(0, cap - lead.length));
  const rest = trackers.length - lead.length - under.length - (nextId && on.open.some(t => t.id === nextId) ? 1 : 0);
  return (
    <div className="cx-hub-today">
      {!on.total && <p className="cx-hub-empty">Nothing to tick today.</p>}
      {lead.length > 0 && <ul className="cx-td-list">{lead.map(row)}</ul>}
      {!isMobile && under.length > 0 && <p className="cx-td-h">{ticked.length} done today</p>}
      {under.length > 0 && <ul className="cx-td-list is-under">{under.map(row)}</ul>}
      {isMobile && (
        <p className="cx-td-foot">
          {ticked.length > 0 && (
            <button type="button" onClick={() => setShowDone(x => !x)} aria-expanded={showDone}>
              <i aria-hidden="true"><Icon name="check" size={12} strokeWidth={3} /></i>{ticked.length} done today<Icon name={showDone ? 'chevron-up' : 'chevron-down'} size={14} />
            </button>
          )}
          <button type="button" onClick={() => navigate?.('track')}>{hidden > 0 ? `${hidden} more to tick` : trackers.length > 1 ? `All ${trackers.length}` : 'Open Track'}<Icon name="chevron-right" size={14} /></button>
        </p>
      )}
      {!isMobile && rest > 0 && (
        <button type="button" className="cx-hub-more" onClick={() => navigate?.('track')}>
          {hidden > 0 ? `${hidden} more to tick` : `All ${trackers.length} trackers`} <Icon name="chevron-right" size={14} />
        </button>
      )}
    </div>
  );
}

/** What is under the lead: 6 to tick is one there and 5 more here. */
export function todayMeta(S, nextId = null) {
  const { open: left, total } = trackersOn(S, getTodayStr()), open = left.length;
  if (!total) return '';
  const here = open - (nextId ? 1 : 0);
  return here > 0 ? `${here}${here < open ? ' more' : ''} to tick` : open ? 'Nothing else to tick' : 'All done';
}
