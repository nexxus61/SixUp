// SixUp 4B-1 tests — local saves, future-day guard, warning badge rules, loader, UI text helpers and the
// static PWA shell. No DOM and no network: data files are served to the loader by a fake fetch.
// Run: node --test "tests-js/**/*.test.mjs"

import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  createGameState, getArchiveDayNumbers, getPublicView, lockSlot, reorderUnlocked, swapSlots,
} from "../src/engine/index.js";
import { LoadError, loadPuzzle, resolveAllowedDay } from "../src/data/loader.js";
import {
  KEYS, createLocalStore, createMemoryStorage, restoreGameState, serializeGameState,
} from "../src/storage/localStore.js";
import {
  clearWarningOnMove, updateWarningOnLock, warningFromLockEvent, warningText,
} from "../src/ui/warningState.js";
import {
  labelSizeClass, rankChangeText, rejectedDayMessage, scoreBreakdownText, splitSortLabel,
} from "../src/ui/labels.js";
import { resolveTheme } from "../src/ui/theme.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const T0 = 1_800_000_000_000;

/** fetch() over the repository files, as if the site were served at baseUrl. */
function fakeFetch(basePath = "/SixUp/") {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    const { pathname } = new URL(url);
    if (!pathname.startsWith(basePath)) return { ok: false, status: 404, json: async () => ({}) };
    const file = join(ROOT, decodeURIComponent(pathname.slice(basePath.length)));
    if (!existsSync(file)) return { ok: false, status: 404, json: async () => ({}) };
    const text = readFileSync(file, "utf8");
    return { ok: true, status: 200, json: async () => JSON.parse(text) };
  };
  fn.calls = calls;
  return fn;
}

const BASE = "https://nexxus61.github.io/SixUp/";
const load = (dayNumber) => loadPuzzle({ dayNumber, baseUrl: BASE, fetchFn: fakeFetch() });

/** Move the solution card for slot i into slot i (swap), then lock slot i. */
function placeAndLock(state, i, nowMs) {
  const k = state.slots.findIndex((s) => s.cardId === state.puzzle.solutionIds[i]);
  return lockSlot(k === i ? state : swapSlots(state, i, k), i, nowMs);
}

/** A game with: slot 0 locked correct, then a shield break on a card that is 1 or 2+ spots off. */
async function midGame(dayNumber = 5) {
  const { puzzle } = await load(dayNumber);
  let state = createGameState(puzzle, { startedAtMs: T0 });
  state = placeAndLock(state, 0, T0 + 2000).state;
  const wrong = state.slots.findIndex((s, i) => s.lockState === "unlocked" && s.cardId !== puzzle.solutionIds[i]);
  const r = lockSlot(state, wrong, T0 + 4000);
  assert.equal(r.event.type, "shield-broken");
  return { puzzle, state: r.state, event: r.event, badge: warningFromLockEvent(r.event) };
}

function finishNeutral(state, startMs) {
  let s = state;
  let t = startMs;
  while (s.status === "playing") {
    const i = s.slots.findIndex((slot) => slot.lockState === "unlocked");
    s = lockSlot(s, i, (t += 1000)).state;
  }
  return s;
}

// ===========================================================================
// 1. localStore
// ===========================================================================
test("localStore: an active game survives a reload (state, locks, shield, badge)", async () => {
  const { puzzle, state, badge } = await midGame();
  const backing = createMemoryStorage();
  assert.equal(createLocalStore(backing).saveGame({ dayNumber: 5, mode: "daily", state, warningBadge: badge }), true);
  const raw = JSON.parse(backing.getItem(KEYS.game("daily", 5)));
  assert.equal(raw.v, 1);
  assert.equal(JSON.stringify(raw).includes("solutionIds"), false);           // the answer is not stored

  const restored = createLocalStore(backing).loadGame({ dayNumber: 5, mode: "daily", puzzle });
  assert.ok(restored);
  for (const key of ["mode", "slots", "shieldIntact", "preShieldCorrectCount", "shieldEvent", "shieldBreakCardId",
                     "status", "startedAtMs", "finishedAtMs", "lockHistory", "isLeaderboardEligible", "result"]) {
    assert.deepEqual(restored.state[key], state[key], key);
  }
  assert.deepEqual(restored.warningBadge, badge);
  assert.ok(Object.isFrozen(restored.state) && Object.isFrozen(restored.state.slots[0]));
  // the restored game plays on exactly like the original
  const a = getPublicView(finishNeutral(state, T0 + 10_000));
  const b = getPublicView(finishNeutral(restored.state, T0 + 10_000));
  assert.deepEqual(b, a);
});

