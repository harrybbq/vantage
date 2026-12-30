import { useState, useEffect, useRef, useMemo, useCallback, lazy, Suspense } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { supabase } from './lib/supabase';
import { useVisionBoardState, hasLocalStorageData, clearLocalStorageData } from './hooks/useVisionBoardState';
import { SubscriptionProvider } from './context/SubscriptionContext';
import { activeHabits } from './lib/habits/finished';
import { useTierLimits } from './hooks/useTierLimits';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import AuthScreen from './components/AuthScreen';
import PhoneSignIn from './components/auth/PhoneSignIn';
import SignInMoment from './components/auth/SignInMoment';
import { sessionArrived, shouldPlayMoment } from './lib/auth/signInMoment';
import { skipBootThisOpen } from './lib/boot/veto';
import { parseInvitePath, peekPendingInvite, takePendingInvite } from './lib/friends/invites';
import Nav from './components/Nav';
import PageHeader from './components/PageHeader';
import HubSection from './components/HubSection';
import MobileHubSection from './components/mobile/MobileHubSection';
import SettingsSection from './components/SettingsSection';
import { OWNER_SURFACES_IN_BUILD } from './lib/native/ownerSurfaces';
import { parseSecurityLink } from './lib/security/deepLink';
import { SCHEMES, applyScheme, applyTheme, resolveEffectiveTheme, schemeFromHex, currentAccentHex } from './components/SettingsSection';
import { useApplyDesign, DesignProvider } from './hooks/useDesign';
import { isConsoleFamily, DESIGN_PICKED_EVENT } from './lib/design/design';
import { isNewCohort } from './lib/account/cohort';
// Console redesign mount points (src/design/console/README.md). Each area's
// entry module is owned by that area's agent; null = classic renders.
import DesignSlot from './design/DesignSlot';
import { ConsoleHub } from './design/console/hub';
import { ConsoleTrack, ConsoleHoliday } from './design/console/track';
import {
  ConsoleHabits, ConsoleSettings, ConsoleAchievements, ConsoleShop, ConsoleLeaderboard, ConsoleFriends, ConsoleHonours,
  ConsolePaywall, ConsoleAuth,
} from './design/console/sweep';
import { ownCounts } from './design/console/sweep/paywallCopy';
// The climb (src/design/climb/README.md): its own screens, where drawn. null = the console's.
import { ClimbHub, ClimbSettings, ClimbPaywall, ClimbShell, ClimbOnboarding, ClimbOverlay } from './design/climb';
import { useTryLook, forgetTriedLook } from './lib/design/tryLook';
import { forgetLooksMet } from './design/climb/looks/met';
// Console chrome (SHELL): sidebar, top bar, phone app bar, tab bar, More.
// Lazy, so classic never downloads it.
const ConsoleShell = lazy(() => import('./design/console/shell/ConsoleShell'));
import { useSubscriptionContext } from './context/SubscriptionContext';
import Modals from './components/Modals';
import PaywallModal from './components/PaywallModal';
import HubFooter from './components/HubFooter';
import { isRetiredWidget } from './lib/widgets/retired';
import CoinToast from './components/CoinToast';
import NoticeBanner from './design/console/notices/NoticeBanner';
import { HonourMoment, LeagueMoment } from './design/console/notices/Moments';
import RecentSheet from './design/console/notices/RecentSheet';
import AskHost from './design/console/AskHost';
import { useNoticeQueue } from './hooks/useNoticeQueue';
import { useLeagueResult } from './hooks/useLeagueResult';
import { toNotice } from './lib/notices/notice';
import { MoneyProvider } from './lib/money/MoneyContext';
import { moneyShown } from './lib/money/build';
import { hasMoneyData } from './lib/money/gate';
import MoneyMovedNotice from './components/MoneyMovedNotice';
import ConnectToast from './components/ConnectToast';
import CommandPalette from './components/CommandPalette';
import ShortcutsModal from './components/ShortcutsModal';
import PublicPage from './components/PublicPage';
import { resolvePublicPage, settingsRequest } from './lib/support';
import { dropRetiredKeys } from './lib/state/retiredKeys';
import ConsentHost from './components/consent/ConsentHost';
import CookieBanner from './components/CookieBanner';
import InstallPrompt from './components/InstallPrompt';
import { hasLoggedSomething } from './lib/native/installPrompt';
import { meaningfulEvidence } from './lib/state/meaningful';
import Onboarding from './components/onboarding/Onboarding';
import { pickById, markInvited } from './lib/onboarding/onboarding';
import { shareInvite } from './lib/onboarding/shareInvite';
import { ONBOARDING_DO_EVENT, ADD_TRACKER } from './lib/onboarding/bus';
import { withoutExamples } from './lib/trackers/examples';
import { OPEN_PAYWALL_EVENT } from './lib/paywallBus';
import { useDeviceCalendar } from './hooks/useDeviceCalendar';
import { withDeviceEvents } from './lib/calendar/device';
import BackgroundCropModal from './components/BackgroundCropModal';
import VisionsModal from './components/VisionsModal';
import { useIsOwner } from './hooks/useIsOwner';
import { useCapacitor, haptic } from './hooks/useCapacitor';
import { useIsMobile } from './hooks/useIsMobile';
import { useVisions } from './lib/visions/useVisions';
import { useWhoopAutoSync } from './lib/whoopClient';
import { useOuraAutoSync } from './lib/ouraClient';
import { useAutomations } from './hooks/useAutomations';
import { usePublishProfile } from './lib/friends/usePublishProfile';
import { MutesProvider } from './lib/friends/useMutes';
import { BlockedNoticeHost } from './components/friends/StayingSafe';
import { useConsentLedger } from './lib/consent/ledger';
import { useRatings } from './hooks/useRatings';
import { useCoinGrants } from './hooks/useCoinGrants';
import BottomTabBar from './components/mobile/BottomTabBar';
import MoreDrawer from './components/mobile/MoreDrawer';
import MobileAppBar from './components/mobile/MobileAppBar';
import { registerPushToken, handleIncomingPush } from './lib/push/handlers';
import NotificationPermissionPrompt, { hasAskedPushPrePrompt } from './components/NotificationPermissionPrompt';
import BootSequence from './components/BootSequence';
import { compressImageDataUrl, compressBackground } from './lib/image/compress';
import {
  pageKey, pictureOn, fxOn, classicKey, classicFxKey, sharedWith, pagesWithPictures, roomFor, fits, nameList,
  withPicture, withoutPicture, withShared, withFx,
} from './lib/backgrounds/pages';
import WidgetBoundary from './components/WidgetBoundary';
import SaveStatusPill from './components/SaveStatusPill';
import { clearLocalUserData } from './lib/state/clearLocal';
import { installGlobalErrorHandlers } from './lib/telemetry/reportError';

// window.onerror + unhandledrejection → client-error reports (item 77).
installGlobalErrorHandlers();
import { initDeepLinks } from './lib/native/deepLinks';
import { WEARABLE_RETURN_EVENT } from './lib/native/wearableConnect';
import TermsAcceptanceSheet from './components/TermsAcceptanceSheet';
import WebAccessBoundary from './components/webaccess/WebAccessBoundary';
import { useWebAccess } from './components/webaccess/useWebAccess';
import { useBuildGate } from './components/buildgate/useBuildGate';
import BuildGateBoundary from './components/buildgate/BuildGateBoundary';
import { loadWebAccessMode } from './lib/webAccessClient';
import { isGated, inviteAppOnly } from './lib/webAccess';

// Web gate (item 131): ask for the mode now, alongside getSession, so the
// answer is usually here before the session is. Native: no request.
loadWebAccessMode();
// The app-store page — only a gated web visitor ever loads it.
const WebAccessGate = lazy(() => import('./components/webaccess/WebAccessGate'));
const UpdateRequired = lazy(() => import('./components/buildgate/UpdateRequired'));

// Owner-only surfaces, absent from native builds (lib/native/ownerSurfaces.js).
// Lazy so the flag can drop them: with VITE_NATIVE_BUILD set these fold
// to null and Rollup never emits their chunks.
const UpgradeSection = OWNER_SURFACES_IN_BUILD ? lazy(() => import('./components/upgrade/UpgradeSection')) : null;
const AdminEditModal = OWNER_SURFACES_IN_BUILD ? lazy(() => import('./components/AdminEditModal')) : null;
// The minimised Lifts workout (owner-only): mounted only while S.lifts.active exists, so it never loads otherwise.
const LiftsMiniBar = OWNER_SURFACES_IN_BUILD ? lazy(() => import('./components/upgrade/lifts/workout/MiniBar')) : null;
// /invite/<code> — a friend's invite link. Lazy: almost no page load is one.
const InviteLanding = lazy(() => import('./components/friends/InviteLanding'));
const InvitePill = lazy(() => import('./components/friends/InviteLanding').then(m => ({ default: m.InvitePill })));

// Sections that are not the first screen load on demand, so the hub
// paints without first downloading Track, Shop, Achievements and the
// rest. The Hub stays eager (it IS the first screen) and so does
// Settings: App and HubSection import its theme helpers statically,
// which would pin it in the main chunk anyway, and the WHOOP/Oura OAuth
// return lands on it directly.
//
// Board warms every section at idle (see the prefetch effect), so a tap
// normally finds its chunk already here — and a tab left open across a
// deploy already holds its chunks rather than asking for hashes the new
// deploy no longer serves.
//
// Why not plain lazy(): a lazy component suspends on its first render
// even when its module has already arrived, and React holds a revealed
// Suspense boundary back for up to ~500 ms — the page would fade in
// empty and then pop. Once preloaded, lazySection renders the module
// directly. The choice is made once per mount (useState) so a section
// never swaps component type, and state, under itself.
function lazySection(load) {
  let loaded = null;
  const preload = () => load().then(m => { loaded = m; return m; });
  const Lazy = lazy(preload);
  function Section(props) {
    const [Impl] = useState(() => (loaded ? loaded.default : Lazy));
    return <Impl {...props} />;
  }
  Section.preload = preload;
  return Section;
}
const AchievementsSection  = lazySection(() => import('./components/AchievementsSection'));
const TrackSection         = lazySection(() => import('./components/TrackSection'));
const ShopSection          = lazySection(() => import('./components/ShopSection'));
const HolidaySection       = lazySection(() => import('./components/HolidaySection'));
const HabitsSection        = lazySection(() => import('./components/HabitsSection'));
const MobileHabitsSection  = lazySection(() => import('./components/mobile/MobileHabitsSection'));
const MobileFriendsSection = lazySection(() => import('./components/mobile/MobileFriendsSection'));
const LeaderboardSection   = lazySection(() => import('./components/LeaderboardSection'));
const LAZY_SECTIONS = [
  AchievementsSection, TrackSection, ShopSection, HolidaySection,
  HabitsSection, MobileHabitsSection, MobileFriendsSection, LeaderboardSection,
];

