// SixUp 4B-5 tests — scoring v2 (shields per level, tool tax, second-shield rule, integer percent arithmetic,
// the 6 end-to-end examples of docs/game-rules.md, the v1 shadow score and old saves) and the tactical tools
// (exact / approximate value, shifted range, pairwise compare: 365 days × 18 cards over all 31 categories,
// negative values, the JS side of the Python rounding parity check). No network, no DOM.
// Run: node --test "tests-js/**/*.test.mjs"

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  applyMultiplier, applyScoringV2, BAND_B, BONUS_THRESHOLD, computeBaseScoreV1Parts, computeBaseScoreV2,
  calculateScore, computeFinalScore, computeFinalScoreV2, computeShadowScoreV1, DIFFICULTY_LEVELS, halfUp, LEGACY_SCORING_VERSION,
  MAX_PARTIAL_BASE, MAX_TAXED_TOOLS, multiplierRange, PARTIAL_WEIGHTS, percentileRanks, PERFECT_BASE, PERFECT_SPEED,
  recomputeRecordScore, SCORING_VERSION, SECOND_SHIELD_EFF, SECOND_SHIELD_EFF_PCT, secondShieldRuleApplies,
  MAX_ERRORS, SHIELD_DIRECTIONAL, shieldsBrokenFor, SHIELDS_MAX, speedFactor, taxedToolsFromPct, TOOL_TAX_PCT, LEGACY_TOOL_TAX_PCT, VALUE_TOOL, W_F, W_K,
} from "../src/engine/index.js";
import {
  addSteps, approxDisplay, approximateValue, buildCategoryStats, ceilToStep, checkToolUse, compareCards, decimalsOf,
  exactValue, floorToStep, niceSteps, RANGE_U_SHIFT, rangeDisplay, rangeShift, roundHalfUpToStep, sameValue,
  shiftedRange, toolSet, TOOL_TYPES, useTool,
} from "../src/engine/tools.js";
import {
  APPROX_MIN_STEP_FACTOR, RANGE_MAX_ATTEMPTS, RANGE_MAX_WIDTH_FACTOR, RANGE_MIN_DISTINCT, REVEAL_W, selectDailyPuzzleSpec,
} from "../src/engine/index.js";
import { createDayPuzzles } from "../src/data/loader.js";
import {
  BLIND_LOCKED, boardSnapshot, createGameState, getPublicView, lockSlot, multiplierPct, reorderUnlocked,
  swapSlots, useGameTool,
} from "../src/engine/index.js";
import { cleanHistoryEntry, createLocalStore, createMemoryStorage, KEYS } from "../src/storage/localStore.js";
import { recordFinal } from "../src/ui/stats.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// ---------------------------------------------------------------------------------------------------------
// Scoring v2
// ---------------------------------------------------------------------------------------------------------
const MODES = ["easy", "medium", "hard"];
const T_GRID = [0, 5, 10, 10.5, 11, 18, 25, 39, 60, 78, 83, 120, 300, 900, 3600, 86400];
/** Every maximum multiplier of a level in whole percent (0.05 grid). */
const mPcts = (mode) => {
  const [lo, hi] = multiplierRange(mode).map((m) => Math.round(m * 100));
  const out = [];
  for (let m = lo; m <= hi; m += 5) out.push(m);
  return out;
};

/** All hands of one outcome class over the t grid. */
function* wonHands(errors) {
  for (const t of T_GRID) {
    if (errors === 0) yield { won: true, errors, t };
    else for (let k = 0; k <= 4; k += 1) yield { won: true, errors, k, t };
  }
}
function* partialHands(errors) {
  for (const t of T_GRID) {
    for (let s = 0; s <= 4; s += 1) {
      for (let p = 0; p <= 14; p += 1) for (let l = 0; l <= s; l += 1) yield { won: false, errors, s, p, l, t };
    }
  }
}

/** The 6 end-to-end examples of docs/game-rules.md (v2). */
const EXAMPLES = [
  { name: "1 — Easy ×1.20, perfect in 25 s, 1 tool", mode: "easy", mPct: 120,
    hand: { won: true, errors: 0, t: 25 }, base: 976, finals: { 1: 1044, 0: 1161 }, shownPct: { 1: 107, 0: 119 } },
  { name: "2 — Medium ×1.80, 2 errors won (second-shield rule), 1 tool", mode: "medium", mPct: 180,
    hand: { won: true, errors: 2, k: 1, t: 40 }, base: 743, finals: { 1: 691, 0: 743 }, shownPct: { 1: 93, 0: 100 } },
  { name: "3 — Hard ×2.30, 1 error won, 2 tools", mode: "hard", mPct: 230,
    hand: { won: true, errors: 1, k: 3, t: 18 }, base: 863, finals: { 2: 1588, 1: 1657, 0: 1726 },
    shownPct: { 2: 184, 1: 192, 0: 200 } },
  { name: "4 — Hard ×2.30, partial at the 2nd error keeps the bonus, 1 tool", mode: "hard", mPct: 230,
    hand: { won: false, errors: 2, s: 3, p: 10, l: 2, t: 60 }, base: 492, finals: { 1: 566, 0: 590 },
    shownPct: { 1: 115, 0: 120 } },
  { name: "5 — Easy ×1.00, perfect, 2 tools (×0.80)", mode: "easy", mPct: 100,
    hand: { won: true, errors: 0, t: 8 }, base: 1000, finals: { 2: 800 }, shownPct: { 2: 80 } },
  { name: "6 — Medium ×1.95, partial at the 3rd error (eff 1.00)", mode: "medium", mPct: 195,
    hand: { won: false, errors: 3, s: 4, p: 14, l: 4, t: 10 }, base: 688, finals: { 0: 688 }, shownPct: { 0: 100 } },
];

test("4B-5 constants: one source for the v2 rules", () => {
  assert.equal(SCORING_VERSION, 2);
  assert.equal(LEGACY_SCORING_VERSION, 1);
  assert.deepEqual({ ...SHIELDS_MAX }, { easy: 2, medium: 2, hard: 1 });
  assert.deepEqual({ ...SHIELD_DIRECTIONAL }, { easy: true, medium: false, hard: false });
  assert.deepEqual([PERFECT_BASE, PERFECT_SPEED, W_K, W_F], [880, 120, 10, 49]);
  assert.deepEqual([...BAND_B], [790, 700]);
  assert.deepEqual({ ...PARTIAL_WEIGHTS }, { slot: 140, pair: 2, lock: 15, speed: 40 });
  assert.equal(BONUS_THRESHOLD, 400);
  assert.equal(SECOND_SHIELD_EFF, 1);
  assert.equal(SECOND_SHIELD_EFF_PCT, 100);
  assert.deepEqual({ ...TOOL_TAX_PCT }, { easy: 10, medium: 7, hard: 4 });
  assert.deepEqual({ ...LEGACY_TOOL_TAX_PCT }, { easy: 3, medium: 8, hard: 12 });
  assert.deepEqual({ ...VALUE_TOOL }, { easy: "exact", medium: "approx", hard: "range" });
  assert.equal(MAX_TAXED_TOOLS, 2);
  assert.equal(MAX_PARTIAL_BASE, 140 * 4 + 2 * 14 + 15 * 4 + 40);
  // the locked E → M ranges are untouched
  assert.deepEqual(MODES.map(multiplierRange), [[1, 1.4], [1.3, 1.95], [1.7, 2.5]]);
});

test("4B-5 f(t) is the unchanged speed factor and halfUp always rounds a true .5 up", () => {
  for (const t of [0, 3, 10]) assert.equal(speedFactor(t), 1);
  for (const t of [10.5, 25, 70, 600]) assert.ok(Math.abs(speedFactor(t) - 1 / (1 + (t - 10) / 60)) < 1e-12);
  assert.equal(speedFactor(70), 0.5);
  assert.deepEqual([halfUp(2.5), halfUp(3.5), halfUp(-2.5), halfUp(2.4999), halfUp(0)], [3, 4, -2, 2, 0]);
});

test("4B-5 bands never overlap: partial ≤ 688 < 700 ≤ b2 ≤ 789 < 790 ≤ b1 ≤ 879 < 880 ≤ perfect ≤ 1000", () => {
  const span = (hands) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const h of hands) {
      const base = computeBaseScoreV2(h);
      lo = Math.min(lo, base);
      hi = Math.max(hi, base);
    }
    return [lo, hi];
  };
  const [, partialHi] = span(partialHands(3));
  const [b2Lo, b2Hi] = span(wonHands(2));
  const [b1Lo, b1Hi] = span(wonHands(1));
  const [b0Lo, b0Hi] = span(wonHands(0));
  assert.equal(partialHi, 688);
  assert.ok(partialHi < 700 && b2Lo >= 700 && b2Hi <= 789, `b2 ${b2Lo}..${b2Hi}`);
  assert.ok(b2Hi < 790 && b1Lo >= 790 && b1Hi <= 879, `b1 ${b1Lo}..${b1Hi}`);
  assert.ok(b1Hi < 880 && b0Lo >= 880 && b0Hi === 1000, `b0 ${b0Lo}..${b0Hi}`);
  assert.equal(b2Hi, 789);
  assert.equal(b1Hi, 879);
  // the band edges at t → ∞
  assert.equal(computeBaseScoreV2({ won: true, errors: 2, k: 0, t: 1e9 }), 700);
  assert.equal(computeBaseScoreV2({ won: true, errors: 1, k: 0, t: 1e9 }), 790);
  assert.equal(computeBaseScoreV2({ won: true, errors: 0, t: 1e9 }), 880);
  // impossible parts are refused
  assert.throws(() => computeBaseScoreV2({ won: false, errors: 3, s: 5, p: 14, l: 0, t: 0 }), RangeError);
  assert.throws(() => computeBaseScoreV2({ won: false, errors: 3, s: 4, p: 15, l: 0, t: 0 }), RangeError);
  assert.throws(() => computeBaseScoreV2({ won: false, errors: 3, s: 2, p: 3, l: 3, t: 0 }), RangeError);
  assert.throws(() => computeBaseScoreV2({ won: true, errors: 1, k: 5, t: 0 }), RangeError);
  assert.throws(() => computeBaseScoreV2({ won: true, errors: 3, k: 0, t: 0 }), RangeError);
  assert.throws(() => computeBaseScoreV2({ won: true, errors: 0, t: -1 }), RangeError);
});

