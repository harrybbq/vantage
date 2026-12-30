/**
 * Desktop: when one half of the Hub ends well above the other, the Add
 * widget bar takes that space instead of a row of its own. Measured from
 * the settled cards; null while there is no such space (or on six columns,
 * where a half is not a column).
 *   → the bar's style, or null
 */
import { useLayoutEffect, useState } from 'react';

const GAP = 14, SHORT = 62;

export function useAddBarHole(rootRef, active, key) {
  const [hole, setHole] = useState(null);
  useLayoutEffect(() => {
    const g = active ? rootRef.current?.querySelector('.cx-hub-grid') : null;
    if (!g || typeof ResizeObserver === 'undefined') { setHole(null); return undefined; }
    const cells = () => [...g.querySelectorAll('.cx-hub-cell')];
    const read = () => {
      if (g.classList.contains('is-dragging')) return;
      const box = g.getBoundingClientRect(), mid = box.left + box.width / 2;
      let l = 0, r = 0;
      for (const c of cells()) { const b = c.getBoundingClientRect(); if (b.left < mid - 4) l = Math.max(l, b.bottom); if (b.right > mid + 4) r = Math.max(r, b.bottom); }
      const d = Math.round(Math.abs(l - r));
      setHole(prev => {
        const next = d > GAP + SHORT && l && r ? { d, side: l < r ? 'left' : 'right' } : null;
        return prev && next && prev.d === next.d && prev.side === next.side ? prev : prev === next ? prev : next;
      });
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(g);
    for (const c of cells()) ro.observe(c);
    const t = setTimeout(read, 400);   // the cards slide into place first
    return () => { ro.disconnect(); clearTimeout(t); };
  }, [rootRef, active, key]);
  if (!hole) return null;
  const fits = hole.d <= 2 * SHORT;
  return {
    marginTop: -hole.d, height: fits ? hole.d - GAP : SHORT, marginBottom: fits ? 0 : hole.d - GAP - SHORT,
    width: 'calc(50% - var(--cx-hub-gap) / 2)', alignSelf: hole.side === 'left' ? 'flex-start' : 'flex-end',
  };
}
