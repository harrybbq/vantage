/**
 * People: Social's first tab in the new design (mockup "Notices, Food,
 * Vitals, Social", Social A, owner's pick 2026-12-08).
 *
 * Friends and Messages were two tabs listing the same people, with the
 * requests card and the add button on both. This is one list: each
 * friend once, with their last message, an unread count and their
 * rating (lib/friends/people.js). A row opens the conversation, because
 * that is what a list of people is mostly for; the rating on the row
 * opens their card, which the host shows as a sheet.
 *
 * It is a VIEW handed to classic's FriendsRail (its `peopleView` prop),
 * the way FoodDay is handed to NutritionSection: the rail keeps every
 * hook and handler (friends, the inbox, realtime, mutes, requests,
 * blocking, the thread itself) and this only draws the list. Requests
 * and safety notices are still the rail's own components, above this,
 * once.
 */
import { useEffect, useMemo, useState } from 'react';
import Icon from '../../../components/Icon';
import { Button } from '../ui';
import { peopleRows, seenText } from '../../../lib/friends/people';
import { relTime, previewText } from '../../../lib/friends/dmView';
import './people.css';

const initials = name => String(name || '?').replace(/^@/, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
const HUES = ['#1C7A4B', '#2F5FD0', '#C2500F', '#6D4AD9', '#0E7C86', '#A8324B'];
const hueOf = name => { let h = 0; for (const ch of String(name || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return HUES[h % HUES.length]; };

function Avatar({ p, muted = false }) {
  return (
    <span className={`cx-pp-av${p.online ? ' is-on' : ''}`} aria-hidden="true">
      {p.avatar_url ? <img src={p.avatar_url} alt="" /> : <span style={{ background: muted ? undefined : hueOf(p.name) }}>{initials(p.name)}</span>}
    </span>
  );
}

export default function People({ userId, friends = [], inbox = [], loading = false, onOpenThread, onOpenConversation, onOpenCard, onAdd }) {
  const { people, earlier } = useMemo(() => peopleRows(friends, inbox), [friends, inbox]);
  const [showEarlier, setShowEarlier] = useState(false);
  // "5m" goes stale on a page left open; one tick a minute is enough.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(id); }, []);

  if (!people.length && !earlier.length) {
    return (
      <div className="cx-pp-empty" data-testid="cx-pp-empty">
        <h2>Find your people</h2>
        <p>{loading ? 'Loading…' : 'Compare progress and message each other. Share your invite link, or add someone by their @handle.'}</p>
        <Button variant="primary" icon="user-plus" onClick={onAdd} data-ob="add-friend" data-testid="cx-pp-add">Add a friend</Button>
      </div>
    );
  }

  return (
    <div className="cx-pp" data-testid="cx-pp">
      {people.length > 0 && (
        <ul className="cx-pp-list" aria-label="Friends">
          {people.map((p, i) => {
            const firstQuiet = p.silenced && !people[i - 1]?.silenced;
            const preview = p.last ? previewText(p.last, userId, 70) : seenText(p);
            const time = p.last ? relTime(p.last.created_at, now) : '';
            return (
              <li key={p.id} className={p.silenced ? 'is-quiet' : ''}>
                {firstQuiet && <div className="cx-pp-group" role="presentation">Muted</div>}
                <div className={`cx-pp-row${p.unread > 0 ? ' is-unread' : ''}`} data-testid="cx-pp-row">
                  <button type="button" className="cx-pp-main" onClick={() => onOpenThread?.(p)} data-testid="cx-pp-open"
                          aria-label={`${p.name}${p.silenced ? ' (muted)' : ''}. ${p.unread > 0 ? `${p.unread} unread. ` : ''}${preview}${time ? `. ${time}` : ''}. Open conversation`}>
                    <Avatar p={p} />
                    <span className="cx-pp-text">
                      <b>{p.name}</b>
                      <span>{preview}</span>
                    </span>
                    {time && <span className="cx-pp-time cx-num">{time}</span>}
                    {p.unread > 0 && <span className="cx-pp-badge cx-num" aria-hidden="true">{p.unread > 99 ? '99+' : p.unread}</span>}
                  </button>
                  <button type="button" className="cx-pp-ovr cx-num" onClick={() => onOpenCard?.(p.id)} data-testid="cx-pp-card"
                          aria-label={`${p.name}, rating ${p.ovr}. Open their card`}>{p.ovr}</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Button block icon="plus" onClick={onAdd} data-ob="add-friend" data-testid="cx-pp-add">Add a friend</Button>

      {earlier.length > 0 && (
        <section className="cx-pp-earlier" aria-label="Earlier conversations">
          <button type="button" className="cx-pp-fold" aria-expanded={showEarlier} onClick={() => setShowEarlier(v => !v)}>
            <span>Earlier conversations <small className="cx-num">{earlier.length}</small></span>
            <Icon name={showEarlier ? 'chevron-up' : 'chevron-down'} size={16} />
          </button>
          {showEarlier && (
            <ul className="cx-pp-list">
              {earlier.map(r => (
                <li key={r.id} className="is-quiet">
                  <div className="cx-pp-row">
                    <button type="button" className="cx-pp-main" onClick={() => onOpenConversation?.(r)}
                            aria-label={`${r.name}${r.note ? ` (${r.note})` : ''}. ${previewText(r.last, userId, 70)}. Open conversation, read only`}>
                      <Avatar p={r} muted />
                      <span className="cx-pp-text">
                        <b>{r.name}</b>
                        <span>{r.note ? `${r.note} · ` : ''}{previewText(r.last, userId, 70)}</span>
                      </span>
                      <span className="cx-pp-time cx-num">{relTime(r.last.created_at, now)}</span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
