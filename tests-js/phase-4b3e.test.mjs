// SixUp 4B-3e tests — accuracy brake (BONUS_THRESHOLD = 400: accuracy, effective multiplier on whole hundredths,
// finalScore), equal values P = 0, three levels a day with 18 different cards (6 + 6 + 6, 365/365 days and every
// category), one save per level, old one-game-per-day saves (independent hands, no brake), the day's best game
// for stats / archive / share, the streak counting a day once, and the briefing / finish-screen level controls
// (tiny DOM stand-in, no browser). No network.
// Run: node --test "tests-js/**/*.test.mjs"

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  accuracyPercent, applyMultiplier, BONUS_THRESHOLD, buildDailyDifficulties, categoryModel, computeAccuracy,
  computeEffectiveMultiplier, computeFinalScore, createGameState, createPuzzle, DIFFICULTY_LEVELS, DRAW_VERSION,
  drawDailyHand, expectedErrors, formatMultiplier, getPublicView, handExpectedErrors, isValidBonusThreshold,
  LEGACY_DRAW_VERSION, lockSlot, MAX_BASE_SCORE, MAX_FINAL_SCORE, MULTIPLIER_MAX, multiplierRange,
  pairErrorProbability, pairPassesDrawRules, selectDailyPuzzleSpec, swapSlots,
} from "../src/engine/index.js";
import { createDayPuzzles } from "../src/data/loader.js";
import {
  CLASSIC_SLOT, cleanDifficulty, createLocalStore, createMemoryStorage, KEYS, puzzleFingerprint, serializeGameState,
  summarizeFinishedState,
} from "../src/storage/localStore.js";
import { archiveBadge, buildArchiveRows } from "../src/ui/archiveDrawer.js";
import { doneLevelText, multiplierEquationText, playLevelText, upToText } from "../src/ui/labels.js";
import { createSandboxController, guardStore } from "../src/ui/sandbox.js";
import { buildShareCardModel, formatShareText } from "../src/ui/shareCard.js";
import { computeStats, dailyResults } from "../src/ui/stats.js";
import { pickDayBest } from "../src/utils/dayBest.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const T0 = 1_800_000_000_000;
const manifest = JSON.parse(readFileSync(join(ROOT, "data", "manifest.json"), "utf8"));
const categories = new Map(manifest.categories.map((c) => [c.id, JSON.parse(readFileSync(join(ROOT, c.file), "utf8"))]));
const specOf = (day) => selectDailyPuzzleSpec(manifest, day);
const dayPuzzles = (day) => createDayPuzzles({ spec: specOf(day), category: categories.get(specOf(day).categoryId) });
const GRID = Array.from({ length: 31 }, (_, i) => (20 + i) / 20);          // 1.00, 1.05, … 2.50

/** Lock the first unlocked slot until the game ends (any result). */
function finish(puzzle, { mode = "daily", at = T0 + 9000, start = T0 } = {}) {
  let state = createGameState(puzzle, { startedAtMs: start, mode });
  while (state.status === "playing") {
    state = lockSlot(state, state.slots.findIndex((s) => s.lockState === "unlocked"), at).state;
  }
  return state;
}

/** A perfect game (shield intact, 6/6 within 10 s → base 1000). */
function perfect(puzzle, { mode = "daily", start = T0 } = {}) {
  let state = createGameState(puzzle, { startedAtMs: start, mode });
  for (let i = 0; i < 6; i += 1) {
    const at = state.slots.findIndex((s) => s.cardId === puzzle.solutionIds[i]);
    if (at !== i) state = swapSlots(state, i, at);
  }
  for (let i = 0; i < 5; i += 1) state = lockSlot(state, i, start + 5000).state;
  assert.equal(state.result.score.total, 1000);
  return state;
}

/** Exact decimal check: round(base × hundredths / 100), half up, with integers only. */
const exactRound = (base, hundredths) => Math.floor((2 * base * hundredths + 100) / 200);

// ---------------------------------------------------------------------------- 1. accuracy brake
test("accuracy brake: BONUS_THRESHOLD = 400; at or below it no bonus (×1.00, final = base)", () => {
  assert.equal(BONUS_THRESHOLD, 400);
  for (const base of [0, 1, 200, 320, 399, 400]) {
    for (const max of [1, 1.4, 1.95, 2.5]) {
      const r = computeFinalScore(base, max);
      assert.equal(r.accuracy, 0);
      assert.equal(r.effectiveMultiplier, 1);
      assert.equal(r.finalScore, base, `${base} × ${max}`);
      assert.equal(r.maxMultiplier, max);
      assert.equal(r.baseScore, base);
      assert.equal(r.bonusThreshold, 400);
    }
  }
  assert.equal(accuracyPercent(320), 0);
  assert.equal(computeAccuracy(320), 0);
});

