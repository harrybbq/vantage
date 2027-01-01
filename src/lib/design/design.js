/**
 * The design switch — which whole visual design the app renders.
 *
 *   'classic'  the app as it shipped before the Oct 2026 redesign. It must
 *              keep rendering exactly as it does today: it is the runtime
 *              backup that lets the redesign be abandoned or rolled back
 *              without a revert (git backup: backup/classic-design-2026-10-20).
 *   'console'  the redesign (Direction A "Console, refined" + C's tier
 *              bands and division table). See src/design/console/README.md.
 *
 *   'climb'    "the climb" (chosen by the owner 2026-12-30 from the mock-ups
 *              of the day before). Built on the console's shell, routes and
 *              data: <html> still says data-design="console", plus data-look,
 *              which is what scopes every climb rule. Its screens live in
 *              src/design/climb/; any screen without one shows the console's,
 *              dyed by the look. The console itself is not edited for it, so
 *              switching back shows exactly what was there before.
 *
 * The user's choice is the additive state key `S.design`. Absent or
 * garbage → the default. Nothing here writes state; `withDesign` is the
 * one updater the Settings control uses, and it only ever adds/changes
 * that single key.
 *
 * NEW ACCOUNTS (Nov 2026): accounts created from the cut-over on default
 * to 'console' (defaultDesignFor). Existing accounts are untouched by
 * that: for them everything below still holds.
 *
 * PREVIEW GATE. While DEFAULT_DESIGN is 'classic' the console design is
 * owner-only (a UI gate via useIsOwner — fine for a preview, never an
 * access control). The gate is derived from the default, so the public
 * launch is ONE line: set DEFAULT_DESIGN = 'console'. That both changes
 * what an absent `S.design` means and opens the console to everyone;
 * anyone who explicitly picked 'classic' keeps it.
 *
 * THE CLIMB is an owner preview behind the same gate. CLIMB_FROM opens it
 * to accounts created from that moment (the friends' test); null = nobody
 * but the owner. For those accounts it is also the default.
 *
 * Pure: no DOM, no React. design.test.mjs pins every rule.
 */
import { accentFor, onAccent, parseColor } from './contrast.js';
import { isNewCohort } from '../account/cohort.js';

export const DESIGNS = Object.freeze(['classic', 'console', 'climb']);

/** Flip to 'console' at the public launch — that line is the whole launch. */
export const DEFAULT_DESIGN = 'classic';

/**
 * Accounts created from this ISO time open in the climb. null until the
 * owner starts the friends' test: that is the whole switch.
 */
export const CLIMB_FROM = null;

/** The owner's switch says it was used (design/DesignSwitch.jsx → App). */
export const DESIGN_PICKED_EVENT = 'vantage:design-picked';

/** The console's shell, routes and components: both newer designs. */
export const isConsoleFamily = d => d === 'console' || d === 'climb';

export const isDesign = v => typeof v === 'string' && DESIGNS.includes(v);

/**
 * The default for ONE account: accounts created from the cut-over on
 * (lib/account/cohort.js) open in the console; every earlier account
 * keeps DEFAULT_DESIGN, and with it the owner preview gate. Pass the
 * answer to resolveDesign as `defaultDesign`. Nothing is written: the
 * account's creation time decides it.
 */
export const defaultDesignFor = (createdAt, climbFrom = CLIMB_FROM) => (
  climbFrom && isNewCohort(createdAt, climbFrom) ? 'climb' : isNewCohort(createdAt) ? 'console' : DEFAULT_DESIGN);

/** Whether `defaultDesign` keeps the console behind the owner preview gate. */
export const isConsoleGated = (defaultDesign = DEFAULT_DESIGN) => !isConsoleFamily(isDesign(defaultDesign) ? defaultDesign : 'classic');

