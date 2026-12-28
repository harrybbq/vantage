/**
 * The savings board.
 *
 * Three surfaces over the same state: the POTS (each one a vessel that
 * fills, with a dashed line showing what it needs today to land on its
 * date), the
 * PROJECTION (cash and savings out to a horizon, fed by an editable
 * cash flow), and the ACCOUNTS behind the savings line.
 *
 * ACCOUNTS ARE OWNER-ONLY (decided 2026-10-29). For everyone else this
 * is pots, contributions and cash flow: no Accounts tab or panel, no
 * savings line, no "draw from accounts", and every number derived as if
 * there were no accounts — while S.savingsAccounts stays untouched in
 * state. See lib/savings/visibleAccounts and hooks/useShowAccounts.
 *
 * Desktop shows all three down one page; a phone shows one at a time
 * under a sub-tab. Both read the same derivations from
 * src/lib/savings/derive.js, and every date and total from one run of
 * forecast.js, so they cannot disagree about a number.
 *
 * The Goals / Savings toggle above this is the achievement section's own
 * and is deliberately untouched — this component is only ever what the
 * Savings side renders.
 *
 * Privacy rule, unchanged from the list this replaces: this is the only
 * place £ amounts are rendered. The coach snapshot, public_stats and
 * anything a friend can see get counts and names, never balances.
 */
import { planPotCompletion, completePot, undoCompletePot, livePots } from '../../lib/savings/completePot';
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import Icon from '../Icon';
import { CountUp } from '../../hooks/useCountUp';
import { useIsMobile } from '../../hooks/useIsMobile';
import { useShowAccounts } from '../../hooks/useShowAccounts';
import { OWNER_SURFACES_IN_BUILD } from '../../lib/native/ownerSurfaces';
import { savingsView } from '../../lib/savings/visibleAccounts';
import { forecastOf } from '../../lib/savings/forecast';
import ProjectionChart from './ProjectionChart';
import FlowEditor from './FlowEditor';
import PlanPostCard from './PlanPostCard';
import PaidFrom, { setPot } from './PaidFrom';
import { CommitInput } from './fields';
import {
  last12Months, potTotals, flowTotals, paceWords, loosePots,
  cashSeries, savingsSeries, money, potColor, monthLabel, ymLabel,
} from '../../lib/savings/derive';
import { subsStats } from '../../lib/money/recurring';

/* Accounts are owner-only (lib/savings/visibleAccounts). In a native
   build the flag folds to false and the panel's module graph is not in
   the bundle at all — absent from the store binary, not hidden in it. */
const AccountsPanel = OWNER_SURFACES_IN_BUILD ? lazy(() => import('./AccountsPanel')) : null;

const EMPTY = Object.freeze([]);
const HORIZONS = [{ m: 12, label: '1y' }, { m: 24, label: '2y' }, { m: 60, label: '5y' }];

const STATE_LABEL = {
  funded: 'Funded in full',
  behind: 'Lands late',
  ontrack: 'Lands on time',
  open: 'No target date',
};
const inMonths = n => (n === 0 ? 'this month' : n === 1 ? 'next month' : `in ${n} months`);
const STATE_SHORT = { funded: 'funded', behind: 'late', ontrack: 'on time', open: 'no date' };

function fmtDate(d) {
  return d ? d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : '—';
}

