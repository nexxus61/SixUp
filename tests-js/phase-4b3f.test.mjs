// SixUp 4B-3f tests — DIFFICULTY_TARGETS fine-tuning after the first real pageviews run (Easy hi 0.68 → 0.72,
// Medium hi 1.68 → 1.73, Hard unchanged), the E at which each level reaches its ceiling, the docs, and the
// enwiki redirect step of scripts/enrich_fame.py (checked as text; its behaviour is covered by the offline
// Python tests in tests/test_fame_redirects_offline.py). No network.
// Run: node --test "tests-js/**/*.test.mjs"

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  computeMultiplier, DIFFICULTY_LEVELS, DIFFICULTY_TARGETS, MODE_BASE_MULTIPLIER, MODE_DYNAMIC_RANGE, multiplierRange,
} from "../src/engine/index.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Smallest E (to 1e-6) at which a level's rounded multiplier reaches its ceiling. */
function ceilingE(level) {
  const ceiling = multiplierRange(level)[1];
  let lo = 0;
  let hi = 10;
  for (let i = 0; i < 60; i += 1) {
    const mid = (lo + hi) / 2;
    if (computeMultiplier(level, mid).multiplier === ceiling) hi = mid; else lo = mid;
  }
  return hi;
}

test("4B-3f targets: Easy 0.25…0.72, Medium 1.00…1.73, Hard 2.20…4.05 (unchanged)", () => {
  assert.deepEqual(DIFFICULTY_TARGETS, { easy: [0.25, 0.72], medium: [1.0, 1.73], hard: [2.2, 4.05] });
  for (const level of DIFFICULTY_LEVELS) assert.ok(Object.isFrozen(DIFFICULTY_TARGETS[level]), level);
  // the scale itself is untouched
  assert.deepEqual(MODE_BASE_MULTIPLIER, { easy: 1.0, medium: 1.3, hard: 1.7 });
  assert.deepEqual(MODE_DYNAMIC_RANGE, { easy: 0.4, medium: 0.65, hard: 0.8 });
});

test("4B-3f targets: the ceiling is reached from E = lo + (range − 0.025) / range · (hi − lo)", () => {
  // Easy ×1.40 from raw 1.375 → 0.25 + 0.9375 · 0.47 = 0.690625 (was 0.653125 with hi 0.68)
  // Medium ×1.95 from raw 1.925 → 1.00 + (0.625 / 0.65) · 0.73 = 1.701923… (was 1.653846… with hi 1.68)
  // Hard ×2.50 from raw 2.475 → 2.20 + (0.775 / 0.8) · 1.85 = 3.992187… (unchanged)
  const expected = { easy: 0.690625, medium: 1 + (0.625 / 0.65) * 0.73, hard: 2.2 + (0.775 / 0.8) * 1.85 };
  for (const level of DIFFICULTY_LEVELS) {
    assert.ok(Math.abs(ceilingE(level) - expected[level]) < 1e-6, `${level}: ${ceilingE(level)} vs ${expected[level]}`);
    const [, ceiling] = multiplierRange(level);
    assert.equal(computeMultiplier(level, expected[level] + 1e-6).multiplier, ceiling);
    assert.ok(computeMultiplier(level, expected[level] - 1e-3).multiplier < ceiling);
  }
  // the old Easy / Medium ceilings now sit one 0.05 step lower
  assert.equal(computeMultiplier("easy", 0.66).multiplier, 1.35);
  assert.equal(computeMultiplier("medium", 1.66).multiplier, 1.9);
});

test("4B-3f docs: rules §7, CLAUDE.md and the engine comment carry the new ranges and the measured shares", () => {
  const rules = readFileSync(join(ROOT, "docs", "game-rules.md"), "utf8");
  for (const phrase of ["| Easy | ×1.00 | +0.40 | 0.25 … 0.72 | ×1.00 … ×1.40 |",
                        "| Medium | ×1.30 | +0.65 | 1.00 … 1.73 | ×1.30 … ×1.95 |",
                        "| Hard | ×1.70 | +0.80 | 2.20 … 4.05 | ×1.70 … ×2.50 |",
                        "4B-3f fine-tuning", "10.1 % (37/365", "11.8 % (43/365", "8.5 % (31/365",
                        "15–25 % / 15–25 % / 5–10 %", "action=query&redirects=1"]) {
    assert.ok(rules.includes(phrase), `game-rules.md: ${phrase}`);
  }
  const claude = readFileSync(join(ROOT, "CLAUDE.md"), "utf8");
  assert.match(claude, /\| 4B-3f \|/);
  assert.match(claude, /Easy `0\.25…0\.72` \/ Medium `1\.00…1\.73` \/ Hard `2\.20…4\.05`/);
  const engine = readFileSync(join(ROOT, "src", "engine", "difficulty.js"), "utf8");
  assert.match(engine, /Phase 4B-3f/);
});

test("4B-3f pipeline: enrich_fame.py resolves enwiki redirects before the pageviews requests", () => {
  const script = readFileSync(join(ROOT, "scripts", "enrich_fame.py"), "utf8");
  assert.match(script, /REDIRECT_BATCH = 50/);
  assert.match(script, /"action": "query", "redirects": "1"/);
  assert.match(script, /REDIRECTS_SOURCE_PREFIX = "English Wikipedia API: redirect targets/);
  // the redirects are resolved before pageviews_for_category() is called in main()
  const main = script.slice(script.indexOf("def main("));
  assert.ok(main.indexOf("redirects_for_category(") > 0);
  assert.ok(main.indexOf("redirects_for_category(") < main.indexOf("pageviews_for_category("));
});
