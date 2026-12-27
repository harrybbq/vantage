/**
 * A Lifetime ISA's own lines: how much of the year's £4,000 is used, what
 * the plan still puts in, and the government's 25%, which is not interest.
 */
import { CommitInput } from './fields';
import { LISA_LIMIT, LISA_BONUS } from '../../lib/savings/accounts';
import { money } from '../../lib/savings/derive';
import { taxYearOf, taxYearLabel, isoDay } from '../../lib/savings/dates';

export default function LisaPanel({ account: a, f, onPaidIn }) {
  const year = taxYearOf(isoDay(Date.now())), next = String(Number(year) + 1);
  const used = Number((a.paidIn || {})[year]) || 0;
  const planned = y => f.log.filter(e => e.accountId === a.id && e.source !== 'gov' && taxYearOf(e.date) === y).reduce((s, e) => s + e.amount, 0);
  const more = planned(year), then = planned(next);
  const lost = f.unplaced.filter(u => u.accountId === a.id && (u.year === year || u.year === next));
  const pc = v => `${Math.min(100, (v / LISA_LIMIT) * 100)}%`;
  return (
    <div className="sb-lisa">
      <div className="sb-lisa-head">
        <span className="sb-eyebrow">Allowance {taxYearLabel(year)}</span>
        <span><b>{money(used)}</b> of {money(LISA_LIMIT)} used</span>
      </div>
      <div className="sb-lisa-bar" aria-hidden="true"><i style={{ width: pc(used) }} /><i className="is-plan" style={{ width: pc(Math.min(more, LISA_LIMIT - used)) }} /></div>
      <label className="sb-lisa-in">Paid in since 6 April {year}
        <span className="sb-acc-field"><i>£</i><CommitInput min="0" placeholder="0" aria-label={`Paid into ${a.name || 'this account'} this tax year`}
          value={(a.paidIn || {})[year] ?? ''} onCommit={v => onPaidIn(year, v)} /></span></label>
      <ul className="sb-lisa-list">
        {more > 0 && <li>{money(more)} more planned by 5 April {next}, and {money(more * LISA_BONUS)} from the government</li>}
        {then > 0 && <li>{taxYearLabel(next)}: {money(then)} planned, and {money(then * LISA_BONUS)} from the government</li>}
        <li className="is-quiet">The 25% arrives the month after each payment. It is counted apart from interest.</li>
      </ul>
      {lost.map(u => (
        <p key={u.year} className="sb-warn">{money(u.amount)} of what you planned for {taxYearLabel(u.year)} is over the {money(LISA_LIMIT)} allowance and has nowhere to go. Pick where the rest goes on that payment.</p>
      ))}
    </div>
  );
}
