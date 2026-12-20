// SixUp engine — difficulty layer (Phase 4B-3, scale 4B-3c, accuracy brake and disjoint hands 4B-3e, targets
// re-tuned 4B-3f): Easy / Medium / Hard hands, the day's maximum score multiplier and the accuracy-braked final
// score.
// Pure ES2022: no DOM, no storage, no network. Spec: docs/game-rules.md §7.
//
// Model (per card i of the hand, inside its own category):
//   z_i     percentile rank of the value in the whole category: rank / (n − 1), ties share their average
//           rank, one item → 0.5; no 10–90 % clipping.
//   u_i     unknownness = 1 − famePercentile_i (missing or invalid fame → 0.5).
//   σ_i     σ_cat · (0.04 + 0.20 · u_i); σ_cat = 1.0 unless a calibration override is passed (Phase 4C).
//   P_ij    probability that a player orders the pair (i, j) the wrong way: Φ(−|z_i − z_j| / √(σ_i² + σ_j²));
//           equal values (z_i = z_j) → 0, since both orders are correct (4B-3e).
//   E       expected wrong pairs = Σ P_ij over the 15 pairs of the 6-card hand (0 … 7.5).
//   M       base(level) + range(level) · clamp((E − lo) / (hi − lo)), clamped to [1.00, 2.50], rounded to 0.05:
//           Easy 1.00 + 0.40, Medium 1.30 + 0.65, Hard 1.70 + 0.80 (4B-3c).
//   stars   1–5 straight from the rounded M: ≤ 1.20 → 1, 1.25–1.50 → 2, 1.55–1.85 → 3, 1.90–2.20 → 4, ≥ 2.25 → 5.
//   hands   4B-3e: Easy, Medium and Hard of one day share no card (18 different cards, drawn in that order).
//   score   4B-3e accuracy brake: M is the level's *maximum*; accuracy = clamp((base − 400) / 600, 0, 1),
//           effectiveMultiplier = round2(1 + (M − 1) · accuracy), finalScore = round(base × effectiveMultiplier).
// Φ uses only + − × ÷ (Abramowitz & Stegun 26.2.19, |error| < 1.5e-7) and the pair spread uses Math.sqrt;
// both are exactly rounded IEEE-754 operations, so every device computes the same E, M and stars.

import { drawDailyHand, HAND_SIZE } from "./drawer.js";
import { hashSeed } from "./prng.js";

export const DIFFICULTY_LEVELS = Object.freeze(["easy", "medium", "hard"]);
export const DIFFICULTY_LABELS = Object.freeze({ easy: "Easy", medium: "Medium", hard: "Hard" });
/** Base (floor) multiplier of each level (4B-3c scale). */
export const MODE_BASE_MULTIPLIER = Object.freeze({ easy: 1.0, medium: 1.3, hard: 1.7 });
/** Dynamic part of each level: E at or above the level's `hi` adds this much (ceiling = base + range). */
export const MODE_DYNAMIC_RANGE = Object.freeze({ easy: 0.4, medium: 0.65, hard: 0.8 });
export const MULTIPLIER_MIN = 1.0;
export const MULTIPLIER_MAX = 2.5;
export const MULTIPLIER_STEPS_PER_UNIT = 20;                 // 0.05 steps
export const MAX_FINAL_SCORE = 2500;                         // 1000 × 2.50
/** Highest base score (System 2 + 2·P). */
export const MAX_BASE_SCORE = 1000;
/**
 * Accuracy brake (Phase 4B-3e): a base score at or below this earns no bonus (×1.00); from here to 1000 the
 * effective multiplier rises linearly to the level's maximum. Games store the threshold they were played with,
 * so changing it later never changes an old score.
 */
export const BONUS_THRESHOLD = 400;
/**
 * Draw version (Phase 4B-3e): 2 = the three levels of a day share no card (6 + 6 + 6 = 18 different cards).
 * Version 1 (4B-3 … 4B-3d) drew every level independently; saves of that time keep their hands.
 */
