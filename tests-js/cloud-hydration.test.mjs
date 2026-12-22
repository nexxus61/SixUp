// SixUp v2.8.0 tests — cross-device progress: the account's own daily_runs rows come back to an empty device
// (Archive, Stats / streaks, today's finished levels), the merge never touches this device's saves (card order, tile
// strip), results of one account never reach another one on a shared device, and a missing connection changes nothing.
// No network: every request goes to an in-memory fake Supabase with real v2 hands.
// Run: node --test "tests-js/**/*.test.mjs"

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  createGameState, getDayNumber, getPublicView, getUtcDateString, lockSlot, selectDailyPuzzleSpec, swapSlots, useGameTool,
} from "../src/engine/index.js";
import { createDayPuzzles } from "../src/data/loader.js";
import EN from "../src/i18n/en.js";
import TR from "../src/i18n/tr.js";
import { i18n, t } from "../src/i18n/index.js";
import { createLocalStore, createMemoryStorage, KEYS, summarizeFinishedState } from "../src/storage/localStore.js";
import { entryFromRun, fetchOwnRuns, MEMBERS_KEY, PAGE_SIZE } from "../src/cloud/hydration.js";
import { createSupabaseClient, SESSION_KEY } from "../src/cloud/supabaseClient.js";
import { createCloudSync, OWNERS_KEY, QUEUE_KEY, toDailyRunRow } from "../src/cloud/sync.js";
import { buildArchiveRows } from "../src/ui/archiveDrawer.js";
import { buildRecordView } from "../src/ui/recordView.js";
import { renderDifficultyPicker, renderFinish } from "../src/ui/screens.js";
import { buildShareCardModel, formatShareText, hasTiles, tileStrip } from "../src/ui/shareCard.js";
import { computeStats } from "../src/ui/stats.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const manifest = JSON.parse(read("data/manifest.json"));
const categories = new Map(manifest.categories.map((c) => [c.id, JSON.parse(read(c.file))]));
const dayPuzzles = (day) => {
  const spec = selectDailyPuzzleSpec(manifest, day);
  return createDayPuzzles({ spec, category: categories.get(spec.categoryId) });
};
const NOW = Date.parse("2026-12-22T15:00:00Z");              // Day #2
const TODAY = getDayNumber(new Date(NOW));
const URL_OK = "https://abcdefghijklmnop.supabase.co";
const ANON = "sb_publishable_abcdefghijkl";

// ---------------------------------------------------------------------------------------------------------------
// Real v2 hands, saved like main.js saves them
// ---------------------------------------------------------------------------------------------------------------
/** A finished v2 hand: `wrong` wrong locks first; blindWrong: the last cards swapped after blind mode (partial). */
function playHand(day, level, { tools = 0, wrong = 0, blindWrong = false, seconds = 8 } = {}) {
  const puzzle = dayPuzzles(day).puzzleFor(level);
  const start = Date.parse(`${getUtcDateString(day)}T09:00:00Z`);
  let state = createGameState(puzzle, { startedAtMs: start, mode: "daily" });
  if (tools) state = useGameTool(state, { type: "compare", targets: puzzle.solutionIds.slice(0, 2) }, start + 500).state;
  for (let i = 0; i < 6; i += 1) {
    const at = state.slots.findIndex((s) => s.cardId === puzzle.solutionIds[i]);
    if (at !== i) state = swapSlots(state, i, at);
  }
  for (let w = 0; w < wrong; w += 1) {
    state = lockSlot(swapSlots(state, 0, 5), 0, start + 1000).state;
    state = swapSlots(state, 0, 5);
  }
  if (blindWrong) state = swapSlots(state, 1, 4);
  while (state.status === "playing") {
    state = lockSlot(state, state.slots.findIndex((s) => s.lockState === "unlocked"), start + seconds * 1000).state;
  }
  return { puzzle, state };
}

/** main.js resultEntry() of a finished hand. */
function resultEntry(day, puzzle, state) {
  const summary = summarizeFinishedState(state);
  return { ...summary, dayNumber: day, categoryId: puzzle.categoryId, title: puzzle.title, finishedAtMs: state.finishedAtMs };
}

/** Play a level on a device: its save (card order) and its history entry. */
function playOn(device, day, level, options) {
  const { puzzle, state } = playHand(day, level, options);
  device.store.saveGame({ dayNumber: day, mode: "daily", state });
  device.store.recordDailyResult(resultEntry(day, puzzle, state));
  const entry = device.store.getDeviceEntry(day, level);
  device.sync.submit(entry);
  return { puzzle, state, entry };
}

