/**
 * Console Habits — the track (owner, Nov 2026; mockup A).
 *
 * Every habit is a lane with its own live runner (HabitTrack.jsx), on
 * desktop and phone alike. This page owns the two things a lane cannot:
 * which lane is open, and the bar that follows a slip.
 *
 * ONE-TAP SLIP. "I slipped" logs it now, through the same applyRelapse
 * as the dialog. For a few seconds a bar says how the last 30 days have
 * gone (lib/habits/landing.js: the number that was not lost, never the run
 * that was) and offers Undo (the habit is put
 * back exactly as it was; lib/habits/relapse.js undoRelapse refuses if
 * anything else has touched it since) and "It was earlier", which takes
 * the slip back and opens the dialog to date it. The dialog is now only
 * ever seen for back-dating.
 *
 * FINISHED. A habit that has run a year can be folded away
 * (lib/habits/finished.js). It leaves the lanes for a closed row at the
 * foot of the page, where it keeps counting and being paid.
 *
 * Which lane is open is the same per-browser preference classic keeps
 * (vb_habits_selected), so switching design keeps your place. Nothing
 * is open until a lane is pressed.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../../../components/Icon';
import { applyRelapse, undoRelapse } from '../../../lib/habits/relapse';
import { landingLine, LANDING_MS } from '../../../lib/habits/landing';
import { isFinished, resumeHabit } from '../../../lib/habits/finished';
import { isCut } from '../../../lib/habits/cutdown';
import { habitElapsed, cutHeadline } from '../../../lib/habits/progress';
import HabitRunner from '../../../components/habits/HabitRunner';
import useHabitAwards from '../../../components/habits/useHabitAwards';
import { Button } from '../ui';
import PageHead from './PageHead';
import HabitLane from './HabitTrack';
import { useOpenSoon } from '../../../lib/openSoon';

const OPEN_KEY = 'vb_habits_open';

function Empty({ onAdd }) {
  return (
    <div className="cx-panel cx-sweep-empty">
      <Icon name="target" size={22} strokeWidth={1.75} />
      <h2 className="cx-t17">No habits yet</h2>
      <p className="cx-t15 cx-mid">Quit something with a timer, or cut down with a budget of days. The timer starts as soon as you add it.</p>
      <Button variant="primary" icon="plus" onClick={onAdd}>Add a habit</Button>
    </div>
  );
}

/** "1 year 34 days clean" / "52 weeks on target" */
function longRun(h, now) {
  if (isCut(h)) return cutHeadline(h, now, false);
  const days = Math.floor(habitElapsed(h, now) / 86400000);
  const y = Math.floor(days / 365), d = days % 365;
  const part = (n, w) => (n ? `${n} ${w}${n === 1 ? '' : 's'}` : '');
  return `${[part(y, 'year'), part(d, 'day')].filter(Boolean).join(' ') || 'Today'} clean`;
}

/** One finished habit. Mounted while the row is folded too: it still earns what it reaches. */
function FinishedHabit({ habit, shown, update, onShowCoinToast }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(id); }, []);
  useHabitAwards(habit, now, update, onShowCoinToast);
  if (!shown) return null;
  return (
    <li>
      <span className="cx-ht-fin-man" aria-hidden="true"><HabitRunner progress={0.5} days={365} colour="var(--gold)" done endless={false} /></span>
      <span className="cx-ht-fin-name"><b>{habit.name}</b><span>{longRun(habit, now)}</span></span>
      <Button variant="ghost" onClick={() => update(prev => resumeHabit(prev, habit.id))} data-testid="cx-habit-resume">Bring it back</Button>
    </li>
  );
}

function Finished({ habits, update, onShowCoinToast }) {
  const [shown, setShown] = useState(false);
  if (!habits.length) return null;
  return (
    <section className={`cx-ht-fin${shown ? ' is-open' : ''}`} data-testid="cx-habit-finished">
      <button type="button" className="cx-ht-fin-head" aria-expanded={shown} onClick={() => setShown(v => !v)}>
        <Icon name="check" size={16} strokeWidth={2} /><span>Finished</span><b>{habits.length}</b>
        <Icon name="chevron-down" size={16} strokeWidth={1.75} />
      </button>
      <ul hidden={!shown}>{habits.map(h => <FinishedHabit key={h.id} habit={h} shown={shown} update={update} onShowCoinToast={onShowCoinToast} />)}</ul>
    </section>
  );
}

