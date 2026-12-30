/**
 * useDesign — which whole design the app renders: 'classic', 'console' or
 * 'climb' (built on the console, so isConsole is true for it too).
 *
 *   const { design, isConsole, isClimb } = useDesign();
 *   return isConsole ? <ConsoleThing … /> : <ClassicThing … />;
 *
 * Components read it from context; App's Board resolves it once and
 * provides it (useApplyDesign + <DesignProvider>). Outside the provider
 * (sign-in screen, legal pages, Board's load-error screen) it is the
 * no-session answer: resolveDesign(null) — 'classic' until the launch
 * flip in lib/design/design.js.
 *
 * useApplyDesign also writes the design to <html data-design="…">, which
 * is what scopes every console stylesheet (src/design/console/), and in
 * console mode sets the user's accent as --cx-accent / --cx-accent-fill /
 * --cx-on-accent / --cx-accent-tint inline on <html>, derived per theme
 * (consoleAccentVars). In classic mode those properties are removed, so
 * classic's <html> carries nothing new except data-design="classic".
 *
 * KNOWN, ACCEPTED: the owner preview can flash classic → console on load.
 * Two async inputs decide it — useIsOwner (an RPC, cached per tab in
 * sessionStorage, so only a tab's first load flashes) and the cloud copy
 * of S replacing the optimistic local one. It is a preview behind an
 * owner gate; do not chase it. At the launch flip the gate goes away and
 * so does the RPC dependency.
 */
import { createContext, createElement, useContext, useLayoutEffect, useMemo } from 'react';
import { resolveDesign, defaultDesignFor, isConsoleFamily, consoleAccentVars, CONSOLE_ACCENT_PROPS } from '../lib/design/design';
import { lookProps, lookIdFor, LOOK_ALL_PROPS } from '../lib/design/looks';
import { useClimbStyles } from './useClimbStyles';

/** The design when there is no signed-in state to read. */
export const NO_SESSION_DESIGN = resolveDesign(null, { allowConsole: false });

const DesignContext = createContext(NO_SESSION_DESIGN);

/** { design, isConsole, isClimb, isClassic } for the nearest provider. */
export function useDesign() {
  const design = useContext(DesignContext);
  return useMemo(() => ({ design, isConsole: isConsoleFamily(design), isClimb: design === 'climb', isClassic: !isConsoleFamily(design) }), [design]);
}

/** Provide the resolved design to everything below. */
export function DesignProvider({ design, children }) {
  return createElement(DesignContext.Provider, { value: isConsoleFamily(design) ? design : 'classic' }, children);
}

/**
 * Put `design` on <html>. With `accent` + `theme`, console mode also sets
 * the derived accent properties; classic mode removes them. The climb
 * keeps data-design="console" (its shell and components) and adds
 * data-look plus every token of the look (`second` is the person's own top
 * step, if they chose one); leaving it takes them all off, so the console
 * and classic are exactly as they were.
 */
export function applyDesign(design, { accent = null, second = null, theme = 'cream-pro' } = {}) {
  if (typeof document === 'undefined') return;
  const r = document.documentElement;
  const d = isConsoleFamily(design) ? 'console' : 'classic';
  if (r.dataset.design !== d) r.dataset.design = d;
  const vars = design === 'climb' ? lookProps(accent, theme, second) : design === 'console' ? consoleAccentVars(accent, theme) : {};
  for (const k of [...CONSOLE_ACCENT_PROPS, ...LOOK_ALL_PROPS]) if (!(k in vars)) r.style.removeProperty(k);
  for (const k of Object.keys(vars)) r.style.setProperty(k, vars[k]);
  if (design === 'climb') r.dataset.look = second ? 'own' : lookIdFor(accent);
  else delete r.dataset.look;
}

/**
 * Resolve the design for the signed-in board and keep <html> in step.
 * Call once, in App's Board, above any early return:
 *   isOwner  useIsOwner's answer (always false in native builds)
 *   accent   the user's accent hex (SettingsSection currentAccentHex(S))
 *   theme    the effective theme id (resolveEffectiveTheme(S.theme))
 *   createdAt  the account's creation time (session.user.created_at)
 *   second   their own second colour, S.customStep (climb only)
 *   trying   the accent hex of a look being tried until midnight (climb only)
 * Passed in rather than imported, so this module never imports
 * SettingsSection: screen components import useDesign, and SettingsSection
 * imports screen components. Returns the design, or 'wait' for the moment
 * the climb's styles take to arrive. On unmount (sign-out)
 * <html> goes back to the no-session design.
 */
export function useApplyDesign(S, { isOwner = false, accent = null, theme = 'cream-pro', createdAt = null, second = null, trying = null } = {}) {
  // `createdAt` (the session's user.created_at): accounts from the Nov 2026
  // cut-over on default to the console; earlier ones are as they were.
  const wanted = resolveDesign(S, { allowConsole: !!isOwner, defaultDesign: defaultDesignFor(createdAt) });
  // The climb's stylesheet is its own chunk: 'wait' while it is fetched
  // (App shows its loading screen), and the console if it cannot be.
  const design = useClimbStyles(wanted);
  const acc = isConsoleFamily(wanted) ? (wanted === 'climb' && trying) || accent : null;
  const own2 = trying ? null : second;   // a look being tried comes with its own
  useLayoutEffect(() => {
    applyDesign(design === 'wait' ? 'console' : design, { accent: acc, second: own2, theme });
  }, [design, acc, own2, theme]);
  useLayoutEffect(() => () => applyDesign(NO_SESSION_DESIGN), []);
  return design;
}