test("accuracy brake: in-between values and 1000 (example 832 → 72 % → ×2.08 = 1731)", () => {
  assert.deepEqual(computeFinalScore(832, 2.5),
    { baseScore: 832, accuracy: 0.72, maxMultiplier: 2.5, effectiveMultiplier: 2.08, finalScore: 1731, bonusThreshold: 400 });
  assert.equal(accuracyPercent(832), 72);
  assert.equal(computeFinalScore(700, 2.5).effectiveMultiplier, 1.75);               // 1 + 1.5 · 0.5
  assert.equal(computeFinalScore(700, 2.5).finalScore, 1225);
  assert.equal(computeFinalScore(700, 1.3).effectiveMultiplier, 1.15);
  assert.equal(computeFinalScore(700, 1.3).finalScore, 805);
  assert.equal(computeFinalScore(401, 2.5).effectiveMultiplier, 1);                  // 1.0025 → 1.00
  assert.equal(computeFinalScore(402, 2.5).effectiveMultiplier, 1.01, "a true 1.005 rounds up");
  assert.equal(computeFinalScore(999, 2.5).effectiveMultiplier, 2.5);                // 2.4975 → 2.50
  assert.equal(accuracyPercent(999), 99, "100 % only at 1000");
  for (const max of GRID) {
    const top = computeFinalScore(1000, max);
    assert.equal(top.accuracy, 1);
    assert.equal(top.effectiveMultiplier, max);
    assert.equal(top.finalScore, applyMultiplier(1000, max));
  }
  assert.equal(computeFinalScore(1000, MULTIPLIER_MAX).finalScore, MAX_FINAL_SCORE);
  assert.equal(accuracyPercent(1000), 100);
  // another threshold (a future re-tune) only through the stored value
  assert.equal(computeFinalScore(700, 2.5, { bonusThreshold: 100 }).effectiveMultiplier, 2);       // 1 + 1.5 · 600/900
  assert.equal(computeEffectiveMultiplier(700, 2.5, 100), 2);
  assert.equal(computeEffectiveMultiplier(550, 2.5, 100), 1.75);                                    // 1 + 1.5 · 450/900
  // bonusThreshold null = a game from before the brake: the full multiplier, accuracy null
  assert.deepEqual(computeFinalScore(320, 2.5, { bonusThreshold: null }),
    { baseScore: 320, accuracy: null, maxMultiplier: 2.5, effectiveMultiplier: 2.5, finalScore: 800, bonusThreshold: null });
  assert.throws(() => computeFinalScore(1001, 2.5), RangeError);
  assert.throws(() => computeFinalScore(500, 2.51), RangeError);
  assert.throws(() => computeFinalScore(500, 2.5, { bonusThreshold: 1000 }), RangeError);
  assert.ok(isValidBonusThreshold(0) && isValidBonusThreshold(999) && !isValidBonusThreshold(400.5));
});

test("accuracy brake: shown equation multiplies out exactly for every base score and every maximum (no 1-point gap)", () => {
  let ties = 0;
  for (const max of GRID) {
    let previous = { effectiveMultiplier: 1, finalScore: -1 };
    for (let base = 0; base <= MAX_BASE_SCORE; base += 1) {
      const r = computeFinalScore(base, max);
      const hundredths = Math.round(r.effectiveMultiplier * 100);
      assert.equal(hundredths / 100, r.effectiveMultiplier, "2-decimal grid");
      assert.ok(r.effectiveMultiplier >= 1 && r.effectiveMultiplier <= max);
      // finalScore = round(base × the shown effective multiplier), exactly
      assert.equal(r.finalScore, exactRound(base, hundredths), `${base} × ${max}`);
      // the effective multiplier is round2(1 + (M − 1) · accuracy) in exact decimals (half up)
      const exact = 100 + ((max * 100 - 100) * Math.max(0, base - 400)) / 600;
      const floor = Math.floor(exact + 1e-9);
      assert.equal(hundredths, exact - floor >= 0.5 - 1e-9 ? floor + 1 : floor, `${base} × ${max}`);
      const literal = Math.round((1 + (max - 1) * Math.min(1, Math.max(0, (base - 400) / 600))) * 100) / 100;
      if (literal !== r.effectiveMultiplier) {
        ties += 1;
        assert.ok(Math.abs(exact - floor - 0.5) < 1e-9, "only a true …5 can differ from the float formula");
      }
      // monotone in the base score
      assert.ok(r.effectiveMultiplier >= previous.effectiveMultiplier && r.finalScore > previous.finalScore);
      previous = r;
    }
  }
  assert.ok(ties > 0, "the float formula would round some true .005 down; the engine rounds them up");
});