/* ── One pot, as a vessel that fills ────────────────────────────────── */
function Vessel({ goal, d, colour, selected, onSelect }) {
  const pct = Math.round(d.pct * 100);
  return (
    <button
      type="button"
      className={`sb-vessel${selected ? ' is-sel' : ''} is-${d.state}`}
      style={{ '--pot': colour }}
      onClick={onSelect}
      aria-pressed={selected}
      aria-label={`${goal.name}, ${pct}% of ${money(d.target)}, ${STATE_SHORT[d.state]}`}
    >
      <div className="sb-vessel-tube">
        <div className="sb-vessel-fill" style={{ height: `${Math.max(2, d.pct * 100)}%` }}>
          <span className="sb-vessel-meniscus" aria-hidden="true" />
        </div>
        {/* What it needs to hold today for the money already planned to
            get it there on its date. No date, no line. */}
        {d.pace != null && (
          <div className="sb-vessel-pace" style={{ bottom: `${d.pace * 100}%` }} aria-hidden="true" />
        )}
        <div className={`sb-vessel-pct${d.pct > 0.78 ? ' is-over' : ''}`}>{pct}%</div>
        <div className={`sb-vessel-amt${d.pct > 0.14 ? ' is-over' : ''}`}><CountUp value={d.current} fmt={money} when="console" ms={700} /></div>
      </div>
      <div className="sb-vessel-name">
        <span className="sb-vessel-icon" aria-hidden="true">{goal.icon || '💰'}</span>
        <span className="sb-vessel-label">{goal.name}</span>
      </div>
      <div className="sb-vessel-state">
        {d.done ? 'funded'
          : d.lands ? `lands ${ymLabel(d.lands)}`
          : STATE_SHORT[d.state]}
      </div>
    </button>
  );
}

/* ── The opened pot, in the slot the vessel had ─────────────────────── */
/**
 * Two depths. SUMMARY answers "how is it going" in the width of roughly
 * two vessels: the tube, the numbers, the status and what it needs. EXPAND
 * stretches the card across the whole row for the rest — the facts grid,
 * a year of contributions, the ledger and which accounts feed it.
 *
 * The split exists because the summary has to fit beside its neighbours.
 * Everything the old side panel showed is still here, one click deeper.
 */
/**
 * The confirm step for completing a pot: exactly what comes out of which
 * account, before anything does. See lib/savings/completePot.
 */
function CompleteConfirm({ planFor, onConfirm, onCancel, showAccounts }) {
  // What it really cost, when that isn't the target.
  const [spent, setSpent] = useState(null);
  const plan = planFor(spent);
  if (!plan) return null;
  /* Without accounts there is nothing to draw on and nothing to say about
     it: the pot is marked spent, and that is the whole of it. */
  const accountsNote = OWNER_SURFACES_IN_BUILD && showAccounts;
  return (
    <div className="sb-complete" role="dialog" aria-label={`Complete ${plan.goal.name}`}>
      <div className="sb-complete-head">
        Complete <b>{plan.goal.name}</b>
        <label className="sb-complete-cost">What it cost <span className="sb-row-amt"><i>£</i>
          <CommitInput min="0" value={plan.amount} onCommit={v => setSpent(v === '' ? null : Number(v))} aria-label="What it cost" /></span></label>
      </div>
      {accountsNote && (plan.payers === 0 ? (
        <p className="sb-complete-note">
          No account pays for this pot, so no balance will change. Open the pot and add one under “Paid from” if the money is in an account.
        </p>
      ) : (
        <>
          <div className="sb-complete-list">
            {plan.draws.map(d => (
              <div key={d.id} className="sb-complete-row">
                <span className="sb-complete-name">{d.name}</span>
                <span className="sb-complete-take">−{money(d.take, { pence: true })}</span>
                <span className="sb-complete-after">{money(d.before)} → {money(d.after)}</span>
              </div>
            ))}
          </div>
          {plan.short > 0 && (
            <p className="sb-complete-note is-short">
              Its accounts hold {money(plan.covered)}, {money(plan.short, { pence: true })} short.
              They will be emptied; the rest is not taken from anywhere.
            </p>
          )}
        </>
      ))}
      {accountsNote && plan.blocked.length > 0 && (
        <p className="sb-complete-note">{plan.blocked.join(' and ')} is left alone: a Lifetime ISA only pays for a first home.</p>
      )}
      <div className="sb-complete-actions">
        <button type="button" className="btn btn-sm" onClick={onCancel}>Cancel</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => onConfirm(plan.amount)}>Complete pot</button>
      </div>
    </div>
  );
}

