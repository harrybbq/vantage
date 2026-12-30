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

export const ClimbHub = null;
export const ClimbSettings = null;
export const ClimbPaywall = null;
export const ClimbShell = null;
// It has no page of its own to fall back to: if its file cannot be fetched, the Hub shows and it asks next time.
export const ClimbOnboarding = lazy(() => import('./first/FirstEvening').catch(() => ({ default: () => null })));
export const ClimbOverlay = null;
