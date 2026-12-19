// SixUp — player statistics (pure: no DOM, no storage).
//
// Only finished, real Daily games count. Practice (archive) games, Sandbox games and broken records are
// ignored. Input records are the entries of the local result history (src/storage/localStore.js):
//   { dayNumber, mode: "daily", score, shieldIntact, categoryId, title, difficulty?, multiplier?, ... }
// score is the 0..1000 base score. Phase 4B-3: Avg Score and Best use the final score (base × the game's
// multiplier, recomputed here — a stored finalScore is never trusted); a game without a level counts as
// Classic (×1.00). The 5-band distribution stays on the 0..1000 base score.

import { applyMultiplier, DIFFICULTY_LEVELS, isValidMultiplier } from "../engine/index.js";

export const SCORE_BUCKETS = Object.freeze([
  Object.freeze({ id: "900-1000", label: "900–1000", min: 900, max: 1000 }),
  Object.freeze({ id: "750-899", label: "750–899", min: 750, max: 899 }),
  Object.freeze({ id: "600-749", label: "600–749", min: 600, max: 749 }),
  Object.freeze({ id: "400-599", label: "400–599", min: 400, max: 599 }),
  Object.freeze({ id: "0-399", label: "< 400", min: 0, max: 399 }),
]);

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** True for a record that may count: a finished real Daily game with a valid day and score. */
export function isCountableDailyRecord(record, todayDayNumber = Infinity) {
  if (!isObject(record)) return false;
  if (record.mode !== "daily" || record.sandbox === true || record.practice === true) return false;
  if (record.status !== undefined && record.status !== "finished") return false;
  const { dayNumber, score, shieldIntact } = record;
  if (!Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > todayDayNumber) return false;
  if (!Number.isInteger(score) || score < 0 || score > 1000) return false;
  return typeof shieldIntact === "boolean";
}

/**
 * Level and final score of a countable record: { difficulty: level|null, multiplier, finalScore }.
 * A record with a broken level or multiplier counts as Classic (×1.00, final = base).
 */
export function recordFinal(record) {
  const level = record.difficulty;
  if (DIFFICULTY_LEVELS.includes(level) && isValidMultiplier(record.multiplier, level)) {
    return { difficulty: level, multiplier: record.multiplier, finalScore: applyMultiplier(record.score, record.multiplier) };
  }
  return { difficulty: null, multiplier: 1, finalScore: record.score };
}

/** Score bucket id of a score (see SCORE_BUCKETS). */
export function scoreBucketId(score) {
  return SCORE_BUCKETS.find((b) => score >= b.min && score <= b.max)?.id ?? null;
}

/**
 * Current and best streak of consecutive UTC days.
 * The current streak runs back from today; when today is not played yet it runs back from yesterday
 * (so an unplayed today never breaks a live streak); when yesterday is missing too it is 0.
 * @param {number[]} dayNumbers completed daily days (any order, duplicates allowed)
 * @param {number} todayDayNumber
 */
export function computeStreaks(dayNumbers, todayDayNumber) {
  const days = new Set(dayNumbers.filter((d) => Number.isInteger(d) && d >= 1 && d <= todayDayNumber));
  let current = 0;
  const start = days.has(todayDayNumber) ? todayDayNumber : todayDayNumber - 1;
  for (let d = start; days.has(d); d -= 1) current += 1;
  let best = 0;
  for (const d of days) {
    if (days.has(d - 1)) continue;                         // only start counting at the first day of a run
    let length = 0;
    while (days.has(d + length)) length += 1;
    best = Math.max(best, length);
  }
  return { current, best: Math.max(best, current) };
}

/**
 * @param {unknown[]} records history entries (anything else is ignored)
 * @param {number} todayDayNumber getDayNumber(new Date())
 * @returns {{played: number, avgScore: number, streak: number, bestStreak: number, shieldKeptPct: number,
 *            shieldKept: number, distribution: {id: string, label: string, count: number, ratio: number}[],
 *            best: null|{score: number, dayNumber: number, title: string, categoryId: string|null,
 *                        baseScore?: number, difficulty?: string, multiplier?: number},
 *            modes: {easy: number, medium: number, hard: number, classic: number}, avgMultiplier: number,
 *            empty: boolean}}
 *   avgScore and best.score are final scores; best carries baseScore / difficulty / multiplier when its
 *   game had a level. avgMultiplier is the mean multiplier (Classic = 1.00), rounded to 0.01.
 */
export function computeStats(records, todayDayNumber) {
  const byDay = new Map();
  for (const record of Array.isArray(records) ? records : []) {
    if (!isCountableDailyRecord(record, todayDayNumber)) continue;
    if (!byDay.has(record.dayNumber)) byDay.set(record.dayNumber, record);   // one result per day
  }
  const games = [...byDay.values()].sort((a, b) => a.dayNumber - b.dayNumber)
    .map((g) => ({ ...g, ...recordFinal(g) }));
  const played = games.length;
  const { current, best: bestStreak } = computeStreaks(games.map((g) => g.dayNumber), todayDayNumber);
  const counts = new Map(SCORE_BUCKETS.map((b) => [b.id, 0]));
  for (const g of games) counts.set(scoreBucketId(g.score), counts.get(scoreBucketId(g.score)) + 1);
  const maxCount = Math.max(0, ...counts.values());
  const distribution = SCORE_BUCKETS.map((b) => ({
    id: b.id, label: b.label, count: counts.get(b.id), ratio: maxCount ? counts.get(b.id) / maxCount : 0,
  }));
  let best = null;
  for (const g of games) {
    if (!best || g.finalScore > best.score) {              // ties keep the earliest day
      best = { score: g.finalScore, dayNumber: g.dayNumber, title: typeof g.title === "string" ? g.title : "",
               categoryId: typeof g.categoryId === "string" ? g.categoryId : null,
               ...(g.difficulty ? { baseScore: g.score, difficulty: g.difficulty, multiplier: g.multiplier } : {}) };
    }
  }
  const modes = { easy: 0, medium: 0, hard: 0, classic: 0 };
  for (const g of games) modes[g.difficulty ?? "classic"] += 1;
  const multiplierSteps = games.reduce((sum, g) => sum + Math.round(g.multiplier * 20), 0);
  const shieldKept = games.filter((g) => g.shieldIntact).length;
  return {
    played,
    avgScore: played ? Math.round(games.reduce((sum, g) => sum + g.finalScore, 0) / played) : 0,
    streak: current,
    bestStreak,
    shieldKept,
    shieldKeptPct: played ? Math.round((shieldKept / played) * 100) : 0,
    distribution,
    best,
    modes,
    avgMultiplier: played ? Math.round((multiplierSteps / 20 / played) * 100) / 100 : 0,
    empty: played === 0,
  };
}
