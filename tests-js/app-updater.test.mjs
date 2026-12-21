// SixUp v2.7.0 tests — unified SemVer version, the Service Worker update lifecycle (sw.js), the update controller
// (src/pwa/updater.js) with a mocked navigator.serviceWorker and a fake clock, the banner / gear dot / Settings control
// (src/ui/appUpdate.js) on a tiny fake DOM, EN + TR texts and the wiring in main.js. No browser and no network.
// Run: node --test "tests-js/**/*.test.mjs"

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import EN from "../src/i18n/en.js";
import TR from "../src/i18n/tr.js";
import { i18n, placeholdersOf } from "../src/i18n/index.js";
import {
  registerServiceWorker, SERVICE_WORKER_OPTIONS, SERVICE_WORKER_URL, serviceWorkerSupported,
} from "../src/pwa.js";
import {
  APPLY_FALLBACK_MS, AUTO_CHECK_INTERVAL_MS, CHECK_TIMEOUT_MS, createUpdater, MIN_CHECK_MS, RESULT_MS,
  shouldShowBanner, SKIP_WAITING_TYPE, STARTUP_CHECK_DELAY_MS, UPDATE_STATUSES,
} from "../src/pwa/updater.js";
import { APP_VERSION } from "../src/version.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const SW = read("sw.js");
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const flush = async (rounds = 8) => { for (let i = 0; i < rounds; i += 1) await Promise.resolve(); };
/** The code of a source file without its comments (the comments may name what the code must never do). */
const codeOf = (source) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// ---------------------------------------------------------------------------------------------------------------
// 1. One version everywhere: src/version.js = sw.js, SemVer, cache sixup-v<version>
// ---------------------------------------------------------------------------------------------------------------
test("version: src/version.js and sw.js carry the same SemVer APP_VERSION (2.7.0 or later)", () => {
  assert.match(APP_VERSION, SEMVER);
  const sw = /^const APP_VERSION = "([^"]+)";$/m.exec(SW);
  assert.ok(sw, "sw.js defines const APP_VERSION at the top level");
  assert.equal(sw[1], APP_VERSION, "bump src/version.js and sw.js together");
  assert.equal(/^export const APP_VERSION = "([^"]+)";$/m.exec(read("src/version.js"))[1], APP_VERSION);
  const [major, minor] = APP_VERSION.split(".").map(Number);
  assert.ok(major > 2 || (major === 2 && minor >= 7), "the SemVer line starts at 2.7.0");
  // the constant comes first in sw.js (before anything uses it) and the cache is named after it
  assert.ok(SW.indexOf('const APP_VERSION = "') < SW.indexOf("const CACHE_NAME"));
  assert.match(SW, /^const CACHE_PREFIX = "sixup-";$/m);
  assert.match(SW, /^const CACHE_NAME = `\$\{CACHE_PREFIX\}v\$\{APP_VERSION\}`;$/m);
  assert.doesNotMatch(SW, /CACHE_VERSION/, "the old numeric cache version is gone");
});

