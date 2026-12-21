// SixUp — Email + Password sign-in helpers (pure: no DOM, no storage, no network).
//
// The Settings form (src/ui/emailAuth.js) checks what the player typed with these rules before anything is sent, and
// src/cloud/sync.js turns every Supabase Auth or network failure into one short, stable error code that the UI shows
// through t("account.email.error.<code>"): a player never sees a raw server message, a stack trace or JSON.
// The Supabase project behind it (docs/supabase-setup.md, step 2): Email provider on, "Confirm email" off (a sign-up
// returns a session at once), magic links / email OTP off, minimum password length 6, no character rules.
// This module is imported by the eager UI, so it must stay free of any cloud runtime import (supabaseClient.js is
// loaded lazily, only when the cloud is configured): errors are read by their fields (kind, status, code, message).

/** Minimum password length (Supabase Auth → Providers → Email → Minimum password length). */
export const PASSWORD_MIN = 6;
/** Supabase hashes passwords with bcrypt, which reads at most 72 bytes; the server refuses longer ones. */
export const PASSWORD_MAX_BYTES = 72;
/** RFC 5321 limits: 254 characters for the whole address, 64 for the part before "@". */
export const EMAIL_MAX = 254;
export const EMAIL_LOCAL_MAX = 64;

/**
 * Every error code the email forms can show (t("account.email.error.<code>")), in English:
 *   invalid-email        the address is not a valid email address
 *   short-password       fewer than PASSWORD_MIN characters
 *   long-password        more than PASSWORD_MAX_BYTES bytes
 *   weak-password        refused by the server for another strength rule (e.g. a leaked password check)
 *   same-password        a new password equal to the current one
 *   invalid-credentials  wrong email or password
 *   email-taken          an account already uses this email (sign in, or continue with Google)
 *   email-not-confirmed  the address was never confirmed (only if "Confirm email" is turned on later)
 *   rate-limited         HTTP 429: too many attempts or emails (wait a few minutes, or continue with Google)
 *   session-expired      no valid session to change the password (request a new reset link)
 *   unavailable          email sign-in / sign-up is switched off on the server
 *   offline              no connection, or the request timed out
 *   failed               anything else
 */
export const AUTH_ERROR_CODES = Object.freeze([
  "invalid-email", "short-password", "long-password", "weak-password", "same-password", "invalid-credentials",
  "email-taken", "email-not-confirmed", "rate-limited", "session-expired", "unavailable", "offline", "failed",
]);

/** The email as it is sent: surrounding spaces (and invisible characters pasted with it) removed, lower case. */
export function normalizeEmail(input) {
  return String(input ?? "").replace(/[\u200B-\u200D\u2060\uFEFF]/g, "").trim().toLowerCase();
}

const EMAIL_PATTERN = /^[^\s@"(),:;<>[\\\]]+@[^\s@"(),:;<>[\\\]_.]+(?:\.[^\s@"(),:;<>[\\\]_.]+)*\.[^\s@"(),:;<>[\\\]_.\d]{2,}$/u;

/**
 * Check an email address typed by the player.
 * @returns {{ok: true, email: string} | {ok: false, error: "invalid-email"}}
 */
export function validateEmail(input) {
  const email = normalizeEmail(input);
  const at = email.lastIndexOf("@");
  if (!email || email.length > EMAIL_MAX || at < 1 || at > EMAIL_LOCAL_MAX || !EMAIL_PATTERN.test(email)
      || email.startsWith(".") || email.includes("..") || email.slice(0, at).endsWith(".")) {
    return { ok: false, error: "invalid-email" };
  }
  return { ok: true, email };
}

const utf8Length = (text) => new TextEncoder().encode(text).length;

/**
 * Check a password (never trimmed: spaces can be part of it). Length counts characters (code points), so a password
 * the browser accepts with minlength="6" is never refused by the server, which counts bytes.
 * @returns {{ok: true} | {ok: false, error: "short-password"|"long-password"}}
 */
export function validatePassword(password) {
  if (typeof password !== "string" || [...password].length < PASSWORD_MIN) return { ok: false, error: "short-password" };
  if (utf8Length(password) > PASSWORD_MAX_BYTES) return { ok: false, error: "long-password" };
  return { ok: true };
}

/**
 * Both checks of a sign-in / sign-up form, the email first (the order the fields are read in).
 * @returns {{ok: true, email: string} | {ok: false, error: string}}
 */
export function validateCredentials(email, password) {
  const checked = validateEmail(email);
  if (!checked.ok) return checked;
  const strong = validatePassword(password);
  return strong.ok ? checked : strong;
}

const TAKEN_CODES = new Set(["user_already_exists", "email_exists", "identity_already_exists"]);
const SESSION_CODES = new Set(["session_not_found", "session_expired", "bad_jwt", "no_authorization",
                               "refresh_token_not_found", "refresh_token_already_used",
                               "reauthentication_needed", "reauthentication_not_valid", "user_not_found"]);
const OFF_CODES = new Set(["email_provider_disabled", "signup_disabled", "provider_disabled"]);

/**
 * One error code (AUTH_ERROR_CODES) for any failure of an email auth request: a CloudError of
 * src/cloud/supabaseClient.js ({ kind, status, code, message }) or anything else that was thrown.
 */
export function authErrorCode(error) {
  if (!error || typeof error !== "object") return "failed";
  const kind = String(error.kind ?? "");
  const status = Number(error.status) || 0;
  const code = String(error.code ?? "").toLowerCase();
  const message = String(error.message ?? "");
  if (kind === "network") return "offline";
  if (status === 429 || code.startsWith("over_") || /rate limit/i.test(message)) return "rate-limited";
  if (code === "invalid_credentials" || /invalid login credentials/i.test(message)) return "invalid-credentials";
  if (TAKEN_CODES.has(code) || /already (?:been )?registered|already exists/i.test(message)) return "email-taken";
  if (code === "email_not_confirmed" || /email not confirmed/i.test(message)) return "email-not-confirmed";
  if (code === "same_password" || /different from the old password/i.test(message)) return "same-password";
  if (/longer than 72|too long/i.test(message) && /password/i.test(message)) return "long-password";
  if (code === "weak_password") return /at least|characters|length/i.test(message) ? "short-password" : "weak-password";
  if (code === "email_address_invalid" || /validate email|invalid format|email address .*invalid/i.test(message)) {
    return "invalid-email";
  }
  if (OFF_CODES.has(code) || /signups? not allowed|signups? (?:are )?disabled|provider is disabled/i.test(message)) {
    return "unavailable";
  }
  if (status === 401 || kind === "auth" || SESSION_CODES.has(code)) return "session-expired";
  return "failed";
}
