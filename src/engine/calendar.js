// SixUp engine — UTC calendar, archive window, monthly seasons and daily category rotation.
// Pure ES2022: no DOM, no storage, no network. All dates are UTC.

import { deterministicShuffle, hashSeed, mulberry32 } from "./prng.js";

export const EPOCH_UTC = "2026-12-21";                      // Day #1: the public launch (Mon 21 Dec 2026)
export const DAY_MS = 86_400_000;
export const NO_REPEAT_DAYS = 3;                            // no category twice within 3 days
const EPOCH_MS = Date.parse(`${EPOCH_UTC}T00:00:00Z`);
const GENERIC_SORT_LABELS = { asc: "Lowest → Highest", desc: "Highest → Lowest" };

function utcMidnightMs(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new TypeError("expected a valid Date");
  }
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function assertDayNumber(dayNumber) {
  if (!Number.isInteger(dayNumber) || dayNumber < 1) {
    throw new RangeError(`dayNumber must be an integer >= 1 (got ${dayNumber})`);
  }
}

/** Raw (unclamped) day number of a UTC midnight timestamp; Day #1 = EPOCH_UTC. */
function dayNumberOfMs(ms) {
  return Math.floor((ms - EPOCH_MS) / DAY_MS) + 1;
}

/**
 * 1-based puzzle day for a moment in time, rotating at UTC midnight.
 * Moments before the epoch return 1 (the first puzzle).
 * @param {Date} [date]
 * @returns {number}
 */
export function getDayNumber(date = new Date()) {
  return Math.max(1, dayNumberOfMs(utcMidnightMs(date)));
}

/**
 * @param {number} dayNumber 1-based day
 * @returns {string} "YYYY-MM-DD" (UTC)
 */
export function getUtcDateString(dayNumber) {
  assertDayNumber(dayNumber);
  return new Date(EPOCH_MS + (dayNumber - 1) * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Archive (practice) days: yesterday back to max(1, today - windowDays), newest first.
 * @param {number} todayDayNumber
 * @param {number} [windowDays]
 * @returns {number[]}
 */
export function getArchiveDayNumbers(todayDayNumber, windowDays = 7) {
  if (!Number.isInteger(todayDayNumber) || todayDayNumber <= 1) return [];
  const oldest = Math.max(1, todayDayNumber - windowDays);
  const days = [];
  for (let day = todayDayNumber - 1; day >= oldest; day -= 1) days.push(day);
  return days;
}

/**
 * Puzzle days of one UTC calendar month (monthly season), clipped to the epoch.
 * A month that ends before the epoch has no playable day: startDay/endDay are null.
 * @param {number} year
 * @param {number} month 1..12
 * @returns {{seasonKey: string, startDay: number|null, endDay: number|null, totalDaysInMonth: number,
 *            playableDays: number}}
 */
export function getMonthDayRange(year, month) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError(`invalid year/month: ${year}-${month}`);
  }
  const firstMs = Date.UTC(year, month - 1, 1);
  const lastMs = Date.UTC(year, month, 0);                 // day 0 of next month = last day
  const totalDaysInMonth = new Date(lastMs).getUTCDate();
  const seasonKey = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
  const lastDay = dayNumberOfMs(lastMs);
  if (lastDay < 1) {
    return { seasonKey, startDay: null, endDay: null, totalDaysInMonth, playableDays: 0 };
  }
  const startDay = Math.max(1, dayNumberOfMs(firstMs));
  return { seasonKey, startDay, endDay: lastDay, totalDaysInMonth, playableDays: lastDay - startDay + 1 };
}

// --------------------------------------------------------------------------
// Daily category rotation
// --------------------------------------------------------------------------
const cycleCache = new WeakMap();                           // manifest -> { ids, cycles: string[][] }

function categoryIds(manifest) {
  const categories = manifest?.categories;
  if (!Array.isArray(categories) || categories.length < NO_REPEAT_DAYS * 2) {
    throw new TypeError("manifest.categories must list at least 6 categories");
  }
  const ids = categories.map((c) => c.id);
  if (new Set(ids).size !== ids.length) throw new TypeError("manifest category ids must be unique");
  return [...ids].sort();                                   // order-independent of the manifest file
}

/**
 * Category order of one cycle: a seeded shuffle; then the first NO_REPEAT_DAYS slots are
 * cleared of the previous cycle's last NO_REPEAT_DAYS categories by swapping each clash with
 * the first later slot that holds a category not in that tail.
 */
function buildCycle(ids, cycleIndex, previousCycle) {
  const order = deterministicShuffle(ids, mulberry32(hashSeed(`sixup:cycle:${cycleIndex}`)));
  if (!previousCycle) return order;
  const tail = new Set(previousCycle.slice(-NO_REPEAT_DAYS));
  for (let i = 0; i < NO_REPEAT_DAYS; i += 1) {
    if (!tail.has(order[i])) continue;
    const j = order.findIndex((id, k) => k >= NO_REPEAT_DAYS && !tail.has(id));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

function cycleOrder(manifest, cycleIndex) {
  let entry = cycleCache.get(manifest);
  if (!entry) {
    entry = { ids: categoryIds(manifest), cycles: [] };
    cycleCache.set(manifest, entry);
  }
  while (entry.cycles.length <= cycleIndex) {
    const n = entry.cycles.length;
    entry.cycles.push(buildCycle(entry.ids, n, n > 0 ? entry.cycles[n - 1] : null));
  }
  return entry.cycles[cycleIndex];
}

/**
 * The puzzle of one day: category (cycle rotation), direction and draw seed.
 * Direction: the category's normalSort on even cycles, the opposite on odd cycles.
 * sortLabel: the manifest entry's `directions[direction]` when present, else a generic label
 * (the category file's own `directions` text is returned by drawDailyHand).
 * @param {{categories: {id: string, title: string, file: string, normalSort: "asc"|"desc",
 *          directions?: {asc: string, desc: string}}[]}} manifest
 * @param {number} dayNumber
 */
export function selectDailyPuzzleSpec(manifest, dayNumber) {
  assertDayNumber(dayNumber);
  const ids = categoryIds(manifest);
  const n = ids.length;
  const cycleIndex = Math.floor((dayNumber - 1) / n);
  const posInCycle = (dayNumber - 1) % n;
  const categoryId = cycleOrder(manifest, cycleIndex)[posInCycle];
  const category = manifest.categories.find((c) => c.id === categoryId);
  if (category.normalSort !== "asc" && category.normalSort !== "desc") {
    throw new TypeError(`category ${categoryId}: normalSort must be asc or desc`);
  }
  const opposite = category.normalSort === "asc" ? "desc" : "asc";
  const direction = cycleIndex % 2 === 0 ? category.normalSort : opposite;
  const dateUtc = getUtcDateString(dayNumber);
  return {
    dayNumber,
    dateUtc,
    categoryId,
    title: category.title,
    file: category.file,
    direction,
    sortLabel: category.directions?.[direction] ?? GENERIC_SORT_LABELS[direction],
    seed: hashSeed(`sixup:day:${dateUtc}:${categoryId}:${direction}`),
    cycleIndex,
    posInCycle,
  };
}
