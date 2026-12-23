// SixUp engine — System 2 + 2·P scoring, duration format and spoiler-free share card.
// Pure ES2022: no DOM, no storage, no network. Spec: docs/game-rules.md §4 and §6.

import {
  BONUS_THRESHOLD, computeFinalScore, DIFFICULTY_LABELS, formatMultiplier, isValidBonusThreshold, isValidMultiplier,
} from "./difficulty.js";

export const MAX_SCORE = 1000;
export const SHARE_URL = "https://nexxus61.github.io/SixUp/";

/**
 * Order Accuracy P: of all pairs (i < j) of the final order, the number whose relative order
 * matches the solution (15 pairs for 6 cards).
 * @param {readonly string[]} finalOrderIds
 * @param {readonly string[]} solutionIds
 * @returns {{correctPairs: number, totalPairs: number}}
 */
export function computeOrderAccuracy(finalOrderIds, solutionIds) {
  if (finalOrderIds.length !== solutionIds.length) throw new RangeError("orders differ in length");
  const rank = new Map(solutionIds.map((id, i) => [id, i]));
  if (rank.size !== solutionIds.length || !finalOrderIds.every((id) => rank.has(id))
      || new Set(finalOrderIds).size !== finalOrderIds.length) {
    throw new RangeError("finalOrderIds must be a permutation of solutionIds");
  }
  const n = finalOrderIds.length;
  let correctPairs = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      if (rank.get(finalOrderIds[i]) < rank.get(finalOrderIds[j])) correctPairs += 1;
    }
  }
  return { correctPairs, totalPairs: (n * (n - 1)) / 2 };
}

/**
 * Speed factor S(t): 1 up to 10 s, then 1 / (1 + (t − 10) / 60). Negative times count as 0.
 * @param {number} elapsedMs
 */
export function computeSpeedFactor(elapsedMs) {
  const sec = Math.max(0, Number(elapsedMs) || 0) / 1000;
  return sec <= 10 ? 1 : 1 / (1 + (sec - 10) / 60);
}

function assertInt(name, value, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be an integer in ${min}..${max} (got ${value})`);
  }
}

/**
 * Score of a finished game (System 2 + 2·P).
 * @param {{correctCount: number, shieldIntact: boolean, preShieldCorrectCount: number,
 *          orderAccuracyPairs: number, elapsedMs: number}} input
 *   correctCount C = cards in their solution slot (0..4 or 6); preShieldCorrectCount G0 = correct
 *   locks before the shield broke (G0 <= C); orderAccuracyPairs P = 0..15.
 * @returns {{tier: "perfect-shield"|"perfect-warned"|"partial", basePoints: number,
 *            orderAccuracyBonus: number, preShieldBonus: number, speedBonus: number,
 *            speedFactor: number, total: number}}
 */
export function calculateScore({ correctCount, shieldIntact, preShieldCorrectCount, orderAccuracyPairs, elapsedMs }) {
  assertInt("correctCount", correctCount, 0, 6);
  if (correctCount === 5) throw new RangeError("correctCount 5 is impossible (the 6th card would be correct too)");
  const S = computeSpeedFactor(elapsedMs);
  if (correctCount === 6 && shieldIntact) {
    const speedBonus = Math.round(120 * S);
    return { tier: "perfect-shield", basePoints: 880, orderAccuracyBonus: 0, preShieldBonus: 0, speedBonus,
             speedFactor: S, total: 880 + speedBonus };
  }
  if (shieldIntact) throw new RangeError("an intact shield means every lock was correct (6/6)");
  assertInt("preShieldCorrectCount", preShieldCorrectCount, 0, Math.min(4, correctCount));
  const preShieldBonus = 15 * preShieldCorrectCount;
  if (correctCount === 6) {
    const speedBonus = Math.round(119 * S);
    return { tier: "perfect-warned", basePoints: 700, orderAccuracyBonus: 0, preShieldBonus, speedBonus,
             speedFactor: S, total: 700 + preShieldBonus + speedBonus };
  }
  assertInt("orderAccuracyPairs", orderAccuracyPairs, 0, 15);
  const basePoints = 140 * correctCount;
  const orderAccuracyBonus = 2 * orderAccuracyPairs;
  const speedBonus = Math.round(40 * S);
  return { tier: "partial", basePoints, orderAccuracyBonus, preShieldBonus, speedBonus, speedFactor: S,
           total: basePoints + orderAccuracyBonus + preShieldBonus + speedBonus };
}

/**
 * "mm:ss.t" (tenths truncated), e.g. 40200 ms -> "00:40.2". Minutes grow past 99 if needed.
 * @param {number} elapsedMs
 */
export function formatDuration(elapsedMs) {
  const tenths = Math.floor(Math.max(0, Number(elapsedMs) || 0) / 100);
  const minutes = Math.floor(tenths / 600);
  const seconds = Math.floor((tenths % 600) / 10);
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${tenths % 10}`;
}