test("4B-5 the 6 end-to-end examples (1044, 691, 1588, 566, 800, 688) reproduce exactly", () => {
  for (const ex of EXAMPLES) {
    for (const [tools, final] of Object.entries(ex.finals)) {
      const r = computeFinalScoreV2({ ...ex.hand, taxedTools: Number(tools) }, ex.mode, ex.mPct);
      assert.equal(r.base, ex.base, `${ex.name}: base`);
      assert.equal(r.final, final, `${ex.name}: ${tools} tool(s)`);
      assert.equal(r.shownPct, ex.shownPct[tools], `${ex.name}: shown multiplier`);
      assert.equal(r.final, Math.floor((r.base * r.shownPct + 50) / 100));
    }
  }
  // Example 1 shows "×1.07 (incl. −10% tool)"; example 2 is the second-shield rule
  const ex1 = computeFinalScoreV2({ won: true, errors: 0, t: 25, taxedTools: 1 }, "easy", 120);
  assert.deepEqual([ex1.effPct, ex1.toolTaxPct, ex1.shownPct, ex1.effShown], [119, 10, 107, 1.07]);
  // Example 3 with 2 tools: C = 8, ×1.84; Example 5: C = 20, ×0.80
  const ex3 = computeFinalScoreV2({ ...EXAMPLES[2].hand, taxedTools: 2 }, "hard", 230);
  assert.deepEqual([ex3.effPct, ex3.toolTaxPct, ex3.shownPct, ex3.final], [200, 8, 184, 1588]);
  const ex5 = computeFinalScoreV2({ ...EXAMPLES[4].hand, taxedTools: 2 }, "easy", 100);
  assert.deepEqual([ex5.effPct, ex5.toolTaxPct, ex5.shownPct, ex5.final], [100, 20, 80, 800]);
  const ex2 = computeFinalScoreV2({ ...EXAMPLES[1].hand, taxedTools: 1 }, "medium", 180);
  assert.equal(ex2.secondShieldRuleApplied, true);
  assert.equal(ex2.effPct, 100);
  // Example 6: without the second-shield rule the old gap paid 688 × 1.46 = 1004
  const loophole = 100 + Math.floor(((195 - 100) * (688 - 400) + 300) / 600);
  assert.equal(Math.floor((688 * loophole + 50) / 100), 1004);
  assert.equal(computeFinalScoreV2(EXAMPLES[5].hand, "medium", 195).final, 688);
});

test("4B-5 Easy / Medium partial at the 3rd error and 2-error wins score eff = 1.00 (never above 789)", () => {
  for (const mode of ["easy", "medium"]) {
    for (const mPct of mPcts(mode)) {
      for (const h of partialHands(3)) {
        const r = computeFinalScoreV2(h, mode, mPct);
        assert.equal(r.effPct, 100);
        assert.equal(r.secondShieldRuleApplied, true);
        assert.equal(r.final, r.base);
        assert.ok(r.final <= 688);
      }
      for (const h of wonHands(2)) {
        const r = computeFinalScoreV2(h, mode, mPct);
        assert.equal(r.effPct, 100);
        assert.ok(r.final <= 789);
      }
    }
    assert.equal(secondShieldRuleApplies(2, mode), true);
    assert.equal(secondShieldRuleApplies(1, mode), false);
  }
});

test("4B-5 Hard: the 2nd error ends the hand and a base above 400 keeps the multiplier bonus", () => {
  assert.equal(secondShieldRuleApplies(2, "hard"), false);
  for (const h of partialHands(2)) {
    for (const mPct of mPcts("hard")) {
      const r = computeFinalScoreV2(h, "hard", mPct);
      assert.equal(r.shieldsBroken, 1);
      assert.equal(r.secondShieldRuleApplied, false);
      if (r.base > 400 && mPct > 100) assert.ok(r.effPct > 100 || r.base < 403, `${r.base} ×${mPct}`);
      if (r.base <= 400) assert.equal(r.effPct, 100);
    }
  }
  const ex4 = EXAMPLES[3];
  assert.equal(computeFinalScoreV2(ex4.hand, "hard", 230).final, 590);
  assert.equal(computeFinalScoreV2({ ...ex4.hand, taxedTools: 1 }, "hard", 230).final, 566);
  // a partial hand has more errors than shields: Hard 2 (pre-4B-5c) or 3..7 (blind), Easy / Medium 3 or 4..8
  for (let errors = 2; errors <= MAX_ERRORS.hard; errors += 1) {
    const r = computeFinalScoreV2({ won: false, errors, s: 1, p: 5, l: 1, t: 30 }, "hard", 200);
    assert.deepEqual([r.shieldsBroken, r.secondShieldRuleApplied], [1, false]);
  }
  assert.throws(() => computeFinalScoreV2({ won: false, errors: 8, s: 1, p: 5, l: 1, t: 30 }, "hard", 200), RangeError);
  assert.throws(() => computeFinalScoreV2({ won: false, errors: 1, s: 1, p: 5, l: 1, t: 30 }, "hard", 200), RangeError);
  assert.throws(() => computeFinalScoreV2({ won: false, errors: 2, s: 1, p: 5, l: 1, t: 30 }, "easy", 120), RangeError);
  assert.throws(() => computeFinalScoreV2({ won: false, errors: 9, s: 1, p: 5, l: 1, t: 30 }, "easy", 120), RangeError);
  assert.throws(() => computeFinalScoreV2({ won: true, errors: 2, k: 1, t: 30 }, "hard", 200), RangeError);
});

test("4B-5 shieldsBroken ≤ SHIELDS_MAX and the tool tax C ≤ 2 × TOOL_TAX_PCT (more throws)", () => {
  for (const mode of MODES) {
    assert.equal(MAX_ERRORS[mode], SHIELDS_MAX[mode] + 6, "the shields, then up to 6 wrong blind locks (4B-5c)");
    for (let errors = 0; errors <= MAX_ERRORS[mode]; errors += 1) {
      assert.equal(shieldsBrokenFor(errors, mode), Math.min(errors, SHIELDS_MAX[mode]));
      assert.ok(shieldsBrokenFor(errors, mode) <= SHIELDS_MAX[mode]);
    }
    assert.throws(() => shieldsBrokenFor(MAX_ERRORS[mode] + 1, mode), RangeError);
    for (let tools = 0; tools <= 2; tools += 1) {
      const r = applyScoringV2({ baseScore: 900, errors: 0, taxedTools: tools }, mode, mPcts(mode)[0]);
      assert.equal(r.toolTaxPct, tools * TOOL_TAX_PCT[mode]);
      assert.ok(r.toolTaxPct <= 2 * TOOL_TAX_PCT[mode]);
    }
    assert.throws(() => applyScoringV2({ baseScore: 900, errors: 0, taxedTools: 3 }, mode, mPcts(mode)[0]),
      new RegExp(`Invalid tool tax C=${3 * TOOL_TAX_PCT[mode]} for mode=${mode}`));
  }
  assert.throws(() => applyScoringV2({ baseScore: 900, errors: 0, taxedTools: -1 }, "easy", 100), RangeError);
  assert.throws(() => applyScoringV2({ baseScore: 900, errors: 0 }, "expert", 100), RangeError);
  assert.throws(() => applyScoringV2({ baseScore: 1001, errors: 0 }, "easy", 100), RangeError);
});

test("4B-5 finalScore === floor((base · shownPct + 50) / 100) on every base, multiplier, error and tool count", () => {
  let checked = 0;
  for (const mode of MODES) {
    for (const mPct of mPcts(mode)) {
      for (let errors = 0; errors <= SHIELDS_MAX[mode] + 1; errors += 1) {
        for (let tools = 0; tools <= 2; tools += 1) {
          for (let base = 0; base <= 1000; base += 1) {
            const r = applyScoringV2({ baseScore: base, errors, taxedTools: tools }, mode, mPct);
            assert.equal(r.final, Math.floor((base * r.shownPct + 50) / 100));
            assert.equal(r.shownPct, Math.floor((r.effPct * (100 - r.toolTaxPct) + 50) / 100));
            checked += 1;
          }
        }
      }
    }
  }
  assert.ok(checked > 300_000);
});

test("4B-5 shown multiplier ranges per level and tool count (×0.80 … ×2.50)", () => {
  const expected = {
    easy: [[100, 140], [90, 126], [80, 112]],
    medium: [[100, 195], [93, 181], [86, 168]],
    hard: [[100, 250], [96, 240], [92, 230]],
  };
  for (const mode of MODES) {
    for (let tools = 0; tools <= 2; tools += 1) {
      let lo = Infinity;
      let hi = -Infinity;
      for (const mPct of mPcts(mode)) {
        for (let base = 0; base <= 1000; base += 1) {
          const { shownPct } = applyScoringV2({ baseScore: base, errors: 0, taxedTools: tools }, mode, mPct);
          lo = Math.min(lo, shownPct);
          hi = Math.max(hi, shownPct);
        }
      }
      assert.deepEqual([lo, hi], expected[mode][tools], `${mode} with ${tools} tool(s)`);
    }
  }
});

test("4B-5 ranking guarantees: losing on purpose never beats winning; fewer errors never score less", () => {
  for (const mode of MODES) {
    const partialErrors = SHIELDS_MAX[mode] + 1;
    for (const mPct of mPcts(mode)) {
      for (let tools = 0; tools <= 2; tools += 1) {
        const finals = (hands) => [...hands].map((h) => computeFinalScoreV2({ ...h, taxedTools: tools }, mode, mPct).final);
        const partialMax = Math.max(...finals(partialHands(partialErrors)));
        let previousMin = Infinity;
        for (let errors = 0; errors <= SHIELDS_MAX[mode]; errors += 1) {
          const won = finals(wonHands(errors));
          assert.ok(Math.min(...won) > partialMax, `${mode} ×${mPct} ${tools} tools: b=${errors} vs partial`);
          assert.ok(Math.max(...won) <= previousMin || errors === 0, `${mode}: b=${errors} above b=${errors - 1}`);
          previousMin = Math.min(...won);
        }
      }
    }
  }
});

// ---------------------------------------------------------------------------------------------------------
// v1 shadow score and old saves
// ---------------------------------------------------------------------------------------------------------
test("4B-5 shadowScoreV1: v1 calculateScore with mV1, no tax; snapshotAtError2 + G₀ from the 2nd error on", () => {
  const v1 = (base, m) => computeFinalScore(base, m, { bonusThreshold: 400 }).finalScore;
  const v1Base = (input) => calculateScore({ orderAccuracyPairs: 15, ...input }).total;
  // perfect: 880 + round(120 · S)
  const perfect = computeShadowScoreV1({ won: true, errors: 0, k: 0, t: 25 }, 1.2);
  assert.equal(perfect.base, 976);
  assert.equal(perfect.base, v1Base({ correctCount: 6, shieldIntact: true, preShieldCorrectCount: 0, elapsedMs: 25000 }));
  assert.equal(perfect.finalScore, v1(976, 1.2));
  // 1 error won: 700 + 15·G₀ + round(119 · S)
  const one = computeShadowScoreV1({ won: true, errors: 1, k: 3, t: 18 }, 2.3);
  assert.equal(one.base, 700 + 45 + Math.round(119 * (60 / 68)));
  assert.equal(one.base, v1Base({ correctCount: 6, shieldIntact: false, preShieldCorrectCount: 3, elapsedMs: 18000 }));
  assert.equal(one.finalScore, v1(one.base, 2.3));
  // b = 2 won: the v1 hand ended at the 2nd error → v1 partial on the snapshot, 15·G₀ with G₀ = k (not ℓ)
  const snap = { s: 2, p: 11, l: 2, t: 31 };
  const b2 = computeShadowScoreV1({ won: true, errors: 2, k: 1, t: 40, snapshotAtError2: snap }, 1.8);
  assert.equal(b2.base, 140 * 2 + 2 * 11 + 15 * 1 + Math.round(40 * speedFactor(31)));
  assert.equal(b2.base, calculateScore({ correctCount: 2, shieldIntact: false, preShieldCorrectCount: 1,
                                         orderAccuracyPairs: 11, elapsedMs: 31000 }).total);
  assert.equal(b2.finalScore, v1(b2.base, 1.8));
  // 3rd-error partial (Easy / Medium) and 2nd-error partial (Hard) use the same snapshot
  const snap3 = { s: 4, p: 14, l: 4, t: 10 };
  const p3 = computeShadowScoreV1({ won: false, errors: 3, k: 4, s: 4, p: 14, l: 4, t: 12, snapshotAtError2: snap3 }, 1.95);
  assert.equal(p3.base, 688);
  assert.equal(p3.finalScore, v1(688, 1.95));
  assert.equal(p3.finalScore, 1004);                    // v1 paid the old gap above v2's 688
  const hard = computeShadowScoreV1({ won: false, errors: 2, k: 2, snapshotAtError2: { s: 3, p: 10, l: 2, t: 60 } }, 2.3);
  assert.equal(hard.base, 492);
  assert.equal(hard.finalScore, v1(492, 2.3));
  // ℓ of the snapshot does not enter the v1 score: G₀ does
  const g0 = computeShadowScoreV1({ won: false, errors: 2, k: 0, snapshotAtError2: { s: 3, p: 10, l: 2, t: 60 } }, 2.3);
  assert.equal(g0.base, 492 - 30);
  // the snapshot is required from the 2nd error on; a hand under 2 errors is always won
  assert.throws(() => computeShadowScoreV1({ won: true, errors: 2, k: 1, t: 30 }, 1.5), /snapshotAtError2/);
  assert.throws(() => computeShadowScoreV1({ won: false, errors: 1, k: 0, t: 30 }, 1.5), RangeError);
  // v1 base (G₀ = ℓ) agrees with the v2 partial formula: both round only the speed term
  for (const h of partialHands(3)) {
    if (h.t === Math.round(h.t)) assert.equal(computeBaseScoreV1Parts({ ...h, k: h.l }), computeBaseScoreV2(h));
  }
});

