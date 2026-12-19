// SixUp — Settings drawer: Appearance & Help, Recovery / Sync Key, Report a Bug / Suggest an Idea and the
// version line. 5 quick taps on it show a small Admin Access box (the Sandbox opens only with the right admin
// code) or, while the Sandbox is on, switch it off; see sandbox.js.

import { normalizeSyncKey } from "../engine/index.js";
import { APP_VERSION } from "../version.js";
import { h, ICONS } from "./dom.js";
import { THEME_OPTIONS } from "./theme.js";

export const MASKED_SYNC_KEY = "SIXUP-••••-••••";

/** The masked form shown by default. */
export function maskSyncKey(key) {
  return normalizeSyncKey(key) ? MASKED_SYNC_KEY : "SIXUP-????-????";
}

/**
 * Check a pasted recovery code: trim + upper case, then the engine's validator.
 * @returns {{ok: true, key: string} | {ok: false, error: string}}
 */
export function validateRestoreInput(input) {
  const text = typeof input === "string" ? input.trim().toUpperCase() : "";
  if (!text) return { ok: false, error: "Paste a key in the form SIXUP-XXXX-XXXX." };
  const key = normalizeSyncKey(text);
  if (!key) return { ok: false, error: "That isn't a valid key. It looks like SIXUP-XXXX-XXXX (no 0, O, 1, I or L)." };
  return { ok: true, key };
}

/**
 * @param {{drawer: object, theme: object, store: object, copyText: Function, toast: Function, log: Function,
 *          onHowTo: () => void, onFeedback: () => void,
 *          onVersionTap: () => "none"|"prompt"|"exited",
 *          onAdminUnlock: (code: string) => Promise<{ok: boolean, error?: string}>}} deps
 */
