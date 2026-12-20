// SixUp — player statistics (pure: no DOM, no storage).
//
// Only finished, real Daily games count. Practice (archive) games, Sandbox games and broken records are
// ignored. Input records are the entries of the local result history (src/storage/localStore.js), one per
// finished game:
//   { dayNumber, mode: "daily", score, shieldIntact, categoryId, title, difficulty?, multiplier?, bonusThreshold?, ... }
// score is the 0..1000 base score. Phase 4B-3: Avg Score and Best use the final score (recomputed here — a
// stored finalScore is never trusted); a game without a level counts as Classic (×1.00). Phase 4B-3e: up to
// three games a day (Easy, Medium, Hard); the day's official result is its best game (highest final score,
// src/utils/dayBest.js). Played, Avg Score, Streak, Shield Kept, Best, the 5-band distribution (on the
// 0..1000 base score) and the average multiplier use the daily bests; the level summary counts every game.

import {
  computeFinalScore, DIFFICULTY_LEVELS, isValidBonusThreshold, isValidMultiplier, recomputeRecordScore, SCORING_VERSION,
} from "../engine/index.js";
import { pickDayBest } from "../utils/dayBest.js";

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
 * Level and score of a countable record: { difficulty: level|null, multiplier (max), maxMultiplier,
 * effectiveMultiplier, accuracy, finalScore }. A record with a broken level, multiplier or threshold counts as
 * Classic (×1.00, final = base); a record without a threshold is from before the accuracy brake (4B-3e).
 */
export function recordFinal(record) {
  const level = record.difficulty;
  const threshold = record.bonusThreshold ?? null;
  if (record.scoringVersion === SCORING_VERSION && DIFFICULTY_LEVELS.includes(level)) {
    try {                                    // Phase 4B-5: v2 records (errors, tool tax) — recomputed, never trusted
      const v2 = recomputeRecordScore({ ...record, baseScore: record.score, maxMultiplier: record.multiplier });
      return { difficulty: level, multiplier: record.multiplier, maxMultiplier: record.multiplier,
               effectiveMultiplier: v2.effectiveMultiplier, accuracy: null, finalScore: v2.finalScore };
    } catch {
      return { difficulty: null, multiplier: 1, maxMultiplier: 1, effectiveMultiplier: 1, accuracy: null,
               finalScore: record.score };
    }
  }
  if (DIFFICULTY_LEVELS.includes(level) && isValidMultiplier(record.multiplier, level)
      && (threshold === null || isValidBonusThreshold(threshold))) {
    const final = computeFinalScore(record.score, record.multiplier, { bonusThreshold: threshold });
    return { difficulty: level, multiplier: final.maxMultiplier, maxMultiplier: final.maxMultiplier,
             effectiveMultiplier: final.effectiveMultiplier, accuracy: final.accuracy, finalScore: final.finalScore };
  }
  return { difficulty: null, multiplier: 1, maxMultiplier: 1, effectiveMultiplier: 1, accuracy: null,
           finalScore: record.score };
}

/**
 * The official result of every day: { dayNumber, best, games } per day, oldest first. games holds one
 * game per level (the first record of a level wins; a classic game is its own slot); best is the game with the
 * highest final score (src/utils/dayBest.js).
 * @param {unknown[]} records history entries (anything else is ignored)
 * @param {number} todayDayNumber
 */
export function dailyResults(records, todayDayNumber) {
  const byDay = new Map();
  for (const record of Array.isArray(records) ? records : []) {
    if (!isCountableDailyRecord(record, todayDayNumber)) continue;
    const game = { ...record, ...recordFinal(record) };
    const slot = game.difficulty ?? "classic";
    if (!byDay.has(game.dayNumber)) byDay.set(game.dayNumber, new Map());
    const slots = byDay.get(game.dayNumber);
    if (!slots.has(slot)) slots.set(slot, game);                 // one result per level and day
  }
  return [...byDay.entries()].sort((a, b) => a[0] - b[0]).map(([dayNumber, slots]) => {
    const games = [...slots.values()];
    return { dayNumber, games, best: pickDayBest(games) };
  });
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
 * @returns {{played: number, games: number, avgScore: number, streak: number, bestStreak: number,
 *            shieldKeptPct: number, shieldKept: number,
 *            distribution: {id: string, label: string, count: number, ratio: number}[],
 *            best: null|{score: number, dayNumber: number, title: string, categoryId: string|null,
 *                        baseScore?: number, difficulty?: string, multiplier?: number, effectiveMultiplier?: number},
 *            modes: {easy: number, medium: number, hard: number, classic: number}, avgMultiplier: number,
 *            empty: boolean}}
 *   played counts days; games counts every finished game. avgScore, best.score, the distribution, shieldKept
 *   and avgMultiplier (mean effective multiplier, Classic = 1.00, rounded to 0.01) use each day's best game;
 *   modes counts every game by level. best carries baseScore / difficulty / multiplier (the maximum) /
 *   effectiveMultiplier when its game had a level.
 */
export function computeStats(records, todayDayNumber) {
  const days = dailyResults(records, todayDayNumber);
  const bests = days.map((day) => day.best);
  const played = days.length;
  const { current, best: bestStreak } = computeStreaks(days.map((d) => d.dayNumber), todayDayNumber);
  const counts = new Map(SCORE_BUCKETS.map((b) => [b.id, 0]));
  for (const g of bests) counts.set(scoreBucketId(g.score), counts.get(scoreBucketId(g.score)) + 1);
  const maxCount = Math.max(0, ...counts.values());
  const distribution = SCORE_BUCKETS.map((b) => ({
    id: b.id, label: b.label, count: counts.get(b.id), ratio: maxCount ? counts.get(b.id) / maxCount : 0,
  }));
  let best = null;
  for (const g of bests) {
    if (!best || g.finalScore > best.score) {              // ties keep the earliest day
      best = { score: g.finalScore, dayNumber: g.dayNumber, title: typeof g.title === "string" ? g.title : "",
               categoryId: typeof g.categoryId === "string" ? g.categoryId : null,
               ...(g.difficulty ? { baseScore: g.score, difficulty: g.difficulty, multiplier: g.maxMultiplier,
                                    effectiveMultiplier: g.effectiveMultiplier } : {}) };
    }
  }
  const modes = { easy: 0, medium: 0, hard: 0, classic: 0 };
  for (const day of days) for (const g of day.games) modes[g.difficulty ?? "classic"] += 1;
  const hundredths = bests.reduce((sum, g) => sum + Math.round(g.effectiveMultiplier * 100), 0);
  const shieldKept = bests.filter((g) => g.shieldIntact).length;
  return {
    played,
    games: days.reduce((sum, day) => sum + day.games.length, 0),
    avgScore: played ? Math.round(bests.reduce((sum, g) => sum + g.finalScore, 0) / played) : 0,
    streak: current,
    bestStreak,
    shieldKept,
    shieldKeptPct: played ? Math.round((shieldKept / played) * 100) : 0,
    distribution,
    best,
    modes,
    avgMultiplier: played ? Math.round(hundredths / played) / 100 : 0,
    empty: played === 0,
  };
}
