// SixUp engine — strategic lock state machine (pure, immutable: every action returns a new state).
// Pure ES2022: no DOM, no storage, no network. Spec: docs/game-rules.md §3.

import {
  BONUS_THRESHOLD, computeFinalScore, DRAW_VERSION, isValidBonusThreshold, isValidMultiplier, LEGACY_DRAW_VERSION,
} from "./difficulty.js";
import { calculateScore, computeOrderAccuracy, formatShareCard } from "./scoring.js";

export const SLOT_COUNT = 6;
const LOCKED = new Set(["locked-correct", "locked-neutral"]);

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

const isLocked = (slot) => LOCKED.has(slot.lockState);
const validIndex = (i) => Number.isInteger(i) && i >= 0 && i < SLOT_COUNT;

/**
 * One puzzle object from selectDailyPuzzleSpec() and drawDailyHand() (or a buildDailyDifficulties() level).
 * @param {object} spec selectDailyPuzzleSpec(manifest, dayNumber)
 * @param {object} hand drawDailyHand(categoryData, spec.direction, spec.seed), or levels[level].hand
 * @param {{difficulty: "easy"|"medium"|"hard", multiplier: number, difficultyStars: number,
 *          bonusThreshold?: number|null, drawVersion?: 1|2}|null} [difficulty]
 *   the chosen level (docs/game-rules.md §7); null = a classic puzzle (no level, multiplier 1.00).
 *   multiplier is the level's maximum multiplier of the day. bonusThreshold (default BONUS_THRESHOLD) is the
 *   accuracy brake of the game; null only for a game saved before the brake (no brake). drawVersion (default
 *   DRAW_VERSION) tells which draw dealt the hand (1 = the independent 4B-3 … 4B-3d hands).
 */
export function createPuzzle(spec, hand, difficulty = null) {
  const level = difficulty?.difficulty ?? null;
  if (level !== null && !isValidMultiplier(difficulty.multiplier, level)) {
    throw new RangeError(`multiplier ${difficulty.multiplier} is not valid for ${level}`);
  }
  const bonusThreshold = level === null ? null
    : difficulty.bonusThreshold === undefined ? BONUS_THRESHOLD : difficulty.bonusThreshold;
  if (bonusThreshold !== null && !isValidBonusThreshold(bonusThreshold)) {
    throw new RangeError(`bonus threshold ${bonusThreshold} is not valid`);
  }
  const drawVersion = level === null ? null : difficulty.drawVersion ?? DRAW_VERSION;
  if (drawVersion !== null && drawVersion !== DRAW_VERSION && drawVersion !== LEGACY_DRAW_VERSION) {
    throw new RangeError(`draw version ${drawVersion} is not valid`);
  }
  return {
    dayNumber: spec.dayNumber, dateUtc: spec.dateUtc, categoryId: spec.categoryId, title: spec.title,
    prompt: hand.prompt, unit: hand.unit, direction: hand.direction, sortLabel: hand.sortLabel ?? spec.sortLabel,
    cardsById: hand.cardsById, initialOrderIds: hand.initialOrderIds, solutionIds: hand.solutionIds,
    sourceNote: hand.sourceNote,
    difficulty: level,
    multiplier: level === null ? 1 : difficulty.multiplier,
    difficultyStars: level === null ? null : difficulty.difficultyStars ?? null,
    bonusThreshold,
    drawVersion,
  };
}

/** The puzzle's (maximum) multiplier (1 for a classic puzzle or anything invalid). */
export function puzzleMultiplier(puzzle) {
  const level = puzzle?.difficulty ?? null;
  return level !== null && isValidMultiplier(puzzle.multiplier, level) ? puzzle.multiplier : 1;
}

/** The puzzle's accuracy-brake threshold: null for a classic puzzle or a game from before the brake. */
export function puzzleBonusThreshold(puzzle) {
  const level = puzzle?.difficulty ?? null;
  if (level === null || !isValidMultiplier(puzzle.multiplier, level)) return null;
  return isValidBonusThreshold(puzzle.bonusThreshold) ? puzzle.bonusThreshold : null;
}

