#!/usr/bin/env node
// SixUp — 365-day difficulty calibration summary (Phase 4B-3b).
//
// Read-only: loads data/manifest.json and data/categories/*.json, builds the daily Easy / Medium / Hard
// hands of days 1..N with the engine (src/engine/difficulty.js, docs/game-rules.md §7) and prints, per
// level, the min / median / max multiplier, the mean E and how often the level sits at the ceiling of its
// own multiplier range (Easy ×1.40, Medium ×1.55, Hard ×1.75). No network, no writes except the optional
// GitHub Actions job summary ($GITHUB_STEP_SUMMARY), to which the same Markdown table is appended.
//
// Usage: node scripts/calibration_summary.mjs [--days 365] [--root PATH]

import { appendFileSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const args = { days: 365, root: resolve(HERE, "..") };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--days") args.days = Number(argv[++i]);
    else if (argv[i] === "--root") args.root = resolve(argv[++i]);
    else throw new Error(`unknown argument: ${argv[i]}`);
  }
  if (!Number.isInteger(args.days) || args.days < 1) throw new Error("--days must be a whole number >= 1");
  return args;
}

const median = (sorted) => (sorted.length % 2 ? sorted[(sorted.length - 1) / 2]
  : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2);

async function main() {
  const { days, root } = parseArgs(process.argv.slice(2));
  const engine = (file) => import(pathToFileURL(join(root, "src", "engine", file)).href);
  const { buildDailyDifficulties, DIFFICULTY_LEVELS, DIFFICULTY_LABELS, formatMultiplier, multiplierRange } = await engine("difficulty.js");
  const { selectDailyPuzzleSpec } = await engine("calendar.js");

  const manifest = JSON.parse(readFileSync(join(root, "data", "manifest.json"), "utf8"));
  const categories = new Map(manifest.categories.map((c) => [c.id, JSON.parse(readFileSync(join(root, c.file), "utf8"))]));
  const items = [...categories.values()].flatMap((c) => c.items);
  const enriched = items.filter((item) => "famePercentile" in item).length;

  const stats = Object.fromEntries(DIFFICULTY_LEVELS.map((level) => [level, { multipliers: [], expected: 0, stars: 0 }]));
  let ordered = 0;
  for (let day = 1; day <= days; day += 1) {
    const spec = selectDailyPuzzleSpec(manifest, day);
    const { levels } = buildDailyDifficulties(categories.get(spec.categoryId), spec);
    const [e, m, h] = DIFFICULTY_LEVELS.map((level) => levels[level].multiplier);
    if (e < m && m < h) ordered += 1;
    for (const level of DIFFICULTY_LEVELS) {
      stats[level].multipliers.push(levels[level].multiplier);
      stats[level].expected += levels[level].expectedErrors / days;
      stats[level].stars += levels[level].difficultyStars / days;
    }
  }

  const rows = DIFFICULTY_LEVELS.map((level) => {
    const values = [...stats[level].multipliers].sort((a, b) => a - b);
    const [, ceiling] = multiplierRange(level);
    const atCeiling = values.filter((v) => Math.abs(v - ceiling) < 1e-9).length;
    return {
      level: DIFFICULTY_LABELS[level], min: formatMultiplier(values[0]), median: formatMultiplier(median(values)),
      max: formatMultiplier(values.at(-1)), ceiling: formatMultiplier(ceiling),
      ceilingPct: `${((100 * atCeiling) / days).toFixed(1)} % (${atCeiling}/${days})`,
      distinct: new Set(values).size, meanE: stats[level].expected.toFixed(2), meanStars: stats[level].stars.toFixed(2),
    };
  });

  const lines = [
    `## ${days}-day difficulty calibration`,
    "",
    `- Pool: ${categories.size} categories, ${items.length} items, famePercentile on ${enriched}/${items.length} items` +
      (enriched === items.length ? "." : " (missing items count as neutral 0.5)."),
    `- Days with Easy < Medium < Hard multipliers: ${ordered}/${days}.`,
    "",
    "| Level | Min | Median | Max | Ceiling | At ceiling | Distinct | Mean E | Mean ★ |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ...rows.map((r) => `| ${r.level} | ${r.min} | ${r.median} | ${r.max} | ${r.ceiling} | ${r.ceilingPct} | ${r.distinct} | ${r.meanE} | ${r.meanStars} |`),
    "",
  ];
  const markdown = lines.join("\n");
  console.log(markdown);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  if (ordered !== days) {
    console.error(`FAILED: Easy < Medium < Hard broke on ${days - ordered} day(s)`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`FAILED: ${error.stack || error}`);
  process.exitCode = 1;
});
