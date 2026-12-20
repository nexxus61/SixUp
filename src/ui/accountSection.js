// SixUp — Phase 4C-1 Settings block "Account & Leaderboard" (shown only when the cloud is configured).
// Guest → "Sign in with Google" links Google to the same account (its scores stay); signed in with Google →
// "Sign Out". An optional nickname (2–20 characters) is the name shown on the leaderboards. A status line says
// whether every score is synced or how many wait for a connection.
// Admin accounts (003_admin_role.sql): while the signed-in account is a cloud admin (account.isAdmin), a small
// "Admin" badge sits next to the account line and a row opens the Sandbox / its developer tools without the code.

import { t, tn } from "../i18n/index.js";
import { h, ICONS } from "./dom.js";

/** The account line: guest / signed out / Google (with the e-mail when known). */
export function accountStatusText(account) {
  if (!account) return t("account.connecting");
  if (account.signedIn && !account.anonymous) {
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
 *          admin?: {isSandboxActive: () => boolean, onOpen: () => void}|null}} deps
 *   cloud: the sync controller (null while it is still loading); admin: the Sandbox shortcut of a cloud admin.
 * @returns {{el: HTMLElement, refresh: (cloud?: object|null) => void}}
 */
export function renderAccountSection({ cloud, onGoogle, onSignOut, toast, log, admin = null }) {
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
  const signOutBtn = h("button", { class: "btn btn--sm", type: "button", id: "account-signout",
                                   text: t("account.signOut") });
  const nameInput = h("input", {
    class: "field__input", id: "account-nickname", type: "text", autocomplete: "nickname", spellcheck: "false",
    maxlength: "20", placeholder: t("account.nicknamePlaceholder"), "aria-describedby": "account-nickname-error",
  });
  const nameError = h("p", { class: "field__error", id: "account-nickname-error", role: "alert", hidden: true });
  const saveBtn = h("button", { class: "btn btn--sm", type: "submit", id: "account-nickname-save",
                                text: t("account.save") });
  const nameForm = h("form", { class: "account__name", novalidate: true, autocomplete: "off" },
    h("label", { class: "field__label", for: "account-nickname", text: t("account.nickname") }),
    h("div", { class: "synckey__restore" }, nameInput, saveBtn),
    nameError);
  let nameTouched = false;

  const setBusy = (on) => {
    busy = on;
    for (const btn of [googleBtn, signOutBtn, saveBtn]) btn.disabled = on || !current;
  };

  function refresh(next = current) {
    current = next;
    const account = current?.account() ?? null;
    status.textContent = accountStatusText(account);
    sync.textContent = syncStatusText(account);
    sync.hidden = !sync.textContent;
    const google = Boolean(account?.signedIn && !account.anonymous);
    googleBtn.hidden = google;
    googleNote.hidden = google;
    signOutBtn.hidden = !google;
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
    googleBtn,
    googleNote,
    h("div", { class: "account__actions" }, signOutBtn),
    nameForm);
  refresh();
  return { el, refresh };
}
