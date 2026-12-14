/**
 * Subscriptions and bills: the hub body and the manager card. Moved out
 * of widgets/LifeWidgets.jsx on 2026-12-09, when Money became the owner's
 * only, so a store build can leave them out (savings/lazy.js).
 */
import { useState } from 'react';
import { getTodayStr } from '../../utils/helpers';
import { toMonthly, nextRenewal, subsStats } from '../../lib/money/recurring';

const mono = { fontFamily: 'var(--mono)' };
const money = n => (n < 0 ? '−£' : '£') + Math.abs(Math.round(n * 100) / 100).toLocaleString('en-GB', { maximumFractionDigits: 2 });

// ═══════════════════════════════════════════════════════════════════════
// SUBSCRIPTIONS — recurring outgoings, monthly burn, renewals
// ═══════════════════════════════════════════════════════════════════════

// The maths moved to lib/money/recurring.js when renewal dates started
// carrying themselves forward: the roll that computes a display date and
// the roll that persists one have to be the same roll. Re-exported so
// nothing that imported them from here has to care.
export { toMonthly, nextRenewal, subsStats };

const daysUntil = due => Math.max(0, Math.ceil((due - new Date()) / 86400000));

/** The last charge. A yearly bill's last and next fall on the same day
 *  and month, so a bare "2 Mar" beside "renews 2 Mar" reads as one date
 *  printed twice — the year is what makes it a different one. */
function fmtCharged(iso, due) {
  const d = new Date(iso + 'T12:00');
  if (isNaN(d)) return iso;
  const collides = due && due.getDate() === d.getDate() && due.getMonth() === d.getMonth();
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(collides ? { year: 'numeric' } : {}) });
}
const dueLabel = due => { const n = daysUntil(due); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : `${n}d`; };

