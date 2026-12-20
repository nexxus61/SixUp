-- SixUp — account-based admin role (run after 001_phase_4c.sql and 002_phase_4b5c_blind_lock.sql).
--
-- Designated accounts unlock the Sandbox / developer tools in the game without the 5-tap + admin-code gate.
-- * sixup_private.admins lists them. The schema is not exposed by the Data API (PostgREST) and nobody but the
--   owner (the SQL Editor / service role) can read or write it: a player can neither see who is an admin nor add
--   themselves.
-- * public.is_admin() is the one question the game asks: true only for a signed-in, non-anonymous caller whose
--   auth.uid() is in that table. It reveals nothing about anyone else. Only the role `authenticated` may call it.
-- * Grant an admin in the SQL Editor (docs/supabase-setup.md, "Admin accounts"); the game never holds an e-mail or id.
-- Idempotent: running it again keeps the admins already listed.

create schema if not exists sixup_private;
revoke all on schema sixup_private from public;

create table if not exists sixup_private.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  note text
);

revoke all on table sixup_private.admins from public;
revoke all on table sixup_private.admins from anon;
revoke all on table sixup_private.admins from authenticated;

-- Row level security as a second lock: even if the schema were ever exposed, no policy lets a client role in.
alter table sixup_private.admins enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
     and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
     and exists (select 1 from sixup_private.admins a where a.user_id = auth.uid());
$$;

comment on function public.is_admin() is
  'SixUp: true when the signed-in, non-anonymous caller is listed in sixup_private.admins.';

revoke all on function public.is_admin() from public;
revoke all on function public.is_admin() from anon;
grant execute on function public.is_admin() to authenticated;