export const DRAW_VERSION = 2;
export const LEGACY_DRAW_VERSION = 1;
/**
 * The level ranges of the first difficulty scale (Phase 4B-3: Easy ×1.00–1.40, Medium ×1.15–1.55,
 * Hard ×1.35–1.75). New days are dealt on the 4B-3c ranges only, but a game saved under that scale keeps
 * its locked multiplier, so isValidMultiplier() still accepts these values for their level.
 */
export const LEGACY_MULTIPLIER_RANGES = Object.freeze({
  easy: Object.freeze([1.0, 1.4]),
  medium: Object.freeze([1.15, 1.55]),
  hard: Object.freeze([1.35, 1.75]),
});
export const DEFAULT_SIGMA_CAT = 1.0;
export const MAX_SIGMA_CAT = 4;
export const SIGMA_FLOOR = 0.04;
export const SIGMA_SLOPE = 0.2;
export const NEUTRAL_FAME = 0.5;
export const PAIR_COUNT = (HAND_SIZE * (HAND_SIZE - 1)) / 2;  // 15
/**
 * Expected-error range of each level that spans its dynamic part (E at or below lo → +0.00, at or above
 * hi → the level's full MODE_DYNAMIC_RANGE). Calibrated on the 31 categories over 365 days so that each
 * level sits at its ceiling on roughly 5–10 % of the days (docs/game-rules.md §7).
 * Phase 4B-3e: re-tuned for the 4B-3d fame data (Wikipedia pageviews + Vital Articles; its dry run with the
 * old draw gave mean E 0.43 / 1.35 / 2.94) and the disjoint 18-card draw (mean E ×1.00 / ×1.03 / ×1.04 on the
 * same pool). Estimated ceiling share on that data: Easy 6–8 %, Medium 6–8 %, Hard 6–9 %. Until the
 * enrichment workflow writes it, the pool still has the 4B-3c sitelinks ranks, whose E is higher: there
 * Easy and Medium sit at their ceiling on about a quarter of the days (Hard ~9 %).
 * Phase 4B-3f: the first real pageviews run (Enrich fame, dry_run false) put Easy at its ceiling on 10.1 %
 * (37/365, mean E 0.43), Medium on 11.8 % (43/365, mean E 1.40) and Hard on 8.5 % (31/365, mean E 3.07). Easy's
 * hi moved 0.68 → 0.72 and Medium's 1.68 → 1.73 (Hard unchanged): mapping the per-day E tail of the current pool
 * onto those measured shares puts both at about 7–8 % (Easy 27–28 days, Medium 27–28 days). On the sitelinks
 * ranks (transition) Easy now sits at its ceiling on 20.8 % and Medium on 19.5 % of the days.
 */
export const DIFFICULTY_TARGETS = Object.freeze({
  easy: Object.freeze([0.25, 0.72]),
  medium: Object.freeze([1.0, 1.73]),
  hard: Object.freeze([2.2, 4.05]),
});
/** Fame pools tried in order (share of the category, most famous first) until a valid hand is drawn. */
export const FAME_POOLS = Object.freeze({
  easy: Object.freeze([0.4, 0.6, 0.8, 1]),
  medium: Object.freeze([0.75, 1]),
  hard: Object.freeze([1]),
});
/** Seeded candidate hands per level; Easy keeps the lowest E, Medium the median, Hard the highest. */
export const CANDIDATE_HANDS = 12;
/**
 * Stars straight from the rounded multiplier: the highest multiplier of 1★, 2★, 3★ and 4★
 * (×1.20, ×1.50, ×1.85, ×2.20); anything above ×2.20 is 5★.
 */
export const STAR_CEILINGS = Object.freeze([1.2, 1.5, 1.85, 2.2]);

const isLevel = (level) => DIFFICULTY_LEVELS.includes(level);

