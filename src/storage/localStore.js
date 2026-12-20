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

import {
  buildFinishResult, computeFinalScore, DIFFICULTY_LEVELS, DRAW_VERSION, generateSyncKey, hashSeed,
  isValidBonusThreshold, isValidMultiplier, LEGACY_DRAW_VERSION, normalizeSyncKey,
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
    return { difficulty: null, multiplier: 1, difficultyStars: null, bonusThreshold: null, drawVersion: null };
  }
  if (!isObject(saved) || !DIFFICULTY_LEVELS.includes(saved.mode) || !isValidMultiplier(saved.multiplier, saved.mode)) {
    return null;
  }
  const threshold = saved.bonusThreshold ?? null;
  if (threshold !== null && !isValidBonusThreshold(threshold)) return null;
  const drawVersion = saved.drawVersion ?? LEGACY_DRAW_VERSION;
  if (drawVersion !== LEGACY_DRAW_VERSION && drawVersion !== DRAW_VERSION) return null;
  return { difficulty: saved.mode, multiplier: saved.multiplier,
           difficultyStars: isInt(saved.difficultyStars, 1, 5) ? saved.difficultyStars : null,
           bonusThreshold: threshold, drawVersion };
}

/** Two cleaned snapshots lock the same game: level, maximum multiplier, brake and draw. */
const sameLock = (a, b) => Boolean(a) && Boolean(b) && a.difficulty === b.difficulty && a.multiplier === b.multiplier
  && a.bonusThreshold === b.bonusThreshold && a.drawVersion === b.drawVersion;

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
     * finishedAtMs, locked }.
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
      return slotSummary(findSlot(dayNumber, mode, level ?? CLASSIC_SLOT), level ?? CLASSIC_SLOT);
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
      for (const slot of SLOTS) games[slot] = slotSummary(findSlot(dayNumber, mode, slot), slot);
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
     * are skipped; an entry kept under both the old and the new key counts once).
     */
    getHistory() {
      const seen = new Set();
      const entries = [];
      for (const raw of Object.values(readHistoryMap())) {
        const entry = cleanHistoryEntry(raw);
        if (!entry || seen.has(historyKey(entry))) continue;
        seen.add(historyKey(entry));
        entries.push(entry);
      }
      return entries.sort((a, b) => a.dayNumber - b.dayNumber
        || (a.finishedAtMs ?? Infinity) - (b.finishedAtMs ?? Infinity));
    },

    /** Days with a finished Daily save but no history entry yet (saves from before the history existed). */
    listUnrecordedDailyDays() {
      const recorded = new Set(api.getHistory().map(historyKey));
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
  };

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

/** getGameSummary() of one slot's { key, record } (or null). */
function slotSummary(found, slot) {
  if (!found) return { status: "unplayed" };
  const { record } = found;
  const locked = cleanDifficulty(record.difficulty) ?? cleanDifficulty(null);
  const difficulty = slot === CLASSIC_SLOT ? null : slot;
  if (record.state.status === "playing") return { status: "playing", difficulty, locked };
  if (record.state.status !== "finished") return { status: "unplayed" };
  const summary = cleanSummary(record.summary);
  const final = summary && locked.difficulty === difficulty
    ? computeFinalScore(summary.score, locked.multiplier, { bonusThreshold: locked.bonusThreshold }) : null;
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
  };
}
