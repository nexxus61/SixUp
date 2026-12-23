// SixUp — local saves (game progress, result history, theme, anonymous sync key).
// Storage is injected (default: window.localStorage; tests pass an in-memory store). Every access is
// wrapped in try/catch: when storage is blocked (e.g. Safari private mode) the app keeps working with an
// in-memory fallback, it just does not remember anything after a reload.
// A saved game is validated field by field on load; a finished game's result is recomputed with the engine
// instead of being trusted, so a broken or edited save can neither crash the app nor change a score.
// Phase 4B-3: a game started with a difficulty level keeps that level and its multiplier locked in its save
// (`difficulty: { mode, multiplier, difficultyStars }`); the final score is always recomputed from them.
// Phase 4B-3e: Easy, Medium and Hard can each be played once per day, so every level has its own save
// (`game:<mode>:<day>:<level>`); a save of the old one-game-per-day key (`game:<mode>:<day>`) is still read
// as the game of its level (or as the classic game) and moves to the level key on its next save. The snapshot
// also locks the accuracy brake (`bonusThreshold`, 400) and the draw (`drawVersion`, 2 = 18 different cards);
// a snapshot without them is a game from before 4B-3e: no brake, and its old independent hand.
// Phase 4B-5: the snapshot also locks `scoringVersion` (2 = shields per level and tactical tools); a snapshot
// without it is a v1 game and keeps the v1 rules. A v2 save stores errors, errorLog, correctLocks,
// snapshotAtError2 and toolsUsed; on load they are checked against a replay of the lock history and the tools'
// results are recomputed from the puzzle (never trusted). Summaries and history entries carry the v2 record
// fields (scoringVersion, errors, shieldsBroken, kBeforeFirstError, toolTaxPct, effBeforeTax, toolsUsed,
// approxShown, rangeShown, snapshotAtError2, mV1, shadowScoreV1); the final score and both multipliers are always
// recomputed with recomputeRecordScore(), so a result stored before v2.9.0 (a 2nd broken shield then took the bonus
// away; its old secondShieldRuleApplied field is dropped here) reads with today's score everywhere, with no migration.
// Phase 4B-5c (Blind Lock): a v2 save also stores blindMode; a hand in blind mode is rebuilt from its lock
// history ("blind-locked" / "auto-blind-locked" entries, checked against the final slots) and a finished blind
// hand is judged again by the engine. A v2 hand saved before 4B-5c that kept locking after its last shield
// (locked-correct / out-of-shields entries after it) is restored under its old rule.
// Phase 4C-1: cloudStorage() is the bridge for the optional cloud sync (src/cloud/sync.js): its session, upload
// queue and upload owners live next to the saves under "sixup:v1:cloud:*"; results pulled from the cloud come back
// through recordDailyResult(), so they are validated and rescored like any local entry.
// Launch epoch (2026-12-21 = Day #1): saves and Stats are keyed by day number, and a day number names a date only
// under one calendar epoch. adoptEpoch() keeps an epoch marker ("sixup:v1:epoch"); when it differs from the
// engine's EPOCH_UTC (data from the pre-launch test calendar, whose #1–#6 were 2026-12-15 … 2026-12-20), every game
// save, the Stats history and the cloud upload queue / owners are removed once, so no stale #N result can stand in
// for a launch day. Theme, language, difficulty, sync key, the cloud session and the Sandbox state are kept.
// v2.8.0 (cross-device progress, src/cloud/hydration.js): the results of the signed-in account that this device does
// not have (or has with another score) live in their own record, "sixup:v1:cloud:runs" = { userId, runs }, and are
// merged in only when read, only while that user's session is on this device. The device's own history and saves are
// never overwritten, so card orders stay; the account's recorded result is the official one of its day and level.
//   * getHistory() / getHistoryEntry() / getDaySummary() / getGameSummary() are the merged view (Stats, Archive,
//     briefing); getDeviceHistory() is only what was played here (the cloud upload reads this one).
//   * A daily level with a recorded result but no finished save is "finished" with summaryOnly: true; a finished save
//     whose score is not the recorded one reports the recorded score with officialDiffers: true.
//   * "sixup:v1:cloud:stash": the results another account played on this device, set aside with their saves while a
//     different account is signed in (stashResults) and put back when it returns (restoreStash).

import {
  BLIND_LOCKED, blindErrors, EPOCH_UTC, buildFinishResult, checkToolUse, compareCards, computeOrderAccuracy, computeFinalScore, DIFFICULTY_LEVELS, DRAW_VERSION, generateSyncKey,
  hashSeed, isValidBonusThreshold, isValidMultiplier, isV2Puzzle, LEGACY_DRAW_VERSION, LEGACY_SCORING_VERSION,
  MAX_ERRORS, normalizeSyncKey, recomputeRecordScore, SCORING_VERSION, SHIELD_DIRECTIONAL, SHIELDS_MAX, TOOL_TAX_PCT,
} from "../engine/index.js";
import { pickDayBest } from "../utils/dayBest.js";

export const STORAGE_VERSION = 1;
export const STORAGE_PREFIX = `sixup:v${STORAGE_VERSION}:`;
export const KEYS = Object.freeze({
  theme: `${STORAGE_PREFIX}theme`,
  syncKey: `${STORAGE_PREFIX}syncKey`,
  gamePrefix: `${STORAGE_PREFIX}game:`,
  history: `${STORAGE_PREFIX}history`,
  difficulty: `${STORAGE_PREFIX}difficulty`,
  /** The calendar epoch (Day #1) the saved day numbers belong to. */
  epoch: `${STORAGE_PREFIX}epoch`,
  /** v2.8.0: the signed-in account's cloud results, the results set aside per account, and the cloud session. */
  cloudRuns: `${STORAGE_PREFIX}cloud:runs`,
  cloudStash: `${STORAGE_PREFIX}cloud:stash`,
  cloudSession: `${STORAGE_PREFIX}cloud:session`,
  /** One level's save (4B-3e); without a level: the old one-game-per-day key (classic and pre-4B-3e saves). */
  game: (mode, dayNumber, level = null) => `${STORAGE_PREFIX}game:${mode}:${dayNumber}${level ? `:${level}` : ""}`,
});
/** The slot of a classic game (no level): the old one-game-per-day key. */
export const CLASSIC_SLOT = "classic";
const SLOTS = [...DIFFICULTY_LEVELS, CLASSIC_SLOT];
const GAME_KEY = /^sixup:v\d+:game:(daily|archive):(\d+)(?::(easy|medium|hard))?$/;
export const THEMES = Object.freeze(["system", "dark", "light"]);
/** Difficulty picked on the briefing when the player has never chosen one. */
export const DEFAULT_DIFFICULTY = "medium";
const MODES = new Set(["daily", "archive"]);
const LOCK_STATES = new Set(["unlocked", "locked-correct", "locked-neutral"]);
const TOOL_TYPES = new Set(["exact", "approx", "range", "compare"]);
const V2_LOCK_STATES = new Set(["unlocked", "locked-correct", BLIND_LOCKED]);
const SLOT_COUNT = 6;
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

// ---------------------------------------------------------------------------
// Storage backends
// ---------------------------------------------------------------------------
/** A small Storage-compatible object kept in memory (tests, or when localStorage is blocked). */
export function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial).map(([k, v]) => [k, String(v)]));
  return {
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); },
  };
}

function globalLocalStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;                               // access itself can throw (SecurityError)
  }
}