function assertLevel(level) {
  if (!isLevel(level)) throw new RangeError(`difficulty must be one of ${DIFFICULTY_LEVELS.join(", ")} (got ${level})`);
}

const clamp01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x);

// ---------------------------------------------------------------------------------------------------------
// Normalisation
// ---------------------------------------------------------------------------------------------------------
/**
 * Percentile rank of every value inside its list: rank / (n − 1) with 0-based ranks of the ascending
 * order; equal values share the average of their ranks (symmetric, order-independent). One value → 0.5.
 * @param {readonly number[]} values finite numbers
 * @returns {number[]} z in [0, 1], same order as values
 */
export function percentileRanks(values) {
  if (!Array.isArray(values)) throw new TypeError("values must be an array");
  if (!values.every((v) => typeof v === "number" && Number.isFinite(v))) {
    throw new TypeError("values must be finite numbers");
  }
  const n = values.length;
  if (n === 0) return [];
  if (n === 1) return [0.5];
  const order = values.map((_, i) => i).sort((a, b) => values[a] - values[b] || a - b);
  const z = new Array(n);
  for (let start = 0; start < n;) {
    let end = start;
    while (end + 1 < n && values[order[end + 1]] === values[order[start]]) end += 1;
    const rank = (start + end) / 2;                         // average rank of the tie group
    for (let k = start; k <= end; k += 1) z[order[k]] = rank / (n - 1);
    start = end + 1;
  }
  return z;
}

/** famePercentile of an item in [0, 1]; anything missing or invalid is neutral (0.5). */
export function famePercentileOf(item) {
  const fame = item?.famePercentile;
  return typeof fame === "number" && Number.isFinite(fame) && fame >= 0 && fame <= 1 ? fame : NEUTRAL_FAME;
}

/** u = 1 − famePercentile. */
export const unknownnessOf = (item) => 1 - famePercentileOf(item);

/**
 * σ_cat of a category: the override when it is a finite number in (0, MAX_SIGMA_CAT], else 1.0.
 * @param {string} categoryId
 * @param {Map<string, number>|Record<string, number>|null|undefined} sigmaOverrides
 */
export function resolveSigmaCat(categoryId, sigmaOverrides) {
  let value;
  if (sigmaOverrides instanceof Map) value = sigmaOverrides.get(categoryId);
  else if (sigmaOverrides && typeof sigmaOverrides === "object" && Object.hasOwn(sigmaOverrides, categoryId)) {
    value = sigmaOverrides[categoryId];
  }
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= MAX_SIGMA_CAT
    ? value : DEFAULT_SIGMA_CAT;
}

/** σ_i = σ_cat · (0.04 + 0.20 · u_i). */
export function itemSigma(unknownness, sigmaCat = DEFAULT_SIGMA_CAT) {
  return sigmaCat * (SIGMA_FLOOR + SIGMA_SLOPE * unknownness);
}

// ---------------------------------------------------------------------------------------------------------
// Probabilistic error
// ---------------------------------------------------------------------------------------------------------
const PHI_D = [0.049867347, 0.0211410061, 0.0032776263, 0.0000380036, 0.0000488906, 0.000005383];

/**
 * Standard normal CDF Φ(x) — Abramowitz & Stegun 26.2.19, |error| < 1.5e-7, with + − × ÷ only
 * (no Math.exp, so every JavaScript engine returns bit-identical results).
 * @param {number} x
 */
export function normalCdf(x) {
  if (Number.isNaN(x)) return NaN;
  const a = x < 0 ? -x : x;
  const p = 1 + a * (PHI_D[0] + a * (PHI_D[1] + a * (PHI_D[2] + a * (PHI_D[3] + a * (PHI_D[4] + a * PHI_D[5])))));
  let p16 = p * p;                                          // p^2
  p16 *= p16;                                               // p^4
  p16 *= p16;                                               // p^8
  p16 *= p16;                                               // p^16
  const tail = 0.5 / p16;                                   // 1 − Φ(a)
  return x < 0 ? tail : 1 - tail;
}