test("accuracy brake: game result, public view and share text carry base, accuracy, max / effective multiplier", () => {
  // 4B-5: the accuracy brake of a v1 game (saved before scoring v2)
  const today = dayPuzzles(5).puzzleFor("hard");
  const hard = dayPuzzles(5).puzzleFor("hard", { multiplier: today.multiplier, difficultyStars: today.difficultyStars,
                                                 bonusThreshold: 400, drawVersion: 2, scoringVersion: 1 });
  const state = finish(hard);
  const view = getPublicView(state);
  const expected = computeFinalScore(view.score.total, hard.multiplier);
  for (const target of [state.result, view]) {
    assert.equal(target.baseScore, expected.baseScore);
    assert.equal(target.accuracy, expected.accuracy);
    assert.equal(target.maxMultiplier, hard.multiplier);
    assert.equal(target.effectiveMultiplier, expected.effectiveMultiplier);
    assert.equal(target.finalScore, expected.finalScore);
  }
  assert.equal(view.multiplier, hard.multiplier, "multiplier stays the level's maximum");
  assert.match(view.shareText, new RegExp(`^${view.finalScore} pts · HARD ${formatMultiplier(view.effectiveMultiplier)} \\(`, "m"));
  const best = perfect(hard);
  assert.equal(best.result.effectiveMultiplier, hard.multiplier);
  assert.equal(best.result.finalScore, applyMultiplier(1000, hard.multiplier));
  // a puzzle saved before the brake (bonusThreshold null) scores base × max as before
  const old = createPuzzle(specOf(5), hard, { difficulty: "hard", multiplier: hard.multiplier,
                                              difficultyStars: hard.difficultyStars, bonusThreshold: null, drawVersion: 1 });
  const oldState = finish(old);
  assert.equal(oldState.result.finalScore, applyMultiplier(oldState.result.score.total, hard.multiplier));
  assert.equal(oldState.result.accuracy, null);
  assert.throws(() => createPuzzle(specOf(5), hard, { difficulty: "hard", multiplier: 2.5, bonusThreshold: 1000 }), RangeError);
  assert.throws(() => createPuzzle(specOf(5), hard, { difficulty: "hard", multiplier: 2.5, drawVersion: 3 }), RangeError);
});

test("labels: Up to ×…, Play buttons, accuracy line (≤ 400 → Accuracy 0% → ×1.00) and done marks", () => {
  assert.equal(upToText(2.1), "Up to ×2.10");
  assert.equal(playLevelText("medium", 1.65), "Play Medium (Up to ×1.65)");
  assert.equal(playLevelText("hard", 2.1), "Play Hard (Up to ×2.10)");
  const view = (base, max) => {
    const r = computeFinalScore(base, max);
    return { difficulty: "hard", multiplier: max, bonusThreshold: 400, score: { total: base }, ...r };
  };
  assert.equal(multiplierEquationText(view(832, 2.5)), "Base 832 · Accuracy 72% → ×2.08 = 1731");
  assert.equal(multiplierEquationText(view(320, 2.5)), "Base 320 · Accuracy 0% → ×1.00 = 320");
  assert.equal(multiplierEquationText(view(1000, 1.95)), "Base 1000 · Accuracy 100% → ×1.95 = 1950");
  assert.equal(multiplierEquationText({ difficulty: null, finalScore: 500, score: { total: 500 } }), null);
  assert.equal(doneLevelText({ finalScore: 1731 }), "✓ 1731 pts");
  assert.equal(doneLevelText({ finalScore: null }), "✓ Done");
  assert.equal(formatMultiplier(2.08), "×2.08");
  assert.equal(formatMultiplier(1.35), "×1.35");
});

// ---------------------------------------------------------------------------- 2. equal values
test("equal values: P = 0 for a pair with the same value (both orders are right)", () => {
  assert.equal(pairErrorProbability(0.5, 0.5, 0.2, 0.2), 0);
  assert.equal(pairErrorProbability(0.5, 0.5, 0, 0), 0);
  const category = {
    id: "ties", items: [10, 10, 20, 30, 30, 40].map((value, i) => ({ id: `T${i}`, value, famePercentile: 0.5 })),
  };
  const model = categoryModel(category);
  assert.equal(model.get("T0").z, model.get("T1").z, "equal values share their rank");
  const e = handExpectedErrors(model, ["T0", "T1", "T2", "T3", "T4", "T5"]);
  const pairs = [];
  for (let i = 0; i < 6; i += 1) for (let j = i + 1; j < 6; j += 1) pairs.push([i, j]);
  const z = (i) => model.get(`T${i}`);
  const sum = pairs.reduce((acc, [i, j]) => acc + (z(i).z === z(j).z ? 0
    : pairErrorProbability(z(i).z, z(j).z, z(i).sigma, z(j).sigma)), 0);
  assert.equal(e, sum);
  assert.equal(expectedErrors([{ z: 0.3, sigma: 0.1 }, { z: 0.3, sigma: 0.1 }]), 0);
});