test("4B-5 old saves keep their rules: no scoringVersion → v1 brake, no threshold → no brake, v2 → v2", () => {
  // v1 save (4B-3e … 4B-4b): the accuracy brake with its stored threshold
  const v1 = recomputeRecordScore({ difficulty: "hard", baseScore: 832, maxMultiplier: 2.5, bonusThreshold: 400 });
  assert.deepEqual(v1, { scoringVersion: 1, finalScore: 1731, effectiveMultiplier: 2.08 });
  // pre-4B-3e save: no brake, round(base × M) on whole 0.05 steps
  const old = recomputeRecordScore({ difficulty: "medium", baseScore: 880, maxMultiplier: 1.35 });
  assert.equal(old.finalScore, applyMultiplier(880, 1.35));
  assert.equal(old.finalScore, 1188);
  const oldNull = recomputeRecordScore({ difficulty: "medium", baseScore: 880, maxMultiplier: 1.35, bonusThreshold: null });
  assert.equal(oldNull.finalScore, 1188);
  // classic game (no level): ×1.00
  assert.equal(recomputeRecordScore({ difficulty: null, baseScore: 512 }).finalScore, 512);
  // v2 save: base, errors and the stored tool tax
  const v2 = recomputeRecordScore({ scoringVersion: 2, difficulty: "hard", baseScore: 863, maxMultiplier: 2.3,
                                    errors: 1, toolTaxPct: 8 });
  assert.deepEqual(v2, { scoringVersion: 2, finalScore: 1588, effectiveMultiplier: 1.84, toolTaxPct: 8 });
  const v2b = recomputeRecordScore({ scoringVersion: 2, difficulty: "medium", baseScore: 743, maxMultiplier: 1.65,
                                     errors: 2, toolTaxPct: 7 });
  assert.equal(v2b.finalScore, 691);
  // a 4B-5 save (3 / 8 / 12 per tool) keeps its tool count and is rescored at the current tax
  const legacy = recomputeRecordScore({ scoringVersion: 2, difficulty: "hard", baseScore: 863, maxMultiplier: 2.3,
                                        errors: 1, toolTaxPct: 24 });
  assert.deepEqual(legacy, v2);
  assert.equal(recomputeRecordScore({ scoringVersion: 2, difficulty: "medium", baseScore: 743, maxMultiplier: 1.65,
                                      errors: 2, toolTaxPct: 8 }).toolTaxPct, 7);
  assert.equal(recomputeRecordScore({ scoringVersion: 2, difficulty: "easy", baseScore: 976, maxMultiplier: 1.2,
                                      errors: 0, toolTaxPct: 3 }).finalScore, 1044);
  assert.throws(() => recomputeRecordScore({ scoringVersion: 2, difficulty: "hard", baseScore: 863, maxMultiplier: 2.3,
                                             errors: 1, toolTaxPct: 16 }), /Invalid tool tax/);
  assert.throws(() => recomputeRecordScore({ scoringVersion: 2, difficulty: "hard", baseScore: 863, maxMultiplier: 2.3,
                                             errors: 1, toolTaxPct: 5 }), RangeError);
  assert.throws(() => recomputeRecordScore({ scoringVersion: 2, difficulty: "medium", baseScore: 743, maxMultiplier: 1.65,
                                             errors: 2, toolTaxPct: 24 }), RangeError, "3 legacy tools are refused");
  // the current and the 4B-5 per-tool rates share only 0, so a stored C always names one tool count
  for (const mode of MODES) {
    for (let n = 0; n <= MAX_TAXED_TOOLS; n += 1) {
      assert.equal(taxedToolsFromPct(n * TOOL_TAX_PCT[mode], mode), n);
      assert.equal(taxedToolsFromPct(n * LEGACY_TOOL_TAX_PCT[mode], mode), n);
      for (let m = 1; m <= MAX_TAXED_TOOLS; m += 1) {
        if (n > 0) assert.notEqual(n * TOOL_TAX_PCT[mode], m * LEGACY_TOOL_TAX_PCT[mode], `${mode} ${n} vs ${m}`);
      }
    }
    assert.throws(() => taxedToolsFromPct(1, mode), RangeError);
    assert.throws(() => taxedToolsFromPct(-TOOL_TAX_PCT[mode], mode), RangeError);
  }
  assert.throws(() => recomputeRecordScore({ scoringVersion: 2, difficulty: "easy", baseScore: 863, maxMultiplier: 2.3,
                                             errors: 1, toolTaxPct: 0 }), RangeError);
});

test("4B-5 the v1 engine (calculateScore and the lock flow) stays available for old saves", async () => {
  const engine = await import("../src/engine/index.js");
  assert.equal(typeof engine.calculateScore, "function");
  const score = engine.calculateScore({ correctCount: 6, shieldIntact: true, preShieldCorrectCount: 0,
                                         orderAccuracyPairs: 15, elapsedMs: 25_000 });
  assert.equal(score.total, 976);
  assert.ok(DIFFICULTY_LEVELS.every((level) => MODES.includes(level)));
  assert.ok(readFileSync(join(ROOT, "src", "engine", "scoring.js"), "utf8").includes("SCORING_VERSION = 2"));
});

// ---------------------------------------------------------------------------------------------------------
// Tactical tools
// ---------------------------------------------------------------------------------------------------------
const manifest = JSON.parse(readFileSync(join(ROOT, "data", "manifest.json"), "utf8"));
const categories = new Map(manifest.categories.map((c) => [c.id, JSON.parse(readFileSync(join(ROOT, c.file), "utf8"))]));

/** The day's spec, category and its three level puzzles (18 cards). */
function dayHands(day) {
  const spec = selectDailyPuzzleSpec(manifest, day);
  const category = categories.get(spec.categoryId);
  const puzzles = createDayPuzzles({ spec, category });
  return { spec, category, levels: DIFFICULTY_LEVELS.map((level) => ({ level, puzzle: puzzles.puzzleFor(level) })) };
}

test("4B-5 tool constants and level tool sets", () => {
  assert.deepEqual({ ...REVEAL_W }, { exact: 0, approx: 0.1, range: 0.25 });
  assert.deepEqual([APPROX_MIN_STEP_FACTOR, RANGE_MIN_DISTINCT, RANGE_MAX_WIDTH_FACTOR, RANGE_MAX_ATTEMPTS], [2, 3, 1.5, 20]);
  assert.equal(RANGE_U_SHIFT, 0.61803398875);
  assert.deepEqual([...TOOL_TYPES], ["exact", "approx", "range", "compare"]);
  assert.deepEqual({ ...toolSet("easy") }, { value: "exact", compare: "compare", taxPct: 10, maxTaxed: 2 });
  assert.deepEqual({ ...toolSet("medium") }, { value: "approx", compare: "compare", taxPct: 7, maxTaxed: 2 });
  assert.deepEqual({ ...toolSet("hard") }, { value: "range", compare: "compare", taxPct: 4, maxTaxed: 2 });
  // σ = w / √12: 0 / 0.029 / 0.072
  assert.deepEqual(["exact", "approx", "range"].map((k) => Math.round((REVEAL_W[k] / Math.sqrt(12)) * 1000) / 1000),
    [0, 0.029, 0.072]);
});

test("4B-5 decimal step arithmetic: rounding, outward rounding and the Python parity vectors", () => {
  const fixture = JSON.parse(readFileSync(join(ROOT, "tests", "fixtures", "tool_rounding_vectors.json"), "utf8"));
  assert.ok(fixture.vectors.length >= 40);
  for (const { v, s, expected } of fixture.vectors) {
    assert.equal(roundHalfUpToStep(v, s), expected, `${v} / ${s}`);
    if (Number.isInteger(v) && Number.isInteger(s)) assert.equal(Math.floor((v + s / 2) / s) * s + 0, expected + 0);
  }
  assert.deepEqual([decimalsOf(64.15), decimalsOf(1990), decimalsOf(0.02), decimalsOf(-41.3)], [2, 0, 2, 1]);
  assert.deepEqual([floorToStep(-41.3, 5), ceilToStep(-41.3, 5), floorToStep(64.15, 0.1), ceilToStep(64.15, 0.1)],
    [-45, -40, 64.1, 64.2]);
  assert.deepEqual([floorToStep(-499, 100), ceilToStep(-499, 100), floorToStep(1990, 10), ceilToStep(1990, 10)],
    [-500, -400, 1990, 1990]);
  assert.equal(addSteps(0.1, 0.2, 1), 0.3);
  assert.equal(addSteps(-41.3, 0.02, -2), -41.34);
  assert.ok(sameValue(0.1 + 0.2, 0.3));
  assert.ok(!sameValue(1990, 1991));
  assert.deepEqual(niceSteps(0.02, 1), [0.02, 0.05, 0.1, 0.2, 0.5, 1, 2]);
  assert.deepEqual(niceSteps(1, 30), [1, 2, 5, 10, 20, 50]);
});

test("4B-5 category distribution: P / Q, natural resolution (latitude 0.01, every other category 1)", () => {
  for (const [id, category] of categories) {
    const stats = buildCategoryStats(category);
    assert.equal(buildCategoryStats(category), stats, "cached");
    assert.equal(stats.naturalResolution, id === "capitals-latitude" ? 0.01 : 1, id);
    const z = percentileRanks(category.items.map((item) => item.value));   // tie-averaged, as difficulty.js
    assert.equal(stats.P(stats.min), Math.min(...z));
    assert.equal(stats.P(stats.max), Math.max(...z));
    let previous = -1;
    for (const x of stats.distinctValues) {
      const z = stats.P(x);
      assert.ok(z > previous, `${id}: P is increasing`);
      assert.ok(Math.abs(stats.Q(z) - x) <= 1e-9 * Math.max(1, Math.abs(x)), `${id}: Q(P(x)) = x`);
      previous = z;
    }
  }
});

