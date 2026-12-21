// SixUp — Email + Password sign-in UI (Settings → Account & Leaderboard) and the Set New Password form.
//
// "Continue with Email" sits under "Continue with Google", collapsed by default so the drawer stays short at
// 320–390 px. Opened, it shows a Sign In | Create Account switch and one real <form method="post"> (email +
// password, so iOS / iCloud Passwords and Chrome's password manager offer AutoFill and Save Password), an inline
// "Forgot password?" that turns the same form into a reset request, and an accessible show / hide password button.
// Inputs are checked here first (src/cloud/auth.js: no request for a malformed email or a short password); every
// server answer arrives as an error code and is shown in the active language. A request in flight disables the
// buttons (no double submit). After a language switch the Settings drawer is drawn again: state() hands the open
// form (mode, typed text, message codes) to the new one, so nothing is lost and every text follows the language.
// The Set New Password form opens in its own drawer when a password recovery link brings the player back.

import { AUTH_ERROR_CODES, PASSWORD_MIN, validateCredentials, validateEmail, validatePassword } from "../cloud/auth.js";
import { t } from "../i18n/index.js";
import { h, ICONS } from "./dom.js";

export const EMAIL_MODES = Object.freeze(["signin", "signup", "reset"]);
const INFO_CODES = new Set(["reset-sent", "confirm-email"]);
/** Error codes about the email field / the password field (they mark that input as invalid). */
const EMAIL_ERRORS = new Set(["invalid-email", "email-taken", "email-not-confirmed"]);
const PASSWORD_ERRORS = new Set(["short-password", "long-password", "weak-password", "same-password",
                                 "invalid-credentials"]);

/** The text of an error code in the active language (an unknown code reads as the generic failure). */
export function emailErrorText(code) {
  const known = AUTH_ERROR_CODES.includes(code) ? code : "failed";
  return t(`account.email.error.${known}`, { min: PASSWORD_MIN });
}

/** The text of an information code ("reset-sent" names the address it was sent to). */
export function emailInfoText(code, params = {}) {
  return INFO_CODES.has(code) ? t(`account.email.info.${code}`, params) : "";
}

/** The password autocomplete token of a mode: a saved password to sign in, a new one to create an account. */
export const passwordAutocomplete = (mode) => (mode === "signup" ? "new-password" : "current-password");

/**
 * A password input with its show / hide button (type="button", aria-pressed, aria-label in the active language).
 * @returns {{el: HTMLElement, input: HTMLInputElement, toggle: HTMLButtonElement, setShown: (on: boolean) => void,
 *            isShown: () => boolean}}
 */
export function passwordField({ id, label, autocomplete, describedBy, hint = null }) {
  const input = h("input", {
    class: "field__input password-field__input", id, name: "password", type: "password", autocomplete,
    minlength: String(PASSWORD_MIN), required: true, autocapitalize: "off", autocorrect: "off", spellcheck: "false",
    "aria-describedby": describedBy,
  });
  const icon = h("span", { class: "password-field__icon", "aria-hidden": "true", html: ICONS.eye });
  const toggle = h("button", { class: "password-field__toggle", type: "button", id: `${id}-toggle`,
                               "aria-controls": id, "aria-pressed": "false",
                               "aria-label": t("account.email.showPassword") }, icon);
  let shown = false;
  const setShown = (on) => {
    shown = Boolean(on);
    input.setAttribute("type", shown ? "text" : "password");
    toggle.setAttribute("aria-pressed", String(shown));
    toggle.setAttribute("aria-label", t(shown ? "account.email.hidePassword" : "account.email.showPassword"));
    icon.innerHTML = shown ? ICONS.eyeOff : ICONS.eye;
  };
  toggle.addEventListener("click", () => setShown(!shown));
  const labelEl = h("label", { class: "field__label", for: id, text: label });
  const el = h("div", { class: "field" }, labelEl, h("div", { class: "password-field" }, input, toggle), hint);
  return { el, input, toggle, setShown, isShown: () => shown };
}

/**
 * "Continue with Email": the collapsible Sign In / Create Account / reset form.
 * @param {{getCloud: () => object|null, toast: Function, log: Function,
 *          busy: {get: () => boolean, set: (on: boolean) => void}, onSignedIn?: () => void,
 *          carry?: object|null}} deps
 *   getCloud: the sync controller (signInWithEmail, signUpWithEmail, requestPasswordReset); busy: the account
 *   block's single busy flag (Google, Sign Out and this form never run at the same time); carry: state() of the
 *   form this one replaces (language switch).
 * @returns {{el: HTMLElement, setDisabled: (on: boolean) => void, setVisible: (on: boolean) => void,
 *            state: () => object, isExpanded: () => boolean}}
 */