/** The clean history entry of a hand and its daily_runs row as the server keeps it. */
function cloudRow(userId, day, level, options) {
  const store = createLocalStore(createMemoryStorage());
  const { puzzle, state } = playHand(day, level, options);
  store.recordDailyResult(resultEntry(day, puzzle, state));
  const entry = store.getHistoryEntry(day, level);
  return { entry, row: { ...toDailyRunRow(entry), user_id: userId, created_at: `${getUtcDateString(day)}T09:01:00.5+00:00` } };
}

// ---------------------------------------------------------------------------------------------------------------
// A fake Supabase: password sign-in, anonymous sign-up, own-rows PostgREST
// ---------------------------------------------------------------------------------------------------------------
function fakeSupabase() {
  const server = { calls: [], offline: false, fail: null, db: { daily_runs: [], telemetry_v2: [], profiles: [] }, tokens: new Map(), n: 0 };
  const respond = (status, json) => ({ ok: status < 400, status, text: async () => (json === undefined ? "" : JSON.stringify(json)) });
  const issue = (user) => {
    server.n += 1;
    server.tokens.set(`at-${server.n}`, user);
    return { access_token: `at-${server.n}`, refresh_token: `rt-${server.n}`, expires_in: 86_400, user };
  };
  const member = (email) => ({ id: `user-${email[0]}`, is_anonymous: false, email, identities: [{ provider: "email" }] });
  server.session = (email) => {
    const json = issue(member(email));
    return { accessToken: json.access_token, refreshToken: json.refresh_token, expiresAt: 4e9,
             user: { id: json.user.id, anonymous: false, email, providers: ["email"] } };
  };
  server.fetch = async (href, init = {}) => {
    const url = new URL(href);
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(init.body) : undefined;
    server.calls.push({ path: url.pathname, query: url.searchParams, method, body });
    if (server.offline) throw new TypeError("Failed to fetch");
    const user = server.tokens.get(String(init.headers.Authorization).replace("Bearer ", "")) ?? null;
    if (url.pathname === "/auth/v1/signup") return respond(200, issue({ id: `guest-${server.n + 1}`, is_anonymous: true, identities: [] }));
    if (url.pathname === "/auth/v1/token") return respond(200, issue(member(body.email)));
    if (url.pathname.startsWith("/auth/v1/")) return respond(204);
    const table = url.pathname.replace("/rest/v1/", "");
    if (table.startsWith("rpc/")) return respond(200, table === "rpc/is_admin" ? false : []);
    if (!user) return respond(401, { message: "JWT required" });
    if (server.fail && method === "GET" && table === "daily_runs") return respond(server.fail, { message: "down" });
    const own = (row) => (table === "profiles" ? row.id : row.user_id) === user.id;   // row level security
    const rows = server.db[table];
    if (method === "POST") {
      for (const row of body) {
        if (!own(row)) return respond(403, { code: "42501", message: "row-level security" });
        if (!rows.some((r) => (table === "profiles" ? r.id === row.id : r.user_id === row.user_id
          && r.puzzle_date === row.puzzle_date && r.mode === row.mode))) rows.push(structuredClone(row));
      }
      return respond(201);
    }
    if (method === "DELETE") {
      server.db[table] = rows.filter((row) => !own(row));
      return respond(204);
    }
    const from = url.searchParams.get("puzzle_date")?.replace("gte.", "") ?? "";
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const limit = Number(url.searchParams.get("limit") ?? 1000);
    const found = rows.filter(own).filter((r) => table === "profiles" || r.puzzle_date >= from)
      .sort((a, b) => String(b.puzzle_date).localeCompare(a.puzzle_date) || String(a.mode).localeCompare(b.mode));
    return respond(200, found.slice(offset, offset + limit));
  };
  return server;
}

function device(server, { storage = createMemoryStorage(), online = () => true, session = null } = {}) {
  const store = createLocalStore(storage, { now: () => NOW });
  const bridge = store.cloudStorage();
  if (session) bridge.set(SESSION_KEY, session);
  const client = createSupabaseClient({ url: URL_OK, anonKey: ANON, fetchFn: server.fetch, storage: bridge, now: () => NOW });
  const dev = { storage, store, bridge, client, logs: [], refreshed: 0 };
  dev.sync = createCloudSync({
    client, store, storage: bridge, isOnline: online, now: () => NOW,
    log: (level, event, detail) => dev.logs.push({ level, event, detail }),
    onHistoryChange: () => { dev.refreshed += 1; }, redirectUrl: () => "https://nexxus61.github.io/SixUp/",
    setTimer: () => 1, clearTimer: () => {},
  });
  return dev;
}