// ---------------------------------------------------------------------------- 3. 18 different cards
test("disjoint levels: every day of a year deals 18 different cards (6 + 6 + 6), each hand valid, deterministic", () => {
  for (let day = 1; day <= 365; day += 1) {
    const spec = specOf(day);
    const category = categories.get(spec.categoryId);
    const daily = buildDailyDifficulties(category, spec);
    assert.equal(daily.drawVersion, DRAW_VERSION);
    const ids = DIFFICULTY_LEVELS.flatMap((level) => daily.levels[level].hand.solutionIds);
    assert.equal(ids.length, 18);
    assert.equal(new Set(ids).size, 18, `day ${day}: a card repeats across levels`);
    const valueOf = new Map(category.items.map((item) => [item.id, item.value]));
    for (const level of DIFFICULTY_LEVELS) {
      const hand = daily.levels[level].hand;
      for (let i = 0; i < 6; i += 1) {
        for (let j = i + 1; j < 6; j += 1) {
          assert.ok(pairPassesDrawRules(valueOf.get(hand.solutionIds[i]), valueOf.get(hand.solutionIds[j]), category.drawRules),
            `day ${day} ${level}: drawRules`);
        }
      }
    }
    if (day % 61 === 0) {
      const again = buildDailyDifficulties(category, spec);
      for (const level of DIFFICULTY_LEVELS) {
        assert.deepEqual(again.levels[level].hand.solutionIds, daily.levels[level].hand.solutionIds);
        assert.deepEqual(again.levels[level].hand.initialOrderIds, daily.levels[level].hand.initialOrderIds);
        assert.equal(again.levels[level].multiplier, daily.levels[level].multiplier);
      }
    }
  }
});

test("disjoint levels: all 31 categories (31 items or more), both directions, many dates", () => {
  assert.equal(categories.size, 31);
  assert.ok(Math.min(...[...categories.values()].map((c) => c.items.length)) >= 31);
  for (const category of categories.values()) {
    for (const direction of ["asc", "desc"]) {
      for (let k = 0; k < 8; k += 1) {
        const spec = { dayNumber: 1000 + k, dateUtc: `2031-0${1 + (k % 9)}-1${k}`, categoryId: category.id,
                       title: category.title, direction };
        const daily = buildDailyDifficulties(category, spec);
        const ids = DIFFICULTY_LEVELS.flatMap((level) => daily.levels[level].hand.solutionIds);
        assert.equal(new Set(ids).size, 18, `${category.id} ${direction} ${k}`);
      }
    }
  }
});

test("disjoint levels: the old independent draw (version 1) is kept for old saves; Easy is the same in both", () => {
  const spec = specOf(9);
  const category = categories.get(spec.categoryId);
  const now = buildDailyDifficulties(category, spec);
  const old = buildDailyDifficulties(category, spec, { drawVersion: LEGACY_DRAW_VERSION });
  assert.equal(old.drawVersion, 1);
  assert.deepEqual(old.levels.easy.hand.solutionIds, now.levels.easy.hand.solutionIds);
  assert.throws(() => buildDailyDifficulties(category, spec, { drawVersion: 3 }), RangeError);
  // every level of both draws is still strictly ordered and inside its range
  for (const daily of [now, old]) {
    const [e, m, h] = DIFFICULTY_LEVELS.map((level) => daily.levels[level].multiplier);
    assert.ok(e < m && m < h);
    for (const level of DIFFICULTY_LEVELS) {
      const [lo, hi] = multiplierRange(level);
      assert.ok(daily.levels[level].multiplier >= lo && daily.levels[level].multiplier <= hi);
    }
  }
});