export function renderEmailAuth({ getCloud, toast, log = () => {}, busy, onSignedIn = () => {}, carry = null }) {
  const state = {
    expanded: carry?.expanded === true,
    mode: EMAIL_MODES.includes(carry?.mode) ? carry.mode : "signin",
    error: typeof carry?.error === "string" ? carry.error : null,
    info: INFO_CODES.has(carry?.info) ? carry.info : null,
    infoParams: carry?.infoParams && typeof carry.infoParams === "object" ? { ...carry.infoParams } : {},
    pending: false,                          // this form's own request in flight (the label shows the busy text)
  };

  // ---- the collapsed toggle
  const toggleText = h("span", { class: "account__email-toggle-text", text: t("account.email.toggle") });
  const toggle = h("button", { class: "btn btn--block account__email-toggle", type: "button", id: "account-email-toggle",
                               "aria-expanded": "false", "aria-controls": "account-email-panel" },
    h("span", { class: "btn__icon", "aria-hidden": "true", html: ICONS.mail }),
    toggleText,
    h("span", { class: "account__email-chev", "aria-hidden": "true", html: ICONS.chevron }));

  // ---- Sign In | Create Account
  const modeButtons = ["signin", "signup"].map((mode) => h("button", {
    class: "segmented__btn", type: "button", id: `account-email-mode-${mode}`, dataset: { mode },
    "aria-pressed": "false", "aria-controls": "account-email-form", text: t(`account.email.mode.${mode}`),
  }));
  const modeGroup = h("div", { class: "segmented account__email-modes", role: "group", id: "account-email-modes",
                               "aria-label": t("account.email.modeLabel") }, modeButtons);

  // ---- the form
  const resetIntro = h("p", { class: "form__note", id: "account-reset-intro", text: t("account.email.resetIntro") });
  const emailInput = h("input", {
    class: "field__input account__email-input", id: "account-email", name: "email", type: "email",
    autocomplete: "email", inputmode: "email", autocapitalize: "off", autocorrect: "off", spellcheck: "false",
    required: true, maxlength: "254", "aria-describedby": "account-email-error account-email-info",
  });
  const emailField = h("div", { class: "field" },
    h("label", { class: "field__label", for: "account-email", text: t("account.email.label") }),
    emailInput);
  const hint = h("p", { class: "form__note account__password-hint", id: "account-password-hint",
                        text: t("account.email.passwordHint", { min: PASSWORD_MIN }) });
  const pw = passwordField({ id: "account-password", label: t("account.email.password"),
                             autocomplete: passwordAutocomplete(state.mode),
                             describedBy: "account-password-hint account-email-error", hint });
  const error = h("p", { class: "field__error", id: "account-email-error", role: "alert", hidden: true });
  const info = h("p", { class: "form__note account__email-info", id: "account-email-info", role: "status",
                        "aria-live": "polite", hidden: true });
  const submit = h("button", { class: "btn btn--primary btn--block account__email-submit", type: "submit",
                               id: "account-email-submit" });
  const forgot = h("button", { class: "link-btn", type: "button", id: "account-forgot", text: t("account.email.forgot") });
  const back = h("button", { class: "link-btn", type: "button", id: "account-reset-back", text: t("account.email.back") });
  const form = h("form", { class: "account__email-form", id: "account-email-form", method: "post", novalidate: true,
                           "aria-labelledby": "account-email-toggle" },
    resetIntro, emailField, pw.el, error, info, submit,
    h("div", { class: "account__email-links" }, forgot, back));
  const panel = h("div", { class: "account__email", id: "account-email-panel", hidden: true }, modeGroup, form);
  const el = h("div", { class: "account__email-block", id: "account-email-block" }, toggle, panel);

  let disabled = false;
  const controls = () => [toggle, ...modeButtons, submit, forgot, back, pw.toggle];

  function paintMessages() {
    error.textContent = state.error ? emailErrorText(state.error) : "";
    error.hidden = !state.error;
    info.textContent = state.info ? emailInfoText(state.info, state.infoParams) : "";
    info.hidden = !state.info;
    const emailBad = Boolean(state.error && EMAIL_ERRORS.has(state.error));
    const passwordBad = Boolean(state.error && PASSWORD_ERRORS.has(state.error));
    if (emailBad) emailInput.setAttribute("aria-invalid", "true");
    else emailInput.removeAttribute("aria-invalid");
    if (passwordBad && state.mode !== "reset") pw.input.setAttribute("aria-invalid", "true");
    else pw.input.removeAttribute("aria-invalid");
  }

  function paint() {
    const { mode, expanded } = state;
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.classList.toggle("is-open", expanded);
    panel.hidden = !expanded;
    for (const btn of modeButtons) {
      const on = btn.dataset.mode === mode;
      btn.setAttribute("aria-pressed", String(on));
      btn.classList.toggle("is-active", on);
    }
    const reset = mode === "reset";
    modeGroup.hidden = reset;
    resetIntro.hidden = !reset;
    pw.el.hidden = reset;
    pw.input.disabled = reset;               // a disabled field is neither required nor sent in reset mode
    pw.input.setAttribute("autocomplete", passwordAutocomplete(mode));
    hint.hidden = mode !== "signup";
    forgot.hidden = mode !== "signin";
    back.hidden = !reset;
    form.dataset.mode = mode;
    submit.textContent = t(state.pending ? `account.email.busy.${mode}` : `account.email.submit.${mode}`);
    if (state.pending) submit.setAttribute("aria-busy", "true");
    else submit.removeAttribute("aria-busy");
    for (const btn of controls()) btn.disabled = disabled || state.pending;
    paintMessages();
  }

  function setMode(mode) {
    if (!EMAIL_MODES.includes(mode) || disabled || state.pending) return;
    state.mode = mode;
    state.error = null;
    state.info = null;
    state.infoParams = {};
    if (mode === "reset") pw.setShown(false);
    paint();
  }

  toggle.addEventListener("click", () => {
    if (disabled || state.pending) return;
    state.expanded = !state.expanded;
    log("email-auth-toggle", { expanded: state.expanded });
    paint();
    if (state.expanded) emailInput.focus?.();
  });
  for (const btn of modeButtons) btn.addEventListener("click", () => setMode(btn.dataset.mode));
  forgot.addEventListener("click", () => {
    setMode("reset");
    emailInput.focus?.();
  });
  back.addEventListener("click", () => {
    setMode("signin");
    emailInput.focus?.();
  });
  const clearError = () => {
    if (!state.error) return;
    state.error = null;
    paintMessages();
  };
  emailInput.addEventListener("input", clearError);
  pw.input.addEventListener("input", clearError);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (disabled || state.pending || busy.get()) return;    // one request at a time (Enter, double tap)
    const cloud = getCloud();
    if (!cloud) return;
    const mode = state.mode;
    state.error = null;
    state.info = null;
    state.infoParams = {};
    const check = mode === "reset" ? validateEmail(emailInput.value)
      : validateCredentials(emailInput.value, pw.input.value);
    if (!check.ok) {
      state.error = check.error;
      log("email-auth", { mode, ok: false, error: check.error, local: true });
      paint();
      (EMAIL_ERRORS.has(check.error) ? emailInput : pw.input).focus?.();
      return;
    }
    pw.setShown(false);                      // password managers save a password field, not a text field
    state.pending = true;
    busy.set(true);
    paint();
    let result;
    try {
      if (mode === "signin") result = await cloud.signInWithEmail(emailInput.value, pw.input.value);
      else if (mode === "signup") result = await cloud.signUpWithEmail(emailInput.value, pw.input.value);
      else result = await cloud.requestPasswordReset(emailInput.value);
    } catch {
      result = { ok: false, error: "failed" };
    } finally {
      state.pending = false;
      busy.set(false);
    }
    log("email-auth", { mode, ok: Boolean(result?.ok), error: result?.ok ? null : result?.error ?? "failed",
                        outcome: result?.outcome ?? null });
    if (!result?.ok) {
      state.error = AUTH_ERROR_CODES.includes(result?.error) ? result.error : "failed";
      paint();
      (EMAIL_ERRORS.has(state.error) ? emailInput : pw.input).focus?.();
      return;
    }
    if (mode === "reset") {
      state.info = "reset-sent";
      state.infoParams = { email: result.email ?? emailInput.value.trim() };
      paint();
      return;
    }
    pw.input.value = "";                     // the password never stays in the page once it was used
    if (result.outcome === "confirm-email") {
      state.mode = "signin";
      state.info = "confirm-email";
      paint();
      return;
    }
    state.expanded = false;
    paint();
    toast(t(mode === "signup" ? "account.email.signedUpToast" : "account.email.signedInToast"), { type: "success" });
    onSignedIn();
  });

  // restore what the replaced form held (language switch)
  if (typeof carry?.email === "string") emailInput.value = carry.email;
  if (typeof carry?.password === "string" && state.mode !== "reset") pw.input.value = carry.password;
  if (carry?.passwordShown === true && state.mode !== "reset") pw.setShown(true);
  paint();

  return {
    el,
    /** Disable every control (another account action is running, or the cloud is still loading). */
    setDisabled(on) {
      disabled = Boolean(on);
      paint();
    },
    /** Show the block only to guests and signed-out players. */
    setVisible(on) {
      el.hidden = !on;
    },
    isExpanded: () => state.expanded,
    /** What the form holds now, for the form that replaces it after a language switch. */
    state: () => ({
      expanded: state.expanded, mode: state.mode, error: state.error, info: state.info,
      infoParams: { ...state.infoParams }, email: emailInput.value, password: pw.input.value, passwordShown: pw.isShown(),
    }),
  };
}

