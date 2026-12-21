-- SixUp — Phase 4C-1: profiles, daily runs, v2 telemetry, row level security and the leaderboard RPCs.
--
-- Run once in the Supabase Dashboard (SQL Editor → New query → paste → Run); see docs/supabase-setup.md.
-- The script is idempotent: running it again keeps the data and re-creates the functions, triggers and policies.
--
-- Trust model (docs/game-rules.md §11: "a stored final score is never trusted"):
--   * a player reads and writes only their own rows (RLS on every table, auth.uid());
--   * a run's final score and shown multiplier are recomputed here from its base score, errors, the level's
--     maximum multiplier and its tool tax with the exact v2 integer-percent rules of src/engine/scoring.js
--     (applyScoringV2: BONUS_THRESHOLD 400, SHIELDS_MAX 2 / 2 / 1, TOOL_TAX_PCT 10 / 7 / 4 %, at most 2 taxed
--     tools); the client's values are overwritten, impossible combinations are rejected (HTTP 400);
--   * a run is written once per (player, day, level): the first result is kept, as in the local history;
--   * the leaderboards are read only through SECURITY DEFINER functions that return display_name, score, rank and
--     is_me — never a user id, a record or a telemetry field.
-- The game rules themselves (docs/game-rules.md) are not changed by this file.

-- ---------------------------------------------------------------------------------------------------------------
-- Private helpers (not exposed by the API: the schema is not in Supabase's exposed schemas and nobody but the owner
-- may use it)
-- ---------------------------------------------------------------------------------------------------------------
create schema if not exists sixup_private;
revoke all on schema sixup_private from public;

-- Day #1 of the puzzle calendar (src/engine/calendar.js EPOCH_UTC): the public launch, 2026-12-21
-- (004_launch_epoch.sql moved it from 2026-12-15; run 004 again after this file).
create or replace function sixup_private.epoch_date()
returns date language sql immutable set search_path = '' as $$ select date '2026-12-21' $$;

-- Today's puzzle date: the puzzle rotates at UTC midnight for everyone.
create or replace function sixup_private.utc_today()
returns date language sql stable set search_path = '' as $$ select (pg_catalog.now() at time zone 'utc')::date $$;

-- SHIELDS_MAX: Easy 2, Medium 2, Hard 1.
create or replace function sixup_private.shields_max(p_mode text)
returns int language sql immutable set search_path = '' as $$
  select case p_mode when 'easy' then 2 when 'medium' then 2 when 'hard' then 1 end
$$;

-- TOOL_TAX_PCT (Phase 4B-5b): Easy 10 %, Medium 7 %, Hard 4 % per taxed tool.
create or replace function sixup_private.tool_tax_rate(p_mode text)
returns int language sql immutable set search_path = '' as $$
  select case p_mode when 'easy' then 10 when 'medium' then 7 when 'hard' then 4 end
$$;

-- The maximum multiplier of a level: the 0.05 grid inside the level's range (current scale, 4B-3c) or its
-- LEGACY_MULTIPLIER_RANGES entry (difficulty.js isValidMultiplier).
create or replace function sixup_private.valid_multiplier(p_mode text, p_m numeric)
returns boolean language sql immutable set search_path = '' as $$
  select p_m is not null
     and p_m * 20 = pg_catalog.floor(p_m * 20)
     and case p_mode
           when 'easy'   then p_m between 1.00 and 1.40
           when 'medium' then p_m between 1.15 and 1.95
           when 'hard'   then p_m between 1.35 and 2.50
           else false
         end
$$;

-- The v2 base-score band of a hand (docs/game-rules.md §5): perfect 880–1000, one broken shield 790–879,
-- two 700–789, a hand that ran out of shields (errors = SHIELDS_MAX + 1) at most 688.
create or replace function sixup_private.base_in_band(p_mode text, p_errors int, p_base int)
returns boolean language sql immutable set search_path = '' as $$
  select case
           when p_errors = 0 then p_base between 880 and 1000
           when p_errors > sixup_private.shields_max(p_mode) then p_base between 0 and 688
           when p_errors = 1 then p_base between 790 and 879
           when p_errors = 2 then p_base between 700 and 789
           else false
         end
$$;

