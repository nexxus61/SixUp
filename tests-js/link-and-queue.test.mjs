// SixUp v2.8.1 tests — two client hardening fixes:
//   1. a link that carries a session (#access_token=…, ?token_hash=…) never switches the account or moves a guest's
//      results by itself: it is held, shown to the player and only then used or dropped. The player's own Google
//      return, sign-ins and the reset link asked for on this device work without a question, as before;
//   2. an upload the server refuses as a future date (a device clock ahead of UTC) stays in the queue, waits for its
//      UTC day without repeating the request, and goes up then; every other refusal is still dropped.
// No network: every request goes to an in-memory fake Supabase with its own clock.
// Run: node --test "tests-js/**/*.test.mjs"

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { createGameState, getUtcDateString, lockSlot, selectDailyPuzzleSpec, swapSlots } from "../src/engine/index.js";
import { createDayPuzzles } from "../src/data/loader.js";
import EN from "../src/i18n/en.js";
import TR from "../src/i18n/tr.js";
import { i18n } from "../src/i18n/index.js";
import { createLocalStore, createMemoryStorage, summarizeFinishedState } from "../src/storage/localStore.js";
import { takeAuthCallback } from "../src/cloud/config.js";
import { base64Url, CloudError, createSupabaseClient, SESSION_KEY } from "../src/cloud/supabaseClient.js";
import {
  createCloudSync, EARLY_RETRY_BASE_MS, EARLY_RETRY_MAX_MS, earlyWaitMs, isFutureDateRefusal, MAX_SERVER_TRIES,
  OWNERS_KEY, QUEUE_KEY, RECOVERY_KEY, RESET_KEY, RESET_MAX_AGE_MS, TIMER_MAX_MS,
} from "../src/cloud/sync.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const HOUR = 3_600_000;
const SITE = "https://nexxus61.github.io/SixUp/";
const URL_OK = "https://abcdefghijklmnop.supabase.co";
const jwt = (payload) => `${base64Url(Buffer.from('{"alg":"HS256","typ":"JWT"}'))}.${base64Url(Buffer.from(JSON.stringify(payload)))}.sig`;
const ANON = jwt({ role: "anon", iss: "supabase" });
const MINE = "deniz@example.test";
const STRANGER = "stranger@example.test";
const dayStart = (day) => Date.parse(`${getUtcDateString(day)}T00:00:00Z`);
const T0 = dayStart(10) + 12 * HOUR;                         // noon of Day #10

// ---------------------------------------------------------------------------------------------------------------
// A finished v2 hand, a fake Supabase (GoTrue + PostgREST with the server's date rule) and one device
// ---------------------------------------------------------------------------------------------------------------
const manifest = JSON.parse(read("data/manifest.json"));
const categories = new Map(manifest.categories.map((c) => [c.id, JSON.parse(read(c.file))]));

function recordHand(store, day, level) {
  const spec = selectDailyPuzzleSpec(manifest, day);
  const puzzle = createDayPuzzles({ spec, category: categories.get(spec.categoryId) }).puzzleFor(level);
  let state = createGameState(puzzle, { startedAtMs: T0, mode: "daily" });
  for (let i = 0; i < 6; i += 1) {
    const at = state.slots.findIndex((s) => s.cardId === puzzle.solutionIds[i]);
    if (at !== i) state = swapSlots(state, i, at);
  }
  while (state.status === "playing") {
    state = lockSlot(state, state.slots.findIndex((s) => s.lockState === "unlocked"), T0 + 8000).state;
  }
  const summary = summarizeFinishedState(state);
  assert.equal(store.recordDailyResult({
    dayNumber: day, categoryId: puzzle.categoryId, title: puzzle.title, score: state.result.score.total,
    shieldIntact: state.shieldIntact, correctCount: state.result.correctCount, elapsedMs: state.result.elapsedMs,
    finishedAtMs: state.finishedAtMs, difficulty: puzzle.difficulty, multiplier: puzzle.multiplier,
    difficultyStars: puzzle.difficultyStars, bonusThreshold: state.result.bonusThreshold,
    ...Object.fromEntries(["scoringVersion", "errors", "shieldsBroken", "kBeforeFirstError", "errorLog", "toolsUsed",
      "toolTaxPct", "effBeforeTax", "secondShieldRuleApplied", "approxShown", "rangeShown", "snapshotAtError2", "mV1",
      "shadowScoreV1"].map((k) => [k, summary[k]])),
  }), true);
  return store.getDeviceEntry(day, level);
}

