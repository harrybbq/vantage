/**
 * Recent: the coin balance's sheet in the new design. Coins in and out
 * and honours earned, by day (lib/notices/recent.js: read from the state,
 * nothing new stored). It replaces classic's Coin Wallet modal here;
 * classic keeps that modal.
 */
import { useMemo } from 'react';
import { Sheet } from '../ui';
import Icon from '../../../components/Icon';
import { recentItems, groupByDay, timeOf } from '../../../lib/notices/recent';
import './notices.css';

export default function RecentSheet({ S, onClose, onSeeHonours }) {
  const coinHistory = S?.coinHistory, visions = S?.visions;
  const groups = useMemo(() => groupByDay(recentItems({ coinHistory, visions })), [coinHistory, visions]);
  const coins = Number(S?.coins) || 0;
  return (
    <Sheet title="Recent" onClose={onClose} testId="recent-sheet" width={480}>
      <div className="cx-recent">
        <div className="cx-recent-bal">
          <span className="cx-recent-n">{coins.toLocaleString('en-GB')}</span>
          <span className="cx-recent-u">{coins === 1 ? 'coin' : 'coins'} to spend on Rewards</span>
        </div>
        {groups.length === 0 && (
          <p className="cx-recent-empty">Nothing yet. Coins you earn and spend, and honours you earn, are listed here.</p>
        )}
        {groups.map(g => (
          <section key={g.label} className="cx-recent-day" aria-label={g.label}>
            <h3 className="cx-recent-h">{g.label}</h3>
            <ul>
              {g.items.map((it, i) => (
                <li key={`${it.ts}-${i}`} className={`cx-recent-row is-${it.kind}`}>
                  <span className="cx-recent-ico" aria-hidden="true"><Icon name={it.kind === 'honour' ? 'star' : 'coin'} size={15} /></span>
                  <span className="cx-recent-text">
                    <b>{it.kind === 'honour' ? `Honour: ${it.title}` : it.title}</b>
                    <span>{g.label === 'Today' || g.label === 'Yesterday' ? `${timeOf(it.ts)} · ` : ''}{it.sub}</span>
                  </span>
                  {it.kind === 'coin' && (
                    <span className={`cx-recent-amt cx-num ${it.amount > 0 ? 'is-in' : 'is-out'}`}>
                      {it.amount > 0 ? '+' : '−'}{Math.abs(it.amount).toLocaleString('en-GB')}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
        {onSeeHonours && groups.some(g => g.items.some(it => it.kind === 'honour')) && (
          <button type="button" className="cx-recent-link" onClick={() => { onClose(); onSeeHonours(); }}>
            See your honours <Icon name="chevron-right" size={14} />
          </button>
        )}
      </div>
    </Sheet>
  );
}