test("localStore: startedAtMs is kept, so the real-clock timer continues after a reload", async () => {
  const { puzzle, state } = await midGame();
  const backing = createMemoryStorage();
  createLocalStore(backing, { now: () => T0 + 5000 }).saveGame({ dayNumber: 5, mode: "daily", state });
  const later = createLocalStore(backing).loadGame({ dayNumber: 5, mode: "daily", puzzle }).state;
  assert.equal(later.startedAtMs, T0);                                         // never reset to "now"
  const nowAfterReload = T0 + 47_000;
  assert.equal(nowAfterReload - later.startedAtMs, 47_000);                    // timer = Date.now() − startedAtMs
  const done = finishNeutral(later, nowAfterReload);
  assert.equal(done.result.elapsedMs, done.finishedAtMs - T0);
  // a save with a broken start time is refused instead of restarting the clock
  const bad = JSON.parse(backing.getItem(KEYS.game("daily", 5)));
  bad.state.startedAtMs = "1800000000000";
  backing.setItem(KEYS.game("daily", 5), JSON.stringify(bad));
  assert.equal(createLocalStore(backing).loadGame({ dayNumber: 5, mode: "daily", puzzle }), null);
});

test("localStore: a finished game comes back with its result recomputed by the engine", async () => {
  const { puzzle, state } = await midGame();
  const done = finishNeutral(state, T0 + 8000);
  const backing = createMemoryStorage();
  const store = createLocalStore(backing);
  store.saveGame({ dayNumber: 5, mode: "daily", state: done });
  const back = store.loadGame({ dayNumber: 5, mode: "daily", puzzle }).state;
  assert.equal(back.status, "finished");
  assert.deepEqual(back.result, done.result);
  assert.deepEqual(getPublicView(back), getPublicView(done));
  // an edited save cannot raise the score: G0 inflated -> refused; result is never read from storage
  const edited = JSON.parse(backing.getItem(KEYS.game("daily", 5)));
  edited.state.result = { score: { total: 1000 } };
  backing.setItem(KEYS.game("daily", 5), JSON.stringify(edited));
  assert.deepEqual(store.loadGame({ dayNumber: 5, mode: "daily", puzzle }).state.result, done.result);
  edited.state.preShieldCorrectCount = 4;
  backing.setItem(KEYS.game("daily", 5), JSON.stringify(edited));
  assert.equal(store.loadGame({ dayNumber: 5, mode: "daily", puzzle }), null);
});

