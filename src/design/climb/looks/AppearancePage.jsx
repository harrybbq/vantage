/**
 * Settings › Appearance in the climb: the two themes, and every look drawn
 * small on the person's own Hub.
 *
 * Tapping a look they have wears it. Tapping one they don't have wears it
 * too, until midnight (lib/design/tryLook.js), and nothing is saved. The
 * button beside each name opens it large first. Nothing is greyed out: a
 * look they don't have says what it takes on its own tile.
 */
import { lazy, Suspense, useState } from 'react';
import { SCHEMES, applyTheme, resolveEffectiveTheme } from '../../../components/SettingsSection';
import { requestPaywall } from '../../../lib/paywallBus';
import { OWNER_SURFACES_IN_BUILD } from '../../../lib/native/ownerSurfaces';
import BackgroundLine from '../../BackgroundLine';
import Icon from '../../../components/Icon';
import { useLooks, OWN, hexOf, nameOf, pairOf } from './useLooks';
import { usePreview } from './usePreview';
import CardStyles from './CardStyles';
import LookStamp from './LookStamp';
import LookLarge from './LookLarge';
import OwnPair from './OwnPair';
import { LargeIcon } from './marks';
import './looks.css';

// The owner's switch between the three designs. Compiled out of native
// builds, and draws nothing for anyone else.
const DesignSwitch = OWNER_SURFACES_IN_BUILD ? lazy(() => import('../../DesignSwitch')) : null;

/** The ids are what S.theme has always held; only the names are the climb's. */
const THEMES = [['dark-os', 'Dark', 'Your look at its deepest'], ['cream-pro', 'Light', 'Your look on its own paper']];

/** How a look they have came to be theirs; a designed look says its pair. */
const HAD = { prestige: 'Earned', grandfathered: 'Yours to keep', kept: 'Yours to keep' };

export default function AppearancePage({ S, update, userId, isMobile, createdAt = null }) {
  const theme = resolveEffectiveTheme(S.theme || 'cream-pro');
  const looks = useLooks(S, update), { own, worn, trying, hasPro, accessOf, wear } = looks;
  const facts = usePreview(S, createdAt);
  const [large, setLarge] = useState(null);
  const pickTheme = id => { applyTheme(id); update(prev => ({ ...prev, theme: id })); };
  const wornHex = worn === OWN ? looks.ownHex : hexOf(worn), wornSecond = worn === OWN ? looks.ownSecond : null;

  const tile = s => {
    const a = accessOf(s.id), on = worn === s.id;
    const say = on ? (trying ? 'Trying it on' : 'Wearing it') : a.locked ? null : HAD[a.why] || pairOf(s.id);
    return (
      <li key={s.id} className={`cx-ap-tile${on ? ' is-on' : ''}`}>
        <button type="button" className="cx-ap-wear" aria-pressed={on} onClick={() => wear(s.id)} data-testid={`cx-look-${s.id}`}>
          <LookStamp facts={facts} hex={s.em} theme={theme} />
          <span className="cx-ap-t">
            <b>{s.name}{on && <Icon name="check" size={17} strokeWidth={2.8} />}</b>
            {say ? <small>{say}</small> : <em><Icon name="lock" size={12} strokeWidth={2.6} />{a.by === 'prestige' ? `Prestige ${a.at}` : 'Pro'}</em>}
          </span>
        </button>
        <button type="button" className="cx-ap-large" onClick={() => setLarge(s.id)} aria-label={`Look at ${s.name} large`} data-testid={`cx-large-${s.id}`}><LargeIcon size={16} /></button>
      </li>
    );
  };
  const free = SCHEMES.filter(s => !s.prestige && !s.pro), pro = SCHEMES.filter(s => s.pro), earned = SCHEMES.filter(s => s.prestige);
  const p = Math.max(0, Math.floor(Number(S.prestige) || 0));

  return (
    <div className="cx-ap">
      <div className="cx-ap-side">
        {DesignSwitch && (
          <Suspense fallback={null}>
            <div className="cx-sweep-scope cx-ap-design"><DesignSwitch S={S} update={update} userId={userId} /></div>
          </Suspense>
        )}
        <section className="cx-panel cx-ap-theme">
          <h2>Theme<small>Both free</small></h2>
          <div role="group" aria-label="Theme">
            {THEMES.map(([id, name, note]) => (
              <button key={id} type="button" aria-pressed={theme === id} className={`cx-ap-th${theme === id ? ' is-on' : ''}`} onClick={() => pickTheme(id)} data-testid={`cx-theme-${id}`}>
                <LookStamp facts={facts} hex={wornHex} second={wornSecond} theme={id} />
                <span className="cx-ap-t"><b>{name}</b><small>{note}</small></span>
                {theme === id && <Icon name="check" size={18} strokeWidth={2.6} />}
              </button>
            ))}
          </div>
        </section>
      </div>

      <section className="cx-panel cx-ap-looks" aria-label="Your look">
        <div className="cx-ap-group is-free">
          <h2>Free looks<small>Yours from the first day</small></h2>
          <ul>{free.map(tile)}</ul>
        </div>
        <div className="cx-ap-group is-pro">
          <h2>{hasPro ? 'Pro looks' : 'Looks with Pro'}<small>{hasPro ? 'Six more whole looks' : 'Tap one and the whole app wears it until midnight. No card, nothing to cancel.'}</small></h2>
          <ul>
            {pro.map(tile)}
            <OwnPair S={S} update={update} looks={looks} facts={facts} theme={theme} onPro={() => requestPaywall('look:own')} />
          </ul>
        </div>
        <div className="cx-ap-group is-earned">
          <h2>Looks you earn<small>{p ? `You are at Prestige ${p}.` : 'Each comes with a prestige.'} Pro doesn’t include these. You can try any of them until midnight.</small></h2>
          <ul>{earned.map(tile)}</ul>
        </div>
      </section>

      <div className="cx-ap-side is-second">
        <section className="cx-panel cx-ap-same">
          <h2>The same in every look</h2>
          <ul>
            <li><i className="is-good"><Icon name="check" size={13} strokeWidth={3} /></i>Good news is green</li>
            <li><i className="is-bad" aria-hidden="true">!</i>A problem is red</li>
            <li><i className="is-gold"><Icon name="coin" size={14} strokeWidth={2} /></i>Coins and bests are gold</li>
          </ul>
        </section>
        <section className="cx-panel cx-ap-card">
          <h2>Hub card style<small>Earned by prestige</small></h2>
          <CardStyles S={S} update={update} />
        </section>
        <div className="cx-panel cx-ap-line"><BackgroundLine /></div>
      </div>

      {large && (
        <LookLarge facts={facts} id={large} access={accessOf(large)} worn={!trying && own === large} theme={theme} isMobile={isMobile}
                   onId={setLarge} onClose={() => setLarge(null)}
                   onWear={id => { setLarge(null); wear(id); }} onPro={id => { setLarge(null); requestPaywall(`look:${id}`); }} name={nameOf(large)} />
      )}
    </div>
  );
}
