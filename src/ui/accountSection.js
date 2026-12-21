// SixUp — Phase 4C-1 Settings block "Account & Leaderboard" (shown only when the cloud is configured).
// Guest → "Continue with Google" links Google to the same account (its scores stay); signed in → "Sign Out". Under
// it, a collapsed "Continue with Email" opens Email + Password sign-in, account creation and the reset request
// (emailAuth.js); an email account gets exactly the same view as a Google one (status, nickname, sync line,
// leaderboard name, Sign Out). After a password recovery link, a "Set your new password" row reopens that form.
// An optional nickname (2–20 characters) is the name shown on the leaderboards. A status line says whether every
// score is synced or how many wait for a connection.
// Admin accounts (003_admin_role.sql): while the signed-in account is a cloud admin (account.isAdmin), a small
// "Admin" badge sits next to the account line and a row opens the Sandbox / its developer tools without the code.

import { t, tn } from "../i18n/index.js";
import { h, ICONS } from "./dom.js";
import { renderEmailAuth } from "./emailAuth.js";

/** The account line: guest / signed out / Google or email account (with the e-mail when known). */
export function accountStatusText(account) {
  if (!account) return t("account.connecting");
  if (account.signedIn && !account.anonymous) {
    if (account.method === "email") {
      return account.email ? t("account.emailSignedInEmail", { email: account.email }) : t("account.emailSignedIn");
    }
    return account.email ? t("account.googleEmail", { email: account.email }) : t("account.google");
  }
  return account.signedIn ? t("account.guest") : t("account.signedOut");
}

/** The sync line: "All scores synced" / "Offline · 2 scores waiting to sync" / … ("" when nothing to say). */
export function syncStatusText(account) {
  if (!account) return "";
  const parts = [];
  if (account.status === "offline") parts.push(t("account.status.offline"));
  else if (account.status === "syncing") parts.push(t("account.status.syncing"));
  else if (account.status === "error") parts.push(t("account.status.error"));
  if (account.pending > 0) parts.push(tn("account.pending", account.pending));
  else if (account.signedIn && account.status === "idle") parts.push(t("account.status.synced"));
  return parts.join(" · ");
}

/** true only for a signed-in, non-anonymous account the server lists as admin. */
export const isAdminAccount = (account) => Boolean(account?.signedIn && account.anonymous === false
  && account.isAdmin === true);

/**
 * @param {{cloud: object|null, onGoogle: () => Promise<void>, onSignOut: () => Promise<void>,
 *          toast: Function, log: Function,
 *          admin?: {isSandboxActive: () => boolean, onOpen: () => void}|null,
 *          onRecovery?: (() => void)|null, carry?: object|null}} deps
 *   cloud: the sync controller (null while it is still loading); admin: the Sandbox shortcut of a cloud admin;
 *   onRecovery: opens the Set New Password drawer; carry: state() of the block this one replaces (language switch).
 * @returns {{el: HTMLElement, refresh: (cloud?: object|null) => void, state: () => object}}
 */
