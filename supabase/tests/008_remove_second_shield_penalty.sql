-- SixUp — database test of 008_remove_second_shield_penalty.sql on a throwaway local Postgres (written on 16). NEVER on
-- Supabase: it creates its own auth schema and players, and it stops at once when an auth schema is already there.
--
--   createdb sixup_test
--   psql -d sixup_test -X -q -v ON_ERROR_STOP=1 -f supabase/tests/008_remove_second_shield_penalty.sql
--   dropdb sixup_test
--
-- It runs 001 to 007, stores hands with the client roles under the old rule (a 2nd broken shield = x1.00), then runs
-- 008 and checks every row, every score the formula can give, the second run, the boards and the rules of 006 and 007.
-- It stops at the first wrong result; the last line is "008: all checks passed".
-- tests-js/unified-multiplier.test.mjs computes the same fingerprint of the whole score matrix with the client's
-- applyScoringV2(), so the two formulas cannot drift apart unseen.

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
/* Become a player (above 30: an anonymous guest session). */
create function t.login(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', t.id(p_n), 'role', 'authenticated',
                                                             'is_anonymous', p_n > 30)::text, false) $$;
create function t.today() returns date language sql stable as $$ select (now() at time zone 'utc')::date $$;
create function t.epoch() returns date language sql stable as $$ select t.today() - 40 $$;
create function t.rate(p_mode text) returns int language sql immutable as
  $$ select case p_mode when 'easy' then 10 when 'medium' then 7 else 4 end $$;
/* The record the game sends with a run. Its finalScore is the client's own number: nobody reads it. */
create function t.record(p_day date, p_mode text, p_base int) returns jsonb language sql stable as $$
  select jsonb_build_object('dayNumber', p_day - t.epoch() + 1, 'difficulty', p_mode, 'score', p_base, 'finalScore', p_base,
                            'secondShieldRuleApplied', true, 'finishedAtMs', 1000 + p_base, 'elapsedMs', 21500) $$;
/* The upload the game sends (sync.js toDailyRunRow): the server's refusal, or null. */
create function t.upload(p_day date, p_mode text, p_base int, p_errors int, p_tools int, p_m numeric) returns text
language plpgsql as $$
begin
  insert into public.daily_runs (user_id, puzzle_date, mode, scoring_version, base_score, errors, max_multiplier,
                                 effective_multiplier, final_score, tool_tax_pct, tools_count, record_json)
  values (auth.uid(), p_day, p_mode, 2, p_base, p_errors, p_m, 1, 0, p_tools * t.rate(p_mode), p_tools,
          t.record(p_day, p_mode, p_base))
  on conflict (user_id, puzzle_date, mode) do nothing;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;
create table t.players (n int primary key);
grant select on t.players to anon, authenticated;
insert into t.players select n from generate_series(1, 35) n;
insert into auth.users (id, email, is_anonymous)
  select t.id(n), case when n <= 30 then 'player' || n || '@example.test' end, n > 30 from t.players;

-- ---------------------------------------------------------------- 1. the old rule
\echo '1. 001 to 007, and hands stored under the old rule'
\ir ../migrations/001_phase_4c.sql
\ir ../migrations/002_phase_4b5c_blind_lock.sql
\ir ../migrations/003_admin_role.sql
\ir ../migrations/004_launch_epoch.sql
\ir ../migrations/005_leaderboard_admin_badge.sql
\ir ../migrations/006_security_hardening.sql
\ir ../data/daily_multipliers.sql
\ir ../migrations/007_leaderboard_window.sql
-- The calendar of this database starts 40 days ago, so that enough played days exist. The clock is real.
create or replace function sixup_private.epoch_date() returns date language sql stable set search_path = ''
  as $$ select t.epoch() $$;
truncate sixup_private.daily_multipliers;                    -- the days are other ones here

