/**
 * The accounts that pay for one pot, in the order they are drawn on, and
 * whether it is a first home: the only thing a Lifetime ISA may pay for.
 * The pot holds what these accounts hold (lib/savings/pots.js).
 */
import Icon from '../Icon';
import { payListOf } from '../../lib/savings/pots';
import { isLisa } from '../../lib/savings/accounts';
import { balanceNow } from '../../lib/savings/interest';
import { money } from '../../lib/savings/derive';

export const setPot = (update, id, patch) => update(prev => ({ ...prev, savings: (prev.savings || []).map(g => (g && g.id === id ? { ...g, ...patch } : g)) }));

export default function PaidFrom({ goal, accounts, update }) {
  if (!accounts.length) return null;
  const list = payListOf(goal, accounts), ids = list.map(a => a.id);
  const save = next => setPot(update, goal.id, { payFrom: next });
  const swap = (i, j) => { const n = ids.slice(); [n[i], n[j]] = [n[j], n[i]]; save(n); };
  const spare = accounts.filter(a => !ids.includes(a.id));
  return (
    <div className="sb-from">
      <div className="sb-detail-eyebrow">Paid from{list.length > 1 ? ', top one first' : ''}</div>
      {list.map((a, i) => {
        const no = isLisa(a) && !goal.firstHome;
        return (
          <div key={a.id} className={`sb-from-row${no ? ' is-no' : ''}`}>
            <span className="sb-from-name">{a.name || 'Account'}</span>
            <b>{money(balanceNow(a))}</b>
            {list.length > 1 && (
              <span className="sb-acc-order">
                <button type="button" onClick={() => swap(i, i - 1)} disabled={i === 0} aria-label={`${a.name || 'Account'} earlier`}><Icon name="chevron-up" size={12} /></button>
                <button type="button" onClick={() => swap(i, i + 1)} disabled={i === list.length - 1} aria-label={`${a.name || 'Account'} later`}><Icon name="chevron-down" size={12} /></button>
              </span>
            )}
            <button type="button" className="sb-acc-del" onClick={() => save(ids.filter(x => x !== a.id))} aria-label={`${a.name || 'Account'} no longer pays for ${goal.name}`}><Icon name="x" size={13} /></button>
            {no && <span className="sb-from-why">Not used: a Lifetime ISA only pays for a first home. Anything else costs 25% of what comes out.</span>}
          </div>
        );
      })}
      {!list.length && <p className="sb-from-none">No account yet, so this pot counts what you add by hand.</p>}
      <div className="sb-from-foot">
        {spare.length > 0 && (
          <select className="sb-field" value="" aria-label={`Add an account that pays for ${goal.name}`} onChange={e => e.target.value && save([...ids, e.target.value])}>
            <option value="">+ account</option>
            {spare.map(a => <option key={a.id} value={a.id}>{a.name || 'Account'}</option>)}
          </select>
        )}
        {(goal.firstHome || accounts.some(isLisa)) && (
          <label className="sb-tick"><input type="checkbox" checked={!!goal.firstHome} onChange={e => setPot(update, goal.id, { firstHome: e.target.checked })} /> This is my first home</label>
        )}
      </div>
    </div>
  );
}