/**
 * The design to render for state `S`.
 *   allowConsole   may this viewer see 'console' while it is gated
 *                  (the owner preview: useIsOwner's answer).
 *   defaultDesign  for tests; leave it to the module default otherwise.
 * Always returns one of DESIGNS. A climb this viewer may not see falls
 * back to what they would have had without choosing.
 */
export function resolveDesign(S, { allowConsole = false, defaultDesign = DEFAULT_DESIGN } = {}) {
  const fallback = isDesign(defaultDesign) ? defaultDesign : 'classic';
  const chosen = S && isDesign(S.design) ? S.design : fallback;
  if (chosen === 'climb' && fallback !== 'climb' && !allowConsole) return fallback;
  if (chosen === 'console' && isConsoleGated(fallback) && !allowConsole) return 'classic';
  return chosen;
}

/**
 * The additive state updater for the Settings control:
 *   update(prev => withDesign(prev, 'console'))
 * Returns `prev` itself (no save queued) for an unknown value or no change.
 */
export function withDesign(prev, design) {
  if (!isDesign(design)) return prev;
  const base = prev || {};
  if (base.design === design) return prev;
  return { ...base, design };
}

// ── Accent, derived per theme ───────────────────────────────────────

/**
 * The console surfaces the accent is checked against (tokens.css carries
 * the same values; design.test.mjs keeps them in step). Theme ids stay
 * the legacy `dark-os` / `cream-pro`; cream-pro is drawn as "Paper".
 */
export const CX_SURFACES = Object.freeze({
  'dark-os': Object.freeze({ bg: '#0A120E', s1: '#101A15', s2: '#16221C' }),
  'cream-pro': Object.freeze({ bg: '#F3EBDD', s1: '#FBF6EC', s2: '#F0E7D7' }),
});
const surfacesFor = theme => CX_SURFACES[theme === 'dark-os' ? 'dark-os' : 'cream-pro'];

/**
 * Accent TEXT contrast target per theme. Light: 4.5 (WCAG AA), as Lifts.
 * Dark: 7 — the Direction A table's dark accent text (#3FBF7F) is 7.22:1,
 * a bright accent on near-black; the AA minimum gives a dull #219C5E for
 * the default green. With 7 the default green derives to #2CCE7D.
 */
export const ACCENT_TEXT_MIN = Object.freeze({ 'dark-os': 7, 'cream-pro': 4.5 });

/**
 * The inline custom properties <html> carries in console mode for the
 * user's accent `hex` (their scheme's `em`, or their custom colour):
 *   --cx-accent        accent as TEXT (≥ ACCENT_TEXT_MIN on s1 and s2)
 *   --cx-accent-fill   the fill for primary buttons, checks, bars (≥ 3:1 on s1)
 *   --cx-on-accent     label colour on the fill (≥ 4.5:1 where possible)
 *   --cx-accent-tint   a 12 % (dark) / 9 % (paper) wash of the fill
 * Same method as Lifts accentVars(), against the console surfaces. An
 * unreadable `hex` is treated as the default green.
 */
export function consoleAccentVars(hex, theme) {
  const t = theme === 'dark-os' ? 'dark-os' : 'cream-pro';
  const s = surfacesFor(t);
  const fill = accentFor(parseColor(hex) ? hex : '#1A7A4A', s.s1, 3);
  const min = ACCENT_TEXT_MIN[t];
  const ink = accentFor(accentFor(fill, s.s1, min), s.s2, min);
  const [r, g, b] = parseColor(fill) || [26, 122, 74];
  const tint = `rgba(${r}, ${g}, ${b}, ${t === 'dark-os' ? 0.12 : 0.09})`;
  return {
    '--cx-accent': ink,
    '--cx-accent-fill': fill,
    '--cx-on-accent': onAccent(fill),
    '--cx-accent-tint': tint,
  };
}
export const CONSOLE_ACCENT_PROPS = Object.freeze(['--cx-accent', '--cx-accent-fill', '--cx-on-accent', '--cx-accent-tint']);
