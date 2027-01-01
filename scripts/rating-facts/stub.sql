-- Test-only stand-ins for the parts of the live database rating_facts reads:
-- the API roles, auth.users / auth.uid(), and the tables with the columns it
-- touches (shapes from supabase/*.sql). Never run this against a real project.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema if not exists auth;
create table auth.users (id uuid primary key, created_at timestamptz not null default now());
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', ''), '')::uuid;
$$;
grant usage on schema auth, public to anon, authenticated, service_role;
-- As Supabase does: every new table and function is granted to the API roles unless a file takes it back.
alter default privileges in schema public grant all on tables    to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

create table public.user_data (id uuid primary key references auth.users(id), state jsonb not null default '{}'::jsonb);
create table public.profiles (
  id uuid primary key references auth.users(id), handle text, display_name text, avatar_url text, level int, tier text default 'free',
  is_searchable boolean default true, last_active_at timestamptz, leaderboard_optin boolean default false, leaderboard_color text,
  suspended_at timestamptz, prestige smallint not null default 0, prestige_baseline jsonb not null default '{}'::jsonb, prestiged_at timestamptz,
  ratings jsonb default '{}'::jsonb, ratings_ovr int default 1, ratings_computed_at timestamptz);
create table public.friendships (
  requester_id uuid not null, addressee_id uuid not null, status text not null default 'pending',
  created_at timestamptz not null default now(), accepted_at timestamptz, primary key (requester_id, addressee_id));
create table public.messages (
  id bigint generated always as identity primary key, sender_id uuid not null, recipient_id uuid not null,
  body text not null, created_at timestamptz not null default now(), read_at timestamptz);
create table public.groups (id uuid primary key, name text not null);
create table public.group_members (
  group_id uuid not null references public.groups(id), user_id uuid not null, role text default 'member',
  joined_at timestamptz not null default now(), primary key (group_id, user_id));
create table public.league_weeks (
  id bigserial primary key, group_id uuid not null references public.groups(id), week_start date not null,
  score int not null default 0, unique (group_id, week_start));
create table public.nutrition_macros (
  id uuid primary key default gen_random_uuid(), user_id uuid not null, name text not null,
  daily_goal numeric not null default 0, created_at timestamptz not null default now());
create table public.nutrition_daily_summary (
  user_id uuid not null, log_date date not null, calories numeric not null default 0,
  entry_count int not null default 0, primary key (user_id, log_date));

-- privacy_lockdown_2026_10b.sql, the part that matters here: columns by name.
revoke select, insert, update on public.profiles from anon, authenticated;
grant select (id, handle, display_name, avatar_url, level, ratings_ovr, suspended_at) on public.profiles to authenticated;
grant update (is_searchable, last_active_at, leaderboard_optin, leaderboard_color, level) on public.profiles to authenticated;
grant insert (id) on public.profiles to authenticated;
