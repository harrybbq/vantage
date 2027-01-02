/**
 * The Hub's lead for an account's first seven days: the same flight the
 * first evening climbed, in the place the week's climb takes on day eight.
 *
 *   lead    seven steps from the day you joined, you on the last one you
 *           climbed, and the one thing to do next
 *   beside  your rating (it has started; its number waits for the week to
 *           end, lib/ratings/quietWeek.js), your look, and on a desktop
 *           the next of your picks' first things
 *   below   your trackers with more to add in a tap, and what the next
 *           days bring, with the rest of your picks' first things
 *
 * The Hub mounts it when lib/onboarding/firstWeek.js says this is a first
 * week, and passes what that returned as `fw`. While it is up, the Getting
 * started card and the Today widget would say the same things twice, so
 * first.css leaves them out.
 *
 *   onRating       opens the rating card (which keeps the number to itself)
 *   onToast        App's notices, for coins and streaks
 *   pretend        the rehearsal (FirstEvening.jsx): anything that would
 *                  leave this page calls it instead
 *
 * Writes only what its buttons say, through the same functions as
 * everywhere else: a tick (tick.js), a new tracker (firstWeek.js addThing,
 * the New tracker form's shape), S.colorScheme, S.onboarding.hidden.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import Icon from '../../../components/Icon';
import { Checkbox } from '../../console/ui';
import { Pips } from '../Stair';
import { SCHEMES } from '../../../components/SettingsSection';
import { LOOKS, lookVars } from '../../../lib/design/looks';
import { tryLook, useTryLook } from '../../../lib/design/tryLook';
import { addThing, comingUp, moreStarters, startersFor, tickThing, toSetUp, weekSteps } from '../../../lib/onboarding/firstWeek';
import { hideGettingStarted, picksOf } from '../../../lib/onboarding/onboarding';
import { ADD_TRACKER, requestOnboardingDo } from '../../../lib/onboarding/bus';
import { withoutExamples } from '../../../lib/trackers/examples';
import { applyTick, tapValue } from '../../../lib/trackers/tick';
import { fireTickEffects } from '../../../lib/trackers/tickEffects';
import { dailyGoalOf, fmtTrackerValue, trackerStep } from '../../../lib/trackers/done';
import { trackersOn } from '../../../lib/trackers/days';
import { sourceById } from '../../../lib/trackers/autoLog';
import { useTierLimits } from '../../../hooks/useTierLimits';
import { getTodayStr, countWeekLogs } from '../../../utils/helpers';
import Flight, { Climber, Honour } from './Flight';
import { metLooks } from '../looks/met';
import './first.css';

/** The looks anyone can wear (SettingsSection SCHEMES: no prestige, no Pro). */
const FREE = SCHEMES.filter(s => !s.pro && !s.prestige && LOOKS[s.id]);
const ROWS = 8;
const plural = (n, one, many) => (n === 1 ? one : many);

function Look({ S, update, pretend }) {
  const trying = useTryLook();
  const now = !pretend && trying ? null : S.colorScheme || 'green';
  const wear = id => {
    if (!pretend && trying) tryLook(null);   // choosing one takes off the one being tried
    if (!pretend) metLooks();                // and they have met looks: nothing left to explain (looks/LookBar.jsx)
    update(prev => ((prev.colorScheme || 'green') === id ? prev : { ...prev, colorScheme: id }));
  };
  return (
    <div className="cf-tile cf-look" role="group" aria-label="Your look">
      <span className="cf-tile-t">Your look<small>Dyes the whole app</small></span>
      <span className="cf-look-row">
        {FREE.map(({ id, name }) => {
          const v = lookVars(id, 'dark-os');
          return (
            <button key={id} type="button" aria-pressed={now === id} aria-label={`${name}, ${LOOKS[id].pair}`} title={name} onClick={() => wear(id)}>
              <span style={{ background: v['--cx-hero'] }}>
                {[34, 52, 72].map((h, i) => <i key={h} style={{ height: `${h}%`, background: i < 2 ? v['--cx-climb'] : v['--cx-step'] }} />)}
              </span>
            </button>
          );
        })}
      </span>
    </div>
  );
}

/** The last step climbed, -1 for none; and whether it was climbed just now, so you hop onto it once. */
const lastStep = fw => fw.days.reduce((a, d, i) => (d.on && d.state !== 'ahead' ? i : a), -1);
function useHop(stood) {
  const last = useRef(stood);
  const [hop, setHop] = useState(false);
  useLayoutEffect(() => {
    if (last.current === stood) return;
    setHop(stood > last.current);
    last.current = stood;
  }, [stood]);
  return hop;
}