// ---------------------------------------------------------------------------- 3. three levels a day: storage
test("storage: one save per level; each level is resumed on its own; the day summary picks the best game", () => {
  const backing = createMemoryStorage();
  const store = createLocalStore(backing, { now: () => T0 });
  const day = dayPuzzles(5);
  const easy = finish(day.puzzleFor("easy"), { start: T0 });
  const hard = perfect(day.puzzleFor("hard"), { start: T0 + 60_000 });
  store.saveGame({ dayNumber: 5, mode: "daily", state: easy });
  store.saveGame({ dayNumber: 5, mode: "daily", state: hard });
  store.saveGame({ dayNumber: 5, mode: "daily", state: createGameState(day.puzzleFor("medium"), { startedAtMs: T0 }) });
  for (const level of DIFFICULTY_LEVELS) assert.ok(backing.getItem(KEYS.game("daily", 5, level)), level);
  assert.equal(backing.getItem(KEYS.game("daily", 5)), null, "the old one-game key is not used by new games");

  const summary = store.getDaySummary({ dayNumber: 5, mode: "daily" });
  assert.equal(summary.status, "playing");
  assert.equal(summary.playing, "medium");
  assert.equal(summary.finishedCount, 2);
  assert.equal(summary.best.difficulty, "hard");
  assert.equal(summary.best.finalScore, hard.result.finalScore);
  assert.equal(summary.games.easy.finalScore, easy.result.finalScore);
  assert.equal(summary.games.easy.effectiveMultiplier, easy.result.effectiveMultiplier);
  assert.equal(summary.games.medium.status, "playing");
  assert.deepEqual(summary.games.medium.locked, cleanDifficulty({ mode: "medium", multiplier: day.puzzleFor("medium").multiplier,
    difficultyStars: day.puzzleFor("medium").difficultyStars, bonusThreshold: 400, drawVersion: 2, scoringVersion: 2 }));
  assert.equal(summary.games[CLASSIC_SLOT].status, "unplayed");
  // each level loads only with its own puzzle
  assert.equal(store.loadGame({ dayNumber: 5, mode: "daily", puzzle: day.puzzleFor("easy") }).state.result.finalScore,
    easy.result.finalScore);
  assert.equal(store.loadGame({ dayNumber: 5, mode: "daily", puzzle: day.puzzleFor("hard") }).state.result.finalScore,
    hard.result.finalScore);
  assert.equal(store.getGameSummary({ dayNumber: 5, mode: "daily" }).status, "playing", "archive: a game in progress");
  // finish Medium too: the archive badge shows the best and how many levels are done
  store.saveGame({ dayNumber: 5, mode: "daily", state: finish(day.puzzleFor("medium"), { start: T0 + 120_000, at: T0 + 129_000 }) });
  const all = store.getGameSummary({ dayNumber: 5, mode: "daily" });
  assert.equal(all.difficulty, "hard");
  assert.equal(all.finishedCount, 3);
  assert.equal(archiveBadge(all).text, `${hard.result.finalScore} pts · ${formatMultiplier(hard.result.effectiveMultiplier)} · 3/3`);
  const rows = buildArchiveRows({ manifest, today: 5, getSummary: (q) => store.getGameSummary(q) });
  assert.equal(rows[0].badge.tone, "done");
  // pruning and clearing reach the level keys
  store.clearGame({ dayNumber: 5, mode: "daily", level: "easy" });
  assert.equal(store.getDaySummary({ dayNumber: 5, mode: "daily" }).games.easy.status, "unplayed");
  assert.equal(store.pruneGames(6), 2);
  assert.equal(store.getDaySummary({ dayNumber: 5, mode: "daily" }).status, "unplayed");
});

test("storage: an old one-game-per-day save (before 4B-3e) is read as its level, keeps its hand and no brake", () => {
  const backing = createMemoryStorage();
  const store = createLocalStore(backing, { now: () => T0 });
  const spec = specOf(4);
  const category = categories.get(spec.categoryId);
  const old = buildDailyDifficulties(category, spec, { drawVersion: 1 });
  // exactly like a 4B-3d save: the old key, a { mode, multiplier, difficultyStars } snapshot, no brake fields
  const puzzle = createPuzzle(spec, old.levels.hard.hand, { difficulty: "hard", multiplier: old.levels.hard.multiplier,
    difficultyStars: old.levels.hard.difficultyStars, bonusThreshold: null, drawVersion: 1 });
  const done = finish(puzzle);
  const legacyKey = KEYS.game("daily", 4);
  const oldSnapshot = { mode: "hard", multiplier: puzzle.multiplier, difficultyStars: puzzle.difficultyStars };
  const state = serializeGameState(done);
  assert.deepEqual(state.difficulty, oldSnapshot, "a puzzle without the brake keeps the old snapshot shape");
  backing.setItem(legacyKey, JSON.stringify({
    v: 1, dayNumber: 4, mode: "daily", categoryId: spec.categoryId, difficulty: oldSnapshot,
    puzzleCheck: puzzleFingerprint(puzzle), savedAtMs: T0, state, warningBadge: null,
    summary: { score: done.result.score.total, shieldIntact: done.shieldIntact, difficulty: "hard",
               multiplier: puzzle.multiplier, difficultyStars: puzzle.difficultyStars, finalScore: 1 },
  }));

  const locked = store.peekGame({ dayNumber: 4, mode: "daily", level: "hard" });
  assert.deepEqual(locked, { difficulty: "hard", multiplier: puzzle.multiplier, difficultyStars: puzzle.difficultyStars,
                             bonusThreshold: null, drawVersion: 1, scoringVersion: 1 });
  assert.equal(store.peekGame({ dayNumber: 4, mode: "daily" }), null, "not a classic game");
  // the loader rebuilds the old independent hand from the lock
  const rebuilt = createDayPuzzles({ spec, category }).puzzleFor("hard", locked);
  assert.deepEqual(rebuilt.solutionIds, puzzle.solutionIds);
  const loaded = store.loadGame({ dayNumber: 4, mode: "daily", puzzle: rebuilt });
  assert.ok(loaded, "the old save resumes");
  assert.equal(loaded.state.result.finalScore, applyMultiplier(done.result.score.total, puzzle.multiplier), "no brake");
  const summary = store.getDaySummary({ dayNumber: 4, mode: "daily" });
  assert.equal(summary.games.hard.status, "finished");
  assert.equal(summary.games.hard.finalScore, applyMultiplier(done.result.score.total, puzzle.multiplier), "stored 1 ignored");
  assert.equal(summary.games.easy.status, "unplayed", "the other levels are still open");
  // saving it again moves it to its level key
  store.saveGame({ dayNumber: 4, mode: "daily", state: loaded.state });
  assert.equal(backing.getItem(legacyKey), null);
  assert.ok(backing.getItem(KEYS.game("daily", 4, "hard")));
  assert.ok(store.loadGame({ dayNumber: 4, mode: "daily", puzzle: rebuilt }));
  // the new hand (drawVersion 2) never resumes the old save
  assert.equal(store.loadGame({ dayNumber: 4, mode: "daily", puzzle: createDayPuzzles({ spec, category }).puzzleFor("hard") }), null);
});

