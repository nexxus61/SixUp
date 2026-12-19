// SixUp — small text helpers for the UI (pure, no DOM).

import { DIFFICULTY_LABELS, formatMultiplier } from "../engine/index.js";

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
 * One-line score breakdown: "Base 420 · Order 12/15 +24 · G₀ 1 +15 · Speed +27".
 * @param {{score: object, orderAccuracy: {correctPairs: number, totalPairs: number}, preShieldCorrectCount: number,
 *          shieldIntact: boolean}} finishedView
 */
export function scoreBreakdownText(finishedView) {
  const { score, orderAccuracy, preShieldCorrectCount, shieldIntact } = finishedView;
  const order = `Order ${orderAccuracy.correctPairs}/${orderAccuracy.totalPairs}`
    + (score.orderAccuracyBonus ? ` +${score.orderAccuracyBonus}` : "");
  const g0 = shieldIntact ? "G₀ —" : `G₀ ${preShieldCorrectCount}${score.preShieldBonus ? ` +${score.preShieldBonus}` : ""}`;
  return `Base ${score.basePoints} · ${order} · ${g0} · Speed +${score.speedBonus}`;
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

/** "880 × 1.35 = 1188" (base score, multiplier, final score), or null for a classic game. */
export function multiplierEquationText(finishedView) {
  if (!DIFFICULTY_LABELS[finishedView.difficulty] || !Number.isInteger(finishedView.finalScore)) return null;
  return `${finishedView.score.total} ${formatMultiplier(finishedView.multiplier).replace("×", "× ")} = ${finishedView.finalScore}`;
}
