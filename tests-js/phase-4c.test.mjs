// SixUp 4C-1 tests — the optional Supabase cloud: configuration (off without a URL / anon key, secret keys refused),
// the OAuth return (PKCE code, implicit tokens, identity_already_exists), the fetch-only client (guest sign-in,
// refresh, PKCE challenge, identity linking, PostgREST headers), the localStore bridge and the sync (rows built from
// real v2 hands with server-identical scores, the offline queue, the first-login import of local v2 results, owners
// after a sign-out, the pull into the history, rejected jobs, moving a guest to an existing Google account), the
// leaderboard helpers / drawer / Settings account block (EN + TR) and the SQL migration's guarantees.
// No network: every request goes to an in-memory fake Supabase.
// Run: node --test "tests-js/**/*.test.mjs"

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  applyScoringV2, createGameState, EPOCH_UTC, getUtcDateString, lockSlot, multiplierPct, recomputeRecordScore,
  selectDailyPuzzleSpec, swapSlots, TOOL_TAX_PCT, useGameTool,
} from "../src/engine/index.js";
import { createDayPuzzles } from "../src/data/loader.js";
import EN from "../src/i18n/en.js";
import TR from "../src/i18n/tr.js";
import { i18n } from "../src/i18n/index.js";
import { cleanHistoryEntry, createLocalStore, createMemoryStorage, summarizeFinishedState } from "../src/storage/localStore.js";
import { isIdentityTaken, pageCloudConfig, resolveCloudConfig, takeAuthCallback } from "../src/cloud/config.js";
import {
  base64Url, CloudError, createPkcePair, createSupabaseClient, PKCE_KEY, SESSION_KEY, slimUser,
} from "../src/cloud/supabaseClient.js";
import {
  LEADERBOARD_KINDS, leaderboardRequest, leaderboardWindow, normalizeLeaderboard, splitLeaderboard,
} from "../src/cloud/leaderboard.js";
import {
  createCloudSync, isCloudEntry, MAX_SERVER_TRIES, OWNERS_KEY, QUEUE_KEY, retryDelayMs, toDailyRunRow, toTelemetryRow,
  validateDisplayName,
} from "../src/cloud/sync.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const T0 = 1_800_000_000_000;
const manifest = JSON.parse(readFileSync(join(ROOT, "data", "manifest.json"), "utf8"));
const categories = new Map(manifest.categories.map((c) => [c.id, JSON.parse(readFileSync(join(ROOT, c.file), "utf8"))]));
const dayPuzzles = (day) => {
  const spec = selectDailyPuzzleSpec(manifest, day);
  return createDayPuzzles({ spec, category: categories.get(spec.categoryId) });
};
const SQL = readFileSync(join(ROOT, "supabase", "migrations", "001_phase_4c.sql"), "utf8");
const URL_OK = "https://abcdefghijklmnop.supabase.co";
const jwt = (payload) => `${base64Url(Buffer.from('{"alg":"HS256","typ":"JWT"}'))}.${base64Url(Buffer.from(JSON.stringify(payload)))}.sig`;
const ANON = jwt({ role: "anon", iss: "supabase" });

// ---------------------------------------------------------------------------------------------------------------
// Real v2 hands → clean history entries (as main.js records them)
// ---------------------------------------------------------------------------------------------------------------
/** A finished v2 hand: perfect, optionally with tools, or with `errors` wrong locks first. */
function playHand(day, level, { tools = 0, wrong = 0 } = {}) {
  const puzzle = dayPuzzles(day).puzzleFor(level);
  let state = createGameState(puzzle, { startedAtMs: T0, mode: "daily" });
  if (tools >= 1) state = useGameTool(state, { type: "compare", targets: [puzzle.solutionIds[0], puzzle.solutionIds[1]] }, T0 + 1000).state;
  if (tools >= 2) {
    const type = { easy: "exact", medium: "approx", hard: "range" }[level];
    state = useGameTool(state, { type, targets: [puzzle.solutionIds[2]] }, T0 + 2000).state;
  }
  // put the solution in place, then (optionally) break shields by locking a wrong card first
  for (let i = 0; i < 6; i += 1) {
    const at = state.slots.findIndex((s) => s.cardId === puzzle.solutionIds[i]);
    if (at !== i) state = swapSlots(state, i, at);
  }
  for (let w = 0; w < wrong && state.status === "playing"; w += 1) {
    state = swapSlots(state, 0, 5);
    state = lockSlot(state, 0, T0 + 5000).state;
    if (state.status === "playing" && state.slots[0].lockState === "unlocked") state = swapSlots(state, 0, 5);
  }
  while (state.status === "playing") {
    state = lockSlot(state, state.slots.findIndex((s) => s.lockState === "unlocked"), T0 + 8000).state;
  }
  return { puzzle, state };
}

/** main.js resultEntry() of a finished hand. */
function resultEntry(day, puzzle, state) {
  const summary = summarizeFinishedState(state);
  return {
    dayNumber: day, categoryId: puzzle.categoryId, title: puzzle.title, score: state.result.score.total,
    shieldIntact: state.shieldIntact, correctCount: state.result.correctCount, elapsedMs: state.result.elapsedMs,
    finishedAtMs: state.finishedAtMs, difficulty: puzzle.difficulty, multiplier: puzzle.multiplier,
    difficultyStars: puzzle.difficultyStars, bonusThreshold: state.result.bonusThreshold,
    ...Object.fromEntries(["scoringVersion", "errors", "shieldsBroken", "kBeforeFirstError", "errorLog", "toolsUsed",
      "toolTaxPct", "effBeforeTax", "secondShieldRuleApplied", "approxShown", "rangeShown", "snapshotAtError2", "mV1",
      "shadowScoreV1"].map((k) => [k, summary[k]])),
  };
}

function recordHand(store, day, level, options) {
  const { puzzle, state } = playHand(day, level, options);
  assert.equal(store.recordDailyResult(resultEntry(day, puzzle, state)), true);
  return store.getHistoryEntry(day, level);
}

