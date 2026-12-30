import { useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';

/**
 * Render a full-screen overlay into the page root.
 *
 * Anything `position: fixed` still obeys the stacking context it was
 * declared in. The hub's side columns are `position: sticky`, which
 * creates one — so a modal opened from the ratings panel or the friends
 * rail had its z-index resolved against its siblings INSIDE that column
 * rather than against the page, and the widget canvas (later in the
 * markup) painted straight over it. No z-index value can win that; a
 * descendant never escapes its ancestor's stacking context. Every page
 * is one too (hub-dark.css gives `.section` z-index 2), which is how a
 * phone's tab bar came to cover Save on a form drawn inside a page.
 *
 * This is the third time that bug has been fixed one component at a
 * time — the chat, then the ratings breakdown, then the self-checks —
 * so it is a component now. Anything that covers the screen should
 * render through here rather than in place, whether or not its current
 * parent happens to be safe today: a panel that gets moved into a
 * sticky column later must not quietly take its modals down with it.
 *
 * ONE FLOOR (2026-12-30). Everything that covers the screen has the same
 * z-index (index.css, "One floor"), so what decides is the order in
 * <body>, and what opened last is last. That holds by itself for an
 * overlay drawn only while it is open, because a portal appends. One that
 * is always there and only shown must say when it opens: useOnTop.
 * Never give an overlay a higher z-index to beat another: that is how
 * Report opened behind the conversation it was opened from.
 */
export default function Overlay({ children }) {
  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}

/** Bring an always-mounted overlay's own element to the end of <body> each time it opens. */
export function useOnTop(ref, open) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!open || !el || el.parentNode !== document.body || el === document.body.lastElementChild) return;
    const held = el.contains(document.activeElement) ? document.activeElement : null;   // moving a node drops its focus
    document.body.appendChild(el);
    if (held) held.focus({ preventScroll: true });
  }, [ref, open]);
}
