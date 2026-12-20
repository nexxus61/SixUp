// SixUp engine — strategic lock state machine (pure, immutable: every action returns a new state).
// Pure ES2022: no DOM, no storage, no network. Spec: docs/game-rules.md §2–§4.
// Phase 4B-5 (scoring v2): a level puzzle with scoringVersion 2 has SHIELDS_MAX[level] shields (Easy 2 with a
// ▲ / ▼ direction hint, Medium 2, Hard 1); every lock is checked, a wrong lock costs a shield and bounces back.
// Tactical tools (1 value tool + 1 compare) are used through useGameTool(). Puzzles without scoringVersion
// (classic games and saves from before 4B-5) keep the v1 flow: one Warning Shield, then neutral locks.
// Phase 4B-5c (Blind Lock): the wrong lock that breaks the level's last shield no longer leads to a hand-ending
// lock: the hand goes on in blind mode (blindMode = true). Every later lock is "blind-locked" (no check, no
// bounce, no hint); once 5 cards are locked the 6th is blind-locked too and the hand is judged at once: all
// blind locks right → won (errors = SHIELDS_MAX), else a partial finish with errors += the wrong blind locks.
// A v2 hand saved before 4B-5c that kept playing after its last shield keeps the old rule (a wrong lock with no
// shield left ends the hand, "out-of-shields").

import {
  BONUS_THRESHOLD, computeFinalScore, DRAW_VERSION, isValidBonusThreshold, isValidMultiplier, LEGACY_DRAW_VERSION,
} from "./difficulty.js";
import {
  calculateScore, computeFinalScoreV2, computeOrderAccuracy, computeShadowScoreV1, formatShareCard,
  LEGACY_SCORING_VERSION, multiplierPct, SCORING_VERSION, SHIELD_DIRECTIONAL, SHIELDS_MAX, TOOL_TAX_PCT, VALUE_TOOL,
} from "./scoring.js";
import { checkToolUse, compareCards } from "./tools.js";

export const SLOT_COUNT = 6;
/** Lock states: "locked-correct" / "locked-neutral" (v1) and, in blind mode (4B-5c), "blind-locked" (unchecked). */
export const BLIND_LOCKED = "blind-locked";
const LOCKED = new Set(["locked-correct", "locked-neutral", BLIND_LOCKED]);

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
 *   4B-5: scoringVersion (default 1 = the v1 rules of a save from before 4B-5; new games pass 2), mV1 (the day's v1
 *   multiplier for the shadow score; default the multiplier) and valueReveals (cardId → the level's value-tool
 *   result, computed from the whole category by the loader, since the engine never sees the category).
 */
export function createPuzzle(spec, hand, difficulty = null) {
  const level = difficulty?.difficulty ?? null;
  const scoringVersion = level === null ? LEGACY_SCORING_VERSION : difficulty.scoringVersion ?? LEGACY_SCORING_VERSION;
  if (scoringVersion !== LEGACY_SCORING_VERSION && scoringVersion !== SCORING_VERSION) {
    throw new RangeError(`scoring version ${scoringVersion} is not valid`);
  }
  if (scoringVersion === SCORING_VERSION && difficulty.bonusThreshold === null) {
    throw new RangeError("a v2 game always has the accuracy brake");
  }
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
    scoringVersion,
    ...(scoringVersion === SCORING_VERSION ? {
      shieldsMax: SHIELDS_MAX[level],
      mV1: difficulty.mV1 ?? difficulty.multiplier,
      valueReveals: difficulty.valueReveals ? structuredClone(difficulty.valueReveals) : {},
    } : {}),
  };
}

