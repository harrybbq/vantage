/**
 * One row's money, shared between accounts, each with an optional limit
 * for the tax year and somewhere for the rest to go. (lib/savings/rows.js
 * has the shape; forecast.js does the arithmetic.)
 */
import Icon from '../Icon';
import { AccountSelect, uid } from './fields';
import { isLisa, LISA_LIMIT } from '../../lib/savings/accounts';
import { money } from '../../lib/savings/derive';

export const splitTotal = lines => Math.round((lines || []).reduce((s, l) => s + (parseFloat(l.amount) || 0), 0) * 100) / 100;

export default function SplitLines({ lines, accounts, onChange }) {
  const patch = (id, p) => onChange(lines.map(l => (l.id === id ? { ...l, ...p } : l)));
  return (
    <div className="sb-split">
      {lines.map(l => {
        const acc = accounts.find(a => a.id === l.accountId);
        const lisa = isLisa(acc);
        const capped = lisa || (l.cap != null && l.cap !== '');
        return (
          <div key={l.id} className="sb-split-line">
            <span className="sb-row-amt"><i>£</i>
              <input type="number" inputMode="decimal" min="0" placeholder="0" aria-label="Amount into this account"
                     value={l.amount ?? ''} onChange={e => patch(l.id, { amount: e.target.value })} /></span>
            <span className="sb-row-arrow">to</span>
            <AccountSelect accounts={accounts} value={l.accountId} label="Into account" none="pick an account"
                           onChange={accountId => patch(l.id, { accountId, ...(l.overflowId === accountId ? { overflowId: null } : null) })} />
            <button type="button" className="sb-row-del" aria-label="Remove this account from the split"
                    onClick={() => onChange(lines.filter(x => x.id !== l.id))}><Icon name="x" size={13} /></button>
            <span className="sb-split-cap">
              <label>up to <span className="sb-row-amt"><i>£</i>
                <input type="number" inputMode="decimal" min="0" placeholder={lisa ? String(LISA_LIMIT) : 'no limit'} aria-label="Most to pay in each tax year"
                       value={l.cap ?? ''} onChange={e => patch(l.id, { cap: e.target.value })} /></span> a tax year</label>
              {capped && (
                <label>then to <AccountSelect accounts={accounts} value={l.overflowId} skip={l.accountId} label="Where the rest goes" none="nowhere"
                                              onChange={overflowId => patch(l.id, { overflowId })} /></label>
              )}
            </span>
          </div>
        );
      })}
      <button type="button" className="sb-row-more" onClick={() => onChange([...lines, { id: uid('l'), accountId: null, amount: '' }])}>+ account</button>
      <span className="sb-split-sum">{money(splitTotal(lines), { pence: true })} in all</span>
    </div>
  );
}