function fakeSupabase() {
  const server = {
    nowMs: T0, dateHeader: true, offline: false, offlineDeletes: false, calls: [], failInsert: [], n: 0,
    users: new Map(), tokens: new Map(), revoked: new Set(), verifyHashes: new Map(),
    db: { daily_runs: [], telemetry_v2: [], profiles: [] },
  };
  const respond = (status, json) => ({
    ok: status < 400, status, text: async () => (json === undefined ? "" : JSON.stringify(json)),
    headers: { get: (name) => (server.dateHeader && name.toLowerCase() === "date" ? new Date(server.nowMs).toUTCString() : null) },
  });
  server.addUser = (id, email, provider = "email") => {
    server.users.set(id, { id, email, is_anonymous: false, identities: [{ provider }] });
    return server.users.get(id);
  };
  server.issue = (user) => {
    server.n += 1;
    server.tokens.set(`at-${server.n}`, user.id);
    return { access_token: `at-${server.n}`, refresh_token: `rt-${server.n}`, expires_in: 3600, user };
  };
  /** The callback of `…/SixUp/#access_token=…` for a user, read from a real URL like main.js does. */
  server.link = (id, { recovery = true } = {}) => {
    const json = server.issue(server.users.get(id));
    const url = `${SITE}?day=4#access_token=${json.access_token}&refresh_token=${json.refresh_token}&expires_in=3600`
      + `&token_type=bearer${recovery ? "&type=recovery" : ""}`;
    const { callback, cleanUrl } = takeAuthCallback(url);
    assert.equal(cleanUrl, `${SITE}?day=4`, "the address is clean before anybody is asked");
    return callback;
  };
  server.inserts = () => server.calls.filter((c) => c.method === "POST" && /^\/rest\/v1\/(daily_runs|telemetry_v2)$/.test(c.path));
  server.runs = () => server.db.daily_runs.map((r) => `${r.user_id} ${r.puzzle_date} ${r.mode}`).sort();
  server.fetch = async (href, init = {}) => {
    const url = new URL(href);
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(init.body) : undefined;
    server.calls.push({ path: url.pathname, method, body, token: init.headers.Authorization.slice(7) });
    if (server.offline || (server.offlineDeletes && method === "DELETE")) throw new TypeError("Failed to fetch");
    const token = init.headers.Authorization.slice(7);
    const uid = server.revoked.has(token) ? null : server.tokens.get(token) ?? null;
    switch (url.pathname) {
      case "/auth/v1/signup": {
        const user = { id: `guest-${server.users.size + 1}`, is_anonymous: true, identities: [] };
        server.users.set(user.id, user);
        return respond(200, server.issue(user));
      }
      case "/auth/v1/token": {
        if (url.searchParams.get("grant_type") === "pkce") return respond(200, server.issue(server.users.get(body.auth_code)));
        const found = [...server.users.values()].find((u) => u.email === body.email);
        return respond(200, server.issue(found));
      }
      case "/auth/v1/recover": return respond(200, {});
      case "/auth/v1/verify": {
        const id = server.verifyHashes.get(body.token_hash);
        return id ? respond(200, server.issue(server.users.get(id))) : respond(403, { error_code: "otp_expired", msg: "expired" });
      }
      case "/auth/v1/user": return uid ? respond(200, server.users.get(uid)) : respond(401, { msg: "invalid JWT" });
      case "/auth/v1/logout": server.revoked.add(token); return respond(204);
      case "/rest/v1/rpc/is_admin": return respond(200, false);
      default:
    }
    const table = url.pathname.replace("/rest/v1/", "");
    const rows = server.db[table];
    if (!uid) return respond(401, { message: "JWT required" });
    const own = (row) => (row.user_id ?? row.id) === uid;
    if (method === "DELETE") {
      server.db[table] = rows.filter((row) => !own(row));
      return respond(204);
    }
    if (method === "POST") {
      if (table !== "profiles" && server.failInsert.length) return respond(...server.failInsert.shift());
      for (const row of body) {
        if (row.puzzle_date > new Date(server.nowMs).toISOString().slice(0, 10)) {   // check_run() / check_telemetry()
          return respond(400, { code: "23514", details: null, hint: null,
                                message: `puzzle_date ${row.puzzle_date} is outside the played days` });
        }
        if (!rows.some((r) => own(r) && r.puzzle_date === row.puzzle_date && r.mode === row.mode)) rows.push(structuredClone(row));
      }
      return respond(201);
    }
    return respond(200, rows.filter(own));
  };
  return server;
}