const pageMotion = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -10 },
  transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] },
};
// Console pages fade only (Direction A: 200 ms, the Lifts ease), and stand
// still under prefers-reduced-motion. Classic keeps pageMotion as it was.
const consoleMotion = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: { duration: 0.2, ease: [0.2, 0.7, 0.2, 1] },
};
const consoleMotionStill = { initial: false, animate: { opacity: 1 }, exit: { opacity: 1 }, transition: { duration: 0 } };

// ── Background helpers ────────────────────────────────────────────────────
// Backgrounds used to live in localStorage (device-local), which meant they
// didn't follow the account between mobile and desktop. They now live in the
// synced state (S.backgrounds). These helpers only handle the one-time
// migration off the old localStorage key.
const LEGACY_BG_KEY = 'vb4_bg';
function loadLegacyBgs() {
  try { return JSON.parse(localStorage.getItem(LEGACY_BG_KEY) || '{}'); } catch { return {}; }
}

// compressImageDataUrl moved to lib/image/compress.js so the profile
// photo uploaders can share it.

// Maps add-modal IDs to the free-tier cap key + a fn that counts current items
// for that key. Anything not listed here is unmetered.
const MODAL_CAPS = {
  addLinkModal:        { key: 'links',        count: S => (S.links || []).length },
  addAchievementModal: { key: 'achievements', count: S => (S.achievements || []).length },
  addTrackerModal:     { key: 'trackers',     count: S => (S.trackers || []).length },
  addShopModal:        { key: 'shopItems',    count: S => (S.shopItems || []).length },
  addHolidayModal:     { key: 'holidays',     count: S => (S.holidays || []).length },
  addHabitModal:       { key: 'habits',       count: S => activeHabits(S).length },   // a finished one frees its place
};

/** For `paywall:<capKey>`, how many of that thing the account has now (console paywall copy). */
function paywallCount(openId, S) {
  if (typeof openId !== 'string' || !openId.startsWith('paywall:')) return null;
  const key = openId.slice('paywall:'.length);
  const cap = Object.values(MODAL_CAPS).find(c => c.key === key);
  return cap ? cap.count(S) : null;
}

