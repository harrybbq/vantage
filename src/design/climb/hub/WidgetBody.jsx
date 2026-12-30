/**
 * What goes inside a widget on the climb's Hub, by type. Only the bodies
 * the climb draws its own way are named here; every other type is the
 * console's own body, wearing the look. Settings are the same S.hubGrid
 * item fields the console writes (picks, blocks), so a card means the same
 * in both designs.
 */
import WidgetBoundary from '../../../components/WidgetBoundary';
import { renderBody as consoleBody } from '../../console/hub/WidgetBody';
import { primeOf, blocksOf } from '../../../lib/hub/primeBlocks';
import { moneyNow } from '../../../lib/money/gate';
import { ratingIsQuiet } from '../../../lib/ratings/quietWeek';
import { getTodayStr } from '../../../utils/helpers';
import TodayWidget from './TodayWidget';
import LeagueWidget from './LeagueWidget';
import FriendsWidget from './FriendsWidget';
import UpNextWidget from './UpNextWidget';
import { NutritionBody, TripBody, VitalsLines, GoalClimbs, CoinsBody, HabitsBody } from './bodies';

/**
 * A section card is a list of blocks someone chose. The climb's food and
 * trip cards each say several of those blocks at once; any other block on
 * the card is still drawn under them, so choosing one always shows it.
 *   leads   the block that makes this the climb's card
 *   says    the blocks it answers (Food's week is counted in the card's head)
 */
const CARDS = {
  nutrition: { leads: 'rings', says: () => ['rings', 'week'] },
  // The budget is on the card. What is saved towards it is the owner's own bar, once a trip has a pot.
  holidays: { leads: 'countdown', says: S => (moneyNow() && (S.holidays || []).some(h => h && h.savingsGoalId) ? ['countdown', 'itinerary'] : ['countdown', 'itinerary', 'budget']) },
};

/** null when the console's card draws it all, else the blocks left over for it. */
export function climbCard(item, S) {
  const card = CARDS[primeOf(item)];
  if (!card) return null;
  const ids = blocksOf(item);
  return ids.includes(card.leads) ? ids.filter(id => !card.says(S).includes(id)) : null;
}

export function renderBody(item, ctx) {
  const { S, update, navigate, userId, hasPro, isMobile, size, onShowCoinToast, friendsHub } = ctx;
  // Laid out at design size and zoomed by the screen scale, as the console's bodies are (screen.css).
  const zoomed = body => (isMobile ? body : <div className="cx-uizoom cx-hub-zoom">{body}</div>);
  const rest = climbCard(item, S);
  if (rest) {
    const lead = primeOf(item) === 'nutrition'
      ? <NutritionBody S={S} userId={userId} navigate={navigate} onPrimeAct={ctx.onPrimeAct} isMobile={isMobile} />
      : <TripBody S={S} navigate={navigate} />;
    if (!rest.length) return zoomed(lead);
    const opts = (item.blocks || []).filter(b => rest.includes(typeof b === 'string' ? b : b && b.id));
    return <div className="cx-hub-more-blocks">{zoomed(lead)}{consoleBody({ ...item, blocks: opts.length ? opts : rest }, ctx)}</div>;
  }
  switch (item.type) {
    case 'today':    return zoomed(<TodayWidget S={S} update={update} navigate={navigate} size={size} isMobile={isMobile} onShowCoinToast={onShowCoinToast} nextId={ctx.nextId} eventShown={ctx.eventShown} />);
    case 'league':   return zoomed(<LeagueWidget navigate={navigate} size={size} isMobile={isMobile} friendsHub={friendsHub} quiet={ratingIsQuiet({ S, createdAt: ctx.createdAt, today: getTodayStr() })} />);
    case 'friends':  return zoomed(<FriendsWidget hub={friendsHub} size={size} isMobile={isMobile} navigate={navigate} />);
    case 'upnext':   return zoomed(<UpNextWidget S={S} navigate={navigate} size={size} tripShown={ctx.tripShown} />);
    case 'coins':    return zoomed(<CoinsBody S={S} navigate={navigate} />);
    case 'vitals':   return zoomed(<VitalsLines S={S} picks={item.picks} navigate={navigate} />);
    case 'goals':    return zoomed(<GoalClimbs S={S} picks={item.picks} navigate={navigate} isMobile={isMobile} hasPro={hasPro} />);
    case 'habits':   return zoomed(<HabitsBody S={S} update={update} navigate={navigate} size={size} isMobile={isMobile} onShowCoinToast={onShowCoinToast} />);
    default:         return consoleBody(item, ctx);
  }
}

export default function WidgetBody(props) {
  return <WidgetBoundary name={props.item.type}>{renderBody(props.item, props.ctx)}</WidgetBoundary>;
}
