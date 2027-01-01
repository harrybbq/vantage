/**
 * VitalsHistoryCard — line chart + recent-entries table for the daily
 * vitals log (S.vitalsLog, written by the mobile Vitals widget).
 *
 * One metric plotted at a time (Weight / Sleep / Rest HR) over a
 * selectable range (7D / 30D / All). Single series → no legend; the
 * controls row names what's plotted. Crosshair + tooltip on hover,
 * endpoint direct-labeled, and the table below keeps every value
 * reachable without hovering. Line/marks wear the theme accent
 * (var(--em)); all text wears text tokens.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { webOrigin } from '../lib/native/platform';
import { parseHealthExport, applyHealthImport } from '../lib/appleHealth';
import { syncWhoop } from '../lib/whoopClient';
import { syncOura, disconnectWearable } from '../lib/ouraClient';
import { requestConsent } from '../lib/consent/request';
import { PAUSED_MESSAGE } from '../lib/native/paused';
import { startWearableConnect } from '../lib/native/deepLinks';
import { takeWearableResult, onWearableResult, browserHint } from '../lib/native/wearableConnect';
import { wearableConnectAvailable } from '../lib/native/wearableGate';
import { connectResultMessage, showWearablePanel } from '../lib/wearables/access';
import WearableDataDelete from './wearables/WearableDataDelete';
import WearableAccessNote from './wearables/WearableAccessNote';
import { recoveryProvider, recoveryName } from '../lib/vitals/recoverySource';

// Health data is special-category (UK GDPR Art. 9): every route that
// starts a new source of it asks for explicit consent first. Data that
// is already here is never hidden — only new collection waits on a yes.
const NEEDS_HEALTH_CONSENT = 'Connecting health data needs your consent — nothing was changed.';

const METRICS = [
  { key: 'weight', label: 'Weight',  unit: 'kg',  src: 'vitals' },
  { key: 'sleep',  label: 'Sleep',   unit: 'h',   src: 'vitals' },
  { key: 'rhr',    label: 'Rest HR', unit: 'bpm', src: 'vitals' },
  // WHOOP-fed metrics (whoop-sync writes them into vitalsLog). These get
  // their OWN row, shown only to users with WHOOP connected (or with
  // historical WHOOP data) — otherwise seven chips crush together in the
  // Track column and Strain/Burn become unreadable and hard to tap.
  { key: 'hrv',      label: 'HRV',      unit: 'ms',   src: 'whoop' },
  { key: 'recovery', label: 'Recovery', unit: '%',    src: 'whoop' },
  { key: 'strain',   label: 'Strain',   unit: '',     src: 'whoop' },
  { key: 'burnKcal', label: 'Burn',     unit: 'kcal', src: 'whoop' },
  // Macro % history — written by NutritionSection into S.macroHistory
  // as "% of goal hit" per day (survives later goal changes).
  { key: 'cal',  label: 'Cal %',     unit: '%', src: 'macro' },
  { key: 'pro',  label: 'Protein %', unit: '%', src: 'macro' },
  { key: 'carb', label: 'Carbs %',   unit: '%', src: 'macro' },
  { key: 'fat',  label: 'Fat %',     unit: '%', src: 'macro' },
];
const RANGES = [
  { key: '7d',  label: '7D',  days: 7  },
  { key: '30d', label: '30D', days: 30 },
  { key: 'all', label: 'All', days: null },
];

const DAY_MS = 86400000;
/* The chart is drawn at 1 SVG unit = 1 CSS pixel, with the width
   measured rather than fixed. It used to be a fixed 640-wide viewBox
   scaled by `width:100%`, which is fine in an 800px column and absurd
   in a 2000px one: the aspect ratio is 3.2:1, so a full-width card made
   a chart 620px tall that filled the screen. Scaling also blew up the
   type — a 10px axis label rendered at 31px.

   Measuring keeps the height at H whatever the window does, and keeps
   every label the size it was designed at. */
const BASE_W = 640, H = 200, PAD_L = 44, PAD_R = 16, PAD_T = 14, PAD_B = 26;
const MIN_W = 160;

function niceTicks(min, max) {
  if (min === max) { min -= 1; max += 1; }
  const span = max - min;
  const step = [1, 2, 2.5, 5, 10].map(s => s * Math.pow(10, Math.floor(Math.log10(span / 3))))
    .find(s => span / s <= 4) || span / 3;
  const t0 = Math.ceil(min / step) * step;
  const out = [];
  for (let t = t0; t <= max + 1e-9; t += step) out.push(+t.toFixed(4));
  return out;
}
function fmtDay(ts) {
  const d = new Date(ts);
  return d.getDate() + ' ' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()];
}