/** True for a v2 puzzle (Phase 4B-5 shields and tools). */
export const isV2Puzzle = (puzzle) => puzzle?.scoringVersion === SCORING_VERSION && Boolean(puzzle?.difficulty);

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
export function buildFinishResult({ puzzle, finalOrderIds, shieldIntact, preShieldCorrectCount, elapsedMs, ...v2 }) {
  if (isV2Puzzle(puzzle)) return buildFinishResultV2({ puzzle, finalOrderIds, preShieldCorrectCount, elapsedMs, ...v2 });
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


/** Taxed tools of a hand (a refunded tool is free; none is refunded in 4B-5). */
export const taxedToolCount = (toolsUsed) => (toolsUsed ?? []).filter((tool) => !tool.refunded).length;

/** The value tool's result shown to the player, for the save: approxShown / rangeShown (null when unused). */
function shownValueTool(toolsUsed, type) {
  const tool = (toolsUsed ?? []).find((entry) => entry.type === type);
  if (!tool) return null;
  const r = tool.result;
  if (type === "approx") return { cardId: tool.targets[0], center: r.center, step: r.step, display: `~${r.center}` };
  return { cardId: tool.targets[0], lo: r.lo, hi: r.hi, kind: r.kind, display: r.display, actualWidth: r.actualWidth,
           fallbackUsed: r.fallbackUsed };
}

/**
 * v2 result (Phase 4B-5): base score of the hand (won b = 0 / 1 / 2 or partial), the effective multiplier with
 * the second-shield rule and the tool tax, the v1 shadow score and the record fields.
 * won = all 6 cards locked in their solution slot; a partial hand is a blind-mode hand with a wrong blind lock
 * (4B-5c), or a pre-4B-5c hand ended by a wrong lock with no shield left (its arrangement as it stands).
 */
function buildFinishResultV2({ puzzle, finalOrderIds, preShieldCorrectCount, elapsedMs, errors, correctLocks,
                               snapshotAtError2 = null, toolsUsed = [], won, errorLog = [] }) {
  const { solutionIds } = puzzle;
  const mode = puzzle.difficulty;
  const correctCount = finalOrderIds.filter((id, i) => id === solutionIds[i]).length;
  const orderAccuracy = computeOrderAccuracy(finalOrderIds, solutionIds);
  const t = elapsedMs / 1000;
  const k = preShieldCorrectCount;
  const hand = won ? { won: true, errors, k: Math.min(k, 4), t }
    : { won: false, errors, s: correctCount, p: orderAccuracy.correctPairs, l: correctLocks, t };
  const taxedTools = taxedToolCount(toolsUsed);
  const scored = computeFinalScoreV2({ ...hand, taxedTools }, mode, multiplierPct(puzzle.multiplier));
  const shadow = computeShadowScoreV1({ won, errors, k: Math.min(k, 4), t, snapshotAtError2 }, puzzle.mV1);
  const base = scored.base;
  let score;
  if (won && errors === 0) {
    score = { tier: "perfect-shield", basePoints: 880, orderAccuracyBonus: 0, preShieldBonus: 0, speedBonus: base - 880 };
  } else if (won) {
    const band = errors === 1 ? 790 : 700;
    score = { tier: `won-${errors}`, basePoints: band, orderAccuracyBonus: 0, preShieldBonus: 10 * hand.k,
              speedBonus: base - band - 10 * hand.k };
  } else {
    score = { tier: "partial", basePoints: 140 * hand.s, orderAccuracyBonus: 2 * hand.p, preShieldBonus: 15 * hand.l,
              speedBonus: base - 140 * hand.s - 2 * hand.p - 15 * hand.l };
  }
  score = { ...score, speedFactor: t <= 10 ? 1 : 60 / (t + 50), total: base };
  return {
    finalOrderIds, correctCount, orderAccuracy, elapsedMs, score,
    difficulty: mode, multiplier: puzzle.multiplier, baseScore: base, accuracy: null,
    maxMultiplier: puzzle.multiplier, effectiveMultiplier: scored.effShown, bonusThreshold: puzzle.bonusThreshold,
    finalScore: scored.final,
    scoringVersion: SCORING_VERSION, won, errors, shieldsBroken: scored.shieldsBroken,
    shieldsMax: SHIELDS_MAX[mode], kBeforeFirstError: k, correctLocks,
    secondShieldRuleApplied: scored.secondShieldRuleApplied, toolTaxPct: scored.toolTaxPct,
    effBeforeTax: scored.effBeforeTax, effPct: scored.effPct, shownPct: scored.shownPct,
    toolsUsed: structuredClone(toolsUsed), errorLog: structuredClone(errorLog),
    snapshotAtError2: snapshotAtError2 ? { ...snapshotAtError2 } : null,
    approxShown: shownValueTool(toolsUsed, "approx"), rangeShown: shownValueTool(toolsUsed, "range"),
    mV1: puzzle.mV1, shadowScoreV1: shadow.finalScore,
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
    ...(isV2Puzzle(puzzle) ? { errors: 0, errorLog: [], correctLocks: 0, snapshotAtError2: null, toolsUsed: [],
                               blindMode: false } : {}),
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
    ...(isV2Puzzle(state.puzzle) ? {
      errors: state.errors, correctLocks: state.correctLocks, snapshotAtError2: state.snapshotAtError2,
      toolsUsed: state.toolsUsed, errorLog: state.errorLog,
      won: slots.every((slot, i) => isLocked(slot) && slot.cardId === state.puzzle.solutionIds[i]),
    } : {}),
  });
}

