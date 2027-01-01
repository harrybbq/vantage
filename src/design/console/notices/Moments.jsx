/**
 * The two moments (mockup "Notices, Food, Vitals, Social", option B):
 * an honour earned, and Monday's league result.
 *
 * Small things are a banner (NoticeBanner). These two are rare and are
 * worth stopping for, so each is a sheet the member closes themselves.
 * Both open on the logo's ground (cream on the dark theme, phthalo green
 * on the cream one), the ground the sign-in animation plays on: the
 * class `cx-moment` re-points the tokens inside the sheet (notices.css).
 *
 * Motion: the mark draws once and the case moves on by what was earned.
 * No confetti (the rule: a best gets a small burst, a finished week the
 * full thing, nothing else).
 */
import { useEffect, useState } from 'react';
import { Sheet, Button } from '../ui';
import { VISIONS_BY_ID } from '../../../lib/visions/definitions';
import { shownVisions } from '../../../lib/visions/derive';
import { resultCopy } from '../../../lib/league/lastWeek';
import './notices.css';
import { useDesign } from '../../../hooks/useDesign';

/** The honour mark: a diamond whose top is the logo's top step. */
export function HonourMark() {
  return (
    <svg className="cx-moment-mark" viewBox="0 0 72 72" width="72" height="72" aria-hidden="true">
      <circle className="cx-moment-ring" cx="36" cy="36" r="30" />
      <path className="cx-moment-dia" d="M36 8 60 36 36 64 12 36Z" />
      <path className="cx-moment-cap" d="M36 9.8 46.8 22.4H25.2Z" />
    </svg>
  );
}

export function HonourMoment({ ids, S, onClose, onSeeAll }) {
  const defs = ids.map(id => VISIONS_BY_ID[id]).filter(Boolean);
  const total = shownVisions(S).length;
  const have = Math.min(total, Object.keys(S?.visions || {}).length);
  const before = Math.max(0, have - defs.length);
  // The case starts where it was and moves on once the mark has drawn.
  const [shown, setShown] = useState(before);
  useEffect(() => { const t = setTimeout(() => setShown(have), 900); return () => clearTimeout(t); }, [have]);
  if (!defs.length) return null;
  const one = defs.length === 1 ? defs[0] : null;
  return (
    <Sheet className="cx-moment" placement="bottom" width={480} testId="honour-moment" onClose={onClose}
           title={one ? 'Honour earned' : `${defs.length} honours earned`}
           footer={(
             <div className="cx-moment-foot">
               <Button onClick={() => { onClose(); onSeeAll?.(); }}>See your honours</Button>
               <Button variant="primary" onClick={onClose}>Done</Button>
             </div>
           )}>
      <div className="cx-moment-body">
        <HonourMark />
        {one ? (
          <>
            <h3 className="cx-moment-name">{one.title}</h3>
            <p className="cx-moment-desc">{one.desc}</p>
          </>
        ) : (
          <ul className="cx-moment-list">
            {defs.map(d => <li key={d.id}><b>{d.title}</b><span>{d.desc}</span></li>)}
          </ul>
        )}
        <div className="cx-moment-case">
          <div className="cx-moment-case-h"><span>Your case</span><span className="cx-num">{shown} of {total}</span></div>
          <div className="cx-moment-bar" role="img" aria-label={`${have} of ${total} honours`}><i style={{ width: `${(shown / total) * 100}%` }} /></div>
        </div>
      </div>
    </Sheet>
  );
}

export function LeagueMoment({ found, paid = 0, onClose, onSeeTable }) {
  const { isClimb } = useDesign();
  if (!found?.result) return null;
  const c = resultCopy(found.result, { groupName: found.groupName, groups: found.groups, overall: isClimb ? '' : 'OVR' });   // the climb has no "OVR": the line above says what climbed
  return (
    <Sheet className="cx-moment" placement="bottom" width={480} testId="league-moment" onClose={onClose}
           eyebrow={c.eyebrow} title={c.title}
           footer={(
             <div className="cx-moment-foot">
               <Button onClick={() => { onClose(); onSeeTable?.(); }}>See the table</Button>
               <Button variant="primary" onClick={onClose}>Done</Button>
             </div>
           )}>
      <div className="cx-moment-body is-league" data-tone={c.tone}>
        <p className="cx-moment-desc">{c.line}</p>
        <dl className="cx-moment-kv">
          <div><dt>The group climbed</dt><dd className="cx-num">{c.climbed}</dd></div>
          {paid > 0 && <div><dt>Your share, paid in coins</dt><dd className="cx-num">+{paid.toLocaleString('en-GB')}</dd></div>}
        </dl>
      </div>
    </Sheet>
  );
}
