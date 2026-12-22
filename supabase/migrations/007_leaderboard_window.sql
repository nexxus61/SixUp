-- SixUp — leaderboard window: a run ranks only when it reached the server within 48 hours after its puzzle day
-- (run after 001, 002, 003, 004, 005 and 006).
--
-- Run once in the Supabase Dashboard (SQL Editor → New query → paste → Run), after the pre-check query of
-- docs/supabase-setup.md (step 1). The script is idempotent; run it again whenever 001_phase_4c.sql,
-- 004_launch_epoch.sql or 005_leaderboard_admin_badge.sql is run again (they re-create the leaderboard without the
-- window). 002 and 006 do not touch anything of this file.
--
-- What it changes, with no change for the game's client (v2.8.1):
-- 1. The window. The puzzle day D ends at 00:00 UTC of D + 1; a run counts on the Daily, Weekly and Monthly boards when
--    its created_at (the server's clock, never the client's) is before 00:00 UTC of D + 3. Nothing is rejected: a later
--    run is stored as before and stays the player's personal result (Archive, Stats, streaks, hydration of v2.8.0).
-- 2. The time of a guest's runs. When a guest moves to an existing Google account or to an email account
--    (src/cloud/sync.js releaseGuest), the guest session deletes its rows and the account uploads the same results
--    again as new rows, maybe days later. With the window alone that player would lose the weekly and monthly score.
--    sixup_private.released_runs therefore keeps, for each run a guest session deletes, the time it was first stored
--    and a hash of the result. The upload of the same result gets that time back and uses the entry up. (A guest who
--    links a new Google account keeps the same id and rows: nothing moves.)
--
-- Why this opens no way around the window:
-- * The time is only ever the server's own, of a run that really was stored then. An entry is written only for a row a
--    guest session deletes itself, and is used once.
-- * The result must be the same: day, level, base score, errors, tool tax, number of tools, finish time (ms) and playing
--    time (ms). Another score for that day gets the current time, like every new run.
-- * The table is private (RLS without a policy, no client role). It holds no score, only the hash, and goes with the
--    guest's auth.users row. An entry nobody uses is ignored after 30 days (the longest board) and removed by the next
--    upload of any player.
--
-- check_run() is not touched: the date rule with its exact message (the client recognises an early upload by it), the
-- day's real multiplier and the rescoring stay as 006 left them. Neither are the policies, the grants and every stored
-- row. Everything runs in one transaction.

begin;

do $$
begin
  if to_regclass('sixup_private.daily_multipliers') is null
     or to_regprocedure('sixup_private.epoch_date()') is null
     or not exists (select 1 from pg_catalog.pg_policies p
                    where p.schemaname = 'public' and p.tablename = 'daily_runs' and p.policyname = 'daily_runs_delete_guest')
     or not exists (select 1 from pg_catalog.pg_proc p
                    where p.oid = to_regprocedure('sixup_private.leaderboard(date, date, integer, integer)')
                      and 'is_admin' = any (p.proargnames)) then
    raise exception 'SixUp 007: run the migrations 001 to 006 first (docs/supabase-setup.md, step 1)';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- 1. The first upload time of the runs a guest hands over
-- ---------------------------------------------------------------------------------------------------------------
-- One entry per guest, day and level, like daily_runs: deleting and sending again cannot fill the table.
create table if not exists sixup_private.released_runs (
  guest_id uuid not null references auth.users (id) on delete cascade,
  puzzle_date date not null,
  mode text not null check (mode in ('easy', 'medium', 'hard')),
  fingerprint text not null,
  created_at timestamptz not null,
  released_at timestamptz not null default now(),
  primary key (guest_id, puzzle_date, mode)
);
comment on table sixup_private.released_runs is
  'SixUp: when the runs a guest hands over to an account were first stored; used up by that upload, private.';
create index if not exists released_runs_result_idx on sixup_private.released_runs (puzzle_date, mode, fingerprint);
create index if not exists released_runs_released_idx on sixup_private.released_runs (released_at);
alter table sixup_private.released_runs enable row level security;
revoke all on table sixup_private.released_runs from public;
revoke all on table sixup_private.released_runs from anon;
revoke all on table sixup_private.released_runs from authenticated;

-- The same finished hand, whoever uploads it. Only what the hand itself fixed: neither the multiplier (006 may correct
-- it) nor the rest of record_json (a newer game version may add fields). null without a finish time: never matched.
create or replace function sixup_private.run_fingerprint(p_base int, p_errors int, p_tool_tax_pct int, p_tools_count int,
                                                         p_record jsonb)
returns text language sql stable set search_path = '' as $$
  select case when pg_catalog.jsonb_typeof(p_record -> 'finishedAtMs') = 'number' then
    pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.concat_ws('|', p_base, p_errors, p_tool_tax_pct,
      p_tools_count, p_record ->> 'finishedAtMs', p_record ->> 'elapsedMs'), 'UTF8')), 'hex')
  end
