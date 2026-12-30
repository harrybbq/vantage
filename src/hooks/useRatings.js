/**
 * useRatings — keeps S.ratings fresh as state changes and asks the
 * server to recompute the canonical (friend-visible) ratings on a
 * larger debounce.
 *
 * Two cadences:
 *   - Client recompute: 1.5s debounce after S changes. Local-only
 *     write to S.ratings so the user sees their rating update fast.
 *   - Server recompute: 30s debounce. Fires the Netlify function
 *     `recompute-ratings` which re-derives from raw user_data and
 *     writes to profiles.{ratings, ratings_ovr, ratings_computed_at}.
 *     Friends read THOSE columns — not S.ratings — so editing the
 *     local JSON doesn't fool anyone else.
 *
 * The server recompute is intentionally slower than the client one:
 *   - Reduces request volume during heavy editing.
 *   - User sees the local rating tick UP fast (rewarding feel).
 *   - Server canonical value catches up within 30s, plenty for the
 *     friends rail use case.
 *
 * ── Which rules (2026-12-30) ─────────────────────────────────────────
 * The server says. Its answer carries `climb` (cached as S.ratingClimb)
 * once the new rules are on, and both sides then run lib/ratings/rules.js.
 * Without one the old rules answer here too (derive.js), so the app and
 * the boards never disagree. An account that has never been told asks
 * soon after opening rather than after half a minute, so a new person's
 * first number is already by the right rules.
 *
 * What moves the rating and is not in S: a day's food (the day goes into
 * the cached climb at once) and messages (worth asking the server again).
 * See lib/ratings/bus.js.
 */
import { useEffect, useRef, useState } from 'react';
import { deriveRatings, ratingCtx } from '../lib/ratings/derive';
import { climbNumbers, climbOf, climbPoints, dayOf } from '../lib/ratings/rules';
import { adoptRating, sameNumbers, withFoodDay } from '../lib/ratings/adopt';
import { FOOD_DAY_EVENT, WROTE_EVENT } from '../lib/ratings/bus';
import { supabase } from '../lib/supabase';
import { apiUrl } from '../lib/authFetch';

const CLIENT_DEBOUNCE_MS = 1500;
const SERVER_DEBOUNCE_MS = 30_000;
/** Never been told where the climb started: ask this soon after opening. */
const FIRST_ASK_MS = 2500;
/** A conversation is many messages; the day only counts once. */
const WROTE_GAP_MS = 2 * 60_000;
const MACRO_DAYS_TTL_MS = 5 * 60_000;

/** What the rating rests on under the new rules: the points themselves (a pass
 *  over this climb's days, a millisecond or two). A save that moves no
 *  point asks nobody anything, and none that does can be missed because a
 *  list somewhere forgot to name its source. */
const climbSig = (S, climb) => JSON.stringify([climb.from, climb.extra, climbPoints(S, climb)]);