test("storage: history keeps one entry per day and level; old and new keys never double count", () => {
  const backing = createMemoryStorage();
  const store = createLocalStore(backing, { now: () => T0 });
  const entry = (level, score, extra = {}) => ({ dayNumber: 7, score, shieldIntact: true, difficulty: level,
    multiplier: multiplierRange(level)[1], bonusThreshold: 400, finishedAtMs: T0, ...extra });
  assert.equal(store.recordDailyResult(entry("easy", 900)), true);
  assert.equal(store.recordDailyResult(entry("hard", 700, { finishedAtMs: T0 + 1 })), true);
  assert.equal(store.recordDailyResult(entry("hard", 1000)), true, "already stored: the first result is kept");
  const history = store.getHistory();
  assert.deepEqual(history.map((e) => [e.dayNumber, e.difficulty, e.score]), [[7, "easy", 900], [7, "hard", 700]]);
  assert.equal(history[1].finalScore, computeFinalScore(700, 2.5).finalScore);
  assert.equal(history[1].effectiveMultiplier, 1.75);
  // an old one-game-per-day entry (key "8") and the same game recorded again under "8:medium" count once
  const map = JSON.parse(backing.getItem(KEYS.history));
  map[8] = { dayNumber: 8, mode: "daily", status: "finished", score: 600, shieldIntact: false, difficulty: "medium",
             multiplier: 1.5 };
  backing.setItem(KEYS.history, JSON.stringify(map));
  assert.equal(store.recordDailyResult({ dayNumber: 8, score: 600, shieldIntact: false, difficulty: "medium", multiplier: 1.5 }), true);
  assert.equal(store.getHistory().filter((e) => e.dayNumber === 8).length, 1);
  assert.equal(store.getHistory().find((e) => e.dayNumber === 8).finalScore, 900, "old entry: no brake");
  // a finished level save without a history entry is listed for the backfill
  const day = dayPuzzles(6);
  store.saveGame({ dayNumber: 6, mode: "daily", state: finish(day.puzzleFor("medium")) });
  assert.deepEqual(store.listUnrecordedDailyDays(), [6]);
});

// ---------------------------------------------------------------------------- 3. stats: streak & best of day
test("stats: a day counts once (streak, played); its best game is the official result", () => {
  const rec = (dayNumber, level, score, finishedAtMs) => ({ dayNumber, mode: "daily", status: "finished", score,
    shieldIntact: score === 1000, title: `D${dayNumber}`, difficulty: level, multiplier: multiplierRange(level)[1],
    bonusThreshold: 400, finishedAtMs });
  const records = [
    rec(1, "easy", 900, 1), rec(1, "medium", 850, 2), rec(1, "hard", 832, 3),         // 1300 · 1478 · 1731
    rec(2, "hard", 300, 4), rec(2, "easy", 1000, 5),                                   // 300 · 1400
    rec(3, "medium", 650, 6),
  ];
  const stats = computeStats(records, 3);
  assert.equal(stats.played, 3, "days, not games");
  assert.equal(stats.games, 6);
  assert.equal(stats.streak, 3, "finishing a 2nd or 3rd level does not extend the streak again");
  assert.equal(stats.bestStreak, 3);
  assert.deepEqual(stats.modes, { easy: 2, medium: 2, hard: 2, classic: 0 });
  const days = dailyResults(records, 3);
  assert.deepEqual(days.map((d) => [d.best.difficulty, d.best.finalScore]),
    [["hard", 1731], ["easy", 1400], ["medium", computeFinalScore(650, 1.95).finalScore]]);
  assert.equal(stats.avgScore, Math.round((1731 + 1400 + computeFinalScore(650, 1.95).finalScore) / 3));
  assert.equal(stats.best.score, 1731);
  assert.equal(stats.best.difficulty, "hard");
  assert.equal(stats.best.effectiveMultiplier, 2.08);
  assert.equal(stats.shieldKept, 1, "on the daily bests");
  assert.deepEqual(stats.distribution.map((b) => b.count), [1, 1, 1, 0, 0], "base score of each day's best");
  // ties keep the game finished first, then the easier level
  assert.equal(pickDayBest([{ finalScore: 900, finishedAtMs: 9, difficulty: "hard" },
                            { finalScore: 900, finishedAtMs: 3, difficulty: "medium" }]).difficulty, "medium");
  assert.equal(pickDayBest([{ finalScore: 900, difficulty: "hard" }, { finalScore: 900, difficulty: "easy" }]).difficulty, "easy");
  assert.equal(pickDayBest([{ finalScore: null }]), null);
  // a repeated level of the same day (impossible in the app) counts once
  assert.equal(computeStats([...records, rec(3, "medium", 1000, 7)], 3).avgScore, stats.avgScore);
});

