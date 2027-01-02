/**
 * The rating card: ten steps to the next prestige with you on the one you
 * have reached, the three numbers with today's way to raise each, and your
 * honours, your place among friends and the ladder's next prize.
 *
 * Every figure is the real one: S.ratings and S.prestige (a dash while S is
 * the local copy, which corrects itself), visionState for the honours, the
 * friends board for the place. Sizes are in the card's own width (container
 * units), so nothing can outgrow anything else.
 *
 * `quiet`: the first seven days (lib/ratings/quietWeek.js). The card says the
 * rating has started and when its number shows, and nothing on it opens a
 * page that would say the number anyway.
 *
 * `newRules`: the days-you-use-it rating is live for this account. Only
 * then may the card say "each number grows on the days you use that part".
 */
import { useMemo } from 'react';
import Icon from '../../../components/Icon';
import { prestigeProgress, prestigeName } from '../../../lib/ratings/prestigeRewards';
import { shownVisions } from '../../../lib/visions/derive';
import { ratingStep } from '../../../lib/hub/glance';
import { tickRaises } from '../../../lib/ratings/todayLine';
import { boardRows, ordinal } from './LeagueWidget';
import { nextClimbReward } from '../person/finish';
import { Step, initials } from '../person/Face';
import NextStep from './NextStep';

const THREE = [{ id: 'brain', label: 'Track' }, { id: 'fitness', label: 'Health' }, { id: 'social', label: 'Social' }];

