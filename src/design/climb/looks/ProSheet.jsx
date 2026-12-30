/**
 * Pro, in the climb. It shows the thing instead of listing it, and it
 * opens on what the person came for:
 *   a look      their own Hub in it, and "Keep Crimson"
 *   a cap       what they already have, and room for the one they were adding
 *   anything    the looks
 * then what the limits are, the plans, what stays free, the questions and
 * the whole table, folded.
 *
 * The store half (offerings on every open, buying, restoring, the renewal
 * terms under the button, Lifetime never sold) is ConsolePaywall's,
 * behaviour for behaviour: change one, change the other. No price is
 * written here; without a store product none is shown.
 *
 * On the web nothing is on sale, and the sheet says so at the top and
 * under the button. What it offers there is the next true thing: wear the
 * look until midnight. The friends' price question (lib/billing/priceTest.js)
 * appears only when that test is switched on.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { FREE_CAPS } from '../../../hooks/useTierLimits';
import { useSubscriptionContext } from '../../../context/SubscriptionContext';
import { FREE_FRIEND_CAP } from '../../../lib/friends/queries';
import { getOfferings, purchasePackage, restorePurchases, isAvailable as rcIsAvailable } from '../../../lib/billing/revenuecat';
import { platform as storePlatform } from '../../../lib/billing/manageSubscription';
import { renewalLine, storeName, yearlySaving, perMonthLine, perDayLine, introLine, introOffer, packagePeriod } from '../../../lib/billing/renewalWording';
import { PRICE_TEST, priceTestLine, saidKeep, noteKeep } from '../../../lib/billing/priceTest';
import { isNativeApp } from '../../../lib/native/platform';
import { resolveEffectiveTheme } from '../../../components/SettingsSection';
import { lookVars } from '../../../lib/design/looks';
import { tryLook } from '../../../lib/design/tryLook';
import Icon from '../../../components/Icon';
import { Sheet, Button } from '../../console/ui';
import { isPaywallId } from '../../console/sweep/paywallCopy';
import { proHead, lookAsked, limitRows, staysFree, sideBySide, proQuestions } from './proCopy';
import { useLooks, PRO_LOOKS, nameOf, hexOf, pairOf } from './useLooks';
import { usePreview } from './usePreview';
import { useDialog } from './useDialog';
import MiniHub from './MiniHub';
import RoomForOne from './RoomForOne';
import './looks.css';

const PACKAGE_ORDER = ['$rc_annual', '$rc_monthly', '$rc_lifetime'];
const UNSELLABLE = new Set(['$rc_lifetime']);
const PACKAGE_LABEL = { $rc_annual: 'Yearly', $rc_monthly: 'Monthly' };
const weight = p => { const i = PACKAGE_ORDER.indexOf(p.identifier); return i === -1 ? 99 : i; };

const WIDE = '(min-width: 1024px)';
const useWide = () => useSyncExternalStore(
  f => { const m = window.matchMedia(WIDE); m.addEventListener('change', f); return () => m.removeEventListener('change', f); },
  () => window.matchMedia(WIDE).matches, () => true);

/** Two columns on a wide screen: what Pro is on the left, what it takes on the right. */
function Wide({ title, onClose, main, side }) {
  const box = useDialog(onClose);
  return createPortal(
    <div className="cx-pw at-desk">
      <div className="cx-sheet-scrim" onClick={onClose} aria-hidden="true" />
      <section ref={box} tabIndex={-1} className="cx-pw-box" role="dialog" aria-modal="true" aria-labelledby="cx-pw-t" data-testid="cx-paywall">
        <div className="cx-pw-main"><h2 id="cx-pw-t">{title}</h2>{main}</div>
        <aside>
          <button type="button" className="cx-lg-x" onClick={onClose} aria-label="Close" data-testid="cx-paywall-close"><Icon name="x" size={20} /></button>
          {side}
        </aside>
      </section>
    </div>,
    document.body,
  );
}

/** The friends' question. Said first: nothing is on sale and this buys nothing. */
function PriceQuestion({ S, update, what }) {
  const said = saidKeep(S);
  return (
    <section className="cx-pw-ask" aria-label="A question about the price" data-testid="cx-price-test">
      {said ? <p role="status"><b>Thank you.</b> We have noted that you would keep it at {priceTestLine()}, and nothing else. Nothing was bought and there is nothing to cancel.</p> : (
        <>
          <p><b>Would you keep {what}?</b> Pro isn’t on sale, and this doesn’t buy it. We are asking friends whether {priceTestLine()} sounds fair.</p>
          <Button onClick={() => update?.(prev => noteKeep(prev, new Date().toISOString()))} data-testid="cx-price-keep">I’d keep it at that price</Button>
        </>
      )}
    </section>
  );
}