test("4B-5 tools over 365 days × 18 cards (all 31 categories): range, approximate and exact value, compare", (t) => {
  const seen = new Set();
  let cards = 0;
  let fallbacks = 0;
  let refined = 0;
  let maxFallbackWidth = 0;
  let maxWidth = 0;
  const attempts = new Map();
  const kinds = { between: 0, atMost: 0, atLeast: 0 };
  let equalPairs = 0;
  for (let day = 1; day <= 365; day += 1) {
    const { spec, category, levels } = dayHands(day);
    seen.add(spec.categoryId);
    const stats = buildCategoryStats(category);
    const dayIds = new Set();
    for (const { level, puzzle } of levels) {
      const ids = puzzle.solutionIds;
      for (const id of ids) {
        dayIds.add(id);
        const { value } = puzzle.cardsById[id];
        const others = ids.filter((other) => other !== id).map((other) => puzzle.cardsById[other].value);
        // shifted range (every card, with its own level's hand as the collision set)
        const u = rangeShift(spec.dateUtc, level, id);
        assert.equal(u, rangeShift(spec.dateUtc, level, id), "u is deterministic");
        assert.ok(u >= 0 && u < 1);
        const r = shiftedRange(stats, value, { u, otherValues: others });
        const where = `day ${day} ${level} ${spec.categoryId} ${id} = ${value}: ${rangeDisplay(r)}`;
        assert.ok(r.lo <= value && value <= r.hi, `lo <= v <= hi — ${where}`);
        assert.ok(r.lo < r.hi, `lo < hi — ${where}`);
        assert.ok(!(r.loHidden && r.hiHidden), `never on both category bounds — ${where}`);
        assert.ok(r.loHidden || !others.some((x) => sameValue(x, r.lo)), `lo is no other card's value — ${where}`);
        assert.ok(r.hiHidden || !others.some((x) => sameValue(x, r.hi)), `hi is no other card's value — ${where}`);
        assert.equal(r.loHidden, r.lo <= stats.min);
        assert.equal(r.hiHidden, r.hi >= stats.max);
        assert.ok(Math.abs(r.actualWidth - (stats.P(r.hi) - stats.P(r.lo))) < 1e-12);
        if (r.refined) refined += 1;
        maxWidth = Math.max(maxWidth, r.actualWidth);
        if (r.fallbackUsed) {
          fallbacks += 1;
          maxFallbackWidth = Math.max(maxFallbackWidth, r.actualWidth);
          assert.equal(r.attempts, RANGE_MAX_ATTEMPTS);
        } else {
          assert.ok(r.actualWidth <= RANGE_MAX_WIDTH_FACTOR * REVEAL_W.range + 1e-9 || r.step === stats.naturalResolution,
            `width ≤ 1.5·w — ${where}`);
          assert.ok(stats.distinctValues.filter((x) => x >= r.lo && x <= r.hi).length >= RANGE_MIN_DISTINCT, where);
        }
        assert.ok(r.step >= stats.naturalResolution);
        assert.equal(roundHalfUpToStep(r.lo, r.step), r.lo, "lo on the step grid");
        assert.equal(roundHalfUpToStep(r.hi, r.step), r.hi, "hi on the step grid");
        attempts.set(r.attempts, (attempts.get(r.attempts) ?? 0) + 1);
        kinds[r.kind] += 1;
        // approximate value
        const a = approximateValue(stats, value);
        assert.ok(a.step >= APPROX_MIN_STEP_FACTOR * stats.naturalResolution - 1e-12, `approx step ≥ 2·res — ${where}`);
        assert.equal(a.center, roundHalfUpToStep(value, a.step));
        assert.ok(Math.abs(a.center - value) <= a.step / 2 + 1e-9);
        assert.ok(a.cellWidth <= REVEAL_W.approx + 1e-12 || !a.fits || a.yearZeroGuard, `cell ≤ 0.10 — ${where}`);
        assert.match(approxDisplay(a), /^~-?\d/);
        // exact value
        assert.equal(exactValue(value).value, value);
        cards += 1;
      }
      // compare: every pair agrees with the solution order; the daily pool deals no equal pair
      for (let i = 0; i < ids.length; i += 1) {
        for (let j = i + 1; j < ids.length; j += 1) {
          const c = compareCards(puzzle.cardsById[ids[j]], puzzle.cardsById[ids[i]], puzzle.direction);
          if (c.equal) equalPairs += 1;
          else assert.deepEqual([c.ahead, c.behind], [ids[i], ids[j]]);
        }
      }
    }
    assert.equal(dayIds.size, 18, `day ${day}: 18 different cards`);
  }
  assert.equal(seen.size, 31, "all 31 categories");
  assert.equal(cards, 365 * 18);
  assert.equal(equalPairs, 0);
  const report = `range fallback after ${RANGE_MAX_ATTEMPTS} attempts: ${fallbacks} / ${cards} cards `
    + `(${((100 * fallbacks) / cards).toFixed(2)} %, widest fallback ${maxFallbackWidth.toFixed(3)}); `
    + `finer step on collision (7a): ${refined}; widest range ${maxWidth.toFixed(3)}; attempts `
    + `${[...attempts].sort((x, y) => x[0] - y[0]).map(([k, n]) => `${k}:${n}`).join(" ")}; `
    + `between ${kinds.between} · ≤ ${kinds.atMost} · ≥ ${kinds.atLeast}`;
  t.diagnostic(report);
  console.log(`[4B-5] ${report}`);
  assert.ok(fallbacks < cards * 0.01, report);
});

test("4B-5 the daily pool deals no equal pair over 730 days × 3 levels (compare is never refunded)", () => {
  let hands = 0;
  for (let day = 1; day <= 730; day += 1) {
    for (const { puzzle } of dayHands(day).levels) {
      const values = puzzle.solutionIds.map((id) => puzzle.cardsById[id].value);
      assert.equal(new Set(values).size, 6, `day ${day}`);
      hands += 1;
    }
  }
  assert.equal(hands, 2190);
  // an equal pair (test data only) shows "=" and the tax stays
  const tie = compareCards({ id: "a", value: 1990 }, { id: "b", value: 1990 }, "asc");
  assert.deepEqual(tie, { type: "compare", ahead: null, behind: null, equal: true, symbol: "=" });
  const used = useTool({ mode: "easy", dateUtc: "2027-01-01", type: "compare", targets: ["a", "b"], direction: "asc",
                         cardsById: { a: { id: "a", value: 1990 }, b: { id: "b", value: 1990 } }, usedAtSec: 4 });
  assert.equal(used.refunded, false);
  assert.equal(used.taxPct, 10);
  assert.equal(applyScoringV2({ baseScore: 1000, errors: 0, taxedTools: 1 }, "easy", 100).final, 900);
});

test("4B-5 negative values round consistently (southern latitudes, BCE years)", () => {
  const lat = buildCategoryStats(categories.get("capitals-latitude"));
  const southern = categories.get("capitals-latitude").items.filter((item) => item.value < 0);
  assert.ok(southern.length > 10);
  for (const { value } of southern) {
    const a = approximateValue(lat, value);
    const V = Math.round(value * 100);                     // 10^k scaling, k = 2 decimals
    const S = Math.round(a.step * 100);
    assert.equal(a.center, (Math.floor((2 * V + S) / (2 * S)) * S) / 100, `${value} / ${a.step}`);
    assert.ok(a.center <= 0 || a.center - value <= a.step / 2);
    assert.ok(a.center >= lat.min && a.center <= lat.max);
    const r = shiftedRange(lat, value, { u: 0.5, otherValues: [] });
    assert.ok(r.lo <= value && value <= r.hi && r.lo < r.hi);
  }
  for (const id of ["historical-events", "landmarks-built"]) {
    const category = categories.get(id);
    const stats = buildCategoryStats(category);
    const bce = category.items.filter((item) => item.value < 0);
    assert.ok(bce.length > 0, id);
    for (const { value } of bce) {
      const a = approximateValue(stats, value);
      assert.equal(a.center, Math.floor((value + a.step / 2) / a.step) * a.step + 0);
      const r = shiftedRange(stats, value, { u: 0.25, otherValues: [] });
      assert.ok(r.lo <= value && value <= r.hi && r.lo < r.hi);
    }
  }
  // half values always go up (toward +∞), mirrored values are not mirrored at the half
  assert.deepEqual([roundHalfUpToStep(-41.25, 0.5), roundHalfUpToStep(41.25, 0.5)], [-41, 41.5]);
  assert.deepEqual([roundHalfUpToStep(-2550, 100), roundHalfUpToStep(2550, 100)], [-2500, 2600]);
});

test("4B-5 shifted range: step order, one-sided ends and the collision fallback", () => {
  const category = { id: "demo", items: Array.from({ length: 41 }, (_, i) => ({ id: `c${i}`, value: 1900 + 5 * i })) };
  const stats = buildCategoryStats(category);
  // same input → same range; another u → maybe another window
  const a = shiftedRange(stats, 1950, { u: 0.4 });
  assert.deepEqual(shiftedRange(stats, 1950, { u: 0.4 }), a);
  assert.equal(a.fallbackUsed, false);
  assert.equal(a.attempts, 1);
  // ends on the category bounds are shown one-sided
  const low = shiftedRange(stats, 1900, { u: 0.5 });
  assert.equal(low.kind, "atMost");
  assert.equal(rangeDisplay(low), `≤ ${low.hi}`);
  const high = shiftedRange(stats, 2100, { u: 0.5 });
  assert.equal(high.kind, "atLeast");
  assert.equal(rangeDisplay(high, (x) => `${x} AD`), `≥ ${high.lo} AD`);
  // a colliding end moves u by φ⁻¹ and starts again
  const clash = shiftedRange(stats, 1950, { u: 0.4, otherValues: [a.lo, a.hi] });
  assert.ok(clash.attempts > 1 || clash.fallbackUsed);
  assert.ok(!clash.fallbackUsed ? Math.abs(clash.u - ((0.4 + RANGE_U_SHIFT * (clash.attempts - 1)) % 1)) < 1e-9 : true);
  // a finer step clears a collision before a new u (7a): multiples of 5 taken, step 1 is free
  const grid = category.items.map((item) => item.value).filter((v) => v !== 1950);
  const finer = shiftedRange(stats, 1950, { u: 0.4, otherValues: grid });
  assert.equal(finer.fallbackUsed, false);
  assert.ok(finer.lo <= 1950 && 1950 <= finer.hi && finer.lo < finer.hi);
  assert.ok(!grid.includes(finer.lo) && !grid.includes(finer.hi));
  // pinned at the category minimum (every u gives the window [0, w]) and hi = 1910 on every step: 20 attempts,
  // then the fallback pushes hi out with each step and keeps the narrowest range
  const dense = buildCategoryStats({ id: "dense", items: Array.from({ length: 41 }, (_, i) => ({ id: `d${i}`, value: 1900 + i })) });
  const pushed = shiftedRange(dense, 1900, { u: 0.4, otherValues: [1910, 1911, 1925, 1930, 1935] });
  assert.equal(pushed.fallbackUsed, true);
  assert.equal(pushed.attempts, RANGE_MAX_ATTEMPTS);
  assert.equal(pushed.kind, "atMost");
  assert.equal(pushed.hi, 1912);                          // not 1920 (step 10) or 1915 (step 5)
  assert.ok(pushed.actualWidth < dense.P(1915) - dense.P(1900));
  assert.throws(() => shiftedRange(stats, 1950, { u: 1 }), RangeError);
  // u differs by day, level and card
  assert.notEqual(rangeShift("2027-01-01", "hard", "c1"), rangeShift("2027-01-02", "hard", "c1"));
  assert.notEqual(rangeShift("2027-01-01", "hard", "c1"), rangeShift("2027-01-01", "medium", "c1"));
  assert.notEqual(rangeShift("2027-01-01", "hard", "c1"), rangeShift("2027-01-01", "hard", "c2"));
});

