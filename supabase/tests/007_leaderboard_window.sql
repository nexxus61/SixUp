-- SixUp — database test of 007_leaderboard_window.sql on a throwaway local Postgres (written on 16). NEVER on Supabase:
-- it creates its own auth schema and players, and it stops at once when an auth schema is already there.
--
--   createdb sixup_test
--   psql -d sixup_test -X -q -v ON_ERROR_STOP=1 -f supabase/tests/007_leaderboard_window.sql
--   dropdb sixup_test
--
-- It runs every migration and the multiplier data in the order of docs/supabase-setup.md, then plays the cases with
-- the client roles. It stops at the first wrong result; the last line is "007: all checks passed".
-- tests-js/leaderboard-window.test.mjs checks the same migration as text, without a database.

\set QUIET on
\pset format unaligned
\pset tuples_only on
set client_min_messages = warning;

do $$ begin
  if to_regnamespace('auth') is not null or to_regnamespace('sixup_private') is not null then
    raise exception 'only on an empty throwaway database';
  end if;
end $$;

-- ---------------------------------------------------------------- the parts of Supabase the migrations use
do $$ begin
  if to_regrole('anon') is null then create role anon nologin; end if;
  if to_regrole('authenticated') is null then create role authenticated nologin; end if;
end $$;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key, email text, is_anonymous boolean not null default false,
                         created_at timestamptz not null default now());
create function auth.jwt() returns jsonb language sql stable as
  $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
grant usage on schema public to anon, authenticated;

create schema t;
grant usage on schema t to anon, authenticated;
create function t.ok(p_label text, p_pass boolean) returns text language plpgsql as $$
begin
  if p_pass is distinct from true then raise exception 'FAILED: %', p_label; end if;
  return 'ok   ' || p_label;
end $$;
create function t.id(p_n int) returns uuid language sql immutable as
  $$ select ('00000000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid $$;
/* Become a player (p_guest: an anonymous session). Player numbers: 1–9 accounts, 11–19 guests. */
create function t.login(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', t.id(p_n), 'role', 'authenticated',
                                                             'is_anonymous', p_n > 10)::text, false) $$;
create function t.today() returns date language sql stable as $$ select (now() at time zone 'utc')::date $$;
/* The upload the game sends (sync.js toDailyRunRow; "ignore duplicates"): the server's refusal, or null. */
create function t.upload(p_day date, p_mode text, p_base int, p_finished_ms bigint, p_m numeric default null,
                         p_extra jsonb default '{}') returns text language plpgsql as $$
begin
  insert into public.daily_runs (user_id, puzzle_date, mode, scoring_version, base_score, errors, max_multiplier,
                                 effective_multiplier, final_score, tool_tax_pct, tools_count, record_json)
  values (auth.uid(), p_day, p_mode, 2, p_base, case when p_base >= 880 then 0 else 1 end,
          coalesce(p_m, case p_mode when 'easy' then 1.20 when 'medium' then 1.50 else 2.00 end), 1, 0, 0, 0,
          jsonb_build_object('dayNumber', p_day - t.epoch() + 1, 'difficulty', p_mode, 'finishedAtMs', p_finished_ms,
                             'elapsedMs', 21500) || p_extra)
  on conflict (user_id, puzzle_date, mode) do nothing;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;
create function t.epoch() returns date language sql stable as $$ select t.today() - 40 $$;
create table t.players (n int primary key, id uuid not null);
grant select on t.players to anon, authenticated;
insert into t.players select n, t.id(n) from generate_series(1, 19) n;
insert into auth.users (id, email, is_anonymous)
  select id, case when n < 10 then 'player' || n || '@example.test' end, n > 10 from t.players;

-- ---------------------------------------------------------------- 1. the migrations
\ir ../migrations/001_phase_4c.sql
\ir ../migrations/002_phase_4b5c_blind_lock.sql
\ir ../migrations/003_admin_role.sql
\ir ../migrations/004_launch_epoch.sql
\ir ../migrations/005_leaderboard_admin_badge.sql

\echo '1. idempotence, and nothing of 001 to 006 changed'
\ir ../migrations/006_security_hardening.sql
\ir ../data/daily_multipliers.sql
create table t.before as
  select 'fn ' || p.oid::regprocedure as what, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') as def
  from pg_proc p where p.pronamespace in ('public'::regnamespace, 'sixup_private'::regnamespace)
    and p.oid <> 'sixup_private.leaderboard(date, date, integer, integer)'::regprocedure
  union all select 'policy ' || policyname, coalesce(qual, '') || coalesce(with_check, '') || cmd || roles::text from pg_policies
  union all select 'grant ' || oid::regclass, relacl::text from pg_class
    where relnamespace in ('public'::regnamespace, 'sixup_private'::regnamespace) and relkind = 'r'
  union all select 'check ' || conname, pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace;
