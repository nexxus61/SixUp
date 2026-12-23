// SixUp — security package 007: supabase/migrations/007_leaderboard_window.sql. The leaderboards count only runs that
// reached the server within 48 hours after their puzzle day, and a guest's runs keep their first upload time when they
// move to an account. No network and no database here: the SQL is checked as text and the hand-over with the real
// client modules on an in-memory fake Supabase. supabase/tests/007_leaderboard_window.sql runs the SQL on Postgres.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { createGameState, lockSlot, selectDailyPuzzleSpec, swapSlots } from "../src/engine/index.js";
import { createDayPuzzles } from "../src/data/loader.js";
import { createLocalStore, createMemoryStorage, summarizeFinishedState } from "../src/storage/localStore.js";
import { base64Url, createSupabaseClient } from "../src/cloud/supabaseClient.js";
import { createCloudSync } from "../src/cloud/sync.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const SQL007 = read("supabase/migrations/007_leaderboard_window.sql");
const SQL005 = read("supabase/migrations/005_leaderboard_admin_badge.sql");
const DB_TEST = read("supabase/tests/007_leaderboard_window.sql");
const SETUP = read("docs/supabase-setup.md");
const statements = (sql) => sql.replace(/^\s*--.*$/gm, "");
const functionOf = (sql, name) => {
  const start = sql.indexOf(`create or replace function ${name}(`);
  assert.ok(start >= 0, name);
  return sql.slice(start, sql.indexOf("$$;", start) + 3);
};
const WINDOW = "      and r.created_at < ((r.puzzle_date + 1)::timestamp at time zone 'utc') + interval '48 hours'\n";

// ---------------------------------------------------------------------------------------------------------------
// 1. The migration
// ---------------------------------------------------------------------------------------------------------------
test("007 SQL: one transaction that first checks 001–006, touches no stored row and opens nothing", () => {
  const sql = statements(SQL007);
  assert.match(sql, /^\s*begin;/);
  assert.match(sql, /commit;\s*$/);
  assert.equal((sql.match(/^(begin|commit);$/gm) ?? []).length, 2);
  const guard = sql.indexOf("raise exception 'SixUp 007: run the migrations 001 to 006 first");
  assert.ok(guard > 0 && guard < sql.indexOf("create table"), "the guard runs before any change");
  for (const sign of ["to_regclass('sixup_private.daily_multipliers') is null", "daily_runs_delete_guest", "'is_admin' = any (p.proargnames)"]) {
    assert.ok(sql.indexOf(sign) > 0 && sql.indexOf(sign) < guard, sign);
  }
  assert.doesNotMatch(sql, /\bgrant\b|create policy|drop policy|disable/i, "no new right");
  assert.doesNotMatch(sql, /truncate|drop table|drop function|update public\.|alter table public\./i);
  assert.deepEqual([...new Set(sql.match(/delete from [\w.]+/g))], ["delete from sixup_private.released_runs"], "only its own table");
  assert.doesNotMatch(sql, /[\w.]+@[\w.]+|[0-9a-f]{8}-[0-9a-f]{4}-/i, "no e-mail or id");
  assert.ok(sql.indexOf("revoke all on all functions in schema sixup_private from public, anon, authenticated;")
    > sql.lastIndexOf("create or replace function"), "after the last function");
});

test("007 SQL: check_run() stays the one of 006, with the refusal the client waits for", () => {
  assert.doesNotMatch(statements(SQL007), /check_run|check_telemetry|utc_today|errcode/);
  const last = readdirSync(join(ROOT, "supabase/migrations")).sort()
    .filter((file) => read(`supabase/migrations/${file}`).includes("create or replace function sixup_private.check_run()")).at(-1);
  assert.equal(last, "006_security_hardening.sql", "a newer check_run() must keep the date rule, its text and the multiplier lookup");
});

