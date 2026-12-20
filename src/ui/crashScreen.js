// SixUp — crash recovery card ("Something went wrong") shown instead of a blank page when the app hits an
// unexpected runtime error. Saved games are not touched; the report is redacted (see utils/logger.js).

import EN from "../i18n/en.js";
import { t } from "../i18n/index.js";
import { errorSummary } from "../utils/logger.js";
import { h, ICONS } from "./dom.js";

export const SIMULATED_CRASH_KEY = "crash.simulated";

/**
 * The Sandbox "Test Crash Screen" error. Its message stays English (log, copied report: diagnostics are English);
 * the card shows it in the active language through its `i18nKey` (crashSummaryText).
 */
export function createSimulatedCrash() {
  const error = new Error(EN[SIMULATED_CRASH_KEY]);
  error.i18nKey = SIMULATED_CRASH_KEY;
  return error;
}

/**
 * The one-line summary on the crash card: a known test error in the active language ("Error: Sandbox test crash
 * (simulated)" in English), any real runtime error as its redacted technical text (errorSummary).
 */
export function crashSummaryText(error, translate = t) {
  if (error instanceof Error && error.i18nKey === SIMULATED_CRASH_KEY) {
    return `${error.name || "Error"}: ${translate(SIMULATED_CRASH_KEY)}`;
  }
  return errorSummary(error);
}

/**
 * Show the crash card over the page (any open dialog must be closed first: dialogs sit in the top layer).
 * @param {{error: unknown, onReload: () => void, onCopy: () => void, root?: HTMLElement}} options
 * @returns {HTMLElement} the card's container
 */
export function renderCrashScreen({ error, onReload, onCopy, root = document.body }) {
  root.querySelector(".crash")?.remove();
  const reload = h("button", { class: "btn btn--primary btn--block", type: "button", id: "crash-reload", onclick: onReload,
                               text: t("crash.reload") });
  const screen = h("div", { class: "crash", role: "alertdialog", "aria-modal": "true", "aria-labelledby": "crash-title",
                            "aria-describedby": "crash-text" },
    h("div", { class: "crash__card" },
      h("span", { class: "crash__icon", "aria-hidden": "true", html: ICONS.alert }),
      h("h1", { class: "crash__title", id: "crash-title", text: t("crash.title") }),
      h("p", { class: "crash__text", id: "crash-text", text: t("crash.text") }),
      h("pre", { class: "crash__summary", id: "crash-summary", text: crashSummaryText(error) }),
      reload,
      h("button", { class: "btn btn--block", type: "button", id: "crash-copy", onclick: onCopy },
        h("span", { class: "btn__icon", "aria-hidden": "true", html: ICONS.copy }), t("crash.copy")),
      h("p", { class: "crash__note", text: t("crash.note") })));
  root.append(screen);
  document.documentElement.classList.add("is-scroll-locked");
  reload.focus({ preventScroll: true });
  return screen;
}