test("localStore: broken or mismatching saves are dropped safely", async () => {
  const { puzzle, state, badge } = await midGame();
  const key = KEYS.game("daily", 5);
  const backing = createMemoryStorage();
  const store = createLocalStore(backing);

  backing.setItem(key, "{not json");
  assert.equal(store.loadGame({ dayNumber: 5, mode: "daily", puzzle }), null);
  assert.equal(backing.getItem(key), null);                                   // corrupt entry removed

  const good = () => {
    store.saveGame({ dayNumber: 5, mode: "daily", state, warningBadge: badge });
    return JSON.parse(backing.getItem(key));
  };
  const tamper = [
    (r) => { r.state.slots[0].cardId = "Q-NOT-IN-PUZZLE"; },
    (r) => { [r.state.slots[0], r.state.slots[1]] = [r.state.slots[1], r.state.slots[0]]; },   // locked-correct moved
    (r) => { r.state.slots[1].lockState = "locked-gold"; },
    (r) => { r.state.shieldIntact = true; },
    (r) => { r.state.status = "finished"; },
    (r) => { r.state.lockHistory = "nope"; },
    (r) => { r.state.shieldEvent.severity = "blue"; },
    (r) => { r.v = 2; },
    (r) => { r.puzzleCheck += 1; },
    (r) => { r.categoryId = "other"; },
    (r) => { r.mode = "archive"; },
    (r) => null,
  ];
  for (const [n, edit] of tamper.entries()) {
    const record = good();
    const replaced = edit(record);
    backing.setItem(key, replaced === null ? "null" : JSON.stringify(record));
    assert.equal(store.loadGame({ dayNumber: 5, mode: "daily", puzzle }), null, `tamper case ${n}`);
  }
  // a save from another day's puzzle never resumes on today's cards
  good();
  const { puzzle: other } = await load(6);
  assert.equal(store.loadGame({ dayNumber: 5, mode: "daily", puzzle: other }), null);
  // a badge that no longer matches the board is dropped, the game is kept
  const record = good();
  record.warningBadge.slotIndex = (record.warningBadge.slotIndex + 1) % 6;
  backing.setItem(key, JSON.stringify(record));
  const kept = store.loadGame({ dayNumber: 5, mode: "daily", puzzle });
  assert.ok(kept.state);
  assert.equal(kept.warningBadge, null);
  // daily and archive saves never overwrite each other
  store.saveGame({ dayNumber: 5, mode: "archive", state: createGameState(puzzle, { startedAtMs: T0, mode: "archive" }) });
  assert.equal(store.loadGame({ dayNumber: 5, mode: "archive", puzzle }).state.isLeaderboardEligible, false);
  assert.ok(store.loadGame({ dayNumber: 5, mode: "daily", puzzle }).state.isLeaderboardEligible);
});

test("localStore: serialize/restore helpers are pure and refuse bad input", async () => {
  const { puzzle, state } = await midGame();
  const saved = serializeGameState(state);
  assert.equal("puzzle" in saved, false);
  assert.deepEqual(restoreGameState(JSON.parse(JSON.stringify(saved)), puzzle).slots, state.slots);
  assert.equal(restoreGameState(null, puzzle), null);
  assert.equal(restoreGameState({ ...saved, slots: saved.slots.slice(0, 5) }, puzzle), null);
  assert.equal(restoreGameState({ ...saved, mode: "practice" }, puzzle), null);
});

test("localStore: theme preference", () => {
  const backing = createMemoryStorage();
  const store = createLocalStore(backing);
  assert.equal(store.getTheme(), "system");
  assert.equal(store.setTheme("dark"), true);
  assert.equal(createLocalStore(backing).getTheme(), "dark");
  assert.equal(backing.getItem("sixup:v1:theme"), "dark");                    // read by index.html before paint
  store.setTheme("light");
  assert.equal(store.getTheme(), "light");
  backing.setItem(KEYS.theme, "purple");
  assert.equal(store.getTheme(), "system");
  assert.throws(() => store.setTheme("purple"), RangeError);
  assert.equal(resolveTheme("system", true), "dark");
  assert.equal(resolveTheme("system", false), "light");
  assert.equal(resolveTheme("light", true), "light");
  assert.equal(resolveTheme("dark", false), "dark");
});