// ---------------------------------------------------------------------------- 3. Sandbox & Practice
test("Sandbox: the day summary reads as nothing played; a Practice level game never counts", () => {
  const backing = createMemoryStorage();
  const store = createLocalStore(backing, { now: () => T0 });
  const sandbox = createSandboxController({ session: createMemoryStorage() });
  const guarded = guardStore(store, () => sandbox.isActive());
  const day = dayPuzzles(5);
  store.saveGame({ dayNumber: 5, mode: "daily", state: finish(day.puzzleFor("easy")) });
  sandbox.activate();
  assert.equal(guarded.getDaySummary({ dayNumber: 5, mode: "daily" }), null);
  assert.equal(guarded.saveGame({ dayNumber: 5, mode: "daily", state: finish(day.puzzleFor("hard")) }), false);
  sandbox.deactivate();
  assert.equal(guarded.getDaySummary({ dayNumber: 5, mode: "daily" }).finishedCount, 1);
  const practice = perfect(day.puzzleFor("medium"), { mode: "archive" });
  store.saveGame({ dayNumber: 5, mode: "archive", state: practice });
  assert.equal(store.getDaySummary({ dayNumber: 5, mode: "archive" }).games.medium.status, "finished");
  assert.equal(store.getDaySummary({ dayNumber: 5, mode: "daily" }).games.medium.status, "unplayed");
  assert.equal(practice.isLeaderboardEligible, false);
  assert.equal(summarizeFinishedState(practice).finalScore, applyMultiplier(1000, practice.puzzle.multiplier));
});

// ---------------------------------------------------------------------------- 3. share card & text
test("share: effective multiplier on the card; the day's best named when another level scored higher", () => {
  const day = dayPuzzles(5);
  const view = getPublicView(finish(day.puzzleFor("easy")));
  const best = { finalScore: view.finalScore + 500, difficulty: "hard" };
  const text = formatShareText(view, undefined, { dayBest: best });
  assert.match(text, new RegExp(`\\n👑 Today's best: ${best.finalScore} pts · Hard\\n\\nhttps://`));
  assert.ok(!formatShareText(view).includes("Today's best"), "one level: no extra line");
  assert.ok(!formatShareText(view, undefined, { dayBest: { finalScore: view.finalScore, difficulty: "easy" } })
    .includes("Today's best"), "the shared game is the best");
  const model = buildShareCardModel(view, { dayBest: best });
  assert.equal(model.challenge, `Today's best: ${best.finalScore}. Beat it?`);
  assert.equal(model.levelText, `EASY · ${formatMultiplier(view.effectiveMultiplier)} · base ${view.score.total}`);
  assert.equal(buildShareCardModel(view).challenge, `Can you beat my ${view.finalScore}?`);
  for (const card of view.actualOrder) assert.ok(!text.includes(card.label) && !JSON.stringify(model).includes(card.display));
});

