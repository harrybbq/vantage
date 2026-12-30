/**
 * A prestige, taken: the same kind of sheet as an honour (console/notices/
 * Moments.jsx), for the console and the climb. Until 2026-12-30 the numbers
 * just dropped to 1 behind the ratings sheet and nothing said why.
 *
 * It says the prestige reached, what that opened (the ladder's own prize,
 * in the words of the design in use; the badge or gold step on the first),
 * the next prize when this one had none, and that nothing else was lost.
 *
 *   to        the prestige just reached
 *   tomorrow  the new climb starts tomorrow (the rules that count days)
 */
import { Sheet, Button } from './console/ui';
import { HonourMark } from './console/notices/Moments';
import { Step } from './climb/person/Face';
import { CLIMB_REWARDS, FIRST_REWARD } from './climb/person/finish';
import { useDesign } from '../hooks/useDesign';
import { REWARDS, STANDING_REWARD, prestigeName } from '../lib/ratings/prestigeRewards';

export default function PrestigeMoment({ to, tomorrow = false, onClose }) {
  const { isClimb } = useDesign();
  const ladder = isClimb ? CLIMB_REWARDS : REWARDS;
  const opened = [...(to === 1 ? [isClimb ? FIRST_REWARD : STANDING_REWARD] : []), ...ladder.filter(r => r.at === to)];
  const next = opened.length ? null : ladder.find(r => r.at > to) || null;
  return (
    <Sheet className="cx-moment" placement="bottom" width={480} testId="prestige-moment" onClose={onClose}
           eyebrow="You reached 99" title={prestigeName(to)}
           footer={<div className="cx-moment-foot"><Button variant="primary" onClick={onClose} style={{ gridColumn: '1 / -1' }}>Done</Button></div>}>
      <div className="cx-moment-body">
        {isClimb ? <span className="cx-moment-step" aria-hidden="true"><Step prestige={to} size={72} /></span> : <HonourMark />}
        {opened.length > 0 ? (
          <ul className="cx-moment-list" aria-label="What it opened">
            {opened.map(r => <li key={r.name}><b>{r.name}</b><span>{r.desc}</span></li>)}
          </ul>
        ) : next && <p className="cx-moment-desc">Next on the ladder: {next.name}, at {prestigeName(next.at)}.</p>}
        <p className="cx-moment-desc">
          {tomorrow ? 'Your rating climbs again from tomorrow.' : 'Your rating climbs again from here.'} Your goals, logs, coins and honours are all still yours.
        </p>
      </div>
    </Sheet>
  );
}