/** Completed pots: what they cost, where it came from, and Undo. */
function CompletedStrip({ goals, accounts, onUndo, showAccounts }) {
  const [armed, setArmed] = useState(null);
  useEffect(() => {
    if (!armed) return undefined;
    const t = setTimeout(() => setArmed(null), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  if (!goals.length) return null;
  const nameOf = id => (accounts.find(a => a.id === id) || {}).name || 'a deleted account';
  return (
    <div className="sb-done">
      <div className="sb-eyebrow">Completed</div>
      {goals.map(g => {
        // Where it was drawn from, and what Undo puts back, are both about
        // accounts — said only to someone who can see them.
        const drained = OWNER_SURFACES_IN_BUILD && showAccounts ? (g.drained || []) : [];
        const from = drained.map(d => nameOf(d.accountId));
        const back = drained.reduce((s, d) => s + (Number(d.amount) || 0), 0);
        return (
          <div key={g.id} className="sb-done-row">
            <span className="sb-done-icon" aria-hidden="true">{g.icon || '💰'}</span>
            <span className="sb-done-name">{g.name}</span>
            <span className="sb-done-meta">
              {money(g.completedAmount ?? g.current)} · {new Date(g.completedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
              {from.length ? ` · from ${from.join(', ')}` : ''}
            </span>
            <button
              type="button"
              className={`sb-done-undo${armed === g.id ? ' is-arming' : ''}`}
              onClick={() => {
                if (armed !== g.id) { setArmed(g.id); return; }
                setArmed(null);
                onUndo(g.id);
              }}
            >{armed === g.id ? (OWNER_SURFACES_IN_BUILD && back > 0 ? `Put ${money(back)} back?` : 'Reopen?') : 'Undo'}</button>
          </div>
        );
      })}
    </div>
  );
}

function PotCard({ goal, d, colour, expanded, onToggleExpand, onCollapse, achievement, onOpenModal, planComplete, onComplete, showAccounts, accounts, update }) {
  const [confirming, setConfirming] = useState(false);
  const bars = useMemo(() => (expanded ? last12Months(goal) : []), [goal, expanded]);
  const barMax = Math.max(...bars.map(Math.abs), 1);
  const avg = bars.reduce((s, v) => s + v, 0) / 12;
  const ledger = expanded
    ? [...(goal.contributions || [])]
        .sort((a, b) => String(b.ts).localeCompare(String(a.ts)))
        .slice(0, 5)
    : [];

  const facts = [
    {
      label: 'Target date',
      value: fmtDate(d.targetDate),
      note: d.monthsLeft != null ? (d.monthsLeft > 0 ? `${Math.max(1, Math.round(d.monthsLeft))} months out` : 'passed') : 'no date set',
    },
    {
      label: 'Lands',
      value: d.done ? 'done' : d.lands ? ymLabel(d.lands) : '—',
      note: d.done ? 'target met' : d.lands ? inMonths(d.monthsAway) : 'not at this rate',
      tone: d.state === 'behind' ? 'bad' : 'gold',
    },
    {
      label: 'Going in',
      value: `${money(d.routed)}/mo`,
      note: d.routed ? 'from cash flow this month' : 'nothing this month',
    },
    {
      label: 'To be on time',
      value: d.done || !d.targetDate ? '—' : d.extra > 0 ? `+${money(d.extra)}/mo` : 'nothing more',
      note: d.done ? 'target met' : !d.targetDate ? 'set a date' : d.shortBy > 0 ? `${money(d.shortBy)} short on the day` : 'the plan covers it',
      tone: d.extra > 0 ? 'bad' : 'good',
    },
  ];

  return (
    <div className={`sb-potcard is-${d.state}${expanded ? ' is-expanded' : ''}`} style={{ '--pot': colour }}>
      <div className="sb-potcard-top">
        <div className="sb-potcard-tube" aria-hidden="true">
          <div className="sb-vessel-fill" style={{ height: `${Math.max(2, d.pct * 100)}%` }}>
            <span className="sb-vessel-meniscus" />
          </div>
          {d.pace != null && <div className="sb-vessel-pace" style={{ bottom: `${d.pace * 100}%` }} />}
        </div>

        <div className="sb-potcard-body">
          <div className="sb-potcard-head">
            <span className="sb-potcard-icon" aria-hidden="true">{goal.icon || '💰'}</span>
            <span className="sb-potcard-name">{goal.name}</span>
            <button type="button" className="sb-potcard-close" onClick={onCollapse} aria-label="Close this pot">
              <Icon name="x" size={14} />
            </button>
          </div>

          <div className="sb-potcard-nums">
            <span className="sb-potcard-pct">{Math.round(d.pct * 100)}%</span>
            <span className="sb-potcard-cur"><CountUp value={d.current} fmt={money} when="console" ms={700} /></span>
            <span className="sb-potcard-target">/ {money(d.target)}</span>
          </div>

          <div className="sb-detail-bar">
            <div className="sb-detail-bar-fill" style={{ width: `${d.pct * 100}%` }} />
            {d.pace != null && <div className="sb-detail-bar-pace" style={{ left: `${d.pace * 100}%` }} />}
          </div>

          <div className={`sb-potcard-state is-${d.state}`}>
            <span className="sb-detail-lamp" aria-hidden="true" />
            <span className="sb-detail-state-label">{STATE_LABEL[d.state]}</span>
            <span className="sb-potcard-why">
              {d.done ? 'Ready when you are'
                : `${d.lands ? `Lands ${ymLabel(d.lands)}` : 'Not at this rate'}${d.extra > 0 ? `. ${money(d.extra)} more a month would make it` : ''}`}
            </span>
          </div>

          <div className="sb-potcard-actions">
            <button type="button" className="sb-potcard-expand" onClick={onToggleExpand} aria-expanded={expanded}>
              <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={13} />
              {expanded ? 'Collapse' : 'Expand'}
            </button>
            <button type="button" className="btn btn-primary btn-sm"
                    onClick={() => onOpenModal('addContributionModal:' + goal.id)}>+ Contribution</button>
            <button type="button" className="btn btn-sm"
                    onClick={() => onOpenModal('editSavingsGoalModal:' + goal.id)}>Edit</button>
            {onComplete && (
              <button type="button" className={`btn btn-sm sb-complete-btn${d.done ? ' is-ready' : ''}`}
                      onClick={() => setConfirming(c => !c)} aria-expanded={confirming}>
                <Icon name="check" size={13} /> Complete
              </button>
            )}
          </div>
          {confirming && (
            <CompleteConfirm
              planFor={planComplete}
              showAccounts={showAccounts}
              onCancel={() => setConfirming(false)}
              onConfirm={amount => { setConfirming(false); onComplete(amount); }}
            />
          )}
        </div>

        {expanded && (
          <div className="sb-detail-facts sb-potcard-factcol">
            {facts.map(f => (
              <div key={f.label} className="sb-fact">
                <div className="sb-fact-label">{f.label}</div>
                <div className={`sb-fact-value${f.tone ? ' is-' + f.tone : ''}`}>{f.value}</div>
                <div className="sb-fact-note">{f.note}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {expanded && (
        <div className="sb-potcard-more">
          {/* Where the money actually sits, and the order it is spent in. */}
          {OWNER_SURFACES_IN_BUILD && showAccounts && <PaidFrom goal={goal} accounts={accounts} update={update} />}

          {achievement && (
            <div className="sb-detail-link">
              ✦ Completes <strong>{achievement.name}</strong> when it hits target
            </div>
          )}

          <div className="sb-detail-eyebrow">Last 12 months in</div>
          <div className="sb-bars">
            {bars.map((v, i) => (
              <div
                key={i}
                className={`sb-bar${v < 0 ? ' is-neg' : ''}${i === 11 ? ' is-now' : ''}`}
                style={{ height: `${Math.max(3, Math.abs(v) / barMax * 100)}%` }}
                title={`${monthLabel(i - 11)}: ${money(v)}`}
              />
            ))}
          </div>
          <div className="sb-bars-axis">
            <span>{monthLabel(-11)}</span>
            <span>avg {money(avg)}/mo</span>
            <span>now</span>
          </div>

          {ledger.length > 0 ? (
            <ul className="sb-ledger">
              {ledger.map(c => (
                <li key={c.id}>
                  <span className={`sb-ledger-amt${c.amount < 0 ? ' is-neg' : ''}`}>
                    {c.amount > 0 ? '+' : ''}{money(c.amount, { pence: true })}
                  </span>
                  <span className="sb-ledger-note">{c.note || 'Contribution'}</span>
                  <span className="sb-ledger-date">
                    {new Date(c.ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="sb-ledger-empty">No contributions logged yet.</div>
          )}
        </div>
      )}
    </div>
  );
}

/* ── The board ──────────────────────────────────────────────────────── */
export default function SavingsBoard({ S, update, onOpenModal }) {
  const isMobile = useIsMobile();
  const [tab, setTab] = useState('pots');
  const [selId, setSelId] = useState(null);
  const [expanded, setExpanded] = useState(false);

  const goals = useMemo(() => S.savings || [], [S.savings]);
  const proj = S.projection || {};
  /* Accounts are the owner's alone. For anyone else every number below
     is derived as if there were none — no accounts, and no flow row
     pointing at one — while S.savingsAccounts stays exactly as stored.
     These are read-only views: every write below goes through `prev`. */
  const showAccounts = useShowAccounts();
  const viewS = useMemo(() => savingsView(S, showAccounts), [S, showAccounts]);
  const items = (viewS.projection && viewS.projection.items) || EMPTY;
  const accounts = viewS.savingsAccounts || EMPTY;
  const accOpts = useMemo(() => ({ accounts: showAccounts }), [showAccounts]);
  const horizon = proj.horizon || 12;

  const f = forecastOf(viewS);
  const totals = potTotals(viewS, f);
  /* Subscriptions & Bills is its own store and its own panel further
     down the page, but the money leaves the same account every month —
     so it is part of where the month goes, and part of what is left. */
  const bills = useMemo(() => {
    const { monthly, subs } = subsStats({ subscriptions: S.subscriptions });
    return { amount: monthly, count: subs.length };
  }, [S.subscriptions]);
  const flow = useMemo(
    () => flowTotals(items, goals, accounts, new Date(), bills.amount),
    [items, goals, accounts, bills.amount],
  );
  /* Unset means "whatever is in the pots that have no account" rather
     than zero (derive.js loosePots). */
  const hasCustomStart = proj.startBalance != null && proj.startBalance !== '';
  const loose = loosePots(totals);
  const startBalance = hasCustomStart ? proj.startBalance : loose;
  const cash = useMemo(
    () => cashSeries(startBalance, items, horizon, new Date(), bills.amount),
    [startBalance, items, horizon, bills.amount],
  );
  const sav = useMemo(() => savingsSeries(f, horizon), [f, horizon]);

  // Funded pots sink to the end; otherwise the order is the user's own.
  // Completed (spent) pots leave the vessels for the strip below them.
  const ordered = totals.derived.map(({ goal: g, d }) => ({ g, d, i: goals.indexOf(g) }))
    .sort((a, b) => (a.d.done ? 1 : 0) - (b.d.done ? 1 : 0) || a.i - b.i);

  const selected = selId ? ordered.find(x => x.g.id === selId) || null : null;
  const setHorizon = m => update(prev => ({
    ...prev,
    projection: { items: [], groups: [], startBalance: '', ...prev.projection, horizon: m },
  }));

  if (!goals.length && !items.length && !accounts.length) {
    return (
      <div className="savings-empty">
        <div className="savings-empty-icon"><Icon name="piggy-bank" size={30} strokeWidth={1.5} /></div>
        <div className="savings-empty-title">No savings goals yet</div>
        <p className="savings-empty-body">
          Track named goals — First Home, Wedding, Emergency Fund. Give one a target
          date and it will tell you what it needs each month; route money into it from
          your cash flow and it will tell you when it lands.
        </p>
        <button type="button" className="btn btn-primary" data-ob="add-savings"
                onClick={() => onOpenModal('addSavingsGoalModal')}>+ New Goal</button>
      </div>
    );
  }

  const pace = paceWords(totals);
  const headline = (
    <div className="sb-headline">
      <div className="sb-headline-total">
        <div className="sb-eyebrow">Total in pots</div>
        <div className="sb-headline-nums">
          <span className="sb-headline-saved"><CountUp value={totals.saved} fmt={money} when="console" ms={700} /></span>
          <span className="sb-headline-of">of {money(totals.target)}</span>
        </div>
        <div className="sb-headline-bar">
          <div className="sb-headline-bar-fill" style={{ width: `${totals.pct * 100}%` }} />
        </div>
        <div className="sb-headline-foot">
          <span>{Math.round(totals.pct * 100)}% of all targets</span>
          <span>{totals.count} pots · {totals.doneCount} complete</span>
        </div>
      </div>
      <div className="sb-stat">
        <div className="sb-eyebrow">Into pots /mo</div>
        <div className="sb-stat-val is-good">{money(totals.routed)}</div>
        <div className="sb-stat-note">{money(flow.income)} in · {money(flow.net)} left over</div>
      </div>
      <div className="sb-stat">
        <div className="sb-eyebrow">Next lands</div>
        <div className="sb-stat-val is-gold">{totals.next ? ymLabel(totals.next.month) : '—'}</div>
        <div className="sb-stat-note">{totals.next ? `${totals.next.goal.name}, ${inMonths(totals.next.months)}` : 'nothing lands at this rate'}</div>
      </div>
      <div className="sb-stat">
        <div className="sb-eyebrow">Off pace</div>
        <div className={`sb-stat-val${pace.tone ? ` is-${pace.tone}` : ''}`}>{pace.value}</div>
        <div className="sb-stat-note">{pace.note}</div>
      </div>
    </div>
  );

  const potsSurface = (
    <div className="sb-panel sb-pots">
      <div className="sb-panel-head">
        <div>
          <h3 className="sb-panel-title">Pots</h3>
          <p className="sb-panel-sub">
            Each column fills as the pot does. The dashes are what it needs today to land on its date.
            Click one to open it where it stands.
          </p>
        </div>
        <div className="sb-legend">
          <span><i className="is-ontrack" />on time</span>
          <span><i className="is-behind" />late</span>
          <span><i className="is-funded" />funded</span>
        </div>
      </div>
      {/* A Lifetime ISA already marked for a pot, from before the app asked
          whether it is a first home: say why it isn't in the figure. */}
      {OWNER_SURFACES_IN_BUILD && totals.derived.filter(x => x.d.blocked.length && !Array.isArray(x.goal.payFrom)).map(({ goal: g, d }) => (
        <p key={g.id} className="sb-warn is-first">
          {d.blocked.map(a => a.name || 'Your Lifetime ISA').join(' and ')} isn’t counted in {g.name} yet: a Lifetime ISA only pays for a first home.{' '}
          <button type="button" onClick={() => setPot(update, g.id, { firstHome: true })}>{g.name} is my first home</button>
        </p>
      ))}
      {livePots(goals).length ? (
        /* The opened pot takes over its own slot rather than a panel off
           to one side, so the thing you clicked is the thing that
           changed. Expanded it takes the whole row and the rest wrap
           beneath it — which is why this is a wrapping flex row and not
           a grid of fixed tracks. */
        <div className={`sb-vessels${expanded ? ' is-expanded' : ''}`}>
          {ordered.map(({ g, d }, i) => (
            selected && selected.g.id === g.id ? (
              <PotCard
                key={g.id} goal={g} d={d} colour={potColor(g, i)}
                expanded={expanded}
                onToggleExpand={() => setExpanded(e => !e)}
                onCollapse={() => { setSelId(null); setExpanded(false); }}
                achievement={g.achievementId
                  ? (S.achievements || []).find(a => a.id === g.achievementId)
                  : null}
                onOpenModal={onOpenModal}
                planComplete={amount => planPotCompletion(S, g.id, Date.now(), { ...accOpts, amount })}
                showAccounts={showAccounts} accounts={accounts} update={update}
                onComplete={amount => {
                  update(prev => completePot(prev, g.id, Date.now(), { ...accOpts, amount }));
                  setSelId(null); setExpanded(false);
                }}
              />
            ) : (
              <Vessel
                key={g.id} goal={g} d={d} colour={potColor(g, i)}
                selected={false}
                onSelect={() => { setSelId(g.id); setExpanded(false); }}
              />
            )
          ))}
        </div>
      ) : (
        <div className="sb-none">No pots yet — add one to start tracking a target.</div>
      )}
      <button type="button" className="sb-add-pot" data-ob="add-savings" onClick={() => onOpenModal('addSavingsGoalModal')}>
        <Icon name="plus" size={14} /> New goal
      </button>
      <CompletedStrip
        goals={goals.filter(g => g.completedAt).sort((a, b) => b.completedAt - a.completedAt)}
        accounts={accounts}
        showAccounts={showAccounts}
        onUndo={id => update(prev => undoCompletePot(prev, id, Date.now(), accOpts))}
      />
    </div>
  );

  const chartEl = (
    <ProjectionChart
      cash={cash} sav={sav} horizon={horizon} savings={showAccounts}
      f={f} accounts={accounts}
      marks={totals.derived
        .filter(x => x.d.lands && x.d.monthsAway <= horizon)
        .map(x => ({ m: x.d.monthsAway, ym: x.d.lands, label: x.goal.icon || '●', name: x.goal.name }))}
      horizons={HORIZONS} onHorizon={setHorizon}
      startBalance={proj.startBalance}
      startPlaceholder={String(Math.round(loose))}
      onStartBalance={v => update(prev => ({
        ...prev,
        projection: { items: [], groups: [], horizon: 12, ...prev.projection, startBalance: v },
      }))}
    />
  );

  // FlowEditor gets the REAL state: it writes rows from what it is given,
  // so it filters for display itself and keeps every stored accountId.
  const flowEl = <FlowEditor S={S} update={update} flow={flow} bills={bills} showAccounts={showAccounts} />;

  const accountsOn = !!(AccountsPanel && showAccounts);
  const accountsSurface = accountsOn ? (
    <Suspense fallback={null}>
      <AccountsPanel S={S} update={update} f={f} horizon={horizon} items={items} />
    </Suspense>
  ) : null;
  // A tab that is not offered cannot be the one showing.
  const shownTab = tab === 'acc' && !accountsOn ? 'pots' : tab;
  const subtabs = accountsOn
    ? [['pots', 'Pots'], ['proj', 'Projection'], ['acc', 'Accounts']]
    : [['pots', 'Pots'], ['proj', 'Projection']];

  if (isMobile) {
    return (
      <div className="sb sb-mobile">
        <div className="sb-subtabs" role="tablist">
          {subtabs.map(([id, label]) => (
            <button
              key={id} type="button" role="tab" aria-selected={shownTab === id}
              className={`sb-subtab${shownTab === id ? ' is-active' : ''}`}
              onClick={() => setTab(id)}
            >{label}</button>
          ))}
        </div>
        {shownTab === 'pots' && <>{headline}<PlanPostCard S={viewS} update={update} showAccounts={showAccounts} />{potsSurface}</>}
        {shownTab === 'proj' && <>{chartEl}{flowEl}</>}
        {shownTab === 'acc' && accountsSurface}
      </div>
    );
  }

  /* Cash flow and accounts share a row rather than each spanning the
     page. Full width, a flow row's label field grew to ~660px and threw
     its own amount to the far side of the screen — the eye had to travel
     the whole width to read one row. */
  return (
    <div className="sb">
      {headline}
      {/* Above the pots, because it is about to change them. */}
      <PlanPostCard S={viewS} update={update} showAccounts={showAccounts} />
      {potsSurface}
      {chartEl}
      <div className={`sb-bottom-row${accountsOn ? '' : ' is-solo'}`}>
        {flowEl}
        {accountsSurface}
      </div>
    </div>
  );
}
