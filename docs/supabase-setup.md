# Supabase setup (Phase 4C-1)

SixUp runs without any server: until a Supabase project is configured, the game keeps everything in `localStorage`,
loads no cloud code and makes no request outside its own data files. These three steps in the
[Supabase Dashboard](https://supabase.com/dashboard) turn on guest / Google / Email + Password accounts, cloud saves, the
Daily / Weekly / Monthly leaderboards and the v2 telemetry. The free plan is enough.

Before you start: create a project (Dashboard → **New project**), pick a region close to your players and keep the
database password somewhere safe (the game never needs it).

---

## Step 1 — Run the SQL

1. Dashboard → your project → **SQL Editor** → **New query**.
2. Paste the whole file [`supabase/migrations/001_phase_4c.sql`](../supabase/migrations/001_phase_4c.sql) and press
   **Run**. It ends with "Success. No rows returned". Running it again later is safe (it keeps the data).
   Then do the same with [`supabase/migrations/002_phase_4b5c_blind_lock.sql`](../supabase/migrations/002_phase_4b5c_blind_lock.sql)
   (Phase 4B-5c, blind mode: a hand can now end with up to 8 errors on Easy / Medium and 7 on Hard; without it the
   server rejects those partial hands). Whenever 001 is run again, run 002 after it.
   Then run [`supabase/migrations/004_launch_epoch.sql`](../supabase/migrations/004_launch_epoch.sql) (it does not
   need 003): the public launch, **2026-12-21 = SixUp #1**. It moves
   `sixup_private.epoch_date()` to the launch day (a run's `record_json.dayNumber` must be its day under that
   calendar; runs dated before it are rejected) and lets the leaderboards count only days from the launch on.
   Pre-launch test rows are kept but never rank; to delete them, run the two commented statements at the end of
   the file by hand. Run 004 **before** the game with the new epoch goes live (an old server would reject launch-day
   uploads), and again whenever 001 is run again.
   Then run [`supabase/migrations/005_leaderboard_admin_badge.sql`](../supabase/migrations/005_leaderboard_admin_badge.sql)
   **after 004**: every leaderboard row gets `is_admin`, computed on the server from `sixup_private.admins` (see
   *Admin accounts* below; 005 creates that private table when 003 has not run, so the boards then simply have no
   admin), and the game draws an **ADMIN** pill next to that player's name. Nothing else changes: the same windows,
   launch filter, ranks, tie order, limit and grants as 004. It drops and re-creates the four leaderboard functions in
   one transaction (a function's result columns cannot be changed in place) and touches no table or row; running it
   again is safe. (Run 004 on its own after 005 and it stops with *cannot change return type of existing function*,
   changing nothing: run 001 first, or simply run 005 again.)
   Then do the **security packages 006 and 007** and **migration 008** below. The full order is **001 → 002 → 003 → 004 →
   005 → 006 → `daily_multipliers.sql` → 007 → 008**; whenever 001 is run again, run 002, 004, 005, 006, 007 and 008 after
   it, whenever 002 is run again, run 006 and 008 after it, and whenever 005 is run again, run 007 after it (001 and 002
   bring back the older `check_run()`, 001 also the open DELETE policies and the old second-shield rule of the score, 001
   and 005 the leaderboards without the 48-hour window; the multiplier table keeps its rows).
3. **Security package 006** — three steps, in this order, each in its own **New query**:

   **a. Pre-check** (only reads). Every row must say `ok = true`:

   ```sql
   with c (n, check_name, found, expected) as (
     select 1, 'Migrations 001 to 005 have run (4 signs)',
            (to_regprocedure('sixup_private.max_errors(text)') is not null)::int
            + (to_regprocedure('public.is_admin()') is not null)::int
            + (sixup_private.epoch_date() = date '2026-12-21')::int
            + (exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.get_leaderboard_daily(date, integer)')
                         and 'is_admin' = any (p.proargnames)))::int, 4
     union all
     select 2, 'Telemetry snapshots over 4 KB',
            (select count(*)::int from public.telemetry_v2 where pg_column_size(snapshot_at_error2) > 4096), 0
     union all
     select 3, 'Nicknames with a forbidden character',
            (select count(*)::int from public.profiles
             where display_name ~ '[<>\u00A0\u00AD\u034F\u061C\u115F\u1160\u1680\u17B4\u17B5\u180B-\u180F\u2000-\u200F\u2028-\u202F\u205F-\u206F\u2800\u3000\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF9-\uFFFB\U000E0000-\U000E0FFF]'), 0
   )
   select check_name, found, expected, found = expected as ok from c order by n;
   ```

   If row 2 or 3 is not `ok`, clean those rows first, or 006 stops and changes nothing:
   `update public.telemetry_v2 set snapshot_at_error2 = null where pg_column_size(snapshot_at_error2) > 4096;` and
   `update public.profiles set display_name = null where …` with the condition of row 3 (the player then shows as
   `Player XXXX`).

   **b. The migration**:
   [`supabase/migrations/006_security_hardening.sql`](../supabase/migrations/006_security_hardening.sql). It ends with
   "Success. No rows returned". One transaction, safe to run again, no row changed; it needs no new game version.

   **c. The multiplier data**: [`supabase/data/daily_multipliers.sql`](../supabase/data/daily_multipliers.sql) (730 days ×
   3 levels, generated by `node scripts/build_daily_multipliers.mjs`). Its result must show `total_rows` 2190 or more,
   `first_day` 2026-12-21 and `runs_off_table` **0**. Another number there means runs stored before 006 with a
   multiplier that was not the day's; this rescores them with the real one:

   ```sql
   update public.daily_runs r set max_multiplier = d.max_multiplier
   from sixup_private.daily_multipliers d
   where d.puzzle_date = r.puzzle_date and d.mode = r.mode and r.max_multiplier <> d.max_multiplier;
   ```

   **Run step c again, soon, whenever that file changes**: after every **Enrich fame** run that changed the pool (its
   job summary says so) and before the last day of the table (`last_day`; extend it with `DEFAULT_DAYS` in the
   script). Only days after today change; past days and today keep the multiplier they were played with. A day
   without a row never blocks a score: the server then checks only the level's range, as before 006.

   To take 006 back quickly, run 002 again: `check_run()` then ignores the table. The other limits can stay.
4. **Security package 007, the 48-hour leaderboard window** — three steps, each in its own **New query**:

   **a. Pre-check** (only reads). Row 1 must say `ok = true`:

   ```sql
   with c (n, check_name, found, expected) as (
     select 1, 'Migrations 001 to 006 have run (4 signs)',
            (to_regclass('sixup_private.daily_multipliers') is not null)::int
            + (sixup_private.epoch_date() = date '2026-12-21')::int
            + (exists (select 1 from pg_policies where tablename = 'daily_runs' and policyname = 'daily_runs_delete_guest'))::int
            + (exists (select 1 from pg_proc p where p.oid = to_regprocedure('sixup_private.leaderboard(date, date, integer, integer)')
                         and 'is_admin' = any (p.proargnames)))::int, 4
     union all
     select 2, 'Stored runs that leave the leaderboards',
            (select count(*)::int from public.daily_runs r
             where r.created_at >= ((r.puzzle_date + 1)::timestamp at time zone 'utc') + interval '48 hours'), 0
   )
   select check_name, found, expected, found = expected as ok from c order by n;
   ```

   Row 2 is only for your information: that many runs reached the server too late (or were handed over by a guest too
   late, before 007 kept their time). They are not deleted, they become personal results. Before 2026-12-24 00:00 UTC it
   is always 0, so running 007 by then costs no player a place.

   **b. The migration**:
   [`supabase/migrations/007_leaderboard_window.sql`](../supabase/migrations/007_leaderboard_window.sql). It ends with
   "Success. No rows returned". One transaction, safe to run again, no row changed; it needs no new game version.

   **c. Check** (only reads). Every row must say `ok = true`:

   ```sql
   with c (n, check_name, found, expected) as (
     select 1, 'The leaderboards have the 48-hour window',
            (pg_get_functiondef('sixup_private.leaderboard(date, date, integer, integer)'::regprocedure) like '%48 hours%')::int, 1
     union all
     select 2, 'Triggers on daily_runs',
            (select count(*)::int from pg_trigger where tgrelid = 'public.daily_runs'::regclass and tgenabled = 'O'
               and tgname in ('daily_runs_check', 'daily_runs_released', 'daily_runs_restore_time')), 3
     union all
     select 3, 'Client roles that can read released_runs',
            has_table_privilege('anon', 'sixup_private.released_runs', 'select')::int
            + has_table_privilege('authenticated', 'sixup_private.released_runs', 'select')::int, 0
     union all
     select 4, 'released_runs has row level security',
            (select relrowsecurity::int from pg_class where oid = 'sixup_private.released_runs'::regclass), 1
     union all
     select 5, '006 is still in place (date rule and real multiplier)',
            (select (position('puzzle_date % is outside the played days' in prosrc) > 0)::int
                    + (position('daily_multipliers' in prosrc) > 0)::int
             from pg_proc where oid = 'sixup_private.check_run()'::regprocedure), 2
   )
   select check_name, found, expected, found = expected as ok from c order by n;
   ```

   **To take 007 back**, run [`005_leaderboard_admin_badge.sql`](../supabase/migrations/005_leaderboard_admin_badge.sql)
   again: the leaderboards count every stored run again, at once and with no row lost. The rest of 007 only remembers
   upload times and can stay; to stop that too:

   ```sql
   drop trigger if exists daily_runs_restore_time on public.daily_runs;
   drop trigger if exists daily_runs_released on public.daily_runs;
   ```
5. **Migration 008, one multiplier rule for every level (v2.9.0)** — run it right when the v2.9.0 pull request is merged
   to `main`, so that the game and the leaderboards show the same scores. A few minutes between the two do no harm in
   either order: the server scores every upload itself, and the game computes the scores it shows itself. Until v2.8.1 a
   2nd broken shield (Easy / Medium) set the multiplier to ×1.00; now only the base score decides (above 400: the
   multiplier bonus), and the runs stored under the old rule get their new score. Three steps, each in its own **New
   query**:

   **a. Preview** (only reads). Every run that will change, with its old and its new score; no other run is touched, and
   no score goes down. After the migration the same query lists 0 rows:

   ```sql
   select r.puzzle_date, r.mode, left(r.user_id::text, 8) as player, r.errors, r.base_score,
          m.max_multiplier, r.tool_tax_pct,
          r.effective_multiplier as old_multiplier, (s.shown_pct / 100.0)::numeric(6,2) as new_multiplier,
          r.final_score as old_score, f.final_score as new_score, f.final_score - r.final_score as gain
   from public.daily_runs r
   left join sixup_private.daily_multipliers d on d.puzzle_date = r.puzzle_date and d.mode = r.mode
   cross join lateral (select coalesce(d.max_multiplier, r.max_multiplier) as max_multiplier) m
   cross join lateral (select 100 + ((round(m.max_multiplier * 100)::int - 100) * (r.base_score - 400) + 300) / 600 as eff_pct) e
   cross join lateral (select (e.eff_pct * (100 - r.tool_tax_pct) + 50) / 100 as shown_pct) s
   cross join lateral (select (r.base_score * s.shown_pct + 50) / 100 as final_score) f
   where r.scoring_version = 2 and r.mode in ('easy', 'medium') and r.errors >= 2 and r.base_score > 400
     and r.puzzle_date between sixup_private.epoch_date() and sixup_private.utc_today()
     and (r.effective_multiplier, r.final_score) is distinct from (s.shown_pct / 100.0, f.final_score)
   order by r.puzzle_date, r.mode, r.final_score desc;
   ```

   **b. The migration**:
   [`supabase/migrations/008_remove_second_shield_penalty.sql`](../supabase/migrations/008_remove_second_shield_penalty.sql).
   It ends with "Success. No rows returned". One transaction, safe to run again (a second run changes 0 rows). It needs
   001 to 006; 007 may run before or after it.

   **c. Check** (only reads). Every row must say `ok = true`:

   ```sql
   with c (n, check_name, found, expected) as (
     select 1, 'Medium x1.65, 757 points, 2 errors (won): x1.39',
            (select final_score from sixup_private.score_v2('medium', 757, 2, 1.65, 0)), 1052
     union all
     select 2, 'Medium x1.65, 663 points, partial: x1.28',
            (select final_score from sixup_private.score_v2('medium', 663, 4, 1.65, 0)), 849
     union all
     select 3, 'Medium x1.65, 343 points, partial: x1.00',
            (select final_score from sixup_private.score_v2('medium', 343, 4, 1.65, 0)), 343
     union all
     select 4, 'Stored runs since the launch with another score than the rule gives',
            (select count(*)::int from public.daily_runs r
             cross join lateral sixup_private.score_v2(r.mode, r.base_score, r.errors, r.max_multiplier, r.tool_tax_pct) s
             where r.puzzle_date >= sixup_private.epoch_date()
               and (r.effective_multiplier, r.final_score) is distinct from (s.shown_pct / 100.0, s.final_score)), 0
     union all
     select 5, 'Client roles that can call score_v2()',
            has_function_privilege('anon', 'sixup_private.score_v2(text, integer, integer, numeric, integer)', 'execute')::int
            + has_function_privilege('authenticated', 'sixup_private.score_v2(text, integer, integer, numeric, integer)', 'execute')::int, 0
   )
   select check_name, found, expected, found = expected as ok from c order by n;
   ```

   Not touched: `created_at` (so the 48-hour window and the order of a tie stay), `record_json` (the player's own copy;
   no score is read from it) and `telemetry_v2` (what the game reported on that day; the export scores it again).

   **To take 008 back** — only together with a game version that has the old rule — run 001, 002, 004, 005, 006 and 007
   again and let the server score those runs once more:

   ```sql
   update public.daily_runs set errors = errors
   where mode in ('easy', 'medium') and errors >= 2 and base_score > 400 and puzzle_date >= sixup_private.epoch_date();
   ```
6. Check:
   - **Table Editor** shows `profiles`, `daily_runs` and `telemetry_v2`, each marked **RLS enabled**;
   - **Database → Functions** shows `get_leaderboard_daily`, `get_leaderboard_weekly` and `get_leaderboard_monthly`
     (the helpers live in the private schema `sixup_private`, which the API does not expose);
   - after 005, `select * from public.get_leaderboard_daily(current_date, 5);` lists the columns `rank`,
     `display_name`, `score`, `is_me`, `is_admin`;
   - after 006, `select policyname from pg_policies where schemaname = 'public' and cmd = 'DELETE';` lists exactly
     `daily_runs_delete_guest` and `telemetry_v2_delete_guest`.

To try a change of the SQL first, run [`supabase/tests/007_leaderboard_window.sql`](../supabase/tests/007_leaderboard_window.sql)
and [`supabase/tests/008_remove_second_shield_penalty.sql`](../supabase/tests/008_remove_second_shield_penalty.sql) with
`psql`, each on its own empty local Postgres database (never on Supabase; their headers have the commands): they run the
migrations, play the cases of 007 and 008 and check that 006 still holds.

What the SQL guarantees:

| Rule | How |
|---|---|
| A player reads and writes only their own rows | RLS on all three tables, policies `… = (select auth.uid())`; no access for `anon` |
| A score is never trusted | A trigger recomputes `final_score` and `effective_multiplier` of every run from `base_score`, `errors`, `max_multiplier` and `tool_tax_pct` with the exact v2 integer rules (the multiplier bonus above 400 points, since 008 whatever the number of broken shields; tax 10 / 7 / 4 %), and rejects impossible runs: a future date, a base score outside its band, a multiplier off its level's grid, a tax without tools, a record of another day or level. Since 006 it also replaces `max_multiplier` with the day's real one (`sixup_private.daily_multipliers`); it corrects and never rejects for that, because the client drops a rejected upload for good. It cannot prove that a hand was really played: a made-up base score inside its band still passes, now capped at the day's real maximum |
| One result per player, day and level | `unique (user_id, puzzle_date, mode)`; the client sends with "ignore duplicates", so the first result is kept. No player may UPDATE a run, and since 006 only a guest session may DELETE its own rows (the hand-over to an existing account needs it); for a Google / email account a DELETE matches 0 rows |
| Late results stay personal | Since 007 a leaderboard counts a run only when it reached the server within 48 hours after its puzzle day (day D ends at 00:00 UTC of D + 1, so before 00:00 UTC of D + 3), by the server's own `created_at`. A later run is stored and comes back to the player like any other (Archive, Stats, streaks). When a guest moves to an existing account, the private table `sixup_private.released_runs` gives each run its first upload time back, once and only for the same result; it holds the guest's id, the day, the level, two times and a hash, and an unused entry ends after 30 days |
| Stored text and JSON stay small and visible | Size limits on every JSON column (006: `snapshot_at_error2` at most 4 KB); nicknames of 2–20 characters without `<`, `>`, control, invisible or direction-changing characters (006; the game's own list is stricter) |
| Leaderboards show nothing private | `SECURITY DEFINER` functions return only `rank`, `display_name`, `score`, `is_me` and (005) `is_admin`, computed from the private `sixup_private.admins`; a player without a nickname shows as `Player XXXX` (4 hex digits of a hash) |

The leaderboards: **Daily** = a player's best final score of the day (`MAX` over their levels); **Weekly** = the sum
of their best **5** day scores in the last 7 days; **Monthly** = the sum of their best **20** day scores in the last
30 days. Ties share a rank. The top 50 rows are returned, plus the caller's own row when it is lower. Since 007 only
runs that reached the server within 48 hours after their puzzle day count.

## Step 2 — Turn on Anonymous, Google and Email + Password sign-in

1. **Authentication → Sign In / Providers** (called *Providers* in older dashboards):
   - turn on **Allow anonymous sign-ins** (players start as guests with zero friction);
   - turn on **Allow manual linking** (a guest who taps *Continue with Google* keeps the same account and scores).
2. **Google** provider → **Enable**. It needs an OAuth client from the
   [Google Cloud Console](https://console.cloud.google.com/apis/credentials):
   - *Create credentials → OAuth client ID → Web application*;
   - **Authorized redirect URI**: the *Callback URL* the Supabase Google panel shows
     (`https://<project-ref>.supabase.co/auth/v1/callback`);
   - paste the **Client ID** and **Client secret** into the Supabase Google panel and save. (The OAuth consent screen
     needs an app name and a support e-mail; the scopes `email`, `profile` and `openid` are enough.)
3. **Authentication → URL Configuration**:
   - **Site URL**: `https://nexxus61.github.io/SixUp/`
   - **Redirect URLs**: add `https://nexxus61.github.io/SixUp/` (and, for local testing, e.g.
     `http://localhost:8000/`). The game sends players back to the folder it is served from.
4. Recommended: **Authentication → Rate Limits** keeps the default 30 anonymous sign-ins per hour per IP (a much lower
   limit locks out players who share one address, such as a school or a mobile network). Guests are created only
   when a player finishes a daily game (or saves a nickname), never for a visit.

   > **Do not turn on Attack Protection → CAPTCHA (Turnstile / hCaptcha).** The game has no CAPTCHA code and sends no
   > `captchaToken`, so Supabase would refuse every new guest, every email sign-up and sign-in and every password
   > reset: new players could not reach the leaderboard and email players could not sign in. It needs a client
   > release with the CAPTCHA widget first.

   **Leaked password protection** (in the Email provider's settings; Pro plan and above) is safe to turn on: the game already shows a refused password as a clear message.

### Email + Password

Players can also create an account with an email address and a password (**Settings → Account & Leaderboard →
Continue with Email**: *Sign In* / *Create Account*, *Forgot password?*). The game expects these settings:

1. **Authentication → Sign In / Providers → Email**:

   | Setting | Value | Why |
   |---|---|---|
   | **Enable Email provider** | On | Email + Password sign-in and sign-up |
   | **Confirm email** | **Off** | *Create Account* returns a session at once: the player is signed in immediately |
   | **Enable magic links and email OTP** | Off | The game only follows the password recovery link |
   | **Secure email change** / **Secure password change** / **Require current password when updating** | Off | *Set New Password* after a recovery link needs only the recovery session |
   | **Minimum password length** | **6** | The game checks the same minimum (`PASSWORD_MIN` in `src/cloud/auth.js`) before sending anything |
   | **Password requirements** | None | No character rules; a server refusal still shows a clear message |

   If **Confirm email** is ever turned on, the game keeps working: *Create Account* then says "check your inbox to
   confirm your email, then sign in" instead of signing the player in.
2. **Authentication → URL Configuration**: the same **Redirect URLs** as Google (step 2.3). The password reset email
   sends the player back to the folder the game is served from (`https://nexxus61.github.io/SixUp/`); an address
   missing from the list falls back to the **Site URL**.
3. **Authentication → Emails → Templates → Reset Password**: keep the default template (`{{ .ConfirmationURL }}`).
   Its link returns as `…/SixUp/#access_token=…&type=recovery`, which works in whatever browser opens the email.
   A custom template may use `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery` instead; the game handles
   both. A link that was already used or has expired returns with `error_code=otp_expired`: the game says so and
   asks for a new link. Keep **Email OTP Expiration** at the default 3600 seconds: the game recognises the player's own
   reset link for one hour (v2.8.1; a later one still works, after a question).
4. **Authentication → Emails → SMTP Settings**: Supabase's built-in email service is meant for testing — it only
   delivers to the project's team members and is strictly rate limited. For players to receive password reset
   emails, set up a custom SMTP server (any transactional email provider). Sign-up and sign-in send no email while
   **Confirm email** is off.
5. **Authentication → Rate Limits**: the defaults are fine. A limit reached returns HTTP 429; the game shows "Too many
   attempts. Wait a few minutes and try again, or continue with Google."

Security notes:

- Passwords never reach SixUp's tables or the game's storage: Supabase Auth keeps only a bcrypt hash. The game keeps
  the session tokens in `sixup:v1:cloud:session`, exactly like a Google session, and never logs an email or a password.
- An email account can never become an admin by itself: `public.is_admin()` (`003_admin_role.sql`) checks only
  `auth.uid()` against `sixup_private.admins`, never an email address (see *Admin accounts*).
- With **Confirm email** off, creating an account does not prove that the player owns the address. Grant admin rights
  only to an account you checked is yours (see *Admin accounts*), and turn **Confirm email** on if a confirmed address
  matters to you.

Optional clean-up of old guests that never uploaded a result (deleting an `auth.users` row deletes its runs, so keep
the `not exists`):

```sql
delete from auth.users u
where u.is_anonymous and u.created_at < now() - interval '30 days'
  and not exists (select 1 from public.daily_runs r where r.user_id = u.id);
```

## Step 3 — Add the project URL and anon key

1. **Project Settings → API** (or **Data API / API Keys**): copy the **Project URL** and the **anon** key (a
   `sb_publishable_…` key works too).
   **Never** use the `service_role` / `sb_secret_…` key in the game: the app refuses it, and it would bypass RLS.
2. Put both in [`src/cloud/config.js`](../src/cloud/config.js):

   ```js
   export const SUPABASE_URL = "https://<project-ref>.supabase.co";
   export const SUPABASE_ANON_KEY = "<anon or publishable key>";
   ```

   Both values are public by design (RLS protects the data), so they can be committed. For a local test without
   editing the file, add `<script>window.SIXUP_SUPABASE = { url: "…", anonKey: "…" };</script>` before the
   `./src/main.js` script tag of a local copy of `index.html` (do not commit that line).
3. Deploy (merge to `main`). Check on the live site: a 🏆 **Leaderboard** button appears in the top bar, Settings shows
   **Account & Leaderboard**, and after a finished daily level the row appears in **Table Editor → daily_runs**.

## Admin accounts (optional)

Designated accounts unlock the Sandbox / developer tools in the game without the 5-tap + admin-code gate. The game
never holds an admin e-mail or id: it asks the server `is_admin()` and the server answers only for the caller.
Once `005_leaderboard_admin_badge.sql` has run, the leaderboards also show an **ADMIN** pill next to an admin's
name: the server sets `is_admin` on each row from `sixup_private.admins` (still unreadable by every client role), so
neither a nickname nor any client value can make or hide the pill.

1. **SQL Editor → New query**: paste [`supabase/migrations/003_admin_role.sql`](../supabase/migrations/003_admin_role.sql)
   and press **Run** (after 001 and 002; running it again is safe and keeps the admins). It creates the private table
   `sixup_private.admins` (not exposed by the API; no client role can read or write it) and the function
   `public.is_admin()` (`SECURITY DEFINER`, callable by signed-in users only; a guest is never an admin).
2. The admin signs in once in the game (**Continue with Google**, or **Continue with Email**), so the account exists
   in `auth.users`.
3. **SQL Editor**: first check that the account is really the admin's (it was created by their own sign-in and
   lists only the sign-in methods they use — while **Confirm email** is off, anyone can create an email + password
   account for any address):

   ```sql
   select u.id, u.email, u.created_at, array_agg(i.provider order by i.created_at) as providers
   from auth.users u left join auth.identities i on i.user_id = u.id
   where lower(u.email) = lower('you@example.com') and not u.is_anonymous
   group by u.id;
   ```

   Then grant it, with the admin's e-mail (or `values ('<uuid>', 'owner')` with the id you checked):

   ```sql
   insert into sixup_private.admins (user_id, note)
   select id, 'owner'
   from auth.users
   where lower(email) = lower('you@example.com') and not is_anonymous
   on conflict (user_id) do nothing;
   ```

   Check with `select a.user_id, u.email, a.created_at, a.note from sixup_private.admins a join auth.users u on u.id = a.user_id;`.
   Remove an admin with `delete from sixup_private.admins where user_id = '<uuid>';` (deleting the user removes the row too).

In the game, a signed-in admin sees an **Admin** badge in **Settings → Account & Leaderboard** and an
**Open Sandbox** / **Sandbox Tools** row; 5 taps on the version line open the Sandbox at once, with no code. The answer
is cached on the device for that account only (`sixup:v1:cloud:admin`, so it also works offline) and is cleared at
**Sign Out**, when another account signs in, or when the server says no (checked again at most every 15 minutes while
the game syncs; reload to pick up a new admin at once). A Sandbox opened this way closes when the admin access ends.
Everyone else keeps the 5-tap + admin-code fallback (local / offline testing). The flag only opens local tools: the
Sandbox never writes saves or uploads anything, so nothing on the server depends on it.

---

## How the game uses it

- **Offline first.** A finished real Daily v2 hand is queued in `localStorage` (`sixup:v1:cloud:queue`) and sent when
  a connection is there; Settings shows `Offline · 1 score waiting to sync`. Practice, Sandbox, classic and v1 games
  never go up. A row the server rejects is dropped (and logged in the diagnostic log), never retried forever. A result
  that goes up more than 48 hours after its puzzle day is stored but does not rank (007).
- **A device clock ahead of UTC** (v2.8.1) deals a day the server has not reached yet, and the server refuses its date
  (`puzzle_date … is outside the played days`, code `23514`). That is the one refusal that does not drop the row: it
  stays in the queue (`cloud-job-early` in the log, `1 score waiting to sync` in Settings) and is sent when its UTC day
  starts: at the time the response's `Date` header shows, or after pauses of 15 minutes growing to 6 hours when the
  browser cannot read it. One refusal holds every row from that day on, so nothing is asked twice. The client knows
  this refusal by its message, so a new version of `check_run()` or of the telemetry trigger must keep the text.
- **First sign-in on a device.** Every local v2 result nobody has uploaded yet goes to the account, and the account's
  own results since the launch come back (v2.8.0, `src/cloud/hydration.js`): a new device or a fresh PWA install shows
  the played days, Archive, Stats, streaks and today's finished levels again (validated and rescored like any local
  result). The score recorded in the cloud is the official one, also when this device holds another score for that
  level. No new migration is needed: the `daily_runs_select_own` policy of 001 already lets players read their own rows.
- **Results that only the cloud has** are kept apart from the ones played on this device (`sixup:v1:cloud:runs`) and
  shown only while that same account is signed in. *Sign Out* or another account's sign-in removes them from the device;
  they come back with the account's next sign-in.
- **Shared device.** When another Google / email account signs in, the results the previous Google / email account played
  here are set aside with their saves and waiting uploads (`sixup:v1:cloud:stash`) and come back when that account signs
  in again. A guest's results are never set aside (see *Guest → Google*).
- **Guest → Google.** *Continue with Google* links Google to the guest account (same id, same scores). If that Google
  account already has SixUp scores, the guest's cloud rows are removed (by the guest session itself: the only one
  that may delete runs since 006) and its local results are uploaded to the Google account after the sign-in. Since 007
  these rows keep the time of the guest's first upload, so the weekly and monthly scores move along, also days later.
  *Sign Out* keeps the local history; a new guest never re-uploads it.
- **Email + Password.** *Create Account* (`POST /auth/v1/signup`) and *Sign In* (`POST /auth/v1/token?grant_type=password`)
  check the address and the 6-character minimum first, then keep the returned session exactly like a Google one
  (same storage, same account view, nickname, sync line, leaderboard name and Sign Out) and run a sync round
  (upload, pull, profile, `is_admin()`). A guest of the device is handed over as in the Google case: its cloud rows
  are removed, its local results go up to the email account, and a new account also takes over its nickname.
  Access tokens refresh the same way for both kinds of account, and *Sign Out* ends either session.
- **Forgot password?** sends `POST /auth/v1/recover` with `redirect_to` = the game's folder (the same address as the
  Google sign-in). The email's link signs the player in on return and opens **Set New Password**
  (`PUT /auth/v1/user`); the tokens are taken off the address bar with `history.replaceState` before anything else
  reads them (a `?lang=` link is handled first, a Google `?code=` return is untouched), and the Service Worker never
  answers those URLs. "Not now" keeps the player signed in; Settings shows *Set your new password* for one hour.
- **Links ask first** (v2.8.1). A link with a session of its own (`#access_token=…`, `?token_hash=…`) can come from
  anybody, so it never switches the account or moves a guest's results by itself. The game checks it, then asks **Sign
  in with this link?** with the account's address and what would change. *Cancel* (or closing the question) keeps the
  session and the results; the link's session is dropped and signed out. There is no question when the account is
  signed in already, or when a guest or signed-out player asked for that address's reset on the same device in the last
  hour (`sixup:v1:cloud:reset`). A reset link opened in another browser (for example Safari instead of the Home Screen
  app) therefore shows it once. Google returns (`?code=…`) need the PKCE verifier of the browser that started them and
  are never asked about; the move to an existing Google account also needs a link started there.
- **Errors** reach the player as short messages in their language (invalid email, password shorter than 6
  characters, wrong email or password, email already registered → sign in or continue with Google, too many attempts
  (429) → wait or continue with Google, offline, or a generic "Something went wrong"), never as raw server text.
- **Telemetry.** Each v2 hand also writes a `telemetry_v2` row (errors, shields, `k`, the snapshot at the 2nd error,
  `mV1`, `shadowScoreV1`, the untaxed v2 final, tools and what they showed). Export it for the ΔM / C* calibration
  (docs/game-rules.md §7, §11) with:

  ```bash
  SUPABASE_URL=https://<project-ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=… EXPORT_SALT=… \
    python scripts/export_telemetry.py --source supabase --out-dir telemetry-export/
  ```

  Reading every player's rows needs the service role key: keep it in your shell or a secret store, never in the
  repository. The export replaces user ids with salted pseudonyms and only *reports* ΔM and C*; changing a range or
  a tax stays an explicit decision.

## Troubleshooting

| Symptom | Fix |
|---|---|
| No 🏆 button | `src/cloud/config.js` is empty or invalid (the diagnostic log has `cloud {"enabled":false,"reason":…}`) |
| "Google sign-in didn't finish" | The site URL is missing from **Redirect URLs**, or the Google client's redirect URI is not the Supabase callback |
| Google sign-in works but the guest is not linked | **Allow manual linking** is off |
| Scores stay "waiting to sync" | **Allow anonymous sign-ins** is off, or the SQL of step 1 has not run |
| `cloud-job-dropped` with code `23514` in the log | The server refused an impossible run (see the table in step 1) |
| `cloud-job-early` in the log, a score stays "waiting to sync" | The device's clock is ahead of UTC: the score goes up when its day starts (v2.8.1); set the device's date and time to automatic |
| "Sign in with this link?" after a reset email | The link was opened in a browser that did not ask for it, or more than an hour later: **Sign In** if the account is the player's own |
| A 2-error win or a partial hand on Easy / Medium scores more in the game than on the leaderboards | `008_remove_second_shield_penalty.sql` has not run, or 001 ran again after it (run the files of the order in step 1 again). The other way round, the player's app is still v2.8.1 or older: one tap on **Update** |
| A finished day is in the Archive and Stats but not on the leaderboards | Its result reached the server more than 48 hours after the puzzle day (the device was offline): it stays a personal result (007) |
| A guest's weekly or monthly score is gone after moving to an account | The triggers of 007 are missing: run the check of step 1.4 c, then 007 again |
| 006 stops with `check constraint … is violated by some row` | A stored row breaks a new limit and nothing was changed: run the pre-check of step 1.3 and clean that row first |
| Guests, email sign-in and password reset all fail with `captcha_failed` | **Attack Protection → CAPTCHA** is on; turn it off (step 2.4) |
| No **Admin** badge for an admin | `003_admin_role.sql` has not run (`cloud-admin-check-failed` in the log), the account is a guest, or its row is missing from `sixup_private.admins` |
| No **ADMIN** pill on the leaderboard for an admin | `005_leaderboard_admin_badge.sql` has not run (or 001 ran again after it without 005), or the admin's row is missing from `sixup_private.admins`; the pill follows the account, not the nickname |
| "Email sign-in isn't available right now" | **Enable Email provider** is off (or sign-ups are disabled) |
| The password reset email never arrives | No custom SMTP: the built-in service only delivers to team members (step 2, *Email + Password* 4) |
| "This reset link is invalid or has expired" | The link was already used or is too old; request a new one. Check the game's URL is in **Redirect URLs** |
| "Too many attempts…" | A rate limit of **Authentication → Rate Limits** was reached (HTTP 429); wait, or raise the limit |
