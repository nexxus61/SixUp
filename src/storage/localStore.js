// SixUp — local saves (game progress, theme, anonymous sync key).
// Storage is injected (default: window.localStorage; tests pass an in-memory store). Every access is
// wrapped in try/catch: when storage is blocked (e.g. Safari private mode) the app keeps working with an
// in-memory fallback, it just does not remember anything after a reload.
// A saved game is validated field by field on load; a finished game's result is recomputed with the engine
// instead of being trusted, so a broken or edited save can neither crash the app nor change a score.

import {
  calculateScore, computeOrderAccuracy, generateSyncKey, hashSeed, normalizeSyncKey,
} from "../engine/index.js";

export const STORAGE_VERSION = 1;
export const STORAGE_PREFIX = `sixup:v${STORAGE_VERSION}:`;
export const KEYS = Object.freeze({
  theme: `${STORAGE_PREFIX}theme`,
  syncKey: `${STORAGE_PREFIX}syncKey`,
  gamePrefix: `${STORAGE_PREFIX}game:`,
  game: (mode, dayNumber) => `${STORAGE_PREFIX}game:${mode}:${dayNumber}`,
});
export const THEMES = Object.freeze(["system", "dark", "light"]);
const MODES = new Set(["daily", "archive"]);
const LOCK_STATES = new Set(["unlocked", "locked-correct", "locked-neutral"]);
const SLOT_COUNT = 6;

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

/** The engine state without its puzzle (the puzzle is rebuilt from the data files on load). */
export function serializeGameState(state) {
  return {
    mode: state.mode,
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

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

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
    const finalOrderIds = [...ids];
    const correctCount = finalOrderIds.filter((id, i) => id === solution[i]).length;
    const orderAccuracy = computeOrderAccuracy(finalOrderIds, solution);
    const elapsedMs = finishedAtMs - startedAtMs;
    try {
      const score = calculateScore({ correctCount, shieldIntact, preShieldCorrectCount,
                                     orderAccuracyPairs: orderAccuracy.correctPairs, elapsedMs });
      result = { finalOrderIds, correctCount, orderAccuracy, elapsedMs, score };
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

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------
/**
 * @param {Storage|null} [storage] defaults to window.localStorage; null or a broken storage falls back to memory
 * @param {{now?: () => number}} [options]
 */
export function createLocalStore(storage = globalLocalStorage(), { now = () => Date.now() } = {}) {
  const persistent = works(storage);
  const backing = persistent ? storage : createMemoryStorage();

  const read = (key) => {
    try { return backing.getItem(key); } catch { return null; }
  };
  const write = (key, value) => {
    try { backing.setItem(key, value); return true; } catch { return false; }
  };
  const remove = (key) => {
    try { backing.removeItem(key); } catch { /* ignore */ }
  };

  return {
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

    saveGame({ dayNumber, mode, state, warningBadge = null }) {
      const record = {
        v: STORAGE_VERSION, dayNumber, mode, categoryId: state.puzzle.categoryId,
        puzzleCheck: puzzleFingerprint(state.puzzle), savedAtMs: now(),
        state: serializeGameState(state), warningBadge: restoreWarningBadge(warningBadge, state),
      };
      return write(KEYS.game(mode, dayNumber), JSON.stringify(record));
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
        && record.puzzleCheck === puzzleFingerprint(puzzle) && record.state?.mode === mode;
      const state = ok ? restoreGameState(record.state, puzzle) : null;
      if (!state) {
        remove(key);
        return null;
      }
      return { state, warningBadge: restoreWarningBadge(record.warningBadge, state) };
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
}