test("localStore: sync key is created once and then reused", () => {
  const backing = createMemoryStorage();
  let made = 0;
  const gen = () => { made += 1; return "SIXUP-ABCD-EFGH"; };
  const store = createLocalStore(backing);
  assert.equal(store.getOrCreateSyncKey(gen), "SIXUP-ABCD-EFGH");
  assert.equal(createLocalStore(backing).getOrCreateSyncKey(gen), "SIXUP-ABCD-EFGH");
  assert.equal(made, 1);
  backing.setItem(KEYS.syncKey, " sixup abcd efgh ");
  assert.equal(store.getOrCreateSyncKey(gen), "SIXUP-ABCD-EFGH");
  assert.equal(backing.getItem(KEYS.syncKey), "SIXUP-ABCD-EFGH");             // normalised in place
  assert.equal(made, 1);
  backing.setItem(KEYS.syncKey, "SIXUP-0000-1111");                            // invalid -> replaced
  assert.match(store.getOrCreateSyncKey(), /^SIXUP-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
});

test("localStore: blocked storage (e.g. Safari private mode) never throws", async () => {
  const throwing = {
    get length() { throw new Error("SecurityError"); },
    key() { throw new Error("SecurityError"); },
    getItem() { throw new Error("SecurityError"); },
    setItem() { throw new Error("QuotaExceededError"); },
    removeItem() { throw new Error("SecurityError"); },
  };
  const store = createLocalStore(throwing);
  assert.equal(store.persistent, false);                                        // falls back to memory
  assert.equal(store.setTheme("dark"), true);
  assert.equal(store.getTheme(), "dark");
  assert.match(store.getOrCreateSyncKey(), /^SIXUP-/);
  const { puzzle, state } = await midGame();
  assert.equal(store.saveGame({ dayNumber: 5, mode: "daily", state }), true);
  assert.ok(store.loadGame({ dayNumber: 5, mode: "daily", puzzle }));

  // storage that works at first and then runs out of space
  let full = false;
  const backing = createMemoryStorage();
  const flaky = { ...backing, get length() { return backing.length; }, key: backing.key, getItem: backing.getItem,
                  removeItem: backing.removeItem,
                  setItem: (k, v) => { if (full) throw new Error("QuotaExceededError"); backing.setItem(k, v); } };
  const s2 = createLocalStore(flaky);
  assert.equal(s2.persistent, true);
  full = true;
  assert.equal(s2.saveGame({ dayNumber: 5, mode: "daily", state }), false);
  assert.equal(s2.setTheme("dark"), false);
  assert.equal(createLocalStore(null).persistent, false);
  assert.equal(createLocalStore(undefined).persistent, false);                  // Node has no localStorage
});

test("localStore: old saves are pruned", async () => {
  const { puzzle } = await load(5);
  const backing = createMemoryStorage({ "sixup:v1:theme": "dark", "other-app": "x" });
  const store = createLocalStore(backing);
  for (const day of [1, 2, 3, 9, 10]) {
    store.saveGame({ dayNumber: day, mode: "daily", state: createGameState(puzzle, { startedAtMs: T0 }) });
  }
  assert.equal(store.pruneGames(3), 2);
  const keys = Array.from({ length: backing.length }, (_, i) => backing.key(i)).sort();
  assert.deepEqual(keys, ["other-app", "sixup:v1:game:daily:10", "sixup:v1:game:daily:3", "sixup:v1:game:daily:9",
                          "sixup:v1:theme"]);
});

// ===========================================================================
// 2. Future-day guard
// ===========================================================================
test("resolveAllowedDay: only today (daily) and the last 7 days (archive) can be opened", () => {
  const today = 20;
  assert.deepEqual(resolveAllowedDay(null, today), { dayNumber: 20, mode: "daily", rejected: false, reason: null });
  assert.deepEqual(resolveAllowedDay("", today), { dayNumber: 20, mode: "daily", rejected: false, reason: null });
  assert.deepEqual(resolveAllowedDay("20", today), { dayNumber: 20, mode: "daily", rejected: false, reason: null });
  for (const future of [21, "21", 999, "999", 1e9]) {
    assert.deepEqual(resolveAllowedDay(future, today), { dayNumber: 20, mode: "daily", rejected: true, reason: "future" },
      String(future));
  }
  for (const day of getArchiveDayNumbers(today, 7)) {
    assert.deepEqual(resolveAllowedDay(String(day), today), { dayNumber: day, mode: "archive", rejected: false, reason: null });
  }
  assert.deepEqual(getArchiveDayNumbers(today, 7), [19, 18, 17, 16, 15, 14, 13]);
  for (const old of [12, 5, 1]) {
    assert.deepEqual(resolveAllowedDay(old, today), { dayNumber: 20, mode: "daily", rejected: true, reason: "too-old" });
  }
  for (const junk of ["0", "-3", "1.5", "4e2", "abc", "12abc", " ", "0x10"]) {
    const r = resolveAllowedDay(junk, today);
    assert.equal(r.rejected, true, JSON.stringify(junk));
    assert.equal(r.dayNumber, today);
    assert.equal(r.mode, "daily");
  }
  // day 1 has no archive; day 4 can open days 1..3
  assert.equal(resolveAllowedDay(1, 1).rejected, false);
  assert.equal(resolveAllowedDay(2, 1).reason, "future");
  assert.equal(resolveAllowedDay(1, 4).mode, "archive");
  assert.throws(() => resolveAllowedDay(1, 0), RangeError);
  assert.match(rejectedDayMessage("future"), /isn't out yet/);
  assert.match(rejectedDayMessage("too-old"), /last 7 days/);
  assert.match(rejectedDayMessage("invalid"), /isn't available/);
});

// ===========================================================================
// 3. Warning badge rules
// ===========================================================================
test("warningState: badge created by a shield break, kept for unrelated moves", async () => {
  const { state, badge, event } = await midGame();
  assert.deepEqual(badge, { cardId: event.cardId, slotIndex: event.slotIndex, severity: event.severity, distance: event.distance });
  assert.equal(warningFromLockEvent({ type: "locked-correct", slotIndex: 1 }), null);
  assert.equal(warningText(badge), badge.severity === "yellow" ? "1 spot away" : "2+ spots away");
  assert.equal(warningText(null), "");
  const others = state.slots.map((s, i) => i).filter((i) => i !== badge.slotIndex && state.slots[i].lockState === "unlocked");
  assert.ok(others.length >= 2);
  // two unrelated cards swap: the warned card stays -> badge stays
  const swapped = swapSlots(state, others[0], others[1]);
  assert.equal(clearWarningOnMove(badge, swapped), badge);
  // a drag that does not cross the warned card's slot keeps it too
  const [a, b] = others.filter((i) => (i < badge.slotIndex) === (others[0] < badge.slotIndex)).slice(0, 2);
  if (a !== undefined && b !== undefined) {
    const dragged = reorderUnlocked(state, a, b);
    assert.equal(dragged.slots[badge.slotIndex].cardId, badge.cardId);
    assert.equal(clearWarningOnMove(badge, dragged), badge);
  }
  // locking another card keeps it; a no-op keeps it
  const other = lockSlot(state, others[0], T0 + 9000);
  assert.equal(updateWarningOnLock(badge, other.event, other.state), badge);
  assert.equal(updateWarningOnLock(badge, { type: "noop" }, state), badge);
});

test("warningState: badge cleared by direct drag, tap-to-swap, indirect shift, re-lock and finish", async () => {
  const { state, badge } = await midGame();
  const w = badge.slotIndex;
  const open = state.slots.map((s, i) => i).filter((i) => state.slots[i].lockState === "unlocked");
  const other = open.find((i) => i !== w);
  // 1a. the warned card is dragged
  assert.equal(clearWarningOnMove(badge, reorderUnlocked(state, w, other)), null);
  // 1b. the warned card is tap-swapped
  assert.equal(clearWarningOnMove(badge, swapSlots(state, w, other)), null);
  assert.equal(clearWarningOnMove(badge, swapSlots(state, other, w)), null);
  // 2. another card is dragged across the warned slot, shifting the warned card
  const before = open.filter((i) => i < w);
  const after = open.filter((i) => i > w);
  const [from, to] = before.length ? [before[0], after.length ? after[after.length - 1] : w] : [after[after.length - 1], w];
  const shifted = reorderUnlocked(state, from, to);
  assert.notEqual(shifted.slots[w].cardId, badge.cardId);
  assert.equal(clearWarningOnMove(badge, shifted), null);
  // 3. the warned card is locked again without moving
  const relock = lockSlot(state, w, T0 + 9000);
  assert.equal(relock.event.type, "locked-neutral");
  assert.equal(updateWarningOnLock(badge, relock.event, relock.state), null);
  // 3b. the game finishes
  const done = finishNeutral(state, T0 + 9000);
  assert.equal(clearWarningOnMove(badge, done), null);
  assert.equal(updateWarningOnLock(badge, { type: "locked-neutral", slotIndex: 99, finished: true }, done), null);
  assert.equal(clearWarningOnMove(null, state), null);
});

// ===========================================================================
// Loader and UI text helpers
// ===========================================================================
test("loader: builds the same puzzle as the engine, from paths relative to the page", async () => {
  const fetchFn = fakeFetch("/SixUp/");
  const { puzzle, spec, manifest } = await loadPuzzle({ dayNumber: 5, baseUrl: BASE, fetchFn });
  assert.deepEqual(fetchFn.calls.map((c) => c.url), [
    "https://nexxus61.github.io/SixUp/data/manifest.json",
    `https://nexxus61.github.io/SixUp/${spec.file}`,
  ]);
  assert.equal(manifest.categoryCount, 31);
  assert.equal(puzzle.dayNumber, 5);
  assert.equal(puzzle.solutionIds.length, 6);
  assert.equal(puzzle.sortLabel, JSON.parse(readFileSync(join(ROOT, spec.file), "utf8")).directions[spec.direction]);
  // the same at the site root
  const rootFetch = fakeFetch("/");
  const fromRoot = await loadPuzzle({ dayNumber: 5, baseUrl: "http://127.0.0.1:8080/", fetchFn: rootFetch });
  assert.deepEqual(fromRoot.puzzle, puzzle);
  assert.equal(rootFetch.calls[0].url, "http://127.0.0.1:8080/data/manifest.json");
});

test("loader: network errors, HTTP errors, bad JSON and mismatching files raise LoadError", async () => {
  const fail = (fn) => assert.rejects(loadPuzzle({ dayNumber: 5, baseUrl: BASE, fetchFn: fn }), LoadError);
  await fail(async () => { throw new TypeError("Failed to fetch"); });
  await fail(async () => ({ ok: false, status: 503, json: async () => ({}) }));
  await fail(async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError("bad"); } }));
  await fail(async () => ({ ok: true, status: 200, json: async () => ({ categories: "nope" }) }));
  const real = fakeFetch();
  await fail(async (url, init) => {
    const r = await real(url, init);
    if (!url.includes("/categories/")) return r;
    const data = await r.json();
    return { ok: true, status: 200, json: async () => ({ ...data, id: "something-else" }) };
  });
  await assert.rejects(loadPuzzle({ dayNumber: 5, baseUrl: BASE, fetchFn: null }), LoadError);
});