test("007 SQL: the leaderboard is the 005 function plus the 48-hour line, for all three boards", () => {
  const body = functionOf(SQL007, "sixup_private.leaderboard");
  assert.equal(body.split(WINDOW).length, 2, "once");
  assert.equal(body.replace(WINDOW, ""), functionOf(SQL005, "sixup_private.leaderboard"), "otherwise identical to 005");
  assert.ok(body.indexOf(WINDOW) < body.indexOf("group by r.user_id"), "late runs are left out before the day's best is taken");
  for (const kind of ["daily", "weekly", "monthly"]) {
    assert.match(functionOf(SQL005, `public.get_leaderboard_${kind}`), /select \* from sixup_private\.leaderboard\(/, kind);
    assert.doesNotMatch(statements(SQL007), new RegExp(`get_leaderboard_${kind}`), `${kind}: not re-created`);
  }
  // the last migration that defines the board has the window
  const last = readdirSync(join(ROOT, "supabase/migrations")).sort()
    .map((file) => read(`supabase/migrations/${file}`)).filter((sql) => sql.includes("function sixup_private.leaderboard(p_from")).at(-1);
  assert.ok(functionOf(last, "sixup_private.leaderboard").includes(WINDOW));
});

test("007 SQL: released_runs is private, bounded and goes with the guest", () => {
  const sql = statements(SQL007);
  const table = /create table if not exists sixup_private\.released_runs \(([\s\S]+?)\n\);/.exec(sql)[1];
  assert.match(table, /guest_id uuid not null references auth\.users \(id\) on delete cascade/);
  assert.match(table, /primary key \(guest_id, puzzle_date, mode\)/);
  assert.deepEqual([...table.matchAll(/^ {2}(\w+) (?!key)/gm)].map((m) => m[1]),
    ["guest_id", "puzzle_date", "mode", "fingerprint", "created_at", "released_at"], "no score, record or account id");
  assert.ok(sql.includes("alter table sixup_private.released_runs enable row level security;"));
  for (const role of ["public", "anon", "authenticated"]) {
    assert.ok(sql.includes(`revoke all on table sixup_private.released_runs from ${role};`), role);
  }
});

test("007 SQL: only a guest session's own delete is remembered; the time comes back once, after check_run()", () => {
  const keep = functionOf(SQL007, "sixup_private.keep_released_runs");
  assert.match(keep, /if auth\.uid\(\) is null or not coalesce\(\(auth\.jwt\(\) ->> 'is_anonymous'\)::boolean, false\) then\s+return null;/);
  assert.match(keep, /where g\.user_id = auth\.uid\(\) and f\.fingerprint is not null/);
  assert.match(keep, /on conflict \(guest_id, puzzle_date, mode\) do update/);
  const restore = functionOf(SQL007, "sixup_private.restore_run_time");
  assert.match(restore, /limit 1\)\s+returning r\.created_at into v_first;/, "read by deleting it");
  assert.match(restore, /if v_first is not null then\s+new\.created_at := v_first;\s+end if;\s+return new;/);
  assert.equal((restore.match(/new\.\w+ :=/g) ?? []).length, 1, "nothing but the time");
  assert.match(restore, /released_at < pg_catalog\.now\(\) - interval '30 days'/);
  assert.doesNotMatch(keep + restore, /raise exception/, "an upload or a delete is never refused");
  for (const body of [keep, restore]) assert.match(body, /security definer set search_path = ''/);

  const sql = statements(SQL007);
  assert.match(sql, /create trigger daily_runs_released after delete on public\.daily_runs\s+referencing old table as gone\s+for each statement/);
  assert.match(sql, /create trigger daily_runs_restore_time before insert on public\.daily_runs\s+for each row/);
  for (const name of ["daily_runs_released", "daily_runs_restore_time"]) {
    assert.ok(sql.indexOf(`drop trigger if exists ${name} on`) < sql.indexOf(`create trigger ${name} `), `${name}: can run again`);
  }
  // Postgres fires them in this order; check_run() writes created_at := now()
  assert.match(read("supabase/migrations/001_phase_4c.sql"), /create trigger daily_runs_check before insert or update on public\.daily_runs/);
  assert.deepEqual(["daily_runs_restore_time", "daily_runs_check"].sort(), ["daily_runs_check", "daily_runs_restore_time"]);
});

// ---------------------------------------------------------------------------------------------------------------
// 2. The client's side of the hand-over (src/cloud/sync.js), unchanged by 007
// ---------------------------------------------------------------------------------------------------------------
/** What run_fingerprint() hashes, read from the migration: the row's columns, then the record's fields. */
function fingerprintOf(row) {
  const body = functionOf(SQL007, "sixup_private.run_fingerprint");
  const hashed = /concat_ws\('\|', ([^)]+)\)/.exec(body)[1].split(",").map((part) => part.trim());
  assert.deepEqual(hashed, ["p_base", "p_errors", "p_tool_tax_pct", "p_tools_count", "p_record ->> 'finishedAtMs'", "p_record ->> 'elapsedMs'"]);
  assert.match(body, /jsonb_typeof\(p_record -> 'finishedAtMs'\) = 'number'/);
  assert.ok(Number.isInteger(row.record_json.finishedAtMs) && Number.isInteger(row.record_json.elapsedMs), "a real hand always has both");
  return [row.puzzle_date, row.mode, row.base_score, row.errors, row.tool_tax_pct, row.tools_count,
          row.record_json.finishedAtMs, row.record_json.elapsedMs].join("|");
}

