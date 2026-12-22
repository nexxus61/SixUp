// SixUp admin-role tests — account-based admin recognition (supabase/migrations/003_admin_role.sql, src/cloud/admin.js):
// guests and signed-out pages never become admins and never ask the server; a regular Google account is refused; an
// admin account unlocks the Sandbox without the 5-tap code (and keeps it offline, cached for its own user id only);
// signing out, switching accounts or a server "no" revokes the flag at once and closes a Sandbox the admin opened;
// the legacy 5-tap + code stays the fallback for everyone else. Settings shows the Admin badge and the shortcut only
// to admins. No admin e-mail or id anywhere in the client. No network: an in-memory fake Supabase.
// Run: node --test "tests-js/**/*.test.mjs"

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import EN from "../src/i18n/en.js";
import TR from "../src/i18n/tr.js";
import { i18n } from "../src/i18n/index.js";
import { createLocalStore, createMemoryStorage } from "../src/storage/localStore.js";
import { ADMIN_KEY, ADMIN_RECHECK_MS, createAdminState } from "../src/cloud/admin.js";
import { base64Url, createSupabaseClient } from "../src/cloud/supabaseClient.js";
import { createCloudSync } from "../src/cloud/sync.js";
import {
  createAdminGate, createSandboxController, createTapTrigger, SANDBOX_SESSION_KEY, SANDBOX_SOURCE_KEY,
} from "../src/ui/sandbox.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SQL = readFileSync(join(ROOT, "supabase", "migrations", "003_admin_role.sql"), "utf8");
const URL_OK = "https://abcdefghijklmnop.supabase.co";
const jwt = (payload) => `${base64Url(Buffer.from('{"alg":"HS256","typ":"JWT"}'))}.${base64Url(Buffer.from(JSON.stringify(payload)))}.sig`;
const ANON = jwt({ role: "anon", iss: "supabase" });
const TEST_CODE = "test-admin-code";
const TEST_HASH = createHash("sha256").update(TEST_CODE, "utf8").digest("hex");

const ADMIN_USER = { id: "11111111-aaaa-4aaa-8aaa-111111111111", is_anonymous: false, email: "admin@example.test",
                     identities: [{ provider: "google" }] };
const PLAYER_USER = { id: "22222222-bbbb-4bbb-8bbb-222222222222", is_anonymous: false, email: "p@example.test",
                      identities: [{ provider: "google" }] };