$$;

-- After a guest session deleted its own runs: remember when they were first stored. Any other delete (the SQL Editor, a
-- deleted account) leaves nothing behind.
create or replace function sixup_private.keep_released_runs()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    return null;
  end if;
  insert into sixup_private.released_runs as r (guest_id, puzzle_date, mode, fingerprint, created_at)
  select g.user_id, g.puzzle_date, g.mode, f.fingerprint, g.created_at
  from gone g
  cross join lateral (select sixup_private.run_fingerprint(g.base_score, g.errors, g.tool_tax_pct, g.tools_count,
                                                           g.record_json) as fingerprint) f
  where g.user_id = auth.uid() and f.fingerprint is not null
  on conflict (guest_id, puzzle_date, mode) do update
    set fingerprint = excluded.fingerprint, created_at = excluded.created_at, released_at = excluded.released_at;
  return null;
end;
$$;

-- Before a run is stored: the same result of a released guest run gets its first upload time back, once. No match, no
-- change: check_run() has just set created_at to now().
create or replace function sixup_private.restore_run_time()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_first timestamptz;
begin
  delete from sixup_private.released_runs r
  where r.released_at < pg_catalog.now() - interval '30 days';

  delete from sixup_private.released_runs r
  where (r.guest_id, r.puzzle_date, r.mode) = (
    select x.guest_id, x.puzzle_date, x.mode
    from sixup_private.released_runs x
    where x.puzzle_date = new.puzzle_date and x.mode = new.mode
      and x.fingerprint = sixup_private.run_fingerprint(new.base_score, new.errors, new.tool_tax_pct, new.tools_count,
                                                        new.record_json)
    order by x.created_at, x.guest_id
    limit 1)
  returning r.created_at into v_first;
  if v_first is not null then
    new.created_at := v_first;
  end if;
  return new;
end;
$$;

drop trigger if exists daily_runs_released on public.daily_runs;
create trigger daily_runs_released after delete on public.daily_runs
  referencing old table as gone
  for each statement execute function sixup_private.keep_released_runs();

-- The name matters: triggers of the same kind fire in alphabetical order, and this one has to run after
-- daily_runs_check, which writes created_at := now().
drop trigger if exists daily_runs_restore_time on public.daily_runs;
create trigger daily_runs_restore_time before insert on public.daily_runs
  for each row execute function sixup_private.restore_run_time();

-- ---------------------------------------------------------------------------------------------------------------
-- 2. The leaderboards of 005, unchanged except for the 48-hour line. get_leaderboard_daily / _weekly / _monthly call
--    this function and stay as they are.
-- ---------------------------------------------------------------------------------------------------------------
create or replace function sixup_private.leaderboard(p_from date, p_to date, p_best_days int, p_limit int)
returns table (rank int, display_name text, score int, is_me boolean, is_admin boolean)
language sql stable security definer set search_path = '' as $$
  with per_day as (
    select r.user_id, r.puzzle_date, pg_catalog.max(r.final_score) as day_score,
           pg_catalog.min(r.created_at) as first_at
    from public.daily_runs r
    where r.puzzle_date between p_from and p_to
      and r.puzzle_date >= sixup_private.epoch_date()
      and r.created_at < ((r.puzzle_date + 1)::timestamp at time zone 'utc') + interval '48 hours'
    group by r.user_id, r.puzzle_date
  ), picked as (
    select d.user_id, d.day_score, d.first_at,
           pg_catalog.row_number() over (partition by d.user_id order by d.day_score desc, d.puzzle_date) as n
    from per_day d
  ), totals as (
    select p.user_id, pg_catalog.sum(p.day_score)::int as score, pg_catalog.max(p.first_at) as reached_at
    from picked p
    where p.n <= p_best_days
    group by p.user_id
  ), ranked as (
    select t.user_id, t.score,
           (pg_catalog.rank() over (order by t.score desc))::int as rk,
           pg_catalog.row_number() over (order by t.score desc, t.reached_at, t.user_id) as pos
    from totals t
  )
  select x.rk, sixup_private.player_name(pr.display_name, x.user_id), x.score,
         coalesce(x.user_id = auth.uid(), false),
         exists (select 1 from sixup_private.admins a where a.user_id = x.user_id)
  from ranked x
  left join public.profiles pr on pr.id = x.user_id
  where x.pos <= greatest(1, least(coalesce(p_limit, 50), 100))
     or x.user_id = auth.uid()
  order by x.pos
$$;

comment on function sixup_private.leaderboard(date, date, int, int) is
  'SixUp: the leaderboard rows (rank, display_name, score, is_me, is_admin) from the launch on, runs stored within 48 hours after their puzzle day; private.';

-- As in 001: the private helpers stay out of the API's reach.
revoke all on all functions in schema sixup_private from public, anon, authenticated;

commit;
