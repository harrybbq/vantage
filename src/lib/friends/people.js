/**
 * People: friends and messages as ONE list (mockup "Notices, Food,
 * Vitals, Social", Social A, owner's pick 2026-12-08).
 *
 * Friends listed everyone with a rating; Messages listed the same
 * people again with their last message. Here each friend is one row
 * that carries both.
 *
 *   peopleRows(friends, inbox) → { people, earlier }
 *     people   every friend, once. A row is the friend's own row
 *              (FriendsRail's shape: id, name, ovr, online …) plus
 *              `last` (the newest message, or null), `unread`, and
 *              `canSend`. Order: unread first; then people you have
 *              talked to, most recent first; then the rest, online
 *              first and by rating. Muted friends go last, as they did
 *              in both old lists.
 *     earlier  conversations with someone who is no longer a friend
 *              (unfriended, blocked, suspended): read-only threads,
 *              which the inbox kept and a friends list had no place for.
 *
 * Pure. `friends` is the rail's `rows` and `inbox` its `inbox`, both
 * already muted-sorted (lib/friends/mutes.js).
 */
const ts = m => (m && m.created_at ? Date.parse(m.created_at) || 0 : 0);

export function peopleRows(friends, inbox) {
  const convo = new Map((inbox || []).filter(r => r && r.id).map(r => [r.id, r]));
  const ids = new Set();
  const people = (friends || []).filter(f => f && f.id).map(f => {
    ids.add(f.id);
    const c = convo.get(f.id);
    return {
      ...f,
      last: c ? c.last : null,
      unread: c && !c.silenced && !f.silenced ? Math.max(0, Number(c.unread) || 0) : 0,
      canSend: c ? !!c.canSend : true,
      silenced: !!f.silenced || !!(c && c.silenced),
    };
  });
  people.sort((a, b) => {
    if (a.silenced !== b.silenced) return a.silenced ? 1 : -1;
    if ((a.unread > 0) !== (b.unread > 0)) return a.unread > 0 ? -1 : 1;
    if (!!a.last !== !!b.last) return a.last ? -1 : 1;
    if (a.last && b.last && ts(a.last) !== ts(b.last)) return ts(b.last) - ts(a.last);
    if (!!a.online !== !!b.online) return a.online ? -1 : 1;
    return (b.ovr || 0) - (a.ovr || 0);
  });
  const earlier = (inbox || []).filter(r => r && r.id && !ids.has(r.id)).sort((a, b) => ts(b.last) - ts(a.last));
  return { people, earlier };
}

/** What a friend with no conversation shows in place of a message. */
export function seenText(f) {
  if (!f) return '';
  if (f.online) return 'Online now';
  const d = f.lastSeenDays;
  if (d == null || !Number.isFinite(Number(d))) return 'No messages yet';
  return d <= 0 ? 'Active today' : d === 1 ? 'Active yesterday' : `Active ${d} days ago`;
}

/** The count the People tab and the Social seat wear: requests waiting plus unread you can hear. */
export const peopleWaiting = (pending, unread) => Math.max(0, Number(pending) || 0) + Math.max(0, Number(unread) || 0);
