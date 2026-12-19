// SixUp — data loader and future-day guard.
// Fetches ./data/manifest.json and the day's category file (paths relative to the page, so the app works
// both at "/" and under the GitHub Pages sub-path "/SixUp/") and builds the puzzle with the engine.

import {
  createPuzzle, drawDailyHand, getArchiveDayNumbers, selectDailyPuzzleSpec,
} from "../engine/index.js";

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
 * @returns {Promise<{manifest: object, spec: object, category: object, puzzle: object}>}
 */
export async function loadPuzzle({ dayNumber, baseUrl, fetchFn = globalThis.fetch?.bind(globalThis), manifest: known }) {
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
  return { manifest, spec, category, puzzle: createPuzzle(spec, hand) };
}
