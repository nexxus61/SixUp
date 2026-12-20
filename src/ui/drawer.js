// SixUp — responsive drawer: a bottom sheet on phones (< 640px), a centred modal on tablets and desktops
// (styles: .sheet in main.css). Built on the native <dialog> element opened with showModal(), which gives
// the Esc key, a focus trap and the top layer for free (no keyboard listeners of our own).
// Closes on Esc, on a click on the backdrop and on any [data-close] button. While any drawer is open the page
// behind it does not scroll; on close, focus returns to the control that opened it.

import { t } from "../i18n/index.js";
import { h, ICONS } from "./dom.js";

/** Lock or unlock page scrolling depending on whether any dialog is still open. */
export function syncScrollLock(doc = document) {
  doc.documentElement.classList.toggle("is-scroll-locked", doc.querySelector("dialog[open]") !== null);
}

/**
 * Add the standard close behaviour to a <dialog>. Returns { open(), close() }.
 * A backdrop click only counts when the press also started on the backdrop (a text selection dragged
 * out of the sheet does not close it).
 */
export function wireDialog(dialog, { onClose } = {}) {
  let returnFocus = null;
  let pressOnBackdrop = false;
  dialog.addEventListener("pointerdown", (e) => { pressOnBackdrop = e.target === dialog; });
  dialog.addEventListener("click", (e) => {
    if ((e.target === dialog && pressOnBackdrop) || e.target.closest?.("[data-close]")) close();
    pressOnBackdrop = false;
  });
  dialog.addEventListener("close", () => {
    syncScrollLock(dialog.ownerDocument);
    const target = returnFocus;
    returnFocus = null;
    if (target?.isConnected && typeof target.focus === "function") target.focus({ preventScroll: true });
    onClose?.();
  });

  function open() {
    if (dialog.open) return;
    if (!dialog.isConnected) dialog.ownerDocument.body.append(dialog);
    returnFocus = dialog.ownerDocument.activeElement;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    syncScrollLock(dialog.ownerDocument);
  }

  function close() {
    if (!dialog.open) return;
    if (typeof dialog.close === "function") dialog.close();
    else {
      dialog.removeAttribute("open");
      dialog.dispatchEvent(new Event("close"));
    }
  }

  return { open, close };
}

/**
 * A new drawer with a title, a close button and an empty body to fill.
 * @param {{id: string, title: string, className?: string, onClose?: () => void}} options
 */
export function createDrawer({ id, title, className = "", onClose }) {
  const titleId = `${id}-title`;
  const heading = h("h2", { id: titleId, text: title });
  const body = h("div", { class: "drawer__body" });
  const closeBtn = h("button", { class: "icon-btn icon-btn--sm", type: "button", "data-close": "",
                                 "aria-label": t("nav.close"), html: ICONS.close });
  const dialog = h("dialog", { class: `sheet drawer ${className}`.trim(), id, "aria-labelledby": titleId },
    h("div", { class: "sheet__inner" },
      h("div", { class: "sheet__head" },
        heading,
        closeBtn),
      body));
  const { open, close } = wireDialog(dialog, { onClose });
  return {
    el: dialog, body, heading, open, close,
    isOpen: () => dialog.open,
    /** Replace the body content. */
    setContent: (...nodes) => body.replaceChildren(...nodes.flat().filter(Boolean)),
    /** New heading text and close label (language switch, Phase 4B-4). */
    relabel(text) {
      if (typeof text === "string") heading.textContent = text;
      closeBtn.setAttribute("aria-label", t("nav.close"));
    },
  };
}

/** Close every open dialog (e.g. before the crash screen, which must not sit under the top layer). */
export function closeAllDialogs(doc = document) {
  for (const dialog of doc.querySelectorAll("dialog[open]")) {
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  }
  syncScrollLock(doc);
}