/* Yesterday: one player per row and level. ago 2: a day with other multipliers. */
create table t.cases (n int, ago int, mode text, m numeric, base int, errors int, tools int, old_final int, new_final int, what text);
grant select on t.cases to authenticated;
insert into t.cases values
  ( 1, 1, 'medium', 1.65, 1000, 0, 0, 1650, 1650, 'perfect'),
  ( 2, 1, 'medium', 1.65,  847, 1, 0, 1254, 1254, '1 error, won'),
  ( 3, 1, 'medium', 1.65,  757, 2, 0,  757, 1052, '2 errors, won'),
  ( 4, 1, 'medium', 1.65,  757, 2, 1,  704,  977, '2 errors, won, 1 tool'),
  ( 5, 1, 'medium', 1.65,  757, 2, 2,  651,  908, '2 errors, won, 2 tools'),
  ( 6, 1, 'medium', 1.65,  663, 4, 0,  663,  849, 'partial above 400'),
  ( 7, 1, 'medium', 1.65,  663, 5, 1,  617,  789, 'partial above 400, 1 tool'),
  ( 8, 1, 'medium', 1.65,  688, 8, 2,  592,  777, 'best partial, most errors, 2 tools'),
  ( 9, 1, 'medium', 1.65,  343, 4, 0,  343,  343, 'partial below 400'),
  (10, 1, 'medium', 1.65,  400, 4, 0,  400,  400, 'partial, exactly 400'),
  (11, 1, 'medium', 1.65,  401, 4, 0,  401,  401, 'partial, 401: the bonus rounds to 0'),
  (12, 1, 'medium', 1.65,  663, 3, 0,  663,  849, 'partial of a hand before 4B-5c'),
  ( 1, 1, 'easy',   1.20,  900, 0, 0, 1053, 1053, 'perfect'),
  ( 2, 1, 'easy',   1.20,  863, 1, 1,  898,  898, '1 error, won, 1 tool'),
  ( 3, 1, 'easy',   1.20,  743, 2, 0,  743,  825, '2 errors, won'),
  ( 4, 1, 'easy',   1.20,  743, 2, 1,  669,  743, '2 errors, won, 1 tool'),
  ( 5, 1, 'easy',   1.20,  743, 2, 2,  594,  661, '2 errors, won, 2 tools'),
  ( 6, 1, 'easy',   1.20,  688, 8, 0,  688,  757, 'best partial, most errors'),
  ( 9, 1, 'easy',   1.20,  350, 4, 0,  350,  350, 'partial below 400'),
  ( 1, 1, 'hard',   2.00, 1000, 0, 0, 2000, 2000, 'perfect'),
  ( 2, 1, 'hard',   2.00,  863, 1, 0, 1528, 1528, '1 error, won'),
  ( 3, 1, 'hard',   2.00,  863, 1, 2, 1407, 1407, '1 error, won, 2 tools'),
  ( 6, 1, 'hard',   2.00,  688, 3, 0, 1018, 1018, 'partial above 400'),
  ( 7, 1, 'hard',   2.00,  688, 7, 2,  936,  936, 'best partial, most errors, 2 tools'),
  ( 9, 1, 'hard',   2.00,  343, 3, 0,  343,  343, 'partial below 400'),
  ( 1, 2, 'easy',   1.00,  743, 2, 0,  743,  743, '2 errors, won, a level at x1.00'),
  ( 1, 2, 'medium', 1.30,  410, 4, 0,  410,  414, 'partial, the smallest bonus (x1.01)'),
  ( 2, 2, 'medium', 1.30,  405, 4, 0,  405,  405, 'partial, below the smallest bonus');
set role authenticated;
select t.ok('every hand is stored', bool_and(r is null)) from (
  select t.login(n), t.upload(t.today() - ago, mode, base, errors, tools, m) as r from t.cases) x;
reset role; select set_config('request.jwt.claims', '', false) \g /dev/null
create view t.runs as
  select c.*, r.id, r.final_score, r.effective_multiplier, r.max_multiplier, r.created_at, r.updated_at, r.record_json,
         r.xmin::text as version, r.puzzle_date
  from t.cases c join public.daily_runs r on r.user_id = t.id(c.n) and r.puzzle_date = t.today() - c.ago and r.mode = c.mode;
