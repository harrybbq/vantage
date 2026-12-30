/**
 * A friend, drawn once: their face and rating, their week as a flight,
 * their three numbers with yours marked, their run, what they have won and
 * their last thirteen weeks. A sheet on a phone (FriendSheet), beside the
 * conversation on a desktop (FriendsWidget's FriendTakeover).
 *
 * Everything comes from what useFriendsHub already holds for an opened
 * friend: the board's row and their shared public_stats. Nothing more is
 * asked for. A muted friend's activity is folded behind "Show", as in the
 * console.
 */
import { useEffect, useRef, useState } from 'react';
import Icon from '../../../components/Icon';
import { Sheet } from '../../console/ui';
import { MsgIcon, seenLine } from '../../console/hub/FriendsWidget';
import Face from '../person/Face';
import { getTodayStr } from '../../../utils/helpers';
import { friendWeek, winNames } from '../../../lib/friends/week';
import { flightHeights } from '../../../lib/hub/weekClimb';

const THREE = [['brain', 'Track'], ['fitness', 'Health'], ['social', 'Social']];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const firstName = f => String(f.name || '').split(/\s+/)[0];

/** Their week: how active each day was, as steps. There is nothing to win at its end, so no second colour. */
function WeekFlight({ week, H }) {
  const base = H * 0.2, hs = flightHeights({ ...week, target: 21 }, { H: H * 0.92, base, under: 0, sunday: { base, room: H * 0.72 } });
  return (
    <ol className="cx-fs-flight" style={{ height: H }} aria-hidden="true">
      {week.days.map((d, i) => (
        <li key={d.key} className={`cx-wc-day is-${d.state}`} style={{ height: Math.round(Math.min(hs[i], H - 4)) }}><span className="cx-wc-d">{d.state === 'today' ? 'Today' : d.label}</span></li>
      ))}
    </ol>
  );
}

function Weeks({ days }) {
  const cols = Array.from({ length: 13 }, (_, w) => days.slice(w * 7, w * 7 + 7));
  const active = days.filter(d => d && d.intensity > 0).length;
  const month = c => (c && c[0] && c[0].ymd ? Number(c[0].ymd.slice(5, 7)) - 1 : null);
  return (
    <section className="cx-fs-box">
      <h3>Thirteen weeks<small>{active} active {active === 1 ? 'day' : 'days'}</small></h3>
      <div className="cx-fs-heat" role="img" aria-label={`${active} active days in the last thirteen weeks`}>
        {cols.map((c, i) => {
          const m = month(c), named = m != null && i < 12 && m !== month(cols[i - 1]);
          return <span key={i}><em>{named ? MON[m] : ''}</em>{c.map((d, j) => <i key={j} className={`l${Math.max(0, Math.min(3, (d && d.intensity) || 0))}`} />)}</span>;
        })}
      </div>
    </section>
  );
}

