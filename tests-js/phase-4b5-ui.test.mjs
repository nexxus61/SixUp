// Phase 4B-5 UI texts: briefing strip, tool results in the category's style, card badges, the v2 finish line,
// the share text / card 🔍 marker and the Easy ▲ / ▼ hint — in English and Türkçe.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  createGameState, getPublicView, lockSlot, multiplierPct, selectDailyPuzzleSpec, swapSlots, TOOL_TAX_PCT, useGameTool, VALUE_TOOL,
} from "../src/engine/index.js";
import { createDayPuzzles } from "../src/data/loader.js";
import { i18n } from "../src/i18n/index.js";
import { multiplierEquationText, scoreBreakdownText, shieldResultText } from "../src/ui/labels.js";
import { buildShareCardModel, drawShareCard, formatShareText } from "../src/ui/shareCard.js";
import {
  compareResultText, formatUnitValue, levelToolsStrip, toolBadges, valueResultText,
} from "../src/ui/toolLabels.js";
import { warningFromLockEvent, warningText } from "../src/ui/warningState.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const T0 = 1_800_000_000_000;
const manifest = JSON.parse(readFileSync(join(ROOT, "data", "manifest.json"), "utf8"));
const categories = new Map(manifest.categories.map((c) => [c.id, JSON.parse(readFileSync(join(ROOT, c.file), "utf8"))]));
const dayLevels = (day) => {
  const spec = selectDailyPuzzleSpec(manifest, day);
  const puzzles = createDayPuzzles({ spec, category: categories.get(spec.categoryId) });
  return Object.fromEntries(["easy", "medium", "hard"].map((level) => [level, puzzles.puzzleFor(level)]));
};

async function inTurkish(fn) {
  await i18n.load("tr");
  i18n.use("tr");
  try {
    return await fn();
  } finally {
    i18n.use("en");
  }
}

function lockRight(state, i, atMs) {
  const at = state.slots.findIndex((s) => s.cardId === state.puzzle.solutionIds[i]);
  const next = at === i ? state : swapSlots(state, i, at);
  return lockSlot(next, i, atMs).state;
}

function lockWrong(state, atMs) {
  const sol = state.puzzle.solutionIds;
  const open = state.slots.map((s, i) => (s.lockState === "unlocked" ? i : -1)).filter((i) => i >= 0);
  let target = open.find((i) => state.slots[i].cardId !== sol[i]);
  let next = state;
  if (target === undefined) {
    next = swapSlots(state, open[0], open[open.length - 1]);
    target = open[0];
  }
  return lockSlot(next, target, atMs);
}

test("4B-5 UI: the briefing strip of each level, EN and TR (spec wording)", async () => {
  assert.equal(levelToolsStrip("easy"), "2 shields · exact value −10% · compare −10%");
  assert.equal(levelToolsStrip("medium"), "2 shields · approx value −7% · compare −7%");
  assert.equal(levelToolsStrip("hard"), "1 shield · range −4% · compare −4%");
  assert.equal(levelToolsStrip(null), null);
  await inTurkish(() => {
    assert.equal(levelToolsStrip("easy"), "2 kalkan · tam değer −%10 · kıyaslama −%10");
    assert.equal(levelToolsStrip("medium"), "2 kalkan · yaklaşık değer −%7 · kıyaslama −%7");
    assert.equal(levelToolsStrip("hard"), "1 kalkan · aralık −%4 · kıyaslama −%4");
  });
});