// ---------------------------------------------------------------------------------------------------------------
// A fake Supabase: GoTrue (guest sign-up, refresh, user, logout) + PostgREST (tables, rpc is_admin)
// ---------------------------------------------------------------------------------------------------------------
function fakeSupabase() {
  const server = {
    calls: [], offline: false, users: new Map(), tokens: new Map(), refresh: new Map(), admins: new Set(),
    db: { daily_runs: [], telemetry_v2: [], profiles: [] }, missingRpc: false, n: 0,
  };
  const respond = (status, json) => ({ ok: status < 400, status,
                                       text: async () => (json === undefined ? "" : JSON.stringify(json)) });
  server.issue = (user) => {
    server.users.set(user.id, user);
    server.n += 1;
    const access = `at-${server.n}`;
    const refresh = `rt-${server.n}`;
    server.tokens.set(access, user.id);
    server.refresh.set(refresh, user.id);
    return { access_token: access, refresh_token: refresh, expires_in: 3600, token_type: "bearer", user };
  };
  /** The ?code= a Google redirect brings back for `user` (PKCE). */
  server.callbackFor = (user) => {
    server.users.set(user.id, user);
    return { kind: "code", code: `code:${user.id}` };
  };
  server.rpcCalls = () => server.calls.filter((c) => c.path === "/rest/v1/rpc/is_admin");
  server.fetch = async (href, init = {}) => {
    const url = new URL(href);
    const body = init.body ? JSON.parse(init.body) : undefined;
    server.calls.push({ path: url.pathname, method: init.method ?? "GET", headers: init.headers, body });
    if (server.offline) throw new TypeError("Failed to fetch");
    const token = String(init.headers.Authorization ?? "").replace(/^Bearer /, "");
    const uid = server.tokens.get(token) ?? null;
    const path = url.pathname;
    if (path === "/auth/v1/signup") {
      return respond(200, server.issue({ id: `guest-${server.users.size + 1}`, is_anonymous: true, identities: [] }));
    }
    if (path === "/auth/v1/token") {
      if (url.searchParams.get("grant_type") === "pkce") {
        return respond(200, server.issue(server.users.get(body.auth_code.slice("code:".length))));
      }
      const owner = server.refresh.get(body.refresh_token);
      if (!owner) return respond(400, { error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" });
      return respond(200, server.issue(server.users.get(owner)));
    }
    if (path === "/auth/v1/user") return uid ? respond(200, server.users.get(uid)) : respond(401, { msg: "no user" });
    if (path === "/auth/v1/logout") return respond(204);
    if (path === "/rest/v1/rpc/is_admin") {
      if (server.missingRpc) return respond(404, { code: "PGRST202", message: "Could not find the function" });
      // the SQL: auth.uid() not null, not anonymous, listed in sixup_private.admins
      const user = uid ? server.users.get(uid) : null;
      return respond(200, Boolean(user && !user.is_anonymous && server.admins.has(user.id)));
    }
    const table = path.replace(/^\/rest\/v1\//, "");
    if (!server.db[table]) return respond(404, { message: "no table" });
    if (!uid) return respond(401, { message: "JWT required" });
    if (init.method === "POST") return respond(201);
    return respond(200, []);
  };
  return server;
}

function setup({ storage = createMemoryStorage(), server = fakeSupabase(), online = () => true,
                 now = () => 1_800_000_000_000 } = {}) {
  const store = createLocalStore(storage);
  const bridge = store.cloudStorage();
  const client = createSupabaseClient({ url: URL_OK, anonKey: ANON, fetchFn: server.fetch, storage: bridge, now });
  const logs = [];
  let changes = 0;
  const sync = createCloudSync({
    client, store, storage: bridge, isOnline: online, now, log: (level, event, detail) => logs.push({ level, event, detail }),
    onChange: () => { changes += 1; },
    redirectUrl: () => "https://nexxus61.github.io/SixUp/", preferences: () => ({ locale: "en", theme: "dark" }),
    setTimer: () => 1, clearTimer: () => {},
  });
  /** Continue with Google: leave with a PKCE pair, come back with ?code=. */
  const google = async (user) => {
    await client.signInWithOAuthUrl({ provider: "google", redirectTo: "https://nexxus61.github.io/SixUp/" });
    return sync.handleCallback(server.callbackFor(user));
  };
  return { storage, store, bridge, client, sync, server, logs, google, changes: () => changes };
}

/** A Sandbox controller + gate wired to a cloud sync like main.js does. */
function gateFor(sync, { now = () => 0 } = {}) {
  const session = createMemoryStorage();
  const sandbox = createSandboxController({ session });
  const events = [];
  const gate = createAdminGate({
    sandbox, expectedHash: TEST_HASH, trigger: createTapTrigger({ now }),
    isCloudAdmin: () => sync?.isAdmin() === true, log: (level, event) => events.push(`${level}:${event}`),
  });
  const fiveTaps = () => Array.from({ length: 5 }, () => gate.tap()).at(-1);
  return { session, sandbox, gate, events, fiveTaps };
}

// ---------------------------------------------------------------------------------------------------------------
// 1. Guests, signed-out pages and regular accounts never get admin access
// ---------------------------------------------------------------------------------------------------------------
test("admin: a signed-out page is never an admin and never asks the server", async () => {
  const { sync, server } = setup();
  await sync.sync();
  assert.equal(sync.isAdmin(), false);
  assert.equal(sync.account().isAdmin, false);
  assert.equal(await sync.refreshAdmin(), false);
  assert.equal(server.calls.length, 0, "no request at all");
  const { fiveTaps, sandbox } = gateFor(sync);
  assert.equal(fiveTaps(), "prompt", "the legacy code prompt");
  assert.equal(sandbox.isActive(), false);
});

test("admin: an anonymous guest never gets admin access — no RPC, and a planted cache is ignored", async () => {
  const { sync, client, server, bridge } = setup();
  await client.signInAnonymously();
  const guestId = client.getUser().id;
  server.admins.add(guestId);                                  // even listed by mistake (the SQL refuses it too)
  bridge.set(ADMIN_KEY, { userId: guestId, isAdmin: true, checkedAtMs: 0 });
  await sync.sync();
  assert.equal(sync.isAdmin(), false);
  assert.equal(sync.account().isAdmin, false);
  assert.equal(server.rpcCalls().length, 0, "a guest never calls is_admin");
  assert.equal(bridge.get(ADMIN_KEY), null, "the stray flag is dropped");
  const { gate, fiveTaps, sandbox } = gateFor(sync);
  assert.equal(fiveTaps(), "prompt");
  assert.deepEqual(gate.openAsAdmin(), { ok: false, error: "not-admin" });
  assert.equal(sandbox.isActive(), false);
});

test("admin: a regular Google account is asked once and refused; nothing is cached", async () => {
  const { sync, server, bridge, google } = setup();
  assert.deepEqual(await google(PLAYER_USER), { outcome: "signed-in" });
  await sync.sync();
  assert.equal(server.rpcCalls().length, 1);
  assert.equal(server.rpcCalls()[0].method, "POST");
  assert.match(server.rpcCalls()[0].headers.Authorization, /^Bearer at-/, "asked with the user's token, not the anon key");
  assert.equal(sync.isAdmin(), false);
  assert.equal(bridge.get(ADMIN_KEY), null);
  await sync.sync();
  assert.equal(server.rpcCalls().length, 1, "a known answer is not asked again before ADMIN_RECHECK_MS");
  const { fiveTaps } = gateFor(sync);
  assert.equal(fiveTaps(), "prompt");
});

test("admin: a server without 003 (rpc missing) or a refused call means not an admin", async () => {
  const { sync, server, bridge, logs, google } = setup();
  server.missingRpc = true;
  server.admins.add(ADMIN_USER.id);
  await google(ADMIN_USER);
  await sync.sync();
  assert.equal(sync.isAdmin(), false);
  assert.equal(bridge.get(ADMIN_KEY), null);
  assert.ok(logs.some((l) => l.event === "cloud-admin-check-failed" && l.detail.kind === "rejected"));
  assert.equal(sync.account().status, "idle", "the admin check never breaks the sync");
});

// ---------------------------------------------------------------------------------------------------------------
// 2. A signed-in admin unlocks the Sandbox without the code
// ---------------------------------------------------------------------------------------------------------------
test("admin: a signed-in admin auto-unlocks — 5 taps and Settings open the Sandbox with no code prompt", async () => {
  const { sync, server, bridge, logs, google } = setup();
  server.admins.add(ADMIN_USER.id);
  await google(ADMIN_USER);
  await sync.sync();
  assert.equal(sync.isAdmin(), true);
  assert.equal(sync.account().isAdmin, true);
  const cached = bridge.get(ADMIN_KEY);
  assert.equal(cached.userId, ADMIN_USER.id, "cached for this user id only");
  assert.equal(cached.isAdmin, true);
  assert.ok(!JSON.stringify(logs).includes(ADMIN_USER.email), "the e-mail is never logged");

  const { gate, sandbox, session, events, fiveTaps } = gateFor(sync);
  assert.equal(fiveTaps(), "admin", "no prompt: the Sandbox opens at once");
  assert.equal(sandbox.isActive(), true);
  assert.equal(sandbox.source(), "admin");
  assert.equal(session.getItem(SANDBOX_SOURCE_KEY), "admin");
  assert.equal(fiveTaps(), "exited", "5 taps still close it");
  assert.equal(session.getItem(SANDBOX_SOURCE_KEY), null);
  assert.deepEqual(gate.openAsAdmin(), { ok: true });
  assert.equal(sandbox.source(), "admin");
  assert.deepEqual(gate.openAsAdmin(), { ok: true, already: true });
  assert.ok(!events.includes("info:admin-prompt"), "the code box is never offered to an admin");
});

test("admin: the cached flag works offline after a reload, for the same user only", async () => {
  const storage = createMemoryStorage();
  const server = fakeSupabase();
  server.admins.add(ADMIN_USER.id);
  const first = setup({ storage, server });
  await first.google(ADMIN_USER);
  await first.sync.sync();
  assert.equal(first.sync.isAdmin(), true);

  server.offline = true;
  const before = server.calls.length;
  const reload = setup({ storage, server, online: () => false });   // a new page on the same device, offline
  assert.equal(reload.sync.isAdmin(), true, "known before any request");
  await reload.sync.sync();
  assert.equal(await reload.sync.refreshAdmin(), true, "a failed check keeps the cached answer");
  assert.equal(reload.sync.isAdmin(), true);
  assert.equal(gateFor(reload.sync).fiveTaps(), "admin");
  assert.ok(server.calls.length - before <= 1, "at most the one failed check");

  // the cache belongs to the admin's id: another user's session on this storage never reads it
  reload.bridge.set("cloud:session", { ...reload.bridge.get("cloud:session"),
                                       user: { id: PLAYER_USER.id, anonymous: false, email: null, providers: ["google"] } });
  const other = setup({ storage, server, online: () => false });
  assert.equal(other.sync.isAdmin(), false);
});

test("admin: the server's later 'no' revokes the flag and closes a Sandbox the admin opened", async () => {
  let now = 1_800_000_000_000;
  const { sync, server, bridge, changes, google } = setup({ now: () => now });
  server.admins.add(ADMIN_USER.id);
  await google(ADMIN_USER);
  await sync.sync();
  const { gate, sandbox, fiveTaps } = gateFor(sync);
  assert.equal(fiveTaps(), "admin");
  const seen = changes();

  server.admins.delete(ADMIN_USER.id);                         // the row was deleted in the SQL Editor
  now += ADMIN_RECHECK_MS + 1;
  await sync.sync();
  assert.equal(sync.isAdmin(), false);
  assert.equal(bridge.get(ADMIN_KEY), null);
  assert.ok(changes() > seen, "the UI is told");
  assert.equal(gate.revokeAdmin(), true, "main.js closes the admin's Sandbox");
  assert.equal(sandbox.isActive(), false);
  assert.equal(fiveTaps(), "prompt", "back to the legacy code");
});

// ---------------------------------------------------------------------------------------------------------------
// 3. Sign-out and account switches revoke the cached flag at once
// ---------------------------------------------------------------------------------------------------------------
test("admin: signing out revokes the cached admin access immediately (before the server answers)", async () => {
  const { sync, server, bridge, client, google } = setup();
  server.admins.add(ADMIN_USER.id);
  await google(ADMIN_USER);
  await sync.sync();
  const { gate, sandbox, fiveTaps } = gateFor(sync);
  assert.equal(fiveTaps(), "admin");

  server.offline = true;                                       // even a sign-out that cannot reach the server
  const pending = sync.signOut();
  assert.equal(sync.isAdmin(), false, "revoked synchronously, at the start of the sign-out");
  assert.equal(bridge.get(ADMIN_KEY), null);
  await pending;
  assert.equal(client.getSession(), null);
  assert.equal(sync.isAdmin(), false);
  assert.equal(bridge.get(ADMIN_KEY), null, "the sign-out's own sync round did not cache it again");
  assert.equal(gate.revokeAdmin(), true);
  assert.equal(sandbox.isActive(), false);
  assert.equal(fiveTaps(), "prompt");
  assert.equal(setup({ storage: undefined }).sync.isAdmin(), false);
});

test("admin: switching to another account clears the previous account's flag", async () => {
  const { sync, server, bridge, client, google } = setup();
  server.admins.add(ADMIN_USER.id);
  await google(ADMIN_USER);
  await sync.sync();
  assert.equal(sync.isAdmin(), true);
  // a new Google sign-in lands on a different account without a sign-out first
  await google(PLAYER_USER);
  assert.equal(client.getUser().id, PLAYER_USER.id);
  assert.equal(sync.isAdmin(), false, "cleared by the session change itself");
  assert.equal(bridge.get(ADMIN_KEY), null);
  await sync.sync();
  assert.equal(sync.isAdmin(), false);
});

test("admin: a refused refresh token ends the session and the admin flag with it", async () => {
  let now = 1_800_000_000_000;
  const { sync, server, bridge, google } = setup({ now: () => now });
  server.admins.add(ADMIN_USER.id);
  await google(ADMIN_USER);
  await sync.sync();
  assert.equal(sync.isAdmin(), true);
  server.refresh.clear();                                      // revoked on the server
  now += 2 * 3600 * 1000;
  await sync.sync();
  assert.equal(sync.isAdmin(), false);
  assert.equal(bridge.get(ADMIN_KEY), null);
});

test("admin state: unit — no user, guest, other user's cache and the hold during a sign-out", async () => {
  const storage = createMemoryStorage();
  const bridge = createLocalStore(storage).cloudStorage();
  let user = null;
  let listener = null;
  let rpc = async () => true;
  const client = { getUser: () => user, rpc: (...args) => rpc(...args), onAuthChange: (fn) => { listener = fn; } };
  const admin = createAdminState({ client, storage: bridge });
  assert.equal(await admin.refresh(), false);
  user = { id: "u1", anonymous: true };
  assert.equal(await admin.refresh(), false, "a guest");
  user = { id: "u1", anonymous: false };
  bridge.set(ADMIN_KEY, { userId: "u2", isAdmin: true });
  assert.equal(admin.isAdmin(), false, "another user's cache");
  assert.equal(await admin.refresh(), true);
  assert.equal(admin.isAdmin(), true);
  admin.clear({ hold: true });
  assert.equal(admin.isAdmin(), false);
  assert.equal(await admin.refresh({ force: true }), false, "held until the session changes");
  listener({ session: null, changedUser: true });
  user = { id: "u1", anonymous: false };
  listener({ session: {}, changedUser: true });
  assert.equal(await admin.refresh(), true, "a new session may ask again");
  rpc = async () => "true";
  assert.equal(await admin.refresh({ force: true }), false, "only the JSON true counts");
});

// ---------------------------------------------------------------------------------------------------------------
// 4. The legacy code stays the fallback for everyone else
// ---------------------------------------------------------------------------------------------------------------
test("admin: without a cloud admin the 5-tap + code gate works as before; a code-opened Sandbox is never revoked", async () => {
  const { gate, sandbox, fiveTaps } = gateFor(null);
  assert.equal(fiveTaps(), "prompt");
  assert.equal(sandbox.isActive(), false);
  assert.deepEqual(await gate.unlock("nope"), { ok: false, error: "Invalid admin code" });
  assert.deepEqual(await gate.unlock(TEST_CODE), { ok: true });
  assert.equal(sandbox.source(), "code");
  assert.equal(gate.revokeAdmin(), false, "the code's Sandbox is not tied to an account");
  assert.equal(sandbox.isActive(), true);
  sandbox.deactivate();
  assert.equal(sandbox.source(), null);

  // an old tab flag without a source counts as the code
  const session = createMemoryStorage();
  session.setItem(SANDBOX_SESSION_KEY, "1");
  const legacy = createSandboxController({ session });
  assert.equal(legacy.source(), "code");
  assert.equal(createAdminGate({ sandbox: legacy, isCloudAdmin: () => { throw new Error("x"); } }).revokeAdmin(), false);
  const broken = createAdminGate({ sandbox: createSandboxController({ session: createMemoryStorage() }),
                                   isCloudAdmin: () => { throw new Error("x"); } });
  assert.deepEqual(broken.openAsAdmin(), { ok: false, error: "not-admin" }, "a failing check fails closed");
});

// ---------------------------------------------------------------------------------------------------------------
// 5. Settings: Admin badge and the Sandbox shortcut only for admins
// ---------------------------------------------------------------------------------------------------------------
function installFakeDom() {
  class Node {}
  class Text extends Node { constructor(text) { super(); this.textContent = String(text); } }
  class Element extends Node {
    constructor(tag) {
      super();
      Object.assign(this, { tagName: tag.toUpperCase(), children: [], attributes: {}, dataset: {}, listeners: {},
                            className: "", hidden: false, disabled: false, value: "" });
      this._text = "";
      const el = this;
      this.classList = { toggle() {}, contains: (name) => el.className.split(/\s+/).includes(name) };
    }
    set textContent(value) { this._text = String(value); this.children = []; }
    get textContent() { return [this._text, ...this.children.map((c) => c.textContent)].join(""); }
    set innerHTML(value) { this._html = value; }
    setAttribute(name, value) {
      if (name === "hidden") { this.hidden = true; return; }
      this.attributes[name] = String(value);
    }
    getAttribute(name) { return this.attributes[name] ?? null; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
    append(...nodes) { this.children.push(...nodes); }
    focus() {}
    async dispatch(type) { for (const fn of this.listeners[type] ?? []) await fn({ target: this, preventDefault() {} }); }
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

test("admin Settings: badge and Open Sandbox / Sandbox Tools only for a signed-in admin (EN + TR)", async () => {
  const restore = installFakeDom();
  try {
    const { renderAccountSection, isAdminAccount } = await import("../src/ui/accountSection.js");
    let account = { signedIn: true, anonymous: true, email: null, google: false, displayName: null, status: "idle",
                    pending: 0, isAdmin: true };                // a guest claiming admin is still refused
    let active = false;
    const opened = [];
    const view = renderAccountSection({
      cloud: { account: () => account }, onGoogle: async () => {}, onSignOut: async () => {}, toast: () => {},
      log: () => {}, admin: { isSandboxActive: () => active, onOpen: () => opened.push("open") },
    });
    const el = view.el;
    const badge = el.byId("account-admin-badge");
    const tools = el.byId("account-admin-tools");
    assert.equal(badge.hidden, true);
    assert.equal(tools.hidden, true);
    await tools.dispatch("click");
    assert.deepEqual(opened, [], "a hidden shortcut does nothing either");

    account = { ...account, anonymous: false, google: true, email: "p@example.test", isAdmin: false };
    view.refresh();
    assert.equal(badge.hidden, true, "a regular Google account");
    assert.equal(tools.hidden, true);

    account = { ...account, isAdmin: true };
    view.refresh();
    assert.equal(badge.hidden, false);
    assert.equal(badge.textContent, "Admin");
    assert.equal(tools.hidden, false);
    assert.equal(tools.textContent, "Open Sandbox");
    await tools.dispatch("click");
    assert.deepEqual(opened, ["open"]);
    active = true;
    view.refresh();
    assert.equal(tools.textContent, "Sandbox Tools");

    account = { ...account, signedIn: false, anonymous: true, isAdmin: false };   // signed out
    view.refresh();
    assert.equal(badge.hidden, true);
    assert.equal(tools.hidden, true);

    assert.equal(isAdminAccount(null), false);
    assert.equal(isAdminAccount({ signedIn: true, anonymous: false, isAdmin: "true" }), false);

    await i18n.setLanguage("tr", { save: false });
    try {
      const tr = renderAccountSection({
        cloud: { account: () => ({ ...account, signedIn: true, anonymous: false, isAdmin: true }) },
        onGoogle: async () => {}, onSignOut: async () => {}, toast: () => {}, log: () => {},
        admin: { isSandboxActive: () => false, onOpen: () => {} },
      }).el;
      assert.equal(tr.byId("account-admin-badge").textContent, "Yönetici");
      assert.equal(tr.byId("account-admin-tools").textContent, TR["admin.openSandbox"]);
    } finally {
      await i18n.setLanguage("en", { save: false });
    }
  } finally {
    restore();
  }
});

test("admin texts: the new keys exist in English and Turkish", () => {
  for (const key of ["admin.badge", "admin.openSandbox", "admin.openTools"]) {
    assert.equal(typeof EN[key], "string", key);
    assert.equal(typeof TR[key], "string", key);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// 6. Zero hard-coded admins in the client; the SQL keeps the list private
// ---------------------------------------------------------------------------------------------------------------
function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sourceFiles(path) : [path];
  });
}

test("admin: no e-mail address or user UUID anywhere in the client code", () => {
  for (const file of [...sourceFiles(join(ROOT, "src")), join(ROOT, "index.html"), join(ROOT, "sw.js")]) {
    const text = readFileSync(file, "utf8");
    assert.doesNotMatch(text, /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/, `${file}: e-mail address`);
    assert.doesNotMatch(text, /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i, `${file}: UUID`);
  }
  const main = readFileSync(join(ROOT, "src", "main.js"), "utf8");
  assert.doesNotMatch(main, /sandbox\.activate\(/, "main.js opens the Sandbox only through the gate");
  assert.match(main, /isCloudAdmin: \(\) => cloud\?\.isAdmin\(\) === true/);
});

test("admin SQL: private admins table, SECURITY DEFINER is_admin() for authenticated only, idempotent", () => {
  const sql = SQL.replace(/--.*$/gm, "");
  assert.match(sql, /create schema if not exists sixup_private;/);
  assert.match(sql, /create table if not exists sixup_private\.admins \(\s*user_id uuid primary key references auth\.users \(id\) on delete cascade,\s*created_at timestamptz not null default now\(\),\s*note text\s*\);/);
  for (const role of ["public", "anon", "authenticated"]) {
    assert.match(sql, new RegExp(`revoke all on table sixup_private\\.admins from ${role};`), role);
  }
  assert.doesNotMatch(sql, /grant [^;]* on (table )?sixup_private\.admins/i, "no client role gets the table");
  assert.match(sql, /alter table sixup_private\.admins enable row level security;/);
  assert.doesNotMatch(sql, /create policy/i, "no policy: RLS lets no client role in");
  assert.match(sql, /create or replace function public\.is_admin\(\)\s*returns boolean\s*language sql\s*stable\s*security definer\s*set search_path = ''/);
  assert.match(sql, /auth\.uid\(\) is not null/);
  assert.match(sql, /\(auth\.jwt\(\) ->> 'is_anonymous'\)::boolean, false\) = false/, "guests are never admins");
  assert.match(sql, /exists \(select 1 from sixup_private\.admins a where a\.user_id = auth\.uid\(\)\)/);
  assert.match(sql, /revoke all on function public\.is_admin\(\) from public;/);
  assert.match(sql, /revoke all on function public\.is_admin\(\) from anon;/);
  assert.match(sql, /grant execute on function public\.is_admin\(\) to authenticated;/);
  assert.doesNotMatch(sql, /grant [^;]*is_admin[^;]* to (anon|public)/i);
  assert.doesNotMatch(sql, /@|[0-9a-f]{8}-[0-9a-f]{4}-/i, "no admin e-mail or id in the migration");
  assert.doesNotMatch(sql, /\bdrop\b|\btruncate\b|delete from/i, "re-running keeps the admins");

  const docs = readFileSync(join(ROOT, "docs", "supabase-setup.md"), "utf8");
  assert.match(docs, /## Admin accounts/);
  assert.match(docs, /003_admin_role\.sql/);
  assert.match(docs, /insert into sixup_private\.admins/);
});