-- applyScoringV2 (src/engine/scoring.js), whole percent:
--   effPct   = 100 when min(errors, SHIELDS_MAX) >= 2 or base <= 400,
--              else 100 + floor(((mPct − 100)·(base − 400) + 300) / 600)
--   shownPct = floor((effPct · (100 − C) + 50) / 100)
--   final    = floor((base · shownPct + 50) / 100)
create or replace function sixup_private.score_v2(p_mode text, p_base int, p_errors int, p_max_multiplier numeric,
                                                  p_tool_tax_pct int, out shown_pct int, out final_score int)
language plpgsql immutable set search_path = '' as $$
declare
  v_mpct int := pg_catalog.round(p_max_multiplier * 100)::int;
  v_eff int := 100;
begin
  if least(p_errors, sixup_private.shields_max(p_mode)) < 2 and p_base > 400 then
    v_eff := 100 + pg_catalog.floor(((v_mpct - 100) * (p_base - 400) + 300)::numeric / 600)::int;
  end if;
  shown_pct := pg_catalog.floor((v_eff * (100 - p_tool_tax_pct) + 50)::numeric / 100)::int;
  final_score := pg_catalog.floor((p_base * shown_pct + 50)::numeric / 100)::int;
end;
$$;

-- The name shown on a leaderboard: the player's nickname, else "Player" and 4 hex digits of a hash of the id.
create or replace function sixup_private.player_name(p_name text, p_user uuid)
returns text language sql immutable set search_path = '' as $$
  select coalesce(nullif(pg_catalog.btrim(p_name), ''),
                  'Player ' || pg_catalog.upper(pg_catalog.substr(pg_catalog.md5(p_user::text), 1, 4)))
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (display_name is null or (
    pg_catalog.char_length(display_name) between 2 and 20
    and display_name = pg_catalog.btrim(display_name)
    and display_name !~ '[[:cntrl:]]')),
  locale text not null default 'en' check (locale in ('en', 'tr')),
  theme text not null default 'dark' check (theme in ('system', 'dark', 'light')),
  updated_at timestamptz not null default now()
);

create table if not exists public.daily_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  puzzle_date date not null,
  mode text not null check (mode in ('easy', 'medium', 'hard')),
  scoring_version int not null check (scoring_version = 2),
  base_score int not null check (base_score between 0 and 1000),
  errors int not null check (errors between 0 and 3),
  max_multiplier numeric(6,2) not null,
  effective_multiplier numeric(6,2) not null,
  final_score int not null check (final_score between 0 and 2500),
  tool_tax_pct int not null default 0 check (tool_tax_pct between 0 and 20),
  tools_count int not null default 0 check (tools_count between 0 and 2),
  record_json jsonb not null default '{}'::jsonb
    check (jsonb_typeof(record_json) = 'object' and pg_column_size(record_json) <= 16384),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, puzzle_date, mode)
);
create index if not exists daily_runs_date_score_idx on public.daily_runs (puzzle_date, final_score desc);

create table if not exists public.telemetry_v2 (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  puzzle_date date not null,
  mode text not null check (mode in ('easy', 'medium', 'hard')),
  won boolean not null,
  errors int not null check (errors between 0 and 3),
  shields_broken int not null check (shields_broken between 0 and 2),
  k_before_first_error int check (k_before_first_error between 0 and 5),
  snapshot_at_error2 jsonb check (snapshot_at_error2 is null or jsonb_typeof(snapshot_at_error2) = 'object'),
  m_v1 numeric(6,2),
  shadow_score_v1 int check (shadow_score_v1 between 0 and 2500),
  tax_free_final_v2 int check (tax_free_final_v2 between 0 and 2500),
  tools_used jsonb not null default '[]'::jsonb
    check (jsonb_typeof(tools_used) = 'array' and pg_column_size(tools_used) <= 8192),
  approx_shown jsonb check (approx_shown is null or pg_column_size(approx_shown) <= 2048),
  range_shown jsonb check (range_shown is null or pg_column_size(range_shown) <= 2048),
  -- for the ΔM / C* calibration (scripts/export_telemetry.py): B_i, the level's maximum and the tax C
  base_score int check (base_score between 0 and 1000),
  max_multiplier numeric(6,2),
  tool_tax_pct int check (tool_tax_pct between 0 and 20),
  created_at timestamptz not null default now(),
  unique (user_id, puzzle_date, mode)
);