function Board({ userId, userEmail, userCreatedAt = null, onSignOut, initialSettings, onReady }) {
  const {
    S, update, loading, hydrated, justMigrated, dismissMigrationBanner,
    loadError, retryLoad, startFresh, restoreFromBackup, hasBackup,
    saveStatus, flushNow,
  } = useVisionBoardState(userId);

  // Explicit sign-out (the Nav and Settings buttons — never a session
  // that simply expired): save anything pending, then remove this
  // device's copies of the user's data (item 56). If the save can't
  // land, ask before discarding it. On a load error the local backup
  // may be the only good copy, so it is left in place.
  async function handleExplicitSignOut() {
    const flushed = await flushNow();
    if (!flushed.ok && !window.confirm(
      'Your latest changes haven\'t reached the cloud yet. Sign out anyway and discard them?'
    )) return;
    await onSignOut();
    if (!loadError) { await clearLocalUserData(userId); forgetTriedLook(); forgetLooksMet(); }
  }
  const { atLimit } = useTierLimits();
  const { hasPro } = useSubscriptionContext();
  // The phone's calendar (iOS app, Pro): read on the device, held in
  // memory, and handed to the calendar surfaces as a view of S whose
  // extra events cannot be saved — see lib/calendar/device.js. `S`
  // itself, and every write, stays exactly as it was.
  const deviceEvents = useDeviceCalendar(hasPro);
  const { isOwner, checked: ownerChecked } = useIsOwner(userId);
  // ── Design switch (console redesign foundation; src/design/console/README.md) ──
  // 'classic' | 'console' from S.design. Accounts created from the Nov 2026
  // cut-over on default to console (lib/account/cohort.js); for earlier
  // accounts it stays an owner preview until the launch flip. Sets <html data-design> + the console accent vars; provided
  // to the tree below via <DesignProvider>. Must stay above any early return.
  const trying = useTryLook();   // a look worn until midnight (climb only; a note on this device, never in S)
  const design = useApplyDesign(S, {
    isOwner,
    accent: currentAccentHex(S),
    second: S.colorScheme === 'custom' ? S.customStep || null : null,   // their own top step (climb only)
    trying: SCHEMES.find(s => s.id === trying?.id)?.em || null,
    theme: resolveEffectiveTheme(S.theme || 'cream-pro'),
    createdAt: userCreatedAt,
  });
  // ── end design switch ──
  const isConsole = isConsoleFamily(design);
  const isClimb = design === 'climb';
  // The climb leaves out the two example trackers an account was made with
  // and never used (lib/trackers/examples.js). A view, like the calendar's
  // above: S keeps them, every write goes to S, and every other design
  // shows them.
  const viewS = useMemo(() => (isClimb ? withoutExamples(S) : S), [isClimb, S]);
  const calendarS = useMemo(() => withDeviceEvents(viewS, deviceEvents), [viewS, deviceEvents]);
  const Shell = (isClimb && ClimbShell) || ConsoleShell;
  const Welcome = (isClimb && ClimbOnboarding) || Onboarding;
  const reduceMotion = useReducedMotion();
  const pm = !isConsole ? pageMotion : (reduceMotion ? consoleMotionStill : consoleMotion);
  // Passive WHOOP sync — refreshes vitals/burn whenever the app opens or
  // regains focus (throttled), so data stays fresh without visiting Track.
  useWhoopAutoSync(S, update);
  useOuraAutoSync(S, update);
  // What the app can work out for itself: trackers filled from readings
  // that already arrived, and renewal dates carried forward. Runs after
  // the syncs above, writes nothing when there is nothing to write.
  // `hydrated`, not `loading`: `loading` goes false on the optimistic
  // paint, so this used to run its pass against the local backup and
  // have the result thrown away when the cloud copy landed.
  useAutomations(S, update, !hydrated);
  // Owner admin edit modal — opened via right-click on OVR / coin chip
  // (handlers in PageHeader + MobileAppBar + RatingsPanel).
  const [adminEdit, setAdminEdit] = useState(null); // 'rating' | 'coins' | null
  // Global owner-only handlers:
  //   1. Coin chip uses data-admin-target='coins' (caught here via
  //      capture-phase contextmenu so the React handler can't preventDefault
  //      first).
  //   2. The Ratings module is wrapped in the hub-module right-click menu
  //      already, so we expose a 'vantage:admin-edit' CustomEvent the menu
  //      fires when an owner clicks its admin row — see HubModuleMenu.
  //   window.__vantageOwner is set so HubModuleMenu can detect ownership
  //   without prop-threading through HubSection.
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.__vantageOwner = !!isOwner;
    }
    if (!isOwner) return;
    const onCtx = e => {
      const el = e.target.closest && e.target.closest('[data-admin-target]');
      if (!el) return;
      const target = el.getAttribute('data-admin-target');
      if (target !== 'rating' && target !== 'coins') return;
      e.preventDefault();
      e.stopPropagation();
      setAdminEdit(target);
    };
    const onEvt = e => {
      const t = e.detail;
      if (t === 'rating' || t === 'coins') setAdminEdit(t);
    };
    // Capture phase so we run before React's bubbling handlers.
    document.addEventListener('contextmenu', onCtx, true);
    document.addEventListener('vantage:admin-edit', onEvt);
    return () => {
      document.removeEventListener('contextmenu', onCtx, true);
      document.removeEventListener('vantage:admin-edit', onEvt);
    };
  }, [isOwner]);
  // Visions catalogue modal — global "view what visions exist + which
  // ones you've unlocked". Triggered from Settings + a coin-wallet
  // menu option.
  const [visionsOpen, setVisionsOpen] = useState(false);
  // Normally the hub. The exception is coming back from a WHOOP or Oura
  // OAuth round trip: those land on the app root with `?whoop=connected`,
  // and the panel that reads that parameter lives in Settings › Tools —
  // a section that isn't mounted unless you're on it, so landing on the
  // hub would leave the redirect unread and the device unconnected.
  // SettingsSection runs the same test to pick the Tools tab.
  // A Security deep link (/?upgrade=security&ticket=<id> — what the
  // owner's phone alert opens) starts on Upgrade; UpgradeSection reads
  // the rest and re-checks the owner before showing anything.
  const [activeSection, setActiveSection] = useState(() => {
    if (typeof window === 'undefined') return 'hub';
    // Arrived from /support or /delete-account's "take me there" button.
    if (initialSettings) return 'settings';
    if (/[?&](whoop|oura)=/.test(window.location.search)) return 'settings';
    if (OWNER_SURFACES_IN_BUILD && parseSecurityLink(window.location.search)) return 'upgrade';
    return 'hub';
  });
  // The owner's switch swaps the whole Settings page. Land on the tab the
  // switch is on, so the way back is still in front of them.
  useEffect(() => {
    const go = () => setSettingsTab({ tab: 'appearance', n: Date.now() });
    window.addEventListener(DESIGN_PICKED_EVENT, go);
    return () => window.removeEventListener(DESIGN_PICKED_EVENT, go);
  }, []);
  const [openModal, setOpenModal] = useState(null);
  const [coinToast, setCoinToast] = useState({ message: '', type: '', visible: false });
  const [localDataExists, setLocalDataExists] = useState(() => hasLocalStorageData());
  const [noBanner, setNoBanner] = useState(() => localStorage.getItem('vb4_no_banner') === '1');
  // Backgrounds live in synced state (S.backgrounds) so they follow the
  // account across devices (see the migration effect below), a picture a
  // page: lib/backgrounds/pages.js has the keys and the rules. Classic's
  // pages keep their own tab, so they say which one is open (`onView`).
  const [classicView, setClassicView] = useState({});
  const setTrackView = useCallback(v => setClassicView(prev => (prev.track === v ? prev : { ...prev, track: v })), []);
  const setGoalsView = useCallback(v => setClassicView(prev => (prev.achievements === v ? prev : { ...prev, achievements: v })), []);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [legalPage, setLegalPage] = useState(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const isMobile = useIsMobile();

  // Native plugins (no-op on web).
  // Push handlers delegate to src/lib/push/handlers.js — that module
  // owns the routing logic so this file stays slim. handleIncomingPush
  // takes a fresh `actions` bag each call so it always sees the
  // current navigate/showToast closures rather than stale ones.
  useCapacitor({
    onPushToken: token => {
      registerPushToken(userId, token, /* platform inferred server-side */ 'unknown');
    },
    onPushMessage: msg => {
      handleIncomingPush(msg, {
        navigate,
        showToast: showCoinToast,
        prefs: S.notifications,
      });
    },
  });
  const bgInputRef = useRef(null);
  const coinToastTimer = useRef(null);

  // Apply stored colour scheme once state loads. While a look is being
  // tried (climb only) the older sheets' accent follows it too.
  const triedScheme = isClimb ? trying?.id || null : null;
  const wasTrying = useRef(false);
  useEffect(() => {
    const tried = triedScheme && SCHEMES.find(s => s.id === triedScheme);
    if (tried) { wasTrying.current = true; applyScheme(tried); return; }
    if (wasTrying.current && !S.colorScheme) applyScheme(SCHEMES[0]);
    wasTrying.current = false;
    if (S.colorScheme === 'custom' && S.customColor) {
      applyScheme(schemeFromHex(S.customColor));
    } else if (S.colorScheme) {
      const scheme = SCHEMES.find(s => s.id === S.colorScheme);
      if (scheme) applyScheme(scheme);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [S.colorScheme, S.customColor, triedScheme]);

  // One-time migration: backgrounds used to be stored device-locally in
  // localStorage('vb4_bg'). Move any found into the synced state so they
  // follow the account, then clear the legacy key. Won't clobber if the
  // account already has synced backgrounds.
  const bgMigratedRef = useRef(false);
  useEffect(() => {
    if (loading || bgMigratedRef.current) return;
    bgMigratedRef.current = true;
    const legacy = loadLegacyBgs();
    const keys = Object.keys(legacy);
    if (!keys.length) return;
    if (Object.keys(S.backgrounds || {}).length > 0) {
      try { localStorage.removeItem(LEGACY_BG_KEY); } catch {}
      return;
    }
    (async () => {
      const out = {};
      for (const k of keys) out[k] = await compressImageDataUrl(legacy[k]);
      update(prev => ({ ...prev, backgrounds: { ...(prev.backgrounds || {}), ...out } }));
      try { localStorage.removeItem(LEGACY_BG_KEY); } catch {}
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  // Owner-retired saved-state keys (lib/state/retiredKeys.js — today only
  // moodLog, deleted by the owner's decision of 2026-10-20). Runs once,
  // after hydration, removes only the listed keys and returns the same
  // object when there's nothing to remove, so it never queues a save for
  // an account that has none of them.
  const retiredKeysRef = useRef(false);
  useEffect(() => {
    if (loading || retiredKeysRef.current) return;
    retiredKeysRef.current = true;
    update(prev => dropRetiredKeys(prev));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  // One-time cleanup: drop layout pointers to withdrawn widgets, so a
  // Mood card someone had pinned doesn't linger as an empty shell.
  // Deliberately narrow — it filters the two layout arrays and spreads
  // everything else through untouched.
  const retiredPrunedRef = useRef(false);
  useEffect(() => {
    if (loading || retiredPrunedRef.current) return;
    const stale = list => (list || []).some(w => isRetiredWidget(w.type));
    if (!stale(S.hubWidgets) && !stale(S.mobileWidgets)) return;
    retiredPrunedRef.current = true;
    update(prev => ({
      ...prev,
      hubWidgets: (prev.hubWidgets || []).filter(w => !isRetiredWidget(w.type)),
      mobileWidgets: (prev.mobileWidgets || []).filter(w => !isRetiredWidget(w.type)),
    }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, S.hubWidgets, S.mobileWidgets]);

  // Apply the stored theme. No longer tier-dependent — both themes are
  // free, so this only has to land the two retired ids (`cream`, `dark`)
  // on their replacements, which is deterministic and needs no wait.
  useEffect(() => {
    const saved = S.theme || 'cream-pro';
    const effective = applyTheme(saved);
    // Write the resolved id back so a retired preference is only
    // translated once. This used to wait on `tierLoading`, because
    // resolution depended on an entitlement that starts out unknown and
    // a premature write silently downgraded Pro users. It no longer
    // depends on anything asynchronous, so there is nothing to wait for
    // — and only this one key is touched.
    if (effective !== saved) {
      update(prev => ({ ...prev, theme: effective }));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [S.theme]);

  // The new design keeps notices in a line and shows them one at a time
  // under the page title (design/console/notices). Classic keeps its pill.
  // Every caller still comes through showCoinToast with the same string.
  const notices = useNoticeQueue();
  function showCoinToast(msg, isEarn, duration, action) {
    const type = isEarn ? 'earn' : (msg.includes('Need') ? 'error' : 'spend');
    if (isConsole) {
      if (isEarn) haptic('HEAVY');
      notices.push(toNotice(msg, type, { duration, action }));
      return;
    }
    // 30-day streak toast stays 4 s; default 2.6 s
    const ms = duration ?? (msg.includes('30 day streak') ? 4000 : 2600);
    if (isEarn) haptic('HEAVY');
    setCoinToast({ message: msg, type, visible: true, action });
    clearTimeout(coinToastTimer.current);
    coinToastTimer.current = setTimeout(() => setCoinToast(t => ({ ...t, visible: false })), ms);
  }

  // Visions runtime — derives the user's level/xp from their state
  // and stamps newly-met visions (with a toast). See src/lib/visions.
  // The hook is safe to call before state has loaded; it just won't
  // stamp anything until S has the shape it expects.
  // Auto-trigger the push pre-prompt the first time a vision unlocks
  // — it's the celebratable moment we want to ride. The pre-prompt's
  // own localStorage guard ensures this fires at most once per device,
  // even if a flurry of unlocks arrives in the same session.
  const [pushPrePromptOpen, setPushPrePromptOpen] = useState(false);
  // Vision toasts carry a way in to the catalogue. Without it the toast
  // is the only place a vision is ever mentioned and the list itself is
  // three taps deep in Settings — which is exactly how a playtester
  // ended up unlocking one and never finding where it lived.
  // In the new design an honour is a moment, not a line of text: the ids
  // earned are collected here and HonourMoment shows them (several at
  // once are one sheet). The push pre-prompt waits for that sheet to
  // close, so two things never open on top of each other.
  const [honourIds, setHonourIds] = useState([]);
  const prePromptWaiting = useRef(false);
  const showVisionToast = (msg, isEarn, duration) => {
    if (isConsole || design === 'wait') return;   // 'wait': the climb's styles are on their way, and it shows the moment
    showCoinToast(msg, isEarn, duration, { label: 'See all', onClick: () => setVisionsOpen(true) });
  };
  const visionState = useVisions(viewS, update, showVisionToast, id => {
    if (isConsole || design === 'wait') {
      haptic('HEAVY');
      setHonourIds(prev => (prev.includes(id) ? prev : [...prev, id]));
      if (!hasAskedPushPrePrompt()) prePromptWaiting.current = true;
      return;
    }
    if (!hasAskedPushPrePrompt()) setPushPrePromptOpen(true);
  });
  const closeHonours = () => {
    setHonourIds([]);
    if (prePromptWaiting.current) { prePromptWaiting.current = false; setPushPrePromptOpen(true); }
  };

  // Publish the user's friend-facing slice (display_name, level,
  // public_stats heatmap + wins) to Supabase so friends can see it.
  // Debounced inside the hook; safely no-ops if the social schema
  // hasn't been applied yet.
  usePublishProfile(userId, S, hasPro, visionState, { hydrated, loadError, update });
  // Durable consent record + save-on-grant (item 99, lib/consent/ledger.js).
  useConsentLedger(userId, S?.consent, hydrated, flushNow);

  // Warm the lazy section chunks once the hub is up and the browser is
  // idle, so the first tap on Track or Shop doesn't wait on the network
  // (see lazySection). A failed prefetch is harmless — the section
  // simply loads when it is opened.
  useEffect(() => {
    if (!hydrated) return;
    const warm = () => LAZY_SECTIONS.forEach(section => section.preload().catch(() => {}));
    const ric = window.requestIdleCallback;
    const id = ric ? ric(warm, { timeout: 4000 }) : setTimeout(warm, 2500);
    return () => (ric ? window.cancelIdleCallback(id) : clearTimeout(id));
  }, [hydrated]);

  // Ranked categories (F5 Sprint 3). Local recompute updates S.ratings
  // on a 1.5s debounce; server recompute fires the Netlify function on
  // a 30s debounce to update profiles.ratings (friend-visible truth).
  // friendCount comes from useFriends below — but to avoid a circular
  // import we pass 0 here; the social-rating component reads friend
  // count separately. TODO: thread real friendCount once F5 is fully
  // wired into the friends rail.
  useRatings(userId, S, update, 0, hydrated);

  // Monday's league winnings. The server records what is owed in
  // coin_grants and the client credits itself once — coins live in the
  // state JSON, which the server does not rewrite. See the hook.
  useCoinGrants(userId, update, showCoinToast);
  // Monday's league result, once (new design). Read from league_weeks; fails soft.
  const league = useLeagueResult(userId, isConsole && hydrated);
  // Money is the owner's only (2026-12-09): an account that already holds
  // some is told once, before anything else asks for attention.
  const moneyNoticeDue = hydrated && ownerChecked && !moneyShown(isOwner) && !S.moneyNoticeAt && hasMoneyData(S);

  // Which Settings tab an incoming navigation asked for, if any. The
  // nonce means two consecutive requests for the same tab both land —
  // tap your avatar, wander to Appearance, tap it again, go back to
  // Account.
  const [settingsTab, setSettingsTab] = useState(initialSettings || null);
  const [trackTab, setTrackTab] = useState(null);
  // The view each route is showing, for pages that hold more than one
  // (Track: calendar / diet / vitals · Achievements: goals / savings ·
  // Friends: friends / messages). The console's section tabs are places
  // made of a route and one of these (design/console/shell/nav.js), so
  // the shell reads it to light the right tab and the console pages
  // take their view from it. Session state only; classic ignores it.
  const [subTab, setSubTab] = useState({});
  // The friends rail can be told to switch from elsewhere (an unread
  // chip, a push): keep the tabs in step with it.
  useEffect(() => {
    const onTab = e => { if (e.detail === 'messages' || e.detail === 'friends') setSubTab(prev => ({ ...prev, friends: e.detail })); };
    window.addEventListener('vantage:friends-tab', onTab);
    return () => window.removeEventListener('vantage:friends-tab', onTab);
  }, []);

  // Native WHOOP / Oura return (lib/native/deepLinks): the app's version
  // of landing on `/?whoop=connected`. Go to Settings › Tools, where the
  // panel takes the parked result — it may not be mounted yet if the app
  // cold-started behind the browser. Never fires on the web.
  useEffect(() => {
    const go = () => { setSettingsTab({ tab: 'tools', n: Date.now() }); setActiveSection('settings'); };
    window.addEventListener(WEARABLE_RETURN_EVENT, go);
    return () => window.removeEventListener(WEARABLE_RETURN_EVENT, go);
  }, []);

  // navigate(route) or navigate(route, view): the second argument picks
  // the view of a page that has several (see subTab above). A bare
  // navigate('track') means the page's first view.
  function navigate(id, view = null) {
    // 'profile' is no longer a section of its own — the photo, name,
    // email and password it used to hold live in Settings → Account.
    // The id stays routable so existing callers (and any stale deep
    // link) land in the right place rather than on a blank screen.
    if (id === 'profile') {
      setSettingsTab({ tab: 'account', n: Date.now() });
      setActiveSection('settings');
      return;
    }
    // Track's tabs, addressed by name. The macros widget means "take me
    // to my food log", and landing on Track's Trackers tab made that a
    // second click every time.
    if (id === 'diet' || id === 'vitals' || id === 'trackers') {
      setTrackTab({ tab: id, n: Date.now() });
      setSubTab(prev => ({ ...prev, track: id }));
      setActiveSection('track');
      return;
    }
    let sub = typeof view === 'string' && view ? view : null;
    // Savings is the owner's only (lib/money/gate.js): the link lands on Goals.
    if (id === 'achievements' && sub === 'savings' && !moneyShown(isOwner)) sub = null;
    if (id === 'track' && sub) setTrackTab({ tab: sub, n: Date.now() });
    if (id === 'track' || id === 'achievements' || id === 'friends') setSubTab(prev => ({ ...prev, [id]: sub }));
    setActiveSection(id);
  }
  // The coin balance opens Recent in the new design (coins and honours by
  // day); classic keeps its Coin Wallet modal.
  const [recentOpen, setRecentOpen] = useState(false);
  function handleOpenModal(id) {
    if (isConsole && id === 'coinHistoryModal') { setRecentOpen(true); return; }
    // Intercept add-flows that have a free-tier cap. If the user is over,
    // open the paywall modal instead of the add modal.
    const baseId = typeof id === 'string' ? id.split(':')[0] : id;
    const cap = MODAL_CAPS[baseId];
    if (cap && atLimit(cap.key, cap.count(viewS))) {
      setOpenModal(`paywall:${cap.key}`);
      return;
    }
    setOpenModal(id);
  }
  function handleCloseModal() { setOpenModal(null); }

  // ── Onboarding: the overlay's stops and the hub's Getting started card ──
  // Friends is its own screen on a phone and the hub's rail on desktop.
  function onboardingGo(section, sub = null) {
    navigate(section === 'friends' && !isMobile ? 'hub' : section, sub);
  }
  // Open a pick's real first thing: its screen, then its real add flow
  // (handleOpenModal, so free-tier caps still apply). Friends shares the
  // invite link instead and returns shareInvite's result.
  function onboardingDo(id, from) {
    if (id === ADD_TRACKER) { handleOpenModal('addTrackerModal'); return undefined; }
    const p = pickById(id);
    if (!p) return undefined;
    onboardingGo(p.first.section, p.first.sub);
    if (p.first.modal) { handleOpenModal(p.first.modal); return undefined; }
    if (!p.first.invite) return undefined;
    return shareInvite().then(r => {
      if (r.ok) update(prev => markInvited(prev));
      if (from !== 'overlay') {
        if (r.ok && r.how === 'copied') showCoinToast('Invite link copied. Paste it to a friend.', false);
        else if (!r.ok && r.reason !== 'cancelled') showCoinToast(r.message || 'Couldn’t share your invite link.', false);
      }
      return r;
    });
  }
  // The hub's Getting started card asks for a pick's first thing by event
  // (lib/onboarding/bus). A ref keeps the listener on the current closure.
  const onboardingDoRef = useRef(onboardingDo);
  onboardingDoRef.current = onboardingDo;
  useEffect(() => {
    const run = e => { const id = e?.detail?.id; if (id) onboardingDoRef.current(id, 'hub'); };
    window.addEventListener(ONBOARDING_DO_EVENT, run);
    return () => window.removeEventListener(ONBOARDING_DO_EVENT, run);
  }, []);
  // Upsells from places with no handle on the modal state (lib/paywallBus).
  const openModalRef = useRef(handleOpenModal);
  openModalRef.current = handleOpenModal;
  useEffect(() => {
    const open = e => openModalRef.current(`paywall:${e?.detail?.key || 'generic'}`);
    window.addEventListener(OPEN_PAYWALL_EVENT, open);
    return () => window.removeEventListener(OPEN_PAYWALL_EVENT, open);
  }, []);

  // ── AI Coach verb dispatch ──
  // Called when a Pro user taps an action button inside a coach insight.
  function handleCoachAct(verb) {
    if (!verb) return;
    switch (verb.action) {
      case 'open-modal':
        if (verb.args?.modalId) handleOpenModal(verb.args.modalId);
        break;
      case 'navigate':
        if (verb.args?.section) navigate(verb.args.section);
        break;
      case 'split-achievement': {
        // Auto-creates 3 stepping-stone milestones and connects them
        // to the parent. Shown to the user via a toast so they know
        // something happened and can find them on the board.
        const id = verb.args?.id;
        if (!id) break;
        update(prev => {
          const parent = (prev.achievements || []).find(a => a.id === id);
          if (!parent) return prev;
          const baseCoins = Math.max(10, Math.floor((parent.coins || 60) / 4));
          const baseX = parent.x ?? 60;
          const baseY = parent.y ?? 60;
          const now = Date.now();
          const stones = [1, 2, 3].map(i => ({
            id: `a${now}-${i}`,
            name: `${parent.name} — Step ${i}`,
            desc: `Stepping stone ${i} of 3`,
            icon: '◆',
            x: baseX + i * 40,
            y: baseY + 180,
            completed: false,
            coins: baseCoins,
          }));
          const newConnections = stones.map(s => [s.id, parent.id]);
          return {
            ...prev,
            achievements: [...(prev.achievements || []), ...stones],
            connections: [...(prev.connections || []), ...newConnections],
          };
        });
        showCoinToast('Created 3 stepping-stone milestones', 'earn');
        navigate('achievements');
        break;
      }
      case 'add-habit':
        // For v1, just open the habit modal. Future enhancement: pre-fill
        // the suggested name via a `suggest` URL param read in Modals.jsx.
        handleOpenModal('addHabitModal');
        break;
      default:
        // Unknown verb — silently ignore so future LLM-suggested verbs don't crash
        console.warn('Unknown coach verb:', verb.action);
    }
  }

  function handleCancelConnect() {
    update(prev => ({ ...prev, connectingFrom: null }));
    document.getElementById('connectToast').style.display = 'none';
    document.querySelectorAll('.achievement-node').forEach(n => n.style.outline = '');
  }

  function handleClearLocalStorage() {
    clearLocalStorageData();
    setLocalDataExists(false);
    dismissMigrationBanner();
  }

  function handleNeverShowAgain() {
    localStorage.setItem('vb4_no_banner', '1');
    setNoBanner(true);
  }

  // Background changer
  function handleChangeBgClick() {
    bgInputRef.current?.click();
  }

  // The page in front of you, and what is behind it. The console's own
  // tabs say which view of a route is open; classic's say it themselves.
  // The trips route is Track › Calendar there, so it wears the calendar's
  // picture unless one was saved for it.
  const bgRoute = isConsole && activeSection === 'holiday' && !S.backgrounds?.holiday ? 'track' : activeSection;
  const bgPage = pageKey(bgRoute, bgRoute === activeSection ? (isConsole ? subTab : classicView)[bgRoute] : null);
  const behind = pictureOn(S.backgrounds, bgPage);
  // Until we have heard whether this is the owner, a write treats Money as a page someone can see.
  const bgOpts = { isOwner: isOwner || !ownerChecked };
  // What the background sheet says about it, in words: whose picture it
  // is, and whether there is room for another.
  const bgInfo = useMemo(() => (!isConsole ? null : {
    from: behind.from,
    others: nameList(sharedWith(S.backgrounds, bgPage, { isOwner })),
    full: !roomFor(S, bgPage, { isOwner }),
    elsewhere: nameList(pagesWithPictures(S.backgrounds, bgPage, { isOwner }), 3),
    onShared: behind.back ? () => update(prev => withShared(prev, bgPage)) : null,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [isConsole, S.backgrounds, bgPage, isOwner, behind.from, behind.back]);

  // Open the crop modal after the user picks an image; the modal's
  // confirm callback is what actually writes to S.backgrounds. cropTarget
  // captures the page (rather than reading it later) so the saved crop
  // lands where the user picked it even if they navigate while the modal
  // is open. Classic still sets the picture for its whole section.
  const [cropTarget, setCropTarget] = useState(null); // { key, src } | null
  function handleBgFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const key = isConsole ? bgPage : classicKey(S.backgrounds, bgPage);
    const reader = new FileReader();
    reader.onload = ev => setCropTarget({ key, src: ev.target.result });
    reader.readAsDataURL(file);
    e.target.value = '';
  }
  async function handleBgCropConfirm(croppedDataUrl) {
    if (!cropTarget) return;
    const { key } = cropTarget;
    const photo = await compressBackground(croppedDataUrl);
    setCropTarget(null);
    if (!photo) { showCoinToast('That picture couldn’t be read. Try another one.', false); return; }
    // Asked before the picker opens too (the sheet); a big one can still not fit.
    if (!fits(S, key, photo, bgOpts)) {
      showCoinToast('Your pictures have reached their limit. Take one off another page first.', false);
      return;
    }
    update(prev => withPicture(prev, key, photo, bgOpts));
  }

  function handleRemoveBg() {
    const key = isConsole ? bgPage : classicKey(S.backgrounds, bgPage);
    update(prev => withoutPicture(prev, key, bgOpts));
  }

  // Escape key to cancel connect
  useEffect(() => {
    const handler = e => {
      if (e.key === 'Escape' && S.connectingFrom) handleCancelConnect();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [S.connectingFrom]);

  // Global keyboard shortcuts
  useKeyboardShortcuts({
    navigate,
    openModal: handleOpenModal,
    activeSection,
    openPalette: () => setPaletteOpen(true),
    openShortcuts: () => setShortcutsOpen(true),
    activeModalId: openModal,
    closeModal: handleCloseModal,
  });

  // Tell the stylesheets when a photo is behind the current page, so the
  // text that sits straight on the page (headers, tab rows, Settings)
  // can take a reading plate — see "Text over a photo" in index.css.
  // Presentation only: reads S.backgrounds, writes nothing to state.
  // The console has its own attribute (data-cx-photo, console/shell.css):
  // classic's plates target classic markup, which console pages partly
  // reuse, so sharing one attribute would plate the wrong things.
  const hasPhoto = !!behind.photo;
  const photoBehind = !isConsole && hasPhoto;
  const consolePhoto = isConsole && hasPhoto;
  useEffect(() => {
    const r = document.documentElement;
    if (photoBehind) r.setAttribute('data-bg-photo', '1');
    else r.removeAttribute('data-bg-photo');
    return () => r.removeAttribute('data-bg-photo');
  }, [photoBehind]);
  useEffect(() => {
    const r = document.documentElement;
    if (consolePhoto) r.setAttribute('data-cx-photo', '1');
    else r.removeAttribute('data-cx-photo');
    return () => r.removeAttribute('data-cx-photo');
  }, [consolePhoto]);

  // Tells App the first load is over, so the sign-in moment (the cover
  // it puts up after a fresh sign-in) knows when there is an app to show.
  useEffect(() => { if (!loading) onReady?.(); }, [loading, onReady]);

  if (loading || design === 'wait') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: 'var(--text-muted)', fontFamily: 'var(--mono)', fontSize: '13px', letterSpacing: '2px' }}>
        LOADING...
      </div>
    );
  }

  // Load error — refused to overwrite cloud with defaults. The user
  // sees a clear screen and gets to choose: retry the load, sign out,
  // or (for empty_state) explicitly start fresh.
  if (loadError) {
    const isEmpty = loadError.kind === 'empty_state';
    const isSeenBefore = loadError.kind === 'seen_before_no_row';
    // Both "empty_state" and "seen_before_no_row" need the rescue
    // affordances (Start fresh, warning copy) — they're both
    // anomalous states where we refused to overwrite ambiguous cloud
    // data. Plain `load_failed` only gets Try-again + Sign-out.
    const isAlarm = isEmpty || isSeenBefore;
    const backupAvailable = isAlarm && typeof hasBackup === 'function' && hasBackup();
    const eyebrow =
      isSeenBefore ? 'Refused to overwrite' :
      isEmpty      ? 'No data found'        :
                     'Could not load';
    const headline =
      isSeenBefore ? 'Wait — we know you had data here.' :
      isEmpty      ? 'We didn\'t overwrite anything.'    :
                     'We couldn\'t reach your data.';
    return (
      <div style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        height: '100vh', padding: '24px', textAlign: 'center',
        background: 'var(--bg-base)', color: 'var(--text)',
        fontFamily: 'var(--body)',
      }}>
        <div style={{
          maxWidth: 480, padding: '32px 28px',
          background: 'var(--bg-raised)', border: '1px solid var(--border)',
          borderRadius: 14,
          boxShadow: '0 14px 36px rgba(0,0,0,0.08)',
        }}>
          <div style={{
            fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', letterSpacing: 2.5,
            textTransform: 'uppercase', color: 'var(--em-mid, var(--em))',
            marginBottom: 8,
          }}>{eyebrow}</div>
          <h2 style={{
            fontFamily: 'var(--display)', fontSize: 24, fontStyle: 'italic',
            fontWeight: 700, color: 'var(--em-text)', margin: '0 0 14px',
          }}>
            {headline}
          </h2>
          <p style={{ color: 'var(--text-mid)', fontSize: 13.5, lineHeight: 1.6, margin: '0 0 20px' }}>
            {loadError.message}
          </p>
          {isAlarm && (
            <p style={{
              color: 'var(--text-muted)', fontSize: 12, lineHeight: 1.6,
              margin: '0 0 20px', fontStyle: 'italic',
            }}>
              {isSeenBefore
                ? 'If Try Again keeps failing, your row may have been deleted server-side. ' +
                  'Choose Start fresh ONLY if you accept losing whatever was in the cloud.'
                : 'If you\'ve never set up Vantage on this account before, choose Start fresh. ' +
                  'Otherwise — please don\'t proceed and contact support; your data may be recoverable.'}
            </p>
          )}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={retryLoad}
              style={{ padding: '10px 20px' }}
            >
              Try again
            </button>
            {backupAvailable && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  if (window.confirm('Restore your most recent local backup to the cloud? Photos will need re-adding, but your goals, trackers, logs and progress will come back.')) {
                    restoreFromBackup();
                  }
                }}
                style={{ padding: '10px 20px' }}
              >
                Restore backup
              </button>
            )}
            {isAlarm && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  if (window.confirm('This will set up your account with default data. If you had data here before, it will not come back. Continue?')) {
                    startFresh();
                  }
                }}
                style={{ padding: '10px 20px' }}
              >
                Start fresh
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onSignOut}
              style={{ padding: '10px 20px' }}
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const showBanner = !noBanner && (justMigrated || localDataExists);
  const currentBg = behind.photo;
  /* Dim and blur for the backdrop, per page for the same reason the
     image is: a value that jumped when you changed page would read as a
     bug. Defaults to nothing, so an account that has never touched it
     looks exactly as it always has. */
  const bgFx = fxOn(S.bgFx, bgPage);
  const setBgFx = next => update(prev => withFx(prev, isConsole ? bgPage : classicFxKey(prev, bgPage), next));

  // SectionProps — the one prop bag every console section slot receives
  // (src/design/console/README.md). Add to it; never rename a key.
  const sectionProps = {
    S: calendarS, update, hydrated, userId, userEmail, isMobile, isOwner, hasPro, visionState, createdAt: userCreatedAt,
    navigate, activeSection,
    onOpenModal: handleOpenModal,
    onOpenPaywall: (id = 'generic') => handleOpenModal(`paywall:${id}`),
    onShowCoinToast: showCoinToast,
    onCoachAct: handleCoachAct,
    onOpenLegal: setLegalPage,
    onOpenVisions: () => setVisionsOpen(true),
    onOpenPalette: () => setPaletteOpen(true),
    onOpenShortcuts: () => setShortcutsOpen(true),
    onSignOut: handleExplicitSignOut,
    requestedTrackTab: trackTab,
    activeSub: subTab,
    requestedSettingsTab: settingsTab,
  };

  return (
    <DesignProvider design={design}>
    {/* Money (savings, bills, pay day) is the owner's only: lib/money/gate.js. */}
    <MoneyProvider isOwner={isOwner}>
    {/* Mute (item 113): S.mutedUsers for every friend surface below. */}
    <MutesProvider mutedUsers={S.mutedUsers} update={update}>
      {/* Migration banner */}
      {showBanner && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, zIndex: 9999,
          background: 'var(--em, #2a9e62)', color: '#fff',
          padding: '10px 20px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '12px',
          fontFamily: 'var(--sans)', fontSize: '13px', flexWrap: 'wrap',
        }}>
          <span>
            {justMigrated ? 'Your data was migrated to the cloud.' : 'Old local data found in this browser.'}
            {' '}Safe to clear now.
          </span>
          <button onClick={handleClearLocalStorage} style={{ background: 'rgba(0,0,0,0.25)', border: 'none', borderRadius: '6px', color: '#fff', padding: '4px 12px', fontSize: '12px', cursor: 'pointer', fontWeight: 600 }}>
            Clear localStorage
          </button>
          <button onClick={handleNeverShowAgain} style={{ background: 'rgba(0,0,0,0.15)', border: '1px solid rgba(255,255,255,0.4)', borderRadius: '6px', color: 'rgba(255,255,255,0.85)', padding: '4px 12px', fontSize: '12px', cursor: 'pointer' }}>
            Never show again
          </button>
          <button onClick={() => { dismissMigrationBanner(); setLocalDataExists(false); }} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.7)', fontSize: '18px', cursor: 'pointer', lineHeight: 1 }} title="Dismiss">×</button>
        </div>
      )}

      {/* Hidden file input for background */}
      <input ref={bgInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleBgFileChange} />

      {/* Custom background image for current section.
          Blur is applied to the image layer and the layer is inset by
          the blur radius: a filter samples past its own edges, so a
          blurred box that stops at the viewport fades to transparent
          along all four sides and shows the page ground through it.
          Dim is a separate flat layer over the top rather than an
          opacity on this one, so it works over the theme's own backdrop
          when no image has been chosen. */}
      {/* Console design: its own shell replaces everything from here to
          PageHeader (backdrop, boot sequence, overlays, Nav, mobile chrome,
          PageHeader). Classic renders exactly what it always did. */}
      {isConsole ? (<>
        {/* The page's photo, behind everything (z -1 over the canvas: the
            console's pages and bars are not positioned, so a z 0 layer
            would paint over them). Same S.backgrounds / S.bgFx as classic. */}
        {currentBg && (
          <div className="cx-bg-photo" aria-hidden="true" style={{
            inset: bgFx.blur ? -(bgFx.blur * 2) : 0,
            backgroundImage: `url(${currentBg})`,
            filter: bgFx.blur ? `blur(${bgFx.blur}px)` : undefined,
          }} />
        )}
        {currentBg && bgFx.dim > 0 && (
          <div className="cx-bg-photo-dim" aria-hidden="true" style={{ background: `rgba(0,0,0,${(bgFx.dim / 100).toFixed(3)})` }} />
        )}
        <Suspense fallback={null}>
          <Shell
            {...sectionProps}
            background={currentBg || null}
            bgFx={bgFx}
            bgInfo={bgInfo}
            onChangeBg={handleChangeBgClick}
            onRemoveBg={handleRemoveBg}
            onBgFx={setBgFx}
          />
        </Suspense>
      </>) : (<>
      {currentBg && (
        <div style={{
          position: 'fixed',
          inset: bgFx.blur ? -(bgFx.blur * 2) : 0,
          zIndex: 0, pointerEvents: 'none',
          backgroundImage: `url(${currentBg})`,
          backgroundSize: 'cover', backgroundPosition: 'center',
          filter: bgFx.blur ? `blur(${bgFx.blur}px)` : undefined,
        }} />
      )}
      {bgFx.dim > 0 && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 0, pointerEvents: 'none',
          background: `rgba(0,0,0,${(bgFx.dim / 100).toFixed(3)})`,
        }} />
      )}

      {/* Boot sequence. Rendered here, as the background layer's next
          sibling, so its wallpaper tiles share that layer's paint order
          and the section scrims below still tint them. It draws only
          fixed, pointer-events:none layers on top of the app and adds
          no layout of its own; it plays once per page load and returns
          null for the rest of the session. */}
      <BootSequence kind={isMobile ? 'mobile' : 'desktop'} background={currentBg} />

      {/* Overlays — only shown when a custom background is active */}
      <div id="hub-overlay" className={activeSection === 'hub' && currentBg ? 'visible' : ''}></div>
      <div id="shop-overlay" className={activeSection === 'shop' && currentBg ? 'visible' : ''}></div>

      {/* Sidebar nav (desktop only — hidden via @media on mobile) */}
      <Nav activeSection={activeSection} onNavigate={navigate} onSignOut={handleExplicitSignOut} isOwner={isOwner} />

      {/* Mobile chrome — bottom tab bar + app bar + More drawer.
          Only mounts on mobile viewports so we don't pay for these
          components on desktop where the sidenav handles navigation.
          The CSS hides .m-appbar and .m-tabs on desktop anyway, but
          conditional mounting saves a render and clarifies intent. */}
      {isMobile && (
        <>
          <MobileAppBar
            activeSection={activeSection}
            coins={S.coins || 0}
            onOpenCoinHistory={() => handleOpenModal('coinHistoryModal')}
            onNavigateSettings={() => navigate('settings')}
            onChangeBg={handleChangeBgClick}
            onRemoveBg={currentBg ? handleRemoveBg : null}
            hasBg={!!currentBg}
            onCoinContextMenu={isOwner ? () => setAdminEdit('coins') : null}
          />
          <BottomTabBar
            activeSection={activeSection}
            onNavigate={navigate}
            onOpenMore={() => setMoreOpen(true)}
            moreOpen={moreOpen}
          />
          <MoreDrawer
            open={moreOpen}
            onClose={() => setMoreOpen(false)}
            onNavigate={navigate}
            activeSection={activeSection}
            onUpgrade={() => handleOpenModal('paywall:generic')}
            isOwner={isOwner}
          />
        </>
      )}

      {/* Fixed page header (desktop only — hidden via @media on mobile) */}
      {/* `userId` is withheld on mobile: the chrome bar is hidden there,
          and a hidden chip polling once a minute is a query nobody can
          read. Mobile learns about friend requests from the Friends
          section's own list. */}
      <PageHeader
        activeSection={activeSection}
        coins={S.coins || 0}
        coinHistory={S.coinHistory}
        onOpenCoinHistory={() => handleOpenModal('coinHistoryModal')}
        profileName={S.profile?.name || ''}
        onChangeBg={handleChangeBgClick}
        onRemoveBg={currentBg ? handleRemoveBg : null}
        onCoinContextMenu={isOwner ? () => setAdminEdit('coins') : null}
        weatherEnabled={S.weatherEnabled !== false}
        userId={isMobile ? null : userId}
        onOpenRequests={() => navigate(isMobile ? 'friends' : 'hub')}
        bgFx={bgFx}
        onBgFx={setBgFx}
      />
      </>)}

      {/* Main sections — each in its own boundary, so one page throwing
          leaves the nav and the other pages working (item 58). */}
      <AnimatePresence mode="wait">
        {activeSection === 'hub' && (
          <motion.div key="hub" {...pm}>
            <WidgetBoundary variant="section" name="hub">
            <DesignSlot use={ConsoleHub} climb={ClimbHub} props={sectionProps}>
            {isMobile ? (
              <MobileHubSection
                S={S}
                update={update}
                visionState={visionState}
                hasPro={hasPro}
                navigate={navigate}
                onOpenModal={handleOpenModal}
                userId={userId}
              />
            ) : (
              <HubSection S={S} update={update} active onOpenModal={handleOpenModal} onOpenPaywall={() => handleOpenModal('paywall:generic')} onNavigateSettings={() => navigate('settings')} onNavigateTrack={() => navigate('track')} onShowCoinToast={showCoinToast} onCoachAct={handleCoachAct} visionState={visionState} userId={userId} onUpgrade={() => handleOpenModal('paywall:friends')} onNavigate={navigate} />
            )}
            </DesignSlot>
            </WidgetBoundary>
          </motion.div>
        )}
        {activeSection === 'achievements' && (
          <motion.div key="achievements" {...pm}>
            <WidgetBoundary variant="section" name="achievements">
            <DesignSlot use={ConsoleAchievements} props={sectionProps}>
            <Suspense fallback={null}>
              <AchievementsSection S={S} update={update} active onOpenModal={handleOpenModal} onShowCoinToast={showCoinToast} onOpenVisions={() => setVisionsOpen(true)} onView={setGoalsView} />
            </Suspense>
            </DesignSlot>
            </WidgetBoundary>
          </motion.div>
        )}
        {activeSection === 'track' && (
          <motion.div key="track" {...pm}>
            <WidgetBoundary variant="section" name="track">
            <DesignSlot use={ConsoleTrack} props={sectionProps}>
            <Suspense fallback={null}>
              <TrackSection S={calendarS} update={update} active onOpenModal={handleOpenModal} onShowCoinToast={showCoinToast} userId={userId} requestedTab={trackTab} onView={setTrackView} />
            </Suspense>
            </DesignSlot>
            </WidgetBoundary>
          </motion.div>
        )}
        {activeSection === 'shop' && (
          <motion.div key="shop" {...pm}>
            <WidgetBoundary variant="section" name="shop">
            <DesignSlot use={ConsoleShop} props={sectionProps}>
            <Suspense fallback={null}>
              <ShopSection S={S} update={update} active onOpenModal={handleOpenModal} onShowCoinToast={showCoinToast} />
            </Suspense>
            </DesignSlot>
            </WidgetBoundary>
          </motion.div>
        )}
        {activeSection === 'holiday' && (
          <motion.div key="holiday" {...pm}>
            <WidgetBoundary variant="section" name="holiday">
            <DesignSlot use={ConsoleHoliday} props={sectionProps}>
            <Suspense fallback={null}>
              <HolidaySection S={S} update={update} active onOpenModal={handleOpenModal} />
            </Suspense>
            </DesignSlot>
            </WidgetBoundary>
          </motion.div>
        )}
        {activeSection === 'habits' && (
          <motion.div key="habits" {...pm}>
            <WidgetBoundary variant="section" name="habits">
            <DesignSlot use={ConsoleHabits} props={sectionProps}>
            <Suspense fallback={null}>
            {isMobile ? (
              <MobileHabitsSection S={S} update={update} onOpenModal={handleOpenModal} onShowCoinToast={showCoinToast} />
            ) : (
              <HabitsSection S={S} update={update} active onOpenModal={handleOpenModal} onShowCoinToast={showCoinToast} />
            )}
            </Suspense>
            </DesignSlot>
            </WidgetBoundary>
          </motion.div>
        )}
        {activeSection === 'leaderboard' && (
          <motion.div key="leaderboard" {...pm}>
            <WidgetBoundary variant="section" name="leaderboard">
            <DesignSlot use={ConsoleLeaderboard} props={sectionProps}>
            <Suspense fallback={null}>
            <LeaderboardSection
              active
              userId={userId}
              onOpenSelfBreakdown={() => navigate('hub')}
              onAddFriends={() => navigate('hub')}
              onOpenSettings={() => navigate('settings')}
            />
            </Suspense>
            </DesignSlot>
            </WidgetBoundary>
          </motion.div>
        )}
        {activeSection === 'settings' && (
          <motion.div key="settings" {...pm}>
            <WidgetBoundary variant="section" name="settings">
            <DesignSlot use={ConsoleSettings} climb={ClimbSettings} props={{ ...sectionProps, savedS: S }}>
            <SettingsSection S={S} update={update} active userId={userId} userEmail={userEmail} onSignOut={handleExplicitSignOut} requestedTab={settingsTab} onOpenLegal={setLegalPage} onOpenPalette={() => setPaletteOpen(true)} onOpenShortcuts={() => setShortcutsOpen(true)} onOpenVisions={() => setVisionsOpen(true)} onOpenSchedule={isOwner ? () => navigate('upgrade') : null} />
            </DesignSlot>
            </WidgetBoundary>
          </motion.div>
        )}
        {/* Upgrade — owner-only: rotation, diet, career. Reached from
            the sidebar / More drawer / Settings → Tools, all of which
            only render for the owner; the section re-checks isOwner so
            a deep link shows nothing for anyone else.
            'schedule' is the id this lived under before it grew tabs —
            still accepted so an old link or a stale tab doesn't 404. */}
        {UpgradeSection && (activeSection === 'upgrade' || activeSection === 'schedule') && (
          <motion.div key="upgrade" {...pm}>
            <WidgetBoundary variant="section" name="upgrade">
            <Suspense fallback={null}>
              <UpgradeSection S={S} update={update} active isOwner={isOwner} userId={userId} hydrated={hydrated} />
            </Suspense>
            </WidgetBoundary>
          </motion.div>
        )}
        {/* Train — the gym tracker as a page of its own: Health › Train in
            the console's sections (design/console/shell/nav.js). Still the
            owner's, and still in the owner-only bundle, until it opens to
            everyone; it is the same LiftsTab the Upgrade menu opens. */}
        {UpgradeSection && activeSection === 'train' && (
          <motion.div key="train" {...pm}>
            <WidgetBoundary variant="section" name="train">
            <Suspense fallback={null}>
              <UpgradeSection S={S} update={update} active isOwner={isOwner} userId={userId} hydrated={hydrated} only="lifts" />
            </Suspense>
            </WidgetBoundary>
          </motion.div>
        )}
        {/* Friends — mobile-only route. Desktop puts FriendsRail in
            the hub right rail; mobile gives it a dedicated screen via
            MoreDrawer. Render on desktop too so deep-linking works,
            but in practice the bottom-tab/drawer surface is mobile. */}
        {activeSection === 'friends' && (
          <motion.div key="friends" {...pm}>
            <WidgetBoundary variant="section" name="friends">
            <DesignSlot use={ConsoleFriends} props={sectionProps}>
            <Suspense fallback={null}>
            <MobileFriendsSection userId={userId} />
            </Suspense>
            </DesignSlot>
            </WidgetBoundary>
          </motion.div>
        )}
      </AnimatePresence>

      <SaveStatusPill status={saveStatus} />

      {/* Modals */}
      <Modals
        openModal={openModal}
        S={viewS}
        update={update}
        onClose={handleCloseModal}
        onOpen={handleOpenModal}
        onShowCoinToast={showCoinToast}
        userId={userId}
        userEmail={userEmail}
        onNavigate={navigate}
      />

      <DesignSlot use={ConsolePaywall} climb={ClimbPaywall} props={{
        openId: openModal,
        // How many of the capped thing exist now, so the console sheet can
        // say "5 of 5". Read-only; null for ids that are not a counted cap.
        count: paywallCount(openModal, viewS),
        // The person's own counts for the top of the sheet. Read-only.
        mine: typeof openModal === 'string' && openModal.startsWith('paywall:') ? ownCounts(viewS, openModal.slice('paywall:'.length)) : null,
        onClose: handleCloseModal,
        onManage: () => { handleCloseModal(); navigate('settings'); },
        onShowToast: showCoinToast,
        onOpenLegal: setLegalPage,
        ...(isClimb ? { S, update, createdAt: userCreatedAt } : null),   // the climb's sheet draws their own Hub in the look
      }}>
      <PaywallModal
        openId={openModal}
        onClose={handleCloseModal}
        onManage={() => { handleCloseModal(); navigate('settings'); }}
        onShowToast={showCoinToast}
        onOpenLegal={setLegalPage}
      />
      </DesignSlot>

      <ConnectToast onCancel={handleCancelConnect} />
      {/* Year countdown + seconds clock: classic only (Direction A drops it). */}
      {!isConsole && <HubFooter visible={activeSection === 'hub'} onOpenLegal={setLegalPage} />}
      {LiftsMiniBar && isOwner && S.lifts && S.lifts.active && (
        <Suspense fallback={null}>
          <LiftsMiniBar S={S} isMobile={isMobile} onOpen={() => navigate(isConsole ? 'train' : 'upgrade')} />
        </Suspense>
      )}
      {isConsole
        ? <NoticeBanner notice={notices.current} count={notices.count} onDone={notices.done} />
        : <CoinToast message={coinToast.message} type={coinToast.type}
                     visible={coinToast.visible} action={coinToast.action} />}
      {isConsole && !moneyNoticeDue && honourIds.length > 0 && (
        <HonourMoment ids={honourIds} S={S} onClose={closeHonours} onSeeAll={() => setVisionsOpen(true)} />
      )}
      {/* Every question the new design asks is this one sheet (lib/ask.js). */}
      {isConsole && <AskHost />}
      {isConsole && recentOpen && (
        <RecentSheet S={S} onClose={() => setRecentOpen(false)} onSeeHonours={() => setVisionsOpen(true)} />
      )}
      {/* Money is the owner's only (2026-12-09). Anyone else who already had some
          is told once; nothing is deleted, and the data download has it all. */}
      {moneyNoticeDue && (
        <MoneyMovedNotice
          onData={() => { update(prev => ({ ...prev, moneyNoticeAt: new Date().toISOString() })); setSettingsTab(settingsRequest('data')); setActiveSection('settings'); }}
          onDone={() => update(prev => ({ ...prev, moneyNoticeAt: new Date().toISOString() }))}
        />
      )}
      {/* One thing at a time: an honour, then the push question it may raise, then the league. */}
      {isConsole && !moneyNoticeDue && honourIds.length === 0 && !pushPrePromptOpen && league.found && (
        <LeagueMoment found={league.found} onClose={league.dismiss} onSeeTable={() => navigate('leaderboard')} />
      )}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        navigate={navigate}
        openModal={handleOpenModal}
        S={S}
        userId={userId}
        onOpenHonours={() => setVisionsOpen(true)}
        sections={isConsole}
      />
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <CookieBanner onOpenLegal={setLegalPage} />
      {/* It asks once per browser. In the climb the first tick is made on the first evening's own page, which covers it: wait for the Hub. */}
      <InstallPrompt engaged={hydrated && (!isClimb || !!S.tutorialCompleted) && hasLoggedSomething(meaningfulEvidence(S))} />
      {AdminEditModal && isOwner && (
        <Suspense fallback={null}>
          <AdminEditModal
            open={!!adminEdit}
            target={adminEdit}
            userId={userId}
            S={S}
            update={update}
            onClose={() => setAdminEdit(null)}
          />
        </Suspense>
      )}
      {/* The honours, one catalogue a design: from the rating card, search, a notice and Recent alike. */}
      {visionsOpen && (
        <DesignSlot use={ConsoleHonours} props={{ S, onClose: () => setVisionsOpen(false) }}>
          <VisionsModal open S={S} onClose={() => setVisionsOpen(false)} />
        </DesignSlot>
      )}
      {cropTarget && (
        <BackgroundCropModal
          src={cropTarget.src}
          onCancel={() => setCropTarget(null)}
          onConfirm={handleBgCropConfirm}
        />
      )}
      <NotificationPermissionPrompt
        open={pushPrePromptOpen && !moneyNoticeDue}
        onClose={() => setPushPrePromptOpen(false)}
        onPushToken={token => registerPushToken(userId, token, 'unknown')}
        onPushMessage={msg => handleIncomingPush(msg, {
          navigate, showToast: showCoinToast, prefs: S.notifications,
        })}
        headline="Honour earned. Want a ping for the next one?"
        body={(
          <>
            We'll only ping you for the categories you turn on in
            Settings — honours earned, friend requests, streak warnings.
            No marketing, no signup nudges.
            <br /><br />
            Quiet hours are honored. You can turn any of this off whenever.
          </>
        )}
      />
      {/* Health/AI consent sheet — one-time ask + requestConsent() host. */}
      <ConsentHost S={S} update={update} hydrated={hydrated} onOpenLegal={setLegalPage} />
      <TermsAcceptanceSheet S={S} update={update} hydrated={hydrated} onOpenLegal={setLegalPage} onSignOut={onSignOut} />
      {legalPage && (
        <PublicPage
          page={legalPage}
          signedIn
          onClose={() => setLegalPage(null)}
          onNavigate={setLegalPage}
          onOpenSettings={focus => {
            setLegalPage(null);
            setSettingsTab(settingsRequest(focus));
            setActiveSection('settings');
          }}
        />
      )}

      {/* Onboarding — "pick what it's for, then do the first thing".
          Shows once for new accounts (the old tours' flag, so nobody who
          finished one sees it), replayable from Settings. Same component
          in both designs; the climb has its own (design/climb/first), and
          until its file is here a plain page stands in, so nobody's first
          sight of Vantage is a Hub that is then covered up. */}
      <Suspense fallback={isClimb && S.tutorialCompleted == null ? <div aria-hidden="true" style={{ position: 'fixed', inset: 0, zIndex: 9500, background: 'var(--cx-bg)' }} /> : null}>
      <Welcome
        S={S}
        update={update}
        visible={!S.tutorialCompleted}
        scoped={isNewCohort(userCreatedAt)}
        paused={!!openModal}
        onGo={onboardingGo}
        onDo={id => onboardingDo(id, 'overlay')}
        {...(isClimb ? { navigate, onShowCoinToast: showCoinToast, createdAt: userCreatedAt } : null)}
      />
      </Suspense>
      {/* The climb's own overlays: the bar while a look is being tried, and what opens from it. */}
      {isClimb && ClimbOverlay && (
        <Suspense fallback={null}>
          <ClimbOverlay S={S} update={update} userId={userId} createdAt={userCreatedAt} hasPro={hasPro} isMobile={isMobile} navigate={navigate}
            activeSection={activeSection} busy={!!openModal} onOpenModal={handleOpenModal} onShowCoinToast={showCoinToast} onOpenLegal={setLegalPage} />
        </Suspense>
      )}
      {/* "Blocked" + who to talk to, after any block (item 113). */}
      <BlockedNoticeHost />
    </MutesProvider>
    </MoneyProvider>
    </DesignProvider>
  );
}