test("labels: every real category's sort label splits into two anchors", () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, "data", "manifest.json"), "utf8"));
  for (const c of manifest.categories) {
    const data = JSON.parse(readFileSync(join(ROOT, c.file), "utf8"));
    for (const dir of ["asc", "desc"]) {
      const { top, bottom } = splitSortLabel(data.directions[dir], dir);
      assert.ok(top && bottom && !top.includes("→") && !bottom.includes("→"), `${c.id} ${dir}`);
      assert.equal(`${top} → ${bottom}`, data.directions[dir]);
    }
  }
  assert.deepEqual(splitSortLabel(undefined, "desc"), { top: "Highest", bottom: "Lowest" });
  assert.deepEqual(splitSortLabel("no arrow", "asc"), { top: "Lowest", bottom: "Highest" });
  assert.equal(labelSizeClass("Seoul"), "");
  assert.equal(labelSizeClass("Sgt. Pepper's Lonely Hearts Club Band plus more"), "label--long");
  assert.equal(labelSizeClass("The Rise and Fall of Ziggy Stardust and the Spiders from Mars"), "label--xlong");
  assert.equal(rankChangeText({ playerRank: 3, actualRank: 4 }), "You #3 → Actual #4");
});

test("labels: one-line score breakdown for every tier", async () => {
  const { puzzle } = await load(5);
  let perfect = createGameState(puzzle, { startedAtMs: T0 });
  for (let i = 0; i < 5; i += 1) perfect = placeAndLock(perfect, i, T0 + 1000 * (i + 1)).state;
  assert.equal(scoreBreakdownText(getPublicView(perfect)), "Placement 880 · Order 15/15 · G₀ — · Speed +120");
  const { state } = await midGame();
  const partial = getPublicView(finishNeutral(state, T0 + 20_000));
  const s = partial.score;
  assert.equal(scoreBreakdownText(partial), `Placement ${s.basePoints} · Order ${partial.orderAccuracy.correctPairs}/15`
    + `${s.orderAccuracyBonus ? ` +${s.orderAccuracyBonus}` : ""} · G₀ 1 +15 · Speed +${s.speedBonus}`);
});