select t.ok(count(*) || ' hands carry the score of the old rule', count(*) = (select count(*) from t.cases)
  and bool_and(final_score = old_final)) from t.runs;
update public.daily_runs set created_at = created_at - n * interval '1 minute' from t.players where user_id = t.id(n);

-- A run from before 006 with a made-up multiplier (x1.95 on a x1.65 day), and rows check_run() would refuse today. Only
-- the owner can write such rows, with the trigger off.
insert into sixup_private.daily_multipliers values (t.today() - 5, 'medium', 1.65);
alter table public.daily_runs disable trigger daily_runs_check;
insert into public.daily_runs (user_id, puzzle_date, mode, scoring_version, base_score, errors, max_multiplier,
                               effective_multiplier, final_score, record_json) values
  (t.id(13), t.today() - 5, 'medium', 2, 757, 2, 1.95, 1, 757, t.record(t.today() - 5, 'medium', 757)),
  (t.id(14), t.today() - 5, 'medium', 2, 847, 1, 1.95, 1.71, 1448, t.record(t.today() - 5, 'medium', 847)),
  (t.id(15), t.epoch() - 3, 'medium', 2, 757, 2, 1.65, 1, 757, t.record(t.epoch() - 3, 'medium', 757)),
  (t.id(16), t.today() + 1, 'medium', 2, 757, 2, 1.65, 1, 757, t.record(t.today() + 1, 'medium', 757)),
  (t.id(17), t.today() - 6, 'medium', 2, 757, 2, 1.65, 1, 757, t.record(t.today() - 7, 'medium', 757)),
  (t.id(18), t.today() - 6, 'medium', 2, 757, 2, 1.65, 1, 757, t.record(t.today() - 6, 'easy', 757)),
  (t.id(19), t.today() - 6, 'medium', 2, 757, 2, 1.65, 1, 757, '{}'),
  (t.id(20), t.today() - 6, 'medium', 2, 757, 2, 1.65, 1, 757, '{"dayNumber": "soon", "difficulty": "medium"}');
alter table public.daily_runs enable trigger daily_runs_check;
insert into public.telemetry_v2 (user_id, puzzle_date, mode, won, errors, shields_broken, tax_free_final_v2, base_score,
                                 max_multiplier, tool_tax_pct)
  values (t.id(3), t.today() - 1, 'medium', true, 2, 2, 757, 757, 1.65, 0);

create table t.before as select r.*, to_jsonb(r) as whole, r.xmin::text as version from public.daily_runs r;
create table t.telemetry as select to_jsonb(x) as whole, x.xmin::text as version from public.telemetry_v2 x;
/* The caller's row on the three boards of a day, "daily 1:1053 weekly - monthly -" (rank:score). */
create function t.mine(p_n int, p_end date) returns text language sql volatile as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', t.id(p_n), 'role', 'authenticated')::text, false);
  select 'daily ' || coalesce((select rank || ':' || score from public.get_leaderboard_daily(p_end, 100) where is_me), '-')
      || ' weekly ' || coalesce((select rank || ':' || score from public.get_leaderboard_weekly(p_end, 100) where is_me), '-')
      || ' monthly ' || coalesce((select rank || ':' || score from public.get_leaderboard_monthly(p_end, 100) where is_me), '-') $$;
select t.ok('the boards before', t.mine(4, t.today() - 1) = 'daily 6:704 weekly 6:704 monthly 6:704');

