// SixUp engine tests — scoring, lock state machine, public view, share card, sync key, end-to-end.
// Run: node --test "tests-js/**/*.test.mjs"   (Node built-in runner, no dependencies, no network)

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import * as engine from "../src/engine/index.js";

const {
  calculateScore, computeOrderAccuracy, computeSpeedFactor, createGameState, createPuzzle, drawDailyHand,
  formatDuration, formatShareCard, generateSyncKey, getPublicView, isValidSyncKey, lockSlot, normalizeSyncKey,
  reorderUnlocked, selectDailyPuzzleSpec, swapSlots, SYNC_KEY_ALPHABET,
} = engine;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const T0 = 1_800_000_000_000;
const SOLUTION = ["A", "B", "C", "D", "E", "F"];

function syntheticPuzzle(initialOrderIds = ["B", "A", "D", "C", "F", "E"]) {
  const cardsById = {};
  SOLUTION.forEach((id, i) => {
    cardsById[id] = { id, label: `Card ${id}`, sub: `Place ${id}`, value: 1234 + 111 * i,
                      display: `${1234 + 111 * i} m`, sourceRef: `Source ref ${id}-${i}` };
  });
  return { dayNumber: 12, dateUtc: "2026-12-26", categoryId: "synthetic", title: "Synthetic Heights",
           prompt: "Sort these.", unit: "m", direction: "asc", sortLabel: "Lowest → Highest", cardsById,
           initialOrderIds, solutionIds: [...SOLUTION], sourceNote: "Synthetic source note." };
}

const order = (state) => state.slots.map((s) => s.cardId);
const locks = (state) => state.slots.map((s) => s.lockState);

/** Move the card that belongs in slot i there (swap), then lock slot i. */
function placeAndLock(state, i, nowMs) {
  const k = order(state).indexOf(state.puzzle.solutionIds[i]);
  const placed = k === i ? state : swapSlots(state, i, k);
  return lockSlot(placed, i, nowMs);
}

