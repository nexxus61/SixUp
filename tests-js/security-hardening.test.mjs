// SixUp — security package 006: supabase/migrations/006_security_hardening.sql (the day's real multiplier, guest-only
// DELETE, size and nickname limits), scripts/build_daily_multipliers.mjs with its generated SQL file, the Enrich fame
// step that keeps the file current, and the setup guide. No network and no database: the SQL is checked as text here.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { boardSnapshot } from "../src/engine/game.js";
import { applyScoringV2, multiplierPct } from "../src/engine/scoring.js";
import { buildDailyDifficulties, EPOCH_UTC, getUtcDateString, isValidMultiplier, selectDailyPuzzleSpec } from "../src/engine/index.js";
import { entryFromRun } from "../src/cloud/hydration.js";
import { toDailyRunRow, validateDisplayName } from "../src/cloud/sync.js";
import { createLocalStore, createMemoryStorage } from "../src/storage/localStore.js";
import { computeDailyMultipliers, DEFAULT_DAYS, OUTPUT_FILE, renderDailyMultipliersSql } from "../scripts/build_daily_multipliers.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const LEVELS = ["easy", "medium", "hard"];
const SQL006 = read("supabase/migrations/006_security_hardening.sql");
const SQL002 = read("supabase/migrations/002_phase_4b5c_blind_lock.sql");
const DATA = read(OUTPUT_FILE);
const SETUP = read("docs/supabase-setup.md");
const statements = (sql) => sql.replace(/^\s*--.*$/gm, "");
const rows = await computeDailyMultipliers();

const checkRun = (sql) => {
  const start = sql.indexOf("create or replace function sixup_private.check_run()");
  assert.ok(start > 0);
  return sql.slice(start, sql.indexOf("$$;", start) + 3);
};
/** The characters 006 refuses in a nickname, as a JavaScript RegExp. */
const nameRule = (sql) => /display_name !?~ '(\[[^']+\])'/.exec(sql)[1];
const FORBIDDEN = new RegExp(nameRule(SQL006).replace(/\\U000([0-9A-F]{5})/g, "\\u{$1}").replace(/\\u([0-9A-F]{4})/g, "\\u{$1}"), "u");

// ---------------------------------------------------------------------------------------------------------------
// 1. The migration
// ---------------------------------------------------------------------------------------------------------------
test("006 SQL: one transaction that first checks 001–005, deletes no row and opens nothing", () => {
  const sql = statements(SQL006);
  assert.match(sql, /^\s*begin;/);
  assert.match(sql, /commit;\s*$/);
  assert.equal((sql.match(/^(begin|commit);$/gm) ?? []).length, 2);
  const guard = sql.indexOf("raise exception 'SixUp 006: run the migrations 001 to 005 first");
  assert.ok(guard > 0 && guard < sql.indexOf("create table"), "the guard runs before any change");
  for (const helper of ["sixup_private.max_errors(text)", "sixup_private.valid_multiplier(text, numeric)", "sixup_private.utc_today()"]) {
    assert.ok(sql.includes(`to_regprocedure('${helper}') is null`), helper);
  }
  assert.doesNotMatch(sql, /\bgrant\b/i, "no new grant");
  assert.doesNotMatch(sql, /delete from|truncate|drop table|drop function|update public\./i, "no data is touched");
  assert.doesNotMatch(sql, /is_admin/, "is_admin() keeps its grant: the client calls it");
  assert.doesNotMatch(sql, /[\w.]+@[\w.]+|[0-9a-f]{8}-[0-9a-f]{4}-/i, "no e-mail or id");
  assert.ok(sql.includes("revoke all on all functions in schema sixup_private from public, anon, authenticated;"));
});