/** Board snapshot { s, p, l, t } (cards in their slot, correct pairs, correct locks, seconds) at a moment. */
export function boardSnapshot(state, atMs) {
  const order = state.slots.map((slot) => slot.cardId);
  return {
    s: order.filter((id, i) => id === state.puzzle.solutionIds[i]).length,
    p: computeOrderAccuracy(order, state.puzzle.solutionIds).correctPairs,
    l: state.correctLocks,
    t: (atMs - state.startedAtMs) / 1000,
  };
}

/** Open (unlocked) slot indexes. */
const openSlots = (slots) => slots.map((slot, i) => (isLocked(slot) ? -1 : i)).filter((i) => i >= 0);

/**
 * The wrong blind locks of a fully locked blind-mode board, in lock order: the errorLog entries they add
 * ({ lockIndex, cardId, distance, direction, blind: true }; lockIndex = the card's blind lock in lockHistory).
 */
export function blindErrors(slots, lockHistory, solutionIds) {
  const out = [];
  lockHistory.forEach((entry, lockIndex) => {
    if (entry.type !== BLIND_LOCKED && entry.type !== `auto-${BLIND_LOCKED}`) return;
    const trueIndex = solutionIds.indexOf(entry.cardId);
    if (entry.slotIndex === trueIndex || slots[entry.slotIndex]?.cardId !== entry.cardId) return;
    out.push({ lockIndex, cardId: entry.cardId, distance: Math.abs(entry.slotIndex - trueIndex),
               direction: trueIndex < entry.slotIndex ? "up" : "down", blind: true });
  });
  return out;
}

/**
 * Blind-mode lock (Phase 4B-5c): the card locks "blind-locked" with no check and no feedback. When 5 cards are
 * locked, the 6th is blind-locked too and the hand is judged: every wrong blind lock is an error (errorLog
 * entries with blind: true; shieldsBroken stays SHIELDS_MAX). All right → won with errors = SHIELDS_MAX; else a
 * partial finish (s, p from the final board, ℓ = the correct locks made before blind mode). On Hard a partial
 * blind finish takes snapshotAtError2 here (the board at the end); Easy / Medium took it at the 2nd error.
 */
function lockSlotBlind(state, slotIndex, atMs) {
  const { cardId } = state.slots[slotIndex];
  const slots = state.slots.map((slot) => ({ ...slot }));
  slots[slotIndex].lockState = BLIND_LOCKED;
  const lockHistory = [...state.lockHistory, { type: BLIND_LOCKED, slotIndex, cardId, atMs }];
  const event = { type: BLIND_LOCKED, slotIndex, cardId };
  const open = openSlots(slots);
  if (open.length === 1) {                                     // 5 locked -> the 6th is blind-locked as well
    const auto = open[0];
    slots[auto].lockState = BLIND_LOCKED;
    lockHistory.push({ type: `auto-${BLIND_LOCKED}`, slotIndex: auto, cardId: slots[auto].cardId, atMs });
    event.autoLockedSlot = { slotIndex: auto, cardId: slots[auto].cardId, lockState: BLIND_LOCKED };
  }
  let next = { ...state, slots, lockHistory };
  if (slots.every(isLocked)) {
    const wrong = blindErrors(slots, lockHistory, state.puzzle.solutionIds);
    const errors = state.errors + wrong.length;
    const errorLog = [...state.errorLog, ...wrong];
    const snapshotAtError2 = state.snapshotAtError2 ?? (errors >= 2 ? boardSnapshot(next, atMs) : null);
    next = { ...next, errors, errorLog, snapshotAtError2, status: "finished", finishedAtMs: atMs };
    next.result = finishResult(next, slots, atMs);
    event.finished = true;
    event.blindWrong = wrong.length;
  }
  return { state: deepFreeze(next), event };
}

/**
 * v2 lock (Phase 4B-5, blind mode 4B-5c). A wrong lock adds an error: a shield breaks, the card bounces back and
 * the hint shows the distance (Easy also the direction of the true slot: "up" = towards slot 1). The error that
 * breaks the last shield (errors = SHIELDS_MAX) turns on blind mode (event.blindMode): from then on every lock
 * is a blind lock (lockSlotBlind). At the 2nd error the board is snapshotted (snapshotAtError2, every level). A
 * right lock always locks "locked-correct"; the 5th lock locks the 6th (won). Only a hand saved before 4B-5c that
 * kept playing after its last shield can still make a wrong lock with no shield left: it ends the hand (partial).
 */