test("version: sw.js stays a classic script (no ES module syntax, never registered as type: module)", () => {
  assert.doesNotMatch(SW, /^\s*(?:import|export)\s/m);
  assert.doesNotMatch(SW, /importScripts\s*\(/);
  assert.doesNotMatch(codeOf(read("src/pwa.js")), /type:\s*["']module["']/);
  assert.equal(SERVICE_WORKER_URL, "./sw.js");
  assert.deepEqual({ ...SERVICE_WORKER_OPTIONS }, { scope: "./", updateViaCache: "none" });
  assert.ok(Object.isFrozen(SERVICE_WORKER_OPTIONS));
});

test("version: Settings, the diagnostic snapshot and bug reports read the one APP_VERSION", () => {
  assert.match(read("src/ui/settingsDrawer.js"), /import \{ APP_VERSION \} from "\.\.\/version\.js";/);
  assert.match(read("src/ui/settingsDrawer.js"), /text: `SixUp v\$\{APP_VERSION\}`/);
  assert.match(read("src/main.js"), /appVersion: APP_VERSION/);
  assert.match(read("src/pwa/updater.js"), /import \{ APP_VERSION \} from "\.\.\/version\.js";/);
});

// ---------------------------------------------------------------------------------------------------------------
// 2. sw.js: install waits, SKIP_WAITING message, activate cleans sixup-* caches and claims
// ---------------------------------------------------------------------------------------------------------------
const SCOPE = "https://nexxus61.github.io/SixUp/";

function loadWorker({ active = null } = {}) {
  const listeners = {};
  const store = new Map();
  const calls = { skipWaiting: 0, claim: 0 };
  const cacheApi = {
    open: async (name) => {
      if (!store.has(name)) store.set(name, new Map());
      const cache = store.get(name);
      return {
        put: async (req, res) => { cache.set(typeof req === "string" ? req : req.url, res); },
        match: async (req) => cache.get(typeof req === "string" ? req : req.url),
        add: async (req) => { cache.set(req.url, new Response("{}", { status: 200 })); },
      };
    },
    keys: async () => [...store.keys()],
    delete: async (name) => store.delete(name),
    match: async () => undefined,
  };
  const self = {
    location: new URL(`${SCOPE}sw.js`),
    registration: { scope: SCOPE, active },
    addEventListener: (type, fn) => { listeners[type] = fn; },
    skipWaiting: async () => { calls.skipWaiting += 1; },
    clients: { claim: async () => { calls.claim += 1; } },
  };
  const sandbox = { self, caches: cacheApi, URL, URLSearchParams, Request, Response, Promise, console,
                    fetch: async () => new Response("{}", { status: 200 }) };
  vm.createContext(sandbox);
  vm.runInContext(SW, sandbox, { filename: "sw.js" });
  const lifecycle = async (type, extra = {}) => {
    let done = Promise.resolve();
    listeners[type]({ ...extra, waitUntil: (p) => { done = p; } });
    await done;
  };
  return { listeners, store, calls, lifecycle };
}

test("sw.js: install precaches into sixup-v<APP_VERSION> and never calls skipWaiting (first install or update)", async () => {
  for (const active of [null, { state: "activated" }]) {          // first install / an older worker is in charge
    const sw = loadWorker({ active });
    await sw.lifecycle("install");
    assert.equal(sw.calls.skipWaiting, 0, active ? "an update waits for the player's tap" : "a first install activates by itself");
    assert.deepEqual([...sw.store.keys()], [`sixup-v${APP_VERSION}`]);
    const cached = [...sw.store.get(`sixup-v${APP_VERSION}`).keys()];
    for (const file of ["src/version.js", "src/pwa.js", "src/pwa/updater.js", "src/ui/appUpdate.js", "src/main.js"]) {
      assert.ok(cached.includes(`${SCOPE}${file}`), `precached: ${file}`);
    }
  }
  const install = /self\.addEventListener\("install", \(event\) => \{([\s\S]*?)\n\}\);/.exec(SW)[1];
  assert.doesNotMatch(install, /skipWaiting/);
});

test("sw.js: a { type: \"SKIP_WAITING\" } message activates the waiting worker; any other message is ignored", async () => {
  const sw = loadWorker({ active: { state: "activated" } });
  assert.equal(typeof sw.listeners.message, "function");
  for (const data of [null, undefined, "SKIP_WAITING", { type: "skip_waiting" }, { type: "PING" }, {}]) {
    sw.listeners.message({ data, waitUntil: () => assert.fail("nothing to wait for") });
  }
  assert.equal(sw.calls.skipWaiting, 0);
  let waited = null;
  sw.listeners.message({ data: { type: SKIP_WAITING_TYPE }, waitUntil: (p) => { waited = p; } });
  assert.equal(sw.calls.skipWaiting, 1);
  assert.ok(waited instanceof Promise || typeof waited?.then === "function", "the event waits for skipWaiting()");
  await waited;
  sw.listeners.message({ data: { type: "SKIP_WAITING" } });        // a browser without ExtendableMessageEvent.waitUntil
  assert.equal(sw.calls.skipWaiting, 2);
});

test("sw.js: activate deletes every other sixup-* cache (numeric and older SemVer), keeps the rest, then claims", async () => {
  const sw = loadWorker();
  for (const name of ["sixup-v1", "sixup-v5", "sixup-v2.6.9", "sixup-v2.7.0-beta", `sixup-v${APP_VERSION}`, "other-app",
                      "workbox-precache"]) sw.store.set(name, new Map());
  await sw.lifecycle("activate");
  assert.deepEqual([...sw.store.keys()].sort(), [`sixup-v${APP_VERSION}`, "other-app", "workbox-precache"].sort());
  assert.equal(sw.calls.claim, 1);
  assert.equal(sw.calls.skipWaiting, 0);
  // the worker never touches the page's storage: only its own sixup-* caches
  assert.doesNotMatch(codeOf(SW), /localStorage|sessionStorage|indexedDB|document\.cookie|unregister\(/);
});

test("sw.js: the precache list names every new module, and each file exists", () => {
  const shell = [...(/const SHELL = \[([\s\S]*?)\];/.exec(SW)[1]).matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  for (const file of ["./src/version.js", "./src/pwa.js", "./src/pwa/updater.js", "./src/ui/appUpdate.js"]) {
    assert.ok(shell.includes(file), file);
    assert.ok(existsSync(join(ROOT, file)), file);
  }
  assert.equal(new Set(shell).size, shell.length, "no duplicates");
});

// ---------------------------------------------------------------------------------------------------------------
// 3. src/pwa.js: registration with updateViaCache "none"
// ---------------------------------------------------------------------------------------------------------------
test("registerServiceWorker: updateViaCache none, hands the registration over, reports failures, never throws", async () => {
  const calls = [];
  const reg = { scope: SCOPE };
  const nav = { serviceWorker: { register: (url, options) => { calls.push([url, options]); return Promise.resolve(reg); } } };
  const got = [];
  assert.equal(registerServiceWorker({ navigator: nav, location: { protocol: "https:" },
                                       window: { document: { readyState: "complete" } }, onRegistered: (r) => got.push(r) }), true);
  await flush();
  assert.deepEqual(calls, [["./sw.js", { scope: "./", updateViaCache: "none" }]]);
  assert.deepEqual(got, [reg]);

  const errors = [];
  const logs = [];
  registerServiceWorker({ navigator: { serviceWorker: { register: () => { throw new Error("SecurityError"); } } },
                          location: { protocol: "https:" }, window: { document: { readyState: "complete" } },
                          onError: (e) => errors.push(e.message), log: (level, event) => logs.push(`${level}:${event}`) });
  await flush();
  assert.deepEqual(errors, ["SecurityError"]);
  assert.deepEqual(logs, ["warn:sw-register-failed"]);

  // a failing listener is logged, never reported as a failed registration
  const logs2 = [];
  registerServiceWorker({ navigator: nav, location: { protocol: "https:" }, window: { document: { readyState: "complete" } },
                          onRegistered: () => { throw new Error("boom"); }, onError: () => assert.fail("not a registration error"),
                          log: (level, event) => logs2.push(`${level}:${event}`) });
  await flush();
  assert.deepEqual(logs2, ["info:sw-registered", "warn:sw-updater-failed"]);

  assert.equal(serviceWorkerSupported({ navigator: nav, location: { protocol: "file:" } }), false);
  assert.equal(serviceWorkerSupported({ navigator: {}, location: { protocol: "https:" } }), false);
  assert.equal(serviceWorkerSupported({ navigator: undefined, location: undefined }), false);
  assert.equal(serviceWorkerSupported({ navigator: nav, location: { protocol: "http:" } }), true, "localhost");
});

// ---------------------------------------------------------------------------------------------------------------
// 4. The update controller with a mocked navigator.serviceWorker
// ---------------------------------------------------------------------------------------------------------------
class Target {
  constructor() { this.listeners = {}; }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] ?? []).filter((f) => f !== fn); }
  dispatch(type, event = {}) { for (const fn of [...(this.listeners[type] ?? [])]) fn({ type, ...event }); }
}

class FakeWorker extends Target {
  constructor(name, state) {
    super();
    Object.assign(this, { name, state, messages: [] });
  }
  postMessage(message) { this.messages.push(message); }
  setState(state) {
    this.state = state;
    this.dispatch("statechange");
  }
}

function fakeClock() {
  let now = 1_000_000;
  let seq = 0;
  const timers = new Map();
  return {
    now: () => now,
    setTimeout: (fn, ms) => { seq += 1; timers.set(seq, { at: now + Math.max(0, ms), fn }); return seq; },
    clearTimeout: (id) => { timers.delete(id); },
    pending: () => timers.size,
    async advance(ms) {
      const end = now + ms;
      for (;;) {
        await flush();
        const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].fn();
      }
      now = end;
      await flush();
    },
  };
}

/**
 * A browser with Service Workers. installed: the app was installed before (an older worker controls the page).
 * update(): what registration.update() does (default: finds nothing).
 */
function fakeBrowser({ installed = true, waiting = false, online = true, supported = true, protocol = "https:" } = {}) {
  const clock = fakeClock();
  const old = installed ? new FakeWorker("old", "activated") : null;
  const reg = new Target();
  Object.assign(reg, { scope: SCOPE, installing: null, waiting: null, active: old, updateCalls: 0 });
  if (!installed) reg.installing = new FakeWorker("first", "installing");
  if (waiting) reg.waiting = new FakeWorker("new", "installed");
  reg.updateImpl = async () => {};
  reg.update = () => {
    reg.updateCalls += 1;
    return reg.updateImpl();
  };
  const container = new Target();
  container.controller = old;
  container.registerCalls = [];
  container.register = (url, options) => {
    container.registerCalls.push([url, options]);
    return Promise.resolve(reg);
  };
  const nav = supported ? { serviceWorker: container, onLine: online } : { onLine: online };
  const win = new Target();
  win.document = { readyState: "complete" };
  const doc = new Target();
  doc.visibilityState = "visible";
  const reloads = [];
  const logs = [];
  const make = (options = {}) => createUpdater({
    navigator: nav, location: { protocol }, window: win, document: doc, now: clock.now,
    setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, reload: () => reloads.push(clock.now()),
    log: (level, event) => logs.push(event), minCheckMs: 0, ...options,
  });

  /** The server has a new sw.js: the next update() installs it (installing → installed = waiting). */
  const publish = (name = "new") => {
    reg.updateImpl = async () => {
      const worker = new FakeWorker(name, "installing");
      reg.installing = worker;
      reg.dispatch("updatefound");
      Promise.resolve().then(() => {
        reg.installing = null;
        reg.waiting = worker;
        worker.setState("installed");
      });
    };
  };
  /** The waiting worker takes over (after SKIP_WAITING): controllerchange fires on the page. */
  const activateWaiting = ({ fireControllerChange = true } = {}) => {
    const worker = reg.waiting;
    reg.waiting = null;
    reg.active = worker;
    worker.setState("activating");
    container.controller = worker;
    if (fireControllerChange) container.dispatch("controllerchange");
    worker.setState("activated");
  };
  return { clock, reg, container, nav, win, doc, reloads, logs, make, publish, activateWaiting, old };
}

/** Collect the status sequence an updater emits. */
function watch(updater) {
  const statuses = [];
  const states = [];
  updater.subscribe((state) => {
    states.push(state);
    if (statuses.at(-1) !== state.status) statuses.push(state.status);
  });
  return { statuses, states };
}

test("updater: the statuses and the banner rule", () => {
  assert.deepEqual([...UPDATE_STATUSES], ["idle", "checking", "up-to-date", "available", "applying", "offline", "unsupported"]);
  assert.equal(shouldShowBanner({ status: "available", dismissed: false, inRound: false }), true);
  assert.equal(shouldShowBanner({ status: "available", dismissed: true, inRound: false }), false);
  assert.equal(shouldShowBanner({ status: "available", dismissed: false, inRound: true }), false);
  for (const status of UPDATE_STATUSES.filter((s) => s !== "available")) {
    assert.equal(shouldShowBanner({ status, dismissed: false, inRound: false }), false, status);
  }
  assert.ok(AUTO_CHECK_INTERVAL_MS >= 5 * 60_000 && AUTO_CHECK_INTERVAL_MS <= 10 * 60_000, "every 5–10 minutes at most");
  assert.ok(APPLY_FALLBACK_MS >= 2000 && APPLY_FALLBACK_MS <= 10_000);
  assert.ok(MIN_CHECK_MS > 0 && MIN_CHECK_MS < 1500);
});

test("updater: the very first install (no controller) is never offered as an update, and its claim never reloads", async () => {
  const b = fakeBrowser({ installed: false });
  const updater = b.make();
  const seen = watch(updater);
  assert.equal(updater.start(), true);
  await flush();
  assert.deepEqual(b.container.registerCalls, [["./sw.js", { scope: "./", updateViaCache: "none" }]]);
  const first = b.reg.installing;
  b.reg.installing = null;
  b.reg.waiting = first;                                         // installed …
  first.setState("installed");
  assert.equal(updater.getState().status, "idle");
  b.activateWaiting();                                           // … activates by itself; clients.claim() → controllerchange
  await b.clock.advance(AUTO_CHECK_INTERVAL_MS);
  assert.equal(updater.getState().status, "idle");
  assert.ok(!seen.statuses.includes("available"));
  assert.deepEqual(b.reloads, [], "a first install never reloads the page");
  assert.equal(b.reg.updateCalls, 0, "no start-up check right after a first install");
});

test("updater: start-up check after load finds a new worker → available; the banner waits out a hand on the board", async () => {
  const b = fakeBrowser();
  b.publish();
  const updater = b.make();
  const seen = watch(updater);
  updater.setInRound(true);                                      // the player is on the board
  updater.start();
  await flush();
  assert.equal(b.reg.updateCalls, 0, "the first check waits a moment after the registration");
  await b.clock.advance(STARTUP_CHECK_DELAY_MS);
  assert.equal(b.reg.updateCalls, 1);
  let state = updater.getState();
  assert.equal(state.status, "available");
  assert.equal(state.bannerVisible, false, "held silently during the hand");
  assert.equal(state.canApply, false);
  assert.equal(state.dot, false);
  assert.equal(updater.applyUpdate(), false, "never a reload during a hand");
  assert.deepEqual(b.reg.waiting.messages, []);
  updater.setInRound(false);                                     // finish screen (or briefing)
  state = updater.getState();
  assert.equal(state.bannerVisible, true);
  assert.equal(state.canApply, true);
  assert.equal(seen.states.at(-1).bannerVisible, true, "subscribers hear about it");
  updater.setInRound(true);                                      // the next hand
  assert.equal(updater.getState().bannerVisible, false);
  assert.ok(!seen.statuses.includes("checking"), "automatic checks are silent");
});

test("updater: a worker already waiting at boot is offered at once (no network)", async () => {
  const b = fakeBrowser({ waiting: true });
  const updater = b.make();
  updater.start();
  await flush();
  assert.equal(updater.getState().status, "available");
  assert.equal(updater.getState().bannerVisible, true);
  assert.equal(await updater.checkForUpdates(), "available");
  assert.equal(b.reg.updateCalls, 0);
  await b.clock.advance(STARTUP_CHECK_DELAY_MS * 2);
  assert.equal(b.reg.updateCalls, 0, "nothing to look for");
});

test("updater: applyUpdate posts SKIP_WAITING once, reloads exactly once on controllerchange, ignores double taps", async () => {
  const b = fakeBrowser({ waiting: true });
  const updater = b.make();
  const seen = watch(updater);
  updater.start();
  await flush();
  const waiting = b.reg.waiting;
  // storage, cookies and the auth session must never be touched: every access to them fails this test
  const spy = (name) => new Proxy({}, { get: (_, key) => assert.fail(`${name}.${String(key)} touched`),
                                        set: (_, key) => assert.fail(`${name}.${String(key)} written`) });
  const saved = {};
  for (const name of ["localStorage", "sessionStorage", "indexedDB", "caches"]) {
    saved[name] = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value: spy(name), configurable: true, writable: true });
  }
  try {
    assert.equal(updater.applyUpdate(), true);
    assert.equal(updater.applyUpdate(), false, "a double tap is ignored");
    assert.deepEqual(waiting.messages, [{ type: "SKIP_WAITING" }]);
    assert.equal(updater.getState().status, "applying");
    assert.deepEqual(b.reloads, []);
    b.activateWaiting();
    assert.equal(b.reloads.length, 1, "one reload on controllerchange");
    b.container.dispatch("controllerchange");                    // a stray second event
    await b.clock.advance(APPLY_FALLBACK_MS * 3);
    assert.equal(b.reloads.length, 1, "never a second reload (no loop)");
    assert.equal(await updater.checkForUpdates(), "applying");
    assert.equal(updater.applyUpdate(), false);
  } finally {
    for (const [name, descriptor] of Object.entries(saved)) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
  assert.deepEqual(seen.statuses, ["available", "applying"]);
  assert.ok(b.logs.includes("update-apply") && b.logs.includes("update-reload"));
});