function permutations(items) {
  if (items.length <= 1) return [items];
  return items.flatMap((x, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((p) => [x, ...p]));
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------
test("speed factor, duration format and order accuracy", () => {
  assert.equal(computeSpeedFactor(0), 1);
  assert.equal(computeSpeedFactor(10_000), 1);
  assert.equal(computeSpeedFactor(-5), 1);                                   // negative counts as 0
  assert.equal(computeSpeedFactor(70_000), 0.5);
  assert.ok(Math.abs(computeSpeedFactor(40_000) - 1 / 1.5) < 1e-12);
  assert.equal(formatDuration(40_200), "00:40.2");
  assert.equal(formatDuration(0), "00:00.0");
  assert.equal(formatDuration(59_999), "00:59.9");
  assert.equal(formatDuration(61_050), "01:01.0");
  assert.equal(formatDuration(-1), "00:00.0");
  assert.equal(formatDuration(6_000_000), "100:00.0");
  assert.deepEqual(computeOrderAccuracy(SOLUTION, SOLUTION), { correctPairs: 15, totalPairs: 15 });
  assert.deepEqual(computeOrderAccuracy([...SOLUTION].reverse(), SOLUTION), { correctPairs: 0, totalPairs: 15 });
  assert.equal(computeOrderAccuracy(["B", "A", "C", "D", "E", "F"], SOLUTION).correctPairs, 14);
  assert.equal(computeOrderAccuracy(["F", "B", "C", "D", "E", "A"], SOLUTION).correctPairs, 6);
  assert.throws(() => computeOrderAccuracy(["A", "A", "C", "D", "E", "F"], SOLUTION), RangeError);
});

test("score tiers follow the spec", () => {
  const perfect = calculateScore({ correctCount: 6, shieldIntact: true, preShieldCorrectCount: 5,
                                   orderAccuracyPairs: 15, elapsedMs: 8_000 });
  assert.deepEqual({ ...perfect, speedFactor: undefined },
    { tier: "perfect-shield", basePoints: 880, orderAccuracyBonus: 0, preShieldBonus: 0, speedBonus: 120,
      speedFactor: undefined, total: 1000 });
  assert.equal(calculateScore({ correctCount: 6, shieldIntact: true, elapsedMs: 70_000 }).total, 940);
  const warned = calculateScore({ correctCount: 6, shieldIntact: false, preShieldCorrectCount: 2,
                                  orderAccuracyPairs: 15, elapsedMs: 70_000 });
  assert.deepEqual([warned.tier, warned.basePoints, warned.preShieldBonus, warned.speedBonus, warned.total],
    ["perfect-warned", 700, 30, 60, 790]);
  const partial = calculateScore({ correctCount: 3, shieldIntact: false, preShieldCorrectCount: 1,
                                   orderAccuracyPairs: 12, elapsedMs: 40_200 });
  assert.deepEqual([partial.tier, partial.basePoints, partial.orderAccuracyBonus, partial.preShieldBonus,
                    partial.speedBonus, partial.total], ["partial", 420, 24, 15, 27, 486]);
  const zero = calculateScore({ correctCount: 0, shieldIntact: false, preShieldCorrectCount: 0,
                                orderAccuracyPairs: 0, elapsedMs: 5_000 });
  assert.equal(zero.total, 40);                                               // speed bonus also on 0/6
  assert.throws(() => calculateScore({ correctCount: 5, shieldIntact: false, preShieldCorrectCount: 0,
                                       orderAccuracyPairs: 14, elapsedMs: 0 }), RangeError);
  assert.throws(() => calculateScore({ correctCount: 3, shieldIntact: true, preShieldCorrectCount: 0,
                                       orderAccuracyPairs: 12, elapsedMs: 0 }), RangeError);
  assert.throws(() => calculateScore({ correctCount: 2, shieldIntact: false, preShieldCorrectCount: 3,
                                       orderAccuracyPairs: 12, elapsedMs: 0 }), RangeError);
});

test("score bands never overlap (all 720 final orders, every valid G0, fastest and slowest)", () => {
  const range = {};
  const note = (key, total) => {
    range[key] ??= [Infinity, -Infinity];
    range[key] = [Math.min(range[key][0], total), Math.max(range[key][1], total)];
  };
  for (const elapsedMs of [0, 10_000, 3_600_000 * 10]) {
    note("6-shield", calculateScore({ correctCount: 6, shieldIntact: true, elapsedMs }).total);
    for (let g0 = 0; g0 <= 4; g0 += 1) {
      note("6-warned", calculateScore({ correctCount: 6, shieldIntact: false, preShieldCorrectCount: g0,
                                        orderAccuracyPairs: 15, elapsedMs }).total);
    }
    for (const final of permutations(SOLUTION)) {
      const C = final.filter((id, i) => id === SOLUTION[i]).length;
      if (C === 6) continue;
      const P = computeOrderAccuracy(final, SOLUTION).correctPairs;
      for (let g0 = 0; g0 <= Math.min(4, C); g0 += 1) {
        note(`${C}`, calculateScore({ correctCount: C, shieldIntact: false, preShieldCorrectCount: g0,
                                      orderAccuracyPairs: P, elapsedMs }).total);
      }
    }
  }
  assert.deepEqual(range["6-shield"], [880, 1000]);
  assert.deepEqual(range["6-warned"], [700, 879]);
  assert.equal(range["4"][1], 688);                                           // 4/6 ceiling < 700
  assert.equal(range["4"][0], 572);
  assert.equal(range["3"][1], 531);                                           // 3/6 ceiling < 572
  assert.equal(range["0"][1], 64);                                            // 0/6 incl. speed bonus
  assert.equal(range["5"], undefined);                                        // 5/6 is impossible
  const bands = ["0", "1", "2", "3", "4", "6-warned", "6-shield"].map((k) => range[k]);
  for (let i = 1; i < bands.length; i += 1) assert.ok(bands[i - 1][1] < bands[i][0], `bands ${i - 1}/${i} overlap`);
});

// ---------------------------------------------------------------------------
// Moving cards
// ---------------------------------------------------------------------------
function stateWithLocks02() {
  // slots 0 and 2 already hold their solution cards -> lock both (shield intact)
  let state = createGameState(syntheticPuzzle(["A", "D", "C", "B", "F", "E"]), { startedAtMs: T0 });
  state = lockSlot(state, 0, T0 + 1000).state;
  state = lockSlot(state, 2, T0 + 2000).state;
  assert.deepEqual(locks(state), ["locked-correct", "unlocked", "locked-correct", "unlocked", "unlocked", "unlocked"]);
  return state;
}

test("reorderUnlocked shifts unlocked cards around locked slots (drag-and-drop)", () => {
  const state = stateWithLocks02();
  assert.deepEqual(order(state), ["A", "D", "C", "B", "F", "E"]);
  const down = reorderUnlocked(state, 1, 4);                                  // D: slot 1 -> slot 4
  assert.deepEqual(order(down), ["A", "B", "C", "F", "D", "E"]);
  assert.deepEqual(locks(down), locks(state));
  const up = reorderUnlocked(state, 4, 1);                                    // F: slot 4 -> slot 1
  assert.deepEqual(order(up), ["A", "F", "C", "D", "B", "E"]);
  assert.deepEqual(order(state), ["A", "D", "C", "B", "F", "E"]);             // the old state is unchanged
  assert.ok(Object.isFrozen(down) && Object.isFrozen(down.slots) && Object.isFrozen(down.slots[0]));
  for (const [from, to] of [[0, 3], [3, 2], [1, 1], [-1, 3], [1, 6], [1.5, 3]]) {
    assert.equal(reorderUnlocked(state, from, to), state, `${from} -> ${to}`);
  }
});

test("swapSlots swaps two unlocked cards; a locked slot blocks it", () => {
  const state = stateWithLocks02();
  assert.deepEqual(order(swapSlots(state, 1, 5)), ["A", "E", "C", "B", "F", "D"]);
  assert.equal(swapSlots(state, 0, 1), state);
  assert.equal(swapSlots(state, 3, 2), state);
  assert.equal(swapSlots(state, 3, 3), state);
  assert.equal(swapSlots(state, 3, 9), state);
});

// ---------------------------------------------------------------------------
// Shield, auto-lock, finishing
// ---------------------------------------------------------------------------
test("wrong lock breaks the shield: card bounces back, yellow / red severity only", () => {
  const base = createGameState(syntheticPuzzle(["B", "A", "D", "C", "F", "E"]), { startedAtMs: T0 });
  const yellow = lockSlot(base, 0, T0 + 3000);                                // B belongs in slot 1
  assert.deepEqual(yellow.event, { type: "shield-broken", slotIndex: 0, cardId: "B", distance: 1, severity: "yellow" });
  assert.equal(yellow.state.shieldIntact, false);
  assert.equal(yellow.state.shieldBreakCardId, "B");
  assert.deepEqual(yellow.state.shieldEvent, { cardId: "B", attemptedSlot: 0, distance: 1, severity: "yellow", atMs: T0 + 3000 });
  assert.deepEqual(locks(yellow.state), Array(6).fill("unlocked"));           // bounced back
  assert.deepEqual(order(yellow.state), order(base));
  assert.equal(base.shieldIntact, true);                                      // immutable
  const red = lockSlot(swapSlots(base, 0, 4), 0, T0 + 3000);                  // F in slot 0, belongs in 5
  assert.deepEqual(red.event, { type: "shield-broken", slotIndex: 0, cardId: "F", distance: 5, severity: "red" });
  assert.equal(JSON.stringify(red.event).includes("trueIndex"), false);
  // after the break every lock is neutral, right or wrong
  const neutral = lockSlot(yellow.state, 2, T0 + 4000);                       // D in slot 2: wrong
  assert.deepEqual(neutral.event, { type: "locked-neutral", slotIndex: 2, cardId: "D" });
  assert.equal(neutral.state.slots[2].lockState, "locked-neutral");
  const neutral2 = lockSlot(swapSlots(neutral.state, 0, 1), 0, T0 + 5000);    // A in slot 0: right
  assert.equal(neutral2.event.type, "locked-neutral");
  assert.equal(neutral2.state.preShieldCorrectCount, 0);
  assert.deepEqual(lockSlot(neutral2.state, 0, T0 + 6000).event, { type: "noop" });   // already locked
});

test("5th lock auto-locks the 6th with the shield intact -> perfect shield, 1000", () => {
  let state = createGameState(syntheticPuzzle(), { startedAtMs: T0 });
  let event;
  for (let i = 0; i < 5; i += 1) ({ state, event } = placeAndLock(state, i, T0 + 1000 * (i + 1)));
  assert.deepEqual(event, { type: "locked-correct", slotIndex: 4, cardId: "E", finished: true,
                            autoLockedSlot: { slotIndex: 5, cardId: "F", lockState: "locked-correct" } });
  assert.equal(state.status, "finished");
  assert.equal(state.finishedAtMs, T0 + 5000);
  assert.deepEqual(locks(state), Array(6).fill("locked-correct"));
  assert.equal(state.preShieldCorrectCount, 5);
  assert.deepEqual(state.result.score, calculateScore({ correctCount: 6, shieldIntact: true, elapsedMs: 5000 }));
  assert.equal(state.result.score.total, 1000);
  assert.deepEqual(lockSlot(state, 5, T0 + 9000).event, { type: "noop" });
  assert.equal(swapSlots(state, 0, 1), state);
  assert.equal(reorderUnlocked(state, 0, 1), state);
});

test("5th lock auto-locks the 6th after a shield break -> partial result", () => {
  // start: B A D C F E; break the shield on B, then lock five slots in a scrambled order
  let state = createGameState(syntheticPuzzle(), { startedAtMs: T0 });
  state = placeAndLock(state, 0, T0 + 1000).state;                            // A correct (G0 = 1)
  state = lockSlot(state, 2, T0 + 2000).state;                               // slot 2 holds D: shield breaks
  assert.equal(state.shieldIntact, false);
  assert.equal(state.shieldBreakCardId, "D");
  // order now A B D C F E -> lock 1, 2, 3, 4 neutral; the 5th lock auto-locks slot 5
  let event;
  for (const [i, t] of [[1, 3000], [2, 4000], [3, 5000]]) ({ state, event } = lockSlot(state, i, T0 + t));
  assert.equal(state.status, "playing");
  ({ state, event } = lockSlot(state, 4, T0 + 40_200));
  assert.deepEqual(event, { type: "locked-neutral", slotIndex: 4, cardId: "F", finished: true,
                            autoLockedSlot: { slotIndex: 5, cardId: "E", lockState: "locked-neutral" } });
  assert.equal(state.status, "finished");
  assert.deepEqual(order(state), ["A", "B", "D", "C", "F", "E"]);
  assert.deepEqual(locks(state), ["locked-correct", ...Array(5).fill("locked-neutral")]);
  const r = state.result;
  assert.equal(r.correctCount, 2);
  assert.equal(r.orderAccuracy.correctPairs, 13);
  assert.deepEqual([r.score.tier, r.score.total], ["partial", 280 + 26 + 15 + 27]);
  assert.equal(r.elapsedMs, 40_200);
});

test("finishedAtMs never comes before startedAtMs", () => {
  let state = createGameState(syntheticPuzzle(), { startedAtMs: T0 });
  for (let i = 0; i < 5; i += 1) state = placeAndLock(state, i, T0 - 50_000).state;
  assert.equal(state.finishedAtMs, T0);
  assert.equal(state.result.elapsedMs, 0);
});

// ---------------------------------------------------------------------------
// Public view and share card
// ---------------------------------------------------------------------------
test("playing view leaks no value, display, sourceRef, rank or solution", () => {
  const puzzle = syntheticPuzzle();
  let state = createGameState(puzzle, { startedAtMs: T0 });
  state = placeAndLock(state, 0, T0 + 1000).state;
  state = lockSlot(state, 3, T0 + 2000).state;                                // shield breaks (severity shown)
  const view = getPublicView(state);
  const text = JSON.stringify(view);
  for (const card of Object.values(puzzle.cardsById)) {
    assert.ok(!text.includes(String(card.value)), `value ${card.value} leaked`);
    assert.ok(!text.includes(card.display) && !text.includes(card.sourceRef), `${card.id} leaked`);
  }
  for (const key of ["value", "display", "sourceRef", "actualRank", "playerRank", "solutionIds", "delta",
                     "trueIndex", "sourceNote", "shareText", "score", "actualOrder", "correct", "direction"]) {
    assert.ok(!text.includes(`"${key}"`), `key ${key} leaked`);
  }
  assert.deepEqual(Object.keys(view.slots[0]).sort(), ["cardId", "label", "lockState", "slotIndex", "sub"]);
  assert.deepEqual(view.slots.map((s) => s.label), ["Card A", "Card B", "Card D", "Card C", "Card F", "Card E"]);
  assert.equal(view.status, "playing");
  assert.equal(view.shieldEvent.severity, "yellow");
});

test("finished view: ranks, deltas, actualOrder, sources and a spoiler-free share text", () => {
  const puzzle = syntheticPuzzle();
  let state = createGameState(puzzle, { startedAtMs: T0 });
  state = placeAndLock(state, 0, T0 + 1000).state;                            // A locked correct
  state = lockSlot(state, 2, T0 + 2000).state;                               // D at 2: shield breaks
  for (const [i, t] of [[1, 3000], [2, 4000], [3, 5000], [4, 40_200]]) state = lockSlot(state, i, T0 + t).state;
  const view = getPublicView(state);
  assert.equal(view.status, "finished");
  assert.deepEqual(view.slots.map((s) => [s.cardId, s.playerRank, s.actualRank, s.delta, s.correct, s.slotEmoji]), [
    ["A", 1, 1, 0, true, "🟩"], ["B", 2, 2, 0, true, "🟩"], ["D", 3, 4, 1, false, "🟨"],
    ["C", 4, 3, -1, false, "🟨"], ["F", 5, 6, 1, false, "🟨"], ["E", 6, 5, -1, false, "🟨"],
  ]);
  assert.deepEqual(view.actualOrder.map((c) => [c.cardId, c.actualRank, c.playerRank, c.delta]),
    [["A", 1, 1, 0], ["B", 2, 2, 0], ["C", 3, 4, -1], ["D", 4, 3, 1], ["E", 5, 6, -1], ["F", 6, 5, 1]]);
  assert.deepEqual(view.actualOrder[3], {
    cardId: "D", label: "Card D", sub: "Place D", playerRank: 3, actualRank: 4, delta: 1, correct: false,
    slotEmoji: "🟨", value: 1567, display: "1567 m", sourceRef: "Source ref D-3" });
  assert.equal(view.sourceNote, "Synthetic source note.");
  assert.equal(view.shieldBreakCardId, "D");
  assert.equal(view.isLeaderboardEligible, true);
  assert.equal(view.elapsedMs, 40_200);
  assert.equal(view.shareText, [
    "SixUp #12 — Synthetic Heights",
    "🟩🟩🟨🟨🟨🟨  💥 Shield (G₀: 1)",
    "348 / 1000 · 00:40.2 · Order 13/15",
    "https://nexxus61.github.io/SixUp/",
  ].join("\n"));
  for (const card of Object.values(puzzle.cardsById)) {
    for (const secret of [String(card.value), card.display, card.sourceRef, card.label, card.sub]) {
      assert.ok(!view.shareText.includes(secret), `share text leaks ${secret}`);
    }
  }
  assert.equal(formatShareCard(view, "https://example.test/"), view.shareText.replace(
    "https://nexxus61.github.io/SixUp/", "https://example.test/"));
  assert.throws(() => formatShareCard(getPublicView(createGameState(puzzle, { startedAtMs: T0 }))), TypeError);
});

test("archive mode is practice only and marked on the share card", () => {
  let state = createGameState(syntheticPuzzle(), { startedAtMs: T0, mode: "archive" });
  assert.equal(state.isLeaderboardEligible, false);
  assert.equal(getPublicView(state).isLeaderboardEligible, false);
  for (let i = 0; i < 5; i += 1) state = placeAndLock(state, i, T0 + 9000).state;
  const view = getPublicView(state);
  assert.equal(view.isLeaderboardEligible, false);
  assert.equal(view.shareText.split("\n")[0], "SixUp #12 (Archive) — Synthetic Heights");
  assert.equal(view.shareText.split("\n")[1], "🟩🟩🟩🟩🟩🟩  🛡️ Perfect Shield");
  assert.equal(view.shareText.split("\n")[2], "1000 / 1000 · 00:09.0 · Order 15/15");
  assert.throws(() => createGameState(syntheticPuzzle(), { startedAtMs: T0, mode: "practice" }), RangeError);
  assert.throws(() => createGameState(syntheticPuzzle(["A", "B", "C", "D", "E", "E"]), { startedAtMs: T0 }), TypeError);
});

// ---------------------------------------------------------------------------
// Sync key
// ---------------------------------------------------------------------------
test("sync key: generation without look-alikes or modulo bias", () => {
  for (const ch of "0O1IL") assert.ok(!SYNC_KEY_ALPHABET.includes(ch));
  assert.equal(SYNC_KEY_ALPHABET.length, 31);
  const key = generateSyncKey();
  assert.match(key, /^SIXUP-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
  assert.ok(isValidSyncKey(key));
  assert.notEqual(generateSyncKey(), generateSyncKey());
  // bytes 0..7 -> the first 8 symbols
  assert.equal(generateSyncKey((n) => Uint8Array.from({ length: n }, (_, i) => i)), "SIXUP-ABCD-EFGH");
  // bytes >= 248 are rejected, 31 maps to the first symbol again, 30 to the last
  let calls = 0;
  const biased = (n) => (calls++ === 0 ? new Uint8Array(n).fill(255) : Uint8Array.from({ length: n }, (_, i) => (i % 2 ? 30 : 31)));
  assert.equal(generateSyncKey(biased), "SIXUP-A9A9-A9A9");
  assert.equal(calls, 2);
  assert.throws(() => generateSyncKey((n) => new Uint8Array(n).fill(250)), /rejected bytes/);
  assert.throws(() => generateSyncKey(() => [300]), TypeError);
});

test("sync key: normalisation and rejection", () => {
  for (const input of ["SIXUP-7KQM-X2HD", "sixup-7kqm-x2hd", " SIXUP 7KQM X2HD ", "7KQM-X2HD", "7kqmx2hd",
                       "SIXUP7KQMX2HD", "sixup--7kqm--x2hd"]) {
    assert.equal(normalizeSyncKey(input), "SIXUP-7KQM-X2HD", input);
    assert.ok(isValidSyncKey(input), input);
  }
  for (const input of ["SIXUP-7KQM-X2H", "SIXUP-7KQM-X2HDD", "SIXUP-0KQM-X2HD", "SIXUP-OKQM-X2HD", "SIXUP-1KQM-X2HD",
                       "SIXUP-IKQM-X2HD", "SIXUP-LKQM-X2HD", "SIXUP-7KQM-X2H!", "", "SIXUP", null, 12345678, undefined]) {
    assert.equal(normalizeSyncKey(input), null, String(input));
    assert.equal(isValidSyncKey(input), false, String(input));
  }
});

// ---------------------------------------------------------------------------
// End-to-end on the real pool
// ---------------------------------------------------------------------------
test("end-to-end: Day #1 from the real manifest, played perfectly and with a broken shield", () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, "data", "manifest.json"), "utf8"));
  const spec = selectDailyPuzzleSpec(manifest, 1);
  const category = JSON.parse(readFileSync(join(ROOT, spec.file), "utf8"));
  const puzzle = createPuzzle(spec, drawDailyHand(category, spec.direction, spec.seed));
  assert.equal(puzzle.dayNumber, 1);
  assert.equal(puzzle.sortLabel, category.directions[spec.direction]);

  // perfect game in 9.5 s
  let state = createGameState(puzzle, { startedAtMs: T0 });
  const playing = JSON.stringify(getPublicView(state));
  for (const id of puzzle.solutionIds) {
    const card = puzzle.cardsById[id];
    assert.ok(!playing.includes(card.display) && !playing.includes(card.sourceRef));
  }
  for (let i = 0; i < 5; i += 1) state = placeAndLock(state, i, T0 + 1900 * (i + 1)).state;
  let view = getPublicView(state);
  assert.equal(view.score.total, 1000);
  assert.equal(view.correctCount, 6);
  assert.deepEqual(view.actualOrder.map((c) => c.cardId), puzzle.solutionIds);
  assert.ok(view.actualOrder.every((c, i) => c.sourceRef === category.items.find((it) => it.id === c.cardId).sourceRef
                                             && c.actualRank === i + 1));
  assert.equal(view.shareText.split("\n")[0], `SixUp #1 — ${spec.title}`);
  assert.equal(view.shareText.split("\n")[1], "🟩🟩🟩🟩🟩🟩  🛡️ Perfect Shield");
  for (const id of puzzle.solutionIds) {
    const card = puzzle.cardsById[id];
    for (const secret of [card.label, card.display, card.sourceRef]) assert.ok(!view.shareText.includes(secret));
  }

  // start order as dealt: lock slot 0 as it is (wrong by construction unless in place), then lock the rest
  state = createGameState(puzzle, { startedAtMs: T0, mode: "daily" });
  let events = [];
  for (const i of [0, 1, 2, 3, 4]) {
    let r = lockSlot(state, i, T0 + 30_000 + i);
    events.push(r.event.type);
    if (r.event.type === "shield-broken") r = lockSlot(r.state, i, T0 + 30_000 + i);   // lock it anyway
    state = r.state;
  }
  assert.equal(state.status, "finished");
  view = getPublicView(state);
  assert.ok(view.score.total >= 0 && view.score.total <= 1000);
  assert.equal(view.correctCount, puzzle.initialOrderIds.filter((id, i) => id === puzzle.solutionIds[i]).length);
  assert.ok(view.correctCount <= 3);                                          // the drawer keeps <= 3 in place
  assert.ok(events.includes("shield-broken"));
  assert.equal(view.shieldIntact, false);
  assert.match(view.shareText, /💥 Shield \(G₀: \d\)/);
  assert.equal(view.slots.filter((s) => s.slotEmoji === "🟩").length, view.correctCount);
});

test("index.js exports the whole engine", () => {
  for (const name of ["hashSeed", "mulberry32", "deterministicShuffle", "EPOCH_UTC", "getDayNumber",
                      "getUtcDateString", "getArchiveDayNumbers", "getMonthDayRange", "selectDailyPuzzleSpec",
                      "pairPassesDrawRules", "drawDailyHand", "computeOrderAccuracy", "computeSpeedFactor",
                      "calculateScore", "formatDuration", "formatShareCard", "createPuzzle", "createGameState",
                      "reorderUnlocked", "swapSlots", "lockSlot", "getPublicView", "generateSyncKey",
                      "normalizeSyncKey", "isValidSyncKey"]) {
    assert.ok(name in engine, name);
  }
});