/**
 * P(the pair is ordered the wrong way) = Φ(−|z_i − z_j| / √(σ_i² + σ_j²)). Equal z means equal values: both
 * orders of the pair are correct, so it can never be ordered the wrong way → 0 (Phase 4B-3e; it was 0.5).
 */
export function pairErrorProbability(zi, zj, sigmaI, sigmaJ) {
  const gap = zi > zj ? zi - zj : zj - zi;
  const spread = Math.sqrt(sigmaI * sigmaI + sigmaJ * sigmaJ);
  if (gap === 0) return 0;
  if (!(spread > 0)) return 0;
  return normalCdf(-gap / spread);
}

/**
 * E = Σ_{i<j} P_ij for a list of { z, sigma } entries (15 pairs for a 6-card hand).
 * @param {readonly {z: number, sigma: number}[]} cards
 */
export function expectedErrors(cards) {
  let sum = 0;
  for (let i = 0; i < cards.length; i += 1) {
    for (let j = i + 1; j < cards.length; j += 1) {
      sum += pairErrorProbability(cards[i].z, cards[j].z, cards[i].sigma, cards[j].sigma);
    }
  }
  return sum;
}

/**
 * Per-category model inputs: z (percentile rank of the value) and σ for every item id.
 * @param {{id?: string, items: {id: string, value: number, famePercentile?: number}[]}} categoryData
 * @param {{sigmaCat?: number}} [options]
 * @returns {Map<string, {z: number, fame: number, unknownness: number, sigma: number}>}
 */
export function categoryModel(categoryData, { sigmaCat = DEFAULT_SIGMA_CAT } = {}) {
  const items = categoryData?.items;
  if (!Array.isArray(items)) throw new TypeError("category needs an items array");
  const z = percentileRanks(items.map((item) => item.value));
  const model = new Map();
  items.forEach((item, i) => {
    const fame = famePercentileOf(item);
    const unknownness = 1 - fame;
    model.set(item.id, { z: z[i], fame, unknownness, sigma: itemSigma(unknownness, sigmaCat) });
  });
  return model;
}

/** E of one hand (card ids) under a categoryModel(). */
export function handExpectedErrors(model, cardIds) {
  return expectedErrors(cardIds.map((id) => {
    const entry = model.get(id);
    if (!entry) throw new RangeError(`card ${id} is not in the category`);
    return entry;
  }));
}

// ---------------------------------------------------------------------------------------------------------
// Multiplier, stars and final score
// ---------------------------------------------------------------------------------------------------------
/** Clamp to [1.00, 2.50] and round to 0.05 steps: Math.round(raw · 20) / 20. */
export function roundMultiplier(raw) {
  if (typeof raw !== "number" || Number.isNaN(raw)) throw new TypeError("multiplier must be a number");
  const clamped = Math.min(MULTIPLIER_MAX, Math.max(MULTIPLIER_MIN, raw));
  return Math.round(clamped * MULTIPLIER_STEPS_PER_UNIT) / MULTIPLIER_STEPS_PER_UNIT;
}

/** Whole 0.05 steps of a rounded multiplier (1.35 → 27). */
export const multiplierSteps = (multiplier) => Math.round(multiplier * MULTIPLIER_STEPS_PER_UNIT);

/**
 * Multiplier range of a level on the current scale: [base, base + range] inside [1.00, 2.50] —
 * Easy [1.00, 1.40], Medium [1.30, 1.95], Hard [1.70, 2.50].
 */
export function multiplierRange(level) {
  assertLevel(level);
  const base = MODE_BASE_MULTIPLIER[level];
  return [Math.max(MULTIPLIER_MIN, base),
          Math.min(MULTIPLIER_MAX, roundMultiplier(base + MODE_DYNAMIC_RANGE[level]))];
}

const inRange = (value, [low, high]) => value >= low - 1e-9 && value <= high + 1e-9;

