// SixUp v2.9.0 tests — one multiplier rule for Easy, Medium and Hard, won and partial hands alike: only the base score
// decides the bonus (above 400), a broken shield never does. Until v2.8.1 two broken shields set the multiplier to ×1.00.
// Covered: the formula and its order (losing never beats winning), results stored under the old rule on a device and in
// the cloud, the screens and texts, and 008_remove_second_shield_penalty.sql as text. The SQL itself runs on Postgres in
// supabase/tests/008_remove_second_shield_penalty.sql, with the same fingerprint of every score as here. No network.
// Run: node --test "tests-js/**/*.test.mjs"

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import * as engine from "../src/engine/index.js";
import {
  applyScoringV2, BAND_B, BONUS_THRESHOLD, computeFinalScoreV2, computeShadowScoreV1, createGameState, getPublicView,
  getUtcDateString, lockSlot, MAX_ERRORS, MAX_PARTIAL_BASE, multiplierRange, PARTIAL_WEIGHTS, recomputeRecordScore,
  selectDailyPuzzleSpec, shieldsBrokenFor, SHIELDS_MAX, swapSlots, TOOL_TAX_PCT, useGameTool,
} from "../src/engine/index.js";
import { createHydration } from "../src/cloud/hydration.js";
import { SESSION_KEY } from "../src/cloud/supabaseClient.js";
import { toDailyRunRow, toTelemetryRow } from "../src/cloud/sync.js";
import { createDayPuzzles } from "../src/data/loader.js";
import EN from "../src/i18n/en.js";
import TR from "../src/i18n/tr.js";
import { i18n } from "../src/i18n/index.js";
import { createLocalStore, createMemoryStorage, KEYS, summarizeFinishedState } from "../src/storage/localStore.js";
import { buildArchiveRows } from "../src/ui/archiveDrawer.js";
import { buildRecordView } from "../src/ui/recordView.js";
import { renderFinish } from "../src/ui/screens.js";
import { buildShareCardModel, formatShareText, tileStrip } from "../src/ui/shareCard.js";
import { computeStats } from "../src/ui/stats.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const MODES = ["easy", "medium", "hard"];
const BASES = [0, 399, 400, 401, 688, 700, 789, 790, 879, 880, 1000];

/** Every maximum multiplier of a level in whole percent (0.05 grid). */
const mPcts = (mode) => {
  const [lo, hi] = multiplierRange(mode).map((m) => Math.round(m * 100));
  return Array.from({ length: (hi - lo) / 5 + 1 }, (_, i) => lo + 5 * i);
};
const score = (baseScore, errors, mode, mPct, taxedTools = 0) => applyScoringV2({ baseScore, errors, taxedTools }, mode, mPct);
/** The rule written a second time, on BigInt (its division truncates like the server's integer division). */
function expected(baseScore, mode, mPct, taxedTools) {
  const [base, m, tax] = [BigInt(baseScore), BigInt(mPct), BigInt(taxedTools * TOOL_TAX_PCT[mode])];
  const eff = base > 400n ? 100n + ((m - 100n) * (base - 400n) + 300n) / 600n : 100n;
  const shown = (eff * (100n - tax) + 50n) / 100n;
  return [eff, shown, (base * shown + 50n) / 100n].map(Number);
}
/** The score of v2.8.1: ×1.00 before the tax once two shields are broken. */
function oldScore(baseScore, errors, mode, mPct, taxedTools = 0) {
  const now = score(baseScore, errors, mode, mPct, taxedTools);
  if (now.shieldsBroken < 2) return { final: now.final, shownPct: now.shownPct };
  const shownPct = 100 - now.toolTaxPct;
  return { final: Math.floor((baseScore * shownPct + 50) / 100), shownPct };
}

// ---------------------------------------------------------------------------------------------------------------
// 1. The formula
// ---------------------------------------------------------------------------------------------------------------
test("rule: the reference values (Medium ×1.65, no tool), and what a broken shield still costs", () => {
  for (const [base, errors, effPct, final] of [[847, 1, 148, 1254], [757, 2, 139, 1052], [663, 4, 128, 849], [343, 4, 100, 343]]) {
    const r = score(base, errors, "medium", 165);
    assert.deepEqual([r.effPct, r.shownPct, r.final, r.shieldsBroken], [effPct, effPct, final, Math.min(errors, 2)], `${base}`);
  }
  // the same base score is worth the same on every level with the same maximum
  for (const mode of MODES) assert.equal(score(663, MAX_ERRORS[mode], mode, 180).final, score(663, 0, mode, 180).final);
});

