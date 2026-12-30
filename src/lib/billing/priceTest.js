/**
 * The friends' price test (owner, 2026-12-30: "£4.99 a month or £29.99 a
 * year, tested on friends first").
 *
 * Pro isn't on sale anywhere yet. With `on: true` the climb's Pro sheet, on
 * the web only and only for someone without Pro, names the price we are
 * thinking of and asks whether they would keep it at that. Nothing can be
 * bought, no card is asked for, and the sheet says so before the question.
 *
 * This constant is the whole switch. It is the one place in the app a
 * price is written down; everything that sells takes its price from the
 * store product (renewalWording.js).
 *
 * What is kept: one additive key, S.keepAtPrice, saying that they pressed
 * it, at which price and when: '£4.99/£29.99 2027-03-18T18:20:00.000Z'. A
 * string and not an object, so it never counts as somebody's data in the
 * anti-wipe guard (lib/state/meaningful.js). To count them:
 *   select split_part(state->>'keepAtPrice', ' ', 1) as price, count(*)
 *   from user_data where state ? 'keepAtPrice' group by 1;
 */
export const PRICE_TEST = Object.freeze({ on: false, month: '£4.99', year: '£29.99' });

/** "£4.99 a month or £29.99 a year" */
export const priceTestLine = (test = PRICE_TEST) => `${test.month} a month or ${test.year} a year`;

const tag = test => `${test.month}/${test.year}`;
/** Have they already said yes at this price? */
export const saidKeep = (S, test = PRICE_TEST) => !!S && String(S.keepAtPrice || '').startsWith(`${tag(test)} `);

/** The state updater: update(prev => noteKeep(prev, new Date().toISOString())). Pressing twice at one price writes nothing. */
export function noteKeep(prev, at, test = PRICE_TEST) {
  if (!prev || saidKeep(prev, test)) return prev;
  return { ...prev, keepAtPrice: `${tag(test)} ${at}` };
}
