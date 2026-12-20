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
  computeFinalScore, computeFinalScoreV2, computeShadowScoreV1, DIFFICULTY_LEVELS, halfUp, LEGACY_SCORING_VERSION,
  MAX_PARTIAL_BASE, MAX_TAXED_TOOLS, multiplierRange, PARTIAL_WEIGHTS, PERFECT_BASE, PERFECT_SPEED,
  recomputeRecordScore, SCORING_VERSION, SECOND_SHIELD_EFF, SECOND_SHIELD_EFF_PCT, secondShieldRuleApplies,
  SHIELD_DIRECTIONAL, shieldsBrokenFor, SHIELDS_MAX, speedFactor, TOOL_TAX_PCT, VALUE_TOOL, W_F, W_K,
} from "../src/engine/index.js";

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
    hand: { won: true, errors: 0, t: 25 }, base: 976, finals: { 1: 1122, 0: 1161 }, shownPct: { 1: 115, 0: 119 } },
  { name: "2 — Medium, 2 errors won (second-shield rule), 1 tool", mode: "medium", mPct: 165,
    hand: { won: true, errors: 2, k: 2, t: 78 }, base: 743, finals: { 1: 684, 0: 743 }, shownPct: { 1: 92, 0: 100 } },
  { name: "3 — Hard ×2.30, 1 error won, 2 tools", mode: "hard", mPct: 230,
    hand: { won: true, errors: 1, k: 3, t: 18 }, base: 863, finals: { 2: 1312, 1: 1519, 0: 1726 },
    shownPct: { 2: 152, 1: 176, 0: 200 } },
  { name: "4 — Hard ×2.30, partial at the 2nd error keeps the bonus, 1 tool", mode: "hard", mPct: 230,
    hand: { won: false, errors: 2, s: 3, p: 12, l: 2, t: 83 }, base: 492, finals: { 1: 522, 0: 590 },
    shownPct: { 1: 106, 0: 120 } },
  { name: "5 — Easy ×1.00, perfect, 2 tools (×0.94)", mode: "easy", mPct: 100,
    hand: { won: true, errors: 0, t: 8 }, base: 1000, finals: { 2: 940 }, shownPct: { 2: 94 } },
  { name: "6 — Medium ×1.95, partial at the 3rd error (eff 1.00)", mode: "medium", mPct: 195,
    hand: { won: false, errors: 3, s: 4, p: 14, l: 4, t: 9 }, base: 688, finals: { 0: 688 }, shownPct: { 0: 100 } },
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
  assert.deepEqual({ ...TOOL_TAX_PCT }, { easy: 3, medium: 8, hard: 12 });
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

test("4B-5 the 6 end-to-end examples (1122, 684, 1312, 522, 940, 688) reproduce exactly", () => {
  for (const ex of EXAMPLES) {
    for (const [tools, final] of Object.entries(ex.finals)) {
      const r = computeFinalScoreV2({ ...ex.hand, taxedTools: Number(tools) }, ex.mode, ex.mPct);
      assert.equal(r.base, ex.base, `${ex.name}: base`);
      assert.equal(r.final, final, `${ex.name}: ${tools} tool(s)`);
      assert.equal(r.shownPct, ex.shownPct[tools], `${ex.name}: shown multiplier`);
      assert.equal(r.final, Math.floor((r.base * r.shownPct + 50) / 100));
    }
  }
  // Example 1 shows "×1.15 (incl. −3% tool)"; example 2 is the second-shield rule
  const ex1 = computeFinalScoreV2({ won: true, errors: 0, t: 25, taxedTools: 1 }, "easy", 120);
  assert.deepEqual([ex1.effPct, ex1.toolTaxPct, ex1.shownPct, ex1.effShown], [119, 3, 115, 1.15]);
  const ex2 = computeFinalScoreV2({ won: true, errors: 2, k: 2, t: 78, taxedTools: 1 }, "medium", 165);
  assert.equal(ex2.secondShieldRuleApplied, true);
  assert.equal(ex2.effPct, 100);
  // Example 6: without the second-shield rule the old gap paid 688 × 1.46 = 1004
  const loophole = 100 + Math.floor(((195 - 100) * (688 - 400) + 300) / 600);
  assert.equal(Math.floor((688 * loophole + 50) / 100), 1004);
  assert.equal(computeFinalScoreV2({ won: false, errors: 3, s: 4, p: 14, l: 4, t: 9 }, "medium", 195).final, 688);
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
  assert.equal(computeFinalScoreV2({ ...ex4.hand, taxedTools: 1 }, "hard", 230).final, 522);
  // a Hard partial hand ends at error 2, an Easy / Medium one at error 3
  assert.throws(() => computeFinalScoreV2({ won: false, errors: 3, s: 1, p: 5, l: 1, t: 30 }, "hard", 200), RangeError);
  assert.throws(() => computeFinalScoreV2({ won: false, errors: 2, s: 1, p: 5, l: 1, t: 30 }, "easy", 120), RangeError);
  assert.throws(() => computeFinalScoreV2({ won: true, errors: 2, k: 1, t: 30 }, "hard", 200), RangeError);
});