test("updater: without controllerchange the page still reloads once after the fallback delay", async () => {
  const b = fakeBrowser({ waiting: true });
  const updater = b.make();
  updater.start();
  await flush();
  assert.equal(updater.applyUpdate(), true);
  b.activateWaiting({ fireControllerChange: false });
  await b.clock.advance(APPLY_FALLBACK_MS - 1);
  assert.equal(b.reloads.length, 0);
  await b.clock.advance(1);
  assert.equal(b.reloads.length, 1);
  b.container.dispatch("controllerchange");                      // late event: still one reload
  await b.clock.advance(APPLY_FALLBACK_MS);
  assert.equal(b.reloads.length, 1);
});

test("updater: nothing to apply → no message and no reload; a reload is never triggered by someone else's activation", async () => {
  const b = fakeBrowser();
  const updater = b.make();
  updater.start();
  await flush();
  assert.equal(updater.applyUpdate(), false);
  // another tab applies an update: this page's controller changes, but it was not asked to reload
  b.publish();
  await b.clock.advance(STARTUP_CHECK_DELAY_MS);
  assert.equal(updater.getState().status, "available");
  b.activateWaiting();
  assert.deepEqual(b.reloads, []);
  assert.equal(updater.getState().status, "idle", "the offer is gone with its worker");
  assert.equal(updater.getState().bannerVisible, false);
});

