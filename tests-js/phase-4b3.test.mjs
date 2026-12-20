// SixUp 4B-3 tests — difficulty layer: percentile ranks and ties, σ_cat overrides (engine ↔ logger),
// Φ without Math.exp, expected errors, Easy < Medium < Hard multipliers on the 0.05 grid in [1.00, 2.50]
// (4B-3c scale: Easy 1.00–1.40, Medium 1.30–1.95, Hard 1.70–2.50; 4B-3 saves keep their multiplier), 1–5 stars
// straight from the multiplier, the 5–10 % ceiling band, determinism, difficulty-aware draws, finalScore up to
// 2500, locked saves, stats, share texts, Practice / Sandbox isolation and the enriched data pool. No DOM and no
// network.
// Run: node --test "tests-js/**/*.test.mjs"

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  BONUS_THRESHOLD, CANDIDATE_HANDS, DIFFICULTY_LEVELS, DRAW_VERSION, accuracyPercent, computeFinalScore, DIFFICULTY_TARGETS, LEGACY_MULTIPLIER_RANGES, MAX_FINAL_SCORE,
  MODE_BASE_MULTIPLIER, MODE_DYNAMIC_RANGE, MULTIPLIER_MAX, MULTIPLIER_MIN, NEUTRAL_FAME, STAR_CEILINGS, applyMultiplier, buildDailyDifficulties, categoryModel,
  computeDifficultyStars, computeMultiplier, createGameState, createPuzzle, difficultyLabel, difficultyPreview,
  difficultySeed, drawDailyHand, expectedErrors, famePercentileOf, famePool, formatMultiplier, formatShareCard,
  getPublicView, handExpectedErrors, isValidMultiplier, itemSigma, lockSlot, multiplierRange, normalCdf,
  pairErrorProbability, percentileRanks, puzzleMultiplier, resolveSigmaCat, roundMultiplier, selectDailyPuzzleSpec,
  swapSlots,
} from "../src/engine/index.js";
import { createDayPuzzles, loadPuzzle } from "../src/data/loader.js";
import {
  DEFAULT_DIFFICULTY, KEYS, cleanDifficulty, createLocalStore, createMemoryStorage, difficultySnapshot,
} from "../src/storage/localStore.js";
import { archiveBadge } from "../src/ui/archiveDrawer.js";
import { difficultyBadgeText, multiplierEquationText, starsText } from "../src/ui/labels.js";
import { createSandboxController, difficultyPreviewLines, guardStore } from "../src/ui/sandbox.js";
import { buildShareCardModel, formatShareText } from "../src/ui/shareCard.js";
import { computeStats, recordFinal } from "../src/ui/stats.js";
import { modeSummaryText } from "../src/ui/statsDrawer.js";
import { createDiagnosticSnapshot, createLogger, difficultyLogDetail, formatSnapshot, redactSensitive } from "../src/utils/logger.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const T0 = 1_800_000_000_000;
const manifest = JSON.parse(readFileSync(join(ROOT, "data", "manifest.json"), "utf8"));
const categories = new Map(manifest.categories.map((c) => [c.id, JSON.parse(readFileSync(join(ROOT, c.file), "utf8"))]));
// The 4 country categories have no QIDs: neutral 0.5 until scripts/enrich_fame.py looks them up by English
// Wikipedia title (Phase 4B-3c); a category whose items are all 0.5 has no real fame data.
const TITLE_CATEGORIES = new Set(["countries-gdp-per-capita", "countries-gdp", "country-area", "country-population"]);
const hasRealFame = (category) => !category.items.every((item) => famePercentileOf(item) === NEUTRAL_FAME);
// famePercentile comes from the scripts/enrich_fame.py data run; until it lands every card is neutral (0.5),
// so the checks that need real fame values wait for it (reported as skipped, never as passed).
const POOL_ENRICHED = [...categories.values()].every((c) => c.items.every((item) => "famePercentile" in item));
const NEEDS_FAME = POOL_ENRICHED ? {} : { skip: "pool not enriched yet: run scripts/enrich_fame.py" };
// Phase 4B-3d data: scripts/enrich_fame.py adds a "Wikimedia Pageviews API: …" entry to the sources of every
// category it ranks by pageviews + Vital Articles. Without it the pool still has the 4B-3c sitelinks ranks.
const hasPopularity = (category) => (category.sources ?? [])
  .some((source) => String(source?.name ?? "").startsWith("Wikimedia Pageviews API"));
const POPULARITY_CATEGORIES = [...categories.values()].filter(hasPopularity).length;
const specOf = (day) => selectDailyPuzzleSpec(manifest, day);
const dayOf = (day, options) => buildDailyDifficulties(categories.get(specOf(day).categoryId), specOf(day), options);

/** A synthetic category: values 10, 20, … and famePercentile spread evenly (most famous = last). */
function syntheticCategory(n = 40, { fame = (i) => i / (n - 1), id = "synthetic" } = {}) {
  return {
    id, title: "Synthetic", prompt: "Sort.", unit: "m", directions: { asc: "Low → High", desc: "High → Low" },
    drawRules: { allowEqual: false, minGapAbs: 1 }, sourceNote: "Synthetic.",
    items: Array.from({ length: n }, (_, i) => ({
      id: `S${i}`, label: `Item ${i}`, sub: "x", value: 10 * (i + 1), display: `${10 * (i + 1)} m`,
      sourceRef: `Wikidata Q${1000 + i} P2048`, famePercentile: fame(i),
    })),
  };
}
const SYN_SPEC = { dayNumber: 9, dateUtc: "2026-12-23", categoryId: "synthetic", title: "Synthetic", direction: "asc" };

/** Lock five cards from the start order (any result) and return the finished state. */
function finish(puzzle, mode = "daily", lockAt = T0 + 9000) {
  let state = createGameState(puzzle, { startedAtMs: T0, mode });
  while (state.status === "playing") {
    state = lockSlot(state, state.slots.findIndex((s) => s.lockState === "unlocked"), lockAt).state;
  }
  return state;
}

/** A perfect game (shield intact, 6/6 within 10 s → base score 1000). */
function perfect(puzzle, mode = "daily") {
  let state = createGameState(puzzle, { startedAtMs: T0, mode });
  for (let i = 0; i < 6; i += 1) {
    const at = state.slots.findIndex((s) => s.cardId === puzzle.solutionIds[i]);
    if (at !== i) state = swapSlots(state, i, at);
  }
  for (let i = 0; i < 5; i += 1) state = lockSlot(state, i, T0 + 5000).state;
  assert.equal(state.result.score.total, 1000);
  return state;
}

// ---------------------------------------------------------------------------- percentile ranks & ties
test("percentile ranks: rank / (n − 1), average rank for ties, 0.5 for one item, no clipping", () => {
  assert.deepEqual(percentileRanks([]), []);
  assert.deepEqual(percentileRanks([42]), [0.5]);
  assert.deepEqual(percentileRanks([30, 10, 20]), [1, 0, 0.5]);
  assert.deepEqual(percentileRanks([5, 1, 9, 13, 100]), [0.25, 0, 0.5, 0.75, 1], "extremes stay 0 and 1 (no 10–90 % clip)");
  // ties: ranks 1 and 2 of 0..3 share 1.5 → 0.5; symmetric and independent of the input order
  assert.deepEqual(percentileRanks([1, 7, 7, 9]), [0, 0.5, 0.5, 1]);
  assert.deepEqual(percentileRanks([7, 9, 1, 7]), [0.5, 1, 0, 0.5]);
  assert.deepEqual(percentileRanks([3, 3, 3]), [0.5, 0.5, 0.5]);
  assert.deepEqual(percentileRanks([-2.5, -2.5, 4]), [0.25, 0.25, 1]);
  assert.throws(() => percentileRanks([1, Number.NaN]), TypeError);
  assert.throws(() => percentileRanks("12"), TypeError);
  // the same value always gets the same z, whatever the order of the list
  const values = [50, 10, 40, 10, 30, 50, 20];
  const z = percentileRanks(values);
  const shuffled = [10, 50, 20, 50, 10, 40, 30];
  const z2 = percentileRanks(shuffled);
  for (const v of new Set(values)) assert.equal(z[values.indexOf(v)], z2[shuffled.indexOf(v)], `value ${v}`);
});