function works(storage) {
  if (!storage) return false;
  try {
    const probe = `${STORAGE_PREFIX}probe`;
    storage.setItem(probe, "1");
    storage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

// ---------------------------------------------------------------------------
// Game (de)serialisation — pure, exported for tests
// ---------------------------------------------------------------------------
/** Fingerprint of the dealt puzzle, so a save never resumes on different cards. */
export function puzzleFingerprint(puzzle) {
  return hashSeed([puzzle.categoryId, puzzle.direction, puzzle.solutionIds.join(","),
                   puzzle.initialOrderIds.join(",")].join("|"));
}

/**
 * The locked difficulty of a puzzle: { mode, multiplier, difficultyStars, bonusThreshold, drawVersion }, or null
 * for a classic puzzle. (`mode` here is the difficulty level; the game's own `mode` stays "daily" / "archive";
 * `multiplier` is the level's maximum multiplier.) A puzzle from before 4B-3e keeps its snapshot without the
 * brake and the draw version, exactly as it was saved.
 */
export function difficultySnapshot(puzzle) {
  const level = puzzle?.difficulty ?? null;
  if (!DIFFICULTY_LEVELS.includes(level) || !isValidMultiplier(puzzle.multiplier, level)) return null;
  const stars = puzzle.difficultyStars;
  const snapshot = { mode: level, multiplier: puzzle.multiplier, difficultyStars: isInt(stars, 1, 5) ? stars : null };
  if (isValidBonusThreshold(puzzle.bonusThreshold)) snapshot.bonusThreshold = puzzle.bonusThreshold;
  if (puzzle.drawVersion === DRAW_VERSION) snapshot.drawVersion = DRAW_VERSION;
  if (puzzle.scoringVersion === SCORING_VERSION) snapshot.scoringVersion = SCORING_VERSION;
  return snapshot;
}

/**
 * A saved difficulty snapshot, validated: { difficulty, multiplier, difficultyStars, bonusThreshold,
 * drawVersion }, or null when it is present but broken. A classic save (no snapshot) is difficulty null,
 * multiplier 1, bonusThreshold null and drawVersion null. A snapshot without bonusThreshold / drawVersion is a
 * game from before 4B-3e: bonusThreshold null (no brake) and drawVersion 1 (its old independent hand).
 */
export function cleanDifficulty(saved) {
  if (saved === undefined || saved === null) {
    return { difficulty: null, multiplier: 1, difficultyStars: null, bonusThreshold: null, drawVersion: null,
             scoringVersion: LEGACY_SCORING_VERSION };
  }
  if (!isObject(saved) || !DIFFICULTY_LEVELS.includes(saved.mode) || !isValidMultiplier(saved.multiplier, saved.mode)) {
    return null;
  }
  const threshold = saved.bonusThreshold ?? null;
  if (threshold !== null && !isValidBonusThreshold(threshold)) return null;
  const drawVersion = saved.drawVersion ?? LEGACY_DRAW_VERSION;
  if (drawVersion !== LEGACY_DRAW_VERSION && drawVersion !== DRAW_VERSION) return null;
  const scoringVersion = saved.scoringVersion ?? LEGACY_SCORING_VERSION;
  if (scoringVersion !== LEGACY_SCORING_VERSION && scoringVersion !== SCORING_VERSION) return null;
  if (scoringVersion === SCORING_VERSION && threshold === null) return null;
  return { difficulty: saved.mode, multiplier: saved.multiplier,
           difficultyStars: isInt(saved.difficultyStars, 1, 5) ? saved.difficultyStars : null,
           bonusThreshold: threshold, drawVersion, scoringVersion };
}

/** Keys numbered by day under the calendar epoch: the Stats history, the cloud upload queue / owners and results. */
const EPOCH_BOUND_KEYS = Object.freeze([KEYS.history, `${STORAGE_PREFIX}cloud:queue`, `${STORAGE_PREFIX}cloud:owners`,
  KEYS.cloudRuns, KEYS.cloudStash]);

/** Two cleaned snapshots lock the same game: level, maximum multiplier, brake and draw. */
const sameLock = (a, b) => Boolean(a) && Boolean(b) && a.difficulty === b.difficulty && a.multiplier === b.multiplier
  && a.bonusThreshold === b.bonusThreshold && a.drawVersion === b.drawVersion && a.scoringVersion === b.scoringVersion;

/** The engine state without its puzzle (the puzzle is rebuilt from the data files on load). */
export function serializeGameState(state) {
  return {
    mode: state.mode,
    difficulty: difficultySnapshot(state.puzzle),
    slots: state.slots.map((s) => ({ cardId: s.cardId, lockState: s.lockState })),
    shieldIntact: state.shieldIntact,
    preShieldCorrectCount: state.preShieldCorrectCount,
    shieldEvent: state.shieldEvent ? { ...state.shieldEvent } : null,
    shieldBreakCardId: state.shieldBreakCardId,
    status: state.status,
    startedAtMs: state.startedAtMs,
    finishedAtMs: state.finishedAtMs,
    lockHistory: state.lockHistory.map((entry) => ({ ...entry })),
    ...(isV2Puzzle(state.puzzle) ? {
      errors: state.errors, errorLog: state.errorLog.map((e) => ({ ...e })), correctLocks: state.correctLocks,
      snapshotAtError2: state.snapshotAtError2 ? { ...state.snapshotAtError2 } : null,
      toolsUsed: state.toolsUsed.map((tool) => ({ type: tool.type, targets: [...tool.targets], usedAtSec: tool.usedAtSec })),
      blindMode: Boolean(state.blindMode),
    } : {}),
  };
}


/** Validate a warning badge against a state; returns a clean badge or null. */
export function restoreWarningBadge(badge, state) {
  if (!isObject(badge) || state?.status !== "playing") return null;
  const { cardId, slotIndex, severity, distance } = badge;
  if (!isInt(slotIndex, 0, SLOT_COUNT - 1) || !isInt(distance, 1, SLOT_COUNT - 1)) return null;
  if (severity !== (distance === 1 ? "yellow" : "red")) return null;
  const slot = state.slots[slotIndex];
  if (slot?.cardId !== cardId || slot.lockState !== "unlocked") return null;
  return { cardId, slotIndex, severity, distance };
}

/**
 * Rebuild an engine state from a saved object, or return null when anything is missing or inconsistent.
 * @param {object} saved serializeGameState(...) output (parsed JSON)
 * @param {object} puzzle createPuzzle(...) of the same day
 */
export function restoreGameState(saved, puzzle) {
  if (!isObject(saved) || !puzzle) return null;
  if (isV2Puzzle(puzzle)) return restoreGameStateV2(saved, puzzle);
  const { mode, slots, shieldIntact, preShieldCorrectCount, shieldEvent, shieldBreakCardId, status,
          startedAtMs, finishedAtMs, lockHistory } = saved;
  const solution = puzzle.solutionIds;
  if (!MODES.has(mode) || typeof shieldIntact !== "boolean" || !Number.isFinite(startedAtMs)) return null;
  // The locked level and multiplier must be the ones the puzzle was rebuilt with.
  if (!sameLock(cleanDifficulty(saved.difficulty), cleanDifficulty(difficultySnapshot(puzzle)))) return null;
  if (status !== "playing" && status !== "finished") return null;
  if (!Array.isArray(slots) || slots.length !== SLOT_COUNT || !Array.isArray(lockHistory)) return null;
  if (!lockHistory.every((e) => isObject(e) && typeof e.type === "string")) return null;
  const ids = slots.map((s) => (isObject(s) ? s.cardId : undefined));
  if ([...ids].sort().join("\u0000") !== [...solution].sort().join("\u0000")) return null;
  if (!slots.every((s) => LOCK_STATES.has(s.lockState))) return null;

  let lockedCorrect = 0;
  for (let i = 0; i < SLOT_COUNT; i += 1) {
    const { cardId, lockState } = slots[i];
    if (lockState === "locked-correct") {
      if (cardId !== solution[i]) return null;                 // only right cards can lock "correct"
      lockedCorrect += 1;
    }
    if (lockState === "locked-neutral" && shieldIntact) return null;
  }
  const allLocked = slots.every((s) => s.lockState !== "unlocked");
  if (allLocked !== (status === "finished")) return null;
  if (!isInt(preShieldCorrectCount, 0, 5)) return null;
  const expectedG0 = shieldIntact && status === "finished" ? 5 : lockedCorrect;   // the auto-lock is not a G0
  if (preShieldCorrectCount !== expectedG0) return null;
  if (shieldIntact) {
    if (shieldEvent !== null || shieldBreakCardId !== null) return null;
  } else {
    if (!ids.includes(shieldBreakCardId) || !isObject(shieldEvent) || shieldEvent.cardId !== shieldBreakCardId) {
      return null;
    }
    if (!isInt(shieldEvent.attemptedSlot, 0, SLOT_COUNT - 1) || !isInt(shieldEvent.distance, 1, SLOT_COUNT - 1)
        || shieldEvent.severity !== (shieldEvent.distance === 1 ? "yellow" : "red")) {
      return null;
    }
  }

  let result = null;
  if (status === "finished") {
    if (!Number.isFinite(finishedAtMs) || finishedAtMs < startedAtMs) return null;
    try {
      result = buildFinishResult({ puzzle, finalOrderIds: [...ids], shieldIntact, preShieldCorrectCount,
                                   elapsedMs: finishedAtMs - startedAtMs });
    } catch {
      return null;                                              // impossible combination (edited save)
    }
  } else if (finishedAtMs !== null) {
    return null;
  }

  return deepFreeze({
    puzzle: structuredClone(puzzle),
    mode,
    isLeaderboardEligible: mode === "daily",
    slots: slots.map((s) => ({ cardId: s.cardId, lockState: s.lockState })),
    shieldIntact,
    preShieldCorrectCount,
    shieldEvent: shieldEvent ? { ...shieldEvent } : null,
    shieldBreakCardId,
    status,
    startedAtMs,
    finishedAtMs: status === "finished" ? finishedAtMs : null,
    lockHistory: lockHistory.map((e) => ({ ...e })),
    result,
  });
}


/**
 * A v2 save (Phase 4B-5), rebuilt by replaying its lock history against the puzzle: every lock entry must be
 * what the engine would have done with that card in that slot (a wrong card is an error, a right one locks), and
 * errors, errorLog, correctLocks and G₀ must match the replay. snapshotAtError2 is present exactly from the 2nd
 * error on, with s / p / t in range and ℓ as replayed. Tools are re-checked in order (level tool, once each,
 * targets) and their results recomputed from the puzzle; the saved results are never read.
 * Phase 4B-5c: the shield error that reaches SHIELDS_MAX turns blind mode on; the blind locks that follow must sit
 * in their final slots as "blind-locked", and a fully locked blind hand is judged like the engine does (its
 * wrong blind locks are errors; on Hard a partial one has the board at the end as snapshotAtError2). A history
 * that keeps checking locks after the last shield (pre-4B-5c) is replayed under its old rule instead.
 */
function restoreGameStateV2(saved, puzzle) {
  const { mode, slots, status, startedAtMs, finishedAtMs, lockHistory, errors, errorLog, correctLocks,
          snapshotAtError2, toolsUsed } = saved;
  const solution = puzzle.solutionIds;
  const level = puzzle.difficulty;
  const max = SHIELDS_MAX[level];
  if (!MODES.has(mode) || !Number.isFinite(startedAtMs)) return null;
  if (!sameLock(cleanDifficulty(saved.difficulty), cleanDifficulty(difficultySnapshot(puzzle)))) return null;
  if (status !== "playing" && status !== "finished") return null;
  if (!Array.isArray(slots) || slots.length !== SLOT_COUNT || !Array.isArray(lockHistory)) return null;
  if (!Array.isArray(errorLog) || !Array.isArray(toolsUsed)) return null;
  if (saved.blindMode !== undefined && typeof saved.blindMode !== "boolean") return null;
  const ids = slots.map((s) => (isObject(s) ? s.cardId : undefined));
  if ([...ids].sort().join("\u0000") !== [...solution].sort().join("\u0000")) return null;
  if (!slots.every((s) => V2_LOCK_STATES.has(s.lockState))) return null;
  for (let i = 0; i < SLOT_COUNT; i += 1) {
    if (slots[i].lockState === "locked-correct" && slots[i].cardId !== solution[i]) return null;
  }
  // replay the lock history
  let replayErrors = 0;
  let k = 0;
  let l = 0;
  let lastWrong = null;
  let blind = false;                                            // 4B-5c blind mode
  let blindLocks = 0;
  const replayLog = [];
  const locked = new Set();
  const lockedSlots = new Set();
  /** A pre-4B-5c hand went on checking locks after its last shield: no blind mode for it. */
  const leaveBlind = () => {
    if (!blind) return true;
    if (blindLocks > 0) return false;
    blind = false;
    return true;
  };
  for (const [index, entry] of lockHistory.entries()) {
    if (!isObject(entry) || !isInt(entry.slotIndex, 0, SLOT_COUNT - 1) || !solution.includes(entry.cardId)
        || !Number.isFinite(entry.atMs)) return null;
    const trueIndex = solution.indexOf(entry.cardId);
    if (entry.type === "locked-correct" || entry.type === "auto-locked-correct") {
      if (!leaveBlind()) return null;
      if (entry.slotIndex !== trueIndex || locked.has(entry.cardId)) return null;
      locked.add(entry.cardId);
      lockedSlots.add(entry.slotIndex);
      if (entry.type === "locked-correct") {
        l += 1;
        if (replayErrors === 0) k += 1;
      } else if (locked.size !== SLOT_COUNT) return null;
    } else if (entry.type === "shield-broken" || entry.type === "out-of-shields") {
      if (!leaveBlind()) return null;
      if (entry.slotIndex === trueIndex || locked.has(entry.cardId)) return null;
      const legacy = replayErrors >= max;                       // only a pre-4B-5c hand errs with no shield left
      replayErrors += 1;
      const out = replayErrors > max;
      if (out !== (entry.type === "out-of-shields") || (out && index !== lockHistory.length - 1)) return null;
      if (!legacy && replayErrors === max) blind = true;
      const distance = Math.abs(entry.slotIndex - trueIndex);
      replayLog.push({ lockIndex: index, cardId: entry.cardId, distance,
                       direction: trueIndex < entry.slotIndex ? "up" : "down" });
      lastWrong = { entry, distance };
    } else if (entry.type === BLIND_LOCKED || entry.type === `auto-${BLIND_LOCKED}`) {
      // a blind lock never moves: its card is still in that slot, blind-locked
      if (!blind || locked.has(entry.cardId) || lockedSlots.has(entry.slotIndex)) return null;
      const slot = slots[entry.slotIndex];
      if (slot.cardId !== entry.cardId || slot.lockState !== BLIND_LOCKED) return null;
      locked.add(entry.cardId);
      lockedSlots.add(entry.slotIndex);
      blindLocks += 1;
      const auto = entry.type !== BLIND_LOCKED;
      if (auto !== (locked.size === SLOT_COUNT) || (auto && index !== lockHistory.length - 1)) return null;
    } else {
      return null;
    }
  }
  if (saved.blindMode !== undefined && saved.blindMode !== blind) return null;
  const allLocked = locked.size === SLOT_COUNT;
  if (slots.filter((s) => s.lockState !== "unlocked").length !== locked.size) return null;
  if (slots.filter((s) => s.lockState === BLIND_LOCKED).length !== blindLocks) return null;
  // a finished blind hand is judged now: its wrong blind locks are errors too
  const wrongBlind = blind && allLocked ? blindErrors(slots, lockHistory, solution) : [];
  const finalErrors = replayErrors + wrongBlind.length;
  const finalLog = [...replayLog, ...wrongBlind];
  const won = allLocked && wrongBlind.length === 0;
  const outOfShields = replayErrors > max;
  if ((status === "finished") !== (allLocked || outOfShields)) return null;
  if (errors !== finalErrors || correctLocks !== l || saved.preShieldCorrectCount !== k) return null;
  if (finalErrors > MAX_ERRORS[level]) return null;
  if (JSON.stringify(errorLog) !== JSON.stringify(finalLog)) return null;
  // snapshot at the 2nd error (on Hard a blind partial's board at the end)
  let snapshot = null;
  if (finalErrors >= 2) {
    if (!isObject(snapshotAtError2)) return null;
    const { s, p, l: snapL, t } = snapshotAtError2;
    if (replayErrors >= 2) {
      const second = lockHistory[replayLog[1].lockIndex];
      const locksBefore = lockHistory.slice(0, replayLog[1].lockIndex).filter((e) => e.type === "locked-correct").length;
      if (!isInt(s, snapL, 4) || !isInt(p, 0, 14) || snapL !== locksBefore || !Number.isFinite(t)
          || Math.abs(t - (second.atMs - startedAtMs) / 1000) > 1e-6) return null;
    } else {
      const end = lockHistory[lockHistory.length - 1];
      const s2 = ids.filter((id, i) => id === solution[i]).length;
      const p2 = computeOrderAccuracy(ids, solution).correctPairs;
      if (s !== s2 || p !== p2 || snapL !== l || !Number.isFinite(t)
          || Math.abs(t - (end.atMs - startedAtMs) / 1000) > 1e-6) return null;
    }
    snapshot = { s, p, l: snapL, t };
  } else if (snapshotAtError2 !== null && snapshotAtError2 !== undefined) {
    return null;
  }
  // tools, re-checked in order and recomputed from the puzzle
  const tools = [];
  for (const tool of toolsUsed) {
    if (!isObject(tool) || !TOOL_TYPES.has(tool.type) || !Array.isArray(tool.targets)
        || !Number.isFinite(tool.usedAtSec) || tool.usedAtSec < 0) return null;
    const check = checkToolUse({ mode: level, type: tool.type, targets: tool.targets, toolsUsed: tools,
                                 cardIds: solution });
    if (!check.ok) return null;
    const result = tool.type === "compare"
      ? compareCards(puzzle.cardsById[tool.targets[0]], puzzle.cardsById[tool.targets[1]], puzzle.direction)
      : puzzle.valueReveals?.[tool.targets[0]];
    if (!result || (tool.type !== "compare" && result.type !== tool.type)) return null;
    tools.push({ type: tool.type, targets: [...tool.targets], result: structuredClone(result),
                 taxPct: TOOL_TAX_PCT[level], refunded: false, usedAtSec: tool.usedAtSec });
  }
  // the last shield event, as the engine shows it
  let shieldEvent = null;
  if (lastWrong) {
    const { entry, distance } = lastWrong;
    const trueIndex = solution.indexOf(entry.cardId);
    shieldEvent = { cardId: entry.cardId, attemptedSlot: entry.slotIndex, distance,
                    severity: distance === 1 ? "yellow" : "red", atMs: entry.atMs, errors: replayErrors,
                    shieldsLeft: Math.max(0, max - replayErrors),
                    ...(SHIELD_DIRECTIONAL[level] ? { direction: trueIndex < entry.slotIndex ? "up" : "down" } : {}) };
  }
  const base = {
    puzzle: structuredClone(puzzle), mode, isLeaderboardEligible: mode === "daily",
    slots: slots.map((s) => ({ cardId: s.cardId, lockState: s.lockState })),
    shieldIntact: replayErrors === 0, preShieldCorrectCount: k, shieldEvent,
    shieldBreakCardId: lastWrong ? lastWrong.entry.cardId : null, status, startedAtMs,
    finishedAtMs: null, lockHistory: lockHistory.map((e) => ({ ...e })), result: null,
    errors: finalErrors, errorLog: finalLog, correctLocks: l, snapshotAtError2: snapshot, toolsUsed: tools,
    blindMode: blind,
  };
  if (status === "finished") {
    if (!Number.isFinite(finishedAtMs) || finishedAtMs < startedAtMs) return null;
    try {
      base.result = buildFinishResult({
        puzzle, finalOrderIds: [...ids], shieldIntact: replayErrors === 0, preShieldCorrectCount: k,
        elapsedMs: finishedAtMs - startedAtMs, errors: finalErrors, correctLocks: l, snapshotAtError2: snapshot,
        toolsUsed: tools, errorLog: finalLog, won,
      });
    } catch {
      return null;
    }
    base.finishedAtMs = finishedAtMs;
  } else if (finishedAtMs !== null) {
    return null;
  }
  return deepFreeze(base);
}

/** A save's difficulty snapshot equals the one of the rebuilt puzzle (classic = no snapshot). */
function sameDifficulty(saved, puzzle) {
  return sameLock(cleanDifficulty(saved), cleanDifficulty(difficultySnapshot(puzzle)));
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------
/**
 * Score summary of a finished state (stored next to a finished save; never the answer).
 * score = baseScore (System 2 + 2·P, 0..1000); multiplier = maxMultiplier (the level's maximum);
 * accuracy, effectiveMultiplier and finalScore follow from them and bonusThreshold (docs/game-rules.md §7).
 */
export function summarizeFinishedState(state) {
  if (state?.status !== "finished" || !state.result) return null;
  if (state.result.scoringVersion === SCORING_VERSION) return summarizeV2(state);
  const locked = cleanDifficulty(difficultySnapshot(state.puzzle));
  const final = computeFinalScore(state.result.score.total, locked.multiplier, { bonusThreshold: locked.bonusThreshold });
  return {
    score: final.baseScore, baseScore: final.baseScore, accuracy: final.accuracy,
    maxMultiplier: final.maxMultiplier, multiplier: final.maxMultiplier, effectiveMultiplier: final.effectiveMultiplier,
    finalScore: final.finalScore, bonusThreshold: final.bonusThreshold,
    difficulty: locked.difficulty, difficultyStars: locked.difficultyStars,
    shieldIntact: state.shieldIntact,
    correctCount: state.result.correctCount, elapsedMs: state.result.elapsedMs,
  };
}


/** The v2 record fields of a finished v2 game (Phase 4B-5 save schema), next to the 4B-3e score fields. */
function summarizeV2(state) {
  const r = state.result;
  const locked = cleanDifficulty(difficultySnapshot(state.puzzle));
  return {
    score: r.baseScore, baseScore: r.baseScore, accuracy: null, maxMultiplier: r.maxMultiplier,
    multiplier: r.maxMultiplier, effectiveMultiplier: r.effectiveMultiplier, finalScore: r.finalScore,
    bonusThreshold: r.bonusThreshold, difficulty: locked.difficulty, difficultyStars: locked.difficultyStars,
    shieldIntact: state.shieldIntact, correctCount: r.correctCount, elapsedMs: r.elapsedMs,
    scoringVersion: SCORING_VERSION, errors: r.errors, shieldsBroken: r.shieldsBroken,
    kBeforeFirstError: r.kBeforeFirstError, errorLog: structuredClone(r.errorLog),
    toolsUsed: r.toolsUsed.map((tool) => ({ type: tool.type, targets: [...tool.targets], result: structuredClone(tool.result),
                                            taxPct: tool.taxPct, refunded: tool.refunded, usedAtSec: tool.usedAtSec })),
    toolTaxPct: r.toolTaxPct, effBeforeTax: r.effBeforeTax,
    approxShown: r.approxShown, rangeShown: r.rangeShown, snapshotAtError2: r.snapshotAtError2,
    mV1: r.mV1, shadowScoreV1: r.shadowScoreV1,
  };
}

/**
 * The v2 fields of a stored summary, validated (or null when broken). The final score, the shown multiplier and the
 * multiplier before the tool tax are recomputed (recomputeRecordScore), never read from the stored entry; the other
 * record fields are kept as stored when well-formed.
 */
function cleanV2Fields(summary, level, multiplier) {
  const { errors, toolTaxPct } = summary;
  if (!DIFFICULTY_LEVELS.includes(level) || !isInt(errors, 0, MAX_ERRORS[level])) return null;
  if (!Number.isInteger(toolTaxPct)) return null;           // a 4B-5 tax (3 / 8 / 12 per tool) is rescored below
  let scored;
  try {
    scored = recomputeRecordScore({ scoringVersion: SCORING_VERSION, difficulty: level, baseScore: summary.score,
                                    maxMultiplier: multiplier, errors, toolTaxPct });
  } catch {
    return null;
  }
  const shieldsBroken = Math.min(errors, SHIELDS_MAX[level]);
  const snap = summary.snapshotAtError2;
  const cleanSnap = isObject(snap) && isInt(snap.s, 0, 4) && isInt(snap.p, 0, 14) && isInt(snap.l, 0, 4)
    && Number.isFinite(snap.t) ? { s: snap.s, p: snap.p, l: snap.l, t: snap.t } : null;
  const shown = (value) => (isObject(value) ? structuredClone(value) : null);
  return {
    scoringVersion: SCORING_VERSION, errors, shieldsBroken, toolTaxPct: scored.toolTaxPct,
    kBeforeFirstError: isInt(summary.kBeforeFirstError, 0, 5) ? summary.kBeforeFirstError : null,
    errorLog: Array.isArray(summary.errorLog) ? summary.errorLog.filter(isObject).map((e) => ({ ...e })) : [],
    toolsUsed: Array.isArray(summary.toolsUsed) ? summary.toolsUsed.filter(isObject).map((e) => structuredClone(e)) : [],
    effBeforeTax: scored.effBeforeTax,
    approxShown: shown(summary.approxShown), rangeShown: shown(summary.rangeShown),
    snapshotAtError2: errors >= 2 ? cleanSnap : null,
    mV1: isValidMultiplier(summary.mV1, level) ? summary.mV1 : null,
    shadowScoreV1: isInt(summary.shadowScoreV1, 0, 2500) ? summary.shadowScoreV1 : null,
    finalScore: scored.finalScore, effectiveMultiplier: scored.effectiveMultiplier,
  };
}

/**
 * A clean summary or null. The final score is never trusted: accuracy, the effective multiplier and the final
 * score are recomputed from the base score, the level's maximum multiplier and the stored brake threshold (a
 * summary without one is from before 4B-3e: no brake). A summary without a level is a classic game (×1.00,
 * final = base).
 */
function cleanSummary(summary) {
  if (!isObject(summary)) return null;
  const { score, shieldIntact, correctCount, elapsedMs } = summary;
  if (!isInt(score, 0, 1000) || typeof shieldIntact !== "boolean") return null;
  const level = summary.difficulty ?? null;
  const locked = level === null ? cleanDifficulty(null)
    : cleanDifficulty({ mode: level, multiplier: summary.multiplier ?? summary.maxMultiplier,
                        difficultyStars: summary.difficultyStars, bonusThreshold: summary.bonusThreshold });
  if (!locked) return null;
  if (summary.scoringVersion === SCORING_VERSION) {
    if (locked.difficulty === null || locked.bonusThreshold === null) return null;
    const v2 = cleanV2Fields(summary, locked.difficulty, locked.multiplier);
    if (!v2) return null;
    return {
      score, baseScore: score, accuracy: null, maxMultiplier: locked.multiplier, multiplier: locked.multiplier,
      bonusThreshold: locked.bonusThreshold, difficulty: locked.difficulty, difficultyStars: locked.difficultyStars,
      shieldIntact: v2.errors === 0,
      correctCount: isInt(correctCount, 0, SLOT_COUNT) ? correctCount : null,
      elapsedMs: Number.isFinite(elapsedMs) && elapsedMs >= 0 ? elapsedMs : null,
      ...v2,
    };
  }
  const final = computeFinalScore(score, locked.multiplier, { bonusThreshold: locked.bonusThreshold });
  return {
    score, baseScore: score, accuracy: final.accuracy, maxMultiplier: final.maxMultiplier,
    multiplier: final.maxMultiplier, effectiveMultiplier: final.effectiveMultiplier, finalScore: final.finalScore,
    bonusThreshold: final.bonusThreshold, difficulty: locked.difficulty, difficultyStars: locked.difficultyStars,
    shieldIntact,
    correctCount: isInt(correctCount, 0, SLOT_COUNT) ? correctCount : null,
    elapsedMs: Number.isFinite(elapsedMs) && elapsedMs >= 0 ? elapsedMs : null,
  };
}

/** A clean history entry (one finished real Daily game of one level, or a classic game) or null. */
export function cleanHistoryEntry(entry) {
  if (!isObject(entry)) return null;
  const { dayNumber, categoryId, title, finishedAtMs } = entry;
  const summary = cleanSummary(entry);
  if (!summary || !isInt(dayNumber, 1, Number.MAX_SAFE_INTEGER)) return null;
  if (entry.mode !== undefined && entry.mode !== "daily") return null;
  return {
    dayNumber, mode: "daily", status: "finished", ...summary,
    categoryId: typeof categoryId === "string" ? categoryId.slice(0, 80) : null,
    title: typeof title === "string" ? title.slice(0, 120) : "",
    finishedAtMs: Number.isFinite(finishedAtMs) ? finishedAtMs : null,
  };
}

/** "5:hard" — the history key of one game (4B-3e); "5" was the one-game-per-day key before. */
const historyKey = (entry) => `${entry.dayNumber}:${entry.difficulty ?? CLASSIC_SLOT}`;
/** "5:hard" → { dayNumber: 5, level: "hard" }, or null (levels only: classic games never go to the cloud). */
function parseResultKey(key) {
  const match = /^([1-9]\d*):(easy|medium|hard)$/.exec(key);
  return match ? { dayNumber: Number(match[1]), level: match[2] } : null;
}

/** Two results (entries or summaries) of one level carry the same score. */
const sameScore = (a, b) => a.finalScore === b.finalScore && a.score === b.score && a.errors === b.errors;

/**
 * @param {Storage|null} [storage] defaults to window.localStorage; null or a broken storage falls back to memory
 * @param {{now?: () => number, onError?: (info: {op: string, key: string, message: string}) => void}} [options]
 *   onError is told about storage read/write failures (for the diagnostic log); it never receives values.
 */
export function createLocalStore(storage = globalLocalStorage(), { now = () => Date.now(), onError = null } = {}) {
  const persistent = works(storage);
  const backing = persistent ? storage : createMemoryStorage();
  const report = (op, key, error) => {
    try { onError?.({ op, key, message: String(error?.message ?? error) }); } catch { /* never throw from here */ }
  };

  const read = (key) => {
    try { return backing.getItem(key); } catch (error) { report("read", key, error); return null; }
  };
  const write = (key, value) => {
    try { backing.setItem(key, value); return true; } catch (error) { report("write", key, error); return false; }
  };
  const remove = (key) => {
    try { backing.removeItem(key); } catch (error) { report("remove", key, error); }
  };
  const readJson = (key) => {
    const raw = read(key);
    if (raw === null) return null;
    try { return JSON.parse(raw); } catch (error) { report("parse", key, error); return null; }
  };
  const readHistoryMap = () => {
    const map = readJson(KEYS.history);
    return isObject(map) ? map : {};
  };

  // ------------------------------------------------------- recorded results: this device + the signed-in account
  /** Parsed values of keys read many times per screen, kept until their text changes. Read-only. */
  const parsed = new Map();
  const peekJson = (key) => {
    const raw = read(key);
    const known = parsed.get(key);
    if (known && known.raw === raw) return known.value;
    const value = raw === null ? null : readJson(key);
    parsed.set(key, { raw, value });
    return value;
  };
  const activeUserId = () => {
    const id = peekJson(KEYS.cloudSession)?.user?.id;
    return typeof id === "string" ? id : null;
  };
  /** The cloud results stored for a user: raw entries by "5:hard" ({} for anybody else's). */
  const cloudRunsOf = (userId) => {
    const saved = peekJson(KEYS.cloudRuns);
    return userId && isObject(saved) && saved.userId === userId && isObject(saved.runs) ? saved.runs : {};
  };
  const deviceEntry = (dayNumber, slot) => {
    const map = peekJson(KEYS.history);
    if (!isObject(map)) return null;
    const own = cleanHistoryEntry(map[`${dayNumber}:${slot}`]);
    if (own) return own;
    const legacy = cleanHistoryEntry(map[dayNumber]);             // the one-game-per-day entry of old
    return legacy && (legacy.difficulty ?? CLASSIC_SLOT) === slot ? legacy : null;
  };
  /** The recorded result of one day and level: the signed-in account's, else the one played on this device. */
  const recordedEntry = (dayNumber, slot) => cleanHistoryEntry(cloudRunsOf(activeUserId())[`${dayNumber}:${slot}`])
    ?? deviceEntry(dayNumber, slot);
  /** The clean entries of raw records: one per day and level (the first wins), oldest day first. */
  const cleanEntries = (raws) => {
    const seen = new Set();
    const entries = [];
    for (const raw of raws) {
      const entry = cleanHistoryEntry(raw);
      if (!entry || seen.has(historyKey(entry))) continue;
      seen.add(historyKey(entry));
      entries.push(entry);
    }
    return entries.sort((a, b) => a.dayNumber - b.dayNumber
      || (a.finishedAtMs ?? Infinity) - (b.finishedAtMs ?? Infinity));
  };
  const readStash = () => {
    const stash = readJson(KEYS.cloudStash);
    return isObject(stash) ? stash : {};
  };

  const api = {
    /** false when nothing survives a reload (blocked storage). */
    persistent,

    getTheme() {
      const value = read(KEYS.theme);
      return THEMES.includes(value) ? value : "system";
    },
    setTheme(theme) {
      if (!THEMES.includes(theme)) throw new RangeError(`theme must be one of ${THEMES.join(", ")}`);
      return write(KEYS.theme, theme);
    },

    /** The difficulty level last picked on the briefing (default Medium). */
    getDifficulty() {
      const value = read(KEYS.difficulty);
      return DIFFICULTY_LEVELS.includes(value) ? value : DEFAULT_DIFFICULTY;
    },
    setDifficulty(level) {
      if (!DIFFICULTY_LEVELS.includes(level)) throw new RangeError(`difficulty must be one of ${DIFFICULTY_LEVELS.join(", ")}`);
      return write(KEYS.difficulty, level);
    },

    /** The saved recovery code, or a new one created (and saved) on first use. */
    getOrCreateSyncKey(generate = generateSyncKey) {
      const raw = read(KEYS.syncKey);
      const existing = normalizeSyncKey(raw);
      if (existing) {
        if (existing !== raw) write(KEYS.syncKey, existing);
        return existing;
      }
      const created = generate();
      write(KEYS.syncKey, created);
      return created;
    },

    /**
     * Restore a recovery code typed or pasted by the player. Returns the saved canonical code, or null
     * (nothing is changed) when the engine's validator rejects it.
     */
    restoreSyncKey(input) {
      const normalized = normalizeSyncKey(typeof input === "string" ? input.trim().toUpperCase() : input);
      if (!normalized) return null;
      return write(KEYS.syncKey, normalized) ? normalized : null;
    },

    saveGame({ dayNumber, mode, state, warningBadge = null }) {
      const level = state.puzzle.difficulty ?? null;
      const record = {
        v: STORAGE_VERSION, dayNumber, mode, categoryId: state.puzzle.categoryId,
        difficulty: difficultySnapshot(state.puzzle),
        puzzleCheck: puzzleFingerprint(state.puzzle), savedAtMs: now(),
        state: serializeGameState(state), warningBadge: restoreWarningBadge(warningBadge, state),
        summary: summarizeFinishedState(state),
      };
      const ok = write(KEYS.game(mode, dayNumber, level), JSON.stringify(record));
      // A level game saved under the old one-game-per-day key now lives under its level key only.
      const legacy = ok && level ? readRecord(KEYS.game(mode, dayNumber), dayNumber, mode) : null;
      if (legacy && slotOfRecord(legacy) === level) remove(KEYS.game(mode, dayNumber));
      return ok;
    },

    /**
     * The locked difficulty of a level's saved game, read before its puzzle is built:
     * null (nothing saved) | { difficulty, multiplier, difficultyStars, bonusThreshold, drawVersion }.
     * Without a level: the classic slot (the old one-game-per-day key) — a classic save reads as difficulty null;
     * a broken snapshot there also reads as classic, and loadGame() then rejects and deletes that save.
     */
    peekGame({ dayNumber, mode, level = null }) {
      const found = findSlot(dayNumber, mode, level ?? CLASSIC_SLOT);
      if (!found) return null;
      return cleanDifficulty(found.record.difficulty) ?? cleanDifficulty(null);
    },

    /** { state, warningBadge } or null for the puzzle's level (or classic). A corrupt or mismatching save is deleted. */
    loadGame({ dayNumber, mode, puzzle }) {
      const slot = puzzle.difficulty ?? CLASSIC_SLOT;
      const found = findSlot(dayNumber, mode, slot, { raw: true });
      if (!found) return null;
      const { key, record } = found;
      const ok = isObject(record) && record.v === STORAGE_VERSION && record.dayNumber === dayNumber
        && record.mode === mode && record.categoryId === puzzle.categoryId
        && record.puzzleCheck === puzzleFingerprint(puzzle) && record.state?.mode === mode
        && sameDifficulty(record.difficulty, puzzle) && sameDifficulty(record.state?.difficulty, puzzle);
      const state = ok ? restoreGameState(record.state, puzzle) : null;
      if (!state) {
        remove(key);
        return null;
      }
      return { state, warningBadge: restoreWarningBadge(record.warningBadge, state) };
    },

    /**
     * Status of one saved game without loading its puzzle:
     * { status: "unplayed" } | { status: "playing", difficulty, locked } | { status: "finished", score, shieldIntact,
     * difficulty, multiplier, maxMultiplier, effectiveMultiplier, accuracy, finalScore, difficultyStars,
     * finishedAtMs, locked } (+ summaryOnly / officialDiffers, v2.8.0: see the top of this file).
     * score (the 0..1000 base score) / finalScore are null for saves written before summaries existed.
     * Without a level: the whole day (see getDaySummary): the game in progress, else the day's best game.
     */
    getGameSummary({ dayNumber, mode, level }) {
      if (level === undefined) {
        const day = api.getDaySummary({ dayNumber, mode });
        if (day.status === "playing") return { status: "playing" };
        if (day.status === "finished") {
          const { locked, difficulty, finishedAtMs, ...best } = day.best;
          const count = day.finishedCount > 1 ? { finishedCount: day.finishedCount } : {};
          return difficulty ? { ...best, difficulty, ...count } : { ...withoutLevelFields(best), ...count };
        }
        return { status: "unplayed" };
      }
      return gameSummary(dayNumber, mode, level ?? CLASSIC_SLOT);
    },

    /**
     * All games of one day (Phase 4B-3e): { status, playing, best, games, finishedCount }.
     * games: { easy, medium, hard, classic } getGameSummary() of every slot. playing: the slot of a game in
     * progress (null if none). best: the finished game with the highest final score (ties: finished first), or
     * a finished game without a summary when none has a score; null when nothing is finished. status: "playing"
     * when a game is in progress, else "finished" when one is finished, else "unplayed".
     */
    getDaySummary({ dayNumber, mode }) {
      const games = {};
      for (const slot of SLOTS) games[slot] = gameSummary(dayNumber, mode, slot);
      const playing = SLOTS.find((slot) => games[slot].status === "playing") ?? null;
      const finished = SLOTS.filter((slot) => games[slot].status === "finished").map((slot) => games[slot]);
      const best = pickDayBest(finished) ?? finished[0] ?? null;
      return {
        status: playing ? "playing" : finished.length ? "finished" : "unplayed",
        playing, best, games, finishedCount: finished.length,
      };
    },

    /**
     * Remember a finished real Daily game for Stats (kept after the 7-day save pruning): one entry per day
     * and level (4B-3e). The first result of a game is kept. Returns true when the entry is (already) stored.
     */
    recordDailyResult(entry) {
      const clean = cleanHistoryEntry({ ...entry, mode: "daily" });
      if (!clean) return false;
      const map = readHistoryMap();
      const key = historyKey(clean);
      if (cleanHistoryEntry(map[key])) return true;
      const legacy = cleanHistoryEntry(map[clean.dayNumber]);       // the one-game-per-day entry of old
      if (legacy && (legacy.difficulty ?? null) === (clean.difficulty ?? null)) return true;
      map[key] = clean;
      return write(KEYS.history, JSON.stringify(map));
    },

    /**
     * Clean history entries (one per finished game), oldest day first, then by finish time (broken entries
     * are skipped; an entry kept under both the old and the new key counts once). Since v2.8.0 with the results of
     * the signed-in account from the cloud: its recorded result of a level comes before the device's.
     */
    getHistory() {
      return cleanEntries([...Object.values(cloudRunsOf(activeUserId())), ...Object.values(readHistoryMap())]);
    },

    /** Only the results played on this device (what the cloud sync uploads), in the same order. */
    getDeviceHistory() {
      return cleanEntries(Object.values(readHistoryMap()));
    },

    /** The result of one day and level played on this device, or null. */
    getDeviceEntry(dayNumber, level) {
      return deviceEntry(dayNumber, level ?? CLASSIC_SLOT);
    },

    /** Days with a finished Daily save but no history entry yet (saves from before the history existed). */
    listUnrecordedDailyDays() {
      const recorded = new Set(api.getDeviceHistory().map(historyKey));
      const days = new Set();
      for (const key of gameKeys()) {
        const match = GAME_KEY.exec(key);
        if (!match || match[1] !== "daily") continue;
        const dayNumber = Number(match[2]);
        const record = readRecord(key, dayNumber, "daily");
        if (record?.state.status !== "finished") continue;
        const slot = match[3] ?? slotOfRecord(record);
        if (!recorded.has(`${dayNumber}:${slot}`)) days.add(dayNumber);
      }
      return [...days].sort((a, b) => a - b);
    },

    /** Delete one level's save (or, without a level, every save of that day and mode). */
    clearGame({ dayNumber, mode, level }) {
      if (level === undefined) {
        remove(KEYS.game(mode, dayNumber));
        for (const each of DIFFICULTY_LEVELS) remove(KEYS.game(mode, dayNumber, each));
        return;
      }
      const found = findSlot(dayNumber, mode, level ?? CLASSIC_SLOT, { raw: true });
      if (found) remove(found.key);
    },

    /**
     * Tie the saved day numbers to a calendar epoch (call once at start-up, before anything is read). When the
     * saved marker is missing or names another epoch, every game save, the Stats history and the cloud upload
     * queue / owners are removed (they were numbered under another Day #1) and the marker is written.
     * Returns { reset, removed }: reset is true when data of another epoch was removed.
     */
    adoptEpoch(epoch = EPOCH_UTC) {
      if (typeof epoch !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(epoch)) throw new TypeError(`bad epoch ${epoch}`);
      if (read(KEYS.epoch) === epoch) return { reset: false, removed: 0 };
      const stale = [...gameKeys(), ...EPOCH_BOUND_KEYS.filter((key) => read(key) !== null)];
      stale.forEach(remove);
      write(KEYS.epoch, epoch);
      return { reset: stale.length > 0, removed: stale.length };
    },

    /** Delete saved games older than oldestDayToKeep. Returns how many were removed. */
    pruneGames(oldestDayToKeep) {
      let stale;
      try {
        stale = gameKeys().filter((key) => {
          const match = GAME_KEY.exec(key);
          return match && Number(match[2]) < oldestDayToKeep;
        });
      } catch {
        return 0;
      }
      stale.forEach(remove);
      return stale.length;
    },

    /**
     * Phase 4C-1 bridge for the cloud sync (src/cloud/): JSON values under "sixup:v1:<name>" (the session, the
     * upload queue, which player uploaded which result), with the same blocked-storage fallback and error
     * reporting as every other key. Values are never passed to onError.
     */
    cloudStorage() {
      const keyOf = (name) => {
        if (typeof name !== "string" || !/^cloud:[a-z0-9:_-]+$/i.test(name)) throw new RangeError(`bad cloud key ${name}`);
        return `${STORAGE_PREFIX}${name}`;
      };
      return {
        get: (name) => readJson(keyOf(name)),
        set: (name, value) => write(keyOf(name), JSON.stringify(value)),
        remove: (name) => remove(keyOf(name)),
      };
    },

    /** The clean history entry of one day and level (the account's recorded result first), or null. */
    getHistoryEntry(dayNumber, level) {
      return recordedEntry(dayNumber, level ?? CLASSIC_SLOT);
    },

    // ---------------------------------------------------------------- v2.8.0: the account's results on this device
    /** true once the results of this account were stored on this device (since its last sign-in). */
    hasCloudRuns(userId) {
      const saved = peekJson(KEYS.cloudRuns);
      return Boolean(userId) && isObject(saved) && saved.userId === userId;
    },

    /**
     * Store an account's cloud results (all of them: rows gone from the server go away here too). Only results this
     * device does not have, or has with another score, are kept: an equal one adds nothing to the device's own,
     * richer record. Returns true when what the account sees may have changed.
     */
    setCloudRuns(userId, entries) {
      const runs = {};
      for (const entry of cleanEntries(entries)) {
        if (!entry.difficulty || entry.scoringVersion !== SCORING_VERSION) continue;
        const own = deviceEntry(entry.dayNumber, entry.difficulty);
        if (!own || !sameScore(own, entry)) runs[historyKey(entry)] = entry;
      }
      const changed = JSON.stringify(cloudRunsOf(userId)) !== JSON.stringify(runs);
      if (changed || !api.hasCloudRuns(userId)) write(KEYS.cloudRuns, JSON.stringify({ userId, runs }));
      return changed;
    },

    /** Forget the stored cloud results unless they are this user's. Returns true when some were removed. */
    clearCloudRuns({ except = null } = {}) {
      const saved = readJson(KEYS.cloudRuns);
      if (saved === null || (except !== null && saved.userId === except)) return false;
      remove(KEYS.cloudRuns);
      return isObject(saved.runs) && Object.keys(saved.runs).length > 0;
    },

    /** true when this device holds the finished save (the card order) of a daily level. */
    hasFinishedSave(dayNumber, level) {
      return findSlot(dayNumber, "daily", level)?.record.state.status === "finished";
    },

    /** Drop one device history entry (before v2.8.0 cloud results were copied into the device history). */
    dropDeviceEntry(dayNumber, level) {
      const map = readHistoryMap();
      const key = `${dayNumber}:${level}`;
      if (!(key in map)) return false;
      delete map[key];
      return write(KEYS.history, JSON.stringify(map));
    },

    /**
     * Set the results another account played on this device aside: history entries and finished saves of the given
     * "5:hard" keys, plus its waiting upload jobs. Nothing is removed unless the copy was written.
     * Returns true when something was moved.
     */
    stashResults(userId, keys, jobs = []) {
      const stash = readStash();
      const mine = { history: {}, games: {}, jobs: [], ...(isObject(stash[userId]) ? stash[userId] : {}) };
      const map = readHistoryMap();
      const gone = [];
      for (const key of keys) {
        const at = parseResultKey(key);
        if (!at) continue;
        if (map[key]) {
          mine.history[key] = map[key];
          delete map[key];
        }
        const found = findSlot(at.dayNumber, "daily", at.level);
        if (found?.record.state.status === "finished") {
          mine.games[key] = found.record;
          gone.push(found.key);
        }
      }
      mine.jobs = [...mine.jobs, ...jobs];
      if (!Object.keys(mine.history).length && !Object.keys(mine.games).length && !mine.jobs.length) return false;
      if (!write(KEYS.cloudStash, JSON.stringify({ ...stash, [userId]: mine }))) return false;
      write(KEYS.history, JSON.stringify(map));
      gone.forEach(remove);
      return true;
    },

    /**
     * Put an account's results back (its next sign-in on this device). A level played here in the meantime keeps its
     * own save; that result then stays set aside. Returns { keys, jobs }: the results back in the device history and
     * the upload jobs that were waiting.
     */
    restoreStash(userId) {
      const stash = readStash();
      const mine = stash[userId];
      if (!isObject(mine)) return { keys: [], jobs: [] };
      const map = readHistoryMap();
      const left = { history: {}, games: {}, jobs: [] };
      const keys = [];
      const history = isObject(mine.history) ? mine.history : {};
      const games = isObject(mine.games) ? mine.games : {};
      for (const key of new Set([...Object.keys(history), ...Object.keys(games)])) {
        const at = parseResultKey(key);
        if (!at) continue;
        if (map[key] || findSlot(at.dayNumber, "daily", at.level)) {
          if (history[key]) left.history[key] = history[key];
          if (games[key]) left.games[key] = games[key];
          continue;
        }
        if (games[key] && !write(KEYS.game("daily", at.dayNumber, at.level), JSON.stringify(games[key]))) {
          left.games[key] = games[key];
        }
        if (history[key]) map[key] = history[key];
        keys.push(key);
      }
      if (keys.length && !write(KEYS.history, JSON.stringify(map))) return { keys: [], jobs: [] };
      const { [userId]: _, ...others } = stash;
      const rest = Object.keys(left.history).length || Object.keys(left.games).length ? { ...others, [userId]: left } : others;
      if (Object.keys(rest).length) write(KEYS.cloudStash, JSON.stringify(rest));
      else remove(KEYS.cloudStash);
      return { keys, jobs: Array.isArray(mine.jobs) ? mine.jobs.filter(isObject) : [] };
    },
  };

  /**
   * One slot's summary with the recorded result of a real daily level (v2.8.0): without a finished save the level is
   * still finished (summaryOnly), and the recorded score is the one shown when the save holds another hand.
   */
  function gameSummary(dayNumber, mode, slot) {
    const summary = slotSummary(findSlot(dayNumber, mode, slot), slot);
    if (mode !== "daily" || slot === CLASSIC_SLOT) return summary;
    const entry = recordedEntry(dayNumber, slot);
    if (entry?.scoringVersion !== SCORING_VERSION) return summary;
    if (summary.status !== "finished") return { ...entrySummary(entry), summaryOnly: true };
    if (summary.scoringVersion !== SCORING_VERSION || sameScore(summary, entry)) return summary;
    return { ...summary, ...entrySummary(entry), locked: summary.locked, officialDiffers: true };
  }

  // ------------------------------------------------------------------- slots (Phase 4B-3e)
  /** Every game key in storage (both key shapes). */
  function gameKeys() {
    const keys = [];
    try {
      for (let i = 0; i < backing.length; i += 1) {
        const key = backing.key(i);
        if (key?.startsWith(KEYS.gamePrefix)) keys.push(key);
      }
    } catch (error) {
      report("list", KEYS.gamePrefix, error);
    }
    return keys;
  }

  /** A parsed save record of that day and mode (with a state object), or null. */
  function readRecord(key, dayNumber, mode) {
    const record = readJson(key);
    return isObject(record) && record.v === STORAGE_VERSION && record.dayNumber === dayNumber && record.mode === mode
      && isObject(record.state) ? record : null;
  }

  /**
   * The save of one slot: { key, record } or null. A level's save is its level key, or else the old
   * one-game-per-day key when that holds a game of this level; the classic slot is the old key holding a game
   * without a (valid) level. raw: true also returns an unparsable / foreign record of the slot's own key, so
   * loadGame() can delete it.
   */
  function findSlot(dayNumber, mode, slot, { raw = false } = {}) {
    if (slot !== CLASSIC_SLOT) {
      const key = KEYS.game(mode, dayNumber, slot);
      const record = readRecord(key, dayNumber, mode);
      if (record) return { key, record };
      if (raw && read(key) !== null) return { key, record: readJson(key) };
    }
    const legacyKey = KEYS.game(mode, dayNumber);
    const legacy = readRecord(legacyKey, dayNumber, mode);
    if (legacy) return slotOfRecord(legacy) === slot ? { key: legacyKey, record: legacy } : null;
    if (raw && slot === CLASSIC_SLOT && read(legacyKey) !== null) return { key: legacyKey, record: readJson(legacyKey) };
    return null;
  }

  return api;
}

/** The slot a save record belongs to: its level, or "classic" (no level, or a broken snapshot). */
function slotOfRecord(record) {
  return cleanDifficulty(record.difficulty)?.difficulty ?? CLASSIC_SLOT;
}

/** A classic summary carries no level fields (as before 4B-3e). */
function withoutLevelFields(summary) {
  const { difficulty, multiplier, maxMultiplier, effectiveMultiplier, accuracy, finalScore, difficultyStars,
          locked, ...rest } = summary;
  return rest;
}

/** The getGameSummary() fields of a recorded v2 result (a clean history entry). */
function entrySummary(entry) {
  return {
    status: "finished", score: entry.score, shieldIntact: entry.shieldIntact, finishedAtMs: entry.finishedAtMs,
    difficulty: entry.difficulty, multiplier: entry.multiplier, maxMultiplier: entry.maxMultiplier,
    difficultyStars: entry.difficultyStars, accuracy: null, effectiveMultiplier: entry.effectiveMultiplier,
    finalScore: entry.finalScore,
    locked: { difficulty: entry.difficulty, multiplier: entry.multiplier, difficultyStars: entry.difficultyStars,
              bonusThreshold: entry.bonusThreshold, drawVersion: DRAW_VERSION, scoringVersion: SCORING_VERSION },
    scoringVersion: SCORING_VERSION, errors: entry.errors, toolTaxPct: entry.toolTaxPct,
    toolCount: entry.toolsUsed.length,
  };
}

/** getGameSummary() of one slot's { key, record } (or null). */
function slotSummary(found, slot) {
  if (!found) return { status: "unplayed" };
  const { record } = found;
  const locked = cleanDifficulty(record.difficulty) ?? cleanDifficulty(null);
  const difficulty = slot === CLASSIC_SLOT ? null : slot;
  if (record.state.status === "playing") return { status: "playing", difficulty, locked };
  if (record.state.status !== "finished") return { status: "unplayed" };
  const summary = cleanSummary(record.summary);
  const final = !summary || locked.difficulty !== difficulty ? null
    : summary.scoringVersion === SCORING_VERSION ? summary
      : computeFinalScore(summary.score, locked.multiplier, { bonusThreshold: locked.bonusThreshold });
  const result = {
    status: "finished",
    score: summary ? summary.score : null,
    shieldIntact: summary ? summary.shieldIntact
      : typeof record.state.shieldIntact === "boolean" ? record.state.shieldIntact : null,
    finishedAtMs: Number.isFinite(record.state.finishedAtMs) ? record.state.finishedAtMs : null,
  };
  if (!difficulty) return { ...result, finalScore: result.score };
  return {
    ...result, difficulty, multiplier: locked.multiplier, maxMultiplier: locked.multiplier,
    difficultyStars: locked.difficultyStars,
    accuracy: final ? final.accuracy : null, effectiveMultiplier: final ? final.effectiveMultiplier : null,
    finalScore: final ? final.finalScore : null, locked,
    ...(summary?.scoringVersion === SCORING_VERSION
      ? { scoringVersion: SCORING_VERSION, errors: summary.errors, toolTaxPct: summary.toolTaxPct,
          toolCount: summary.toolsUsed.length } : {}),
  };
}