/* Everything score_v2() can be asked: every level, base score, number of errors, multiplier and tool tax. */
create table t.matrix as
  select l.mode, b.base, e.errors, l.lo + 5 * s.step as m_pct, c.tools * t.rate(l.mode) as tax, o.shown_pct, o.final_score
  from (values ('easy', 100, 140, 8), ('medium', 130, 195, 8), ('hard', 170, 250, 7)) l (mode, lo, hi, max_errors)
  cross join lateral generate_series(0, (l.hi - l.lo) / 5) s (step)
  cross join generate_series(0, 1000) b (base)
  cross join lateral generate_series(0, l.max_errors) e (errors)
  cross join generate_series(0, 2) c (tools)
  cross join lateral sixup_private.score_v2(l.mode, b.base, e.errors, (l.lo + 5 * s.step) / 100.0, c.tools * t.rate(l.mode)) o;
create table t.other as
  select 'fn ' || p.oid::regprocedure as what, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') as def
  from pg_proc p where p.pronamespace in ('public'::regnamespace, 'sixup_private'::regnamespace)
    and p.proname <> 'score_v2'
  union all select 'policy ' || policyname, coalesce(qual, '') || coalesce(with_check, '') || cmd || roles::text from pg_policies
  union all select 'grant ' || oid::regclass, relacl::text from pg_class
    where relnamespace in ('public'::regnamespace, 'sixup_private'::regnamespace) and relkind = 'r'
  union all select 'check ' || conname, pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace
  union all select 'trigger ' || tgname, pg_get_triggerdef(oid) from pg_trigger where not tgisinternal;
create table t.signature as
  select pg_get_function_arguments(oid) as args, pg_get_function_result(oid) as result, provolatile, prosecdef, proconfig,
         proacl::text as acl, oid from pg_proc where proname = 'score_v2';

-- ---------------------------------------------------------------- 2. the migration
\echo '2. 008: the rows'
\ir ../migrations/008_remove_second_shield_penalty.sql
select t.ok(rpad(mode, 6) || ' ' || lpad(base::text, 4) || ' ' || old_final || ' -> ' || new_final || '  ' || what,
            final_score = new_final) from t.runs order by ago, mode, n;
select t.ok('only Easy / Medium rows with 2 or more errors above 400 changed', count(*) = 13
  and bool_and(b.mode <> 'hard' and b.errors >= 2 and b.base_score > 400 and b.max_multiplier > 1))
  from t.before b join public.daily_runs r using (id) where to_jsonb(r) <> b.whole;
select t.ok('... every one went up', bool_and(r.final_score > b.final_score and r.effective_multiplier > b.effective_multiplier))
  from t.before b join public.daily_runs r using (id) where to_jsonb(r) <> b.whole;
select t.ok('... and nothing but the two score columns and updated_at changed',
  bool_and(to_jsonb(r) - '{final_score,effective_multiplier,updated_at}'::text[] = b.whole - '{final_score,effective_multiplier,updated_at}'::text[]))
  from t.before b join public.daily_runs r using (id) where b.user_id <> t.id(13);
select t.ok('every other row was not even written', bool_and(r.xmin::text = b.version))
  from t.before b join public.daily_runs r using (id) where to_jsonb(r) = b.whole;
select t.ok('no row is gone or new', count(*) = (select count(*) from t.before)) from public.daily_runs;
select t.ok('a run with a made-up multiplier gets the bonus of the real one', final_score = 1052 and max_multiplier = 1.65
  and effective_multiplier = 1.39) from public.daily_runs where user_id = t.id(13);
select t.ok('rows check_run() would refuse stay as they are and stop nothing', count(*) = 6 and bool_and(final_score = 757))
  from public.daily_runs where user_id in (select t.id(n) from generate_series(15, 20) n);
select t.ok('telemetry is not written', count(*) = 1 and bool_and(o.whole = to_jsonb(x) and o.version = x.xmin::text))
  from public.telemetry_v2 x cross join t.telemetry o;
select t.ok('within a level and the same tools the order is the same', not exists (
  select 1 from t.before a join t.before b using (puzzle_date, mode, tool_tax_pct)
  join public.daily_runs x on x.id = a.id join public.daily_runs y on y.id = b.id
  where a.final_score > b.final_score and x.final_score <= y.final_score));
