// SixUp — Phase 4C-1 cloud configuration and the OAuth return handling (pure, no network).
//
// The cloud (Supabase: anonymous / Google sign-in, cloud saves, leaderboards, v2 telemetry) is OFF until a project
// URL and its anon (publishable) key are set. Both are public by design (row level security protects the data,
// supabase/migrations/001_phase_4c.sql), so they may be committed. Two ways, no build step:
//   1. fill SUPABASE_URL / SUPABASE_ANON_KEY below (docs/supabase-setup.md, step 3), or
//   2. set window.SIXUP_SUPABASE = { url, anonKey } in an inline <script> before ./src/main.js (local testing).
// Without a valid configuration nothing is loaded and no request is ever made: the game runs on localStorage only.

export const SUPABASE_URL = "https://nfosukbprxcvcfkkbgsg.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_sqmRxfBcXZMhovgBWy6TbQ_rVla5oHX";

/** The OAuth provider of "Sign in with Google" (Supabase Auth → Providers → Google). */
export const OAUTH_PROVIDER = "google";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * A usable configuration or a disabled one: { enabled: true, url, anonKey } | { enabled: false, reason }.
 * The URL must be https (http only for a local Supabase on localhost); trailing slashes are dropped. The key must
 * look like a Supabase anon JWT or a publishable key (sb_publishable_…); a secret / service key is refused.
 * @param {{url?: string, anonKey?: string}|null|undefined} input
 */
export function resolveCloudConfig(input) {
  const rawUrl = typeof input?.url === "string" ? input.url.trim() : "";
  const anonKey = typeof input?.anonKey === "string" ? input.anonKey.trim() : "";
  if (!rawUrl || !anonKey) return { enabled: false, reason: "not-configured" };
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return { enabled: false, reason: "bad-url" };
  }
  const local = LOCAL_HOSTS.has(url.hostname);
  if (!(url.protocol === "https:" || (url.protocol === "http:" && local)) || url.username || url.password
      || url.search || url.hash) {
    return { enabled: false, reason: "bad-url" };
  }
  if (/^sb_secret_/.test(anonKey) || isServiceRoleJwt(anonKey)) return { enabled: false, reason: "secret-key" };
  if (!/^sb_publishable_[A-Za-z0-9_-]{8,}$/.test(anonKey) && !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(anonKey)) {
    return { enabled: false, reason: "bad-key" };
  }
  return { enabled: true, url: `${url.origin}${url.pathname.replace(/\/+$/, "")}`, anonKey };
}

/** true for a JWT whose payload says role "service_role" (it must never reach a browser). */
function isServiceRoleJwt(key) {
  const part = key.split(".")[1];
  if (!part) return false;
  try {
    const json = JSON.parse(decodeBase64Url(part));
    return json?.role === "service_role";
  } catch {
    return false;
  }
}

function decodeBase64Url(text) {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(text.length / 4) * 4, "=");
  if (typeof atob === "function") return atob(b64);
  return Buffer.from(b64, "base64").toString("binary");
}

/** The page's configuration: window.SIXUP_SUPABASE first, else the constants above. */
export function pageCloudConfig(scope = globalThis) {
  const injected = scope?.SIXUP_SUPABASE;
  if (injected && typeof injected === "object") return resolveCloudConfig(injected);
  return resolveCloudConfig({ url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY });
}

const AUTH_QUERY = ["code", "error", "error_code", "error_description", "state", "sb"];
const AUTH_HASH = ["access_token", "refresh_token", "expires_in", "expires_at", "token_type", "type", "provider_token",
                   "provider_refresh_token", "error", "error_code", "error_description", "sb"];

/**
 * The result of an OAuth / identity-link redirect back to the page, and the page URL without it (the ?day=
 * of a Practice day is kept). Returns null when the URL carries nothing from Supabase Auth.
 *   { kind: "code", code }                                      PKCE (the default flow)
 *   { kind: "tokens", accessToken, refreshToken, expiresIn, expiresAt }   implicit flow (fallback)
 *   { kind: "error", error, code, description }                 e.g. code "identity_already_exists"
 * @param {string} href
 * @returns {null | {callback: object, cleanUrl: string}}
 */
export function takeAuthCallback(href) {
  let url;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const query = url.searchParams;
  const hash = new URLSearchParams(url.hash.startsWith("#") ? url.hash.slice(1) : "");
  let callback = null;
  const error = query.get("error") ?? hash.get("error");
  const errorCode = query.get("error_code") ?? hash.get("error_code");
  const errorDescription = query.get("error_description") ?? hash.get("error_description");
  if (error || errorCode || errorDescription) {
    callback = { kind: "error", error: error ?? "", code: errorCode ?? "", description: errorDescription ?? "" };
  } else if (query.get("code")) {
    callback = { kind: "code", code: query.get("code") };
  } else if (hash.get("access_token") && hash.get("refresh_token")) {
    const expiresIn = Number(hash.get("expires_in"));
    const expiresAt = Number(hash.get("expires_at"));
    callback = {
      kind: "tokens", accessToken: hash.get("access_token"), refreshToken: hash.get("refresh_token"),
      expiresIn: Number.isFinite(expiresIn) ? expiresIn : null, expiresAt: Number.isFinite(expiresAt) ? expiresAt : null,
    };
  }
  if (!callback) return null;
  for (const key of AUTH_QUERY) query.delete(key);
  for (const key of AUTH_HASH) hash.delete(key);
  const rest = hash.toString();
  url.hash = rest ? `#${rest}` : "";
  return { callback, cleanUrl: url.toString() };
}

/** true when a link attempt failed because the Google account already belongs to another SixUp player. */
export function isIdentityTaken(callback) {
  if (callback?.kind !== "error") return false;
  return callback.code === "identity_already_exists"
    || /already (?:been )?(?:linked|exists|registered)/i.test(callback.description ?? "");
}
