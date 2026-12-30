/**
 * The first evening: the climb's onboarding, in place of October's tour
 * (owner, 2026-12-30). App mounts it with that tour's props, plus
 * `onShowCoinToast` and `createdAt`; classic and the console keep theirs
 * (components/onboarding/Onboarding.jsx).
 *
 *   pick   what it's for: the same one question, the same five picks
 *   tick   what have you already done today? One tap, and it is a real
 *          tracker, ticked
 *   up     the step you just climbed, and how many days a week you want it
 *   → the Hub, which opens on the same flight (FirstWeek.jsx) and holds
 *     the other picks' first things under "What's next".
 *
 * Which page it is on is read from the state (firstWeek.js eveningAt), not
 * remembered here, so a refresh or a second tab lands on the right one.
 * Everything is written through the functions the rest of the app uses:
 * onboarding.js for the picks and the end, tick.js for the tick.
 *
 * A REHEARSAL is what Settings › "Replay the welcome" opens for someone
 * who has had theirs (S.tutorialCompleted is false, not missing). It runs
 * on a made-up copy (firstWeek.js rehearsalOf) and ends on the Hub as it
 * looks that evening. It writes that it is over, and, for an account whose
 * menu follows its picks, the picks: that is how they are changed.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../../../components/Icon';
import { PICKS, picksOf, setPicks, finishOverlay } from '../../../lib/onboarding/onboarding';
import {
  asksDays, eveningAt, firstWeek, flightFrom, NAME_MAX, ownThing, rehearsalOf, setDaysAWeek,
  takeBack, thingsFor, tickedBefore, tickThing, weekSteps,
} from '../../../lib/onboarding/firstWeek';
import { dayOne } from '../../../lib/account/dayOne';
import { withoutExamples } from '../../../lib/trackers/examples';
import { fireTickEffects } from '../../../lib/trackers/tickEffects';
import { useTierLimits } from '../../../hooks/useTierLimits';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { currentAccentHex } from '../../../components/SettingsSection';
import { lookProps } from '../../../lib/design/looks';
import { getTodayStr } from '../../../utils/helpers';
import Flight, { Climber } from './Flight';
import FirstWeek from './FirstWeek';
import PickPic from './PickPics';
import './first.css';

/** Shorter than the tour's lines: the picture beside each says the rest. */
const LINE = {
  fitness: 'Daily trackers, food, weight and sleep',
  habits: 'Quit something, or cut it down',
  goals: 'Big ones, a step at a time',
  friends: 'A league with your friends, and messages',
  trips: 'Trips, and a wish list you earn coins for',
};
const DAYS = [2, 3, 4, 5, 6, 7];
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), a[href]';

const Box = ({ on }) => <span className={`cf-box${on ? ' is-on' : ''}`} aria-hidden="true">{on && <Icon name="check" size={18} strokeWidth={3} />}</span>;

