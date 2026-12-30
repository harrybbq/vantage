/**
 * Console Leaderboard: the same three boards as classic LeaderboardSection
 * (My group · Division · Friends and global), under one segmented control.
 *
 *   My group    classic GroupsTab view="group", restyled from outside.
 *               It holds every group write (create, join, leave, rename,
 *               crest, kick), so it is mounted whole, never forked.
 *   Division    the division table with promotion and relegation rails,
 *               fed by the same useGroups read the classic tab uses.
 *               Drawn by HUB's DivisionTable, through DivisionBoard.
 *   Individual  classic LeaderboardPanel (friends / global, all-time /
 *               weekly climb, add friend, the friend ratings sheet),
 *               restyled from outside.
 *
 * The "week closes" countdown stays: everything on the first two tabs is
 * scored since Monday, so how long is left decides whether tonight matters.
 */
import { useEffect, useState } from 'react';
import GroupsTab from '../../../components/groups/GroupsTab';
import LeaderboardPanel from '../../../components/LeaderboardPanel';
import { useGroups } from '../../../hooks/useGroups';
// The division rail + HUB's shared DivisionTable (hub/DivisionTable.jsx),
// behind classic DivisionBoard's props (data, division, onPickDivision).
import DivisionBoard from './DivisionBoard';
import { MOVES_RULE, movesLine } from '../../../lib/league/moves';
import Icon from '../../../components/Icon';
import './people.css';
import PageHead from './PageHead';
import { useDesign } from '../../../hooks/useDesign';
import { ratingIsQuiet } from '../../../lib/ratings/quietWeek';
import { getTodayStr } from '../../../utils/helpers';

/** Time to the next Monday 00:00 UTC, when the week is settled. */
function useWeekClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  const next = new Date(now);
  next.setUTCHours(0, 0, 0, 0);
  next.setUTCDate(next.getUTCDate() + ((8 - next.getUTCDay()) % 7 || 7));
  const ms = next.getTime() - now;
  const hours = Math.floor(ms / 3_600_000);
  const days = Math.floor(hours / 24);
  return {
    label: days > 0 ? `${days}d ${hours % 24}h` : `${hours}h ${Math.floor((ms % 3_600_000) / 60_000)}m`,
    urgent: ms < 6 * 3_600_000,
  };
}

function DivisionView() {
  const [division, setDivision] = useState(null);
  const { data, loading, error } = useGroups(division);
  if (loading && !data) return <p className="cx-sweep-quiet">Loading…</p>;
  if (data && data.setup === false) {
    return <p className="cx-sweep-quiet">Groups aren't switched on yet. The individual board works either way.</p>;
  }
  if (error) return <p className="cx-sweep-quiet cx-danger" role="alert">{error}</p>;
  if (!data) return null;
  return <DivisionBoard data={data} division={division ?? data.group?.division ?? 10} onPickDivision={setDivision} />;
}

export default function ConsoleLeaderboard({ S, userId, navigate, createdAt = null }) {
  // The climb keeps your own number to itself in your first week, here as on its Hub.
  const { isClimb } = useDesign();
  const quiet = isClimb && ratingIsQuiet({ S, createdAt, today: getTodayStr() });
  const [individual, setIndividual] = useState(false);
  const clock = useWeekClock();
  // Your own division's size decides how many move (the request is shared with the board below).
  const { data } = useGroups();
  const groups = data?.group?.of ?? null;

  return (
    <section className="section active cx-page cx-sweep-page cx-sweep-leaderboard">
      <PageHead
        title="League"
        meta={`Settles every Monday. ${movesLine(groups)}`}
        actions={(
          <div className={`cx-sweep-clock${clock.urgent ? ' is-urgent' : ''}`}>
            <span className="cx-t12 cx-muted">Week closes in</span>
            <span className="cx-num cx-t17">{clock.label}</span>
          </div>
        )}
      />
      {/* One scroll (2026-12-08). It was three boards behind a second row of
          tabs: your group, then its division, then the individual board. */}
      <div className="cx-lg" data-testid="cx-lg">
        <div>
          <h2 className="cx-lg-h">Your group</h2>
          <div className="cx-sweep-scope cx-sweep-groups">
            <GroupsTab view="group" quiet={quiet} />
          </div>
        </div>
        <details className="cx-lg-how">
          <summary>How groups work <Icon name="chevron-down" size={16} /></summary>
          <p>A group shares one weekly score: the sum of how much everyone&rsquo;s rating grew since Monday, not the sum of their ratings. So a group cannot win by recruiting one person with a big number, and a member having a quiet month costs the group nothing.</p>
          <p>Each Monday {MOVES_RULE}. The three biggest climbers in every group are paid in coins. Groups are by invitation: someone inside has the code.</p>
        </details>
        <div>
          <h2 className="cx-lg-h">Division</h2>
          <DivisionView />
        </div>
        <button type="button" className="cx-lg-more" aria-expanded={individual} onClick={() => setIndividual(v => !v)} data-testid="cx-lg-individual">
          <span>Individual board<small>You against your friends, or everyone who has opted in</small></span>
          <Icon name={individual ? 'chevron-up' : 'chevron-down'} size={18} />
        </button>
        {individual && (
          <div className="cx-sweep-scope cx-sweep-lbpanel">
            <LeaderboardPanel
              userId={userId}
              quiet={quiet}
              onOpenSelfBreakdown={() => navigate?.('hub')}
              onAddFriends={() => navigate?.('friends')}
              onOpenSettings={() => navigate?.('settings')}
            />
          </div>
        )}
      </div>
    </section>
  );
}
