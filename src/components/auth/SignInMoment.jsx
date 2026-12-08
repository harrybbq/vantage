/**
 * The moment after a sign-in on a phone (mockup "Sign-in on a Phone",
 * option 1 "Climb", owner's pick 2026-12-08).
 *
 * The logo builds itself in the middle of the screen: the arm, a step,
 * then the burgundy top step lands. Then the tile opens into the app.
 *
 * It covers the screen while the account's data loads, so it doubles as
 * the wait: the build takes about a second, and the tile opens as soon
 * after that as `ready` says the app is there, or at MAX_WAIT_MS if it
 * never does (a gate page, a slow connection). It never holds the app
 * back: the app is mounting underneath the whole time.
 *
 * Plays once, for a fresh sign-in only (lib/auth/signInMoment decides),
 * and not at all under reduced motion. Nothing here is stored.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LOGO } from '../Logo';
import './signin-moment.css';

const BUILD_MS = 1150;      // the last piece has landed and had a beat
const OPEN_MS = 520;        // the tile opens and the cover fades
const MAX_WAIT_MS = 3600;   // open anyway: the cover must never be the thing in the way

// The logo in three pieces, so each can arrive on its own. Together they
// draw the same outline as components/Logo.
const ARM = 'M8.74 14.07Q8 12 10.2 12L18.8 12Q21 12 21.74 14.07L30.26 37.93Q31 40 33.2 40L33.8 40Q36 40 36 42.2L36 51.8Q36 54 33.8 54L25.2 54Q23 54 22.26 51.93Z';

export default function SignInMoment({ ready = false, onDone }) {
  const [built, setBuilt] = useState(false);
  const [late, setLate] = useState(false);
  const [opening, setOpening] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const a = setTimeout(() => setBuilt(true), BUILD_MS);
    const b = setTimeout(() => setLate(true), MAX_WAIT_MS);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);

  useEffect(() => {
    if (!built || !(ready || late) || opening) return undefined;
    setOpening(true);
    const t = setTimeout(() => done.current?.(), OPEN_MS);
    return () => clearTimeout(t);
  // `opening` flips inside this effect; listing it would cancel the timer it just set
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [built, ready, late]);

  return createPortal(
    <div className={`sim${opening ? ' is-opening' : ''}`} data-testid="signin-moment">
      <span className="sim-sr" role="status">Signed in</span>
      <div className="sim-tile" aria-hidden="true">
        <svg viewBox="0 0 64 64">
          <g transform="translate(1.5 -1)">
            <path className="sim-arm" d={ARM} fill={LOGO.v} />
            <rect className="sim-s1" x="31" y="26" width="13" height="14" rx="2.2" fill={LOGO.v} />
            <rect className="sim-s2" x="40" y="12" width="13" height="14" rx="2.2" fill={LOGO.step} />
          </g>
        </svg>
      </div>
    </div>,
    document.body,
  );
}