/**
 * True for a multiplier a game of that level may carry: on the 0.05 grid and inside multiplierRange(level)
 * or the level's LEGACY_MULTIPLIER_RANGES entry (a game saved under the 4B-3 scale keeps its multiplier).
 * Without a level, any value of the 1.00 … 2.50 grid.
 */
export function isValidMultiplier(multiplier, level) {
  if (typeof multiplier !== "number" || !Number.isFinite(multiplier)) return false;
  const steps = multiplier * MULTIPLIER_STEPS_PER_UNIT;
  if (Math.abs(steps - Math.round(steps)) > 1e-9) return false;
  if (level === undefined) return inRange(multiplier, [MULTIPLIER_MIN, MULTIPLIER_MAX]);
  if (!isLevel(level)) return false;
  return inRange(multiplier, multiplierRange(level)) || inRange(multiplier, LEGACY_MULTIPLIER_RANGES[level]);
}

/**
 * The level's multiplier for an expected-error value E.
 * @returns {{level: string, base: number, dynamic: number, raw: number, multiplier: number}}
 */
export function computeMultiplier(level, expected) {
  assertLevel(level);
  if (typeof expected !== "number" || !Number.isFinite(expected) || expected < 0) {
    throw new RangeError("expected errors must be a finite number >= 0");
  }
  const base = MODE_BASE_MULTIPLIER[level];
  const [lo, hi] = DIFFICULTY_TARGETS[level];
  const dynamic = MODE_DYNAMIC_RANGE[level] * clamp01((expected - lo) / (hi - lo));
  const raw = base + dynamic;
  return { level, base, dynamic, raw, multiplier: roundMultiplier(raw) };
}

/**
 * 1–5 difficulty stars, straight from the multiplier (monotone; compared on whole 0.05 steps):
 * ≤ ×1.20 → 1★, ×1.25–1.50 → 2★, ×1.55–1.85 → 3★, ×1.90–2.20 → 4★, ≥ ×2.25 → 5★.
 * @param {number} multiplier 1.00 … 2.50 (clamped and rounded to the 0.05 grid first)
 */
export function computeDifficultyStars(multiplier) {
  const steps = multiplierSteps(roundMultiplier(multiplier));
  return 1 + STAR_CEILINGS.filter((ceiling) => steps > multiplierSteps(ceiling)).length;
}

/**
 * finalScore = round(baseScore × multiplier), computed on whole 0.05 steps (baseScore × steps / 20) so a
 * true .5 always rounds up — the binary value of e.g. 1.15 is a hair below 1.15 and would round it down.
 * @param {number} baseScore 0..1000 (System 2 + 2·P)
 * @param {number} [multiplier] 1.00 … 2.50 (default 1)
 */
export function applyMultiplier(baseScore, multiplier = 1) {
  if (!Number.isInteger(baseScore) || baseScore < 0) throw new RangeError("baseScore must be an integer >= 0");
  if (!isValidMultiplier(multiplier)) throw new RangeError(`multiplier must be on the 0.05 grid in 1.00 … 2.50 (got ${multiplier})`);
  return Math.round((baseScore * multiplierSteps(multiplier)) / MULTIPLIER_STEPS_PER_UNIT);
}

/**
 * "×2.35" / "×2.08" — always two decimals, built from whole hundredths (no float formatting surprises). Works
 * for the 0.05 grid of the maximum multipliers and the 0.01 grid of the effective multipliers alike.
 */