const manifest = JSON.parse(read("data/manifest.json"));
const categories = new Map(manifest.categories.map((c) => [c.id, JSON.parse(read(c.file))]));
const T0 = Date.parse("2026-12-22T12:00:00Z");

function recordHand(store, day, level, { wrong = 0 } = {}) {
  const spec = selectDailyPuzzleSpec(manifest, day);
  const puzzle = createDayPuzzles({ spec, category: categories.get(spec.categoryId) }).puzzleFor(level);
  let state = createGameState(puzzle, { startedAtMs: T0, mode: "daily" });
  if (wrong) state = lockSlot(state, state.slots.findIndex((s, i) => s.cardId !== puzzle.solutionIds[i]), T0 + 2000).state;
  while (state.status === "playing") {
    const open = state.slots.findIndex((s) => s.lockState === "unlocked");
    const at = state.slots.findIndex((s) => s.cardId === puzzle.solutionIds[open]);
    if (at !== open) state = swapSlots(state, open, at);
    state = lockSlot(state, open, T0 + 21_345).state;
  }
  const { score, baseScore, ...summary } = summarizeFinishedState(state);
  assert.equal(store.recordDailyResult({ ...summary, dayNumber: day, categoryId: puzzle.categoryId, title: puzzle.title,
                                         score, finishedAtMs: state.finishedAtMs }), true);
  return store.getDeviceEntry(day, level);
}

function page() {
  const users = new Map([["g@example.test", { id: "google", email: "g@example.test", is_anonymous: false, identities: [{ provider: "google" }] }]]);
  const tokens = new Map();
  const log = [];                                            // every request on daily_runs, in order
  const issue = (user) => {
    const token = `at-${tokens.size + 1}`;
    tokens.set(token, user);
    return { access_token: token, refresh_token: `rt-${token}`, expires_in: 360_000, user };
  };
  const respond = (status, json) => ({ ok: status < 400, status, text: async () => (json === undefined ? "" : JSON.stringify(json)) });
  const fetchFn = async (href, init = {}) => {
    const { pathname, search } = new URL(href);
    const body = init.body ? JSON.parse(init.body) : undefined;
    const user = tokens.get(init.headers.Authorization.slice(7));
    if (pathname === "/auth/v1/signup") {
      const created = body.email ? { id: "member", email: body.email, is_anonymous: false, identities: [{ provider: "email" }] }
        : { id: `guest-${tokens.size}`, is_anonymous: true, identities: [] };
      return respond(200, issue(created));
    }
    if (pathname === "/auth/v1/token") return respond(200, issue(users.get(body.auth_code)));
    if (pathname === "/auth/v1/logout") return respond(204);
    if (pathname === "/rest/v1/rpc/is_admin") return respond(200, false);
    if (pathname === "/rest/v1/daily_runs" && init.method === "DELETE") log.push({ op: "delete", user, search });
    if (pathname === "/rest/v1/daily_runs" && init.method === "POST") log.push(...body.map((row) => ({ op: "insert", user, row })));
    return respond(200, []);
  };
  const store = createLocalStore(createMemoryStorage());
  const storage = store.cloudStorage();
  const now = () => T0 + 60_000;
  const jwt = `${base64Url(Buffer.from('{"alg":"HS256"}'))}.${base64Url(Buffer.from('{"role":"anon"}'))}.sig`;
  const client = createSupabaseClient({ url: "https://abcdefghijklmnop.supabase.co", anonKey: jwt, fetchFn, storage, now });
  const sync = createCloudSync({ client, store, storage, now, redirectUrl: () => "https://nexxus61.github.io/SixUp/",
                                 setTimer: () => 1, clearTimer: () => {} });
  return { store, client, sync, log };
}

