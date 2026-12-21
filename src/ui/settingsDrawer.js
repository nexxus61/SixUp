// SixUp — Settings drawer: Appearance & Help, Recovery / Sync Key, Report a Bug / Suggest an Idea and the
// version line. 5 quick taps on it show a small Admin Access box (the Sandbox opens only with the right admin
// code) or, while the Sandbox is on, switch it off; see sandbox.js.
// Phase 4B-4: every text through t(); a compact "Language / Dil: English | Türkçe" switch sits under the theme.
// Phase 4C-1: when the cloud is configured, an "Account & Leaderboard" block (accountSection.js) follows; a cloud
// admin (003_admin_role.sql) sees an Admin badge and an Open Sandbox / Sandbox Tools row there. Continue with Google
// and the collapsed Continue with Email (Email + Password, emailAuth.js) are its sign-in options.
// v2.7.0: the last block, App & Updates (appUpdate.js), shows "SixUp v2.7.0" (still the 5-tap version line) and one
// button: Check for updates → Checking... → Up to date (v2.7.0) / Offline — try again later / Update now.

import { normalizeSyncKey } from "../engine/index.js";
import { LANGUAGES, LANGUAGE_NAMES, i18n, legalPageHref, t } from "../i18n/index.js";
import { APP_VERSION } from "../version.js";
import { h, ICONS } from "./dom.js";
import { renderAccountSection } from "./accountSection.js";
import { renderUpdateSection } from "./appUpdate.js";
import { THEME_OPTIONS } from "./theme.js";
import { INVALID_ADMIN_CODE } from "./sandbox.js";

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
  if (!text) return { ok: false, error: t("settings.keyEmpty") };
  const key = normalizeSyncKey(text);
  if (!key) return { ok: false, error: t("settings.keyInvalid") };
  return { ok: true, key };
}

/** The admin gate's English error constant shown in the active language. */
function adminErrorText(error) {
  return !error || error === INVALID_ADMIN_CODE ? t("admin.invalid") : error;
}

/**
 * @param {{drawer: object, theme: object, store: object, copyText: Function, toast: Function, log: Function,
 *          onHowTo: () => void, onFeedback: () => void,
 *          onVersionTap: () => "none"|"prompt"|"exited",
 *          onAdminUnlock: (code: string) => Promise<{ok: boolean, error?: string}>,
 *          onLanguage?: (code: "en"|"tr") => Promise<boolean>,
 *          account?: {cloud: object|null, onGoogle: () => Promise<void>, onSignOut: () => Promise<void>,
 *                     admin?: {isSandboxActive: () => boolean, onOpen: () => void}|null,
 *                     onRecovery?: () => void}|null,
 *          accountCarry?: object|null,
 *          updates?: {updater: object, canReload?: () => boolean, onReload?: () => void}|null}} deps
 *   account: only when the cloud is configured (cloud is null while it is still loading); account.admin: the
 *   Sandbox shortcut shown while a cloud admin is signed in (the 5 taps then open the Sandbox without the code);
 *   account.onRecovery: opens the Set New Password drawer; accountCarry: accountState() of the drawer this one
 *   replaces (a language switch keeps an open email form, its typed text and its messages); updates: the app updater
 *   (src/pwa/updater.js) behind the App & Updates button (without it only the version line shows).
 * @returns {{refreshAccount: (cloud?: object|null) => void, accountState: () => object|null}}
 */