export default function ProSheet(props) {
  return isPaywallId(props.openId) ? <Body {...props} /> : null;
}

function Body({ openId, onClose, onManage, onShowToast, onOpenLegal, count = null, S, update }) {
  const { proIsLive, hasPro } = useSubscriptionContext();
  const { trying, wear } = useLooks(S, update);
  const facts = usePreview(S), wide = useWide();
  const theme = resolveEffectiveTheme(S.theme || 'cream-pro');
  const asked = lookAsked(openId), wanted = PRO_LOOKS.includes(asked) ? asked : null;
  const [look, setLook] = useState(wanted || (trying && PRO_LOOKS.includes(trying.id) ? trying.id : 'crimson'));

  const [offerings, setOfferings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [picked, setPicked] = useState(null);
  const [purchasing, setPurchasing] = useState(null);
  const [error, setError] = useState(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreMsg, setRestoreMsg] = useState(null);

  // Asked for on every open: someone who connects to the store mid-session gets plans on the next view.
  useEffect(() => {
    let off = false;
    (async () => {
      let o = null;
      try { o = (await rcIsAvailable()) ? await getOfferings() : null; } catch { o = null; }
      if (!off) { setOfferings(o); setLoading(false); }
    })();
    return () => { off = true; };
  }, []);

  const packages = (offerings?.availablePackages || []).filter(p => !UNSELLABLE.has(p.identifier));
  const sorted = [...packages].sort((a, b) => weight(a) - weight(b));
  const onSale = proIsLive && sorted.length > 0 && !hasPro;
  const saving = yearlySaving(packages.find(p => p.identifier === '$rc_monthly') || null, packages.find(p => p.identifier === '$rc_annual') || null);
  const plat = storePlatform(), chosen = sorted.find(p => p.identifier === picked) || sorted[0] || null;

  async function buy(pkg) {
    if (!pkg) return;
    setPurchasing(pkg.identifier); setError(null);
    const r = await purchasePackage(pkg);
    setPurchasing(null);
    if (r.ok) {
      onShowToast?.('Welcome to Pro. Your plan is active.', true);
      // they came to keep a look, so it is kept
      if (wanted) { tryLook(null); update?.(prev => ({ ...prev, colorScheme: wanted })); }
      onClose?.();
    } else if (r.reason !== 'cancelled') {
      setError(r.reason === 'unavailable'
        ? (isNativeApp() ? 'The store isn’t available right now. Please try again in a moment.' : 'Purchases need the iPhone or Android app. They don’t work on the web.')
        : 'Couldn’t complete the purchase. Try again, or restore from Settings › Subscription if you’ve bought before.');
    }
  }
  async function restore() {
    setRestoring(true); setRestoreMsg(null);
    const r = await restorePurchases();
    setRestoring(false);
    if (r.ok) {
      const up = Object.values(r.entitlements || {}).some(e => e?.isActive);
      setRestoreMsg(up ? 'Purchases restored. Your Pro entitlement is active.' : 'No earlier purchases were found on this account.');
      if (up) onShowToast?.('Pro restored.', true);
    } else if (r.reason === 'unavailable') setRestoreMsg('Restoring needs the iPhone or Android app.');
    else if (r.reason !== 'cancelled') setRestoreMsg('Couldn’t restore purchases. Check your network and try again.');
  }

  // Where Pro is sold, for the words: a phone app talks about its own store even while that is loading.
  const sale = !proIsLive ? 'none' : onSale || isNativeApp() ? 'here' : 'apps';
  const head = proHead({ openId, caps: FREE_CAPS, hasPro, count, sale, lookName: wanted ? nameOf(wanted) : '' });
  const wearing = trying?.id === look;
  const wearIt = () => { wear(look); onClose?.(); };

  // ── The button and what is said under it ──
  const offer = chosen ? introOffer(chosen) : null, period = chosen ? packagePeriod(chosen) : null;
  const buyLabel = purchasing ? 'Opening the store…' : offer?.free ? `Start ${offer.length} free` : `Get Pro, ${chosen?.product?.priceString || ''} a ${period || 'year'}`;
  const terms = onSale && chosen ? renewalLine(chosen, plat) : null;
  const fine = onSale ? `${terms ? `${terms} ` : ''}Payment is charged to your ${plat === 'android' ? 'Google Play' : plat === 'ios' ? 'Apple ID' : 'store'} account at confirmation.`
    : hasPro ? 'Your data stays yours.'
      : sale === 'here' ? (loading ? '' : 'The store isn’t answering, so nothing can be bought right now. Nothing has been charged.')
        : sale === 'apps' ? 'Pro is bought in the iPhone and Android apps. The price is shown there before you pay, and you can cancel any time in the store.'
          : 'Pro isn’t on sale yet, so there is nothing to pay. Everything free stays free.';
  const legal = (key, label) => <a href={`/${key}`} onClick={e => { if (onOpenLegal) { e.preventDefault(); onOpenLegal(key); } }}>{label}</a>;
  const forCap = head.kind === 'cap';
  const action = (
    <div className="cx-pw-act">
      {hasPro ? <Button variant="primary" block onClick={onManage}>Manage in Settings</Button>
        : onSale ? <Button variant="primary" block onClick={() => buy(chosen)} disabled={!!purchasing || !chosen} data-testid="cx-paywall-buy">{buyLabel}</Button>
          : loading ? <Button variant="primary" block disabled>Loading…</Button>
            : forCap ? <Button variant="primary" block onClick={onClose}>Got it</Button>
              : (
                <div className="cx-pw-two">
                  <Button onClick={onClose}>Not now</Button>
                  <Button variant="primary" onClick={wearIt} data-testid="cx-paywall-wear">{wearing ? `Go on wearing ${nameOf(look)}` : `Wear ${nameOf(look)} until midnight`}</Button>
                </div>
              )}
      <p data-testid="cx-paywall-fine">{fine}</p>
      {error && <p className="cx-danger" role="alert">{error}</p>}
      {restoreMsg && <p role="status">{restoreMsg}</p>}
      <div className="cx-pw-legal">
        {/* nothing can be bought on the web, so there is nothing to restore there */}
        {!hasPro && (onSale || isNativeApp()) && <button type="button" onClick={restore} disabled={restoring}>{restoring ? 'Restoring…' : 'Restore purchases'}</button>}
        {legal('terms', 'Terms')}{legal('privacy', 'Privacy')}
      </div>
    </div>
  );

  // ── The parts ──
  const near = n => PRO_LOOKS[(PRO_LOOKS.indexOf(look) + n + PRO_LOOKS.length) % PRO_LOOKS.length], other = theme === 'dark-os' ? 'cream-pro' : 'dark-os';
  const arrows = (e, i) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const j = (i + d + PRO_LOOKS.length) % PRO_LOOKS.length;
    setLook(PRO_LOOKS[j]); e.currentTarget.parentElement.children[j]?.focus();
  };
  const looks = (
    <section className="cx-pw-looks" aria-label="Whole looks">
      <div className="cx-pw-stage">
        {wide ? <><MiniHub facts={facts} hex={hexOf(look)} theme={theme} device="desktop" /><MiniHub facts={facts} hex={hexOf(look)} theme={other} /></>
          : <><MiniHub facts={facts} hex={hexOf(near(-1))} theme={theme} className="is-side" /><MiniHub facts={facts} hex={hexOf(look)} theme={theme} className="is-mid" /><MiniHub facts={facts} hex={hexOf(near(1))} theme={theme} className="is-side" /></>}
      </div>
      <div className="cx-pw-pick">
        <p><b>{nameOf(look)}</b><small>{pairOf(look)}</small></p>
        <div role="radiogroup" aria-label="Look">
          {PRO_LOOKS.map((id, i) => {
            const v = lookVars(id, 'dark-os');
            return <button key={id} type="button" role="radio" aria-checked={id === look} tabIndex={id === look ? 0 : -1} aria-label={nameOf(id)} onClick={() => setLook(id)} onKeyDown={e => arrows(e, i)}><i style={{ background: v['--cx-hero'] }} /><i style={{ background: v['--cx-climb'] }} /><i style={{ background: v['--cx-step'] }} /></button>;
          })}
        </div>
      </div>
      <h3>Nine whole looks, and a pair of your own</h3>
      <p>Every page changes, in Dark and in Light. This is your own Hub, drawn small, in one of them. <button type="button" className="cx-pw-a" onClick={wearIt}>{wearing ? 'Go on wearing it' : `Wear ${nameOf(look)} until midnight`}</button>, free.</p>
    </section>
  );
  const limits = (
    <section className="cx-pw-limits">
      <h3 id="cx-pw-limits">No limits on what you keep</h3>
      <table aria-labelledby="cx-pw-limits">
        <thead><tr><th scope="col"><span className="cx-sr">What</span></th><th scope="col">Free</th><th scope="col">Pro</th></tr></thead>
        <tbody>
          {limitRows(FREE_CAPS, head.capKey, FREE_FRIEND_CAP).map(r => (
            <tr key={r.key} className={r.hit ? 'is-hit' : ''}><th scope="row">{r.label}{r.hit && <small>What you reached</small>}</th><td>{r.free}</td><td>No limit</td></tr>
          ))}
        </tbody>
      </table>
      <p>AI food scans go from {FREE_CAPS.aiScans.limit} a week to 40 a day. Search and barcode never run out.</p>
    </section>
  );
  const plans = onSale && (
    <div className="cx-pw-plans" role="radiogroup" aria-label="Choose a plan">
      {sorted.map(pkg => {
        const on = chosen?.identifier === pkg.identifier, yearly = pkg.identifier === '$rc_annual', per = packagePeriod(pkg);
        const line = introLine(pkg) || (yearly ? [perMonthLine(pkg), perDayLine(pkg)].filter(Boolean).join(', ') : 'Billed every month');
        return (
          <button key={pkg.identifier} type="button" role="radio" aria-checked={on} className={on ? 'is-on' : ''} onClick={() => setPicked(pkg.identifier)} disabled={!!purchasing}>
            <i aria-hidden="true" />
            <span><b>{PACKAGE_LABEL[pkg.identifier] || pkg.product?.title || 'Plan'}{yearly && saving && <em>Save {saving.pct}%</em>}</b><small>{line}</small></span>
            <span className="is-price"><b>{pkg.product?.priceString || ''}</b>{per && per !== 'lifetime' && <small>a {per}</small>}</span>
          </button>
        );
      })}
    </div>
  );
  const free = (
    <section className="cx-pw-free">
      <h3>What stays free</h3>
      <ul>{staysFree(FREE_FRIEND_CAP).map(x => <li key={x}><Icon name="check" size={16} strokeWidth={2.6} />{x}</li>)}</ul>
      <p>Rating points and league places are never for sale.</p>
    </section>
  );
  const asks = (
    <section className="cx-pw-asks" aria-label="Questions">
      {proQuestions(storeName(plat), proIsLive).map(x => <details key={x.q}><summary>{x.q}<Icon name="plus" size={16} /></summary><p>{x.a}</p></details>)}
      <details>
        <summary>Free and Pro, side by side<Icon name="plus" size={16} /></summary>
        <table>
          <thead><tr><th scope="col"><span className="cx-sr">Feature</span></th><th scope="col">Free</th><th scope="col">Pro</th></tr></thead>
          <tbody>{sideBySide(FREE_CAPS, head.capKey).map(r => <tr key={r.key}><th scope="row">{r.label}</th><td>{r.free}</td><td>{r.pro}</td></tr>)}</tbody>
        </table>
      </details>
    </section>
  );
  const test = PRICE_TEST.on && sale === 'none' && !hasPro && !isNativeApp() && <PriceQuestion S={S} update={update} what={wanted ? nameOf(wanted) : 'Pro'} />;
  const tag = head.tag && <p className="cx-pw-tag">{head.tag}</p>;
  const sub = <p className="cx-pw-sub">{head.sub}</p>;
  const room = forCap && <RoomForOne S={S} capKey={head.capKey} />;
  const body = hasPro ? null : <>{room}{forCap && head.capKey !== 'habits' ? <>{limits}{looks}</> : <>{looks}{limits}</>}</>;

  if (wide) return <Wide title={head.title} onClose={onClose} main={<>{sub}{body}</>} side={<>{tag}{plans}{test}{action}{!hasPro && <>{free}{asks}</>}</>} />;
  return (
    <Sheet title={head.title} onClose={onClose} footer={action} testId="cx-paywall" className="cx-pw at-phone">
      {sub}{test}
      {!hasPro && <>{body}{plans}{free}{asks}</>}
    </Sheet>
  );
}
