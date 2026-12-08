/**
 * Everything a sign-in screen does, without what it looks like.
 *
 * Lifted out of the redesign's ConsoleAuth, call for call, so the phone
 * sign-in screen (components/auth/PhoneSignIn) runs the same flows and
 * the two cannot drift:
 *   - Google and Apple: Supabase redirect on the web, the system browser
 *     on native (nativeOAuth), refusals coming back through
 *     onNativeAuthError
 *   - in sign-up the 13+ / Terms box gates the OAuth buttons too
 *     (oauthBlocked), and a sign-up marks terms accepted pending
 *   - email sign-in bounded by withTimeout(20 s), errors through
 *     friendlyAuthError; "keep me signed in" is vb4_remember
 *   - sign-up needs eight characters; sign-up and reset links come back
 *     to webOrigin(); the reset message is the same whether or not the
 *     address has an account
 *
 * One addition: the button that was tapped is written down before the
 * call (lib/auth/signInMoment), so the app can tell a fresh sign-in from
 * a returning visit and remember the way in for next time.
 */
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { withTimeout, friendlyAuthError } from '../utils/withTimeout';
import { isNativeApp, webOrigin } from '../lib/native/platform';
import { nativeOAuth, onNativeAuthError } from '../lib/native/deepLinks';
import { markTermsAcceptedPending } from '../components/TermsAcceptanceSheet';
import { noteAttempt, clearAttempt } from '../lib/auth/signInMoment';

function store() {
  try { return window.localStorage; } catch { return null; }
}
function readRemember() {
  try { return localStorage.getItem('vb4_remember') !== '0'; } catch { return true; }
}

export function useAuthForm() {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(readRemember);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [capsLock, setCapsLock] = useState(false);

  const switchMode = useCallback(next => { setMode(next); setError(''); setInfo(''); }, []);
  useEffect(() => onNativeAuthError(msg => { clearAttempt(store()); setError(msg); }), []);

  const oauthBlocked = mode === 'signup' && !ageConfirmed;

  async function startOAuth(provider, queryParams) {
    if (oauthBlocked) {
      setError('Please confirm you are 13 or older and agree to the Terms first.');
      return;
    }
    if (mode === 'signup') markTermsAcceptedPending();
    noteAttempt(provider, store());
    if (isNativeApp()) {
      await nativeOAuth(provider, queryParams);
      return;
    }
    const { error: e } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: window.location.origin, ...(queryParams ? { queryParams } : {}) },
    });
    if (e) throw e;
  }

  async function google() {
    setError(''); setInfo('');
    try { await startOAuth('google', { prompt: 'select_account' }); } catch (err) { clearAttempt(store()); setError(err.message || 'Could not start Google sign-in.'); }
  }
  async function apple() {
    setError(''); setInfo('');
    try { await startOAuth('apple'); } catch (err) { clearAttempt(store()); setError(err.message || 'Could not start Apple sign-in.'); }
  }

  async function submit(e) {
    e?.preventDefault?.();
    setError(''); setInfo(''); setLoading(true);
    try {
      if (mode === 'login') {
        noteAttempt('email', store());
        const { error: err } = await withTimeout(supabase.auth.signInWithPassword({ email, password }), 20000);
        if (err) throw err;
        try { localStorage.setItem('vb4_remember', rememberMe ? '1' : '0'); } catch { /* private mode */ }
      } else if (mode === 'signup') {
        if (!ageConfirmed) { setError('Please confirm you are 13 or older.'); setLoading(false); return; }
        if (password.length < 8) { setError('Use a password of at least 8 characters.'); setLoading(false); return; }
        const { error: err } = await withTimeout(
          supabase.auth.signUp({ email, password, options: { emailRedirectTo: webOrigin() } }), 20000,
        );
        if (err) throw err;
        // The confirmation link opens the app signed in: that is the
        // sign-in this attempt belongs to.
        noteAttempt('email', store());
        setInfo('Check your email to confirm your account, then sign in.');
        setMode('login');
      } else {
        const { error: err } = await withTimeout(supabase.auth.resetPasswordForEmail(email, { redirectTo: webOrigin() }), 20000);
        if (err) throw err;
        setInfo('If there is an account for that email, a reset link is on its way.');
        setMode('login');
      }
    } catch (err) {
      if (mode === 'login') clearAttempt(store());
      setError(friendlyAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  return {
    mode, switchMode,
    email, setEmail, password, setPassword,
    rememberMe, setRememberMe, ageConfirmed, setAgeConfirmed,
    loading, error, info, setError, setInfo, capsLock, setCapsLock,
    oauthBlocked, google, apple, submit,
  };
}