export function openSettings({ drawer, theme, store, copyText, toast, log, onHowTo, onFeedback, onVersionTap,
                               onAdminUnlock }) {
  // ---- Appearance & Help
  const themeButtons = THEME_OPTIONS.map((option) => h("button", {
    class: "segmented__btn", type: "button", role: "radio", dataset: { theme: option.value }, text: option.label,
  }));
  const markTheme = () => {
    const current = theme.getPreference();
    for (const btn of themeButtons) {
      const on = btn.dataset.theme === current;
      btn.setAttribute("aria-checked", String(on));
      btn.classList.toggle("is-active", on);
    }
  };
  themeButtons.forEach((btn) => btn.addEventListener("click", () => {
    theme.setPreference(btn.dataset.theme);
    markTheme();
  }));
  markTheme();

  // ---- Recovery / Sync Key
  let revealed = false;
  const keyText = h("code", { class: "synckey__code", id: "synckey-value" });
  const revealBtn = h("button", { class: "btn btn--sm", type: "button", id: "synckey-reveal", "aria-pressed": "false",
                                  "aria-controls": "synckey-value" });
  const showKey = () => {
    const key = store.getOrCreateSyncKey();
    keyText.textContent = revealed ? key : maskSyncKey(key);
    revealBtn.textContent = revealed ? "Hide" : "Reveal";
    revealBtn.setAttribute("aria-pressed", String(revealed));
  };
  revealBtn.addEventListener("click", () => { revealed = !revealed; showKey(); });
  const copyBtn = h("button", { class: "btn btn--sm", type: "button", id: "synckey-copy" },
    h("span", { class: "btn__icon", "aria-hidden": "true", html: ICONS.copy }), "Copy");
  copyBtn.addEventListener("click", async () => {
    const ok = await copyText(store.getOrCreateSyncKey());
    log("synckey-copy", { ok });
    toast(ok ? "Sync key copied" : "Couldn't copy — please try again", { type: ok ? "success" : "warning-red" });
  });
  const restoreInput = h("input", {
    class: "field__input", id: "synckey-restore", type: "text", autocomplete: "off", autocapitalize: "characters",
    spellcheck: "false", placeholder: "SIXUP-XXXX-XXXX", maxlength: "40", "aria-describedby": "synckey-error",
  });
  const restoreError = h("p", { class: "field__error", id: "synckey-error", role: "alert", hidden: true });
  const restoreBtn = h("button", { class: "btn btn--sm", type: "button", id: "synckey-restore-btn", text: "Restore" });
  restoreInput.addEventListener("input", () => { restoreError.hidden = true; restoreInput.removeAttribute("aria-invalid"); });
  restoreBtn.addEventListener("click", () => {
    const check = validateRestoreInput(restoreInput.value);
    if (!check.ok) {
      restoreError.textContent = check.error;
      restoreError.hidden = false;
      restoreInput.setAttribute("aria-invalid", "true");
      log("synckey-restore", { ok: false });
      return;
    }
    const saved = store.restoreSyncKey(check.key);
    log("synckey-restore", { ok: Boolean(saved) });
    if (!saved) {
      restoreError.textContent = "Couldn't save the key on this device.";
      restoreError.hidden = false;
      return;
    }
    restoreInput.value = "";
    revealed = false;
    showKey();
    toast("Sync key restored", { type: "success" });
  });
  showKey();

  // ---- Admin Access box (shown after 5 quick taps on the version line while the Sandbox is off)
  const adminInput = h("input", {
    class: "field__input", id: "admin-code", type: "password", autocomplete: "off", autocapitalize: "off",
    autocorrect: "off", spellcheck: "false", maxlength: "256", "aria-label": "Admin code",
    "aria-describedby": "admin-error",
  });
  const adminError = h("p", { class: "field__error", id: "admin-error", role: "alert", hidden: true });
  const unlockBtn = h("button", { class: "btn btn--primary btn--sm", type: "submit", id: "admin-unlock", text: "Unlock" });
  const hideAdmin = () => {
    adminInput.value = "";
    adminError.hidden = true;
    adminInput.removeAttribute("aria-invalid");
    adminBox.hidden = true;
  };
  const adminBox = h("form", { class: "admin-box", id: "admin-access", "aria-labelledby": "admin-access-title",
                               autocomplete: "off", novalidate: true, hidden: true },
    h("h3", { class: "settings-block__title", id: "admin-access-title", text: "Admin Access" }),
    adminInput,
    adminError,
    h("div", { class: "admin-box__actions" },
      h("button", { class: "btn btn--sm", type: "button", id: "admin-cancel", onclick: hideAdmin, text: "Cancel" }),
      unlockBtn));
  adminInput.addEventListener("input", () => { adminError.hidden = true; adminInput.removeAttribute("aria-invalid"); });
  adminBox.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (unlockBtn.disabled) return;
    const code = adminInput.value;
    adminInput.value = "";                       // the code never stays in the page
    unlockBtn.disabled = true;
    let result;
    try {
      result = await onAdminUnlock(code);
    } finally {
      unlockBtn.disabled = false;
    }
    if (result?.ok) {
      hideAdmin();
      return;
    }
    adminError.textContent = result?.error || "Invalid admin code";
    adminError.hidden = false;
    adminInput.setAttribute("aria-invalid", "true");
    adminInput.focus();
  });

  // ---- Version line (Admin Access / Sandbox trigger)
  const version = h("button", {
    class: "version-line", type: "button", id: "version-line", "aria-label": `SixUp version ${APP_VERSION}`,
    text: `SixUp v${APP_VERSION}`,
    onclick: () => {
      if (onVersionTap() !== "prompt") return;
      adminBox.hidden = false;
      adminError.hidden = true;
      adminInput.focus();
    },
  });

  drawer.setContent(
    h("section", { class: "settings-block", "aria-labelledby": "set-appearance" },
      h("h3", { class: "settings-block__title", id: "set-appearance", text: "Appearance & Help" }),
      h("div", { class: "segmented", role: "radiogroup", "aria-label": "Theme" }, themeButtons),
      h("button", { class: "row-btn", type: "button", id: "settings-howto", "aria-haspopup": "dialog", onclick: onHowTo },
        h("span", { class: "row-btn__icon", "aria-hidden": "true", text: "?" }),
        h("span", { class: "row-btn__text", text: "How to Play" }),
        h("span", { class: "row-btn__chev", "aria-hidden": "true", html: ICONS.chevron }))),
    h("section", { class: "settings-block", "aria-labelledby": "set-sync" },
      h("h3", { class: "settings-block__title", id: "set-sync", text: "Recovery / Sync Key" }),
      h("p", { class: "form__note", text: "Your anonymous key. Keep it private: it will let you move your progress to another device." }),
      h("div", { class: "synckey" }, keyText, h("div", { class: "synckey__actions" }, revealBtn, copyBtn)),
      h("label", { class: "field__label", for: "synckey-restore", text: "Restore Key from another device" }),
      h("div", { class: "synckey__restore" }, restoreInput, restoreBtn),
      restoreError),
    h("section", { class: "settings-block", "aria-labelledby": "set-feedback" },
      h("h3", { class: "settings-block__title", id: "set-feedback", text: "Feedback" }),
      h("button", { class: "row-btn", type: "button", id: "settings-feedback", "aria-haspopup": "dialog", onclick: onFeedback },
        h("span", { class: "row-btn__icon", "aria-hidden": "true", html: ICONS.alert }),
        h("span", { class: "row-btn__text", text: "Report a Bug / Suggest an Idea" }),
        h("span", { class: "row-btn__chev", "aria-hidden": "true", html: ICONS.chevron }))),
    version,
    adminBox);
  drawer.open();
}
