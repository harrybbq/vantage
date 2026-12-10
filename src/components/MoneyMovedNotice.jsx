/**
 * Said once to an account that is not the owner's and already holds money
 * data (savings goals or accounts, bills, a pay day, a plan) after Money
 * became the owner's only (2026-12-09).
 *
 * Nothing is deleted: the data stays in the account and in the data
 * download, which this offers. Reading it writes one additive key,
 * `S.moneyNoticeAt`, so it is said once per account, not per device.
 *
 * Its own small stylesheet, so it reads the same in both designs.
 */
import { useEffect, useRef } from 'react';
import './money-moved.css';

export default function MoneyMovedNotice({ onData, onDone }) {
  const panel = useRef(null);
  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
    const k = e => { if (e.key === 'Escape') onDone(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onDone]);
  return (
    <div className="mmn" data-testid="money-moved">
      <div className="mmn-scrim" onClick={onDone} aria-hidden="true" />
      <section ref={panel} tabIndex={-1} className="mmn-sheet" role="dialog" aria-modal="true" aria-labelledby="mmn-title">
        <h2 id="mmn-title">Savings and bills have left Vantage</h2>
        <p>Your savings goals, bills and pay day are no longer shown in the app.</p>
        <p>Everything you entered is still in your account, untouched, and it is in your data download.</p>
        <div className="mmn-actions">
          <button type="button" className="mmn-btn" onClick={onData}>Download my data</button>
          <button type="button" className="mmn-btn is-main" onClick={onDone}>Got it</button>
        </div>
      </section>
    </div>
  );
}
