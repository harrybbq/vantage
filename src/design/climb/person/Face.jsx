/**
 * One face, used everywhere: the photo or initials, the prestige step
 * (step.js) at its bottom right corner and the online dot. `size` is the
 * photo's own size at every prestige, so a list keeps one column of faces;
 * the box is a little wider, for the step.
 *
 *   <Face name="Priya Nair" url={…} prestige={2} online size={48} />
 *   <Step prestige={2} size={20} />     the step alone, beside a word
 */
import { stepOn, stepWidth, footOf, faceMask, prestigeOf, dotOf, dotAt } from './step';
import { stepFinish } from './finish';
import './face.css';

export const initials = name => String(name || '?').replace(/^@/, '').split(/\s+/).filter(Boolean).map(w => w[0]).filter((_, i, a) => i === 0 || i === a.length - 1).join('').toUpperCase() || '?';
const HUES = ['#1C6E45', '#2F5CC4', '#B04A12', '#6A49CF', '#0C7078', '#A22F49'];
export const hueOf = name => { let h = 0; for (const ch of String(name || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return HUES[h % HUES.length]; };

/** The step's sizes as the custom properties face.css draws it from. */
export function stepVars(size, prestige) {
  const p = prestigeOf(prestige), f = footOf(size, p);
  return { '--s': `${size}px`, '--w': `${stepWidth(size, p)}px`, '--fw': `${f.w}px`, '--fh': `${f.h}px` };
}

/** The gold step with the prestige in it. Nothing at no prestige. */
export function Step({ prestige = 0, size = 20, className = '' }) {
  const p = prestigeOf(prestige);
  if (!p) return null;
  return <span className={['cx-pstep', stepFinish(p), className].filter(Boolean).join(' ')} style={stepVars(size, p)} aria-hidden="true">{p}</span>;
}

const masked = m => (m ? { maskImage: m, WebkitMaskImage: m, maskSize: '100% 100%', WebkitMaskSize: '100% 100%' } : undefined);

export default function Face({ name = '', url = null, size = 40, prestige = 0, online = false, muted = false, className = '' }) {
  const p = prestigeOf(prestige), { s, out } = stepOn(size), dot = dotOf(size), at = dotAt(size);
  return (
    <span className={`cx-face${muted ? ' is-muted' : ''} ${className}`} style={{ width: size + out, height: size, '--f': `${size}px`, '--out': `${out}px` }} role="img" aria-label={`${name}${p ? `, Prestige ${p}` : ''}${online ? ', online' : ''}`}>
      <span className="cx-face-pic" style={masked(faceMask(size, p, online))}>{url ? <img src={url} alt="" /> : <i style={{ background: muted ? undefined : hueOf(name), fontSize: Math.max(12, Math.round(size * 0.36)) }}>{initials(name)}</i>}</span>
      {online && <span className="cx-face-on" style={{ left: at.x, top: at.y, width: dot, height: dot }} />}
      <Step prestige={p} size={s} className="is-on" />
    </span>
  );
}
