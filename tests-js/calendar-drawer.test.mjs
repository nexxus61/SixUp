// SixUp engine tests (Node built-in test runner, no dependencies, no network).
// Run: node --test tests-js/calendar-drawer.test.mjs

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  EPOCH_UTC, getArchiveDayNumbers, getDayNumber, getMonthDayRange, getUtcDateString, selectDailyPuzzleSpec,
} from "../src/engine/calendar.js";
import { drawDailyHand, pairPassesDrawRules } from "../src/engine/drawer.js";
import { deterministicShuffle, hashSeed, mulberry32 } from "../src/engine/prng.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifestRaw = readFileSync(join(ROOT, "data", "manifest.json"));
const manifest = JSON.parse(manifestRaw.toString("utf8"));
const categoryRaw = new Map(manifest.categories.map((c) => [c.id, readFileSync(join(ROOT, c.file))]));
const categories = new Map([...categoryRaw].map(([id, raw]) => [id, JSON.parse(raw.toString("utf8"))]));

function puzzle(day) {
  const spec = selectDailyPuzzleSpec(manifest, day);
  return { spec, hand: drawDailyHand(categories.get(spec.categoryId), spec.direction, spec.seed) };
}

// ---------------------------------------------------------------------------
// 1. 365-day stress test on the real pool
// ---------------------------------------------------------------------------
test("real pool: manifest is intact (31 categories, sha256 of every file)", () => {
  assert.equal(manifest.categoryCount, 31);
  assert.equal(manifest.categories.length, 31);
  assert.equal(manifest.itemCount, manifest.categories.reduce((s, c) => s + c.itemCount, 0));
  for (const c of manifest.categories) {
    assert.equal(createHash("sha256").update(categoryRaw.get(c.id)).digest("hex"), c.sha256, c.id);
    assert.equal(categories.get(c.id).items.length, c.itemCount, c.id);
    assert.deepEqual(categories.get(c.id).drawRules, c.drawRules, c.id);
  }
});

test("real pool: days 1..365 draw 6 unique cards with 0 drawRules violations", () => {
  const N = manifest.categories.length;
  const byDay = [];
  const methods = { random: 0, backtracking: 0 };
  for (let day = 1; day <= 365; day += 1) {
    const { spec, hand } = puzzle(day);
    const data = categories.get(spec.categoryId);
    byDay[day] = spec.categoryId;
    methods[hand.drawMeta.method] += 1;

    assert.equal(spec.dayNumber, day);
    assert.equal(spec.dateUtc, getUtcDateString(day));
    assert.equal(spec.file, `data/categories/${spec.categoryId}.json`);
    assert.equal(hand.categoryId, spec.categoryId);
    assert.equal(hand.direction, spec.direction);
    assert.equal(hand.sortLabel, data.directions[spec.direction]);
    assert.equal(hand.sourceNote, data.sourceNote);

    const ids = hand.solutionIds;
    assert.equal(ids.length, 6, `day ${day}`);
    assert.equal(new Set(ids).size, 6, `day ${day}: duplicate card`);
    assert.deepEqual([...hand.initialOrderIds].sort(), [...ids].sort(), `day ${day}`);
    assert.deepEqual(Object.keys(hand.cardsById).sort(), [...ids].sort(), `day ${day}`);
    const fixed = hand.initialOrderIds.filter((id, i) => id === ids[i]).length;
    assert.ok(fixed <= 3, `day ${day}: ${fixed} cards already in place`);

    const values = ids.map((id) => hand.cardsById[id].value);
    for (let i = 0; i < 6; i += 1) {
      for (let j = i + 1; j < 6; j += 1) {
        assert.ok(pairPassesDrawRules(values[i], values[j], data.drawRules),
          `day ${day} ${spec.categoryId}: ${values[i]} vs ${values[j]} breaks drawRules`);
      }
      if (i > 0) {                                                      // solution follows the direction
        assert.ok(spec.direction === "asc" ? values[i - 1] < values[i] : values[i - 1] > values[i],
          `day ${day}: solution not ${spec.direction}`);
      }
    }
    for (const id of ids) {                                              // cards come from the file
      const item = data.items.find((it) => it.id === id);
      assert.deepEqual(hand.cardsById[id], {
        id: item.id, label: item.label, sub: item.sub, value: item.value, display: item.display,
        sourceRef: item.sourceRef,
      });
    }
  }
  // no category twice within any 3 consecutive days (cycle boundaries included)
  for (let day = 1; day <= 363; day += 1) {
    assert.equal(new Set([byDay[day], byDay[day + 1], byDay[day + 2]]).size, 3, `days ${day}..${day + 2}`);
  }
  // every full cycle uses all 31 categories exactly once
  for (let start = 1; start + N - 1 <= 365; start += N) {
    assert.equal(new Set(byDay.slice(start, start + N)).size, N, `cycle starting day ${start}`);
  }
  assert.equal(methods.random + methods.backtracking, 365);
});

