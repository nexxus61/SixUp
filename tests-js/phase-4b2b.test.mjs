// SixUp 4B-2b tests — stats, diagnostic logger, feedback reports, Admin Sandbox (5-tap trigger, isolation),
// sync key restore, archive rows, favicon/manifest cache fix. No DOM and no network.
// Run: node --test "tests-js/**/*.test.mjs"

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  createGameState, getPublicView, isValidSyncKey, lockSlot, selectDailyPuzzleSpec, swapSlots,
} from "../src/engine/index.js";
import { KEYS, createLocalStore, createMemoryStorage } from "../src/storage/localStore.js";
import { archiveBadge, archiveDayList, buildArchiveRows, shortUtcDate } from "../src/ui/archiveDrawer.js";
import {
  FEEDBACK_KINDS, ISSUE_BODY_MAX, ISSUE_URL, TRUNCATION_NOTE, buildIssueUrl, formatReport, issueTitle, truncateBody,
} from "../src/ui/feedback.js";
import {
  ADMIN_PASSPHRASE_SHA256, INVALID_ADMIN_CODE, MAX_SANDBOX_DAY, SANDBOX_SESSION_KEY, createAdminGate,
  createSandboxController, createTapTrigger, findCategoryDay, guardStore, isSandboxActive, parseSandboxDay, sha256Hex,
  verifyAdminPassphrase,
} from "../src/ui/sandbox.js";
import { screenVariant } from "../src/ui/screens.js";
import { MASKED_SYNC_KEY, maskSyncKey, validateRestoreInput } from "../src/ui/settingsDrawer.js";
import { SCORE_BUCKETS, computeStats, computeStreaks, isCountableDailyRecord, scoreBucketId } from "../src/ui/stats.js";
import { THEME_COLORS, THEME_OPTIONS } from "../src/ui/theme.js";
import {
  DEFAULT_MAX_ENTRIES, REDACTED_KEY, SNAPSHOT_LOG_ENTRIES, createDiagnosticSnapshot, createLogger, errorSummary,
  formatCrashReport, formatLogLine, formatSnapshot, redactSensitive, redactText, shortBrowser,
} from "../src/utils/logger.js";
import { APP_VERSION } from "../src/version.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const T0 = 1_800_000_000_000;
const SOLUTION = ["A", "B", "C", "D", "E", "F"];
const SECRET_VALUES = SOLUTION.map((_, i) => 4321 + 77 * i);
const KEY = "SIXUP-7KQM-X2HD";

function syntheticPuzzle(dayNumber = 12) {
  const cardsById = {};
  SOLUTION.forEach((id, i) => {
    cardsById[id] = { id, label: `Card ${id}`, sub: `Place ${id}`, value: SECRET_VALUES[i],
                      display: `${SECRET_VALUES[i]} m`, sourceRef: `Wikidata Q${900 + i} P2044` };
  });
  return { dayNumber, dateUtc: "2026-12-26", categoryId: "synthetic", title: "Synthetic Heights",
           prompt: "Sort these.", unit: "m", direction: "asc", sortLabel: "Lowest → Highest", cardsById,
           initialOrderIds: ["B", "A", "D", "C", "F", "E"], solutionIds: [...SOLUTION], sourceNote: "Synthetic." };
}

/** A finished game: swap into the solved order and lock five cards. */
function finishedState(puzzle, mode = "daily") {
  let state = createGameState(puzzle, { startedAtMs: T0, mode });
  state = swapSlots(state, 0, 1);
  state = swapSlots(state, 2, 3);
  state = swapSlots(state, 4, 5);
  for (let i = 0; i < 5; i += 1) state = lockSlot(state, i, T0 + 8000).state;
  assert.equal(state.status, "finished");
  return state;
}

const snapshotOf = (storage) => {
  const out = {};
  for (let i = 0; i < storage.length; i += 1) out[storage.key(i)] = storage.getItem(storage.key(i));
  return out;
};
const manifest = JSON.parse(readFileSync(join(ROOT, "data", "manifest.json"), "utf8"));
const daily = (dayNumber, score, shieldIntact = true, extra = {}) =>
  ({ dayNumber, mode: "daily", status: "finished", score, shieldIntact, title: `Title ${dayNumber}`, ...extra });