export default function App() {
  const [session, setSession] = useState(undefined);
  // Phones get their own sign-in screen and, after a fresh sign-in, the
  // sign-in moment (components/auth). Both are decided here, before any
  // account or design is known.
  const isPhone = useIsMobile();
  const [moment, setMoment] = useState(false);
  const [boardReady, setBoardReady] = useState(false);
  const onBoardReady = useCallback(() => setBoardReady(true), []);
  // Deep-linkable public pages: /privacy, /terms, /support and
  // /delete-account (or the same as #hash) open directly, pre-auth.
  // App-store listings require a privacy-policy URL and a support URL
  // that work without signing in, and Google Play an account-deletion
  // URL for people who no longer have the app — these are they.
  const [legalPage, setLegalPage] = useState(() => {
    try { return resolvePublicPage(window.location.pathname, window.location.hash); } catch { return null; }
  });
  // Where a public page's "take me there" button sends the visitor once
  // the app boots: Settings → Account, at Report a problem or Delete
  // account. Signed out, it waits through sign-in. Board reads it once,
  // on mount.
  const [pendingSettings, setPendingSettings] = useState(null);

  // Invite links deep-link pre-auth the same way. A code parked by the
  // landing's button (sessionStorage) brings the visitor back to it after
  // sign-in, where the request is sent without a second tap.
  const [inviteCode, setInviteCode] = useState(() => {
    try { return parseInvitePath(window.location.pathname) || peekPendingInvite(); } catch { return null; }
  });
  const [inviteAuth, setInviteAuth] = useState(false);

  // Web gate (item 131) — ships open; see lib/webAccess.js. Decides
  // whether Board may mount at all for this visitor (WebAccessBoundary).
  const access = useWebAccess({ session: session || null, publicRoute: !!legalPage });
  // Update gate (Phase 0 of docs/STATE_SIZE_PLAN.md) — a build older than
  // the owner's minimum stops before Board mounts. Fails open.
  const buildGate = useBuildGate({ session: session || null });

  function closeInvite() {
    takePendingInvite();
    setInviteCode(null);
    setInviteAuth(false);
    try { if (window.location.pathname.startsWith('/invite/')) window.history.replaceState(null, '', '/'); } catch { /* no-op */ }
  }

  function closeLegal() {
    setLegalPage(null);
    // Drop the /privacy, /terms, /support or /delete-account path so the
    // app boots normally.
    try { window.history.replaceState(null, '', '/'); } catch { /* no-op */ }
  }

  function leaveLegalFor(focus) {
    setPendingSettings(settingsRequest(focus));
    closeLegal();
  }

  // Board has taken the pending request into its initial state by the
  // time this runs; clear it so a later sign-in starts on the hub.
  useEffect(() => {
    if (session && pendingSettings) setPendingSettings(null);
  }, [session, pendingSettings]);

  // Native only: the Google/Apple sign-in return (com.vantage.app://…).
  // Registered here, above AuthScreen, so a callback that cold-starts
  // the app is caught before any screen mounts. No-op on the web.
  useEffect(() => { initDeepLinks(); }, []);

  useEffect(() => {
    let settled = false;
    // A session has arrived. If a sign-in was in flight on this device
    // (the button was tapped moments ago, here or before a redirect),
    // this is a fresh sign-in: remember the way in, and on a phone play
    // the sign-in moment in place of classic's boot. sessionArrived
    // answers "fresh" once, so the several auth events that follow one
    // sign-in cannot start it twice.
    const arrived = (s) => {
      if (!s) { setBoardReady(false); return; }
      let storage = null, phone = false, reducedMotion = false;
      try { storage = window.localStorage; } catch { /* private mode */ }
      try {
        phone = window.matchMedia('(max-width: 768px)').matches;
        reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      } catch { /* no matchMedia: no moment */ }
      const { fresh } = sessionArrived(storage);
      if (shouldPlayMoment({ fresh, phone, reducedMotion })) {
        skipBootThisOpen();
        setMoment(true);
      }
    };
    const finish = (s) => { settled = true; arrived(s); setSession(s); };

    supabase.auth.getSession().then(async ({ data: { session } }) => {
      // If user logged in without "remember me", sign out on next page load
      if (session && localStorage.getItem('vb4_remember') === '0') {
        await supabase.auth.signOut();
        finish(null);
      } else {
        finish(session);
      }
    }).catch(() => finish(null));

    // Don't hang on the bare loader if auth is unreachable/slow (e.g. a
    // stuck token refresh against an unhealthy backend — the exact
    // failure that stranded the login screen for ~1 min). After a short
    // grace we drop to the sign-in screen; onAuthStateChange still fires
    // INITIAL_SESSION when auth eventually resolves and flips us back
    // into the app if a valid session exists, so this can't strand a
    // genuinely signed-in user.
    const authFallback = setTimeout(() => {
      if (!settled) setSession(cur => (cur === undefined ? null : cur));
    }, 8000);

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      settled = true;
      arrived(session);
      setSession(session);
      // When the session goes away (sign-out, expiry, other tab) drop the
      // dark-os attribute on <html> so the AuthScreen always renders against
      // the cream surface it was designed for. The next authenticated boot
      // will re-apply the user's saved theme via Board's applyTheme effect.
      if (!session) document.documentElement.removeAttribute('data-theme');
    });
    return () => { clearTimeout(authFallback); subscription.unsubscribe(); };
  }, []);

  async function handleSignOut() {
    await supabase.auth.signOut();
  }

  // Public page overlay — accessible before login
  if (legalPage) {
    return (
      <PublicPage
        page={legalPage}
        signedIn={session === undefined ? undefined : !!session}
        onClose={closeLegal}
        onNavigate={setLegalPage}
        onOpenSettings={leaveLegalFor}
        onSignIn={leaveLegalFor}
      />
    );
  }

  const loader = (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: 'var(--text-muted)', fontFamily: 'var(--mono)', fontSize: '13px', letterSpacing: '2px' }}>
      LOADING...
    </div>
  );

  if (session === undefined) return loader;

  if (inviteCode && !(inviteAuth && !session)) {
    return (
      <Suspense fallback={null}>
        <InviteLanding
          code={inviteCode}
          session={session}
          appOnly={inviteAppOnly(access.decision)}
          onSignIn={() => setInviteAuth(true)}
          onDone={closeInvite}
        />
      </Suspense>
    );
  }

  if (!session) {
    return (
      <>
        {inviteCode && <Suspense fallback={null}><InvitePill onCancel={closeInvite} /></Suspense>}
        {/* Pre-auth: no provider, so this is the no-session design —
            classic until the launch flip (src/design/console/README.md). */}
        {/* A phone gets its own sign-in screen, whichever design the
            account turns out to use (components/auth/PhoneSignIn). */}
        {isPhone ? (
          <PhoneSignIn onOpenLegal={setLegalPage} webInviteOnly={access.decision === 'invite-only'} />
        ) : (
        <DesignSlot use={ConsoleAuth} props={{ onOpenLegal: setLegalPage, webInviteOnly: access.decision === 'invite-only' }}>
        <AuthScreen onOpenLegal={setLegalPage} webInviteOnly={access.decision === 'invite-only'} />
        </DesignSlot>
        )}
      </>
    );
  }
  // Board — and with it every state load and save — mounts ONLY through
  // these boundaries. An out-of-date build gets the update page and a
  // gated web visitor the app-store page; Board never runs for either
  // (buildGate.test.mjs and webAccess.test.mjs pin both).
  return (
    <>
    {/* The sign-in moment covers the screen while Board loads underneath,
        and opens when Board says it is ready (or gives up waiting). */}
    {moment && <SignInMoment ready={boardReady} onDone={() => setMoment(false)} />}
    <BuildGateBoundary
      decision={buildGate.decision}
      fallback={buildGate.decision === 'update' ? (
        <Suspense fallback={loader}>
          <UpdateRequired native={buildGate.platform === 'native'} build={buildGate.build} onSignOut={handleSignOut} />
        </Suspense>
      ) : loader}
    >
      <WebAccessBoundary
        decision={access.decision}
        signedIn
        fallback={isGated(access.decision) ? (
          <Suspense fallback={loader}>
            <WebAccessGate
              userId={session.user.id}
              email={session.user.email}
              unverified={access.decision === 'unverified'}
              onRetry={access.retry}
              onSignOut={handleSignOut}
              onOpenLegal={setLegalPage}
            />
          </Suspense>
        ) : loader}
      >
        <SubscriptionProvider userId={session.user.id}>
          <Board userId={session.user.id} userEmail={session.user.email} userCreatedAt={session.user.created_at || null} onSignOut={handleSignOut} initialSettings={pendingSettings} onReady={onBoardReady} />
        </SubscriptionProvider>
      </WebAccessBoundary>
    </BuildGateBoundary>
    </>
  );
}