test("updater: manual check → checking → up-to-date → idle", async () => {
  const b = fakeBrowser();
  const updater = b.make();
  const seen = watch(updater);
  updater.start();
  await flush();
  const result = updater.checkForUpdates({ manual: true });
  assert.equal(updater.getState().status, "checking");
  assert.equal(await result, "up-to-date");
  assert.equal(b.reg.updateCalls, 1);
  assert.equal(updater.getState().status, "up-to-date");
  await b.clock.advance(RESULT_MS);
  assert.equal(updater.getState().status, "idle", "the confirmation is brief");
  assert.deepEqual(seen.statuses, ["checking", "up-to-date", "idle"]);
});

test("updater: manual check → checking → available (a new worker installs during the check)", async () => {
  const b = fakeBrowser();
  b.publish("v2.7.1");
  const updater = b.make();
  const seen = watch(updater);
  updater.start();
  await flush();
  assert.equal(await updater.checkForUpdates(), "available");
  assert.deepEqual(seen.statuses, ["checking", "available"]);
  assert.equal(b.reg.waiting.name, "v2.7.1");
  await b.clock.advance(RESULT_MS * 2);
  assert.equal(updater.getState().status, "available", "an update stays offered");
});

test("updater: manual check offline or failing → offline (no request when the device is offline)", async () => {
  const offline = fakeBrowser({ online: false });
  const updater = offline.make();
  updater.start();
  await flush();
  assert.equal(await updater.checkForUpdates(), "offline");
  assert.equal(updater.getState().status, "offline");
  assert.equal(offline.reg.updateCalls, 0);
  await offline.clock.advance(RESULT_MS);
  assert.equal(updater.getState().status, "idle");

  const failing = fakeBrowser();
  failing.reg.updateImpl = async () => { throw new TypeError("Failed to fetch"); };
  const second = failing.make();
  const seen = watch(second);
  second.start();
  await flush();
  assert.equal(await second.checkForUpdates(), "offline");
  assert.deepEqual(seen.statuses, ["checking", "offline"]);
  assert.ok(failing.logs.includes("update-check-failed"));

  const hanging = fakeBrowser();
  hanging.reg.updateImpl = () => new Promise(() => {});           // the server never answers
  const third = hanging.make();
  third.start();
  await flush();
  const pending = third.checkForUpdates();
  await hanging.clock.advance(CHECK_TIMEOUT_MS);
  assert.equal(await pending, "offline");
});

test("updater: \"Checking...\" stays at least MIN_CHECK_MS on a fast network", async () => {
  const b = fakeBrowser();
  const updater = b.make({ minCheckMs: MIN_CHECK_MS });
  updater.start();
  await flush();
  let done = null;
  updater.checkForUpdates().then((value) => { done = value; });
  await flush(20);
  assert.equal(updater.getState().status, "checking");
  assert.equal(done, null);
  await b.clock.advance(MIN_CHECK_MS);
  assert.equal(done, "up-to-date");
});

test("updater: no Service Worker (private mode, old WebView, file://) → unsupported, nothing throws, no request", async () => {
  for (const options of [{ supported: false }, { protocol: "file:" }]) {
    const b = fakeBrowser(options);
    const updater = b.make();
    assert.equal(updater.getState().status, "unsupported");
    assert.equal(updater.getState().supported, false);
    assert.equal(updater.start(), false);
    assert.equal(await updater.checkForUpdates(), "unsupported");
    assert.equal(updater.applyUpdate(), false);
    updater.dismissBanner();
    updater.setInRound(true);
    assert.equal(updater.getState().bannerVisible, false);
    assert.deepEqual(b.container.registerCalls, []);
  }
  const blocked = fakeBrowser();
  blocked.container.register = () => Promise.reject(new DOMException("The operation is insecure.", "SecurityError"));
  const updater = blocked.make();
  updater.start();
  await flush();
  assert.equal(updater.getState().status, "unsupported");
  assert.equal(await updater.checkForUpdates(), "unsupported");
});