export function formatMultiplier(multiplier) {
  const hundredths = Math.round(multiplier * 100);
  return `×${Math.floor(hundredths / 100)}.${String(hundredths % 100).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------------------------------------
// Accuracy brake (Phase 4B-3e)
// ---------------------------------------------------------------------------------------------------------
/** A bonus threshold a game may carry: an integer 0 … 999. */
export const isValidBonusThreshold = (value) => Number.isInteger(value) && value >= 0 && value < MAX_BASE_SCORE;

function assertBase(baseScore) {
  if (!Number.isInteger(baseScore) || baseScore < 0 || baseScore > MAX_BASE_SCORE) {
    throw new RangeError(`baseScore must be an integer in 0..${MAX_BASE_SCORE} (got ${baseScore})`);
  }
}

function assertThreshold(threshold) {
  if (!isValidBonusThreshold(threshold)) throw new RangeError(`bonus threshold must be an integer in 0..999 (got ${threshold})`);
}

/** accuracy = clamp((base − threshold) / (1000 − threshold), 0, 1). */
export function computeAccuracy(baseScore, threshold = BONUS_THRESHOLD) {
  assertBase(baseScore);
  assertThreshold(threshold);
  return Math.min(1, Math.max(0, (baseScore - threshold) / (MAX_BASE_SCORE - threshold)));
}

/** Whole percent of the accuracy, floored (100 % only at a base score of 1000): 832 → 72. Integers only. */
export function accuracyPercent(baseScore, threshold = BONUS_THRESHOLD) {
  assertBase(baseScore);
  assertThreshold(threshold);
  if (baseScore <= threshold) return 0;
  return Math.floor((100 * (baseScore - threshold)) / (MAX_BASE_SCORE - threshold));
}

/**
 * Effective multiplier in whole hundredths: round(100 · (1 + (M − 1) · accuracy)), computed with integers
 * only, so a true …5 always rounds up and every device (and a server) gets the same value.
 */
function effectiveHundredths(baseScore, maxMultiplier, threshold) {
  const maxHundredths = multiplierSteps(maxMultiplier) * 5;                 // 2.50 → 250
  if (baseScore <= threshold) return 100;
  if (baseScore >= MAX_BASE_SCORE) return maxHundredths;
  const numerator = (maxHundredths - 100) * (baseScore - threshold);
  const denominator = MAX_BASE_SCORE - threshold;
  return 100 + Math.floor((2 * numerator + denominator) / (2 * denominator));
}

/**
 * effectiveMultiplier = round2(1 + (maxMultiplier − 1) · accuracy): ×1.00 at or below the threshold, the
 * level's maximum at 1000. maxMultiplier must be on the 0.05 grid of 1.00 … 2.50.
 */
export function computeEffectiveMultiplier(baseScore, maxMultiplier, threshold = BONUS_THRESHOLD) {
  assertBase(baseScore);
  assertThreshold(threshold);
  if (!isValidMultiplier(maxMultiplier)) throw new RangeError(`multiplier must be on the 0.05 grid in 1.00 … 2.50 (got ${maxMultiplier})`);
  return effectiveHundredths(baseScore, maxMultiplier, threshold) / 100;
}

/**
 * The whole score of a finished game with a level (Phase 4B-3e):
 *   accuracy            = clamp((base − threshold) / (1000 − threshold), 0, 1)
 *   effectiveMultiplier = round2(1 + (maxMultiplier − 1) · accuracy)
 *   finalScore          = round(base × effectiveMultiplier)
 * Both roundings run on whole hundredths with integers (a true .5 rounds up), so the shown
 * "Base 832 · Accuracy 72% → ×2.08 = 1731" always multiplies out exactly.
 * bonusThreshold null = a game saved before the brake (4B-3 … 4B-3d): no brake, finalScore =
 * round(base × maxMultiplier) and accuracy null.
 * @param {number} baseScore 0..1000
 * @param {number} [maxMultiplier] the level's day multiplier (1 for a classic game)
 * @param {{bonusThreshold?: number|null}} [options]
 * @returns {{baseScore: number, accuracy: number|null, maxMultiplier: number, effectiveMultiplier: number,
 *            finalScore: number, bonusThreshold: number|null}}
 */
export function computeFinalScore(baseScore, maxMultiplier = 1, { bonusThreshold = BONUS_THRESHOLD } = {}) {
  assertBase(baseScore);
  if (!isValidMultiplier(maxMultiplier)) throw new RangeError(`multiplier must be on the 0.05 grid in 1.00 … 2.50 (got ${maxMultiplier})`);
  if (bonusThreshold === null) {
    return { baseScore, accuracy: null, maxMultiplier, effectiveMultiplier: maxMultiplier,
             finalScore: applyMultiplier(baseScore, maxMultiplier), bonusThreshold: null };
  }
  assertThreshold(bonusThreshold);
  const hundredths = effectiveHundredths(baseScore, maxMultiplier, bonusThreshold);
  return {
    baseScore, accuracy: computeAccuracy(baseScore, bonusThreshold), maxMultiplier,
    effectiveMultiplier: hundredths / 100, finalScore: Math.round((baseScore * hundredths) / 100), bonusThreshold,
  };
}

/** "Hard", or "Classic" for games from before the difficulty layer (no level). */
export function difficultyLabel(level) {
  return isLevel(level) ? DIFFICULTY_LABELS[level] : "Classic";
}

// ---------------------------------------------------------------------------------------------------------
// Difficulty-aware deterministic draw
// ---------------------------------------------------------------------------------------------------------
/** The most famous `share` of the items (ties at the cut-off stay in); at least 6 items. */
export function famePool(items, share) {
  if (share >= 1) return items;
  const need = Math.max(HAND_SIZE, Math.ceil(share * items.length));
  if (need >= items.length) return items;
  const fames = items.map(famePercentileOf).sort((a, b) => b - a);
  const cutoff = fames[need - 1];
  return items.filter((item) => famePercentileOf(item) >= cutoff);
}

/** Seed of candidate k of a level: day, category, direction, level and k (independent of the device). */
export function difficultySeed(spec, level, k) {
  return hashSeed(`sixup:day:${spec.dateUtc}:${spec.categoryId}:${spec.direction}:${level}:${k}`);
}

function pickCandidate(level, candidates) {
  const sorted = [...candidates].sort((a, b) => a.expectedErrors - b.expectedErrors || a.k - b.k);
  if (level === "easy") return sorted[0];
  if (level === "hard") {
    const top = sorted[sorted.length - 1].expectedErrors;
    return sorted.find((c) => c.expectedErrors === top);     // lowest k among the highest E
  }
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

/**
 * Draw one level's hand: up to CANDIDATE_HANDS seeded drawDailyHand() candidates from the level's fame
 * pool (widened step by step when no valid hand exists), then Easy keeps the lowest E (well known,
 * spread-out values), Medium the median, Hard the highest (less known, closer values).
 * exclude: card ids that may not be dealt (the cards of the day's easier levels, Phase 4B-3e). The fame pools
 * are cut on the whole category first, then the excluded cards are removed from them.
 * @returns {{level: string, hand: object, expectedErrors: number, poolShare: number, poolSize: number,
 *            candidateK: number}}
 */
export function drawDifficultyHand(categoryData, spec, level, { model, exclude = null } = {}) {
  assertLevel(level);
  const items = categoryData?.items;
  if (!Array.isArray(items) || items.length < HAND_SIZE) {
    throw new RangeError(`category ${categoryData?.id}: needs at least ${HAND_SIZE} items`);
  }
  const categoryModelMap = model ?? categoryModel(categoryData);
  const excluded = exclude ? new Set(exclude) : null;
  let lastError = null;
  for (const share of FAME_POOLS[level]) {
    const fame = famePool(items, share);
    const pool = excluded ? fame.filter((item) => !excluded.has(item.id)) : fame;
    if (pool.length < HAND_SIZE) continue;
    const subset = { ...categoryData, items: pool };
    const candidates = [];
    for (let k = 0; k < CANDIDATE_HANDS; k += 1) {
      try {
        const hand = drawDailyHand(subset, spec.direction, difficultySeed(spec, level, k));
        candidates.push({ k, hand, expectedErrors: handExpectedErrors(categoryModelMap, hand.solutionIds) });
      } catch (error) {
        lastError = error;
      }
    }
    if (candidates.length) {
      const chosen = pickCandidate(level, candidates);
      return { level, hand: chosen.hand, expectedErrors: chosen.expectedErrors, poolShare: share,
               poolSize: pool.length, candidateK: chosen.k };
    }
  }
  throw lastError ?? new Error(`category ${categoryData.id}: no ${level} hand`);
}

/**
 * All three levels of one day, with their multipliers and stars. Levels are strictly ordered on the same
 * day: Medium is at least Easy + 0.05 and Hard at least Medium + 0.05, which always stays inside each
 * level's own range (Easy ≤ 1.40 → Medium ≤ 1.45 < 1.95; Medium ≤ 1.95 → Hard ≤ 2.00 < 2.50). Stars come
 * from the final multiplier, so they never decrease from Easy to Hard either.
 * Draw version 2 (default, Phase 4B-3e): the levels are drawn Easy → Medium → Hard and each one excludes the
 * cards already dealt, so the day has 18 different cards (the smallest category has 31 items). Version 1
 * rebuilds the independent 4B-3 … 4B-3d hands of a save from that time (their multiplier stays locked in the
 * save; the version-1 E here is computed with today's model).
 * @param {object} categoryData the day's category file
 * @param {{dayNumber: number, dateUtc: string, categoryId: string, direction: "asc"|"desc"}} spec
 * @param {{sigmaOverrides?: Map<string, number>|Record<string, number>, drawVersion?: 1|2}} [options]
 * @returns {{categoryId: string, sigmaCat: number, drawVersion: number, levels: Record<string, {level: string,
 *            hand: object, expectedErrors: number, multiplier: number, difficultyStars: number, base: number,
 *            dynamic: number, poolShare: number, poolSize: number}>}}
 */
export function buildDailyDifficulties(categoryData, spec, { sigmaOverrides, drawVersion = DRAW_VERSION } = {}) {
  if (drawVersion !== DRAW_VERSION && drawVersion !== LEGACY_DRAW_VERSION) {
    throw new RangeError(`drawVersion must be ${LEGACY_DRAW_VERSION} or ${DRAW_VERSION} (got ${drawVersion})`);
  }
  const sigmaCat = resolveSigmaCat(spec.categoryId, sigmaOverrides);
  const model = categoryModel(categoryData, { sigmaCat });
  const levels = {};
  const dealt = [];
  let previous = null;
  for (const level of DIFFICULTY_LEVELS) {
    const exclude = drawVersion === DRAW_VERSION ? dealt : null;
    const drawn = drawDifficultyHand(categoryData, spec, level, { model, exclude });
    dealt.push(...drawn.hand.solutionIds);
    const computed = computeMultiplier(level, drawn.expectedErrors);
    let steps = multiplierSteps(computed.multiplier);
    if (previous !== null) steps = Math.max(steps, previous + 1);
    const multiplier = steps / MULTIPLIER_STEPS_PER_UNIT;
    levels[level] = {
      level, hand: drawn.hand, expectedErrors: drawn.expectedErrors, multiplier,
      difficultyStars: computeDifficultyStars(multiplier), base: computed.base,
      dynamic: Math.round((multiplier - computed.base) * 100) / 100, poolShare: drawn.poolShare, poolSize: drawn.poolSize,
    };
    previous = steps;
  }
  return { categoryId: spec.categoryId, sigmaCat, drawVersion, levels };
}

/** Spoiler-free summary for the briefing: multiplier and stars per level (no cards, no values, no E). */
export function difficultyPreview(daily) {
  const preview = {};
  for (const level of DIFFICULTY_LEVELS) {
    const entry = daily.levels[level];
    preview[level] = { level, label: DIFFICULTY_LABELS[level], multiplier: entry.multiplier,
                       difficultyStars: entry.difficultyStars };
  }
  return preview;
}