export default function FirstWeek({ S: whole, update, fw, phone, navigate, onRating, onToast, pretend = null }) {
  const today = getTodayStr();
  const { remaining } = useTierLimits();
  const stood = fw ? lastStep(fw) : -1;
  const hop = useHop(stood);
  if (!fw) return null;

  const S = withoutExamples(whole);
  const logs = S.logs || {}, todays = logs[today] || {};
  const on = trackersOn(S, today), trackers = on.all;
  const picks = picksOf(S);
  const go = (fn, ...a) => (pretend ? pretend() : fn?.(...a));
  const ask = id => go(requestOnboardingDo, id);

  // ── What the buttons write ──
  const tick = make => update(prev => {
    const r = make(prev);
    fireTickEffects(r.effects, onToast);
    return r.next;
  });
  const stepOf = t => trackerStep(t, sourceById(t.auto?.source)?.step);
  const tap = t => tick(prev => applyTick(prev, { day: today, trackerId: t.id, today, value: tapValue(t, ((prev.logs || {})[today] || {})[t.id], stepOf(t)) }));
  const take = it => tick(prev => tickThing(prev, it, today));

  // ── The flight ──
  // On a phone the sixth step stands a little lower, so there is room above it for you.
  const steps = weekSteps(fw.days, { lo: phone ? 0.24 : 0.23, hi: phone && stood === 5 ? 0.9 : 0.985 });
  const top = steps[6], onTop = stood === 6;
  top.mark = onTop
    ? <span className="cf-prize"><small>{phone ? <><b>{fw.at}</b> of 7</> : fw.gap ? 'Climbed' : <>Seven<br />in a row</>}</small></span>
    : fw.gap
      ? <span className="cf-prize"><small>{phone ? 'Day 7' : 'Your first week'}</small></span>
      : <span className="cf-prize"><Honour size={phone ? 24 : 30} />{phone ? <small><b>7</b> days</small> : <small>Seven in a row<br />is an honour</small>}</span>;
  const ahead = 7 - fw.now;
  const photo = !!(S.profile && S.profile.photo);
  const face = (
    <button type="button" className={`cf-me cf-you${hop ? ' is-hop' : ''}`} onClick={() => go(navigate, 'profile')} aria-label={photo ? 'You. Open your profile' : 'You. Add your photo'}>
      <Climber profile={S.profile} size={phone ? 20 : 28} />
      {!photo && <i aria-hidden="true"><Icon name="camera" size={phone ? 10 : 13} strokeWidth={2.4} /></i>}
    </button>
  );

  // ── The one thing to do next ──
  const setup = toSetUp(S, { friends: Number(S.ratingInputs && S.ratingInputs.friends) || 0 });
  const starters = trackers.length ? [] : startersFor(picks, 3);
  const open = on.open[0];
  const lead = starters.length
    ? { t: starters[0].name, s: 'Already done it today?', cta: 'Tick', icon: 'check', go: () => take(starters[0]) }
    : open
      ? { t: open.name, s: fw.done ? 'Also today' : 'Today’s step', cta: open.type === 'boolean' ? 'Tick' : `Add ${fmtTrackerValue(stepOf(open), true)}`, icon: open.type === 'boolean' ? 'check' : null, go: () => tap(open) }
      : setup.length
        ? { ...setup[0], go: () => ask(setup[0].id) }
        : { t: fw.now === 6 ? 'Your ordinary week, tomorrow' : 'Tick anything tomorrow', s: fw.now === 6 ? 'Monday to Sunday, seven steps' : '' };
  const rest = starters.length || open ? setup : setup.slice(1);
  const listed = phone ? rest : rest.slice(1);     // on a desktop the first of them is a tile
  const more = starters.length ? [] : moreStarters(S, picks, Math.min(3, pretend ? 3 : remaining('trackers', trackers.length)));

  return (
    <div className={`cf cf-week${phone ? ' is-phone' : ' is-desk'}${Number(S.coins) > 0 ? '' : ' is-broke'}`} data-testid="cx-first-week">
      <div className="cf-top">
        <section className="cf-lead" aria-label="Your first week">
          <div className="cf-lead-sky">
            <p className="cf-fig">
              <b>{fw.at || ahead}</b>
              <span>
                {fw.at ? plural(fw.at, 'step up', 'steps up') : plural(ahead, 'step ahead', 'steps ahead')}
                <small>{fw.at === 7 ? 'Every day of your first week' : fw.at ? (phone ? 'Any tick lifts you' : 'Anything you tick lifts you, once a day') : 'Anything you tick is the first'}</small>
              </span>
            </p>
            <p className="cx-sr">{`Day ${fw.now + 1} of your first seven. ${fw.done ? 'Today’s step is climbed.' : 'Today’s step is still to climb.'}`}</p>
            <Flight steps={steps} at={stood} me={face} />
          </div>
          <div className="cf-next">
            <span><small>Next step</small><b>{lead.t}</b></span>
            {!phone && lead.s && <small className="cf-next-s">{lead.s}</small>}
            {lead.go && <button type="button" className="cf-btn is-go" onClick={lead.go} aria-label={`${lead.cta}: ${lead.t}`} data-testid="cf-next">{lead.icon && <Icon name={lead.icon} size={18} strokeWidth={2.6} />}{lead.cta}</button>}
          </div>
        </section>
        <div className="cf-side">
          <button type="button" className="cf-tile cf-rate" onClick={() => go(onRating)} data-testid="cx-day-rating">
            <span className="cf-tile-t">Your rating
              <small>{!fw.at ? 'Starts with your first tick' : phone ? (fw.now ? 'Shows after day 7' : 'Started today') : `${fw.now ? 'It has started' : 'Started today'}. The number shows after your first week`}</small>
            </span>
            <span className="cf-mini" aria-hidden="true">
              {Array.from({ length: 7 }, (_, i) => <i key={i} className={i < fw.at - 1 ? 'is-on' : i === fw.at - 1 ? 'is-now' : ''} style={{ height: `${22 + 78 * (i / 6) ** 1.3}%` }} />)}
            </span>
          </button>
          <Look S={S} update={update} pretend={pretend} />
          {!phone && rest[0] && (
            <button type="button" className="cf-tile cf-do-one" onClick={() => ask(rest[0].id)}>
              <span className="cf-tile-t">{rest[0].t}<small>{rest[0].s}</small></span>
              <span className="cf-plus" aria-hidden="true"><Icon name="plus" size={20} strokeWidth={2.4} /></span>
            </button>
          )}
        </div>
      </div>

      <div className="cf-low">
        <section className="cf-card" aria-labelledby="cf-today-h">
          <header>
            <h2 id="cf-today-h">{starters.length ? 'Done one of these today?' : 'Today'}</h2>
            <button type="button" aria-label="Add a tracker" onClick={() => ask(ADD_TRACKER)}>{phone ? 'Add' : 'Add a tracker'}<Icon name="plus" size={16} strokeWidth={2.4} /></button>
          </header>
          <ul className="cf-rows">
            {starters.map(it => <li key={it.id}><b>{it.name}</b><Checkbox checked={false} label={`${it.name}, done today`} onChange={() => take(it)} /></li>)}
            {trackers.length > 0 && !on.shown.length && <li><b>Nothing to tick today</b></li>}
            {on.shown.slice(0, ROWS).map(t => {
              const v = todays[t.id], want = Number(t.weeklyTarget) || 0, wk = want ? countWeekLogs(logs, t.id, today, t) : 0, goal = dailyGoalOf(t);
              return (
                <li key={t.id}>
                  <b>{t.name}</b>
                  {t.type !== 'boolean' && <span className="cf-row-n"><b>{fmtTrackerValue(Number(v) || 0, true)}</b>{goal ? ` of ${fmtTrackerValue(goal, true)}` : ''}{t.unit && t.unit !== 'steps' ? ` ${t.unit}` : ''}</span>}
                  {t.type === 'boolean' && want > 0 && <span className="cf-row-n is-week"><span><b>{wk}</b>{wk > want ? '' : ` of ${want}`} this week</span><Pips n={want} done={wk} /></span>}
                  {t.type === 'boolean'
                    ? <Checkbox checked={!!v} label={`${t.name}, done today`} onChange={() => tap(t)} />
                    : <button type="button" className="cf-plus" aria-label={`Add ${fmtTrackerValue(stepOf(t), true)} to ${t.name}`} onClick={() => tap(t)}><Icon name="plus" size={18} strokeWidth={2.4} /></button>}
                </li>
              );
            })}
          </ul>
          {trackers.length > Math.min(ROWS, on.shown.length) && <button type="button" className="cf-all" onClick={() => go(navigate, 'track')}>{trackers.length === 1 ? 'Your tracker' : `All ${trackers.length} trackers`}</button>}
          {more.length > 0 && (
            <div className="cf-more" role="group" aria-label="Add another">
              {more.map(it => <button key={it.id} type="button" aria-label={`Add ${it.name}`} onClick={() => update(prev => addThing(prev, it))}><Icon name="plus" size={15} strokeWidth={2.4} />{it.name}</button>)}
            </div>
          )}
        </section>
        <section className="cf-card is-soon" aria-labelledby="cf-next-h">
          <header>
            <h2 id="cf-next-h">What&rsquo;s next</h2>
            {setup.length > 0 && <button type="button" onClick={() => update(prev => hideGettingStarted(prev))}>Hide set-up</button>}
          </header>
          <ol className="cf-soon">
            {comingUp(S, fw).map(r => (
              <li key={r.key}>
                <b>{phone ? r.short : r.when}</b><span>{r.what}</span>
                {r.coins ? <em aria-label={`${r.coins} coins`}><Icon name="coin" size={16} strokeWidth={2.2} />{r.coins}</em> : r.honour ? <em><Honour size={phone ? 24 : 27} /></em> : null}
              </li>
            ))}
          </ol>
          {listed.length > 0 && (
            <ul className="cf-rows is-setup">
              {listed.map(r => (
                <li key={r.id}>
                  <button type="button" onClick={() => ask(r.id)}>
                    <span className="cf-tile-t">{r.t}<small>{r.s}</small></span>
                    <span className="cf-plus" aria-hidden="true"><Icon name="plus" size={18} strokeWidth={2.4} /></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