export function renderAccountSection({ cloud, onGoogle, onSignOut, toast, log, admin = null, onRecovery = null,
                                       carry = null }) {
  let current = cloud;
  let busy = false;
  const status = h("p", { class: "account__status", id: "account-status" });
  const adminBadge = h("span", { class: "account__badge", id: "account-admin-badge", text: t("admin.badge"),
                                 hidden: true });
  const adminText = h("span", { class: "row-btn__text" });
  const adminBtn = h("button", { class: "row-btn", type: "button", id: "account-admin-tools", hidden: true },
    h("span", { class: "row-btn__icon", "aria-hidden": "true", html: ICONS.wrench }),
    adminText,
    h("span", { class: "row-btn__chev", "aria-hidden": "true", html: ICONS.chevron }));
  adminBtn.addEventListener("click", () => {
    if (!isAdminAccount(current?.account?.() ?? null)) return;   // the flag is checked again on every tap
    admin?.onOpen();
  });
  const sync = h("p", { class: "form__note account__sync", id: "account-sync", role: "status" });
  const googleBtn = h("button", { class: "btn btn--google btn--block", type: "button", id: "account-google" },
    h("span", { class: "btn__icon", "aria-hidden": "true", html: ICONS.google }),
    t("account.signIn"));
  const googleNote = h("p", { class: "form__note", id: "account-google-note", text: t("account.signInNote") });
  const recoveryBtn = h("button", { class: "row-btn account__recovery", type: "button", id: "account-recovery-open",
                                    hidden: true, "aria-haspopup": "dialog" },
    h("span", { class: "row-btn__icon", "aria-hidden": "true", html: ICONS.key }),
    h("span", { class: "row-btn__text", text: t("account.recovery.open") }),
    h("span", { class: "row-btn__chev", "aria-hidden": "true", html: ICONS.chevron }));
  recoveryBtn.addEventListener("click", () => {
    if (current?.account?.().recovery) onRecovery?.();
  });
  const signOutBtn = h("button", { class: "btn btn--sm", type: "button", id: "account-signout",
                                   text: t("account.signOut") });
  const nameInput = h("input", {
    class: "field__input", id: "account-nickname", type: "text", autocomplete: "nickname", spellcheck: "false",
    maxlength: "20", placeholder: t("account.nicknamePlaceholder"), "aria-describedby": "account-nickname-error",
  });
  const nameError = h("p", { class: "field__error", id: "account-nickname-error", role: "alert", hidden: true });
  const saveBtn = h("button", { class: "btn btn--sm", type: "submit", id: "account-nickname-save",
                                text: t("account.save") });
  const nameForm = h("form", { class: "account__name", id: "account-nickname-form", novalidate: true,
                               autocomplete: "off" },
    h("label", { class: "field__label", for: "account-nickname", text: t("account.nickname") }),
    h("div", { class: "synckey__restore" }, nameInput, saveBtn),
    nameError);
  let nameTouched = false;

  const email = renderEmailAuth({
    getCloud: () => current, toast, log,
    busy: { get: () => busy, set: (on) => setBusy(on) },
    onSignedIn: () => refresh(),
    carry: carry?.email ?? null,
  });

  function setBusy(on) {
    busy = on;
    for (const btn of [googleBtn, signOutBtn, saveBtn]) btn.disabled = on || !current;
    email.setDisabled(on || !current);
  }

  function refresh(next = current) {
    current = next;
    const account = current?.account() ?? null;
    status.textContent = accountStatusText(account);
    sync.textContent = syncStatusText(account);
    sync.hidden = !sync.textContent;
    const member = Boolean(account?.signedIn && !account.anonymous);   // a Google or email account
    googleBtn.hidden = member;
    googleNote.hidden = member;
    email.setVisible(!member);
    signOutBtn.hidden = !member;
    recoveryBtn.hidden = !(member && account.recovery === true && onRecovery);
    const isAdmin = Boolean(admin) && isAdminAccount(account);
    adminBadge.hidden = !isAdmin;
    adminBtn.hidden = !isAdmin;
    adminText.textContent = admin?.isSandboxActive() ? t("admin.openTools") : t("admin.openSandbox");
    if (!nameTouched) nameInput.value = account?.displayName ?? "";
    setBusy(busy);
  }

  nameInput.addEventListener("input", () => {
    nameTouched = true;
    nameError.hidden = true;
    nameInput.removeAttribute("aria-invalid");
  });
  googleBtn.addEventListener("click", async () => {
    if (busy || !current) return;
    setBusy(true);
    try {
      await onGoogle();
    } finally {
      setBusy(false);
    }
  });
  signOutBtn.addEventListener("click", async () => {
    if (busy || !current) return;
    setBusy(true);
    try {
      await onSignOut();
      nameTouched = false;
    } finally {
      setBusy(false);
      refresh();
    }
  });
  nameForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy || !current) return;
    setBusy(true);
    let result;
    try {
      result = await current.saveDisplayName(nameInput.value);
    } finally {
      setBusy(false);
    }
    log("nickname-save", { ok: Boolean(result?.ok), error: result?.ok ? null : result?.error ?? "failed" });
    if (result?.ok) {
      nameTouched = false;
      nameInput.value = result.name;
      toast(t("account.nicknameSaved"), { type: "success" });
      refresh();
      return;
    }
    nameError.textContent = t(`account.nickError.${result?.error ?? "failed"}`);
    nameError.hidden = false;
    nameInput.setAttribute("aria-invalid", "true");
  });

  const el = h("section", { class: "settings-block account", "aria-labelledby": "set-account" },
    h("h3", { class: "settings-block__title", id: "set-account", text: t("settings.account") }),
    h("div", { class: "account__head" },
      h("span", { class: "account__icon", "aria-hidden": "true", html: ICONS.user }),
      status,
      adminBadge),
    sync,
    adminBtn,
    recoveryBtn,
    googleBtn,
    email.el,
    googleNote,
    h("div", { class: "account__actions" }, signOutBtn),
    nameForm);
  if (typeof carry?.nickname === "string") {
    nameInput.value = carry.nickname;
    nameTouched = carry.nicknameTouched === true;
  }
  refresh();
  return {
    el, refresh,
    /** The open email form and a nickname being typed, for the block that replaces this one (language switch). */
    state: () => ({ email: email.state(), nickname: nameInput.value, nicknameTouched: nameTouched }),
  };
}
