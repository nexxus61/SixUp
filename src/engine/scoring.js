// SixUp engine — System 2 + 2·P scoring, duration format and spoiler-free share card.
// Pure ES2022: no DOM, no storage, no network. Spec: docs/game-rules.md §4 and §6.

import { DIFFICULTY_LABELS, formatMultiplier } from "./difficulty.js";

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
  const shield = v.shieldIntact ? "🛡️ Perfect Shield" : `💥 Shield (G₀: ${v.preShieldCorrectCount})`;
  return [
    `SixUp #${v.dayNumber}${archive} — ${v.title}`,
    `${squares}  ${shield}`,
    `${scoreText(v)} · ${formatDuration(v.elapsedMs)} · Order ${v.orderAccuracy.correctPairs}/${v.orderAccuracy.totalPairs}`,
    shareUrl,
  ].join("\n");
}

function scoreText(v) {
  const level = DIFFICULTY_LABELS[v.difficulty];
  if (!level || !Number.isInteger(v.finalScore)) return `${v.score.total} / ${MAX_SCORE}`;
  const multiplier = typeof v.effectiveMultiplier === "number" ? v.effectiveMultiplier : v.multiplier;
  return `${v.finalScore} pts · ${level.toUpperCase()} ${formatMultiplier(multiplier)} (${v.score.total} / ${MAX_SCORE})`;
}