// ---------------------------------------------------------------------------- stats.js
test("stats: KPIs, distribution and best game count real Daily games only", () => {
  const records = [
    daily(1, 950), daily(2, 812, false), daily(3, 640), daily(5, 420, false), daily(6, 120),
    { ...daily(4, 1000), mode: "archive" },                    // practice: ignored
    { ...daily(7, 999), sandbox: true },                        // sandbox: ignored
    { dayNumber: 8, mode: "daily", score: 2000, shieldIntact: true },  // impossible score: ignored
    { dayNumber: "9", mode: "daily", score: 500, shieldIntact: true }, // broken day: ignored
    null, "junk", { mode: "daily" },
  ];
  const stats = computeStats(records, 7);
  assert.equal(stats.played, 5);
  assert.equal(stats.avgScore, Math.round((950 + 812 + 640 + 420 + 120) / 5));
  assert.equal(stats.shieldKept, 3);
  assert.equal(stats.shieldKeptPct, 60);
  assert.deepEqual(stats.distribution.map((b) => [b.label, b.count]),
    [["900–1000", 1], ["750–899", 1], ["600–749", 1], ["400–599", 1], ["< 400", 1]]);
  assert.ok(stats.distribution.every((b) => b.ratio === 1));
  assert.deepEqual(stats.best, { score: 950, dayNumber: 1, title: "Title 1", categoryId: null });
  assert.equal(stats.empty, false);
  // streak: days 5, 6 (today 7 unplayed → yesterday's run of 2 is kept); best run 1–3
  assert.equal(stats.streak, 2);
  assert.equal(stats.bestStreak, 3);
});

test("stats: streak rules around today and yesterday", () => {
  assert.deepEqual(computeStreaks([8, 9, 10], 10), { current: 3, best: 3 });       // today played
  assert.deepEqual(computeStreaks([8, 9], 10), { current: 2, best: 2 });           // today not yet played
  assert.deepEqual(computeStreaks([7, 8], 10), { current: 0, best: 2 });           // yesterday missed
  assert.deepEqual(computeStreaks([], 10), { current: 0, best: 0 });
  assert.deepEqual(computeStreaks([1, 2, 3, 4, 9, 10], 10), { current: 2, best: 4 });
  assert.deepEqual(computeStreaks([10, 10, 9], 10), { current: 2, best: 2 });       // duplicates
  assert.deepEqual(computeStreaks([11, 12], 10), { current: 0, best: 0 });         // future days ignored
  assert.equal(computeStats([daily(9, 700), daily(10, 700)], 11).streak, 2);
  assert.equal(computeStats([daily(9, 700)], 11).streak, 0);
});

test("stats: empty state, buckets and record filtering", () => {
  const empty = computeStats([], 5);
  assert.equal(empty.empty, true);
  assert.equal(empty.played, 0);
  assert.equal(empty.avgScore, 0);
  assert.equal(empty.shieldKeptPct, 0);
  assert.equal(empty.best, null);
  assert.ok(empty.distribution.every((b) => b.count === 0 && b.ratio === 0));
  assert.equal(computeStats([{ ...daily(1, 900), mode: "archive" }, { ...daily(2, 900), sandbox: true }], 5).empty, true);
  assert.equal(computeStats("not a list", 5).empty, true);
  assert.deepEqual(SCORE_BUCKETS.map((b) => b.label), ["900–1000", "750–899", "600–749", "400–599", "< 400"]);
  assert.deepEqual([1000, 900, 899, 750, 749, 600, 599, 400, 399, 0].map(scoreBucketId),
    ["900-1000", "900-1000", "750-899", "750-899", "600-749", "600-749", "400-599", "400-599", "0-399", "0-399"]);
  assert.equal(isCountableDailyRecord({ ...daily(3, 500), status: "playing" }, 5), false);
  assert.equal(isCountableDailyRecord({ ...daily(3, 500), shieldIntact: "yes" }, 5), false);
  assert.equal(isCountableDailyRecord(daily(3, 500), 5), true);
  // one result per day: a duplicate does not double count
  assert.equal(computeStats([daily(3, 500), daily(3, 900)], 5).played, 1);
  // best game ties keep the earliest day
  assert.equal(computeStats([daily(2, 900), daily(4, 900)], 5).best.dayNumber, 2);
});

// ---------------------------------------------------------------------------- logger.js
test("logger: 50-entry ring buffer drops the oldest event", () => {
  let now = T0;
  const log = createLogger({ maxEntries: DEFAULT_MAX_ENTRIES, now: () => (now += 10) });
  assert.equal(DEFAULT_MAX_ENTRIES, 50);
  for (let i = 1; i <= 50; i += 1) log.info(`e${i}`, { i });
  assert.equal(log.entries().length, 50);
  assert.equal(log.entries()[0].event, "e1");
  log.warn("e51", { i: 51 });
  assert.equal(log.entries().length, 50);
  assert.equal(log.entries()[0].event, "e2");
  assert.equal(log.entries().at(-1).event, "e51");
  assert.equal(log.entries().at(-1).level, "warn");
  assert.deepEqual(Object.keys(log.entries()[0]).sort(), ["detail", "event", "level", "ts"]);
  assert.equal(log.recent(20).length, 20);
  assert.equal(log.recent(20)[0].event, "e32");
  const seen = [];
  const stop = log.subscribe((entry) => seen.push(entry.event));
  log.error("boom");
  stop();
  log.info("after");
  assert.deepEqual(seen, ["boom"]);
  assert.equal(log.log("weird-level", "x").level, "info");
  assert.throws(() => createLogger({ maxEntries: 0 }), RangeError);
});

