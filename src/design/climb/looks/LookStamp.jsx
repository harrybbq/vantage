/**
 * A look at the size of a stamp: the same drawing as MiniHub with the words
 * left out, for the tiles in Appearance. The number is what the person has
 * left to tick and the steps are their own week.
 */
import { memo, useId, useMemo } from 'react';
import { lookProps } from '../../../lib/design/looks';

const W = 174, STEP = 21.4;

function LookStamp({ facts, hex, second = null, theme }) {
  const vars = useMemo(() => lookProps(hex, theme, second), [hex, theme, second]);
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <svg className="cx-stamp" style={vars} viewBox="0 0 174 116" aria-hidden="true" focusable="false">
      <rect width={W} height="116" fill="var(--cx-bg)" />
      <rect width="12" height="116" fill="var(--cxd-s1)" />
      {[7, 22, 32, 42].map((y, i) => <rect key={y} x="3.2" y={y} width="5.6" height="5.6" rx="1.4" fill={i ? 'var(--cxd-track)' : '#F3EBDD'} />)}
      <g transform="translate(18 6)">
        <clipPath id={id}><rect width="150" height="64" rx="6" /></clipPath>
        <g clipPath={`url(#${id})`}>
          <rect width="150" height="64" fill="var(--cx-hero)" />
          {facts.week.map((d, i) => {
            const h = (0.64 * (i < 2 ? Math.min(58, d.h) : d.h)), last = i === 6, x = i * STEP + (last ? 1 : 0), w = last ? 20.6 : STEP - 1.4;
            const col = last ? '--cxd-text' : d.state === 'today' ? '--cxd-text' : d.state === 'past' ? '--cxd-climb' : '--cxd-ahead';
            return <g key={d.label}><path d={`M${x} 64V${67 - h}q0-3 3-3h${w - 3}V64Z`} fill={`var(${col})`} />{last && <path d={`M${x + 1.6} 64V${71 - h}q0-3 3-3h${w - 4.6}V64Z`} fill="var(--cxd-step)" />}</g>;
          })}
          {facts.left != null && <text x="9" y="25" fontSize="21" fontWeight="600" fill="var(--cxd-text)" className="cx-mh-d">{facts.left}</text>}
        </g>
      </g>
      {[18, 96].map(x => (
        <g key={x} transform={`translate(${x} 75)`}>
          <rect width="72" height="35" rx="5" fill="var(--cx-s1)" />
          {[0.5, 0.36, 0.62].map((p, i) => <g key={p}><rect x="4" y={4 + i * 9.4} width="64" height="8" rx="2.4" fill="var(--cx-s2)" /><rect x="8" y={6.6 + i * 9.4} width="56" height="2.8" rx="1.4" fill="var(--cx-track)" /><rect x="8" y={6.6 + i * 9.4} width={56 * p} height="2.8" rx="1.4" fill="var(--cx-climb)" /></g>)}
        </g>
      ))}
    </svg>
  );
}
export default memo(LookStamp);
