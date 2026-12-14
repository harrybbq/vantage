/**
 * Whether this account may see Money (lib/money/gate.js), for components
 * that are not handed isOwner. App provides it once, from useIsOwner.
 *
 * Outside a provider the answer is no. The owner's answer arrives a
 * moment after load (an RPC, cached for the session): until then Money is
 * hidden, never written. No code may write or prune money data on the
 * strength of this value.
 */
import { createContext, createElement, useContext } from 'react';
import { setMoneyNow } from './gate.js';
import { MONEY_IN_BUILD } from './build.js';

const Ctx = createContext(false);

export function MoneyProvider({ isOwner, children }) {
  const value = MONEY_IN_BUILD && !!isOwner;
  setMoneyNow(value);
  return createElement(Ctx.Provider, { value }, children);
}

export const useMoney = () => useContext(Ctx);