test("updater: automatic checks on foreground return (visibilitychange, pageshow from bfcache), throttled", async () => {
  const b = fakeBrowser();
  const updater = b.make();
  updater.start();
  await flush();
  await b.clock.advance(STARTUP_CHECK_DELAY_MS);
  assert.equal(b.reg.updateCalls, 1, "start-up check");
  b.doc.dispatch("visibilitychange");
  b.win.dispatch("pageshow", { persisted: true });
  await flush();
  assert.equal(b.reg.updateCalls, 1, "throttled: at most one check per interval");
  await b.clock.advance(AUTO_CHECK_INTERVAL_MS);
  b.doc.visibilityState = "hidden";
  b.doc.dispatch("visibilitychange");
  await flush();
  assert.equal(b.reg.updateCalls, 1, "going to the background never checks");
  b.doc.visibilityState = "visible";
  b.doc.dispatch("visibilitychange");
  await flush();
  assert.equal(b.reg.updateCalls, 2, "back in the foreground after the interval");
  await b.clock.advance(AUTO_CHECK_INTERVAL_MS);
  b.win.dispatch("pageshow", { persisted: false });              // a normal load: register's own check is enough
  await flush();
  assert.equal(b.reg.updateCalls, 2);
  b.win.dispatch("pageshow", { persisted: true });
  await flush();
  assert.equal(b.reg.updateCalls, 3, "restored from the back-forward cache");
  // a manual check is never throttled
  assert.equal(await updater.checkForUpdates(), "up-to-date");
  assert.equal(b.reg.updateCalls, 4);
  // automatic checks never show "Checking..." nor "Offline"
  b.nav.onLine = false;
  await b.clock.advance(AUTO_CHECK_INTERVAL_MS);
  b.doc.dispatch("visibilitychange");
  await flush();
  assert.equal(b.reg.updateCalls, 4);
  assert.notEqual(updater.getState().status, "offline");
});

test("updater: dismissing hides the banner for this update only; the gear dot and Settings keep the one-tap update", async () => {
  const b = fakeBrowser({ waiting: true });
  const updater = b.make();
  updater.start();
  await flush();
  updater.dismissBanner();
  let state = updater.getState();
  assert.equal(state.status, "available");
  assert.equal(state.bannerVisible, false);
  assert.equal(state.dismissed, true);
  assert.equal(state.dot, true, "the Settings gear shows a dot");
  assert.equal(state.canApply, true, "Settings still offers Update now");
  updater.setInRound(true);
  assert.equal(updater.getState().dot, false, "silent during a hand");
  updater.setInRound(false);
  assert.equal(await updater.checkForUpdates(), "available");
  assert.equal(updater.getState().bannerVisible, false, "a check does not bring the dismissed banner back");
  // a newer release replaces the waiting one: that is a new update, so the banner shows again
  b.publish("newer");
  b.reg.waiting = null;
  await b.reg.update();
  await flush();
  state = updater.getState();
  assert.equal(state.status, "available");
  assert.equal(state.bannerVisible, true);
  assert.equal(state.dot, false);
  assert.equal(updater.applyUpdate(), true);
  assert.deepEqual(b.reg.waiting.messages, [{ type: "SKIP_WAITING" }]);
});