export default function FirstEvening({ S: real, update: write, visible, scoped = false, paused = false, onGo, onClose, onShowCoinToast, createdAt = null }) {
  const today = getTodayStr();
  const phone = useIsMobile();
  const { remaining } = useTierLimits();
  const root = useRef(null), page = useRef(null);
  const [chosen, setChosen] = useState([]);
  const [picking, setPicking] = useState(false);   // gone back to the picks
  const [own, setOwn] = useState(null);            // null, or what is being typed
  const [copy, setCopy] = useState(null);          // the rehearsal's own state
  const [showHub, setShowHub] = useState(false);   // the rehearsal's last page
  const [note, setNote] = useState('');

  const rehearsal = real.tutorialCompleted === false;
  const S = useMemo(() => withoutExamples(rehearsal ? copy || rehearsalOf(real) : real), [rehearsal, copy, real]);
  const update = rehearsal ? fn => setCopy(prev => fn(prev || rehearsalOf(real))) : write;

  // Each time it opens: the last picks ticked, and a rehearsal from the start.
  useEffect(() => {
    if (!visible) return;
    setChosen(picksOf(real));
    setPicking(false); setOwn(null); setCopy(null); setShowHub(false); setNote('');
  // Only on opening; the state changes underneath while it is up.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const at = eveningAt(S, today);
  const where = showHub ? 'hub' : picking ? 'pick' : at.page;
  const shown = visible && !paused;

  // A new page starts at its top, with the keyboard and the reader on it.
  useEffect(() => {
    if (!shown) return;
    root.current?.focus({ preventScroll: true });
    page.current?.scrollTo?.(0, 0);
  }, [shown, where]);

  const leave = useCallback(() => {
    write(prev => finishOverlay(prev));
    if (!rehearsal) onGo?.('hub');   // a rehearsal goes back to where it was opened from
    onClose?.();
  }, [write, rehearsal, onGo, onClose]);
  const toHub = () => { if (rehearsal) setShowHub(true); else leave(); };

  const savePicks = picks => {
    const kept = { day1: rehearsal ? today : dayOne(real, createdAt) || today };
    update(prev => setPicks(prev, picks, Date.now(), { scoped, ...kept }));
    if (rehearsal && scoped) write(prev => setPicks(prev, picks, Date.now(), { scoped }));
  };
  const next = () => {
    savePicks(chosen);
    setPicking(false);
    if (tickedBefore(S, today)) toHub();   // they had started October's tour and been using it since
  };
  const everything = () => { savePicks([]); setPicking(false); toHub(); };

  const tick = it => {
    if (!it) return;
    setOwn(null);
    update(prev => {
      const r = tickThing(prev, it, today);
      fireTickEffects(r.effects, onShowCoinToast);
      return r.next;
    });
  };

  const back = () => {
    if (own != null) setOwn(null);
    else if (where === 'tick') setPicking(true);
    else if (rehearsal && where === 'pick') leave();
  };
  const onKeyDown = e => {
    if (e.key === 'Escape') { e.stopPropagation(); back(); return; }
    if (e.key !== 'Tab' || !root.current) return;
    const items = [...root.current.querySelectorAll(FOCUSABLE)].filter(x => x.offsetParent !== null);
    const first = items[0], last = items[items.length - 1], on = document.activeElement;
    if (!first) { e.preventDefault(); return; }
    if (e.shiftKey && (on === first || on === root.current)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && on === last) { e.preventDefault(); first.focus(); }
  };

  if (!shown) return null;

  // A look tried on in the rehearsal dyes the rehearsal and nothing else.
  const look = rehearsal && S.colorScheme !== real.colorScheme
    ? lookProps(currentAccentHex(S), document.documentElement.dataset.theme) : undefined;

  return (
    <div className={`cf cf-ob is-${where}${rehearsal ? ' is-rehearsal' : ''}`} style={look} role="dialog" aria-modal="true" aria-labelledby="cf-ob-h"
         ref={root} tabIndex={-1} onKeyDown={onKeyDown} data-testid="onboarding">
      {rehearsal && (
        <div className="cf-bar">
          <p role="status"><b>Rehearsal.</b> {note || (scoped ? 'Only your picks are saved.' : 'Nothing here is saved.')}</p>
          <button type="button" onClick={leave}>Close</button>
        </div>
      )}
      <div className="cf-page" ref={page}>
        {where === 'pick' && <Picks S={S} chosen={chosen} setChosen={setChosen} onNext={next} onEverything={everything} later={scoped && !rehearsal} />}
        {(where === 'tick' || where === 'up') && (
          <Climb S={S} did={at.did} today={today} createdAt={rehearsal ? null : createdAt} phone={phone}
                 onBack={() => setPicking(true)} onHub={toHub} onTick={tick}
                 onDays={n => update(prev => setDaysAWeek(prev, at.did.id, n))}
                 onUndo={() => update(prev => takeBack(prev, at.did.id, today))}
                 room={rehearsal ? Infinity : remaining('trackers', (S.trackers || []).length)} own={own} setOwn={setOwn} />
        )}
        {where === 'hub' && (
          <div className="cf-hub">
            <h1 id="cf-ob-h">Your Hub that evening</h1>
            <FirstWeek S={S} update={update} fw={firstWeek(S, today, createdAt)} phone={phone}
                       pretend={() => setNote('On the day, this opens the real thing.')} />
          </div>
        )}
      </div>
    </div>
  );
}

function Picks({ S, chosen, setChosen, onNext, onEverything, later }) {
  const first = ((S.profile && S.profile.name) || '').trim().split(/\s+/)[0];
  const n = chosen.length;
  const toggle = id => setChosen(c => (c.includes(id) ? c.filter(x => x !== id) : [...c, id]));
  return (
    <div className="cf-picks-page">
      <header className="cf-head">
        <p className="cf-hello">{first ? `Hello, ${first}` : 'Hello'}</p>
        <h1 id="cf-ob-h">What do you want Vantage for?</h1>
        <p>Pick one or more. The rest stays a tap away.</p>
      </header>
      <ul className="cf-picks">
        {PICKS.map(p => {
          const on = chosen.includes(p.id);
          return (
            <li key={p.id}>
              <button type="button" className={`cf-pick${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => toggle(p.id)}>
                <PickPic id={p.id} />
                <span className="cf-pick-t"><b>{p.label}</b><small>{LINE[p.id] || p.line}</small></span>
                <Box on={on} />
              </button>
            </li>
          );
        })}
      </ul>
      <footer className="cf-foot">
        <div>
          <button type="button" className="cf-btn is-quiet" onClick={onEverything}>Show me everything</button>
          <button type="button" className="cf-btn is-go" disabled={!n} onClick={onNext}>{n ? 'Next' : 'Pick at least one'}</button>
        </div>
        {later && <p>You can change these later in Settings.</p>}
      </footer>
    </div>
  );
}

function Climb({ S, did, today, createdAt, phone, onBack, onHub, onTick, onDays, onUndo, room, own, setOwn }) {
  const fw = firstWeek(S, today, createdAt) || flightFrom(today, today, S.logs);
  const steps = weekSteps(fw.days, did ? { lo: 0.24, hi: fw.now > 3 ? 0.8 : 0.96 } : {});
  const top = steps[6];
  if (!did) steps.forEach(s => { s.mark = null; });
  if (did) steps[fw.now].wide = 1.9;             // you have arrived: your step is the wide one
  const stood = fw.days.reduce((a, d, i) => (d.on && d.state !== 'ahead' ? i : a), -1);
  const first = !tickedBefore(S, today);
  const things = did ? [] : thingsFor(S, S.onboarding?.picks, { today, room });
  const me = <span className={`cf-me${did ? ' is-hop' : ''}`} aria-hidden="true"><Climber profile={S.profile} size={phone ? 20 : 34} /></span>;
  const where = did
    ? `You are on step ${fw.now + 1} of seven.`
    : stood < 0 ? 'Seven steps, one a day, and you are at the foot of them.' : `Seven steps, one a day. You are on step ${stood + 1}.`;
  if (top.on && did) top.mark = '+1';
  return (
    <>
      <section className="cf-sky">
        {!did && <button type="button" className="cf-back" onClick={onBack} aria-label="Back to your picks"><Icon name="chevron-left" size={22} /></button>}
        <h1 id="cf-ob-h">{did ? <>That&rsquo;s {first ? <>your first&nbsp;step</> : <>today&rsquo;s step</>}</> : <>What have you already done&nbsp;today?</>}</h1>
        {did && <p className="cf-then">{fw.now === 6 ? 'Tomorrow your ordinary week starts.' : 'Tick anything tomorrow for the next.'}</p>}
        <p className="cx-sr">{where}</p>
        <Flight steps={steps} at={did ? fw.now : stood} me={me} />
      </section>
      <section className="cf-do">
        {did ? (
          <>
            <button type="button" className="cf-thing is-done" role="checkbox" aria-checked="true" aria-label={`${did.name}, done today`} onClick={onUndo}>
              <span>{did.name}</span><Box on />
            </button>
            {asksDays(did) && (
              <fieldset className="cf-days">
                <legend>How many days a week?</legend>
                <div>{DAYS.map(d => <button key={d} type="button" aria-pressed={did.weeklyTarget === d} onClick={() => onDays(d)}>{d}</button>)}</div>
              </fieldset>
            )}
            <button type="button" className="cf-btn is-go" onClick={onHub}>Open your Hub</button>
          </>
        ) : (
          <>
            <p className="cf-ask">{(S.trackers || []).length ? 'Tap one to tick it for today.' : 'Tap one. That is your first tracker, and you can tick it again tomorrow.'}</p>
            <ul className="cf-things">
              {things.map(t => <li key={t.id}><button type="button" className="cf-thing" onClick={() => onTick(t)}><span>{t.name}</span><Box /></button></li>)}
              {room > 0 && (
                <li>
                  {own == null
                    ? <button type="button" className="cf-thing is-own" onClick={() => setOwn('')}><span>Something else</span><Icon name="plus" size={20} strokeWidth={2.2} /></button>
                    : (
                      <form className="cf-thing is-own" onSubmit={e => { e.preventDefault(); onTick(ownThing(own, Date.now())); }}>
                        <input autoFocus aria-label="What did you do?" placeholder="What did you do?" maxLength={NAME_MAX} enterKeyHint="done" value={own} onChange={e => setOwn(e.target.value)} />
                        <button type="submit" className="cf-btn is-go" disabled={!own.trim()}>Tick</button>
                      </form>
                    )}
                </li>
              )}
            </ul>
            <button type="button" className="cf-btn is-quiet" onClick={onHub}>Nothing yet, open my Hub</button>
          </>
        )}
      </section>
    </>
  );
}
