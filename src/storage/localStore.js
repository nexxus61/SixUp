// SixUp — local saves (game progress, result history, theme, anonymous sync key).
// Storage is injected (default: window.localStorage; tests pass an in-memory store). Every access is
// wrapped in try/catch: when storage is blocked (e.g. Safari private mode) the app keeps working with an
// in-memory fallback, it just does not remember anything after a reload.
// A saved game is validated field by field on load; a finished game's result is recomputed with the engine
// instead of being trusted, so a broken or edited save can neither crash the app nor change a score.
// Phase 4B-3: a game started with a difficulty level keeps that level and its multiplier locked in its save
// (`difficulty: { mode, multiplier, difficultyStars }`); the final score is always recomputed from them.

import {
  applyMultiplier, buildFinishResult, DIFFICULTY_LEVELS, generateSyncKey, hashSeed, isValidMultiplier,
  normalizeSyncKey,
} from "../engine/index.js";

export const STORAGE_VERSION = 1;
export const STORAGE_PREFIX = `sixup:v${STORAGE_VERSION}:`;
export const KEYS = Object.freeze({
  theme: `${STORAGE_PREFIX}theme`,
  syncKey: `${STORAGE_PREFIX}syncKey`,
  gamePrefix: `${STORAGE_PREFIX}game:`,
  history: `${STORAGE_PREFIX}history`,
  difficulty: `${STORAGE_PREFIX}difficulty`,
  game: (mode, dayNumber) => `${STORAGE_PREFIX}game:${mode}:${dayNumber}`,
});
export const THEMES = Object.freeze(["system", "dark", "light"]);
/** Difficulty picked on the briefing when the player has never chosen one. */
export const DEFAULT_DIFFICULTY = "medium";
const MODES = new Set(["daily", "archive"]);
const LOCK_STATES = new Set(["unlocked", "locked-correct", "locked-neutral"]);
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
 * The locked difficulty of a puzzle: { mode, multiplier, difficultyStars }, or null for a classic puzzle.
 * (`mode` here is the difficulty level; the game's own `mode` stays "daily" / "archive".)
 */
export function difficultySnapshot(puzzle) {
  const level = puzzle?.difficulty ?? null;
  if (!DIFFICULTY_LEVELS.includes(level) || !isValidMultiplier(puzzle.multiplier, level)) return null;
  const stars = puzzle.difficultyStars;
  return { mode: level, multiplier: puzzle.multiplier, difficultyStars: isInt(stars, 1, 5) ? stars : null };
}

/**
 * A saved difficulty snapshot, validated: { difficulty, multiplier, difficultyStars } (difficulty null and
 * multiplier 1 for a classic save without one), or null when it is present but broken.
 */
export function cleanDifficulty(saved) {
  if (saved === undefined || saved === null) return { difficulty: null, multiplier: 1, difficultyStars: null };
  if (!isObject(saved) || !DIFFICULTY_LEVELS.includes(saved.mode) || !isValidMultiplier(saved.multiplier, saved.mode)) {
    return null;
  }
  return { difficulty: saved.mode, multiplier: saved.multiplier,
           difficultyStars: isInt(saved.difficultyStars, 1, 5) ? saved.difficultyStars : null };
}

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
  const { mode, slots, shieldIntact, preShieldCorrectCount, shieldEvent, shieldBreakCardId, status,
          startedAtMs, finishedAtMs, lockHistory } = saved;
  const solution = puzzle.solutionIds;
  if (!MODES.has(mode) || typeof shieldIntact !== "boolean" || !Number.isFinite(startedAtMs)) return null;
  // The locked level and multiplier must be the ones the puzzle was rebuilt with.
  const locked = cleanDifficulty(saved.difficulty);
  const current = cleanDifficulty(difficultySnapshot(puzzle));
  if (!locked || locked.difficulty !== current.difficulty || locked.multiplier !== current.multiplier) return null;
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

/** A save's difficulty snapshot equals the one of the rebuilt puzzle (classic = no snapshot). */
function sameDifficulty(saved, puzzle) {
  const a = cleanDifficulty(saved);
  const b = cleanDifficulty(difficultySnapshot(puzzle));
  return Boolean(a) && a.difficulty === b.difficulty && a.multiplier === b.multiplier;
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------
/**
 * Score summary of a finished state (stored next to a finished save; never the answer).
 * score = baseScore (System 2 + 2·P, 0..1000); finalScore = baseScore × multiplier (docs/game-rules.md §7).
 */
export function summarizeFinishedState(state) {
  if (state?.status !== "finished" || !state.result) return null;
  const snapshot = difficultySnapshot(state.puzzle);
  const multiplier = snapshot ? snapshot.multiplier : 1;
  return {
    score: state.result.score.total, baseScore: state.result.score.total,
    finalScore: applyMultiplier(state.result.score.total, multiplier),
    difficulty: snapshot ? snapshot.mode : null, multiplier,
    difficultyStars: snapshot ? snapshot.difficultyStars : null,
    shieldIntact: state.shieldIntact,
    correctCount: state.result.correctCount, elapsedMs: state.result.elapsedMs,
  };
}

/**
 * A clean summary or null. The final score is never trusted: it is recomputed from the base score and the
 * level's multiplier. A summary without a level is a classic game (multiplier 1.00, final = base).
 */
function cleanSummary(summary) {
  if (!isObject(summary)) return null;
  const { score, shieldIntact, correctCount, elapsedMs } = summary;
  if (!isInt(score, 0, 1000) || typeof shieldIntact !== "boolean") return null;
  const level = summary.difficulty ?? null;
  const locked = level === null ? cleanDifficulty(null)
    : cleanDifficulty({ mode: level, multiplier: summary.multiplier, difficultyStars: summary.difficultyStars });
  if (!locked) return null;
  return {
    score, baseScore: score, finalScore: applyMultiplier(score, locked.multiplier),
    difficulty: locked.difficulty, multiplier: locked.multiplier, difficultyStars: locked.difficultyStars,
    shieldIntact,
    correctCount: isInt(correctCount, 0, SLOT_COUNT) ? correctCount : null,
    elapsedMs: Number.isFinite(elapsedMs) && elapsedMs >= 0 ? elapsedMs : null,
  };
}

/** A clean history entry (one finished real Daily game) or null. */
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
      const record = {
        v: STORAGE_VERSION, dayNumber, mode, categoryId: state.puzzle.categoryId,
        difficulty: difficultySnapshot(state.puzzle),
        puzzleCheck: puzzleFingerprint(state.puzzle), savedAtMs: now(),
        state: serializeGameState(state), warningBadge: restoreWarningBadge(warningBadge, state),
        summary: summarizeFinishedState(state),
      };
      return write(KEYS.game(mode, dayNumber), JSON.stringify(record));
    },

    /**
     * The locked difficulty of a saved game, read before its puzzle is built:
     * null (nothing saved) | { difficulty: level|null, multiplier, difficultyStars } (null level = classic save).
     * A broken snapshot reads as classic; loadGame() then rejects and deletes that save.
     */
    peekGame({ dayNumber, mode }) {
      const record = readJson(KEYS.game(mode, dayNumber));
      if (!isObject(record) || record.v !== STORAGE_VERSION || record.dayNumber !== dayNumber || record.mode !== mode
          || !isObject(record.state)) {
        return null;
      }
      return cleanDifficulty(record.difficulty) ?? cleanDifficulty(null);
    },

    /** { state, warningBadge } or null. A corrupt or mismatching save is deleted. */
    loadGame({ dayNumber, mode, puzzle }) {
      const key = KEYS.game(mode, dayNumber);
      const raw = read(key);
      if (raw === null) return null;
      let record;
      try {
        record = JSON.parse(raw);
      } catch {
        remove(key);
        return null;
      }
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
     * Status of a saved game without loading its puzzle (Archive list):
     * { status: "unplayed" } | { status: "playing" } | { status: "finished", score: number|null,
     * shieldIntact: boolean|null } — plus { difficulty, multiplier, finalScore } for a game with a level.
     * score (the 0..1000 base score) / finalScore are null for saves written before summaries existed.
     */
    getGameSummary({ dayNumber, mode }) {
      const record = readJson(KEYS.game(mode, dayNumber));
      if (!isObject(record) || record.v !== STORAGE_VERSION || record.dayNumber !== dayNumber || record.mode !== mode
          || !isObject(record.state)) {
        return { status: "unplayed" };
      }
      if (record.state.status === "playing") return { status: "playing" };
      if (record.state.status !== "finished") return { status: "unplayed" };
      const summary = cleanSummary(record.summary);
      const result = {
        status: "finished",
        score: summary ? summary.score : null,
        shieldIntact: summary ? summary.shieldIntact
          : typeof record.state.shieldIntact === "boolean" ? record.state.shieldIntact : null,
      };
      const locked = cleanDifficulty(record.difficulty);
      if (locked?.difficulty) {                      // a game with a level: its final score and multiplier too
        Object.assign(result, { difficulty: locked.difficulty, multiplier: locked.multiplier,
                                finalScore: summary ? applyMultiplier(summary.score, locked.multiplier) : null });
      }
      return result;
    },

    /**
     * Remember a finished real Daily game for Stats (kept after the 7-day save pruning).
     * The first result of a day is kept. Returns true when the entry is (already) stored.
     */
    recordDailyResult(entry) {
      const clean = cleanHistoryEntry({ ...entry, mode: "daily" });
      if (!clean) return false;
      const map = readHistoryMap();
      if (cleanHistoryEntry(map[clean.dayNumber])) return true;
      map[clean.dayNumber] = clean;
      return write(KEYS.history, JSON.stringify(map));
    },

    /** Clean history entries, oldest day first (broken entries are skipped). */
    getHistory() {
      return Object.values(readHistoryMap()).map(cleanHistoryEntry).filter(Boolean)
        .sort((a, b) => a.dayNumber - b.dayNumber);
    },

    /** Days with a finished Daily save but no history entry yet (saves from before the history existed). */
    listUnrecordedDailyDays() {
      const recorded = new Set(api.getHistory().map((e) => e.dayNumber));
      const days = [];
      try {
        for (let i = 0; i < backing.length; i += 1) {
          const key = backing.key(i);
          const match = /^sixup:v\d+:game:daily:(\d+)$/.exec(key ?? "");
          if (!match || recorded.has(Number(match[1]))) continue;
          if (api.getGameSummary({ dayNumber: Number(match[1]), mode: "daily" }).status === "finished") {
            days.push(Number(match[1]));
          }
        }
      } catch (error) {
        report("list", KEYS.gamePrefix, error);
      }
      return days.sort((a, b) => a - b);
    },

    clearGame({ dayNumber, mode }) {
      remove(KEYS.game(mode, dayNumber));
    },

    /** Delete saved games older than oldestDayToKeep. Returns how many were removed. */
    pruneGames(oldestDayToKeep) {
      const stale = [];
      try {
        for (let i = 0; i < backing.length; i += 1) {
          const key = backing.key(i);
          const match = key?.startsWith(KEYS.gamePrefix) ? /:(\d+)$/.exec(key) : null;
          if (match && Number(match[1]) < oldestDayToKeep) stale.push(key);
        }
      } catch {
        return 0;
      }
      stale.forEach(remove);
      return stale.length;
    },
  };
  return api;
}
