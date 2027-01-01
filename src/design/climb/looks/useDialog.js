/**
 * What a full-window dialog of the climb needs from the keyboard: focus
 * goes in and stays in, Escape closes, and focus goes back to where it
 * was. The bottom and side sheets have their own (console/ui Sheet); this
 * is for the two that are not sheets: a look opened large, and Pro on a
 * wide screen.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

export function useDialog(onClose, onKey = null) {
  const box = useRef(null), close = useRef(onClose), extra = useRef(onKey);
  close.current = onClose; extra.current = onKey;
  useLayoutEffect(() => {
    const before = document.activeElement;
    box.current?.focus({ preventScroll: true });
    return () => { if (before && typeof before.focus === 'function' && document.contains(before)) before.focus({ preventScroll: true }); };
  }, []);
  useEffect(() => {
    const key = e => {
      // a question or a sheet opened over this one has the keyboard
      if (!box.current || (document.activeElement && document.activeElement !== document.body && !box.current.contains(document.activeElement))) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close.current?.(); return; }
      if (e.key !== 'Tab') { extra.current?.(e); return; }
      const items = [...box.current.querySelectorAll(FOCUSABLE)].filter(x => x.offsetParent !== null);
      if (!items.length) { e.preventDefault(); return; }
      const first = items[0], last = items[items.length - 1], at = document.activeElement;
      if (e.shiftKey && (at === first || at === box.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', key, true);
    return () => document.removeEventListener('keydown', key, true);
  }, []);
  return box;
}
