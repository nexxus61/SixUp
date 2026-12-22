// SixUp 4C-3 tests — Email + Password authentication beside Google: the pure checks and error codes
// (src/cloud/auth.js), the client calls (sign-up, password grant, recovery email, verify, password change), the sync
// layer (a session kept exactly like a Google one, the guest hand-over, cloud sync / profile / is_admin after an email
// sign-in, token refresh and sign-out parity, the "Confirm email" fallback), the recovery return (URL detection and
// clean-up beside Google OAuth and ?lang=, the Set New Password flow), the Settings UI (collapsed toggle, Sign In /
// Create Account and their autocomplete, show / hide password, Forgot password, double-submit guard, EN + TR and the
// language switch), the Service Worker, the admin SQL and the legal pages.
// No network: every request goes to an in-memory fake Supabase (GoTrue + PostgREST).
// Run: node --test "tests-js/**/*.test.mjs"

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import {
  createGameState, lockSlot, selectDailyPuzzleSpec, swapSlots, useGameTool,
} from "../src/engine/index.js";
import { createDayPuzzles } from "../src/data/loader.js";
import EN from "../src/i18n/en.js";
import TR from "../src/i18n/tr.js";
import { i18n, takeLanguageParam } from "../src/i18n/index.js";
import { createLocalStore, createMemoryStorage, summarizeFinishedState } from "../src/storage/localStore.js";
import {
  AUTH_ERROR_CODES, authErrorCode, normalizeEmail, PASSWORD_MAX_BYTES, PASSWORD_MIN, validateCredentials,
  validateEmail, validatePassword,
} from "../src/cloud/auth.js";
import { isEmailLinkError, isIdentityTaken, takeAuthCallback } from "../src/cloud/config.js";
import { ADMIN_KEY } from "../src/cloud/admin.js";
import { base64Url, CloudError, createSupabaseClient, PKCE_KEY, SESSION_KEY } from "../src/cloud/supabaseClient.js";
import {
  createCloudSync, OWNERS_KEY, PROFILE_KEY, QUEUE_KEY, RECOVERY_KEY, RECOVERY_MAX_AGE_MS,
} from "../src/cloud/sync.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const T0 = 1_800_000_000_000;
const URL_OK = "https://abcdefghijklmnop.supabase.co";
const SITE = "https://nexxus61.github.io/SixUp/";
const jwt = (payload) => `${base64Url(Buffer.from('{"alg":"HS256","typ":"JWT"}'))}.${base64Url(Buffer.from(JSON.stringify(payload)))}.sig`;
const ANON = jwt({ role: "anon", iss: "supabase" });
const EMAIL = "deniz@example.test";
const PASSWORD = "s3cret-pass";

// ---------------------------------------------------------------------------------------------------------------
// Real v2 hands → clean history entries (as main.js records them)
// ---------------------------------------------------------------------------------------------------------------
const manifest = JSON.parse(read("data/manifest.json"));
const categories = new Map(manifest.categories.map((c) => [c.id, JSON.parse(read(c.file))]));
const dayPuzzles = (day) => {
  const spec = selectDailyPuzzleSpec(manifest, day);
  return createDayPuzzles({ spec, category: categories.get(spec.categoryId) });
};

function recordHand(store, day, level, { tools = 0 } = {}) {
  const puzzle = dayPuzzles(day).puzzleFor(level);
  let state = createGameState(puzzle, { startedAtMs: T0, mode: "daily" });
  if (tools >= 1) state = useGameTool(state, { type: "compare", targets: [puzzle.solutionIds[0], puzzle.solutionIds[1]] }, T0 + 1000).state;
  for (let i = 0; i < 6; i += 1) {
    const at = state.slots.findIndex((s) => s.cardId === puzzle.solutionIds[i]);
    if (at !== i) state = swapSlots(state, i, at);
  }
  while (state.status === "playing") {
    state = lockSlot(state, state.slots.findIndex((s) => s.lockState === "unlocked"), T0 + 8000).state;
  }
  const summary = summarizeFinishedState(state);
  const entry = {
    dayNumber: day, categoryId: puzzle.categoryId, title: puzzle.title, score: state.result.score.total,
    shieldIntact: state.shieldIntact, correctCount: state.result.correctCount, elapsedMs: state.result.elapsedMs,
    finishedAtMs: state.finishedAtMs, difficulty: puzzle.difficulty, multiplier: puzzle.multiplier,
    difficultyStars: puzzle.difficultyStars, bonusThreshold: state.result.bonusThreshold,
    ...Object.fromEntries(["scoringVersion", "errors", "shieldsBroken", "kBeforeFirstError", "errorLog", "toolsUsed",
      "toolTaxPct", "effBeforeTax", "secondShieldRuleApplied", "approxShown", "rangeShown", "snapshotAtError2", "mV1",
      "shadowScoreV1"].map((k) => [k, summary[k]])),
  };
  assert.equal(store.recordDailyResult(entry), true);
  return store.getHistoryEntry(day, level);
}