// Owner-only Apple Health import panel. Live HealthKit isn't possible
// on the web; this parses the manual Health export and fills the
// vitals/burn stores. Gated on the same window.__vantageOwner flag as
// other owner tools.
export function AppleHealthImport({ S, update }) {
  const inputRef = useRef(null);
  const [status, setStatus] = useState('idle'); // idle | parsing | done | error
  const [pct, setPct] = useState(0);
  const [msg, setMsg] = useState('');
  const [copied, setCopied] = useState(false);

  const token = S?.healthToken || null;
  const syncUrl = token && typeof window !== 'undefined'
    ? `${webOrigin()}/.netlify/functions/health-sync?token=${token}`
    : null;
  // This token is a bearer credential: anyone holding it can POST
  // health data into this account. The old fallback was
  // `Date.now() + Math.random()` — Math.random is not a CSPRNG, and its
  // state is recoverable from a few outputs, so a token minted on any
  // browser without randomUUID was guessable rather than secret. There
  // is no weak path now: getRandomValues is available wherever crypto
  // is, and if crypto is missing entirely we refuse rather than hand
  // out something that only looks random.
  function mintToken() {
    const c = typeof window !== 'undefined' ? window.crypto : null;
    if (!c?.getRandomValues) return null;
    const bytes = new Uint8Array(24);   // 192 bits
    c.getRandomValues(bytes);
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  }

  async function enableSync() {
    if (!(await requestConsent('health'))) { setMsg(NEEDS_HEALTH_CONSENT); return; }
    const t = mintToken();
    if (!t) { setMsg('This browser cannot generate a secure token.'); return; }
    update(prev => ({ ...prev, healthToken: t }));
  }

  // Rotating invalidates the old URL immediately — the server resolves
  // the token by matching state.healthToken, so replacing the value IS
  // the revocation. The only route back for anyone holding the old one
  // is a token that no longer exists.
  function rotateToken() {
    if (!window.confirm('Generate a new sync URL? Your existing Shortcut will stop working until you paste the new one in.')) return;
    const t = mintToken();
    if (!t) { setMsg('This browser cannot generate a secure token.'); return; }
    update(prev => ({ ...prev, healthToken: t }));
    setMsg('New sync URL generated — update your Shortcut.');
  }
  function copyUrl() {
    if (!syncUrl) return;
    navigator.clipboard?.writeText(syncUrl).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); }).catch(() => {});
  }

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!(await requestConsent('health'))) { setMsg(NEEDS_HEALTH_CONSENT); return; }
    setStatus('parsing'); setPct(0); setMsg('');
    try {
      const res = await parseHealthExport(file, setPct);
      applyHealthImport(update, res);
      const c = res.counts;
      setStatus('done');
      setMsg(`Imported ${c.weight} weight · ${c.sleep} sleep · ${c.rhr} HR · ${c.steps} step days.`);
    } catch (err) {
      setStatus('error');
      setMsg(err?.message || 'Could not read that file. Make sure it’s export.zip or export.xml from Apple Health.');
    }
  }

  return (
    <div className="vitals-ah">
      <div className="vitals-ah-row">
        <input ref={inputRef} type="file" accept=".zip,.xml" style={{ display: 'none' }} onChange={onFile} />
        <button type="button" className="vitals-ah-btn" disabled={status === 'parsing'} onClick={() => inputRef.current?.click()}>
          {status === 'parsing' ? `Importing… ${Math.round(pct * 100)}%` : 'Import from Apple Health'}
        </button>
        <span className="vitals-ah-hint">
          {status === 'done' ? msg
            : status === 'error' ? msg
            : 'One-off: Health app → profile → Export All Health Data → pick the export.zip.'}
        </span>
      </div>
      <div className="vitals-ah-row vitals-ah-sync">
        {!syncUrl ? (
          <>
            <button type="button" className="vitals-ah-btn vitals-ah-btn-alt" onClick={enableSync}>Enable live sync</button>
            <span className="vitals-ah-hint">Auto-import daily via an iOS Shortcut — no App Store needed.</span>
          </>
        ) : (
          <>
            <button type="button" className="vitals-ah-btn vitals-ah-btn-alt" onClick={copyUrl}>{copied ? 'Copied ✓' : 'Copy sync URL'}</button>
            <button type="button" className="vitals-ah-btn vitals-ah-btn-alt" onClick={rotateToken}>New URL</button>
            <span className="vitals-ah-hint">Paste this into your “Vantage Health Sync” Shortcut’s <strong>Get Contents of URL</strong> step (POST). It works like a password — anyone with the link can write health data to your account, so don’t share it. Tap <strong>New URL</strong> to revoke the old one.</span>
          </>
        )}
      </div>
    </div>
  );
}

// WHOOP panel — OAuth connect + pull-based sync. The function returns
// mapped data and WE merge it via update(), so every write flows through
// the normal save pipeline + anti-wipe guards.
//
// Open to every signed-in account (it was owner-only during
// development). Each account links its own device: tokens are keyed by
// user_id in a table with RLS on and no policies, so only the Netlify
// functions can read them and never across users.
// Where the last connect attempt told WHOOP to send the user back.
// sessionStorage, not app state: it is diagnostic, it is per-tab, and it
// has to survive the round trip out to WHOOP and back without costing a
// save of the state blob.
const REDIRECT_KEY = 'vb_whoop_redirect';

/**
 * The callback URL for the origin the browser is on RIGHT NOW.
 *
 * Not authoritative — the server decides what it actually sends, and the
 * two differing is the whole failure mode this panel exists for. But it
 * needs no round trip and no deploy, and when the site has moved to a new
 * domain it is the fastest way to read that domain's callback URL off the
 * screen instead of hunting for it in a dashboard. Labelled for what it
 * is, so it can't be mistaken for what was sent.
 */
function callbackUrlForThisOrigin() {
  if (typeof window === 'undefined') return '';
  return `${webOrigin()}/.netlify/functions/whoop-callback`;
}