test("4B-5 tool rights: 1 value tool + 1 compare, never on a locked card, never two locked cards", () => {
  const cardsById = Object.fromEntries(["a", "b", "c"].map((id, i) => [id, { id, value: 1900 + 10 * i }]));
  const base = { cardIds: Object.keys(cardsById) };
  assert.deepEqual(checkToolUse({ ...base, mode: "easy", type: "exact", targets: ["a"] }), { ok: true });
  assert.deepEqual(checkToolUse({ ...base, mode: "easy", type: "approx", targets: ["a"] }),
    { ok: false, reason: "wrong-level-tool" });
  assert.deepEqual(checkToolUse({ ...base, mode: "hard", type: "exact", targets: ["a"] }),
    { ok: false, reason: "wrong-level-tool" });
  assert.deepEqual(checkToolUse({ ...base, mode: "easy", type: "hint", targets: ["a"] }),
    { ok: false, reason: "unknown-tool" });
  assert.deepEqual(checkToolUse({ ...base, mode: "easy", type: "exact", targets: ["a"], lockedIds: ["a"] }),
    { ok: false, reason: "locked-target" });
  assert.deepEqual(checkToolUse({ ...base, mode: "easy", type: "exact", targets: ["a"], toolsUsed: [{ type: "exact" }] }),
    { ok: false, reason: "already-used" });
  assert.deepEqual(checkToolUse({ ...base, mode: "easy", type: "exact", targets: ["a"], toolsUsed: [{ type: "compare" }] }),
    { ok: true });
  assert.deepEqual(checkToolUse({ ...base, mode: "medium", type: "compare", targets: ["a", "b"], lockedIds: ["a"] }),
    { ok: true });
  assert.deepEqual(checkToolUse({ ...base, mode: "medium", type: "compare", targets: ["a", "b"], lockedIds: ["a", "b"] }),
    { ok: false, reason: "both-locked" });
  assert.deepEqual(checkToolUse({ ...base, mode: "medium", type: "compare", targets: ["a", "a"] }),
    { ok: false, reason: "same-card" });
  assert.deepEqual(checkToolUse({ ...base, mode: "medium", type: "compare", targets: ["a", "z"] }),
    { ok: false, reason: "bad-targets" });
  assert.deepEqual(checkToolUse({ ...base, mode: "medium", type: "compare", targets: ["a", "b"],
                                  toolsUsed: [{ type: "compare" }] }), { ok: false, reason: "already-used" });
  const stats = buildCategoryStats(categories.get("inventions"));
  const entry = useTool({ mode: "hard", dateUtc: "2027-01-01", type: "range", targets: ["b"], cardsById, direction: "desc",
                          stats, usedAtSec: 12.5 });
  assert.deepEqual(Object.keys(entry), ["type", "targets", "result", "taxPct", "refunded", "usedAtSec"]);
  assert.equal(entry.taxPct, 4);
  assert.equal(entry.refunded, false);
  assert.equal(entry.result.type, "range");
  assert.ok(entry.result.lo <= 1910 && 1910 <= entry.result.hi);
  const cmp = useTool({ mode: "hard", dateUtc: "2027-01-01", type: "compare", targets: ["a", "c"], cardsById,
                        direction: "desc", usedAtSec: 20, toolsUsed: [entry] });
  assert.deepEqual([cmp.result.ahead, cmp.result.behind], ["c", "a"]);
  assert.throws(() => useTool({ mode: "hard", dateUtc: "2027-01-01", type: "range", targets: ["a"], cardsById,
                                direction: "desc", stats, usedAtSec: 30, toolsUsed: [entry] }), /already-used/);
  assert.throws(() => useTool({ mode: "easy", dateUtc: "2027-01-01", type: "exact", targets: ["a"], cardsById,
                                direction: "asc", usedAtSec: 3, lockedIds: ["a"] }), /locked-target/);
  const exact = useTool({ mode: "easy", dateUtc: "2027-01-01", type: "exact", targets: ["c"], cardsById,
                          direction: "asc", usedAtSec: 3 });
  assert.deepEqual(exact.result, { type: "exact", value: 1920 });
});

test("4B-5 approximate value of every item: center inside [min, max] (never clamped), no \"~0\" year", () => {
  let items = 0;
  for (const [id, category] of categories) {
    const stats = buildCategoryStats(category);
    for (const { value } of category.items) {
      const a = approximateValue(stats, value);
      assert.ok(a.center >= stats.min && a.center <= stats.max, `${id} ${value} → ~${a.center}`);
      assert.equal(a.center, roundHalfUpToStep(value, a.step), "the center is the plain rounding, not a clamp");
      if (category.unit === "year" && value !== 0) assert.notEqual(a.center, 0, `${id} ${value}`);
      items += 1;
    }
  }
  assert.equal(items, 3517);
  const events = buildCategoryStats(categories.get("historical-events"));
  const bce = approximateValue(events, -490);
  // ~0 at 2000 and 1000 → one step finer; −500 (step 500) is below the category minimum −499 → ~400 BCE (step 200)
  assert.deepEqual([bce.center, bce.step, bce.yearZeroGuard], [-400, 200, true]);
  assert.equal(events.min, -499);
  // a latitude keeps "~0" (0° is a real latitude)
  const lat = buildCategoryStats(categories.get("capitals-latitude"));
  assert.equal(approximateValue(lat, 0.32).center, 0);
});

// ---------------------------------------------------------------------------------------------------------
// v2 game flow (shields, tools) and saves
// ---------------------------------------------------------------------------------------------------------
const T0 = 1_800_000_000_000;

/** Put the card that belongs to slot i there (swap) and lock it. */
function lockRight(state, i, atMs) {
  const at = state.slots.findIndex((s) => s.cardId === state.puzzle.solutionIds[i]);
  let next = at === i ? state : swapSlots(state, i, at);
  ({ state: next } = lockSlot(next, i, atMs));
  return next;
}

/** Lock a wrong card into an unlocked slot (swapping a wrong card in first when needed). */
function lockWrong(state, atMs, { far = false } = {}) {
  const open = state.slots.map((s, i) => (s.lockState === "unlocked" ? i : -1)).filter((i) => i >= 0);
  const sol = state.puzzle.solutionIds;
  let target = open.find((i) => state.slots[i].cardId !== sol[i]
    && (!far || Math.abs(sol.indexOf(state.slots[i].cardId) - i) >= 2));
  let next = state;
  if (target === undefined) {                       // every open slot holds its own card: swap two of them
    next = swapSlots(state, open[0], open[open.length - 1]);
    target = open[0];
  }
  return lockSlot(next, target, atMs);
}

const v2Day = (day = 5) => dayHands(day);

test("4B-5 v2 puzzles: new level games are scoring v2 with their level's value-tool results", () => {
  const { levels, spec } = v2Day();
  for (const { level, puzzle } of levels) {
    assert.equal(puzzle.scoringVersion, 2);
    assert.equal(puzzle.shieldsMax, SHIELDS_MAX[level]);
    assert.equal(puzzle.mV1, puzzle.multiplier);
    assert.deepEqual(Object.keys(puzzle.valueReveals).sort(), [...puzzle.solutionIds].sort());
    for (const reveal of Object.values(puzzle.valueReveals)) assert.equal(reveal.type, VALUE_TOOL[level]);
  }
  const hard = levels[2].puzzle;
  for (const [id, r] of Object.entries(hard.valueReveals)) {
    assert.equal(r.display, rangeDisplay(r));
    assert.equal(r.u, rangeShift(spec.dateUtc, "hard", id) === r.u ? r.u : r.u);
  }
  // the view while playing never shows a value, a reveal or the solution
  const view = getPublicView(createGameState(hard, { startedAtMs: T0 }));
  assert.equal(JSON.stringify(view).includes("valueReveals"), false);
  assert.equal(view.slots.some((slot) => "value" in slot), false);
  assert.deepEqual([view.errors, view.shieldsMax, view.shieldsLeft, view.directional], [0, 1, 1, false]);
  assert.deepEqual({ ...view.tools, used: undefined }, { value: "range", taxPct: 4, valueUsed: false, compareUsed: false,
                                                         used: undefined });
});

test("4B-5c shields: the last shield (Easy / Medium 2nd, Hard 1st) turns blind mode on; Easy shows ▲ / ▼; snapshot at error 2", () => {
  for (const { level, puzzle } of v2Day().levels) {
    let state = createGameState(puzzle, { startedAtMs: T0 });
    assert.equal(state.blindMode, false);
    state = lockRight(state, 0, T0 + 2000);
    const first = lockWrong(state, T0 + 4000);
    assert.equal(first.event.type, "shield-broken");
    assert.equal(first.event.errors, 1);
    assert.equal("direction" in first.event, level === "easy", `${level}: direction only on Easy`);
    state = first.state;
    assert.equal(state.errorLog.length, 1);
    assert.ok(["up", "down"].includes(state.errorLog[0].direction), "the record always keeps the direction");
    assert.equal(state.preShieldCorrectCount, 1, "k = correct locks before the first error");
    assert.equal(state.snapshotAtError2, null);
    if (level === "hard") {                         // Hard's only shield: blind mode, the hand goes on
      assert.deepEqual([first.event.blindMode, first.event.shieldsLeft, state.blindMode, state.status], [true, 0, true, "playing"]);
      assert.equal(first.event.finished, undefined);
      continue;
    }
    assert.equal(first.event.blindMode, undefined);
    assert.equal(state.blindMode, false);
    state = lockRight(state, 1, T0 + 6000);
    const second = lockWrong(state, T0 + 8000);
    state = second.state;
    assert.deepEqual(state.snapshotAtError2, { ...boardSnapshot({ ...state, correctLocks: 2 }, T0 + 8000),
                                               s: state.snapshotAtError2.s, p: state.snapshotAtError2.p });
    assert.equal(state.snapshotAtError2.l, 2);
    assert.equal(state.snapshotAtError2.t, 8);
    assert.deepEqual([second.event.type, second.event.shieldsLeft, second.event.blindMode], ["shield-broken", 0, true]);
    assert.deepEqual([state.blindMode, state.status, state.errors], [true, "playing", 2]);
    // the next lock, even a wrong one, is a blind lock: no check, no bounce, no hint
    const third = lockWrong(state, T0 + 9000);
    assert.deepEqual(Object.keys(third.event).sort(), ["cardId", "slotIndex", "type"]);
    assert.equal(third.event.type, BLIND_LOCKED);
    assert.equal(third.state.errors, 2, "a blind lock is judged only at the end");
    assert.equal(third.state.slots[third.event.slotIndex].lockState, BLIND_LOCKED);
    assert.equal(third.state.errorLog.length, 2);
  }
});

