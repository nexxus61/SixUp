// SixUp — public launch epoch: Monday 2026-12-21 is SixUp #1.
// The calendar (src/engine/calendar.js), the local saves (one-time reset of data numbered under the pre-launch
// calendar, whose #1–#6 were 2026-12-15 … 2026-12-20), the cloud pull guard and the Supabase migrations must all
// agree on the same Day #1.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { EPOCH_UTC, getDayNumber, getUtcDateString, selectDailyPuzzleSpec } from "../src/engine/index.js";
import { createLocalStore, createMemoryStorage, KEYS } from "../src/storage/localStore.js";
import { isOnCalendar, toDailyRunRow } from "../src/cloud/sync.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(ROOT, "data", "manifest.json"), "utf8"));
const MIGRATIONS = join(ROOT, "supabase", "migrations");
const PRE_LAUNCH_DATES = ["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"];

// ---------------------------------------------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------------------------------------------
test("launch: 2026-12-21 (a Monday) is SixUp #1, and #N counts on from it at UTC midnight", () => {
  assert.equal(EPOCH_UTC, "2026-12-21");
  assert.equal(new Date(`${EPOCH_UTC}T00:00:00Z`).getUTCDay(), 1, "Monday");
  assert.equal(getDayNumber(new Date("2026-12-21T00:00:00Z")), 1);
  assert.equal(getDayNumber(new Date("2026-12-21T23:59:59.999Z")), 1);
  assert.equal(getDayNumber(new Date("2026-12-22T00:00:00Z")), 2);
  assert.equal(getDayNumber(new Date("2026-12-27T09:00:00Z")), 7);
  assert.equal(getUtcDateString(1), "2026-12-21");
  assert.equal(getUtcDateString(7), "2026-12-27");
  const spec = selectDailyPuzzleSpec(manifest, 1);
  assert.equal(spec.dayNumber, 1);
  assert.equal(spec.dateUtc, "2026-12-21");
  assert.equal(spec.seed, selectDailyPuzzleSpec(manifest, getDayNumber(new Date("2026-12-21T15:00:00Z"))).seed);
});

