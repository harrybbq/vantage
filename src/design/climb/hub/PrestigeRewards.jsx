/**
 * Prestige rewards in the climb: the same ladder and the same prestiges as
 * the console's, in the climb's words (person/finish.js). A prize for the
 * step is shown on your own face, a look as its two colours, a card style as
 * its own finish. The card style picker, and its one write (S.cardStyle),
 * are the console's.
 */
import Icon from '../../../components/Icon';
import { Sheet } from '../../console/ui';
import { CardStylePicker } from '../../console/hub/PrestigeRewards';
import { prestigeProgress, prestigeName } from '../../../lib/ratings/prestigeRewards';
import { lookLogo } from '../../../lib/design/looks';
import { CLIMB_REWARDS, FIRST_REWARD, STEP_WORD, nextClimbReward } from '../person/finish';
import Face, { Step } from '../person/Face';

/** A look's two colours, as the last two steps of its logo. */
function LookPair({ id }) {
  const k = lookLogo(id);
  return <span className="cx-rw-pair" style={{ background: k.tile }} aria-hidden="true"><i style={{ background: k.v }} /><i style={{ background: k.step }} /></span>;
}

function State({ on, next, at }) {
  if (on) return <span className="cx-good" role="img" aria-label="Yours"><Icon name="check" size={16} strokeWidth={2.6} /></span>;
  if (next) return <span className="cx-rw-next">Next</span>;
  return <span className="cx-muted" role="img" aria-label={`Comes at ${prestigeName(at)}`}><Icon name="lock" size={14} strokeWidth={1.75} /></span>;
}

export default function PrestigeRewardsSheet({ S, update, onClose, onOpenRatings }) {
  const p = Math.max(0, Math.floor(Number(S?.prestige) || 0));
  const pg = prestigeProgress(S?.__slim ? null : S?.ratings?.ovr ?? null, p), coming = nextClimbReward(p);
  const name = (S?.profile?.name || '').trim() || 'You', photo = S?.profile?.photo || null;
  const face = (at, size = 32) => <Face name={name} url={photo} size={size} prestige={at} />;
  return (
    <Sheet title="Prestige rewards" onClose={onClose} width={520} testId="cx-prestige-rewards" className="cx-hub-rewards">
      <div className="cx-hub-rw">
        <section className="cx-hub-rw-now">
          {face(p, 56)}
          <div className="cx-hub-rw-now-t">
            <span className="cx-t17 cx-hub-rw-strong">{p ? prestigeName(p) : 'No prestige yet'}</span>
            <span className="cx-t13 cx-muted">{pg.ready ? 'You reached 99. You can prestige now, from your ratings.' : pg.next ? `${pg.toGo ?? '–'} more until ${pg.nextName}.` : 'Every prestige reached.'}</span>
            <span className="cx-hub-bar is-thick" aria-hidden="true"><i style={{ width: `${pg.pct}%` }} /></span>
          </div>
        </section>
        {pg.ready && onOpenRatings && <button type="button" className="cx-btn cx-btn--primary cx-btn--block" onClick={onOpenRatings}>Prestige from your ratings</button>}
        <p className="cx-t13 cx-mid cx-hub-rw-lede">Reach 99 and prestige to unlock the next one. Your rating starts its climb again; everything else stays.</p>

        <ul className="cx-hub-rw-list">
          <li className={`cx-hub-rw-row${p ? ' is-on' : ''}${!p ? ' is-next' : ''}`}>
            <span className="cx-hub-rw-at cx-num">1</span>
            <span className="cx-hub-rw-pv"><Step prestige={1} size={24} /></span>
            <span className="cx-hub-rw-tx"><span className="cx-hub-rw-name">{FIRST_REWARD.name}<span className="cx-hub-rw-kind">{STEP_WORD}</span></span><span className="cx-hub-rw-desc">{FIRST_REWARD.desc}</span></span>
            <span className="cx-hub-rw-st"><State on={p > 0} next={!p} at={1} /></span>
          </li>
          {CLIMB_REWARDS.map(r => {
            const on = r.at <= p, next = coming && coming.id === r.id && p > 0;
            return (
              <li key={r.id} className={`cx-hub-rw-row${on ? ' is-on' : ''}${next ? ' is-next' : ''}`}>
                <span className="cx-hub-rw-at cx-num">{r.at}</span>
                <span className="cx-hub-rw-pv">{r.kind === 'step' ? <Step prestige={r.at} size={24} /> : r.kind === 'look' ? <LookPair id={r.id} /> : <span className="cx-hub-cs-swatch is-small" data-cx-card={r.id} aria-hidden="true" />}</span>
                <span className="cx-hub-rw-tx"><span className="cx-hub-rw-name">{r.name}{r.kind === 'step' && <span className="cx-hub-rw-kind">{STEP_WORD}</span>}</span><span className="cx-hub-rw-desc">{r.desc}</span></span>
                <span className="cx-hub-rw-st"><State on={on} next={next} at={r.at} /></span>
              </li>
            );
          })}
        </ul>

        <section className="cx-hub-rw-cs">
          <h3 className="cx-hub-rw-h">Hub card style</h3>
          <p className="cx-t13 cx-muted">Only you see it, on your hub.</p>
          <CardStylePicker S={S} update={update} />
        </section>
      </div>
    </Sheet>
  );
}
