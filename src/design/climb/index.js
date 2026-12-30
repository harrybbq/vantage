/**
 * The climb's screens. App.jsx mounts each beside the console's; null means
 * the console's screen shows, dyed by the look (README.md).
 *
 *   ClimbHub         the Hub (SectionProps)
 *   ClimbSettings    Settings (SectionProps)
 *   ClimbPaywall     the Pro sheet (ConsolePaywall's props)
 *   ClimbShell       the sidebar, top bar and tab bar (ConsoleShell's props)
 *   ClimbOnboarding  the first evening (Onboarding's props, plus navigate,
 *                    onShowCoinToast and createdAt)
 *   ClimbOverlay     what sits over any page: the bar while a look is tried
 *
 * All lazy, so nobody else downloads them.
 */
import { lazy } from 'react';

// These sit outside the pages' own error boundaries, so a file that cannot be
// fetched (a deploy while the app is open, a train tunnel) must not take the
// app with it: the bars and the Pro sheet fall back to the console's, and
// the strip is simply not there.
export const ClimbHub = lazy(() => import('./hub/ClimbHub'));
export const ClimbSettings = lazy(() => import('./looks/ClimbSettings'));
export const ClimbPaywall = lazy(() => import('./looks/ProSheet').catch(() => import('../console/sweep/ConsolePaywall')));
export const ClimbShell = lazy(() => import('./shell/ClimbShell').catch(() => import('../console/shell/ConsoleShell')));
// It has no page of its own to fall back to: if its file cannot be fetched, the Hub shows and it asks next time.
export const ClimbOnboarding = lazy(() => import('./first/FirstEvening').catch(() => ({ default: () => null })));
export const ClimbOverlay = lazy(() => import('./looks/ClimbOverlay').catch(() => ({ default: () => null })));
