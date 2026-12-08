/**
 * useGroups — the group league board, and the actions that change it.
 *
 * Same shape and the same trust boundary as useLeaderboard: the server
 * assembles the table from profiles it reads itself, and the client
 * renders what it is given. Nothing here derives a score.
 *
 * `setup: false` in the response means groups_schema.sql has not been
 * run on this project yet. That is a state, not an error — the tab says
 * so and the rest of the leaderboard carries on.
 */
import { useCallback, useEffect, useState } from 'react';
// The transport and the cache live in lib/groups/api so a caller that
// only wants to act — joining from an invite in a message thread —
// can do it without mounting this hook and fetching a whole board.
import { callGroups as call, boardCache as cache, CACHE_TTL_MS } from '../lib/groups/api';

/** A board being fetched, by cache key: two views of the same board on one
 *  page (the League's group and its division) share the request. */
const inflight = new Map();

export function useGroups(division = null) {
  const key = String(division ?? 'mine');
  const cached = cache.get(key);
  const fresh = cached && (Date.now() - cached.ts) < CACHE_TTL_MS;
  const [data, setData] = useState(fresh ? cached.data : null);
  const [loading, setLoading] = useState(!fresh);
  const [error, setError] = useState(null);
  const [tick, setTick] = useState(0);

  const load = useCallback(async (force) => {
    if (!force) {
      const c = cache.get(key);
      if (c && (Date.now() - c.ts) < CACHE_TTL_MS) { setData(c.data); setLoading(false); return; }
    }
    setLoading(true); setError(null);
    try {
      let pending = inflight.get(key);
      if (!pending) {
        pending = call(division ? { action: 'board', division } : { action: 'board' }).finally(() => inflight.delete(key));
        inflight.set(key, pending);
      }
      const body = await pending;
      cache.set(key, { ts: Date.now(), data: body });
      setData(body);
    } catch (e) {
      setError(e.message || 'Could not load your group.');
    } finally {
      setLoading(false);
    }
  }, [key, division]);

  useEffect(() => { load(false); }, [load, tick]);

  /** Any write invalidates every cached division — a join changes a
   *  member count in one table and a score in another. */
  const act = useCallback(async (payload) => {
    const out = await call(payload);
    cache.clear();
    setTick(t => t + 1);
    return out;
  }, []);

  return {
    data, loading, error,
    refresh: () => { cache.clear(); setTick(t => t + 1); },
    createGroup: (name, crestColor) => act({ action: 'create', name, crestColor }),
    joinGroup: code => act({ action: 'join', code }),
    leaveGroup: () => act({ action: 'leave' }),
    renameGroup: (name, crestColor) => act({ action: 'rename', name, crestColor }),
    rotateCode: () => act({ action: 'rotateCode' }),
    kickMember: userId => act({ action: 'kick', userId }),
    /* The picture. `image` is the data URL from toCrestDataUrl; the
       server screens it and answers with the status it landed in, so
       the leader is told "waiting" or "not approved, because…" in the
       same breath as the upload rather than on a later refresh. */
    setCrest: image => act({ action: 'setCrest', image }),
    removeCrest: () => act({ action: 'removeCrest' }),
  };
}