select t.ok('losing never beats winning, 2 errors never beat 1', not exists (
  select 1 from public.daily_runs x join public.daily_runs y using (puzzle_date, mode, tool_tax_pct)
  where least(x.errors, sixup_private.shields_max(x.mode) + 1) < least(y.errors, sixup_private.shields_max(y.mode) + 1)
    and x.final_score <= y.final_score));
select t.ok('the boards show the new scores at once', t.mine(4, t.today() - 1) = 'daily 5:977 weekly 5:977 monthly 5:977');

-- ---------------------------------------------------------------- 3. the formula
\echo '3. the formula, on every input'
create table t.scored as
  select x.mode, x.base, x.errors, x.m_pct, x.tax, o.shown_pct, o.final_score, x.shown_pct as old_shown, x.final_score as old_final
  from t.matrix x cross join lateral sixup_private.score_v2(x.mode, x.base, x.errors, x.m_pct / 100.0, x.tax) o;
select t.ok(count(*) || ' inputs: only Easy / Medium, 2 or more errors, above 400, above x1.00 moved',
  bool_and(mode <> 'hard' and errors >= 2 and base > 400 and m_pct > 100) filter (where (shown_pct, final_score) <> (old_shown, old_final)))
  from t.scored;
select t.ok('... and only upwards', bool_and(shown_pct > old_shown and final_score > old_final))
  from t.scored where (shown_pct, final_score) <> (old_shown, old_final);
select t.ok('the number of errors never moves the score', max(n) = 1) from (
  select count(distinct (shown_pct, final_score)) as n from t.scored group by mode, base, m_pct, tax) x;
-- The fingerprint tests-js/unified-multiplier.test.mjs computes with applyScoringV2(): one line per input, in this order.
select t.ok('the same numbers as the client, bit for bit: ' || count(*) || ' inputs', count(*) = 1030029 and
  md5(string_agg(mode || ' ' || base || ' ' || errors || ' ' || m_pct || ' ' || tax || ' ' || shown_pct || ' ' || final_score, e'\n'
                 order by mode collate "C", m_pct, errors, tax, base)) = '6e82ada640e032887842d294f4726050') from t.scored;

-- ---------------------------------------------------------------- 4. again, and what stays
\echo '4. idempotence, privileges, the rules of 006 and 007'
create table t.after as select id, xmin::text as version, to_jsonb(r) as whole from public.daily_runs r;
create table t.def as select pg_get_functiondef(oid) as def, proacl::text as acl from pg_proc where proname = 'score_v2';
\ir ../migrations/008_remove_second_shield_penalty.sql
select t.ok('008 again: 0 rows written', count(*) = (select count(*) from t.after) and bool_and(a.version = r.xmin::text and a.whole = to_jsonb(r)))
  from public.daily_runs r join t.after a using (id);
select t.ok('... and the same function', pg_get_functiondef(p.oid) = d.def and p.proacl::text = d.acl)
  from pg_proc p cross join t.def d where p.proname = 'score_v2';
select t.ok('one score_v2(), with the same arguments, result, volatility, search_path, grants and oid', count(*) = 1 and bool_and(
  s.args = pg_get_function_arguments(p.oid) and s.result = pg_get_function_result(p.oid) and s.provolatile = p.provolatile
  and s.prosecdef = p.prosecdef and s.proconfig = p.proconfig and s.acl = p.proacl::text and s.oid = p.oid))
  from pg_proc p cross join t.signature s where p.proname = 'score_v2';
select t.ok('every other function, policy, grant, constraint and trigger is as before (check_run() and the window too)',
  (select count(*) from t.other) > 40 and not exists (
  select what, def from t.other except (
  select 'fn ' || p.oid::regprocedure, md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '')
  from pg_proc p where p.pronamespace in ('public'::regnamespace, 'sixup_private'::regnamespace)
  union all select 'policy ' || policyname, coalesce(qual, '') || coalesce(with_check, '') || cmd || roles::text from pg_policies
  union all select 'grant ' || oid::regclass, relacl::text from pg_class where relkind = 'r'
  union all select 'check ' || conname, pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace
  union all select 'trigger ' || tgname, pg_get_triggerdef(oid) from pg_trigger where not tgisinternal)));