function useRating(S, visionState, hub) {
  return useMemo(() => {
    const settling = !!S.__slim, r = S.ratings || {};
    const p = Math.max(0, Math.floor(Number(S.prestige) || 0)), ovr = settling ? null : r.ovr || null;
    const rows = boardRows(hub?.board), me = rows.find(x => x.isSelf);
    return {
      ovr, p, pg: prestigeProgress(ovr, p), reward: nextClimbReward(p),
      vals: Object.fromEntries(THREE.map(c => [c.id, settling ? null : r[c.id] ?? null])),
      honours: { have: visionState?.unlockedCount || 0, total: visionState?.totalCount || shownVisions(S).length },
      place: me && rows.length > 1 ? { pos: me.pos, of: rows.length } : null,
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [S.__slim, S.ratings, S.prestige, S.visions, visionState, hub?.board]);
}

/** The three numbers open the full ratings; in the quiet week they are only today's three lines. */
const Three = ({ quiet, onOpen, label, children }) => (quiet
  ? <div className="cx-rc-three is-quiet" role="group" aria-label={label}>{children}</div>
  : <button type="button" className="cx-rc-three cx-hub-pc-cats" onClick={onOpen} aria-label={`${label}. Open your ratings`}>{children}</button>);

export default function RatingCard({ S, visionState, hub, lines, quiet = false, newRules = false, next = null, idle = null, today = null, onTick, onAddTracker, navigate, onOpenVisions, onOpenRatings, onOpenRewards }) {
  const L = useRating(S, visionState, hub), { pg, p } = L;
  const photo = S.profile?.photo || null, name = (S.profile?.name || '').trim() || 'You';
  const at = quiet ? 0 : ratingStep(L.ovr), toGo = pg.toGo ?? '–';
  const raises = newRules && next ? tickRaises(next.t, lines, S, today) : null;
  const how = pg.ready ? 'Ready to prestige' : pg.next ? `${toGo} more until ${pg.nextName}` : 'Every prestige reached';
  const me = <span className="cx-wc-me">{photo ? <img src={photo} alt="" /> : initials(name)[0]}</span>;
  return (
    <section className="cx-rc" aria-label="Your rating">
      <div className="cx-rc-lead cx-deep">
        <div className="cx-rc-hero">
          {quiet ? (
            <p className="cx-rc-ovr is-quiet"><b>Started</b><span>Your number shows after your first week</span></p>
          ) : (
          <button type="button" className="cx-rc-ovr cx-hub-pc-donut" onClick={onOpenRatings} aria-label={`Rating ${L.ovr ?? 'loading'}. Open your ratings`}>
            <b>{L.ovr ?? '–'}</b><span>rating</span>
          </button>
          )}
          {!quiet && <button type="button" className="cx-rc-p cx-hub-pc-lvl" onClick={onOpenRewards} aria-label={`${p ? prestigeName(p) : 'No prestige yet'}. ${how}. Open prestige rewards`}>
            <b>{p ? <span className="cx-rc-pt">Prestige<Step prestige={p} size={22} /></span> : 'No prestige yet'}</b>
            <small>{how}</small>
          </button>}
          <ol className="cx-rc-flight" aria-hidden="true">
            {Array.from({ length: 10 }, (_, i) => {
              const last = i === 9, here = i === at && (quiet || L.ovr != null);
              // The last step promises the next prestige. When there is none left it is only the last step.
              return (
                <li key={i} className={`cx-wc-day is-${i < at ? 'past' : here ? 'today' : 'ahead'}${last && pg.next ? ' is-top' : ''}${last && here ? ' is-in' : ''}`} style={{ height: `${10 + 86 * (i / 9) ** 1.45}%` }}>
                  {here && me}
                  {last && <span className="cx-wc-up"><small>99</small>{pg.next && <Step prestige={p + 1} size={22} />}</span>}
                </li>
              );
            })}
          </ol>
        </div>
        {pg.ready && !quiet ? (
          <div className="cx-wc-next">
            <span className="cx-wc-next-t"><small>You reached 99</small><b>Take {pg.nextName}</b><small>Your rating starts its climb again. Everything else stays</small></span>
            <button type="button" className="cx-btn cx-btn--primary" onClick={onOpenRatings}>Open</button>
          </div>
        ) : (next || newRules) && <NextStep next={next} idle={idle} onTick={onTick} stacked note={raises ? `Raises ${raises}` : null}
                                          onAdd={(S.trackers || []).length ? null : onAddTracker} testId="cx-rc-tick" />}
      </div>

      <Three quiet={quiet} onOpen={onOpenRatings} label={THREE.map(c => `${c.label}${quiet ? '' : ` ${L.vals[c.id] ?? 'loading'}`}, ${lines[c.id].line}`).join('. ')}>
        {THREE.map(c => (
          <span key={c.id} className="cx-rc-one">
            <span className="cx-rc-one-h"><span>{c.label}</span>{!quiet && <b>{L.vals[c.id] ?? '–'}</b>}</span>
            {!quiet && <span className="cx-bar" aria-hidden="true"><i style={{ width: `${((L.vals[c.id] || 0) / 99) * 100}%` }} /></span>}
            <small className={lines[c.id].done ? 'is-done' : ''}>{lines[c.id].done && <Icon name="check" size={13} strokeWidth={2.8} />}{lines[c.id].line}</small>
          </span>
        ))}
      </Three>
      <p className="cx-rc-rule">{newRules ? 'Each number grows on the days you use that part of the app. Today’s way to raise it is underneath.' : 'Under each number is one thing you can do today to raise it.'}</p>

      <div className="cx-rc-foot cx-hub-pc-foot">
        <button type="button" className="cx-hub-link" onClick={onOpenVisions}><span><b>{L.honours.have} of {L.honours.total}</b> honours</span></button>
        {!quiet && <button type="button" className="cx-hub-link" onClick={() => navigate?.('leaderboard')}><span>{L.place ? <><b>{ordinal(L.place.pos)}</b> of {L.place.of} friends</> : 'No friends league yet'}</span></button>}
        {!quiet && <button type="button" className="cx-hub-link" onClick={onOpenRewards}><span>{L.reward ? <><b>{L.reward.kind === 'card' ? 'New card style' : L.reward.name}</b> at {prestigeName(L.reward.at)}</> : 'Prestige rewards'}</span></button>}
        {!quiet && <button type="button" className="cx-hub-link" onClick={onOpenRatings}><span>How it works</span> <Icon name="chevron-right" size={14} /></button>}
      </div>
    </section>
  );
}
