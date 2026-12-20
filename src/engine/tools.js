// SixUp engine — tactical tools (Phase 4B-5): exact value, approximate value, shifted range and pairwise compare.
// Pure ES2022: no DOM, no storage, no network. Spec: docs/game-rules.md (v2, tactical tools).
//
// Every hand has 1 value tool (Easy: exact, Medium: approx, Hard: range) + 1 pairwise compare. Each one used
// costs TOOL_TAX_PCT[mode] of the effective multiplier (scoring.js). A value tool never targets a locked card;
// a compare needs two different cards, at least one of them unlocked. A result stays on its card(s) until the
// hand ends; the clock never stops.
//
// Category distribution (per category, all items):
//   P(x)  value → percentile in [0, 1], linear interpolation between the distinct values; each distinct value
//         sits at its tie-averaged rank / (n − 1) (the same z as difficulty.js percentileRanks).
//   Q(z)  the inverse: percentile → value, linear interpolation on the same points.
//   naturalResolution  10^−d, d = the most decimals of any value (capitals-latitude 0.01, everything else 1).
// Rounding to a step s always runs on integers scaled by 10^k (k = decimals of the value and the step), so
// 64.15 → 64.2 and −41.25 → −41.0 are exact, the same as the Python check in tests/test_tool_rounding_parity.py.

import { hashSeed } from "./prng.js";
import {
  APPROX_MIN_STEP_FACTOR, MAX_TAXED_TOOLS, RANGE_MAX_ATTEMPTS, RANGE_MAX_WIDTH_FACTOR, RANGE_MIN_DISTINCT,
  REVEAL_W, SHIELDS_MAX, TOOL_TAX_PCT, VALUE_TOOL,
} from "./scoring.js";

export const TOOL_TYPES = Object.freeze(["exact", "approx", "range", "compare"]);
export const VALUE_TOOL_TYPES = Object.freeze(["exact", "approx", "range"]);
/** Golden-ratio shift of u after a range collision: u = (u + φ⁻¹) mod 1. */
export const RANGE_U_SHIFT = 0.61803398875;
/** Widening step (percentile) while a range holds fewer than RANGE_MIN_DISTINCT distinct values. */
export const RANGE_WIDEN_STEP = 0.01;
const STEP_MANTISSAS = Object.freeze([1, 2, 5]);
const MAX_DECIMALS = 10;
const WIDTH_EPS = 1e-12;

function assertMode(mode) {
  if (!Object.hasOwn(SHIELDS_MAX, mode)) throw new RangeError(`mode must be easy, medium or hard (got ${mode})`);
}

