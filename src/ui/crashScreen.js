// SixUp — crash recovery card ("Something went wrong") shown instead of a blank page when the app hits an
// unexpected runtime error. Saved games are not touched; the report is redacted (see utils/logger.js).

import { t } from "../i18n/index.js";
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
                               text: t("crash.reload") });
  const screen = h("div", { class: "crash", role: "alertdialog", "aria-modal": "true", "aria-labelledby": "crash-title",
                            "aria-describedby": "crash-text" },
    h("div", { class: "crash__card" },
      h("span", { class: "crash__icon", "aria-hidden": "true", html: ICONS.alert }),
      h("h1", { class: "crash__title", id: "crash-title", text: t("crash.title") }),
      h("p", { class: "crash__text", id: "crash-text", text: t("crash.text") }),
      h("pre", { class: "crash__summary", id: "crash-summary", text: errorSummary(error) }),
      reload,
      h("button", { class: "btn btn--block", type: "button", id: "crash-copy", onclick: onCopy },
        h("span", { class: "btn__icon", "aria-hidden": "true", html: ICONS.copy }), t("crash.copy")),
      h("p", { class: "crash__note", text: t("crash.note") })));
  root.append(screen);
  document.documentElement.classList.add("is-scroll-locked");
  reload.focus({ preventScroll: true });
  return screen;
}