test("rule: every level × errors 0…MAX_ERRORS × boundary base scores × min / mid / max multiplier × 0 / 1 / 2 tools", () => {
  let cases = 0;
  for (const mode of MODES) {
    const all = mPcts(mode);
    for (const mPct of [all[0], all[Math.floor(all.length / 2)], all.at(-1)]) {
      for (const base of BASES) for (let tools = 0; tools <= 2; tools += 1) for (let errors = 0; errors <= MAX_ERRORS[mode]; errors += 1) {
        const r = score(base, errors, mode, mPct, tools);
        assert.deepEqual([r.effPct, r.shownPct, r.final], expected(base, mode, mPct, tools), `${mode} ${mPct} ${base} b${errors} t${tools}`);
        assert.equal(r.shieldsBroken, Math.min(errors, SHIELDS_MAX[mode]), "shields are still counted");
        if (base <= BONUS_THRESHOLD) assert.equal(r.effPct, 100);
        assert.deepEqual([r.effBeforeTax, r.effShown, r.toolTaxPct], [r.effPct / 100, r.shownPct / 100, tools * TOOL_TAX_PCT[mode]]);
        cases += 1;
      }
    }
  }
  assert.equal(cases, 3 * 11 * 3 * (9 + 9 + 8));
  assert.deepEqual([400, 401, 688, 700, 789, 790, 879, 880, 1000].map((b) => score(b, 0, "medium", 165).final),
    [400, 401, 901, 931, 1120, 1122, 1336, 1338, 1650]);
});

test("rule: only 2 or more errors above 400 on Easy / Medium changed, always upwards; Hard is as before", () => {
  for (const mode of MODES) for (const mPct of mPcts(mode)) for (let base = 0; base <= 1000; base += 1) {
    for (let tools = 0; tools <= 2; tools += 1) for (const errors of [0, 1, 2, MAX_ERRORS[mode]]) {
      const [now, before] = [score(base, errors, mode, mPct, tools), oldScore(base, errors, mode, mPct, tools)];
      const bonus = mode !== "hard" && errors >= 2 && now.effPct > 100;
      if (bonus ? now.final <= before.final : now.final !== before.final) {
        assert.fail(`${mode} ×${mPct} base ${base} b${errors} t${tools}: ${before.final} → ${now.final}`);
      }
      if (bonus) assert.ok(base > 400 && mPct > 100);
    }
  }
});

test("no exploit: perfect > 1 error > 2 errors > every partial finish, for any level, multiplier and tools", () => {
  const ties = [];
  for (const mode of MODES) for (const mPct of mPcts(mode)) for (let tools = 0; tools <= 2; tools += 1) {
    const at = (base, errors) => score(base, errors, mode, mPct, tools).final;
    const where = `${mode} ×${mPct} ${tools} tools`;
    // the lowest base score of a result against the highest one of the next result (docs/game-rules.md §5)
    const borders = SHIELDS_MAX[mode] === 2
      ? [[880, 0, 879, 1], [790, 1, 789, 2], [700, 2, 688, MAX_ERRORS[mode]]]
      : [[880, 0, 879, 1], [790, 1, 688, MAX_ERRORS[mode]]];
    for (const [low, errors, high, moreErrors] of borders) {
      const [better, worse] = [at(low, errors), at(high, moreErrors)];
      assert.ok(better >= worse, `${where}: base ${low} gives ${better}, base ${high} gives ${worse}`);
      if (better === worse) ties.push(`${where}: ${low} = ${high}`);
    }
    // a higher base score never pays less (without a tool always more), so nothing inside a band breaks the order either
    for (let base = 1, last = at(0, 0); base <= 1000; base += 1) {
      const next = at(base, 0);
      if (next < last || (next === last && tools === 0)) assert.fail(`${where}: base ${base} gives ${next} after ${last}`);
      last = next;
    }
  }
  // one rounding tie on the whole grid, older than this rule: a perfect hand of 4 hours against a 1-error win in seconds
  assert.deepEqual(ties, ["easy ×105 2 tools: 880 = 879"]);

  // real hands at the ends of k, s, p, ℓ and the time (1 second … 1 hour): strictly in order, without any tie
  for (const mode of MODES) for (const mPct of mPcts(mode)) for (const taxedTools of [0, 1, 2]) {
    const of = (hand) => computeFinalScoreV2({ ...hand, taxedTools }, mode, mPct).final;
    const [slow, fast] = [3600, 1];
    const wins = Array.from({ length: SHIELDS_MAX[mode] + 1 }, (_, errors) => errors);
    const order = wins.flatMap((errors) => [of({ won: true, errors, k: 4, t: fast }), of({ won: true, errors, k: 0, t: slow })]);
    for (const errors of [SHIELDS_MAX[mode] + 1, MAX_ERRORS[mode]]) {
      const loss = of({ won: false, errors, s: 4, p: 14, l: 4, t: 0 });
      assert.ok([...order, loss].every((final, i, list) => i === 0 || final < list[i - 1]), `${mode} ×${mPct} ${taxedTools} tools: ${order} ${loss}`);
    }
  }
});