test("4B-5 UI: tool values follow the category's display style; every real display round-trips", async () => {
  assert.equal(formatUnitValue("year", 1963), "1963");
  assert.equal(formatUnitValue("year", -500), "500 BCE");
  assert.equal(formatUnitValue("degrees", -41.3), "41.3° S");
  assert.equal(formatUnitValue("degrees", 35), "35° N");
  assert.equal(formatUnitValue("degrees", 0), "0°");
  assert.equal(formatUnitValue("atomic number", 41), "Atomic #41");
  assert.equal(formatUnitValue("US dollars", 8016550000), "$8.02B");
  assert.equal(formatUnitValue("US dollars", 30769700000000), "$30.8T");
  assert.equal(formatUnitValue("US dollars", 101209702), "$101M");
  assert.equal(formatUnitValue("US dollars", 8622), "$8,622");
  assert.equal(formatUnitValue("people", 1463865525), "1.46 billion");
  assert.equal(formatUnitValue("people", 82904), "82,904");
  assert.equal(formatUnitValue("km²", 17098246), "17,098,246 km²");
  assert.equal(formatUnitValue("seats", 115000), "115,000 seats");
  assert.equal(formatUnitValue("episodes", 1), "1 episode");
  assert.equal(formatUnitValue("min", 0.30000000000000004 * 10), "3 min", "float noise is cleaned");
  // the exact display of the real cards, where the data's own style has no rounding (years, integers, units)
  for (const category of categories.values()) {
    if (["US dollars", "people", "degrees"].includes(category.unit)) continue;
    for (const item of category.items) assert.equal(formatUnitValue(category.unit, item.value), item.display, item.id);
  }
  assert.equal(valueResultText({ type: "approx", center: -500 }, "year"), "~500 BCE");
  assert.equal(valueResultText({ type: "range", lo: 1950, hi: 1975, kind: "between" }, "year"), "1950–1975");
  assert.equal(valueResultText({ type: "range", lo: 1990, hi: 2025, kind: "atLeast" }, "year"), "≥ 1990");
  assert.equal(valueResultText({ type: "range", lo: 1800, hi: 2020, kind: "atMost" }, "year"), "≤ 2020");
  assert.equal(valueResultText({ type: "exact", value: 1250 }, "km²", "1,250 km²"), "1,250 km²");
  await inTurkish(() => {
    assert.equal(valueResultText({ type: "approx", center: -500 }, "year"), "~MÖ 500");
    assert.equal(valueResultText({ type: "exact", value: 1250 }, "km²", "1,250 km²"), "1.250 km²");
    assert.equal(valueResultText({ type: "range", lo: 1e9, hi: 2e10, kind: "between" }, "US dollars"), "1 milyar $–20 milyar $");
  });
});

test("4B-5 UI: tool badges stay on their cards; compare marks ▲ (comes first) and ▼", () => {
  for (const [level, puzzle] of Object.entries(dayLevels(9))) {
    let s = createGameState(puzzle, { startedAtMs: T0 });
    const [a, b, c] = puzzle.solutionIds;
    s = useGameTool(s, { type: VALUE_TOOL[level], targets: [c] }, T0 + 1000).state;
    s = useGameTool(s, { type: "compare", targets: [b, a] }, T0 + 2000).state;
    const badges = toolBadges(s.toolsUsed, s.puzzle);
    assert.deepEqual(badges.get(a), [{ kind: "compare", text: "⇅ ▲" }]);
    assert.deepEqual(badges.get(b), [{ kind: "compare", text: "⇅ ▼" }]);
    const valueBadge = badges.get(c)[0];
    assert.equal(valueBadge.kind, VALUE_TOOL[level]);
    if (level === "easy") assert.equal(valueBadge.text, `= ${puzzle.cardsById[c].display}`);
    if (level === "medium") assert.match(valueBadge.text, /^~/);
    if (level === "hard") assert.match(valueBadge.text, /–|≤|≥/);
    const entry = s.toolsUsed[1];
    assert.equal(compareResultText(entry, (id) => puzzle.cardsById[id].label),
      `First: ${puzzle.cardsById[a].label} · then: ${puzzle.cardsById[b].label}`);
    assert.equal(compareResultText({ targets: [a, b], result: { equal: true } }, (id) => id), `${a} = ${b}: same value`);
  }
});

test("4B-5 UI: Easy hints show ▲ / ▼ with the distance; Medium and Hard the distance only", () => {
  const levels = dayLevels(11);
  for (const [level, puzzle] of Object.entries(levels)) {
    const { event } = lockWrong(createGameState(puzzle, { startedAtMs: T0 }), T0 + 1000);
    const text = warningText(warningFromLockEvent(event));
    if (level === "easy") assert.match(text, /^[▲▼] (1 spot away|2\+ spots away)$/);
    else assert.match(text, /^(1 spot away|2\+ spots away)$/);
  }
  assert.equal(warningText({ severity: "yellow", direction: "up" }), "▲ 1 spot away");
  assert.equal(warningText({ severity: "red", direction: "down" }), "▼ 2+ spots away");
});