/**
 * Spoiler-free share text of a finished game (getPublicView of a finished state):
 *   SixUp #12 — Capital Latitude              (archive: "SixUp #12 (Archive) — …")
 *   🟩🟨🟥🟩🟩🟩  💥 Shield (G₀: 1)            (or "🛡️ Perfect Shield")
 *   512 / 1000 · 00:40.2 · Order 12/15
 *   https://nexxus61.github.io/SixUp/
 * A game with a difficulty level (docs/game-rules.md §7) shows the final score and the effective
 * (accuracy-braked) multiplier it was earned with on that line instead:
 *   1731 pts · HARD ×2.08 (832 / 1000) · 00:40.2 · Order 12/15
 * No card label, value or rank is included.
 */
export function formatShareCard(finishedView, shareUrl = SHARE_URL) {
  const v = finishedView;
  if (v?.status !== "finished") throw new TypeError("formatShareCard needs a finished game view");
  const archive = v.mode === "archive" ? " (Archive)" : "";
  const squares = v.slots.map((slot) => slot.slotEmoji).join("");
  const shield = v.scoringVersion === SCORING_VERSION ? shieldTextV2(v) : v.shieldIntact ? "🛡️ Perfect Shield" : `💥 Shield (G₀: ${v.preShieldCorrectCount})`;
  return [
    `SixUp #${v.dayNumber}${archive} — ${v.title}`,
    `${squares}  ${shield}`,
    `${scoreText(v)} · ${formatDuration(v.elapsedMs)} · Order ${v.orderAccuracy.correctPairs}/${v.orderAccuracy.totalPairs}`,
    shareUrl,
  ].join("\n");
}

/** v2 shield text: 🛡️ Perfect Shield / 💥 b/max shields / 💥 Out of shields; ` 🔍` when a tool was used. */
function shieldTextV2(v) {
  const text = v.errors === 0 ? "🛡️ Perfect Shield"
    : v.won ? `💥 ${v.shieldsBroken}/${v.shieldsMax} shields` : "💥 Out of shields";
  return (Array.isArray(v.toolsUsed) && v.toolsUsed.length > 0) ? `${text} 🔍` : text;
}

function scoreText(v) {
  const level = DIFFICULTY_LABELS[v.difficulty];
  if (!level || !Number.isInteger(v.finalScore)) return `${v.score.total} / ${MAX_SCORE}`;
  const multiplier = typeof v.effectiveMultiplier === "number" ? v.effectiveMultiplier : v.multiplier;
  return `${v.finalScore} pts · ${level.toUpperCase()} ${formatMultiplier(multiplier)} (${v.score.total} / ${MAX_SCORE})`;
}

// =========================================================================================================
// Scoring v2 (Phase 4B-5): shields per level, tactical-tool tax, v1 shadow score. One multiplier rule for every
// level, won and partial hands alike (v2.9.0): only the base score decides the bonus, never the broken shields.
// Spec: docs/game-rules.md (v2). Integer percent arithmetic only, so every device (and a future server)
// computes the same numbers. The v1 functions above stay for saves without `scoringVersion`.
// =========================================================================================================