test("logger: sync keys and sensitive fields never reach the log", () => {
  assert.equal(redactText(`my key is ${KEY}!`), `my key is ${REDACTED_KEY}!`);
  assert.equal(redactText("sixup-abcd-efgh and SIXUP7KQMX2HD"), `${REDACTED_KEY} and ${REDACTED_KEY}`);
  const clean = redactSensitive({
    syncKey: KEY, sync_key: KEY, answer: [1, 2], solution: SOLUTION, solutionIds: SOLUTION, correctOrder: SOLUTION,
    values: SECRET_VALUES, value: 4321, cardsById: { A: 1 }, nested: { deeper: { syncKey: KEY, note: `pasted ${KEY}` } },
    ok: true, day: 5, fn: () => 1, err: new Error(`failed for ${KEY}`),
  });
  assert.deepEqual(clean, { nested: { deeper: { note: `pasted ${REDACTED_KEY}` } }, ok: true, day: 5,
                            err: { name: "Error", message: `failed for ${REDACTED_KEY}` } });
  const log = createLogger({ now: () => T0 });
  log.info(`event ${KEY}`, { syncKey: KEY, solution: SOLUTION, text: KEY });
  const json = JSON.stringify(log.entries());
  assert.ok(!json.includes(KEY) && !json.includes("7KQM"), json);
  assert.ok(!json.includes('"A","B"'));
  assert.equal(redactSensitive("x".repeat(400)).length, 301);
});

