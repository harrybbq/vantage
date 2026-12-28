/**
 * The accounts behind the savings line, and behind the pots: a pot with
 * accounts holds what they hold (lib/savings/pots.js).
 *
 * Each one is a balance and a rate; the inflow is not typed here but
 * read from the cash-flow rows routed into it, so an account and the
 * money going into it can never drift apart. Which pots it pays for is
 * kept on the pot, in its own order; the chips here edit the same list.
 *
 * Balances are entered by hand. Vantage has no bank connection and
 * gathers no transaction history — nothing on this panel is fetched
 * from anywhere.
 */
import Icon from '../Icon';
import { blendedApy, routedToAccount, money, POT_PALETTE, potColor } from '../../lib/savings/derive';
import { accountBalance, accountsTotal, settleAccount } from '../../lib/savings/interest';
import { withSnapshot } from '../../lib/savings/history';
import { KINDS, kindId, isLisa, isInvested, NEAR_YEARS } from '../../lib/savings/accounts';
import { enterBalance, landPots } from '../../lib/savings/entries';
import { payListOf } from '../../lib/savings/pots';
import { livePots } from '../../lib/savings/completePot';
import { CommitInput, uid } from './fields';
import { setPot } from './PaidFrom';
import LisaPanel from './LisaPanel';

