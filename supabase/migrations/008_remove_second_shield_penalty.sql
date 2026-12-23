-- SixUp — one multiplier rule for every level: a 2nd broken shield no longer takes the multiplier bonus away (v2.9.0)
-- (run after 001, 002, 003, 004, 005 and 006; it does not depend on 007, so either order of the two works).
--
-- Run once in the Supabase Dashboard (SQL Editor → New query → paste → Run) right when the v2.9.0 pull request is merged
-- to main, after the read-only preview query of docs/supabase-setup.md (step 1), which lists every row that will change
-- with its old and new score. An app that is still on v2.8.1 can go on uploading: the server scores every run itself.
-- The script is idempotent: a second run changes 0 rows. Run it again whenever 001_phase_4c.sql is run again (001
-- re-creates score_v2() with the old rule), always after 006. When 002_phase_4b5c_blind_lock.sql is run again, run 006
-- and then this file again too.
--
-- What it changes, in step with applyScoringV2() of src/engine/scoring.js:
-- 1. sixup_private.score_v2(). Until now min(errors, shields of the level) >= 2 forced the multiplier to x1.00: every
--    2-error win and every partial hand on Easy and Medium, never on Hard (1 shield). Now only the base score decides,
--    on every level, won or partial: x1.00 up to 400 points, above 400 the accuracy-braked multiplier. The tool tax, the
--    rounding, the arguments and the two result columns are as before.
-- 2. The stored runs scored under the old rule. They are sent through check_run() again, which writes the new
--    effective_multiplier and final_score. Only rows whose score really changes are touched, and every one of them goes
--    up; if one did not, the script would stop and nothing would change.
--
-- What it leaves alone:
-- * created_at (check_run() sets it on INSERT only), so the 48-hour window of 007 and the order of a tie stay.
-- * record_json. It is the client's own copy, kept as it was sent; no score is ever read from it. The leaderboards read
--    final_score, and the game rescores the columns base_score, errors, max_multiplier and tool_tax_pct itself.
-- * telemetry_v2. tax_free_final_v2 is what the game reported on that day, and an UPDATE would overwrite its created_at.
--    scripts/export_telemetry.py scores every hand again from its base score.
-- * Rows check_run() would refuse today (a day before the launch, a record of another day): they are never on a board.
-- * check_run(), the triggers, the policies, the grants and the CHECK constraints: none of them knows the old rule.
--
-- Everything runs in one transaction.

begin;

do $$
begin
  if to_regprocedure('sixup_private.score_v2(text, integer, integer, numeric, integer)') is null
     or to_regprocedure('sixup_private.shields_max(text)') is null
     or to_regprocedure('sixup_private.max_errors(text)') is null
     or to_regprocedure('sixup_private.epoch_date()') is null
     or to_regprocedure('sixup_private.utc_today()') is null
     or to_regclass('sixup_private.daily_multipliers') is null
     -- the check_run() of 006 (the day's real multiplier), not the one an older file has put back
     or not exists (select 1 from pg_catalog.pg_proc p
                    where p.oid = to_regprocedure('sixup_private.check_run()')
                      and p.prosrc like '%sixup_private.daily_multipliers%') then
    raise exception 'SixUp 008: run the migrations 001 to 006 first (docs/supabase-setup.md, step 1)';
  end if;
end;
$$;

-- Uploads wait until the commit (a moment), so no run is scored by the old rule after the rescoring below has read the
-- table. Reading (leaderboards, Archive, Stats) goes on.
lock table public.daily_runs in share row exclusive mode;

-- ---------------------------------------------------------------------------------------------------------------
-- 1. score_v2(): only the base score decides the bonus
-- ---------------------------------------------------------------------------------------------------------------
-- applyScoringV2 (src/engine/scoring.js), whole percent. No operand is ever negative, so the integer division is the
-- floor() of the client. p_errors stays an argument (check_run() of 006 passes it) and no longer moves the score.
--   effPct   = 100 when base <= 400, else 100 + floor(((mPct − 100)·(base − 400) + 300) / 600)
--   shownPct = floor((effPct · (100 − C) + 50) / 100)
--   final    = floor((base · shownPct + 50) / 100)
create or replace function sixup_private.score_v2(p_mode text, p_base int, p_errors int, p_max_multiplier numeric,
                                                  p_tool_tax_pct int, out shown_pct int, out final_score int)
language plpgsql immutable set search_path = '' as $$
declare
  v_m_pct int := pg_catalog.round(p_max_multiplier * 100)::int;
  v_eff_pct int := 100;
begin
  if p_base > 400 then
    v_eff_pct := 100 + ((v_m_pct - 100) * (p_base - 400) + 300) / 600;
  end if;
  shown_pct := (v_eff_pct * (100 - p_tool_tax_pct) + 50) / 100;
  final_score := (p_base * shown_pct + 50) / 100;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. The runs stored under the old rule: Easy / Medium, 2 or more errors, base score above 400
-- ---------------------------------------------------------------------------------------------------------------
do $$
declare
  v_rows int;
  v_not_higher int;
begin
  with rescored as (
    select r.id, r.final_score as old_final, n.shown_pct / 100.0 as new_multiplier, n.final_score as new_final
    from public.daily_runs r
    -- check_run() writes the day's real multiplier over the stored one, so the new score is computed with it
    left join sixup_private.daily_multipliers d on d.puzzle_date = r.puzzle_date and d.mode = r.mode
    cross join lateral sixup_private.score_v2(r.mode, r.base_score, r.errors,
                                              coalesce(d.max_multiplier, r.max_multiplier), r.tool_tax_pct) n
    where r.scoring_version = 2 and r.base_score > 400
      and least(r.errors, sixup_private.shields_max(r.mode)) >= 2
      and (r.effective_multiplier, r.final_score) is distinct from (n.shown_pct / 100.0, n.final_score)
      -- only what check_run() accepts: a day played since the launch, with the record of that day and level
      and r.puzzle_date between sixup_private.epoch_date() and sixup_private.utc_today()
      and r.record_json ->> 'dayNumber' = ((r.puzzle_date - sixup_private.epoch_date()) + 1)::text
      and r.record_json ->> 'difficulty' = r.mode
  ), changed as (
    update public.daily_runs r
    set effective_multiplier = x.new_multiplier, final_score = x.new_final
    from rescored x
    where r.id = x.id
    returning r.final_score > x.old_final as higher
  )
  select pg_catalog.count(*), pg_catalog.count(*) filter (where higher is not true) into v_rows, v_not_higher
  from changed;
  if v_not_higher > 0 then
    raise exception 'SixUp 008: % of % rescored runs did not go up; nothing was changed', v_not_higher, v_rows;
  end if;
  raise notice 'SixUp 008: % stored runs rescored', v_rows;
end;
$$;

-- As in 001: the private helpers stay out of the API's reach.
revoke all on all functions in schema sixup_private from public, anon, authenticated;

commit;