export function FriendBody({ friend: f, self = null, loading = false, phone = false, side = false }) {
  const [shown, setShown] = useState(false);
  useEffect(() => setShown(false), [f.id]);
  const week = friendWeek(f.heatmap, getTodayStr()), climb = Number(f.climb) || 0, wins = winNames(f.wins), p = Number(f.prestige) || 0;
  const folded = f.silenced && !shown;
  return (
    <div className={`cx-fs${side ? ' is-side' : ''}${phone ? ' is-phone' : ''}`}>
      <section className="cx-fs-lead cx-deep">
        <div className="cx-fs-who">
          <Face name={f.name} url={f.avatar_url} prestige={p} online={f.online} size={phone ? 76 : 88} />
          <span className="cx-fs-id"><b>{f.name}</b><small>{seenLine(f)}</small>{p > 0 && <small className="cx-fs-p">Prestige {p}</small>}</span>
          <span className="cx-fs-ovr"><b>{f.ovr ?? '–'}</b><small>rating</small></span>
        </div>
        {!folded && (loading || week.known) && (
          <div className="cx-fs-week">
            <p className="cx-wc-n">
              <b>{loading ? '–' : climb > 0 ? `+${climb}` : week.active}</b>
              <span>{climb > 0 ? 'rating this week' : week.active === 1 ? 'active day' : 'active days'}<small>{climb > 0 ? `active ${week.active} of ${week.so} ${week.so === 1 ? 'day' : 'days'}` : 'this week'}</small></span>
            </p>
            <WeekFlight week={week} H={phone ? 104 : 118} />
          </div>
        )}
      </section>
      {folded ? (
        <div className="cx-fs-box cx-fs-muted"><p>Muted. Their activity and message alerts are hidden, and they aren’t told.</p><button type="button" className="cx-btn" onClick={() => setShown(true)}>Show</button></div>
      ) : (
        <>
          {f.cats && (
            <section className="cx-fs-three" aria-label="Their three numbers, with yours marked">
              {THREE.map(([k, name]) => {
                const v = Number(f.cats[k]) || 0, me = self && self[k] != null ? Number(self[k]) : null;
                return <div key={k}><small>{name}</small><b>{v || '–'}</b><span className="cx-lv" aria-hidden="true"><i style={{ width: `${(v / 99) * 100}%` }} />{me != null && <u style={{ left: `${(me / 99) * 100}%` }} />}</span><small>{me != null ? `You ${me}` : ' '}</small></div>;
              })}
            </section>
          )}
          {f.streak > 0 && <section className="cx-fs-box cx-fs-run"><b>{f.streak}</b><span>{f.streak === 1 ? 'day' : 'days in a row'}<small>{f.streakHabit}</small></span></section>}
          {wins.length > 0 && <section className="cx-fs-box"><h3>Latest wins</h3><ul>{wins.map((w, i) => <li key={i}><Icon name="check" size={16} strokeWidth={2.6} />{w}</li>)}</ul></section>}
          {f.heatmap && f.heatmap.length > 0 ? <Weeks days={f.heatmap} />
            : !loading && <p className="cx-fs-box cx-fs-none">{firstName(f)} hasn’t shared their activity.</p>}
        </>
      )}
    </div>
  );
}

/** Write to them, and behind the dots: mute, report, remove, block (the console's actions). */
export function FriendActions({ f, hub, message = true }) {
  const [menu, setMenu] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!menu) return undefined;
    const off = e => { if (!ref.current?.contains(e.target)) setMenu(false); };
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); setMenu(false); } };
    document.addEventListener('pointerdown', off);
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', key, true); };
  }, [menu]);
  const run = fn => () => { setMenu(false); fn(f); };
  return (
    <div className={`cx-fs-foot${message ? '' : ' is-quiet'}`} ref={ref}>
      {message && <button type="button" className="cx-btn cx-btn--primary" onClick={() => hub.openThread(f)}><MsgIcon size={17} />{f.waited > 0 ? 'Write back' : `Write to ${firstName(f)}`}</button>}
      <button type="button" className="cx-btn cx-btn--icon" aria-label={`More for ${f.name}`} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(m => !m)}><Icon name="ellipsis" size={18} /></button>
      {menu && (
        <div className="cx-fs-menu cx-hub-menu" role="menu">
          {hub.canMute && <button type="button" role="menuitem" onClick={run(f.silenced ? hub.unmute : hub.mute)}>{f.silenced ? 'Unmute' : 'Mute'}</button>}
          <button type="button" role="menuitem" onClick={run(hub.openReport)}>Report</button>
          <button type="button" role="menuitem" onClick={run(hub.unfriend)}>Remove from friends</button>
          <button type="button" role="menuitem" className="is-bad" onClick={run(hub.block)}>Block</button>
        </div>
      )}
    </div>
  );
}

export function FriendSheet({ f, hub, self }) {
  return (
    <Sheet title={f.handle ? `@${f.handle}` : f.name} onClose={hub.closeFriend} className="cx-hub-fsheet cx-fs-sheet" testId="cx-hub-friend-sheet" footer={<FriendActions f={f} hub={hub} />}>
      <FriendBody friend={f} self={self} loading={hub.statsLoading} phone />
    </Sheet>
  );
}