// ---------------------------------------------------------------------------------------------------------------
// A fake Supabase (GoTrue + PostgREST) in memory
// ---------------------------------------------------------------------------------------------------------------
function fakeSupabase() {
  const server = {
    calls: [], offline: false, failNext: [], users: new Map(), tokens: new Map(), refresh: new Map(),
    db: { daily_runs: [], telemetry_v2: [], profiles: [] }, rpcRows: [], challenge: null, googleUser: null, n: 0,
  };
  const respond = (status, json) => ({ ok: status < 400, status,
                                       text: async () => (json === undefined ? "" : JSON.stringify(json)) });
  const issue = (user) => {
    server.n += 1;
    const access = `at-${server.n}`;
    const refresh = `rt-${server.n}`;
    server.tokens.set(access, user.id);
    server.refresh.set(refresh, user.id);
    return { access_token: access, refresh_token: refresh, expires_in: 3600, token_type: "bearer", user };
  };
  server.fetch = async (href, init = {}) => {
    const url = new URL(href);
    const body = init.body ? JSON.parse(init.body) : undefined;
    server.calls.push({ path: url.pathname, query: url.search, method: init.method ?? "GET", headers: init.headers, body });
    if (server.offline) throw new TypeError("Failed to fetch");
    if (server.failNext.length) {
      const fail = server.failNext.shift();
      return respond(fail.status, fail.json ?? { message: "fail", code: fail.code ?? "" });
    }
    assert.equal(init.headers.apikey, ANON, "every request carries the anon key");
    const token = String(init.headers.Authorization ?? "").replace(/^Bearer /, "");
    const uid = server.tokens.get(token) ?? null;
    const path = url.pathname;
    if (path === "/auth/v1/signup") {
      const user = { id: `guest-${server.users.size + 1}`, is_anonymous: true, identities: [] };
      server.users.set(user.id, user);
      return respond(200, issue(user));
    }
    if (path === "/auth/v1/token") {
      if (url.searchParams.get("grant_type") === "refresh_token") {
        const owner = server.refresh.get(body.refresh_token);
        if (!owner) return respond(400, { error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" });
        server.refresh.delete(body.refresh_token);
        return respond(200, issue(server.users.get(owner)));
      }
      const challenge = base64Url(createHash("sha256").update(body.code_verifier).digest());
      if (body.auth_code !== "good-code" || challenge !== server.challenge) return respond(400, { msg: "bad code" });
      return respond(200, issue(server.googleUser));
    }
    if (path === "/auth/v1/user/identities/authorize") {
      if (!uid) return respond(401, { msg: "no user" });
      server.challenge = url.searchParams.get("code_challenge");
      return respond(200, { url: "https://accounts.example.test/o/oauth2?x=1" });
    }
    if (path === "/auth/v1/user") return uid ? respond(200, server.users.get(uid)) : respond(401, { msg: "no user" });
    if (path === "/auth/v1/logout") return respond(204);
    const table = path.replace(/^\/rest\/v1\//, "");
    if (table.startsWith("rpc/")) return respond(200, server.rpcRows);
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
    return respond(200, rows.filter(own).map((row) => (table === "daily_runs" ? { puzzle_date: row.puzzle_date, record_json: row.record_json }
      : { display_name: row.display_name ?? null, locale: row.locale, theme: row.theme })));
  };
  return server;
}

function setup({ storage = createMemoryStorage(), server = fakeSupabase(), online = () => true, now } = {}) {
  const store = createLocalStore(storage);
  const bridge = store.cloudStorage();
  const client = createSupabaseClient({ url: URL_OK, anonKey: ANON, fetchFn: server.fetch, storage: bridge, now });
  const logs = [];
  const sync = createCloudSync({
    client, store, storage: bridge, isOnline: online, log: (level, event, detail) => logs.push({ level, event, detail }),
    redirectUrl: () => "https://nexxus61.github.io/SixUp/",
    preferences: () => ({ locale: "tr", theme: "dark" }),
    setTimer: () => 1, clearTimer: () => {},
  });
  return { storage, store, bridge, client, sync, server, logs };
}

// ---------------------------------------------------------------------------------------------------------------
// 1. Configuration and the OAuth return
// ---------------------------------------------------------------------------------------------------------------
test("4C-1 config: off without a URL and anon key; https only (http for localhost); secret keys refused", () => {
  assert.deepEqual(resolveCloudConfig(null), { enabled: false, reason: "not-configured" });
  assert.deepEqual(resolveCloudConfig({ url: URL_OK, anonKey: "" }), { enabled: false, reason: "not-configured" });
  assert.deepEqual(resolveCloudConfig({ url: `${URL_OK}//`, anonKey: ANON }), { enabled: true, url: URL_OK, anonKey: ANON });
  assert.equal(resolveCloudConfig({ url: "http://abc.supabase.co", anonKey: ANON }).reason, "bad-url");
  assert.equal(resolveCloudConfig({ url: "http://localhost:54321", anonKey: ANON }).enabled, true);
  assert.equal(resolveCloudConfig({ url: "not a url", anonKey: ANON }).reason, "bad-url");
  assert.equal(resolveCloudConfig({ url: `${URL_OK}?x=1`, anonKey: ANON }).reason, "bad-url");
  assert.equal(resolveCloudConfig({ url: URL_OK, anonKey: jwt({ role: "service_role" }) }).reason, "secret-key");
  assert.equal(resolveCloudConfig({ url: URL_OK, anonKey: "sb_secret_abcdefghijkl" }).reason, "secret-key");
  assert.equal(resolveCloudConfig({ url: URL_OK, anonKey: "sb_publishable_abcdefghijkl" }).enabled, true);
  assert.equal(resolveCloudConfig({ url: URL_OK, anonKey: "hello" }).reason, "bad-key");
  assert.equal(pageCloudConfig({ SIXUP_SUPABASE: { url: URL_OK, anonKey: ANON } }).enabled, true, "window override");
});

test("4C-1 OAuth return: PKCE code, implicit tokens and errors leave the URL; ?day= and other params stay", () => {
  assert.equal(takeAuthCallback("https://x.test/SixUp/?day=5"), null);
  const code = takeAuthCallback("https://x.test/SixUp/?day=5&code=abc-123");
  assert.deepEqual(code.callback, { kind: "code", code: "abc-123" });
  assert.equal(code.cleanUrl, "https://x.test/SixUp/?day=5");
  const tokens = takeAuthCallback("https://x.test/SixUp/#access_token=AT&refresh_token=RT&expires_in=3600&token_type=bearer&type=signup");
  assert.equal(tokens.callback.kind, "tokens");
  assert.equal(tokens.callback.accessToken, "AT");
  assert.equal(tokens.callback.expiresIn, 3600);
  assert.equal(tokens.cleanUrl, "https://x.test/SixUp/");
  const taken = takeAuthCallback("https://x.test/SixUp/?error=server_error&error_code=identity_already_exists&error_description=Identity+is+already+linked+to+another+user");
  assert.equal(taken.callback.kind, "error");
  assert.equal(isIdentityTaken(taken.callback), true);
  assert.equal(taken.cleanUrl, "https://x.test/SixUp/");
  assert.equal(isIdentityTaken({ kind: "error", code: "", description: "Identity is already linked to another user" }), true);
  assert.equal(isIdentityTaken({ kind: "error", code: "access_denied", description: "User denied" }), false);
});

// ---------------------------------------------------------------------------------------------------------------
// 2. The client
// ---------------------------------------------------------------------------------------------------------------
test("4C-1 client: guest sign-in, stored session (no tokens elsewhere), refresh before expiry and after a 401", async () => {
  let clock = T0;
  const { client, server, bridge, storage } = setup({ now: () => clock });
  assert.equal(client.getSession(), null);
  const session = await client.signInAnonymously();
  assert.equal(session.user.id, "guest-1");
  assert.equal(session.user.anonymous, true);
  assert.deepEqual(server.calls[0].body, { data: {} });
  assert.equal(server.calls[0].headers.Authorization, `Bearer ${ANON}`, "signed out: the anon key");
  assert.deepEqual(bridge.get(SESSION_KEY).user, { id: "guest-1", anonymous: true, email: null, providers: [] });
  assert.ok(storage.getItem("sixup:v1:cloud:session").includes("at-1"));

  await client.select("daily_runs", "select=record_json");
  assert.equal(server.calls.at(-1).headers.Authorization, "Bearer at-1");
  clock += 3590 * 1000;                                    // inside the 60 s margin → refresh first
  await client.select("daily_runs", "select=record_json");
  assert.deepEqual(server.calls.slice(-2).map((c) => c.path), ["/auth/v1/token", "/rest/v1/daily_runs"]);
  assert.equal(server.calls.at(-1).headers.Authorization, "Bearer at-2");
  server.failNext.push({ status: 401 });                   // a revoked access token: refresh once, retry once
  await client.select("daily_runs", "select=record_json");
  assert.equal(server.calls.at(-1).headers.Authorization, "Bearer at-3");
  // an invalid refresh token ends the session
  server.refresh.clear();
  server.failNext.push({ status: 401 });
  await assert.rejects(client.select("daily_runs", "x=1"), (e) => e instanceof CloudError && e.kind === "rejected");
  assert.equal(client.getSession(), null);
  assert.equal(bridge.get(SESSION_KEY), null);
});

test("4C-1 client: errors are typed — offline is 'network', 4xx 'rejected', 5xx / 429 'server'", async () => {
  const { client, server } = setup();
  server.offline = true;
  await assert.rejects(client.rpc("get_leaderboard_daily", {}), (e) => e.kind === "network");
  server.offline = false;
  server.failNext.push({ status: 400, json: { code: "23514", message: "check" } });
  await assert.rejects(client.rpc("x", {}), (e) => e.kind === "rejected" && e.code === "23514" && e.status === 400);
  server.failNext.push({ status: 503 });
  await assert.rejects(client.rpc("x", {}), (e) => e.kind === "server");
  server.failNext.push({ status: 429 });
  await assert.rejects(client.rpc("x", {}), (e) => e.kind === "server");
  await assert.rejects(client.insert("daily_runs", []), (e) => e.kind === "auth", "writes need a session");
});

test("4C-1 client: PKCE (S256), Google sign-in URL, identity linking with skip_http_redirect and the code exchange", async () => {
  const pair = await createPkcePair();
  assert.match(pair.verifier, /^[A-Za-z0-9_-]{64}$/);
  assert.equal(pair.challenge, base64Url(createHash("sha256").update(pair.verifier).digest()));

  const { client, server, bridge } = setup();
  const signin = new URL(await client.signInWithOAuthUrl({ provider: "google", redirectTo: "https://nexxus61.github.io/SixUp/" }));
  assert.equal(`${signin.origin}${signin.pathname}`, `${URL_OK}/auth/v1/authorize`);
  assert.equal(signin.searchParams.get("provider"), "google");
  assert.equal(signin.searchParams.get("redirect_to"), "https://nexxus61.github.io/SixUp/");
  assert.equal(signin.searchParams.get("code_challenge_method"), "s256");
  assert.equal(signin.searchParams.get("code_challenge"),
    base64Url(createHash("sha256").update(bridge.get(PKCE_KEY).verifier).digest()));
  assert.deepEqual(client.pendingPkce(), { mode: "signin" });

  await client.signInAnonymously();
  const link = await client.linkIdentityUrl({ provider: "google", redirectTo: "https://nexxus61.github.io/SixUp/" });
  assert.equal(link, "https://accounts.example.test/o/oauth2?x=1");
  const call = server.calls.at(-1);
  assert.equal(call.method, "GET");
  assert.equal(call.headers.Authorization, "Bearer at-1");
  assert.equal(new URLSearchParams(call.query).get("skip_http_redirect"), "true");
  assert.deepEqual(client.pendingPkce(), { mode: "link" });

  server.googleUser = { id: "guest-1", is_anonymous: false, email: "player@example.test", identities: [{ provider: "google" }] };
  const session = await client.exchangeCode("good-code");
  assert.deepEqual(session.user, { id: "guest-1", anonymous: false, email: "player@example.test", providers: ["google"] });
  assert.equal(bridge.get(PKCE_KEY), null, "the verifier is used once");
  await assert.rejects(client.exchangeCode("good-code"), (e) => e.kind === "rejected");
});

test("4C-1 client: PostgREST headers — ignore-duplicates for runs, merge for profiles, RPC with the anon key when signed out", async () => {
  const { client, server } = setup();
  await client.rpc("get_leaderboard_daily", { p_date: "2026-12-20", p_limit: 50 });
  assert.equal(server.calls[0].path, "/rest/v1/rpc/get_leaderboard_daily");
  assert.equal(server.calls[0].headers.Authorization, `Bearer ${ANON}`);
  await client.signInAnonymously();
  await client.insert("daily_runs", [], { onConflict: "user_id,puzzle_date,mode", ignoreDuplicates: true });
  const insert = server.calls.at(-1);
  assert.equal(insert.headers.Prefer, "return=minimal,resolution=ignore-duplicates");
  assert.equal(new URLSearchParams(insert.query).get("on_conflict"), "user_id,puzzle_date,mode");
  await client.insert("profiles", [], { onConflict: "id", merge: true });
  assert.equal(server.calls.at(-1).headers.Prefer, "return=minimal,resolution=merge-duplicates");
  assert.deepEqual(slimUser({ id: "u", app_metadata: { providers: ["google"] }, is_anonymous: false }),
    { id: "u", anonymous: false, email: null, providers: ["google"] });
});

// ---------------------------------------------------------------------------------------------------------------
// 3. Rows built from real v2 hands
// ---------------------------------------------------------------------------------------------------------------
test("4C-1 rows: daily_runs / telemetry_v2 of real v2 hands carry the engine's scores (server formula = applyScoringV2)", () => {
  const store = createLocalStore(createMemoryStorage());
  const cases = [["easy", { tools: 1 }], ["medium", { tools: 2, wrong: 2 }], ["hard", { wrong: 2 }], ["hard", { tools: 2 }]];
  for (const [index, [level, options]] of cases.entries()) {
    const day = 3 + index;
    const entry = recordHand(store, day, level, options);
    assert.ok(isCloudEntry(entry), level);
    const run = toDailyRunRow(entry);
    assert.equal(run.puzzle_date, getUtcDateString(day));
    assert.equal(run.mode, level);
    assert.equal(run.scoring_version, 2);
    assert.equal(run.final_score, recomputeRecordScore(entry).finalScore);
    assert.equal(run.tool_tax_pct % TOOL_TAX_PCT[level], 0);
    assert.ok(run.tools_count >= run.tool_tax_pct / TOOL_TAX_PCT[level], "taxed tools ≤ tools (the server checks it too)");
    assert.equal(run.record_json.dayNumber, day, "the server checks the record's day and level");
    assert.equal(run.record_json.difficulty, level);
    const tel = toTelemetryRow(entry);
    assert.equal(tel.won, entry.errors <= { easy: 2, medium: 2, hard: 1 }[level]);
    assert.equal(tel.shields_broken, entry.shieldsBroken);
    assert.equal(tel.tax_free_final_v2, applyScoringV2({ baseScore: entry.baseScore, errors: entry.errors, taxedTools: 0 },
      level, multiplierPct(entry.maxMultiplier)).final);
    assert.equal(tel.shadow_score_v1, entry.shadowScoreV1);
    assert.equal(tel.base_score, entry.baseScore);
    assert.deepEqual(tel.tools_used, entry.toolsUsed);
    if (entry.errors >= 2) assert.ok(tel.snapshot_at_error2, "snapshot at the 2nd error");
  }
  const entries = store.getHistory();
  assert.ok(entries.some((e) => e.toolTaxPct > 0) && entries.some((e) => e.errors >= 2), "the cases cover tools and errors");
  // v1 and classic games never go up
  assert.equal(isCloudEntry({ ...entries[0], scoringVersion: undefined }), false);
  assert.equal(isCloudEntry({ ...entries[0], difficulty: null }), false);
  assert.throws(() => toDailyRunRow({ dayNumber: 1 }), RangeError);
});

test("4C-1 nickname: 2–20 letters / digits / space _ . ' - (Turkish letters too), spaces collapsed", () => {
  assert.deepEqual(validateDisplayName("  Ayşe   Ğül  "), { ok: true, name: "Ayşe Ğül" });
  assert.deepEqual(validateDisplayName("x"), { ok: false, error: "length" });
  assert.deepEqual(validateDisplayName("a".repeat(21)), { ok: false, error: "length" });
  assert.deepEqual(validateDisplayName("<script>"), { ok: false, error: "chars" });
  assert.deepEqual(validateDisplayName("O'Neil_2.0-x"), { ok: true, name: "O'Neil_2.0-x" });
  assert.deepEqual([1, 2, 3, 6, 20].map(retryDelayMs), [30_000, 60_000, 120_000, 600_000, 600_000]);
});

// ---------------------------------------------------------------------------------------------------------------
// 4. Sync: queue, import, owners, pull
// ---------------------------------------------------------------------------------------------------------------
test("4C-1 sync: nothing to upload → no guest account and no request", async () => {
  const { sync, server } = setup();
  await sync.sync();
  assert.equal(server.calls.length, 0);
  assert.equal(sync.account().signedIn, false);
});

test("4C-1 sync: a hand finished offline waits in the localStorage queue and goes up when the connection is back", async () => {
  let online = false;
  const storage = createMemoryStorage();
  const first = setup({ storage, online: () => online });
  const entry = recordHand(first.store, 4, "hard", { tools: 1 });
  assert.equal(first.sync.submit(entry), true);
  await first.sync.sync();
  assert.equal(first.server.calls.length, 0, "offline: no request");
  assert.equal(first.sync.account().status, "offline");
  assert.equal(first.sync.account().pending, 1, "one result (its run and telemetry jobs count once)");
  assert.deepEqual(first.bridge.get(QUEUE_KEY).map((job) => job.id), ["run:4:hard", "tel:4:hard"]);

  // a reload later, the connection is back: a guest account is created and both rows are sent
  online = true;
  const second = setup({ storage, server: first.server, online: () => online });
  await second.sync.sync();
  const { db } = first.server;
  assert.equal(db.daily_runs.length, 1);
  assert.equal(db.telemetry_v2.length, 1);
  assert.equal(db.daily_runs[0].user_id, "guest-1");
  assert.equal(db.daily_runs[0].final_score, entry.finalScore);
  assert.deepEqual(second.bridge.get(QUEUE_KEY), []);
  assert.deepEqual(second.bridge.get(OWNERS_KEY), { "4:hard": "guest-1" });
  assert.deepEqual(db.profiles, [{ id: "guest-1", locale: "tr", theme: "dark" }], "language and theme in the profile");
  assert.equal(second.sync.account().status, "idle");
  assert.equal(second.sync.account().pending, 0);
});

test("4C-1 sync: the first sign-in imports every local v2 result once; v1 / classic results stay local", async () => {
  const { store, sync, server } = setup();
  recordHand(store, 2, "easy");
  recordHand(store, 3, "medium", { tools: 2 });
  recordHand(store, 3, "hard", { wrong: 1 });
  store.recordDailyResult({ dayNumber: 1, score: 700, shieldIntact: false });                 // classic v1
  store.recordDailyResult({ dayNumber: 1, score: 900, shieldIntact: true, difficulty: "easy", multiplier: 1.2,
                            bonusThreshold: 400 });                                          // v1 level game
  await sync.sync();
  assert.deepEqual(server.db.daily_runs.map((r) => `${r.puzzle_date}:${r.mode}`).sort(),
    ["2026-12-22:easy", "2026-12-23:hard", "2026-12-23:medium"]);
  assert.equal(server.db.telemetry_v2.length, 3);
  const posts = server.calls.filter((c) => c.method === "POST" && c.path.startsWith("/rest/v1/daily_runs")).length;
  await sync.sync();
  assert.equal(server.calls.filter((c) => c.method === "POST" && c.path.startsWith("/rest/v1/daily_runs")).length, posts,
    "nothing is sent twice");
});

test("4C-1 sync: results pulled from the cloud come into the local history (rescored, first result kept)", async () => {
  const server = fakeSupabase();
  const phone = setup({ server });
  const entry = recordHand(phone.store, 5, "medium", { tools: 1 });
  await phone.sync.sync();
  // a new device signs in with the same account (the same tokens here)
  const laptop = setup({ server });
  laptop.bridge.set(SESSION_KEY, phone.bridge.get(SESSION_KEY));
  const fresh = createSupabaseClient({ url: URL_OK, anonKey: ANON, fetchFn: server.fetch, storage: laptop.bridge });
  let historyChanged = 0;
  const laptopSync = createCloudSync({ client: fresh, store: laptop.store, storage: laptop.bridge,
                                       onHistoryChange: () => { historyChanged += 1; },
                                       setTimer: () => 1, clearTimer: () => {} });
  await laptopSync.sync();
  const pulled = laptop.store.getHistoryEntry(5, "medium");
  assert.equal(pulled.finalScore, entry.finalScore);
  assert.equal(pulled.toolTaxPct, entry.toolTaxPct);
  assert.equal(historyChanged, 1);
  assert.deepEqual(laptop.bridge.get(OWNERS_KEY), { "5:medium": "guest-1" });
  // a forged record from the cloud is rescored by the store, never trusted
  server.db.daily_runs.push(
    { user_id: "guest-1", puzzle_date: "2026-12-22", mode: "medium",
      record_json: { ...pulled, dayNumber: 2, finalScore: 99999, effectiveMultiplier: 9 } },
    { user_id: "guest-1", puzzle_date: "2026-12-23", mode: "medium",
      record_json: { ...pulled, dayNumber: 3, multiplier: 9, maxMultiplier: 9 } });
  await laptopSync.sync();
  const forged = laptop.store.getHistoryEntry(2, "medium");
  assert.equal(forged.finalScore, entry.finalScore, "rescored from its own fields");
  assert.equal(forged.effectiveMultiplier, entry.effectiveMultiplier);
  assert.equal(laptop.store.getHistoryEntry(3, "medium"), null, "an impossible multiplier is refused");
  // a pre-launch test row (old #1 = 2026-12-15) and a row whose record names another day never come back
  server.db.daily_runs.push(
    { user_id: "guest-1", puzzle_date: "2026-12-15", mode: "medium", record_json: { ...pulled, dayNumber: 1 } },
    { user_id: "guest-1", puzzle_date: "2026-12-30", mode: "medium", record_json: { ...pulled, dayNumber: 4 } });
  await laptopSync.sync();
  assert.equal(laptop.store.getHistoryEntry(1, "medium"), null, "pre-launch row skipped");
  assert.equal(laptop.store.getHistoryEntry(4, "medium"), null, "date / day mismatch skipped");
  assert.equal(laptop.bridge.get(OWNERS_KEY)["1:medium"], undefined);
});

test("4C-1 sync: a job the server rejects is dropped (logged); a 5xx is retried later, then dropped after the limit", async () => {
  const { store, sync, server, bridge, logs } = setup();
  const entry = recordHand(store, 6, "easy");
  await sync.sync();                                       // guest + upload
  server.failNext.push({ status: 400, json: { code: "23514", message: "check" } });
  bridge.set(OWNERS_KEY, {});
  server.db.daily_runs = [];
  server.db.telemetry_v2 = [];
  sync.submit(entry);
  await sync.sync();
  assert.ok(logs.some((l) => l.event === "cloud-job-dropped" && l.detail.code === "23514"));
  assert.equal(server.db.daily_runs.length, 0, "the rejected run is not retried");
  assert.equal(server.db.telemetry_v2.length, 1);
  assert.deepEqual(bridge.get(QUEUE_KEY), []);

  const day7 = recordHand(store, 7, "hard");
  server.failNext.push({ status: 503 });
  sync.submit(day7);
  await sync.sync();
  const queued = bridge.get(QUEUE_KEY);
  assert.equal(queued.length, 1, "the run waits for its retry");
  assert.equal(queued[0].tries, 1);
  queued[0].tries = MAX_SERVER_TRIES - 1;
  queued[0].nextAtMs = 0;
  bridge.set(QUEUE_KEY, queued);
  server.failNext.push({ status: 503 });
  await sync.sync();
  assert.deepEqual(bridge.get(QUEUE_KEY), [], "dropped after the retry limit");
});

test("4C-1 sync: after a sign-out a new guest never re-uploads the old account's results", async () => {
  const { store, sync, server } = setup();
  recordHand(store, 3, "easy");
  await sync.sync();
  assert.equal(server.db.daily_runs.length, 1);
  await sync.signOut();
  assert.equal(sync.account().signedIn, false);
  const entry = recordHand(store, 4, "easy");
  sync.submit(entry);
  await sync.sync();
  assert.deepEqual(server.db.daily_runs.map((r) => [r.user_id, r.puzzle_date]),
    [["guest-1", "2026-12-23"], ["guest-2", "2026-12-24"]]);
  assert.ok(server.calls.some((c) => c.path === "/auth/v1/logout"));
});

test("4C-1 sync: Google linking keeps the guest id; identity_already_exists moves the guest's results to the Google account", async () => {
  const { store, sync, server, client, bridge } = setup();
  recordHand(store, 2, "medium");
  await sync.sync();
  assert.equal(sync.account().anonymous, true);

  // 1. Sign in with Google as a guest → link (same id)
  const linkUrl = await sync.googleUrl();
  assert.equal(linkUrl, "https://accounts.example.test/o/oauth2?x=1");
  server.googleUser = { id: "guest-1", is_anonymous: false, email: "p@example.test", identities: [{ provider: "google" }] };
  assert.deepEqual(await sync.handleCallback({ kind: "code", code: "good-code" }), { outcome: "linked" });
  await sync.sync();
  assert.deepEqual(sync.account().google, true);
  assert.equal(await sync.googleUrl(), null, "already signed in with Google");

  // 2. Another device: a guest whose Google account already exists elsewhere
  const other = setup({ server });
  recordHand(other.store, 3, "hard");
  await other.sync.sync();
  assert.equal(other.sync.account().anonymous, true);
  const guestId = other.client.getUser().id;
  await other.sync.googleUrl();
  assert.deepEqual(await other.sync.handleCallback({ kind: "error", code: "identity_already_exists", description: "" }),
    { outcome: "identity-taken" });
  const signin = await other.sync.useExistingAccount();
  assert.match(signin, /\/auth\/v1\/authorize\?provider=google/);
  assert.equal(server.db.daily_runs.filter((r) => r.user_id === guestId).length, 0, "the guest's rows are removed");
  assert.equal(other.client.getSession(), null);
  server.challenge = new URL(signin).searchParams.get("code_challenge");
  assert.deepEqual(await other.sync.handleCallback({ kind: "code", code: "good-code" }), { outcome: "signed-in" });
  await other.sync.sync();
  assert.deepEqual(server.db.daily_runs.filter((r) => r.user_id === "guest-1").map((r) => r.puzzle_date).sort(),
    ["2026-12-22", "2026-12-23"], "the Google account now has both devices' results");
  assert.ok(bridge.get(OWNERS_KEY)["2:medium"] === "guest-1");
  assert.equal(client.getUser().anonymous, false);
});

test("4C-1 sync: nickname saved through the profile; leaderboard rows come back clean", async () => {
  const { sync, server } = setup();
  assert.deepEqual(await sync.saveDisplayName("a"), { ok: false, error: "length" });
  assert.deepEqual(await sync.saveDisplayName(" Deniz  K "), { ok: true, name: "Deniz K" });
  assert.deepEqual(server.db.profiles, [{ id: "guest-1", display_name: "Deniz K", locale: "tr", theme: "dark" }]);
  assert.equal(sync.account().displayName, "Deniz K");
  server.rpcRows = [{ rank: 2, display_name: "B", score: 900, is_me: false },
                    { rank: 1, display_name: "Deniz K", score: 1950, is_me: true }];
  assert.deepEqual(await sync.leaderboard("weekly", 6), [
    { rank: 1, name: "Deniz K", score: 1950, isMe: true, isAdmin: false },
    { rank: 2, name: "B", score: 900, isMe: false, isAdmin: false }], "a server without is_admin: no badge");
  const rpc = server.calls.at(-1);
  assert.equal(rpc.path, "/rest/v1/rpc/get_leaderboard_weekly");
  assert.deepEqual(rpc.body, { p_end_date: "2026-12-26", p_limit: 50 });
});

// ---------------------------------------------------------------------------------------------------------------
// 5. Leaderboard helpers, drawer and Settings block
// ---------------------------------------------------------------------------------------------------------------
test("4C-1 leaderboard helpers: RPCs, windows (best 5 of 7, best 20 of 30), clean rows and the own row below the top", () => {
  assert.deepEqual(LEADERBOARD_KINDS, ["daily", "weekly", "monthly"]);
  assert.deepEqual(leaderboardRequest("daily", 6), { name: "get_leaderboard_daily", args: { p_date: "2026-12-26", p_limit: 50 } });
  assert.deepEqual(leaderboardRequest("monthly", 40, 10).args, { p_end_date: "2027-01-29", p_limit: 10 });
  assert.deepEqual(leaderboardWindow("weekly", 20), { fromDay: 14, toDay: 20, days: 7, bestDays: 5 });
  assert.deepEqual(leaderboardWindow("monthly", 6), { fromDay: 1, toDay: 6, days: 30, bestDays: 20 });
  assert.throws(() => leaderboardRequest("yearly", 6), RangeError);
  const rows = normalizeLeaderboard([
    { rank: 1, display_name: "A very very long nickname indeed", score: 100, is_me: false },
    { rank: "x", display_name: "bad", score: 1 }, null,
    { rank: 1, display_name: "  ", score: 100, is_me: true }, { rank: 9, display_name: "Me", score: 5, is_me: true },
  ]);
  assert.deepEqual(rows.map((r) => [r.rank, r.name, r.isMe]),
    [[1, "A very very long nic", false], [1, "Player", true], [9, "Me", false]]);
  const many = Array.from({ length: 4 }, (_, i) => ({ rank: i + 1, name: `P${i}`, score: 10 - i, isMe: i === 3 }));
  const split = splitLeaderboard(many, 3);
  assert.deepEqual([split.top.length, split.meOutside, split.me.name], [3, true, "P3"]);
  assert.equal(splitLeaderboard(many, 4).meOutside, false);
});

/** A tiny DOM for the drawer and the Settings block (no browser). */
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
    setAttribute(name, value) {
      if (name === "hidden") { this.hidden = true; return; }
      this.attributes[name] = String(value);
    }
    getAttribute(name) { return this.attributes[name] ?? null; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this._text = ""; this.children = nodes.filter(Boolean); }
    get childElementCount() { return this.children.filter((c) => c instanceof Element).length; }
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

const fakeDrawer = () => {
  const drawer = { body: null, opened: 0, setContent: (...nodes) => { drawer.body = nodes[0]; }, open: () => { drawer.opened += 1; } };
  return drawer;
};
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

test("4C-1 leaderboard drawer: three tabs, highlighted own row after a gap, empty / error states, EN + TR", async () => {
  const restore = installFakeDom();
  try {
    const { openLeaderboard, leaderboardWindowText } = await import("../src/ui/leaderboardDrawer.js");
    const calls = [];
    let fail = false;
    const rows = Array.from({ length: 50 }, (_, i) => ({ rank: i + 1, name: `P${i + 1}`, score: 3000 - i, isMe: false }));
    const cloud = { leaderboard: async (kind, day) => {
      calls.push([kind, day]);
      if (fail) throw Object.assign(new Error("x"), { kind: "network" });
      if (kind === "monthly") return [];
      return kind === "daily" ? [...rows, { rank: 61, name: "Me", score: 1500, isMe: true }] : rows.slice(0, 3);
    } };
    const drawer = fakeDrawer();
    const view = openLeaderboard({ drawer, cloud, today: 6 });
    await flush();
    const root = drawer.body;
    const tabs = root.all((el) => el.attributes.role === "tab");
    assert.deepEqual(tabs.map((t) => t.textContent), ["DailyToday", "WeeklyBest 5 days", "MonthlyBest 20 days"]);
    assert.equal(tabs[0].getAttribute("aria-selected"), "true");
    const list = root.all((el) => el.tagName === "LI");
    assert.equal(list.length, 52, "50 rows, a gap, the own row");
    const me = list.at(-1);
    assert.ok(me.classList.contains("is-me"));
    assert.equal(me.getAttribute("aria-current"), "true");
    assert.match(me.textContent, /^61MeYou1,500$/);
    assert.equal(root.byId("lb-me").textContent, "Your rank: #61 · 1,500 pts · Set your nickname in Settings.");
    assert.equal(root.byId("lb-window").textContent, "Day #6 · Dec 26 · your best level counts");

    await tabs[2].dispatch("click");
    await flush();
    assert.equal(view.current(), "monthly");
    assert.equal(root.byId("lb-panel").textContent, "No scores in this period yet.");
    assert.equal(leaderboardWindowText("monthly", 40), "Dec 31 – Jan 29 · your best 20 days added up");
    fail = true;
    await tabs[1].dispatch("click");
    await flush();
    assert.match(root.byId("lb-panel").textContent, /Couldn't load the leaderboard/);
    fail = false;
    await root.byId("lb-retry").dispatch("click");
    await flush();
    assert.equal(root.all((el) => el.tagName === "LI").length, 3);
    assert.equal(root.byId("lb-me").textContent, "Finish today's puzzle to get on the board.");
    await tabs[0].dispatch("click");
    assert.deepEqual(calls.map((c) => c[0]), ["daily", "monthly", "weekly", "weekly"], "a tab loads once per opening");

    await i18n.setLanguage("tr", { save: false });
    try {
      const trDrawer = fakeDrawer();
      openLeaderboard({ drawer: trDrawer, cloud, today: 6 });
      await flush();
      const trTabs = trDrawer.body.all((el) => el.attributes.role === "tab");
      assert.deepEqual(trTabs.map((t) => t.textContent), ["GünlükBugün", "HaftalıkEn iyi 5 gün", "AylıkEn iyi 20 gün"]);
      assert.equal(trDrawer.body.byId("lb-window").textContent, "Gün #6 · 26 Ara · en iyi seviyen sayılır");
      assert.match(trDrawer.body.byId("lb-me").textContent, /^Sıran: #61 · 1\.500 puan/);
      const named = fakeDrawer();
      openLeaderboard({ drawer: named, cloud, today: 6, nameHint: false });
      await flush();
      assert.equal(named.body.byId("lb-me").textContent, "Sıran: #61 · 1.500 puan", "no hint once a nickname is set");
    } finally {
      await i18n.setLanguage("en", { save: false });
    }
  } finally {
    restore();
  }
});

test("4C-1 Settings account block: guest → Google button; Google → Sign Out; nickname errors in the active language", async () => {
  const restore = installFakeDom();
  try {
    const { renderAccountSection, syncStatusText, accountStatusText } = await import("../src/ui/accountSection.js");
    let account = { signedIn: true, anonymous: true, email: null, google: false, displayName: null, status: "idle", pending: 0 };
    const saved = [];
    const cloud = {
      account: () => account,
      saveDisplayName: async (name) => (saved.push(name), name.length < 2 ? { ok: false, error: "length" } : { ok: true, name }),
    };
    const actions = [];
    const toasts = [];
    const view = renderAccountSection({ cloud, onGoogle: async () => actions.push("google"),
                                        onSignOut: async () => actions.push("signout"),
                                        toast: (text) => toasts.push(text), log: () => {} });
    const el = view.el;
    assert.equal(el.byId("account-status").textContent, "Playing as a guest. Your daily scores go to the leaderboard.");
    assert.equal(el.byId("account-google").hidden, false);
    assert.equal(el.byId("account-signout").hidden, true);
    await el.byId("account-google").dispatch("click");
    assert.deepEqual(actions, ["google"]);

    const input = el.byId("account-nickname");
    input.value = "x";
    const form = el.byId("account-nickname-form");
    await form.dispatch("submit");
    assert.equal(el.byId("account-nickname-error").textContent, "Use 2 to 20 characters.");
    assert.equal(input.getAttribute("aria-invalid"), "true");
    input.value = "Deniz";
    await form.dispatch("submit");
    assert.deepEqual(toasts, ["Nickname saved"]);

    account = { ...account, anonymous: false, email: "p@example.test", google: true, pending: 2, status: "offline" };
    view.refresh();
    assert.equal(el.byId("account-status").textContent, "Signed in with Google · p@example.test");
    assert.equal(el.byId("account-google").hidden, true);
    assert.equal(el.byId("account-signout").hidden, false);
    assert.equal(el.byId("account-sync").textContent, "Offline · 2 scores waiting to sync");
    await el.byId("account-signout").dispatch("click");
    assert.deepEqual(actions, ["google", "signout"]);

    assert.equal(accountStatusText(null), "Connecting…");
    assert.equal(syncStatusText({ signedIn: true, status: "idle", pending: 0 }), "All scores synced");
    await i18n.setLanguage("tr", { save: false });
    try {
      assert.equal(syncStatusText({ signedIn: true, status: "offline", pending: 1 }), "Çevrimdışı · 1 skor eşitlenmeyi bekliyor");
      assert.equal(accountStatusText({ signedIn: false }), TR["account.signedOut"]);
    } finally {
      await i18n.setLanguage("en", { save: false });
    }
  } finally {
    restore();
  }
});

test("4C-1 texts: every new key exists in English and Turkish with the same placeholders", () => {
  const keys = Object.keys(EN).filter((k) => /^(lb\.|account\.|settings\.account|nav\.leaderboard)/.test(k));
  assert.ok(keys.length >= 40);
  for (const key of keys) {
    assert.equal(typeof TR[key], "string", key);
    const holes = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
    assert.equal(holes(TR[key]), holes(EN[key]), key);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// 6. The SQL migration
// ---------------------------------------------------------------------------------------------------------------
test("4C-1 SQL: tables, RLS on every table, own-row policies only, no public table access", () => {
  for (const table of ["profiles", "daily_runs", "telemetry_v2"]) {
    assert.match(SQL, new RegExp(`create table if not exists public\\.${table} \\(`), table);
    assert.match(SQL, new RegExp(`alter table public\\.${table} enable row level security;`), table);
  }
  assert.match(SQL, /id uuid primary key references auth\.users \(id\)/);
  assert.match(SQL, /locale text not null default 'en'/);
  assert.match(SQL, /theme text not null default 'dark'/);
  assert.match(SQL, /mode text not null check \(mode in \('easy', 'medium', 'hard'\)\)/);
  assert.match(SQL, /effective_multiplier numeric\(6,2\)/);
  assert.match(SQL, /record_json jsonb/);
  assert.equal((SQL.match(/unique \(user_id, puzzle_date, mode\)/g) ?? []).length, 2);
  for (const column of ["won boolean", "k_before_first_error int", "snapshot_at_error2 jsonb", "m_v1 numeric(6,2)",
                        "shadow_score_v1 int", "tax_free_final_v2 int", "tools_used jsonb", "approx_shown jsonb",
                        "range_shown jsonb"]) assert.ok(SQL.includes(column), column);
  const policies = [...SQL.matchAll(/create policy (\w+) on public\.(\w+) for (\w+) to (\w+)\s+(using|with check) \(([^;]+)\);/g)];
  assert.equal(policies.length, 9);
  for (const [, name, , , role, , rule] of policies) {
    assert.equal(role, "authenticated", name);
    assert.match(rule, /^(id|user_id) = \(select auth\.uid\(\)\)/, name);
  }
  assert.doesNotMatch(SQL, /using \(true\)/i);
  assert.doesNotMatch(SQL, /for update to authenticated[\s\S]{0,40}daily_runs|on public\.daily_runs for update/);
  assert.match(SQL, /revoke all on public\.profiles, public\.daily_runs, public\.telemetry_v2 from anon;/);
});

test("4C-1 SQL: server-side v2 scoring uses the locked constants (400, 600, 2 / 2 / 1 shields, 10 / 7 / 4 % tax)", () => {
  assert.match(SQL, /when 'easy' then 10 when 'medium' then 7 when 'hard' then 4/);
  assert.match(SQL, /when 'easy' then 2 when 'medium' then 2 when 'hard' then 1/);
  assert.ok(SQL.includes("p_base > 400"));
  assert.ok(SQL.includes("((v_mpct - 100) * (p_base - 400) + 300)::numeric / 600"));
  assert.ok(SQL.includes("(v_eff * (100 - p_tool_tax_pct) + 50)::numeric / 100"));
  assert.ok(SQL.includes("(p_base * shown_pct + 50)::numeric / 100"));
  assert.ok(SQL.includes(`date '${EPOCH_UTC}'`), "the calendar epoch (launch: 2026-12-21)");
  assert.match(SQL, /new\.final_score := v_score\.final_score;/, "a stored final score is never trusted");
  assert.deepEqual({ ...TOOL_TAX_PCT }, { easy: 10, medium: 7, hard: 4 });
});

test("4C-1 SQL: three SECURITY DEFINER leaderboards (max of the day, best 5 of 7, best 20 of 30) returning only safe fields", () => {
  const fns = { daily: [/coalesce\(p_date, [^)]+\)\),?\s*\n?\s*coalesce\(p_date, [^)]+\)\), 1, p_limit/],
                weekly: [/- 6,/, /, 5, p_limit/], monthly: [/- 29,/, /, 20, p_limit/] };
  for (const [kind, patterns] of Object.entries(fns)) {
    const start = SQL.indexOf(`create or replace function public.get_leaderboard_${kind}(`);
    assert.ok(start > 0, kind);
    const body = SQL.slice(start, SQL.indexOf("$$;", start));
    assert.match(body, /returns table \(rank int, display_name text, score int, is_me boolean\)/, kind);
    assert.match(body, /security definer set search_path = ''/, kind);
    assert.match(body, /p_limit int default 50/, kind);
    for (const pattern of patterns) assert.match(body, pattern, kind);
    assert.match(SQL, new RegExp(`grant execute on function public\\.get_leaderboard_${kind}\\(date, int\\) to anon, authenticated;`));
  }
  assert.ok(SQL.includes("pg_catalog.max(r.final_score) as day_score"), "a day counts with its best level");
  assert.ok(SQL.includes("revoke all on all functions in schema sixup_private from public, anon, authenticated;"));
});
