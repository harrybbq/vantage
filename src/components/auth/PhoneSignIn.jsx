/**
 * Sign-in on a phone (mockup "Sign-in on a Phone", options A and C,
 * owner's pick 2026-12-08). Shown to every signed-out visitor on a phone,
 * whichever design their account uses afterwards: before sign-in there
 * is no account to ask. Desktop keeps AuthScreen.
 *
 *   Brand first   the logo and one line about the app on top, three ways
 *                 in below. Email is a second step, in a sheet, so the
 *                 first screen has no fields at all.
 *   Welcome back  once this phone has signed in before, the one way it
 *                 used last time; "Use another way" opens the rest.
 *
 * Every flow is useAuthForm's, the same as the redesign's sign-in
 * screen: Google and Apple (web and native), the 13+ / Terms box that
 * gates all sign-up, email sign-in and sign-up, reset, "keep me signed
 * in", the invite-only note, and the four legal links the stores ask
 * for. This file is only where those sit on a phone.
 *
 * It carries its own colours (phone-signin.css): it is drawn before any
 * theme or design is known, and it is the logo's cream and green that
 * it is built around.
 */
import { useEffect, useRef, useState } from 'react';
import Logo, { LOGO } from '../Logo';
import { useAuthForm } from '../../hooks/useAuthForm';
import { readLast, METHOD_LABEL } from '../../lib/auth/signInMoment';
import './phone-signin.css';

function GoogleGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.79 2.72v2.26h2.9c1.7-1.56 2.69-3.86 2.69-6.62Z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.81 5.96-2.18l-2.9-2.26c-.8.54-1.83.86-3.06.86-2.35 0-4.34-1.58-5.05-3.71H.96v2.33A9 9 0 0 0 9 18Z" />
      <path fill="#FBBC05" d="M3.95 10.71A5.41 5.41 0 0 1 3.66 9c0-.6.1-1.17.29-1.71V4.96H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.04l2.99-2.33Z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.51.45 3.44 1.35l2.58-2.58A8.94 8.94 0 0 0 9 0 9 9 0 0 0 .96 4.96l2.99 2.33C4.66 5.16 6.65 3.58 9 3.58Z" />
    </svg>
  );
}
function AppleGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path fill="currentColor" d="M14.04 9.56c-.02-2.04 1.67-3.02 1.74-3.07-.95-1.39-2.42-1.58-2.95-1.6-1.26-.13-2.45.74-3.09.74-.65 0-1.63-.72-2.68-.7-1.38.02-2.65.8-3.36 2.04-1.43 2.48-.37 6.15 1.03 8.16.68.98 1.5 2.09 2.56 2.05 1.03-.04 1.42-.66 2.66-.66 1.24 0 1.59.66 2.68.64 1.11-.02 1.81-1 2.49-1.98.78-1.14 1.11-2.24 1.13-2.3-.02-.01-2.18-.83-2.21-3.32ZM12.05 3.7c.56-.69.95-1.64.84-2.59-.81.03-1.81.54-2.4 1.22-.52.6-.99 1.57-.87 2.49.91.07 1.85-.46 2.43-1.12Z" />
    </svg>
  );
}

const SHEET_TITLE = { login: 'Sign in with email', signup: 'Create your account', reset: 'Reset your password' };
const SUBMIT = { login: 'Sign in', signup: 'Create account', reset: 'Send reset link' };

function lastMethod() {
  try { return readLast(window.localStorage); } catch { return null; }
}

