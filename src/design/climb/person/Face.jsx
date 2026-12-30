/**
 * One face, used everywhere: the photo or initials, the prestige step
 * (step.js) at its bottom right corner and the online dot. `size` is the
 * photo's own size at every prestige, so a list keeps one column of faces;
 * the box is a little wider, for the step.
 *
 *   <Face name="Priya Nair" url={…} prestige={2} online size={48} />
 *   <Step prestige={2} size={20} />     the step alone, beside a word
 */
import { stepOn, stepWidth, faceMask, prestigeOf, dotOf, dotAt } from './step';
import './face.css';

export const initials = name => String(name || '?').replace(/^@/, '').split(/\s+/).filter(Boolean).map(w => w[0]).filter((_, i, a) => i === 0 || i === a.length - 1).join('').toUpperCase() || '?';
const HUES = ['#1C6E45', '#2F5CC4', '#B04A12', '#6A49CF', '#0C7078', '#A22F49'];
export const hueOf = name => { let h = 0; for (const ch of String(name || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return HUES[h % HUES.length]; };

/** The gold step with the prestige in it. Nothing at no prestige. */
export function Step({ prestige = 0, size = 20, className = '' }) {
  const p = prestigeOf(prestige);
  if (!p) return null;
  return <span className={`cx-pstep ${className}`} style={{ '--s': `${size}px`, '--w': `${stepWidth(size, p)}px` }} aria-hidden="true">{p}</span>;
}

/** The step on an avatar that already has its own box (the top bar's): the mask for its picture, and the step. */
export const facePic = (size, prestige) => { const m = faceMask(size, prestige); return m ? { maskImage: m, WebkitMaskImage: m, maskSize: '100% 100%', WebkitMaskSize: '100% 100%' } : undefined; };
export const FaceStep = ({ prestige, size }) => <Step prestige={prestige} size={stepOn(size).s} className="is-on" />;

export default function Face({ name = '', url = null, size = 40, prestige = 0, online = false, muted = false, className = '' }) {
  const p = prestigeOf(prestige), { out } = stepOn(size), m = faceMask(size, p, online), dot = dotOf(size), at = dotAt(size);
  return (
    <span className={`cx-face${muted ? ' is-muted' : ''} ${className}`} style={{ width: size + out, height: size, '--f': `${size}px`, '--out': `${out}px` }} role="img" aria-label={`${name}${p ? `, Prestige ${p}` : ''}${online ? ', online' : ''}`}>
      <span className="cx-face-pic" style={m ? { maskImage: m, WebkitMaskImage: m, maskSize: '100% 100%', WebkitMaskSize: '100% 100%' } : undefined}>{url ? <img src={url} alt="" /> : <i style={{ background: muted ? undefined : hueOf(name), fontSize: Math.max(12, Math.round(size * 0.36)) }}>{initials(name)}</i>}</span>
      {online && <span className="cx-face-on" style={{ left: at.x, top: at.y, width: dot, height: dot }} />}
      <FaceStep prestige={p} size={size} />
    </span>
  );
}
