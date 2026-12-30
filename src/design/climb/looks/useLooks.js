/**
 * Which looks this account has, which one it wears, and putting one on.
 * One answer for Appearance, the bar at the foot and the Pro sheet.
 *
 * Who may have what is accentAccess (lib/ratings/prestigeRewards.js), the
 * rule classic and the console use. The climb adds one thing: a look you
 * don't have is worn until midnight instead of being refused.
 */
import { SCHEMES, currentAccentHex } from '../../../components/SettingsSection';
import { useSubscriptionContext } from '../../../context/SubscriptionContext';
import { accentAccess } from '../../../lib/ratings/prestigeRewards';
import { LOOKS } from '../../../lib/design/looks';
import { tryLook, useTryLook } from '../../../lib/design/tryLook';
import { ask } from '../../../lib/ask';
import { metLooks } from './met';

export const OWN = 'custom';   // S.colorScheme when the colours are the person's own
const schemeOf = id => SCHEMES.find(s => s.id === id) || SCHEMES[0];
export const hexOf = id => schemeOf(id).em;
export const nameOf = id => (id === OWN ? 'Your own pair' : schemeOf(id).name);
export const pairOf = id => (LOOKS[id] || LOOKS.green).pair;
export const PRO_LOOKS = SCHEMES.filter(s => s.pro).map(s => s.id);

export function useLooks(S, update) {
  const { hasPro, proSince } = useSubscriptionContext();
  const tried = useTryLook(), trying = tried && SCHEMES.some(s => s.id === tried.id) ? tried : null;
  const own = S.colorScheme === OWN && S.customColor ? OWN : schemeOf(S.colorScheme || 'green').id;
  const accessOf = id => (id === OWN
    ? { locked: !hasPro && own !== OWN, by: hasPro ? null : 'pro', at: null, why: hasPro ? 'pro' : own === OWN ? 'active' : 'locked' }
    : accentAccess(schemeOf(id), { visions: S.visions, prestige: S.prestige, hasPro, proSince, active: own === id }));

  /** A look worn only because it was never taken off: leaving it means earning it or Pro to come back. */
  async function mayLeave() {
    const a = accessOf(own);
    if (a.why !== 'active') return true;
    return ask({
      title: `Change from ${own === OWN ? 'your own pair' : nameOf(own)}?`,
      body: `It is yours for as long as you wear it. To choose it again you would need ${a.at ? `Prestige ${a.at}` : 'Pro'}.`,
      yes: 'Change it', no: 'Keep it on',
    });
  }
  /** Put a look on: for good if it is theirs, until midnight if it isn't. → 'on' | 'trying' | null (they changed their mind) */
  async function wear(id) {
    if (id === own) { tryLook(null); return 'on'; }
    if (accessOf(id).locked) { tryLook(id); return 'trying'; }
    if (!(await mayLeave())) return null;
    metLooks();
    tryLook(null);
    update(prev => ({ ...prev, colorScheme: id }));
    return 'on';
  }
  return { own, trying, worn: trying ? trying.id : own, hasPro, accessOf, wear, ownHex: currentAccentHex(S), ownSecond: own === OWN ? S.customStep || null : null };
}
