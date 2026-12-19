// SixUp — crash recovery card ("Something went wrong") shown instead of a blank page when the app hits an
// unexpected runtime error. Saved games are not touched; the report is redacted (see utils/logger.js).

import { errorSummary } from "../utils/logger.js";
import { h, ICONS } from "./dom.js";

/**
 * Show the crash card over the page (any open dialog must be closed first: dialogs sit in the top layer).
 * @param {{error: unknown, onReload: () => void, onCopy: () => void, root?: HTMLElement}} options
 * @returns {HTMLElement} the card's container
 */
export function renderCrashScreen({ error, onReload, onCopy, root = document.body }) {
  root.querySelector(".crash")?.remove();
  const reload = h("button", { class: "btn btn--primary btn--block", type: "button", id: "crash-reload", onclick: onReload,
                               text: "Reload App" });
  const screen = h("div", { class: "crash", role: "alertdialog", "aria-modal": "true", "aria-labelledby": "crash-title",
                            "aria-describedby": "crash-text" },
    h("div", { class: "crash__card" },
      h("span", { class: "crash__icon", "aria-hidden": "true", html: ICONS.alert }),
      h("h1", { class: "crash__title", id: "crash-title", text: "Something went wrong" }),
      h("p", { class: "crash__text", id: "crash-text", text: "SixUp hit an unexpected error. Your saved games are safe — reloading usually fixes it." }),
      h("pre", { class: "crash__summary", id: "crash-summary", text: errorSummary(error) }),
      reload,
      h("button", { class: "btn btn--block", type: "button", id: "crash-copy", onclick: onCopy },
        h("span", { class: "btn__icon", "aria-hidden": "true", html: ICONS.copy }), "Copy Error Report"),
      h("p", { class: "crash__note", text: "The report never includes your sync key or any puzzle answer." })));
  root.append(screen);
  document.documentElement.classList.add("is-scroll-locked");
  reload.focus({ preventScroll: true });
  return screen;
}