function lockSlotV2(state, slotIndex, nowMs) {
  const { cardId } = state.slots[slotIndex];
  const p = state.puzzle;
  const atMs = Math.max(state.startedAtMs, nowMs);
  if (state.blindMode) return lockSlotBlind(state, slotIndex, atMs);
  const trueIndex = p.solutionIds.indexOf(cardId);
  const max = SHIELDS_MAX[p.difficulty];
  if (slotIndex !== trueIndex) {
    const errors = state.errors + 1;
    const distance = Math.abs(slotIndex - trueIndex);
    const severity = distance === 1 ? "yellow" : "red";
    const direction = trueIndex < slotIndex ? "up" : "down";
    const shown = SHIELD_DIRECTIONAL[p.difficulty] ? { direction } : {};
    const errorLog = [...state.errorLog, { lockIndex: state.lockHistory.length, cardId, distance, direction }];
    const snapshotAtError2 = errors === 2 ? boardSnapshot(state, atMs) : state.snapshotAtError2;
    const out = errors > max;                                  // only a pre-4B-5c hand gets here
    const blindMode = errors === max;
    const shieldsLeft = Math.max(0, max - errors);
    const shieldEvent = { cardId, attemptedSlot: slotIndex, distance, severity, atMs, errors, shieldsLeft, ...shown };
    const lockHistory = [...state.lockHistory, { type: out ? "out-of-shields" : "shield-broken", slotIndex, cardId, atMs }];
    let next = { ...state, errors, errorLog, snapshotAtError2, shieldIntact: false, shieldBreakCardId: cardId,
                 shieldEvent, lockHistory, blindMode };
    const event = { type: out ? "out-of-shields" : "shield-broken", slotIndex, cardId, distance, severity, errors,
                    shieldsLeft, ...shown, ...(blindMode ? { blindMode: true } : {}) };
    if (out) {
      next = { ...next, status: "finished", finishedAtMs: atMs, result: finishResult(next, next.slots, atMs) };
      event.finished = true;
    }
    return { state: deepFreeze(next), event };
  }
  const slots = state.slots.map((slot) => ({ ...slot }));
  slots[slotIndex].lockState = "locked-correct";
  const lockHistory = [...state.lockHistory, { type: "locked-correct", slotIndex, cardId, atMs }];
  const preShieldCorrectCount = state.preShieldCorrectCount + (state.errors === 0 ? 1 : 0);
  const correctLocks = state.correctLocks + 1;
  const event = { type: "locked-correct", slotIndex, cardId };
  const open = openSlots(slots);
  if (open.length === 1) {                                     // 5th lock -> the 6th (necessarily right) locks itself
    const auto = open[0];
    slots[auto].lockState = "locked-correct";
    lockHistory.push({ type: "auto-locked-correct", slotIndex: auto, cardId: slots[auto].cardId, atMs });
    event.autoLockedSlot = { slotIndex: auto, cardId: slots[auto].cardId, lockState: "locked-correct" };
  }
  let next = { ...state, slots, lockHistory, preShieldCorrectCount, correctLocks };
  if (slots.every(isLocked)) {
    next = { ...next, status: "finished", finishedAtMs: atMs, result: finishResult(next, slots, atMs) };
    event.finished = true;
  }
  return { state: deepFreeze(next), event };
}

/**
 * Use a tactical tool (Phase 4B-5, v2 games only): { type: "exact"|"approx"|"range"|"compare", targets }.
 * Returns { state, event }: event.type "tool" with the toolsUsed entry, or "noop" with a reason (wrong level
 * tool, already used, a locked target, two locked cards, …). The clock never stops; the result stays in
 * toolsUsed until the hand ends. The value tools read the puzzle's valueReveals (computed by the loader).
 */
