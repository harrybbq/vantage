/**
 * What they were in the middle of: the ones they have, and an empty place
 * for the next. A habit has its runner, a tracker its week, a trip its
 * name. Goals are too many to list, so the last few stand for them.
 */
import MiniRunner from '../../../components/widgets/prime/MiniRunner';
import { activeHabits } from '../../../lib/habits/finished';
import { habitView } from '../../../lib/habits/view';
import { towards } from '../../../lib/habits/road';
import { countWeekLogs, getTodayStr } from '../../../utils/helpers';
import { accentFor } from '../../../lib/design/contrast';
import { aNth } from './proCopy';

const token = (name, or) => document.documentElement.style.getPropertyValue(name).trim() || or;
const SHOWN = 5;

function rowsFor(S, key) {
  if (key === 'habits') {
    const now = Date.now();
    return activeHabits(S).filter(h => h.startTime).map(h => { const v = habitView(h, now); return { id: h.id, name: h.name, p: towards(h, v.elapsed).pct / 100, days: v.runnerDays, colour: h.color }; });
  }
  if (key === 'trackers') {
    const today = getTodayStr();
    return (S.trackers || []).filter(t => t && t.id).map(t => { const want = Number(t.weeklyTarget) || 0; return { id: t.id, name: t.name, p: want ? Math.min(1, countWeekLogs(S.logs || {}, t.id, today, t) / want) : null }; });
  }
  if (key === 'holidays') return (S.holidays || []).filter(Boolean).map(h => ({ id: h.id, name: h.dest || 'Your trip', p: null }));
  if (key === 'achievements') return (S.achievements || []).filter(g => g && !g.completed).map(g => ({ id: g.id, name: g.name, p: null }));
  return [];
}

export default function RoomForOne({ S, capKey }) {
  const all = rowsFor(S, capKey), rows = all.slice(-SHOWN);
  if (!rows.length) return null;
  const total = capKey === 'achievements' ? (S.achievements || []).length : all.length, run = capKey === 'habits';
  const bars = run || rows.some(r => r.p != null);
  const ground = token('--cx-s1', '#153926'), lane = r => (!bars || r.p == null ? null : (
    <span className="cx-pw-lane">
      <i style={{ width: `${Math.round((r.p || 0) * 100)}%` }} />
      {run && <span style={{ left: `${Math.max(4, (r.p || 0) * 100)}%` }}><MiniRunner days={r.days} height={34} colour={r.colour ? accentFor(r.colour, ground, 4.6) : token('--cx-text', '#F6EFE2')} /></span>}
    </span>
  ));
  return (
    <section className="cx-pw-lanes" aria-label="What you have now, and room for one more">
      <ul>
        {rows.map(r => <li key={r.id}><b>{r.name}</b>{lane(r)}</li>)}
        <li className="is-new"><b>{`Your ${aNth(total + 1).replace(/^an? /, '')}`.replace('another', 'next')}</b>{lane({ p: 0, days: 1 })}</li>
      </ul>
    </section>
  );
}
