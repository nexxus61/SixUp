// SixUp — small text helpers for the UI (pure, no DOM). Phase 4B-4: every text goes through the language layer
// (src/i18n/index.js); in English the output is exactly the one of earlier phases.

import { accuracyPercent, DIFFICULTY_LABELS, formatMultiplier, isValidBonusThreshold } from "../engine/index.js";
import { i18n, t, tn } from "../i18n/index.js";

const GENERIC = { asc: ["sort.lowest", "sort.highest"], desc: ["sort.highest", "sort.lowest"] };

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
  return { top: t(top), bottom: t(bottom) };
}

/**
 * The sort label of a puzzle or view in the active language: the category's own direction text in English, its
 * translation otherwise ("North → South" → "Kuzey → Güney").
 * @param {{categoryId: string, direction: "asc"|"desc", sortLabel?: string}} puzzle
 */
export function localSortLabel(puzzle) {
  return i18n.category(puzzle.categoryId, puzzle.direction, puzzle.sortLabel);
}

/** The category title in the active language (English: the data's own title). */
export function localTitle(categoryId, title) {
  return i18n.category(categoryId, "title", title);
}

/** The category prompt in the active language (English: the data's own prompt). */
export function localPrompt(categoryId, prompt) {
  return prompt ? i18n.category(categoryId, "prompt", prompt) : prompt;
}

/** A card's name in the active language (Türkçe: data/i18n/tr.json, else the English label). */
export function cardLabel(categoryId, card) {
  return i18n.getItemLabel(categoryId, { id: card.cardId ?? card.id, label: card.label });
}

/** A card's sub-line in the active language (generic words translated, names kept). */
export function cardSub(categoryId, sub) {
  return i18n.itemSub(categoryId, sub);
}

/** A level's name in the active language: "Hard" / "Zor" ("Classic" for anything else). */
export const levelName = (level) => i18n.levelName(level);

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
  if (finishedView.scoringVersion === 2) return scoreBreakdownTextV2(finishedView);
  const { score, orderAccuracy, preShieldCorrectCount, shieldIntact } = finishedView;
  const order = `${orderAccuracy.correctPairs}/${orderAccuracy.totalPairs}`
    + (score.orderAccuracyBonus ? ` +${score.orderAccuracyBonus}` : "");
  const g0 = shieldIntact ? "G₀ —" : `G₀ ${preShieldCorrectCount}${score.preShieldBonus ? ` +${score.preShieldBonus}` : ""}`;
  return t("finish.breakdown", { placement: score.basePoints, order, g0, speed: score.speedBonus });
}

/**
 * v2 breakdown (Phase 4B-5). Won: "Placement 790 · Clean locks 3 +30 · Speed +42" (band, correct locks before
 * the first error); partial: "In place 3/6 +420 · Order 10/15 +20 · Locks 2 +30 · Speed +18".
 */
function scoreBreakdownTextV2(view) {
  const { score, orderAccuracy } = view;
  if (view.won) {
    const k = Math.min(view.kBeforeFirstError ?? 0, 4);
    const locks = view.errors === 0 ? "—" : `${k}${score.preShieldBonus ? ` +${score.preShieldBonus}` : ""}`;
    return t("finish.breakdownWon", { placement: score.basePoints, locks, speed: score.speedBonus });
  }
  return t("finish.breakdownPartial", {
    placement: `${view.correctCount}/6 +${score.basePoints}`,
    order: `${orderAccuracy.correctPairs}/${orderAccuracy.totalPairs} +${score.orderAccuracyBonus}`,
    locks: `${view.correctLocks} +${score.preShieldBonus}`, speed: score.speedBonus,
  });
}

/** v2 shield result: "🛡️ Perfect Shield" / "💥 1/2 shields" / "💥 Out of shields" (prefix: finish | share | card). */
export function shieldResultText(view, prefix = "finish") {
  if (view.errors === 0) return t(`${prefix}.perfectShield`);
  if (view.won) return t(`${prefix}.shieldsWon`, { broken: view.shieldsBroken, max: view.shieldsMax });
  return t(`${prefix}.outOfShields`);
}

/** v2 multiplier: "×1.15", or with tools "×1.07 (incl. −10% tool)" ("×1.07 (araç −%10 dahil)"). */
export function multiplierWithToolsText(view) {
  const mult = formatMultiplier(view.effectiveMultiplier);
  const count = Array.isArray(view.toolsUsed) ? view.toolsUsed.length : 0;
  if (!count || !view.toolTaxPct) return mult;
  return tn("finish.multTools", count, { mult, tax: t("tools.tax", { pct: view.toolTaxPct }) });
}

/** "You #3 → Actual #4" */
export function rankChangeText(card) {
  return t("finish.rankChange", { player: card.playerRank, actual: card.actualRank });
}

/** Short message for a refused ?day= request. */
export function rejectedDayMessage(reason) {
  if (reason === "future") return t("day.future");
  if (reason === "too-old") return t("day.tooOld");
  return t("day.invalid");
}

/** "★★★☆☆" for 1–5 difficulty stars ("" when unknown). */
export function starsText(stars) {
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return "";
  return "★".repeat(stars) + "☆".repeat(5 - stars);
}

/** "HARD · ×1.35" ("ZOR · ×1.35"), or null for a classic game without a level. */
export function difficultyBadgeText({ difficulty, multiplier }) {
  return DIFFICULTY_LABELS[difficulty] ? `${i18n.levelUpper(difficulty)} · ${formatMultiplier(multiplier)}` : null;
}

/** "Up to ×2.50" ("En fazla ×2.50") — a level's maximum multiplier of the day (briefing cards, Play buttons). */
export function upToText(multiplier) {
  return t("level.upTo", { mult: formatMultiplier(multiplier) });
}

/** "Play Medium (Up to ×1.65)" ("Orta Oyna (En fazla ×1.65)") — a finish-screen button for an open level. */
export function playLevelText(level, multiplier) {
  return t("level.play", { level: levelName(level), upTo: upToText(multiplier) });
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
  if (finishedView.scoringVersion === 2) {               // one multiplier, tools included (Phase 4B-5)
    return t("finish.equationV2", { base, mult: multiplierWithToolsText(finishedView), final: finishedView.finalScore });
  }
  if (!isValidBonusThreshold(finishedView.bonusThreshold)) {
    return `${base} ${formatMultiplier(finishedView.multiplier).replace("×", "× ")} = ${finishedView.finalScore}`;
  }
  return t("finish.equation", {
    base, accuracy: i18n.percent(accuracyPercent(base, finishedView.bonusThreshold)),
    mult: formatMultiplier(finishedView.effectiveMultiplier), final: finishedView.finalScore,
  });
}

/** "✓ 1731 pts" ("✓ 1731 puan") — a level already finished today (briefing card / finish-screen chip). */
export function doneLevelText(summary) {
  return Number.isInteger(summary?.finalScore) ? t("level.done", { score: summary.finalScore }) : t("level.doneNoScore");
}
