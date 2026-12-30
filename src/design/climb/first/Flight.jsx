/**
 * The first flight: seven steps, a day each, drawn the same on the first
 * evening and on the Hub's first week. The heights and the words come
 * from lib/onboarding/firstWeek.js weekSteps; this only draws them.
 *
 *   steps    [{ h, state: 'past'|'now'|'ahead'|'top', open, mark, foot, wide }]
 *            `h` is 0 to 1 of the box. `mark` is what the step says at its
 *            head: a string, or anything drawn.
 *   at       the step `me` stands on; -1 is the ground before the first
 *   me       who is climbing (<Climber/>, or a button that holds one)
 *
 * Decoration: hidden from a screen reader, which is told where you are in
 * a sentence by the page. Only `me` can be something to press.
 */
import Icon from '../../../components/Icon';

export default function Flight({ steps, at = -1, me = null, className = '' }) {
  return (
    <div className={`cf-fl ${className}`}>
      {at < 0 && <div className="cf-ground">{me}</div>}
      {steps.map((s, i) => (
        <div key={i} className={`cf-st is-${s.state}${s.on ? ' is-on' : ''}${s.open ? ' is-open' : ''}${i === at ? ' is-me' : ''}`} style={{ height: `${(s.h * 100).toFixed(2)}%`, ...(s.wide ? { flexGrow: s.wide } : null) }}>
          {i === at && me}
          <span className="cf-st-t" aria-hidden="true">{s.mark}</span>
          <span className="cf-st-f" aria-hidden="true">{s.foot}</span>
        </div>
      ))}
    </div>
  );
}

/** You: your photo, your initial, or a plain figure before you have given a name. */
export function Climber({ profile, size = 18 }) {
  const photo = (profile && profile.photo) || null, name = ((profile && profile.name) || '').trim();
  if (photo) return <img src={photo} alt="" />;
  return name ? <b>{Array.from(name)[0].toUpperCase()}</b> : <Icon name="user" size={size} strokeWidth={2.2} />;
}

/**
 * The honour waiting at the end of seven days in a row ("Consistent",
 * lib/visions log-7), as the logo draws one: a step with a square on it.
 */
export function Honour({ size = 26 }) {
  return (
    <span className="cf-honour" style={{ '--s': `${size}px` }} aria-hidden="true">
      <i><Icon name="calendar-days" size={Math.round(size * 0.56)} strokeWidth={2.2} /></i>
    </span>
  );
}
