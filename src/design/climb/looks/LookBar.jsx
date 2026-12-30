/**
 * The strip at the foot of the window that says something about the look
 * being worn. One of two things, never both:
 *
 *   Trying    "Trying Crimson, until midnight", with the way back and, when
 *             it can be kept, "Keep it"
 *   New here  the first time someone with an accent opens the climb: that
 *             accent used to colour a few buttons and now dyes every page,
 *             so the strip says so once and offers Forest Green
 *
 * It is joined to the top of the tab bar on a phone and to the foot of the
 * window on a desktop. While it is up <html> carries data-look-bar and its
 * height (--cx-bar-h), and looks.css moves everything else that docks down
 * there (undo, the lifts bar, "Add to Home Screen", the save pill) and the
 * page's own last row clear of it. Sheets, notices and the cookie notice
 * are all above it.
 */
import { useLayoutEffect, useRef } from 'react';
import { lookVars } from '../../../lib/design/looks';
import { tryLook } from '../../../lib/design/tryLook';
import { requestPaywall } from '../../../lib/paywallBus';
import { useLooks, OWN, nameOf } from './useLooks';
import { useLooksMet, metLooks } from './met';

function useBarHeight(on) {
  const box = useRef(null);
  useLayoutEffect(() => {
    const el = box.current, r = document.documentElement;
    if (!on || !el) return undefined;
    const apply = () => r.style.setProperty('--cx-bar-h', `${Math.ceil(el.offsetHeight)}px`);
    apply();
    r.dataset.lookBar = '';
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(apply) : null;
    ro?.observe(el);
    return () => { ro?.disconnect(); delete r.dataset.lookBar; r.style.removeProperty('--cx-bar-h'); };
  }, [on]);
  return box;
}

export default function LookBar({ S, update, isMobile, quiet = false }) {
  const { own, trying, accessOf, wear } = useLooks(S, update);
  const met = useLooksMet();
  const mode = trying ? 'trying' : !quiet && !met && own !== 'green' ? 'new' : null;
  const box = useBarHeight(mode);
  if (!mode) return null;
  const mine = own === OWN ? 'your own pair' : nameOf(own), at = isMobile ? 'at-phone' : 'at-desk';

  if (mode === 'new') return (
    <div ref={box} className={`cx-lookbar is-new ${at}`} role="region" aria-label="Your look" data-testid="cx-look-met">
      <p><b>{own === OWN ? 'Your colour is a whole look now' : `${nameOf(own)} is a whole look now`}</b><small>It used to colour the buttons. Now it dyes every page. Change it any time in Settings, Appearance.</small></p>
      <div>
        <button type="button" className="is-back" onClick={async () => { await wear('green'); }} data-testid="cx-met-green">Use Forest Green</button>
        <button type="button" className="is-keep" onClick={metLooks} data-testid="cx-met-keep">Keep {own === OWN ? 'mine' : nameOf(own)}</button>
      </div>
    </div>
  );

  const a = accessOf(trying.id), name = nameOf(trying.id), d = lookVars(trying.id, 'dark-os');
  return (
    <div ref={box} className={`cx-lookbar ${at}`} role="region" aria-label={`Trying ${name}`} data-testid="cx-try-bar">
      {!isMobile && <span className="cx-lookbar-steps" aria-hidden="true">{['--cx-climb', '--cx-ahead', '--cx-step'].map((k, i) => <i key={k} style={{ background: d[k], height: 14 + i * 9 }} />)}</span>}
      <p><b>Trying {name}</b><small>{isMobile ? (a.at && a.locked ? `Until midnight. Yours at Prestige ${a.at}` : 'Until midnight') : `Until midnight. ${a.at && a.locked ? `Yours to keep at Prestige ${a.at}.` : 'Nothing is saved or charged.'}`}</small></p>
      <div>
        <button type="button" className="is-back" onClick={() => tryLook(null)} aria-label={`Go back to ${mine}`} data-testid="cx-try-back">{isMobile ? 'Go back' : `Go back to ${mine}`}</button>
        {!a.locked && <button type="button" className="is-keep" onClick={() => wear(trying.id)} data-testid="cx-try-keep">Keep it</button>}
        {a.locked && a.by === 'pro' && <button type="button" className="is-keep" onClick={() => requestPaywall(`look:${trying.id}`)} data-testid="cx-try-keep">{isMobile ? 'Keep it' : 'Keep it with Pro'}</button>}
      </div>
    </div>
  );
}