test("4B-5 UI: finish line with one multiplier, tool note, share text and card 🔍", async () => {
  const { easy, hard } = dayLevels(14);
  // Easy, 1 tool, perfect
  let s = createGameState(easy, { startedAtMs: T0 });
  s = useGameTool(s, { type: "exact", targets: [easy.solutionIds[2]] }, T0 + 500).state;
  for (let i = 0; i < 5; i += 1) s = lockRight(s, i, T0 + 25_000);
  let view = getPublicView(s);
  const mult = `×${view.effectiveMultiplier.toFixed(2)}`;
  assert.equal(multiplierEquationText(view), `Base ${view.score.total} → ${mult} (incl. −10% tool) = ${view.finalScore}`);
  assert.equal(shieldResultText(view), "🛡️ Perfect Shield");
  assert.match(formatShareText(view), /\n🛡️ 2\/2 · 🔍 1 tool · 🔥 Flawless\n/);
  let model = buildShareCardModel(view);
  assert.equal(model.toolsUsed, true);
  assert.equal(model.shieldText, "Perfect Shield");
  assert.match(scoreBreakdownText(view), /^Placement 880 · Clean locks — · Speed \+\d+$/);
  await inTurkish(() => {
    assert.equal(multiplierEquationText(view), `Temel ${view.score.total} → ${mult} (araç −%10 dahil) = ${view.finalScore}`);
    assert.match(formatShareText(view), /\n🛡️ 2\/2 · 🔍 1 araç · 🔥 Kusursuz\n/);
  });
  // the image draws the 🔍 pill (a magnifier: an arc) only when a tool was used
  const arcs = (m) => {
    const calls = [];
    const ctx = new Proxy({ measureText: (t) => ({ width: String(t).length * 20 }), createRadialGradient: () => ({ addColorStop() {} }) }, {
      get: (o, k) => (k in o ? o[k] : (...args) => { calls.push(k); }),
      set: () => true,
    });
    drawShareCard(ctx, m, null);
    return calls.filter((k) => k === "arc").length;
  };
  assert.equal(arcs(model) - arcs({ ...model, toolsUsed: false }), 1);

  // Easy, 2 errors, 2 tools: the bonus of the base score, then the tax (v2.9.0)
  s = createGameState(easy, { startedAtMs: T0 });
  s = useGameTool(s, { type: "exact", targets: [easy.solutionIds[3]] }, T0 + 500).state;
  s = useGameTool(s, { type: "compare", targets: [easy.solutionIds[4], easy.solutionIds[5]] }, T0 + 600).state;
  s = lockWrong(s, T0 + 1000).state;
  s = lockWrong(s, T0 + 2000).state;
  for (let i = 0; i < 5; i += 1) if (s.status === "playing") s = lockRight(s, i, T0 + 40_000);
  view = getPublicView(s);
  const effPct = 100 + Math.floor(((multiplierPct(easy.multiplier) - 100) * (view.score.total - 400) + 300) / 600);
  const taxed = `×${(Math.floor((effPct * 80 + 50) / 100) / 100).toFixed(2)}`;
  assert.deepEqual([view.shieldsBroken, effPct > 100], [2, true]);
  assert.equal(multiplierEquationText(view), `Base ${view.score.total} → ${taxed} (incl. −20% tools) = ${view.finalScore}`);
  assert.equal(shieldResultText(view), "💥 2/2 shields");
  assert.match(formatShareText(view), /\n🛡️ 0\/2 · 🕶️ (\d)\/\1 · 🔍 2 tools\n/, "won blind: every blind lock right");
  assert.equal(buildShareCardModel(view).shieldText, "2/2 shields");
  await inTurkish(() => {
    assert.equal(multiplierEquationText(view), `Temel ${view.score.total} → ${taxed} (araçlar −%20 dahil) = ${view.finalScore}`);
    assert.equal(shieldResultText(view), "💥 2/2 kalkan");
  });

  // Hard, out of shields: blind mode after the only shield (4B-5c), then a wrong blind lock → partial, no tool
  s = createGameState(hard, { startedAtMs: T0 });
  s = lockRight(s, 0, T0 + 5000);
  s = lockWrong(s, T0 + 6000).state;
  assert.equal(s.blindMode, true);
  const open = s.slots.map((slot, i) => (slot.lockState === "unlocked" ? i : -1)).filter((i) => i >= 0);
  for (const i of open) {                                   // the solution order, with the first two open cards swapped
    const at = s.slots.findIndex((slot) => slot.cardId === hard.solutionIds[i]);
    if (at !== i) s = swapSlots(s, i, at);
  }
  s = swapSlots(s, open[0], open[1]);
  for (const i of open) if (s.status === "playing" && s.slots[i].lockState === "unlocked") s = lockSlot(s, i, T0 + 7000).state;
  assert.equal(s.status, "finished");
  view = getPublicView(s);
  assert.equal(view.won, false);
  assert.equal(shieldResultText(view), "💥 Out of shields");
  assert.doesNotMatch(formatShareText(view), /🔍/);
  assert.equal(buildShareCardModel(view).toolsUsed, false);
  assert.match(scoreBreakdownText(view), /^In place \d\/6 \+\d+ · Order \d+\/15 \+\d+ · Locks 1 \+15 · Speed \+\d+$/);
  await inTurkish(() => assert.equal(shieldResultText(view, "card"), "Kalkan kalmadı"));
  assert.equal(TOOL_TAX_PCT.hard, 4);
});