export default function PhoneSignIn({ onOpenLegal, webInviteOnly = false }) {
  const f = useAuthForm();
  const { mode, switchMode, loading, error, info, oauthBlocked } = f;
  // Read once: the answer must not change under someone mid-screen.
  const [last] = useState(lastMethod);
  const [allWays, setAllWays] = useState(false);
  const [sheet, setSheet] = useState(false);
  const emailRef = useRef(null);
  const openerRef = useRef(null);

  const welcome = !!last && mode === 'login' && !allWays;

  function openSheet(e) {
    openerRef.current = e?.currentTarget || null;
    setSheet(true);
  }
  function closeSheet() {
    setSheet(false);
    // A reset that was opened from the sheet goes back to sign-in with it.
    if (mode === 'reset') switchMode('login');
    openerRef.current?.focus?.();
  }
  useEffect(() => { if (sheet) emailRef.current?.focus({ preventScroll: true }); }, [sheet]);
  useEffect(() => {
    if (!sheet) return undefined;
    const onKey = e => { if (e.key === 'Escape') closeSheet(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  // closeSheet reads state that this effect already re-runs for
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet, mode]);

  const banners = (
    <>
      {error && <div className="psi-banner is-error" role="alert" aria-live="assertive">{error}</div>}
      {info && <div className="psi-banner is-info" role="status" aria-live="polite">{info}</div>}
    </>
  );
  const signup = mode === 'signup';
  const way = (kind, primary = false) => {
    if (kind === 'google') {
      return (
        <button type="button" key="google" className={`psi-btn${primary ? ' is-white' : ''}`} onClick={f.google} disabled={loading || oauthBlocked} data-way="google">
          <GoogleGlyph /><span>{signup ? 'Sign up with Google' : 'Continue with Google'}</span>
        </button>
      );
    }
    if (kind === 'apple') {
      return (
        <button type="button" key="apple" className="psi-btn is-white" onClick={f.apple} disabled={loading || oauthBlocked} data-way="apple">
          <AppleGlyph /><span>{signup ? 'Sign up with Apple' : 'Continue with Apple'}</span>
        </button>
      );
    }
    return (
      <button type="button" key="email" className={`psi-btn${primary ? ' is-white' : ' is-cream'}`} onClick={openSheet} disabled={loading || oauthBlocked} data-way="email">
        <span>{signup ? 'Sign up with email' : 'Continue with email'}</span>
      </button>
    );
  };
  const legal = (
    <footer className="psi-legal">
      <span>
        <button type="button" onClick={() => onOpenLegal?.('privacy')}>Privacy</button>
        <button type="button" onClick={() => onOpenLegal?.('terms')}>Terms</button>
        <button type="button" onClick={() => onOpenLegal?.('support')}>Support</button>
        <button type="button" onClick={() => onOpenLegal?.('delete-account')}>Delete account</button>
      </span>
      <span>Data stored in Switzerland</span>
    </footer>
  );

  return (
    <div className={`psi${welcome ? ' is-welcome' : ''}`} data-testid="phone-signin">
      {welcome ? (
        <main className="psi-mid">
          <Logo tile size={76} role="img" aria-label="Vantage" aria-hidden={undefined} />
          <h1 className="psi-h">Welcome back</h1>
          <p className="psi-sub">Last time on this phone you used {METHOD_LABEL[last]}.</p>
          {webInviteOnly && <p className="psi-sub">The full app is on iPhone and Android. Web access is by invitation.</p>}
          {!sheet && banners}
          {way(last, true)}
          <button type="button" className="psi-link" onClick={() => setAllWays(true)}>Use another way</button>
        </main>
      ) : (
        <>
          <header className="psi-top">
            <Logo size={64} c={LOGO.v} c2={LOGO.step} role="img" aria-label="Vantage logo" aria-hidden={undefined} />
            <h1 className="psi-word">Vantage</h1>
            <p className="psi-line">Your goals, habits, food, trips and health in one place.</p>
          </header>
          <main className="psi-bot">
            {webInviteOnly && <p className="psi-sub">The full app is on iPhone and Android. Web access is by invitation.</p>}
            {!sheet && banners}
            {signup && (
              <label className="psi-terms">
                <input type="checkbox" checked={f.ageConfirmed} onChange={e => f.setAgeConfirmed(e.target.checked)} />
                <span>
                  I am 13 or older and agree to the{' '}
                  <button type="button" className="psi-link" onClick={e => { e.preventDefault(); onOpenLegal?.('terms'); }}>Terms of Service</button>
                  {' '}and{' '}
                  <button type="button" className="psi-link" onClick={e => { e.preventDefault(); onOpenLegal?.('privacy'); }}>Privacy Policy</button>
                </span>
              </label>
            )}
            {oauthBlocked && <p className="psi-hint">Tick the box above to create an account.</p>}
            {way('google')}
            {way('apple')}
            {way('email')}
            <p className="psi-switch">
              {signup
                ? <>Already have an account? <button type="button" className="psi-link" onClick={() => switchMode('login')}>Sign in</button></>
                : <>New here? <button type="button" className="psi-link" onClick={() => switchMode('signup')}>Create an account</button></>}
            </p>
          </main>
        </>
      )}
      {legal}

      {sheet && (
        <div className="psi-scrim" onClick={e => { if (e.target === e.currentTarget) closeSheet(); }}>
          <form className="psi-sheet" role="dialog" aria-modal="true" aria-labelledby="psi-sheet-title" onSubmit={f.submit} noValidate>
            <div className="psi-sheet-head">
              <h2 id="psi-sheet-title">{SHEET_TITLE[mode]}</h2>
              <button type="button" className="psi-link" onClick={closeSheet}>Close</button>
            </div>
            {mode === 'reset' && <p className="psi-sub">We&rsquo;ll email you a link to set a new one.</p>}
            {banners}
            <div className="psi-field">
              <label htmlFor="psi-email">Email</label>
              <input
                ref={emailRef} id="psi-email" name="email" type="email" inputMode="email"
                autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username"
                placeholder="you@example.com" value={f.email} onChange={e => f.setEmail(e.target.value)} required
              />
            </div>
            {mode !== 'reset' && (
              <div className="psi-field">
                <div className="psi-pwrow">
                  <label htmlFor="psi-pw">Password</label>
                  {mode === 'login' && <button type="button" className="psi-link" onClick={() => switchMode('reset')}>Forgot password?</button>}
                </div>
                <input
                  id="psi-pw" name="password" type="password"
                  autoComplete={signup ? 'new-password' : 'current-password'}
                  value={f.password} onChange={e => f.setPassword(e.target.value)}
                  onKeyDown={e => f.setCapsLock(e.getModifierState?.('CapsLock') ?? false)}
                  onBlur={() => f.setCapsLock(false)} required
                />
                {f.capsLock && <span className="psi-hint">Caps Lock is on</span>}
                {signup && <span className="psi-hint">At least 8 characters.</span>}
              </div>
            )}
            {mode === 'login' && (
              <label className="psi-check">
                <input type="checkbox" checked={f.rememberMe} onChange={e => f.setRememberMe(e.target.checked)} />
                <span>Keep me signed in on this device</span>
              </label>
            )}
            <button type="submit" className="psi-btn is-cream" disabled={loading}>{loading ? 'Please wait…' : SUBMIT[mode]}</button>
            {mode === 'reset' && <button type="button" className="psi-link psi-center" onClick={() => switchMode('login')}>Back to sign in</button>}
          </form>
        </div>
      )}
    </div>
  );
}