\ir ../migrations/007_leaderboard_window.sql
create table t.once as select pg_get_functiondef(p.oid) as def, p.proacl::text as acl, p.oid::regprocedure::text as name
  from pg_proc p where p.pronamespace in ('public'::regnamespace, 'sixup_private'::regnamespace)
  union all select pg_get_triggerdef(oid), null, tgname from pg_trigger where not tgisinternal;
\ir ../migrations/007_leaderboard_window.sql
select t.ok('007 runs twice, with the same result', not exists (
  (select pg_get_functiondef(p.oid), p.proacl::text, p.oid::regprocedure::text from pg_proc p
     where p.pronamespace in ('public'::regnamespace, 'sixup_private'::regnamespace)
   union all select pg_get_triggerdef(oid), null, tgname from pg_trigger where not tgisinternal)
  except select def, acl, name from t.once));
select t.ok('every function, policy, grant and constraint of 001 to 006 is as before (check_run() too)',
  count(*) > 30 and count(*) = count(*) filter (where def = case split_part(what, ' ', 1)
    when 'fn' then (select md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') from pg_proc p where 'fn ' || p.oid::regprocedure = what)
    when 'policy' then (select coalesce(qual, '') || coalesce(with_check, '') || cmd || roles::text from pg_policies where 'policy ' || policyname = what)
    when 'grant' then (select relacl::text from pg_class where 'grant ' || oid::regclass = what and relkind = 'r')
    when 'check' then (select pg_get_constraintdef(oid) from pg_constraint where 'check ' || conname = what
                        and connamespace = 'public'::regnamespace) end)) from t.before;
select t.ok('the time is restored after check_run() set it', array_agg(tgname::text order by tgname) =
  array['daily_runs_check', 'daily_runs_restore_time']) from pg_trigger
  where tgrelid = 'public.daily_runs'::regclass and not tgisinternal and (tgtype & 2) = 2 and (tgtype & 4) = 4;

-- The calendar of this database starts 40 days ago, so that late uploads of played days exist. The clock is real.
create or replace function sixup_private.epoch_date() returns date language sql stable set search_path = ''
  as $$ select t.epoch() $$;
truncate sixup_private.daily_multipliers;                    -- the days are other ones here: x1.20 / x1.50 / x2.00
/* When a stored row reached the server (the trigger always writes now(): only the owner can move it). */
create function t.stored(p_n int, p_day date, p_at timestamptz) returns void language sql as
  $$ update public.daily_runs set created_at = p_at where user_id = t.id(p_n) and puzzle_date = p_day $$;

/* The caller's row on the three boards of a day, "daily 1:1053 weekly - monthly -" (rank:score). Volatile: it has to see
   an upload made earlier in the same statement. */
create function t.mine(p_end date) returns text language sql volatile as $$
  select 'daily ' || coalesce((select rank || ':' || score from public.get_leaderboard_daily(p_end, 100) where is_me), '-')
      || ' weekly ' || coalesce((select rank || ':' || score from public.get_leaderboard_weekly(p_end, 100) where is_me), '-')
      || ' monthly ' || coalesce((select rank || ':' || score from public.get_leaderboard_monthly(p_end, 100) where is_me), '-') $$;

-- ---------------------------------------------------------------- 2. the window
\echo '2. the 48-hour window'
set role authenticated;
select t.login(1); select t.ok('a run of today is stored', t.upload(t.today(), 'easy', 900, 1000) is null);
select t.ok('... and is on the three boards at once', t.mine(t.today()) = 'daily 1:1053 weekly 1:1053 monthly 1:1053');
select t.ok('a run of the day before yesterday, sent now (offline queue), is stored', t.upload(t.today() - 2, 'easy', 900, 1001) is null);
select t.ok('... and still counts on the boards', t.mine(t.today()) = 'daily 1:1053 weekly 1:2106 monthly 1:2106');
select t.ok('a run of 3 days ago, sent now, is stored too', t.upload(t.today() - 3, 'easy', 900, 1002) is null
  and t.upload(t.today() - 20, 'hard', 1000, 1003) is null);
select t.ok('... but only as a personal result', t.mine(t.today()) = 'daily 1:1053 weekly 1:2106 monthly 1:2106'
  and t.mine(t.today() - 3) = 'daily - weekly - monthly -' and t.mine(t.today() - 20) = 'daily - weekly - monthly -');
select t.ok('... that the player reads back whole (Archive, Stats, hydration)', count(*) = 4
  and bool_and(final_score > 0 and record_json ? 'dayNumber')) from public.daily_runs where user_id = auth.uid();
reset role;
select t.stored(1, t.today() - 20, ((t.today() - 19)::timestamp at time zone 'utc') + interval '48 hours' - interval '1 microsecond');
set role authenticated;
select t.ok('the last moment of the 48 hours counts', t.mine(t.today() - 20) = 'daily 1:2000 weekly 1:2000 monthly 1:2000');
reset role;
select t.stored(1, t.today() - 20, ((t.today() - 19)::timestamp at time zone 'utc') + interval '48 hours');
set role authenticated;
select t.ok('the next one does not', t.mine(t.today() - 20) = 'daily - weekly - monthly -');
set timezone = 'Pacific/Kiritimati';
select t.ok('the window is UTC whatever the session time zone', t.mine(t.today() - 20) = 'daily - weekly - monthly -'
  and t.mine(t.today()) = 'daily 1:1053 weekly 1:2106 monthly 1:2106');
set timezone = 'UTC';
select t.login(2);
select t.ok('a late level never lifts a day that counts',
  t.upload(t.today() - 1, 'easy', 900, 1) is null and t.upload(t.today() - 1, 'hard', 1000, 2) is null);
reset role;
update public.daily_runs set created_at = now() + interval '3 days' where user_id = t.id(2) and mode = 'hard';
set role authenticated;
select t.ok('... the day score is the best level in time', t.mine(t.today() - 1) like 'daily 1:1053 %');

-- ---------------------------------------------------------------- 3. guest → account
\echo '3. a guest moves to an account days later'
reset role; truncate public.daily_runs; set role authenticated;
select t.login(11);
select t.ok('guest: 3 days played', bool_and(t.upload(t.today() - d, 'hard', 900 + d, 5000 + d) is null)) from generate_series(4, 6) d;
select t.ok('guest: 1 more day, sent too late', t.upload(t.today() - 7, 'hard', 1000, 5007) is null);
reset role;
select t.stored(11, t.today() - d, ((t.today() - d)::timestamp at time zone 'utc') + interval '20 hours') from generate_series(4, 6) d;
create table t.first_at as select puzzle_date, created_at from public.daily_runs;
create table t.board as select ''::text as mine;
grant select, update on t.board to authenticated;
set role authenticated;
update t.board set mine = t.mine(t.today() - 1);
select t.ok('guest: weekly and monthly count the 3 days', mine = 'daily - weekly 1:4995 monthly 1:4995') from t.board;
with gone as (delete from public.daily_runs where user_id = auth.uid() returning 1)
select t.ok('the guest session deletes its rows (releaseGuest)', count(*) = 4) from gone;
select t.ok('... and is off the boards', t.mine(t.today() - 1) = 'daily - weekly - monthly -');
select t.login(1);
select t.ok('the account uploads the same results now, with a field of a newer game version',
  bool_and(t.upload(t.today() - d, 'hard', case d when 7 then 1000 else 900 + d end, 5000 + d, 2.00, '{"newField": 1}') is null))
  from generate_series(4, 7) d;
select t.ok('the weekly and monthly scores are the same as before', t.mine(t.today() - 1) = mine) from t.board;
reset role;
select t.ok('every run has its first upload time, the late one its late time', count(*) = 4 and bool_and(r.created_at = f.created_at))
  from public.daily_runs r join t.first_at f using (puzzle_date) where r.user_id = t.id(1);
select t.ok('nothing is left in the private table', not exists (select 1 from sixup_private.released_runs));

set role authenticated;
select t.login(2);
select t.ok('the same record sent by another account later: personal only', t.upload(t.today() - 4, 'hard', 904, 5004) is null
  and t.mine(t.today() - 4) like 'daily - %');

\echo '4. a guest cannot improve an old day, or use one result twice'
reset role; truncate public.daily_runs; set role authenticated;
select t.login(12); select t.ok('guest: a weak day in time', t.upload(t.today() - 5, 'medium', 800, 6000) is null);
reset role; select t.stored(12, t.today() - 5, ((t.today() - 5)::timestamp at time zone 'utc') + interval '9 hours'); set role authenticated;
delete from public.daily_runs where user_id = auth.uid();
select t.login(3);
select t.ok('a better score with the same errors gets the current time', t.upload(t.today() - 5, 'medium', 860, 6000) is null
  and t.mine(t.today() - 5) = 'daily - weekly - monthly -');
select t.login(4);
select t.ok('another finish time does not match either', t.upload(t.today() - 5, 'medium', 800, 6001) is null
  and t.mine(t.today() - 5) = 'daily - weekly - monthly -');
select t.login(13);
select t.ok('a second guest (a cancelled Google sign-in) takes the result over', t.upload(t.today() - 5, 'medium', 800, 6000) is null
  and t.mine(t.today() - 5) like 'daily 1:%');
delete from public.daily_runs where user_id = auth.uid();
select t.login(5);
select t.ok('... and hands it over to the account', t.upload(t.today() - 5, 'medium', 800, 6000) is null
  and t.mine(t.today() - 5) like 'daily 1:%');
select t.login(6);
select t.ok('it was used up: the next account gets the current time', t.upload(t.today() - 5, 'medium', 800, 6000) is null
  and t.mine(t.today() - 5) like 'daily - %');

\echo '5. what the private table never keeps'
reset role; truncate public.daily_runs; set role authenticated;
select t.login(1); select t.ok('account: a run', t.upload(t.today(), 'easy', 900, 1) is null);
delete from public.daily_runs;
select t.ok('an account still cannot delete its run (006)', count(*) = 1) from public.daily_runs;
select t.login(14); select t.ok('guest: two runs', t.upload(t.today(), 'easy', 900, 2) is null
  and t.upload(t.today() - 1, 'easy', 900, null) is null);
delete from public.daily_runs where puzzle_date = t.today() - 1;
reset role; select set_config('request.jwt.claims', '', false) \g /dev/null
select t.ok('a run without a finish time leaves nothing', not exists (select 1 from sixup_private.released_runs));
delete from public.daily_runs where user_id = t.id(14);
select t.ok('a delete in the SQL Editor leaves nothing', not exists (select 1 from sixup_private.released_runs));
set role authenticated; select t.login(15);
select t.ok('guest: play, delete, play, delete', t.upload(t.today(), 'easy', 900, 3) is null);
delete from public.daily_runs where user_id = auth.uid();
select t.ok('... with another result', t.upload(t.today(), 'easy', 950, 4) is null);
delete from public.daily_runs where user_id = auth.uid();
reset role;
select t.ok('one entry per guest, day and level: the last one', count(*) = 1
  and max(fingerprint) = sixup_private.run_fingerprint(950, 0, 0, 0, '{"finishedAtMs": 4, "elapsedMs": 21500}')) from sixup_private.released_runs;
delete from auth.users where id = t.id(15);
select t.ok('deleting the guest deletes its entries', not exists (select 1 from sixup_private.released_runs));
insert into sixup_private.released_runs (guest_id, puzzle_date, mode, fingerprint, created_at, released_at)
  values (t.id(16), t.today() - 35, 'easy', sixup_private.run_fingerprint(900, 0, 0, 0, '{"finishedAtMs": 9, "elapsedMs": 21500}'),
          now() - interval '35 days', now() - interval '30 days 1 second'),
         (t.id(17), t.today() - 8, 'easy', 'waiting', now() - interval '8 days', now() - interval '8 days');
set role authenticated; select t.login(7);
select t.ok('an entry older than 30 days is ignored', t.upload(t.today() - 35, 'easy', 900, 9) is null
  and t.mine(t.today() - 35) = 'daily - weekly - monthly -');
reset role;
select t.ok('... and removed by the next upload; the others stay', array_agg(fingerprint) = array['waiting']) from sixup_private.released_runs;
delete from sixup_private.released_runs;

set role authenticated; select t.login(8);
select t.ok('account: its own result of a day', t.upload(t.today() - 1, 'easy', 880, 70) is null);
select t.login(18); select t.ok('guest: another result of that day', t.upload(t.today() - 1, 'easy', 990, 71) is null);
delete from public.daily_runs where user_id = auth.uid();
select t.login(8);
select t.ok('... and the account sends it too', t.upload(t.today() - 1, 'easy', 990, 71) is null);
select t.ok('the account keeps its first result', array_agg(base_score) = array[880]) from public.daily_runs where puzzle_date = t.today() - 1;

-- ---------------------------------------------------------------- 6. closed to the client; 006 still holds
\echo '6. private, and the rules of 006'
reset role;
create function t.refused(p_sql text) returns boolean language plpgsql as $$
begin execute p_sql; return false; exception when insufficient_privilege then return true; end $$;
set role authenticated; select t.login(9);
select t.ok(r || ' cannot touch released_runs or call a helper', bool_and(refused)) from (
  select 'authenticated' as r, t.refused(q) as refused from unnest(array[
    'select 1 from sixup_private.released_runs', 'delete from sixup_private.released_runs',
    'insert into sixup_private.released_runs (guest_id, puzzle_date, mode, fingerprint, created_at) values (auth.uid(), current_date, ''easy'', ''x'', now())',
    'select sixup_private.run_fingerprint(1, 1, 1, 1, ''{}'')',
    'select * from sixup_private.leaderboard(current_date, current_date, 1, 1)',
    'update public.daily_runs set created_at = now()']) q) x group by r;
set role anon;
select t.ok('anon cannot either', t.refused('select 1 from sixup_private.released_runs') and t.refused('select 1 from public.daily_runs'));
select t.ok('anon still reads the boards', count(*) >= 1) from public.get_leaderboard_daily(t.today() - 1, 5);
reset role;
select t.ok('released_runs has RLS on and no policy', relrowsecurity and not exists (select 1 from pg_policies where tablename = 'released_runs'))
  from pg_class where oid = 'sixup_private.released_runs'::regclass;
set role authenticated;
select t.ok('a day that has not started: the exact refusal v2.8.1 waits for',
  t.upload(t.today() + 1, 'easy', 900, 1) = '23514 puzzle_date ' || (t.today() + 1) || ' is outside the played days');
select t.ok('a day before the launch: the same refusal',
  t.upload(t.epoch() - 1, 'easy', 900, 1) = '23514 puzzle_date ' || (t.epoch() - 1) || ' is outside the played days');
reset role;
insert into sixup_private.daily_multipliers values (t.today() - 9, 'hard', 1.85) on conflict (puzzle_date, mode) do update set max_multiplier = 1.85;
set role authenticated;
select t.ok('a forged multiplier is accepted', t.upload(t.today() - 9, 'hard', 1000, 1, 2.50) is null);
select t.ok('... and still corrected', final_score = 1850) from public.daily_runs where puzzle_date = t.today() - 9;
reset role;

-- ---------------------------------------------------------------- 7. an older migration again, and the way back
\echo '7. re-runs and rollback'
truncate public.daily_runs;
set role authenticated; select t.login(1); select t.ok('a late run', t.upload(t.today() - 10, 'easy', 900, 1) is null); reset role;
\ir ../migrations/005_leaderboard_admin_badge.sql
set role authenticated; select t.ok('005 again: the boards without the window (the quick way back)', t.mine(t.today() - 10) like 'daily 1:1053 %'); reset role;
\ir ../migrations/007_leaderboard_window.sql
set role authenticated; select t.ok('007 again: the window is back', t.mine(t.today() - 10) = 'daily - weekly - monthly -'); reset role;
drop trigger daily_runs_released on public.daily_runs;
drop trigger daily_runs_restore_time on public.daily_runs;
set role authenticated; select t.login(19);
select t.ok('without the two triggers uploads and guest deletes work as before 007', t.upload(t.today(), 'easy', 900, 1) is null);
delete from public.daily_runs where user_id = auth.uid(); reset role;
select t.ok('... and keep nothing', not exists (select 1 from sixup_private.released_runs));
\ir ../migrations/001_phase_4c.sql
\ir ../migrations/002_phase_4b5c_blind_lock.sql
\ir ../migrations/004_launch_epoch.sql
\ir ../migrations/005_leaderboard_admin_badge.sql
\ir ../migrations/006_security_hardening.sql
\ir ../migrations/007_leaderboard_window.sql
select t.ok('001, 002, 004, 005, 006, 007 again: every function and trigger as after the first run', not exists (
  select def, acl, name from t.once except
  (select pg_get_functiondef(p.oid), p.proacl::text, p.oid::regprocedure::text from pg_proc p
     where p.pronamespace in ('public'::regnamespace, 'sixup_private'::regnamespace)
   union all select pg_get_triggerdef(oid), null, tgname from pg_trigger where not tgisinternal)));

\echo '007: all checks passed'