// ---------------------------------------------------------------------------------------------------------------
// A fake Supabase (GoTrue with Email + Password, PostgREST) in memory
// ---------------------------------------------------------------------------------------------------------------
function fakeSupabase({ confirmEmail = false } = {}) {
  const server = {
    calls: [], offline: false, failNext: [], users: new Map(), passwords: new Map(), tokens: new Map(),
    refresh: new Map(), revoked: new Set(), admins: new Set(), recoveries: [], verifyHashes: new Map(), confirmEmail,
    db: { daily_runs: [], telemetry_v2: [], profiles: [] }, n: 0,
  };
  const respond = (status, json) => ({ ok: status < 400, status,
                                       text: async () => (json === undefined ? "" : JSON.stringify(json)) });
  server.issue = (user) => {
    server.n += 1;
    const access = `at-${server.n}`;
    const refresh = `rt-${server.n}`;
    server.tokens.set(access, user.id);
    server.refresh.set(refresh, user.id);
    return { access_token: access, refresh_token: refresh, expires_in: 3600, token_type: "bearer", user };
  };
  server.addEmailUser = (email, password, id = `email-${server.users.size + 1}`) => {
    const user = { id, email, is_anonymous: false, identities: [{ provider: "email" }],
                   app_metadata: { provider: "email", providers: ["email"] } };
    server.users.set(id, user);
    server.passwords.set(id, password);
    return user;
  };
  const byEmail = (email) => [...server.users.values()].find((u) => u.email === email) ?? null;
  server.fetch = async (href, init = {}) => {
    const url = new URL(href);
    const body = init.body ? JSON.parse(init.body) : undefined;
    server.calls.push({ path: url.pathname, query: url.search, method: init.method ?? "GET", headers: init.headers, body });
    if (server.offline || (server.offlineDeletes && init.method === "DELETE")) throw new TypeError("Failed to fetch");
    if (server.failNext.length) {
      const fail = server.failNext.shift();
      return respond(fail.status, fail.json ?? { msg: "fail", error_code: fail.code ?? "" });
    }
    assert.equal(init.headers.apikey, ANON, "every request carries the anon key");
    const token = String(init.headers.Authorization ?? "").replace(/^Bearer /, "");
    const uid = server.revoked.has(token) ? null : server.tokens.get(token) ?? null;
    const path = url.pathname;
    if (path === "/auth/v1/signup") {
      if (!body.email) {                                     // anonymous sign-in
        const user = { id: `guest-${server.users.size + 1}`, is_anonymous: true, identities: [] };
        server.users.set(user.id, user);
        return respond(200, server.issue(user));
      }
      const existing = byEmail(body.email);
      if (server.confirmEmail) {
        // GoTrue with "Confirm email" on: a user without a session (an existing address: no identities)
        if (existing) return respond(200, { id: "obfuscated", email: body.email, identities: [] });
        const user = server.addEmailUser(body.email, body.password);
        return respond(200, { ...user, confirmation_sent_at: "2026-12-21T00:00:00Z" });
      }
      if (existing) return respond(422, { code: 422, error_code: "user_already_exists", msg: "User already registered" });
      if (body.password.length < 6) {
        return respond(422, { code: 422, error_code: "weak_password", msg: "Password should be at least 6 characters.",
                              weak_password: { reasons: ["length"] } });
      }
      return respond(200, server.issue(server.addEmailUser(body.email, body.password)));
    }
    if (path === "/auth/v1/token") {
      const grant = url.searchParams.get("grant_type");
      if (grant === "password") {
        const user = byEmail(body.email);
        if (!user || server.passwords.get(user.id) !== body.password) {
          return respond(400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
        }
        return respond(200, server.issue(user));
      }
      const owner = server.refresh.get(body.refresh_token);
      if (!owner) return respond(400, { error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" });
      server.refresh.delete(body.refresh_token);
      return respond(200, server.issue(server.users.get(owner)));
    }
    if (path === "/auth/v1/recover") {
      server.recoveries.push({ email: body.email, redirectTo: url.searchParams.get("redirect_to"), body });
      return respond(200, {});
    }
    if (path === "/auth/v1/verify") {
      const owner = server.verifyHashes.get(body.token_hash);
      if (!owner || body.type !== "recovery") {
        return respond(403, { code: 403, error_code: "otp_expired", msg: "Email link is invalid or has expired" });
      }
      server.verifyHashes.delete(body.token_hash);
      return respond(200, server.issue(server.users.get(owner)));
    }
    if (path === "/auth/v1/user") {
      if (!uid) return respond(401, { code: 401, error_code: "bad_jwt", msg: "invalid JWT" });
      if (init.method === "PUT") {
        if (body.password === server.passwords.get(uid)) {
          return respond(422, { code: 422, error_code: "same_password",
                                msg: "New password should be different from the old password." });
        }
        server.passwords.set(uid, body.password);
      }
      return respond(200, server.users.get(uid));
    }
    if (path === "/auth/v1/logout") {
      server.revoked.add(token);
      return respond(204);
    }
    if (path === "/rest/v1/rpc/is_admin") {
      const user = uid ? server.users.get(uid) : null;
      return respond(200, Boolean(user && !user.is_anonymous && server.admins.has(user.id)));
    }
    const table = path.replace(/^\/rest\/v1\//, "");
    const rows = server.db[table];
    if (!rows) return respond(404, { message: "no table" });
    if (!uid) return respond(401, { message: "JWT required" });
    const own = (row) => (table === "profiles" ? row.id : row.user_id) === uid;
    if (init.method === "POST") {
      const prefer = init.headers.Prefer ?? "";
      for (const row of body) {
        if (!own(row)) return respond(403, { code: "42501", message: "row-level security" });
        const keyCols = table === "profiles" ? ["id"] : ["user_id", "puzzle_date", "mode"];
        const found = rows.find((r) => keyCols.every((c) => r[c] === row[c]));
        if (found && prefer.includes("merge-duplicates")) Object.assign(found, row);
        else if (!found) rows.push(structuredClone(row));
      }
      return respond(201);
    }
    if (init.method === "DELETE") {
      server.db[table] = rows.filter((row) => !own(row));
      return respond(204);
    }
    return respond(200, rows.filter(own).map((row) => (table === "daily_runs"
      ? { puzzle_date: row.puzzle_date, record_json: row.record_json }
      : { display_name: row.display_name ?? null, locale: row.locale, theme: row.theme })));
  };
  server.paths = () => server.calls.map((c) => c.path);
  return server;
}

function setup({ storage = createMemoryStorage(), server = fakeSupabase(), online = () => true, now = () => T0 } = {}) {
  const store = createLocalStore(storage);
  const bridge = store.cloudStorage();
  const client = createSupabaseClient({ url: URL_OK, anonKey: ANON, fetchFn: server.fetch, storage: bridge, now });
  const logs = [];
  let changes = 0;
  const sync = createCloudSync({
    client, store, storage: bridge, isOnline: online, now,
    log: (level, event, detail) => logs.push({ level, event, detail }),
    onChange: () => { changes += 1; },
    redirectUrl: () => SITE, preferences: () => ({ locale: "tr", theme: "dark" }),
    setTimer: () => 1, clearTimer: () => {},
  });
  return { storage, store, bridge, client, sync, server, logs, changes: () => changes };
}

/** No log line may carry the email address or the password. */
function assertLogsClean(logs, ...secrets) {
  const text = JSON.stringify(logs);
  for (const secret of secrets) assert.ok(!text.includes(secret), `logs never hold ${secret}`);
}

// ---------------------------------------------------------------------------------------------------------------
// 1. Pure checks and error codes (src/cloud/auth.js)
// ---------------------------------------------------------------------------------------------------------------
test("4C-3 auth: email normalised (trim, invisible characters, lower case) and validated", () => {
  assert.equal(normalizeEmail("  Deniz@Example.TEST \u200B"), "deniz@example.test");
  assert.deepEqual(validateEmail(" Deniz@Example.Test "), { ok: true, email: "deniz@example.test" });
  for (const good of ["a@b.co", "x.y+z@mail.example.com.tr", "ali_veli@sub-domain.example.org"]) {
    assert.equal(validateEmail(good).ok, true, good);
  }
  for (const bad of ["", "   ", "plain", "a@b", "a@b.c", "@b.com", "a@.com", "a@b..com", "a..b@c.com", ".a@b.com",
    "a.@b.com", "a b@c.com", "a@b_c.com", "a@1.2.3.4", "a@b.com.", "<a@b.com>", `${"x".repeat(65)}@b.com`,
    `a@${"b".repeat(250)}.com`, null, undefined, 42]) {
    assert.deepEqual(validateEmail(bad), { ok: false, error: "invalid-email" }, String(bad));
  }
});

test("4C-3 auth: password needs at least 6 characters (never trimmed), at most 72 bytes", () => {
  assert.equal(PASSWORD_MIN, 6);
  assert.equal(PASSWORD_MAX_BYTES, 72);
  for (const short of ["", "12345", "ğüşiö", null, undefined, 123456]) {
    assert.deepEqual(validatePassword(short), { ok: false, error: "short-password" }, String(short));
  }
  for (const ok of ["123456", "      ", "ğüşiöç", "a".repeat(72), "ğ".repeat(36)]) assert.deepEqual(validatePassword(ok), { ok: true });
  assert.deepEqual(validatePassword("a".repeat(73)), { ok: false, error: "long-password" });
  assert.deepEqual(validatePassword("ğ".repeat(37)), { ok: false, error: "long-password" }, "bytes, not characters");
  assert.deepEqual(validateCredentials("nope", "12"), { ok: false, error: "invalid-email" }, "the email is checked first");
  assert.deepEqual(validateCredentials(EMAIL, "12"), { ok: false, error: "short-password" });
  assert.deepEqual(validateCredentials(` ${EMAIL.toUpperCase()} `, PASSWORD), { ok: true, email: EMAIL });
});

test("4C-3 auth: every Supabase / network failure maps to one friendly code", () => {
  const cases = [
    [{ kind: "network", message: "network: Failed to fetch" }, "offline"],
    [{ kind: "server", status: 429, code: "over_request_rate_limit", message: "Request rate limit reached" }, "rate-limited"],
    [{ kind: "server", status: 429, code: "over_email_send_rate_limit", message: "email rate limit exceeded" }, "rate-limited"],
    [{ kind: "rejected", status: 400, code: "invalid_credentials", message: "Invalid login credentials" }, "invalid-credentials"],
    [{ kind: "rejected", status: 400, code: "400", message: "Invalid login credentials" }, "invalid-credentials"],
    [{ kind: "rejected", status: 422, code: "user_already_exists", message: "User already registered" }, "email-taken"],
    [{ kind: "rejected", status: 422, code: "email_exists", message: "Email address already registered" }, "email-taken"],
    [{ kind: "rejected", status: 400, code: "email_not_confirmed", message: "Email not confirmed" }, "email-not-confirmed"],
    [{ kind: "rejected", status: 422, code: "same_password", message: "New password should be different from the old password." }, "same-password"],
    [{ kind: "rejected", status: 422, code: "weak_password", message: "Password should be at least 6 characters." }, "short-password"],
    [{ kind: "rejected", status: 422, code: "weak_password", message: "Password is known to be weak and easy to guess" }, "weak-password"],
    [{ kind: "rejected", status: 422, code: "validation_failed", message: "Password cannot be longer than 72 characters" }, "long-password"],
    [{ kind: "rejected", status: 400, code: "validation_failed", message: "Unable to validate email address: invalid format" }, "invalid-email"],
    [{ kind: "rejected", status: 400, code: "email_address_invalid", message: "Email address is invalid" }, "invalid-email"],
    [{ kind: "rejected", status: 422, code: "email_provider_disabled", message: "Email signups are disabled" }, "unavailable"],
    [{ kind: "rejected", status: 422, code: "signup_disabled", message: "Signups not allowed for this instance" }, "unavailable"],
    [{ kind: "auth", status: 401, code: "bad_jwt", message: "invalid JWT" }, "session-expired"],
    [{ kind: "rejected", status: 400, code: "refresh_token_not_found", message: "Invalid Refresh Token" }, "session-expired"],
    [{ kind: "server", status: 500, code: "unexpected_failure", message: "{\"stack\":\"…\"}" }, "failed"],
    [new TypeError("boom"), "failed"],
    [null, "failed"],
    ["text", "failed"],
  ];
  for (const [error, code] of cases) assert.equal(authErrorCode(error), code, JSON.stringify(error));
  assert.equal(authErrorCode(new CloudError("x", { kind: "network" })), "offline");
  for (const code of AUTH_ERROR_CODES) {
    assert.equal(typeof EN[`account.email.error.${code}`], "string", code);
    assert.equal(typeof TR[`account.email.error.${code}`], "string", code);
    assert.doesNotMatch(EN[`account.email.error.${code}`].replace("{min}", "6"), /[{}[\]<>]|error_code|HTTP/,
      "no raw server text");
  }
});

// ---------------------------------------------------------------------------------------------------------------
// 2. Sign-up and sign-in (sync layer + client)
// ---------------------------------------------------------------------------------------------------------------
test("4C-3 sign-up: an immediate session is kept like Google's, then sync, profile, preferences and is_admin run", async () => {
  const { sync, client, server, bridge, storage, store, logs } = setup();
  recordHand(store, 2, "easy");                            // played before any account: goes to the new account
  const events = [];
  client.onAuthChange((change) => events.push(change.changedUser));
  const result = await sync.signUpWithEmail(`  ${EMAIL.toUpperCase()} `, PASSWORD);
  assert.deepEqual(result, { ok: true, outcome: "signed-up" });
  const signup = server.calls.find((c) => c.path === "/auth/v1/signup");
  assert.deepEqual(signup.body, { email: EMAIL, password: PASSWORD, data: {} }, "trimmed, lower case, password as typed");
  assert.equal(signup.headers.Authorization, `Bearer ${ANON}`, "sign-up with the anon key");

  const stored = bridge.get(SESSION_KEY);
  assert.deepEqual(Object.keys(stored).sort(), ["accessToken", "expiresAt", "refreshToken", "user"], "same shape as Google");
  assert.deepEqual(stored.user, { id: "email-1", anonymous: false, email: EMAIL, providers: ["email"] });
  assert.equal(stored.expiresAt, Math.floor(T0 / 1000) + 3600);
  assert.ok(storage.getItem("sixup:v1:cloud:session").includes(stored.accessToken));
  assert.deepEqual(events, [true], "one auth change, a new user");

  await sync.sync();
  const account = sync.account();
  assert.equal(account.signedIn, true);
  assert.equal(account.anonymous, false);
  assert.equal(account.method, "email");
  assert.equal(account.google, false);
  assert.equal(account.email, EMAIL);
  assert.ok(server.paths().includes("/rest/v1/rpc/is_admin"), "is_admin asked after an email sign-in");
  assert.ok(server.calls.some((c) => c.path === "/rest/v1/profiles" && c.method === "GET"), "profile fetched");
  assert.deepEqual(server.db.profiles, [{ id: "email-1", locale: "tr", theme: "dark" }], "preferences pushed");
  assert.deepEqual(server.db.daily_runs.map((r) => r.user_id), ["email-1"], "the local result went up");
  assert.equal(bridge.get(OWNERS_KEY)["2:easy"], "email-1");
  assert.deepEqual(server.calls.filter((c) => c.path === "/auth/v1/signup").length, 1, "no guest account was made");
  assertLogsClean(logs, EMAIL, PASSWORD);
});

test("4C-3 sign-up: no session (Confirm email on) → a clear 'check your inbox'; an address already taken → email-taken", async () => {
  const server = fakeSupabase({ confirmEmail: true });
  const { sync, client, logs } = setup({ server });
  assert.deepEqual(await sync.signUpWithEmail(EMAIL, PASSWORD), { ok: true, outcome: "confirm-email" });
  assert.equal(client.getSession(), null, "nothing kept, no crash");
  assert.equal(sync.account().signedIn, false);
  assert.deepEqual(await sync.signUpWithEmail(EMAIL, PASSWORD), { ok: false, error: "email-taken" },
    "the obfuscated user of an existing address");
  assert.ok(logs.some((l) => l.event === "cloud-email-confirm-required"));
  assertLogsClean(logs, EMAIL, PASSWORD);
});

test("4C-3 sign-up / sign-in: a malformed email or a short password never reaches the server; offline neither", async () => {
  const { sync, server } = setup({ online: () => false });
  assert.deepEqual(await sync.signUpWithEmail("deniz@", PASSWORD), { ok: false, error: "invalid-email" });
  assert.deepEqual(await sync.signUpWithEmail(EMAIL, "12345"), { ok: false, error: "short-password" });
  assert.deepEqual(await sync.signInWithEmail("x", PASSWORD), { ok: false, error: "invalid-email" });
  assert.deepEqual(await sync.signInWithEmail(EMAIL, ""), { ok: false, error: "short-password" });
  assert.deepEqual(await sync.requestPasswordReset("nope"), { ok: false, error: "invalid-email" });
  assert.deepEqual(await sync.signUpWithEmail(EMAIL, PASSWORD), { ok: false, error: "offline" });
  assert.deepEqual(await sync.signInWithEmail(EMAIL, PASSWORD), { ok: false, error: "offline" });
  assert.deepEqual(await sync.requestPasswordReset(EMAIL), { ok: false, error: "offline" });
  assert.deepEqual(await sync.updatePassword("abcdef"), { ok: false, error: "offline" });
  assert.equal(server.calls.length, 0);
});

test("4C-3 sign-in: password grant, session stored, sync + profile + is_admin; an admin account is recognised by id", async () => {
  const server = fakeSupabase();
  const admin = server.addEmailUser(EMAIL, PASSWORD, "admin-1");
  server.admins.add(admin.id);
  server.db.profiles.push({ id: admin.id, display_name: "Deniz", locale: "en", theme: "light" });
  const { sync, client, bridge, logs } = setup({ server });
  assert.deepEqual(await sync.signInWithEmail(EMAIL, PASSWORD), { ok: true, outcome: "signed-in" });
  const grant = server.calls.find((c) => c.path === "/auth/v1/token");
  assert.equal(new URLSearchParams(grant.query).get("grant_type"), "password");
  assert.deepEqual(grant.body, { email: EMAIL, password: PASSWORD });
  assert.equal(grant.headers.Authorization, `Bearer ${ANON}`);
  assert.equal(client.getUser().id, "admin-1");
  assert.equal(bridge.get(SESSION_KEY).user.email, EMAIL);
  await sync.sync();
  assert.equal(sync.isAdmin(), true, "is_admin() answered for this uid");
  assert.deepEqual(bridge.get(ADMIN_KEY)?.userId, "admin-1");
  const account = sync.account();
  assert.equal(account.displayName, "Deniz", "the profile came down");
  assert.equal(account.isAdmin, true);
  assert.equal(account.method, "email");
  assertLogsClean(logs, EMAIL, PASSWORD);

  // a regular email account is never an admin
  const other = setup({ server });
  server.addEmailUser("other@example.test", "another-pass");
  await other.sync.signInWithEmail("other@example.test", "another-pass");
  await other.sync.sync();
  assert.equal(other.sync.isAdmin(), false);
});

test("4C-3 sign-in errors: wrong password, duplicate sign-up, 429, offline, 5xx — friendly codes, nothing kept", async () => {
  const server = fakeSupabase();
  server.addEmailUser(EMAIL, PASSWORD);
  const { sync, client, logs } = setup({ server });
  assert.deepEqual(await sync.signInWithEmail(EMAIL, "wrong-pass"), { ok: false, error: "invalid-credentials" });
  assert.deepEqual(await sync.signInWithEmail("nobody@example.test", PASSWORD), { ok: false, error: "invalid-credentials" });
  assert.deepEqual(await sync.signUpWithEmail(EMAIL, PASSWORD), { ok: false, error: "email-taken" });
  server.failNext.push({ status: 429, json: { code: 429, error_code: "over_request_rate_limit", msg: "Request rate limit reached" } });
  assert.deepEqual(await sync.signInWithEmail(EMAIL, PASSWORD), { ok: false, error: "rate-limited" });
  server.failNext.push({ status: 429, json: { msg: "email rate limit exceeded" } });
  assert.deepEqual(await sync.requestPasswordReset(EMAIL), { ok: false, error: "rate-limited" });
  server.offline = true;                                     // the device thinks it is online, the request fails
  assert.deepEqual(await sync.signInWithEmail(EMAIL, PASSWORD), { ok: false, error: "offline" });
  server.offline = false;
  server.failNext.push({ status: 500, json: { message: "internal", stack: "Error at …" } });
  assert.deepEqual(await sync.signUpWithEmail("new@example.test", PASSWORD), { ok: false, error: "failed" });
  server.failNext.push({ status: 401, json: { msg: "Invalid API key" } });
  assert.deepEqual(await sync.signInWithEmail(EMAIL, PASSWORD), { ok: false, error: "failed" },
    "no 'session expired' outside a password change");
  assert.equal(client.getSession(), null);
  const failures = logs.filter((l) => l.event === "cloud-email-auth-failed").map((l) => l.detail.code);
  assert.deepEqual(failures, ["invalid-credentials", "invalid-credentials", "email-taken", "rate-limited", "rate-limited",
    "offline", "failed", "failed"]);
  assertLogsClean(logs, EMAIL, PASSWORD, "wrong-pass");
});

test("4C-3 token refresh parity: an email session refreshes before expiry and after a 401, like a Google one", async () => {
  let clock = T0;
  const server = fakeSupabase();
  server.addEmailUser(EMAIL, PASSWORD);
  const { sync, client, bridge } = setup({ server, now: () => clock });
  await sync.signInWithEmail(EMAIL, PASSWORD);
  await sync.sync();
  const first = bridge.get(SESSION_KEY);
  clock += 3590 * 1000;                                      // inside the 60 s margin → refresh first
  await client.select("daily_runs", "select=record_json");
  const refresh = server.calls.findLast((c) => c.path === "/auth/v1/token");
  assert.equal(new URLSearchParams(refresh.query).get("grant_type"), "refresh_token");
  assert.deepEqual(refresh.body, { refresh_token: first.refreshToken });
  const second = bridge.get(SESSION_KEY);
  assert.notEqual(second.accessToken, first.accessToken);
  assert.deepEqual(second.user, first.user, "still the same email account");
  server.failNext.push({ status: 401 });                     // a revoked access token: refresh once, retry once
  await client.select("daily_runs", "select=record_json");
  assert.equal(server.calls.at(-1).headers.Authorization, `Bearer ${bridge.get(SESSION_KEY).accessToken}`);
  assert.equal(sync.account().method, "email");
});

test("4C-3 sign-out parity: the email session is revoked and cleared; guest / offline play goes on", async () => {
  const server = fakeSupabase();
  server.addEmailUser(EMAIL, PASSWORD, "admin-1");
  server.admins.add("admin-1");
  const { sync, client, bridge, store } = setup({ server });
  recordHand(store, 3, "easy");
  await sync.signInWithEmail(EMAIL, PASSWORD);
  await sync.sync();
  assert.equal(sync.isAdmin(), true);
  const token = client.getSession().accessToken;
  bridge.set(RECOVERY_KEY, { userId: "admin-1", atMs: T0 });
  await sync.signOut();
  const logout = server.calls.findLast((c) => c.path === "/auth/v1/logout");
  assert.equal(logout.headers.Authorization, `Bearer ${token}`, "the email session is revoked on the server");
  assert.equal(new URLSearchParams(logout.query).get("scope"), "local");
  assert.equal(client.getSession(), null);
  assert.equal(bridge.get(SESSION_KEY), null);
  assert.equal(bridge.get(ADMIN_KEY), null);
  assert.equal(bridge.get(PROFILE_KEY), null);
  assert.equal(bridge.get(RECOVERY_KEY), null);
  assert.equal(sync.isAdmin(), false);
  const account = sync.account();
  assert.deepEqual([account.signedIn, account.method, account.recovery], [false, null, false]);
  assert.equal(store.getHistory().length, 1, "local history kept");
  // playing on: a new hand creates a guest, the old account's result is never re-uploaded
  sync.submit(recordHand(store, 4, "easy"));
  await sync.sync();
  assert.equal(client.getUser().anonymous, true);
  assert.deepEqual(server.db.daily_runs.map((r) => [r.user_id, r.puzzle_date]).sort(),
    [["admin-1", "2026-12-23"], ["guest-2", "2026-12-24"]]);
});

test("4C-3 guest hand-over: a guest's cloud rows are removed and its results move to the email account", async () => {
  const server = fakeSupabase();
  server.addEmailUser(EMAIL, PASSWORD, "email-1");
  const { sync, client, store, bridge } = setup({ server });
  recordHand(store, 2, "medium");
  await sync.sync();
  const guest = client.getSession();
  assert.equal(guest.user.anonymous, true);
  assert.deepEqual(server.db.daily_runs.map((r) => r.user_id), [guest.user.id]);

  assert.deepEqual(await sync.signInWithEmail(EMAIL, PASSWORD), { ok: true, outcome: "signed-in" });
  assert.equal(server.db.daily_runs.filter((r) => r.user_id === guest.user.id).length, 0, "guest rows removed");
  assert.equal(server.db.telemetry_v2.filter((r) => r.user_id === guest.user.id).length, 0);
  assert.ok(server.revoked.has(guest.accessToken), "the guest session is signed out on the server");
  await sync.sync();
  assert.deepEqual(server.db.daily_runs.map((r) => r.user_id), ["email-1"], "uploaded to the email account");
  assert.equal(bridge.get(OWNERS_KEY)["2:medium"], "email-1");
  assert.deepEqual(bridge.get(QUEUE_KEY), []);
});

test("4C-3 guest hand-over: a new email account takes over the guest's nickname", async () => {
  const { sync, client, server } = setup();
  assert.deepEqual(await sync.saveDisplayName("Deniz K"), { ok: true, name: "Deniz K" });
  const guestId = client.getUser().id;
  assert.deepEqual(await sync.signUpWithEmail(EMAIL, PASSWORD), { ok: true, outcome: "signed-up" });
  await sync.sync();
  const uid = client.getUser().id;
  assert.equal(client.getUser().anonymous, false);
  assert.notEqual(uid, guestId);
  assert.equal(sync.account().displayName, "Deniz K");
  assert.deepEqual(server.db.profiles.find((p) => p.id === uid),
    { id: uid, locale: "tr", theme: "dark", display_name: "Deniz K" });
  assert.ok(server.db.profiles.some((p) => p.id === guestId));
});

test("4C-3 guest hand-over: offline during the hand-over → nothing changes on the device, the new session is dropped", async () => {
  const server = fakeSupabase();
  server.addEmailUser(EMAIL, PASSWORD);
  const { sync, client, store, bridge } = setup({ server });
  recordHand(store, 2, "easy");
  await sync.sync();
  const guestId = client.getUser().id;
  server.offlineDeletes = true;                              // the connection drops during the hand-over
  assert.deepEqual(await sync.signInWithEmail(EMAIL, PASSWORD), { ok: false, error: "offline" });
  server.offlineDeletes = false;
  assert.equal(client.getUser().id, guestId, "still the guest");
  assert.equal(bridge.get(OWNERS_KEY)["2:easy"], guestId, "its results stay its own");
  assert.equal(server.db.daily_runs.length, 1);
});

// ---------------------------------------------------------------------------------------------------------------
// 3. Password recovery
// ---------------------------------------------------------------------------------------------------------------
test("4C-3 reset request: POST /recover with redirect_to = the game's folder (like Google), no PKCE", async () => {
  const { sync, server, client, logs } = setup();
  assert.deepEqual(await sync.requestPasswordReset(` ${EMAIL.toUpperCase()}`), { ok: true, email: EMAIL });
  assert.deepEqual(server.recoveries, [{ email: EMAIL, redirectTo: SITE, body: { email: EMAIL } }]);
  const call = server.calls[0];
  assert.equal(call.method, "POST");
  assert.equal(call.headers.Authorization, `Bearer ${ANON}`);
  const google = new URL(await client.signInWithOAuthUrl({ provider: "google", redirectTo: SITE }));
  assert.equal(google.searchParams.get("redirect_to"), new URLSearchParams(call.query).get("redirect_to"),
    "the same return address as Google sign-in");
  assertLogsClean(logs, EMAIL);
});

test("4C-3 recovery return: detected in the hash or the query, tokens stripped; Google ?code= and ?lang= untouched", () => {
  const recovery = takeAuthCallback(`${SITE}?day=5#access_token=AT&expires_at=1800003600&expires_in=3600&refresh_token=RT&token_type=bearer&type=recovery`);
  assert.deepEqual(recovery.callback, { kind: "tokens", accessToken: "AT", refreshToken: "RT", expiresIn: 3600,
                                        expiresAt: 1800003600, recovery: true });
  assert.equal(recovery.cleanUrl, `${SITE}?day=5`, "no token left in the address");
  const noExpiry = takeAuthCallback(`${SITE}#access_token=AT&refresh_token=RT&expires_in=3600&type=recovery`);
  assert.equal(noExpiry.callback.expiresAt, null, "no expires_at: the session is not taken as expired");
  assert.equal(noExpiry.callback.expiresIn, 3600);
  const bare = takeAuthCallback(`${SITE}#access_token=AT&refresh_token=RT&expires_in=&expires_at=abc&type=recovery`);
  assert.deepEqual([bare.callback.expiresIn, bare.callback.expiresAt], [null, null]);
  const otp = takeAuthCallback(`${SITE}?token_hash=pkce_abc&type=recovery`);
  assert.deepEqual(otp.callback, { kind: "otp", type: "recovery", tokenHash: "pkce_abc" });
  assert.equal(otp.cleanUrl, SITE);
  const other = takeAuthCallback(`${SITE}?token_hash=abc&type=magiclink`);
  assert.equal(other.callback.kind, "error", "magic links are off: an unknown email link is an error");
  assert.equal(isEmailLinkError(other.callback), true);
  assert.equal(other.cleanUrl, SITE);
  const expired = takeAuthCallback(`${SITE}#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired`);
  assert.equal(isEmailLinkError(expired.callback), true);
  assert.equal(isIdentityTaken(expired.callback), false);
  assert.equal(expired.cleanUrl, SITE);
  // Google returns keep their meaning
  assert.deepEqual(takeAuthCallback(`${SITE}?code=abc`).callback, { kind: "code", code: "abc" });
  const google = takeAuthCallback(`${SITE}#access_token=AT&refresh_token=RT&expires_in=3600&token_type=bearer`);
  assert.equal(google.callback.recovery, false);
  const denied = takeAuthCallback(`${SITE}?error=access_denied&error_description=User+denied`);
  assert.equal(isEmailLinkError(denied.callback), false);
  assert.equal(takeAuthCallback(`${SITE}?type=recovery`), null, "a lone type= is not an auth return");
  assert.equal(takeAuthCallback(`${SITE}?day=4`), null);
  // ?lang= first (main.js order), then the recovery: both leave, ?day= stays
  const start = `${SITE}?lang=tr&day=6#access_token=AT&refresh_token=RT&expires_in=3600&type=recovery`;
  const lang = takeLanguageParam(start);
  assert.equal(lang.lang, "tr");
  assert.equal(lang.cleanUrl, `${SITE}?day=6#access_token=AT&refresh_token=RT&expires_in=3600&type=recovery`);
  const auth = takeAuthCallback(lang.cleanUrl);
  assert.equal(auth.callback.recovery, true);
  assert.equal(auth.cleanUrl, `${SITE}?day=6`);
  const code = takeLanguageParam(`${SITE}?lang=en&code=xyz`);
  assert.equal(takeAuthCallback(code.cleanUrl).callback.code, "xyz", "a Google code survives the language step");
});

test("4C-3 main.js: the language link, then the auth return, both cleaned with history.replaceState before use", () => {
  const main = read("src/main.js");
  const langAt = main.indexOf("const languageLink = takeLanguageParam(window.location.href);");
  const authAt = main.indexOf("const authReturn = takeAuthCallback(window.location.href);");
  assert.ok(langAt > 0 && authAt > langAt, "?lang= first, then the auth return");
  assert.ok(main.includes("if (authReturn) window.history.replaceState(window.history.state, \"\", authReturn.cleanUrl);"));
  assert.ok(main.indexOf("authReturn.cleanUrl") < main.indexOf('import("./cloud/index.js")'),
    "the URL is clean before the cloud code loads");
  for (const outcome of ["recovery", "link-expired", "link-failed"]) assert.ok(main.includes(`outcome === "${outcome}"`), outcome);
});

test("4C-3 recovery return: the account signs in, a guest is handed over and a new password is asked for", async () => {
  const server = fakeSupabase();
  const user = server.addEmailUser(EMAIL, PASSWORD, "email-1");
  const { sync, client, store, bridge } = setup({ server });
  recordHand(store, 2, "easy");
  await sync.sync();
  const guestId = client.getUser().id;
  await sync.requestPasswordReset(EMAIL);                    // asked for here: no question (v2.8.1)
  const tokens = server.issue(user);
  const result = await sync.handleCallback({ kind: "tokens", accessToken: tokens.access_token,
                                              refreshToken: tokens.refresh_token, expiresIn: 3600, expiresAt: null,
                                              recovery: true });
  await sync.sync();
  assert.ok(!server.calls.some((c) => new URLSearchParams(c.query).get("grant_type") === "refresh_token"),
    "the recovery session is used as it is, not refreshed at once");
  assert.deepEqual(result, { outcome: "recovery" });
  assert.equal(client.getSession().expiresAt, Math.floor(T0 / 1000) + 3600, "now + expires_in without expires_at");
  const userCall = server.calls.find((c) => c.path === "/auth/v1/user" && c.headers.Authorization === `Bearer ${tokens.access_token}`);
  assert.ok(userCall, "the recovery token is checked before it is kept");
  assert.equal(client.getUser().id, "email-1");
  assert.equal(server.db.daily_runs.filter((r) => r.user_id === guestId).length, 0, "the guest was handed over");
  assert.equal(sync.recoveryPending(), true);
  assert.equal(sync.account().recovery, true);
  assert.deepEqual(bridge.get(RECOVERY_KEY), { userId: "email-1", atMs: T0 });
  await sync.sync();
  assert.deepEqual(server.db.daily_runs.map((r) => r.user_id), ["email-1"]);

  // ?token_hash=…&type=recovery (custom template) → POST /verify
  const second = setup({ server });
  await second.sync.requestPasswordReset(EMAIL);
  server.verifyHashes.set("hash-1", "email-1");
  assert.deepEqual(await second.sync.handleCallback({ kind: "otp", type: "recovery", tokenHash: "hash-1" }),
    { outcome: "recovery" });
  assert.deepEqual(server.calls.findLast((c) => c.path === "/auth/v1/verify").body, { type: "recovery", token_hash: "hash-1" });
  assert.equal(second.client.getUser().id, "email-1");
  assert.equal(second.sync.recoveryPending(), true);
});

test("4C-3 recovery return: used / expired links and network failures get their own outcome; Google errors stay", async () => {
  const server = fakeSupabase();
  const { sync, client, bridge } = setup({ server });
  assert.deepEqual(await sync.handleCallback({ kind: "otp", type: "recovery", tokenHash: "used" }), { outcome: "link-expired" });
  assert.deepEqual(await sync.handleCallback({ kind: "tokens", accessToken: "bad", refreshToken: "bad", expiresIn: 3600,
                                               recovery: true }), { outcome: "link-expired" });
  server.offline = true;
  assert.deepEqual(await sync.handleCallback({ kind: "otp", type: "recovery", tokenHash: "x" }), { outcome: "link-failed" });
  server.offline = false;
  assert.equal(client.getSession(), null, "nothing kept");
  assert.deepEqual(await sync.handleCallback({ kind: "error", error: "access_denied", code: "otp_expired",
                                               description: "Email link is invalid or has expired" }),
    { outcome: "link-expired" });
  assert.deepEqual(await sync.handleCallback({ kind: "error", error: "access_denied", code: "", description: "User denied" }),
    { outcome: "error" }, "a Google failure keeps its message");
  bridge.set(PKCE_KEY, { verifier: "v".repeat(64), mode: "link", atMs: T0 });   // Continue with Google as a guest
  assert.deepEqual(await sync.handleCallback({ kind: "error", code: "identity_already_exists", description: "" }),
    { outcome: "identity-taken" });
});

test("4C-3 updatePassword: PUT /user, session kept, recovery mode cleared; short / same / expired handled", async () => {
  const server = fakeSupabase();
  server.addEmailUser(EMAIL, PASSWORD, "email-1");
  const { sync, client, bridge, logs } = setup({ server });
  await sync.requestPasswordReset(EMAIL);
  server.verifyHashes.set("h", "email-1");
  await sync.handleCallback({ kind: "otp", type: "recovery", tokenHash: "h" });
  const session = client.getSession();
  assert.deepEqual(await sync.updatePassword("12345"), { ok: false, error: "short-password" });
  assert.equal(server.calls.filter((c) => c.method === "PUT").length, 0, "checked before sending");
  assert.deepEqual(await sync.updatePassword(PASSWORD), { ok: false, error: "same-password" });
  assert.equal(sync.recoveryPending(), true, "still due after a refusal");
  assert.deepEqual(await sync.updatePassword("brand-new-pass"), { ok: true });
  const put = server.calls.findLast((c) => c.method === "PUT");
  assert.equal(put.path, "/auth/v1/user");
  assert.deepEqual(put.body, { password: "brand-new-pass" });
  assert.equal(put.headers.Authorization, `Bearer ${session.accessToken}`);
  assert.equal(server.passwords.get("email-1"), "brand-new-pass");
  assert.equal(sync.recoveryPending(), false);
  assert.equal(bridge.get(RECOVERY_KEY), null);
  assert.equal(client.getSession().refreshToken, session.refreshToken, "the session stays");
  assert.deepEqual(bridge.get(SESSION_KEY).user, { id: "email-1", anonymous: false, email: EMAIL, providers: ["email"] });
  // the new password works
  const other = setup({ server });
  assert.deepEqual(await other.sync.signInWithEmail(EMAIL, "brand-new-pass"), { ok: true, outcome: "signed-in" });
  assertLogsClean(logs, "brand-new-pass", EMAIL);

  // without a session, or with a dead one
  const empty = setup({ server });
  assert.deepEqual(await empty.sync.updatePassword("another-one"), { ok: false, error: "session-expired" });
  server.refresh.clear();
  server.revoked.add(client.getSession().accessToken);
  assert.deepEqual(await sync.updatePassword("another-one"), { ok: false, error: "session-expired" });
});

test("4C-3 recovery flag: this user only, 1 hour, cleared by Not now, sign-out and an account switch", async () => {
  let clock = T0;
  const server = fakeSupabase();
  server.addEmailUser(EMAIL, PASSWORD, "email-1");
  server.addEmailUser("b@example.test", "b-password", "email-2");
  const { sync, bridge } = setup({ server, now: () => clock });
  await sync.requestPasswordReset(EMAIL);
  server.verifyHashes.set("h1", "email-1");
  await sync.handleCallback({ kind: "otp", type: "recovery", tokenHash: "h1" });
  assert.equal(sync.recoveryPending(), true);
  clock += RECOVERY_MAX_AGE_MS;
  assert.equal(sync.recoveryPending(), false, "expires after an hour");
  clock = T0;
  sync.dismissRecovery();
  assert.equal(bridge.get(RECOVERY_KEY), null);
  server.verifyHashes.set("h2", "email-1");
  await sync.handleCallback({ kind: "otp", type: "recovery", tokenHash: "h2" });
  await sync.signInWithEmail("b@example.test", "b-password");
  assert.equal(sync.recoveryPending(), false, "another account never inherits it");
  assert.equal(bridge.get(RECOVERY_KEY), null);
  bridge.set(RECOVERY_KEY, { userId: "email-2", atMs: T0 });
  assert.equal(sync.recoveryPending(), true);
  await sync.signOut();
  assert.equal(bridge.get(RECOVERY_KEY), null);
});

// ---------------------------------------------------------------------------------------------------------------
// 4. Service Worker and the admin SQL
// ---------------------------------------------------------------------------------------------------------------
function loadWorker() {
  const listeners = {};
  const self = { location: new URL(`${SITE}sw.js`), registration: { scope: SITE },
                 addEventListener: (type, fn) => { listeners[type] = fn; }, skipWaiting: async () => {},
                 clients: { claim: async () => {} } };
  const sandbox = { self, caches: {}, URL, URLSearchParams, Request, Response, Promise, console,
                    fetch: async () => { throw new Error("no network in tests"); } };
  vm.createContext(sandbox);
  vm.runInContext(read("sw.js"), sandbox, { filename: "sw.js" });
  return (url, { method = "GET", mode = "navigate" } = {}) => {
    let responded = null;
    listeners.fetch({ request: { url, method, mode, headers: new Headers() }, respondWith: (p) => { responded = p; } });
    return responded;
  };
}

test("4C-3 sw.js: never answers Supabase auth calls or a password recovery return; precaches the new modules", () => {
  const dispatch = loadWorker();
  const answered = dispatch(`${SITE}?day=4`);
  assert.notEqual(answered, null, "control: a plain page of the game is answered by the worker");
  answered.catch(() => {});
  for (const url of [
    `${URL_OK}/auth/v1/signup`, `${URL_OK}/auth/v1/token?grant_type=password`, `${URL_OK}/auth/v1/recover?redirect_to=x`,
    `${URL_OK}/auth/v1/verify?token=abc&type=recovery&redirect_to=${encodeURIComponent(SITE)}`, `${URL_OK}/auth/v1/user`,
    `${SITE}#access_token=AT&refresh_token=RT&expires_in=3600&type=recovery`,
    `${SITE}?token_hash=abc&type=recovery`,
    `${SITE}?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid`,
    `${SITE}#error=access_denied&error_code=otp_expired`,
  ]) assert.equal(dispatch(url), null, url);
  assert.equal(dispatch(`${URL_OK}/auth/v1/user`, { method: "PUT", mode: "cors" }), null);
  const shell = /const SHELL = \[([\s\S]*?)\];/.exec(read("sw.js"))[1];
  assert.ok(shell.includes('"./src/cloud/auth.js"') && shell.includes('"./src/ui/emailAuth.js"'));
});

test("4C-3 admin SQL: is_admin() checks auth.uid() against sixup_private.admins only, never an e-mail", () => {
  const sql = read("supabase/migrations/003_admin_role.sql").replace(/--.*$/gm, "");
  const body = /create or replace function public\.is_admin\(\)[\s\S]*?\$\$([\s\S]*?)\$\$/.exec(sql)[1];
  assert.match(body, /auth\.uid\(\) is not null/);
  assert.match(body, /a\.user_id = auth\.uid\(\)/);
  assert.match(body, /is_anonymous/);
  assert.doesNotMatch(body, /email/i, "no e-mail matching");
  assert.doesNotMatch(read("src/cloud/admin.js").replace(/\/\/.*$/gm, ""), /email/i, "the client never decides by e-mail");
});

// ---------------------------------------------------------------------------------------------------------------
// 5. Settings UI (a tiny DOM, no browser)
// ---------------------------------------------------------------------------------------------------------------
function installFakeDom() {
  class Node {}
  class Text extends Node { constructor(text) { super(); this.textContent = String(text); } }
  class Element extends Node {
    constructor(tag) {
      super();
      Object.assign(this, { tagName: tag.toUpperCase(), children: [], attributes: {}, dataset: {}, listeners: {},
                            className: "", hidden: false, disabled: false, value: "", focused: 0 });
      this._text = "";
      const el = this;
      this.classList = {
        toggle(name, on) {
          const set = new Set(el.className.split(/\s+/).filter(Boolean));
          if (on) set.add(name); else set.delete(name);
          el.className = [...set].join(" ");
        },
        contains: (name) => el.className.split(/\s+/).includes(name),
      };
    }
    set textContent(value) { this._text = String(value); this.children = []; }
    get textContent() { return [this._text, ...this.children.map((c) => c.textContent)].join(""); }
    set innerHTML(value) { this._html = value; }
    get innerHTML() { return this._html ?? ""; }
    setAttribute(name, value) {
      if (name === "hidden") { this.hidden = true; return; }
      this.attributes[name] = String(value);
    }
    getAttribute(name) { return this.attributes[name] ?? null; }
    hasAttribute(name) { return name in this.attributes; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this._text = ""; this.children = nodes.filter(Boolean); }
    focus() { this.focused += 1; }
    dispatch(type) {
      const results = (this.listeners[type] ?? []).map((fn) => fn({ target: this, preventDefault() {} }));
      return Promise.all(results);
    }
    all(predicate, out = []) {
      if (predicate(this)) out.push(this);
      for (const child of this.children) if (child instanceof Element) child.all(predicate, out);
      return out;
    }
    byId(id) { return this.all((el) => el.attributes.id === id)[0] ?? null; }
  }
  globalThis.Node = Node;
  globalThis.document = { createElement: (tag) => new Element(tag), createTextNode: (text) => new Text(text) };
  return () => { delete globalThis.Node; delete globalThis.document; };
}

/** Visible: the element and every ancestor in the given root are not hidden. */
function visible(root, el) {
  const path = [];
  const find = (node) => {
    if (node === el) return true;
    for (const child of node.children ?? []) {
      if (child.children && find(child)) {
        path.push(child);
        return true;
      }
    }
    return false;
  };
  if (!find(root)) return false;
  return !root.hidden && path.every((node) => !node.hidden);
}

const guestAccount = { signedIn: true, anonymous: true, email: null, google: false, method: null, recovery: false,
                       displayName: null, status: "idle", pending: 0, isAdmin: false };

function fakeCloud(overrides = {}) {
  const calls = [];
  let account = { ...guestAccount };
  const cloud = {
    calls,
    setAccount: (next) => { account = { ...account, ...next }; },
    account: () => account,
    saveDisplayName: async (name) => ({ ok: true, name }),
    signInWithEmail: async (email, password) => (calls.push(["signin", email, password]), { ok: true, outcome: "signed-in" }),
    signUpWithEmail: async (email, password) => (calls.push(["signup", email, password]), { ok: true, outcome: "signed-up" }),
    requestPasswordReset: async (email) => (calls.push(["reset", email]), { ok: true, email: email.trim().toLowerCase() }),
    updatePassword: async (password) => (calls.push(["update", password]), { ok: true }),
    ...overrides,
  };
  return cloud;
}

async function renderBlock({ cloud = fakeCloud(), carry = null, onRecovery = null } = {}) {
  const { renderAccountSection } = await import("../src/ui/accountSection.js");
  const toasts = [];
  const logs = [];
  const view = renderAccountSection({ cloud, onGoogle: async () => {}, onSignOut: async () => {},
                                      toast: (text) => toasts.push(text), log: (event, detail) => logs.push({ event, detail }),
                                      onRecovery, carry });
  const el = view.el;
  return { view, el, cloud, toasts, logs, $: (id) => el.byId(id) };
}

test("4C-3 UI: Continue with Google stays first; Continue with Email below it, collapsed by default, expands and collapses", async () => {
  const restore = installFakeDom();
  try {
    const { el, $, logs } = await renderBlock();
    const order = el.children.map((c) => c.attributes.id ?? c.className);
    assert.ok(order.indexOf("account-google") < order.indexOf("account-email-block"), "Google first, then email");
    assert.equal($("account-google").textContent, "Continue with Google");
    const toggle = $("account-email-toggle");
    assert.equal(toggle.textContent, "Continue with Email");
    assert.equal(toggle.getAttribute("type"), "button");
    assert.equal(toggle.getAttribute("aria-expanded"), "false");
    assert.equal(toggle.getAttribute("aria-controls"), "account-email-panel");
    assert.equal($("account-email-panel").hidden, true, "collapsed by default");
    await toggle.dispatch("click");
    assert.equal(toggle.getAttribute("aria-expanded"), "true");
    assert.equal($("account-email-panel").hidden, false);
    assert.ok($("account-email").focused > 0, "focus goes to the email field");
    await toggle.dispatch("click");
    assert.equal(toggle.getAttribute("aria-expanded"), "false");
    assert.equal($("account-email-panel").hidden, true);
    assert.deepEqual(logs.map((l) => l.detail.expanded), [true, false]);
  } finally {
    restore();
  }
});

test("4C-3 UI: a real form for password managers; Sign In ↔ Create Account switch autocomplete, hint and links", async () => {
  const restore = installFakeDom();
  try {
    const { $ } = await renderBlock();
    await $("account-email-toggle").dispatch("click");
    const form = $("account-email-form");
    assert.equal(form.tagName, "FORM");
    assert.equal(form.getAttribute("method"), "post", "never a GET with the password in the URL");
    const email = $("account-email");
    assert.deepEqual(Object.fromEntries(["type", "name", "autocomplete", "inputmode", "autocapitalize", "autocorrect",
                                         "spellcheck", "required"].map((k) => [k, email.getAttribute(k)])),
      { type: "email", name: "email", autocomplete: "email", inputmode: "email", autocapitalize: "off",
        autocorrect: "off", spellcheck: "false", required: "" });
    const password = $("account-password");
    assert.deepEqual(Object.fromEntries(["type", "name", "autocomplete", "minlength", "required"].map((k) => [k, password.getAttribute(k)])),
      { type: "password", name: "password", autocomplete: "current-password", minlength: "6", required: "" });
    assert.equal(email.tagName, "INPUT");
    assert.equal(form.all((n) => n === email || n === password).length, 2, "both inputs live in the form");

    const signin = $("account-email-mode-signin");
    const signup = $("account-email-mode-signup");
    assert.deepEqual([signin.textContent, signup.textContent], ["Sign In", "Create Account"]);
    assert.equal(signin.getAttribute("aria-pressed"), "true");
    assert.equal($("account-email-submit").textContent, "Sign In");
    assert.equal($("account-email-submit").getAttribute("type"), "submit");
    assert.equal($("account-forgot").hidden, false);
    assert.equal($("account-password-hint").hidden, true);

    await signup.dispatch("click");
    assert.equal(signup.getAttribute("aria-pressed"), "true");
    assert.equal(signin.getAttribute("aria-pressed"), "false");
    assert.equal(password.getAttribute("autocomplete"), "new-password");
    assert.equal($("account-password-hint").hidden, false);
    assert.equal($("account-password-hint").textContent, "At least 6 characters.");
    assert.equal($("account-forgot").hidden, true);
    assert.equal($("account-email-submit").textContent, "Create Account");
    await signin.dispatch("click");
    assert.equal(password.getAttribute("autocomplete"), "current-password");
  } finally {
    restore();
  }
});

test("4C-3 UI: show / hide password is an accessible toggle button", async () => {
  const restore = installFakeDom();
  try {
    const { $ } = await renderBlock();
    const toggle = $("account-password-toggle");
    const input = $("account-password");
    assert.equal(toggle.getAttribute("type"), "button", "never submits the form");
    assert.equal(toggle.getAttribute("aria-controls"), "account-password");
    assert.equal(toggle.getAttribute("aria-pressed"), "false");
    assert.equal(toggle.getAttribute("aria-label"), "Show password");
    await toggle.dispatch("click");
    assert.equal(input.getAttribute("type"), "text");
    assert.equal(toggle.getAttribute("aria-pressed"), "true");
    assert.equal(toggle.getAttribute("aria-label"), "Hide password");
    await toggle.dispatch("click");
    assert.equal(input.getAttribute("type"), "password");
    assert.equal(toggle.getAttribute("aria-label"), "Show password");
  } finally {
    restore();
  }
});

test("4C-3 UI: inline validation before any request; server errors shown in an alert", async () => {
  const restore = installFakeDom();
  try {
    let answer = { ok: false, error: "email-taken" };
    const cloud = fakeCloud({ signUpWithEmail: async (e, p) => (cloud.calls.push(["signup", e, p]), answer) });
    const { $ } = await renderBlock({ cloud });
    await $("account-email-toggle").dispatch("click");
    await $("account-email-mode-signup").dispatch("click");
    const form = $("account-email-form");
    const error = $("account-email-error");
    assert.equal(error.getAttribute("role"), "alert");
    assert.equal($("account-email-info").getAttribute("aria-live"), "polite");
    $("account-email").value = "deniz@";
    $("account-password").value = PASSWORD;
    await form.dispatch("submit");
    assert.equal(error.hidden, false);
    assert.equal(error.textContent, "Enter a valid email address.");
    assert.equal($("account-email").getAttribute("aria-invalid"), "true");
    $("account-email").value = EMAIL;
    await $("account-email").dispatch("input");
    assert.equal(error.hidden, true, "typing clears the message");
    $("account-password").value = "123";
    await form.dispatch("submit");
    assert.equal(error.textContent, "Use at least 6 characters.");
    assert.equal($("account-password").getAttribute("aria-invalid"), "true");
    assert.equal(cloud.calls.length, 0, "nothing was sent");

    $("account-password").value = PASSWORD;
    await form.dispatch("submit");
    assert.deepEqual(cloud.calls, [["signup", EMAIL, PASSWORD]]);
    assert.equal(error.textContent, "This email already has an account. Sign in instead, or continue with Google.");
    answer = { ok: false, error: "rate-limited" };
    await form.dispatch("submit");
    assert.equal(error.textContent, "Too many attempts. Wait a few minutes and try again, or continue with Google.");
    answer = { ok: false, error: "offline" };
    await form.dispatch("submit");
    assert.equal(error.textContent, "You're offline. Check your connection and try again.");
    answer = { ok: false, error: "<html>raw</html>" };
    await form.dispatch("submit");
    assert.equal(error.textContent, "Something went wrong. Please try again.", "never raw server text");
  } finally {
    restore();
  }
});

test("4C-3 UI: one request at a time — busy label, disabled buttons, then signed in with the same account view", async () => {
  const restore = installFakeDom();
  try {
    let release;
    const cloud = fakeCloud({
      signInWithEmail: (e, p) => {
        cloud.calls.push(["signin", e, p]);
        return new Promise((resolve) => { release = resolve; });
      },
    });
    const { view, $, toasts } = await renderBlock({ cloud });
    await $("account-email-toggle").dispatch("click");
    $("account-email").value = EMAIL;
    $("account-password").value = PASSWORD;
    await $("account-password-toggle").dispatch("click");
    const pending = $("account-email-form").dispatch("submit");
    await $("account-email-form").dispatch("submit");       // a second Enter / tap while the first is in flight
    assert.equal(cloud.calls.length, 1, "no double submission");
    const submit = $("account-email-submit");
    assert.equal(submit.disabled, true);
    assert.equal(submit.getAttribute("aria-busy"), "true");
    assert.equal(submit.textContent, "Signing in…");
    assert.equal($("account-google").disabled, true, "Google waits too");
    assert.equal($("account-email-mode-signup").disabled, true);
    assert.equal($("account-password").getAttribute("type"), "password", "back to a password field before saving");

    cloud.setAccount({ anonymous: false, email: EMAIL, method: "email", displayName: "Deniz" });
    release({ ok: true, outcome: "signed-in" });
    await pending;
    assert.equal(submit.disabled, false);
    assert.equal(submit.getAttribute("aria-busy"), null);
    assert.deepEqual(toasts, ["Signed in"]);
    assert.equal($("account-password").value, "", "the password does not stay in the page");
    view.refresh();
    assert.equal($("account-status").textContent, `Signed in with email · ${EMAIL}`);
    assert.equal($("account-email-block").hidden, true);
    assert.equal($("account-google").hidden, true);
    assert.equal($("account-signout").hidden, false, "the same Sign Out as Google");
    assert.equal($("account-nickname").value, "Deniz", "the same nickname editor");
  } finally {
    restore();
  }
});

test("4C-3 UI: Forgot password → reset view, confirmation, Back to sign in; Create Account without a session", async () => {
  const restore = installFakeDom();
  try {
    const cloud = fakeCloud({
      signUpWithEmail: async (e, p) => (cloud.calls.push(["signup", e, p]), { ok: true, outcome: "confirm-email" }),
    });
    const { $, el, toasts } = await renderBlock({ cloud });
    await $("account-email-toggle").dispatch("click");
    $("account-password").value = "typed-password";
    await $("account-forgot").dispatch("click");
    assert.equal($("account-email-form").dataset.mode, "reset");
    assert.equal($("account-email-modes").hidden, true);
    assert.equal($("account-reset-intro").hidden, false);
    assert.equal(visible(el, $("account-password")), false, "no password field");
    assert.equal($("account-password").disabled, true, "not required, not sent");
    assert.equal($("account-reset-back").hidden, false);
    assert.equal($("account-forgot").hidden, true);
    assert.equal($("account-email-submit").textContent, "Send Reset Link");
    $("account-email").value = ` ${EMAIL} `;
    await $("account-email-form").dispatch("submit");
    assert.deepEqual(cloud.calls, [["reset", ` ${EMAIL} `]]);
    const info = $("account-email-info");
    assert.equal(info.hidden, false);
    assert.equal(info.getAttribute("role"), "status");
    assert.equal(info.textContent,
      `If an account exists for ${EMAIL}, a reset link is on its way. Check your inbox and spam folder.`);
    await $("account-reset-back").dispatch("click");
    assert.equal($("account-email-form").dataset.mode, "signin");
    assert.equal(info.hidden, true);
    assert.equal($("account-password").disabled, false);

    await $("account-email-mode-signup").dispatch("click");
    $("account-password").value = PASSWORD;
    await $("account-email-form").dispatch("submit");
    assert.equal($("account-email-info").textContent,
      "Account created. Check your inbox to confirm your email, then sign in.");
    assert.equal($("account-email-form").dataset.mode, "signin", "next step: sign in");
    assert.deepEqual(toasts, [], "not signed in yet");
  } finally {
    restore();
  }
});

test("4C-3 UI: a language switch redraws the open form in Türkçe with its mode, text and message", async () => {
  const restore = installFakeDom();
  try {
    const cloud = fakeCloud({ signUpWithEmail: async () => ({ ok: false, error: "email-taken" }) });
    const first = await renderBlock({ cloud });
    await first.$("account-email-toggle").dispatch("click");
    await first.$("account-email-mode-signup").dispatch("click");
    first.$("account-email").value = EMAIL;
    first.$("account-password").value = PASSWORD;
    await first.$("account-email-form").dispatch("submit");
    const carry = first.view.state();
    assert.equal(carry.email.mode, "signup");
    await i18n.setLanguage("tr", { save: false });
    try {
      const second = await renderBlock({ cloud, carry });
      const { $ } = second;
      assert.equal($("account-email-toggle").textContent, "E-posta ile Devam Et");
      assert.equal($("account-google").textContent, "Google ile Devam Et");
      assert.equal($("account-email-panel").hidden, false, "still open");
      assert.equal($("account-email-mode-signup").getAttribute("aria-pressed"), "true");
      assert.deepEqual([$("account-email-mode-signin").textContent, $("account-email-mode-signup").textContent],
        ["Giriş Yap", "Hesap Oluştur"]);
      assert.equal($("account-email").value, EMAIL);
      assert.equal($("account-password").value, PASSWORD);
      assert.equal($("account-password").getAttribute("autocomplete"), "new-password");
      assert.equal($("account-email-error").textContent, TR["account.email.error.email-taken"]);
      assert.equal($("account-password-hint").textContent, "En az 6 karakter.");
      assert.equal($("account-email-submit").textContent, "Hesap Oluştur");
      assert.equal($("account-password-toggle").getAttribute("aria-label"), "Şifreyi göster");
      await $("account-email-mode-signin").dispatch("click");
      assert.equal($("account-forgot").textContent, "Şifreni mi unuttun?");
    } finally {
      await i18n.setLanguage("en", { save: false });
    }
  } finally {
    restore();
  }
});

test("4C-3 UI: Set your new password row; the Set New Password form saves, refuses, and Not now dismisses", async () => {
  const restore = installFakeDom();
  try {
    const opened = [];
    const cloud = fakeCloud();
    cloud.setAccount({ anonymous: false, email: EMAIL, method: "email", recovery: true });
    const { $ } = await renderBlock({ cloud, onRecovery: () => opened.push("open") });
    assert.equal($("account-recovery-open").hidden, false);
    assert.equal($("account-recovery-open").textContent, "Set your new password");
    await $("account-recovery-open").dispatch("click");
    assert.deepEqual(opened, ["open"]);

    const { openNewPassword } = await import("../src/ui/emailAuth.js");
    const drawer = { body: null, opened: 0, setContent: (...n) => { drawer.body = n[0]; }, open: () => { drawer.opened += 1; } };
    const toasts = [];
    const done = [];
    let answer = { ok: false, error: "same-password" };
    let release = null;
    const recoveryCloud = fakeCloud({
      updatePassword: (password) => {
        recoveryCloud.calls.push(["update", password]);
        return release ? new Promise((resolve) => { const r = release; release = null; r(resolve); }) : answer;
      },
    });
    recoveryCloud.setAccount({ anonymous: false, email: EMAIL, method: "email", recovery: true });
    openNewPassword({ drawer, cloud: recoveryCloud, toast: (t) => toasts.push(t), onDone: () => done.push("done"),
                      onDismiss: () => done.push("later") });
    const form = drawer.body;
    const $$ = (id) => form.byId(id);
    assert.equal(drawer.opened, 1);
    assert.equal(form.tagName, "FORM");
    assert.equal(form.getAttribute("method"), "post");
    assert.equal($$("new-password-intro").textContent, `Choose a new password for ${EMAIL}.`);
    const username = $$("new-password-username");
    assert.equal(username.getAttribute("autocomplete"), "username", "password managers know the account");
    assert.equal(username.value, EMAIL);
    const input = $$("new-password");
    assert.equal(input.getAttribute("autocomplete"), "new-password");
    assert.equal(input.getAttribute("minlength"), "6");
    assert.ok(input.focused > 0, "focused when it opens");
    assert.equal($$("new-password-toggle").getAttribute("aria-pressed"), "false");
    assert.equal($$("new-password-error").getAttribute("role"), "alert");

    input.value = "123";
    await form.dispatch("submit");
    assert.equal($$("new-password-error").textContent, "Use at least 6 characters.");
    assert.equal(recoveryCloud.calls.length, 0);
    input.value = PASSWORD;
    await form.dispatch("submit");
    assert.equal($$("new-password-error").textContent, "Choose a password different from your current one.");
    assert.deepEqual(done, []);

    let finish;
    release = (resolve) => { finish = resolve; };
    input.value = "brand-new-pass";
    const pending = form.dispatch("submit");
    await form.dispatch("submit");
    assert.equal(recoveryCloud.calls.filter((c) => c[0] === "update").length, 2, "the second submit waited");
    assert.equal($$("new-password-save").textContent, "Saving…");
    assert.equal($$("new-password-save").disabled, true);
    finish({ ok: true });
    await pending;
    assert.deepEqual(toasts, ["Password updated. You're signed in."]);
    assert.deepEqual(done, ["done"]);
    assert.equal(input.value, "");

    await $$("new-password-later").dispatch("click");
    assert.deepEqual(done, ["done", "later"]);
  } finally {
    restore();
  }
});

// ---------------------------------------------------------------------------------------------------------------
// 6. Texts and legal pages
// ---------------------------------------------------------------------------------------------------------------
test("4C-3 texts: every email / recovery key in English and Turkish, same placeholders, really translated", () => {
  const keys = Object.keys(EN).filter((k) => /^account\.(email|recovery|emailSignedIn)/.test(k) || k === "account.signIn");
  assert.ok(keys.length >= 45, `${keys.length} keys`);
  const holes = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const key of keys) {
    assert.equal(typeof TR[key], "string", key);
    assert.ok(TR[key].trim() && EN[key].trim(), key);
    assert.equal(holes(TR[key]), holes(EN[key]), key);
    if (!/modeLabel/.test(key)) assert.notEqual(TR[key], EN[key], `${key} is translated`);
  }
  assert.equal(EN["account.email.toggle"], "Continue with Email");
  assert.equal(TR["account.email.toggle"], "E-posta ile Devam Et");
  assert.equal(EN["account.signIn"], "Continue with Google");
  assert.equal(TR["account.signIn"], "Google ile Devam Et");
});

const plain = (html) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'")
  .replace(/\s+/g, " ");
const legalBlocks = (html) => ({
  en: plain(/<div class="doc" id="en"[^>]*>([\s\S]*?)\n      <\/div>\n/.exec(html)[1]),
  tr: plain(/<div class="doc" id="tr"[^>]*>([\s\S]*?)\n      <\/div>\n/.exec(html)[1]),
});

test("4C-3 privacy.html: Google or Email & Password, hashed passwords, reset emails, no marketing — EN and TR; Limited Use kept", () => {
  const html = read("privacy.html");
  const { en, tr } = legalBlocks(html);
  for (const phrase of [
    "Email & password sign-in is optional too", "Continue with Email", "Continue with Google",
    "used only to sign you in", "password reset link", "hashed (bcrypt) and managed solely by Supabase Auth",
    "SixUp never stores your password, never sees it in plain text and cannot read it", "never used for marketing",
    "Account sign-in and recovery", "Reset your password", "Forgot password?", "Limited Use",
    "Google API Services User Data Policy", "Effective date: 21 December 2026",
  ]) assert.ok(en.includes(phrase), `EN: ${phrase}`);
  for (const phrase of [
    "E-posta ve şifreyle giriş de isteğe bağlıdır", "E-posta ile Devam Et", "Google ile Devam Et",
    "şifre sıfırlama bağlantısı", "yalnızca Supabase Auth tarafından yönetilir",
    "SixUp şifrenizi asla saklamaz, düz metin olarak görmez ve okuyamaz", "pazarlama veya bülten için kullanılmaz",
    "Hesaba giriş ve kurtarma", "Şifrenizi sıfırlama", "Şifreni mi unuttun?", "Sınırlı Kullanım (Limited Use)",
    "Yürürlük tarihi: 21 Aralık 2026",
  ]) assert.ok(tr.includes(phrase), `TR: ${phrase}`);
  assert.doesNotMatch(html, /Sign in with Google|Google ile Giriş Yap/, "the button is called Continue with Google now");
  assert.match(html, /<meta name="description" content="[^"]*Google or email sign-in\.">/);
});

test("4C-3 terms.html: Google is not the only sign-in — Email & Password in EN and TR", () => {
  const { en, tr } = legalBlocks(read("terms.html"));
  assert.ok(en.includes("Google Sign-In (optional)") && en.includes("Email & password (optional)"));
  assert.ok(en.includes("at least 6 characters") && en.includes("Keep your password secret"));
  assert.ok(tr.includes("Google ile giriş (isteğe bağlı)") && tr.includes("E-posta ve şifre (isteğe bağlı)"));
  assert.ok(tr.includes("en az 6 karakterlik") && tr.includes("Şifrenizi kimseyle paylaşmayın"));
  assert.ok(en.includes("Effective date: 21 December 2026") && tr.includes("Yürürlük tarihi: 21 Aralık 2026"));
});