test("updater and update UI never touch storage, cookies, caches or the sign-in session", () => {
  for (const file of ["src/pwa/updater.js", "src/ui/appUpdate.js", "src/pwa.js", "src/version.js"]) {
    const source = codeOf(read(file));
    assert.doesNotMatch(source, /localStorage|sessionStorage|indexedDB|document\.cookie|\bcaches\b|unregister|\.clear\(/, file);
    assert.doesNotMatch(source, /sixup:v1|signOut|supabase/i, file);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// 5. Banner, gear dot and Settings control (fake DOM) — EN + TR
// ---------------------------------------------------------------------------------------------------------------
function installFakeDom() {
  class Node {}
  class Text extends Node { constructor(text) { super(); this.textContent = String(text); } }
  class ClassList {
    constructor(el) { this.el = el; }
    list() { return this.el.className.split(/\s+/).filter(Boolean); }
    contains(name) { return this.list().includes(name); }
    add(name) { if (!this.contains(name)) this.el.className = [...this.list(), name].join(" "); }
    remove(name) { this.el.className = this.list().filter((n) => n !== name).join(" "); }
    toggle(name, force) {
      const on = force === undefined ? !this.contains(name) : Boolean(force);
      if (on) this.add(name);
      else this.remove(name);
      return on;
    }
  }
  class Element extends Node {
    constructor(tag) {
      super();
      Object.assign(this, { tagName: tag.toUpperCase(), children: [], attributes: {}, dataset: {}, listeners: {},
                            className: "", hidden: false, disabled: false, focused: 0 });
      this._text = "";
      this.classList = new ClassList(this);
      const props = new Map();
      this.style = { setProperty: (k, v) => props.set(k, v), removeProperty: (k) => props.delete(k),
                     getPropertyValue: (k) => props.get(k) ?? "" };
    }
    set textContent(value) { this._text = String(value); this.children = []; }
    get textContent() { return [this._text, ...this.children.map((c) => c.textContent)].join(""); }
    set innerHTML(value) { this._html = String(value); }
    get innerHTML() { return this._html ?? ""; }
    setAttribute(name, value) {
      if (name === "hidden") { this.hidden = true; return; }
      this.attributes[name] = String(value);
    }
    getAttribute(name) { return this.attributes[name] ?? null; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
    append(...nodes) {
      for (const node of nodes) node.parentNode = this;
      this.children.push(...nodes);
    }
    insertBefore(node, ref) {
      node.parentNode = this;
      const at = this.children.indexOf(ref);
      this.children.splice(at < 0 ? this.children.length : at, 0, node);
    }
    focus() { this.focused += 1; }
    getBoundingClientRect() { return { height: 54, width: 296 }; }
    click() { for (const fn of this.listeners.click ?? []) fn({ target: this, preventDefault() {} }); }
    all(predicate, out = []) {
      if (predicate(this)) out.push(this);
      for (const child of this.children) if (child instanceof Element) child.all(predicate, out);
      return out;
    }
    byId(id) { return this.all((el) => el.attributes.id === id)[0] ?? null; }
  }
  const documentElement = new Element("html");
  const body = new Element("body");
  const win = new Target();
  globalThis.Node = Node;
  globalThis.document = { createElement: (tag) => new Element(tag), createTextNode: (text) => new Text(text),
                          documentElement, body, defaultView: win };
  return { documentElement, body, Element, restore: () => { delete globalThis.Node; delete globalThis.document; } };
}

/** A stand-in updater: a state object plus spies (the real one is tested above). */
function stubUpdater(initial) {
  let state = { status: "idle", version: APP_VERSION, supported: true, inRound: false, dismissed: false,
                bannerVisible: false, updateReady: false, canApply: false, dot: false, ...initial };
  const listeners = new Set();
  const calls = { apply: 0, check: 0, dismiss: 0 };
  return {
    calls,
    set(patch) {
      state = { ...state, ...patch };
      for (const fn of listeners) fn(state);
    },
    getState: () => state,
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    applyUpdate: () => { calls.apply += 1; return true; },
    checkForUpdates: async () => { calls.check += 1; return "up-to-date"; },
    dismissBanner: () => { calls.dismiss += 1; },
    listenerCount: () => listeners.size,
  };
}

test("update UI: control model — every state in English and Türkçe, with the exact wording", async () => {
  const { updateControlModel } = await import("../src/ui/appUpdate.js");
  const v = APP_VERSION;
  const labels = (lang) => ({
    idle: updateControlModel({ status: "idle", version: v }),
    checking: updateControlModel({ status: "checking", version: v }),
    upToDate: updateControlModel({ status: "up-to-date", version: v }),
    offline: updateControlModel({ status: "offline", version: v }),
    available: updateControlModel({ status: "available", version: v }),
    inRound: updateControlModel({ status: "available", version: v, inRound: true }),
    applying: updateControlModel({ status: "applying", version: v }),
    unsupported: updateControlModel({ status: "unsupported", version: v }),
    reload: updateControlModel({ status: "unsupported", version: v }, { canReload: true }),
    lang,
  });
  const en = labels("en");
  assert.deepEqual([en.idle.label, en.idle.action, en.idle.disabled], ["Check for updates", "check", false]);
  assert.deepEqual([en.checking.label, en.checking.disabled, en.checking.busy], ["Checking...", true, true]);
  assert.deepEqual([en.upToDate.label, en.upToDate.tone, en.upToDate.action], [`Up to date (v${v})`, "success", "check"]);
  assert.deepEqual([en.offline.label, en.offline.tone, en.offline.action], ["Offline — try again later", "warning", "check"]);
  assert.deepEqual([en.available.label, en.available.action, en.available.primary], ["Update now", "apply", true]);
  assert.deepEqual([en.inRound.label, en.inRound.action, en.inRound.disabled], ["Update after this round", "none", true]);
  assert.deepEqual([en.applying.label, en.applying.disabled, en.applying.busy], ["Updating...", true, true]);
  assert.deepEqual([en.unsupported.hidden, en.unsupported.note], [true, "Updates are managed by your browser."]);
  assert.deepEqual([en.reload.hidden, en.reload.action, en.reload.label], [false, "reload", "Reload"]);
  assert.equal(updateControlModel({ status: "unsupported", version: v, inRound: true }, { canReload: true }).hidden, true,
    "no reload during a hand");

  await i18n.setLanguage("tr", { save: false });
  try {
    const tr = labels("tr");
    assert.equal(tr.idle.label, "Güncellemeleri kontrol et");
    assert.equal(tr.checking.label, "Kontrol ediliyor...");
    assert.equal(tr.available.label, "Şimdi güncelle");
    assert.equal(tr.upToDate.label, `Güncel (v${v})`);
    assert.equal(tr.offline.label, "Çevrimdışı — daha sonra tekrar deneyin");
    assert.equal(tr.inRound.label, "Bu el bitince güncelle");
    assert.equal(tr.applying.label, "Güncelleniyor...");
    assert.equal(tr.unsupported.note, "Güncellemeleri tarayıcınız yönetir.");
  } finally {
    await i18n.setLanguage("en", { save: false });
  }
});

test("update UI: EN / TR keys exist in both dictionaries with the same placeholders and the required wording", () => {
  const keys = ["settings.app", "nav.settingsUpdate", "update.banner.region", "update.banner.text", "update.banner.apply",
                "update.banner.later", "update.check", "update.checking", "update.now", "update.applying",
                "update.upToDate", "update.offline", "update.afterRound", "update.unsupported", "update.reload"];
  for (const key of keys) {
    assert.equal(typeof EN[key], "string", `en ${key}`);
    assert.equal(typeof TR[key], "string", `tr ${key}`);
    assert.ok(EN[key].trim() && TR[key].trim(), key);
    assert.deepEqual(placeholdersOf(TR[key]), placeholdersOf(EN[key]), key);
  }
  assert.deepEqual([EN["update.banner.text"], EN["update.banner.apply"], TR["update.banner.text"], TR["update.banner.apply"]],
    ["New update ready", "Update", "Yeni güncelleme hazır", "Güncelle"]);
  assert.deepEqual([EN["settings.app"], TR["settings.app"]], ["App & Updates", "Uygulama ve Güncellemeler"]);
  assert.deepEqual(placeholdersOf(EN["update.upToDate"]), ["version"]);
});

test("update UI: banner shows on the briefing / finish screen, never on the board; Later hides it and lights the gear dot", async () => {
  const dom = installFakeDom();
  try {
    const { createUpdateBanner } = await import("../src/ui/appUpdate.js");
    const updater = stubUpdater();
    const gear = document.createElement("button");
    // in the page flow, just above the site footer (inside .app)
    const app = document.createElement("div");
    const main = document.createElement("main");
    const footer = document.createElement("footer");
    app.append(main, footer);
    const banner = createUpdateBanner({ updater, settingsButton: gear, before: footer });
    const el = banner.el;
    assert.deepEqual(app.children, [main, el, footer], "between the page and the footer");
    assert.ok(!dom.body.children.includes(el));
    const loose = createUpdateBanner({ updater: stubUpdater(), settingsButton: null });
    assert.ok(dom.body.children.includes(loose.el), "without a footer: appended to <body>");
    assert.equal(el.hidden, true);
    assert.equal(dom.documentElement.classList.contains("has-update-banner"), false);

    // available on the briefing / finish screen
    updater.set({ status: "available", bannerVisible: true, canApply: true, updateReady: true });
    assert.equal(el.hidden, false);
    assert.ok(el.classList.contains("is-entering"), "slides in");
    assert.equal(el.byId("update-banner-text").textContent, "New update ready");
    assert.equal(el.byId("update-banner-apply").textContent, "Update");
    assert.equal(el.byId("update-banner-later").getAttribute("aria-label"), "Later");
    assert.equal(el.getAttribute("role"), "region");
    assert.equal(dom.documentElement.classList.contains("has-update-banner"), true, "the toast is lifted over it");
    assert.equal(dom.documentElement.style.getPropertyValue("--update-banner-space"), "78px", "54 px + 2 × 12 px");

    // a hand starts: held silently
    updater.set({ inRound: true, bannerVisible: false, canApply: false });
    assert.equal(el.hidden, true);
    assert.equal(el.byId("update-banner-text").textContent, "", "nothing left to read while hidden");
    assert.equal(dom.documentElement.classList.contains("has-update-banner"), false);
    assert.equal(dom.documentElement.style.getPropertyValue("--update-banner-space"), "");
    assert.equal(gear.classList.contains("has-update"), false, "no dot during a hand either");

    // the hand ends: shown again
    updater.set({ inRound: false, bannerVisible: true, canApply: true });
    assert.equal(el.hidden, false);

    // Update: one tap
    el.byId("update-banner-apply").click();
    assert.equal(updater.calls.apply, 1);
    updater.set({ status: "applying", bannerVisible: false, canApply: false });
    assert.equal(el.hidden, false, "stays while applying (spinner)");
    assert.equal(el.byId("update-banner-apply").disabled, true);
    assert.equal(el.byId("update-banner-apply").textContent, "Updating...");
    assert.equal(el.byId("update-banner-later").hidden, true);

    // Later: hidden, the gear carries the dot and the focus
    updater.set({ status: "available", bannerVisible: true, canApply: true });
    el.byId("update-banner-later").click();
    assert.equal(updater.calls.dismiss, 1);
    assert.equal(gear.focused, 1, "focus moves to the gear");
    updater.set({ bannerVisible: false, dismissed: true, dot: true });
    assert.equal(el.hidden, true);
    assert.equal(gear.classList.contains("has-update"), true);
    assert.equal(gear.getAttribute("aria-label"), "Settings · update ready");

    await i18n.setLanguage("tr", { save: false });
    try {
      banner.refresh();
      assert.equal(gear.getAttribute("aria-label"), "Ayarlar · güncelleme hazır");
      updater.set({ bannerVisible: true, dismissed: false, dot: false });
      assert.equal(el.byId("update-banner-text").textContent, "Yeni güncelleme hazır");
      assert.equal(el.byId("update-banner-apply").textContent, "Güncelle");
      assert.equal(el.byId("update-banner-later").getAttribute("aria-label"), "Sonra");
      assert.equal(gear.getAttribute("aria-label"), "Ayarlar");
    } finally {
      await i18n.setLanguage("en", { save: false });
    }
  } finally {
    dom.restore();
  }
});

test("update UI: the banner floats only where no critical action is under it; docked out of view, the gear has the dot", async () => {
  const { AVOID_SELECTOR, floatWouldCover } = await import("../src/ui/appUpdate.js");
  // the strip a floating banner takes on a 1280 × 800 screen: x 410–870, y 734–788 (12 px above the bottom edge)
  const banner = { left: 410, right: 870, height: 54 };
  const at = (top, bottom, left = 390, right = 890) => ({ left, right, top, bottom, width: right - left, height: bottom - top });
  const covers = (...targets) => floatWouldCover({ viewportHeight: 800, bottomOffset: 12, banner, targets });
  assert.equal(covers(at(705, 755)), true, "Play Puzzle at the fold");
  assert.equal(covers(at(600, 650)), false, "Play well above the strip");
  assert.equal(covers(at(788, 830)), false, "below the strip (touching is not covering)");
  assert.equal(covers(at(700, 760, 0, 300)), false, "beside the banner");
  assert.equal(covers({ left: 0, right: 0, top: 740, bottom: 740 }), false, "a hidden element");
  assert.equal(covers(at(100, 200), at(760, 780)), true, "any one of them");
  for (const sel of ["#main .btn", "#main .difficulty__option", ".site-footer__link"]) assert.ok(AVOID_SELECTOR.includes(sel), sel);

  const dom = installFakeDom();
  try {
    const { createUpdateBanner } = await import("../src/ui/appUpdate.js");
    const win = document.defaultView;
    win.innerHeight = 800;
    win.getComputedStyle = () => ({ bottom: "12px" });
    let play = at(705, 755);
    document.querySelectorAll = (selector) => {
      assert.equal(selector, AVOID_SELECTOR);
      return [{ getBoundingClientRect: () => play }];
    };
    const updater = stubUpdater();
    const gear = document.createElement("button");
    const footer = document.createElement("footer");
    document.createElement("div").append(footer);
    const view = createUpdateBanner({ updater, settingsButton: gear, before: footer });
    // floating: the bottom strip; docked: its slot above the footer, below the fold
    view.el.getBoundingClientRect = () => (view.el.classList.contains("is-docked")
      ? { left: 410, right: 870, top: 830, bottom: 884, height: 54, width: 460 }
      : { left: 410, right: 870, top: 734, bottom: 788, height: 54, width: 460 });
    updater.set({ status: "available", bannerVisible: true, canApply: true });
    assert.equal(view.el.hidden, false);
    assert.equal(view.el.classList.contains("is-docked"), true, "Play is under the strip: docked in its slot");
    assert.equal(gear.classList.contains("has-update"), true, "out of view: the gear carries the dot");
    assert.equal(gear.getAttribute("aria-label"), "Settings · update ready");
    play = at(560, 610);                                          // scrolled: Play is above the strip
    view.relayout();
    assert.equal(view.el.classList.contains("is-docked"), false, "floating again");
    assert.ok(view.el.classList.contains("is-refloat"), "fades back in");
    assert.equal(gear.classList.contains("has-update"), false, "the banner itself is in view");
    assert.equal(document.documentElement.style.getPropertyValue("--update-banner-space"), "78px");
    updater.set({ inRound: true, bannerVisible: false });         // a hand: hidden, undocked, no dot
    assert.equal(view.el.hidden, true);
    assert.equal(view.el.classList.contains("is-docked"), false);
    assert.equal(gear.classList.contains("has-update"), false);
  } finally {
    delete globalThis.document?.defaultView?.innerHeight;
    dom.restore();
  }
});

test("update UI: Settings App & Updates — version, Check for updates → Checking... → Up to date / Update now", async () => {
  const dom = installFakeDom();
  try {
    const { renderUpdateSection } = await import("../src/ui/appUpdate.js");
    const updater = stubUpdater();
    const versionEl = document.createElement("button");
    versionEl.textContent = `SixUp v${APP_VERSION}`;
    let canReload = true;
    const reloads = [];
    const view = renderUpdateSection({ updater, versionEl, canReload: () => canReload, onReload: () => reloads.push(1) });
    const el = view.el;
    const button = el.byId("update-check");
    assert.equal(el.byId("set-app").textContent, "App & Updates");
    assert.ok(el.children.includes(versionEl), "the version line sits in the block");
    assert.equal(button.textContent, "Check for updates");
    button.click();
    assert.equal(updater.calls.check, 1);

    updater.set({ status: "checking" });
    assert.equal(button.textContent, "Checking...");
    assert.equal(button.disabled, true);
    assert.equal(button.getAttribute("aria-busy"), "true");
    button.click();
    assert.equal(updater.calls.check, 1, "no second check while checking");
    assert.equal(el.byId("update-status").textContent, "Checking...", "announced politely");

    updater.set({ status: "up-to-date" });
    assert.equal(button.textContent, `Up to date (v${APP_VERSION})`);
    assert.equal(button.dataset.tone, "success");

    updater.set({ status: "offline" });
    assert.equal(button.textContent, "Offline — try again later");
    button.click();
    assert.equal(updater.calls.check, 2, "a tap tries again");

    updater.set({ status: "available", canApply: true, dismissed: true, dot: true });
    assert.equal(button.textContent, "Update now");
    assert.equal(button.classList.contains("btn--primary"), true, "highlighted");
    button.click();
    assert.equal(updater.calls.apply, 1, "one tap applies the update");

    updater.set({ inRound: true, canApply: false });
    assert.equal(button.textContent, "Update after this round");
    assert.equal(button.disabled, true);

    updater.set({ status: "unsupported", inRound: false, supported: false });
    assert.equal(el.byId("update-note").hidden, false);
    assert.equal(el.byId("update-note").textContent, "Updates are managed by your browser.");
    assert.equal(button.textContent, "Reload");
    button.click();
    assert.deepEqual(reloads, [1]);
    canReload = false;                                             // no persistent storage: a reload would lose progress
    view.refresh();
    assert.equal(button.hidden, true);

    // a newer Settings drawer replaces this one: it stops listening
    assert.equal(updater.listenerCount(), 1);
    el.isConnected = false;
    updater.set({ status: "idle", supported: true });
    assert.equal(updater.listenerCount(), 0);
  } finally {
    dom.restore();
  }
});

test("update UI: Settings drawer puts App & Updates last, with the 5-tap version line inside it", async () => {
  const dom = installFakeDom();
  try {
    const { openSettings } = await import("../src/ui/settingsDrawer.js");
    let nodes = [];
    const drawer = { setContent: (...list) => { nodes = list.flat().filter(Boolean); }, open() {} };
    const updater = stubUpdater({ status: "available", canApply: true, bannerVisible: true });
    let taps = 0;
    openSettings({
      drawer, theme: { getPreference: () => "system", setPreference() {} }, store: { getOrCreateSyncKey: () => "SIXUP-ABCD-EFGH" },
      copyText: async () => true, toast: () => {}, log: () => {}, onHowTo() {}, onFeedback() {},
      onVersionTap: () => { taps += 1; return "none"; }, onAdminUnlock: async () => ({ ok: false }),
      updates: { updater, canReload: () => true, onReload() {} },
    });
    const block = nodes.at(-2);
    assert.equal(block.attributes.id, "settings-app");
    assert.equal(nodes.at(-1).attributes.id, "admin-access");
    const version = block.byId("version-line");
    assert.equal(version.textContent, `SixUp v${APP_VERSION}`);
    assert.equal(version.getAttribute("aria-label"), `SixUp version ${APP_VERSION}`);
    version.click();
    assert.equal(taps, 1, "still the Admin / Sandbox trigger");
    assert.equal(block.byId("update-check").textContent, "Update now");

    // without an updater (old callers) the block still shows the version
    openSettings({
      drawer, theme: { getPreference: () => "system", setPreference() {} }, store: { getOrCreateSyncKey: () => "SIXUP-ABCD-EFGH" },
      copyText: async () => true, toast: () => {}, log: () => {}, onHowTo() {}, onFeedback() {},
      onVersionTap: () => "none", onAdminUnlock: async () => ({ ok: false }),
    });
    assert.equal(nodes.at(-2).byId("version-line").textContent, `SixUp v${APP_VERSION}`);
    assert.equal(nodes.at(-2).byId("update-check"), null);
  } finally {
    dom.restore();
  }
});

// ---------------------------------------------------------------------------------------------------------------
// 6. Wiring in main.js and the CSS (layout, safe area, z-order, 320 px, reduced motion)
// ---------------------------------------------------------------------------------------------------------------
test("main.js: one updater, the board holds the banner, Settings gets the control, the language relabels it", () => {
  const main = read("src/main.js");
  assert.match(main, /const updater = createUpdater\(\{/);
  assert.match(main, /const updateBanner = createUpdateBanner\(\{ updater, settingsButton: els\.settingsBtn, before: \$\("site-footer"\),/);
  const show = /function show\(view, node\) \{([\s\S]*?)\n\}/.exec(main)[1];
  assert.match(show, /updater\.setInRound\(view === "board"\);\n\s+updateBanner\.relayout\(\);/);
  assert.match(main, /updates: \{\n\s+updater,\n\s+\/\/[^\n]*\n\s+canReload: \(\) => store\.persistent && els\.app\.dataset\.view !== "board",/);
  const refresh = /function refreshLanguage\(\) \{([\s\S]*?)\n\}/.exec(main)[1];
  assert.ok(refresh.indexOf("applyStaticTexts();") < refresh.indexOf("updateBanner.refresh();"),
    "the gear's label is set after the static texts");
  assert.match(main, /\nupdater\.start\(\);/);
  assert.doesNotMatch(main, /registerServiceWorker/);
  assert.doesNotMatch(main, /skipWaiting|SKIP_WAITING/, "only the updater talks to the worker");
});

test("CSS: sticky banner above the safe area and the footer, below crash / toast; 320 px and reduced motion", () => {
  const css = read("src/styles/main.css");
  const rule = (selector) => {
    const start = css.indexOf(`\n${selector} {`);
    assert.ok(start >= 0, selector);
    return css.slice(start, css.indexOf("\n}", start));
  };
  const banner = rule(".update-banner");
  // in the page flow (its own slot above the footer), sticky to the bottom safe area while the page scrolls
  assert.match(banner, /position: sticky; z-index: 90; bottom: calc\(12px \+ env\(safe-area-inset-bottom, 0px\)\);/);
  assert.match(banner, /flex: none; width: min\(calc\(100% - 24px\), 460px\);/);
  assert.match(css, /\n\.update-banner\.is-docked \{ position: static; \}/, "docked: back in its own slot above the footer");
  const z = (selector) => Number(/z-index: (\d+)/.exec(rule(selector))[1]);
  assert.ok(z(".crash") > 90 && z(".toast") > 90, "the crash card and the toast stay above the banner");
  assert.doesNotMatch(css, /html\.has-update-banner \.app/, "no extra space under the page: the banner has its own slot");
  assert.match(css, /html\.has-update-banner \.toast \{ bottom: calc\(18px \+ env\(safe-area-inset-bottom, 0px\) \+ var\(--update-banner-space, 80px\)\); \}/);
  assert.match(css, /\.update-banner__text \{ flex: 1 1 auto; min-width: 0;/, "the text shrinks before anything overflows");
  assert.match(css, /@media \(max-width: 374\.98px\) \{\n  \.update-banner \{ gap: 7px;/);
  const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
  assert.match(reduced, /\.update-banner\.is-entering, \.update-banner\.is-refloat \{ animation: none; \}/);
  // the gear dot sits inside the 32–40 px button: never outside it (no overflow at 320 px)
  assert.match(css, /\.icon-btn\.has-update::after \{\n  content: ""; position: absolute; top: 5px; right: 5px; width: 8px; height: 8px;/);
});
