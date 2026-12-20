#!/usr/bin/env node
// SixUp — 365-day difficulty calibration summary (Phase 4B-3b, scale 4B-3c, disjoint draw 4B-3e).
//
// Read-only: loads data/manifest.json and data/categories/*.json, builds the daily Easy / Medium / Hard
// hands of days 1..N with the engine (src/engine/difficulty.js, docs/game-rules.md §7) and prints, per
// level, the min / median / max multiplier, the mean E, the 1–5 star distribution and how often the level
// sits at the ceiling of its own multiplier range (Easy ×1.40, Medium ×1.95, Hard ×2.50) — over all days
// and over the days whose category carries real fame data (not every item at the neutral 0.5); the target
// for the latter is roughly 5–10 % per level. Phase 4B-3e: it also checks that every day deals 18 different
// cards (Easy, Medium and Hard share none) and names the fame data it ran on (Wikipedia pageviews + Vital
// Articles from scripts/enrich_fame.py 4B-3d, or the older sitelinks ranks). No network, no writes except the
// optional GitHub Actions job summary ($GITHUB_STEP_SUMMARY), to which the same Markdown is appended.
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

const CEILING_BAND_PCT = [5, 10];

const median = (sorted) => (sorted.length % 2 ? sorted[(sorted.length - 1) / 2]
  : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2);