// ===========================================================================
// Static PWA shell
// ===========================================================================
function pngSize(file) {
  const buf = readFileSync(file);
  assert.equal(buf.subarray(1, 4).toString("ascii"), "PNG", file);
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

test("shell: index.html, manifest and icons use relative paths and the right settings", () => {
  const html = readFileSync(join(ROOT, "index.html"), "utf8");
  assert.match(html, /<meta name="viewport" content="[^"]*viewport-fit=cover/);
  assert.match(html, /<meta name="theme-color" content="#0D1117">/);
  assert.match(html, /<link rel="manifest" href="\.\/manifest\.webmanifest">/);
  assert.match(html, /<link rel="apple-touch-icon" sizes="180x180" href="\.\/icons\/apple-touch-icon\.png">/);
  assert.match(html, /<script type="module" src="\.\/src\/main\.js"><\/script>/);
  assert.ok(html.includes(`"${KEYS.theme}"`), "the pre-paint theme script reads the same storage key");
  // the only absolute hrefs: the canonical URL of the published game and its EN / TR alternates (share
  // previews, search); every asset stays relative
  const absolute = [
    '<link rel="canonical" href="https://nexxus61.github.io/SixUp/">',
    '<link rel="alternate" hreflang="en" href="https://nexxus61.github.io/SixUp/">',
    '<link rel="alternate" hreflang="tr" href="https://nexxus61.github.io/SixUp/tr/">',
    '<link rel="alternate" hreflang="x-default" href="https://nexxus61.github.io/SixUp/">',
  ];
  let relativeOnly = html;
  for (const tag of absolute) {
    assert.ok(relativeOnly.includes(tag), tag);
    relativeOnly = relativeOnly.replace(tag, "");
  }
  for (const [, url] of relativeOnly.matchAll(/(?:href|src)="([^"]+)"/g)) {
    assert.ok(url.startsWith("./"), `relative path expected: ${url}`);
    assert.ok(existsSync(join(ROOT, url.split("?")[0])), `missing file: ${url}`);
  }
  const manifest = JSON.parse(readFileSync(join(ROOT, "manifest.webmanifest"), "utf8"));
  assert.equal(manifest.name, "SixUp");
  assert.equal(manifest.short_name, "SixUp");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.background_color, "#0D1117");
  assert.equal(manifest.theme_color, "#0D1117");
  assert.equal(manifest.start_url, "./");
  for (const icon of manifest.icons) {
    const file = join(ROOT, icon.src.split("?")[0]);
    assert.ok(icon.src.startsWith("./") && existsSync(file), icon.src);
    if (icon.type === "image/png") assert.deepEqual(pngSize(file), icon.sizes.split("x").map(Number));
  }
  assert.deepEqual(pngSize(join(ROOT, "icons", "apple-touch-icon.png")), [180, 180]);
  assert.deepEqual(pngSize(join(ROOT, "icons", "favicon-32x32.png")), [32, 32]);
  assert.deepEqual(pngSize(join(ROOT, "icons", "favicon-16x16.png")), [16, 16]);
  assert.deepEqual(pngSize(join(ROOT, "assets", "logo-badge.png")), [256, 256]);
  assert.equal(existsSync(join(ROOT, "assets", "icon.svg")), false);
});

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sourceFiles(path) : [path];
  });
}