test("logger: diagnostic snapshot, log lines and crash report", () => {
  const log = createLogger({ now: () => T0 });
  for (let i = 0; i < 30; i += 1) log.info("card-move", { type: "swap", from: i % 6, to: (i + 1) % 6 });
  log.error("window-error", { message: `bad ${KEY}` });
  const snap = createDiagnosticSnapshot({
    appVersion: APP_VERSION, dayNumber: 5, mode: "daily", categoryId: "capital-latitude", viewport: "390×844 @3x",
    theme: "dark (system)", userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
    entries: log.entries(), syncKey: KEY,
  });
  assert.equal(snap.log.length, SNAPSHOT_LOG_ENTRIES);
  assert.equal(snap.browser, "Safari 18.2 · iOS");
  assert.equal(snap.appVersion, "0.4.2");
  assert.deepEqual(Object.keys(snap).sort(), ["appVersion", "browser", "categoryId", "dayNumber", "log", "mode", "theme", "viewport"]);
  const text = formatSnapshot(snap);
  assert.match(text, /^App: SixUp v0\.4\.2$/m);
  assert.match(text, /^Puzzle: Day #5 · daily · capital-latitude$/m);
  assert.match(text, /^Recent log \(20\):$/m);
  assert.ok(!text.includes(KEY));
  assert.match(formatLogLine({ ts: Date.UTC(2026, 11, 19, 17, 42, 3, 215), level: "warn", event: "x", detail: { a: 1 } }),
    /^17:42:03\.215 WARN x \{"a":1\}$/);
  const crash = formatCrashReport({ error: new TypeError(`cannot read ${KEY}`), snapshot: snap });
  assert.match(crash, /^SixUp crash report\nSummary: TypeError: cannot read \[REDACTED_KEY\]/);
  assert.ok(!crash.includes(KEY));
  assert.equal(errorSummary("plain"), "plain");
  assert.equal(shortBrowser("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"),
    "Chrome 131.0 · Windows");
  assert.equal(shortBrowser(""), "Unknown browser");
});

// ---------------------------------------------------------------------------- feedback.js
test("feedback: bug and idea reports are formatted and never leak the key or answers", () => {
  const log = createLogger({ now: () => T0 });
  log.info("lock", { slot: 2, result: "locked-correct", solution: SOLUTION, values: SECRET_VALUES });
  const snap = createDiagnosticSnapshot({ appVersion: APP_VERSION, dayNumber: 5, mode: "daily", entries: log.entries() });
  const bug = formatReport({ kind: "bug", summary: "Board  jumps", details: `It broke. My key: ${KEY}`, snapshot: snap });
  assert.match(bug, /^### Bug report\n\n\*\*Summary:\*\* Board jumps\n/);
  assert.match(bug, /\*\*Diagnostic snapshot\*\*\n```\nApp: SixUp v0\.4\.2/);
  assert.ok(bug.includes(`My key: ${REDACTED_KEY}`));
  for (const secret of [KEY, "4321", "4398", '"A","B","C"']) assert.ok(!bug.includes(secret), secret);
  const idea = formatReport({ kind: "idea", summary: "Dark sky theme", details: "Stars!", snapshot: snap });
  assert.match(idea, /^### Idea\n/);
  assert.ok(!idea.includes("Diagnostic snapshot"), "ideas never carry a snapshot");
  assert.ok(!formatReport({ kind: "bug", summary: "x", details: "y", snapshot: null }).includes("Diagnostic"));
  assert.match(formatReport({ kind: "bug" }), /\*\*Summary:\*\* \(none\)/);
  assert.equal(issueTitle("bug", ""), "[Bug] Bug report");
  assert.equal(issueTitle("idea", "  Night   mode "), "[Idea] Night mode");
  assert.equal(FEEDBACK_KINDS.bug.issueLabel, "bug");
  assert.equal(FEEDBACK_KINDS.idea.issueLabel, "enhancement");
});

test("feedback: GitHub issue URL with title, label and a safely shortened body", () => {
  const url = new URL(buildIssueUrl({ kind: "idea", summary: "Weekly mode", body: "Short body & more" }));
  assert.equal(`${url.origin}${url.pathname}`, ISSUE_URL);
  assert.equal(ISSUE_URL, "https://github.com/nexxus61/SixUp/issues/new");
  assert.equal(url.searchParams.get("title"), "[Idea] Weekly mode");
  assert.equal(url.searchParams.get("labels"), "enhancement");
  assert.equal(url.searchParams.get("body"), "Short body & more");
  const long = "x".repeat(5000);
  const cut = truncateBody(long);
  assert.equal(cut.truncated, true);
  assert.ok(cut.body.length <= ISSUE_BODY_MAX);
  assert.ok(cut.body.endsWith(TRUNCATION_NOTE));
  assert.deepEqual(truncateBody("short"), { body: "short", truncated: false });
  const bugUrl = new URL(buildIssueUrl({ kind: "bug", summary: KEY, body: long }));
  assert.equal(bugUrl.searchParams.get("labels"), "bug");
  assert.ok(bugUrl.searchParams.get("body").length <= ISSUE_BODY_MAX);
  assert.ok(!bugUrl.href.includes("7KQM"), "the title is masked too");
  assert.ok(bugUrl.href.length < 8000);
});

// ---------------------------------------------------------------------------- sandbox.js
test("sandbox: opens only after 5 taps within 3 seconds", () => {
  let now = T0;
  const trigger = createTapTrigger({ now: () => now });
  for (let i = 0; i < 4; i += 1) { assert.equal(trigger.tap(), false); now += 700; }      // 4 taps: nothing
  now += 5000;                                                                            // pause > 3 s
  assert.equal(trigger.tap(), false, "taps from more than 3 s ago do not count");
  for (let i = 0; i < 3; i += 1) { now += 700; assert.equal(trigger.tap(), false); }
  now += 700;
  assert.equal(trigger.tap(), true, "5th tap within 2.8 s");
  assert.equal(trigger.count, 0, "starts again after firing");
  // 5 taps spread over 3.2 s never fire
  const slow = createTapTrigger({ now: () => now });
  for (let i = 0; i < 5; i += 1) { assert.equal(slow.tap(), false); now += 800; }
  // exactly 3000 ms from first to fifth tap still counts
  const edge = createTapTrigger({ now: () => now });
  for (let i = 0; i < 4; i += 1) { assert.equal(edge.tap(), false); now += 750; }
  assert.equal(edge.tap(), true);
});

test("sandbox: state lives in sessionStorage only; ?sandbox=1 does not open it", () => {
  const session = createMemoryStorage();
  const local = createMemoryStorage();
  const hadLocation = "location" in globalThis;
  globalThis.location = { search: "?sandbox=1", href: "https://nexxus61.github.io/SixUp/?sandbox=1" };
  try {
    assert.equal(isSandboxActive(session), false);
    const changes = [];
    const sandbox = createSandboxController({ session, onChange: (on) => changes.push(on) });
    assert.equal(sandbox.isActive(), false);
    assert.equal(sandbox.activate(), true);
    assert.equal(session.getItem(SANDBOX_SESSION_KEY), "1");
    assert.equal(isSandboxActive(session), true);
    assert.equal(local.length, 0, "nothing in localStorage");
    assert.equal(sandbox.toggle(), false);
    assert.equal(session.getItem(SANDBOX_SESSION_KEY), null);
    assert.deepEqual(changes, [true, false]);
    assert.equal(isSandboxActive({ getItem() { throw new Error("blocked"); } }), false);
  } finally {
    if (!hadLocation) delete globalThis.location;
  }
  // no source file reads a sandbox URL parameter
  const files = (function walk(dir) {
    return readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
  })(join(ROOT, "src"));
  for (const file of [...files, join(ROOT, "index.html")]) {
    const text = readFileSync(file, "utf8");
    assert.doesNotMatch(text, /sandbox=|get\(\s*["']sandbox["']\s*\)|has\(\s*["']sandbox["']\s*\)/i, file);
  }
});

test("sandbox: a sandbox session never changes the real Daily/Practice saves, streak or stats", () => {
  const backing = createMemoryStorage();
  const store = createLocalStore(backing, { now: () => T0 });
  const puzzle = syntheticPuzzle(12);
  const realState = swapSlots(createGameState(puzzle, { startedAtMs: T0, mode: "daily" }), 0, 1);
  store.saveGame({ dayNumber: 12, mode: "daily", state: realState });
  store.recordDailyResult({ dayNumber: 11, categoryId: "synthetic", title: "T", score: 640, shieldIntact: true });
  const before = snapshotOf(backing);

  const session = createMemoryStorage();
  const sandbox = createSandboxController({ session });
  const gameStore = guardStore(store, () => sandbox.isActive());
  sandbox.activate();
  assert.equal(gameStore.loadGame({ dayNumber: 12, mode: "daily", puzzle }), null, "sandbox starts fresh");
  const sandboxState = finishedState(puzzle, "archive");
  assert.equal(sandboxState.isLeaderboardEligible, false);
  assert.equal(gameStore.saveGame({ dayNumber: 12, mode: "daily", state: sandboxState }), false);
  assert.equal(gameStore.saveGame({ dayNumber: 10, mode: "archive", state: sandboxState }), false);
  assert.equal(gameStore.recordDailyResult({ dayNumber: 12, score: 1000, shieldIntact: true }), false);
  assert.equal(gameStore.pruneGames(9999), 0);
  gameStore.clearGame({ dayNumber: 12, mode: "daily" });
  assert.deepEqual(snapshotOf(backing), before, "storage untouched");
  assert.equal(computeStats(gameStore.getHistory(), 12).played, 1, "reads pass through");

  sandbox.deactivate();
  const restored = gameStore.loadGame({ dayNumber: 12, mode: "daily", puzzle });
  assert.deepEqual(restored.state.slots, realState.slots, "the real game comes back exactly");
  assert.equal(restored.state.status, "playing");
  assert.equal(gameStore.recordDailyResult({ dayNumber: 12, score: 700, shieldIntact: false }), true, "writes work again");
});

// ---------------------------------------------------------------------------- admin code lock (fake test code only)
const TEST_CODE = "test-only-code-Ölçü 42";                // a made-up code: never the real admin code
const TEST_HASH = createHash("sha256").update(TEST_CODE, "utf8").digest("hex");

test("admin lock: verifyAdminPassphrase compares the SHA-256 digest and fails closed", async () => {
  assert.equal(await sha256Hex(TEST_CODE), TEST_HASH, "Web Crypto digest of the UTF-8 bytes");
  assert.equal(await sha256Hex(""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  assert.equal(await verifyAdminPassphrase(TEST_CODE, TEST_HASH), true);
  assert.equal(await verifyAdminPassphrase(TEST_CODE, TEST_HASH.toUpperCase()), true, "hex case does not matter");
  for (const wrong of ["", " ", `${TEST_CODE} `, TEST_CODE.toUpperCase(), "test-only-code", "x".repeat(300), null, 42]) {
    assert.equal(await verifyAdminPassphrase(wrong, TEST_HASH), false, String(wrong));
  }
  assert.equal(await verifyAdminPassphrase(TEST_CODE, "not-a-hash"), false, "malformed expected hash");
  assert.equal(await verifyAdminPassphrase(TEST_CODE, ""), false);
  assert.equal(await verifyAdminPassphrase(TEST_CODE, TEST_HASH, { subtle: null }), false, "no Web Crypto: refused");
  const broken = { digest: async () => { throw new Error("boom"); } };
  assert.equal(await verifyAdminPassphrase(TEST_CODE, TEST_HASH, { subtle: broken }), false);
});

test("admin lock: 5 taps only ask for the code; wrong code refused, right code opens; code never logged", async () => {
  let now = T0;
  const session = createMemoryStorage();
  const local = createMemoryStorage();
  const sandbox = createSandboxController({ session });
  const log = createLogger({ now: () => now });
  const hadLocation = "location" in globalThis;
  globalThis.location = { search: "?sandbox=1", href: "https://nexxus61.github.io/SixUp/?sandbox=1" };
  try {
    const gate = createAdminGate({ sandbox, expectedHash: TEST_HASH, trigger: createTapTrigger({ now: () => now }),
                                   log: (level, event) => log.log(level, event) });
    const tap = (times, step = 300) => Array.from({ length: times }, () => { now += step; return gate.tap(); });
    assert.equal(sandbox.isActive(), false, "?sandbox=1 does nothing");
    assert.deepEqual(tap(4), ["none", "none", "none", "none"]);
    assert.equal(tap(1)[0], "prompt", "the 5th quick tap asks for the code");
    assert.equal(sandbox.isActive(), false, "5 taps alone never open the Sandbox");
    assert.equal(session.getItem(SANDBOX_SESSION_KEY), null);
    assert.deepEqual(tap(5, 900), ["none", "none", "none", "none", "none"], "slow taps (> 3 s) do nothing");

    const wrong = "wrong-guess-123";
    assert.deepEqual(await gate.unlock(wrong), { ok: false, error: INVALID_ADMIN_CODE });
    assert.deepEqual(await gate.unlock(""), { ok: false, error: "Invalid admin code" });
    assert.equal(sandbox.isActive(), false, "a wrong code keeps it closed");
    assert.deepEqual(await gate.unlock(TEST_CODE), { ok: true });
    assert.equal(sandbox.isActive(), true, "the right code opens it");
    assert.equal(session.getItem(SANDBOX_SESSION_KEY), "1", "flag in sessionStorage only");
    assert.equal(local.length, 0);

    now += 5000;                                               // earlier taps are out of the 3 s window
    assert.deepEqual(tap(5), ["none", "none", "none", "none", "exited"], "while on, 5 taps close it without a code");
    assert.equal(sandbox.isActive(), false);

    const events = log.entries().map((e) => `${e.level}:${e.event}`);
    assert.deepEqual(events, ["info:admin-prompt", "warn:admin-unlock-failed", "warn:admin-unlock-failed", "info:admin-unlock"]);
    const json = JSON.stringify(log.entries());
    for (const secret of [TEST_CODE, wrong, TEST_HASH]) assert.ok(!json.includes(secret), "no code or hash in the log");
  } finally {
    if (!hadLocation) delete globalThis.location;
  }
});

test("admin lock: only the digest is in the source; no code reaches the logger", () => {
  assert.match(ADMIN_PASSPHRASE_SHA256, /^[0-9a-f]{64}$/, "ADMIN_PASSPHRASE_SHA256 must be the 64-hex SHA-256 of the admin code");
  assert.notEqual(ADMIN_PASSPHRASE_SHA256, createHash("sha256").update("", "utf8").digest("hex"), "not the empty string");
  const sandboxSrc = readFileSync(join(ROOT, "src", "ui", "sandbox.js"), "utf8");
  const hexes = sandboxSrc.match(/["'][0-9a-f]{64}["']/g) ?? [];
  assert.equal(hexes.length, 1, "exactly one digest literal");
  const settingsSrc = readFileSync(join(ROOT, "src", "ui", "settingsDrawer.js"), "utf8");
  assert.match(settingsSrc, /type: "password"/);
  assert.doesNotMatch(settingsSrc, /log\([^)]*(code|adminInput)/, "the typed code is never passed to log()");
  const mainSrc = readFileSync(join(ROOT, "src", "main.js"), "utf8");
  assert.doesNotMatch(mainSrc, /sandbox\.activate\(/, "main.js cannot open the Sandbox without the gate");
  assert.doesNotMatch(mainSrc, /logger\.\w+\([^)]*code/, "the typed code is never logged");
});

test("sandbox: day input and category jump (future days only reachable here)", () => {
  assert.equal(parseSandboxDay("42"), 42);
  assert.equal(parseSandboxDay(" #7 "), 7);
  assert.equal(parseSandboxDay(String(MAX_SANDBOX_DAY)), MAX_SANDBOX_DAY);
  for (const bad of ["0", "-3", "1.5", "abc", "", null, String(MAX_SANDBOX_DAY + 1), "1e3"]) {
    assert.equal(parseSandboxDay(bad), null, String(bad));
  }
  assert.equal(manifest.categories.length, 31);
  const today = 5;
  const days = new Set();
  for (const category of manifest.categories) {
    const day = findCategoryDay(manifest, category.id, today);
    assert.ok(day >= 1 && day <= 31, `${category.id} → ${day}`);
    assert.equal(selectDailyPuzzleSpec(manifest, day).categoryId, category.id);
    days.add(day);
  }
  assert.equal(days.size, 31, "every category has its own day in the cycle");
  const later = findCategoryDay(manifest, manifest.categories[0].id, 40);
  assert.ok(later >= 32 && later <= 62);
});

// ---------------------------------------------------------------------------- sync key (settings + store)
test("sync key: masked display, validation and restore", () => {
  assert.equal(maskSyncKey(KEY), MASKED_SYNC_KEY);
  assert.equal(MASKED_SYNC_KEY, "SIXUP-••••-••••");
  assert.ok(!maskSyncKey(KEY).includes("7KQM"));
  assert.deepEqual(validateRestoreInput("  sixup-7kqm-x2hd \n"), { ok: true, key: KEY });
  assert.equal(validateRestoreInput("").ok, false);
  assert.match(validateRestoreInput("SIXUP-0000-1111").error, /valid key/);
  assert.equal(validateRestoreInput(undefined).ok, false);

  const backing = createMemoryStorage();
  const store = createLocalStore(backing);
  const original = store.getOrCreateSyncKey(() => "SIXUP-AAAA-BBBB");
  assert.equal(original, "SIXUP-AAAA-BBBB");
  assert.ok(isValidSyncKey(original));
  assert.equal(store.restoreSyncKey("SIXUP-0OIL-1111"), null, "invalid: nothing changes");
  assert.equal(backing.getItem(KEYS.syncKey), original);
  assert.equal(store.restoreSyncKey("  sixup 7kqm x2hd "), KEY);
  assert.equal(backing.getItem(KEYS.syncKey), KEY);
  assert.equal(createLocalStore(backing).getOrCreateSyncKey(() => "SIXUP-CCCC-DDDD"), KEY, "kept after reload");
});

// ---------------------------------------------------------------------------- storage: history & summaries
test("localStore: finished saves carry a score summary and the history survives pruning", () => {
  const backing = createMemoryStorage();
  const errors = [];
  const store = createLocalStore(backing, { now: () => T0, onError: (e) => errors.push(e) });
  const puzzle = syntheticPuzzle(12);
  assert.deepEqual(store.getGameSummary({ dayNumber: 12, mode: "daily" }), { status: "unplayed" });
  store.saveGame({ dayNumber: 12, mode: "daily", state: createGameState(puzzle, { startedAtMs: T0 }) });
  assert.deepEqual(store.getGameSummary({ dayNumber: 12, mode: "daily" }), { status: "playing" });
  const done = finishedState(puzzle);
  store.saveGame({ dayNumber: 12, mode: "daily", state: done });
  const summary = store.getGameSummary({ dayNumber: 12, mode: "daily" });
  assert.deepEqual(summary, { status: "finished", score: done.result.score.total, shieldIntact: true });
  const raw = backing.getItem(KEYS.game("daily", 12));
  for (const secret of ["4321", "4398"]) assert.ok(!raw.includes(secret), "no values in the save");
  assert.deepEqual(store.listUnrecordedDailyDays(), [12]);

  assert.equal(store.recordDailyResult({ dayNumber: 12, categoryId: puzzle.categoryId, title: puzzle.title,
    score: done.result.score.total, shieldIntact: true, correctCount: 6, elapsedMs: 8000, finishedAtMs: T0 + 8000 }), true);
  assert.equal(store.recordDailyResult({ dayNumber: 12, score: 1, shieldIntact: false }), true, "first result kept");
  assert.equal(store.getHistory()[0].score, done.result.score.total);
  assert.deepEqual(store.listUnrecordedDailyDays(), []);
  assert.equal(store.recordDailyResult({ dayNumber: 0, score: 5, shieldIntact: true }), false);
  assert.equal(store.recordDailyResult({ dayNumber: 3, score: 5000, shieldIntact: true }), false);
  assert.equal(store.pruneGames(100), 1);
  assert.equal(store.getHistory().length, 1, "history is not a game save and is never pruned");
  backing.setItem(KEYS.history, "{broken json");
  assert.deepEqual(store.getHistory(), []);
  assert.equal(errors.at(-1).op, "parse");
  backing.setItem(KEYS.history, JSON.stringify({ 4: { dayNumber: 4, score: 300, shieldIntact: false }, 5: "junk" }));
  assert.deepEqual(store.getHistory().map((e) => [e.dayNumber, e.mode]), [[4, "daily"]]);
  // a failing write is reported (without values) and does not throw
  const failing = createLocalStore({ ...createMemoryStorage(), getItem: () => null, setItem: (k) => { if (k !== "sixup:v1:probe") throw new Error("quota"); },
                                    removeItem: () => {}, key: () => null, length: 0 },
                                  { onError: (e) => errors.push(e) });
  assert.equal(failing.setTheme("dark"), false);
  assert.deepEqual(errors.at(-1), { op: "write", key: KEYS.theme, message: "quota" });
});

test("practice games stay out of the daily save and the stats", () => {
  const backing = createMemoryStorage();
  const store = createLocalStore(backing, { now: () => T0 });
  const puzzle = syntheticPuzzle(10);
  const practice = finishedState(puzzle, "archive");
  store.saveGame({ dayNumber: 10, mode: "archive", state: practice });
  assert.equal(store.getGameSummary({ dayNumber: 10, mode: "daily" }).status, "unplayed");
  assert.equal(store.getGameSummary({ dayNumber: 10, mode: "archive" }).status, "finished");
  assert.deepEqual(store.listUnrecordedDailyDays(), []);
  assert.equal(computeStats(store.getHistory(), 12).empty, true);
  assert.equal(getPublicView(practice).isLeaderboardEligible, false);
  assert.equal(screenVariant("archive"), "practice");
  assert.equal(screenVariant("daily"), "daily");
  assert.equal(screenVariant("daily", true), "sandbox");
});

// ---------------------------------------------------------------------------- archive rows
test("archive: today plus up to 7 earlier UTC days with status badges", () => {
  assert.deepEqual(archiveDayList(10), [10, 9, 8, 7, 6, 5, 4, 3]);
  assert.deepEqual(archiveDayList(3), [3, 2, 1], "never before Day #1");
  assert.deepEqual(archiveDayList(1), [1]);
  assert.equal(shortUtcDate(5), "Dec 19");
  assert.equal(shortUtcDate(18), "Jan 1");
  assert.deepEqual(archiveBadge({ status: "unplayed" }), { text: "Unplayed", tone: "unplayed", shield: null });
  assert.deepEqual(archiveBadge({ status: "playing" }), { text: "In Progress", tone: "progress", shield: null });
  assert.deepEqual(archiveBadge({ status: "finished", score: 812, shieldIntact: false }),
    { text: "812 / 1000", tone: "done", shield: "broken" });
  assert.equal(archiveBadge({ status: "finished", score: null, shieldIntact: null }).text, "Completed");
  const saves = {
    "daily:5": { status: "playing" }, "daily:4": { status: "finished", score: 901, shieldIntact: true },
    "archive:3": { status: "finished", score: 450, shieldIntact: false },
  };
  const rows = buildArchiveRows({ manifest, today: 5, getSummary: ({ dayNumber, mode }) => saves[`${mode}:${dayNumber}`] ?? { status: "unplayed" } });
  assert.deepEqual(rows.map((r) => [r.dayNumber, r.isToday, r.badge.text]),
    [[5, true, "In Progress"], [4, false, "901 / 1000"], [3, false, "450 / 1000"], [2, false, "Unplayed"], [1, false, "Unplayed"]]);
  assert.equal(rows[0].title, selectDailyPuzzleSpec(manifest, 5).title);
});

// ---------------------------------------------------------------------------- favicon, manifest, theme, shell
test("favicon: real multi-size favicon.ico and ?v=2 icon paths", () => {
  const ico = readFileSync(join(ROOT, "favicon.ico"));
  assert.equal(ico.readUInt16LE(0), 0, "reserved");
  assert.equal(ico.readUInt16LE(2), 1, "type: icon");
  const count = ico.readUInt16LE(4);
  const sizes = Array.from({ length: count }, (_, i) => `${ico[6 + 16 * i] || 256}x${ico[7 + 16 * i] || 256}`);
  assert.ok(sizes.includes("16x16") && sizes.includes("32x32"), sizes.join(","));
  const html = readFileSync(join(ROOT, "index.html"), "utf8");
  assert.ok(html.includes('<link rel="icon" href="./favicon.ico?v=2" sizes="any">'));
  assert.ok(html.includes('<link rel="icon" type="image/png" sizes="32x32" href="./assets/favicon-32.png?v=2">'));
  assert.ok(html.includes('<link rel="apple-touch-icon" sizes="180x180" href="./assets/apple-touch-icon.png?v=2">'));
  assert.ok(!html.includes('href="./assets/icon-192.png"'), "no stale icon links");
  for (const [, url] of html.matchAll(/<link rel="(?:icon|apple-touch-icon)"[^>]*href="([^"]+)"/g)) assert.match(url, /\?v=2$/);
  const webmanifest = JSON.parse(readFileSync(join(ROOT, "manifest.webmanifest"), "utf8"));
  assert.deepEqual(webmanifest.icons.map((i) => i.src),
    ["./assets/icon-192.png?v=2", "./assets/icon-512.png?v=2", "./assets/icon-512.png?v=2"]);
  assert.ok(webmanifest.icons.every((i) => existsSync(join(ROOT, i.src.split("?")[0]))));
});

test("shell: 3-icon top bar (+ the Leaderboard trophy, hidden until the cloud is configured), strips, theme options and version", () => {
  const html = readFileSync(join(ROOT, "index.html"), "utf8");
  const actions = /<nav class="topbar__actions"[^>]*>([\s\S]*?)<\/nav>/.exec(html)[1];
  assert.deepEqual([...actions.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]),
    ["Archive", "Stats", "Leaderboard", "Settings"]);
  assert.match(actions, /id="leaderboard-btn"[^>]*hidden/, "Phase 4C-1: shown only with a cloud configuration");
  assert.ok(!html.includes('id="theme-btn"') && !html.includes('id="help-btn"'), "theme and help moved to Settings");
  assert.match(html, /id="sandbox-bar"[^>]*hidden/);
  assert.ok(html.includes("<strong>SANDBOX</strong> · Scores not saved"));
  assert.match(html, /id="practice-strip" hidden/);
  assert.ok(html.includes(">Back to Today<"));
  assert.ok(html.includes('dark ? "#0D1117" : "#F8FAFC"'), "pre-paint theme colours match theme.js");
  assert.deepEqual(THEME_COLORS, { dark: "#0D1117", light: "#F8FAFC" });
  assert.deepEqual(THEME_OPTIONS.map((o) => o.label), ["System", "Dark", "Light"]);
  assert.equal(APP_VERSION, "0.4.2");
  const css = readFileSync(join(ROOT, "src", "styles", "main.css"), "utf8");
  for (const v of [".sandbox-bar", ".mode-strip", "html.is-scroll-locked", ".crash__card", ".kpi-grid", ".archive-row",
                   "grid-template-areas"]) {
    assert.ok(css.includes(v), v);
  }
  assert.equal(JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).type, "module");
});
