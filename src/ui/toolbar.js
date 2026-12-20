// SixUp — tactical tool bar under the board (Phase 4B-5, v2 hands only).
//
// Two buttons: the level's value tool (Easy exact value, Medium approx value, Hard range) and the pairwise
// compare, each with its tax on the multiplier above its name (−10% / −7% / −4%). A used tool stays disabled.
// Picking targets: tap a tool, then a card (compare: two cards). While picking, the row shows what to tap and
// a Cancel button in place of the buttons (and tapping the tool again cancels too): one tap ends it.

import { t } from "../i18n/index.js";
import { h } from "./dom.js";
import { taxText, toolName } from "./toolLabels.js";

/**
 * @param {{onPick: (type: string) => void, onCancel: () => void}} handlers
 */
export function createToolbar(handlers) {
  const el = h("div", { class: "toolbar", role: "group", id: "toolbar" });

  /**
   * @param {{tools: {value: string, taxPct: number, valueUsed: boolean, compareUsed: boolean}|null,
   *          pick: {type: string, first: string|null}|null, playing: boolean}} model
   */
  function render({ tools, pick, playing }) {
    el.hidden = !tools;
    if (!tools) return;
    el.setAttribute("aria-label", t("tools.region"));
    if (pick) {
      const hint = pick.type === "compare"
        ? t(pick.first ? "tools.pick.compare2" : "tools.pick.compare1")
        : t("tools.pick.value", { tool: toolName(pick.type) });
      el.replaceChildren(
        h("p", { class: "toolbar__hint", id: "tool-hint", role: "status", text: hint }),
        h("button", { class: "btn btn--compact toolbar__cancel", type: "button", id: "tool-cancel",
                      onclick: () => handlers.onCancel(), text: t("tools.cancel") }));
      return;
    }
    const tax = taxText(tools.taxPct);
    const button = (type, used) => h("button", {
      class: `tool-btn${used ? " is-used" : ""}`, type: "button", id: `tool-${type === "compare" ? "compare" : "value"}`,
      "data-tool": type, disabled: used || !playing ? "disabled" : null,
      "aria-label": used ? t("tools.btnUsedAria", { tool: t(`tools.btn.${type}`) })
        : t("tools.btnAria", { tool: t(`tools.btn.${type}`), tax }),
      onclick: () => handlers.onPick(type),
    },
    h("span", { class: "tool-btn__tax", "aria-hidden": "true", text: used ? "✓" : tax }),
    h("span", { class: "tool-btn__name", "aria-hidden": "true", text: t(`tools.btn.${type}`) }));
    el.replaceChildren(button(tools.value, tools.valueUsed), button("compare", tools.compareUsed));
  }

  return { el, render };
}
