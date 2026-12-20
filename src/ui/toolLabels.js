// SixUp — texts of the Phase 4B-5 shields and tactical tools (pure helpers, no DOM).
//
// Tool results are numbers from the engine (src/engine/tools.js); here they become display strings in the
// category's own style ("1,250 km²", "$8.02B", "499 BCE", "41.3° S"), then go through the same localizer
// as the cards' real values (i18n.display: "1.250 km²", "8,02 milyar $", "MÖ 499" in Türkçe).

import { SHIELDS_MAX, TOOL_TAX_PCT, VALUE_TOOL } from "../engine/index.js";
import { i18n, t, tn } from "../i18n/index.js";

const grouped = (n) => {
  const [int, frac] = String(Math.abs(n)).split(".");
  const body = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${n < 0 ? "-" : ""}${body}${frac ? `.${frac}` : ""}`;
};

/** At most 3 significant digits, trailing zeros dropped (8016550000 / 1e9 → "8.02"). */
function short(n) {
  const digits = Math.max(0, 2 - Math.floor(Math.log10(Math.abs(n) || 1)));
  return String(Number(n.toFixed(Math.min(digits, 2))));
}

/** A clean number for display: float noise from the 10^k grid removed (0.30000000000000004 → 0.3). */
const clean = (n) => Number(Number(n).toPrecision(12));

/**
 * One value in the English display style of its category's unit (the data files' style), before localizing.
 * @param {string} unit the category's unit ("year", "m", "km²", "US dollars", "people", …)
 * @param {number} value
 */
export function formatUnitValue(unit, value) {
  const v = clean(value);
  switch (unit) {
    case "year": return v < 0 ? `${-v} BCE` : String(v);
    case "degrees": return v === 0 ? "0°" : `${Math.abs(v)}° ${v < 0 ? "S" : "N"}`;
    case "atomic number": return `Atomic #${v}`;
    case "US dollars": {
      const a = Math.abs(v);
      if (a >= 1e12) return `$${short(v / 1e12)}T`;
      if (a >= 1e9) return `$${short(v / 1e9)}B`;
      if (a >= 1e6) return `$${short(v / 1e6)}M`;
      return `$${grouped(v)}`;
    }
    case "people": {
      const a = Math.abs(v);
      if (a >= 1e9) return `${short(v / 1e9)} billion`;
      if (a >= 1e6) return `${short(v / 1e6)} million`;
      return grouped(v);
    }
    case "min": return `${v} min`;
    case "seats": return `${grouped(v)} seats`;
    case "episodes": return `${grouped(v)} ${v === 1 ? "episode" : "episodes"}`;
    default: return unit ? `${grouped(v)} ${unit}` : grouped(v);
  }
}

/** One value in the active language. */
export const toolValueText = (unit, value) => i18n.display(formatUnitValue(unit, value));

/**
 * The text of a value tool result: "1963" (exact), "~1990" (approx), "1950–1975" / "≤ 2020" / "≥ 1990" (range).
 * @param {{type: string, value?: number, center?: number, lo?: number, hi?: number, kind?: string}} result
 * @param {string} unit
 * @param {string|null} exactDisplay the card's own display string (exact value), when known
 */
export function valueResultText(result, unit, exactDisplay = null) {
  if (result.type === "exact") return exactDisplay ? i18n.display(exactDisplay) : toolValueText(unit, result.value);
  if (result.type === "approx") return `~${toolValueText(unit, result.center)}`;
  if (result.kind === "atMost") return `≤ ${toolValueText(unit, result.hi)}`;
  if (result.kind === "atLeast") return `≥ ${toolValueText(unit, result.lo)}`;
  return `${toolValueText(unit, result.lo)}–${toolValueText(unit, result.hi)}`;
}

/** "−10%" ("−%10"): a tool's tax on the multiplier. */
export const taxText = (pct) => t("tools.tax", { pct });

/** "exact value" | "approx value" | "range" | "compare" in the active language. */
export const toolName = (type) => t(`tools.name.${type}`);

/** "2 shields" / "1 shield" ("2 kalkan"). */
export const shieldsText = (count) => tn("tools.shields", count);

/**
 * The one-line briefing strip of a level (Phase 4B-5):
 *   "2 shields · exact value −10% · compare −10%" / "1 shield · range −4% · compare −4%"
 */
export function levelToolsStrip(level) {
  if (!VALUE_TOOL[level]) return null;
  const tax = taxText(TOOL_TAX_PCT[level]);
  return t("tools.strip", { shields: shieldsText(SHIELDS_MAX[level]), value: toolName(VALUE_TOOL[level]),
                            compare: toolName("compare"), tax });
}

/**
 * Badge text of each card a tool was used on, by card id: value tools "= 1963" / "~1990" / "1950–1975",
 * compare "⇅ ▲" (comes first: towards slot 1) / "⇅ ▼" / "⇅ =" (same value).
 * @param {object[]} toolsUsed state.toolsUsed (with results)
 * @param {{unit: string, cardsById: Record<string, {display?: string}>}} puzzle
 * @returns {Map<string, {text: string, kind: string}[]>}
 */
export function toolBadges(toolsUsed, puzzle) {
  const badges = new Map();
  const add = (id, badge) => badges.set(id, [...(badges.get(id) ?? []), badge]);
  for (const tool of toolsUsed ?? []) {
    const r = tool.result;
    if (!r) continue;
    if (tool.type === "compare") {
      const [a, b] = tool.targets;
      if (r.equal) {
        add(a, { kind: "compare", text: "⇅ =" });
        add(b, { kind: "compare", text: "⇅ =" });
      } else {
        add(r.ahead, { kind: "compare", text: "⇅ ▲" });
        add(r.behind, { kind: "compare", text: "⇅ ▼" });
      }
    } else {
      const id = tool.targets[0];
      const text = valueResultText(r, puzzle.unit, puzzle.cardsById?.[id]?.display ?? null);
      add(id, { kind: tool.type, text: tool.type === "exact" ? `= ${text}` : text });
    }
  }
  return badges;
}

/** Toast text of a compare (a toolsUsed entry): "First: A · then: B" or "A = B: same value". */
export function compareResultText(entry, labelOf) {
  const r = entry.result;
  if (r.equal) return t("tools.compare.equal", { a: labelOf(entry.targets[0]), b: labelOf(entry.targets[1]) });
  return t("tools.compare.result", { a: labelOf(r.ahead), b: labelOf(r.behind) });
}