test("4B-5b How to Play quotes the tool tax of TOOL_TAX_PCT (EN, TR and the pre-paint index.html)", async () => {
  const { easy, medium, hard } = TOOL_TAX_PCT;
  assert.deepEqual([easy, medium, hard], [10, 7, 4], "the strongest hint pays the most");
  const enText = `−${easy}% on Easy, −${medium}% on Medium, −${hard}% on Hard.`;
  assert.ok(i18n.t("howto.tools.html").includes(enText));
  assert.ok(readFileSync(join(ROOT, "index.html"), "utf8").includes(enText));
  await inTurkish(() => {
    assert.ok(i18n.t("howto.tools.html").includes(`Kolay'da −%${easy}, Orta'da −%${medium}, Zor'da −%${hard}.`));
  });
});

test("4B-5 docs: the v2 rules document and CLAUDE.md carry the spec", () => {
  const rules = readFileSync(join(ROOT, "docs", "game-rules.md"), "utf8");
  for (const phrase of ["locked v2 specification", "## 12. Test invariants", "SHIELDS_MAX", "0.888", "1.338", "+51 %",
                        "**2.07**", "**3.53**", "**5.00**", "4.2 %", "14.8 %", "21.4 %",
                        "**1044** / 1161", "**1010** / 1085", "**1588** / 1657 / 1726", "**566** / 590", "**800**", "**1004**",
                        "| Easy | exact value | 0 | 0 | ✓ | −10 % |", "| Medium | approximate value | 0.10 | 0.029 | ✓ | −7 % |",
                        "| Hard | shifted range | 0.25 | 0.072 | ✓ | −4 % |", "| Easy | ×1.00–1.40 | ×0.90–1.26 | ×0.80–1.12 |",
                        "| Medium | ×1.00–1.95 | ×0.93–1.81 | ×0.86–1.68 |", "| Hard | ×1.00–2.50 | ×0.96–2.40 | ×0.92–2.30 |",
                        "Phase 4C telemetry",
                        "20 / 6,570 (0.30 %, widest 0.528)", "kBeforeFirstError", "ΔM", "**untaxed** v2 final score", "a_i = max(0, (B_i − 400) / 600)", "snapshotAtError2",
                        "One multiplier rule (v2.9.0)", "`[min, max]` rule", "Year guard"]) {
    assert.ok(rules.includes(phrase), `game-rules.md: ${phrase}`);
  }
  const claude = readFileSync(join(ROOT, "CLAUDE.md"), "utf8");
  assert.match(claude, /\| 4B-5 \| Done \|/);
  assert.match(claude, /locked v2 rule specification/);
});
