-- ============================================================================
-- The rating's new rules (Track, Health, Social) — December 2026
-- ============================================================================
-- Run in the Supabase SQL editor. One transaction: if any statement fails,
-- nothing changes. Safe to run twice.
--
-- ── RUN ORDER ───────────────────────────────────────────────────────────────
--   1. supabase/wipe_guard_2026_12.sql  (the safety copies; no deploy needed)
--   2. THIS FILE.
--   3. Deploy, the same day. DO NOT DEPLOY BEFORE THIS HAS RUN.
--
--   This file before the deploy: nothing happens. The app that is live does
--     not know the column or the function. Nobody's number moves.
--   The deploy, with this file already run: each account moves to the new
--     rules the first time its rating is worked out (its owner opens the app,
--     a friend opens the board, or the 03:00 snapshot job, whichever is
--     first; everyone is over by the next morning). No number goes down.
--   The deploy WITHOUT this file is a mistake, not a choice. Nothing breaks
--     and nothing is lost: the server finds no function, keeps the old rules
--     and tells the app so. But the new forms are already saying "every tick
--     counts" and saving new trackers and goals with no category, which the
--     old rules pay nothing. If it has happened, run this file now: those
--     ticks count from then on, and the numbers change that day.
--   No league pays for the step either way: the size of each account's step
--     is written beside its climb (rating_climb.step) and is taken off the
--     week it falls in.
--
--   "canceling statement due to lock timeout": somebody was busy with the
--     profiles table for five seconds. Nothing was changed. Run it again.
--
--   Going back: redeploy the build before. It never reads this column, and
--     profiles.prestige_baseline is still written at every prestige, so the
--     old numbers come back as each account is next worked out. Leave the
--     column where it is. Nothing here needs undoing.
--
-- ── PREREQUISITES (already run in the live DB) ──────────────────────────────
--   ratings_schema.sql, prestige_schema.sql, audit_schema_2026_10.sql
--   (profiles.prestiged_at), privacy_lockdown_2026_10b.sql, social_schema.sql,
--   messages_schema.sql, groups_schema.sql, nutrition_schema.sql. The guard
--   below stops with the name of whatever is missing.
--
-- ── WHAT IT DOES ────────────────────────────────────────────────────────────
--   A. profiles.rating_climb   one new nullable jsonb column: where this climb
--                              started. Written by the Netlify functions only.
--                              Adding it rewrites no row.
--   B. rating_facts(p_user)    what a rating is worked out from, in one read:
--                              dates and ids; the AMOUNT logged on a tracker
--                              each day, the TARGETS it has had (one removed
--                              since too, without its name), and the
--                              CALORIES and STEPS of an activity, because the
--                              rules ask whether a target was met or anything
--                              was burned; and counts. For vitals only that
--                              one was logged, never the reading. Never a
--                              name, a title, a note, a message, a photo or a
--                              whole state key. Only the server may ask.
--
-- Changes no existing row, policy, function or grant. Deletes nothing.
--
-- ── VERIFY AFTER RUNNING ────────────────────────────────────────────────────
--   -- 1. The column is the server's alone. Expect: false, false, false, true
--   select has_column_privilege('authenticated', 'public.profiles', 'rating_climb', 'select'),
--          has_column_privilege('authenticated', 'public.profiles', 'rating_climb', 'update'),
--          has_column_privilege('anon',          'public.profiles', 'rating_climb', 'select'),
--          has_column_privilege('service_role',  'public.profiles', 'rating_climb', 'update');
--   -- 2. So is the function. Expect: false, false, true
--   select has_function_privilege('authenticated', 'public.rating_facts(uuid)', 'execute'),
--          has_function_privilege('anon',          'public.rating_facts(uuid)', 'execute'),
--          has_function_privilege('service_role',  'public.rating_facts(uuid)', 'execute');
--   -- 3. How big an answer is, per account (bytes; a few thousand is normal):
--   begin;
--   select set_config('request.jwt.claims', '{"role":"service_role"}', true);
--   select left(id::text, 8) as account, length(public.rating_facts(id)::text) as bytes from public.profiles;
--   rollback;
-- ============================================================================

begin;
-- The new column needs the profiles table to itself for an instant. If someone
-- is in the way, give up rather than make every sign-in queue behind this.
set local lock_timeout = '5s';

-- ── Guard ───────────────────────────────────────────────────────────────────
do $$
declare
  need text;
