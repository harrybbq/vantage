/**
 * Every money component, loaded on demand and only in a build that has
 * Money (lib/money/gate.js MONEY_IN_BUILD). In a store build each of these
 * is null and the files behind them are not in the bundle at all.
 *
 * Render them only when useMoney() is true, inside <Suspense>.
 */
import { lazy } from 'react';
import { MONEY_IN_BUILD } from '../../lib/money/build';

const pick = (load, name) => lazy(() => load().then(m => ({ default: m[name] })));

export const SavingsBoard = MONEY_IN_BUILD ? lazy(() => import('./SavingsBoard')) : null;
export const SubscriptionsManager = MONEY_IN_BUILD ? pick(() => import('./Subscriptions'), 'SubscriptionsManager') : null;
export const SubscriptionsBody = MONEY_IN_BUILD ? pick(() => import('./Subscriptions'), 'SubscriptionsBody') : null;
export const SavingsPotsBody = MONEY_IN_BUILD ? pick(() => import('./SavingsWidgets'), 'SavingsPotsBody') : null;
export const SavingsProjectionBody = MONEY_IN_BUILD ? pick(() => import('./SavingsWidgets'), 'SavingsProjectionBody') : null;
export const PayIndicator = MONEY_IN_BUILD ? lazy(() => import('../pay/PayIndicator')) : null;
export const PayDayFields = MONEY_IN_BUILD ? lazy(() => import('../pay/PayDayFields')) : null;
export const UntilPayWidget = MONEY_IN_BUILD ? lazy(() => import('../../design/console/hub/UntilPayWidget')) : null;