test("engine: the rule's helpers and fields are gone, every check and shield constant is still there", () => {
  for (const name of ["SECOND_SHIELD_EFF", "SECOND_SHIELD_EFF_PCT", "secondShieldRuleApplies"]) assert.equal(name in engine, false, name);
  assert.deepEqual(Object.keys(score(757, 2, "medium", 165)), ["scoringVersion", "mode", "base", "mPct", "errors", "shieldsBroken",
    "taxedTools", "toolTaxPct", "effPct", "effBeforeTax", "shownPct", "effShown", "final"]);
  assert.throws(() => score(757, 2, "classic", 165), RangeError);
  assert.throws(() => score(757.5, 2, "medium", 165), RangeError);
  assert.throws(() => score(1001, 2, "medium", 165), RangeError);
  assert.throws(() => score(757, 2, "medium", 99), RangeError);
  for (const mode of MODES) {
    assert.throws(() => score(500, MAX_ERRORS[mode] + 1, mode, 180), RangeError);
    assert.throws(() => score(500, -1, mode, 180), RangeError);
    assert.throws(() => score(500, 1, mode, 180, 3), /Invalid tool tax/);
    assert.throws(() => score(500, 1, mode, 180, 0.5), RangeError);
    assert.equal(shieldsBrokenFor(MAX_ERRORS[mode], mode), SHIELDS_MAX[mode]);
  }
  assert.deepEqual([{ ...SHIELDS_MAX }, { ...MAX_ERRORS }, [...BAND_B], MAX_PARTIAL_BASE, { ...PARTIAL_WEIGHTS }], [
    { easy: 2, medium: 2, hard: 1 }, { easy: 8, medium: 8, hard: 7 }, [790, 700], 688, { slot: 140, pair: 2, lock: 15, speed: 40 }]);
  // the v1 shadow score still ends a hand at its 2nd error
  const snapshotAtError2 = { s: 2, p: 9, l: 1, t: 20 };
  const base = 140 * 2 + 2 * 9 + 15 * 1 + Math.round(40 * (60 / 70));
  const shadow = computeShadowScoreV1({ won: true, errors: 2, k: 1, t: 40, snapshotAtError2 }, 1.65);
  assert.deepEqual([shadow.base, shadow.finalScore], [base, base], "below 400: no bonus in v1 either");
});

// ---------------------------------------------------------------------------------------------------------------
// 2. Results stored under the old rule
// ---------------------------------------------------------------------------------------------------------------
const manifest = JSON.parse(read("data/manifest.json"));
const categories = new Map(manifest.categories.map((c) => [c.id, JSON.parse(read(c.file))]));
const puzzleOf = (day, level) => {
  const spec = selectDailyPuzzleSpec(manifest, day);
  return createDayPuzzles({ spec, category: categories.get(spec.categoryId) }).puzzleFor(level);
};
const NOW = Date.parse("2026-12-23T15:00:00Z");              // Day #3
const USER = "user-a";

/** A finished hand: `errors` wrong locks first (then blind mode), then `swaps` swapped pairs among the blind locks. */
function playHand(day, level, { errors = 2, swaps = [], tools = 0, seconds = 8 } = {}) {
  const puzzle = puzzleOf(day, level);
  const start = Date.parse(`${getUtcDateString(day)}T09:00:00Z`);
  let state = createGameState(puzzle, { startedAtMs: start, mode: "daily" });
  if (tools > 0) state = useGameTool(state, { type: "compare", targets: puzzle.solutionIds.slice(0, 2) }, start + 500).state;
  if (tools > 1) {
    const type = { easy: "exact", medium: "approx", hard: "range" }[level];
    state = useGameTool(state, { type, targets: [puzzle.solutionIds[2]] }, start + 600).state;
  }
  for (let i = 0; i < 6; i += 1) {
    const at = state.slots.findIndex((s) => s.cardId === puzzle.solutionIds[i]);
    if (at !== i) state = swapSlots(state, i, at);
  }
  for (let e = 0; e < errors; e += 1) {
    state = lockSlot(swapSlots(state, 0, 5), 0, start + 1000).state;
    state = swapSlots(state, 0, 5);
  }
  for (const [a, b] of swaps) state = swapSlots(state, a, b);
  while (state.status === "playing") {
    state = lockSlot(state, state.slots.findIndex((s) => s.lockState === "unlocked"), start + seconds * 1000).state;
  }
  return { puzzle, state };
}
const WON_BLIND = {};                                        // 2 errors, every blind lock right
const PARTIAL = { swaps: [[1, 4]] };                         // 4 of 6 in place: above 400
const LOW = { swaps: [[0, 5], [1, 4], [2, 3]] };             // none in place: below 400

