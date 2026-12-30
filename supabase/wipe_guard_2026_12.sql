-- ============================================================================
-- The wipe safety net: three caches it must not mistake for a person's data
-- ============================================================================
-- Run in the Supabase SQL editor, BEFORE rating_climb_2026_12.sql. One
-- transaction; safe to run twice. It needs no deploy: the app that is live is
-- helped by it as it stands.
--
-- ── WHAT IS WRONG ───────────────────────────────────────────────────────────
-- Every save of a state passes a trigger (user_data_history_schema.sql). When
-- the state that is there holds something and the one replacing it is EMPTY, the
-- trigger keeps a copy of the old one, marked 'pre-wipe'. That copy is what a
-- wiped account is restored from.
--
-- "Empty" is vb_state_meaningful: any store with something in it counts, but
-- for a list of keys the app fills in by itself. The app's own copy of that list
-- (MEANINGFUL_IGNORE in src/lib/state/meaningful.js) has grown since this one
-- was written. It leaves out prestigeBaseline and ratingInputs, which the app
-- writes from the server's answer within a minute of opening, and with the
-- rating's new rules ratingClimb. A state wiped to nothing but still carrying
-- one of those reads as full here, so NO 'pre-wipe' copy is taken: only the
-- once-a-day one, if most of a day has gone by since the last.
--
-- ── WHAT IT DOES ────────────────────────────────────────────────────────────
-- Replaces ONE function, public.vb_state_meaningful(jsonb). The body is the one
-- in audit_schema_2026_10.sql, letter for letter, with those three keys added to
-- its list. No table, row, trigger, policy or grant changes, and no copy already
-- kept is touched. A state with anything of the person's own in it is treated
-- exactly as before; only one holding nothing but those caches now reads as the
-- empty state it is.
--
-- If the function in the database is not one this repository knows, the file
-- stops and changes nothing: somebody has altered it by hand, and that is worth
-- a look first.
--
-- src/lib/state/meaningful.test.mjs fails if the app's list and the newest one
-- here ever differ again.
-- ============================================================================

begin;
set local lock_timeout = '5s';

-- ── Only over a version we know ─────────────────────────────────────────────
do $guard$
declare
  live text;
begin
  select md5(regexp_replace(p.prosrc, '\s+', '', 'g')) into live
    from pg_catalog.pg_proc p
   where p.oid = pg_catalog.to_regprocedure('public.vb_state_meaningful(jsonb)');
  if live is null then
    raise exception 'public.vb_state_meaningful does not exist: run user_data_history_schema.sql and audit_schema_2026_10.sql first.';
  end if;
  if live not in ('436d4cc2d5a278ba3f41e873c71b6eb6',   -- audit_schema_2026_10.sql
                  '215c174d5a9adecec4e5c984ed8e7037',   -- user_data_history_schema.sql, before it
                  'd2dad4527ec62ed37a541e8b054f5a52')    -- this file
  then
    raise exception 'public.vb_state_meaningful has been changed by hand (%). Nothing was replaced: compare it with audit_schema_2026_10.sql first.', live;
  end if;
end
$guard$;

create or replace function public.vb_state_meaningful(s jsonb)
returns boolean
language sql stable set search_path = ''
as $$
  select coalesce(s is not null and jsonb_typeof(s) = 'object' and (
       coalesce(nullif(s->>'coins', '')::numeric, 0) > 0
    or btrim(coalesce(s->'profile'->>'name', '')) <> ''
    or btrim(coalesce(s->'profile'->>'tagline', '')) <> ''
    or coalesce(s->>'brainScore', 'null')   not in ('null', 'false', '0', '')
    or coalesce(s->>'financeScore', 'null') not in ('null', 'false', '0', '')
    or coalesce(s->>'fitnessScore', 'null') not in ('null', 'false', '0', '')
    or coalesce(s->>'socialScore', 'null')  not in ('null', 'false', '0', '')
    or (jsonb_typeof(s->'achievements') = 'array' and (
          jsonb_array_length(s->'achievements') > 4
       or exists (select 1 from jsonb_array_elements(s->'achievements') a
                   where coalesce((a->>'completed')::boolean, false)
                      or coalesce(a->>'id', '') not in ('a1', 'a2', 'a3', 'a4'))))
    or (jsonb_typeof(s->'trackers') = 'array' and (
          jsonb_array_length(s->'trackers') > 3
       or exists (select 1 from jsonb_array_elements(s->'trackers') t
                   where coalesce(t->>'id', '') not in ('t1', 't2', 't3'))))
    or (jsonb_typeof(s->'planLedger'->'months') = 'object'
        and exists (select 1 from jsonb_object_keys(s->'planLedger'->'months')))
    or exists (
         select 1 from jsonb_each(s) e
          where e.key not in (
            'calYear','calMonth','ghCache','multiSelectedDays','multiSelectMode',
            'connectingFrom','selectedLogDate','shopFilter','_multiLogOpen','__slim',
            'profile','achievements','trackers','connections','notifications','privacy','lastfm',
            'ratings','prestige','prestigeBaseline','ratingInputs','ratingClimb','streaks','coachMemory','coachBriefHistory','coachBrief','whoopLastError',
            'planLedger','widgetPositions','widgetSizes','widgetZ','widgetLayoutW','hubSnap',
            'moduleTransparency','bgFx')
            and ((jsonb_typeof(e.value) = 'array'  and jsonb_array_length(e.value) > 0)
              or (jsonb_typeof(e.value) = 'object' and e.value <> '{}'::jsonb)))
  ), false);
$$;

-- ── Refuse it if it does not do what it is for ──────────────────────────────
do $check$
declare
  caches constant jsonb := '{"prestigeBaseline":{"brain":4},"ratingInputs":{"friends":2,"macroDays":5},"ratingClimb":{"v":1,"from":"2026-12-29","food":["2026-12-30"]},"ratings":{"ovr":31},"prestige":1}';
  seed   constant jsonb := '{"trackers":[{"id":"t1"},{"id":"t2"}],"achievements":[{"id":"a3"},{"id":"a4"}],"logs":{},"habits":[],"coins":0,"profile":{"name":""}}';
begin
  if public.vb_state_meaningful(seed || caches) then
    raise exception 'an emptied state that carries only caches still reads as full';
  end if;
  if public.vb_state_meaningful(seed) or public.vb_state_meaningful('{}'::jsonb) or public.vb_state_meaningful(null) then
    raise exception 'an empty state reads as full';
  end if;
  if not (public.vb_state_meaningful(seed || caches || '{"vitalsLog":{"2026-09-01":{"weight":80}}}')
      and public.vb_state_meaningful(caches || '{"habits":[{"id":"h1"}]}')
      and public.vb_state_meaningful(caches || '{"logs":{"2026-09-01":{"t1":true}}}')
      and public.vb_state_meaningful(caches || '{"coins":5}')
      and public.vb_state_meaningful(caches || '{"profile":{"name":"A"}}')
      and public.vb_state_meaningful(caches || '{"trackers":[{"id":"t9"}]}')
      and public.vb_state_meaningful(caches || '{"aStoreAddedNextYear":[1]}')) then
    raise exception 'a state with something in it reads as empty';
  end if;
end
$check$;

commit;