test("real pool: direction is normalSort in cycle 1 and reversed in cycle 2", () => {
  const normal = new Map(manifest.categories.map((c) => [c.id, c.normalSort]));
  const seen = { 0: new Map(), 1: new Map() };
  for (let day = 1; day <= 62; day += 1) {
    const spec = selectDailyPuzzleSpec(manifest, day);
    const base = normal.get(spec.categoryId);
    const opposite = base === "asc" ? "desc" : "asc";
    assert.equal(spec.cycleIndex, day <= 31 ? 0 : 1);
    assert.equal(spec.direction, day <= 31 ? base : opposite, `day ${day} ${spec.categoryId}`);
    seen[spec.cycleIndex].set(spec.categoryId, spec.direction);
  }
  for (const [id, dir] of seen[0]) {
    assert.equal(dir, normal.get(id));
    assert.notEqual(seen[1].get(id), dir, `${id} not reversed in cycle 2`);
  }
  assert.equal(selectDailyPuzzleSpec(manifest, 63).cycleIndex, 2);
  const capitals = [...Array(62).keys()].map((d) => selectDailyPuzzleSpec(manifest, d + 1))
    .filter((s) => s.categoryId === "capitals-latitude");
  assert.deepEqual(capitals.map((s) => s.direction), ["desc", "asc"]);    // normalSort desc, then asc
});

// ---------------------------------------------------------------------------
// 2. Determinism, archive, months, calendar
// ---------------------------------------------------------------------------
test("determinism: the same day gives the same puzzle; other days differ", () => {
  for (const day of [1, 2, 31, 32, 100, 365]) {
    assert.deepEqual(puzzle(day), puzzle(day), `day ${day}`);
  }
  const copy = JSON.parse(JSON.stringify(manifest));                    // order-independent of the file
  copy.categories.reverse();
  for (const day of [1, 45, 200]) {
    assert.deepEqual(selectDailyPuzzleSpec(copy, day), selectDailyPuzzleSpec(manifest, day));
  }
  assert.notDeepEqual(puzzle(1).hand.solutionIds, puzzle(2).hand.solutionIds);
  assert.notEqual(selectDailyPuzzleSpec(manifest, 1).seed, selectDailyPuzzleSpec(manifest, 2).seed);
});

test("getArchiveDayNumbers: Day 1, Day 4, Day 20", () => {
  assert.deepEqual(getArchiveDayNumbers(1), []);
  assert.deepEqual(getArchiveDayNumbers(0), []);
  assert.deepEqual(getArchiveDayNumbers(4), [3, 2, 1]);
  assert.deepEqual(getArchiveDayNumbers(8), [7, 6, 5, 4, 3, 2, 1]);
  assert.deepEqual(getArchiveDayNumbers(20), [19, 18, 17, 16, 15, 14, 13]);
  assert.deepEqual(getArchiveDayNumbers(20, 3), [19, 18, 17]);
});

test("getMonthDayRange: 2026-12 (epoch month) and 2027-01", () => {
  assert.deepEqual(getMonthDayRange(2026, 12),
    { seasonKey: "2026-12", startDay: 1, endDay: 11, totalDaysInMonth: 31, playableDays: 11 });
  assert.deepEqual(getMonthDayRange(2027, 1),
    { seasonKey: "2027-01", startDay: 12, endDay: 42, totalDaysInMonth: 31, playableDays: 31 });
  assert.deepEqual(getMonthDayRange(2027, 2),
    { seasonKey: "2027-02", startDay: 43, endDay: 70, totalDaysInMonth: 28, playableDays: 28 });
  assert.deepEqual(getMonthDayRange(2026, 11),
    { seasonKey: "2026-11", startDay: null, endDay: null, totalDaysInMonth: 30, playableDays: 0 });
  assert.equal(getMonthDayRange(2028, 2).totalDaysInMonth, 29);
  assert.throws(() => getMonthDayRange(2027, 13), RangeError);
});

