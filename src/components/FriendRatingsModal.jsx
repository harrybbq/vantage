/**
 * FriendRatingsModal — read-only ratings card for a non-self user, shown
 * when a row on LeaderboardPanel is tapped.
 *
 * Privacy boundary (intentional): no source-of-points breakdown for other
 * users. We don't have their raw S, and we wouldn't show it if we did.
 * Only the three numbers (Track, Health, Social) + their tiers.
 *
 * Explicitly does NOT import or call categoryBreakdown(S, cat) — that
 * function reads raw state, which we don't have here and shouldn't.
 */
import { ovrTier, categoryTier } from '../lib/ratings/tiers';
import { ratingName } from '../lib/ratings/names';
import PrestigeBadge from './PrestigeBadge';
import { backdropClose } from '../utils/backdropClose';
import ReportBlockButton from './friends/ReportBlockButton';
import Overlay from './ui/Overlay';

const COLORS = ['#1a7a4a', '#2563eb', '#7c3aed', '#c2410c', '#0891b2', '#be185d', '#854d0e'];
function avatarColor(name) {
  let h = 0;
  for (let i = 0; i < (name || '').length; i++) h = (h * 31 + name.charCodeAt(i)) & 0x7fffffff;
  return COLORS[h % COLORS.length];
}
function initials(name) {
  return (name || '?').replace(/^@/, '').split(/\s+/).map(p => p[0]).join('').slice(0, 2).toUpperCase();
}
function timeAgo(iso) {
  if (!iso) return '—';
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (d > 0) return `${d}d ago`;
  if (h > 0) return `${h}h ago`;
  if (m > 0) return `${m}m ago`;
  return 'just now';
}

// Finance left the rating on 2026-12-14 (lib/ratings/derive.js CATEGORIES).
const CATEGORIES = [
  { id: 'brain',   label: ratingName('brain'),   icon: '◉' },
  { id: 'fitness', label: ratingName('fitness'), icon: '▲' },
  { id: 'social',  label: ratingName('social'),  icon: '◌' },
];

export default function FriendRatingsModal({ row, onClose, userId, onBlocked }) {
  if (!row) return null;
  const prestige = ovrTier(row.ovr || 1);
  return (
    <Overlay>
    <div className="modal-overlay open cx-sweep-scope" {...backdropClose(() => onClose())}>
      <div className="modal" style={{ maxWidth: 420 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          {row.avatarUrl
            ? <img src={row.avatarUrl} alt="" style={{ width: 48, height: 48, borderRadius: '50%', objectFit: 'cover' }} />
            : <div style={{
                width: 48, height: 48, borderRadius: '50%', background: avatarColor(row.username),
                color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontFamily: 'var(--display)', fontStyle: 'italic', fontWeight: 700, fontSize: 18,
              }}>{initials(row.username)}</div>
          }
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--display)', fontStyle: 'italic', fontWeight: 700, fontSize: 18, color: 'var(--text)' }}>
              {row.username}
              <PrestigeBadge prestige={row.prestige} size="sm" />
            </div>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', letterSpacing: 1.2, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
              Updated {timeAgo(row.ratingsComputedAt)}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className={`ovr-num ovr-tier-${prestige.key} fr-num`} style={{
              fontFamily: 'var(--serif, Georgia, serif)', fontStyle: 'italic', fontWeight: 700,
              fontSize: 42, lineHeight: 1, letterSpacing: -1,
            }}>{row.ovr}</div>
          </div>
        </div>

        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {CATEGORIES.map(c => {
            const score = row.categories?.[c.id] || 1;
            const t = categoryTier(score);
            return (
              <li key={c.id} style={{
                display: 'flex', alignItems: 'center', gap: 10,
                padding: '9px 11px', borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--card, rgba(255,255,255,0.04))',
              }}>
                <span className="fr-num" style={{ fontSize: 16, color: t.color }}>{c.icon}</span>
                <span style={{ flex: 1, fontFamily: 'var(--sans)', fontSize: 13, fontWeight: 600 }}>{c.label}</span>
                <span className="fr-num" style={{
                  fontFamily: 'var(--mono)', fontSize: 16, fontWeight: 700, color: t.color,
                  minWidth: 32, textAlign: 'right', fontVariantNumeric: 'tabular-nums',
                }}>{score}</span>
              </li>
            );
          })}
        </ul>

        {/* Report / block (Apple 1.2): a leaderboard row is someone's
            name and photo in front of everyone, so the row's card has to
            offer both, friend or not. */}
        <div className="modal-actions" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <ReportBlockButton
            userId={userId}
            target={{ id: row.userId, name: row.username, handle: row.handle }}
            where="leaderboard"
            variant="text"
            onBlocked={t => { onBlocked?.(t); onClose(); }}
          />
          <button className="btn btn-primary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
    </Overlay>
  );
}