/**
 * The Set New Password form of a password recovery link, drawn in its own drawer.
 * @param {{drawer: object, cloud: object, toast: Function, log?: Function, onDone?: () => void,
 *          onDismiss?: () => void, carry?: object|null}} deps
 * @returns {{state: () => object}}
 */
export function openNewPassword({ drawer, cloud, toast, log = () => {}, onDone = () => {}, onDismiss = () => {},
                                  carry = null }) {
  const email = cloud.account()?.email ?? null;
  let pending = false;
  let errorCode = typeof carry?.error === "string" ? carry.error : null;
  // the account's address for password managers (which account this new password belongs to); not shown twice
  const username = h("input", { type: "email", name: "email", autocomplete: "username", id: "new-password-username",
                                readonly: true, hidden: true, tabindex: "-1", "aria-hidden": "true" });
  username.value = email ?? "";
  const hint = h("p", { class: "form__note", id: "new-password-hint", text: t("account.email.passwordHint", { min: PASSWORD_MIN }) });
  const pw = passwordField({ id: "new-password", label: t("account.recovery.newPassword"), autocomplete: "new-password",
                             describedBy: "new-password-hint new-password-error", hint });
  const error = h("p", { class: "field__error", id: "new-password-error", role: "alert", hidden: true });
  const save = h("button", { class: "btn btn--primary btn--block", type: "submit", id: "new-password-save" });
  const later = h("button", { class: "link-btn", type: "button", id: "new-password-later", text: t("account.recovery.later") });
  const form = h("form", { class: "account__email-form password-form", id: "new-password-form", method: "post",
                           novalidate: true },
    h("p", { class: "password-form__intro", id: "new-password-intro",
             text: email ? t("account.recovery.intro", { email }) : t("account.recovery.introNoEmail") }),
    username, pw.el, error, save,
    h("div", { class: "account__email-links" }, later));

  function paint() {
    save.textContent = t(pending ? "account.recovery.busy" : "account.recovery.save");
    if (pending) save.setAttribute("aria-busy", "true");
    else save.removeAttribute("aria-busy");
    for (const btn of [save, later, pw.toggle]) btn.disabled = pending;
    error.textContent = errorCode ? emailErrorText(errorCode) : "";
    error.hidden = !errorCode;
    if (errorCode && PASSWORD_ERRORS.has(errorCode)) pw.input.setAttribute("aria-invalid", "true");
    else pw.input.removeAttribute("aria-invalid");
  }

  pw.input.addEventListener("input", () => {
    if (!errorCode) return;
    errorCode = null;
    paint();
  });
  later.addEventListener("click", () => {
    if (pending) return;
    log("password-recovery", { action: "later" });
    onDismiss();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (pending) return;
    errorCode = null;
    const check = validatePassword(pw.input.value);
    if (!check.ok) {
      errorCode = check.error;
      paint();
      pw.input.focus?.();
      return;
    }
    pw.setShown(false);
    pending = true;
    paint();
    let result;
    try {
      result = await cloud.updatePassword(pw.input.value);
    } catch {
      result = { ok: false, error: "failed" };
    } finally {
      pending = false;
    }
    log("password-recovery", { action: "save", ok: Boolean(result?.ok), error: result?.ok ? null : result?.error ?? "failed" });
    if (!result?.ok) {
      errorCode = AUTH_ERROR_CODES.includes(result?.error) ? result.error : "failed";
      paint();
      pw.input.focus?.();
      return;
    }
    pw.input.value = "";
    paint();
    toast(t("account.recovery.savedToast"), { type: "success" });
    onDone();
  });

  if (typeof carry?.password === "string") pw.input.value = carry.password;
  if (carry?.passwordShown === true) pw.setShown(true);
  paint();
  drawer.setContent(form);
  drawer.open();
  pw.input.focus?.();
  return { state: () => ({ error: errorCode, password: pw.input.value, passwordShown: pw.isShown() }) };
}