/** One browser: its storage, its clock (`device.nowMs`) and the page's sync. */
function setup({ storage = createMemoryStorage(), server = fakeSupabase(), device = { nowMs: T0 } } = {}) {
  const now = () => device.nowMs;
  const store = createLocalStore(storage);
  const bridge = store.cloudStorage();
  const client = createSupabaseClient({ url: URL_OK, anonKey: ANON, fetchFn: server.fetch, storage: bridge, now });
  const logs = [];
  const timers = [];
  const sync = createCloudSync({
    client, store, storage: bridge, now, redirectUrl: () => SITE, preferences: () => ({ locale: "en", theme: "dark" }),
    log: (level, event, detail) => logs.push({ level, event, detail }),
    setTimer: (fn, ms) => timers.push(ms), clearTimer: () => {},
  });
  return { storage, store, bridge, client, sync, server, logs, timers, device };
}

/** Everything the page keeps, as text (to prove that nothing changed). */
const dump = (storage) => JSON.stringify(Object.fromEntries(Array.from({ length: storage.length }, (_, i) => storage.key(i))
  .sort().map((key) => [key, storage.getItem(key)])));

async function guestDevice(days = [2, 3]) {
  const page = setup();
  page.server.addUser("mine", MINE);
  page.server.addUser("stranger", STRANGER);
  for (const day of days) recordHand(page.store, day, "easy");
  await page.sync.sync();
  page.guestId = page.client.getUser().id;
  assert.equal(page.client.getUser().anonymous, true);
  return page;
}

// ---------------------------------------------------------------------------------------------------------------
// 1. A link with a session asks first
// ---------------------------------------------------------------------------------------------------------------
test("2.8.1 link: a stranger's reset link on a guest's device changes nothing until the player answers", async () => {
  const { sync, client, storage, server, guestId, logs } = await guestDevice();
  const before = dump(storage);
  const link = server.link("stranger");
  assert.deepEqual(await sync.handleCallback(link), { outcome: "confirm-link" });
  assert.equal(client.getUser().id, guestId, "still the guest");
  assert.equal(dump(storage), before, "nothing was written: no session, no token, no flag");
  assert.equal(server.calls.filter((c) => c.method === "DELETE").length, 0, "the guest's cloud rows stay");
  assert.equal(sync.recoveryPending(), false);
  assert.deepEqual(sync.pendingLink(), { email: STRANGER, recovery: true, current: "guest", currentEmail: null, results: 2 });

  assert.equal(sync.declineLink(), true);
  assert.equal(sync.pendingLink(), null);
  assert.equal(sync.declineLink(), false, "only once");
  await sync.sync();
  assert.equal(client.getUser().id, guestId);
  assert.ok(server.revoked.has(link.accessToken), "the unused session is signed out on the server");
  assert.deepEqual(server.runs(), [`${guestId} 2026-12-22 easy`, `${guestId} 2026-12-23 easy`]);
  assert.deepEqual(await sync.acceptLink(), { outcome: "none" }, "a dropped link cannot be used any more");
  assert.equal(client.getUser().id, guestId);
  assert.ok(!JSON.stringify(logs).includes(STRANGER), "the address is never logged");
});

