// SixUp engine — drawRules-compatible 6-card hand for one daily puzzle.
// Pure ES2022: no DOM, no storage, no network.

import { deterministicShuffle, hashSeed, mulberry32 } from "./prng.js";

export const HAND_SIZE = 6;
export const MAX_RANDOM_ATTEMPTS = 500;
export const MAX_FIXED_POINTS = 3;         // a start order with >= 4 cards already in place is reshuffled
const MAX_BACKTRACK_NODES = 1_000_000;
const EPS = 1e-9;                          // same tolerance as scripts/validate_data_pool.py

/**
 * The pair rule of scripts/validate_data_pool.py (pair_ok), one to one, including its
 * 1e-9 float tolerance (0.8° latitude gaps such as 50.43 vs 49.63 must pass):
 *   allowEqual false -> a !== b
 *   minGapAbs        -> |a - b| >= minGapAbs
 *   minGapPct        -> min(|a|, |b|) === 0 ? a !== b : |a - b| / min(|a|, |b|) * 100 >= minGapPct
 * @param {number} a
 * @param {number} b
 * @param {{allowEqual?: boolean, minGapAbs?: number, minGapPct?: number}} drawRules
 */
export function pairPassesDrawRules(a, b, drawRules) {
  const rules = drawRules ?? {};
  if (!rules.allowEqual && a === b) return false;
  const gap = Math.abs(a - b);
  if (rules.minGapAbs !== undefined && gap < rules.minGapAbs - EPS) return false;
  if (rules.minGapPct !== undefined) {
    const low = Math.min(Math.abs(a), Math.abs(b));
    if (low === 0) {
      if (a === b) return false;
    } else if ((gap / low) * 100 < rules.minGapPct - EPS) {
      return false;
    }
  }
  return true;
}

function handIsValid(values, rules) {
  for (let i = 0; i < values.length; i += 1) {
    for (let j = i + 1; j < values.length; j += 1) {
      if (!pairPassesDrawRules(values[i], values[j], rules)) return false;
    }
  }
  return true;
}

function sampleIndices(n, k, rng) {
  const pool = Array.from({ length: n }, (_, i) => i);
  for (let i = 0; i < k; i += 1) {                         // partial Fisher–Yates
    const j = i + Math.floor(rng() * (n - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, k);
}

/** Deterministic depth-first search in a seeded order: the first compatible 6-card set. */
function backtrack(values, rules, seed) {
  const order = deterministicShuffle(values.map((_, i) => i), mulberry32(hashSeed(`sixup:backtrack:${seed}`)));
  let nodes = 0;
  const chosen = [];
  function search(candidates) {
    if (chosen.length === HAND_SIZE) return true;
    for (let c = 0; c < candidates.length; c += 1) {
      if (candidates.length - c < HAND_SIZE - chosen.length) return false;
      nodes += 1;
      if (nodes > MAX_BACKTRACK_NODES) throw new Error("drawDailyHand: backtracking budget exceeded");
      const idx = candidates[c];
      chosen.push(idx);
      const next = [];
      for (let r = c + 1; r < candidates.length; r += 1) {
        if (pairPassesDrawRules(values[idx], values[candidates[r]], rules)) next.push(candidates[r]);
      }
      if (search(next)) return true;
      chosen.pop();
    }
    return false;
  }
  return search(order) ? [...chosen] : null;
}

function countFixedPoints(a, b) {
  let n = 0;
  for (let i = 0; i < a.length; i += 1) if (a[i] === b[i]) n += 1;
  return n;
}

/**
 * Draw the 6 cards of a daily puzzle.
 * Up to 500 seeded random attempts (6 distinct cards whose every pair passes drawRules), then a
 * deterministic backtracking search as a guaranteed fallback; throws when no 6-card hand exists.
 * @param {{id?: string, prompt?: string, unit?: string, sourceNote?: string,
 *          directions?: {asc: string, desc: string},
 *          drawRules: {allowEqual?: boolean, minGapAbs?: number, minGapPct?: number},
 *          items: {id: string, label: string, sub: string, value: number, display: string,
 *                  sourceRef: string}[]}} categoryData
 * @param {"asc"|"desc"} direction
 * @param {number} seed 32-bit seed (selectDailyPuzzleSpec().seed)
 */
export function drawDailyHand(categoryData, direction, seed) {
  if (direction !== "asc" && direction !== "desc") throw new RangeError(`direction must be asc or desc`);
  const items = categoryData?.items;
  if (!Array.isArray(items) || items.length < HAND_SIZE) {
    throw new RangeError(`category ${categoryData?.id}: needs at least ${HAND_SIZE} items`);
  }
  const ids = new Set();
  for (const item of items) {
    if (typeof item?.id !== "string" || ids.has(item.id)) throw new TypeError(`missing or duplicate id ${item?.id}`);
    if (typeof item.value !== "number" || !Number.isFinite(item.value)) {
      throw new TypeError(`item ${item.id}: value must be a finite number`);
    }
    ids.add(item.id);
  }
  const rules = categoryData.drawRules ?? {};
  const values = items.map((item) => item.value);
  const rng = mulberry32(seed);

  let picked = null;
  let attempts = 0;
  while (attempts < MAX_RANDOM_ATTEMPTS && !picked) {
    attempts += 1;
    const hand = sampleIndices(items.length, HAND_SIZE, rng);
    if (handIsValid(hand.map((i) => values[i]), rules)) picked = hand;
  }
  let method = "random";
  if (!picked) {
    picked = backtrack(values, rules, seed);
    method = "backtracking";
  }
  if (!picked) {
    throw new Error(`category ${categoryData.id}: no ${HAND_SIZE} cards satisfy drawRules together`);
  }

  const cards = picked.map((i) => items[i]);
  const ascending = [...cards].sort((x, y) => x.value - y.value || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  const solutionIds = (direction === "asc" ? ascending : ascending.reverse()).map((card) => card.id);

  let initialOrderIds = deterministicShuffle(solutionIds, rng);
  for (let tries = 0; countFixedPoints(initialOrderIds, solutionIds) > MAX_FIXED_POINTS && tries < 50; tries += 1) {
    initialOrderIds = deterministicShuffle(solutionIds, rng);
  }
  if (countFixedPoints(initialOrderIds, solutionIds) > MAX_FIXED_POINTS) {
    initialOrderIds = [...solutionIds.slice(1), solutionIds[0]];    // rotation: no card in place
  }

  const cardsById = {};
  for (const card of cards) {
    const { id, label, sub, value, display, sourceRef } = card;
    cardsById[id] = { id, label, sub, value, display, sourceRef };
  }
  return {
    categoryId: categoryData.id,
    prompt: categoryData.prompt,
    unit: categoryData.unit,
    sortLabel: categoryData.directions?.[direction],
    cardsById,
    initialOrderIds,
    solutionIds,
    direction,
    sourceNote: categoryData.sourceNote,
    drawMeta: { method, attempts },
  };
}