export function openSettings({ drawer, theme, store, copyText, toast, log, onHowTo, onFeedback, onVersionTap,
                               onAdminUnlock, onLanguage, account = null, accountCarry = null, updates = null }) {
  const accountView = account ? renderAccountSection({ ...account, toast, log, carry: accountCarry }) : null;

  // ---- Appearance & Help
  const themeButtons = THEME_OPTIONS.map((option) => h("button", {
    class: "segmented__btn", type: "button", role: "radio", dataset: { theme: option.value },
    text: t(`theme.${option.value}`),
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

  // ---- Language / Dil: the names stay in their own language, so either reader can find theirs.
  const languageButtons = LANGUAGES.map((code) => h("button", {
    class: "segmented__btn", type: "button", role: "radio", dataset: { lang: code }, lang: code,
    text: LANGUAGE_NAMES[code],
  }));
  const markLanguage = () => {
    const current = i18n.getLanguage();
    for (const btn of languageButtons) {
      const on = btn.dataset.lang === current;
      btn.setAttribute("aria-checked", String(on));
      btn.classList.toggle("is-active", on);
    }
  };
  languageButtons.forEach((btn) => btn.addEventListener("click", async () => {
    if (btn.dataset.lang === i18n.getLanguage() && !onLanguage) return;
    languageButtons.forEach((b) => { b.disabled = true; });
    try {
      if (onLanguage) await onLanguage(btn.dataset.lang);
      else await i18n.setLanguage(btn.dataset.lang);
    } catch {
      toast(t("toast.languageFailed"), { type: "warning-red" });
    } finally {
      languageButtons.forEach((b) => { b.disabled = false; });
      markLanguage();
    }
  }));
  markLanguage();
  const languageRow = h("div", { class: "lang-row" },
    h("span", { class: "lang-row__label", id: "set-language", lang: "en", text: t("settings.language") }),
    h("div", { class: "segmented segmented--compact", role: "radiogroup", "aria-labelledby": "set-language" },
      languageButtons));

  // ---- Recovery / Sync Key
  let revealed = false;
  const keyText = h("code", { class: "synckey__code", id: "synckey-value" });
  const revealBtn = h("button", { class: "btn btn--sm", type: "button", id: "synckey-reveal", "aria-pressed": "false",
                                  "aria-controls": "synckey-value" });
  const showKey = () => {
    const key = store.getOrCreateSyncKey();
    keyText.textContent = revealed ? key : maskSyncKey(key);
    revealBtn.textContent = revealed ? t("settings.hide") : t("settings.reveal");
    revealBtn.setAttribute("aria-pressed", String(revealed));
  };
  revealBtn.addEventListener("click", () => { revealed = !revealed; showKey(); });
  const copyBtn = h("button", { class: "btn btn--sm", type: "button", id: "synckey-copy" },
    h("span", { class: "btn__icon", "aria-hidden": "true", html: ICONS.copy }), t("settings.copy"));
  copyBtn.addEventListener("click", async () => {
    const ok = await copyText(store.getOrCreateSyncKey());
    log("synckey-copy", { ok });
    toast(ok ? t("settings.keyCopied") : t("toast.copyFailed"), { type: ok ? "success" : "warning-red" });
  });
  const restoreInput = h("input", {
    class: "field__input", id: "synckey-restore", type: "text", autocomplete: "off", autocapitalize: "characters",
    spellcheck: "false", placeholder: "SIXUP-XXXX-XXXX", maxlength: "40", "aria-describedby": "synckey-error",
  });
  const restoreError = h("p", { class: "field__error", id: "synckey-error", role: "alert", hidden: true });
  const restoreBtn = h("button", { class: "btn btn--sm", type: "button", id: "synckey-restore-btn",
                                   text: t("settings.restore") });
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
      restoreError.textContent = t("settings.keySaveFailed");
      restoreError.hidden = false;
      return;
    }
    restoreInput.value = "";
    revealed = false;
    showKey();
    toast(t("settings.keyRestored"), { type: "success" });
  });
  showKey();

  // ---- Admin Access box (shown after 5 quick taps on the version line while the Sandbox is off)
  const adminInput = h("input", {
    class: "field__input", id: "admin-code", type: "password", autocomplete: "off", autocapitalize: "off",
    autocorrect: "off", spellcheck: "false", maxlength: "256", "aria-label": t("admin.code"),
    "aria-describedby": "admin-error",
  });
  const adminError = h("p", { class: "field__error", id: "admin-error", role: "alert", hidden: true });
  const unlockBtn = h("button", { class: "btn btn--primary btn--sm", type: "submit", id: "admin-unlock",
                                 text: t("admin.unlock") });
  const hideAdmin = () => {
    adminInput.value = "";
    adminError.hidden = true;
    adminInput.removeAttribute("aria-invalid");
    adminBox.hidden = true;
  };
  const adminBox = h("form", { class: "admin-box", id: "admin-access", "aria-labelledby": "admin-access-title",
                               autocomplete: "off", novalidate: true, hidden: true },
    h("h3", { class: "settings-block__title", id: "admin-access-title", text: t("admin.title") }),
    adminInput,
    adminError,
    h("div", { class: "admin-box__actions" },
      h("button", { class: "btn btn--sm", type: "button", id: "admin-cancel", onclick: hideAdmin, text: t("admin.cancel") }),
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
    adminError.textContent = adminErrorText(result?.error);
    adminError.hidden = false;
    adminInput.setAttribute("aria-invalid", "true");
    adminInput.focus();
  });

  // ---- Version line (Admin Access / Sandbox trigger), at the top of App & Updates
  const version = h("button", {
    class: "version-line", type: "button", id: "version-line", "aria-label": t("settings.version", { version: APP_VERSION }),
    text: `SixUp v${APP_VERSION}`,
    onclick: () => {
      if (onVersionTap() !== "prompt") return;
      adminBox.hidden = false;
      adminError.hidden = true;
      adminInput.focus();
    },
  });
  const appSection = updates?.updater
    ? renderUpdateSection({ ...updates, versionEl: version, log })
    : { el: h("section", { class: "settings-block app-update", id: "settings-app", "aria-labelledby": "set-app" },
        h("h3", { class: "settings-block__title", id: "set-app", text: t("settings.app") }), version) };

  drawer.setContent(
    h("section", { class: "settings-block", "aria-labelledby": "set-appearance" },
      h("h3", { class: "settings-block__title", id: "set-appearance", text: t("settings.appearance") }),
      h("div", { class: "segmented", role: "radiogroup", "aria-label": t("settings.theme") }, themeButtons),
      languageRow,
      h("button", { class: "row-btn", type: "button", id: "settings-howto", "aria-haspopup": "dialog", onclick: onHowTo },
        h("span", { class: "row-btn__icon", "aria-hidden": "true", text: "?" }),
        h("span", { class: "row-btn__text", text: t("settings.howto") }),
        h("span", { class: "row-btn__chev", "aria-hidden": "true", html: ICONS.chevron }))),
    accountView?.el ?? null,
    h("section", { class: "settings-block", "aria-labelledby": "set-sync" },
      h("h3", { class: "settings-block__title", id: "set-sync", text: t("settings.sync") }),
      h("p", { class: "form__note", text: t("settings.syncNote") }),
      h("div", { class: "synckey" }, keyText, h("div", { class: "synckey__actions" }, revealBtn, copyBtn)),
      h("label", { class: "field__label", for: "synckey-restore", text: t("settings.restoreLabel") }),
      h("div", { class: "synckey__restore" }, restoreInput, restoreBtn),
      restoreError),
    h("section", { class: "settings-block", "aria-labelledby": "set-feedback" },
      h("h3", { class: "settings-block__title", id: "set-feedback", text: t("settings.feedback") }),
      h("button", { class: "row-btn", type: "button", id: "settings-feedback", "aria-haspopup": "dialog", onclick: onFeedback },
        h("span", { class: "row-btn__icon", "aria-hidden": "true", html: ICONS.alert }),
        h("span", { class: "row-btn__text", text: t("settings.feedbackButton") }),
        h("span", { class: "row-btn__chev", "aria-hidden": "true", html: ICONS.chevron })),
      h("a", { class: "row-btn", id: "settings-privacy", href: legalPageHref("./privacy.html", i18n.getLanguage()) },
        h("span", { class: "row-btn__icon", "aria-hidden": "true", html: ICONS.shield }),
        h("span", { class: "row-btn__text", text: t("settings.privacy") }),
        h("span", { class: "row-btn__chev", "aria-hidden": "true", html: ICONS.chevron })),
      h("a", { class: "row-btn", id: "settings-terms", href: legalPageHref("./terms.html", i18n.getLanguage()) },
        h("span", { class: "row-btn__icon", "aria-hidden": "true", html: ICONS.document }),
        h("span", { class: "row-btn__text", text: t("settings.terms") }),
        h("span", { class: "row-btn__chev", "aria-hidden": "true", html: ICONS.chevron }))),
    appSection.el,
    adminBox);
  drawer.open();
  return { refreshAccount: (cloud) => accountView?.refresh(cloud), accountState: () => accountView?.state() ?? null };
}