/** Scoring version written to new saves (saves without the field are v1). */
export const SCORING_VERSION = 2;
export const LEGACY_SCORING_VERSION = 1;
/** Shields per level: a hand ends (partial) once a wrong lock finds no shield left. */
export const SHIELDS_MAX = Object.freeze({ easy: 2, medium: 2, hard: 1 });
/**
 * Most errors a v2 hand can end with (Phase 4B-5c, Blind Lock): the level's shields, then up to 6 wrong blind
 * locks judged at the end (a blind-mode hand with a wrong blind lock always has at least 2: the cards swap places).
 */
export const MAX_ERRORS = Object.freeze({ easy: 8, medium: 8, hard: 7 });
/** The largest MAX_ERRORS of any level (the mode-free checks of the base score and the shadow score). */
const MAX_ERRORS_ANY = 8;
/** Easy's wrong-lock hint also shows the direction (▲ / ▼) of the true slot; Medium / Hard: distance only. */
export const SHIELD_DIRECTIONAL = Object.freeze({ easy: true, medium: false, hard: false });
export const PERFECT_BASE = 880;
export const PERFECT_SPEED = 120;
/** Band floor of a won hand with b = 1 and b = 2 errors. */
export const BAND_B = Object.freeze([790, 700]);
export const W_K = 10;
export const W_F = 49;
/** Partial finish: 140 per card in its slot, 2 per correct pair, 15 per correct lock, 40 · f(t). */
export const PARTIAL_WEIGHTS = Object.freeze({ slot: 140, pair: 2, lock: 15, speed: 40 });
/** Highest partial base score: 140·4 + 2·14 + 15·4 + 40 = 688. */
export const MAX_PARTIAL_BASE = 688;
/**
 * Tax of one tactical tool, in whole percent of the effective multiplier (Phase 4B-5b): the strongest hint pays
 * the most (Easy exact value), Hard's range stays cheap so the level keeps its appeal.
 */
export const TOOL_TAX_PCT = Object.freeze({ easy: 10, medium: 7, hard: 4 });
/**
 * The 4B-5 rates (PR #38). A v2 save whose toolTaxPct is a whole number of these (never one of TOOL_TAX_PCT: the
 * two sets share only 0) is read as that many tools and rescored at TOOL_TAX_PCT, as the game replay does.
 */
export const LEGACY_TOOL_TAX_PCT = Object.freeze({ easy: 3, medium: 8, hard: 12 });
/** Taxed tools per hand: 1 value tool + 1 pairwise compare. */
export const MAX_TAXED_TOOLS = 2;
/** The level's value tool. */
export const VALUE_TOOL = Object.freeze({ easy: "exact", medium: "approx", hard: "range" });
/** Information width w of each value tool (percentile units; σ = w / √12). */
export const REVEAL_W = Object.freeze({ exact: 0, approx: 0.1, range: 0.25 });
export const APPROX_MIN_STEP_FACTOR = 2;
export const RANGE_MIN_DISTINCT = 3;
export const RANGE_MAX_WIDTH_FACTOR = 1.5;
export const RANGE_MAX_ATTEMPTS = 20;

const LEVELS_V2 = Object.freeze(Object.keys(SHIELDS_MAX));

function assertMode(mode) {
  if (!LEVELS_V2.includes(mode)) throw new RangeError(`mode must be one of ${LEVELS_V2.join(", ")} (got ${mode})`);
}

/** Speed factor f(t) on seconds (unchanged rule): 1 up to 10 s, then 60 / (t + 50). */
export function speedFactor(tSec) {
  const t = Math.max(0, Number(tSec) || 0);
  return t <= 10 ? 1 : 60 / (t + 50);
}

/** Half-up rounding to an integer: a true .5 always rounds up (also for negatives: −2.5 → −2). */
export const halfUp = (x) => Math.floor(x + 0.5);

/** shieldsBroken = min(errors, SHIELDS_MAX[mode]); never above the level's shields (wrong blind locks included). */
export function shieldsBrokenFor(errors, mode) {
  assertMode(mode);
  assertInt("errors", errors, 0, MAX_ERRORS[mode]);
  return Math.min(errors, SHIELDS_MAX[mode]);
}

function assertTime(t) {
  if (typeof t !== "number" || !Number.isFinite(t) || t < 0) throw new RangeError(`t must be seconds >= 0 (got ${t})`);
}

