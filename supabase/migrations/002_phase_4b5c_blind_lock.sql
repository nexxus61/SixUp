-- SixUp — Phase 4B-5c: Blind Lock (no-shield blind mode). Run after 001_phase_4c.sql.
--
-- Run once in the Supabase Dashboard (SQL Editor → New query → paste → Run); see docs/supabase-setup.md. The script is
-- idempotent; run it again whenever 001_phase_4c.sql is run again (001 re-creates the two trigger functions below
-- with the old limit).
--
-- What changed in the game (docs/game-rules.md §2–§3): the wrong lock that breaks a level's last shield no longer
-- leads to a hand-ending lock. The hand goes on in blind mode and is judged when the 6th card locks: every wrong blind
-- lock is one more error. A hand therefore ends with
--   * errors = 0 … SHIELDS_MAX when it is won (unchanged: perfect 880–1000, b = 1 790–879, b = 2 700–789), or
--   * errors = SHIELDS_MAX + 2 … SHIELDS_MAX + 6 for a partial blind finish (at most 688; SHIELDS_MAX + 1 is a hand
--     saved before 4B-5c), i.e. up to 8 on Easy / Medium and 7 on Hard (src/engine/scoring.js MAX_ERRORS).
-- The v2 scoring is unchanged: shieldsBroken = least(errors, SHIELDS_MAX), the 2nd-shield rule, the 400 threshold, the
-- tool tax and the four bands are exactly those of 001 (sixup_private.base_in_band and sixup_private.score_v2 already
-- treat every errors > SHIELDS_MAX as a partial hand); only the limit on `errors` moves.

-- MAX_ERRORS: SHIELDS_MAX + 6 (the shields, then at most 6 wrong blind locks): Easy 8, Medium 8, Hard 7.
create or replace function sixup_private.max_errors(p_mode text)
returns int language sql immutable set search_path = '' as $$
  select sixup_private.shields_max(p_mode) + 6
$$;
revoke all on function sixup_private.max_errors(text) from public, anon, authenticated;

alter table public.daily_runs drop constraint if exists daily_runs_errors_check;
alter table public.daily_runs add constraint daily_runs_errors_check check (errors between 0 and 8);
alter table public.telemetry_v2 drop constraint if exists telemetry_v2_errors_check;
alter table public.telemetry_v2 add constraint telemetry_v2_errors_check check (errors between 0 and 8);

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
  if new.errors > sixup_private.max_errors(new.mode)
     or new.shields_broken <> least(new.errors, sixup_private.shields_max(new.mode))
     or new.won <> (new.errors <= sixup_private.shields_max(new.mode)) then
    raise exception 'telemetry errors / shields / won do not match on %', new.mode using errcode = '23514';
  end if;
  new.created_at := pg_catalog.now();
  return new;
end;
$$;

-- Only the leaderboard functions stay callable through the API (as in 001).
revoke all on all functions in schema sixup_private from public, anon, authenticated;