for (const [name, move] of [
  ["a new email account", async ({ sync }) => assert.equal((await sync.signUpWithEmail("deniz@example.test", "s3cret-pass")).ok, true)],
  ["an existing Google account", async ({ sync }) => {
    await sync.useExistingAccount();
    assert.deepEqual(await sync.handleCallback({ kind: "code", code: "g@example.test" }), { outcome: "signed-in" });
  }],
]) {
  test(`007 client: guest → ${name}: the guest session deletes first, then the account sends the same fingerprints`, async () => {
    const game = page();
    recordHand(game.store, 1, "easy");
    recordHand(game.store, 2, "medium", { wrong: 1 });
    recordHand(game.store, 2, "hard");
    await game.sync.sync();
    await move(game);
    await game.sync.sync();
    const gone = game.log.findIndex((entry) => entry.op === "delete");
    const before = game.log.slice(0, gone);
    const after = game.log.slice(gone + 1);
    assert.equal(before.length, 3);
    assert.ok(before.every((entry) => entry.op === "insert" && entry.user.is_anonymous));
    assert.equal(game.log[gone].user.id, before[0].user.id, "deleted by the guest session itself");
    assert.equal(game.log[gone].search, `?user_id=eq.${before[0].user.id}`);
    assert.ok(after.every((entry) => entry.op === "insert" && !entry.user.is_anonymous));
    assert.deepEqual(after.map((entry) => fingerprintOf(entry.row)).sort(), before.map((entry) => fingerprintOf(entry.row)).sort());
    assert.equal(new Set(after.map((entry) => fingerprintOf(entry.row))).size, 3);
  });
}

// ---------------------------------------------------------------------------------------------------------------
// 3. The database test and the documentation
// ---------------------------------------------------------------------------------------------------------------
test("007 database test: every migration in order, 007 twice, never on a database that has an auth schema", () => {
  const files = [...DB_TEST.matchAll(/^\\ir \.\.\/(\S+)$/gm)].map((m) => m[1].replace(/^migrations\//, ""));
  const all = readdirSync(join(ROOT, "supabase/migrations")).sort();
  assert.deepEqual(files.slice(0, 9), [...all.slice(0, 6), "data/daily_multipliers.sql", all[6], all[6]]);
  const guard = DB_TEST.indexOf("if to_regnamespace('auth') is not null");
  assert.ok(guard > 0 && guard < DB_TEST.indexOf("create "), "refuses before it creates anything");
});

test("docs: pre-check → 007 → check in this order, reading only, with the window of the migration", () => {
  const start = SETUP.indexOf("**Security package 007");
  const part = SETUP.slice(start, SETUP.indexOf("\n5. **Migration 008", start));
  const steps = ["**a. Pre-check**", "**b. The migration**", "**c. Check**", "**To take 007 back**"].map((step) => part.indexOf(step));
  assert.ok(steps[0] > 0 && steps.every((at, i) => i === 0 || at > steps[i - 1]));
  assert.ok(part.indexOf("(../supabase/migrations/007_leaderboard_window.sql)") > steps[1]);
  const [precheck, check, undo] = [...part.matchAll(/```sql\n([\s\S]+?)```/g)].map((m) => m[1]);
  for (const query of [precheck, check]) assert.doesNotMatch(query, /\b(insert|update|delete|alter|create|drop|grant|revoke)\b/i);
  assert.ok(precheck.includes(WINDOW.trim().replace("and r.created_at <", "r.created_at >=")));
  assert.deepEqual(undo.match(/drop trigger if exists \w+/g), ["drop trigger if exists daily_runs_restore_time", "drop trigger if exists daily_runs_released"]);
  assert.match(SETUP, /`daily_multipliers\.sql` → 007 → 008\*\*/);
  const claude = read("CLAUDE.md");
  for (const phrase of ["007_leaderboard_window.sql", "sixup_private.released_runs", "supabase/tests/007_leaderboard_window.sql"]) {
    assert.ok(claude.includes(phrase), phrase);
  }
});

test("docs: the player is told about the 48 hours and the hand-over entry, in both languages", () => {
  const privacy = read("privacy.html");
  assert.match(privacy, /within 48 hours after their puzzle day count; later ones stay in your personal history/);
  assert.match(privacy, /bitiminden sonraki 48 saat içinde sunucumuza ulaşan sonuçlar sayılır; daha geç gelenler kişisel geçmişinizde kalır/);
  assert.match(privacy, /an unused one is deleted after about 30 days/);
  assert.match(privacy, /kullanılmayan kayıt yaklaşık 30 gün sonra silinir/);
  const readme = read("README.md");
  assert.match(readme, /within 48 hours after its puzzle day/);
  assert.match(readme, /48 saat içinde sunucuya ulaşan sonuçlar sıralanır/);
});