/** s 0..4 (5 is impossible), p 0..14 (15 would be the sorted hand), ℓ ≤ s (a correct lock sits in its slot). */
function assertPartialParts({ s, p, l }) {
  assertInt("s", s, 0, 4);
  assertInt("p", p, 0, 14);
  assertInt("l", l, 0, s);
}

/**
 * Base score v2 (0..1000) of one hand.
 *   won, b = 0 : halfUp(880 + 120 · f(t))                         880..1000
 *   won, b = 1 : halfUp(790 + 10·k + 49 · f(t))                   790..879
 *   won, b = 2 : halfUp(700 + 10·k + 49 · f(t))                   700..789
 *   partial    : halfUp(140·s + 2·p + 15·ℓ + 40 · f(t))           0..688
 * k = correct locks before the first error (0..4, the automatic 6th lock excluded; = G₀ of v1);
 * s = cards in their solution slot (0..4), p = correctly ordered pairs (0..14), ℓ = correct locks (made with a
 * shield left; blind locks never count, 4B-5c), t = seconds. A partial hand has errors up to MAX_ERRORS.
 * @param {{won: boolean, errors: number, k?: number, s?: number, p?: number, l?: number, t: number}} h
 */
export function computeBaseScoreV2(h) {
  assertTime(h.t);
  const F = speedFactor(h.t);
  if (h.won) {
    assertInt("errors", h.errors, 0, 2);
    if (h.errors === 0) return halfUp(PERFECT_BASE + PERFECT_SPEED * F);
    assertInt("k", h.k, 0, 4);
    return halfUp(BAND_B[h.errors - 1] + W_K * h.k + W_F * F);
  }
  assertInt("errors", h.errors, 1, MAX_ERRORS_ANY);
  assertPartialParts(h);
  const w = PARTIAL_WEIGHTS;
  return halfUp(w.slot * h.s + w.pair * h.p + w.lock * h.l + w.speed * F);
}

/** The maximum multiplier in whole percent (1.95 → 195). */
export const multiplierPct = (multiplier) => Math.round(Number(multiplier) * 100);

/**
 * finalScore v2 from a base score (docs/game-rules.md v2, 4 steps, whole percent):
 *   1. effPct   = 100 when base ≤ 400,
 *                 else 100 + floor(((mPct − 100)·(base − 400) + 300) / 600)   (accuracy brake, half up)
 *   2. C        = taxedTools · TOOL_TAX_PCT[mode]   (at most 2 tools; more throws)
 *   3. shownPct = floor((effPct · (100 − C) + 50) / 100)                      (the one multiplier shown)
 *   4. final    = floor((base · shownPct + 50) / 100)
 * The same rule for every level, won or partial (v2.9.0). Broken shields cost points through the base score only
 * (the 790 / 700 bands and the partial formula); `errors` is checked and reported here, it never moves the multiplier.
 * (Until v2.8.1 a 2nd broken shield set effPct to 100. Stored results are rescored: recomputeRecordScore.)
 * @param {{baseScore: number, errors: number, taxedTools?: number}} hand
 * @param {"easy"|"medium"|"hard"} mode
 * @param {number} mPct the level's maximum multiplier of the day in whole percent (e.g. 195)
 */
export function applyScoringV2({ baseScore, errors, taxedTools = 0 }, mode, mPct) {
  assertMode(mode);
  assertInt("baseScore", baseScore, 0, MAX_SCORE);
  assertInt("mPct", mPct, 100, 250);
  const shieldsBroken = shieldsBrokenFor(errors, mode);
  if (!Number.isInteger(taxedTools) || taxedTools < 0) throw new RangeError(`taxedTools must be an integer >= 0 (got ${taxedTools})`);
  const C = taxedTools * TOOL_TAX_PCT[mode];
  if (C > MAX_TAXED_TOOLS * TOOL_TAX_PCT[mode]) throw new Error(`Invalid tool tax C=${C} for mode=${mode}`);
  const threshold = BONUS_THRESHOLD;                         // 400, unchanged
  const effPct = baseScore > threshold
    ? 100 + Math.floor(((mPct - 100) * (baseScore - threshold) + 300) / (MAX_SCORE - threshold)) : 100;
  const shownPct = Math.floor((effPct * (100 - C) + 50) / 100);
  return {
    scoringVersion: SCORING_VERSION, mode, base: baseScore, mPct, errors, shieldsBroken,
    taxedTools, toolTaxPct: C, effPct, effBeforeTax: effPct / 100, shownPct, effShown: shownPct / 100,
    final: Math.floor((baseScore * shownPct + 50) / 100),
  };
}

