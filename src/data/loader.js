// SixUp — data loader and future-day guard.
// Fetches ./data/manifest.json and the day's category file (paths relative to the page, so the app works
// both at "/" and under the GitHub Pages sub-path "/SixUp/") and builds the puzzle with the engine.
// Phase 4B-3: every day also has an Easy, a Medium and a Hard puzzle (createDayPuzzles); the classic hand
// is kept for games saved before difficulty levels existed.
// Phase 4B-5: a new level game is a scoring-v2 game (shields per level, tactical tools); its value-tool results
// (exact / approximate value / shifted range of every card) are computed here from the whole category, because
// the engine's game never sees the category file. A save without scoringVersion keeps the v1 rules.

import {
  buildDailyDifficulties, createPuzzle, DIFFICULTY_LEVELS, difficultyPreview, drawDailyHand, DRAW_VERSION,
  getArchiveDayNumbers, isValidBonusThreshold, isValidMultiplier, LEGACY_DRAW_VERSION, LEGACY_SCORING_VERSION,
  SCORING_VERSION, selectDailyPuzzleSpec, VALUE_TOOL,
} from "../engine/index.js";
import {
  approximateValue, buildCategoryStats, exactValue, rangeDisplay, rangeShift, shiftedRange,
} from "../engine/tools.js";

export const ARCHIVE_WINDOW_DAYS = 7;
export const MANIFEST_PATH = "data/manifest.json";

/**
 * Which day may be opened. Only today (mode "daily") or one of the last 7 days (mode "archive").
 * Anything else — a future day such as ?day=999, an older day, junk — is refused and falls back to today.
 * @param {string|number|null|undefined} requested e.g. the "day" URL parameter
 * @param {number} todayDayNumber getDayNumber(new Date())
 * @param {number} [windowDays]
 * @returns {{dayNumber: number, mode: "daily"|"archive", rejected: boolean,
 *            reason: null|"invalid"|"future"|"too-old"}}
 */
export function resolveAllowedDay(requested, todayDayNumber, windowDays = ARCHIVE_WINDOW_DAYS) {
  if (!Number.isInteger(todayDayNumber) || todayDayNumber < 1) {
    throw new RangeError(`todayDayNumber must be an integer >= 1 (got ${todayDayNumber})`);
  }
  const today = { dayNumber: todayDayNumber, mode: "daily", rejected: false, reason: null };
  if (requested === null || requested === undefined || requested === "") return today;
  const text = String(requested).trim();
  if (!/^\d+$/.test(text)) return { ...today, rejected: true, reason: "invalid" };
  const day = Number(text);
  if (day === todayDayNumber) return today;
  if (!Number.isSafeInteger(day) || day > todayDayNumber) return { ...today, rejected: true, reason: "future" };
  if (getArchiveDayNumbers(todayDayNumber, windowDays).includes(day)) {
    return { dayNumber: day, mode: "archive", rejected: false, reason: null };
  }
  return { ...today, rejected: true, reason: day < 1 ? "invalid" : "too-old" };
}

export class LoadError extends Error {
  constructor(message, { cause } = {}) {
    super(message);
    this.name = "LoadError";
    if (cause !== undefined) this.cause = cause;
  }
}

async function fetchJson(url, fetchFn) {
  let response;
  try {
    response = await fetchFn(String(url), { cache: "no-cache" });
  } catch (error) {
    throw new LoadError(`Network error while loading ${url}`, { cause: error });
  }
  if (!response || !response.ok) {
    throw new LoadError(`Could not load ${url} (HTTP ${response ? response.status : "?"})`);
  }
  try {
    return await response.json();
  } catch (error) {
    throw new LoadError(`Invalid JSON in ${url}`, { cause: error });
  }
}

/** Turkish card names (Phase 4B-4, scripts/build_i18n_tr.py); requested only while Türkçe is active. */
export const TR_ITEMS_PATH = "data/i18n/tr.json";

/**
 * Load data/i18n/tr.json, the Turkish card-name map (src/i18n/index.js checks its shape). Never called for English.
 * @param {{baseUrl: string|URL, fetchFn?: typeof fetch}} options
 */
export async function loadTurkishItems({ baseUrl, fetchFn = globalThis.fetch?.bind(globalThis) }) {
  if (typeof fetchFn !== "function") throw new LoadError("fetch is not available");
  return fetchJson(new URL(TR_ITEMS_PATH, new URL(baseUrl)), fetchFn);
}

/**
 * Load the category list (data/manifest.json).
 * @param {{baseUrl: string|URL, fetchFn?: typeof fetch}} options
 */
export async function loadManifest({ baseUrl, fetchFn = globalThis.fetch?.bind(globalThis) }) {
  if (typeof fetchFn !== "function") throw new LoadError("fetch is not available");
  const manifest = await fetchJson(new URL(MANIFEST_PATH, new URL(baseUrl)), fetchFn);
  if (!Array.isArray(manifest?.categories) || manifest.categories.length === 0) {
    throw new LoadError("The puzzle list (manifest) is not valid");
  }
  return manifest;
}

/**
 * Load one day's puzzle.
 * @param {{dayNumber: number, baseUrl: string|URL, fetchFn?: typeof fetch, manifest?: object}} options
 *   baseUrl: the folder that holds index.html (e.g. new URL("./", document.baseURI)).
 *   manifest: an already loaded manifest (skips fetching it again).
 *   sigmaOverrides: per-category σ_cat calibration (Phase 4C); omitted = 1.0 everywhere.
 * @returns {Promise<{manifest: object, spec: object, category: object, puzzle: object, day: object}>}
 *   puzzle: the classic hand (no level); day: createDayPuzzles() of the same day.
 */