test("2.8.1 link: every kind of session link asks — plain tokens and ?token_hash= too, signed out or in another account", async () => {
  const plain = await guestDevice();
  assert.deepEqual(await plain.sync.handleCallback(plain.server.link("stranger", { recovery: false })), { outcome: "confirm-link" });
  assert.equal(plain.sync.pendingLink().recovery, false);
  assert.equal(plain.client.getUser().id, plain.guestId);

  const otp = await guestDevice();
  otp.server.verifyHashes.set("hash", "stranger");
  const { callback } = takeAuthCallback(`${SITE}?token_hash=hash&type=recovery`);
  assert.deepEqual(await otp.sync.handleCallback(callback), { outcome: "confirm-link" });
  assert.equal(otp.client.getUser().id, otp.guestId);

  const signedOut = setup();                                 // results played before any sign-in: not even a guest yet
  signedOut.server.addUser("stranger", STRANGER);
  recordHand(signedOut.store, 5, "hard");
  assert.deepEqual(await signedOut.sync.handleCallback(signedOut.server.link("stranger")), { outcome: "confirm-link" });
  assert.equal(signedOut.client.getSession(), null);
  assert.deepEqual(signedOut.sync.pendingLink(), { email: STRANGER, recovery: true, current: "none", currentEmail: null, results: 1 });
  signedOut.sync.declineLink();
  await signedOut.sync.sync();
  assert.equal(signedOut.client.getUser().anonymous, true, "goes on as a guest of its own");
  assert.match(signedOut.server.runs().join(), /^guest-\d+ 2026-12-25 hard$/);

  const member = await guestDevice();
  await member.sync.signInWithEmail(MINE, "s3cret-pass");
  await member.sync.sync();
  const session = member.bridge.get(SESSION_KEY);
  assert.deepEqual(await member.sync.handleCallback(member.server.link("stranger")), { outcome: "confirm-link" });
  assert.deepEqual(member.sync.pendingLink(),
    { email: STRANGER, recovery: true, current: "account", currentEmail: MINE, results: 0 });
  member.sync.declineLink();
  await member.sync.sync();
  assert.deepEqual(member.bridge.get(SESSION_KEY), session, "the same account, the same session");
});

test("2.8.1 link: Sign In — the guest is handed over, the results move and a reset link asks for the new password", async () => {
  const { sync, client, server, guestId, bridge } = await guestDevice();
  await sync.handleCallback(server.link("mine"));            // a reset link opened in a browser that did not ask for it
  assert.equal(sync.pendingLink().email, MINE);
  const accepting = sync.acceptLink();
  assert.deepEqual(await sync.acceptLink(), { outcome: "none" }, "a double tap signs in once");
  assert.equal(sync.declineLink(), false, "too late: the sign-in is running");
  assert.deepEqual(await accepting, { outcome: "recovery" });
  await sync.sync();
  assert.equal(sync.pendingLink(), null);
  assert.equal(client.getUser().id, "mine");
  assert.equal(sync.recoveryPending(), true);
  assert.deepEqual(server.runs(), ["mine 2026-12-22 easy", "mine 2026-12-23 easy"], "moved, no copy left with the guest");
  assert.deepEqual(Object.values(bridge.get(OWNERS_KEY)), ["mine", "mine"]);
  assert.ok(!server.runs().join().includes(guestId));

  const other = await guestDevice();
  await other.sync.handleCallback(other.server.link("mine", { recovery: false }));
  assert.deepEqual(await other.sync.acceptLink(), { outcome: "signed-in" });
  assert.equal(other.client.getUser().id, "mine");
  assert.equal(other.bridge.get(RECOVERY_KEY), null, "no new password is due after a plain link");
});

test("2.8.1 link: offline while signing in → nothing changes and the question stays open", async () => {
  const { sync, client, server, guestId, storage } = await guestDevice();
  await sync.handleCallback(server.link("mine"));
  const before = dump(storage);
  server.offlineDeletes = true;
  assert.deepEqual(await sync.acceptLink(), { outcome: "offline" });
  assert.equal(client.getUser().id, guestId);
  assert.equal(dump(storage), before);
  assert.equal(server.db.daily_runs.length, 2);
  assert.equal(sync.pendingLink().email, MINE, "try again or cancel");
  server.offlineDeletes = false;
  assert.deepEqual(await sync.acceptLink(), { outcome: "recovery" });
  assert.equal(client.getUser().id, "mine");
});

test("2.8.1 link: no question for the reset link asked for here, nor for the account that is signed in already", async () => {
  const { sync, client, server, bridge, logs } = await guestDevice();
  await sync.requestPasswordReset(` ${MINE.toUpperCase()}`);
  assert.deepEqual(bridge.get(RESET_KEY), { email: MINE, atMs: T0 });
  assert.deepEqual(await sync.handleCallback(server.link("mine")), { outcome: "recovery" }, "the normal reset is one tap");
  await sync.sync();
  assert.equal(client.getUser().id, "mine");
  assert.deepEqual(server.runs(), ["mine 2026-12-22 easy", "mine 2026-12-23 easy"], "the guest came along, as before");
  assert.equal(bridge.get(RESET_KEY), null, "used once");
  // a second reset link for the account that is signed in
  sync.dismissRecovery();
  assert.deepEqual(await sync.handleCallback(server.link("mine")), { outcome: "recovery" });
  assert.equal(client.getUser().id, "mine");
  assert.ok(!JSON.stringify(logs).includes(MINE));
});