begin
  foreach need in array array[
    'user_data.state', 'profiles.prestige', 'profiles.prestige_baseline', 'profiles.prestiged_at',
    'profiles.ratings', 'profiles.ratings_ovr', 'profiles.ratings_computed_at', 'profiles.last_active_at',
    'friendships.accepted_at', 'messages.recipient_id', 'league_weeks.week_start', 'group_members.joined_at',
    'nutrition_daily_summary.entry_count', 'nutrition_macros.daily_goal']
  loop
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public'
                      and table_name = split_part(need, '.', 1) and column_name = split_part(need, '.', 2)) then
      raise exception 'public.% is missing: run the prerequisite SQL listed in this file''s header first.', need;
    end if;
  end loop;
end
$$;

-- ── A. Where a climb started ────────────────────────────────────────────────
-- { v, at, from, start: { brain, fitness, social }, extra, step: { at, by } }
-- src/lib/ratings/rules.js says what each means; netlify/lib/recompute.js is
-- the only writer.
alter table public.profiles add column if not exists rating_climb jsonb;

comment on column public.profiles.rating_climb is
  'Where the rating''s current climb started (netlify/lib/recompute.js). Server-owned: never grant it to authenticated.';

-- A new column inherits a TABLE-level grant if there is one. There should be
-- none (privacy_lockdown_2026_10b.sql grants columns by name), so this is a
-- belt to that brace; the check at the foot refuses the lot if it is not so.
revoke select (rating_climb), insert (rating_climb), update (rating_climb)
  on public.profiles from public, anon, authenticated;