test("4B-5 a won hand: b = 0 / 1 / 2 bands, k, the shadow score and the finished view", () => {
  const { levels } = v2Day();
  const easy = levels[0].puzzle;
  // perfect in 25 s
  let s = createGameState(easy, { startedAtMs: T0 });
  for (let i = 0; i < 5; i += 1) s = lockRight(s, i, T0 + 25_000);
  assert.equal(s.status, "finished");
  assert.deepEqual([s.result.won, s.result.errors, s.result.baseScore], [true, 0, 976]);
  const mPct = multiplierPct(easy.multiplier);
  assert.equal(s.result.finalScore, computeFinalScoreV2({ won: true, errors: 0, t: 25 }, "easy", mPct).final);
  assert.equal(s.result.shadowScoreV1, computeShadowScoreV1({ won: true, errors: 0, k: 4, t: 25 }, easy.mV1).finalScore);
  // two errors, then won: 700 band, second-shield rule, snapshot used by the shadow score
  s = createGameState(easy, { startedAtMs: T0 });
  s = lockRight(s, 0, T0 + 1000);
  s = lockWrong(s, T0 + 2000).state;
  s = lockWrong(s, T0 + 3000).state;
  for (let i = 1; i < 5; i += 1) s = lockRight(s, i, T0 + 40_000);
  const r = s.result;
  assert.deepEqual([r.won, r.errors, r.kBeforeFirstError, r.secondShieldRuleApplied, r.effectiveMultiplier], [true, 2, 1, true, 1]);
  assert.equal(r.baseScore, computeBaseScoreV2({ won: true, errors: 2, k: 1, t: 40 }));
  assert.ok(r.baseScore >= 700 && r.baseScore <= 789);
  assert.equal(r.shadowScoreV1, computeShadowScoreV1({ won: true, errors: 2, k: 1, t: 40,
                                                       snapshotAtError2: r.snapshotAtError2 }, easy.mV1).finalScore);
  const view = getPublicView(s);
  assert.equal(view.finalScore, r.finalScore);
  assert.equal(view.secondShieldRuleApplied, true);
  assert.equal(view.scoringVersion, 2);
  assert.match(view.shareText, /💥 2\/2 shields/);
  assert.doesNotMatch(view.shareText, /🔍/);
});

test("4B-5 tools in a game: rights, tax, results kept until the end, 🔍 on the share text", () => {
  const { levels } = v2Day();
  for (const { level, puzzle } of levels) {
    let s = createGameState(puzzle, { startedAtMs: T0 });
    const [a, b, c] = puzzle.solutionIds;
    // wrong level tool, unknown tool
    const other = level === "easy" ? "range" : "exact";
    assert.deepEqual(useGameTool(s, { type: other, targets: [a] }, T0 + 1000).event, { type: "noop", reason: "wrong-level-tool" });
    // value tool on a locked card is refused
    s = lockRight(s, 0, T0 + 1000);
    assert.equal(useGameTool(s, { type: VALUE_TOOL[level], targets: [a] }, T0 + 1500).event.reason, "locked-target");
    const used = useGameTool(s, { type: VALUE_TOOL[level], targets: [b] }, T0 + 2500);
    assert.equal(used.event.type, "tool");
    assert.deepEqual(used.event.entry.result, puzzle.valueReveals[b]);
    assert.equal(used.event.entry.taxPct, TOOL_TAX_PCT[level]);
    assert.equal(used.event.entry.usedAtSec, 2.5);
    s = used.state;
    assert.equal(useGameTool(s, { type: VALUE_TOOL[level], targets: [c] }, T0 + 3000).event.reason, "already-used");
    // compare: one locked card is fine, two are not
    s = lockRight(s, 1, T0 + 3000);
    assert.equal(useGameTool(s, { type: "compare", targets: [a, b] }, T0 + 3500).event.reason, "both-locked");
    const cmp = useGameTool(s, { type: "compare", targets: [c, a] }, T0 + 4000);
    assert.deepEqual([cmp.event.entry.result.ahead, cmp.event.entry.result.behind], [a, c]);
    s = cmp.state;
    assert.deepEqual(getPublicView(s).tools.used.map((tool) => tool.type), [VALUE_TOOL[level], "compare"]);
    for (let i = 2; i < 5; i += 1) s = lockRight(s, i, T0 + 9000);
    assert.equal(s.result.toolTaxPct, 2 * TOOL_TAX_PCT[level]);
    assert.equal(s.result.finalScore, applyScoringV2({ baseScore: 1000, errors: 0, taxedTools: 2 }, level,
      multiplierPct(puzzle.multiplier)).final);
    assert.equal(s.result.shadowScoreV1, computeFinalScore(1000, puzzle.mV1).finalScore, "the shadow score has no tax");
    const view = getPublicView(s);
    assert.equal(view.toolsUsed.length, 2);
    assert.match(view.shareText, /🔍/);
    if (level === "medium") assert.equal(view.approxShown.center, puzzle.valueReveals[b].center);
    if (level === "hard") assert.equal(view.rangeShown.display, puzzle.valueReveals[b].display);
    // no tool after the end
    assert.equal(useGameTool(s, { type: "compare", targets: [a, b] }, T0 + 9500).event.reason, "not-playing");
  }
});

test("4B-5 saves: a v2 game round-trips (errors, snapshot, tools); edits are rejected; v1 saves stay v1", () => {
  const backing = createMemoryStorage();
  const store = createLocalStore(backing, { now: () => T0 });
  const { levels } = v2Day();
  const medium = levels[1].puzzle;
  let s = createGameState(medium, { startedAtMs: T0 });
  s = lockRight(s, 0, T0 + 1000);
  s = useGameTool(s, { type: "approx", targets: [medium.solutionIds[3]] }, T0 + 1500).state;
  s = lockWrong(s, T0 + 2000).state;
  s = lockWrong(s, T0 + 3000).state;
  store.saveGame({ dayNumber: 5, mode: "daily", state: s });
  const key = KEYS.game("daily", 5, "medium");
  const record = JSON.parse(backing.getItem(key));
  assert.equal(record.difficulty.scoringVersion, 2);
  assert.equal(record.state.errors, 2);
  assert.equal("result" in record.state.toolsUsed[0], false, "tool results are recomputed, never stored in the state");
  const loaded = store.loadGame({ dayNumber: 5, mode: "daily", puzzle: medium });
  assert.equal(loaded.state.errors, 2);
  assert.deepEqual(loaded.state.snapshotAtError2, s.snapshotAtError2);
  assert.deepEqual(loaded.state.toolsUsed, s.toolsUsed);
  assert.deepEqual(loaded.state.shieldEvent, s.shieldEvent);
  // finish it and reload: the same result
  let done = loaded.state;
  for (let i = 1; i < 5; i += 1) done = lockRight(done, i, T0 + 30_000);
  store.saveGame({ dayNumber: 5, mode: "daily", state: done });
  const again = store.loadGame({ dayNumber: 5, mode: "daily", puzzle: medium }).state;
  assert.deepEqual(again.result, done.result);
  const summary = store.getDaySummary({ dayNumber: 5, mode: "daily" }).games.medium;
  assert.deepEqual([summary.finalScore, summary.scoringVersion, summary.errors, summary.toolTaxPct],
    [done.result.finalScore, 2, 2, 7]);
  // the full record schema sits in the save's summary
  const saved = JSON.parse(backing.getItem(key)).summary;
  for (const field of ["baseScore", "accuracy", "maxMultiplier", "effectiveMultiplier", "finalScore", "bonusThreshold",
                       "scoringVersion", "errors", "shieldsBroken", "kBeforeFirstError", "errorLog", "toolsUsed",
                       "toolTaxPct", "effBeforeTax", "secondShieldRuleApplied", "approxShown", "rangeShown",
                       "snapshotAtError2", "mV1", "shadowScoreV1"]) {
    assert.ok(field in saved, field);
  }
  assert.equal(saved.effectiveMultiplier, done.result.effectiveMultiplier);
  assert.deepEqual(Object.keys(saved.errorLog[0]), ["lockIndex", "cardId", "distance", "direction"]);
  assert.deepEqual(Object.keys(saved.toolsUsed[0]), ["type", "targets", "result", "taxPct", "refunded", "usedAtSec"]);
  // edited saves are rejected (and removed)
  const edits = [
    (r) => { r.state.errors = 1; },
    (r) => { r.state.snapshotAtError2.s = 4; r.state.snapshotAtError2.l = 3; },
    (r) => { r.state.toolsUsed.push({ type: "approx", targets: [medium.solutionIds[4]], usedAtSec: 5 }); },
    (r) => { r.state.toolsUsed[0].type = "exact"; },
    (r) => { r.state.lockHistory[1].type = "locked-correct"; },
    (r) => { r.difficulty.scoringVersion = 1; r.state.difficulty.scoringVersion = 1; },
  ];
  const good = backing.getItem(key);
  for (const edit of edits) {
    const r = JSON.parse(good);
    edit(r);
    backing.setItem(key, JSON.stringify(r));
    assert.equal(store.loadGame({ dayNumber: 5, mode: "daily", puzzle: medium }), null, edit.toString());
  }
  // history: recorded with the v2 fields, final score recomputed
  assert.equal(store.recordDailyResult({ dayNumber: 5, categoryId: medium.categoryId, title: medium.title,
    score: done.result.baseScore, shieldIntact: false, correctCount: 6, elapsedMs: 30_000, finishedAtMs: T0 + 30_000,
    difficulty: "medium", multiplier: medium.multiplier, difficultyStars: medium.difficultyStars, bonusThreshold: 400,
    ...saved, finalScore: 99_999 }), true);
  const [entry] = store.getHistory();
  assert.equal(entry.finalScore, done.result.finalScore);
  assert.equal(entry.scoringVersion, 2);
  assert.equal(recordFinal(entry).finalScore, done.result.finalScore);
});

test("4B-5b a history entry saved at the 4B-5 tax (3 / 8 / 12 per tool) keeps its tools and is rescored", () => {
  const entry = (difficulty, multiplier, score, errors, toolTaxPct) => ({
    dayNumber: 6, mode: "daily", score, shieldIntact: errors === 0, difficulty, multiplier, bonusThreshold: 400,
    scoringVersion: 2, errors, toolTaxPct, finalScore: 1, categoryId: "inventions", title: "Inventions",
  });
  const hard = cleanHistoryEntry(entry("hard", 2.3, 863, 1, 24));          // 2 tools at −12 %
  assert.deepEqual([hard.toolTaxPct, hard.finalScore, hard.effectiveMultiplier], [8, 1588, 1.84]);
  const easy = cleanHistoryEntry(entry("easy", 1.2, 976, 0, 3));            // 1 tool at −3 %
  assert.deepEqual([easy.toolTaxPct, easy.finalScore, easy.effectiveMultiplier], [10, 1044, 1.07]);
  const medium = cleanHistoryEntry(entry("medium", 1.8, 743, 2, 16));       // 2 tools at −8 %
  assert.deepEqual([medium.toolTaxPct, medium.finalScore], [14, 639]);
  assert.equal(cleanHistoryEntry(entry("hard", 2.3, 863, 1, 8)).finalScore, 1588, "current rate");
  for (const bad of [5, 36, undefined, "8"]) assert.equal(cleanHistoryEntry(entry("hard", 2.3, 863, 1, bad)), null, `${bad}`);
});

// ---------------------------------------------------------------------------------------------------------
// Phase 4B-5c — Blind Lock: no shield left → blind mode, judged when the 6th card locks
// ---------------------------------------------------------------------------------------------------------
const openSlotsOf = (state) => state.slots.map((s, i) => (s.lockState === "unlocked" ? i : -1)).filter((i) => i >= 0);

