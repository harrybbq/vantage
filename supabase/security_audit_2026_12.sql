-- ════════════════════════════════════════════════════════════════════════
-- Security audit, December 2026: four small database fixes
-- ════════════════════════════════════════════════════════════════════════
-- Run once in the Supabase SQL editor. Safe to run again. Touches four
-- FUNCTIONS only: no table, no row, no policy and no grant changes, so no
-- user data is read, moved or rewritten.
--
-- Until it is run the app works exactly as before; nothing in the client
-- depends on it.

-- ── 1. is_blocked_either: answer only for pairs that include the caller ──
-- Before: any signed-in user could call rpc/is_blocked_either(a, b) with
-- two other people's ids and learn whether one had blocked the other.
-- Every policy that uses it passes auth.uid() as one side, so they see no
-- change. A server call (service key, auth.uid() is null) is not narrowed.
create or replace function public.is_blocked_either(a uuid, b uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select ((select auth.uid()) is null or (select auth.uid()) in (a, b))
     and exists (
       select 1 from public.blocks
        where (blocker_id = a and blocked_id = b)
           or (blocker_id = b and blocked_id = a)
     );
$$;

-- ── 2. search_profiles_by_handle: a prefix search and nothing wider ──────
-- Before: the term went into ILIKE unescaped, so '%' or '_' turned a
-- prefix search into "any handle", and an empty term matched everyone.
-- The client already asks for two characters; now the server does too,
-- and the wildcards are matched as the characters they are. Same columns,
-- same ten-row limit, same block and suspension rules.
create or replace function public.search_profiles_by_handle(q text)
returns table(id uuid, handle text, display_name text, avatar_url text,
              level integer, ratings_ovr integer, prestige integer)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.handle::text, p.display_name, p.avatar_url, p.level,
         p.ratings_ovr::integer, coalesce(p.prestige, 0)::integer
    from public.profiles p
   where (select auth.uid()) is not null
     and char_length(btrim(coalesce(q, ''))) between 2 and 40
     and p.is_searchable = true
     and p.suspended_at is null
     and p.handle is not null
     and p.handle::text ilike
           replace(replace(replace(btrim(q), '\', '\\'), '%', '\%'), '_', '\_') || '%'
           escape '\'
     and p.id <> (select auth.uid())
     and not exists (
       select 1 from public.blocks b
        where (b.blocker_id = (select auth.uid()) and b.blocked_id = p.id)
           or (b.blocker_id = p.id and b.blocked_id = (select auth.uid()))
     )
   limit 10
$$;

revoke all on function public.search_profiles_by_handle(text) from public, anon;
grant execute on function public.search_profiles_by_handle(text) to authenticated;

-- ── 3. check_friend_cap: pin the search path ────────────────────────────
-- The one SECURITY DEFINER function left without one (Security Advisor,
-- "function search path mutable"). It names its tables without a schema,
-- so the path is pinned to public rather than emptied.
alter function public.check_friend_cap() set search_path = public, pg_temp;

-- ── 4. Group seat limit: count behind a lock ────────────────────────────
-- The trigger counted the members and then let the insert through, so
-- several people joining a 19-seat group in the same moment all counted
-- 19. Locking the group's own row first makes them queue: the second
-- count sees the first join. Members are only ever added by the server
-- (group_members has no client insert policy), which may lock the row.
create or replace function public.enforce_group_seat_limit()
returns trigger
language plpgsql set search_path = ''
as $$
declare seats int;
begin
  perform 1 from public.groups g where g.id = new.group_id for update;
  select count(*) into seats from public.group_members m where m.group_id = new.group_id;
  if seats >= 20 then
    raise exception 'group is full' using errcode = 'check_violation';
  end if;
  return new;
end $$;