/** Save a finished hand the way main.js does: the game (card order) and its history entry. */
function save(store, day, level, options) {
  const { puzzle, state } = playHand(day, level, options);
  store.saveGame({ dayNumber: day, mode: "daily", state });
  assert.ok(store.recordDailyResult({ ...summarizeFinishedState(state), dayNumber: day, categoryId: puzzle.categoryId,
                                      title: puzzle.title, finishedAtMs: state.finishedAtMs }));
  return { puzzle, state };
}

/** Rewrite every stored result as v2.8.1 left it: its scores, ×1.00 and the secondShieldRuleApplied field. */
function asSavedByV281(storage, keys) {
  let results = 0;
  const visit = (value) => {
    if (!value || typeof value !== "object") return;
    Object.values(value).forEach(visit);
    if (!Number.isInteger(value.finalScore) || !Number.isInteger(value.toolTaxPct)) return;
    const level = value.difficulty?.mode ?? value.difficulty;
    const base = value.baseScore ?? value.score;
    const old = oldScore(base, value.errors, level, Math.round(value.maxMultiplier * 100), value.toolTaxPct / TOOL_TAX_PCT[level]);
    const applied = Math.min(value.errors, SHIELDS_MAX[level]) >= 2;
    Object.assign(value, { finalScore: old.final, effectiveMultiplier: old.shownPct / 100, secondShieldRuleApplied: applied },
      applied ? { effBeforeTax: 1 } : {});
    results += 1;
  };
  for (const key of keys) {
    const json = JSON.parse(storage.getItem(key));
    visit(json);
    storage.setItem(key, JSON.stringify(json));
  }
  return results;
}
const RULE = (entry) => score(entry.baseScore, entry.errors, entry.difficulty, Math.round(entry.maxMultiplier * 100),
  entry.toolTaxPct / TOOL_TAX_PCT[entry.difficulty]);

test("recomputeRecordScore: a v2 result of an earlier version gets the new score, its stored numbers are never read", () => {
  const old = { scoringVersion: 2, difficulty: "medium", baseScore: 757, maxMultiplier: 1.65, errors: 2, toolTaxPct: 0,
                bonusThreshold: 400, finalScore: 757, effectiveMultiplier: 1, effBeforeTax: 1, secondShieldRuleApplied: true };
  assert.deepEqual(recomputeRecordScore(old), { scoringVersion: 2, finalScore: 1052, effectiveMultiplier: 1.39, toolTaxPct: 0, effBeforeTax: 1.39 });
  for (const mode of MODES) for (const mPct of mPcts(mode)) for (const base of BASES) {
    for (let errors = 0; errors <= MAX_ERRORS[mode]; errors += 1) for (let tools = 0; tools <= 2; tools += 1) {
      const r = recomputeRecordScore({ ...old, difficulty: mode, baseScore: base, maxMultiplier: mPct / 100, errors, toolTaxPct: tools * TOOL_TAX_PCT[mode] });
      const [eff, shown, final] = expected(base, mode, mPct, tools);
      assert.deepEqual([r.finalScore, r.effectiveMultiplier, r.effBeforeTax], [final, shown / 100, eff / 100]);
    }
  }
});

