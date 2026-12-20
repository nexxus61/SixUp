// SixUp — small text helpers for the UI (pure, no DOM).

import { accuracyPercent, DIFFICULTY_LABELS, formatMultiplier, isValidBonusThreshold } from "../engine/index.js";

const GENERIC = { asc: ["Lowest", "Highest"], desc: ["Highest", "Lowest"] };

/**
 * Split a sort label such as "North → South" into the top and bottom anchor texts.
 * Falls back to "Lowest"/"Highest" for the given direction when the label has no arrow.
 * @param {string|undefined} sortLabel
 * @param {"asc"|"desc"} [direction]
 * @returns {{top: string, bottom: string}}
 */
export function splitSortLabel(sortLabel, direction = "asc") {
  const parts = typeof sortLabel === "string" ? sortLabel.split("→").map((p) => p.trim()) : [];
  if (parts.length === 2 && parts[0] && parts[1]) return { top: parts[0], bottom: parts[1] };
  const [top, bottom] = GENERIC[direction] ?? GENERIC.asc;
  return { top, bottom };
}

/**
 * CSS size class for a card label, so long names fit in two lines without being cut.
 * @param {string} label
 * @returns {""|"label--long"|"label--xlong"}
 */
export function labelSizeClass(label) {
  const n = typeof label === "string" ? label.length : 0;
  if (n > 52) return "label--xlong";
  if (n > 38) return "label--long";
  return "";
}

/**
 * One-line breakdown of the 0..1000 base score: "Placement 420 · Order 12/15 +24 · G₀ 1 +15 · Speed +27"
 * (placement = the tier points: 880, 700 or 140 per card in place; 4B-3e renamed it from "Base", which now
 * names the whole 0..1000 score in the accuracy line).
 * @param {{score: object, orderAccuracy: {correctPairs: number, totalPairs: number}, preShieldCorrectCount: number,
 *          shieldIntact: boolean}} finishedView
 */
export function scoreBreakdownText(finishedView) {
  const { score, orderAccuracy, preShieldCorrectCount, shieldIntact } = finishedView;
  const order = `Order ${orderAccuracy.correctPairs}/${orderAccuracy.totalPairs}`
    + (score.orderAccuracyBonus ? ` +${score.orderAccuracyBonus}` : "");
  const g0 = shieldIntact ? "G₀ —" : `G₀ ${preShieldCorrectCount}${score.preShieldBonus ? ` +${score.preShieldBonus}` : ""}`;
  return `Placement ${score.basePoints} · ${order} · ${g0} · Speed +${score.speedBonus}`;
}

/** "You #3 → Actual #4" */
export function rankChangeText(card) {
  return `You #${card.playerRank} → Actual #${card.actualRank}`;
}

/** Short message for a refused ?day= request. */
export function rejectedDayMessage(reason) {
  if (reason === "future") return "That puzzle isn't out yet — here's today's.";
  if (reason === "too-old") return "Only the last 7 days can be replayed — here's today's.";
  return "That day isn't available — here's today's.";
}

/** "★★★☆☆" for 1–5 difficulty stars ("" when unknown). */
export function starsText(stars) {
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return "";
  return "★".repeat(stars) + "☆".repeat(5 - stars);
}

/** "HARD · ×1.35", or null for a classic game without a level. */
export function difficultyBadgeText({ difficulty, multiplier }) {
  const label = DIFFICULTY_LABELS[difficulty];
  return label ? `${label.toUpperCase()} · ${formatMultiplier(multiplier)}` : null;
}

/** "Up to ×2.50" — a level's maximum multiplier of the day (briefing cards and Play buttons). */
export function upToText(multiplier) {
  return `Up to ${formatMultiplier(multiplier)}`;
}

/** "Play Medium (Up to ×1.65)" — a finish-screen button for a level not played yet today. */
export function playLevelText(level, multiplier) {
  return `Play ${DIFFICULTY_LABELS[level]} (${upToText(multiplier)})`;
}

/**
 * The one-line score equation of a finished game with a level (Phase 4B-3e accuracy brake):
 *   "Base 832 · Accuracy 72% → ×2.08 = 1731"   ("Base 320 · Accuracy 0% → ×1.00 = 320" at or below 400)
 * A game from before the brake (no bonusThreshold) keeps its old line "880 × 1.35 = 1188"; a classic game → null.
 * @param {{difficulty: string|null, finalScore: number, score: {total: number}, multiplier: number,
 *          effectiveMultiplier?: number, bonusThreshold?: number|null}} finishedView
 */
export function multiplierEquationText(finishedView) {
  if (!DIFFICULTY_LABELS[finishedView.difficulty] || !Number.isInteger(finishedView.finalScore)) return null;
  const base = finishedView.score.total;
  if (!isValidBonusThreshold(finishedView.bonusThreshold)) {
    return `${base} ${formatMultiplier(finishedView.multiplier).replace("×", "× ")} = ${finishedView.finalScore}`;
  }
  return `Base ${base} · Accuracy ${accuracyPercent(base, finishedView.bonusThreshold)}% → `
    + `${formatMultiplier(finishedView.effectiveMultiplier)} = ${finishedView.finalScore}`;
}

/** "✓ 1731 pts" — a level already finished today (briefing card / finish-screen chip). */
export function doneLevelText(summary) {
  return Number.isInteger(summary?.finalScore) ? `✓ ${summary.finalScore} pts` : "✓ Done";
}