/**
 * The reference finalScore(h, mode, mPct) of the v2 rules: base score of the hand, then applyScoringV2.
 * @param {{won: boolean, errors: number, k?: number, s?: number, p?: number, l?: number, t: number,
 *          taxedTools?: number}} h
 */
export function computeFinalScoreV2(h, mode, mPct) {
  assertMode(mode);
  if (h.won) assertInt("errors", h.errors, 0, SHIELDS_MAX[mode]);
  else if (!Number.isInteger(h.errors) || h.errors <= SHIELDS_MAX[mode] || h.errors > MAX_ERRORS[mode]) {
    // a blind-mode partial (4B-5c) has SHIELDS_MAX + 2 … MAX_ERRORS errors; SHIELDS_MAX + 1 = a pre-4B-5c hand
    throw new RangeError(`a partial ${mode} hand has ${SHIELDS_MAX[mode] + 1}..${MAX_ERRORS[mode]} errors (got ${h.errors})`);
  }
  return applyScoringV2({ baseScore: computeBaseScoreV2(h), errors: h.errors, taxedTools: h.taxedTools ?? 0 },
    mode, mPct);
}

/**
 * v1 base score of the same hand, straight from the v1 calculateScore (System 2 + 2·P): won b = 0 → 880 +
 * round(120·S), won b = 1 → 700 + 15·G₀ + round(119·S), else the v1 partial 140·C + 2·P + 15·G₀ + round(40·S).
 * G₀ = kBeforeFirstError (the v1 shield broke at the first error); the v2 partial uses ℓ (correct locks) instead.
 * t is in seconds; the v1 engine reads milliseconds (t · 1000, rounded to the millisecond).
 */
export function computeBaseScoreV1Parts({ won, errors, k = 0, s, p, t }) {
  assertTime(t);
  const elapsedMs = Math.round(t * 1000);
  if (won && errors === 0) {
    return calculateScore({ correctCount: 6, shieldIntact: true, preShieldCorrectCount: 0, orderAccuracyPairs: 15,
                            elapsedMs }).total;
  }
  if (won && errors === 1) {
    return calculateScore({ correctCount: 6, shieldIntact: false, preShieldCorrectCount: k, orderAccuracyPairs: 15,
                            elapsedMs }).total;
  }
  assertPartialParts({ s, p, l: 0 });
  return calculateScore({ correctCount: s, shieldIntact: false, preShieldCorrectCount: k, orderAccuracyPairs: p,
                          elapsedMs }).total;
}

/**
 * shadowScoreV1: the final score the same hand would have scored under the v1 rules, with the day's v1
 * multiplier mV1 and its accuracy brake, without any tool tax (C = 0).
 *   errors 0 (won): v1 perfect; errors 1 (won): v1 shield broken (700 + 15·k + 119·f);
 *   errors ≥ 2 (won with b = 2, or a partial finish): v1 ended the hand at the 2nd error, so the v1 partial
 *   formula runs on snapshotAtError2 { s, p, t } (4B-5c: on Hard, a blind partial's board at the end) with G₀ = k
 *   (kBeforeFirstError) for its
 *   15-point term, exactly as the v1 calculateScore (the snapshot's ℓ is kept for the record only).
 * finalScore = round(base × round2(1 + (mV1 − 1) · accuracy)) on whole hundredths (computeFinalScore).
 * @param {{won: boolean, errors: number, k: number, t: number,
 *          snapshotAtError2?: {s: number, p: number, l: number, t: number}|null}} h
 * @param {number} mV1 the day's v1 multiplier of the level (today: maxMultiplier), e.g. 1.95
 * @returns {{base: number, finalScore: number}}
 */