/**
 * The score of a finished game on a puzzle: base score → accuracy, max / effective multiplier, final score
 * (docs/game-rules.md §7). A classic puzzle scores ×1.00 (final = base, accuracy null).
 */
export function puzzleFinalScore(puzzle, baseScore) {
  return computeFinalScore(baseScore, puzzleMultiplier(puzzle), { bonusThreshold: puzzleBonusThreshold(puzzle) });
}

/**
 * A finished game's result: the System 2 + 2·P base score and the final score with the accuracy-braked
 * multiplier. Shared by the state machine and by saved-game restoring, so both always agree.
 * multiplier (= maxMultiplier) is the level's maximum; effectiveMultiplier is the one the score was earned with.
 */
export function buildFinishResult({ puzzle, finalOrderIds, shieldIntact, preShieldCorrectCount, elapsedMs }) {
  const { solutionIds } = puzzle;
  const correctCount = finalOrderIds.filter((id, i) => id === solutionIds[i]).length;
  const orderAccuracy = computeOrderAccuracy(finalOrderIds, solutionIds);
  const score = calculateScore({
    correctCount, shieldIntact, preShieldCorrectCount, orderAccuracyPairs: orderAccuracy.correctPairs, elapsedMs,
  });
  const final = puzzleFinalScore(puzzle, score.total);
  return {
    finalOrderIds, correctCount, orderAccuracy, elapsedMs, score,
    difficulty: puzzle.difficulty ?? null, multiplier: final.maxMultiplier, baseScore: score.total,
    accuracy: final.accuracy, maxMultiplier: final.maxMultiplier, effectiveMultiplier: final.effectiveMultiplier,
    bonusThreshold: final.bonusThreshold, finalScore: final.finalScore,
  };
}

/**
 * @param {object} puzzle createPuzzle(spec, hand) (or any object with the same fields)
 * @param {{startedAtMs: number, mode?: "daily"|"archive"}} options
 */
export function createGameState(puzzle, { startedAtMs, mode = "daily" } = {}) {
  if (mode !== "daily" && mode !== "archive") throw new RangeError(`mode must be daily or archive`);
  if (!Number.isFinite(startedAtMs)) throw new RangeError("startedAtMs must be a finite number");
  const { initialOrderIds, solutionIds, cardsById } = puzzle ?? {};
  if (!Array.isArray(initialOrderIds) || initialOrderIds.length !== SLOT_COUNT
      || !Array.isArray(solutionIds) || solutionIds.length !== SLOT_COUNT
      || new Set(solutionIds).size !== SLOT_COUNT
      || [...initialOrderIds].sort().join("\u0000") !== [...solutionIds].sort().join("\u0000")
      || !solutionIds.every((id) => cardsById?.[id]?.id === id)) {
    throw new TypeError("puzzle needs 6 cards: initialOrderIds must be a permutation of solutionIds");
  }
  return deepFreeze({
    puzzle: structuredClone(puzzle),
    mode,
    isLeaderboardEligible: mode === "daily",
    slots: initialOrderIds.map((cardId) => ({ cardId, lockState: "unlocked" })),
    shieldIntact: true,
    preShieldCorrectCount: 0,
    shieldEvent: null,
    shieldBreakCardId: null,
    status: "playing",
    startedAtMs,
    finishedAtMs: null,
    lockHistory: [],
    result: null,
  });
}

function withSlots(state, slots, extra = {}) {
  return deepFreeze({ ...state, ...extra, slots });
}

/**
 * Drag-and-drop: move the unlocked card at fromIndex to the unlocked slot toIndex. Locked slots never
 * move; the unlocked cards between the two positions shift one step, skipping over locked slots.
 * Returns the same state when the move is not allowed.
 */