test("model inputs: fame, unknownness, σ_i = σ_cat · (0.04 + 0.20 · u_i) and the category model", () => {
  assert.equal(famePercentileOf({ famePercentile: 0.8 }), 0.8);
  for (const bad of [undefined, null, -0.1, 1.2, Number.NaN, "0.7"]) {
    assert.equal(famePercentileOf({ famePercentile: bad }), NEUTRAL_FAME, String(bad));
  }
  assert.equal(itemSigma(0), 0.04);
  assert.equal(itemSigma(1), 0.24000000000000002);
  assert.equal(itemSigma(0.5, 2), 2 * (0.04 + 0.2 * 0.5));
  const model = categoryModel(syntheticCategory(5));
  assert.deepEqual([...model.keys()], ["S0", "S1", "S2", "S3", "S4"]);
  assert.equal(model.get("S0").z, 0);
  assert.equal(model.get("S4").z, 1);
  assert.equal(model.get("S4").fame, 1);
  assert.equal(model.get("S4").sigma, 0.04, "the most famous item has the smallest σ");
  assert.equal(model.get("S0").sigma, itemSigma(1));
});

// ---------------------------------------------------------------------------- Φ and expected errors
test("Φ: rational approximation with + − × ÷ only, |error| < 2e-7, symmetric", () => {
  const known = [[0, 0.5], [1, 0.8413447460685429], [-1, 0.15865525393145707], [1.96, 0.9750021048517795],
                 [-2.5, 0.006209665325776132], [3, 0.9986501019683699], [0.3, 0.6179114221889527]];
  for (const [x, phi] of known) assert.ok(Math.abs(normalCdf(x) - phi) < 2e-7, `Φ(${x})`);
  for (const x of [0.1, 0.7, 1.3, 2.2, 4]) assert.ok(Math.abs(normalCdf(x) + normalCdf(-x) - 1) < 1e-15);
  assert.equal(normalCdf(Number.POSITIVE_INFINITY), 1);
  assert.equal(normalCdf(Number.NEGATIVE_INFINITY), 0);
  assert.ok(Number.isNaN(normalCdf(Number.NaN)));
  const source = readFileSync(join(ROOT, "src", "engine", "difficulty.js"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");          // code only, no comments
  assert.doesNotMatch(source, /Math\.(exp|pow|log|erf|random)\b/, "no Math.exp (cross-browser identical results)");
  assert.doesNotMatch(source, /\*\*/, "no exponent operator");
});

test("expected errors: P_ij = Φ(−|Δz| / √(σ_i² + σ_j²)), E = Σ over the 15 pairs", () => {
  assert.equal(pairErrorProbability(0.4, 0.4, 0.1, 0.1), 0, "equal values: both orders are right (4B-3e)");
  assert.ok(Math.abs(pairErrorProbability(0, 0.3, 0.1, 0.2) - normalCdf(-0.3 / Math.sqrt(0.05))) < 1e-15);
  assert.equal(pairErrorProbability(0.2, 0.9, 0.1, 0.1), pairErrorProbability(0.9, 0.2, 0.1, 0.1), "symmetric");
  // closer values and less known items → more expected errors
  const near = pairErrorProbability(0.5, 0.55, 0.1, 0.1);
  const far = pairErrorProbability(0.1, 0.9, 0.1, 0.1);
  assert.ok(near > far);
  assert.ok(pairErrorProbability(0.4, 0.6, 0.24, 0.24) > pairErrorProbability(0.4, 0.6, 0.04, 0.04));
  const cards = [0, 0.2, 0.4, 0.6, 0.8, 1].map((z) => ({ z, sigma: 0.14 }));
  let sum = 0;
  for (let i = 0; i < 6; i += 1) for (let j = i + 1; j < 6; j += 1) sum += pairErrorProbability(cards[i].z, cards[j].z, 0.14, 0.14);
  assert.equal(expectedErrors(cards), sum);
  assert.ok(expectedErrors(cards) > 0 && expectedErrors(cards) < 7.5);
  assert.throws(() => handExpectedErrors(categoryModel(syntheticCategory(8)), ["S0", "nope"]), RangeError);
});

// ---------------------------------------------------------------------------- σ_cat overrides (engine ↔ logger)
test("σ_cat overrides: validated, applied by the engine and logged with the same value", () => {
  assert.equal(resolveSigmaCat("a", undefined), 1);
  assert.equal(resolveSigmaCat("a", { a: 1.6 }), 1.6);
  assert.equal(resolveSigmaCat("a", new Map([["a", 0.7]])), 0.7);
  for (const bad of [0, -1, 5, Number.NaN, "1.2", null]) assert.equal(resolveSigmaCat("a", { a: bad }), 1, String(bad));
  assert.equal(resolveSigmaCat("toString", {}), 1, "inherited keys are ignored");

  const spec = specOf(1);
  const category = categories.get(spec.categoryId);
  const plain = buildDailyDifficulties(category, spec);
  const calibrated = buildDailyDifficulties(category, spec, { sigmaOverrides: { [spec.categoryId]: 1.8 } });
  const other = buildDailyDifficulties(category, spec, { sigmaOverrides: { "some-other-category": 1.8 } });
  assert.equal(plain.sigmaCat, 1);
  assert.equal(calibrated.sigmaCat, 1.8);
  assert.deepEqual(other, plain, "an override for another category changes nothing");
  for (const level of DIFFICULTY_LEVELS) {
    assert.ok(calibrated.levels[level].expectedErrors >= plain.levels[level].expectedErrors - 1e-12,
      `${level}: a larger σ_cat never lowers E`);
  }
  // the loader passes the same override through, and the log carries exactly the engine's value
  const day = createDayPuzzles({ spec, category, sigmaOverrides: { [spec.categoryId]: 1.8 } });
  assert.equal(day.sigmaCat, calibrated.sigmaCat);
  const logger = createLogger({ now: () => T0 });
  logger.info("puzzle-load", { categoryId: spec.categoryId, ...difficultyLogDetail({ ...day.puzzleFor("hard"), sigmaCat: day.sigmaCat }) });
  const entry = logger.entries()[0];
  assert.equal(entry.detail.sigmaCat, calibrated.sigmaCat);
  assert.equal(entry.detail.difficulty, "hard");
  assert.equal(entry.detail.multiplier, calibrated.levels.hard.multiplier);
  assert.deepEqual(redactSensitive(entry.detail), entry.detail, "difficulty fields survive redaction");
  assert.deepEqual(day.details().map((r) => r.expectedErrors), DIFFICULTY_LEVELS.map((l) => calibrated.levels[l].expectedErrors));
});

// ---------------------------------------------------------------------------- multiplier, grid, stars
test("multiplier: 4B-3c bases and ranges, clamp [1.00, 2.50], 0.05 grid (Math.round(raw · 20) / 20)", () => {
  assert.deepEqual(MODE_BASE_MULTIPLIER, { easy: 1, medium: 1.3, hard: 1.7 });
  assert.deepEqual(MODE_DYNAMIC_RANGE, { easy: 0.4, medium: 0.65, hard: 0.8 });
  assert.equal(MULTIPLIER_MIN, 1);
  assert.equal(MULTIPLIER_MAX, 2.5);
  assert.equal(roundMultiplier(1.333), 1.35);
  assert.equal(roundMultiplier(1.312), 1.3);
  assert.equal(roundMultiplier(0.4), 1);
  assert.equal(roundMultiplier(2.4), 2.4);
  assert.equal(roundMultiplier(2.474), 2.45);
  assert.equal(roundMultiplier(3.1), 2.5);
  assert.equal(roundMultiplier(2.5), 2.5);
  assert.deepEqual(multiplierRange("easy"), [1, 1.4]);
  assert.deepEqual(multiplierRange("medium"), [1.3, 1.95]);
  assert.deepEqual(multiplierRange("hard"), [1.7, 2.5]);
  for (const level of DIFFICULTY_LEVELS) {
    const [lo, hi] = DIFFICULTY_TARGETS[level];
    const [floor, ceiling] = multiplierRange(level);
    assert.ok(lo < hi, level);
    assert.equal(computeMultiplier(level, 0).multiplier, MODE_BASE_MULTIPLIER[level], `${level}: E ≤ lo → base`);
    assert.equal(computeMultiplier(level, lo).dynamic, 0);
    assert.equal(computeMultiplier(level, hi).multiplier, ceiling, `${level}: E ≥ hi → ceiling`);
    assert.equal(computeMultiplier(level, 99).dynamic, MODE_DYNAMIC_RANGE[level]);
    let previous = 0;
    for (let e = 0; e <= 7.5; e += 0.05) {
      const { multiplier } = computeMultiplier(level, e);
      assert.ok(multiplier >= floor && multiplier <= ceiling, `${level} E ${e}: ${multiplier}`);
      assert.equal(multiplier, Math.round(multiplier * 20) / 20, "0.05 grid");
      assert.ok(multiplier >= previous, "never falls as E grows");
      assert.ok(isValidMultiplier(multiplier, level));
      previous = multiplier;
    }
  }
  assert.equal(isValidMultiplier(1.12), false, "off the grid");
  assert.equal(isValidMultiplier(2.55), false, "above ×2.50");
  assert.equal(isValidMultiplier(2.5), true);
  assert.equal(isValidMultiplier(1.1, "hard"), false, "below the Hard range (both scales)");
  assert.equal(isValidMultiplier(2, "medium"), false, "above the Medium range (both scales)");
  assert.equal(isValidMultiplier(1.45, "easy"), false);
  assert.equal(isValidMultiplier(1.8, "hard"), true);
  assert.equal(isValidMultiplier(1.5, "expert"), false);
  assert.throws(() => computeMultiplier("expert", 1), RangeError);
  assert.throws(() => computeMultiplier("easy", -1), RangeError);
  assert.equal(formatMultiplier(1), "×1.00");
  assert.equal(formatMultiplier(1.15), "×1.15");
  assert.equal(formatMultiplier(1.95), "×1.95");
  assert.equal(formatMultiplier(2.05), "×2.05");
  assert.equal(formatMultiplier(2.5), "×2.50");
  assert.equal(difficultyLabel("hard"), "Hard");
  assert.equal(difficultyLabel(null), "Classic");
});

test("multiplier: games saved under the 4B-3 scale keep their multiplier for their level", () => {
  assert.deepEqual(LEGACY_MULTIPLIER_RANGES, { easy: [1, 1.4], medium: [1.15, 1.55], hard: [1.35, 1.75] });
  for (const [level, [low, high]] of Object.entries(LEGACY_MULTIPLIER_RANGES)) {
    for (let steps = Math.round(low * 20); steps <= Math.round(high * 20); steps += 1) {
      assert.ok(isValidMultiplier(steps / 20, level), `${level} ${steps / 20}`);
    }
  }
  assert.equal(isValidMultiplier(1.15, "medium"), true, "old Medium floor");
  assert.equal(isValidMultiplier(1.35, "hard"), true, "old Hard floor");
  assert.equal(isValidMultiplier(1.1, "medium"), false);
  assert.equal(isValidMultiplier(1.3, "hard"), false);
  // … but a new day never deals them: every computed multiplier sits on the 4B-3c range of its level
  for (const level of DIFFICULTY_LEVELS) {
    const [floor] = multiplierRange(level);
    assert.ok(computeMultiplier(level, 0).multiplier >= floor, level);
  }
});

test("stars: 1–5 straight from the rounded multiplier (≤1.20 · 1.25–1.50 · 1.55–1.85 · 1.90–2.20 · ≥2.25)", () => {
  assert.deepEqual(STAR_CEILINGS, [1.2, 1.5, 1.85, 2.2]);
  const expected = (steps) => (steps <= 24 ? 1 : steps <= 30 ? 2 : steps <= 37 ? 3 : steps <= 44 ? 4 : 5);
  let previous = 1;
  for (let steps = 20; steps <= 50; steps += 1) {
    const stars = computeDifficultyStars(steps / 20);
    assert.equal(stars, expected(steps), `×${(steps / 20).toFixed(2)}`);
    assert.ok(stars >= previous, "monotone");
    previous = stars;
  }
  const table = [[1, 1], [1.2, 1], [1.25, 2], [1.5, 2], [1.55, 3], [1.85, 3], [1.9, 4], [2.2, 4], [2.25, 5], [2.5, 5]];
  for (const [m, stars] of table) assert.equal(computeDifficultyStars(m), stars, `×${m}`);
  // float noise never shifts a band: off-grid input is rounded to the 0.05 grid first
  assert.equal(computeDifficultyStars(1.2 + 1e-12), 1);
  assert.equal(computeDifficultyStars(1.224), 1);
  assert.equal(computeDifficultyStars(1.226), 2);
  assert.equal(computeDifficultyStars(0.5), 1);
  assert.equal(computeDifficultyStars(9), 5);
  // the level ranges map onto these stars: Easy 1–2★, Medium 2–4★, Hard 3–5★
  assert.deepEqual(multiplierRange("easy").map(computeDifficultyStars), [1, 2]);
  assert.deepEqual(multiplierRange("medium").map(computeDifficultyStars), [2, 4]);
  assert.deepEqual(multiplierRange("hard").map(computeDifficultyStars), [3, 5]);
});

test("every day of a year: Easy < Medium < Hard, each inside its own 4B-3c range, stars from the multiplier", () => {
  const meanE = { easy: 0, medium: 0, hard: 0 };
  const meanM = { easy: 0, medium: 0, hard: 0 };
  for (let day = 1; day <= 365; day += 1) {
    const { levels } = dayOf(day);
    const [e, m, h] = DIFFICULTY_LEVELS.map((l) => levels[l]);
    assert.ok(e.multiplier < m.multiplier && m.multiplier < h.multiplier, `day ${day}: ${e.multiplier} ${m.multiplier} ${h.multiplier}`);
    assert.ok(e.difficultyStars <= m.difficultyStars && m.difficultyStars <= h.difficultyStars, `day ${day} stars`);
    for (const level of DIFFICULTY_LEVELS) {
      const entry = levels[level];
      const [floor, ceiling] = multiplierRange(level);
      assert.ok(entry.multiplier >= floor && entry.multiplier <= ceiling, `day ${day} ${level} ${entry.multiplier}`);
      assert.ok(isValidMultiplier(entry.multiplier, level), `day ${day} ${level} ${entry.multiplier}`);
      assert.ok(entry.dynamic >= 0 && entry.dynamic <= MODE_DYNAMIC_RANGE[level] + 1e-9);
      assert.equal(entry.difficultyStars, computeDifficultyStars(entry.multiplier), `day ${day} ${level} stars`);
      meanE[level] += entry.expectedErrors / 365;
      meanM[level] += entry.multiplier / 365;
    }
  }
  assert.ok(meanE.easy < meanE.medium && meanE.medium < meanE.hard, JSON.stringify(meanE));
  assert.ok(meanM.easy < meanM.medium && meanM.medium < meanM.hard, JSON.stringify(meanM));
});

test("real pool: over a year the dynamic part spreads each level across its range", NEEDS_FAME, () => {
  for (const level of DIFFICULTY_LEVELS) {
    const seen = new Set(Array.from({ length: 365 }, (_, i) => dayOf(i + 1).levels[level].multiplier));
    assert.ok(seen.size >= 5, `${level}: ${[...seen].join(", ")}`);
  }
});

/**
 * Ceiling band per level. DIFFICULTY_TARGETS (4B-3e, Easy / Medium re-tuned 4B-3f) are tuned for the 4B-3d
 * pageviews + Vital Articles data: there each level must sit at its ceiling on 5–10 % of the days (4B-3f aims at
 * ~7–8 % for Easy and Medium; the first real run of the 4B-3e targets gave 10.1 % / 11.8 % / 8.5 %). Until the
 * Enrich fame workflow writes that data the pool keeps the 4B-3c sitelinks ranks, whose E is higher (Easy 0.57 /
 * Medium 1.55 / Hard 3.20 with the disjoint draw): the transition band there is Easy and Medium 15–25 % (20.8 % /
 * 19.5 % measured with the 4B-3f targets; 26.6 % / 28.2 % with the 4B-3e ones), Hard 5–10 % (9.0 %).
 * A pool with pageviews on only some categories is never accepted.
 */
function ceilingBands() {
  if (POPULARITY_CATEGORIES === categories.size) {
    return { data: "pageviews + Vital Articles", bands: { easy: [5, 10], medium: [5, 10], hard: [5, 10] } };
  }
  assert.equal(POPULARITY_CATEGORIES, 0, `pageviews data on ${POPULARITY_CATEGORIES}/${categories.size} categories only`);
  return { data: "sitelinks (transition)", bands: { easy: [15, 25], medium: [15, 25], hard: [5, 10] } };
}

test("real pool: each level sits at its ceiling on 5–10 % of the days with real fame data (no inflation)", NEEDS_FAME, () => {
  const atCeiling = { easy: 0, medium: 0, hard: 0 };
  let days = 0;
  for (let day = 1; day <= 365; day += 1) {
    if (!hasRealFame(categories.get(specOf(day).categoryId))) continue;   // a country category before 4B-3c's run
    days += 1;
    const { levels } = dayOf(day);
    for (const level of DIFFICULTY_LEVELS) {
      if (levels[level].multiplier === multiplierRange(level)[1]) atCeiling[level] += 1;
    }
  }
  assert.ok(days >= 300, `days with real fame data: ${days}`);
  const { data, bands } = ceilingBands();
  for (const level of DIFFICULTY_LEVELS) {
    const pct = (100 * atCeiling[level]) / days;
    const [low, high] = bands[level];
    assert.ok(pct >= low && pct <= high,
      `${level} (${data} data): at its ceiling on ${pct.toFixed(1)} % (${atCeiling[level]}/${days}), band ${low}–${high} %`);
  }
});

test("real pool: the ceiling band follows the fame data (strict 5–10 % once pageviews are written)", () => {
  const { data, bands } = ceilingBands();
  if (POPULARITY_CATEGORIES === categories.size) {
    assert.equal(data, "pageviews + Vital Articles");
    for (const level of DIFFICULTY_LEVELS) assert.deepEqual(bands[level], [5, 10]);
  } else {
    assert.equal(POPULARITY_CATEGORIES, 0);
    assert.deepEqual(bands.hard, [5, 10]);
  }
  // The detection reads the sources entry scripts/enrich_fame.py writes (PAGEVIEWS_SOURCE_PREFIX).
  const script = readFileSync(join(ROOT, "scripts", "enrich_fame.py"), "utf8");
  assert.match(script, /PAGEVIEWS_SOURCE_PREFIX = "Wikimedia Pageviews API/);
  assert.ok(hasPopularity({ sources: [{ name: "Wikimedia Pageviews API: 12-month median user views for famePercentile (x)" }] }));
  assert.ok(!hasPopularity({ sources: [{ name: "Wikidata API wbgetentities: sitelinks for famePercentile (x)" }] }));
  assert.ok(!hasPopularity({}));
});

// ---------------------------------------------------------------------------- difficulty-aware draws
test("draws: Easy from the most famous pool, Hard from the whole pool with the highest E", () => {
  const category = syntheticCategory(60);
  assert.equal(famePool(category.items, 0.4).length, 24);
  assert.ok(famePool(category.items, 0.4).every((item) => item.famePercentile >= 36 / 59));
  assert.equal(famePool(category.items, 0.05).length, 6, "never fewer than 6 cards");
  const neutral = syntheticCategory(30, { fame: () => 0.5 });
  assert.equal(famePool(neutral.items, 0.4).length, 30, "neutral fame: ties keep the whole category");

  const { levels } = buildDailyDifficulties(category, SYN_SPEC);
  const fameOf = (level) => levels[level].hand.solutionIds.map((id) => category.items.find((i) => i.id === id).famePercentile);
  assert.ok(fameOf("easy").every((f) => f >= 36 / 59), "Easy cards come from the top 40 % by fame");
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  assert.ok(mean(fameOf("easy")) > mean(fameOf("hard")));
  assert.equal(levels.easy.poolShare, 0.4);
  assert.equal(levels.hard.poolShare, 1);
  // Hard keeps the highest E of its seeded candidates, drawn from the cards Easy and Medium left (4B-3e)
  const model = categoryModel(category);
  const dealt = new Set([...levels.easy.hand.solutionIds, ...levels.medium.hand.solutionIds]);
  const rest = { ...category, items: category.items.filter((item) => !dealt.has(item.id)) };
  const candidates = Array.from({ length: CANDIDATE_HANDS }, (_, k) =>
    handExpectedErrors(model, drawDailyHand(rest, "asc", difficultySeed(SYN_SPEC, "hard", k)).solutionIds));
  assert.equal(levels.hard.expectedErrors, Math.max(...candidates));
  // the independent draw of 4B-3 … 4B-3d (drawVersion 1) is kept for old saves
  const legacy = buildDailyDifficulties(category, SYN_SPEC, { drawVersion: 1 });
  const legacyCandidates = Array.from({ length: CANDIDATE_HANDS }, (_, k) =>
    handExpectedErrors(model, drawDailyHand(category, "asc", difficultySeed(SYN_SPEC, "hard", k)).solutionIds));
  assert.equal(legacy.levels.hard.expectedErrors, Math.max(...legacyCandidates));
  assert.deepEqual(legacy.levels.easy.hand.solutionIds, levels.easy.hand.solutionIds, "Easy is drawn first: unchanged");
  for (const level of DIFFICULTY_LEVELS) {
    const hand = levels[level].hand;
    assert.equal(hand.solutionIds.length, 6);
    assert.equal(new Set(hand.solutionIds).size, 6);
    assert.deepEqual([...hand.initialOrderIds].sort(), [...hand.solutionIds].sort());
  }
});

test("real pool: on categories with real fame data Easy hands are better known than Hard hands", NEEDS_FAME, () => {
  let easier = 0;
  let total = 0;
  for (let day = 1; day <= 120; day += 1) {
    const spec = specOf(day);
    const category = categories.get(spec.categoryId);
    if (!hasRealFame(category)) continue;
    const fame = new Map(category.items.map((i) => [i.id, i.famePercentile]));
    const { levels } = dayOf(day);
    const mean = (level) => levels[level].hand.solutionIds.reduce((s, id) => s + fame.get(id), 0) / 6;
    total += 1;
    if (mean("easy") > mean("hard")) easier += 1;
  }
  assert.ok(easier / total >= 0.9, `${easier}/${total}`);
});

test("determinism: the same day + level gives the same cards, start order and multiplier", () => {
  for (const day of [1, 2, 17, 31, 32, 200]) {
    const spec = specOf(day);
    const a = buildDailyDifficulties(categories.get(spec.categoryId), spec);
    const b = buildDailyDifficulties(structuredClone(categories.get(spec.categoryId)), { ...spec });
    assert.deepEqual(a, b, `day ${day}`);
  }
  // levels use their own seeds: the three hands of a day are not all the same
  let distinct = 0;
  for (let day = 1; day <= 31; day += 1) {
    const { levels } = dayOf(day);
    if (new Set(DIFFICULTY_LEVELS.map((l) => levels[l].hand.solutionIds.join())).size === 3) distinct += 1;
  }
  assert.ok(distinct >= 28, `${distinct}/31`);
  assert.notEqual(difficultySeed(SYN_SPEC, "easy", 0), difficultySeed(SYN_SPEC, "hard", 0));
});

test("briefing preview is spoiler-free: level, multiplier and stars only", () => {
  const spec = specOf(5);
  const category = categories.get(spec.categoryId);
  const day = createDayPuzzles({ spec, category });
  assert.deepEqual(Object.keys(day.preview), ["easy", "medium", "hard"]);
  for (const level of DIFFICULTY_LEVELS) {
    assert.deepEqual(Object.keys(day.preview[level]).sort(), ["difficultyStars", "label", "level", "multiplier"]);
  }
  const text = JSON.stringify(difficultyPreview(buildDailyDifficulties(category, spec)));
  for (const item of category.items) {
    assert.ok(!text.includes(`"${item.label}"`) && !text.includes(item.display), `leaks ${item.label}`);
  }
});

// ---------------------------------------------------------------------------- final score
test("finalScore = round(baseScore × multiplier), exact on the 0.05 grid (a true .5 rounds up)", () => {
  assert.equal(MAX_FINAL_SCORE, 2500);
  assert.equal(applyMultiplier(880, 1.35), 1188);
  assert.equal(applyMultiplier(1000, 1.75), 1750);
  assert.equal(applyMultiplier(1000, 2.5), 2500);
  assert.equal(applyMultiplier(880, 2.35), 2068);
  assert.equal(applyMultiplier(999, 2.45), 2448, "2447.55 rounds up");
  assert.throws(() => applyMultiplier(1000, 2.55), RangeError);
  assert.equal(applyMultiplier(512, 1), 512);
  assert.equal(applyMultiplier(0, 1.5), 0);
  assert.equal(applyMultiplier(50, 1.15), 58, "57.5 rounds up (the binary 1.15 would give 57)");
  let same = 0;
  for (let steps = 20; steps <= 50; steps += 1) {
    const m = steps / 20;
    for (let base = 0; base <= 1000; base += 1) {
      const exact = applyMultiplier(base, m);
      assert.equal(exact, Math.round((base * steps) / 20));
      if (exact === Math.round(base * m)) same += 1;
    }
  }
  assert.ok(same / (16 * 1001) > 0.998, "equal to Math.round(base × multiplier) except binary .5 edge cases");
  assert.throws(() => applyMultiplier(10.5, 1), RangeError);
  assert.throws(() => applyMultiplier(10, 1.12), RangeError);
});

test("game: the chosen level rides on the puzzle; result and view carry base, multiplier and final score", () => {
  const spec = specOf(5);
  const day = createDayPuzzles({ spec, category: categories.get(spec.categoryId) });
  // 4B-5: v1 rules (a game saved before scoring v2); v2 games are covered by tests-js/phase-4b5.test.mjs
  const today = day.puzzleFor("hard");
  const hard = day.puzzleFor("hard", { multiplier: today.multiplier, difficultyStars: today.difficultyStars,
                                      bonusThreshold: BONUS_THRESHOLD, drawVersion: DRAW_VERSION, scoringVersion: 1 });
  assert.equal(today.scoringVersion, 2);
  assert.equal(hard.scoringVersion, 1);
  assert.equal(hard.difficulty, "hard");
  assert.ok(isValidMultiplier(hard.multiplier, "hard"));
  assert.equal(hard.bonusThreshold, BONUS_THRESHOLD);
  assert.equal(hard.drawVersion, DRAW_VERSION);
  const state = finish(hard);
  assert.equal(state.result.baseScore, state.result.score.total);
  assert.equal(state.result.multiplier, hard.multiplier);
  assert.equal(state.result.maxMultiplier, hard.multiplier);
  const expected = computeFinalScore(state.result.score.total, hard.multiplier);
  assert.equal(state.result.finalScore, expected.finalScore);
  assert.equal(state.result.effectiveMultiplier, expected.effectiveMultiplier);
  assert.equal(state.result.accuracy, expected.accuracy);
  const playing = getPublicView(createGameState(hard, { startedAtMs: T0 }));
  assert.equal(playing.difficulty, "hard");
  assert.equal(playing.multiplier, hard.multiplier);
  assert.equal(playing.finalScore, undefined, "no score while playing");
  const view = getPublicView(state);
  assert.equal(view.finalScore, state.result.finalScore);
  assert.equal(view.baseScore, state.result.score.total);
  assert.equal(view.effectiveMultiplier, state.result.effectiveMultiplier);
  assert.equal(view.bonusThreshold, BONUS_THRESHOLD);
  assert.match(view.shareText, new RegExp(`^${view.finalScore} pts · HARD ${formatMultiplier(view.effectiveMultiplier)} \\(${view.score.total} / 1000\\)`, "m"));
  // a classic puzzle (no level) keeps the old result and share text
  const classic = createPuzzle(spec, drawDailyHand(categories.get(spec.categoryId), spec.direction, spec.seed));
  assert.equal(classic.difficulty, null);
  assert.equal(puzzleMultiplier(classic), 1);
  const classicView = getPublicView(finish(classic));
  assert.equal(classicView.finalScore, classicView.score.total);
  assert.match(formatShareCard(classicView), new RegExp(`^${classicView.score.total} / 1000 · `, "m"));
  assert.throws(() => createPuzzle(spec, day.puzzleFor("easy"), { difficulty: "easy", multiplier: 1.6 }), RangeError);
});

test("loader: every day has three level puzzles; a save's locked multiplier wins over today's value", async () => {
  const fetchFn = async (url) => {
    const file = join(ROOT, new URL(url).pathname.replace(/^\/SixUp\//, ""));
    return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(file, "utf8")) };
  };
  const loaded = await loadPuzzle({ dayNumber: 7, baseUrl: "https://nexxus61.github.io/SixUp/", fetchFn });
  const reference = buildDailyDifficulties(loaded.category, loaded.spec);
  for (const level of DIFFICULTY_LEVELS) {
    const puzzle = loaded.day.puzzleFor(level);
    assert.deepEqual(puzzle.solutionIds, reference.levels[level].hand.solutionIds);
    assert.equal(puzzle.multiplier, reference.levels[level].multiplier);
    assert.equal(puzzle.difficultyStars, reference.levels[level].difficultyStars);
  }
  const [low] = multiplierRange("medium");
  const locked = loaded.day.puzzleFor("medium", { multiplier: low, difficultyStars: 2 });
  assert.equal(locked.multiplier, low);
  assert.equal(locked.difficultyStars, 2);
  assert.equal(loaded.day.puzzleFor("medium", { multiplier: 2 }).multiplier, reference.levels.medium.multiplier,
    "a multiplier outside the level's range is ignored");
  const legacy = loaded.day.puzzleFor("medium", { multiplier: 1.15, difficultyStars: 2 });
  assert.equal(legacy.multiplier, 1.15, "a save from the 4B-3 scale keeps its locked multiplier");
  assert.equal(legacy.difficultyStars, 2);
  // a save from before 4B-3e (drawVersion 1, no brake) gets its old independent hand and no brake back
  const independent = buildDailyDifficulties(loaded.category, loaded.spec, { drawVersion: 1 });
  const old = loaded.day.puzzleFor("hard", { multiplier: 2.5, difficultyStars: 5, bonusThreshold: null, drawVersion: 1 });
  assert.deepEqual(old.solutionIds, independent.levels.hard.hand.solutionIds);
  assert.equal(old.bonusThreshold, null);
  assert.equal(old.drawVersion, 1);
  const fresh = loaded.day.puzzleFor("hard", { multiplier: 2.5, difficultyStars: 5, bonusThreshold: 400, drawVersion: 2 });
  assert.deepEqual(fresh.solutionIds, reference.levels.hard.hand.solutionIds);
  assert.equal(fresh.bonusThreshold, 400);
  assert.throws(() => loaded.day.puzzleFor("expert"), RangeError);
});

// ---------------------------------------------------------------------------- saves & stats
test("saves: the level and multiplier are locked in the save; mismatches and edits are rejected", () => {
  const spec = specOf(5);
  const day = createDayPuzzles({ spec, category: categories.get(spec.categoryId) });
  const backing = createMemoryStorage();
  const store = createLocalStore(backing, { now: () => T0 });
  assert.equal(store.getDifficulty(), DEFAULT_DIFFICULTY);
  assert.equal(store.setDifficulty("hard"), true);
  assert.equal(store.getDifficulty(), "hard");
  assert.throws(() => store.setDifficulty("expert"), RangeError);
  backing.setItem(KEYS.difficulty, "nightmare");
  assert.equal(store.getDifficulty(), DEFAULT_DIFFICULTY);

  const hard = day.puzzleFor("hard");
  const lock = { difficulty: "hard", multiplier: hard.multiplier, difficultyStars: hard.difficultyStars,
                 bonusThreshold: BONUS_THRESHOLD, drawVersion: DRAW_VERSION, scoringVersion: 2 };
  assert.equal(store.peekGame({ dayNumber: 5, mode: "daily", level: "hard" }), null);
  store.saveGame({ dayNumber: 5, mode: "daily", state: createGameState(hard, { startedAtMs: T0 }) });
  const key = KEYS.game("daily", 5, "hard");
  assert.equal(key, "sixup:v1:game:daily:5:hard", "one save per level (4B-3e)");
  const record = JSON.parse(backing.getItem(key));
  assert.deepEqual(record.difficulty, { mode: "hard", multiplier: hard.multiplier, difficultyStars: hard.difficultyStars,
                                        bonusThreshold: BONUS_THRESHOLD, drawVersion: DRAW_VERSION, scoringVersion: 2 });
  assert.deepEqual(record.state.difficulty, record.difficulty);
  assert.deepEqual(store.peekGame({ dayNumber: 5, mode: "daily", level: "hard" }), lock);
  assert.equal(store.peekGame({ dayNumber: 5, mode: "daily", level: "easy" }), null, "other levels are untouched");
  assert.ok(store.loadGame({ dayNumber: 5, mode: "daily", puzzle: hard }));

  // finished: the summary stores base, accuracy, max / effective multiplier and final score (recomputed, never trusted)
  const done = finish(hard);
  store.saveGame({ dayNumber: 5, mode: "daily", state: done });
  const saved = JSON.parse(backing.getItem(key));
  assert.equal(saved.summary.baseScore, done.result.score.total);
  assert.equal(saved.summary.finalScore, done.result.finalScore);
  assert.equal(saved.summary.multiplier, hard.multiplier);
  assert.equal(saved.summary.maxMultiplier, hard.multiplier);
  assert.equal(saved.summary.effectiveMultiplier, done.result.effectiveMultiplier);
  assert.equal(saved.summary.accuracy, done.result.accuracy);
  assert.equal(saved.summary.bonusThreshold, BONUS_THRESHOLD);
  assert.equal(saved.summary.difficulty, "hard");
  const restored = store.loadGame({ dayNumber: 5, mode: "daily", puzzle: hard });
  assert.equal(restored.state.result.finalScore, done.result.finalScore);
  const summary = store.getGameSummary({ dayNumber: 5, mode: "daily" });
  assert.equal(summary.finalScore, done.result.finalScore);
  assert.equal(archiveBadge(summary).text, `${done.result.finalScore} pts · ${formatMultiplier(done.result.effectiveMultiplier)}`);
  // a tampered final score in the summary is ignored
  saved.summary.finalScore = 2500;
  backing.setItem(key, JSON.stringify(saved));
  assert.equal(store.getGameSummary({ dayNumber: 5, mode: "daily", level: "hard" }).finalScore, done.result.finalScore);

  // the same cards with another multiplier, brake or draw never resume this save (it is removed)
  for (const change of [{ multiplier: hard.multiplier === 2.5 ? 2.45 : 2.5 }, { bonusThreshold: 300 }, { drawVersion: 1 }]) {
    store.saveGame({ dayNumber: 5, mode: "daily", state: done });
    assert.equal(store.loadGame({ dayNumber: 5, mode: "daily", puzzle: { ...hard, ...change } }), null, JSON.stringify(change));
    assert.equal(backing.getItem(key), null);
  }
  // an edited multiplier or threshold in the save is refused as well
  for (const edit of [(d) => { d.multiplier = 1.74; }, (d) => { d.bonusThreshold = 1200; }, (d) => { d.drawVersion = 7; }]) {
    store.saveGame({ dayNumber: 5, mode: "daily", state: done });
    const edited = JSON.parse(backing.getItem(key));
    edit(edited.difficulty);
    backing.setItem(key, JSON.stringify(edited));
    assert.deepEqual(store.peekGame({ dayNumber: 5, mode: "daily", level: "hard" }), cleanDifficulty(null), "broken snapshot");
    assert.equal(store.loadGame({ dayNumber: 5, mode: "daily", puzzle: hard }), null);
  }
  assert.equal(difficultySnapshot({ difficulty: "easy", multiplier: 1.6 }), null);
});

test("saves from before levels: classic puzzle, multiplier 1.00, final = base", () => {
  const spec = specOf(5);
  const category = categories.get(spec.categoryId);
  const classic = createPuzzle(spec, drawDailyHand(category, spec.direction, spec.seed));
  const backing = createMemoryStorage();
  const store = createLocalStore(backing, { now: () => T0 });
  const done = finish(classic);
  store.saveGame({ dayNumber: 5, mode: "daily", state: done });
  const record = JSON.parse(backing.getItem(KEYS.game("daily", 5)));
  delete record.difficulty;                                    // exactly like a 4B-2b save
  delete record.state.difficulty;
  record.summary = { score: done.result.score.total, shieldIntact: done.shieldIntact };
  backing.setItem(KEYS.game("daily", 5), JSON.stringify(record));
  assert.deepEqual(store.peekGame({ dayNumber: 5, mode: "daily" }),
    { difficulty: null, multiplier: 1, difficultyStars: null, bonusThreshold: null, drawVersion: null, scoringVersion: 1 });
  const loaded = store.loadGame({ dayNumber: 5, mode: "daily", puzzle: classic });
  assert.equal(loaded.state.result.finalScore, done.result.score.total);
  assert.equal(loaded.state.result.effectiveMultiplier, 1);
  assert.deepEqual(store.getGameSummary({ dayNumber: 5, mode: "daily" }),
    { status: "finished", score: done.result.score.total, shieldIntact: done.shieldIntact });
  // a level puzzle can never resume a classic save
  assert.equal(store.loadGame({ dayNumber: 5, mode: "daily", puzzle: createDayPuzzles({ spec, category }).puzzleFor("easy") }), null);
});

test("stats: Avg Score and Best use the final score; the distribution stays on the base score", () => {
  const rec = (dayNumber, score, extra = {}) => ({ dayNumber, mode: "daily", status: "finished", score, shieldIntact: true,
                                                    title: `T${dayNumber}`, ...extra });
  const records = [
    rec(1, 800, { difficulty: "hard", multiplier: 2.25 }),         // final 1800
    rec(2, 950),                                                    // classic, final 950
    rec(3, 900, { difficulty: "easy", multiplier: 1.1 }),          // final 990
    rec(4, 700, { difficulty: "medium", multiplier: 1.3, finalScore: 1750 }),   // stored final ignored → 910
    rec(5, 600, { difficulty: "hard", multiplier: 1.1 }),          // 1.10 is not a Hard multiplier → Classic
    rec(6, 1000, { difficulty: "hard", multiplier: 2.5 }),         // the maximum: 2500
    rec(7, 500, { difficulty: "medium", multiplier: 1.15 }),       // a 4B-3 save still counts: 575
  ];
  // records without bonusThreshold are games from before the accuracy brake: final = round(base × M)
  const stats = computeStats(records, 7);
  assert.equal(stats.played, 7);
  assert.equal(stats.avgScore, Math.round((1800 + 950 + 990 + 910 + 600 + 2500 + 575) / 7));
  assert.deepEqual(stats.best, { score: 2500, dayNumber: 6, title: "T6", categoryId: null, baseScore: 1000,
                                 difficulty: "hard", multiplier: 2.5, effectiveMultiplier: 2.5 });
  assert.deepEqual(stats.distribution.map((b) => b.count), [3, 1, 2, 1, 0], "bands use the 0..1000 base score");
  assert.deepEqual(stats.modes, { easy: 1, medium: 2, hard: 2, classic: 2 });
  assert.equal(stats.avgMultiplier, 1.47);
  assert.equal(modeSummaryText(stats), "Easy 1 · Medium 2 · Hard 2 · Classic 2 · Avg ×1.47");
  const legacyFinal = (difficulty, multiplier, finalScore) => ({ difficulty, multiplier, maxMultiplier: multiplier,
    effectiveMultiplier: multiplier, accuracy: null, finalScore });
  assert.deepEqual(recordFinal(records[3]), legacyFinal("medium", 1.3, 910));
  assert.deepEqual(recordFinal(records[5]), legacyFinal("hard", 2.5, 2500));
  assert.deepEqual(recordFinal(records[6]), legacyFinal("medium", 1.15, 575));
  // with the brake (4B-3e): accuracy (832 − 400) / 600 = 72 % → ×2.08 → 1731
  assert.deepEqual(recordFinal(rec(8, 832, { difficulty: "hard", multiplier: 2.5, bonusThreshold: 400 })),
    { difficulty: "hard", multiplier: 2.5, maxMultiplier: 2.5, effectiveMultiplier: 2.08, accuracy: 0.72, finalScore: 1731 });
  // Practice and Sandbox games stay out, whatever their level
  const isolated = computeStats([
    rec(1, 990, { mode: "archive", difficulty: "hard", multiplier: 1.75 }),
    rec(2, 990, { sandbox: true, difficulty: "hard", multiplier: 1.75 }),
  ], 5);
  assert.equal(isolated.empty, true);
});

test("history keeps the level; the final score is recomputed from base × multiplier", () => {
  const store = createLocalStore(createMemoryStorage(), { now: () => T0 });
  assert.equal(store.recordDailyResult({ dayNumber: 3, score: 880, shieldIntact: true, difficulty: "hard",
                                         multiplier: 2.35, difficultyStars: 5, finalScore: 9999 }), true);
  const [entry] = store.getHistory();
  assert.equal(entry.finalScore, 2068, "no bonusThreshold: a game from before the brake keeps base × M");
  assert.equal(entry.baseScore, 880);
  assert.equal(entry.difficulty, "hard");
  assert.equal(entry.difficultyStars, 5);
  assert.equal(store.recordDailyResult({ dayNumber: 4, score: 500, shieldIntact: true, difficulty: "easy", multiplier: 1.6 }),
    false, "a multiplier outside the level's range is a broken entry");
  assert.equal(computeStats(store.getHistory(), 5).avgScore, 2068);
});

// ---------------------------------------------------------------------------- Practice & Sandbox isolation
test("Sandbox: no level preference, save or history is written; peekGame sees nothing", () => {
  const backing = createMemoryStorage();
  const store = createLocalStore(backing, { now: () => T0 });
  const session = createMemoryStorage();
  const sandbox = createSandboxController({ session });
  const guarded = guardStore(store, () => sandbox.isActive());
  const spec = specOf(5);
  const day = createDayPuzzles({ spec, category: categories.get(spec.categoryId) });
  store.setDifficulty("easy");
  guarded.saveGame({ dayNumber: 5, mode: "daily", state: createGameState(day.puzzleFor("easy"), { startedAtMs: T0 }) });
  const before = JSON.stringify(Object.fromEntries(Array.from({ length: backing.length }, (_, i) => [backing.key(i), backing.getItem(backing.key(i))])));
  sandbox.activate();
  assert.equal(guarded.setDifficulty("hard"), false);
  assert.equal(guarded.peekGame({ dayNumber: 5, mode: "daily", level: "easy" }), null);
  assert.equal(guarded.getDaySummary({ dayNumber: 5, mode: "daily" }), null);
  const done = perfect(day.puzzleFor("hard"), "archive");
  assert.equal(guarded.saveGame({ dayNumber: 5, mode: "daily", state: done }), false);
  assert.equal(guarded.recordDailyResult({ dayNumber: 5, score: 1000, shieldIntact: true, difficulty: "hard",
                                           multiplier: done.puzzle.multiplier }), false);
  const after = JSON.stringify(Object.fromEntries(Array.from({ length: backing.length }, (_, i) => [backing.key(i), backing.getItem(backing.key(i))])));
  assert.equal(after, before, "localStorage is byte-for-byte unchanged");
  assert.equal(guarded.getDifficulty(), "easy", "reads still pass through");
  sandbox.deactivate();
  assert.equal(guarded.peekGame({ dayNumber: 5, mode: "daily", level: "easy" }).difficulty, "easy", "the real game is back");
  assert.equal(guarded.getDaySummary({ dayNumber: 5, mode: "daily" }).playing, "easy");
});

test("Practice: a level game in archive mode is never leaderboard-eligible nor counted", () => {
  const spec = specOf(3);
  const day = createDayPuzzles({ spec, category: categories.get(spec.categoryId) });
  const state = perfect(day.puzzleFor("hard"), "archive");
  assert.equal(state.isLeaderboardEligible, false);
  assert.equal(state.result.finalScore, applyMultiplier(1000, state.puzzle.multiplier), "base 1000: the full maximum");
  const store = createLocalStore(createMemoryStorage(), { now: () => T0 });
  store.saveGame({ dayNumber: 3, mode: "archive", state });
  assert.equal(store.getHistory().length, 0);
  assert.equal(computeStats([{ dayNumber: 3, mode: "archive", status: "finished", score: 1000, shieldIntact: true,
                               difficulty: "hard", multiplier: state.puzzle.multiplier }], 5).empty, true);
});

// ---------------------------------------------------------------------------- UI texts, logger, Sandbox preview
test("UI texts: stars, level badge, equation, archive badge, share text and card", () => {
  assert.equal(starsText(3), "★★★☆☆");
  assert.equal(starsText(0), "");
  assert.equal(difficultyBadgeText({ difficulty: "hard", multiplier: 1.35 }), "HARD · ×1.35");
  assert.equal(difficultyBadgeText({ difficulty: null, multiplier: 1 }), null);
  assert.equal(archiveBadge({ status: "finished", score: 880, finalScore: 1188, multiplier: 1.35, difficulty: "hard",
                              shieldIntact: true }).text, "1188 pts · ×1.35");
  assert.equal(archiveBadge({ status: "finished", score: 880, shieldIntact: true }).text, "880 / 1000");
  assert.equal(archiveBadge({ status: "finished", score: 1000, finalScore: 2500, multiplier: 2.5, difficulty: "hard",
                              shieldIntact: true }).text, "2500 pts · ×2.50");
  assert.equal(difficultyBadgeText({ difficulty: "hard", multiplier: 2.5 }), "HARD · ×2.50");

  const spec = specOf(5);
  const category = categories.get(spec.categoryId);
  // 4B-5: the v1 (accuracy brake) lines of a game saved before scoring v2; v2 lines: tests-js/phase-4b5.test.mjs
  const day = createDayPuzzles({ spec, category });
  const today = day.puzzleFor("hard");
  const puzzle = day.puzzleFor("hard", { multiplier: today.multiplier, difficultyStars: today.difficultyStars,
                                        bonusThreshold: BONUS_THRESHOLD, drawVersion: DRAW_VERSION, scoringVersion: 1 });
  const view = getPublicView(finish(puzzle));
  assert.equal(multiplierEquationText(view), `Base ${view.score.total} · Accuracy ${accuracyPercent(view.score.total)}% → `
    + `${formatMultiplier(view.effectiveMultiplier)} = ${view.finalScore}`);
  // a game from before the brake keeps its old line
  assert.equal(multiplierEquationText({ ...view, bonusThreshold: null, effectiveMultiplier: view.multiplier,
                                        finalScore: applyMultiplier(view.score.total, view.multiplier) }),
    `${view.score.total} ${formatMultiplier(view.multiplier).replace("×", "× ")} = ${applyMultiplier(view.score.total, view.multiplier)}`);
  const text = formatShareText(view);
  assert.match(text, new RegExp(`🏆 ${view.finalScore} pts · HARD ${formatMultiplier(view.effectiveMultiplier)} · ⚡`));
  const model = buildShareCardModel(view);
  assert.equal(model.levelText, `HARD · ${formatMultiplier(view.effectiveMultiplier)} · base ${view.score.total}`);
  assert.equal(model.scoreText, String(view.finalScore));
  assert.equal(model.maxText, " pts");
  assert.equal(model.challenge, `Can you beat my ${view.finalScore}?`);
  for (const card of view.actualOrder) {
    for (const secret of [card.label, card.display]) {
      assert.ok(!text.includes(secret) && !JSON.stringify(model).includes(secret), `leaks ${secret}`);
    }
  }
});

test("logger: level fields on events and snapshots, classic for games without a level", () => {
  assert.deepEqual(difficultyLogDetail({ difficulty: "medium", multiplier: 1.3 }), { difficulty: "medium", multiplier: 1.3 });
  assert.deepEqual(difficultyLogDetail({ difficulty: null, multiplier: 1 }), { difficulty: "classic", multiplier: 1 });
  assert.deepEqual(difficultyLogDetail(null), { difficulty: "classic", multiplier: 1 });
  assert.deepEqual(difficultyLogDetail({ difficulty: "hard", multiplier: 2.35, sigmaCat: 1.2, solutionIds: ["x"] }),
    { difficulty: "hard", multiplier: 2.35, sigmaCat: 1.2 }, "only the level fields, never cards");
  const snap = createDiagnosticSnapshot({ appVersion: "0.4.2", dayNumber: 5, mode: "daily", categoryId: "capitals-latitude",
                                          difficulty: { difficulty: "hard", multiplier: 2.5 } });
  assert.equal(snap.difficulty, "hard");
  assert.match(formatSnapshot(snap), /Puzzle: Day #5 · daily · capitals-latitude · HARD ×2\.50/);
  const old = createDiagnosticSnapshot({ appVersion: "0.4.2", dayNumber: 5, mode: "daily" });
  assert.equal("difficulty" in old, false);
});

test("Sandbox Tools preview lines: every level's multiplier, stars, E and pool", () => {
  const spec = specOf(5);
  const day = createDayPuzzles({ spec, category: categories.get(spec.categoryId) });
  const lines = difficultyPreviewLines({ dayNumber: 5, title: day.title, sigmaCat: day.sigmaCat, rows: day.details() });
  assert.equal(lines.heading, `Day #5 · ${day.title} · σ_cat 1.00`);
  assert.deepEqual(lines.rows.map((r) => r.level), DIFFICULTY_LEVELS);
  for (const [i, row] of day.details().entries()) {
    assert.ok(lines.rows[i].text.startsWith(`${difficultyLabel(row.level)} ${formatMultiplier(row.multiplier)} · `));
    assert.match(lines.rows[i].text, /· E \d+\.\d\d · (top \d+%|full pool) \(\d+\)$/);
  }
});

// ---------------------------------------------------------------------------- data pool & docs
test("data pool: famePercentile is on every item or on none (never a half-enriched pool)", () => {
  assert.equal(categories.size, 31);
  const flags = new Set([...categories.values()].flatMap((c) => c.items.map((item) => "famePercentile" in item)));
  assert.equal(flags.size, 1);
});

test("data pool: every item carries famePercentile; country categories neutral or ranked", NEEDS_FAME, () => {
  for (const [id, category] of categories) {
    const fames = category.items.map((item) => item.famePercentile);
    assert.ok(fames.every((f) => typeof f === "number" && f >= 0 && f <= 1), id);
    if (!hasRealFame(category)) {
      assert.ok(TITLE_CATEGORIES.has(id), `${id}: only the country categories may be all 0.5`);
      continue;
    }
    // Ranked by sitelinks (4B-3c: percentile ranks, 0 … 1 up to ties) or by the 4B-3d score
    // min(100, pageviews percentile + Vital Articles bonus) / 100 — the least known item may then carry a
    // bonus of up to 0.20 (every country is a vital article) and several items may share 1.0.
    const [low, high] = [Math.min(...fames), Math.max(...fames)];
    assert.ok(low <= 0.25, `${id}: lowest ${low}`);
    assert.ok(high >= 0.9, `${id}: highest ${high}`);
    assert.ok(new Set(fames).size > Math.floor(fames.length / 5), `${id}: ${new Set(fames).size} distinct values`);
  }
});

test("rules spec documents the levels, the multiplier and finalScore", () => {
  const rules = readFileSync(join(ROOT, "docs", "game-rules.md"), "utf8");
  for (const phrase of ["Difficulty Levels & Score Multiplier", "finalScore", "×1.00", "×2.50", "2500", "1.25–1.50", "σ_cat",
                        "famePercentile", "Φ", "sites=enwiki"]) {
    assert.ok(rules.includes(phrase), phrase);
  }
  assert.deepEqual(DIFFICULTY_LEVELS, ["easy", "medium", "hard"]);
});