test("shell: Supabase only in src/cloud/, no network beyond the data files and the cloud client, no sounds, vibration or keyboard shortcuts", () => {
  const files = [...sourceFiles(join(ROOT, "src")), join(ROOT, "index.html")];
  const cloudFile = (file) => file.includes(`${join("src", "cloud")}`);
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    // Phase 4C-1: the Supabase client lives in src/cloud/ (main.js only names it in comments and loads it lazily)
    if (!cloudFile(file) && !file.endsWith("main.js")) assert.doesNotMatch(text, /supabase/i, file);
    assert.doesNotMatch(text, /navigator\.vibrate|new Audio\(|AudioContext/, file);
    assert.doesNotMatch(text, /addEventListener\(\s*["']key(down|up|press)/, file);
    assert.doesNotMatch(text, /fetch\(\s*["'`]\/|["'`]\/(data|src|assets)\//, `${file}: root-absolute path`);
    // the only outside addresses are pages a player may open with a click (never fetched): the Wikidata page
    // that verifies a card, and the GitHub "new issue" form of a bug report / idea
    const allowed = file.endsWith("sourceLinks.js") ? "|www\\.wikidata\\.org\\/wiki\\/"
      : file.endsWith("feedback.js") ? "|github\\.com\\/nexxus61\\/SixUp\\/issues\\/new"
      // the configured Supabase project URL (docs/supabase-setup.md); the client reads it, never fetched elsewhere
      : file.endsWith(join("src", "cloud", "config.js")) ? "|[a-z0-9]{20}\\.supabase\\.co\\b" : "";
    assert.doesNotMatch(text, new RegExp(`https?:\\/\\/(?!nexxus61\\.github\\.io\\/SixUp\\/|www\\.w3\\.org\\/2000\\/svg${allowed})`),
      `${file}: external URL`);
  }
  const fetchers = files.filter((f) => /\bfetch(Fn)?\(/.test(readFileSync(f, "utf8")));
  assert.deepEqual(fetchers.map((f) => f.slice(ROOT.length + 1)).sort(),
    ["src/cloud/supabaseClient.js", "src/data/loader.js"]);
});

test("shell: theme tokens match the Midnight Slate palette", () => {
  const css = readFileSync(join(ROOT, "src", "styles", "tokens.css"), "utf8");
  const dark = css.slice(css.indexOf(':root[data-theme="dark"]'), css.indexOf("@media (prefers-color-scheme: dark)"));
  for (const v of ["#0D1117", "#161B22", "#1F2631", "#2B3340", "#F0F6FC", "#8B949E", "#6366F1", "#818CF8", "#FBBF24",
                   "#F87171", "rgba(16, 185, 129, 0.12)"]) assert.ok(dark.includes(v), `dark ${v}`);
  const light = css.slice(0, css.indexOf(':root[data-theme="dark"]'));
  for (const v of ["#F8FAFC", "#FFFFFF", "#EEF2F7", "#D8E0EA", "#0F172A", "#475569", "#4F46E5", "#4338CA", "#B45309",
                   "#DC2626", "#10B981", "#F59E0B", "#EF4444", "#64748B", "rgba(16, 185, 129, 0.10)", "14px"]) {
    assert.ok(light.includes(v), `light ${v}`);
  }
  const main = readFileSync(join(ROOT, "src", "styles", "main.css"), "utf8");
  for (const v of ["tabular-nums", "touch-action: none", "100dvh", "env(safe-area-inset-top)", "line-height: 1.2",
                   "@media (min-width: 640px)", "@media (min-width: 1025px)", "@media (max-width: 639.98px)", "cursor: grab"]) {
    assert.ok(main.includes(v), `main.css ${v}`);
  }
});
