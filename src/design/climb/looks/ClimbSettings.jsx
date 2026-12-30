/**
 * Settings in the climb. The console's page (sweep/ConsoleSettings.jsx)
 * with one tab of its own: Appearance, where looks are chosen
 * (AppearancePage). Every other tab is the classic SettingsSection mounted
 * whole, exactly as the console mounts it, so there is still one copy of
 * the account, privacy, goals and tools panels.
 */
import { useEffect, useMemo, useState } from 'react';
import SettingsSection from '../../../components/SettingsSection';
import { useSubscriptionContext } from '../../../context/SubscriptionContext';
import Icon from '../../../components/Icon';
import { Segmented } from '../../console/ui';
import HonoursCase from '../../console/sweep/HonoursCase';
import AppearancePage from './AppearancePage';

const TABS = [
  { value: 'account', label: 'Account' },
  { value: 'appearance', label: 'Appearance' },
  { value: 'privacy', label: 'Privacy' },
  { value: 'goals', label: 'Goals' },
  { value: 'tools', label: 'Tools' },
];
const TAB_IDS = TABS.map(t => t.value);

/** Same rule as classic initialTab(): a WHOOP/Oura redirect lands on Tools. */
function firstTab(requested) {
  if (requested?.tab && TAB_IDS.includes(requested.tab)) return requested.tab;
  if (typeof window !== 'undefined' && /[?&](whoop|oura)=/.test(window.location.search)) return 'tools';
  return 'appearance';
}

export default function ClimbSettings({
  S, savedS = S, update, userId, userEmail, isOwner, isMobile, navigate, onSignOut, onOpenLegal, onOpenPalette, onOpenShortcuts, onOpenPaywall,
  requestedSettingsTab, createdAt = null,
}) {
  // Tools → Honours opens the trophy case, not the classic list.
  const [honours, setHonours] = useState(false);
  const { hasPro } = useSubscriptionContext();
  const [tab, setTab] = useState(() => firstTab(requestedSettingsTab));
  // What the classic section is asked to show: a fresh object per change,
  // because its effect keys on identity ({ tab, focus, n } like App's).
  const [ask, setAsk] = useState(() => ({ tab: tab === 'appearance' ? 'account' : tab, focus: requestedSettingsTab?.focus || null, n: Date.now() }));

  // Deep links from outside (avatar → Account, /support → Account + focus,
  // a wearable redirect → Tools).
  useEffect(() => {
    if (!requestedSettingsTab?.tab || !TAB_IDS.includes(requestedSettingsTab.tab)) return;
    setTab(requestedSettingsTab.tab);
    if (requestedSettingsTab.tab !== 'appearance') {
      setAsk({ tab: requestedSettingsTab.tab, focus: requestedSettingsTab.focus || null, n: Date.now() });
    }
  }, [requestedSettingsTab]);

  const choose = next => {
    setTab(next);
    if (next !== 'appearance') setAsk({ tab: next, focus: null, n: Date.now() });
  };
  const onOpenSchedule = useMemo(() => (isOwner ? () => navigate?.('upgrade') : null), [isOwner, navigate]);

  return (
    <section className="section active cx-page cx-sweep-page cx-sweep-settings">
      {/* The phone's More sheet held this row until the sections replaced it (Nov 2026). */}
      {isMobile && !hasPro && onOpenPaywall && (
        <button type="button" className="cx-shell-mi cx-shell-pro cx-sweep-gopro" onClick={() => onOpenPaywall('generic')} data-testid="cx-settings-pro">
          <Icon name="sparkles" size={18} strokeWidth={1.75} />
          <span className="cx-shell-mi-text">
            <span className="cx-shell-mi-label">Go Pro</span>
            {/* No price here: prices come from the store (App Store 3.1.2), and the paywall shows them. */}
            <span className="cx-shell-mi-desc">Six more looks, a pair of your own, no limits</span>
          </span>
          <Icon name="chevron-right" size={16} strokeWidth={1.75} />
        </button>
      )}
      <Segmented label="Settings" options={TABS} value={tab} onChange={choose} className="cx-sweep-tabs is-scroll" />
      {tab === 'appearance' ? (
        <AppearancePage S={S} update={update} userId={userId} isMobile={isMobile} createdAt={createdAt} />
      ) : (
        <div className="cx-sweep-scope cx-sweep-classic-settings">
          {/* The saved state, not the view that leaves the unused examples out: the data download has to hold everything. */}
          <SettingsSection
            S={savedS}
            update={update}
            active
            userId={userId}
            userEmail={userEmail}
            onSignOut={onSignOut}
            requestedTab={ask}
            onOpenLegal={onOpenLegal}
            onOpenPalette={onOpenPalette}
            onOpenShortcuts={onOpenShortcuts}
            onOpenVisions={() => setHonours(true)}
            onOpenSchedule={onOpenSchedule}
          />
        </div>
      )}
      {honours && <HonoursCase S={S} onClose={() => setHonours(false)} />}
    </section>
  );
}