test("old saves on a device: Stats, Archive, the day's best and the reopened hand show the new score, nothing is lost", () => {
  const storage = createMemoryStorage();
  const before = createLocalStore(storage, { now: () => NOW });
  save(before, 1, "medium", WON_BLIND);
  save(before, 1, "easy", { ...WON_BLIND, tools: 2 });
  save(before, 2, "medium", { ...PARTIAL, tools: 1 });
  save(before, 2, "hard", { errors: 1, ...PARTIAL });
  save(before, 2, "easy", LOW);
  const hands = [[1, "medium"], [1, "easy"], [2, "medium"], [2, "hard"], [2, "easy"]];
  const saves = hands.map(([day, level]) => KEYS.game("daily", day, level));
  assert.ok(asSavedByV281(storage, [KEYS.history, ...saves]) >= 10, "every history entry and every save summary");
  const raw = JSON.parse(storage.getItem(KEYS.history));
  assert.ok(JSON.stringify(raw).includes('"secondShieldRuleApplied":true'));

  const store = createLocalStore(storage, { now: () => NOW });                            // the app after the update
  const history = store.getHistory();
  assert.equal(history.length, 5);
  for (const entry of history) {
    const now = RULE(entry);
    const stored = Object.values(raw).flat().find((e) => e.dayNumber === entry.dayNumber && e.difficulty === entry.difficulty);
    assert.deepEqual([entry.finalScore, entry.effectiveMultiplier, entry.effBeforeTax], [now.final, now.effShown, now.effBeforeTax]);
    assert.equal("secondShieldRuleApplied" in entry, false);
    const rises = entry.difficulty !== "hard" && entry.baseScore > 400;
    assert.ok(rises ? entry.finalScore > stored.finalScore : entry.finalScore === stored.finalScore, `${entry.dayNumber}:${entry.difficulty}`);
    assert.deepEqual([entry.errorLog, entry.toolsUsed, entry.snapshotAtError2, entry.shadowScoreV1, entry.elapsedMs, entry.correctCount],
      [stored.errorLog, stored.toolsUsed, stored.snapshotAtError2, stored.shadowScoreV1, stored.elapsedMs, stored.correctCount]);
  }
  const of = (day, level) => history.find((e) => e.dayNumber === day && e.difficulty === level).finalScore;
  const bests = [1, 2].map((day) => Math.max(...MODES.filter((l) => hands.some(([d, m]) => d === day && m === l)).map((l) => of(day, l))));
  const stats = computeStats(history, 3);
  assert.deepEqual([stats.avgScore, stats.best.score, stats.games], [Math.round((bests[0] + bests[1]) / 2), Math.max(...bests), 5]);
  const rows = buildArchiveRows({ manifest, today: 3, getSummary: (q) => store.getGameSummary(q) });
  assert.deepEqual(rows.slice(1).map((r) => Number.parseInt(r.badge.text, 10)), [bests[1], bests[0]], "the Archive badges");
  for (const [day, level] of hands) {
    const summary = store.getDaySummary({ dayNumber: day, mode: "daily" }).games[level];
    assert.deepEqual([summary.finalScore, summary.officialDiffers, summary.summaryOnly], [of(day, level), undefined, undefined]);
    const { state } = store.loadGame({ dayNumber: day, mode: "daily", puzzle: puzzleOf(day, level) });
    const view = getPublicView(state);
    assert.equal(view.finalScore, of(day, level), "the reopened hand");
    assert.equal(buildShareCardModel(view).finalScore ?? view.finalScore, of(day, level));
    assert.match(formatShareText(view), new RegExp(`🏆 ${of(day, level)} pts`));
    assert.equal(tileStrip(view).match(/🟩|🟨|🟥/gu).length, 6, "the card order is still there");
  }
});

test("local and cloud agree on every old hand, before and after the server rescored it: no 'another score' note", () => {
  const hands = [[1, "medium", WON_BLIND], [1, "easy", PARTIAL], [2, "medium", { ...PARTIAL, tools: 2 }], [2, "easy", LOW],
                 [2, "hard", { errors: 1, ...PARTIAL }]];
  const storage = createMemoryStorage();
  const v281 = createLocalStore(storage, { now: () => NOW });
  for (const [day, level, options] of hands) save(v281, day, level, options);
  const newRows = v281.getHistory().map((e) => ({ ...toDailyRunRow(e), user_id: USER, created_at: "2026-12-22T10:00:00+00:00" }));
  asSavedByV281(storage, [KEYS.history, ...hands.map(([day, level]) => KEYS.game("daily", day, level))]);
  // the server's rows: what v2.8.1 sent (record_json keeps those numbers for good), then the two score columns of 008
  const oldEntries = Object.values(JSON.parse(storage.getItem(KEYS.history))).flat();
  const before008 = newRows.map((row) => {
    const record = oldEntries.find((e) => e.dayNumber === row.record_json.dayNumber && e.difficulty === row.mode);
    return { ...row, record_json: record, final_score: record.finalScore, effective_multiplier: record.effectiveMultiplier };
  });
  const after008 = before008.map((row, i) => ({ ...row, final_score: newRows[i].final_score, effective_multiplier: newRows[i].effective_multiplier }));
  assert.ok(before008.filter((row, i) => row.final_score !== after008[i].final_score).length === 3);

  const signedIn = (target) => {
    target.cloudStorage().set(SESSION_KEY, { accessToken: "a", refreshToken: "r", expiresAt: 4e9, user: { id: USER, anonymous: false } });
    let owners = {};
    return createHydration({ store: target, storage: target.cloudStorage(), readOwners: () => owners, writeOwners: (o) => { owners = o; },
                             readQueue: () => [], writeQueue: () => {}, now: () => NOW });
  };
  for (const [label, rows] of [["before 008", before008], ["after 008", after008]]) {
    const store = createLocalStore(storage, { now: () => NOW });
    signedIn(store).merge(USER, rows);
    const fresh = createLocalStore(createMemoryStorage(), { now: () => NOW });
    signedIn(fresh).merge(USER, rows);
    for (const [day, level] of hands) {
      const mine = store.getGameSummary({ dayNumber: day, mode: "daily", level });
      const other = fresh.getGameSummary({ dayNumber: day, mode: "daily", level });
      const server = after008.find((row) => row.record_json.dayNumber === day && row.mode === level);
      assert.equal(mine.officialDiffers, undefined, `${label} ${day}:${level}: no mismatch`);
      assert.deepEqual([mine.finalScore, other.finalScore, other.summaryOnly], [server.final_score, server.final_score, true], `${label} ${day}:${level}`);
      const entry = fresh.getHistoryEntry(day, level);
      assert.deepEqual([entry.effectiveMultiplier, "secondShieldRuleApplied" in entry], [server.effective_multiplier, false]);
    }
    assert.deepEqual(JSON.parse(storage.getItem(KEYS.cloudRuns)).runs, {}, "the account holds nothing this device lacks");
    assert.equal(signedIn(store).merge(USER, after008).changed, false, "and nothing is redrawn when the server has rescored");
  }
  // an upload carries the score of the new rule and the untaxed one for the telemetry
  const again = v281.getHistoryEntry(2, "medium");
  const row = toDailyRunRow(again);
  assert.deepEqual([row.final_score, row.effective_multiplier], [RULE(again).final, RULE(again).effShown]);
  assert.equal(toTelemetryRow(again).tax_free_final_v2, score(again.baseScore, again.errors, "medium", Math.round(again.maxMultiplier * 100)).final);
  assert.equal(toTelemetryRow(again).shields_broken, 2);
});