create function t.refused(p_sql text) returns boolean language plpgsql as $$
begin execute p_sql; return false; exception when insufficient_privilege then return true; end $$;
create function t.closed() returns boolean language sql as $$
  select bool_and(t.refused(q)) from unnest(array['select * from sixup_private.score_v2(''easy'', 1, 1, 1, 0)',
    'select sixup_private.shields_max(''easy'')', 'select 1 from sixup_private.daily_multipliers',
    'select * from sixup_private.leaderboard(current_date, current_date, 1, 1)',
    'update public.daily_runs set final_score = 2500']) q $$;
set role authenticated; select t.login(21);
select t.ok('authenticated cannot call score_v2() or another helper, or update a run', t.closed());
set role anon; select t.ok('anon cannot either', t.closed());
reset role;

insert into sixup_private.daily_multipliers values (t.today(), 'medium', 1.65) on conflict (puzzle_date, mode) do update set max_multiplier = 1.65;
set role authenticated; select t.login(21);
select t.ok('a new 2-error win is scored by the new rule', t.upload(t.today(), 'medium', 757, 2, 0, 1.65) is null);
select t.ok('... x1.39, 1052', final_score = 1052 and effective_multiplier = 1.39) from public.daily_runs where user_id = auth.uid();
select t.login(22);
select t.ok('a forged multiplier is still corrected (006)', t.upload(t.today(), 'medium', 663, 4, 0, 1.95) is null);
select t.ok('... x1.28 of x1.65, 849', final_score = 849 and max_multiplier = 1.65) from public.daily_runs where user_id = auth.uid();
delete from public.daily_runs where user_id = auth.uid();
select t.ok('an account still cannot delete its run (006)', count(*) = 1) from public.daily_runs where user_id = auth.uid();
select t.ok('a day that has not started: the same refusal', t.upload(t.today() + 1, 'easy', 900, 0, 0, 1.2)
  = '23514 puzzle_date ' || (t.today() + 1) || ' is outside the played days');
select t.login(31);
select t.ok('guest: a partial hand of today', t.upload(t.today(), 'easy', 688, 5, 1, 1.4) is null);
select t.ok('... with its bonus and its tool tax', final_score = (688 * 107 + 50) / 100) from public.daily_runs where user_id = auth.uid();
delete from public.daily_runs where user_id = auth.uid();
select t.ok('a guest session still deletes its own rows (006)', count(*) = 0) from public.daily_runs where user_id = auth.uid();
reset role; select set_config('request.jwt.claims', '', false) \g /dev/null

-- ---------------------------------------------------------------- 5. 001 again: the old rule comes back until 008 runs again
\echo '5. re-running the older files'
\ir ../migrations/001_phase_4c.sql
\ir ../migrations/002_phase_4b5c_blind_lock.sql
\ir ../migrations/004_launch_epoch.sql
\ir ../migrations/005_leaderboard_admin_badge.sql
\ir ../migrations/006_security_hardening.sql
\ir ../migrations/007_leaderboard_window.sql
create or replace function sixup_private.epoch_date() returns date language sql stable set search_path = ''
  as $$ select t.epoch() $$;
set role authenticated; select t.login(23);
select t.ok('001 again: a 2-error win is stored', t.upload(t.today(), 'medium', 757, 2, 0, 1.65) is null);
select t.ok('... and scored by the old rule', final_score = 757) from public.daily_runs where user_id = auth.uid();
reset role;
\ir ../migrations/008_remove_second_shield_penalty.sql
select t.ok('008 again: that run is rescored', final_score = 1052) from public.daily_runs where user_id = t.id(23);
select t.ok('... and the function is the new one', pg_get_functiondef(p.oid) = d.def and p.proacl::text = d.acl)
  from pg_proc p cross join t.def d where p.proname = 'score_v2';

\echo '008: all checks passed'