test("4B-5 shieldsBroken ≤ SHIELDS_MAX and the tool tax C ≤ 2 × TOOL_TAX_PCT (more throws)", () => {
  for (const mode of MODES) {
    for (let errors = 0; errors <= SHIELDS_MAX[mode] + 1; errors += 1) {
      assert.equal(shieldsBrokenFor(errors, mode), Math.min(errors, SHIELDS_MAX[mode]));
      assert.ok(shieldsBrokenFor(errors, mode) <= SHIELDS_MAX[mode]);
    }
    assert.throws(() => shieldsBrokenFor(SHIELDS_MAX[mode] + 2, mode), RangeError);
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

test("4B-5 shown multiplier ranges per level and tool count (×0.94 … ×2.50)", () => {
  const expected = {
    easy: [[100, 140], [97, 136], [94, 132]],
    medium: [[100, 195], [92, 179], [84, 164]],
    hard: [[100, 250], [88, 220], [76, 190]],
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
test("4B-5 shadowScoreV1: v1 rules with mV1 and no tax; snapshotAtError2 for every hand with 2+ errors", () => {
  const v1 = (base, m) => computeFinalScore(base, m, { bonusThreshold: 400 }).finalScore;
  // perfect: 880 + round(120 · f)
  const perfect = computeShadowScoreV1({ won: true, errors: 0, t: 25 }, 1.2);
  assert.equal(perfect.base, 976);
  assert.equal(perfect.finalScore, v1(976, 1.2));
  // 1 error won: 700 + 15·k + round(119 · f)
  const one = computeShadowScoreV1({ won: true, errors: 1, k: 3, t: 18 }, 2.3);
  assert.equal(one.base, 700 + 45 + Math.round(119 * (60 / 68)));
  assert.equal(one.finalScore, v1(one.base, 2.3));
  // b = 2 won: the v1 hand ended at the 2nd error → v1 partial on the snapshot
  const snap = { s: 2, p: 11, l: 2, t: 31 };
  const b2 = computeShadowScoreV1({ won: true, errors: 2, k: 2, t: 78, snapshotAtError2: snap }, 1.65);
  assert.equal(b2.base, 140 * 2 + 2 * 11 + 15 * 2 + Math.round(40 * speedFactor(31)));
  assert.equal(b2.finalScore, v1(b2.base, 1.65));
  // 3rd-error partial (Easy / Medium) and 2nd-error partial (Hard) use the same snapshot
  const snap3 = { s: 4, p: 14, l: 4, t: 9 };
  const p3 = computeShadowScoreV1({ won: false, errors: 3, s: 4, p: 14, l: 4, t: 12, snapshotAtError2: snap3 }, 1.95);
  assert.equal(p3.base, 688);
  assert.equal(p3.finalScore, v1(688, 1.95));
  assert.equal(p3.finalScore, 1004);                    // v1 paid the 2.0 band above v2's 688
  const hard = computeShadowScoreV1({ won: false, errors: 2, snapshotAtError2: { s: 3, p: 12, l: 2, t: 83 } }, 2.3);
  assert.equal(hard.base, 492);
  assert.equal(hard.finalScore, v1(492, 2.3));
  // the snapshot is required from the 2nd error on; a hand under 2 errors is always won
  assert.throws(() => computeShadowScoreV1({ won: true, errors: 2, k: 1, t: 30 }, 1.5), /snapshotAtError2/);
  assert.throws(() => computeShadowScoreV1({ won: false, errors: 1, t: 30 }, 1.5), RangeError);
  // v1 base parts agree with the v2 partial formula (both round only the speed term)
  for (const h of partialHands(3)) {
    assert.equal(computeBaseScoreV1Parts(h), computeBaseScoreV2(h));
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
                                    errors: 1, toolTaxPct: 24 });
  assert.deepEqual(v2, { scoringVersion: 2, finalScore: 1312, effectiveMultiplier: 1.52 });
  const v2b = recomputeRecordScore({ scoringVersion: 2, difficulty: "medium", baseScore: 743, maxMultiplier: 1.65,
                                     errors: 2, toolTaxPct: 8 });
  assert.equal(v2b.finalScore, 684);
  assert.throws(() => recomputeRecordScore({ scoringVersion: 2, difficulty: "hard", baseScore: 863, maxMultiplier: 2.3,
                                             errors: 1, toolTaxPct: 36 }), /Invalid tool tax/);
  assert.throws(() => recomputeRecordScore({ scoringVersion: 2, difficulty: "hard", baseScore: 863, maxMultiplier: 2.3,
                                             errors: 1, toolTaxPct: 5 }), RangeError);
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
