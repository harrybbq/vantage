-- ════════════════════════════════════════════════════════════════════════
-- Agent relay: a noticeboard of what the owner's coding agents are doing
-- ════════════════════════════════════════════════════════════════════════
-- Run once in the Supabase SQL editor. Safe to run again. Adds ONE table
-- and ONE function. It does not touch, read or reference any table that
-- holds what a user made.
--
-- One row per agent, overwritten in place: the latest status and nothing
-- before it. No code, no prompts, no commands. Written and read only by
-- the Netlify function netlify/functions/agent-relay.mjs with the service
-- key; signed-in users and the public have no access at all.
--
-- Until this is run the function answers 503 and nothing else changes.
-- To undo: drop function public.agent_relay_post(text,text,text,text,text,text,text,bigint);
--          drop table public.agent_relay;

create table if not exists public.agent_relay (
  session  text        not null check (char_length(session) between 8 and 80),
  agent    text        not null default '' check (char_length(agent) <= 80),
  project  text        not null check (char_length(project) between 1 and 40),
  place    text        not null check (place in ('cloud', 'local')),
  state    text        not null check (state in ('working', 'waiting', 'resting', 'ended')),
  act      text        not null default '' check (char_length(act) <= 20),
  detail   text        not null default '' check (char_length(detail) <= 80),
  seq      bigint      not null,
  since    timestamptz not null default now(),
  seen_at  timestamptz not null default now(),
  primary key (session, agent)
);
create index if not exists agent_relay_seen_idx on public.agent_relay (seen_at);

-- RLS on with no policy, and no grants: nobody but the service key.
alter table public.agent_relay enable row level security;
revoke all on table public.agent_relay from public, anon, authenticated;
grant select, insert, update, delete on table public.agent_relay to service_role;

-- One note. `p_seq` is the sender's clock in ms: notes are sent in the
-- background and can arrive out of order, so an older one never replaces a
-- newer one. `since` moves only when the state changes. Rows not heard
-- from for a week go, and 1,000 rows is the most the table ever holds.
create or replace function public.agent_relay_post(
  p_session text, p_agent text, p_project text, p_place text,
  p_state text, p_act text, p_detail text, p_seq bigint)
returns text
language plpgsql set search_path = ''
as $$
begin
  delete from public.agent_relay r where r.seen_at < now() - interval '7 days';
  if not exists (select 1 from public.agent_relay r where r.session = p_session and r.agent = p_agent)
     and (select count(*) from public.agent_relay) >= 1000 then
    return 'full';
  end if;
  insert into public.agent_relay as r (session, agent, project, place, state, act, detail, seq)
  values (p_session, p_agent, p_project, p_place, p_state, p_act, p_detail, p_seq)
  on conflict (session, agent) do update
     set project = excluded.project, place = excluded.place, state = excluded.state,
         act = excluded.act, detail = excluded.detail, seq = excluded.seq,
         since = case when r.state = excluded.state then r.since else now() end,
         seen_at = now()
   where r.seq <= excluded.seq;
  return case when found then 'ok' else 'older' end;
end $$;

revoke all on function public.agent_relay_post(text,text,text,text,text,text,text,bigint) from public, anon, authenticated;
grant execute on function public.agent_relay_post(text,text,text,text,text,text,text,bigint) to service_role;
