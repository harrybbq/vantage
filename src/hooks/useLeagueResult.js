/**
 * Last week's league result for the signed-in member's group, once
 * (lib/league/lastWeek.js has the rules and the reasons).
 *
 * Cost: nothing at all once this device has looked this week. Otherwise
 * two small indexed reads, and two more only when there is a result to
 * show. Everything fails soft: a missing table, RLS saying no, or being
 * offline all mean "nothing to show", and it looks again next open.
 */
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { mondayOf, shouldCheck, readSeen, markSeen, pickResult } from '../lib/league/lastWeek';

const storageOrNull = () => { try { return window.localStorage; } catch { return null; } };

export function useLeagueResult(userId, enabled = true) {
  const [found, setFound] = useState(null);

  useEffect(() => {
    if (!userId || !enabled) return undefined;
    const storage = storageOrNull();
    const now = new Date();
    if (!storage || !shouldCheck(readSeen(storage), now)) return undefined;
    let live = true;
    // Settling runs on Monday. Until Tuesday "nothing yet" may only mean
    // "not settled yet", so the look is not recorded and it tries again.
    const settledByNow = now.getDay() !== 1;
    (async () => {
      try {
        const mem = await supabase.from('group_members').select('group_id, joined_at').eq('user_id', userId).limit(1).maybeSingle();
        if (mem.error || !live) return;
        if (!mem.data) { if (settledByNow) markSeen(storage, mondayOf(now)); return; }
        const wk = await supabase.from('league_weeks')
          .select('week_start, division, position, score, outcome, settled_at')
          .eq('group_id', mem.data.group_id).order('week_start', { ascending: false }).limit(1).maybeSingle();
        if (wk.error || !live) return;
        const result = pickResult(wk.data, { joinedAt: mem.data.joined_at, now });
        if (!result) { if (settledByNow) markSeen(storage, mondayOf(now)); return; }
        const [grp, cnt] = await Promise.all([
          supabase.from('groups').select('name').eq('id', mem.data.group_id).maybeSingle(),
          supabase.from('league_weeks').select('id', { count: 'exact', head: true }).eq('week_start', result.week).eq('division', result.division),
        ]);
        if (!live) return;
        setFound({ result, groupName: grp.data?.name || '', groups: cnt.error ? 0 : (cnt.count || 0) });
      } catch { /* offline: next open */ }
    })();
    return () => { live = false; };
  }, [userId, enabled]);

  const dismiss = useCallback(() => {
    const storage = storageOrNull();
    if (storage) markSeen(storage, mondayOf(new Date()));
    setFound(null);
  }, []);

  return { found, dismiss };
}
