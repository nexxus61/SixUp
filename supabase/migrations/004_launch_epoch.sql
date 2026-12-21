-- SixUp — public launch epoch: Monday 2026-12-21 is SixUp #1 (run after 001, 002 and 003).
--
-- Run once in the Supabase Dashboard (SQL Editor → New query → paste → Run); see docs/supabase-setup.md. The script is
-- idempotent; run it again whenever 001_phase_4c.sql is run again (001 re-creates the leaderboard helper below
-- without the launch filter).
--
-- What changed in the game (src/engine/calendar.js EPOCH_UTC, docs/game-rules.md §1): Day #1 moved from 2026-12-15
-- to 2026-12-21, the public launch. dayNumber = (puzzle_date − epoch) + 1, so the pre-launch test days 2026-12-15 …
-- 2026-12-20 (the old #1–#6) have no day number any more.
-- * sixup_private.epoch_date() returns the launch date. The daily_runs / telemetry_v2 triggers (001 / 002) already
--   read it: a run dated before the launch is rejected, and a run's record_json.dayNumber must be its day under the
--   new calendar (2026-12-21 → 1).
-- * The leaderboards count only days from the launch on: the weekly / monthly windows of the first launch days reach
--   back into the pre-launch week, and pre-launch test rows must never rank there.
-- * Rows written before the launch are kept (nothing is deleted): they no longer rank, the game never pulls them back
--   (src/cloud/sync.js isOnCalendar), and scripts/export_telemetry.py takes `--since 2026-12-21` to leave them out.
--   To delete them for good instead, run the two commented statements at the end by hand.

-- Day #1 of the puzzle calendar (src/engine/calendar.js EPOCH_UTC).
create or replace function sixup_private.epoch_date()
returns date language sql immutable set search_path = '' as $$ select date '2026-12-21' $$;

-- The leaderboards of 001, unchanged except for the launch filter (r.puzzle_date >= sixup_private.epoch_date()).
create or replace function sixup_private.leaderboard(p_from date, p_to date, p_best_days int, p_limit int)
returns table (rank int, display_name text, score int, is_me boolean)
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
         coalesce(x.user_id = auth.uid(), false)
  from ranked x
  left join public.profiles pr on pr.id = x.user_id
  where x.pos <= greatest(1, least(coalesce(p_limit, 50), 100))
     or x.user_id = auth.uid()
  order by x.pos
$$;

-- As in 001: the private helpers stay out of the API's reach.
revoke all on function sixup_private.epoch_date() from public, anon, authenticated;
revoke all on function sixup_private.leaderboard(date, date, int, int) from public, anon, authenticated;

-- Optional, by hand only (irreversible): delete the pre-launch test rows instead of keeping them.
-- delete from public.telemetry_v2 where puzzle_date < sixup_private.epoch_date();
-- delete from public.daily_runs where puzzle_date < sixup_private.epoch_date();