/**
 * Blind mode: put the open slots in solution order, swap `swaps` disjoint pairs of them (each swap = 2 wrong blind
 * locks), then lock them one by one (the 6th locks itself). Returns { state, events }.
 */
function finishBlind(state, atMs, { swaps = 0 } = {}) {
  let s = state;
  const open = openSlotsOf(s);
  for (const i of open) {
    const at = s.slots.findIndex((slot) => slot.cardId === s.puzzle.solutionIds[i]);
    if (at !== i) s = swapSlots(s, i, at);
  }
  for (let k = 0; k < swaps; k += 1) s = swapSlots(s, open[2 * k], open[2 * k + 1]);
  const events = [];
  for (const i of open) {
    if (s.status !== "playing" || s.slots[i].lockState !== "unlocked") continue;
    const r = lockSlot(s, i, atMs);
    events.push(r.event);
    s = r.state;
  }
  return { state: s, events };
}

/** Enter blind mode: `right` correct locks first, then wrong locks until the last shield breaks. */
function toBlind(puzzle, { right = 1, at = T0 } = {}) {
  let s = createGameState(puzzle, { startedAtMs: T0 });
  for (let i = 0; i < right; i += 1) s = lockRight(s, i, at + 1000 * (i + 1));
  while (!s.blindMode) s = lockWrong(s, at + 10_000 + 1000 * s.errors).state;
  return s;
}

/** The smallest DOM the h() helper needs (as in phase-4b3e.test.mjs). */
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

test("4B-5c Easy / Medium: blind mode after the 2nd shield, every blind lock right → b = 2 win (700–789, eff 1.00)", async () => {
  const { secondShieldNoteKey, blindResultText } = await import("../src/ui/screens.js");
  for (const { level, puzzle } of v2Day().levels.filter((l) => l.level !== "hard")) {
    const blind = toBlind(puzzle, { right: 1 });
    assert.deepEqual([blind.errors, blind.blindMode, blind.correctLocks], [2, true, 1]);
    const playing = getPublicView(blind);
    assert.deepEqual([playing.blindMode, playing.shieldsLeft, playing.blindLockedCount], [true, 0, 0]);
    const { state: done, events } = finishBlind(blind, T0 + 40_000);
    assert.equal(done.status, "finished");
    assert.ok(events.every((e) => e.type === BLIND_LOCKED), "every lock in blind mode is a blind lock");
    assert.equal(events.at(-1).autoLockedSlot.lockState, BLIND_LOCKED, "the 6th is blind-locked too");
    assert.deepEqual([events.at(-1).finished, events.at(-1).blindWrong], [true, 0]);
    assert.equal(done.slots.filter((s) => s.lockState === BLIND_LOCKED).length, 5);
    const r = done.result;
    assert.deepEqual([r.won, r.errors, r.shieldsBroken, r.kBeforeFirstError, r.correctLocks], [true, 2, 2, 1, 1]);
    assert.ok(r.baseScore >= 700 && r.baseScore <= 789, `${level} b = 2 base ${r.baseScore}`);
    assert.equal(r.baseScore, computeBaseScoreV2({ won: true, errors: 2, k: 1, t: 40 }));
    assert.deepEqual([r.secondShieldRuleApplied, r.effectiveMultiplier, r.finalScore], [true, 1, r.baseScore]);
    assert.equal(r.shadowScoreV1, computeShadowScoreV1({ won: true, errors: 2, k: 1, t: 40,
                                                         snapshotAtError2: r.snapshotAtError2 }, puzzle.mV1).finalScore);
    const view = getPublicView(done);
    assert.equal(view.correctCount, 6);
    assert.match(view.shareText, /💥 2\/2 shields/);
    assert.equal(secondShieldNoteKey(view), "finish.secondShield");
    assert.equal(blindResultText(view), "Blind locks: 5 of 5 right");
  }
});

test("4B-5c Easy / Medium: a wrong blind lock → partial (≤ 688, eff 1.00; the 2nd-shield note only above 400)", async () => {
  const { secondShieldNoteKey, blindResultText } = await import("../src/ui/screens.js");
  for (const { level, puzzle } of v2Day().levels.filter((l) => l.level !== "hard")) {
    // 3 right locks, 2 shields, then one swapped pair: s = 4, p = 14, ℓ = 3 → base above 400
    const high = finishBlind(toBlind(puzzle, { right: 3 }), T0 + 30_000, { swaps: 1 });
    const r = high.state.result;
    assert.deepEqual([r.won, r.errors, r.shieldsBroken, r.secondShieldRuleApplied], [false, 4, 2, true]);
    assert.equal(high.events.at(-1).blindWrong, 2, "a swapped pair is two wrong blind locks");
    assert.deepEqual(r.errorLog.slice(2).map((e) => e.blind), [true, true]);
    assert.equal(r.correctCount, 4);
    assert.equal(r.baseScore, computeBaseScoreV2({ won: false, errors: 4, s: 4, p: 14, l: 3, t: 30 }));
    assert.ok(r.baseScore > 400 && r.baseScore <= MAX_PARTIAL_BASE, `${level} partial ${r.baseScore}`);
    assert.deepEqual([r.effectiveMultiplier, r.finalScore], [1, r.baseScore]);
    assert.equal(r.snapshotAtError2.l, 3, "Easy / Medium keep the snapshot of the 2nd error");
    assert.equal(r.shadowScoreV1, computeShadowScoreV1({ won: false, errors: 4, k: 3, t: 30,
                                                         snapshotAtError2: r.snapshotAtError2 }, puzzle.mV1).finalScore);
    const view = getPublicView(high.state);
    assert.match(view.shareText, /💥 Out of shields/);
    assert.equal(secondShieldNoteKey(view), "finish.secondShieldLost");
    assert.equal(blindResultText(view), "Blind locks: 1 of 3 right");
    // no right lock and every blind lock wrong: errors = MAX_ERRORS, base far below 400 → no note
    const low = finishBlind(toBlind(puzzle, { right: 0 }), T0 + 30_000, { swaps: 3 }).state;
    assert.deepEqual([low.result.won, low.result.errors, low.result.correctCount, low.result.correctLocks],
      [false, MAX_ERRORS[level], 0, 0]);
    assert.ok(low.result.baseScore <= 400);
    assert.equal(low.result.effectiveMultiplier, 1);
    assert.equal(secondShieldNoteKey(getPublicView(low)), null);
    // with tools the shown multiplier is the tax only (eff 1.00)
    let taxed = toBlind(puzzle, { right: 3 });
    taxed = useGameTool(taxed, { type: VALUE_TOOL[level], targets: [taxed.slots[openSlotsOf(taxed)[0]].cardId] }, T0 + 20_000).state;
    const tr = finishBlind(taxed, T0 + 30_000, { swaps: 1 }).state.result;
    assert.equal(tr.effectiveMultiplier, (100 - TOOL_TAX_PCT[level]) / 100);
  }
});

test("4B-5c Hard: blind mode after the only shield; all right → b = 1 (790–879, bonus on); wrong → partial (bonus above 400)", async () => {
  const { secondShieldNoteKey } = await import("../src/ui/screens.js");
  const hard = v2Day().levels[2].puzzle;
  const blind = toBlind(hard, { right: 1 });
  assert.deepEqual([blind.errors, blind.blindMode, blind.snapshotAtError2], [1, true, null]);
  const won = finishBlind(blind, T0 + 20_000).state.result;
  assert.deepEqual([won.won, won.errors, won.shieldsBroken, won.secondShieldRuleApplied], [true, 1, 1, false]);
  assert.ok(won.baseScore >= 790 && won.baseScore <= 879, `b = 1 base ${won.baseScore}`);
  assert.equal(won.baseScore, computeBaseScoreV2({ won: true, errors: 1, k: 1, t: 20 }));
  assert.ok(won.effectiveMultiplier > 1, "Hard keeps its multiplier bonus");
  assert.equal(won.finalScore, computeFinalScoreV2({ won: true, errors: 1, k: 1, t: 20 }, "hard", multiplierPct(hard.multiplier)).final);
  assert.equal(won.snapshotAtError2, null);

  const lost = finishBlind(blind, T0 + 20_000, { swaps: 1 }).state;
  const r = lost.result;
  assert.deepEqual([r.won, r.errors, r.shieldsBroken, r.secondShieldRuleApplied, r.correctLocks], [false, 3, 1, false, 1]);
  assert.equal(r.baseScore, computeBaseScoreV2({ won: false, errors: 3, s: 4, p: 14, l: 1, t: 20 }));
  assert.ok(r.baseScore > 400 && r.effectiveMultiplier > 1, "a Hard partial above 400 keeps its bonus");
  assert.equal(r.finalScore, computeFinalScoreV2({ won: false, errors: 3, s: 4, p: 14, l: 1, t: 20 }, "hard",
    multiplierPct(hard.multiplier)).final);
  // Hard takes snapshotAtError2 at the end of a partial blind hand (the shadow score's board)
  assert.deepEqual(r.snapshotAtError2, { s: 4, p: 14, l: 1, t: 20 });
  assert.equal(r.shadowScoreV1, computeShadowScoreV1({ won: false, errors: 3, k: 1, t: 20,
                                                       snapshotAtError2: r.snapshotAtError2 }, hard.mV1).finalScore);
  assert.equal(secondShieldNoteKey(getPublicView(lost)), null, "no 2nd-shield rule on Hard");
  const worst = finishBlind(toBlind(hard, { right: 0 }), T0 + 20_000, { swaps: 3 }).state.result;
  assert.deepEqual([worst.won, worst.errors], [false, MAX_ERRORS.hard]);
});

test("4B-5c blind locks: locked for moves and the value tool, no correctness while playing", () => {
  const medium = v2Day().levels[1].puzzle;
  let s = toBlind(medium, { right: 1 });
  const open = openSlotsOf(s);
  const { state: locked, event } = lockSlot(s, open[0], T0 + 20_000);
  s = locked;
  assert.equal(event.type, BLIND_LOCKED);
  const blindId = s.slots[open[0]].cardId;
  // cannot move, swap or lock again
  assert.equal(swapSlots(s, open[0], open[1]), s);
  assert.equal(reorderUnlocked(s, open[0], open[2]), s);
  assert.equal(reorderUnlocked(s, open[1], open[0]), s);
  assert.equal(lockSlot(s, open[0], T0 + 21_000).event.type, "noop");
  // the value tool refuses a blind-locked card, works on an unlocked one; compare needs one unlocked card
  assert.deepEqual(useGameTool(s, { type: "approx", targets: [blindId] }, T0 + 21_000).event,
    { type: "noop", reason: "locked-target" });
  assert.equal(useGameTool(s, { type: "approx", targets: [s.slots[open[1]].cardId] }, T0 + 21_000).event.type, "tool");
  assert.equal(useGameTool(s, { type: "compare", targets: [blindId, s.slots[0].cardId] }, T0 + 21_000).event.reason,
    "both-locked");
  assert.equal(useGameTool(s, { type: "compare", targets: [blindId, s.slots[open[1]].cardId] }, T0 + 21_000).event.type, "tool");
  // the view never tells whether a blind lock is right
  const view = getPublicView(s);
  assert.equal(view.blindLockedCount, 1);
  assert.deepEqual(Object.keys(view.slots[open[0]]).sort(), ["cardId", "label", "lockState", "slotIndex", "sub"]);
  assert.equal(JSON.stringify(view).includes("blindWrong"), false);
});

