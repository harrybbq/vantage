/**
 * Asking a question (mockup "The Hub and the Old Seams", Pop-ups, owner's
 * pick 2026-12-09: one pattern, a section at a time).
 *
 *   if (!(await ask({ title: 'Block Maya?', body: '…', yes: 'Block', danger: true }))) return;
 *
 * In the new design every question is the same sheet from the bottom: a
 * plain title, one or two lines, and two buttons with the safe one first.
 * A destructive choice is outlined in red and says what it does. Tapping
 * outside is always "not now". The sheet is drawn by AskHost
 * (design/console/AskHost.jsx), mounted once by App.
 *
 * Classic is untouched: there, and anywhere no host is mounted, it is the
 * browser's own box with classic's own words (`classic`, when the new
 * copy differs), exactly as before.
 *
 * Callable from anywhere, plain functions included, the way
 * window.confirm was; it resolves true or false and never rejects.
 */
let host = null;

/** AskHost registers itself; returns the unregister. */
export function setAskHost(fn) {
  host = fn;
  return () => { if (host === fn) host = null; };
}

export const inConsole = () => typeof document !== 'undefined' && document.documentElement.dataset.design === 'console';

export function ask(q) {
  const opts = typeof q === 'string' ? { title: q } : (q || {});
  if (host && inConsole()) {
    try { return Promise.resolve(host(opts)).then(Boolean, () => false); } catch { return Promise.resolve(false); }
  }
  const text = opts.classic || [opts.title, opts.body].filter(Boolean).join('\n\n');
  try { return Promise.resolve(!!window.confirm(text)); } catch { return Promise.resolve(false); }
}
