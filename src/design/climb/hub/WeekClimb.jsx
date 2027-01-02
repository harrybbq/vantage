/**
 * The Hub's lead: today, standing in its week. The figure is what is left
 * to tick, the flight is the week so far, the strip under it is the one
 * thing to do next. Beside it on a desktop, under it on a phone, are the
 * tiles (lib/hub/glance.js): the calendar, food, messages, the rating.
 *
 * All the arithmetic is lib/hub/weekClimb.js; this only draws it. The top
 * step wears the look's second colour only while there is something up
 * there to win, and says what.
 */
import Icon from '../../../components/Icon';
import { MiniFlight } from '../Stair';
import { flightHeights } from '../../../lib/hub/weekClimb';
import { ratingStep } from '../../../lib/hub/glance';
import { hueOf, initials } from '../person/Face';
import NextStep from './NextStep';

/** The rating card's own flight, small, on the tile that opens it. No top colour: that is spent on the week. */
const ratingSteps = ovr => Array.from({ length: 10 }, (_, i) => (i < ratingStep(ovr) ? 'on' : i === ratingStep(ovr) ? 'me' : 'ahead'));

function Tile({ c, onOpen, faces, phone }) {
  const pics = c.key === 'unread' && faces.length > 0 && (
    <span className="cx-wc-cell-f" aria-hidden="true">
      {faces.slice(0, 2).map(f => <span key={f.id}>{f.src ? <img src={f.src} alt="" /> : <i style={{ background: hueOf(f.name) }}>{initials(f.name)[0]}</i>}</span>)}
    </span>
  );
  return (
    <button type="button" onClick={() => onOpen?.(c)} aria-label={c.label} data-testid={`cx-day-${c.key}`} className={`cx-wc-cell is-${c.key}${c.tone ? ` is-${c.tone}` : ''}`}>
      <span className={`cx-wc-cell-n${c.word ? ' is-word' : ''}`}>{c.n}{phone && pics}</span>
      <span className="cx-wc-cell-l">{phone ? c.phone || c.what : c.what}{!phone && <small>{c.more}</small>}</span>
      {!phone && pics}
      {!phone && c.key === 'rating' && c.ovr > 0 && <MiniFlight states={ratingSteps(c.ovr)} />}
    </button>
  );
}

/** Coins this week has already paid. The coin's own mark, so it is not read as ticks. */
function Paid({ coins, phone }) {
  if (!coins.paid) return null;
  return <small className="cx-wc-paid"><Icon name="coin" size={phone ? 12 : 14} strokeWidth={2.4} /><em>{coins.paid >= coins.can ? 'all paid' : `${coins.paid} paid`}</em></small>;
}

/** What is up there: the coins, and for how much of the week. */
function Prize({ coins, phone, sunday }) {
  const full = coins.weeks === coins.of;
  return (
    <span className="cx-wc-goal">
      {coins.can > 0 && <b><Icon name="coin" size={phone ? 14 : 19} strokeWidth={2.2} />{coins.can}</b>}
      <span>{full ? (phone ? 'full week' : coins.can > 0 ? 'for a full week' : 'A full week') : phone ? `${coins.weeks} of ${coins.of}` : `for ${coins.weeks} of ${coins.of} trackers`}</span>
      {!sunday && <Paid coins={coins} phone={phone} />}
    </span>
  );
}