export function useGameTool(state, { type, targets } = {}, nowMs) {
  const p = state?.puzzle;
  if (state?.status !== "playing" || !isV2Puzzle(p) || !Number.isFinite(nowMs)) {
    return { state, event: { type: "noop", reason: "not-playing" } };
  }
  const lockedIds = state.slots.filter(isLocked).map((slot) => slot.cardId);
  const check = checkToolUse({ mode: p.difficulty, type, targets, toolsUsed: state.toolsUsed, lockedIds,
                               cardIds: p.solutionIds });
  if (!check.ok) return { state, event: { type: "noop", reason: check.reason } };
  let result;
  if (type === "compare") {
    result = compareCards(p.cardsById[targets[0]], p.cardsById[targets[1]], p.direction);
  } else {
    const reveal = p.valueReveals?.[targets[0]];
    if (!reveal || reveal.type !== type) return { state, event: { type: "noop", reason: "no-reveal" } };
    result = structuredClone(reveal);
  }
  const atMs = Math.max(state.startedAtMs, nowMs);
  const entry = { type, targets: [...targets], result, taxPct: TOOL_TAX_PCT[p.difficulty], refunded: false,
                  usedAtSec: Math.round((atMs - state.startedAtMs) / 100) / 10 };
  return { state: deepFreeze({ ...state, toolsUsed: [...state.toolsUsed, entry] }), event: { type: "tool", entry } };
}

/** What the tools of a v2 game look like now: the value tool, its tax, and which ones are used. */
export function toolStatus(state) {
  const p = state?.puzzle;
  if (!isV2Puzzle(p)) return null;
  const used = state.toolsUsed ?? [];
  return {
    value: VALUE_TOOL[p.difficulty], taxPct: TOOL_TAX_PCT[p.difficulty],
    valueUsed: used.some((tool) => tool.type !== "compare"), compareUsed: used.some((tool) => tool.type === "compare"),
    used: structuredClone(used),
  };
}

/**
 * Lock one slot. Returns { state, event } for the UI layer.
 * event.type: "noop" | "locked-correct" | "shield-broken" | "locked-neutral" (v1) | "blind-locked" (v2 blind
 * mode, 4B-5c: no feedback; at the end event.blindWrong) | "out-of-shields" (a pre-4B-5c v2 hand only: the hand
 * ends). v2 shield events carry errors, shieldsLeft, on Easy direction ("up"/"down") and, for the last shield,
 * blindMode: true.
 * When exactly 5 slots are locked afterwards, the 6th is locked automatically (event.autoLockedSlot)
 * and the game finishes (event.finished = true).
 */
export function lockSlot(state, slotIndex, nowMs) {
  if (state.status !== "playing" || !validIndex(slotIndex) || isLocked(state.slots[slotIndex])
      || !Number.isFinite(nowMs)) {
    return { state, event: { type: "noop" } };
  }
  if (isV2Puzzle(state.puzzle)) return lockSlotV2(state, slotIndex, nowMs);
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

/** The v2 score and record fields of a finished view (taken from the engine's own result). */
const v2ResultFields = (r) => ({
  baseScore: r.baseScore, accuracy: null, maxMultiplier: r.maxMultiplier, effectiveMultiplier: r.effectiveMultiplier,
  finalScore: r.finalScore, won: r.won, shieldsBroken: r.shieldsBroken, kBeforeFirstError: r.kBeforeFirstError,
  correctLocks: r.correctLocks,
  secondShieldRuleApplied: r.secondShieldRuleApplied, toolTaxPct: r.toolTaxPct, effBeforeTax: r.effBeforeTax,
  toolsUsed: r.toolsUsed, errorLog: r.errorLog, snapshotAtError2: r.snapshotAtError2, mV1: r.mV1,
  shadowScoreV1: r.shadowScoreV1, approxShown: r.approxShown, rangeShown: r.rangeShown,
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
    scoringVersion: isV2Puzzle(p) ? SCORING_VERSION : LEGACY_SCORING_VERSION,
    ...(isV2Puzzle(p) ? {
      errors: state.errors, shieldsMax: p.shieldsMax, shieldsLeft: Math.max(0, p.shieldsMax - state.errors),
      directional: SHIELD_DIRECTIONAL[p.difficulty], tools: toolStatus(state), blindMode: Boolean(state.blindMode),
      blindLockedCount: state.slots.filter((slot) => slot.lockState === BLIND_LOCKED).length,
    } : {}),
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
    ...(isV2Puzzle(p) ? v2ResultFields(state.result) : scoreFields(puzzleFinalScore(p, state.result.score.total))),
    slots: state.slots.map((slot, slotIndex) => ({ slotIndex, lockState: slot.lockState, ...reveal(slot.cardId) })),
    actualOrder: p.solutionIds.map((cardId) => reveal(cardId)),
  };
  view.shareText = formatShareCard(view);
  return view;
}
