/**
 * A look opened large: the person's own Hub in it, in Dark and in Light,
 * before anything changes. On a phone one Hub fills the window and the
 * switch turns it over; on a desktop both themes stand side by side.
 */
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { SCHEMES } from '../../../components/SettingsSection';
import Icon from '../../../components/Icon';
import { Segmented } from '../../console/ui';
import MiniHub from './MiniHub';
import { useDialog } from './useDialog';
import { hexOf, pairOf } from './useLooks';

const IDS = SCHEMES.map(s => s.id);
const SIDES = [{ value: 'dark-os', label: 'Dark' }, { value: 'cream-pro', label: 'Light' }];

function noteFor(a, worn) {
  if (worn) return a.why === 'active' && a.at ? `Yours while you wear it. To choose it again: Prestige ${a.at}.` : 'You are wearing it';
  if (!a.locked) return 'Yours to wear';
  return a.by === 'prestige' ? `Earned at Prestige ${a.at}. It is never sold, and Pro doesn’t include it.` : 'Comes with Pro';
}

export default function LookLarge({ facts, id, name, access, worn, theme, isMobile, onId, onClose, onWear, onPro }) {
  const [side, setSide] = useState(theme);
  const step = n => onId(IDS[(IDS.indexOf(id) + n + IDS.length) % IDS.length]);
  const box = useDialog(onClose, e => {
    if (e.target.closest?.('[role="radiogroup"]')) return;   // the arrows are the switch's own there
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'ArrowRight') step(1);
  });
  const hex = hexOf(id), byPro = access.locked && access.by === 'pro', other = side === 'dark-os' ? 'cream-pro' : 'dark-os';
  return createPortal(
    <div ref={box} tabIndex={-1} className={`cx-lg-look${isMobile ? ' at-phone' : ' at-desk'}`} role="dialog" aria-modal="true" aria-labelledby="cx-lg-name" data-testid="cx-look-large">
      <header>
        <div aria-live="polite"><h2 id="cx-lg-name">{name}</h2><p>{pairOf(id)}</p></div>
        <Segmented label="Theme" options={SIDES} value={side} onChange={setSide} />
        <button type="button" className="cx-lg-x" onClick={onClose} aria-label="Close"><Icon name="x" size={20} /></button>
      </header>
      <div className="cx-lg-stage">
        <button type="button" className="cx-lg-go" onClick={() => step(-1)} aria-label="The look before"><Icon name="chevron-left" size={22} /></button>
        <div>
          {!isMobile && <MiniHub facts={facts} hex={hex} theme={side} device="desktop" />}
          <MiniHub facts={facts} hex={hex} theme={isMobile ? side : other} />
        </div>
        <button type="button" className="cx-lg-go" onClick={() => step(1)} aria-label="The next look"><Icon name="chevron-right" size={22} /></button>
      </div>
      <footer>
        <p>{noteFor(access, worn)}</p>
        <div>
          <button type="button" className="cx-btn cx-btn--primary" onClick={() => (worn ? onClose() : onWear(id))} data-testid="cx-look-try">{worn ? 'Keep wearing it' : access.locked ? 'Wear it until midnight' : 'Wear it'}</button>
          {byPro && <button type="button" className="cx-btn" onClick={() => onPro(id)}>Keep it with Pro</button>}
        </div>
      </footer>
    </div>,
    document.body,
  );
}