test("2.8.1 link: a reset asked for here opens the door to that address only, for an hour, and never over another account", async () => {
  const other = await guestDevice();
  await other.sync.requestPasswordReset(MINE);
  assert.deepEqual(await other.sync.handleCallback(other.server.link("stranger")), { outcome: "confirm-link" }, "another address");
  other.sync.declineLink();
  assert.equal(other.bridge.get(RESET_KEY).email, MINE, "the player's own link still works after it");
  assert.deepEqual(await other.sync.handleCallback(other.server.link("mine", { recovery: false })), { outcome: "confirm-link" },
    "only a reset link was asked for");

  const late = await guestDevice();
  await late.sync.requestPasswordReset(MINE);
  late.device.nowMs += RESET_MAX_AGE_MS;
  assert.deepEqual(await late.sync.handleCallback(late.server.link("mine")), { outcome: "confirm-link" });
  setup({ storage: late.storage, server: late.server, device: late.device });
  assert.equal(late.bridge.get(RESET_KEY), null, "the address is removed at the next start");

  const member = await guestDevice();
  await member.sync.requestPasswordReset(STRANGER);
  await member.sync.signInWithEmail(MINE, "s3cret-pass");
  assert.deepEqual(await member.sync.handleCallback(member.server.link("stranger")), { outcome: "confirm-link" });
  member.sync.declineLink();
  await member.sync.signOut();
  assert.equal(member.bridge.get(RESET_KEY), null);
});

test("2.8.1 link: Google returns need no question; a forged ?code= or identity_already_exists cannot touch a guest", async () => {
  const google = setup();
  google.server.addUser("goo", "g@example.test", "google");
  await google.sync.googleUrl();                             // signed out: a plain PKCE sign-in started here
  assert.deepEqual(await google.sync.handleCallback({ kind: "code", code: "goo" }), { outcome: "signed-in" });
  assert.equal(google.client.getUser().id, "goo");

  const { sync, client, server, guestId } = await guestDevice();
  assert.deepEqual(await sync.handleCallback({ kind: "code", code: "stranger" }), { outcome: "error" }, "no PKCE verifier here");
  const forged = takeAuthCallback(`${SITE}?error=server_error&error_code=identity_already_exists`).callback;
  assert.deepEqual(await sync.handleCallback(forged), { outcome: "error" },
    "the move to an existing account (it releases the guest) needs a Google link started here");
  assert.equal(client.getUser().id, guestId);
  assert.equal(server.db.daily_runs.length, 2);
});

test("2.8.1 link: a broken or expired link never reaches the question", async () => {
  const { sync, client, server, guestId } = await guestDevice();
  const dead = { kind: "tokens", accessToken: "bad", refreshToken: "bad", expiresIn: 3600, expiresAt: null };
  assert.deepEqual(await sync.handleCallback({ ...dead, recovery: true }), { outcome: "link-expired" });
  assert.deepEqual(await sync.handleCallback({ ...dead, recovery: false }), { outcome: "error" });
  server.offline = true;
  assert.deepEqual(await sync.handleCallback(server.link("mine")), { outcome: "link-failed" });
  assert.equal(sync.pendingLink(), null);
  assert.equal(client.getUser().id, guestId);
});