// ---------------------------------------------------------------------------- 3. UI: briefing cards & finish buttons
/** The smallest DOM the h() helper needs: elements, text nodes, attributes, events, classList, dataset. */
function installFakeDom() {
  class Node {}
  class Text extends Node { constructor(text) { super(); this.textContent = String(text); } }
  class Element extends Node {
    constructor(tag) {
      super();
      Object.assign(this, { tagName: tag.toUpperCase(), children: [], attributes: {}, dataset: {}, listeners: {},
                            className: "", textContent: "" });
      const el = this;
      this.classList = { toggle(name, on) {
        const set = new Set(el.className.split(/\s+/).filter(Boolean));
        if (on) set.add(name); else set.delete(name);
        el.className = [...set].join(" ");
      } };
    }
    setAttribute(name, value) { this.attributes[name] = value; if (name.startsWith("data-")) this.dataset[name.slice(5)] = value; }
    getAttribute(name) { return this.attributes[name] ?? null; }
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
    append(...nodes) { this.children.push(...nodes); }
    dispatch(type, event = {}) { for (const fn of this.listeners[type] ?? []) fn({ target: this, ...event }); }
    get innerText() { return [this.textContent, ...this.children.map((c) => c.innerText ?? c.textContent)].join(" ").trim(); }
    all(predicate, out = []) {
      if (predicate(this)) out.push(this);
      for (const child of this.children) if (child instanceof Element) child.all(predicate, out);
      return out;
    }
  }
  globalThis.Node = Node;
  globalThis.document = { createElement: (tag) => new Element(tag), createTextNode: (text) => new Text(text) };
  return () => { delete globalThis.Node; delete globalThis.document; };
}

test("UI: briefing cards show Up to ×…, done levels show ✓ score (tap = view), only open levels can be picked", async () => {
  const restore = installFakeDom();
  try {
    const { renderDifficultyPicker, renderOtherModes } = await import("../src/ui/screens.js");
    const day = dayPuzzles(5);
    const games = { easy: { status: "finished", finalScore: 1102 }, medium: { status: "unplayed" },
                    hard: { status: "unplayed" } };
    const picked = [];
    const viewed = [];
    const picker = renderDifficultyPicker({ preview: day.preview, selected: "medium", onSelect: (l) => picked.push(l),
                                            games, onView: (l) => viewed.push(l) });
    const options = picker.all((el) => el.dataset.level);
    assert.deepEqual(options.map((o) => o.dataset.level), DIFFICULTY_LEVELS);
    const [easy, medium, hard] = options;
    assert.equal(easy.tagName, "BUTTON");
    assert.match(easy.innerText, /✓ 1102 pts/);
    assert.equal(easy.getAttribute("disabled"), null, "a done level opens its result");
    easy.dispatch("click");
    assert.deepEqual(viewed, ["easy"]);
    assert.equal(medium.tagName, "LABEL");
    assert.match(medium.innerText, new RegExp(`Up to ${formatMultiplier(day.preview.medium.multiplier).replace(".", "\\.")}`));
    assert.match(hard.innerText, new RegExp(`Up to ${formatMultiplier(day.preview.hard.multiplier).replace(".", "\\.")}`));
    assert.equal(picker.all((el) => el.tagName === "INPUT").length, 2, "only open levels are radios");
    picker.dispatch("change", { target: { value: "hard" } });
    assert.deepEqual(picked, ["hard"]);
    assert.match(hard.className, /is-selected/);

    // finish screen after Easy: Play buttons for the open levels, a chip for the done one, the day's best
    const played = [];
    const modes = renderOtherModes({ current: "medium", preview: day.preview, games: { ...games, medium: { status: "finished", finalScore: 900 } },
                                     onPlay: (l) => played.push(l), onView: (l) => viewed.push(l),
                                     best: { finalScore: 1102, difficulty: "easy" }, finishedCount: 2 });
    const buttons = modes.all((el) => el.tagName === "BUTTON");
    assert.deepEqual(buttons.map((b) => b.textContent), ["Easy ✓ 1102 pts", playLevelText("hard", day.preview.hard.multiplier)]);
    buttons[1].dispatch("click");
    assert.deepEqual(played, ["hard"]);
    buttons[0].dispatch("click");
    assert.deepEqual(viewed, ["easy", "easy"]);
    assert.match(modes.innerText, /Today's best: 1102 pts · EASY/);
    // all three done: no Play button left
    const done = { easy: { status: "finished", finalScore: 1 }, medium: { status: "finished", finalScore: 2 },
                   hard: { status: "finished", finalScore: 3 } };
    const last = renderOtherModes({ current: "hard", preview: day.preview, games: done, onPlay: () => {}, finishedCount: 3,
                                    best: { finalScore: 3, difficulty: "hard" } });
    assert.equal(last.all((el) => el.tagName === "BUTTON" && /^Play/.test(el.textContent)).length, 0);
  } finally {
    restore();
  }
});

// ---------------------------------------------------------------------------- docs
test("rules spec and CLAUDE.md document the brake, the three levels a day and the 4B-3e targets", () => {
  const rules = readFileSync(join(ROOT, "docs", "game-rules.md"), "utf8");
  for (const phrase of ["BONUS_THRESHOLD", "effectiveMultiplier", "18 different cards", "once per UTC day", "best",
                        "P_ij = 0", "Up to ×"]) {
    assert.ok(rules.includes(phrase), `game-rules.md: ${phrase}`);
  }
  const claude = readFileSync(join(ROOT, "CLAUDE.md"), "utf8");
  assert.match(claude, /4B-3e/);
});