// ---------------------------------------------------------------------------------------------------------------
// 3. Screens and texts
// ---------------------------------------------------------------------------------------------------------------
/** A tiny DOM for the screens (no browser). */
async function withDom(fn) {
  class Node {}
  class Text extends Node { constructor(text) { super(); this.textContent = String(text); } }
  class Element extends Node {
    constructor(tag) {
      super();
      Object.assign(this, { tagName: tag.toUpperCase(), children: [], attributes: {}, dataset: {}, className: "", style: { setProperty() {} } });
      this.classList = { add: () => {}, remove: () => {}, toggle: () => {} };
    }
    set textContent(value) { this.children = [new Text(value)]; }
    get textContent() { return this.children.map((c) => c.textContent).join(" "); }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    getAttribute(name) { return this.attributes[name] ?? null; }
    addEventListener() {}
    append(...nodes) { this.children.push(...nodes); }
    find(id) {
      for (const child of this.children) {
        if (!(child instanceof Element)) continue;
        if (child.attributes.id === id || child.id === id) return child;
        const inner = child.find(id);
        if (inner) return inner;
      }
      return null;
    }
  }
  const saved = { document: globalThis.document, Node: globalThis.Node };
  globalThis.Node = Node;
  globalThis.document = { createElement: (tag) => new Element(tag), createTextNode: (text) => new Text(text), createElementNS: (_, tag) => new Element(tag) };
  try {
    return await fn();
  } finally {
    for (const [key, value] of Object.entries(saved)) if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
    i18n.use("en");
  }
}
/** Any wording of the old rule, in either language. */
const STALE = /second[- ]?shield|2nd (broken )?shield|bonus(es)? (is |was )?(disabled|gone|lost)|it is gone|2\. kalkan|ikinci kalkan|2 kalkan kırıldığı|bonusu (gider|uygulanma)/i;

test("finish screen: the multiplier line for a 2-error win and partial hands, no word about shields taking it away (EN + TR)", async () => {
  const cases = [
    [1, "medium", WON_BLIND, "💥 2/2"], [1, "easy", { ...WON_BLIND, tools: 1 }, "💥 2/2"], [1, "medium", PARTIAL, "💥"],
    [2, "easy", { ...PARTIAL, tools: 2 }, "💥"], [2, "hard", { errors: 1, ...PARTIAL }, "💥"], [2, "medium", LOW, "💥"], [2, "hard", { errors: 1, ...LOW }, "💥"],
  ];
  await i18n.load("tr");
  await withDom(async () => {
    for (const language of ["en", "tr"]) {
      i18n.use(language);
      for (const [day, level, options, shield] of cases) {
        const { state, puzzle } = playHand(day, level, options);
        const view = getPublicView(state);
        const now = score(view.score.total, view.errors, level, Math.round(puzzle.multiplier * 100), options.tools ?? 0);
        const record = buildRecordView({ ...summarizeFinishedState(state), dayNumber: day }, puzzle);
        for (const el of [renderFinish({ view }), renderFinish({ view: record })]) {
          const line = el.find("finish-math").textContent;
          const mult = `×${(now.shownPct / 100).toFixed(2)}`;
          assert.ok(line.startsWith(`${language === "tr" ? "Temel" : "Base"} ${view.score.total} → ${mult}`) && line.endsWith(`= ${now.final}`), line);
          assert.equal(/tool|araç/.test(line), Boolean(options.tools), line);
          if (view.score.total <= 400) assert.ok(line.includes("→ ×1.00 ="), line);
          else if (!options.tools && puzzle.multiplier >= 1.1) assert.ok(now.shownPct > 100, line);
          assert.equal(el.find("second-shield-note"), null);
          assert.equal(el.find("finish-equation").children.length, 2, "the level and the line, nothing below them");
          assert.ok(el.find("finish-shield").textContent.startsWith(shield), "the shield result stays");
          assert.doesNotMatch(el.textContent, STALE);
        }
      }
    }
  });
});