test("006 SQL: the multiplier table is private (RLS without a policy, no client role)", () => {
  const sql = statements(SQL006);
  assert.match(sql, /create table if not exists sixup_private\.daily_multipliers \(/);
  assert.match(sql, /primary key \(puzzle_date, mode\)/);
  assert.match(sql, /check \(sixup_private\.valid_multiplier\(mode, max_multiplier\)\)/);
  assert.ok(sql.includes("alter table sixup_private.daily_multipliers enable row level security;"));
  for (const role of ["public", "anon", "authenticated"]) {
    assert.ok(sql.includes(`revoke all on table sixup_private.daily_multipliers from ${role};`), role);
  }
  assert.doesNotMatch(sql, /create policy \w+ on sixup_private/);
  assert.ok(sql.indexOf("create table if not exists sixup_private.daily_multipliers") < sql.indexOf("function sixup_private.check_run()"),
    "the table exists before the trigger function reads it");
});

test("006 SQL: check_run() is the 002 function plus the lookup, which corrects and never rejects", () => {
  const lookup = `  -- the day's real multiplier wins over the client's; a day without a row keeps the checked client value
  select d.max_multiplier into v_real
  from sixup_private.daily_multipliers d
  where d.puzzle_date = new.puzzle_date and d.mode = new.mode;
  if v_real is not null then
    new.max_multiplier := v_real;
  end if;
`;
  const body = checkRun(SQL006);
  assert.ok(body.includes(lookup));
  assert.equal(body.replace(lookup, "").replace("  v_real numeric(6,2);\n", ""), checkRun(SQL002), "otherwise identical to 002");
  assert.ok(body.indexOf("valid_multiplier(new.mode, new.max_multiplier)") < body.indexOf(lookup), "the range check stays");
  assert.ok(body.indexOf(lookup) < body.indexOf("sixup_private.score_v2(new.mode"), "corrected before the run is scored");
  assert.equal((body.match(/raise exception/g) ?? []).length, 6, "no new reason to reject a run");
  assert.doesNotMatch(body, /utc_today\(\) - |interval/, "late runs of past days stay welcome");
});

test("006 SQL: only a guest session deletes its own runs and telemetry; still no UPDATE policy", () => {
  const sql = statements(SQL006);
  const policies = [...sql.matchAll(/create policy (\w+) on public\.(\w+) for (\w+) to (\w+)\s+using \(([\s\S]+?)\);\n/g)];
  assert.deepEqual(policies.map((p) => p.slice(1, 5)), [
    ["daily_runs_delete_guest", "daily_runs", "delete", "authenticated"],
    ["telemetry_v2_delete_guest", "telemetry_v2", "delete", "authenticated"],
  ]);
  for (const [, name, , , , rule] of policies) {
    assert.equal(rule.replace(/\s+/g, " "),
      "user_id = (select auth.uid()) and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)", name);
  }
  for (const table of ["daily_runs", "telemetry_v2"]) {
    assert.ok(sql.includes(`drop policy if exists ${table}_delete_own on public.${table};`), table);
    assert.ok(sql.includes(`drop policy if exists ${table}_delete_guest on public.${table};`), `${table}: can run again`);
  }
  assert.doesNotMatch(sql, /_(select|insert|update)_own/, "SELECT, INSERT and the profile policies stay");
});

test("006 SQL: the snapshot limit is far above what the engine writes", () => {
  assert.match(SQL006, /telemetry_v2_snapshot_size_check\s+check \(snapshot_at_error2 is null or pg_column_size\(snapshot_at_error2\) <= 4096\);/);
  const slots = Array.from({ length: 6 }, (_, i) => ({ cardId: `c${i}` }));
  const snapshot = boardSnapshot({ slots, puzzle: { solutionIds: slots.map((s) => s.cardId) }, correctLocks: 5, startedAtMs: 0 }, 86_399_999);
  assert.ok(JSON.stringify(snapshot).length < 100);
});

test("006 SQL: nicknames lose '<', '>', invisible and direction-changing characters, and no name the game accepts", () => {
  assert.match(SQL006, /profiles_display_name_visible_check\s+check \(display_name is null or display_name !~ /);
  for (const code of [0x3C, 0x3E, 0xA0, 0xAD, 0x200B, 0x200D, 0x200E, 0x200F, 0x202A, 0x202E, 0x2066, 0x2069, 0x2800, 0x3000, 0x3164, 0xFEFF, 0xE0041]) {
    assert.ok(FORBIDDEN.test(`A${String.fromCodePoint(code)}B`), `U+${code.toString(16)}`);
  }
  for (const name of ["Çağrı O'Neil", "İpek_Şule-1.", "山田 太郎", "Дмитрий", "محمد", "Player 1", "서연", "नमन"]) {
    assert.ok(!FORBIDDEN.test(name), name);
  }
  // every single character the client accepts is accepted by the server, except the 4 blank Hangul fillers
  const refused = [];
  for (let code = 0x20; code <= 0x10FFFF; code += 1) {
    if (code >= 0xD800 && code <= 0xDFFF) continue;
    const char = String.fromCodePoint(code);
    if (FORBIDDEN.test(char) && validateDisplayName(`a${char}b`).name === `a${char}b`) refused.push(code);
  }
  assert.deepEqual(refused, [0x115F, 0x1160, 0x3164, 0xFFA0]);
});

// ---------------------------------------------------------------------------------------------------------------
// 2. The generated multiplier data
// ---------------------------------------------------------------------------------------------------------------
test("multiplier data: the committed file is exactly what the script writes for this pool and engine", () => {
  assert.equal(OUTPUT_FILE, "supabase/data/daily_multipliers.sql");
  assert.equal(DATA === renderDailyMultipliersSql(rows), true,
    "out of date: run `node scripts/build_daily_multipliers.mjs`, commit the file and load it in Supabase");
});

test("multiplier data: 730 days from Day #1 without a gap, each level's value as the game shows it", () => {
  assert.equal(DEFAULT_DAYS, 730);
  assert.equal(rows.length, DEFAULT_DAYS);
  assert.equal(rows[0].date, EPOCH_UTC);
  const inFile = [...DATA.matchAll(/^ {2}\(date '(\d{4}-\d{2}-\d{2})', (\d\.\d{2}), (\d\.\d{2}), (\d\.\d{2})\),?$/gm)];
  assert.equal(inFile.length, DEFAULT_DAYS);
  inFile.forEach(([, date, ...values], i) => {
    assert.equal(date, getUtcDateString(i + 1));
    LEVELS.forEach((level, k) => {
      assert.equal(Number(values[k]), rows[i][level], `${date} ${level}`);
      assert.ok(isValidMultiplier(rows[i][level], level), `${date} ${level}: inside the range check of 001`);
    });
    assert.ok(rows[i].easy < rows[i].medium && rows[i].medium < rows[i].hard, date);
  });
  const manifest = JSON.parse(read("data/manifest.json"));
  for (const day of [1, 2, 100, 365, 730]) {
    const spec = selectDailyPuzzleSpec(manifest, day);
    const { levels } = buildDailyDifficulties(JSON.parse(read(manifest.categories.find((c) => c.id === spec.categoryId).file)), spec);
    for (const level of LEVELS) assert.equal(rows[day - 1][level], levels[level].multiplier, `#${day} ${level}`);
  }
});

test("multiplier data: loading it again changes only the days after today, and the last statement only reads", () => {
  const sql = statements(DATA);
  assert.match(sql, /on conflict \(puzzle_date, mode\) do update\s+set max_multiplier = excluded\.max_multiplier\s+where daily_multipliers\.puzzle_date > sixup_private\.utc_today\(\)/);
  assert.equal((sql.match(/insert into/g) ?? []).length, 1);
  assert.doesNotMatch(sql, /\bdelete\b|\btruncate\b|\bdrop\b|\balter\b|update public\./i);
  assert.match(sql.slice(sql.indexOf("commit;")), /^commit;\s+select count\(\*\) as total_rows[\s\S]+as runs_off_table\s+from sixup_private\.daily_multipliers d;\s*$/);
});

// ---------------------------------------------------------------------------------------------------------------
// 3. A run the server corrected comes back as the official result (v2.8.0 hydration, no client change)
// ---------------------------------------------------------------------------------------------------------------
test("client: a run stored with another multiplier hydrates with the server's multiplier and score", () => {
  const local = { dayNumber: 2, mode: "daily", categoryId: "x", title: "T", score: 850, shieldIntact: false, correctCount: 6,
                  elapsedMs: 20_000, finishedAtMs: 1, difficulty: "hard", multiplier: 2.5, difficultyStars: 5, bonusThreshold: 400,
                  scoringVersion: 2, errors: 1, toolTaxPct: 0, toolsUsed: [], errorLog: [] };
  const store = createLocalStore(createMemoryStorage());
  store.recordDailyResult(local);
  const sent = toDailyRunRow(store.getDeviceEntry(2, "hard"));
  assert.equal(sent.max_multiplier, 2.5);
  const entry = entryFromRun({ ...sent, max_multiplier: rows[1].hard, created_at: "2026-12-22T12:00:00Z" });
  assert.equal(entry.maxMultiplier, 2.05);
  const device = createLocalStore(createMemoryStorage());
  device.recordDailyResult(entry);
  assert.equal(device.getHistoryEntry(2, "hard").finalScore,
    applyScoringV2({ baseScore: 850, errors: 1, taxedTools: 0 }, "hard", multiplierPct(2.05)).final);
});

// ---------------------------------------------------------------------------------------------------------------
// 4. Workflow and documentation
// ---------------------------------------------------------------------------------------------------------------
test("Enrich fame: regenerates the multiplier file before the tests, commits it and asks for the reload", () => {
  const yml = read(".github/workflows/enrich-fame.yml");
  const at = (text) => {
    const index = yml.indexOf(text);
    assert.ok(index > 0, text);
    return index;
  };
  const build = at("run: node scripts/build_daily_multipliers.mjs");
  assert.ok(at("python -u scripts/validate_data_pool.py") < build, "after the manifest is refreshed");
  assert.ok(build < at("python -m unittest discover") && build < at("node --test --test-reporter=tap"), "before every test");
  assert.ok(yml.includes(`multipliers=${OUTPUT_FILE}`));
  assert.match(yml, /git add -- data\/categories\/\*\.json data\/manifest\.json "\$multipliers"/);
  assert.match(yml, /git status --porcelain -- data\/categories data\/manifest\.json "\$multipliers"/);
  assert.match(yml, /Run it in the Supabase SQL Editor now/);
  assert.doesNotMatch(yml, /supabase\.co|SERVICE_ROLE|secrets\./i, "the workflow never talks to Supabase");
});

test("docs: pre-check → 006 → data, in this order, with the same nickname rule as the migration", () => {
  const steps = ["**a. Pre-check**", "**b. The migration**", "**c. The multiplier data**"].map((step) => SETUP.indexOf(step));
  assert.ok(steps[0] > SETUP.indexOf("005_leaderboard_admin_badge.sql") && steps[0] < steps[1] && steps[1] < steps[2]);
  assert.ok(SETUP.indexOf("migrations/006_security_hardening.sql") > steps[1]);
  assert.ok(SETUP.indexOf("(../supabase/data/daily_multipliers.sql)") > steps[2]);
  const precheck = SETUP.slice(steps[0], steps[1]);
  assert.equal(nameRule(precheck), nameRule(SQL006));
  const query = /```sql\n([\s\S]+?)```/.exec(precheck)[1];
  assert.doesNotMatch(query, /\b(insert|update|delete|alter|create|drop|grant|revoke)\b/i, "the pre-check only reads");
  assert.match(SETUP, /whenever 001 is run again, run 002, 004, 005, 006, 007 and 008 after\s+it, whenever 002 is run again, run 006 and 008 after it, and whenever 005 is run again, run 007 after it/);
});

test("docs: CAPTCHA is never recommended while the client sends no captcha token", () => {
  for (const file of ["src/cloud/supabaseClient.js", "src/cloud/sync.js", "src/ui/emailAuth.js"]) {
    assert.doesNotMatch(read(file), /captcha|turnstile/i, `${file}: when this changes, update docs/supabase-setup.md`);
  }
  assert.match(SETUP, /\*\*Do not turn on Attack Protection → CAPTCHA \(Turnstile \/ hCaptcha\)\.\*\*/);
  assert.doesNotMatch(SETUP, /enable\s+\*\*Attack Protection → CAPTCHA\*\*/);
  const claude = read("CLAUDE.md");
  for (const phrase of ["006_security_hardening.sql", "scripts/build_daily_multipliers.mjs", "supabase/data/daily_multipliers.sql", "Permanent server rules (006, 007)"]) {
    assert.ok(claude.includes(phrase), phrase);
  }
});
