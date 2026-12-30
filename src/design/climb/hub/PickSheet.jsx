/**
 * Choose what a Vitals or Goals widget shows. The console keeps this on the
 * widget itself; here it is the ··· menu's "Edit blocks", as for a section
 * card. It writes the same field, the item's `picks`: [] is the widget's
 * own choice, and nothing else about the item changes.
 */
import Icon from '../../../components/Icon';
import { Sheet } from '../../console/ui';
import { metricAvailability, metricLabel, resolvePicks } from '../../../lib/vitals/metrics';
import { pinnableGoals } from '../../../components/widgets/GoalsWidget';

export const hasPicks = item => !!item && (item.type === 'vitals' || item.type === 'goals');

export default function PickSheet({ item, S, hasPro, onSet, onClose }) {
  const vitals = item.type === 'vitals';
  const rows = vitals
    ? metricAvailability(S).map(m => ({ id: m.key, name: metricLabel(m, S), note: m.available ? '' : m.reason, off: !m.available }))
    : pinnableGoals(S, hasPro).map(g => ({ id: g.id, name: g.id.startsWith('ach:') ? (S.achievements || []).find(a => `ach:${a.id}` === g.id)?.name || g.name : g.name, note: g.meta }));
  const own = !(item.picks && item.picks.length);
  const picked = vitals ? resolvePicks(S, item.picks).map(m => m.key) : own ? [] : item.picks;
  const toggle = id => {
    const next = picked.includes(id) ? picked.filter(x => x !== id) : [...picked, id];
    if (vitals && !next.length) return;   // a widget showing nothing is not a state worth having
    onSet(next);
  };
  return (
    <Sheet title={vitals ? 'Vitals to show' : 'Goals to show'} onClose={onClose} testId="cx-hub-picks" className="cx-hub-pickssheet" footer={<button type="button" className="cx-btn cx-btn--primary cx-btn--block" onClick={onClose}>Done</button>}>
      <ul className="cx-pick-list">
        <li><button type="button" role="checkbox" aria-checked={own} className={own ? 'is-on' : ''} onClick={() => onSet([])}><i aria-hidden="true">{own && <Icon name="check" size={14} strokeWidth={3} />}</i><span><b>{vitals ? 'The first three you have' : 'The paths nearest their end'}</b><small>Chosen for you</small></span></button></li>
        {rows.map(r => {
          const on = !own && picked.includes(r.id);
          return <li key={r.id}><button type="button" role="checkbox" aria-checked={on} disabled={r.off} className={on ? 'is-on' : ''} onClick={() => toggle(r.id)}><i aria-hidden="true">{on && <Icon name="check" size={14} strokeWidth={3} />}</i><span><b>{r.name}</b>{r.note && <small>{r.note}</small>}</span></button></li>;
        })}
      </ul>
    </Sheet>
  );
}
