// SixUp — v2.8.0: the finished-game view of a result whose card order is not on this device (played on another
// device and synced from the account, src/cloud/hydration.js). Pure: no DOM, no storage.
//
// It has the same fields as the engine's getPublicView() wherever the recorded result knows them, so the finish
// texts, the share text and the share card work on it. What the record does not know stays out: no card names, no
// blind locks, and the per-slot distances only when they follow from the result (a won hand has all 6 in place);
// otherwise slots is null and the tile strip is simply left out.

import { SCORING_VERSION, SHIELDS_MAX } from "../engine/index.js";

const SLOT_COUNT = 6;

/**
 * @param {object} entry a clean v2 history entry (store.getHistoryEntry())
 * @param {object} puzzle the day's puzzle of that level (title, category, sort order)
 */
export function buildRecordView(entry, puzzle) {
  if (entry?.scoringVersion !== SCORING_VERSION) throw new TypeError("a recorded v2 result is required");
  const shieldsMax = SHIELDS_MAX[entry.difficulty];
  const won = entry.errors <= shieldsMax;
  return {
    recordOnly: true, status: "finished", mode: "daily", dayNumber: entry.dayNumber,
    categoryId: puzzle.categoryId, title: puzzle.title, sortLabel: puzzle.sortLabel, direction: puzzle.direction,
    difficulty: entry.difficulty, difficultyStars: entry.difficultyStars, multiplier: entry.multiplier,
    maxMultiplier: entry.maxMultiplier, effectiveMultiplier: entry.effectiveMultiplier,
    bonusThreshold: entry.bonusThreshold, scoringVersion: SCORING_VERSION,
    score: { total: entry.score }, finalScore: entry.finalScore, won, errors: entry.errors, shieldsMax,
    shieldsBroken: entry.shieldsBroken, shieldIntact: entry.errors === 0,
    secondShieldRuleApplied: entry.secondShieldRuleApplied, toolsUsed: entry.toolsUsed, toolTaxPct: entry.toolTaxPct,
    correctCount: won ? SLOT_COUNT : entry.correctCount, elapsedMs: entry.elapsedMs, finishedAtMs: entry.finishedAtMs,
    slots: won ? Array.from({ length: SLOT_COUNT }, (_, slotIndex) => ({ slotIndex, lockState: "locked-correct",
                                                                         delta: 0, correct: true })) : null,
  };
}