test("launch epoch: Monday 2026-12-21 is SixUp #1", () => {
  assert.equal(EPOCH_UTC, "2026-12-21");
  assert.equal(new Date(`${EPOCH_UTC}T00:00:00Z`).getUTCDay(), 1, "a Monday");
  assert.equal(getDayNumber(new Date("2026-12-21T00:00:00Z")), 1);
  assert.equal(getUtcDateString(1), "2026-12-21");
  assert.equal(selectDailyPuzzleSpec(manifest, 1).dateUtc, "2026-12-21");
  assert.equal(selectDailyPuzzleSpec(manifest, getDayNumber(new Date("2026-12-21T12:00:00Z"))).dayNumber, 1);
  // the pre-launch test days (old #1–#6, 2026-12-15 … 2026-12-20) are before the epoch: no day of their own
  for (const date of ["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]) {
    assert.equal(getDayNumber(new Date(`${date}T12:00:00Z`)), 1, date);
    assert.notEqual(getUtcDateString(1), date);
  }
});

test("getDayNumber / getUtcDateString rotate at UTC midnight", () => {
  assert.equal(getDayNumber(new Date("2026-12-21T00:00:00Z")), 1);
  assert.equal(getDayNumber(new Date("2026-12-21T23:59:59.999Z")), 1);
  assert.equal(getDayNumber(new Date("2026-12-22T00:00:00Z")), 2);
  assert.equal(getDayNumber(new Date("2026-12-22T02:30:00+03:00")), 1);      // still Dec 21 in UTC
  assert.equal(getDayNumber(new Date("2026-12-27T12:00:00Z")), 7);
  assert.equal(getDayNumber(new Date("2027-01-01T12:00:00Z")), 12);
  assert.equal(getDayNumber(new Date("2026-01-01T00:00:00Z")), 1);           // before the epoch: Day 1
  assert.equal(getUtcDateString(7), "2026-12-27");
  assert.equal(getUtcDateString(12), "2027-01-01");
  assert.equal(getUtcDateString(366), "2027-12-21");
  for (const day of [1, 11, 12, 77, 400]) {
    assert.equal(getDayNumber(new Date(`${getUtcDateString(day)}T08:00:00Z`)), day);
  }
  assert.throws(() => getUtcDateString(0), RangeError);
  assert.throws(() => selectDailyPuzzleSpec(manifest, 0), RangeError);
});

// ---------------------------------------------------------------------------
// PRNG and drawer
// ---------------------------------------------------------------------------
test("prng: hashSeed, mulberry32, deterministicShuffle", () => {
  assert.equal(hashSeed("sixup"), hashSeed("sixup"));
  assert.equal(hashSeed(42), hashSeed("42"));
  assert.notEqual(hashSeed("sixup:day:1"), hashSeed("sixup:day:2"));
  assert.ok(Number.isInteger(hashSeed("ğüşöçı")) && hashSeed("ğüşöçı") >= 0 && hashSeed("ğüşöçı") < 2 ** 32);
  assert.throws(() => hashSeed(null), TypeError);
  const a = mulberry32(123);
  const b = mulberry32(123);
  const seq = Array.from({ length: 1000 }, () => a());
  assert.deepEqual(seq, Array.from({ length: 1000 }, () => b()));
  assert.ok(seq.every((x) => x >= 0 && x < 1));
  const input = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8]);
  const shuffled = deterministicShuffle(input, mulberry32(7));
  assert.deepEqual([...shuffled].sort((x, y) => x - y), [...input]);
  assert.deepEqual(shuffled, deterministicShuffle(input, mulberry32(7)));
  assert.notDeepEqual(shuffled, [...input]);
});