export default function ConsoleHabits({ S, update, isMobile, onOpenModal, onShowCoinToast }) {
  const all = useMemo(() => (S.habits || []).filter(h => h && h.id), [S.habits]);
  const habits = useMemo(() => all.filter(h => !isFinished(h)), [all]);
  const finished = useMemo(() => all.filter(isFinished), [all]);
  const [open, setOpen] = useState(() => { try { return localStorage.getItem(OPEN_KEY) || null; } catch { return null; } });
  const toggle = id => {
    const next = open === id ? null : id;
    setOpen(next);
    try { if (next) localStorage.setItem(OPEN_KEY, next); else localStorage.removeItem(OPEN_KEY); } catch { /* private mode */ }
  };
  // A habit picked in search: its lane, open.
  useOpenSoon('habit', true, id => {
    if (open !== id) toggle(id);
    requestAnimationFrame(() => document.querySelector(`[data-habit="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center' }));
  });
  const add = () => onOpenModal('addHabitModal');

  // The slip bar. `last` holds the habit as it was the moment before the
  // slip, captured INSIDE the update so it is the state's own object, not
  // a render-old copy; Undo reads it later, well after that update ran.
  const [bar, setBar] = useState(null);                 // { id, line }
  const last = useRef(null);                            // { before, at }
  const timer = useRef(0);
  const closeBar = useCallback(() => { clearTimeout(timer.current); setBar(null); }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  const slip = habit => {
    const at = Date.now();
    update(prev => {
      const cur = (prev.habits || []).find(h => h && h.id === habit.id);
      if (!cur) return prev;
      last.current = { before: cur, at };
      return applyRelapse(prev, habit.id, at);
    });
    setBar({ id: habit.id, line: landingLine(applyRelapse({ habits: [habit] }, habit.id, at).habits[0], at) });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setBar(null), LANDING_MS);
  };
  const undo = () => {
    const l = last.current;
    if (l) update(prev => undoRelapse(prev, l.before, l.at));
    last.current = null;
    closeBar();
  };
  const earlier = () => {
    const id = bar && bar.id;
    undo();
    if (id) onOpenModal('relapseModal:' + id);
  };

  return (
    <section className={`section active cx-page cx-sweep-page cx-sweep-habits${isMobile ? ' is-phone' : ''}`}>
      <PageHead
        title="Habits"
        meta={isMobile || !habits.length ? null : 'Every habit runs its own lane. Press one for what’s ahead and its history.'}
        actions={<Button variant="primary" icon="plus" onClick={add} data-testid="cx-habits-add" data-ob="add-habit">{isMobile ? 'Add' : 'Add habit'}</Button>}
      />

      {!habits.length ? (!finished.length && <Empty onAdd={add} />) : (
        <div className="cx-ht" data-testid="cx-habit-track">
          {habits.map(h => (
            <HabitLane key={h.id} habit={h} phone={!!isMobile} open={open === h.id} onToggle={() => toggle(h.id)}
                       update={update} onOpenModal={onOpenModal} onShowCoinToast={onShowCoinToast} onSlip={slip} />
          ))}
        </div>
      )}

      <Finished habits={finished} update={update} onShowCoinToast={onShowCoinToast} />

      {bar && (
        <div className={`cx-ht-bar${isMobile ? ' is-phone' : ''}`} role="status" aria-live="polite" data-testid="cx-habit-slipbar">
          <span>{bar.line}</span>
          <span className="cx-ht-bar-acts">
            <Button onClick={undo} data-testid="cx-habit-undo">Undo</Button>
            <Button variant="ghost" onClick={earlier}>It was earlier</Button>
          </span>
        </div>
      )}
    </section>
  );
}
