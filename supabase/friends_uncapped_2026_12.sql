-- ════════════════════════════════════════════════════════════════════
-- Friends are free, however many (owner's decision, 30 December 2026)
--
-- Free accounts stopped at five accepted friends. The app no longer says
-- so or checks it, but the database still does: until this is run, a sixth
-- "Accept" is refused, and the app says the server is catching up.
--
-- BEFORE YOU RUN IT: docs/ONLINE_SAFETY_ACT_DRAFT.md counts the cap among
-- the controls on grooming (2a) and fraud (11), and lists removing it as a
-- reason to redo that part of the risk assessment first.
--
-- What it does: takes the two cap triggers off public.friendships.
-- What it leaves alone, on purpose:
--   · every row. Nobody's friends, requests or messages change.
--   · blocks (the insert policy), who may accept (the update policy),
--     suspended accounts (safety_2026_10b.sql), the 20 requests an hour
--     (friendships_throttle, audit_schema_2026_10.sql), reports, invite
--     links and their limits, and the age check at sign-up.
--   · the function check_friend_cap(), unused from here on:
--     security_audit_2026_12.sql names it, and putting the cap back is
--     then only the two create trigger lines in social_schema.sql § 5.
--
-- Safe to run more than once. Run it in the Supabase SQL editor.
-- If social_schema.sql is ever run again, run this again after it.
-- ════════════════════════════════════════════════════════════════════

begin;

drop trigger if exists friendship_cap_check_insert on public.friendships;
drop trigger if exists friendship_cap_check_update on public.friendships;

commit;

-- Check: no row here names check_friend_cap, and friendships_throttle is
-- still listed.
select t.tgname as trigger, p.proname as function
  from pg_trigger t
  join pg_proc p on p.oid = t.tgfoid
 where t.tgrelid = 'public.friendships'::regclass and not t.tgisinternal
 order by t.tgname;
