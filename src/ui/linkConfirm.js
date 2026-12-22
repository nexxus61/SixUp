// SixUp — v2.8.1: the question before a link signs this device in to an account ("Sign in with this link?").
//
// A password reset link opened on a device that did not ask for it, or any link that carries a session, waits here
// (src/cloud/sync.js: pendingLink / acceptLink / declineLink). The drawer names the account, says what changes on this
// device (the current account is signed out, a guest's results move) and offers Cancel (focused first) and Sign In.
// Closing it in any way (Cancel, ×, Esc, the backdrop) is a "no": main.js then drops the link, nothing changes.

import { t, tn } from "../i18n/index.js";
import { h } from "./dom.js";

/** What signing in changes on this device, in the active language (may be empty). */
export function linkEffects({ current, currentEmail, results }) {
  const lines = [];
  if (current === "account") {
    lines.push(currentEmail ? t("account.link.leaveEmail", { email: currentEmail }) : t("account.link.leave"));
  } else if (current === "guest") lines.push(t("account.link.leaveGuest"));
  if (results > 0) lines.push(tn("account.link.moves", results));
  return lines;
}

/**
 * Fill and open the drawer.
 * @param {{drawer: object, link: {email: string|null, recovery: boolean, current: string, currentEmail: string|null,
 *          results: number}, onAccept: () => Promise<boolean>, onCancel: () => void}} deps
 *   onAccept: signs in; false when nothing changed because the connection failed (the question stays open).
 */
export function openLinkConfirm({ drawer, link, onAccept, onCancel }) {
  const effects = linkEffects(link);
  const error = h("p", { class: "field__error", id: "link-confirm-error", role: "alert", hidden: true });
  const cancel = h("button", { class: "btn", type: "button", id: "link-confirm-cancel",
                               text: t("account.link.cancel") });
  const accept = h("button", { class: "btn btn--primary", type: "button", id: "link-confirm-accept",
                               "aria-describedby": "link-confirm-warning", text: t("account.link.accept") });
  function setBusy(on) {
    cancel.disabled = on;
    accept.disabled = on;
    accept.textContent = t(on ? "account.link.busy" : "account.link.accept");
    if (on) accept.setAttribute("aria-busy", "true");
    else accept.removeAttribute("aria-busy");
  }
  cancel.addEventListener("click", () => onCancel());
  accept.addEventListener("click", async () => {
    if (accept.disabled) return;
    error.hidden = true;
    setBusy(true);
    const done = await onAccept();
    if (done) return;
    setBusy(false);
    error.textContent = t("account.link.offline");
    error.hidden = false;
  });
  drawer.setContent(h("div", { class: "link-confirm", id: "link-confirm" },
    h("p", { text: t(link.recovery ? "account.link.introReset" : "account.link.intro") }),
    h("p", { class: "link-confirm__email", id: "link-confirm-email", text: link.email ?? t("account.link.noEmail") }),
    effects.length ? h("ul", { id: "link-confirm-effects" }, effects.map((text) => h("li", { text }))) : null,
    h("p", { class: "link-confirm__warning", id: "link-confirm-warning", text: t("account.link.warning") }),
    error,
    h("div", { class: "form__actions" }, cancel, accept)));
  drawer.open();
  cancel.focus?.();
}