// ---------------------------------------------------------------------------------------------------------------
// 2. The question itself (a tiny DOM) and its place in the page
// ---------------------------------------------------------------------------------------------------------------
function installFakeDom() {
  class Node {}
  class Element extends Node {
    constructor(tag) {
      super();
      Object.assign(this, { tag, children: [], attributes: {}, listeners: {}, className: "", hidden: false, disabled: false,
                            focused: 0, _text: "" });
    }
    set textContent(value) { this._text = String(value); this.children = []; }
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
    setAttribute(name, value) { if (name === "hidden") this.hidden = true; else this.attributes[name] = value; }
    getAttribute(name) { return this.attributes[name] ?? null; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
    append(...nodes) { this.children.push(...nodes); }
    focus() { this.focused += 1; }
    click() { return Promise.all((this.listeners.click ?? []).map((fn) => fn({ target: this }))); }
    byId(id) {
      if (this.attributes.id === id) return this;
      for (const child of this.children) {
        const found = child.byId?.(id);
        if (found) return found;
      }
      return null;
    }
  }
  globalThis.Node = Node;
  globalThis.document = { createElement: (tag) => new Element(tag) };
  return () => { delete globalThis.Node; delete globalThis.document; };
}

test("2.8.1 UI: the question names the account and the consequences; Cancel is focused; EN and TR", async () => {
  const restore = installFakeDom();
  try {
    const { openLinkConfirm } = await import("../src/ui/linkConfirm.js");
    const drawer = { setContent: (node) => { drawer.body = node; }, open: () => { drawer.opened = true; } };
    const calls = [];
    let answer = false;
    const show = (link) => openLinkConfirm({ drawer, link, onCancel: () => calls.push("cancel"),
                                             onAccept: async () => (calls.push("accept"), answer) });
    const guest = { email: STRANGER, recovery: true, current: "guest", currentEmail: null, results: 2 };
    show(guest);
    const $ = (id) => drawer.body.byId(id);
    assert.equal(drawer.opened, true);
    assert.equal($("link-confirm-email").textContent, STRANGER);
    assert.match(drawer.body.textContent, /^This password reset link signs this device in to:/);
    assert.deepEqual($("link-confirm-effects").children.map((li) => li.textContent),
      ["Your guest session on this device will end.", "2 results played on this device will move to that account."]);
    assert.equal($("link-confirm-cancel").focused, 1, "Enter on the open question is a no");
    assert.equal($("link-confirm-accept").focused, 0);

    // a failed connection keeps the question open
    const pending = $("link-confirm-accept").click();
    assert.equal($("link-confirm-accept").textContent, "Signing in…");
    assert.equal($("link-confirm-cancel").disabled, true);
    await $("link-confirm-accept").click();
    await pending;
    assert.deepEqual(calls, ["accept"], "one sign-in at a time");
    assert.equal($("link-confirm-error").hidden, false);
    assert.equal($("link-confirm-error").textContent, "Couldn't connect. Nothing has changed; try again.");
    assert.equal($("link-confirm-accept").disabled, false);
    answer = true;
    await $("link-confirm-accept").click();
    assert.equal($("link-confirm-error").hidden, true);
    await $("link-confirm-cancel").click();
    assert.deepEqual(calls, ["accept", "accept", "cancel"]);

    show({ email: null, recovery: false, current: "none", currentEmail: null, results: 0 });
    assert.equal($("link-confirm-effects"), null);
    assert.equal($("link-confirm-email").textContent, "An account without an email address");

    await i18n.setLanguage("tr", { save: false });
    try {
      show({ ...guest, current: "account", currentEmail: MINE, results: 0 });
      assert.match(drawer.body.textContent, /^Bu şifre sıfırlama bağlantısı, bu cihazda şu hesaba giriş yapar:/);
      assert.deepEqual($("link-confirm-effects").children.map((li) => li.textContent), [`${MINE} hesabından çıkış yapılır.`]);
      assert.deepEqual([$("link-confirm-cancel").textContent, $("link-confirm-accept").textContent], ["Vazgeç", "Giriş Yap"]);
    } finally {
      await i18n.setLanguage("en", { save: false });
    }
  } finally {
    restore();
  }
});

test("2.8.1 page: every way of closing the question is a no; texts in both languages; the module is precached", () => {
  const main = read("src/main.js");
  assert.match(main, /link: createDrawer\(\{ id: "link-drawer"[^}]*onClose: guard\(declineLink\) \}\)/);
  assert.ok(main.includes('outcome === "confirm-link") showLinkConfirm();'));
  assert.ok(main.indexOf("authReturn.cleanUrl") < main.indexOf('import("./cloud/index.js")'), "clean address first");
  assert.ok(read("sw.js").includes('"./src/ui/linkConfirm.js"'));
  const keys = Object.keys(EN).filter((key) => key.startsWith("account.link."));
  assert.ok(keys.length >= 15);
  const holes = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const key of keys) {
    assert.equal(typeof TR[key], "string", key);
    assert.notEqual(TR[key], EN[key], key);
    assert.equal(holes(TR[key]), holes(EN[key]), key);
  }
  assert.doesNotMatch(read("src/cloud/supabaseClient.js"), /setSessionFromTokens/, "no call keeps a link's session unasked");
});

test("2.8.1 privacy.html names the address kept for a reset, in English and Turkish", () => {
  const html = read("privacy.html");
  assert.equal(html.split(`sixup:v1:${RESET_KEY}`).length - 1, 2);
});