-- ---------------------------------------------------------------------------------------------------------------
-- Triggers: validation and server-side scoring (SECURITY DEFINER so that they can use the private helpers; they
-- only read NEW and never widen what the caller may write: RLS and the grants still decide that)
-- ---------------------------------------------------------------------------------------------------------------
create or replace function sixup_private.touch_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create or replace function sixup_private.check_run()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_rate int := sixup_private.tool_tax_rate(new.mode);
  v_score record;
  v_day int;
begin
  if new.puzzle_date < sixup_private.epoch_date() or new.puzzle_date > sixup_private.utc_today() then
    raise exception 'puzzle_date % is outside the played days', new.puzzle_date using errcode = '23514';
  end if;
  if new.errors > sixup_private.shields_max(new.mode) + 1 then
    raise exception 'errors % is impossible on %', new.errors, new.mode using errcode = '23514';
  end if;
  if not sixup_private.base_in_band(new.mode, new.errors, new.base_score) then
    raise exception 'base score % does not match % errors on %', new.base_score, new.errors, new.mode
      using errcode = '23514';
  end if;
  if not sixup_private.valid_multiplier(new.mode, new.max_multiplier) then
    raise exception 'max multiplier % is not valid for %', new.max_multiplier, new.mode using errcode = '23514';
  end if;
  if new.tool_tax_pct % v_rate <> 0 or new.tool_tax_pct / v_rate > new.tools_count then
    raise exception 'tool tax % does not match % tools on %', new.tool_tax_pct, new.tools_count, new.mode
      using errcode = '23514';
  end if;
  -- the record must describe the same day and level (dayNumber is 1-based from the epoch)
  begin
    v_day := (new.record_json ->> 'dayNumber')::int;
  exception when others then
    v_day := null;
  end;
  if v_day is distinct from (new.puzzle_date - sixup_private.epoch_date()) + 1
     or (new.record_json ->> 'difficulty') is distinct from new.mode then
    raise exception 'record_json does not match the run' using errcode = '23514';
  end if;

  select * into v_score from sixup_private.score_v2(new.mode, new.base_score, new.errors, new.max_multiplier,
                                                    new.tool_tax_pct);
  new.effective_multiplier := v_score.shown_pct / 100.0;
  new.final_score := v_score.final_score;
  new.updated_at := pg_catalog.now();
  if tg_op = 'INSERT' then
    new.created_at := pg_catalog.now();
  end if;
  return new;
end;
$$;

create or replace function sixup_private.check_telemetry()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.puzzle_date < sixup_private.epoch_date() or new.puzzle_date > sixup_private.utc_today() then
    raise exception 'puzzle_date % is outside the played days', new.puzzle_date using errcode = '23514';
  end if;
  if new.errors > sixup_private.shields_max(new.mode) + 1
     or new.shields_broken <> least(new.errors, sixup_private.shields_max(new.mode))
     or new.won <> (new.errors <= sixup_private.shields_max(new.mode)) then
    raise exception 'telemetry errors / shields / won do not match on %', new.mode using errcode = '23514';
  end if;
  new.created_at := pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before insert or update on public.profiles
  for each row execute function sixup_private.touch_profile();

drop trigger if exists daily_runs_check on public.daily_runs;
create trigger daily_runs_check before insert or update on public.daily_runs
  for each row execute function sixup_private.check_run();

drop trigger if exists telemetry_v2_check on public.telemetry_v2;
create trigger telemetry_v2_check before insert or update on public.telemetry_v2
  for each row execute function sixup_private.check_telemetry();

-- ---------------------------------------------------------------------------------------------------------------
-- Row level security: a player sees and writes only their own rows. No UPDATE on runs or telemetry (a result is
-- written once); DELETE of one's own rows is allowed (moving a guest's results to an existing Google account).
-- ---------------------------------------------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.daily_runs enable row level security;
alter table public.telemetry_v2 enable row level security;

revoke all on public.profiles, public.daily_runs, public.telemetry_v2 from anon;
revoke all on public.profiles, public.daily_runs, public.telemetry_v2 from authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, delete on public.daily_runs to authenticated;
grant select, insert, delete on public.telemetry_v2 to authenticated;

drop policy if exists profiles_select_own on public.profiles;
drop policy if exists profiles_insert_own on public.profiles;
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_select_own on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_insert_own on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists daily_runs_select_own on public.daily_runs;
drop policy if exists daily_runs_insert_own on public.daily_runs;
drop policy if exists daily_runs_delete_own on public.daily_runs;
create policy daily_runs_select_own on public.daily_runs for select to authenticated
  using (user_id = (select auth.uid()));