export function Flight({ week, S, phone }) {
  const H = phone ? 150 : 236, sunday = week.dow === 6;
  // On a Monday today is the first step, so it is given room for both its words.
  const base = week.dow === 0 ? (phone ? 34 : 42) : phone ? 26 : 34;
  const hs = flightHeights(week, phone
    ? { H, base, head: 66, face: 34, sunday: { base: 36, room: 26 } }
    : { H, base, head: 90, face: 44, sunday: { base: 52, room: 58 } });
  const photo = S.profile?.photo || null, name = (S.profile?.name || '').trim() || 'You';
  return (
    <ol className="cx-wc-flight" aria-hidden="true">
      {week.days.map((d, i) => {
        const top = i === 6 && week.prize, today = d.state === 'today';
        // On Sunday you stand inside the top step, on what this week has paid, with the rest above you.
        const inside = top && today;
        const me = today && <span className="cx-wc-me" style={inside ? { bottom: hs[i], top: 'auto' } : undefined}>{photo ? <img src={photo} alt="" /> : name[0].toUpperCase()}</span>;
        return (
          <li key={d.key} className={`cx-wc-day is-${d.state}${top ? ' is-top' : ''}`} style={{ height: Math.min(top ? H : hs[i], H - (phone ? 6 : 4)) }}>
            {inside && <span className="cx-wc-fill" style={{ height: hs[i] }}><Paid coins={week.coins} phone={phone} /></span>}
            {me}
            {top
              ? <Prize coins={week.coins} phone={phone} sunday={sunday} />
              : <span className="cx-wc-up">{d.state === 'ahead' ? '' : d.ticks ? <>+{d.ticks}{!phone && <span className="cx-wc-u"> {d.ticks === 1 ? 'tick' : 'ticks'}</span>}</> : d.at ? '–' : ''}</span>}
            <span className="cx-wc-d">{today && !phone ? 'Today' : d.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** On a desktop with the Nutrition card right under this one, its figure is not said twice. */
const beside = (tiles, phone, foodBelow) => tiles.filter(c => !(c.key === 'food' && foodBelow && !phone));

export default function WeekClimb({ week, tiles = [], onOpen, S, onTick, phone, faces = [], foodBelow = false }) {
  const shown = beside(tiles, phone, foodBelow);
  const so = `${week.at} ${week.at === 1 ? 'tick' : 'ticks'} this week`;
  const { coins } = week, counted = week.open > 0 || week.idle === 'off';   // a day that asks for nothing is "0 to tick", not "All ticked"
  const said = week.prize ? `${coins.can > 0 ? `${coins.can} coins for ` : ''}${coins.weeks === coins.of ? 'a full week' : `${coins.weeks} of ${coins.of} trackers’ weeks`}${coins.paid ? `, ${coins.paid} paid so far` : ''}. ` : '';
  return (
    <div className={`cx-wc-wrap${phone ? ' is-phone' : ' cx-uizoom'}`}>
      <section className="cx-wc cx-deep" aria-label="Your week" data-testid="cx-week-climb">
        <div className="cx-wc-sky" style={{ height: phone ? 150 : 250 }}>
          <div className="cx-wc-head">
            <p className="cx-wc-n">
              {counted ? <b>{week.open}</b> : <Icon name="check" size={phone ? 44 : 64} strokeWidth={2.4} />}
              <span>{counted ? `to tick${phone ? '' : ' today'}` : phone ? 'All done' : 'All ticked today'}<small className={phone ? 'is-two' : undefined}>{so}</small></span>
            </p>
            <p className="cx-sr">{said}</p>
          </div>
          <Flight week={week} S={S} phone={phone} />
        </div>
        <NextStep next={week.next} idle={week.idle} phone={phone} onTick={onTick} testId="cx-week-tick" />
      </section>
      <div className={`cx-wc-cells is-${shown.length}`} role="group" aria-label="Today at a glance" data-testid="cx-hub-day">
        {shown.map(c => <Tile key={c.key} c={c} onOpen={onOpen} faces={faces} phone={phone} />)}
      </div>
    </div>
  );
}

/** An account with no trackers: the same seven steps, waiting, and the one thing that starts them. */
export function EmptyWeek({ phone, dow, onAdd, tiles = [], onOpen, faces = [], foodBelow = false }) {
  const H = phone ? 150 : 236, shown = beside(tiles, phone, foodBelow);
  return (
    <div className={`cx-wc-wrap${phone ? ' is-phone' : ' cx-uizoom'}`}>
      <section className="cx-wc cx-deep" aria-label="Your week" data-testid="cx-week-climb">
        <div className="cx-wc-sky" style={{ height: phone ? 150 : 250 }}>
          <div className="cx-wc-head"><p className="cx-wc-n"><span>Nothing to tick yet<small>Every tick is a step up</small></span></p></div>
          <ol className="cx-wc-flight" aria-hidden="true">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => (
              <li key={d} className="cx-wc-day is-ahead" style={{ height: Math.round(H * (0.2 + 0.72 * (i / 6) ** 1.3)) }}><span className="cx-wc-up" /><span className="cx-wc-d">{i === dow && !phone ? 'Today' : d}</span></li>
            ))}
          </ol>
        </div>
        <div className="cx-wc-next">
          <span className="cx-wc-next-t"><small>Next step</small><b>Add something to tick</b></span>
          <button type="button" className="cx-btn cx-btn--primary" onClick={onAdd} data-testid="cx-week-add"><Icon name="plus" size={16} strokeWidth={2.4} />Add</button>
        </div>
      </section>
      <div className={`cx-wc-cells is-${shown.length}`} role="group" aria-label="Today at a glance" data-testid="cx-hub-day">
        {shown.map(c => <Tile key={c.key} c={c} onOpen={onOpen} faces={faces} phone={phone} />)}
      </div>
    </div>
  );
}