function WhoopPanel({ S, update, canConnect = true }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const connected = !!S.whoopConnected;
  // When WHOOP refuses the redirect_uri it shows ITS error page, so the
  // app never learns anything — the user comes back with nothing to go
  // on and no way to see the value that was rejected. Stash it on the
  // way out and show it on the way back.
  const [lastRedirect, setLastRedirect] = useState(() => {
    try {
      const raw = sessionStorage.getItem(REDIRECT_KEY);
      if (!raw) return null;
      // Tolerate the bare-string form written by the previous build —
      // a user mid-diagnosis must not lose the value to a deploy.
      return raw.startsWith('{') ? JSON.parse(raw) : { redirectUri: raw, clientId: '' };
    } catch { return null; }
  });

  async function syncNow(days = 7, silent = false) {
    setBusy(true);
    if (!silent) setMsg('');
    try {
      const { vDays, bDays, warnings, rateLimited, message } = await syncWhoop(update, days);
      // WHOOP's app-wide limit: said calmly, nothing written, try later.
      if (rateLimited) { setMsg(message); setBusy(false); return; }
      // "Synced 0 days" reads as success and is how a dead connection
      // used to present itself. Say what actually happened instead.
      const base = vDays === 0 && bDays === 0
        ? `WHOOP had nothing for the last ${days} days.`
        : `Synced ${vDays} day${vDays === 1 ? '' : 's'} of vitals · ${bDays} workout day${bDays === 1 ? '' : 's'}.`;
      setMsg(warnings?.length ? `${base} ${warnings.join(' ')}` : base);
    } catch (e) {
      setMsg(e.message || 'WHOOP sync failed.');
    }
    setBusy(false);
  }

  // A background sync that failed leaves this behind; surface it, since
  // the user never saw the request that produced it.
  const lastError = !msg && S.whoopLastError ? S.whoopLastError : null;

  // Handle the OAuth redirect (?whoop=connected). Routine freshness is
  // now driven by the app-level auto-sync (useWhoopAutoSync) on open/
  // focus, so this only needs to catch the just-connected case.
  //
  // The native app gets the same words by a different road: the return
  // comes in as com.vantage.app://wearable-callback, lib/native/deepLinks
  // finishes it, and the result is parked for whichever panel is (or is
  // about to be) mounted — taken here on mount, or from the event.
  function applyResult(r) {
    setBusy(false);
    if (r === 'connected') {
      // It worked — the redirect URI is not in question, so stop showing it.
      try { sessionStorage.removeItem(REDIRECT_KEY); } catch { /* ignore */ }
      setLastRedirect(null);
      update(prev => (prev.whoopConnected ? prev : { ...prev, whoopConnected: true }));
      syncNow(7);
    } else if (r === 'paused') {
      setMsg(PAUSED_MESSAGE);
    } else {
      setMsg(connectResultMessage('whoop', r));
    }
  }
  const applyRef = useRef(applyResult);
  applyRef.current = applyResult;
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const r = p.get('whoop');
    if (r) {
      p.delete('whoop');
      const qs = p.toString();
      window.history.replaceState({}, '', window.location.pathname + (qs ? '?' + qs : ''));
      applyRef.current(r);
    }
    const parked = takeWearableResult('whoop');
    if (parked) applyRef.current(parked);
    return onWearableResult('whoop', res => applyRef.current(res));
  }, []);

  async function disconnect() {
    if (!window.confirm('Disconnect WHOOP? Vantage’s access is withdrawn at WHOOP too. Vitals already synced stay in your history — delete them any time below.')) return;
    setBusy(true); setMsg('');
    try {
      await disconnectWearable(update, 'whoop');
      setMsg('WHOOP disconnected. Your synced history is unchanged.');
    } catch (e) {
      setMsg(e.message || 'Could not disconnect WHOOP.');
    }
    setBusy(false);
  }

  async function connect() {
    if (!(await requestConsent('health'))) { setMsg(NEEDS_HEALTH_CONSENT); return; }
    setBusy(true); setMsg('');
    try {
      // Web: navigates this page, as before. Native: opens the system
      // browser and returns; the result arrives through applyResult.
      const { native } = await startWearableConnect('whoop', body => {
        if (!body.redirectUri) return;
        const diag = { redirectUri: body.redirectUri, clientId: body.clientId || '' };
        try { sessionStorage.setItem(REDIRECT_KEY, JSON.stringify(diag)); } catch { /* private mode */ }
        setLastRedirect(diag);
      });
      if (native) { setBusy(false); setMsg(browserHint('whoop')); }
    } catch (e) {
      setMsg(e.message || 'Could not start WHOOP connect.');
      setBusy(false);
    }
  }

  return (
    <div className="vitals-ah vitals-whoop">
      <div className="vitals-ah-row">
        {!connected ? (
          <button type="button" className="vitals-ah-btn" disabled={busy} onClick={connect}>
            {busy ? 'Opening WHOOP…' : 'Connect WHOOP'}
          </button>
        ) : (
          <>
            <button type="button" className="vitals-ah-btn" disabled={busy} onClick={() => syncNow(7)}>
              {busy ? 'Syncing…' : 'Sync WHOOP'}
            </button>
            <button type="button" className="vitals-ah-btn vitals-ah-btn-alt" disabled={busy} onClick={() => syncNow(30)}>Sync 30 days</button>
            {/* When WHOOP has told us the authorisation is spent, retrying
                does the same thing forever. Reconnecting is the only move
                that helps, so offer it here rather than making the user
                find Disconnect and guess. */}
            {lastError?.reconnect && canConnect && (
              <button type="button" className="vitals-ah-btn" disabled={busy} onClick={connect}>Reconnect WHOOP</button>
            )}
            <button type="button" className="vitals-ah-btn vitals-ah-btn-danger" disabled={busy} onClick={disconnect}>Disconnect WHOOP</button>
          </>
        )}
        <span className={'vitals-ah-hint' + (lastError ? ' is-error' : '')}>
          {msg || (lastError
            ? `Last sync failed: ${lastError.message}`
            : connected
              ? 'Pulls recovery, sleep, HRV, strain and workout burn. Auto-syncs when you open the app.'
              : 'Link your WHOOP — recovery, sleep, HRV, strain and measured workout burn.')}
        </span>
      </div>
      {/* Shown only after a connect attempt that did not end in success —
          i.e. exactly when WHOOP has bounced you off its own error page
          and the app has no idea why. This is the string WHOOP compared
          against its list, so it is the one piece of information that
          makes "redirect_uri does not match" actionable. */}
      {/* Always available while unconnected, because it needs no round
          trip: the callback URL for whatever origin you are looking at.
          When the site moves domain this is the new value to register,
          readable off the screen instead of hunted for in a dashboard. */}
      {!connected && (
        <div className="vitals-ah-diag">
          <span className="vitals-ah-diag-label">Callback URL to register with WHOOP</span>
          <code className="vitals-ah-diag-uri">{callbackUrlForThisOrigin()}</code>
          <button type="button" className="vitals-ah-btn vitals-ah-btn-alt"
                  onClick={() => navigator.clipboard?.writeText(callbackUrlForThisOrigin()).then(
                    () => setMsg('Copied.'), () => setMsg(callbackUrlForThisOrigin()))}>Copy</button>
          <span className="vitals-ah-diag-note">
            This is the callback for the address you are on now. Register it in your
            WHOOP app’s redirect URLs — and keep every other origin the app is reachable
            on registered too, since each one counts separately.
          </span>
        </div>
      )}
      {!connected && lastRedirect?.redirectUri && (
        <div className="vitals-ah-diag">
          <span className="vitals-ah-diag-label">Callback URL sent to WHOOP</span>
          <code className="vitals-ah-diag-uri">{lastRedirect.redirectUri}</code>
          <button type="button" className="vitals-ah-btn vitals-ah-btn-alt"
                  onClick={() => navigator.clipboard?.writeText(lastRedirect.redirectUri).then(
                    () => setMsg('Copied.'), () => setMsg(lastRedirect.redirectUri))}>Copy</button>
          {/* Both halves, because a redirect URL is registered ON an app:
              the right URL on the wrong app fails identically. */}
          {lastRedirect.clientId && (
            <>
              <span className="vitals-ah-diag-label">Sent as WHOOP client</span>
              <code className="vitals-ah-diag-uri">{lastRedirect.clientId}</code>
            </>
          )}
          <span className="vitals-ah-diag-note">
            If WHOOP said the redirect URL doesn’t match: that exact string has to be
            listed in the redirect URLs of the WHOOP app with the client ID above —
            registering it on a different app of yours looks the same from here.
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * Oura Ring panel — same OAuth-connect + pull-sync shape as WhoopPanel.
 *
 * NOT owner-gated, unlike WHOOP. That's deliberate: this exists because
 * a real user asked to link her own ring, and a panel only the owner can
 * see would not have answered her. Any signed-in account can connect its
 * own Oura; tokens are stored per user and RLS-locked to the service
 * role, so one account can never read another's.
 *
 * The panel hides itself entirely when the site has no Oura credentials
 * configured — no point advertising a button that returns "env missing".
 */
function OuraPanel({ S, update, canConnect = true }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const connected = !!S.ouraConnected;
  // A background sync's failure (lapsed membership, revoked grant) —
  // shown here because the user never saw the request (item 127 / C12).
  const ouraError = !msg && S.ouraLastError ? S.ouraLastError : null;

  async function syncNow(days = 7) {
    setBusy(true);
    setMsg('');
    try {
      const { vDays, bDays, warnings } = await syncOura(update, days);
      const base = vDays === 0 && bDays === 0
        ? `Oura had nothing for the last ${days} days.`
        : `Synced ${vDays} day${vDays === 1 ? '' : 's'} of vitals · ${bDays} workout day${bDays === 1 ? '' : 's'}.`;
      setMsg(warnings?.length ? `${base} ${warnings.join(' ')}` : base);
    } catch (e) {
      setMsg(e.message || 'Oura sync failed.');
    }
    setBusy(false);
  }

  // Handle the OAuth redirect (?oura=connected).
  // Native returns arrive parked or by event — see WhoopPanel.
  function applyResult(r) {
    setBusy(false);
    if (r === 'connected') {
      update(prev => (prev.ouraConnected ? prev : { ...prev, ouraConnected: true }));
      syncNow(7);
    } else if (r === 'paused') {
      setMsg(PAUSED_MESSAGE);
    } else {
      setMsg(connectResultMessage('oura', r));
    }
  }
  const applyRef = useRef(applyResult);
  applyRef.current = applyResult;
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const r = p.get('oura');
    if (r) {
      p.delete('oura');
      const qs = p.toString();
      window.history.replaceState({}, '', window.location.pathname + (qs ? '?' + qs : ''));
      applyRef.current(r);
    }
    const parked = takeWearableResult('oura');
    if (parked) applyRef.current(parked);
    return onWearableResult('oura', res => applyRef.current(res));
  }, []);

  async function disconnect() {
    // Consent withdrawal: drops the stored tokens. Vitals already synced
    // stay put — removing them would be a data-loss surprise, and
    // account deletion is the route for erasing everything.
    if (!window.confirm('Disconnect your Oura Ring? Vitals already synced stay in your history — delete them any time below.')) return;
    setBusy(true); setMsg('');
    try {
      await disconnectWearable(update, 'oura');
      setMsg('Oura disconnected. Your synced history is unchanged.');
    } catch (e) {
      setMsg(e.message || 'Could not disconnect Oura.');
    }
    setBusy(false);
  }

  async function connect() {
    if (!(await requestConsent('health'))) { setMsg(NEEDS_HEALTH_CONSENT); return; }
    setBusy(true); setMsg('');
    try {
      const { native } = await startWearableConnect('oura');
      if (native) { setBusy(false); setMsg(browserHint('oura')); }
    } catch (e) {
      setMsg(e.message || 'Could not start Oura connect.');
      setBusy(false);
    }
  }

  return (
    <div className="vitals-ah vitals-oura">
      <div className="vitals-ah-row">
        {!connected ? (
          <button type="button" className="vitals-ah-btn" disabled={busy} onClick={connect}>
            {busy ? 'Opening Oura…' : 'Connect Oura Ring'}
          </button>
        ) : (
          <>
            <button type="button" className="vitals-ah-btn" disabled={busy} onClick={() => syncNow(7)}>
              {busy ? 'Syncing…' : 'Sync Oura'}
            </button>
            <button type="button" className="vitals-ah-btn vitals-ah-btn-alt" disabled={busy} onClick={() => syncNow(30)}>Sync 30 days</button>
            {ouraError?.reconnect && canConnect && (
              <button type="button" className="vitals-ah-btn" disabled={busy} onClick={connect}>Reconnect Oura</button>
            )}
            <button type="button" className="vitals-ah-btn vitals-ah-btn-danger" disabled={busy} onClick={disconnect}>Disconnect Oura</button>
          </>
        )}
        <span className={'vitals-ah-hint' + (ouraError ? ' is-error' : '')}>
          {msg || (ouraError ? `Last sync failed: ${ouraError.message}` : connected
            ? 'Pulls sleep, resting HR, HRV, readiness and daily burn. Auto-syncs when you open the app.'
            : 'Link your Oura Ring — sleep, resting HR, HRV, readiness and daily burn.')}
        </span>
      </div>
    </div>
  );
}

// Plain-text "connected" indicators beside the card title once a device
// is linked; each disappears on disconnect. Text only, never a mark:
// WHOOP's terms allow its logo only with written authorisation, and a
// home-made one (the zigzag W, a ring for Oura) is the thing a reviewer
// flags first (item 126, gap C5). Use an official asset only if a
// provider supplies one.
function WhoopBadge({ connected }) {
  if (!connected) return null;
  return (
    <span className="vitals-whoop-badge" title="Connected to WHOOP — syncing Recovery, sleep, HRV & strain">
      Connected · WHOOP
    </span>
  );
}

function OuraBadge({ connected }) {
  if (!connected) return null;
  return (
    <span className="vitals-whoop-badge vitals-oura-badge" title="Connected to Oura — syncing sleep, resting HR, HRV & Readiness">
      Connected · Oura
    </span>
  );
}

/**
 * Both wearable connectors, as one block.
 *
 * These used to sit at the top of the Vitals & Macros card on Track,
 * which meant the page that shows your history opened with two rows of
 * connect/sync/disconnect buttons above it — setup furniture in front of
 * the thing you came to read. They live in Settings › Tools now, beside
 * the Apple Health import, so all three ways of getting vitals into the
 * app are in one place and Track is just the log.
 *
 * The connected-state badges stay on the Track card: those are status,
 * not setup, and they answer "is this data coming from my device?"
 * exactly where the question gets asked.
 */
export function WearableSync({ S, update }) {
  // D7: native builds hide Connect (lib/native/wearableGate.js). A linked
  // account keeps its panel — sync, Disconnect — and the delete action.
  const canConnect = wearableConnectAvailable();
  return (
    <>
      {showWearablePanel({ connectAvailable: canConnect, connected: S.whoopConnected }) && (
        <>
          <WhoopPanel S={S} update={update} canConnect={canConnect} />
          <WearableAccessNote provider="whoop" connected={!!S.whoopConnected} />
        </>
      )}
      {showWearablePanel({ connectAvailable: canConnect, connected: S.ouraConnected }) && (
        <>
          <OuraPanel S={S} update={update} canConnect={canConnect} />
          <WearableAccessNote provider="oura" connected={!!S.ouraConnected} />
        </>
      )}
      <WearableDataDelete S={S} update={update} />
    </>
  );
}

// Card heading + optional device indicators, shared by both card states.
function VitalsHeading({ connected, oura }) {
  return (
    <h3 className="vitals-card-title" style={{ margin: '0 0 4px' }}>
      Vitals &amp; Macros
      <WhoopBadge connected={connected} />
      <OuraBadge connected={oura} />
    </h3>
  );
}

// Tap-to-edit limits for the history table (same bounds as the hub
// Vitals widget uses for today's entry).
const EDIT_LIMITS = {
  weight: { max: 400, step: '0.1', unit: 'kg'  },
  sleep:  { max: 24,  step: '0.5', unit: 'h'   },
  rhr:    { max: 250, step: '1',   unit: 'bpm' },
};

export default function VitalsHistoryCard({ S, update }) {
  const [metricKey, setMetricKey] = useState('weight');
  const [rangeKey, setRangeKey] = useState('30d');
  const [hover, setHover] = useState(null); // index into points
  const [edit, setEdit] = useState(null); // { date, key } | null
  const [editDraft, setEditDraft] = useState('');
  const [extraDate, setExtraDate] = useState(null); // day pulled into the table via the date picker
  const svgRef = useRef(null);
  const wrapRef = useRef(null);
  // Falls back to BASE_W for the first paint and for any environment
  // without a layout (tests, SSR) — never 0, which would collapse the
  // scales to a division by zero.
  const [W, setW] = useState(BASE_W);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const w = Math.round(el.clientWidth);
      if (w >= MIN_W) setW(prev => (prev === w ? prev : w));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Show the wearable row when EITHER device is connected, or any
  // historical wearable value exists — disconnecting must never hide
  // data the user already has. Oura feeds hrv/recovery/burnKcal into the
  // same vitalsLog keys as WHOOP (it has no strain equivalent), so the
  // row and its chips serve both.
  // Which wearable chips to offer. A chip earns its place if the metric
  // has any data, or if WHOOP is connected (it supplies all four, and
  // the chips should exist before the first sync lands). Oura has no
  // strain, so an Oura-only user doesn't get a Strain chip that opens an
  // empty chart.
  // The recovery key holds WHOOP's Recovery or Oura's Readiness; each is
  // labelled by its own name, neutral when the log can't say (item 126).
  const recLabel = useMemo(() => recoveryName(recoveryProvider(S)), [S]);
  const wearableMetrics = useMemo(() => {
    const log = S.vitalsLog || {};
    const all = METRICS.filter(m => m.src === 'whoop')
      .map(m => (m.key === 'recovery' ? { ...m, label: recLabel } : m));
    if (S.whoopConnected) return all;
    const hasData = k => Object.values(log).some(day => day && day[k] != null);
    const withData = all.filter(m => hasData(m.key));
    // Freshly connected Oura, nothing synced yet: show what it can fill.
    if (!withData.length && S.ouraConnected) return all.filter(m => m.key !== 'strain');
    return withData;
  }, [S.whoopConnected, S.ouraConnected, S.vitalsLog, recLabel]);
  const showWhoopRow = wearableMetrics.length > 0;

  // If the selected metric belongs to a row that isn't shown, fall back
  // to Weight so the chart never renders an unreachable selection.
  useEffect(() => {
    const m = METRICS.find(x => x.key === metricKey);
    if (m && m.src === 'whoop' && !wearableMetrics.some(x => x.key === m.key)) setMetricKey('weight');
  }, [metricKey, wearableMetrics]);

  const metricBase = METRICS.find(m => m.key === metricKey);
  const metric = metricBase.key === 'recovery' ? { ...metricBase, label: recLabel } : metricBase;
  // A provider's metric keeps its capitals mid-sentence ("No WHOOP Recovery
  // entries"); lowercasing it would be renaming it.
  const nameInText = metric.key === 'recovery' ? metric.label : metric.label.toLowerCase();
  const range = RANGES.find(r => r.key === rangeKey);
  const log = metric.src === 'macro' ? (S.macroHistory || {}) : (S.vitalsLog || {});

  // All entries for the metric, oldest → newest, as { ts, v, date }.
  const points = useMemo(() => {
    const cutoff = range.days ? Date.now() - range.days * DAY_MS : -Infinity;
    return Object.keys(log).sort()
      .map(date => ({ date, ts: new Date(date + 'T00:00:00').getTime(), v: log[date]?.[metricKey] }))
      .filter(p => p.v != null && p.ts >= cutoff);
  }, [log, metricKey, range.days]);

  const hasChart = points.length >= 2;

  // Scales — time on X (uneven gaps stay honest), value on Y with
  // ~8% headroom so the line never kisses the frame.
  let geom = null;
  if (hasChart) {
    const x0 = points[0].ts, x1 = points[points.length - 1].ts;
    const vs = points.map(p => p.v);
    let vMin = Math.min(...vs), vMax = Math.max(...vs);
    const padV = (vMax - vMin || 1) * 0.08;
    vMin -= padV; vMax += padV;
    const sx = ts => PAD_L + ((ts - x0) / (x1 - x0 || 1)) * (W - PAD_L - PAD_R);
    const sy = v => PAD_T + (1 - (v - vMin) / (vMax - vMin)) * (H - PAD_T - PAD_B);
    geom = { sx, sy, ticks: niceTicks(vMin + padV, vMax - padV), x0, x1 };
  }

  function onMove(e) {
    if (!geom || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    let best = 0, bestD = Infinity;
    points.forEach((p, i) => {
      const d = Math.abs(geom.sx(p.ts) - px);
      if (d < bestD) { bestD = d; best = i; }
    });
    setHover(best);
  }

  // Recent entries table — newest first, all three metrics, so every
  // value is reachable without hovering the chart.
  // Table always shows the vitals log (not the chart's metric source —
  // macro history reads as a chart, the table is the vitals record).
  const vitalsLog = S.vitalsLog || {};
  /* Local date parts, not toISOString — that is UTC, and west of
     Greenwich it names yesterday for most of the evening. */
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const tableRows = useMemo(() => {
    /* Today is always the first row, whether or not anything has been
       logged into it. The table was built purely from days that already
       had data, so on a fresh morning there was no row for today to tap
       — you had to go through "Edit another day" to reach the day you
       are actually in, which is the one case the picker exists to
       AVOID. An empty row costs one line and is the whole entry point. */
    const dates = new Set([todayStr, ...Object.keys(vitalsLog).sort().reverse().slice(0, 10)]);
    if (extraDate) dates.add(extraDate);
    return [...dates].sort().reverse().map(date => ({ date, ...(vitalsLog[date] || {}) }));
  }, [vitalsLog, extraDate, todayStr]);

  // ── Editing previous days ──
  // Any weight/sleep/rhr cell is tap-to-edit; committing writes the
  // value into S.vitalsLog[date]. Clearing a cell removes that value
  // (and drops the day entirely once it holds nothing).
  function beginEdit(date, key) {
    if (!update) return;
    const cur = vitalsLog[date]?.[key];
    setEditDraft(cur != null ? String(cur) : '');
    setEdit({ date, key });
  }
  function commitEdit() {
    if (!edit) return;
    const { date, key } = edit;
    const raw = editDraft.trim();
    setEdit(null);
    if (raw === '') {
      update(prev => {
        const log = { ...(prev.vitalsLog || {}) };
        if (!log[date] || log[date][key] == null) return prev;
        const day = { ...log[date] };
        delete day[key];
        if (Object.keys(day).length) log[date] = day; else delete log[date];
        return { ...prev, vitalsLog: log };
      });
      return;
    }
    const num = parseFloat(raw);
    if (!Number.isFinite(num) || num <= 0 || num > EDIT_LIMITS[key].max) return;
    update(prev => ({
      ...prev,
      vitalsLog: {
        ...(prev.vitalsLog || {}),
        [date]: { ...((prev.vitalsLog || {})[date] || {}), [key]: num },
      },
    }));
  }
  function editableCell(r, key) {
    const lim = EDIT_LIMITS[key];
    if (edit && edit.date === r.date && edit.key === key) {
      return (
        <input
          className="vitals-edit-input"
          type="number" inputMode="decimal" step={lim.step} autoFocus
          value={editDraft}
          onChange={e => setEditDraft(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') commitEdit(); if (e.key === 'Escape') setEdit(null); }}
          onBlur={commitEdit}
          aria-label={`${key} on ${r.date}`}
        />
      );
    }
    const shown = r[key] != null ? `${r[key]} ${lim.unit}` : '–';
    if (!update) return shown;
    return (
      <button type="button" className="vitals-edit-cell" onClick={() => beginEdit(r.date, key)} title="Tap to edit">
        {shown}
      </button>
    );
  }
  const addDayPicker = update ? (
    <div className="vitals-addday">
      <label className="vitals-addday-label">
        Edit another day
        <input
          type="date" max={todayStr}
          onChange={e => { if (e.target.value) setExtraDate(e.target.value); }}
        />
      </label>
      <span className="vitals-addday-hint">Tap any value to edit or backfill that day.</span>
    </div>
  ) : null;

  const hasMacroHistory = Object.keys(S.macroHistory || {}).length > 0;
  if (!tableRows.length && !hasMacroHistory) {
    return (
      <div className="card vitals-card">
        <VitalsHeading connected={!!S.whoopConnected} oura={!!S.ouraConnected} />
        <p className="vitals-sub">
          No history yet. Log weight/sleep/HR from the hub Vitals widget, or log food in Daily Macros — each day banks a “% of goal hit” snapshot here.
          {/* The connect buttons used to be right below this line. Say
              where they went, or an empty card is a dead end for anyone
              who came here to link a device. */}
          {' '}Wearing a WHOOP or an Oura Ring? Connect it in Settings › Tools and it fills this in for you.
        </p>
        {addDayPicker}
      </div>
    );
  }

  const hoverPt = hover != null ? points[hover] : null;
  const last = points[points.length - 1];

  return (
    <div className="card vitals-card">
      <VitalsHeading connected={!!S.whoopConnected} oura={!!S.ouraConnected} />
      <p className="vitals-sub">Vitals from the hub widget; macro days saved as % of each goal hit. Hover the chart for exact values.</p>

      {/* Filter row — metric first (it names the chart), then range. */}
      <div className="vitals-controls">
        <div className="vitals-seg" role="tablist" aria-label="Vitals metric">
          {METRICS.filter(m => m.src === 'vitals').map(m => (
            <button key={m.key} type="button" role="tab" aria-selected={metricKey === m.key}
              className={`vitals-seg-btn${metricKey === m.key ? ' on' : ''}`}
              onClick={() => { setMetricKey(m.key); setHover(null); }}>
              {m.label}
            </button>
          ))}
        </div>
        {showWhoopRow && (
          <div className="vitals-seg vitals-seg-whoop" role="tablist" aria-label="Device metric">
            {wearableMetrics.map(m => (
              <button key={m.key} type="button" role="tab" aria-selected={metricKey === m.key}
                className={`vitals-seg-btn${metricKey === m.key ? ' on' : ''}`}
                onClick={() => { setMetricKey(m.key); setHover(null); }}>
                {m.label}
              </button>
            ))}
          </div>
        )}
        <div className="vitals-seg" role="tablist" aria-label="Macro metric">
          {METRICS.filter(m => m.src === 'macro').map(m => (
            <button key={m.key} type="button" role="tab" aria-selected={metricKey === m.key}
              className={`vitals-seg-btn${metricKey === m.key ? ' on' : ''}`}
              onClick={() => { setMetricKey(m.key); setHover(null); }}>
              {m.label}
            </button>
          ))}
        </div>
        <div className="vitals-seg" role="tablist" aria-label="Range">
          {RANGES.map(r => (
            <button key={r.key} type="button" role="tab" aria-selected={rangeKey === r.key}
              className={`vitals-seg-btn${rangeKey === r.key ? ' on' : ''}`}
              onClick={() => { setRangeKey(r.key); setHover(null); }}>
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {hasChart ? (
        <div className="vitals-chart-wrap" ref={wrapRef}>
          <svg
            ref={svgRef}
            className="vitals-chart"
            viewBox={`0 0 ${W} ${H}`}
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
            role="img"
            aria-label={`${metric.label} over time, ${points.length} entries`}
          >
            {/* hairline grid + y ticks (clean numbers) */}
            {geom.ticks.map(t => (
              <g key={t}>
                <line x1={PAD_L} x2={W - PAD_R} y1={geom.sy(t)} y2={geom.sy(t)} className="vitals-grid" />
                <text x={PAD_L - 7} y={geom.sy(t) + 3} className="vitals-tick" textAnchor="end">{t}</text>
              </g>
            ))}
            {/* 100% target line for macro metrics (when in view) */}
            {metric.src === 'macro' && geom.sy(100) >= PAD_T && geom.sy(100) <= H - PAD_B && (
              <line x1={PAD_L} x2={W - PAD_R} y1={geom.sy(100)} y2={geom.sy(100)} className="vitals-target" />
            )}
            {/* x labels — first + last date only; the crosshair carries the rest */}
            <text x={PAD_L} y={H - 8} className="vitals-tick" textAnchor="start">{fmtDay(geom.x0)}</text>
            <text x={W - PAD_R} y={H - 8} className="vitals-tick" textAnchor="end">{fmtDay(geom.x1)}</text>

            {/* area wash + 2px line */}
            <path
              d={points.map((p, i) => `${i ? 'L' : 'M'}${geom.sx(p.ts).toFixed(1)},${geom.sy(p.v).toFixed(1)}`).join('')
                + `L${geom.sx(last.ts).toFixed(1)},${H - PAD_B}L${geom.sx(points[0].ts).toFixed(1)},${H - PAD_B}Z`}
              className="vitals-area"
            />
            <path
              d={points.map((p, i) => `${i ? 'L' : 'M'}${geom.sx(p.ts).toFixed(1)},${geom.sy(p.v).toFixed(1)}`).join('')}
              className="vitals-line"
            />

            {/* crosshair + hovered point */}
            {hoverPt && (
              <g>
                <line x1={geom.sx(hoverPt.ts)} x2={geom.sx(hoverPt.ts)} y1={PAD_T} y2={H - PAD_B} className="vitals-crosshair" />
                <circle cx={geom.sx(hoverPt.ts)} cy={geom.sy(hoverPt.v)} r="5" className="vitals-dot" />
              </g>
            )}

            {/* endpoint marker + direct label */}
            <circle cx={geom.sx(last.ts)} cy={geom.sy(last.v)} r="4" className="vitals-dot" />
            <text x={Math.min(geom.sx(last.ts) + 8, W - PAD_R)} y={geom.sy(last.v) - 8}
              className="vitals-endlabel"
              textAnchor={geom.sx(last.ts) > W - 70 ? 'end' : 'start'}>
              {last.v} {metric.unit}
            </text>
          </svg>

          {hoverPt && (
            <div
              className="vitals-tooltip"
              style={{ left: `${(geom.sx(hoverPt.ts) / W) * 100}%` }}
            >
              <div className="vitals-tooltip-date">{fmtDay(hoverPt.ts)}</div>
              <div className="vitals-tooltip-val">{hoverPt.v} <span>{metric.unit}</span></div>
            </div>
          )}
        </div>
      ) : (
        <div className="vitals-sub" style={{ padding: '18px 0' }}>
          {points.length === 1
            ? `One ${nameInText} entry in this range — log a second to draw the trend.`
            : `No ${nameInText} entries in this range.`}
        </div>
      )}

      {/* Table view — the no-hover home for every value. */}
      {tableRows.length > 0 && (
      <table className="vitals-table">
        <thead>
          <tr><th>Date</th><th>Weight</th><th>Sleep</th><th>Rest HR</th></tr>
        </thead>
        <tbody>
          {tableRows.map(r => (
            <tr key={r.date}>
              <td>{fmtDay(new Date(r.date + 'T00:00:00').getTime())}</td>
              <td>{editableCell(r, 'weight')}</td>
              <td>{editableCell(r, 'sleep')}</td>
              <td>{editableCell(r, 'rhr')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      )}
      {addDayPicker}
    </div>
  );
}