export function SubscriptionsBody({ S, navigate }) {
  const { subs, monthly, upcoming } = subsStats(S);
  if (!subs.length) {
    return (
      <div style={{ ...mono, fontSize: 'var(--fs-floor)', color: 'var(--text-muted)', lineHeight: 1.6 }}>
        No subscriptions tracked yet.
        {navigate && <> <button type="button" onClick={() => navigate('achievements')} style={{ ...mono, background: 'none', border: 'none', padding: 0, fontSize: 'var(--fs-floor)', color: 'var(--em-text)', cursor: 'pointer', textDecoration: 'underline' }}>Add your recurring bills</button> to see your monthly burn and upcoming renewals.</>}
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span style={{ fontFamily: 'var(--sans)', fontSize: 22, fontWeight: 700, color: 'var(--text)' }}>{money(monthly)}</span>
        <span style={{ ...mono, fontSize: 'var(--fs-floor)', color: 'var(--text-muted)', letterSpacing: 0.5 }}>/month · {subs.length} subscription{subs.length === 1 ? '' : 's'}</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        {upcoming.slice(0, 3).map(x => (
          <div key={x.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', flexShrink: 0, background: daysUntil(x.due) <= 3 ? '#d99114' : 'var(--em)' }} />
            <span style={{ flex: 1, minWidth: 0, fontFamily: 'var(--sans)', fontSize: 12, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.name}</span>
            <span style={{ ...mono, fontSize: 'var(--fs-floor)', color: 'var(--text-mid)' }}>{money(parseFloat(x.amount) || 0)}</span>
            <span style={{ ...mono, fontSize: 'var(--fs-floor)', color: daysUntil(x.due) <= 3 ? '#d99114' : 'var(--text-muted)', minWidth: 52, textAlign: 'right' }}>{x.due.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · {dueLabel(x.due)}</span>
          </div>
        ))}
      </div>
      {navigate && (
        <button type="button" onClick={() => navigate('achievements')}
          style={{ ...mono, alignSelf: 'flex-start', background: 'none', border: 'none', padding: 0, fontSize: 'var(--fs-floor)', letterSpacing: 0.8, color: 'var(--text-muted)', cursor: 'pointer', textDecoration: 'underline' }}>
          Manage → Savings
        </button>
      )}
    </div>
  );
}

const SUB_CATEGORIES = ['Streaming', 'Software', 'Fitness', 'Utilities', 'Insurance', 'Other'];

/** Full manager — lives on Achievements → Savings tab. */
export function SubscriptionsManager({ S, update }) {
  const { subs, monthly } = subsStats(S);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', amount: '', freq: 'month', nextDate: '', category: 'Other' });

  function add() {
    if (!form.name.trim() || !(parseFloat(form.amount) > 0)) return;
    update(prev => ({
      ...prev,
      subscriptions: [...(prev.subscriptions || []), { id: 'sub' + Date.now(), ...form, name: form.name.trim(), amount: parseFloat(form.amount) }],
    }));
    setForm({ name: '', amount: '', freq: 'month', nextDate: '', category: 'Other' });
    setAdding(false);
  }
  function remove(id) {
    update(prev => ({ ...prev, subscriptions: (prev.subscriptions || []).filter(x => x.id !== id) }));
  }

  const inputStyle = { padding: '8px 10px', border: '1px solid var(--border)', borderRadius: 8, background: 'transparent', color: 'var(--text)', fontFamily: 'var(--sans)', fontSize: 12.5, outline: 'none' };

  return (
    <div className="card" style={{ padding: '20px', marginTop: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
        <h3 style={{ margin: 0 }}>Subscriptions &amp; Bills</h3>
        <button type="button" className="btn btn-ghost" style={{ padding: '6px 14px', fontSize: 12 }} onClick={() => setAdding(a => !a)}>
          {adding ? 'Cancel' : '+ Add'}
        </button>
      </div>
      <p style={{ ...mono, fontSize: 'var(--fs-floor)', color: 'var(--text-muted)', margin: '0 0 12px', lineHeight: 1.6 }}>
        Recurring outgoings — see your total monthly burn and what renews next. Cancelling one is an instant saving.
      </p>

      {adding && (
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 8, marginBottom: 14, padding: 12, border: '1px solid var(--border)', borderRadius: 10 }}>
          <input style={inputStyle} placeholder="Name (e.g. Netflix)" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
          <input style={inputStyle} type="number" inputMode="decimal" min="0" step="0.01" placeholder="£ amount" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} />
          <select style={inputStyle} value={form.freq} onChange={e => setForm(f => ({ ...f, freq: e.target.value }))}>
            <option value="week">Weekly</option><option value="month">Monthly</option><option value="year">Yearly</option>
          </select>
          <input style={inputStyle} type="date" value={form.nextDate} onChange={e => setForm(f => ({ ...f, nextDate: e.target.value }))} title="Next renewal date" />
          <select style={inputStyle} value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
            {SUB_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <button type="button" className="btn btn-primary" style={{ fontSize: 12 }} disabled={!form.name.trim() || !(parseFloat(form.amount) > 0)} onClick={add}>Add subscription</button>
        </div>
      )}

      {subs.length === 0 ? (
        <div style={{ ...mono, fontSize: 'var(--fs-floor)', color: 'var(--text-muted)' }}>Nothing tracked yet — add your first recurring bill above.</div>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 10 }}>
            <span style={{ fontFamily: 'var(--sans)', fontSize: 24, fontWeight: 700, color: 'var(--text)' }}>{money(monthly)}</span>
            <span style={{ ...mono, fontSize: 'var(--fs-floor)', color: 'var(--text-muted)' }}>/month · {money(monthly * 12)}/year</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {subsStats(S).all.map(x => (
              <div key={x.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', border: '1px solid var(--border)', borderRadius: 9 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: 'var(--sans)', fontSize: 13, fontWeight: 600, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.name}</div>
                  <div style={{ ...mono, fontSize: 'var(--fs-floor)', color: 'var(--text-muted)', marginTop: 1 }}>
                    {x.category || 'Other'} · {x.freq === 'week' ? 'weekly' : x.freq === 'year' ? 'yearly' : 'monthly'}
                    {x.due && <> · renews {x.due.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ({dueLabel(x.due)})</>}
                    {/* The date now carries itself forward rather than
                        rotting where it was typed, so it is worth saying
                        when it last went out — a date that maintains
                        itself silently is a date that changed while you
                        were not looking. */}
                    {x.lastCharged && <> · last {fmtCharged(x.lastCharged, x.due)}</>}
                  </div>
                </div>
                <span style={{ ...mono, fontSize: 12, fontWeight: 700, color: 'var(--text-mid)' }}>{money(parseFloat(x.amount) || 0)}</span>
                <span style={{ ...mono, fontSize: 'var(--fs-floor)', color: 'var(--text-muted)' }}>{money(toMonthly(x.amount, x.freq))}/mo</span>
                <button type="button" onClick={() => remove(x.id)} aria-label={`Remove ${x.name}`}
                  style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 13, padding: '2px 6px' }}>✕</button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
