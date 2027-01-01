/**
 * Hub card styles, the prestige rewards only you see. The rule and the one
 * write are the shared module's (resolveCardStyle, withCardStyle); a style
 * not reached yet shows its lock on its own sample.
 */
import Icon from '../../../components/Icon';
import { CARD_STYLES, resolveCardStyle, withCardStyle, prestigeName } from '../../../lib/ratings/prestigeRewards';

export default function CardStyles({ S, update }) {
  const current = resolveCardStyle(S), p = Number(S?.prestige) || 0;
  return (
    <div className="cx-ap-styles" role="group" aria-label="Hub card style">
      {CARD_STYLES.map(c => {
        const locked = c.at > p, on = current === c.id;
        return (
          <button key={c.id} type="button" aria-pressed={on} disabled={locked} className={on ? 'is-on' : ''} onClick={() => update(prev => withCardStyle(prev, c.id))}>
            <span className="cx-hub-cs-swatch" data-cx-card={c.id} aria-hidden="true">{locked && <Icon name="lock" size={14} strokeWidth={2} />}</span>
            <span><b>{c.name}</b><small>{locked ? prestigeName(c.at) : on ? 'In use' : c.desc}</small></span>
          </button>
        );
      })}
    </div>
  );
}
