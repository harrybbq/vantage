/**
 * Friends on the climb's Hub: a face and what they said. The widget, the
 * opened friend beside the conversation (desktop), and the overlays.
 *
 * The data, every action and the shared overlays (conversation, add a
 * friend, report, claim a handle) are the console's: useFriendsHub and
 * console/hub/FriendsWidget.jsx. Opening, closing and Esc work as there.
 */
import { useEffect, useRef } from 'react';
import Icon from '../../../components/Icon';
import MessagesModal from '../../../components/friends/MessagesModal';
import { FriendsOverlays as ConsoleOverlays, friendsMeta, MsgIcon, seenLine } from '../../console/hub/FriendsWidget';
import Face from '../person/Face';
import '../../console/sweep/conversation.css';
import { FriendBody, FriendActions, FriendSheet } from './FriendCard';

export { friendsMeta };

function FriendRow({ f, onOpen, selected = false }) {
  const p = Number(f.prestige) || 0;
  return (
    <li>
      <button type="button" className={`cx-hub-fr${selected ? ' is-on' : ''}`} onClick={() => onOpen(f.id)}
              aria-label={`${f.name}${p ? `, prestige ${p}` : ''}${f.unread ? `, ${f.unread} unread` : ''}, rating ${f.ovr ?? 'unknown'}`}>
        <Face name={f.name} url={f.avatar_url} size={40} online={f.online} prestige={p} />
        <span className="cx-hub-fr-txt">
          <span className="cx-hub-fr-nm"><span className={`cx-hub-ell${f.unread ? ' is-strong' : ''}`}>{f.name}</span>{p > 0 && <span className="cx-dt-pr">Prestige {p}</span>}</span>
          {f.lastText ? <span className="cx-hub-fr-st is-msg">{f.lastText}</span> : <span className="cx-hub-fr-st">{f.silenced ? 'Muted' : seenLine(f)}</span>}
        </span>
        {f.unread > 0 && <span className="cx-hub-pill cx-num">{f.unread}</span>}
      </button>
    </li>
  );
}

function Request({ p, hub }) {
  const busy = hub.busyId === p.id, name = p.display_name || `@${p.handle}`;
  return (
    <div className="cx-hub-req">
      <Face name={name} url={p.avatar_url} size={32} />
      <span className="cx-hub-req-txt">
        <span className="cx-hub-req-nm">{name} wants to be friends</span>
        <span className="cx-hub-req-sub">@{p.handle}{p.via_invite ? ' · joined with your invite link' : ''}</span>
      </span>
      <button type="button" className="cx-hub-ibtn" disabled={busy} onClick={() => hub.decline(p.id)} aria-label={`Decline ${name}`}><Icon name="x" size={16} strokeWidth={1.75} /></button>
      <button type="button" className="cx-hub-ibtn is-ok" disabled={busy} onClick={() => hub.accept(p.id)} aria-label={`Accept ${name}`}><Icon name="check" size={16} strokeWidth={2.5} /></button>
    </div>
  );
}

export default function FriendsWidget({ hub, size, isMobile, navigate }) {
  if (!hub) return null;
  if (hub.loading) return <p className="cx-hub-empty">Loading friends…</p>;
  if (hub.error) return <p className="cx-hub-empty">Friends aren’t available right now.</p>;
  if (hub.needsHandle) {
    return (
      <div className="cx-hub-empty-cta">
        <p className="cx-hub-empty">Pick a handle so friends can find you.</p>
        <button type="button" className="cx-btn" onClick={() => hub.openHandle?.()}>Claim a handle</button>
      </div>
    );
  }
  const shown = hub.rows.slice(0, size === 'large' ? 8 : isMobile ? 3 : 4);
  const more = hub.pending.length - 1;
  return (
    <div className="cx-hub-friends">
      {hub.pending.slice(0, 1).map(p => <Request key={p.id} p={p} hub={hub} />)}
      {more > 0 && <button type="button" className="cx-hub-more" onClick={() => navigate?.('friends')}>{more} more {more === 1 ? 'request' : 'requests'} <Icon name="chevron-right" size={14} /></button>}
      {shown.length ? (
        <ul className="cx-hub-list">{shown.map(f => <FriendRow key={f.id} f={f} onOpen={hub.openFriend} />)}</ul>
      ) : (
        <div className="cx-hub-empty-cta"><p className="cx-hub-pre"><b>No friends yet.</b> Add someone and you’ll see them here, and on the league table.</p></div>
      )}
      <div className="cx-hub-friends-foot">
        <button type="button" className="cx-hub-link is-strong" onClick={() => navigate?.('friends')}><MsgIcon size={15} /> Messages {hub.unreadTotal > 0 && <span className="cx-hub-pill cx-num">{hub.unreadTotal}</span>}</button>
        <button type="button" className="cx-hub-link" data-ob="add-friend" onClick={hub.openAdd}><Icon name="user-plus" size={15} strokeWidth={1.75} /> Add a friend</button>
        <span className="cx-hub-sp" />
        {hub.rows.length > 0 && <button type="button" className="cx-hub-link cx-accent is-strong" onClick={() => navigate?.('friends')}>All {hub.rows.length} <Icon name="chevron-right" size={14} /></button>}
      </div>
    </div>
  );
}