function assertFinite(name, value) {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${name} must be a finite number`);
}

// ---------------------------------------------------------------------------------------------------------
// Exact decimal arithmetic on steps
// ---------------------------------------------------------------------------------------------------------
/** Decimals of a number as written (64.15 → 2, 1990 → 0, 0.02 → 2), at most 10. */
export function decimalsOf(x) {
  assertFinite("x", x);
  for (let d = 0; d < MAX_DECIMALS; d += 1) {
    const scaled = x * 10 ** d;
    if (Math.abs(scaled - Math.round(scaled)) <= 1e-9 * Math.max(1, Math.abs(scaled))) return d;
  }
  return MAX_DECIMALS;
}

/** v and s as integers on a common 10^k scale. */
function scaledPair(v, s) {
  const k = Math.max(decimalsOf(v), decimalsOf(s));
  const f = 10 ** k;
  return { V: Math.round(v * f), S: Math.round(s * f), f };
}

function assertStep(s) {
  assertFinite("step", s);
  if (!(s > 0)) throw new RangeError(`step must be > 0 (got ${s})`);
}

/**
 * c = floor((v + s/2) / s) · s — half always up (−2.5 → −2, 2.5 → 3), on integers scaled by 10^k:
 * floor((2V + S) / (2S)) · S / 10^k.
 */
export function roundHalfUpToStep(v, s) {
  assertFinite("v", v);
  assertStep(s);
  const { V, S, f } = scaledPair(v, s);
  return (Math.floor((2 * V + S) / (2 * S)) * S) / f;
}

/** Largest multiple of s at or below v (outward rounding of a range's lower end). */
export function floorToStep(v, s) {
  assertFinite("v", v);
  assertStep(s);
  const { V, S, f } = scaledPair(v, s);
  return (Math.floor(V / S) * S) / f;
}

/** Smallest multiple of s at or above v (outward rounding of a range's upper end). */
export function ceilToStep(v, s) {
  assertFinite("v", v);
  assertStep(s);
  const { V, S, f } = scaledPair(v, s);
  return (Math.ceil(V / S) * S) / f;
}

/** v + n·s, exact on the 10^k scale. */
export function addSteps(v, s, n) {
  const { V, S, f } = scaledPair(v, s);
  return (V + n * S) / f;
}

/** Equality of two category values on the decimal grid (no float noise). */
export function sameValue(a, b) {
  if (a === b) return true;
  const { V, S } = scaledPair(a, b);
  return V === S;
}

/** The "nice" steps {1, 2, 5} × 10^n from minStep (inclusive) up to the first step above maxSpan, ascending. */
export function niceSteps(minStep, maxSpan) {
  assertStep(minStep);
  const top = Math.max(minStep, maxSpan);
  const steps = [];
  for (let e = Math.floor(Math.log10(minStep)) - 1; ; e += 1) {
    for (const m of STEP_MANTISSAS) {
      const s = e >= 0 ? m * 10 ** e : m / 10 ** -e;           // m / 10^n: the closest double to the decimal
      if (s >= minStep * (1 - 1e-9)) steps.push(s);
      if (s > top) return steps;
    }
  }
}

// ---------------------------------------------------------------------------------------------------------
// Category distribution
// ---------------------------------------------------------------------------------------------------------
const statsCache = new WeakMap();

/**
 * Percentile model of a whole category: P, Q, min, max, natural resolution and each item's value.
 * Cached per category object.
 * @param {{id?: string, items: {id: string, value: number}[]}} categoryData
 */
export function buildCategoryStats(categoryData) {
  if (categoryData && statsCache.has(categoryData)) return statsCache.get(categoryData);
  const items = categoryData?.items;
  if (!Array.isArray(items) || items.length === 0) throw new TypeError("category needs a non-empty items array");
  const values = items.map((item) => {
    assertFinite(`item ${item?.id} value`, item?.value);
    return item.value;
  });
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const xs = [];
  const zs = [];
  for (let start = 0; start < n;) {
    let end = start;
    while (end + 1 < n && sorted[end + 1] === sorted[start]) end += 1;
    xs.push(sorted[start]);
    zs.push(n === 1 ? 0.5 : (start + end) / 2 / (n - 1));
    start = end + 1;
  }
  const decimals = Math.max(...values.map(decimalsOf));
  const last = xs.length - 1;
  const P = (x) => {
    if (x <= xs[0]) return zs[0];
    if (x >= xs[last]) return zs[last];
    let lo = 0;
    let hi = last;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] <= x) lo = mid; else hi = mid;
    }
    return zs[lo] + ((x - xs[lo]) / (xs[hi] - xs[lo])) * (zs[hi] - zs[lo]);
  };
  const Q = (z) => {
    if (z <= zs[0]) return xs[0];
    if (z >= zs[last]) return xs[last];
    let lo = 0;
    let hi = last;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (zs[mid] <= z) lo = mid; else hi = mid;
    }
    return xs[lo] + ((z - zs[lo]) / (zs[hi] - zs[lo])) * (xs[hi] - xs[lo]);
  };
  /** Distinct values with a percentile inside [zLo, zHi]. */
  const distinctBetween = (zLo, zHi) => zs.filter((z) => z >= zLo - WIDTH_EPS && z <= zHi + WIDTH_EPS).length;
  const stats = Object.freeze({
    categoryId: categoryData.id ?? null,
    unit: categoryData.unit ?? null,
    count: n,
    distinctValues: Object.freeze(xs),
    min: xs[0],
    max: xs[last],
    decimals,
    naturalResolution: decimals === 0 ? 1 : 1 / 10 ** decimals,
    valueById: new Map(items.map((item) => [item.id, item.value])),
    P,
    Q,
    distinctBetween,
  });
  if (categoryData && typeof categoryData === "object") statsCache.set(categoryData, stats);
  return stats;
}

// ---------------------------------------------------------------------------------------------------------
// Value tools
// ---------------------------------------------------------------------------------------------------------
/** Exact value (Easy, w = 0): the card's true value. */
export function exactValue(value) {
  assertFinite("value", value);
  return { type: "exact", value };
}

/**
 * Approximate value (Medium, w = 0.10): the largest nice step s ({1, 2, 5} × 10^n, s ≥ 2 × natural resolution)
 * whose cell [c − s/2, c + s/2) around c = halfUp(v / s) · s spans at most 0.10 of the category's percentile
 * scale; when no step qualifies, the smallest allowed one. Shown as "~c".
 * 4B-5 decisions: (a) a candidate's center must lie inside the category's [min, max] — beyond the extremes P is
 * flat, so a huge cell would pass the 0.10 test and show a number no card can have ("~$0" for an $8 B GDP,
 * "~−50°" for −41.3°); such steps are skipped (the step choice keeps it inside, nothing is clamped to the exact
 * min / max), also for the smallest-step fallback (the smallest step whose center is inside; `fits: false`).
 * (b) In a year category a center of 0 for a value ≠ 0 moves one step finer, again while still 0 (−490: ~0 at
 * 2000 / 1000 → ~500 BCE at 500; `yearZeroGuard: true`); other units keep "~0" (0° latitude).
 * @returns {{type: "approx", center: number, step: number, cellWidth: number}}
 */
export function approximateValue(stats, value) {
  assertFinite("value", value);
  const minStep = APPROX_MIN_STEP_FACTOR * stats.naturalResolution;
  const steps = niceSteps(minStep, 10 * Math.max(stats.max - stats.min, minStep));
  const isYear = stats.unit === "year";
  const candidates = [];
  for (const step of steps) {
    const center = roundHalfUpToStep(value, step);
    if (center < stats.min || center > stats.max) continue;          // never outside the category
    candidates.push({ center, step, cellWidth: stats.P(center + step / 2) - stats.P(center - step / 2) });
  }
  if (!candidates.length) throw new RangeError(`no approximate value for ${value}`);
  let index = -1;
  candidates.forEach((c, i) => { if (c.cellWidth <= REVEAL_W.approx + WIDTH_EPS) index = i; });
  const fits = index >= 0;
  if (!fits) index = 0;                                                // the smallest allowed step
  let yearZeroGuard = false;
  while (isYear && value !== 0 && candidates[index].center === 0 && index > 0) {
    index -= 1;                                                        // one step finer: −490 → ~500 BCE
    yearZeroGuard = true;
  }
  return { type: "approx", ...candidates[index], fits, yearZeroGuard };
}

/** Deterministic range shift u = hash(date, mode, cardId) ∈ [0, 1): the same for every player of the day. */
export function rangeShift(dateUtc, mode, cardId) {
  assertMode(mode);
  return hashSeed(`sixup:tool:range:${dateUtc}:${mode}:${cardId}`) / 2 ** 32;
}

/** Percentile window [zLo, zHi] of width w around z, shifted by u and moved inside [0, 1] (steps 1–3). */
function rangeWindow(stats, z, u, w) {
  let zLo = z - u * w;
  let zHi = zLo + w;
  if (zLo < 0) { zLo = 0; zHi = w; }
  if (zHi > 1) { zHi = 1; zLo = 1 - w; }
  while (stats.distinctBetween(zLo, zHi) < RANGE_MIN_DISTINCT && (zLo > 0 || zHi < 1)) {
    zLo = Math.max(0, zLo - RANGE_WIDEN_STEP);
    zHi = Math.min(1, zHi + RANGE_WIDEN_STEP);
  }
  return { zLo, zHi };
}

function describeRange(stats, lo, hi, step) {
  const loHidden = lo <= stats.min;
  const hiHidden = hi >= stats.max;
  const kind = loHidden && !hiHidden ? "atMost" : hiHidden && !loHidden ? "atLeast" : "between";
  return { lo, hi, step, loHidden, hiHidden, kind, actualWidth: stats.P(hi) - stats.P(lo) };
}

/** Distinct category values inside [lo, hi]. */
const distinctInside = (stats, lo, hi) => stats.distinctValues.filter((x) => x >= lo && x <= hi).length;

/**
 * Steps 4–6: values of the window, rounded outward to a nice step, finer while wider than 1.5·w.
 * Step 7a (4B-5 decision): when that range collides (a shown end on another card's value, or both ends on the
 * category bounds), the finer steps are tried first — each still keeps lo ≤ v ≤ hi, lo < hi, ≥ 3 distinct
 * values, a width ≤ 1.5·w (a finer grid is not nested in a coarser one) and a step ≥ the natural resolution. At the ends of a category the window is pinned to [0, w] or
 * [1 − w, 1] whatever u is, so a new u alone cannot clear such a collision.
 */
function roundRange(stats, value, zLo, zHi, w, otherValues) {
  const rawLo = Math.min(stats.Q(zLo), value);
  const rawHi = Math.max(stats.Q(zHi), value);
  const steps = niceSteps(stats.naturalResolution, Math.max(rawHi - rawLo, stats.naturalResolution));
  const build = (step) => {
    const lo = floorToStep(rawLo, step);
    let hi = ceilToStep(rawHi, step);
    if (sameValue(lo, hi)) hi = addSteps(lo, step, 1);
    return describeRange(stats, lo, hi, step);
  };
  let i = 0;
  steps.forEach((s, k) => { if (s <= rawHi - rawLo) i = k; });
  let result = build(steps[i]);
  while (i > 0 && result.actualWidth > RANGE_MAX_WIDTH_FACTOR * w + WIDTH_EPS) {
    i -= 1;
    result = build(steps[i]);
  }
  if (rangeIsClean(result, otherValues)) return result;
  for (let j = i - 1; j >= 0; j -= 1) {
    const finer = build(steps[j]);
    if (rangeIsClean(finer, otherValues) && distinctInside(stats, finer.lo, finer.hi) >= RANGE_MIN_DISTINCT
        && finer.actualWidth <= RANGE_MAX_WIDTH_FACTOR * w + WIDTH_EPS
        && finer.lo <= value && value <= finer.hi && finer.lo < finer.hi) {
      return { ...finer, refined: true };
    }
  }
  return result;
}

const rangeIsClean = (range, otherValues) => !(range.loHidden && range.hiHidden)
  && rangeCollisions(range, otherValues).length === 0;

/** Step 8 on one step: the window rounded outward to `step`, colliding ends pushed out until free or on a bound. */
function pushOutward(stats, { zLo, zHi }, value, step, otherValues) {
  let lo = floorToStep(Math.min(stats.Q(zLo), value), step);
  let hi = ceilToStep(Math.max(stats.Q(zHi), value), step);
  if (sameValue(lo, hi)) hi = addSteps(lo, step, 1);
  let range = describeRange(stats, lo, hi, step);
  for (let guard = 0; guard < 1_000_000; guard += 1) {
    const hits = rangeCollisions(range, otherValues);
    if (hits.length === 0) break;
    if (hits.includes("lo")) lo = addSteps(lo, step, -1);
    if (hits.includes("hi")) hi = addSteps(hi, step, 1);
    range = describeRange(stats, lo, hi, step);
  }
  if (range.loHidden && range.hiHidden) return null;
  if (distinctInside(stats, range.lo, range.hi) < RANGE_MIN_DISTINCT) return null;
  return range;
}

/** Shown ends that equal the value of another card of the hand (a hidden one-sided end never collides). */
function rangeCollisions(range, otherValues) {
  const hits = [];
  if (!range.loHidden && otherValues.some((x) => sameValue(x, range.lo))) hits.push("lo");
  if (!range.hiHidden && otherValues.some((x) => sameValue(x, range.hi))) hits.push("hi");
  return hits;
}

/**
 * Shifted range (Hard, w = 0.25). Steps (in this order):
 *   1. u = hash(date, mode, cardId) ∈ [0, 1)   2. z_lo = z − u·w, z_hi = z_lo + w   3. moved inside [0, 1]
 *   4. widened until it holds RANGE_MIN_DISTINCT distinct values   5. Q(z) → values rounded outward to a nice
 *   step (lo down, hi up; lo ≤ v ≤ hi, lo < hi)   6. a finer step while P(hi) − P(lo) > 1.5·w
 *   7. a shown end equal to another card of the hand (or both ends on the category bounds): first the finer
 *      steps of the same window (7a, `refined: true`), then u = (u + 0.61803398875) mod 1, back to step 1;
 *      at most RANGE_MAX_ATTEMPTS tries
 *   8. after that, the first try's colliding end is pushed outward one step at a time until it is free or
 *      reaches the category bound (this overrides the 1.5·w limit; actualWidth and fallbackUsed are kept);
 *      4B-5 decision: the push runs with the display step and each finer step, and the narrowest range wins
 *   9. an end on the category minimum shows "≤ hi" (atMost), on the maximum "≥ lo" (atLeast).
 * @param {object} stats buildCategoryStats()
 * @param {number} value the card's value
 * @param {{u: number, otherValues: readonly number[], w?: number}} options
 * @returns {{type: "range", lo: number, hi: number, step: number, loHidden: boolean, hiHidden: boolean,
 *            kind: "between"|"atMost"|"atLeast", actualWidth: number, refined: boolean, fallbackUsed: boolean,
 *            attempts: number,
 *            u: number}}
 */
export function shiftedRange(stats, value, { u, otherValues = [], w = REVEAL_W.range }) {
  assertFinite("value", value);
  if (!(u >= 0 && u < 1)) throw new RangeError(`u must be in [0, 1) (got ${u})`);
  const z = stats.P(value);
  let shift = u;
  let first = null;
  for (let attempt = 1; attempt <= RANGE_MAX_ATTEMPTS; attempt += 1) {
    const { zLo, zHi } = rangeWindow(stats, z, shift, w);
    const range = roundRange(stats, value, zLo, zHi, w, otherValues);
    first ??= { range, u: shift, window: { zLo, zHi } };
    if (rangeIsClean(range, otherValues)) {
      return { type: "range", refined: false, ...range, fallbackUsed: false, attempts: attempt, u: shift };
    }
    shift = (shift + RANGE_U_SHIFT) % 1;
  }
  // Step 8: push each colliding end outward one step at a time — with the display step and, 4B-5 decision, with
  // every finer step of the same window too; the narrowest result wins (ties: the coarser step).
  let range = null;
  const steps = niceSteps(stats.naturalResolution, first.range.step).filter((s) => s <= first.range.step + WIDTH_EPS);
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const pushed = pushOutward(stats, first.window, value, steps[i], otherValues);
    if (pushed && (!range || pushed.actualWidth < range.actualWidth - WIDTH_EPS)) range = pushed;
  }
  range ??= first.range;
  return { type: "range", refined: false, ...range, fallbackUsed: true, attempts: RANGE_MAX_ATTEMPTS, u: first.u };
}

/**
 * Plain (language-neutral) text of a range: "1840–1870", "≤ 1850", "≥ 35000000". The UI formats the numbers
 * itself through `format`.
 */
export function rangeDisplay(range, format = String) {
  if (range.kind === "atMost") return `≤ ${format(range.hi)}`;
  if (range.kind === "atLeast") return `≥ ${format(range.lo)}`;
  return `${format(range.lo)}–${format(range.hi)}`;
}

/** "~1990" (the UI formats the number and unit through `format`). */
export const approxDisplay = (approx, format = String) => `~${format(approx.center)}`;

// ---------------------------------------------------------------------------------------------------------
// Pairwise compare
// ---------------------------------------------------------------------------------------------------------
/**
 * Which of two cards comes first in the category's sort direction. Equal values show "=" but are never refunded:
 * the lock engine accepts only one order of equal cards (ties sorted by id), and the daily pool deals no
 * equal pair (0 in 730 days × 3 levels), so the tax stays.
 * @returns {{type: "compare", ahead: string|null, behind: string|null, equal: boolean, symbol: "<"|"="}}
 */
export function compareCards(cardA, cardB, direction) {
  if (direction !== "asc" && direction !== "desc") throw new RangeError("direction must be asc or desc");
  if (!cardA || !cardB || cardA.id === cardB.id) throw new RangeError("compare needs two different cards");
  assertFinite("value", cardA.value);
  assertFinite("value", cardB.value);
  if (sameValue(cardA.value, cardB.value)) {
    return { type: "compare", ahead: null, behind: null, equal: true, symbol: "=" };
  }
  const aFirst = direction === "asc" ? cardA.value < cardB.value : cardA.value > cardB.value;
  const [ahead, behind] = aFirst ? [cardA.id, cardB.id] : [cardB.id, cardA.id];
  return { type: "compare", ahead, behind, equal: false, symbol: "<" };
}

// ---------------------------------------------------------------------------------------------------------
// Tool rights and one tool use
// ---------------------------------------------------------------------------------------------------------
/** The tools of a level: its value tool + compare, each with the level's tax. */
export function toolSet(mode) {
  assertMode(mode);
  return Object.freeze({ value: VALUE_TOOL[mode], compare: "compare", taxPct: TOOL_TAX_PCT[mode],
                         maxTaxed: MAX_TAXED_TOOLS });
}

/**
 * Can this tool be used now? Reasons: "unknown-tool", "wrong-level-tool", "already-used", "bad-targets",
 * "locked-target" (a value tool on a locked card), "both-locked" (a compare of two locked cards), "same-card".
 * @param {{mode: string, type: string, targets: readonly string[], toolsUsed?: readonly {type: string}[],
 *          lockedIds?: Iterable<string>, cardIds?: Iterable<string>}} request
 * @returns {{ok: true}|{ok: false, reason: string}}
 */
export function checkToolUse({ mode, type, targets, toolsUsed = [], lockedIds = [], cardIds = null }) {
  assertMode(mode);
  if (!TOOL_TYPES.includes(type)) return { ok: false, reason: "unknown-tool" };
  const isValue = type !== "compare";
  if (isValue && type !== VALUE_TOOL[mode]) return { ok: false, reason: "wrong-level-tool" };
  const slot = isValue ? "value" : "compare";
  if (toolsUsed.some((used) => (used.type === "compare" ? "compare" : "value") === slot)) {
    return { ok: false, reason: "already-used" };
  }
  const known = cardIds ? new Set(cardIds) : null;
  if (!Array.isArray(targets) || targets.length !== (isValue ? 1 : 2)
      || targets.some((id) => typeof id !== "string" || (known && !known.has(id)))) {
    return { ok: false, reason: "bad-targets" };
  }
  const locked = new Set(lockedIds);
  if (isValue) return locked.has(targets[0]) ? { ok: false, reason: "locked-target" } : { ok: true };
  if (targets[0] === targets[1]) return { ok: false, reason: "same-card" };
  if (locked.has(targets[0]) && locked.has(targets[1])) return { ok: false, reason: "both-locked" };
  return { ok: true };
}

/**
 * Use one tool: checks the rights (throws on a refused use) and returns the toolsUsed[] entry
 * { type, targets, result, taxPct, refunded, usedAtSec }.
 * @param {{mode: string, dateUtc: string, type: string, targets: string[], cardsById: Record<string,
 *          {id: string, value: number}>, direction: "asc"|"desc", stats: object, toolsUsed?: object[],
 *          lockedIds?: Iterable<string>, usedAtSec: number}} request
 */
export function useTool({ mode, dateUtc, type, targets, cardsById, direction, stats, toolsUsed = [], lockedIds = [],
                          usedAtSec }) {
  const check = checkToolUse({ mode, type, targets, toolsUsed, lockedIds, cardIds: Object.keys(cardsById) });
  if (!check.ok) throw new RangeError(`tool ${type} refused: ${check.reason}`);
  assertFinite("usedAtSec", usedAtSec);
  let result;
  if (type === "compare") {
    result = compareCards(cardsById[targets[0]], cardsById[targets[1]], direction);
  } else {
    const card = cardsById[targets[0]];
    if (type === "exact") result = exactValue(card.value);
    else if (type === "approx") result = approximateValue(stats, card.value);
    else {
      const otherValues = Object.values(cardsById).filter((c) => c.id !== card.id).map((c) => c.value);
      result = shiftedRange(stats, card.value, { u: rangeShift(dateUtc, mode, card.id), otherValues });
    }
  }
  return { type, targets: [...targets], result, taxPct: TOOL_TAX_PCT[mode], refunded: false, usedAtSec };
}