test("pairPassesDrawRules matches the Python pool audit rule", () => {
  const pct10 = { allowEqual: false, minGapPct: 10 };
  assert.equal(pairPassesDrawRules(100, 110, pct10), true);
  assert.equal(pairPassesDrawRules(100, 109, pct10), false);
  assert.equal(pairPassesDrawRules(-0.5, 0.3, { allowEqual: false, minGapAbs: 0.8 }), true);
  assert.equal(pairPassesDrawRules(50.43, 49.63, { allowEqual: false, minGapAbs: 0.8 }), true);  // float tolerance
  assert.equal(pairPassesDrawRules(50.43, 49.64, { allowEqual: false, minGapAbs: 0.8 }), false);
  assert.equal(pairPassesDrawRules(1900, 1900, { allowEqual: false, minGapAbs: 0 }), false);
  assert.equal(pairPassesDrawRules(1900, 1900, { allowEqual: true, minGapAbs: 0 }), true);
  assert.equal(pairPassesDrawRules(0, 0, { allowEqual: true, minGapPct: 5 }), false);
  assert.equal(pairPassesDrawRules(0, 3, { allowEqual: false, minGapPct: 5 }), true);
  assert.equal(pairPassesDrawRules(1999, 2000, { allowEqual: false, minGapAbs: 1 }), true);
});

function syntheticCategory(values, drawRules) {
  return {
    id: "synthetic", prompt: "Sort.", unit: "m", sourceNote: "Synthetic.",
    directions: { asc: "Low → High", desc: "High → Low" }, drawRules,
    items: values.map((value, i) => ({
      id: `Q${i + 1}`, label: `Item ${i + 1}`, sub: "Test", value, display: `${value} m`, sourceRef: `test ${i}`,
    })),
  };
}

test("drawer: backtracking fallback finds the only compatible hands", () => {
  // 194 crowded values (pairwise too close) and 6 spread values: random attempts almost never succeed
  const crowded = Array.from({ length: 194 }, (_, i) => 1000 + i / 100);
  const spread = [0, 100, 200, 300, 400, 500];
  const data = syntheticCategory([...crowded, ...spread], { allowEqual: false, minGapAbs: 50 });
  const hand = drawDailyHand(data, "desc", 99);
  assert.equal(hand.drawMeta.method, "backtracking");
  assert.equal(hand.drawMeta.attempts, 500);
  const values = hand.solutionIds.map((id) => hand.cardsById[id].value);
  assert.equal(new Set(hand.solutionIds).size, 6);
  for (let i = 1; i < 6; i += 1) assert.ok(values[i - 1] > values[i]);    // desc
  for (let i = 0; i < 6; i += 1) {
    for (let j = i + 1; j < 6; j += 1) assert.ok(pairPassesDrawRules(values[i], values[j], data.drawRules));
  }
  assert.deepEqual(drawDailyHand(data, "desc", 99), hand);                 // deterministic
});

test("drawer: impossible drawRules and bad input throw", () => {
  const tight = syntheticCategory([100, 101, 102, 103, 104, 105, 106, 107], { allowEqual: false, minGapAbs: 3 });
  assert.throws(() => drawDailyHand(tight, "asc", 1), /no 6 cards satisfy drawRules/);
  assert.throws(() => drawDailyHand(syntheticCategory([1, 2, 3, 4, 5], {}), "asc", 1), RangeError);
  const dup = syntheticCategory([1, 2, 3, 4, 5, 6, 7], { allowEqual: false, minGapAbs: 1 });
  dup.items[1].id = dup.items[0].id;
  assert.throws(() => drawDailyHand(dup, "asc", 1), /duplicate id/);
  assert.throws(() => drawDailyHand(syntheticCategory([1, 2, 3, 4, 5, 6], {}), "up", 1), RangeError);
});

test("drawer: start order never has 4+ cards in place; input data is not changed", () => {
  const data = syntheticCategory(Array.from({ length: 6 }, (_, i) => (i + 1) * 10), { allowEqual: false, minGapAbs: 1 });
  const before = JSON.stringify(data);
  for (let seed = 0; seed < 2000; seed += 1) {
    const hand = drawDailyHand(data, seed % 2 ? "asc" : "desc", seed);
    const fixed = hand.initialOrderIds.filter((id, i) => id === hand.solutionIds[i]).length;
    assert.ok(fixed <= 3, `seed ${seed}: ${fixed} in place`);
  }
  assert.equal(JSON.stringify(data), before);
});