export function reorderUnlocked(state, fromIndex, toIndex) {
  if (state.status !== "playing" || !validIndex(fromIndex) || !validIndex(toIndex) || fromIndex === toIndex
      || isLocked(state.slots[fromIndex]) || isLocked(state.slots[toIndex])) {
    return state;
  }
  const open = state.slots.map((slot, i) => (isLocked(slot) ? -1 : i)).filter((i) => i >= 0);
  const cards = open.map((i) => state.slots[i].cardId);
  const [moved] = cards.splice(open.indexOf(fromIndex), 1);
  cards.splice(open.indexOf(toIndex), 0, moved);
  const slots = state.slots.map((slot) => ({ ...slot }));
  open.forEach((slotIndex, k) => { slots[slotIndex].cardId = cards[k]; });
  return withSlots(state, slots);
}

/** Tap-to-swap: swap two different unlocked slots; otherwise the same state. */
export function swapSlots(state, indexA, indexB) {
  if (state.status !== "playing" || !validIndex(indexA) || !validIndex(indexB) || indexA === indexB
      || isLocked(state.slots[indexA]) || isLocked(state.slots[indexB])) {
    return state;
  }
  const slots = state.slots.map((slot) => ({ ...slot }));
  [slots[indexA].cardId, slots[indexB].cardId] = [slots[indexB].cardId, slots[indexA].cardId];
  return withSlots(state, slots);
}

function finishResult(state, slots, finishedAtMs) {
  return buildFinishResult({
    puzzle: state.puzzle, finalOrderIds: slots.map((slot) => slot.cardId), shieldIntact: state.shieldIntact,
    preShieldCorrectCount: state.preShieldCorrectCount, elapsedMs: finishedAtMs - state.startedAtMs,
  });
}

/**
 * Lock one slot. Returns { state, event } for the UI layer.
 * event.type: "noop" | "locked-correct" | "shield-broken" | "locked-neutral".
 * When exactly 5 slots are locked afterwards, the 6th is locked automatically (event.autoLockedSlot)
 * and the game finishes (event.finished = true).
 */
export function lockSlot(state, slotIndex, nowMs) {
  if (state.status !== "playing" || !validIndex(slotIndex) || isLocked(state.slots[slotIndex])
      || !Number.isFinite(nowMs)) {
    return { state, event: { type: "noop" } };
  }
  const { cardId } = state.slots[slotIndex];
  const trueIndex = state.puzzle.solutionIds.indexOf(cardId);
  const atMs = Math.max(state.startedAtMs, nowMs);

  if (state.shieldIntact && slotIndex !== trueIndex) {
    // Wrong lock with the shield up: the shield breaks, the card bounces back (stays unlocked),
    // and only the distance severity is revealed (never the true slot or the direction).
    const distance = Math.abs(slotIndex - trueIndex);
    const severity = distance === 1 ? "yellow" : "red";
    const shieldEvent = { cardId, attemptedSlot: slotIndex, distance, severity, atMs };
    const next = deepFreeze({
      ...state, shieldIntact: false, shieldBreakCardId: cardId, shieldEvent,
      lockHistory: [...state.lockHistory, { type: "shield-broken", slotIndex, cardId, atMs }],
    });
    return { state: next, event: { type: "shield-broken", slotIndex, cardId, distance, severity } };
  }

  const lockState = state.shieldIntact ? "locked-correct" : "locked-neutral";
  const slots = state.slots.map((slot) => ({ ...slot }));
  slots[slotIndex].lockState = lockState;
  const lockHistory = [...state.lockHistory, { type: lockState, slotIndex, cardId, atMs }];
  const preShieldCorrectCount = state.preShieldCorrectCount + (state.shieldIntact ? 1 : 0);
  const event = { type: lockState, slotIndex, cardId };

  const open = slots.map((slot, i) => (isLocked(slot) ? -1 : i)).filter((i) => i >= 0);
  if (open.length === 1) {                                     // 5th lock -> the 6th locks itself
    const auto = open[0];
    slots[auto].lockState = lockState;
    lockHistory.push({ type: `auto-${lockState}`, slotIndex: auto, cardId: slots[auto].cardId, atMs });
    event.autoLockedSlot = { slotIndex: auto, cardId: slots[auto].cardId, lockState };
  }
  let extra = { lockHistory, preShieldCorrectCount };
  if (slots.every(isLocked)) {
    const finishedAtMs = atMs;
    const base = { ...state, ...extra };
    extra = { ...extra, status: "finished", finishedAtMs, result: finishResult(base, slots, finishedAtMs) };
    event.finished = true;
  }
  return { state: withSlots(state, slots, extra), event };
}

