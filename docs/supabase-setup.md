# Supabase setup (Phase 4C-1)

SixUp runs without any server: until a Supabase project is configured, the game keeps everything in `localStorage`,
loads no cloud code and makes no request outside its own data files. These three steps in the
[Supabase Dashboard](https://supabase.com/dashboard) turn on guest / Google accounts, cloud saves, the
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
3. Check:
   - **Table Editor** shows `profiles`, `daily_runs` and `telemetry_v2`, each marked **RLS enabled**;
   - **Database → Functions** shows `get_leaderboard_daily`, `get_leaderboard_weekly` and `get_leaderboard_monthly`
     (the helpers live in the private schema `sixup_private`, which the API does not expose).

What the SQL guarantees:

| Rule | How |
|---|---|
| A player reads and writes only their own rows | RLS on all three tables, policies `… = (select auth.uid())`; no access for `anon` |
| A score is never trusted | A trigger recomputes `final_score` and `effective_multiplier` of every run from `base_score`, `errors`, `max_multiplier` and `tool_tax_pct` with the exact v2 integer rules (400 threshold, shields 2 / 2 / 1, tax 10 / 7 / 4 %), and rejects impossible runs: a future date, a base score outside its band, a multiplier off its level's grid, a tax without tools, a record of another day or level |
| One result per player, day and level | `unique (user_id, puzzle_date, mode)`; the client sends with "ignore duplicates", so the first result is kept |
| Leaderboards show nothing private | `SECURITY DEFINER` functions return only `rank`, `display_name`, `score`, `is_me`; a player without a nickname shows as `Player XXXX` (4 hex digits of a hash) |

The leaderboards: **Daily** = a player's best final score of the day (`MAX` over their levels); **Weekly** = the sum
of their best **5** day scores in the last 7 days; **Monthly** = the sum of their best **20** day scores in the last
30 days. Ties share a rank. The top 50 rows are returned, plus the caller's own row when it is lower.

## Step 2 — Turn on Anonymous and Google sign-in

1. **Authentication → Sign In / Providers** (called *Providers* in older dashboards):
   - turn on **Allow anonymous sign-ins** (players start as guests with zero friction);
   - turn on **Allow manual linking** (a guest who taps *Sign in with Google* keeps the same account and scores).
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
4. Recommended: **Authentication → Rate Limits** keeps the default 30 anonymous sign-ins per hour per IP; enable
   **Attack Protection → CAPTCHA** if guest accounts are abused. Guests are created only when a player finishes a
   daily game (or saves a nickname), never for a visit.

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

1. **SQL Editor → New query**: paste [`supabase/migrations/003_admin_role.sql`](../supabase/migrations/003_admin_role.sql)
   and press **Run** (after 001 and 002; running it again is safe and keeps the admins). It creates the private table
   `sixup_private.admins` (not exposed by the API; no client role can read or write it) and the function
   `public.is_admin()` (`SECURITY DEFINER`, callable by signed-in users only; a guest is never an admin).
2. The admin signs in once in the game with **Sign in with Google**, so the account exists in `auth.users`.
3. **SQL Editor**, with the admin's e-mail:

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
  never go up. A row the server rejects is dropped (and logged in the diagnostic log), never retried forever.
- **First sign-in on a device.** Every local v2 result nobody has uploaded yet goes to the account. Results of the
  account come back into the local history, so Stats on a new device show them (validated and rescored like any
  local result).
- **Guest → Google.** *Sign in with Google* links Google to the guest account (same id, same scores). If that Google
  account already has SixUp scores, the guest's cloud rows are removed and its local results are uploaded to the
  Google account after the sign-in. *Sign Out* keeps the local history; a new guest never re-uploads it.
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
| No **Admin** badge for an admin | `003_admin_role.sql` has not run (`cloud-admin-check-failed` in the log), the account is a guest, or its row is missing from `sixup_private.admins` |