export function computeShadowScoreV1(h, mV1) {
  assertInt("errors", h.errors, 0, MAX_ERRORS_ANY);
  let base;
  if (h.errors >= 2) {
    const snap = h.snapshotAtError2;
    if (!snap) throw new RangeError("errors >= 2 needs snapshotAtError2 { s, p, l, t }");
    base = computeBaseScoreV1Parts({ won: false, errors: 2, k: h.k, s: snap.s, p: snap.p, t: snap.t });
  } else {
    if (!h.won) throw new RangeError("a hand with fewer than 2 errors is always won");
    base = computeBaseScoreV1Parts({ won: true, errors: h.errors, k: h.k, t: h.t });
  }
  return { base, finalScore: computeFinalScore(base, mV1, { bonusThreshold: BONUS_THRESHOLD }).finalScore };
}

/**
 * The number of taxed tools behind a stored toolTaxPct C, at most MAX_TAXED_TOOLS: C / TOOL_TAX_PCT[mode], else
 * (a 4B-5 save) C / LEGACY_TOOL_TAX_PCT[mode]. Within 2 tools the two rates never give the same C (Hard's legacy
 * 12 / 24 would be 3 / 6 current tools). A whole number of current tools above the limit is returned as is
 * (applyScoringV2 refuses it); anything else throws a RangeError.
 */
export function taxedToolsFromPct(C, mode) {
  assertMode(mode);
  if (!Number.isInteger(C) || C < 0) throw new RangeError(`toolTaxPct ${C} is not a whole number of ${mode} tools`);
  const tax = TOOL_TAX_PCT[mode];
  const legacy = LEGACY_TOOL_TAX_PCT[mode];
  if (C % tax === 0 && C / tax <= MAX_TAXED_TOOLS) return C / tax;
  if (C % legacy === 0 && C / legacy <= MAX_TAXED_TOOLS) return C / legacy;
  if (C % tax === 0) return C / tax;
  throw new RangeError(`toolTaxPct ${C} is not a whole number of ${mode} tools`);
}

/**
 * The final score of a stored game, recomputed from its own fields (a stored finalScore is never trusted):
 *   scoringVersion 2 → applyScoringV2(baseScore, errors, taxedToolsFromPct(toolTaxPct)) with the stored maximum
 *                      (a 4B-5 tax is rescored at the current TOOL_TAX_PCT, a hand that lost its bonus to the 2nd
 *                      shield before v2.9.0 with the bonus of its base score);
 *   no scoringVersion (v1) → the 4B-3e accuracy brake with the stored bonusThreshold;
 *   no bonusThreshold (saved before 4B-3e) → no brake, round(base × M) on whole 0.05 steps.
 * @param {{scoringVersion?: number, difficulty?: string|null, baseScore: number, maxMultiplier?: number,
 *          bonusThreshold?: number|null, errors?: number, toolTaxPct?: number}} record
 * @returns {{scoringVersion: number, finalScore: number, effectiveMultiplier: number, toolTaxPct?: number,
 *            effBeforeTax?: number}} toolTaxPct and effBeforeTax (the multiplier before the tool tax) for v2 only
 */
export function recomputeRecordScore(record) {
  const multiplier = record.maxMultiplier ?? 1;
  if (record.scoringVersion === SCORING_VERSION) {
    const mode = record.difficulty;
    assertMode(mode);
    if (!isValidMultiplier(multiplier, mode)) throw new RangeError(`multiplier ${multiplier} is not valid for ${mode}`);
    const taxedTools = taxedToolsFromPct(record.toolTaxPct ?? 0, mode);
    const scored = applyScoringV2({ baseScore: record.baseScore, errors: record.errors, taxedTools },
      mode, multiplierPct(multiplier));
    return { scoringVersion: SCORING_VERSION, finalScore: scored.final, effectiveMultiplier: scored.effShown,
             toolTaxPct: scored.toolTaxPct, effBeforeTax: scored.effBeforeTax };
  }
  const threshold = isValidBonusThreshold(record.bonusThreshold) ? record.bonusThreshold : null;
  const final = computeFinalScore(record.baseScore, multiplier, { bonusThreshold: threshold });
  return { scoringVersion: LEGACY_SCORING_VERSION, finalScore: final.finalScore,
           effectiveMultiplier: final.effectiveMultiplier };
}
