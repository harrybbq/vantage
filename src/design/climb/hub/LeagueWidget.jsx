/**
 * League: the friends board as a table. The rows are the console's
 * (boardRows); here a face carries its own prestige, so the table needs no
 * column for it and says the order in words instead.
 */
import Icon from '../../../components/Icon';
import { boardRows, ordinal } from '../../console/hub/LeagueWidget';
import DivisionTable from './DivisionTable';

export { boardRows, ordinal };

const ORDER = 'Prestige first, then rating';
const ranked = rows => rows.some(r => r.prestige > 0);
const first = s => String(s || '').split(/\s+/)[0];

/** Where you stand beside the next person: "Same rating as Priya, one prestige behind". */
export function gapNote(rows) {
  const i = rows.findIndex(r => r.isSelf);
  if (i < 0 || rows.length < 2) return null;
  const me = rows[i], o = rows[i === 0 ? 1 : i - 1], who = first(o.name), up = i > 0;
  const p = (o.prestige || 0) - (me.prestige || 0), d = (o.ovr || 0) - (me.ovr || 0), far = Math.abs(p) === 1 ? 'one prestige' : `${Math.abs(p)} prestiges`;
  if (p) return d === 0 ? `Same rating as ${who}, ${far} ${up ? 'behind' : 'ahead'}` : `${far[0].toUpperCase()}${far.slice(1)} ${up ? 'behind' : 'ahead of'} ${who}`;
  return d === 0 ? `Level with ${who}` : up ? `${d} behind ${who}` : `${-d} ahead of ${who}`;
}

export function leagueMeta(hub, isMobile) {
  const rows = boardRows(hub?.board), me = rows.find(r => r.isSelf);
  if (!me || rows.length < 2) return 'Friends';
  const place = `You are ${ordinal(me.pos)} of ${rows.length}`;
  return ranked(rows) && !isMobile ? `${place}. ${ORDER}` : place;   // a phone has no room for both: there the order goes over the table
}

/** `quiet`: your first seven days, when your own number is not said yet (lib/ratings/quietWeek.js). Everyone else's is. */
export default function LeagueWidget({ navigate, size, isMobile, friendsHub: hub, quiet = false }) {
  const board = boardRows(hub?.board);
  const rows = quiet ? board.map(r => (r.isSelf ? { ...r, ovr: null, cats: null, weekly: null } : r)) : board;
  if (hub?.boardLoading && !rows.length) return <p className="cx-hub-empty">Loading the table…</p>;
  if (rows.length < 2) {
    return (
      <div className="cx-hub-empty-cta">
        <p className="cx-hub-pre"><b>Pre-season.</b> The table fills as friends join. Everyone you add is rated the same way.</p>
        <button type="button" className="cx-btn" onClick={() => hub?.openAdd?.()}><Icon name="user-plus" size={16} strokeWidth={1.75} /> Invite friends</button>
      </div>
    );
  }
  return (
    <>
      {isMobile && ranked(rows) && <p className="cx-dt-order">{ORDER}</p>}
      <DivisionTable
        rows={rows}
        showCats={!isMobile}
        limit={isMobile ? 5 : size === 'large' ? 12 : 7}
        note={quiet ? null : gapNote(rows)}
        label="Friends league"
        onRow={r => {
          if (!r.isSelf && r.userId && hub?.isFriend?.(r.userId)) hub.openFriend(r.userId);
          else navigate?.('leaderboard');
        }}
      />
    </>
  );
}