const archive = (store, today = TODAY) => buildArchiveRows({ manifest, today, getSummary: (q) => store.getGameSummary(q) });
const stats = (store, today = TODAY) => computeStats(store.getHistory(), today);
const levels = (store, day) => {
  const { games } = store.getDaySummary({ dayNumber: day, mode: "daily" });
  return Object.fromEntries(["easy", "medium", "hard"].map((l) => [l, games[l].status]));
};

/** A tiny DOM for the screens (no browser). */
async function withDom(fn) {
  class Node {}
  class Text extends Node { constructor(text) { super(); this.textContent = String(text); } }
  class Element extends Node {
    constructor(tag) {
      super();
      Object.assign(this, { tagName: tag.toUpperCase(), children: [], attributes: {}, dataset: {}, listeners: {}, className: "", style: { setProperty() {} } });
      this.classList = { add: () => {}, remove: () => {}, toggle: () => {} };
    }
    set textContent(value) { this.children = [new Text(value)]; }
    get textContent() { return this.children.map((c) => c.textContent).join(""); }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    getAttribute(name) { return this.attributes[name] ?? null; }
    addEventListener(type, handler) { (this.listeners[type] ??= []).push(handler); }
    append(...nodes) { this.children.push(...nodes); }
    find(id) {
      for (const child of this.children) {
        if (!(child instanceof Element)) continue;
        if (child.attributes.id === id || child.id === id) return child;
        const inner = child.find(id);
        if (inner) return inner;
      }
      return null;
    }
  }
  const saved = { document: globalThis.document, Node: globalThis.Node };
  globalThis.Node = Node;
  globalThis.document = { createElement: (tag) => new Element(tag), createTextNode: (text) => new Text(text), createElementNS: (_, tag) => new Element(tag) };
  try {
    return await fn();
  } finally {
    for (const [key, value] of Object.entries(saved)) if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// 1. An empty device
// ---------------------------------------------------------------------------------------------------------------
test("hydration: a signed-in account on an empty device gets Day #1 and #2 back (Archive, Stats, streak, today's levels)", async () => {
  const server = fakeSupabase();
  const day1 = cloudRow("user-a", 1, "medium", { wrong: 1 });
  const easy = cloudRow("user-a", 2, "easy", { tools: 1 });
  const hard = cloudRow("user-a", 2, "hard");
  server.db.daily_runs.push(day1.row, easy.row, hard.row, cloudRow("user-b", 2, "medium").row);
  const ipad = device(server, { session: server.session("a@example.test") });
  assert.deepEqual(archive(ipad.store).map((r) => r.badge.tone), ["unplayed", "unplayed"]);

  await ipad.sync.sync();
  assert.equal(ipad.refreshed, 1, "the UI is told once");
  const rows = archive(ipad.store);
  assert.deepEqual(rows.map((r) => [r.dayNumber, r.badge.tone]), [[2, "done"], [1, "done"]]);
  assert.match(rows[1].badge.text, new RegExp(`^${day1.entry.finalScore} pts`));
  const best = Math.max(easy.entry.finalScore, hard.entry.finalScore);
  assert.match(rows[0].badge.text, new RegExp(`^${best} pts .* 2/3$`));
  assert.equal(rows[1].badge.shield, "broken");

  const s = stats(ipad.store);
  assert.deepEqual([s.played, s.games, s.streak, s.bestStreak], [2, 3, 2, 2]);
  assert.equal(s.avgScore, Math.round((day1.entry.finalScore + best) / 2));
  assert.equal(s.best.score, Math.max(best, day1.entry.finalScore));

  assert.deepEqual(levels(ipad.store, 2), { easy: "finished", medium: "unplayed", hard: "finished" });
  const summary = ipad.store.getGameSummary({ dayNumber: 2, mode: "daily", level: "easy" });
  assert.equal(summary.finalScore, easy.entry.finalScore);
  assert.equal(summary.summaryOnly, true);
  assert.deepEqual(ipad.store.getHistoryEntry(2, "easy"), easy.entry, "every recorded field is back");
  assert.equal(ipad.store.getGameSummary({ dayNumber: 1, mode: "archive", level: "medium" }).status, "unplayed", "Practice is untouched");

  await withDom(() => {
    const viewed = [];
    const { games } = ipad.store.getDaySummary({ dayNumber: 2, mode: "daily" });
    const picker = renderDifficultyPicker({ preview: dayPuzzles(2).preview, selected: "medium", onSelect() {}, games,
                                            onView: (level) => viewed.push(level) });
    const done = picker.find("difficulty-easy");
    assert.equal(done.tagName, "BUTTON", "no radio button: the level cannot be picked again");
    assert.match(done.textContent, new RegExp(`✓ ${easy.entry.finalScore} pts`));
    done.listeners.click[0]();
    assert.deepEqual(viewed, ["easy"]);
    assert.equal(picker.find("difficulty-medium").tagName, "INPUT", "the open level can still be played");
  });

  const select = server.calls.find((c) => c.path === "/rest/v1/daily_runs" && c.method === "GET");
  assert.equal(select.query.get("user_id"), "eq.user-a", "only the own rows are asked for");
  assert.equal(select.query.get("puzzle_date"), "gte.2026-12-21", "from the launch on");
  assert.equal(server.calls.some((c) => c.method === "POST" && c.path.startsWith("/rest/v1/daily_runs")), false,
    "nothing is sent back up");
  await ipad.sync.sync();
  assert.equal(ipad.refreshed, 1, "an unchanged round redraws nothing");
});

test("hydration: the next start shows the progress at once, offline too, before any request", async () => {
  const server = fakeSupabase();
  server.db.daily_runs.push(cloudRow("user-a", 1, "easy").row, cloudRow("user-a", 2, "easy").row);
  const first = device(server, { session: server.session("a@example.test") });
  await first.sync.sync();
  const calls = server.calls.length;
  const later = device(server, { storage: first.storage, online: () => false });
  await later.sync.sync();
  assert.equal(server.calls.length, calls);
  assert.equal(stats(later.store).streak, 2);
  assert.equal(levels(later.store, 2).easy, "finished");
});

test("hydration: an email sign-in hydrates without a reload", async () => {
  const server = fakeSupabase();
  server.db.daily_runs.push(cloudRow("user-a", 1, "hard").row);
  const dev = device(server);
  assert.equal((await dev.sync.signInWithEmail("a@example.test", "secret1")).ok, true);
  await dev.sync.sync();
  assert.ok(dev.refreshed >= 1);
  assert.equal(archive(dev.store)[1].badge.tone, "done");
});

test("hydration: every page is read; rows gone from the server go away here too", async () => {
  const pages = [];
  const client = { select: async (_, query) => {
    const params = new URLSearchParams(query);
    pages.push(Number(params.get("offset")));
    return Array.from({ length: pages.length < 3 ? PAGE_SIZE : 7 }, () => ({}));
  } };
  assert.equal((await fetchOwnRuns(client, "u")).length, 2 * PAGE_SIZE + 7);
  assert.deepEqual(pages, [0, PAGE_SIZE, 2 * PAGE_SIZE]);

  const server = fakeSupabase();
  server.db.daily_runs.push(cloudRow("user-a", 1, "easy").row, cloudRow("user-a", 2, "easy").row);
  const dev = device(server, { session: server.session("a@example.test") });
  await dev.sync.sync();
  server.db.daily_runs.pop();
  await dev.sync.sync();
  assert.deepEqual(dev.store.getHistory().map((e) => e.dayNumber), [1]);
});

test("hydration: the columns win over the record; missing details stay unknown; broken rows are skipped", async () => {
  const { row, entry } = cloudRow("user-a", 1, "easy");
  const bare = { ...row, record_json: { dayNumber: 1, difficulty: "easy" } };
  const server = fakeSupabase();
  server.db.daily_runs.push(bare,
    { ...cloudRow("user-a", 2, "easy").row, max_multiplier: 9 },
    { ...cloudRow("user-a", 2, "medium").row, record_json: null },
    { ...cloudRow("user-a", 2, "hard").row, record_json: { dayNumber: 7, difficulty: "hard" } });
  const dev = device(server, { session: server.session("a@example.test") });
  await dev.sync.sync();
  const history = dev.store.getHistory();
  assert.equal(history.length, 1);
  assert.equal(history[0].finalScore, entry.finalScore, "the exact cloud score");
  assert.equal(history[0].elapsedMs, null);
  assert.equal(history[0].correctCount, 6, "a won hand has all six in place");
  assert.equal(history[0].finishedAtMs, Date.parse(row.created_at));
  assert.equal(entryFromRun({ ...row, record_json: { ...row.record_json, difficulty: "hard" } }), null, "another level");
  assert.equal(entryFromRun({ ...row, puzzle_date: "2026-12-15" }), null, "a pre-launch test row");
  assert.equal(entryFromRun({ ...row, scoring_version: 1 }), null);
  assert.equal(entryFromRun(null), null);
});

// ---------------------------------------------------------------------------------------------------------------
// 2. Merge with this device's own results
// ---------------------------------------------------------------------------------------------------------------
test("merge: this device's save (card order, tile strip) stays when the cloud has the same result", async () => {
  const server = fakeSupabase();
  const dev = device(server, { session: server.session("a@example.test") });
  const { state, puzzle, entry } = playOn(dev, 2, "easy", { wrong: 2, blindWrong: true });
  const save = dev.storage.getItem(KEYS.game("daily", 2, "easy"));
  await dev.sync.sync();
  await dev.sync.sync();
  assert.equal(server.db.daily_runs.length, 1);
  assert.equal(dev.storage.getItem(KEYS.game("daily", 2, "easy")), save, "the save is byte for byte the same");
  const summary = dev.store.getGameSummary({ dayNumber: 2, mode: "daily", level: "easy" });
  assert.equal(summary.summaryOnly, undefined);
  assert.equal(summary.officialDiffers, undefined);
  assert.equal(summary.finalScore, entry.finalScore);
  const loaded = dev.store.loadGame({ dayNumber: 2, mode: "daily", puzzle });
  assert.match(tileStrip(getPublicView(loaded.state)), /🟥/u);
  assert.equal(formatShareText(getPublicView(loaded.state)), formatShareText(getPublicView(state)));
  assert.deepEqual(JSON.parse(dev.storage.getItem(KEYS.cloudRuns)).runs, {}, "nothing to add");
});

test("merge: another hand of the same level was saved first → its score is the official one, the local cards stay", async () => {
  const server = fakeSupabase();
  const official = cloudRow("user-a", 2, "medium", { wrong: 1 });
  server.db.daily_runs.push(official.row);
  const dev = device(server);
  const { puzzle, entry } = playOn(dev, 2, "medium");                                 // as a guest, a better hand
  await dev.sync.sync();
  assert.notEqual(entry.finalScore, official.entry.finalScore);
  await dev.sync.signInWithEmail("a@example.test", "secret1");
  await dev.sync.sync();
  const summary = dev.store.getGameSummary({ dayNumber: 2, mode: "daily", level: "medium" });
  assert.equal(summary.finalScore, official.entry.finalScore);
  assert.equal(summary.officialDiffers, true);
  assert.equal(stats(dev.store).best.score, official.entry.finalScore, "Stats agree with the leaderboard");
  assert.equal(stats(dev.store).games, 1, "never counted twice");
  assert.ok(dev.store.loadGame({ dayNumber: 2, mode: "daily", puzzle }), "the local hand is still there");
  assert.equal(dev.store.getDeviceEntry(2, "medium").finalScore, entry.finalScore);
  await withDom(() => {
    const { state } = dev.store.loadGame({ dayNumber: 2, mode: "daily", puzzle });
    const el = renderFinish({ view: getPublicView(state), officialScore: summary.finalScore });
    assert.equal(el.find("official-score").textContent, t("finish.officialScore", { score: official.entry.finalScore }));
    assert.equal(renderFinish({ view: getPublicView(state) }).find("official-score"), null);
  });
});

test("merge: a hand in progress of a level finished elsewhere is over (it could not count)", async () => {
  const server = fakeSupabase();
  server.db.daily_runs.push(cloudRow("user-a", 2, "hard").row);
  const dev = device(server, { session: server.session("a@example.test") });
  const puzzle = dayPuzzles(2).puzzleFor("hard");
  dev.store.saveGame({ dayNumber: 2, mode: "daily", state: createGameState(puzzle, { startedAtMs: NOW, mode: "daily" }) });
  assert.equal(dev.store.getDaySummary({ dayNumber: 2, mode: "daily" }).playing, "hard");
  await dev.sync.sync();
  const day = dev.store.getDaySummary({ dayNumber: 2, mode: "daily" });
  assert.equal(day.playing, null);
  assert.equal(day.games.hard.status, "finished");
});

test("merge: guest results go up with the first sign-in and join the account's own", async () => {
  const server = fakeSupabase();
  server.db.daily_runs.push(cloudRow("user-a", 1, "easy").row);
  const dev = device(server);
  playOn(dev, 2, "medium");
  await dev.sync.sync();
  assert.equal(dev.client.getUser().anonymous, true);
  await dev.sync.signInWithEmail("a@example.test", "secret1");
  await dev.sync.sync();
  assert.deepEqual(server.db.daily_runs.map((r) => [r.user_id, r.puzzle_date, r.mode]),
    [["user-a", "2026-12-21", "easy"], ["user-a", "2026-12-22", "medium"]]);
  assert.equal(stats(dev.store).streak, 2);
  assert.equal(dev.store.hasFinishedSave(2, "medium"), true);
});

test("upgrade: results v2.7.0 had copied into the device history move to the account (and leave with it)", async () => {
  const server = fakeSupabase();
  const one = cloudRow("user-a", 1, "easy");
  server.db.daily_runs.push(one.row);
  const storage = createMemoryStorage();
  const old = createLocalStore(storage);
  old.recordDailyResult(one.entry);
  old.cloudStorage().set(OWNERS_KEY, { "1:easy": "user-a" });
  const dev = device(server, { storage, session: server.session("a@example.test") });
  assert.equal(archive(dev.store)[1].badge.tone, "done", "played even before the first sync");
  playOn(dev, 2, "easy");
  await dev.sync.sync();
  assert.deepEqual(dev.store.getDeviceHistory().map((e) => e.dayNumber), [2]);
  assert.deepEqual(dev.store.getHistory().map((e) => e.dayNumber), [1, 2]);
  await dev.sync.signOut();
  assert.deepEqual(dev.store.getHistory().map((e) => e.dayNumber), [2]);
});

// ---------------------------------------------------------------------------------------------------------------
// 3. Accounts on a shared device
// ---------------------------------------------------------------------------------------------------------------
test("isolation: signing out removes the hydrated results at once; the next guest can play and upload the level", async () => {
  const server = fakeSupabase();
  server.db.daily_runs.push(cloudRow("user-a", 1, "easy").row, cloudRow("user-a", 2, "easy").row);
  const dev = device(server, { session: server.session("a@example.test") });
  await dev.sync.sync();
  const before = dev.refreshed;
  await dev.sync.signOut();
  assert.equal(dev.refreshed, before + 1);
  assert.equal(stats(dev.store).empty, true);
  assert.deepEqual(archive(dev.store).map((r) => r.badge.tone), ["unplayed", "unplayed"]);
  assert.deepEqual(levels(dev.store, 2), { easy: "unplayed", medium: "unplayed", hard: "unplayed" });
  assert.equal(dev.storage.getItem(KEYS.cloudRuns), null);
  assert.deepEqual(dev.bridge.get(OWNERS_KEY), {});
  playOn(dev, 2, "easy", { wrong: 1 });
  await dev.sync.sync();
  assert.equal(server.db.daily_runs.filter((r) => r.user_id.startsWith("guest-")).length, 1);
});

test("isolation: account B never sees account A's results; A gets its own back, card order and waiting uploads included", async () => {
  const server = fakeSupabase();
  server.db.daily_runs.push(cloudRow("user-a", 1, "hard").row, cloudRow("user-b", 1, "medium", { wrong: 1 }).row);
  let online = true;
  const dev = device(server, { online: () => online });
  await dev.sync.signInWithEmail("a@example.test", "secret1");
  await dev.sync.sync();
  const played = playOn(dev, 2, "easy", { wrong: 2, blindWrong: true });               // A plays here
  await dev.sync.sync();
  online = false;
  const waiting = playOn(dev, 2, "hard");                                              // … and once more offline
  await dev.sync.sync();
  assert.equal(stats(dev.store).games, 3);
  await dev.sync.signOut();
  assert.deepEqual(dev.store.getHistory().map((e) => `${e.dayNumber}:${e.difficulty}`), ["2:easy", "2:hard"],
    "signed out: what was played here stays");

  online = true;
  await dev.sync.signInWithEmail("b@example.test", "secret1");
  assert.deepEqual(levels(dev.store, 2), { easy: "unplayed", medium: "unplayed", hard: "unplayed" });
  await dev.sync.sync();
  assert.deepEqual(dev.store.getHistory().map((e) => `${e.dayNumber}:${e.difficulty}`), ["1:medium"], "only B's own");
  assert.equal(stats(dev.store).games, 1);
  assert.deepEqual(dev.bridge.get(QUEUE_KEY), []);
  playOn(dev, 2, "easy");                                                              // B plays the same level
  await dev.sync.sync();
  assert.deepEqual(server.db.daily_runs.filter((r) => r.user_id === "user-b").map((r) => r.puzzle_date), ["2026-12-21", "2026-12-22"]);
  assert.equal(server.db.daily_runs.some((r) => r.user_id === "user-b" && r.mode === "hard"), false);

  await dev.sync.signOut();
  await dev.sync.signInWithEmail("a@example.test", "secret1");
  await dev.sync.sync();
  assert.deepEqual(dev.store.getHistory().map((e) => `${e.dayNumber}:${e.difficulty}`), ["1:hard", "2:easy", "2:hard"]);
  const loaded = dev.store.loadGame({ dayNumber: 2, mode: "daily", puzzle: played.puzzle });
  assert.equal(formatShareText(getPublicView(loaded.state)), formatShareText(getPublicView(played.state)));
  assert.equal(server.db.daily_runs.filter((r) => r.user_id === "user-a" && r.mode === "hard" && r.puzzle_date === "2026-12-22").length, 1,
    "A's offline hand went up to A");
  assert.equal(dev.store.getHistoryEntry(2, "hard").finalScore, waiting.entry.finalScore);
  assert.deepEqual(dev.bridge.get(MEMBERS_KEY), ["user-b", "user-a"]);
});

test("isolation: stored results of another user are never read, whatever the session says", () => {
  const storage = createMemoryStorage();
  const store = createLocalStore(storage);
  store.cloudStorage().set(SESSION_KEY, { accessToken: "a", refreshToken: "r", expiresAt: 4e9, user: { id: "user-b", anonymous: false } });
  store.setCloudRuns("user-a", [cloudRow("user-a", 1, "easy").entry]);
  assert.deepEqual(store.getHistory(), []);
  assert.equal(store.getGameSummary({ dayNumber: 1, mode: "daily", level: "easy" }).status, "unplayed");
  device(fakeSupabase(), { storage });                                                 // a start as user B
  assert.equal(storage.getItem(KEYS.cloudRuns), null);
});

test("isolation: rows that arrive after the account changed are dropped", async () => {
  const server = fakeSupabase();
  server.db.daily_runs.push(cloudRow("user-a", 1, "easy").row);
  const dev = device(server, { session: server.session("a@example.test") });
  const { select } = dev.client;
  dev.client.select = async (...args) => {
    const rows = await select(...args);
    if (args[0] === "daily_runs") await dev.client.signOut();
    return rows;
  };
  await dev.sync.sync();
  assert.deepEqual(dev.store.getHistory(), []);
});

// ---------------------------------------------------------------------------------------------------------------
// 4. No connection
// ---------------------------------------------------------------------------------------------------------------
test("offline / server errors: hydration fails quietly, local play goes on, the next round catches up", async (ctx) => {
  const noise = ["log", "warn", "error"].map((name) => ctx.mock.method(console, name, () => {}));
  const server = fakeSupabase();
  server.db.daily_runs.push(cloudRow("user-a", 1, "easy").row);
  const dev = device(server, { session: server.session("a@example.test") });
  const { entry } = playOn(dev, 2, "easy");
  for (const [setup, status] of [[{ offline: true, fail: null }, "offline"], [{ offline: false, fail: 503 }, "error"],
                                 [{ offline: false, fail: 400 }, "error"]]) {
    Object.assign(server, setup);
    await dev.sync.sync();
    assert.equal(dev.sync.account().status, status);
    assert.deepEqual(dev.store.getHistory(), [entry], "local results untouched");
  }
  Object.assign(server, { offline: false, fail: null });
  await dev.sync.sync();
  assert.equal(dev.sync.account().status, "idle");
  assert.equal(stats(dev.store).streak, 2);
  server.offline = true;
  await dev.sync.sync();
  assert.equal(stats(dev.store).streak, 2, "a later failure keeps what is known");
  assert.equal(noise.reduce((n, m) => n + m.mock.callCount(), 0), 0, "nothing in the console");
});

// ---------------------------------------------------------------------------------------------------------------
// 5. A result without its cards: summary screen and Share Result
// ---------------------------------------------------------------------------------------------------------------
test("cloud-only result: the summary and the share text are complete for a won hand, and honest for a lost one", async () => {
  const won = cloudRow("user-a", 2, "easy", { wrong: 1, tools: 1 });
  const lost = cloudRow("user-a", 2, "medium", { wrong: 2, blindWrong: true });
  assert.ok(lost.entry.errors > 2);
  const day = dayPuzzles(2);
  const wonView = buildRecordView(won.entry, day.puzzleFor("easy"));
  const lostView = buildRecordView(lost.entry, day.puzzleFor("medium"));
  assert.equal(tileStrip(wonView), "🟩🟩🟩🟩🟩🟩", "a won hand has every card in place");
  assert.equal(hasTiles(lostView), false);
  try {
    for (const lang of ["en", "tr"]) {
      await i18n.setLanguage(lang);
      const wonText = formatShareText(wonView).split("\n");
      assert.match(wonText[1], new RegExp(`^🏆 ${won.entry.finalScore} .* ⏱️ 8\\.0s$`, "u"));
      assert.equal(wonText[2], "🟩🟩🟩🟩🟩🟩");
      assert.match(wonText[3], /^🛡️ 1\/2 · 🔍 1/u);
      const lostText = formatShareText(lostView);
      assert.doesNotMatch(lostText, /undefined|null|NaN|🟩|🟨|🟥|🕶|🔥/u);
      assert.match(lostText, /^6️⃣ SixUp #2 — .+\n🏆 \d+ .+\n🛡️ 0\/2\n\nhttps:\/\/nexxus61\.github\.io\/SixUp\//u);
      assert.doesNotMatch(formatShareText({ ...lostView, elapsedMs: null }), /⏱|NaN/u);
      assert.equal(buildShareCardModel(wonView).slots.length, 6);
      await withDom(() => {
        const { games } = { games: { easy: { status: "finished", finalScore: 1 }, medium: { status: "finished", finalScore: 1 }, hard: { status: "unplayed" } } };
        for (const view of [wonView, lostView, { ...lostView, elapsedMs: null, correctCount: null, difficultyStars: null }]) {
          const el = renderFinish({ view, onShareResult() {}, onShareCard() {},
                                    modes: { preview: day.preview, games, onPlay() {}, onView() {} } });
          assert.equal(el.attributes.id, "record-summary");
          assert.ok(el.find("finish-score").textContent.startsWith(String(view.finalScore)));
          assert.equal(el.find("record-note").textContent, t("finish.synced"));
          assert.ok(el.find("share-result-btn") && el.find("countdown-time") && el.find("play-hard-btn"));
          assert.equal(Boolean(el.find("share-card-btn")), view.won, "no card image without tiles");
          assert.doesNotMatch(el.textContent, /undefined|null|NaN/);
        }
      });
    }
  } finally {
    await i18n.setLanguage("en");
  }
  assert.throws(() => buildRecordView({ scoringVersion: 1 }, {}), TypeError);
});

// ---------------------------------------------------------------------------------------------------------------
// 6. Wiring, texts, storage
// ---------------------------------------------------------------------------------------------------------------
test("wiring: main.js redraws on arriving results; new texts exist in EN and TR; new files are precached", () => {
  const main = read("src/main.js");
  assert.match(main, /onHistoryChange: guard\(refreshProgress\)/);
  assert.match(main, /if \(drawers\.archive\.isOpen\(\)\) showArchive\(\);/);
  const placeholders = (text) => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const key of ["finish.synced", "finish.officialScore", "toast.playedElsewhere"]) {
    assert.ok(EN[key] && TR[key] && EN[key] !== TR[key], key);
    assert.deepEqual(placeholders(EN[key]), placeholders(TR[key]), key);
  }
  const sw = read("sw.js");
  for (const file of ["./src/cloud/hydration.js", "./src/ui/recordView.js"]) assert.ok(sw.includes(`"${file}"`), file);
  const [, major, minor] = /const APP_VERSION = "(\d+)\.(\d+)\.\d+"/.exec(sw);
  assert.ok(Number(major) > 2 || Number(minor) >= 8);
});

test("RLS: migration 001 lets a signed-in player read exactly the own daily_runs rows (no new migration needed)", () => {
  const sql = read("supabase/migrations/001_phase_4c.sql");
  assert.match(sql, /create policy daily_runs_select_own on public\.daily_runs for select to authenticated\s+using \(user_id = \(select auth\.uid\(\)\)\);/);
  assert.match(sql, /grant select, insert, delete on public\.daily_runs to authenticated;/);
  assert.match(sql, /revoke all on public\.profiles, public\.daily_runs, public\.telemetry_v2 from anon;/);
});

test("storage: another calendar epoch clears the account's results and the ones set aside", () => {
  const storage = createMemoryStorage({ [KEYS.cloudRuns]: "{}", [KEYS.cloudStash]: "{}", [KEYS.epoch]: "2026-12-15" });
  createLocalStore(storage).adoptEpoch();
  assert.equal(storage.getItem(KEYS.cloudRuns), null);
  assert.equal(storage.getItem(KEYS.cloudStash), null);
});

test("Archive on phones: a played day's score badge goes under the title instead of squeezing it", () => {
  const css = readFileSync(new URL("../src/styles/main.css", import.meta.url), "utf8");
  assert.match(css, /\.sheet \.archive-list \{[^}]*padding: 0;/, "beats the .sheet ul indent");
  assert.match(css, /@media \(max-width: 479\.98px\) \{\s*\.archive-row > \.badge--done \{ grid-column: 2 \/ -1;/);
});