/** The score fields of a finished view / result: base, accuracy, max and effective multiplier, final score. */
const scoreFields = (final) => ({
  baseScore: final.baseScore, accuracy: final.accuracy, maxMultiplier: final.maxMultiplier,
  effectiveMultiplier: final.effectiveMultiplier, finalScore: final.finalScore,
});

function emojiFor(distance) {
  return distance === 0 ? "🟩" : distance === 1 ? "🟨" : "🟥";
}

/**
 * Leak-safe view for the UI.
 * While playing: no value, display, sourceRef, actualRank or solution is returned.
 * When finished: the full reveal (per-slot ranks, deltas, values, sources), score and share text.
 */
export function getPublicView(state) {
  const p = state.puzzle;
  const common = {
    status: state.status, mode: state.mode, isLeaderboardEligible: state.isLeaderboardEligible,
    dayNumber: p.dayNumber, dateUtc: p.dateUtc, categoryId: p.categoryId, title: p.title, prompt: p.prompt,
    sortLabel: p.sortLabel, shieldIntact: state.shieldIntact, preShieldCorrectCount: state.preShieldCorrectCount,
    shieldEvent: state.shieldEvent, shieldBreakCardId: state.shieldBreakCardId,
    lockedCount: state.slots.filter(isLocked).length, startedAtMs: state.startedAtMs,
    difficulty: p.difficulty ?? null, multiplier: puzzleMultiplier(p), difficultyStars: p.difficultyStars ?? null,
    bonusThreshold: puzzleBonusThreshold(p),
  };
  if (state.status !== "finished") {
    return {
      ...common,
      slots: state.slots.map((slot, slotIndex) => ({
        slotIndex, cardId: slot.cardId, label: p.cardsById[slot.cardId].label, sub: p.cardsById[slot.cardId].sub,
        lockState: slot.lockState,
      })),
    };
  }
  const actualRankOf = new Map(p.solutionIds.map((id, i) => [id, i + 1]));
  const playerRankOf = new Map(state.slots.map((slot, i) => [slot.cardId, i + 1]));
  const reveal = (cardId) => {
    const card = p.cardsById[cardId];
    const actualRank = actualRankOf.get(cardId);
    const playerRank = playerRankOf.get(cardId);
    const delta = actualRank - playerRank;
    return {
      cardId, label: card.label, sub: card.sub, playerRank, actualRank, delta, correct: delta === 0,
      slotEmoji: emojiFor(Math.abs(delta)), value: card.value, display: card.display, sourceRef: card.sourceRef,
    };
  };
  const view = {
    ...common,
    finishedAtMs: state.finishedAtMs,
    elapsedMs: state.result.elapsedMs,
    unit: p.unit,
    direction: p.direction,
    sourceNote: p.sourceNote,
    correctCount: state.result.correctCount,
    orderAccuracy: state.result.orderAccuracy,
    score: state.result.score,
    ...scoreFields(puzzleFinalScore(p, state.result.score.total)),
    slots: state.slots.map((slot, slotIndex) => ({ slotIndex, lockState: slot.lockState, ...reveal(slot.cardId) })),
    actualOrder: p.solutionIds.map((cardId) => reveal(cardId)),
  };
  view.shareText = formatShareCard(view);
  return view;
}
