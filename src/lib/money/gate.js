/**
 * Money is the owner's only (owner, 2026-12-09: "we don't have savings or
 * financial stuff in the public release as that's a lot of
 * responsibility, keep it owner-gated").
 *
 * Money here means what holds a person's finances: savings goals and
 * accounts, subscriptions and bills, pay day, the monthly plan, and the
 * widgets that show them. Coins and Rewards are not money and stay.
 *
 * Two gates, the same pair the Upgrade section uses:
 *   MONEY_IN_BUILD  build time (./build.js). A store build (VITE_NATIVE_BUILD) folds it
 *                   to false and every lazy import behind it is dropped,
 *                   so the binary has none of it (scripts/check-native-
 *                   bundle.mjs checks).
 *   moneyShown      run time: the owner, in a build that has it (./build.js).
 *
 * HIDE, NEVER DELETE. Nothing here, or anywhere it is used, may remove or
 * rewrite money data. An account that already holds some keeps every
 * byte; it is simply not shown, and it is in the data download.
 */
/* MONEY_IN_BUILD and moneyShown live in ./build.js: they read the build's
   environment, which plain Node (the tests) does not have. Everything in
   this file runs anywhere. */

/* The same answer for plain functions (list builders, card data) that
   run inside the old desktop hub's islands, which React context does not
   reach. MoneyProvider sets it on every render. Display only: never use
   it to decide what is stored. */
let shownNow = false;
export const setMoneyNow = v => { shownNow = !!v; };
export const moneyNow = () => shownNow;

/** Hub widget types that show money (the legacy three draw as the Savings card). */
export const MONEY_WIDGETS = Object.freeze(new Set(['prime:savings', 'savings-pots', 'savings-projection', 'subscriptions', 'untilpay']));
export const isMoneyWidget = type => MONEY_WIDGETS.has(type);

/** Honours that can only be earned with savings goals. */
export const MONEY_HONOURS = Object.freeze(new Set(['savings-first', 'savings-goals-3', 'savings-1k', 'savings-10k']));

const filled = v => (Array.isArray(v) ? v.length > 0 : !!(v && typeof v === 'object' && Object.keys(v).length > 0));

/** Does this account hold any money data? (Read only; nothing is changed.) */
export function hasMoneyData(S) {
  if (!S || typeof S !== 'object') return false;
  return filled(S.savings) || filled(S.savingsAccounts) || filled(S.subscriptions)
    || !!(S.pay && S.pay.anchor) || filled(S.projection && S.projection.items);
}
