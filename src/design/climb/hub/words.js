/**
 * The climb's one word a thing (README rule 9) over the console's widget
 * catalogue: Goals and Trips, never Achievements and Holidays. Types, ids
 * and stored titles are the console's; only what is written changes.
 */
import { primeOf } from '../../../lib/hub/primeBlocks';
import { metaOf } from '../../console/hub/catalogue';

const PRIME = { achievements: 'Goals', holidays: 'Trips' };
const TYPE = { holidays: 'Trips' };

export const primeName = (key, name) => PRIME[key] || name;

/** { title, icon } for a stored item, in the climb's words. */
export function climbMeta(item) {
  const m = metaOf(item), pk = primeOf(item);
  if (pk && PRIME[pk]) return { ...m, title: item.title ? `${PRIME[pk]} · ${item.title}` : PRIME[pk] };
  return TYPE[item && item.type] ? { ...m, title: TYPE[item.type] } : m;
}

/** What each of the Hub's own widgets shows here, for the Add sheet. */
export const BLURB = {
  today: 'What is left to tick, and your week beside it',
  league: 'You against your friends: prestige first, then rating',
  friends: 'Who is online, requests and unread messages',
  upnext: 'The next things on your calendar',
  coins: 'Your balance, the last 7 days and the next reward',
  untilpay: 'Subscriptions still to come out before your next pay',
};