async function main() {
  const { days, root } = parseArgs(process.argv.slice(2));
  const engine = (file) => import(pathToFileURL(join(root, "src", "engine", file)).href);
  const { buildDailyDifficulties, DIFFICULTY_LEVELS, DIFFICULTY_LABELS, famePercentileOf, formatMultiplier, multiplierRange,
          NEUTRAL_FAME } = await engine("difficulty.js");
  const { selectDailyPuzzleSpec } = await engine("calendar.js");

  const manifest = JSON.parse(readFileSync(join(root, "data", "manifest.json"), "utf8"));
  const categories = new Map(manifest.categories.map((c) => [c.id, JSON.parse(readFileSync(join(root, c.file), "utf8"))]));
  const items = [...categories.values()].flatMap((c) => c.items);
  const enriched = items.filter((item) => "famePercentile" in item).length;
  // A category whose items all count as the neutral 0.5 has no real fame data (no QIDs, or not enriched yet).
  const neutralCategories = [...categories.values()].filter((c) => c.items.every((item) => famePercentileOf(item) === NEUTRAL_FAME))
    .map((c) => c.id).sort();
  // 4B-3d data: enrich_fame.py adds a "Wikimedia Pageviews API: …" entry to the sources of every category.
  const popularity = [...categories.values()].filter((c) => (c.sources ?? [])
    .some((source) => String(source?.name ?? "").startsWith("Wikimedia Pageviews API"))).length;
  const fameData = popularity === categories.size ? "Wikipedia pageviews + Vital Articles (4B-3d)"
    : popularity === 0 ? "Wikidata sitelinks ranks (4B-3c; pageviews not written yet)"
      : `mixed: pageviews on ${popularity}/${categories.size} categories`;

  const stats = Object.fromEntries(DIFFICULTY_LEVELS.map((level) => [level, {
    multipliers: [], realFameMultipliers: [], expected: 0, stars: 0, starCounts: [0, 0, 0, 0, 0],
  }]));
  let ordered = 0;
  let disjoint = 0;
  let realFameDays = 0;
  for (let day = 1; day <= days; day += 1) {
    const spec = selectDailyPuzzleSpec(manifest, day);
    const realFame = !neutralCategories.includes(spec.categoryId);
    if (realFame) realFameDays += 1;
    const { levels } = buildDailyDifficulties(categories.get(spec.categoryId), spec);
    const [e, m, h] = DIFFICULTY_LEVELS.map((level) => levels[level].multiplier);
    if (e < m && m < h) ordered += 1;
    if (new Set(DIFFICULTY_LEVELS.flatMap((level) => levels[level].hand.solutionIds)).size === 18) disjoint += 1;
    for (const level of DIFFICULTY_LEVELS) {
      stats[level].multipliers.push(levels[level].multiplier);
      if (realFame) stats[level].realFameMultipliers.push(levels[level].multiplier);
      stats[level].expected += levels[level].expectedErrors / days;
      stats[level].stars += levels[level].difficultyStars / days;
      stats[level].starCounts[levels[level].difficultyStars - 1] += 1;
    }
  }

  const share = (count, total) => `${total ? ((100 * count) / total).toFixed(1) : "0.0"} % (${count}/${total})`;
  const outsideBand = [];
  const rows = DIFFICULTY_LEVELS.map((level) => {
    const values = [...stats[level].multipliers].sort((a, b) => a - b);
    const [, ceiling] = multiplierRange(level);
    const isCeiling = (v) => Math.abs(v - ceiling) < 1e-9;
    const atCeiling = values.filter(isCeiling).length;
    const realAtCeiling = stats[level].realFameMultipliers.filter(isCeiling).length;
    const realPct = realFameDays ? (100 * realAtCeiling) / realFameDays : 0;
    if (realPct < CEILING_BAND_PCT[0] || realPct > CEILING_BAND_PCT[1]) outsideBand.push(`${DIFFICULTY_LABELS[level]} ${realPct.toFixed(1)} %`);
    return {
      level: DIFFICULTY_LABELS[level], min: formatMultiplier(values[0]), median: formatMultiplier(median(values)),
      max: formatMultiplier(values.at(-1)), ceiling: formatMultiplier(ceiling),
      ceilingPct: share(atCeiling, days), realCeilingPct: share(realAtCeiling, realFameDays),
      distinct: new Set(values).size, meanE: stats[level].expected.toFixed(2), meanStars: stats[level].stars.toFixed(2),
      starCounts: stats[level].starCounts,
    };
  });

  const lines = [
    `## ${days}-day difficulty calibration`,
    "",
    `- Pool: ${categories.size} categories, ${items.length} items, famePercentile on ${enriched}/${items.length} items` +
      (enriched === items.length ? "." : " (missing items count as neutral 0.5)."),
    `- Fame data: ${fameData}.`,
    `- Categories with real fame data: ${categories.size - neutralCategories.length}/${categories.size}` +
      (neutralCategories.length ? ` (neutral 0.5 only: ${neutralCategories.join(", ")}).` : "."),
    `- Days with Easy < Medium < Hard multipliers: ${ordered}/${days}.`,
    `- Days with 18 different cards (Easy, Medium and Hard share none): ${disjoint}/${days}.`,
    `- Days on a category with real fame data: ${realFameDays}/${days}; target at ceiling there: ` +
      `${CEILING_BAND_PCT[0]}–${CEILING_BAND_PCT[1]} % per level.`,
    "",
    "| Level | Min | Median | Max | Ceiling | At ceiling (all days) | At ceiling (real fame) | Distinct | Mean E | Mean ★ |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ...rows.map((r) => `| ${r.level} | ${r.min} | ${r.median} | ${r.max} | ${r.ceiling} | ${r.ceilingPct} | ${r.realCeilingPct} | ${r.distinct} | ${r.meanE} | ${r.meanStars} |`),
    "",
    "| Level | 1★ | 2★ | 3★ | 4★ | 5★ |",
    "|---|---:|---:|---:|---:|---:|",
    ...rows.map((r) => `| ${r.level} | ${r.starCounts.join(" | ")} |`),
    "",
  ];
  if (outsideBand.length) {
    lines.push(`> Note: at the ceiling outside ${CEILING_BAND_PCT[0]}–${CEILING_BAND_PCT[1]} % on real-fame days: ` +
      `${outsideBand.join(", ")} — ` + (popularity === 0
      ? "expected on the sitelinks ranks: DIFFICULTY_TARGETS (4B-3e) are tuned for the pageviews data that the Enrich fame workflow writes."
      : "re-check DIFFICULTY_TARGETS (docs/game-rules.md §7)."), "");
  }
  const markdown = lines.join("\n");
  console.log(markdown);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  if (ordered !== days) {
    console.error(`FAILED: Easy < Medium < Hard broke on ${days - ordered} day(s)`);
    process.exitCode = 1;
  }
  if (disjoint !== days) {
    console.error(`FAILED: a card repeats across the levels on ${days - disjoint} day(s)`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`FAILED: ${error.stack || error}`);
  process.exitCode = 1;
});