export default function AccountsPanel({ S, update, f, horizon, items }) {
  const accounts = S.savingsAccounts || [];
  const goals = S.savings || [];
  const live = livePots(goals);
  // Today's balances — interest to date included (lib/savings/interest).
  const total = accountsTotal(accounts);
  const cashAccounts = accounts.filter(a => !isInvested(a));
  const blended = blendedApy(accounts);
  const months = f.months.slice(0, horizon + 1);
  const future = months.length ? months[months.length - 1].totalAfter : total;
  const paid = months.flatMap(m => m.payouts).filter(p => p.draws.length);
  const gov = months.reduce((s, m) => s + m.gov, 0);

  // Every balance change also stamps this month's total, which is the
  // "actual" line the Career plan compares against (lib/savings/history).
  const setAccounts = fn => update(prev => withSnapshot({ ...prev, savingsAccounts: fn(prev.savingsAccounts || []) }));
  const addAccount = () => setAccounts(a => [...a, { id: uid('a'), name: '', balance: '', apy: '' }]);
  const patch = (id, p) => setAccounts(a => a.map(x => (x.id === id ? { ...x, ...p } : x)));
  /* Typing a balance says "this is what it holds TODAY", so the interest
     clock restarts from now, and planned payments up to today are taken
     to be in it. A new rate applies from now too: what was earned at the
     old one is folded in first rather than re-priced. */
  const setBalance = (id, val) => update(prev => landPots(prev, withSnapshot(enterBalance(prev, id, val))));
  const setApy = (id, val) => setAccounts(a => a.map(x => (x.id === id ? { ...settleAccount(x, 0), apy: val } : x)));
  const setPaidIn = (id, year, val) => setAccounts(a => a.map(x => (x.id === id ? { ...x, paidIn: { ...(x.paidIn || {}), [year]: val } } : x)));
  const remove = id => setAccounts(a => a.filter(x => x.id !== id));
  const move = (id, dir) => setAccounts(a => {
    const i = a.findIndex(x => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= a.length) return a;
    const next = a.slice();
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  return (
    <div className="sb-panel sb-accounts">
      <div className="sb-panel-head">
        <div>
          <h3 className="sb-panel-title">Accounts</h3>
          <p className="sb-panel-sub">What you hold, and what each one pays for. Entered by hand: nothing is fetched from a bank.</p>
        </div>
        {cashAccounts.length > 0 && (
          <div className="sb-acc-blended">
            <div className="sb-eyebrow">Blended cash</div>
            <div className="sb-acc-blended-val">{blended.toFixed(2)}%</div>
          </div>
        )}
      </div>

      {accounts.length > 0 && (
        <div className="sb-acc-split" aria-hidden="true">
          {accounts.map((a, i) => (
            <div
              key={a.id}
              style={{
                width: `${total > 0 ? accountBalance(a).balance / total * 100 : 0}%`,
                background: POT_PALETTE[i % POT_PALETTE.length],
              }}
            />
          ))}
        </div>
      )}

      <div className="sb-acc-list">
        {accounts.map((a, i) => {
          const acc = accountBalance(a);
          const bal = acc.balance;
          const apy = parseFloat(a.apy) || 0;
          const invested = isInvested(a), lisa = isLisa(a);
          const inflow = routedToAccount(items, a.id);
          const pays = live.filter(g => payListOf(g, accounts).some(x => x.id === a.id));
          const others = live.filter(g => !pays.includes(g));
          const barred = lisa ? pays.filter(g => !g.firstHome) : [];
          const pot = pays.find(g => !barred.includes(g)) || null;
          /* An account that pays for a pot wears the pot's colour, so the
             split bar above reads as "this much of my savings is the
             house" rather than as three arbitrary stripes. */
          const tint = pot ? potColor(pot, goals.indexOf(pot)) : POT_PALETTE[i % POT_PALETTE.length];
          const list = g => payListOf(g, accounts).map(x => x.id);
          return (
            <div key={a.id} className={`sb-acc${pot ? ' is-forpot' : ''}`} style={{ '--pot': tint }}>
              <div className="sb-acc-top">
                <span className="sb-acc-dot" aria-hidden="true" />
                <input
                  className="sb-acc-name" placeholder="e.g. Instant saver" aria-label="Account name"
                  value={a.name || ''} onChange={e => patch(a.id, { name: e.target.value })}
                />
                <span className="sb-acc-field">
                  <i>£</i>
                  <CommitInput placeholder="0" aria-label="Balance" value={a.balance} onCommit={v => setBalance(a.id, v)} />
                </span>
                {accounts.length > 1 && (
                  <span className="sb-acc-order">
                    <button type="button" onClick={() => move(a.id, -1)} disabled={i === 0}
                            aria-label={`Move ${a.name || 'account'} up`}><Icon name="chevron-up" size={12} /></button>
                    <button type="button" onClick={() => move(a.id, 1)} disabled={i === accounts.length - 1}
                            aria-label={`Move ${a.name || 'account'} down`}><Icon name="chevron-down" size={12} /></button>
                  </span>
                )}
                <button type="button" className="sb-acc-del" onClick={() => remove(a.id)} aria-label="Remove account">
                  <Icon name="x" size={13} />
                </button>
              </div>

              <div className="sb-acc-kind">
                <select className="sb-field" value={kindId(a)} aria-label={`What kind of account ${a.name || 'this'} is`}
                        onChange={e => { const k = KINDS.find(x => x.id === e.target.value); patch(a.id, { kind: k.kind, lisa: k.lisa }); }}>
                  {KINDS.map(k => <option key={k.id} value={k.id}>{k.label}</option>)}
                </select>
                <label className="sb-acc-rate">
                  <span className="sb-acc-field is-apy">
                    <CommitInput step="0.1" placeholder="0" aria-label={invested ? 'Assumed growth' : 'Interest rate'} value={a.apy} onCommit={v => setApy(a.id, v)} />
                    <i>%</i>
                  </span> {invested ? 'assumed growth' : 'interest (AER)'}
                </label>
                {invested && (
                  <label className="sb-acc-rate">
                    <span className="sb-acc-field is-apy">
                      <CommitInput step="0.1" placeholder={String(a.apy || 0)} aria-label={`Assumed growth for pots due within ${NEAR_YEARS} years`} value={a.nearRate} onCommit={v => patch(a.id, { nearRate: v })} />
                      <i>%</i>
                    </span> while a pot due within {NEAR_YEARS} years needs it
                  </label>
                )}
              </div>

              <div className="sb-acc-bar">
                <div style={{ width: `${total > 0 ? bal / total * 100 : 0}%` }} />
              </div>
              <div className="sb-acc-foot">
                <span>{inflow > 0 ? `+${money(inflow)}/mo in` : 'no inflow routed'}</span>
                <span className="sb-row-spacer" />
                {apy > 0 && <span>{invested ? `${money(bal * apy / 100)}/yr if it grows as assumed` : `+${money(bal * apy / 100)} interest/yr`}</span>}
              </div>
              {/* What the rate has actually done. The input above holds the
                  figure as it was typed; this is the account today. Shares
                  have earned nothing anyone can know until it is typed in. */}
              {apy > 0 && acc.base > 0 && (
                <div className="sb-acc-accrued">
                  {invested ? <>As you last entered it. The assumed growth only moves the forecast.</> : acc.earned >= 0.01 ? (
                    <>
                      <b>{money(bal, { pence: true })}</b> today
                      <span className="sb-acc-sep" />
                      <span className="is-earned">+{money(acc.earned, { pence: true })}</span> interest since{' '}
                      {new Date(acc.since).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                    </>
                  ) : (
                    <>Interest compounds daily from {new Date(acc.since).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</>
                  )}
                </div>
              )}

              {lisa && <LisaPanel account={a} f={f} onPaidIn={(y, v) => setPaidIn(a.id, y, v)} />}

              {live.length > 0 && (
                <div className="sb-acc-forpot">
                  <span className="sb-row-arrow">↳ pays for</span>
                  {pays.map(g => (
                    <span key={g.id} className={`sb-acc-chip${barred.includes(g) ? ' is-no' : ''}`}>
                      {g.icon || '💰'} {g.name}
                      <button type="button" aria-label={`${a.name || 'This account'} no longer pays for ${g.name}`} onClick={() => setPot(update, g.id, { payFrom: list(g).filter(x => x !== a.id) })}><Icon name="x" size={11} /></button>
                    </span>
                  ))}
                  {others.length > 0 && (
                    <select className="sb-field" value="" aria-label={`Add a pot ${a.name || 'this account'} pays for`}
                            onChange={e => { const g = live.find(x => x.id === e.target.value); if (g) setPot(update, g.id, { payFrom: [...list(g), a.id] }); }}>
                      <option value="">{pays.length ? '+ pot' : 'no pot yet'}</option>
                      {others.map(g => <option key={g.id} value={g.id}>{g.icon || '💰'} {g.name}</option>)}
                    </select>
                  )}
                </div>
              )}
              {barred.map(g => (
                <p key={g.id} className="sb-warn">
                  {g.name} isn’t marked as a first home, so this account isn’t counted towards it. Taking it out for anything else costs 25%.{' '}
                  <button type="button" onClick={() => setPot(update, g.id, { firstHome: true })}>{g.name} is my first home</button>
                </p>
              ))}
            </div>
          );
        })}
        {!accounts.length && (
          <div className="sb-none">
            No accounts yet. Add one, say which pot it pays for, and the forecast starts from it.
          </div>
        )}
      </div>

      <div className="sb-acc-summary">
        <div>
          <div className="sb-eyebrow">Total now</div>
          <div className="sb-acc-summary-val">{money(total)}</div>
        </div>
        <div>
          <div className="sb-eyebrow">In {horizon / 12}y{paid.length ? ', after pots' : ''}</div>
          <div className="sb-acc-summary-val is-gold">{money(future)}</div>
        </div>
        <span className="sb-row-spacer" />
        <button type="button" className="sb-add is-gold" onClick={addAccount}>+ Account</button>
      </div>
      {(paid.length > 0 || gov > 0) && (
        <p className="sb-acc-after">
          {paid.length > 0 && <>After spending {paid.map(p => `${money(p.amount)} on ${p.name}`).join(', ')}. </>}
          {gov > 0 && <>Includes {money(gov)} from the government.</>}
        </p>
      )}
    </div>
  );
}
