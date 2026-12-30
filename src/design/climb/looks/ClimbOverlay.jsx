/**
 * What the climb draws over any page: the strip about the look being worn
 * (LookBar), a word for screen readers when it changes, and one line if
 * midnight takes a tried look off while the app is open. Nothing is said
 * the next morning, and nothing asks for anything.
 */
import { useEffect, useRef } from 'react';
import { useTryLook } from '../../../lib/design/tryLook';
import LookBar from './LookBar';
import { nameOf, OWN } from './useLooks';
import './looks.css';

export default function ClimbOverlay({ S, update, isMobile, onShowCoinToast }) {
  const trying = useTryLook(), last = useRef(null);
  const mine = S.colorScheme === OWN && S.customColor ? 'your own pair' : nameOf(S.colorScheme || 'green');
  useEffect(() => {
    if (!trying && last.current && Date.now() >= last.current.until) onShowCoinToast?.(`Midnight: back to ${mine}`, false);
    last.current = trying;
  // the notice belongs to the moment the look comes off, not to a later change of name
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trying]);
  return (
    <>
      <span className="cx-sr" role="status">{trying ? `Wearing ${nameOf(trying.id)} until midnight` : ''}</span>
      <LookBar S={S} update={update} isMobile={isMobile} quiet={!S.tutorialCompleted} />
    </>
  );
}
