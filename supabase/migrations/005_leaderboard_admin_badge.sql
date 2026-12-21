-- SixUp — ADMIN badge on the leaderboards (run after 001, 002, 003 and 004).
--
-- Run once in the Supabase Dashboard (SQL Editor → New query → paste → Run); see docs/supabase-setup.md. The script is
-- idempotent: run it again whenever 001_phase_4c.sql or 004_launch_epoch.sql is run again (001 re-creates the
-- leaderboards without this column; 004 re-creates the private helper of 001, so after 005 run 004 only right after
-- 001, then this file).
--
-- What it adds: every leaderboard row (daily, weekly, monthly) gets is_admin boolean, true when the row's player is
-- listed in sixup_private.admins (003_admin_role.sql). The game draws an ADMIN pill next to that name.
-- * The flag is computed here, on the server, from the private table only: no client value, display name or profile
--   field can set it. The row still carries no user id; the admins table itself stays unreadable by every client role.
-- * Everything else is the 004 board, unchanged: the same windows (day / best 5 of 7 / best 20 of 30), the launch
--   filter (r.puzzle_date >= sixup_private.epoch_date()), the rank, the tie order (score, the earlier finisher, the
--   user id), p_limit 1–100 (default 50), the caller's own row below the top (is_me) and the same grants: the three
--   public RPCs for anon and authenticated, the private helper for nobody.
-- * A function's result columns cannot be changed by CREATE OR REPLACE, so the four functions are dropped and
--   created again, in one transaction (nothing is ever left half done). No table or row is touched.

begin;

create schema if not exists sixup_private;
revoke all on schema sixup_private from public;

-- The admins table of 003 (kept as it is when it exists): the boards read it, nobody else may.
create table if not exists sixup_private.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  note text
);
alter table sixup_private.admins enable row level security;
revoke all on table sixup_private.admins from public;
revoke all on table sixup_private.admins from anon;
revoke all on table sixup_private.admins from authenticated;

drop function if exists public.get_leaderboard_daily(date, int);
drop function if exists public.get_leaderboard_weekly(date, int);
drop function if exists public.get_leaderboard_monthly(date, int);
drop function if exists sixup_private.leaderboard(date, date, int, int);

-- The leaderboards of 004, unchanged except for the last column (is_admin).
create or replace function sixup_private.leaderboard(p_from date, p_to date, p_best_days int, p_limit int)
returns table (rank int, display_name text, score int, is_me boolean, is_admin boolean)
language sql stable security definer set search_path = '' as $$
  with per_day as (
    select r.user_id, r.puzzle_date, pg_catalog.max(r.final_score) as day_score,
           pg_catalog.min(r.created_at) as first_at
    from public.daily_runs r
    where r.puzzle_date between p_from and p_to
      and r.puzzle_date >= sixup_private.epoch_date()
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

create or replace function public.get_leaderboard_daily(p_date date, p_limit int default 50)
returns table (rank int, display_name text, score int, is_me boolean, is_admin boolean)
language sql stable security definer set search_path = '' as $$
  select * from sixup_private.leaderboard(coalesce(p_date, sixup_private.utc_today()),
                                          coalesce(p_date, sixup_private.utc_today()), 1, p_limit)
$$;

create or replace function public.get_leaderboard_weekly(p_end_date date, p_limit int default 50)
returns table (rank int, display_name text, score int, is_me boolean, is_admin boolean)
language sql stable security definer set search_path = '' as $$
  select * from sixup_private.leaderboard(coalesce(p_end_date, sixup_private.utc_today()) - 6,
                                          coalesce(p_end_date, sixup_private.utc_today()), 5, p_limit)
$$;

create or replace function public.get_leaderboard_monthly(p_end_date date, p_limit int default 50)
returns table (rank int, display_name text, score int, is_me boolean, is_admin boolean)
language sql stable security definer set search_path = '' as $$
  select * from sixup_private.leaderboard(coalesce(p_end_date, sixup_private.utc_today()) - 29,
                                          coalesce(p_end_date, sixup_private.utc_today()), 20, p_limit)
$$;

comment on function sixup_private.leaderboard(date, date, int, int) is
  'SixUp: the leaderboard rows (rank, display_name, score, is_me, is_admin) from the launch on; private.';

-- As in 001 / 004: only the three leaderboard functions are callable through the API (Supabase grants EXECUTE on new
-- functions to anon and authenticated by default, so the private helpers are revoked explicitly).
revoke all on all functions in schema sixup_private from public, anon, authenticated;
revoke all on function sixup_private.leaderboard(date, date, int, int) from public, anon, authenticated;
revoke all on function public.get_leaderboard_daily(date, int) from public;
revoke all on function public.get_leaderboard_weekly(date, int) from public;
revoke all on function public.get_leaderboard_monthly(date, int) from public;
grant execute on function public.get_leaderboard_daily(date, int) to anon, authenticated;
grant execute on function public.get_leaderboard_weekly(date, int) to anon, authenticated;
grant execute on function public.get_leaderboard_monthly(date, int) to anon, authenticated;

commit;