test("launch: the pre-launch test days (old #1–#6) have no day number of their own", () => {
  for (const date of PRE_LAUNCH_DATES) {
    assert.equal(getDayNumber(new Date(`${date}T12:00:00Z`)), 1, `${date} clamps to the first puzzle`);
  }
  for (let day = 1; day <= 6; day += 1) {
    assert.ok(!PRE_LAUNCH_DATES.includes(getUtcDateString(day)), `#${day} is a launch day`);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// Local saves: one-time reset of data numbered under another Day #1
// ---------------------------------------------------------------------------------------------------------------
/** A device that played the pre-launch #1–#6 (2026-12-15 … 2026-12-20): saves, Stats and a cloud queue. */
function preLaunchDevice() {
  const P = "sixup:v1:";
  const seed = {
    [`${P}theme`]: "light", [`${P}difficulty`]: "hard", [`${P}syncKey`]: "SIXUP-ABCD-EFGH", sixup_lang: "tr",
    [`${P}cloud:session`]: JSON.stringify({ access_token: "a" }), [`${P}cloud:profile`]: JSON.stringify({ userId: "u" }),
    [`${P}sandbox:via`]: "code",
    [`${P}history`]: JSON.stringify({ "1:classic": { dayNumber: 1, score: 950, shieldIntact: true } }),
    [`${P}cloud:queue`]: JSON.stringify([{ id: "run:1:easy", key: "1:easy", row: {} }]),
    [`${P}cloud:owners`]: JSON.stringify({ "1:easy": "u" }),
  };
  for (let day = 1; day <= 6; day += 1) {
    seed[`${P}game:daily:${day}:easy`] = JSON.stringify({ v: 1, dayNumber: day, mode: "daily", state: {} });
  }
  seed[`${P}game:archive:3`] = JSON.stringify({ v: 1, dayNumber: 3, mode: "archive", state: {} });
  return createMemoryStorage(seed);
}

const keysOf = (storage) => Array.from({ length: storage.length }, (_, i) => storage.key(i)).sort();

test("launch: adoptEpoch() removes saves, Stats and the upload queue numbered under the pre-launch calendar, once", () => {
  const storage = preLaunchDevice();
  const store = createLocalStore(storage);
  assert.equal(store.getHistory().length, 1, "the pre-launch #1 is in Stats before the reset");
  assert.deepEqual(store.adoptEpoch(), { reset: true, removed: 10 });
  assert.deepEqual(keysOf(storage), [
    "sixup:v1:cloud:profile", "sixup:v1:cloud:session", "sixup:v1:difficulty", "sixup:v1:epoch",
    "sixup:v1:sandbox:via", "sixup:v1:syncKey", "sixup:v1:theme", "sixup_lang",
  ], "settings, language, sync key, cloud session and Sandbox state are kept");
  assert.equal(storage.getItem(KEYS.epoch), "2026-12-21");
  assert.deepEqual(store.getHistory(), []);
  assert.equal(store.getDaySummary({ dayNumber: 1, mode: "daily" }).status, "unplayed", "#1 is free to play");
  assert.equal(store.getTheme(), "light");
  assert.equal(store.getDifficulty(), "hard");
  // later starts change nothing
  storage.setItem("sixup:v1:game:daily:1:easy", JSON.stringify({ v: 1, dayNumber: 1, mode: "daily", state: {} }));
  assert.deepEqual(store.adoptEpoch(), { reset: false, removed: 0 });
  assert.ok(storage.getItem("sixup:v1:game:daily:1:easy"), "a launch-day save is never touched again");
});

test("launch: a new player gets the marker without a reset; another epoch marker resets again", () => {
  const fresh = createMemoryStorage({ "sixup:v1:theme": "dark" });
  assert.deepEqual(createLocalStore(fresh).adoptEpoch(), { reset: false, removed: 0 });
  assert.equal(fresh.getItem(KEYS.epoch), EPOCH_UTC);
  const old = preLaunchDevice();
  old.setItem(KEYS.epoch, "2026-12-15");
  assert.equal(createLocalStore(old).adoptEpoch().reset, true);
  assert.equal(old.getItem(KEYS.epoch), EPOCH_UTC);
  assert.throws(() => createLocalStore(createMemoryStorage()).adoptEpoch("21/12/2026"), TypeError);
});

test("launch: without the reset a pre-launch #1 result would block the launch-day #1 result (first result is kept)", () => {
  const entry = { dayNumber: 1, score: 400, shieldIntact: false, finishedAtMs: Date.parse("2026-12-21T10:00:00Z") };
  const stale = createLocalStore(preLaunchDevice());
  assert.equal(stale.recordDailyResult(entry), true);
  assert.equal(stale.getHistoryEntry(1, null).score, 950, "the stale pre-launch #1 would stand in for launch day");
  const reset = createLocalStore(preLaunchDevice());
  reset.adoptEpoch();
  assert.equal(reset.recordDailyResult(entry), true);
  assert.equal(reset.getHistoryEntry(1, null).score, 400, "the launch-day result is the one in Stats");
});

// ---------------------------------------------------------------------------------------------------------------
// Cloud: uploads carry the launch date, pulls skip pre-launch rows
// ---------------------------------------------------------------------------------------------------------------
test("launch: a #1 upload is dated 2026-12-21; a pulled row counts only when its date is its record's day", () => {
  const entry = { dayNumber: 1, difficulty: "easy", scoringVersion: 2, baseScore: 950, errors: 0, toolTaxPct: 0,
                  maxMultiplier: 1.2, effectiveMultiplier: 1.17, finalScore: 1112, toolsUsed: [] };
  assert.equal(toDailyRunRow(entry).puzzle_date, "2026-12-21");
  assert.equal(isOnCalendar({ puzzle_date: "2026-12-21", record_json: { dayNumber: 1 } }), true);
  assert.equal(isOnCalendar({ puzzle_date: "2026-12-27", record_json: { dayNumber: 7 } }), true);
  PRE_LAUNCH_DATES.forEach((date, i) => {
    assert.equal(isOnCalendar({ puzzle_date: date, record_json: { dayNumber: i + 1 } }), false, date);
  });
  for (const row of [null, {}, { puzzle_date: "2026-12-21" }, { puzzle_date: "2026-12-21", record_json: { dayNumber: 0 } },
                     { puzzle_date: "2026-12-21", record_json: { dayNumber: "1" } }]) {
    assert.equal(isOnCalendar(row), false);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// Supabase: every migration agrees on Day #1; the launch migration filters the leaderboards
// ---------------------------------------------------------------------------------------------------------------
test("launch: every migration that defines sixup_private.epoch_date() returns EPOCH_UTC", () => {
  const files = readdirSync(MIGRATIONS).filter((name) => name.endsWith(".sql")).sort();
  assert.ok(files.includes("004_launch_epoch.sql"));
  const definitions = [];
  for (const name of files) {
    const sql = readFileSync(join(MIGRATIONS, name), "utf8");
    for (const match of sql.matchAll(/function sixup_private\.epoch_date\(\)[^$]*\$\$ select date '(\d{4}-\d{2}-\d{2})' \$\$/g)) {
      definitions.push([name, match[1]]);
    }
  }
  assert.deepEqual(definitions, [["001_phase_4c.sql", EPOCH_UTC], ["004_launch_epoch.sql", EPOCH_UTC]]);
  for (const name of files) {
    assert.doesNotMatch(readFileSync(join(MIGRATIONS, name), "utf8").replace(/^--.*$/gm, ""), /2026-12-15/, name);
  }
});

test("launch: 004 re-creates the leaderboard helper with the launch filter and keeps it private", () => {
  const sql = readFileSync(join(MIGRATIONS, "004_launch_epoch.sql"), "utf8");
  const base = readFileSync(join(MIGRATIONS, "001_phase_4c.sql"), "utf8");
  const helper = (text) => text.slice(text.indexOf("create or replace function sixup_private.leaderboard("),
                                      text.indexOf("$$;", text.indexOf("create or replace function sixup_private.leaderboard(")));
  const filter = "      and r.puzzle_date >= sixup_private.epoch_date()\n";
  assert.ok(helper(sql).includes(filter));
  assert.equal(helper(sql).replace(filter, ""), helper(base), "otherwise identical to 001");
  assert.ok(sql.includes("revoke all on function sixup_private.leaderboard(date, date, int, int) from public, anon, authenticated;"));
  assert.ok(sql.includes("revoke all on function sixup_private.epoch_date() from public, anon, authenticated;"));
  const statements = sql.replace(/^--.*$/gm, "");
  assert.doesNotMatch(statements, /\bdelete\b|\bdrop\b|\btruncate\b/i, "nothing is deleted unless run by hand");
});