create policy daily_runs_insert_own on public.daily_runs for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy daily_runs_delete_own on public.daily_runs for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists telemetry_v2_select_own on public.telemetry_v2;
drop policy if exists telemetry_v2_insert_own on public.telemetry_v2;
drop policy if exists telemetry_v2_delete_own on public.telemetry_v2;
create policy telemetry_v2_select_own on public.telemetry_v2 for select to authenticated
  using (user_id = (select auth.uid()));
create policy telemetry_v2_insert_own on public.telemetry_v2 for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy telemetry_v2_delete_own on public.telemetry_v2 for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------------------------
-- Leaderboards
--   Daily:   the day's official score of a player = MAX(final_score) over their levels of that day.
--   Weekly:  the sum of a player's best 5 day scores in the 7 days ending p_end_date.
--   Monthly: the sum of a player's best 20 day scores in the 30 days ending p_end_date.
-- Ties share a rank (rank()); within a tie the earlier finisher is listed first. The top p_limit rows (1–100,
-- default 50) are returned, plus the caller's own row when it is below them (is_me = true).
-- ---------------------------------------------------------------------------------------------------------------
-- 005_leaderboard_admin_badge.sql adds an is_admin column to these rows. A function's result columns cannot be
-- changed by CREATE OR REPLACE, so they are dropped first: running this file again then works whether or not 005
-- ran, and gives the 001 boards (run 004 and 005 again after it, as their headers say).
drop function if exists public.get_leaderboard_daily(date, int);
drop function if exists public.get_leaderboard_weekly(date, int);
drop function if exists public.get_leaderboard_monthly(date, int);
drop function if exists sixup_private.leaderboard(date, date, int, int);

create or replace function sixup_private.leaderboard(p_from date, p_to date, p_best_days int, p_limit int)
returns table (rank int, display_name text, score int, is_me boolean)
language sql stable security definer set search_path = '' as $$
  with per_day as (
    select r.user_id, r.puzzle_date, pg_catalog.max(r.final_score) as day_score,
           pg_catalog.min(r.created_at) as first_at
    from public.daily_runs r
    where r.puzzle_date between p_from and p_to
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
         coalesce(x.user_id = auth.uid(), false)
  from ranked x
  left join public.profiles pr on pr.id = x.user_id
  where x.pos <= greatest(1, least(coalesce(p_limit, 50), 100))
     or x.user_id = auth.uid()
  order by x.pos
$$;

create or replace function public.get_leaderboard_daily(p_date date, p_limit int default 50)
returns table (rank int, display_name text, score int, is_me boolean)
language sql stable security definer set search_path = '' as $$
  select * from sixup_private.leaderboard(coalesce(p_date, sixup_private.utc_today()),
                                          coalesce(p_date, sixup_private.utc_today()), 1, p_limit)
$$;

create or replace function public.get_leaderboard_weekly(p_end_date date, p_limit int default 50)
returns table (rank int, display_name text, score int, is_me boolean)
language sql stable security definer set search_path = '' as $$
  select * from sixup_private.leaderboard(coalesce(p_end_date, sixup_private.utc_today()) - 6,
                                          coalesce(p_end_date, sixup_private.utc_today()), 5, p_limit)
$$;

create or replace function public.get_leaderboard_monthly(p_end_date date, p_limit int default 50)
returns table (rank int, display_name text, score int, is_me boolean)
language sql stable security definer set search_path = '' as $$
  select * from sixup_private.leaderboard(coalesce(p_end_date, sixup_private.utc_today()) - 29,
                                          coalesce(p_end_date, sixup_private.utc_today()), 20, p_limit)
$$;

-- Only the three leaderboard functions are callable through the API (Supabase grants EXECUTE on new functions to
-- anon and authenticated by default, so every other function is revoked explicitly).
revoke all on all functions in schema sixup_private from public, anon, authenticated;
revoke all on function public.get_leaderboard_daily(date, int) from public;
revoke all on function public.get_leaderboard_weekly(date, int) from public;
revoke all on function public.get_leaderboard_monthly(date, int) from public;
grant execute on function public.get_leaderboard_daily(date, int) to anon, authenticated;
grant execute on function public.get_leaderboard_weekly(date, int) to anon, authenticated;
grant execute on function public.get_leaderboard_monthly(date, int) to anon, authenticated;