/** Your own three numbers, as the board has them, to mark on a friend's. */
const selfCats = hub => ((hub.board && hub.board.rows) || []).find(r => r && r.isSelf)?.categories || null;

/** Desktop: the friend takes the widget area. Esc, or a press outside the panel and anything it opened, gives it back. */
export function FriendTakeover({ hub }) {
  const ref = useRef(null);
  const f = hub.selected;
  useEffect(() => {
    if (!f) return undefined;
    const onKey = e => { if (e.key === 'Escape' && !document.querySelector('.modal-overlay.open, .msg-overlay, .cx-sheet-root, .cx-hub-menu')) hub.closeFriend(); };
    const onDown = e => {
      const t = e.target;
      if (!(t instanceof Node) || (ref.current && ref.current.contains(t))) return;
      if (t.closest && t.closest('.modal-overlay, .msg-overlay, .cx-hub-menu, .cx-sheet-root, .cx-hub-fr, .cx-dt-who')) return;
      hub.closeFriend();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown); };
  }, [f, hub]);
  if (!f) return null;
  return (
    <section ref={ref} className="cx-panel cx-hub-take" aria-label={`${f.name}, friend`}>
      <div className="cx-hub-take-list">
        <div className="cx-hub-take-h"><span className="cx-hub-take-t">Friends</span><span className="cx-muted">{friendsMeta(hub)}</span></div>
        <ul className="cx-hub-list">{hub.rows.map(r => <FriendRow key={r.id} f={r} onOpen={hub.openFriend} selected={r.id === f.id} />)}</ul>
        <button type="button" className="cx-hub-link" data-ob="add-friend" onClick={hub.openAdd}><Icon name="user-plus" size={15} strokeWidth={1.75} /> Add a friend</button>
      </div>
      <div className="cx-hub-take-chat">
        <div className="cx-hub-take-h">
          <Face name={f.name} url={f.avatar_url} size={32} online={f.online} prestige={f.prestige} />
          <span className="cx-hub-take-t">{f.name}</span>
          <span className="cx-hub-sp" />
          <span className="cx-muted cx-hub-nowrap">Messages are only between friends</span>
          <button type="button" className="cx-btn cx-btn--icon cx-btn--ghost" onClick={hub.closeFriend} aria-label="Back to the widgets"><Icon name="x" size={18} /></button>
        </div>
        <div className="cx-hub-take-thread">
          <MessagesModal key={f.id} inline open userId={hub.userId} friend={f} onClose={hub.closeFriend}
                         onBlocked={hub.onBlocked} onActivity={hub.onThreadActivity} onRead={hub.onThreadRead} />
        </div>
      </div>
      <div className="cx-hub-take-card">
        <div className="cx-hub-take-scroll"><FriendBody friend={f} self={selfCats(hub)} loading={hub.statsLoading} side /></div>
        <FriendActions f={f} hub={hub} message={false} />
      </div>
    </section>
  );
}

/** The friend as a sheet on a phone; the rest is the console's own overlays. */
export function FriendsOverlays({ hub, isMobile, onUpgrade }) {
  return (
    <>
      {isMobile && hub.selected && !hub.thread && <FriendSheet f={hub.selected} hub={hub} self={selfCats(hub)} />}
      <ConsoleOverlays hub={hub} isMobile={false} onUpgrade={onUpgrade} />
    </>
  );
}