-- ── B. What a rating is worked out from ─────────────────────────────────────
-- `state` in the answer has S's own shape, cut down to the fields the rules
-- read and to the days that can still matter, so the server runs the very
-- file the app runs. WHAT COUNTS IS DECIDED THERE, not here: this only picks
-- dates, ids, amounts and counts out, so a change to the rules does not need
-- this file run again.
--
-- A state is written by its owner, so each `limit` below says how much of one
-- is looked at: many times what anybody has, and the same as LIMITS in
-- rules.js. One account cannot decide how long the nightly job takes.
--
-- Load: the state (about a megabyte, most of it pictures) is unpacked ONCE
-- (`|| '{}'` hands back an in-memory copy; every `state -> 'key'` on the
-- column itself would unpack it again) and a few kilobytes leave the database.
-- It replaces six requests.
create or replace function public.rating_facts(p_user uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  s         jsonb;
  prof      jsonb;
  created   timestamptz;
  since     date;            -- the first day anything is looked at
  since_day text;
  since_ms  numeric;
  until_day text;
  tr        jsonb;
  gone      jsonb;
  goal      numeric;
  is_num    constant text := '^\s*-?[0-9]+(\.[0-9]+)?\s*$';
  is_source constant text := '^[a-z]{2,20}$';
  is_day    constant text := '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$';
begin
  -- The person themself, or the server. Only the server may execute it at all
  -- (grants below); this holds even if a later file grants it more widely.
  if p_user is null
     or not (current_setting('role', true) = 'service_role'
             or coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role'
             or coalesce(p_user = auth.uid(), false)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select jsonb_build_object(
           'prestige', p.prestige, 'prestige_baseline', p.prestige_baseline, 'prestiged_at', p.prestiged_at,
           'ratings', p.ratings, 'ratings_ovr', p.ratings_ovr, 'ratings_computed_at', p.ratings_computed_at,
           'last_active_at', p.last_active_at, 'rating_climb', p.rating_climb)
    into prof from public.profiles p where p.id = p_user;
  select u.created_at into created from auth.users u where u.id = p_user;

  -- Far enough back for whatever the climb turns out to be counted from, and
  -- eight days more (a league week a climb began in the middle of).
  since := coalesce(
    case when prof #>> '{rating_climb,from}' ~ is_day then (prof #>> '{rating_climb,from}')::date end,
    ((prof ->> 'prestiged_at')::timestamptz at time zone 'UTC')::date,
    case when coalesce((prof ->> 'prestige')::int, 0) > 0 then (now() at time zone 'UTC')::date - 31 end,
    (created at time zone 'UTC')::date - 2,
    (now() at time zone 'UTC')::date - 400) - 8;
  since_day := to_char(since, 'YYYY-MM-DD');
  until_day := to_char((now() at time zone 'UTC')::date + 2, 'YYYY-MM-DD');
  since_ms  := extract(epoch from (since::timestamp at time zone 'UTC')) * 1000;

  select coalesce(u.state, '{}'::jsonb) || '{}'::jsonb into s from public.user_data u where u.id = p_user;
  if s is null or jsonb_typeof(s) <> 'object' then s := '{}'::jsonb; end if;

  select m.daily_goal into goal from public.nutrition_macros m
   where m.user_id = p_user and m.name = 'Calories' order by m.created_at limit 1;

  -- What a day's amount is judged by: the trackers there are, and what is kept
  -- of those removed since (src/lib/trackers/past.js: no name). `earlier` is
  -- how one stood before it was changed: a day keeps what it was lived under.
  select coalesce(jsonb_agg(y.o order by y.n) filter (where not y.removed), '[]'::jsonb),
         coalesce(jsonb_object_agg(y.k, y.o) filter (where y.removed), '{}'::jsonb)
    into tr, gone
    from (select x.removed, x.n, x.k, jsonb_strip_nulls(jsonb_build_object(
            'id', case when not x.removed then x.t -> 'id' end,
            'at', case when x.removed and x.t ->> 'at' ~ is_num then x.t -> 'at' end,
            'type', case when x.t ->> 'type' = 'boolean' then 'boolean' else 'number' end,
            'category', case when x.t ->> 'category' in ('brain', 'finance', 'fitness', 'social') then x.t ->> 'category' end,
            'dailyGoal', case when x.t ->> 'dailyGoal' ~ is_num then x.t -> 'dailyGoal' end,
            'auto', case when x.t #>> '{auto,source}' ~ is_source then jsonb_build_object(
                      'source', x.t #> '{auto,source}',
                      'threshold', case when x.t #>> '{auto,threshold}' ~ is_num then x.t #> '{auto,threshold}' end) end,
            'earlier', (select jsonb_agg(jsonb_build_object('to', q.e -> 'to',
                                 'dailyGoal', case when q.e ->> 'dailyGoal' ~ is_num then q.e -> 'dailyGoal' end,
                                 'auto', case when q.e #>> '{auto,source}' ~ is_source then jsonb_build_object(
                                           'source', q.e #> '{auto,source}',
                                           'threshold', case when q.e #>> '{auto,threshold}' ~ is_num then q.e #> '{auto,threshold}' end) end)
                               order by (q.e ->> 'to') collate "C", q.n)
                          from (select c.e, c.n from jsonb_array_elements(case when jsonb_typeof(x.t -> 'earlier') = 'array' then x.t -> 'earlier' else '[]'::jsonb end) with ordinality c(e, n)
                                 where jsonb_typeof(c.e -> 'to') = 'string' and c.e ->> 'to' ~ is_day and (c.e ->> 'to') collate "C" >= since_day
                                 order by (c.e ->> 'to') collate "C" desc, c.n desc limit 100) q))) as o
            from ((select false as removed, a.n, null::text as k, a.t
                     from jsonb_array_elements(case when jsonb_typeof(s -> 'trackers') = 'array' then s -> 'trackers' else '[]'::jsonb end) with ordinality a(t, n)
                    where jsonb_typeof(a.t) = 'object' and a.t ? 'id' order by a.n limit 200)
                  union all
                  (select true, 0, b.key, b.value
                     from jsonb_each(case when jsonb_typeof(s -> 'removedTrackers') = 'object' then s -> 'removedTrackers' else '{}'::jsonb end) b
                    where jsonb_typeof(b.value) = 'object'
                    order by case when b.value ->> 'at' ~ is_num then (b.value ->> 'at')::numeric end desc nulls last limit 200)) x) y;

  return jsonb_build_object(
    'v', 1,
    'since', since_day,
    'created_at', created,
    'profile', prof,
    'friend_count', (select count(*) from public.friendships f
                      where f.status = 'accepted' and p_user in (f.requester_id, f.addressee_id)),
    -- Days on target: the old rules' count, kept so that going back to them needs nothing new.
    'macro_days', case when coalesce(goal, 0) > 0 then
        (select count(*) from public.nutrition_daily_summary d
          where d.user_id = p_user and d.calories between round(goal * 0.5) and round(goal * 1.3)) else 0 end,

    -- ── From other tables: days, and nothing else about them ──
    'food', coalesce((select jsonb_agg(to_char(d.log_date, 'YYYY-MM-DD') order by d.log_date)
                        from public.nutrition_daily_summary d
                       where d.user_id = p_user and d.entry_count > 0 and d.log_date >= since), '[]'::jsonb),
    'friends', coalesce((select jsonb_agg(x.day order by x.day) from (
                          select to_char(coalesce(f.accepted_at, f.created_at) at time zone 'UTC', 'YYYY-MM-DD') as day
                            from public.friendships f
                           where f.status = 'accepted' and p_user in (f.requester_id, f.addressee_id)
                             and coalesce(f.accepted_at, f.created_at) >= (since::timestamp at time zone 'UTC')) x), '[]'::jsonb),
    -- Settled weeks of the group the person is in now, from the first full week they were in it.
    'weeks', coalesce((select jsonb_agg(distinct to_char(w.week_start, 'YYYY-MM-DD'))
                         from public.group_members g
                         join public.league_weeks w on w.group_id = g.group_id
                        where g.user_id = p_user and w.week_start >= since - 7
                          and (w.week_start::timestamp at time zone 'UTC') >= g.joined_at), '[]'::jsonb),
    -- Days on which this person and the same friend each wrote. The text is never read.
    'two', coalesce((select jsonb_agg(distinct x.day) from (
                       select to_char(m.created_at at time zone 'UTC', 'YYYY-MM-DD') as day
                         from public.messages m
                        where p_user in (m.sender_id, m.recipient_id)
                          and m.created_at >= (since::timestamp at time zone 'UTC')
                        group by 1, case when m.sender_id = p_user then m.recipient_id else m.sender_id end
                       having bool_or(m.sender_id = p_user) and bool_or(m.recipient_id = p_user)) x), '[]'::jsonb),

    -- ── From the state ──
    'state', jsonb_build_object(
      'trackers', tr,
      'removedTrackers', gone,

      -- { day: { tracker id: amount } }. Anything typed in words comes out as '?'.
      'logs', coalesce((select jsonb_object_agg(x.day, x.cells) from (
            select e.key as day, (select jsonb_object_agg(c.key, case
                      when jsonb_typeof(c.value) in ('boolean', 'number') then c.value
                      when jsonb_typeof(c.value) = 'string' and c.value #>> '{}' ~ is_num then c.value
                      else '"?"'::jsonb end)
                from (select * from jsonb_each(e.value) v
                       where v.value not in ('null'::jsonb, 'false'::jsonb, '""'::jsonb) limit 200) c) as cells
              from jsonb_each(case when jsonb_typeof(s -> 'logs') = 'object' then s -> 'logs' else '{}'::jsonb end) e
             where e.key ~ is_day and e.key collate "C" between since_day and until_day and jsonb_typeof(e.value) = 'object') x
           where x.cells is not null), '{}'::jsonb),
      -- Which of those cells a reading filled in, and which kind of reading.
      'logsAuto', coalesce((select jsonb_object_agg(x.day, x.cells) from (
            select e.key as day, (select jsonb_object_agg(c.key, c.value) from (select * from jsonb_each(e.value) v
               where jsonb_typeof(v.value) = 'string' and v.value #>> '{}' ~ '^[a-z]{2,20}$' and v.value #>> '{}' <> 'manual' limit 200) c) as cells
              from jsonb_each(case when jsonb_typeof(s -> 'logsAuto') = 'object' then s -> 'logsAuto' else '{}'::jsonb end) e
             where e.key ~ is_day and e.key collate "C" between since_day and until_day and jsonb_typeof(e.value) = 'object') x
           where x.cells is not null), '{}'::jsonb),

      -- That a reading was taken, never what it said.
      'vitalsLog', coalesce((select jsonb_object_agg(x.day, x.cells) from (
            select e.key as day, (select jsonb_object_agg(c.key, 1) from jsonb_each(e.value) c
               where c.value <> 'null'::jsonb
                 and c.key in ('weight', 'sleep', 'rhr', 'hrv', 'recovery', 'strain', 'burnKcal', 'stepsWhoop', 'stepsOura')) as cells
              from jsonb_each(case when jsonb_typeof(s -> 'vitalsLog') = 'object' then s -> 'vitalsLog' else '{}'::jsonb end) e
             where e.key ~ is_day and e.key collate "C" between since_day and until_day and jsonb_typeof(e.value) = 'object') x
           where x.cells is not null), '{}'::jsonb),

      'burnLog', coalesce((select jsonb_object_agg(x.day, x.cells) from (
            select e.key as day, (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                      'id', case when jsonb_typeof(a -> 'id') = 'string' then left(a ->> 'id', 40) end,
                      'kcal', case when a ->> 'kcal' ~ is_num then a -> 'kcal' end,
                      'steps', case when jsonb_typeof(a -> 'steps') = 'number' then a -> 'steps' end,
                      -- Older imports keep the count only in the label: "9,500 steps". Any other label is somebody's words.
                      'label', case when a ->> 'label' ~* '^[0-9,]+\s*steps$' then a -> 'label' end)))
                from (select v.a from jsonb_array_elements(e.value) with ordinality v(a, n)
                       where jsonb_typeof(v.a) = 'object' order by v.n limit 100) q) as cells
              from jsonb_each(case when jsonb_typeof(s -> 'burnLog') = 'object' then s -> 'burnLog' else '{}'::jsonb end) e
             where e.key ~ is_day and e.key collate "C" between since_day and until_day and jsonb_typeof(e.value) = 'array') x
           where x.cells is not null), '{}'::jsonb),

      'achievements', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'completed', case when a -> 'completed' = 'true'::jsonb then true end,
            'createdAt', case when a ->> 'createdAt' ~ '^[0-9T:.Z+ -]+$' then a -> 'createdAt' end,
            'completedAt', case when a ->> 'completedAt' ~ '^[0-9T:.Z+ -]+$' then a -> 'completedAt' end)))
          from (select a from jsonb_array_elements(case when jsonb_typeof(s -> 'achievements') = 'array' then s -> 'achievements' else '[]'::jsonb end) a
         where jsonb_typeof(a) = 'object'
           and (jsonb_typeof(a -> 'completedAt') = 'string' or jsonb_typeof(a -> 'createdAt') = 'string'
             or case when jsonb_typeof(a -> 'completedAt') = 'number' then (a ->> 'completedAt')::numeric end >= since_ms
             or case when jsonb_typeof(a -> 'createdAt') = 'number' then (a ->> 'createdAt')::numeric end >= since_ms) limit 10000) q), '[]'::jsonb),

      'habits', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'kind', case when h ->> 'kind' = 'cut' then 'cut' end,
            'startTime', case when h ->> 'startTime' ~ is_num then h -> 'startTime' end,
            'addedAt', case when h ->> 'addedAt' ~ is_num then h -> 'addedAt' end,
            'finishedAt', case when h ->> 'finishedAt' ~ is_num then h -> 'finishedAt' end,
            'budgetSince', case when h ->> 'budgetSince' ~ is_day then h -> 'budgetSince' end,
            'budget', case when h ->> 'kind' = 'cut' then jsonb_build_object(
                        'max', case when h #>> '{budget,max}' ~ is_num then h #> '{budget,max}' end,
                        'per', case when h #>> '{budget,per}' = 'month' then 'month' else 'week' end) end,
            -- How it was judged before its budget or its kind was changed (cutdown.js).
            'earlier', (select jsonb_agg(jsonb_build_object('to', q.e -> 'to',
                                 'kind', case when q.e ->> 'kind' = 'cut' then 'cut' end,
                                 'max', case when q.e ->> 'max' ~ is_num then q.e -> 'max' end,
                                 'per', case when q.e ->> 'per' = 'month' then 'month' end)
                               order by (q.e ->> 'to') collate "C", q.n)
                          from (select c.e, c.n from jsonb_array_elements(case when jsonb_typeof(h -> 'earlier') = 'array' then h -> 'earlier' else '[]'::jsonb end) with ordinality c(e, n)
                                 where jsonb_typeof(c.e -> 'to') = 'string' and c.e ->> 'to' ~ is_day and (c.e ->> 'to') collate "C" >= since_day
                                 order by (c.e ->> 'to') collate "C" desc, c.n desc limit 20) q),
            -- The newest sixty, as many as the app keeps (progress.js MAX_RUNS).
            'runs', (select jsonb_agg(q.r) from (select jsonb_build_object('start', r -> 'start', 'end', r -> 'end') as r
                       from jsonb_array_elements(case when jsonb_typeof(h -> 'runs') = 'array' then h -> 'runs' else '[]'::jsonb end) r
                      where jsonb_typeof(r -> 'start') = 'number' and jsonb_typeof(r -> 'end') = 'number'
                      order by case when jsonb_typeof(r -> 'end') = 'number' then (r ->> 'end')::numeric end desc limit 60) q),
            'strikeTimes', (select jsonb_agg(q.r) from (select r
                       from jsonb_array_elements(case when jsonb_typeof(h -> 'strikeTimes') = 'array' then h -> 'strikeTimes' else '[]'::jsonb end) r
                      where jsonb_typeof(r) = 'number'
                      order by case when jsonb_typeof(r) = 'number' then (r #>> '{}')::numeric end desc limit 100) q),
            -- Forty days further back: a monthly budget is judged on its whole month.
            'useDays', (select jsonb_agg(q.r) from (select r
                       from jsonb_array_elements(case when jsonb_typeof(h -> 'useDays') = 'array' then h -> 'useDays' else '[]'::jsonb end) r
                      where r #>> '{}' ~ is_day and (r #>> '{}') collate "C" >= to_char(since - 40, 'YYYY-MM-DD')
                      order by (r #>> '{}') collate "C" desc limit 800) q),
            'none', (select jsonb_object_agg(q.key, q.value) from (select r.key, r.value
                       from jsonb_each(case when jsonb_typeof(h -> 'none') = 'object' then h -> 'none' else '{}'::jsonb end) r
                      where r.key ~ is_day and r.value #>> '{}' ~ is_day
                      order by r.key collate "C" desc limit 200) q))))
          from (select x.h from jsonb_array_elements(case when jsonb_typeof(s -> 'habits') = 'array' then s -> 'habits' else '[]'::jsonb end) with ordinality x(h, n)
                 where jsonb_typeof(x.h) = 'object' order by x.n limit 100) q), '[]'::jsonb),

      -- When something was put in the calendar. Not what, nor for which day.
      'calendarEvents', jsonb_build_object('added', coalesce((select jsonb_agg(jsonb_build_object('createdAt', q.at)) from (select v -> 'createdAt' as at
          from jsonb_each(case when jsonb_typeof(s -> 'calendarEvents') = 'object' then s -> 'calendarEvents' else '{}'::jsonb end) e
         cross join lateral jsonb_array_elements(case when jsonb_typeof(e.value) = 'array' then e.value else '[]'::jsonb end) v
         where case when jsonb_typeof(v -> 'createdAt') = 'number' then (v ->> 'createdAt')::numeric end >= since_ms limit 20000) q), '[]'::jsonb)),
      'calendarSpans', coalesce((select jsonb_agg(jsonb_build_object('createdAt', q.at)) from (select v -> 'createdAt' as at
          from jsonb_array_elements(case when jsonb_typeof(s -> 'calendarSpans') = 'array' then s -> 'calendarSpans' else '[]'::jsonb end) v
         where case when jsonb_typeof(v -> 'createdAt') = 'number' then (v ->> 'createdAt')::numeric end >= since_ms limit 5000) q), '[]'::jsonb),
      -- A trip's id is 'h' and the moment it was added. Its photo sits in the same record and is never touched.
      'holidays', coalesce((select jsonb_agg(jsonb_build_object('id', q.id)) from (select v -> 'id' as id
          from jsonb_array_elements(case when jsonb_typeof(s -> 'holidays') = 'array' then s -> 'holidays' else '[]'::jsonb end) v
         where case when v ->> 'id' ~ '^h[0-9]{12,14}$' then substr(v ->> 'id', 2)::numeric end >= since_ms limit 5000) q), '[]'::jsonb),
      'lifts', jsonb_build_object('sessions', coalesce((select jsonb_agg(jsonb_build_object('date', q.date)) from (select v -> 'date' as date
          from jsonb_array_elements(case when jsonb_typeof(s #> '{lifts,sessions}') = 'array' then s #> '{lifts,sessions}' else '[]'::jsonb end) v
         where v ->> 'date' ~ is_day and (v ->> 'date') collate "C" >= since_day limit 5000) q), '[]'::jsonb))
    ));
end;
$$;

comment on function public.rating_facts(uuid) is
  'Dates, ids, tracker amounts, calories and counts a rating is worked out from (netlify/lib/recompute.js). Service role only.';

-- Supabase grants every new function to the API roles; take that back.
revoke all on function public.rating_facts(uuid) from public, anon, authenticated;
grant execute on function public.rating_facts(uuid) to service_role;

-- ── Refuse the lot if a client could reach either ───────────────────────────
do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if has_column_privilege(r, 'public.profiles', 'rating_climb', 'update')
       or has_column_privilege(r, 'public.profiles', 'rating_climb', 'insert')
       or has_column_privilege(r, 'public.profiles', 'rating_climb', 'select') then
      raise exception '% can reach profiles.rating_climb through a table-level grant: run privacy_lockdown_2026_10b.sql first.', r;
    end if;
    if has_function_privilege(r, 'public.rating_facts(uuid)', 'execute') then
      raise exception '% can execute rating_facts.', r;
    end if;
  end loop;
end
$$;

-- PostgREST picks a new function up on its own; this makes it now.
notify pgrst, 'reload schema';

commit;
