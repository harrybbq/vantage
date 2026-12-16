/**
 * Is Money in this build at all? (lib/money/gate.js has the why.)
 *
 * A store build (`npm run cap:*` sets VITE_NATIVE_BUILD) folds this to
 * false, and every lazy import behind it is dropped with its module graph:
 * components/savings/lazy.js, the money modals, the on-open automations.
 * The expression must be the literal `import.meta.env.VITE_…` for Vite to
 * substitute it (lib/native/ownerSurfaces.js explains). Browser only: plain
 * Node has no import.meta.env, so no Node-tested module may import this.
 */
export const MONEY_IN_BUILD = import.meta.env.VITE_NATIVE_BUILD !== 'true';

/** The owner, in a build that has Money. */
export const moneyShown = isOwner => MONEY_IN_BUILD && !!isOwner;