// ---------------------------------------------------------------------------------------------------------------
// 3. A future date waits, it is not lost
// ---------------------------------------------------------------------------------------------------------------
/** The server is at 21:00 of Day #10; the device is 4 hours ahead and already plays Day #11. */
function fastClock({ dateHeader = true } = {}) {
  const server = fakeSupabase();
  server.nowMs = dayStart(10) + 21 * HOUR;
  server.dateHeader = dateHeader;
  const device = { nowMs: server.nowMs + 4 * HOUR };
  const page = setup({ server, device });
  page.pass = (ms) => { server.nowMs += ms; device.nowMs += ms; };
  return page;
}

test("2.8.1 queue: a day the server has not reached yet stays queued and goes up when the day starts", async () => {
  const { store, sync, server, bridge, logs, pass, timers } = fastClock();
  recordHand(store, 11, "easy");
  recordHand(store, 11, "hard");
  await sync.sync();
  assert.equal(server.inserts().length, 1, "one refusal answers for all 4 jobs of that day");
  const queue = bridge.get(QUEUE_KEY);
  assert.deepEqual(queue.map((job) => job.id), ["run:11:easy", "tel:11:easy", "run:11:hard", "tel:11:hard"]);
  assert.ok(queue.every((job) => job.tries === 0), "nothing is wrong with them: no try used up");
  assert.equal(sync.account().pending, 2, "Settings: 2 scores waiting to sync");
  assert.equal(sync.account().status, "idle");
  assert.ok(!logs.some((l) => l.event === "cloud-job-dropped"));
  assert.deepEqual(logs.filter((l) => l.event === "cloud-job-early").map((l) => l.detail), [{ date: "2026-12-31", jobs: 4, waitMin: 181 }]);
  assert.equal(timers.at(-1), 3 * HOUR + 60_000, "the server's midnight plus a minute, not the device's");

  // focus, reconnect, another hand's round …: no request until the day is there
  for (let i = 0; i < 20; i += 1) {
    pass(8 * 60_000);
    await sync.sync();
  }
  assert.equal(server.inserts().length, 1, "no loop");
  pass(22 * 60_000);                                         // 00:02 UTC of Day #11
  await sync.sync();
  assert.deepEqual(server.runs().map((r) => r.replace(/^\S+ /, "")), ["2026-12-31 easy", "2026-12-31 hard"]);
  assert.equal(server.db.telemetry_v2.length, 2);
  assert.deepEqual(bridge.get(QUEUE_KEY), []);
  assert.equal(server.inserts().length, 5);
});

test("2.8.1 queue: the wait survives a reload; without the server's clock the pauses grow to 6 h and nothing is ever dropped", async () => {
  const first = fastClock({ dateHeader: false });
  const { store, storage, server, device, bridge, pass } = first;
  recordHand(store, 11, "medium");
  await first.sync.sync();
  assert.equal(bridge.get(QUEUE_KEY)[0].nextAtMs, device.nowMs + EARLY_RETRY_BASE_MS);
  const { sync } = setup({ storage, server, device });       // a new page
  await sync.sync();
  assert.equal(server.inserts().length, 1, "a reload does not ask again");

  server.nowMs = dayStart(1);                                // a clock that is 10 days ahead: far more than 8 refusals
  for (let i = 0; i < 3 * MAX_SERVER_TRIES; i += 1) {
    pass(EARLY_RETRY_MAX_MS);
    await sync.sync();
  }
  assert.equal(server.inserts().length, 1 + 3 * MAX_SERVER_TRIES, "one request per pause");
  assert.equal(bridge.get(QUEUE_KEY).length, 2, "still there after more refusals than MAX_SERVER_TRIES");
  server.nowMs = dayStart(11);
  pass(EARLY_RETRY_MAX_MS);
  await sync.sync();
  assert.equal(server.db.daily_runs.length, 1);
  assert.deepEqual(bridge.get(QUEUE_KEY), []);
});

