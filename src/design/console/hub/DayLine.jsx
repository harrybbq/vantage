/**
 * The Hub's day line (mockup "The Hub and the Old Seams", Hub B): one row
 * of chips about today, built from the widgets you have (lib/hub/dayLine.js).
 * A chip jumps to its widget; the rating chip opens the rating card.
 *
 * The rating chip stands on its own at the end of the row and never
 * scrolls: on a phone the other chips can be wider than the screen, and
 * they scroll under a fade instead of pushing the rating off the edge.
 */
import Icon from '../../../components/Icon';

function Chip({ c, onChip }) {
  return (
    <button type="button" onClick={() => onChip?.(c)} aria-label={c.label} data-testid={`cx-day-${c.key}`}
            className={`cx-hub-daychip${c.tone ? ` is-${c.tone}` : ''}${c.key === 'rating' ? ' is-rating' : ''}`}>
      {c.tone === 'done' && <Icon name="check" size={14} strokeWidth={2.25} />}
      {c.key === 'rating' && c.prestige > 0 && <span className="cx-gold" aria-hidden="true">◆</span>}
      <span>{c.text}</span>
      {c.key === 'rating' && <Icon name="chevron-right" size={14} strokeWidth={2} />}
    </button>
  );
}

export default function DayLine({ chips = [], onChip }) {
  if (!chips.length) return null;
  const rating = chips.find(c => c.key === 'rating');
  const rest = chips.filter(c => c !== rating);
  return (
    <div className="cx-hub-day" role="group" aria-label="Today at a glance" data-testid="cx-hub-day">
      {rest.length > 0 && (
        <div className="cx-hub-day-scroll">
          {rest.map(c => <Chip key={c.key} c={c} onChip={onChip} />)}
        </div>
      )}
      {rating && <Chip c={rating} onChip={onChip} />}
    </div>
  );
}