export function useRatings(userId, S, update, friendCount = 0, hydrated = true) {
  const clientTimerRef = useRef(null);
  const serverTimerRef = useRef(null);
  const lastClientSigRef = useRef(null);
  const lastServerSigRef = useRef(null);
  const askedRef = useRef(false);
  // The newest S, for the events below, which arrive outside a render.
  const stateRef = useRef(S);
  stateRef.current = S;
  // Counts up when something outside S may have moved the rating.
  const [nudge, setNudge] = useState(0);
  // Lifetime on-target macro-day count for the OLD rules' local preview.
  // Nutrition lives in Supabase (not S), so we count it here on a 5-min
  // TTL — the server recomputes its own canonical count.
  const macroDaysRef = useRef({ value: 0, fetchedAt: 0 });
  // The account's creation time, until the server's S.ratingInputs has
  // it: it floors and caps the days counted (lib/ratings/derive ratingCtx).
  const [sessionCreatedAt, setSessionCreatedAt] = useState(null);
  useEffect(() => {
    if (!userId) return undefined;
    let live = true;
    supabase.auth.getSession()
      .then(({ data }) => { if (live) setSessionCreatedAt(data?.session?.user?.created_at || null); })
      .catch(() => {});
    return () => { live = false; };
  }, [userId]);

  useEffect(() => {
    if (!userId || S?.ratingClimb) return;      // the new rules have the food days in the climb
    const cached = macroDaysRef.current;
    if (Date.now() - cached.fetchedAt < MACRO_DAYS_TTL_MS) return;
    let live = true;
    (async () => {
      try {
        const { data: goalRow } = await supabase
          .from('nutrition_macros').select('daily_goal')
          .eq('user_id', userId).eq('name', 'Calories').maybeSingle();
        const goal = Number(goalRow?.daily_goal) || 0;
        if (!goal) { macroDaysRef.current = { value: 0, fetchedAt: Date.now() }; return; }
        const { count } = await supabase
          .from('nutrition_daily_summary')
          .select('log_date', { count: 'exact', head: true })
          .eq('user_id', userId)
          .gte('calories', Math.round(goal * 0.5))
          .lte('calories', Math.round(goal * 1.3));
        if (live) macroDaysRef.current = { value: count || 0, fetchedAt: Date.now() };
      } catch { /* preview-only — server count is canonical */ }
    })();
    return () => { live = false; };
  }, [userId, S]);

  // ── Food and messages ──
  useEffect(() => {
    if (!userId || !hydrated) return undefined;
    let last = 0, unread = 0;
    // Only while today is still open: once you have both written, there is nothing more to learn.
    const talk = () => {
      const climb = climbOf(stateRef.current);
      if (!climb || climb.two.includes(dayOf(Date.now())) || Date.now() - last < WROTE_GAP_MS) return;
      last = Date.now();
      setNudge(n => n + 1);
    };
    const onFood = e => {
      const { day, on } = e.detail || {};
      if (day) update(prev => withFoodDay(prev, day, on));
    };
    const onUnread = e => { const n = Number(e.detail) || 0; if (n > unread) talk(); unread = n; };
    window.addEventListener(FOOD_DAY_EVENT, onFood);
    window.addEventListener(WROTE_EVENT, talk);
    window.addEventListener('vantage:dm-unread', onUnread);
    return () => {
      window.removeEventListener(FOOD_DAY_EVENT, onFood);
      window.removeEventListener(WROTE_EVENT, talk);
      window.removeEventListener('vantage:dm-unread', onUnread);
    };
  }, [userId, hydrated, update]);

  useEffect(() => {
    if (!S) return;
    /* Nothing is recomputed against the local backup. It is a slimmed
       copy painted for speed while the cloud answers, and deriving a
       rating from it means writing a number from an incomplete picture
       — then correcting it a moment later. That correction is what the
       user sees, and from the outside it is indistinguishable from the
       app losing their progress. */
    if (!hydrated) return;
    const climb = climbOf(S);
    // Under the old rules: a cheap signature of anything that affects them.
    const sig = climb ? climbSig(S, climb) : JSON.stringify({
      achs: (S.achievements || []).map(a => `${a.id}:${a.category || ''}:${a.completed ? 1 : 0}:${a.completedAt || 0}:${a.createdAt || 0}`).join('|'),
      trks: (S.trackers || []).map(t => `${t.id}:${t.category || ''}:${t.dailyGoal || ''}`).join('|'),
      logs: Object.keys(S.logs || {}).slice(-30).join(','),
      sav: (S.savings || []).map(g => `${g.id}:${g.target}:${g.current}`).join('|'),
      vis: Object.keys(S.visions || {}).sort().join(','),
      bs:  S.brainScore?.result || 0,
      f:   friendCount,
      vit: Object.keys(S.vitalsLog || {}).length,
      brn: Object.keys(S.burnLog || {}).length,
      md:  macroDaysRef.current.value,
      pb:  S.prestigeBaseline || null,
      ri:  S.ratingInputs || null,
      ca:  sessionCreatedAt,
    });

    // ── Client recompute ──
    if (sig !== lastClientSigRef.current) {
      clearTimeout(clientTimerRef.current);
      clientTimerRef.current = setTimeout(() => {
        // The same inputs the server counts with, so this preview is the
        // leaderboard's sum, not a bigger one.
        const next = climb ? climbNumbers(S, climb) : deriveRatings(S, {
          ...ratingCtx(S, { friendCount, macroDays: macroDaysRef.current.value, createdAt: sessionCreatedAt }),
          baseline: S.prestigeBaseline || {},
        });
        // Skip the write if nothing changed (avoids endless update loops
        // since update() schedules a cloud save which re-runs this hook).
        if (sameNumbers(S.ratings, next)) return;
        update(p => ({ ...p, ratings: { ...next, computedAt: new Date().toISOString() } }));
        lastClientSigRef.current = sig;
      }, CLIENT_DEBOUNCE_MS);
    }

    // ── Server recompute ──
    // Same signature gate. Function may 404 in dev (Netlify not running)
    // or return an error if the user has no profile yet — we swallow.
    const ask = `${sig}#${nudge}`;
    if (userId && ask !== lastServerSigRef.current) {
      clearTimeout(serverTimerRef.current);
      const soon = !climb && !askedRef.current;
      serverTimerRef.current = setTimeout(async () => {
        try {
          const { data: { session } } = await supabase.auth.getSession();
          const token = session?.access_token;
          if (!token) return;
          askedRef.current = true;
          const res = await fetch(apiUrl('/.netlify/functions/recompute-ratings'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ userId }),
          });
          // Prestige, where the climb started, and the numbers: one write,
          // and none when the answer says what we knew (lib/ratings/adopt.js).
          if (res.ok) {
            const body = await res.json().catch(() => null);
            if (body) update(p => adoptRating(p, body));
            // What the server just told us (a food day from another phone) is
            // not news to it. Settled, unless this was the first ask of all,
            // which went out before this session's edits had been saved.
            const told = body && !soon ? climbOf(adoptRating(S, body)) : null;
            if (told) { lastServerSigRef.current = `${climbSig(S, told)}#${nudge}`; return; }
          }
          lastServerSigRef.current = ask;
        } catch {
          // Silent — server recompute is a nice-to-have, not a blocker.
        }
      }, soon ? FIRST_ASK_MS : SERVER_DEBOUNCE_MS);
    }

    return () => {
      clearTimeout(clientTimerRef.current);
      clearTimeout(serverTimerRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [S, userId, friendCount, hydrated, sessionCreatedAt, nudge]);
}