test("2.8.1 queue: once the device clock is set right, the day itself decides when to send", async () => {
  const { store, sync, server, device, bridge } = fastClock();
  device.nowMs += 5 * 24 * HOUR;                             // 5 days and 4 hours ahead: it plays Day #16
  recordHand(store, 16, "easy");
  await sync.sync();
  assert.ok(bridge.get(QUEUE_KEY)[0].nextAtMs > device.nowMs + 5 * 24 * HOUR);
  device.nowMs = server.nowMs;                               // set right, still Day #10
  await sync.sync();
  assert.equal(server.inserts().length, 1, "Day #16 has not come: no request");
  server.nowMs = dayStart(16) + 1000;
  device.nowMs = server.nowMs;
  await sync.sync();
  assert.equal(server.db.daily_runs.length, 1, "sent on the day, not 5 days later");
  assert.deepEqual(bridge.get(QUEUE_KEY), []);
});

test("2.8.1 queue: today's results still go up beside a held one; every other refusal is dropped as before", async () => {
  const { store, sync, server, bridge, logs } = fastClock();
  recordHand(store, 11, "easy");
  recordHand(store, 10, "easy");
  await sync.sync();
  assert.deepEqual(server.runs().map((r) => r.replace(/^\S+ /, "")), ["2026-12-30 easy"]);
  assert.deepEqual(bridge.get(QUEUE_KEY).map((job) => job.id), ["run:11:easy", "tel:11:easy"]);

  sync.submit(recordHand(store, 9, "hard"));
  await sync.sync();
  server.failInsert.push([400, { code: "23514", message: "base score 990 does not match 3 errors on easy" }]);
  sync.submit(recordHand(store, 8, "hard"));
  await sync.sync();
  assert.equal(logs.filter((l) => l.event === "cloud-job-dropped").length, 1);
  assert.deepEqual(bridge.get(QUEUE_KEY).map((job) => job.id), ["run:11:easy", "tel:11:easy"]);
});

test("2.8.1 queue: only the server's own date refusal of a day since the launch counts as 'too early'", () => {
  const refusal = (date, over = {}) => new CloudError(`puzzle_date ${date} is outside the played days`,
    { kind: "rejected", status: 400, code: "23514", ...over });
  assert.equal(isFutureDateRefusal(refusal("2026-12-31"), { puzzle_date: "2026-12-31" }), true);
  assert.equal(isFutureDateRefusal(refusal("2026-12-20"), { puzzle_date: "2026-12-20" }), false, "before the launch: final");
  assert.equal(isFutureDateRefusal(refusal("2026-12-31"), { puzzle_date: "2026-12-30" }), false, "not this row");
  assert.equal(isFutureDateRefusal(refusal("2026-12-31", { kind: "server" }), { puzzle_date: "2026-12-31" }), false);
  assert.equal(isFutureDateRefusal(new CloudError("check", { kind: "rejected" }), { puzzle_date: "2026-12-31" }), false);
  assert.equal(isFutureDateRefusal(null, { puzzle_date: "2026-12-31" }), false);

  const midnight = Date.parse("2026-12-31T00:00:00Z");
  assert.equal(earlyWaitMs("2026-12-31", midnight - HOUR, 1), HOUR + 60_000);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 60].map((n) => earlyWaitMs("2026-12-31", null, n) / 60_000), [15, 30, 60, 120, 240, 360, 360]);
  assert.equal(earlyWaitMs("2026-12-31", midnight + 1000, 1), EARLY_RETRY_BASE_MS, "a contradicting clock never makes a tight loop");
});

test("2.8.1 queue: a clock a year ahead does not overflow the retry timer (setTimeout would fire at once)", async () => {
  const { store, sync, device, timers } = fastClock();
  device.nowMs = dayStart(400);
  recordHand(store, 400, "easy");
  await sync.sync();
  assert.equal(timers.at(-1), TIMER_MAX_MS);
  assert.ok(TIMER_MAX_MS < 2 ** 31);
});

test("2.8.1 SQL contract: every version of the date rule raises the message the client recognises", () => {
  let found = 0;
  for (const file of ["001_phase_4c", "002_phase_4b5c_blind_lock", "006_security_hardening"]) {
    const sql = read(`supabase/migrations/${file}.sql`);
    const rules = sql.match(/new\.puzzle_date > sixup_private\.utc_today\(\) then\s+raise exception '([^']*)', new\.puzzle_date using errcode = '23514'/g) ?? [];
    for (const rule of rules) assert.ok(rule.includes("'puzzle_date % is outside the played days'"), file);
    found += rules.length;
    assert.equal(rules.length, (sql.match(/new\.puzzle_date > sixup_private\.utc_today\(\)/g) ?? []).length, file);
  }
  assert.equal(found, 5, "check_run() in 001, 002 and 006, the telemetry trigger in 001 and 002");
});