export async function loadPuzzle({
  dayNumber, baseUrl, fetchFn = globalThis.fetch?.bind(globalThis), manifest: known, sigmaOverrides,
}) {
  if (typeof fetchFn !== "function") throw new LoadError("fetch is not available");
  const base = new URL(baseUrl);
  const manifest = known ?? await fetchJson(new URL(MANIFEST_PATH, base), fetchFn);
  let spec;
  try {
    spec = selectDailyPuzzleSpec(manifest, dayNumber);
  } catch (error) {
    throw new LoadError("The puzzle list (manifest) is not valid", { cause: error });
  }
  const category = await fetchJson(new URL(spec.file, base), fetchFn);
  if (category?.id !== spec.categoryId) {
    throw new LoadError(`Category file ${spec.file} does not match ${spec.categoryId}`);
  }
  let hand;
  try {
    hand = drawDailyHand(category, spec.direction, spec.seed);
  } catch (error) {
    throw new LoadError(`Could not draw cards for ${spec.categoryId}`, { cause: error });
  }
  return { manifest, spec, category, puzzle: createPuzzle(spec, hand),
           day: createDayPuzzles({ spec, category, sigmaOverrides }) };
}

/**
 * The three difficulty puzzles of one day (Phase 4B-3e: 18 different cards, see buildDailyDifficulties).
 * - preview: spoiler-free { easy|medium|hard: { label, multiplier, difficultyStars } } for the briefing
 *   (multiplier = the level's maximum, shown as "Up to ×…").
 * - puzzleFor(level, locked?): the level's puzzle; `locked` is a save's { multiplier, difficultyStars,
 *   bonusThreshold, drawVersion } (storage cleanDifficulty()), which wins over today's computation when it is
 *   valid for the level: the multiplier and the brake stay locked, and a save from before the disjoint draw
 *   (drawVersion 1) gets its old independent hand back (built only when such a save is opened).
 * - details(): per level E, pool share and σ_cat (Sandbox preview only).
 * @param {{spec: object, category: object, sigmaOverrides?: object}} options
 */
export function createDayPuzzles({ spec, category, sigmaOverrides }) {
  const build = (drawVersion) => {
    try {
      return buildDailyDifficulties(category, spec, { sigmaOverrides, drawVersion });
    } catch (error) {
      throw new LoadError(`Could not draw difficulty levels for ${spec.categoryId}`, { cause: error });
    }
  };
  const daily = build(DRAW_VERSION);
  let legacy = null;                                  // the 4B-3 … 4B-3d hands, only for their old saves
  return {
    dayNumber: spec.dayNumber,
    categoryId: spec.categoryId,
    title: spec.title,
    sigmaCat: daily.sigmaCat,
    preview: difficultyPreview(daily),
    puzzleFor(level, locked = null) {
      if (!DIFFICULTY_LEVELS.includes(level)) throw new RangeError(`unknown difficulty ${level}`);
      const keep = Boolean(locked) && isValidMultiplier(locked.multiplier, level);
      const drawVersion = keep && locked.drawVersion === LEGACY_DRAW_VERSION ? LEGACY_DRAW_VERSION : DRAW_VERSION;
      if (drawVersion === LEGACY_DRAW_VERSION) legacy ??= build(LEGACY_DRAW_VERSION);
      const entry = (drawVersion === LEGACY_DRAW_VERSION ? legacy : daily).levels[level];
      const lockedThreshold = keep && (locked.bonusThreshold === null || isValidBonusThreshold(locked.bonusThreshold))
        ? { bonusThreshold: locked.bonusThreshold } : {};
      const scoringVersion = keep ? (locked.scoringVersion ?? LEGACY_SCORING_VERSION) : SCORING_VERSION;
      const multiplier = keep ? locked.multiplier : entry.multiplier;
      return createPuzzle(spec, entry.hand, {
        difficulty: level,
        multiplier,
        difficultyStars: keep && Number.isInteger(locked.difficultyStars) ? locked.difficultyStars : entry.difficultyStars,
        drawVersion,
        ...lockedThreshold,
        scoringVersion,
        ...(scoringVersion === SCORING_VERSION
          ? { mV1: multiplier, valueReveals: valueReveals(category, spec, level, entry.hand) } : {}),
      });
    },
    details() {
      return DIFFICULTY_LEVELS.map((level) => {
        const entry = daily.levels[level];
        return { level, multiplier: entry.multiplier, difficultyStars: entry.difficultyStars,
                 expectedErrors: entry.expectedErrors, base: entry.base, dynamic: entry.dynamic,
                 poolShare: entry.poolShare, poolSize: entry.poolSize };
      });
    },
  };
}

/**
 * The level's value-tool result for every card of a hand (Phase 4B-5): Easy the exact value, Medium the
 * approximate value, Hard the shifted range (u from the day, level and card; the other 5 cards are the collision
 * set). Deterministic: every player gets the same results on the same day and level.
 * @returns {Record<string, object>} cardId → result
 */
export function valueReveals(category, spec, level, hand) {
  const stats = buildCategoryStats(category);
  const type = VALUE_TOOL[level];
  const reveals = {};
  for (const id of hand.solutionIds) {
    const { value } = hand.cardsById[id];
    if (type === "exact") reveals[id] = exactValue(value);
    else if (type === "approx") reveals[id] = approximateValue(stats, value);
    else {
      const otherValues = hand.solutionIds.filter((other) => other !== id).map((other) => hand.cardsById[other].value);
      const range = shiftedRange(stats, value, { u: rangeShift(spec.dateUtc, level, id), otherValues });
      reveals[id] = { ...range, display: rangeDisplay(range) };
    }
  }
  return reveals;
}