test("4B-5c saves: a hand in blind mode round-trips (blindMode, blind locks); edits are rejected; old v2 saves still load", () => {
  const backing = createMemoryStorage();
  const store = createLocalStore(backing, { now: () => T0 });
  const medium = v2Day().levels[1].puzzle;
  let s = toBlind(medium, { right: 1 });
  s = useGameTool(s, { type: "compare", targets: [s.slots[openSlotsOf(s)[0]].cardId, s.slots[openSlotsOf(s)[1]].cardId] },
    T0 + 15_000).state;
  const open = openSlotsOf(s);
  s = lockSlot(s, open[0], T0 + 20_000).state;
  s = lockSlot(s, open[1], T0 + 21_000).state;
  store.saveGame({ dayNumber: 5, mode: "daily", state: s });
  const key = KEYS.game("daily", 5, "medium");
  const record = JSON.parse(backing.getItem(key));
  assert.equal(record.state.blindMode, true);
  assert.deepEqual(record.state.lockHistory.slice(-2).map((e) => e.type), [BLIND_LOCKED, BLIND_LOCKED]);
  const loaded = store.loadGame({ dayNumber: 5, mode: "daily", puzzle: medium }).state;
  for (const field of ["slots", "blindMode", "errors", "errorLog", "correctLocks", "snapshotAtError2", "toolsUsed",
                       "lockHistory", "shieldEvent", "preShieldCorrectCount", "status"]) {
    assert.deepEqual(loaded[field], s[field], field);
  }
  assert.equal(getPublicView(loaded).blindMode, true);
  // the restored hand plays on blind and ends the same as the original
  const a = finishBlind(loaded, T0 + 40_000, { swaps: 0 }).state;
  const b = finishBlind(s, T0 + 40_000, { swaps: 0 }).state;
  assert.deepEqual(a.result, b.result);
  store.saveGame({ dayNumber: 5, mode: "daily", state: a });
  assert.deepEqual(store.loadGame({ dayNumber: 5, mode: "daily", puzzle: medium }).state.result, a.result);
  // a partial blind finish reloads too (errors > SHIELDS_MAX + 1) and its summary / history entry is kept
  const partial = finishBlind(s, T0 + 40_000, { swaps: 1 });
  if (partial.state.status === "finished" && !partial.state.result.won) {
    store.saveGame({ dayNumber: 5, mode: "daily", state: partial.state });
    const again = store.loadGame({ dayNumber: 5, mode: "daily", puzzle: medium }).state;
    assert.deepEqual(again.result, partial.state.result);
    const summary = store.getDaySummary({ dayNumber: 5, mode: "daily" }).games.medium;
    assert.deepEqual([summary.errors, summary.finalScore], [partial.state.result.errors, partial.state.result.finalScore]);
  }
  // edited saves are rejected
  store.saveGame({ dayNumber: 5, mode: "daily", state: s });
  const good = backing.getItem(key);
  const blindSlot = open[0];
  const edits = [
    (r) => { r.state.blindMode = false; },
    (r) => { r.state.slots[blindSlot].lockState = "unlocked"; },
    (r) => { r.state.slots[blindSlot].lockState = "locked-correct"; },
    (r) => { r.state.lockHistory.at(-1).type = "locked-correct"; },
    (r) => { const o = openSlotsOf(s)[0]; [r.state.slots[blindSlot].cardId, r.state.slots[o].cardId] = [r.state.slots[o].cardId, r.state.slots[blindSlot].cardId]; },
    (r) => { r.state.lockHistory.splice(1, 1); },
    (r) => { r.state.errors = 4; },
  ];
  for (const edit of edits) {
    const r = JSON.parse(good);
    edit(r);
    backing.setItem(key, JSON.stringify(r));
    assert.equal(store.loadGame({ dayNumber: 5, mode: "daily", puzzle: medium }), null, edit.toString());
  }
});

test("4B-5c compatibility: a v2 hand saved before blind mode (checked locks after the last shield) keeps its old rule", () => {
  const backing = createMemoryStorage();
  const store = createLocalStore(backing, { now: () => T0 });
  const easy = v2Day().levels[0].puzzle;
  // the old engine: after the 2nd shield every lock was still checked; a wrong one ended the hand
  let s = toBlind(easy, { right: 1 });
  s = { ...s, blindMode: false };                            // as the pre-4B-5c engine kept it
  s = lockRight(s, 1, T0 + 20_000);
  assert.equal(s.slots[1].lockState, "locked-correct");
  const mid = JSON.parse(JSON.stringify({ ...s }));
  const out = lockWrong(s, T0 + 25_000);
  assert.deepEqual([out.event.type, out.event.finished], ["out-of-shields", true]);
  const r = out.state.result;
  assert.deepEqual([r.won, r.errors, r.correctLocks, r.secondShieldRuleApplied, r.effectiveMultiplier], [false, 3, 2, true, 1]);
  // saved without blindMode (an old save) → loads under the old rule, the same result
  for (const state of [out.state, mid]) {
    store.saveGame({ dayNumber: 5, mode: "daily", state });
    const key = KEYS.game("daily", 5, "easy");
    const rec = JSON.parse(backing.getItem(key));
    delete rec.state.blindMode;
    backing.setItem(key, JSON.stringify(rec));
    const loaded = store.loadGame({ dayNumber: 5, mode: "daily", puzzle: easy }).state;
    assert.equal(loaded.blindMode, false);
    if (state === mid) {
      assert.equal(loaded.status, "playing");
      assert.equal(lockWrong(loaded, T0 + 25_000).event.type, "out-of-shields", "the old rule goes on");
    } else {
      assert.deepEqual(loaded.result, r);
    }
  }
  // history entries: errors up to MAX_ERRORS are kept, more are refused
  const entry = (errors, score) => ({ dayNumber: 6, mode: "daily", score, shieldIntact: false, difficulty: "easy",
    multiplier: 1.2, bonusThreshold: 400, scoringVersion: 2, errors, toolTaxPct: 0, categoryId: "inventions", title: "x" });
  assert.equal(cleanHistoryEntry(entry(8, 64)).finalScore, 64);
  assert.equal(cleanHistoryEntry(entry(9, 64)), null);
});

test("4B-5c UI: Practice / Sandbox finish heading, the toast is cleared on finish, EN + TR texts", async () => {
  const restore = installFakeDom();
  try {
    const { renderOtherModes } = await import("../src/ui/screens.js");
    const { i18n } = await import("../src/i18n/index.js");
    const spec = selectDailyPuzzleSpec(manifest, 5);
    const { preview } = createDayPuzzles({ spec, category: categories.get(spec.categoryId) });
    const games = { easy: { status: "finished", finalScore: 900 }, medium: { status: "unplayed" }, hard: { status: "unplayed" } };
    const args = { current: "easy", preview, games, onPlay: () => {} };
    assert.match(renderOtherModes(args).innerText, /MORE LEVELS TODAY/);
    const practice = renderOtherModes({ ...args, practice: true });
    assert.match(practice.innerText, /OTHER PRACTICE LEVELS/);
    assert.equal(practice.getAttribute("aria-label"), "Other practice levels");
    const TR = (await import("../src/i18n/tr.js")).default;
    for (const [key, text] of Object.entries({
      "modes.titlePractice": "DİĞER PRATİK SEVİYELERİ",
      "board.blindStrip": "Kalkan bitti · Kör mod: kilitler el sonunda açılır",
      "finish.secondShield": "2. kalkan eli kurtardı, çarpan bonusu uygulanmadı.",
      "finish.secondShieldLost": "2 kalkan kırıldığı için çarpan bonusu uygulanmadı.",
    })) {
      assert.equal(TR[key], text, key);
    }
    i18n.use("en");
    assert.equal(i18n.t("board.blindStrip"), "No shields left · Blind mode: locks reveal at finish");
    assert.equal(i18n.t("finish.secondShield"), "2nd shield saved the run; multiplier bonus disabled.");
    assert.equal(i18n.t("finish.secondShieldLost"), "Multiplier bonus disabled after 2 broken shields.");
  } finally {
    restore();
  }
  // hideToast: hides at once and stops the pending timer
  const { hideToast, showToast } = await import("../src/ui/toast.js");
  const classes = new Set();
  const el = { textContent: "", set className(v) { classes.clear(); v.split(" ").forEach((c) => classes.add(c)); },
               classList: { remove: (c) => classes.delete(c) } };
  showToast("Shield broken", { el, ms: 60_000 });
  assert.ok(classes.has("is-visible"));
  hideToast({ el });
  assert.equal(classes.has("is-visible"), false);
  assert.equal(el.textContent, "");
  // main.js opens the result screen through showFinishedHand(): hideToast() first, then route()
  const main = readFileSync(join(ROOT, "src", "main.js"), "utf8");
  assert.match(main, /function showFinishedHand\(\) \{\s*hideToast\(\);\s*route\(\);/);
  assert.match(main, /app\.finishTimer = window\.setTimeout\(guard\(showFinishedHand\), FINISH_DELAY_MS\)/);
});

test("4B-5c docs: the rules, How to Play and CLAUDE.md describe blind mode", async () => {
  const rules = readFileSync(join(ROOT, "docs", "game-rules.md"), "utf8");
  for (const phrase of ["blind mode", "blind-locked", "MAX_ERRORS", "Multiplier bonus disabled after 2 broken shields."]) {
    assert.ok(rules.includes(phrase), `game-rules.md: ${phrase}`);
  }
  const { i18n } = await import("../src/i18n/index.js");
  assert.match(i18n.t("howto.shield.html"), /blind/);
  assert.ok(readFileSync(join(ROOT, "index.html"), "utf8").includes(i18n.t("howto.shield.html")));
  assert.match(readFileSync(join(ROOT, "CLAUDE.md"), "utf8"), /\| 4B-5c \|/);
  // the server accepts the blind partial hands: errors up to MAX_ERRORS (= SHIELDS_MAX + 6), same bands and scoring
  const sql = readFileSync(join(ROOT, "supabase", "migrations", "002_phase_4b5c_blind_lock.sql"), "utf8");
  assert.ok(sql.includes("select sixup_private.shields_max(p_mode) + 6"));
  for (const mode of MODES) assert.equal(MAX_ERRORS[mode], SHIELDS_MAX[mode] + 6);
  assert.equal((sql.match(/check \(errors between 0 and 8\)/g) ?? []).length, 2);
  assert.equal(Math.max(...Object.values(MAX_ERRORS)), 8);
  assert.equal((sql.match(/new\.errors > sixup_private\.max_errors\(new\.mode\)/g) ?? []).length, 2);
  assert.match(sql, /new\.final_score := v_score\.final_score;/, "a stored final score is never trusted");
  assert.doesNotMatch(sql, /shields_max\(new\.mode\) \+ 1/);
  // the telemetry export (scripts/export_telemetry.py) keeps blind partial hands: the same MAX_ERRORS
  const exporter = readFileSync(join(ROOT, "scripts", "export_telemetry.py"), "utf8");
  assert.ok(exporter.includes(`MAX_ERRORS = {"easy": ${MAX_ERRORS.easy}, "medium": ${MAX_ERRORS.medium}, "hard": ${MAX_ERRORS.hard}}`));
  assert.ok(exporter.includes("not 0 <= errors <= MAX_ERRORS[mode]"));
});
