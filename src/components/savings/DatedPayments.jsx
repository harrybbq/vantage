/**
 * Dated amounts into an account: a bonus, a gift, a refund. Each one can
 * be a different figure, so every coming date has its own box; one left
 * alone uses the usual amount. (lib/savings/schedule.js has the shape.)
 */
import { useState } from 'react';
import Icon from '../Icon';
import { AccountSelect, uid } from './fields';
import { nthDate } from '../../lib/savings/schedule';
import { isIso, isoDay } from '../../lib/savings/dates';

const EVERY = [[0, 'Once'], [1, 'Every month'], [3, 'Every 3 months'], [6, 'Every 6 months'], [12, 'Every year']];
const SHOW = 4;
const when = iso => new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function Coming({ p, patch }) {
  const [more, setMore] = useState(1);
  if (!isIso(p.on)) return <span className="sb-pay-hint">Pick a date and it joins the forecast.</span>;
  const every = Number(p.every) || 0, today = isoDay(Date.now());
  const list = [];
  for (let i = 0; i < 600 && list.length < SHOW * more; i++) {
    const date = nthDate(p, i);
    if (isIso(p.until) && date > p.until) break;
    if (date >= today || !every) list.push({ i, date });
    if (!every) break;
  }
  if (!every) return null;
  return (
    <div className="sb-pay-dates">
      {list.map(({ i, date }) => (
        <label key={i} className="sb-pay-date">
          <span>{when(date)}</span>
          <span className="sb-row-amt"><i>£</i>
            <input type="number" inputMode="decimal" min="0" placeholder={String(p.amount || 0)} aria-label={`Amount on ${when(date)}`}
                   value={(p.amounts && p.amounts[i]) ?? ''} onChange={e => patch({ amounts: { ...(p.amounts || {}), [i]: e.target.value } })} /></span>
        </label>
      ))}
      {list.length === SHOW * more && <button type="button" className="sb-row-more" onClick={() => setMore(m => m + 1)}>later ones</button>}
      {!list.length && <span className="sb-pay-hint">No more to come.</span>}
    </div>
  );
}

export default function DatedPayments({ payments, accounts, onChange }) {
  const patch = (id, p) => onChange(list => list.map(x => (x.id === id ? { ...x, ...p } : x)));
  return (
    <section className="sb-pay" aria-labelledby="sb-pay-h">
      <h4 id="sb-pay-h" className="sb-eyebrow">Bonuses and one-offs</h4>
      {payments.map(p => (
        <div key={p.id} className="sb-row is-routed">
          <div className="sb-row-main">
            <input className="sb-row-label" placeholder="e.g. Work bonus" aria-label="What it is" value={p.label || ''} onChange={e => patch(p.id, { label: e.target.value })} />
            <span className="sb-row-amt"><i>£</i><input type="number" inputMode="decimal" min="0" placeholder="0" aria-label="Usual amount"
              value={p.amount ?? ''} onChange={e => patch(p.id, { amount: e.target.value })} /></span>
            <button type="button" className="sb-row-del" aria-label={`Remove ${p.label || 'this payment'}`} onClick={() => onChange(list => list.filter(x => x.id !== p.id))}><Icon name="x" size={13} /></button>
          </div>
          <div className="sb-row-sub is-flush">
            <span className="sb-row-into"><span className="sb-row-arrow">↳ into</span>
              <AccountSelect accounts={accounts} value={p.accountId} none="pick an account" label="Into account" onChange={accountId => patch(p.id, { accountId })} /></span>
            <span className="sb-row-when">
              <label>on<input type="date" className="sb-field" value={p.on || ''} onChange={e => patch(p.id, { on: e.target.value || null })} /></label>
              <select className="sb-field" aria-label="How often" value={Number(p.every) || 0} onChange={e => patch(p.id, { every: Number(e.target.value) })}>
                {EVERY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              {Number(p.every) > 0 && <label>until<input type="date" className="sb-field" value={p.until || ''} onChange={e => patch(p.id, { until: e.target.value || null })} /></label>}
            </span>
          </div>
          <Coming p={p} patch={x => patch(p.id, x)} />
        </div>
      ))}
      <button type="button" className="sb-add is-gold" onClick={() => onChange(list => [...list, { id: uid('b'), label: '', accountId: null, on: null, every: 0, until: null, amount: '', amounts: {} }])}>+ Bonus or one-off</button>
    </section>
  );
}