test("texts: no string, page or document for players still describes the old rule; EN and TR have the same keys", async () => {
  assert.deepEqual(Object.keys(EN).sort(), Object.keys(TR).sort());
  for (const [name, dictionary] of [["en", EN], ["tr", TR]]) {
    assert.deepEqual(Object.keys(dictionary).filter((key) => /secondShield/i.test(key)), []);
    for (const [key, value] of Object.entries(dictionary)) {
      for (const text of typeof value === "string" ? [value] : Object.values(value ?? {}).map(String)) assert.doesNotMatch(text, STALE, `${name}: ${key}`);
    }
  }
  assert.match(EN["howto.score.html"], /Above 400 the level multiplier applies: the higher your score, the bigger it gets\./);
  assert.match(TR["howto.score.html"], /400'ün üstünde seviye çarpanı uygulanır: skorun ne kadar yüksekse çarpan o kadar büyür\./);
  assert.ok(read("index.html").includes(EN["howto.score.html"]), "the text before the first paint is the same");
  for (const file of ["index.html", "README.md", "privacy.html", "terms.html", "tr/index.html"]) assert.doesNotMatch(read(file), STALE, file);
  // no code left behind: the one mention in src/ is the note on the field of older saves
  for (const file of readdirSync(join(ROOT, "src"), { recursive: true }).filter((f) => /\.(js|css)$/.test(f))) {
    const code = read(join("src", file)).replace(/^\s*(\/\/|\*|\/\*).*$/gm, "");
    assert.doesNotMatch(code, /secondShield|SECOND_SHIELD|second-shield|finish__rule-note/, file);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// 4. The server
// ---------------------------------------------------------------------------------------------------------------
const FILE = "supabase/migrations/008_remove_second_shield_penalty.sql";
const SQL = read(FILE);
const statements = (sql) => sql.replace(/^\s*--.*$/gm, "");
const functionOf = (sql, name) => {
  const start = sql.indexOf(`create or replace function ${name}(`);
  assert.ok(start >= 0, name);
  return sql.slice(start, sql.indexOf("$$;", start) + 3);
};

test("SQL and client: the database test holds the fingerprint of all 1,030,029 scores of applyScoringV2", () => {
  const hash = createHash("md5");
  let n = 0;
  for (const mode of [...MODES].sort()) for (const mPct of mPcts(mode)) for (let errors = 0; errors <= MAX_ERRORS[mode]; errors += 1) {
    for (let tools = 0; tools <= 2; tools += 1) for (let base = 0; base <= 1000; base += 1) {
      const r = score(base, errors, mode, mPct, tools);
      hash.update(`${n ? "\n" : ""}${mode} ${base} ${errors} ${mPct} ${r.toolTaxPct} ${r.shownPct} ${r.final}`);
      n += 1;
    }
  }
  const dbTest = read("supabase/tests/008_remove_second_shield_penalty.sql");
  assert.ok(dbTest.includes(`count(*) = ${n} and`) && dbTest.includes(`= '${hash.digest("hex")}'`),
    "the rule changed: score_v2() needs the same change (a new migration), then run the database test and update its fingerprint");
});

test("008 SQL: one transaction that checks 001–006 first, then score_v2() without the shields", () => {
  const sql = statements(SQL);
  assert.match(sql, /^\s*begin;/);
  assert.match(sql, /commit;\s*$/);
  assert.equal((sql.match(/^(begin|commit);$/gm) ?? []).length, 2);
  const guard = sql.indexOf("raise exception 'SixUp 008: run the migrations 001 to 006 first");
  assert.ok(guard > 0 && guard < sql.indexOf("lock table") && sql.indexOf("lock table") < sql.indexOf("create or replace"));
  for (const sign of ["sixup_private.score_v2(text, integer, integer, numeric, integer)", "sixup_private.check_run()", "sixup_private.daily_multipliers",
                      "sixup_private.shields_max(text)", "sixup_private.max_errors(text)", "sixup_private.epoch_date()", "sixup_private.utc_today()",
                      "p.prosrc like '%sixup_private.daily_multipliers%'"]) {
    assert.ok(sql.indexOf(sign) > 0 && sql.indexOf(sign) < guard, sign);
  }
  const [older, newer] = [read("supabase/migrations/001_phase_4c.sql"), SQL].map((text) => functionOf(text, "sixup_private.score_v2"));
  const head = (body) => body.slice(0, body.indexOf("declare"));
  assert.equal(head(newer), head(older), "the same arguments, result columns, volatility and search_path");
  assert.match(newer, /if p_base > 400 then\s+v_eff_pct := 100 \+ \(\(v_m_pct - 100\) \* \(p_base - 400\) \+ 300\) \/ 600;\s+end if;/);
  assert.ok(newer.includes("shown_pct := (v_eff_pct * (100 - p_tool_tax_pct) + 50) / 100;"));
  assert.ok(newer.includes("final_score := (p_base * shown_pct + 50) / 100;"));
  assert.doesNotMatch(newer.slice(newer.indexOf("begin")), /p_errors|shields/);
  const last = readdirSync(join(ROOT, "supabase/migrations")).sort()
    .filter((file) => read(`supabase/migrations/${file}`).includes("create or replace function sixup_private.score_v2(")).at(-1);
  assert.equal(`supabase/migrations/${last}`, FILE, "a newer score_v2() must keep this rule");
});

test("008 SQL: the stored runs are rescored through check_run(), only upwards; nothing else is touched or opened", () => {
  const sql = statements(SQL);
  assert.deepEqual(sql.match(/\b(update|insert into|delete from|truncate|alter table|drop \w+) [\w.]+/gi), ["update public.daily_runs"]);
  assert.match(sql, /set effective_multiplier = x\.new_multiplier, final_score = x\.new_final\s/);
  for (const line of ["r.scoring_version = 2 and r.base_score > 400", "least(r.errors, sixup_private.shields_max(r.mode)) >= 2",
                      "(r.effective_multiplier, r.final_score) is distinct from (n.shown_pct / 100.0, n.final_score)",
                      "r.puzzle_date between sixup_private.epoch_date() and sixup_private.utc_today()", "coalesce(d.max_multiplier, r.max_multiplier)",
                      "r.record_json ->> 'difficulty' = r.mode", "filter (where higher is not true)"]) {
    assert.ok(sql.includes(line), line);
  }
  assert.doesNotMatch(sql, /telemetry|created_at|set record_json|\bgrant\b|policy|trigger/i);
  assert.doesNotMatch(sql, /[\w.]+@[\w.]+|[0-9a-f]{8}-[0-9a-f]{4}-/i, "no e-mail or id");
  assert.match(sql, /revoke all on all functions in schema sixup_private from public, anon, authenticated;\s*commit;\s*$/);
  // no rule of the older files keeps the penalty alive: score_v2() was its only place
  for (const file of readdirSync(join(ROOT, "supabase/migrations")).filter((f) => !/^00[18]_/.test(f))) {
    assert.doesNotMatch(statements(read(`supabase/migrations/${file}`)), /p_errors, sixup_private\.shields_max\(p_mode\)\) < 2|second_shield/, file);
  }
});

test("docs: preview → 008 → check, reading only, in the order after 007; the rules and CLAUDE.md follow", () => {
  const setup = read("docs/supabase-setup.md");
  const start = setup.indexOf("5. **Migration 008");
  const part = setup.slice(start, setup.indexOf("\n6. Check:", start));
  const steps = ["**a. Preview**", "**b. The migration**", "**c. Check**", "**To take 008 back**"].map((step) => part.indexOf(step));
  assert.ok(start > setup.indexOf("**Security package 007") && steps[0] > 0 && steps.every((at, i) => i === 0 || at > steps[i - 1]));
  assert.ok(part.indexOf(`(../${FILE})`) > steps[1]);
  const [preview, check] = [...part.matchAll(/```sql\n([\s\S]+?)```/g)].map((m) => m[1]);
  for (const query of [preview, check]) assert.doesNotMatch(query, /\b(insert|update|delete|alter|create|drop|grant|revoke|lock)\b/i);
  assert.doesNotMatch(preview, /score_v2/, "it runs before 008 too: the new rule is written out");
  assert.match(setup, /`daily_multipliers\.sql` → 007 → 008\*\*/);
  const rules = read("docs/game-rules.md");
  for (const phrase of ["effPct = 100`; if `base > 400`", "| 146 | 0 | 146 | **1004** |", "008_remove_second_shield_penalty.sql"]) assert.ok(rules.includes(phrase), phrase);
  assert.doesNotMatch(rules, /SECOND_SHIELD_EFF|shieldsBroken < 2|multiplier bonus disabled/i);
  const claude = read("CLAUDE.md");
  for (const phrase of ["| v2.9.0 One multiplier rule |", "008_remove_second_shield_penalty.sql", "tests-js/unified-multiplier.test.mjs"]) assert.ok(claude.includes(phrase), phrase);
});
