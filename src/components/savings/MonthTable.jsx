/** The forecast a month at a time: what each account holds at the end of it, and what a pot then takes out. */
import { money, ymLabel } from '../../lib/savings/derive';

export default function MonthTable({ f, accounts, horizon }) {
  return (
    <div className="sb-months" tabIndex={0} role="region" aria-label="Month by month">
      <table>
        <thead><tr><th scope="col">End of</th>{accounts.map(a => <th key={a.id} scope="col">{a.name || 'Account'}</th>)}<th scope="col">Total</th><th scope="col">Then spent</th></tr></thead>
        <tbody>
          {f.months.slice(0, horizon + 1).map(m => (
            <tr key={m.key} className={m.payouts.length ? 'is-out' : ''}>
              <th scope="row">{ymLabel(m.key)}</th>
              {accounts.map(a => (
                <td key={a.id}>{money(m.end[a.id])}{Math.abs(m.after[a.id] - m.end[a.id]) > 0.5 && <small>leaves {money(m.after[a.id])}</small>}</td>
              ))}
              <td>{money(m.total)}</td>
              <td>{m.payouts.map(p => `${p.name} ${money(p.amount)}`).join(', ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
