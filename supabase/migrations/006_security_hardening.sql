-- SixUp — security hardening: the day's real multiplier, guest-only DELETE and size / nickname limits
-- (run after 001, 002, 003, 004 and 005).
--
-- Run once in the Supabase Dashboard (SQL Editor → New query → paste → Run), after the pre-check query of
-- docs/supabase-setup.md (step 1); then load supabase/data/daily_multipliers.sql. The script is idempotent; run it
-- again whenever 001_phase_4c.sql or 002_phase_4b5c_blind_lock.sql is run again (001 re-creates the two open DELETE
-- policies, 001 and 002 re-create check_run() without the multiplier table).
--
-- What it closes, with no change for an honest player or for the game's client (v2.8.0):
-- 1. The multiplier. Until now a run could claim any multiplier of its level's range (×2.50 on a ×2.05 day).
--    sixup_private.daily_multipliers holds the real maximum multiplier of every day and level, computed by the game's
--    own engine (scripts/build_daily_multipliers.mjs), and check_run() writes it over the client's value before it
--    scores the run. It corrects, it never rejects: the client drops a rejected upload for good. A day without a row
--    keeps the range check of 001 (fail open), so an empty or outdated table never blocks a score.
-- 2. DELETE. A Google / email account could delete a bad result and send a better one for the same day and level. Only
--    a guest session may still delete its own rows: the game needs that when a guest moves to an existing account
--    (src/cloud/sync.js releaseGuest). For everybody else a DELETE matches 0 rows, without an error. There is still no
--    UPDATE on runs or telemetry; profiles keep theirs (nickname, language, theme).
-- 3. telemetry_v2.snapshot_at_error2 was the one JSON column without a size limit (the game sends under 100 bytes).
-- 4. The nickname rules lived only in the client: '<', '>' and invisible or direction-changing characters are now
--    refused here too.
--
-- Everything runs in one transaction. A stored row that breaks one of the two new CHECK constraints stops it and
-- nothing changes; the pre-check query finds such rows first. No row is deleted or changed. The leaderboards, SELECT,
-- INSERT, late uploads of past days (the offline queue, the first sign-in on a device) and the grants stay as they are.

begin;

-- check_run() below calls these helpers at run time only, so a missing one would not show here but in every upload.
do $$
begin
  if to_regprocedure('sixup_private.max_errors(text)') is null
     or to_regprocedure('sixup_private.valid_multiplier(text, numeric)') is null
     or to_regprocedure('sixup_private.utc_today()') is null
     or to_regclass('sixup_private.admins') is null then
    raise exception 'SixUp 006: run the migrations 001 to 005 first (docs/supabase-setup.md, step 1)';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- 1. The real maximum multiplier of every day and level
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists sixup_private.daily_multipliers (
  puzzle_date date not null,
  mode text not null check (mode in ('easy', 'medium', 'hard')),
  max_multiplier numeric(6,2) not null check (sixup_private.valid_multiplier(mode, max_multiplier)),
  primary key (puzzle_date, mode)
);
comment on table sixup_private.daily_multipliers is
  'SixUp: the real maximum multiplier of each day and level (scripts/build_daily_multipliers.mjs); private.';
alter table sixup_private.daily_multipliers enable row level security;
revoke all on table sixup_private.daily_multipliers from public;
revoke all on table sixup_private.daily_multipliers from anon;
revoke all on table sixup_private.daily_multipliers from authenticated;

-- check_run() of 002, unchanged except for the lookup of the day's real multiplier (v_real).
create or replace function sixup_private.check_run()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_rate int := sixup_private.tool_tax_rate(new.mode);
  v_score record;
  v_day int;
  v_real numeric(6,2);
begin
  if new.puzzle_date < sixup_private.epoch_date() or new.puzzle_date > sixup_private.utc_today() then
    raise exception 'puzzle_date % is outside the played days', new.puzzle_date using errcode = '23514';
  end if;
  if new.errors > sixup_private.max_errors(new.mode) then
    raise exception 'errors % is impossible on %', new.errors, new.mode using errcode = '23514';
  end if;
  if not sixup_private.base_in_band(new.mode, new.errors, new.base_score) then
    raise exception 'base score % does not match % errors on %', new.base_score, new.errors, new.mode
      using errcode = '23514';
  end if;
  if not sixup_private.valid_multiplier(new.mode, new.max_multiplier) then
    raise exception 'max multiplier % is not valid for %', new.max_multiplier, new.mode using errcode = '23514';
  end if;
  -- the day's real multiplier wins over the client's; a day without a row keeps the checked client value
  select d.max_multiplier into v_real
  from sixup_private.daily_multipliers d
  where d.puzzle_date = new.puzzle_date and d.mode = new.mode;
  if v_real is not null then
    new.max_multiplier := v_real;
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

-- ---------------------------------------------------------------------------------------------------------------
-- 2. DELETE only for the guest session that owns the rows (a permanent account's result stays as first written)
-- ---------------------------------------------------------------------------------------------------------------
drop policy if exists daily_runs_delete_own on public.daily_runs;
drop policy if exists daily_runs_delete_guest on public.daily_runs;
create policy daily_runs_delete_guest on public.daily_runs for delete to authenticated
  using (user_id = (select auth.uid())
         and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

drop policy if exists telemetry_v2_delete_own on public.telemetry_v2;
drop policy if exists telemetry_v2_delete_guest on public.telemetry_v2;
create policy telemetry_v2_delete_guest on public.telemetry_v2 for delete to authenticated
  using (user_id = (select auth.uid())
         and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

-- ---------------------------------------------------------------------------------------------------------------
-- 3. telemetry_v2.snapshot_at_error2: at most 4 KB
-- ---------------------------------------------------------------------------------------------------------------
alter table public.telemetry_v2 drop constraint if exists telemetry_v2_snapshot_size_check;
alter table public.telemetry_v2 add constraint telemetry_v2_snapshot_size_check
  check (snapshot_at_error2 is null or pg_column_size(snapshot_at_error2) <= 4096);

-- ---------------------------------------------------------------------------------------------------------------
-- 4. Nicknames: no '<' or '>', no invisible, blank or direction-changing character (letters of every script stay
--    allowed; the client's own list in src/cloud/sync.js is stricter)
-- ---------------------------------------------------------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_display_name_visible_check;
alter table public.profiles add constraint profiles_display_name_visible_check
  check (display_name is null or display_name !~ '[<>\u00A0\u00AD\u034F\u061C\u115F\u1160\u1680\u17B4\u17B5\u180B-\u180F\u2000-\u200F\u2028-\u202F\u205F-\u206F\u2800\u3000\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF9-\uFFFB\U000E0000-\U000E0FFF]');

-- As in 001: the private helpers stay out of the API's reach.
revoke all on all functions in schema sixup_private from public, anon, authenticated;

commit;
